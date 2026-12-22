// First-Person-Ansicht: Stadion, Spieler und Ball in three.js. 1 Einheit = 1 Yard.
// Feld (x nach vorn, y nach links) -> Welt: X = rechts, Y = hoch, -Z = nach vorn.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { WIDTH } from "./engine.js";

const wx = y => WIDTH / 2 - y, wz = x => -x;
const EYE = 2.05, MAXYAW = 1.05;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const col = c => new THREE.Color(c);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const turn = (a, b, k, dt) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * (1 - Math.exp(-k * dt));

// Mehrere eingefärbte Grundkörper zu einem Mesh: ein Draw Call je Körperteil
function merge(parts) {
  const P = [], N = [], C = [], I = [];
  for (const [geo, color, [x, y, z], [sx, sy, sz] = [1, 1, 1], [rx, ry, rz] = [0, 0, 0]] of parts) {
    geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
    const base = P.length / 3, p = geo.attributes.position, n = geo.attributes.normal, c = col(color);
    for (let i = 0; i < p.count; i++) { P.push(p.getX(i), p.getY(i), p.getZ(i)); N.push(n.getX(i), n.getY(i), n.getZ(i)); C.push(c.r, c.g, c.b); }
    for (const i of geo.index.array) I.push(base + i);
    geo.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
  return g;
}
const ball = (r, w = 14, h = 10) => new THREE.SphereGeometry(r, w, h);
const caps = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);
const SKIN = ["#8a5a3c", "#5f3b26", "#c58f6b", "#70462e"];
const PANTS = { NE: "#c3cad1", KC: "#d5152f" };

// Figur blickt nach -Z, Füße bei y = 0
function bodyGeo(team, c) {
  return merge([
    [caps(.23, .34), c.shirt, [0, 1.22, 0], [1.05, 1, .78]],
    [caps(.2, .52), c.shirt, [0, 1.5, 0], [1, 1, .95], [0, 0, Math.PI / 2]],                 // Schulterpolster
    [caps(.2, .12), PANTS[team], [0, .92, 0], [1.08, 1, .85]],
    [ball(.2), c.helm, [0, 1.87, .01], [.92, 1.02, 1.12]],
    [ball(.2), c.shirt, [0, 1.873, .01], [.16, 1.045, 1.145]],
    [ball(.13), "#3a2618", [0, 1.83, -.12], [1, 1, .7]],
    ...[1.76, 1.83].map(y => [new THREE.TorusGeometry(.17, .014, 5, 12, Math.PI), "#e8e8e8", [0, y, -.08], [1, 1, 1], [-Math.PI / 2, 0, 0]]),
  ]);
}
const legGeo = (team, c) => merge([
  [caps(.115, .3), PANTS[team], [0, -.2, 0]], [caps(.085, .26), c.trim, [0, -.62, .02]],
  [new THREE.BoxGeometry(.15, .1, .34), "#f2f2f2", [0, -.85, -.06]]]);
const armGeo = (c, skin) => merge([
  [caps(.095, .16), c.shirt, [0, -.1, 0]], [new THREE.TorusGeometry(.088, .02, 6, 14), c.trim, [0, -.2, 0], [1, 1, 1], [Math.PI / 2, 0, 0]], [caps(.07, .3), skin, [0, -.38, -.03], [1, 1, 1], [.15, 0, 0]], [ball(.085, 8, 6), "#f2f2f2", [0, -.62, -.07]]]);

function canvasTex(w, h, fn) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; fn(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function footballGeo() {
  const pts = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI; pts.push(new THREE.Vector2(.095 * Math.sin(a) ** .85 + .0001, -.155 * Math.cos(a))); }
  const g = new THREE.LatheGeometry(pts, 14);
  return merge([[g, "#7a3b1a", [0, 0, 0]], [new THREE.TorusGeometry(.062, .009, 5, 16), "#fff", [0, .1, 0], [1, 1, 1], [Math.PI / 2, 0, 0]],
    [new THREE.TorusGeometry(.062, .009, 5, 16), "#fff", [0, -.1, 0], [1, 1, 1], [Math.PI / 2, 0, 0]], [new THREE.BoxGeometry(.012, .1, .012), "#fff", [0, 0, .095]]]);
}

export function create(canvas, TEAM, paint) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(70, 1, .08, 400);
  cam.rotation.order = "YXZ"; scene.add(cam);
  scene.background = canvasTex(4, 256, (g, w, h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, "#050b1c"); q.addColorStop(.6, "#1c3154"); q.addColorStop(1, "#40577a"); g.fillStyle = q; g.fillRect(0, 0, w, h); });
  scene.fog = new THREE.Fog("#2a4060", 70, 230);
  scene.add(new THREE.HemisphereLight("#dfe9ff", "#3d6b45", 1.7));
  const sun = new THREE.DirectionalLight("#fff6e0", 2); sun.position.set(-30, 60, 25); scene.add(sun);
  const lam = o => new THREE.MeshLambertMaterial(o), skinMat = lam({ vertexColors: true });

  // ---- Feld ----
  const fieldMat = new THREE.MeshLambertMaterial(), turf = new Map();
  const maxTex = Math.min(4096, R.capabilities.maxTextureSize);
  function fieldTex(off, deff) {
    if (!turf.has(off)) {
      const k = maxTex / 120, t = canvasTex(Math.round(WIDTH * k), maxTex, (g, w, h) => {
        paint(g, k, y => w - y * k, x => h - x * k, off, deff);
        for (let i = 0; i < 26000; i++) { g.fillStyle = i % 2 ? "#0d3f1c30" : "#7fc98a22"; g.fillRect(Math.random() * w, Math.random() * h, 2, 5); }
      });
      t.anisotropy = R.capabilities.getMaxAnisotropy(); turf.set(off, t);
    }
    return turf.get(off);
  }
  const flat = (w, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); scene.add(m); return m; };
  flat(120, 190, lam({ color: "#1b5a2e" }), 0, -.05, -60);
  flat(WIDTH, 120, fieldMat, 0, 0, -60);
  for (const s of [-1, 1]) flat(2, 120, lam({ color: "#f4f4f4" }), s * (WIDTH / 2 + 1), .005, -60);
  const strip = c => { const m = flat(WIDTH, .22, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .85 }), 0, .015, 0); return m; };
  const losLine = strip("#2f7bff"), ytgLine = strip("#ffd21f");

  // ---- Stadion ----
  const crowd = canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = "#101a2b"; g.fillRect(0, 0, w, h);
    const cs = ["#14284b", "#c8102e", "#d9dde2", "#24406f", "#8d99a8", "#5b3a28", "#b98563"];
    for (let y = 4; y < h; y += 8) for (let x = (y / 8 % 2) * 3; x < w; x += 6) if (Math.random() < .9) {
      g.fillStyle = cs[Math.floor(Math.random() * 5)]; g.fillRect(x, y + 2, 5, 6); g.fillStyle = cs[5 + Math.floor(Math.random() * 2)]; g.fillRect(x + 1, y - 1, 3, 3);
    }
  });
  crowd.wrapS = crowd.wrapT = THREE.RepeatWrapping;
  const stand = (len, x, z, ry) => {
    const o = new THREE.Group(); o.position.set(x, 0, z); o.rotation.y = ry; scene.add(o);
    for (const [y, d, z0, a] of [[1.4, 24, 0, .5], [15.5, 26, -24, .68]]) {
      const t = crowd.clone(); t.repeat.set(len / 26, d / 13); t.needsUpdate = true;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, d), lam({ map: t, emissive: "#30343c" })), g = new THREE.Group();
      m.position.y = d / 2; g.add(m); g.position.set(0, y, z0); g.rotation.x = -(Math.PI / 2 - a); o.add(g);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(len, y > 5 ? 2.2 : 1.5, .3), lam({ color: y > 5 ? "#c8102e" : "#14284b" })); wall.position.set(0, y - .7, z0 + .2); o.add(wall);
    }
  };
  stand(150, -37, -60, Math.PI / 2); stand(150, 37, -60, -Math.PI / 2); stand(76, 0, -134, 0); stand(76, 0, 14, Math.PI);
  const glow = new THREE.MeshBasicMaterial({ color: "#fffbe8", fog: false }), steel = lam({ color: "#7d8894" });
  const halo = new THREE.SpriteMaterial({ map: canvasTex(64, 64, g => { const q = g.createRadialGradient(32, 32, 2, 32, 32, 32); q.addColorStop(0, "#fff8dcc0"); q.addColorStop(1, "#fff8dc00"); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }), blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  for (const x of [-68, 68]) for (const z of [15, -60, -135]) {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(.5, .8, 46), steel); p.position.set(x, 23, z); scene.add(p);
    const b = new THREE.Mesh(new THREE.BoxGeometry(12, 5, .6), glow); b.position.set(x * .98, 47, z); b.lookAt(0, 0, -60); scene.add(b);
    const s = new THREE.Sprite(halo); s.position.copy(b.position); s.scale.setScalar(34); scene.add(s);
  }
  const post = lam({ color: "#ffd21f", emissive: "#5a4800" });
  for (const z of [0, -120]) {
    const rod = (r, h, x, y, rz = 0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), post); m.position.set(x, y, z); m.rotation.z = rz; scene.add(m); };
    rod(.16, 3.4, 0, 1.7); rod(.1, 6.2, 0, 3.4, Math.PI / 2); rod(.08, 11, -3.1, 8.8); rod(.08, 11, 3.1, 8.8);
  }

  // ---- Spieler ----
  const geos = {}, numbers = new Map();
  for (const t in TEAM) geos[t] = { body: bodyGeo(t, TEAM[t]), leg: legGeo(t, TEAM[t]), arm: SKIN.map(s => armGeo(TEAM[t], s)) };
  const numGeo = new THREE.PlaneGeometry(.44, .36), shadowGeo = new THREE.CircleGeometry(.62, 20);
  const shadowMat = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, g => { const q = g.createRadialGradient(32, 32, 4, 32, 32, 32); q.addColorStop(0, "#000000b0"); q.addColorStop(1, "#00000000"); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }), transparent: true, depthWrite: false });
  function numMat(team, n) {
    const k = team + n;
    if (!numbers.has(k)) numbers.set(k, lam({ transparent: true, map: canvasTex(128, 104, (g, w, h) => { g.font = "700 104px Saira Condensed, Arial Narrow, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 8; g.strokeStyle = team === "KC" ? "#ffd21f" : "#c8102e"; g.strokeText(n, w / 2, h / 2 + 6); g.fillStyle = TEAM[team].num; g.fillText(n, w / 2, h / 2 + 6); }) }));
    return numbers.get(k);
  }
  function figure(p, team) {
    const root = new THREE.Group(), up = new THREE.Group(), G = geos[team]; root.add(up);
    const mesh = (g, x, y, z = 0) => { const m = new THREE.Mesh(g, skinMat); m.position.set(x, y, z); return m; };
    up.add(mesh(G.body, 0, 0));
    const arm = G.arm[p.num % SKIN.length], f = { p, root, up, la: mesh(arm, -.5, 1.5), ra: mesh(arm, .5, 1.5), ll: mesh(G.leg, -.15, .92), rl: mesh(G.leg, .15, .92), team, ph: p.num, yaw: p.role === "D" ? Math.PI : 0, sp: 0 };
    up.add(f.la, f.ra); root.add(f.ll, f.rl);
    for (const s of [1, -1]) { const m = new THREE.Mesh(numGeo, numMat(team, p.num)); m.position.set(0, 1.27, s * .215); if (s < 0) m.rotation.y = Math.PI; up.add(m); }
    const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = .02; root.add(sh);
    const big = /^(T|G|C|DT|NT|DE)$/.test(p.pos) ? 1.12 : /TE|LB|FB/.test(p.pos) ? 1.08 : 1; root.scale.set(big, big > 1.1 ? 1.04 : 1, big);
    return f;
  }

  // ---- Ball und eigene Hände ----
  const ballM = new THREE.Mesh(footballGeo(), skinMat); scene.add(ballM);
  const hands = new THREE.Group(); cam.add(hands);
  const handBall = new THREE.Mesh(ballM.geometry, skinMat); handBall.rotation.set(.25, .2, Math.PI / 2 - .25); handBall.position.set(.01, .04, -.02); handBall.scale.setScalar(.72);
  let sleeves = null;
  function makeHands(team) {
    if (sleeves) { hands.remove(sleeves); sleeves.userData.geo.forEach(g => g.dispose()); }
    sleeves = new THREE.Group(); sleeves.userData.geo = [];
    const c = TEAM[team], side = s => {
      const g = merge([[caps(.055, .34), "#c58f6b", [s * .16, -.14, .2], [1, 1, 1], [1.05, 0, s * .45]], [caps(.085, .2), c.shirt, [s * .27, -.3, .42], [1, 1, 1], [1.05, 0, s * .45]],
        [ball(.06, 12, 8), "#c58f6b", [s * .1, .0, .02], [1, .8, 1.15]], ...[0, 1, 2, 3].map(i => [caps(.016, .07), "#c58f6b", [s * (.075 - i * .004), .055 - i * .022, -.055 - (i % 2) * .008], [1, 1, 1], [0, 0, s * 1.2]])]);
      sleeves.userData.geo.push(g); const m = new THREE.Mesh(g, skinMat); sleeves.add(m); return m;
    };
    hands.userData.l = side(-1); hands.userData.r = side(1); hands.add(sleeves);
  }
  hands.add(handBall);

  let S = null, rest = 0, figs = [], yaw = 0, pitch = 0, last = 0, W = 1, H = 1, bob = 0, prev = null, spin = 0;
  const v = new THREE.Vector3(), prevBall = new THREE.Vector3(), up3 = new THREE.Vector3(0, 1, 0);
  function load(s) {
    for (const f of figs) scene.remove(f.root);
    S = s; figs = s.players.filter(p => p.role !== "Q").map(p => figure(p, p.role === "D" ? s.deff : s.off));
    for (const f of figs) scene.add(f.root);
    fieldMat.map = fieldTex(s.off, s.deff); fieldMat.needsUpdate = true;
    losLine.position.z = wz(s.los); ytgLine.position.z = wz(s.los + s.ytg); ytgLine.visible = s.ytg < s.yl;
    makeHands(s.off); prev = null; pitch = 0; last = 0;
    // Grundblick leicht zur Seite mit mehr Receivern
    const q = s.qbp.path[s.rel], a = s.recv.map(p => { const c = p.path[Math.min(s.rel, s.snap + 15)]; return Math.atan2(c.y - q.y, Math.max(4, c.x - q.x)); });
    rest = Math.max(-.4, Math.min(.4, a.reduce((x, y) => x + y, 0) / (a.length || 1) * .8)); yaw = rest;
  }
  function size(w, h) {
    W = w; H = h; R.setPixelRatio(Math.min(devicePixelRatio || 1, w < 600 ? 2 : 1.75)); R.setSize(w, h, false);
    const a = w / h, hf = (a < 1 ? 76 : 88) * Math.PI / 180; cam.aspect = a; cam.fov = Math.min(88, 2 * Math.atan(Math.tan(hf / 2) / a) * 180 / Math.PI); cam.updateProjectionMatrix();
  }

  function pose(f, q, c, dt, o) {
    const { p } = f, dx = f.x === undefined ? 0 : c.x - f.x, dy = f.x === undefined ? 0 : c.y - f.y, d = Math.hypot(dx, dy);
    f.x = c.x; f.y = c.y;
    if (dt > 0 && d < 2) f.sp = damp(f.sp, d / dt, 10, dt);
    f.ph += d * 2.5;
    const toQ = Math.atan2(wx(q.y) - wx(c.y), wz(q.x) - wz(c.x)) + Math.PI;     // Blick nach -Z bei 0
    const run = Math.atan2(-dy, -dx) + Math.PI;
    let want = p.role === "D" ? (f.sp > 4.2 && !p.rush ? null : toQ) : p.role === "R" && f.sp > 1.5 && o.T > 0 ? null : p.role === "R" && o.T > .3 ? toQ : 0;
    if (want === null) want = d > .002 ? Math.atan2(dy, dx) : f.yaw;
    f.yaw = turn(f.yaw, want, 9, dt || .016);
    f.root.position.set(wx(c.y), 0, wz(c.x)); f.root.rotation.y = f.yaw;
    const line = p.role === "L" || p.rush, set = o.T < 0 && line, amp = Math.min(1, f.sp / 7), s = Math.sin(f.ph);
    f.crouch = damp(f.crouch ?? (set ? 1 : 0), set ? 1 : line ? .25 : o.T < 0 ? .15 : 0, 12, dt || 1);
    const k = f.crouch; f.up.position.set(0, -.28 * k, .28 * k); f.up.rotation.x = -.75 * k - .22 * amp;
    f.ll.position.y = f.rl.position.y = .92 - .16 * k;
    f.ll.rotation.x = s * 1.05 * amp + k * .5; f.rl.rotation.x = -s * 1.05 * amp - k * .35;
    const reach = o.target === p && o.near, block = line && o.T > .15 && c !== q;
    const A = reach ? 2.6 : block ? 1.35 : set ? .8 : .25, sw = reach || block ? .12 : 1.1 * amp;
    f.la.rotation.x = damp(f.la.rotation.x, A - s * sw, 14, dt || 1); f.ra.rotation.x = damp(f.ra.rotation.x, A + s * sw, 14, dt || 1);
    f.la.rotation.z = -.18; f.ra.rotation.z = .18;
  }

  function render(o) {
    const now = performance.now(), dt = last ? Math.min(.05, (now - last) / 1000) : 0; last = now;
    const q = o.at(S.qbp), sp = prev && dt ? Math.hypot(q.x - prev.x, q.y - prev.y) / dt : 0; prev = q;
    bob += sp * dt * 2.4;
    // Blick: Spieler dreht den Kopf, nach dem Wurf folgt er dem Ball
    let wy = rest - o.look * MAXYAW, wp = -.05;
    const flying = o.ball && o.thrown > .12 && o.phase !== "live" && o.phase !== "pre";
    if (flying) {
      const X = wx(o.ball.y) - wx(q.y), Z = wz(o.ball.x) - wz(q.x), D = Math.max(3, Math.hypot(X, Z));
      wy = Math.atan2(-X, -Z); wp = Math.max(-.2, Math.min(.35, Math.atan2(o.h - EYE, D) * .7));
    }
    yaw = turn(yaw, Math.max(-2.4, Math.min(2.4, wy)), flying ? 5 : 11, dt); pitch = damp(pitch, wp, 5, dt);
    const fall = o.sack && !calm ? Math.min(1, o.sinceEnd / 420) ** 2 : 0, sw = calm ? 0 : Math.min(1, sp / 4);
    cam.position.set(wx(q.y), EYE - fall * 1.6 + Math.abs(Math.sin(bob)) * .05 * sw, wz(q.x));
    cam.rotation.set(pitch + fall * .9, yaw, fall * .45);

    const near = o.ball && o.target && Math.hypot(o.at(o.target).x - o.ball.x, o.at(o.target).y - o.ball.y) < 6;
    for (const f of figs) pose(f, q, o.at(f.p), dt, { T: o.T, target: o.target, near });

    // Hände: halten den Ball unten im Bild, beim Wurf schwingt der rechte Arm durch
    const th = o.thrown >= 0 ? Math.min(1, o.thrown / .35) : 0, show = o.held || (o.thrown >= 0 && o.thrown < .35 && o.phase !== "pre") || (o.phase !== "pre" && o.T > .2 && o.T < .55);
    hands.visible = show && !fall; handBall.visible = o.held;
    hands.position.set(.1, -.36 - (o.held ? 0 : .06) + Math.sin(bob * 2) * .012 * sw, -.62); hands.scale.setScalar(.85);
    hands.userData.r.position.set(-.06 * th, Math.sin(th * Math.PI) * .5, -.45 * th); hands.userData.r.rotation.x = -th * 1.3; hands.userData.l.position.y = -th * .5;

    ballM.visible = !!o.ball && !o.held;
    if (o.ball) {
      v.set(wx(o.ball.y), Math.max(.1, o.h), wz(o.ball.x));
      const m = v.clone().sub(prevBall); spin += dt * 22;
      if (m.length() > .02 && m.length() < 5) { ballM.quaternion.setFromUnitVectors(up3, m.normalize()); ballM.rotateY(spin); }
      ballM.position.copy(v); prevBall.copy(v); ballM.scale.setScalar(1.25);
    }
    R.render(scene, cam);

    // Bildschirmposition je Receiver für die Schilder
    const tags = new Map();
    for (const p of S.recv) {
      const c = o.at(p); v.set(wx(c.y), 2.5, wz(c.x)).applyMatrix4(cam.matrixWorldInverse);
      const behind = v.z > -.3, sx0 = v.x; v.applyMatrix4(cam.projectionMatrix);
      const sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H, side = behind ? Math.sign(sx0) || 1 : sx < 16 ? -1 : sx > W - 16 ? 1 : 0;
      v.set(wx(c.y), 1, wz(c.x)).project(cam);
      tags.set(p.i, { sx, sy: Math.max(behind ? H * .45 : 90, Math.min(H - 210, behind ? H * .45 : sy - 12)), by: (1 - v.y) / 2 * H, side });
    }
    for (const s of [-1, 1]) [...tags.values()].filter(t => t.side === s).sort((a, b) => a.sy - b.sy).forEach((t, i) => { t.sy = H * .3 + i * 34; });
    return tags;
  }
  return { load, size, render, yaw: () => yaw };
}
