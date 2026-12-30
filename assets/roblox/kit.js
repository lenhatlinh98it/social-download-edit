// Roblox tab kit: blocky characters in a suburban town (and six indoor rooms), staged and filmed from a shot list.
// The page gets window.ROBLOX = { pkg: {time, cast, shots}, cuts: [[t0, t1], ...], words: [[t0, t1, word], ...],
// captions: bool } and exposes window.roblox = { frames, shots, seek(f) }. Every frame is drawn on its own (seek).
// See README.md for the package format.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

const RB = window.ROBLOX || {};
const PKG = RB.pkg || { time: "dusk", cast: {}, shots: [] };
const W = 1080, H = 1920, FPS = 30;
const TIMES = {
  day: { top: 0x3d8fe0, mid: 0x86c3f2, hor: 0xd6eeff, fog: 0xcfe4f5, sun: 0xfff2dc, sunI: 2.7, up: 0.8, sky: 0xd4e8ff, ground: 0x7a9a5a,
    hemi: 1.0, lit: 0, lamp: 0.2, exp: 1.0, glow: 0.25, clouds: true, mount: [0x7f9cc0, 0x8aa6c8, 0x7393b8], win: 0xcfe9ff },
  dusk: { top: 0x4a5fa8, mid: 0xb58bb5, hor: 0xffb48a, fog: 0xd9a3a0, sun: 0xffb98a, sunI: 3.0, up: 0.45, sky: 0x9fa8e0, ground: 0x4f5a3a,
    hemi: 1.05, lit: 1.6, lamp: 3, exp: 1.05, glow: 0.6, clouds: false, mount: [0x3a3f6a, 0x4a4878, 0x33395e], win: 0xffb48a },
  night: { top: 0x070b22, mid: 0x111a40, hor: 0x2a3366, fog: 0x141a38, sun: 0xa8b8ff, sunI: 0.8, up: 0.65, sky: 0x5868a8, ground: 0x1a2030,
    hemi: 0.6, lit: 2.4, lamp: 5, exp: 1.15, glow: 0, clouds: false, stars: true, mount: [0x161b3a, 0x1c2045, 0x121733], win: 0x1c2652 },
};
TIMES.rain = { top: 0x5d6874, mid: 0x7d8792, hor: 0xa3abb3, fog: 0x8f98a2, sun: 0xdfe6ee, sunI: 1.3, up: 0.85, sky: 0xb4bcc6, ground: 0x4f5e48,
  hemi: 1.15, lit: 1.0, lamp: 1.5, exp: 1.0, glow: 0, clouds: true, cloud: 0x8d939b, mount: [0x5f6a78, 0x68737f, 0x56616e], win: 0x8a96a4 };
const TIME0 = TIMES[PKG.time] ? PKG.time : "dusk";
let TM = TIMES[TIME0];

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = TM.exp;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
{ const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.35; }

// ---------------------------------------------------------------- helpers
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, metalness: 0, ...o });
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
let ROOT = scene;
function mesh(geo, mat, x = 0, y = 0, z = 0, parent = ROOT, shadow = true) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
}
const rbox = (w, h, d, r = 0.12) => new RoundedBoxGeometry(w, h, d, 3, r);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const ss = (a, b, t) => { const x = Math.min(Math.max((t - a) / (b - a), 0), 1); return x * x * (3 - 2 * x); };
const lerp = (a, b, k) => a + (b - a) * k;
const col = (v, d) => (typeof v === "string" && /^#?[0-9a-f]{6}$/i.test(v) ? parseInt(v.replace("#", ""), 16) : typeof v === "number" ? v : d);
const label = (text, w, h, bg, fg, font) => canvasTex(w, h, (x) => {
  x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = fg; x.font = font; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(text, w / 2, h / 2 + 2, w - 16);
});

// ---------------------------------------------------------------- sky, sun, haze
let SKYU, STARS, CLOUDS, cloudMat, MOUNT_MATS, GRASSM;
const SKYGROUP = new THREE.Group(); scene.add(SKYGROUP);
{
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(TM.top) }, mid: { value: new THREE.Color(TM.mid) }, hor: { value: new THREE.Color(TM.hor) }, glow: { value: TM.glow } },
    vertexShader: "varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
    fragmentShader: `uniform vec3 top, mid, hor; uniform float glow; varying vec3 p;
      void main(){ float y = p.y; vec3 c = mix(hor, mid, smoothstep(0.0, 0.16, y)); c = mix(c, top, smoothstep(0.14, 0.55, y));
        float s = pow(max(dot(normalize(p), normalize(vec3(-0.55, 0.12, -0.83))), 0.), 24.); c += vec3(1., .75, .45) * s * glow;
        gl_FragColor = vec4(c, 1.); }` });
  SKYU = m.uniforms; SKYGROUP.add(new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), m));
  { STARS = new THREE.Group(); SKYGROUP.add(STARS);
    const pts = []; for (let i = 0; i < 1400; i++) { const a = rnd() * Math.PI * 2, y = 0.08 + rnd() * 0.9, r = Math.sqrt(1 - y * y); pts.push(Math.cos(a) * r * 1700, y * 1700, Math.sin(a) * r * 1700); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
    STARS.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false })));
    const moon = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), new THREE.MeshBasicMaterial({ color: 0xfff6d8, fog: false }));
    moon.position.set(-700, 700, -1100); STARS.add(moon);
  }
  { CLOUDS = new THREE.Group(); SKYGROUP.add(CLOUDS);
    const cm = cloudMat = std(0xffffff, { roughness: 1, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0.25 });
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2, r = 380 + rnd() * 420, cx = Math.cos(a) * r, cz = Math.sin(a) * r - 60, cy = 150 + rnd() * 110;
      for (let k = 0; k < 6; k++) { const s = 16 + rnd() * 18; const m = mesh(new THREE.IcosahedronGeometry(s, 2), cm, cx + (k - 2.5) * 20 + rnd() * 8, cy + rnd() * 10, cz + rnd() * 16, CLOUDS, false); m.scale.y = 0.7; }
    }
  }
}
scene.fog = new THREE.Fog(TM.fog, 260, 1500);
const sun = new THREE.DirectionalLight(TM.sun, TM.sunI); sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(TM.sky, TM.ground, TM.hemi); scene.add(hemi);

// ---------------------------------------------------------------- the town (one group, hidden for indoor shots)
const TOWN = new THREE.Group(); scene.add(TOWN); ROOT = TOWN;
const pineMat = [0, 1, 2].map((i) => std([0x24503a, 0x2d5e40, 0x1f4632][i], { flatShading: true }));
const pineGeo = (() => {
  const parts = [new THREE.CylinderGeometry(0.5, 0.7, 3, 6).translate(0, 1.5, 0)];
  for (let i = 0; i < 3; i++) parts.push(new THREE.ConeGeometry(4.2 - i * 1.1, 5.5 - i * 0.8, 7).translate(0, 4.5 + i * 3.2, 0));
  return mergeGeometries(parts.map((g) => g.toNonIndexed()));
})();
function pines(list, parent = TOWN) {
  for (let m = 0; m < 3; m++) {
    const sub = list.filter((_, i) => i % 3 === m);
    const im = new THREE.InstancedMesh(pineGeo, pineMat[m], sub.length); im.castShadow = true; im.receiveShadow = true;
    const M = new THREE.Matrix4();
    sub.forEach(([x, z, s], i) => { M.compose(new THREE.Vector3(x, 0, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6), new THREE.Vector3(s, s, s)); im.setMatrixAt(i, M); });
    parent.add(im);
  }
}
{
  const mm = MOUNT_MATS = TM.mount.map((c) => std(c, { flatShading: true, roughness: 1 }));
  for (let i = 0; i < 18; i++) {
    const a = -Math.PI * 0.95 + (i / 17) * Math.PI * 0.9, r = 820 + rnd() * 200;
    const m = mesh(new THREE.IcosahedronGeometry(1, 2), mm[i % 3], Math.cos(a) * r * 1.2, -40, Math.sin(a) * r, TOWN, false);
    m.scale.set(230 + rnd() * 160, 230 + rnd() * 140, 200 + rnd() * 100);
  }
  const ring = [];
  for (let i = 0; i < 520; i++) { const a = -Math.PI * 0.97 + rnd() * Math.PI * 0.94, r = 330 + rnd() * 380; ring.push([Math.cos(a) * r * 1.15, Math.sin(a) * r, 1.2 + rnd() * 1.6]); }
  pines(ring);
}

const ROAD = 20, WALK = 7, CURB = 0.35;
const XR = [-120, 0, 120], ZR = [70, -60, -190];
const XSPAN = [-300, 300], ZSPAN = [260, -340];
function segments(a, b, crossing) {
  let lo = Math.min(a, b); const hi = Math.max(a, b), out = [];
  for (const [c0, c1] of crossing.map((c) => [c - ROAD / 2 - WALK, c + ROAD / 2 + WALK]).sort((p, q) => p[0] - q[0])) { if (c0 > lo) out.push([lo, c0]); lo = Math.max(lo, c1); }
  if (lo < hi) out.push([lo, hi]); return out;
}
{
  const grass = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#5e9e44"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { x.fillStyle = rnd() < 0.5 ? "rgba(255,255,200,0.05)" : "rgba(0,40,0,0.06)"; x.fillRect(rnd() * w, rnd() * h, 3, 3); }
  }, [160, 160]);
  mesh(new THREE.PlaneGeometry(1400, 1400), GRASSM = std(0xffffff, { map: grass, roughness: 1 }), 0, 0, -40, TOWN, false).rotation.x = -Math.PI / 2;
  const asphalt = canvasTex(256, 256, (x, w, h) => {
    x.fillStyle = "#3b3e45"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? "255,255,255" : "0,0,0"},${rnd() * 0.07})`; x.fillRect(rnd() * w, rnd() * h, 2, 2); }
  });
  const roadMat = (len) => { const t = asphalt.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, len / ROAD); return std(0xffffff, { map: t, roughness: 0.92 }); };
  const white = std(0xf2f2f2, { roughness: 0.6 }), yellow = std(0xe8c33a, { roughness: 0.6 });
  const slab = canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#c9ccd2"; x.fillRect(0, 0, w, h); x.strokeStyle = "#a9adb5"; x.lineWidth = 6; x.strokeRect(0, 0, w, h); });
  const sideMat = (len) => { const t = slab.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, len / WALK); const g = std(0xb9bdc4); return [g, g, std(0xffffff, { map: t }), g, g, g]; };
  for (const x of XR) {
    const len = ZSPAN[0] - ZSPAN[1];
    mesh(new THREE.PlaneGeometry(ROAD, len), roadMat(len), x, 0.06, (ZSPAN[0] + ZSPAN[1]) / 2, TOWN, false).rotation.x = -Math.PI / 2;
    for (const [s, e] of segments(ZSPAN[0], ZSPAN[1], ZR)) {
      const L = e - s, zc = (s + e) / 2;
      for (const sd of [-1, 1]) mesh(box(WALK, CURB, L), sideMat(L), x + sd * (ROAD / 2 + WALK / 2), CURB / 2, zc, TOWN, false);
      for (let z = s + 4; z < e - 4; z += 14) mesh(box(0.4, 0.03, 6), yellow, x, 0.12, z, TOWN, false);
      for (const sd of [-1, 1]) mesh(box(0.35, 0.03, L), white, x + sd * (ROAD / 2 - 1.0), 0.12, zc, TOWN, false);
    }
  }
  for (const z of ZR) {
    const len = XSPAN[1] - XSPAN[0];
    const r = mesh(new THREE.PlaneGeometry(ROAD, len), roadMat(len), 0, 0.07, z, TOWN, false); r.rotation.x = -Math.PI / 2; r.rotation.z = Math.PI / 2;
    for (const [s, e] of segments(XSPAN[0], XSPAN[1], XR)) {
      const L = e - s, xc = (s + e) / 2;
      for (const sd of [-1, 1]) mesh(box(WALK, CURB, L), sideMat(L), xc, CURB / 2, z + sd * (ROAD / 2 + WALK / 2), TOWN, false).rotation.y = Math.PI / 2;
      for (let xx = s + 4; xx < e - 4; xx += 14) mesh(box(6, 0.03, 0.4), yellow, xx, 0.13, z, TOWN, false);
    }
    for (const x of XR) for (const sd of [-1, 1]) {
      for (let k = -4; k <= 4; k++) mesh(box(1.2, 0.03, 4.5), white, x + k * 2.1, 0.14, z + sd * (ROAD / 2 + 3), TOWN, false);
      for (let k = -4; k <= 4; k++) mesh(box(4.5, 0.03, 1.2), white, x + sd * (ROAD / 2 + 3), 0.14, z + k * 2.1, TOWN, false);
    }
  }
}

const SIDING = ["#efe2c4", "#cfd9e6", "#e9c8c0", "#d6e2c8", "#e8dfcf", "#c9c3d9", "#f3ead8", "#bfd0d8", "#f2c46b", "#a8d0b0", "#e8a493", "#9cbbe0", "#f4f4f2", "#d9b3d9"];
const ROOFS = [0x4a2f2a, 0x3a3540, 0x5a3a2a, 0x2f3646, 0x6b3a30, 0x3d5a46, 0x7a2e2a, 0x55585e];
const sidingTex = (c) => canvasTex(256, 256, (x, w, h) => {
  x.fillStyle = c; x.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 16) { x.fillStyle = "rgba(0,0,0,0.13)"; x.fillRect(0, y + 13, w, 3); x.fillStyle = "rgba(255,255,255,0.12)"; x.fillRect(0, y, w, 2); }
}, [3, 3]);
const brickTex = canvasTex(512, 512, (x, w, h) => {
  x.fillStyle = "#c9b8a8"; x.fillRect(0, 0, w, h);
  for (let r = 0; r < h / 14; r++) for (let c = -1; c < w / 32 + 1; c++) {
    const o = (r % 2) * 16, v = 0.85 + rnd() * 0.3;
    x.fillStyle = `rgb(${Math.round(166 * v)},${Math.round(72 * v)},${Math.round(52 * v)})`; x.fillRect(c * 32 + o + 1.5, r * 14 + 1.5, 29, 11);
  }
}, [4, 4]);
const trim = std(0xf4f1ea, { roughness: 0.55 });
const glassDay = std(0x6f8fa8, { roughness: 0.12, metalness: 0.2, envMapIntensity: 1.5 });
const glassLit = std(0xffd49a, { roughness: 0.3, emissive: 0xffb663, emissiveIntensity: TM.lit });
function windowAt(grp, wx, wy, z, lit) {
  mesh(box(3.0, 3.6, 0.3), trim, wx, wy, z + 0.1, grp);
  mesh(box(2.4, 3.0, 0.32), lit ? glassLit : glassDay, wx, wy, z + 0.12, grp, false);
  mesh(box(0.18, 3.0, 0.36), trim, wx, wy, z + 0.14, grp, false); mesh(box(2.4, 0.18, 0.36), trim, wx, wy, z + 0.14, grp, false);
}
function gable(w, d, rh, mat) {
  const ow = w / 2 + 1.2, s = new THREE.Shape(); s.moveTo(-ow, 0); s.lineTo(ow, 0); s.lineTo(0, rh); s.lineTo(-ow, 0);
  const g = new THREE.ExtrudeGeometry(s, { depth: d + 2.4, bevelEnabled: false }); g.translate(0, 0, -(d + 2.4) / 2);
  return new THREE.Mesh(g, mat);
}
function house(grp, i) {
  // style 0 classic gable with porch, 1 modern flat roof, 2 cottage with a steep roof, 3 wide ranch with a garage
  const style = i % 4, fence = Math.floor(i / 4) % 3, w = style === 3 ? 22 : 14 + (i % 3) * 2, d = 12;
  const two = style === 1 || (style === 0 && i % 8 < 4), h = two ? 15 : style === 3 ? 8 : 9;
  const wall = style === 1 ? std(pick([0xf2f2f0, 0x3a3d44, 0xd8d4cc, 0x6b7a8a, 0xe8d8b8]), { roughness: 0.7 }) : std(0xffffff, { map: sidingTex(pick(SIDING)) });
  mesh(box(w, h, d), wall, 0, h / 2, -d / 2, grp);
  const roofM = std(pick(ROOFS), { roughness: 0.85 });
  const lit = () => rnd() < 0.55;
  const doorM = std(pick([0x8a2b25, 0x2c4f73, 0x3b6a45, 0x5a3b2a, 0xd8a12a, 0x2a2a2a, 0x7a3a8a]));
  if (style === 1) {
    mesh(box(w + 0.6, 0.8, d + 0.6), std(0x2a2c30), 0, h + 0.4, -d / 2, grp);
    mesh(box(w * 0.34, h - 1, 0.3), std(0x9a6a40, { roughness: 0.7 }), -w * 0.3, (h - 1) / 2 + 0.5, 0.05, grp);
    for (const y of [4.4, 11.2]) { const lt = lit(); mesh(box(w * 0.44, 3.8, 0.3), lt ? glassLit : glassDay, w * 0.2, y, 0.12, grp, false); mesh(box(w * 0.46, 0.25, 0.5), std(0x2a2c30), w * 0.2, y - 2, 0.2, grp, false); }
    mesh(box(5, 0.35, 2.6), std(0x2a2c30), 0, 5.8, 1.2, grp);
    mesh(box(6, 0.4, 3), std(0xb3b0a8), 0, 0.2, 1.5, grp);
  } else {
    for (const sx of [-1, 1]) mesh(box(0.6, h, 0.6), trim, sx * w / 2, h / 2, 0, grp);
    const rh = style === 2 ? 8.5 : style === 3 ? 3.6 : two ? 6 : 5.5;
    const r = gable(w, d, rh, roofM); r.position.set(0, h, -d / 2); r.castShadow = r.receiveShadow = true; grp.add(r);
    const gs = new THREE.Shape(); gs.moveTo(-w / 2, 0); gs.lineTo(w / 2, 0); gs.lineTo(0, rh - 0.9); gs.lineTo(-w / 2, 0);
    mesh(new THREE.ShapeGeometry(gs), wall, 0, h, 0.01, grp);
    if (style !== 3) mesh(box(1.6, 5, 1.6), std(style === 2 ? 0x8a847a : 0x8a4a3a), w / 4, h + 4.5, -d / 2, grp);
    if (style === 2) { mesh(box(w + 0.2, 1.6, d + 0.2), std(0x9a948a, { roughness: 1 }), 0, 0.8, -d / 2, grp); windowAt(grp, 0, h + 3.2, 0, lit()); }
    const wxs = style === 3 ? [-8.5, -4.5] : [-w / 4 - 0.6, w / 4 + 0.6];
    for (const wx of wxs) { windowAt(grp, wx, 4.2, 0, lit());
      if (style === 2) { mesh(box(3.2, 0.6, 0.8), std(0x7a4a2a), wx, 2.2, 0.5, grp); for (let k = 0; k < 4; k++) mesh(new THREE.IcosahedronGeometry(0.35, 0), std(pick([0xe74c3c, 0xf1c40f, 0xe84a9a, 0xffffff])), wx - 1.2 + k * 0.8, 2.7, 0.5, grp, false); } }
    if (two) for (const wx of wxs) windowAt(grp, wx, 11, 0, lit());
    if (style === 3) { mesh(box(7.4, 6, 0.3), std(0xf0eee8), 6.5, 3, 0.12, grp); for (let k = 1; k < 5; k++) mesh(box(7.2, 0.12, 0.36), std(0xc8c4bc), 6.5, k * 1.2, 0.15, grp, false);
      mesh(new THREE.PlaneGeometry(7.4, 11), std(0xa8a6a0), 6.5, 0.04, 5.6, grp, false).rotation.x = -Math.PI / 2; }
    if (style === 0) { mesh(box(7, 0.5, 3.4), std(0xb3b0a8), 0, 0.25, 1.7, grp);
      for (const sx of [-3, 3]) mesh(box(0.35, 4.6, 0.35), trim, sx, 2.5, 3.2, grp);
      mesh(box(7.6, 0.4, 3.8), roofM, 0, 5.0, 1.7, grp); }
    else if (style === 2) { mesh(box(4.4, 0.3, 2), roofM, 0, 5.9, 0.9, grp).rotation.x = 0.25; mesh(box(4, 0.5, 2), std(0xb3b0a8), 0, 0.25, 1, grp); }
  }
  mesh(box(3, 5.4, 0.3), trim, 0, 2.7, 0.1, grp);
  mesh(box(2.3, 4.9, 0.35), doorM, 0, 2.45, 0.15, grp);
  mesh(box(2.6, 0.1, 9), std(0xbdbab2), 0, 0.06, 7.5, grp, false);
  for (const sx of [-1, 1]) {
    const L = w / 2 - 2, cx = sx * (w / 4 + 1);
    if (fence === 0) { const pk = std(0xf4f1ea); mesh(box(L, 0.25, 0.15), pk, cx, 1.3, 11.5, grp); for (let k = 0; k < L / 0.9; k++) mesh(box(0.35, 1.8, 0.15), pk, sx * (2.2 + k * 0.9), 0.9, 11.5, grp); }
    else if (fence === 1) mesh(rbox(L, 2.0, 1.1, 0.35), std(0x3d6e34, { roughness: 1 }), cx, 1.0, 11.5, grp);
    else mesh(box(L, 1.1, 0.9), std(0xa39a8c, { roughness: 1 }), cx, 0.55, 11.5, grp);
  }
  for (const sx of [-1, 1]) for (let k = 0; k < 2; k++) mesh(new THREE.IcosahedronGeometry(1.1 + rnd() * 0.4, 1), std(pick([0x3f6f34, 0x4a7d3a, 0x355f2e]), { flatShading: true }), sx * (2.6 + k * 2.2), 1.0, 1.0, grp);
  const mb = new THREE.Group(); mb.position.set(2.2, 0, 12.6); grp.add(mb);
  mesh(box(0.25, 2.8, 0.25), std(0x5a4030), 0, 1.4, 0, mb); mesh(rbox(0.8, 0.7, 1.3, 0.25), std(pick([0x2f3a5a, 0xa83a2a, 0x2a5a3a, 0x222222])), 0, 3, 0, mb);
}
function brickBlock(grp, i) {
  const w = 26, h = 21, d = 18, b = std(0xffffff, { map: brickTex, roughness: 0.9 });
  mesh(box(w, h, d), b, 0, h / 2, -d / 2, grp);
  mesh(box(w + 0.8, 1.2, d + 0.8), std(0x8d7f73), 0, h + 0.6, -d / 2, grp);
  for (let fl = 0; fl < 2; fl++) for (let k = -2; k <= 2; k++) windowAt(grp, k * 5, 10 + fl * 6.5, 0, rnd() < 0.6);
  mesh(box(w - 2, 5, 0.4), std(0x2e3a3a, { roughness: 0.4 }), 0, 3.2, 0.2, grp);
  mesh(box(w - 4, 3.6, 0.42), glassLit, 0, 3.2, 0.25, grp, false);
  mesh(box(w, 1.0, 2.4), std(i % 2 ? 0x2f6b4a : 0x8a2b2b), 0, 6.4, 1.1, grp);
}
const leaves = PKG.time === "day" ? [0x5fae45, 0x4f9a3c, 0x78b84a, 0xd9a02c] : [0xe0a32c, 0xd98a2b, 0xc9b23a, 0x9a9e3a];
const leafMat = leaves.map((c) => std(c, { flatShading: true }));
function tree(x, z, s = 1, parent = TOWN) {
  mesh(new THREE.CylinderGeometry(0.45 * s, 0.6 * s, 6 * s, 7), std(0x5e4030), x, 3 * s, z, parent);
  const m = pick(leafMat);
  for (let k = 0; k < 3; k++) mesh(new THREE.IcosahedronGeometry((2.8 - k * 0.5) * s, 1), m, x + (rnd() - 0.5) * 2 * s, (6.5 + k * 1.8) * s, z + (rnd() - 0.5) * 2 * s, parent);
}
const lampHead = std(0xfff0c8, { emissive: 0xffd08a, emissiveIntensity: TM.lamp });
function lamp(x, z, ang, parent = TOWN, y = CURB) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ang; parent.add(g);
  const k = std(0x26282c, { roughness: 0.5 });
  mesh(new THREE.CylinderGeometry(0.18, 0.26, 12, 10), k, 0, 6, 0, g);
  mesh(box(0.22, 0.22, 3), k, 0, 12, 1.4, g);
  mesh(box(0.9, 0.35, 0.9), lampHead, 0, 11.75, 2.8, g, false);
}
const HOUSE_OFF = ROAD / 2 + WALK + 13;
const HOUSES = [], BRICKS = [];   // z of the main street's west-side houses / brick blocks (the street stages)
function along(axis, c, from, to, cross) {
  for (const [s, e] of segments(from, to, cross)) for (const sd of [-1, 1]) for (let p = s + 18; p < e - 16; p += 27) {
    const near = cross.some((q) => Math.abs(q - p) < 34);
    if (axis === "x" && near) continue;
    const g = new THREE.Group(); TOWN.add(g);
    if (axis === "z") { g.position.set(c + sd * HOUSE_OFF, 0, p); g.rotation.y = sd > 0 ? -Math.PI / 2 : Math.PI / 2; }
    else { g.position.set(p, 0, c + sd * HOUSE_OFF); g.rotation.y = sd > 0 ? Math.PI : 0; }
    const idx = Math.floor(rnd() * 100), brick = axis === "z" && near && rnd() < 0.7;
    if (brick) brickBlock(g, idx); else house(g, idx);
    if (axis === "z" && c === 0 && sd < 0) (brick ? BRICKS : HOUSES).push(p);
    const main = axis === "z" && c === 0 && sd < 0;   // the main street's stage side: trees stand in the yards, not on the sidewalk
    const tx = axis === "z" ? c + sd * (main ? ROAD / 2 + WALK + 4.5 : ROAD / 2 + WALK - 1.4) : p + 13, tz = axis === "z" ? p + (main ? 13.5 : 13) : c + sd * (ROAD / 2 + WALK - 1.4);
    if (rnd() < 0.8) tree(tx, tz, 0.9 + rnd() * 0.35);
    if (Math.round(p) % 2 === 0) lamp(axis === "z" ? c + sd * (ROAD / 2 + 1.0) : p - 6, axis === "z" ? p - 6 : c + sd * (ROAD / 2 + 1.0), axis === "z" ? (sd > 0 ? -Math.PI / 2 : Math.PI / 2) : (sd > 0 ? Math.PI : 0));
  }
}
for (const x of XR) along("z", x, ZSPAN[0], ZSPAN[1], ZR);
for (const z of ZR) along("x", z, XSPAN[0], XSPAN[1], XR);
{ const l = []; for (let i = 0; i < 260; i++) { const a = rnd() * Math.PI * 2, r = 330 + rnd() * 60; l.push([Math.cos(a) * r, Math.sin(a) * r - 40, 1.1 + rnd() * 0.8]); } pines(l); }
HOUSES.sort((a, b) => b - a); BRICKS.sort((a, b) => b - a);

// cars
const HEADM = std(0xfff4d8, { emissive: 0xfff0c0, emissiveIntensity: 0.1 });
const tyre = std(0x1a1a1a, { roughness: 0.9 }), carGlass = std(0x22303d, { roughness: 0.1, metalness: 0.3, envMapIntensity: 1.6 });
function car(x, z, ang, color, police = false, parent = TOWN) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ang; parent.add(g);
  const paint = std(color, { roughness: 0.3, metalness: 0.15, envMapIntensity: 1.2 }), wt = std(0xf2f2f2, { roughness: 0.3 });
  mesh(rbox(4.4, 1.7, 9.4, 0.45), paint, 0, 1.55, 0, g);
  mesh(rbox(3.9, 1.6, 5.0, 0.45), police ? wt : paint, 0, 3.0, -0.5, g);
  mesh(box(4.0, 1.15, 4.5), carGlass, 0, 3.05, -0.5, g, false);
  for (const [wx, wz] of [[-2.1, 3], [2.1, 3], [-2.1, -3.1], [2.1, -3.1]]) mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.7, 18), tyre, wx, 0.95, wz, g).rotation.z = Math.PI / 2;
  mesh(box(3.6, 0.5, 0.2), HEADM, 0, 1.6, 4.72, g, false);
  mesh(box(3.6, 0.45, 0.2), std(0xb01818, { emissive: 0xff2020, emissiveIntensity: 0.5 }), 0, 1.7, -4.72, g, false);
  if (police) {
    mesh(box(4.45, 0.9, 3.2), wt, 0, 1.6, -0.4, g);
    g.userData.red = mesh(box(1.4, 0.45, 0.8), std(0xff2020, { emissive: 0xff1010, emissiveIntensity: 4 }), -0.75, 3.95, -0.5, g, false);
    g.userData.blue = mesh(box(1.4, 0.45, 0.8), std(0x2050ff, { emissive: 0x2040ff, emissiveIntensity: 4 }), 0.75, 3.95, -0.5, g, false);
    const P = label("POLICE", 256, 64, "#1c2a55", "#fff", "900 44px Arial Black");
    for (const sd of [-1, 1]) mesh(new THREE.PlaneGeometry(3.4, 0.85), std(0xffffff, { map: P }), sd * 2.23, 1.75, -0.4, g, false).rotation.y = sd * Math.PI / 2;
  }
  return g;
}
const CAR_COLORS = [0xb8322c, 0x2f5f9a, 0xe8e4da, 0x3a3f46, 0x6a8a4a, 0xc9a23a];
for (const x of XR) for (let z = ZSPAN[0] - 20; z > ZSPAN[1] + 20; z -= 34) {
  if (ZR.some((q) => Math.abs(q - z) < 22) || rnd() < 0.45) continue;
  const sd = x === 0 ? 1 : rnd() < 0.5 ? -1 : 1;   // the main street keeps its west side (the stages) clear
  car(x + sd * (ROAD / 2 - 3.4), z + rnd() * 8, sd > 0 ? 0 : Math.PI, pick(CAR_COLORS));
}
// graffiti smiley on the first brick block (the crime set)
const CRIME_Z = BRICKS[0] ?? HOUSES[2];
if (BRICKS.length) {
  const S = canvasTex(256, 256, (x) => { x.strokeStyle = "#141a3a"; x.lineWidth = 10; x.beginPath(); x.arc(128, 128, 100, 0, Math.PI * 2); x.stroke();
    x.fillStyle = "#141a3a"; x.beginPath(); x.ellipse(92, 100, 12, 22, 0, 0, Math.PI * 2); x.ellipse(164, 100, 12, 22, 0, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.arc(128, 128, 62, 0.25 * Math.PI, 0.75 * Math.PI); x.stroke(); for (const dx of [60, 110, 150, 200]) x.fillRect(dx, 200 + rnd() * 20, 5, 40); });
  mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshStandardMaterial({ map: S, transparent: true, roughness: 0.9 }), -HOUSE_OFF + 0.3, 11, CRIME_Z - 6, TOWN, false).rotation.y = Math.PI / 2;
}

// ---------------------------------------------------------------- indoor rooms (far from the town, one shown at a time)
const ROOMS = {};
const woodTex = (c1, c2) => canvasTex(256, 256, (x, w, h) => { x.fillStyle = c1; x.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 32) { x.fillStyle = c2; x.fillRect(0, y, w, 3); for (let k = 0; k < 3; k++) x.fillRect((rnd() * w) | 0, y, 3, 32); } }, [8, 8]);
const checkTex = (a, b) => canvasTex(256, 256, (x, w, h) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? a : b; x.fillRect(i * 64, j * 64, 64, 64); } }, [10, 10]);
function room(kind, idx, floorMat, wallCol) {
  const g = new THREE.Group(); g.position.set(3000 + idx * 400, 0, 0); g.visible = false; scene.add(g); ROOT = g;
  mesh(new THREE.PlaneGeometry(48, 44), floorMat, 0, 0, 4, g, false).rotation.x = -Math.PI / 2;
  const wm = std(wallCol, { roughness: 0.9 });
  mesh(box(48, 18, 1), wm, 0, 9, -14.5, g, false);
  for (const sx of [-1, 1]) mesh(box(1, 18, 44), wm, sx * 24.5, 9, 4, g, false);
  mesh(box(48, 1, 44), std(0xf2efe8), 0, 18.5, 4, g, false);
  mesh(box(48, 1.2, 0.4), std(new THREE.Color(wallCol).multiplyScalar(0.7)), 0, 0.6, -13.9, g, false);   // skirting
  for (const sx of [-1, 1]) mesh(box(0.4, 1.2, 44), std(new THREE.Color(wallCol).multiplyScalar(0.7)), sx * 23.9, 0.6, 4, g, false);
  const pl = new THREE.PointLight(0xffe2b8, 35, 70, 1.6); pl.position.set(0, 16, 0); g.add(pl);
  mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.4, 20), std(0xfff6e0, { emissive: 0xfff0d0, emissiveIntensity: 2 }), 0, 17.9, -2, g, false);
  ROOMS[kind] = g;
  return g;
}
const WINM = new THREE.MeshBasicMaterial({ color: TM.win });
function backWindow(g, x, y = 8, w = 8, h = 7) {
  mesh(box(w + 0.8, h + 0.8, 0.5), trim, x, y, -13.9, g, false);
  mesh(new THREE.PlaneGeometry(w, h), WINM, x, y, -13.6, g, false);
  mesh(box(0.3, h, 0.6), trim, x, y, -13.6, g, false); mesh(box(w, 0.3, 0.6), trim, x, y, -13.6, g, false);
}
function shelf(g, x, z, ry = 0, w = 7, h = 11) {
  const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = ry; g.add(s);
  const wood = std(0x6a4630); mesh(box(w, h, 1.6), wood, 0, h / 2, 0, s);
  const bc = [0xc0392b, 0x2e86de, 0x27ae60, 0xf1c40f, 0x8e44ad, 0xe67e22, 0xecf0f1, 0x16a085];
  for (let r = 0; r < 4; r++) { mesh(box(w - 0.4, 0.25, 1.4), std(0x4e3322), 0, 1 + r * 2.6, 0.15, s, false);
    let bx = -w / 2 + 0.5; while (bx < w / 2 - 0.6) { const bw = 0.35 + rnd() * 0.3, bh = 1.6 + rnd() * 0.6; mesh(box(bw, bh, 1.1), std(pick(bc)), bx + bw / 2, 1.15 + r * 2.6 + bh / 2, 0.2, s, false); bx += bw + 0.05; } }
}
function table(g, x, z, w, d, h, c = 0x7a5232) {
  const m = std(c); mesh(rbox(w, 0.4, d, 0.1), m, x, h, z, g);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) mesh(box(0.35, h, 0.35), m, x + sx * (w / 2 - 0.4), h / 2, z + sz * (d / 2 - 0.4), g);
}
function chair(g, x, z, ry = 0, c = 0x3a3a44) {
  const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = ry; g.add(s); const m = std(c);
  mesh(rbox(2.2, 0.35, 2.2, 0.1), m, 0, 1.3, 0, s); mesh(rbox(2.2, 2.4, 0.3, 0.1), m, 0, 2.6, -1, s);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) mesh(box(0.25, 1.3, 0.25), m, sx * 0.9, 0.65, sz * 0.9, s);
  return s;
}
function frame(g, x, y, z, w, h, ry, c) {
  const f = new THREE.Group(); f.position.set(x, y, z); f.rotation.y = ry; g.add(f);
  mesh(box(w + 0.4, h + 0.4, 0.2), std(0x3a2a1e), 0, 0, 0, f, false); mesh(new THREE.PlaneGeometry(w, h), std(c), 0, 0, 0.12, f, false);
}
// office: bookshelves, desk with a computer, an evidence board
{
  const g = room("office", 0, std(0xffffff, { map: woodTex("#8a6040", "#6e4a30") }), 0xcfc3ad);
  for (const x of [-15, -7.6]) shelf(g, x, -13.2); shelf(g, 15, -13.2);
  backWindow(g, 5.5, 9, 7, 7);
  mesh(new THREE.PlaneGeometry(14, 10), std(0x8e2a2a), -2, 0.02, -2, g, false).rotation.x = -Math.PI / 2;
  table(g, 10, -8, 8, 3.6, 3.2); chair(g, 10, -10.6, 0);
  mesh(rbox(3.2, 2.2, 0.3, 0.08), std(0x15181d, { roughness: 0.3 }), 10, 4.8, -8.8, g); mesh(new THREE.PlaneGeometry(2.8, 1.8), std(0x5fa8ff, { emissive: 0x3a8cff, emissiveIntensity: 0.9 }), 10, 4.8, -8.64, g, false);
  mesh(box(0.3, 1.2, 0.3), std(0x15181d), 10, 3.8, -8.8, g, false);
  const board = new THREE.Group(); board.position.set(-23.8, 7.5, 0); board.rotation.y = Math.PI / 2; g.add(board);
  mesh(box(14, 8, 0.3), std(0xb48a5a, { roughness: 1 }), 0, 0, 0, board, false);
  const pins = [];
  for (let k = 0; k < 7; k++) { const px = -5.5 + (k % 4) * 3.6 + rnd(), py = k < 4 ? 1.8 : -1.8; pins.push([px, py]);
    mesh(new THREE.PlaneGeometry(2.2, 2.6), std(0xf4efe4), px, py, 0.2, board, false);
    mesh(new THREE.PlaneGeometry(1.7, 1.6), std(pick([0x6b5a4a, 0x4a5a6b, 0x7a6a5a])), px, py + 0.3, 0.22, board, false); }
  const red = new THREE.LineBasicMaterial({ color: 0xd01818 });
  for (let k = 0; k < pins.length - 1; k++) board.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(pins[k][0], pins[k][1] + 1.2, 0.3), new THREE.Vector3(pins[k + 1][0], pins[k + 1][1] + 1.2, 0.3)]), red));
  mesh(new THREE.IcosahedronGeometry(1.6, 1), std(0x3f7d3a, { flatShading: true }), -20, 2.6, -11, g); mesh(new THREE.CylinderGeometry(0.9, 0.7, 1.6, 12), std(0xb5673a), -20, 0.8, -11, g);
}
// bedroom: bed, nightstand lamp, posters, wardrobe
{
  const g = room("bedroom", 1, std(0xffffff, { map: woodTex("#b98a5e", "#9a7048") }), 0xa9c8e8);
  backWindow(g, 2, 9, 7, 6);
  const bed = new THREE.Group(); bed.position.set(-13, 0, -8); g.add(bed);
  mesh(rbox(8, 1.8, 11, 0.2), std(0x6a4a30), 0, 0.9, 0, bed); mesh(rbox(7.6, 1.0, 10.4, 0.4), std(0xf4f4f4), 0, 2.2, 0, bed);
  mesh(rbox(7.8, 0.8, 7, 0.4), std(0x3a6fd8), 0, 2.6, 1.8, bed); mesh(rbox(3, 0.9, 1.8, 0.4), std(0xffffff), -1.8, 3.0, -3.8, bed); mesh(rbox(3, 0.9, 1.8, 0.4), std(0xffffff), 1.8, 3.0, -3.8, bed);
  mesh(rbox(8, 5, 0.6, 0.2), std(0x6a4a30), 0, 2.5, -5.4, bed);
  table(g, -6.6, -12, 2.6, 2.4, 2.8, 0x6a4a30); mesh(new THREE.CylinderGeometry(0.9, 0.5, 1.2, 14), std(0xffe9b0, { emissive: 0xffd080, emissiveIntensity: 1.2 }), -6.6, 4.2, -12, g);
  frame(g, -10, 10, -13.8, 4, 5, 0, 0xe74c3c); frame(g, -4, 11, -13.8, 3, 4, 0, 0xf1c40f); frame(g, 10, 10, -13.8, 4, 3, 0, 0x27ae60);
  mesh(rbox(7, 12, 3, 0.2), std(0xe8e0d0), 18, 6, -12, g); mesh(box(0.2, 11, 0.1), std(0x9a8a70), 18, 6, -10.45, g, false);
  mesh(new THREE.CylinderGeometry(6, 6, 0.1, 32), std(0xf2a8c8), 2, 0.05, 1, g, false);
  mesh(rbox(2.6, 2.6, 2.6, 0.3), std(0xd8b04a), 9, 1.3, -11.6, g);   // toy box, out of the walking lane
}
// living room: sofa, TV, rug, lamp
{
  const g = room("living", 2, std(0xffffff, { map: woodTex("#a0724a", "#835a38") }), 0xe8d2b0);
  backWindow(g, -12, 9, 7, 7); backWindow(g, 12, 9, 7, 7);
  const sofa = new THREE.Group(); sofa.position.set(0, 0, -11); g.add(sofa); const sm = std(0x3f6aa8);
  mesh(rbox(12, 2, 4, 0.4), sm, 0, 1.2, 0, sofa); mesh(rbox(12, 3.2, 1.4, 0.4), sm, 0, 3, -1.4, sofa);
  for (const sx of [-1, 1]) mesh(rbox(1.4, 2.8, 4, 0.4), sm, sx * 6.3, 1.8, 0, sofa);
  mesh(new THREE.PlaneGeometry(18, 12), std(0xc0563a), 0, 0.03, -3, g, false).rotation.x = -Math.PI / 2;
  const tv = new THREE.Group(); tv.position.set(23.5, 6, -2); tv.rotation.y = -Math.PI / 2; g.add(tv);
  mesh(box(10, 6, 0.4), std(0x111111, { roughness: 0.3 }), 0, 0, 0, tv); mesh(new THREE.PlaneGeometry(9.4, 5.4), std(0x2a6ad8, { emissive: 0x3a7aff, emissiveIntensity: 0.8 }), 0, 0, 0.22, tv, false);
  table(g, 18, -2, 3, 10, 2.4, 0x5a3a24);
  mesh(new THREE.CylinderGeometry(0.15, 0.15, 8, 8), std(0x222222), -20, 4, -11, g); mesh(new THREE.ConeGeometry(1.4, 1.8, 16, 1, true), std(0xfff0c8, { emissive: 0xffd890, emissiveIntensity: 1.2, side: THREE.DoubleSide }), -20, 8.4, -11, g);
  frame(g, 0, 11, -13.8, 7, 4, 0, 0x6aa0c8);
  mesh(new THREE.IcosahedronGeometry(1.8, 1), std(0x3f7d3a, { flatShading: true }), 20, 3, -11, g); mesh(new THREE.CylinderGeometry(1, 0.8, 2, 12), std(0xe0e0e0), 20, 1, -11, g);
}
let CHALK;
// classroom: blackboard, teacher desk, rows of small desks
{
  const g = room("classroom", 3, std(0xffffff, { map: checkTex("#d8d2c4", "#c8c0b0") }), 0xd8e4c8);
  mesh(box(20, 8, 0.4), std(0x2f4a3a, { roughness: 0.95 }), 0, 9, -13.8, g, false); mesh(box(20.6, 0.5, 0.9), std(0x8a6a4a), 0, 4.8, -13.5, g, false);
  const chalk = label("2 + 2 = ?", 512, 200, "rgba(0,0,0,0)", "#f4f4f4", "bold 110px Comic Sans MS");
  CHALK = mesh(new THREE.PlaneGeometry(10, 4), new THREE.MeshStandardMaterial({ map: chalk, transparent: true }), -2, 10, -13.55, g, false); CHALK.userData.def = chalk;
  table(g, 13, -9, 7, 3.4, 3.2, 0x8a5a32);
  for (const sx of [-1, 1]) for (const z of [-1, 6, 13]) for (const k of [0, 1]) { const x = sx * (9 + k * 7); table(g, x, z, 4.4, 3, 2.6, 0xc89a5a); chair(g, x, z + 2.6, Math.PI, 0x2e6ab8); }
  backWindow(g, -18, 9, 5, 6); frame(g, 18, 10, -13.8, 4, 5, 0, 0xe0a030);
}
// bank: marble floor, columns, counter, vault door
{
  const g = room("bank", 4, std(0xffffff, { map: checkTex("#e8e4dc", "#b8b0a4"), roughness: 0.25 }), 0xe4d8c0);
  const cm = std(0xf2ede2, { roughness: 0.4 });
  for (const x of [-20, -12, 12, 20]) { mesh(new THREE.CylinderGeometry(1.1, 1.1, 17, 20), cm, x, 8.5, -9, g); mesh(box(3, 0.8, 3), cm, x, 0.4, -9, g); }
  mesh(box(22, 4, 3), std(0x6a4024), 0, 2, -11, g); mesh(box(22.4, 0.4, 3.4), std(0x2a2a2a, { roughness: 0.3 }), 0, 4.2, -11, g);
  mesh(box(22, 4, 0.2), new THREE.MeshStandardMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.25, roughness: 0.05 }), 0, 6.4, -11.5, g, false);
  const vault = new THREE.Group(); vault.position.set(-23.8, 7, 3); vault.rotation.y = Math.PI / 2; g.add(vault);
  const steel = std(0x9aa3ad, { metalness: 0.8, roughness: 0.3 });
  mesh(new THREE.CylinderGeometry(6, 6, 1.2, 40), steel, 0, 0, 0.4, vault).rotation.x = Math.PI / 2;
  mesh(new THREE.TorusGeometry(2, 0.3, 10, 30), std(0xc9a23a, { metalness: 0.8, roughness: 0.3 }), 0, 0, 1.2, vault);
  for (let k = 0; k < 3; k++) mesh(box(4.6, 0.3, 0.3), std(0xc9a23a, { metalness: 0.8, roughness: 0.3 }), 0, 0, 1.2, vault).rotation.z = k * Math.PI / 3;
  const sign = label("BANK", 512, 128, "#1d3c6a", "#f2d27a", "900 90px Georgia");
  mesh(new THREE.PlaneGeometry(10, 2.5), std(0xffffff, { map: sign }), 0, 13.5, -13.9, g, false);
  for (const x of [-6, 0, 6]) mesh(rbox(1.6, 1.6, 1.6, 0.5), std(0xc9a23a, { metalness: 0.6, roughness: 0.4 }), x, 5.2, -11.2, g);
}
// shop: two looks picked per shot (sh.shop): "market" (groceries) or "memory" (glowing jars); sh.sign sets the sign
const SHOP_LOOKS = {};
let SHOP_SIGN, SHOP_SIGN_TEXT = "";
{
  const g = room("shop", 5, std(0xffffff, { map: checkTex("#f0f0f0", "#d4dce4") }), 0xf2e6c8);
  const BRANDS = [["#e74c3c", "#fff"], ["#2e86de", "#fff"], ["#f1c40f", "#7a3a00"], ["#27ae60", "#fff"], ["#e67e22", "#fff"], ["#8e44ad", "#fff"]];
  const boxTex = BRANDS.map(([bg, fg], i) => canvasTex(64, 96, (x) => { x.fillStyle = bg; x.fillRect(0, 0, 64, 96); x.fillStyle = fg; x.beginPath(); x.arc(32, 40, 16, 0, 7); x.fill();
    x.fillStyle = bg; x.font = "900 22px Arial"; x.textAlign = "center"; x.fillText("ABCXYZ"[i], 32, 48); x.fillStyle = fg; x.fillRect(8, 70, 48, 8); }));
  const canTex = BRANDS.map(([bg, fg]) => canvasTex(64, 64, (x) => { x.fillStyle = bg; x.fillRect(0, 0, 64, 64); x.fillStyle = fg; x.fillRect(0, 26, 64, 12); }));
  // market: white shelf units full of cereal boxes, cans, bottles, plus fruit crates and a cash counter
  const market = new THREE.Group(); g.add(market); SHOP_LOOKS.market = market;
  for (const x of [-15, -6, 6, 15]) { const u = new THREE.Group(); u.position.set(x, 0, -12.5); market.add(u);
    const wm = std(0xdedede); mesh(box(7.6, 10.6, 0.3), wm, 0, 5.3, -0.95, u); for (const sx of [-1, 1]) mesh(box(0.3, 10.6, 2.4), wm, sx * 3.8, 5.3, 0.2, u); mesh(box(7.9, 0.3, 2.4), wm, 0, 10.6, 0.2, u);
    for (let r = 0; r < 4; r++) { const y = 0.9 + r * 2.5; mesh(box(7.3, 0.18, 2.3), std(0xbfc4c8), 0, y - 0.1, 0.2, u, false);
      const kind = (r + Math.round(x)) % 3;
      if (kind === 0) for (let k = 0; k < 6; k++) { const m = new THREE.MeshStandardMaterial({ map: boxTex[(k + r) % 6], roughness: 0.6 }); mesh(box(1.0, 1.9, 0.8), m, -3 + k * 1.2, y + 0.95, 0.4, u, false); }
      else if (kind === 1) for (let k = 0; k < 9; k++) { const m = new THREE.MeshStandardMaterial({ map: canTex[(k + r) % 6], metalness: 0.3, roughness: 0.4 }); mesh(new THREE.CylinderGeometry(0.36, 0.36, 1.1, 14), m, -3.2 + k * 0.8, y + 0.55, 0.4, u, false); }
      else for (let k = 0; k < 8; k++) { const c = pick([0x3aa0e0, 0x2ecc71, 0xe74c3c, 0xf39c12]); const m = std(c, { transparent: true, opacity: 0.85, roughness: 0.15 });
        mesh(new THREE.CylinderGeometry(0.32, 0.36, 1.4, 12), m, -3.1 + k * 0.88, y + 0.7, 0.4, u, false); mesh(new THREE.CylinderGeometry(0.14, 0.2, 0.4, 10), m, -3.1 + k * 0.88, y + 1.6, 0.4, u, false);
        mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.12, 10), std(0xffffff), -3.1 + k * 0.88, y + 1.85, 0.4, u, false); } } }
  for (const [cx, col] of [[-16, 0xe74c3c], [-12, 0xf1c40f], [-8, 0x2ecc71]]) { mesh(box(3.4, 1.6, 2.6), std(0x9a6a3a), cx, 0.8, 4, market);
    for (let k = 0; k < 7; k++) mesh(new THREE.SphereGeometry(0.42, 10, 8), std(col, { roughness: 0.5 }), cx - 1.1 + (k % 4) * 0.72, 1.9, 3.5 + Math.floor(k / 4) * 0.9, market, false); }
  mesh(box(10, 4, 3.4), std(0x2e6ab8), 15, 2, 2, market); mesh(box(10.4, 0.4, 3.8), std(0xf4f4f4), 15, 4.2, 2, market);
  mesh(rbox(2.4, 1.6, 2, 0.2), std(0x333333), 13, 5.2, 2, market);
  const fr = new THREE.Group(); fr.position.set(-23.5, 0, 0); fr.rotation.y = Math.PI / 2; market.add(fr);
  mesh(box(10, 12, 3), std(0xeeeeee), 0, 6, 0, fr); mesh(box(9, 10.5, 0.2), std(0xbfe8ff, { emissive: 0x9fd8ff, emissiveIntensity: 0.6 }), 0, 6.5, 1.55, fr, false);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 5; k++) mesh(box(1.2, 2, 1), std(pick([0xffffff, 0xf4d03f, 0xe8a0b0])), -3.2 + k * 1.6, 2.6 + r * 3.2, 0.6, fr, false);
  // memory shop: dark wooden shelves of small glowing jars, a wooden counter, a lamp
  const memory = new THREE.Group(); g.add(memory); SHOP_LOOKS.memory = memory;
  const wood = std(0x5a3a24), glow = [0x9fe8ff, 0xffd27a, 0xff9fd0, 0xb8ff9f, 0xc8a8ff];
  for (const x of [-15, -6, 6, 15]) { const u = new THREE.Group(); u.position.set(x, 0, -12.5); memory.add(u);
    mesh(box(7.6, 11.6, 0.3), wood, 0, 5.8, -0.95, u); for (const sx of [-1, 1]) mesh(box(0.3, 11.6, 2.4), wood, sx * 3.8, 5.8, 0.2, u); mesh(box(7.9, 0.3, 2.4), wood, 0, 11.6, 0.2, u);
    for (let r = 0; r < 4; r++) { const y = 1 + r * 2.7; mesh(box(7.4, 0.25, 2.3), std(0x3e2616), 0, y - 0.12, 0.2, u, false);
      for (let k = 0; k < 6; k++) { const c = glow[(k + r + Math.round(x)) % 5 >= 0 ? (k * 3 + r + Math.abs(Math.round(x))) % 5 : 0];
        const jx = -3 + k * 1.2; mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.2, 14), std(0xeaf6ff, { transparent: true, opacity: 0.35, roughness: 0.05 }), jx, y + 0.6, 0.4, u, false);
        mesh(new THREE.SphereGeometry(0.33, 10, 8), new THREE.MeshBasicMaterial({ color: c }), jx, y + 0.55, 0.4, u, false);
        mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.22, 14), std(0x8a5a2a), jx, y + 1.3, 0.4, u, false); } } }
  mesh(box(10, 4, 3.4), std(0x6a4026), 15, 2, 2, memory); mesh(box(10.4, 0.4, 3.8), std(0x3e2616), 15, 4.2, 2, memory);
  for (let k = 0; k < 3; k++) { mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.4, 14), std(0xeaf6ff, { transparent: true, opacity: 0.35 }), 12 + k * 2.2, 5.1, 2, memory, false);
    mesh(new THREE.SphereGeometry(0.34, 10, 8), new THREE.MeshBasicMaterial({ color: glow[k] }), 12 + k * 2.2, 5.0, 2, memory, false); }
  const ml = new THREE.PointLight(0xffc888, 18, 40, 1.6); ml.position.set(0, 9, -8); memory.add(ml);
  SHOP_SIGN = mesh(new THREE.PlaneGeometry(10, 2.5), std(0xffffff), 0, 14, -13.9, g, false);
}
const SHOP_SIGNS = {};
function shopLook(look, text) {
  look = SHOP_LOOKS[look] ? look : "market";
  for (const [k, grp] of Object.entries(SHOP_LOOKS)) grp.visible = k === look;
  text = (text || (look === "memory" ? "MEMORIES" : "MARKET")).toUpperCase();
  if (text === SHOP_SIGN_TEXT) return;
  SHOP_SIGN_TEXT = text;
  SHOP_SIGNS[text] = SHOP_SIGNS[text] || (look === "memory" ? label(text, 512, 128, "#3e2616", "#ffd27a", "900 78px Georgia") : label(text, 512, 128, "#c0392b", "#ffffff", "900 86px Arial Black"));
  SHOP_SIGN.material.map = SHOP_SIGNS[text]; SHOP_SIGN.material.needsUpdate = true;
}
shopLook("market");
// kitchen: counters, stove, sink, fridge, a dining table
{
  const g = room("kitchen", 6, std(0xffffff, { map: checkTex("#f4f0e6", "#c8d8e0") }), 0xf6e9c8);
  const cab = std(0xe8e2d4), top = std(0x3a3a40, { roughness: 0.4 });
  mesh(box(32, 3.6, 3), cab, 2, 1.8, -12.4, g); mesh(box(32.4, 0.4, 3.4), top, 2, 3.8, -12.4, g);
  for (const [x, w] of [[-7.5, 13], [15, 8]]) mesh(box(w, 4, 1.6), cab, x, 11.5, -13.2, g);
  backWindow(g, 7.5, 9, 6, 4.5);
  mesh(box(5, 0.2, 3), std(0x111111), -6, 4.05, -12.4, g, false);
  for (const [bx, bz] of [[-7.2, -13], [-4.8, -13], [-7.2, -11.8], [-4.8, -11.8]]) mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.12, 16), std(0x555555), bx, 4.2, bz, g, false);
  mesh(box(4.4, 2.6, 0.2), std(0x222226, { roughness: 0.3 }), -6, 1.8, -10.85, g, false);
  mesh(box(3.6, 0.3, 2.2), std(0xa8b0b8, { metalness: 0.6, roughness: 0.3 }), 7.5, 4.0, -12.4, g, false);
  mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.6, 8), std(0xc0c8d0, { metalness: 0.8, roughness: 0.2 }), 7.5, 4.8, -13.5, g, false);
  mesh(box(5, 11.5, 4), std(0xc8ced4, { metalness: 0.5, roughness: 0.35 }), 20.5, 5.75, -11.5, g); mesh(box(0.2, 3, 0.3), std(0x555a60), 18.4, 7, -9.4, g, false);
  table(g, -16, -3, 6, 9, 3.0, 0x8a5a32);
  for (const z of [-6, -3, 0]) for (const sx of [-1, 1]) chair(g, -16 + sx * 4.4, z, -sx * Math.PI / 2, 0x6a4a30);
  for (const z of [-6, -3, 0]) { mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.1, 18), std(0xffffff), -16, 3.25, z, g, false); }
  mesh(new THREE.SphereGeometry(0.9, 14, 10), std(0xb8682a), -16, 3.6, -3, g);
  mesh(new THREE.CylinderGeometry(0.05, 0.05, 6, 6), std(0x222222), -16, 15, -3, g, false); mesh(new THREE.ConeGeometry(1.4, 1.2, 16, 1, true), std(0xfff0c8, { emissive: 0xffd890, emissiveIntensity: 1.2, side: THREE.DoubleSide }), -16, 11.6, -3, g, false);
}
// police station: desk, wanted posters, a jail cell
{
  const g = room("station", 7, std(0xffffff, { map: checkTex("#d4d8dc", "#b0b8c0") }), 0xb8c8d8);
  const sign = label("POLICE", 512, 128, "#1c2a55", "#ffffff", "900 86px Arial Black");
  mesh(new THREE.PlaneGeometry(10, 2.5), std(0xffffff, { map: sign }), -4, 14, -13.9, g, false);
  table(g, -14, -9, 8, 3.6, 3.2, 0x5a5a62); chair(g, -14, -11.4, 0);
  mesh(rbox(3.2, 2.2, 0.3, 0.08), std(0x15181d, { roughness: 0.3 }), -14, 4.8, -9.8, g); mesh(new THREE.PlaneGeometry(2.8, 1.8), std(0x5fa8ff, { emissive: 0x3a8cff, emissiveIntensity: 0.9 }), -14, 4.8, -9.64, g, false);
  const wanted = label("WANTED", 256, 64, "#f4e8c8", "#7a1a1a", "900 46px Georgia");
  for (const x of [-4, 0, 4]) { mesh(new THREE.PlaneGeometry(3, 4), std(0xf4e8c8), x, 8, -13.9, g, false); mesh(new THREE.PlaneGeometry(2.6, 0.7), std(0xffffff, { map: wanted }), x, 9.5, -13.85, g, false);
    mesh(new THREE.PlaneGeometry(2, 2), std(pick([0x6b5a4a, 0x4a5a6b, 0x7a6a5a])), x, 7.6, -13.85, g, false); }
  const bar = std(0x3a3d42, { metalness: 0.7, roughness: 0.35 });
  for (let z = -14; z <= 2; z += 1.1) mesh(new THREE.CylinderGeometry(0.14, 0.14, 14, 8), bar, 15.5, 7, z, g);
  mesh(box(0.4, 0.4, 16.5), bar, 15.5, 14, -6, g); mesh(box(0.4, 0.4, 16.5), bar, 15.5, 4, -6, g);
  mesh(box(6, 1.6, 2.5), std(0x6a5a4a), 20.5, 0.8, -12, g);
  mesh(new THREE.CylinderGeometry(0.12, 0.12, 12, 8), std(0xc0a040, { metalness: 0.7 }), -21, 6, -12, g); mesh(new THREE.PlaneGeometry(4, 2.6), std(0x2a4a9a, { side: THREE.DoubleSide }), -19, 10.6, -12, g, false);
}
// basement: pipes, a boiler, crates, one bulb
{
  const g = room("basement", 8, std(0x8a8a86, { roughness: 1 }), 0x6a6e72);
  g.children.filter((o) => o.isPointLight).forEach((o) => { o.intensity = 20; o.color.set(0xffd8a0); });
  const pipe = std(0x8a5a3a, { metalness: 0.6, roughness: 0.4 });
  for (const y of [13.5, 15]) mesh(new THREE.CylinderGeometry(0.4, 0.4, 47, 10), pipe, 0, y, -13.2, g).rotation.z = Math.PI / 2;
  for (const x of [-9, 6]) mesh(new THREE.CylinderGeometry(0.35, 0.35, 15, 10), pipe, x, 7.5, -13.4, g);
  mesh(new THREE.CylinderGeometry(2.6, 2.6, 10, 20), std(0xb06a3a, { metalness: 0.5, roughness: 0.45 }), -18, 5, -10.5, g);
  for (const [x, y, z] of [[18, 1.6, -11], [20.5, 1.6, -8], [18.8, 4.8, -10.5], [14.5, 1.6, -12]]) mesh(box(3.2, 3.2, 3.2), std(0x9a7a4a, { roughness: 1 }), x, y, z, g);
  mesh(new THREE.SphereGeometry(0.5, 12, 8), std(0xfff0c0, { emissive: 0xffd890, emissiveIntensity: 3 }), 0, 15.5, -2, g, false);
}
ROOT = scene;

// ---------------------------------------------------------------- outdoor places away from the main street (one shown at a time, with a shared backdrop)
const PLACES = {};
const BACKDROP = new THREE.Group(); BACKDROP.visible = false; scene.add(BACKDROP);
{
  mesh(new THREE.PlaneGeometry(1600, 1600), GRASSM, 0, -0.02, 0, BACKDROP, false).rotation.x = -Math.PI / 2;
  for (let i = 0; i < 22; i++) { const a = (i / 22) * Math.PI * 2, r = 760 + rnd() * 180;
    const m = mesh(new THREE.IcosahedronGeometry(1, 2), MOUNT_MATS[i % 3], Math.cos(a) * r, -40, Math.sin(a) * r, BACKDROP, false); m.scale.set(220 + rnd() * 150, 200 + rnd() * 140, 200 + rnd() * 100); }
  const ring = []; for (let i = 0; i < 420; i++) { const a = rnd() * Math.PI * 2, r = 150 + rnd() * 320; ring.push([Math.cos(a) * r, Math.sin(a) * r, 1.3 + rnd() * 1.5]); }
  pines(ring, BACKDROP);
}
function placeGroup(kind, idx) { const g = new THREE.Group(); g.position.set(-3000 - idx * 1000, 0, 0); g.visible = false; scene.add(g); PLACES[kind] = g; return g; }
const flat = (g, w, d, mat, x, y, z) => { const m = mesh(new THREE.PlaneGeometry(w, d), mat, x, y, z, g, false); m.rotation.x = -Math.PI / 2; return m; };
function benchAt(g, x, z, ry = 0) {
  const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = ry; g.add(s);
  const wood = std(0x9a6a3a), iron = std(0x2a2c30, { roughness: 0.5 });
  for (let k = 0; k < 3; k++) mesh(box(6, 0.25, 0.55), wood, 0, 1.9, -0.7 + k * 0.62, s);
  for (let k = 0; k < 2; k++) mesh(box(6, 0.55, 0.2), wood, 0, 2.9 + k * 0.8, -1.25, s);
  for (const sx of [-2.6, 2.6]) { mesh(box(0.25, 1.9, 1.8), iron, sx, 0.95, -0.1, s); mesh(box(0.25, 2.4, 0.25), iron, sx, 3.0, -1.3, s); }
  return s;
}
function fountainAt(g, x, z, r = 6) {
  const stone = std(0xbfb8ac, { roughness: 0.8 }), water = std(0x4a9ad8, { roughness: 0.06, metalness: 0.1, emissive: 0x0a2a4a, emissiveIntensity: 0.3 });
  mesh(new THREE.CylinderGeometry(r, r + 0.3, 1.4, 32), stone, x, 0.7, z, g); mesh(new THREE.CylinderGeometry(r - 0.6, r - 0.6, 0.2, 32), water, x, 1.32, z, g, false);
  mesh(new THREE.CylinderGeometry(0.8, 1.1, 4.5, 16), stone, x, 2.6, z, g); mesh(new THREE.CylinderGeometry(r * 0.4, r * 0.2, 0.8, 24), stone, x, 5, z, g);
  mesh(new THREE.CylinderGeometry(r * 0.35, r * 0.35, 0.15, 24), water, x, 5.36, z, g, false);
}
const BRIGHT = [0xe74c3c, 0xf1c40f, 0x3498db, 0x2ecc71, 0xe67e22, 0x9b59b6];
// park: path, fountain, benches, playground, flower beds
{
  const g = placeGroup("park", 0), path = std(0xd9c9a3, { roughness: 1 });
  flat(g, 140, 9, path, 0, 0.03, 0); flat(g, 9, 60, path, 0, 0.03, -34);
  fountainAt(g, 0, -17);
  benchAt(g, -11, -6.2); benchAt(g, 11, -6.2);
  for (const [x, z] of [[-19, -12], [20, -13], [-30, -3], [31, -4], [-10, -32], [14, -34], [-38, -22], [38, -24], [-22, -44], [26, -46], [-46, 8], [46, 6]]) tree(x, z, 1.15 + rnd() * 0.3, g);
  const pg = new THREE.Group(); pg.position.set(-26, 0, -24); g.add(pg);
  const red = std(0xd83a2a), yel = std(0xf2c230), blu = std(0x2f6fd0);
  for (const [px, pz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) mesh(new THREE.CylinderGeometry(0.2, 0.2, 5, 8), blu, px, 2.5, pz, pg);
  mesh(box(4.6, 0.4, 4.6), yel, 0, 5, 0, pg); mesh(new THREE.ConeGeometry(3.4, 2.4, 4), red, 0, 8, 0, pg).rotation.y = Math.PI / 4;
  const sl = mesh(box(2.2, 0.3, 8), red, 0, 2.6, 6, pg); sl.rotation.x = 0.62;
  for (const sx of [-1, 1]) { const a = mesh(new THREE.CylinderGeometry(0.15, 0.15, 7, 8), blu, 10 + sx * 4, 3.3, -1.2, pg); a.rotation.x = 0.3; const b2 = mesh(new THREE.CylinderGeometry(0.15, 0.15, 7, 8), blu, 10 + sx * 4, 3.3, 1.2, pg); b2.rotation.x = -0.3; }
  mesh(new THREE.CylinderGeometry(0.15, 0.15, 8.4, 8), blu, 10, 6.6, 0, pg).rotation.z = Math.PI / 2;
  for (const sx of [-1.6, 1.6]) { mesh(box(0.05, 4.6, 0.05), std(0x333333), 10 + sx - 0.4, 4.2, 0, pg, false); mesh(box(0.05, 4.6, 0.05), std(0x333333), 10 + sx + 0.4, 4.2, 0, pg, false); mesh(box(1.2, 0.15, 0.6), yel, 10 + sx, 1.9, 0, pg); }
  for (const [bx, bz] of [[-7, -10], [7, -10], [-16, 4], [16, 4]]) { mesh(new THREE.CylinderGeometry(2.4, 2.4, 0.5, 20), std(0x6a4a30), bx, 0.25, bz, g);
    for (let k = 0; k < 10; k++) mesh(new THREE.IcosahedronGeometry(0.45, 0), std(pick([0xe74c3c, 0xf1c40f, 0xe84a9a, 0xffffff, 0x9b59b6])), bx + (rnd() - 0.5) * 3.4, 0.8, bz + (rnd() - 0.5) * 3.4, g, false); }
  for (const x of [-18, 18]) lamp(x, -5, 0, g, 0);
}
// school: brick building with a clock tower, flag pole, school yard
{
  const g = placeGroup("school", 1);
  flat(g, 90, 44, std(0x6c7078, { roughness: 0.95 }), 0, 0.03, -4);
  for (let k = 0; k < 6; k++) flat(g, 1.8, 1.8, std(0xf4f4f4), 9 + (k % 2) * 2.1, 0.05, -2 - Math.floor(k / 2) * 2.1);
  const brick = std(0xffffff, { map: brickTex, roughness: 0.9 });
  mesh(box(58, 16, 14), brick, 0, 8, -31, g); mesh(box(59, 1, 15), std(0x7a6a5e), 0, 16.5, -31, g);
  mesh(box(12, 25, 15), brick, 0, 12.5, -31.4, g); const tr = mesh(new THREE.ConeGeometry(9, 6, 4), std(0x3a4a5a), 0, 28, -31.4, g); tr.rotation.y = Math.PI / 4;
  mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.4, 32), std(0xf4f4f0), 0, 20, -23.7, g).rotation.x = Math.PI / 2;
  mesh(box(0.25, 2, 0.2), std(0x222222), 0, 20.8, -23.4, g, false); mesh(box(1.5, 0.25, 0.2), std(0x222222), 0.6, 20, -23.4, g, false);
  const S = label("SCHOOL", 512, 128, "#2a4a8a", "#ffffff", "900 90px Arial Black");
  mesh(new THREE.PlaneGeometry(10, 2.5), std(0xffffff, { map: S }), 0, 14, -23.8, g, false);
  for (let fl = 0; fl < 2; fl++) for (let x = -26; x <= 26; x += 5) if (Math.abs(x) > 7) windowAt(g, x, 5 + fl * 6, -24, rnd() < 0.5);
  mesh(box(5, 6.4, 0.3), std(0x2a5a9a), 0, 3.2, -23.7, g);
  for (let k = 0; k < 3; k++) mesh(box(12, 0.5, 1.4), std(0xb8b4ac), 0, 0.25 + k * 0.5, -20.5 - k * 1.2 + 2.4, g);
  mesh(new THREE.CylinderGeometry(0.18, 0.18, 17, 8), std(0xd0d0d0, { metalness: 0.7 }), 20, 8.5, -13, g);
  mesh(new THREE.PlaneGeometry(4, 2.6), std(0xc0262a, { side: THREE.DoubleSide }), 22, 15.6, -13, g, false);
  for (const [x, z] of [[-36, -16], [36, -18], [-44, -2], [44, 0]]) tree(x, z, 1.2, g);
  const hoop = new THREE.Group(); hoop.position.set(-20, 0, -8); g.add(hoop);
  mesh(new THREE.CylinderGeometry(0.2, 0.2, 10, 8), std(0x444444), 0, 5, 0, hoop); mesh(box(3.6, 2.4, 0.2), std(0xf4f4f4), 0, 10, 0.3, hoop); mesh(new THREE.TorusGeometry(0.7, 0.08, 6, 16), std(0xe06a1a), 0, 9.2, 1.1, hoop).rotation.x = Math.PI / 2;
}
const STORE_SIGNS = [];
// downtown: a row of shops with awnings and signs
{
  const g = placeGroup("downtown", 2), slab = std(0xc2c6cc, { roughness: 0.95 });
  mesh(box(150, 0.35, 12), slab, 0, 0.175, -1, g, false);
  flat(g, 150, 22, std(0x3b3e45, { roughness: 0.92 }), 0, 0.04, 16);
  for (let x = -70; x < 70; x += 10) mesh(box(5, 0.03, 0.4), std(0xe8c33a), x, 0.07, 16, g, false);
  const NAMES = ["BAKERY", "CAFE", "TOYS", "BOOKS", "PIZZA", "FLOWERS", "BARBER", "ARCADE", "DINER", "MUSIC"];
  const WALLS = [0xe8a493, 0x9cbbe0, 0xf2c46b, 0xa8d0b0, 0xd9b3d9, 0xf4f1ea, 0xc8846a, 0x8fa8c8, 0xe0c890, 0xb0c8a0];
  NAMES.forEach((nm, k) => {
    const x = -63 + k * 14, h = 14 + (k % 3) * 3;
    mesh(box(13.6, h, 12), std(WALLS[k], { roughness: 0.85 }), x, h / 2, -13, g);
    mesh(box(13.8, 0.8, 12.4), std(0xf4f1ea), x, h + 0.4, -13, g);
    mesh(box(9, 5, 0.3), glassLit, x - 1.6, 3.6, -6.85, g, false); mesh(box(9.4, 0.4, 0.5), std(0xf4f1ea), x - 1.6, 1.0, -6.8, g, false);
    mesh(box(2.6, 5.2, 0.3), std(pick([0x2a2a2a, 0x6a3a1e, 0x2c4f73])), x + 4.6, 2.6 + 0.35, -6.85, g);
    const aw = canvasTex(128, 32, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? "#ffffff" : "#" + new THREE.Color(BRIGHT[k % 6]).getHexString(); c.fillRect(i * 16, 0, 16, 32); } });
    const awn = mesh(box(13, 0.3, 3.4), std(0xffffff, { map: aw }), x, 6.9, -5.4, g); awn.rotation.x = 0.32;
    STORE_SIGNS[k] = mesh(new THREE.PlaneGeometry(10, 1.9), std(0xffffff, { map: label(nm, 512, 96, "#2a2a30", "#ffe9a8", "900 68px Arial Black") }), x, 8.9, -6.84, g, false); STORE_SIGNS[k].userData.def = nm;
    for (const wx of [-3.5, 3.5]) windowAt(g, x + wx, 12, -7, rnd() < 0.6);
  });
  for (const x of [-50, -25, 0, 25, 50]) lamp(x, -5.6, 0, g, 0.35);
  for (const x of [-37, 37]) { mesh(box(3, 1.2, 3), std(0x8a7a6a), x, 0.95, 3, g); tree(x, 3, 0.8, g); }
  [[-42, 0x2f5f9a], [-14, 0xe8e4da], [30, 0xb8322c]].forEach(([x, c]) => car(x, 10.2, Math.PI / 2, c, false, g));
}
// town hall: columns, steps, a dome and flags
{
  const g = placeGroup("townhall", 3);
  flat(g, 100, 64, std(0xffffff, { map: checkTex("#d8cdb4", "#c4b89c") }), 0, 0.03, -8);
  const white = std(0xf2eee4, { roughness: 0.6 });
  mesh(box(52, 2.4, 22), white, 0, 1.2, -36, g);
  mesh(box(46, 18, 16), white, 0, 11.4, -37, g);
  for (let k = 0; k < 6; k++) mesh(new THREE.CylinderGeometry(1, 1.1, 13, 20), white, -12.5 + k * 5, 8.9, -25, g);
  mesh(box(34, 1.6, 7), white, 0, 16.2, -25, g);
  const ped = gable(32, 5, 5, white); ped.position.set(0, 17, -25); g.add(ped);
  mesh(new THREE.PlaneGeometry(14, 1.4), std(0xffffff, { map: label("TOWN HALL", 512, 64, "#f2eee4", "#3a3a3a", "900 48px Georgia") }), 0, 16.2, -21.44, g, false);
  for (let k = 0; k < 3; k++) mesh(box(36, 0.8, 2), white, 0, 0.4 + k * 0.8, -18.5 - k * 1.6, g);
  mesh(new THREE.CylinderGeometry(6.4, 6.4, 4, 32), white, 0, 22.4, -37, g); const dome = mesh(new THREE.SphereGeometry(6.6, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), std(0x5a8a7a, { roughness: 0.5, metalness: 0.3 }), 0, 24.4, -37, g);
  mesh(new THREE.CylinderGeometry(0.15, 0.15, 5, 8), std(0xc9a23a, { metalness: 0.8 }), 0, 33, -37, g);
  mesh(box(5, 8, 0.3), std(0x4a2a18), 0, 6.4, -28.8, g);
  for (const x of [-18, 18]) for (const y of [7, 13]) windowAt(g, x, y, -29, rnd() < 0.6);
  for (const sx of [-1, 1]) { mesh(new THREE.CylinderGeometry(0.18, 0.18, 18, 8), std(0xd0d0d0, { metalness: 0.7 }), sx * 24, 9, -16, g);
    mesh(new THREE.PlaneGeometry(4.2, 2.8), std(sx < 0 ? 0x2a4a9a : 0xc0262a, { side: THREE.DoubleSide }), sx * 24 + 2.1, 16.4, -16, g, false); }
  for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) mesh(rbox(4, 2, 2, 0.6), std(0x3d6e34, { roughness: 1 }), sx * (28 + k * 4.4), 1, -24, g);
  fountainAt(g, -30, -4, 4.5); for (const x of [-42, 42]) tree(x, -8, 1.3, g);
  for (const x of [-16, 16]) lamp(x, -8, 0, g, 0);
}
// forest: a dirt path between tall pines, rocks, logs, mushrooms
{
  const g = placeGroup("forest", 4);
  flat(g, 260, 260, std(0x3f6a34, { roughness: 1 }), 0, 0.01, -40); flat(g, 7, 220, std(0x8a6a48, { roughness: 1 }), 0, 0.03, -50);
  const list = []; for (let i = 0; i < 520; i++) { const x = (rnd() - 0.5) * 220, z = 40 - rnd() * 230; if (Math.abs(x) < 11 || (z > 10 && Math.abs(x) < 26)) continue; list.push([x, z, 1.4 + rnd() * 1.1]); }
  pines(list, g);
  for (let k = 0; k < 18; k++) { const sx = k % 2 ? 1 : -1, z = 20 - k * 7; mesh(new THREE.IcosahedronGeometry(0.8 + rnd() * 0.9, 0), std(0x8a8a84, { flatShading: true }), sx * (6 + rnd() * 3), 0.4, z, g); }
  for (const [x, z] of [[-7.5, -6], [8, -22], [-8, -40]]) { const l = mesh(new THREE.CylinderGeometry(0.8, 0.9, 7, 10), std(0x6a4a30), x, 0.8, z, g); l.rotation.z = Math.PI / 2; l.rotation.y = 0.4; }
  for (let k = 0; k < 10; k++) { const x = (k % 2 ? 1 : -1) * (5 + rnd() * 2), z = 6 - k * 5; mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.6, 6), std(0xf2eee0), x, 0.3, z, g, false); mesh(new THREE.SphereGeometry(0.4, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), std(0xd02a2a), x, 0.55, z, g, false); }
}
// lake: sand, water, a wooden dock and a rowing boat
{
  const g = placeGroup("lake", 5);
  flat(g, 160, 16, std(0xe2cf9a, { roughness: 1 }), 0, 0.04, -2);
  flat(g, 220, 110, std(0x3f8fc8, { roughness: 0.05, metalness: 0.3, envMapIntensity: 1.4 }), 0, 0.02, -65);
  const wood = std(0x8a6a48, { roughness: 0.9 });
  mesh(box(5, 0.4, 28), wood, 12, 0.7, -22, g);
  for (let z = -10; z >= -34; z -= 6) for (const sx of [-2.2, 2.2]) mesh(new THREE.CylinderGeometry(0.3, 0.3, 3, 8), wood, 12 + sx, 0, z, g);
  const boat = new THREE.Group(); boat.position.set(18.5, 0.25, -24); g.add(boat);
  mesh(rbox(3.4, 1.3, 8, 0.5), std(0xc0392b), 0, 0.5, 0, boat); mesh(box(2.6, 0.3, 6.8), std(0xd8b880), 0, 1.0, 0, boat, false);
  for (let k = 0; k < 24; k++) mesh(new THREE.CylinderGeometry(0.08, 0.1, 2.5 + rnd() * 1.5, 5), std(0x5a7a3a), -16 + (rnd() - 0.5) * 8, 1.2, -9 - rnd() * 2, g, false);
  for (const [x, z] of [[-34, 0], [36, -1], [-48, 2]]) tree(x, z, 1.2, g);
}
// mansion: a big house with columns, a pool, hedges and topiaries
{
  const g = placeGroup("mansion", 6);
  flat(g, 10, 60, std(0xd9cdb0, { roughness: 1 }), 0, 0.03, -8);
  const cream = std(0xf2ead8, { roughness: 0.7 }), dark = std(0x3a3540, { roughness: 0.8 });
  mesh(box(50, 20, 16), cream, 0, 10, -36, g);
  const rf = gable(50, 16, 7, dark); rf.position.set(0, 20, -36); g.add(rf);
  for (const x of [-7.5, -2.5, 2.5, 7.5]) mesh(new THREE.CylinderGeometry(0.8, 0.9, 12, 16), cream, x, 6, -23.5, g);
  mesh(box(18, 1, 6), cream, 0, 12.5, -24.5, g); const pr = gable(16, 4, 3, dark); pr.position.set(0, 13, -24.5); g.add(pr);
  for (const x of [-21, -15, -9, 9, 15, 21]) for (const y of [5, 14]) windowAt(g, x, y, -28, rnd() < 0.6);
  windowAt(g, 0, 15.5, -28, true);
  mesh(box(5, 8, 0.3), std(0x3a2414), 0, 4, -27.8, g);
  for (const sx of [-1, 1]) { mesh(new THREE.ConeGeometry(1.4, 5, 10), std(0x2f5f2a, { flatShading: true }), sx * 4.5, 2.5, -25.5, g);
    for (let k = 0; k < 4; k++) mesh(rbox(3.6, 1.8, 2, 0.6), std(0x3d6e34, { roughness: 1 }), sx * 7.5, 0.9, -6 - k * 4, g); }
  fountainAt(g, 0, -15, 3.6);
  mesh(box(16, 0.8, 10), std(0xf4f4f0), -22, 0.4, -10, g); flat(g, 14.6, 8.6, std(0x48b0e8, { roughness: 0.05, metalness: 0.2, emissive: 0x0a3a5a, emissiveIntensity: 0.4 }), -22, 0.82, -10);
  for (const [x, z] of [[-38, -14], [38, -16], [32, -2]]) tree(x, z, 1.3, g);
}
// farm at the edge of town: dirt road, red barn, silo, fields, hay bales
{
  const g = placeGroup("farm", 7);
  flat(g, 10, 240, std(0x9a7a52, { roughness: 1 }), 0, 0.03, -60);
  for (let k = 0; k < 24; k++) flat(g, 3, 90, std(k % 2 ? 0x7a5a3a : 0x6a8a3a, { roughness: 1 }), 14 + k * 3, 0.03, -58);
  const barn = new THREE.Group(); barn.position.set(-26, 0, -30); g.add(barn);
  const red = std(0xa8322a, { roughness: 0.85 });
  mesh(box(16, 11, 20), red, 0, 5.5, 0, barn); const br = gable(16, 20, 7, std(0x3a3540)); br.position.set(0, 11, 0); barn.add(br);
  mesh(box(7, 8, 0.3), std(0xf4f1ea), 0, 4, 10.1, barn); for (const r of [0.85, -0.85]) mesh(box(0.5, 10.4, 0.35), std(0xf4f1ea), 0, 4, 10.2, barn).rotation.z = r;
  mesh(new THREE.CylinderGeometry(3.5, 3.5, 18, 20), std(0xb8bcc0, { metalness: 0.5, roughness: 0.4 }), -38, 9, -24, g);
  mesh(new THREE.SphereGeometry(3.6, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0x9aa0a6, { metalness: 0.5 }), -38, 18, -24, g);
  const wood = std(0x8a6a48);
  for (const sx of [-1, 1]) for (let z = 10; z > -90; z -= 4) { mesh(box(0.3, 2.6, 0.3), wood, sx * 8, 1.3, z, g); mesh(box(0.15, 0.3, 4), wood, sx * 8, 2.0, z - 2, g); mesh(box(0.15, 0.3, 4), wood, sx * 8, 1.1, z - 2, g); }
  for (const [x, z] of [[20, -14], [26, -20], [34, -12], [44, -26]]) mesh(new THREE.CylinderGeometry(1.6, 1.6, 2.4, 18), std(0xe0c060, { roughness: 1 }), x, 1.6, z, g).rotation.z = Math.PI / 2;
  const sg = new THREE.Group(); sg.position.set(-11, 0, -16); sg.rotation.y = 0.35; g.add(sg);
  mesh(box(0.35, 6, 0.35), wood, -2.2, 3, 0, sg); mesh(box(0.35, 6, 0.35), wood, 2.2, 3, 0, sg);
  mesh(box(6, 2.6, 0.3), std(0xffffff, { map: label("TOWN LIMIT", 512, 220, "#2f6a3a", "#ffffff", "900 78px Arial Black") }), 0, 5, 0.1, sg);
  for (const [x, z] of [[-14, -60], [14, -70], [-50, -10]]) tree(x, z, 1.3, g);
}

// ---------------------------------------------------------------- characters
function faceTex(mode, brows = 0) {
  return canvasTex(256, 256, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    const big = mode === "shock", closed = mode === "sleep";
    const eye = (ex, wink) => {
      x.fillStyle = "#16161a";
      if (closed || wink) { x.lineWidth = 7; x.strokeStyle = "#16161a"; x.beginPath(); x.arc(ex, 112, 15, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke(); return; }
      x.beginPath(); x.ellipse(ex, 116, big ? 20 : 15, big ? 27 : 20, 0, 0, Math.PI * 2); x.fill();
      x.fillStyle = "#fff"; x.beginPath(); x.arc(ex + 5, 107, big ? 7 : 5, 0, Math.PI * 2); x.fill();
    };
    eye(90, false); eye(166, mode === "wink");
    x.strokeStyle = "#16161a"; x.lineWidth = 7; x.lineCap = "round"; x.fillStyle = "#16161a";
    if (brows) { x.beginPath(); x.moveTo(70, 82 - brows * 6); x.lineTo(108, 86 + brows * 4); x.moveTo(186, 82 - brows * 6); x.lineTo(148, 86 + brows * 4); x.stroke(); }
    if (mode === "sweat") { x.beginPath(); x.moveTo(100, 182); x.quadraticCurveTo(114, 170, 128, 182); x.quadraticCurveTo(142, 194, 156, 182); x.stroke();
      x.fillStyle = "#7cc8ff"; for (const [dx, dy, r] of [[206, 58, 11], [40, 74, 8], [214, 104, 7]]) { x.beginPath(); x.moveTo(dx, dy - r * 1.8); x.quadraticCurveTo(dx + r, dy, dx, dy + r); x.quadraticCurveTo(dx - r, dy, dx, dy - r * 1.8); x.fill(); } }
    else if (mode === "o" || mode === "shock") { x.beginPath(); x.ellipse(128, 184, 11, 15, 0, 0, Math.PI * 2); x.fill(); }
    else if (mode === "open" || mode === "happy") { x.beginPath(); x.moveTo(98, 166); x.quadraticCurveTo(128, 216, 158, 166); x.closePath(); x.fill();
      if (mode === "happy") { x.fillStyle = "#fff"; x.fillRect(108, 167, 40, 8); } }
    else if (mode === "flat" || mode === "angry") { x.beginPath(); x.moveTo(108, 180); x.lineTo(148, 180); x.stroke(); }
    else if (mode === "smirk") { x.beginPath(); x.moveTo(104, 176); x.quadraticCurveTo(136, 192, 156, 168); x.stroke(); }
    else if (mode === "sad" || mode === "cry") { x.beginPath(); x.moveTo(104, 188); x.quadraticCurveTo(128, 164, 152, 188); x.stroke();
      if (mode === "cry") { x.fillStyle = "#5ab4ff"; for (const ex of [84, 160]) { x.beginPath(); x.ellipse(ex, 150, 7, 13, 0, 0, Math.PI * 2); x.fill(); } } }
    else if (mode !== "sleep") { x.beginPath(); x.moveTo(102, 172); x.quadraticCurveTo(128, 196, 154, 172); x.stroke(); }
    else { x.beginPath(); x.moveTo(116, 182); x.lineTo(140, 182); x.stroke(); }
  });
}
const FACES = { smile: faceTex("smile"), happy: faceTex("happy"), o: faceTex("o"), open: faceTex("open"), flat: faceTex("flat", 1), smirk: faceTex("smirk", 1),
  frown: faceTex("flat", -1), sad: faceTex("sad", -1), cry: faceTex("cry", -1), angry: faceTex("angry", 2), shock: faceTex("shock", -1), sleep: faceTex("sleep"), wink: faceTex("wink"), sweat: faceTex("sweat", -1) };
const SHADOW_FACES = {};
function shadowFace(k) { if (SHADOW_FACES[k]) return SHADOW_FACES[k]; const src = (FACES[k] || FACES.smile).image;
  return (SHADOW_FACES[k] = canvasTex(256, 256, (x) => { x.drawImage(src, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = "#f4f4ff"; x.fillRect(0, 0, 256, 256); })); }
const torsoTex = (kind, c, extra) => canvasTex(256, 256, (x, w, h) => {
  x.fillStyle = c; x.fillRect(0, 0, w, h);
  if (kind === "suit" || kind === "tie") {
    if (kind === "suit") { x.fillStyle = "#f2f2f2"; x.beginPath(); x.moveTo(84, 0); x.lineTo(172, 0); x.lineTo(128, 150); x.closePath(); x.fill(); }
    x.fillStyle = extra || "#9b1c22"; x.beginPath(); x.moveTo(118, 6); x.lineTo(138, 6); x.lineTo(142, 120); x.lineTo(128, 140); x.lineTo(114, 120); x.closePath(); x.fill();
    if (kind === "suit") { x.strokeStyle = "rgba(0,0,0,.35)"; x.lineWidth = 4; x.beginPath(); x.moveTo(128, 150); x.lineTo(128, 256); x.stroke(); }
  }
  if (kind === "police") { x.fillStyle = "#d8b13a"; x.beginPath(); x.moveTo(70, 70); x.lineTo(90, 62); x.lineTo(98, 84); x.lineTo(80, 96); x.lineTo(64, 84); x.closePath(); x.fill();
    x.fillStyle = "#1a1a1a"; x.fillRect(0, 214, 256, 22); x.fillStyle = "#c9a23a"; x.fillRect(116, 212, 24, 26); }
  if (kind === "hoodie") { x.fillStyle = "rgba(0,0,0,.18)"; x.fillRect(64, 150, 128, 70); x.strokeStyle = "#f4f4f4"; x.lineWidth = 5; x.beginPath(); x.moveTo(110, 0); x.lineTo(106, 80); x.moveTo(146, 0); x.lineTo(150, 80); x.stroke(); }
  if (kind === "coat") { x.fillStyle = "#f6f6f6"; x.fillRect(0, 0, 92, 256); x.fillRect(164, 0, 92, 256); x.fillStyle = "#7fb4e0"; x.fillRect(92, 0, 72, 256); x.fillStyle = "#c33"; x.fillRect(30, 70, 30, 6); }
  if (kind === "apron") { x.fillStyle = extra || "#f4f4f4"; x.fillRect(60, 40, 136, 216); x.fillRect(100, 0, 8, 40); x.fillRect(148, 0, 8, 40); }
  if (kind === "letter") { x.fillStyle = extra || "#fff"; x.font = "900 150px Arial Black"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText((extra && extra.length === 1 ? extra : "H"), 128, 140); }
  if (kind === "dollar") { x.fillStyle = "#f2d24a"; x.font = "900 150px Arial Black"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("$", 128, 136); }
});
const LOOKS = {
  kid: { shirt: 0xcc2a27, pants: 0xb92326, hair: 0x5a3720, style: "spiky", band: true },
  boy: { shirt: 0x2f7de0, pants: 0x2b3550, hair: 0x2a1d14, style: "short" },
  girl: { shirt: 0xe85d9a, pants: 0x3a3a5a, hair: 0x6b3a1e, style: "ponytail" },
  man: { shirt: 0x3f7d4f, pants: 0x2f3440, hair: 0x2a2a2a, style: "short" },
  woman: { shirt: 0x7a4b8c, pants: 0x2b2b3a, hair: 0x6b4226, style: "long" },
  detective: { shirt: 0x2b2f3a, pants: 0x23262e, skin: 0xf2d2b0, hair: 0xb98d4e, style: "wavy", outfit: "suit", face: "smirk" },
  police: { shirt: 0x1f2a55, pants: 0x1a2140, hair: 0x2a2a2a, style: "police", outfit: "police", face: "flat" },
  grandma: { shirt: 0xb784c9, pants: 0x8a5aa0, skin: 0xf2d2b0, hair: 0xdcdcdc, style: "bun", glasses: true },
  grandpa: { shirt: 0x8a6a4a, pants: 0x5a5a5a, skin: 0xf2d2b0, hair: 0xdddddd, style: "bald", glasses: true, mustache: true },
  boss: { shirt: 0x15161a, pants: 0x15161a, hair: 0x1a1a1a, style: "short", outfit: "suit", face: "smirk" },
  rich: { shirt: 0x1d2a48, pants: 0x1d2a48, skin: 0xf2d2b0, hair: 0xe0c070, style: "wavy", outfit: "suit", glasses: true, face: "smirk" },
  robber: { shirt: 0x26262a, pants: 0x1c1c20, hair: 0x111111, style: "beanie", mask: true, outfit: "plain", face: "smirk" },
  doctor: { shirt: 0x7fb4e0, pants: 0x3a5a7a, hair: 0x3a2a1a, style: "short", outfit: "coat", glasses: true },
  teacher: { shirt: 0x4a6a8a, pants: 0x3a3a48, hair: 0x7a4a2a, style: "bun", glasses: true, outfit: "tie" },
  mailman: { shirt: 0x4a6fa8, pants: 0x2a3a5a, hair: 0x3a2a1a, style: "cap" },
  chef: { shirt: 0xf4f4f4, pants: 0x2a2a2a, hair: 0x2a1a10, style: "chef", outfit: "apron", mustache: true },
  baker: { shirt: 0xe8a0b0, pants: 0x5a3a3a, hair: 0xc07a3a, style: "ponytail", outfit: "apron" },
  mayor: { shirt: 0x6a1d22, pants: 0x222222, skin: 0xf2d2b0, hair: 0x8a8a8a, style: "short", outfit: "suit", mustache: true },
  judge: { shirt: 0x16161a, pants: 0x16161a, skin: 0xf2d2b0, hair: 0xf0f0f0, style: "wavy", glasses: true, face: "flat" },
  clown: { shirt: 0xf2c40f, pants: 0x2a8ad8, skin: 0xf6e6dc, hair: 0xff6a1a, style: "wavy", nose: true, outfit: "plain", face: "happy" },
  robot: { shirt: 0x8a96a8, pants: 0x5a6270, skin: 0xb8c2cc, hair: 0x6a7480, style: "bald", robot: true },
  iceguard: { shirt: 0x5ab0e0, pants: 0x2a4a6a, skin: 0xf2d2b0, hair: 0x1a1a1a, style: "police", outfit: "police", face: "flat" },
  queen: { shirt: 0xbfe6ff, pants: 0x8ab8d8, skin: 0xf2e2d8, hair: 0xf0f8ff, style: "long", crown: true, face: "flat" },
  diver: { shirt: 0xcc2a27, pants: 0xb92326, hair: 0x5a3720, style: "spiky", band: true, helmet: true },
};
const LOOK_NAMES = Object.keys(LOOKS);
function character(o) {
  const shirt = col(o.shirt, 0xcc2a27), pants = col(o.pants, 0xb92326), skin = col(o.skin, 0xe6b487), hair = col(o.hair, 0x5a3720);
  const style = o.style || "spiky", outfit = o.outfit || "plain";
  const root = new THREE.Group(); root.visible = false; scene.add(root);
  const body = new THREE.Group(); root.add(body);
  const sk = std(skin, o.robot ? { roughness: 0.3, metalness: 0.7 } : { roughness: 0.6 }), sh = std(shirt, { roughness: 0.7 }), pa = std(pants, { roughness: 0.75 });
  const limb = (mat, x, y, ox = 0) => { const piv = new THREE.Group(); piv.position.set(x, y, 0); body.add(piv); mesh(rbox(1, 2, 1, 0.14), mat, ox, -1, 0, piv); return piv; };
  const legL = limb(pa, -0.5, 2), legR = limb(pa, 0.5, 2);
  mesh(rbox(2, 2, 1, 0.12), sh, 0, 3, 0, body);
  if (outfit !== "plain") mesh(new THREE.PlaneGeometry(1.9, 1.9), std(0xffffff, { map: torsoTex(outfit, "#" + new THREE.Color(shirt).getHexString(), o.extra) }), 0, 3, 0.505, body, false);
  const coatArms = outfit === "coat" ? std(0xf6f6f6, { roughness: 0.7 }) : sh;
  const armL = limb(coatArms, -1.02, 3.95, -0.5), armR = limb(coatArms, 1.02, 3.95, 0.5);
  for (const [a, ox] of [[armL, -0.5], [armR, 0.5]]) mesh(rbox(1.02, 0.55, 1.02, 0.14), sk, ox, -1.72, 0, a);
  const hand = new THREE.Group(); hand.position.set(0.5, -2.15, 0.1); armR.add(hand);
  const head = new THREE.Group(); head.position.set(0, 4.05, 0); body.add(head);
  mesh(rbox(1.62, 1.5, 1.5, 0.4), sk, 0, 0.75, 0, head);
  const faceMat = new THREE.MeshStandardMaterial({ map: FACES[o.face] || FACES.smile, transparent: true, roughness: 0.6 });
  mesh(new THREE.PlaneGeometry(1.35, 1.35), faceMat, 0, 0.68, 0.757, head, false);
  const hm = std(hair, { roughness: 0.75, flatShading: style === "spiky" }), hd = std(new THREE.Color(hair).multiplyScalar(0.72), { roughness: 0.75 });
  if (style === "spiky") {
    mesh(rbox(1.72, 0.7, 1.62, 0.28), hm, 0, 1.45, -0.04, head);
    for (const [sx, sy, sz, tilt] of [[-0.55, 0.3, 0.45, -0.45], [-0.18, 0.4, 0.55, -0.3], [0.2, 0.4, 0.5, -0.35], [0.56, 0.3, 0.4, -0.5], [-0.4, 0.3, -0.25, -1.0], [0.4, 0.3, -0.25, -1.0], [0, 0.42, 0.0, -0.75], [0, 0.2, -0.6, -1.3]]) {
      const c = mesh(new THREE.ConeGeometry(0.42, 0.85, 5), hm, sx, 1.5 + sy * 0.6, sz, head); c.rotation.x = tilt; c.rotation.z = -sx * 0.6; }
  } else if (style === "wavy") {
    mesh(rbox(1.8, 0.9, 1.7, 0.4), hm, 0, 1.55, -0.05, head);
    for (let k = 0; k < 5; k++) { const r = mesh(rbox(1.86 - k * 0.04, 0.2, 0.42, 0.1), k % 2 ? hm : hd, 0.06, 1.72 + Math.sin(k * 0.9) * 0.12, 0.62 - k * 0.34, head); r.rotation.x = -0.35; }
    mesh(rbox(1.0, 0.45, 0.55, 0.2), hm, 0.35, 1.68, 0.78, head).rotation.z = -0.3;
    for (const sx of [-1, 1]) mesh(rbox(0.5, 1.0, 1.6, 0.2), hm, sx * 0.86, 1.0, -0.05, head);
    mesh(rbox(1.8, 1.3, 0.5, 0.2), hm, 0, 0.95, -0.72, head);
  } else if (style === "long" || style === "ponytail") {
    mesh(rbox(1.82, 0.7, 1.72, 0.32), hm, 0, 1.5, -0.04, head);
    mesh(rbox(1.0, 0.3, 0.5, 0.12), hd, -0.35, 1.4, 0.78, head).rotation.z = 0.25;
    if (style === "long") { mesh(rbox(1.9, 2.3, 0.6, 0.25), hm, 0, 0.45, -0.62, head); for (const sx of [-1, 1]) mesh(rbox(0.36, 2.0, 1.2, 0.15), hm, sx * 0.92, 0.55, -0.1, head); }
    else { mesh(new THREE.SphereGeometry(0.45, 12, 10), hm, 0, 1.3, -1.0, head); mesh(rbox(0.6, 1.5, 0.6, 0.28), hm, 0, 0.5, -1.15, head); for (const sx of [-1, 1]) mesh(rbox(0.3, 1.0, 1.2, 0.12), hm, sx * 0.9, 1.0, -0.1, head); }
  } else if (style === "short") {
    mesh(rbox(1.74, 0.55, 1.64, 0.26), hm, 0, 1.48, -0.04, head);
    mesh(rbox(1.7, 0.3, 0.5, 0.14), hd, 0, 1.38, 0.62, head).rotation.x = -0.4;
    for (const sx of [-1, 1]) mesh(rbox(0.28, 0.8, 1.3, 0.12), hm, sx * 0.86, 1.05, -0.1, head);
  } else if (style === "bun") {
    mesh(rbox(1.76, 0.6, 1.66, 0.28), hm, 0, 1.48, -0.04, head); mesh(new THREE.SphereGeometry(0.55, 14, 10), hm, 0, 2.0, -0.35, head);
    for (const sx of [-1, 1]) mesh(rbox(0.3, 0.9, 1.3, 0.12), hm, sx * 0.88, 1.0, -0.1, head);
  } else if (style === "bald") {
    for (const sx of [-1, 1]) mesh(rbox(0.3, 0.6, 1.2, 0.12), hm, sx * 0.86, 0.95, -0.15, head);
  } else if (style === "cap") {
    const cc = std(col(o.cap, 0x2a4f8a), { roughness: 0.6 });
    mesh(rbox(1.74, 0.55, 1.64, 0.26), cc, 0, 1.55, -0.02, head); mesh(rbox(1.5, 0.12, 0.9, 0.05), cc, 0, 1.33, 1.0, head);
    for (const sx of [-1, 1]) mesh(rbox(0.28, 0.6, 1.2, 0.12), hm, sx * 0.86, 1.0, -0.15, head);
  } else if (style === "beanie") {
    mesh(rbox(1.76, 0.9, 1.66, 0.4), std(0x222226, { roughness: 0.9 }), 0, 1.55, -0.02, head);
  } else if (style === "police") {
    mesh(rbox(1.72, 0.45, 1.62, 0.2), std(0x1c2550), 0, 1.5, 0, head);
    mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.15, 24), std(0x12183a), 0, 1.35, 0.15, head);
    mesh(box(0.3, 0.25, 0.05), std(0xd8b13a, { metalness: 0.6, roughness: 0.3 }), 0, 1.55, 0.83, head, false);
  } else if (style === "chef") {
    mesh(new THREE.CylinderGeometry(0.85, 0.8, 1.2, 20), std(0xffffff), 0, 2.0, 0, head); mesh(new THREE.SphereGeometry(0.95, 16, 10), std(0xffffff), 0, 2.6, 0, head);
  }
  if (o.band) {
    mesh(rbox(1.68, 0.32, 1.56, 0.12), std(0xd02a2a, { roughness: 0.6 }), 0, 1.2, 0, head);
    const Hh = canvasTex(64, 64, (x) => { x.fillStyle = "#fff"; x.font = "900 54px Arial Black"; x.textAlign = "center"; x.fillText("H", 32, 52); });
    mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshStandardMaterial({ map: Hh, transparent: true }), 0, 1.2, 0.79, head, false);
  }
  if (o.glasses) { const gm = std(0x111111, { roughness: 0.3 }); for (const sx of [-0.33, 0.33]) mesh(new THREE.TorusGeometry(0.2, 0.04, 8, 20), gm, sx, 0.88, 0.8, head, false); mesh(box(0.25, 0.05, 0.05), gm, 0, 0.9, 0.8, head, false); }
  if (o.mustache) mesh(rbox(0.7, 0.16, 0.12, 0.06), std(col(o.hair, 0x3a2a1a)), 0, 0.5, 0.79, head, false);
  if (o.nose) mesh(new THREE.SphereGeometry(0.2, 14, 10), std(0xe8201a, { roughness: 0.35 }), 0, 0.62, 0.82, head, false);
  if (o.mask) mesh(rbox(1.66, 0.42, 1.54, 0.12), std(0x111111), 0, 0.86, 0, head, false).position.z = 0.02;
  if (o.robot) { const mt = std(0x9aa4b0, { metalness: 0.8, roughness: 0.3 }); mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.8, 6), mt, 0, 1.85, 0, head); mesh(new THREE.SphereGeometry(0.16, 10, 8), std(0xff3030, { emissive: 0xff0000, emissiveIntensity: 2 }), 0, 2.3, 0, head, false);
    for (const sx of [-1, 1]) mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 14), mt, sx * 0.86, 0.8, 0, head).rotation.z = Math.PI / 2;
    mesh(box(1.9, 0.12, 0.08), std(0x3af0ff, { emissive: 0x3af0ff, emissiveIntensity: 1.2 }), 0, 3.6, 0.52, body, false); }
  if (o.helmet) { mesh(new THREE.SphereGeometry(1.35, 24, 16), std(0xcfefff, { transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.2, depthWrite: false }), 0, 0.75, 0, head, false); mesh(new THREE.TorusGeometry(1.0, 0.18, 8, 24), std(0xc8a040, { metalness: 0.8, roughness: 0.3 }), 0, -0.25, 0, head).rotation.x = Math.PI / 2; }
  if (o.crown) { const gm = std(0xbfe8ff, { metalness: 0.3, roughness: 0.05, emissive: 0x8ad0ff, emissiveIntensity: 0.4 }); mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.35, 16, 1, true), gm, 0, 1.95, 0, head);
    for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; mesh(new THREE.ConeGeometry(0.16, 0.6, 6), gm, Math.cos(a) * 0.72, 2.35, Math.sin(a) * 0.72, head); } }
  if (o.beard) { const bm = std(col(o.hair, 0xdddddd), { roughness: 0.9 }); mesh(rbox(1.5, 0.9, 0.5, 0.2), bm, 0, 0.1, 0.62, head); mesh(rbox(0.9, 0.6, 0.4, 0.18), bm, 0, -0.35, 0.68, head); }
  if (o.snorkel) { const sm = std(0x2ab0d8, { roughness: 0.4 }); mesh(rbox(1.5, 0.55, 0.3, 0.12), std(0xcfefff, { transparent: true, opacity: 0.45, roughness: 0.05 }), 0, 0.95, 0.82, head, false); mesh(box(1.7, 0.18, 1.6), sm, 0, 0.95, 0, head);
    mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.8, 8), std(0xf2c41a), 0.95, 1.5, 0.3, head); }
  if (o.backpack) { mesh(rbox(1.6, 1.8, 0.8, 0.2), std(col(o.pack, 0x2a8a5a), { roughness: 0.8 }), 0, 3.1, -0.85, body); mesh(rbox(1.3, 0.7, 0.4, 0.15), std(0x1f6a44), 0, 2.6, -1.3, body); }
  if (o.bonnet) { const bn = std(0xf6b8d0, { roughness: 0.8 }); mesh(new THREE.SphereGeometry(1.05, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), bn, 0, 1.1, -0.1, head); mesh(new THREE.TorusGeometry(0.95, 0.12, 8, 24, Math.PI), bn, 0, 1.0, 0.35, head).rotation.z = 0; }
  return { root, body, head, legL, legR, armL, armR, hand, faceMat, face: o.face || "smile", props: {} };
}
const CAST = {};
for (const [name, def] of Object.entries(PKG.cast || {})) {
  const d = typeof def === "string" ? { look: def } : def || {};
  const base = LOOKS[d.look] || LOOKS[name.toLowerCase()] || LOOKS.man;
  CAST[name] = character({ ...base, ...d });
  CAST[name].upside = !!d.upside;
  CAST[name].scale = +d.scale || 1; CAST[name].root.scale.setScalar(CAST[name].scale);
  if (d.shadow) { CAST[name].shadow = true; const sm = std(0x0b0b14, { roughness: 1 }); CAST[name].root.traverse((m) => { if (m.isMesh && m.material !== CAST[name].faceMat) m.material = sm; }); }
  if (d.frozen) { const stone = std(0x9a9a9e, { roughness: 1 }); CAST[name].root.traverse((m) => { if (m.isMesh && m.material !== CAST[name].faceMat) m.material = stone; }); }
}
// townsfolk for the background
const EXTRAS = [];
for (let i = 0; i < 6; i++) EXTRAS.push(character({ ...LOOKS[["man", "woman", "boy", "girl", "grandpa", "mailman"][i]], shirt: pick([0x3a7a5a, 0xd87a3a, 0x5a6ad8, 0xe0c040, 0x9a4ab8, 0x3aa0b8]) }));

// hand props
function handProp(kind) {
  const g = new THREE.Group();
  if (CITY_HAND[kind]) { CITY_HAND[kind](g); return g; }
  if (kind === "phone") { mesh(rbox(0.5, 0.9, 0.12, 0.05), std(0x15151a, { roughness: 0.3 }), 0, 0, 0, g); mesh(new THREE.PlaneGeometry(0.42, 0.78), std(0x4a9aff, { emissive: 0x3a8aff, emissiveIntensity: 0.8 }), 0, 0, 0.065, g, false); }
  else if (kind === "letter") { mesh(box(1.2, 0.8, 0.05), std(0xf6f2e6), 0, 0, 0, g); mesh(new THREE.PlaneGeometry(0.3, 0.3), std(0xc0392b), 0, 0, 0.03, g, false); }
  else if (kind === "money") { for (let k = 0; k < 4; k++) mesh(box(1.3, 0.12, 0.6), std(0x5aa05a), 0, k * 0.13, 0, g); mesh(box(0.2, 0.55, 0.62), std(0xf4f4f4), 0, 0.2, 0, g); }
  else if (kind === "moneybag") { mesh(new THREE.SphereGeometry(0.8, 14, 10), std(0xc8a86a, { roughness: 0.95 }), 0, -0.3, 0, g); mesh(new THREE.ConeGeometry(0.3, 0.5, 10), std(0xc8a86a), 0, 0.5, 0, g);
    mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshStandardMaterial({ map: canvasTex(64, 64, (x) => { x.fillStyle = "#2a6a2a"; x.font = "900 54px Arial"; x.textAlign = "center"; x.fillText("$", 32, 52); }), transparent: true }), 0, -0.3, 0.8, g, false); }
  else if (kind === "key") { const m = std(0xe0b030, { metalness: 0.8, roughness: 0.3 }); mesh(new THREE.TorusGeometry(0.25, 0.08, 8, 16), m, 0, 0.35, 0, g); mesh(box(0.1, 0.7, 0.1), m, 0, -0.1, 0, g); mesh(box(0.25, 0.1, 0.1), m, 0.1, -0.35, 0, g); }
  else if (kind === "gift") { mesh(rbox(1.2, 1.1, 1.2, 0.08), std(0xd83a5a), 0, 0, 0, g); mesh(box(0.2, 1.14, 1.24), std(0xf2d24a), 0, 0, 0, g); mesh(box(1.24, 1.14, 0.2), std(0xf2d24a), 0, 0, 0, g); }
  else if (kind === "magnifier") { mesh(new THREE.TorusGeometry(0.4, 0.08, 8, 20), std(0x333333), 0, 0.5, 0, g); mesh(new THREE.CircleGeometry(0.38, 20), std(0xbfe0ff, { transparent: true, opacity: 0.5 }), 0, 0.5, 0, g, false); mesh(box(0.14, 0.7, 0.14), std(0x6a4024), 0, -0.1, 0, g); }
  else if (kind === "cup") { mesh(new THREE.CylinderGeometry(0.32, 0.26, 0.7, 14), std(0xf4f4f4), 0, 0, 0, g); mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 14), std(0x5a3a20), 0, 0.33, 0, g); }
  else if (kind === "book") { mesh(box(0.9, 1.2, 0.3), std(0x2e6ab8), 0, 0, 0, g); mesh(box(0.85, 1.12, 0.26), std(0xf4f0e4), 0.04, 0, 0, g); }
  else if (kind === "trophy") { const m = std(0xe0b030, { metalness: 0.8, roughness: 0.25 }); mesh(new THREE.CylinderGeometry(0.45, 0.2, 0.7, 16), m, 0, 0.45, 0, g); mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.4, 8), m, 0, -0.1, 0, g); mesh(box(0.6, 0.2, 0.4), m, 0, -0.35, 0, g); }
  else if (kind === "ticket") { mesh(box(1.2, 0.6, 0.04), std(0xf2d24a), 0, 0, 0, g); }
  else if (kind === "pizza") { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(-0.5, 1.1); s.lineTo(0.5, 1.1); s.lineTo(0, 0); mesh(new THREE.ExtrudeGeometry(s, { depth: 0.08, bevelEnabled: false }), std(0xf2b03a), 0, -0.4, 0, g); }
  else if (kind === "hammer") { mesh(box(0.16, 1.5, 0.16), std(0x8a5a32), 0, 0.2, 0, g); mesh(box(0.9, 0.38, 0.38), std(0x55595e, { metalness: 0.7, roughness: 0.3 }), 0.15, 0.95, 0, g); }
  else if (kind === "umbrella") { mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6), std(0x222222), 0, 1.4, 0, g); mesh(new THREE.ConeGeometry(2.2, 0.9, 12, 1, true), std(0x2a6ad8, { side: THREE.DoubleSide }), 0, 3.1, 0, g); }
  else if (kind === "icecream") { mesh(new THREE.ConeGeometry(0.3, 0.9, 12), std(0xd8a860), 0, -0.1, 0, g).rotation.x = Math.PI; mesh(new THREE.SphereGeometry(0.34, 12, 10), std(0xf4a8c8), 0, 0.45, 0, g); mesh(new THREE.SphereGeometry(0.3, 12, 10), std(0xfff4e0), 0, 0.85, 0, g); }
  else if (kind === "flower") { mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.2, 6), std(0x3a7a3a), 0, 0.3, 0, g); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; mesh(new THREE.SphereGeometry(0.2, 8, 6), std(0xe84a7a), Math.cos(a) * 0.25, 0.95, Math.sin(a) * 0.25, g); } mesh(new THREE.SphereGeometry(0.15, 8, 6), std(0xf2d24a), 0, 0.95, 0, g); }
  else if (kind === "jar") { g.scale.setScalar(1.6); mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.0, 14), std(0xeaf6ff, { transparent: true, opacity: 0.35, roughness: 0.05 }), 0, 0.3, 0, g); mesh(new THREE.SphereGeometry(0.3, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffd27a }), 0, 0.28, 0, g); mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.2, 14), std(0x8a5a2a), 0, 0.88, 0, g); }
  else if (kind === "cards") { for (let k = 0; k < 5; k++) { const c = mesh(box(0.55, 0.8, 0.02), std(0xfbfbf6), 0, 0.35, 0.02 * k, g, false); c.rotation.z = (k - 2) * 0.22; c.position.x = (k - 2) * 0.1;
      mesh(new THREE.PlaneGeometry(0.18, 0.18), std(k % 2 ? 0xd01818 : 0x111111), 0, 0.15, 0.012, c, false); } }
  else if (kind === "camera") { mesh(rbox(1.3, 0.85, 0.7, 0.1), std(0x22252a), 0, 0.2, 0, g); mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.5, 16), std(0x111111), 0, 0.2, 0.55, g).rotation.x = Math.PI / 2;
    mesh(new THREE.CircleGeometry(0.24, 16), std(0x3a5a8a, { metalness: 0.6, roughness: 0.1 }), 0, 0.2, 0.81, g, false); mesh(box(0.35, 0.22, 0.3), std(0xdddddd, { emissive: 0xffffff, emissiveIntensity: 0.6 }), 0.4, 0.75, 0, g); }
  else if (kind === "rod") { const r = new THREE.Group(); r.rotation.x = 0.9; g.add(r); mesh(new THREE.CylinderGeometry(0.05, 0.09, 6.5, 8), std(0x3a2a1a), 0, 3.2, 0, r); mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.3, 12), std(0x888888, { metalness: 0.6 }), 0.18, 0.6, 0, r).rotation.z = Math.PI / 2;
    const tip = new THREE.Vector3(0, 6.45, 0); r.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([tip, new THREE.Vector3(0, 6.45, 0).add(new THREE.Vector3(0, -4.2, -2.6))]), new THREE.LineBasicMaterial({ color: 0xffffff })));
    mesh(new THREE.SphereGeometry(0.16, 10, 8), std(0xe01818), 0, 2.25, -2.6, r, false); }
  else if (kind === "sponge") { mesh(rbox(0.9, 0.5, 0.6, 0.12), std(0xf2d22a, { roughness: 0.95 }), 0, 0.1, 0, g); for (let k = 0; k < 6; k++) mesh(new THREE.SphereGeometry(0.14 + 0.06 * (k % 3), 10, 8), std(0xffffff, { roughness: 0.3, transparent: true, opacity: 0.85 }), -0.4 + k * 0.17, 0.42 + (k % 2) * 0.12, 0.1, g, false); }
  else if (kind === "bowl") { mesh(new THREE.SphereGeometry(0.62, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), std(0xe8eef4, { side: THREE.DoubleSide }), 0, 0.5, 0, g); mesh(new THREE.CircleGeometry(0.56, 18), std(0xf4e2b8), 0, 0.42, 0, g, false).rotation.x = -Math.PI / 2;
    const w = mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6), std(0xaaaaaa, { metalness: 0.7 }), 0.2, 0.8, 0, g, false); w.rotation.z = -0.4; }
  else if (kind === "gavel") { mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.3, 8), std(0x7a4a24), 0, 0.2, 0, g); const h = mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.8, 14), std(0x6a3a1a), 0, 0.85, 0, g); h.rotation.z = Math.PI / 2; }
  else if (kind === "spoon") { const m = std(0xd8dce2, { metalness: 0.9, roughness: 0.2 }); mesh(box(0.12, 1.1, 0.06), m, 0, 0.2, 0, g); const b = mesh(new THREE.SphereGeometry(0.24, 12, 8), m, 0, 0.85, 0, g); b.scale.set(1, 1.4, 0.4); }
  else if (kind === "sock") { const m = std(0xe84a7a); mesh(rbox(0.5, 1.1, 0.4, 0.15), m, 0, 0.3, 0, g); mesh(rbox(0.5, 0.4, 0.75, 0.15), m, 0, -0.15, 0.2, g); mesh(box(0.52, 0.18, 0.42), std(0xffffff), 0, 0.78, 0, g); }
  else if (kind === "cookiejar") { mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 16), std(0xeaf6ff, { transparent: true, opacity: 0.4, roughness: 0.05 }), 0, 0.35, 0, g); mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.2, 16), std(0xc0392b), 0, 0.98, 0, g);
    for (let k = 0; k < 4; k++) mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.1, 12), std(0xc8883a), 0, 0.0 + k * 0.18, 0, g, false); }
  else if (kind === "bag") { const m = std(0x8a6a4a, { roughness: 1 }); mesh(new THREE.SphereGeometry(0.75, 14, 10), m, 0, -0.2, 0, g).scale.y = 1.15; mesh(new THREE.CylinderGeometry(0.2, 0.35, 0.5, 10), m, 0, 0.75, 0, g); mesh(new THREE.TorusGeometry(0.22, 0.06, 6, 12), std(0xd8c8a0), 0, 0.6, 0, g, false).rotation.x = Math.PI / 2; }
  else if (kind === "box") { const m = std(0xc89a5a, { roughness: 0.95 }); mesh(box(1.8, 1.4, 1.4), m, 0, 0.2, 0.4, g); mesh(box(1.82, 0.12, 0.3), std(0xd8c088), 0, 0.92, 0.4, g, false); }
  else if (kind === "pan") { mesh(new THREE.CylinderGeometry(0.75, 0.65, 0.18, 20), std(0x2a2a2e, { metalness: 0.5, roughness: 0.4 }), 0, 1.1, 0.5, g); mesh(box(0.15, 1.2, 0.12), std(0x1a1a1a), 0, 0.3, 0, g);
    mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 16), std(0xfff4d0), -0.15, 1.22, 0.5, g, false); mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 12), std(0xf2b81a), -0.15, 1.24, 0.5, g, false); }
  else if (kind === "teddy") { const m = std(0xb07a4a, { roughness: 0.95 }); mesh(new THREE.SphereGeometry(0.5, 12, 10), m, 0, 0.1, 0, g); mesh(new THREE.SphereGeometry(0.38, 12, 10), m, 0, 0.8, 0, g);
    for (const sx of [-0.28, 0.28]) mesh(new THREE.SphereGeometry(0.14, 8, 6), m, sx, 1.12, 0, g); mesh(new THREE.SphereGeometry(0.12, 8, 6), std(0xf2d8b0), 0, 0.74, 0.34, g); }
  else if (kind === "coin") { mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.1, 20), std(0xe0b030, { metalness: 0.8, roughness: 0.25 }), 0, 0.2, 0, g).rotation.x = Math.PI / 2; }
  g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return g;
}
const HAND_PROPS = ["phone", "letter", "money", "moneybag", "key", "gift", "magnifier", "cup", "book", "trophy", "ticket", "pizza", "hammer", "umbrella", "icecream", "flower", "coin", "jar", "cards", "camera", "rod", "sponge", "bowl", "gavel", "spoon", "sock", "cookiejar", "bag", "box", "pan", "teddy", "watch", "trumpet", "drum", "milk", "shovel", "flashlight", "wristlight", "sandwich", "wrench", "photo"];
function holdProp(c, kind) {
  for (const [k, g] of Object.entries(c.props)) g.visible = k === kind;
  if (kind && !c.props[kind] && HAND_PROPS.includes(kind)) { c.props[kind] = handProp(kind); c.hand.add(c.props[kind]); c.props[kind].rotation.x = -Math.PI / 2 * 0; }
}

// scene props (moved to the stage each shot)
const PROPS = {};
{
  const p = new THREE.Group(); scene.add(p); PROPS.police = p;
  const pc = car(0, 0, 0, 0x1c2a55, true, p); pc.position.set(0, 0, 0); p.userData.car = pc;
  const coneM = std(0xff7a1a, { roughness: 0.5 }), stripe = std(0xf6f6f6);
  const cones = [[-6, -2.5], [6, -2.5], [7, 2]];
  const cg = new THREE.Group(); p.add(cg); p.userData.cones = cg;
  for (const [x, z] of cones) { mesh(new THREE.ConeGeometry(0.75, 2.2, 16), coneM, x, 1.1, z, cg); mesh(new THREE.CylinderGeometry(0.5, 0.58, 0.4, 16), stripe, x, 1.3, z, cg); mesh(box(1.8, 0.2, 1.8), coneM, x, 0.1, z, cg); }
  const T = canvasTex(512, 64, (x) => { x.fillStyle = "#ffd21a"; x.fillRect(0, 0, 512, 64); x.fillStyle = "#111"; x.font = "900 34px Arial Black"; x.fillText("POLICE LINE  DO NOT CROSS", 14, 45); }, [3, 1]);
  const tm = new THREE.MeshStandardMaterial({ map: T, side: THREE.DoubleSide, roughness: 0.6 });
  for (let k = 0; k < cones.length - 1; k++) { const [x0, z0] = cones[k], [x1, z1] = cones[k + 1], L = Math.hypot(x1 - x0, z1 - z0);
    mesh(new THREE.PlaneGeometry(L, 0.4), tm, (x0 + x1) / 2, 2.0, (z0 + z1) / 2, cg, false).rotation.y = -Math.atan2(z1 - z0, x1 - x0); }
  p.visible = false;
}
{ const p = new THREE.Group(); scene.add(p); PROPS.car = p; car(0, 0, 0, 0xc0392b, false, p); p.visible = false; }
{ const p = new THREE.Group(); scene.add(p); PROPS.cashpile = p; const m = std(0x5aa05a), b = std(0xf4f4f4);
  for (let i = 0; i < 30; i++) { const s = new THREE.Group(); s.position.set((rnd() - 0.5) * 3.4, 0, (rnd() - 0.5) * 2.4); s.rotation.y = rnd() * 3; p.add(s); const n = 2 + Math.floor(rnd() * 5);
    for (let k = 0; k < n; k++) mesh(box(1.3, 0.2, 0.6), m, 0, 0.1 + k * 0.21 + (i % 3) * 0.6, 0, s); mesh(box(0.2, 0.2 * n, 0.62), b, 0, 0.1 * n + (i % 3) * 0.6, 0, s); }
  p.visible = false; }
{ const p = new THREE.Group(); scene.add(p); PROPS.gifts = p;
  for (let i = 0; i < 7; i++) { const s = 1 + rnd() * 1.2, g = new THREE.Group(); g.position.set((rnd() - 0.5) * 4, s / 2 + (i > 4 ? 1.4 : 0), (rnd() - 0.5) * 2.4); g.rotation.y = rnd(); p.add(g);
    const c = pick([0xd83a5a, 0x3a8ad8, 0x3ab85a, 0xe0a030, 0x9a4ab8]); mesh(rbox(s, s, s, 0.06), std(c), 0, 0, 0, g); mesh(box(s * 0.18, s * 1.02, s * 1.02), std(0xf2d24a), 0, 0, 0, g); mesh(box(s * 1.02, s * 1.02, s * 0.18), std(0xf2d24a), 0, 0, 0, g); }
  p.visible = false; }
{ const p = new THREE.Group(); scene.add(p); PROPS.sign = p;
  mesh(box(0.35, 6, 0.35), std(0x6a4024), -2.2, 3, 0, p); mesh(box(0.35, 6, 0.35), std(0x6a4024), 2.2, 3, 0, p);
  p.userData.mat = std(0xffffff); mesh(box(6, 3, 0.3), p.userData.mat, 0, 5, 0.1, p); p.visible = false; }
const FALL = { moneyrain: null, confetti: null };
for (const kind of Object.keys(FALL)) {
  const g = new THREE.Group(); scene.add(g); g.visible = false; PROPS[kind] = g; const pieces = [];
  for (let i = 0; i < 160; i++) {
    const m = kind === "moneyrain" ? std(0x6ab86a, { side: THREE.DoubleSide }) : std(pick([0xe74c3c, 0x3498db, 0xf1c40f, 0x2ecc71, 0x9b59b6]), { side: THREE.DoubleSide, emissive: 0x222222 });
    const q = mesh(new THREE.PlaneGeometry(kind === "moneyrain" ? 1.2 : 0.4, kind === "moneyrain" ? 0.55 : 0.4), m, 0, 0, 0, g, false);
    pieces.push({ q, x: (rnd() - 0.5) * 24, z: -8 + rnd() * 10, y0: rnd() * 22, sp: 2.5 + rnd() * 2, rx: rnd() * 6, ry: rnd() * 6, ph: rnd() * 6 });
  }
  g.userData.pieces = pieces;
}
// more scene props: [x, z, turn] on the stage by default; a shot's place: {prop: [x, z, turn]} moves one
const PROP_AT = { truck: [0, -16, 0], bus: [-10, -6, Math.PI / 2], bench: [-5.5, -2.8, 0], bike: [5, -1.2, 1.3], balloons: [-5, -1.6, 0], table: [0, -4, 0],
  machine: [0, -6, 0], door: [5.2, -2.4, -0.2], globe: [4.6, -1, 0], statue: [-6, -4, 0.3], cake: [4, -0.6, 0], screen: [0, -7, 0],
  clock: [5, -4, -0.25], streetclock: [4.2, -2.5, -0.2], dog: [3, 1.5, -0.6], jail: [0, 2.6, 0], flood: [0, 0, 0], fireworks: [0, -9, 0], brokenwindow: [4.5, -3.2, 0],
  cardtable: [0, -0.6, 0], bucket: [2.6, 1.6, 0], notebook: [0, -3.2, 0],
  trashcan: [0, 0, 0], trap: [3.2, 1.2, -0.3], seccam: [4.5, -3, -0.4], loot: [0, -1.5, 0], junkstatue: [0, -3, 0], splat: [1.6, 1.4, 0], chess: [0, -0.6, 0],
  pizzaoven: [6, -3, -0.4], stink: [2.6, 1.2, 0], toys: [2.8, 1.4, 0], paper: [0, -3.2, 0], longtable: [0, -2, 0],
  parts: [0, -1.2, 0], msg: [0, 2, 0], cat: [70, -90, -0.5], mower: [0, -140, 0], ferris: [9, -9, 0] };
const V3 = () => new THREE.Vector3();
const newProp = (k) => { const p = new THREE.Group(); p.visible = false; scene.add(p); PROPS[k] = p; return p; };
{ const p = newProp("truck"), red = std(0xd8452c, { roughness: 0.35, metalness: 0.1 });
  mesh(rbox(5.4, 4.4, 4.4, 0.4), red, 0, 3.1, 6.6, p); mesh(box(5.0, 1.6, 0.2), carGlass, 0, 4.1, 8.85, p, false);
  mesh(rbox(5.8, 7, 13, 0.2), std(0xf2f2f2, { roughness: 0.5 }), 0, 4.6, -2.4, p); mesh(box(5.9, 1.2, 13.1), red, 0, 2.2, -2.4, p, false);
  for (const z of [6.4, 0.6, -6.4]) for (const sx of [-1, 1]) mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.8, 18), tyre, sx * 2.8, 1.2, z, p).rotation.z = Math.PI / 2;
  for (const sx of [-1.8, 1.8]) mesh(box(1.2, 0.6, 0.2), HEADM, sx, 2.2, 8.85, p, false); }
{ const p = newProp("bus"), yel = std(0xf2b81a, { roughness: 0.4 });
  mesh(rbox(5.2, 5.6, 21, 0.4), yel, 0, 3.8, 0, p); mesh(box(5.3, 1.8, 17), carGlass, 0, 5.2, -1, p, false); mesh(box(5.3, 0.3, 21), std(0x222222), 0, 2.6, 0, p, false);
  for (const z of [6.5, -6.5]) for (const sx of [-1, 1]) mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.8, 18), tyre, sx * 2.6, 1.2, z, p).rotation.z = Math.PI / 2;
  const L2 = label("SCHOOL BUS", 512, 96, "#f2b81a", "#111111", "900 70px Arial Black");
  for (const sx of [-1, 1]) mesh(new THREE.PlaneGeometry(9, 1.6), std(0xffffff, { map: L2 }), sx * 2.66, 1.7 + 1.4, 0, p, false).rotation.y = sx * Math.PI / 2; }
{ const p = newProp("bench"); benchAt(p, 0, 0, 0); }
{ const p = newProp("bike"), fr = std(0xc0262a, { metalness: 0.3, roughness: 0.4 });
  for (const z of [-1.7, 1.7]) mesh(new THREE.TorusGeometry(1.1, 0.12, 8, 24), std(0x1a1a1a), 0, 1.2, z, p).rotation.y = Math.PI / 2;
  const a = mesh(box(0.2, 0.2, 3.4), fr, 0, 2.2, 0, p); a.rotation.x = 0.1; mesh(box(0.2, 1.6, 0.2), fr, 0, 1.6, -0.6, p); mesh(box(0.2, 1.6, 0.2), fr, 0, 2.0, 1.5, p);
  mesh(box(0.5, 0.2, 0.9), std(0x222222), 0, 2.5, -0.6, p); mesh(box(1.6, 0.15, 0.15), std(0x222222), 0, 2.9, 1.5, p); }
{ const p = newProp("balloons"); p.userData.b = [];
  for (let k = 0; k < 7; k++) { const x = (rnd() - 0.5) * 3, z = (rnd() - 0.5) * 2, y = 7 + rnd() * 3;
    const b = mesh(new THREE.SphereGeometry(0.85, 16, 12), std(BRIGHT[k % 6], { roughness: 0.25 }), x, y, z, p); b.scale.y = 1.2; p.userData.b.push([b, y, rnd() * 6]);
    p.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, y - 1, z), new THREE.Vector3(0, 2.4, 0)]), new THREE.LineBasicMaterial({ color: 0xeeeeee }))); }
  mesh(box(0.6, 0.6, 0.6), std(0x555555), 0, 2.2, 0, p); }
{ const p = newProp("table"), cloth = std(0xf4f4f0, { roughness: 0.8 });
  mesh(rbox(12, 0.4, 4.4, 0.1), cloth, 0, 3, 0, p); mesh(box(12.2, 1.3, 4.6), cloth, 0, 2.3, 0, p);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) mesh(box(0.35, 1.8, 0.35), std(0x6a4a30), sx * 5.6, 0.9, sz * 2, p);
  for (let k = 0; k < 6; k++) { const x = -4.5 + k * 1.8, z = k % 2 ? 1.2 : -1.2; mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.08, 16), std(0xffffff), x, 3.25, z, p, false); mesh(new THREE.SphereGeometry(0.4, 10, 8), std(pick([0xc8682a, 0xe8c040, 0x5aa04a])), x, 3.5, z, p); }
  mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.5, 20), std(0xb8682a), 0, 3.45, 0, p); }
{ const p = newProp("machine"), body = std(0x3a4048, { metalness: 0.5, roughness: 0.4 });
  mesh(rbox(9, 7, 3.4, 0.2), body, 0, 3.5, 0, p);
  p.userData.scr = mesh(new THREE.PlaneGeometry(6, 2.4), std(0x1a6a3a, { emissive: 0x2aff8a, emissiveIntensity: 0.8 }), 0, 5.2, 1.72, p, false);
  p.userData.lights = []; for (let k = 0; k < 6; k++) { const m = std(BRIGHT[k], { emissive: BRIGHT[k], emissiveIntensity: 2 }); p.userData.lights.push(m); mesh(new THREE.SphereGeometry(0.22, 10, 8), m, -3.2 + k * 1.28, 3.2, 1.75, p, false); }
  for (const x of [-2.5, 0, 2.5]) mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.25, 16), std(0xd0d4d8, { metalness: 0.7 }), x, 1.9, 1.75, p).rotation.x = Math.PI / 2;
  for (const x of [-3, 3]) mesh(new THREE.CylinderGeometry(0.4, 0.4, 4, 10), std(0x8a5a3a, { metalness: 0.6 }), x, 9, 0, p);
  mesh(new THREE.CylinderGeometry(0.6, 0.7, 3, 14), body, 0, 1.5, 4, p);
  p.userData.btn = mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 20), std(0xe01818, { emissive: 0xff1010, emissiveIntensity: 0.8 }), 0, 3.2, 4, p); }
{ const p = newProp("door");
  mesh(box(4.8, 8.2, 0.7), trim, 0, 4.1, 0, p); mesh(box(3.8, 7.4, 0.8), std(0xc0262a, { roughness: 0.5 }), 0, 3.8, 0, p);
  mesh(new THREE.SphereGeometry(0.25, 12, 8), std(0xe0b030, { metalness: 0.8, roughness: 0.25 }), 1.3, 3.8, 0.5, p); mesh(box(5.4, 0.4, 2), std(0xb3b0a8), 0, 0.2, 0.4, p); }
{ const p = newProp("globe");
  mesh(new THREE.CylinderGeometry(2.4, 2.8, 1.4, 28), std(0x6a4024, { roughness: 0.5 }), 0, 0.7, 0, p);
  mesh(new THREE.CylinderGeometry(1.9, 1.9, 0.3, 24), std(0xf4f4f4), 0, 1.5, 0, p, false);
  for (const [x, z, c] of [[-0.7, -0.4, 0xe9c8c0], [0.6, 0.2, 0xcfd9e6], [0, -0.9, 0xf2c46b]]) { mesh(box(0.7, 0.7, 0.7), std(c), x, 2.0, z, p); const r = mesh(new THREE.ConeGeometry(0.6, 0.5, 4), std(0x6b3a30), x, 2.6, z, p); r.rotation.y = Math.PI / 4; }
  mesh(new THREE.ConeGeometry(0.45, 1.4, 8), std(0x2d5e40), 0.9, 2.3, -0.7, p);
  p.userData.flakes = []; for (let k = 0; k < 40; k++) { const f = mesh(new THREE.SphereGeometry(0.06, 6, 4), std(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.4 }), 0, 0, 0, p, false); p.userData.flakes.push([f, rnd() * 6, rnd() * 1.6, rnd()]); }
  mesh(new THREE.SphereGeometry(2.3, 32, 20), new THREE.MeshStandardMaterial({ color: 0xdff0ff, transparent: true, opacity: 0.18, roughness: 0.02, metalness: 0.1, envMapIntensity: 2, depthWrite: false }), 0, 3.4, 0, p, false); }
{ const p = newProp("statue"), gold = 0xc9a23a;
  mesh(box(3.4, 2.4, 3.4), std(0xa8a49c, { roughness: 0.9 }), 0, 1.2, 0, p);
  const c = character({ ...LOOKS.detective, shirt: gold, pants: gold, skin: gold, hair: gold, face: "smile" });
  scene.remove(c.root); p.add(c.root); c.root.visible = true; c.root.position.y = 2.4; c.root.scale.setScalar(1.5);
  c.armR.rotation.x = -2.7; c.root.traverse((m) => { if (m.isMesh && m.material.color) { m.material = std(gold, { metalness: 0.6, roughness: 0.35 }); } }); }
{ const p = newProp("cake");
  mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.2, 20), std(0xf4f4f4), 0, 3.2, 0, p); mesh(new THREE.CylinderGeometry(0.25, 0.4, 3.1, 10), std(0xf4f4f4), 0, 1.55, 0, p);
  [[1.0, 0.8, 0xf4f0e6], [0.75, 0.7, 0xf4a8c8], [0.5, 0.6, 0xf4f0e6]].reduce((y, [r, h, c]) => { mesh(new THREE.CylinderGeometry(r, r, h, 20), std(c), 0, y + h / 2, 0, p); return y + h; }, 3.3);
  for (const a of [0, 2, 4]) { mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 6), std(0x3a8ad8), Math.cos(a) * 0.3, 5.6, Math.sin(a) * 0.3, p, false); mesh(new THREE.SphereGeometry(0.08, 6, 4), std(0xffd060, { emissive: 0xffa020, emissiveIntensity: 3 }), Math.cos(a) * 0.3, 5.9, Math.sin(a) * 0.3, p, false); } }
{ const p = newProp("screen");
  mesh(box(13, 7.8, 0.5), std(0x15181d, { roughness: 0.3 }), 0, 6.8, 0, p); for (const sx of [-4, 4]) mesh(box(0.4, 3, 0.4), std(0x15181d), sx, 1.5, 0, p);
  p.userData.mat = std(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.55 }); mesh(new THREE.PlaneGeometry(12.2, 7), p.userData.mat, 0, 6.8, 0.26, p, false); }
const SCREEN_FACE = canvasTex(512, 296, (x, w, h) => {
  x.fillStyle = "#f6c8d8"; x.fillRect(0, 0, w, h); x.fillStyle = "#6b3a1e"; x.fillRect(150, 10, 212, 80); x.fillRect(132, 40, 40, 200); x.fillRect(340, 40, 40, 200);
  x.fillStyle = "#e6b487"; x.fillRect(168, 60, 176, 200); x.fillStyle = "#111"; x.beginPath(); x.ellipse(218, 140, 14, 22, 0, 0, 7); x.ellipse(294, 140, 14, 22, 0, 0, 7); x.fill();
  x.lineWidth = 8; x.beginPath(); x.arc(256, 190, 40, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke(); });

// clock faces: analog hands plus the digital time under them, from the shot's clock ("11:59")
const CLOCKS = {};
function clockTex(hm) {
  if (CLOCKS[hm]) return CLOCKS[hm];
  const m = /^(\d{1,2}):(\d{2})$/.exec(hm) || [0, "10", "10"], H = +m[1] % 12, M = +m[2];
  return (CLOCKS[hm] = canvasTex(256, 256, (x) => {
    x.fillStyle = "#fbf6e8"; x.beginPath(); x.arc(128, 128, 124, 0, 7); x.fill(); x.lineWidth = 10; x.strokeStyle = "#2a1a10"; x.stroke();
    x.fillStyle = "#2a1a10"; x.font = "900 30px Georgia"; x.textAlign = "center"; x.textBaseline = "middle";
    for (let k = 1; k <= 12; k++) { const a = k / 12 * Math.PI * 2; x.fillText(String(k), 128 + Math.sin(a) * 96, 128 - Math.cos(a) * 96); }
    const hand = (a, len, w, c) => { x.strokeStyle = c; x.lineWidth = w; x.lineCap = "round"; x.beginPath(); x.moveTo(128, 128); x.lineTo(128 + Math.sin(a) * len, 128 - Math.cos(a) * len); x.stroke(); };
    hand((H + M / 60) / 12 * Math.PI * 2, 56, 12, "#2a1a10"); hand(M / 60 * Math.PI * 2, 84, 7, "#2a1a10"); x.fillStyle = "#c0262a"; x.beginPath(); x.arc(128, 128, 9, 0, 7); x.fill(); }));
}
const clockFace = (p, r, y, z) => { p.userData.face = std(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.25 }); mesh(new THREE.CircleGeometry(r, 40), p.userData.face, 0, y, z, p, false);
  p.userData.dig = std(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.5 }); };
{ const p = newProp("clock"), wd = std(0x6a3a1e, { roughness: 0.5 });    // grandfather clock
  mesh(rbox(3.4, 11, 1.8, 0.15), wd, 0, 5.5, 0, p); mesh(rbox(3.9, 0.6, 2.2, 0.1), wd, 0, 11.1, 0, p);
  mesh(new THREE.TorusGeometry(1.45, 0.14, 8, 40), std(0xd8b040, { metalness: 0.7, roughness: 0.3 }), 0, 8.8, 0.92, p, false); clockFace(p, 1.4, 8.8, 0.93);
  mesh(box(2.2, 4.2, 0.1), std(0x2a1a10), 0, 4.2, 0.92, p, false); p.userData.pend = mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.1, 18), std(0xd8b040, { metalness: 0.8, roughness: 0.25 }), 0, 3.0, 1.0, p, false); p.userData.pend.rotation.x = Math.PI / 2;
  mesh(new THREE.PlaneGeometry(2.6, 0.9), p.userData.dig, 0, 6.8, 0.93, p, false); }
{ const p = newProp("streetclock"), ir = std(0x1e3a2a, { metalness: 0.5, roughness: 0.4 });   // clock on a post, two faces
  mesh(new THREE.CylinderGeometry(0.3, 0.45, 7.5, 12), ir, 0, 3.75, 0, p); mesh(new THREE.CylinderGeometry(2.2, 2.2, 1, 30), ir, 0, 9.0, 0, p).rotation.x = Math.PI / 2;
  clockFace(p, 1.95, 9.0, 0.52); const back = mesh(new THREE.CircleGeometry(1.95, 40), p.userData.face, 0, 9.0, -0.52, p, false); back.rotation.y = Math.PI;
  mesh(new THREE.PlaneGeometry(2.8, 0.9), p.userData.dig, 0, 6.2, 0.35, p, false); mesh(box(3, 1.1, 0.25), ir, 0, 6.2, 0.2, p); }
{ const p = newProp("dog"), fur = std(0xd8a04a, { roughness: 0.8 }), dk = std(0x8a5a2a, { roughness: 0.8 });
  const d = new THREE.Group(); d.scale.setScalar(0.9); p.add(d); p.userData.legs = [];
  mesh(rbox(1.3, 1.1, 2.5, 0.3), fur, 0, 1.75, 0, d); mesh(rbox(1.15, 1.05, 1.15, 0.3), fur, 0, 2.55, 1.45, d); mesh(rbox(0.6, 0.45, 0.6, 0.15), std(0xf2d8b0), 0, 2.3, 2.1, d);
  mesh(new THREE.SphereGeometry(0.14, 10, 8), std(0x111111), 0, 2.5, 2.42, d, false);
  for (const sx of [-0.3, 0.3]) { mesh(new THREE.SphereGeometry(0.11, 10, 8), std(0x111111), sx, 2.8, 2.03, d, false); mesh(rbox(0.3, 0.65, 0.4, 0.1), dk, sx * 1.9, 2.75, 1.3, d).rotation.z = sx * 0.6; }
  mesh(rbox(1.2, 0.18, 0.4, 0.06), std(0xd0201a), 0, 2.05, 1.1, d, false);
  p.userData.tail = new THREE.Group(); p.userData.tail.position.set(0, 2.1, -1.2); d.add(p.userData.tail); mesh(rbox(0.22, 0.9, 0.22, 0.08), fur, 0, 0.4, -0.1, p.userData.tail).rotation.x = -0.6;
  for (const [sx, sz] of [[-0.4, 0.85], [0.4, 0.85], [-0.4, -0.85], [0.4, -0.85]]) { const l = new THREE.Group(); l.position.set(sx, 1.3, sz); d.add(l); mesh(rbox(0.36, 1.3, 0.36, 0.1), fur, 0, -0.62, 0, l); p.userData.legs.push(l); }
  p.userData.leash = new THREE.Line(new THREE.BufferGeometry().setFromPoints([V3(), V3()]), new THREE.LineBasicMaterial({ color: 0xd0201a })); scene.add(p.userData.leash); p.userData.leash.visible = false; }
{ const p = newProp("jail"), bar = std(0x5a5e66, { metalness: 0.7, roughness: 0.35 });   // cell bars between the people and the camera, a bunk behind
  mesh(box(15, 0.5, 0.5), bar, 0, 10.5, 0, p); mesh(box(15, 0.4, 0.4), bar, 0, 7.6, 0, p); mesh(box(15, 0.5, 0.5), bar, 0, 0.25, 0, p);
  for (let k = -9; k <= 9; k++) mesh(new THREE.CylinderGeometry(0.17, 0.17, 10.5, 8), bar, k * 0.8, 5.25, 0, p);
  mesh(box(1.2, 1.4, 0.6), bar, 1.6, 4.6, 0.1, p); mesh(new THREE.SphereGeometry(0.3, 10, 8), std(0xd8b040, { metalness: 0.7 }), 1.6, 4.6, 0.45, p, false);
  mesh(box(7, 0.6, 3), std(0x7a7e86), -3, 2.2, -7, p); mesh(box(6.4, 0.4, 2.6), std(0xe8e4d8), -3, 2.7, -7, p); for (const sx of [-1, 1]) mesh(box(0.3, 2.2, 3), std(0x5a5e66), -3 + sx * 3.4, 1.1, -7, p); }
{ const p = newProp("flood");   // the street under water
  p.userData.w = mesh(new THREE.PlaneGeometry(220, 220, 40, 40), std(0x4a82b4, { transparent: true, opacity: 0.82, roughness: 0.08, metalness: 0.2 }), 0, 0.9, 0, p, false); p.userData.w.rotation.x = -Math.PI / 2; p.userData.w.receiveShadow = true;
  p.userData.rip = []; for (let k = 0; k < 24; k++) { const r = mesh(new THREE.RingGeometry(0.5, 0.62, 20), new THREE.MeshBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.6 }), 0, 0.95, 0, p, false); r.rotation.x = -Math.PI / 2; p.userData.rip.push([r, (rnd() - 0.5) * 30, -10 + rnd() * 18, rnd() * 2]); } }
{ const p = newProp("fireworks"); p.userData.bursts = [];
  for (let b = 0; b < 5; b++) { const g = new THREE.Group(); p.add(g); const col = BRIGHT[b % 6], sparks = [];
    for (let k = 0; k < 46; k++) { const d = new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(); sparks.push([mesh(new THREE.SphereGeometry(1.0, 6, 4), new THREE.MeshBasicMaterial({ color: col, transparent: true }), 0, 0, 0, g, false), d]); }
    p.userData.bursts.push([g, sparks, (b - 2) * 5 + (rnd() - 0.5) * 3, 11 + rnd() * 6, b * 0.55]); } }
{ const p = newProp("brokenwindow");   // a piece of house front: window with cracked glass, a baseball and shards
  mesh(box(7, 7.5, 0.5), std(0xe9c8c0), 0, 3.75, -0.3, p); mesh(box(4.6, 4.2, 0.6), trim, 0, 4.4, -0.2, p);
  const crack = canvasTex(256, 256, (x) => { x.fillStyle = "#a8d4f0"; x.fillRect(0, 0, 256, 256); x.fillStyle = "#1a2a3a"; x.beginPath(); x.ellipse(150, 110, 26, 22, 0.3, 0, 7); x.fill();
    x.strokeStyle = "#ffffff"; x.lineWidth = 4; for (let k = 0; k < 11; k++) { const a = k / 11 * Math.PI * 2 + 0.2; let px = 150, py = 110; x.beginPath(); x.moveTo(px, py); for (let j = 0; j < 4; j++) { px += Math.cos(a + (j % 2 ? 0.3 : -0.25)) * 40; py += Math.sin(a + (j % 2 ? 0.3 : -0.25)) * 40; x.lineTo(px, py); } x.stroke(); }
    x.lineWidth = 3; for (const r of [45, 80]) { x.beginPath(); x.ellipse(150, 110, r, r * 0.9, 0, 0, 7); x.stroke(); } x.fillStyle = "#dfe8ee"; x.fillRect(124, 0, 8, 256); x.fillRect(0, 124, 256, 8); });
  mesh(new THREE.PlaneGeometry(4, 3.6), std(0xffffff, { map: crack, roughness: 0.1 }), 0, 4.4, 0.12, p, false);
  mesh(new THREE.SphereGeometry(0.45, 14, 10), std(0xf6f6f2), 1.6, 0.45, 2.2, p); for (let k = 0; k < 9; k++) { const sh = mesh(new THREE.ConeGeometry(0.25, 0.08, 3), std(0xbfe4ff, { transparent: true, opacity: 0.8 }), (rnd() - 0.5) * 3.4, 0.06, 0.8 + rnd() * 1.6, p, false); sh.rotation.y = rnd() * 6; } }
{ const p = newProp("cardtable"), wd = std(0x2e7a42, { roughness: 0.9 });
  mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.3, 28), wd, 0, 3.0, 0, p); mesh(new THREE.CylinderGeometry(2.75, 2.75, 0.25, 28), std(0x6a3a1e), 0, 2.8, 0, p); mesh(new THREE.CylinderGeometry(0.35, 0.6, 2.8, 12), std(0x6a3a1e), 0, 1.4, 0, p);
  for (let k = 0; k < 9; k++) { const c = mesh(box(0.55, 0.03, 0.8), std(k % 3 ? 0xfbfbf6 : 0xb82020), -1.6 + rnd() * 3.2, 3.17, -1.2 + rnd() * 2.4, p, false); c.rotation.y = rnd() * 3; }
  mesh(box(0.6, 0.5, 0.85), std(0x1a3a8a), 1.4, 3.4, 0.6, p); for (let k = 0; k < 4; k++) mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 14), std(BRIGHT[k]), -1.2 + k * 0.3, 3.22 + 0.13 * k, 1.2, p, false); }
{ const p = newProp("bucket");
  mesh(new THREE.CylinderGeometry(0.9, 0.7, 1.4, 18, 1, true), std(0x2e86de, { side: THREE.DoubleSide }), 0, 0.7, 0, p); mesh(new THREE.CircleGeometry(0.85, 18), std(0xffffff), 0, 1.25, 0, p, false).rotation.x = -Math.PI / 2;
  for (let k = 0; k < 10; k++) mesh(new THREE.SphereGeometry(0.2 + rnd() * 0.15, 10, 8), std(0xffffff, { transparent: true, opacity: 0.9 }), (rnd() - 0.5) * 1.2, 1.35 + rnd() * 0.3, (rnd() - 0.5) * 1.2, p, false);
  mesh(new THREE.TorusGeometry(0.85, 0.05, 6, 20, Math.PI), std(0x888888), 0, 1.4, 0, p, false); }
{ const p = newProp("notebook");   // a big open notebook tilted to the camera, the shot's note in handwriting on it
  const b = new THREE.Group(); b.position.set(0, 4.5, 0); b.rotation.x = 1.0; p.add(b); p.userData.b = b;
  mesh(rbox(6.6, 0.2, 4.4, 0.05), std(0x2e6ab8), 0, -0.12, 0, b); p.userData.mat = std(0xffffff); mesh(new THREE.PlaneGeometry(6.3, 4.1), p.userData.mat, 0, 0.02, 0, b, false).rotation.x = -Math.PI / 2;
  mesh(box(0.08, 0.06, 4.1), std(0x999999), 0, 0.05, 0, b, false); mesh(box(0.5, 4.4, 0.5), std(0x6a4a30), 0, 2.2, -0.6, p); }
const NOTES = {};
function noteTex(text) {
  if (NOTES[text]) return NOTES[text];
  return (NOTES[text] = canvasTex(768, 500, (x) => { x.fillStyle = "#fffdf4"; x.fillRect(0, 0, 768, 500); x.strokeStyle = "#a8c8e8"; x.lineWidth = 3;
    for (let y = 70; y < 500; y += 52) { x.beginPath(); x.moveTo(0, y); x.lineTo(768, y); x.stroke(); } x.fillStyle = "#c8c0b0"; x.fillRect(381, 0, 6, 500);
    x.fillStyle = "#1a2a7a"; x.font = "bold 52px 'Comic Sans MS', 'Segoe Print', cursive"; x.textAlign = "center";
    const lines = []; let line = ""; for (const w of String(text).split(" ")) { if (x.measureText(line + w).width > 300 && line) { lines.push(line.trim()); line = ""; } line += w + " "; } lines.push(line.trim());
    lines.forEach((l, i) => x.fillText(l, 384, 116 + i * 52 + Math.max(0, 4 - lines.length) * 26)); }));
}
function screenFaceTex(kind) {
  const F = { girl: ["#f6c8d8", "#6b3a1e", "#e6b487", 0], mayor: ["#c8d8f0", "#8a8a8a", "#f2d2b0", 1], boy: ["#d8f0c8", "#2a1d14", "#e6b487", 0] }[kind] || ["#f6c8d8", "#6b3a1e", "#e6b487", 0];
  return canvasTex(512, 296, (x, w, h) => {
    x.fillStyle = F[0]; x.fillRect(0, 0, w, h); x.fillStyle = F[1]; x.fillRect(150, 10, 212, 70); if (!F[3]) { x.fillRect(132, 40, 40, 200); x.fillRect(340, 40, 40, 200); }
    if (F[3]) { x.fillStyle = "#6a1d22"; x.fillRect(120, 262, 272, 40); x.fillStyle = "#ffffff"; x.fillRect(236, 262, 40, 40); }
    x.fillStyle = F[2]; x.fillRect(168, 60, 176, 200); x.fillStyle = "#111"; x.beginPath(); x.ellipse(218, 140, 14, 22, 0, 0, 7); x.ellipse(294, 140, 14, 22, 0, 0, 7); x.fill();
    if (F[3]) { x.fillStyle = F[1]; x.fillRect(206, 186, 100, 18); }
    x.lineWidth = 8; x.strokeStyle = "#111"; x.beginPath(); x.arc(256, F[3] ? 200 : 190, 40, 0.15 * Math.PI, 0.85 * Math.PI); x.stroke();
    x.fillStyle = "#e01818"; x.beginPath(); x.arc(470, 30, 12, 0, 7); x.fill(); x.font = "900 24px Arial"; x.fillText("LIVE", 400, 39); });
}
const SCREEN_FACES = {};

{ const p = newProp("trashcan"), m = std(0x3a7a4a, { roughness: 0.6, side: THREE.DoubleSide });   // open bin someone can hide in
  mesh(new THREE.CylinderGeometry(1.7, 1.45, 3.0, 22, 1, true), m, 0, 1.5, 0, p); mesh(new THREE.CircleGeometry(1.45, 22), m, 0, 0.05, 0, p, false).rotation.x = -Math.PI / 2;
  mesh(new THREE.TorusGeometry(1.7, 0.1, 6, 24), std(0x2a5a34), 0, 3.0, 0, p).rotation.x = Math.PI / 2;
  const lid = mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.25, 22), std(0x2a5a34), 1.2, 3.6, -0.9, p); lid.rotation.z = -0.6; }
{ const p = newProp("trap");   // a box propped on a stick over a cookie
  const b = mesh(box(2.4, 1.6, 2.4), std(0xc89a5a, { roughness: 0.95 }), 0, 1.6, 0, p); b.rotation.z = 0.35; mesh(new THREE.CylinderGeometry(0.07, 0.07, 1.6, 6), std(0x8a5a32), 0.9, 0.8, 0, p);
  mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.12, 14), std(0xc8883a), -0.2, 0.08, 0, p);
  p.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0.9, 0.4, 0), new THREE.Vector3(5, 0.05, 2)]), new THREE.LineBasicMaterial({ color: 0xeeeeee }))); }
{ const p = newProp("seccam");   // security camera on a pole, red light blinking
  mesh(new THREE.CylinderGeometry(0.15, 0.2, 8, 8), std(0x555a60), 0, 4, 0, p); const c = new THREE.Group(); c.position.set(0, 8.2, 0.4); c.rotation.x = 0.35; p.add(c);
  mesh(rbox(0.9, 0.9, 2.0, 0.1), std(0xeeeeee), 0, 0, 0.6, c); mesh(new THREE.CircleGeometry(0.3, 14), std(0x111111), 0, 0, 1.61, c, false);
  p.userData.led = std(0xff2020, { emissive: 0xff0000, emissiveIntensity: 3 }); mesh(new THREE.SphereGeometry(0.1, 8, 6), p.userData.led, 0.3, 0.35, 1.5, c, false); }
{ const p = newProp("loot");   // the thief's bag opened on the bench: a spoon, a sock, a cookie
  const y = 2.05, sack = std(0x8a6a4a, { roughness: 1 }); mesh(new THREE.SphereGeometry(0.9, 14, 10), sack, -1.2, y + 0.5, -0.4, p).scale.y = 0.8;
  const sp = std(0xd8dce2, { metalness: 0.9, roughness: 0.2 }); const h = mesh(box(1.6, 0.1, 0.16), sp, 0.6, y + 0.1, 0, p); h.rotation.y = 0.3; const bw = mesh(new THREE.SphereGeometry(0.32, 12, 8), sp, 1.5, y + 0.12, -0.25, p); bw.scale.set(1.4, 0.35, 1);
  const so = std(0xe84a7a); mesh(rbox(1.4, 0.3, 0.6, 0.12), so, -0.2, y + 0.15, 0.55, p); mesh(rbox(0.6, 0.3, 0.9, 0.12), so, -0.85, y + 0.15, 0.8, p); mesh(box(0.3, 0.32, 0.62), std(0xffffff), 0.45, y + 0.16, 0.55, p, false);
  mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.16, 16), std(0xc8883a), 1.0, y + 0.1, 0.7, p); for (let k = 0; k < 4; k++) mesh(new THREE.SphereGeometry(0.08, 6, 4), std(0x3a2010), 0.8 + (k % 2) * 0.35, y + 0.2, 0.55 + Math.floor(k / 2) * 0.3, p, false);
  benchAt(p, 0, 0, 0); }
{ const p = newProp("junkstatue"), metal = std(0xb8bcc4, { metalness: 0.75, roughness: 0.3 });   // the detective, made of spoons, socks and cookie jars
  mesh(box(3.4, 2.4, 3.4), std(0xa8a49c, { roughness: 0.9 }), 0, 1.2, 0, p);
  const c = character({ ...LOOKS.detective, face: "smile" }); scene.remove(c.root); p.add(c.root); c.root.visible = true; c.root.position.y = 2.4; c.root.scale.setScalar(1.5);
  c.armR.rotation.x = -2.7; c.root.traverse((m) => { if (m.isMesh && m.material.color) m.material = metal; });
  for (let k = 0; k < 70; k++) { const kind = k % 3, x = (rnd() - 0.5) * 3.0, y = 2.8 + rnd() * 7.2, z = 0.85 + rnd() * 0.25, it = new THREE.Group(); it.position.set(x, y, z); it.rotation.z = rnd() * 6; p.add(it);
    if (kind === 0) { mesh(box(0.1, 0.8, 0.05), std(0xe8ecf2, { metalness: 0.9, roughness: 0.15 }), 0, 0, 0, it, false); mesh(new THREE.SphereGeometry(0.17, 8, 6), std(0xe8ecf2, { metalness: 0.9, roughness: 0.15 }), 0, 0.45, 0, it, false); }
    else if (kind === 1) { const m = std(pick([0xe84a7a, 0x3a8ad8, 0xf2c40f, 0x2ecc71, 0xffffff])); mesh(rbox(0.35, 0.8, 0.2, 0.08), m, 0, 0, 0, it, false); mesh(rbox(0.35, 0.3, 0.45, 0.08), m, 0, -0.35, 0.12, it, false); }
    else { mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.6, 12), std(0xeaf6ff, { transparent: true, opacity: 0.45 }), 0, 0, 0, it, false); mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 12), std(0xc0392b), 0, 0.33, 0, it, false); } } }
{ const p = newProp("splat");   // a dropped ice cream on the ground
  const c = mesh(new THREE.ConeGeometry(0.4, 1.2, 12), std(0xd8a860), 0.7, 0.4, 0.2, p); c.rotation.z = 1.9;
  const sp = mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.25, 18), std(0xf4a8c8, { roughness: 0.4 }), -0.4, 0.12, 0, p); sp.scale.z = 0.8;
  for (let k = 0; k < 6; k++) mesh(new THREE.SphereGeometry(0.18, 8, 6), std(0xf4a8c8), -0.4 + Math.cos(k) * 1.2, 0.08, Math.sin(k) * 1.0, p, false); }
{ const p = newProp("chess"), wd = std(0x6a3a1e);
  mesh(box(4.4, 0.3, 4.4), wd, 0, 3.0, 0, p); mesh(new THREE.CylinderGeometry(0.35, 0.6, 2.9, 12), wd, 0, 1.45, 0, p);
  const bt = canvasTex(256, 256, (x) => { for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? "#3a2a1e" : "#f0e0c0"; x.fillRect(i * 32, j * 32, 32, 32); } });
  mesh(new THREE.PlaneGeometry(3.6, 3.6), std(0xffffff, { map: bt }), 0, 3.16, 0, p, false).rotation.x = -Math.PI / 2;
  for (let k = 0; k < 14; k++) { const w = k % 2, x = -1.55 + (k % 7) * 0.5, z = (w ? 1 : -1) * (1.1 + (k % 3) * 0.22), m = std(w ? 0xf6f2e8 : 0x1a1a1e);
    mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.5, 10), m, x, 3.4, z, p); mesh(new THREE.SphereGeometry(0.13, 8, 6), m, x, 3.72, z, p); }
  const king = std(0xf6f2e8); mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.9, 10), king, 0.2, 3.6, 0.4, p); mesh(box(0.1, 0.35, 0.1), king, 0.2, 4.2, 0.4, p); mesh(box(0.3, 0.1, 0.1), king, 0.2, 4.2, 0.4, p); }
{ const p = newProp("pizzaoven"), brick = std(0xb0603a, { roughness: 0.95 });
  mesh(box(5, 3, 4.5), std(0x8a8480), 0, 1.5, 0, p); const d = mesh(new THREE.SphereGeometry(2.3, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), brick, 0, 3, 0, p);
  mesh(new THREE.CircleGeometry(0.9, 18, 0, Math.PI), new THREE.MeshBasicMaterial({ color: 0x1a0a04 }), 0, 3.0, 2.31, p, false);
  p.userData.fire = mesh(new THREE.SphereGeometry(0.5, 10, 8), std(0xff8a20, { emissive: 0xff6a10, emissiveIntensity: 3 }), 0, 3.25, 1.9, p, false);
  mesh(new THREE.CylinderGeometry(0.35, 0.35, 2, 10), std(0x5a5a5a), 0.8, 5.6, -0.8, p); }
{ const p = newProp("stink");   // a smelly cheese on a plate, green smell lines rising
  mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.1, 20), std(0xffffff), 0, 3.0, 0, p); mesh(new THREE.CylinderGeometry(0.15, 0.3, 3.0, 10), std(0x8a6a4a), 0, 1.5, 0, p);
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(1.4, 0); sh.lineTo(0, 0.9); sh.lineTo(0, 0);
  const ch = mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.9, bevelEnabled: false }), std(0xf2c43a, { roughness: 0.6 }), -0.6, 3.05, -0.45, p);
  for (const [hx, hy] of [[0.3, 0.3], [0.7, 0.15], [0.2, 0.6]]) mesh(new THREE.CircleGeometry(0.1, 8), std(0xc89a20), -0.6 + hx, 3.05 + hy, 0.46, p, false);
  p.userData.waves = []; const gm = new THREE.LineBasicMaterial({ color: 0x5ac83a });
  for (let k = 0; k < 3; k++) { const pts = []; for (let j = 0; j <= 16; j++) pts.push(new THREE.Vector3(Math.sin(j * 0.8) * 0.25, j * 0.16, 0)); const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), gm); l.position.set(-0.5 + k * 0.5, 3.6, 0); p.add(l); p.userData.waves.push(l); } }
{ const p = newProp("toys");
  const t = new THREE.Group(); t.position.set(-1, 0, 0); p.add(t); const m = std(0xb07a4a, { roughness: 0.95 });
  mesh(new THREE.SphereGeometry(0.9, 14, 10), m, 0, 0.9, 0, t); mesh(new THREE.SphereGeometry(0.65, 14, 10), m, 0, 2.2, 0, t); for (const sx of [-0.5, 0.5]) mesh(new THREE.SphereGeometry(0.24, 8, 6), m, sx, 2.75, 0, t);
  mesh(new THREE.SphereGeometry(0.2, 8, 6), std(0xf2d8b0), 0, 2.1, 0.58, t); mesh(box(0.5, 0.2, 0.1), std(0xd02040), 0, 1.6, 0.6, t);
  for (let k = 0; k < 6; k++) mesh(rbox(0.8, 0.8, 0.8, 0.08), std(BRIGHT[k]), 0.9 + (k % 3) * 0.85, 0.4 + Math.floor(k / 3) * 0.82, 0.3 - (k % 2) * 0.3, p);
  const car2 = new THREE.Group(); car2.position.set(1.5, 0, 1.4); p.add(car2); mesh(rbox(1.6, 0.6, 0.8, 0.15), std(0xe03030), 0, 0.5, 0, car2); for (const [wx, wz] of [[-0.5, -0.4], [0.5, -0.4], [-0.5, 0.4], [0.5, 0.4]]) mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.15, 12), std(0x1a1a1a), wx, 0.2, wz, car2).rotation.x = Math.PI / 2; }
{ const p = newProp("paper");   // a big sheet on an easel: a test paper, a score, an answer key (sh.paper, "|" breaks lines)
  mesh(box(0.25, 6, 0.25), std(0x6a4a30), -1.6, 3, -0.4, p); mesh(box(0.25, 6, 0.25), std(0x6a4a30), 1.6, 3, -0.4, p); mesh(box(4.4, 0.25, 0.6), std(0x6a4a30), 0, 1.9, 0, p);
  p.userData.mat = std(0xffffff); const sh = mesh(new THREE.PlaneGeometry(4.2, 5.4), p.userData.mat, 0, 4.7, 0.05, p, false); sh.rotation.x = -0.12; }
{ const p = newProp("longtable"), cloth = std(0xf4f4f0, { roughness: 0.8 }), L = 40;   // a very long dinner table, running away from the camera
  mesh(rbox(5, 0.4, L, 0.1), cloth, 0, 3, -L / 2 + 3, p); mesh(box(5.2, 1.3, L + 0.2), cloth, 0, 2.3, -L / 2 + 3, p);
  for (let k = 0; k < 20; k++) { const z = 2 - k * 2, sx = k % 2 ? 1.4 : -1.4;
    mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.08, 16), std(0xffffff), sx, 3.25, z, p, false); mesh(new THREE.SphereGeometry(0.38, 10, 8), std(pick([0xc8682a, 0xe8c040, 0x5aa04a, 0xd04040])), sx, 3.5, z, p);
    if (k % 3 === 0) mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 18), std(pick([0xb8682a, 0xe0a040, 0x8a4a2a])), 0, 3.45, z - 1, p); }
  for (let k = 0; k < 8; k++) mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.0, 8), std(0xfff4d0, { emissive: 0xffd080, emissiveIntensity: 0.6 }), 0, 3.7, 1 - k * 5, p, false); }
const PAPERS = {};
function paperTex(text, ink) {
  const key = text + "|" + ink; if (PAPERS[key]) return PAPERS[key];
  return (PAPERS[key] = canvasTex(420, 540, (x) => {
    x.fillStyle = ink === "old" ? "#f2e6c4" : "#fffdf6"; x.fillRect(0, 0, 420, 540); x.strokeStyle = ink === "old" ? "#d8c49a" : "#c8dcf0"; x.lineWidth = 2;
    for (let y = 60; y < 540; y += 36) { x.beginPath(); x.moveTo(0, y); x.lineTo(420, y); x.stroke(); }
    const lines = String(text).split("|"), n = lines.length, big = !!String(text).trim() && n <= 2 && Math.max(...lines.map((l) => l.length)) <= 4;
    const fs = big ? 190 : n > 7 ? 34 : n > 4 ? 44 : 56;
    x.fillStyle = ink === "old" ? "#5a3a1a" : ink === "blue" ? "#1a2a7a" : "#d01818"; x.textAlign = "center"; x.textBaseline = "middle";
    x.font = `bold ${fs}px ${big ? "Arial Black" : "'Comic Sans MS', 'Segoe Print', cursive"}`;
    const top = 270 - (n - 1) * fs * 0.6; lines.forEach((l, i) => x.fillText(l, 210, top + i * fs * 1.2));
    if (big) { x.strokeStyle = "#d01818"; x.lineWidth = 8; x.beginPath(); x.ellipse(210, 270, 180, 150, 0, 0, 7); x.stroke(); } }));
}
const BOARDS = {};
function boardTex(text) {
  if (BOARDS[text]) return BOARDS[text];
  return (BOARDS[text] = canvasTex(1024, 410, (x) => { x.clearRect(0, 0, 1024, 410); const lines = String(text).split("|"), n = lines.length, fs = n > 2 ? 78 : n > 1 ? 96 : 110;
    x.fillStyle = "#f4f4f4"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = `bold ${fs}px Comic Sans MS`;
    lines.forEach((l, i) => x.fillText(l, 512, 205 - (n - 1) * fs * 0.6 + i * fs * 1.2)); }));
}
const STORES = {};
{ const p = PROPS.machine; p.userData.plq = std(0xffffff); p.userData.plqMesh = mesh(new THREE.PlaneGeometry(1.7, 0.75), p.userData.plq, 0, 2.3, 4.71, p, false); }
const SCENE_PROPS = ["police", "car", "cashpile", "gifts", "sign", "moneyrain", "confetti", ...Object.keys(PROP_AT)];

// ---------------------------------------------------------------- sets (stages): where people stand and which way the camera faces
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
// box: where people may stand and walk (local x, z); side: room to walk in from the side; turn: walks toward the
// camera turn the stage to look down the sidewalk; extraZ / extraX: the lane townsfolk walk in
function streetStage(z) { return { O: V(-13.5, CURB, z), F: V(1, 0, 0), town: true, ground: CURB, box: { x: [-60, 60], z: [-1.8, 2.4] }, side: true, turn: true, extraZ: -2.5 }; }
// garage: roll-up door, workbench with tools, shelves of paint cans, a stack of tyres
{
  const g = room("garage", 9, std(0x9a9a96, { roughness: 1 }), 0xc8c4bc);
  const door = canvasTex(256, 256, (x) => { x.fillStyle = "#e8e6e0"; x.fillRect(0, 0, 256, 256); x.fillStyle = "#c8c6c0"; for (let y = 0; y < 256; y += 32) x.fillRect(0, y, 256, 5); });
  mesh(box(20, 13, 0.4), std(0xffffff, { map: door }), -6, 6.5, -13.9, g, false); mesh(box(21, 0.6, 0.8), std(0x6a6a6a), -6, 13.2, -13.8, g, false);
  mesh(box(12, 0.5, 3.4), std(0x8a5a32), 15, 3.6, -11.8, g); for (const sx of [-1, 1]) mesh(box(0.4, 3.6, 3), std(0x6a4024), 15 + sx * 5.6, 1.8, -11.8, g);
  mesh(box(12, 6, 0.3), std(0xb08a5a), 15, 8, -13.8, g, false);
  for (const [tx, c] of [[11.5, 0xc0392b], [13.5, 0x2e86de], [16, 0xf1c40f], [18.5, 0x27ae60]]) { mesh(box(0.25, 2.2, 0.25), std(0x555555, { metalness: 0.6 }), tx, 8, -13.5, g, false); mesh(box(0.9, 0.6, 0.35), std(c), tx, 9.2, -13.5, g, false); }
  for (let k = 0; k < 4; k++) mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.9, 12), std(BRIGHT[k]), 11.5 + k * 1.6, 4.3, -11.5, g);
  for (let k = 0; k < 4; k++) mesh(new THREE.TorusGeometry(1.3, 0.55, 10, 24), std(0x1a1a1a, { roughness: 0.9 }), -21, 0.55 + k * 1.1, -10, g).rotation.x = Math.PI / 2;
  mesh(new THREE.SphereGeometry(0.5, 12, 8), std(0xfff0c0, { emissive: 0xffe0a0, emissiveIntensity: 3 }), 0, 16.5, -2, g, false);
}
// ================================================================ fantasy cities: each one a world of its own, far from the town
const CITY_VIEW = {}, CITY_MOVE = {}, CITY_STAGE = {}, CITY_TICK = [], CITY_SHOT = {}, CITY_FILL = {};
const SKIES = {
  sea: { top: 0x05263e, mid: 0x0a4f6e, hor: 0x1a8aa0, fog: 0x0d4f68, fogN: 30, fogF: 360 },
  space: { top: 0x000004, mid: 0x02030a, hor: 0x0a1030, fog: 0x000000, fogN: 5000, fogF: 9000, stars: true },
  robot: { top: 0x150e38, mid: 0x4a2470, hor: 0xe0705a, fog: 0x3a2556, fogN: 120, fogF: 900, stars: true },
  ice: { top: 0x4a8ad0, mid: 0x9ac8ee, hor: 0xd8ecfa, fog: 0xc8e0f4, fogN: 320, fogF: 1600, clouds: true },
  room: { top: 0xe8dcc8, mid: 0xf0e6d6, hor: 0xf6efe4, fog: 0xe6dccb, fogN: 400, fogF: 2600 },
};
function cityStage(set, place, o) { CITY_STAGE[set] = { place, ...o }; }
const cityGlass = (op = 0.16) => std(0xcfefff, { transparent: true, opacity: op, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false });
const sub = (par, x, y, z, ry = 0, s = 1) => { const q = new THREE.Group(); q.position.set(x, y, z); q.rotation.y = ry; q.scale.setScalar(s); par.add(q); return q; };
const houseAt = (par, x, z, ry, s, i, y = 0) => { const q = sub(par, x, y, z, ry, s); house(q, i); return q; };
const textTex = (text, w, h, fg, font, bg) => canvasTex(w, h, (x) => { if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); } else x.clearRect(0, 0, w, h);
  x.fillStyle = fg; x.font = font; x.textAlign = "center"; x.textBaseline = "middle"; const ls = String(text).split("|"); const fs = parseInt(font.match(/(\d+)px/)[1], 10);
  const k = Math.min(1, w * 0.96 / Math.max(...ls.map((l) => x.measureText(l).width)));   // a line wider than the canvas is shrunk, not cut
  x.translate(w / 2, h / 2); x.scale(k, k);
  ls.forEach((l, i) => x.fillText(l, 0, -(ls.length - 1) * fs * 0.6 + i * fs * 1.2)); });
function floatIsland(par, x, y, z, r, hi, hs) {
  const s = sub(par, x, y, z);
  const c = mesh(new THREE.ConeGeometry(r, r * 1.7, 9, 2), std(0x8a6a4a, { roughness: 1, flatShading: true }), 0, -r * 0.85 - 0.7, 0, s); c.rotation.x = Math.PI;   // its base under the grass top, not in it (they flickered)
  mesh(new THREE.CylinderGeometry(r * 0.75, r * 0.5, r * 0.5, 9), std(0x6a5038, { roughness: 1, flatShading: true }), 0, -r * 0.3, 0, s);
  mesh(new THREE.CylinderGeometry(r, r * 0.97, 1.2, 20), std(0x6ab04a, { roughness: 0.9 }), 0, -0.6, 0, s);
  if (hi !== undefined) houseAt(s, 0, -r * 0.2, 0, hs || (r > 14 ? 0.9 : 0.62), hi);
  return s;
}
function puff(par, x, y, z, s) { const m = std(0xffffff, { roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.25 });
  for (let k = 0; k < 6; k++) { const b = mesh(new THREE.SphereGeometry(1, 12, 8), m, x + (rnd() - 0.5) * 2.6 * s, y + rnd() * 0.6 * s, z + (rnd() - 0.5) * 1.4 * s, par, false); b.scale.setScalar(s * (0.7 + rnd() * 0.6)); } }
function clockTower(par, x, z, h, s = 1) {
  const q = sub(par, x, 0, z, 0, s), brick = std(0x9a5a3a, { roughness: 0.9 }), stone = std(0xe8dcc0);
  mesh(box(14, h, 14), brick, 0, h / 2, 0, q); mesh(box(16, 14, 16), stone, 0, h + 7, 0, q); mesh(box(17, 1.4, 17), std(0x5a3a2a), 0, h + 14.7, 0, q);
  const r = mesh(new THREE.ConeGeometry(12.5, 16, 4), std(0x2f5a8a, { metalness: 0.3, roughness: 0.5 }), 0, h + 23.4, 0, q); r.rotation.y = Math.PI / 4;
  q.userData.faces = [];
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2, f = new THREE.Group(); f.position.set(Math.sin(a) * 8.05, h + 7, Math.cos(a) * 8.05); f.rotation.y = a; q.add(f);
    const fm = std(0xffffff, { map: clockTex("10:10"), emissive: 0xffffff, emissiveIntensity: 0.2 }); q.userData.faces.push(fm);
    mesh(new THREE.CircleGeometry(5.6, 40), fm, 0, 0, 0.02, f, false); mesh(new THREE.TorusGeometry(5.7, 0.45, 8, 40), std(0xd8b040, { metalness: 0.7, roughness: 0.3 }), 0, 0, 0.1, f, false); }
  for (let y = 6; y < h - 4; y += 9) for (const sx of [-1, 1]) mesh(box(2.4, 4, 0.4), glassLit, sx * 3.5, y, 7.05, q, false);
  mesh(box(4, 7, 0.5), std(0x5a3220), 0, 3.5, 7.1, q);
  return q;
}
function gear(par, x, y, z, r, c, ry = 0) {
  const q = sub(par, x, y, z, ry), m = std(c, { metalness: 0.75, roughness: 0.35 });
  mesh(new THREE.TorusGeometry(r, r * 0.22, 8, 24), m, 0, 0, 0, q); mesh(new THREE.CylinderGeometry(r * 0.25, r * 0.25, r * 0.3, 12), m, 0, 0, 0, q).rotation.x = Math.PI / 2;
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, t2 = mesh(box(r * 0.3, r * 0.35, r * 0.28), m, Math.cos(a) * r * 1.2, Math.sin(a) * r * 1.2, 0, q); t2.rotation.z = a; }
  for (let k = 0; k < 4; k++) { const sp = mesh(box(r * 2, r * 0.14, r * 0.14), m, 0, 0, 0, q); sp.rotation.z = k * Math.PI / 4; }
  q.userData.spin = (rnd() < 0.5 ? 1 : -1) * (0.3 + rnd() * 0.5); CITY_TICK.push((t) => { q.rotation.z = t * q.userData.spin; });
  return q;
}

// ---------- 1. the floating town: houses float on how happy you are
{
  const g = placeGroup("float", 8), world = new THREE.Group(); g.add(world); CITY_MOVE.float = world;
  const me = floatIsland(g, 0, 0, -4, 19); houseAt(me, 0, -7, 0, 0.95, 5); tree(-13, 0, 0.9, me); tree(12, 2, 0.8, me);
  mesh(box(0.5, 2, 16), std(0xffffff), -9, 1, 4, me); mesh(box(0.5, 2, 16), std(0xffffff), 9, 1, 4, me);
  const floor = new THREE.Group(); floor.position.y = -90; world.add(floor);
  flat(floor, 2600, 2600, std(0x3f7a3a, { roughness: 1 }), 0, 0, 0);
  const pl = []; for (let i = 0; i < 520; i++) { const a = rnd() * Math.PI * 2, r = 20 + rnd() * 600; pl.push([Math.cos(a) * r, Math.sin(a) * r, 3 + rnd() * 3.5]); }
  pl.push([6, -30, 6.6], [-16, -26, 6.0], [22, -24, 5.8]); pines(pl.filter(([x, z]) => z < -20 || Math.hypot(x, z) > 90), floor);
  const isl = [[-60, 18, -40, 11, 1], [55, 26, -55, 12, 2], [-35, 40, -110, 13, 3], [80, 46, -20, 10, 6], [-95, 58, -70, 12, 7], [20, 64, -140, 14, 9], [110, 72, -95, 12, 10],
    [-70, 84, -160, 12, 11], [-140, 30, -10, 10, 12], [140, 38, -170, 11, 13], [0, 30, -70, 10, 14], [-120, 96, -120, 11, 15], [60, 108, -200, 12, 17]];
  isl.forEach(([x, y, z, r, i]) => { const s = floatIsland(world, x, y, z, r, i); if (r > 11) tree(r * 0.55, r * 0.2, 0.6, s); });
  const rich = floatIsland(world, 40, 130, -90, 28); CITY_STAGE.__rich = rich;
  houseAt(rich, -6, -14, 0, 1.0, 1); mesh(box(22, 0.9, 10), std(0x3ec8f0, { roughness: 0.1, metalness: 0.1 }), 6, 0.2, 6, rich); mesh(box(23, 0.6, 11), std(0xf4f4f0), 6, 0.05, 6, rich);
  for (const px of [-18, 18]) { mesh(new THREE.CylinderGeometry(0.4, 0.55, 10, 8), std(0x8a6a3a), px, 5, 10, rich); for (let k = 0; k < 6; k++) { const l = mesh(box(5, 0.2, 1.4), std(0x3a9a3a), px + Math.cos(k) * 2.2, 10, 10 + Math.sin(k) * 2.2, rich); l.rotation.y = k; l.rotation.z = 0.4; } }
  for (let i = 0; i < 70; i++) { const a = rnd() * Math.PI * 2, r = 70 + rnd() * 420; puff(world, Math.cos(a) * r, 92 + rnd() * 12, Math.sin(a) * r - 60, 8 + rnd() * 8); }
  for (let i = 0; i < 26; i++) { const a = rnd() * Math.PI * 2, r = 120 + rnd() * 500; puff(world, Math.cos(a) * r, -30 + rnd() * 20, Math.sin(a) * r, 10 + rnd() * 10); }
  CITY_VIEW.float = { c: [0, 40, -60], r: 230, h: 90, yaw: 0.6 };
  cityStage("float", "float", { at: [0, 4], box: { x: [-11, 11], z: [-3, 9] } });
  cityStage("floathigh", "float", { at: [46, -78], ground: 130, box: { x: [-12, 12], z: [-4, 6] }, moves: true });
}
// ---------- space: a house flying past the moon
{
  const g = placeGroup("space", 9);
  const earth = canvasTex(1024, 512, (x) => { x.fillStyle = "#2a6ad8"; x.fillRect(0, 0, 1024, 512); x.fillStyle = "#4aa84a"; for (let i = 0; i < 26; i++) { x.beginPath(); x.ellipse(rnd() * 1024, rnd() * 512, 30 + rnd() * 90, 20 + rnd() * 60, rnd() * 3, 0, 7); x.fill(); }
    x.fillStyle = "rgba(255,255,255,0.7)"; for (let i = 0; i < 40; i++) { x.beginPath(); x.ellipse(rnd() * 1024, rnd() * 512, 20 + rnd() * 70, 6 + rnd() * 14, 0, 0, 7); x.fill(); } });
  mesh(new THREE.SphereGeometry(700, 64, 40), std(0xffffff, { map: earth, roughness: 0.7 }), 0, -760, -260, g, false);
  const moonT = canvasTex(512, 256, (x) => { x.fillStyle = "#d8d8d4"; x.fillRect(0, 0, 512, 256); for (let i = 0; i < 70; i++) { x.fillStyle = `rgba(120,120,120,${0.2 + rnd() * 0.3})`; x.beginPath(); x.arc(rnd() * 512, rnd() * 256, 4 + rnd() * 22, 0, 7); x.fill(); } });
  mesh(new THREE.SphereGeometry(70, 48, 32), std(0xffffff, { map: moonT, roughness: 1, emissive: 0x444444 }), -70, 30, -230, g, false);
  const s = floatIsland(g, 0, 0, -4, 19); houseAt(s, 0, -7, 0, 0.95, 5); tree(-13, 0, 0.9, s);
  CITY_VIEW.space = { c: [-20, 0, -80], r: 120, h: 25, yaw: 0.35 };
  cityStage("space", "space", { at: [0, 4], sky: "space", box: { x: [-11, 11], z: [-3, 9] } });
}
// ---------- 2. the clock town: you pay with time
{
  const g = placeGroup("clock", 10);
  const cob = canvasTex(256, 256, (x) => { x.fillStyle = "#8a8078"; x.fillRect(0, 0, 256, 256); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { x.fillStyle = pick(["#a89a8a", "#9a8e80", "#b0a494", "#94887c"]); x.beginPath(); x.roundRect(i * 32 + (j % 2) * 16 + 2, j * 32 + 2, 28, 28, 7); x.fill(); } }, [60, 60]);
  flat(g, 900, 900, std(0xffffff, { map: cob, roughness: 0.95 }), 0, 0, 0);
  const tw = clockTower(g, 0, -48, 46); CITY_SHOT.clockFaces = tw.userData.faces;
  const gold = std(0xf2c23a, { metalness: 0.85, roughness: 0.25 });
  mesh(new THREE.CylinderGeometry(13, 15, 170, 24), gold, -70, 85, -95, g); for (let y = 10; y < 165; y += 10) mesh(new THREE.CylinderGeometry(13.6, 13.6, 2.2, 24), std(0xfff0b0, { emissive: 0xffe080, emissiveIntensity: 0.6 }), -70, y, -95, g, false);
  mesh(new THREE.SphereGeometry(12, 24, 16), gold, -70, 176, -95, g); mesh(new THREE.ConeGeometry(3, 26, 12), gold, -70, 198, -95, g);
  mesh(box(10, 12, 1), std(0x3a2a10), -70, 6, -80.6, g); mesh(new THREE.CircleGeometry(9, 32), std(0xffffff, { map: clockTex("12:00"), emissive: 0xffffff, emissiveIntensity: 0.3 }), -70, 30, -80.2, g, false);
  const WALL = [0xd8a878, 0xb8c8a8, 0xe0c8a0, 0xc89888, 0xa8b8c8, 0xe8d8b0];
  for (let k = 0; k < 12; k++) { const side = k < 6 ? -1 : 1, z = -28 + (k % 6) * 15, h = 18 + (k % 3) * 5, x = side * 34;
    mesh(box(14, h, 14), std(WALL[k % 6], { roughness: 0.85 }), x, h / 2, z, g); mesh(box(15, 1, 15), std(0x6a4a3a), x, h + 0.5, z, g);
    for (const wy of [6, 13]) { const w = mesh(box(0.3, 3.2, 2.4), glassLit, x - side * 7.05, wy, z - 3, g, false); w.rotation.y = 0; mesh(box(0.3, 3.2, 2.4), glassLit, x - side * 7.05, wy, z + 3, g, false); }
    const cf = mesh(new THREE.CircleGeometry(2.4, 28), std(0xffffff, { map: clockTex(`${1 + (k * 5) % 12}:${k % 2 ? "30" : "15"}`) }), x - side * 7.1, h - 4, z, g, false); cf.rotation.y = -side * Math.PI / 2; }
  const prices = [["SANDWICH", "10 MIN"], ["BIKE", "1 WEEK"], ["HAIRCUT", "2 HOURS"], ["CAKE", "1 DAY"]];
  prices.forEach(([a, b], k) => { const side = k < 2 ? -1 : 1, z = -14 + (k % 2) * 30; const p = mesh(new THREE.PlaneGeometry(9, 4.4), std(0xffffff, { map: label(a + "  " + b, 512, 250, "#2a1d14", "#ffd86a", "900 52px Arial Black") }), side * 26.8, 8, z, g, false); p.rotation.y = -side * Math.PI / 2; });
  gear(g, -34 + 7.3, 22, -43, 4, 0xb08a3a, Math.PI / 2); gear(g, 34 - 7.3, 20, 17, 3.2, 0x9a7a3a, -Math.PI / 2); gear(g, 0, 40, -40.8, 5, 0xc89a3a);
  for (const z of [-20, 10, 40]) for (const x of [-22, 22]) lamp(x, z, x < 0 ? Math.PI / 2 : -Math.PI / 2, g, 0);
  // the fair: big wheel and stalls
  const fw = sub(g, 150, 0, -40), steel = std(0xf2f2f2, { metalness: 0.4, roughness: 0.4 }), wheel = sub(fw, 0, 34, 0);
  for (const sx of [-1, 1]) for (const lz of [-3, 3]) { const leg = mesh(box(1.2, 38, 1.2), steel, sx * 9, 17, lz, fw); leg.rotation.z = sx * 0.28; }
  mesh(new THREE.TorusGeometry(28, 0.7, 8, 64), steel, 0, 0, -2.5, wheel); mesh(new THREE.TorusGeometry(28, 0.7, 8, 64), steel, 0, 0, 2.5, wheel);
  for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, sp = mesh(box(56, 0.5, 0.5), steel, 0, 0, 0, wheel); sp.rotation.z = a;
    const cab = mesh(rbox(4, 4, 4, 0.4), std(BRIGHT[k % 6]), Math.cos(a) * 28, Math.sin(a) * 28 - 2.6, 0, wheel); cab.userData.a = a; }
  CITY_TICK.push((t) => { wheel.rotation.z = t * 0.12; wheel.children.forEach((c) => { if (c.userData.a !== undefined) c.rotation.z = -wheel.rotation.z; }); });
  for (let k = 0; k < 5; k++) { const x = 120 + k * 14, z = -16; mesh(box(10, 6, 8), std(0xf4ecd8), x, 3, z, g); const aw = mesh(box(11, 0.4, 9), std(0xffffff, { map: canvasTex(64, 16, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? "#fff" : "#e03a3a"; c.fillRect(i * 8, 0, 8, 16); } }) }), x, 6.8, z, g); aw.rotation.x = 0.15; }
  for (let i = 0; i < 40; i++) { const a = rnd() * Math.PI * 2, r = 260 + rnd() * 160; const h = 20 + rnd() * 40; mesh(box(16, h, 16), std(pick(WALL)), Math.cos(a) * r, h / 2, Math.sin(a) * r, g); }
  CITY_VIEW.clock = { c: [10, 30, -40], r: 190, h: 110, yaw: -0.45 };
  cityStage("clocksquare", "clock", { at: [0, 8], box: { x: [-16, 16], z: [-4, 12] }, extraZ: -4 });
  cityStage("goldtower", "clock", { at: [-70, -62], box: { x: [-12, 12], z: [-4, 10] } });
  cityStage("fair", "clock", { at: [150, 6], box: { x: [-14, 14], z: [-4, 10] }, extraZ: -4 });
}
// ---------- 3. the town in a glass bubble at the bottom of the sea
{
  const g = placeGroup("dome", 11);
  flat(g, 2400, 2400, std(0xd8c48e, { roughness: 1 }), 0, 0, 0);
  flat(g, 140, 140, std(0xffffff, { roughness: 0.9, map: canvasTex(256, 256, (x) => { x.fillStyle = "#a8a49a"; x.fillRect(0, 0, 256, 256); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { x.fillStyle = ["#d8d0c0", "#c8c0b2", "#e0d8c8", "#bcd0d4"][(i * 3 + j * 5) % 4]; x.fillRect(i * 32 + 1.5, j * 32 + 1.5, 29, 29); } }, [18, 18]) }), 0, 0.03, 0);
  const R = 80, glass = cityGlass(0.13);
  mesh(new THREE.SphereGeometry(R, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), glass, 0, 0, 0, g, false);
  mesh(new THREE.TorusGeometry(R, 1.4, 10, 80), std(0x7a8a96, { metalness: 0.8, roughness: 0.3 }), 0, 0.5, 0, g).rotation.x = Math.PI / 2;
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; const rib = mesh(new THREE.TorusGeometry(R, 0.35, 6, 60, Math.PI / 2), std(0x8a9aa6, { metalness: 0.8, roughness: 0.3 }), 0, 0, 0, g, false); rib.rotation.y = a; }
  for (let k = 0; k < 9; k++) { const a = -Math.PI / 2 + (k - 4) * 0.42; houseAt(g, Math.cos(a) * 46, Math.sin(a) * 46 - 4, -a - Math.PI / 2, 0.8, k); }
  const sch = sub(g, -34, 0, -44, 0.5); mesh(box(22, 13, 12), std(0xb85a3a, { roughness: 0.9 }), 0, 6.5, 0, sch); mesh(new THREE.PlaneGeometry(10, 2.2), std(0xffffff, { map: label("SCHOOL", 512, 110, "#2a4a8a", "#ffffff", "900 80px Arial Black") }), 0, 10.5, 6.05, sch, false);
  for (const sx of [-6, 6]) mesh(box(4, 4, 0.3), glassLit, sx, 5, 6.05, sch, false);
  const jelly = (x, z, h, c) => { const q = sub(g, x, 0, z); mesh(new THREE.CylinderGeometry(0.25, 0.3, h, 8), std(0x5a6a7a, { metalness: 0.6 }), 0, h / 2, 0, q);
    const jm = std(c, { emissive: c, emissiveIntensity: 1.6, transparent: true, opacity: 0.8 }); mesh(new THREE.SphereGeometry(1.8, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), jm, 0, h, 0, q, false);
    for (let k = 0; k < 6; k++) { const tn = mesh(new THREE.CylinderGeometry(0.06, 0.03, 2.4, 4), jm, Math.cos(k) * 1.1, h - 1.2, Math.sin(k) * 1.1, q, false); tn.rotation.z = Math.cos(k) * 0.2; } };
  for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; jelly(Math.cos(a) * 24, Math.sin(a) * 24, 9, k % 2 ? 0xff7ad8 : 0x6ae8ff); }
  // the old submarine in the museum yard
  const subm = sub(g, 30, 0, -14, -0.4), yel = std(0xf2c40f, { metalness: 0.3, roughness: 0.4 });
  const hull = mesh(new THREE.CapsuleGeometry(3.2, 10, 8, 16), yel, 0, 4, 0, subm); hull.rotation.z = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(1.6, 1.8, 3, 14), yel, 1, 8, 0, subm); for (let k = 0; k < 4; k++) mesh(new THREE.CircleGeometry(0.7, 14), std(0x9ad8f0, { emissive: 0x4ab0d0, emissiveIntensity: 0.5 }), -4 + k * 2.6, 4.3, 3.15, subm, false);
  mesh(box(0.4, 3, 3), yel, -8.5, 4, 0, subm); mesh(box(8, 1.2, 4), std(0x5a5a5a), 0, 0.6, 0, subm);
  // the crack in the glass over the school, and the water coming through
  const cp = []; let cx = -30, cy = 52, cz = -50; for (let k = 0; k < 22; k++) { const v = new THREE.Vector3(cx, cy, cz).normalize().multiplyScalar(R - 0.3); cp.push(v); cx += 2.2 + rnd() * 1.4; cz += (rnd() - 0.5) * 6; cy += (rnd() - 0.6) * 2; }
  const crackG = new THREE.BufferGeometry().setFromPoints(cp), crack = new THREE.Line(crackG, new THREE.LineBasicMaterial({ color: 0xffffff })); g.add(crack); CITY_SHOT.crack = crack;
  const crack2 = crack.clone(); crack2.position.set(0.2, 0.2, 0.1); g.add(crack2); CITY_SHOT.crack2 = crack2;
  const stream = mesh(new THREE.CylinderGeometry(0.6, 1.1, 50, 10, 1, true), std(0x9ae0ff, { transparent: true, opacity: 0.55, emissive: 0x4aa0c0, emissiveIntensity: 0.4 }), -26, 25, -44, g, false); CITY_SHOT.stream = stream;
  const pud = mesh(new THREE.CircleGeometry(6, 24), std(0x6ac0e0, { transparent: true, opacity: 0.6, roughness: 0.05 }), -26, 0.08, -40, g, false); pud.rotation.x = -Math.PI / 2; CITY_SHOT.puddle = pud;
  // the sea outside: kelp, rocks, fish, rays of light
  const kelpM = std(0x2a8a4a, { roughness: 0.8 });
  for (let i = 0; i < 90; i++) { const a = rnd() * Math.PI * 2, r = 92 + rnd() * 260, h = 14 + rnd() * 30, k = sub(g, Math.cos(a) * r, 0, Math.sin(a) * r);
    for (let j = 0; j < 5; j++) { const seg = mesh(box(1.2, h / 5, 0.4), kelpM, Math.sin(j) * 0.8, h / 10 + j * h / 5, 0, k); seg.rotation.z = Math.sin(j * 1.3) * 0.2; } k.userData.ph = rnd() * 6; CITY_TICK.push((t) => { k.rotation.z = 0.12 * Math.sin(t * 1.2 + k.userData.ph); }); }
  for (let i = 0; i < 40; i++) { const a = rnd() * Math.PI * 2, r = 95 + rnd() * 300; const rk = mesh(new THREE.DodecahedronGeometry(3 + rnd() * 7, 0), std(0x6a6a64, { roughness: 1, flatShading: true }), Math.cos(a) * r, 1, Math.sin(a) * r, g); rk.scale.y = 0.6; }
  const FISH = [];
  for (let i = 0; i < 46; i++) { const f = sub(g, 0, 0, 0), c = pick([0xf28a2a, 0xf2d23a, 0x4ac0e8, 0xe84a8a, 0x9ae84a]);
    mesh(new THREE.SphereGeometry(1, 10, 8), std(c), 0, 0, 0, f).scale.set(1.6, 0.9, 0.5); const tl = mesh(new THREE.ConeGeometry(0.8, 1.4, 4), std(c), -1.9, 0, 0, f); tl.rotation.z = Math.PI / 2;
    f.userData = { r: 86 + rnd() * 90, y: 8 + rnd() * 60, a: rnd() * 6, v: (0.05 + rnd() * 0.08) * (rnd() < 0.5 ? 1 : -1) }; FISH.push(f); }
  CITY_TICK.push((t) => FISH.forEach((f) => { const u2 = f.userData, a = u2.a + t * u2.v; f.position.set(Math.cos(a) * u2.r, u2.y + Math.sin(t + u2.a) * 2, Math.sin(a) * u2.r); f.rotation.y = -a + (u2.v > 0 ? -Math.PI / 2 : Math.PI / 2); }));
  for (let k = 0; k < 7; k++) { const ray = mesh(new THREE.CylinderGeometry(4, 16, 260, 12, 1, true), new THREE.MeshBasicMaterial({ color: 0x9ae8ff, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide }), -120 + k * 45, 130, -90 + (k % 3) * 60, g, false); ray.rotation.z = 0.25; }
  CITY_VIEW.dome = { c: [0, 26, -10], r: 200, h: 80, yaw: 0.45 };
  cityStage("dome", "dome", { at: [0, 18], sky: "sea", box: { x: [-14, 14], z: [-4, 10] }, extraZ: -4 });
  cityStage("domeschool", "dome", { at: [-26, -26], sky: "sea", box: { x: [-12, 12], z: [-3, 8] } });
  cityStage("seafloor", "dome", { at: [0, 112], sky: "sea", box: { x: [-12, 12], z: [-4, 8] } });
}
// ---------- the sea surface: a research boat
{
  const g = placeGroup("surface", 12);
  const sea = mesh(new THREE.PlaneGeometry(3000, 3000, 1, 1), std(0x2a78b0, { roughness: 0.15, metalness: 0.2 }), 0, 0, 0, g, false); sea.rotation.x = -Math.PI / 2;
  const caps = []; for (let i = 0; i < 160; i++) { const c = mesh(new THREE.PlaneGeometry(3 + rnd() * 5, 0.5), std(0xffffff, { transparent: true, opacity: 0.6 }), (rnd() - 0.5) * 500, 0.05, (rnd() - 0.5) * 500, g, false); c.rotation.x = -Math.PI / 2; caps.push(c); }
  CITY_TICK.push((t) => caps.forEach((c, i) => { c.material.opacity = 0.3 + 0.3 * Math.sin(t * 2 + i); }));
  const b = sub(g, 0, 0, -6), white = std(0xf4f4f0), red = std(0xc0392b);
  mesh(box(30, 4, 12), white, 0, 1.2, 0, b); mesh(box(30.2, 1, 12.2), red, 0, -0.4, 0, b); mesh(box(30, 0.3, 11), std(0x9a7a5a), 0, 3.2, 0, b);
  const bow = mesh(new THREE.ConeGeometry(6, 10, 4), white, 19.5, 1.2, 0, b); bow.rotation.z = -Math.PI / 2; bow.rotation.x = Math.PI / 4; bow.scale.set(1, 1, 0.6);
  mesh(box(10, 7, 9), white, -7, 6.7, -0.5, b); for (const x of [-10, -7, -4]) mesh(box(2, 2, 0.3), glassDay, x, 7.5, 4.05, b, false);
  mesh(new THREE.CylinderGeometry(0.3, 0.3, 14, 8), std(0x888888, { metalness: 0.6 }), -7, 17, -0.5, b);
  for (const z of [-5.6, 5.6]) mesh(box(30, 0.2, 0.2), std(0xdddddd, { metalness: 0.6 }), 0, 5.2, z, b, false);
  const crane = mesh(box(0.6, 0.6, 14), std(0xf2a23a), 10, 9, 4, b); crane.rotation.x = 0.6; mesh(box(0.6, 8, 0.6), std(0xf2a23a), 10, 6.8, -2, b);
  CITY_VIEW.surface = { c: [0, 2, -6], r: 90, h: 34, yaw: 0.6 };
  cityStage("surface", "surface", { at: [2, -4], ground: 3.35, box: { x: [-10, 10], z: [-4, 3] } });
  cityStage("seasurface", "surface", { at: [6, 20], box: { x: [-8, 8], z: [-3, 6] } });
}
// ---------- 4. the town inside a snow globe on a giant kid's desk
{
  const g = placeGroup("globe", 13);
  const desk = canvasTex(256, 256, (x) => { x.fillStyle = "#b07a46"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 40; i++) { x.strokeStyle = `rgba(90,50,20,${0.15 + rnd() * 0.2})`; x.lineWidth = 2 + rnd() * 4; x.beginPath(); x.moveTo(0, rnd() * 256); x.bezierCurveTo(80, rnd() * 256, 170, rnd() * 256, 256, rnd() * 256); x.stroke(); } }, [6, 6]);
  flat(g, 2400, 1800, std(0xffffff, { map: desk, roughness: 0.6 }), 0, -9, -200);
  const wall = canvasTex(256, 256, (x) => { x.fillStyle = "#9ac8e8"; x.fillRect(0, 0, 256, 256); x.fillStyle = "#ffffff"; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(i * 64 + 32 + (j % 2) * 16, j * 64 + 32, 9, 0, 7); x.fill(); } }, [10, 6]);
  mesh(new THREE.PlaneGeometry(3000, 1400), std(0xffffff, { map: wall, roughness: 0.9 }), 0, 500, -1100, g, false);
  mesh(new THREE.PlaneGeometry(700, 500), std(0xbfe6ff, { emissive: 0x9ad0ff, emissiveIntensity: 0.6 }), 600, 560, -1095, g, false);
  for (const [x, z, w, h, d, c] of [[-420, -380, 160, 60, 220, 0xc0392b], [-420, -380, 150, 50, 210, 0x2e86de], [-430, -380, 140, 40, 200, 0x27ae60], [380, -300, 90, 240, 90, 0x6a4a8a]])
    mesh(box(w, h, d), std(c), x, -9 + h / 2 + (c === 0x2e86de ? 60 : c === 0x27ae60 ? 110 : 0), z, g);
  mesh(new THREE.CylinderGeometry(76, 82, 16, 48), std(0x5a3420, { roughness: 0.6 }), 0, -8, 0, g); mesh(new THREE.TorusGeometry(76, 1.4, 8, 64), std(0xd8b040, { metalness: 0.8, roughness: 0.3 }), 0, 0, 0, g).rotation.x = Math.PI / 2;
  flat(g, 1, 1, std(0xffffff), 0, -100, 0);
  mesh(new THREE.CircleGeometry(74, 48), std(0xffffff, { roughness: 1, map: canvasTex(256, 256, (x) => { x.fillStyle = "#d9e2ec"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 900; i++) { x.fillStyle = rnd() < 0.5 ? "rgba(170,186,204,0.35)" : "rgba(255,255,255,0.5)"; x.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 3, 2 + rnd() * 3); } }, [10, 10]) }), 0, 0.02, 0, g, false).rotation.x = -Math.PI / 2;
  mesh(new THREE.SphereGeometry(75, 64, 32, 0, Math.PI * 2, 0, Math.PI * 0.62), cityGlass(0.1), 0, 0, 0, g, false);
  for (let k = 0; k < 8; k++) { const a = Math.PI * 0.7 + k * 0.42; const h = houseAt(g, Math.cos(a) * 44, Math.sin(a) * 44 + 6, -a - Math.PI / 2, 0.75, k + 2); }
  const th = sub(g, 30, 0, -30, -0.6); mesh(box(24, 12, 16), std(0xe8e0d0), 0, 6, 0, th); mesh(box(25, 0.8, 17), std(0xc8d0dc, { roughness: 1 }), 0, 12.4, 0, th); for (const x of [-8, -3, 3, 8]) mesh(new THREE.CylinderGeometry(0.8, 0.8, 11, 10), std(0xffffff), x, 5.5, 8.4, th);
  CITY_SHOT.globeRoof = th;
  clockTower(g, -10, -42, 34, 0.75);
  const snowM = std(0xffffff, { roughness: 1 }), pineM = std(0x2f6a3a, { roughness: 0.9 });
  for (let i = 0; i < 34; i++) { const a = rnd() * Math.PI * 2, r = 54 + rnd() * 16, q = sub(g, Math.cos(a) * r, 0, Math.sin(a) * r);
    for (let k = 0; k < 3; k++) { mesh(new THREE.ConeGeometry(3.4 - k * 0.9, 4, 9), pineM, 0, 2.5 + k * 2.4, 0, q); mesh(new THREE.ConeGeometry(2.6 - k * 0.8, 1.4, 9), snowM, 0, 4.3 + k * 2.4, 0, q, false); } }
  const snowman = (x, z, ry) => { const q = sub(g, x, 0, z, ry); mesh(new THREE.SphereGeometry(2, 14, 10), snowM, 0, 2, 0, q); mesh(new THREE.SphereGeometry(1.4, 14, 10), snowM, 0, 4.8, 0, q); mesh(new THREE.SphereGeometry(1, 14, 10), snowM, 0, 6.9, 0, q);
    const n = mesh(new THREE.ConeGeometry(0.22, 1.1, 8), std(0xf27a1a), 0, 6.9, 1.4, q); n.rotation.x = Math.PI / 2; mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.2, 12), std(0x1a1a1a), 0, 8.2, 0, q); mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.15, 12), std(0x1a1a1a), 0, 7.6, 0, q);
    for (const sx of [-0.35, 0.35]) mesh(new THREE.SphereGeometry(0.12, 6, 4), std(0x111111), sx, 7.2, 0.9, q, false); };
  [[-14, 14, 0.3], [16, 8, -0.4], [-30, -8, 0.8], [8, -20, 0], [36, 20, -0.9], [-40, 26, 0.5]].forEach(([x, z, r]) => snowman(x, z, r));
  for (let k = 0; k < 10; k++) lamp(-36 + (k % 5) * 18, k < 5 ? -8 : -34, k < 5 ? Math.PI : 0, g, 0);
  const sign = mesh(new THREE.PlaneGeometry(6, 1.6), std(0xffffff, { map: label("MAPLE RD", 256, 64, "#1f6a3a", "#ffffff", "900 40px Arial") }), -4, 7, 64, g, false); mesh(box(0.3, 7, 0.3), std(0x777777), -4, 3.5, 63.9, g);
  CITY_VIEW.globe = { c: [0, 30, 0], r: 200, h: 60, yaw: 0.3 };
  cityStage("globe", "globe", { at: [0, 18], box: { x: [-14, 14], z: [-4, 10] }, extraZ: -4, giant: [0, -110, -150], giantScale: 34 });
  cityStage("globeedge", "globe", { at: [0, 64], yaw: Math.PI, box: { x: [-8, 8], z: [-3, 6] }, giant: [0, -110, -40], giantScale: 34 });
  cityStage("globeroof", "globe", { at: [30, -30], ground: 12.8, yaw: -0.6, box: { x: [-10, 10], z: [-6, 6] }, giant: [0, -110, -120], giantScale: 34 });
}
// ---------- city filler: streets of buildings, trees and life, so a fantasy city reads as a whole city (user, 2026-12-18:
// the clock town, the sea dome and the snow globe looked empty). Its own random seed: the sets after it stay as they were.
{
  const seed0 = seed;
  const FACADE = {};
  const hex = (c) => "#" + c.toString(16).padStart(6, "0");
  function facadeMat(c, cols, floors, lit) {
    const key = `${c}_${cols}_${floors}_${lit ? 1 : 0}`;
    if (FACADE[key]) return FACADE[key];
    const bk = `t${c}_${lit ? 1 : 0}`;
    const base = FACADE[bk] || (FACADE[bk] = canvasTex(128, 128, (x) => {
      x.fillStyle = hex(c); x.fillRect(0, 0, 128, 128); x.fillStyle = "rgba(0,0,0,0.08)"; x.fillRect(0, 60, 128, 4); x.fillRect(0, 124, 128, 4);
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        x.fillStyle = "rgba(255,255,255,0.9)"; x.fillRect(i * 64 + 14, j * 64 + 10, 36, 42);
        x.fillStyle = lit && (i + j * 3 + c) % 3 ? "#ffcf86" : "#7da4c2"; x.fillRect(i * 64 + 17, j * 64 + 13, 30, 36);
        x.fillStyle = "rgba(255,255,255,0.9)"; x.fillRect(i * 64 + 31, j * 64 + 13, 2, 36); x.fillRect(i * 64 + 17, j * 64 + 29, 30, 2);
      } }));
    const t = base.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(cols / 2, floors / 2); t.needsUpdate = true;
    const o = { map: t, roughness: 0.85 };
    if (lit) Object.assign(o, { emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22 });
    return (FACADE[key] = std(0xffffff, o));
  }
  function block(par, x, z, w, d, h, c, o = {}) {
    const q = sub(par, x, 0, z, o.ry || 0);
    mesh(box(w, h, d), facadeMat(c, Math.max(2, Math.round(w / 4)), Math.max(2, Math.round(h / 4.5)), o.lit), 0, h / 2, 0, q);
    mesh(box(w + 0.8, 1, d + 0.8), std(o.roof || 0x5a4a44, { roughness: 0.9 }), 0, h + 0.5, 0, q);
    if (o.snow) mesh(box(w + 1.1, 0.9, d + 1.1), std(0xeef3f8, { roughness: 1 }), 0, h + 1.4, 0, q);
    if (o.spire && rnd() < 0.35) { const s2 = mesh(new THREE.ConeGeometry(Math.min(w, d) * 0.55, 7, 4), std(o.spire, { roughness: 0.6 }), 0, h + 4.5, 0, q); s2.rotation.y = Math.PI / 4; }
    if (o.lights) mesh(new THREE.TorusGeometry(Math.min(w, d) * 0.3, 0.25, 6, 16), std(o.lights, { emissive: o.lights, emissiveIntensity: 2 }), 0, h + 1.2, 0, q, false).rotation.x = Math.PI / 2;
    mesh(box(3, 5, 0.3), std(0x4a3426), 0, 2.5, d / 2 + 0.16, q);
    mesh(box(w - 1, 2.6, 0.32), std(pick([0xc0392b, 0x2e86de, 0x27ae60, 0xf1c40f, 0x8e44ad])), 0, 6.2, d / 2 + 0.17, q, false);
    return q;
  }
  const clearOf = (rects) => (x, z, r) => rects.every(([a, b, c, d]) => x + r < a || x - r > b || z + r < c || z - r > d);
  const faceIn = (x, z) => Math.round(Math.atan2(-x, -z) / (Math.PI / 2)) * (Math.PI / 2);
  // fill [x0, x1] x [z0, z1] on a grid with jitter; keep(x, z, r) says where a building may stand; hgt(x, z, r) -> [min, max]
  function fill(par, o) {
    const used = o.used || [];
    for (let x = o.x[0]; x <= o.x[1]; x += o.step) for (let z = o.z[0]; z <= o.z[1]; z += o.step) {
      const px = x + (rnd() - 0.5) * o.step * 0.25, pz = z + (rnd() - 0.5) * o.step * 0.25;
      const w = o.size[0] + rnd() * (o.size[1] - o.size[0]), d = o.size[0] + rnd() * (o.size[1] - o.size[0]), r = Math.max(w, d) / 2;
      if (!o.keep(px, pz, r) || used.some(([ux, uz, ur]) => Math.hypot(px - ux, pz - uz) < r + ur + 1)) continue;
      const [h0, h1] = o.hgt(px, pz, r); if (h1 < 7) continue;
      const h = Math.min(h1, h0 + rnd() * (h1 - h0));
      block(par, px, pz, w, d, h, pick(o.colors), { ...o, ry: faceIn(px, pz) });
      used.push([px, pz, r]);
    }
    return used;
  }

  // ---- the clock town: streets of tall townhouses all round the square, a skyline behind
  {
    const g = PLACES.clock;
    const WALLS = [0xd8a878, 0xb8c8a8, 0xe0c8a0, 0xc89888, 0xa8b8c8, 0xe8d8b0, 0xf0b8a0, 0x98b0c8, 0xd0a0b0];
    const keep = clearOf([[-44, 44, -64, 82], [-104, -36, -122, -18], [104, 196, -84, 64], [-300, 320, 88, 104]]);
    const street = (v) => { const m = ((v % 88) + 88) % 88; return m < 9 || m > 79; };
    fill(g, { x: [-280, 320], z: [-320, 220], step: 21, size: [13, 18], colors: WALLS, spire: 0x2f5a8a,
      keep: (x, z, r) => keep(x, z, r) && !street(x) && !street(z),
      hgt: (x, z) => { const d = Math.hypot(x, z + 30); return d < 110 ? [14, 26] : d < 200 ? [20, 42] : [28, 70]; } });
    for (let z = -34; z <= 52; z += 11) for (const x of [-25.5, 25.5]) tree(x, z, 0.85, g);
    fountainAt(g, -15, -36, 5);
    for (const [x, z, ry] of [[-14, -22, Math.PI / 2], [14, -22, -Math.PI / 2], [-14, 30, Math.PI / 2], [14, 30, -Math.PI / 2]]) benchAt(g, x, z, ry);
    for (let k = 0; k < 6; k++) { const x = k < 3 ? -20 : 20, z = -6 + (k % 3) * 22; mesh(box(4, 1.2, 4), std(0x9a6a4a), x, 0.6, z, g);
      for (let f = 0; f < 5; f++) mesh(new THREE.SphereGeometry(0.7, 8, 6), std(BRIGHT[(k + f) % 6]), x - 1.2 + (f % 3) * 1.2, 1.6, z - 1 + Math.floor(f / 3) * 2, g, false); }
    for (let k = 0; k < 6; k++) { const x = 112 + k * 14, z = 26; if (x > 132 && x < 168) continue; mesh(box(10, 6, 8), std(0xf4ecd8), x, 3, z, g);
      const aw = mesh(box(11, 0.4, 9), std(0xffffff, { map: canvasTex(64, 16, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? "#fff" : pick(["#2e86de", "#27ae60", "#e67e22"]); c.fillRect(i * 8, 0, 8, 16); } }) }), x, 6.8, z, g); aw.rotation.x = -0.15; }
    for (const [x, z] of [[118, -60], [132, -70], [170, -66], [186, -56], [112, 46], [190, 44], [-48, -40], [-92, -30], [-50, -110]]) tree(x, z, 1.1, g);
  }

  // ---- the sea dome: a packed little city of lit towers under the glass, more and prettier fish outside
  {
    const g = PLACES.dome, R = 80;
    const used = [];
    for (let k = 0; k < 9; k++) { const a = -Math.PI / 2 + (k - 4) * 0.42; used.push([Math.cos(a) * 46, Math.sin(a) * 46 - 4, 9]); }
    used.push([0, 0, 27]);   // the jellyfish-lamp plaza
    const keep = clearOf([[-18, 18, -2, 60], [-48, -8, -58, 6], [16, 46, -30, 0]]);
    const COLS = [0xf2a65a, 0x6ac0c8, 0xe8d0a0, 0xf28a8a, 0x9ab8e8, 0xc8e0a0, 0xf0c8e0, 0xffffff];
    fill(g, { used, x: [-77, 77], z: [-77, 77], step: 9.5, size: [6.5, 9], colors: COLS, lit: true, roof: 0x3a5a6a, lights: 0x6ae8ff,
      keep: (x, z, r) => keep(x, z, r) && Math.hypot(x, z) + r < 77,
      hgt: (x, z, r) => { const top = Math.sqrt(Math.max(0, R * R - (Math.hypot(x, z) + r) ** 2)) - 5; return z < -20 ? [top * 0.55, top] : [9, Math.min(top, 22)]; } });
    for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2, x = Math.cos(a) * 31, z = Math.sin(a) * 31; if (clearOf([[-22, 22, -2, 60], [-50, -4, -34, 10]])(x, z, 3)) tree(x, z, 0.7, g); }
    // coral and starfish round the foot of the dome
    const CORAL = [0xff6a8a, 0xffa24a, 0xb06aff, 0xffd84a, 0x4ae8c8];
    for (let i = 0; i < 70; i++) { const a = rnd() * Math.PI * 2, r = 84 + rnd() * 40, q = sub(g, Math.cos(a) * r, 0, Math.sin(a) * r, rnd() * 6), m = std(pick(CORAL), { roughness: 0.7, emissive: 0x220011, emissiveIntensity: 0.3 });
      for (let j = 0; j < 4; j++) { const br = mesh(new THREE.CylinderGeometry(0.35, 0.6, 3 + rnd() * 4, 7), m, (rnd() - 0.5) * 3, 2, (rnd() - 0.5) * 3, q); br.rotation.z = (rnd() - 0.5) * 0.9; br.rotation.x = (rnd() - 0.5) * 0.9; mesh(new THREE.SphereGeometry(0.8, 8, 6), m, br.position.x + Math.sin(br.rotation.z) * -1.8, 3.8, br.position.z, q, false); } }
    // fish: body, tail, fin and eyes; stripes on the clownfish; schools that swim over the glass
    const eyeW = std(0xffffff), eyeB = std(0x111111), FISH2 = [];
    const KINDS = [[0xff8a1a, 0xffffff], [0x2a8aff, 0xffe24a], [0xffe24a, 0x2a2a2a], [0xff4a8a, 0xffd0e0], [0x3ae8c8, 0x1a6a8a], [0xb06aff, 0xffd84a]];
    const fish = (s, kind) => { const [c1, c2] = KINDS[kind], f = sub(g, 0, 0, 0, 0, s), m1 = std(c1, { roughness: 0.45, emissive: c1, emissiveIntensity: 0.18 }), m2 = std(c2, { roughness: 0.5 });
      mesh(new THREE.SphereGeometry(1, 14, 10), m1, 0, 0, 0, f).scale.set(1.7, 1.05, 0.55);
      for (const sx of [-0.5, 0.5]) { const st2 = mesh(new THREE.CylinderGeometry(1.02, 1.02, 0.22, 16), m2, sx, 0, 0, f, false); st2.rotation.z = Math.PI / 2; st2.scale.set(1, 1, 0.56); }
      const tl = mesh(new THREE.ConeGeometry(0.9, 1.4, 4), m1, -2.1, 0, 0, f); tl.rotation.z = Math.PI / 2; tl.scale.z = 0.3;
      const fin = mesh(new THREE.ConeGeometry(0.5, 1.1, 3), m1, 0.1, 1.15, 0, f); fin.scale.z = 0.3;
      for (const sz of [-0.5, 0.5]) { mesh(new THREE.SphereGeometry(0.26, 8, 6), eyeW, 1.2, 0.25, sz, f, false); mesh(new THREE.SphereGeometry(0.13, 6, 4), eyeB, 1.34, 0.27, sz * 1.08, f, false); }
      f.userData.tail = tl; return f; };
    for (let i = 0; i < 90; i++) { const f = fish(0.9 + rnd() * 1.1, i % KINDS.length), r = 22 + rnd() * 120;
      const top = r < 88 ? Math.sqrt(R * R - r * r) + 6 : 6;
      f.userData = { ...f.userData, r, y: top + rnd() * 26, a: rnd() * 6, v: (0.06 + rnd() * 0.1) * (rnd() < 0.5 ? 1 : -1), tilt: (rnd() - 0.5) * 0.3 }; FISH2.push(f); }
    for (let s = 0; s < 4; s++) { const r = 30 + s * 22, y = Math.sqrt(Math.max(0, R * R - r * r)) + 10 + s * 3, a0 = s * 1.6, v = s % 2 ? 0.09 : -0.08;
      for (let i = 0; i < 26; i++) { const f = fish(0.5, (s * 2) % KINDS.length); f.userData = { ...f.userData, r: r + (rnd() - 0.5) * 6, y: y + (rnd() - 0.5) * 6, a: a0 + (rnd() - 0.5) * 0.5, v, tilt: 0 }; FISH2.push(f); } }
    CITY_TICK.push((t) => FISH2.forEach((f, i) => { const u2 = f.userData, a = u2.a + t * u2.v; f.position.set(Math.cos(a) * u2.r, u2.y + Math.sin(t * 0.8 + u2.a) * 1.5, Math.sin(a) * u2.r);
      f.rotation.set(u2.tilt, -a + (u2.v > 0 ? -Math.PI / 2 : Math.PI / 2), 0); u2.tail.rotation.y = 0.5 * Math.sin(t * 9 + i); }));
    // a whale family far out
    const whale = (x, y, z, s, ph) => { const q = sub(g, x, y, z, 0, s), m = std(0x3a5a7a, { roughness: 0.6 }), b = std(0xd8e0e8, { roughness: 0.7 });
      mesh(new THREE.SphereGeometry(6, 20, 14), m, 0, 0, 0, q).scale.set(2.4, 1, 1); mesh(new THREE.SphereGeometry(5.6, 20, 14), b, 1, -1.4, 0, q).scale.set(2.1, 0.7, 0.9);
      const tl = sub(q, -15, 0, 0); for (const sz of [-1, 1]) { const f2 = mesh(box(6, 0.6, 4), m, -2, 0, sz * 2.4, tl); f2.rotation.y = sz * 0.5; }
      for (const sz of [-1, 1]) { const fl = mesh(box(5, 0.5, 2), m, 3, -3, sz * 5.5, q); fl.rotation.x = sz * 0.5; }
      for (const sz of [-1, 1]) mesh(new THREE.SphereGeometry(0.6, 8, 6), eyeB, 10, 0.5, sz * 4.2, q, false);
      CITY_TICK.push((t) => { const a = ph + t * 0.025; q.position.set(Math.cos(a) * 240, y + Math.sin(t * 0.3 + ph) * 4, Math.sin(a) * 240 - 60); q.rotation.y = -a - Math.PI / 2; tl.rotation.z = 0.3 * Math.sin(t * 1.4 + ph); }); };
    whale(0, 70, -240, 1.6, 1.2); whale(0, 60, -240, 0.9, 1.32);
  }

  // ---- the snow globe: a packed little Christmas town with snowy roofs, an ice rink, lights; softer, darker snow
  {
    const g = PLACES.globe, R = 75;
    const used = [[30, -30, 14], [-10, -42, 8]];
    for (let k = 0; k < 8; k++) { const a = Math.PI * 0.7 + k * 0.42; used.push([Math.cos(a) * 44, Math.sin(a) * 44 + 6, 9]); }
    const keep = clearOf([[-18, 18, 8, 72], [-80, 80, -12, -4], [-80, 80, -38.5, -30.5]]);
    const COLS = [0xd85a4a, 0xe8c890, 0x6a9ac8, 0xf0e0c0, 0x8ab87a, 0xc88aa8, 0xb85a5a, 0x5a8a6a];
    fill(g, { used, x: [-70, 70], z: [-70, 70], step: 8.5, size: [6, 8], colors: COLS, snow: true, roof: 0x7a3a2a, spire: 0x3a6a4a, lit: true,
      keep: (x, z, r) => keep(x, z, r) && Math.hypot(x, z) + r < 66,
      hgt: (x, z, r) => { const top = Math.sqrt(Math.max(0, R * R - (Math.hypot(x, z) + r) ** 2)) - 6; return [8, Math.min(top, z < -30 ? 26 : 16)]; } });
    // the trodden streets and the ice rink break the white
    const lane = std(0xb9c6d4, { roughness: 1 });
    for (const z of [-8, -34.5]) flat(g, 140, 8, lane, 0, 0.05, z);
    flat(g, 10, 60, lane, 0, 0.05, 40);
    const rink = mesh(new THREE.CircleGeometry(9, 32), std(0xa8d8f0, { roughness: 0.08, metalness: 0.2 }), -36, 0.07, 18, g, false); rink.rotation.x = -Math.PI / 2;
    mesh(new THREE.TorusGeometry(9, 0.4, 6, 40), std(0xffffff), -36, 0.3, 18, g).rotation.x = Math.PI / 2;
    // strings of coloured lights over the main street
    const BUL = [0xff4a4a, 0xffd84a, 0x4ae84a, 0x4aa8ff];
    for (const z of [-8, -34.5]) for (let i = 0; i < 46; i++) { const x = -45 + i * 2, y = 11 - 1.6 * Math.sin((i % 9) / 9 * Math.PI); const c = BUL[i % 4];
      mesh(new THREE.SphereGeometry(0.32, 8, 6), std(c, { emissive: c, emissiveIntensity: 2.2 }), x, y, z, g, false); }
  }
  Object.assign(CITY_FILL, { fill, block, clearOf, facadeMat });
  seed = seed0;
}
// ---------- 5. a tiny town hidden in a giant's garden
{
  const g = placeGroup("garden", 14);
  flat(g, 3000, 3000, std(0x4f8a34, { roughness: 1 }), 0, 0, 0);
  const bladeM = [std(0x4a9a3a), std(0x5aac44), std(0x3f8a32), std(0x68b84c)];
  const blade = (x, z, h, w = 1.4) => { const b = mesh(box(w, h, 0.35), pick(bladeM), x, h / 2, z, g); b.rotation.y = rnd() * 3; b.rotation.z = (rnd() - 0.5) * 0.25; };
  for (let i = 0; i < 900; i++) { const a = rnd() * Math.PI * 2, r = 60 + rnd() * 400; blade(Math.cos(a) * r, Math.sin(a) * r, 8 + rnd() * 22); }
  const tulip = (x, z, h, c) => { const q = sub(g, x, 0, z); const st2 = std(0x3a8a2a);
    mesh(new THREE.CylinderGeometry(1.1, 1.4, h, 10), st2, 0, h / 2, 0, q);
    for (const s of [-1, 1]) { const l = mesh(box(5, h * 0.45, 0.5), st2, s * 2.6, h * 0.22, 0, q); l.rotation.z = -s * 0.25; }
    const pm = std(c, { roughness: 0.55 }); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2, p = mesh(new THREE.SphereGeometry(5, 14, 10), pm, Math.cos(a) * 3.4, h + 4.5, Math.sin(a) * 3.4, q); p.scale.set(0.75, 1.7, 0.75); p.rotation.z = Math.cos(a) * 0.2; p.rotation.x = -Math.sin(a) * 0.2; }
    mesh(new THREE.SphereGeometry(4.2, 14, 10), std(0xf2d24a), 0, h + 2.4, 0, q).scale.y = 0.6; };
  [[-34, -30, 70, 0xe8302a], [10, -46, 82, 0xf2c41a], [40, -24, 64, 0xe85a9a], [-60, 4, 58, 0xff7a2a], [62, 10, 74, 0xe8302a], [-12, -78, 90, 0x9a5ae8], [-88, -46, 76, 0xf2c41a], [86, -54, 66, 0xe85a9a]].forEach(([x, z, h, c]) => tulip(x, z, h, c));
  for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + (k - 3) * 0.5; houseAt(g, Math.cos(a) * 40, Math.sin(a) * 40, -a - Math.PI / 2, 0.7, k + 1); }
  // the lawn: short grass, a sprinkler, a fence and the SOLD sign
  const L0 = 320;
  flat(g, 500, 600, std(0x6aba4a, { roughness: 1 }), L0, 0.05, -100);
  for (let i = 0; i < 300; i++) blade(L0 + (rnd() - 0.5) * 460, -100 + (rnd() - 0.5) * 560, 3 + rnd() * 5, 0.8);
  const spr = sub(g, L0 + 40, 0, -120); mesh(new THREE.CylinderGeometry(6, 9, 40, 16), std(0x8a8e94, { metalness: 0.7, roughness: 0.3 }), 0, 20, 0, spr); mesh(new THREE.CylinderGeometry(10, 10, 6, 16), std(0x2a9a4a), 0, 42, 0, spr);
  for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; const j = mesh(new THREE.CylinderGeometry(0.4, 1.4, 120, 6, 1, true), std(0xbfe8ff, { transparent: true, opacity: 0.25, depthWrite: false }), Math.cos(a) * 40, 80, Math.sin(a) * 40, spr, false); j.rotation.z = Math.cos(a) * 0.7; j.rotation.x = -Math.sin(a) * 0.7; }
  CITY_SHOT.sprinkler = spr;
  for (let k = 0; k < 18; k++) { const x = L0 - 220 + k * 26; mesh(box(22, 180, 4), std(0xf4f0e8, { roughness: 0.8 }), x, 90, -400, g); const tp = mesh(new THREE.ConeGeometry(15.6, 18, 4), std(0xf4f0e8), x, 189, -400, g); tp.rotation.y = Math.PI / 4; tp.scale.z = 0.25; }
  for (const y of [40, 140]) mesh(box(480, 10, 3), std(0xe0dcd4), L0, y, -402, g);
  const sold = sub(g, L0 - 70, 0, -330); mesh(box(4, 140, 4), std(0xf4f4f4), 0, 70, 0, sold); const sb = mesh(new THREE.PlaneGeometry(70, 40), std(0xffffff, { map: label("SOLD", 512, 300, "#c0392b", "#ffffff", "900 170px Arial Black") }), 0, 110, 2.1, sold, false); mesh(box(72, 42, 1.5), std(0xc0392b), 0, 110, 1.2, sold);
  // the porch: three giant steps and a giant door
  const P0 = -360, wd = std(0x9a6a40, { roughness: 0.8 });
  for (let k = 0; k < 3; k++) mesh(box(260, 30, 60), wd, P0, 15 + k * 30, -40 - k * 60, g);
  mesh(box(320, 400, 20), std(0xe8dcc8), P0, 290, -230, g); mesh(box(120, 230, 6), std(0x3a6a8a), P0, 205, -218, g); mesh(new THREE.SphereGeometry(6, 14, 10), std(0xd8b040, { metalness: 0.8, roughness: 0.3 }), P0 + 40, 200, -213, g);
  mesh(box(140, 10, 10), std(0xf4f4f4), P0, 325, -217, g);
  // the windowsill in the new house: our town in a flower pot
  const S0 = 1200, sill = sub(g, S0, 0, 0);
  mesh(box(600, 30, 140), std(0xf4f0e8), 0, -24, -20, sill); mesh(box(600, 500, 10), std(0xd8c8a8), 0, 200, -200, sill);
  mesh(box(420, 340, 6), std(0xbfe6ff, { emissive: 0x9ad0ff, emissiveIntensity: 0.5 }), 0, 220, -194, sill, false); mesh(box(10, 340, 10), std(0xffffff), 0, 220, -190, sill); mesh(box(420, 10, 10), std(0xffffff), 0, 220, -190, sill);
  const pot = mesh(new THREE.CylinderGeometry(58, 46, 60, 32), std(0xc8643a, { roughness: 0.9 }), 0, -9, -20, sill); mesh(new THREE.TorusGeometry(58, 4, 8, 40), std(0xb8582e), 0, 21, -20, sill).rotation.x = Math.PI / 2;
  mesh(new THREE.CircleGeometry(56, 32), std(0x4a3020, { roughness: 1 }), 0, 21.2, -20, sill, false).rotation.x = -Math.PI / 2;
  const potTown = sub(sill, 0, 21.25, -20); for (let k = 0; k < 4; k++) { const a = -Math.PI / 2 + (k - 1.5) * 0.7; houseAt(potTown, Math.cos(a) * 34, Math.sin(a) * 34, -a - Math.PI / 2, 0.6, k + 1); }
  CITY_VIEW.garden = { c: [0, 40, -30], r: 190, h: 110, yaw: 0.45 };
  cityStage("garden", "garden", { at: [0, 14], box: { x: [-14, 14], z: [-4, 10] }, extraZ: -4 });
  cityStage("lawn", "garden", { at: [L0, 40], box: { x: [-14, 14], z: [-4, 10] } });
  cityStage("porch", "garden", { at: [P0, 30], box: { x: [-14, 14], z: [-4, 10] }, giant: [0, -60, -175], giantScale: 40 });
  cityStage("porchtop", "garden", { at: [P0, -150], ground: 90, box: { x: [-14, 14], z: [-4, 10] }, giant: [10, -100, -40], giantScale: 40 });
  cityStage("sill", "garden", { at: [S0, 0], ground: 21.3, box: { x: [-14, 14], z: [-6, 10] }, giant: [0, -150, -150], giantScale: 40 });
}
// ---------- 6. a town on the back of a sleeping dragon
{
  const g = placeGroup("dragon", 15), D = sub(g, 0, 0, 0); CITY_SHOT.dragon = D;
  const scale = canvasTex(256, 256, (x) => { x.fillStyle = "#3f8a4a"; x.fillRect(0, 0, 256, 256); for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) { x.fillStyle = pick(["#4a9a52", "#3a7a42", "#52a85a"]); x.beginPath(); x.arc(i * 32 + (j % 2) * 16, j * 30, 15, 0, Math.PI); x.fill(); } }, [14, 6]);
  const skin = std(0xffffff, { map: scale, roughness: 0.75 }), belly = std(0xd8c070, { roughness: 0.8 }), horn = std(0xf0e6c8);
  const body = mesh(new THREE.SphereGeometry(1, 40, 24), skin, 0, -14, 0, D); body.scale.set(150, 54, 80);
  mesh(new THREE.CylinderGeometry(52, 56, 8, 40), std(0x5aa04a, { roughness: 0.9 }), -10, 36, 10, D);
  for (let k = 0; k < 14; k++) { const x = -150 + k * 22, h = 18 + Math.sin(k / 13 * Math.PI) * 18, sp = mesh(new THREE.ConeGeometry(7, h, 6), horn, x, 34 + Math.sin(k / 13 * Math.PI) * 8 + h / 2 - 6, -52, D); sp.rotation.x = -0.25; }
  const neck = mesh(new THREE.CylinderGeometry(18, 28, 90, 18), skin, 160, 20, 20, D); neck.rotation.z = -1.05;
  const head = sub(D, 220, 40, 30); CITY_SHOT.dragonHead = head;
  mesh(rbox(64, 34, 44, 8), skin, 0, 0, 0, head); mesh(rbox(40, 20, 34, 6), skin, 40, -6, 0, head); mesh(rbox(40, 6, 32, 3), belly, 40, -16, 0, head);
  for (const z of [-8, 8]) mesh(new THREE.CylinderGeometry(2.6, 2.6, 2, 10), std(0x1a2a1a), 60, 3, z, head).rotation.z = Math.PI / 2;
  for (const z of [-14, 14]) { const h2 = mesh(new THREE.ConeGeometry(5, 30, 8), horn, -20, 26, z, head); h2.rotation.z = 0.9; }
  const eye = sub(head, 12, 8, 22.2); mesh(new THREE.SphereGeometry(8, 24, 16), std(0xf2c41a, { emissive: 0xc89a10, emissiveIntensity: 0.6 }), 0, 0, 0, eye).scale.z = 0.4;
  mesh(box(2.4, 12, 1), std(0x111111), 0, 0, 3.3, eye, false);
  const lid = mesh(new THREE.SphereGeometry(8.6, 24, 16, 0, Math.PI * 2, 0, Math.PI), skin, 0, 0, 0.2, eye); lid.scale.z = 0.5; lid.rotation.x = -Math.PI / 2; CITY_SHOT.dragonLid = lid;
  const tail = []; for (let k = 0; k < 10; k++) tail.push(mesh(new THREE.SphereGeometry(26 - k * 2.2, 16, 12), skin, -150 - k * 24, -6 - k * 2, 30 + Math.sin(k * 0.7) * 30, D));
  for (const [x, z] of [[-90, 70], [90, 70], [-90, -70], [90, -70]]) mesh(new THREE.CylinderGeometry(16, 20, 40, 12), skin, x, -20, z, D);
  const wings = [];
  for (const s of [-1, 1]) { const w = sub(D, 10, 40, s * 70); const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(180, 40); sh.lineTo(160, 10); sh.lineTo(120, 30); sh.lineTo(100, -5); sh.lineTo(60, 20); sh.lineTo(0, 0);
    const m = mesh(new THREE.ShapeGeometry(sh), std(0x2f6a3a, { side: THREE.DoubleSide, roughness: 0.8 }), 0, 0, 0, w, false); m.rotation.y = s > 0 ? -Math.PI / 2 : Math.PI / 2; w.userData.s = s; w.visible = false; wings.push(w); }
  CITY_SHOT.wings = wings;
  for (let k = 0; k < 8; k++) { const a = Math.PI * 0.55 + k * 0.28; houseAt(D, -10 + Math.cos(a) * 36, Math.sin(a) * 36 + 6, -a - Math.PI / 2, 0.7, k + 1, 40); }
  const spring = mesh(new THREE.CylinderGeometry(8, 8, 0.6, 24), std(0x6ad8e8, { roughness: 0.1, emissive: 0x2a8a9a, emissiveIntensity: 0.3 }), 26, 40.1, 26, D, false);
  for (let k = 0; k < 6; k++) puff(D, 22 + k * 2, 46 + k * 3, 24, 2);
  const land = sub(g, 0, -40, 0); flat(land, 4000, 4000, std(0x6a9a4a, { roughness: 1 }), 0, 0, 0);
  const pl = []; for (let i = 0; i < 400; i++) { const a = rnd() * Math.PI * 2, r = 280 + rnd() * 900; pl.push([Math.cos(a) * r, Math.sin(a) * r, 4 + rnd() * 4]); } pines(pl, land); CITY_SHOT.dragonLand = land;
  const sea = sub(g, 0, -700, 0); flat(sea, 8000, 8000, std(0x2a78b0, { roughness: 0.2, metalness: 0.2 }), 0, 0, 0); for (let i = 0; i < 60; i++) { const a = rnd() * Math.PI * 2, r = 200 + rnd() * 1200; puff(g, Math.cos(a) * r, -120 + rnd() * 80, Math.sin(a) * r, 20 + rnd() * 20); }
  sea.visible = false; CITY_SHOT.dragonSea = sea;
  const friend = sub(g, -260, -40, -620); CITY_SHOT.dragonFriend = friend; friend.visible = false;
  const fskin = std(0xffffff, { map: scale, roughness: 0.75, color: 0x8a9ae8 });
  mesh(new THREE.SphereGeometry(1, 32, 20), std(0x7a8a6a, { roughness: 1, flatShading: true }), 0, 0, 0, friend).scale.set(380, 260, 260);
  const fh = sub(friend, 250, 140, 220); mesh(rbox(120, 64, 80, 14), fskin, 0, 0, 0, fh); mesh(rbox(70, 34, 60, 10), fskin, 80, -12, 0, fh);
  const fe = sub(fh, 26, 14, 40.5); mesh(new THREE.SphereGeometry(14, 24, 16), std(0xf2c41a, { emissive: 0xc89a10, emissiveIntensity: 0.6 }), 0, 0, 0, fe).scale.z = 0.4; mesh(box(4, 20, 1), std(0x111111), 0, 0, 5.8, fe, false);
  for (const z of [-24, 24]) { const h2 = mesh(new THREE.ConeGeometry(9, 54, 8), horn, -40, 48, z, fh); h2.rotation.z = 0.9; }
  CITY_TICK.push((t, sh) => { const fly = !!sh.fly; wings.forEach((w) => { w.visible = !!sh.wings || fly; w.rotation.x = w.userData.s * (0.3 + 0.5 * Math.sin(t * 3)); }); });
  CITY_VIEW.dragon = { c: [60, 20, 0], r: 420, h: 170, yaw: 0.75 };
  cityStage("dragon", "dragon", { at: [-10, 26], ground: 40, box: { x: [-14, 14], z: [-4, 10] }, extraZ: -4 });
  { const ledge = mesh(new THREE.CylinderGeometry(14, 10, 60, 9), std(0x7a7a72, { roughness: 1, flatShading: true }), 228, 10, 96, D); }
  cityStage("dragonhead", "dragon", { at: [228, 96], ground: 40, box: { x: [-8, 8], z: [-4, 8] } });
}
// ---------- 7. a whole town built on a train that never stops
const WAGON = (par, x, kind) => {
  const q = sub(par, x, 0, 0), deck = std(0x6a4a30), iron = std(0x2a2c30, { metalness: 0.6, roughness: 0.4 });
  mesh(box(40, 1.4, 16), deck, 0, 3.6, 0, q); mesh(box(40, 1.6, 15), iron, 0, 2.2, 0, q);
  for (const wx of [-14, -9, 9, 14]) for (const wz of [-6, 6]) { const w = mesh(new THREE.CylinderGeometry(1.6, 1.6, 1, 14), iron, wx, 1.6, wz, q); w.rotation.x = Math.PI / 2; w.userData.wheel = 1; }
  const top = sub(q, 0, 4.3, 0);
  if (kind === "park") { flat(top, 40, 16, std(0x5aa04a), 0, 0.02, 0); tree(0, -3, 1.0, top); benchAt(top, -10, -3, 0); }
  else if (kind === "bakery" || kind === "school" || kind === "hall") { const c = kind === "school" ? 0xb85a3a : kind === "hall" ? 0xe8e0d0 : 0xf2c4a0;
    mesh(box(22, 11, 9), std(c), 0, 5.5, -3, top); mesh(new THREE.PlaneGeometry(14, 2.4), std(0xffffff, { map: label(kind === "hall" ? "TOWN HALL" : kind.toUpperCase(), 512, 90, "#2a2a30", "#ffe9a8", "900 64px Arial Black") }), 0, 9, 1.55, top, false);
    for (const sx of [-6, 6]) mesh(box(4, 4, 0.3), glassLit, sx, 4.5, 1.55, top, false); mesh(box(3, 5.5, 0.3), std(0x5a3a2a), 0, 2.75, 1.56, top, false); }
  else if (kind === "house") { houseAt(top, -8, 0, 0, 0.55, Math.floor(x) & 7); houseAt(top, 10, 0, 0, 0.55, (Math.floor(x) + 3) & 7); }
  else if (kind === "engine") { const red = std(0xb8322c, { roughness: 0.5 }), blk = std(0x1a1a1e, { metalness: 0.5, roughness: 0.4 });
    const boiler = mesh(new THREE.CylinderGeometry(6, 6, 30, 24), blk, 4, 7, 0, top); boiler.rotation.z = Math.PI / 2; mesh(new THREE.CylinderGeometry(6.2, 6.2, 1, 24), std(0xd8b040, { metalness: 0.8 }), 4, 7, 0, top).rotation.z = Math.PI / 2;
    mesh(new THREE.CylinderGeometry(2, 2.6, 8, 14), blk, 14, 16, 0, top); mesh(box(12, 14, 15), red, -14, 7, 0, top); mesh(box(13, 1, 16), blk, -14, 14.5, 0, top);
    for (const z of [-7.55, 7.55]) mesh(box(6, 5, 0.2), glassLit, -14, 9, z, top, false); mesh(new THREE.CircleGeometry(2.4, 20), std(0xfff4c0, { emissive: 0xffe080, emissiveIntensity: 2 }), 19.05, 7, 0, top, false).rotation.y = Math.PI / 2;
    const cow = mesh(new THREE.ConeGeometry(7, 7, 4), red, 23, 1, 0, q); cow.rotation.z = -Math.PI / 2; cow.rotation.x = Math.PI / 4; }
  return q;
};
function railsAt(par, len) { const iron = std(0x5a5a5e, { metalness: 0.7, roughness: 0.4 }); for (const z of [-5.5, 5.5]) mesh(box(len, 0.5, 0.6), iron, 0, 0.6, z, par); }
{
  const g = placeGroup("train", 16);
  const sand = canvasTex(256, 256, (x) => { x.fillStyle = "#e0b878"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 400; i++) { x.fillStyle = pick(["#d4a868", "#e8c48a", "#c89a5a"]); x.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 6, 2); } }, [40, 40]);
  flat(g, 4000, 4000, std(0xffffff, { map: sand, roughness: 1 }), 0, 0, 0); CITY_SHOT.trainSand = sand;
  const sl = canvasTex(64, 64, (x) => { x.fillStyle = "#6a4a30"; x.fillRect(0, 0, 64, 64); x.fillStyle = "#c8a070"; x.fillRect(0, 0, 18, 64); }, [400, 1]);
  flat(g, 2400, 14, std(0xffffff, { map: sl }), 0, 0.1, 0); CITY_SHOT.trainSleepers = sl; railsAt(g, 2400);
  const MOV = []; for (let i = 0; i < 70; i++) { const q = sub(g, 0, 0, (rnd() < 0.5 ? -1 : 1) * (24 + rnd() * 200)); q.userData.x0 = rnd() * 1600;
    if (i % 3) { mesh(new THREE.CylinderGeometry(1.6, 1.8, 12, 8), std(0x4a8a3a), 0, 6, 0, q); for (const s of [-1, 1]) { mesh(new THREE.CylinderGeometry(1, 1, 6, 8), std(0x4a8a3a), s * 3, 8, 0, q).rotation.z = Math.PI / 2; mesh(new THREE.CylinderGeometry(1, 1, 5, 8), std(0x4a8a3a), s * 5.5, 10, 0, q); } }
    else { mesh(box(0.8, 16, 0.8), std(0x6a4a30), 0, 8, 0, q); mesh(box(5, 0.5, 0.5), std(0x6a4a30), 0, 15, 0, q); } MOV.push(q); }
  for (let i = 0; i < 24; i++) { const a = rnd() * Math.PI * 2, r = 900 + rnd() * 500; const m = mesh(new THREE.ConeGeometry(160 + rnd() * 120, 120 + rnd() * 160, 6), std(pick([0xc88a5a, 0xb87a4a, 0xd89a6a]), { flatShading: true }), Math.cos(a) * r, 60, Math.sin(a) * r, g, false); }
  const T = sub(g, 0, 0, 0); CITY_SHOT.trainWagons = T;
  ["caboose", "house", "park", "house", "hall", "school", "house", "bakery", "engine"].forEach((k, i) => WAGON(T, -176 + i * 44, k));
  CITY_TICK.push((t, sh) => { const v = sh.speed ?? 30, d = t * v; sand.offset.x = d / 100; sl.offset.x = d / 6;
    MOV.forEach((q) => { q.position.x = 800 - ((q.userData.x0 + d) % 1600); });
    T.traverse((o) => { if (o.userData.wheel) o.rotation.y = d / 1.6; }); T.position.y = 0.08 * Math.sin(t * 9); });
  CITY_VIEW.train = { c: [0, 6, 0], r: 230, h: 70, yaw: 0.9 };
  cityStage("train", "train", { at: [-132, 1], ground: 4.35, box: { x: [-16, 16], z: [-4, 6] } });
  cityStage("trainpark", "train", { at: [-88, 2], ground: 4.35, box: { x: [-16, 16], z: [-4, 6] } });
  cityStage("traingap", "train", { at: [62, 2], ground: 4.35, box: { x: [-18, 18], z: [-4, 6] } });
}
{
  const g = placeGroup("beach", 17);
  flat(g, 3000, 3000, std(0xe8d0a0, { roughness: 1 }), 0, 0, 200);
  const sea = mesh(new THREE.PlaneGeometry(3000, 1400), std(0x2a8ac0, { roughness: 0.15, metalness: 0.2 }), 0, 0.15, -760, g, false); sea.rotation.x = -Math.PI / 2;
  const foam = []; for (let k = 0; k < 4; k++) { const f = mesh(new THREE.PlaneGeometry(3000, 2), std(0xffffff, { transparent: true, opacity: 0.7 }), 0, 0.2, -62 - k * 7, g, false); f.rotation.x = -Math.PI / 2; foam.push(f); }
  CITY_TICK.push((t) => foam.forEach((f, k) => { f.position.z = -62 - k * 7 + 3 * Math.sin(t * 1.4 + k); f.material.opacity = 0.4 + 0.3 * Math.sin(t * 1.4 + k); }));
  const tr = sub(g, -40, 0, 26, 0.35); railsAt(tr, 300); ["house", "school", "bakery", "engine"].forEach((k, i) => WAGON(tr, -60 + i * 44, k)); tr.rotation.y = 0.3;
  for (const [x, z] of [[40, -20], [-70, -10], [80, 10]]) { mesh(new THREE.CylinderGeometry(0.7, 1, 20, 8), std(0x8a6a3a), x, 10, z, g); for (let k = 0; k < 6; k++) { const l = mesh(box(9, 0.3, 2.4), std(0x3a9a3a), x + Math.cos(k) * 3.8, 20, z + Math.sin(k) * 3.8, g); l.rotation.y = k; l.rotation.z = 0.45; } }
  CITY_VIEW.beach = { c: [0, 4, -20], r: 140, h: 40, yaw: 0.7 };
  cityStage("beach", "beach", { at: [0, -30], box: { x: [-16, 16], z: [-6, 10] } });
}
// ---------- 8. the ice town (and the summer town under the ice)
function iceTown(g, summer) {
  const ice = summer ? null : std(0x8ad0f4, { transparent: true, opacity: 0.85, roughness: 0.08, metalness: 0.15, emissive: 0x3a90c8, emissiveIntensity: 0.18 });
  flat(g, 3000, 3000, std(summer ? 0x5aa64a : 0xdfeefa, { roughness: summer ? 1 : 0.6 }), 0, 0, 0);
  flat(g, 60, 220, std(summer ? 0xc8c0b0 : 0xd8ecfa, { roughness: summer ? 0.9 : 0.2, metalness: summer ? 0 : 0.2 }), 0, 0.04, -40);
  const homes = [];
  for (let k = 0; k < 10; k++) { const side = k < 5 ? -1 : 1, z = 30 - (k % 5) * 30, x = side * 42;
    if (summer) homes.push(houseAt(g, x, z, side * Math.PI / 2, 0.9, k + 1));
    else { const q = sub(g, x, 0, z, side * Math.PI / 2, 0.9); mesh(box(16, 10, 12), ice, 0, 5, -6, q); const r = gable(16, 12, 6, ice); r.position.set(0, 10, -6); q.add(r);
      mesh(box(3, 5.6, 0.4), std(0x8ac8f0, { transparent: true, opacity: 0.9 }), 0, 2.8, 0.1, q); for (const sx of [-4.5, 4.5]) mesh(box(2.6, 2.6, 0.3), std(0xe8f8ff, { emissive: 0xbfe8ff, emissiveIntensity: 0.5 }), sx, 6, 0.1, q, false);
      for (let i = 0; i < 9; i++) mesh(new THREE.ConeGeometry(0.3, 1.6 + rnd() * 1.4, 6), ice, -8 + i * 2, 9.2, 0.6, q, false).rotation.x = Math.PI; homes.push(q); } }
  CITY_SHOT[summer ? "summerHomes" : "iceHomes"] = homes;
  const cm = summer ? std(0xb8b0a4, { roughness: 0.9 }) : ice, roofM = summer ? std(0xc0392b) : std(0xe8f8ff, { transparent: true, opacity: 0.9, roughness: 0.05 });
  const cs = sub(g, 0, 0, -170); mesh(box(70, 34, 30), cm, 0, 17, 0, cs);
  for (const [x, z, h] of [[-38, 10, 60], [38, 10, 60], [-38, -14, 54], [38, -14, 54], [0, -6, 84]]) { mesh(new THREE.CylinderGeometry(7, 8, h, 16), cm, x, h / 2, z, cs); mesh(new THREE.ConeGeometry(9, 22, 16), roofM, x, h + 11, z, cs); }
  mesh(box(14, 20, 1), summer ? std(0x5a3a2a) : std(0x8ac8f0, { transparent: true, opacity: 0.9 }), 0, 10, 15.1, cs);
  if (summer) { fountainAt(g, 0, -20, 7); for (let i = 0; i < 26; i++) tree((rnd() < 0.5 ? -1 : 1) * (62 + rnd() * 40), 60 - rnd() * 220, 0.8 + rnd() * 0.4, g);
    for (let i = 0; i < 160; i++) { const f = mesh(new THREE.SphereGeometry(0.5, 8, 6), std(pick([0xe8302a, 0xf2c41a, 0xe85a9a, 0xffffff, 0x9a5ae8])), (rnd() - 0.5) * 160, 0.5, 60 - rnd() * 200, g, false); } }
  else { const f = sub(g, 0, 0, -20); mesh(new THREE.CylinderGeometry(7, 7.6, 2, 24), ice, 0, 1, 0, f); mesh(new THREE.CylinderGeometry(1, 1.4, 7, 12), ice, 0, 4.5, 0, f); mesh(new THREE.ConeGeometry(3.4, 4, 16), ice, 0, 9, 0, f);
    for (let i = 0; i < 12; i++) mesh(new THREE.ConeGeometry(0.4, 3, 6), ice, Math.cos(i) * 3, 6.4, Math.sin(i) * 3, f, false).rotation.x = Math.PI;
    const pl = []; for (let i = 0; i < 160; i++) pl.push([(rnd() < 0.5 ? -1 : 1) * (62 + rnd() * 300), 60 - rnd() * 500, 1.4 + rnd() * 1.6]); pines(pl, g);
    const snow = std(0xffffff); for (const [x, z] of [[-14, 30], [16, 20], [-20, -60], [22, -90]]) { mesh(new THREE.SphereGeometry(2, 12, 8), snow, x, 2, z, g); mesh(new THREE.SphereGeometry(1.4, 12, 8), snow, x, 4.8, z, g); mesh(new THREE.SphereGeometry(1, 12, 8), snow, x, 6.9, z, g); } }
  for (let k = 0; k < 6; k++) lamp(k < 3 ? -24 : 24, 30 - (k % 3) * 50, k < 3 ? Math.PI / 2 : -Math.PI / 2, g, 0);
}
{
  const g = placeGroup("ice", 18); iceTown(g, false);
  const drips = []; for (let i = 0; i < 80; i++) { const d = mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.2, 4), std(0x9ad8ff, { transparent: true, opacity: 0.8 }), 0, 0, 0, g, false); d.userData = { x: (rnd() < 0.5 ? -1 : 1) * (35 + rnd() * 12), z: 30 - rnd() * 130, ph: rnd() }; d.visible = false; drips.push(d); }
  CITY_TICK.push((t, sh) => drips.forEach((d) => { d.visible = !!sh.drip; if (!d.visible) return; const p = (t * 0.8 + d.userData.ph) % 1; d.position.set(d.userData.x, 12 * (1 - p), d.userData.z); }));
  CITY_VIEW.ice = { c: [0, 20, -60], r: 220, h: 90, yaw: 0.5 };
  cityStage("ice", "ice", { at: [0, 20], box: { x: [-14, 14], z: [-4, 10] }, extraZ: -4, sky: "ice" });
  cityStage("icehouse", "ice", { at: [-30, 0], yaw: Math.PI / 2, box: { x: [-10, 10], z: [-3, 8] }, sky: "ice" });
  cityStage("icecastle", "ice", { at: [0, -130], box: { x: [-14, 14], z: [-4, 10] }, sky: "ice" });
}
{
  const g = placeGroup("summer", 19); iceTown(g, true);
  CITY_VIEW.summer = { c: [0, 20, -60], r: 220, h: 90, yaw: 0.5 };
  cityStage("summer", "summer", { at: [0, 20], box: { x: [-14, 14], z: [-4, 10] }, extraZ: -4 });
  cityStage("summerhouse", "summer", { at: [-30, 0], yaw: Math.PI / 2, box: { x: [-10, 10], z: [-3, 8] } });
}
// ---------- 9. the lake town and the town under the water
{
  const g = placeGroup("mirror", 20), R = 80;
  const ground = mesh(new THREE.RingGeometry(R, 1800, 64, 1), std(0x5a9a44, { roughness: 1 }), 0, 0, 0, g, false); ground.rotation.x = -Math.PI / 2;
  mesh(new THREE.CylinderGeometry(R, R, 120, 64, 1, true), std(0x6aa8d8, { side: THREE.BackSide }), 0, -60, 0, g, false); { const up = new THREE.DirectionalLight(0xffffff, 1.4); up.position.set(0, -100, 0); g.add(up); up.target.position.set(0, 0, 0); g.add(up.target); }
  flat(g, 2 * R, 2 * R, std(0x8ac8f0), 0, -118, 0);
  const town = sub(g, 0, 0, 0);
  for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2 + 0.26; houseAt(town, Math.cos(a) * (R + 14), Math.sin(a) * (R + 14), -a - Math.PI / 2, 0.85, k); }
  for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2; tree(Math.cos(a) * (R + 34), Math.sin(a) * (R + 34), 1.1, town); }
  const bell = sub(town, 0, 0, R + 34, Math.PI); mesh(box(8, 26, 8), std(0xe8dcc8), 0, 13, 0, bell); mesh(box(10, 1, 10), std(0x6a4a3a), 0, 26.5, 0, bell);
  for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) mesh(box(0.8, 8, 0.8), std(0xe8dcc8), x, 30.5, z, bell); mesh(new THREE.ConeGeometry(7.5, 8, 4), std(0x8a3a2a), 0, 38.5, 0, bell).rotation.y = Math.PI / 4;
  const bl = mesh(new THREE.CylinderGeometry(1.2, 2.6, 3.4, 16, 1, true), std(0xd8a030, { metalness: 0.8, roughness: 0.3, side: THREE.DoubleSide }), 0, 30, 0, bell); CITY_SHOT.bell = bl;
  const dock = sub(g, 0, 0, R - 28); mesh(box(8, 0.6, 40), std(0x9a7a50), 0, 0.5, 0, dock); for (let k = 0; k < 6; k++) for (const s of [-1, 1]) mesh(new THREE.CylinderGeometry(0.4, 0.4, 6, 8), std(0x6a4a30), s * 3.6, -2, -18 + k * 7, dock);
  const mir = town.clone(); mir.scale.set(0.8, -1, 0.8); g.add(mir); const dmir = dock.clone(); dmir.scale.y = -1; g.add(dmir);
  const water = mesh(new THREE.CircleGeometry(R, 64), std(0x3a8ac0, { transparent: true, opacity: 0.3, roughness: 0.02, metalness: 0.4 }), 0, 0.02, 0, g, false); water.rotation.x = -Math.PI / 2; water.renderOrder = 2;
  const dark = mesh(new THREE.CircleGeometry(R, 64), new THREE.MeshBasicMaterial({ color: 0x020408, transparent: true, opacity: 0, depthWrite: false }), 0, -0.4, 0, g, false); dark.rotation.x = -Math.PI / 2; CITY_SHOT.mirrorDark = dark;
  CITY_VIEW.mirror = { c: [0, 10, 0], r: 200, h: 90, yaw: 0.5 };
  cityStage("mirror", "mirror", { at: [0, R - 46], ground: 0.8, yaw: Math.PI, box: { x: [-3.5, 3.5], z: [-3, 14] } });
  cityStage("lakeside", "mirror", { at: [0, R + 4], yaw: Math.PI, box: { x: [-9, 9], z: [-3, 6] } });
  cityStage("belltower", "mirror", { at: [0, R + 20], yaw: Math.PI, box: { x: [-6, 6], z: [-3, 6] } });
}
// ---------- 10. Gear City: a town of robots
{
  const g = placeGroup("robot", 21);
  const plate = canvasTex(256, 256, (x) => { x.fillStyle = "#4a4e58"; x.fillRect(0, 0, 256, 256); x.strokeStyle = "#2e3138"; x.lineWidth = 4; for (let i = 0; i <= 4; i++) { x.strokeRect(0, 0, 256, i * 64); x.strokeRect(0, 0, i * 64, 256); }
    x.fillStyle = "#6a6e78"; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (const [dx, dy] of [[6, 6], [58, 6], [6, 58], [58, 58]]) { x.beginPath(); x.arc(i * 64 + dx, j * 64 + dy, 2.5, 0, 7); x.fill(); } }, [80, 80]);
  flat(g, 2400, 2400, std(0xffffff, { map: plate, roughness: 0.55, metalness: 0.5 }), 0, 0, 0);
  for (const x of [-12, 12]) mesh(box(0.5, 0.05, 300), std(0x3af0ff, { emissive: 0x3af0ff, emissiveIntensity: 2 }), x, 0.06, -60, g, false);
  const steel = [std(0x5a606c, { metalness: 0.6, roughness: 0.4 }), std(0x3a3e48, { metalness: 0.6, roughness: 0.4 }), std(0x6a5a5a, { metalness: 0.6, roughness: 0.45 })];
  const neon = [0x3af0ff, 0xff4ad8, 0xb8ff3a, 0xffb83a];
  for (let k = 0; k < 14; k++) { const side = k < 7 ? -1 : 1, z = 30 - (k % 7) * 34, h = 30 + rnd() * 50, x = side * (34 + rnd() * 6), c = neon[k % 4];
    mesh(box(22, h, 22), pick(steel), x, h / 2, z, g);
    for (const yy of [h * 0.33, h * 0.66, h]) mesh(box(22.4, 0.5, 22.4), std(c, { emissive: c, emissiveIntensity: 1.6 }), x, yy, z, g, false);
    for (let wy = 6; wy < h - 4; wy += 7) mesh(box(0.3, 3, 14), std(0x1a1a24, { emissive: c, emissiveIntensity: 0.25 }), x - side * 11.05, wy, z, g, false);
    mesh(new THREE.CylinderGeometry(1, 1, h, 10), std(0xb87333, { metalness: 0.8, roughness: 0.3 }), x - side * 11.8, h / 2, z + 9, g);
    if (k % 2) gear(g, x - side * 11.4, h * 0.5, z - 4, 4, 0x9aa0a8, side * Math.PI / 2);
    mesh(new THREE.CylinderGeometry(0.2, 0.2, 10, 6), std(0xaaaaaa), x, h + 5, z, g); mesh(new THREE.SphereGeometry(0.6, 8, 6), std(0xff2020, { emissive: 0xff0000, emissiveIntensity: 2 }), x, h + 10, z, g, false); }
  const chg = sub(g, 0, 0, -120); mesh(box(60, 1.4, 20), std(0x2a2e36, { metalness: 0.5 }), 0, 16, 0, chg);
  for (const x of [-28, 28]) mesh(box(1.4, 16, 1.4), std(0x2a2e36), x, 8, 0, chg);
  mesh(new THREE.PlaneGeometry(26, 6), std(0xffffff, { map: label("⚡ CHARGING", 512, 120, "#0a2a14", "#7aff6a", "900 72px Arial Black"), emissive: 0x3aff6a, emissiveIntensity: 0.5 }), 0, 19.8, 10.1, chg, false);
  mesh(box(26, 6.2, 0.4), std(0x0a2a14), 0, 19.8, 9.8, chg);
  for (let k = 0; k < 5; k++) { const x = -20 + k * 10, p = sub(chg, x, 0, -4); mesh(rbox(3, 7, 2, 0.3), std(0xdcdcdc), 0, 3.5, 0, p); mesh(box(2, 1.6, 0.2), std(0x3aff6a, { emissive: 0x3aff6a, emissiveIntensity: 2 }), 0, 5.4, 1.05, p, false); }
  for (let k = 0; k < 8; k++) mesh(new THREE.PlaneGeometry(2, 2.6), std(0xffffff, { map: label("▲", 64, 64, "rgba(0,0,0,0)", "#3af0ff", "900 54px Arial"), transparent: true, emissive: 0x3af0ff, emissiveIntensity: 0.6 }), 0, 0.08, 12 + k * 6, chg, false).rotation.x = -Math.PI / 2;
  CITY_VIEW.robot = { c: [0, 20, -50], r: 200, h: 100, yaw: 0.5 };
  cityStage("gear", "robot", { at: [0, 20], box: { x: [-14, 14], z: [-4, 10] }, extraZ: -4, sky: "robot" });
  cityStage("charge", "robot", { at: [0, -100], box: { x: [-16, 16], z: [-4, 12] }, sky: "robot" });
}
// rooms for the fantasy towns
{
  const g = room("vault", 10, std(0xffffff, { map: checkTex("#2a2a30", "#3a3a44") }), 0x2a2430);
  g.children.filter((o) => o.isPointLight).forEach((o) => { o.intensity = 30; o.color.set(0xffd890); });
  for (let j = 0; j < 4; j++) for (let i = 0; i < 12; i++) { const x = -20 + i * 3.6, y = 3 + j * 3.6;
    mesh(new THREE.CircleGeometry(1.4, 24), std(0xffffff, { map: clockTex(`${1 + (i * 7 + j * 3) % 12}:${(i * 13 + j * 17) % 6}0`), emissive: 0xffe0a0, emissiveIntensity: 0.6 }), x, y, -13.9, g, false);
    mesh(new THREE.TorusGeometry(1.45, 0.14, 6, 24), std(0xd8b040, { metalness: 0.8, roughness: 0.3, emissive: 0x6a4a10, emissiveIntensity: 0.4 }), x, y, -13.85, g, false); }
  for (const sx of [-1, 1]) for (let j = 0; j < 3; j++) for (let i = 0; i < 6; i++) { const z = -10 + i * 3.6, y = 3 + j * 4;
    const hg = sub(g, sx * 23.7, y, z, -sx * Math.PI / 2); const gl = std(0xfff0c0, { emissive: 0xffc860, emissiveIntensity: 0.9, transparent: true, opacity: 0.85 });
    mesh(new THREE.ConeGeometry(0.9, 1.4, 12), gl, 0, 0.7, 0, hg).rotation.x = Math.PI; mesh(new THREE.ConeGeometry(0.9, 1.4, 12), gl, 0, -0.7, 0, hg); }
  mesh(rbox(10, 3.2, 5, 0.3), std(0x6a3a1e), 6, 1.6, -6, g); mesh(new THREE.CylinderGeometry(3, 3, 0.4, 24), std(0xd8b040, { metalness: 0.9, roughness: 0.2 }), -12, 6, -14, g).rotation.x = Math.PI / 2;
}
{
  const g = room("cab", 11, std(0xffffff, { map: woodTex("#6a4a30", "#5a3a22") }), 0x7a2a24);
  mesh(new THREE.PlaneGeometry(30, 10), std(0xbfe6ff, { emissive: 0x9ad0ff, emissiveIntensity: 0.6 }), 0, 11, -13.9, g, false);
  for (const x of [-15, 0, 15]) mesh(box(1.2, 11, 0.6), std(0x2a2a2a), x, 11, -13.7, g, false);
  mesh(box(36, 6, 5), std(0x2a2c30, { metalness: 0.6, roughness: 0.4 }), 0, 3, -11, g);
  for (let k = 0; k < 6; k++) { mesh(new THREE.CircleGeometry(1.1, 24), std(0xffffff, { map: clockTex(`${2 + k}:${k % 2 ? "40" : "10"}`) }), -14 + k * 3.2, 5.2, -8.45, g, false); }
  const lev = sub(g, 9, 6, -8.5); CITY_SHOT.brake = lev; mesh(box(0.5, 6, 0.5), std(0x8a8a8a, { metalness: 0.8 }), 0, 3, 0, lev); mesh(new THREE.SphereGeometry(0.9, 14, 10), std(0xd02020), 0, 6.2, 0, lev);
  mesh(new THREE.PlaneGeometry(3.2, 1), std(0xffffff, { map: label("BRAKE", 256, 80, "#d02020", "#ffffff", "900 54px Arial Black") }), 9, 3.8, -8.45, g, false);
  mesh(rbox(5, 2, 5, 0.3), std(0x5a2a2a), -6, 3.2, 2, g); mesh(rbox(5, 5, 1, 0.3), std(0x5a2a2a), -6, 5.5, -0.5, g);
  for (let k = 0; k < 3; k++) mesh(new THREE.CylinderGeometry(0.6, 0.6, 40, 12), std(0xb87333, { metalness: 0.8, roughness: 0.3 }), 0, 15 + k * 1.3, -12.5, g).rotation.z = Math.PI / 2;
}
{
  const g = room("workshop", 12, std(0xffffff, { map: checkTex("#5a5e66", "#4a4e56") }), 0x3a4250);
  mesh(box(16, 0.8, 6), std(0x8a5a32), -12, 4, -11, g); for (const sx of [-1, 1]) mesh(box(0.6, 4, 5), std(0x5a3a22), -12 + sx * 7.4, 2, -11, g);
  mesh(box(18, 9, 0.4), std(0xb08a5a), -12, 9.5, -14, g, false);
  for (let k = 0; k < 6; k++) mesh(box(0.25, 2.6, 0.25), std(0x7a7a7a, { metalness: 0.7 }), -18 + k * 2.4, 9.5, -13.6, g, false);
  const cab = sub(g, 7, 0, -12); mesh(box(12, 12, 6), std(0x8a3a2a, { metalness: 0.3, roughness: 0.5 }), 0, 6, 0, cab);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) { mesh(box(5.4, 2.4, 0.3), std(0xa84a3a), -2.9 + i * 5.8, 1.8 + j * 2.9, 3.05, cab, false); mesh(box(1.6, 0.3, 0.4), std(0xd8d8d8, { metalness: 0.8 }), -2.9 + i * 5.8, 2.2 + j * 2.9, 3.3, cab, false); }
  CITY_SHOT.drawerLabel = std(0xffffff); mesh(new THREE.PlaneGeometry(2.6, 0.8), CITY_SHOT.drawerLabel, -2.9, 7.25, 3.25, cab, false);
  for (let k = 0; k < 3; k++) { const fr = mesh(new THREE.PlaneGeometry(6, 4.4), std(0xffffff, { map: canvasTex(256, 190, (x) => { x.fillStyle = "#1a4a8a"; x.fillRect(0, 0, 256, 190); x.strokeStyle = "#cfe8ff"; x.lineWidth = 3; x.strokeRect(70, 20, 116, 40); x.strokeRect(80, 64, 96, 70); x.strokeRect(54, 64, 22, 60); x.strokeRect(180, 64, 22, 60); x.strokeRect(86, 138, 34, 46); x.strokeRect(136, 138, 34, 46); x.font = "bold 20px Arial"; x.fillStyle = "#cfe8ff"; x.fillText("V" + (k + 9), 10, 30); }) }), -22 + k * 0, 8, -6 + k * 7, g, false); fr.rotation.y = Math.PI / 2; }
  mesh(new THREE.SphereGeometry(0.5, 12, 8), std(0xfff0c0, { emissive: 0xffe0a0, emissiveIntensity: 3 }), 0, 15.5, -2, g, false);
}
// hand props for the fantasy towns
const CITY_HAND = {
  watch: (g) => { mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.16, 20), std(0x2a2a2a), 0, -0.1, 0, g).rotation.x = Math.PI / 2; mesh(new THREE.CircleGeometry(0.36, 20), std(0x6affe0, { emissive: 0x3affd0, emissiveIntensity: 1.5 }), 0, -0.1, 0.09, g, false); },
  trumpet: (g) => { const m = std(0xe8c040, { metalness: 0.9, roughness: 0.2 }); const t = mesh(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 10), m, 0, 0.3, 0.6, g); t.rotation.x = Math.PI / 2; const b = mesh(new THREE.ConeGeometry(0.6, 0.9, 16, 1, true), m, 0, 0.3, 2.0, g); b.rotation.x = -Math.PI / 2; },
  drum: (g) => { mesh(new THREE.CylinderGeometry(0.9, 0.9, 1.1, 18), std(0xd02a2a), 0, -0.3, 0.6, g); mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.1, 18), std(0xf4f4f0), 0, 0.27, 0.6, g); },
  milk: (g) => { mesh(box(0.8, 1.4, 0.8), std(0xffffff), 0, 0.3, 0.2, g); const r = mesh(new THREE.ConeGeometry(0.58, 0.5, 4), std(0x2a7ad8), 0, 1.25, 0.2, g); r.rotation.y = Math.PI / 4; mesh(new THREE.PlaneGeometry(0.6, 0.4), std(0x2a7ad8), 0, 0.3, 0.61, g, false); },
  shovel: (g) => { mesh(box(0.15, 3.6, 0.15), std(0x8a5a32), 0, 0.6, 0, g); const b = mesh(box(0.9, 1.1, 0.12), std(0x9aa0a8, { metalness: 0.7 }), 0, -1.6, 0.1, g); },
  flashlight: (g) => { const f = mesh(new THREE.CylinderGeometry(0.2, 0.26, 1.4, 12), std(0x2a2a2a), 0, 0.1, 0.5, g); f.rotation.x = Math.PI / 2; mesh(new THREE.CircleGeometry(0.24, 12), std(0xfff4c0, { emissive: 0xfff0a0, emissiveIntensity: 3 }), 0, 0.1, 1.21, g, false);
    const beam = mesh(new THREE.ConeGeometry(2.2, 9, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff4c0, transparent: true, opacity: 0.12, depthWrite: false }), 0, 0.1, 5.7, g, false); beam.rotation.x = -Math.PI / 2; },
  wristlight: (g) => { mesh(new THREE.TorusGeometry(0.56, 0.12, 8, 20), std(0x3af0ff, { emissive: 0x3af0ff, emissiveIntensity: 3 }), 0, 0.55, 0, g, false).rotation.x = Math.PI / 2; },
  sandwich: (g) => { mesh(box(1.1, 0.2, 1.1), std(0xe8c890), 0, 0, 0.4, g); mesh(box(1.15, 0.12, 1.15), std(0x5aa04a), 0, 0.15, 0.4, g); mesh(box(1.1, 0.12, 1.1), std(0xd0503a), 0, 0.27, 0.4, g); mesh(box(1.1, 0.2, 1.1), std(0xe8c890), 0, 0.42, 0.4, g); },
  wrench: (g) => { const m = std(0x9aa0a8, { metalness: 0.8, roughness: 0.3 }); mesh(box(0.22, 2, 0.12), m, 0, 0.4, 0, g); mesh(new THREE.TorusGeometry(0.3, 0.12, 6, 12, Math.PI * 1.5), m, 0, 1.55, 0, g); },
  photo: (g) => { const p = mesh(new THREE.PlaneGeometry(1.6, 1.2), std(0xffffff, { map: screenFaceTex("mayor"), side: THREE.DoubleSide }), 0, 0.8, 0.4, g, false); mesh(box(1.75, 1.35, 0.05), std(0xf4f0e8), 0, 0.8, 0.37, g, false); },
};
// scene props for the fantasy towns
{ const p = newProp("parts");   // an open box of spare robot parts
  mesh(box(5, 2, 3.4), std(0x9a7a4a), 0, 3.2, 0, p); mesh(box(5.2, 0.2, 3.6), std(0x8a6a3a), 0, 2.2, 0, p); mesh(new THREE.CylinderGeometry(0.4, 0.6, 2.2, 10), std(0x6a6a6a), 0, 1.1, 0, p);
  const met = std(0xb8c2cc, { metalness: 0.7, roughness: 0.3 });
  mesh(rbox(1, 0.6, 1, 0.14), met, -1.4, 4.4, 0.3, p); for (let k = 0; k < 3; k++) mesh(box(0.22, 0.6, 0.22), met, -1.75 + k * 0.35, 4.9, 0.3, p);
  mesh(new THREE.SphereGeometry(0.5, 12, 8), met, 0.2, 4.4, 0.4, p).scale.x = 0.4;
  mesh(box(1.0, 1.4, 0.6), std(0x3a3a3a), 1.5, 4.5, 0.2, p); mesh(box(0.9, 0.3, 0.62), std(0x6aff6a, { emissive: 0x3aff3a, emissiveIntensity: 1 }), 1.5, 4.9, 0.2, p); }
{ const p = newProp("msg");   // big letters on the ground, the snow or the water (sh.note)
  p.userData.mat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, toneMapped: false, fog: false }); const m = mesh(new THREE.PlaneGeometry(20, 10), p.userData.mat, 0, 0.12, 0, p, false); m.rotation.x = -Math.PI / 2; }
{ const p = newProp("cat"), o = std(0xe8963a, { roughness: 0.8 }), w = std(0xffffff);   // a giant cat (to a tiny person)
  mesh(rbox(80, 34, 34, 8), o, 0, 40, 0, p); for (const [x, z] of [[-30, -12], [-30, 12], [30, -12], [30, 12]]) mesh(rbox(10, 30, 10, 3), o, x, 15, z, p);
  const hd = sub(p, 48, 60, 0); mesh(rbox(34, 30, 32, 8), o, 0, 0, 0, hd); for (const z of [-10, 10]) { const e = mesh(new THREE.ConeGeometry(7, 12, 4), o, 0, 19, z, hd); e.rotation.y = Math.PI / 4; }
  for (const z of [-7, 7]) { mesh(new THREE.SphereGeometry(4, 14, 10), std(0xb8e84a, { emissive: 0x6a8a1a, emissiveIntensity: 0.4 }), 16.5, 4, z, hd).scale.x = 0.4; mesh(box(1, 6, 1.6), std(0x111111), 18, 4, z, hd, false); }
  mesh(new THREE.SphereGeometry(2.4, 10, 8), std(0xe86a8a), 17.5, -3, 0, hd); mesh(rbox(10, 10, 20, 3), w, 13, -8, 0, hd);
  const tl = mesh(new THREE.CylinderGeometry(3, 2, 60, 10), o, -50, 60, 0, p); tl.rotation.z = 0.6; p.rotation.y = 0; }
{ const p = newProp("mower"), red = std(0xd02a2a, { roughness: 0.4 });   // a giant lawnmower
  mesh(rbox(70, 24, 60, 6), red, 0, 26, 0, p); mesh(new THREE.CylinderGeometry(22, 26, 14, 24), std(0x2a2a2a), 0, 44, 0, p);
  for (const [x, z] of [[-30, -32], [30, -32], [-30, 32], [30, 32]]) { const w = mesh(new THREE.CylinderGeometry(14, 14, 8, 20), std(0x1a1a1a), x, 14, z, p); w.rotation.x = Math.PI / 2; }
  for (const z of [-22, 22]) { const h = mesh(box(4, 4, 110), std(0x8a8a8a, { metalness: 0.7 }), -60, 70, z, p); h.rotation.z = 0; h.rotation.x = 0; const hh = mesh(box(4, 110, 4), std(0x8a8a8a, { metalness: 0.7 }), -55, 70, z, p); hh.rotation.z = 0.6; } }
{ const p = newProp("ferris");   // a small big wheel prop
  const s = std(0xf2f2f2, { metalness: 0.4, roughness: 0.4 }), w = sub(p, 0, 18, 0); mesh(new THREE.TorusGeometry(14, 0.4, 8, 48), s, 0, 0, 0, w);
  for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; const sp = mesh(box(28, 0.3, 0.3), s, 0, 0, 0, w); sp.rotation.z = a; mesh(rbox(2.4, 2.4, 2.4, 0.3), std(BRIGHT[k % 6]), Math.cos(a) * 14, Math.sin(a) * 14 - 1.5, 0, w); }
  for (const sx of [-1, 1]) { const l = mesh(box(0.8, 20, 0.8), s, sx * 5, 9, 0, p); l.rotation.z = sx * 0.28; } p.userData.w = w; }
// ================================================================ cities 31-40 (user, 2026-12-21): ten more fantasy towns
// Each one has its own random seed, so the sets before and after stay as they were.
Object.assign(SKIES, {
  shadow: { top: 0x0a0a10, mid: 0x1a1a24, hor: 0x3a3a48, fog: 0x22222c, fogN: 60, fogF: 520, stars: false },
  candy: { top: 0xe86a3a, mid: 0xf4a05a, hor: 0xffd08a, fog: 0xf6b07a, fogN: 300, fogF: 2600 },
  party: { top: 0xf2d8c8, mid: 0xf6e4d6, hor: 0xfaf0e6, fog: 0xeedccb, fogN: 900, fogF: 4200 },
  desert: { top: 0x3a88d8, mid: 0x8ac4ee, hor: 0xf4dcb0, fog: 0xf0d8b0, fogN: 300, fogF: 1800, clouds: false },
  aurora: { top: 0x02040e, mid: 0x061230, hor: 0x123a5a, fog: 0x0a1a30, fogN: 200, fogF: 1800, stars: true },
  dawn: { top: 0x3a6ac8, mid: 0xf0a8a0, hor: 0xffd88a, fog: 0xd8a090, fogN: 900, fogF: 3800, clouds: true },
  clear: { top: 0x3a88d8, mid: 0x8ac4ee, hor: 0xd8ecf8, fog: 0xcfe6f6, fogN: 900, fogF: 4200 },
  bath: { top: 0xdfe8ee, mid: 0xe8eff2, hor: 0xf2f6f8, fog: 0xe0e8ee, fogN: 900, fogF: 3600 },
});
const C31 = {};   // shared bits of the cities below
{
  // a sheet of the scene props and hand props the stories need
  const P = (k, at) => { PROP_AT[k] = at; SCENE_PROPS.push(k); return newProp(k); };
  // bed with two seatbelts (sh.snap: one belt snapped); a person lies on it with place [x, z + 0.6] and rise 1.6
  { const p = P("bedbelt", [3, -2, 0]), wood = std(0x8a5a32), belt = std(0x2a2c34, { roughness: 0.6 }), buck = std(0xc8ccd2, { metalness: 0.8, roughness: 0.3 });
    mesh(box(4.4, 1.1, 7.6), wood, 0, 0.55, -2.8, p); mesh(rbox(4.2, 0.6, 7.2, 0.2), std(0xf4f4f0), 0, 1.35, -2.8, p);
    mesh(box(4.4, 3.4, 0.5), wood, 0, 1.7, -6.8, p); mesh(rbox(2.4, 0.5, 1.4, 0.2), std(0xffffff), 0, 1.85, -5.7, p); mesh(box(4.3, 0.25, 4.2), std(0x3a6ad8), 0, 1.75, -1.6, p);
    const b1 = sub(p, 0, 0, -1.9), b2 = sub(p, 0, 0, -4.1);
    for (const b of [b1, b2]) { mesh(box(4.6, 0.12, 0.7), belt, 0, 2.55, 0, b); for (const sx of [-1, 1]) mesh(box(0.12, 1.4, 0.7), belt, sx * 2.3, 1.9, 0, b); mesh(box(0.7, 0.18, 0.8), buck, 0, 2.62, 0, b); }
    const sn = sub(p, 0, 0, -1.9); for (const sx of [-1, 1]) { const h = mesh(box(0.12, 2.0, 0.7), belt, sx * 2.35, 1.2, 0, sn); h.rotation.z = sx * 0.15; } sn.visible = false;
    p.userData.b1 = b1; p.userData.sn = sn; }
  // a goldfish bowl with a screwed-on lid on a stand
  { const p = P("fishjar", [4.5, -1.5, 0]), gl = std(0xdff4ff, { transparent: true, opacity: 0.3, roughness: 0.05, depthWrite: false });
    mesh(new THREE.CylinderGeometry(0.9, 1.1, 3.4, 12), std(0x6a4a30), 0, 1.7, 0, p); mesh(box(3.2, 0.3, 3.2), std(0x6a4a30), 0, 3.5, 0, p);
    mesh(new THREE.SphereGeometry(1.5, 24, 16), gl, 0, 5.0, 0, p, false); mesh(new THREE.SphereGeometry(1.4, 24, 16, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), std(0x5ab0e8, { transparent: true, opacity: 0.45 }), 0, 5.0, 0, p, false);
    mesh(new THREE.CylinderGeometry(1.05, 1.05, 0.45, 20), std(0xd0402a, { metalness: 0.3 }), 0, 6.45, 0, p); mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 10), std(0xd0402a), 0, 6.8, 0, p);
    const fish = []; for (let k = 0; k < 2; k++) { const f = sub(p, 0, 4.6 + k * 0.5, 0); const b = mesh(new THREE.SphereGeometry(0.32, 12, 8), std(0xff8a1a, { emissive: 0x6a2a00, emissiveIntensity: 0.3 }), 0.6, 0, 0, f, false); b.scale.set(1.4, 1, 0.6);
      const tl = mesh(new THREE.ConeGeometry(0.25, 0.4, 4), std(0xff8a1a), 1.15, 0, 0, f, false); tl.rotation.z = Math.PI / 2; fish.push(f); } p.userData.fish = fish; }
  // a little tractor with a big round brush on the front (it scratches the turtle's back)
  { const p = P("tractor", [-5, -2, 0.5]), gr = std(0x2e9a3e, { roughness: 0.5 }), blk = std(0x1a1a1a, { roughness: 0.9 });
    mesh(rbox(5, 2.4, 3, 0.3), gr, 0.5, 2.6, 0, p); mesh(rbox(2.8, 2.8, 2.8, 0.2), gr, -1.4, 4.6, 0, p); mesh(box(2.4, 2, 2.9), std(0xbfe6ff, { transparent: true, opacity: 0.5 }), -1.4, 4.9, 0, p, false);
    for (const z of [-1.8, 1.8]) { const w = mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.9, 18), blk, -1.6, 1.8, z, p); w.rotation.x = Math.PI / 2; const f2 = mesh(new THREE.CylinderGeometry(1.0, 1.0, 0.7, 16), blk, 2.4, 1.0, z, p); f2.rotation.x = Math.PI / 2; }
    mesh(new THREE.CylinderGeometry(0.25, 0.25, 2, 8), std(0x333333), 1.8, 4.6, 0.8, p);
    const br = mesh(new THREE.CylinderGeometry(1.2, 1.2, 4.6, 16), std(0xf28a1a, { roughness: 1 }), 4.4, 1.2, 0, p); br.rotation.x = Math.PI / 2; p.userData.brush = br; }
  // an upright piano
  { const p = P("piano", [4, -3.5, -0.3]), bl = std(0x141418, { roughness: 0.25, metalness: 0.1 });
    mesh(box(6, 5, 2.2), bl, 0, 2.5, -0.6, p); mesh(box(6, 0.4, 1.4), bl, 0, 3.0, 0.9, p);
    mesh(box(5.6, 0.2, 1.0), std(0xf6f6f0), 0, 3.25, 1.0, p, false); for (let k = 0; k < 10; k++) if (k % 7 !== 2 && k % 7 !== 6) mesh(box(0.22, 0.16, 0.6), bl, -2.5 + k * 0.55 + 0.27, 3.38, 0.8, p, false);
    mesh(box(0.4, 3, 0.4), bl, -2.7, 1.5, 1.2, p); mesh(box(0.4, 3, 0.4), bl, 2.7, 1.5, 1.2, p); mesh(rbox(3, 1.6, 1.6, 0.1), std(0x3a2a20), 0, 0.8, 2.6, p); }
  // a thin pipe out of the wall to a cup by the pillow, catching tears
  { const p = P("tearpipe", [-9, -3.4, 0]), m = std(0x8a9aa8, { metalness: 0.8, roughness: 0.3 });
    mesh(new THREE.CylinderGeometry(0.22, 0.22, 9, 10), m, 0, 9, 0, p); const el = mesh(new THREE.CylinderGeometry(0.22, 0.22, 3, 10), m, 0, 4.5, 1.5, p); el.rotation.x = Math.PI / 2;
    mesh(new THREE.CylinderGeometry(0.22, 0.22, 1.5, 10), m, 0, 3.8, 3, p); mesh(new THREE.CylinderGeometry(0.55, 0.38, 0.7, 14), std(0xeaf6ff, { transparent: true, opacity: 0.6 }), 0, 2.9, 3, p);
    const d = mesh(new THREE.SphereGeometry(0.25, 10, 8), std(0x5ab4ff, { emissive: 0x2a7ad8, emissiveIntensity: 1.2 }), 0, 3.2, 3, p, false); d.scale.y = 1.4; p.userData.drop = d; }
  // frogs everywhere (after the rain)
  { const p = P("frogs", [0, 2, 0]), fm = std(0x4ab83a, { roughness: 0.6 }), fr = [];
    for (let k = 0; k < 9; k++) { const f = sub(p, (k % 3 - 1) * 4 + (k > 5 ? 1 : 0), 0, Math.floor(k / 3) * 2.4 - 3); mesh(new THREE.SphereGeometry(0.6, 12, 8), fm, 0, 0.5, 0, f).scale.set(1.2, 0.7, 1);
      for (const sx of [-0.3, 0.3]) { mesh(new THREE.SphereGeometry(0.2, 8, 6), std(0xffffff), sx, 0.95, 0.3, f, false); mesh(new THREE.SphereGeometry(0.1, 8, 6), std(0x111111), sx, 0.98, 0.45, f, false); } f.userData.ph = k * 0.7; fr.push(f); }
    p.userData.fr = fr; }
  // a crib (newborns are born old here)
  { const p = P("crib", [3.5, -1.5, 0]), w = std(0xf4f0e6);
    mesh(box(5, 0.5, 3.4), w, 0, 2.0, 0, p); mesh(rbox(4.8, 0.5, 3.2, 0.15), std(0xbfe0ff), 0, 2.45, 0, p);
    for (const [x, z] of [[-2.4, -1.6], [2.4, -1.6], [-2.4, 1.6], [2.4, 1.6]]) mesh(box(0.3, 4.4, 0.3), w, x, 2.2, z, p);
    for (let k = 0; k < 9; k++) { mesh(box(0.14, 2.2, 0.14), w, -2.1 + k * 0.52, 3.5, 1.6, p); mesh(box(0.14, 2.2, 0.14), w, -2.1 + k * 0.52, 3.5, -1.6, p); }
    for (const z of [-1.6, 1.6]) mesh(box(5, 0.25, 0.25), w, 0, 4.6, z, p); }
  // rows of sprouts in a garden, each with a little name tag
  { const p = P("sprouts", [0, -2, 0]); flat(p, 16, 8, std(0x6a4a30, { roughness: 1 }), 0, 0.05, 0);
    for (let j = 0; j < 3; j++) for (let i = 0; i < 7; i++) { const x = -6.5 + i * 2.15, z = -2.6 + j * 2.6; mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.8, 6), std(0x3a8a3a), x, 0.4, z, p);
      for (const s of [-1, 1]) { const l = mesh(new THREE.SphereGeometry(0.28, 8, 6), std(0x5ac84a), x + s * 0.25, 0.85, z, p); l.scale.set(1, 0.4, 0.6); }
      mesh(box(0.06, 0.7, 0.06), std(0xc8a070), x + 0.6, 0.35, z + 0.4, p); mesh(box(0.6, 0.35, 0.05), std(0xfbf6e8), x + 0.6, 0.75, z + 0.42, p, false); } }
  // Mr. Brown's tent
  { const p = P("tent", [-6, -4, 0.3]), c = std(0xd8742a, { side: THREE.DoubleSide, roughness: 0.9 });
    const sh = new THREE.Shape(); sh.moveTo(-3.5, 0); sh.lineTo(0, 4.2); sh.lineTo(3.5, 0); sh.lineTo(-3.5, 0);
    const pr = mesh(new THREE.ExtrudeGeometry(sh, { depth: 6, bevelEnabled: false }), c, 0, 0, -3, p); mesh(new THREE.ShapeGeometry(sh), std(0x5a2410, { side: THREE.DoubleSide }), 0, 0, 3.02, p, false);
    mesh(box(1, 0.6, 0.1), std(0xfbf6e8), 2.6, 0.8, 3.1, p, false); }
  // a forgotten pizza, green and smelly, with flies
  { const p = P("oldpizza", [2.5, 1.0, 0]); mesh(new THREE.CylinderGeometry(1.6, 1.6, 0.18, 20), std(0xc8a050), 0, 0.12, 0, p);
    mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.06, 20), std(0x7aa83a, { roughness: 1 }), 0, 0.24, 0, p); for (let k = 0; k < 7; k++) mesh(new THREE.SphereGeometry(0.22, 8, 6), std(0x4a7a2a), Math.cos(k) * 0.9, 0.28, Math.sin(k * 1.7) * 0.9, p);
    const fl = []; for (let k = 0; k < 6; k++) { const f = mesh(new THREE.SphereGeometry(0.09, 6, 4), std(0x111111), 0, 1, 0, p, false); f.userData.ph = k; fl.push(f); } p.userData.fl = fl; }
  // a candy-cane jail
  { const p = P("candyjail", [0, 2.6, 0]); const cane = canvasTex(32, 256, (x) => { x.fillStyle = "#ffffff"; x.fillRect(0, 0, 32, 256); x.fillStyle = "#e0202a"; for (let y = -32; y < 256; y += 40) { x.beginPath(); x.moveTo(0, y); x.lineTo(32, y + 16); x.lineTo(32, y + 36); x.lineTo(0, y + 20); x.fill(); } });
    for (let k = 0; k < 9; k++) mesh(new THREE.CylinderGeometry(0.22, 0.22, 11, 10), std(0xffffff, { map: cane }), -8 + k * 2, 5.5, 0, p);
    for (const y of [0.4, 10.8]) mesh(box(18, 0.6, 0.6), std(0x8a4a2a, { roughness: 0.7 }), 0, y, 0, p); }
  // dad's car, melted into a puddle of jelly
  { const p = P("jellycar", [5, -1.5, 0]), j = std(0xe8303a, { transparent: true, opacity: 0.75, roughness: 0.05 });
    const pud = mesh(new THREE.CylinderGeometry(4.5, 4.8, 0.5, 28), j, 0, 0.25, 0, p); pud.scale.z = 0.7; const blob = mesh(new THREE.SphereGeometry(2.4, 20, 12), j, 0.4, 0.6, 0, p); blob.scale.set(1.3, 0.55, 0.8);
    for (const [x, z] of [[-3, -2.4], [3.2, -2.2], [-2.8, 2.5], [3.4, 2.4]]) { const w = mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 16), std(0x1a1a1a), x, 0.5, z, p); w.rotation.x = Math.PI / 2; w.rotation.z = 0.5; }
    mesh(rbox(1.4, 0.5, 0.9, 0.1), std(0xbfe6ff, { transparent: true, opacity: 0.6 }), -0.5, 1.0, 0.4, p); }
  // grandma's false teeth on the sea floor
  { const p = P("teeth", [2.6, 1.5, 0.3]), gum = std(0xe86a8a, { roughness: 0.4 }), th = std(0xfbfbf4, { roughness: 0.3 });
    for (const [y, s] of [[0.35, 1], [1.05, -1]]) { const t2 = mesh(new THREE.TorusGeometry(0.8, 0.28, 10, 20, Math.PI), gum, 0, y, 0, p); t2.rotation.x = -Math.PI / 2; t2.rotation.z = Math.PI;
      for (let k = 0; k < 8; k++) { const a = Math.PI + k / 7 * Math.PI; mesh(rbox(0.26, 0.3, 0.22, 0.06), th, Math.cos(a) * 0.8, y + s * 0.25, -Math.sin(a) * 0.8, p); } } p.rotation.z = 0; }
  // a house on chicken legs walking (it follows the hero to school)
  C31.legHouse = (par, i, s = 1) => {
    const q = sub(par, 0, 0, 0, 0, s), body = sub(q, 0, 8, 0), legs = [];
    const lg = std(0xf2a42a, { roughness: 0.6 });
    for (const sx of [-1, 1]) { const hip = sub(q, sx * 3.6, 8.5, -5, 0, 1.6); const th = mesh(new THREE.CylinderGeometry(0.9, 0.7, 5, 10), lg, 0, -2.4, 0, hip); const knee = sub(hip, 0, -4.8, 0);
      mesh(new THREE.CylinderGeometry(0.55, 0.45, 4.2, 10), lg, 0, -2, 0, knee); const foot = sub(knee, 0, -4.1, 0); for (const a of [-0.55, 0, 0.55]) { const toe = mesh(box(0.55, 0.45, 2.6), lg, Math.sin(a) * 1.0, -0.15, Math.cos(a) * 1.1, foot); toe.rotation.y = a; }
      mesh(box(0.5, 0.4, 1.4), lg, 0, -0.15, -0.9, foot); legs.push({ hip, knee, sx }); }
    house(body, i); q.userData = { body, legs }; return q;
  };
  C31.legPose = (q, mode, t, ph = 0) => {   // mode: "sit" (legs folded, house low), "stand", "walk"
    const { body, legs } = q.userData;
    legs.forEach((l) => { l.hip.visible = true; });
    if (mode === "sit") { body.position.y = 6; body.rotation.z = 0; legs.forEach((l) => { l.hip.position.y = 6.5; l.hip.rotation.x = -1.25; l.knee.rotation.x = 2.3; }); return; }
    legs.forEach((l) => { l.hip.position.y = 13.5; });
    const a = mode === "walk" ? Math.sin(t * 3 + ph) : 0;
    legs.forEach((l, k) => { const s2 = k ? -a : a; l.hip.rotation.x = 0.5 * s2 - 0.15; l.knee.rotation.x = 0.35 + 0.35 * Math.max(0, -s2); });
    body.position.y = 13 + (mode === "walk" ? 0.5 * Math.abs(Math.sin(t * 3 + ph)) : 0); body.rotation.z = mode === "walk" ? 0.04 * Math.sin(t * 3 + ph) : 0;
  };
  { const p = P("leghouse", [-14, -20, 0.5]); p.userData.h = C31.legHouse(p, 5, 0.6); }
  CITY_HAND.wateringcan = (g) => { const m = std(0x2a8ad8, { metalness: 0.4, roughness: 0.4 }); mesh(new THREE.CylinderGeometry(0.5, 0.55, 1.0, 14), m, 0, 0, 0.5, g); const sp = mesh(new THREE.CylinderGeometry(0.08, 0.12, 1.4, 8), m, 0, 0.3, 1.3, g); sp.rotation.x = 1.0; mesh(new THREE.TorusGeometry(0.35, 0.07, 6, 12, Math.PI), m, 0, 0.55, 0.3, g); };
  CITY_HAND.onion = (g) => { const o = mesh(new THREE.SphereGeometry(0.5, 14, 10), std(0xb05aa8, { roughness: 0.5 }), 0, 0.2, 0.3, g); o.scale.y = 0.9; mesh(new THREE.ConeGeometry(0.15, 0.5, 8), std(0x8ab84a), 0, 0.8, 0.3, g); };
  CITY_HAND.goldbottle = (g) => { const m = std(0xe0b030, { metalness: 0.9, roughness: 0.2 }); mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 12), std(0x8ad8ff, { transparent: true, opacity: 0.8, emissive: 0x2a8ad8, emissiveIntensity: 0.4 }), 0, 0.2, 0.2, g); mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.25, 12), m, 0, -0.2, 0.2, g); mesh(new THREE.CylinderGeometry(0.12, 0.2, 0.35, 10), m, 0, 0.8, 0.2, g); };
  CITY_HAND.lantern = (g) => { const m = std(0x2a2a2e, { metalness: 0.6, roughness: 0.4 }); mesh(box(0.9, 0.12, 0.9), m, 0, -0.1, 0.4, g); mesh(box(0.8, 1.0, 0.8), std(0xfff0b0, { emissive: 0xffc860, emissiveIntensity: 2.5, transparent: true, opacity: 0.9 }), 0, 0.5, 0.4, g, false);
    mesh(new THREE.ConeGeometry(0.6, 0.4, 4), m, 0, 1.2, 0.4, g).rotation.y = Math.PI / 4; mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 12), m, 0, 1.5, 0.4, g); };
  CITY_HAND.cane = (g) => { const m = std(0x6a4024, { roughness: 0.5 }); mesh(new THREE.CylinderGeometry(0.08, 0.08, 3.4, 8), m, 0, -1.2, 0.2, g); mesh(new THREE.TorusGeometry(0.3, 0.08, 6, 12, Math.PI), m, -0.3, 0.5, 0.2, g); };
  CITY_HAND.skateboard = (g) => { mesh(rbox(0.9, 3.0, 0.15, 0.06), std(0xe8402a), 0, 0.6, 0.5, g); for (const y of [-0.5, 1.7]) for (const x of [-0.35, 0.35]) mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.15, 10), std(0xf2e24a), x, y, 0.7, g).rotation.z = Math.PI / 2; };
  CITY_HAND.broom = (g) => { mesh(new THREE.CylinderGeometry(0.07, 0.07, 4, 8), std(0x9a6a3a), 0, 0.2, 0.2, g); const b = mesh(new THREE.ConeGeometry(0.6, 1.4, 10), std(0xe0c060, { roughness: 1 }), 0, -2.3, 0.2, g); };
  HAND_PROPS.push("wateringcan", "onion", "goldbottle", "lantern", "cane", "skateboard", "broom");
  // every frame: the moving bits of these props
  C31.propTick = (sh, t, lt) => {
    const u = PROPS;
    if (u.bedbelt.visible) { u.bedbelt.userData.b1.visible = !sh.snap; u.bedbelt.userData.sn.visible = !!sh.snap; }
    if (u.fishjar.visible) u.fishjar.userData.fish.forEach((f, k) => { f.rotation.y = t * (1.2 + k * 0.5) + k * 2; });
    if (u.tractor.visible) u.tractor.userData.brush.rotation.y = t * 8;
    if (u.tearpipe.visible) { const d = u.tearpipe.userData.drop, a = (lt * 0.7) % 1; d.position.y = 3.6 - a * 0.6; d.visible = a < 0.85; }
    if (u.frogs.visible) u.frogs.userData.fr.forEach((f) => { const a = (lt * 1.2 + f.userData.ph) % 1.6; f.position.y = a < 0.5 ? 1.6 * Math.sin(a / 0.5 * Math.PI) : 0; });
    if (u.oldpizza.visible) u.oldpizza.userData.fl.forEach((f) => { const a = lt * 3 + f.userData.ph; f.position.set(Math.cos(a) * 1.2, 1.2 + 0.4 * Math.sin(a * 1.7), Math.sin(a * 1.3) * 1.2); });
    if (u.leghouse.visible) { const h = u.leghouse.userData.h, m = sh.houseMode || "walk"; C31.legPose(h, m, lt); h.position.z = m === "walk" ? Math.min(lt, 4) * 1.4 - 3 : 0; }
  };
}
// ---------- 31. the town where everyone falls up at midnight: every house chained down, a town hanging under the clouds
{
  const seed0 = seed; seed = 3101;
  const g = placeGroup("chain", 22), { fill, clearOf } = CITY_FILL;
  flat(g, 3000, 3000, std(0x4a8a3a, { roughness: 1 }), 0, 0, 0);
  flat(g, 34, 520, std(0xc4beb2, { roughness: 0.9 }), 0, 0.02, -120); flat(g, 20, 520, std(0x4a4d54, { roughness: 0.85 }), 0, 0.04, -120);
  for (let z = 120; z > -380; z -= 12) flat(g, 0.6, 5, std(0xf2f2e8), 0, 0.06, z);
  // chain links: one instanced mesh for all of them
  const links = [];
  const chain = (A, B) => { const d = A.distanceTo(B), n = Math.max(2, Math.round(d / 1.25)), dir = B.clone().sub(A).normalize();
    for (let k = 0; k < n; k++) links.push([A.clone().lerp(B, (k + 0.5) / n), dir, k % 2]); };
  const peg = std(0x3a3c42, { metalness: 0.6, roughness: 0.4 });
  const tie = (q, pts) => { q.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
    for (const [lx, ly, lz, ox, oz] of pts) { const A = q.localToWorld(V(lx, ly, lz)).applyMatrix4(inv), B = q.localToWorld(V(lx + ox, 0, lz + oz)).applyMatrix4(inv); B.y = 0.3;
      chain(A, B); mesh(box(1.2, 0.6, 1.2), peg, B.x, 0.3, B.z, g); } };
  const hs = (i) => { const style = i % 4, w = style === 3 ? 22 : 14 + (i % 3) * 2, h = style === 1 || (style === 0 && i % 8 < 4) ? 15 : style === 3 ? 8 : 9; return [w, h]; };
  for (let k = 0; k < 28; k++) { const side = k % 2 ? 1 : -1, z = 80 - Math.floor(k / 2) * 30, i = (k * 5 + 1) % 16, q = houseAt(g, side * 32, z, -side * Math.PI / 2, 1, i);
    const [w, h] = hs(i); tie(q, [[-w / 2, h, 0, -4, 5], [w / 2, h, 0, 4, 5], [-w / 2, h, -12, -4, -5], [w / 2, h, -12, 4, -5]]);
    if (k % 3 === 0) tree(side * 20, z - 14, 0.8, g); if (k % 2 === 0) lamp(side * 12, z - 4, side > 0 ? -Math.PI / 2 : Math.PI / 2, g, 0); }
  // the blocks behind, chained too
  const keep = clearOf([[-52, 52, -400, 140]]);
  const blocks = []; const used = fill(g, { x: [-260, 260], z: [-420, 160], step: 24, size: [13, 19], colors: [0xd8a878, 0xb8c8a8, 0xe0c8a0, 0xc89888, 0xa8b8c8, 0xe8d8b0], lit: true, roof: 0x4a3a3a,
    keep: (x, z, r) => keep(x, z, r) && Math.hypot(x, z + 120) < 300, hgt: (x, z) => [12, Math.abs(x) < 120 ? 26 : 44] });
  g.children.slice(-used.length).forEach((q) => { if (!q.isGroup) return; const bb = new THREE.Box3().setFromObject(q), s2 = bb.getSize(V3()); const hx = s2.x / 2 - 0.5, hz = s2.z / 2 - 0.5, h = s2.y - 1;
    if (rnd() < 0.7) tie(q, [[-hx * 0.9, h, 0, -5, 0], [hx * 0.9, h, 0, 5, 0]]); });
  // birds circling
  const birds = []; const bm = std(0x2a2a30, { roughness: 0.8 });
  for (let k = 0; k < 70; k++) { const b = sub(g, 0, 0, 0), s3 = 1.2 + rnd() * 0.8; b.scale.setScalar(s3); mesh(new THREE.SphereGeometry(0.5, 8, 6), bm, 0, 0, 0, b, false).scale.set(2, 0.8, 0.8);
    const wl = sub(b, 0, 0.2, 0), wr = sub(b, 0, 0.2, 0); mesh(box(0.8, 0.08, 2.4), bm, 0, 0, 1.2, wl, false); mesh(box(0.8, 0.08, 2.4), bm, 0, 0, -1.2, wr, false);
    b.userData = { r: 20 + rnd() * 160, y: 22 + rnd() * 110, a: rnd() * 6.3, v: 0.08 + rnd() * 0.12, c: [rnd() * 120 - 60, -60 - rnd() * 120], wl, wr }; birds.push(b); }
  // the town in the sky: a cloud with houses on top, and houses hanging under it like lamps
  const SKY_Y = 150, SC = [0, -90];
  mesh(new THREE.CylinderGeometry(104, 100, 13, 64), std(0xdfe6f2, { roughness: 1 }), SC[0], SKY_Y, SC[1], g);
  for (let k = 0; k < 70; k++) { const a = k / 70 * Math.PI * 2, r = 100 + rnd() * 16; puff(g, SC[0] + Math.cos(a) * r, SKY_Y + 2 + rnd() * 3, SC[1] + Math.sin(a) * r, 6 + rnd() * 4); }
  const top = mesh(new THREE.CircleGeometry(96, 48), std(0xc8e0a8, { roughness: 1 }), SC[0], SKY_Y + 6.5, SC[1], g, false); top.rotation.x = -Math.PI / 2;
  const underT = canvasTex(256, 256, (x, w, h) => { x.fillStyle = "#c9ccd2"; x.fillRect(0, 0, w, h); x.strokeStyle = "#a9adb5"; x.lineWidth = 6; x.strokeRect(0, 0, w, h); }); underT.wrapS = underT.wrapT = THREE.RepeatWrapping; underT.repeat.set(40, 40);
  const under = mesh(new THREE.CircleGeometry(100, 48), std(0xeef0f6, { map: underT, roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.1 }), SC[0], SKY_Y - 6.6, SC[1], g, false); under.rotation.x = Math.PI / 2; under.receiveShadow = false;
  for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2 + 0.2, r = 58; houseAt(g, SC[0] + Math.cos(a) * r, SC[1] + Math.sin(a) * r, -a - Math.PI / 2, 0.9, (k * 3) % 16, SKY_Y + 6.5); }
  for (let k = 0; k < 8; k++) tree(SC[0] + Math.cos(k) * 34, SC[1] + Math.sin(k) * 34, 0.8, sub(g, 0, SKY_Y + 6.5, 0));
  const rope = std(0xc8b89a);
  // hanging houses: flush with the cloud near the middle (a street for people who walk on it), on ropes further out
  const hang = (x, z, ry, i, drop) => { const q = sub(g, x, SKY_Y - 6.5 - drop, z, ry); q.rotation.z = Math.PI; house(q, i);
    if (drop > 0) for (const sx of [-5, 5]) mesh(new THREE.CylinderGeometry(0.12, 0.12, drop, 6), rope, x + sx, SKY_Y - 6.5 - drop / 2, z, g, false); };
  for (let k = 0; k < 10; k++) { const side = k % 2 ? 1 : -1; hang(side * 22, SC[1] + 40 - Math.floor(k / 2) * 22, side * Math.PI / 2, (k * 7 + 2) % 16, 0); }
  for (let k = 0; k < 26; k++) { const a = k / 26 * Math.PI * 2, r = 70 + (k % 3) * 9; hang(SC[0] + Math.cos(a) * r, SC[1] + Math.sin(a) * r, -a - Math.PI / 2, (k * 5) % 16, 6 + (k % 4) * 7); }
  for (let k = 0; k < 6; k++) { const q = sub(g, (k % 2 ? 1 : -1) * 13, SKY_Y - 6.5, SC[1] + 30 - k * 16); q.rotation.z = Math.PI; lamp(0, 0, k % 2 ? -Math.PI / 2 : Math.PI / 2, q, 0); }
  // the party in the middle: a little cloud with lanterns and bunting
  const MID = [0, 74, -40];
  for (let k = 0; k < 30; k++) { const a = k / 30 * Math.PI * 2; puff(g, MID[0] + Math.cos(a) * 44, MID[1] - 3, MID[2] + Math.sin(a) * 44, 4.5); }
  const md = mesh(new THREE.CylinderGeometry(44, 40, 3, 48), std(0xf4f6ff, { roughness: 1, emissive: 0xffffff, emissiveIntensity: 0.15 }), MID[0], MID[1] - 1.5, MID[2], g);
  const lant = []; for (let k = 0; k < 30; k++) { const a = k / 30 * Math.PI * 2, r = 24, c2 = BRIGHT[k % 6];
    const l = mesh(new THREE.SphereGeometry(0.9, 12, 8), std(c2, { emissive: c2, emissiveIntensity: 1.6 }), MID[0] + Math.cos(a) * (r + 12), MID[1] + 9 + Math.sin(k * 1.3), MID[2] + Math.sin(a) * r, g, false); lant.push(l); }
  for (let k = 0; k < 60; k++) { const a = k / 60 * Math.PI * 2, c2 = BRIGHT[k % 6], f = mesh(new THREE.ConeGeometry(0.5, 1.1, 3), std(c2, { side: THREE.DoubleSide }), MID[0] + Math.cos(a) * 36, MID[1] + 12, MID[2] + Math.sin(a) * 36, g, false); f.rotation.x = Math.PI; }
  // build the links
  { const geo = new THREE.TorusGeometry(0.42, 0.13, 6, 12), im = new THREE.InstancedMesh(geo, std(0x4a4c54, { metalness: 0.7, roughness: 0.35 }), links.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion();
    links.forEach(([p, d, alt], k) => { Q.setFromUnitVectors(UP, d); Q2.setFromAxisAngle(UP, alt ? Math.PI / 2 : 0); Q.multiply(Q2); M.compose(p, Q, V(1, 1.7, 1)); im.setMatrixAt(k, M); });
    im.castShadow = true; g.add(im); }
  CITY_TICK.push((t, sh, st) => { if (st.place !== "chain") return;
    birds.forEach((b) => { const d = b.userData, a = d.a + t * d.v; b.position.set(d.c[0] + Math.cos(a) * d.r, d.y + 3 * Math.sin(t + d.a), d.c[1] + Math.sin(a) * d.r); b.rotation.y = -a; const f = 0.6 * Math.sin(t * 9 + d.a * 5); d.wl.rotation.x = f; d.wr.rotation.x = -f; });
    lant.forEach((l, k) => { l.position.y = MID[1] + 9 + Math.sin(k * 1.3 + t * 1.5) * 0.6; }); });
  CITY_VIEW.chain = { c: [0, 70, -90], r: 250, h: 40, yaw: 0.55 };
  cityStage("chain", "chain", { at: [0, 30], box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("chainhouse", "chain", { at: [-14, 40], yaw: Math.PI / 2, box: { x: [-8, 8], z: [-3, 6] } });
  cityStage("skytop", "chain", { at: [0, -50], ground: SKY_Y + 6.5, box: { x: [-12, 12], z: [-4, 8] } });
  cityStage("skyunder", "chain", { at: [0, -20], ground: SKY_Y - 6.5, down: true, box: { x: [-10, 10], z: [-4, 8] } });
  cityStage("skymid", "chain", { at: [0, -32], ground: MID[1], box: { x: [-12, 12], z: [-4, 8] } });
  seed = seed0;
}
// ---------- 32. the town on the back of a giant sea turtle
{
  const seed0 = seed; seed = 3201;
  const g = placeGroup("turtle", 23), { fill, clearOf } = CITY_FILL;
  const sea = flat(g, 8000, 8000, std(0x1e78b8, { roughness: 0.12, metalness: 0.25, side: THREE.DoubleSide }), 0, 0, 0); CITY_SHOT.turtleSea = sea;
  const plates = canvasTex(512, 512, (x) => { x.fillStyle = "#3a5a2a"; x.fillRect(0, 0, 512, 512);
    for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) { const cx = i * 90 + (j % 2) * 45, cy = j * 86; x.fillStyle = pick(["#6a7a3a", "#5a6a32", "#7a8a42", "#4a6a30"]);
      x.beginPath(); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; x.lineTo(cx + Math.cos(a) * 40, cy + Math.sin(a) * 40); } x.fill(); x.strokeStyle = "#2a3a1a"; x.lineWidth = 6; x.stroke(); } }, [3, 2]);
  const shellM = std(0xffffff, { map: plates, roughness: 0.75 }), skin = std(0x7a9a5a, { roughness: 0.7 }), skinD = std(0x5a7a40, { roughness: 0.7 });
  const T = sub(g, 0, 0, 0); CITY_SHOT.turtle = T;
  const dome = mesh(new THREE.SphereGeometry(150, 64, 24, 0, Math.PI * 2, 0, Math.PI / 2), shellM, 0, -2, 0, T); dome.scale.y = 0.27;
  mesh(new THREE.CylinderGeometry(152, 156, 8, 64), std(0xc8b880, { roughness: 0.8 }), 0, -2, 0, T);
  mesh(new THREE.CylinderGeometry(82, 94, 10, 64, 1, true), shellM, 0, 34, 0, T);
  const beach = mesh(new THREE.RingGeometry(72, 82, 64), std(0xe8d4a0, { roughness: 1 }), 0, 39, 0, T, false); beach.rotation.x = -Math.PI / 2;
  mesh(new THREE.CylinderGeometry(72, 72, 1.5, 64), std(0x5aa04a, { roughness: 1 }), 0, 39.75, 0, T);
  // moss bumps on the shell, flippers, the head
  for (let k = 0; k < 40; k++) { const a = rnd() * Math.PI * 2, r = 100 + rnd() * 40, y = 40.5 * Math.sqrt(Math.max(0, 1 - (r / 150) ** 2)) - 2; const m2 = mesh(new THREE.SphereGeometry(3 + rnd() * 4, 8, 6), std(0x4a8a3a, { roughness: 1, flatShading: true }), Math.cos(a) * r, y, Math.sin(a) * r, T); m2.scale.y = 0.5; }
  const flips = []; for (const [x, z, s] of [[90, 120, 1], [90, -120, -1], [-90, 115, 1], [-90, -115, -1]]) { const f = sub(T, x, 0, z); const m2 = mesh(new THREE.SphereGeometry(1, 20, 12), skin, s * 0, 0, s * 30, f); m2.scale.set(26, 5, 46); f.userData.s = s; flips.push(f); }
  const neck = mesh(new THREE.CylinderGeometry(22, 30, 70, 20), skin, 175, 8, 0, T); neck.rotation.z = Math.PI / 2 - 0.25;
  const head = sub(T, 222, 20, 0); CITY_SHOT.turtleHead = head;
  mesh(rbox(56, 36, 42, 14), skin, 0, 0, 0, head); mesh(rbox(30, 12, 38, 6), skinD, 22, -10, 0, head);
  const eyes = [], lids = [];
  for (const s of [-1, 1]) { const e = sub(head, 4, 8, s * 21); mesh(new THREE.SphereGeometry(7, 24, 16), std(0xf6f2e0, { roughness: 0.3 }), 0, 0, 0, e).scale.z = 0.35;
    mesh(new THREE.SphereGeometry(4, 20, 12), std(0x1a1a14, { roughness: 0.2 }), 1, 0, s * 2.1, e, false).scale.z = 0.35; mesh(new THREE.SphereGeometry(1.2, 10, 8), std(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.6 }), 2.5, 2, s * 2.9, e, false);
    const lid = mesh(new THREE.SphereGeometry(7.4, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.32), skinD, 0, 0, 0, e); lid.scale.z = 0.42; lids.push(lid); eyes.push(e); }
  const tears = []; for (let k = 0; k < 16; k++) { const d = mesh(new THREE.SphereGeometry(1.4, 10, 8), std(0x8ad8ff, { transparent: true, opacity: 0.85, emissive: 0x3a9ad8, emissiveIntensity: 0.5 }), 0, 0, 0, head, false); d.scale.y = 1.5; d.userData.ph = k / 16; d.visible = false; tears.push(d); }
  // the town on the shell
  const SCH = [-32, -38];
  { const q = sub(T, SCH[0], 40.5, SCH[1]); mesh(box(30, 13, 12), std(0xb85a3a), 0, 6.5, -6, q); mesh(new THREE.PlaneGeometry(16, 2.6), std(0xffffff, { map: label("SCHOOL", 512, 90, "#2a2a30", "#ffe9a8", "900 64px Arial Black") }), 0, 10.6, 0.05, q, false);
    for (const sx of [-10, -5, 5, 10]) mesh(box(3, 3.4, 0.3), glassLit, sx, 5, 0.1, q, false); mesh(box(4, 6, 0.3), std(0x5a3a2a), 0, 3, 0.12, q, false); clockTower(q, 18, -8, 18, 0.45); }
  for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2 + 0.1, r = 58; if (Math.abs(a - 1.57) < 0.25) continue; houseAt(T, Math.cos(a) * r, Math.sin(a) * r, -a - Math.PI / 2, 0.75, k % 16, 40.5); }
  const keep = clearOf([[-12, 12, -10, 82], [-50, -12, -56, -26], [-14, 14, -14, 14]]);
  fill(T, { x: [-66, 66], z: [-66, 66], step: 12, size: [8, 11], colors: [0xf2d8b0, 0xe8b8a0, 0xbfe0d0, 0xf6e8a8, 0xd8c8e8], roof: 0x8a4a3a, spire: 0x2a7a8a,
    used: [[0, 0, 12]], keep: (x, z, r) => keep(x, z, r) && Math.hypot(x, z) + r < 50, hgt: () => [9, 18] });
  { const tp = sub(T, 0, 40.5, 0); for (let k = 0; k < 10; k++) tree(Math.cos(k * 0.63) * 66 + (k % 2) * 2, Math.sin(k * 0.63) * 66, 0.7, tp); for (let k = 0; k < 6; k++) lamp(k % 2 ? 7 : -7, 70 - k * 12, k % 2 ? -Math.PI / 2 : Math.PI / 2, tp, 0); }
  flat(T, 14, 80, std(0xc4beb2, { roughness: 0.9 }), 0, 40.56, 40);
  // the crack in the middle and the baby turtle that climbs out
  const crack = sub(T, 0, 40.6, 0); for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2; const c3 = mesh(box(1.0, 0.2, 9), std(0x1a140c), Math.cos(a) * 4.5, 0, Math.sin(a) * 4.5, crack, false); c3.rotation.y = -a + Math.PI / 2; } crack.visible = false;
  const baby = sub(T, 0, 40.5, 0); CITY_SHOT.turtleBaby = baby; baby.visible = false;
  { const d2 = mesh(new THREE.SphereGeometry(10, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), std(0xffffff, { map: plates, roughness: 0.7, color: 0xaad890 }), 0, 0, 0, baby); d2.scale.y = 0.6;
    mesh(new THREE.CylinderGeometry(5.5, 5.5, 0.4, 24), std(0x6ac04a), 0, 6, 0, baby); const hb = mesh(rbox(5, 4, 4.5, 1.5), skin, 12, 2.5, 0, baby);
    for (const s of [-1, 1]) { mesh(new THREE.SphereGeometry(1.0, 12, 8), std(0x111111), 13.5, 3.6, s * 2.3, baby, false); const fl = mesh(new THREE.SphereGeometry(1, 12, 8), skin, 3, 0.5, s * 10, baby); fl.scale.set(3, 0.8, 4); }
    for (const [x, z, i] of [[-3, -2, 1], [2.5, -2.5, 6], [0, 2.5, 3]]) houseAt(baby, x, z, 0, 0.16, i, 6.2); }
  // the friend: a bigger turtle with a bigger town (and a pizza shop)
  const F = sub(g, 1600, 0, 0, Math.PI, 1.2); CITY_SHOT.turtleFriend = F; F.visible = false;
  { const d3 = mesh(new THREE.SphereGeometry(150, 48, 20, 0, Math.PI * 2, 0, Math.PI / 2), std(0xffffff, { map: plates, roughness: 0.75, color: 0x9ab0e8 }), 0, -2, 0, F); d3.scale.y = 0.27;
    mesh(new THREE.CylinderGeometry(82, 94, 10, 48, 1, true), std(0xffffff, { map: plates, color: 0x9ab0e8 }), 0, 34, 0, F); mesh(new THREE.CylinderGeometry(82, 82, 1.5, 48), std(0x5aa04a), 0, 39.75, 0, F);
    for (let k = 0; k < 22; k++) { const a = k / 22 * Math.PI * 2, r = 30 + (k % 3) * 16; houseAt(F, Math.cos(a) * r, Math.sin(a) * r, -a - Math.PI / 2, 0.8, k % 16, 40.5); }
    const pz = sub(F, 0, 40.5, 0); mesh(box(20, 14, 14), std(0xe8402a), 0, 7, 0, pz); mesh(new THREE.PlaneGeometry(18, 4), std(0xffffff, { map: label("PIZZA", 512, 110, "#fff4d0", "#c0201a", "900 84px Arial Black") }), 0, 16, 0, pz, false).rotation.y = Math.PI;
    const n2 = mesh(new THREE.CylinderGeometry(22, 30, 70, 20), std(0x8a9ac8), 175, 8, 0, F); n2.rotation.z = Math.PI / 2 - 0.25; const h2 = sub(F, 222, 20, 0); CITY_SHOT.turtleFriendHead = h2;
    mesh(rbox(56, 36, 42, 14), std(0x8a9ac8), 0, 0, 0, h2); for (const s of [-1, 1]) { mesh(new THREE.SphereGeometry(7, 20, 12), std(0xf6f2e0), 4, 8, s * 21, h2).scale.z = 0.35; mesh(new THREE.SphereGeometry(4, 16, 10), std(0x111111), 5, 8, s * 23, h2, false).scale.z = 0.35; } }
  for (let i = 0; i < 40; i++) { const a = rnd() * Math.PI * 2, r = 400 + rnd() * 1400; puff(g, Math.cos(a) * r, 120 + rnd() * 60, Math.sin(a) * r, 20 + rnd() * 20); }
  const bubbles = []; for (let k = 0; k < 40; k++) { const b = mesh(new THREE.SphereGeometry(0.2 + rnd() * 0.3, 8, 6), std(0xdff4ff, { transparent: true, opacity: 0.5 }), 0, 0, 0, g, false); b.userData = { x: 185 + rnd() * 40, z: 26 + rnd() * 14, ph: rnd() }; b.visible = false; bubbles.push(b); }
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "turtle") return;
    const lv = sh.sea != null ? +sh.sea : 0; sea.position.y = lv > 0 ? lv - 1.2 + 1.2 * ss(0, 1, u) : 0;
    flips.forEach((f, k) => { f.rotation.x = f.userData.s * 0.25 * Math.sin(t * 1.2 + k); });
    const bow = sh.bow ? ss(0, 0.6, u) : 0; head.rotation.z = -0.35 * bow; head.position.y = 20 - 10 * bow;
    lids.forEach((l) => { l.rotation.x = 0; l.visible = !!sh.cry || !!sh.sleepy; });
    tears.forEach((d) => { d.visible = !!sh.cry; if (!d.visible) return; const a = (t * 0.5 + d.userData.ph) % 1, s = d.userData.ph < 0.5 ? 1 : -1; d.position.set(6 + a * 6, 2 - a * 26, s * (23 + a * 2)); });
    const fr = sh.friend; F.visible = fr != null; if (F.visible) { const k2 = Array.isArray(fr) ? lerp(+fr[0], +fr[1], ss(0, 1, u)) : +fr; F.position.x = lerp(1700, 522, k2); }
    crack.visible = !!sh.baby; baby.visible = !!sh.baby; if (sh.baby) baby.position.y = 40.5 - 6 + 6 * (sh.baby === "rise" ? ss(0, 0.8, u) : 1);
    bubbles.forEach((b) => { b.visible = st.sky === "sea"; if (!b.visible) return; const a = (t * 0.25 + b.userData.ph) % 1; b.position.set(b.userData.x, 20 + a * 26, b.userData.z); }); });
  CITY_VIEW.turtle = { c: [80, 25, 0], r: 430, h: 170, yaw: 0.8 };
  cityStage("shell", "turtle", { at: [0, 30], ground: 40.5, box: { x: [-6, 6], z: [-4, 10] } });
  cityStage("shellbeach", "turtle", { at: [0, 76], ground: 39, box: { x: [-10, 10], z: [-3, 4] } });
  cityStage("shellcoast", "turtle", { at: [70, 30], ground: 39, sky: "clear", yaw: -Math.PI / 2, box: { x: [-8, 8], z: [-3, 4] } });
  cityStage("shellschool", "turtle", { at: [SCH[0], SCH[1] + 14], ground: 40.5, box: { x: [-12, 12], z: [-4, 6] } });
  cityStage("shellplaza", "turtle", { at: [0, 16], ground: 40.5, box: { x: [-8, 8], z: [-4, 8] } });
  cityStage("babyturtle", "turtle", { at: [1, 0], ground: 46.9, box: { x: [-3, 3], z: [-2, 2] } });
  cityStage("turtlehead", "turtle", { at: [222, 48], ground: 24, sky: "sea", box: { x: [-8, 8], z: [-3, 6] } });
  seed = seed0;
}
// ---------- 33. the lamp town, where shadows live their own lives (and their own grey town behind the walls)
{
  const seed0 = seed; seed = 3301;
  const g = placeGroup("lamps", 24), { fill, clearOf, block } = CITY_FILL;
  const cob = canvasTex(256, 256, (x) => { x.fillStyle = "#4a4440"; x.fillRect(0, 0, 256, 256); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { x.fillStyle = pick(["#8a8076", "#7a7068", "#968a7e", "#6e665e"]);
    x.beginPath(); x.ellipse(i * 32 + 16 + (j % 2) * 8, j * 32 + 16, 13, 12, 0, 0, 7); x.fill(); } }, [60, 60]);
  flat(g, 1800, 1800, std(0xffffff, { map: cob, roughness: 0.85 }), 0, 0, 0);
  const lampM = std(0xfff0c8, { emissive: 0xffc870, emissiveIntensity: 4 }); CITY_SHOT.lampsHead = lampM;
  const iron = std(0x1a1c22, { roughness: 0.4, metalness: 0.4 });
  const bigLamp = (x, z) => { const q = sub(g, x, 0, z); mesh(new THREE.CylinderGeometry(0.3, 0.5, 13, 10), iron, 0, 6.5, 0, q); mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.6, 12), iron, 0, 0.3, 0, q);
    for (const s of [-1, 1]) { mesh(box(3.2, 0.25, 0.25), iron, s * 1.6, 12.6, 0, q); const h = mesh(new THREE.SphereGeometry(0.9, 14, 10), lampM, s * 3.1, 11.9, 0, q, false); mesh(new THREE.ConeGeometry(1.1, 0.8, 8), iron, s * 3.1, 12.9, 0, q); } };
  for (let z = 60; z > -300; z -= 18) { bigLamp(-13, z); bigLamp(13, z + 9); }
  const W2 = [0x8a5a4a, 0x6a6a7a, 0x9a7a5a, 0x5a6a5a, 0x7a5a6a, 0xa88a6a];
  for (let k = 0; k < 24; k++) { const side = k % 2 ? 1 : -1, z = 50 - Math.floor(k / 2) * 26; block(g, side * 30, z, 16, 14, 18 + rnd() * 16, pick(W2), { lit: true, roof: 0x2a2228, ry: -side * Math.PI / 2, spire: 0x3a3a4a }); }
  // the shop row (the bakery Grandpa's shadow runs)
  const shop = sub(g, 30, 0, 34, -Math.PI / 2);
  mesh(box(18, 14, 12), std(0xe8c8a0), 0, 7, -6, shop); mesh(new THREE.PlaneGeometry(14, 3), std(0xffffff, { map: label("BAKERY", 512, 110, "#3a2418", "#ffd890", "900 80px Arial Black"), emissive: 0xffffff, emissiveIntensity: 0.25 }), 0, 11, 0.1, shop, false);
  mesh(box(12, 5, 0.3), glassLit, 0, 4, 0.12, shop, false); for (let k = 0; k < 6; k++) mesh(new THREE.SphereGeometry(0.7, 10, 8), std(0xd89a4a), -5 + k * 2, 2.3, 0.6, shop).scale.set(1.4, 0.7, 0.8);
  mesh(box(14, 0.4, 3), std(0xc0392b), 0, 7.2, 1.2, shop);
  const keep = clearOf([[-42, 42, -320, 90]]);
  fill(g, { x: [-260, 260], z: [-360, 160], step: 22, size: [13, 18], colors: W2, lit: true, roof: 0x2a2228, spire: 0x3a3a4a, keep, hgt: (x) => [16, Math.abs(x) < 120 ? 34 : 56] });
  // the shadow town: grey and black, pale outlines, no colour at all
  const S = sub(g, 0, 0, -900); CITY_SHOT.shadowTown = S;
  flat(S, 1400, 1400, std(0x1a1a20, { roughness: 1 }), 0, 0.05, 0);
  const edgeM = new THREE.LineBasicMaterial({ color: 0x8a8a9a }), dk = std(0x24242c, { roughness: 1 });
  const greys = [0x2c2c36, 0x34343e, 0x26262e, 0x3a3a44];
  const gb = (x, z, w, d, h, ry) => { const m2 = mesh(box(w, h, d), std(pick(greys), { roughness: 1 }), x, h / 2, z, S); m2.rotation.y = ry; m2.add(new THREE.LineSegments(new THREE.EdgesGeometry(m2.geometry), edgeM));
    for (let y = 5; y < h - 3; y += 5) for (let c = -w / 2 + 3; c < w / 2 - 2; c += 4) mesh(box(2, 2.6, 0.2), std(0x1a1a22, { emissive: 0x8a8aa8, emissiveIntensity: rnd() < 0.3 ? 0.35 : 0.05 }), c, y - h / 2, d / 2 + 0.11, m2, false);
    const r3 = mesh(new THREE.ConeGeometry(Math.min(w, d) * 0.6, 6, 4), std(0x1e1e26), 0, h / 2 + 3, 0, m2); r3.rotation.y = Math.PI / 4; r3.add(new THREE.LineSegments(new THREE.EdgesGeometry(r3.geometry), edgeM)); };
  for (let k = 0; k < 30; k++) { const side = k % 2 ? 1 : -1, z = 60 - Math.floor(k / 2) * 22; gb(side * 26, z, 16, 14, 16 + rnd() * 22, -side * Math.PI / 2); }
  for (let k = 0; k < 80; k++) { const a = rnd() * Math.PI * 2, r = 70 + rnd() * 220, x = Math.cos(a) * r, z = Math.sin(a) * r - 100; if (Math.abs(x) < 44) continue; gb(x, z, 12 + rnd() * 8, 12 + rnd() * 6, 18 + rnd() * 40, rnd() * 3); }
  flat(S, 18, 500, std(0x30303a, { roughness: 1 }), 0, 0.08, -100);
  for (let k = 0; k < 16; k++) { const q = sub(S, (k % 2 ? 1 : -1) * 13, 0, 40 - Math.floor(k / 2) * 22); mesh(new THREE.CylinderGeometry(0.3, 0.5, 13, 8), dk, 0, 6.5, 0, q); mesh(new THREE.SphereGeometry(0.9, 10, 8), std(0x3a3a46), 0, 12, 0, q); }
  const tbl = sub(S, 0, 0, -10); mesh(box(26, 1, 6), std(0x2a2a32), 0, 3.4, 0, tbl); for (const x of [-12, 12]) for (const z of [-2.4, 2.4]) mesh(box(0.6, 3.4, 0.6), std(0x2a2a32), x, 1.7, z, tbl); tbl.children.forEach((m3) => m3.add(new THREE.LineSegments(new THREE.EdgesGeometry(m3.geometry), edgeM)));
  CITY_TICK.push((t, sh, st) => { if (st.place !== "lamps") return; const off = sh.lamps === "off"; lampM.emissiveIntensity = off ? 0 : sh.lamps === "flicker" ? (Math.floor(t * 9) % 3 ? 4 : 0.3) : 4; });
  CITY_VIEW.lamps = { c: [0, 10, -80], r: 210, h: 90, yaw: 0.45 };
  cityStage("lamptown", "lamps", { at: [0, 30], box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("lampshop", "lamps", { at: [12, 34], yaw: -Math.PI / 2, box: { x: [-8, 8], z: [-3, 4] } });
  cityStage("shadowtown", "lamps", { at: [0, -900 + 6], sky: "shadow", box: { x: [-12, 12], z: [-4, 10] } });
  seed = seed0;
}
// ---------- 34. the desert town where it only rains when someone cries (and the mayor's tear machine)
{
  const seed0 = seed; seed = 3401;
  const g = placeGroup("desert", 25), { fill, clearOf, block } = CITY_FILL;
  const sandT = canvasTex(256, 256, (x) => { x.fillStyle = "#d8a868"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 500; i++) { x.fillStyle = pick(["#cc9a5a", "#e2b67a", "#c48c50"]); x.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 5, 2); } }, [50, 50]);
  const grassT = canvasTex(256, 256, (x) => { x.fillStyle = "#5aa83e"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 500; i++) { x.fillStyle = pick(["#4e9a36", "#68b648", "#7ac04e"]); x.fillRect(rnd() * 256, rnd() * 256, 2, 3 + rnd() * 4); } }, [50, 50]);
  const ground = flat(g, 3000, 3000, std(0xffffff, { map: sandT, roughness: 1 }), 0, 0, 0);
  const mud = canvasTex(256, 256, (x) => { x.fillStyle = "#b8865a"; x.fillRect(0, 0, 256, 256); x.strokeStyle = "#7a5432"; x.lineWidth = 3; for (let i = 0; i < 40; i++) { x.beginPath(); let px = rnd() * 256, py = rnd() * 256; x.moveTo(px, py); for (let k = 0; k < 4; k++) { px += (rnd() - 0.5) * 70; py += (rnd() - 0.5) * 70; x.lineTo(px, py); } x.stroke(); } }, [4, 40]);
  const RIV = 70;   // the river runs along z at x = RIV
  const bed = flat(g, 26, 1400, std(0xffffff, { map: mud, roughness: 1 }), RIV, 0.03, -200);
  const water = flat(g, 26, 1400, std(0x3a9ad8, { roughness: 0.08, metalness: 0.2, emissive: 0x0a3a6a, emissiveIntensity: 0.25 }), RIV, 0.35, -200); water.visible = false;
  { const br = sub(g, RIV, 0, 20); mesh(box(30, 1, 8), std(0x8a5a32), 0, 2.5, 0, br); for (const sx of [-13, 13]) for (const sz of [-3.5, 3.5]) mesh(box(0.8, 3, 0.8), std(0x6a4024), sx, 1.2, sz, br); for (const sz of [-3.8, 3.8]) mesh(box(30, 0.4, 0.3), std(0x6a4024), 0, 4.4, sz, br); }
  const ADOBE = [0xd88a5a, 0xe8b07a, 0xc87a4a, 0xf0c890, 0xd8a070, 0xb86a4a];
  const keep = clearOf([[-30, 30, -260, 90], [RIV - 18, RIV + 18, -900, 400], [-60, -20, -150, -60], [26, 56, -6, 42]]);
  fill(g, { x: [-260, 260], z: [-380, 180], step: 20, size: [11, 16], colors: ADOBE, roof: 0xb8784a, keep: (x, z, r) => keep(x, z, r) && Math.hypot(x, z + 80) < 290, hgt: () => [8, 16] });
  for (let k = 0; k < 18; k++) { const side = k % 2 ? 1 : -1, z = 60 - Math.floor(k / 2) * 30; const q = block(g, side * 20, z, 13, 12, 9 + rnd() * 6, pick(ADOBE), { roof: 0xb8784a, ry: -side * Math.PI / 2 });
    if (k % 3 === 0) mesh(new THREE.SphereGeometry(4, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0xf2e2c0), 0, q.children[0].geometry.parameters.height + 1, 0, q); }
  // cactus, palms that only show when it's green again, dunes, tumbleweeds
  const cact = (x, z, s) => { const q = sub(g, x, 0, z, 0, s), m = std(0x4a8a3a); mesh(new THREE.CylinderGeometry(1.4, 1.6, 10, 8), m, 0, 5, 0, q); for (const sx of [-1, 1]) { mesh(new THREE.CylinderGeometry(0.8, 0.8, 4, 8), m, sx * 2.2, 6, 0, q).rotation.z = Math.PI / 2; mesh(new THREE.CylinderGeometry(0.8, 0.8, 4, 8), m, sx * 3.6, 8, 0, q); } };
  for (let k = 0; k < 30; k++) { const a = rnd() * Math.PI * 2, r = 40 + rnd() * 300; const x = Math.cos(a) * r, z = Math.sin(a) * r - 60; if (keep(x, z, 4)) cact(x, z, 0.6 + rnd() * 0.5); }
  for (let i = 0; i < 26; i++) { const a = rnd() * Math.PI * 2, r = 600 + rnd() * 500; mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0xe0b070, { roughness: 1 }), Math.cos(a) * r, 0, Math.sin(a) * r, g, false).scale.set(160 + rnd() * 100, 50 + rnd() * 50, 120); }
  const green = sub(g, 0, 0, 0); green.visible = false;
  for (let k = 0; k < 40; k++) { const z = 60 - k * 18; tree(RIV + (k % 2 ? 17 : -17), z, 0.9, green); }
  for (let i = 0; i < 300; i++) { const c3 = pick([0xe8302a, 0xf2c41a, 0xe85a9a, 0xffffff, 0x9a5ae8]); mesh(new THREE.SphereGeometry(0.45, 8, 6), std(c3), (rnd() - 0.5) * 200, 0.4, 80 - rnd() * 320, green, false); }
  const weeds = []; for (let k = 0; k < 8; k++) { const w = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(1.4, 1)), new THREE.LineBasicMaterial({ color: 0x8a6a3a })); g.add(w); w.userData = { z: 40 - k * 30, ph: k * 0.37 }; weeds.push(w); }
  // the mayor's house with the water stall, and the machine behind it
  const MH = [-40, -110];
  { const q = sub(g, MH[0], 0, MH[1]); mesh(box(34, 18, 22), std(0xf2a8c0), 0, 9, 0, q); mesh(new THREE.SphereGeometry(9, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), std(0xe0b030, { metalness: 0.8, roughness: 0.25 }), 0, 18, 0, q);
    mesh(new THREE.PlaneGeometry(16, 3), std(0xffffff, { map: label("MAYOR", 512, 100, "#6a1d22", "#ffe9a8", "900 72px Arial Black") }), 0, 14.5, 11.05, q, false); for (const sx of [-11, 11]) mesh(box(5, 5, 0.3), glassLit, sx, 9, 11.1, q, false); mesh(box(5, 8, 0.3), std(0x6a3a20), 0, 4, 11.12, q, false); }
  const stall = sub(g, 9, 0, 34); { mesh(box(10, 3.2, 3), std(0x8a5a32), 0, 1.6, 0, stall); mesh(box(10.4, 0.4, 3.4), std(0xe0b030, { metalness: 0.7 }), 0, 3.4, 0, stall);
    for (const sx of [-4.8, 4.8]) mesh(box(0.3, 6, 0.3), std(0x6a4024), sx, 3, -1.2, stall); mesh(box(11, 0.4, 4.4), std(0xd0402a), 0, 6.2, -0.4, stall);
    for (let k = 0; k < 8; k++) { const b = handProp("goldbottle"); b.position.set(-4 + k * 1.1, 3.8, (k % 2) * 0.6 - 0.3); stall.add(b); }
    mesh(new THREE.PlaneGeometry(6, 1.8), std(0xffffff, { map: label("WATER 10 COINS", 512, 150, "#fbf6e8", "#b8261e", "900 64px Arial Black") }), 0, 5, 1.6, stall, false); }
  const M = sub(g, MH[0], 0, MH[1] - 40); CITY_SHOT.tearMachine = M;
  const steel = std(0x9aa4b0, { metalness: 0.75, roughness: 0.3 });
  mesh(new THREE.CylinderGeometry(9, 9, 22, 24), std(0xdff4ff, { transparent: true, opacity: 0.35, roughness: 0.05 }), 0, 11, 0, M, false); const lvl = mesh(new THREE.CylinderGeometry(8.6, 8.6, 14, 24), std(0x5ab4ff, { emissive: 0x2a7ad8, emissiveIntensity: 0.6, transparent: true, opacity: 0.85 }), 0, 7, 0, M, false);
  for (const y of [0.5, 22]) mesh(new THREE.CylinderGeometry(9.6, 9.6, 1.2, 24), steel, 0, y, 0, M);
  mesh(new THREE.PlaneGeometry(12, 2.4), std(0xffffff, { map: label("TEARS", 512, 100, "#1a2a3a", "#8ad8ff", "900 72px Arial Black"), emissive: 0x3a9ad8, emissiveIntensity: 0.4 }), 0, 24.5, 9.7, M, false);
  const pipes = []; for (let k = 0; k < 9; k++) { const a = -Math.PI * 0.1 - k / 8 * Math.PI * 0.8, L2 = 60 + (k % 3) * 20, p2 = mesh(new THREE.CylinderGeometry(0.7, 0.7, L2, 10), steel, Math.cos(a) * (L2 / 2 + 9), 16, Math.sin(a) * (L2 / 2 + 9) * -1, M);
    p2.rotation.z = Math.PI / 2; p2.rotation.y = a; pipes.push([a, L2]); for (let j = 1; j < 4; j++) mesh(new THREE.CylinderGeometry(0.4, 0.4, 16, 6), std(0x6a6a70), Math.cos(a) * (9 + L2 * j / 4), 8, -Math.sin(a) * (9 + L2 * j / 4), M); }
  const lever = sub(M, 13, 2, 8); CITY_SHOT.tearLever = lever; mesh(box(2.4, 4, 2.4), std(0x3a3a40), 0, 0, 0, lever); const arm = sub(lever, 0, 2, 0); mesh(box(0.5, 7, 0.5), steel, 0, 3.5, 0, arm); mesh(new THREE.SphereGeometry(1.1, 12, 10), std(0xd02020), 0, 7.2, 0, arm);
  for (let k = 0; k < 5; k++) { const gg = mesh(new THREE.CircleGeometry(1.4, 20), std(0xffffff, { map: clockTex(`${k + 2}:${k * 10 + 5}`) }), -6 + k * 3, 14, 9.3, M, false); }
  const conv = sub(M, -16, 0, 6); mesh(box(14, 3, 4), std(0x3a3a40), 0, 1.5, 0, conv); for (let k = 0; k < 6; k++) { const b = handProp("goldbottle"); b.scale.setScalar(1.4); b.position.set(-5.5 + k * 2.2, 3.5, 0); conv.add(b); }
  const sprays = []; for (let k = 0; k < 120; k++) { const d = mesh(new THREE.SphereGeometry(0.35, 6, 4), std(0x8ad8ff, { transparent: true, opacity: 0.8, emissive: 0x3a9ad8, emissiveIntensity: 0.5 }), 0, 0, 0, M, false); d.userData = { p: pipes[k % pipes.length], f: 0.2 + rnd() * 0.7, ph: rnd(), s: rnd() < 0.5 ? 1 : -1 }; d.visible = false; sprays.push(d); }
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "desert") return;
    const gr = !!sh.green; ground.material.map = gr ? grassT : sandT; ground.material.needsUpdate = true; green.visible = gr; water.visible = gr || !!sh.burst; bed.visible = !gr;
    water.position.y = sh.burst && !gr ? 0.2 + 0.4 * ss(0, 1, u) : 0.35; if (water.visible) water.material.map = null;
    weeds.forEach((w) => { const x = -40 + ((t * 8 + w.userData.ph * 100) % 80); w.position.set(x, 1.4 + 0.5 * Math.abs(Math.sin(t * 4 + w.userData.ph)), w.userData.z); w.rotation.z = -t * 3; w.visible = !gr; });
    arm.rotation.x = sh.lever ? -1.2 * ss(0.1, 0.5, u) : 0; lvl.scale.y = sh.burst ? 1 - 0.8 * ss(0, 1, u) : 1;
    sprays.forEach((d) => { d.visible = !!sh.burst; if (!d.visible) return; const [a, L2] = d.userData.p, r = 9 + L2 * d.userData.f, k = (t * 1.2 + d.userData.ph) % 1;
      d.position.set(Math.cos(a) * r + d.userData.s * k * 3, 16 + 6 * k - 22 * k * k, -Math.sin(a) * r + k * 2); }); });
  CITY_VIEW.desert = { c: [0, 10, -60], r: 230, h: 100, yaw: 0.55 };
  cityStage("desert", "desert", { at: [0, 30], sky: "desert", box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("desertriver", "desert", { at: [RIV - 22, 18], yaw: -Math.PI / 2, sky: "desert", box: { x: [-10, 10], z: [-3, 8] } });
  cityStage("mayorhouse", "desert", { at: [MH[0] + 10, MH[1] + 26], sky: "desert", box: { x: [-12, 12], z: [-4, 8] } });
  cityStage("tearmachine", "desert", { at: [MH[0] + 4, MH[1] - 22], sky: "desert", box: { x: [-10, 10], z: [-3, 8] } });
  seed = seed0;
}
// ---------- 35. the town inside a bottle floating on the ocean
{
  const seed0 = seed; seed = 3501;
  const g = placeGroup("bottle", 26), { fill, clearOf } = CITY_FILL;
  const sea = flat(g, 8000, 8000, std(0x1e70b0, { roughness: 0.12, metalness: 0.25 }), 0, 0, 0); CITY_SHOT.bottleSea = sea;
  const foam = []; for (let k = 0; k < 2; k++) { const f = mesh(new THREE.RingGeometry(56 + k * 6, 59 + k * 6, 64), std(0xffffff, { transparent: true, opacity: 0.4 }), 0, 0.2, 0, g, false); f.rotation.x = -Math.PI / 2; f.scale.set(2.6, 1, 1); foam.push(f); }
  const B = sub(g, 0, 38, 0); CITY_SHOT.bottle = B;
  const glass = std(0xc8f0e0, { transparent: true, opacity: 0.2, roughness: 0.04, metalness: 0.25, side: THREE.DoubleSide, depthWrite: false });
  const body = mesh(new THREE.CylinderGeometry(55, 55, 260, 64, 1, true), glass, 0, 0, 0, B, false); body.rotation.z = Math.PI / 2;
  const endc = mesh(new THREE.SphereGeometry(55, 48, 24, 0, Math.PI), glass, -130, 0, 0, B, false); endc.rotation.y = Math.PI / 2; endc.rotation.z = 0; endc.rotation.y = -Math.PI / 2;
  const sh2 = mesh(new THREE.CylinderGeometry(18, 55, 50, 64, 1, true), glass, 155, 0, 0, B, false); sh2.rotation.z = -Math.PI / 2;
  const neck = mesh(new THREE.CylinderGeometry(18, 18, 70, 48, 1, true), glass, 215, 0, 0, B, false); neck.rotation.z = Math.PI / 2;
  const rim = mesh(new THREE.TorusGeometry(18.5, 1.6, 10, 40), glass, 250, 0, 0, B, false); rim.rotation.y = Math.PI / 2;
  const corkT = canvasTex(256, 256, (x) => { x.fillStyle = "#c8945a"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 900; i++) { x.fillStyle = pick(["#a87a44", "#d8a86a", "#b8844e"]); x.fillRect(rnd() * 256, rnd() * 256, 3, 3); } });
  const cork = mesh(new THREE.CylinderGeometry(17.6, 17.6, 34, 40), std(0xffffff, { map: corkT, roughness: 1 }), 248, 0, 0, B); cork.rotation.z = Math.PI / 2;
  const carveM = std(0xffffff, { map: corkT, roughness: 1 }); CITY_SHOT.corkFace = carveM;
  const cf = mesh(new THREE.CircleGeometry(17.4, 40), carveM, 230.9, 0, 0, B, false); cf.rotation.y = -Math.PI / 2;
  // the floor inside, and the town on it
  const FY = -30, FW = 2 * Math.sqrt(55 * 55 - 30 * 30);
  mesh(box(250, 3, FW), std(0x6aaa4a, { roughness: 1 }), -5, FY - 1.5, 0, B);
  const ribM = std(0xe8fff4, { transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.3, depthWrite: false });
  for (let k = 0; k < 7; k++) { const rb = mesh(new THREE.TorusGeometry(55.2, 0.35, 6, 64), ribM, -120 + k * 40, 0, 0, B, false); rb.rotation.y = Math.PI / 2; }
  for (const a of [0.9, 1.3, 1.9, 2.3]) { const st3 = mesh(new THREE.PlaneGeometry(250, 3), std(0xffffff, { transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }), -5, Math.sin(a) * 54.6, Math.cos(a) * 54.6, B, false); st3.rotation.x = -a + Math.PI / 2; }
  const tn = sub(B, 0, FY, 0);
  mesh(box(46, 1, 22), std(0x9a7a50, { roughness: 0.8 }), 212, -14.5, 0, B);
  flat(tn, 250, 10, std(0xc4beb2), -5, 0.03, 8); flat(tn, 10, FW - 4, std(0xc4beb2), -40, 0.04, 0);
  const field = sub(tn, 70, 0, -4); flat(field, 46, 30, std(0x3aa04a), 0, 0.05, 0); for (const sx of [-1, 1]) { flat(field, 0.5, 30, std(0xffffff), sx * 22.5, 0.07, 0); const gq = sub(field, sx * 22, 0, 0); for (const z of [-3.5, 3.5]) mesh(box(0.4, 4, 0.4), std(0xffffff), 0, 2, z, gq); mesh(box(0.4, 0.4, 7.4), std(0xffffff), 0, 4, 0, gq); }
  flat(field, 46, 0.5, std(0xffffff), 0, 0.07, -15); flat(field, 46, 0.5, std(0xffffff), 0, 0.07, 15); flat(field, 0.5, 30, std(0xffffff), 0, 0.07, 0);
  const ball = mesh(new THREE.SphereGeometry(0.8, 16, 12), std(0xffffff, { map: checkTex("#ffffff", "#222222") }), 0, 0.8, 0, field); CITY_SHOT.bottleBall = ball;
  const bk = sub(tn, -10, 0, -14); mesh(box(18, 12, 10), std(0xf2c4a0), 0, 6, -5, bk); mesh(new THREE.PlaneGeometry(13, 2.6), std(0xffffff, { map: label("BAKERY", 512, 100, "#3a2418", "#ffd890", "900 72px Arial Black") }), 0, 9.5, 0.1, bk, false); mesh(box(10, 4, 0.3), glassLit, 0, 3.6, 0.12, bk, false);
  const sc = sub(tn, -64, 0, -14); mesh(box(24, 13, 10), std(0xb85a3a), 0, 6.5, -5, sc); mesh(new THREE.PlaneGeometry(14, 2.6), std(0xffffff, { map: label("SCHOOL", 512, 100, "#2a2a30", "#ffe9a8", "900 72px Arial Black") }), 0, 10.5, 0.1, sc, false);
  const keep = clearOf([[-130, 120, 2, 14], [-46, -34, -40, 40], [46, 94, -20, 12], [-20, 0, -20, -8], [-77, -51, -20, -8], [-60, -20, 0, 20]]);
  fill(tn, { x: [-125, 120], z: [-38, 38], step: 11, size: [8, 10], colors: [0xf2d8b0, 0xe8b8a0, 0xbfe0d0, 0xf6e8a8, 0xd8c8e8, 0xa8c8e8], roof: 0x8a4a3a, spire: 0x2a7a8a, lit: true,
    keep: (x, z, r) => keep(x, z, r) && Math.abs(z) + r < FW / 2 - 2, hgt: (x, z) => [8, Math.min(20, Math.sqrt(55 * 55 - z * z) + 30 - 8)] });
  for (let k = 0; k < 14; k++) tree(-120 + k * 18, 15.5, 0.6, tn);
  for (let k = 0; k < 8; k++) lamp(-110 + k * 30, 2.5, 0, tn, 0);
  // the worlds outside: the open sea, a beach, a shelf in a giant girl's room
  const beach = sub(g, 0, 0, 0); beach.visible = false; flat(beach, 8000, 8000, std(0xf0d8a8, { roughness: 1 }), 0, 0.5, 0);
  const shelf = sub(g, 0, 0, 0); shelf.visible = false;
  { mesh(box(900, 14, 260), std(0xb88a5a, { roughness: 0.7 }), 0, -24, 0, shelf); const wall = mesh(new THREE.PlaneGeometry(4000, 3000), std(0xffffff, { map: canvasTex(256, 256, (x) => { x.fillStyle = "#f4d8e0"; x.fillRect(0, 0, 256, 256); x.fillStyle = "#f8e8ee"; for (let i = 0; i < 8; i++) x.fillRect(i * 32, 0, 12, 256); }, [30, 20]) }), 0, 600, -260, shelf, false);
    const shellG = sub(shelf, -260, -17, 60, 0.4); for (let k = 0; k < 9; k++) { const r2 = mesh(new THREE.ConeGeometry(14, 90, 3), std(k % 2 ? 0xf6c8b0 : 0xf2b8a0, { roughness: 0.5 }), Math.cos(k / 8 * Math.PI - Math.PI / 2) * 30, 20, 0, shellG); r2.rotation.z = -(k / 8 * Math.PI - Math.PI / 2) * 0.9; r2.rotation.x = -1.3; }
    mesh(new THREE.PlaneGeometry(1200, 3000), std(0x8ac8ff, { emissive: 0xbfe6ff, emissiveIntensity: 0.6 }), 400, 600, -259, shelf, false); }
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "bottle") return; const w = sh.world || "sea";
    sea.visible = w === "sea"; foam.forEach((f, k) => { f.visible = w === "sea"; f.material.opacity = 0.25 + 0.15 * Math.sin(t * 1.5 + k); }); beach.visible = w === "beach"; shelf.visible = w === "shelf";
    C31.roll = w === "sea" ? (sh.tilt ? 0.07 * Math.sin(t * 2.2) : 0.012 * Math.sin(t * 0.8)) : 0;
    ball.position.x = sh.tilt ? 18 * Math.sin(t * 2.2) : 0; ball.rotation.z = -ball.position.x / 0.8;
    const txt = String(sh.carve || ""); if (carveM.userData.txt !== txt) { carveM.map = txt ? canvasTex(512, 512, (x) => { x.drawImage(corkT.image, 0, 0, 512, 512); x.fillStyle = "#4a2a12"; x.font = "900 40px Georgia"; x.textAlign = "center"; x.textBaseline = "middle";
      txt.split("|").forEach((l, i, a) => x.fillText(l, 256, 280 + (i - (a.length - 1) / 2) * 48)); }) : corkT; carveM.needsUpdate = true; carveM.userData.txt = txt; } });
  CITY_VIEW.bottle = { c: [60, 30, 0], r: 300, h: 150, yaw: 0.9 };
  cityStage("bottle", "bottle", { at: [-20, 16], ground: 38 + FY, box: { x: [-10, 10], z: [-4, 6] } });
  cityStage("bottlefield", "bottle", { at: [70, 10], ground: 38 + FY, box: { x: [-14, 14], z: [-4, 6] } });
  cityStage("bottleneck", "bottle", { at: [214, 0], ground: 38 - 14, yaw: -Math.PI / 2, box: { x: [-3, 3], z: [-2, 6] } });
  cityStage("bottleglass", "bottle", { at: [70, 0], yaw: Math.PI, ground: 38 + FY, box: { x: [-8, 8], z: [-3, 3] }, giant: [0, -150, -150], giantScale: 40 });
  seed = seed0;
}
// ---------- 36. the polar town: six months of night, and the sun is a giant firefly asleep at the edge of the world
{
  const seed0 = seed; seed = 3601;
  const g = placeGroup("polar", 27), { fill, clearOf, block } = CITY_FILL;
  const snowT = canvasTex(256, 256, (x) => { x.fillStyle = "#dfe8f2"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 700; i++) { x.fillStyle = rnd() < 0.5 ? "rgba(180,196,214,0.4)" : "rgba(255,255,255,0.6)"; x.fillRect(rnd() * 256, rnd() * 256, 3, 3); } }, [60, 60]);
  const snow = std(0xffffff, { map: snowT, roughness: 1 });
  flat(g, 2400, 2000, snow, 0, 0, 0);   // the world ends at z = 1000
  flat(g, 16, 400, std(0xc8d4e0, { roughness: 0.9 }), 0, 0.04, -80);
  const snowRoof = std(0xf4f8fc, { roughness: 1 });
  for (let k = 0; k < 22; k++) { const side = k % 2 ? 1 : -1, z = 70 - Math.floor(k / 2) * 26, i = (k * 3 + 2) % 16; const q = houseAt(g, side * 26, z, -side * Math.PI / 2, 0.9, i);
    mesh(box(20, 1.2, 15), snowRoof, 0, (i % 4 === 1 || (i % 4 === 0 && i % 8 < 4)) ? 15.8 : i % 4 === 3 ? 8.8 : 13.5, -6, q); if (k % 2 === 0) lamp(side * 11, z - 6, side > 0 ? -Math.PI / 2 : Math.PI / 2, g, 0); }
  const keep = clearOf([[-40, 40, -300, 110], [-60, 60, -420, -290]]);
  fill(g, { x: [-260, 260], z: [-380, 200], step: 22, size: [12, 17], colors: [0xc87a5a, 0x8a5a4a, 0xd8b890, 0x7a8aa8, 0xa86a5a], lit: true, snow: true, roof: 0x6a3a2a, keep: (x, z, r) => keep(x, z, r) && Math.hypot(x, z + 80) < 300, hgt: () => [10, 26] });
  const pl = []; for (let i = 0; i < 500; i++) { const a = rnd() * Math.PI * 2, r = 300 + rnd() * 500; pl.push([Math.cos(a) * r, Math.sin(a) * r - 80, 1.6 + rnd() * 1.8]); } pines(pl, g);
  // the bakery front
  const bk = sub(g, -26, 0, 96, Math.PI / 2); mesh(box(18, 14, 12), std(0xe8c8a0), 0, 7, -6, bk); mesh(box(20, 1.2, 14), snowRoof, 0, 14.6, -6, bk);
  mesh(new THREE.PlaneGeometry(14, 3), std(0xffffff, { map: label("BAKERY", 512, 110, "#3a2418", "#ffd890", "900 80px Arial Black"), emissive: 0xffffff, emissiveIntensity: 0.2 }), 0, 11, 0.1, bk, false);
  const bwin = mesh(box(12, 5, 0.3), glassLit, 0, 4, 0.12, bk, false); for (let k = 0; k < 6; k++) mesh(new THREE.SphereGeometry(0.7, 10, 8), std(0xd89a4a), -5 + k * 2, 2.3, 0.6, bk).scale.set(1.4, 0.7, 0.8);
  // the sunrise hill behind the town
  const hill = mesh(new THREE.SphereGeometry(70, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), snow, 0, 0, -350, g); hill.scale.y = 0.5;
  for (let k = 0; k < 7; k++) { const f = sub(g, -18 + k * 6, 35, -334); mesh(new THREE.CylinderGeometry(0.15, 0.15, 6, 6), std(0x6a4a30), 0, 3, 0, f); mesh(box(2, 1.2, 0.1), std(BRIGHT[k % 6]), 1, 5.3, 0, f); }
  // the aurora: soft ribbons that wave
  const aur = []; for (let k = 0; k < 5; k++) { const geo = new THREE.PlaneGeometry(900, 120, 60, 1); const c3 = [0x3affa0, 0x6affd0, 0xa06aff, 0x3ad8ff, 0x8aff6a][k];
    const m3 = new THREE.MeshBasicMaterial({ color: c3, transparent: true, opacity: 0.32, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const a = mesh(geo, m3, -100 + k * 60, 260 + k * 30, -700 - k * 90, g, false); a.userData.base = geo.attributes.position.array.slice(); a.userData.k = k; aur.push(a); }
  // the frozen lake, the last farm, the edge of the world
  const LAKE = [700, -200]; { const l = mesh(new THREE.CircleGeometry(180, 48), std(0xa8d8f0, { roughness: 0.06, metalness: 0.3 }), LAKE[0], 0.08, LAKE[1], g, false); l.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 12; i++) { const a = rnd() * Math.PI * 2, r = 400 + rnd() * 200; mesh(new THREE.ConeGeometry(120 + rnd() * 80, 160 + rnd() * 120, 6), std(0xe8f0f8, { flatShading: true }), LAKE[0] + Math.cos(a) * r, 60, LAKE[1] + Math.sin(a) * r, g, false); } }
  const FARM = [-700, 300]; { const q = sub(g, FARM[0], 0, FARM[1]); mesh(box(26, 16, 18), std(0xa83a2a), 0, 8, -14, q); const r2 = gable(28, 20, 9, snowRoof); r2.position.set(0, 16, -14); q.add(r2);
    mesh(box(9, 11, 0.4), std(0xf4f0e6), 0, 5.5, -4.8, q); for (let k = 0; k < 10; k++) mesh(box(0.5, 3, 0.5), std(0x6a4a30), -24 + k * 5, 1.5, 6, q); mesh(box(48, 0.4, 0.3), std(0x6a4a30), -2, 2.6, 6, q);
    const sg = sub(q, 16, 0, 8); mesh(box(0.4, 5, 0.4), std(0x6a4a30), 0, 2.5, 0, sg); mesh(new THREE.PlaneGeometry(6, 2.2), std(0xffffff, { map: label("LAST FARM", 512, 180, "#fbf6e8", "#2a2a30", "900 80px Arial Black") }), 0, 4.6, 0.25, sg, false); }
  const EDGE = 1000; { const cliff = mesh(box(2400, 300, 4), std(0x8a9aaa, { roughness: 1, flatShading: true }), 0, -150, EDGE + 2, g); for (let i = 0; i < 90; i++) { const s3 = mesh(new THREE.SphereGeometry(0.6 + rnd() * 1.2, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }), (rnd() - 0.5) * 900, -40 - rnd() * 300, EDGE + 60 + rnd() * 400, g, false); } }
  // the firefly
  const FF = sub(g, 10, 0, EDGE - 46, 0, 2.6); CITY_SHOT.firefly = FF;
  const glow = std(0xfff6a0, { emissive: 0xffe060, emissiveIntensity: 2.6, roughness: 0.4 }), shellF = std(0x2a2a3a, { roughness: 0.4, metalness: 0.2 });
  const ab = mesh(new THREE.SphereGeometry(10, 32, 20), glow, -14, 9, 0, FF, false); ab.scale.set(1.5, 1, 1);
  mesh(new THREE.SphereGeometry(7, 24, 16), shellF, 4, 9, 0, FF); const fh = sub(FF, 14, 10, 0); mesh(new THREE.SphereGeometry(5, 20, 14), std(0x3a3a4a), 0, 0, 0, fh);
  const fEyes = []; for (const s of [-1, 1]) { const e = mesh(new THREE.SphereGeometry(2.2, 14, 10), std(0x111111, { roughness: 0.2 }), 2.6, 1.4, s * 3.2, fh); const lid = mesh(new THREE.SphereGeometry(2.35, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), std(0x3a3a4a), 2.6, 1.4, s * 3.2, fh); lid.rotation.z = -0.9; fEyes.push(lid);
    const an = mesh(new THREE.CylinderGeometry(0.25, 0.25, 9, 6), std(0x2a2a3a), 2, 7, s * 2.5, fh); an.rotation.x = s * 0.4; an.rotation.z = -0.3; mesh(new THREE.SphereGeometry(0.8, 10, 8), glow, 3.3, 11.2, s * 4.3, fh, false); }
  const wingsF = []; for (const s of [-1, 1]) { const w = sub(FF, 2, 14, s * 3); const m4 = mesh(new THREE.SphereGeometry(1, 20, 12), std(0xdff4ff, { transparent: true, opacity: 0.45, roughness: 0.1, side: THREE.DoubleSide }), -8, 0, s * 8, w, false); m4.scale.set(14, 0.6, 7); w.userData.s = s; wingsF.push(w); }
  for (let k = 0; k < 6; k++) { const s = k < 3 ? -1 : 1; const lg = mesh(new THREE.CylinderGeometry(0.4, 0.3, 8, 6), std(0x2a2a3a), -4 + (k % 3) * 6, 3, s * 6, FF); lg.rotation.x = s * 0.8; }
  const flight = sub(g, 0, 0, 0); CITY_SHOT.fireflyLight = new THREE.PointLight(0xffe080, 0, 260, 1.2); FF.add(CITY_SHOT.fireflyLight); CITY_SHOT.fireflyLight.position.set(-14, 12, 0);
  // the firefly as the sun over the town (morning)
  const sunF = sub(g, 0, 160, -500); sunF.visible = false; CITY_SHOT.fireflySun = sunF; mesh(new THREE.SphereGeometry(28, 32, 20), new THREE.MeshBasicMaterial({ color: 0xfff2a0, fog: false }), 0, 0, 0, sunF, false);
  for (const s of [-1, 1]) { const m5 = mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial({ color: 0xe8f6ff, transparent: true, opacity: 0.5, fog: false }), 0, 22, s * 30, sunF, false); m5.scale.set(30, 2, 22); }
  const lampHeads = []; g.traverse((o) => { if (o.isMesh && o.material === lampHead) lampHeads.push(o); });
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "polar") return;
    aur.forEach((a) => { const p = a.geometry.attributes.position.array, b = a.userData.base; for (let i = 0; i < p.length; i += 3) { p[i + 2] = b[i + 2] + 40 * Math.sin(b[i] / 120 + t * 0.5 + a.userData.k); p[i + 1] = b[i + 1] + 14 * Math.sin(b[i] / 70 - t * 0.7); } a.geometry.attributes.position.needsUpdate = true; a.visible = !sh.sunUp; });
    const awake = !!sh.wake || !!sh.fly; fEyes.forEach((l) => { l.visible = !awake; }); glow.emissiveIntensity = awake ? 1.6 : 0.9 + 0.25 * Math.sin(t * 1.5);
    CITY_SHOT.fireflyLight.intensity = awake ? 300 : 120; FF.position.y = sh.fly ? 70 * ss(0.15, 1, u) : 0; FF.rotation.z = sh.fly ? 0.3 * ss(0, 0.4, u) : 0;
    wingsF.forEach((w) => { w.rotation.x = sh.fly || sh.wake ? w.userData.s * (0.2 + 0.6 * Math.abs(Math.sin(t * 14))) : w.userData.s * 0.1; });
    sunF.visible = !!sh.sunUp; if (sh.sunUp) sunF.position.y = 120 + 50 * ss(0, 1, u);
    const dim = sh.dim != null ? +sh.dim : 0; lampHead.emissiveIntensity = TM.lamp * (1 - dim) * (dim > 0 ? (Math.floor(t * 7) % 4 ? 1 : 0.4) : 1); bwin.material = dim > 0.5 ? glassDay : glassLit; });
  CITY_VIEW.polar = { c: [0, 20, -80], r: 230, h: 90, yaw: 0.5 };
  cityStage("polar", "polar", { at: [0, 30], sky: "aurora", box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("polarbakery", "polar", { at: [-12, 96], yaw: Math.PI / 2, sky: "aurora", box: { x: [-8, 8], z: [-3, 4] } });
  cityStage("polarhill", "polar", { at: [0, -322], ground: 35, sky: "aurora", box: { x: [-14, 14], z: [-4, 8] } });
  cityStage("frozenlake", "polar", { at: [LAKE[0], LAKE[1] + 150], sky: "aurora", box: { x: [-10, 10], z: [-4, 8] } });
  cityStage("lastfarm", "polar", { at: [FARM[0] + 4, FARM[1] + 22], sky: "aurora", box: { x: [-10, 10], z: [-3, 8] } });
  cityStage("edge", "polar", { at: [-6, EDGE - 118], yaw: Math.PI, sky: "aurora", box: { x: [-12, 12], z: [-4, 8] } });
  seed = seed0;
}
// ---------- 37. the town at the bottom of a giant hourglass
{
  const seed0 = seed; seed = 3701;
  const g = placeGroup("hourglass", 28), { fill, clearOf } = CITY_FILL;
  const sandT = canvasTex(256, 256, (x) => { x.fillStyle = "#e6c48a"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 500; i++) { x.fillStyle = pick(["#d8b47a", "#f0d49a", "#caa46a"]); x.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 4, 2); } }, [20, 20]);
  const R0 = 200, NECK = 400;
  const prof = []; for (let k = 0; k <= 40; k++) { const f = k / 40, y = f * NECK, r = Math.max(12, R0 * Math.cos(f * Math.PI / 2) ** 0.9 + (f > 0.85 ? 0 : 6)); prof.push(new THREE.Vector2(r, y)); }
  const glassM = std(0xe0f4ff, { transparent: true, opacity: 0.12, roughness: 0.04, metalness: 0.25, side: THREE.DoubleSide, depthWrite: false });
  mesh(new THREE.LatheGeometry(prof, 64), glassM, 0, 0, 0, g, false); const up = mesh(new THREE.LatheGeometry(prof, 64), glassM, 0, 2 * NECK, 0, g, false); up.scale.y = -1;
  const wood = std(0x8a5a32, { roughness: 0.6 });
  mesh(new THREE.CylinderGeometry(240, 240, 20, 64), wood, 0, -10, 0, g); mesh(new THREE.CylinderGeometry(240, 240, 20, 64), wood, 0, 2 * NECK + 10, 0, g);
  for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + Math.PI / 4; mesh(new THREE.CylinderGeometry(9, 9, 2 * NECK, 16), wood, Math.cos(a) * 228, NECK, Math.sin(a) * 228, g); }
  const upSand = mesh(new THREE.ConeGeometry(150, 300, 48), std(0xffffff, { map: sandT, roughness: 1 }), 0, NECK + 190, 0, g); upSand.rotation.x = Math.PI;
  mesh(new THREE.CylinderGeometry(150, 150, 90, 48), std(0xffffff, { map: sandT, roughness: 1 }), 0, NECK + 380 - 45 + 0, 0, g);
  flat(g, 6000, 6000, std(0xc8a070, { roughness: 1 }), 0, -20, 0);
  // inside: the town
  const floor = mesh(new THREE.CircleGeometry(R0 + 6, 64), std(0x6aa04a, { roughness: 1 }), 0, 0.02, 0, g, false); floor.rotation.x = -Math.PI / 2;
  const pile = mesh(new THREE.ConeGeometry(26, 14, 32), std(0xffffff, { map: sandT, roughness: 1 }), 0, 7, -60, g);
  const stream = mesh(new THREE.CylinderGeometry(2.2, 2.2, NECK, 12), std(0xe6c48a, { roughness: 1, emissive: 0x6a4a20, emissiveIntensity: 0.15 }), 0, NECK / 2, -60, g, false); stream.position.x = 0; stream.position.z = 0; pile.position.z = 0;
  flat(g, 14, 400, std(0xc4beb2), 0, 0.04, 0); flat(g, 400, 14, std(0xc4beb2), 0, 0.05, 0);
  const keep = clearOf([[-12, 12, -200, 200], [-200, 200, -12, 12], [-34, 34, -34, 34], [20, 60, 40, 80], [-70, -30, 30, 70]]);
  for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2 + 0.13, r = 52 + (k % 2) * 30; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (keep(x, z, 9)) houseAt(g, x, z, -a - Math.PI / 2, 0.8, k % 16); }
  fill(g, { x: [-180, 180], z: [-180, 180], step: 17, size: [10, 14], colors: [0xf2d8b0, 0xe8b8a0, 0xbfe0d0, 0xf6e8a8, 0xd8c8e8, 0xc8a888], roof: 0x7a4a3a, spire: 0x8a3a2a,
    used: [], keep: (x, z, r) => keep(x, z, r) && Math.hypot(x, z) + r < R0 - 10 && Math.hypot(x, z) > 95, hgt: (x, z) => [10, Math.hypot(x, z) > 150 ? 34 : 22] });
  for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2, x = Math.cos(a) * 40, z = Math.sin(a) * 40; if (Math.abs(x) > 16) tree(x, z, 0.8, g); }
  // the falling sand everywhere
  const N = 900, pos = new Float32Array(N * 3), seeds = []; for (let i = 0; i < N; i++) { const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * 190; seeds.push([Math.cos(a) * r, rnd() * 300, Math.sin(a) * r, 0.6 + rnd() * 0.8]); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const fallen = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xe8c890, size: 0.9, sizeAttenuation: true })); g.add(fallen); fallen.frustumCulled = false;
  // the rope on the glass, the ledge at the neck
  const RW = [0, 0, 186]; mesh(new THREE.CylinderGeometry(0.3, 0.3, 160, 6), std(0xc8a070), RW[0] + 2.5, 80, RW[2] - 6, g, false);
  { const lg = sub(g, 0, NECK - 30, 0); mesh(new THREE.CylinderGeometry(15, 15, 1.2, 32), std(0x9a7a50, { roughness: 0.8 }), 0, 0, 0, lg); }
  CITY_TICK.push((t, sh, st) => { if (st.place !== "hourglass") return; const cp = camera.position;
    for (let i = 0; i < N; i++) { const [x, y0, z, sp] = seeds[i]; const y = ((y0 - t * 6 * sp) % 300 + 300) % 300; pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z; } geo.attributes.position.needsUpdate = true;
    stream.material.map = null; stream.scale.x = stream.scale.z = 1 + 0.1 * Math.sin(t * 20); });
  CITY_VIEW.hourglass = { c: [0, 240, 0], r: 640, h: 120, yaw: 0.5 };
  cityStage("hourtown", "hourglass", { sky: "clear", at: [0, 34], box: { x: [-9, 9], z: [-4, 8] } });
  cityStage("hourgarden", "hourglass", { sky: "clear", at: [-50, 70], box: { x: [-10, 10], z: [-3, 6] } });
  cityStage("hourwall", "hourglass", { sky: "clear", at: [RW[0], RW[2]], box: { x: [-6, 6], z: [-3, 3] } });
  cityStage("hourtop", "hourglass", { sky: "clear", at: [7, 4], ground: NECK - 29.4, box: { x: [-4, 4], z: [-2, 3] } });
  cityStage("hourplaza", "hourglass", { sky: "clear", at: [0, 62], box: { x: [-12, 12], z: [-4, 8] } });
  seed = seed0;
}
// ---------- 38. the town where the houses have chicken legs (and walk off at night to their clearing in the forest)
{
  const seed0 = seed; seed = 3801;
  const g = placeGroup("legs", 29);
  flat(g, 3000, 3000, std(0x5a9a44, { roughness: 1 }), 0, 0, 0);
  const dirt = canvasTex(128, 128, (x) => { x.fillStyle = "#a8865a"; x.fillRect(0, 0, 128, 128); for (let i = 0; i < 200; i++) { x.fillStyle = pick(["#9a7a50", "#b8946a"]); x.fillRect(rnd() * 128, rnd() * 128, 3, 2); } }, [3, 60]);
  flat(g, 16, 700, std(0xffffff, { map: dirt, roughness: 1 }), 0, 0.03, -150);
  const homes = [];
  for (let k = 0; k < 30; k++) { const side = k % 2 ? 1 : -1, z = 90 - Math.floor(k / 2) * 26, q = C31.legHouse(g, (k * 5 + 3) % 16, 0.9); q.position.set(side * 26 + (rnd() - 0.5) * 4, 0, z); q.rotation.y = -side * Math.PI / 2 + (rnd() - 0.5) * 0.3; q.userData.ph = rnd() * 6; homes.push(q); }
  for (let k = 0; k < 50; k++) { const a = rnd() * Math.PI * 2, r = 80 + rnd() * 220, q = C31.legHouse(g, k % 16, 0.8); q.position.set(Math.cos(a) * r, 0, Math.sin(a) * r - 120); q.rotation.y = rnd() * 6; q.userData.ph = rnd() * 6; homes.push(q); }
  for (let k = 0; k < 20; k++) { const side = k % 2 ? 1 : -1; tree(side * 14, 80 - k * 18, 0.8, g); }
  for (let k = 0; k < 10; k++) lamp(k % 2 ? 9 : -9, 70 - k * 30, k % 2 ? -Math.PI / 2 : Math.PI / 2, g, 0);
  const pl = []; for (let i = 0; i < 600; i++) { const a = rnd() * Math.PI * 2, r = 320 + rnd() * 600, px = Math.cos(a) * r, pz = Math.sin(a) * r - 120; if (Math.hypot(px + 700, pz + 300) < 270 || Math.abs(px + 320) < 50) continue; pl.push([Math.cos(a) * r, Math.sin(a) * r - 120, 1.4 + rnd() * 1.6]); } pines(pl, g);
  // the empty lot (where my house was) and the trail of footprints
  const LOT = [-28, 140]; const lot = sub(g, LOT[0], 0, LOT[1]); flat(lot, 18, 14, std(0xb8b2a6), 0, 0.06, -6); mesh(box(4, 0.15, 2.2), std(0x8a3a2a), 0, 0.12, 2, lot);
  mesh(new THREE.PlaneGeometry(3.4, 1.4), std(0xffffff, { map: label("HOME", 256, 100, "#8a3a2a", "#f4e0b0", "900 60px Arial Black") }), 0, 0.22, 2, lot, false).rotation.x = -Math.PI / 2;
  const printM = std(0x3a2a1a, { roughness: 1, transparent: true, opacity: 0.8 });
  const print = (x, z, ry) => { const q = sub(g, x, 0.07, z, ry); for (const a of [-0.55, 0, 0.55]) { const toe = flat(q, 0.9, 3.4, printM, Math.sin(a) * 1.4, 0, Math.cos(a) * 1.6); toe.rotation.z = -a; } flat(q, 1.4, 1.4, printM, 0, 0, 0); };
  for (let k = 0; k < 30; k++) print(LOT[0] - 6 + (k % 2) * 5 - k * 6, LOT[1] - 14 - k * 3, -2.0);
  // the river with stepping prints on both banks
  const RV = [-320, 60]; { const w = flat(g, 60, 600, std(0x3a8ac8, { roughness: 0.08, metalness: 0.2, emissive: 0x0a2a4a, emissiveIntensity: 0.25 }), RV[0], 0.1, RV[1]);
    for (let k = 0; k < 8; k++) { print(RV[0] + 34 + k * 5, RV[1] - 4 + (k % 2) * 4, -1.57); print(RV[0] - 34 - k * 5, RV[1] - 6 + (k % 2) * 4, -1.57); } for (let k = 0; k < 10; k++) mesh(new THREE.SphereGeometry(1.8, 10, 8), std(0x8a8a86, { flatShading: true }), RV[0] + 28 + rnd() * 6, 0.4, RV[1] - 20 + k * 4, g).scale.y = 0.4; }
  // the clearing: hundreds of houses sitting together like chickens
  const CL = [-700, -300]; const clear = []; { flat(g, 260, 260, std(0x4a8a3a, { roughness: 1 }), CL[0], 0.05, CL[1]);
    for (let k = 0; k < 70; k++) { const a = rnd() * Math.PI * 2, r = 30 + Math.sqrt(rnd()) * 110, q = C31.legHouse(g, k % 16, 0.75); q.position.set(CL[0] + Math.cos(a) * r, 0, CL[1] + Math.sin(a) * r); q.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)) + (rnd() - 0.5) * 0.6; clear.push(q); }
    const ring = []; for (let i = 0; i < 300; i++) { const a = rnd() * Math.PI * 2, r = 150 + rnd() * 90; if (Math.abs(Math.cos(a) * r) < 30 && Math.sin(a) > 0) continue; ring.push([CL[0] + Math.cos(a) * r, CL[1] + Math.sin(a) * r, 1.6 + rnd() * 1.4]); } pines(ring, g); }
  const flies = []; for (let k = 0; k < 60; k++) { const f = mesh(new THREE.SphereGeometry(0.25, 6, 4), new THREE.MeshBasicMaterial({ color: 0xfff28a }), 0, 0, 0, g, false); f.userData = { x: CL[0] + (rnd() - 0.5) * 120, z: CL[1] + 40 + rnd() * 60, ph: rnd() * 6 }; flies.push(f); }
  // my house: in the clearing it sits at the front; it opens its door
  CITY_TICK.push((t, sh, st, lt) => { if (st.place !== "legs") return; const mode = sh.walk ? "walk" : sh.stand ? "stand" : "sit";
    homes.forEach((q, k) => { if (!q.userData.p0) q.userData.p0 = q.position.clone(); C31.legPose(q, mode, t, q.userData.ph); q.position.copy(q.userData.p0); if (mode === "walk") q.translateZ(((t * 2.5 + q.userData.ph * 3) % 14) - 7); });
    clear.forEach((q) => C31.legPose(q, sh.clearStand ? "stand" : "sit", t, 0));
    flies.forEach((f) => { f.position.set(f.userData.x + 3 * Math.sin(t + f.userData.ph), 4 + 2 * Math.sin(t * 1.3 + f.userData.ph), f.userData.z + 3 * Math.cos(t * 0.8 + f.userData.ph)); }); });
  CITY_VIEW.legs = { c: [0, 10, -40], r: 220, h: 90, yaw: 0.55 };
  cityStage("legtown", "legs", { at: [0, 40], box: { x: [-7, 7], z: [-4, 10] } });
  cityStage("legfield", "legs", { at: [LOT[0] + 2, LOT[1] + 10], box: { x: [-8, 8], z: [-3, 6] } });
  cityStage("legriver", "legs", { at: [RV[0] + 40, RV[1]], yaw: Math.PI / 2, box: { x: [-8, 8], z: [-3, 5] } });
  cityStage("clearing", "legs", { at: [CL[0], CL[1] + 146], box: { x: [-10, 10], z: [-4, 6] } });
  seed = seed0;
}
// ---------- 39. the candy town, which turns out to be a giant's birthday cake
{
  const seed0 = seed; seed = 3901;
  const g = placeGroup("candy", 30);
  const CR = 260, CH = 120;
  const frost = canvasTex(256, 256, (x) => { x.fillStyle = "#f8d0dc"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 260; i++) { x.fillStyle = pick(["#e8302a", "#2a8ad8", "#f2c41a", "#3ac85a", "#ffffff", "#9a5ae8"]); x.save(); x.translate(rnd() * 256, rnd() * 256); x.rotate(rnd() * 3); x.fillRect(-4, -1.5, 8, 3); x.restore(); } }, [30, 30]);
  const topM = std(0xffffff, { map: frost, roughness: 0.6 });
  const top = mesh(new THREE.CircleGeometry(CR, 96), topM, 0, 0, 0, g, false); top.rotation.x = -Math.PI / 2;
  const sideT = canvasTex(512, 256, (x) => { x.fillStyle = "#f0d8b0"; x.fillRect(0, 0, 512, 256); x.fillStyle = "#e86a9a"; x.fillRect(0, 100, 512, 40); x.fillStyle = "#c86a3a"; x.fillRect(0, 140, 512, 116); x.fillStyle = "#f8d0dc"; x.fillRect(0, 0, 512, 34);
    for (let i = 0; i < 16; i++) { x.beginPath(); x.ellipse(16 + i * 32, 34, 12, 20 + (i % 3) * 10, 0, 0, Math.PI); x.fill(); } }, [8, 1]);
  mesh(new THREE.CylinderGeometry(CR, CR, CH, 96, 1, true), std(0xffffff, { map: sideT, roughness: 0.7 }), 0, -CH / 2, 0, g);
  for (let k = 0; k < 48; k++) { const a = k / 48 * Math.PI * 2; mesh(new THREE.SphereGeometry(7, 12, 8), std(0xffffff, { roughness: 0.5 }), Math.cos(a) * CR, 1, Math.sin(a) * CR, g); }
  mesh(new THREE.CylinderGeometry(330, 320, 6, 96), std(0xf8f8f4, { roughness: 0.2, metalness: 0.1 }), 0, -CH - 3, 0, g);
  flat(g, 9000, 9000, std(0xffffff, { map: woodTex("#c89a6a", "#b88a5a"), roughness: 0.7 }), 0, -CH - 6, 0);
  const room = sub(g, 0, -CH - 6, 0); { const wallT = canvasTex(256, 256, (x) => { x.fillStyle = "#bfe0f0"; x.fillRect(0, 0, 256, 256); x.fillStyle = "#f2c41a"; for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(20 + i * 44, 40 + (i % 2) * 120, 12, 0, 7); x.fill(); } }, [20, 6]);
    for (const [x, z, ry] of [[0, -2200, 0], [-2200, 0, Math.PI / 2], [2200, 0, -Math.PI / 2], [0, 2200, Math.PI]]) { const w = mesh(new THREE.PlaneGeometry(4400, 2600), std(0xffffff, { map: wallT }), x, 1300 - 300, z, room, false); w.rotation.y = ry; }
    for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2, c4 = BRIGHT[k % 6]; const bl = mesh(new THREE.SphereGeometry(60, 20, 14), std(c4, { roughness: 0.3 }), Math.cos(a) * 1500, 700 + (k % 3) * 120, Math.sin(a) * 1500, room, false); bl.scale.y = 1.2; } }
  // gingerbread houses, lollipop lamps, candy canes, cotton-candy trees
  const ginger = std(0xb8743a, { roughness: 0.8 }), icing = std(0xffffff, { roughness: 0.4 }), gums = [0xe8302a, 0x3ac85a, 0xf2c41a, 0x9a5ae8, 0x2a8ad8, 0xff7ab0];
  const houses = sub(g, 0, 0, 0); CITY_SHOT.candyHouses = houses;
  const gh = (x, z, ry, s) => { const q = sub(houses, x, 0, z, ry, s); mesh(box(12, 9, 10), ginger, 0, 4.5, -5, q); const r2 = gable(13.5, 11.5, 6, std(pick([0xf8c8d8, 0xffffff, 0xc8e8f8]), { roughness: 0.5 })); r2.position.set(0, 9, -5); q.add(r2);
    for (let k = 0; k < 7; k++) mesh(new THREE.SphereGeometry(0.6, 8, 6), std(pick(gums), { roughness: 0.3 }), -6 + k * 2, 9.3, 0.6, q);
    for (const sx of [-3.5, 3.5]) { mesh(box(2.6, 2.6, 0.3), std(0xffe08a, { emissive: 0xffc860, emissiveIntensity: 0.4 }), sx, 5, 0.1, q, false); mesh(box(3.2, 0.3, 0.35), icing, sx, 3.6, 0.15, q, false); }
    mesh(box(2.8, 4.6, 0.3), std(0xd02a3a), 0, 2.3, 0.12, q, false); for (let k = 0; k < 6; k++) mesh(box(2.2, 0.35, 0.3), icing, -5.4 + k * 2.15, 0.5 + (k % 2) * 0.3, 0.16, q, false); return q; };
  for (let k = 0; k < 24; k++) { const side = k % 2 ? 1 : -1; gh(side * 22, 70 - Math.floor(k / 2) * 18, -side * Math.PI / 2, 1); }
  for (let k = 0; k < 90; k++) { const a = rnd() * Math.PI * 2, r = 50 + Math.sqrt(rnd()) * 180; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(x) < 34 && z > -160 && z < 90) continue; if (Math.abs(x - 60) < 22 || z < -165) continue; gh(x, z, Math.atan2(-x, -z), 0.8 + rnd() * 0.5); }
  const bakery = gh(40, -60, 0, 1.4); mesh(new THREE.PlaneGeometry(10, 2.2), std(0xffffff, { map: label("BAKERY", 512, 110, "#d02a6a", "#ffffff", "900 72px Arial Black") }), 0, 8.2, 0.4, bakery, false);
  const church = sub(houses, -40, -90, 0); mesh(box(14, 16, 18), std(0xf4e0c0), 0, 8, -9, church); mesh(new THREE.ConeGeometry(5, 18, 4), std(0xf8c8d8), 0, 30, -4, church).rotation.y = Math.PI / 4; mesh(box(6, 14, 6), std(0xf4e0c0), 0, 21, -4, church);
  const lolly = (x, z, par = g) => { const q = sub(par, x, 0, z); mesh(new THREE.CylinderGeometry(0.25, 0.25, 11, 8), icing, 0, 5.5, 0, q); const sw = canvasTex(128, 128, (c) => { for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? "#ff5a9a" : "#ffffff"; c.beginPath(); c.moveTo(64, 64); c.arc(64, 64, 64, i / 12 * 7, (i + 1) / 12 * 7); c.fill(); } });
    const d = mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.6, 24), std(0xffffff, { map: sw, emissive: 0xffffff, emissiveMap: sw, emissiveIntensity: 0.35 }), 0, 12.5, 0, q); d.rotation.x = Math.PI / 2; };
  for (let z = 80; z > -170; z -= 22) { lolly(-11, z); lolly(11, z + 11); }
  const cane = canvasTex(32, 256, (x) => { x.fillStyle = "#ffffff"; x.fillRect(0, 0, 32, 256); x.fillStyle = "#e0202a"; for (let y = -32; y < 256; y += 40) { x.beginPath(); x.moveTo(0, y); x.lineTo(32, y + 16); x.lineTo(32, y + 36); x.lineTo(0, y + 20); x.fill(); } });
  for (let k = 0; k < 30; k++) { const a = rnd() * Math.PI * 2, r = 60 + rnd() * 180; mesh(new THREE.CylinderGeometry(0.9, 0.9, 14, 10), std(0xffffff, { map: cane }), Math.cos(a) * r, 7, Math.sin(a) * r, g); }
  for (let k = 0; k < 40; k++) { const a = rnd() * Math.PI * 2, r = 40 + rnd() * 200, x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(x) < 30 && z > -170 && z < 90) continue;
    mesh(new THREE.CylinderGeometry(0.3, 0.3, 6, 6), std(0xf4e8d0), x, 3, z, g); for (let j = 0; j < 4; j++) mesh(new THREE.SphereGeometry(2.4, 12, 10), std(pick([0xffa8d0, 0xa8d8ff, 0xf8e0ff]), { roughness: 1 }), x + (rnd() - 0.5) * 2.4, 7.5 + rnd() * 2, z + (rnd() - 0.5) * 2.4, g); }
  // the hot chocolate river with wafer bridges
  const choc = canvasTex(64, 256, (x) => { x.fillStyle = "#5a3018"; x.fillRect(0, 0, 64, 256); x.fillStyle = "rgba(255,220,180,0.18)"; for (let i = 0; i < 30; i++) x.fillRect(rnd() * 64, rnd() * 256, 18, 2); }, [2, 20]);
  const riv = flat(g, 22, 520, std(0xffffff, { map: choc, roughness: 0.15, metalness: 0.1 }), 60, 0.25, 0);
  for (const z of [10, -80]) { const br = sub(g, 60, 0, z); mesh(box(28, 1.2, 7), std(0xe8c890), 0, 1.6, 0, br); for (let k = 0; k < 8; k++) mesh(box(0.4, 1.3, 7.1), std(0xc89a60), -12 + k * 3.4, 1.6, 0, br, false); }
  // the five candles on the rim, and the giant knife
  const flames = [], smokes = [];
  for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + (k - 2) * 0.5, x = Math.cos(a) * (CR - 30), z = Math.sin(a) * (CR - 30), q = sub(g, x, 0, z);
    const st2 = canvasTex(64, 512, (c) => { c.fillStyle = "#ffffff"; c.fillRect(0, 0, 64, 512); c.fillStyle = BRIGHT[k] ? "#" + BRIGHT[k].toString(16).padStart(6, "0") : "#e8302a"; for (let y = -64; y < 512; y += 80) { c.beginPath(); c.moveTo(0, y); c.lineTo(64, y + 32); c.lineTo(64, y + 70); c.lineTo(0, y + 38); c.fill(); } });
    mesh(new THREE.CylinderGeometry(10, 10, 110, 24), std(0xffffff, { map: st2, roughness: 0.5 }), 0, 55, 0, q); mesh(new THREE.CylinderGeometry(0.6, 0.6, 6, 8), std(0x2a2a2a), 0, 113, 0, q);
    const fl = sub(q, 0, 118, 0); const f1 = mesh(new THREE.SphereGeometry(4, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffb030 }), 0, 0, 0, fl, false); f1.scale.set(1, 2.1, 1); const f2 = mesh(new THREE.SphereGeometry(2.2, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff6c0 }), 0, -1.5, 0, fl, false); f2.scale.set(1, 1.8, 1); flames.push(fl);
    const sm = []; for (let j = 0; j < 8; j++) { const p = mesh(new THREE.SphereGeometry(2.5, 10, 8), std(0xd8d8d8, { transparent: true, opacity: 0.5 }), 0, 0, 0, q, false); p.userData.ph = j / 8; sm.push(p); } smokes.push(sm); }
  const knife = sub(g, 40, 0, -60); knife.visible = false; CITY_SHOT.candyKnife = knife;
  { const bl = new THREE.Shape(); bl.moveTo(-3, 0); bl.lineTo(3, 0); bl.lineTo(3, 320); bl.lineTo(-3, 300); bl.lineTo(-3, 0); mesh(new THREE.ExtrudeGeometry(bl, { depth: 140, bevelEnabled: false }), std(0xd8dce2, { metalness: 0.95, roughness: 0.15 }), 0, 0, -70, knife);
    mesh(box(10, 160, 150), std(0x2a2a2e), 0, 400, 0, knife); }
  const cuts = sub(g, 0, 0.2, 0); cuts.visible = false; CITY_SHOT.candyCuts = cuts; for (let k = 0; k < 12; k++) { const a = k / 12 * Math.PI * 2; const c3 = flat(cuts, 2, CR, std(0x6a3a1a), Math.cos(a) * CR / 2, 0.15, Math.sin(a) * CR / 2); c3.rotation.z = -a + Math.PI / 2; }
  const drips = []; for (let k = 0; k < 60; k++) { const d = mesh(new THREE.CylinderGeometry(0.4, 0.2, 3, 6), std(0xb8743a), 0, 0, 0, g, false); d.userData = { x: (rnd() - 0.5) * 60, z: 80 - rnd() * 240, ph: rnd() }; d.visible = false; drips.push(d); }
  // the slice on grandma's plate
  const SL = [1400, 0]; { const q = sub(g, SL[0], 0, SL[1]); mesh(new THREE.CylinderGeometry(160, 150, 4, 64), std(0xf8f8f4, { roughness: 0.2 }), 0, -CH - 3, 0, q);
    const w = mesh(new THREE.CylinderGeometry(CR, CR, CH, 24, 1, false, 0, Math.PI / 6), std(0xffffff, { map: sideT }), -CR * 0.45, -CH / 2, 0, q); w.rotation.y = Math.PI * 0.42;
    const tw = mesh(new THREE.CircleGeometry(CR, 24, 0, Math.PI / 6), topM, -CR * 0.45, 0.05, 0, q, false); tw.rotation.x = -Math.PI / 2; tw.rotation.z = Math.PI * 0.42;
    for (const [x, z] of [[-10, -10], [10, -24], [-26, 10], [20, 4], [-40, -20]]) q.add(gh(x, z, 0.3, 0.8)); }
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "candy") return; choc.offset.y = -t * 0.2;
    const melt = sh.melt != null ? +sh.melt : 0; houses.scale.y = 1 - 0.3 * melt * (sh.meltGrow ? ss(0, 1, u) : 1); drips.forEach((d) => { d.visible = melt > 0.2; if (!d.visible) return; const a = (t * 0.6 + d.userData.ph) % 1; d.position.set(d.userData.x, 8 * (1 - a), d.userData.z); });
    const out = !!sh.blown; flames.forEach((f, k) => { f.visible = !(out && (sh.blowAt == null ? u > 0.2 : u > +sh.blowAt)); f.scale.setScalar(1 + 0.12 * Math.sin(t * 13 + k) + (sh.wind ? 0.6 * ss(0, 0.2, u) : 0)); f.rotation.z = sh.wind ? -0.8 * ss(0, 0.2, u) : 0.05 * Math.sin(t * 7 + k); });
    smokes.forEach((sm) => sm.forEach((p) => { p.visible = out; if (!out) return; const a = (t * 0.4 + p.userData.ph) % 1; p.position.set(4 * Math.sin(a * 6), 118 + a * 60, 0); p.scale.setScalar(1 + a * 2); p.material.opacity = 0.5 * (1 - a); }));
    knife.visible = !!sh.knife; if (sh.knife) knife.position.y = lerp(420, -10, ss(0.05, 0.6, u)); cuts.visible = !!sh.cut; });
  CITY_VIEW.candy = { c: [0, -10, -20], r: 520, h: 230, yaw: 0.5 };
  cityStage("candy", "candy", { at: [0, 40], box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("chocoriver", "candy", { at: [40, 12], yaw: Math.PI / 2, box: { x: [-8, 8], z: [-3, 6] } });
  cityStage("candybakery", "candy", { at: [40, -36], box: { x: [-10, 10], z: [-3, 6] } });
  cityStage("candletop", "candy", { at: [6, -CR + 36], ground: 110.5, sky: "party", box: { x: [-3, 3], z: [-2, 2] }, giant: [0, -300, -420], giantScale: 70 });
  cityStage("cakeedge", "candy", { at: [40, -CR + 70], sky: "party", box: { x: [-12, 12], z: [-4, 8] }, giant: [0, -330, -620], giantScale: 80 });
  cityStage("slice", "candy", { at: [SL[0] - 30, SL[1] + 30], sky: "party", box: { x: [-10, 10], z: [-3, 6] }, giant: [0, -330, -340], giantScale: 70 });
  seed = seed0;
}
// ---------- 40. the harbour town in the corner of a giant's bathtub; at night the sea drains away
{
  const seed0 = seed; seed = 4001;
  const g = placeGroup("tub", 31), { fill, clearOf } = CITY_FILL;
  const TX = 700, TZ = 450, FLOOR = -40, RIM = 70;
  const enamel = std(0xf8f8f6, { roughness: 0.25, metalness: 0.05 });
  // the sea floor, the tub walls and rim, the bathroom beyond
  const sandT = canvasTex(256, 256, (x) => { x.fillStyle = "#e8d4a8"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 400; i++) { x.fillStyle = pick(["#dcc496", "#f0dcb4", "#d0b888"]); x.fillRect(rnd() * 256, rnd() * 256, 3, 2); } }, [40, 30]);
  flat(g, 2 * TX, 2 * TZ, std(0xffffff, { map: sandT, roughness: 1 }), 0, FLOOR, 0);
  for (const [x, z, w, d] of [[0, -TZ, 2 * TX + 40, 20], [0, TZ, 2 * TX + 40, 20], [-TX, 0, 20, 2 * TZ], [TX, 0, 20, 2 * TZ]]) { mesh(box(w, RIM - FLOOR, d), enamel, x, (RIM + FLOOR) / 2, z, g); }
  for (const [x, z, w, d] of [[0, -TZ, 2 * TX + 60, 40], [0, TZ, 2 * TX + 60, 40], [-TX, 0, 40, 2 * TZ + 40], [TX, 0, 40, 2 * TZ + 40]]) mesh(rbox(w, 10, d, 4), enamel, x, RIM + 5, z, g);
  const tiles = canvasTex(256, 256, (x) => { x.fillStyle = "#cfe6ee"; x.fillRect(0, 0, 256, 256); x.strokeStyle = "#a8c8d4"; x.lineWidth = 4; for (let i = 0; i <= 4; i++) { x.strokeRect(0, 0, i * 64, 256); x.strokeRect(0, 0, 256, i * 64); } }, [40, 14]);
  { const w = mesh(new THREE.PlaneGeometry(4000, 1400), std(0xffffff, { map: tiles, roughness: 0.3 }), 0, 500, -TZ - 30, g, false); const w2 = mesh(new THREE.PlaneGeometry(1600, 1400), std(0xffffff, { map: tiles }), TX + 30, 500, 0, g, false); w2.rotation.y = -Math.PI / 2;
    const fau = sub(g, TX - 30, RIM + 40, 0); const ch = std(0xdfe4ea, { metalness: 0.95, roughness: 0.12 }); mesh(new THREE.CylinderGeometry(10, 10, 80, 20), ch, 0, 0, 0, fau).rotation.z = Math.PI / 2; mesh(new THREE.CylinderGeometry(8, 10, 30, 20), ch, -40, -10, 0, fau);
    for (const z of [-60, 60]) mesh(new THREE.CylinderGeometry(14, 14, 10, 6), ch, 10, 40, z, fau); flat(g, 6000, 6000, std(0xffffff, { map: tiles, roughness: 0.4 }), 0, -60, 0); }
  // the land in the corner: the harbour town
  const LAND = sub(g, -TX + 230, 2, -TZ + 190); CITY_SHOT.tubLand = LAND;
  mesh(box(460, 42, 380), std(0x8a8a86, { roughness: 1, flatShading: true }), 0, -21, 0, LAND); flat(LAND, 460, 380, std(0x6aa04a, { roughness: 1 }), 0, 0.02, 0);
  flat(LAND, 460, 26, std(0xb8a890, { roughness: 0.9 }), 0, 0.05, 177);
  const keep = clearOf([[-230, 230, 150, 200], [-16, 16, 30, 160], [120, 200, 90, 190]]);
  fill(LAND, { x: [-220, 220], z: [-180, 150], step: 19, size: [11, 15], colors: [0xf2d8b0, 0xe8b8a0, 0xbfe0d0, 0xf6e8a8, 0xd8c8e8, 0xa8c8e8], roof: 0x2a5a8a, spire: 0x8a3a2a, lit: true, keep, hgt: (x, z) => [10, z < -60 ? 30 : 20] });
  for (let k = 0; k < 14; k++) { houseAt(LAND, -210 + k * 30, 140, 0, 0.8, (k * 3) % 16); } for (let k = 0; k < 10; k++) lamp(-200 + k * 40, 168, 0, LAND, 0);
  // the lighthouse with its bell, boats at the quay
  const LH = sub(LAND, 160, 0, 150); const stripe = canvasTex(64, 256, (x) => { for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? "#ffffff" : "#d02a2a"; x.fillRect(0, i * 32, 64, 32); } });
  mesh(new THREE.CylinderGeometry(7, 10, 50, 24), std(0xffffff, { map: stripe }), 0, 25, 0, LH); mesh(new THREE.CylinderGeometry(9, 9, 2, 24), std(0x2a2a2e), 0, 51, 0, LH);
  mesh(new THREE.CylinderGeometry(5.5, 5.5, 8, 16), std(0xfff4c0, { emissive: 0xffe080, emissiveIntensity: 2.4, transparent: true, opacity: 0.9 }), 0, 56, 0, LH, false); mesh(new THREE.ConeGeometry(7.5, 7, 16), std(0xd02a2a), 0, 63.5, 0, LH);
  const beam = mesh(new THREE.ConeGeometry(16, 240, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff4c0, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide }), 0, 56, 0, LH, false); beam.geometry.translate(0, -120, 0); beam.rotation.z = Math.PI / 2;
  const bellG = sub(LH, 0, 44, 10.5); mesh(box(6, 0.6, 6), std(0x6a4a30), 0, 6, 0, bellG); const bell = mesh(new THREE.CylinderGeometry(1.4, 2.8, 3.6, 16, 1, true), std(0xd8a030, { metalness: 0.8, roughness: 0.3, side: THREE.DoubleSide }), 0, 3.6, 0, bellG);
  const boats = []; for (let k = 0; k < 5; k++) { const b = sub(g, -TX + 60 + k * 70, 0, -TZ + 420 + (k % 2) * 14); mesh(rbox(18, 4, 7, 1.5), std(pick([0xd02a2a, 0x2a6ad8, 0xf2c41a, 0xffffff])), 0, 0, 0, b); mesh(box(0.5, 14, 0.5), std(0x6a4a30), 0, 8, 0, b); mesh(box(0.2, 9, 7), std(0xfbf6e8, { side: THREE.DoubleSide }), 2.5, 9, 0, b); boats.push(b); }
  // things on the sea floor: shells, rocks, seaweed, two wrecks, the plug hole with its chain and plug
  const sf = sub(g, 0, FLOOR, 0);
  for (let k = 0; k < 160; k++) { const x = -300 + rnd() * 900, z = -TZ + 40 + rnd() * (2 * TZ - 80); if (x < -240 && z < 0) continue; const c4 = pick([0xf6c8b0, 0xfbe8d8, 0xe8a8c8, 0xf2d24a]);
    const sh2 = mesh(new THREE.SphereGeometry(0.9 + rnd() * 0.8, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), std(c4, { roughness: 0.5 }), x, 0, z, sf); sh2.scale.set(1, 0.5, 1.2); }
  for (let k = 0; k < 60; k++) { const x = -260 + rnd() * 900, z = -TZ + 40 + rnd() * (2 * TZ - 80); mesh(new THREE.DodecahedronGeometry(2 + rnd() * 4), std(0x8a8a80, { flatShading: true, roughness: 1 }), x, 1, z, sf); }
  const weed = []; for (let k = 0; k < 80; k++) { const x = -260 + rnd() * 900, z = -TZ + 40 + rnd() * (2 * TZ - 80), w = mesh(new THREE.PlaneGeometry(1.4, 8 + rnd() * 6), std(0x3a8a4a, { side: THREE.DoubleSide, roughness: 0.8 }), x, 5, z, sf, false); w.userData.ph = rnd() * 6; weed.push(w); }
  for (const [x, z, r] of [[-60, 120, 0.5], [120, -80, -0.7]]) { const w = sub(sf, x, 2, z, r); const hull = mesh(rbox(40, 12, 14, 3), std(0x6a4a30, { roughness: 1 }), 0, 4, 0, w); hull.rotation.z = 0.35; mesh(box(1.2, 26, 1.2), std(0x5a3a22), 4, 14, 0, w).rotation.z = 0.5; }
  const PH = [260, 40]; { const q = sub(sf, PH[0], 0.05, PH[1]); const hole = mesh(new THREE.CircleGeometry(16, 40), new THREE.MeshBasicMaterial({ color: 0x050505 }), 0, 0.02, 0, q, false); hole.rotation.x = -Math.PI / 2;
    const ring = mesh(new THREE.TorusGeometry(17, 2.2, 10, 48), std(0xdfe4ea, { metalness: 0.95, roughness: 0.15 }), 0, 0.5, 0, q); ring.rotation.x = Math.PI / 2;
    for (let k = 0; k < 6; k++) { const bar = mesh(box(32, 1.4, 1.6), std(0xdfe4ea, { metalness: 0.95, roughness: 0.15 }), 0, 0.3, 0, q); bar.rotation.y = k / 6 * Math.PI; }
    const plug = sub(q, -30, 0, 14); mesh(new THREE.CylinderGeometry(14, 16, 8, 32), std(0x2a2a2e, { roughness: 0.5 }), 0, 4, 0, plug); mesh(new THREE.TorusGeometry(3.4, 1, 8, 16), std(0xdfe4ea, { metalness: 0.95 }), 0, 10, 0, plug);
    for (let k = 0; k < 18; k++) { const l = mesh(new THREE.TorusGeometry(1.2, 0.4, 6, 12), std(0xdfe4ea, { metalness: 0.95, roughness: 0.15 }), -30 + k * 1.7, 9 - k * 0.48, 14 - k * 0.78, q); l.rotation.y = k % 2 ? Math.PI / 2 : 0.4; } }
  // the water: drains at night, comes back with the bell
  const waterM = std(0x3a9ad8, { transparent: true, opacity: 0.92, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide });
  const water = flat(g, 2 * TX - 20, 2 * TZ - 20, waterM, 0, 0, 0); CITY_SHOT.tubWater = water;
  const soap = sub(g, -TX + 80, RIM + 10, TZ - 160); mesh(rbox(90, 30, 60, 12), std(0xf4b8d0, { roughness: 0.35 }), 0, 15, 0, soap); for (let k = 0; k < 20; k++) mesh(new THREE.SphereGeometry(3 + rnd() * 5, 12, 8), std(0xffffff, { transparent: true, opacity: 0.6, roughness: 0.1 }), (rnd() - 0.5) * 80, 32, (rnd() - 0.5) * 50, soap, false);
  // the giant rubber duck
  const D = sub(g, 360, 0, 200); CITY_SHOT.tubDuck = D; const yel = std(0xf6d21a, { roughness: 0.3 });
  const bd = mesh(new THREE.SphereGeometry(26, 32, 20), yel, 0, 8, 0, D); bd.scale.set(1.4, 0.9, 1); mesh(new THREE.SphereGeometry(17, 28, 18), yel, 26, 34, 0, D); const tl = mesh(new THREE.ConeGeometry(12, 22, 16), yel, -38, 22, 0, D); tl.rotation.z = 1.0;
  const bk = mesh(new THREE.SphereGeometry(8, 16, 10), std(0xf28a1a, { roughness: 0.3 }), 42, 30, 0, D); bk.scale.set(1.4, 0.5, 1); for (const s of [-1, 1]) { mesh(new THREE.SphereGeometry(3, 12, 8), std(0x111111, { roughness: 0.2 }), 36, 40, s * 9, D); mesh(new THREE.SphereGeometry(1, 8, 6), std(0xffffff), 37.5, 41.5, s * 9.8, D, false); }
  flat(D, 10, 14, std(0xf6d21a), -6, 30.5, 0);
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "tub") return;
    const dr = sh.drain != null ? (Array.isArray(sh.drain) ? lerp(+sh.drain[0], +sh.drain[1], ss(0, 1, u)) : +sh.drain) : 0; water.position.y = lerp(0, FLOOR - 2, dr) + 0.2 * Math.sin(t * 1.2); water.visible = dr < 0.99;
    boats.forEach((b, k) => { b.position.y = Math.max(FLOOR + 4, water.position.y + 1.6) + 0.3 * Math.sin(t * 1.4 + k); b.rotation.z = water.position.y < FLOOR + 3 ? 0.35 : 0.04 * Math.sin(t + k); });
    D.position.y = sh.duck ? water.position.y - 2 : water.position.y - 2; D.position.x = sh.duckAt ? +sh.duckAt[0] : 360; D.position.z = sh.duckAt ? +sh.duckAt[1] : 200; D.rotation.z = 0.04 * Math.sin(t * 1.3); D.visible = sh.duck != null || !!sh.duckAt;
    bell.rotation.z = sh.ring ? 0.5 * Math.sin(t * 9) : 0; beam.rotation.y = t * 0.8; beam.visible = TM === TIMES.night || TM === TIMES.dusk;
    weed.forEach((w) => { w.rotation.y = 0.4 * Math.sin(t * 0.8 + w.userData.ph); w.rotation.z = (water.position.y > FLOOR + 6 ? 0.25 : 0.9) * Math.sin(t * 0.6 + w.userData.ph); }); });
  CITY_VIEW.tub = { c: [-120, 0, -60], r: 760, h: 420, yaw: 0.6 };
  cityStage("harbor", "tub", { at: [-TX + 260, -TZ + 380], ground: 2, sky: "bath", box: { x: [-12, 12], z: [-4, 6] } });
  cityStage("seabed", "tub", { at: [60, 40], ground: FLOOR, sky: "bath", box: { x: [-12, 12], z: [-4, 8] } });
  cityStage("shipwreck", "tub", { at: [-40, 150], ground: FLOOR, sky: "bath", box: { x: [-10, 10], z: [-3, 6] } });
  cityStage("plughole", "tub", { at: [PH[0] - 6, PH[1] + 34], ground: FLOOR, sky: "bath", box: { x: [-10, 10], z: [-3, 6] } });
  cityStage("duckride", "tub", { at: [354, 200], ground: 28.6, yaw: -Math.PI / 2, sky: "bath", box: { x: [-3, 3], z: [-3, 3] } });
  seed = seed0;
}
// ================================================================ cities 41-50 (user, 2026-12-22): ten more fantasy towns
// Each one has its own random seed, so the sets before and after stay as they were.
Object.assign(SKIES, {
  moonlit: { top: 0x0a1030, mid: 0x1a2a5a, hor: 0x3a4a7a, fog: 0x1a2448, fogN: 500, fogF: 3200, stars: true },
  starless: { top: 0x03050e, mid: 0x08102a, hor: 0x1a2c50, fog: 0x0a1430, fogN: 500, fogF: 3200, stars: false },
  bedroom: { top: 0x1e1e36, mid: 0x2a2a46, hor: 0x3a3a58, fog: 0x2a2a44, fogN: 1200, fogF: 5000 },
  pastel: { top: 0x8ab8e8, mid: 0xf0c8e0, hor: 0xfbe6f0, fog: 0xf4dcea, fogN: 1200, fogF: 5000 },
  attic: { top: 0x5a4430, mid: 0x7a5c40, hor: 0x9a7a56, fog: 0x7a5e44, fogN: 1200, fogF: 5000 },
  high: { top: 0x2a70d0, mid: 0x7ab8ee, hor: 0xe8f4fc, fog: 0xe8f2fa, fogN: 900, fogF: 5000, clouds: true },
  beach: { top: 0x3a88d8, mid: 0x8ac4ee, hor: 0xd8ecf8, fog: 0xcfe6f6, fogN: 1200, fogF: 6000 },
  room2: { top: 0xe8dcc8, mid: 0xf0e6d6, hor: 0xf6efe4, fog: 0xe6dccb, fogN: 1200, fogF: 6000 },
});
const C41 = {};
{
  const vOf = (v, u) => Array.isArray(v) ? lerp(+v[0], +v[1], ss(0, 1, u)) : +(v || 0);
  C41.v = vOf;
  // an owl: about s tall, wings in userData for flapping
  C41.owl = (par, x, y, z, s, body = 0x8a5a32, belly = 0xe8d0a0, ry = 0) => {
    const q = sub(par, x, y, z, ry, s / 11), bm = std(body, { roughness: 1 }), lm = std(belly, { roughness: 1 });
    mesh(new THREE.SphereGeometry(3.2, 24, 18), bm, 0, 4.2, 0, q).scale.set(1, 1.25, 0.95);
    mesh(new THREE.SphereGeometry(2.6, 20, 14), lm, 0, 3.8, 0.9, q).scale.set(0.95, 1.15, 0.8);
    mesh(new THREE.SphereGeometry(2.6, 24, 18), bm, 0, 8.2, 0, q).scale.set(1.1, 0.95, 1);
    mesh(new THREE.SphereGeometry(2.0, 20, 14), lm, 0, 8.2, 1.1, q).scale.set(1.2, 0.9, 0.55);
    for (const sx of [-1, 1]) {
      mesh(new THREE.SphereGeometry(0.85, 16, 12), std(0xffd23a, { emissive: 0xffb000, emissiveIntensity: 0.7 }), sx * 0.95, 8.4, 2.05, q, false).scale.z = 0.5;
      mesh(new THREE.SphereGeometry(0.45, 12, 10), std(0x111111, { roughness: 0.3 }), sx * 0.95, 8.4, 2.4, q, false);
      mesh(new THREE.SphereGeometry(0.14, 8, 6), std(0xffffff, { emissive: 0xffffff, emissiveIntensity: 1 }), sx * 0.95 + 0.18, 8.62, 2.78, q, false);
      const e = mesh(new THREE.ConeGeometry(0.6, 1.8, 4), bm, sx * 1.6, 10.4, 0, q); e.rotation.z = -sx * 0.35;
      mesh(box(0.7, 0.4, 1.2), std(0xe8a030), sx * 1.0, 0.3, 1.2, q);
    }
    const bk = mesh(new THREE.ConeGeometry(0.35, 1.0, 6), std(0xe8a030), 0, 7.6, 2.4, q); bk.rotation.x = Math.PI * 0.85;
    const wings = [-1, 1].map((sx) => { const w = sub(q, sx * 3.0, 6.4, 0); mesh(box(0.9, 5.6, 3.4), bm, sx * 0.3, -2.6, -0.2, w); return w; });
    q.userData.wings = wings; return q;
  };
  C41.flap = (o, t, k = 1) => o.userData.wings.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * k * (0.2 + 0.9 * Math.abs(Math.sin(t * 5))); });
  // chess pieces as houses (a pawn is about 24 tall), with windows and a door
  const lathe = (pts, m, par) => mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 32), m, 0, 0, 0, par);
  C41.piece = (par, kind, x, z, white, s = 1, sign) => {
    const q = sub(par, x, 0, z, 0, s), m = std(white ? 0xe2d8c4 : 0x2a2a32, { roughness: 0.6 }), win = white ? glassLit : std(0xffd49a, { emissive: 0xffb663, emissiveIntensity: 1.2 });
    const base = [[0, 0], [14, 0], [14, 2.5], [12, 4], [12.5, 6], [9, 7]];
    let top = 0;
    if (kind === "pawn") { lathe([...base, [6, 9], [5, 18], [7, 19.5], [7.2, 20.5], [0.1, 20.6]], m, q); mesh(new THREE.SphereGeometry(6.2, 24, 16), m, 0, 25, 0, q); top = 31; }
    else if (kind === "rook") { lathe([...base, [8, 10], [8, 30], [10, 31], [10, 34], [0.1, 34]], m, q); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; mesh(box(3.6, 4, 2.6), m, Math.sin(a) * 8.6, 36, Math.cos(a) * 8.6, q).rotation.y = a; } top = 38; }
    else if (kind === "knight") { lathe([...base, [8, 9], [8, 14], [0.1, 14]], m, q); const h = sub(q, 0, 14, 0); mesh(box(9, 18, 12), m, 0, 9, -1, h); const hd = mesh(box(8, 8, 16), m, 0, 18, 3, h); hd.rotation.x = 0.35;
      for (const sx of [-1, 1]) { mesh(new THREE.ConeGeometry(1.4, 4, 4), m, sx * 2.6, 24, -2, h); mesh(new THREE.SphereGeometry(0.9, 10, 8), std(white ? 0x1a1a1a : 0xffffff), sx * 4.1, 19.5, 4, h, false); } mesh(box(2, 16, 5), std(white ? 0xc8b89a : 0x111116), 0, 12, -7.5, h); top = 40; }
    else if (kind === "bishop") { lathe([...base, [7, 9], [5, 22], [7.5, 23.5], [7.5, 25], [0.1, 25]], m, q); const hd = mesh(new THREE.SphereGeometry(6.5, 24, 16), m, 0, 31, 0, q); hd.scale.y = 1.35; mesh(new THREE.SphereGeometry(1.6, 12, 10), m, 0, 40.4, 0, q); mesh(box(1.4, 6, 9), std(white ? 0xa89a80 : 0x15151a), 2.6, 33, 0, q).rotation.z = -0.6; top = 42; }
    else if (kind === "queen") { lathe([...base, [8, 10], [6, 30], [9, 33], [9, 36], [0.1, 36]], m, q); for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; mesh(new THREE.SphereGeometry(1.4, 10, 8), std(0xe0b030, { metalness: 0.7, roughness: 0.3 }), Math.sin(a) * 8, 37.5, Math.cos(a) * 8, q); } mesh(new THREE.SphereGeometry(3, 16, 12), m, 0, 38.5, 0, q); top = 42; }
    else { lathe([...base, [8.5, 10], [6.5, 32], [9.5, 35], [9.5, 38], [0.1, 38]], m, q); const g2 = std(0xe0b030, { metalness: 0.7, roughness: 0.3 }); mesh(box(2.4, 10, 2.4), g2, 0, 43, 0, q); mesh(box(8, 2.4, 2.4), g2, 0, 44.5, 0, q); top = 48; }
    // the door faces the town street (+z for black, -z local for white = +z world after the turn)
    mesh(rbox(4, 6.5, 1, 0.3), std(0x6a3a20), 0, 3.3, 13.6, q);
    for (let k = 0; k < 3; k++) { const a = (k - 1) * 0.9; mesh(box(2.2, 2.6, 0.4), win, Math.sin(a) * (kind === "knight" ? 9.2 : 8.4), 11 + (k % 2) * 2, Math.cos(a) * (kind === "knight" ? 9.2 : 8.4), q, false).rotation.y = a; }
    if (sign) mesh(new THREE.PlaneGeometry(12, 3), std(0xffffff, { map: label(sign, 512, 128, "#2a1a10", "#ffe9a8", "900 78px Arial Black"), emissive: 0xffffff, emissiveIntensity: 0.15 }), 0, 8.4, 13.2, q, false);
    q.userData.top = top; return q;
  };
  // a big blocky hand (palm down, fingers along +z), about 60 long at s = 1
  C41.hand = (par, x, y, z, s = 1, skin = 0xe6b487, cuff = 0x7ac0e8) => {
    const q = sub(par, x, y, z, 0, s), m = std(skin, { roughness: 0.7 });
    mesh(rbox(36, 11, 34, 3), m, 0, 0, 0, q); for (let k = 0; k < 4; k++) mesh(rbox(7.6, 9, 28 - Math.abs(k - 1.5) * 3, 2.5), m, -12.6 + k * 8.4, -0.5, 30 - Math.abs(k - 1.5) * 1.5, q);
    const th = mesh(rbox(8, 9, 20, 2.5), m, 20, -1, 8, q); th.rotation.y = -0.5; mesh(rbox(40, 14, 16, 3), std(cuff, { roughness: 0.9 }), 0, 0, -24, q); return q;
  };
}
// ---------- 41. the moon is ten meters away: stuck on the church roof (and it is an owl egg)
{
  const seed0 = seed; seed = 4101;
  const g = placeGroup("moon", 32), { fill, clearOf, block } = CITY_FILL;
  const grassT = canvasTex(256, 256, (x) => { x.fillStyle = "#3e7a34"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 500; i++) { x.fillStyle = pick(["#356e2c", "#4a8a3e", "#58944a"]); x.fillRect(rnd() * 256, rnd() * 256, 2, 3 + rnd() * 4); } }, [60, 60]);
  flat(g, 3000, 3000, std(0xffffff, { map: grassT, roughness: 1 }), 0, 0, 0);
  const cob = canvasTex(256, 256, (x) => { x.fillStyle = "#5a524a"; x.fillRect(0, 0, 256, 256); for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { x.fillStyle = pick(["#9a9084", "#8a8074", "#a89c8e", "#7e746a"]); x.beginPath(); x.ellipse(i * 32 + 16 + (j % 2) * 8, j * 32 + 16, 13, 12, 0, 0, 7); x.fill(); } }, [4, 40]);
  flat(g, 26, 420, std(0xffffff, { map: cob, roughness: 0.85 }), 0, 0.04, -20);
  const cob2 = cob.clone(); cob2.repeat.set(40, 4); cob2.needsUpdate = true; flat(g, 420, 20, std(0xffffff, { map: cob2, roughness: 0.85 }), 0, 0.05, 30);
  // the church: a flat stone roof with a low wall, and a tower at the front left
  const stone = std(0xd8d0c0, { roughness: 0.9 }), dark = std(0x5a4a44, { roughness: 0.9 }), CHZ = -70;
  const ch = sub(g, 0, 0, CHZ);
  mesh(box(32, 20, 54), stone, 0, 10, 0, ch); mesh(box(34, 1.6, 56), dark, 0, 20.8, 0, ch);
  for (let k = 0; k < 14; k++) for (const sx of [-1, 1]) mesh(box(1.4, 2, 2.2), stone, sx * 16.3, 22.6, -26 + k * 4, ch);
  mesh(box(8, 11, 0.4), std(0x5a3a20), 0, 5.5, 27.1, ch); mesh(new THREE.CircleGeometry(4, 24), std(0xffd890, { emissive: 0xffb050, emissiveIntensity: 1.2 }), 0, 15, 27.05, ch, false);
  for (let k = 0; k < 5; k++) for (const sx of [-1, 1]) mesh(box(0.3, 7, 3), glassLit, sx * 16.1, 10, -18 + k * 9, ch, false);
  const TW = [-24, -40], tw = sub(g, TW[0], 0, TW[1]);
  mesh(box(13, 40, 13), stone, 0, 20, 0, tw); mesh(box(15, 1.2, 15), dark, 0, 40.6, 0, tw);
  for (let k = 0; k < 5; k++) for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const o = -6 + k * 3; mesh(box(az ? 1.6 : 1.2, 2.2, az ? 1.2 : 1.6), stone, ax ? ax * 7 : o, 42.3, az ? az * 7 : o, tw); }
  for (const y of [14, 26]) mesh(box(2, 5, 0.3), glassLit, 0, y, 6.6, tw, false);
  // the moon, sunk a little into the roof, with a rope ladder and a picnic blanket on top
  const R = 24, MC = [0, 41.6, -74];
  const moonT = canvasTex(512, 512, (x) => { x.fillStyle = "#f4efd8"; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 70; i++) { const r = 6 + rnd() * 34, cx = rnd() * 512, cy = rnd() * 512;
    x.fillStyle = pick(["#ddd6b8", "#e6dfc4", "#cfc7a6"]); x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); x.strokeStyle = "rgba(160,150,120,0.5)"; x.lineWidth = 3; x.stroke(); } });
  const moonM = std(0xffffff, { map: moonT, emissive: 0xfff4cc, emissiveMap: moonT, emissiveIntensity: 0.38, roughness: 1 });
  const moon = sub(g, MC[0], MC[1], MC[2]), topG = sub(moon, 0, 0, 0);
  mesh(new THREE.SphereGeometry(R, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2), moonM, 0, 0, 0, topG);
  mesh(new THREE.SphereGeometry(R, 48, 24, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), moonM, 0, 0, 0, moon);
  const inside = std(0xfff8e0, { emissive: 0xffe8a0, emissiveIntensity: 0.5, side: THREE.BackSide }); mesh(new THREE.SphereGeometry(R - 0.6, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), inside, 0, 0, 0, moon, false);
  mesh(new THREE.CylinderGeometry(7.5, 7.5, 1, 32), moonM, 0, R - 0.6, 0, topG);
  { const bl = canvasTex(64, 64, (x) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { x.fillStyle = (i + j) % 2 ? "#d83a3a" : "#ffffff"; x.fillRect(i * 16, j * 16, 16, 16); } });
    const b = mesh(new THREE.PlaneGeometry(4, 3), std(0xffffff, { map: bl }), -2.5, R - 0.05, -1.5, topG, false); b.rotation.x = -Math.PI / 2; mesh(new THREE.CylinderGeometry(0.6, 0.5, 0.8, 12), std(0x8a5a32), -2.5, R + 0.3, -1.5, topG); }
  const rope = std(0x8a6a3a, { roughness: 1 });
  for (let a = -0.55; a < 1.3; a += 0.08) { const yy = R * Math.sin(a), zz = (R + 0.35) * Math.cos(a); const r1 = mesh(box(3, 0.22, 0.22), rope, 0, yy, zz, a < 0 ? moon : topG); r1.rotation.x = -a; for (const sx of [-1.6, 1.6]) { const s2 = mesh(box(0.2, 2.1, 0.2), rope, sx, yy, zz, a < 0 ? moon : topG); s2.rotation.x = -a; } }
  const crack = sub(moon, 0, 0, 0); for (let k = 0; k < 48; k++) { const a = k / 48 * Math.PI * 2, c = mesh(box(3.4, 0.5, 0.6), std(0x3a3020), Math.sin(a) * (R + 0.15), (k % 2 ? 0.7 : -0.7), Math.cos(a) * (R + 0.15), crack, false); c.rotation.y = a; c.rotation.z = k % 2 ? 0.45 : -0.45; } crack.visible = false;
  const glow = new THREE.PointLight(0xfff0c8, 1.0, 0, 0); glow.position.set(0, 0, 0); moon.add(glow);
  const baby = C41.owl(moon, 0, -14, 0, 22, 0xb8b0a8, 0xf2eee8); baby.visible = false;
  const babyRoof = C41.owl(g, 5, 21.6, -54, 13, 0xb8b0a8, 0xf2eee8, -0.4); babyRoof.visible = false;
  const mother = C41.owl(g, 0, 21.6, -96, 62, 0x7a4a26, 0xe0c890); mother.visible = false;
  // two huge yellow eyes in the sky, off to the west, and the flashlight beam from the tower
  const eyes = sub(g, -520, 170, -60, Math.PI / 2); for (const sx of [-1, 1]) { mesh(new THREE.CircleGeometry(20, 32), std(0xffd23a, { emissive: 0xffc000, emissiveIntensity: 1.6 }), sx * 30, 0, 0, eyes, false); mesh(new THREE.CircleGeometry(9, 24), std(0x0a0a0a), sx * 30, 0, 0.5, eyes, false); } eyes.visible = false;
  const beam = sub(g, TW[0], 44.5, TW[1]); { const L2 = 420, c = mesh(new THREE.CylinderGeometry(26, 0.5, L2, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff2b0, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 0, L2 / 2, 0, beam, false);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-496, 125, -20).normalize()); } beam.visible = false;
  // the bakery (moon slices in the window), front facing the main street
  const shop = sub(g, 22, 0, -12, -Math.PI / 2);
  mesh(box(18, 13, 12), std(0xe8c8a0), 0, 6.5, -6, shop); mesh(new THREE.ConeGeometry(13, 6, 4), std(0x8a3a2a), 0, 16, -6, shop).rotation.y = Math.PI / 4;
  mesh(new THREE.PlaneGeometry(14, 3), std(0xffffff, { map: label("BAKERY", 512, 110, "#3a2418", "#ffd890", "900 80px Arial Black"), emissive: 0xffffff, emissiveIntensity: 0.25 }), 0, 10.6, 0.1, shop, false);
  mesh(new THREE.PlaneGeometry(10, 1.6), std(0xffffff, { map: label("MOON SLICES", 512, 82, "#fff4cc", "#3a2a10", "900 56px Arial Black"), emissive: 0xffffff, emissiveIntensity: 0.3 }), 0, 7.9, 0.15, shop, false);
  mesh(box(12, 4.6, 0.3), glassLit, 0, 3.8, 0.12, shop, false);
  for (let k = 0; k < 5; k++) { const w = mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.8, 16, 1, false, 0, Math.PI * 0.6), moonM, -4.4 + k * 2.2, 2.2, 0.9, shop); w.rotation.x = Math.PI / 2; }
  // the hill town: stone houses, lit windows, no street lamps at all
  const lamps = sub(g, 0, 0, 0); for (let z = 40; z > -40; z -= 14) for (const sx of [-1, 1]) lamp(sx * 12, z, sx > 0 ? Math.PI : 0, lamps, 0); lamps.visible = false;
  const ST = [0xd8c8a8, 0xc8b898, 0xe0d0b0, 0xb8a888, 0xd0b8a0, 0xa89a80];
  for (let k = 0; k < 16; k++) { const side = k % 2 ? 1 : -1, z = 50 - Math.floor(k / 2) * 22; if (side > 0 && z < 0 && z > -24 || z < -28) continue; block(g, side * 24, z, 14, 12, 12 + rnd() * 10, pick(ST), { lit: true, roof: 0x7a3a2a, ry: -side * Math.PI / 2, spire: 0x6a3a2a }); }
  const keep = clearOf([[-36, 36, -110, 90], [-220, 220, 18, 42]]);
  fill(g, { x: [-280, 280], z: [-380, 200], step: 22, size: [12, 17], colors: ST, lit: true, roof: 0x7a3a2a, spire: 0x6a3a2a, keep, hgt: (x, z) => [10, 18 + Math.max(0, -z) * 0.04] });
  for (let i = 0; i < 18; i++) { const a = rnd() * Math.PI * 2, r = 700 + rnd() * 500; mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0x2e5a2a, { roughness: 1 }), Math.cos(a) * r, 0, Math.sin(a) * r, g, false).scale.set(200 + rnd() * 120, 90 + rnd() * 80, 160); }
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "moon") return;
    const h = Math.max(0, Math.min(1, C41.v(sh.hatch, u)));
    topG.position.set(-16 * h, 18 * h, 0); topG.rotation.z = 0.8 * h; crack.visible = !!sh.crack || h > 0.01;
    baby.visible = h > 0.25; baby.scale.setScalar(2 * ss(0.25, 1, h)); babyRoof.visible = !!sh.baby; if (sh.baby) C41.flap(babyRoof, t, 0.4);
    moon.position.y = MC[1] + (sh.knock ? 0.8 * Math.abs(Math.sin(lt * 11)) * ((lt % 1.2) < 0.75 ? 1 : 0) : 0);
    lamps.visible = !!sh.lamps;
    mother.visible = !!sh.owl; if (sh.owl) { const k = sh.owl === "land" ? 1 - ss(0, 0.8, u) : sh.owl === "fly" ? ss(0.1, 1, u) : 0; mother.position.y = 21.6 + 140 * k; mother.position.z = -96 - 60 * k; C41.flap(mother, t, sh.owl === "perch" ? 0.15 : 1); }
    eyes.visible = !!sh.eyes; beam.visible = !!sh.beam && Math.floor(lt * 3) % 2 === 0; });
  CITY_VIEW.moon = { c: [0, 30, -60], r: 230, h: 80, yaw: 0.5 };
  cityStage("moontown", "moon", { at: [0, -12], box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("moonbakery", "moon", { at: [9, -12], yaw: -Math.PI / 2, box: { x: [-8, 8], z: [-3, 4] } });
  cityStage("moonroof", "moon", { at: [0, -50], ground: 21.6, box: { x: [-9, 9], z: [-2, 3] } });
  cityStage("moontop", "moon", { at: [MC[0], MC[2]], ground: MC[1] + R - 0.1, box: { x: [-4, 4], z: [-2, 3] } });
  cityStage("churchtower", "moon", { at: TW, ground: 41.2, yaw: Math.PI / 2, box: { x: [-3, 3], z: [-3, 3] } });
  seed = seed0;
}
// ---------- 42. our houses are chess pieces: a board on two giant brothers' table
{
  const seed0 = seed; seed = 4201;
  const g = placeGroup("chess", 33), S = 50, BZ = -100;
  const sq = canvasTex(512, 512, (x) => { for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { x.fillStyle = (i + j) % 2 ? "#5a3a24" : "#e8d4b0"; x.fillRect(i * 64, j * 64, 64, 64); } });
  mesh(box(8 * S, 6, 8 * S), std(0xffffff, { map: sq, roughness: 0.5 }), 0, -3, BZ, g);
  mesh(box(8 * S + 24, 5.6, 8 * S + 24), std(0x3a2414, { roughness: 0.6 }), 0, -3.2, BZ, g);
  const woodT = canvasTex(256, 256, (x) => { x.fillStyle = "#8a5a32"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 40; i++) { x.strokeStyle = pick(["#7a4a28", "#9a6a3e", "#6e4424"]); x.lineWidth = 2 + rnd() * 4; x.beginPath(); const y = rnd() * 256; x.moveTo(0, y); x.bezierCurveTo(80, y + 10, 170, y - 10, 256, y + 4); x.stroke(); } }, [12, 12]);
  flat(g, 2600, 2600, std(0xffffff, { map: woodT, roughness: 0.7 }), 0, -6, BZ);
  // the giants' room far behind: walls, a bed, a window with the night outside, a lamp
  const wallT = canvasTex(256, 256, (x) => { x.fillStyle = "#6a8ab8"; x.fillRect(0, 0, 256, 256); x.fillStyle = "#7a9ac8"; for (let i = 0; i < 8; i++) x.fillRect(i * 32, 0, 14, 256); }, [12, 4]);
  const wm = std(0xffffff, { map: wallT, roughness: 1 });
  mesh(box(3000, 1400, 10), wm, 0, 500, BZ - 1200, g); mesh(box(10, 1400, 3000), wm, -1400, 500, BZ, g); mesh(box(10, 1400, 3000), wm, 1400, 500, BZ, g);
  mesh(box(360, 260, 6), std(0x0a1a3a, { emissive: 0x0a1a3a, emissiveIntensity: 0.5 }), 500, 600, BZ - 1194, g, false); mesh(box(380, 20, 14), std(0xf4f4f4), 500, 470, BZ - 1192, g);
  mesh(new THREE.SphereGeometry(40, 20, 14), std(0xfff4c0, { emissive: 0xffd870, emissiveIntensity: 1.4 }), -700, 500, BZ - 1100, g, false);
  // the box the taken houses go into (low front wall, so the pieces inside show)
  const bx = sub(g, 300, -6, BZ - 60), bw = std(0xb88a52, { roughness: 0.8 });
  mesh(box(130, 70, 6), bw, 0, 35, -60, bx); mesh(box(130, 70, 6), bw, 0, 35, 60, bx); mesh(box(6, 70, 126), bw, 63, 35, 0, bx); mesh(box(6, 14, 126), bw, -63, 7, 0, bx); mesh(box(126, 2, 126), bw, 0, 1, 0, bx);
  { const lb = mesh(new THREE.PlaneGeometry(70, 16), std(0xffffff, { map: label("CHESS", 512, 120, "#b88a52", "#3a2010", "900 90px Arial Black") }), 59.8, 52, 0, bx, false); lb.rotation.y = -Math.PI / 2; }
  const inBox = sub(bx, 0, 2, 0); inBox.visible = false;
  [["pawn", -30, -20, "AUNT"], ["bishop", 10, -30, "SCHOOL"], ["rook", 35, 15, "BAKERY"], ["king", -20, 20, "MAYOR"], ["pawn", 30, -35]].forEach(([k, x, z, s2], i) => { const p = C41.piece(inBox, k, x, z, true, 0.85, s2); p.rotation.y = Math.PI + 0.3 * i; p.rotation.z = i % 2 ? 0.25 : -0.2; });
  // the pieces: white near (the town's side), black far
  const back = ["rook", "knight", "bishop", "queen", "king", "bishop", "knight", "rook"], C = (i, j) => [-175 + i * S, BZ - 175 + j * S], taken = [];
  const SIGNS = { "4,7": "MAYOR", "2,7": "SCHOOL", "7,7": "BAKERY", "1,6": "AUNT" };
  for (let i = 0; i < 8; i++) {
    const bk = C(i, 0); C41.piece(g, back[i], bk[0], bk[1], false); const bp = C(i, i === 3 || i === 5 ? 3 : 1); C41.piece(g, "pawn", bp[0], bp[1], false);
    const wk = C(i, 7), p = C41.piece(g, back[i], wk[0], wk[1], true, 1, SIGNS[`${i},7`]); if (i === 2 || i === 4 || i === 7) taken.push(p);
    const wj = i === 4 || i === 2 ? 4 : 6, wp = C(i, wj), pp = C41.piece(g, "pawn", wp[0], wp[1], true, 1, SIGNS[`${i},${wj}`]); if (i === 1) taken.push(pp);
  }
  const myHorse = C(6, 7);   // the hero's knight stands at file 6 of the back row
  // the giant hands from the sky: one lifts a house
  const hands = sub(g, 0, 0, 0); const hL = C41.hand(hands, -40, 0, 0, 1.6, 0xe6b487, 0xf2c41a), hR = C41.hand(hands, 60, 0, 20, 1.6, 0xe6b487, 0xf2c41a); hL.rotation.x = 0.5; hR.rotation.x = 0.3; hR.rotation.z = 0.3;
  const lifted = C41.piece(hands, "rook", 0, 30, true, 1); hands.visible = false;
  const finger = C41.hand(g, -150, 8, -170, 1.6, 0xe6b487, 0xf2c41a); finger.visible = false;   // lying on the empty squares of files a-b
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "chess") return;
    const lose = !!sh.losing; taken.forEach((p) => { p.visible = !lose; }); inBox.visible = lose;
    hands.visible = !!sh.hands; if (sh.hands) { const k = sh.hands === "lift" ? ss(0, 1, u) : 1 - ss(0, 0.8, u); hands.position.set(st.O.x - g.position.x - 10, 60 + 140 * k, st.O.z - g.position.z - 60); lifted.position.y = sh.hands === "lift" ? 0 : -60 * (1 - k); }
    finger.visible = !!sh.finger; if (sh.finger) { finger.position.y = 8 + (sh.finger === "ouch" ? 40 * ss(0.1, 0.5, u) + 3 * Math.sin(t * 40) : 0); } });
  CITY_VIEW.chess = { c: [0, 10, BZ], r: 420, h: 220, yaw: 0.45 };
  cityStage("chessboard", "chess", { at: [-50, BZ + 75], sky: "room2", box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("chesshome", "chess", { at: [myHorse[0], myHorse[1] + 21], sky: "room2", box: { x: [-8, 8], z: [-3, 4] } });
  cityStage("chesscastle", "chess", { at: [C(0, 7)[0], C(0, 7)[1] + 21], sky: "room2", box: { x: [-8, 8], z: [-3, 4] } });
  cityStage("chessking", "chess", { at: [C(4, 7)[0], C(4, 7)[1] + 21], sky: "room2", box: { x: [-8, 8], z: [-3, 4] } });
  cityStage("chessedge", "chess", { at: [-50, BZ - 192], sky: "bedroom", box: { x: [-9, 9], z: [-3, 3] }, giant: [0, -420, -300], giantScale: 60 });
  cityStage("chessbox", "chess", { at: [186, BZ - 60], yaw: -Math.PI / 2, sky: "room2", box: { x: [-8, 8], z: [-3, 3] } });
  cityStage("chessfinger", "chess", { at: [-156.7, -126], ground: 14.4, sky: "bedroom", box: { x: [-3, 3], z: [-2, 2] }, giant: [0, -420, -300], giantScale: 60 });
  seed = seed0;
}

// ---------- 43. the stars fall every night: jars of stars light the valley town, and a bed slingshot sends them home
{
  const seed0 = seed; seed = 4301;
  const g = placeGroup("stars", 34), { fill, clearOf, block } = CITY_FILL;
  const grassT = canvasTex(256, 256, (x) => { x.fillStyle = "#2e5a34"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 500; i++) { x.fillStyle = pick(["#28502e", "#3a6a3e", "#447444"]); x.fillRect(rnd() * 256, rnd() * 256, 2, 3 + rnd() * 4); } }, [60, 60]);
  flat(g, 3000, 3000, std(0xffffff, { map: grassT, roughness: 1 }), 0, 0, 0);
  flat(g, 20, 420, std(0x8a7a64, { roughness: 1 }), 0, 0.04, -40);
  // a five-point star mesh, glowing
  const starShape = (r1, r2) => { const s2 = new THREE.Shape(); for (let k = 0; k < 10; k++) { const a = Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? r2 : r1; k ? s2.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s2.moveTo(Math.cos(a) * r, Math.sin(a) * r); } return s2; };
  const starGeo = new THREE.ExtrudeGeometry(starShape(1, 0.45), { depth: 0.35, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 2 }); starGeo.center();
  const starM = std(0xfff0a0, { emissive: 0xffd24a, emissiveIntensity: 2.2, roughness: 0.4 }); C41.starGeo = starGeo; C41.starM = starM;
  const jarGlass = std(0xdff4ff, { transparent: true, opacity: 0.28, roughness: 0.05, depthWrite: false });
  const jars = [];
  const jar = (par, x, y, z, s = 1) => { const q = sub(par, x, y, z, 0, s); mesh(new THREE.CylinderGeometry(0.9, 0.9, 2.2, 14), jarGlass, 0, 1.1, 0, q, false); mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.35, 14), std(0x8a6a3a), 0, 2.35, 0, q);
    const st2 = mesh(starGeo, starM, 0, 1.1, 0, q, false); st2.scale.setScalar(0.6); jars.push(st2); return q; };
  // jar posts along the street (no lamps), jars on porches
  for (let z = 60; z > -300; z -= 16) for (const sx of [-1, 1]) { if (sx < 0 && Math.abs(z - 26) < 8) continue; const q = sub(g, sx * 11, 0, z + (sx > 0 ? 8 : 0)); mesh(new THREE.CylinderGeometry(0.25, 0.35, 8, 8), std(0x3a2a20), 0, 4, 0, q); mesh(box(2.4, 0.3, 2.4), std(0x3a2a20), 0, 8, 0, q); jar(q, 0, 8.15, 0, 0.9); }
  const COL = [0x8a6a5a, 0x6a7a8a, 0x9a8a6a, 0x7a6a8a, 0x5a7a6a, 0xa87a5a];
  for (let k = 0; k < 18; k++) { const side = k % 2 ? 1 : -1, z = 50 - Math.floor(k / 2) * 24; const q = sub(g, side * 26, 0, z, -side * Math.PI / 2); house(q, 40 + k); jar(q, -4, 0.2, 2.2, 1.1); jar(q, 4, 0.2, 2.2, 1.1); }
  const keep = clearOf([[-40, 40, -320, 90], [-60, 60, -470, -360]]);
  fill(g, { x: [-280, 280], z: [-420, 180], step: 22, size: [12, 16], colors: COL, lit: true, roof: 0x3a2a3a, keep, hgt: () => [9, 16] });
  for (let i = 0; i < 22; i++) { const a = rnd() * Math.PI * 2, r = 1000 + rnd() * 400; mesh(new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0x1e3a26, { roughness: 1 }), Math.cos(a) * r, 0, Math.sin(a) * r - 100, g, false).scale.set(200 + rnd() * 140, 120 + rnd() * 100, 180); }
  // the hill with the slingshot: a bed stood on its end, dad's red suspenders as the band
  const HL = [0, -420];
  mesh(new THREE.SphereGeometry(70, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), std(0x2e5a34, { roughness: 1 }), HL[0], -40, HL[1], g).scale.y = 0.85;
  const HTOP = -40 + 70 * 0.85;
  const sl = sub(g, HL[0], HTOP, HL[1] - 8), wood = std(0x8a5a32, { roughness: 0.7 });
  for (const sx of [-1, 1]) { const p = mesh(box(1.6, 26, 1.6), wood, sx * 7, 13, 0, sl); p.rotation.z = -sx * 0.16; mesh(new THREE.SphereGeometry(1.2, 12, 8), wood, sx * 9.1, 26.2, 0, sl); }
  mesh(box(16, 1.6, 1.6), wood, 0, 6, 0, sl); mesh(rbox(12, 2.2, 0.9, 0.3), std(0xf4f4f0), 0, 9, 0.4, sl); mesh(box(12.5, 1.2, 1.2), std(0x3a6ad8), 0, 11.5, 0.4, sl);
  const band = sub(sl, 0, 25, 0), red = std(0xd02a2a, { roughness: 0.6 });
  const bandL = mesh(box(0.6, 0.4, 1), red, 0, 0, 0, band), bandR = mesh(box(0.6, 0.4, 1), red, 0, 0, 0, band), pouch = mesh(box(2.4, 1.6, 0.8), std(0x5a3a20), 0, 0, 0, band);
  const shot = mesh(starGeo, starM, 0, 0, 0, g, false); shot.scale.setScalar(1.4); shot.visible = false;
  // the sky stars (big, few) and the falling ones (around the camera's stage)
  const sky = []; for (let k = 0; k < 60; k++) { const a = -Math.PI / 2 + (rnd() - 0.5) * 2.4, el = 0.15 + rnd() * 0.9, r = 1600;
    const s3 = mesh(starGeo, std(0xfff4c0, { emissive: 0xffe080, emissiveIntensity: 2.6 }), Math.cos(a) * Math.cos(el) * r, Math.sin(el) * r, Math.sin(a) * Math.cos(el) * r - 200, g, false);
    s3.scale.setScalar(9 + rnd() * 10); s3.lookAt(0, 0, -200); s3.userData.ph = rnd() * 6; sky.push(s3); }
  // the first 12 sit low over the hill, so the counts read in the hill shots
  sky.sort((a, b) => a.position.y - b.position.y);
  const fall = []; for (let k = 0; k < 90; k++) { const f = mesh(starGeo, starM, 0, 0, 0, g, false); f.scale.setScalar(0.35 + rnd() * 0.3); f.userData = { x: (rnd() - 0.5) * 60, z: -rnd() * 50 + 10, ph: rnd(), sp: 0.12 + rnd() * 0.1 }; f.visible = false; fall.push(f); }
  const up = []; for (let k = 0; k < 12; k++) { const f = mesh(starGeo, starM, 0, 0, 0, g, false); f.scale.setScalar(1.3); f.userData.ph = k / 12; f.visible = false; up.push(f); }
  // grandma's star soup pot (a scene prop) is built with the hand props below
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "stars") return;
    const n = sh.left === undefined ? 60 : +sh.left; sky.forEach((s3, k) => { s3.visible = k < n; const w = sh.wink ? Math.max(0.08, Math.abs(Math.cos(t * 2.2 + s3.userData.ph))) : 1; s3.scale.y = s3.scale.x * w; });
    const empty = !!sh.empty; jars.forEach((j) => { j.visible = !empty; j.rotation.y = t * 0.6; });
    const ox = st.O.x - g.position.x, oz = st.O.z - g.position.z, F = st.F, Rr = st.R;
    fall.forEach((f) => { f.visible = !!sh.fall; if (!f.visible) return; const a = (t * f.userData.sp + f.userData.ph) % 1, d = f.userData, dx = d.x + Math.sin(t + d.ph * 9) * 1.5;
      f.position.set(ox + Rr.x * dx + F.x * d.z, 34 * (1 - a) + st.ground, oz + Rr.z * dx + F.z * d.z); f.rotation.z = t * (1 + d.ph); });
    const pull = sh.pull ? ss(0, 0.6, u) : 0, fire = sh.shoot ? (lt * 1.1) % 1 : -1;
    const pz = fire >= 0 ? (fire < 0.2 ? 9 * (1 - fire / 0.2) : 0) : 9 * pull;
    const pv = new THREE.Vector3(0, -2 * (pz / 9), pz); pouch.position.copy(pv); band.updateMatrixWorld(true);
    for (const [b, sx] of [[bandL, -1], [bandR, 1]]) { const tip = new THREE.Vector3(sx * 9.1, 0, 0); b.position.copy(tip).add(pv).multiplyScalar(0.5); b.scale.z = tip.distanceTo(pv); b.lookAt(band.localToWorld(pv.clone())); }
    shot.visible = fire >= 0 && fire < 0.95; if (shot.visible) { const k = Math.max(0, (fire - 0.2) / 0.75); shot.position.set(HL[0] + 0, HTOP + 25 + 420 * k * k + 2, HL[1] - 8 - 30 - 600 * k); shot.rotation.z = t * 9; }
    up.forEach((f, i) => { f.visible = !!sh.shoot; if (!f.visible) return; const k = (t * 0.25 + f.userData.ph) % 1; f.position.set(HL[0] + Math.sin(i * 2.4) * 80 * k, HTOP + 60 + 900 * k, HL[1] - 80 - 900 * k); }); });
  CITY_VIEW.stars = { c: [0, 10, -120], r: 260, h: 90, yaw: 0.5 };
  cityStage("startown", "stars", { at: [0, -20], sky: "starless", box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("starporch", "stars", { at: [-14, 26], yaw: Math.PI / 2, sky: "starless", box: { x: [-8, 8], z: [-3, 4] } });
  cityStage("starhill", "stars", { at: [HL[0], HL[1] + 6], ground: HTOP - 0.4, sky: "starless", box: { x: [-8, 8], z: [-2, 4] } });
  seed = seed0;
}
// ---------- 44. houses grow from seeds: the garden town, my tower with no stairs, the roots, the first tree
{
  const seed0 = seed; seed = 4401;
  const g = placeGroup("seeds", 35), { fill, clearOf, block } = CITY_FILL;
  const grassT = canvasTex(256, 256, (x) => { x.fillStyle = "#5aa83e"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 600; i++) { x.fillStyle = pick(["#4e9a36", "#68b648", "#7ac04e", "#e85a9a", "#f2d24a"]); x.fillRect(rnd() * 256, rnd() * 256, 2, 3 + rnd() * 3); } }, [60, 60]);
  const ground = flat(g, 3000, 3000, std(0xffffff, { map: grassT, roughness: 1 }), 0, 0, 0);
  flat(g, 18, 440, std(0xc8a878, { roughness: 1 }), 0, 0.04, -60);
  const leafM = std(0x4aa83a, { roughness: 0.8 }), stemM = std(0x3a8a2a, { roughness: 0.8 }), brown = new THREE.Color(0x9a6a3a), green = new THREE.Color(0x4aa83a);
  const homes = [];
  // a grown house: a normal house on a root bulb, vines up the walls, a leafy crown on the roof
  const grown = (x, z, ry, s, i) => { const q = sub(g, x, 0, z, ry, s), h = sub(q, 0, 0, 0); house(h, i);
    mesh(new THREE.SphereGeometry(5, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0x8a5a32, { roughness: 1 }), 0, 0, -6, q).scale.set(2.2, 0.5, 1.8);
    for (let k = 0; k < 3; k++) { const v = mesh(new THREE.CylinderGeometry(0.3, 0.4, 12, 6), stemM, -6 + k * 6, 6, 0.4, h); v.rotation.z = (k - 1) * 0.15; }
    for (let k = 0; k < 6; k++) mesh(new THREE.SphereGeometry(2.2, 10, 8), leafM, -6 + k * 2.4, 15 + (k % 2) * 1.5, -6, h).scale.set(1.2, 0.7, 1.2);
    homes.push(h); return q; };
  for (let k = 0; k < 20; k++) { const side = k % 2 ? 1 : -1, z = 60 - Math.floor(k / 2) * 26; if (z <= 8 && z >= -20) continue; grown(side * 24, z, -side * Math.PI / 2, 0.95, k * 3 + 1); }
  const keep = clearOf([[-40, 40, -330, 100], [-90, 90, -280, -140], [-78, -42, -138, -96]]);
  for (let x = -260; x <= 260; x += 26) for (let z = -400; z <= 200; z += 26) { const px = x + (rnd() - 0.5) * 8, pz = z + (rnd() - 0.5) * 8; if (keep(px, pz, 9) && Math.hypot(px, pz + 100) < 320) grown(px, pz, Math.round(rnd() * 4) * Math.PI / 2, 0.8 + rnd() * 0.3, Math.floor(rnd() * 40)); }
  // flowers as big as trees, hedges
  for (let k = 0; k < 40; k++) { const z = 70 - k * 9, x = (k % 2 ? 13 : -13); if (x > 0 && Math.abs(z + 12) < 16 || x < 0 && Math.abs(z + 6) < 14) continue; const q = sub(g, x, 0, z); mesh(new THREE.CylinderGeometry(0.3, 0.4, 7, 6), stemM, 0, 3.5, 0, q); const c = pick([0xe85a9a, 0xf2d24a, 0xe8402a, 0x9a5ae8]);
    for (let p = 0; p < 5; p++) { const a = p / 5 * Math.PI * 2; mesh(new THREE.SphereGeometry(0.9, 8, 6), std(c), Math.cos(a) * 1.1, 7.2, Math.sin(a) * 1.1, q).scale.y = 0.5; } mesh(new THREE.SphereGeometry(0.6, 8, 6), std(0xf2c41a), 0, 7.4, 0, q); }
  // my plot by the main street: a house growing out of the ground (sh.grow)
  const PL = [-24, -6]; const plot = sub(g, PL[0], 0, PL[1], Math.PI / 2); flat(plot, 22, 18, std(0x6a4426, { roughness: 1 }), 0, 0.06, -6);
  const sprout = sub(plot, 0, 0, -6); { for (let k = 0; k < 3; k++) { const l = mesh(new THREE.SphereGeometry(1, 10, 8), leafM, (k - 1) * 0.9, 1.4, 0, sprout); l.scale.set(0.7, 0.25, 1.2); l.rotation.y = k * 1.2; } mesh(new THREE.CylinderGeometry(0.15, 0.2, 1.4, 6), stemM, 0, 0.7, 0, sprout); }
  const growH = sub(plot, 0, 0, 0); house(growH, 6); growH.visible = false;
  // my tower: tall, thin, twelve little bathroom windows, no door, no stairs (sh.stairs adds them)
  const TWR = [-60, -120], twr = sub(g, TWR[0], 0, TWR[1]);
  mesh(box(9, 84, 9), std(0x6ab8e8, { roughness: 0.7 }), 0, 42, 0, twr); mesh(new THREE.ConeGeometry(7.5, 10, 4), std(0xe8402a), 0, 89, 0, twr).rotation.y = Math.PI / 4;
  for (let k = 0; k < 12; k++) { mesh(new THREE.CircleGeometry(1.2, 16), std(0xe8f4ff, { emissive: 0xbfe0ff, emissiveIntensity: 0.4 }), (k % 2 ? 2 : -2), 8 + k * 6.3, 4.55, twr, false); }
  mesh(new THREE.PlaneGeometry(8, 1.8), std(0xffffff, { map: label("12 BATHROOMS", 512, 110, "#ffffff", "#2a6ad8", "900 64px Arial Black") }), 0, 6.5, 4.56, twr, false);
  mesh(new THREE.SphereGeometry(6, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), std(0x8a5a32, { roughness: 1 }), 0, 0, 0, twr).scale.set(1.6, 0.5, 1.6);
  const stairs = sub(twr, 0, 0, 0); for (let k = 0; k < 110; k++) { const a = k * 0.42, y = k * 0.76; mesh(box(4, 0.5, 2.2), std(0xc8a070), Math.sin(a) * 7, y + 0.5, Math.cos(a) * 7, stairs).rotation.y = a; } stairs.visible = false;
  // the seed shop (shelves full of seed jars, or empty)
  const shop = sub(g, 24, 0, -12, -Math.PI / 2); mesh(box(18, 12, 12), std(0xf2e2b0), 0, 6, -6, shop); mesh(new THREE.ConeGeometry(13, 6, 4), std(0x3a8a2a), 0, 15, -6, shop).rotation.y = Math.PI / 4;
  mesh(new THREE.PlaneGeometry(12, 3), std(0xffffff, { map: label("SEEDS", 512, 120, "#2a5a1a", "#fff4b0", "900 90px Arial Black"), emissive: 0xffffff, emissiveIntensity: 0.2 }), 0, 10, 0.1, shop, false);
  mesh(box(14, 6, 0.3), std(0x2a2018), 0, 4, 0.1, shop, false); const shelf = sub(shop, 0, 0, 0.4);
  for (const y of [2.2, 4.4]) mesh(box(13, 0.3, 1.2), std(0x8a5a32), 0, y, 0, shelf);
  const seedsIn = sub(shelf, 0, 0, 0); for (let k = 0; k < 16; k++) { const q = sub(seedsIn, -5.6 + (k % 8) * 1.6, 2.4 + Math.floor(k / 8) * 2.2, 0); mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.4, 10), jarGlassS(), 0, 0.7, 0, q, false); mesh(new THREE.SphereGeometry(0.35, 8, 6), std(pick([0x8a5a32, 0x6a4020, 0xa87040])), 0, 0.5, 0, q).scale.y = 1.4; }
  function jarGlassS() { return std(0xdff4ff, { transparent: true, opacity: 0.35, roughness: 0.05, depthWrite: false }); }
  // the oldest house in town: really the first tree (a door and windows in the trunk)
  const OT = [0, -210], ot = sub(g, OT[0], 0, OT[1]), bark = std(0x7a5232, { roughness: 1 });
  mesh(new THREE.CylinderGeometry(16, 22, 60, 16), bark, 0, 30, 0, ot); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, r1 = mesh(new THREE.CylinderGeometry(3, 6, 40, 8), bark, Math.sin(a) * 26, 4, Math.cos(a) * 26, ot); r1.rotation.set(Math.cos(a) * 1.2, 0, -Math.sin(a) * 1.2); }
  mesh(rbox(7, 11, 1, 0.4), std(0x4a2a18), 0, 5.5, 21.2, ot); for (const [x, y] of [[-8, 18], [8, 18], [0, 32], [-9, 40], [9, 40]]) mesh(box(4, 4, 0.6), glassLit, x, y, 19.2 - y * 0.08, ot, false);
  mesh(new THREE.PlaneGeometry(14, 3), std(0xffffff, { map: label("OLDEST HOUSE", 512, 110, "#4a2a18", "#ffe9a8", "900 62px Arial Black") }), 0, 14, 20.6, ot, false);
  const crown = sub(ot, 0, 60, 0), crownM = std(0x3a9a32, { roughness: 0.9 }); for (let k = 0; k < 14; k++) { const a = rnd() * Math.PI * 2, r = rnd() * 40; mesh(new THREE.SphereGeometry(22 + rnd() * 10, 16, 12), crownM, Math.cos(a) * r, 10 + rnd() * 26, Math.sin(a) * r, crown); }
  const bloom = sub(crown, 0, 0, 0); for (let k = 0; k < 120; k++) { const a = rnd() * Math.PI * 2, el = rnd() * 1.3, r = 48 + rnd() * 8;
    mesh(k % 3 ? new THREE.SphereGeometry(2.2, 8, 6) : new THREE.SphereGeometry(1.6, 8, 6), std(k % 3 ? 0xf4a0c8 : 0xf2c41a, { emissive: k % 3 ? 0x6a1a40 : 0x6a4a00, emissiveIntensity: 0.4 }), Math.cos(a) * Math.cos(el) * r, 18 + Math.sin(el) * r * 0.7, Math.sin(a) * Math.cos(el) * r, bloom); } bloom.visible = false;
  // water poured on the roots (sh.water), a crowd of buckets
  const pours = []; for (let k = 0; k < 10; k++) { const a = -0.9 + k * 0.2, w = mesh(new THREE.CylinderGeometry(0.5, 0.9, 6, 8), std(0x5ab4ff, { transparent: true, opacity: 0.7, emissive: 0x2a7ad8, emissiveIntensity: 0.4 }), Math.sin(a) * 32, 3, Math.cos(a) * 32, ot, false); w.visible = false; pours.push(w); }
  // underground: the roots of every house run to the first tree
  const U = sub(g, 0, -300, 0), dirt = std(0x9a6a44, { roughness: 1, emissive: 0x3a2010, emissiveIntensity: 0.4 });
  flat(U, 600, 600, dirt, 0, 0, -100); { const c2 = flat(U, 600, 600, dirt, 0, 40, -100); c2.rotation.x = Math.PI / 2; } mesh(box(600, 60, 10), dirt, 0, 20, -300, U);
  [-56, -40, -26, -15, 15, 26, 40, 56].forEach((x, k) => { const r2 = mesh(new THREE.CylinderGeometry(1.6 + k % 3, 2.4 + k % 3, 420, 10), std(0xc8a070, { roughness: 1, emissive: 0x4a3010, emissiveIntensity: 0.3 }), x, 3 + (k % 4) * 8, -100, U); r2.rotation.x = Math.PI / 2; r2.rotation.z = -x * 0.004; });
  for (let k = 0; k < 60; k++) mesh(new THREE.SphereGeometry(0.4, 6, 4), std(0xc8ff8a, { emissive: 0x8aff4a, emissiveIntensity: 1.5 }), (rnd() - 0.5) * 200, 2 + rnd() * 36, -rnd() * 300 + 50, U, false);
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "seeds") return;
    const w = C41.v(sh.wilt, u); homes.forEach((h, i) => { h.rotation.z = (i % 2 ? 1 : -1) * 0.1 * w; h.rotation.x = (i % 3 - 1) * 0.06 * w; });
    leafM.color.copy(green).lerp(brown, w); crownM.color.set(0x3a9a32).lerp(brown, sh.dry ? 0.75 : 0);
    const gr = sh.grow !== undefined ? C41.v(sh.grow, u) : 0; growH.visible = gr > 0.02; sprout.visible = gr <= 0.02 && !!sh.sprout; growH.scale.set(0.3 + 0.7 * gr, Math.max(0.02, gr), 0.3 + 0.7 * gr);
    stairs.visible = !!sh.stairs; seedsIn.visible = !sh.empty; bloom.visible = !!sh.bloom; pours.forEach((p, i) => { p.visible = !!sh.water; p.position.y = 3 + ((t * 2 + i * 0.3) % 1) * 2; }); });
  CITY_VIEW.seeds = { c: [0, 10, -90], r: 260, h: 110, yaw: 0.5 };
  cityStage("seedtown", "seeds", { at: [0, 10], box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("seedplot", "seeds", { at: [PL[0] + 16, PL[1]], yaw: Math.PI / 2, box: { x: [-8, 8], z: [-3, 5] } });
  cityStage("seedshop", "seeds", { at: [11, -12], yaw: -Math.PI / 2, box: { x: [-8, 8], z: [-3, 4] } });
  cityStage("seedtower", "seeds", { at: [TWR[0], TWR[1] + 34], box: { x: [-8, 8], z: [-3, 5] } });
  cityStage("seedroots", "seeds", { at: [0, 20], ground: -300, sky: "attic", box: { x: [-10, 10], z: [-3, 6] } });
  cityStage("oldtree", "seeds", { at: [OT[0], OT[1] + 84], box: { x: [-12, 12], z: [-4, 8] } });
  seed = seed0;
}

// ---------- 45. everyone dances at noon: the pastel town on top of a giant music box (gears, pin drum, a key like a windmill)
{
  const seed0 = seed; seed = 4501;
  const g = placeGroup("musicbox", 36), { fill, clearOf, block } = CITY_FILL, X0 = 260, Z0 = -340, Z1 = 180, BOT = -420;
  const tileT = canvasTex(256, 256, (x) => { for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { x.fillStyle = pick(["#e89ab8", "#a8b8e8", "#eac888", "#98d0b0"]); x.fillRect(i * 32, j * 32, 31, 31); } }, [60, 60]);
  mesh(box(2 * X0, 4, Z1 - Z0), std(0xffffff, { map: tileT, roughness: 0.95 }), 0, -2, (Z0 + Z1) / 2, g);
  const lac = std(0x8a2a3a, { roughness: 0.35, metalness: 0.1 }), gold = std(0xe0b040, { metalness: 0.8, roughness: 0.3 });
  const WIN = [-200, 40, -40, -330];   // the open part of the +x side: z from, z to, y top, y bottom
  const H = -BOT;
  mesh(box(10, H, Z1 - Z0), lac, -X0 - 5, BOT / 2, (Z0 + Z1) / 2, g); mesh(box(2 * X0, H, 10), lac, 0, BOT / 2, Z1 + 5, g); mesh(box(2 * X0, H, 10), lac, 0, BOT / 2, Z0 - 5, g);
  mesh(box(10, -WIN[2], Z1 - Z0), lac, X0 + 5, WIN[2] / 2, (Z0 + Z1) / 2, g); mesh(box(10, WIN[3] - BOT, Z1 - Z0), lac, X0 + 5, (WIN[3] + BOT) / 2, (Z0 + Z1) / 2, g);
  mesh(box(10, WIN[2] - WIN[3], WIN[0] - Z0), lac, X0 + 5, (WIN[2] + WIN[3]) / 2, (Z0 + WIN[0]) / 2, g); mesh(box(10, WIN[2] - WIN[3], Z1 - WIN[1]), lac, X0 + 5, (WIN[2] + WIN[3]) / 2, (Z1 + WIN[1]) / 2, g);
  for (const y of [0.6, BOT + 4]) { mesh(box(2 * X0 + 16, 3, 8), gold, 0, y, Z1 + 8, g); mesh(box(2 * X0 + 16, 3, 8), gold, 0, y, Z0 - 8, g); mesh(box(8, 3, Z1 - Z0 + 16), gold, X0 + 8, y, (Z0 + Z1) / 2, g); mesh(box(8, 3, Z1 - Z0 + 16), gold, -X0 - 8, y, (Z0 + Z1) / 2, g); }
  mesh(box(4, -WIN[2] + WIN[3] + 8, 4), gold, X0 + 11, (WIN[2] + WIN[3]) / 2, WIN[0], g); mesh(box(4, -WIN[2] + WIN[3] + 8, 4), gold, X0 + 11, (WIN[2] + WIN[3]) / 2, WIN[1], g);
  // ledges on the outside (the way down), the dresser top, the giant room
  for (const y of [-150, -290]) mesh(box(16, 2, WIN[1] - WIN[0] + 40), gold, X0 + 16, y - 1, (WIN[0] + WIN[1]) / 2, g);
  for (let y = -10; y > BOT; y -= 14) mesh(box(3, 0.8, 3), gold, X0 + 12, y, WIN[1] + 12, g);
  const woodT = canvasTex(256, 256, (x) => { x.fillStyle = "#c89a6a"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 40; i++) { x.strokeStyle = pick(["#b88a5a", "#d8aa7a", "#a87a4a"]); x.lineWidth = 2 + rnd() * 4; x.beginPath(); const y = rnd() * 256; x.moveTo(0, y); x.bezierCurveTo(80, y + 10, 170, y - 10, 256, y + 4); x.stroke(); } }, [14, 14]);
  flat(g, 5000, 5000, std(0xffffff, { map: woodT, roughness: 0.7 }), 0, BOT, 0);
  const wallT = canvasTex(256, 256, (x) => { x.fillStyle = "#f2d8e0"; x.fillRect(0, 0, 256, 256); x.fillStyle = "#f8e6ec"; for (let i = 0; i < 8; i++) x.fillRect(i * 32, 0, 14, 256); }, [14, 6]);
  const wm = std(0xffffff, { map: wallT, roughness: 1 }); mesh(box(5000, 3000, 10), wm, 0, 800, -2200, g); mesh(box(10, 3000, 5000), wm, 2200, 800, 0, g); mesh(box(10, 3000, 5000), wm, -2200, 800, 0, g);
  // inside: a dark back wall, gears, the pin drum and the comb
  mesh(box(6, -WIN[3] + 30, WIN[1] - WIN[0] + 60), std(0x2a1418, { roughness: 1 }), 170, (WIN[3]) / 2 - 10, (WIN[0] + WIN[1]) / 2, g);
  const brass = std(0xd8a840, { metalness: 0.75, roughness: 0.35, emissive: 0x3a2400, emissiveIntensity: 0.6 }), gears = [];
  const gear = (y, z, r, x = 235, sp = 1) => { const q = sub(g, x, y, z); const w = sub(q, 0, 0, 0); const d = mesh(new THREE.CylinderGeometry(r, r, 6, 32), brass, 0, 0, 0, w); d.rotation.z = Math.PI / 2;
    const n = Math.round(r / 2.6); for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2; mesh(box(6, 4, 4), brass, 0, Math.cos(a) * (r + 1.6), Math.sin(a) * (r + 1.6), w).rotation.x = -a; }
    mesh(new THREE.CylinderGeometry(r * 0.25, r * 0.25, 8, 16), std(0x6a4a20, { metalness: 0.6 }), 0, 0, 0, w).rotation.z = Math.PI / 2; for (let k = 0; k < 4; k++) mesh(box(5, r * 1.5, 3), std(0x2a1418), -0.5, 0, 0, w).rotation.x = k * Math.PI / 4;
    gears.push([w, sp]); };
  gear(-90, -150, 42, 236, 1); gear(-90, -64, 40, 230, -1.05); gear(-150, -110, 26, 244, 1.6); gear(-190, -20, 34, 236, -1.2); gear(-200, -170, 30, 240, 1.4); gear(-130, 10, 22, 246, 1.9);
  const drum = sub(g, 222, -270, -80); { const d = mesh(new THREE.CylinderGeometry(30, 30, 230, 32), brass, 0, 0, 0, drum); d.rotation.x = Math.PI / 2;
    for (let k = 0; k < 140; k++) { const a = rnd() * Math.PI * 2, z = (rnd() - 0.5) * 220; const p = mesh(new THREE.CylinderGeometry(0.9, 0.9, 4, 6), std(0xf2f2f2, { metalness: 0.8, roughness: 0.2 }), Math.cos(a) * 31.5, Math.sin(a) * 31.5, z, drum); p.rotation.z = a - Math.PI / 2; } }
  for (let k = 0; k < 40; k++) mesh(box(28, 2.4, 3.6), std(0xc8ccd2, { metalness: 0.85, roughness: 0.25 }), 258, -238 + (k % 2) * 0.4, -190 + k * 5.6, g);
  // the key outside: shaft from the wall, a two-lobed bow as big as a windmill
  const key = sub(g, X0 + 10, BOT + 52, 110); mesh(new THREE.CylinderGeometry(6, 6, 50, 16), gold, 25, 0, 0, key).rotation.z = Math.PI / 2;
  const bow = sub(key, 52, 0, 0); for (const s2 of [-1, 1]) { const l = mesh(new THREE.CylinderGeometry(20, 20, 5, 32), gold, 0, s2 * 26, 0, bow); l.rotation.z = Math.PI / 2; mesh(new THREE.CylinderGeometry(8, 8, 6, 24), std(0x8a2a3a), 0, s2 * 26, 0, bow).rotation.z = Math.PI / 2; }
  mesh(box(6, 36, 14), gold, 0, 0, 0, bow);
  // the town on the lid: pastel houses, bunting, the ballerina tower in the middle
  const PAS = [0xf4b8c8, 0xb8d8f4, 0xf8e0a8, 0xc8f0d0, 0xe0c8f4, 0xf8c8a8];
  for (let k = 0; k < 18; k++) { const side = k % 2 ? 1 : -1, z = 80 - Math.floor(k / 2) * 26; block(g, side * 24, z, 14, 12, 12 + rnd() * 8, pick(PAS), { roof: pick([0xe87aa0, 0x7aa8e8, 0xa87ae8]), ry: -side * Math.PI / 2 }); }
  const keep = clearOf([[-36, 36, -160, 170], [-60, 60, -130, -30]]);
  fill(g, { x: [-240, 240], z: [-320, 160], step: 22, size: [12, 16], colors: PAS, roof: 0xe87aa0, spire: 0x7aa8e8, keep, hgt: () => [10, 20] });
  for (let z = 100; z > -150; z -= 20) for (let i = 0; i < 12; i++) { const x = -22 + i * 4, c = BRIGHT[i % 6]; const f = mesh(new THREE.ConeGeometry(0.9, 1.8, 3), std(c), x, 14 - 1.5 * Math.sin(i / 11 * Math.PI), z, g, false); f.rotation.x = Math.PI; }
  const BT = [0, -80], tower = sub(g, BT[0], 0, BT[1]);
  mesh(new THREE.CylinderGeometry(10, 12, 36, 24), std(0xf4b8c8, { roughness: 0.5 }), 0, 18, 0, tower); for (const y of [2, 18, 35]) mesh(new THREE.CylinderGeometry(12.6, 12.6, 1.6, 24), gold, 0, y, 0, tower);
  const bal = sub(tower, 0, 36.8, 0), pink = std(0xf8a8c8, { roughness: 0.5 }), skin = std(0xf2d2b0);
  mesh(new THREE.CylinderGeometry(0.6, 0.6, 9, 8), skin, 0.8, 4.5, 0, bal); const leg2 = mesh(new THREE.CylinderGeometry(0.6, 0.6, 8, 8), skin, -2.5, 8, 0, bal); leg2.rotation.z = 1.1;
  mesh(new THREE.ConeGeometry(7, 2.6, 24, 1, true), std(0xfde0ec, { side: THREE.DoubleSide, roughness: 0.9 }), 0, 9.2, 0, bal); mesh(new THREE.CylinderGeometry(1.6, 1.3, 6, 12), pink, 0, 12.6, 0, bal);
  mesh(new THREE.SphereGeometry(1.9, 16, 12), skin, 0, 17.3, 0, bal); mesh(new THREE.SphereGeometry(1.0, 10, 8), std(0x5a3a1a), 0, 19.2, -0.4, bal);
  mesh(new THREE.TorusGeometry(4, 0.45, 8, 20, Math.PI), skin, 0, 16, 0, bal);
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "musicbox") return;
    const sp = sh.music === undefined ? 1 : +sh.music; bal.rotation.y = t * 2.2 * sp; gears.forEach(([w, s2]) => { w.rotation.x = t * 0.5 * s2 * Math.max(sp, 0.05); }); drum.rotation.z = -t * 0.3 * Math.max(sp, 0.05);
    bow.rotation.x = sh.wind ? lt * 0.9 : 0.4; });
  CITY_VIEW.musicbox = { c: [80, -120, -80], r: 760, h: 300, yaw: 0.75 };
  cityStage("musictown", "musicbox", { at: [0, 10], sky: "pastel", box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("musicplaza", "musicbox", { at: [BT[0], BT[1] + 30], sky: "pastel", box: { x: [-12, 12], z: [-4, 8] } });
  cityStage("musicedge", "musicbox", { at: [X0 - 10, WIN[1] + 12], yaw: -Math.PI / 2, sky: "pastel", box: { x: [-6, 6], z: [-2, 6] } });
  cityStage("musicgears", "musicbox", { at: [X0 + 18, -80], ground: -150, yaw: Math.PI / 2, sky: "pastel", box: { x: [-9, 9], z: [-2, 2] } });
  cityStage("musicdrum", "musicbox", { at: [X0 + 18, -80], ground: -290, yaw: Math.PI / 2, sky: "pastel", box: { x: [-9, 9], z: [-2, 2] } });
  cityStage("musickeynear", "musicbox", { at: [X0 + 70, 84], ground: BOT, yaw: Math.PI / 2, sky: "pastel", box: { x: [-6, 6], z: [-3, 3] } });
  cityStage("musickey", "musicbox", { at: [X0 + 150, 110], ground: BOT, yaw: Math.PI / 2, sky: "pastel", box: { x: [-9, 9], z: [-3, 3] } });
  seed = seed0;
}
// ---------- 46. the ground turns like a page: a pop-up paper town in a bedtime book, read by a giant girl with a flashlight
{
  const seed0 = seed; seed = 4601;
  const g = placeGroup("popup", 37), PW = 360, PZ0 = -300, PZ1 = 220, PC = (PZ0 + PZ1) / 2;
  const pageT = canvasTex(512, 512, (x) => { x.fillStyle = "#f6f0e0"; x.fillRect(0, 0, 512, 512); x.fillStyle = "rgba(90,80,70,0.35)"; for (let j = 0; j < 7; j++) for (let i = 0; i < 4; i++) x.fillRect(30 + i * 118, 18 + j * 9, 100 - (i * 13 + j * 7) % 40, 4);
    for (let j = 0; j < 6; j++) x.fillRect(30, 440 + j * 10, 400 - j * 30, 4); x.strokeStyle = "rgba(120,100,80,0.25)"; x.lineWidth = 3; x.strokeRect(14, 8, 484, 496); });
  const pageM = std(0xffffff, { map: pageT, roughness: 0.95 });
  for (const s2 of [-1, 1]) { const p = flat(g, PW, PZ1 - PZ0, pageM, s2 * PW / 2, 0, PC); mesh(box(PW, 6, PZ1 - PZ0), std(0xf4ecd8), s2 * PW / 2, -3.05, PC, g); }
  mesh(box(2 * PW + 20, 3, PZ1 - PZ0 + 20), std(0x8a2a2a, { roughness: 0.6 }), 0, -7.4, PC, g); mesh(box(3, 0.6, PZ1 - PZ0), std(0xd8ccb0), 0, 0.1, PC, g);
  const quilt = canvasTex(256, 256, (x) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { x.fillStyle = pick(["#4a6ab8", "#e8a0b8", "#f2d47a", "#8ac0a0", "#b8a0e0"]); x.fillRect(i * 64, j * 64, 64, 64); x.strokeStyle = "#ffffff"; x.setLineDash([6, 6]); x.lineWidth = 3; x.strokeRect(i * 64 + 4, j * 64 + 4, 56, 56); } }, [10, 10]);
  flat(g, 4000, 4000, std(0xffffff, { map: quilt, roughness: 1 }), 0, -9, 0);
  const bedStuff = sub(g, 0, 0, 0); mesh(box(1400, 500, 60), std(0x6a4a3a), 0, 200, PZ0 - 1500, bedStuff); mesh(rbox(900, 160, 300, 60), std(0xdfe4f0, { roughness: 1 }), 0, 60, PZ0 - 1200, bedStuff);
  // a paper cut-out: a canvas drawing on a thin card, with a fold tab behind it
  const card = (par, x, z, w, h, draw, ry = 0) => { const q = sub(par, x, 0, z, ry); const tx = canvasTex(256, Math.round(256 * h / w), draw);
    const m2 = mesh(new THREE.PlaneGeometry(w, h), std(0xffffff, { map: tx, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 }), 0, h / 2, 0, q, false); m2.castShadow = true;
    const tab = mesh(new THREE.PlaneGeometry(w * 0.5, h * 0.4), std(0xf0e8d4, { side: THREE.DoubleSide }), 0, h * 0.2, -h * 0.2, q, false); tab.rotation.x = -0.8; return q; };
  const ink = (x, f, s2, lw = 6) => { x.lineWidth = lw; x.strokeStyle = "#2a2a3a"; x.fillStyle = f; x.fill(); x.stroke(); };
  const houseCard = (c1, c2) => (x, w, h) => { x.clearRect(0, 0, w, h); x.beginPath(); x.moveTo(20, h * 0.42); x.lineTo(w / 2, 8); x.lineTo(w - 20, h * 0.42); x.closePath(); ink(x, c2);
    x.beginPath(); x.rect(34, h * 0.42, w - 68, h * 0.56); ink(x, c1); x.beginPath(); x.rect(w / 2 - 22, h - 80, 44, 76); ink(x, "#8a4a2a");
    for (const xx of [60, w - 100]) { x.beginPath(); x.rect(xx, h * 0.5, 40, 40); ink(x, "#ffe08a", 0, 5); } };
  const scenes = {};
  const SC = (name) => (scenes[name] = sub(g, 0, 0, 0));
  // the town page
  { const s2 = SC("town"); const C2 = [["#f4c0a0", "#c84a3a"], ["#bfe0f4", "#3a6ab8"], ["#f8e8a0", "#3a9a5a"], ["#e0c8f4", "#8a4ab8"], ["#c8f0c8", "#d86a3a"]];
    for (let k = 0; k < 40; k++) { const side = k % 2 ? 1 : -1, row = Math.floor(k / 2); const x = 150 + side * (22 + (row % 3) * 26), z = 120 - row * 22; if (x < 8 || x > PW - 10) continue; const c = C2[k % 5]; card(s2, x, z, 16, 20, houseCard(c[0], c[1])); }
    for (let k = 0; k < 30; k++) { const x = -PW + 30 + rnd() * (PW - 60), z = PZ0 + 40 + rnd() * (PZ1 - PZ0 - 80), c = C2[k % 5]; card(s2, x, z, 16, 20, houseCard(c[0], c[1])); }
    for (let k = 0; k < 26; k++) { const x = 20 + rnd() * (PW - 40), z = PZ0 + 30 + rnd() * 120; card(s2, x, z, 10, 16, (x2, w, h) => { x2.clearRect(0, 0, w, h); x2.beginPath(); x2.rect(w / 2 - 12, h * 0.55, 24, h * 0.45); ink(x2, "#8a5a32"); x2.beginPath(); x2.arc(w / 2, h * 0.36, w * 0.4, 0, 7); ink(x2, "#5ab84a"); }); }
    flat(s2, 18, PZ1 - PZ0 - 40, std(0xd8c8a8, { roughness: 1 }), 150, 0.05, PC); }
  // the jungle page
  { const s2 = SC("jungle"); for (let k = 0; k < 70; k++) { const x = (rnd() - 0.5) * 2 * (PW - 30), z = PZ0 + 20 + rnd() * (PZ1 - PZ0 - 40); if (Math.abs(x - 150) < 14 && z > -40) continue;
      card(s2, x, z, 18, 30, (x2, w, h) => { x2.clearRect(0, 0, w, h); x2.beginPath(); x2.moveTo(w / 2 - 6, h); x2.lineTo(w / 2 - 2, h * 0.3); x2.lineTo(w / 2 + 4, h * 0.3); x2.lineTo(w / 2 + 6, h); x2.closePath(); ink(x2, "#a8743a");
        for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; x2.beginPath(); x2.ellipse(w / 2 + Math.cos(a) * w * 0.25, h * 0.28 + Math.sin(a) * h * 0.1, w * 0.26, h * 0.06, a, 0, 7); ink(x2, "#3aa84a", 0, 4); } }, rnd() * 0.6 - 0.3); }
    flat(s2, 40, PZ1 - PZ0, std(0x5ab4e8, { roughness: 0.6 }), -60, 0.05, PC); }
  // the pirate page
  { const s2 = SC("pirate"); for (let j = 0; j < 12; j++) for (let i = 0; i < 6; i++) card(s2, -PW + 60 + i * 120 + (j % 2) * 60, PZ0 + 30 + j * 40, 70, 8, (x2, w, h) => { x2.clearRect(0, 0, w, h); x2.beginPath(); x2.moveTo(0, h); for (let k = 0; k <= 8; k++) x2.quadraticCurveTo(k * w / 8 - w / 16, 0, k * w / 8, h * 0.6); x2.lineTo(w, h); x2.closePath(); ink(x2, "#3a8ad8", 0, 4); });
    card(s2, 120, -120, 120, 100, (x2, w, h) => { x2.clearRect(0, 0, w, h); x2.beginPath(); x2.moveTo(10, h * 0.62); x2.lineTo(w - 10, h * 0.62); x2.lineTo(w - 40, h - 6); x2.lineTo(40, h - 6); x2.closePath(); ink(x2, "#8a4a2a");
      x2.beginPath(); x2.rect(w / 2 - 4, 10, 8, h * 0.55); ink(x2, "#5a3a20"); x2.beginPath(); x2.moveTo(w / 2 + 8, 20); x2.quadraticCurveTo(w * 0.85, h * 0.3, w / 2 + 8, h * 0.55); x2.closePath(); ink(x2, "#f6f2e6");
      x2.beginPath(); x2.moveTo(w / 2 - 8, 30); x2.quadraticCurveTo(w * 0.2, h * 0.35, w / 2 - 8, h * 0.55); x2.closePath(); ink(x2, "#f6f2e6"); x2.fillStyle = "#111"; x2.fillRect(w / 2 - 14, 2, 28, 16); }); }
  // the castle page, with a very rude dragon (tongue out)
  { const s2 = SC("castle"); card(s2, 150, -160, 150, 110, (x2, w, h) => { x2.clearRect(0, 0, w, h); for (const [x0, ww, hh] of [[10, 40, 0.15], [w - 50, 40, 0.15], [w / 2 - 30, 60, 0.0]]) { x2.beginPath(); x2.rect(x0, h * hh + 20, ww, h); ink(x2, "#b8b8c8"); x2.beginPath(); x2.moveTo(x0 - 6, h * hh + 22); x2.lineTo(x0 + ww / 2, h * hh - 10); x2.lineTo(x0 + ww + 6, h * hh + 22); x2.closePath(); ink(x2, "#c84a6a"); }
      x2.beginPath(); x2.rect(30, h * 0.45, w - 60, h * 0.55); ink(x2, "#a8a8b8"); x2.beginPath(); x2.arc(w / 2, h - 2, 22, Math.PI, 0); ink(x2, "#5a3a20"); });
    card(s2, 60, -40, 70, 50, (x2, w, h) => { x2.clearRect(0, 0, w, h); x2.beginPath(); x2.ellipse(w * 0.45, h * 0.62, w * 0.3, h * 0.24, 0, 0, 7); ink(x2, "#4ab84a"); x2.beginPath(); x2.ellipse(w * 0.78, h * 0.36, w * 0.15, h * 0.16, 0, 0, 7); ink(x2, "#4ab84a");
      x2.beginPath(); x2.moveTo(w * 0.9, h * 0.42); x2.quadraticCurveTo(w * 1.0, h * 0.5, w * 0.94, h * 0.6); x2.lineTo(w * 0.88, h * 0.46); ink(x2, "#e84a6a", 0, 3); x2.fillStyle = "#111"; x2.beginPath(); x2.arc(w * 0.8, h * 0.3, 4, 0, 7); x2.fill();
      x2.beginPath(); x2.moveTo(w * 0.15, h * 0.6); x2.lineTo(0, h * 0.4); x2.lineTo(w * 0.2, h * 0.5); ink(x2, "#4ab84a", 0, 4); for (let i = 0; i < 4; i++) { x2.beginPath(); x2.moveTo(w * (0.25 + i * 0.12), h * 0.4); x2.lineTo(w * (0.31 + i * 0.12), h * 0.26); x2.lineTo(w * (0.37 + i * 0.12), h * 0.4); ink(x2, "#e8c84a", 0, 3); } }, 0.5); }
  // the page that turns over the town (the sky folding over)
  const turn = sub(g, 0, 22, PC); { const pg = mesh(new THREE.PlaneGeometry(PW, PZ1 - PZ0), std(0xffffff, { map: pageT, side: THREE.DoubleSide, roughness: 0.95 }), PW / 2, 0, 0, turn, false); pg.rotation.x = -Math.PI / 2; } turn.visible = false;
  // the reader's flashlight beam
  const beam = sub(g, 120, 520, PZ0 - 520); { const L2 = 820, c = mesh(new THREE.CylinderGeometry(0.5, 130, L2, 32, 1, true), new THREE.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }), 0, -L2 / 2, 0, beam, false);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), new THREE.Vector3(30, -520, 520 + PC).normalize()); } beam.visible = false;
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "popup") return;
    const pg = sh.page || "town"; for (const [k, s2] of Object.entries(scenes)) s2.visible = k === pg;
    const k = sh.turn ? ss(0, 1, u) : 0; turn.visible = !!sh.turn; turn.rotation.z = Math.PI * (1 - k);
    scenes[pg].scale.y = sh.turn ? Math.max(0.03, 1 - ss(0.5, 0.95, u)) : sh.flat ? 0.03 : sh.pop ? Math.max(0.03, ss(0, 0.6, u)) : 1;
    beam.visible = !!sh.light; bedStuff.visible = (sh.sky || st.sky) === "bedroom"; });
  CITY_VIEW.popup = { c: [60, 0, PC], r: 520, h: 330, yaw: 0.35 };
  cityStage("popuptown", "popup", { at: [150, 40], sky: "high", box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("popupnight", "popup", { at: [150, 40], sky: "bedroom", box: { x: [-9, 9], z: [-4, 10] }, giant: [0, -260, -640], giantScale: 55 });
  cityStage("popedge", "popup", { at: [150, PZ0 + 6], sky: "bedroom", box: { x: [-9, 9], z: [-3, 3] }, giant: [0, -260, -300], giantScale: 55 });
  seed = seed0;
}

// ---------- 47. we live at the top of a beanstalk: houses on leaves, a school in a flower, a tiny village at the bottom
{
  const seed0 = seed; seed = 4701;
  const g = placeGroup("bean", 38), GY = -1600;
  const stalkM = std(0x4a9a32, { roughness: 0.7 }), leafM = std(0x5ab83e, { roughness: 0.75, side: THREE.DoubleSide }), veinM = std(0x3a8a2a);
  const top = sub(g, 0, 0, 0);   // everything that sways
  mesh(new THREE.CylinderGeometry(14, 18, -GY + 60, 24), stalkM, 0, (GY + 60) / 2, 0, g); mesh(new THREE.CylinderGeometry(6, 14, 60, 16), stalkM, 0, 80, 0, top);
  for (let k = 0; k < 40; k++) { const a = k * 0.7, y = GY + 40 + k * 40; const v = mesh(new THREE.TorusGeometry(19, 1.6, 6, 20, 1.4), veinM, 0, y, 0, g); v.rotation.set(Math.PI / 2, 0, a); }
  // a leaf platform: a flattened oval with a rim and a stem to the stalk
  const leafShape = new THREE.Shape(); leafShape.moveTo(0, -1); leafShape.bezierCurveTo(0.9, -0.6, 0.9, 0.6, 0, 1.2); leafShape.bezierCurveTo(-0.9, 0.6, -0.9, -0.6, 0, -1);
  const leafGeo = new THREE.ExtrudeGeometry(leafShape, { depth: 0.6, bevelEnabled: false }); leafGeo.rotateX(Math.PI / 2); leafGeo.translate(0, 0.04, 0);
  const leaves = [];
  const leaf = (par, a, y, s, houses) => { const q = sub(par, Math.cos(a) * (s * 1.0 + 12), y, Math.sin(a) * (s * 1.0 + 12), -a + Math.PI / 2);
    const l = mesh(leafGeo, leafM, 0, 0, 0, q); l.scale.set(s, 1, s * 1.3); mesh(box(1, 0.3, s * 2.4), veinM, 0, 0.1, 0.1 * s, q, false);
    for (let k = 0; k < houses; k++) houseAt(q, ((k % 2) - 0.5) * s * 0.66, -s * 0.62 + Math.floor(k / 2) * s * 0.24, (k % 2 ? -0.25 : 0.25), 0.55, Math.floor(rnd() * 40), 0.04);
    leaves.push(q); return q; };
  const L1 = leaf(top, Math.PI / 2, 0, 46, 6);  // the main leaf (+z side), where the stage stands
  [[0.3, 22, 40, 4], [2.4, 10, 44, 5], [3.6, -14, 38, 4], [5.0, 30, 34, 3], [4.3, -40, 30, 2], [1.2, -55, 34, 3], [0.9, 48, 28, 2]].forEach(([a, y, s, h]) => leaf(top, a, y, s, h));
  leaf(g, Math.PI / 2, -700, 16, 0);   // a small leaf halfway down, for the climb
  // laundry on a line over the main leaf (socks)
  { const ln = sub(L1, 0, 0, 0); for (const x of [-20, 20]) mesh(new THREE.CylinderGeometry(0.25, 0.25, 12, 6), std(0x8a6a4a), x, 6, -30, ln); mesh(box(40, 0.15, 0.15), std(0xf4f4f4), 0, 11.6, -30, ln);
    for (let k = 0; k < 7; k++) { const s = handProp(k % 2 ? "sock" : "sock"); s.position.set(-16 + k * 5, 10.4, -30); s.scale.setScalar(1.6); ln.add(s); } }
  // the school in a flower (petals drop with sh.chop)
  const FL = sub(top, -70, 40, -60), petals = []; { const st3 = mesh(new THREE.CylinderGeometry(3, 4, 120, 10), stalkM, 0, -60, 0, FL); st3.rotation.z = 0.3;
    mesh(new THREE.CylinderGeometry(26, 20, 6, 32), std(0xf2c41a, { roughness: 0.8 }), 0, 0, 0, FL);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2, p = sub(FL, Math.cos(a) * 26, 0, Math.sin(a) * 26, -a); const m2 = mesh(new THREE.SphereGeometry(16, 16, 10), std(0xf478a8, { roughness: 0.8 }), 12, 6, 0, p); m2.scale.set(1.6, 0.25, 0.8); p.rotation.z = 0.35; petals.push(p); }
    const sch = sub(FL, 0, 3, -4, 0, 0.75); mesh(box(24, 12, 14), std(0xd85a4a), 0, 6, 0, sch); mesh(box(26, 1.2, 16), std(0x3a3a48), 0, 12.6, 0, sch); mesh(new THREE.PlaneGeometry(16, 3), std(0xffffff, { map: label("SCHOOL", 512, 110, "#fbf6e8", "#b8261e", "900 80px Arial Black") }), 0, 9, 7.05, sch, false);
    for (const x of [-8, 8]) mesh(box(4, 4, 0.3), glassLit, x, 5, 7.1, sch, false); mesh(box(4, 6, 0.3), std(0x5a3a20), 0, 3, 7.1, sch, false); }
  // clouds around and below, birds below the town
  for (let k = 0; k < 60; k++) { const a = rnd() * Math.PI * 2, r = 60 + rnd() * 500; puff(g, Math.cos(a) * r, -60 - rnd() * 140, Math.sin(a) * r, 14 + rnd() * 18); }
  for (let k = 0; k < 40; k++) { const a = rnd() * Math.PI * 2, r = 200 + rnd() * 900; puff(g, Math.cos(a) * r, -700 - rnd() * 300, Math.sin(a) * r, 20 + rnd() * 30); }
  const birds = []; for (let k = 0; k < 14; k++) { const b = sub(g, 0, 0, 0); for (const sx of [-1, 1]) { const w = mesh(box(3, 0.3, 1), std(0x2a2a30), sx * 1.4, 0, 0, b, false); w.rotation.z = sx * 0.4; } b.userData = { a: rnd() * 6, r: 60 + rnd() * 120, y: -120 - rnd() * 80 }; birds.push(b); }
  // the ground far below: fields, the stalk's base with chop marks, a tiny village (socks on the roofs), a tiny axe man stands here
  const grassT = canvasTex(256, 256, (x) => { x.fillStyle = "#6ab04a"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 500; i++) { x.fillStyle = pick(["#5ea440", "#78bc54", "#86c45a"]); x.fillRect(rnd() * 256, rnd() * 256, 2, 3); } }, [80, 80]);
  flat(g, 6000, 6000, std(0xffffff, { map: grassT, roughness: 1 }), 0, GY, 0);
  for (let k = 0; k < 5; k++) { const c = mesh(box(6, 3, 2), std(0xd8c8a0), Math.cos(k * 0.5 + 1.2) * 17.5, GY + 4 + k * 0.6, Math.sin(k * 0.5 + 1.2) * 17.5, g, false); c.rotation.y = -(k * 0.5 + 1.2); }
  for (let k = 0; k < 6; k++) { const a = k * 1.05, r1 = mesh(new THREE.CylinderGeometry(3, 6, 30, 8), stalkM, Math.cos(a) * 20, GY + 2, Math.sin(a) * 20, g); r1.rotation.set(Math.sin(a) * 1.3, 0, -Math.cos(a) * 1.3); }
  const vil = sub(g, 0, GY, 0);
  for (let k = 0; k < 130; k++) { const a = rnd() * Math.PI * 2, r = 26 + rnd() * 110; const x = Math.cos(a) * r, z = Math.sin(a) * r + 10; if (Math.abs(x) < 10 && z > 24 && z < 46) continue; const q = houseAt(vil, x, z, Math.atan2(-x, -z + 10), 0.16, Math.floor(rnd() * 40));
    if (k % 3 === 0) { const s = handProp("sock"); s.position.set(0, 2.9, -1); s.rotation.z = Math.PI / 2; s.scale.setScalar(1.4 / 0.16); q.add(s); } }
  for (let k = 0; k < 30; k++) { const a = rnd() * Math.PI * 2, r = 30 + rnd() * 90; tree(Math.cos(a) * r, Math.sin(a) * r + 10, 0.18, vil); }
  const chips = []; for (let k = 0; k < 30; k++) { const c = mesh(new THREE.SphereGeometry(1.6, 6, 4), leafM, 0, 0, 0, g, false); c.scale.set(2, 0.2, 1.4); c.userData.ph = rnd(); c.visible = false; chips.push(c); }
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "bean") return;
    const chop = !!sh.chop; top.rotation.z = (sh.sway ? 0.03 * Math.sin(t * 1.3) : 0) + (chop ? 0.012 * Math.sin(t * 30) * ((lt % 0.8) < 0.3 ? 1 : 0) : 0); top.rotation.x = sh.sway ? 0.02 * Math.sin(t * 1.1 + 1) : 0;
    leaves.forEach((l, i) => { l.rotation.z = sh.tilt ? (i % 2 ? 0.08 : -0.08) : 0; }); petals.forEach((p, i) => { p.visible = !(sh.petals && i % 3 === 0); });
    const ox = st.O.x - g.position.x, oz = st.O.z - g.position.z; chips.forEach((c) => { c.visible = chop || !!sh.petals; if (!c.visible) return; const a = (t * 0.2 + c.userData.ph) % 1; c.position.set(ox + Math.sin(c.userData.ph * 40) * 20, st.ground + 30 - a * 40, oz - 10 + Math.cos(c.userData.ph * 30) * 10); c.rotation.set(t * 2, t, 0); c.material = sh.petals ? petals[0].children[0].material : leafM; });
    birds.forEach((b) => { const a = b.userData.a + t * 0.25; b.position.set(Math.cos(a) * b.userData.r, b.userData.y, Math.sin(a) * b.userData.r); b.rotation.y = -a; b.children.forEach((w, i) => { w.rotation.z = (i ? 1 : -1) * 0.5 * Math.sin(t * 8 + b.userData.a); }); }); });
  CITY_VIEW.bean = { c: [0, 10, 0], r: 230, h: 70, yaw: 0.5 };
  cityStage("beanleaf", "bean", { at: [0, 58], ground: 0.04, sky: "high", box: { x: [-9, 9], z: [-4, 8] } });
  cityStage("beanschool", "bean", { at: [-70, -44], ground: 43, sky: "high", box: { x: [-8, 8], z: [-3, 5] } });
  cityStage("beanclimb", "bean", { at: [0, 22], ground: -700, sky: "high", box: { x: [-3, 3], z: [-2, 2] } });
  cityStage("beanbottom", "bean", { at: [0, 34], ground: GY, box: { x: [-9, 9], z: [-4, 8] } });
  seed = seed0;
}
// ---------- 48. the world rolls every night: a town inside a hamster ball, in a giant bedroom (cage, wheel, hamster, cat)
{
  const seed0 = seed; seed = 4801;
  const g = placeGroup("ball", 39), BR = 130, BY = 130, DY = 50, DR = Math.sqrt(BR * BR - (BY - DY) ** 2);
  // inside: a disc of town glued to the bottom of the ball
  const tileT = canvasTex(256, 256, (x) => { x.fillStyle = "#8a8a84"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 300; i++) { x.fillStyle = pick(["#9a9a92", "#7a7a74", "#a4a49c"]); x.fillRect(rnd() * 256, rnd() * 256, 6, 6); } }, [20, 20]);
  const disc = mesh(new THREE.CircleGeometry(DR, 64), std(0xffffff, { map: tileT, roughness: 0.9 }), 0, DY, 0, g, false); disc.rotation.x = -Math.PI / 2; disc.receiveShadow = true;
  mesh(new THREE.CylinderGeometry(DR, DR * 0.7, 20, 64), std(0x5a5a58), 0, DY - 10.05, 0, g);
  mesh(new THREE.TorusGeometry(DR, 1.4, 8, 64), std(0xf2c41a), 0, DY + 0.5, 0, g).rotation.x = Math.PI / 2;
  const town = sub(g, 0, DY, 0);
  for (let k = 0; k < 70; k++) { const a = rnd() * Math.PI * 2, r = 14 + rnd() * (DR - 26); const x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(x) < 14 && z > -10) continue; if (Math.abs(x + 0) < 12 && z < -50) continue;
    houseAt(town, x, z, Math.round(Math.atan2(-x, -z) / (Math.PI / 2)) * Math.PI / 2, 0.55, Math.floor(rnd() * 40)); }
  for (let k = 0; k < 10; k++) lamp(k % 2 ? 9 : -9, 30 - k * 9, 0, town, 0);
  // the glass: clear, a little blue, with white highlights
  const glass = mesh(new THREE.SphereGeometry(BR, 64, 40), std(0xdff2ff, { transparent: true, opacity: 0.13, roughness: 0.03, metalness: 0.3, side: THREE.DoubleSide, depthWrite: false }), 0, BY, 0, g, false);
  for (let k = 0; k < 3; k++) { const h = mesh(new THREE.TorusGeometry(BR - 0.5, 1.2, 6, 40, 0.9), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }), 0, BY, 0, g, false); h.rotation.set(0.6 + k * 0.5, k * 1.9, 0.4); }
  // the steering rope (a scene prop): from the top of the ball down to the plaza
  { const p = (PROP_AT.steerrope = [2.2, -1, 0], SCENE_PROPS.push("steerrope"), newProp("steerrope")); const L3 = BY + BR - DY - 4; mesh(new THREE.CylinderGeometry(0.35, 0.35, L3, 8), std(0xc8a060, { roughness: 1 }), 0, L3 / 2 + 3, 0, p);
    mesh(new THREE.TorusGeometry(1.2, 0.35, 8, 16), std(0xd02a2a), 0, 2.6, 0, p); mesh(new THREE.PlaneGeometry(4, 1.2), std(0xffffff, { map: label("STEER", 256, 80, "#d02a2a", "#ffffff", "900 54px Arial Black") }), 0, 7, 0.4, p, false); }
  // outside: the giant bedroom spins around the ball when it rolls
  const room = sub(g, 0, BY, 0), RY = -BY;
  const woodT = canvasTex(256, 256, (x) => { x.fillStyle = "#c08a5a"; x.fillRect(0, 0, 256, 256); x.strokeStyle = "#9a6a3a"; x.lineWidth = 3; for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(0, i * 64); x.lineTo(256, i * 64); x.stroke(); } for (let i = 0; i < 300; i++) { x.fillStyle = pick(["#b88050", "#c89262"]); x.fillRect(rnd() * 256, rnd() * 256, 20, 2); } }, [10, 10]);
  { const f = flat(room, 8000, 8000, std(0xffffff, { map: woodT, roughness: 0.7 }), 0, RY, 0); }
  const wallT = canvasTex(256, 256, (x) => { x.fillStyle = "#8ab8d8"; x.fillRect(0, 0, 256, 256); x.fillStyle = "#f2f2f2"; for (let i = 0; i < 10; i++) { x.beginPath(); x.arc(rnd() * 256, rnd() * 256, 10, 0, 7); x.fill(); } }, [10, 4]);
  const wm = std(0xffffff, { map: wallT, roughness: 1 }); mesh(box(8000, 3000, 20), wm, 0, RY + 1500, -2600, room); mesh(box(20, 3000, 8000), wm, -2600, RY + 1500, 0, room); mesh(box(20, 3000, 8000), wm, 2600, RY + 1500, 0, room);
  mesh(rbox(1600, 500, 900, 60), std(0x5a6ad8), 1500, RY + 250, -1900, room); mesh(rbox(1500, 120, 800, 40), std(0xf4f4f4), 1500, RY + 560, -1900, room);
  // the cage with the wheel (and its open door), far off; sh.home moves it around the ball
  const cage = sub(room, -700, RY, -900), bar = std(0xc8ccd2, { metalness: 0.8, roughness: 0.3 });
  mesh(box(820, 30, 620), std(0x3a8ad8), 0, 15, 0, cage); for (let k = 0; k <= 40; k++) { const x = -410 + k * 20.5; for (const z of [-310, 310]) mesh(new THREE.CylinderGeometry(1.5, 1.5, 500, 6), bar, x, 280, z, cage, false); }
  for (let k = 0; k <= 30; k++) { const z = -310 + k * 20.7; for (const x of [-410, 410]) if (!(x > 0 && Math.abs(z) < 160)) mesh(new THREE.CylinderGeometry(1.5, 1.5, 500, 6), bar, x, 280, z, cage, false); }
  mesh(box(840, 10, 640), bar, 0, 532, 0, cage); for (let k = 0; k < 600; k++) mesh(new THREE.SphereGeometry(4, 5, 4), std(0xe8d08a), (rnd() - 0.5) * 780, 32, (rnd() - 0.5) * 580, cage, false);
  const wheel = sub(cage, -160, 230, -80); { const w2 = sub(wheel, 0, 0, 0); mesh(new THREE.TorusGeometry(190, 6, 8, 64), bar, 0, 0, 40, w2); mesh(new THREE.TorusGeometry(190, 6, 8, 64), bar, 0, 0, -40, w2);
    for (let k = 0; k < 48; k++) { const a = k / 48 * Math.PI * 2; mesh(new THREE.CylinderGeometry(2, 2, 80, 6), bar, Math.cos(a) * 190, Math.sin(a) * 190, 0, w2).rotation.x = Math.PI / 2; } for (let k = 0; k < 6; k++) { const s3 = mesh(box(380, 5, 5), bar, 0, 0, -40, w2); s3.rotation.z = k * Math.PI / 6; }
    mesh(box(20, 230, 20), std(0x3a8ad8), 0, -115, -60, wheel); wheel.userData.w = w2; }
  // the hamster (huge: it pushes the ball), and the cat
  const ham = sub(room, 0, RY, 0), fur = std(0xe8a050, { roughness: 1 }), wfur = std(0xf8f0e4, { roughness: 1 });
  { const b = mesh(new THREE.SphereGeometry(110, 32, 24), fur, 0, 100, 0, ham); b.scale.set(1, 0.85, 1.25); mesh(new THREE.SphereGeometry(90, 24, 18), wfur, 0, 80, 50, ham).scale.set(0.9, 0.8, 1.1);
    const hd = sub(ham, 0, 140, 120); mesh(new THREE.SphereGeometry(70, 24, 18), fur, 0, 0, 0, hd); mesh(new THREE.SphereGeometry(48, 20, 14), wfur, 0, -14, 34, hd).scale.set(1.2, 0.8, 0.9);
    for (const sx of [-1, 1]) { mesh(new THREE.SphereGeometry(10, 14, 10), std(0x111111, { roughness: 0.2 }), sx * 32, 16, 56, hd); mesh(new THREE.SphereGeometry(3, 8, 6), std(0xffffff, { emissive: 0xffffff }), sx * 32 + 4, 20, 64, hd, false);
      const e = mesh(new THREE.SphereGeometry(22, 14, 10), std(0xf0a0a0), sx * 46, 56, -6, hd); e.scale.set(1, 1, 0.35); }
    mesh(new THREE.SphereGeometry(7, 10, 8), std(0xf27a9a), 0, 2, 78, hd); const tg = mesh(rbox(26, 6, 40, 3), std(0xf27a9a), 0, -26, 60, hd); tg.visible = false; ham.userData.tongue = tg;
    for (const [x, z] of [[-60, 90], [60, 90], [-70, -80], [70, -80]]) mesh(new THREE.SphereGeometry(24, 12, 8), std(0xf0b0a0), x, 14, z, ham).scale.set(1, 0.6, 1.3); }
  const cat = sub(room, 260, RY, -1700), cf = std(0x5a5a62, { roughness: 1 });
  { const b = mesh(new THREE.SphereGeometry(260, 24, 18), cf, 0, 260, 0, cat); b.scale.set(1, 0.9, 1.6); const hd = sub(cat, 0, 560, 380); mesh(new THREE.SphereGeometry(190, 24, 18), cf, 0, 0, 0, hd);
    for (const sx of [-1, 1]) { const e = mesh(new THREE.ConeGeometry(70, 150, 4), cf, sx * 110, 170, -20, hd); e.rotation.z = -sx * 0.3; mesh(new THREE.SphereGeometry(40, 16, 12), std(0xc8e84a, { emissive: 0x8ab820, emissiveIntensity: 1.2 }), sx * 70, 40, 160, hd);
      mesh(new THREE.SphereGeometry(12, 10, 8), std(0x111111), sx * 70, 40, 198, hd).scale.set(0.5, 1.6, 0.5); for (let k = 0; k < 3; k++) mesh(box(160, 2, 2), std(0xf4f4f4), sx * 150, -30 + k * 14, 150, hd, false).rotation.z = sx * (k - 1) * 0.15; }
    mesh(new THREE.SphereGeometry(16, 10, 8), std(0xf27a9a), 0, -20, 186, hd); const tl = mesh(new THREE.CylinderGeometry(30, 20, 600, 10), cf, 0, 300, -420, cat); tl.rotation.x = -0.8;
    for (const [x, z] of [[-140, 300], [140, 300]]) mesh(new THREE.SphereGeometry(80, 12, 8), std(0xf4f4f4), x, 40, z, cat).scale.set(1, 0.5, 1.4); }
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "ball") return;
    const roll = sh.roll ? +sh.roll : 0; room.rotation.x = -t * 0.6 * roll; room.rotation.z = roll > 1 ? 0.25 * Math.sin(t * 2.3) : 0;
    const where = sh.ham || "push"; ham.visible = where !== "off"; if (where === "push") { ham.position.set(0, RY, -BR - 210); ham.rotation.y = 0; }
    else if (where === "lick") { ham.position.set(0, RY, -BR - 195); ham.rotation.y = 0; } else if (where === "run") { ham.position.set(-40 + 60 * Math.sin(t * 3), RY + 10 * Math.abs(Math.sin(t * 9)), -BR - 650); ham.rotation.y = -1.3; }
    ham.userData.tongue.visible = where === "lick";
    cat.visible = !!sh.cat; const home = !!sh.home; cage.position.set(home ? -60 : 0, RY, home ? -40 : -820); wheel.userData.w.rotation.z = t * (sh.wheel ? 2 : 0.2); });
  CITY_VIEW.ball = { c: [0, BY, 0], r: 520, h: 160, yaw: 0.5 };
  cityStage("balltown", "ball", { at: [0, 30], ground: DY, sky: "room2", box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("balledge", "ball", { at: [0, -DR + 14], ground: DY, sky: "room2", box: { x: [-8, 8], z: [-2, 3] } });
  seed = seed0;
}

// ---------- 49. the sky is painted: a town inside an old painting, a golden frame, an attic and its painter
{
  const seed0 = seed; seed = 4901;
  const g = placeGroup("paint", 40), FZ = 200;
  const strokes = (x, w, h, cols, n, lw = [6, 16]) => { x.lineCap = "round"; for (let i = 0; i < n; i++) { x.strokeStyle = pick(cols); x.lineWidth = lw[0] + rnd() * (lw[1] - lw[0]); x.beginPath(); const px = rnd() * w, py = rnd() * h, a = (rnd() - 0.5) * 0.8; x.moveTo(px, py); x.quadraticCurveTo(px + 14, py + a * 10, px + 26 + rnd() * 20, py + a * 24); x.stroke(); } };
  const paintMat = (base, cols, rep = [1, 1], o = {}) => std(0xffffff, { map: canvasTex(256, 256, (x) => { x.fillStyle = base; x.fillRect(0, 0, 256, 256); strokes(x, 256, 256, cols, 260); }, rep), roughness: 1, ...o });
  flat(g, 1400, FZ + 600, paintMat("#6aa84a", ["#5a9a3e", "#7ab854", "#8ac45e", "#4e8a36", "#a8c860"], [10, 8]), 0, 0, (FZ - 600) / 2);
  flat(g, 22, FZ + 400, paintMat("#d8b070", ["#c8a060", "#e8c080", "#b89050"], [1, 8]), 0, 0.05, FZ / 2 - 200);
  // painted houses (box + pyramid roof, dabbed windows)
  const WALLS = [["#e8c8a0", ["#d8b890", "#f2d8b0", "#c8a880"]], ["#c87a5a", ["#b86a4a", "#d88a6a"]], ["#a8c0d8", ["#98b0c8", "#b8d0e8"]], ["#f2e0a0", ["#e2d090", "#fff0b0"]]];
  const wallMats = WALLS.map(([b, c]) => paintMat(b, c)), roofMats = [paintMat("#a83a2a", ["#982a1a", "#b84a3a", "#c85a3a"]), paintMat("#4a5a8a", ["#3a4a7a", "#5a6a9a"])], dab = std(0x2a3a5a, { roughness: 1 });
  const phouse = (x, z, ry, s = 1) => { const q = sub(g, x, 0, z, ry, s); const w = 12 + rnd() * 6, h = 9 + rnd() * 8, d = 10 + rnd() * 4;
    mesh(box(w, h, d), pick(wallMats), 0, h / 2, 0, q); const r = mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.74, 7, 4), pick(roofMats), 0, h + 3.5, 0, q); r.rotation.y = Math.PI / 4; r.scale.z = d / w;
    for (const xx of [-w / 4, w / 4]) mesh(new THREE.SphereGeometry(1.3, 8, 6), dab, xx, h * 0.6, d / 2, q, false).scale.set(1, 1.2, 0.3); mesh(box(2.6, 4.4, 0.3), std(0x5a3a20), 0, 2.2, d / 2 + 0.1, q, false); };
  for (let k = 0; k < 16; k++) { const side = k % 2 ? 1 : -1, z = 120 - Math.floor(k / 2) * 28; phouse(side * 24, z, -side * Math.PI / 2); }
  for (let k = 0; k < 60; k++) { const x = (rnd() - 0.5) * 520, z = -360 + rnd() * 460; if (Math.abs(x) < 40 || Math.hypot(x - 100, z + 200) < 70 || Math.hypot(x - 60, z + 410) < 65) continue; phouse(x, z, Math.round(rnd() * 4) * Math.PI / 2, 0.9 + rnd() * 0.3); }
  const treeM = paintMat("#3a8a3a", ["#2a7a2a", "#4a9a4a", "#5aaa4a", "#2e6a2e"]), trunkM = paintMat("#6a4a2a", ["#5a3a1a", "#7a5a3a"]);
  const ptree = (x, z, s = 1) => { const q = sub(g, x, 0, z, 0, s); mesh(new THREE.CylinderGeometry(0.8, 1.2, 8, 8), trunkM, 0, 4, 0, q); for (let k = 0; k < 3; k++) mesh(new THREE.SphereGeometry(4.5, 12, 10), treeM, (k - 1) * 2.6, 10 + (k % 2) * 2.5, 0, q); };
  for (let x = -300; x <= 300; x += 16) { if (Math.abs(x) < 30) continue; ptree(x, FZ - 40 + (rnd() - 0.5) * 8, 1 + rnd() * 0.3); }
  for (let k = 0; k < 40; k++) { const x = (rnd() - 0.5) * 560, z = -380 + rnd() * 480; if (Math.abs(x) > 40) ptree(x, z, 0.9 + rnd() * 0.5); }
  // the lake, the mountains, the hill by the sky
  const lake = mesh(new THREE.CircleGeometry(60, 32), paintMat("#3a7ac8", ["#2a6ab8", "#4a8ad8", "#8ac0f0"]), 100, 0.08, -200, g, false); lake.rotation.x = -Math.PI / 2; lake.scale.y = 0.6;
  const mtns = sub(g, 0, 0, 0); const mtM = paintMat("#7a7aa0", ["#6a6a90", "#8a8ab0", "#9a9ac0"]), snowM = paintMat("#f4f4f8", ["#e4e4ee", "#ffffff"]);
  for (let k = 0; k < 7; k++) { const x = -330 + k * 110 + (rnd() - 0.5) * 30, h = 120 + rnd() * 80; mesh(new THREE.ConeGeometry(80, h, 7), mtM, x, h / 2, -480, mtns); mesh(new THREE.ConeGeometry(80 * 0.28, h * 0.28, 7), snowM, x, h * 0.86, -480, mtns); }
  const HILL = [60, -410]; mesh(new THREE.SphereGeometry(55, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), paintMat("#5a9a3e", ["#4a8a2e", "#6aaa4a"]), HILL[0], 0, HILL[1], g).scale.y = 0.75;
  // the painted sky: a curved canvas behind the town; versions for erased, "HI! WE'RE HERE!" and a sunset
  const skyTex = (mode) => canvasTex(2048, 512, (x, w, h) => {
    if (mode === "sunset") { const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, "#5a3a8a"); gr.addColorStop(0.5, "#f27a5a"); gr.addColorStop(1, "#ffd27a"); x.fillStyle = gr; x.fillRect(0, 0, w, h); strokes(x, w, h, ["#f29a6a", "#e86a5a", "#ffc87a", "#b85a8a"], 1400, [8, 22]); }
    else { x.fillStyle = "#5a9ae0"; x.fillRect(0, 0, w, h); strokes(x, w, h, ["#4a8ad0", "#6aaaf0", "#7ab4f0", "#3a7ac8", "#8ac0f4"], 1600, [8, 22]); }
    x.fillStyle = mode === "sunset" ? "#ff8a3a" : "#ffd84a"; x.beginPath(); x.arc(w * 0.62, h * 0.3, 60, 0, 7); x.fill();
    if (mode !== "sunset") for (let k = 0; k < 9; k++) { const cx = rnd() * w, cy = 40 + rnd() * h * 0.45; x.fillStyle = "rgba(255,255,255,0.85)"; for (let i = 0; i < 6; i++) { x.beginPath(); x.ellipse(cx + (i - 3) * 22, cy + (i % 2) * 8, 40, 18, 0, 0, 7); x.fill(); } }
    if (mode === "erased") { x.fillStyle = "#f6f4ee"; x.fillRect(0, 0, w * 0.52, h); x.fillStyle = "rgba(255,255,255,0.8)"; for (let i = 0; i < 40; i++) x.fillRect(w * 0.52 + rnd() * 60, rnd() * h, 30, 10); }
    if (mode === "hi") { x.font = "900 150px Comic Sans MS, Arial Black"; x.textAlign = "center"; x.lineWidth = 14; x.strokeStyle = "#ffffff"; x.fillStyle = "#e8302a"; x.strokeText("HI! WE'RE HERE!", w * 0.5, h * 0.36); x.fillText("HI! WE'RE HERE!", w * 0.5, h * 0.36); } });
  const SKY = { normal: skyTex("normal"), erased: skyTex("erased"), hi: skyTex("hi"), sunset: skyTex("sunset") };
  const skyM = std(0xffffff, { map: SKY.normal, roughness: 1, emissive: 0xffffff, emissiveMap: SKY.normal, emissiveIntensity: 0.55, side: THREE.BackSide });
  const canvasSky = mesh(new THREE.CylinderGeometry(480, 480, 560, 48, 1, true, Math.PI * 0.6, Math.PI * 0.8), skyM, 0, 250, -20, g, false);
  // the golden frame at the front edge, the attic beyond it
  // the edge of the world: a canvas wall painted with trees, and in it the golden frame (an opening onto the attic)
  const goldM = std(0xd8a838, { metalness: 0.85, roughness: 0.3 }), FW = 34, FH = 26, T = 5;
  const edgeM = paintMat("#2e5a2e", ["#3a7a3a", "#244a24", "#4a8a3e", "#5a4a2a"], [8, 3]);
  mesh(box(700 - FW / 2, 300, 4), edgeM, -(700 + FW / 2) / 2, 150, FZ + 10, g); mesh(box(700 - FW / 2, 300, 4), edgeM, (700 + FW / 2) / 2, 150, FZ + 10, g); mesh(box(FW, 300 - FH, 4), edgeM, 0, FH + (300 - FH) / 2, FZ + 10, g);
  const fr = sub(g, 0, 0, FZ + 8);
  for (const [w, h, x, y] of [[FW + 2 * T, T, 0, FH + T / 2], [FW + 2 * T, T, 0, -T / 2 + 0.8], [T, FH + 2 * T, -FW / 2 - T / 2, FH / 2], [T, FH + 2 * T, FW / 2 + T / 2, FH / 2]]) { mesh(box(w, h, 3), goldM, x, y, 0, fr); mesh(box(w - 1, h * 0.4, 1), std(0xb8882a, { metalness: 0.8, roughness: 0.4 }), x, y, -1.8, fr); }
  for (let k = 0; k < 36; k++) { const a = k / 36, P2 = 2 * (FW + FH), d = a * P2; const [x, y] = d < FW ? [-FW / 2 + d, FH + T / 2] : d < FW + FH ? [FW / 2 + T / 2, FH - (d - FW)] : d < 2 * FW + FH ? [FW / 2 - (d - FW - FH), 0.8] : [-FW / 2 - T / 2, d - 2 * FW - FH]; mesh(new THREE.SphereGeometry(0.9, 8, 6), goldM, x, y, -2, fr); }
  { const A = sub(g, 0, -80, FZ + 300), plank = std(0x7a5a3a, { roughness: 0.9 });
    flat(A, 3000, 3000, plank, 0, 0, 600); for (let k = 0; k < 6; k++) mesh(box(3000, 30, 30), std(0x5a3a22), 0, 520, -100 + k * 220, A); mesh(box(3000, 900, 20), std(0x6a4a2e), 0, 300, 1200, A);
    for (let k = 0; k < 10; k++) { const s2 = 60 + rnd() * 60; mesh(box(s2, s2, s2), std(pick([0xb8905a, 0xa88050, 0xc8a06a])), (rnd() - 0.5) * 1800, s2 / 2, 300 + rnd() * 500, A); }
    mesh(new THREE.CylinderGeometry(20, 20, 260, 12), std(0x8a6a4a), -600, 130, 260, A); for (let k = 0; k < 200; k++) mesh(new THREE.SphereGeometry(1.2, 4, 3), std(0xfff4d0, { emissive: 0xfff0c0, emissiveIntensity: 1 }), (rnd() - 0.5) * 800, 80 + rnd() * 400, rnd() * 600, A, false); }
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "paint") return;
    const e = +(sh.erase || 0), mode = sh.hi ? "hi" : sh.sunset ? "sunset" : e >= 1 ? "erased" : "normal";
    if (skyM.map !== SKY[mode]) { skyM.map = skyM.emissiveMap = SKY[mode]; skyM.needsUpdate = true; } mtns.visible = e < 2; lake.visible = e < 3; });
  CITY_VIEW.paint = { c: [0, 30, -80], r: 260, h: 90, yaw: 0.35 };
  cityStage("painttown", "paint", { at: [0, 40], sky: "high", box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("painthill", "paint", { at: [HILL[0], HILL[1] + 4], ground: 41.1, sky: "high", box: { x: [-6, 6], z: [-2, 4] } });
  cityStage("paintedge", "paint", { at: [0, FZ - 22], yaw: Math.PI, sky: "attic", box: { x: [-9, 9], z: [-3, 3] }, giant: [0, -260, -330], giantScale: 50 });
  seed = seed0;
}
// ---------- 50. buckets fall from the sky: a sandcastle town on a beach, the tide, a giant girl (and a box on her windowsill)
{
  const seed0 = seed; seed = 5001;
  const g = placeGroup("sand", 41), { clearOf } = CITY_FILL;
  const sandT = canvasTex(256, 256, (x) => { x.fillStyle = "#e8cc94"; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 700; i++) { x.fillStyle = pick(["#dcbe86", "#f2d8a4", "#d0b07a", "#f6e0b0"]); x.fillRect(rnd() * 256, rnd() * 256, 2 + rnd() * 3, 2); } }, [40, 40]);
  flat(g, 4000, 4000, std(0xffffff, { map: sandT, roughness: 1 }), 0, 0, 0);
  const sandM = std(0xffffff, { map: (() => { const t2 = sandT.clone(); t2.repeat.set(2, 2); t2.needsUpdate = true; return t2; })(), roughness: 1 }), wetM = std(0xc8a46a, { roughness: 0.9 }), holeM = std(0x5a4428, { roughness: 1 });
  // the sea to the east (+x): its edge moves in with sh.tide
  const sea = sub(g, 0, 0, 0); mesh(new THREE.PlaneGeometry(3000, 4000), std(0x2a8ad0, { roughness: 0.15, metalness: 0.2, emissive: 0x0a3a6a, emissiveIntensity: 0.3 }), 1500, 0.4, 0, sea, false).rotation.x = -Math.PI / 2;
  const foam = []; for (let k = 0; k < 4; k++) { const f = mesh(new THREE.PlaneGeometry(8, 4000), std(0xffffff, { transparent: true, opacity: 0.8 }), 6 + k * 30, 0.5, 0, sea, false); f.rotation.x = -Math.PI / 2; foam.push(f); }
  // a bucket tower: a frustum with ridges and a crenellated top
  const btower = (par, x, z, r, h, y = 0) => { const q = sub(par, x, y, z); mesh(new THREE.CylinderGeometry(r * 0.82, r, h, 24), sandM, 0, h / 2, 0, q); for (let k = 1; k < 4; k++) mesh(new THREE.CylinderGeometry(r * (1 - 0.18 * k / 4) + 0.4, r * (1 - 0.18 * k / 4) + 0.4, 1, 24), wetM, 0, h * k / 4, 0, q);
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; mesh(box(3, 3, 2.4), sandM, Math.cos(a) * r * 0.78, h + 1.5, Math.sin(a) * r * 0.78, q).rotation.y = -a; } mesh(box(2.4, 4, 0.4), holeM, 0, h * 0.6, r * 0.9, q, false); return q; };
  const wall = (par, x0, z0, x1, z1, h = 14) => { const L4 = Math.hypot(x1 - x0, z1 - z0), q = sub(par, (x0 + x1) / 2, 0, (z0 + z1) / 2, -Math.atan2(z1 - z0, x1 - x0)); mesh(box(L4, h, 6), sandM, 0, h / 2, 0, q);
    for (let k = 0; k < L4 / 5; k++) mesh(box(2.6, 2.6, 6), sandM, -L4 / 2 + 2.5 + k * 5, h + 1.3, 0, q); return q; };
  const W = 120, east = sub(g, 0, 0, 0), eastL = sub(g, 0, 0, 0), eastG = sub(g, 0, 0, 0);
  wall(g, -W, -W, W, -W); wall(g, -W, -W, -W, W); wall(g, -W, W, -14, W); wall(g, 14, W, W, W); wall(east, W, -W, W, W);
  for (const [x, z] of [[-W, -W], [-W, W], [W, -W], [W, W]]) btower(x > 0 ? east : g, x, z, 14, 30);
  btower(g, -14, W, 9, 22); btower(g, 14, W, 9, 22);
  const moat = mesh(new THREE.RingGeometry(W + 10, W + 22, 4, 1), std(0x3a9ad8, { roughness: 0.2, emissive: 0x0a3a6a, emissiveIntensity: 0.3 }), 0, 0.3, 0, g, false); moat.rotation.set(-Math.PI / 2, 0, Math.PI / 4); moat.scale.set(1.414, 1.414, 1);
  // sand houses, a library and the aunt's garage (with her car) by the east wall, the post office with a shovel in it
  const sh2 = (par, x, z, w, h, d, ry = 0, sign) => { const q = sub(par, x, 0, z, ry); mesh(box(w, h, d), sandM, 0, h / 2, 0, q); mesh(box(w + 1, 1.2, d + 1), wetM, 0, h + 0.6, 0, q);
    for (const xx of [-w / 4, w / 4]) { mesh(box(2.2, 3, 0.3), holeM, xx, h * 0.6, d / 2 + 0.05, q, false); } mesh(rbox(3, 5, 0.4, 0.6), holeM, 0, 2.5, d / 2 + 0.05, q, false);
    if (sign) mesh(new THREE.PlaneGeometry(w * 0.8, 2.4), std(0xffffff, { map: label(sign, 512, 90, "#fff4d8", "#5a3a1a", "900 62px Arial Black") }), 0, h - 2, d / 2 + 0.1, q, false); return q; };
  for (let k = 0; k < 16; k++) { const side = k % 2 ? 1 : -1, z = 90 - Math.floor(k / 2) * 24; if (side > 0 && z < 40 && z > -70) continue; sh2(g, side * 22, z, side < 0 && z === 18 ? 16 : 12, 10 + rnd() * 6, 10, -side * Math.PI / 2, side < 0 && z === 18 ? "SCHOOL" : undefined); }
  const keep = clearOf([[-34, 34, -120, 110], [-30, 30, -110, -50], [55, 110, -70, 50], [-90, -40, -70, -30]]);
  for (let x = -100; x <= 100; x += 20) for (let z = -100; z <= 100; z += 20) { if (keep(x, z, 8)) sh2(g, x + (rnd() - 0.5) * 4, z, 10, 8 + rnd() * 8, 10, Math.round(rnd() * 4) * Math.PI / 2); }
  sh2(eastL, 86, -40, 26, 16, 18, -Math.PI / 2, "LIBRARY");
  { const ga = sh2(eastG, 92, 24, 18, 10, 16, -Math.PI / 2, "GARAGE"); const car = sub(ga, 0, 0, 6); mesh(rbox(5, 2, 8, 0.5), std(0xd02a2a), 0, 1.6, 0, car); mesh(rbox(4.4, 1.6, 4, 0.4), std(0xbfe6ff, { transparent: true, opacity: 0.6 }), 0, 3.2, -0.5, car, false);
    for (const [x, z] of [[-2.4, 2.6], [2.4, 2.6], [-2.4, -2.6], [2.4, -2.6]]) mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.6, 12), std(0x1a1a1a), x, 0.9, z, car).rotation.z = Math.PI / 2; }
  { const po = sh2(g, -64, -50, 22, 14, 16, Math.PI / 2, "POST OFFICE"); const sv = sub(po, 2, 14, -2); sv.rotation.set(0.35, 0, -0.25); const ym = std(0xf2c41a, { roughness: 0.4 });
    mesh(rbox(16, 1.6, 20, 0.6), ym, 0, 4, 0, sv); mesh(new THREE.CylinderGeometry(1.6, 1.6, 50, 10), ym, 0, 30, -4, sv); mesh(box(10, 3, 3), ym, 0, 56, -4, sv); }
  // the tallest tower: three buckets on top of each other
  const TT = [0, -80]; btower(g, TT[0], TT[1], 24, 34); btower(g, TT[0], TT[1], 17, 26, 34); btower(g, TT[0], TT[1], 11, 22, 60);
  // falling buckets and shovels
  const buck = sub(g, 0, 0, 0), buckM = std(0xe8302a, { roughness: 0.4 }); { const r = buckM; mesh(new THREE.CylinderGeometry(22, 17, 34, 24), r, 0, 17, 0, buck); mesh(new THREE.TorusGeometry(22, 1.2, 6, 24, Math.PI), std(0x2a2a2a), 0, 0, 0, buck).rotation.y = Math.PI / 2; } buck.visible = false;
  // shells and starfish on the beach, umbrellas far off
  for (let k = 0; k < 60; k++) { const a = rnd() * Math.PI * 2, r = 150 + rnd() * 300; const m3 = mesh(new THREE.SphereGeometry(2 + rnd() * 2, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), std(pick([0xf4c8c0, 0xf2e8d8, 0xe8a090])), Math.cos(a) * r, 0, Math.sin(a) * r, g); m3.scale.y = 0.5; }
  for (let k = 0; k < 6; k++) { const q = sub(g, -300 + k * 60, 0, -420 - (k % 2) * 60); mesh(new THREE.CylinderGeometry(1.4, 1.4, 90, 8), std(0xf4f4f4), 0, 45, 0, q); mesh(new THREE.ConeGeometry(60, 20, 12), std(BRIGHT[k % 6]), 0, 92, 0, q); }
  // the windowsill in her room: a cardboard box of town, a window with the ocean
  const SL = sub(g, 0, 0, 3000); { flat(SL, 600, 400, std(0xf4f4f0, { roughness: 0.6 }), 0, 0.02, 0); const cb = std(0xc89a5a, { roughness: 1 });
    mesh(box(160, 30, 4), cb, 0, 15, -60, SL); mesh(box(160, 30, 4), cb, 0, 15, 60, SL); mesh(box(4, 30, 124), cb, -80, 15, 0, SL); mesh(box(4, 30, 124), cb, 80, 15, 0, SL); flat(SL, 156, 116, sandM, 0, 0.1, 0);
    for (const [x, z, w, h] of [[-50, -30, 12, 12], [-20, -38, 14, 16], [30, -34, 12, 10], [55, -20, 10, 12], [-58, 10, 10, 9]]) sh2(SL, x, z, w, h, 10);
    btower(SL, 0, -40, 11, 22); btower(SL, 0, -40, 7, 14, 22);
    const view = canvasTex(1024, 512, (x, w, h) => { const gr = x.createLinearGradient(0, 0, 0, h * 0.5); gr.addColorStop(0, "#3a88d8"); gr.addColorStop(1, "#bfe0f8"); x.fillStyle = gr; x.fillRect(0, 0, w, h * 0.5); x.fillStyle = "#2a7ac8"; x.fillRect(0, h * 0.5, w, h * 0.3); x.fillStyle = "#f2dca4"; x.fillRect(0, h * 0.8, w, h * 0.2);
      x.fillStyle = "#ffffff"; for (let i = 0; i < 20; i++) x.fillRect(rnd() * w, h * 0.5 + rnd() * h * 0.3, 30 + rnd() * 40, 3); for (let i = 0; i < 6; i++) { x.beginPath(); x.ellipse(rnd() * w, 40 + rnd() * 120, 60, 22, 0, 0, 7); x.fill(); } });
    mesh(new THREE.PlaneGeometry(500, 200), std(0xffffff, { map: view, emissive: 0xffffff, emissiveMap: view, emissiveIntensity: 0.7 }), 0, 100, -150, SL, false);
    const wf = std(0xf4f4f4); for (const [w, h, x, y] of [[520, 12, 0, 204], [520, 12, 0, -2], [12, 212, -255, 100], [12, 212, 255, 100], [7, 200, 0, 100], [500, 7, 0, 100]]) mesh(box(w, h, 10), wf, x, y, -148, SL);
    mesh(box(2000, 1200, 10), std(0xf2d8e0), 0, 300, -160, SL); flat(SL, 2000, 2000, std(0xa8784a), 0, -1, 0); }
  CITY_TICK.push((t, sh, st, lt, u) => { if (st.place !== "sand") return;
    const td = C41.v(sh.tide, u); sea.position.x = lerp(320, 70, td) + 2 * Math.sin(t * 1.5); foam.forEach((f, k) => { f.position.x = 6 + k * 30 + 4 * Math.sin(t * 2 + k); });
    east.visible = td < 0.8; eastL.visible = td < 0.88; eastG.visible = td < 0.95;
    buck.visible = !!sh.bucket; if (sh.bucket) { buckM.color.set(sh.bucket === "blue" ? 0x2a7ae8 : 0xe8302a); buck.scale.setScalar(sh.bucket === "huge" ? 3 : 1); const at2 = Array.isArray(sh.bucketAt) ? sh.bucketAt : [8, -26]; const p = L(st, +at2[0], 0, +at2[1]).sub(g.position); buck.position.set(p.x, st.ground + 240 * (1 - ss(0, 0.7, u)), p.z); buck.rotation.x = Math.PI; buck.position.y += 34; } });
  CITY_VIEW.sand = { c: [20, 10, -20], r: 300, h: 140, yaw: 0.45 };
  cityStage("sandtown", "sand", { at: [0, 60], sky: "beach", box: { x: [-9, 9], z: [-4, 10] } });
  cityStage("sandwall", "sand", { at: [100, 0], yaw: -Math.PI / 2, sky: "beach", box: { x: [-8, 8], z: [-3, 4] } });
  cityStage("sandtop", "sand", { at: TT, ground: 82, sky: "beach", box: { x: [-3, 3], z: [-2, 3] }, giant: [0, -250, -300], giantScale: 55 });
  cityStage("sandbeach", "sand", { at: [0, 150], sky: "beach", box: { x: [-10, 10], z: [-4, 8] }, giant: [0, -250, -420], giantScale: 55 });
  cityStage("sandpost", "sand", { at: [-38, -50], yaw: Math.PI / 2, sky: "beach", box: { x: [-8, 8], z: [-3, 4] } });
  cityStage("sandeastview", "sand", { at: [40, 0], yaw: -Math.PI / 2, sky: "beach", box: { x: [-8, 8], z: [-3, 4] } });
  CITY_VIEW.sandsill = { c: [0, 10, 3000], r: 190, h: 80, yaw: 0.35 };
  cityStage("sandsill", "sand", { at: [0, 3010], ground: 0.1, sky: "beach", view: "sandsill", box: { x: [-10, 10], z: [-3, 6] } });
  seed = seed0;
}
// ---------- props for 41-50
{
  const P = (k, at) => { PROP_AT[k] = at; SCENE_PROPS.push(k); return newProp(k); };
  CITY_HAND.moonslice = (g) => { const w = mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.5, 16, 1, false, 0, Math.PI * 0.5), std(0xf4efd0, { emissive: 0xfff0b0, emissiveIntensity: 0.4 }), 0, 0, 0.4, g); w.rotation.x = Math.PI / 2;
    for (let k = 0; k < 3; k++) mesh(new THREE.SphereGeometry(0.1, 6, 4), std(0xcfc7a6), 0.2 + k * 0.15, 0.3, 0.66, g, false); };
  CITY_HAND.star = (g) => { const s = mesh(C41.starGeo, C41.starM, 0, 0.3, 0.6, g, false); s.scale.setScalar(1.1);
    for (const sx of [-1, 1]) { mesh(new THREE.SphereGeometry(0.11, 8, 6), std(0x1a1a1a), sx * 0.25, 0.42, 0.88, g, false); mesh(new THREE.SphereGeometry(0.09, 8, 6), std(0x5ab4ff, { emissive: 0x2a7ad8, emissiveIntensity: 1 }), sx * 0.3, 0.18, 0.9, g, false).scale.y = 1.5; }
    mesh(new THREE.TorusGeometry(0.12, 0.03, 6, 10, Math.PI), std(0x1a1a1a), 0, 0.1, 0.88, g, false); };
  CITY_HAND.starjar = (g) => { mesh(new THREE.CylinderGeometry(0.5, 0.5, 1.2, 12), std(0xdff4ff, { transparent: true, opacity: 0.3, depthWrite: false }), 0, 0, 0.5, g, false); mesh(new THREE.CylinderGeometry(0.53, 0.53, 0.2, 12), std(0x8a6a3a), 0, 0.65, 0.5, g);
    const s = mesh(C41.starGeo, C41.starM, 0, 0, 0.5, g, false); s.scale.setScalar(0.35); };
  CITY_HAND.starknit = (g) => { const m = std(0xd8d8e0, { metalness: 0.8 }); for (const sx of [-1, 1]) { const n = mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.8, 6), m, sx * 0.3, 0.3, 0.5, g); n.rotation.z = sx * 0.6; }
    mesh(new THREE.SphereGeometry(0.4, 12, 10), std(0xfff0a0, { emissive: 0xffd24a, emissiveIntensity: 1.8 }), 0, -0.2, 0.6, g, false); mesh(box(0.9, 0.5, 0.1), std(0xfff4c0, { emissive: 0xffd870, emissiveIntensity: 1.2 }), 0, 0.5, 0.6, g, false); };
  CITY_HAND.pail = (g) => { mesh(new THREE.CylinderGeometry(0.55, 0.42, 0.9, 14), std(0x3a8ad8, { roughness: 0.5 }), 0, -0.5, 0.4, g); mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 14), std(0x5ab4ff, { emissive: 0x2a7ad8, emissiveIntensity: 0.4 }), 0, -0.1, 0.4, g);
    mesh(new THREE.TorusGeometry(0.5, 0.04, 6, 14, Math.PI), std(0x333333), 0, -0.05, 0.4, g); };
  CITY_HAND.axe = (g) => { mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.2, 8), std(0x8a5a32), 0, 0.3, 0.3, g); mesh(box(0.7, 0.5, 0.1), std(0xb8bcc4, { metalness: 0.8, roughness: 0.3 }), 0.3, 1.25, 0.3, g); };
  CITY_HAND.brush = (g) => { mesh(new THREE.CylinderGeometry(0.1, 0.12, 3.2, 8), std(0xd8a838), 0, 0.6, 0.3, g); mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.4, 8), std(0xc8ccd2, { metalness: 0.8 }), 0, 2.3, 0.3, g); mesh(new THREE.ConeGeometry(0.22, 0.7, 8), std(0xe8302a), 0, 2.8, 0.3, g); };
  CITY_HAND.flag = (g) => { mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.4, 8), std(0x8a6a4a), 0, 1.4, 0.3, g); const fl = canvasTex(128, 80, (x) => { x.fillStyle = "#f2c41a"; x.fillRect(0, 0, 128, 80); x.fillStyle = "#e8302a"; x.beginPath(); x.arc(64, 40, 26, 0, 7); x.fill(); x.fillStyle = "#fff"; x.beginPath(); x.arc(55, 34, 4, 0, 7); x.arc(73, 34, 4, 0, 7); x.fill(); x.strokeStyle = "#fff"; x.lineWidth = 4; x.beginPath(); x.arc(64, 42, 12, 0.3, 2.84); x.stroke(); });
    const f = mesh(new THREE.PlaneGeometry(2.2, 1.4), std(0xffffff, { map: fl, side: THREE.DoubleSide }), 1.1, 3.0, 0.3, g, false); g.userData.flag = f; };
  CITY_HAND.lidbowl = (g) => { mesh(new THREE.CylinderGeometry(0.6, 0.4, 0.5, 14), std(0xf4f4f4), 0, 0, 0.5, g); mesh(new THREE.SphereGeometry(0.6, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), std(0xe8402a), 0, 0.25, 0.5, g); mesh(new THREE.SphereGeometry(0.1, 8, 6), std(0x2a2a2a), 0, 0.88, 0.5, g); };
  CITY_HAND.walker = (g) => { const m = std(0xc8ccd2, { metalness: 0.7, roughness: 0.3 }); for (const [x, z] of [[-0.8, 0.2], [0.8, 0.2], [-0.8, 1.4], [0.8, 1.4]]) mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), m, x, -1.6, z, g); mesh(box(1.7, 0.1, 0.1), m, 0, -0.2, 0.2, g); for (const x of [-0.8, 0.8]) mesh(box(0.1, 0.1, 1.3), m, x, -0.2, 0.8, g); };
  { const p = P("pond", [-6, -4, 0]); const w = mesh(new THREE.CircleGeometry(6, 32), std(0x3a9ad8, { roughness: 0.1, metalness: 0.2, emissive: 0x0a3a6a, emissiveIntensity: 0.3 }), 0, 0.12, 0, p, false); w.rotation.x = -Math.PI / 2; w.scale.y = 0.6;
    const rim = mesh(new THREE.TorusGeometry(6, 0.5, 6, 32), std(0x8a7a5a), 0, 0.1, 0, p); rim.rotation.x = Math.PI / 2; rim.scale.y = 0.6; for (let k = 0; k < 8; k++) { const a2 = k * 0.8; mesh(new THREE.CylinderGeometry(0.08, 0.1, 2 + k % 3, 5), std(0x5a8a3a), Math.cos(a2) * 6.2, 1, Math.sin(a2) * 3.8, p); }
    mesh(box(1.6, 0.25, 4), std(0x8a5a32), 4.4, 0.4, 0.6, p); for (let k = 0; k < 3; k++) mesh(new THREE.CircleGeometry(0.6, 12), std(0x4ab83a), -2 + k * 1.8, 0.15, -1 + k * 0.6, p, false).rotation.x = -Math.PI / 2; }
  HAND_PROPS.push("moonslice", "star", "starjar", "starknit", "pail", "axe", "brush", "flag", "lidbowl", "walker");
  // grandma's soup pot warmed by a jar of stars
  { const p = P("starsoup", [4, -2.5, 0]); mesh(new THREE.CylinderGeometry(1.8, 1.8, 0.6, 16), std(0x3a3a40), 0, 0.3, 0, p); for (let k = 0; k < 5; k++) { const s = mesh(C41.starGeo, C41.starM, Math.cos(k * 1.26) * 1, 0.9, Math.sin(k * 1.26) * 1, p, false); s.scale.setScalar(0.4); s.rotation.x = -Math.PI / 2; }
    mesh(new THREE.CylinderGeometry(1.6, 1.4, 1.8, 16), std(0x8a8a94, { metalness: 0.7, roughness: 0.3 }), 0, 2.1, 0, p); mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.1, 16), std(0xd8803a), 0, 2.9, 0, p); p.userData.steam = []; }
  // a bed on wheels with a brake lever
  { const p = P("wheelbed", [3, -2, 0]), wood = std(0x8a5a32); mesh(box(4.4, 1.1, 7.6), wood, 0, 1.3, -2.8, p); mesh(rbox(4.2, 0.6, 7.2, 0.2), std(0xf4f4f0), 0, 2.1, -2.8, p); mesh(box(4.4, 3.4, 0.5), wood, 0, 2.4, -6.8, p); mesh(box(4.3, 0.25, 4.2), std(0xe8a030), 0, 2.5, -1.6, p);
    for (const [x, z] of [[-2, -6.2], [2, -6.2], [-2, 0.6], [2, 0.6]]) { const w = mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.4, 14), std(0x1a1a1a), x, 0.55, z, p); w.rotation.z = Math.PI / 2; }
    const lv = mesh(box(0.2, 1.8, 0.2), std(0xd02a2a), 2.5, 1.6, 0.8, p); lv.rotation.z = -0.4; mesh(new THREE.PlaneGeometry(1.8, 0.6), std(0xffffff, { map: label("BRAKE", 256, 80, "#d02a2a", "#ffffff", "900 54px Arial Black") }), 2.4, 0.9, 1.2, p, false); }
  // the dog the reader drew (a crayon cut-out) and the wobbly painted dog
  { const p = P("paperdog", [3.5, 0.5, -0.3]); const tx = canvasTex(256, 200, (x, w, h) => { x.clearRect(0, 0, w, h); x.lineWidth = 7; x.strokeStyle = "#2a2a2a"; x.fillStyle = "#c88a3a";
      x.beginPath(); x.ellipse(120, 120, 70, 40, 0, 0, 7); x.fill(); x.stroke(); x.beginPath(); x.arc(190, 80, 34, 0, 7); x.fill(); x.stroke(); for (const lx of [80, 110, 140, 165]) { x.beginPath(); x.moveTo(lx, 150); x.lineTo(lx - 4, 195); x.stroke(); }
      x.beginPath(); x.moveTo(52, 110); x.lineTo(14, 70); x.stroke(); x.fillStyle = "#2a2a2a"; x.beginPath(); x.arc(200, 72, 6, 0, 7); x.fill(); x.beginPath(); x.arc(222, 88, 7, 0, 7); x.fill(); x.beginPath(); x.ellipse(176, 56, 10, 20, 0.5, 0, 7); x.fill();
      x.strokeStyle = "#e8302a"; x.beginPath(); x.arc(196, 96, 12, 0.2, 2.4); x.stroke(); });
    mesh(new THREE.PlaneGeometry(4.2, 3.3), std(0xffffff, { map: tx, alphaTest: 0.5, side: THREE.DoubleSide }), 0, 1.65, 0, p, false); }
  { const p = P("paintdog", [3.5, 0.5, -0.3]), m = std(0xd8903a, { roughness: 1 }), d = std(0x6a3a1a); const b = sub(p, 0, 0, 0); p.userData.b = b;
    mesh(new THREE.SphereGeometry(1.2, 10, 8), m, 0, 1.6, 0, b).scale.set(1.5, 0.9, 0.9); mesh(new THREE.SphereGeometry(0.85, 10, 8), m, 1.6, 2.4, 0, b); mesh(new THREE.SphereGeometry(0.4, 8, 6), d, 2.4, 2.3, 0, b);
    for (const [x, z] of [[-1, 0.5], [1, 0.5], [-1, -0.5], [0.9, -0.5]]) mesh(new THREE.CylinderGeometry(0.22, 0.3, 1.2, 6), m, x, 0.6, z, b).rotation.z = x * 0.15; for (const sz of [-0.5, 0.5]) mesh(new THREE.SphereGeometry(0.4, 8, 6), d, 1.4, 3.0, sz, b).scale.set(0.6, 1.3, 0.4);
    for (const sz of [-0.3, 0.3]) mesh(new THREE.SphereGeometry(0.14, 6, 4), std(0x111111), 2.1, 2.6, sz, b, false); const tl = mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.2, 6), m, -1.9, 2.1, 0, b); tl.rotation.z = 0.9; }
  CITY_TICK.push((t, sh, st, lt) => { const p = PROPS.paintdog; if (p.visible) { p.userData.b.scale.set(1 + 0.06 * Math.sin(t * 7), 1 + 0.08 * Math.sin(t * 5 + 1), 1); p.userData.b.rotation.z = 0.05 * Math.sin(t * 6); } });
}

function turnStage(st) {
  st.F = V(0, 0, 1); st.R = new THREE.Vector3().crossVectors(UP, st.F).normalize(); st.yaw = Math.atan2(st.F.x, st.F.z);
  st.box = { x: [-2.8, 2.2], z: [-60, 60] }; st.side = false; st.turned = true; st.extraZ = null;
}
const ROOM_BOX = { office: [-21, 21, -1.5], bedroom: [-7.5, 21, -5], living: [-21, 14.5, -4.5], classroom: [-21, 21, -2.5], bank: [-21, 21, -3.4], shop: [-21, 21, -6.5],
  kitchen: [-9, 16, -7], station: [-21, 12, -3], basement: [-14, 14, -4], garage: [-21, 21, -4], vault: [-21, 21, -3], cab: [-16, 16, -6], workshop: [-21, 21, -4] };
// outdoor places: where people stand and walk, the townsfolk lane, the ground height
const PLACE_STAGE = { park: { box: { x: [-16, 16], z: [-3.5, 10] }, extraZ: -3.4 }, school: { box: { x: [-14, 14], z: [-5, 10] }, extraZ: -5 },
  downtown: { box: { x: [-50, 50], z: [-4, 4] }, extraZ: -4.6, ground: 0.35 }, townhall: { box: { x: [-15, 15], z: [-6, 10] }, extraZ: -7 },
  forest: { box: { x: [-3, 3], z: [-60, 14] }, side: false }, lake: { box: { x: [-12, 7], z: [-6, 8] }, extraZ: null, ground: 0.04 },
  mansion: { box: { x: [-4, 12], z: [-4, 8] }, extraZ: null }, farm: { box: { x: [-5.5, 5.5], z: [-60, 10] }, extraZ: null } };
const ROOM_EXTRA = { bank: -2.6, shop: -3.2 };
const SETS = {
  street: (k) => streetStage(HOUSES[(k * 3 + 1) % HOUSES.length]),
  house: (k) => ({ O: V(-24, 0, HOUSES[(k * 3 + 2) % HOUSES.length]), F: V(1, 0, 0), town: true, ground: 0, box: { x: [-11.5, 11.5], z: [-2.2, 4.4] }, side: true, camZ: -1.2 }),
  road: (k) => ({ O: V(0, 0.06, Math.min(30, Math.max(-150, HOUSES[(k * 2 + 1) % HOUSES.length] - 10))), F: V(0, 0, 1), town: true, ground: 0.06, box: { x: [-8.5, 8.5], z: [-80, 30] }, side: false, extraX: 13.5 }),
  crime: () => ({ ...streetStage(CRIME_Z), police: true, extraZ: null }),
  town: () => ({ O: V(0, 0, -40), F: V(0, 0, 1), town: true, aerial: true, ground: 0 }),
};
for (const [k, d] of Object.entries(CITY_STAGE)) if (!k.startsWith("__")) SETS[k] = () => { const g = PLACES[d.place], a = d.yaw || 0;
  return { O: g.position.clone().add(V(d.at[0], d.ground || 0, d.at[1])), F: V(Math.sin(a), 0, Math.cos(a)), place: d.place, ground: d.ground || 0, box: d.box || { x: [-12, 12], z: [-4, 8] },
    side: true, extraZ: d.extraZ ?? null, sky: d.sky, view: d.view, noBack: true, city: true, giant: d.giant, giantScale: d.giantScale, down: !!d.down }; };
for (const [k, d] of Object.entries(PLACE_STAGE)) SETS[k] = () => ({ O: PLACES[k].position.clone().add(V(0, d.ground || 0, 0)), F: V(0, 0, 1), place: k, ground: d.ground || 0,
  box: d.box, side: d.side !== false, extraZ: d.extraZ ?? null });
for (const k of Object.keys(ROOMS)) { const [x0, x1, z0] = ROOM_BOX[k];
  SETS[k] = () => ({ O: ROOMS[k].position.clone().add(V(0, 0, -4)), F: V(0, 0, 1), room: k, ground: 0, box: { x: [x0, x1], z: [z0, 14] }, side: true, camBox: { x: [-22.5, 22.5], z: [-9.5, 60] }, extraZ: ROOM_EXTRA[k] ?? null }); }

// ---------------------------------------------------------------- acting
function reset(c) {
  for (const p of [c.legL, c.legR, c.armL, c.armR, c.head, c.body]) p.rotation.set(0, 0, 0);
  c.body.position.set(0, 0, 0); c.root.rotation.x = 0; c.root.rotation.z = 0;
}
// walking: the legs swing about 30 degrees and the stride matches the speed, so feet do not slide
const WALK_V = 5.5, RUN_V = 10, WALK_AMP = 0.5, RUN_AMP = 0.8;
const strideOf = (amp) => 8 * Math.sin(amp);
function cycle(c, t, run, speed) {
  const amp = run ? RUN_AMP : WALK_AMP, rate = (speed || (run ? RUN_V : WALK_V)) / strideOf(amp);
  const ph = t * Math.PI * 2 * rate, sw = Math.sin(ph) * amp, fw = run ? 0.35 : 0;
  c.legL.rotation.x = sw; c.legR.rotation.x = -sw;
  c.armL.rotation.x = -sw * (run ? 1.1 : 0.8) - fw; c.armR.rotation.x = sw * (run ? 1.1 : 0.8) - fw;
  c.armL.rotation.z = -0.05; c.armR.rotation.z = 0.05;
  c.body.position.y = Math.abs(Math.cos(ph)) * (run ? 0.22 : 0.08);
  if (run) c.body.rotation.x = 0.12;
}
const SEAT = { y: 1.2 };
// arms by "forward" (swing up in front) and "out" (spread to the side); the limits keep hands out of the head and body
function arms(c, lf, lo, rf, ro) { c.armL.rotation.x = -lf; c.armL.rotation.z = -lo; c.armR.rotation.x = -rf; c.armR.rotation.z = ro; }
function limits(c) {
  for (const [a, sd] of [[c.armL, -1], [c.armR, 1]]) {
    const fwd = Math.min(3.0, Math.max(-0.9, -a.rotation.x)), out = sd * a.rotation.z;
    a.rotation.x = -fwd; a.rotation.z = sd * Math.min(fwd < 0.6 ? 2.2 : 2.4, Math.max(fwd > 1 ? -0.35 : -0.12, out));
  }
  for (const l of [c.legL, c.legR]) { l.rotation.x = Math.min(1.3, Math.max(-1.6, l.rotation.x)); l.rotation.z = Math.min(0.3, Math.max(-0.3, l.rotation.z)); }
  c.head.rotation.x = Math.min(0.5, Math.max(-0.5, c.head.rotation.x));
}
const POSES = {
  idle: (c, t, ph) => { const b = Math.sin(t * 2 + ph); arms(c, 0.05 * b, 0.07, -0.05 * b, 0.07); c.head.rotation.y = 0.08 * Math.sin(t * 0.9 + ph); c.body.position.y = 0.025 * Math.sin(t * 2.4 + ph); },
  talk: (c, t, ph) => { POSES.idle(c, t, ph); const g = Math.sin(t * 3.2 + ph); c.armR.rotation.x = -(0.55 + 0.25 * g); c.armR.rotation.z = 0.18; c.armL.rotation.x = -(0.2 + 0.12 * Math.sin(t * 2.6 + ph + 1)); c.head.rotation.x = 0.05 * Math.sin(t * 5.5); },
  point: (c, t) => { arms(c, 0.05, 0.06, 1.55, 0.12 + 0.03 * Math.sin(t * 3)); c.head.rotation.y = 0.1; },
  cheer: (c, t) => { const j = Math.abs(Math.sin(t * 6)); arms(c, 2.7, 0.4 + 0.15 * j, 2.7, 0.4 + 0.15 * j); c.body.position.y = j * 0.6; },
  shock: (c, t) => { arms(c, 1.75, 0.85, 1.75, 0.85); c.body.rotation.x = -0.12; c.head.rotation.x = -0.08; c.body.position.y = 0.15 * Math.abs(Math.sin(t * 14)) * Math.max(0, 1 - t); },
  think: (c, t) => { arms(c, 0.9, -0.3, 2.0, -0.3); c.head.rotation.z = 0.12; c.head.rotation.x = -0.1 + 0.03 * Math.sin(t * 2); },
  wave: (c, t) => { arms(c, 0.05, 0.07, 2.7, 0.55 + 0.35 * Math.sin(t * 10)); c.head.rotation.z = -0.08; },
  shrug: (c, t) => { const k = 0.55 + 0.12 * Math.sin(t * 4); arms(c, 0.55, k, 0.55, k); c.head.rotation.z = 0.16; c.body.position.y = 0.06 * Math.sin(t * 4); },
  sit: (c) => { c.body.position.y = -0.8; c.legL.rotation.x = -1.57; c.legR.rotation.x = -1.57; arms(c, 0.45, 0.05, 0.45, 0.05); },
  type: (c, t) => { POSES.sit(c); arms(c, 1.3 + 0.08 * Math.sin(t * 16), 0, 1.3 + 0.08 * Math.sin(t * 16 + 2), 0); c.head.rotation.x = 0.12; },
  lie: (c) => { c.root.rotation.x = -Math.PI / 2; arms(c, 0, 0.12, 0, 0.12); },
  swim: (c, t) => { c.root.rotation.x = -1.15; const a = t * 5; arms(c, 1.6 + 1.4 * Math.sin(a), 0.35, 1.6 - 1.4 * Math.sin(a), 0.35); c.legL.rotation.x = 0.5 * Math.sin(t * 10); c.legR.rotation.x = -0.5 * Math.sin(t * 10); },
  fall: (c, t, ph, u) => { const k = ss(0, 0.35, u); c.root.rotation.x = -Math.PI / 2 * k; arms(c, 0, 1.2 * k, 0, 1.2 * k); c.legL.rotation.x = -0.35 * k; },
  cry: (c, t) => { c.head.rotation.x = 0.3; arms(c, 1.85, -0.08, 1.85, -0.08); c.body.position.y = 0.04 * Math.sin(t * 22); },
  give: (c) => { arms(c, 1.35, -0.12, 1.35, -0.12); },
  hold: (c, t) => { arms(c, 0.25, 0.35 + 0.1 * Math.sin(t * 5), 2.8, 0.3); c.body.position.y = 0.15 * Math.abs(Math.sin(t * 5)); },
  dance: (c, t) => { const s = Math.sin(t * 8); arms(c, 0.3, 1.2 + 0.6 * s, 0.3, 1.2 - 0.6 * s); c.body.rotation.z = 0.1 * s; c.legL.rotation.z = -0.12 * Math.max(0, s); c.legR.rotation.z = 0.12 * Math.max(0, -s); c.body.position.y = 0.18 * Math.abs(s); c.head.rotation.z = -0.1 * s; },
  jump: (c, t) => { const j = Math.abs(Math.sin(t * 5)); c.body.position.y = j * 1.4; arms(c, 0.2, 1.0 + 0.9 * j, 0.2, 1.0 + 0.9 * j); c.legL.rotation.x = -0.3 * j; c.legR.rotation.x = 0.2 * j; },
  kneel: (c) => { c.body.position.y = -1.25; c.legL.rotation.x = -1.25; c.legR.rotation.x = 1.15; arms(c, 0.8, 0.05, 0.8, 0.05); c.head.rotation.x = 0.1; },
  angry: (c, t) => { arms(c, 0.25, 0.35, 0.25, 0.35); c.body.rotation.z = 0.035 * Math.sin(t * 30); c.body.rotation.x = 0.08; },
  facepalm: (c, t) => { arms(c, 0.05, 0.07, 2.4, -0.22); c.head.rotation.x = 0.28; c.head.rotation.y = 0.05 * Math.sin(t * 3); },
  // a hugging pair: one puts the arms over the other's shoulders, the other round the waist
  hug: (c) => { if (c.hugLow) arms(c, 1.2, 0.3, 1.2, 0.3); else arms(c, 1.75, 0.45, 1.75, 0.45); },
  scared: (c, t) => { arms(c, 1.55, 0.25, 1.55, 0.25); c.body.rotation.x = -0.14; c.body.position.x = 0.05 * Math.sin(t * 40); },
  laugh: (c, t) => { c.body.rotation.x = -0.18; arms(c, 0.55, -0.08, 0.55, -0.08); c.body.position.y = 0.1 * Math.abs(Math.sin(t * 14)); c.head.rotation.x = -0.15; },
  phone: (c, t) => { POSES.idle(c, t, 0); c.armR.rotation.x = -2.25; c.armR.rotation.z = -0.3; c.head.rotation.z = -0.1; },
  search: (c, t) => { c.body.rotation.x = 0.3; arms(c, 0.2, 0.05, 1.2, 0.05); c.head.rotation.y = 0.4 * Math.sin(t * 1.6); c.head.rotation.x = 0.15; },
  sleep: (c) => { POSES.sit(c); c.head.rotation.x = 0.42; arms(c, 0.85, -0.05, 0.85, -0.05); },
  climb: (c, t) => { const a = Math.sin(t * 5); arms(c, 2.6 + 0.4 * a, 0.12, 2.6 - 0.4 * a, 0.12); c.legL.rotation.x = -0.9 * Math.max(0, a); c.legR.rotation.x = -0.9 * Math.max(0, -a); c.head.rotation.x = -0.3; c.body.position.y = 0.2 * a; },
};
// a new gesture eases in from standing over a third of a second, unless the person already held it in the last shot
const NO_EASE = new Set(["idle", "talk", "sit", "type", "sleep", "lie", "kneel", "fall"]);
const jointsOf = (c) => [c.armL.rotation, c.armR.rotation, c.head.rotation, c.body.rotation];
const snap = (c) => jointsOf(c).flatMap((r) => [r.x, r.y, r.z]);
function pose(c, a, t, ph, u, ease) {
  if (ease && !NO_EASE.has(a) && t < 0.32) {
    POSES.idle(c, t, ph); const s0 = snap(c); reset(c); (POSES[a] || POSES.idle)(c, t, ph, u);
    const k = ss(0, 0.32, t);
    jointsOf(c).forEach((r, j) => { r.x = lerp(s0[3 * j], r.x, k); r.y = lerp(s0[3 * j + 1], r.y, k); r.z = lerp(s0[3 * j + 2], r.z, k); });
  } else (POSES[a] || POSES.idle)(c, t, ph, u);
}
const MOVES = ["walkin", "walkout", "walk", "run", "runin", "runout", "chase"];
const ACTS = [...Object.keys(POSES), ...MOVES];
const DEPTH_ACTS = new Set(["walk", "runin", "runout"]);
const DEFAULT_FACE = { cheer: "happy", shock: "shock", cry: "cry", angry: "angry", laugh: "happy", scared: "shock", sleep: "sleep", lie: "sleep", fall: "shock", dance: "happy", jump: "happy", facepalm: "sad", run: "open", runin: "open", chase: "angry" };

// ---------------------------------------------------------------- post: AO, depth of field, bloom, wide lens + vignette
const camera = new THREE.PerspectiveCamera(60, W / H, 0.6, 4000);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const gtao = new GTAOPass(scene, camera, W, H);
gtao.blendIntensity = 0.85; gtao.updateGtaoMaterial({ radius: 3.0, distanceExponent: 1.5, thickness: 2.0, scale: 1.0, samples: 16 });
composer.addPass(gtao);
const bokeh = new BokehPass(scene, camera, { focus: 20, aperture: 0.002, maxblur: 0.01 });
composer.addPass(bokeh);
composer.addPass(new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.4, 0.5, 0.95));
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, k: { value: 0.2 }, lift: { value: 1 } },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
  fragmentShader: `uniform sampler2D tDiffuse; uniform float k, lift; varying vec2 vUv;
    void main(){ vec2 c = (vUv - 0.5) * vec2(0.5625, 1.0); float r2 = dot(c, c);
      vec2 uv = 0.5 + (vUv - 0.5) * (1.0 - k * 0.30) / (1.0 - k * r2);
      vec4 col = texture2D(tDiffuse, uv);
      float v = smoothstep(0.95, 0.25, length((vUv - 0.5) * vec2(1.0, 0.8)));
      col.rgb *= mix(0.74, 1.0, v) * lift;
      gl_FragColor = col; }`,
});
composer.addPass(grade);
composer.addPass(new OutputPass());

// ---------------------------------------------------------------- cameras (local stage coordinates: x right, y up, z toward the camera)
const CAMS = {
  wide: (s, u) => ({ p: [s.cx + lerp(-1.4, 1.4, u), 5.4, 16 + s.spread], l: [s.cx, 3.6, 0], fov: 60 }),
  medium: (s, u) => ({ p: [s.fx + 0.7, s.hy + 0.2, lerp(9.5, 8.0, u)], l: [s.fx, s.hy - 0.5, 0], fov: 52, dof: 0.008 }),
  close: (s, u, t) => ({ p: [s.fx + 0.35 + 0.08 * Math.sin(t * 7), s.hy + 0.15 + 0.06 * Math.sin(t * 5.3), lerp(4.8, 3.7, u)], l: [s.fx, s.hy, 0], fov: 46, dof: 0.016 }),
  zoom: (s, u) => { const k = ss(0, 0.3, u); return { p: [s.fx + 0.3, lerp(5.4, s.hy + 0.1, k), lerp(14, 3.4, k)], l: [s.fx, lerp(3.8, s.hy, k), 0], fov: 50, dof: k > 0.9 ? 0.014 : 0 }; },
  low: (s, u) => ({ p: [s.fx + lerp(2.6, 1.2, u), 1.0, 7.5], l: [s.fx, s.hy * 0.95, 0], fov: 70 }),
  high: (s, u) => ({ p: [s.cx + lerp(7, 5, u), 17, 13], l: [s.cx, 1.5, 0], fov: 60, roll: -0.12 }),
  top: (s, u) => ({ p: [s.cx, lerp(21, 17, u), 0.6], l: [s.cx, 0, 0], fov: 62 }),
  orbit: (s, u) => { const a = lerp(-0.75, 0.75, u); return { p: [s.cx + Math.sin(a) * (12 + s.spread), 6.2, Math.cos(a) * (12 + s.spread)], l: [s.cx, 3.8, 0], fov: 58 }; },
  dutch: (s, u) => ({ p: [s.fx + 1.2, s.hy + 0.2, lerp(8, 7, u)], l: [s.fx, s.hy - 0.3, 0], fov: 54, roll: 0.17, dof: 0.008 }),
  behind: (s, u) => ({ p: [s.fx + 1.3, s.hy + 1.2, lerp(-6.5, -5.5, u)], l: [s.fx, 4.0, 7], fov: 62 }),
  push: (s, u) => ({ p: [s.cx, lerp(5.6, s.hy, u), lerp(16 + s.spread, 7.5, u)], l: [s.cx, lerp(3.6, s.hy - 0.3, u), 0], fov: 56 }),
  pull: (s, u) => ({ p: [s.cx, lerp(s.hy, 6.5, u), lerp(6.5, 18 + s.spread, u)], l: [s.cx, lerp(s.hy - 0.3, 3.4, u), 0], fov: 56 }),
  crane: (s, u) => ({ p: [s.cx + 2, lerp(4.5, 30, ss(0, 1, u)), lerp(10, 26, u)], l: [s.cx, 2, 0], fov: 60 }),
  track: (s, u) => ({ p: [s.fx + 1.5, 5.0, 10], l: [s.fx, 3.8, 0], fov: 56 }),
  ots: (s, u) => { if (s.ox === null) return CAMS.medium(s, u); const d = Math.sign(s.ox - s.fx) || 1;
    return { p: [s.ox + d * 2.9, s.hy + 1.0, lerp(3.4, 2.9, u)], l: [s.fx, s.hy - 0.15, 0], fov: 46, dof: 0.012 }; },
};
const AERIALS = {
  aerial: (u) => ({ P: V(lerp(-70, -40, u), lerp(150, 95, u), lerp(150, 95, u)), L: V(lerp(-10, 0, u), 0, lerp(-90, -50, u)), fov: 62 }),
  flyover: (u) => ({ P: V(lerp(-20, 10, u), 48, lerp(130, 30, u)), L: V(0, 0, lerp(50, -50, u)), fov: 64 }),
  drone: (u) => { const a = lerp(0.2, 0.9, u); return { P: V(Math.sin(a) * 140, 90, -40 + Math.cos(a) * 140), L: V(0, 0, -40), fov: 60 }; },
};
const CAM_NAMES = [...Object.keys(CAMS), ...Object.keys(AERIALS)];

// ---------------------------------------------------------------- the shot list on the narration's timing
const cuts = RB.cuts && RB.cuts.length ? RB.cuts : (PKG.shots || []).map((_, i) => [i * 3, i * 3 + 3]);
const SHOTS = (PKG.shots || []).map((sh, i) => ({ ...sh, i, t0: cuts[i][0], t1: cuts[i][1] }));
const WORDS = RB.words || [];
const capEl = document.getElementById("cap");
const signCache = {};
let lastSign = null;

function stageOf(sh) {
  const mk = SETS[sh.set] || SETS.street;
  const st = mk(sh.spot ?? sh.i);
  st.R = new THREE.Vector3().crossVectors(UP, st.F).normalize();
  st.yaw = Math.atan2(st.F.x, st.F.z);
  return st;
}
const L = (st, x, y, z) => st.O.clone().addScaledVector(st.R, x).addScaledVector(UP, y).addScaledVector(st.F, z);

function placeProps(sh, st, t, lt) {
  const want = new Set(sh.props || []);
  if (st.police) want.add("police");
  for (const k of SCENE_PROPS) PROPS[k].visible = want.has(k) && (!st.aerial || k === "flood" || k === "fireworks");
  if (!want.has("dog")) PROPS.dog.userData.leash.visible = false;
  const at = (g, x, z, y = st.ground, ry = 0) => { g.position.copy(L(st, x, 0, z)); g.position.y = y; g.rotation.y = st.yaw + ry; };
  const outdoor = !st.room;
  if (want.has("police")) { at(PROPS.police, outdoor ? 7 : 8, outdoor ? 9 : 6, 0, outdoor ? Math.PI / 2 + 0.3 : 0.4);
    PROPS.police.userData.cones.visible = outdoor; PROPS.police.userData.cones.position.set(0, 0, 0);
    const blink = Math.floor(t * 6) % 2; PROPS.police.userData.car.userData.red.material.emissiveIntensity = blink ? 6 : 0.4; PROPS.police.userData.car.userData.blue.material.emissiveIntensity = blink ? 0.4 : 6; }
  if (want.has("car")) at(PROPS.car, outdoor ? -7 : -9, outdoor ? 8 : 5, 0, Math.PI / 2);
  if (want.has("cashpile")) at(PROPS.cashpile, 2.8, 2.2);
  if (want.has("gifts")) at(PROPS.gifts, -3.2, 2.0);
  if (want.has("sign")) { at(PROPS.sign, 5.2, -1.6, st.ground, -0.25);
    const text = String(sh.sign || "FOR SALE").slice(0, 24);
    if (lastSign !== text) { signCache[text] = signCache[text] || label(text, 512, 256, "#fbf6e8", "#b8261e", `900 ${text.length > 10 ? 54 : 84}px Arial Black`); PROPS.sign.userData.mat.map = signCache[text]; PROPS.sign.userData.mat.needsUpdate = true; lastSign = text; } }
  for (const k of Object.keys(PROP_AT)) if (want.has(k)) {
    const o = sh.place && Array.isArray(sh.place[k]) ? sh.place[k] : PROP_AT[k];
    at(PROPS[k], +o[0], +o[1], st.ground, o[2] !== undefined ? +o[2] : PROP_AT[k][2]);
    const u2 = PROPS[k].userData;
    if (k === "truck") PROPS[k].translateZ(Math.min(lt, 6) * 6);
    if (k === "balloons") for (const [b, y, ph] of u2.b) b.position.y = y + 0.3 * Math.sin(lt * 1.6 + ph);
    if (k === "machine") { u2.lights.forEach((m, i) => (m.emissiveIntensity = Math.floor(t * 5 + i) % 3 ? 0.3 : 3)); u2.btn.material.emissiveIntensity = 0.6 + 0.6 * Math.sin(t * 6); }
    if (k === "globe") for (const [f, ph, r, s0] of u2.flakes) f.position.set(Math.cos(ph + lt * (0.6 + s0)) * r, 1.8 + ((s0 * 3.2 + 3.2 - lt * 0.5) % 3.2 + 3.2) % 3.2, Math.sin(ph + lt * (0.6 + s0)) * r);
    if (k === "screen") { const key = sh.screen ? String(sh.screen).slice(0, 20) : "face:" + (sh.screenFace || "girl");
      if (u2.key !== key) { u2.mat.map = sh.screen ? (signCache["scr:" + key] = signCache["scr:" + key] || label(key, 512, 296, "#10203a", "#9fe0ff", `900 ${key.length > 9 ? 56 : 90}px Arial Black`)) : (SCREEN_FACES[key] = SCREEN_FACES[key] || screenFaceTex(sh.screenFace || "girl")); u2.mat.emissiveMap = u2.mat.map; u2.mat.needsUpdate = true; u2.key = key; } }
    if (k === "clock" || k === "streetclock") { const hm = String(sh.clock || "10:10"); if (u2.hm !== hm) { u2.face.map = clockTex(hm); u2.face.emissiveMap = u2.face.map; u2.face.needsUpdate = true;
        u2.dig.map = signCache["clk:" + hm] = signCache["clk:" + hm] || label(hm, 256, 88, "#111111", "#ff3a2a", "900 64px Consolas, monospace"); u2.dig.emissiveMap = u2.dig.map; u2.dig.needsUpdate = true; u2.hm = hm; }
      if (u2.pend) u2.pend.position.x = 0.6 * Math.sin(t * 3.2); }
    if (k === "msg") { const key = String(sh.note || "") + "|" + (sh.msgColor || "#2a5aa8"); if (u2.key !== key) { u2.mat.map = textTex(String(sh.note || ""), 1024, 512, sh.msgColor || "#2a5aa8", "900 150px Arial Black"); u2.mat.needsUpdate = true; u2.key = key; }
      PROPS[k].scale.setScalar(sh.msgSize || 1); }
    if (k === "ferris") u2.w.rotation.z = t * 0.3;
    if (k === "seccam") u2.led.emissiveIntensity = Math.floor(t * 3) % 2 ? 3 : 0.2;
    if (k === "pizzaoven") u2.fire.scale.setScalar(0.85 + 0.2 * Math.sin(t * 13));
    if (k === "stink") u2.waves.forEach((l, i) => { const a = ((lt * 0.6 + i * 0.33) % 1); l.position.y = 3.4 + a * 2.2; l.material.opacity = 1; l.scale.x = 1 + 0.3 * Math.sin(lt * 4 + i); });
    if (k === "paper") { const key = String(sh.paper || "") + "|" + (sh.ink || "red"); if (u2.key !== key) { u2.mat.map = paperTex(String(sh.paper || ""), sh.ink || "red"); u2.mat.needsUpdate = true; u2.key = key; } }
    if (k === "machine") { u2.plqMesh.visible = !!sh.plaque; if (sh.plaque && u2.pk !== sh.plaque) { u2.plq.map = signCache["plq:" + sh.plaque] = signCache["plq:" + sh.plaque] || label(String(sh.plaque), 256, 112, "#f4ecd0", "#3a2a1a", "bold 58px Georgia"); u2.plq.needsUpdate = true; u2.pk = sh.plaque; } }
    if (k === "notebook") { const txt = String(sh.note || ""); if (u2.txt !== txt) { u2.mat.map = noteTex(txt); u2.mat.needsUpdate = true; u2.txt = txt; } }
    if (k === "flood") { PROPS[k].position.y = st.ground; u2.w.position.y = 0.9 + 0.05 * Math.sin(t * 2); for (const [r, x, z, ph] of u2.rip) { const a = (lt * 0.7 + ph) % 2; r.position.set(x, 0.95, z); r.scale.setScalar(0.4 + a * 1.4); r.material.opacity = 0.6 * (1 - a / 2); } }
    if (k === "fireworks") for (const [g, sparks, bx, by, ph] of u2.bursts) { const a = ((lt + ph) % 2.6) / 2.6; g.position.set(bx, by, 0);
      for (const [m, d] of sparks) { m.position.copy(d).multiplyScalar(1 + a * 10); m.position.y -= a * a * 3; m.material.opacity = a < 0.08 ? 0 : 1 - a; m.scale.setScalar(1 - a * 0.6); } }
    if (k === "dog") { const own = sh.leash && CAST[sh.leash] && CAST[sh.leash].root.visible ? CAST[sh.leash] : null, P0 = PROPS.dog.position;
      if (own) { PROPS.dog.position.copy(own.root.position); PROPS.dog.rotation.y = own.root.rotation.y; PROPS.dog.translateX(-2.4); PROPS.dog.translateZ(1.2); }
      const moved = u2.last ? u2.last.distanceTo(P0) > 0.01 : false; u2.last = (u2.last || V3()).copy(P0);
      u2.legs.forEach((l, i) => (l.rotation.x = moved ? 0.7 * Math.sin(lt * 14 + (i % 3 ? Math.PI : 0)) : 0)); u2.tail.rotation.z = 0.5 * Math.sin(lt * 12);
      u2.leash.visible = !!own; if (own) { const a = own.hand.getWorldPosition(V3()), b = PROPS.dog.localToWorld(new THREE.Vector3(0, 2.0 * 0.9, 1.1 * 0.9)); u2.leash.geometry.setFromPoints([a, b]); } }
  }
  for (const k of ["moneyrain", "confetti"]) if (want.has(k)) { at(PROPS[k], 0, 1, st.ground);
    for (const p of PROPS[k].userData.pieces) { const y = ((p.y0 - lt * p.sp) % 22 + 22) % 22; p.q.position.set(p.x + 0.6 * Math.sin(lt * 2 + p.ph), y, p.z); p.q.rotation.set(p.rx + lt * 3, p.ry + lt * 2, 0); } }
}

let curTime = null;
function applyTime(name) {
  if (curTime === name) return; curTime = name; TM = TIMES[name];
  SKYU.top.value.set(TM.top); SKYU.mid.value.set(TM.mid); SKYU.hor.value.set(TM.hor); SKYU.glow.value = TM.glow;
  STARS.visible = !!TM.stars; CLOUDS.visible = !!TM.clouds; cloudMat.color.set(TM.cloud || 0xffffff); cloudMat.emissive.set(TM.cloud || 0xffffff);
  scene.fog.color.set(TM.fog); renderer.toneMappingExposure = TM.exp; hemi.color.set(TM.sky); hemi.groundColor.set(TM.ground);
  MOUNT_MATS.forEach((m, i) => m.color.set(TM.mount[i]));
  lampHead.emissiveIntensity = TM.lamp; glassLit.emissiveIntensity = TM.lit; glassLit.color.set(TM.lit ? 0xffd49a : 0x6f8fa8); glassLit.roughness = TM.lit ? 0.3 : 0.12;
  HEADM.emissiveIntensity = TM.lit ? 0.7 : 0.1; WINM.color.set(TM.win);
}
// rain and snow fall around the camera
const WX = {};
for (const kind of ["rain", "snow"]) {
  const n = kind === "rain" ? 2600 : 1400, seeds = [];
  for (let i = 0; i < n; i++) seeds.push([rnd() * 70 - 35, rnd() * 40, rnd() * 70 - 35, 0.8 + rnd() * 0.4]);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * (kind === "rain" ? 6 : 3)), 3));
  const o = kind === "rain" ? new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xd4dce8, transparent: true, opacity: 0.5 }))
    : new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.28, transparent: true, opacity: 0.95 }));
  o.frustumCulled = false; o.visible = false; o.userData.seeds = seeds; scene.add(o); WX[kind] = o;
}
const FLASH = mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ color: 0xeef4ff, transparent: true, opacity: 0, depthTest: false, depthWrite: false }), 0, 0, 0, scene, false);
FLASH.renderOrder = 999; FLASH.visible = false;
const BOLT = new THREE.Group(); scene.add(BOLT); BOLT.visible = false;
const REWT = canvasTex(540, 960, (x) => { x.clearRect(0, 0, 540, 960); x.fillStyle = "rgba(90,150,255,0.16)"; x.fillRect(0, 0, 540, 960);
  x.fillStyle = "rgba(255,255,255,0.10)"; for (let y = 0; y < 960; y += 7) x.fillRect(0, y, 540, 2);
  x.fillStyle = "#ffffff"; x.font = "900 64px Arial Black"; x.textAlign = "left"; x.shadowColor = "#000"; x.shadowBlur = 8; x.fillText("◀◀ REWIND", 34, 200); x.font = "900 54px Consolas, monospace"; x.fillText("-10s", 34, 268);
  x.fillStyle = "rgba(255,255,255,0.35)"; x.fillRect(0, 700, 540, 14); x.fillRect(0, 760, 540, 6); });
const REW = mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: REWT, transparent: true, depthTest: false, depthWrite: false }), 0, 0, 0, scene, false);
REW.renderOrder = 998; REW.visible = false;
function rewind(on, lt) {
  REW.visible = on; if (!on) return;
  const h = 2 * Math.tan(camera.fov * Math.PI / 360) * 1.02; REW.scale.set(h * camera.aspect, h, 1);
  REW.position.copy(camera.position); REW.quaternion.copy(camera.quaternion); REW.translateZ(-1); REW.translateX(0.006 * Math.sin(lt * 47));
  REWT.offset.y = (lt * 0.9) % 1 * 0.02;
}
{ let x = 0, y = 40; const m = new THREE.MeshBasicMaterial({ color: 0xffffff }); for (let k = 0; k < 9; k++) { const nx = x + (rnd() - 0.5) * 7, ny = y - 5; const len = Math.hypot(nx - x, 5);
    const sg = mesh(new THREE.CylinderGeometry(0.35, 0.35, len, 6), m, (x + nx) / 2, (y + ny) / 2, 0, BOLT, false); sg.rotation.z = Math.atan2(-(nx - x), 5) * -1; x = nx; y = ny; } }
function storm(on, lt) {
  const p = lt < 0.3 ? 9 : (lt - 0.3) % 1.8, f = on && (p < 0.1 || (p > 0.18 && p < 0.27));
  FLASH.visible = BOLT.visible = f; if (!f) return;
  FLASH.position.copy(camera.position); FLASH.quaternion.copy(camera.quaternion); FLASH.translateZ(-1); FLASH.material.opacity = p < 0.1 ? 0.5 : 0.32;
  BOLT.position.copy(camera.position); BOLT.quaternion.copy(camera.quaternion); BOLT.translateZ(-90); BOLT.translateX(14); BOLT.translateY(-8);
}
function weather(kind, t) {
  for (const [k, o] of Object.entries(WX)) {
    o.visible = k === kind; if (!o.visible) continue;
    const a = o.geometry.attributes.position.array, c = camera.position, rain = k === "rain";
    o.userData.seeds.forEach(([x, y0, z, sp], i) => {
      const y = ((y0 - t * (rain ? 40 : 2.6) * sp) % 40 + 40) % 40 - 14;
      if (rain) a.set([c.x + x, c.y + y, c.z + z, c.x + x + 0.12, c.y + y + 1.7, c.z + z], i * 6);
      else a.set([c.x + x + 0.8 * Math.sin(t * 1.2 + i), c.y + y, c.z + z + 0.6 * Math.cos(t + i)], i * 3);
    });
    o.geometry.attributes.position.needsUpdate = true;
  }
}
applyTime(TIME0);

const GIANTS = {};
function cityState(sh, st, t, lt, u) {
  for (const [k, w] of Object.entries(CITY_MOVE)) { const m = st.place === k && sh.move != null ? (Array.isArray(sh.move) ? lerp(+sh.move[0], +sh.move[1], ss(0, 1, u)) : +sh.move * ss(0, 1, u)) : 0; w.position.y = -m; }
  if (st.place) CITY_TICK.forEach((f) => f(t, sh, st, lt, u));
  if (st.place === "clock" && CITY_SHOT.clockFaces) { const hm = String(sh.clock || "10:10"); CITY_SHOT.clockFaces.forEach((m) => { if (m.userData.hm !== hm) { m.map = clockTex(hm); m.needsUpdate = true; m.userData.hm = hm; } }); }
  if (st.place === "dome") { const c = Math.max(0, Math.min(1, +(sh.crack || 0))); const n = Math.round(c * 22); CITY_SHOT.crack.geometry.setDrawRange(0, n); CITY_SHOT.crack2.geometry.setDrawRange(0, n);
    CITY_SHOT.crack.visible = CITY_SHOT.crack2.visible = n > 1; CITY_SHOT.stream.visible = c > 0.35; CITY_SHOT.stream.scale.x = CITY_SHOT.stream.scale.z = 0.4 + c; CITY_SHOT.puddle.visible = c > 0.35; CITY_SHOT.puddle.scale.setScalar(0.4 + c * 1.6); }
  if (st.place === "dragon") { CITY_SHOT.dragonLid.visible = sh.eye !== "open"; CITY_SHOT.dragonLand.visible = !sh.fly; CITY_SHOT.dragonSea.visible = !!sh.fly; CITY_SHOT.dragonFriend.visible = !!sh.friend;
    CITY_SHOT.dragon.position.y = sh.fly ? 6 * Math.sin(t * 1.5) : 0; CITY_SHOT.dragonHead.rotation.z = sh.eye === "open" ? 0.15 : 0; }
  if (st.place === "mirror") { CITY_SHOT.mirrorDark.material.opacity = Math.max(0, Math.min(0.95, +(sh.fade || 0))); CITY_SHOT.bell.rotation.z = sh.ring ? 0.5 * Math.sin(t * 9) : 0; }
  if (st.room === "workshop") { const txt = String(sh.drawer || ""); if (CITY_SHOT.drawerLabel.userData.txt !== txt) { CITY_SHOT.drawerLabel.map = label(txt || " ", 256, 80, "#f4ecd0", "#2a1a10", "bold 52px Arial"); CITY_SHOT.drawerLabel.needsUpdate = true; CITY_SHOT.drawerLabel.userData.txt = txt; } }
  if (st.room === "cab") CITY_SHOT.brake.rotation.x = sh.brake ? -1.1 * ss(0.1, 0.6, u) : 0;
  for (const c of Object.values(GIANTS)) c.root.visible = false;
  // one giant, or several: giant ["A", "B"] with giantAt / giantScale / giantAct / giantFace as lists (one entry each)
  const gl = Array.isArray(sh.giant) ? sh.giant : sh.giant ? [sh.giant] : [], many = Array.isArray(sh.giant);
  gl.forEach((gn, gi) => { if (!PKG.cast || !PKG.cast[gn]) return;
    const one = (v) => (many && Array.isArray(v) ? v[gi] : v);
    if (!GIANTS[gn]) { const def = PKG.cast[gn], d = typeof def === "string" ? { look: def } : def || {}; GIANTS[gn] = character({ ...(LOOKS[d.look] || LOOKS.man), ...d }); }
    const c = GIANTS[gn], at = (many && Array.isArray(sh.giantAt) && Array.isArray(sh.giantAt[0]) ? sh.giantAt[gi] : sh.giantAt) || st.giant || [0, -40, -200], sc = one(sh.giantScale) || st.giantScale || 30;
    c.root.visible = true; reset(c); pose(c, one(sh.giantAct) || "idle", lt, gi * 1.3, u, false);
    c.root.scale.setScalar(sc); c.root.position.copy(L(st, at[0], 0, at[2])); c.root.position.y = st.ground + at[1]; c.root.rotation.y = st.yaw + (at[3] || 0);
    c.faceMat.map = FACES[one(sh.giantFace) || "o"] || FACES.o;
  });
}
function seek(f) {
  const t = f / FPS;
  const sh = SHOTS.find((s) => t >= s.t0 && t < s.t1) || SHOTS[SHOTS.length - 1];
  if (!sh) { composer.render(); return; }
  const lt = t - sh.t0, u = Math.min(1, lt / Math.max(0.1, sh.t1 - sh.t0));
  const st = stageOf(sh);
  applyTime(sh.weather === "rain" || sh.weather === "storm" ? "rain" : TIMES[sh.time] ? sh.time : TIME0);
  const skn = sh.sky !== undefined ? sh.sky : st.sky, sk = skn && SKIES[skn];
  if (sk) { SKYU.top.value.set(sk.top); SKYU.mid.value.set(sk.mid); SKYU.hor.value.set(sk.hor); SKYU.glow.value = sk.glow || 0; scene.fog.color.set(sk.fog); scene.fog.near = sk.fogN; scene.fog.far = sk.fogF;
    CLOUDS.visible = !!sk.clouds; STARS.visible = !!sk.stars; curTime = null; }
  else { scene.fog.near = 260; scene.fog.far = 1500; }
  TOWN.visible = !!st.town; SKYGROUP.visible = !st.room; BACKDROP.visible = !!st.place && !st.noBack;
  cityState(sh, st, t, lt, u);
  for (const [k, g] of Object.entries(PLACES)) g.visible = st.place === k;
  if (st.place) BACKDROP.position.copy(PLACES[st.place].position);
  for (const [k, g] of Object.entries(ROOMS)) g.visible = st.room === k;
  if (st.room === "shop") shopLook(sh.shop || PKG.shop, sh.sign || PKG.sign);
  if (st.place === "downtown") [4, 5].forEach((k, i) => { const nm = String((sh.stores || [])[i] || STORE_SIGNS[k].userData.def).toUpperCase(); if (STORE_SIGNS[k].userData.cur !== nm) {
    STORE_SIGNS[k].material.map = STORES[nm] = STORES[nm] || label(nm, 512, 96, "#2a2a30", "#ffe9a8", `900 ${nm.length > 8 ? 54 : 68}px Arial Black`); STORE_SIGNS[k].material.needsUpdate = true; STORE_SIGNS[k].userData.cur = nm; } });
  if (st.room === "classroom") { const b = sh.board ? boardTex(String(sh.board)) : CHALK.userData.def; if (CHALK.material.map !== b) { CHALK.material.map = b; CHALK.material.needsUpdate = true; } }
  // cast
  const who = (sh.who || []).filter((n) => CAST[n]);
  for (const c of Object.values(CAST)) c.root.visible = false;
  const actOf = (s2, name) => (s2.acts && s2.acts[name]) || (name === s2.talk ? "talk" : "idle");
  if (st.turn && who.some((nm) => DEPTH_ACTS.has(actOf(sh, nm)))) turnStage(st);
  const B = st.box || { x: [-80, 80], z: [-80, 80] };
  const cx = (x) => Math.min(B.x[1], Math.max(B.x[0], x)), cz = (z) => Math.min(B.z[1], Math.max(B.z[0], z));
  const n = who.length, dur = sh.t1 - sh.t0, prev = SHOTS[sh.i - 1];
  const hugPair = n === 2 && who.every((nm) => actOf(sh, nm) === "hug");
  // a body with its arms is 4 wide: keep neighbours' arms apart
  let gap = hugPair ? 3.1 : 4.3;
  if (st.turned && n > 1) gap = Math.min(gap, (B.x[1] - B.x[0]) / (n - 1));
  const mid = st.turned ? (B.x[0] + B.x[1]) / 2 : 0;
  const xs = who.map((_, i) => cx(mid + (i - (n - 1) / 2) * gap));
  const focusName = sh.focus && who.includes(sh.focus) ? sh.focus : sh.talk && who.includes(sh.talk) ? sh.talk : who[0];
  const fi = who.indexOf(focusName);
  const ots = sh.cam === "ots" && n > 1;
  let fx = fi >= 0 ? xs[fi] : 0, hy = 4.8;
  const live = {};
  who.forEach((name, i) => {
    const c = CAST[name]; c.root.visible = true; reset(c);
    const act = actOf(sh, name);
    const ph = i * 1.7;
    let x = xs[i], z = 0, yaw = 0;
    const pl = sh.place && sh.place[name];
    if (Array.isArray(pl)) { x = +pl[0] || 0; z = +pl[1] || 0; }
    if (hugPair && !pl) yaw = i === 0 ? Math.PI / 2 : -Math.PI / 2;
    else if (n === 2 && !pl) yaw = (i === 0 ? 1 : -1) * (ots ? 1.15 : 0.45);
    else if (n > 2 && !pl) yaw = -Math.sign(xs[i] - mid) * 0.25;
    if (pl && pl[2] !== undefined) yaw = +pl[2];
    c.hugLow = hugPair && i === 1;
    let lift = 0;
    if ((act === "lie" || act === "sleep") && st.room === "bedroom" && !pl) { x = -13; z = -1.2; yaw = 0; lift = 2.75; }
    if ((act === "lie" || act === "sleep") && (sh.props || []).includes("bedbelt") && !pl) { const b = (sh.place && sh.place.bedbelt) || PROP_AT.bedbelt; x = b[0]; z = b[1] + 0.6; yaw = 0; lift = 1.6; }
    const from = sh.from === "left" ? -1 : 1, x0 = x, z0 = z;
    // where a move starts and ends: along the side lane, or toward / away from the camera, never through a wall
    const side = (dir, d) => { const xa = cx(x0 + dir * d); return Math.abs(xa - x0) >= 5 ? xa : null; };
    const sideOr = (d) => (st.side ? side(from, d) ?? side(-from, d) : null);
    const deep = (d) => { const za = cz(z0 + d); return Math.abs(za - z0) >= 4 ? za : null; };
    let path = null, follow = false;
    if (act === "walkin") { const xa = sideOr(9), za = xa === null ? deep(-12) : null; path = [xa ?? x0, za ?? z0, x0, z0, 0, WALK_V, false]; }
    else if (act === "walkout") { const xa = sideOr(16), za = xa === null ? deep(-16) : null; path = [x0, z0, xa ?? x0, za ?? z0, dur * 0.3, WALK_V, false]; }
    else if (act === "runin") { const za = deep(-26), xa = za === null ? sideOr(18) : null; path = [xa ?? x0, za ?? z0, x0, z0, 0, RUN_V, true]; }
    else if (act === "runout") { const za = deep(-30), xa = za === null ? sideOr(18) : null; path = [x0, z0, xa ?? x0, za ?? z0, dur * 0.2, RUN_V, true]; }
    else if (act === "walk") { const h = WALK_V * dur * 0.5; path = [x0, cz(z0 - h), x0, cz(z0 + h), 0, WALK_V, false]; follow = true; }
    else if (act === "run" || act === "chase") {
      const off = act === "chase" ? from * 4.5 * (i - fi) : 0;
      if (st.side) { const d = Math.min(18, (B.x[1] - B.x[0]) / 2 - 5); path = [cx(from * d + off), z0, cx(-from * d + off), z0, 0, 0, true]; }
      else path = [x0, cz(-26 + off), x0, cz(6 + off), 0, 0, true];
      follow = true;
    }
    let ax = x, az = z, moving = false, pt = lt;
    const endAct = act === "runin" ? "cheer" : MOVES.includes(act) ? "idle" : act;
    let now = endAct;
    if (path) {
      const [xa, za, xb, zb, ts, v0, run] = path, len = Math.hypot(xb - xa, zb - za);
      if (len > 0.5) {
        const v = v0 || Math.min(RUN_V, len / Math.max(0.5, dur * 0.95)), s2 = Math.min(len, Math.max(0, (lt - ts) * v));
        x = xa + (xb - xa) * s2 / len; z = za + (zb - za) * s2 / len;
        moving = s2 > 0 && s2 < len || (s2 === 0 && ts === 0);
        if (moving) { yaw = Math.atan2(xb - xa, zb - za); cycle(c, lt, run && v > 6, v); }
        else if (s2 >= len) { pt = lt - ts - len / v; if (act === "walkout" || act === "runout") yaw = Math.atan2(xb - xa, zb - za); }
        else if (act === "runout") now = "shock";
        if (act === "walkin" || act === "runin") { ax = xb; az = zb; } else if (act === "walkout" || act === "runout") { ax = xa; az = za; }
        else { ax = x; az = z; }
      }
    }
    if (sh.pace !== undefined && !moving) pt = +sh.pace === 0 ? 0.8 + ph * 0.3 : pt * +sh.pace;   // 0 freezes the pose, < 1 slows it
    if (!moving) {
      if (lift) POSES.lie(c);
      else pose(c, now, pt, ph, u, !(prev && (prev.who || []).includes(name) && actOf(prev, name) === act) || pt !== lt);
    }
    limits(c);
    c.root.position.copy(L(st, x, 0, z)); c.root.position.y = st.ground + lift;
    c.root.rotation.y = st.yaw + yaw;
    if (sh.rise && sh.rise[name] != null) c.root.position.y += (+sh.rise[name]) * ss(0, 1, u);
    if (sh.under && sh.under[name] && live[sh.under[name]]) { const o = live[sh.under[name]]; c.root.position.copy(L(st, o.ax, 0, o.az + 1.6)); c.root.position.y = st.ground; }
    if (c.upside) { c.root.rotation.z = Math.PI; c.root.position.y -= 0.9; }
    if (st.down) c.root.rotation.z = Math.PI;   // a stage on the underside of something: people hang head down
    c.root.scale.setScalar(c.scale || 1); if (c.shadow && sh.stretch) c.root.scale.y = (c.scale || 1) * (1 + +sh.stretch * ss(0, 0.6, u));
    // face: the shot's face, the act's face, the look's face; whoever talks moves the mouth on the narration's words
    let face = (sh.faces && sh.faces[name]) || DEFAULT_FACE[act] || c.face;
    if (name === sh.talk) { const w = WORDS.find((w) => t >= w[0] && t < w[1]); if (w && (t - w[0]) / Math.max(0.05, w[1] - w[0]) < 0.55) face = face === "angry" || face === "shock" ? "open" : "o"; else if (!WORDS.length && Math.floor(t * 7) % 3 === 0) face = "o"; }
    c.faceMat.map = c.shadow ? shadowFace(face) : FACES[face] || FACES.smile;
    holdProp(c, (sh.hold && sh.hold[name]) || (act === "phone" ? "phone" : null));
    if (!c.seat) { c.seat = chair(scene, 0, 0, 0, 0x6a4a3a); scene.remove(c.seat); }
    if ((act === "sit" || act === "type" || act === "sleep") && !lift) { scene.add(c.seat); c.seat.position.copy(c.root.position); c.seat.position.y = st.ground - 0.15; c.seat.rotation.y = c.root.rotation.y; c.seat.translateZ(-0.3); }
    else if (c.seat.parent) scene.remove(c.seat);
    live[name] = { x, z, act, ax, az, follow };
    if (i === fi) { fx = ax; hy = (lift ? 3.4 : act === "sit" || act === "type" || act === "sleep" ? 4.0 : act === "lie" ? 1.2 : 4.8) + (sh.riseCam && sh.rise && sh.rise[name] != null ? +sh.rise[name] * ss(0, 1, u) : 0); }
  });
  for (const c of Object.values(CAST)) if (!c.root.visible && c.seat && c.seat.parent) scene.remove(c.seat);
  // townsfolk walking past in their own lane, all one way so they never walk into each other
  const nx = st.aerial ? 0 : Math.min(EXTRAS.length, sh.extras || 0);
  EXTRAS.forEach((c, i) => {
    c.root.visible = false; if (i >= nx) return;
    const v = WALK_V * 0.85; let x, z, yw;
    if (st.extraZ != null) { const dir = sh.i % 2 ? 1 : -1; x = dir * (8 + i * 4.6 + v * dur * 0.5) - dir * v * lt; z = st.extraZ; yw = -dir * Math.PI / 2;
      if (x < B.x[0] - 0.5 || x > B.x[1] + 0.5) return; }
    else if (st.extraX != null) { const sd = i % 2 ? 1 : -1, k = Math.floor(i / 2); x = sd * st.extraX; z = sd * (-24 - k * 6 + v * lt); yw = sd > 0 ? 0 : Math.PI; }
    else return;
    c.root.visible = true; reset(c);
    c.root.position.copy(L(st, x, 0, z)); c.root.position.y = st.ground; c.root.rotation.y = st.yaw + yw; cycle(c, lt + i * 0.37, false, v);
  });
  placeProps(sh, st, t, lt); C31.propTick(sh, t, lt);
  // camera: framed on where people stand (or arrive), following whoever walks
  const axs = who.map((nm) => live[nm].ax), xsMin = n ? Math.min(...axs) : 0, xsMax = n ? Math.max(...axs) : 0;
  const s = { fx, hy, cx: (xsMin + xsMax) / 2, spread: Math.max(0, xsMax - xsMin - 4.3) * 0.9, ox: n > 1 ? axs[fi === 0 ? 1 : 0] : null };
  const lf = live[focusName];
  if (lf && lf.follow) s.cx = s.fx = lf.ax;
  let P, Lk, fov, roll = 0, dof = 0, shadow = 40, cityAir = false;
  if (st.aerial || AERIALS[sh.cam]) {
    const a = (AERIALS[sh.cam] || AERIALS.aerial)(u), cv = st.place && (CITY_VIEW[st.view] || CITY_VIEW[st.place]);
    if (st.aerial) { P = a.P; Lk = a.L; }
    else if (cv && AERIALS[sh.cam]) { const c0 = PLACES[st.place].position.clone().add(V(...cv.c)), k = sh.cam;
      const ang = cv.yaw + (k === "drone" ? lerp(-0.35, 0.45, u) : k === "flyover" ? 0 : lerp(-0.12, 0.12, u)), r = cv.r * (k === "flyover" ? lerp(1.15, 0.55, u) : k === "aerial" ? lerp(1.12, 0.92, u) : 1);
      P = c0.clone().add(V(Math.sin(ang) * r, cv.h * (k === "flyover" ? lerp(1, 0.6, u) : 1), Math.cos(ang) * r)); Lk = c0; cityAir = true; }
    else { const c2 = CAMS.crane(s, u); P = L(st, ...c2.p); Lk = L(st, ...c2.l); }
    fov = a.fov; shadow = st.aerial || cityAir ? 240 : 90;
  } else {
    const c2 = (CAMS[sh.cam] || CAMS.wide)(s, u, t);
    const zl = lf ? lf.az : 0;
    c2.l[2] += zl; c2.p[2] += zl;
    if (st.camBox) { c2.p[0] = Math.min(st.camBox.x[1], Math.max(st.camBox.x[0], c2.p[0])); c2.p[2] = Math.max(st.camBox.z[0], c2.p[2]); }
    if (st.camZ != null) c2.p[2] = Math.max(st.camZ, c2.p[2]);
    P = L(st, ...c2.p); Lk = L(st, ...c2.l); fov = c2.fov; roll = c2.roll || 0; dof = c2.dof || 0;
    if (P.y < st.ground + 0.6) P.y = st.ground + 0.6;
    if (st.room && P.y > 16.5) P.y = 16.5;
    shadow = sh.cam === "high" || sh.cam === "crane" || sh.cam === "top" ? 60 : 36;
  }
  if (st.place && C31.roll) roll += C31.roll; C31.roll = 0;
  if (st.down && !(st.aerial || AERIALS[sh.cam])) { P = P.clone(); Lk = Lk.clone(); P.y = 2 * st.ground - P.y; Lk.y = 2 * st.ground - Lk.y; roll += Math.PI; }
  if (sh.fx === "flip") roll += Math.PI * 2 * ss(0.15, 0.85, u);
  if (sh.fx === "shake") { P = P.clone().add(V(0.28 * Math.sin(t * 17) + 0.08 * Math.sin(t * 29), 0.22 * Math.sin(t * 21), 0.18 * Math.sin(t * 13))); }   // a rumble: slow enough at 30 fps not to jump back and forth every frame
  camera.position.copy(P); camera.lookAt(Lk); camera.fov = fov; camera.updateProjectionMatrix(); camera.rotateZ(roll);
  SKYGROUP.position.copy(camera.position); weather(st.room ? null : sh.weather === "storm" ? "rain" : sh.weather, t); storm(!st.room && sh.weather === "storm", lt); rewind(sh.fx === "rewind", lt);
  // the key light comes from the camera's side, high on the right
  const sd = st.aerial ? V(-0.55, 0.42, -0.72) : new THREE.Vector3().addScaledVector(st.F, 0.6).addScaledVector(st.R, 0.5).addScaledVector(UP, st.room ? 1.1 : TM.up);
  sd.normalize();
  const center = st.aerial || cityAir ? Lk : L(st, s.cx, 0, 0);
  Object.assign(sun.shadow.camera, { left: -shadow, right: shadow, top: shadow, bottom: -shadow, near: 1, far: shadow * 6 }); sun.shadow.camera.updateProjectionMatrix();
  sun.target.position.copy(center); sun.position.copy(center).addScaledVector(sd, shadow * 3);
  sun.intensity = st.room ? 1.5 : TM.sunI; sun.color.set(st.room ? 0xfff0dc : TM.sun);
  hemi.intensity = st.room ? 0.55 : TM.hemi; scene.environmentIntensity = st.room ? 0.2 : 0.35;
  bokeh.enabled = !!dof;
  if (dof) { const fc = L(st, s.fx, hy, live[focusName]?.z || 0); bokeh.uniforms.focus.value = camera.position.distanceTo(fc); bokeh.uniforms.aperture.value = dof; bokeh.uniforms.maxblur.value = 0.012; }
  grade.uniforms.lift.value = (window.__rblift && window.__rblift[sh.i + 1]) || 1;
  // captions: one word at a time
  let w = "";
  if (RB.captions !== false) for (let k = 0; k < WORDS.length; k++) { const [a, b, word] = WORDS[k]; if (t >= a) { const nextA = WORDS[k + 1] ? WORDS[k + 1][0] : b + 0.6; if (t < Math.max(b, Math.min(nextA, b + 0.6))) w = word; } }
  capEl.textContent = w;
  composer.render();
}

const frames = Math.max(1, Math.round((SHOTS.length ? SHOTS[SHOTS.length - 1].t1 : 1) * FPS));
window.roblox = { frames, seek, shots: SHOTS.map((s) => ({ id: s.i + 1, kind: `${s.set || "street"} ${s.cam || "wide"}`, a: Math.round(s.t0 * FPS), b: Math.round(s.t1 * FPS) })),
  names: { times: Object.keys(TIMES), weather: Object.keys(WX), sets: Object.keys(SETS), cams: CAM_NAMES, acts: ACTS, faces: Object.keys(FACES), looks: LOOK_NAMES, hand: HAND_PROPS, props: SCENE_PROPS } };
seek(0);
window.ready = true;
