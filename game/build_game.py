"""Baut die Daten fuer das Snap-Spiel (docs/snap/model.json, docs/snap/snaps.json).

Quellen
  - NFL Big Data Bowl (oeffentliches Repo): Tracking KC @ NE, 07.09.2017, 10 Hz
  - nflverse: Play-by-Play, FTN-Charting, Participation

Braucht zusaetzlich zu requirements.txt: scikit-learn. Danach pruefen: node game/check.mjs
Aufruf:  python game/build_game.py [cache-ordner]
"""
import json
import pathlib
import sys
import urllib.request

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.linear_model import LogisticRegression

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "snap"
CACHE = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / ".cache")
BDB = "https://raw.githubusercontent.com/nfl-football-ops/Big-Data-Bowl/master/Data/"
NFLV = "https://github.com/nflverse/nflverse-data/releases/download/"
GAME, GAME_ID = 2017090700, "2017_01_KC_NE"
MODEL_YEARS = [2022, 2023, 2024]
# Scramble, Trickspielzug, annullierter TD, Foul mit verfaelschtem EPA
EXCLUDE = {2082, 2874, 3528, 3222}
SERIES = 5
YTG = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30]
YL = [1, 2, 3, 4, 5, 7] + list(range(10, 100, 5)) + [99]
AY_BINS = [-99, 0, 5, 10, 15, 20, 30, 99]


def get(url):
    CACHE.mkdir(exist_ok=True, parents=True)
    f = CACHE / url.rsplit("/", 1)[1]
    if not f.exists():
        print("lade", url)
        tmp = f.with_name(f.name + ".part")
        urllib.request.urlretrieve(url, tmp)
        tmp.rename(f)
    return f


def pbp(year):
    return pd.read_parquet(get(f"{NFLV}pbp/play_by_play_{year}.parquet"))


def ep_grid(df):
    """EP(Down, Distanz, Yardline) aus nflfastR-ep, geglaettet. Letzte 2 Min. je Haelfte raus."""
    d = df[df.play_type.isin(["pass", "run", "punt", "field_goal"]) & df.ep.notna()
           & df.down.notna() & (df.half_seconds_remaining > 120)]
    grid = []
    for down in range(1, 5):
        x = d[d.down == down]
        m = HistGradientBoostingRegressor(monotonic_cst=[-1, -1], max_iter=150,
                                          min_samples_leaf=60, learning_rate=.08)
        m.fit(x[["ydstogo", "yardline_100"]].to_numpy(), x.ep)
        q = np.array([[min(t, y), y] for t in YTG for y in YL], float)
        grid.append(m.predict(q).reshape(len(YTG), len(YL)).round(3).tolist())
    return grid


def pass_features(ay, contested, pressure, outside):
    deep = np.maximum(ay - 15, 0)
    short = np.minimum(ay, 0)
    return np.column_stack([ay, deep, short, contested, pressure, contested * ay / 10, outside])


def pass_model():
    """Completion, INT und YAC nach Air Yards, Contested, Out of Pocket (FTN) und Druck (Participation)."""
    parts = []
    for y in MODEL_YEARS:
        f = pd.read_parquet(get(f"{NFLV}ftn_charting/ftn_charting_{y}.parquet"))
        q = pd.read_parquet(get(f"{NFLV}pbp_participation/pbp_participation_{y}.parquet"))
        p = pbp(y).merge(f, left_on=["game_id", "play_id"],
                         right_on=["nflverse_game_id", "nflverse_play_id"], suffixes=("", "_f"))
        parts.append(p.merge(q[["nflverse_game_id", "play_id", "was_pressure"]],
                             on=["nflverse_game_id", "play_id"]))
    p = pd.concat(parts)
    p = p[(p.pass_attempt == 1) & (p.sack != 1) & p.air_yards.notna() & p.was_pressure.notna()
          & ~p.is_throw_away.eq(True) & p.receiver_player_id.notna() & (p.two_point_attempt != 1)]
    con, pr = p.is_contested_ball.eq(True).astype(float), p.was_pressure.eq(True).astype(float)
    oop = p.is_qb_out_of_pocket.eq(True).astype(float)
    X = pass_features(p.air_yards.to_numpy(float), con.to_numpy(), pr.to_numpy(), oop.to_numpy())
    out = {}
    for name, y in [("comp", p.complete_pass), ("int", p.interception)]:
        m = LogisticRegression(max_iter=2000).fit(X, y)
        out[name] = [round(v, 4) for v in [m.intercept_[0], *m.coef_[0]]]
    c = p.assign(con=con)[p.complete_pass.eq(1) & p.yards_after_catch.notna()]
    # YAC-Dezile nur aus Plays mit Platz nach vorn (sonst deckelt die Endzone)
    goal = c[(c.yardline_100 <= 10) & (c.air_yards < c.yardline_100)]  # enges Feld: eigene Tabelle
    c = c[c.yardline_100 - c.air_yards > 25]
    qs = np.arange(.05, 1, .1)
    yac = [[c[(c.con == k) & (c.air_yards > lo) & (c.air_yards <= hi)].yards_after_catch
            .quantile(qs).round(1).tolist() for lo, hi in zip(AY_BINS, AY_BINS[1:])] for k in (0, 1)]
    # Vor der Goalline: Anteil des Restwegs zur Endzone, der nach dem Fang geschafft wird (1 = TD)
    share = (goal.yards_after_catch / (goal.yardline_100 - goal.air_yards)).clip(-1, 1)
    out["yacGoal"] = [[share[(goal.con == k) & ((goal.air_yards > 0) == far)].quantile(qs).round(2).tolist()
                       for far in (False, True)] for k in (0, 1)]
    out.update(yac=yac, ayBins=AY_BINS[1:-1])
    out["rates"] = {"n": len(p), "contested": round(con.mean(), 4), "pressure": round(pr.mean(), 4),
                    "comp": round(p.complete_pass.mean(), 4), "int": round(p.interception.mean(), 4)}
    return out


def season_table(df):
    d = df[(df.season_type == "REG") & (df.qb_dropback == 1) & (df.qb_scramble != 1)
           & (df.qb_spike != 1) & (df.two_point_attempt != 1) & df.epa.notna()
           & ((df.pass_attempt == 1) | (df.sack == 1)) & df.passer_player_id.notna()]
    g = d.groupby("passer_player_id").agg(name=("passer_player_name", "last"), team=("posteam", "last"),
                                          n=("epa", "size"), epa=("epa", "mean"))
    g = g[g.n >= 200].sort_values("epa", ascending=False)
    return [dict(name=r["name"], team=r.team, n=int(r.n), epa=round(r.epa, 4)) for _, r in g.iterrows()]


def tendencies(df):
    """Passquote der Liga nach Lage, Down und Distanz; dazu Field-Goal- und Conversion-Quoten."""
    d = df[df.play_type.isin(["pass", "run"]) & df.down.notna() & (df.qb_kneel != 1) & (df.qb_spike != 1)]
    late = (d.qtr == 4) & (d.game_seconds_remaining < 360)
    state = np.select([(late & (d.score_differential < 0)) | ((d.qtr == 2) & (d.half_seconds_remaining < 120)),
                       late & (d.score_differential > 0)], [1, 2], 0)
    dist = np.digitize(d.ydstogo, [3, 7, 11])
    g = d.assign(s=state, b=dist, p=(d.qb_dropback == 1).astype(float)).groupby(["s", "down", "b"]).p.mean()
    rate = [[[round(float(g.get((s, k, b), .6)), 3) for b in range(4)] for k in (1, 2, 3, 4)] for s in range(3)]
    f = df[df.field_goal_attempt == 1]
    fg = LogisticRegression(max_iter=1000).fit(f[["kick_distance"]].to_numpy(float), f.field_goal_result.eq("made"))
    t = d[d.down.isin([3, 4])]
    conv = t.assign(y=t.ydstogo.clip(upper=20)).groupby("y").first_down.mean()
    return dict(passRate=rate, fg=[round(float(fg.intercept_[0]), 3), round(float(fg.coef_[0][0]), 4)],
                conv=[round(float(conv.get(y, 0)), 3) for y in range(1, 21)])


def real_lines(df17):
    g, out = df17[df17.game_id == GAME_ID], {}
    for t in ("NE", "KC"):
        d = g[(g.posteam == t) & (g.pass_attempt == 1) & (g.two_point_attempt != 1)]
        a = d[d.sack != 1]
        out[t] = dict(qb=d.passer_player_name.mode()[0], att=len(a), cmp=int(a.complete_pass.sum()), yds=int(a.passing_yards.sum()),
                      td=int(a.pass_touchdown.sum()), int=int(a.interception.sum()), sk=int(d.sack.sum()), epa=round(float(d.epa.mean()), 3))
    f = g.iloc[-1]
    out["score"] = {f.home_team: int(f.home_score), f.away_team: int(f.away_score)}
    return out


def snaps(df17):
    t = pd.read_csv(get(f"{BDB}tracking_gameId_{GAME}.csv"))
    pos = pd.read_csv(get(BDB + "players.csv")).set_index("nflId").PositionAbbr
    meta = pd.read_csv(get(BDB + "plays.csv"))
    meta = meta[meta.gameId == GAME].set_index("playId")
    base = (df17.game_id == GAME_ID) & ~df17.play_id.isin(EXCLUDE)
    run = (df17.play_type == "run") & (df17.qb_dropback != 1) & (df17.qb_kneel != 1) & (df17.penalty != 1) \
        & df17.down.notna() & df17.play_id.isin(t.playId)
    g = df17[base & ((df17.qb_dropback == 1) | run)]
    out = []
    for _, r in g.iterrows():
        x = t[t.playId == r.play_id]
        ev = x[x.event.notna()].groupby("event")["frame.id"].min()
        if "ball_snap" not in ev and "snap_direct" not in ev:
            print("ohne Snap-Event:", int(r.play_id))
            continue
        snap = int(ev.get("ball_snap", ev.get("snap_direct")))
        sack, isrun = r.sack == 1, r.qb_dropback != 1
        rel = ev.reindex(["qb_sack", "first_contact"] if sack else ["pass_forward", "pass_shovel"])
        rel = snap + 10 if isrun else int(rel.dropna().iloc[0])
        if isrun and "handoff" in ev:
            rel = int(ev["handoff"])
        arr = ev.reindex(["pass_arrived", "pass_outcome_caught", "pass_outcome_incomplete"]).dropna()
        arr = rel if sack or isrun else int(arr.min())
        start, n = max(1, snap - 10), int(x["frame.id"].max())
        side = "home" if r.posteam == r.home_team else "away"
        ball = x[x.team == "ball"]
        bx = float(ball[ball["frame.id"] == start].x.iloc[0])  # vor dem Snap: Ball liegt an der LOS
        # Offense soll immer nach rechts angreifen
        at = x[(x["frame.id"] == snap) & (x.team != "ball")]
        flip = at[at.team == side].x.mean() > at[at.team != side].x.mean()
        assert abs((bx if not flip else 120 - bx) - (110 - r.yardline_100)) < 1.6, (r.play_id, bx, flip)

        def path(d):
            d = d[d["frame.id"] >= start].set_index("frame.id")[["x", "y"]]
            d = d.reindex(range(start, n + 1)).interpolate(limit_direction="both")
            a = d.to_numpy()
            if flip:
                a = np.array([120, 160 / 3]) - a
            a = np.rint(a * 10).astype(int)
            return np.vstack([a[:1], np.diff(a, axis=0)]).T.ravel().tolist()

        players, target = [], None
        for pid, d in x[x.team != "ball"].groupby("nflId"):
            off = d.team.iloc[0] == side
            p = pos.get(pid, "?")
            last = d.displayName.iloc[0].split(" ", 1)[-1]
            role = ("Q" if p == "QB" else "R" if p in ("WR", "TE", "RB", "FB") else "L") if off else "D"
            players.append([role, int(d.jerseyNumber.iloc[0]), last, p, path(d)])
        players.sort(key=lambda p: "QRLD".index(p[0]))
        if [p[0] for p in players].count("Q") != 1 or players[0][2] not in ("Brady", "Smith"):
            continue
        if isrun:
            sur = r.rusher_player_name.split(".", 1)[1]
            target = [i for i, p in enumerate(players) if p[0] in "RQ" and p[2] == sur]
            if len(target) != 1 or target[0] == 0:
                print("Lauf ohne klaren Träger:", int(r.play_id), r.rusher_player_name)
                continue
            target = target[0]
        elif isinstance(r.receiver_player_name, str):
            sur = r.receiver_player_name.split(".", 1)[1]
            target = [i for i, p in enumerate(players) if p[0] == "R" and p[2] == sur]
            if r.receiver_player_name == "R.Travis":  # spaeter umbenannt: Ross Travis
                target = [i for i, p in enumerate(players) if p[2] == "Travis"]
            assert len(target) == 1, (r.play_id, r.receiver_player_name, [p[2] for p in players])
            target = target[0]
        res = ("Sack" if sack else "Touchdown" if r.pass_touchdown == 1
               else "Fang" if r.complete_pass == 1 else "Unvollständig")
        if isrun:
            res = "Lauf"
        form = meta.offenseFormation.get(int(r.play_id))
        out.append(dict(
            id=int(r.play_id), run=bool(isrun), form=form if isinstance(form, str) else "",
            gap=[r.run_location if isinstance(r.run_location, str) else "middle", r.run_gap if isinstance(r.run_gap, str) else ""] if isrun else None,
            oob=bool("out_of_bounds" in ev), off=r.posteam, deff=r.defteam, q=int(r.qtr), clock=r.time,
            down=int(r.down), ytg=int(r.ydstogo), yl=int(r.yardline_100),
            so=int(r.posteam_score), sd=int(r.defteam_score), qb="T.Brady" if r.posteam == "NE" else "A.Smith",
            snap=snap - start, rel=rel - start, arr=arr - start, target=target, sack=bool(sack),
            res=res, yds=int(r.yards_gained), ay=None if pd.isna(r.air_yards) else int(r.air_yards),
            epa=round(float(r.epa), 3), ball=path(ball), players=players))
    # Serien: beide QBs gleichmaessig verteilen, innerhalb der Serie chronologisch
    rng = np.random.default_rng(7)
    k = 0
    for team in ("NE", "KC"):
        idx = [i for i, s in enumerate(out) if s["off"] == team and not s["run"]]
        for i in rng.permutation(idx):
            out[i]["series"] = k % SERIES + 1
            k += 1
    return sorted(out, key=lambda s: (s.setdefault("series", 0), s["id"]))


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    p17 = pbp(2017)
    dump = dict(ensure_ascii=False, separators=(",", ":"))
    s = snaps(p17)
    (OUT / "snaps.json").write_text(
        "[\n" + ",\n".join(json.dumps(x, **dump) for x in s) + "\n]\n", encoding="utf-8")
    model = dict(ytg=YTG, yl=YL, ep=ep_grid(pd.concat([p17] + [pbp(y) for y in MODEL_YEARS])),
                 **pass_model(), season=season_table(p17), real=real_lines(p17),
                 **tendencies(pd.concat([p17] + [pbp(y) for y in MODEL_YEARS])))
    (OUT / "model.json").write_text(json.dumps(model, **dump) + "\n", encoding="utf-8")
    print(sum(not x["run"] for x in s), "Paesse,", sum(x["run"] for x in s), "Laeufe;", model["comp"], model["int"], model["rates"])
    print(model["season"][:4], len(model["season"]))
