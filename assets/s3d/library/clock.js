
K.cyl(0.42, 0.42, 0.12, "#d4a017", 0, 0.5, -0.02, { rx: Math.PI / 2, tex: "metal", metal: 0.9 });
K.cyl(0.38, 0.38, 0.02, "#fbf7ee", 0, 0.5, 0.05, { rx: Math.PI / 2 });
for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; K.box(0.02, 0.07, 0.01, "#222", Math.sin(a) * 0.31, 0.5 + Math.cos(a) * 0.31, 0.065, { rz: -a }); }
K.label("ROLEX", 0.18, 0.05, "#fbf7ee", "#1a3c6e", 0, 0.68, 0.066);
const hr = K.group(0, 0.5, 0.075, { name: "hour" }); K.box(0.035, 0.2, 0.012, "#111", 0, 0.1, 0, { parent: hr });
const mn = K.group(0, 0.5, 0.085, { name: "minute" }); K.box(0.025, 0.29, 0.012, "#111", 0, 0.145, 0, { parent: mn });
K.cyl(0.025, 0.025, 0.03, "#d4a017", 0, 0.5, 0.09, { rx: Math.PI / 2 });
K.cyl(0.05, 0.05, 0.08, "#d4a017", 0, 0.96, 0);
