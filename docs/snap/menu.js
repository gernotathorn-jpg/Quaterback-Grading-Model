// Hauptmenü, Spielauswahl, Einstellungen und Pause. Liefert nur Ansicht und Eingaben, die Logik steckt in game.js.
import { TEAM, GAMES, WX } from "./venues.js";
import * as SE from "./season.js";

const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// Helm von der Seite, 18 x 15 Pixel. H Schale, S Streifen, L Licht, D Schatten, M Gitter, O Öffnung, E Ohrloch
const HELMET = ["......SSSSSS......", "....SSLLHHHHSS....", "...SLLHHHHHHHHS...", "..SLLHHHHHHHHHHH..", "..HLHHHHHHHHHHHHH.", ".HHLHHHHHHHHHHHHH.", ".HHHHHHHHHHHOOOOM.", ".HHHHHHHHHHOOOOOOM", ".HHHHHHEEHHOOOMMMM", ".DHHHHHEEHHOOOOO.M", ".DHHHHHHHHHOOMMMMM", "..DHHHHHHHHMMOOO.M", "..DDHHHHHHH.M..MM.", "...DDDHHHH..MMMM..", "....DDDDD........."];
const mix = (a, b, k) => "#" + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
function helmet(c, t, flip) {
  const g = c.getContext("2d"), T = TEAM[t], f = { H: T.helm, S: T.stripe, L: mix(T.helm, "#ffffff", .45), D: mix(T.helm, "#000000", .35), M: T.mask, O: "#120e0c", E: "#120e0c" };
  g.clearRect(0, 0, 20, 17); const at = (x, y) => HELMET[y]?.[x] ?? ".";
  for (let y = -1; y <= 15; y++) for (let x = -1; x <= 18; x++) {
    const k = at(x, y), edge = k === "." && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => at(x + a, y + b) !== ".");
    if (k === "." && !edge) continue; g.fillStyle = edge ? "#07090d" : f[k]; g.fillRect(flip ? 18 - x : x + 1, y + 1, 1, 1);
  }
}
const WICON = { clear: "☾", cloud: "☁", rain: "☂", snow: "❄" };

export function createMenu(el, api) {
  let screen = null, back = [], pick = null, sp = { mode: "save", key: null, len: 900 }, msg = "";
  const head = (t, sub = "") => `<div class="mh"><button data-m="back" class="bk" aria-label="Zurück">◀</button><h2>${t}</h2>${sub}</div>`;
  const seg = (name, val, list) => `<div class="seg" role="group" aria-label="${name}">${list.map(([v, n]) => `<button data-set="${name}" data-v="${v}" aria-pressed="${String(v) === String(val)}">${n}</button>`).join("")}</div>`;
  const helm = (t, flip) => `<canvas class="helm" width="20" height="17" data-h="${t}"${flip ? " data-flip" : ""} aria-hidden="true"></canvas>`;
  const S = {
    title() {
      const r = api.running();
      return `<div class="logo"><b>SNAP</b><span>gegen den Profi</span></div><nav class="list">
        ${r ? `<button data-m="resume" class="go">Weiterspielen<small>${esc(r)}</small></button>` : ""}
        <button data-m="new" class="${r ? "" : "go"}">Neues Spiel<small>Drei echte Partien</small></button>
        <button data-m="season">Saison<small>${esc(api.seasonLine("season")) || "Backup Savior und Letzter Ritt"}</small></button>
        <button data-m="coach">Coach<small>${esc(api.seasonLine("coach")) || "Du callst die Plays: Hot Seat"}</small></button>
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
        <div class="opt"><h3>Wetter</h3>${seg("wx", pick.wx || V.wx, Object.entries(WX).filter(([k]) => k !== "dome").map(([k, n]) => [k, `<i>${WICON[k]}</i> ${n}${k === V.wx ? `<small>echt, ${String(V.temp).replace("-", "−")} °C</small>` : ""}`]))}
        <h3>Viertel</h3>${seg("len", pick.len, [[900, "15 Minuten"], [300, "5 Minuten"]])}</div>
        <div class="foot"><button data-m="squad">Kader</button><button class="go" data-m="kickoff">Kickoff</button></div>${api.running() ? `<p class="when">Dein laufendes Spiel wird dabei ersetzt.</p>` : ""}`;
    },
    // ---- Saison ----
    story() { return head("Saison") + `<p>Echter Spielplan, echte Kader, echte Ergebnisse der restlichen Liga. Den Rest schreibst du.</p><div class="modes">${Object.entries(SE.MODES).filter(([, q]) => !q.coach).map(([k, q]) => `<button data-mode="${k}" class="mo ${k}"><b>${q.name}</b><span>${q.text}</span></button>`).join("")}</div>`; },
    boss() { return head("Coach") + `<p>Du stehst an der Seitenlinie oder sitzt in der Booth und callst jeden Spielzug, Offense und Defense. Ausführen müssen es die anderen.</p><div class="modes">${Object.entries(SE.MODES).filter(([, q]) => q.coach).map(([k, q]) => `<button data-mode="${k}" class="mo ${k}"><b>${q.name}</b><span>${q.text}</span></button>`).join("")}</div>`; },
    club() {
      const l = SE.clubs(sp.mode); if (!l.some(c => c.key === sp.key)) sp.key = l[0].key; const c = SE.club(sp.key), save = sp.mode === "save", seat = sp.mode === "seat", T = TEAM[c.t];
      return head(SE.MODES[sp.mode].name) + `<h3>Welches Team?</h3><div class="clubs">${l.map(q => `<button data-club="${q.key}" aria-pressed="${q === c}">${helm(q.t)}<b>${TEAM[q.t].name}</b><small>${q.y}</small></button>`).join("")}</div>
        <div class="tale" style="--c:${T.chip}"><b>Du bist ${SE.hero(c.key, sp.mode)}</b><p>${seat ? `Die ${T.name} hinken den Erwartungen hinterher. Acht Spiele bleiben. Fällt dein Rückhalt auf null, bist du sofort raus. Ohne Playoffs brauchst du am Ende mindestens ${SE.SAFE}.` : save ? `${c.qb} ist verletzt. Vier Spiele, um die ${T.name} in die Playoffs zu bringen.` : `Deine letzte Saison mit den ${T.name}, ab Woche 1. Danach ist Schluss.`} ${c.real?.[sp.mode] || "Diese Geschichte ist erfunden, Kader und Spielplan sind echt."}</p><p>Schwierigkeit: ${["", "leicht", "mittel", "schwer"][seat ? SE.HARD[c.key] || 2 : c.d]}</p></div>
        <div class="opt"><h3>Viertel</h3>${seg("slen", sp.len, [[900, "15 Minuten"], [300, "5 Minuten"]])}</div><div class="foot one"><button class="go" data-m="begin">Saison starten</button></div>${api.season(seat ? "coach" : "season") ? `<p class="when">Deine laufende Saison wird dabei ersetzt.</p>` : ""}`;
    },
    hub() {
      const q = api.season(), L = api.league(), c = q.club, n = api.next(), T = SE.table(q, L), cf = SE.conf(c.t), seeds = SE.seeding(T, cf, L), last = q.mode === "last", seat = q.mode === "seat", O = n && TEAM[n.opp], news = q.news.slice(-2).reverse(), live = q.match;
      const mid = n ? `<div class="nx"><div class="hs">${helm(n.away)}<i>@</i>${helm(n.home, 1)}</div><div><h3>${n.label}: ${n.neutral || n.home === c.t ? "gegen " + SE.the(n.opp) : SE.at(n.opp)}</h3><p>${n.date ? new Date(n.date + "T12:00Z").toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }) + ", " : ""}${n.city}, ${WX[n.wx]}${n.wx === "dome" ? "" : `, ${String(n.temp).replace("-", "−")} °C`}. ${O.name}: ${SE.rec(T[n.opp])}, ${L.squads[n.opp].find(r => r[4] === "QB")[1]}</p></div></div>
        <div class="acts"><button class="go" data-m="splay">${live ? "Weiterspielen" : "Spielen"}<small>${live ? `${q.match.score[c.t]}:${q.match.score[n.opp]}, ${q.match.q > 4 ? "Overtime" : q.match.q + ". Viertel"}` : n.po ? "Wer verliert, ist raus" : seat ? "Du callst jeden Spielzug" : "Du führst den Drive"}</small></button>${last && !n.po && !live ? `<button data-m="ssim">Simulieren<small>Siegchance ${Math.round(SE.chance(q, L, n, "sim") * 100)} %, Körper −4</small></button><button data-m="srest">Schonen<small>Siegchance ${Math.round(SE.chance(q, L, n, "rest") * 100)} %, Körper +12</small></button>` : ""}</div>`
        : `<div class="acts"><button class="go" data-m="${seat ? "boss" : "story"}">Neue Saison</button><button data-m="rank">Rangliste</button></div>`;
      const st = q.st, x = st.n ? (st.x - st.pro) / st.n : 0, my = SE.mine(L, c.t), row = i => { const g = L.games[i], h = g[3] === c.t, r = SE.result(q, L, i), a = r && r[h ? 1 : 0], b = r && r[h ? 0 : 1]; return `<li class="${r ? a > b ? "w" : a < b ? "l" : "" : i === n?.i ? "now" : ""}"><span>${g[0]}</span>${h ? "" : "@ "}${TEAM[h ? g[2] : g[3]].name}<b>${r ? `${a}:${b}` : "–"}</b></li>`; };
      return `<div class="mh"><button data-m="tomain" class="bk" aria-label="Zum Hauptmenü">◀</button>${helm(c.t)}<h2>${TEAM[c.t].name} ${c.y}<small>${SE.MODES[q.mode].name}, ${SE.hero(c.key, q.mode)}</small></h2><strong class="rec">${SE.rec(T[c.t])}</strong></div>
        <div class="news${q.champ ? " gold" : q.out === "FIRED" ? " bad" : ""}">${news.map(([h, d], i) => i ? `<p class="old">Zuvor: ${esc(h)}</p>` : `<b>${esc(h)}</b><p>${esc(d)}</p>`).join("")}${q.note && q.hist.length < 1 ? `<p class="old">${esc(q.note)}</p>` : ""}</div>
        <div class="form"><span>${SE.MODES[q.mode].form}</span><i><u style="width:${q.f}%"></u></i><b>${q.f}</b><small>${seat ? `Siege und erfüllte Forderungen helfen. Bei null bist du gefeuert, ab ${SE.SAFE} hältst du den Job auch ohne Playoffs.` : last ? "Kostet Kraft, Präzision und Tempo, wenn er sinkt. Sacks und Läufe zehren." : "Siege und gute Pässe: Du wirst sicherer, der Coach lässt mehr werfen."}</small></div>
        ${q.goal ? `<div class="goal"><span>Forderung des Owners</span><b>${esc(q.goal.text)}</b></div>` : ""}
        ${mid}
        ${st.g ? `<p class="when">Deine Saison: ${st.g} ${st.g === 1 ? "Spiel" : "Spiele"}, ${st.cmp}/${st.att}, ${st.yds} Yards, ${st.td} TD, ${st.int} INT, ${(x < 0 ? "−" : "+") + Math.abs(x).toFixed(2).replace(".", ",")} EPA ${seat ? "pro Play zum Vorschlag des Coordinators" : "zum Original"}</p>` : ""}
        <div class="two2">${q.po ? `<div><h3>Playoffs</h3><div class="br">${["WC", "DIV", "CON", "SB"].map(r => { const l = q.po.games.filter(g => g.r === r); return l.length ? `<h4>${SE.ROUND[r]}</h4>${l.map(g => `<div class="${g.home === c.t || g.away === c.t ? "me" : ""}">${[[g.away, 0], [g.home, 1]].map(([t, k]) => `<span class="${g.s && g.s[k] > g.s[1 - k] ? "w" : ""}">${q.po[SE.conf(t)].indexOf(t) + 1} ${TEAM[t].name}<b>${g.s ? g.s[k] : ""}</b></span>`).join("")}</div>`).join("")}` : ""; }).reverse().join("")}</div></div>` : ""}
          <div><h3>Playoff-Rennen ${cf}</h3><ol class="st">${seeds.slice(0, 12).map(s => `<li class="${s.t === c.t ? "me" : ""}${s.seed === L.seeds ? " cut" : ""}"><span>${s.seed}</span><i style="background:${TEAM[s.t].chip}"></i>${TEAM[s.t].name}${s.div ? "<em>Div.</em>" : ""}<b>${SE.rec(s)}</b></li>`).join("")}</ol><p class="old">Die ersten ${L.seeds} kommen weiter. Tiebreaker vereinfacht.</p></div>
          <div><h3>Spielplan</h3><ol class="st pl">${my.map(row).join("")}</ol></div></div>
        <div class="foot2"><button data-m="ssquad">Kader</button><button data-m="settings">Einstellungen</button>${n ? `<button data-m="sdrop" class="low">Saison abbrechen</button>` : ""}</div>`;
    },
    ssquad() { return head("Kader") + `<div class="scroll">${api.squad("season")}</div>`; },
    squad() { return head("Kader") + `<div class="scroll">${api.squad(pick.gid)}</div>`; },
    duel() { return head("Duell-Serien") + `<p>Echte Snaps aus Chiefs @ Patriots, ohne Attribute und Wetter. Nur der erste Versuch je Snap zählt.</p><nav class="list">${api.series().map(s => `<button data-serie="${s.n}">Serie ${s.n}<small>${s.done} von ${s.all} Snaps${s.done ? `, ${s.d} zum Profi` : ""}</small></button>`).join("")}</nav>`; },
    settings() {
      const s = api.settings(), row = (t, note, k, l) => `<div class="sr"><div><h3>${t}</h3><small>${note}</small></div>${seg(k, s[k], l)}</div>`;
      return head("Einstellungen") + row("Tempo", "Zeitlupe zählt nicht für die Rangliste", "tempo", [[1, "Echtzeit"], [.5, "Zeitlupe"]])
        + row("Catch-Kamera", "Zoomt beim Fang aus dem Helm heran", "cam", [[1, "An"], [0, "Aus"]]) + row("Facemask", "Gitter vor dem Bild", "mask", [[1, "Voll"], [.45, "Dezent"], [0, "Aus"]])
        + row("Pixelgröße", "Kleiner zeigt mehr Details", "px", [[2, "Fein"], [3, "Klassisch"], [4, "Grob"]]) + row("Schatten und Gras", "Aus läuft auf schwachen Geräten flüssiger", "hq", [[1, "An"], [0, "Aus"]]);
    },
    help() {
      return head("So geht’s") + `<dl class="help"><dt>Huddle</dt><dd>Der Coach sagt den Spielzug an. „Break“ nimmt ihn an, „Audible“ zeigt einen anderen.</dd><dt>Vor dem Snap</dt><dd>Schau dich um: Bild ziehen, Joystick oder WASD. Wen du ansiehst, dessen Attribute siehst du.</dd><dt>Pass</dt><dd>Receiver antippen oder seine Zahl drücken. X wirft den Ball weg. Der Ball geht automatisch in den Lauf.</dd><dt>Laufen</dt><dd>Joystick oder WASD, auch über die Line of Scrimmage.</dd><dt>Coach</dt><dd>Wähl Kategorie und Spielzug, dann „Ansagen“. ★ ist der Vorschlag des Coordinators. Wer immer dasselbe callt, wird ausgerechnet. In der Defense sagst du die Taktik an, bevor du den Spielzug kennst. V wechselt zwischen Seitenlinie und Booth.</dd><dt>Tasten</dt><dd>Leertaste: Break, Snap, weiter. Esc: Pause.</dd></dl><button data-m="info">Wie wird bewertet?</button>`;
    },
    players() {
      return head("Spieler") + `<nav class="list">${api.players().map(p => `<button data-player="${esc(p.id)}" aria-pressed="${p === api.me()}">${esc(p.name)}<small>${(p.g || []).length} Spiele, ${Object.keys(p.r).length} Duell-Snaps</small></button>`).join("")}</nav>
        <form class="add"><input maxlength="20" placeholder="Neuer Name" aria-label="Name des neuen Spielers"><button>Anlegen</button></form><button data-m="del" class="low">${esc(api.me().name)} löschen</button>`;
    },
    pause() { return `<div class="mh"><h2>Pause</h2></div><nav class="list"><button data-m="close" class="go">Weiter</button><button data-m="settings">Einstellungen</button><button data-m="help">So geht’s</button>${api.inSeason() ? `<button data-m="tohub">Saisonzentrale<small>Spielstand vor diesem Spielzug bleibt gespeichert</small></button>` : ""}<button data-m="home">Hauptmenü<small>${api.duel() ? "Gewertete Snaps bleiben gespeichert" : "Spielstand vor diesem Spielzug bleibt gespeichert"}</small></button>${api.duel() || api.inSeason() ? "" : `<button data-m="quit" class="low">Spiel aufgeben</button>`}</nav>`; },
  };
  function draw(focus) {
    el.hidden = !screen; el.dataset.s = screen || ""; if (!screen) return;
    const y = el.firstElementChild?.scrollTop || 0; el.innerHTML = `<div class="mb">${S[screen]()}${msg ? `<p class="when" role="alert">${esc(msg)}</p>` : ""}</div>`; msg = "";
    for (const c of el.querySelectorAll("canvas.helm")) helmet(c, c.dataset.h, "flip" in c.dataset);
    if (focus) el.querySelector(focus)?.focus({ preventScroll: true }); else el.querySelector(".go,.list button,.bk")?.focus({ preventScroll: true, focusVisible: false });
    el.firstElementChild.scrollTop = focus ? y : 0;
  }
  const open = s => { if (s === "title" || s === "pause") back = []; else if (screen) back.push(screen); screen = s; draw(); };
  const close = () => { screen = null; back = []; draw(); };
  function goBack() { if (screen === "pause") return api.resume(); if (screen === "hub") return api.home(); if (!back.length) return; screen = back.pop(); draw(); }
  let sure = 0; const twice = (b, t) => { if (Date.now() - sure < 4000 && b.dataset.sure) { sure = 0; return true; } sure = Date.now(); b.dataset.sure = 1; b.textContent = t; return false; };
  el.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
    if (d.gid) { pick = { ...pick, gid: d.gid, team: null, wx: "" }; api.preview(pick); return draw(`[data-gid="${d.gid}"]`); }
    if (d.team) { pick.team = d.team; api.preview(pick); return draw(`[data-team="${d.team}"]`); }
    if (d.mode) { sp.mode = d.mode; sp.key = null; return open("club"); }
    if (d.club) { sp.key = d.club; return draw(`[data-club="${d.club}"]`); }
    if (d.set === "slen") { sp.len = +d.v; return draw(`[data-set="slen"][data-v="${d.v}"]`); }
    if (d.set) { if (screen === "new") { pick[d.set] = d.set === "len" ? +d.v : d.v; if (d.set === "wx") api.preview(pick); } else api.set(d.set, +d.v); return draw(`[data-set="${d.set}"][data-v="${d.v}"]`); }
    if (d.serie) { close(); return api.startDuel(+d.serie); }
    if (d.player) { api.choose(d.player); return draw(`[data-player="${CSS.escape(d.player)}"]`); }
    const m = d.m;
    if (m === "back") goBack();
    else if (m === "resume") { close(); api.continueGame(); }
    else if (m === "kickoff") { close(); api.newGame(pick); }
    else if (m === "season") { if (api.season("season")) { close(); api.openSeason(); } else open("story"); }
    else if (m === "coach") { if (api.season("coach")) { close(); api.openSeason(); } else open("boss"); }
    else if (m === "begin") { close(); api.startSeason(sp.key, sp.mode, sp.len); }
    else if (m === "splay") { close(); api.playSeason(); }
    else if (m === "ssim" || m === "srest") { api.simSeason(m === "ssim" ? "sim" : "rest"); draw(`[data-m=${m}]`); el.querySelector(":focus") || el.querySelector(".go")?.focus({ preventScroll: true }); }
    else if (m === "tohub") { close(); api.openSeason(); }
    else if (m === "tomain") api.home();
    else if (m === "sdrop") { if (twice(b, "Wirklich abbrechen?")) api.dropSeason(); }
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
  return { open, close, note: t => { msg = t; draw(); }, back: goBack, get screen() { return screen; }, redraw: () => draw() };
}
