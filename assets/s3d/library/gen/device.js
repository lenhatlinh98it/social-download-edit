// devices with a front toward +Z: tv, monitor, laptop, radio, speaker, camera, microphone, lamp, fan, computer
const k = P.kind, c = P.c || "#2a2a2e";
if (k === "laptop") {
  K.box(1.0, 0.05, 0.7, "#8e9096", 0, 0.025, 0.1, O({ tex: "brushed", metal: 0.8 }));
  K.box(0.9, 0.012, 0.42, "#2a2a2e", 0, 0.055, 0.15, O());
  const lid = K.group(0, 0.05, -0.24, O({ rx: -0.25, name: "lid", axis: "x" }));
  K.box(1.0, 0.65, 0.03, "#8e9096", 0, 0.32, 0, { parent: lid, tex: "brushed", metal: 0.8 });
  K.screen(0.9, 0.55, P.text || "", "#2b6fd6", "#ffffff", 0, 0.33, 0.018, { parent: lid, name: "screen" });
} else if (k === "radio") {
  K.box(1.0, 0.6, 0.35, P.c || "#8a5530", 0, 0.3, 0, O({ tex: "wood" }));
  K.grille(0.45, 0.4, 7, "#d9c7a0", -0.22, 0.3, 0.18, O({ name: "speaker" }));
  K.cyl(0.08, 0.08, 0.05, "#d4a017", 0.3, 0.38, 0.18, O({ rx: Math.PI / 2, metal: 0.85, name: "knob", axis: "z" }));
  K.cyl(0.06, 0.06, 0.05, "#d4a017", 0.3, 0.18, 0.18, O({ rx: Math.PI / 2, metal: 0.85 }));
  K.cyl(0.01, 0.01, 0.6, "#c4c8ce", 0.38, 0.85, -0.1, O({ rz: -0.35, metal: 0.9 }));
} else if (k === "speaker") {
  K.box(0.7, 1.0, 0.55, c, 0, 0.5, 0, O({ tex: "rubber" }));
  for (const [y, r] of [[0.68, 0.22], [0.28, 0.14]]) {
    K.cyl(r, r, 0.03, "#1d1d22", 0, y, 0.28, O({ rx: Math.PI / 2 }));
    K.cyl(r * 0.85, r * 0.4, 0.06, "#3a3a40", 0, y, 0.27, O({ rx: Math.PI / 2, name: y > 0.5 ? "cone" : undefined }));
    K.sphere(r * 0.25, "#5a5a62", 0, y, 0.29, O());
  }
} else if (k === "camera") {
  K.box(1.0, 0.6, 0.4, c, 0, 0.3, 0, O({ tex: "rubber" }));
  K.cyl(0.24, 0.26, 0.4, "#1d1d22", 0, 0.3, 0.38, O({ rx: Math.PI / 2 }));
  K.cyl(0.18, 0.18, 0.02, "#3a5fa0", 0, 0.3, 0.59, O({ rx: Math.PI / 2, rough: 0.05, metal: 0.5 }));
  K.box(0.2, 0.12, 0.25, "#3a3a40", -0.3, 0.66, 0, O()); K.cyl(0.06, 0.06, 0.06, "#c62828", 0.32, 0.63, 0.05, O({ name: "button" }));
} else if (k === "microphone") {
  K.cyl(0.25, 0.28, 0.05, "#2a2a2e", 0, 0.025, 0, O({ metal: 0.7 }));
  K.cyl(0.025, 0.025, 1.1, "#8e9096", 0, 0.6, 0, O({ metal: 0.9 }));
  K.cyl(0.07, 0.06, 0.25, "#2a2a2e", 0, 1.22, 0.05, O({ rx: 0.35 }));
  K.sphere(0.1, "#8e9096", 0, 1.36, 0.1, O({ tex: "brushed", metal: 0.8 }));
} else if (k === "lamp") {
  K.cyl(0.18, 0.22, 0.05, "#2a2a2e", 0, 0.025, 0, O({ metal: 0.6 }));
  K.cyl(0.025, 0.025, 1.0, "#c4c8ce", 0, 0.53, 0, O({ metal: 0.9 }));
  K.cone(0.3, 0.35, P.c || "#e8d6a8", 0, 1.15, 0, O({ tex: "fabric" }));
  K.sphere(0.08, "#fff2c0", 0, 1.04, 0, O({ glow: 2, name: "bulb" })); K.light("#ffe0a0", 2, 0, 1.0, 0, O());
} else if (k === "fan") {
  K.cyl(0.25, 0.3, 0.06, c, 0, 0.03, 0, O()); K.cyl(0.03, 0.03, 0.8, "#8e9096", 0, 0.45, 0, O({ metal: 0.8 }));
  const blades = K.group(0, 0.95, 0.12, O({ name: "blades", axis: "z" }));
  for (let i = 0; i < 3; i++) K.box(0.12, 0.34, 0.01, P.c2 || "#5aa8d6", Math.sin(i * 2.09) * 0.17, Math.cos(i * 2.09) * 0.17, 0, { parent: blades, rz: -i * 2.09 });
  K.torus(0.38, 0.012, "#c4c8ce", 0, 0.95, 0.14, O({ metal: 0.8 })); K.sphere(0.07, c, 0, 0.95, 0.06, O());
} else {
  // tv / monitor / computer screen on a stand
  const old = k === "tv" && /old|retro|vintage|crt/.test(P.look || "");
  if (old) { K.box(1.0, 0.8, 0.7, P.c || "#8a5530", 0, 0.55, 0, O({ tex: "wood" })); K.screen(0.66, 0.52, P.text || "", "#3a5f4a", "#e6ffd6", -0.1, 0.57, 0.36, O({ name: "screen" }));
    for (const y of [0.72, 0.5]) K.cyl(0.05, 0.05, 0.04, "#d4a017", 0.38, y, 0.36, O({ rx: Math.PI / 2, metal: 0.85 })); }
  else {
    K.box(0.5, 0.04, 0.3, c, 0, 0.02, 0, O({ metal: 0.5 })); K.box(0.08, 0.3, 0.06, c, 0, 0.18, -0.02, O({ metal: 0.5 }));
    K.box(1.3, 0.78, 0.06, c, 0, 0.72, 0, O({ metal: 0.4, rough: 0.3 }));
    K.screen(1.2, 0.68, P.text || "", "#2b6fd6", "#ffffff", 0, 0.72, 0.035, O({ name: "screen" }));
  }
}
