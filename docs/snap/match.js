// Regeln, Uhr und Playcalling für das ganze Spiel. Ohne DOM, getestet in game/check-match.mjs.
import * as E from "./engine.js";
import { TEAM } from "./venues.js";

export const other = (G, t) => t === (G.home || "NE") ? G.away || "KC" : G.home || "NE";
export const NAME = Object.fromEntries(Object.entries(TEAM).map(([t, q]) => [t, q.name]));
// home/away, first: wer den Eröffnungs-Kickoff bekam, po: Playoffs (Overtime ohne Remis), both: beide bekommen in der Overtime den Ball (Playoffs ab 2022)
const DUEL = { home: "NE", away: "KC", first: "NE", city: "Foxborough", po: false };
const cl = (v, a, b) => Math.max(a, Math.min(b, v));
const norm = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283 * r());
export const mmss = s => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
export const spotName = (G, off, yl) => yl === 50 ? "Mittellinie" : yl < 50 ? `${other(G, off)} ${yl}` : `${off} ${100 - yl}`;

export function create(me, qlen = 900, rnd = Math.random, V = DUEL) {
  const { home, away, first, po, both = po } = V, two = n => ({ [home]: n, [away]: n });
  const G = { v: 1, gid: V.id, home, away, first, po, both, wx: V.wx || "clear", me, opp: other(V, me), qlen, q: 1, clock: qlen, score: two(0), to: two(3), off: null, down: 1, ytg: 10, yl: 75,
    conv: false, ot: null, done: false, log: [], used: {}, recent: [], drives: 0, plays: two(0),
    st: { att: 0, cmp: 0, yds: 0, td: 0, int: 0, sk: 0, ru: 0, ry: 0, n: 0, x: 0, pro: 0 } };
  say(G, `Anpfiff in ${V.city}`, null);
  kickoff(G, first, rnd);                      // wie im echten Spiel
  return G;
}
export function say(G, txt, t = G.off, big = false) { G.log.push({ q: G.q, c: G.clock, t, txt, big }); if (G.log.length > 60) G.log.shift(); }
function start(G, team, yl) {
  G.off = team; G.yl = cl(Math.round(yl), 1, 99); G.down = 1; G.ytg = Math.min(10, G.yl); G.conv = false; G.drives++;
}
function kickoff(G, to, rnd) {
  if (G.done) return;
  if (G.coach && to === G.opp && G.q === 4 && G.clock > 0 && G.clock < 420 && diff(G, G.me) < 0) { G.ko = true; G.off = G.me; return; }      // Coach entscheidet: tief oder onside
  if (rnd() < 0.58) { start(G, to, 75); say(G, `Kickoff, Touchback. ${NAME[to]} an der eigenen 25`, to); }
  else { const y = Math.round(cl(24 + norm(rnd) * 6 + (rnd() < .04 ? 30 : 0), 8, 80)); run(G, 5); start(G, to, 100 - y); say(G, `Kickoff-Return bis zur ${spotName(G, to, 100 - y)}`, to); }
}
export function kickAway(G, onside, rnd = Math.random) {
  delete G.ko; if (!onside) { const c = G.coach; G.coach = false; kickoff(G, G.opp, rnd); G.coach = c; return; }
  const ok = rnd() < .1; run(G, 3); start(G, ok ? G.me : G.opp, ok ? 54 : 45); say(G, ok ? `Onside Kick erobert! Ball für die ${NAME[G.me]}` : `Onside Kick misslungen, ${NAME[G.opp]} am Ball`, G.off, true);
}
// Timeout des Coaches: holt die Zeit zurück, die nach dem letzten Spielzug abgelaufen ist
export function timeout(G) {
  if (!(G.ran > 1) || !(G.to[G.me] > 0)) return false;
  G.clock += G.ran - 1; G.ran = 0; G.to[G.me]--; say(G, `Timeout ${NAME[G.me]}, noch ${G.to[G.me]}`, G.me); return true;
}
const run = (G, s) => { G.clock = Math.max(0, G.clock - s); };
const late = G => G.q >= 4 ? G.clock < 300 : G.q === 2 && G.clock < 120;
const diff = (G, t) => G.score[t] - G.score[other(G, t)];

// Uhr nach dem Spielzug: Laufzeit, Two-Minute Warning, Timeouts, Zeit bis zum nächsten Snap
function clockAfter(G, dur, running, rnd) {
  const half = G.q === 2 || G.q === 4, b = G.clock, own = G.coach && G.off === G.me ? G.tempo : ""; run(G, dur); G.ran = 0;
  if (half && b > 120 && G.clock <= 120) { running = false; say(G, "Two-Minute Warning", null); }
  if (!running || !G.clock) return;
  const d = diff(G, G.off), hurry = late(G) && (G.q === 2 ? true : d < 0 || (d === 0 && G.clock < 120)), ice = G.q >= 4 && d > 0 && G.clock < 360;
  const need = hurry ? G.off : ice ? other(G, G.off) : null;
  if (need && !(G.coach && need === G.me) && G.clock < 120 && G.to[need] > 0 && (need !== G.off || G.clock < 75)) { G.to[need]--; run(G, 2); say(G, `Timeout ${NAME[need]}, noch ${G.to[need]}`, need); return; }
  let off = hurry ? 13 : ice ? 38 : 27 + rnd() * 9; if (own === "fast") off = 13; else if (own === "slow") off = 38;
  if (half && G.clock > 120 && G.clock - off <= 120) { G.clock = 120; say(G, "Two-Minute Warning", null); return; }
  const c = G.clock; run(G, off); if (G.coach) G.ran = c - G.clock;
}
// Vor jedem Snap aufrufen: beendet Viertel und Halbzeit
export function advance(G, rnd = Math.random) {
  while (G.clock <= 0 && !G.conv && !G.done) {
    G.ran = 0; delete G.ko;
    if (G.q === 1 || G.q === 3) { G.q++; G.clock = G.qlen; say(G, `${G.q}. Viertel`, null); }
    else if (G.q === 2) { G.q = 3; G.clock = G.qlen; G.to = { [G.off]: 3, [other(G, G.off)]: 3 }; say(G, `Halbzeit, ${line(G)}`, null, true); kickoff(G, other(G, G.first || "NE"), rnd); }
    else if (G.q > 4 && G.po && diff(G, G.me) === 0) { G.q++; G.clock = 900; say(G, "Weiter in der Overtime", null, true); }
    else if (G.q === 4 && diff(G, G.me) === 0) {
      G.q = 5; G.clock = Math.min(G.po ? 900 : 600, G.qlen); G.to = { [G.me]: 2, [G.opp]: 2 }; G.ot = { poss: 0 };
      const t = rnd() < .5 ? G.me : G.opp; say(G, `Overtime. ${NAME[t]} gewinnen den Münzwurf`, null, true); kickoff(G, t, rnd);
    } else end(G);
  }
}
const both = G => G.both ?? G.po;
const line = G => `${NAME[G.home || "NE"]} ${G.score[G.home || "NE"]}, ${NAME[G.away || "KC"]} ${G.score[G.away || "KC"]}`;
function end(G) { if (!G.done) { G.done = true; G.conv = false; say(G, `Endstand ${line(G)}`, null, true); } }
// Overtime Regular Season 2017/18: Touchdown entscheidet sofort, nach einem Field Goal im ersten Drive darf der Gegner antworten
function possOver(G, td = false) { if (!G.ot) return; G.ot.poss++; if (diff(G, G.me) && ((td && !both(G)) || G.ot.poss >= 2)) end(G); }

function turnover(G, team, yl, rnd) { possOver(G); if (!G.done) start(G, team, yl); }
function touchdown(G, team, rnd, txt) {
  G.score[team] += 6; say(G, `Touchdown ${NAME[team]}! ${txt}`, team, true); if (!both(G)) possOver(G, true); if (G.done) return;
  const d = diff(G, team), two = (G.q === 4 || (G.q > 4 && d < 0)) && [-2, -5, -10, 1, 5].includes(d);
  G.off = team;
  if (G.coach && team === G.me) { Object.assign(G, { conv: true, two, down: 1, yl: 2, ytg: 2 }); return; }
  if (two && team === G.me) { Object.assign(G, { conv: true, down: 1, yl: 2, ytg: 2 }); return; }
  if (two) { const ok = rnd() < .47; if (ok) G.score[team] += 2; say(G, `Two-Point Conversion ${ok ? "gut" : "gestoppt"}, ${line(G)}`, team); }
  else { const ok = rnd() < .94; if (ok) G.score[team]++; say(G, `Extrapunkt ${ok ? "gut" : "daneben"}, ${line(G)}`, team); }
  if (both(G)) possOver(G);
  kickoff(G, other(G, team), rnd);
}

// Ergebnis eines Spielzugs verbuchen. r: {kind: run|catch|inc|int|sack|scramble, y, ay, dur, oob, who}
export function play(G, r, rnd = Math.random) {
  const t = G.off, o = other(G, t), sit = `${G.down}. & ${G.ytg >= G.yl ? "Goal" : G.ytg}, ${spotName(G, t, G.yl)}`, who = r.who || "", Y = n => `${n < 0 ? "−" : ""}${Math.abs(n)} ${Math.abs(n) === 1 ? "Yard" : "Yards"}`;
  G.plays[t]++;
  if (G.conv) {
    const ok = r.kind !== "int" && r.kind !== "inc" && r.kind !== "sack" && r.y >= G.yl;
    if (ok) G.score[t] += 2; G.conv = false; say(G, `Two-Point Conversion ${ok ? "gut" : "gestoppt"}, ${line(G)}`, t, true); if (both(G)) possOver(G); kickoff(G, o, rnd); return;
  }
  const what = { run: `Lauf ${who}, ${Y(r.y)}`, catch: `Pass auf ${who}, ${Y(r.y)}`, inc: who ? `Pass auf ${who} unvollständig` : "Ball weggeworfen", int: `Pass auf ${who} abgefangen`, sack: `Sack, ${Y(r.y)}`, scramble: `${who} läuft selbst, ${Y(r.y)}` }[r.kind];
  if (r.kind === "int") {
    const spot = G.yl - r.ay, ret = Math.round(-Math.log(1 - rnd()) * 9), yl = spot <= 0 ? 80 : 100 - spot - ret;
    say(G, `${sit}: ${what}`, t, true); clockAfter(G, r.dur, false, rnd);
    if (yl <= 0) { possOver(G); if (!G.done) touchdown(G, o, rnd, "Pick Six"); } else turnover(G, o, yl, rnd);
    return;
  }
  const y = r.kind === "inc" ? 0 : Math.min(r.y, G.yl); G.yl -= y;
  if (G.yl <= 0) { clockAfter(G, r.dur, false, rnd); touchdown(G, t, rnd, what); return; }
  say(G, `${sit}: ${what}`, t);
  if (G.yl >= 100) {
    G.score[o] += 2; say(G, `Safety, ${line(G)}`, o, true); clockAfter(G, r.dur, false, rnd); possOver(G, true); if (!G.done) start(G, o, 62); return;
  }
  if (r.kind !== "inc" && rnd() < (r.kind === "sack" ? .035 : .007)) {
    say(G, `Fumble, Ball für die ${NAME[o]}`, o, true); clockAfter(G, r.dur, false, rnd); turnover(G, o, 100 - G.yl, rnd); return;
  }
  const first = y >= G.ytg, stop = r.kind === "inc" || (r.oob && late(G));
  if (first) { G.down = 1; G.ytg = Math.min(10, G.yl); } else { G.down++; G.ytg -= y; }
  if (G.down > 4) { say(G, "Turnover on Downs", o, true); clockAfter(G, r.dur, false, rnd); turnover(G, o, 100 - G.yl, rnd); return; }
  clockAfter(G, r.dur, !stop, rnd);
}
export const fgProb = (M, yl) => yl + 18 > 63 ? 0.02 : 1 / (1 + Math.exp(-(M.fg[0] + M.fg[1] * (yl + 18) + (M.fgAir || 0))));
export function kick(G, M, kind, rnd = Math.random) {
  const t = G.off, o = other(G, t), yl = G.yl;
  if (kind === "pat") {
    const ok = rnd() < .94; if (ok) G.score[t]++; G.conv = false; say(G, `Extrapunkt ${ok ? "gut" : "daneben"}, ${line(G)}`, t); if (both(G)) possOver(G); kickoff(G, o, rnd);
  } else if (kind === "fg") {
    const ok = rnd() < fgProb(M, yl); if (ok) G.score[t] += 3;
    say(G, `Field Goal aus ${yl + 18} Yards ${ok ? `gut, ${line(G)}` : "daneben"}`, t, true); clockAfter(G, 5, false, rnd);
    if (ok) { possOver(G); kickoff(G, o, rnd); } else turnover(G, o, Math.min(80, 100 - (yl + 7)), rnd);
  } else if (kind === "punt") {
    const g = Math.round(cl(46 + norm(rnd) * 7, 25, 65)), land = yl - g, ret = rnd() < .5 ? 0 : Math.round(-Math.log(1 - rnd()) * 8), to = land <= 0 ? (rnd() < .45 && land > -12 ? 100 - 5 - Math.floor(rnd() * 8) : 80) : 100 - land - ret;
    say(G, `Punt über ${g} Yards bis zur ${spotName(G, o, cl(to, 1, 99))}`, t); clockAfter(G, 9, false, rnd); turnover(G, o, Math.max(1, to), rnd);
  } else {                                                      // Kneel
    say(G, "Kneel Down", t); G.yl = Math.min(99, G.yl + 1); G.ytg++; G.down++; const d = other(G, t);
    run(G, 2); if (G.to[d] > 0 && G.clock > 0) { G.to[d]--; say(G, `Timeout ${NAME[d]}, noch ${G.to[d]}`, d); } else run(G, 40);
    if (G.down > 4 && G.clock > 0) turnover(G, d, 100 - G.yl, rnd);
  }
}

// ---------- Coach ----------
export function mood(G) {
  const d = diff(G, G.off);
  if (G.conv) return "conv";
  if (G.q === 2 && G.clock < 120) return G.yl > 80 && G.clock < 45 ? "sit" : "hurry";
  if (G.q >= 4 && G.clock < 360 && d < 0 && (G.clock < 240 || d < -8)) return "hurry";
  if (G.q >= 4 && G.clock < 120 && d === 0) return "hurry";
  if (G.q >= 4 && G.clock < 360 && d > 0) return "ice";
  return "base";
}
export function kickCall(G, M) {
  const d = diff(G, G.off), left = G.clock, o = other(G, G.off), m = mood(G), fg = fgProb(M, G.yl);
  if (G.q >= 4 && d > 0 && left < 40 * (4 - G.down) - 42 * Math.min(G.to[o], 4 - G.down) + 5) return "kneel";
  if (G.q === 2 && left < 25 && G.yl > 75 && G.down < 4) return "kneel";
  const lastFg = fg > .35 && ((G.q === 2 && left < 9) || (G.q >= 4 && left < 9 && d <= 0 && d >= -3) || (G.q >= 5 && d === 0 && G.ot.poss && G.yl < 25));
  if (lastFg) return "fg";
  if (G.down < 4) return null;
  const pc = M.conv[cl(G.ytg, 1, 20) - 1];
  if (G.q >= 4 && d < 0) {                                       // Rückstand spät: Field Goal nur, wenn es reicht
    if (d >= -3 && fg > .4) return "fg";
    if (left < 150 || (left < 300 && (d < -8 || G.ytg <= 5))) return null;
  }
  if (G.q >= 5 && d < 0) return null;
  const go = pc * Math.max(E.ep(M, 1, 10, Math.max(1, G.yl - G.ytg)), G.yl <= G.ytg ? 6.9 : 0) - (1 - pc) * E.ep(M, 1, 10, 100 - G.yl);
  const kickV = fg * 2.6 - (1 - fg) * E.ep(M, 1, 10, Math.min(80, 93 - G.yl > 0 ? 93 - G.yl : 1)), puntV = -E.ep(M, 1, 10, cl(100 - (G.yl - 41), 20, 88));
  const best = fg > .55 ? ["fg", kickV] : ["punt", puntV];
  return go > best[1] + .35 ? null : best[0];                    // Coaches entscheiden etwas vorsichtiger als das Modell
}
const depth = s => s.ay == null ? 5 : s.ay;
// Pass-Anteil der Liga in dieser Lage
export function passProb(G, M) {
  const m = mood(G), st = m === "hurry" ? 1 : m === "ice" ? 2 : 0, b = G.ytg < 3 ? 0 : G.ytg < 7 ? 1 : G.ytg < 11 ? 2 : 3;
  let pass = M.passRate[st][G.down - 1][b];
  pass = cl(pass + (M.tilt?.[G.off] || 0), .03, .98);           // Eigenheit des Teams in der echten Saison
  if (m === "conv") pass = .6;
  if (m === "sit") pass = .15;
  if (m === "hurry" && G.q >= 4 && G.clock < 120) pass = .97;
  return pass;
}
// Wie gut passt ein echter Spielzug zur Lage? Kleiner ist besser
export function rater(G, m, rnd) {
  const deep = m === "hurry" && G.clock < 12 && G.yl > 30;
  return s => {
    let c = Math.abs(Math.log(G.ytg + 1) - Math.log(s.ytg + 1)) * 1.3 + (s.down === G.down ? 0 : .35);
    if (G.yl <= 12) c += Math.abs(G.yl - s.yl) / 9; else if (s.yl < 12) c += 2.5; else c += Math.abs(G.yl - s.yl) / 70;
    if (!s.run) {
      const a = depth(s);
      if (a > G.yl + 8) c += 9;
      if (G.down >= 3 && a < G.ytg - 2) c += (G.ytg - a) / 5;
      if (m === "hurry" && s.form !== "SHOTGUN" && s.form !== "EMPTY") c += 1.5;
      if (m === "ice" || m === "sit") c += Math.max(0, a - 8) / 8;
      if (deep) c += Math.max(0, 40 - a) / 6;
      if (s.sack) c += .5;
    } else if (s.yds >= 40 && G.used[s.id]) c += 9;
    c += (G.used[s.id] || 0) * 1.1 + (G.recent.includes(s.id) ? 4 : 0);
    return c + rnd() * .9;
  };
}
// Spielzug zur Lage wählen: erst Lauf oder Pass nach Liga-Tendenz, dann der ähnlichste echte Spielzug
export function call(G, M, lib, rnd = Math.random, n = 3) {
  const special = G.conv ? null : kickCall(G, M);
  if (special) return { type: special };
  const m = mood(G), isPass = rnd() < passProb(G, M), rate = rater(G, m, rnd);
  const list = lib.filter(s => s.off === G.off).map(s => ({ s, c: rate(s) + (s.run === !isPass ? 0 : 6) })).sort((a, b) => a.c - b.c).slice(0, n)
    .map(({ s }) => ({ id: s.id, mirror: (G.used[s.id] || 0) % 2 ? true : rnd() < .5 }));
  return { type: "play", list, mood: m };
}
export function use(G, id) { G.used[id] = (G.used[id] || 0) + 1; G.recent.push(id); if (G.recent.length > 6) G.recent.shift(); }
export const situation = G => ({ yl: G.yl, down: G.down, ytg: G.ytg, q: G.q, clock: mmss(G.clock), so: G.score[G.off], sd: G.score[other(G, G.off)] });

// Ein Spielzug ohne Spieler: Läufe mit echtem Raumgewinn, Pässe nach Modell gewürfelt
export function auto(G, M, lib, rnd = Math.random, pick) {
  const c = call(G, M, lib, rnd);
  if (c.type !== "play") { kick(G, M, c.type, rnd); advance(G, rnd); return c; }
  const { id, mirror } = c.list[0], raw = lib.find(s => s.id === id); use(G, id);
  if (raw.run) play(G, { kind: "run", y: raw.yds, who: raw.players[raw.keep ? 0 : raw.target][2], dur: 5, oob: raw.oob }, rnd);
  else {
    const s = E.decode(raw, situation(G), mirror, M.roster);
    if (pick) { const r = pick(s); play(G, r, rnd); }
    else if (s.sack) play(G, { kind: "sack", y: raw.yds, dur: 5 }, rnd);
    else if (s.target == null) play(G, { kind: "inc", dur: 5 }, rnd);
    else play(G, passResult(M, s, E.evalPro(M, s), rnd), rnd);
  }
  advance(G, rnd); return c;
}
export function passResult(M, s, v, rnd = Math.random) {
  const o = E.roll(M, s, v, rnd), side = Math.min(v.to.y, E.WIDTH - v.to.y);
  return { kind: o.kind === "td" ? "catch" : o.kind, y: o.y, ay: v.ay, who: v.r.name, dur: v.t + v.tf + 1 + Math.max(0, (o.y - v.ay) / 7), oob: side < 5 && rnd() < .6 };
}

// ---------- Ansage ----------
const FORM = { SHOTGUN: "Shotgun", SINGLEBACK: "Singleback", I_FORM: "I-Formation", EMPTY: "Empty", PISTOL: "Pistol", JUMBO: "Jumbo" };
export function route(s, r) {
  const e = Math.min(r.path.length - 1, Math.max(s.arr, s.snap + 22)), a = r.path[s.snap], z = r.path[e], y0 = s.ball[0].y, sg = Math.sign(a.y - y0) || 1;
  const depth = Math.max(...r.path.slice(s.snap, e + 1).map(p => p.x)) - s.los, moved = Math.hypot(z.x - a.x, z.y - a.y), k = r.path[Math.max(s.snap, e - 9)];
  const vx = z.x - k.x, out = (z.y - k.y) * sg, lat = (z.y - a.y) * sg;
  if (moved < 3.5 && depth < 2) return "Block";
  if (depth < 3) return r.pos === "RB" || r.pos === "FB" ? (Math.abs(lat) > 5 ? "Swing" : "Checkdown") : Math.abs(lat) > 3 ? (lat > 0 ? "Flat" : "Drag") : "Screen";
  if (vx < -.8) return depth > 11 ? "Comeback" : "Curl";
  if (vx > 0 && Math.abs(out) < .4 * vx) return depth > 13 ? "Go" : "Seam";
  if (Math.abs(out) > 1.2 * Math.max(vx, .01)) return Math.abs(out) < 1.5 ? "Curl" : out > 0 ? "Out" : depth > 9 ? "Dig" : "Cross";
  return out > 0 ? (depth > 9 ? "Corner" : "Flat") : depth > 9 ? "Post" : "Slant";
}
export function describe(s) {
  const y0 = s.ball[0].y, l = s.recv.filter(r => r.path[s.snap].y - y0 > 3).length, r = s.recv.filter(r => y0 - r.path[s.snap].y > 3).length;
  const form = `${FORM[s.form] || "Gun"}${l === r ? "" : (Math.max(l, r) >= 3 ? " Trips" : " Strong") + (l > r ? " links" : " rechts")}`;
  const t = s.target == null ? null : s.players[s.target];
  if (s.run || s.keep) {
    const flip = { left: "rechts", right: "links" }, d = s.mirror ? flip[s.gap[0]] : { left: "links", right: "rechts" }[s.gap[0]];
    const g = { end: "Sweep", tackle: "Off Tackle", guard: "Inside Zone", "": "Dive" }[s.gap[1]] || "Dive";
    if (s.keep) return { form, name: `QB Keeper${d ? " " + d : " Mitte"}`, who: s.qbp.name, run: true, keep: true, routes: [] };
    return { form, name: `${g}${d ? " " + d : " Mitte"}`, who: t.name, run: true, routes: [] };
  }
  const routes = s.recv.map(p => ({ r: p, name: route(s, p) })), main = t && routes.find(q => q.r === t);
  const screen = s.ay != null && s.ay <= 0 && t;
  return { form, name: screen ? `Screen ${t.name}` : main && main.name !== "Block" ? `${main.name} ${t.name}` : t ? `Quick ${t.name}` : "Vier Routen, freie Wahl", who: t?.name, run: false, routes, screen };
}
export function speech(G, M, c, d, rnd = Math.random) {
  const df = diff(G, G.off), need = G.ytg >= G.yl ? "in die Endzone" : `${G.ytg} ${G.ytg === 1 ? "Yard" : "Yards"}`, one = a => a[Math.floor(rnd() * a.length)], pts = Math.abs(df);
  if (c.type === "fg") return `Kicking Team raus. Field Goal aus ${G.yl + 18} Yards, das nehmen wir mit.`;
  if (c.type === "punt") return `${G.ytg} Yards sind zu weit. Wir punten und spielen auf Feldposition.`;
  if (c.type === "kneel") return G.q === 2 ? "Wir nehmen die Halbzeit. Knie runter." : "Victory Formation. Ball sichern, Knie runter.";
  const p = d.keep ? "Du behältst ihn, lauf selbst!" : d.run ? `${d.who} trägt den Ball.` : d.who ? `Erster Read ist ${d.who}.` : "Nimm, was offen ist.";
  if (G.conv) return `Wir gehen für zwei! ${p}`;
  const m = c.mood, T = mmss(G.clock);
  if (m === "hurry" && G.clock < 12 && G.yl > 30) return `Letzte Chance, ${T} auf der Uhr. Wirf ihn tief!`;
  if (G.down === 4) return one([`Wir spielen es aus! Vierter Versuch, ${need}. ${p}`, `Keine Punts jetzt. Hol mir ${need}. ${p}`]);
  if (m === "hurry") return one([G.q === 2 ? `Two-Minute Drill, ${T} bis zur Pause. ${p}` : df < 0 ? `${pts} ${pts === 1 ? "Punkt" : "Punkte"} hinten, ${T} zu spielen. Tempo! ${p}` : `Unentschieden, ${T} übrig. ${p}`, `Schau auf die Uhr, ${T}. Seitenlinie nutzen. ${p}`]);
  if (m === "ice") return d.run ? `Wir führen mit ${pts}. Uhr laufen lassen, im Feld bleiben. ${p}` : `Wir brauchen das First Down, dann ist die Uhr unser Freund. ${p} Kein Risiko.`;
  if (m === "sit") return `Tief in der eigenen Hälfte, kurz vor der Pause. Nichts verschenken. ${p}`;
  if (G.yl <= 10) return one([`Goal Line in Sicht, noch ${G.yl}. ${p}`, `Red Zone, hier wird es eng. ${p}${d.run ? "" : " Schnell raus mit dem Ball."}`]);
  if (G.yl >= 93) return `Wir stehen an der eigenen ${100 - G.yl}. Erst mal Luft verschaffen. ${p}`;
  if (G.down === 3 && G.ytg >= 7) return one([`Dritter und lang, wir brauchen ${need}. ${p}`, `${need} zum First Down. Gib den Routen Zeit. ${p}`]);
  if (G.down === 3) return one([`Dritter Versuch, noch ${need}. Beweg die Ketten. ${p}`, `Nur ${need}. ${p}`]);
  if (G.down === 2 && G.ytg >= 9) return `Zweiter und lang. Hol die Hälfte zurück. ${p}`;
  if (!d.run && (d.routes.find(q => q.r.name === d.who)?.name.match(/Go|Post|Corner/))) return one([`Wir gehen tief. ${p}`, `Zeit für einen Shot. ${p} Ist er zu, nimm den Checkdown.`]);
  return one([`${G.down === 1 ? "Neuer Satz Downs" : "Im Rhythmus bleiben"}. ${p}`, d.run ? `Wir setzen das Laufspiel durch. ${p}` : `Rhythmus finden. ${p}`]);
}
