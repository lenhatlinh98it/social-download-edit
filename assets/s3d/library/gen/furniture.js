// furniture facing +Z: table, desk, chair, bench, stool, shelf, bed, counter, sofa
const k = P.kind, c = P.c || "#8a5530", tex = "wood";
const legs = (w, d, h, r) => { for (const [x, z] of [[-w / 2 + r, -d / 2 + r], [w / 2 - r, -d / 2 + r], [-w / 2 + r, d / 2 - r], [w / 2 - r, d / 2 - r]]) K.box(r * 1.6, h, r * 1.6, shadeHex(c, -0.15), x, h / 2, z, O({ tex })); };
if (k === "chair" || k === "stool") {
  legs(0.5, 0.5, 0.48, 0.04);
  K.box(0.54, 0.06, 0.54, c, 0, 0.5, 0, O({ tex }));
  if (k === "chair") { K.box(0.54, 0.55, 0.05, c, 0, 0.8, -0.25, O({ tex })); for (const x of [-0.18, 0, 0.18]) K.box(0.05, 0.4, 0.04, shadeHex(c, -0.1), x, 0.75, -0.25, O({ tex })); }
} else if (k === "bench") {
  for (const x of [-0.7, 0.7]) K.box(0.08, 0.45, 0.42, shadeHex(c, -0.2), x, 0.22, 0, O({ tex: "metal", metal: 0.6 }));
  for (const z of [-0.14, 0, 0.14]) K.box(1.7, 0.05, 0.12, c, 0, 0.47, z, O({ tex }));
  for (const y of [0.7, 0.85]) K.box(1.7, 0.1, 0.04, c, 0, y, -0.2, O({ tex }));
} else if (k === "shelf") {
  for (const x of [-0.6, 0.6]) K.box(0.05, 1.8, 0.4, c, x, 0.9, 0, O({ tex }));
  K.box(1.25, 1.8, 0.03, shadeHex(c, -0.2), 0, 0.9, -0.19, O({ tex }));
  for (let i = 0; i < 5; i++) {
    const y = 0.05 + i * 0.43; K.box(1.2, 0.04, 0.4, c, 0, y, 0, O({ tex }));
    if (i < 4) for (let j = 0; j < 6; j++) K.box(0.13, 0.22 + (j % 3) * 0.06, 0.26, ["#c62828", "#2f5fa7", "#f2c14e", "#3a8f4b", "#e8772e", "#7a4b9c"][(i + j) % 6], -0.45 + j * 0.18, y + 0.14 + (j % 3) * 0.03, 0, O({ tex: "paint" }));
  }
} else if (k === "bed") {
  legs(1.0, 2.0, 0.3, 0.05);
  K.box(1.0, 0.12, 2.0, c, 0, 0.34, 0, O({ tex }));
  K.box(0.95, 0.18, 1.95, "#f3efe6", 0, 0.48, 0, O({ tex: "fabric" }));
  K.box(0.97, 0.06, 1.3, P.c2 || "#2f5fa7", 0, 0.58, 0.32, O({ tex: "fabric" }));
  K.box(0.6, 0.12, 0.35, "#ffffff", 0, 0.62, -0.7, O({ tex: "fabric" }));
  K.box(1.0, 0.9, 0.08, c, 0, 0.6, -1.0, O({ tex }));
} else if (k === "sofa") {
  const s = P.c || "#7a3a2a";
  K.box(1.8, 0.4, 0.8, s, 0, 0.3, 0, O({ tex: "fabric" }));
  K.box(1.8, 0.55, 0.2, s, 0, 0.65, -0.32, O({ tex: "fabric" }));
  for (const x of [-0.9, 0.9]) K.box(0.2, 0.6, 0.8, s, x, 0.4, 0, O({ tex: "fabric" }));
  for (const x of [-0.42, 0.42]) K.box(0.8, 0.12, 0.6, shadeHex(s, 0.08), x, 0.56, 0.05, O({ tex: "fabric" }));
} else if (k === "counter") {
  K.box(2.0, 1.0, 0.7, c, 0, 0.5, 0, O({ tex }));
  K.box(2.1, 0.06, 0.8, P.c2 || "#e8e2d2", 0, 1.03, 0, O({ tex: "tiles" }));
  for (let i = 0; i < 4; i++) K.panel(0.42, 0.7, shadeHex(c, 0.06), -0.72 + i * 0.48, 0.48, 0.36, O({ tex }));
} else {
  // table / desk
  const desk = k === "desk";
  legs(1.4, 0.8, 0.72, 0.04);
  K.box(1.5, 0.06, 0.85, c, 0, 0.75, 0, O({ tex }));
  if (desk) {
    K.box(0.45, 0.6, 0.8, shadeHex(c, -0.08), 0.5, 0.42, 0, O({ tex }));
    for (const y of [0.25, 0.45, 0.65]) { K.box(0.4, 0.17, 0.02, c, 0.5, y, 0.41, O({ tex, shell: true })); K.box(0.12, 0.025, 0.03, "#d4a017", 0.5, y, 0.43, O({ metal: 0.9 })); }
  }
}
