/* 2D-3D video renderer: 2D cartoon characters (drawn on a canvas every frame: they blink, talk, breathe, draw,
   fall) standing in 3D sets (three.js), filmed by a camera that glides, whips or irises from shot to shot.
   A post pass adds depth of field (sharp subject, soft background), a warm grade, a vignette and screen effects.
   Python loads this page in a headless Chrome, calls s3dSetup(spec) once, then s3dFrame(t) for every frame and
   reads the canvas. Deterministic: the same spec and time always give the same picture. */
"use strict";
THREE.ColorManagement.legacyMode = false;   // hex colours are sRGB

const S3D = { spec: null, renderer: null, scene: null, camera: null, actors: {}, sets: {}, shots: [] };

/* ---------- helpers ---------- */
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (k) => (k = clamp(k, 0, 1), k * k * (3 - 2 * k));
const easeOut = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3.2);   // fast start, slow settle (measured on the samples)
const easeIn = (k) => Math.pow(clamp(k, 0, 1), 2.4);
function rnd(seed) { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const col = (c) => new THREE.Color(c);
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
function shade(hex, k) { const c = col(hex); return "#" + (k < 0 ? c.multiplyScalar(1 + k) : c.lerp(col("#ffffff"), k)).getHexString(); }

function LM(o) { return new THREE.MeshLambertMaterial(o); }   // rig.js swaps in a lit (standard) material
function mat(color, map) { return LM({ color: col(color), map: map || null }); }
function mesh(geo, material, x, y, z, parent, shadow = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = shadow; m.receiveShadow = true; parent.add(m); return m;
}
const box = (w, h, d, color, x, y, z, p, map) => mesh(!map && typeof roundBox === "function" ? roundBox(w, h, d) : new THREE.BoxGeometry(w, h, d), mat(color, map), x, y, z, p);
const cyl = (rt, rb, h, color, x, y, z, p, seg) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 18), mat(color), x, y, z, p);

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  return t;
}
const OUT = "#27182a";   // the ink of every outline: a deep purple-black (style.json characters.ink)

/* ---------- painted surfaces ---------- */
function planks(g, w, h, color, horizontal, seed) {
  const r = rnd(seed || 5);
  g.fillStyle = color; g.fillRect(0, 0, w, h);
  const n = horizontal ? 8 : 10, step = (horizontal ? h : w) / n;
  for (let i = 0; i < n; i++) {
    g.fillStyle = shade(color, (r() - 0.5) * 0.16);
    if (horizontal) g.fillRect(0, i * step, w, step - 2); else g.fillRect(i * step, 0, step - 2, h);
    g.fillStyle = shade(color, -0.35);
    if (horizontal) g.fillRect(0, i * step + step - 3, w, 3); else g.fillRect(i * step + step - 3, 0, 3, h);
    g.fillStyle = shade(color, -0.18);
    for (let k = 0; k < 3; k++) { const a = r() * (horizontal ? w : h); if (horizontal) g.fillRect(a, i * step + step * 0.45, 22, 2); else g.fillRect(i * step + step * 0.45, a, 2, 22); }
  }
}

function sandTex() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#d9a85f"; g.fillRect(0, 0, w, h);
    const r = rnd(42);
    for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,230,170,0.18)" : "rgba(150,95,40,0.16)"; g.fillRect(r() * w, r() * h, 2 + r() * 4, 2 + r() * 3); }
    for (let i = 0; i < 40; i++) { g.fillStyle = "rgba(120,80,40,0.35)"; g.beginPath(); g.ellipse(r() * w, r() * h, 4 + r() * 5, 3 + r() * 3, 0, 0, 7); g.fill(); }
    g.strokeStyle = "rgba(140,90,40,0.22)"; g.lineWidth = 6;
    for (const x of [150, 175, 340, 362]) { g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 20, h * 0.3, x - 20, h * 0.7, x, h); g.stroke(); }
  }, [6, 10]);
}

function facadeTex(color, sign, seed, night) {
  return canvasTex(512, 640, (g, w, h) => {
    planks(g, w, h, color, true, seed);
    g.fillStyle = shade(color, -0.4); g.fillRect(0, 0, w, 14); g.fillRect(0, 0, 12, h); g.fillRect(w - 12, 0, 12, h);
    if (sign) {
      g.fillStyle = "#efe2c4"; g.fillRect(60, 40, w - 120, 86); g.strokeStyle = OUT; g.lineWidth = 6; g.strokeRect(60, 40, w - 120, 86);
      g.fillStyle = "#3a2618"; g.font = "bold 50px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(sign, w / 2, 86);
    }
    const glass = night ? "#f2c66d" : "#6f9fc4";
    for (const x of [44, 360]) {
      g.fillStyle = "#f1eadb"; g.fillRect(x - 8, 230, 124, 200);
      g.fillStyle = glass; g.fillRect(x, 238, 108, 184);
      g.fillStyle = "rgba(255,255,255,0.35)"; g.beginPath(); g.moveTo(x + 10, 238); g.lineTo(x + 50, 238); g.lineTo(x + 10, 320); g.fill();
      g.strokeStyle = "#f1eadb"; g.lineWidth = 8; g.beginPath(); g.moveTo(x + 54, 238); g.lineTo(x + 54, 422); g.moveTo(x, 330); g.lineTo(x + 108, 330); g.stroke();
      g.strokeStyle = OUT; g.lineWidth = 4; g.strokeRect(x - 8, 230, 124, 200);
    }
    g.fillStyle = "#4a2e1d"; g.fillRect(200, 300, 112, 340); g.strokeStyle = OUT; g.lineWidth = 5; g.strokeRect(200, 300, 112, 340);
    g.fillStyle = "#e0b33d"; g.beginPath(); g.arc(296, 470, 7, 0, 7); g.fill();
  });
}

function wallpaperTex(color) {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h);
    g.fillStyle = shade(color, 0.18);
    for (let y = 0; y < h; y += 64) for (let x = (y / 64) % 2 ? 32 : 0; x < w; x += 64) {
      g.beginPath(); g.moveTo(x + 32, y + 10); g.quadraticCurveTo(x + 52, y + 32, x + 32, y + 54); g.quadraticCurveTo(x + 12, y + 32, x + 32, y + 10); g.fill(); }
  }, [6, 3]);
}

/* ---------- sky and light, per time of day ---------- */
const TIMES = {
  noon: { top: "#1f6fd1", bottom: "#a9d4f2", sun: 0xfff4e0, sunI: 1.7, sunPos: [6, 14, 6], hemi: [0xbfe1ff, 0xb5874a, 0.6], fog: "#cfe3f2", fogD: [40, 140], clouds: 1, grade: [1.0, 1.0, 1.0] },
  sunset: { top: "#3d4f9a", bottom: "#ffb15e", sun: 0xffa75a, sunI: 2.2, sunPos: [-14, 3.2, -18], hemi: [0x8d8fd0, 0xc77a3a, 0.75], fog: "#f2a868", fogD: [30, 120], clouds: 0.7, grade: [1.08, 0.97, 0.88] },
  moonlit: { top: "#0b1226", bottom: "#28324c", sun: 0xaabbe8, sunI: 0.95, sunPos: [5, 10, 7], hemi: [0x6878a8, 0x3a3228, 0.7], fog: "#1a2236", fogD: [18, 85], clouds: 0.3, stars: 0.3, moon: 1, sat: 0.85, grade: [0.92, 0.95, 1.05] },
  tentnight: { top: "#1a2448", bottom: "#4a5a8a", sun: 0xffd6a8, sunI: 0.9, sunPos: [3, 6, 4], hemi: [0xfff0dc, 0x5a4030, 0.9], fog: "#2a2030", fogD: [14, 50], clouds: 0, sat: 1.0, grade: [1.04, 0.99, 0.94] },
  night: { top: "#0b1236", bottom: "#2c3f8a", sun: 0x9db4ff, sunI: 1.1, sunPos: [-6, 10, 4], hemi: [0x5a6fd8, 0x2a2240, 0.6], fog: "#22306b", fogD: [25, 100], clouds: 0.25, grade: [0.86, 0.92, 1.12] },
  day_in: { top: "#6fb0e8", bottom: "#cfe6f5", sun: 0xfff1dc, sunI: 1.3, sunPos: [4, 8, 6], hemi: [0xfff4e6, 0x6b5a48, 0.8], fog: "#d9d2c4", fogD: [20, 60], clouds: 0, grade: [1.03, 1.0, 0.96] },
  ship: { top: "#05060f", bottom: "#101634", sun: 0xe8f0ff, sunI: 1.4, sunPos: [3, 8, 5], hemi: [0xd8e4ff, 0x2a3050, 0.75], fog: "#0b1024", fogD: [25, 80], clouds: 0, stars: 1, grade: [0.97, 1.0, 1.06] },
  space: { top: "#020308", bottom: "#070a1c", sun: 0xffffff, sunI: 2.4, sunPos: [10, 6, 8], hemi: [0x8090c0, 0x101020, 0.35], fog: "#000000", fogD: [400, 900], clouds: 0, stars: 1, grade: [1.0, 1.0, 1.04] },
  fog: { top: "#2a3550", bottom: "#5d6c86", sun: 0xc8d4f0, sunI: 0.9, sunPos: [4, 10, 6], hemi: [0x9aa8c8, 0x3a3a40, 0.85], fog: "#55627a", fogD: [6, 42], clouds: 0.2, sat: 0.9, grade: [0.94, 0.98, 1.06] },
  inside: { top: "#2a1a14", bottom: "#4a2c1e", sun: 0xffc98a, sunI: 0.9, sunPos: [3, 6, 4], hemi: [0xffd9a8, 0x3a2418, 0.55], fog: "#2a1a14", fogD: [12, 40], clouds: 0, grade: [1.06, 0.98, 0.9] },
};

function makeSky() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: col("#1f6fd1") }, bottom: { value: col("#a9d4f2") }, clouds: { value: 1 }, stars: { value: 0 }, moon: { value: 0 } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform float clouds; uniform float stars; uniform float moon; varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ float y = clamp(vP.y * 1.6 + 0.1, 0., 1.); vec3 c = mix(bottom, top, y);
        vec2 q = vP.xz / max(vP.y + 0.25, 0.05) * 1.6; float cl = n(q) * 0.6 + n(q * 2.3) * 0.3 + n(q * 5.1) * 0.1;
        cl = smoothstep(0.58, 0.75, cl) * smoothstep(0.02, 0.25, vP.y) * clouds; c = mix(c, vec3(1.), cl * 0.92);
        float md = dot(vP, normalize(vec3(0.05, 0.42, -1.0)));
        c += vec3(1.0, 0.98, 0.9) * (smoothstep(0.9988, 0.9991, md) * 0.95 + pow(max(md, 0.), 600.) * 0.35) * moon;
        vec3 sp = floor(vP * 420.); float st = h(sp.xy + sp.z * 17.31); c += vec3(step(0.9975, st) * stars * (0.6 + 0.4 * h(sp.yz)));
        gl_FragColor = vec4(c, 1.); }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), m);
}

/* ---------- props ---------- */
const PROPS = {
  barrel(p, x, z) { cyl(0.32, 0.32, 0.8, "#8a5530", x, 0.4, z, p); cyl(0.335, 0.335, 0.06, "#3d3d3d", x, 0.62, z, p); cyl(0.335, 0.335, 0.06, "#3d3d3d", x, 0.18, z, p); },
  cactus(p, x, z, s = 1) { cyl(0.18 * s, 0.2 * s, 2 * s, "#4f8f45", x, s, z, p); for (const d of [-1, 1]) { cyl(0.12 * s, 0.12 * s, 0.7 * s, "#4f8f45", x + d * 0.38 * s, 1.15 * s + (d > 0 ? 0.2 : 0), z, p); cyl(0.1 * s, 0.1 * s, 0.38 * s, "#4f8f45", x + d * 0.22 * s, 0.85 * s + (d > 0 ? 0.2 : 0), z, p).rotation.z = Math.PI / 2; } },
  trough(p, x, z) { box(1.6, 0.5, 0.5, "#7a4b2a", x, 0.25, z, p); box(1.5, 0.05, 0.4, "#5fa7c9", x, 0.47, z, p); },
  table(p, x, z) {
    cyl(1.0, 1.0, 0.08, "#8a5530", x, 0.82, z, p, 40); cyl(0.12, 0.2, 0.8, "#5e3a22", x, 0.4, z, p);
    const r = rnd(9);
    for (let i = 0; i < 6; i++) { const c = mesh(new THREE.PlaneGeometry(0.12, 0.17), LM({ color: col("#f4efe2") }), x - 0.5 + r() * 1, 0.87, z - 0.3 + r() * 0.6, p, false); c.rotation.x = -Math.PI / 2; c.rotation.z = r() * 3; }
    for (let i = 0; i < 9; i++) cyl(0.05, 0.05, 0.03, ["#c9443a", "#2f5fa7", "#e9e4d8"][i % 3], x + 0.35 + (i % 3) * 0.11, 0.88 + Math.floor(i / 3) * 0.035, z + 0.25, p);
  },
  chair(p, x, z, rot = 0) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rot; p.add(g);
    box(0.5, 0.06, 0.5, "#6b4226", 0, 0.48, 0, g); box(0.5, 0.6, 0.06, "#6b4226", 0, 0.8, -0.24, g);
    for (const [a, b] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) box(0.05, 0.48, 0.05, "#4a2c18", a, 0.24, b, g); },
  lampHanging(p, x, y, z, color) { cyl(0.01, 0.01, 1.2, "#222", x, y + 0.6, z, p); cyl(0.12, 0.42, 0.28, color || "#3d6b47", x, y, z, p).castShadow = false;
    const l = new THREE.PointLight(0xffc27a, 2.4, 9, 1.6); l.position.set(x, y - 0.25, z); p.add(l); },
  bottles(p, x, z) { for (let i = 0; i < 9; i++) cyl(0.05, 0.06, 0.32, ["#3f6b3a", "#7a3b1f", "#c9a24a"][i % 3], x - 0.9 + i * 0.22, 1.25, z, p); },
  desk(p, x, z) { box(1.8, 0.08, 0.8, "#6b4226", x, 0.8, z, p); box(1.7, 0.78, 0.7, "#5e3a22", x, 0.39, z, p); },
  telegraph(p, x, z) { box(0.34, 0.12, 0.22, "#3a2a1c", x, 0.9, z, p); box(0.22, 0.03, 0.03, "#c9a24a", x, 0.98, z, p); },
};

/* ---------- sets (each around its own origin; sets sit far apart along x) ---------- */
function westernStreet(def, p) {
  const ground = mesh(new THREE.PlaneGeometry(60, 140), LM({ map: sandTex() }), 0, 0, -40, p, false);
  ground.rotation.x = -Math.PI / 2;
  const night = def.time === "night";
  const colors = ["#a8402f", "#3d63a8", "#8a5a36", "#b5823c", "#5b7f9e", "#9c3b3b", "#6d8a4d", "#c97a3a"];
  const signs = def.signs || ["SALOON", "FEED & LIVERY", "BARBER", "GENERAL STORE", "BANK", "HOTEL", "SHERIFF", "PHOTOGRAPHS"];
  const r = rnd(def.seed || 17);
  let k = 0;
  for (const side of [-1, 1]) for (let z = 8; z > -70; z -= 7.2) {
    const h = 4.4 + r() * 2.2, w = 6.6, d = 6;
    const color = colors[k % colors.length], sign = signs[k % signs.length]; k++;
    const front = LM({ map: facadeTex(color, sign, k * 13, night) });
    const sideM = LM({ map: canvasTex(256, 256, (g, W, H) => planks(g, W, H, shade(color, -0.15), true, k)) });
    // box faces: +x, -x, +y, -y, +z, -z: the street-facing side is +x on the left row, -x on the right row
    const faces = side < 0 ? [front, sideM, sideM, sideM, sideM, sideM] : [sideM, front, sideM, sideM, sideM, sideM];
    const b = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), faces);
    b.position.set(side * (5.2 + d / 2), h / 2, z); b.castShadow = b.receiveShadow = true; p.add(b);
    const px = side * 4.3;
    box(1.8, 0.18, w, "#7a4b2a", px, 0.09, z, p);
    box(2.0, 0.08, w + 0.2, shade(color, -0.25), px, 2.9, z, p).rotation.z = side * 0.12;
    for (const dz of [-w / 2 + 0.3, 0, w / 2 - 0.3]) box(0.14, 2.8, 0.14, "#6b4226", side * 3.55, 1.4, z + dz, p);
    if (r() < 0.6) PROPS.barrel(p, side * 3.4, z + 1.8);
    if (r() < 0.3) PROPS.trough(p, side * 3.2, z - 1.4);
  }
  const tops = [];
  for (let z = 6; z > -70; z -= 12) { box(0.18, 7, 0.18, "#5a3a22", 4.6, 3.5, z, p); box(1.4, 0.12, 0.12, "#5a3a22", 4.6, 6.6, z, p); tops.push(z); }
  const wireM = new THREE.LineBasicMaterial({ color: 0x1c1a19 });
  for (const dx of [-0.55, 0.55]) for (let i = 0; i + 1 < tops.length; i++) {
    const pts = []; for (let s = 0; s <= 12; s++) { const u = s / 12; pts.push(new THREE.Vector3(4.6 + dx, 6.6 - Math.sin(u * Math.PI) * 0.6, lerp(tops[i], tops[i + 1], u))); }
    p.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireM));
  }
  PROPS.cactus(p, -3.2, -60, 1.6); PROPS.cactus(p, 3.6, -66, 1.3);
  mesh(new THREE.PlaneGeometry(220, 40), new THREE.MeshBasicMaterial({ transparent: true, map: canvasTex(1024, 192, (g, w, h) => {
    const sh = [[60, 0.45], [260, 0.7], [520, 0.5], [760, 0.62], [930, 0.4]];
    for (const [x, hh] of sh) { g.fillStyle = night ? "#3a3f7a" : def.time === "sunset" ? "#c46a4a" : "#d98a5e"; g.beginPath(); g.moveTo(x - 140, h); g.lineTo(x - 90, h - h * hh); g.lineTo(x + 90, h - h * hh); g.lineTo(x + 140, h); g.fill();
      g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(x - 90, h - h * hh + 10, 180, 6); }
  }) }), 0, 14, -120, p, false);
}

function saloon(def, p) {
  const floor = mesh(new THREE.PlaneGeometry(14, 14), LM({ map: canvasTex(256, 256, (g, w, h) => planks(g, w, h, "#7a4b2a", false, 3), [5, 5]) }), 0, 0, 0, p, false);
  floor.rotation.x = -Math.PI / 2;
  const paper = LM({ map: wallpaperTex(def.wall || "#8e2a26") });
  mesh(new THREE.PlaneGeometry(14, 5), paper, 0, 2.5, -5, p, false);
  mesh(new THREE.PlaneGeometry(14, 5), paper, -5.5, 2.5, 0, p, false).rotation.y = Math.PI / 2;
  mesh(new THREE.PlaneGeometry(14, 5), paper, 5.5, 2.5, 0, p, false).rotation.y = -Math.PI / 2;
  box(14, 1.1, 0.1, "#5e3a22", 0, 0.55, -4.95, p); box(0.1, 1.1, 14, "#5e3a22", -5.45, 0.55, 0, p); box(0.1, 1.1, 14, "#5e3a22", 5.45, 0.55, 0, p);
  for (const x of [-3.2, 3.2]) { const w = box(1.4, 1.8, 0.05, "#2b3d82", x, 2.5, -4.93, p); w.material.emissive = col("#1b2a66"); box(1.5, 0.1, 0.1, "#5e3a22", x, 1.55, -4.9, p); box(1.5, 0.1, 0.1, "#5e3a22", x, 3.45, -4.9, p); }
  box(5, 1.1, 0.7, "#6b4226", 0, 0.55, -3.9, p); PROPS.bottles(p, 0, -4.7); box(5.2, 0.08, 0.3, "#5e3a22", 0, 1.08, -4.75, p);
  PROPS.table(p, 0, 0); PROPS.chair(p, -1.2, 0.2, Math.PI / 2); PROPS.chair(p, 1.2, -0.3, -Math.PI / 2); PROPS.chair(p, 0, -1.2, 0);
  PROPS.lampHanging(p, 0, 2.6, 0, "#3d6b47");
}

function office(def, p) {
  const floor = mesh(new THREE.PlaneGeometry(12, 12), LM({ map: canvasTex(256, 256, (g, w, h) => planks(g, w, h, "#6b4a32", false, 7), [4, 4]) }), 0, 0, 0, p, false);
  floor.rotation.x = -Math.PI / 2;
  const wall = LM({ map: canvasTex(256, 256, (g, w, h) => planks(g, w, h, def.wall || "#2f6b5c", false, 11), [6, 2]) });
  mesh(new THREE.PlaneGeometry(12, 5), wall, 0, 2.5, -4, p, false);
  mesh(new THREE.PlaneGeometry(12, 5), wall, -4.5, 2.5, 0, p, false).rotation.y = Math.PI / 2;
  const night = def.time === "night";
  const outside = canvasTex(256, 256, (g, w, h) => { const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, night ? "#1b2a66" : "#5fa3e0"); grd.addColorStop(1, night ? "#2c3f8a" : "#f2d39a"); g.fillStyle = grd; g.fillRect(0, 0, w, h);
    g.fillStyle = night ? "#2a2f5a" : "#d98a5e"; g.fillRect(0, h * 0.7, w, h * 0.3); g.fillStyle = "#b5823c"; g.fillRect(20, h * 0.45, 60, h * 0.3); g.fillRect(170, h * 0.4, 70, h * 0.35); });
  for (const x of [-1.6, 1.6]) {
    mesh(new THREE.CircleGeometry(0.85, 40), new THREE.MeshBasicMaterial({ map: outside }), x, 2.4, -3.97, p, false);
    mesh(new THREE.TorusGeometry(0.88, 0.12, 12, 40), mat("#8a5530"), x, 2.4, -3.95, p);
  }
  mesh(new THREE.PlaneGeometry(0.6, 0.8), LM({ map: canvasTex(192, 256, (g, w, h) => { g.fillStyle = "#e8c97a"; g.fillRect(0, 0, w, h); g.fillStyle = "#5a3a1a"; g.font = "bold 34px Georgia"; g.textAlign = "center"; g.fillText("WANTED", w / 2, 44);
    g.beginPath(); g.arc(w / 2, 120, 44, 0, 7); g.fillStyle = "#f6ecd8"; g.fill(); g.lineWidth = 5; g.strokeStyle = "#2a1a10"; g.stroke(); g.font = "bold 26px Georgia"; g.fillStyle = "#5a3a1a"; g.fillText("$500", w / 2, 220); }) }), 3.2, 2.4, -3.97, p, false);
  PROPS.desk(p, 0, -2.6); PROPS.telegraph(p, 0.3, -2.6);
  const lamp = new THREE.PointLight(0xffc27a, 1.6, 8, 1.6); lamp.position.set(-0.6, 1.6, -2.2); p.add(lamp);
  cyl(0.08, 0.1, 0.3, "#c9a24a", -0.6, 1.0, -2.6, p);
}

/* everyday places: a home or office room, a modern street, a shop, a hall (airport, station, school corridor) */
function floorAndWalls(p, floorKind, floorColor, wallTexture, w, d) {
  const fl = mesh(new THREE.PlaneGeometry(w, d), LM({ map: floorKind === "tiles"
    ? canvasTex(256, 256, (g, W, H) => { g.fillStyle = floorColor; g.fillRect(0, 0, W, H); g.fillStyle = shade(floorColor, -0.07); g.fillRect(0, 0, W / 2, H / 2); g.fillRect(W / 2, H / 2, W / 2, H / 2); g.strokeStyle = shade(floorColor, -0.25); g.lineWidth = 3; g.strokeRect(0, 0, W, H); }, [w / 2, d / 2])
    : canvasTex(256, 256, (g, W, H) => planks(g, W, H, floorColor, false, 5), [w / 3, d / 3]) }), 0, 0, 0, p, false);
  fl.rotation.x = -Math.PI / 2;
  const wall = LM({ map: wallTexture });
  mesh(new THREE.PlaneGeometry(w, 5), wall, 0, 2.5, -d / 2 + 1, p, false);
  mesh(new THREE.PlaneGeometry(d, 5), wall, -w / 2, 2.5, 0, p, false).rotation.y = Math.PI / 2;
  mesh(new THREE.PlaneGeometry(d, 5), wall, w / 2, 2.5, 0, p, false).rotation.y = -Math.PI / 2;
}

function windowOut(p, x, y, z, w, h, night) {
  mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: canvasTex(256, 256, (g, W, H) => {
    const grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, night ? "#1b2a66" : "#6fb0e8"); grd.addColorStop(1, night ? "#3a3f7a" : "#cfe6f5"); g.fillStyle = grd; g.fillRect(0, 0, W, H);
    const r = rnd(x * 10 + 3); for (let i = 0; i < 9; i++) { const bw = 20 + r() * 40, bh = 60 + r() * 120; g.fillStyle = night ? "#262b55" : "#8e9cb0"; g.fillRect(i * 30, H - bh, bw, bh);
      if (night) { g.fillStyle = "#f6d77a"; for (let k = 0; k < 6; k++) g.fillRect(i * 30 + 4 + r() * (bw - 8), H - bh + 6 + r() * (bh - 12), 5, 6); } } }) }), x, y, z, p, false);
  for (const [bx, by, bw, bh] of [[0, h / 2, w + 0.16, 0.1], [0, -h / 2, w + 0.16, 0.1], [-w / 2, 0, 0.1, h], [w / 2, 0, 0.1, h], [0, 0, 0.06, h]]) box(bw, bh, 0.1, "#f2ece0", x + bx, y + by, z + 0.03, p);
}

function room(def, p) {
  const night = def.time === "night";
  floorAndWalls(p, "wood", def.floor || "#9c6b45", def.wall === "bricks" ? canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#b5583f"; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 32) for (let x = (y / 32) % 2 ? -32 : 0; x < w; x += 64) { g.fillStyle = shade("#b5583f", ((x * 7 + y) % 5 - 2) * 0.04); g.fillRect(x + 2, y + 2, 60, 28); } }, [6, 3]) : wallpaperTex(def.wall || "#3e7c6c"), 14, 12);
  box(14, 0.9, 0.1, "#6b4226", 0, 0.45, -4.95, p);
  windowOut(p, 1.6, 2.4, -4.96, 1.8, 1.4, night);
  const rug = mesh(new THREE.CircleGeometry(1.5, 40), mat(def.rug || "#b04a3a"), 0, 0.01, 0, p, false); rug.rotation.x = -Math.PI / 2;
  if (def.furniture !== "none") { PROPS.desk(p, -2.4, -3.6); box(1.2, 1.9, 0.4, "#7a4b2a", 3.6, 0.95, -4.6, p); PROPS.bottles(p, 3.6, -4.5); }
  PROPS.lampHanging(p, 0, 2.9, -1, "#e0b33d");
}

function modernStreet(def, p) {
  const night = def.time === "night";
  const road = mesh(new THREE.PlaneGeometry(60, 140), LM({ map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#55565c"; g.fillRect(0, 0, w, h); const r = rnd(4); for (let i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.08)"; g.fillRect(r() * w, r() * h, 3, 3); } }, [10, 24]) }), 0, 0, -40, p, false);
  road.rotation.x = -Math.PI / 2;
  for (let z = 6; z > -70; z -= 4) box(0.2, 0.02, 1.8, "#e9e4d8", 0, 0.01, z, p);
  const colors = ["#e0a458", "#7fb3c9", "#d9826a", "#9cc08a", "#c9b38f", "#8f9cc9", "#e0c060", "#c98fb3"];
  const signs = def.signs || ["CAFE", "BAKERY", "MINI MART", "BOOKS", "PHARMACY", "BARBER", "HOTEL", "BANK"];
  const r = rnd(def.seed || 5);
  let k = 0;
  for (const side of [-1, 1]) for (let z = 8; z > -70; z -= 7.2) {
    const h = 6 + r() * 5, w = 6.6, d = 6, color = colors[k % colors.length], sign = signs[k % signs.length]; k++;
    const front = LM({ map: canvasTex(512, 640, (g, W, H) => { g.fillStyle = color; g.fillRect(0, 0, W, H);
      for (let y = 40; y < H - 240; y += 120) for (const x of [50, 200, 350]) { g.fillStyle = night ? "#f2c66d" : "#7aa8cc"; g.fillRect(x, y, 110, 80); g.strokeStyle = OUT; g.lineWidth = 4; g.strokeRect(x, y, 110, 80); }
      g.fillStyle = "#2c2f33"; g.fillRect(0, H - 220, W, 40); g.fillStyle = "#ffd34d"; g.font = "bold 34px Arial Black, Arial"; g.textAlign = "center"; g.fillText(sign, W / 2, H - 188);
      g.fillStyle = night ? "#f2c66d" : "#9fd1e6"; g.fillRect(30, H - 170, 300, 150); g.fillStyle = "#3a2618"; g.fillRect(360, H - 170, 110, 170); g.strokeStyle = OUT; g.strokeRect(30, H - 170, 300, 150); }) });
    const sideM = mat(shade(color, -0.2));
    const faces = side < 0 ? [front, sideM, sideM, sideM, sideM, sideM] : [sideM, front, sideM, sideM, sideM, sideM];
    const b = new THREE.Mesh(new THREE.BoxGeometry(d, h, w), faces); b.position.set(side * (5.6 + d / 2), h / 2, z); b.castShadow = b.receiveShadow = true; p.add(b);
    box(2.4, 0.16, w, "#9a9aa0", side * 4.4, 0.08, z, p);
    if (r() < 0.5) { cyl(0.05, 0.05, 3.2, "#2c2f33", side * 3.4, 1.6, z + 2, p); const l = cyl(0.25, 0.12, 0.2, "#2c2f33", side * 3.4, 3.2, z + 2, p); }
    if (r() < 0.3) PROPS.cactus(p, side * 4.2, z - 2, 0.5);
  }
}

function shop(def, p) {
  floorAndWalls(p, "tiles", "#d8d2c4", wallpaperTex(def.wall || "#e0c060"), 14, 12);
  box(4.2, 1.05, 0.8, "#7fb3c9", -0.6, 0.52, -2.2, p); box(4.3, 0.06, 0.9, "#f2ece0", -0.6, 1.07, -2.2, p);
  box(0.5, 0.35, 0.4, "#2c2f33", 0.6, 1.27, -2.2, p);
  for (const x of [-4, -1.4, 1.2, 3.8]) { box(2.2, 2.2, 0.5, "#e9e4d8", x, 1.1, -4.6, p); const r = rnd(x * 7 + 11);
    for (let s = 0; s < 4; s++) for (let i = 0; i < 7; i++) box(0.22, 0.3, 0.3, ["#c9443a", "#e0b33d", "#3f7fbf", "#5aa56a", "#d9826a"][(s + i + Math.floor(x)) % 5], x - 0.9 + i * 0.3, 0.35 + s * 0.52, -4.4, p); }
  windowOut(p, 4.4, 2.2, -5, 1.6, 1.6, def.time === "night");
  PROPS.lampHanging(p, -0.6, 3.0, -1.5, "#2c2f33");
}

function hall(def, p) {
  floorAndWalls(p, "tiles", "#cfcac0", canvasTex(256, 256, (g, w, h) => { g.fillStyle = def.wall || "#e6e1d6"; g.fillRect(0, 0, w, h); g.fillStyle = "#b8b2a6"; g.fillRect(0, h - 40, w, 40); }, [8, 1]), 24, 14);
  for (let x = -10; x <= 10; x += 4) box(0.5, 5, 0.5, "#b8b2a6", x, 2.5, -5.6, p);
  windowOut(p, 0, 2.6, -5.95, 16, 3, def.time === "night");
  box(6, 0.5, 1.1, "#6d7177", 1.5, 0.25, -2.4, p); box(5.9, 0.06, 0.9, "#2c2f33", 1.5, 0.52, -2.4, p);
  for (let i = 0; i < 6; i++) box(0.45, 0.55, 0.25, ["#c9443a", "#3f7fbf", "#e0b33d", "#2f6b4f", "#7d4ea3", "#d9826a"][i], -0.8 + i * 0.9, 0.82, -2.4, p);
  for (let i = 0; i < 5; i++) { PROPS.chair(p, -6 + i * 0.7, 0.8, Math.PI); }
  mesh(new THREE.PlaneGeometry(2.2, 0.5), new THREE.MeshBasicMaterial({ map: canvasTex(512, 128, (g, w, h) => { g.fillStyle = "#2c2f33"; g.fillRect(0, 0, w, h); g.fillStyle = "#ffd34d"; g.font = "bold 60px Arial Black, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(def.sign || "BAGGAGE 3", w / 2, h / 2 + 4); }) }), 1.5, 3.6, -5.5, p, false);
}

/* space: inside a spaceship, a mission control room, and out in space */
function metalTex(color, rx, ry) {
  return canvasTex(256, 256, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h);
    g.strokeStyle = shade(color, -0.3); g.lineWidth = 3; g.strokeRect(4, 4, w - 8, h - 8); g.strokeRect(4, 4, w / 2 - 4, h - 8);
    g.fillStyle = shade(color, 0.25); for (const [x, y] of [[14, 14], [w - 14, 14], [14, h - 14], [w - 14, h - 14], [w / 2, 14], [w / 2, h - 14]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
    g.fillStyle = "rgba(255,255,255,0.06)"; g.fillRect(8, 8, w / 2 - 12, 40); }, [rx, ry]);
}

function earthTex() {
  return canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = "#2f6fd1"; g.fillRect(0, 0, w, h);
    const r = rnd(77);
    for (let i = 0; i < 26; i++) { g.fillStyle = r() < 0.75 ? "#4f9a54" : "#c9a86a"; g.beginPath(); g.ellipse(r() * w, h * 0.2 + r() * h * 0.6, 40 + r() * 90, 25 + r() * 60, r() * 3, 0, 7); g.fill(); }
    g.fillStyle = "rgba(255,255,255,0.85)"; for (let i = 0; i < 60; i++) { g.beginPath(); g.ellipse(r() * w, r() * h, 20 + r() * 70, 6 + r() * 14, 0, 0, 7); g.fill(); }
    g.fillStyle = "#f4f8ff"; g.fillRect(0, 0, w, 26); g.fillRect(0, h - 26, w, 26);
  });
}

function spaceWindow(p, x, y, z, r, rotY) {
  const grp = new THREE.Group(); grp.position.set(x, y, z); grp.rotation.y = rotY || 0; p.add(grp);
  const view = canvasTex(512, 512, (g, w, h) => { g.fillStyle = "#03040c"; g.fillRect(0, 0, w, h); const rr = rnd(x * 13 + 5);
    for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${0.4 + rr() * 0.6})`; g.fillRect(rr() * w, rr() * h, 2, 2); }
    const grd = g.createRadialGradient(w * 0.45, h * 1.25, h * 0.4, w * 0.45, h * 1.25, h * 0.9); grd.addColorStop(0, "#3d86e0"); grd.addColorStop(0.9, "#2f6fd1"); grd.addColorStop(1, "rgba(120,180,255,0)");
    g.fillStyle = grd; g.beginPath(); g.arc(w * 0.45, h * 1.25, h * 0.9, 0, 7); g.fill();
    g.fillStyle = "rgba(79,154,84,0.9)"; g.beginPath(); g.ellipse(w * 0.35, h * 0.62, 90, 40, 0.3, 0, 7); g.fill(); });
  mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ map: view }), 0, 0, 0, grp, false);
  mesh(new THREE.TorusGeometry(r + 0.05, 0.1, 12, 48), mat("#c9ced6"), 0, 0, 0.02, grp);
}

function toilet(p, x, z) {
  cyl(0.24, 0.2, 0.42, "#f4f6f8", x, 0.21, z, p); cyl(0.27, 0.27, 0.06, "#e9edf2", x, 0.45, z + 0.04, p);
  box(0.46, 0.5, 0.18, "#f4f6f8", x, 0.7, z - 0.26, p); box(0.12, 0.05, 0.05, "#c9ced6", x + 0.12, 0.92, z - 0.17, p);
  box(0.08, 0.08, 1.4, "#3a3f4a", x - 0.3, 0.3, z - 0.9, p);   // the vent hose out of the hull
}

function spaceship(def, p) {
  const fl = mesh(new THREE.PlaneGeometry(14, 12), LM({ map: canvasTex(256, 256, (g, w, h) => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? "#1d1f24" : "#f2f4f7"; g.fillRect(x * 64, y * 64, 64, 64); } }, [7, 6]) }), 0, 0, 0, p, false);
  fl.rotation.x = -Math.PI / 2;
  const wall = LM({ map: metalTex(def.wall || "#3a4256", 6, 3) });
  mesh(new THREE.PlaneGeometry(14, 5), wall, 0, 2.5, -4, p, false);
  mesh(new THREE.PlaneGeometry(12, 5), wall, -4.5, 2.5, 1, p, false).rotation.y = Math.PI / 2;
  mesh(new THREE.PlaneGeometry(12, 5), wall, 4.5, 2.5, 1, p, false).rotation.y = -Math.PI / 2;
  mesh(new THREE.PlaneGeometry(14, 12), LM({ map: metalTex("#2a3040", 6, 5) }), 0, 4.2, 1, p, false).rotation.x = Math.PI / 2;
  spaceWindow(p, -1.8, 2.4, -3.95, 0.8); spaceWindow(p, 1.8, 2.4, -3.95, 0.8);
  box(14, 0.12, 0.1, "#f08a3a", 0, 1.3, -3.94, p);
  if (def.toilet !== false) toilet(p, 2.6, -3.2);
  for (const x of [-3.6, -2.8]) box(0.6, 1.8, 0.5, ["#f0c23a", "#3f7fbf"][x < -3 ? 0 : 1], x, 0.9, -3.7, p);
  if (def.signs && def.signs[0]) mesh(new THREE.PlaneGeometry(1.6, 0.6), new THREE.MeshBasicMaterial({ map: canvasTex(512, 192, (g, w, h) => { g.fillStyle = "#1d1f24"; g.fillRect(0, 0, w, h); g.fillStyle = "#ff4d4d"; g.font = "bold 64px Arial Black, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(def.signs[0], w / 2, h / 2 + 4); }) }), 0, 3.2, -3.94, p, false);
  for (const x of [-2, 2]) { const l = new THREE.PointLight(0xdfe8ff, 1.2, 9, 1.6); l.position.set(x, 3.8, 0); p.add(l); }
}

function control(def, p) {
  const fl = mesh(new THREE.PlaneGeometry(16, 12), LM({ map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#2a2f5a"; g.fillRect(0, 0, w, h); g.strokeStyle = "#3a4078"; g.lineWidth = 3; g.strokeRect(0, 0, w, h); }, [8, 6]) }), 0, 0, 0, p, false);
  fl.rotation.x = -Math.PI / 2;
  mesh(new THREE.PlaneGeometry(16, 6), LM({ map: metalTex("#232845", 8, 3) }), 0, 3, -5, p, false);
  const text = (def.signs && def.signs[0]) || "NO GO";
  const scr = canvasTex(1024, 512, (g, w, h) => { g.fillStyle = "#0b1030"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#2b6ad1"; g.lineWidth = 3; for (let x = 0; x < w; x += 64) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    g.fillStyle = "#3d6b47"; for (const [x, y, rx, ry] of [[200, 200, 120, 70], [480, 180, 90, 110], [760, 230, 140, 80]]) { g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); }
    g.strokeStyle = "#ffd34d"; g.lineWidth = 5; g.beginPath(); g.moveTo(40, 380); g.bezierCurveTo(300, 120, 600, 420, 980, 160); g.stroke();
    g.fillStyle = "rgba(180,20,30,0.82)"; g.fillRect(180, 170, 664, 170); g.fillStyle = "#ffffff"; g.font = "bold 110px Arial Black, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, w / 2, 262); });
  mesh(new THREE.PlaneGeometry(7, 3.5), new THREE.MeshBasicMaterial({ map: scr }), 0, 3.2, -4.95, p, false);
  for (const z of [-2.2, -0.4]) for (const x of [-2.4, 0, 2.4]) { box(2.0, 0.85, 0.7, "#3a4058", x, 0.42, z, p); const sc = box(0.8, 0.45, 0.05, "#5fa3e0", x, 1.1, z - 0.15, p); sc.material.emissive = col("#1b3a66"); }
  for (const x of [-3, 3]) { const l = new THREE.PointLight(0xaab8ff, 1.3, 10, 1.6); l.position.set(x, 3.5, 1); p.add(l); }
}

function outerSpace(def, p) {
  const earth = mesh(new THREE.SphereGeometry(9, 48, 32), LM({ map: earthTex() }), -6, -6, -26, p, false);
  earth.rotation.z = 0.3;
  mesh(new THREE.SphereGeometry(9.4, 48, 32), new THREE.MeshBasicMaterial({ color: col("#6fb3ff"), transparent: true, opacity: 0.18 }), -6, -6, -26, p, false);
  // the ship: a long hull with rings, windows and solar panels
  const ship = new THREE.Group(); ship.position.set(0, 1.8, -6); ship.rotation.set(0.1, 0.6, 0.15); p.add(ship);
  const hull = mesh(new THREE.CylinderGeometry(0.45, 0.45, 4.2, 24), LM({ map: canvasTex(256, 512, (g, w, h) => { g.fillStyle = "#3a3f4a"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#f08a3a"; g.fillRect(0, h * 0.62, w, 18); g.fillStyle = "#ffd36a"; for (let y = 60; y < h * 0.58; y += 46) for (let x = 20; x < w; x += 64) g.fillRect(x, y, 26, 18); }) }), 0, 0, 0, ship);
  hull.rotation.z = Math.PI / 2;
  cyl(0.45, 0.2, 0.7, "#c9ced6", 2.45, 0, 0, ship).rotation.z = -Math.PI / 2;
  cyl(0.5, 0.5, 0.3, "#2a2f38", -2.2, 0, 0, ship).rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) { box(0.06, 0.06, 1.2, "#8d939b", -0.6, 0, s * 0.9, ship); const pan = mesh(new THREE.CircleGeometry(0.6, 6), LM({ color: col("#2f5fa7"), side: THREE.DoubleSide }), -0.6, 0, s * 1.7, ship); pan.rotation.x = Math.PI / 2; }
  const glow = new THREE.PointLight(0x8fb6ff, 1.2, 8, 2); glow.position.set(-2.8, 0, 0); ship.add(glow);
  S3D.ship = ship;
  // a cloud of tiny ice crystals glittering beside the ship (shown when a shot asks for "sparkles")
  const n = 900, pos = new Float32Array(n * 3), r = rnd(5);
  for (let i = 0; i < n; i++) { pos[i * 3] = -3.5 - r() * 3 + (r() - 0.5); pos[i * 3 + 1] = 1.6 + (r() - 0.5) * 1.6; pos[i * 3 + 2] = -5.4 + (r() - 0.5) * 2.2; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  const sparks = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 0.05, transparent: true, opacity: 0.95, depthWrite: false }));
  sparks.visible = false; p.add(sparks); S3D.sparks = sparks;
}

function dirtTex(base) {
  return canvasTex(512, 512, (g, w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); const r = rnd(8);
    for (let i = 0; i < 2400; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,230,190,0.08)" : "rgba(30,20,10,0.12)"; g.fillRect(r() * w, r() * h, 2 + r() * 5, 2 + r() * 3); }
    for (let i = 0; i < 70; i++) { g.fillStyle = "rgba(90,70,50,0.5)"; g.beginPath(); g.ellipse(r() * w, r() * h, 3 + r() * 6, 2 + r() * 4, 0, 0, 7); g.fill(); } }, [10, 18]);
}

function flameMesh(p, x, y, z, s) {
  const grp = new THREE.Group(); grp.position.set(x, y, z); p.add(grp);
  for (const [c, sc, o] of [["#ff7a1a", 1, 0.9], ["#ffc43a", 0.62, 1], ["#fff2b0", 0.32, 1]]) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(0.22 * s * sc, 0.7 * s * sc, 10), new THREE.MeshBasicMaterial({ color: col(c), transparent: true, opacity: o }));
    m.position.y = 0.3 * s * sc; grp.add(m);
  }
  const l = new THREE.PointLight(0xff9a40, 2.2 * s, 7 * s, 1.6); l.position.y = 0.6 * s; grp.add(l);
  (S3D.fires = S3D.fires || []).push({ grp, l, base: 2.2 * s, seed: x * 3 + z });
  return grp;
}

function campfire(p, x, z) {
  for (let i = 0; i < 5; i++) { const lg = cyl(0.06, 0.06, 0.7, "#5a3a22", x, 0.08, z, p); lg.rotation.z = Math.PI / 2; lg.rotation.y = i * 1.2; }
  for (let i = 0; i < 9; i++) { const st = mesh(new THREE.SphereGeometry(0.09, 8, 6), mat("#6d6a66"), x + Math.cos(i * 0.7) * 0.5, 0.05, z + Math.sin(i * 0.7) * 0.5, p); st.scale.y = 0.6; }
  flameMesh(p, x, 0.05, z, 1);
}

function banner(p, x, z, crest) {
  box(0.06, 4.2, 0.06, "#2a1a10", x, 2.1, z, p);
  mesh(new THREE.PlaneGeometry(0.6, 2.2), LM({ side: THREE.DoubleSide, map: canvasTex(128, 448, (g, w, h) => { g.fillStyle = crest ? "#f2ede2" : "#1d1d22"; g.fillRect(0, 0, w, h);
    g.strokeStyle = crest ? "#1d1d22" : "#f2ede2"; g.lineWidth = 8; g.beginPath(); g.arc(w / 2, 90, 34, 0, 7); g.stroke(); g.beginPath(); g.arc(w / 2, 90, 14, 0, 7); g.stroke(); }) }), x + 0.33, 3.0, z, p, false);
}

function tentCone(p, x, z, s, color) {
  const t = mesh(new THREE.ConeGeometry(1.6 * s, 2.0 * s, 4), mat(color || "#d9c9a3"), x, 1.0 * s, z, p); t.rotation.y = Math.PI / 4;
  box(0.5 * s, 1.0 * s, 0.05, "#3a2a1c", x, 0.5 * s, z + 1.13 * s, p);
}

function camp(def, p) {
  const g0 = mesh(new THREE.PlaneGeometry(90, 160), LM({ map: dirtTex("#4a4540") }), 0, 0, -50, p, false); g0.rotation.x = -Math.PI / 2;
  for (const [x, z, sx] of [[-26, -60, 22], [24, -70, 26], [0, -95, 30]]) { const hm = mesh(new THREE.SphereGeometry(1, 24, 12), mat("#2f3f2a"), x, -2, z, p, false); hm.scale.set(sx, 9, sx * 0.6); }
  const r = rnd(def.seed || 9);
  for (let i = 0; i < 22; i++) { const x = (r() < 0.5 ? -1 : 1) * (4 + r() * 16), z = -4 - r() * 50; tentCone(p, x, z, 0.8 + r() * 0.5, ["#d9c9a3", "#c9b48a", "#a8957a"][i % 3]); }
  for (let i = 0; i < 12; i++) banner(p, (i % 2 ? -1 : 1) * (2.5 + r() * 6), -2 - i * 4.5, i % 3 !== 0);
  campfire(p, 1.2, -1.6);
  for (const [x, z] of [[-6, -14], [7, -22], [-3, -30], [9, -40]]) campfire(p, x, z);
  for (const [x, z] of [[-1.6, -2.6], [2.8, -1.0]]) { box(1.6, 0.1, 0.4, "#7a4b2a", x, 0.42, z, p); box(0.1, 0.4, 0.35, "#5a3a22", x - 0.7, 0.2, z, p); box(0.1, 0.4, 0.35, "#5a3a22", x + 0.7, 0.2, z, p); }
  for (const [x, z] of [[-3.2, -1.2], [3.6, -3.2], [-2.6, -4]]) { box(0.05, 2.0, 0.05, "#3a2a1c", x, 1.0, z, p); flameMesh(p, x, 2.0, z, 0.35); }
  PROPS.barrel(p, 3.2, -2.2); PROPS.barrel(p, -2.4, -3.4);
  for (let i = 0; i < 8; i++) { const hay = cyl(0.35, 0.35, 0.6, "#c9a24a", -4 + (i % 4) * 0.75, 0.3, -5.5 - Math.floor(i / 4) * 0.8, p); hay.rotation.z = Math.PI / 2; }
}

function tent(def, p) {
  const fl = mesh(new THREE.PlaneGeometry(12, 12), LM({ map: canvasTex(256, 256, (g, w, h) => planks(g, w, h, "#6b4a32", false, 4), [4, 4]) }), 0, 0, 0, p, false); fl.rotation.x = -Math.PI / 2;
  const rug = mesh(new THREE.PlaneGeometry(4.6, 3.4), LM({ map: canvasTex(512, 384, (g, w, h) => { g.fillStyle = "#a8282a"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "#e0b33d"; g.lineWidth = 6; g.strokeRect(14, 14, w - 28, h - 28); g.strokeStyle = "#1d2a5a"; g.lineWidth = 10; g.strokeRect(30, 30, w - 60, h - 60);
    g.fillStyle = "#1d2a5a"; g.beginPath(); g.ellipse(w / 2, h / 2, 120, 80, 0, 0, 7); g.fill(); g.fillStyle = "#e0b33d"; for (let i = 0; i < 8; i++) { g.beginPath(); g.ellipse(w / 2 + Math.cos(i * 0.785) * 60, h / 2 + Math.sin(i * 0.785) * 40, 18, 10, i * 0.785, 0, 7); g.fill(); } }) }), 0, 0.01, -0.4, p, false);
  rug.rotation.x = -Math.PI / 2;
  const cloth = LM({ color: col("#d8ccb4"), side: THREE.DoubleSide });
  for (const sd of [-1, 1]) mesh(new THREE.PlaneGeometry(10, 4.4), cloth, sd * 3.4, 2.2, -1, p, false).rotation.y = sd * Math.PI / 2;
  for (const sd of [-1, 1]) { const roof = box(4.1, 0.05, 10, "#d8ccb4", sd * 1.75, 5.05, -1, p); roof.rotation.z = -sd * 0.5; roof.castShadow = false; }
  const back = mesh(new THREE.PlaneGeometry(7, 5), cloth, 0, 2.5, -4.6, p, false);
  for (const x of [-3.3, 3.3]) for (const z of [-4.5, 2]) box(0.12, 4.4, 0.12, "#6b4226", x, 2.2, z, p);
  box(6.8, 0.12, 0.12, "#6b4226", 0, 4.4, -4.5, p);
  // an opening at the back with the night outside
  mesh(new THREE.PlaneGeometry(2.2, 1.6), new THREE.MeshBasicMaterial({ map: canvasTex(256, 192, (g, w, h) => { const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, "#26345e"); grd.addColorStop(1, "#5a6a96"); g.fillStyle = grd; g.fillRect(0, 0, w, h); g.fillStyle = "#2a3428"; g.fillRect(0, h * 0.72, w, h); g.fillStyle = "#fffbe8"; g.beginPath(); g.arc(w * 0.7, h * 0.3, 16, 0, 7); g.fill(); }) }), 0.6, 2.0, -4.58, p, false);
  box(1.6, 0.5, 0.7, "#5a3a22", -1.8, 0.25, -3.6, p); box(1.8, 0.08, 0.8, "#7a4b2a", -1.8, 0.52, -3.6, p);
  cyl(0.16, 0.12, 0.3, "#3a5a8a", -2.2, 0.7, -3.6, p); cyl(0.12, 0.1, 0.22, "#c9443a", -1.6, 0.66, -3.6, p);
  // an armour stand and a weapon rack
  box(0.5, 0.7, 0.3, "#a8282a", 2.4, 1.4, -4.1, p); mesh(new THREE.SphereGeometry(0.22, 12, 8), mat("#a8282a"), 2.4, 2.0, -4.1, p); box(0.06, 1.1, 0.06, "#3a2a1c", 2.4, 0.55, -4.1, p);
  for (let i = 0; i < 3; i++) box(0.04, 1.8, 0.04, "#8d939b", 1.3 + i * 0.25, 0.9, -4.3, p);
  for (const [x, z] of [[-2.8, -2.4], [2.8, -1.4]]) { cyl(0.16, 0.16, 0.3, "#e0b33d", x, 1.8, z, p).material.emissive = col("#7a4a10"); const l = new THREE.PointLight(0xffb060, 1.8, 7, 1.6); l.position.set(x, 1.8, z + 0.2); p.add(l); }
}

function cityWall(def, p) {
  const fl = mesh(new THREE.PlaneGeometry(200, 260), LM({ map: dirtTex("#3a4a32") }), 0, -6, -120, p, false); fl.rotation.x = -Math.PI / 2;
  const stone = canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#9c968a"; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 40) for (let x = (y / 40) % 2 ? -40 : 0; x < w; x += 80) { g.fillStyle = shade("#9c968a", ((x + y * 3) % 7 - 3) * 0.03); g.fillRect(x + 3, y + 3, 74, 34); } }, [4, 1]);
  const walk = mesh(new THREE.PlaneGeometry(16, 6), LM({ map: stone }), 0, 0, 0, p, false); walk.rotation.x = -Math.PI / 2;
  for (let x = -7; x <= 7; x += 2) box(1.2, 1.1, 0.5, "#a8a294", x, 0.55, -2.6, p, stone);
  box(16, 0.5, 0.5, "#a8a294", 0, 0.25, -2.6, p, stone);
  box(16, 7, 2, "#8a8478", 0, -3.6, -3.6, p, stone);
  // the enemy camp far below: little fires on the dark plain
  const n = 260, pos = new Float32Array(n * 3), r = rnd(3);
  for (let i = 0; i < n; i++) { pos[i * 3] = (r() - 0.5) * 120; pos[i * 3 + 1] = -5.6; pos[i * 3 + 2] = -30 - r() * 160; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  p.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffa040, size: 0.5, sizeAttenuation: true })));
  for (let i = 0; i < 30; i++) { const tr = mesh(new THREE.SphereGeometry(1.4, 10, 8), mat("#2f4a2a"), (r() - 0.5) * 90, -4.6, -20 - r() * 70, p, false); tr.scale.y = 0.8; }
}

function cityGate(def, p) {
  const stone = canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#7a7468"; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 40) for (let x = (y / 40) % 2 ? -40 : 0; x < w; x += 80) { g.fillStyle = shade("#7a7468", ((x + y * 3) % 7 - 3) * 0.04); g.fillRect(x + 3, y + 3, 74, 34); } }, [3, 3]);
  const fl = mesh(new THREE.PlaneGeometry(8, 12), LM({ map: stone }), 0, 0, 0, p, false); fl.rotation.x = -Math.PI / 2;
  for (const sd of [-1, 1]) box(0.6, 5, 12, "#7a7468", sd * 2.4, 2.5, 0, p, stone);
  box(5.4, 0.8, 12, "#6a645a", 0, 4.6, 0, p, stone);
  const door = box(3.6, 3.8, 0.25, "#4a2e1d", 0, 1.9, -4, p, canvasTex(256, 256, (g, w, h) => { planks(g, w, h, "#4a2e1d", false, 2); g.fillStyle = "#2a2a2a"; for (let y = 30; y < h; y += 50) for (let x = 20; x < w; x += 40) { g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); } g.fillRect(0, h * 0.3, w, 10); g.fillRect(0, h * 0.7, w, 10); }));
  for (const sd of [-1, 1]) { cyl(0.18, 0.14, 0.36, "#e0b33d", sd * 1.9, 2.6, -1.5, p).material.emissive = col("#8a5010"); const l = new THREE.PointLight(0xffb060, 1.8, 6, 1.6); l.position.set(sd * 1.7, 2.6, -1.2); p.add(l); }
}

const SETS = { western: westernStreet, saloon, office, room, street: modernStreet, shop, hall, spaceship, control, space: outerSpace,
               camp, tent, wall: cityWall, gate: cityGate };

/* ---------- characters: 2D, drawn every frame on their own canvas ---------- */
const CW = 768, CH = 1536, BODY_H = 2.5;   // the plane's height: the head's middle sits about 1.5 m up
const SKIN = "#f8efeb", SKIN_SH = "#e4d2cc";   // near white, the scene's lights tint it (style.json characters.skin)

function makeActor(id, look) {
  const cv = document.createElement("canvas"); cv.width = CW; cv.height = CH;
  const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 8;
  const m = LM({ map: tex, transparent: true, alphaTest: 0.04, side: THREE.DoubleSide });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(BODY_H * CW / CH, BODY_H), m);
  plane.geometry.translate(0, BODY_H / 2, 0);
  plane.castShadow = true;
  plane.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5 });
  return { id, look: Object.assign({ shirt: "#c9443a", pants: "#26304a", boots: "#3a2414", hat: null }, look || {}),
           cv, g: cv.getContext("2d"), tex, mesh: plane, seed: (id.charCodeAt(0) * 131 + id.length * 977) % 1000 };
}

function ink(g, lw) { g.lineWidth = lw; g.strokeStyle = OUT; g.lineJoin = g.lineCap = "round"; g.stroke(); }
function fillInk(g, fill, lw) { g.fillStyle = fill; g.fill(); ink(g, lw); }

function drawGun(g, x, y, s, angle) {
  g.save(); g.translate(x, y); g.rotate(angle); g.scale(s, s);
  g.beginPath(); g.roundRect(0, -14, 150, 22, 6); fillInk(g, "#8d939b", 7);
  g.beginPath(); g.roundRect(-30, -24, 60, 40, 10); fillInk(g, "#6d737a", 7);
  g.beginPath(); g.moveTo(-26, 10); g.lineTo(-58, 70); g.lineTo(-24, 78); g.lineTo(4, 16); g.closePath(); fillInk(g, "#f1ece0", 7);
  g.restore();
}

function drawFire(g, cx, top, bottom, t, wide) {
  const r = rnd(Math.floor(t * 14) + 3);
  for (let i = 0; i < 26; i++) {
    const x = cx + (r() - 0.5) * wide * 2, y = bottom - r() * (bottom - top) * 0.9, h = 120 + r() * 180;
    const grd = g.createLinearGradient(x, y, x, y - h); grd.addColorStop(0, "rgba(255,170,40,0.9)"); grd.addColorStop(1, "rgba(255,240,140,0)");
    g.fillStyle = grd; g.beginPath(); g.moveTo(x - 30, y); g.quadraticCurveTo(x - 10, y - h * 0.6, x + (r() - 0.5) * 30, y - h); g.quadraticCurveTo(x + 14, y - h * 0.5, x + 30, y); g.fill();
  }
}

/* face kinds: bored, smug, shock, scared, dizzy, tongue, happy, angry, sad, squint, zombie */
function drawFace(a, g, cx, hy, R, st) {
  const L = a.look, face = st.face || "bored", blink = st.blink;
  const ex = R * 0.34, ey = hy - R * 0.02;
  g.lineCap = "round";
  if (face === "zombie") {
    for (const s of [-1, 1]) {
      const x = cx + s * ex, rr = s < 0 ? 24 : 31, jx = Math.sin(st.t * 3 + s) * 3;
      g.beginPath(); g.arc(x, ey + (s < 0 ? 4 : 0), rr, 0, 7); fillInk(g, "#f4f1d8", 7);
      g.beginPath(); g.arc(x + jx + s * 6, ey + (s < 0 ? 10 : -8), 5, 0, 7); g.fillStyle = "#9a9a80"; g.fill();
      g.beginPath(); g.moveTo(x - 26, ey - rr - 10 + s * 6); g.lineTo(x + 24, ey - rr - 14 - s * 6); ink(g, 9);
    }
    const my = hy + R * 0.44, open = 0.55 + Math.max(st.mouth || 0, 0.25 + 0.2 * Math.sin(st.t * 5));
    g.beginPath(); g.moveTo(cx - 34, my - 6); g.lineTo(cx + 30, my - 14); g.lineTo(cx + 26, my + 18 * open); g.lineTo(cx - 30, my + 22 * open); g.closePath(); fillInk(g, "#3d1418", 7);
    g.fillStyle = "#efe8c8"; for (let k = 0; k < 4; k++) g.fillRect(cx - 26 + k * 14, my - 9 - k * 1.6, 9, 10);
    g.beginPath(); g.moveTo(cx - R * 0.55, hy - R * 0.62); g.lineTo(cx - R * 0.05, hy - R * 0.4); ink(g, 5);
    for (let k = 0; k < 4; k++) { const t2 = (k + 0.5) / 4, sx = cx - R * 0.55 + R * 0.5 * t2, sy = hy - R * 0.62 + R * 0.22 * t2; g.beginPath(); g.moveTo(sx - 5, sy - 12); g.lineTo(sx + 5, sy + 12); ink(g, 4); }
    return;
  }
  const eye = (s) => {
    const x = cx + s * ex;
    if (face === "dizzy") { g.beginPath(); for (let k = 0; k < 26; k++) { const a2 = k * 0.6, rr = k * 1.3; g.lineTo(x + Math.cos(a2) * rr, ey + Math.sin(a2) * rr); } ink(g, 6); return; }
    if (face === "happy" || (face === "tongue" && s < 0) || blink > 0.6) {
      g.beginPath(); if (face === "happy" || face === "tongue") { g.moveTo(x - 26, ey + 6); g.quadraticCurveTo(x, ey - 22, x + 26, ey + 6); } else { g.moveTo(x - 24, ey); g.lineTo(x + 24, ey); } ink(g, 10); return; }
    if (face === "round") {
      g.beginPath(); g.arc(x, ey, 27, 0, 7); fillInk(g, "#ffffff", 7);
      g.beginPath(); g.arc(x + (st.look || 0) * 8 + s * 2, ey + 3, 10, 0, 7); g.fillStyle = OUT; g.fill(); return; }
    if (face === "shock" || face === "scared" || face === "tongue") {
      const rr = face === "shock" ? 40 : 32;
      g.beginPath(); g.arc(x, ey, rr, 0, 7); fillInk(g, face === "shock" ? "#ffe066" : "#ffffff", 8);
      g.beginPath(); g.arc(x, ey, rr * 0.55, 0, 7); fillInk(g, "#ffffff", 6);
      g.beginPath(); g.arc(x + (st.look || 0) * 6, ey, 9, 0, 7); g.fillStyle = OUT; g.fill(); return; }
    // the samples' eyes: a black dot under a heavy, straight upper lid
    g.beginPath(); g.ellipse(x + (st.look || 0) * 8, ey + 6, 13, 17, 0, 0, 7); g.fillStyle = OUT; g.fill();
    const lid = face === "squint" ? 0.75 : face === "smug" ? (s > 0 ? 0.62 : 0.4) : face === "angry" ? 0.55 : 0.45;
    g.fillStyle = L.skin || SKIN; g.fillRect(x - 30, ey - 34, 60, 34 * lid * 1.7);
    g.beginPath(); const ly = ey - 34 + 34 * lid * 1.7; const tilt = face === "sad" ? -s * 6 : face === "angry" ? s * 6 : 0;
    g.moveTo(x - 26, ly + tilt); g.lineTo(x + 26, ly - tilt); ink(g, 9);
  };
  eye(-1); eye(1);
  const by = ey - 62 - (face === "shock" || face === "scared" ? 18 : 0);
  for (const s of [-1, 1]) {
    const x = cx + s * ex; g.beginPath();
    if (face === "angry") { g.moveTo(x - s * 26, by - 8); g.lineTo(x + s * 22, by + 12); }
    else if (face === "sad" || face === "scared") { g.moveTo(x - s * 26, by + 10); g.lineTo(x + s * 22, by - 6); }
    else if (face === "smug" && s > 0) { g.moveTo(x - 22, by - 14); g.quadraticCurveTo(x, by - 24, x + 22, by - 10); }
    else { g.moveTo(x - 22, by); g.lineTo(x + 22, by - 2); }
    ink(g, 9);
  }
  const my = hy + R * 0.42, open = st.mouth;
  if (open > 0.1 || face === "shock" || face === "scared") {
    const h = face === "shock" ? 30 : 8 + open * 26;
    g.beginPath(); g.roundRect(cx - 26, my - h / 2, 52, h, 12); fillInk(g, "#5a1f22", 7);
    if (face === "shock" || face === "scared") { g.fillStyle = "#ffffff"; g.fillRect(cx - 20, my - h / 2 + 4, 40, 9); }
  } else {
    g.beginPath();
    if (face === "happy" || face === "tongue") { g.moveTo(cx - 34, my - 8); g.quadraticCurveTo(cx, my + 28, cx + 34, my - 8); }
    else if (face === "smug") { g.moveTo(cx - 24, my + 2); g.quadraticCurveTo(cx + 6, my + 10, cx + 30, my - 10); }
    else if (face === "sad" || face === "angry") { g.moveTo(cx - 24, my + 10); g.quadraticCurveTo(cx, my - 8, cx + 24, my + 10); }
    else { g.moveTo(cx - 20, my); g.lineTo(cx + 18, my + 2); }
    ink(g, 9);
    if (face === "tongue") { g.beginPath(); g.ellipse(cx + 4, my + 26, 18, 22, 0, 0, Math.PI); fillInk(g, "#e8737b", 6); }
  }
  if (L.goatee) { g.beginPath(); g.moveTo(cx - 12, hy + R * 0.62); g.lineTo(cx + 12, hy + R * 0.62); g.lineTo(cx, hy + R * 0.95); g.closePath(); g.fillStyle = OUT; g.fill(); }
  if (L.mustache) {
    g.beginPath(); const w2 = L.mustache === "big" ? 62 : 42;
    g.moveTo(cx, my - 22); g.bezierCurveTo(cx - w2 * 0.6, my - 40, cx - w2, my - 6, cx - w2 * 0.9, my - 2); g.quadraticCurveTo(cx - w2 * 0.4, my - 16, cx, my - 10);
    g.quadraticCurveTo(cx + w2 * 0.4, my - 16, cx + w2 * 0.9, my - 2); g.bezierCurveTo(cx + w2, my - 6, cx + w2 * 0.6, my - 40, cx, my - 22);
    g.fillStyle = OUT; g.fill(); }
  if (L.toothpick) { g.beginPath(); g.moveTo(cx - 20, my + 2); g.lineTo(cx - 110, my + 40); ink(g, 9); g.beginPath(); g.moveTo(cx - 22, my + 2); g.lineTo(cx - 108, my + 38); g.lineWidth = 4; g.strokeStyle = "#e8c66a"; g.stroke(); }
  if (face === "scared" || st.sweat) { g.beginPath(); g.moveTo(cx + R * 0.72, hy - R * 0.5); g.quadraticCurveTo(cx + R * 0.86, hy - R * 0.25, cx + R * 0.74, hy - R * 0.18); g.quadraticCurveTo(cx + R * 0.62, hy - R * 0.25, cx + R * 0.72, hy - R * 0.5); fillInk(g, "#8fd0ff", 4); }
  if (face === "dizzy") for (let i = 0; i < 3; i++) { const a2 = st.t * 4 + i * 2.1; g.save(); g.translate(cx + Math.cos(a2) * R * 0.9, hy - R * 1.05 + Math.sin(a2) * 18); g.fillStyle = "#ffd84d"; g.beginPath(); for (let k = 0; k < 10; k++) { const rr = k % 2 ? 10 : 24; g.lineTo(Math.cos(k * Math.PI / 5) * rr, Math.sin(k * Math.PI / 5) * rr); } g.fill(); g.lineWidth = 4; g.strokeStyle = OUT; g.stroke(); g.restore(); }
}

function drawHat(g, kind, cx, hy, R, color) {
  if (!kind) return;
  if (kind === "cowboy") {
    g.beginPath(); g.ellipse(cx, hy - R * 0.62, R * 1.55, R * 0.2, 0, 0, 7); fillInk(g, color || "#e9d9a8", 9);
    g.beginPath(); g.moveTo(cx - R * 0.72, hy - R * 0.62); g.quadraticCurveTo(cx - R * 0.8, hy - R * 1.35, cx - R * 0.3, hy - R * 1.3);
    g.quadraticCurveTo(cx, hy - R * 1.12, cx + R * 0.3, hy - R * 1.3); g.quadraticCurveTo(cx + R * 0.8, hy - R * 1.35, cx + R * 0.72, hy - R * 0.62); g.closePath(); fillInk(g, color || "#e9d9a8", 9);
    g.fillStyle = "#6b4226"; g.fillRect(cx - R * 0.72, hy - R * 0.8, R * 1.44, R * 0.14);
  } else if (kind === "black") {
    g.beginPath(); g.ellipse(cx, hy - R * 0.66, R * 1.45, R * 0.17, 0, 0, 7); fillInk(g, "#222226", 9);
    g.beginPath(); g.roundRect(cx - R * 0.66, hy - R * 1.35, R * 1.32, R * 0.7, [R * 0.25, R * 0.25, 4, 4]); fillInk(g, "#222226", 9);
    g.fillStyle = "#c9a24a"; g.fillRect(cx - R * 0.66, hy - R * 0.82, R * 1.32, R * 0.1);
  } else if (kind === "topknot") {
    g.beginPath(); g.arc(cx, hy, R * 1.0, Math.PI * 1.12, Math.PI * 1.88); g.closePath(); fillInk(g, "#1d1d22", 8);
    g.beginPath(); g.roundRect(cx - 22, hy - R * 1.32, 44, 40, 10); fillInk(g, "#1d1d22", 7); g.fillStyle = color || "#c9443a"; g.fillRect(cx - 24, hy - R * 1.08, 48, 9);
    g.beginPath(); g.moveTo(cx, hy - R * 1.32); g.lineTo(cx + 6, hy - R * 1.52); ink(g, 5);
  } else if (kind === "official") {
    g.beginPath(); g.ellipse(cx, hy - R * 0.72, R * 1.3, R * 0.16, 0, 0, 7); fillInk(g, "#1d1d22", 8);
    g.beginPath(); g.roundRect(cx - R * 0.55, hy - R * 1.22, R * 1.1, R * 0.52, [R * 0.3, R * 0.3, 4, 4]); fillInk(g, color || "#c9443a", 8);
    g.beginPath(); g.moveTo(cx + 6, hy - R * 1.2); g.quadraticCurveTo(cx + 26, hy - R * 1.7, cx + 10, hy - R * 1.9); ink(g, 10); g.strokeStyle = "#4f9a54"; g.lineWidth = 5; g.stroke();
  } else if (kind === "kabuto") {
    g.beginPath(); g.arc(cx, hy - R * 0.25, R * 1.06, Math.PI, 2 * Math.PI); g.closePath(); fillInk(g, "#2a2a30", 9);
    for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(cx + sd * R * 0.95, hy - R * 0.3); g.lineTo(cx + sd * R * 1.45, hy + R * 0.1); g.lineTo(cx + sd * R * 1.2, hy + R * 0.2); g.lineTo(cx + sd * R * 0.9, hy - R * 0.05); g.closePath(); fillInk(g, "#2a2a30", 7); }
    g.strokeStyle = "#e0b33d"; g.lineWidth = 12; g.lineCap = "round";
    for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(cx + sd * 14, hy - R * 1.1); g.quadraticCurveTo(cx + sd * R * 0.9, hy - R * 1.6, cx + sd * R * 1.2, hy - R * 2.1); g.stroke();
      g.beginPath(); g.moveTo(cx + sd * R * 0.6, hy - R * 1.45); g.lineTo(cx + sd * R * 0.4, hy - R * 1.9); g.stroke(); }
    g.beginPath(); g.arc(cx, hy - R * 1.06, 16, 0, 7); fillInk(g, "#e0b33d", 5);
  } else if (kind === "cone") {
    g.beginPath(); g.ellipse(cx, hy - R * 0.7, R * 1.15, R * 0.14, 0, 0, 7); fillInk(g, "#eeeae2", 8);
    g.beginPath(); g.moveTo(cx - R * 0.7, hy - R * 0.72); g.lineTo(cx - R * 0.12, hy - R * 2.1); g.lineTo(cx + R * 0.12, hy - R * 2.1); g.lineTo(cx + R * 0.7, hy - R * 0.72); g.closePath(); fillInk(g, "#eeeae2", 8);
  } else if (kind === "visor") {
    g.beginPath(); g.ellipse(cx, hy - R * 0.6, R * 1.02, R * 0.28, 0, Math.PI, 2 * Math.PI); fillInk(g, "#3f8f4f", 8);
    g.fillStyle = "rgba(255,255,255,0.35)"; for (let i = -3; i <= 3; i++) g.fillRect(cx + i * R * 0.24, hy - R * 0.8, R * 0.08, R * 0.2);
  }
}

const FRONT_POSES = ["aim", "point", "up", "phone", "beer", "shrug", "sword", "hammer", "bomb"];

function drawActor(a, st) {
  const g = a.g, L = a.look;
  g.clearRect(0, 0, CW, CH);
  const u = CW / 512;
  g.save(); g.scale(u, u);
  const W = CW / u, H = CH / u, cx = W / 2;
  const R = L.head || 100;
  const fat = L.body === "fat" ? 1.3 : L.body === "thin" ? 0.85 : 1;
  const breath = st.breath * 2.5;
  if (st.fire) drawFire(g, cx, H * 0.1, H - 20, st.t, 150);
  const footY = H - 26, legH = L.legs || 300, hipY = footY - legH;
  const torsoH = 190, shoulderY = hipY - torsoH + breath, torsoW = 128 * fat;
  const hy = shoulderY - R * 0.86;

  const sw = Math.sin(st.walk) * 30;
  for (const s of [-1, 1]) {
    const hx = cx + s * torsoW * 0.22, fx = hx + (st.walk ? s * sw : s * (st.pose === "draw" ? 22 : 8));
    g.beginPath(); g.moveTo(hx, hipY - 10); g.lineTo(fx, footY - 26); g.lineWidth = 14; g.strokeStyle = L.pants; g.lineCap = "round"; g.stroke();
    g.beginPath(); g.moveTo(fx - 16, footY - 46); g.lineTo(fx - 14, footY - 8); g.lineTo(fx + s * 44, footY - 8); g.quadraticCurveTo(fx + s * 40, footY - 30, fx + 14, footY - 30); g.lineTo(fx + 14, footY - 46); g.closePath(); fillInk(g, L.boots, 6);
  }
  const arm = (side, pose, front) => {
    const sx = cx + side * torsoW * 0.44, sy = shoulderY + 34;
    let ex, ey, gun = false, hold = null;
    if (pose === "aim" && side === 1) { ex = sx + 190; ey = sy - 10; gun = true; }
    else if (pose === "sword" && side === 1) { ex = sx + 60; ey = sy - 150; hold = "sword"; }
    else if (pose === "hammer") { ex = cx + side * 26; ey = sy - 200; hold = side === 1 ? "hammer" : null; }
    else if (pose === "bomb" && side === 1) { ex = sx + 110; ey = sy + 20; hold = "bomb"; }
    else if (pose === "draw" && side === 1) { ex = sx + 40; ey = hipY - 20 + Math.sin(st.t * 30) * 6; }
    else if (pose === "point" && side === 1) { ex = sx + 170; ey = sy - 80; }
    else if (pose === "up") { ex = sx + side * 70; ey = sy - 180; }
    else if (pose === "beer" && side === -1) { ex = sx - 30; ey = sy + 90; hold = "beer"; }
    else if (pose === "phone" && side === 1) { ex = cx + 40; ey = sy + 70; hold = "phone"; }
    else if (pose === "shrug") { ex = sx + side * 90; ey = sy - 10; }
    else { ex = sx + side * 18 - (st.walk ? Math.sin(st.walk) * side * 22 : 0); ey = sy + 170; }
    if (front !== FRONT_POSES.includes(pose)) return;
    g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo((sx + ex) / 2 + side * 14, (sy + ey) / 2 + 10, ex, ey); g.lineWidth = 13; g.strokeStyle = L.sleeve || L.shirt; g.lineCap = "round"; g.stroke();
    if (gun) drawGun(g, ex - 10, ey, 1.0, 0.05);
    if (hold === "beer") { g.beginPath(); g.roundRect(ex - 30, ey - 70, 60, 80, 8); fillInk(g, "#f2c14e", 7); g.fillStyle = "#fffaf0"; g.fillRect(ex - 28, ey - 72, 56, 16); }
    if (hold === "sword") { g.save(); g.translate(ex, ey); g.rotate(-0.35); g.beginPath(); g.moveTo(-6, -10); g.lineTo(-10, -260); g.quadraticCurveTo(0, -290, 8, -270); g.lineTo(6, -10); g.closePath(); fillInk(g, "#e4e8ee", 6);
      g.fillStyle = "#c9a24a"; g.fillRect(-22, -14, 44, 10); g.fillStyle = OUT; g.fillRect(-7, -4, 14, 50); g.restore(); }
    if (hold === "hammer") { g.beginPath(); g.moveTo(ex - 10, ey); g.lineTo(ex - 10, ey - 150); ink(g, 12); g.strokeStyle = "#8a5530"; g.lineWidth = 7; g.stroke(); g.beginPath(); g.roundRect(ex - 80, ey - 210, 140, 70, 10); fillInk(g, "#5a5a62", 7); }
    if (hold === "bomb") { g.beginPath(); g.arc(ex + 10, ey - 30, 52, 0, 7); fillInk(g, "#1d1d22", 7); g.beginPath(); g.moveTo(ex + 10, ey - 82); g.quadraticCurveTo(ex + 30, ey - 110, ex + 46, ey - 104); ink(g, 6); g.fillStyle = "rgba(255,255,255,0.7)"; g.beginPath(); g.ellipse(ex - 8, ey - 50, 12, 7, -0.6, 0, 7); g.fill(); }
    if (hold === "phone") { g.beginPath(); g.roundRect(ex - 34, ey - 60, 68, 110, 12); fillInk(g, "#1d1d22", 7); g.fillStyle = "#6fb3ff"; g.fillRect(ex - 26, ey - 50, 52, 88); }
    g.beginPath(); g.arc(ex, ey, 17, 0, 7); fillInk(g, L.gloves || "#3a2414", 5);
  };
  arm(-1, st.pose, false); arm(1, st.pose, false);
  g.beginPath(); g.roundRect(cx - torsoW / 2, shoulderY, torsoW, torsoH + 12, [46 * fat, 46 * fat, 26, 26]); fillInk(g, L.shirt, 8);
  if (L.fringe) { g.strokeStyle = "#f4efe2"; g.lineWidth = 4; for (let i = 0; i < 9; i++) { g.beginPath(); g.moveTo(cx - torsoW * 0.36 + i * torsoW * 0.09, shoulderY + 70); g.lineTo(cx - torsoW * 0.36 + i * torsoW * 0.09, shoulderY + 84); g.stroke(); } }
  if (L.coat) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(cx + s * torsoW * 0.18, shoulderY + 6); g.lineTo(cx + s * torsoW * 0.56, shoulderY + 18); g.lineTo(cx + s * torsoW * 0.6, hipY + 40); g.lineTo(cx + s * torsoW * 0.14, hipY + 40); g.closePath(); fillInk(g, L.coat, 7); }
  if (L.scarf) { g.beginPath(); g.moveTo(cx - 34, shoulderY + 4); g.lineTo(cx + 34, shoulderY + 4); g.lineTo(cx + 6, shoulderY + 58); g.closePath(); fillInk(g, L.scarf, 6); }
  g.fillStyle = "#3a2414"; g.fillRect(cx - torsoW / 2 + 4, hipY - 22, torsoW - 8, 22); g.beginPath(); g.ellipse(cx, hipY - 11, 22, 16, 0, 0, 7); fillInk(g, "#d9b65a", 5);
  if (L.robe) { g.beginPath(); g.moveTo(cx - torsoW * 0.5, shoulderY + 20); g.lineTo(cx + torsoW * 0.5, shoulderY + 20); g.lineTo(cx + torsoW * 0.66, hipY + 120); g.lineTo(cx - torsoW * 0.66, hipY + 120); g.closePath(); fillInk(g, L.robe, 8);
    g.beginPath(); g.moveTo(cx - torsoW * 0.3, shoulderY + 6); g.lineTo(cx + torsoW * 0.1, hipY - 10); ink(g, 5);
    if (L.sash) { g.fillStyle = L.sash; g.fillRect(cx - torsoW * 0.56, hipY - 36, torsoW * 1.12, 34); g.strokeStyle = OUT; g.lineWidth = 5; g.strokeRect(cx - torsoW * 0.56, hipY - 36, torsoW * 1.12, 34); g.beginPath(); g.moveTo(cx + 10, hipY - 4); g.lineTo(cx - 14, hipY + 50); g.lineTo(cx + 26, hipY + 46); g.closePath(); fillInk(g, L.sash, 4); } }
  if (L.armor) { g.save(); g.beginPath(); g.roundRect(cx - torsoW / 2, shoulderY, torsoW, torsoH + 12, [46, 46, 26, 26]); g.clip();
    for (let y = shoulderY + 18; y < hipY + 10; y += 22) { g.fillStyle = L.armor; g.fillRect(cx - torsoW / 2, y, torsoW, 12); g.fillStyle = "rgba(0,0,0,0.25)"; for (let x = cx - torsoW / 2 + 8; x < cx + torsoW / 2; x += 16) g.fillRect(x, y + 2, 3, 8); }
    g.restore(); }
  if (L.badge) { g.beginPath(); g.arc(cx - torsoW * 0.22, shoulderY + 52, 16, 0, 7); fillInk(g, "#ffd34d", 5); g.fillStyle = "#2f5fa7"; g.fillRect(cx + torsoW * 0.08, shoulderY + 40, 30, 20); }
  if (L.holster !== false) { g.beginPath(); g.roundRect(cx + torsoW * 0.42, hipY - 20, 40, 92, 10); fillInk(g, "#6b4226", 6); if (st.pose !== "aim") { g.beginPath(); g.roundRect(cx + torsoW * 0.42 + 4, hipY - 56, 30, 44, 8); fillInk(g, "#f1ece0", 6); } }
  arm(-1, st.pose, true); arm(1, st.pose, true);
  g.beginPath(); g.arc(cx, hy, R, 0, 7);
  const grd = g.createRadialGradient(cx - R * 0.35, hy - R * 0.4, R * 0.2, cx, hy, R * 1.05); grd.addColorStop(0, SKIN); grd.addColorStop(1, SKIN_SH);
  g.fillStyle = grd; g.fill(); ink(g, 11);
  g.beginPath(); g.arc(cx, hy + 3, R, 0.2 * Math.PI, 0.8 * Math.PI); ink(g, 16);
  drawFace(a, g, cx, hy, R, st);
  if (L.hair && !L.hat) {
    g.beginPath(); g.arc(cx, hy, R * 1.02, Math.PI * 1.08, Math.PI * 1.92); g.quadraticCurveTo(cx + R * 0.2, hy - R * 0.5, cx - R * 0.95, hy - R * 0.32); g.closePath(); fillInk(g, L.hair, 8);
    g.beginPath(); g.moveTo(cx - R * 0.1, hy - R * 1.0); g.quadraticCurveTo(cx + R * 0.1, hy - R * 1.35, cx + R * 0.35, hy - R * 1.12); ink(g, 8);
  }
  if (L.headset) { g.beginPath(); g.arc(cx, hy, R * 1.08, Math.PI * 1.05, Math.PI * 1.95); ink(g, 9); g.beginPath(); g.roundRect(cx + R * 0.94, hy - 20, 26, 46, 8); fillInk(g, "#2a2f38", 5);
    g.beginPath(); g.moveTo(cx + R * 1.0, hy + 24); g.quadraticCurveTo(cx + R * 0.8, hy + R * 0.6, cx + R * 0.35, hy + R * 0.5); ink(g, 6); }
  drawHat(g, L.hat, cx, hy, R, L.hatColor);
  g.restore();
  a.tex.needsUpdate = true;
}

function horseTex(color, rider) {
  return canvasTex(768, 768, (g, w, h) => {
    g.lineJoin = g.lineCap = "round";
    const leg = (x) => { g.beginPath(); g.moveTo(x, 430); g.lineTo(x + 6, 700); g.lineWidth = 34; g.strokeStyle = color; g.stroke(); g.lineWidth = 6; g.strokeStyle = OUT; g.beginPath(); g.moveTo(x - 17, 430); g.lineTo(x - 11, 700); g.moveTo(x + 17, 430); g.lineTo(x + 23, 700); g.stroke(); g.fillStyle = OUT; g.fillRect(x - 14, 690, 40, 22); };
    [200, 260, 480, 540].forEach(leg);
    g.beginPath(); g.ellipse(370, 400, 230, 110, 0, 0, 7); g.fillStyle = color; g.fill(); g.lineWidth = 8; g.strokeStyle = OUT; g.stroke();
    g.beginPath(); g.moveTo(560, 360); g.lineTo(660, 170); g.lineTo(740, 210); g.lineTo(700, 280); g.lineTo(620, 420); g.closePath(); g.fillStyle = color; g.fill(); g.stroke();
    g.fillStyle = OUT; g.beginPath(); g.arc(690, 215, 9, 0, 7); g.fill();
    g.beginPath(); g.moveTo(150, 360); g.quadraticCurveTo(70, 420, 100, 560); g.lineWidth = 26; g.strokeStyle = "#2a1a10"; g.stroke();
    if (rider) { g.beginPath(); g.roundRect(320, 170, 110, 170, 30); g.fillStyle = rider; g.fill(); g.lineWidth = 7; g.strokeStyle = OUT; g.stroke();
      g.beginPath(); g.arc(375, 120, 64, 0, 7); g.fillStyle = SKIN; g.fill(); g.stroke();
      g.beginPath(); g.ellipse(375, 70, 100, 16, 0, 0, 7); g.fillStyle = "#3a2a1c"; g.fill(); g.stroke(); g.fillRect(335, 20, 80, 50);
      g.fillStyle = OUT; g.fillRect(350, 115, 14, 8); g.fillRect(388, 115, 14, 8); }
  });
}

/* ---------- post: depth of field, grade, vignette, iris, screen effects ---------- */
const POST_FRAG = `
  uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tOver;
  uniform float near; uniform float far; uniform float focus; uniform float aperture; uniform float maxBlur;
  uniform vec2 px; uniform vec3 grade; uniform float iris; uniform float flash; varying vec2 vUv;
  float lin(float d){ float z = d * 2. - 1.; return 2. * near * far / (far + near - z * (far - near)); }
  void main(){
    float dz = lin(texture2D(tDepth, vUv).x);
    float coc = clamp(abs(dz - focus) / max(dz, 0.001) * aperture, 0., 1.) * maxBlur;
    vec3 c = vec3(0.);
    for (int i = 0; i < 28; i++) {
      float fi = float(i); float r = sqrt((fi + 0.5) / 28.); float a = fi * 2.39996;
      c += texture2D(tColor, vUv + vec2(cos(a), sin(a)) * r * coc * px).rgb; }
    c /= 28.;
    c *= grade;
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0., 1.);   // filmic (ACES fit)
    c = pow(c, vec3(1. / 2.2));
    float v = smoothstep(0.95, 0.35, length(vUv - 0.5) * 1.25); c *= mix(0.72, 1.0, v);
    vec4 o = texture2D(tOver, vUv); c = mix(c, o.rgb, o.a);
    c = mix(c, vec3(1.0, 0.97, 0.9), flash);
    if (iris < 1.5) { vec2 d = vUv - 0.5; d.y *= 1.7778; c *= smoothstep(iris, iris - 0.01, length(d)); }
    gl_FragColor = vec4(c, 1.);
  }`;

function setupPost(W, H) {
  const depth = new THREE.DepthTexture(W, H); depth.type = THREE.UnsignedIntType;
  const rt = new THREE.WebGLRenderTarget(W, H, { depthTexture: depth, depthBuffer: true });
  // the scene goes to the target in linear light; the post pass tone-maps and encodes it
  const overCv = document.createElement("canvas"); overCv.width = W / 2; overCv.height = H / 2;
  const overTex = new THREE.CanvasTexture(overCv);
  const m = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: rt.texture }, tDepth: { value: depth }, tOver: { value: overTex }, near: { value: 0.1 }, far: { value: 300 },
      focus: { value: 4 }, aperture: { value: 0.6 }, maxBlur: { value: 14 }, px: { value: new THREE.Vector2(1 / W, 1 / H) },
      grade: { value: new THREE.Vector3(1, 1, 1) }, iris: { value: 2 }, flash: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: POST_FRAG, depthTest: false, depthWrite: false,
  });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m));
  S3D.post = { rt, m, scene, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), overCv, overG: overCv.getContext("2d"), overTex };
}

function drawOverlay(shot, t) {
  const P = S3D.post, g = P.overG, w = P.overCv.width, h = P.overCv.height;
  g.clearRect(0, 0, w, h);
  if (shot.rings) {                                         // a sound: yellow rings spreading from the middle
    for (let i = 0; i < 4; i++) {
      const u = ((t * 1.3 + i / 4) % 1), R = (0.08 + u * 0.9) * w;
      g.strokeStyle = `rgba(255,214,60,${(1 - u) * 0.85})`; g.lineWidth = w * 0.022 * (1 - u * 0.6);
      g.beginPath(); g.arc(w / 2, h * 0.62, R, Math.PI * 1.08, Math.PI * 1.92); g.stroke();
    }
  }
  if (shot.speedlines) {
    const r = rnd(Math.floor(t * 20) + 1);
    g.strokeStyle = "rgba(255,255,255,0.75)";
    for (let i = 0; i < 46; i++) { const a = r() * Math.PI * 2, r0 = 0.42 + r() * 0.2, r1 = r0 + 0.25 + r() * 0.3; g.lineWidth = 1 + r() * 4;
      g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * r0 * w, h / 2 + Math.sin(a) * r0 * h * 0.6); g.lineTo(w / 2 + Math.cos(a) * r1 * w, h / 2 + Math.sin(a) * r1 * h * 0.6); g.stroke(); }
  }
  P.overTex.needsUpdate = true;
}

/* ---------- setup ---------- */
function s3dSetup(spec) {
  S3D.spec = spec;
  // a story's own code: its places (SETS.name = function (def, p) {...}), props and per-frame touches (S3D.onFrame)
  S3D.onFrame = null;
  if (spec.extra) (new Function(spec.extra))();
  const W = spec.width || 1080, H = spec.height || 1920;
  const canvas = document.getElementById("c"); canvas.width = W; canvas.height = H;
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  r.setSize(W, H, false); r.outputEncoding = THREE.sRGBEncoding;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  S3D.renderer = r;
  const scene = new THREE.Scene(); S3D.scene = scene;
  S3D.camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 300);
  S3D.sky = makeSky(); scene.add(S3D.sky);
  scene.fog = new THREE.Fog(0xcfe3f2, 40, 140);
  S3D.sun = new THREE.DirectionalLight(0xffffff, 2.5); S3D.sun.castShadow = true; S3D.sun.shadow.mapSize.set(2048, 2048);
  Object.assign(S3D.sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 80 }); S3D.sun.shadow.bias = -0.0006;
  scene.add(S3D.sun); scene.add(S3D.sun.target);
  S3D.hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0.8); scene.add(S3D.hemi);
  (spec.sets || []).forEach((def, i) => {
    const group = new THREE.Group(); const origin = i * 120; group.position.x = origin;
    (SETS[def.type] || westernStreet)(def, group);
    for (const pr of def.props || []) if (PROPS[pr.kind]) PROPS[pr.kind](group, pr.x || 0, pr.z || 0, pr.s);
    scene.add(group);
    const interior = !!def.inside || ["saloon", "office", "room", "shop", "hall", "cab", "elevator"].includes(def.type);   // a story's own room says inside: true
    const tk = TIMES[def.light] ? def.light : def.type === "camp" || def.type === "wall" ? "moonlit" : def.type === "tent" || def.type === "gate" ? "tentnight" : def.type === "space" ? "space" : def.type === "spaceship" || def.type === "control" ? "ship" : def.type === "diagram" ? "day_in" : interior ? (def.time === "night" || def.type === "saloon" ? "inside" : "day_in") : (def.time === "day" ? "noon" : def.time);
    S3D.sets[def.id || ("set" + i)] = { def, group, origin, time: TIMES[tk] || TIMES.noon };
  });
  for (const [id, look] of Object.entries(spec.cast || {})) { const a = makeActor(id, look); scene.add(a.mesh); a.mesh.visible = false; S3D.actors[id] = a; }
  S3D.horses = [];
  for (let i = 0; i < 4; i++) {
    const tex = horseTex(["#6b3f22", "#3a2418", "#9c6b45", "#d9cbb3"][i], ["#c9443a", "#2f5fa7", "#e0b33d", "#5aa56a"][i]);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.6), LM({ map: tex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide }));
    m.geometry.translate(0, 1.3, 0); m.castShadow = true;
    m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5 });
    m.visible = false; scene.add(m); S3D.horses.push(m);
  }
  S3D.bullet = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.12, 6, 12), LM({ color: col("#d9843a"), emissive: col("#5a2a08") }));
  S3D.bullet.visible = false; scene.add(S3D.bullet);
  setupPost(W, H);
  // the story's objects: 3D models built from their scripts (objects.js)
  S3D.objs = typeof buildObjects === "function" ? buildObjects(spec.objs || {}).objs : {};
  S3D.objs._coaches = { proto: new THREE.Group(), size: [2.5, 3.9, 0] };   // a standing train: carriages only
  S3D.shots = spec.shots || [];
  S3D.shots.forEach((sh, i) => {
    sh.idx = i;
    const set = S3D.sets[sh.set] || Object.values(S3D.sets)[0];
    sh._items = (sh.items || []).map((it) => { const o = makeItem(it); o.visible = false; set.group.add(o); return { it, o }; });
  });
  // a clock keeps the time it was set to: later shots hold it, and the next setting turns on from it
  const clock = {};
  for (const sh of S3D.shots) for (const { it } of sh._items || []) {
    const set = (it.acts || []).find((a) => /^time:/.test(a));
    if (set) { if (clock[it.obj]) it.acts = it.acts.map((a) => (a === set ? `${set}<${clock[it.obj]}` : a)); clock[it.obj] = set.slice(5); }
    else if (clock[it.obj]) it.acts = [...(it.acts || []), "hold:" + clock[it.obj]];
  }
  // the world goes on between shots in one place: people and things of the shots before stay where they were (in
  // the references nobody pops out of the picture while the camera glides on)
  let run = [];
  S3D.shots.forEach((sh, i) => {
    if (i && S3D.shots[i - 1].set !== sh.set) run = [];
    const here = sh.actors || [], objs = new Set((sh._items || []).map((q) => q.it.obj));
    const taken = (x, z) => here.some((a) => Math.abs((a.to ? a.to[0] : a.x || 0) - x) < 0.7 && Math.abs((a.to ? a.to[1] : a.z || 0) - z) < 0.7);
    sh._keepActors = []; sh._keepItems = [];
    const seenA = new Set(here.map((a) => a.who)), seenO = new Set(objs);
    for (const a of spec.manual ? [] : here) {   // someone already here in this place walks over from where they were
      if (a.in) continue;
      for (let j = run.length - 1; j >= 0; j--) {
        const was = (run[j].actors || []).find((b) => b.who === a.who && !b.in);
        if (!was) continue;
        // they keep their spot (the storyboard puts everyone near x 0 in every shot, so people would swap places);
        // only a planned walk ("to") moves them
        const fx = was.to ? was.to[0] : was.x || 0, fz = was.to ? was.to[1] : was.z || 0;
        if (a.to) { a.to = [a.to[0] + fx - (a.x || 0), a.to[1] + fz - (a.z || 0)]; }
        a.x = fx; a.z = fz;
        if (a.at && Math.hypot(a.at[0] - fx, a.at[1] - fz) > 0.2) { a.from = [fx, fz]; a.x = a.at[0]; a.z = a.at[1]; }   // walks over to the thing they use
        if (was.pose === a.pose) a.stillPosed = true;          // still crouched / still at the lever: no fresh start
        break;
      }
    }
    for (let j = run.length - 1; j >= 0; j--) {
      for (const a of run[j].actors || []) {
        if (seenA.has(a.who) || a.in) continue;
        seenA.add(a.who);
        const x = a.to ? a.to[0] : a.x || 0, z = a.to ? a.to[1] : a.z || 0;
        if (!taken(x, z)) sh._keepActors.push({ who: a.who, x, z, y: a.y, pose: ["fall", "sleep", "sit"].includes(a.pose) ? a.pose : "stand", face: a.face, mute: true });
      }
      for (const q of run[j]._items || []) {       // only big things stay (a machine, a desk): small ones would clutter
        const big = ((S3D.objs[q.it.obj] || {}).size || [0, 0, 0])[1] >= 1.2;
        if (seenO.has(q.it.obj) || !big || q.it.hold || (q.it.acts || []).some((x) => ["arrive", "pass", "run", "brake"].includes(x))) continue;
        seenO.add(q.it.obj); sh._keepItems.push(q);
      }
    }
    // and people and things a later shot in this place shows are already there (nobody pops in either), except
    // what arrives in the story: a thing put down, dropped or thrown, a vehicle coming in
    for (let k = i + 1; k < S3D.shots.length && S3D.shots[k].set === sh.set; k++) {
      for (const a of S3D.shots[k].actors || []) {
        if (seenA.has(a.who) || a.in) continue;
        seenA.add(a.who);
        if (a.enter || a.late) continue;     // someone who comes in later / new to the story is not there yet
        const x = a.from ? a.from[0] : a.x || 0, z = a.from ? a.from[1] : a.z || 0;
        if (!taken(x, z)) sh._keepActors.push({ who: a.who, x, z, y: a.y, pose: "stand", face: a.face, mute: true });
      }
      // things of the shots after are not put in early: each shows up in its own shot
    }
    // a thing in someone's hand is there only with them
    const present = (who) => here.some((a) => a.who === who) || sh._keepActors.some((a) => a.who === who);
    sh._keepItems = sh._keepItems.filter((q) => !q.it.hold || present(q.it.hold));
    if (sh.view === "item") sh._keepActors = [];   // a close look at a thing: nobody stands in front of it
    if (spec.manual) { sh._keepActors = []; sh._keepItems = []; }   // a hand-made shot has exactly who and what it lists
    run.push(sh);
  });
  S3D.talk = spec.talk || [];
  return true;
}

function makeItem(it) {
  const g = new THREE.Group(); g.position.set(it.x || 0, it.y || 0, it.z || 0); g.scale.setScalar(it.s || 1);
  if (it.kind === "obj") {               // a 3D model of the story (objects.js), turned a little toward the camera
    const ob = S3D.objs[it.obj]; if (!ob) return g;
    const copy = ob.proto.clone(); g.add(copy); g.userData.obj = copy; g.rotation.y = it.ry || 0;
    if (it.cars > 0) addCoaches(g, ob.size, it.cars);
    if (it.many > 1) {                   // a display: small things in a grid on a wall, big ones in a row
      const L = manyLayout(ob.size, it.many), { cols, sx, sy, small } = L;
      g.userData.copies = [];
      for (let i = 0; i < L.cols * L.rows && g.userData.copies.length < it.many - 1; i++) {
        const c = i % cols, r = Math.floor(i / cols);
        const x = (c - (cols - 1) / 2) * sx, y = small ? r * sy : 0;      // rows go up from the original
        if (c === (cols - 1) / 2 && r === 0) continue;                   // the original: bottom middle
        const cp = ob.proto.clone(); cp.position.set(x, y, small ? 0 : -Math.abs(x) * 0.15); g.add(cp); g.userData.copies.push(cp);
      }
    }
  } else if (it.kind === "bomb") {
    const b = mesh(new THREE.SphereGeometry(0.28, 40, 28), LM({ color: col("#2a2a30"), metalness: 0.85, roughness: 0.28 }), 0, 0.28, 0, g);
    cyl(0.05, 0.05, 0.08, "#3a3a3a", 0, 0.58, 0, g); const f = cyl(0.012, 0.012, 0.18, "#c9a24a", 0.04, 0.66, 0, g); f.rotation.z = -0.5;

  } else if (it.kind === "spool") {
    cyl(0.16, 0.16, 1.4, "#c98a4a", 0, 0.7, 0, g, 24); cyl(0.26, 0.26, 0.08, "#a86a32", 0, 0.04, 0, g, 24); cyl(0.26, 0.26, 0.08, "#a86a32", 0, 1.36, 0, g, 24);
    for (let i = 0; i < 22; i++) mesh(new THREE.TorusGeometry(0.19, 0.035, 8, 24), mat(i % 2 ? "#3a2414" : "#5a3a22"), 0, 0.12 + i * 0.054, 0, g).rotation.x = Math.PI / 2;
    const spark = mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff0a0 }), 0.2, 0.2, 0, g, false);
    const l = new THREE.PointLight(0xffb040, 1.2, 3, 2); spark.add(l); g.userData.spark = spark;
  } else if (it.kind === "boom") {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(512, 512, (c, w, h) => {
      const grd = c.createRadialGradient(w / 2, h * 0.42, 10, w / 2, h * 0.42, w * 0.42); grd.addColorStop(0, "#fff6c0"); grd.addColorStop(0.35, "#ffb02e"); grd.addColorStop(0.7, "#e0501e"); grd.addColorStop(1, "rgba(80,30,10,0)");
      c.fillStyle = "#6a3a1e"; c.fillRect(w * 0.42, h * 0.55, w * 0.16, h * 0.45);
      c.fillStyle = grd; for (let i = 0; i < 14; i++) { c.beginPath(); c.arc(w / 2 + Math.cos(i) * w * 0.18, h * 0.38 + Math.sin(i * 1.7) * h * 0.08, w * 0.17, 0, 7); c.fill(); } }), transparent: true, depthWrite: false }));
    sp.scale.set(8, 8, 1); sp.position.y = 4; g.add(sp); g.userData.boom = sp;
    const l = new THREE.PointLight(0xffa040, 0, 60, 1.2); l.position.y = 3; g.add(l); g.userData.light = l;
  } else if (it.kind === "sword") {
    box(0.04, 0.9, 0.012, "#d9dde2", 0, 0.45, 0, g); box(0.05, 0.25, 0.05, "#1d1d22", 0, -0.12, 0, g); box(0.14, 0.03, 0.06, "#c9a24a", 0, 0.01, 0, g); g.rotation.z = it.rot || 1.3;
  }
  return g;
}

/* passenger carriages behind a locomotive (which faces +z): lit windows with people in them, gold lines, a round
   roof, two bogies; one carriage is built once and copied */
function coachProto(w, h) {
  const key = w.toFixed(2) + "x" + h.toFixed(2);
  S3D.coaches = S3D.coaches || {};
  if (S3D.coaches[key]) return S3D.coaches[key];
  const L = 9, g = new THREE.Group(), floor = h * 0.24, bodyH = h * 0.62;
  const r = rnd(77);
  const side = (lit) => canvasTex(1024, 256, (c, W, H) => {
    c.fillStyle = lit ? "#000" : "#6e1f22"; c.fillRect(0, 0, W, H);
    if (!lit) { c.fillStyle = "#d9a441"; c.fillRect(0, H * 0.14, W, 5); c.fillRect(0, H * 0.86, W, 5);
      c.strokeStyle = "#4a1215"; c.lineWidth = 3; for (let x = 0; x < W; x += W / 8) c.strokeRect(x + 6, H * 0.2, W / 8 - 12, H * 0.62); }
    for (let i = 0; i < 8; i++) {
      const x = i * W / 8 + 22, y = H * 0.26, ww = W / 8 - 44, wh = H * 0.36;
      c.fillStyle = lit ? "#ffd58a" : "#f6c46a"; c.fillRect(x, y, ww, wh);
      if (!lit && r() < 0.7) {               // a passenger: a round cartoon head, sometimes a hat (inside the window)
        c.save(); c.beginPath(); c.rect(x, y, ww, wh); c.clip();
        const hx = x + ww * (0.3 + r() * 0.4), hy = y + wh * 0.62, R = wh * 0.3;
        c.fillStyle = ["#3a5fa0", "#2f6b3a", "#7a3a8a", "#8a5a2a"][Math.floor(r() * 4)]; c.fillRect(hx - R * 1.1, hy + R * 0.7, R * 2.2, wh);
        c.fillStyle = "#f7efdd"; c.beginPath(); c.arc(hx, hy, R, 0, 7); c.fill(); c.strokeStyle = "#1c1a19"; c.lineWidth = 3; c.stroke();
        c.fillStyle = "#1c1a19"; c.beginPath(); c.arc(hx - R * 0.3, hy - R * 0.1, 2.5, 0, 7); c.arc(hx + R * 0.3, hy - R * 0.1, 2.5, 0, 7); c.fill();
        if (r() < 0.5) { c.fillStyle = ["#222", "#5a3a22", "#c9443a"][Math.floor(r() * 3)]; c.fillRect(hx - R * 1.1, hy - R * 1.05, R * 2.2, R * 0.35); c.fillRect(hx - R * 0.7, hy - R * 1.6, R * 1.4, R * 0.6); }
        c.restore();
      }
      if (!lit) { c.strokeStyle = "#3a1012"; c.lineWidth = 6; c.strokeRect(x, y, ww, wh); }
    }
  });
  const map = side(false), glow = side(true);
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, bodyH, L), [
    LM({ map, emissiveMap: glow, emissive: col("#ffb347"), emissiveIntensity: 0.9 }), LM({ map, emissiveMap: glow, emissive: col("#ffb347"), emissiveIntensity: 0.9 }),
    LM({ color: col("#5a181b") }), LM({ color: col("#5a181b") }), LM({ color: col("#5a181b") }), LM({ color: col("#5a181b") })]);
  body.position.y = floor + bodyH / 2; body.castShadow = body.receiveShadow = true; g.add(body);
  const roof = mesh(new THREE.CylinderGeometry(w * 0.52, w * 0.52, L, 24, 1, false, -Math.PI / 2, Math.PI), LM({ color: col("#2b2b30"), roughness: 0.7 }), 0, floor + bodyH, 0, g);
  roof.rotation.x = Math.PI / 2; roof.scale.set(1, 1, 0.35);
  box(w * 0.9, h * 0.08, L * 0.98, "#1d1d22", 0, floor - h * 0.03, 0, g);                 // underframe
  for (const z of [-L * 0.33, L * 0.33]) {                                                 // bogies with four wheels
    box(w * 0.7, h * 0.07, 2.2, "#2a2a2e", 0, floor * 0.55, z, g);
    for (const dz of [-0.7, 0.7]) for (const x of [-w * 0.36, w * 0.36]) {
      const wh = mesh(new THREE.CylinderGeometry(floor * 0.42, floor * 0.42, 0.12, 20), LM({ color: col("#3a3a40"), metalness: 0.7, roughness: 0.4 }), x, floor * 0.42, z + dz, g);
      wh.rotation.z = Math.PI / 2;
    }
  }
  for (const z of [-L / 2 - 0.25, L / 2 + 0.25]) box(w * 0.5, bodyH * 0.8, 0.5, "#2a2a2e", 0, floor + bodyH * 0.45, z, g);   // gangways
  S3D.coaches[key] = { g, L, w, h };
  return S3D.coaches[key];
}

function addCoaches(g, size, n) {
  const w = clamp(size[0] * 1.1, 2.4, 3.1), h = clamp(size[1] * 0.92, 3.2, 4.4), C = coachProto(w, h);
  g.userData.coachZ = []; g.userData.coachW = w; g.userData.coachH = h; g.userData.coachL = C.L;
  for (let i = 0; i < n; i++) {
    const z = -(size[2] / 2 + 0.7 + C.L / 2 + i * (C.L + 1.0)), c = C.g.clone(); c.position.z = z; g.add(c); g.userData.coachZ.push(z);
  }
}

/* a display of n copies: small things in a grid on a wall (an odd number of columns, the original at the bottom
   middle), big things in a row */
function manyLayout(size, n) {
  const [w, h] = size, small = h < 0.6;
  let cols = small ? Math.ceil(Math.sqrt(n * 1.4)) : n; if (cols % 2 === 0) cols += 1;
  return { small, cols, rows: Math.ceil(n / cols), sx: small ? Math.max(w, h) * 1.6 : w * 1.25, sy: Math.max(w, h) * 1.6 };
}

/* where a vehicle is along z at k (0-1) of its shot, from its acts; its own z when it stands */
function vehicleZ(it, k) {
  const acts = it.acts || [], z0 = it.z || 0, u = clamp(k, 0, 1);
  if (acts.includes("arrive")) return z0 - 70 * Math.pow(1 - u, 2);
  if (acts.includes("brake")) return z0 - 9 * Math.pow(1 - u, 2);
  if (acts.includes("pass")) return z0 - 45 + 60 * u;
  if (acts.includes("run")) return z0 + (u - 0.5) * 30;
  return z0;
}

function updateItems(shot, k, t) {
  for (const { it, o } of shot._items || []) {
    o.visible = true;
    if (o.userData.obj) animateObject(o.userData.obj, [...(it.acts || []), ...(it.wobble && !(it.acts || []).some((x) => /^tip/.test(x)) ? ["shake"] : [])],
      k, t, shot.end - shot.start, (S3D.objs[it.obj] || {}).size);
    for (const cp of o.userData.copies || []) {             // the copies show the same time / glow, standing still
      const keep = cp.position.clone();
      animateObject(cp, (it.acts || []).filter((a) => /^(time|hold|glow|spinloop):/.test(a)), k, t, shot.end - shot.start, (S3D.objs[it.obj] || {}).size);
      cp.position.copy(keep);
    }
    if (it.to) { const u = ease(k); o.position.x = lerp(it.x || 0, it.to[0], u); o.position.z = lerp(it.z || 0, it.to[1], u); o.rotation.x = -(lerp(0, Math.hypot(it.to[0] - (it.x || 0), it.to[1] - (it.z || 0)), u)) / 0.28; }
    if (it.wobble && !o.userData.obj) o.rotation.z = Math.sin(t * 22) * 0.25;
    if (o.userData.obj) driveObject(o, it, k, t, shot.end - shot.start);
    if ((it.acts || []).includes("place")) {       // brought down by a hand onto its spot in the first half of the shot
      const u = clamp(k / 0.45, 0, 1), h = ((S3D.objs[it.obj] || {}).size || [0, 0.2, 0])[1];
      o.position.y = (it.y || 0) + (1 - easeOut(u)) * Math.max(0.45, h * 3); o.rotation.z = (1 - u) * 0.5;
    }
    if (o.userData.spark) { const u = it.burn ? lerp(it.burn[0], it.burn[1], k) : 0.3; const a = u * 22 * 1.2; o.userData.spark.position.set(Math.cos(a) * 0.22, 0.12 + u * 1.15, Math.sin(a) * 0.22); o.userData.spark.scale.setScalar(0.8 + Math.random() * 0.6); }
    if (o.userData.boom) { const u = clamp(k * 1.6, 0, 1); o.userData.boom.scale.setScalar(2 + u * 10); o.userData.boom.position.y = 1 + u * 4; o.userData.light.intensity = (1 - u) * 30; }
  }
}

/* vehicles and other big things on the move, along the z axis (the way their front faces):
   "arrive" comes from far away and brakes to a stop at its spot, "brake" slides the last metres with sparks under
   it, "pass" rushes by toward the camera; "steam" puffs smoke from its top, "sparks" throws sparks from its wheels */
function driveObject(o, it, k, t, dur) {
  const acts = it.acts || [], size = (S3D.objs[it.obj] || {}).size || [1, 1, 1];
  o.position.z = vehicleZ(it, k);
  const braking = acts.includes("arrive") ? k > 0.45 && k < 0.98 : acts.includes("brake") && k < 0.97;
  const want = (name, make) => o.userData[name] || (o.userData[name] = make());
  if (braking || acts.includes("sparks")) {
    const sp = want("sparkFx", () => { const g = new THREE.Group();
      for (const x of [-size[0] * 0.42, size[0] * 0.42]) { const e = emitter("embers", 260, { seed: 21 + x * 10, height: 0.5, spread: 0.06, size: 0.06, rate: 3.2, turb: 2.2, bright: 1.4 });
        e.position.set(x, 0.12, size[2] * 0.4); g.add(e); }
      const l = new THREE.PointLight(0xffa040, 3, 4, 2); l.position.set(0, 0.3, size[2] * 0.45); g.add(l); o.add(g); return g; });
    sp.visible = true; sp.children[sp.children.length - 1].intensity = 2 + Math.random() * 2;
  } else if (o.userData.sparkFx) o.userData.sparkFx.visible = false;
  if (acts.includes("steam")) {
    const st = want("steamFx", () => { const e = emitter("smoke", 220, { seed: 33, height: 3.2, spread: 0.18, size: 1.1, rate: 0.9, turb: 1.4, alpha: 0.75 });
      e.position.set(0, size[1] * 0.98, size[2] * 0.3); o.add(e); return e; });
    st.visible = true;
  } else if (o.userData.steamFx) o.userData.steamFx.visible = false;
}

/* ---------- frames ---------- */
function talkLevel(who, t) {
  for (const [a, b, w] of S3D.talk) if (w === who && t >= a && t < b) return clamp(0.5 + 0.5 * Math.sin(t * 26) * Math.sin(t * 7.3 + 1), 0, 1);
  return 0;
}

/* a camera from the kind of shot (the planner names the kind, the engine places the camera around the actors) */
/* the camera never starts inside one of the story's objects: pushed out in front of it */
// the references' camera travels about 2.5x farther per second than the views above (0.0096 against 0.0037 frame
// widths a frame, both measured by tools/style): the move from p to p2 is stretched
const CAM_TRAVEL = 2.2, CAM_TRAVEL_ITEM = 1.3;

function viewCam(shot) {
  const c = viewCamFor(shot);
  if (c.p2 && !c.follow) {
    const f = shot.view === "item" ? CAM_TRAVEL_ITEM : CAM_TRAVEL;
    c.p2 = c.p.map((v, i) => v + (c.p2[i] - v) * f);
  }
  // in the elevator the camera is either in the lobby, looking in through the doors, or inside the cab (never in
  // the wall between them)
  if (((S3D.sets[shot.set] || {}).def || {}).type === "elevator") for (const key of ["p", "p2"]) {
    const q = c[key]; if (!q) continue;
    if (q[2] > 1.15 && q[2] < 1.8) q[2] = ["close", "action", "hands", "item"].includes(shot.view) ? 1.15 : 1.8;
    if (shot.view === "wide") { q[2] = Math.max(q[2], key === "p" ? 7.6 : 6.8); q[1] = 1.7; }   // the doorway in the lobby wall
    if (q[2] <= 1.15) q[0] = clamp(q[0], -1.3, 1.3);
  }
  if (shot.view === "item") return c;          // already placed at a safe distance from the object it looks at
  for (const it of shot.items || []) {
    const ob = it.kind === "obj" && S3D.objs[it.obj]; if (!ob) continue;
    const [w, h, d] = ob.size, x = it.x || 0, z = it.z || 0, y0 = it.y || 0;
    for (const key of ["p", "p2"]) {
      const q = c[key]; if (!q) continue;
      if (Math.abs(q[0] - x) < w / 2 + 0.5 && Math.abs(q[2] - z) < d / 2 + 0.5 && q[1] < y0 + h + 0.4) q[2] = z + d / 2 + Math.max(2.5, h * 1.5);
    }
  }
  return c;
}

function viewCamFor(shot) {
  const acs = shot.actors || [];
  const pics = (shot.items || []).filter((it) => it.kind === "obj" && S3D.objs[it.obj]);
  if (shot.view === "item" && pics.length) {   // a close look at one object: it fills the portrait frame
    const it = pics.find((q) => q.obj === shot.focus) || pics[0];
    let [w, h, dep] = S3D.objs[it.obj].size; const tn = Math.tan(19 * D2R); let y0 = it.y || 0;
    if (it.many > 1) {                       // a display: a few of the copies around the original fill the frame
      const L = manyLayout([w, h], it.many);
      if (L.small) { const r = Math.min(L.rows, 3); w = Math.min(L.cols, 3) * L.sx; h = (r - 1) * L.sy + h; }
    }
    const d = Math.max(h * 1.2 / (2 * tn), w * 1.2 / (2 * tn * S3D.camera.aspect), 0.22);
    // a long thing (a train) is seen from its front end
    const sd = (shot.idx % 2 ? -1 : 1) * 0.35 * d, x = it.x || 0, z = (it.z || 0) + Math.max(0, dep / 2 - Math.max(w, h) * 0.6);
    return { p: [x + sd, y0 + h * 0.62, z + d * 1.1], p2: [x + sd * 0.5, y0 + h * 0.55, z + d * 0.9], l: [x, y0 + h * 0.5, z], fov: 38 };
  }
  const side0 = shot.camSide || (shot.idx % 2 ? -1 : 1);
  const mover = pics.find((q) => (q.acts || []).some((a) => ["run", "arrive", "brake", "pass"].includes(a))) || null;
  const sub = mover || pics.find((q) => q.obj === shot.focus) || pics[0] || null;
  const subP = sub ? [sub.x || 0, sub.z || 0] : acs.length ? [acs[0].x || 0, acs[0].z || 0] : [0, -4];
  if (shot.view === "track" && sub) {          // the camera travels beside the vehicle, looking at its side
    const [w, h, d] = S3D.objs[sub.obj].size, y0 = sub.y || 0;
    const rider = acs.find((a) => a.in === sub.obj);
    const coach = sub.cars > 0 ? -(d / 2 + 0.7 + 4.5) : 0;
    const zf = (sub.z || 0) + (rider || sub.cars > 0 ? coach : d * 0.15);
    const onRail = ((S3D.sets[shot.set] || {}).def || {}).type === "rail";   // its telegraph poles stand on the left
    const sx = (sub.x || 0) + (onRail ? 1 : side0) * (w / 2 + 3.4), y = y0 + Math.min(h * 0.5, 2.2);
    return { p: [sx, y - 0.4, zf + 3.2], p2: [sx * 0.97, y - 0.2, zf + 1.6], l: [sub.x || 0, y, zf - 1.2], fov: 46, follow: mover };
  }
  if (shot.view === "rail") {                  // low on the ground, looking far down the line
    const far = mover ? (mover.z || 0) + S3D.objs[mover.obj].size[2] / 2 + 7 : subP[1] + 13;
    const fx = mover ? 0.45 : 0.55;
    return { p: [fx, 0.6, far], p2: [fx, 0.62, far - 1.2], l: [0.15, 1.0, far - 30], fov: 36 };
  }
  if (shot.view === "aerial") {                // high up over the whole place
    const [cx0, cz0] = subP;
    return { p: [cx0 + side0 * 16, 19, cz0 + 20], p2: [cx0 + side0 * 12, 17, cz0 + 15], l: [cx0, 0.8, cz0 - 8], fov: 42, follow: mover };
  }
  // low and close on a person and what their hands do; with nothing in their hands it is a plain shot of them
  // (an angle on two people side by side puts one head over the other)
  if (shot.view === "action" && acs.length && !pics.length) shot = Object.assign({}, shot, { view: "medium" });
  if (shot.view === "action" && acs.length) {
    const a = acs.find((q) => q.who === shot.focus) || acs[0];
    const near = pics.slice().sort((p, q) => Math.abs((p.x || 0) - a.x) - Math.abs((q.x || 0) - a.x))[0];
    const mx = near ? ((near.x || 0) + a.x) / 2 : a.x, mz = near ? ((near.z || 0) + a.z) / 2 : a.z;
    // the hands and the thing at its height (a button on a wall is up at the hand, a bomb on the ground is low)
    const ly = near ? clamp((near.y || 0) + S3D.objs[near.obj].size[1] * 0.5, 0.8, 1.5) : 0.8;
    return { p: [mx + side0 * 0.9, ly + 0.2, mz + 3.3], p2: [mx + side0 * 0.7, ly + 0.15, mz + 2.8], l: [mx, ly, mz], fov: 42 };
  }
  const pick = acs.find((a) => a.who === shot.focus) || null;
  const pts = (pick ? [pick] : acs).map((a) => [a.to ? (a.x + a.to[0]) / 2 : (a.x || 0), a.to ? (a.z + a.to[1]) / 2 : (a.z || 0)]);
  if (!pick && ["wide", "medium", "low"].includes(shot.view)) for (const it of pics) pts.push([it.x || 0, (it.z || 0) + Math.min(S3D.objs[it.obj].size[2] / 2, 3)]);
  const cx = pts.length ? pts.reduce((s, q) => s + q[0], 0) / pts.length : 0;
  const cz = pts.length ? pts.reduce((s, q) => s + q[1], 0) / pts.length : -2;
  const spread = pts.length > 1 ? Math.max(...pts.map((q) => q[0])) - Math.min(...pts.map((q) => q[0])) : 0;
  const side = (shot.side || 0.35) * (shot.idx % 2 ? -1 : 1);
  const fit = (d) => Math.max(d, spread * 1.9 + 1.2);   // everyone in the narrow portrait frame
  switch (shot.view) {
    // the heads (centre ~1.33 m up) sit in the upper third of the frame, as in the references (25-45% of the frame's
    // height): the middle stays free for the captions
    case "wide": return { p: [cx + side * 2, 1.7, cz + fit(6)], p2: [cx + side * 1.6, 1.65, cz + fit(5.2)], l: [cx, 0.95, cz], fov: 40 };
    case "close": return { p: [cx + side, 1.45, cz + 2.6], p2: [cx + side * 0.8, 1.44, cz + 2.3], l: [cx, 1.05, cz], fov: 38 };   // head to waist
    case "low": return { p: [cx + side * 1.6, 0.7, cz + fit(2.8)], p2: [cx + side * 1.2, 0.75, cz + fit(2.4)], l: [cx, 1.2, cz], fov: 42 };
    case "ground": return { p: [cx + 0.2, 0.45, cz + 2.4], p2: [cx, 0.42, cz + 2.0], l: [cx - 0.9, 0.35, cz], fov: 42 };
    case "hands": return { p: [cx + side, 1.0, cz + 1.5], p2: [cx + side * 0.6, 1.02, cz + 1.25], l: [cx, 0.95, cz], fov: 40 };
    case "zoom": return { p: [cx + 0.2, 1.5, cz + 14], l: [cx, 1.5, cz], fov: 40, fov2: 12, ease: "out", focus: 14 };
    case "over": return { p: [cx + 1.6, 1.4, cz + 6], l: [cx, 1.3, cz - 8], fov: 38 };
    case "empty": return { p: [side * 2, 1.7, 3], p2: [side, 1.8, 1.5], l: [0, 1.8, -4], fov: 42 };
    default: return { p: [cx + side * 1.2, 1.45, cz + fit(3.2)], p2: [cx + side, 1.44, cz + fit(2.7)], l: [cx, 0.98, cz], fov: 38 };   // medium
  }
}

function camAt(shot, set, k) {
  const c = shot.cam || (shot._cam = shot._cam || viewCam(shot));
  const u = c.ease === "out" ? easeOut(k) : c.ease === "in" ? easeIn(k) : ease(k);
  const p = V(c.p || [0, 1.5, 5]), l = V(c.l || [0, 1.3, 0]);
  if (c.p2) p.lerp(V(c.p2), u); if (c.l2) l.lerp(V(c.l2), u);
  const fov = lerp(c.fov || 40, c.fov2 || c.fov || 40, u);
  p.x += set.origin; l.x += set.origin;
  if (c.shake) { const s = c.shake * (1 - k * 0.6); p.x += Math.sin(k * 90) * s; p.y += Math.cos(k * 77) * s; }
  return { p, l, fov, roll: lerp(c.roll || 0, c.roll2 !== undefined ? c.roll2 : (c.roll || 0), u), focus: c.focus };
}

function applyTime(a, b, k) {
  b = b || a; k = b === a ? 0 : k;
  const m = (x, y) => col(x).lerp(col(y), k);
  const U = S3D.sky.material.uniforms;
  U.top.value = m(a.top, b.top); U.bottom.value = m(a.bottom, b.bottom); U.clouds.value = lerp(a.clouds, b.clouds, k);
  U.stars.value = lerp(a.stars || 0, b.stars || 0, k); U.moon.value = lerp(a.moon || 0, b.moon || 0, k);
  S3D.sun.color = col(a.sun).lerp(col(b.sun), k); S3D.sun.intensity = lerp(a.sunI, b.sunI, k);
  S3D.hemi.color = col(a.hemi[0]).lerp(col(b.hemi[0]), k); S3D.hemi.groundColor = col(a.hemi[1]).lerp(col(b.hemi[1]), k); S3D.hemi.intensity = lerp(a.hemi[2], b.hemi[2], k);
  S3D.scene.fog.color = m(a.fog, b.fog); S3D.scene.fog.near = lerp(a.fogD[0], b.fogD[0], k); S3D.scene.fog.far = lerp(a.fogD[1], b.fogD[1], k);
  S3D.post.m.uniforms.grade.value.set(lerp(a.grade[0], b.grade[0], k), lerp(a.grade[1], b.grade[1], k), lerp(a.grade[2], b.grade[2], k));
}

function placeActors(shot, set, k, t) {
  for (const ac of shot.actors || []) {
    const a = S3D.actors[ac.who]; if (!a) continue;
    let x = ac.x || 0, z = ac.z || 0, walk = 0;
    if (ac.to) { const u = ac.linear ? clamp(k, 0, 1) : ease(k); x = lerp(x, ac.to[0], u); z = lerp(z, ac.to[1], u); walk = u < 0.999 ? t * 10 : 0; }
    a.mesh.position.set(set.origin + x, ac.y || 0, z);
    const s = ac.scale || 1; a.mesh.scale.set((ac.flip ? -1 : 1) * s, s, s);
    a.mesh.lookAt(S3D.camera.position.x, a.mesh.position.y, S3D.camera.position.z);
    if (ac.pose === "fall") { a.mesh.rotateZ((ac.flip ? -1 : 1) * Math.PI / 2 * 0.97); a.mesh.position.y += 0.04; }   // face down in the dirt
    a.mesh.visible = true;
    const r = rnd(a.seed + Math.floor(t / 3.3));
    const blinkAt = Math.floor(t / 3.3) * 3.3 + 0.4 + r() * 2.4;
    drawActor(a, { t, pose: ac.pose === "fall" ? "stand" : (ac.pose || "stand"), face: ac.face || "bored", mouth: ac.mute ? 0 : talkLevel(ac.who, t),
      blink: Math.abs(t - blinkAt) < 0.07 ? 1 : 0, breath: Math.sin(t * 2.3 + a.seed), walk, look: ac.look || 0, fire: ac.fire, sweat: ac.sweat });
  }
}

function s3dFrame(t) {
  const shots = S3D.shots;
  let i = shots.findIndex((s) => t < s.end); if (i < 0) i = shots.length - 1;
  const shot = shots[i];
  const set = S3D.sets[shot.set] || Object.values(S3D.sets)[0];
  const k = (t - shot.start) / Math.max(shot.end - shot.start, 0.01);
  let cam = camAt(shot, set, k);
  const prev = shots[i - 1];
  const tr = shot.tr || "glide";
  const TR = shot.trDur || (tr === "glide" ? 0.55 : tr === "whip" ? 0.32 : 0.5);
  let irisV = 2, flash = 0, timeFrom = null, tu = 0;
  const into = t - shot.start;
  if (prev && into < TR) {
    const pset = S3D.sets[prev.set] || set;
    const u = into / TR;
    if (tr === "glide" && pset === set) {
      const from = camAt(prev, pset, 1); const e = easeOut(u);
      cam = { p: from.p.clone().lerp(cam.p, e), l: from.l.clone().lerp(cam.l, e), fov: lerp(from.fov, cam.fov, e), roll: lerp(from.roll, cam.roll, e), focus: cam.focus };
    } else if (tr === "whip") { cam.l.x += (1 - easeOut(u)) * 6; flash = (1 - u) * 0.25; }
    else if (tr === "iris") { irisV = lerp(0.0, 1.2, easeOut(u)); }
  }
  if (shot.irisOut && k > 0.8) irisV = Math.min(irisV, lerp(1.2, 0.0, easeIn((k - 0.8) / 0.2)));
  if (shot.flash !== undefined) flash = Math.max(flash, Math.max(0, 1 - Math.abs(t - (shot.start + shot.flash)) * 6) * 0.6);
  applyTime(set.time);

  const C = S3D.camera;
  C.position.copy(cam.p); C.fov = cam.fov; C.updateProjectionMatrix();
  C.up.set(Math.sin(cam.roll || 0), Math.cos(cam.roll || 0), 0); C.lookAt(cam.l);
  S3D.sky.position.copy(C.position);
  const sp = set.time.sunPos; S3D.sun.position.set(cam.l.x + sp[0], sp[1], cam.l.z + sp[2]); S3D.sun.target.position.copy(cam.l);

  for (const a of Object.values(S3D.actors)) a.mesh.visible = false;
  for (const hm of S3D.horses) hm.visible = false;
  S3D.bullet.visible = false;
  if (S3D.sparks) { S3D.sparks.visible = !!shot.sparkles; S3D.sparks.material.opacity = 0.6 + 0.4 * Math.abs(Math.sin(t * 7)); }
  if (S3D.ship) S3D.ship.rotation.x = 0.1 + Math.sin(t * 0.4) * 0.05;
  for (const sh of S3D.shots) for (const { o } of sh._items || []) o.visible = false;
  updateItems(shot, k, t);
  for (const f of S3D.fires || []) { const w = Math.sin(t * 13 + f.seed) * 0.5 + Math.sin(t * 7.3 + f.seed * 2) * 0.5; f.grp.scale.y = 1 + w * 0.12; f.l.intensity = f.base * (0.85 + w * 0.15); }
  placeActors(shot, set, k, t);
  (shot.horses || []).forEach((h, j) => {
    const m = S3D.horses[j % S3D.horses.length]; const u = ease(k);
    m.position.set(set.origin + lerp(h.x, h.to ? h.to[0] : h.x, u), Math.abs(Math.sin(t * 9 + j)) * 0.08, lerp(h.z, h.to ? h.to[1] : h.z, u));
    m.scale.set(h.flip ? -1 : 1, 1, 1); m.lookAt(C.position.x, m.position.y, C.position.z); m.visible = true;
  });
  if (shot.bullet) {
    const b = shot.bullet, u = clamp((t - shot.start - (b.at || 0)) / (b.dur || 0.6), 0, 1);
    if (u > 0 && u < 1) { const p = V(b.from).lerp(V(b.to), u); p.x += set.origin; S3D.bullet.position.copy(p); S3D.bullet.lookAt(V(b.to).add(new THREE.Vector3(set.origin, 0, 0))); S3D.bullet.rotateX(Math.PI / 2); S3D.bullet.visible = true; }
  }
  const P = S3D.post;
  P.m.uniforms.focus.value = cam.focus || C.position.distanceTo(cam.l);
  P.m.uniforms.aperture.value = shot.dof !== undefined ? shot.dof : 0.55;
  P.m.uniforms.near.value = C.near; P.m.uniforms.far.value = C.far;
  P.m.uniforms.iris.value = irisV; P.m.uniforms.flash.value = flash;
  drawOverlay(shot, t);
  const R = S3D.renderer;
  R.setRenderTarget(P.rt); R.render(S3D.scene, C);
  R.setRenderTarget(null); R.render(P.scene, P.cam);
  return i;
}

window.s3dSetup = s3dSetup;
window.s3dFrame = s3dFrame;
