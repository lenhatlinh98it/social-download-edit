// plants: tree, pine, palm, bush, flower (in a pot), cactus
const k = P.kind;
if (k === "pine") {
  K.cyl(0.1, 0.14, 0.8, "#5a3a22", 0, 0.4, 0, O({ tex: "wood" }));
  for (let i = 0; i < 4; i++) K.cone(0.75 - i * 0.15, 0.9, shadeHex(P.c || "#2e6b3a", i * 0.05), 0, 1.0 + i * 0.5, 0, O());
} else if (k === "palm") {
  const pts = []; for (let i = 0; i <= 8; i++) pts.push([Math.sin(i / 8 * 1.2) * 0.4, i * 0.3, 0]);
  K.tube(pts, 0.1, "#8a6a42", O({ tex: "wood" }));
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; K.box(1.1, 0.04, 0.3, P.c || "#3a8f4b", 0.37 + Math.cos(a) * 0.5, 2.3, Math.sin(a) * 0.5, O({ ry: -a, rz: -0.35 })); }
  for (let i = 0; i < 3; i++) K.sphere(0.1, "#6b4a2e", 0.37 + Math.cos(i * 2) * 0.12, 2.25, Math.sin(i * 2) * 0.12, O());
} else if (k === "bush") {
  for (const [x, y, z, r] of [[0, 0.4, 0, 0.45], [-0.35, 0.32, 0.1, 0.32], [0.35, 0.3, -0.05, 0.35], [0.1, 0.62, 0.05, 0.3]]) K.sphere(r, shadeHex(P.c || "#3f8a3a", x * 0.2), x, y, z, O({ rough: 0.9 }));
  if (P.c2) for (let i = 0; i < 8; i++) K.sphere(0.05, P.c2, Math.cos(i) * 0.4, 0.4 + Math.sin(i * 2) * 0.2, 0.3, O());
} else if (k === "flower") {
  K.lathe([[0.001, 0], [0.18, 0], [0.24, 0.32], [0.26, 0.34], [0.001, 0.34]], "#b5583f", 0, 0, 0, O({ tex: "paint" }));
  K.cyl(0.22, 0.22, 0.02, "#4a3020", 0, 0.32, 0, O());
  for (const [x, z, h] of [[0, 0, 0.75], [-0.1, 0.05, 0.6], [0.1, -0.04, 0.65]]) {
    K.cyl(0.012, 0.012, h - 0.32, "#3a8f4b", x, (h + 0.32) / 2, z, O());
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; K.sphere(0.05, P.c || "#e8457a", x + Math.cos(a) * 0.06, h + Math.sin(a) * 0.06, z + 0.01, O()); }
    K.sphere(0.04, "#f2c14e", x, h, z + 0.03, O());
  }
} else if (k === "cactus") {
  K.cyl(0.18, 0.2, 1.4, P.c || "#4a8a4a", 0, 0.7, 0, O({ rough: 0.7 })); K.sphere(0.18, P.c || "#4a8a4a", 0, 1.4, 0, O());
  for (const s of [-1, 1]) { K.cyl(0.1, 0.1, 0.35, P.c || "#4a8a4a", s * 0.3, 0.75, 0, O({ rz: s * 1.57 })); K.cyl(0.1, 0.1, 0.4, P.c || "#4a8a4a", s * 0.45, 0.95, 0, O()); K.sphere(0.1, P.c || "#4a8a4a", s * 0.45, 1.15, 0, O()); }
} else {
  // a leafy tree
  K.cyl(0.16, 0.24, 1.3, "#6b4a2e", 0, 0.65, 0, O({ tex: "wood" }));
  for (const [x, z] of [[-0.3, 0.1], [0.28, -0.05]]) K.cyl(0.06, 0.08, 0.6, "#6b4a2e", x * 0.6, 1.35, z, O({ rz: -x * 1.4, tex: "wood" }));
  for (const [x, y, z, r] of [[0, 2.0, 0, 0.75], [-0.55, 1.75, 0.15, 0.52], [0.55, 1.8, -0.1, 0.55], [0.1, 2.45, 0.1, 0.5], [0, 1.7, 0.45, 0.45]])
    K.sphere(r, shadeHex(P.c || "#4a9a45", (x + z) * 0.15), x, y, z, O({ rough: 0.9 }));
  if (P.c2) for (let i = 0; i < 9; i++) K.sphere(0.07, P.c2, Math.cos(i * 1.7) * 0.6, 1.8 + Math.sin(i * 2.3) * 0.4, 0.55, O());
}
