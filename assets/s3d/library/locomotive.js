// Steam Locomotive (h: 4.2m)
const root = K.group(0, 0, 0);

// Base Chassis & Frame
K.box(2.4, 0.3, 7.2, "#1d1e22", 0, 0.75, -0.2, { parent: root, tex: "metal", metal: 0.8 });
K.box(2.2, 0.15, 7.4, "#b22222", 0, 0.9, -0.2, { parent: root, tex: "paint" });
K.rivets(-1.15, 0.8, -3.6, 1.15, 0.8, -3.6, 8, 0.03, "#444444", { parent: root });

// Red Front Cowcatcher (Wedge/Plow)
K.extrude([[-1.1, 0], [1.1, 0], [0.8, -0.5], [-0.8, -0.5]], 0.6, "#cc1111", 0, 0.25, 3.5, { parent: root, rx: -0.3, tex: "paint" });
K.grille(1.6, 0.4, 7, "#111111", 0, 0.35, 3.7, { parent: root, rx: -0.3, tex: "metal" });

// Main Wheels (6 Red Drive Wheels)
const wheelZ = [1.2, -0.4, -2.0];
wheelZ.forEach((z, idx) => {
  // Left Wheel
  K.wheel(0.85, 0.18, "#cc1111", -1.2, 0.85, z, { parent: root, name: "wheel", axis: "x", spokes: 12, tyre: "#222222" });
  // Right Wheel
  K.wheel(0.85, 0.18, "#cc1111", 1.2, 0.85, z, { parent: root, name: "wheel", axis: "x", spokes: 12, tyre: "#222222" });
});

// Front Leading Small Wheels
K.wheel(0.4, 0.12, "#333333", -0.9, 0.4, 2.7, { parent: root, spokes: 6 });
K.wheel(0.4, 0.12, "#333333", 0.9, 0.4, 2.7, { parent: root, spokes: 6 });

// Connecting Side Rods
K.box(0.08, 0.12, 3.6, "#dddddd", -1.32, 0.85, -0.4, { parent: root, tex: "brushed", metal: 0.9 });
K.box(0.08, 0.12, 3.6, "#dddddd", 1.32, 0.85, -0.4, { parent: root, tex: "brushed", metal: 0.9 });
K.cyl(0.08, 0.08, 0.2, "#ffcc00", -1.32, 0.85, 1.2, { parent: root, rz: Math.PI/2, tex: "metal" });
K.cyl(0.08, 0.08, 0.2, "#ffcc00", 1.32, 0.85, 1.2, { parent: root, rz: Math.PI/2, tex: "metal" });

// Main Boiler (Green Body)
K.cyl(1.0, 1.0, 4.4, "#1b4d3e", 0, 2.3, 0.6, { parent: root, rx: Math.PI/2, tex: "paint" });
// Gold Boiler Bands/Rings
[-1.2, -0.3, 0.6, 1.5, 2.4].forEach(z => {
  K.torus(1.02, 0.025, "#d4af37", 0, 2.3, z, { parent: root, rx: Math.PI/2, metal: 0.9, rough: 0.2 });
});

// Smokebox Front Cap (Dark Metal)
K.sphere(1.0, "#22252a", 0, 2.3, 2.8, { parent: root, tex: "rust" });
K.torus(0.6, 0.03, "#d4af37", 0, 2.3, 2.85, { parent: root, metal: 0.8 });
K.cyl(0.12, 0.12, 0.15, "#d4af37", 0, 2.3, 2.9, { parent: root, rx: Math.PI/2, metal: 0.9 });

// Smokestack & Domes
K.cyl(0.35, 0.25, 0.9, "#1d1e22", 0, 3.6, 2.2, { parent: root, tex: "paint" });
K.torus(0.36, 0.04, "#d4af37", 0, 4.05, 2.2, { parent: root, rx: Math.PI/2, metal: 0.9 }); // Lip
K.lathe([[0, 0.4], [0.3, 0.3], [0.35, 0], [0, 0]], "#d4af37", 0, 3.3, 1.0, { parent: root, metal: 0.9 }); // Steam Dome
K.lathe([[0, 0.3], [0.25, 0.2], [0.3, 0], [0, 0]], "#d4af37", 0, 3.3, -0.4, { parent: root, metal: 0.9 }); // Sand Dome

// Brass Bell
K.lathe([[0.05, 0.2], [0.12, 0.05], [0.15, 0]], "#ffd700", 0, 3.4, 1.7, { parent: root, metal: 0.9, rough: 0.1 });
K.box(0.04, 0.3, 0.2, "#333333", 0, 3.35, 1.7, { parent: root, tex: "metal" });

// Headlamp
K.lamp(0.35, "#ffea88", 0, 2.4, 2.85, { parent: root, tex: "metal", metal: 0.8, glow: 1.5 });
K.box(0.8, 0.7, 0.4, "#cc1111", 0, 2.4, 2.7, { parent: root, tex: "paint" });

// Driver's Cab (Back)
const cab = K.group(0, 2.45, -2.1, { parent: root });
K.box(2.3, 2.1, 2.2, "#1b4d3e", 0, 0, 0, { parent: cab, tex: "paint" }); // Cab body
K.box(2.45, 0.15, 2.4, "#111111", 0, 1.1, 0, { parent: cab, tex: "plastic" }); // Curved Roof
K.box(2.35, 0.1, 2.3, "#cc1111", 0, 1.0, 0, { parent: cab, tex: "paint" }); // Roof trim
// Cab Windows & Doors
K.box(0.5, 0.6, 0.05, "#88ccff", -0.7, 0.4, 1.11, { parent: cab, metal: 0.9, rough: 0.1 }); // Front window L
K.box(0.5, 0.6, 0.05, "#88ccff", 0.7, 0.4, 1.11, { parent: cab, metal: 0.9, rough: 0.1 }); // Front window R
K.box(0.05, 0.6, 0.8, "#88ccff", -1.16, 0.4, 0.2, { parent: cab, metal: 0.9, rough: 0.1 }); // Side window L
K.box(0.05, 0.6, 0.8, "#88ccff", 1.16, 0.4, 0.2, { parent: cab, metal: 0.9, rough: 0.1 }); // Side window R

// Piping & Steam Tubes
K.tube([[0.95, 2.3, 2.0], [1.05, 2.3, 0.0], [1.1, 1.4, -1.0]], 0.04, "#d4af37", { parent: root, metal: 0.9 });
K.tube([[-0.95, 2.3, 2.0], [-1.05, 2.3, 0.0], [-1.1, 1.4, -1.0]], 0.04, "#d4af37", { parent: root, metal: 0.9 });
K.tube([[0, 3.3, -0.4], [0.6, 3.2, -0.4], [1.0, 2.7, -1.0]], 0.03, "#dddddd", { parent: root, metal: 0.8 });

return root;