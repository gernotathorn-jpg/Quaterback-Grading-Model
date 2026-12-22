// First-Person-Ansicht: Stadion, Spieler und Ball in three.js. 1 Einheit = 1 Yard.
// Feld (x nach vorn, y nach links) -> Welt: X = rechts, Y = hoch, -Z = nach vorn.
import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.min.js";
import { WIDTH } from "./engine.js";

const wx = y => WIDTH / 2 - y, wz = x => -x;
const EYE = 2.05, MAXYAW = 1.05;
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
const col = c => new THREE.Color(c);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const lim = (x, a, b) => Math.max(a, Math.min(b, x)), ease = (a, b, x) => { x = lim((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const wrapA = a => Math.atan2(Math.sin(a), Math.cos(a));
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

// Klotzfigur mit Gelenken, blickt nach -Z. Rumpf ab Hüfte, Kopf ab Hals, Arme ab Schulter und Ellbogen, Beine ab Hüfte und Knie
const HIP = .86, THIGH = .4, SHIN = .46;
const bodyGeo = c => merge([
  [box(.5, .2, .33), c.pants, [0, -.02, 0]], [box(.52, .06, .35), "#15181d", [0, .1, 0]], [box(.08, .05, .02), "#c9ccd2", [0, .1, -.18]],        // Hüfte, Gürtel
  [box(.56, .36, .34), c.shirt, [0, .3, 0]], [box(.03, .34, .3), c.trim, [-.285, .29, 0]], [box(.03, .34, .3), c.trim, [.285, .29, 0]],
  [box(.86, .2, .44), c.shirt, [0, .53, 0]], [box(.3, .2, .4), c.shirt, [-.4, .56, 0]], [box(.3, .2, .4), c.shirt, [.4, .56, 0]],                  // Schulterpolster
  [box(.6, .06, .46), c.trim, [0, .44, 0]], [box(.32, .07, .32), c.trim, [0, .655, -.01]], [box(.14, .3, .02), "#f4f4f4", [.17, -.12, .175]],      // Kragen, Handtuch
]);
const headGeo = (c, skin) => { const s = c.stripe || (c.helm === c.shirt ? c.trim : c.shirt), dark = "#14100e"; return merge([
  [box(.2, .12, .2), skin, [0, .02, .02]],
  [box(.46, .3, .5), c.helm, [0, .27, .04]], [box(.4, .08, .44), c.helm, [0, .45, .05]], [box(.4, .22, .06), c.helm, [0, .27, .31]], [box(.48, .14, .3), c.helm, [0, .12, .12]],
  [box(.1, .05, .46), s, [0, .485, .05]], [box(.1, .3, .03), s, [0, .32, .345]], [box(.1, .09, .03), s, [0, .4, -.215]],
  [box(.49, .07, .07), dark, [0, .22, .08]],                                                                                                      // Ohrlöcher
  [box(.36, .2, .03), dark, [0, .23, -.205]], [box(.3, .15, .03), skin, [0, .18, -.215]], [box(.06, .035, .02), "#fff", [-.08, .235, -.235]], [box(.06, .035, .02), "#fff", [.08, .235, -.235]], [box(.03, .035, .025), dark, [-.075, .235, -.238]], [box(.03, .035, .025), dark, [.085, .235, -.238]],
  [box(.42, .035, .05), c.mask, [0, .16, -.3]], [box(.38, .035, .05), c.mask, [0, .07, -.3]], [box(.035, .13, .05), c.mask, [0, .115, -.31]],
  [box(.035, .035, .16), c.mask, [-.215, .16, -.23]], [box(.035, .035, .16), c.mask, [.215, .16, -.23]], [box(.035, .035, .14), c.mask, [-.19, .07, -.23]], [box(.035, .035, .14), c.mask, [.19, .07, -.23]],
]); };
const upperGeo = (c, skin) => merge([[box(.22, .24, .25), c.shirt, [0, -.07, 0]], [box(.23, .035, .26), c.trim, [0, -.15, 0]], [box(.15, .16, .16), skin, [0, -.25, 0]]]);
const foreGeo = (c, skin) => merge([[box(.14, .24, .15), skin, [0, -.1, 0]], [box(.155, .05, .165), "#f4f4f4", [0, -.2, 0]], [box(.16, .13, .1), c.trim, [0, -.29, .02]], [box(.17, .1, .06), "#f4f4f4", [0, -.3, -.05]]]);
const thighGeo = c => merge([[box(.24, .44, .28), c.pants, [0, -.18, 0]], [box(.25, .4, .06), c.stripe || c.trim, [0, -.17, 0]], [box(.2, .1, .04), c.pants, [0, -.36, -.14]]]);
const shinGeo = c => merge([[box(.18, .2, .2), c.trim, [0, -.1, .01]], [box(.175, .16, .195), "#f4f4f4", [0, -.27, .01]], [box(.2, .1, .36), "#1b1d22", [0, -.4, -.06]], [box(.21, .03, .37), "#f4f4f4", [0, -.445, -.06]]]);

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
    vec3 h = texture2D(img, u).rgb, b = vec3(0.);
    for (int i = 0; i < 8; i++) { float a = float(i) * .785; vec2 o = vec2(cos(a), sin(a)) * px; b += max(texture2D(img, u + o * 2.5).rgb - .85, 0.) + .6 * max(texture2D(img, u + o * 6.).rgb - .85, 0.); }
    vec3 c = pow(clamp(h + min(b * .09, .5), 0., 1.), vec3(1. / 2.2));                          // Glühen um Flutlicht und Weiß
    float g = dot(c, vec3(.3, .59, .11)); c = clamp(mix(vec3(g), c, 1.28), 0., 1.); c = mix(c, c * c * (3. - 2. * c), .35);
    c = floor(c * 13. + .35 + bayer(gl_FragCoord.xy) * .3) / 13.;
    float d = z(u), e = max(max(z(u + vec2(px.x, 0.)), z(u - vec2(px.x, 0.))), max(z(u + vec2(0., px.y)), z(u - vec2(0., px.y))));
    if (d < 60. && e - d > .3 + d * .08) c *= .22;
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
  const SKY = { clear: ["#050b1c", "#1c3154", "#40577a", 70, 230], cloud: ["#0d131f", "#2a3547", "#4b5a6e", 60, 210], rain: ["#0b1018", "#222c39", "#3c4856", 34, 150], snow: ["#1a2230", "#46526a", "#7f8ca3", 26, 135], dome: ["#10141c", "#1a202c", "#2b3342", 90, 260] }, skies = {};
  const sky = k => skies[k] ||= canvasTex(64, 128, (g, w, h) => {
    const q = g.createLinearGradient(0, 0, 0, h), c = SKY[k]; q.addColorStop(0, c[0]); q.addColorStop(.32, c[1]); q.addColorStop(.52, c[2]); q.addColorStop(1, c[2]); g.fillStyle = q; g.fillRect(0, 0, w, h);
  });
  scene.fog = new THREE.Fog("#2a4060", 70, 230);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(370, 24, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false })); dome.renderOrder = -2; scene.add(dome);
  const cloudPts = (n, size, color, fn) => { const m = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => fn ? fn(i) : 0), 3)), new THREE.PointsMaterial({ size, color, fog: false, transparent: true, depthWrite: false })); m.frustumCulled = false; scene.add(m); return m; };
  const stars = cloudPts(260, 1.6, "#dfe8ff"); { const p = stars.geometry.attributes.position; for (let i = 0; i < 260; i++) { const a = Math.random() * 6.28, e = .25 + Math.random() * 1.1; p.setXYZ(i, Math.cos(a) * Math.cos(e) * 340, Math.sin(e) * 340, Math.sin(a) * Math.cos(e) * 340); } }
  const hemi = new THREE.HemisphereLight("#dfe9ff", "#3d6b45", 1.7); scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff6e0", 2); sun.position.set(-30, 60, 25); scene.add(sun, sun.target);
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.BasicShadowMap; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.002;
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 10, far: 130 });
  const rim = new THREE.DirectionalLight("#9cc0ff", .9); rim.position.set(40, 30, -60); scene.add(rim);
  const lam = o => new THREE.MeshLambertMaterial(o), skinMat = lam({ vertexColors: true });

  // ---- Feld ----
  const fieldMat = new THREE.MeshLambertMaterial(), turf = new Map();
  const maxTex = Math.min(innerWidth < 700 ? 2048 : 4096, R.capabilities.maxTextureSize);
  function fieldTex(off, deff) {
    const id = off + deff + sky0.kind;
    if (!turf.has(id)) {
      const k = maxTex / 120, t = canvasTex(Math.round(WIDTH * k), maxTex, (g, w, h) => {
        paint(g, k, y => w - y * k, x => h - x * k, off, deff);
        const u = maxTex / 1024; for (let i = 0; i < 26000; i++) { g.fillStyle = i % 2 ? "#0d3f1c40" : "#9fe0a826"; g.fillRect(Math.floor(Math.random() * w / u) * u, Math.floor(Math.random() * h / u) * u, u, u * (1 + i % 3)); }
        for (let i = 0; i < 240; i++) { const a = h / 2 + (Math.random() + Math.random() - 1) * h * .4, b = w / 2 + (Math.random() + Math.random() - 1) * w * .22; g.fillStyle = "#5b4a2622"; for (let j = 0; j < 24; j++) g.fillRect(Math.floor((b + Math.random() * 40) / u) * u, Math.floor((a + Math.random() * 60) / u) * u, u * 2, u * 2); }
        const blot = (n, f, r) => { for (let i = 0; i < n; i++) { const x = Math.random() * w, y = Math.random() * h, R = r * (.4 + Math.random()); g.fillStyle = f; for (let j = 0; j < R * R / 6; j++) g.fillRect(Math.floor((x + (Math.random() + Math.random() - 1) * R * 1.6) / 6) * 6, Math.floor((y + (Math.random() + Math.random() - 1) * R) / 6) * 6, 6, 6); } }; g.save(); g.scale(maxTex / 2048, maxTex / 2048); w *= 2048 / maxTex; h *= 2048 / maxTex;
        if (sky0.kind === "snow") { blot(900, "#eef3fa55", 26); blot(260, "#ffffff90", 34); }       // Schnee liegt in Flecken, Linien bleiben lesbar
        if (sky0.kind === "rain") { g.fillStyle = "#04140c50"; g.fillRect(0, 0, w, h); blot(160, "#9db8c838", 24); }
        g.restore();
      });
      t.anisotropy = R.capabilities.getMaxAnisotropy(); if (turf.size > 5) { const [k, o] = turf.entries().next().value; o.dispose(); turf.delete(k); }
      turf.set(id, t);
    }
    return turf.get(id);
  }
  const flat = (w, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); scene.add(m); return m; };
  const around = lam({ color: "#1b5a2e" }); flat(120, 190, around, 0, -.05, -60);
  flat(WIDTH, 120, fieldMat, 0, 0, -60).receiveShadow = true;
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
      const t = crowd.clone(); t.repeat.set(len / 26, d / 13); t.anisotropy = R.capabilities.getMaxAnisotropy(); t.needsUpdate = true; crowdMaps.push(t);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, d), lam({ map: t, emissive: "#30343c" })), g = new THREE.Group();
      m.position.y = d / 2; g.add(m); g.position.set(0, y, z0); g.rotation.x = -(Math.PI / 2 - a); o.add(g);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(len, y > 5 ? 2.2 : 1.5, .3), lam({ color: y > 5 ? "#c8102e" : "#14284b" })); walls.push([wall.material, +(y > 5)]); wall.position.set(0, y - .7, z0 + .2); o.add(wall);
    }
  };
  stand(150, -37, -60, Math.PI / 2); stand(150, 37, -60, -Math.PI / 2); stand(76, 0, -134, 0); stand(76, 0, 14, Math.PI);
  const masts = [], glow = new THREE.MeshBasicMaterial({ color: "#fffbe8", fog: false }), steel = lam({ color: "#7d8894" });
  const halo = new THREE.SpriteMaterial({ map: canvasTex(64, 64, g => { const q = g.createRadialGradient(32, 32, 2, 32, 32, 32); q.addColorStop(0, "#fff8dcc0"); q.addColorStop(1, "#fff8dc00"); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }), blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  for (const x of [-68, 68]) for (const z of [15, -60, -135]) {
    const p = new THREE.Mesh(box(1.3, 46, 1.3), steel); p.position.set(x, 23, z); scene.add(p);
    const b = new THREE.Mesh(new THREE.BoxGeometry(12, 5, .6), glow); b.position.set(x * .98, 47, z); b.lookAt(0, 0, -60); scene.add(b);
    const s = new THREE.Sprite(halo); s.position.copy(b.position); s.scale.setScalar(34); scene.add(s); masts.push(p, b, s);
  }
  // Hallendach: Träger, Bahnen und Lichtbänder
  const roof = new THREE.Group(); roof.visible = false; scene.add(roof); {
    const skin = canvasTex(64, 64, (g, w, h) => { g.fillStyle = "#1c222e"; g.fillRect(0, 0, w, h); g.fillStyle = "#262e3d"; for (let i = 0; i < 64; i += 16) g.fillRect(i, 0, 2, h); g.fillStyle = "#313b4d"; g.fillRect(0, 0, w, 3); }); skin.wrapS = skin.wrapT = THREE.RepeatWrapping; skin.repeat.set(9, 12);
    const lid = new THREE.Mesh(new THREE.PlaneGeometry(200, 250), new THREE.MeshBasicMaterial({ map: skin, fog: false })); lid.rotation.x = Math.PI / 2; lid.position.set(0, 66, -60); roof.add(lid);
    const beam = new THREE.MeshBasicMaterial({ color: "#3d495e", fog: false }), add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); roof.add(o); };
    for (let z = 40; z >= -160; z -= 25) { add(box(200, 3, 1.6), beam, 0, 63, z); for (const x of [-46, -16, 16, 46]) add(box(13, .8, 1.6), glow, x, 60.8, z); }
    for (const [w, d, x, z] of [[1, 250, -92, -60], [1, 250, 92, -60], [200, 1, 0, -180], [200, 1, 0, 60]]) add(box(w, 46, d), new THREE.MeshBasicMaterial({ color: "#1a202c", fog: false }), x, 45, z);
  }
  const post = lam({ color: "#ffd21f", emissive: "#5a4800" });
  for (const z of [0, -120]) {
    const rod = (r, h, x, y, rz = 0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 10), post); m.position.set(x, y, z); m.rotation.z = rz; scene.add(m); };
    rod(.16, 3.4, 0, 1.7); rod(.1, 6.2, 0, 3.4, Math.PI / 2); rod(.08, 11, -3.1, 8.8); rod(.08, 11, 3.1, 8.8);
  }

  // Seitenlinie: Bänke, Ersatzspieler, Betreuer, Pylonen, Kette, Banden und Anzeigetafeln
  const put = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); scene.add(m); return m; };
  const orange = lam({ color: "#ff6a13", emissive: "#5a2000" }), edgeX = WIDTH / 2;
  for (const x of [-edgeX, edgeX]) for (const z of [0, -10, -110, -120]) put(box(.16, .5, .16), orange, x, .25, z);
  for (const s of [-1, 1]) for (const z of [-44, -60, -76]) put(box(.7, .5, 11), lam({ color: "#aab2bd" }), s * (edgeX + 6.4), .3, z);
  const stick = () => { const o = new THREE.Group(), a = new THREE.Mesh(box(.09, 2.3, .09), orange), b = new THREE.Mesh(box(.08, .5, .5), orange); a.position.y = 1.15; b.position.y = 2.3; o.add(a, b); scene.add(o); return o; }, losPole = stick(), ytgPole = stick();
  const boards = [], boardMat = [0, 1].map(() => new THREE.MeshBasicMaterial({ map: canvasTex(512, 24, () => 0) }));
  for (const [i, x, z, ry, len] of [[0, -35.2, -60, Math.PI / 2, 116], [1, 35.2, -60, -Math.PI / 2, 116], [0, 0, -132, 0, 66], [1, 0, 12, Math.PI, 66]]) { const m = put(new THREE.PlaneGeometry(len, 1.5), boardMat[i], x, .8, z); m.rotation.y = ry; boards.push(m); }
  const jumbo = canvasTex(192, 80, (g, w, h) => { g.fillStyle = "#05070c"; g.fillRect(0, 0, w, h); }); jumbo.magFilter = THREE.NearestFilter; jumbo.minFilter = THREE.LinearFilter; jumbo.generateMipmaps = false;
  for (const [z, ry] of [[-166, 0], [46, Math.PI]]) { const m = put(new THREE.PlaneGeometry(38, 15.8), new THREE.MeshBasicMaterial({ map: jumbo, fog: false }), 0, 41, z); m.rotation.y = ry; put(box(40, 17.6, 1), steel, 0, 41, z + (ry ? .8 : -.8)); for (const x of [-15, 15]) put(box(1.4, 34, 1.4), steel, x, 17, z + (ry ? .8 : -.8)); }
  function board(b) {
    const g = jumbo.image.getContext("2d"); g.fillStyle = "#05070c"; g.fillRect(0, 0, 192, 80); g.textBaseline = "middle"; g.textAlign = "center";
    b.teams.forEach((t, i) => { const x = i * 128; g.fillStyle = TEAM[t.id].chip; g.fillRect(x + 2, 2, 60, 76); g.fillStyle = "#fff"; g.font = '22px "Jersey 15", monospace'; g.fillText(t.id, x + 32, 16); g.font = '58px "Jersey 15", monospace'; g.fillText(t.pts, x + 32, 51); });
    g.fillStyle = "#ffd21f"; g.font = '26px "Jersey 15", monospace'; g.fillText(b.clock, 96, 26); g.fillStyle = "#fff"; g.font = '17px "Jersey 15", monospace'; g.fillText(b.q, 96, 50); g.fillText(b.down, 96, 67); jumbo.needsUpdate = true;
  }
  // Skyline hinter den Rängen
  const winTex = canvasTex(32, 64, (g, w, h) => { g.fillStyle = "#0a111f"; g.fillRect(0, 0, w, h); for (let y = 2; y < h; y += 4) for (let x = 2; x < w; x += 4) if (Math.random() < .38) { g.fillStyle = Math.random() < .7 ? "#e8c87a" : "#9fc4e8"; g.fillRect(x, y, 2, 2); } }); winTex.magFilter = THREE.NearestFilter;
  const city = new THREE.InstancedMesh(box(1, 1, 1), new THREE.MeshBasicMaterial({ map: winTex, fog: false }), 46), mt = new THREE.Object3D(); scene.add(city);
  function skyline(k) { for (let i = 0; i < 46; i++) { const a = i / 46 * 6.283 + (i * 7 % 5) * .02, r = 205 + (i * 37) % 60, h = (26 + (i * 53) % 46) * k; mt.position.set(Math.cos(a) * r, h / 2, -60 + Math.sin(a) * r); mt.rotation.set(0, -a, 0); mt.scale.set(14 + (i * 13) % 14, h, 14 + (i * 29) % 14); mt.updateMatrix(); city.setMatrixAt(i, mt.matrix); } city.instanceMatrix.needsUpdate = true; mt.rotation.set(0, 0, 0); mt.scale.set(1, 1, 1); }
  // Blitzlichter im Publikum
  const flash = cloudPts(26, 2.2, "#ffffff"), flashAge = new Float32Array(26);
  // Teilchen: Konfetti, Rasen, Schnee, Ballspur
  const NP = 340, bits = cloudPts(NP, .16, "#ffffff"), bv = new Float32Array(NP * 3), life = new Float32Array(NP), bc = new Float32Array(NP * 3); let bn = 0;
  bits.geometry.setAttribute("color", new THREE.BufferAttribute(bc, 3)); bits.material.vertexColors = true; bits.geometry.attributes.position.array.fill(-9);
  function burst(x, y, z, n, colors, pow, up, t) {
    const p = bits.geometry.attributes.position.array;
    for (let i = 0; i < n; i++) { const k = bn++ % NP, a = Math.random() * 6.28, r = Math.random() * pow, c = col(colors[i % colors.length]); p.set([x + Math.cos(a) * .2, y, z + Math.sin(a) * .2], k * 3); bv.set([Math.cos(a) * r, up * (.4 + Math.random() * .8), Math.sin(a) * r], k * 3); bc.set([c.r, c.g, c.b], k * 3); life[k] = t * (.6 + Math.random() * .6); }
    bits.geometry.attributes.color.needsUpdate = true;
  }
  // Grashalme rund um die Kamera
  const NG = 900, grass = cloudPts(NG, .05, "#ffffff", () => Math.random()), gseed = grass.geometry.attributes.position.array.slice(), gc = new Float32Array(NG * 3); grass.geometry.setAttribute("color", new THREE.BufferAttribute(gc, 3)); grass.material.vertexColors = true; grass.material.fog = true;
  let cheer = 0;
  function life3d(now, dt) {
    const C = cam.position, p = bits.geometry.attributes.position.array, t = now / 1000;
    for (let i = 0; i < NP; i++) if (life[i] > 0) { life[i] -= dt; if (life[i] <= 0) { p[i * 3 + 1] = -9; continue; } const y = p[i * 3 + 1]; if (y > .04) { bv[i * 3 + 1] -= (life[i] > 1.4 ? 3.4 : 8) * dt; if (bv[i * 3 + 1] < -2.2 && life[i] > .8) bv[i * 3 + 1] = -2.2; for (let k = 0; k < 3; k++) p[i * 3 + k] += bv[i * 3 + k] * dt; } }
    bits.geometry.attributes.position.needsUpdate = true;
    const a = grass.geometry.attributes.position.array; for (let i = 0; i < NG; i++) { a[i * 3] = wrap(gseed[i * 3] * 16, C.x, 16); a[i * 3 + 2] = wrap(gseed[i * 3 + 2] * 16, C.z, 16); a[i * 3 + 1] = Math.abs(a[i * 3]) < edgeX ? .02 + gseed[i * 3 + 1] * .05 : -1; } grass.geometry.attributes.position.needsUpdate = true;
    cheer = Math.max(0, cheer - dt * .45); const hop = calm ? 0 : cheer;
    crowdMaps.forEach((m, i) => { m.offset.y = Math.round((Math.abs(Math.sin(t * (5 + i % 3) + i)) * .02 * hop + Math.sin(t * 1.1 + i * 2) * .002) * 512) / 512; });
    const q = flash.geometry.attributes.position.array; for (let i = 0; i < 26; i++) { flashAge[i] -= dt; if (flashAge[i] < 0) { q[i * 3 + 1] = -20; if (!calm && Math.random() < dt * (.25 + cheer * 5)) { const s = Math.random() < .5 ? -1 : 1, d = Math.random() * 44; q.set([s * (39 + d), 4 + d * .72, 8 - Math.random() * 136], i * 3); flashAge[i] = .09; } } } flash.geometry.attributes.position.needsUpdate = true;
    subs.forEach((m, s) => { if (!m) return; for (let i = 0; i < m.count; i++) { const o = m.userData.at[i]; mt.position.set(o[0], hop && o[3] > .3 ? Math.abs(Math.sin(t * 7 + i)) * .35 * hop : 0, o[1]); mt.rotation.set(0, o[2] + Math.sin(t * .6 + i) * .15, 0); mt.updateMatrix(); m.setMatrixAt(i, mt.matrix); } m.instanceMatrix.needsUpdate = true; });
  }
  const subs = [null, null];
  function sidelines(V) {
    subs.forEach(m => { if (m) { scene.remove(m); m.geometry.dispose(); m.dispose(); } });
    [V.home, V.away].forEach((t, s) => {
      const c = TEAM[t], skin = SKIN[s * 2 + 1], at = (g, x, y, z) => { g.translate(x, y, z); return g; };
      const all = [at(bodyGeo(c), 0, HIP, 0), at(headGeo(c, skin), 0, HIP + .7, 0), ...[-1, 1].flatMap(k => [at(upperGeo(c, skin), k * .52, HIP + .58, 0), at(foreGeo(c, skin), k * .52, HIP + .26, 0), at(thighGeo(c), k * .15, HIP, 0), at(shinGeo(c), k * .15, HIP - THIGH, 0)])];
      const P = [], N = [], C = [], I = []; for (const g of all) { const b = P.length / 3; P.push(...g.attributes.position.array); N.push(...g.attributes.normal.array); C.push(...g.attributes.color.array); for (const i of g.index.array) I.push(b + i); g.dispose(); }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
      const m = new THREE.InstancedMesh(g, skinMat, 26), side = s ? 1 : -1; m.frustumCulled = false;
      m.userData.at = Array.from({ length: 26 }, (_, i) => [side * (edgeX + 2.7 + (i * 7 % 5) * .5), -36 - i * 1.85 - (i * 3 % 4) * .2, side * Math.PI / 2 + (i * 5 % 7 - 3) * .12, (i * 13 % 10) / 10]); subs[s] = m; scene.add(m);
    });
    boardMat.forEach((m, i) => { const g = m.map.image.getContext("2d"), a = TEAM[i ? V.away : V.home]; g.fillStyle = TEAM[V.home].chip; g.fillRect(0, 0, 512, 24); g.fillStyle = i ? "#fff" : "#ffd21f"; g.font = '22px "Jersey 15", monospace'; g.textBaseline = "middle"; g.textAlign = "center"; ["GAME DAY", a.name.toUpperCase(), V.city.toUpperCase(), a.name.toUpperCase()].forEach((s, k) => g.fillText(s, 64 + k * 128, 13)); m.map.needsUpdate = true; });
    for (let i = 0; i < NG; i++) { const c = col(sky0.kind === "snow" ? (i % 3 ? "#e8eff5" : "#4b9a5c") : i % 2 ? "#2f8a48" : "#1c5f31"); gc.set([c.r, c.g, c.b], i * 3); } grass.geometry.attributes.color.needsUpdate = true;
    skyline(V.city === "Los Angeles" ? 1.35 : .7);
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
    const c = SKY[kind]; dome.material.map = sky(kind); dome.material.needsUpdate = true; stars.visible = kind === "clear"; sidelines(V); scene.fog = new THREE.Fog(c[2], c[3], c[4]);
    hemi.intensity = kind === "snow" ? 1.9 : kind === "rain" ? 1.35 : 1.7; sun.intensity = { clear: 2, cloud: 1.6, rain: 1.2, snow: 1.5, dome: 1.7 }[kind]; roof.visible = kind === "dome"; city.visible = kind !== "dome"; for (const m of masts) m.visible = kind !== "dome";
    rain.visible = splash.visible = kind === "rain"; snow.visible = kind === "snow"; clouds.visible = kind !== "clear" && kind !== "dome"; cloudMat.color.set(kind === "snow" ? "#8b97aa" : kind === "rain" ? "#3d4755" : "#6d7a8e");
    around.color.set(kind === "snow" ? "#b9c6cf" : kind === "rain" ? "#123f20" : "#1b5a2e");
    if (crowd.userData.home !== V.crowd.join()) { crowd.userData.home = V.crowd.join(); people(V.crowd)(crowd.image.getContext("2d"), 512, 256); for (const t of [crowd, ...crowdMaps]) t.needsUpdate = true; for (const [m, hi] of walls) m.color.set(V.crowd[hi]); }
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
      const u = (t * .45 + f.p.num * .37) % 1, k = u < .55 ? u / .55 : 1, d = .42 + k * .45, y = 1.68 - .34 * lim(-(f.j?.lean || 0) * 1.3, 0, 1);
      s.position.set(f.root.position.x - Math.sin(f.yaw) * d, y + k * .22, f.root.position.z - Math.cos(f.yaw) * d); s.scale.setScalar(.12 + k * .34); s.material.opacity = u < .55 ? .55 * (1 - k) : 0;
    });
  }

  // ---- Spieler ----
  const geos = {}, numbers = new Map();
  // Trikots je Team und Farbe, erst bei Bedarf gebaut
  const wear = t => geos[t + TEAM[t].shirt] ||= { body: bodyGeo(TEAM[t]), thigh: thighGeo(TEAM[t]), shin: shinGeo(TEAM[t]), skin: SKIN.map(s => ({ head: headGeo(TEAM[t], s), upper: upperGeo(TEAM[t], s), fore: foreGeo(TEAM[t], s) })) };
  const numGeo = new THREE.PlaneGeometry(.46, .38), shadowGeo = new THREE.CircleGeometry(.62, 20);
  const shadowMat = new THREE.MeshBasicMaterial({ map: canvasTex(64, 64, g => { const q = g.createRadialGradient(32, 32, 4, 32, 32, 32); q.addColorStop(0, "#000000b0"); q.addColorStop(1, "#00000000"); g.fillStyle = q; g.fillRect(0, 0, 64, 64); }), transparent: true, depthWrite: false });
  function numMat(team, n) {
    const k = team + TEAM[team].num + n;
    if (!numbers.has(k)) numbers.set(k, lam({ transparent: true, map: canvasTex(128, 104, (g, w, h) => { g.font = "124px \"Jersey 15\", monospace"; g.textAlign = "center"; g.textBaseline = "middle"; g.lineWidth = 8; g.strokeStyle = TEAM[team].edge; g.strokeText(n, w / 2, h / 2 + 6); g.fillStyle = TEAM[team].num; g.fillText(n, w / 2, h / 2 + 6); }) }));
    return numbers.get(k);
  }
  function figure(p, team) {
    const root = new THREE.Group(), tip = new THREE.Group(), up = new THREE.Group(), G = wear(team), K = G.skin[p.num % SKIN.length]; root.rotation.order = tip.rotation.order = up.rotation.order = "YXZ"; root.add(tip); tip.add(up);
    const mesh = (g, to, x, y, z = 0) => { const m = new THREE.Mesh(g, skinMat); m.position.set(x, y, z); m.castShadow = true; to.add(m); return m; };
    mesh(G.body, up, 0, 0);
    const f = { p, root, tip, up, head: mesh(K.head, up, 0, .7), team, ph: p.num, yaw: p.role === "D" ? Math.PI : 0, sp: 0, j: null, hands: [] };
    f.head.rotation.order = "YXZ";
    f.arm = [-1, 1].map(s => { const a = mesh(K.upper, up, s * .52, .58), e = mesh(K.fore, a, 0, -.31), h = new THREE.Object3D(); h.position.set(0, -.36, -.07); e.add(h); f.hands.push(h); return [a, e]; });
    f.leg = [-1, 1].map(s => { const a = mesh(G.thigh, tip, s * .15, HIP); return [a, mesh(G.shin, a, 0, -THIGH)]; });
    for (const s of [1, -1]) { const m = new THREE.Mesh(numGeo, numMat(team, p.num)); m.position.set(0, .3, s * .178); if (s < 0) m.rotation.y = Math.PI; up.add(m); }
    const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = .02; root.add(sh);
    const big = /^(O?T|O?G|C|DT|NT|DE|DL|OL)$/.test(p.pos) ? 1.12 : /TE|LB|FB/.test(p.pos) ? 1.06 : 1; root.scale.set(big, big > 1.1 ? 1.04 : 1, big);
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

  const opt = { px: 2, hq: true }; let zoom = 0, loose = null, base = 70, orbit = 0; const trail = [];
  function set(o) { Object.assign(opt, o); sun.castShadow = opt.hq; shadowMat.opacity = opt.hq ? .35 : 1; grass.visible = opt.hq; if (W > 1) size(W, H); }
  let lw = 4, lh = 4, sx = 0, sy = 0, S = null, rest = 0, figs = [], yaw = 0, pitch = 0, last = 0, W = 1, H = 1, bob = 0, prev = null, spin = 0;
  const up3b = new THREE.Vector3(), tail = cloudPts(9, .14, "#fff3d0"); tail.material.opacity = .55;
  const v = new THREE.Vector3(), prevBall = new THREE.Vector3(), up3 = new THREE.Vector3(0, 1, 0);
  function load(s) {
    for (const f of figs) scene.remove(f.root);
    S = s; zoom = 0; loose = null; trail.length = 0; figs = s.players.map(p => figure(p, p.role === "D" ? s.deff : s.off));
    for (const f of figs) scene.add(f.root);
    fieldMat.map = fieldTex(s.off, s.deff); fieldMat.needsUpdate = true;
    losLine.position.z = wz(s.los); ytgLine.position.z = wz(s.los + s.ytg); ytgLine.visible = s.ytg < s.yl;
    losPole.position.set(edgeX + 1.4, 0, wz(s.los)); ytgPole.position.set(edgeX + 1.4, 0, wz(s.los + s.ytg)); ytgPole.visible = s.ytg < s.yl; makeHands(s.off); if (team !== s.off) { team = s.off; if (lw > 4) drawMask(); } prev = null; pitch = 0; last = 0;
    // Grundblick leicht zur Seite mit mehr Receivern
    const q = s.qbp.path[s.rel], a = s.recv.map(p => { const c = p.path[Math.min(s.rel, s.snap + 15)]; return Math.atan2(c.y - q.y, Math.max(4, c.x - q.x)); });
    rest = Math.max(-.4, Math.min(.4, a.reduce((x, y) => x + y, 0) / (a.length || 1) * .8)); yaw = rest;
  }
  let team = null, frameKind = "", kit = null, cs = null;
  function size(w, h) {
    W = w; H = h; const px = opt.px * (w < 600 ? .75 : 1), a = w / h, hf = (a < 1 ? 76 : 88) * Math.PI / 180;      // CSS-Pixel je Spielpixel
    lw = Math.ceil(w / px); lh = Math.ceil(h / px);
    R.setPixelRatio(1); R.setSize(lw, lh, false); rt.setSize(lw, lh); post2.uniforms.px.value.set(1 / lw, 1 / lh);
    cam.aspect = a; cam.fov = base = Math.min(88, 2 * Math.atan(Math.tan(hf / 2) / a) * 180 / Math.PI); cam.updateProjectionMatrix();
    maskCv.width = lw; maskCv.height = lh; if (team) drawMask();
  }
  // Blick aus dem Helm: Schale, Polster und Gitter Pixel für Pixel
  // Coach: Kappenschirm und Headset an der Seitenlinie, Fensterrahmen und Pult in der Booth
  function drawFrame() {
    const g = maskCv.getContext("2d"), put = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(Math.round(x), Math.round(y), Math.ceil(w), Math.ceil(h)); }, C = TEAM[kit];
    g.clearRect(0, 0, lw, lh);
    if (frameKind === "booth") {
      const t = Math.max(5, lw * .018), d = lh * .075;
      put("#0a0d12", 0, 0, lw, t); put("#0a0d12", 0, 0, t, lh); put("#0a0d12", lw - t, 0, t, lh); put("#3b434f", t, t, lw - 2 * t, 2);
      for (const x of [.33, .67]) { put("#0a0d12", x * lw - t / 3, 0, t * .7, lh); put("#3b434f", x * lw - t / 3, 0, 1, lh); }
      put("#2b2118", 0, lh - d, lw, d); put("#4a3a2a", 0, lh - d, lw, 2);
      for (let i = 0; i < 9; i++) for (let j = 0; j < 18; j += 3) put("#ffffff12", lw * .06 + i * 9 + j, t + i * 7 + 6, 2, 1);
    } else {
      const m = lh * .085;
      for (let x = 0; x < lw; x++) { const u = x / lw * 2 - 1, y = m * (1 - .55 * u * u); put(C.chip, x, 0, 1, y); put("#00000055", x, y - 3, 1, 3); put("#0a0d12", x, y, 1, 2); if (x % 5 === 0) put("#ffffff40", x, y - 6, 2, 1); }
      const X = lw * .015, Y = lh * .56, L = Math.max(26, Math.min(lw * .16, 60));
      for (let i = 0; i < L; i++) { const y = Y + (i / L) ** 1.7 * lh * .1; put("#0a0d12", X + i, y - 1, 2, 5); put("#4b535f", X + i, y, 2, 2); }
      put("#0a0d12", X + L - 3, Y + lh * .1 - 4, 13, 10); put("#23282f", X + L - 2, Y + lh * .1 - 3, 11, 8); put("#59616d", X + L, Y + lh * .1 - 2, 6, 2);
    }
  }
  function drawMask() {
    if (frameKind) return drawFrame();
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

  // Gelenkwinkel je Haltung. s: Schulter, e: Ellbogen, z: Arm seitlich, t: Hüfte, k: Knie (jeweils links/rechts)
  const REST = { sl: .15, sr: .15, el: .3, er: .3, zl: -.12, zr: .12, tl: 0, tr: 0, kl: -.05, kr: -.05, lean: -.04, twist: 0, tip: 0, roll: 0, y: 0, hx: 0, hy: 0 };
  const both = (s, e, z = 0) => ({ sl: s, sr: s, el: e, er: e, zl: z, zr: -z });
  const TUCK = { sr: .35, er: 2, zr: -.25 };
  // Aktionen: t Sekunden relativ zum Ballkontakt (Fang) oder zum Ende des Spielzugs
  const ACT = {
    ready: J => { Object.assign(J, both(.75, 1.75, -.2)); J.lean -= .06; },
    throw: (J, t) => { const k = ease(-.12, .06, t), m = ease(.08, .3, t); J.sr = 1.2 + 1.7 * k - 2.1 * m; J.er = 1.7 - 1.5 * k + .3 * m; J.zr = .3; J.sl = 1.2 - 1.2 * k; J.el = .8; J.twist = -.5 + .9 * m; J.lean = -.05 - .2 * m; },
    chest: (J, t) => { const k = ease(-.5, -.06, t), m = ease(0, .28, t); Object.assign(J, both(1.45 * k * (1 - m) + .65 * m, .35 + 1.5 * m, .18 * k)); J.lean -= .12 * k * (1 - m); },
    over: (J, t) => { const k = ease(-.6, -.08, t), m = ease(.02, .34, t); Object.assign(J, both(2.05 * k * (1 - m) + .6 * m, .75 * k + 1.1 * m, .22 * k)); J.hx = .75 * k * (1 - m); J.lean += .22 * k * (1 - m); },
    jump: (J, t) => { const k = ease(-.42, -.1, t), m = ease(.12, .42, t), a = lim(1 - (t / .4) ** 2, 0, 1); Object.assign(J, both(2.85 * k * (1 - m) + .6 * m, .1 + 1.75 * m, .16)); J.y = .72 * a; J.tl = .75 * a; J.kl = -1.35 * a; J.tr = -.25 * a; J.kr = -.8 * a; J.hx = .5 * k * (1 - m); J.cyc = 1 - a; },
    one: (J, t) => { const k = ease(-.4, -.06, t), m = ease(.1, .4, t), a = lim(1 - (t / .36) ** 2, 0, 1); J.sr = 2.95 * k * (1 - m) + .4 * m; J.er = .05 + 1.9 * m; J.zr = .3 * k * (1 - m); J.sl = -.5 * k; J.zl = -.8 * k * (1 - m); J.roll = -.42 * a; J.y = .42 * a; J.tl = -.4 * a; J.kl = -.9 * a; J.tr = .3 * a; J.hx = .4 * k; J.cyc = 1 - a; },
    dive: (J, t) => { const k = ease(-.34, .02, t), a = lim(1 - ((t + .08) / .3) ** 2, 0, 1); Object.assign(J, both(2.75 * k, .12, .14)); J.tip = -1.42 * k; J.y = .3 * a + .2 * k; J.tl = -.25 * k; J.tr = .3 * k * (t < .1 ? 1 : 0); J.kl = -.5 * k; J.hx = .8 * k; J.cyc = 1 - k; },
    toe: (J, t) => { const k = ease(-.4, -.02, t), m = ease(.35, .8, t); Object.assign(J, both(1.75 * k, .3 + .6 * m, .16)); J.tip = -.62 * k - .75 * m; J.y = .18 * m; J.tl = -.12 * k; J.tr = -.12 * k; J.cyc = 1 - k; },
    drop: (J, t) => { ACT.chest(J, Math.min(t, 0)); const m = ease(.35, .8, t); if (t > 0) { Object.assign(J, both(1.45 - .2 * t + 1.35 * m, .35 + 1.75 * m, .18 + .25 * m)); J.hx = -.45 * m; J.lean = -.1 - .25 * m; } },
    miss: (J, t) => { ACT.dive(J, t); },
    reach: (J, t) => { const k = ease(-.4, -.05, t), m = ease(.25, .7, t); Object.assign(J, both(2.6 * k * (1 - m) + .3 * m, .2, .1)); J.y = .35 * lim(1 - (t / .3) ** 2, 0, 1); J.hx = .4 * k - .8 * m; },
    swat: (J, t) => { const k = ease(-.38, -.05, t), m = ease(0, .16, t), a = lim(1 - (t / .36) ** 2, 0, 1); J.sr = 3 * k - 1.9 * m; J.er = .1; J.zr = .1; J.sl = .9 * k; J.y = .75 * a; J.tl = .5 * a; J.kl = -1.1 * a; J.kr = -.6 * a; J.hx = .4 * k; J.cyc = 1 - a; },
    pick: (J, t) => ACT.jump(J, t),
    tuck: J => { Object.assign(J, TUCK); J.lean -= .12; },
    down: (J, t) => { const k = ease(0, .34, t); Object.assign(J, TUCK); J.tip = -1.45 * k; J.y = .2 * k + .22 * Math.sin(Math.PI * Math.min(1, t / .34)); J.sl = 2 * k; J.tl = .35 * k; J.kl = -.9 * k; J.hx = .4 * k; J.cyc = 1 - k; },
    hit: (J, t) => { const k = ease(-.08, .3, t); Object.assign(J, both(1.5 * k + .2, .7, .4)); J.tip = -1.12 * k; J.y = .26 * k + .15 * Math.sin(Math.PI * Math.min(1, t / .3)); J.tr = .5 * k; J.kr = -1.1 * k; J.cyc = 1 - k; },
    wrap: (J, t) => { const k = ease(0, .2, t); Object.assign(J, both(1.75 * k + .2, .35, -.25)); J.lean = -.2 * k; J.hx = .3 * k; J.cyc = .4; },
    spike: (J, t) => { const k = ease(0, .3, t), m = ease(.35, .5, t), n = ease(.75, 1.1, t), h = n * Math.abs(Math.sin((t - .75) * 6)); J.sr = 3 * k - 2.3 * m + 2.3 * n; J.er = .3; J.lean = -.35 * m * (1 - n); Object.assign(J, n > .5 ? { sl: 2.9, zl: -.35, zr: .35 } : {}); J.y = .3 * h; J.cyc = 0; },
    dance: (J, t) => { const s = Math.sin(t * 9); Object.assign(J, both(1.4, 1.2)); J.sl += s * .7; J.sr -= s * .7; J.roll = s * .16; J.twist = Math.sin(t * 4.5) * .8; J.tl = Math.max(0, s) * .6; J.kl = -Math.max(0, s) * 1.1; J.tr = Math.max(0, -s) * .6; J.kr = -Math.max(0, -s) * 1.1; J.cyc = 0; },
    cheer: (J, t) => { const h = Math.abs(Math.sin(t * 6)); Object.assign(J, both(2.95, .15, -.35)); J.y = .32 * h; J.kl = J.kr = -.4 * (1 - h); J.tl = J.tr = .2 * (1 - h); J.cyc = .5; },
  };
  function pose(f, q, c, dt, o) {
    const { p } = f, dx = f.x === undefined ? 0 : c.x - f.x, dy = f.x === undefined ? 0 : c.y - f.y, d = Math.hypot(dx, dy);
    f.x = c.x; f.y = c.y;
    if (dt > 0 && d < 2) f.sp = damp(f.sp, d / dt / (o.rate || 1), 10, dt);
    f.ph += d * 2.3;
    const toward = a => Math.atan2(wx(a.y) - wx(c.y), wz(a.x) - wz(c.x)) + Math.PI, toQ = p.role === "Q" ? 0 : toward(q), act = o.acts?.get(p.i);     // Blick nach -Z bei 0
    let want = p.role === "Q" && o.coach && f.sp > 2.5 && act?.k === "tuck" ? null : p.role === "D" ? (f.sp > 4.2 && !p.rush ? null : toQ) : p.role === "R" && f.sp > 1.5 && o.T > 0 ? null : p.role === "R" && o.T > .3 ? toQ : 0;
    if (want === null) want = d > .002 ? Math.atan2(dy, dx) : f.yaw;
    if (o.huddle) want = p.role === "D" ? Math.PI + (p.num % 3 - 1) * .6 : p.role === "Q" ? 0 : toQ;
    if (act) {
      if (act.k === "toe") want = wx(c.y) > 0 ? -Math.PI / 2 : Math.PI / 2;
      else if (/hit|wrap/.test(act.k) && act.at) want = toward(act.at);
      else if (/down|dive|miss|spike|dance|tuck/.test(act.k) && f.sp < 2) want = f.yaw;
      else if (/chest|drop|swat|pick|reach|jump/.test(act.k) && f.sp < 2.5) want = toQ;
    }
    f.yaw = o.huddle ? want : turn(f.yaw, want, 9, dt || .016);
    f.root.position.set(wx(c.y), 0, wz(c.x)); f.root.rotation.y = f.yaw;
    const line = p.role === "L" || p.rush, hud = o.huddle && p.role !== "D", pre = o.T < 0 && !o.huddle, amp = Math.min(1, f.sp / 7), J = { ...REST, cyc: 1 }, odd = p.num % 2;
    J.lean -= .3 * amp; J.el += 1.1 * amp; J.er += 1.1 * amp;
    if (hud) Object.assign(J, both(.95, .25, .12), { lean: -.5, tl: .5, tr: .5, kl: -.85, kr: -.85, hx: .3 });
    else if (pre && line) Object.assign(J, { lean: -1.02, sl: odd ? 1 : .7, sr: odd ? .6 : 1.05, el: odd ? .1 : .9, er: odd ? .9 : .1, tl: 1.15, kl: -1.75, tr: .85, kr: -1.6, hx: .8 });
    else if (pre && p.role === "R") Object.assign(J, both(.35, .5), { lean: -.34, tl: .5, kl: -.65, tr: -.3, kr: -.35, hx: .2 });
    else if (pre && p.role === "D") Object.assign(J, both(.55, .7), { lean: -.42, tl: .5, kl: -.85, tr: .5, kr: -.85, hx: .3 });
    else if (line && o.T > .15 && !o.huddle && !act) { Object.assign(J, both(1.3, .5, .1), { lean: -.28 - .2 * amp, tl: .4, kl: -.7, tr: .15, kr: -.6 }); J.cyc = .7; }
    else if (o.huddle) Object.assign(J, both(-.1, .9, .3));                                         // Hände in die Hüfte
    // Oberkörper und Kopf drehen sich zum Ball
    const eye = o.eye && !line && !hud && o.T > 0 ? lim(wrapA(toward(o.eye) - f.yaw), -1.9, 1.9) : 0;
    if (act) { ACT[act.k](J, act.t); if (/chest|jump|one|drop|over|pick|swat|reach/.test(act.k) && act.t < .4) J.twist = lim(eye, -1, 1) * ease(-.5, -.1, act.t) * (1 - ease(.1, .4, act.t)) * (act.k === "over" ? .35 : .85); }
    J.hy = lim(eye - J.twist, -1.25, 1.25);
    f.j ||= { ...J }; const j = f.j, r = act ? 26 : 11; for (const k in REST) j[k] = damp(j[k], J[k], r * (o.rate < 1 && act ? 1.4 : 1), dt || 1);
    const s = Math.sin(f.ph), co = Math.cos(f.ph), A = amp * J.cyc, tl = j.tl + s * .95 * A, tr = j.tr - s * .95 * A, kl = j.kl - (.2 + 1.15 * Math.max(0, co)) * A, kr = j.kr - (.2 + 1.15 * Math.max(0, -co)) * A;
    const reachY = (a, b) => THIGH * Math.cos(a) + SHIN * Math.cos(a + b), hip = Math.max(.3, Math.min(HIP, Math.max(reachY(tl, kl), reachY(tr, kr)))) + Math.abs(co) * .05 * A;
    f.tip.position.y = j.y; f.tip.rotation.set(j.tip, 0, j.roll); f.up.position.y = hip; f.up.rotation.set(j.lean, j.twist, 0); f.head.rotation.set(j.hx - j.lean * .6, j.hy, 0);
    f.leg[0][0].position.y = f.leg[1][0].position.y = hip; f.leg[0][0].rotation.x = tl; f.leg[0][1].rotation.x = kl; f.leg[1][0].rotation.x = tr; f.leg[1][1].rotation.x = kr;
    const sw = act && /tuck/.test(act.k) ? [1, .15] : act ? [0, 0] : [1, 1];
    f.arm[0][0].rotation.set(j.sl - s * .9 * A * sw[0], 0, j.zl); f.arm[1][0].rotation.set(j.sr + s * .9 * A * sw[1], 0, j.zr); f.arm[0][1].rotation.x = j.el; f.arm[1][1].rotation.x = j.er;
    if (hud || pre) f.up.position.y += Math.sin(performance.now() / 420 + p.num) * .01;
  }

  function render(o) {
    const fk = o.coach ? o.coach.view : ""; if (fk !== frameKind || (fk && kit !== o.coach.team)) { frameKind = fk; kit = o.coach?.team; cs = null; if (team && lw > 4) drawMask(); }
    const now = performance.now(), dt = last ? Math.min(.05, (now - last) / 1000) : 0, sdt = dt * (o.rate || 1); last = now;
    const q = o.at(S.qbp), sp = prev && dt ? Math.hypot(q.x - prev.x, q.y - prev.y) / dt : 0; prev = q;
    bob += sp * dt * 2.4;
    // Blick: Spieler dreht den Kopf, nach dem Wurf folgt er dem Ball
    let wy = (o.huddle ? 0 : rest) - o.look * MAXYAW + o.turn, wp = (o.huddle ? -.36 : -.05) + o.tilt;
    const flying = o.ball && o.thrown > .12 && o.phase !== "live" && o.phase !== "pre";
    if (flying) {
      const X = wx(o.ball.y) - wx(q.y), Z = wz(o.ball.x) - wz(q.x), D = Math.max(3, Math.hypot(X, Z));
      wy = Math.atan2(-X, -Z); wp = Math.max(-.2, Math.min(.35, Math.atan2(o.h - EYE, D) * .7));
    }
    if (!o.focus || zoom < .02) { yaw = turn(yaw, o.turn ? wy : Math.max(-2.4, Math.min(2.4, wy)), flying ? 5 : 11, dt); pitch = damp(pitch, wp, o.tilt ? 11 : 5, dt); }
    const fall = o.sack && !calm ? Math.min(1, o.sinceEnd / 420) ** 2 : 0, sw = calm ? 0 : Math.min(1, sp / 4);
    cam.position.set(wx(q.y), EYE - fall * 1.6 + Math.abs(Math.sin(bob)) * .05 * sw, wz(q.x));
    cam.rotation.set(pitch + fall * .9, yaw, fall * .45);

    // Kamera zoomt aus dem Helm heraus auf den Fang, damit man die Bewegung sieht
    const aim = o.focus, AD = aim ? Math.max(4, Math.hypot(aim.x - q.x, aim.y - q.y)) : 0;
    zoom = damp(zoom, aim ? 1 : 0, aim ? 4.5 : 9, dt);
    if (aim && zoom > .02) { const Y = Math.atan2(-(wx(aim.y) - wx(q.y)), -(wz(aim.x) - wz(q.x))), k = ease(0, .7, zoom); yaw = turn(yaw, Y, 14 * k, dt); pitch = damp(pitch, Math.atan2(aim.h - .4 - cam.position.y, AD), 12 * k, dt); cam.position.y += .55 * k; cam.rotation.set(pitch, yaw, 0); }
    if (o.menu) { orbit += dt * (calm ? 0 : .07); const C = { x: wx(q.y), z: wz(q.x) - 1.2 }, a = orbit + .9, r = 9.5; cam.position.set(C.x + Math.sin(a) * r, 2.7 + Math.sin(orbit * .8) * .7, C.z + Math.cos(a) * r); cam.lookAt(C.x, 2.5, C.z); }
    let cf = 0;
    if (o.coach) {                                  // Seitenlinie oder Booth: Kamera außerhalb, folgt dem Ball
      const c = o.coach, booth = c.view === "booth", B = o.ball && !o.huddle ? o.ball : { x: S.los - (o.huddle ? 5 : 1.5), y: S.ball[0].y }, h = o.ball && !o.huddle ? Math.min(o.h, 9) : 1.2, x = wx(B.y), z = wz(B.x);
      const px = c.side * (edgeX + (booth ? 30 : 1.5)), pz = booth ? lim(z * .7 - 18 - (wz(S.los) - z) * .1, -104, -16) : wz(S.los) + 2.6, py = booth ? 23 : EYE + .1;
      if (!cs || Math.abs(cs.pz - pz) > 40) cs = { x, z, h, pz }; const r = o.thrown > 0 && o.phase === "air" ? 7 : 4.5; cs.x = damp(cs.x, x, r, dt); cs.z = damp(cs.z, z, r, dt); cs.h = damp(cs.h, h, r, dt); cs.pz = damp(cs.pz, pz, booth ? 1.2 : 1.8, dt);
      cam.position.set(px, py, cs.pz); const D = Math.max(6, Math.hypot(cs.x - px, cs.z - cs.pz)); cam.lookAt(cs.x, (booth ? .5 : .5) + cs.h * .35 - (o.card ? D * (booth ? .1 : .13) : 0), cs.z);
      cf = lim(2 * Math.atan((booth ? o.huddle ? 11 : 15 : o.huddle ? 5.5 : 6.2) / D) * 180 / Math.PI, 18, booth ? 40 : 62) * (W < H ? 1.25 : 1);
    }
    const fz = cf || (aim ? lim(2 * Math.atan(1.95 / AD) * 180 / Math.PI, 11, base) : base), fov = o.menu ? 52 : Math.exp(Math.log(cam.fov) + (Math.log(fz) - Math.log(cam.fov)) * (1 - Math.exp(-5 * dt)));
    if (Math.abs(fov - cam.fov) > .01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    dome.position.copy(cam.position); sun.target.position.set(cam.position.x * .6, 0, wz(aim ? aim.x : q.x + (o.menu ? 0 : 9))); if (aim) sun.target.position.x = wx(aim.y); if (o.coach) sun.target.position.set(cs.x, 0, cs.z); sun.position.copy(sun.target.position).add(v.set(-30, 60, 25));
    for (const f of figs) {
      let c = o.at(f.p); const D = Math.hypot(c.x - q.x, c.y - q.y);
      if (aim && f.p.role === "D" && !o.acts?.has(f.p.i) && Math.hypot(c.x - aim.x, c.y - aim.y) < 3) {       // Verteidiger vor dem Fänger rückt optisch zur Seite
        const ux = (aim.x - q.x) / AD, uy = (aim.y - q.y) / AD, s = (c.y - q.y) * ux - (c.x - q.x) * uy, want = (Math.sign(s) || 1) * Math.max(Math.abs(s), .95); f.side = damp(f.side || 0, want - s, 6, dt); c = { x: c.x - uy * f.side, y: c.y + ux * f.side };
      } else f.side = 0;
      if (o.sack && !o.coach && f.p.role !== "Q" && D < 1.7 && D > .01) c = { x: q.x + (c.x - q.x) / D * 1.7, y: q.y + (c.y - q.y) / D * 1.7 };       // Abstand zum Helm
      pose(f, q, c, dt, { T: o.T, huddle: o.huddle, acts: o.acts, eye: o.ball && o.thrown > 0 ? o.ball : null, rate: o.rate, coach: o.coach });
      const inWay = aim && zoom > .25 && D < AD - 2.5 && !o.acts?.has(f.p.i) && Math.abs(wrapA(Math.atan2(c.y - q.y, c.x - q.x) - Math.atan2(aim.y - q.y, aim.x - q.x))) < .06 + 1 / Math.max(1, D);
      f.root.visible = o.coach ? true : f.p.role === "Q" ? !!o.menu : (D > .85 || o.sack) && !inWay;       // nicht mit der Kamera in einer Figur stecken, Sicht auf den Fang frei
    }

    weather(now, dt);

    // Hände: halten den Ball unten im Bild, beim Wurf schwingt der rechte Arm durch
    const th = o.thrown >= 0 ? Math.min(1, o.thrown / .35) : 0, show = o.held || (o.thrown >= 0 && o.thrown < .35 && o.phase !== "pre") || (o.phase !== "pre" && o.T > .2 && o.T < .55);
    hands.visible = show && !fall && !o.huddle && !o.coach; handBall.visible = o.held && !o.coach;
    hands.position.set(.1, -.36 - (o.held ? 0 : .06) + Math.sin(bob * 2) * .012 * sw, -.62); hands.scale.setScalar(.85);
    hands.userData.r.position.set(-.06 * th, Math.sin(th * Math.PI) * .5, -.45 * th); hands.userData.r.rotation.x = -th * 1.3; hands.userData.l.position.y = -th * .5;

    ballM.visible = !!o.ball && !o.held;
    if (o.ball) {
      v.set(wx(o.ball.y), Math.max(.1, o.h), wz(o.ball.x));
      const hold = o.hold && figs.find(f => f.p === o.hold.p);
      if (o.loose && !loose) { const m = v.clone().sub(prevBall).setY(0), n = m.length() > .01 ? m.normalize() : m.set(0, 0, -1), k = o.loose; loose = { p: v.clone(), v: k === "swat" ? new THREE.Vector3(n.z * 4 + n.x, -1, -n.x * 4 + n.z) : k === "drop" ? n.clone().multiplyScalar(1.6).setY(2.2) : k === "spike" ? new THREE.Vector3(.6, -9, -1.5) : n.clone().multiplyScalar(8).setY(-3) }; }
      if (loose && o.loose) {
        loose.v.y -= 10.7 * sdt; loose.p.addScaledVector(loose.v, sdt); if (loose.p.y < .12) { loose.p.y = .12; loose.v.y = Math.abs(loose.v.y) > 1 ? -loose.v.y * .52 : 0; loose.v.x = loose.v.x * .6 + (loose.v.y ? .7 : 0); loose.v.z *= .6; }
        v.copy(loose.p); spin += sdt * 9 * Math.min(1, loose.v.length());
      } else { loose = null; if (hold && o.hold.k > 0) {                         // Ball klebt an den Händen
        hold.root.updateMatrixWorld(true); const a = hold.hands[1].getWorldPosition(new THREE.Vector3()), b = hold.hands[0].getWorldPosition(up3b); if (!o.hold.one) a.lerp(b, .5 * (1 - (o.hold.tuck || 0))); v.lerp(a, o.hold.k);
      } }
      const m = v.clone().sub(prevBall), fly = o.phase === "air" && o.T > 0; spin += dt * (fly ? 22 : 0);
      if (hold && o.hold.k > .9) { ballM.quaternion.setFromEuler(new THREE.Euler(Math.PI / 2 - .3, hold.yaw, .3)); }
      else if (m.length() > .01 && m.length() < 5) { ballM.quaternion.setFromUnitVectors(up3, m.normalize()); ballM.rotateY(spin); if (loose) ballM.rotateX(spin); }
      ballM.position.copy(v); prevBall.copy(v); ballM.scale.setScalar(1.25);
      if (fly) { trail.push(v.clone()); if (trail.length > 9) trail.shift(); } else if (trail.length) trail.shift();
    } else trail.length = 0;
    const tp = tail.geometry.attributes.position.array; for (let i = 0; i < 9; i++) { const a = trail[i]; tp.set(a ? [a.x, a.y, a.z] : [0, -9, 0], i * 3); } tail.geometry.attributes.position.needsUpdate = true;
    for (const e of o.events || []) {
      const X = wx(e.y), Z = wz(e.x);
      if (e.k === "td") { cheer = 1.6; for (let i = 0; i < 6; i++) burst(X + (i - 2.5) * 1.6, 5 + i % 3, Z - 1, 40, [TEAM[S.off].trim, TEAM[S.off].shirt, "#ffd21f", "#ffffff"], 3.2, 3, 3.4); }
      else if (e.k === "big") cheer = Math.max(cheer, .9);
      else burst(X, .1, Z, 26, sky0.kind === "snow" ? ["#ffffff", "#dfe8f0"] : sky0.kind === "rain" ? ["#9fc0d8", "#2f7a42"] : ["#2f8a48", "#5b4a26", "#1c5f31"], 2.4, 2.4, .8);
    }
    life3d(now, sdt);
    R.setRenderTarget(rt); R.render(scene, cam); R.setRenderTarget(null); R.render(screen, flatCam);
    // Helm wippt minimal gegen die Kopfdrehung, in ganzen Spielpixeln
    const px = W / lw, ty = Math.sin(bob * 2) * 1.6 * sw, dyaw = Math.atan2(Math.sin(wy - yaw), Math.cos(wy - yaw));
    sx = damp(sx, calm ? 0 : Math.max(-5, Math.min(5, dyaw * 9)), 12, dt); sy = damp(sy, calm ? 0 : ty, 14, dt);
    maskCv.style.transform = `translate(${Math.round(sx) * px}px,${Math.round(sy) * px}px) scale(1.05)`; if (o.coach) maskCv.style.transform = "none";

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
  return { load, size, render, venue, set, board, yaw: () => yaw };
}
