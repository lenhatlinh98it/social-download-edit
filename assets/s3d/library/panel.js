// An elevator / machine control panel facing +Z (h: 0.45 m): a brushed steel plate with floor buttons, a big
// close-door button named "button", an open-door button, a firefighter keyhole named "key". Its front plate is the
// casing (act "open"): behind it a wire runs from the close button to nowhere, its cut end dangling.
const root = K.group(0, 0, 0);
const steel = { tex: "brushed", metal: 0.85, rough: 0.3 };

// the box in the wall and what is inside it
K.box(0.32, 0.47, 0.08, "#3a3a40", 0, 0.235, -0.05, { parent: root, metal: 0.5 });
K.box(0.28, 0.43, 0.01, "#1d1f24", 0, 0.235, -0.01, { parent: root });
K.box(0.07, 0.05, 0.03, "#2f8f4e", -0.08, 0.36, 0.0, { parent: root });                 // a small circuit board
K.tube([[0.0, 0.12, 0.01], [0.03, 0.1, 0.02], [0.05, 0.16, 0.03], [0.09, 0.2, 0.02], [0.1, 0.14, 0.03]], 0.006,
  "#c62828", { parent: root, name: "wire" });                                             // the wire to nowhere
K.sphere(0.009, "#d4a017", 0.1, 0.135, 0.03, { parent: root, metal: 0.9 });               // its bare copper end

// the front plate (the casing) with everything on it
const plate = K.group(0, 0.235, 0.0, { parent: root, shell: true });
K.box(0.3, 0.45, 0.012, "#c4c8ce", 0, 0, 0.0, { parent: plate, ...steel });
for (const [x, y] of [[-0.13, 0.205], [0.13, 0.205], [-0.13, -0.205], [0.13, -0.205]])
  K.cyl(0.007, 0.007, 0.006, "#7d8189", x, y, 0.008, { parent: plate, rx: Math.PI / 2, metal: 0.9 });
// floor buttons 1-6 in two rows
let n = 1;
for (const y of [0.15, 0.09, 0.03]) for (const x of [-0.055, 0.055]) {
  K.cyl(0.022, 0.022, 0.012, "#eef1f4", x, y, 0.01, { parent: plate, rx: Math.PI / 2, rough: 0.3 });
  K.label(String(n++), 0.025, 0.025, "#eef1f4", "#2a2a2e", x, y, 0.0165, { parent: plate });
}
// open-door and close-door buttons
K.cyl(0.026, 0.026, 0.012, "#eef1f4", -0.06, -0.05, 0.01, { parent: plate, rx: Math.PI / 2 });
K.label("◀▶", 0.03, 0.02, "#eef1f4", "#2a2a2e", -0.06, -0.05, 0.0165, { parent: plate });
const close = K.group(0.06, -0.05, 0.012, { parent: plate, name: "button" });
K.cyl(0.03, 0.03, 0.014, "#f2c14e", 0, 0, 0, { parent: close, rx: Math.PI / 2, glow: 0.5 });
K.label("▶◀", 0.034, 0.022, "#f2c14e", "#2a2a2e", 0, 0, 0.0075, { parent: close });
// the firefighter key switch
const key = K.group(0, -0.15, 0.01, { parent: plate, name: "key" });
K.cyl(0.024, 0.024, 0.01, "#8e9096", 0, 0, 0, { parent: key, rx: Math.PI / 2, metal: 0.9 });
K.box(0.006, 0.026, 0.004, "#1d1d22", 0, 0, 0.006, { parent: key });
K.label("FIRE", 0.06, 0.02, "#c62828", "#ffffff", 0, -0.19, 0.008, { parent: plate });
return root;
