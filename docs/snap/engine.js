// Spiel- und Bewertungslogik, ohne DOM. Läuft im Browser und in Node (game/check.mjs).
// Koordinaten: Yards, Offense greift nach rechts an. x 0..120 (Goalline 110), y 0..53.33.

export const HZ = 10, WIDTH = 160 / 3;
const TD = 6.97, SAFETY = -3.2;       // Safety: 2 Punkte plus Ballverlust
const BALL_V = 19;                    // mittlere Ballgeschwindigkeit, yd/s
const POCKET = 4.5;                   // halbe Breite der Pocket, yd
const MAX_AIR = 62;                   // Wurfweite, yd
export const MIN_T = 0.7;             // frühester Wurf nach dem Snap, s

// Umrechnung Abstand -> Wahrscheinlichkeit "umkämpft" / "unter Druck".
// prMid trifft die Liga-Rate auf den echten Würfen; sepMid liegt höher als die Liga (viele
// tiefe Würfe in diesem Spiel) und ist an den Fangquoten je Wurftiefe ausgerichtet (game/check.mjs).
export const CAL = { sepMid: 0.4, sepW: 0.35, prMid: 2.0, prW: 0.5 };
// Setzungen, nicht aus Daten geschätzt: Aufschlag pro weiterem Verteidiger am Fangpunkt
// und für einen Verteidiger in der Wurfbahn (Logit).
const REACT = 0.5, CLOSE = 2.2;       // Coverage bricht zum Ball: Reaktionszeit s, Annäherung yd/s
const EXTRA = { comp: -0.6, int: 0.7 }, LANE = { comp: -1.1, int: 1.1 };

// Abstand wirkt auch jenseits von "umkämpft" (Logit je Yard, um den Liga-Schnitt der Next Gen Stats).
// Rohschätzung aus NGS-Saisonwerten: 0.18. Höher gesetzt, weil Profis enge Receiver meist gar nicht
// anwerfen und die Schätzung aus geworfenen Bällen den Effekt deshalb unterschätzt.
const SEP = { slope: 0.35, mean: 2.95, cap: 5 };

const sig = z => 1 / (1 + Math.exp(-z));
const hyp = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- Attribute ----
// Werte 30..99 je Spieler (game/build_playbooks.py), 80 ist neutral. Wie stark sie wirken, ist gesetzt.
// Ohne Kader (Duell-Serien) bleibt alles neutral, dort zählen nur die echten Bewegungen.
const A = (p, k) => p?.a?.[k] ?? 80;
const FX = { comp: 0.012, sep: 0.022, rush: 0.02, yac: 0.012 };

// Spielzug ohne eigenes Tracking: echte Spieler, Ziel und Tiefe auf den Laufwegen der Vorlage
export function expand(plays, snaps) {
  const by = new Map(snaps.map(s => [s.id, s]));
  return plays.map(p => {
    const t = by.get(p.tpl);
    return { ...t, ...p, tyl: t.yl, res: "", epa: 0, series: 0, players: p.players.map((q, i) => [...q, t.players[i][4]]) };
  });
}
// sit: anderer Spielstand für denselben Spielzug (Yardline, Down, ...); mirror: links/rechts gespiegelt
export function decode(raw, sit = {}, mirror = false, roster = null) {
  const s = { ...raw, ...sit, mirror }, dx = (raw.tyl ?? raw.yl) - s.yl, fx = raw.fx || 1, turn = mirror !== !!raw.flip;
  s.los = 110 - s.yl;
  const path = d => {
    const n = d.length / 2, out = new Array(n);
    let x = 0, y = 0;
    for (let i = 0; i < n; i++) { x += d[i]; y += d[n + i]; const X = x / 10 + dx; out[i] = { x: X > s.los ? s.los + (X - s.los) * fx : X, y: turn ? WIDTH - y / 10 : y / 10 }; }
    return out;
  };
  s.ball = path(raw.ball);
  s.players = raw.players.map(([role, num, name, pos, d], i) => ({ i, role, num, name, pos, path: path(d), a: roster?.[`${role === "D" ? s.deff : s.off}-${num}`]?.a, full: roster?.[`${role === "D" ? s.deff : s.off}-${num}`]?.n }));
  s.qbp = s.players[0];
  s.recv = s.players.filter(p => p.role === "R" && !(raw.tpl && p.i !== s.target && /^(C|O?G|O?T)$/.test(p.pos))).sort((a, b) => b.path[s.snap].y - a.path[s.snap].y);
  s.def = s.players.filter(p => p.role === "D");
  if (raw.keep) { s.run = false; s.keep = true; s.sack = false; s.target = null; s.rel = s.arr = s.ball.length - 10; }   // Keeper: der QB läuft selbst
  s.relT = (s.rel - s.snap) / HZ;
  prepare(s);
  if (roster) skill(s);
  return s;
}

function lerpPath(p, f) {
  f = clamp(f, 0, p.length - 1);
  const i = Math.min(p.length - 2, Math.floor(f)), u = f - i;
  return { x: p[i].x + (p[i + 1].x - p[i].x) * u, y: p[i].y + (p[i + 1].y - p[i].y) * u };
}
const vel = (p, f) => {
  const a = lerpPath(p, f - 3), b = lerpPath(p, f);
  return { x: (b.x - a.x) / 3 * HZ, y: (b.y - a.y) / 3 * HZ };
};

// Nach dem echten Wurf reagiert die Defense auf den Ball des Profis. Damit andere Entscheidungen
// fair bewertet werden, folgt jeder Coverage-Verteidiger ab da seinem nächsten Receiver im selben Abstand.
function prepare(s) {
  const f = s.rel, qb = lerpPath(s.qbp.path, f);
  for (const d of s.def) {
    const p = lerpPath(d.path, f);
    d.rush = p.x < s.los + 1 && hyp(p, qb) < 8;
    let best = null, bd = 9;
    for (const r of s.recv) { const q = hyp(p, lerpPath(r.path, f)); if (q < bd) { bd = q; best = r; } }
    d.man = d.rush ? null : best;
    if (s.keep) { d.man = null; d.rush = Math.abs(d.path[s.snap].x - s.los) < 6; }
  }
}
// Attribute verschieben die Laufwege sichtbar: schnelle Receiver mit guten Routen lösen sich, gute Rusher kommen näher
function skill(s) {
  const blk = s.players.filter(p => p.role === "L").reduce((a, p, _, l) => a + A(p, "blk") / l.length, 0), shift = [];
  s.rushF = new Map();
  for (const d of s.def) {
    if (d.rush) { const v = A(d, "rsh") - (blk - 5); s.rushF.set(d, clamp(1 + v * 0.008, .8, 1.25)); shift.push([d, s.qbp, -clamp(v * FX.rush, -.5, .5)]); }
    else if (d.man) shift.push([d, d.man, clamp(((A(d.man, "rte") + A(d.man, "spd")) - (A(d, "cov") + A(d, "spd"))) / 2 * FX.sep, -.7, .7)]);
  }
  for (const [d, o, w] of shift) d.path = d.path.map((p, i) => {
    const k = clamp((i - s.snap - 6) / 14, 0, 1), q = o.path[Math.min(i, o.path.length - 1)], D = hyp(p, q);
    if (!k || D < .01) return p;
    const n = Math.max(Math.min(D, .5), D + w * k); return { x: q.x + (p.x - q.x) / D * n, y: q.y + (p.y - q.y) / D * n };
  });
  s.qbF = clamp(1 + (A(s.qbp, "spd") - 72) * .006, .85, 1.14);
}
const rf = (s, d) => s.rushF?.get(d) || 1;

// ---- Freier QB ----
// Solange der Stick unberührt bleibt, folgt der QB dem Original. Danach steuert ihn der Spieler,
// und Line und Pass Rush verschieben sich mit begrenztem Tempo zu ihm hin.
const QB_V = 5, QB_A = 16;
export function startLive(s) {
  s.live = { free: false, x: 0, y: 0, vx: 0, vy: 0 };
  for (const p of s.players) if (p.role === "L" || p.rush) p.off = { x: 0, y: 0 };
}
export const stopLive = s => { s.live = null; };
// Lauf nach Fang oder Scramble: alle Positionen ab jetzt frei simuliert
function freeze(s, t) { const all = s.players.map(p => at(s, p, t)); s.players.forEach((p, i) => { p.abs = all[i]; }); }
function chase(s, q, dt, v, skip) {
  let near = 99;
  for (const d of s.def) {
    const D = hyp(d.abs, q), go = Math.min(Math.max(0, D - 0.7), v(d) * dt);
    if (D > 0.01 && d !== skip) { d.abs.x += (q.x - d.abs.x) / D * go; d.abs.y += (q.y - d.abs.y) / D * go; }
    near = Math.min(near, hyp(d.abs, q));
  }
  return near;
}
export function startCarry(s, t, p, spot, yards) {
  freeze(s, t); p.abs = { ...spot };
  s.carry = { p, x0: spot.x, to: Math.min(s.los + yards, 113), side: Math.sign(spot.y - WIDTH / 2) || 1, v: 5, t: 0 };
}
// true, sobald der Ballträger am Ziel ist
export function stepCarry(s, dt) {
  const c = s.carry, a = c.p.abs, left = c.to - a.x; c.t += dt; c.v = Math.min(9, c.v + 5 * dt);
  if (Math.abs(left) > 0.15) { a.x += Math.sign(left) * Math.min(Math.abs(left), c.v * dt); a.y = clamp(a.y + c.side * 1.4 * dt, 1, WIDTH - 1); }
  chase(s, a, dt, () => left > 6 ? 5.5 : 8);
  return Math.abs(left) <= 0.15 || c.t > 9;
}
// Interception-Return: der Verteidiger läuft Richtung andere Endzone, die Offense jagt ihn (nur Anzeige)
export function startReturn(s, t, d, spot, beaten) { freeze(s, t); s.ret = { d, beaten, v: 1.5, t: 0, on: true }; d.abs = { ...spot }; }
export function stepReturn(s, dt) {
  const r = s.ret; if (!r.on) return false; const a = r.d.abs; r.t += dt; if (r.t < .3) return true; r.v = Math.min(7.5, r.v + 6 * dt);
  a.x = Math.max(1, a.x - r.v * dt); a.y = clamp(a.y + (a.y > WIDTH / 2 ? .9 : -.9) * dt, 1.2, WIDTH - 1.2); let near = 99;
  for (const p of s.players) { if (p.role === "D" || p.role === "Q" || (p === r.beaten && r.t < 1.1)) continue; const D = hyp(p.abs, a), go = Math.min(Math.max(0, D - .6), (p.role === "L" ? 4.5 : 7.2) * dt); if (D > .01) { p.abs.x += (a.x - p.abs.x) / D * go; p.abs.y += (a.y - p.abs.y) / D * go; } near = Math.min(near, hyp(p.abs, a)); }
  return r.on = near > .8 && r.t < 2.2 && a.x > 1.5;
}
// fwd/right: Stick in Feldrichtung, Betrag bis 1. Rückgabe true = Sack.
export function step(s, t, dt, fwd, right) {
  const L = s.live, f = Math.min(s.snap + t * HZ, s.rel), real = lerpPath(s.qbp.path, f), late = t - s.relT;
  if (!L.free && t > 0.3 && Math.hypot(fwd, right) > 0.15) {
    const q = at(s, s.qbp, t), v = vel(s.qbp.path, f);
    Object.assign(L, { free: true, x: q.x, y: q.y, vx: v.x, vy: v.y });
  }
  if (L.free) {
    const V = (L.run ? 6.2 : QB_V) * (s.qbF || 1), ax = fwd * V * (fwd < 0 ? 0.6 : 1) - L.vx, ay = -right * V - L.vy, a = Math.hypot(ax, ay), k = a ? Math.min(1, QB_A * (s.slip || 1) * dt / a) : 0;
    L.vx += ax * k; L.vy += ay * k; L.x += L.vx * dt; L.y += L.vy * dt;
    for (const p of s.players) if (p.role === "L") {       // nicht durch die eigene Line laufen
      const o = at(s, p, t), d = Math.hypot(L.x - o.x, L.y - o.y);
      if (d < 0.8 && d > 0.01) { L.x = o.x + (L.x - o.x) / d * 0.8; L.y = o.y + (L.y - o.y) / d * 0.8; }
    }
    if (s.canRun && L.x > s.los + 0.2 && !L.run) { L.run = t; freeze(s, t); }
    if (L.run) {
      if (L.y < 0.6 || L.y > WIDTH - 0.6) return "oob";
      if (L.x >= 110.3) return "td";
      const since = t - L.run, near = chase(s, L, dt, d => since < 0.25 ? 1.5 : d.rush && !s.keep ? 4.8 : d.a ? clamp(6.6 + (A(d, "spd") - 82) * .04, 4.6, 7.2) : 6.6);
      return near < 1 && since > 0.15 ? "tackle" : false;
    }
    L.x = clamp(L.x, 0.5, s.canRun ? 120 : s.los - 0.6); L.y = clamp(L.y, 0.5, WIDTH - 0.5);
  }
  const q = at(s, s.qbp, t);
  let near = 99;
  const line = s.players.filter(p => p.role === "L").map(p => at(s, p, t));
  for (const p of s.players) {
    if (!p.off) continue;
    const o = at(s, p, t), d = hyp(o, q), blocked = p.rush && line.some(l => hyp(l, o) < 1.3);   // Block bremst, löst sich mit der Zeit
    let wx, wy, v;
    if (p.rush && late > 0) {
      const go = Math.max(0, d - 0.6) / (d || 1); wx = (q.x - o.x) * go; wy = (q.y - o.y) * go; v = (blocked ? Math.min(5, 1.6 + 1.3 * late) : Math.min(7, 3.2 + 2 * late)) * rf(s, p);
    } else {
      const c = clamp(1.15 - hyp(lerpPath(p.path, f), real) / 10, 0, 1);
      wx = (q.x - real.x) * c - p.off.x; wy = (q.y - real.y) * c - p.off.y; v = p.rush ? (blocked ? 2.2 : 4.2) : 3.4;
    }
    const w = Math.hypot(wx, wy), k = w ? Math.min(1, v * dt / w) : 0;
    p.off.x += wx * k; p.off.y += wy * k;
    if (p.rush) near = Math.min(near, hyp(at(s, p, t), q));
  }
  if (s.sack && !L.free && late >= 0) return true;
  return (late > 0.3 && near < 1.1) || (L.free && t > 0.8 && near < 0.95) || late > 5;
}

// Position von Spieler p, t Sekunden nach dem Snap (kontrafaktische Welt ab dem echten Wurf).
export function at(s, p, t) {
  const f = s.snap + t * HZ;
  if (s.live) {
    if (p.abs && p !== s.qbp) return p.abs;
    if (p === s.qbp && s.live.free) return { x: s.live.x, y: s.live.y };
    if (p.off) { const b = lerpPath(p.path, Math.min(f, s.rel)); return { x: b.x + p.off.x, y: b.y + p.off.y }; }
  }
  if (f <= s.rel) return lerpPath(p.path, f);
  if (p.role === "R") {                         // Routen bleiben echt bis zur Ankunft des Balls
    const end = Math.max(s.arr, s.rel);
    if (f <= end) return lerpPath(p.path, f);
    return drift(p.path, end, f, 1.5);
  }
  if (p.role === "D" && p.man) {
    const a = lerpPath(p.path, s.rel), m = lerpPath(p.man.path, s.rel), n = at(s, p.man, t);
    return { x: a.x + n.x - m.x, y: clamp(a.y + n.y - m.y, -1, WIDTH + 1) };
  }
  if (p.role === "D" && p.rush) {               // Pocket bricht zusammen
    const a = lerpPath(p.path, s.rel), q = lerpPath(s.qbp.path, s.rel), L = hyp(a, q) || 1;
    const go = Math.min(Math.max(0, L - 0.6), 3.2 * rf(s, p) * (f - s.rel) / HZ);
    return { x: a.x + (q.x - a.x) / L * go, y: a.y + (q.y - a.y) / L * go };
  }
  return drift(p.path, s.rel, f, p.role === "Q" ? 0.15 : 0.5);
}
function drift(path, f0, f, tau) {
  const a = lerpPath(path, f0), v = vel(path, f0), k = tau * (1 - Math.exp(-(f - f0) / HZ / tau));
  return { x: a.x + v.x * k, y: a.y + v.y * k };
}

export function pressureDist(s, t) {
  const q = at(s, s.qbp, t);
  return Math.min(...s.def.map(d => hyp(at(s, d, t), q)));
}
// Zeitpunkt, an dem der Sack fällt, wenn nicht geworfen wird.
export function sackTime(s) {
  if (s.sack) return s.relT;
  for (let t = s.relT + 0.3; t < s.relT + 2.5; t += 0.1) if (pressureDist(s, t) < 1.1) return t;
  return s.relT + 2.5;
}

// ---- Expected Points ----
function frac(arr, v) {
  v = clamp(v, arr[0], arr[arr.length - 1]);
  let i = 0; while (i < arr.length - 2 && arr[i + 1] < v) i++;
  return [i, (v - arr[i]) / (arr[i + 1] - arr[i])];
}
export function ep(m, down, ytg, yl) {
  yl = clamp(yl, 1, 99); ytg = Math.min(ytg, yl);
  const g = m.ep[down - 1], [i, u] = frac(m.ytg, ytg), [j, v] = frac(m.yl, yl);
  return (g[i][j] * (1 - v) + g[i][j + 1] * v) * (1 - u) + (g[i + 1][j] * (1 - v) + g[i + 1][j + 1] * v) * u;
}
// EP nach einem Raumgewinn von y Yards aus der Situation von s
export function epAfter(m, s, y) {
  const yl = s.yl - y;
  if (yl <= 0) return TD;
  if (yl >= 100) return SAFETY;
  if (y >= s.ytg) return ep(m, 1, 10, yl);
  if (s.down === 4) return -ep(m, 1, 10, 100 - yl);
  return ep(m, s.down + 1, s.ytg - y, yl);
}
export const epBefore = (m, s) => ep(m, s.down, s.ytg, s.yl);

// ---- Wurf ----
export function evalThrow(m, s, r, t) {
  const q = at(s, s.qbp, t), V = BALL_V * (1 + (A(s.qbp, "arm") - 80) * .004), far = MAX_AIR + (A(s.qbp, "arm") - 80) * .3;
  let tf = 0.5, c;
  for (let k = 0; k < 12; k++) { c = at(s, r, t + tf); tf = Math.max(0.3, hyp(q, c) / V); }
  const dist = hyp(q, c), ay = c.x - s.los;
  const raw = Math.min(...s.def.map(d => hyp(at(s, d, t + tf), c)));
  const open = SEP.slope * (Math.min(raw, SEP.cap) - SEP.mean);
  const gain = d => d.rush ? 0 : CLOSE * Math.max(0, tf - REACT);
  const ds = s.def.map(d => Math.max(0.3, hyp(at(s, d, t + tf), c) - gain(d))).sort((a, b) => a - b), sep = ds[0];
  // Wurfbahn: Parabel mit echter Flugzeit; Verteidiger, der den Ball in Reichweite kreuzt
  const peak = 10.7 * tf * tf / 8;
  let lane = false;
  for (const d of s.def) {
    if (d.rush) continue;
    for (let u = 0.25; u < 0.88 && !lane; u += 0.06) {
      const h = 2 * (1 - u) + 1.4 * u + 4 * peak * u * (1 - u);
      if (h < 2.9 && hyp(at(s, d, t + tf * u), { x: q.x + (c.x - q.x) * u, y: q.y + (c.y - q.y) * u }) < 0.9) lane = true;
    }
  }
  const con = sig((CAL.sepMid - sep) / CAL.sepW), press = pressureDist(s, t);
  const pr = sig((CAL.prMid - press) / CAL.prW);
  const outside = +(Math.abs(q.y - s.ball[0].y) > POCKET);
  const X = [1, ay, Math.max(ay - 15, 0), Math.min(ay, 0), con, pr, con * ay / 10, outside];
  const extra = ds.slice(1).filter(v => v < 2.2).length;
  const lin = (w, k, o) => sig(X.reduce((a, v, i) => a + v * w[i], o) + extra * EXTRA[k] + (lane ? LANE[k] : 0));
  const near = s.def.filter(d => !d.rush).map(d => [hyp(at(s, d, t + tf), c), d]).sort((a, b) => a[0] - b[0])[0]?.[1];
  const hand = A(s.qbp, "acc") + A(r, "hnd") - 160, cov = A(near, "cov") - 80;
  let pc = lin(m.comp, "comp", open + FX.comp * (hand - cov * con) + (m.air || 0)), pi = lin(m.int, "int", -open + FX.comp * (cov - (A(s.qbp, "acc") - 80)));
  const out = c.y < 0.7 || c.y > WIDTH - 0.7 || c.x > 119.3 || c.x < 0;
  if (out) { pc *= 0.05; pi *= 0.1; }
  if (dist > far) pc *= Math.exp(-(dist - far) / 4);
  pi = Math.min(pi, 1 - pc);
  // Wert nach Fang: gemittelt über die YAC-Dezile echter Fänge
  let b = 0; while (b < m.ayBins.length && ay > m.ayBins[b]) b++;
  const air = Math.round(ay), mix = (a, c) => a.map((v, i) => v * (1 - con) + c[i] * con);
  const tight = s.yl <= 10 && air < s.yl, z = +(air > 0);
  const yac = tight ? mix(m.yacGoal[0][z], m.yacGoal[1][z]).map(v => v * (s.yl - air)) : mix(m.yac[0][b], m.yac[1][b]);
  const legs = clamp(1 + FX.yac * (A(r, "spd") - 82) - FX.yac * .6 * (A(near, "tkl") - 80), .7, 1.4);
  if (r.a) for (let i = 0; i < yac.length; i++) if (yac[i] > 0) yac[i] = Math.min(yac[i] * legs, tight ? s.yl - air : 99);
  const vals = yac.map(v => epAfter(m, s, air + Math.round(v)));
  const eC = vals.reduce((a, v) => a + v, 0) / vals.length;
  const spot = clamp(s.yl - air, -10, 99);
  const eInt = -ep(m, 1, 10, spot <= 0 ? 80 : 100 - spot), eInc = epAfter(m, s, 0), e0 = epBefore(m, s);
  return { r, t, tf, from: q, to: c, dist, ay: air, outside: !!outside, sep: raw, con, press, pr, lane, extra, out, pc, pi, yac,
    eC: eC - e0, eInt: eInt - e0, eInc: eInc - e0, x: pc * eC + pi * eInt + (1 - pc - pi) * eInc - e0 };
}
export const evalAway = (m, s) => epAfter(m, s, 0) - epBefore(m, s);
export function evalSack(m, s, t) {
  const y = Math.min(0, Math.round(at(s, s.qbp, t).x - s.los));
  return { y, x: epAfter(m, s, y) - epBefore(m, s) };
}
// Der Profi auf derselben Skala
export function evalPro(m, s) {
  if (s.sack) return { x: epAfter(m, s, s.yds) - epBefore(m, s), kind: "sack" };
  if (s.target == null) return { x: evalAway(m, s), kind: "away" };
  return { ...evalThrow(m, s, s.players[s.target], s.relT), kind: "throw" };
}
export function options(m, s, t) {
  return s.recv.map(r => evalThrow(m, s, r, t)).sort((a, b) => b.x - a.x);
}
// Ergebnis würfeln (nur Anzeige, zählt nicht für die Rangliste)
export function roll(m, s, v, rnd = Math.random) {
  const u = rnd(), e0 = epBefore(m, s);
  if (u < v.pc) {
    const y = Math.min(s.yl, v.ay + Math.round(v.yac[Math.floor(rnd() * v.yac.length)]));
    return { kind: y >= s.yl ? "td" : "catch", y, epa: epAfter(m, s, y) - e0 };
  }
  return u < v.pc + v.pi ? { kind: "int", y: 0, epa: v.eInt } : { kind: "inc", y: 0, epa: v.eInc };
}
