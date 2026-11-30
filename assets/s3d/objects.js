/* The story's objects as real 3D models (a vending machine, a crosswalk button, a car...). Gemini writes a small
   build script for each one with the kit below; the engine builds it once, then places a copy in every shot that
   shows it and animates its named parts (a spinning spiral, a pressed button, a glowing beam, a bag that drops).
   Loaded after renderer.js and rig.js. */

const OBJ_UNIT = 1;

// "#d62828", "d62828", "0xd62828" or 0xd62828 -> "#d62828"
function kitColor(c) {
  if (typeof c === "number") return "#" + c.toString(16).padStart(6, "0");
  const s = String(c || "#cccccc").trim();
  if (/^0x[0-9a-f]{6}$/i.test(s)) return "#" + s.slice(2);
  if (/^[0-9a-f]{6}$/i.test(s)) return "#" + s;
  return s;
}

/* ---------- surfaces drawn on a canvas (no picture files): o.tex on any piece ----------
   each kind: [metres per tile, roughness, metalness, how to draw it over the base colour] */
const shadeC = (c, k) => { const x = col(c); return "#" + (k < 0 ? x.multiplyScalar(1 + k) : x.lerp(col("#ffffff"), k)).getHexString(); };
const TEXTURES = {
  wood: [0.9, 0.78, 0, (g, w, h, c, r) => {
    for (let y = 0; y < h; y += 2) { g.fillStyle = shadeC(c, (r() - 0.5) * 0.16); g.fillRect(0, y, w, 2); }
    for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(40,20,5,${0.08 + r() * 0.14})`; g.lineWidth = 1 + r() * 2; const y = r() * h;
      g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 14, w * 0.7, y + (r() - 0.5) * 14, w, y + (r() - 0.5) * 6); g.stroke(); }
    for (let i = 0; i < 5; i++) { g.fillStyle = "rgba(50,25,8,0.35)"; g.beginPath(); g.ellipse(r() * w, r() * h, 6 + r() * 6, 3 + r() * 2, 0, 0, 7); g.fill(); }
    g.fillStyle = "rgba(30,15,5,0.55)"; for (let y = 0; y < h; y += 64) g.fillRect(0, y, w, 3);   // plank seams
  }],
  metal: [1.0, 0.4, 0.75, (g, w, h, c, r) => {
    for (let i = 0; i < 2600; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.05)" : "rgba(0,0,0,0.06)"; g.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2); }
    const grd = g.createLinearGradient(0, 0, 0, h); grd.addColorStop(0, "rgba(255,255,255,0.06)"); grd.addColorStop(1, "rgba(0,0,0,0.12)"); g.fillStyle = grd; g.fillRect(0, 0, w, h);
  }],
  brushed: [0.6, 0.3, 0.9, (g, w, h, c, r) => {
    for (let i = 0; i < 900; i++) { g.strokeStyle = r() < 0.5 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.10)"; g.lineWidth = 0.6 + r();
      const y = r() * h; g.beginPath(); g.moveTo(r() * w * 0.3, y); g.lineTo(w * (0.6 + r() * 0.4), y); g.stroke(); }
  }],
  rust: [0.8, 0.9, 0.35, (g, w, h, c, r) => {
    for (let i = 0; i < 160; i++) { const x = r() * w, y = r() * h, s = 4 + r() * 22;
      const grd = g.createRadialGradient(x, y, 0, x, y, s); grd.addColorStop(0, `rgba(${120 + r() * 60},${50 + r() * 30},20,0.55)`); grd.addColorStop(1, "rgba(120,60,20,0)");
      g.fillStyle = grd; g.fillRect(x - s, y - s, s * 2, s * 2); }
    for (let i = 0; i < 1200; i++) { g.fillStyle = `rgba(60,25,10,${r() * 0.25})`; g.fillRect(r() * w, r() * h, 2, 2); }
  }],
  paint: [1.4, 0.5, 0.1, (g, w, h, c, r) => {
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(255,255,255,${0.05 + r() * 0.1})`; g.lineWidth = 0.8; const x = r() * w, y = r() * h;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 40, y + (r() - 0.5) * 12); g.stroke(); }
    for (let i = 0; i < 5; i++) { g.fillStyle = shadeC(c, -0.35) + "99"; const x = r() * w, y = h * (0.55 + r() * 0.45); g.beginPath();   // a few worn spots, low down
      for (let k = 0; k < 7; k++) { const a = k / 7 * 6.28, rr = 1.5 + r() * 4; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); }
    const grd = g.createLinearGradient(0, h * 0.6, 0, h); grd.addColorStop(0, "rgba(40,30,20,0)"); grd.addColorStop(1, "rgba(40,30,20,0.25)"); g.fillStyle = grd; g.fillRect(0, 0, w, h);
  }],
  brick: [1.0, 0.92, 0, (g, w, h, c, r) => {
    g.fillStyle = "#b9b1a4"; g.fillRect(0, 0, w, h);
    const bh = h / 8, bw = w / 4;
    for (let row = 0; row < 8; row++) for (let k = -1; k < 5; k++) {
      const x = k * bw + (row % 2 ? bw / 2 : 0); g.fillStyle = shadeC(c, (r() - 0.5) * 0.25); g.fillRect(x + 3, row * bh + 3, bw - 6, bh - 6);
      g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(x + 3, row * bh + bh - 8, bw - 6, 5); }
  }],
  concrete: [1.6, 0.95, 0, (g, w, h, c, r) => {
    for (let i = 0; i < 4000; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.08)"; g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3); }
    g.strokeStyle = "rgba(0,0,0,0.25)"; g.lineWidth = 1; for (let i = 0; i < 3; i++) { let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 6; k++) { x += (r() - 0.5) * 40; y += r() * 30; g.lineTo(x, y); } g.stroke(); }
  }],
  fabric: [0.25, 1.0, 0, (g, w, h, c, r) => {
    for (let x = 0; x < w; x += 4) { g.fillStyle = "rgba(0,0,0,0.08)"; g.fillRect(x, 0, 2, h); }
    for (let y = 0; y < h; y += 4) { g.fillStyle = "rgba(255,255,255,0.06)"; g.fillRect(0, y, w, 2); }
  }],
  rubber: [0.4, 0.92, 0, (g, w, h, c, r) => {
    for (let i = 0; i < 2000; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.05})`; g.fillRect(r() * w, r() * h, 2, 2); }
  }],
  plastic: [1.0, 0.32, 0, (g, w, h, c, r) => {
    for (let i = 0; i < 600; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.04})`; g.fillRect(r() * w, r() * h, 2, 2); }
  }],
  hazard: [0.5, 0.55, 0, (g, w, h, c, r) => {
    g.fillStyle = "#f2c200"; g.fillRect(0, 0, w, h); g.fillStyle = "#1c1a19";
    for (let k = -2; k < 6; k++) { g.beginPath(); g.moveTo(k * 64, 0); g.lineTo(k * 64 + 32, 0); g.lineTo(k * 64 + 32 + h, h); g.lineTo(k * 64 + h, h); g.fill(); }
  }],
  checker: [0.5, 0.6, 0, (g, w, h, c, r) => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if ((x + y) % 2) { g.fillStyle = shadeC(c, -0.55); g.fillRect(x * w / 4, y * h / 4, w / 4, h / 4); }
  }],
  tiles: [0.8, 0.35, 0, (g, w, h, c, r) => {
    g.fillStyle = shadeC(c, -0.3); g.fillRect(0, 0, w, h);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = shadeC(c, (r() - 0.5) * 0.1); g.fillRect(x * w / 4 + 2, y * h / 4 + 2, w / 4 - 4, h / 4 - 4); }
  }],
};
const TEX_CACHE = {};
function kitTexture(kind, color) {
  const key = kind + "|" + color;
  if (!TEX_CACHE[key]) {
    const [tile, , , draw] = TEXTURES[kind];
    const r = rnd(color.length * 131 + kind.length * 17 + 7);
    TEX_CACHE[key] = canvasTex(256, 256, (g, w, h) => { g.fillStyle = color; g.fillRect(0, 0, w, h); draw(g, w, h, color, r); }, [1 / tile, 1 / tile]);
  }
  return TEX_CACHE[key];
}

function makeKit(root) {
  const mats = {};
  const material = (color, o) => {
    color = kitColor(color);
    const tex = TEXTURES[o.tex] ? o.tex : "";
    const T = tex ? TEXTURES[tex] : null;
    const rough = o.rough !== undefined ? o.rough : T ? T[1] : 0.55, metal = o.metal !== undefined ? o.metal : T ? T[2] : 0;
    const key = [color, metal, rough, o.glow || 0, tex].join("|");
    if (!mats[key]) {
      const c = col(color || "#cccccc");
      mats[key] = new THREE.MeshStandardMaterial({ color: tex ? col("#ffffff") : c, map: tex ? kitTexture(tex, color) : null,
        metalness: metal, roughness: rough, emissive: o.glow ? c : col("#000000"), emissiveIntensity: o.glow || 0 });
    }
    return o.glow ? mats[key].clone() : mats[key];   // glowing parts get their own material (they pulse)
  };
  const place = (m, x, y, z, o) => {
    o = o || {};
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
    if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; }
    if (o.name) { m.name = String(o.name); m.userData.part = true; }
    m.userData.axis = o.axis || m.userData.axis || "y";
    if (o.shell) m.userData.shell = true;
    (o.parent || root).add(m);
    return m;
  };
  const geoMesh = (geo, color, o) => new THREE.Mesh(geo, material(color, o || {}));
  const K = {
    box(w, h, d, color, x, y, z, o) { return place(geoMesh(roundBox(w, h, d), color, o), x, y, z, o); },
    cyl(rt, rb, h, color, x, y, z, o) { return place(geoMesh(new THREE.CylinderGeometry(rt, rb, h, (o && o.seg) || 28), color, o), x, y, z, o); },
    sphere(r, color, x, y, z, o) { return place(geoMesh(new THREE.SphereGeometry(r, 32, 20), color, o), x, y, z, o); },
    cone(r, h, color, x, y, z, o) { return place(geoMesh(new THREE.ConeGeometry(r, h, 28), color, o), x, y, z, o); },
    torus(R, r, color, x, y, z, o) { return place(geoMesh(new THREE.TorusGeometry(R, r, 14, 40), color, o), x, y, z, o); },
    lathe(pts, color, x, y, z, o) {
      const g = new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(Math.max(p[0], 0.0001), p[1])), 32);
      return place(geoMesh(g, color, o), x, y, z, o);
    },
    extrude(pts, depth, color, x, y, z, o) {
      const s = new THREE.Shape(); pts.forEach((p, i) => (i ? s.lineTo(p[0], p[1]) : s.moveTo(p[0], p[1])));
      const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: Math.min(0.01, depth * 0.2), bevelThickness: Math.min(0.01, depth * 0.2), bevelSegments: 2 });
      g.translate(0, 0, -depth / 2);
      return place(geoMesh(g, color, o), x, y, z, o);
    },
    tube(pts, r, color, o) {
      const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
      return place(geoMesh(new THREE.TubeGeometry(curve, Math.max(24, pts.length * 12), r, 10), color, o), 0, 0, 0, o);
    },
    helix(R, wire, length, turns, color, x, y, z, o) {
      o = Object.assign({ axis: "z" }, o || {});
      const pts = [], n = Math.max(40, Math.round(turns * 32));
      for (let i = 0; i <= n; i++) {
        const u = i / n, a = u * turns * Math.PI * 2, along = (u - 0.5) * length;
        const p = o.axis === "x" ? [along, Math.cos(a) * R, Math.sin(a) * R] : o.axis === "y" ? [Math.cos(a) * R, along, Math.sin(a) * R] : [Math.cos(a) * R, Math.sin(a) * R, along];
        pts.push(new THREE.Vector3(p[0], p[1], p[2]));
      }
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n * 2, wire, 8);
      return place(geoMesh(g, color, Object.assign({ metal: 0.8, rough: 0.3 }, o)), x, y, z, o);
    },
    glass(w, h, d, x, y, z, o) {
      const m = new THREE.Mesh(roundBox(w, h, d), new THREE.MeshStandardMaterial({ color: col("#cfe8f5"), metalness: 0, roughness: 0.05,
        transparent: true, opacity: 0.22, depthWrite: false }));
      const r = place(m, x, y, z, o); r.castShadow = false; return r;
    },
    label(text, w, h, bg, fg, x, y, z, o) {
      const W = 512, H = Math.max(32, Math.round(512 * h / w));
      const tex = canvasTex(W, H, (g) => {
        g.fillStyle = kitColor(bg || "#ffffff"); g.fillRect(0, 0, W, H);
        g.fillStyle = kitColor(fg || "#1c1a19"); g.textAlign = "center"; g.textBaseline = "middle";
        let size = H * 0.7; g.font = `900 ${size}px Arial Black, Arial, sans-serif`;
        while (g.measureText(String(text)).width > W * 0.9 && size > 8) { size -= 2; g.font = `900 ${size}px Arial Black, Arial, sans-serif`; }
        g.fillText(String(text), W / 2, H / 2 + size * 0.04);
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6,
        emissive: col("#ffffff"), emissiveMap: tex, emissiveIntensity: (o && o.glow) || 0.15 }));
      return place(m, x, y, z, o);
    },
    light(color, intensity, x, y, z, o) {
      const l = new THREE.PointLight(col(kitColor(color || "#ffffff")), intensity || 1, 3, 2);
      return place(l, x, y, z, o);
    },
    group(x, y, z, o) { return place(new THREE.Group(), x, y, z, o); },

    // ---- detailed parts made of several pieces (each returns its group; o.name / o.axis / o.shell apply to it)
    wheel(r, width, color, x, y, z, o) {           // a wheel turning around X: tyre, rim, spokes, hub, bolts
      o = Object.assign({ axis: "x" }, o || {});
      const g = K.group(x, y, z, o), side = { parent: g, rz: Math.PI / 2 };
      const n = o.spokes === undefined ? 8 : o.spokes, rim = o.rim || "#c9ccd2";
      K.cyl(r, r, width, o.tyre || "#26262a", 0, 0, 0, Object.assign({ tex: "rubber" }, side));
      K.cyl(r * 0.72, r * 0.72, width * 1.04, color || rim, 0, 0, 0, Object.assign({ metal: 0.7, rough: 0.35 }, side));
      for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2;
        K.box(width * 1.1, r * 0.06, r * 0.66, rim, 0, Math.sin(a) * r * 0.36, Math.cos(a) * r * 0.36, { parent: g, rx: -a, metal: 0.8, rough: 0.3 }); }
      K.cyl(r * 0.2, r * 0.2, width * 1.2, "#3a3b40", 0, 0, 0, Object.assign({ metal: 0.8 }, side));
      for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2;
        K.cyl(r * 0.035, r * 0.035, width * 1.3, "#d8dade", 0, Math.sin(a) * r * 0.12, Math.cos(a) * r * 0.12, Object.assign({ metal: 0.9 }, side)); }
      return g;
    },
    rivets(x0, y0, z0, x1, y1, z1, n, r, color, o) {   // a row of n round bolt heads from one point to another
      const g = K.group(0, 0, 0, o);
      for (let i = 0; i < n; i++) { const u = n > 1 ? i / (n - 1) : 0.5;
        K.sphere(r, color || "#9a9ca2", x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, z0 + (z1 - z0) * u, { parent: g, metal: 0.8, rough: 0.35 }); }
      return g;
    },
    panel(w, h, color, x, y, z, o) {                // a flat panel facing +Z with a raised frame and corner bolts
      o = o || {}; const g = K.group(x, y, z, o), d = o.d || 0.03, f = Math.min(w, h) * 0.06, dark = shadeC(kitColor(color), -0.25);
      K.box(w, h, d, color, 0, 0, 0, { parent: g, tex: o.tex });
      for (const [bw, bh, bx, by] of [[w, f, 0, h / 2 - f / 2], [w, f, 0, -h / 2 + f / 2], [f, h, w / 2 - f / 2, 0], [f, h, -w / 2 + f / 2, 0]])
        K.box(bw, bh, d * 0.6, dark, bx, by, d * 0.55, { parent: g, tex: o.tex });
      for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) K.sphere(f * 0.35, "#b8bbc2", sx * (w / 2 - f / 2), sy * (h / 2 - f / 2), d * 0.9, { parent: g, metal: 0.85 });
      return g;
    },
    grille(w, h, n, color, x, y, z, o) {            // a vent: a frame with n tilted slats, facing +Z
      o = o || {}; const g = K.group(x, y, z, o), d = o.d || 0.05;
      K.box(w, h, d * 0.3, "#1c1c20", 0, 0, -d * 0.3, { parent: g });
      for (let i = 0; i < n; i++) K.box(w * 0.92, h / n * 0.5, d * 0.5, color, 0, -h / 2 + (i + 0.5) * h / n, 0, { parent: g, rx: -0.5, metal: 0.5, rough: 0.4 });
      for (const [bw, bh, bx, by] of [[w, h * 0.06, 0, h / 2], [w, h * 0.06, 0, -h / 2], [w * 0.05, h, w / 2, 0], [w * 0.05, h, -w / 2, 0]])
        K.box(bw, bh, d, color, bx, by, 0, { parent: g, metal: 0.5 });
      return g;
    },
    lamp(r, color, x, y, z, o) {                    // a lamp facing +Z: metal housing, glowing lens, real light
      o = o || {}; const g = K.group(x, y, z, o), c = kitColor(color || "#fff2b0");
      K.cyl(r * 1.15, r * 1.3, r * 0.9, o.housing || "#2c2d32", 0, 0, -r * 0.3, { parent: g, rx: Math.PI / 2, metal: 0.7, rough: 0.35 });
      K.torus(r * 1.08, r * 0.12, "#c9ccd2", 0, 0, r * 0.16, { parent: g, metal: 0.9, rough: 0.25 });
      K.sphere(r, c, 0, 0, 0, { parent: g, glow: o.glow || 1.6 });
      K.light(c, o.power || 3, 0, 0, r * 1.5, { parent: g });
      return g;
    },
    screen(w, h, text, bg, fg, x, y, z, o) {         // a glowing display in a dark bezel, facing +Z
      o = o || {}; const g = K.group(x, y, z, o);
      K.box(w * 1.12, h * 1.2, 0.04, "#1a1b1f", 0, 0, -0.02, { parent: g, rough: 0.4 });
      K.label(text, w, h, bg || "#08261a", fg || "#39ff9a", 0, 0, 0.002, { parent: g, glow: 0.9 });
      return g;
    },
  };
  return K;
}

/* a moving part turns and falls around its own middle, wherever the script put its origin */
function recenter(m) {
  m.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(m); if (b.isEmpty()) return;
  const cl = m.worldToLocal(b.getCenter(new THREE.Vector3()));
  if (cl.length() < 1e-4) return;
  if (m.isMesh) m.geometry = m.geometry.clone().translate(-cl.x, -cl.y, -cl.z);   // shared (cached) shapes stay as they are
  else for (const ch of m.children) ch.position.sub(cl);
  m.position.copy(cl.clone().applyMatrix4(m.matrix));
  m.updateMatrixWorld(true);
}

/* fix a script's mistakes here instead of asking again: pieces with NaN numbers and stray pieces placed far away
   from the body are dropped (named moving parts are always kept); returns how many were dropped */
function repairObject(root) {
  root.updateMatrixWorld(true);
  const pieces = [];
  root.traverse((m) => { if (m.isMesh || m.isLine || m.isPoints) pieces.push(m); });
  const named = (m) => { for (let p = m; p && p !== root; p = p.parent) if (p.userData.part) return true; return false; };
  const drop = new Set(), ok = [];
  for (const m of pieces) {
    const b = new THREE.Box3().setFromObject(m);
    if (b.isEmpty() || ![b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].every(Number.isFinite)) drop.add(m);
    else ok.push([m, b]);
  }
  if (ok.length >= 8) {
    // pieces that touch (with a small gap allowed) form clusters; the body is the biggest cluster, and clusters
    // lying apart from it are mistakes (a cabinet put 4 m behind its machine)
    const all = new THREE.Box3(); for (const [, b] of ok) all.union(b);
    const gap = 0.04 * Math.max(...all.getSize(new THREE.Vector3()).toArray());
    const grown = ok.map(([, b]) => b.clone().expandByScalar(gap));
    const group = ok.map((_, i) => i);
    const find = (i) => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; };
    for (let i = 0; i < ok.length; i++)
      for (let j = i + 1; j < ok.length; j++) if (grown[i].intersectsBox(grown[j])) group[find(i)] = find(j);
    const count = {}; ok.forEach((_, i) => { const g = find(i); count[g] = (count[g] || 0) + 1; });
    const body = +Object.keys(count).sort((a, b) => count[b] - count[a])[0];
    ok.forEach(([m], i) => { if (find(i) !== body && count[find(i)] < 0.25 * ok.length && !named(m)) drop.add(m); });
  }
  for (const m of drop) if (m.parent) m.parent.remove(m);
  root.updateMatrixWorld(true);
  return drop.size;
}

const HANDS = ["hour", "minute", "second"];

// a lighter (k > 0) or darker (k < 0) shade of a colour, for the library's scripts
function shadeHex(c, k) { return shade(kitColor(c) || "#888888", k); }

/* build every object once from its script; returns {id: {proto, size: [w, h, d]}} (failures are left out) */
function buildObjects(defs) {
  const out = {}, errors = {};
  for (const [id, d] of Object.entries(defs || {})) {
    try {
      const root = new THREE.Group();
      const K = makeKit(root);
      new Function("K", "THREE", d.code)(K, THREE);
      const dropped = repairObject(root);
      const named = []; root.traverse((m) => { if (m.userData.part) named.push(m); });
      for (const m of named.reverse()) if (!HANDS.includes(m.userData.part)) recenter(m);   // inner parts first; clock hands keep their pivot
      const box = new THREE.Box3().setFromObject(root);
      if (box.isEmpty()) throw new Error("the script built nothing");
      const sz0 = box.getSize(new THREE.Vector3());
      if (![sz0.x, sz0.y, sz0.z].every(Number.isFinite)) throw new Error("some numbers in the script are not numbers (NaN)");
      const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
      const wrap = new THREE.Group(); wrap.add(root);
      root.position.set(-c.x, -box.min.y, -c.z);               // standing on the floor, centred
      const want = d.h || size.y;
      const s = size.y > 0 && Math.abs(size.y / want - 1) > 0.15 ? want / size.y : 1;   // the planned real height
      wrap.scale.setScalar(s);
      root.traverse((m) => { m.userData.base = { p: m.position.toArray(), r: [m.rotation.x, m.rotation.y, m.rotation.z] }; });
      wrap.updateMatrixWorld(true);
      root.traverse((m) => {                                    // what physics needs about each moving part
        if (!m.userData.part) return;
        const b = new THREE.Box3().setFromObject(m); if (b.isEmpty()) return;
        const sz = b.getSize(new THREE.Vector3()), ws = new THREE.Vector3(); m.getWorldScale(ws);
        m.userData.phys = { low: b.min.y, r: Math.max(Math.min(sz.x, sz.y, sz.z) / 2, 0.02), ws: ws.y || 1 };
      });
      out[id] = { proto: wrap, size: [size.x * s, size.y * s, size.z * s], dropped };
    } catch (e) { errors[id] = String(e && e.message || e).slice(0, 300); }
  }
  return { objs: out, errors };
}

/* ---------- physics: gravity, bounces, friction, tipping over ----------
   Every frame is drawn on its own (by time), so each motion is simulated from the start of the shot up to now, in
   small fixed steps: the same time always gives the same picture. */
const GRAV = 9.8, STEP = 1 / 240;

function seedOf(s) { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }

// a body thrown with velocity v (m/s) from `low` metres above the floor: its offset [x, y, z] and spin after time t
function flight(t, v, low, spin) {
  let x = 0, y = 0, z = 0, [vx, vy, vz] = v, w = spin, a = 0;
  for (let s = 0; s < t; s += STEP) {
    vy -= GRAV * STEP; x += vx * STEP; y += vy * STEP; z += vz * STEP; a += w * STEP;
    if (y < -low) {                                        // the floor: bounce, lose speed, rub
      y = -low;
      vy = Math.abs(vy) > 0.35 ? -vy * 0.42 : 0;
      vx *= 0.62; vz *= 0.62; w *= 0.5;
      if (!vy) { vx *= 0.9; vz *= 0.9; w *= 0.85; }
    }
  }
  return { p: [x, y, z], a };
}

// a whole object tipping over sideways around its bottom edge (dir 1: to the right): its angle after time t
function tipAngle(t, w, h) {
  const L = Math.hypot(w, h) / 2, phi = Math.atan2(w, h), k = 3 * GRAV / (4 * L);
  let th = 0, om = Math.sqrt(2 * k * (1 - Math.cos(phi))) + 0.35;   // the shove that gets it past its balance point
  for (let s = 0; s < t; s += STEP) {
    om += k * Math.sin(th - phi) * STEP;
    th += om * STEP;
    if (th >= Math.PI / 2) { th = Math.PI / 2; om = -Math.abs(om) * 0.22; if (Math.abs(om) < 0.15) om = 0; }
  }
  return Math.min(th, Math.PI / 2);
}

const partsNamed = (o, name) => { const out = []; o.traverse((m) => { if (m.name === name && m.userData.part) out.push(m); }); return out; };

/* a part's movement for the shot: "spin:NAME", "spinloop:NAME", "press:NAME", "glow:NAME", "swing:NAME",
   physics "drop:NAME" (falls and bounces), "toss:NAME" (flies out to the front), "bounce:NAME" (hops),
   "roll:NAME" (rolls away), and for the whole object "open", "shake" (rocks), "tip" / "tipleft" (falls over) */
function animateObject(o, acts, k, t, dur, size) {
  const local = k * dur;
  o.position.set(0, 0, 0); o.rotation.set(0, 0, 0);
  o.traverse((m) => {
    const b = m.userData.base; if (!b) return;
    m.position.fromArray(b.p); m.rotation.set(b.r[0], b.r[1], b.r[2]);
    if (m.userData.shell) m.visible = true;
  });
  o.traverse((m) => {                                      // a glow from another shot does not stay on
    if (!m.material || !m.material.emissive) return;
    if (m.material.userData.em0 === undefined) m.material.userData.em0 = m.material.emissiveIntensity;
    else m.material.emissiveIntensity = m.material.userData.em0;
  });
  for (const act of acts || []) {
    const [kind, name] = String(act).split(":");
    if (kind === "open") { o.traverse((m) => { if (m.userData.shell) m.visible = false; }); continue; }
    if (kind === "time" || kind === "hold") {               // the hands sweep clockwise to the time ("hold": already there)
      const [to, from] = String(act).slice(kind.length + 1).split("<");   // "time:8:20<10:10" starts from 10:10
      const turns = (s) => { const [hh, mm] = (s || "12:00").split(":").map(Number); return { hour: ((hh % 12) + mm / 60) / 12, minute: mm / 60 }; };
      const A = turns(from), B = turns(to), u = kind === "hold" ? 1 : easeOut(clamp(local / 0.9, 0, 1));
      for (const nm of ["hour", "minute"]) {
        let d = B[nm] - A[nm]; if (nm === "minute" && d < 0) d += 1;          // the minute hand only goes forward
        for (const part of partsNamed(o, nm)) part.rotation.z -= (A[nm] + d * u) * Math.PI * 2;
      }
      continue;
    }
    if (kind === "shake") {                                 // rocked on its base: a damped wobble that keeps being pushed
      const e = Math.sin(local * 11) * (0.03 + 0.015 * Math.sin(local * 3.1));
      o.rotation.z = e; o.position.x += e * (size ? size[1] * 0.25 : 0.3); continue;
    }
    if ((kind === "tip" || kind === "tipleft") && size) {
      const dir = kind === "tip" ? 1 : -1, th = tipAngle(Math.max(local - 0.15, 0), size[0], size[1]), px = dir * size[0] / 2;
      o.rotation.z = -dir * th; o.position.x += px * (1 - Math.cos(th)); o.position.y += Math.abs(px) * Math.sin(th); continue;
    }
    const named = partsNamed(o, name);   // one thing falls, flies, rolls, hops, turns or is pressed; all of them glow
    for (const part of ["glow", "spinloop", "swing"].includes(kind) ? named : named.slice(0, 1)) {
      const ax = part.userData.axis || "y", ph = part.userData.phys || { low: part.userData.base.p[1], r: 0.1, ws: 1 };
      const rnd1 = (seedOf(name + part.id) % 1000) / 1000;
      if (kind === "spin") part.rotation[ax] += easeOut(clamp(local / Math.max(dur, 0.1), 0, 1)) * Math.PI * 2;
      if (kind === "spinloop") part.rotation[ax] += t * 4;
      if (kind === "press") part.position.z -= Math.max(0, Math.sin(local * 12)) * 0.025;
      if (kind === "slideopen" || kind === "slideclose" || kind === "slid") {   // sliding doors move out to their side
        const bx = part.userData.base.p[0], u = kind === "slid" ? 1 : easeOut(clamp((local - 0.2) / 0.9, 0, 1));
        part.position.x += (bx < 0 ? -1 : 1) * Math.max(Math.abs(bx), 0.2) * 1.9 * (kind === "slideclose" ? 1 - u : u);
      }
      if (kind === "glow") part.traverse((m) => { if (m.material && m.material.emissive) m.material.emissiveIntensity = 0.6 + 0.6 * Math.abs(Math.sin(t * 8)); });
      if (kind === "swing") part.rotation.z += Math.sin(t * 9) * 0.18;
      if (kind === "drop" || kind === "toss" || kind === "bounce") {
        const v = kind === "drop" ? [0.05 - rnd1 * 0.1, 0, 0.15] : kind === "toss" ? [0.3 - rnd1 * 0.6, 2.0, 0.8] : [0, 2.4, 0];
        let tt = Math.max(local - 0.15, 0);
        if (kind === "bounce") tt = tt % (2 * 2.4 / GRAV + 0.12);   // hops again and again
        const f = flight(tt, v, kind === "bounce" ? 0 : ph.low, kind === "bounce" ? 0 : (rnd1 < 0.5 ? -1 : 1) * (4 + rnd1 * 5));
        part.position.x += f.p[0] / ph.ws; part.position.y += f.p[1] / ph.ws; part.position.z += f.p[2] / ph.ws;
        part.rotation.z += f.a;
      }
      if (kind === "roll") {                               // falls to the floor, then rolls away to the right
        const f = flight(Math.max(local - 0.1, 0), [1.3, 0, 0.25], ph.low, 0);
        part.position.x += f.p[0] / ph.ws; part.position.y += f.p[1] / ph.ws; part.position.z += f.p[2] / ph.ws;
        part.rotation.z -= f.p[0] / ph.r;
      }
    }
  }
}

/* studio pictures of each object (a three-quarter view, and the same with the casing open) for Gemini to check */
function previewObjects(defs, size) {
  const { objs, errors } = buildObjects(defs);
  const cv = document.createElement("canvas"); cv.width = cv.height = size || 640;
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
  r.outputEncoding = THREE.sRGBEncoding; r.shadowMap.enabled = true;
  const out = {};
  for (const [id, ob] of Object.entries(objs)) {
    const scene = new THREE.Scene(); scene.background = col("#dfe6ec");
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f96, 0.9));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(2, 4, 3); sun.castShadow = true; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; scene.add(sun);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: col("#c9cfd6") }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    const o = ob.proto.clone(); scene.add(o);
    const [w, h, d] = ob.size, R = Math.max(w, h, d) * 0.62;
    const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
    const dist = R / Math.sin(17.5 * Math.PI / 180);
    cam.position.set(dist * 0.45, h * 0.6 + dist * 0.15, dist * 0.88); cam.lookAt(0, h * 0.5, 0);
    const shots = [];
    for (const open of [false, true]) {
      animateObject(o, open ? ["open"] : [], 0, 0, 1, ob.size);
      r.render(scene, cam); shots.push(cv.toDataURL("image/jpeg", 0.85));
    }
    out[id] = shots;
  }
  r.dispose();
  return { shots: out, errors };
}

