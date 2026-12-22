import * as E from "./engine.js";
import * as MT from "./match.js";
import { TEAM, GAMES, WX, venue, bundle, dress } from "./venues.js";
import * as SE from "./season.js";
import * as CO from "./coach.js";
import { createMenu } from "./menu.js";

let V3 = null;          // 3D-Ansicht, null = Draufsicht (ohne WebGL)

const $ = id => document.getElementById(id);
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const sgn = (v, d = 2) => (v < -0.5 / 10 ** d ? "−" : "+") + Math.abs(v).toFixed(d).replace(".", ",");
const pct = v => Math.round(v * 100) + " %";
const cls = v => v >= 0 ? "up" : "down";
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;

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
const SET = { spot: 0, tempo: 1, cam: 1, mask: 1, px: 2, hq: innerWidth < 700 ? 0 : 1 }, opt = () => ({ ...SET, ...store.set });
let paused = false, MENU = null, events = [];
let G = null, C = null, D = null, ci = 0, PRO = null, lastEval = null;      // laufendes Spiel, Ansage, Spielzug
const game = () => store.mode !== "duel";
const me = () => store.players.find(p => p.id === store.active && !p.remote) || store.players.find(p => !p.remote);

// Partie einrichten: Playbook, Kader, Stadion und Wetter. Duell-Serien laufen immer neutral auf dem echten Tracking.
function setGame(id, wx) {
  if (id === "season") return setSeason();
  dress();
  V = venue(id); wx = wx in WX ? wx : V.wx;
  if (game()) { M = bundle(M0, RAW, DATA[V.id], wx); LIB = M.lib; } else { V = GAMES[0]; wx = "clear"; M = M0; LIB = RAW; }
  V3?.venue(V, wx);
}
// ---------- Saison ----------
const LEAGUE = {}; let L = null, NG = null;      // Ligadaten der Saison, nächstes Spiel
let SLOT = "season";                            // "season": als Quarterback, "coach": als Headcoach
const sea = () => me()[SLOT] || null, slotOf = mode => SE.MODES[mode].coach ? "coach" : "season", coach = () => !!G?.coach;
const fetchJ = async f => { const r = await fetch(f); if (!r.ok) throw Error(f); return r.json(); };
async function seaLoad(key) {
  const c = SE.club(key), [d, l] = await Promise.all([DATA[c.base] || fetchJ(`games/${c.base}.json`), LEAGUE[c.y] || fetchJ(`season/${c.y}.json`)]);
  DATA[c.base] = d; L = LEAGUE[c.y] = l;
}
function setSeason() {
  const q = sea(), c = SE.club(q.key); L = LEAGUE[c.y]; NG = SE.upcoming(q, L); const n = NG || q.ln; if (!n) return;
  V = SE.place(q, L, n); M = SE.model(M0, RAW, DATA[c.base], L, q, n); LIB = M.lib; dress(c.t, n.opp); V3?.venue(V, V.wx);
}
async function hub() {               // Saisonzentrale
  clearTimeout(timer); $("say").textContent = "Saison wird geladen"; $("say").hidden = false;
  try { await seaLoad(sea().key); } catch { $("say").hidden = true; MENU.open("title"); return MENU.note("Saisondaten konnten nicht geladen werden."); }
  if (S) E.stopLive(S); paused = false; G = null; shot = null; store.mode = "game"; page(null); preview({ gid: "season", team: SE.club(sea().key).t });
  MENU.open("title"); MENU.open("hub"); if (sea().champ) party();
}
function party() { if (!sea()?.champ || MENU.screen !== "hub") return; const q = pos(S.qbp); events.push({ k: "td", x: q.x + 5 + Math.random() * 9, y: q.y + Math.random() * 16 - 8 }); setTimeout(party, 900); }
function kickoffSeason() {
  const q = sea(), t = SE.club(q.key).t; store.mode = "game"; paused = false; lastEval = null; setSeason();
  if (S) E.stopLive(S); S = null;
  if (q.match) G = q.match;
  else { V.first = Math.random() < .5 ? V.home : V.away; G = MT.create(t, q.len, Math.random, V); G.sea = true; if (SLOT === "coach") Object.assign(G, { coach: true, tempo: "auto" }); q.sit = NG.i ?? NG.label; store_(); }
  next();
}
function seasonEnd() {                // Ergebnis in die Saison übernehmen, genau einmal
  const q = sea(); if (!G.saved) { G.saved = true; q.ln = NG; SE.finish(q, L, NG, [G.score[V.away], G.score[V.home]], "play", G.st); q.match = null; if (G.slow) q.slow = true; closeSeason(q); save(); ranks(); }
}
function closeSeason(q) {
  if (q.stage !== "END" || q.booked) return; q.booked = true; const st = q.st;
  (me().sea ||= []).push({ key: q.key, mode: q.mode, rec: q.rec, out: q.champ ? "TITEL" : q.out, x: st.n ? +(st.x / st.n).toFixed(3) : 0, pro: st.n ? +(st.pro / st.n).toFixed(3) : 0, td: st.td, int: st.int, yds: st.yds, slow: !!q.slow });
}
const dec = (q, sit, mir) => { const s = E.decode(q, sit, mir, M.roster); s.slip = M.slip; return s; };
const proName = t => V.qb[t].replace(/^(\w)\w*/, "$1.");

// ---------- Zustand ----------
let M0, RAW, DATA = {}, V = GAMES[0], M, SN, LIB, pro = {}, S, phase = "load", T = 0, last = 0, speed = 1, shot = null, view = null, timer = 0, sackAt = 0;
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
  lastEval = null; S = s; phase = "pre"; T = -s.snap / E.HZ; shot = null; view = null; gaze(); E.startLive(s); keys.clear();
  V3?.load(s);
  $("say").hidden = true;
  const ort = s.yl === 50 ? "50" : s.yl < 50 ? `${s.deff} ${s.yl}` : `${s.off} ${100 - s.yl}`;
  $("sit").hidden = false; $("sit").innerHTML = `<b>${s.down}. &amp; ${s.ytg >= s.yl ? "Goal" : s.ytg} an der ${ort}</b>${s.off} ${s.so} : ${s.sd} ${s.deff}, ${s.q}. Viertel ${esc(s.clock)}`;
  V3?.board({ teams: [{ id: "KC", pts: s.off === "KC" ? s.so : s.sd }, { id: "NE", pts: s.off === "NE" ? s.so : s.sd }], clock: s.clock, q: `${s.q}. VIERTEL`, down: `${s.down}. & ${s.ytg}` });
  bar(); panel(); kick();
}
function bar() {
  const b = $("bar");
  $("call").hidden = !["huddle", "sim", "end"].includes(phase);
  if (coach() && ["pre", "live", "air", "carry", "run"].includes(phase)) b.innerHTML = `<button id="cut">Überspringen</button>`;
  else if (phase === "pre") b.innerHTML = `<button class="go" id="snapB">Snap</button>`;
  else if (phase === "live" && S.keep) b.innerHTML = `<p class="hint">Keeper: lauf mit dem Joystick oder WASD</p>`;
  else if (phase === "live") b.innerHTML = S.recv.map((r, i) => `<button data-r="${i}" aria-label="Wurf auf ${esc(r.name)}">${i + 1}<span> ${esc(r.name)}</span></button>`).join("") + `<button data-r="w" aria-label="Wegwerfen">X<span> Wegwerfen</span></button>`;
  else if (phase === "done") b.innerHTML = `<button id="orig">Original ansehen</button><button class="go" id="nextB">Nächster Snap</button>`;
  else if (phase === "run") b.innerHTML = `<button id="skip">Überspringen</button>`;
  else if (phase === "orig") b.innerHTML = `<button id="back">Zurück zur Auswertung</button>`;
  else b.innerHTML = "";
  document.body.dataset.phase = $("stage").dataset.phase = phase; $("stage").dataset.m = game() ? "game" : "duel"; $("stage").toggleAttribute("data-coach", coach()); $("spot").hidden = !coach() || !V3 || phase === "title"; $("spot").textContent = opt().spot ? "Zur Seitenlinie" : "In die Booth";
}
function snap() {
  if (phase !== "pre") return;
  speed = coach() ? 1 : opt().tempo;
  if (game() && speed < 1) G.slow = true;
  phase = S.run || S.raw ? "run" : "live"; T = Math.max(T, -0.4); last = 0; gaze(); look.drag = null; bar(); panel(); kick();
}
function release(k) {
  if (coach() || phase !== "live" || T < E.MIN_T || S.live.run || S.keep) return;
  if (k === "w") finish({ kind: "away", t: T, x: E.evalAway(M, S), epa: E.evalAway(M, S), say: "Weggeworfen", r: { kind: "inc", y: 0, dur: T + 1 } });
  else {
    const r = S.recv[k]; if (!r) return;
    const v = E.evalThrow(M, S, r, T); thrown(v, game() ? MT.passResult(M, S, v) : E.roll(M, S, v));
  }
}
function thrown(v, o) {
  if (game()) Object.assign(o, { r: { ...o }, epa: o.kind === "catch" ? E.epAfter(M, S, o.y) - E.epBefore(M, S) : o.kind === "int" ? v.eInt : v.eInc, kind: o.kind === "catch" && o.y >= S.yl ? "td" : o.kind });
  const cat = grab(v, o), how = { jump: "Hochgeholt", one: "Einhändig", dive: "Im Hechtsprung", toe: "Toe-Tap" }[cat.k], yd = `${o.y} ${Math.abs(o.y) === 1 ? "Yard" : "Yards"}`;
  const say = { td: how ? `Touchdown, ${how.toLowerCase().replace("toe-tap", "Toe-Tap").replace("hechtsprung", "Hechtsprung")}!` : "Touchdown", catch: `${how || "Gefangen"}, ${yd}`.replace("-", "−"), int: "Interception", inc: { swat: "Weggeschlagen", drop: "Fallen gelassen" }[cat.k] || "Unvollständig" }[o.kind].replace("Toe−Tap", "Toe-Tap");
  shot = { cat, kind: "throw", t: T, x: v.x, v, epa: o.epa, say, res: o.kind, y: o.y, r: o.r, opts: coach() ? [] : E.options(M, S, T) };   // Optionen im Moment des Wurfs festhalten
  phase = "air"; bar();
}
// Art des Fangs aus der Lage am Fangpunkt: Verteidiger, Seitenlinie, Laufrichtung. Nur Anzeige, das Ergebnis steht fest.
function grab(v, o) {
  const t = v.t + v.tf, a = E.at(S, v.r, t - .2), c = v.to, mx = c.x - a.x, my = c.y - a.y, L = Math.hypot(mx, my) || 1, bx = c.x - v.from.x, by = c.y - v.from.y, away = (mx * bx + my * by) / L / (Math.hypot(bx, by) || 1);
  const near = S.def.map(d => [Math.hypot(E.at(S, d, t).x - c.x, E.at(S, d, t).y - c.y), d]).sort((p, q) => p[0] - q[0])[0], same = Math.abs(o.y - v.ay) <= 1, r = Math.random();
  if (o.kind === "int") return { k: "pick", h: 2.55, def: near[1] };
  if (o.kind === "inc") return near[0] < 2.4 && v.con > .3 ? { k: "swat", h: 2.6, def: near[1] } : v.pc > .7 && !v.out ? { k: "drop", h: 1.35 } : { k: "miss", h: .75 };
  if (Math.min(c.y, E.WIDTH - c.y) < 2.4 && same) return { k: "toe", h: 1.2 };
  if (same && o.y < S.yl && v.pc < .66 && L > .5 && r < .6) return { k: "dive", h: .45 };
  if (v.con > .45) return { k: r < .8 ? "jump" : "one", h: r < .8 ? 2.75 : 2.4 };
  if (v.pc < .55 && r < .45) return { k: "one", h: 2.4 };
  return away > .7 && v.ay > 12 && L > .8 ? { k: "over", h: 1.75 } : { k: "chest", h: 1.4 };
}
function landed() {              // Ball ist da: Fang mit Lauf danach, sonst Ende
  const v = shot.v;
  if (shot.res === "catch" || shot.res === "td") { E.startCarry(S, T, v.r, v.to, shot.res === "td" ? S.yl + 2 : shot.y); phase = "carry"; }
  else { if (shot.res === "int") E.startReturn(S, T, shot.cat.def, v.to, v.r); finish(shot); }
}
function sacked(how) {
  if (how !== true) {
    const y = how === "td" ? S.yl : Math.min(S.yl, Math.floor(S.live.x - S.los)), x = E.epAfter(M, S, y) - E.epBefore(M, S);
    return finish({ kind: "scramble", t: T, x, epa: x, say: how === "td" ? "Touchdown, selbst gelaufen!" : `Lauf, ${y} ${y === 1 ? "Yard" : "Yards"}`, r: { kind: "scramble", y, who: S.qbp.name, dur: T, oob: how === "oob" } });
  }
  const k = E.evalSack(M, S, T);
  if (S.keep) return finish({ kind: "scramble", t: T, x: k.x, epa: k.x, say: `Lauf gestoppt, ${k.y} Yards`.replace("-", "−"), r: { kind: "scramble", y: k.y, who: S.qbp.name, dur: T } });
  finish({ kind: "sack", t: T, x: k.x, epa: k.x, say: `Sack, ${k.y} Yards`.replace("-", "−"), r: { kind: "sack", y: k.y, dur: T } });
}
function finish(o) {
  shot = o; phase = "over"; sackAt = performance.now(); bar(); endPose(o);
  if (game()) return booked();
  shot.opts ||= E.options(M, S, Math.max(E.MIN_T, o.kind === "sack" ? o.t - 0.3 : o.t));
  const p = me(), first = !(S.id in p.r) && !p.seen.includes(S.id);
  shot.counts = first && speed === 1;
  if (shot.counts) p.r[S.id] = Math.round(o.x * 1000) / 1000;
  else if (first) p.seen.push(S.id);
  save();
  $("say").textContent = o.say; $("say").hidden = false;
  later(() => { $("say").hidden = true; phase = "done"; S.carry = S.ret = null; for (const q of S.players) q.abs = null; bar(); panel(); ranks(); kick(); }, shot.v ? 1700 : 1100);
}

// Wer liegt, wer tackelt, wer feiert nach dem Spielzug
function endPose(o) {
  const td = /Touchdown/.test(o.say || ""), who = o.kind === "run" ? CO.who(S) : o.v && (o.res === "catch" || o.res === "td") ? o.v.r : o.kind === "scramble" ? S.qbp : null;
  const c = who && pos(who); o.fin = { who, td, hit: [] };
  if (td && c) { o.fin.party = Math.random() < .5 ? "spike" : "dance"; events.push({ k: "td", ...c }); }
  else if (c) { const down = !["dive", "toe"].includes(o.cat?.k); if (!o.r?.oob && !(o.cat?.k === "toe")) o.fin.hit = S.def.map(d => [Math.hypot(pos(d).x - c.x, pos(d).y - c.y), d]).filter(q => q[0] < 2.6).sort((p, q) => p[0] - q[0]).slice(0, 2).map(q => q[1]); o.fin.down = down && !o.r?.oob; if (o.fin.down) events.push({ k: "turf", ...c }); if ((o.r?.y ?? o.y ?? 0) >= 15) events.push({ k: "big", ...c }); }
  else if (o.kind === "sack") o.fin.hit = S.def.filter(d => d.rush).map(d => [Math.hypot(pos(d).x - pos(S.qbp).x, pos(d).y - pos(S.qbp).y), d]).sort((p, q) => p[0] - q[0]).slice(0, 2).map(q => q[1]);
}
// Aktionen je Figur für die 3D-Ansicht
function actions() {
  const A = new Map(), v = shot?.v, t = v ? T - v.t - v.tf : 0, over = phase === "over" ? (performance.now() - sackAt) / 1000 : -1, fin = over >= 0 ? shot.fin : null;
  if (v && t > -.8) {
    const c = shot.cat;
    if (shot.res === "int") { const run = t > .42; A.set(c.def.i, S.ret && !S.ret.on ? { k: "down", t: (performance.now() - (S.ret.end ||= performance.now())) / 1000 } : run ? { k: "tuck", t } : { k: "pick", t }); A.set(v.r.i, { k: "reach", t }); }
    else if (shot.res === "inc") { A.set(v.r.i, { k: c.k === "swat" ? "reach" : c.k, t }); if (c.def) A.set(c.def.i, { k: "swat", t }); }
    else A.set(v.r.i, t > .5 && !["dive", "toe"].includes(c.k) ? { k: "tuck", t } : { k: c.k, t });
  }
  if (coach() && S.qbp && !S.keep) { if (phase === "live" && T > .3) A.set(0, { k: "ready", t: T }); else if (v && T - v.t < .6) A.set(0, { k: "throw", t: T - v.t }); }
  if ((S.run || S.raw) && phase === "run" && T > .6) A.set(CO.who(S).i, { k: "tuck", t: T });
  if (fin) {
    if (fin.td && !["dive", "toe"].includes(shot.cat?.k) || fin.td && t > 1.1) { if (fin.who.role !== "Q" || coach()) A.set(fin.who.i, { k: fin.party, t: over }); }
    else if (fin.down && (fin.who.role !== "Q" || coach())) A.set(fin.who.i, { k: "down", t: over });
    if (fin.td) for (const p of S.players) if (p.role !== "D" && p !== fin.who && p.role !== "Q") A.set(p.i, { k: "cheer", t: over + p.num * .13 });
    if (coach() && shot.kind === "sack") A.set(0, { k: "down", t: over });
    const at = fin.who ? pos(fin.who) : pos(S.qbp); for (const d of fin.hit) A.set(d.i, { k: fin.who ? "hit" : "wrap", t: over, at });
  }
  return A;
}

// ---------- Ganzes Spiel ----------
function enter() {                 // Spiel oder Duell-Serie betreten
  clearTimeout(timer); if (S) E.stopLive(S); S = null; shot = null; paused = false; ranks();
  if (!game()) { G = null; setGame(); return nextSnap(); }
  G = me().match || null; if (!G || G.done) return title();
  G.home ||= "NE"; G.away ||= "KC"; setGame(G.gid, G.wx); next();
}
function title(s = "title") {       // Hauptmenü mit Kamerafahrt durchs Stadion
  clearTimeout(timer); if (S) E.stopLive(S); paused = false; G = null; shot = null; page(null); store.mode = "game";
  preview({ gid: store.gid, wx: store.wx }); MENU.open("title"); if (s !== "title") MENU.open(s);
}
function preview({ gid, wx, team }) {
  setGame(gid, wx); scene(dec(LIB.find(q => !q.run && !q.keep && q.off === (team || V.home)))); phase = "title"; T = -1; $("say").hidden = true;
  const r = gid === "season" && !NG && sea().hist.at(-1), mine = r && SE.club(sea().key).t;
  V3?.board({ teams: [V.away, V.home].map(id => ({ id, pts: r ? id === mine ? r.me : r.op : 0 })), clock: r ? "0:00" : "15:00", q: r ? "ENDE" : "GAME", down: r ? "" : "DAY" }); bar(); sitGame(); kick();
}
function page(p) { document.body.dataset.page = p || ""; if (p) { ranks(); scrollTo(0, 0); } else kick(); }
function pause(on) {
  if (on && (paused || MENU.screen || phase === "load" || phase === "title")) return;
  paused = on; last = 0; keys.clear(); if (on) MENU.open("pause"); else { MENU.close(); if (wait) { const f = wait; wait = null; f(); } kick(); }
}
let wait = null;                    // Übergang, der während der Pause fällig wurde
const later = (f, ms) => { timer = setTimeout(() => { if (paused) wait = f; else f(); }, ms); };
function applySet() { const o = opt(); V3?.set({ px: o.px, hq: !!o.hq }); $("mask").style.opacity = o.mask; }
function scene(s) {                // Spielzug aufs Feld stellen, ohne ihn zu starten
  if (S) E.stopLive(S);
  S = s; shot = null; view = null; events = []; s.ret = null; T = -s.snap / E.HZ; keys.clear(); gaze(); PRO = s.run || s.keep ? null : E.evalPro(M, s); s.canRun = true;
  E.startLive(s); V3?.load(s);
}
function card(html) { $("call").innerHTML = html; }
function to(p) { phase = p; $("say").hidden = true; bar(); sitGame(); gamePanel(); kick(); }
function next() {
  clearTimeout(timer); if (coach() && CO.expiring(G)) { store_(); return lastCall(); }
  MT.advance(G); store_();
  if (G.done) return theEnd();
  if (coach()) return G.ko ? kickoffCall() : G.off === G.me ? offCall() : defCall();
  if (G.off !== G.me) return defense();
  C = MT.call(G, M, LIB); ci = 0;
  if (C.type === "play") return choose(0);
  if (!S) scene(dec(LIB.find(q => q.off === G.me && !q.run), MT.situation(G)));
  card(`<div class="pc">${coachHead()}<p class="say">„${esc(MT.speech(G, M, C, null))}“</p><div class="btns"><button class="go" data-a="kick">${{ fg: "Field Goal", punt: "Punt", kneel: "Abknien" }[C.type]}</button></div></div>`);
  to("huddle");
}
const store_ = () => { if (G.sea) sea().match = G; else me().match = G; save(); };
const coachHead = () => `<div class="hd"><b>Coach ${MT.NAME[G.me]}</b><span>${G.conv ? "Two-Point Conversion" : `${G.down}. &amp; ${G.ytg >= G.yl ? "Goal" : G.ytg}, ${MT.spotName(G, G.off, G.yl)}`}</span></div>`;
function choose(i) {
  ci = i; const c = C.list[i], q = LIB.find(p => p.id === c.id);
  scene(dec(q, MT.situation(G), c.mirror)); D = MT.describe(S);
  card(`<div class="pc">${coachHead()}<p class="say">„${esc(MT.speech(G, M, C, D))}“</p>
    <div class="play"><canvas id="dia" width="132" height="84"></canvas><div><h3>${esc(D.name)}</h3><p>${esc(D.form)}${S.run ? ", Handoff" : S.keep ? ", kein Pass" : ""}</p>
    <ul>${D.routes.map((q, k) => `<li class="${q.r.i === S.target ? "hot" : ""}">${k + 1} ${esc(q.r.name)} <span>${q.name}</span> ${mini(q.r)}</li>`).join("")}${D.run ? `<li>${esc(D.who)} ${mini(S.keep ? S.qbp : S.players[S.target])}</li>` : ""}</ul></div></div>
    <div class="btns"><button class="go" data-a="break">Break!</button>${i + 1 < C.list.length ? `<button data-a="aud">Audible</button>` : ""}</div></div>`);
  to("huddle"); diagram();
}
const ATT = { arm: "ARM", acc: "ACC", spd: "SPD", hnd: "HND", rte: "RTE", run: "RUN", blk: "BLK", rsh: "RSH", tkl: "TKL", cov: "COV" };
const mini = (p, n = 2) => { const a = p.a; if (!a) return ""; const k = p.role === "Q" ? (S.keep ? ["spd"] : ["acc"]) : S.run && a.run ? ["run", "spd"] : p.role === "D" ? (p.rush && a.rsh ? ["rsh", "spd"] : a.cov ? ["cov", "spd"] : ["rsh", "tkl"]) : a.blk ? ["blk"] : ["spd", "hnd"]; return `<em>${k.slice(0, n).filter(q => q in a).map(q => `${ATT[q]} ${a[q]}`).join(" ")}</em>`; };
const DIG = { 1: "010110010010111", 2: "110001010100111", 3: "110001010001110", 4: "101101111001001", 5: "111100110001110", 6: "011100111101111" };
function diagram() {
  const c = $("dia").getContext("2d"), y0 = S.ball[0].y, px = p => 66 - (p.y - y0) * 2.3, py = p => 64 - (p.x - S.los) * 2.3, dot = (x, y, w, f) => { c.fillStyle = f; c.fillRect(Math.round(x - w / 2), Math.round(y - w / 2), w, w); };
  c.fillStyle = "#1f6b35"; c.fillRect(0, 0, 132, 84); c.fillStyle = "#2a7c40"; for (let y = -2; y < 84; y += 23) c.fillRect(0, y, 132, 11);
  c.fillStyle = "#6ea2ff"; c.fillRect(0, 64, 132, 1); if (S.ytg < S.yl) { c.fillStyle = "#ffd21f"; c.fillRect(0, Math.round(64 - S.ytg * 2.3), 132, 1); }
  const keep = S.keep ? [[{ path: S.ball.map(b => b), i: -1 }, -1]] : [];
  const list = keep.length ? keep : S.recv.map((r, i) => [r, i]).sort((a, b) => (a[0].i === S.target) - (b[0].i === S.target));
  for (const p of S.players) if (p.role === "L" || p.role === "Q") dot(px(p.path[S.snap]), py(p.path[S.snap]), 4, "#dfe8e1");
  for (const [r, i] of list) {
    const hot = S.keep || r.i === S.target, f = hot ? "#ffd21f" : "#ffffff", e = Math.min(r.path.length - 1, S.run || S.keep ? (hot ? S.ball.length - 10 : S.snap) : Math.max(S.arr, S.snap + 22));
    let l = r.path[S.snap];
    for (let k = S.snap; k <= e; k++) { const q = r.path[k], n = Math.ceil(Math.hypot(q.x - l.x, q.y - l.y) * 2.3) || 1; for (let j = 1; j <= n; j++) dot(px(l) + (px(q) - px(l)) * j / n, py(l) + (py(q) - py(l)) * j / n, hot ? 2 : 1, f); l = q; }
    if (e > S.snap) dot(px(l), py(l), hot ? 5 : 3, f);
    if (S.keep) continue;
    const a = r.path[S.snap], x = Math.round(px(a)) - 3, y = Math.round(py(a)) + 3; c.fillStyle = "#0a0d12"; c.fillRect(x, y, 7, 9); c.fillStyle = f;
    [...(DIG[i + 1] || "")].forEach((b, k) => { if (+b) c.fillRect(x + 2 + k % 3, y + 2 + Math.floor(k / 3), 1, 1); });
  }
}
// ---------- Coach-Modus ----------
let SH = null, tab = "run", sel = null, job = null;      // Playsheet, offene Kategorie, gewählter Spielzug, laufende Ansage
const at_ = q => dec(LIB.find(p => p.id === q.id), MT.situation(G), q.mirror);
const sideline = () => { if (!S || S.off !== G.off) scene(dec(LIB.find(q => q.off === G.off && !q.run), MT.situation(G))); };
const lage = () => G.conv ? "Two-Point Conversion" : `${G.down}. &amp; ${G.ytg >= G.yl ? "Goal" : G.ytg}, ${MT.spotName(G, G.off, G.yl)}`;
const last_ = () => { const l = G.log.at(-1); return l ? `<p class="last">${esc(l.txt)}</p>` : ""; };
const toB = () => G.ran > 1 && G.to[G.me] > 0 && !G.conv ? `<button data-a="time">Timeout<small>noch ${G.to[G.me]}, spart ${Math.round(G.ran - 1)} s</small></button>` : "";
function offCall() {
  sideline(); SH = CO.sheet(G, M, LIB); tab = SH.star.cat; sel = SH.cats[tab].find(q => q.id === SH.star.id) || SH.cats[tab][0];
  if (!SH.cats[tab].some(q => q.id === SH.star.id)) SH.star = sel; pickPlay(sel);
}
function pickPlay(q) {
  sel = q; scene(at_(q)); D = MT.describe(S); const x = CO.expects(G, M), K = CO.kicks(G, M), star = SH.star, sug = SH.kick ? { fg: "Field Goal", punt: "Punt", kneel: "Abknien", pat: "Extrapunkt" }[SH.kick] : null;
  const name = p => { const s = at_(p); return MT.describe(s); };
  card(`<div class="pc co"><div class="hd"><b>${lage()}</b><span>Defense rechnet zu ${pct(x.e)} mit Pass</span></div>${last_()}
    <div class="tabs four">${Object.entries(CO.CATS).map(([k, n]) => `<button data-cat="${k}" aria-pressed="${k === tab}" ${SH.cats[k].length ? "" : "disabled"}>${n}${!sug && star.cat === k ? " ★" : ""}</button>`).join("")}</div>
    <div class="sheet">${SH.cats[tab].map(p => { const d = name(p), raw = LIB.find(s => s.id === p.id); return `<button data-play="${p.id}" aria-pressed="${p.id === q.id}">${!sug && p.id === star.id ? "★ " : ""}${esc(d.name)}<small>${raw.run || raw.keep ? esc(d.form) : `Wurf ${String(raw.ay).replace("-", "−")} yd`}${p.used ? `, ${p.used}× gespielt` : ""}</small></button>`; }).join("")}</div>
    <div class="play"><canvas id="dia" width="132" height="84"></canvas><div><p>${esc(D.form)}${S.run ? ", Handoff" : S.keep ? ", der QB läuft" : ""}</p><ul>${D.routes.filter(q => q.r.i === S.target || q.name !== "Block").slice(0, 5).map(q => `<li class="${q.r.i === S.target ? "hot" : ""}">${S.recv.indexOf(q.r) + 1} ${esc(q.r.name)} <span>${q.name}</span> ${mini(q.r)}</li>`).join("")}${D.run ? `<li class="hot">${esc(D.who)} ${mini(CO.who(S))}</li>` : ""}</ul></div></div>
    <p class="oc">${sug ? `★ Coordinator: ${sug}` : "★ Vorschlag des Coordinators"}${x.t > .14 ? ". Du wirfst zu oft, sie stellen sich darauf ein" : x.t < -.14 ? ". Du läufst zu oft, die Box ist voll" : ""}</p>
    <div class="btns"><button class="go" data-a="play">Ansagen</button>${K.map(([k, n]) => `<button data-kick="${k}">${SH.kick === k ? "★ " : ""}${n}</button>`).join("")}${toB()}<button data-a="tempo">Tempo<small>${CO.TEMPO[G.tempo]}</small></button><button data-a="fwd2">Drive abgeben<small>Coordinator callt</small></button></div></div>`);
  to("huddle"); diagram();
}
function defCall() {
  sideline(); const p = MT.passProb(G, M), kick = MT.kickCall(G, M);
  card(`<div class="pc co"><div class="hd"><b>${lage()}</b><span>${MT.NAME[G.opp]} werfen hier zu ${pct(p)}</span></div>${last_()}
    ${kick ? `<p class="say">${{ fg: `${MT.NAME[G.opp]} schicken das Field Goal Team, ${G.yl + 18} Yards.`, punt: `${MT.NAME[G.opp]} punten.`, kneel: `${MT.NAME[G.opp]} knien ab.` }[kick]}</p>` : `<div class="sheet duo">${Object.entries(CO.DEF).map(([k, d]) => `<button data-def="${k}">${d.name}<small>${d.text}</small></button>`).join("")}</div>`}
    <div class="btns">${kick ? `<button class="go" data-a="foe">Weiter</button>` : ""}${toB()}<button data-a="fwd2">Drive abgeben<small>Coordinator callt</small></button></div></div>`);
  to("huddle"); defCall.kick = kick;
}
function kickoffCall() {
  sideline(); const d = G.score[G.opp] - G.score[G.me];
  card(`<div class="pc co"><div class="hd"><b>Kickoff</b><span>${d} ${d === 1 ? "Punkt" : "Punkte"} hinten, ${MT.mmss(G.clock)} zu spielen</span></div>${last_()}<p class="say">Tief kicken und die Defense stoppen lassen, oder alles auf den Onside Kick?</p>
    <div class="btns"><button class="go" data-ko="0">Tief kicken</button><button data-ko="1">Onside Kick<small>klappt in 10 %</small></button></div></div>`); to("huddle");
}
function lastCall() {
  sideline(); card(`<div class="pc co"><div class="hd"><b>Die Uhr läuft aus</b><span>noch ${G.to[G.me]} Timeouts</span></div>${last_()}<div class="btns"><button class="go" data-a="time">Timeout nehmen<small>${MT.mmss(G.clock + G.ran - 1)} bleiben</small></button><button data-a="late">Auslaufen lassen</button></div></div>`); to("huddle");
}
// Ansage läuft: aufstellen, automatisch snappen, Ergebnis abspielen
function run_(fx, def) {
  job = { fx, def, val: S.off === G.me && !G.conv ? CO.value(G, M, S) : null, plan: CO.plan(M, S, fx) };
  job.sug = job.val == null || SH.kick ? null : SH.star.id === S.id ? job.val : CO.value(G, M, at_(SH.star));
  S.sack = job.plan.kind === "sack"; S.raw = !!S.keep; S.dy = job.plan.kind === "run" ? job.plan.y - S.yds : 0;
  T = -S.snap / E.HZ; last = 0; lastEval = null; to("pre"); later(snap, Math.min(1500, S.snap / E.HZ * 1000 - 400) + 350);
}
function coachStep(dt) {           // der QB führt aus: Wurf im Moment des echten Wurfs
  const k = job.plan.kind; if (k !== "sack" && T >= S.relT) return coachThrow();
  const out = E.step(S, k === "sack" ? T : Math.min(T, S.relT), dt, 0, 0); if (k === "sack" && (out || T > S.relT)) sacked(true);
}
function coachThrow() {
  T = Math.max(T, S.relT);
  if (job.plan.kind === "away") { const x = E.evalAway(M, S); return finish({ kind: "away", t: T, x, epa: x, say: "Weggeworfen", r: { kind: "inc", y: 0, dur: T + 1 } }); }
  const v = CO.throwEval(M, S, job.fx); thrown(v, MT.passResult(M, S, v));
}
function cut() {                   // Spielzug überspringen
  if (!coach() || paused) return; clearTimeout(timer);
  if (phase === "pre") snap();
  if (phase === "run") { T = (S.ball.length - 9 - S.snap) / E.HZ; return ranBall(); }
  if (phase === "live") { T = S.relT; if (job.plan.kind === "sack") return sacked(true); coachThrow(); }
  if (phase === "air" || phase === "carry") { T = Math.max(T, shot.t + shot.v.tf); finish(shot); }
}
function coachBooked() {
  const r = shot.r, st = G.st, mine = S.off === G.me, conv = G.conv, before = G.log.at(-1);
  if (r.kind === "sack") r.y = Math.min(-1, r.y);
  if (mine && !conv) {
    if (job.sug != null) { st.n++; st.x += job.val; st.pro += job.sug; }
    if (r.kind === "catch") { st.cmp++; st.att++; st.yds += Math.min(r.y, G.yl); if (r.y >= G.yl) st.td++; } else if (r.kind === "inc" || r.kind === "int") { st.att++; if (r.kind === "int") st.int++; } else if (r.kind === "sack") st.sk++; else { st.ru++; st.ry += r.y; }
  }
  const epa = CO.epaOf(M, S, r); lastEval = conv ? null : { say: shot.say, epa, mine, val: job.val, sug: job.sug, def: job.def };
  CO.book(G, M, S, r, job.def); if (mine) CO.note(G, S, M); MT.use(G, S.id); MT.play(G, r); store_(); wrapUp(before, shot.say, shot.res === "int" || /Touchdown/.test(shot.say) ? 2600 : 1500);
}
function wrapUp(before, say, ms) {
  const fresh = G.log.slice(G.log.indexOf(before) + 1).find(l => l.big), extra = fresh && /Fumble|Downs|Safety|Two-Point|Pick/.test(fresh.txt) ? fresh.txt : "";
  $("say").textContent = extra || say; $("say").hidden = false; gamePanel(); sitGame(); later(next, extra ? 2600 : ms);
}
function special(f) { const k = G.log.at(-1); f(); store_(); lastEval = null; const l = G.log[G.log.indexOf(k) + 1]; shot = { kind: "kick" }; to("over"); $("say").textContent = l ? l.txt : ""; $("say").hidden = !l; later(next, 1600); }
function handOff() {               // Coordinator callt bis zum Ballwechsel, als Ticker
  const t = G.off, n = G.drives; let seen = G.log.at(-1);
  card(`<div class="pc"><div class="hd"><b>${MT.NAME[t]} im Angriff</b><span>Der Coordinator callt</span></div><ol id="tick"></ol><div class="btns"><button class="go" data-a="fwd">Vorspulen</button></div></div>`); to("sim");
  const over = () => G.done || G.drives !== n || G.off !== t || G.ko, one = () => { CO.auto(G, M, LIB); const l = G.log.slice(G.log.indexOf(seen) + 1); seen = G.log.at(-1); $("tick").insertAdjacentHTML("beforeend", l.map(li).join("")); $("tick").scrollTop = 1e6; sitGame(); if (over()) { store_(); gamePanel(); const b = $("call").querySelector(".go"); b.dataset.a = "on"; b.textContent = G.done ? "Zum Endstand" : "Weiter"; } };
  const loop = () => { one(); if (!over()) later(loop, 700); };
  defense.fwd = () => { clearTimeout(timer); while (!over()) one(); }; later(loop, 500);
}
function coachClick(b) {
  const d = b.dataset, a = d.a;
  if (d.cat) { tab = d.cat; pickPlay(SH.cats[tab].find(q => q.id === SH.star.id) || SH.cats[tab][0]); $("call").querySelector(`[data-cat=${tab}]`).focus({ preventScroll: true }); }
  else if (d.play) { pickPlay(SH.cats[tab].find(q => String(q.id) === d.play)); $("call").querySelector("[data-play][aria-pressed=true]").focus({ preventScroll: true }); }
  else if (d.kick) special(() => MT.kick(G, M, d.kick));
  else if (d.ko) special(() => MT.kickAway(G, d.ko === "1"));
  else if (d.def) { const c = CO.foe(G, M, LIB); if (c.kick) return special(() => MT.kick(G, M, c.kick)); scene(at_(c)); D = MT.describe(S); run_(CO.theirs(d.def, S), d.def); }
  else if (a === "play") { scene(at_(sel)); run_(CO.mine(G, M, S)); }
  else if (a === "foe") special(() => MT.kick(G, M, defCall.kick));
  else if (a === "time") { MT.timeout(G); store_(); next(); }
  else if (a === "late") { G.ran = 0; next(); }
  else if (a === "tempo") { const k = Object.keys(CO.TEMPO); G.tempo = k[(k.indexOf(G.tempo) + 1) % 3]; store_(); pickPlay(sel); $("call").querySelector("[data-a=tempo]").focus({ preventScroll: true }); }
  else if (a === "fwd2") handOff();
  else return false;
  return true;
}
function spot() { if (!coach() || !V3) return; store.set = { ...store.set, spot: opt().spot ? 0 : 1 }; save(); bar(); }
$("spot").onclick = spot;

// Gegnerischer Drive: läuft als Ticker durch
function defense() {
  let seen = G.log.at(-1);
  if (!S) scene(dec(LIB.find(q => q.off === G.me && !q.run)));
  card(`<div class="pc"><div class="hd"><b>${MT.NAME[G.opp]} im Angriff</b><span>Du bist an der Seitenlinie</span></div><ol id="tick"></ol><div class="btns"><button class="go" data-a="fwd">Vorspulen</button></div></div>`);
  to("sim");
  const put = () => { const i = G.log.indexOf(seen), l = G.log.slice(i + 1); seen = G.log.at(-1); $("tick").insertAdjacentHTML("beforeend", l.map(li).join("")); $("tick").scrollTop = 1e6; sitGame(); };
  const over = () => G.done || G.off === G.me;
  $("tick").innerHTML = li(seen);
  const one = () => { MT.auto(G, M, LIB); put(); if (over()) { store_(); gamePanel(); const b = $("call").querySelector(".go"); b.dataset.a = "on"; b.textContent = G.done ? "Zum Endstand" : "Aufs Feld"; } };
  const loop = () => { one(); if (!over()) later(loop, 900); };
  defense.fwd = () => { clearTimeout(timer); while (!over()) one(); };
  later(loop, 900);
}
const li = l => `<li class="${l.big ? "big" : ""}"><span>${l.q > 4 ? "OT" : "Q" + l.q} ${MT.mmss(l.c)}</span> ${esc(l.txt)}</li>`;
function ranBall() {
  if (phase !== "run") return;
  const y = Math.min(S.yl, S.yds + (S.dy || 0)), who = CO.who(S).name;
  finish({ kind: "run", t: T, say: y >= S.yl ? `Touchdown ${who}!` : `${who}, ${String(y).replace("-", "−")} ${Math.abs(y) === 1 ? "Yard" : "Yards"}`, r: { kind: "run", y, who, dur: Math.max(4, (S.ball.length - 10 - S.snap) / E.HZ), oob: S.oob } });
}
// Spielzug verbuchen: Statistik, Vergleich mit dem Profi, Uhr und Down
function booked() {
  if (coach()) return coachBooked();
  const r = shot.r, st = G.st, conv = G.conv, before = G.log.at(-1);
  if (shot.kind !== "run") {
    shot.opts ||= shot.kind === "scramble" ? [] : E.options(M, S, Math.max(E.MIN_T, shot.kind === "sack" ? shot.t - .3 : shot.t));
    lastEval = { x: shot.x, pro: PRO?.x, opts: shot.opts.map(o => ({ n: o.r.name, x: o.x, pc: o.pc, me: shot.v?.r === o.r })), say: shot.say, kind: shot.kind };
    if (!conv && shot.kind !== "scramble") { st.n++; st.x += shot.x; st.pro += PRO.x; }
    if (!conv) {
      if (shot.kind === "throw" || shot.kind === "away") st.att++;
      if (r.kind === "catch") { st.cmp++; st.yds += Math.min(r.y, G.yl); if (r.y >= G.yl) st.td++; }
      if (r.kind === "int") st.int++; if (r.kind === "sack") st.sk++; if (r.kind === "scramble") { st.ru++; st.ry += r.y; }
    }
  } else lastEval = null;
  MT.use(G, S.id); MT.play(G, r); store_();
  const fresh = G.log.slice(G.log.indexOf(before) + 1).find(l => l.big), extra = fresh && /Fumble|Downs|Safety|Two-Point|Pick/.test(fresh.txt) ? fresh.txt : "";
  $("say").textContent = extra || shot.say; $("say").hidden = false; gamePanel();
  later(next, extra || /Touchdown/.test(shot.say) ? 3400 : shot.res === "int" ? 2900 : 2000);
}
function theEnd() {
  if (G.sea) return theSeasonEnd();
  const p = me(), st = G.st, win = G.score[G.me] - G.score[G.opp], R = M.real[G.me], x = st.n ? st.x / st.n : 0, pr = st.n ? st.pro / st.n : 0;
  if (!G.saved) {
    G.saved = true;
    if (!G.slow && G.qlen >= 300 && st.n) (p.g ||= []).push({ gid: V.id, wx: G.wx || "clear", team: G.me, pf: G.score[G.me], pa: G.score[G.opp], n: st.n, x: +x.toFixed(3), pro: +pr.toFixed(3), cmp: st.cmp, att: st.att, yds: st.yds, td: st.td, int: st.int });
    store_(); ranks();
  }
  if (!S) scene(dec(LIB.find(q => q.off === G.me && !q.run)));
  const row = (n, a, b) => `<tr><th>${n}</th><td>${a}</td><td>${b}</td></tr>`;
  card(`<div class="pc"><h2>${win > 0 ? "Sieg" : win < 0 ? "Niederlage" : "Unentschieden"}, ${G.score[G.me]}:${G.score[G.opp]}</h2>
    <table><thead><tr><th></th><td>${esc(p.name)}</td><td>${esc(proName(G.me))}, echt</td></tr></thead>${row("Pässe", `${st.cmp}/${st.att}`, `${R.cmp}/${R.att}`)}${row("Yards", st.yds, R.yds)}${row("TD / INT", `${st.td} / ${st.int}`, `${R.td} / ${R.int}`)}${row("Sacks", st.sk, R.sk)}${row("Endstand", `${G.score[G.me]}:${G.score[G.opp]}`, `${M.real.score[G.me]}:${M.real.score[G.opp]}`)}</table>
    <p>${sgn(x)} EPA pro Attempt, ${sgn(x - pr)} zum Profi auf denselben Spielzügen.${G.slow ? " Mit Zeitlupe gespielt, daher ohne Eintrag in die Rangliste." : ""}</p>
    <div class="btns"><button class="go" data-a="new">Neues Spiel</button><button data-a="home">Hauptmenü</button></div></div>`);
  to("end");
}
function theSeasonEnd() {
  const st = G.st, win = G.score[G.me] - G.score[G.opp], x = st.n ? st.x / st.n : 0, pr = st.n ? st.pro / st.n : 0; seasonEnd(); const q = sea(), n = q.ln;
  if (!S) scene(dec(LIB.find(q => q.off === G.me && !q.run)));
  const did = q.did, cell = (n, v) => `<div><span>${n}</span><b>${v}</b></div>`;
  card(`<div class="pc"><h2>${q.champ ? "Champions! " : win > 0 ? "Sieg, " : win < 0 ? "Niederlage, " : "Unentschieden, "}${G.score[G.me]}:${G.score[G.opp]}</h2><p>${esc(n.label)} gegen ${SE.the(n.opp)}</p>
    <div class="k">${cell("Pässe", `${st.cmp}/${st.att}`)}${cell("Yards", st.yds)}${cell("TD / INT", `${st.td}/${st.int}`)}${cell("Sacks", st.sk)}</div>
    <p>${coach() ? !st.n ? "Diesmal hast du keinen Offense-Spielzug selbst gecallt." : `Deine Calls: ${sgn(x - pr)} EPA pro Play gegenüber dem Vorschlag des Coordinators.` : `${sgn(x)} EPA pro Attempt, ${sgn(x - pr)} zum Original auf denselben Spielzügen.`}</p>${did ? `<p class="fm">${did.ok ? "✔" : "✘"} ${esc(did.text)}</p>` : ""}<p class="fm">${SE.MODES[q.mode].form} ${q.f} <span class="${cls(q.df)}">(${sgn(q.df, 0)})</span></p>
    <div class="btns"><button class="go" data-a="hub">Weiter</button></div></div>`);
  if (q.champ) for (let i = 0; i < 5; i++) setTimeout(() => { if (phase === "end") { const p = pos(S.qbp); events.push({ k: "td", x: p.x + 6 + i, y: p.y + i * 3 - 6 }); } }, i * 700);
  to("end");
}
let shownSec = -1;
function sitGame() {
  if (!G) { $("sit").innerHTML = ""; $("sit").hidden = true; return; }
  $("sit").hidden = false; shownSec = -1;
  const tm = t => `<div style="background:${TEAM[t].chip}" class="tm${G.off === t && !G.done ? " has" : ""}"><b>${t}</b><strong>${G.score[t]}</strong><i>${"▪".repeat(G.to[t])}</i></div>`;
  V3?.board({ teams: [V.away, V.home].map(id => ({ id, pts: G.score[id] })), clock: MT.mmss(G.clock), q: G.done ? "ENDE" : G.q > 4 ? "OT" : `${G.q}. VIERTEL`, down: G.done ? "" : `${G.down}. & ${G.ytg >= G.yl ? "GOAL" : G.ytg}` });
  $("sit").innerHTML = `${tm(V.away)}${tm(V.home)}<div class="ck"><b id="ck">${MT.mmss(G.clock)}</b><span>${G.done ? "Ende" : G.q > 4 ? "Overtime" : `${G.q}. Viertel`}</span></div>${G.done || G.ko || (G.off !== G.me && !coach()) ? "" : `<div class="ck"><b>${G.conv ? "2-Pt" : `${G.down}. &amp; ${G.ytg >= G.yl ? "Goal" : G.ytg}`}</b><span>${MT.spotName(G, G.off, G.yl)}</span></div>`}`;
}
function tickClock() { const s = Math.floor(G.clock - Math.max(0, G.conv ? 0 : T)); if (s !== shownSec && $("ck")) { shownSec = s; $("ck").textContent = MT.mmss(s); } }
// Kader mit Attributen, aufklappbar
let squadOpen = false;
function squad(plain) {
  if (!M.roster) return "";
  const col = { QB: ["arm", "acc", "spd"], WR: ["spd", "hnd", "rte"], TE: ["spd", "hnd", "rte"], RB: ["spd", "run", "hnd"], OL: ["blk"], DL: ["rsh", "tkl", "spd"], LB: ["cov", "rsh", "tkl"], DB: ["cov", "tkl", "spd"] };
  const avg = (p, k) => k.reduce((a, q) => a + p.a[q], 0) / k.length, all = Object.entries(M.roster);
  const table = t => `<h3>${TEAM[t].name}</h3>` + Object.entries(col).map(([g, k]) => { const l = all.filter(([i, p]) => i.startsWith(t + "-") && p.g === g).sort((a, b) => avg(b[1], k) - avg(a[1], k)).slice(0, g === "OL" || g === "QB" ? 1 : 5);
    return `<table class="att"><thead><tr><th>${g === "OL" ? "Offensive Line" : g}</th>${k.map(q => `<td>${ATT[q]}</td>`).join("")}</tr></thead>${l.map(([, p]) => `<tr><th>${g === "OL" ? "Alle Starter" : esc(p.n)}</th>${k.map(q => `<td class="${p.a[q] >= 90 ? "top" : ""}">${p.a[q]}</td>`).join("")}</tr>`).join("")}</table>`; }).join("");
  if (plain) return `<p class="note">SPD Tempo, ARM Wurfkraft, ACC Präzision, HND Hände, RTE Routen, RUN Laufspiel, BLK Block, RSH Pass Rush, COV Deckung, TKL Tackling. 80 ist neutral.</p><div class="two2"><div>${table(V.away)}</div><div>${table(V.home)}</div></div>`;
  return `<details id="squad" ${squadOpen ? "open" : ""}><summary>Kader und Attribute</summary><p class="note">SPD Tempo, ARM Wurfkraft, ACC Präzision, HND Hände, RTE Routen, RUN Laufspiel, BLK Block, RSH Pass Rush, COV Deckung, TKL Tackling. 80 ist neutral.</p>${table(V.home)}${table(V.away)}</details>`;
}
$("panel").addEventListener("toggle", e => { if (e.target.id === "squad") squadOpen = e.target.open; }, true);
function gamePanel() {
  const el = $("panel");
  if (!G) { el.innerHTML = ""; return; }
  if (coach()) return coachPanel(el);
  const st = G.st, x = st.n ? st.x / st.n : 0, pr = st.n ? st.pro / st.n : 0, e = lastEval;
  el.innerHTML = `<div class="vs"><div><span>${esc(me().name)}, EPA/Attempt</span><b>${st.n ? sgn(x) : "–"}</b></div><div><span>${esc(proName(G.me))}, gleiche Plays</span><b>${st.n ? sgn(pr) : "–"}</b></div></div>
    <div class="k"><div><span>Pässe</span><b>${st.cmp}/${st.att}</b></div><div><span>Yards</span><b>${st.yds}</b></div><div><span>TD / INT</span><b>${st.td}/${st.int}</b></div><div><span>Läufe</span><b>${st.ru}, ${String(st.ry).replace("-", "−")} yd</b></div></div>
    ${e ? `<div><h3>${esc(e.say.replace(/!$/, ""))}: ${sgn(e.x)} EPA</h3>${e.pro == null ? "" : `<p class="note">Profi auf demselben Play ${sgn(e.pro)}</p>`}${e.opts.map(o => `<div class="row ${o.me ? "me" : ""}"><span>${esc(o.n)}<small>${pct(o.pc)} Fang</small></span>${bars(o.x, 2)}<span>${sgn(o.x)}</span></div>`).join("")}</div>` : ""}
    <div><h3>Spielverlauf</h3><ol class="log">${G.log.slice(-9).reverse().map(li).join("")}</ol></div>
    ${squad()}`;
}
function coachPanel(el) {
  const st = G.st, c = G.cs || { on: 0, dn: 0, ox: 0, dx: 0 }, d = st.n ? (st.x - st.pro) / st.n : 0, e = lastEval, q = sea();
  el.innerHTML = `<div class="vs"><div><span>Offense, EPA/Play</span><b>${c.on ? sgn(c.ox / c.on) : "–"}</b></div><div><span>Defense, EPA/Play</span><b>${c.dn ? sgn(c.dx / c.dn) : "–"}</b></div></div>
    ${q?.goal ? `<div><h3>Forderung des Owners</h3><p>${esc(q.goal.text)}</p></div>` : ""}
    <div class="k"><div><span>Pässe</span><b>${st.cmp}/${st.att}</b></div><div><span>Yards</span><b>${st.yds}</b></div><div><span>TD / INT</span><b>${st.td}/${st.int}</b></div><div><span>Läufe</span><b>${st.ru}, ${String(st.ry).replace("-", "−")} yd</b></div></div>
    <p class="note">Offense: höher ist besser. Defense: niedriger ist besser.${st.n ? ` Deine Calls: ${sgn(d)} pro Play zum Vorschlag des Coordinators.` : ""}</p>
    ${e ? `<div><h3>${esc(e.say.replace(/!$/, ""))}: ${sgn(e.epa)} EPA</h3>${e.sug != null ? `<p class="note">Dein Call war im Schnitt ${sgn(e.val)} wert, der Vorschlag ${sgn(e.sug)}.</p>` : e.def ? `<p class="note">Deine Defense: ${CO.DEF[e.def].name}</p>` : ""}</div>` : ""}
    <div><h3>Spielverlauf</h3><ol class="log">${G.log.slice(-9).reverse().map(li).join("")}</ol></div>${squad()}`;
}
$("call").addEventListener("click", e => {
  const b = e.target.closest("button"); if (!b) return;
  const a = b.dataset.a;
  if (coach() && coachClick(b)) return;
  if (a === "break") { T = -S.snap / E.HZ; last = 0; to("pre"); }
  else if (a === "aud") choose(ci + 1);
  else if (a === "kick") { const k = G.log.at(-1); MT.kick(G, M, C.type); store_(); lastEval = null; const l = G.log[G.log.indexOf(k) + 1]; shot = { kind: "kick" }; to("over"); $("say").textContent = l ? l.txt : ""; $("say").hidden = false; later(next, 1700); }
  else if (a === "fwd") defense.fwd();
  else if (a === "on") next();
  else if (a === "hub") hub();
  else if (a === "new") { me().match = null; save(); title("new"); }
  else if (a === "home") { me().match = null; save(); title(); }
});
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
  if (game()) return gamePanel();
  const p = me(), list = serieSnaps(store.serie), n = list.filter(s => s.id in p.r).length, el = $("panel");
  if (phase !== "done") {
    const st = stats(p), again = S.id in p.r || p.seen.includes(S.id);
    el.innerHTML = `<div><h2>${esc(S.qb.replace(".", ". "))}</h2><p>${TEAM[S.off].name} im Angriff, Snap ${list.indexOf(S) + 1} von ${list.length} in Serie ${store.serie}</p></div>
      <p>${again ? "Diesen Snap kennst du schon. Er zählt nicht noch einmal." : "Lies die Coverage, dann Snap. Weich dem Druck mit dem Joystick aus und wirf: Receiver antippen oder seine Zahl drücken. Der Ball wird automatisch in den Lauf gespielt."}</p>
      <div class="vs"><div><span>${esc(p.name)}, EPA/Attempt</span><b>${st.n ? sgn(st.x) : "–"}</b></div><div><span>Profi, gleiche Snaps</span><b>${st.n ? sgn(st.pro) : "–"}</b></div></div>
      <p class="note">${n} von ${list.length} Snaps der Serie gewertet. Leertaste: Snap, 1 bis ${S.recv.length}: Wurf, X: wegwerfen, WASD oder Pfeile: laufen. Vor dem Snap: mit WASD, Joystick oder Ziehen umsehen.</p>`;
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
  const gs = store.players.flatMap(p => (p.g || []).map(q => ({ ...q, name: p.name, me: p === me() }))).sort((a, b) => (b.pf - b.pa) - (a.pf - a.pa) || b.x - a.x).slice(0, 12);
  $("games").innerHTML = gs.length ? gs.map((q, i) => `<div class="row ${q.me ? "me" : ""}"><span>${i + 1}. ${esc(q.name)}<small>${venue(q.gid).title}, ${WX[q.wx] || WX.clear}</small><small>${MT.NAME[q.team]}, ${q.cmp}/${q.att}, ${q.yds} yd, ${q.td} TD, ${q.int} INT</small></span>${bars(q.x - q.pro, 1)}<span>${q.pf}:${q.pa}<small>${sgn(q.x - q.pro)}</small></span></div>`).join("") : `<p>Spiel eine Partie zu Ende, dann steht sie hier.</p>`;
  const ss = store.players.flatMap(p => (p.sea || []).map(q => ({ ...q, name: p.name, me: p === me() }))).filter(q => SE.club(q.key)), RK = { TITEL: 5, SB: 4, CON: 3, DIV: 2, WC: 1, REG: 0, FIRED: -1 };
  for (const [id, boss] of [["seas", false], ["coaches", true]]) { const l = ss.filter(q => !!SE.MODES[q.mode].coach === boss); $(id).innerHTML = l.length ? l.sort((a, b) => RK[b.out] - RK[a.out] || (b.x - b.pro) - (a.x - a.pro)).slice(0, 10).map((q, i) => `<div class="row ${q.me ? "me" : ""}"><span>${i + 1}. ${esc(q.name)}<small>${SE.MODES[q.mode].name}, ${TEAM[SE.club(q.key).t].name} ${SE.club(q.key).y}</small><small>${q.rec}, ${q.yds} yd, ${q.td} TD, ${q.int} INT${q.slow ? ", mit Zeitlupe" : ""}</small></span>${bars(q.x - q.pro, 1)}<span>${q.out === "TITEL" ? "Titel" : { FIRED: "Gefeuert", REG: "Keine PO", WC: "Wild Card", DIV: "Divisional", CON: "Conf. Final", SB: "Finale" }[q.out]}</span></div>`).join("") : `<p>Spiel eine Saison zu Ende, dann steht sie hier.</p>`; }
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

// ---------- Zeichnen ----------
const cv = $("cv"), g = cv.getContext("2d");
let W = 0, H = 0;
function size() {
  const d = Math.min(devicePixelRatio || 1, 2); W = cv.clientWidth; H = cv.clientHeight;
  cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); view = null; V3?.size(W, H); kick();
}
const raw = () => phase === "orig" || ((S.run || S.raw) && (phase === "run" || phase === "over"));
const idle = () => ["huddle", "title", "sim", "end"].includes(phase) || shot?.kind === "kick";
function huddle(p) {               // Kreis um den QB, Defense wartet an der Line
  const y0 = S.ball[0].y, q = { x: S.los - 8, y: y0 };
  if (p.role === "Q") return q;
  if (p.role === "D") { const a = p.path[0]; return { x: Math.max(a.x, S.los + 1.5), y: a.y }; }
  const m = S.players.filter(o => o.role === "R" || o.role === "L"), k = m.indexOf(p), a = (k / (m.length - 1) - .5) * 3.3, R = 2.7 + (k % 2) * .9;
  return { x: q.x + Math.cos(a) * R, y: q.y - Math.sin(a) * R };
}
const gain = () => { const a = .8, b = Math.max(1.6, (S.ball.length - 10 - S.snap) / E.HZ), k = Math.max(0, Math.min(1, (T - a) / (b - a))); return (S.dy || 0) * k * k * (3 - 2 * k); };      // Ansage verändert den Raumgewinn: Lauf gleitend anpassen
function pos(p) {
  if (idle()) return huddle(p);
  const c = shot?.cat, v = shot?.v;
  if (c?.def === p && !p.abs && (phase === "air" || phase === "over")) {      // Verteidiger geht zum Ball
    const a = E.at(S, p, T), k = Math.max(0, Math.min(1, 1 + (T - v.t - v.tf) / .55)), D = Math.hypot(a.x - v.to.x, a.y - v.to.y) || 1, m = k * k * (3 - 2 * k) * Math.max(0, 1 - .45 / D);
    return { x: a.x + (v.to.x - a.x) * m, y: a.y + (v.to.y - a.y) * m };
  }
  if (raw() && S.dy) { const a = E.at({ ...S, live: null, rel: 1e9 }, p, T); return p.role === "L" ? a : { x: a.x + gain(), y: a.y }; }
  if (raw()) { const a = p.path; return a[Math.max(0, Math.min(a.length - 1, Math.round((S.snap + T * E.HZ))))]; }
  return E.at(S, p, phase === "done" ? shot.t : T);
}
function camera(P, snapTo) {
  let hi = S.los + 24, lo = S.los - 11;
  for (const o of P) if (o.p.role === "R" || (raw() && o.p.role === "Q")) hi = Math.max(hi, o.x + 5), lo = Math.min(lo, o.x - 3);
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
    g.fillStyle = TEAM[t].end || TEAM[t].trim; g.fillRect(l, Y(x + 10), r - l, 10 * k);
    g.save(); g.fillStyle = "#ffffffd0"; g.font = `${7 * k}px "Jersey 15", monospace`; g.textAlign = "center"; g.textBaseline = "middle";
    g.translate(X(E.WIDTH / 2), Y(x + 5)); g.fillText(TEAM[t].name, 0, 0); g.restore();
  }
  g.strokeStyle = "#ffffffb0"; g.lineWidth = Math.max(1, .15 * k); g.strokeRect(l, Y(120), r - l, 120 * k);
  g.beginPath();
  for (let x = 10; x <= 110; x += 5) { g.moveTo(l, Y(x)); g.lineTo(r, Y(x)); }
  g.stroke();
  g.beginPath();
  for (let x = 11; x < 110; x++) for (const y of [.6, 23.6, 29.7, 52.7]) { g.moveTo(X(y) - .35 * k, Y(x)); g.lineTo(X(y) + .35 * k, Y(x)); }
  g.stroke();
  g.fillStyle = "#ffffffb8"; g.font = `${3.4 * k}px "Jersey 15", monospace`; g.textAlign = "center"; g.textBaseline = "middle";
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
function chip(x, y, txt, hot, px) {
  g.font = `${px + 5}px "Jersey 15", monospace`; const w = Math.max(px + 8, Math.ceil(g.measureText(txt).width) + 12), h = px + 8; x = Math.round(x - w / 2); y = Math.round(y - h / 2);
  g.fillStyle = "#0a0d12"; g.fillRect(x - 3, y, w + 6, h); g.fillRect(x, y - 3, w, h + 6);
  g.fillStyle = hot ? "#ffd21f" : "#fff"; g.fillRect(x, y, w, h);
  g.fillStyle = "#11211a"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(txt, x + w / 2, y + h / 2 + 1);
}
function tag(o, txt, hot) { chip(X(o.y), Y(o.x) - Math.max(view.k, 7.5) * 1.5 - 9, txt, hot, 15); }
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
const small = document.createElement("canvas");
function pixelate() {
  const d = cv.width / W, f = opt().px, w = small.width = Math.ceil(W / f), h = small.height = Math.ceil(H / f);
  small.getContext("2d").drawImage(cv, 0, 0, w, h);
  g.imageSmoothingEnabled = false; g.drawImage(small, 0, 0, w, h, 0, 0, w * f, h * f); g.imageSmoothingEnabled = true;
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
  pixelate();
  const qb = live[0];
  if (phase === "done") {
    const P = pro[S.id];
    if (P.kind === "throw") throwLine(P.from, P.to, "#ffffffc0", [7, 6]);
    if (shot.v) { throwLine(shot.v.from, shot.v.to, "#ffd21f", []); ball(shot.v.to.x, shot.v.to.y); }
    for (const o of shot.opts) tag(live[o.r.i], sgn(o.x, 1), shot.v && o.r === shot.v.r);
  } else if (raw()) {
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
const look = { x: 0, drag: null, turn: 0, tilt: 0 };
const free = () => V3 && !coach() && (phase === "pre" || phase === "huddle");      // vor dem Snap frei umsehen, auch nach hinten
function gaze() { look.turn = look.tilt = 0; }
function draw3d() {
  const at = p => pos(p), v = shot?.v, o = raw(), rest = idle();
  let b = null, h = 0, held = false;
  if (o) {
    const f = Math.max(0, Math.min(S.ball.length - 1, S.snap + T * E.HZ)), i = Math.floor(f), n = S.ball[Math.min(i + 1, S.ball.length - 1)], a = S.ball[i];
    b = { x: a.x + (n.x - a.x) * (f - i) + gain(), y: a.y + (n.y - a.y) * (f - i) };
    const u = (f - S.rel) / Math.max(1, S.arr - S.rel), tf = (S.arr - S.rel) / E.HZ;
    held = f > S.snap + 5 && f < S.rel && !S.sack || (S.sack && f > S.snap + 5);
    h = u > 0 && u < 1 && !S.sack ? 2 * (1 - u) + 1.3 * u + 10.7 * tf * tf / 2 * u * (1 - u) : u >= 1 ? 1.2 : 1.1;
  } else if (rest) held = false;
  else if (S.carry) { const c = at(S.carry.p); b = { x: c.x + .3, y: c.y - .3 }; h = 1.15; }
  else if (phase === "air" || (phase === "over" && v)) {
    const u = Math.min(1, (T - v.t) / v.tf);
    b = { x: v.from.x + (v.to.x - v.from.x) * u, y: v.from.y + (v.to.y - v.from.y) * u };
    h = 2 * (1 - u) + shot.cat.h * u + 10.7 * v.tf * v.tf / 2 * u * (1 - u);
    if (S.ret) { b = { ...S.ret.d.abs }; h = 1.2; }
  } else if (T < .5) {
    const u = Math.max(0, T / .5), q = at(S.qbp), y0 = S.ball[S.snap].y;
    b = { x: S.los + (q.x + .5 - S.los) * u, y: y0 + (q.y - y0) * u }; h = .2 + 1.1 * u;
  } else held = phase === "live" || shot?.kind === "sack" || shot?.kind === "scramble";
  const since = v ? T - v.t - v.tf : -9, over = phase === "over", got = v && (shot.res === "catch" || shot.res === "td" || shot.res === "int"), one = shot?.cat?.k === "one";
  const spiked = over && shot.fin?.td && shot.fin.party === "spike" && shot.fin.who.role !== "Q" && performance.now() - sackAt > 430;
  let hold = got && since > -.12 ? { p: shot.res === "int" ? shot.cat.def : v.r, k: Math.min(1, (since + .12) / .12), tuck: Math.max(0, Math.min(1, (since - .25) / .25)), one } : null, focus = null;
  if ((S.run || S.raw) && o && b && T > .3) { const w = CO.who(S), c = at(w); if (over || Math.hypot(c.x - b.x, c.y - b.y) < 1.6) hold = { p: w, k: 1, tuck: 1 }; }
  if (over && shot.kind === "run" && !b) b = at(CO.who(S));
  const boss = coach() && phase !== "title"; if (boss && held && !hold) { const c = at(S.qbp); b = { x: c.x + .3, y: c.y - .2 }; h = 1.2; held = false; hold = { p: S.qbp, k: 1, tuck: 0 }; }
  if (!boss && opt().cam && v && !rest && (phase === "air" ? T - v.t > v.tf * .4 : phase === "carry" || over)) { const c = phase === "air" ? v.to : at(shot.res === "int" ? shot.cat.def : v.r); if (Math.hypot(c.x - at(S.qbp).x, c.y - at(S.qbp).y) > 5) focus = { x: c.x, y: c.y, h: phase === "air" ? Math.max(1.5, shot.cat.h * .75) : 1.25 }; }
  const ev = events; events = [];
  const tags = V3.render({ menu: phase === "title", card: rest && phase !== "over", coach: boss ? { view: opt().spot ? "booth" : "side", side: V.home === G.me ? -1 : 1, team: G.me } : null, acts: rest ? null : actions(), hold: spiked ? null : hold, focus, events: ev, rate: slowmo(), loose: spiked ? "spike" : over && v && shot.res === "inc" ? shot.cat.k : null, huddle: rest, phase, T, at, ball: b, h, held, look: look.x, turn: look.turn, tilt: look.tilt, all: phase === "pre", sinceEnd: performance.now() - sackAt,
    sack: phase === "over" && shot.kind === "sack", target: v ? v.r : o && T > S.relT && S.target != null ? S.players[S.target] : null, thrown: v && phase !== "live" ? T - v.t : o ? T - S.relT : -1 });
  g.clearRect(0, 0, W, H);
  const list = boss ? (rest || S.off !== G.me && phase === "pre" ? [] : v ? [v.r] : phase === "live" ? [] : S.off === G.me || phase !== "pre" ? [CO.who(S)].filter(Boolean) : []) : rest || focus || S.live?.run || S.keep ? [] : S.run && phase === "pre" ? [S.players[S.target]] : o ? (S.target != null ? [S.players[S.target]] : []) : S.recv;
  list.forEach((r, i) => {
    const q = tags.get(r.i), txt = o || S.run || boss ? r.name : String(i + 1), hot = o || S.run || boss || v?.r === r;
    live[r.i] = q; if (!q || (boss && q.side)) return;
    if (q.side) edge(q.side, q.sy, txt, hot); else label(q.sx, q.sy, txt, hot);
  });
  if (phase === "pre" && !boss) scout(tags);
}
// Vor dem Snap: wen du ansiehst, der bekommt Name und Attribute
function scout(tags) {
  let best = null, bd = Math.min(W, H) * .16;
  for (const p of S.players) { const q = tags.get(p.i); if (!q || q.side || q.D < 2) continue; const d = Math.hypot(q.sx - W / 2, (q.ry + q.by) / 2 - H * .5) + q.D * .6; if (d < bd) { bd = d; best = p; } }
  if (!best) return;
  const q = tags.get(best.i), k = best.a ? Object.entries(best.a).map(([a, v]) => `${ATT[a]} ${v}`).join("  ") : "", y = Math.max(96, Math.min(H * .62, q.ry - 44));
  chip(Math.max(110, Math.min(W - 110, q.sx)), y - (k ? 13 : 0), `${best.num} ${best.full || best.name}, ${best.pos}`, false, 16); if (k) chip(Math.max(110, Math.min(W - 110, q.sx)), y + 13, k, true, 14);
}
const label = (x, y, txt, hot) => chip(x, y, txt, hot, 18);
function edge(side, y, txt, hot) {      // Receiver außerhalb des Blickfelds
  g.font = '23px "Jersey 15", monospace'; const m = Math.max(26, g.measureText(txt).width / 2 + 18), x = side < 0 ? m : W - m; label(x + side * -6, y, txt, hot);
  g.fillStyle = hot ? "#ffd21f" : "#fff"; g.beginPath(); const c = side < 0 ? 0 : W; g.moveTo(c - side * 3, y); g.lineTo(c - side * 11, y - 7); g.lineTo(c - side * 11, y + 7); g.fill();
}
function move(dt) {
  let x = stick.x, y = stick.y;
  if (keys.has("l")) x--; if (keys.has("r")) x++; if (keys.has("u")) y++; if (keys.has("d")) y--;
  const n = Math.max(1, Math.hypot(x, y)), a = V3 ? V3.yaw() : 0; x /= n; y /= n;
  return E.step(S, T, dt, y * Math.cos(a) - x * Math.sin(a), y * Math.sin(a) + x * Math.cos(a));   // Stick relativ zur Blickrichtung
}
function turnHead(a, b) { look.turn = Math.max(-2.95, Math.min(2.95, look.turn + a)); look.tilt = Math.max(-.6, Math.min(.65, look.tilt + b)); }
// Zeitlupe rund um den Fang, nur zum Anschauen
function slowmo() { const v = shot?.v; if (!v || !V3 || !opt().cam || !["air", "carry", "over"].includes(phase)) return 1; const t = T - v.t - v.tf; return t > -.3 && t < .42 ? .4 : 1; }
let raf = 0;
function kick() { if (!raf) raf = requestAnimationFrame(frame); }
function frame(now) {
  raf = 0;
  if (!S || document.body.dataset.page) return;
  if (paused) { last = 0; frame.t = now; return; }
  const run = ["live", "air", "carry", "run", "orig"].includes(phase) || (phase === "over" && (S.run || S.raw || shot.v)) || (phase === "pre" && T < -0.4);
  let out = false;
  if (phase === "pre" && !coach()) {
    const d = frame.t ? Math.min(.05, (now - frame.t) / 1000) : 0, x = stick.x + keys.has("r") - keys.has("l"), y = stick.y + keys.has("u") - keys.has("d");
    turnHead(-x * 2.3 * d, y * 1.1 * d);
  }
  frame.t = now;
  if (run) {
    const t0 = T;
    T += last ? Math.min(.05, (now - last) / 1000) * (raw() || phase === "pre" ? 1 : speed * slowmo()) : 0; last = now;
    if (phase === "pre") T = Math.min(T, -0.4);
    if (phase === "live") { if (coach()) coachStep(T - t0); else out = move(T - t0); }
    if (game() && phase !== "over") tickClock();
    if (phase === "over" && S.ret) E.stepReturn(S, T - t0);
    if (phase === "carry" && E.stepCarry(S, T - t0)) finish(shot);
    if (phase === "run") { const c = pos(CO.who(S)); if (c.x >= 110.4 || S.snap + T * E.HZ >= S.ball.length - 9) ranBall(); }
    if (out) sacked(out);
    else if (phase === "air" && T >= shot.t + shot.v.tf) landed();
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
  if (b.id === "snapB") snap(); else if (b.id === "nextB") nextSnap(); else if (b.id === "orig") original(); else if (b.id === "back") back(); else if (b.id === "skip") ranBall(); else if (b.id === "cut") cut();
});
// pointerdown statt click: beim Wurf zählt jede Zehntelsekunde
$("bar").addEventListener("pointerdown", e => { const b = e.target.closest("[data-r]"); if (b) { e.preventDefault(); release(b.dataset.r === "w" ? "w" : +b.dataset.r); } });
cv.addEventListener("pointerdown", e => {
  if (free()) { look.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, free: true }; cv.setPointerCapture(e.pointerId); return; }
  if (phase !== "live" || coach()) return;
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
  if (d?.free && d.id === e.pointerId) {               // Bild ziehen: volle Bildbreite dreht gut 130 Grad
    const k = 2.4 / Math.max(360, Math.min(W, 900)); turnHead((e.clientX - d.x) * k, phase === "pre" ? (e.clientY - d.y) * k : 0); d.x = e.clientX; d.y = e.clientY;
  } else if (d && d.id === e.pointerId) {
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) d.far = true;
    if (d.far) look.x = Math.max(-1, Math.min(1, d.x0 - (e.clientX - d.x) / W * 2));
  }
});
cv.addEventListener("pointerup", e => {
  const d = look.drag; if (!d || d.id !== e.pointerId) return;
  look.drag = null; if (d.far || d.free) return;
  const b = cv.getBoundingClientRect(); pick(e.clientX - b.left, e.clientY - b.top);
});
cv.addEventListener("pointercancel", () => { look.drag = null; });
$("stage").addEventListener("pointermove", e => {       // Maus: Mitte ist ruhig, zum Rand dreht der Kopf mit
  if (e.pointerType !== "mouse" || look.drag || e.target.closest("#joy")) return;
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
  if (!MENU?.screen && !coach() && DIR[e.code] && (phase === "live" || phase === "pre") && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) && !e.metaKey && !e.ctrlKey && !e.altKey) {
    if (phase === "live" || onScreen && (e.code.startsWith("Key") || /Left|Right/.test(e.code))) { keys.add(DIR[e.code]); e.preventDefault(); return; }
  }
  if (MENU?.screen || document.body.dataset.page) { if (e.key === "Escape") { if (document.body.dataset.page) page(null); else MENU.back(); } return; }
  if (e.key === "Escape") { pause(true); e.preventDefault(); return; }
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.code === "Space" || e.key === "Enter") {
    if (e.target.tagName === "BUTTON" && !e.target.closest("#bar,#call") || e.target.tagName === "A") return;
    if (idle()) $("call").querySelector(".go")?.click(); else if (coach()) cut(); else if (phase === "run") ranBall(); else if (phase === "pre") snap(); else if (phase === "done") nextSnap(); else if (phase === "orig") back(); else if (phase === "load") return;
    e.preventDefault();
  } else if (coach()) { if (e.key.toLowerCase() === "v") spot(); else if (/^[1-4]$/.test(e.key) && phase === "huddle") $("call").querySelectorAll("[data-cat],[data-def]")[e.key - 1]?.click(); }
  else if (/^[1-9]$/.test(e.key)) release(+e.key - 1);
  else if (e.key.toLowerCase() === "x") release("w");
});
const msg = t => { $("msg").textContent = t; };
$("menuB").onclick = () => pause(true);
for (const b of document.querySelectorAll("[data-page-back]")) b.onclick = () => page(null);
document.addEventListener("visibilitychange", () => { if (document.hidden && ["live", "air", "carry"].includes(phase)) pause(true); });
const API = {
  me, players: () => store.players.filter(p => !p.remote), duel: () => !game(), inSeason: () => !!G?.sea, coaching: coach, last: () => ({ gid: store.gid, wx: store.wx }), settings: opt, page, preview, continueGame: () => { store.mode = "game"; enter(); }, resume: () => pause(false), home: () => title(),
  // Saison
  season: slot => { if (slot) SLOT = slot; const q = sea(); return q && { ...q, club: SE.club(q.key) }; }, openSeason: hub, playSeason: kickoffSeason, league: () => L, next: () => NG,
  seasonLine(slot) { const q = me()[slot]; if (!q) return ""; const c = SE.club(q.key); return `${TEAM[c.t].name} ${c.y}, ${SE.MODES[q.mode].name}${q.champ ? ", Champion" : q.out === "FIRED" ? ", gefeuert" : q.stage === "END" ? ", beendet" : q.stage !== "REG" ? `, ${SE.ROUND[q.stage]}` : `, Woche ${q.week}`}`; },
  async startSeason(key, mode, len) { SLOT = slotOf(mode); try { await seaLoad(key); } catch { title("club"); return MENU.note("Saisondaten konnten nicht geladen werden. Bitte noch einmal versuchen."); } me()[SLOT] = SE.create(key, mode, len, L); save(); hub(); },
  simSeason(how) { const q = sea(); q.ln = NG; q.match = null; SE.simMine(q, L, NG, how); closeSeason(q); save(); ranks(); setSeason(); preview({ gid: "season", team: SE.club(q.key).t }); },
  dropSeason() { me()[SLOT] = null; save(); title(); },
  running() { const m = me().match; if (!m || m.done) return ""; const v = venue(m.gid), h = m.home || "NE", a = m.away || "KC"; return `${TEAM[a].name} ${m.score[a]}, ${TEAM[h].name} ${m.score[h]}, ${m.q > 4 ? "Overtime" : m.q + ". Viertel"} ${MT.mmss(m.clock)}`; },
  qb(gid, t) { const n = venue(gid).qb[t]; return Object.values(DATA[gid]?.roster || {}).find(p => p.n === n)?.a; },
  squad: gid => { if (gid === "season") return squad(true); setGame(gid, V.id === gid ? store.wx : ""); return squad(true); },
  series: () => [1, 2, 3, 4, 5].map(n => { const l = SN.filter(s => s.series === n), d = l.filter(s => s.id in me().r); return { n, all: l.length, done: d.length, d: sgn(mean(d.map(s => me().r[s.id] - pro[s.id].x))) }; }),
  set(k, v) { store.set = { ...store.set, [k]: v }; save(); applySet(); if (!S) return; draw(); },
  newGame(o) { store.mode = "game"; store.gid = o.gid; store.wx = o.wx || ""; setGame(o.gid, o.wx); G = MT.create(o.team, o.len, Math.random, { ...V, wx: o.wx || V.wx }); lastEval = null; if (S) E.stopLive(S); S = null; paused = false; store_(); next(); },
  startDuel(n) { store.mode = "duel"; store.serie = n; save(); enter(); },
  quit() { me().match = null; save(); title(); },
  choose(id) { store.active = id; save(); ranks(); },
  add(n) { const id = "p" + Date.now().toString(36); store.players.push({ id, name: n.slice(0, 20), r: {}, seen: [] }); store.active = id; save(); ranks(); },
  remove() { store.players = store.players.filter(q => q !== me()); if (!store.players.some(q => !q.remote)) store.players.unshift({ id: "p" + Date.now().toString(36), name: "Du", r: {}, seen: [] }); store.active = store.players.find(q => !q.remote).id; save(); ranks(); },
};
const enc = o => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))));
$("exp").onclick = async () => {
  const p = me(); if (!Object.keys(p.r).length && !p.g?.length) return msg("Noch keine gewerteten Spiele oder Snaps.");
  $("code").value = "QB1." + enc({ n: p.name, r: p.r, g: (p.g || []).slice(-6) });
  try { await navigator.clipboard.writeText($("code").value); msg("Code kopiert. Freunde fügen ihn hier ein und sehen dich in ihrer Rangliste."); }
  catch { $("code").select(); msg("Code ist markiert, bitte von Hand kopieren."); }
};
$("imp").onclick = () => {
  try {
    const t = $("code").value.trim(); if (!t.startsWith("QB1.")) throw 0;
    const o = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.slice(4)), c => c.charCodeAt(0)))), r = {};
    for (const [k, v] of Object.entries(o.r || {})) if (k in pro && Number.isFinite(v) && Math.abs(v) < 10) r[k] = v;
    const gs = (Array.isArray(o.g) ? o.g : []).slice(0, 6).filter(q => q && q.team in TEAM).map(q => { const c = { team: q.team, gid: venue(q.gid).id, wx: q.wx in WX ? q.wx : "clear" }; for (const k of ["pf", "pa", "n", "x", "pro", "cmp", "att", "yds", "td", "int"]) { c[k] = +q[k]; if (!Number.isFinite(c[k]) || Math.abs(c[k]) > 2000) throw 0; } return c; });
    const name = String(o.n).slice(0, 20); if ((!Object.keys(r).length && !gs.length) || !name) throw 0;
    store.players = store.players.filter(p => !(p.remote && p.name === name));
    store.players.push({ id: "r" + Date.now().toString(36), name, r, g: gs, seen: [], remote: true });
    save(); ranks(); $("code").value = ""; msg(`${name} steht jetzt in der Rangliste.`);
  } catch { msg("Das ist kein gültiger Ergebnis-Code."); }
};

// ---------- Start ----------
async function start(hot) {
  if (valid(hot)) restore(hot);
  try {
    const get = async f => { const r = await fetch(f); if (!r.ok) throw Error(f); return r.json(); };
    const [m, raw, ...d] = await Promise.all([get("model.json"), get("snaps.json"), ...GAMES.map(q => get(`games/${q.id}.json`))]);
    M = M0 = m; LIB = RAW = raw; GAMES.forEach((q, i) => { DATA[q.id] = d[i]; }); SN = raw.filter(q => !q.run).map(q => E.decode(q));
    for (const s of SN) pro[s.id] = { ...E.evalPro(M, s), off: s.off };
  } catch { $("say").textContent = "Daten konnten nicht geladen werden. Bitte neu laden."; return; }
  try { V3 = (await import("./view3d.js")).create($("gl"), $("mask"), TEAM, paint); }
  catch (e) { console.warn("Keine 3D-Ansicht, Draufsicht aktiv", e); $("gl").hidden = $("mask").hidden = true; }
  await Promise.race([document.fonts?.load('18px "Jersey 15"'), new Promise(q => setTimeout(q, 2500))]).catch(() => 0);
  MENU = createMenu($("menu"), API); applySet(); new ResizeObserver(size).observe(cv); title();
}
const hot = window.claude?.hot;
if (hot?.ready) hot.ready(start); else start(hot?.data);
