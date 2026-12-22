// Saisonmodus: Spielplan, Tabelle, Playoffs, Form und Geschichte. Ohne DOM, getestet in game/check-season.mjs.
import { TEAM, bundle } from "./venues.js";

// ---------- Ligen und Teams ----------
export const DIV = { "AFC East": ["BUF", "MIA", "NE", "NYJ"], "AFC North": ["BAL", "CIN", "CLE", "PIT"], "AFC South": ["HOU", "IND", "JAX", "TEN"], "AFC West": ["DEN", "KC", "LV", "LAC"],
  "NFC East": ["DAL", "NYG", "PHI", "WAS"], "NFC North": ["CHI", "DET", "GB", "MIN"], "NFC South": ["ATL", "CAR", "NO", "TB"], "NFC West": ["ARI", "LA", "SF", "SEA"] };
const divOf = {}; for (const [d, l] of Object.entries(DIV)) for (const t of l) divOf[t] = d;
export const divi = t => divOf[t], conf = t => divOf[t].slice(0, 3);
export const MODES = {
  save: { name: "Backup Savior", text: "Der Starter fällt aus, die Saison steht auf der Kippe. Du kommst als Backup für die letzten vier Spiele.", form: "Vertrauen" },
  last: { name: "Letzter Ritt", text: "Eine Saison noch, dann ist Schluss. Hol dir zum Abschied den Super Bowl.", form: "Körper" },
  seat: { name: "Hot Seat", text: "Acht Spiele vor Schluss wackelt dein Stuhl. Der Owner stellt jede Woche eine Forderung. Rette deinen Job.", form: "Rückhalt", coach: true },
};
// d: Schwierigkeit 1 bis 3, aus simulierten Saisons (game/check-season.mjs)
// base: Partie, aus der das Playbook stammt. pro: wer diese Pässe wirklich warf. true: so ist es passiert, sonst erfunden.
export const CLUBS = [
  { key: "PHI17", d: 3, t: "PHI", y: 2017, base: "2017_21_PHI_NE", x: "NE", qb: "Carson Wentz", pro: "Nick Foles", real: { save: "Nick Foles übernahm 2017 wirklich, als sich Wentz verletzte." }, no: ["last"] },
  { key: "SF22", d: 1, t: "SF", y: 2022, base: "2022_19_SEA_SF", x: "SEA", qb: "Jimmy Garoppolo", pro: "Brock Purdy", real: { save: "Brock Purdy sprang 2022 wirklich ein, als letzter Pick des Drafts." }, no: ["last"] },
  { key: "NO20", d: 2, t: "NO", y: 2020, base: "2020_18_CHI_NO", x: "CHI", qb: "Drew Brees", pro: "Drew Brees", real: { last: "2020 war wirklich die letzte Saison von Drew Brees." } },
  { key: "PIT21", d: 3, t: "PIT", y: 2021, base: "2021_11_PIT_LAC", x: "LAC", qb: "Ben Roethlisberger", pro: "Ben Roethlisberger", real: { last: "2021 war wirklich die letzte Saison von Ben Roethlisberger." } },
  { key: "TB22", d: 1, t: "TB", y: 2022, base: "2022_17_CAR_TB", x: "CAR", qb: "Tom Brady", pro: "Tom Brady", real: { last: "2022 war wirklich die letzte Saison von Tom Brady." } },
  { key: "NE17", d: 3, t: "NE", y: 2017, base: "2017_01_KC_NE", x: "KC", qb: "Tom Brady", pro: "Tom Brady" },
  { key: "KC17", d: 1, t: "KC", y: 2017, base: "2017_01_KC_NE", x: "NE", qb: "Alex Smith", pro: "Alex Smith" },
  { key: "LA18", d: 2, t: "LA", y: 2018, base: "2018_11_KC_LA", x: "KC", qb: "Jared Goff", pro: "Jared Goff" },
  { key: "KC18", d: 2, t: "KC", y: 2018, base: "2018_11_KC_LA", x: "LA", qb: "Patrick Mahomes", pro: "Patrick Mahomes" },
  { key: "BUF24", d: 2, t: "BUF", y: 2024, base: "2024_20_BAL_BUF", x: "BAL", qb: "Josh Allen", pro: "Josh Allen" },
  { key: "BAL24", d: 3, t: "BAL", y: 2024, base: "2024_20_BAL_BUF", x: "BUF", qb: "Lamar Jackson", pro: "Lamar Jackson" },
];
export const club = k => CLUBS.find(c => c.key === k);
export const HARD = { KC17: 1, KC18: 1, PIT21: 3, BAL24: 3 };      // Schwierigkeit im Hot Seat, sonst mittel (game/check-coach.mjs)
export const START = { save: 4, seat: 8 };           // Restspiele beim Einstieg
export const clubs = mode => CLUBS.filter(c => (MODES[mode].coach || !c.no?.includes(mode))).sort((a, b) => !!b.real?.[mode] - !!a.real?.[mode]);
export const BACKUP = { PHI17: "Nick Foles", SF22: "Brock Purdy", NO20: "Jameis Winston", PIT21: "Mason Rudolph", TB22: "Blaine Gabbert", NE17: "Brian Hoyer", KC17: "Patrick Mahomes", LA18: "Sean Mannion", KC18: "Chad Henne", BUF24: "Mitchell Trubisky", BAL24: "Josh Johnson" };
export const hero = (key, mode) => mode === "seat" ? "Headcoach" : mode === "save" ? BACKUP[key] : club(key).qb;
export const ROUND = { WC: "Wild Card Round", DIV: "Divisional Round", CON: "Conference Championship", SB: "Super Bowl" };
const NEXT = { WC: "DIV", DIV: "CON", CON: "SB" }, HOST = { 2017: "Minneapolis", 2018: "Atlanta", 2020: "Tampa", 2021: "Inglewood", 2022: "Glendale", 2024: "New Orleans" };
const NEED = { QB: ["arm", "acc", "spd"], WR: ["spd", "hnd", "rte"], TE: ["spd", "hnd", "rte"], RB: ["spd", "run", "hnd", "rte"], OL: ["blk"], DL: ["rsh", "tkl", "spd"], LB: ["cov", "rsh", "tkl", "spd"], DB: ["cov", "tkl", "spd"] };
const cl = (v, a, b) => Math.max(a, Math.min(b, v)), norm = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283 * r());
const attrs = r => Object.fromEntries(NEED[r[4]].map((k, i) => [k, r[5][i]]));

// ---------- Tabelle ----------
// Spiele der Liga: [Woche, Datum, Gast, Heim, Punkte Gast, Punkte Heim, Wetter, °C]
export const mine = (L, t) => L.games.map((g, i) => i).filter(i => L.games[i][2] === t || L.games[i][3] === t).sort((a, b) => L.games[a][0] - L.games[b][0]);
export const openGame = (sea, L) => sea.stage === "REG" ? mine(L, club(sea.key).t).find(i => i >= 0 && !sea.res[i] && !past(sea, L, i)) : undefined;
const past = (sea, L, i) => sea.from && L.games[i][0] < sea.from;
export function result(sea, L, i) {               // Endstand eines Spiels oder null, wenn es noch aussteht
  const g = L.games[i], t = club(sea.key).t;
  if (sea.res[i]) return sea.res[i];
  if ((g[2] === t || g[3] === t) && !past(sea, L, i)) return null;
  if (g[0] >= sea.week && sea.stage === "REG") return null;
  return sea.flips.includes(i) ? [g[5], g[4]] : [g[4], g[5]];
}
export function table(sea, L, extra = null) {
  const T = {}; for (const t in divOf) T[t] = { t, w: 0, l: 0, d: 0, pf: 0, pa: 0, dw: 0, dn: 0, cw: 0, cn: 0, v: {} };
  L.games.forEach((g, i) => {
    const r = extra?.[i] || result(extra ? { ...sea, stage: "END" } : sea, L, i); if (!r) return;
    const same = divOf[g[2]] === divOf[g[3]], cf = conf(g[2]) === conf(g[3]);
    for (const [t, o, a, b] of [[g[2], g[3], r[0], r[1]], [g[3], g[2], r[1], r[0]]]) {
      const q = T[t], v = a > b ? 1 : a < b ? 0 : .5; q.pf += a; q.pa += b; if (a > b) q.w++; else if (a < b) q.l++; else q.d++;
      q.v[o] = (q.v[o] || 0) + v; if (same) { q.dw += v; q.dn++; } if (cf) { q.cw += v; q.cn++; }
    }
  });
  for (const q of Object.values(T)) { q.n = q.w + q.l + q.d; q.p = q.n ? (q.w + q.d / 2) / q.n : 0; q.dp = q.dn ? q.dw / q.dn : 0; q.cp = q.cn ? q.cw / q.cn : 0; q.diff = q.pf - q.pa; }
  return T;
}
// Vereinfachte Tiebreaker: Bilanz, direkter Vergleich (nur bei zwei Teams), (Division), Conference, Punktedifferenz
const byC = (a, b) => b.p - a.p || b.cp - a.cp || b.diff - a.diff, byD = (a, b) => b.p - a.p || b.dp - a.dp || byC(a, b);
function ranked(l, by) { l.sort(by); for (let i = 0; i + 1 < l.length; i++) if (l[i].p === l[i + 1].p && l[i - 1]?.p !== l[i].p && l[i + 2]?.p !== l[i].p && (l[i + 1].v[l[i].t] || 0) > (l[i].v[l[i + 1].t] || 0)) [l[i], l[i + 1]] = [l[i + 1], l[i]]; return l; }
export function seeding(T, c, L) {                // Setzliste einer Conference, danach die Teams dahinter
  const win = [], rest = [];
  for (const [d, l] of Object.entries(DIV)) if (d.startsWith(c)) { const s = ranked(l.map(t => T[t]), byD); win.push(s[0]); rest.push(...s.slice(1)); }
  return [...ranked(win, byC), ...ranked(rest, byC)].map((q, i) => ({ ...q, seed: i + 1, in: i < L.seeds, div: i < 4 }));
}
const J = "\u2060–\u2060";                     // Strich ohne Zeilenumbruch
export const rec = q => `${q.w}${J}${q.l}${q.d ? `${J}${q.d}` : ""}`;
export const the = t => t === "WAS" ? "Washington" : `die ${TEAM[t].name}`, at = t => t === "WAS" ? "in Washington" : `bei den ${TEAM[t].name}`;

// ---------- Saison anlegen ----------
export function create(key, mode, len, L, rnd = Math.random) {
  const c = club(key), my = mine(L, c.t), sea = { v: 1, key, mode, len, res: {}, flips: [], stage: "REG", f: { save: 35, last: 100, seat: 40 }[mode], st: { g: 0, att: 0, cmp: 0, yds: 0, td: 0, int: 0, sk: 0, ru: 0, ry: 0, n: 0, x: 0, pro: 0 }, news: [], hist: [] };
  const N = START[mode];
  sea.week = mode === "last" ? 1 : L.games[my.at(-N)][0]; sea.from = mode === "last" ? 0 : sea.week;
  if (N) {
    // Bilanz so setzen, dass drei Siege aus vier Spielen (oder sechs aus acht) reichen und weniger in der Regel nicht
    const before = my.slice(0, -N), last = my.slice(-N), won = i => { const g = L.games[i]; return g[3] === c.t ? g[5] > g[4] : g[4] > g[5]; };
    const real = before.filter(won).length, close = l => l.sort((a, b) => Math.abs(L.games[a][4] - L.games[a][5]) - Math.abs(L.games[b][4] - L.games[b][5]));
    const W0 = close(before.filter(won)), L0 = close(before.filter(i => !won(i) && L.games[i][4] !== L.games[i][5]));
    const makes = (flips, wins) => { const ex = {}; last.forEach((i, k) => { const h = L.games[i][3] === c.t; ex[i] = wins[k] === h ? [20, 24] : [24, 20]; }); return seeding(table({ ...sea, flips }, L, ex), conf(c.t), L).find(q => q.t === c.t).in; };
    for (let w = 0; w <= before.length; w++) {
      const flips = w <= real ? W0.slice(0, real - w) : L0.slice(0, w - real);
      if (w > real && w - real > L0.length) break;
      sea.flips = flips; if ([0, 1, 2, 3].filter(k => makes(flips, last.map((_, j) => j % 4 !== k))).length >= 3) break;
    }
    const T = table(sea, L)[c.t], g = L.games.filter((_, i) => before.includes(i)).length;
    if (mode === "seat") sea.news.push(["Der Owner verliert die Geduld", `Bilanz ${rec(T)}. „Ich will die Playoffs sehen. Sonst sitzt hier nächstes Jahr jemand anderes.“`]);
    else sea.news.push([`${c.qb} verletzt, Saison-Aus`, `Trainer: „${BACKUP[key]} ist unser Mann.“ Bei ${rec(T)} zählt jetzt jedes Spiel.`]);
    sea.note = sea.flips.length ? `Die Bilanz ist Teil der Geschichte. Echt stand es nach ${g} Spielen bei ${real} Siegen.` : `So stand es nach ${g} Spielen wirklich.`;
  } else sea.news.push([`${c.qb} kündigt sein Karriereende an`, "„Ein letztes Mal alles geben. Dann ist Schluss.“"]);
  if (mode === "seat") demand(sea, L, rnd);
  return sea;
}
// Hot Seat: Forderung des Owners für das nächste Spiel, gemessen an Stärke und Punkteschnitt des Gegners
function demand(sea, L, rnd) {
  sea.goal = null; const t = club(sea.key).t, n = upcoming(sea, L); if (!n || n.po) return;
  let f = 0, a = 0, k = 0; for (const g of L.games) if (g[2] === n.opp || g[3] === n.opp) { const h = g[3] === n.opp; f += g[h ? 5 : 4]; a += g[h ? 4 : 5]; k++; }
  const e = edge(L, n.away, n.home) * (n.home === t ? 1 : -1), short = sea.len < 600, z = short ? .38 : 1, big = short ? 4 : 7, pts = Math.round(a / k * z) + 1, hold = Math.round(f / k * z), l = [{ k: "pts", v: pts, text: `Mach mindestens ${pts} Punkte` }, { k: "hold", v: hold, text: `Lass höchstens ${hold} Punkte zu` }];
  if (e > 4) l.push({ k: "by", v: big, text: `Gewinn mit mindestens ${big} Punkten Vorsprung` }); else if (e < -3) l.push({ k: "by", v: -big, text: `Verlier nicht höher als mit ${big} Punkten` }); else l.push({ k: "by", v: short ? 2 : 3, text: `Gewinn mit mindestens ${short ? 2 : 3} Punkten Vorsprung` });
  if (divOf[n.opp] === divOf[t]) l.push({ k: "by", v: 1, text: "Schlag den Division-Rivalen" });
  const q = l.filter(q => q.k !== sea.gk); sea.goal = q[Math.floor(rnd() * q.length)]; sea.gk = sea.goal.k;
}
export const met = (g, me, op) => g.k === "pts" ? me >= g.v : g.k === "hold" ? op <= g.v : me - op >= g.v;
export const SAFE = 60;                       // ab hier behältst du den Job auch ohne Playoffs

// ---------- Nächstes Spiel ----------
const COLD = ["BUF", "GB", "NE", "CHI", "CLE", "PIT", "DEN", "KC", "NYJ", "NYG", "PHI", "CIN", "BAL", "WAS"];
function winter(L, home, rnd) {
  if (L.dome.includes(home)) return { wx: "dome", temp: 21 };
  const r = rnd(), cold = COLD.includes(home);
  return cold ? r < .22 ? { wx: "snow", temp: -5 } : r < .36 ? { wx: "rain", temp: 4 } : r < .65 ? { wx: "cloud", temp: 0 } : { wx: "clear", temp: -3 } : r < .12 ? { wx: "rain", temp: 11 } : r < .45 ? { wx: "cloud", temp: 14 } : { wx: "clear", temp: 16 };
}
export function upcoming(sea, L) {
  const t = club(sea.key).t;
  if (sea.stage === "END") return null;
  if (sea.stage === "REG") {
    const i = openGame(sea, L), g = L.games[i];
    return { i, week: g[0], date: g[1], away: g[2], home: g[3], opp: g[2] === t ? g[3] : g[2], wx: g[6], temp: g[7], label: `Woche ${g[0]}`, city: TEAM[g[3]].name === "Raiders" && L.year < 2020 ? "Oakland" : TEAM[g[3]].city };
  }
  const g = sea.po.games.find(g => g.r === sea.stage && !g.s && (g.away === t || g.home === t));
  return { po: true, away: g.away, home: g.home, opp: g.away === t ? g.home : g.away, wx: g.wx, temp: g.temp, label: ROUND[sea.stage], city: sea.stage === "SB" ? HOST[L.year] : TEAM[g.home].name === "Raiders" && L.year < 2020 ? "Oakland" : TEAM[g.home].city, neutral: sea.stage === "SB" };
}
// Partie als Stadion-Eintrag wie in venues.js
export function place(sea, L, n) {
  const c = club(sea.key), a = TEAM[n.home], b = TEAM[n.away];
  return { id: "season", home: n.home, away: n.away, first: sea.first || n.home, po: !!n.po, both: !!n.po && L.year >= 2022, city: n.city, title: `${b.name} @ ${a.name}`, year: String(L.year), when: n.label, wx: n.wx, temp: n.temp,
    crowd: n.neutral ? [a.chip, b.chip, "#e9e3d0"] : [a.chip, a.end || a.trim, "#d9dde2"], qb: { [c.t]: c.pro, [n.opp]: L.squads[n.opp].find(r => r[4] === "QB")[1] } };
}

// ---------- Playbook auf den Gegner umschreiben ----------
const SIDE = { QB: 0, RB: 0, WR: 0, TE: 0, OL: 0, DL: 1, LB: 1, DB: 1 }, GRP = { FB: "RB", HB: "RB", RB: "RB", WR: "WR", TE: "TE", QB: "QB", T: "OL", G: "OL", C: "OL", OT: "OL", OG: "OL", OL: "OL", DE: "DL", DT: "DL", NT: "DL", DL: "DL", CB: "DB", DB: "DB", FS: "DB", SS: "DB", S: "DB" };
export function skill(sea, L) {                   // Attribute deines Quarterbacks nach Form
  const c = club(sea.key), f = sea.f, b = sea.mode === "save" ? attrs(L.qb2[c.t]) : { ...(sea.qb0 || {}) };
  if (sea.mode === "seat") return b;
  if (sea.mode === "save") b.acc = Math.round(cl(b.acc + (f - 35) / 65 * 14, 40, 99));
  else for (const [k, w] of [["arm", .16], ["acc", .1], ["spd", .14]]) b[k] = Math.round(Math.max(30, b[k] - (100 - f) * w));
  return b;
}
// Ein Ausreißer-Lauf käme sonst eine ganze Saison lang wieder: längste (oder schlechteste) Läufe streichen, bis der Schnitt normal ist
function trim(lib, t) {
  const r = lib.filter(p => p.off === t && p.run && !p.keep).sort((a, b) => a.yds - b.yds), avg = () => r.reduce((a, p) => a + p.yds, 0) / r.length, out = new Set();
  while (r.length > 9 && avg() > 4.5) out.add(r.pop()); while (r.length > 9 && avg() < 3.7) out.add(r.shift());
  return lib.filter(p => !out.has(p));
}
export function model(M0, RAW, data, L, sea, n) {
  const c = club(sea.key), me = c.t, X = c.x, B = bundle(M0, RAW, data, n.wx), q0 = Object.entries(data.roster).find(([k, p]) => k.startsWith(me + "-") && p.n === c.qb);
  if (sea.mode !== "save") sea.qb0 ||= q0 ? q0[1].a : attrs(L.squads[me].find(r => r[4] === "QB"));
  const Q = sea.mode === "save" ? L.qb2[me] : [q0 ? +q0[0].split("-")[1] : 12, c.qb, c.qb.split(" ").at(-1), "QB", "QB"], qa = skill(sea, L), roster = {};
  for (const [k, p] of Object.entries(data.roster)) if (k.startsWith(me + "-") && p.g !== "QB") roster[k] = p;
  roster[`${me}-${Q[0]}`] = { n: Q[1], p: "QB", g: "QB", a: qa };
  const pool = {}; for (const r of L.squads[n.opp]) { (pool[r[4]] ||= []).push(r); roster[`${n.opp}-${r[0]}`] = { n: r[1], p: r[3], g: r[4], a: attrs(r) }; }
  // Spieler des Vorlagen-Gegners nach Einsätzen ordnen und der Reihe nach ersetzen
  const cnt = {}; for (const p of B.lib) for (const q of p.players) if ((q[0] === "D" ? p.deff : p.off) === X) cnt[q[1]] = (cnt[q[1]] || 0) + 1;
  const rank = {}, seen = {}, grp = (num, pos) => data.roster[`${X}-${num}`]?.g || GRP[pos] || "LB";
  for (const num of Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])) { const g = grp(num, ""); rank[num] = seen[g] = (seen[g] ?? -1) + 1; }
  const cast = (p, off) => {
    const used = new Set(), out = p.players.map(q => (q[0] !== "D") === off ? null : q);
    const order = p.players.map((q, i) => i).filter(i => !out[i]).sort((a, b) => rank[p.players[a][1]] - rank[p.players[b][1]]);
    for (const i of order) {
      const q = p.players[i]; let g = q[0] === "Q" ? "QB" : q[0] === "L" ? "OL" : grp(q[1], q[3]); if (off === !!SIDE[g] || (g === "QB" && q[0] !== "Q")) g = off ? "RB" : "LB";
      const l = pool[g], w = l[rank[q[1]]], free = s => s && !used.has(s[0]);
      const r = free(w) ? w : l.find(free) || L.squads[n.opp].filter(s => SIDE[s[4]] === SIDE[g] && s[4] !== "QB" && (off ? (s[4] === "OL") === (g === "OL") : true)).find(free) || L.squads[n.opp].find(s => SIDE[s[4]] === SIDE[g] && s[4] !== "QB" && free(s));
      used.add(r[0]); out[i] = [q[0], r[0], r[2], r[3], q[4]];
    }
    return out;
  };
  const fast = attrs(pool.QB[0]).spd >= 84, lib = [];
  for (const p of B.lib) {
    if (p.off === me) { if (p.keep && qa.spd < 74) continue; const pl = cast(p, false); if (pl[0][0] === "Q") pl[0] = ["Q", Q[0], Q[2], "QB", pl[0][4]]; lib.push({ ...p, deff: n.opp, qb: Q[1], players: pl }); }
    else if (!p.keep || fast) lib.push({ ...p, off: n.opp, qb: pool.QB[0][1], players: cast(p, true) });
  }
  const tilt = (data.tilt[me] || 0) + (sea.mode === "save" ? cl((sea.f - 65) * .004, -.12, .05) : 0);
  return { ...B, lib: trim(trim(lib, me), n.opp), roster, tilt: { [me]: tilt, [n.opp]: L.tilt[n.opp] || 0 } };
}

// ---------- Ergebnisse ----------
const PTS = [0, 3, 6, 7, 9, 10, 13, 14, 16, 17, 19, 20, 21, 23, 24, 26, 27, 28, 30, 31, 33, 34, 35, 37, 38, 41, 42, 45, 48];
export const power = (L, t) => { let s = 0, n = 0; for (const g of L.games) { if (g[2] === t) { s += g[4] - g[5]; n++; } if (g[3] === t) { s += g[5] - g[4]; n++; } } return s / n; };
export const edge = (L, a, b, neutral) => .75 * (power(L, b) - power(L, a)) + (neutral ? 0 : 2);       // erwarteter Vorsprung des Heimteams
export function sim(L, away, home, rnd, bonus = 0, neutral = false) {
  const m = edge(L, away, home, neutral) + bonus + norm(rnd) * 12.5, tot = cl(45 + norm(rnd) * 11, 19, 75), near = v => PTS.reduce((a, b) => Math.abs(b - v) < Math.abs(a - v) ? b : a);
  let h = near((tot + m) / 2), a = near((tot - m) / 2); if (a === h) { const k = PTS.indexOf(h); if (m > 0) { if (k) a = PTS[k - 1]; else h = 3; } else if (k) h = PTS[k - 1]; else a = 3; }
  return [a, h];
}
const pair = (sea, L, r, rnd) => {                // Paarungen der Runde: höherer Setzplatz hat Heimrecht
  if (r === "SB") { const w = c => sea.po.games.find(g => g.r === "CON" && conf(g.home) === c), [a, n] = ["AFC", "NFC"].map(c => { const g = w(c); return g.s[1] > g.s[0] ? g.home : g.away; }), h = L.year % 2 ? a : n; return [{ r, home: h, away: h === a ? n : a, ...L.sb }]; }
  return ["AFC", "NFC"].flatMap(c => {
    const S = sea.po[c], out = new Set(sea.po.games.filter(g => g.s).map(g => g.s[1] > g.s[0] ? g.away : g.home)), bye = L.seeds === 7 ? 1 : 2;
    const l = S.filter((t, i) => !out.has(t) && (r !== "WC" || i >= bye)), games = [];
    while (l.length > 1) { const home = l.shift(), away = l.pop(); games.push({ r, home, away, ...winter(L, home, rnd) }); }
    return games;
  });
};
function round(sea, L, r, rnd) {                  // Runde ansetzen; bei Freilos läuft sie durch
  const t = club(sea.key).t; sea.stage = r; sea.po.games.push(...pair(sea, L, r, rnd));
  if (!sea.po.games.some(g => g.r === r && (g.home === t || g.away === t))) { rest(sea, L, r, rnd); if (sea.mode === "last") sea.f = cl(sea.f + 12, 0, 100); sea.news.push(["Freilos in der ersten Runde", sea.mode === "last" ? "Eine Woche Pause tut dem Körper gut." : "Eine Woche mehr zum Vorbereiten."]); round(sea, L, NEXT[r], rnd); }
}
const rest = (sea, L, r, rnd) => { for (const g of sea.po.games) if (g.r === r && !g.s) g.s = sim(L, g.away, g.home, rnd, 0, r === "SB"); };
const one = (a, rnd) => a[Math.floor(rnd() * a.length)];
// how: play, sim oder rest (Backup spielt, du schonst dich). st: Statistik aus match.js
export function finish(sea, L, n, score, how, st, rnd = Math.random) {
  const t = club(sea.key).t, me = score[n.home === t ? 1 : 0], op = score[n.home === t ? 0 : 1], win = me > op, tie = me === op, O = the(n.opp);
  if (n.po) sea.po.games.find(g => g.r === sea.stage && !g.s && (g.home === t || g.away === t)).s = score; else sea.res[n.i] = score;
  sea.hist.push({ l: n.label, opp: n.opp, at: n.home !== t && !n.neutral, me, op, how });
  let x = 0; if (st && st.n) { for (const k in sea.st) if (k !== "g") sea.st[k] += st[k] || 0; sea.st.g++; x = (st.x - st.pro) / st.n; }
  const f0 = sea.f;
  if (sea.mode === "save") sea.f = Math.round(cl(sea.f + (win ? 9 : tie ? 0 : -7) + cl(x * 30, -8, 10), 5, 100));
  else sea.f = Math.round(cl(sea.f + (how === "rest" ? 12 : how === "sim" ? -4 : -(1 + (st?.sk || 0) * 1.5 + (st?.ru || 0) * .5)), 0, 100));
  if (sea.mode === "seat") {
    sea.f = f0; const g = n.po ? null : sea.goal, ok = g && met(g, me, op); sea.did = g ? { ...g, ok } : null;
    if (!n.po) sea.f = Math.round(cl(f0 + (win ? 9 : tie ? -2 : -11) + (ok ? 6 : -6) - (op - me >= 17 ? 5 : 0), 0, 100));
  }
  // Schlagzeile
  const S = `${me}:${op}`; let h, d;
  if (sea.mode === "seat") {
    const g = sea.did;
    if (n.po) [h, d] = win ? sea.stage === "SB" ? ["Vom Hot Seat zum Titel", `Super Bowl gewonnen, ${S} gegen ${O}. Der Owner verlängert noch auf dem Feld.`] : [`Weiter! ${S} gegen ${O}`, sea.stage === "CON" ? "Ihr steht im Super Bowl." : "Eine Runde näher am Super Bowl."] : [sea.stage === "SB" ? "So nah dran" : "Aus in den Playoffs", `${S} gegen ${O}. Deinen Job behältst du.`];
    else [h, d] = [win ? `Sieg gegen ${O}, ${S}` : tie ? `Remis gegen ${O}, ${S}` : `Niederlage gegen ${O}, ${S}`, g.ok ? win ? "Forderung erfüllt. Der Owner lächelt sogar." : "Forderung erfüllt, der Owner bleibt ruhig." : win ? "Gewonnen, aber der Owner wollte mehr." : "Der Owner verlässt die Loge vor dem Abpfiff."];
  } else if (n.po && sea.stage === "SB") [h, d] = win ? sea.mode === "save" ? ["Vom Backup zum Champion", `Super Bowl gewonnen, ${S} gegen ${O}. Vor ein paar Wochen kannte dich kaum jemand.`] : ["Der perfekte Abschied", `Super Bowl gewonnen, ${S} gegen ${O}. Du gehst als Champion.`] : ["So nah dran", `Der Super Bowl geht mit ${S} an ${O}.`];
  else if (n.po) [h, d] = win ? [one([`Weiter! ${S} gegen ${O}`, `${TEAM[t].name} werfen ${O} raus`], rnd), sea.stage === "CON" ? "Ihr steht im Super Bowl." : "Eine Runde näher am Super Bowl."] : ["Aus in den Playoffs", `${S} gegen ${O}. ${sea.mode === "last" ? "Das war dein letztes Spiel." : "Aber alle wissen jetzt, wer du bist."}`];
  else if (how === "rest") [h, d] = win ? ["Sieg ohne den Chef", `${S} gegen ${O}, während du dich geschont hast.`] : ["Ohne dich reicht es nicht", `${S} gegen ${O}. Der Körper dankt, die Tabelle nicht.`];
  else [h, d] = win ? [one([`Sieg gegen ${O}, ${S}`, `${S}: ${TEAM[t].name} schlagen ${O}`], rnd), st?.td >= 3 ? `${st.td} Touchdown-Pässe. Die Kabine feiert dich.` : sea.mode === "save" ? "Der Coach traut dir mehr zu." : one(["Alt? Von wegen.", "Die Fans singen deinen Namen."], rnd)] : [tie ? `Remis gegen ${O}, ${S}` : `Niederlage gegen ${O}, ${S}`, st?.int >= 2 ? `${st.int} Interceptions waren zu viel.` : sea.mode === "save" ? "Die Kritiker melden sich." : "Die Zeit läuft."];
  sea.news.push([h, d]); sea.df = sea.f - f0;
  if (sea.mode === "seat" && sea.f <= 0 && !n.po) { sea.stage = "END"; sea.out = "FIRED"; sea.week++; sea.goal = null; sea.rec = rec(table({ ...sea, stage: "REG" }, L)[t]); sea.news.push(["Gefeuert", `Der Rückhalt ist aufgebraucht. Mit ${sea.rec} musst du dein Büro räumen.`]); return sea; }
  if (!n.po) {
    const nx = mine(L, t).find(i => !sea.res[i] && !past(sea, L, i));
    if (nx !== undefined) { const w = L.games[nx][0]; if (sea.mode === "last" && w > n.week + 1) { sea.f = cl(sea.f + 10, 0, 100); sea.news.push(["Spielfreie Woche", "Ein Wochenende ohne Hits. Der Körper erholt sich."]); } sea.week = w; if (sea.mode === "seat") demand(sea, L, rnd); return sea; }
    sea.week = 99; sea.stage = "END"; const T = table(sea, L), all = { AFC: seeding(T, "AFC", L), NFC: seeding(T, "NFC", L) }, q = all[conf(t)].find(q => q.t === t); sea.rec = rec(q); sea.seed = q.seed;
    sea.goal = null;
    if (!q.in && sea.mode === "seat") { const stay = sea.f >= SAFE; sea.out = stay ? "REG" : "FIRED"; sea.news.push(stay ? ["Keine Playoffs, aber der Job ist sicher", `${rec(q)}. Der Owner glaubt an dich und gibt dir noch ein Jahr.`] : ["Gefeuert", `Mit ${rec(q)} keine Playoffs, und der Rückhalt reicht nicht. Der Owner sucht einen neuen Coach.`]); return sea; }
    if (!q.in) { sea.out = "REG"; sea.news.push(["Playoffs verpasst", `Mit ${rec(q)} reicht es nur für Platz ${q.seed} in der ${conf(t)}.`]); return sea; }
    sea.po = { AFC: all.AFC.filter(q => q.in).map(q => q.t), NFC: all.NFC.filter(q => q.in).map(q => q.t), games: [] };
    sea.news.push(["Playoffs!", `${rec(q)}, Platz ${q.seed} in der ${conf(t)}.${sea.mode === "seat" ? " Dein Job ist gerettet." : ""}`]); round(sea, L, "WC", rnd); return sea;
  }
  const r = sea.stage; rest(sea, L, r, rnd);
  if (!win) { sea.out = r; sea.stage = "END"; } else if (r === "SB") { sea.champ = true; sea.stage = "END"; } else round(sea, L, NEXT[r], rnd);
  return sea;
}
// Vorsprung für simulierte eigene Spiele, aus Sicht deines Teams
export const lift = (sea, how) => how === "rest" ? -6 : sea.mode === "last" ? (sea.f - 60) * .05 : 0;
export function simMine(sea, L, n, how, rnd = Math.random) { const home = n.home === club(sea.key).t; return finish(sea, L, n, sim(L, n.away, n.home, rnd, lift(sea, how) * (home ? 1 : -1), n.neutral), how, null, rnd); }
export const chance = (sea, L, n, how) => { const home = n.home === club(sea.key).t, m = edge(L, n.away, n.home, n.neutral) * (home ? 1 : -1) + lift(sea, how); return 1 / (1 + Math.exp(-m / 7.2)); };
