// A machine / processor / module facing +Z (h: 1.6 m): a brushed steel cabinet with a round glass port showing an
// inner drum named "drum" (spin / spinloop), a glowing status lamp named "light" (glow), a pressure gauge, a control
// strip with a button named "button", pipes and a coil on top. Its front door is the casing (act "open").
const root = K.group(0, 0, 0);
const steel = { tex: "brushed", metal: 0.8, rough: 0.3 };

// the cabinet body and the inside a casing would hide
K.box(1.0, 1.4, 0.04, "#aeb4bc", 0, 0.75, -0.38, { parent: root, ...steel });                // a hollow cabinet: back,
for (const x of [-0.48, 0.48]) K.box(0.04, 1.4, 0.8, "#aeb4bc", x, 0.75, 0, { parent: root, ...steel });   // sides,
K.box(1.0, 0.04, 0.8, "#aeb4bc", 0, 1.43, 0, { parent: root, ...steel }); K.box(1.0, 0.04, 0.8, "#7d838c", 0, 0.07, 0, { parent: root });   // top, bottom
K.box(1.04, 0.06, 0.84, "#7d838c", 0, 0.03, 0, { parent: root, metal: 0.6 });                  // the plinth
K.box(0.9, 1.25, 0.02, "#2a2e36", 0, 0.75, -0.3, { parent: root });                              // the dark back inside
K.tube([[-0.38, 0.25, 0.1], [-0.38, 0.9, 0.1], [0.3, 1.25, 0.1]], 0.025, "#c9873a", { parent: root, metal: 0.8 });   // copper lines
K.box(0.22, 0.16, 0.06, "#2f8f4e", 0.28, 0.32, 0.1, { parent: root });                           // a filter cartridge

// the drum, turning behind the glass port (stays visible when the door opens)
const drum = K.group(0, 0.85, 0.3, { parent: root, name: "drum" });
K.cyl(0.3, 0.3, 0.18, "#d9dde2", 0, 0, 0, { parent: drum, rx: Math.PI / 2, metal: 0.85, rough: 0.25 });
for (let i = 0; i < 6; i++) {
  const a = i / 6 * Math.PI * 2;
  K.box(0.04, 0.26, 0.02, "#8e939b", Math.cos(a) * 0.15, Math.sin(a) * 0.15, 0.1, { parent: drum, rz: a + Math.PI / 2, metal: 0.8 });
}
K.cyl(0.05, 0.05, 0.04, "#5a5f68", 0, 0, 0.11, { parent: drum, rx: Math.PI / 2, metal: 0.9 });

// the front door: port ring, glass, gauge, control strip, lamp
const door = K.group(0, 0.75, 0.41, { parent: root, shell: true });
K.box(0.96, 1.36, 0.03, "#c4c8ce", 0, 0, 0, { parent: door, ...steel });
K.torus(0.34, 0.045, "#7d838c", 0, 0.1, 0.03, { parent: door, metal: 0.9, rough: 0.2 });
K.glass(0.6, 0.6, 0.01, 0, 0.1, 0.02, { parent: door });
K.cyl(0.09, 0.09, 0.03, "#eef1f4", -0.3, 0.52, 0.03, { parent: door, rx: Math.PI / 2 });         // gauge
K.box(0.012, 0.07, 0.01, "#c62828", -0.3, 0.54, 0.05, { parent: door, rz: -0.6 });
K.box(0.5, 0.12, 0.02, "#2a2e36", 0.12, -0.46, 0.025, { parent: door });                         // control strip
K.screen(0.22, 0.08, "98%", "#06140a", "#4ade80", 0.0, -0.46, 0.04, { parent: door });
const btn = K.group(0.28, -0.46, 0.04, { parent: door, name: "button" });
K.cyl(0.035, 0.035, 0.02, "#f2c14e", 0, 0, 0, { parent: btn, rx: Math.PI / 2, glow: 0.4 });
K.rivets(-0.44, 0.64, 0.02, 0.44, 0.64, 0.02, 8, 0.012, "#7d838c", { parent: door });
K.rivets(-0.44, -0.64, 0.02, 0.44, -0.64, 0.02, 8, 0.012, "#7d838c", { parent: door });
const lamp = K.group(0.3, 0.52, 0.03, { parent: door, name: "light" });
K.lamp(0.05, "#4ade80", 0, 0, 0, { parent: lamp, glow: 0.8 });

// on top: a pipe running off to the side and a condenser coil
K.cyl(0.06, 0.06, 0.5, "#8e939b", -0.3, 1.65, 0, { parent: root, metal: 0.8 });
K.tube([[-0.3, 1.9, 0], [-0.3, 2.0, 0], [-0.7, 2.0, 0]], 0.06, "#8e939b", { parent: root, metal: 0.8 });
K.helix(0.12, 0.018, 0.3, 6, "#c9873a", 0.25, 1.5, 0, { parent: root, metal: 0.85, name: "coil" });
return root;
