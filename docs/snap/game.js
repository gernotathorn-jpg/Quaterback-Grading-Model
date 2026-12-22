import * as E from "./engine.js";

let V3 = null;          // 3D-Ansicht, null = Draufsicht (ohne WebGL)

const $ = id => document.getElementById(id);
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const sgn = (v, d = 2) => (v < -0.5 / 10 ** d ? "−" : "+") + Math.abs(v).toFixed(d).replace(".", ",");
const pct = v => Math.round(v * 100) + " %";
const cls = v => v >= 0 ? "up" : "down";
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
const TEAM = {
  NE: { name: "Patriots", shirt: "#14284b", trim: "#c8102e", helm: "#c3cad1", num: "#fff" },
  KC: { name: "Chiefs", shirt: "#f4f4f2", trim: "#e31837", helm: "#d5152f", num: "#c8102e" },
};

// ---------- Speicher ----------
const KEY = "snapgame.v1";
let store = { players: [{ id: "p1", name: "Du", r: {}, seen: [] }], active: "p1", serie: 1 };
const valid = d => d && Array.isArray(d.players) && d.players.some(p => !p.remote);
function restore(d) { if (valid(d)) store = d; }
try { restore(JSON.parse(localStorage.getItem(KEY))); } catch { /* ohne Speicher spielbar */ }
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* ohne Speicher spielbar */ }
  try { window.claude?.hot?.snapshot(() => store); } catch { /* nur in Artifacts */ }
}
const me = () => store.players.find(p => p.id === store.active && !p.remote) || store.players.find(p => !p.remote);

// ---------- Zustand ----------
let M, SN, pro = {}, S, phase = "load", T = 0, last = 0, speed = 1, shot = null, view = null, timer = 0, sackAt = 0;
const stick = { x: 0, y: 0 }, keys = new Set();

const serieSnaps = n => SN.filter(s => s.series === n);
function nextSnap() {
  const list = serieSnaps(store.serie), p = me(), done = s => s.id in p.r || p.seen.includes(s.id);
  const from = S && S.series === store.serie ? list.indexOf(S) + 1 : 0;
  const order = [...list.slice(from), ...list.slice(0, from)];
  load(order.find(s => !done(s)) || order[0]);
}
function load(s) {
  clearTimeout(timer);
  if (S) E.stopLive(S);
  S = s; phase = "pre"; T = -s.snap / E.HZ; shot = null; view = null; E.startLive(s); keys.clear();
  V3?.load(s);
  $("say").hidden = true;
  const ort = s.yl === 50 ? "50" : s.yl < 50 ? `${s.deff} ${s.yl}` : `${s.off} ${100 - s.yl}`;
  $("sit").innerHTML = `<b>${s.down}. &amp; ${s.ytg >= s.yl ? "Goal" : s.ytg} an der ${ort}</b>${s.off} ${s.so} : ${s.sd} ${s.deff}, ${s.q}. Viertel ${esc(s.clock)}`;
  bar(); panel(); kick();
}
function bar() {
  const b = $("bar");
  if (phase === "pre") b.innerHTML = `<button class="go" id="snapB">Snap</button>`;
  else if (phase === "live") b.innerHTML = S.recv.map((r, i) => `<button data-r="${i}" aria-label="Wurf auf ${esc(r.name)}">${i + 1}<span> ${esc(r.name)}</span></button>`).join("") + `<button data-r="w" aria-label="Wegwerfen">X<span> Wegwerfen</span></button>`;
  else if (phase === "done") b.innerHTML = `<button id="orig">Original ansehen</button><button class="go" id="nextB">Nächster Snap</button>`;
  else if (phase === "orig") b.innerHTML = `<button id="back">Zurück zur Auswertung</button>`;
  else b.innerHTML = "";
  $("stage").dataset.phase = phase;
}
function snap() {
  if (phase !== "pre") return;
  speed = +$("tempo").value;
  phase = "live"; T = Math.max(T, -0.4); last = 0; bar(); panel(); kick();
}
function release(k) {
  if (phase !== "live" || T < E.MIN_T) return;
  const pv = pro[S.id];
  if (k === "w") finish({ kind: "away", t: T, x: E.evalAway(M, S), epa: E.evalAway(M, S), say: "Weggeworfen" });
  else {
    const r = S.recv[k]; if (!r) return;
    const v = E.evalThrow(M, S, r, T), o = E.roll(M, S, v);
    const say = { td: "Touchdown", catch: `Gefangen, ${o.y} ${Math.abs(o.y) === 1 ? "Yard" : "Yards"}`, int: "Interception", inc: "Unvollständig" }[o.kind];
    shot = { kind: "throw", t: T, x: v.x, v, epa: o.epa, say, res: o.kind, pv };
    phase = "air"; bar();
  }
}
function sacked() {
  const k = E.evalSack(M, S, T);
  finish({ kind: "sack", t: T, x: k.x, epa: k.x, say: `Sack, ${k.y} Yards`.replace("-", "−") });
}
function finish(o) {
  shot = o; phase = "over"; sackAt = performance.now(); bar();
  shot.opts = E.options(M, S, Math.max(E.MIN_T, o.kind === "sack" ? o.t - 0.3 : o.t));
  const p = me(), first = !(S.id in p.r) && !p.seen.includes(S.id);
  shot.counts = first && speed === 1;
  if (shot.counts) p.r[S.id] = Math.round(o.x * 1000) / 1000;
  else if (first) p.seen.push(S.id);
  save();
  $("say").textContent = o.say; $("say").hidden = false;
  timer = setTimeout(() => { $("say").hidden = true; phase = "done"; bar(); panel(); ranks(); kick(); }, 1100);
}

// ---------- Panel ----------
const stats = p => {
  const ids = Object.keys(p.r).filter(id => id in pro);
  const calc = l => ({ n: l.length, x: mean(l.map(i => p.r[i])), pro: mean(l.map(i => pro[i].x)) });
  return { ...calc(ids), NE: calc(ids.filter(i => pro[i].off === "NE")), KC: calc(ids.filter(i => pro[i].off === "KC")) };
};
function bars(v, max) {
  const w = Math.min(1, Math.abs(v) / max) * 50;
  return `<div class="track"><i style="width:${w}%;left:${v < 0 ? 50 - w : 50}%"></i></div>`;
}
function panel() {
  const p = me(), list = serieSnaps(store.serie), n = list.filter(s => s.id in p.r).length, el = $("panel");
  if (phase !== "done") {
    const st = stats(p), again = S.id in p.r || p.seen.includes(S.id);
    el.innerHTML = `<div><h2>${esc(S.qb.replace(".", ". "))}</h2><p>${TEAM[S.off].name} im Angriff, Snap ${list.indexOf(S) + 1} von ${list.length} in Serie ${store.serie}</p></div>
      <p>${again ? "Diesen Snap kennst du schon. Er zählt nicht noch einmal." : "Lies die Coverage, dann Snap. Weich dem Druck mit dem Joystick aus und wirf: Receiver antippen oder seine Zahl drücken. Der Ball wird automatisch in den Lauf gespielt."}</p>
      <div class="vs"><div><span>${esc(p.name)}, EPA/Attempt</span><b>${st.n ? sgn(st.x) : "–"}</b></div><div><span>Profi, gleiche Snaps</span><b>${st.n ? sgn(st.pro) : "–"}</b></div></div>
      <p class="note">${n} von ${list.length} Snaps der Serie gewertet. Leertaste: Snap, 1 bis ${S.recv.length}: Wurf, X: wegwerfen, WASD oder Pfeile: laufen. Maus an den Rand oder Wischen: umsehen.</p>`;
    return;
  }
  const P = pro[S.id], d = shot.x - P.x, v = shot.v, tgt = P.kind === "throw" ? S.players[S.target].name : null;
  const real = P.kind === "sack" ? `hielt den Ball ${S.relT.toFixed(1).replace(".", ",")} s und wurde gesackt`
    : P.kind === "away" ? `warf den Ball nach ${S.relT.toFixed(1).replace(".", ",")} s weg`
    : `warf nach ${S.relT.toFixed(1).replace(".", ",")} s auf ${tgt}: ${S.res}${S.res === "Unvollständig" ? "" : `, ${S.yds} Yards`}`;
  const mine = v ? `Du auf ${esc(v.r.name)}` : shot.kind === "sack" ? "Du, Sack" : "Du, weggeworfen";
  el.innerHTML = `<div><h2 class="${cls(d)}">${sgn(d)} zum Profi</h2><p>${shot.counts ? "Gewertet" : "Ohne Wertung"}. Auf dem Feld: ${esc(shot.say)} (${sgn(shot.epa)} EPA).</p></div>
    <div class="vs"><div><span>${mine}</span><b>${sgn(shot.x)}</b></div><div><span>${esc(S.qb.replace(".", ". "))}</span><b>${sgn(P.x)}</b></div></div>
    ${v ? `<div class="k"><div><span>Fang</span><b>${pct(v.pc)}</b></div><div><span>INT</span><b>${pct(v.pi)}</b></div><div><span>Abstand</span><b>${v.sep.toFixed(1).replace(".", ",")} yd</b></div><div><span>Air Yards</span><b>${String(v.ay).replace("-", "−")}</b></div></div>` : ""}
    <div><h3>Deine Optionen nach ${shot.t.toFixed(1).replace(".", ",")} s</h3>${shot.opts.map(o => `<div class="row ${v && o.r === v.r ? "me" : ""}"><span>${esc(o.r.name)}<small>${pct(o.pc)} Fang${o.r.i === S.target ? ", Profi-Ziel" : ""}</small></span>${bars(o.x, 2)}<span>${sgn(o.x)}</span></div>`).join("")}</div>
    <p>${esc(S.qb.replace(".", ". "))} ${esc(real)}. Echte EPA ${sgn(S.epa)}.</p>`;
}

// ---------- Rangliste ----------
function ranks() {
  const rows = store.players.map(p => ({ p, st: stats(p) })).filter(o => o.st.n).map(o => ({ name: o.p.name, me: o.p === me(), n: o.st.n, x: o.st.x, d: o.st.x - o.st.pro }));
  rows.push({ name: "Profi (Brady, Smith)", n: SN.length, x: mean(SN.map(s => pro[s.id].x)), d: 0 });
  rows.sort((a, b) => b.d - a.d);
  $("board").innerHTML = rows.map((r, i) => `<div class="row ${r.me ? "me" : ""}"><span>${i + 1}. ${esc(r.name)}<small>${r.n} Att., ${sgn(r.x)} EPA/Att.${r.n < 15 ? ", vorläufig" : ""}</small></span>${bars(r.d, 1)}<span>${r.d ? sgn(r.d) : "0,00"}</span></div>`).join("")
    + (rows.length < 2 ? `<p style="padding-top:14px">Spiel deinen ersten Snap in Echtzeit, dann stehst du hier.</p>` : "");
  const st = stats(me());
  $("duelT").textContent = `${me().name} im Duell`;
  $("duel").innerHTML = [["NE", "Tom Brady"], ["KC", "Alex Smith"]].map(([k, n]) => { const c = st[k], d = c.x - c.pro;
    return `<div><span>gegen ${n}</span><b class="${c.n ? cls(d) : ""}">${c.n ? sgn(d) : "–"}</b><small class="note">${c.n ? `${sgn(c.x)} zu ${sgn(c.pro)}, ${c.n} Att.` : "noch kein Snap"}</small></div>`; }).join("");
  const q = M.season.map(r => ({ ...r }));
  if (st.n) q.push({ name: me().name, team: "", n: st.n, epa: st.x, me: true });
  q.sort((a, b) => b.epa - a.epa);
  $("season").innerHTML = q.map((r, i) => `<div class="row ${r.me ? "me" : ""}"><span>${i + 1}. ${esc(r.name)}<small>${esc(r.team)}${r.team ? ", " : ""}${r.n} Att.</small></span>${bars(r.epa, 0.4)}<span>${sgn(r.epa)}</span></div>`).join("");
}
function selects() {
  $("who").innerHTML = store.players.filter(p => !p.remote).map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("");
  $("who").value = me().id;
  $("serie").innerHTML = [1, 2, 3, 4, 5].map(n => `<option value="${n}">Serie ${n}</option>`).join("");
  $("serie").value = store.serie;
}

// ---------- Zeichnen ----------
const cv = $("cv"), g = cv.getContext("2d");
let W = 0, H = 0;
function size() {
  const d = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight;
  cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); view = null; V3?.size(W, H); kick();
}
function pos(p) {
  if (phase === "orig") { const a = p.path; return a[Math.max(0, Math.min(a.length - 1, Math.round((S.snap + T * E.HZ))))]; }
  return E.at(S, p, phase === "done" ? shot.t : T);
}
function camera(P, snapTo) {
  let hi = S.los + 24, lo = S.los - 11;
  for (const o of P) if (o.p.role === "R" || (phase === "orig" && o.p.role === "Q")) hi = Math.max(hi, o.x + 5), lo = Math.min(lo, o.x - 3);
  if (shot?.v) hi = Math.max(hi, shot.v.to.x + 4);
  if (phase === "done" && pro[S.id].to) hi = Math.max(hi, pro[S.id].to.x + 3);
  lo = Math.min(lo, P[0].x - 4); hi = Math.min(hi, 121); lo = Math.max(lo, -1);
  const pad = W < 600 ? 116 : 70, k = Math.min(W / 55, (H - pad) / (hi - lo)), slack = (H - pad) / k - (hi - lo), tgt = { k, base: lo - slack / 2 };
  view = !view || snapTo ? tgt : { k: view.k + (k - view.k) * .08, base: view.base + (lo - view.base) * .08 };
}
const X = y => W / 2 - (y - E.WIDTH / 2) * view.k, Y = x => H - (W < 600 ? 116 : 70) - (x - view.base) * view.k;
// Feld mit Linien, Zahlen und Endzonen; auch als Textur für die 3D-Ansicht
function paint(g, k, X, Y, off, deff) {
  const l = X(E.WIDTH), r = X(0);
  for (let x = 10; x < 110; x += 5) { g.fillStyle = (x / 5) % 2 ? "#2a7c40" : "#257239"; g.fillRect(l, Y(x + 5), r - l, 5 * k + 1); }
  for (const [x, t] of [[110, deff], [0, off]]) {
    g.fillStyle = TEAM[t].trim; g.fillRect(l, Y(x + 10), r - l, 10 * k);
    g.save(); g.fillStyle = "#ffffffd0"; g.font = `700 ${6 * k}px Saira Condensed, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    g.translate(X(E.WIDTH / 2), Y(x + 5)); g.fillText(TEAM[t].name, 0, 0); g.restore();
  }
  g.strokeStyle = "#ffffffb0"; g.lineWidth = Math.max(1, .15 * k); g.strokeRect(l, Y(120), r - l, 120 * k);
  g.beginPath();
  for (let x = 10; x <= 110; x += 5) { g.moveTo(l, Y(x)); g.lineTo(r, Y(x)); }
  g.stroke();
  g.beginPath();
  for (let x = 11; x < 110; x++) for (const y of [.6, 23.6, 29.7, 52.7]) { g.moveTo(X(y) - .35 * k, Y(x)); g.lineTo(X(y) + .35 * k, Y(x)); }
  g.stroke();
  g.fillStyle = "#ffffffb8"; g.font = `700 ${2.6 * k}px Saira Condensed, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  for (let x = 20; x <= 100; x += 10) for (const y of [8, E.WIDTH - 8]) {
    g.save(); g.translate(X(y), Y(x)); g.rotate(y < 20 ? -Math.PI / 2 : Math.PI / 2); g.fillText(50 - Math.abs(x - 60), 0, 0); g.restore();
  }
}
function field() {
  const k = view.k, l = X(E.WIDTH), r = X(0);
  g.fillStyle = "#174f28"; g.fillRect(0, 0, W, H);
  paint(g, k, X, Y, S.off, S.deff);
  const line = (x, c) => { g.fillStyle = c; g.fillRect(l, Y(x) - Math.max(1.5, .14 * k), r - l, Math.max(3, .28 * k)); };
  line(S.los, "#2f7bff"); if (S.ytg < S.yl) line(S.los + S.ytg, "#ffd21f");
}
function man(o) {
  const c = TEAM[o.p.role === "D" ? S.deff : S.off], k = Math.max(view.k, 7.5), x = X(o.y), y = Y(o.x);
  g.save(); g.translate(x, y);
  g.fillStyle = "#0005"; g.beginPath(); g.ellipse(.3 * k, .4 * k, 1.15 * k, .75 * k, 0, 0, 7); g.fill();
  g.rotate(o.a);
  g.fillStyle = c.shirt; g.strokeStyle = c.trim; g.lineWidth = .16 * k;       // Schulterpolster
  g.beginPath(); g.roundRect(-1.15 * k, -.55 * k, 2.3 * k, 1.1 * k, .5 * k); g.fill(); g.stroke();
  g.fillStyle = c.helm; g.beginPath(); g.ellipse(0, -.12 * k, .52 * k, .62 * k, 0, 0, 7); g.fill();
  g.strokeStyle = "#0006"; g.lineWidth = .1 * k; g.stroke();
  g.fillStyle = c.shirt; g.fillRect(-.09 * k, -.7 * k, .18 * k, 1.1 * k);     // Helmstreifen
  g.restore();
}
function tag(o, txt, hot) {
  const x = X(o.y), y = Y(o.x) - Math.max(view.k, 7.5) * 1.5 - 9;
  g.font = "700 17px Saira Condensed, sans-serif"; const w = Math.max(22, g.measureText(txt).width + 12);
  g.fillStyle = hot ? "#ffd21f" : "#fff"; g.beginPath(); g.roundRect(x - w / 2, y - 11, w, 22, 11); g.fill();
  g.fillStyle = "#11211a"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, x, y + 1);
}
function ball(x, y, h = 0) {
  const k = Math.max(view.k, 8), px = X(y), py = Y(x);
  g.fillStyle = "#0006"; g.beginPath(); g.ellipse(px, py, .4 * k, .3 * k, 0, 0, 7); g.fill();
  const z = 1 + h * .09;
  g.fillStyle = "#8a4420"; g.strokeStyle = "#fff"; g.lineWidth = 1.2;
  g.beginPath(); g.ellipse(px, py - h * k * .45, .36 * k * z, .6 * k * z, 0, 0, 7); g.fill(); g.stroke();
}
function throwLine(a, b, c, dash) {
  g.strokeStyle = c; g.lineWidth = 3; g.setLineDash(dash); g.beginPath(); g.moveTo(X(a.y), Y(a.x));
  g.quadraticCurveTo((X(a.y) + X(b.y)) / 2, (Y(a.x) + Y(b.x)) / 2 - 14, X(b.y), Y(b.x)); g.stroke(); g.setLineDash([]);
}
let live = [];
function draw() {
  if (!S || !W) return;
  if (V3 && phase !== "done") return draw3d();
  live = S.players.map(p => {
    const c = pos(p), old = p.shown || c, dx = c.x - old.x, dy = c.y - old.y;
    p.shown = { x: c.x, y: c.y, a: old.a ?? (p.role === "D" ? Math.PI : 0) };
    if (Math.hypot(dx, dy) > .03 && Math.hypot(dx, dy) < 2 && p.role !== "L" && p.role !== "Q") {
      const want = Math.atan2(-dy, dx); let q = want - p.shown.a; q = Math.atan2(Math.sin(q), Math.cos(q)); p.shown.a += q * .2;
    }
    return { p, x: c.x, y: c.y, a: p.shown.a };
  });
  camera(live, phase === "done" || phase === "pre"); field();
  for (const o of live) man(o);
  const qb = live[0];
  if (phase === "done") {
    const P = pro[S.id];
    if (P.kind === "throw") throwLine(P.from, P.to, "#ffffffc0", [7, 6]);
    if (shot.v) { throwLine(shot.v.from, shot.v.to, "#ffd21f", []); ball(shot.v.to.x, shot.v.to.y); }
    for (const o of shot.opts) tag(live[o.r.i], sgn(o.x, 1), shot.v && o.r === shot.v.r);
  } else if (phase === "orig") {
    const b = S.ball[Math.max(0, Math.min(S.ball.length - 1, Math.round(S.snap + T * E.HZ)))]; ball(b.x, b.y);
    if (S.target != null) tag(live[S.target], S.players[S.target].name, true);
  } else {
    S.recv.forEach((r, i) => tag(live[r.i], String(i + 1), shot?.v?.r === r));
    if (phase === "air") {
      const v = shot.v, u = Math.min(1, (T - v.t) / v.tf), pk = 10.7 * v.tf * v.tf / 8;
      ball(v.from.x + (v.to.x - v.from.x) * u, v.from.y + (v.to.y - v.from.y) * u, 4 * pk * u * (1 - u) + 1);
    } else if (shot?.v) ball(shot.v.to.x, shot.v.to.y);
    else {
      const u = Math.max(0, Math.min(1, T / .5)), b0 = { x: S.los, y: S.ball[S.snap].y };
      ball(b0.x + (qb.x + .5 - b0.x) * u, b0.y + (qb.y - b0.y) * u);
    }
  }
}
// Blick aus dem Helm: WebGL zeichnet die Szene, dieses Canvas die Schilder darüber
const look = { x: 0, drag: null };
function draw3d() {
  const at = p => pos(p), v = shot?.v, o = phase === "orig";
  let b = null, h = 0, held = false;
  if (o) {
    const f = Math.max(0, Math.min(S.ball.length - 1, S.snap + T * E.HZ)), i = Math.floor(f), n = S.ball[Math.min(i + 1, S.ball.length - 1)], a = S.ball[i];
    b = { x: a.x + (n.x - a.x) * (f - i), y: a.y + (n.y - a.y) * (f - i) };
    const u = (f - S.rel) / Math.max(1, S.arr - S.rel), tf = (S.arr - S.rel) / E.HZ;
    held = f > S.snap + 5 && f < S.rel && !S.sack || (S.sack && f > S.snap + 5);
    h = u > 0 && u < 1 && !S.sack ? 2 * (1 - u) + 1.3 * u + 10.7 * tf * tf / 2 * u * (1 - u) : u >= 1 ? 1.2 : 1.1;
  } else if (phase === "air" || (phase === "over" && v)) {
    const u = Math.min(1, (T - v.t) / v.tf);
    b = { x: v.from.x + (v.to.x - v.from.x) * u, y: v.from.y + (v.to.y - v.from.y) * u };
    h = 2 * (1 - u) + 1.3 * u + 10.7 * v.tf * v.tf / 2 * u * (1 - u);
    if (phase === "over" && shot.res === "inc") h = .15;
  } else if (T < .5) {
    const u = Math.max(0, T / .5), q = at(S.qbp), y0 = S.ball[S.snap].y;
    b = { x: S.los + (q.x + .5 - S.los) * u, y: y0 + (q.y - y0) * u }; h = .2 + 1.1 * u;
  } else held = phase === "live" || shot?.kind === "sack";
  const tags = V3.render({ phase, T, at, ball: b, h, held, look: look.x, sinceEnd: performance.now() - sackAt,
    sack: phase === "over" && shot.kind === "sack", target: v ? v.r : o && T > S.relT && S.target != null ? S.players[S.target] : null, thrown: v && phase !== "live" ? T - v.t : o ? T - S.relT : -1 });
  g.clearRect(0, 0, W, H);
  const list = o ? (S.target != null ? [S.players[S.target]] : []) : S.recv;
  list.forEach((r, i) => {
    const q = tags.get(r.i), txt = o ? r.name : String(i + 1), hot = o || v?.r === r;
    live[r.i] = q;
    if (q.side) edge(q.side, q.sy, txt, hot); else label(q.sx, q.sy, txt, hot);
  });
}
function label(x, y, txt, hot) {
  g.font = "700 19px Saira Condensed, sans-serif"; const w = Math.max(26, g.measureText(txt).width + 14);
  g.fillStyle = "#0008"; g.beginPath(); g.roundRect(x - w / 2 - 2, y - 14, w + 4, 30, 14); g.fill();
  g.fillStyle = hot ? "#ffd21f" : "#fff"; g.beginPath(); g.roundRect(x - w / 2, y - 13, w, 26, 13); g.fill();
  g.fillStyle = "#11211a"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, x, y + 1);
}
function edge(side, y, txt, hot) {      // Receiver außerhalb des Blickfelds
  const x = side < 0 ? 26 : W - 26; label(x + side * -6, y, txt, hot);
  g.fillStyle = hot ? "#ffd21f" : "#fff"; g.beginPath(); g.moveTo(x + side * 20, y); g.lineTo(x + side * 11, y - 7); g.lineTo(x + side * 11, y + 7); g.fill();
}
function move(dt) {
  let x = stick.x, y = stick.y;
  if (keys.has("l")) x--; if (keys.has("r")) x++; if (keys.has("u")) y++; if (keys.has("d")) y--;
  const n = Math.max(1, Math.hypot(x, y)), a = V3 ? V3.yaw() : 0; x /= n; y /= n;
  return E.step(S, T, dt, y * Math.cos(a) - x * Math.sin(a), y * Math.sin(a) + x * Math.cos(a));   // Stick relativ zur Blickrichtung
}
let raf = 0;
function kick() { if (!raf) raf = requestAnimationFrame(frame); }
function frame(now) {
  raf = 0;
  const run = phase === "live" || phase === "air" || phase === "orig" || (phase === "pre" && T < -0.4);
  let out = false;
  if (run) {
    const t0 = T;
    T += last ? Math.min(.05, (now - last) / 1000) * (phase === "orig" || phase === "pre" ? 1 : speed) : 0; last = now;
    if (phase === "pre") T = Math.min(T, -0.4);
    if (phase === "live") out = move(T - t0);
    if (out) sacked();
    else if (phase === "air" && T >= shot.t + shot.v.tf) finish(shot);
    else if (phase === "orig" && S.snap + T * E.HZ >= S.ball.length + 4) { back(); return; }
  } else last = 0;
  draw();
  if (run || (V3 && phase !== "done" && phase !== "load" && onScreen)) kick();
}
function original() { phase = "orig"; T = -0.6; V3?.load(S); last = 0; view = null; bar(); kick(); }
function back() { phase = "done"; view = null; bar(); kick(); }

// ---------- Eingaben ----------
$("bar").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.id === "snapB") snap(); else if (b.id === "nextB") nextSnap(); else if (b.id === "orig") original(); else if (b.id === "back") back();
});
// pointerdown statt click: beim Wurf zählt jede Zehntelsekunde
$("bar").addEventListener("pointerdown", e => { const b = e.target.closest("[data-r]"); if (b) { e.preventDefault(); release(b.dataset.r === "w" ? "w" : +b.dataset.r); } });
cv.addEventListener("pointerdown", e => {
  if (phase !== "live") return;
  const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top;
  if (V3 && e.pointerType !== "mouse") { look.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: look.x, far: false }; cv.setPointerCapture(e.pointerId); }
  else pick(x, y);
});
function pick(x, y) {
  let best = -1, bd = V3 ? 70 : 60;
  S.recv.forEach((r, i) => {
    const o = live[r.i]; if (!o) return;
    const d = V3 ? (o.side ? Math.hypot((o.side < 0 ? 26 : W - 26) - x, o.sy - y) : Math.min(Math.hypot(o.sx - x, o.sy - y), Math.hypot(o.sx - x, o.by - y)))
      : Math.min(Math.hypot(X(o.y) - x, Y(o.x) - y), Math.hypot(X(o.y) - x, Y(o.x) - 25 - y));
    if (d < bd) { bd = d; best = i; }
  });
  if (best >= 0) release(best);
}
cv.addEventListener("pointermove", e => {
  const d = look.drag;
  if (d && d.id === e.pointerId) {
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) d.far = true;
    if (d.far) look.x = Math.max(-1, Math.min(1, d.x0 - (e.clientX - d.x) / W * 2));
  }
});
cv.addEventListener("pointerup", e => {
  const d = look.drag; if (!d || d.id !== e.pointerId) return;
  look.drag = null; if (d.far) return;
  const b = cv.getBoundingClientRect(); pick(e.clientX - b.left, e.clientY - b.top);
});
cv.addEventListener("pointercancel", () => { look.drag = null; });
$("stage").addEventListener("pointermove", e => {       // Maus: Mitte ist ruhig, zum Rand dreht der Kopf mit
  if (e.pointerType !== "mouse" || e.target.closest("#joy")) return;
  const b = cv.getBoundingClientRect(), u = (e.clientX - b.left) / W * 2 - 1;
  look.x = Math.sign(u) * Math.max(0, Math.abs(u) - .3) / .7;
});
$("stage").addEventListener("pointerleave", e => { if (e.pointerType === "mouse") look.x = 0; });

// ---------- Joystick ----------
const joy = $("joy"), knob = joy.firstElementChild;
let jid = null;
function joyMove(e) {
  const b = joy.getBoundingClientRect(), R = b.width / 2 - 14; let x = (e.clientX - b.left - b.width / 2) / R, y = (e.clientY - b.top - b.height / 2) / R;
  const n = Math.max(1, Math.hypot(x, y)); x /= n; y /= n; stick.x = x; stick.y = -y;
  knob.style.transform = `translate(${x * R * .8}px,${y * R * .8}px)`;
}
joy.addEventListener("pointerdown", e => { jid = e.pointerId; joy.setPointerCapture(jid); e.preventDefault(); joyMove(e); });
joy.addEventListener("pointermove", e => { if (e.pointerId === jid) joyMove(e); });
for (const t of ["pointerup", "pointercancel", "lostpointercapture"]) joy.addEventListener(t, () => { jid = null; stick.x = stick.y = 0; knob.style.transform = ""; });
const DIR = { KeyW: "u", ArrowUp: "u", KeyS: "d", ArrowDown: "d", KeyA: "l", ArrowLeft: "l", KeyD: "r", ArrowRight: "r" };
addEventListener("keyup", e => keys.delete(DIR[e.code]));
addEventListener("blur", () => keys.clear());
let onScreen = true;
new IntersectionObserver(l => { onScreen = l.at(-1).isIntersecting; if (onScreen) kick(); }).observe($("stage"));
addEventListener("keydown", e => {
  if (DIR[e.code] && (phase === "live" || phase === "pre") && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (phase === "live" || onScreen && e.code.startsWith("Key")) { keys.add(DIR[e.code]); e.preventDefault(); return; }
  }
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === "Space" || e.key === "Enter") {
    if (e.target.tagName === "BUTTON" && !e.target.closest("#bar") || e.target.tagName === "A") return;
    if (phase === "pre") snap(); else if (phase === "done") nextSnap(); else if (phase === "orig") back(); else if (phase === "load") return;
    e.preventDefault();
  } else if (/^[1-9]$/.test(e.key)) release(+e.key - 1);
  else if (e.key.toLowerCase() === "x") release("w");
});
const busy = () => ["live", "air", "over"].includes(phase);
$("who").onchange = e => { store.active = e.target.value; save(); S = null; nextSnap(); ranks(); };
$("serie").onchange = e => { store.serie = +e.target.value; save(); nextSnap(); };
for (const id of ["who", "serie"]) $(id).addEventListener("mousedown", e => { if (busy()) e.preventDefault(); });
$("tempo").onchange = e => e.target.blur();
const msg = t => { $("msg").textContent = t; };
$("add").onsubmit = e => {
  e.preventDefault(); const n = $("newName").value.trim(); if (!n) return msg("Bitte einen Namen eingeben.");
  const id = "p" + Date.now().toString(36); store.players.push({ id, name: n, r: {}, seen: [] }); store.active = id;
  $("newName").value = ""; save(); selects(); S = null; nextSnap(); ranks(); msg(`${n} ist dran.`);
};
let sure = 0;
$("del").onclick = () => {
  const p = me();
  if (Date.now() - sure > 4000) { sure = Date.now(); return msg(`Noch einmal drücken, um ${p.name} mit allen Ergebnissen zu löschen.`); }
  sure = 0; store.players = store.players.filter(q => q !== p);
  if (!store.players.some(q => !q.remote)) store.players.unshift({ id: "p" + Date.now().toString(36), name: "Du", r: {}, seen: [] });
  store.active = store.players.find(q => !q.remote).id; save(); selects(); S = null; nextSnap(); ranks(); msg(`${p.name} gelöscht.`);
};
const enc = o => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))));
$("exp").onclick = async () => {
  const p = me(); if (!Object.keys(p.r).length) return msg("Noch keine gewerteten Snaps.");
  $("code").value = "QB1." + enc({ n: p.name, r: p.r });
  try { await navigator.clipboard.writeText($("code").value); msg("Code kopiert. Freunde fügen ihn hier ein und sehen dich in ihrer Rangliste."); }
  catch { $("code").select(); msg("Code ist markiert, bitte von Hand kopieren."); }
};
$("imp").onclick = () => {
  try {
    const t = $("code").value.trim(); if (!t.startsWith("QB1.")) throw 0;
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.slice(4)), c => c.charCodeAt(0)))), r = {};
    for (const [k, v] of Object.entries(o.r)) if (k in pro && Number.isFinite(v) && Math.abs(v) < 10) r[k] = v;
    const name = String(o.n).slice(0, 20); if (!Object.keys(r).length || !name) throw 0;
    store.players = store.players.filter(p => !(p.remote && p.name === name));
    store.players.push({ id: "r" + Date.now().toString(36), name, r, seen: [], remote: true });
    save(); ranks(); $("code").value = ""; msg(`${name} steht jetzt in der Rangliste.`);
  } catch { msg("Das ist kein gültiger Ergebnis-Code."); }
};

// ---------- Start ----------
async function start(hot) {
  if (valid(hot)) restore(hot);
  try {
    const get = async f => { const r = await fetch(f); if (!r.ok) throw Error(f); return r.json(); };
    const [m, raw] = await Promise.all([get("model.json"), get("snaps.json")]);
    M = m; SN = raw.map(E.decode);
    for (const s of SN) pro[s.id] = { ...E.evalPro(M, s), off: s.off };
  } catch { $("say").textContent = "Daten konnten nicht geladen werden. Bitte neu laden."; return; }
  try { V3 = (await import("./view3d.js")).create($("gl"), TEAM, paint); }
  catch (e) { console.warn("Keine 3D-Ansicht, Draufsicht aktiv", e); $("gl").hidden = true; }
  selects(); new ResizeObserver(size).observe(cv); nextSnap(); ranks();
  document.fonts?.ready.then(kick);
}
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data);
