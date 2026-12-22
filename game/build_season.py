"""Baut die Saisondaten fuer den Saisonmodus (docs/snap/season/<jahr>.json).

Spielplan, Ergebnisse, Wetter und Kader aller Teams sind echt (nflverse). Je Team kommen die Spieler mit
den meisten Snaps in den Kader, Attribute wie in build_playbooks.py.

Aufruf:  python game/build_season.py [cache-ordner] [jahr ...]
"""
import json
import sys
from collections import Counter

import pandas as pd

from build_game import NFLV, OUT, get, pbp
from build_playbooks import NEED, attributes, card, nv

SIZE = {"QB": 1, "RB": 3, "WR": 5, "TE": 3, "OL": 7, "DL": 8, "LB": 6, "DB": 8}
FIX = {"OAK": "LV"}
# Ersatz-Quarterbacks. Werte nur dort gesetzt, wo es in zwei Jahren weniger als 150 Wuerfe gab (arm, acc).
QB2 = {2017: {"NE": ("Brian Hoyer", None), "KC": ("Patrick Mahomes", (96, 74)), "PHI": ("Nick Foles", (80, 76))},
       2018: {"LA": ("Sean Mannion", (74, 66)), "KC": ("Chad Henne", (76, 70))},
       2020: {"NO": ("Jameis Winston", None)}, 2021: {"PIT": ("Mason Rudolph", (78, 70))},
       2022: {"TB": ("Blaine Gabbert", (82, 68)), "SF": ("Brock Purdy", (74, 82))},
       2024: {"BUF": ("Mitchell Trubisky", (80, 70)), "BAL": ("Josh Johnson", (76, 66))}}


def sky(roof, w, temp):
    w = str(w).lower().split("temp:")[0]
    if roof in ("dome", "closed"):
        return "dome"
    if ("snow" in w or "flurr" in w) and "chance" not in w and "no snow" not in w:
        return "snow"
    if any(k in w for k in ("rain", "shower", "drizzle")) and not any(k in w for k in ("chance", "no rain")):
        return "rain"
    return "cloud" if any(k in w for k in ("cloud", "overcast", "fog", "gray")) and "partly" not in w else "clear"


def season(year):
    df = pbp(year)
    s = pd.read_parquet(get(f"{NFLV}schedules/games.parquet"))
    s = s[(s.season == year) & s.home_score.notna()].replace({"home_team": FIX, "away_team": FIX})
    text = df.groupby("game_id").weather.first()
    reg = s[s.game_type == "REG"]
    games = [[int(r.week), r.gameday, r.away_team, r.home_team, int(r.away_score), int(r.home_score),
              sky(r.roof, text.get(r.game_id, ""), r.temp), round((r.temp - 32) / 1.8) if r.temp == r.temp else 20] for r in reg.itertuples()]
    sb = s[s.game_type == "SB"].iloc[0]
    a = attributes(year, df)
    # Snaps je Team und Spieler
    p = nv("pbp_participation", f"pbp_participation_{year}").merge(
        df[["game_id", "play_id", "posteam", "defteam"]], left_on=["nflverse_game_id", "play_id"], right_on=["game_id", "play_id"])
    n = Counter()
    for r in p.itertuples():
        for t, l in ((r.posteam, r.offense_players), (r.defteam, r.defense_players)):
            if isinstance(l, str) and isinstance(t, str):
                n.update((FIX.get(t, t), i) for i in l.split(";"))
    squads = {}
    for t in sorted(set(reg.home_team)):
        used, left, rows = set(), dict(SIZE), []
        for (_, i), _c in sorted(((k, c) for k, c in n.items() if k[0] == t), key=lambda q: -q[1]):
            if i not in a.index or a.num[i] != a.num[i] or left.get(a.grp[i], 0) < 1 or int(a.num[i]) in used:
                continue
            left[a.grp[i]] -= 1
            used.add(int(a.num[i]))
            last = a["last"][i]
            rows.append([int(a.num[i]), str(a["name"][i]), last, str(a.pos[i]), a.grp[i], [card(a, i)[k] for k in NEED[a.grp[i]]]])
        assert all(v < {"QB": 1, "OL": 3, "WR": 2}.get(k, 3) for k, v in left.items()), (t, left)
        squads[t] = rows
    qb2 = {}
    for t, (name, val) in QB2[year].items():
        i = next(i for i in a.index[(a["name"] == name) & (a.team == t)])
        c = card(a, i)
        if val:
            c["arm"], c["acc"] = val
        qb2[t] = [int(a.num[i]), name, a["last"][i], "QB", "QB", [c[k] for k in NEED["QB"]]]
    dn = df[df.pass_oe.notna() & (df.season_type == "REG")].replace({"posteam": FIX})
    tilt = {t: round(float(v) / 100, 3) for t, v in dn.groupby("posteam").pass_oe.mean().items()}
    roof = reg.assign(d=reg.roof.isin(["dome", "closed"])).groupby("home_team").d.mean()
    o = dict(year=year, seeds=6 if year < 2020 else 7, sb=dict(wx=sky(sb.roof, text.get(sb.game_id, ""), sb.temp), temp=round((sb.temp - 32) / 1.8) if sb.temp == sb.temp else 21),
             dome=sorted(roof[roof > .5].index), tilt=tilt, qb2=qb2)
    dump = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
    f = OUT / "season" / f"{year}.json"
    f.parent.mkdir(exist_ok=True)
    f.write_text(dump(o)[:-1] + ',"games":[\n' + ",\n".join(map(dump, games)) + '\n],"squads":{\n' + ",\n".join(f"{dump(t)}:{dump(v)}" for t, v in squads.items()) + "\n}}\n", encoding="utf-8")
    print(year, len(games), "Spiele", len(squads), "Teams", f.stat().st_size // 1024, "KB", Counter(g[6] for g in games), o["sb"], o["dome"], qb2)


if __name__ == "__main__":
    for y in [int(v) for v in sys.argv[2:]] or QB2:
        season(y)
