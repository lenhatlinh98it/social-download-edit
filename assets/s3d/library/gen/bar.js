// long things lying across the picture (along X): pipe, pole, beam, plank, log, rope, chain, ladder, fence
const k = P.kind, L = 2.2;
if (k === "pipe") {
  K.cyl(0.14, 0.14, L, P.c || "#8e9096", 0, 0.14, 0, O({ rz: Math.PI / 2, metal: 0.75, tex: "rust" }));
  for (const x of [-L / 2, L / 2]) K.cyl(0.18, 0.18, 0.08, "#5a5a62", x, 0.14, 0, O({ rz: Math.PI / 2, metal: 0.8 }));
} else if (k === "log") {
  K.cyl(0.25, 0.27, L, P.c || "#6b4a2e", 0, 0.26, 0, O({ rz: Math.PI / 2, tex: "wood" }));
  for (const s of [-1, 1]) K.cyl(0.24, 0.24, 0.01, "#c9a26a", s * L / 2, 0.26, 0, O({ rz: Math.PI / 2 }));
} else if (k === "beam" || k === "plank") {
  const h = k === "beam" ? 0.3 : 0.06;
  K.box(L, h, 0.3, P.c || (k === "beam" ? "#8e9096" : "#b5824a"), 0, h / 2, 0, O({ tex: k === "beam" ? "rust" : "wood", metal: k === "beam" ? 0.6 : 0 }));
  if (k === "beam") K.rivets(-L / 2 + 0.1, h * 0.75, 0.16, L / 2 - 0.1, h * 0.75, 0.16, 12, 0.02, "#5a5a62", O());
} else if (k === "rope" || k === "chain") {
  if (k === "rope") { const pts = []; for (let i = 0; i <= 20; i++) pts.push([-L / 2 + i * L / 20, 0.06 + Math.abs(Math.sin(i * 0.7)) * 0.04, Math.sin(i * 1.3) * 0.15]); K.tube(pts, 0.04, P.c || "#c9a26a", O({ tex: "fabric" })); }
  else for (let i = 0; i < 14; i++) K.torus(0.07, 0.018, "#8e9096", -L / 2 + 0.08 + i * 0.15, 0.09, 0, O({ ry: i % 2 ? Math.PI / 2 : 0, metal: 0.85 }));
} else if (k === "ladder") {
  for (const x of [-0.25, 0.25]) K.box(0.06, 2.2, 0.06, P.c || "#b5824a", x, 1.1, 0, O({ tex: "wood" }));
  for (let i = 0; i < 7; i++) K.cyl(0.025, 0.025, 0.5, P.c || "#b5824a", 0, 0.2 + i * 0.3, 0, O({ rz: Math.PI / 2, tex: "wood" }));
} else if (k === "fence") {
  for (let i = 0; i < 6; i++) { K.box(0.12, 1.0, 0.05, P.c || "#e8e2d2", -L / 2 + 0.2 + i * 0.36, 0.5, 0, O({ tex: "wood" })); K.cone(0.085, 0.12, P.c || "#e8e2d2", -L / 2 + 0.2 + i * 0.36, 1.06, 0, O({ seg: 4 })); }
  for (const y of [0.3, 0.75]) K.box(L, 0.08, 0.04, P.c || "#e8e2d2", 0, y, -0.045, O({ tex: "wood" }));
} else {
  // pole / post / stick
  K.cyl(0.07, 0.08, 2.2, P.c || "#6b4a2e", 0, 1.1, 0, O({ tex: "wood" }));
  K.cyl(0.11, 0.11, 0.06, "#3a3a40", 0, 0.03, 0, O({ metal: 0.7 }));
}
