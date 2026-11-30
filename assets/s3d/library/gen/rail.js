// a stretch of railway track across the picture (along X), on sleepers and ballast: P.gap (a gap between rail
// ends, metres at this 1 m scale), P.kind "buckled" (rails bent sideways by heat)
const L = 2.4, gap = P.gap || 0, buckled = P.kind === "buckled";
K.box(L + 0.3, 0.12, 1.1, "#7a756d", 0, 0.06, 0, O({ tex: "concrete" }));                    // ballast bed
for (let i = 0; i < 14; i++) { const x = (Math.sin(i * 7.3) * 0.5) * L, z = Math.cos(i * 3.1) * 0.5;
  K.sphere(0.04 + (i % 3) * 0.01, ["#8e8a83", "#6a665f", "#9a958c"][i % 3], x, 0.12, z, O({ rough: 0.95 })); }
for (let i = 0; i < 7; i++) K.box(0.16, 0.08, 1.0, "#5a4232", -L / 2 + 0.17 + i * (L - 0.34) / 6, 0.16, 0, O({ tex: "wood" }));
const railZ = [-0.3, 0.3];
for (const z of railZ) {
  if (buckled) {
    const pts = []; for (let i = 0; i <= 16; i++) { const x = -L / 2 + i * L / 16; pts.push([x, 0.27, z + Math.sin((i / 16) * Math.PI * 2) * 0.18 * Math.sin((i / 16) * Math.PI)]); }
    K.tube(pts, 0.035, "#9a9ca2", O({ metal: 0.85, rough: 0.3 }));
    continue;
  }
  const seg = (x0, x1) => {          // one rail length: head, web, foot
    const w = x1 - x0, x = (x0 + x1) / 2;
    K.box(w, 0.05, 0.07, "#b9bcc2", x, 0.3, z, O({ metal: 0.9, rough: 0.22 }));
    K.box(w, 0.07, 0.025, "#8e9096", x, 0.245, z, O({ metal: 0.8, tex: "rust" }));
    K.box(w, 0.025, 0.12, "#7d7f85", x, 0.21, z, O({ metal: 0.8, tex: "rust" }));
  };
  if (gap > 0) {
    seg(-L / 2, -gap / 2); seg(gap / 2, L / 2);
    for (const s of [-1, 1]) K.box(0.36, 0.06, 0.012, "#5a5a62", 0, 0.245, z + s * 0.025, O({ metal: 0.7, tex: "rust" }));   // fishplates
    for (const x of [-0.13, -0.06, 0.06, 0.13]) K.cyl(0.012, 0.012, 0.1, "#3a3a40", x, 0.245, z, O({ rx: Math.PI / 2, metal: 0.8 }));
  } else seg(-L / 2, L / 2);
}
