// Simuliert ganze Spiele und prüft Regeln und Balance:  node game/check-match.mjs [Spiele]
import { readFileSync } from "node:fs";
import assert from "node:assert";
import * as E from "../docs/snap/engine.js";
import * as G from "../docs/snap/match.js";
const load = f => JSON.parse(readFileSync(new URL("../docs/snap/" + f, import.meta.url)));
const M = load("model.json"), lib = load("snaps.json"), N = +process.argv[2] || 60;
let seed = 7; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const pickers = {
  Modellgegner: null,
  "bester Read": s => { const o = E.options(M, s, Math.max(.8, s.relT - .05))[0]; return G.passResult(M, s, o, rnd); },
  Zufallswurf: s => { const o = E.options(M, s, Math.max(.8, s.relT - .05)); return G.passResult(M, s, o[Math.floor(rnd() * o.length)], rnd); },
};
for (const [name, pick] of Object.entries(pickers)) {
  const r = { me: 0, opp: 0, win: 0, plays: 0, kinds: {}, ot: 0, pass: 0, all: 0, rep: 0 };
  for (let i = 0; i < N; i++) {
    const g = G.create(i % 2 ? "NE" : "KC", i % 5 ? 900 : 300, rnd); let k = 0;
    while (!g.done) {
      assert(++k < 400, "Endlosspiel"); assert(g.yl >= 1 && g.yl <= 99 && g.down >= 1 && g.down <= 4 && g.ytg >= 1 && g.clock >= 0, JSON.stringify(g));
      const mine = g.off === g.me, c = G.auto(g, M, lib, rnd, mine ? pick : null);
      if (mine) { r.kinds[c.type] = (r.kinds[c.type] || 0) + 1; if (c.type === "play") { r.all++; r.pass += !lib.find(s => s.id === c.list[0].id).run; } }
    }
    if (i % 5) { r.me += g.score[g.me]; r.opp += g.score[g.opp]; r.plays += g.plays[g.me]; }
    r.win += g.score[g.me] > g.score[g.opp]; r.ot += !!g.ot;
  }
  const n = N - Math.ceil(N / 5);
  console.log(name.padEnd(14), "Punkte", (r.me / n).toFixed(1), ":", (r.opp / n).toFixed(1), "Siege", (r.win / N).toFixed(2), "Plays/Team", (r.plays / n).toFixed(0), "Passquote", (r.pass / r.all).toFixed(2), "OT", r.ot, JSON.stringify(r.kinds));
}
// Ansagen zu typischen Lagen
for (const [t, o] of Object.entries({ "1&10": {}, "3&12": { down: 3, ytg: 12 }, "3&1": { down: 3, ytg: 1 }, "Goal": { yl: 4, ytg: 4 }, "4&2 Mitte": { down: 4, ytg: 2, yl: 45 }, "4&9 eigene 30": { down: 4, ytg: 9, yl: 70 }, "4&6 KC 20": { down: 4, ytg: 6, yl: 20 },
  "-4, 1:10": { q: 4, clock: 70, score: { NE: 20, KC: 24 } }, "+3, 3:00": { q: 4, clock: 180, score: { NE: 24, KC: 21 } }, "+3, 0:50": { q: 4, clock: 50, score: { NE: 24, KC: 21 }, to: { NE: 0, KC: 0 } }, "-2, 0:06 KC 25": { q: 4, clock: 6, yl: 25, score: { NE: 20, KC: 22 } }, "-6, 0:05": { q: 4, clock: 5, yl: 55, score: { NE: 20, KC: 26 } } })) {
  const g = Object.assign(G.create("NE", 900, rnd), { off: "NE", down: 1, ytg: 10, yl: 60 }, o), c = G.call(g, M, lib, rnd);
  let d = null; if (c.type === "play") d = G.describe(E.decode(lib.find(s => s.id === c.list[0].id), G.situation(g), c.list[0].mirror));
  console.log(t.padEnd(16), c.type.padEnd(6), d ? `[${d.form}, ${d.name}] {${d.routes.map(q => q.r.name + " " + q.name).join(", ")}}` : "", "|", G.speech(g, M, c, d, rnd));
}
// Scramble: Wert, wenn der QB nach 2,5 s losläuft
const y = []; for (const raw of lib.filter(s => !s.run)) { const s = E.decode(raw); s.canRun = true; E.startLive(s); let t = 0, r; while (!(r = E.step(s, t, 1 / 60, ...(t < 1.6 ? [0, 0] : Math.abs(s.live.free ? s.live.y - s.ball[0].y : 0) < 6 && !s.live.run ? [.1, 1] : [1, .3])))) t += 1 / 60; y.push(r === true ? E.evalSack(M, s, t).y : Math.min(raw.yl, Math.floor(s.live.x - s.los))); }
y.sort((a, b) => a - b); console.log("Scramble Yards: Mittel", (y.reduce((a, b) => a + b) / y.length).toFixed(1), "Quartile", y[18], y[37], y[56], "max", y.at(-1));
