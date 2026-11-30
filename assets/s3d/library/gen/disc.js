// round flat things standing on their edge, face toward +Z: coin, token, medal, badge, button, plate, record
const k = P.kind;
if (k === "plate") {
  K.lathe([[0.001, 0], [0.42, 0], [0.5, 0.05], [0.48, 0.06], [0.4, 0.015], [0.001, 0.015]], P.c || "#f3efe6", 0, 0.5, 0, O({ rx: Math.PI / 2, rough: 0.2 }));
  K.torus(0.46, 0.012, P.c2 || "#2f5fa7", 0, 0.5, 0.045, O());
} else if (k === "record") {
  K.cyl(0.5, 0.5, 0.02, "#151518", 0, 0.5, 0, O({ rx: Math.PI / 2, rough: 0.25, seg: 48 }));
  for (const r of [0.44, 0.38, 0.32, 0.26]) K.torus(r, 0.004, "#2a2a30", 0, 0.5, 0.011, O());
  K.cyl(0.17, 0.17, 0.022, P.c || "#c62828", 0, 0.5, 0.002, O({ rx: Math.PI / 2 }));
} else if (k === "button") {
  K.cyl(0.5, 0.5, 0.12, "#3a3a40", 0, 0.5, 0, O({ rx: Math.PI / 2, metal: 0.6 }));
  K.cyl(0.4, 0.42, 0.14, P.c || "#d62828", 0, 0.5, 0.08, O({ rx: Math.PI / 2, rough: 0.3 }));
  K.sphere(0.12, "#ffffff", -0.14, 0.64, 0.14, O({ glow: 0.2 }));
  if (P.text) K.label(P.text, 0.6, 0.12, "#3a3a40", "#ffffff", 0, 0.02, 0.07, O());
} else {
  // coin, token, medal, badge: metal disc, raised rim, a face or a number
  const c = P.c || (k === "token" ? "#b5713a" : "#d4a017"), y = k === "medal" ? 0.45 : 0.5, r = 0.45;
  if (k === "medal") {
    K.box(0.22, 0.42, 0.02, P.c2 || "#2f5fa7", -0.1, 0.88, -0.01, O({ rz: 0.25, tex: "fabric" }));
    K.box(0.22, 0.42, 0.02, P.c2 || "#c62828", 0.1, 0.88, -0.012, O({ rz: -0.25, tex: "fabric" }));
  }
  K.cyl(r, r, 0.07, c, 0, y, 0, O({ rx: Math.PI / 2, metal: 0.85, rough: 0.28, seg: 48 }));
  K.torus(r * 0.9, 0.025, c, 0, y, 0.035, O({ metal: 0.9, rough: 0.25 }));
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; K.box(0.012, 0.03, 0.01, c, Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78, 0.04, O({ rz: a, metal: 0.9 })); }
  if (P.text) K.label(P.text, 0.48, 0.18, c, "#5a3a10", 0, y, 0.037, O({ metal: 0.8 }));
  else {                                       // a profile on the coin
    K.sphere(0.13, c, -0.02, y + 0.08, 0.03, O({ metal: 0.9, rough: 0.3 }));
    K.box(0.22, 0.16, 0.03, c, 0, y - 0.12, 0.03, O({ metal: 0.9, rough: 0.3 }));
  }
}
