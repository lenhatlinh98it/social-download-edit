// Pedestrian Crosswalk Push-Button Box (h: 1.4m)
const root = K.group(0, 0, 0);

// Concrete Base / Ground Anchor
K.cyl(0.18, 0.2, 0.08, "#666666", 0, 0.04, 0, { parent: root, tex: "concrete" });
K.rivets(-0.12, 0.08, -0.12, 0.12, 0.08, 0.12, 4, 0.015, "#333333", { parent: root });

// Main Metal Pole (Grey Steel)
K.cyl(0.06, 0.06, 1.4, "#778899", 0, 0.7, 0, { parent: root, tex: "metal", metal: 0.8, rough: 0.3 });
K.cyl(0.07, 0.07, 0.04, "#445566", 0, 1.38, 0, { parent: root, tex: "metal" }); // Top Pole Cap

// Pole Mounting Brackets (Attaching Box to Pole)
K.box(0.1, 0.06, 0.16, "#333333", 0, 1.15, 0.05, { parent: root, tex: "metal" });
K.box(0.1, 0.06, 0.16, "#333333", 0, 0.75, 0.05, { parent: root, tex: "metal" });

// Main Yellow Button Enclosure Box
const boxY = 0.95;
K.box(0.26, 0.48, 0.18, "#ffcc00", 0, boxY, 0.15, { parent: root, tex: "paint" });
K.panel(0.24, 0.46, "#e6b800", 0, boxY, 0.24, { parent: root, tex: "plastic" }); // Front Raised Faceplate

// Screws on Enclosure Corners
[[-0.1, 1.16], [0.1, 1.16], [-0.1, 0.74], [0.1, 0.74]].forEach(([x, y]) => {
  K.cyl(0.008, 0.008, 0.01, "#444444", x, y, 0.25, { parent: root, rx: Math.PI/2, metal: 0.9 });
});

// Pedestrian Instruction Sign Panel ("WALK")
K.box(0.2, 0.22, 0.01, "#ffffff", 0, 1.06, 0.246, { parent: root, tex: "plastic" });
K.label("WALK", 0.16, 0.06, "#ffffff", "#111111", 0, 1.12, 0.252, { parent: root });
// Walking Man Icon Representation (Geometric shapes)
K.sphere(0.018, "#00aa44", 0, 1.04, 0.253, { parent: root }); // Head
K.box(0.015, 0.04, 0.01, "#00aa44", 0, 1.01, 0.253, { parent: root }); // Body
K.tube([[0, 1.0, 0.253], [-0.015, 0.97, 0.253]], 0.005, "#00aa44", { parent: root }); // Leg L
K.tube([[0, 1.0, 0.253], [0.015, 0.97, 0.253]], 0.005, "#00aa44", { parent: root }); // Leg R

// Arrow Sign Plate (Points Left/Right)
K.box(0.18, 0.06, 0.01, "#ffffff", 0, 0.91, 0.246, { parent: root });
K.extrude([[-0.06, 0], [0.02, 0.02], [0.02, 0.01], [0.06, 0.01], [0.06, -0.01], [0.02, -0.01], [0.02, -0.02]], 0.005, "#111111", 0, 0.91, 0.25, { parent: root });

// Push Button Housing Collar (Bezel)
K.cyl(0.065, 0.065, 0.02, "#222222", 0, 0.79, 0.25, { parent: root, rx: Math.PI/2, tex: "metal", metal: 0.8 });
K.torus(0.065, 0.008, "#999999", 0, 0.79, 0.26, { parent: root, metal: 0.9 });

// THE PUSH BUTTON (Moving Part)
const pushBtn = K.group(0, 0.79, 0.26, { parent: root, name: "button" });
K.cyl(0.055, 0.055, 0.03, "#cc0000", 0, 0, 0, { parent: pushBtn, rx: Math.PI/2, tex: "plastic", rough: 0.2 });
K.sphere(0.052, "#ff2222", 0, 0, 0.01, { parent: pushBtn, glow: 0.3 }); // Rounded button face

// Indicator Light LED above button
K.lamp(0.018, "#ff0000", 0, 0.86, 0.25, { parent: root, glow: 1.0 });

// Wire Conduit Cable (Running down the pole)
K.tube([[0, 0.72, 0.06], [0, 0.65, 0.04], [0, 0.2, 0.04]], 0.012, "#111111", { parent: root, tex: "rubber" });
K.box(0.03, 0.02, 0.03, "#444444", 0, 0.65, 0.05, { parent: root, tex: "metal" }); // Wire clamp

return root;