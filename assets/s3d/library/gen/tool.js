// hand tools and small hand-held things standing up, face toward +Z: key, hammer, wrench, shovel, knife, sword,
// spoon, magnifier, lantern, umbrella, gun
const k = P.kind, metal = { metal: 0.85, rough: 0.28 };
if (k === "key") {
  const c = P.c || "#d4a017";
  K.torus(0.18, 0.05, c, 0, 0.78, 0, O(metal));
  K.box(0.07, 0.6, 0.04, c, 0, 0.32, 0, O(metal));
  for (const [y, w] of [[0.06, 0.2], [0.16, 0.14], [0.26, 0.18]]) K.box(w, 0.06, 0.04, c, w / 2, y, 0, O(metal));
} else if (k === "hammer") {
  K.box(0.07, 0.9, 0.05, "#8a5530", 0, 0.45, 0, O({ tex: "wood" }));
  K.box(0.42, 0.14, 0.12, "#5a5a62", 0.04, 0.92, 0, O(metal));
} else if (k === "wrench") {
  K.box(0.08, 0.8, 0.04, "#8e9096", 0, 0.45, 0, O(metal));
  K.extrude([[-0.13, 0], [0.13, 0], [0.13, 0.18], [0.05, 0.18], [0.05, 0.06], [-0.05, 0.06], [-0.05, 0.18], [-0.13, 0.18]], 0.04, "#8e9096", 0, 0.85, -0.02, O(metal));
  K.torus(0.08, 0.03, "#8e9096", 0, 0.05, 0, O(metal));
} else if (k === "shovel") {
  K.cyl(0.03, 0.03, 1.1, "#8a5530", 0, 0.85, 0, O({ tex: "wood" }));
  K.box(0.24, 0.05, 0.04, "#2a2a2e", 0, 1.42, 0, O());
  K.extrude([[-0.18, 0.35], [0.18, 0.35], [0.16, 0.08], [0, 0], [-0.16, 0.08]], 0.02, "#8e9096", 0, 0, -0.01, O(metal));
} else if (k === "knife" || k === "sword") {
  const L = k === "sword" ? 1.0 : 0.55;
  K.extrude([[-0.05, 0], [0.05, 0], [0.04, L * 0.9], [0, L], [-0.04, L * 0.9]], 0.015, "#d9dde2", 0, 0.32, -0.007, O({ metal: 0.95, rough: 0.15 }));
  K.box(k === "sword" ? 0.3 : 0.12, 0.04, 0.05, "#d4a017", 0, 0.32, 0, O(metal));
  K.cyl(0.035, 0.035, 0.3, "#3a2414", 0, 0.15, 0, O({ tex: "rubber" }));
} else if (k === "magnifier") {
  K.torus(0.25, 0.035, "#2a2a2e", 0, 0.75, 0, O());
  K.glass(0.44, 0.44, 0.01, 0, 0.75, 0, O());
  K.cyl(0.035, 0.04, 0.5, "#6b3a22", 0.15, 0.3, 0, O({ rz: 0.35, tex: "wood" }));
} else if (k === "lantern") {
  K.cyl(0.2, 0.22, 0.06, "#2a2a2e", 0, 0.03, 0, O({ metal: 0.7 }));
  K.glass(0.32, 0.4, 0.32, 0, 0.28, 0, O());
  K.sphere(0.07, "#ffcf6a", 0, 0.26, 0, O({ glow: 2.5, name: "flame" })); K.light("#ffb84a", 2.5, 0, 0.3, 0, O());
  K.cone(0.24, 0.16, "#2a2a2e", 0, 0.56, 0, O({ metal: 0.7 }));
  K.torus(0.08, 0.015, "#2a2a2e", 0, 0.7, 0, O());
} else if (k === "umbrella") {
  K.cyl(0.015, 0.015, 1.0, "#2a2a2e", 0, 0.55, 0, O());
  K.lathe([[0.001, 0.3], [0.6, 0], [0.62, -0.02], [0.001, 0.26]], P.c || "#c62828", 0, 1.0, 0, O({ tex: "fabric", seg: 8 }));
  K.tube([[0, 0.06, 0], [0, 0, 0.0], [0.1, -0.04, 0], [0.14, 0.05, 0]], 0.02, "#2a2a2e", O());
} else {
  // gun / pistol, standing on its grip, barrel to the right
  K.box(0.65, 0.16, 0.08, "#3a3a40", 0.12, 0.6, 0, O(metal));
  K.box(0.14, 0.42, 0.08, "#6b3a22", -0.1, 0.33, 0, O({ tex: "wood", rz: -0.25 }));
  K.cyl(0.035, 0.035, 0.5, "#2a2a2e", 0.3, 0.6, 0, O({ rz: Math.PI / 2, metal: 0.9 }));
}
