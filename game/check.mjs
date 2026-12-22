// Prüft Kalibrierung und Spielbalance:  node game/check.mjs
import { readFileSync } from "node:fs";
import * as E from "../docs/snap/engine.js";
const load = f => JSON.parse(readFileSync(new URL("../docs/snap/" + f, import.meta.url)));
const m = load("model.json"), S = load("snaps.json").filter(s => !s.run).map(E.decode);
const avg = a => a.reduce((x, y) => x + y, 0) / a.length, f = v => v.toFixed(3);
const pro = S.map(s => E.evalPro(m, s)), T = pro.map((p, i) => ({ p, s: S[i] })).filter(o => o.p.kind === "throw");
console.log("Kalibrierung, echte Würfe (n=" + T.length + ")");
console.log("  contested", f(avg(T.map(o => o.p.con))), "Liga", m.rates.contested);
console.log("  pressure ", f(avg(T.map(o => o.p.pr))), "Liga", m.rates.pressure);
console.log("  comp     ", f(avg(T.map(o => o.p.pc))), "echt", f(avg(T.map(o => +(o.s.res !== "Unvollständig")))), "Liga", m.rates.comp);
console.log("  int      ", f(avg(T.map(o => o.p.pi))), "Liga", m.rates.int);
console.log("  Air Yards Abweichung (Median)", T.map(o => Math.abs(o.p.ay - o.s.ay)).sort((a, b) => a - b)[T.length >> 1]);
for (const [a, b] of [[-99, 0], [0, 10], [10, 20], [20, 99]]) {
  const g = T.filter(o => o.p.ay > a && o.p.ay <= b);
  console.log(`  Air Yards (${a},${b}] n=${g.length} contested`, f(avg(g.map(o => o.p.con))), "comp", f(avg(g.map(o => o.p.pc))), "echt", f(avg(g.map(o => +(o.s.res !== "Unvollständig")))), "sep", f(avg(g.map(o => o.p.sep))));
}
const c = T.filter(o => o.s.res !== "Unvollständig"), i = T.filter(o => o.s.res === "Unvollständig");
let auc = 0; for (const a of c) for (const b of i) auc += a.p.pc > b.p.pc ? 1 : a.p.pc === b.p.pc ? .5 : 0;
console.log("  AUC Completion", f(auc / c.length / i.length));
for (const t of ["NE", "KC"]) {
  const k = S.map((s, j) => j).filter(j => S[j].off === t);
  console.log(" ", t, "xEPA", f(avg(k.map(j => pro[j].x))), "echte EPA", f(avg(k.map(j => S[j].epa))));
}
console.log("Strategien, xEPA/Attempt");
const safe = (s, t) => Math.min(t, E.sackTime(s) - .05);
const strat = {
  Profi: (s, j) => pro[j].x,
  "Zufallsziel": s => avg(E.options(m, s, s.relT - .01).map(o => o.x)),
  "immer tiefster": s => E.options(m, s, safe(s, 2.8)).sort((a, b) => b.ay - a.ay)[0].x,
  "immer kürzester": s => E.options(m, s, safe(s, 1.5)).sort((a, b) => a.ay - b.ay)[0].x,
  "offenster bei 2,5 s": s => E.options(m, s, safe(s, 2.5)).sort((a, b) => b.sep - a.sep)[0].x,
  "bester Read bei Profi-Timing": s => E.options(m, s, s.relT - .01)[0].x,
  "Wegwerfen": s => E.evalAway(m, s),
  "Sack": s => E.evalSack(m, s, E.sackTime(s)).x,
};
for (const [k, g] of Object.entries(strat)) console.log("  " + k.padEnd(30), f(avg(S.map(g))));
console.log("  Halten nach Profi-Wurf bis Sack (s), Mittel", f(avg(S.filter(s => !s.sack).map(s => E.sackTime(s) - s.relT))));
// Freier QB: stehen bleiben, ausweichen; Zeit bis zum Sack und Wert des offensten Receivers
for (const [n, st] of Object.entries({ "Stick unberührt": [0, 0], "nach vorn": [1, 0], "zurück": [-1, 0], "Rollout rechts": [0, 1], "Rollout links": [0, -1] })) {
  const hold = [], val = [];
  for (const s of S) {
    E.startLive(s); let t = 0, x = null;
    while (!E.step(s, t, 1 / 60, ...(t > 1 ? st : [0, 0]))) { t += 1 / 60; if (x === null && t >= 2.5) x = E.options(m, s, t).sort((a, b) => b.sep - a.sep)[0].x; }
    hold.push(t); val.push(x ?? E.evalSack(m, s, t).x); E.stopLive(s);
  }
  console.log("  " + n.padEnd(18), "Sack nach", f(avg(hold)), "s; Wurf bei 2,5 s:", f(avg(val)));
}
if (![...pro.map(p => p.x)].every(Number.isFinite)) throw Error("NaN");
