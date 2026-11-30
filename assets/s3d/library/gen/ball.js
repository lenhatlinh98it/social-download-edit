// round things: ball, bomb, globe, orb, egg, apple, orange, melon, balloon, snowball
const k = P.kind;
if (k === "bomb") {
  K.sphere(0.45, "#1d1d22", 0, 0.45, 0, O({ metal: 0.6, rough: 0.3 }));
  K.cyl(0.11, 0.11, 0.12, "#3a3a40", 0, 0.92, 0, O({ metal: 0.7 }));
  K.tube([[0, 0.96, 0], [0.06, 1.08, 0], [0.16, 1.12, 0.02]], 0.015, "#c9a24a", O({ name: "fuse" }));
  K.sphere(0.035, "#ffd27a", 0.17, 1.12, 0.02, O({ glow: 2, name: "spark" }));
} else if (k === "globe") {
  K.cyl(0.2, 0.28, 0.06, "#6b4a2e", 0, 0.03, 0, O({ tex: "wood" }));
  K.cyl(0.025, 0.025, 0.25, "#d4a017", 0, 0.16, 0, O({ metal: 0.9 }));
  K.torus(0.47, 0.02, "#d4a017", 0, 0.72, 0, O({ ry: Math.PI / 2, metal: 0.9 }));
  K.sphere(0.42, "#3a7fc4", 0, 0.72, 0, O({ name: "earth", axis: "y" }));
  for (const [x, y, z, r] of [[0.2, 0.85, 0.3, 0.14], [-0.15, 0.6, 0.35, 0.18], [0.3, 0.55, 0.22, 0.1]]) K.sphere(r, "#4a9a45", x, y, z, O());
} else if (k === "egg") {
  K.sphere(0.4, P.c || "#f3ead8", 0, 0.5, 0, O({ rough: 0.4 })).scale.set(1, 1.28, 1);
} else if (k === "apple" || k === "orange" || k === "melon") {
  const c = P.c || { apple: "#c62828", orange: "#e8772e", melon: "#3a8f4b" }[k];
  K.sphere(0.45, c, 0, 0.45, 0, O({ rough: 0.35 })).scale.set(1, k === "melon" ? 0.85 : 0.95, k === "melon" ? 1.3 : 1);
  K.cyl(0.02, 0.025, 0.14, "#5a3a22", 0, 0.92, 0, O());
  K.box(0.18, 0.02, 0.09, "#3a8f4b", 0.09, 0.92, 0, O({ rz: 0.4 }));
} else if (k === "balloon") {
  K.sphere(0.4, P.c || "#d62828", 0, 1.5, 0, O({ rough: 0.15, name: "balloon" })).scale.set(1, 1.18, 1);
  K.cone(0.06, 0.08, P.c || "#d62828", 0, 1.03, 0, O({ rx: Math.PI }));
  K.tube([[0, 1.0, 0], [0.05, 0.6, 0], [-0.05, 0.3, 0], [0, 0, 0]], 0.006, "#f3efe6", O());
} else {
  // a ball (P.c), two-tone stripe when P.c2
  K.sphere(0.45, P.c || "#e8772e", 0, 0.45, 0, O({ rough: 0.45, name: P.main ? undefined : "ball" }));
  if (P.c2) K.torus(0.45, 0.04, P.c2, 0, 0.45, 0, O({ rx: 0.4 }));
}
