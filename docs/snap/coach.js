// Coach-Modus: Playsheet, Defense-Ansagen und ihre Wirkung. Ohne DOM, getestet in game/check-coach.mjs.
import * as E from "./engine.js";
import * as MT from "./match.js";

const cl = (v, a, b) => Math.max(a, Math.min(b, v));
export const CATS = { run: "Lauf", short: "Kurz", mid: "Mittel", deep: "Tief" };
export const DEF = {
  base: { name: "Ausgewogen", text: "Keine Lücke, kein Risiko" },
  run: { name: "Lauf stoppen", text: "Stark gegen den Lauf, anfällig für tiefe Pässe" },
  blitz: { name: "Blitz", text: "Mehr Sacks, schnelle Pässe tun weh" },
  deep: { name: "Tief absichern", text: "Nimmt tiefe Pässe weg, gibt Läufe und kurze Pässe her" },
};
export const TEMPO = { auto: "Normal", fast: "Hurry-up", slow: "Uhr runter" };
const cat = s => s.run || s.keep ? "run" : s.ay < 7 ? "short" : s.ay < 15 ? "mid" : "deep";
const passes = c => c !== "run";

// Womit rechnet die Defense? Liga-Tendenz in dieser Lage, verschoben durch deine letzten Ansagen
export function expects(G, M) {
  const p = MT.passProb(G, M), l = G.mix || [], t = l.reduce((a, [c, q]) => a + c - q, 0) / (l.length + 6);
  return { p, t, e: cl(p + .8 * t, .05, .97) };
}
// Playsheet: je Kategorie die drei Spielzüge, die am besten zur Lage passen. star: Vorschlag des Coordinators
export function sheet(G, M, lib, rnd = Math.random) {
  const m = MT.mood(G), rate = MT.rater(G, m, rnd), wide = G.conv ? 3 : 8;
  const all = lib.filter(s => s.off === G.off && !s.sack && (s.run || s.keep || (s.target != null && s.ay != null && s.ay <= G.yl + wide))).map(s => ({ id: s.id, c: rate(s), cat: cat(s), mirror: (G.used[s.id] || 0) % 2 ? true : rnd() < .5, used: G.used[s.id] || 0 })).sort((a, b) => a.c - b.c);
  const cats = Object.fromEntries(Object.keys(CATS).map(k => [k, all.filter(q => q.cat === k).slice(0, 3)]));
  const kick = G.conv ? (G.two ? null : "pat") : MT.kickCall(G, M), isPass = rnd() < MT.passProb(G, M), star = all.find(q => passes(q.cat) === isPass) || all[0];
  return { cats, star, kick, mood: m };
}
// Kicks, die in dieser Lage erlaubt und nicht völlig abwegig sind
export function kicks(G, M) {
  if (G.conv) return [["pat", "Extrapunkt"]];
  const l = [], lead = G.score[G.off] > G.score[MT.other(G, G.off)];
  if (G.yl + 18 <= 66) l.push(["fg", `Field Goal, ${G.yl + 18} yd, ${Math.round(MT.fgProb(M, G.yl) * 100)} %`]);
  if (G.down === 4 && G.yl > 30) l.push(["punt", "Punt"]);
  if ((G.q === 2 && G.clock < 60) || (G.q >= 4 && lead && G.clock < 150)) l.push(["kneel", "Abknien"]);
  return l;
}

// Wirkung einer Ansage. dy: Yards beim Lauf, air: Fangchance (Logit), sack: zusätzliche Sack-Chance, big: Yards nach dem Fang
export function mine(G, M, s) {
  const { p, t } = expects(G, M), u = Math.min(3, G.used[s.id] || 0), k = cat(s);
  if (k === "run") return { dy: 6 * t + 1.5 * (p - .55) - .35 * u + .2, air: 0, sack: 0, big: 1 };
  return { dy: 0, air: .05 - 2.5 * t - .5 * (p - .55) - .12 * u, sack: { short: .035, mid: .065, deep: .095 }[k] + .15 * Math.max(0, t), big: 1 };
}
export function theirs(call, s, rnd = Math.random) {
  const k = cat(s), quick = s.relT < 2.4;
  if (call === "run") return { dy: -1.9, air: k === "deep" ? .75 : .3, sack: -.02, big: 1.1 };
  if (call === "blitz") return { dy: rnd() < .42 ? -2.8 : 2.3, air: quick ? .4 : -.25, sack: quick ? .02 : .11, big: 1.5 };
  if (call === "deep") return { dy: 1.9, air: k === "deep" ? -.9 : k === "mid" ? -.25 : .32, sack: -.01, big: k === "short" ? 1.05 : .85 };
  return { dy: 0, air: 0, sack: 0, big: 1 };
}
export const throwEval = (M, s, fx) => {
  const v = E.evalThrow({ ...M, air: (M.air || 0) + fx.air }, s, s.players[s.target], s.relT);
  return fx.big === 1 ? v : { ...v, yac: v.yac.map(y => y > 0 ? y * fx.big : y) };
};
// Erwartete EPA einer Ansage, für den Vergleich mit dem Vorschlag des Coordinators
export function value(G, M, s) {
  const fx = mine(G, M, s), e0 = E.epBefore(M, s);
  if (s.run || s.keep) { const y = Math.min(s.yl, s.yds + fx.dy), a = Math.floor(y), k = y - a; return E.epAfter(M, s, a) * (1 - k) + E.epAfter(M, s, a + 1) * k - e0; }
  return (1 - fx.sack) * throwEval(M, s, fx).x + fx.sack * (E.epAfter(M, s, -7) - e0);
}
// Ausgang beim Snap festlegen; die Ansicht spielt ihn danach ab
export function plan(M, s, fx, rnd = Math.random) {
  if (s.run || s.keep) return { kind: "run", y: Math.min(s.yl, s.yds + Math.floor(fx.dy + rnd())) };
  if (s.sack && !(fx.sack < 0 && rnd() < .3)) return { kind: "sack" };
  if (!s.sack && rnd() < fx.sack) return { kind: "sack" };
  return s.target == null || s.ay == null ? { kind: "away" } : { kind: "throw" };
}
export const who = s => s.keep ? s.qbp : s.players[s.target];
// Ein Spielzug ohne Ansicht: für "Drive vorspulen" und die Prüfungen
export function resolve(M, s, fx, rnd = Math.random) {
  const o = plan(M, s, fx, rnd);
  if (o.kind === "run") return { kind: "run", y: o.y, who: who(s).name, dur: Math.max(4, (s.ball.length - 10 - s.snap) / E.HZ), oob: s.oob };
  if (o.kind === "sack") return { kind: "sack", y: Math.min(-1, E.evalSack(M, s, s.relT).y), dur: 5 };
  if (o.kind === "away") return { kind: "inc", y: 0, dur: 5 };
  return MT.passResult(M, s, throwEval(M, s, fx), rnd);
}
export const epaOf = (M, s, r) => r.kind === "int" ? -E.ep(M, 1, 10, cl(100 - (s.yl - (r.ay || 0)), 1, 99)) - E.epBefore(M, s) : E.epAfter(M, s, r.kind === "inc" ? 0 : r.y) - E.epBefore(M, s);
// Gegnerischer Spielzug: der Gegner wählt, ohne deine Defense zu kennen
export function foe(G, M, lib, rnd = Math.random) {
  const c = MT.call(G, M, lib, rnd); return c.type === "play" ? { id: c.list[0].id, mirror: c.list[0].mirror } : { kick: c.type };
}
export function note(G, s, M) {                    // eigene Ansage merken, bevor der Spielzug verbucht wird
  (G.mix ||= []).push([+passes(cat(s)), +MT.passProb(G, M).toFixed(2)]); if (G.mix.length > 12) G.mix.shift();
}
export function book(G, M, s, r, call) {           // Statistik des Coaches
  const C = G.cs ||= { on: 0, ox: 0, dn: 0, dx: 0, calls: {} }; if (G.conv) return;
  const x = epaOf(M, s, r); if (s.off === G.me) { C.on++; C.ox += x; } else { C.dn++; C.dx += x; if (call) { const q = C.calls[call] ||= [0, 0]; q[0]++; q[1] += x; } }
}
// Coordinator callt selbst: ein Spielzug, egal wer den Ball hat
export function auto(G, M, lib, rnd = Math.random, off = null, def = "base") {
  if (G.ko) { MT.kickAway(G, G.clock < 150 && G.score[G.opp] - G.score[G.me] <= 16, rnd); MT.advance(G, rnd); return; }
  const at = q => E.decode(lib.find(s => s.id === q.id), MT.situation(G), q.mirror, M.roster);
  if (G.off === G.me) {
    const sh = sheet(G, M, lib, rnd), c = off ? off(sh, at) : sh.kick ? { kick: sh.kick } : sh.star;
    if (c.kick) MT.kick(G, M, c.kick, rnd);
    else { const s = at(c), r = resolve(M, s, mine(G, M, s), rnd); book(G, M, s, r); note(G, s, M); MT.use(G, s.id); MT.play(G, r, rnd); }
  } else {
    const c = foe(G, M, lib, rnd);
    if (c.kick) MT.kick(G, M, c.kick, rnd);
    else { const k = typeof def === "function" ? def(G) : def, s = at(c), r = resolve(M, s, theirs(k, s, rnd), rnd); book(G, M, s, r, k); MT.use(G, s.id); MT.play(G, r, rnd); }
  }
  if (expiring(G)) MT.timeout(G);
  MT.advance(G, rnd);
}
// Die Uhr läuft in der Halbzeit aus, obwohl noch ein Timeout da ist
export const expiring = G => !G.done && !G.conv && G.clock <= 0 && G.ran > 1 && G.to[G.me] > 0 && (G.q === 2 && G.off === G.me || G.q === 4 && G.score[G.me] <= G.score[G.opp]);
