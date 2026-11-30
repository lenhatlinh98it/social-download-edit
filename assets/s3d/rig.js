/* 2D-3D renderer, second layer (loaded after renderer.js, replacing parts of it):
   - characters with joints: head, torso, upper/lower arms and legs are separate drawings that turn at the joints,
     so people walk, crouch, swing a sword, fall over with weight - a library of poses blended from shot to shot;
   - lit materials with the sky's light, glow (bloom), contact shadows (ambient occlusion), motion blur on fast
     camera moves, film grain; softer clouds;
   - detailed shapes: bevelled boxes, sagging tent cloth, waving banners, grass, rocks and trees;
   - the camera moves on a gentle curve. */
"use strict";

/* ---------- lit materials and bevelled boxes ---------- */
function LM(o) { return new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.86, metalness: 0 }, o || {})); }

const ROUND_CACHE = {};
function roundBox(w, h, d) {
  const key = [w, h, d].map((v) => v.toFixed(3)).join("x");
  if (ROUND_CACHE[key]) return ROUND_CACHE[key];
  const b = Math.min(0.035, Math.min(w, h, d) * 0.18);
  if (b < 0.004) return (ROUND_CACHE[key] = new THREE.BoxGeometry(w, h, d));
  const sh = new THREE.Shape(), x0 = -w / 2 + b, y0 = -h / 2 + b, x1 = w / 2 - b, y1 = h / 2 - b;
  sh.moveTo(x0, y0); sh.lineTo(x1, y0); sh.lineTo(x1, y1); sh.lineTo(x0, y1); sh.lineTo(x0, y0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(d - 2 * b, 0.001), bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: 2 });
  g.translate(0, 0, -(d - 2 * b) / 2);
  g.computeVertexNormals();
  return (ROUND_CACHE[key] = g);
}

/* ---------- a softer sky: layered clouds, the moon, stars ---------- */
function makeSky() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: col("#1f6fd1") }, bottom: { value: col("#a9d4f2") }, clouds: { value: 1 }, stars: { value: 0 }, moon: { value: 0 } },
    vertexShader: "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }",
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; uniform float clouds; uniform float stars; uniform float moon; varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0., a = 0.5; for (int i = 0; i < 6; i++) { s += a * n(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
      void main(){
        float y = clamp(vP.y * 1.5 + 0.08, 0., 1.);
        vec3 c = mix(bottom, top, pow(y, 0.8));
        vec2 q = vP.xz / max(vP.y + 0.18, 0.04) * 0.9;
        vec2 w = vec2(fbm(q + 3.1), fbm(q - 1.7));
        float cl = fbm(q * 1.2 + w * 1.6);
        float cover = smoothstep(0.48, 0.72, cl) * smoothstep(0.0, 0.22, vP.y) * clouds;
        float shadeC = smoothstep(0.45, 0.9, fbm(q * 1.2 + w * 1.6 + 0.35));
        vec3 cc = mix(vec3(1.0), mix(bottom, top, 0.6) * 1.25, shadeC * 0.55);
        c = mix(c, cc, cover * 0.9);
        float md = dot(vP, normalize(vec3(0.05, 0.42, -1.0)));
        float disc = smoothstep(0.9972, 0.9976, md); vec2 mq = vP.xy * 260.; float crater = 0.88 + 0.12 * n(mq * 0.6 + 4.);
        c += vec3(1.0, 0.98, 0.92) * (disc * 1.6 * crater + pow(max(md, 0.), 160.) * 0.5) * moon * (1. - cover * 0.6);
        vec3 sp = floor(vP * 420.); float st = h(sp.xy + sp.z * 17.31);
        c += vec3(step(0.9975, st) * stars * (0.6 + 0.4 * h(sp.yz)) * (1. - cover));
        gl_FragColor = vec4(c, 1.); }`,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(180, 32, 16), m);
}

/* ---------- detailed shapes: sagging tents, waving banners, grass, rocks, trees ---------- */
function tentCone(p, x, z, s, color) {
  const geo = new THREE.ConeGeometry(1.6 * s, 2.1 * s, 4, 6, true);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {   // the cloth sags between the poles
    const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
    const ang = Math.atan2(vz, vx), between = Math.abs(Math.sin(ang * 2));
    const k = 1 - between * 0.09 * (1 - Math.abs(vy) / (1.05 * s));
    pos.setXYZ(i, vx * k, vy, vz * k);
  }
  geo.computeVertexNormals();
  const t = mesh(geo, LM({ color: col(color || "#d9c9a3"), side: THREE.DoubleSide, roughness: 0.95 }), x, 1.05 * s, z, p);
  t.rotation.y = Math.PI / 4;
  box(0.06, 0.25 * s, 0.06, "#4a3020", x, 2.2 * s, z, p);
  const door = mesh(new THREE.PlaneGeometry(0.55 * s, 1.05 * s), LM({ color: col("#2a1d14") }), x, 0.52 * s, z + 1.14 * s, p, false);
  const ropeM = new THREE.LineBasicMaterial({ color: 0x3a2a1c });
  for (const [dx, dz] of [[1.9, 0], [-1.9, 0], [0, -1.9]]) {
    p.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x + dx * 0.55 * s, 1.0 * s, z + dz * 0.55 * s), new THREE.Vector3(x + dx * s, 0.02, z + dz * s)]), ropeM));
    box(0.04, 0.18, 0.04, "#4a3020", x + dx * s, 0.09, z + dz * s, p);
  }
}

function banner(p, x, z, crest) {
  box(0.06, 4.2, 0.06, "#2a1a10", x, 2.1, z, p);
  const geo = new THREE.PlaneGeometry(0.6, 2.2, 6, 12);
  const m = mesh(geo, LM({ side: THREE.DoubleSide, map: canvasTex(128, 448, (g, w, h) => { g.fillStyle = crest ? "#f2ede2" : "#1d1d22"; g.fillRect(0, 0, w, h);
    g.strokeStyle = crest ? "#1d1d22" : "#f2ede2"; g.lineWidth = 8; g.beginPath(); g.arc(w / 2, 90, 34, 0, 7); g.stroke(); g.beginPath(); g.arc(w / 2, 90, 14, 0, 7); g.stroke();
    g.fillStyle = crest ? "#a8282a" : "#c9a24a"; g.fillRect(0, h - 26, w, 26); }) }), x + 0.33, 3.0, z, p, false);
  (S3D.flags = S3D.flags || []).push({ geo, base: Float32Array.from(geo.attributes.position.array), seed: x * 1.7 + z });
}

function scatterNature(p, area, opts) {
  const r = rnd(opts.seed || 21);
  // grass: thin blades in clumps
  const blade = new THREE.ConeGeometry(0.025, 0.32, 3); blade.translate(0, 0.16, 0);
  const n = opts.grass || 2600;
  const grass = new THREE.InstancedMesh(blade, LM({ color: col("#ffffff"), roughness: 1 }), n);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(), v = new THREE.Vector3();
  let k = 0;
  while (k < n) {
    const cx = area[0] + r() * (area[1] - area[0]), cz = area[2] + r() * (area[3] - area[2]);
    if (opts.clear && Math.abs(cx - opts.clear[0]) < opts.clear[2] && Math.abs(cz - opts.clear[1]) < opts.clear[3]) continue;
    const per = 6 + Math.floor(r() * 10);
    for (let j = 0; j < per && k < n; j++, k++) {
      v.set(cx + (r() - 0.5) * 0.45, 0, cz + (r() - 0.5) * 0.45);
      e.set((r() - 0.5) * 0.6, r() * 6.28, (r() - 0.5) * 0.6); q.setFromEuler(e);
      const hgt = (0.6 + r() * 1.1) * (opts.tall || 1); s.set(1, hgt, 1);
      m4.compose(v, q, s); grass.setMatrixAt(k, m4);
      grass.setColorAt(k, col(opts.grassColors[Math.floor(r() * opts.grassColors.length)]));
    }
  }
  grass.receiveShadow = true; p.add(grass);
  // rocks
  for (let i = 0; i < (opts.rocks || 30); i++) {
    const geo = new THREE.IcosahedronGeometry(0.12 + r() * 0.22, 1);
    const pos = geo.attributes.position;
    for (let j = 0; j < pos.count; j++) pos.setXYZ(j, pos.getX(j) * (0.8 + r() * 0.4), pos.getY(j) * (0.55 + r() * 0.3), pos.getZ(j) * (0.8 + r() * 0.4));
    geo.computeVertexNormals();
    const x = area[0] + r() * (area[1] - area[0]), z = area[2] + r() * (area[3] - area[2]);
    if (opts.clear && Math.abs(x - opts.clear[0]) < opts.clear[2] && Math.abs(z - opts.clear[1]) < opts.clear[3]) continue;
    mesh(geo, LM({ color: col(["#6d6a66", "#7d7870", "#5d5a56"][i % 3]), flatShading: true }), x, 0.03, z, p);
  }
  // trees: a trunk and lumpy foliage
  for (let i = 0; i < (opts.trees || 0); i++) {
    const x = (r() < 0.5 ? -1 : 1) * (opts.treeX[0] + r() * (opts.treeX[1] - opts.treeX[0])), z = opts.treeZ[0] + r() * (opts.treeZ[1] - opts.treeZ[0]);
    const hgt = 2.2 + r() * 2;
    cyl(0.12, 0.2, hgt, "#4a3020", x, hgt / 2, z, p, 8);
    for (let j = 0; j < 4; j++) {
      const geo = new THREE.IcosahedronGeometry(0.9 + r() * 0.6, 1);
      const pos = geo.attributes.position; for (let v2 = 0; v2 < pos.count; v2++) { const f = 0.85 + r() * 0.3; pos.setXYZ(v2, pos.getX(v2) * f, pos.getY(v2) * f * 0.8, pos.getZ(v2) * f); }
      geo.computeVertexNormals();
      mesh(geo, LM({ color: col(["#2f5a34", "#3a6b3a", "#284a2c"][j % 3]), flatShading: true }), x + (r() - 0.5) * 1.2, hgt + 0.3 + r() * 1.0, z + (r() - 0.5) * 1.0, p);
    }
  }
}

const campBase = SETS.camp;
SETS.camp = function (def, p) {
  campBase(def, p);
  scatterNature(p, [-12, 12, -30, 6], { seed: 31, grass: 9000, rocks: 50, trees: 18, treeX: [10, 22], treeZ: [-50, -10], tall: 1.9,
    clear: [0.6, -1.6, 2.6, 1.9], grassColors: ["#6a6a4a", "#7a7652", "#55553e", "#8a8462", "#5e6446"] });
  campDetail(p);
};
function campDetail(p) {
  // a pot hanging from a tripod over the fire
  const fx = 1.2, fz = -1.6;
  for (let i = 0; i < 3; i++) {   // each leg from its foot on the ground to the top of the tripod
    const a = i * 2.09 + 0.4, foot = new THREE.Vector3(fx + Math.cos(a) * 0.62, 0, fz + Math.sin(a) * 0.62), top = new THREE.Vector3(fx, 1.65, fz);
    const dir = top.clone().sub(foot), len = dir.length();
    const leg = cyl(0.025, 0.03, len, "#3a2a1c", 0, 0, 0, p, 6);
    leg.position.copy(foot.clone().add(top).multiplyScalar(0.5)); leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }
  const pot = mesh(new THREE.SphereGeometry(0.2, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.62), LM({ color: col("#2a2a2e"), metalness: 0.6, roughness: 0.45, side: THREE.DoubleSide }), fx, 0.78, fz, p);
  pot.rotation.x = Math.PI; p.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(fx, 0.9, fz), new THREE.Vector3(fx, 1.62, fz)]), new THREE.LineBasicMaterial({ color: 0x1a1a1a })));
  // a warm pool of light on the ground around the fire
  const glow = mesh(new THREE.CircleGeometry(3.2, 40), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    map: canvasTex(256, 256, (g, w, h) => { const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); grd.addColorStop(0, "rgba(255,150,70,0.32)"); grd.addColorStop(0.45, "rgba(255,120,50,0.12)"); grd.addColorStop(1, "rgba(255,90,30,0)"); g.fillStyle = grd; g.fillRect(0, 0, w, h); }) }), fx, 0.02, fz, p, false);
  glow.rotation.x = -Math.PI / 2;
  // stools, straw bundles, sacks, crates, a pot, spears leaning on a rack
  for (const [x, z] of [[-2.4, -2.2], [-0.6, -3.0]]) { cyl(0.2, 0.18, 0.42, "#6b4226", x, 0.21, z, p, 10); }
  for (let i = 0; i < 6; i++) { const b2 = cyl(0.28, 0.28, 0.75, "#b8984a", 3.3 + (i % 3) * 0.6, 0.28 + Math.floor(i / 3) * 0.5, -3.6, p, 12); b2.rotation.z = Math.PI / 2;
    for (const dx of [-0.2, 0.2]) cyl(0.29, 0.29, 0.05, "#7a5a2a", 3.3 + (i % 3) * 0.6 + dx, 0.28 + Math.floor(i / 3) * 0.5, -3.6, p, 12).rotation.z = Math.PI / 2; }
  for (const [x, z, s] of [[2.6, -2.6, 0.8], [3.0, -2.9, 0.6], [-3.4, -2.8, 0.7]]) { const sk = mesh(new THREE.SphereGeometry(0.3 * s, 12, 10), LM({ color: col("#a89070") }), x, 0.26 * s, z, p); sk.scale.y = 1.25; }
  for (const [x, z] of [[-3.8, -3.6], [4.2, -2.0]]) box(0.8, 0.55, 0.55, "#5a3a22", x, 0.28, z, p);
  const jar = mesh(new THREE.SphereGeometry(0.32, 18, 14), LM({ color: col("#3a2a22"), roughness: 0.4 }), 2.3, 0.34, -3.2, p); jar.scale.y = 1.2;
  for (let i = 0; i < 6; i++) { const sp = cyl(0.015, 0.015, 3.2, "#5a4028", -4.4 + i * 0.16, 1.6, -4.6, p, 5); sp.rotation.z = 0.12; box(0.05, 0.25, 0.012, "#c9ced6", -4.4 + i * 0.16 + 0.19, 3.18, -4.6, p); }
  box(1.2, 0.06, 0.08, "#4a3020", -4.0, 1.1, -4.55, p);
}

const tentBase = SETS.tent;
SETS.tent = function (def, p) {
  tentBase(def, p);
  // cloth with seams and folds on the walls and the back
  const cloth = canvasTex(256, 512, (g, w, h) => { g.fillStyle = "#e2d6bc"; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 64) { const grd = g.createLinearGradient(x, 0, x + 64, 0); grd.addColorStop(0, "rgba(0,0,0,0.10)"); grd.addColorStop(0.5, "rgba(255,255,255,0.08)"); grd.addColorStop(1, "rgba(0,0,0,0.12)"); g.fillStyle = grd; g.fillRect(x, 0, 64, h);
      g.strokeStyle = "rgba(90,70,40,0.5)"; g.lineWidth = 2; g.setLineDash([6, 5]); g.beginPath(); g.moveTo(x + 1, 0); g.lineTo(x + 1, h); g.stroke(); g.setLineDash([]); }
    g.fillStyle = "#a8282a"; g.fillRect(0, h - 70, w, 26); g.fillStyle = "#e0b33d"; g.fillRect(0, h - 76, w, 6); }, [5, 1]);
  p.traverse((o) => { if (o.isMesh && o.material && o.material.color && o.material.color.getHexString() === "d8ccb4") { o.material = LM({ map: cloth, side: THREE.DoubleSide, roughness: 0.95 }); } });
  // a glowing brazier, chests, a low desk with scrolls, lantern stands, a plaque over the back
  cyl(0.32, 0.18, 0.3, "#3a3030", -2.2, 0.55, -1.8, p, 16); cyl(0.04, 0.05, 0.45, "#2a2424", -2.2, 0.22, -1.8, p, 6);
  flameMesh(p, -2.2, 0.7, -1.8, 0.3);
  for (const [x, z, c] of [[-2.8, -3.9, "#8a2a22"], [-2.2, -4.1, "#6b4226"], [2.9, -3.0, "#8a2a22"]]) { box(0.7, 0.45, 0.45, c, x, 0.23, z, p); box(0.72, 0.06, 0.47, "#c9a24a", x, 0.4, z, p); }
  box(1.4, 0.32, 0.6, "#5a3a22", 1.6, 0.16, -3.4, p); box(1.5, 0.05, 0.7, "#7a4b2a", 1.6, 0.34, -3.4, p);
  for (let i = 0; i < 3; i++) { const sc = cyl(0.04, 0.04, 0.5, "#efe6cc", 1.3 + i * 0.25, 0.4, -3.35, p, 8); sc.rotation.z = Math.PI / 2; }
  for (const x of [-3.0, 3.0]) { box(0.05, 1.5, 0.05, "#3a2a1c", x, 0.75, -0.2, p); const lan = cyl(0.12, 0.12, 0.26, "#e8c46a", x, 1.6, -0.2, p, 10); lan.material.emissive = col("#a86a20"); }
  mesh(new THREE.PlaneGeometry(1.4, 0.45), LM({ map: canvasTex(384, 128, (g, w, h) => { g.fillStyle = "#3a2618"; g.fillRect(0, 0, w, h); g.strokeStyle = "#c9a24a"; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12);
    g.strokeStyle = "#e0c070"; g.lineWidth = 5; g.beginPath(); g.arc(w / 2, h / 2, 30, 0, 7); g.stroke(); g.beginPath(); g.arc(w / 2, h / 2, 12, 0, 7); g.stroke(); }) }), 0.6, 3.1, -4.55, p, false);
};

/* a railway line through the countryside: two steel rails on sleepers and a bed of stones, running away from the
   camera along -z (x = 0), grass and trees on both sides, telegraph poles with wires, a signal and a little hut */
SETS.rail = function (def, p) {
  const night = def.time === "night" || def.time === "fog";
  const g0 = mesh(new THREE.PlaneGeometry(120, 220), LM({ map: dirtTex(night ? "#2e3a2c" : "#55693f") }), 0, 0, -80, p, false); g0.rotation.x = -Math.PI / 2;
  const r = rnd(def.seed || 41), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3();
  // the stone bed (a low mound) and thousands of stones on it
  const bed = mesh(new THREE.BoxGeometry(3.4, 0.22, 200), LM({ color: col("#6f6a63"), roughness: 1 }), 0, 0.11, -90, p, false); bed.receiveShadow = true;
  const stone = new THREE.IcosahedronGeometry(0.07, 0); const NS = 14000;
  const stones = new THREE.InstancedMesh(stone, LM({ color: col("#ffffff"), roughness: 0.95, flatShading: true }), NS);
  for (let i = 0; i < NS; i++) {
    v.set((r() - 0.5) * 3.3, 0.22 + r() * 0.04, 8 - r() * 160); e.set(r() * 6, r() * 6, r() * 6); q.setFromEuler(e);
    const k = 0.6 + r() * 0.9; s.set(k, k * (0.6 + r() * 0.4), k); m4.compose(v, q, s); stones.setMatrixAt(i, m4);
    stones.setColorAt(i, col(["#7d7870", "#8e8a83", "#6a665f", "#9a958c", "#5b5852"][Math.floor(r() * 5)]));
  }
  stones.receiveShadow = true; stones.castShadow = true; p.add(stones);
  // sleepers (wooden ties) every 0.62 m, and the two rails on top
  const NT = 260, tie = new THREE.InstancedMesh(roundBox(2.5, 0.14, 0.24), LM({ color: col("#5a4232"), roughness: 0.9 }), NT);
  for (let i = 0; i < NT; i++) { v.set((r() - 0.5) * 0.06, 0.29, 8 - i * 0.62); q.setFromEuler(e.set(0, (r() - 0.5) * 0.03, 0)); m4.compose(v, q, s.set(1, 1, 1)); tie.setMatrixAt(i, m4); }
  tie.castShadow = tie.receiveShadow = true; p.add(tie);
  for (const x of [-0.72, 0.72]) {
    box(0.08, 0.12, 165, "#8d8f94", x, 0.42, -74.5, p).material = LM({ color: col("#9a9ca2"), metalness: 0.85, roughness: 0.3 });
    box(0.16, 0.03, 165, "#4a4038", x, 0.37, -74.5, p);
  }
  // grass, rocks and a forest on both sides, the line kept clear
  scatterNature(p, [-14, 14, -60, 7], { seed: 43, grass: 12000, rocks: 40, trees: 46, treeX: [5, 26], treeZ: [-110, 4], tall: 1.4,
    clear: [0, -30, 2.2, 40], grassColors: night ? ["#2e4a32", "#365638", "#284030", "#3c5a3a"] : ["#5f8a3e", "#6f9a46", "#507a36", "#7aa24e"] });
  // telegraph poles with sagging wires along the left side
  const poles = [];
  for (let z = 4; z > -150; z -= 12) { box(0.16, 6.2, 0.16, "#4a3424", -3.6, 3.1, z, p); box(1.4, 0.1, 0.1, "#4a3424", -3.6, 5.8, z, p); poles.push(z); }
  for (const dx of [-0.55, 0.55]) for (let i = 0; i + 1 < poles.length; i++) {
    const a = new THREE.Vector3(-3.6 + dx, 5.86, poles[i]), b = new THREE.Vector3(-3.6 + dx, 5.86, poles[i + 1]), mid = a.clone().lerp(b, 0.5); mid.y -= 0.45;
    p.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(new THREE.QuadraticBezierCurve3(a, mid, b).getPoints(12)), new THREE.LineBasicMaterial({ color: 0x15151a })));
  }
  // a signal post with a red lamp, and a small hut by the line
  box(0.12, 4.2, 0.12, "#2a2a2e", 2.6, 2.1, -16, p); box(0.5, 0.9, 0.3, "#1d1d22", 2.6, 4.0, -16, p);
  const lamp = mesh(new THREE.SphereGeometry(0.13, 16, 12), new THREE.MeshBasicMaterial({ color: 0xff2a1a }), 2.6, 4.15, -15.84, p, false);
  const ll = new THREE.PointLight(0xff3020, 3, 9, 1.6); ll.position.set(2.6, 4.15, -15.4); p.add(ll); lamp.userData.glow = true;
  box(2.6, 2.2, 2.2, "#7a5a44", -5.2, 1.1, -9, p); const roof = box(3.0, 0.14, 2.6, "#3a2a22", -5.2, 2.35, -9, p); roof.rotation.z = 0.08;
  box(0.6, 0.6, 0.05, "#f0c070", -4.1, 1.3, -7.88, p).material = LM({ color: col("#f0c070"), emissive: col("#c08030"), emissiveIntensity: night ? 0.9 : 0.1 });
};

/* inside a locomotive's driving cab: the boiler's back with gauges, levers and a glowing firebox, green walls with
   round windows to the night, a plank floor; open toward the camera (+z) */
SETS.cab = function (def, p) {
  const night = def.time !== "day";
  const fl = mesh(new THREE.PlaneGeometry(5, 5), LM({ map: canvasTex(256, 256, (g, w, h) => planks(g, w, h, "#5a3d2a", true, 7)) }), 0, 0, 0, p, false);
  fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true;
  const metal = (c, r) => LM({ color: col(c), metalness: 0.6, roughness: r || 0.45 });
  const wall = (w, h, x, y, z, ry, c) => { const m = mesh(new THREE.PlaneGeometry(w, h), LM({ color: col(c), side: THREE.DoubleSide }), x, y, z, p); m.rotation.y = ry; return m; };
  wall(4.4, 3.2, 0, 1.6, -1.9, 0, "#262a2e");                      // the boiler's back plate
  wall(4.4, 3.2, -2.1, 1.6, 0.2, Math.PI / 2, "#1f6b3a"); wall(4.4, 3.2, 2.1, 1.6, 0.2, -Math.PI / 2, "#1f6b3a");
  box(4.4, 0.12, 4.4, "#16422a", 0, 3.2, 0.2, p);                   // roof
  for (const x of [-2.08, 2.08]) {                                   // round windows to the outside
    const win = mesh(new THREE.CircleGeometry(0.42, 32), new THREE.MeshBasicMaterial({ color: night ? 0x5f7fb8 : 0xbfe0ff }), x * 0.99, 2.0, -0.6, p, false);
    win.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2;
    const ring = mesh(new THREE.TorusGeometry(0.44, 0.06, 10, 32), metal("#d08a2a", 0.3), x * 0.985, 2.0, -0.6, p); ring.rotation.y = Math.PI / 2;
  }
  box(1.0, 0.8, 0.12, "#1a1a1c", 0, 0.75, -1.84, p);                // the firebox door, glowing
  const fire = mesh(new THREE.PlaneGeometry(0.7, 0.45), new THREE.MeshBasicMaterial({ color: 0xffa020 }), 0, 0.75, -1.77, p, false);
  const fl2 = new THREE.PointLight(0xff8a20, 4, 6, 1.5); fl2.position.set(0, 0.9, -1.2); p.add(fl2);
  S3D.fires = (S3D.fires || []).concat([{ grp: fire, l: fl2, base: 4, seed: 3 }]);
  const dial = canvasTex(128, 128, (g, w, h) => { g.fillStyle = "#f4efe2"; g.fillRect(0, 0, w, h); g.strokeStyle = "#222"; g.lineWidth = 3;
    for (let i = 0; i < 9; i++) { const a = Math.PI * (0.75 + i * 0.1875); g.beginPath(); g.moveTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44); g.lineTo(64 + Math.cos(a) * 54, 64 + Math.sin(a) * 54); g.stroke(); }
    g.strokeStyle = "#c62828"; g.lineWidth = 4; g.beginPath(); g.moveTo(64, 64); g.lineTo(96, 40); g.stroke(); });
  for (const [x, y] of [[-0.9, 2.3], [0.9, 2.3]]) {                   // gauges
    mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.08, 32), metal("#c07a2a", 0.3), x, y, -1.82, p).rotation.x = Math.PI / 2;
    mesh(new THREE.CircleGeometry(0.22, 32), LM({ map: dial }), x, y, -1.77, p, false);
  }
  for (const y of [1.55, 1.75]) { const pipe = mesh(new THREE.CylinderGeometry(0.05, 0.05, 4.0, 12), metal("#c9873a", 0.3), 0, y, -1.8, p); pipe.rotation.z = Math.PI / 2; }
  mesh(new THREE.TorusGeometry(0.22, 0.035, 10, 28), LM({ color: col("#d32f2f") }), 1.3, 1.25, -1.7, p);   // the valve wheel
  for (let i = 0; i < 3; i++) box(0.42, 0.03, 0.03, "#d32f2f", 1.3, 1.25, -1.7, p).rotation.z = i * Math.PI / 3;
  for (const x of [-1.1, -0.75]) {                                   // two levers
    mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 10), metal("#3a3a40"), x, 1.15, -1.5, p).rotation.x = 0.35;
    mesh(new THREE.SphereGeometry(0.07, 14, 10), LM({ color: col("#d32f2f") }), x, 1.68, -1.33, p);
  }
  const lamp = new THREE.PointLight(0xffe0a0, 1.6, 8, 1.6); lamp.position.set(0, 2.9, 0.6); p.add(lamp);
};

/* inside an elevator cab: brushed steel side walls, a wood-panelled back wall with a handrail and a mirror strip,
   a glowing ceiling, a dark rubber floor, the button panel on the right wall; open toward the camera (+z) */
SETS.elevator = function (def, p) {
  // the cab: 3.1 m wide (x -1.55..1.55), from its back wall (z -2.3) to its doors (z 1.35), 3 m high; the camera
  // looks in from the lobby through the open doors, or stands inside for close shots
  const brushed = (c) => canvasTex(256, 256, (g, w, h) => { g.fillStyle = c; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(255,255,255,${0.03 + ((y * 37) % 11) / 260})`; g.fillRect(0, y, w, 1); }
    g.strokeStyle = shade(c, -0.25); g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4); }, [2, 1]);
  const steelM = (c) => LM({ map: brushed(c), metalness: 0.75, roughness: 0.32, side: THREE.DoubleSide });
  const plane = (w, h, x, y, z, rx, ry, m, shadow) => { const o = mesh(new THREE.PlaneGeometry(w, h), m, x, y, z, p, shadow); o.rotation.set(rx, ry, 0); return o; };
  // floor: dark rubber in the cab, polished stone in the lobby
  plane(3.1, 3.7, 0, 0.002, -0.47, -Math.PI / 2, 0, LM({ map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = "#2e3034"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#3a3d42"; for (let y = 8; y < h; y += 16) for (let x = 8; x < w; x += 16) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); } }, [6, 7]) }), false).receiveShadow = true;
  plane(16, 12, 0, 0.0, 7.35, -Math.PI / 2, 0, LM({ roughness: 0.25, metalness: 0.1, map: canvasTex(512, 512, (g, w, h) => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = (x + y) % 2 ? "#e9e4da" : "#d9d3c7"; g.fillRect(x * 128, y * 128, 128, 128);
      g.strokeStyle = "rgba(140,130,115,0.35)"; g.lineWidth = 2; for (let v = 0; v < 3; v++) { g.beginPath(); g.moveTo(x * 128 + v * 40, y * 128); g.quadraticCurveTo(x * 128 + 64, y * 128 + 60 + v * 9, x * 128 + 128, y * 128 + 30 + v * 30); g.stroke(); }
      g.strokeStyle = "#bfb8aa"; g.lineWidth = 3; g.strokeRect(x * 128, y * 128, 128, 128); } }, [8, 6]) }), false).receiveShadow = true;
  // the cab's walls: steel sides, a wood back with a mirror and a handrail, a ceiling of light panels
  for (const sd of [-1, 1]) plane(3.65, 3.0, sd * 1.55, 1.5, -0.47, 0, -sd * Math.PI / 2, steelM("#b9bec6"), true);
  plane(3.1, 3.0, 0, 1.5, -2.3, 0, 0, LM({ map: canvasTex(256, 256, (g, w, h) => planks(g, w, h, def.wall || "#a9824f", false, 4)) }), true);
  for (const x of [-1.03, 0, 1.03]) box(0.04, 2.98, 0.03, "#c4c8ce", x * 1.0 + (x ? 0 : 0), 1.5, -2.28, p);   // steel strips between wood panels
  box(3.1, 0.12, 0.04, "#c4c8ce", 0, 0.06, -2.28, p);                                    // kick plate
  const rail = mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.9, 12), LM({ color: col("#e3e6ea"), metalness: 0.9, roughness: 0.2 }), 0, 0.95, -2.2, p); rail.rotation.z = Math.PI / 2;
  for (const sd of [-1, 1]) { const r2 = mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.2, 12), LM({ color: col("#e3e6ea"), metalness: 0.9, roughness: 0.2 }), sd * 1.48, 0.95, -0.6, p); r2.rotation.x = Math.PI / 2; }
  const ceil = plane(3.1, 3.7, 0, 3.0, -0.47, Math.PI / 2, 0, LM({ color: col("#d9dde2") }), false);
  for (const z of [-1.5, -0.2]) { const panel = mesh(new THREE.PlaneGeometry(2.2, 0.9), new THREE.MeshBasicMaterial({ color: 0xe9e2cf }), 0, 2.99, z, p, false); panel.rotation.x = Math.PI / 2; }
  const lamp = new THREE.PointLight(0xfff0d0, 2.4, 8, 1.3); lamp.position.set(0, 2.7, -0.9); p.add(lamp);
  // the operating panel on the right wall: floor buttons, the yellow "close" button
  const pnl = box(0.04, 0.8, 0.32, "#c4c8ce", 1.52, 1.35, -0.6, p);
  pnl.material = LM({ color: col("#c4c8ce"), metalness: 0.75, roughness: 0.28 });
  for (let i = 0; i < 8; i++) { const b = mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.02, 18), LM({ color: col("#eef1f4"), emissive: col("#556070"), emissiveIntensity: 0.2 }), 1.49, 1.6 - Math.floor(i / 2) * 0.09, -0.66 + (i % 2) * 0.12, p); b.rotation.z = Math.PI / 2; }
  const cb = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 18), LM({ color: col("#f2c14e"), emissive: col("#8a5010"), emissiveIntensity: 0.6 }), 1.49, 1.15, -0.6, p); cb.rotation.z = Math.PI / 2;

  // the front: the lobby wall (both faces) around a 2 m doorway, a steel frame, the floor display, the call button
  const lobbyWall = LM({ map: canvasTex(256, 256, (g, w, h) => { g.fillStyle = def.lobby || "#e4dccd"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(120,105,85,0.25)"; g.lineWidth = 2; g.strokeRect(1, 1, w - 2, h - 2); g.fillStyle = "rgba(255,255,255,0.08)"; g.fillRect(6, 6, w - 12, 50); }, [3, 2]) });
  for (const sd of [-1, 1]) {
    box(5, 4.4, 0.12, "#e4dccd", sd * 3.5, 2.2, 1.42, p).material = lobbyWall;
    box(0.14, 2.4, 0.18, "#c4c8ce", sd * 1.07, 1.2, 1.46, p).material = LM({ map: brushed("#c4c8ce"), metalness: 0.8, roughness: 0.28 });
  }
  box(2.0, 2.1, 0.12, "#e4dccd", 0, 3.35, 1.42, p).material = lobbyWall;
  box(2.28, 0.14, 0.18, "#c4c8ce", 0, 2.37, 1.46, p).material = LM({ map: brushed("#c4c8ce"), metalness: 0.8, roughness: 0.28 });
  box(2.0, 0.03, 0.14, "#8e9096", 0, 0.015, 1.36, p);                                  // the sill
  box(0.7, 0.26, 0.05, "#1d1f24", 0, 2.7, 1.5, p);
  mesh(new THREE.PlaneGeometry(0.62, 0.2), new THREE.MeshBasicMaterial({ map: canvasTex(256, 96, (g, w, h) => { g.fillStyle = "#120c04"; g.fillRect(0, 0, w, h);
    g.fillStyle = "#ffb84a"; g.font = "bold 64px Arial Black, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText((def.signs && def.signs[0]) || "▲ 3", w / 2, h / 2 + 3); }) }), 0, 2.7, 1.53, p, false);
  box(0.16, 0.34, 0.03, "#c4c8ce", 1.45, 1.15, 1.5, p).material = LM({ map: brushed("#c4c8ce"), metalness: 0.8, roughness: 0.28 });
  for (const [y, c, e] of [[1.22, "#f2c14e", 0.6], [1.08, "#eef1f4", 0.1]]) {
    const b = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 18), LM({ color: col(c), emissive: col(c), emissiveIntensity: e }), 1.45, y, 1.52, p); b.rotation.x = Math.PI / 2;
  }
  // lobby things: a plant and a bench on the sides, warm light from above
  for (const sd of [-1, 1]) {
    cyl(0.22, 0.17, 0.45, "#5b4636", sd * 2.4, 0.225, 2.2, p);
    for (let i = 0; i < 7; i++) { const lf = mesh(new THREE.SphereGeometry(0.22, 12, 8), LM({ color: col(i % 2 ? "#3f7f4a" : "#2f6b3c") }), sd * 2.4 + Math.sin(i * 2.1) * 0.15, 0.7 + i * 0.1, 2.2 + Math.cos(i * 2.1) * 0.12, p); lf.scale.set(0.8, 1.3, 0.8); }
  }
  const lobbyLight = new THREE.PointLight(0xfff2dc, 1.6, 12, 1.4); lobbyLight.position.set(0, 3.4, 4); p.add(lobbyLight);
  // the doors: two brushed panels that slide behind the lobby wall (rig.js updateDoors moves them)
  const doorM = LM({ map: brushed("#aeb4bc"), metalness: 0.8, roughness: 0.3 });
  const door = (x) => { const d = box(1.02, 2.3, 0.04, "#aeb4bc", x, 1.15, 1.32, p); d.material = doorM; return d; };
  p.userData.doors = { L: door(-1.45), R: door(1.45), closedX: [-0.5, 0.5], openX: [-1.45, 1.45] };
};

/* a hall: the baggage belt only in an airport (a sign about baggage, gates, arrivals, departures, or no sign) */
const hallBase = SETS.hall;
SETS.hall = function (def, p) {
  const sign = (def.signs && def.signs[0]) || def.sign || "";
  const airport = !sign || /BAGGAGE|GATE|ARRIV|DEPART|AIRPORT|CHECK.?IN|TERMINAL/i.test(sign);
  hallBase(Object.assign({}, def, { sign: sign || undefined }), p);
  if (airport) return;
  const drop = []; p.children.forEach((m) => { if (m.position && Math.abs(m.position.z + 2.4) < 0.01 && m.position.y < 1.2) drop.push(m); });
  for (const m of drop) p.remove(m);                        // the belt and the bags on it
};

/* an explainer studio: a blue grid floor and a blue grid wall */
SETS.diagram = function (def, p) {
  const grid = (rep) => canvasTex(512, 512, (g, w, h) => { g.fillStyle = "#1d4f9c"; g.fillRect(0, 0, w, h); g.strokeStyle = "rgba(190,225,255,0.55)"; g.lineWidth = 3;
    for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * w / 8, 0); g.lineTo(i * w / 8, h); g.stroke(); g.beginPath(); g.moveTo(0, i * h / 8); g.lineTo(w, i * h / 8); g.stroke(); } }, rep);
  const fl = mesh(new THREE.PlaneGeometry(60, 60), LM({ map: grid([30, 30]) }), 0, 0, -10, p, false); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true;
  mesh(new THREE.PlaneGeometry(60, 30), LM({ map: grid([30, 15]), emissive: col("#0d2a5c"), emissiveIntensity: 0.6 }), 0, 15, -14, p, false);
};

const westernBase = SETS.western;
SETS.western = function (def, p) {
  westernBase(def, p);
  scatterNature(p, [-4, 4, -40, 6], { seed: 13, grass: 700, rocks: 30, trees: 0, clear: [0, -15, 2.6, 30], grassColors: ["#b59a5a", "#a08850", "#c9ae6a"] });
};

/* ---------- characters with joints ---------- */
const U = 2.5 / 1024;          // metres per drawing unit (the old one-piece figure was 1024 units for 2.5 m)
const PX = 1.6;                // canvas pixels per drawing unit
// leg lengths (units): the whole figure 3.2 heads tall with long legs, as measured by hand on 24 full-standing
// reference figures (style.json's automatic 3.0 counts cropped and angled figures too; 152 + 165 legs measured
// 3.44 heads, 110 + 120 measured 3.31)
const THIGH = 102, SHIN = 108;
const PARTS = {                // drawing size and the joint (pivot) inside it, in units
  head: [400, 520, 200, 470], torso: [340, 420, 170, 300], upper: [70, 120, 35, 16], lower: [440, 440, 220, 26],
  thigh: [70, 175, 35, 12], shin: [180, 205, 90, 12], aura: [600, 900, 300, 880],
};

function buildPart(kind) {
  const [w, h, px, py] = PARTS[kind];
  const cv = document.createElement("canvas"); cv.width = Math.round(w * PX); cv.height = Math.round(h * PX);
  const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 8;
  const seg = SEGS[kind] || [8, 4];
  const geo = new THREE.PlaneGeometry(w * U, h * U, seg[0], seg[1]);
  // a point (cx, cy) in the drawing sits at ((cx - w/2) U, (h/2 - cy) U) on the plane: move the joint to the origin
  geo.translate(-(px - w / 2) * U, -(h / 2 - py) * U, 0);
  bendNormals(geo, kind, px, py);
  const mat2 = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.75, metalness: 0,
    emissive: col("#ffffff"), emissiveMap: tex, emissiveIntensity: 0.07 });
  const m = new THREE.Mesh(geo, mat2);
  m.castShadow = true;
  m.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5 });
  const g = cv.getContext("2d"); g.setTransform(PX, 0, 0, PX, 0, 0);
  return { m, cv, g, tex, w, h, px, py, key: "" };
}

const SEGS = { head: [28, 28], torso: [28, 10], upper: [12, 2], lower: [36, 4], thigh: [12, 2], shin: [18, 2], aura: [1, 1] };

/* the normals of a flat part, bent so the scene's lights shade it as a round thing: a ball for the head, a cylinder
   across the width for the body and the limbs (the drawing stays 2D, the light gives it volume) */
function bendNormals(geo, kind, px, py) {
  if (kind === "aura") return;
  const pos = geo.attributes.position, nor = geo.attributes.normal, n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i) / U + px, uy = py - pos.getY(i) / U;   // back to drawing units
    if (kind === "head") {
      const dx = (ux - px) / 104, dy = -(uy - (py - 130)) / 104, r2 = dx * dx + dy * dy;
      if (uy < py - 230) n.set(dx * 0.4, 0.55, 0.75);            // the hat above the head
      else if (r2 < 1) n.set(dx * 0.92, dy * 0.92, Math.sqrt(1 - r2 * 0.85));
      else n.set(dx * 0.7, dy * 0.7, 0.35);
    } else if (kind === "torso") {
      const dx = clamp((ux - px) / 82, -1, 1), top = clamp((py - 150 - uy) / 60, 0, 1);
      n.set(dx * 0.88, top * 0.45, Math.sqrt(Math.max(1 - dx * dx * 0.77, 0.05)));
    } else {
      const half = kind === "thigh" || kind === "shin" ? 13 : 12, d = (ux - px) / half;
      n.set(Math.abs(d) > 1.3 ? 0 : clamp(d, -1, 1) * 0.85, 0, Math.abs(d) > 1.3 ? 1 : Math.sqrt(Math.max(1 - clamp(d, -1, 1) ** 2 * 0.72, 0.05)));
    }
    n.normalize(); nor.setXYZ(i, n.x, n.y, n.z);
  }
  nor.needsUpdate = true;
}

function clearPart(P) { P.g.setTransform(1, 0, 0, 1, 0, 0); P.g.clearRect(0, 0, P.cv.width, P.cv.height); P.g.setTransform(PX, 0, 0, PX, 0, 0); }

function limbLine(g, x0, y0, x1, y1, color, wid) {
  g.lineCap = "round";
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineWidth = wid + 7; g.strokeStyle = OUT; g.stroke();
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineWidth = wid; g.strokeStyle = color; g.stroke();
  g.beginPath(); g.moveTo(x0 + wid * 0.22, y0); g.lineTo(x1 + wid * 0.22, y1); g.lineWidth = wid * 0.35; g.strokeStyle = "rgba(0,0,0,0.16)"; g.stroke();
}

/* the samples' body: a bean (as wide as the head), the outfit painted on it; arms and legs are thin ink lines */
function beanPath(g, cx, top, bottom, rx) {
  const h = bottom - top;
  g.beginPath();
  g.moveTo(cx, top);
  g.bezierCurveTo(cx + rx * 0.95, top, cx + rx * 1.05, top + h * 0.55, cx + rx, top + h * 0.78);
  g.bezierCurveTo(cx + rx * 0.9, bottom, cx - rx * 0.9, bottom, cx - rx, top + h * 0.78);
  g.bezierCurveTo(cx - rx * 1.05, top + h * 0.55, cx - rx * 0.95, top, cx, top);
  g.closePath();
}

function drawTorsoPart(a) {
  const P = a.parts.torso, g = P.g, L = a.look;
  clearPart(P);
  const fat = L.body === "fat" ? 1.25 : L.body === "thin" ? 0.86 : 1;
  const cx = P.px, bottom = P.py + 12, top = P.py - 232, rx = 80 * fat, h = bottom - top;
  const base = L.robe || L.shirt;
  beanPath(g, cx, top, bottom, rx); g.fillStyle = base; g.fill();
  g.save(); beanPath(g, cx, top, bottom, rx); g.clip();
  if (L.armor) {                                         // lamellar armour: rows of plates with rivets
    for (let y = top + 34, row = 0; y < bottom; y += 24, row++) {
      g.fillStyle = row % 2 ? shade(L.armor, -0.12) : L.armor; g.fillRect(cx - rx - 4, y, rx * 2 + 8, 20);
      g.fillStyle = "rgba(0,0,0,0.35)"; g.fillRect(cx - rx - 4, y + 18, rx * 2 + 8, 3);
      g.fillStyle = "#e0c070"; for (let x = cx - rx + (row % 2) * 9; x < cx + rx; x += 18) { g.beginPath(); g.arc(x, y + 10, 2.6, 0, 7); g.fill(); }
    }
    g.fillStyle = shade(L.armor, -0.35); g.fillRect(cx - rx - 4, top, rx * 2 + 8, 36);
  }
  if (L.robe) {                                          // a wrapped collar and a sash
    g.fillStyle = "#f3efe6"; g.beginPath(); g.moveTo(cx - 30, top + 2); g.lineTo(cx + 6, top + 96); g.lineTo(cx + 22, top + 84); g.lineTo(cx - 6, top + 2); g.fill();
    g.beginPath(); g.moveTo(cx - 30, top + 2); g.lineTo(cx + 6, top + 96); ink(g, 4);
    g.fillStyle = "rgba(255,255,255,0.08)"; for (let x = cx - rx; x < cx + rx; x += 22) g.fillRect(x, top, 4, h);
    if (L.sash) { g.fillStyle = L.sash; g.fillRect(cx - rx - 4, top + h * 0.62, rx * 2 + 8, 26); g.fillStyle = "rgba(0,0,0,0.25)"; g.fillRect(cx - rx - 4, top + h * 0.62 + 22, rx * 2 + 8, 4);
      g.beginPath(); g.moveTo(cx + 14, top + h * 0.62 + 20); g.lineTo(cx - 4, top + h * 0.62 + 62); g.lineTo(cx + 26, top + h * 0.62 + 58); g.closePath(); fillInk(g, L.sash, 3); }
  }
  if (L.coat) for (const sd of [-1, 1]) { g.fillStyle = L.coat; g.beginPath(); g.moveTo(cx + sd * 14, top); g.lineTo(cx + sd * (rx + 10), top); g.lineTo(cx + sd * (rx + 10), bottom); g.lineTo(cx + sd * 24, bottom); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(cx + sd * 14, top); g.lineTo(cx + sd * 24, bottom); ink(g, 4); }
  if (L.scarf) { g.fillStyle = L.scarf; g.fillRect(cx - rx, top, rx * 2, 26); }
  if (L.fringe) { g.strokeStyle = "#f4efe2"; g.lineWidth = 4; for (let x = cx - rx * 0.7; x < cx + rx * 0.7; x += 12) { g.beginPath(); g.moveTo(x, top + 64); g.lineTo(x, top + 80); g.stroke(); } }
  if (!L.robe && !L.armor) { g.fillStyle = "#3a2414"; g.fillRect(cx - rx, top + h * 0.7, rx * 2, 18); g.beginPath(); g.ellipse(cx, top + h * 0.7 + 9, 16, 12, 0, 0, 7); fillInk(g, "#d9b65a", 4); }
  if (L.torn) {
    g.fillStyle = "rgba(60,40,30,0.28)"; for (const [u, v, r0] of [[-0.4, 0.3, 26], [0.35, 0.55, 34], [-0.1, 0.8, 22]]) { g.beginPath(); g.arc(cx + u * rx, top + v * h, r0, 0, 7); g.fill(); }
    const rr = rnd(a.seed + 7);
    for (const [u, v, w0] of [[0.32, 0.2, 34], [-0.42, 0.6, 30]]) {     // ragged rips, the skin showing through
      const hx = cx + u * rx, hy2 = top + v * h; g.beginPath();
      for (let k = 0; k < 14; k++) { const an = k / 14 * Math.PI * 2, r0 = w0 * (0.55 + rr() * 0.6); g.lineTo(hx + Math.cos(an) * r0 * 0.7, hy2 + Math.sin(an) * r0 * 1.2); }
      g.closePath(); g.fillStyle = shade(L.skin || SKIN, -0.25); g.fill(); g.lineWidth = 3; g.strokeStyle = OUT; g.stroke();
    }
    g.fillStyle = OUT; for (let x = cx - rx; x < cx + rx; x += 22) { g.beginPath(); g.moveTo(x, bottom - 2); g.lineTo(x + 11, bottom - 26); g.lineTo(x + 22, bottom - 2); g.fill(); }
  }
  if (L.badge) { g.beginPath(); g.arc(cx - rx * 0.4, top + 70, 13, 0, 7); fillInk(g, "#ffd34d", 4); g.fillStyle = "#2f5fa7"; g.fillRect(cx + rx * 0.15, top + 60, 26, 18); }
  // light from the upper left, shade on the right and low
  const sh = g.createLinearGradient(cx - rx, 0, cx + rx, 0); sh.addColorStop(0, "rgba(255,255,255,0.16)"); sh.addColorStop(0.45, "rgba(255,255,255,0)"); sh.addColorStop(1, "rgba(0,0,0,0.28)");
  g.fillStyle = sh; g.fillRect(cx - rx - 6, top, rx * 2 + 12, h + 4);
  const sv = g.createLinearGradient(0, top, 0, bottom); sv.addColorStop(0.7, "rgba(0,0,0,0)"); sv.addColorStop(1, "rgba(0,0,0,0.22)"); g.fillStyle = sv; g.fillRect(cx - rx - 6, top, rx * 2 + 12, h + 4);
  g.restore();
  beanPath(g, cx, top, bottom, rx); ink(g, 8);
  if (L.holster) { g.beginPath(); g.roundRect(cx + rx * 0.7, bottom - 70, 34, 80, 10); fillInk(g, "#6b4226", 5); g.beginPath(); g.roundRect(cx + rx * 0.7 + 3, bottom - 102, 26, 38, 8); fillInk(g, "#f1ece0", 5); }
  P.tex.needsUpdate = true;
}

function drawHeadPart(a, st) {
  const P = a.parts.head, g = P.g, L = a.look;
  clearPart(P);
  const cx = P.px, R = L.head || 100, hy = P.py - R - 30;
  g.beginPath(); g.arc(cx, hy, R, 0, 7);
  const grd = g.createRadialGradient(cx - R * 0.35, hy - R * 0.4, R * 0.2, cx, hy, R * 1.05); grd.addColorStop(0, L.skin || SKIN); grd.addColorStop(1, L.skin ? shade(L.skin, -0.14) : SKIN_SH);
  // the ink is thinnest on top, thicker at the sides and thickest under the chin (style.json outline_top / side /
  // chin: 0.033, 0.048, 0.059 of the head's width)
  g.fillStyle = grd; g.fill(); ink(g, 7);
  g.beginPath(); g.arc(cx, hy + 1, R + 1, -0.12 * Math.PI, 1.12 * Math.PI); ink(g, 9.5);
  g.beginPath(); g.arc(cx, hy + 1.5, R + 1, 0.3 * Math.PI, 0.7 * Math.PI); ink(g, 10.5);
  drawFace(a, g, cx, hy, R, st);
  if (L.goatee) { g.beginPath(); g.moveTo(cx - 12, hy + R * 0.62); g.lineTo(cx + 12, hy + R * 0.62); g.lineTo(cx, hy + R * 0.95); g.closePath(); g.fillStyle = OUT; g.fill(); }
  if (L.hair && !L.hat) {
    g.beginPath(); g.arc(cx, hy, R * 1.02, Math.PI * 1.08, Math.PI * 1.92); g.quadraticCurveTo(cx + R * 0.2, hy - R * 0.5, cx - R * 0.95, hy - R * 0.32); g.closePath(); fillInk(g, L.hair, 8);
    g.beginPath(); g.moveTo(cx - R * 0.1, hy - R * 1.0); g.quadraticCurveTo(cx + R * 0.1, hy - R * 1.35, cx + R * 0.35, hy - R * 1.12); ink(g, 8);
  }
  if (L.headset) { g.beginPath(); g.arc(cx, hy, R * 1.08, Math.PI * 1.05, Math.PI * 1.95); ink(g, 9); g.beginPath(); g.roundRect(cx + R * 0.94, hy - 20, 26, 46, 8); fillInk(g, "#2a2f38", 5); }
  drawHat(g, L.hat, cx, hy, R, L.hatColor);
  if (L.shrooms) for (const [dx, h, r0] of [[-0.42, 0.42, 0.3], [0.05, 0.62, 0.4], [0.5, 0.36, 0.26]]) {   // fungus growing out of the head
    const x = cx + dx * R, base = hy - Math.sqrt(Math.max(1 - dx * dx, 0)) * R + 6, top = base - h * R;
    g.beginPath(); g.roundRect(x - r0 * R * 0.22, top, r0 * R * 0.44, base - top, 6); fillInk(g, "#eadcb4", 5);
    g.beginPath(); g.ellipse(x, top, r0 * R, r0 * R * 0.62, 0, Math.PI, 0); g.closePath(); fillInk(g, L.shrooms, 6);
    g.fillStyle = "#f6e6c0"; for (const k of [-0.45, 0.1, 0.5]) { g.beginPath(); g.arc(x + k * r0 * R, top - r0 * R * 0.3, r0 * R * 0.12, 0, 7); g.fill(); }
  }
  // the neck: a short stub joining the head to the shoulders
  P.tex.needsUpdate = true;
}

const LIMB = "#1f1c1b";

function inkLimb(g, x0, y0, x1, y1, wid) {
  g.lineCap = "round"; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineWidth = wid; g.strokeStyle = LIMB; g.stroke();
}

function drawUpper(a, P) {
  clearPart(P);
  inkLimb(P.g, P.px, P.py, P.px, P.py + 86, 10);
  P.tex.needsUpdate = true;
}

function drawLower(a, P, item) {
  clearPart(P);
  const g = P.g, x = P.px, y0 = P.py, hy = P.py + 88;
  inkLimb(g, x, y0, x, hy - 4, 10);
  // what the hand holds, pointing on along the forearm
  if (item === "sword") { g.beginPath(); g.moveTo(x - 7, hy + 10); g.lineTo(x - 10, hy + 270); g.quadraticCurveTo(x, hy + 300, x + 8, hy + 280); g.lineTo(x + 7, hy + 10); g.closePath(); fillInk(g, "#e4e8ee", 6);
    g.fillStyle = "rgba(255,255,255,0.7)"; g.fillRect(x - 3, hy + 30, 3, 230); g.fillStyle = "#c9a24a"; g.fillRect(x - 24, hy + 4, 48, 10); g.fillStyle = OUT; g.fillRect(x - 7, hy - 40, 14, 44); }
  if (item === "hammer") { g.lineCap = "round"; g.beginPath(); g.moveTo(x, hy - 30); g.lineTo(x, hy + 160); g.lineWidth = 16; g.strokeStyle = OUT; g.stroke(); g.lineWidth = 10; g.strokeStyle = "#8a5530"; g.stroke();
    g.beginPath(); g.roundRect(x - 70, hy + 150, 140, 70, 10); fillInk(g, "#5a5a62", 7); g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(x - 62, hy + 158, 124, 14); }
  if (item === "gun") drawGun(g, x + 4, hy + 6, 1.0, Math.PI / 2);
  if (item === "bomb") { g.beginPath(); g.arc(x, hy + 40, 54, 0, 7); fillInk(g, "#1d1d22", 7); g.beginPath(); g.moveTo(x, hy - 14); g.quadraticCurveTo(x + 24, hy - 40, x + 40, hy - 30); ink(g, 6); g.fillStyle = "rgba(255,255,255,0.7)"; g.beginPath(); g.ellipse(x - 18, hy + 20, 13, 7, -0.6, 0, 7); g.fill(); }
  if (item === "beer") { g.beginPath(); g.roundRect(x - 30, hy - 10, 60, 80, 8); fillInk(g, "#f2c14e", 7); g.fillStyle = "#fffaf0"; g.fillRect(x - 28, hy - 12, 56, 16); }
  if (item === "phone") { g.beginPath(); g.roundRect(x - 34, hy - 10, 68, 110, 12); fillInk(g, "#1d1d22", 7); g.fillStyle = "#6fb3ff"; g.fillRect(x - 26, hy, 52, 88); }
  g.beginPath(); g.arc(x, hy, 12, 0, 7); g.fillStyle = LIMB; g.fill();
  P.tex.needsUpdate = true;
}

function drawThigh(a, P) { clearPart(P); inkLimb(P.g, P.px, P.py, P.px, P.py + THIGH, 11); P.tex.needsUpdate = true; }

function drawShin(a, P, side) {
  clearPart(P);
  const g = P.g, x = P.px, y0 = P.py, fy = P.py + SHIN;
  inkLimb(g, x, y0, x, fy - 10, 11);
  g.beginPath(); g.ellipse(x + side * 12, fy - 6, 24, 11, 0, 0, 7); g.fillStyle = LIMB; g.fill();
  P.tex.needsUpdate = true;
}

function makeActor(id, look) {
  const L = Object.assign({ shirt: "#c9443a", pants: "#26304a", boots: "#3a2414", hat: null }, look || {});
  const a = { id, look: L, seed: (id.charCodeAt(0) * 131 + id.length * 977) % 1000, parts: {}, pose: null, shotIdx: -1 };
  const root = new THREE.Group();       // at the feet, turned to the camera
  const body = new THREE.Group(); root.add(body);   // falls / crouches
  const hips = new THREE.Group(); hips.position.y = (THIGH + SHIN + 9) * U; body.add(hips);
  const torsoG = new THREE.Group(); hips.add(torsoG);
  const P = a.parts;
  P.torso = buildPart("torso"); torsoG.add(P.torso.m);
  P.head = buildPart("head"); const neck = new THREE.Group(); neck.position.set(0, 196 * U, 0.006); neck.add(P.head.m); torsoG.add(neck);
  const fat = L.body === "fat" ? 1.3 : L.body === "thin" ? 0.85 : 1;
  const arm = (side) => {
    const sh = new THREE.Group(); sh.position.set(side * 74 * fat * U, 150 * U, -0.004); torsoG.add(sh);
    const up = buildPart("upper"); sh.add(up.m);
    const el = new THREE.Group(); el.position.y = -86 * U; sh.add(el);
    const lo = buildPart("lower"); lo.m.position.z = 0.002; el.add(lo.m);
    return { sh, el, up, lo };
  };
  const leg = (side) => {
    const hp = new THREE.Group(); hp.position.set(side * 34 * fat * U, 4 * U, -0.006); hips.add(hp);
    const th = buildPart("thigh"); hp.add(th.m);
    const kn = new THREE.Group(); kn.position.y = -THIGH * U; hp.add(kn);
    const sn = buildPart("shin"); kn.add(sn.m);
    return { hp, kn, th, sn };
  };
  a.R = arm(1); a.L = arm(-1); a.RL = leg(1); a.LL = leg(-1);
  // the burst of effort behind the body
  a.aura = buildPart("aura"); a.aura.m.position.set(0, 0, -0.03); a.aura.m.castShadow = false; a.aura.m.material.emissiveIntensity = 1.2; root.add(a.aura.m);
  Object.assign(a, { root, body, hips, torsoG, neck, mesh: root });
  drawTorsoPart(a);
  for (const s of [a.R, a.L]) { drawUpper(a, s.up); drawLower(a, s.lo, null); }
  drawThigh(a, a.RL.th); drawThigh(a, a.LL.th); drawShin(a, a.RL.sn, 1); drawShin(a, a.LL.sn, -1);
  const blob = mesh(new THREE.CircleGeometry(0.36, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }), 0, 0.012, 0, root, false);
  blob.rotation.x = -Math.PI / 2; blob.scale.set(1, 0.5, 1); a.blob = blob;
  return a;
}

/* poses: joint angles in degrees (arms: + raises the arm outward; legs: + spreads the leg), lean, crouch drop
   (metres), lay (the whole body tipping over, degrees) */
const POSES = {
  stand: { sh: [7, 7], el: [5, 5], hip: [3, 3], kn: [0, 0] },
  point: { sh: [7, 96], el: [5, 6], hip: [4, 4], kn: [0, 0], lean: 3 },
  aim: { sh: [10, 88], el: [8, 0], hip: [8, 8], kn: [0, 0], lean: -3, item: [null, "gun"] },
  up: { sh: [162, 162], el: [12, 12], hip: [6, 6], kn: [0, 0] },
  shrug: { sh: [48, 48], el: [80, 80], hip: [4, 4], kn: [0, 0], head: 8 },
  beer: { sh: [18, 7], el: [118, 5], hip: [3, 3], kn: [0, 0], item: ["beer", null] },
  phone: { sh: [7, 22], el: [5, 128], hip: [3, 3], kn: [0, 0], head: -6, item: [null, "phone"] },
  bomb: { sh: [7, 32], el: [5, 78], hip: [3, 3], kn: [0, 0], item: [null, "bomb"] },
  sword: { sh: [20, 165], el: [30, 12], hip: [10, 10], kn: [0, 0], item: [null, "sword"] },
  swing: { sh: [30, 38], el: [20, 6], hip: [14, 14], kn: [0, 0], lean: 10, drop: 0.05, item: [null, "sword"] },
  hammer: { sh: [168, 172], el: [18, 14], hip: [8, 8], kn: [0, 0], lean: -6, item: [null, "hammer"] },
  draw: { sh: [14, 18], el: [10, 38], hip: [14, 14], kn: [0, 0], lean: 6, drop: 0.07 },
  crouch: { sh: [35, 35], el: [60, 60], hip: [22, 22], kn: [0, 0], lean: 14, drop: 0.12 },
  fall: { sh: [140, 40], el: [20, 10], hip: [18, 30], kn: [0, 0], lay: 88 },
  sleep: { sh: [20, 10], el: [40, 10], hip: [6, 10], kn: [0, 0], lay: 90 },
  cheer: { sh: [150, 150], el: [20, 20], hip: [8, 8], kn: [0, 0] },
  sit: { sh: [14, 14], el: [40, 40], hip: [42, 42], kn: [42, 42], drop: 0.21 },
  // with an object beside them (on their right; the engine mirrors them when it stands on the left)
  push: { sh: [-50, 82], el: [10, 12], hip: [10, 4], kn: [0, 0], lean: 12 },
  hug: { sh: [-62, 70], el: [40, 46], hip: [6, 4], kn: [0, 0], lean: 16, head: -10 },
  press: { sh: [7, 74], el: [5, 26], hip: [3, 3], kn: [0, 0], lean: 5, head: -4 },
  // acting out the story
  place: { sh: [28, 18], el: [40, 8], hip: [48, 36], kn: [64, 56], lean: 26, drop: 0.3, head: -16 },   // crouched, the hand on the ground
  lever: { sh: [7, 64], el: [5, 58], hip: [6, 3], kn: [0, 0], lean: 8, head: -3 },
  wave: { sh: [7, 150], el: [5, 20], hip: [3, 3], kn: [0, 0], head: 4 },
  lean: { sh: [10, 118], el: [10, 34], hip: [4, 4], kn: [0, 0], lean: 20, head: 10 },
  peer: { sh: [7, 152], el: [5, 128], hip: [4, 4], kn: [0, 0], lean: 4, head: 6 },
  hold: { sh: [7, 14], el: [5, 82], hip: [3, 3], kn: [0, 0] },   // a cup / a key held up in front, at the chest
  shamble: { sh: [78, 92], el: [14, 8], hip: [6, 10], kn: [0, 0], lean: 12, head: -12 },   // a zombie's arms reaching out
  run: { sh: [-38, 52], el: [70, 80], hip: [-24, 30], kn: [0, 0], lean: 14 },              // running away, one stride
};

/* a small thing in someone's hand: it follows the end of their right forearm */
function holdItems(shot) {
  const count = {};                      // a second thing in the same person's hands goes to the other hand
  for (const q of [...(shot._items || []), ...(shot._keepItems || [])]) {
    const who = q.it.hold, a = who && S3D.actors[who];
    if (!a || !a.root.visible) { if (who) q.o.visible = false; continue; }
    a.root.updateMatrixWorld(true);
    const hand = a.R.el.localToWorld(new THREE.Vector3(0, -84 * U, 0.04));
    const size = (S3D.objs[q.it.obj] || {}).size || [0.1, 0.1, 0.1];
    // at the hand's side of the body, at belly height, a little toward the camera: beside the person, never over
    // their face (the hand is drawn in 2D; the thing is 3D)
    const r = a.root.position, cam = S3D.camera.position;
    const toCam = new THREE.Vector3(cam.x - r.x, 0, cam.z - r.z).normalize(), right = new THREE.Vector3(toCam.z, 0, -toCam.x);
    const nth = (count[who] = (count[who] || 0) + 1) - 1;
    const sideSign = (Math.sign((hand.x - r.x) * right.x + (hand.z - r.z) * right.z) || 1) * (nth % 2 ? -1 : 1);
    const p = r.clone().addScaledVector(right, sideSign * 0.42).addScaledVector(toCam, 0.12);
    q.o.position.set(p.x - (q.o.parent ? q.o.parent.position.x : 0), r.y + 0.95 - size[1] * 0.5, p.z);
    q.o.rotation.set(0, 0, 0);
    q.o.visible = true;
  }
}

/* the elevator's sliding doors: open, opening, closing (near the end of the shot), shut */
function updateDoors(shot, set, k) {
  const d = set.group.userData.doors; if (!d) return;
  const st = shot.doors || "opened";
  const u = st === "close" ? 1 - ease(clamp((k - 0.45) / 0.35, 0, 1)) : st === "open" ? ease(clamp(k / 0.4, 0, 1)) : st === "shut" ? 0 : 1;
  d.L.position.x = lerp(d.closedX[0], d.openX[0], u); d.R.position.x = lerp(d.closedX[1], d.openX[1], u);
}

function poseAt(ac, a, k, t, localT) {
  let name = ac.pose || "stand";
  const ph = a.seed * 0.37;
  let P = Object.assign({ sh: [0, 0], el: [0, 0], hip: [0, 0], kn: [0, 0], lean: 0, head: 0, drop: 0, lay: 0, item: [null, null] }, POSES[name] || POSES.stand);
  P = JSON.parse(JSON.stringify(P));
  if (name === "sword") {               // wind up, then the swing lands about two thirds into the shot
    const hit = ac.hit !== undefined ? ac.hit : 0.6, u = clamp((k - hit + 0.08) / 0.1, 0, 1);
    P = mixPose(P, Object.assign({}, POSES.swing), easeOut(u));
  }
  if (name === "hammer") { const u = ease(k); P.sh = [lerp(60, 168, u), lerp(60, 172, u)]; }
  if (name === "fall") { P.lay = lerp(0, 88, easeOut(clamp(localT / 0.42, 0, 1))) + Math.sin(clamp(localT / 0.42, 0, 1) * Math.PI) * 4; }
  if (name === "cheer") P.drop = -Math.abs(Math.sin(t * 7)) * 0.08;
  if (ac.walking) {                     // a walk cycle (a creep when crouched)
    const ph = t * (name === "crouch" ? 6 : 9), w = Math.sin(ph);
    P.hip = [P.hip[0] + w * 20, P.hip[1] - w * 20];
    if (!["bomb", "phone", "beer", "sword", "hammer", "aim"].includes(name)) { P.sh = [P.sh[0] - w * 16, P.sh[1] + w * 16]; }
    P.drop = (P.drop || 0) - Math.abs(Math.cos(ph)) * 0.03;
  }
  if (ac.face === "shock" || ac.face === "scared") P.head += Math.sin(t * 40) * (ac.face === "shock" ? 1.5 : 0.8);
  // standing still is never quite still: weight shifts, the head wanders a little
  P.lean = (P.lean || 0) + Math.sin(t * 0.9 + ph) * 1.6;
  P.head = (P.head || 0) + Math.sin(t * 1.3 + ph * 2) * 2.2;
  // talking: the head nods on the words, the free hand gestures
  const talk = talkLevel(ac.who, t);
  if (talk > 0 || (S3D.talk || []).some(([s0, e0, w]) => w === ac.who && t >= s0 && t < e0)) {
    P.head += Math.sin(t * 9 + ph) * 5; P.lean += Math.sin(t * 4.5 + ph) * 2.5;
    if (["stand", "shrug", "point"].includes(name)) { P.sh[0] += 8 + Math.sin(t * 5.5) * 10; P.el[0] += 20 + Math.sin(t * 6.3) * 18; }
  }
  const act = ac.action || "";
  if (act === "shake" || act === "jostle" || act === "cheer" || act === "hop" || act === "dive") a.act = act;
  if (name === "push" || name === "hug") { P.lean += Math.sin(t * 18 + ph) * 4; P.sh[1] += Math.sin(t * 18) * 6; }   // straining
  if (name === "press") P.el[1] += Math.max(0, Math.sin(t * 14)) * 18;   // jabbing the button
  if (name === "place") {               // bends down, reaches to the ground, then presses the thing on
    const u = ac.stillPosed ? 1 : clamp(k / 0.45, 0, 1);
    P = mixPose(Object.assign({}, POSES.stand, { sh: [7, 7], el: [5, 5], lean: 0, head: 0, drop: 0 }), P, easeOut(u));
    if (u >= 1) P.el[1] += Math.max(0, Math.sin(t * 16)) * 10;
  }
  if (name === "lever") { const w = Math.sin(t * 2.6 + ph); P.sh[1] += w * 26; P.el[1] -= w * 22; P.lean += w * 4; }
  if (name === "wave") { P.sh[1] += Math.sin(t * 9 + ph) * 24; P.el[1] += Math.sin(t * 9 + ph + 1) * 30; }
  if (name === "lean") { P.sh[1] += Math.sin(t * 11 + ph) * 18; P.head += Math.sin(t * 8) * 4; }   // shouting, shaking a fist
  if (act === "shake") { P.el[1] += Math.sin(t * 30) * 22; P.sh[1] += Math.sin(t * 30 + 1) * 8; P.head += Math.sin(t * 15) * 3; }
  if (act === "jostle") { P.lean += Math.sin(t * 6 + ph * 3) * 6; P.drop = (P.drop || 0) - Math.abs(Math.sin(t * 6 + ph * 3)) * 0.05; P.head += Math.sin(t * 7 + ph) * 5; }
  if (act === "cheer" || name === "cheer") { P.sh = [P.sh[0] + Math.sin(t * 8 + ph) * 22, P.sh[1] + Math.sin(t * 8 + ph + 1) * 22]; P.drop = -Math.abs(Math.sin(t * 8 + ph)) * 0.1; }
  if (act === "hop" || (ac.face === "shock" && localT < 0.4)) {   // jumps with surprise as the shot starts
    const u = clamp(localT / 0.38, 0, 1); P.drop = (P.drop || 0) - Math.sin(u * Math.PI) * 0.2; P.sh = [P.sh[0] + Math.sin(u * Math.PI) * 50, P.sh[1] + Math.sin(u * Math.PI) * 50];
  }
  if (act === "dive") { const u = clamp(localT / 0.55, 0, 1); P.lay = easeOut(u) * 85; P.sh = [lerp(P.sh[0], 160, u), lerp(P.sh[1], 160, u)]; P.hip = [lerp(P.hip[0], 25, u), lerp(P.hip[1], 10, u)]; }
  P.breath = Math.sin(t * 2.3 + a.seed);
  return P;
}

function mixPose(A, B, u) {
  const o = {};
  for (const key of new Set([...Object.keys(A), ...Object.keys(B)])) {
    const x = A[key], y = B[key];
    if (Array.isArray(x) && Array.isArray(y) && typeof x[0] === "number") o[key] = x.map((v, i) => lerp(v, y[i], u));
    else if (typeof x === "number" && typeof y === "number") o[key] = lerp(x, y, u);
    else o[key] = u < 0.5 ? (x !== undefined ? x : y) : (y !== undefined ? y : x);
  }
  return o;
}

const D2R = Math.PI / 180;
function applyPose(a, P) {
  a.R.sh.rotation.z = P.sh[1] * D2R; a.L.sh.rotation.z = -P.sh[0] * D2R;
  a.R.el.rotation.z = P.el[1] * D2R; a.L.el.rotation.z = -P.el[0] * D2R;
  a.RL.hp.rotation.z = P.hip[1] * D2R; a.LL.hp.rotation.z = -P.hip[0] * D2R;
  a.RL.kn.rotation.z = -(P.kn[1] || 0) * D2R; a.LL.kn.rotation.z = (P.kn[0] || 0) * D2R;
  a.torsoG.rotation.z = -(P.lean || 0) * D2R * 0.6;
  a.torsoG.scale.y = 1 + (P.breath || 0) * 0.01;
  a.neck.rotation.z = (P.head || 0) * D2R;
  a.body.position.y = -(P.drop || 0);
  a.body.rotation.z = (P.lay || 0) * D2R;
  a.body.position.x = -Math.sin((P.lay || 0) * D2R) * 0.05;
  const items = P.item || [null, null];
  for (const [side, it] of [[a.L, items[0]], [a.R, items[1]]]) if (side.lo.key !== (it || "")) { drawLower(a, side.lo, it); side.lo.key = it || ""; }
}

function drawAura(a, on, t) {
  const P = a.aura;
  clearPart(P);
  if (on) drawFire(P.g, P.px, 60, P.py, t, 190);
  P.tex.needsUpdate = true;
  P.m.visible = !!on;
}

function placeActors(shot, set, k, t) {
  const localT = t - shot.start;
  for (const ac of [...(shot.actors || []), ...(shot._keepActors || [])]) {
    const a = S3D.actors[ac.who]; if (!a) continue;
    let x = ac.x || 0, z = ac.z || 0;
    let walking = !!ac.to && k < 0.999;
    if (ac.to) { const u = ac.linear ? clamp(k, 0, 1) : ease(k); x = lerp(x, ac.to[0], u); z = lerp(z, ac.to[1], u); }
    if (ac.from) {                       // walking over from their spot in the shot before (at about 1.4 m/s)
      const d = Math.hypot(ac.from[0] - (ac.x || 0), ac.from[1] - (ac.z || 0)), dur = clamp(d / 1.4, 0.4, 1.6);
      if (localT < dur) { const u = ease(localT / dur); x = lerp(ac.from[0], ac.x || 0, u); z = lerp(ac.from[1], ac.z || 0, u); walking = true; }
    }
    if (ac.action === "dive") {   // a jump to the side and a landing in the dirt
      const u = clamp(localT / 0.55, 0, 1); x += (ac.dir || -1) * easeOut(u) * 1.1; z += easeOut(u) * 0.3;
      a.root.position.set(set.origin + x, Math.sin(u * Math.PI) * 0.45, z);
    } else a.root.position.set(set.origin + x, ac.y || 0, z);
    if (!a.clip) {                       // a cut through the body: a passenger shows above the window sill only
      a.clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1e5); S3D.renderer.localClippingEnabled = true;
      a.root.traverse((m) => { if (m.material) m.material.clippingPlanes = [a.clip]; });
    }
    a.clip.constant = 1e5;
    const ride = ac.in && (shot._items || []).find((q) => q.it.obj === ac.in);
    if (ride) {                          // a passenger at a window of a vehicle, on the camera's side
      const o = ride.o, size = (S3D.objs[ride.it.obj] || {}).size || [2.5, 3.5, 10];
      const cz = (o.userData.coachZ || [])[0], w = cz !== undefined ? o.userData.coachW : size[0];
      const h = cz !== undefined ? o.userData.coachH : size[1];
      const side = S3D.camera.position.x - set.origin >= o.position.x ? 1 : -1;
      // in a carriage: right in the middle of one of its 8 windows, the body cut at the window's lower edge
      const sill = o.position.y + h * (cz !== undefined ? 0.476 : 0.5);
      const wz = cz !== undefined ? cz + o.userData.coachL / 16 : clamp(ac.z || 0, -3, 3);
      a.root.position.set(set.origin + o.position.x + side * (w / 2 + 0.04), sill - (THIGH + SHIN + 9) * U - 0.15, o.position.z + wz);
      a.clip.constant = -sill;
    }
    let flip = !!ac.flip;
    const pic = ["push", "hug", "press", "point", "place"].includes(ac.pose) && (shot.items || []).filter((q) => q.kind === "obj")
      .sort((p, q) => Math.abs((p.x || 0) - x) - Math.abs((q.x || 0) - x))[0];
    if (pic) flip = (pic.x || 0) < x;      // reach toward the nearest object
    const s = ac.scale || 1; a.root.scale.set((flip ? -1 : 1) * s, s, s);
    a.root.lookAt(S3D.camera.position.x, a.root.position.y, S3D.camera.position.z);
    a.root.visible = true;
    // pose: blend from the pose this person had in the last shot
    const target = poseAt(Object.assign({}, ac, { walking }), a, k, t, localT);
    if (a.shotIdx !== shot.idx) { a.from = a.pose; a.shotIdx = shot.idx; }
    const xb = clamp(localT / 0.32, 0, 1), c1 = 1.5, c3 = c1 + 1;
    // ease-out-back, starting gently: a jump of the whole pose in one frame reads as a cut
    const bl = a.from ? 1 + c3 * Math.pow(ease(xb) - 1, 3) + c1 * Math.pow(ease(xb) - 1, 2) : 1;
    const P = a.from && xb < 1 ? mixPose(a.from, target, bl) : target;
    a.pose = P;
    applyPose(a, P);
    const r = rnd(a.seed + Math.floor(t / 3.3));
    const blinkAt = Math.floor(t / 3.3) * 3.3 + 0.4 + r() * 2.4;
    drawHeadPart(a, { t, face: ac.pose === "sleep" ? "happy" : (ac.face || "bored"), mouth: ac.mute ? 0 : talkLevel(ac.who, t),
      blink: Math.abs(t - blinkAt) < 0.07 ? 1 : 0, look: ac.look || 0, sweat: ac.sweat });
    drawAura(a, ac.fire, t);
    a.blob.visible = !(P.lay > 30);
  }
}

/* ---------- particles ---------- */
const PART_VERT = `
  attribute float aSeed; uniform float uTime; uniform float uRate; uniform float uHeight; uniform float uSpread;
  uniform float uSize; uniform float uScale; uniform float uTurb; uniform float uGrow; varying float vLife; varying float vSeed;
  void main(){
    float life = fract(aSeed * 7.13 + uTime * uRate * (0.7 + 0.6 * fract(aSeed * 3.1)));
    vec3 p = position; float a = aSeed * 43.0; float r = sqrt(fract(aSeed * 91.7)) * uSpread * uGrow;
    float k = KIND;
    if (k < 0.5) { p.x += cos(a) * r * (1. - life * 0.7); p.z += sin(a) * r * (1. - life * 0.7); p.y += pow(life, 0.8) * uHeight * uGrow;
                   p.x += sin(uTime * 7. + aSeed * 20.) * 0.04 * life * uTurb; }
    else if (k < 1.5) { p.x += cos(a) * r + sin(uTime * 2. + aSeed * 9.) * 0.25 * life * uTurb; p.z += sin(a) * r; p.y += life * uHeight * uGrow;
                        p.x += life * life * 0.6 * uTurb; }
    else { float sp = 0.4 + fract(aSeed * 13.3); p.x += cos(a) * r + cos(a) * life * 0.5 * sp * uTurb; p.z += sin(a) * r + sin(a) * life * 0.3 * sp;
           p.y += life * uHeight * sp * uGrow - life * life * 0.8; }
    vLife = life; vSeed = aSeed;
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    float sz = k < 0.5 ? uSize * (1.15 - life) * (0.6 + 0.8 * fract(aSeed * 5.7)) : k < 1.5 ? uSize * (0.35 + life * 1.3) : uSize * (1. - life);
    gl_PointSize = sz * uGrow * uScale / max(-mv.z, 0.05);
    gl_Position = projectionMatrix * mv;
  }`;
const PART_FRAG = `
  uniform float uAlpha; uniform float uBright; varying float vLife; varying float vSeed;
  void main(){
    vec2 q = gl_PointCoord - 0.5; float d = length(q); if (d > 0.5) discard;
    float k = KIND; float soft = smoothstep(0.5, 0.0, d);
    vec3 c; float a;
    if (k < 0.5) { c = mix(vec3(1.0, 0.95, 0.75), vec3(1.0, 0.55, 0.12), smoothstep(0.0, 0.35, vLife)); c = mix(c, vec3(0.75, 0.16, 0.05), smoothstep(0.35, 0.8, vLife));
                   c *= uBright; a = soft * (1. - smoothstep(0.55, 1.0, vLife)); }
    else if (k < 1.5) { c = mix(vec3(0.32, 0.3, 0.3), vec3(0.62, 0.6, 0.58), vLife); a = soft * 0.55 * smoothstep(0.0, 0.15, vLife) * (1. - vLife); }
    else { c = vec3(1.0, 0.8, 0.4) * 3.0; a = soft * (1. - vLife); }
    gl_FragColor = vec4(c, a * uAlpha);
  }`;
const EMITTERS = [];
const KINDS = { fire: 0, smoke: 1, embers: 2 };

function emitter(kind, n, opts) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const seeds = new Float32Array(n); const r = rnd((opts.seed || 1) * 977 + n);
  for (let i = 0; i < n; i++) seeds[i] = r();
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, 0), 12);
  const m = new THREE.ShaderMaterial({
    defines: { KIND: KINDS[kind].toFixed(1) },
    uniforms: { uTime: { value: 0 }, uRate: { value: opts.rate || 1.4 }, uHeight: { value: opts.height || 0.9 }, uSpread: { value: opts.spread || 0.18 },
      uSize: { value: opts.size || 0.22 }, uScale: { value: 900 }, uTurb: { value: opts.turb || 1 }, uGrow: { value: 1 }, uAlpha: { value: opts.alpha || 1 }, uBright: { value: opts.bright || 2.6 } },
    vertexShader: PART_VERT, fragmentShader: PART_FRAG, transparent: true, depthWrite: false,
    blending: kind === "smoke" ? THREE.NormalBlending : THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(geo, m); pts.frustumCulled = false; pts.renderOrder = kind === "smoke" ? 2 : 3;
  EMITTERS.push(pts);
  return pts;
}

// campfires and torches: flames, embers and smoke instead of cones
function flameMesh(p, x, y, z, s) {
  const grp = new THREE.Group(); grp.position.set(x, y, z); p.add(grp);
  grp.add(emitter("fire", Math.round(140 * Math.max(s, 0.4)), { seed: x * 3 + z, height: 0.85 * s, spread: 0.2 * s, size: 0.34 * s, rate: 1.5, bright: s < 0.5 ? 1.15 : 1.45, alpha: s < 0.5 ? 0.75 : 0.9 }));
  grp.add(emitter("embers", Math.round(30 * Math.max(s, 0.4)), { seed: x + z * 5, height: 2.2 * s, spread: 0.15 * s, size: 0.05, rate: 0.6 }));
  if (s > 0.5) { const sm = emitter("smoke", 60, { seed: x * 7 + z, height: 4.5 * s, spread: 0.25 * s, size: 1.0 * s, rate: 0.22, turb: 1.2, alpha: 0.7 }); sm.position.y = 0.6 * s; grp.add(sm); }
  const core = mesh(new THREE.SphereGeometry(0.12 * s, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffd27a }), 0, 0.08 * s, 0, grp, false); core.scale.y = 0.6;
  const l = new THREE.PointLight(0xffa050, 1.8 * s, 7 * s, 1.8); l.position.y = 0.7 * s; grp.add(l);
  (S3D.fires = S3D.fires || []).push({ grp, l, base: 1.8 * s, seed: x * 3 + z });
  return grp;
}

/* lightning crackling around a point (screen-space, drawn on the overlay) */
function drawLightning(g, w, h, sx, sy, t) {
  const r = rnd(Math.floor(t * 18) * 7 + 3);
  g.save(); g.shadowColor = "rgba(160,200,255,0.95)"; g.shadowBlur = 18; g.lineCap = "round"; g.lineJoin = "round";
  for (let b = 0; b < 6; b++) {
    let a = r() * Math.PI * 2, x = sx, y = sy; const len = (0.12 + r() * 0.22) * w;
    g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 9; s++) { a += (r() - 0.5) * 1.3; x += Math.cos(a) * len / 9; y += Math.sin(a) * len / 9 * 0.7; g.lineTo(x, y); }
    g.strokeStyle = "rgba(230,240,255,0.95)"; g.lineWidth = 2 + r() * 2.5; g.stroke();
  }
  g.restore();
}

/* ---------- light from the sky ---------- */
let PMREM = null;
function skyLight(set) {
  if (!PMREM) PMREM = new THREE.PMREMGenerator(S3D.renderer);
  if (!set._env) {
    const sc = new THREE.Scene();
    const sky = makeSky(); const U2 = sky.material.uniforms, tm = set.time;
    U2.top.value = col(tm.top); U2.bottom.value = col(tm.bottom); U2.clouds.value = 0; U2.stars.value = 0; U2.moon.value = 0;
    sc.add(sky);
    set._env = PMREM.fromScene(sc, 0.04).texture;
  }
  S3D.scene.environment = set._env;
}

/* ---------- post: depth of field, contact shadows, glow, motion blur, grade, grain ---------- */
const POST2 = `
  uniform sampler2D tColor; uniform sampler2D tDepth; uniform sampler2D tOver;
  uniform float near; uniform float far; uniform float focus; uniform float aperture; uniform float maxBlur;
  uniform vec2 px; uniform vec3 grade; uniform float iris; uniform float flash; uniform vec2 mblur; uniform float seed; uniform float sat;
  varying vec2 vUv;
  float lin(float d){ float z = d * 2. - 1.; return 2. * near * far / (far + near - z * (far - near)); }
  float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main(){
    float dz = lin(texture2D(tDepth, vUv).x);
    // contact shadows: darker where nearby things are in front (corners, under people and props)
    float occ = 0.;
    for (int i = 0; i < 12; i++) {
      float fi = float(i); float a = fi * 2.39996 + seed; float r = (6. + fi * 3.) / max(dz * 0.35, 0.6);
      float ds = lin(texture2D(tDepth, vUv + vec2(cos(a), sin(a)) * r * px).x);
      float diff = dz - ds; occ += smoothstep(0.03, 0.3, diff) * (1. - smoothstep(0.8, 2.5, diff)); }
    float ao = 1. - occ / 12. * 0.6;
    float coc = clamp(abs(dz - focus) / max(dz, 0.001) * aperture, 0., 1.) * maxBlur;
    vec3 c = vec3(0.); float tot = 0.;
    for (int i = 0; i < 28; i++) {
      float fi = float(i); float r = sqrt((fi + 0.5) / 28.); float a = fi * 2.39996;
      vec2 uv = vUv + vec2(cos(a), sin(a)) * r * coc * px + mblur * (fi / 27. - 0.5);
      // a blurred background must not spill over a sharp thing in front of it
      float ds = lin(texture2D(tDepth, uv).x);
      float w = ds > dz + 0.4 ? 0.08 : 1.0;
      c += texture2D(tColor, uv).rgb * w; tot += w; }
    c /= max(tot, 0.001);
    c *= ao;
    // glow around bright things (fire, the moon, lamps)
    vec3 b = vec3(0.);
    for (int i = 0; i < 24; i++) {
      float fi = float(i); float r = sqrt((fi + 0.5) / 24.) * 70.; float a = fi * 2.39996 + 0.7;
      vec2 uvb = vUv + vec2(cos(a), sin(a)) * r * px; float db = lin(texture2D(tDepth, uvb).x);
      vec3 s = texture2D(tColor, uvb).rgb; b += max(s - vec3(1.6), 0.) * (db > dz + 1.0 ? 0.15 : 1.0); }
    c += b / 24. * 1.2;
    c *= grade;
    float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, sat);
    c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0., 1.);
    c = pow(c, vec3(1. / 2.2));
    c = clamp((c - 0.5) * 1.12 + 0.5, 0., 1.);       // a firmer contrast, like the references (style.json look.contrast)
    float v = smoothstep(0.95, 0.35, length(vUv - 0.5) * 1.25); c *= mix(0.7, 1.0, v);
    vec4 o = texture2D(tOver, vUv); c = mix(c, o.rgb, o.a);
    c = mix(c, vec3(1.0, 0.97, 0.9), flash);
    if (iris < 1.5) { vec2 d = vUv - 0.5; d.y *= 1.7778; c *= smoothstep(iris, iris - 0.01, length(d)); }
    c += (h(vUv * 1000. + seed) - 0.5) * 0.025;
    gl_FragColor = vec4(c, 1.);
  }`;

function setupPost(W, H) {
  const depth = new THREE.DepthTexture(W, H); depth.type = THREE.UnsignedIntType;
  const rt = new THREE.WebGLRenderTarget(W, H, { depthTexture: depth, depthBuffer: true, type: THREE.HalfFloatType });
  const overCv = document.createElement("canvas"); overCv.width = W / 2; overCv.height = H / 2;
  const overTex = new THREE.CanvasTexture(overCv);
  const m = new THREE.ShaderMaterial({
    uniforms: { tColor: { value: rt.texture }, tDepth: { value: depth }, tOver: { value: overTex }, near: { value: 0.1 }, far: { value: 300 },
      focus: { value: 4 }, aperture: { value: 0.6 }, maxBlur: { value: 14 }, px: { value: new THREE.Vector2(1 / W, 1 / H) },
      grade: { value: new THREE.Vector3(1, 1, 1) }, iris: { value: 2 }, flash: { value: 0 }, mblur: { value: new THREE.Vector2(0, 0) }, seed: { value: 0 }, sat: { value: 1.1 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }",
    fragmentShader: POST2, depthTest: false, depthWrite: false,
  });
  const scene = new THREE.Scene(); scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m));
  S3D.post = { rt, m, scene, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), overCv, overG: overCv.getContext("2d"), overTex };
}

/* the references' camera speeds up fast, cruises and settles slowly (style.json camera.move_curve, 20 speeds
   from start to stop): its running sum is where the camera is along a move at k (0-1) */
function styleEase(k) {
  if (S3D._ease === undefined) {
    const sp = ((S3D.spec.style || {}).camera || {}).move_curve;
    if (sp && sp.length > 2) {
      const pos = [0]; for (let i = 1; i < sp.length; i++) pos.push(pos[i - 1] + (sp[i - 1] + sp[i]) / 2);
      S3D._ease = pos.map((v) => v / pos[pos.length - 1]);
    } else S3D._ease = null;
  }
  const P = S3D._ease; if (!P) return ease(k);
  const x = clamp(k, 0, 1) * (P.length - 1), i = Math.min(Math.floor(x), P.length - 2);
  return lerp(P[i], P[i + 1], x - i);
}

/* how a shot joins the one before: a glide inside the same place (the references cut only ~3.4 times a minute),
   an iris when the storyboard asks for it, and between places a whip or a hard cut in the references' proportion
   (~4 whips to ~3.4 cuts a minute) */
function joinOf(i) {
  const shot = S3D.shots[i], prev = S3D.shots[i - 1];
  if (shot._join) return shot._join;
  let tr = "cut";
  if (!prev) tr = "cut";
  else if (shot.tr === "iris") tr = "iris";
  else if (S3D.spec.manual && ["cut", "whip", "glide"].includes(shot.tr)) tr = shot.tr;   // a hand-made shot says how it joins
  else if (prev.set === shot.set) tr = "glide";
  else {
    const cam = (S3D.spec.style || {}).camera || {}, w = (cam.whips_per_minute || {}).value || 4, c = (cam.cuts_per_minute || {}).value || 3.4;
    tr = rnd(i * 7919 + 13)() < w / (w + c) ? "whip" : "cut";
  }
  return (shot._join = tr);
}

/* ---------- the camera on a gentle curve ---------- */
function camAt(shot, set, k) {
  const c = shot.cam || (shot._cam = shot._cam || viewCam(shot));
  const u = c.ease === "out" ? easeOut(k) : c.ease === "in" ? easeIn(k) : styleEase(k);
  const p0 = V(c.p || [0, 1.5, 5]), l = V(c.l || [0, 1.3, 0]);
  let p = p0.clone();
  if (c.p2) {
    const p2 = V(c.p2), mid = p0.clone().lerp(p2, 0.5);
    const d = p2.clone().sub(p0); const side = new THREE.Vector3(-d.z, 0, d.x).normalize().multiplyScalar(d.length() * (c.arc !== undefined ? c.arc : 0.18));
    const ctl = mid.add(side);
    p = p0.clone().multiplyScalar((1 - u) * (1 - u)).add(ctl.multiplyScalar(2 * u * (1 - u))).add(p2.multiplyScalar(u * u));
  }
  if (c.l2) l.lerp(V(c.l2), u);
  if (c.follow) { const dz = vehicleZ(c.follow, k) - (c.follow.z || 0); p.z += dz; l.z += dz; }   // rides along with a vehicle
  const fov = lerp(c.fov || 40, c.fov2 || c.fov || 40, u);
  p.x += set.origin; l.x += set.origin;
  // a hand-held feel: a slow, small drift
  p.x += Math.sin(k * 3.1 + shot.idx) * 0.015; p.y += Math.sin(k * 2.3 + shot.idx * 2) * 0.012;
  if (c.shake) { const s = c.shake * (1 - k * 0.6); p.x += Math.sin(k * 90) * s; p.y += Math.cos(k * 77) * s; }
  if (shot.impact !== undefined) {
    const dt = k * (shot.end - shot.start) - shot.impact;
    if (dt > 0 && dt < 0.6) { const f = Math.pow(1 - dt / 0.6, 2) * (shot.impactSize || 0.07); p.x += Math.sin(dt * 95) * f; p.y += Math.cos(dt * 83) * f; l.x += Math.sin(dt * 70) * f * 0.5; }
  }
  return { p, l, fov, roll: lerp(c.roll || 0, c.roll2 !== undefined ? c.roll2 : (c.roll || 0), u), focus: c.focus };
}

/* ---------- frames ---------- */
function s3dFrame(t) {
  const shots = S3D.shots;
  let i = shots.findIndex((s) => t < s.end); if (i < 0) i = shots.length - 1;
  const shot = shots[i];
  const set = S3D.sets[shot.set] || Object.values(S3D.sets)[0];
  const k = (t - shot.start) / Math.max(shot.end - shot.start, 0.01);
  let cam = camAt(shot, set, k);
  const prev = shots[i - 1];
  const tr = joinOf(i);
  const pset = prev ? S3D.sets[prev.set] || set : set;
  if (tr === "glide" && prev && shot._trDur === undefined) {   // a longer way takes a little longer
    const a = camAt(prev, pset, 1).p, b = camAt(shot, set, 0).p;
    // the references' glide to a new framing: ~1-1.3 s (10-12 frames speeding up, 3-4 at full speed, 12-15
    // slowing down), then the camera keeps drifting slowly in the new shot
    const dur = shot.end - shot.start;
    shot._trDur = clamp(0.9 + a.distanceTo(b) * 0.05, 0.9, Math.min(1.3, dur * 0.6));
  }
  const TR = shot.trDur || (tr === "glide" ? shot._trDur : tr === "whip" ? 0.14 : 0.5);   // a whip is ~8 frames: 4 out, 4 in
  let irisV = 2, flash = 0;
  const into = t - shot.start;
  if (prev && into < TR) {
    const u = into / TR;
    if (tr === "glide") {
      const from = camAt(prev, pset, 1); const e = styleEase(u);
      cam = { p: from.p.clone().lerp(cam.p, e), l: from.l.clone().lerp(cam.l, e), fov: lerp(from.fov, cam.fov, e), roll: lerp(from.roll, cam.roll, e), focus: cam.focus };
    } else if (tr === "whip") { cam.l.x += (1 - easeOut(u)) * 6; }
    else if (tr === "iris") { irisV = lerp(0.0, 1.2, easeOut(u)); }
  }
  const next = shots[i + 1];                              // a whip starts in this shot: the camera rushes away
  if (next && joinOf(i + 1) === "whip" && t > shot.end - 0.14) cam.l.x -= easeIn((t - (shot.end - 0.14)) / 0.14) * 6;
  if (shot.irisOut && k > 0.8) irisV = Math.min(irisV, lerp(1.2, 0.0, easeIn((k - 0.8) / 0.2)));
  if (shot.flash !== undefined) flash = Math.max(flash, Math.max(0, 1 - Math.abs(t - (shot.start + shot.flash)) * 6) * 0.6);
  drawFrame(shot, set, k, t, cam, irisV, flash);
  return i;
}

/* everything after the camera is known: light, people, things, effects, post, the picture */
function drawFrame(shot, set, k, t, cam, irisV, flash) {
  applyTime(set.time);
  skyLight(set);
  // a little less colour than before: the references' saturation is 43/100 (style.json look.saturation)
  S3D.post.m.uniforms.sat.value = (set.time.sat !== undefined ? set.time.sat : 1.1) * 0.85;
  S3D.hemi.intensity *= 0.6;   // the sky's own light does part of the fill now

  const C = S3D.camera;
  C.position.copy(cam.p); C.fov = cam.fov; C.updateProjectionMatrix();
  C.up.set(Math.sin(cam.roll || 0), Math.cos(cam.roll || 0), 0); C.lookAt(cam.l);
  S3D.sky.position.copy(C.position);
  const sp = set.time.sunPos; S3D.sun.position.set(cam.l.x + sp[0], sp[1], cam.l.z + sp[2]); S3D.sun.target.position.copy(cam.l);
  // motion blur from how far the view turned since the last frame
  const fwd = new THREE.Vector3(); C.getWorldDirection(fwd);
  let mb = new THREE.Vector2(0, 0);
  if (S3D.prevFwd && S3D.prevT !== undefined && t - S3D.prevT < 0.1) {
    const yaw = Math.atan2(fwd.x, -fwd.z) - Math.atan2(S3D.prevFwd.x, -S3D.prevFwd.z);
    const pitch = Math.asin(clamp(fwd.y, -1, 1)) - Math.asin(clamp(S3D.prevFwd.y, -1, 1));
    const vfov = C.fov * D2R, hfov = 2 * Math.atan(Math.tan(vfov / 2) * C.aspect);
    mb.set(clamp(yaw / hfov, -0.08, 0.08) * 0.8, clamp(-pitch / vfov, -0.08, 0.08) * 0.8);
  }
  S3D.prevFwd = fwd.clone(); S3D.prevT = t;

  for (const a of Object.values(S3D.actors)) a.root.visible = false;
  for (const hm of S3D.horses) hm.visible = false;
  S3D.bullet.visible = false;
  if (S3D.sparks) { S3D.sparks.visible = !!shot.sparkles; S3D.sparks.material.opacity = 0.6 + 0.4 * Math.abs(Math.sin(t * 7)); }
  if (S3D.ship) S3D.ship.rotation.x = 0.1 + Math.sin(t * 0.4) * 0.05;
  for (const sh of S3D.shots) for (const { o } of sh._items || []) o.visible = false;
  updateItems(shot, k, t);
  for (const q of shot._keepItems || []) q.o.visible = true;   // things from the shots before in this place stay
  for (const f of S3D.fires || []) { const w = Math.sin(t * 13 + f.seed) * 0.5 + Math.sin(t * 7.3 + f.seed * 2) * 0.5; f.grp.scale.y = 1 + w * 0.12; f.l.intensity = f.base * (0.85 + w * 0.15); }
  for (const fl of S3D.flags || []) {     // banners wave in the wind
    const pos = fl.geo.attributes.position, b = fl.base;
    for (let j = 0; j < pos.count; j++) { const x0 = b[j * 3], y0 = b[j * 3 + 1]; const off = (x0 + 0.3) / 0.6; pos.setZ(j, Math.sin(t * 3 + y0 * 2.2 + off * 3 + fl.seed) * 0.08 * off); }
    pos.needsUpdate = true; fl.geo.computeVertexNormals();
  }
  placeActors(shot, set, k, t);
  holdItems(shot);
  updateDoors(shot, set, k);
  if (S3D.onFrame) S3D.onFrame(shot, set, k, t);   // the story's own moving parts
  const projScale = S3D.renderer.domElement.height * 0.5 / Math.tan(C.fov * D2R * 0.5);
  for (const e of EMITTERS) { e.material.uniforms.uTime.value = t; e.material.uniforms.uScale.value = projScale; }
  for (const { it, o } of shot._items || []) {
    if (o.userData.spark && !o.userData.em) {            // a burning fuse throws sparks
      const em = emitter("embers", 60, { seed: 5, height: 0.35, spread: 0.02, size: 0.035, rate: 2.4, turb: 0.6 });
      const fl = emitter("fire", 40, { seed: 9, height: 0.12, spread: 0.02, size: 0.09, rate: 3 });
      o.userData.spark.add(em); o.userData.spark.add(fl); o.userData.em = em; o.userData.spark.material.color = col("#fff6c0");
    }
    if (o.userData.boom && !o.userData.em) {             // the explosion, built once
      o.userData.boom.material.opacity = 0.0;
      const fb = emitter("fire", 1400, { seed: 11, height: 3.5, spread: 3.0, size: 3.4, rate: 1.1, turb: 2.5, bright: 1.35 });
      const stem = emitter("smoke", 500, { seed: 12, height: 12, spread: 1.3, size: 6, rate: 0.4, turb: 1.5, alpha: 0.9 });
      const cap = emitter("smoke", 700, { seed: 14, height: 3, spread: 6, size: 9, rate: 0.3, turb: 4, alpha: 0.95 });
      const capFire = emitter("fire", 600, { seed: 15, height: 2.5, spread: 5, size: 3.6, rate: 0.8, turb: 3, bright: 1.1 });
      const emb = emitter("embers", 500, { seed: 13, height: 14, spread: 2, size: 0.4, rate: 0.7, turb: 9 });
      const ring = mesh(new THREE.RingGeometry(0.8, 1.0, 64), new THREE.MeshBasicMaterial({ color: 0xffd6a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, 0.3, 0, o, false);
      ring.rotation.x = -Math.PI / 2;
      for (const e of [fb, stem, emb]) o.add(e);
      const capG = new THREE.Group(); capG.add(cap); capG.add(capFire); o.add(capG);
      o.userData.em = { fb, stem, cap, capFire, capG, emb, ring };
    }
    if (o.userData.em && !Array.isArray(o.userData.em) && o.userData.em.fb) {
      const E = o.userData.em, dt = k * (shot.end - shot.start);
      const u1 = clamp(dt / 0.5, 0, 1), u2 = clamp((dt - 0.3) / 2.2, 0, 1);
      E.fb.material.uniforms.uGrow.value = 0.2 + easeOut(u1) * 1.4; E.fb.material.uniforms.uAlpha.value = 1 - u2 * 0.7;
      E.stem.material.uniforms.uGrow.value = 0.1 + easeOut(u2) * 1.2;
      E.capG.position.y = 2 + easeOut(u2) * 13;            // the cap rises on top of the stem: a mushroom
      E.cap.material.uniforms.uGrow.value = 0.3 + easeOut(u2) * 1.1; E.capFire.material.uniforms.uGrow.value = 0.3 + easeOut(u2) * 1.0;
      E.capFire.material.uniforms.uAlpha.value = 1 - u2 * 0.8;
      E.emb.material.uniforms.uGrow.value = 0.3 + easeOut(u1) * 1.2;
      const ur = clamp(dt / 1.1, 0, 1); E.ring.scale.setScalar(1 + easeOut(ur) * 34); E.ring.material.opacity = (1 - ur) * 0.9;
      if (o.userData.light) o.userData.light.intensity = Math.max(0, 1 - dt / 1.6) * 25;
    }
  }
  (shot.horses || []).forEach((hh, j) => {
    const m = S3D.horses[j % S3D.horses.length]; const u = ease(k);
    m.position.set(set.origin + lerp(hh.x, hh.to ? hh.to[0] : hh.x, u), Math.abs(Math.sin(t * 9 + j)) * 0.08, lerp(hh.z, hh.to ? hh.to[1] : hh.z, u));
    m.scale.set(hh.flip ? -1 : 1, 1, 1); m.lookAt(C.position.x, m.position.y, C.position.z); m.visible = true;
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
  P.m.uniforms.mblur.value.copy(mb); P.m.uniforms.seed.value = (t * 37.13) % 17;
  drawOverlay(shot, t);
  if (shot.lightning) {                                  // crackling around the shot's first item
    const it = (shot._items || [])[0];
    if (it) { const v = new THREE.Vector3(); it.o.getWorldPosition(v); v.y += 0.3; v.project(C);
      const g = P.overG, w = P.overCv.width, h = P.overCv.height;
      drawLightning(g, w, h, (v.x * 0.5 + 0.5) * w, (0.5 - v.y * 0.5) * h, t); P.overTex.needsUpdate = true; }
  }
  const R = S3D.renderer;
  R.setRenderTarget(P.rt); R.render(S3D.scene, C);
  R.setRenderTarget(null); R.render(P.scene, P.cam);
}

window.s3dFrame = s3dFrame;
