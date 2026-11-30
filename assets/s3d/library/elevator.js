// Elevator doors in a wall, facing +Z (h: 2.4 m): a steel frame, two sliding doors named "door"
// (slideopen:door / slideclose:door / slid:door), a lit cab behind them, a floor dial and call buttons named "button"
const root = K.group(0, 0, 0);
const steel = { tex: "brushed", metal: 0.85, rough: 0.3 };

// the wall around the doors
K.box(2.6, 2.6, 0.1, "#d9d2c3", 0, 1.3, -0.1, { parent: root, tex: "paint" });
// the cab behind: back wall, side walls, floor, ceiling light, handrail
K.box(1.3, 2.1, 0.04, "#b9a27a", 0, 1.05, -1.3, { parent: root, tex: "wood" });
for (const x of [-0.65, 0.65]) K.box(0.04, 2.1, 1.25, "#c4c8ce", x, 1.05, -0.7, { parent: root, ...steel });
K.box(1.3, 0.04, 1.25, "#5a5a62", 0, 0.02, -0.7, { parent: root, tex: "rubber" });
K.box(1.3, 0.04, 1.25, "#eef1f4", 0, 2.1, -0.7, { parent: root });
K.box(0.8, 0.02, 0.5, "#fffbe8", 0, 2.07, -0.7, { parent: root, glow: 1.5 });
K.light("#fff4d6", 1.6, 0, 1.8, -0.7, { parent: root });
K.cyl(0.02, 0.02, 1.1, "#d9dde2", 0, 0.95, -1.24, { parent: root, rz: Math.PI / 2, metal: 0.9 });

// the steel frame
K.box(0.12, 2.25, 0.14, "#c4c8ce", -0.68, 1.12, -0.02, { parent: root, ...steel });
K.box(0.12, 2.25, 0.14, "#c4c8ce", 0.68, 1.12, -0.02, { parent: root, ...steel });
K.box(1.48, 0.14, 0.14, "#c4c8ce", 0, 2.25, -0.02, { parent: root, ...steel });
K.box(1.3, 0.03, 0.12, "#8e9096", 0, 0.015, 0.0, { parent: root, metal: 0.9 });   // door sill

// the two sliding doors, each a group named "door"
for (const x of [-0.31, 0.31]) {
  const d = K.group(x, 1.09, -0.04, { parent: root, name: "door" });
  K.box(0.62, 2.16, 0.04, "#c4c8ce", 0, 0, 0, { parent: d, ...steel });
  K.box(0.012, 2.16, 0.045, "#7d8189", x < 0 ? 0.305 : -0.305, 0, 0, { parent: d, metal: 0.9 });
}

// the floor dial above the doors
K.box(0.7, 0.3, 0.06, "#2a2a2e", 0, 2.48, 0.0, { parent: root, metal: 0.6 });
K.screen(0.5, 0.2, "▲ 3", "#120c04", "#ffb84a", 0, 2.48, 0.035, { parent: root });

// the call buttons beside the doors
K.box(0.16, 0.34, 0.03, "#c4c8ce", 0.95, 1.15, -0.03, { parent: root, ...steel });
const up = K.group(0.95, 1.23, -0.01, { parent: root, name: "button" });
K.cyl(0.035, 0.035, 0.02, "#f2c14e", 0, 0, 0, { parent: up, rx: Math.PI / 2, glow: 0.6 });
K.cyl(0.035, 0.035, 0.02, "#eef1f4", 0.95, 1.07, -0.01, { parent: root, rx: Math.PI / 2 });
return root;
