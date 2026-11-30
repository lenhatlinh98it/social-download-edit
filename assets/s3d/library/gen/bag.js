// soft carried things: sack (money bag, flour), backpack, handbag, wallet, envelope, pillow
const k = P.kind;
if (k === "wallet") {
  const c = P.c || "#6b3a22";
  K.box(1.0, 0.65, 0.12, c, 0, 0.33, 0, O({ tex: "rubber", rough: 0.6 }));
  K.box(0.94, 0.02, 0.13, shadeHex(c, 0.2), 0, 0.6, 0, O());
  for (let i = 0; i < 3; i++) K.box(0.7, 0.3, 0.01, "#7fae6a", -0.05 + i * 0.03, 0.62 + i * 0.02, -0.02 + i * 0.015, O({ rz: 0.05 * i }));   // banknotes
  K.box(0.05, 0.6, 0.02, shadeHex(c, -0.3), 0.42, 0.33, 0.062, O());
} else if (k === "envelope") {
  K.box(1.0, 0.62, 0.02, P.c || "#efe3c4", 0, 0.31, 0, O());
  K.extrude([[-0.5, 0.31], [0.5, 0.31], [0, -0.05]], 0.01, shadeHex(P.c || "#efe3c4", -0.1), 0, 0.31, 0.011, O());
  K.cyl(0.07, 0.07, 0.02, "#b23a2a", 0, 0.28, 0.02, O({ rx: Math.PI / 2 }));
  if (P.text) K.label(P.text, 0.5, 0.1, P.c || "#efe3c4", "#1d2a5c", 0.15, 0.12, 0.012, O());
} else if (k === "backpack") {
  const c = P.c || "#c62828";
  K.box(0.75, 0.95, 0.4, c, 0, 0.5, 0, O({ tex: "fabric" })); K.sphere(0.37, c, 0, 0.95, 0, O({ tex: "fabric" }));
  K.box(0.55, 0.38, 0.12, shadeHex(c, -0.15), 0, 0.35, 0.24, O({ tex: "fabric" }));
  K.box(0.5, 0.025, 0.02, "#c4c8ce", 0, 0.52, 0.3, O({ metal: 0.8 }));
} else if (k === "handbag") {
  const c = P.c || "#7a3a6a";
  K.lathe([[0.001, 0], [0.4, 0], [0.42, 0.1], [0.36, 0.5], [0.001, 0.5]], c, 0, 0, 0, O({ tex: "rubber", rough: 0.5 }));
  K.tube([[-0.25, 0.48, 0], [-0.2, 0.8, 0], [0.2, 0.8, 0], [0.25, 0.48, 0]], 0.025, shadeHex(c, -0.3), O());
  K.box(0.1, 0.08, 0.05, "#d4a017", 0, 0.42, 0.28, O({ metal: 0.9 }));
} else if (k === "pouch") {
  // a flat drink pouch (foil or plastic) with a straw out of its top corner
  const c = P.c || "#c4c8ce";
  K.box(0.6, 0.85, 0.12, c, 0, 0.43, 0, O({ metal: 0.6, rough: 0.35 }));
  K.box(0.62, 0.06, 0.13, shadeHex(c, -0.15), 0, 0.86, 0, O({ metal: 0.6 }));
  K.cyl(0.03, 0.03, 0.4, "#eef1f4", 0.18, 1.05, 0, O({ rz: -0.2 }));
  if (P.text) K.label(P.text, 0.46, 0.18, "#f3efe6", "#2a2a2e", 0, 0.42, 0.065, O());
} else if (k === "pillow") {
  K.sphere(0.5, P.c || "#f3efe6", 0, 0.25, 0, O({ tex: "fabric" })).scale.set(1.2, 0.45, 0.8);
} else {
  // sack: a round body, a cinched neck, a tie, a $ or a word on it
  const c = P.c || "#c9a26a";
  K.lathe([[0.001, 0], [0.38, 0.03], [0.5, 0.3], [0.48, 0.6], [0.3, 0.85], [0.14, 0.95], [0.001, 0.95]], c, 0, 0, 0, O({ tex: "fabric" }));
  K.torus(0.14, 0.035, "#6b4a2e", 0, 0.92, 0, O({ rx: Math.PI / 2 }));
  K.cone(0.16, 0.18, c, 0, 1.06, 0, O({ tex: "fabric" }));
  K.label(P.text || "$", 0.36, 0.3, c, "#3a2414", 0, 0.45, 0.49, O());
}
