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
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const SKIN = ["#8a5a3c", "#5f3b26", "#c58f6b", "#70462e"];

// Klotzfigur mit großem Helm, blickt nach -Z, Füße bei y = 0
function bodyGeo(c) {
  const dark = "#1a120e";
  return merge([
    [box(.62, .5, .36), c.shirt, [0, 1.18, 0]],
    [box(1.02, .26, .44), c.shirt, [0, 1.42, 0]],                                             // Schulterpolster
    [box(1.04, .07, .46), c.trim, [0, 1.3, 0]],
    [box(.54, .2, .34), c.pants, [0, .87, 0]],
    [box(.5, .4, .54), c.helm, [0, 1.8, .03]], [box(.4, .1, .42), c.helm, [0, 2.04, .03]],       // Helm
    [box(.1, .09, .56), c.stripe || c.shirt, [0, 2.07, .03]],
    [box(.38, .22, .04), dark, [0, 1.76, -.25]], [box(.3, .12, .03), "#b07a55", [0, 1.7, -.262]],
    [box(.46, .045, .07), c.mask, [0, 1.72, -.3]], [box(.42, .045, .07), c.mask, [0, 1.62, -.3]], [box(.045, .16, .07), c.mask, [0, 1.66, -.31]],
  ]);
}
const legGeo = c => merge([
  [box(.24, .46, .26), c.pants, [0, -.2, 0]], [box(.19, .32, .2), c.trim, [0, -.58, .01]], [box(.21, .12, .36), "#f4f4f4", [0, -.8, -.06]]]);
const armGeo = (c, skin) => merge([
  [box(.21, .26, .24), c.shirt, [0, -.08, 0]], [box(.22, .06, .25), c.trim, [0, -.2, 0]], [box(.16, .34, .17), skin, [0, -.38, -.02]], [box(.19, .15, .19), "#f4f4f4", [0, -.6, -.04]]]);

function canvasTex(w, h, fn) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; fn(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const footballGeo = () => merge([[box(.13, .2, .13), "#8a4420", [0, 0, 0]], [box(.17, .11, .17), "#8a4420", [0, 0, 0]], [box(.07, .31, .07), "#6d3415", [0, 0, 0]],
  [box(.145, .025, .145), "#fff", [0, .085, 0]], [box(.145, .025, .145), "#fff", [0, -.085, 0]], [box(.03, .08, .02), "#fff", [0, 0, .09]]]);

// Nachbearbeitung: wenige Farbstufen mit Bayer-Raster und dunkle Kontur an Tiefensprüngen
const POST = {
  vertexShader: "varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }",
  fragmentShader: `varying vec2 u; uniform sampler2D img, dep; uniform vec2 px; uniform float n, f;
  float z(vec2 p){ float d = texture2D(dep, p).x; return n * f / (f - d * (f - n)); }
  float bayer(vec2 p){ vec2 a = floor(mod(p, 4.)); float x = a.x, y = a.y;
    float m = mod(x, 2.), k = mod(y, 2.), i = floor(x / 2.), j = floor(y / 2.);
    return (4. * (2. * mod(m + k, 2.) + k) + 2. * mod(i + j, 2.) + j) / 16.; }
  void main(){
    vec3 c = pow(clamp(texture2D(img, u).rgb, 0., 1.), vec3(1. / 2.2));
    float g = dot(c, vec3(.3, .59, .11)); c = clamp(mix(vec3(g), c, 1.3), 0., 1.);
    c = floor(c * 7. + .25 + bayer(gl_FragCoord.xy) * .5) / 7.;
    float d = z(u), e = max(max(z(u + vec2(px.x, 0.)), z(u - vec2(px.x, 0.))), max(z(u + vec2(0., px.y)), z(u - vec2(0., px.y))));
    if (d < 45. && e - d > .35 + d * .09) c *= .16;
    gl_FragColor = vec4(c, 1.);
  }`,
};

export function create(canvas, maskCv, TEAM, paint) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  R.outputColorSpace = THREE.LinearSRGBColorSpace;      // Umrechnung passiert in POST
  const rt = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
  const post2 = new THREE.ShaderMaterial({ ...POST, depthTest: false, uniforms: { img: { value: rt.texture }, dep: { value: rt.depthTexture }, px: { value: new THREE.Vector2() }, n: { value: .08 }, f: { value: 400 } } });
  const screen = new THREE.Scene(), flatCam = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), post2); quad.frustumCulled = false; screen.add(quad);
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(70, 1, .08, 400);
  cam.rotation.order = "YXZ"; scene.add(cam);
  const SKY = { clear: ["#050b1c", "#1c3154", "#40577a", 70, 230], cloud: ["#0d131f", "#2a3547", "#4b5a6e", 60, 210], rain: ["#0b1018", "#222c39", "#3c4856", 34, 150], snow: ["#1a2230", "#46526a", "#7f8ca3", 26, 135] }, skies = {};
  const sky = k => skies[k] ||= canvasTex(64, 128, (g, w, h) => {
    const q = g.createLinearGradient(0, 0, 0, h), c = SKY[k]; q.addColorStop(0, c[0]); q.addColorStop(.6, c[1]); q.addColorStop(1, c[2]); g.fillStyle = q; g.fillRect(0, 0, w, h);
  });
  scene.fog = new THREE.Fog("#2a4060", 70, 230);
  const hemi = new THREE.HemisphereLight("#dfe9ff", "#3d6b45", 1.7); scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff6e0", 2); sun.position.set(-30, 60, 25); scene.add(sun);
  const lam = o => new THREE.MeshLambertMaterial(o), skinMat = lam({ vertexColors: true });

  // ---- Feld ----
  const fieldMat = new THREE.MeshLambertMaterial(), turf = new Map();
  const maxTex = Math.min(2048, R.capabilities.maxTextureSize);
  function fieldTex(off, deff) {
    const id = off + deff + sky0.kind;
    if (!turf.has(id)) {
      const k = maxTex / 120, t = canvasTex(Math.round(WIDTH * k), maxTex, (g, w, h) => {
        paint(g, k, y => w - y * k, x => h - x * k, off, deff);
        for (let i = 0; i < 9000; i++) { g.fillStyle = i % 2 ? "#0d3f1c38" : "#9fe0a82a"; g.fillRect(Math.floor(Math.random() * w / 6) * 6, Math.floor(Math.random() * h / 6) * 6, 6, 6); }
        const blot = (n, f, r) => { for (let i = 0; i < n; i++) { const x = Math.random() * w, y = Math.random() * h, R = r * (.4 + Math.random()); g.fillStyle = f; for (let j = 0; j < R * R / 6; j++) g.fillRect(Math.floor((x + (Math.random() + Math.random() - 1) * R * 1.6) / 6) * 6, Math.floor((y + (Math.random() + Math.random() - 1) * R) / 6) * 6, 6, 6); } };
        if (sky0.kind === "snow") { blot(900, "#eef3fa55", 26); blot(260, "#ffffff90", 34); }       // Schnee liegt in Flecken, Linien bleiben lesbar
        if (sky0.kind === "rain") { g.fillStyle = "#04140c50"; g.fillRect(0, 0, w, h); blot(160, "#9db8c838", 24); }
      });
      t.anisotropy = R.capabilities.getMaxAnisotropy(); if (turf.size > 5) { const [k, o] = turf.entries().next().value; o.dispose(); turf.delete(k); }
      turf.set(id, t);
    }
    return turf.get(id);
  }
  const flat = (w, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); scene.add(m); return m; };
  const around = lam({ color: "#1b5a2e" }); flat(120, 190, around, 0, -.05, -60);
  flat(WIDTH, 120, fieldMat, 0, 0, -60);
  for (const s of [-1, 1]) flat(2, 120, lam({ color: "#f4f4f4" }), s * (WIDTH / 2 + 1), .005, -60);
  const strip = c => { const m = flat(WIDTH, .22, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .85 }), 0, .015, 0); return m; };
  const losLine = strip("#2f7bff"), ytgLine = strip("#ffd21f");

  // ---- Stadion ----
  const crowdMaps = [], walls = [];
  const people = ([a, b, c]) => (g, w, h) => {
    g.fillStyle = "#101a2b"; g.fillRect(0, 0, w, h);
    const cs = [a, b, c, a, "#8d99a8", "#5b3a28", "#b98563"];
    for (let y = 0; y < h; y += 16) for (let x = (y / 16 % 2) * 6; x < w; x += 12) if (Math.random() < .9) {
      g.fillStyle = cs[Math.floor(Math.random() * 5)]; g.fillRect(x, y + 6, 10, 9); g.fillStyle = cs[5 + Math.floor(Math.random() * 2)]; g.fillRect(x + 2, y, 6, 6);
    }
  };
  const crowd = canvasTex(512, 256, people(["#14284b", "#c8102e", "#d9dde2"]));
  crowd.wrapS = crowd.wrapT = THREE.RepeatWrapping;
  const stand = (len, x, z, ry) => {
    const o = new THREE.Group(); o.position.set(x, 0, z); o.rotation.y = ry; scene.add(o);
    for (const [y, d, z0, a] of [[1.4, 24, 0, .5], [15.5, 26, -24, .68]]) {
      const t = crowd.clone(); t.repeat.set(len / 26, d / 13); t.needsUpdate = true; crowdMaps.push(t);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, d), lam({ map: t, emissive: "#30343c" })), g = new THREE.Group();
      m.position.y = d / 2; g.add(m); g.position.set(0, y, z0); g.rotation.x = -(Math.PI / 2 - a); o.add(g);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(len, y > 5 ? 2.2 : 1.5, .3), lam({ color: y > 5 ? "#c8102e" : "#14284b" })); walls.push([wall.material, +(y > 5)]); wall.position.set(0, y - .7, z0 + .2); o.add(wall);
    }
  };
  stand(150, -37, -60, Math.PI / 2); stand(150, 37, -60, -Math.PI / 2); stand(76, 0, -134, 0); stand(76, 0, 14, Math.PI);
  const glow = new THREE.MeshBasicMaterial({ color: "#fffbe8", fog: false }), steel = lam({ color: "#7d8894" });
  const halo = new THREE.SpriteMaterial({ map: canvasTex(64, 64, g => { const q = g.createRadialGradient(32, 32, 2, 32, 32, 32); q.addColorStop(0, "#fff8dcc0"); q.addColorStop(1, "#fff8dc00"); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }), blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  for (const x of [-68, 68]) for (const z of [15, -60, -135]) {
    const p = new THREE.Mesh(box(1.3, 46, 1.3), steel); p.position.set(x, 23, z); scene.add(p);
    const b = new THREE.Mesh(new THREE.BoxGeometry(12, 5, .6), glow); b.position.set(x * .98, 47, z); b.lookAt(0, 0, -60); scene.add(b);
    const s = new THREE.Sprite(halo); s.position.copy(b.position); s.scale.setScalar(34); scene.add(s);
  }
  const post = lam({ color: "#ffd21f", emissive: "#5a4800" });
  for (const z of [0, -120]) {
    const rod = (r, h, x, y, rz = 0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), post); m.position.set(x, y, z); m.rotation.z = rz; scene.add(m); };
    rod(.16, 3.4, 0, 1.7); rod(.1, 6.2, 0, 3.4, Math.PI / 2); rod(.08, 11, -3.1, 8.8); rod(.08, 11, 3.1, 8.8);
  }

  // ---- Wetter ----
  // Tropfen und Flocken leben in einem Kasten um die Kamera und werden an den Rändern umgesetzt
  const sky0 = { kind: "clear", cold: false }, N = matchMedia("(max-width: 600px)").matches ? 500 : 900, BX = 26, BY = 13, seeds = Float32Array.from({ length: N * 4 }, Math.random);
  const rainGeo = new THREE.BufferGeometry(), snowGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 6), 3)); snowGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: "#b9cfe6", transparent: true, opacity: .6, fog: false, depthWrite: false }));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: "#ffffff", size: .13, fog: false, transparent: true, depthWrite: false }));
  const splash = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(new Float32Array(240), 3)), new THREE.PointsMaterial({ color: "#cfe0f0", size: .09, depthWrite: false }));
  for (const o of [rain, snow, splash]) { o.frustumCulled = false; o.visible = false; scene.add(o); }
  const cloudMat = new THREE.MeshBasicMaterial({ color: "#6d7a8e", fog: false, transparent: true, opacity: .75 }), clouds = new THREE.Group(); scene.add(clouds);
  for (let i = 0; i < 11; i++) {                 // Klotzwolken ziehen über das Stadion
    const c = new THREE.Group(), n = 3 + i % 3; for (let j = 0; j < n; j++) { const m = new THREE.Mesh(box(18 + (i * 7 + j * 11) % 16, 4 + (i + j) % 3 * 2, 10), cloudMat); m.position.set(j * 13 - n * 6, (j % 2) * 3, (j % 3) * 4); c.add(m); }
    c.position.set((i * 67) % 320 - 160, 62 + (i * 13) % 26, 60 - (i * 41) % 290); clouds.add(c);
  }
  const breathTex = canvasTex(16, 16, g => { g.fillStyle = "#ffffff"; for (const [x, y, w] of [[4, 5, 8], [2, 7, 12], [5, 3, 5], [6, 11, 6]]) g.fillRect(x, y, w, 3); });
  const puffs = Array.from({ length: 14 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: breathTex, transparent: true, opacity: 0, depthWrite: false })); s.visible = false; scene.add(s); return s; });
  function venue(V, kind) {
    sky0.kind = kind; sky0.cold = V.temp < 3 || kind === "snow";
    const c = SKY[kind]; scene.background = sky(kind); scene.fog = new THREE.Fog(c[2], c[3], c[4]);
    hemi.intensity = kind === "snow" ? 1.9 : kind === "rain" ? 1.35 : 1.7; sun.intensity = { clear: 2, cloud: 1.6, rain: 1.2, snow: 1.5 }[kind];
    rain.visible = splash.visible = kind === "rain"; snow.visible = kind === "snow"; clouds.visible = kind !== "clear"; cloudMat.color.set(kind === "snow" ? "#8b97aa" : kind === "rain" ? "#3d4755" : "#6d7a8e");
    around.color.set(kind === "snow" ? "#b9c6cf" : kind === "rain" ? "#123f20" : "#1b5a2e");
    if (crowd.userData.home !== V.home) { crowd.userData.home = V.home; people(V.crowd)(crowd.image.getContext("2d"), 512, 256); for (const t of [crowd, ...crowdMaps]) t.needsUpdate = true; for (const [m, hi] of walls) m.color.set(V.crowd[hi]); }
  }
  const wrap = (v, c, s) => c + ((v - c) % s + s * 1.5) % s - s / 2;
  function weather(now, dt) {
    const t = calm ? now / 4000 : now / 1000, C = cam.position;
    if (rain.visible) {
      const p = rainGeo.attributes.position.array;
      for (let i = 0; i < N; i++) {
        const x = wrap(seeds[i * 4] * BX + t * 1.6, C.x, BX), z = wrap(seeds[i * 4 + 2] * BX, C.z, BX), y = BY - (seeds[i * 4 + 1] * BY + t * (15 + seeds[i * 4 + 3] * 5)) % BY, L = .38 + seeds[i * 4 + 3] * .3;
        p.set([x, y, z, x - .1 * L, y + L, z], i * 6);
      }
      rainGeo.attributes.position.needsUpdate = true;
      const q = splash.geometry.attributes.position.array; for (let i = 0; i < 80; i++) if (Math.random() < dt * 9 || !q[i * 3]) q.set([C.x + (Math.random() - .5) * 18, .05, C.z - Math.random() * 14 + 2], i * 3);
      splash.geometry.attributes.position.needsUpdate = true;
    }
    if (snow.visible) {
      const p = snowGeo.attributes.position.array;
      for (let i = 0; i < N; i++) {
        const a = seeds[i * 4 + 3] * 6.28, x = wrap(seeds[i * 4] * BX + t * .9 + Math.sin(t * .9 + a) * .6, C.x, BX), z = wrap(seeds[i * 4 + 2] * BX + Math.cos(t * .7 + a) * .5, C.z, BX);
        p.set([x, Math.hypot(x - C.x, z - C.z) < 2.2 ? -9 : BY - (seeds[i * 4 + 1] * BY + t * (1.1 + seeds[i * 4 + 3] * .9)) % BY, z], i * 3);
      }
      snowGeo.attributes.position.needsUpdate = true;
    }
    if (clouds.visible) clouds.position.x = (t * 1.1) % 60 - 30;
    // Atem in der Kälte: kleine Wolken vor den nächsten Helmen
    const near = sky0.cold ? figs.filter(f => f.root.visible).sort((a, b) => a.root.position.distanceToSquared(C) - b.root.position.distanceToSquared(C)) : [];
    puffs.forEach((s, i) => {
      const f = near[i]; s.visible = !!f; if (!f) return;
      const u = (t * .45 + f.p.num * .37) % 1, k = u < .55 ? u / .55 : 1, d = .42 + k * .45, y = 1.68 - .34 * (f.crouch || 0);
      s.position.set(f.root.position.x - Math.sin(f.yaw) * d, y + k * .22, f.root.position.z - Math.cos(f.yaw) * d); s.scale.setScalar(.12 + k * .34); s.material.opacity = u < .55 ? .55 * (1 - k) : 0;
    });
  }

  // ---- Spieler ----
  const geos = {}, numbers = new Map();
  for (const t in TEAM) geos[t] = { body: bodyGeo(TEAM[t]), leg: legGeo(TEAM[t]), arm: SKIN.map(s => armGeo(TEAM[t], s)) };
  const numGeo = new THREE.PlaneGeometry(.52, .44), shadowGeo = new THREE.CircleGeometry(.62, 20);
  const shadowMat = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, g => { const q = g.createRadialGradient(32, 32, 4, 32, 32, 32); q.addColorStop(0, "#000000b0"); q.addColorStop(1, "#00000000"); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }), transparent: true, depthWrite: false });
  function numMat(team, n) {
    const k = team + n;
    if (!numbers.has(k)) numbers.set(k, lam({ transparent: true, map: canvasTex(128, 104, (g, w, h) => { g.font = "124px \"Jersey 15\", monospace"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 8; g.strokeStyle = TEAM[team].edge; g.strokeText(n, w / 2, h / 2 + 6); g.fillStyle = TEAM[team].num; g.fillText(n, w / 2, h / 2 + 6); }) }));
    return numbers.get(k);
  }
  function figure(p, team) {
    const root = new THREE.Group(), up = new THREE.Group(), G = geos[team]; root.add(up);
    const mesh = (g, x, y, z = 0) => { const m = new THREE.Mesh(g, skinMat); m.position.set(x, y, z); return m; };
    up.add(mesh(G.body, 0, 0));
    const arm = G.arm[p.num % SKIN.length], f = { p, root, up, la: mesh(arm, -.55, 1.44), ra: mesh(arm, .55, 1.44), ll: mesh(G.leg, -.16, .86), rl: mesh(G.leg, .16, .86), team, ph: p.num, yaw: p.role === "D" ? Math.PI : 0, sp: 0 };
    up.add(f.la, f.ra); root.add(f.ll, f.rl);
    for (const s of [1, -1]) { const m = new THREE.Mesh(numGeo, numMat(team, p.num)); m.position.set(0, 1.2, s * .24); if (s < 0) m.rotation.y = Math.PI; up.add(m); }
    const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = .02; root.add(sh);
    const big = /^(T|G|C|DT|NT|DE)$/.test(p.pos) ? 1.12 : /TE|LB|FB/.test(p.pos) ? 1.08 : 1; root.scale.set(big, big > 1.1 ? 1.04 : 1, big);
    return f;
  }

  // ---- Ball und eigene Hände ----
  const ballM = new THREE.Mesh(footballGeo(), skinMat); scene.add(ballM);
  const hands = new THREE.Group(); cam.add(hands);
  const handBall = new THREE.Mesh(ballM.geometry, skinMat); handBall.rotation.set(.25, .2, Math.PI / 2 - .25); handBall.position.set(.01, .04, -.02); handBall.scale.setScalar(.95);
  let sleeves = null;
  function makeHands(team) {
    if (sleeves) { hands.remove(sleeves); sleeves.userData.geo.forEach(g => g.dispose()); }
    sleeves = new THREE.Group(); sleeves.userData.geo = [];
    const c = TEAM[team], side = s => {
      const g = merge([[box(.11, .1, .4), "#c58f6b", [s * .17, -.09, .2], [1, 1, 1], [-.5, s * .3, 0]], [box(.19, .19, .3), c.shirt, [s * .27, -.22, .46], [1, 1, 1], [-.5, s * .3, 0]], [box(.2, .2, .05), c.trim, [s * .235, -.17, .35], [1, 1, 1], [-.5, s * .3, 0]],
        [box(.1, .11, .13), "#c58f6b", [s * .12, .01, .0]], ...[0, 1, 2].map(i => [box(.075, .026, .05), "#b57c58", [s * .085, .05 - i * .034, -.06]])]);
      sleeves.userData.geo.push(g); const m = new THREE.Mesh(g, skinMat); sleeves.add(m); return m;
    };
    hands.userData.l = side(-1); hands.userData.r = side(1); hands.add(sleeves);
  }
  hands.add(handBall);

  let lw = 4, lh = 4, sx = 0, sy = 0, S = null, rest = 0, figs = [], yaw = 0, pitch = 0, last = 0, W = 1, H = 1, bob = 0, prev = null, spin = 0;
  const v = new THREE.Vector3(), prevBall = new THREE.Vector3(), up3 = new THREE.Vector3(0, 1, 0);
  function load(s) {
    for (const f of figs) scene.remove(f.root);
    S = s; figs = s.players.filter(p => p.role !== "Q").map(p => figure(p, p.role === "D" ? s.deff : s.off));
    for (const f of figs) scene.add(f.root);
    fieldMat.map = fieldTex(s.off, s.deff); fieldMat.needsUpdate = true;
    losLine.position.z = wz(s.los); ytgLine.position.z = wz(s.los + s.ytg); ytgLine.visible = s.ytg < s.yl;
    makeHands(s.off); if (team !== s.off) { team = s.off; if (lw > 4) drawMask(); } prev = null; pitch = 0; last = 0;
    // Grundblick leicht zur Seite mit mehr Receivern
    const q = s.qbp.path[s.rel], a = s.recv.map(p => { const c = p.path[Math.min(s.rel, s.snap + 15)]; return Math.atan2(c.y - q.y, Math.max(4, c.x - q.x)); });
    rest = Math.max(-.4, Math.min(.4, a.reduce((x, y) => x + y, 0) / (a.length || 1) * .8)); yaw = rest;
  }
  let team = null;
  function size(w, h) {
    W = w; H = h; const px = w < 600 ? 2 : 3, a = w / h, hf = (a < 1 ? 76 : 88) * Math.PI / 180;      // CSS-Pixel je Spielpixel
    lw = Math.ceil(w / px); lh = Math.ceil(h / px);
    R.setPixelRatio(1); R.setSize(lw, lh, false); rt.setSize(lw, lh); post2.uniforms.px.value.set(1 / lw, 1 / lh);
    cam.aspect = a; cam.fov = Math.min(88, 2 * Math.atan(Math.tan(hf / 2) / a) * 180 / Math.PI); cam.updateProjectionMatrix();
    maskCv.width = lw; maskCv.height = lh; if (team) drawMask();
  }
  // Blick aus dem Helm: Schale, Polster und Gitter Pixel für Pixel
  function drawMask() {
    const g = maskCv.getContext("2d"), col = TEAM[team].mask, sh = TEAM[team].helm, put = (c, x, y, w = 1, h = 1) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    g.clearRect(0, 0, lw, lh);
    const tall = lh > lw;
    for (let y = 0; y < lh; y++) for (let x = 0; x < lw; x++) {
      const u = Math.abs(x / lw * 2 - 1), v = y / lh, d = (u / (tall ? 1.02 : .985)) ** 5 + Math.abs((v - .62) / .59) ** 4.5;
      if (d < 1) continue;
      const seam = Math.floor((x + (v < .3 ? 0 : y)) / 14) !== Math.floor((x + 1 + (v < .3 ? 0 : y)) / 14);
      put(d > 1.75 ? (d < 1.95 ? "#5b626c" : sh) : d < 1.09 ? "#3b434f" : seam ? "#10141a" : (x + y) % 2 ? "#1d232c" : "#232a35", x, y);
    }
    const T = Math.max(3, Math.round(Math.min(lh, lw * .8) * .026)), bar = (f, x0, x1, k = 1) => {            // waagerechter, nach außen gewölbter Bügel
      for (let x = Math.round(x0 * lw); x < x1 * lw; x++) {
        const u = x / lw * 2 - 1, y = Math.round(f(u) * lh), t = Math.round(T * k * (1 + u * u * .7));
        put("#0a0d12", x, y - 1, 1, t + 2); put(col, x, y, 1, t); put("#ffffff70", x, y, 1, Math.max(1, t >> 2)); put("#00000066", x, y + t - Math.ceil(t / 3), 1, Math.ceil(t / 3));
      }
    }, post = (x0, x1, y0, y1, k = 1) => {
      const a = y0 * lh, b = y1 * lh;
      for (let y = Math.round(a); y < b; y++) { const t = Math.round(T * k), x = Math.round((x0 + (x1 - x0) * (y - a) / (b - a)) * lw - t / 2); put("#0a0d12", x - 1, y, t + 2, 1); put(col, x, y, t, 1); put("#ffffff70", x, y, Math.max(1, t >> 2), 1); put("#00000066", x + t - Math.ceil(t / 3), y, Math.ceil(t / 3), 1); }
    };
    const A = u => .735 + .09 * u * u, B = u => .885 + .12 * u * u;
    post(.075, .13, .3, A(.74), .9); post(.925, .87, .3, A(.74), .9);
    post(.36, .37, A(.28), 1.02, .85); post(.64, .63, A(.28), 1.02, .85);
    bar(B, 0, 1, 1.1); bar(A, .02, .98);
    for (const x of [.075, .925]) { const s = T + 2; put("#0a0d12", x * lw - s / 2 - 1, .3 * lh - s / 2 - 1, s + 2, s + 2); put("#aab2bd", x * lw - s / 2, .3 * lh - s / 2, s, s); put("#5b626c", x * lw - 1, .3 * lh - 1, 2, 2); }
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
    if (o.huddle) want = p.role === "D" ? 0 + (p.num % 3 - 1) * .6 + Math.PI : toQ;
    f.yaw = o.huddle ? want : turn(f.yaw, want, 9, dt || .016);
    f.root.position.set(wx(c.y), 0, wz(c.x)); f.root.rotation.y = f.yaw;
    const line = p.role === "L" || p.rush, hud = o.huddle && p.role !== "D", set = o.T < 0 && line && !o.huddle, amp = Math.min(1, f.sp / 7), s = Math.sin(f.ph);
    f.crouch = damp(f.crouch ?? (set ? 1 : 0), hud ? .45 : set ? 1 : o.huddle ? 0 : line ? .25 : o.T < 0 ? .15 : 0, 12, dt || 1);
    const k = f.crouch; f.up.position.set(0, -.28 * k, .28 * k); f.up.rotation.x = -.75 * k - .22 * amp;
    f.ll.position.y = f.rl.position.y = .86 - .14 * k;
    f.ll.rotation.x = s * 1.05 * amp + k * .5; f.rl.rotation.x = -s * 1.05 * amp - k * .35;
    const reach = o.target === p && o.near, block = line && o.T > .15 && c !== q;
    const A = reach ? 2.6 : block ? 1.35 : set ? .8 : .25, sw = reach || block ? .12 : 1.1 * amp;
    f.la.rotation.x = damp(f.la.rotation.x, A - s * sw, 14, dt || 1); f.ra.rotation.x = damp(f.ra.rotation.x, A + s * sw, 14, dt || 1);
    f.la.rotation.z = -.12; f.ra.rotation.z = .12;
    if (hud) f.up.position.y += Math.sin(performance.now() / 420 + p.num) * .012;
  }

  function render(o) {
    const now = performance.now(), dt = last ? Math.min(.05, (now - last) / 1000) : 0; last = now;
    const q = o.at(S.qbp), sp = prev && dt ? Math.hypot(q.x - prev.x, q.y - prev.y) / dt : 0; prev = q;
    bob += sp * dt * 2.4;
    // Blick: Spieler dreht den Kopf, nach dem Wurf folgt er dem Ball
    let wy = (o.huddle ? 0 : rest) - o.look * MAXYAW + o.turn, wp = (o.huddle ? -.36 : -.05) + o.tilt;
    const flying = o.ball && o.thrown > .12 && o.phase !== "live" && o.phase !== "pre";
    if (flying) {
      const X = wx(o.ball.y) - wx(q.y), Z = wz(o.ball.x) - wz(q.x), D = Math.max(3, Math.hypot(X, Z));
      wy = Math.atan2(-X, -Z); wp = Math.max(-.2, Math.min(.35, Math.atan2(o.h - EYE, D) * .7));
    }
    yaw = turn(yaw, o.turn ? wy : Math.max(-2.4, Math.min(2.4, wy)), flying ? 5 : 11, dt); pitch = damp(pitch, wp, o.tilt ? 11 : 5, dt);
    const fall = o.sack && !calm ? Math.min(1, o.sinceEnd / 420) ** 2 : 0, sw = calm ? 0 : Math.min(1, sp / 4);
    cam.position.set(wx(q.y), EYE - fall * 1.6 + Math.abs(Math.sin(bob)) * .05 * sw, wz(q.x));
    cam.rotation.set(pitch + fall * .9, yaw, fall * .45);

    const near = o.ball && o.target && Math.hypot(o.at(o.target).x - o.ball.x, o.at(o.target).y - o.ball.y) < 6;
    for (const f of figs) {
      const c = o.at(f.p); pose(f, q, c, dt, { T: o.T, target: o.target, near, huddle: o.huddle });
      f.root.visible = Math.hypot(c.x - q.x, c.y - q.y) > .85;       // nicht mit der Kamera in einer Figur stecken
    }

    weather(now, dt);

    // Hände: halten den Ball unten im Bild, beim Wurf schwingt der rechte Arm durch
    const th = o.thrown >= 0 ? Math.min(1, o.thrown / .35) : 0, show = o.held || (o.thrown >= 0 && o.thrown < .35 && o.phase !== "pre") || (o.phase !== "pre" && o.T > .2 && o.T < .55);
    hands.visible = show && !fall && !o.huddle; handBall.visible = o.held;
    hands.position.set(.1, -.36 - (o.held ? 0 : .06) + Math.sin(bob * 2) * .012 * sw, -.62); hands.scale.setScalar(.85);
    hands.userData.r.position.set(-.06 * th, Math.sin(th * Math.PI) * .5, -.45 * th); hands.userData.r.rotation.x = -th * 1.3; hands.userData.l.position.y = -th * .5;

    ballM.visible = !!o.ball && !o.held;
    if (o.ball) {
      v.set(wx(o.ball.y), Math.max(.1, o.h), wz(o.ball.x));
      const m = v.clone().sub(prevBall); spin += dt * 22;
      if (m.length() > .02 && m.length() < 5) { ballM.quaternion.setFromUnitVectors(up3, m.normalize()); ballM.rotateY(spin); }
      ballM.position.copy(v); prevBall.copy(v); ballM.scale.setScalar(1.25);
    }
    R.setRenderTarget(rt); R.render(scene, cam); R.setRenderTarget(null); R.render(screen, flatCam);
    // Helm wippt minimal gegen die Kopfdrehung, in ganzen Spielpixeln
    const px = W / lw, ty = Math.sin(bob * 2) * 1.6 * sw, dyaw = Math.atan2(Math.sin(wy - yaw), Math.cos(wy - yaw));
    sx = damp(sx, calm ? 0 : Math.max(-5, Math.min(5, dyaw * 9)), 12, dt); sy = damp(sy, calm ? 0 : ty, 14, dt);
    maskCv.style.transform = `translate(${Math.round(sx) * px}px,${Math.round(sy) * px}px) scale(1.05)`;

    // Bildschirmposition je Receiver für die Schilder
    const tags = new Map();
    for (const p of o.all ? S.players : S.recv) {
      if (p.role === "Q") continue;
      const c = o.at(p); v.set(wx(c.y), 2.5, wz(c.x)).applyMatrix4(cam.matrixWorldInverse);
      const behind = v.z > -.3, sx0 = v.x; v.applyMatrix4(cam.projectionMatrix);
      const sx = (v.x + 1) / 2 * W, sy = (1 - v.y) / 2 * H, side = behind ? Math.sign(sx0) || 1 : sx < 16 ? -1 : sx > W - 16 ? 1 : 0;
      v.set(wx(c.y), 1, wz(c.x)).project(cam);
      tags.set(p.i, { sx, sy: Math.max(behind ? H * .45 : 90, Math.min(H - 210, behind ? H * .45 : sy - 12)), by: (1 - v.y) / 2 * H, side, ry: sy, D: Math.hypot(c.x - q.x, c.y - q.y) });
    }
    for (const s of [-1, 1]) S.recv.map(p => tags.get(p.i)).filter(t => t.side === s).sort((a, b) => a.sy - b.sy).forEach((t, i) => { t.sy = H * .3 + i * 34; });
    return tags;
  }
  return { load, size, render, venue, yaw: () => yaw };
}
