"""Baut Playbook, Kader mit Attributen und Wetter je Partie (docs/snap/games/*.json).

Fuer KC @ NE 2017 gibt es echtes Tracking (snaps.json). Fuer andere Spiele ist keins frei verfuegbar:
Spielzug, Personal, Ziel, Air Yards und Raumgewinn sind echt (nflverse), die Laufwege leiht sich jeder
Spielzug vom aehnlichsten getrackten Spielzug (Feld "tpl"), gespiegelt und in der Tiefe gestreckt.

Aufruf nach build_game.py:  python game/build_playbooks.py [cache-ordner] [partie ...]
"""
import json
import sys

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression

from build_game import MODEL_YEARS, NFLV, OUT, get, pass_features, pbp

GAMES = {"2017_01_KC_NE": 2017, "2018_11_KC_LA": 2018, "2024_20_BAL_BUF": 2024,
         # nur Playbooks fuer den Saisonmodus
         "2017_21_PHI_NE": 2017, "2020_18_CHI_NO": 2020, "2021_11_PIT_LAC": 2021, "2022_17_CAR_TB": 2022, "2022_19_SEA_SF": 2022}
# 40-Yard-Zeiten ausserhalb der Combine-Datei (Pro Day bzw. College-Angabe)
FORTY = {"Tyreek Hill": 4.29, "Lamar Jackson": 4.34}
OFF = {"WR": "WR", "TE": "TE", "RB": "RB", "FB": "RB", "HB": "RB"}
DEF = {**dict.fromkeys(["DE", "DT", "NT", "DL"], "DL"), **dict.fromkeys(["OLB", "ILB", "MLB", "LB"], "LB"),
       **dict.fromkeys(["CB", "DB", "FS", "SS", "S"], "DB")}
SEC = {"FS", "SS", "S"}


def nv(tag, name):
    return pd.read_parquet(get(f"{NFLV}{tag}/{name}.parquet"))


# ---------- Attribute ----------
def scale(x, lo=58, hi=97):
    """Rang in der Vergleichsgruppe -> Wert zwischen lo und hi."""
    return lo + (hi - lo) * x.rank(pct=True)


def attributes(year, df):
    r = nv("rosters", f"roster_{year}").dropna(subset=["gsis_id"]).drop_duplicates("gsis_id").set_index("gsis_id")
    c = nv("combine", "combine")
    forty = r.pfr_id.map(c.dropna(subset=["pfr_id", "forty"]).drop_duplicates("pfr_id").set_index("pfr_id").forty)
    forty = forty.fillna(r.full_name.map(FORTY))
    # fehlende Zeiten: Mittel der Position, nach Gewicht verschoben
    grp = r.position.where(r.position.isin(["QB", "WR", "RB", "TE", "OL", "DL", "LB", "DB", "K", "P", "LS"]), "LB")
    w = r.weight.astype(float)
    guess = forty.groupby(grp).transform("mean") + 0.004 * (w - w.groupby(grp).transform("mean"))
    a = pd.DataFrame({"spd": (99 - (forty.fillna(guess) - 4.27) * 50).clip(30, 99)}, index=r.index)
    # Summe aus dieser und der vorigen Saison, damit Verletzungen und kleine Zahlen weniger verzerren
    s = pd.concat([nv("stats_player", f"stats_player_reg_{y}") for y in (year - 1, year)])
    cp = s.assign(w=s.passing_cpoe * s.attempts).groupby("player_id").w.sum()
    s = s.groupby("player_id").sum(numeric_only=True)
    s["passing_cpoe"] = cp / s.attempts.clip(lower=1)
    s = s.reindex(r.index)
    g = s.games.clip(lower=1)
    reg = pd.concat([df, pbp(year - 1)])
    reg = reg[(reg.season_type == "REG") & (reg.two_point_attempt != 1)]
    q = grp == "QB"
    # QB: Praezision = CPOE, Arm = tiefste Wuerfe der Saison (Luftdistanz, Next Gen Stats)
    ok = q & (s.attempts >= 150)
    a.loc[ok, "acc"] = scale(s.passing_cpoe[ok])
    n = nv("nextgen_stats", "ngs_passing")
    n = n[n.season.isin([year - 1, year]) & (n.week > 0)].groupby("player_gsis_id").max_air_distance.apply(lambda v: v.nlargest(4).mean())
    a.loc[ok, "arm"] = scale(n.reindex(r.index)[ok].fillna(n.median()))
    # Receiver: Haende = Fangquote ueber Erwartung, Routen = Yards je Spiel
    t = reg[(reg.pass_attempt == 1) & reg.receiver_player_id.notna() & reg.cp.notna()]
    h = t.assign(o=t.complete_pass - t.cp).groupby("receiver_player_id").o.agg(["sum", "size"])
    h = (h["sum"] / (h["size"] + 25)).reindex(r.index)
    rec = grp.isin(["WR", "TE", "RB"]) & (s.targets >= 18)
    a.loc[rec, "hnd"] = scale(h[rec])
    for k in ("WR", "TE", "RB"):
        m = rec & (grp == k)
        a.loc[m, "rte"] = scale((s.receiving_yards / g)[m], *((50, 88) if k == "RB" else (56, 98)))
    # Running Backs: EPA je Lauf (geschrumpft) und Volumen
    m = (grp == "RB") & (s.carries >= 25)
    a.loc[m, "run"] = (scale(s.rushing_epa[m] / (s.carries[m] + 60)) + scale((s.rushing_yards / g)[m])) / 2
    # Defense: Rush = Sacks und QB-Hits, Deckung = verteidigte Paesse (ab 2018 auch Rating gegen ihn), Tackling = Tackles
    press = (s.def_sacks.fillna(0) + .5 * s.def_qb_hits.fillna(0)) / g
    pd_ = (s.def_pass_defended.fillna(0) + s.def_interceptions.fillna(0)) / g
    tack = (s.def_tackles_solo.fillna(0) + .5 * s.def_tackle_assists.fillna(0)) / g
    adv = nv("pfr_advstats", "advstats_season_def")
    adv = adv[(adv.season == year) & (adv.tgt >= 25)].drop_duplicates("pfr_id").set_index("pfr_id").rat
    rat = r.pfr_id.map(adv)
    for k in ("DL", "LB", "DB"):
        m = (grp == k) & (s.games >= 4)
        a.loc[m, "tkl"] = scale(tack[m])
        if k != "DB":
            a.loc[m, "rsh"] = scale(press[m], *((58, 98) if k == "DL" else (50, 95)))
        if k != "DL":
            cov = scale(pd_[m], *((58, 97) if k == "DB" else (48, 86)))
            r2 = scale(-rat[m], *((58, 97) if k == "DB" else (48, 86)))
            a.loc[m, "cov"] = ((cov + r2) / 2).fillna(cov)
    # Line: kein freies Einzelmass, daher Sackquote des Teams
    d = reg[(reg.qb_dropback == 1) & (reg.season == year)]
    team = scale(-d.groupby("posteam").sack.mean(), 62, 94)
    m = grp == "OL"
    a.loc[m, "blk"] = r.team[m].map(team)
    a["team"], a["name"], a["num"], a["grp"] = r.team, r.full_name, r.jersey_number, grp
    a["last"] = r.last_name
    a["pos"] = r.depth_chart_position.fillna(r.position)
    return a


NEED = {"QB": ["arm", "acc", "spd"], "WR": ["spd", "hnd", "rte"], "TE": ["spd", "hnd", "rte"], "RB": ["spd", "run", "hnd", "rte"],
        "OL": ["blk"], "DL": ["rsh", "tkl", "spd"], "LB": ["cov", "rsh", "tkl", "spd"], "DB": ["cov", "tkl", "spd"]}


def card(a, i):
    p = a.loc[i]
    keys = NEED.get(p.grp, ["spd"])
    return {k: int(round(p[k])) if p.get(k) == p.get(k) and p.get(k) is not None else 62 for k in keys}


# ---------- Vorlagen ----------
def template_info(s):
    n, f = len(s["ball"]) // 2, s["snap"]
    P = [np.cumsum(np.array(p[4]).reshape(2, -1), axis=1) / 10 for p in s["players"]]
    y0 = np.cumsum(s["ball"][n:])[0] / 10
    los = 110 - s["yl"]
    e = min(n - 1, max(s["arr"], f + 10))
    side = 0
    if s["target"] is not None and not s["run"]:
        side = np.sign(P[s["target"]][1][e] - y0) * (abs(P[s["target"]][1][e] - y0) > 5)
    elif s["run"]:
        side = {"left": 1, "right": -1}.get(s["gap"][0], 0)
    vis = max(P[s["target"]][0][f:]) - los if s["run"] else None
    return dict(s=s, side=side, vis=vis, at=[(p[0][f] - los, p[1][f] - y0) for p in P], nr=sum(p[0] == "R" for p in s["players"]))


def assign(slots, people, cost):
    """Gieriges Zuordnen der echten Spieler auf die Plaetze der Vorlage."""
    left, out = list(people), {}
    for i in slots:
        j = min(left, key=lambda p: cost(i, p))
        out[i] = j
        left.remove(j)
    return out


def playbook(gid, year, df, a, T):
    g = df[(df.game_id == gid) & df.down.notna() & (df.penalty != 1) & (df.qb_kneel != 1) & (df.qb_spike != 1)
           & (df.two_point_attempt != 1) & df.play_type.isin(["pass", "run"]) & (df.qb_scramble != 1)]
    part = nv("pbp_participation", f"pbp_participation_{year}")
    part = part[part.nflverse_game_id == gid].drop_duplicates("play_id").set_index("play_id")
    out, used, skipped = [], {}, []
    for _, r in g.iterrows():
        if r.play_id not in part.index:
            skipped.append(int(r.play_id)); continue
        m = part.loc[r.play_id]
        o = [i for i in str(m.offense_players).split(";") if i in a.index]
        d = [i for i in str(m.defense_players).split(";") if i in a.index]
        qb = [i for i in o if a.grp[i] == "QB"]
        isrun, sack = r.qb_dropback != 1, r.sack == 1
        who = r.rusher_player_id if isrun else r.receiver_player_id
        if len(o) != 11 or len(d) != 11 or len(qb) != 1 or (not isrun and r.passer_player_id != qb[0]) or (isrun and who not in o):
            skipped.append(int(r.play_id)); continue
        qb, keep = qb[0], isrun and who == qb[0]
        who = who if isinstance(who, str) and who in o else None
        if not isrun and not sack and who is None:
            continue                                    # weggeworfen: kein Spielzug fuers Playbook
        skill = [i for i in o if i != qb and a.grp[i] != "OL"]
        line = [i for i in o if a.grp[i] == "OL"]
        loc = {"left": 1, "right": -1}.get(r.run_location if isrun else r.pass_location, 0)
        ay = None if isrun or sack or pd.isna(r.air_yards) else float(r.air_yards)
        best = None
        for t in T:
            s = t["s"]
            if s["run"] != isrun or s["sack"] != bool(sack) or (not isrun and not sack and s["target"] is None):
                continue
            pos = s["players"][s["target"]][3] if s["target"] is not None else None
            for mir in (False, True):
                c = 2.0 * abs(t["nr"] - len(skill)) + .7 * used.get(s["id"], 0) + (s["form"] != m.offense_formation) * .8
                c += 0 if sack else 1.2 * abs(loc - t["side"] * (-1 if mir else 1))
                if ay is not None:
                    c += abs(ay - s["ay"]) / (3 + .12 * abs(ay))
                if isrun and not keep:
                    c += abs(r.yards_gained - t["vis"]) / 4
                if who and not keep and pos:
                    c += 1.5 * (OFF.get(pos) != a.grp[who])
                if (r.yardline_100 <= 12) != (s["yl"] <= 12):
                    c += 1.5
                if best is None or c < best[0]:
                    best = (c, t, mir)
        _, t, mir = best
        s = t["s"]
        used[s["id"]] = used.get(s["id"], 0) + 1
        slots = {k: [i for i, p in enumerate(s["players"]) if p[0] == k] for k in "QRLD"}
        # ueberzaehlige Linemen auf Receiver-Plaetze und umgekehrt
        skill, line = skill[:], sorted(line, key=lambda i: "TGC".find(str(a.pos[i])[:1]))
        while len(skill) < len(slots["R"]):
            skill.append(line.pop())
        while len(skill) > len(slots["R"]):
            j = next((i for i in reversed(skill) if a.grp[i] in ("TE", "RB") and i != who), next(i for i in reversed(skill) if i != who))
            skill.remove(j); line.append(j)
        fill = {slots["Q"][0]: qb}
        rs = slots["R"][:]
        if who and not keep:
            fill[s["target"]] = who
            rs.remove(s["target"]); skill.remove(who)
        rs.sort(key=lambda i: {"RB": 0, "TE": 1}.get(OFF.get(s["players"][i][3]), 2))
        fill.update(assign(rs, skill, lambda i, p: (OFF.get(s["players"][i][3]) != a.grp[p]) * 2 + (a.grp[p] == "OL")))
        mid = sorted(slots["L"], key=lambda i: abs(t["at"][i][1]))
        fill.update(assign(mid, line, lambda i, p: {"C": 0, "G": 1, "T": 2}.get(str(a.pos[p])[:1], 3) * (1 if mid.index(i) < 1 else .5 if mid.index(i) < 3 else -1)))
        ds = sorted(slots["D"], key=lambda i: {"DL": 0, "LB": 1}.get(DEF.get(s["players"][i][3]), 2))
        fill.update(assign(ds, d, lambda i, p: 2 * abs(["DL", "LB", "DB"].index(DEF.get(s["players"][i][3], "LB")) - ["DL", "LB", "DB"].index(a.grp[p] if a.grp[p] in ("DL", "LB", "DB") else "LB"))
                           + ((s["players"][i][3] in SEC) != (a.pos[p] in SEC)) * .5))
        fx = 1.0
        if ay is not None and s["ay"] and s["ay"] >= 4 and ay > 0:
            fx = float(np.clip(ay / s["ay"], .7, 1.3))
        if isrun and not keep and t["vis"] > 3 and r.yards_gained > 0:
            fx = float(np.clip(r.yards_gained / t["vis"], .6, 1.4))
        out.append(dict(
            id=int(r.play_id), tpl=s["id"], flip=mir, fx=round(fx, 2), run=bool(isrun), keep=bool(keep), sack=bool(sack),
            form=m.offense_formation if isinstance(m.offense_formation, str) else s["form"], off=r.posteam, deff=r.defteam,
            down=int(r.down), ytg=int(r.ydstogo), yl=int(r.yardline_100), yds=int(r.yards_gained), ay=None if ay is None else int(ay),
            gap=[r.run_location if isinstance(r.run_location, str) else "middle", r.run_gap if isinstance(r.run_gap, str) else ""] if isrun else None,
            oob=bool(r.out_of_bounds == 1), target=0 if keep else s["target"] if who else None,
            qb=r.passer_player_name if isinstance(r.passer_player_name, str) else "",
            players=[[p[0], int(a.num[fill[i]]) if a.num[fill[i]] == a.num[fill[i]] else 0, a["last"][fill[i]], str(a.pos[fill[i]])] for i, p in enumerate(s["players"])]))
    print(gid, len(out), "Spielzuege,", "ohne Personal:", len(skipped), {k: sum(x[k] for x in out) for k in ("run", "keep", "sack")},
          "Vorlagen", len(used), "max. Nutzung", max(used.values()))
    print("   Air-Yards-Fehler nach Streckung (Median):", np.median([abs(x["ay"] - next(t["s"]["ay"] for t in T if t["s"]["id"] == x["tpl"]) * x["fx"]) for x in out if x["ay"] is not None]))
    return out


def real_lines(df, gid):
    g, out = df[df.game_id == gid], {}
    f = g.iloc[-1]
    for t in (f.home_team, f.away_team):
        d = g[(g.posteam == t) & (g.pass_attempt == 1) & (g.two_point_attempt != 1) & (g.qb_spike != 1)]
        z = d[d.sack != 1]
        k = d.groupby("passer_player_id").size().idxmax()
        ru = g[(g.rusher_player_id == k) & (g.qb_kneel != 1)]
        out[t] = dict(qb=d[d.passer_player_id == k].passer_player_name.iloc[0], att=len(z), cmp=int(z.complete_pass.sum()), yds=int(z.passing_yards.sum()),
                      td=int(z.pass_touchdown.sum()), int=int(z.interception.sum()), sk=int(d.sack.sum()), ru=len(ru), ry=int(ru.rushing_yards.sum()), epa=round(float(d.epa.mean()), 3))
    out["score"] = {f.home_team: int(f.home_score), f.away_team: int(f.away_score)}
    return out


def weather_model():
    """Einfluss von Regen und Schnee auf Fang, INT und Field Goal (Logit), gegen gleiche Wuerfe bei trockenem Wetter."""
    P, F = [], []
    for y in MODEL_YEARS:
        p = pbp(y)
        w = p.weather.fillna("").str.lower().str.split("temp:").str[0]
        out = p.roof.isin(["outdoors", "open"])
        p = p.assign(rain=(out & w.str.contains("rain|shower|drizzle") & ~w.str.contains("no rain|chance")).astype(float),
                     snow=(out & w.str.contains("snow|flurr") & ~w.str.contains("chance")).astype(float))
        f = nv("ftn_charting", f"ftn_charting_{y}")
        q = p[(p.pass_attempt == 1) & (p.sack != 1) & p.air_yards.notna() & p.receiver_player_id.notna()]
        P.append(q.merge(f[["nflverse_game_id", "nflverse_play_id", "is_contested_ball", "is_qb_out_of_pocket", "is_throw_away"]],
                         left_on=["game_id", "play_id"], right_on=["nflverse_game_id", "nflverse_play_id"]))
        F.append(p[p.field_goal_attempt == 1])
    p, f = pd.concat(P), pd.concat(F)
    X = pass_features(p.air_yards.to_numpy(float), p.is_contested_ball.eq(True).to_numpy(float), p.qb_hit.fillna(0).to_numpy(float), p.is_qb_out_of_pocket.eq(True).to_numpy(float))
    W = p[["rain", "snow"]].to_numpy()
    fit = lambda X, y: LogisticRegression(max_iter=2000).fit(X, y).coef_[0][-2:]
    c, i = fit(np.column_stack([X, W]), p.complete_pass), fit(np.column_stack([X, W]), p.interception)
    k = fit(np.column_stack([f.kick_distance, f[["rain", "snow"]]]), f.field_goal_result.eq("made"))
    print("Wetter, n Regen/Schnee:", W.sum(axis=0), "comp", c.round(3), "int", i.round(3), "fg", k.round(3))
    return {w: dict(comp=round(float(c[j]), 3), int=round(float(i[j]), 3), fg=round(float(k[j]), 3)) for j, w in enumerate(("rain", "snow"))}


if __name__ == "__main__":
    (OUT / "games").mkdir(exist_ok=True)
    raw = json.loads((OUT / "snaps.json").read_text(encoding="utf-8"))
    T = [template_info(s) for s in raw]
    wx = weather_model()
    for gid, year in GAMES.items():
        if len(sys.argv) > 2 and gid not in sys.argv[2:]:
            continue
        df = pbp(year)
        a = attributes(year, df)
        g = df[df.game_id == gid]
        f = g.iloc[0]
        plays = None if gid == "2017_01_KC_NE" else playbook(gid, year, df, a, T)
        dn = df[df.pass_oe.notna() & (df.season_type == "REG")]
        roster = {}
        part = nv("pbp_participation", f"pbp_participation_{year}")
        part = part[part.nflverse_game_id == gid]
        seen = {i for c in ("offense_players", "defense_players") for v in part[c].dropna() for i in v.split(";")}
        for i in seen:
            if i in a.index and a.num[i] == a.num[i] and a.grp[i] in NEED:
                roster[f"{a.team[i]}-{int(a.num[i])}"] = dict(n=a["name"][i], p=str(a.pos[i]), g=a.grp[i], a=card(a, i))
        o = dict(id=gid, wx=wx, temp=int(f.temp) if f.temp == f.temp else 70, wind=int(f.wind) if f.wind == f.wind else 0, sky=str(f.weather).split(" Temp")[0],
                 real=real_lines(df, gid), tilt={t: round(float(dn[dn.posteam == t].pass_oe.mean()) / 100, 3) for t in (f.home_team, f.away_team)},
                 roster=dict(sorted(roster.items())))
        dump = lambda v: json.dumps(v, ensure_ascii=False, separators=(",", ":"))
        body = dump(o)[:-1] + ',"plays":' + ("null" if plays is None else "[\n" + ",\n".join(map(dump, plays)) + "\n]") + "}\n"
        (OUT / "games" / f"{gid}.json").write_text(body, encoding="utf-8")
        print("  ", o["real"], o["tilt"], o["sky"], len(roster), "Spieler")
        for t in (f.home_team, f.away_team):
            print("   ", t, "; ".join(f"{v['n']} {v['p']} {v['a']}" for k, v in roster.items() if k.startswith(t + "-") and v["g"] in ("QB", "WR", "TE", "RB")))
            print("   ", t, "; ".join(f"{v['n']} {v['p']} {v['a']}" for k, v in roster.items() if k.startswith(t + "-") and v["g"] in ("DL", "LB", "DB", "OL"))[:1500])
