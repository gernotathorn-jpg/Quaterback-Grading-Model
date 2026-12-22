// Hauptmenü, Spielauswahl, Einstellungen und Pause. Liefert nur Ansicht und Eingaben, die Logik steckt in game.js.
import { TEAM, GAMES, WX } from "./venues.js";

const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// Helm von der Seite, 18 x 15 Pixel. H Schale, S Streifen, L Licht, D Schatten, M Gitter, O Öffnung, E Ohrloch
const HELMET = ["......SSSSSS......", "....SSLLHHHHSS....", "...SLLHHHHHHHHS...", "..SLLHHHHHHHHHHH..", "..HLHHHHHHHHHHHHH.", ".HHLHHHHHHHHHHHHH.", ".HHHHHHHHHHHOOOOM.", ".HHHHHHHHHHOOOOOOM", ".HHHHHHEEHHOOOMMMM", ".DHHHHHEEHHOOOOO.M", ".DHHHHHHHHHOOMMMMM", "..DHHHHHHHHMMOOO.M", "..DDHHHHHHH.M..MM.", "...DDDHHHH..MMMM..", "....DDDDD........."];
const mix = (a, b, k) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
function helmet(c, t, flip) {
  const g = c.getContext("2d"), T = TEAM[t], f = { H: T.helm, S: T.stripe || (T.helm === T.shirt ? T.trim : T.shirt), L: mix(T.helm, "#ffffff", .45), D: mix(T.helm, "#000000", .35), M: T.mask, O: "#120e0c", E: "#120e0c" };
  g.clearRect(0, 0, 20, 17); const at = (x, y) => HELMET[y]?.[x] ?? ".";
  for (let y = -1; y <= 15; y++) for (let x = -1; x <= 18; x++) {
    const k = at(x, y), edge = k === "." && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => at(x + a, y + b) !== ".");
    if (k === "." && !edge) continue; g.fillStyle = edge ? "#07090d" : f[k]; g.fillRect(flip ? 18 - x : x + 1, y + 1, 1, 1);
  }
}
const WICON = { clear: "☾", cloud: "☁", rain: "☂", snow: "❄" };

export function createMenu(el, api) {
  let screen = null, back = [], pick = null;
  const head = (t, sub = "") => `<div class="mh"><button data-m="back" class="bk" aria-label="Zurück">◀</button><h2>${t}</h2>${sub}</div>`;
  const seg = (name, val, list) => `<div class="seg" role="group" aria-label="${name}">${list.map(([v, n]) => `<button data-set="${name}" data-v="${v}" aria-pressed="${String(v) === String(val)}">${n}</button>`).join("")}</div>`;
  const helm = (t, flip) => `<canvas class="helm" width="20" height="17" data-h="${t}"${flip ? " data-flip" : ""} aria-hidden="true"></canvas>`;
  const S = {
    title() {
      const r = api.running();
      return `<div class="logo"><b>SNAP</b><span>gegen den Profi</span></div><nav class="list">
        ${r ? `<button data-m="resume" class="go">Weiterspielen<small>${esc(r)}</small></button>` : ""}
        <button data-m="new" class="${r ? "" : "go"}">Neues Spiel<small>Drei echte Partien</small></button>
        <button data-m="duel">Duell-Serien<small>Snap für Snap gegen den Profi</small></button>
        <button data-m="rank">Rangliste</button><button data-m="settings">Einstellungen</button><button data-m="help">So geht’s</button></nav>
        <button data-m="players" class="who">Spieler: <b>${esc(api.me().name)}</b> ▸</button>`;
    },
    new() {
      pick ||= { gid: api.last().gid, team: null, wx: api.last().wx, len: 900 }; const V = GAMES.find(g => g.id === pick.gid) || GAMES[0]; pick.gid = V.id;
      if (![V.home, V.away].includes(pick.team)) pick.team = V.home;
      return head("Neues Spiel") + `<div class="cards">${GAMES.map(g => `<button class="gc" data-gid="${g.id}" aria-pressed="${g === V}"><span class="hs">${helm(g.away)}<i>@</i>${helm(g.home, 1)}</span><b>${g.title}</b><small>${g.year}, ${g.city}</small></button>`).join("")}</div>
        <p class="when">${V.when}</p>
        <h3>Dein Team</h3><div class="teams">${[V.away, V.home].map(t => { const q = api.qb(V.id, t); return `<button class="tc" data-team="${t}" aria-pressed="${t === pick.team}" style="--c:${TEAM[t].chip}">${helm(t)}<span><b>${TEAM[t].name}</b><small>${V.qb[t]}</small></span><span class="at">${q ? ["arm", "acc", "spd"].map(k => `<span>${{ arm: "ARM", acc: "ACC", spd: "SPD" }[k]}<i><u style="width:${q[k]}%"></u></i>${q[k]}</span>`).join("") : ""}</span></button>`; }).join("")}</div>
        <div class="opt"><h3>Wetter</h3>${seg("wx", pick.wx || V.wx, Object.entries(WX).map(([k, n]) => [k, `<i>${WICON[k]}</i> ${n}${k === V.wx ? `<small>echt, ${String(V.temp).replace("-", "−")} °C</small>` : ""}`]))}
        <h3>Viertel</h3>${seg("len", pick.len, [[900, "15 Minuten"], [300, "5 Minuten"]])}</div>
        <div class="foot"><button data-m="squad">Kader</button><button class="go" data-m="kickoff">Kickoff</button></div>${api.running() ? `<p class="when">Dein laufendes Spiel wird dabei ersetzt.</p>` : ""}`;
    },
    squad() { return head("Kader") + `<div class="scroll">${api.squad(pick.gid)}</div>`; },
    duel() { return head("Duell-Serien") + `<p>Echte Snaps aus Chiefs @ Patriots, ohne Attribute und Wetter. Nur der erste Versuch je Snap zählt.</p><nav class="list">${api.series().map(s => `<button data-serie="${s.n}">Serie ${s.n}<small>${s.done} von ${s.all} Snaps${s.done ? `, ${s.d} zum Profi` : ""}</small></button>`).join("")}</nav>`; },
    settings() {
      const s = api.settings(), row = (t, note, k, l) => `<div class="sr"><div><h3>${t}</h3><small>${note}</small></div>${seg(k, s[k], l)}</div>`;
      return head("Einstellungen") + row("Tempo", "Zeitlupe zählt nicht für die Rangliste", "tempo", [[1, "Echtzeit"], [.5, "Zeitlupe"]])
        + row("Catch-Kamera", "Zoomt beim Fang aus dem Helm heran", "cam", [[1, "An"], [0, "Aus"]]) + row("Facemask", "Gitter vor dem Bild", "mask", [[1, "Voll"], [.45, "Dezent"], [0, "Aus"]])
        + row("Pixelgröße", "Kleiner zeigt mehr Details", "px", [[2, "Fein"], [3, "Klassisch"], [4, "Grob"]]) + row("Schatten und Gras", "Aus läuft auf schwachen Geräten flüssiger", "hq", [[1, "An"], [0, "Aus"]]);
    },
    help() {
      return head("So geht’s") + `<dl class="help"><dt>Huddle</dt><dd>Der Coach sagt den Spielzug an. „Break“ nimmt ihn an, „Audible“ zeigt einen anderen.</dd><dt>Vor dem Snap</dt><dd>Schau dich um: Bild ziehen, Joystick oder WASD. Wen du ansiehst, dessen Attribute siehst du.</dd><dt>Pass</dt><dd>Receiver antippen oder seine Zahl drücken. X wirft den Ball weg. Der Ball geht automatisch in den Lauf.</dd><dt>Laufen</dt><dd>Joystick oder WASD, auch über die Line of Scrimmage.</dd><dt>Tasten</dt><dd>Leertaste: Break, Snap, weiter. Esc: Pause.</dd></dl><button data-m="info">Wie wird bewertet?</button>`;
    },
    players() {
      return head("Spieler") + `<nav class="list">${api.players().map(p => `<button data-player="${esc(p.id)}" aria-pressed="${p === api.me()}">${esc(p.name)}<small>${(p.g || []).length} Spiele, ${Object.keys(p.r).length} Duell-Snaps</small></button>`).join("")}</nav>
        <form class="add"><input maxlength="20" placeholder="Neuer Name" aria-label="Name des neuen Spielers"><button>Anlegen</button></form><button data-m="del" class="low">${esc(api.me().name)} löschen</button>`;
    },
    pause() { return `<div class="mh"><h2>Pause</h2></div><nav class="list"><button data-m="close" class="go">Weiter</button><button data-m="settings">Einstellungen</button><button data-m="help">So geht’s</button><button data-m="home">Hauptmenü<small>${api.duel() ? "Gewertete Snaps bleiben gespeichert" : "Spielstand vor diesem Spielzug bleibt gespeichert"}</small></button>${api.duel() ? "" : `<button data-m="quit" class="low">Spiel aufgeben</button>`}</nav>`; },
  };
  function draw(focus) {
    el.hidden = !screen; el.dataset.s = screen || ""; if (!screen) return;
    const y = el.firstElementChild?.scrollTop || 0; el.innerHTML = `<div class="mb">${S[screen]()}</div>`;
    for (const c of el.querySelectorAll("canvas.helm")) helmet(c, c.dataset.h, "flip" in c.dataset);
    if (focus) el.querySelector(focus)?.focus({ preventScroll: true }); else el.querySelector(".go,.list button,.bk")?.focus({ preventScroll: true, focusVisible: false });
    el.firstElementChild.scrollTop = focus ? y : 0;
  }
  const open = s => { if (s === "title" || s === "pause") back = []; else if (screen) back.push(screen); screen = s; draw(); };
  const close = () => { screen = null; back = []; draw(); };
  function goBack() { if (screen === "pause") return api.resume(); if (!back.length) return; screen = back.pop(); draw(); }
  let sure = 0; const twice = (b, t) => { if (Date.now() - sure < 4000 && b.dataset.sure) { sure = 0; return true; } sure = Date.now(); b.dataset.sure = 1; b.textContent = t; return false; };
  el.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.gid) { pick = { ...pick, gid: d.gid, team: null, wx: "" }; api.preview(pick); return draw(`[data-gid="${d.gid}"]`); }
    if (d.team) { pick.team = d.team; api.preview(pick); return draw(`[data-team="${d.team}"]`); }
    if (d.set) { if (screen === "new") { pick[d.set] = d.set === "len" ? +d.v : d.v; if (d.set === "wx") api.preview(pick); } else api.set(d.set, +d.v); return draw(`[data-set="${d.set}"][data-v="${d.v}"]`); }
    if (d.serie) { close(); return api.startDuel(+d.serie); }
    if (d.player) { api.choose(d.player); return draw(`[data-player="${CSS.escape(d.player)}"]`); }
    const m = d.m;
    if (m === "back") goBack();
    else if (m === "resume") { close(); api.continueGame(); }
    else if (m === "kickoff") { close(); api.newGame(pick); }
    else if (m === "rank" || m === "info") api.page(m);
    else if (m === "close") api.resume();
    else if (m === "home") api.home();
    else if (m === "quit") { if (twice(b, "Wirklich aufgeben?")) api.quit(); }
    else if (m === "del") { if (twice(b, "Mit allen Ergebnissen löschen?")) { api.remove(); draw(); } }
    else if (m === "new") { pick = null; open("new"); api.preview(pick); }
    else if (m) open(m);
  });
  el.addEventListener("submit", e => { e.preventDefault(); const n = e.target.querySelector("input").value.trim(); if (n) { api.add(n); draw(); } });
  el.addEventListener("keydown", e => {
    if (e.key === "Escape") { goBack(); e.preventDefault(); e.stopPropagation(); return; }
    const k = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!k || e.target.tagName === "INPUT") return;
    const l = [...el.querySelectorAll("button")], i = l.indexOf(document.activeElement); l[(i + k + l.length) % l.length]?.focus(); e.preventDefault();
  });
  return { open, close, back: goBack, get screen() { return screen; }, redraw: () => draw() };
}
