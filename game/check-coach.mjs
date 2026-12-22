// Prüft den Coach-Modus: Wirkung der Ansagen, Punkte, ganze Hot-Seat-Saisons.  node game/check-coach.mjs [Team-Schlüssel] [Saisons] [Sekunden je Viertel]
import { readFileSync } from "node:fs";
import assert from "node:assert";
import * as E from "../docs/snap/engine.js";
import * as G from "../docs/snap/match.js";
import * as S from "../docs/snap/season.js";
import * as C from "../docs/snap/coach.js";
const load = f => JSON.parse(readFileSync(new URL("../docs/snap/" + f, import.meta.url)));
const M0 = load("model.json"), RAW = load("snaps.json"), only = process.argv[2], N = +process.argv[3] || 3, Q = +process.argv[4] || 900;
let seed = 5; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const any = a => a[Math.floor(rnd() * a.length)], flat = sh => Object.values(sh.cats).flat();
// Vier Coaches: folgt dem Coordinator, liest die Lage, würfelt, läuft immer
let now; const smartD = g => { const p = G.passProb(g, now); return p > .72 ? (g.ytg > 7 ? "deep" : "blitz") : p < .5 ? "run" : "base"; };
const WAY = { "Vorschlag": [null, "base"], "liest": [(sh, at) => { if (sh.kick) return { kick: sh.kick }; const l = [sh.star, ...["run", "short", "mid", "deep"].map(k => sh.cats[k][0]).filter(Boolean)]; return l.map(q => [C.value(m, now, at(q)) + rnd() * .25, q]).sort((a, b) => b[0] - a[0])[0][1]; }, smartD],
  "Zufall": [sh => sh.kick ? { kick: sh.kick } : any(flat(sh)), () => any(Object.keys(C.DEF))], "nur Lauf": [sh => sh.kick ? { kick: sh.kick } : sh.cats.run[0], "base"] };
let m; const D = {}, goals = {};
for (const c of S.CLUBS.filter(c => !only || c.key === only)) {
  const L = load(`season/${c.y}.json`), data = load(`games/${c.base}.json`), A = S.create(c.key, "seat", Q, L, rnd), T = S.table(A, L);
  console.log(`${c.key}: Start ${S.rec(T[c.t])}, ab Woche ${A.week}, ${A.goal.text}. ${A.note}`);
  for (const [way, [off, def]] of Object.entries(WAY)) {
    let w = 0, l = 0, pf = 0, pa = 0, on = 0, ox = 0, dn = 0, dx = 0, pl = 0, sk = 0, n0 = 0; const ends = {};
    for (let k = 0; k < N; k++) {
      const sea = S.create(c.key, "seat", Q, L, rnd); let z0 = 0;
      while (sea.stage !== "END") {
        assert(++z0 < 14); const n = S.upcoming(sea, L), V = S.place(sea, L, n); assert(n.po || sea.goal); now = S.model(M0, RAW, data, L, sea, n);
        m = G.create(c.t, Q, rnd, V); m.coach = true; m.tempo = "auto"; let z = 0;
        while (!m.done) { assert(++z < 480, "endlos"); C.auto(m, now, now.lib, rnd, off, def); assert(m.clock >= 0 && m.to[c.t] >= 0 && Number.isFinite(m.score[c.t]) && (m.done || m.yl > 0 && m.yl < 100), JSON.stringify({ ...m, log: m.log.slice(-4) })); if (z % 40 === 0) m = JSON.parse(JSON.stringify(m)); }
        pl++; pf += m.score[c.t]; pa += m.score[n.opp]; w += m.score[c.t] > m.score[n.opp]; on += m.cs.on; ox += m.cs.ox; dn += m.cs.dn; dx += m.cs.dx;
        for (const [q, [a, b]] of Object.entries(m.cs.calls)) { const e = D[q] ||= [0, 0]; e[0] += a; e[1] += b; }
        const gl = sea.goal; S.finish(sea, L, n, [m.score[n.away], m.score[n.home]], "play", m.st, rnd); if (gl) { const e = goals[gl.k] ||= [0, 0]; e[0]++; e[1] += sea.did.ok; }
      }
      assert(sea.out || sea.champ); JSON.parse(JSON.stringify(sea)); const e = sea.champ ? "TITEL" : sea.out; ends[e] = (ends[e] || 0) + 1;
    }
    console.log(`  ${way.padEnd(9)} ${(w / pl).toFixed(2)} Siege, ${(pf / pl).toFixed(1)}:${(pa / pl).toFixed(1)}, EPA/Play ${(ox / on).toFixed(3)} / Gegner ${(dx / dn).toFixed(3)}, Plays ${((on + dn) / pl).toFixed(0)}  ${JSON.stringify(ends)}`);
  }
}
console.log("Defense, EPA je Ansage:", Object.entries(D).map(([k, [n, x]]) => `${k} ${(x / n).toFixed(3)} (${n})`).join(", "));
console.log("Forderungen erfüllt:", Object.entries(goals).map(([k, [n, o]]) => `${k} ${(o / n).toFixed(2)}`).join(", "));
