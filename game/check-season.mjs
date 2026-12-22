// Prüft den Saisonmodus: Tabelle gegen echte Playoffs, Startbilanzen, ganze Saisons.  node game/check-season.mjs [Team-Schlüssel] [Saisons]
import { readFileSync } from "node:fs";
import assert from "node:assert";
import * as E from "../docs/snap/engine.js";
import * as G from "../docs/snap/match.js";
import * as S from "../docs/snap/season.js";
import { TEAM } from "../docs/snap/venues.js";
const load = f => JSON.parse(readFileSync(new URL("../docs/snap/" + f, import.meta.url)));
const M0 = load("model.json"), RAW = load("snaps.json"), only = process.argv[2], N = +process.argv[3] || 2;
let seed = 11; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const REAL = { 2017: { AFC: "NE PIT JAX KC TEN BUF", NFC: "PHI MIN LA NO CAR ATL" }, 2018: { AFC: "KC NE HOU BAL LAC IND", NFC: "NO LA CHI DAL SEA PHI" }, 2020: { AFC: "KC BUF PIT TEN BAL CLE IND", NFC: "GB NO SEA WAS TB LA CHI" },
  2021: { AFC: "TEN KC BUF CIN LV NE PIT", NFC: "GB TB DAL LA ARI SF PHI" }, 2022: { AFC: "KC BUF CIN JAX LAC BAL MIA", NFC: "PHI SF MIN TB DAL NYG SEA" }, 2024: { AFC: "KC BUF BAL HOU LAC PIT DEN", NFC: "DET PHI TB LA MIN WAS GB" } };
if (!only) for (const y in REAL) {
  const L = load(`season/${y}.json`), T = S.table({ key: S.CLUBS.find(c => c.y == y).key, res: {}, flips: [], stage: "END", from: 99 }, L);
  for (const c of ["AFC", "NFC"]) { const s = S.seeding(T, c, L).filter(q => q.in).map(q => q.t), r = REAL[y][c].split(" "); console.log(y, c, s.join(" "), s.join() === r.join() ? "= echt" : `| echt ${r.join(" ")}`); assert(s.filter(t => r.includes(t)).length >= r.length - 1); }
}
const best = (M, s) => G.passResult(M, s, E.options(M, s, Math.max(.8, s.relT - .05))[0], rnd), mid = (M, s) => { const o = E.options(M, s, Math.max(.8, s.relT - .05)); return G.passResult(M, s, o[rnd() < .5 ? 0 : Math.floor(rnd() * o.length)], rnd); };
for (const c of S.CLUBS.filter(c => !only || c.key === only)) for (const mode of ["save", "last"]) {
  if (c.no?.includes(mode)) continue;
  const L = load(`season/${c.y}.json`), data = load(`games/${c.base}.json`), A = S.create(c.key, mode, 900, L), T = S.table(A, L);
  const s = S.seeding(T, S.conf(c.t), L).find(q => q.t === c.t); console.log(`${c.key} ${mode}: ${S.hero(c.key, mode)}, Start ${S.rec(s)}, Platz ${s.seed}, ab Woche ${A.week}. ${A.note || ""}`);
  const wins = []; let ends = {};
  for (let k = 0; k < (only ? N : 1); k++) {
    const sea = S.create(c.key, mode, 900, L); let g = 0, w = 0, pl = 0, pf = 0, pa = 0;
    while (sea.stage !== "END") {
      assert(++g < 30); const n = S.upcoming(sea, L), V = S.place(sea, L, n), M = S.model(M0, RAW, data, L, sea, n); assert(TEAM[n.opp] && V.city);
      if (g < 4 || g > 16) for (const p of M.lib) { const o = p.players.filter(q => (q[0] === "D" ? p.deff : p.off) === n.opp).map(q => q[1]); assert.equal(new Set(o).size, o.length, `doppelt ${p.id} ${n.opp} ${JSON.stringify(p.players.map(q => q.slice(0, 4)))}`); assert(p.players.every(q => M.roster[(q[0] === "D" ? p.deff : p.off) + "-" + q[1]] || q[0] !== "Q")); assert([p.off, p.deff].sort().join() === [c.t, n.opp].sort().join()); }
      if (mode === "last" && !n.po && g % 4) { S.simMine(sea, L, n, g % 7 ? "sim" : "rest", rnd); continue; }
      const m = G.create(c.t, 900, rnd, V); let z = 0; while (!m.done) { assert(++z < 420); G.auto(m, M, M.lib, rnd, m.off === m.me ? s => (k % 2 ? best : mid)(M, s) : null); }
      assert(!(n.po && m.score[c.t] === m.score[n.opp])); pl++; w += m.score[c.t] > m.score[n.opp]; pf += m.score[c.t]; pa += m.score[n.opp];
      S.finish(sea, L, n, [m.score[n.away], m.score[n.home]], "play", { n: 30, x: 3, pro: 3, sk: 2, ru: 2, td: 2, int: 1 }, rnd);
    }
    wins.push(`${k % 2 ? "best" : "mittel"} ${w}/${pl} ${(pf / pl).toFixed(0)}:${(pa / pl).toFixed(0)} ${sea.rec} ${sea.champ ? "CHAMPION" : "Aus: " + sea.out} Form ${sea.f}`);
    if (k < 1 && only) { console.log(sea.news.map(n => n.join(" | ")).join("\n")); JSON.parse(JSON.stringify(sea)); }
  }
  console.log("  ", wins.join("\n   "));
}
