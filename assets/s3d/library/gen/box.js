// box-shaped things, hollow with a front that opens (o.shell): crate, safe, cabinet, locker, fridge, chest,
// parcel, suitcase, drawer, toolbox
const k = P.kind;
if (k === "safe") {
  const c = P.c || "#4a5058";
  K.box(1.0, 1.1, 0.9, c, 0, 0.6, -0.05, O({ tex: "metal", metal: 0.7 }));
  const door = K.group(0, 0.6, 0.41, O({ shell: true }));
  K.box(0.86, 0.96, 0.06, c, 0, 0, 0, { parent: door, tex: "brushed", metal: 0.8 });
  K.cyl(0.13, 0.13, 0.05, "#c4c8ce", -0.15, 0.1, 0.05, { parent: door, rx: Math.PI / 2, metal: 0.9, rough: 0.2 });
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; K.box(0.008, 0.03, 0.01, "#1d1d22", -0.15 + Math.cos(a) * 0.1, 0.1 + Math.sin(a) * 0.1, 0.078, { parent: door, rz: a }); }
  for (let i = 0; i < 3; i++) K.box(0.18, 0.03, 0.03, "#c4c8ce", 0.22, 0.1, 0.06, { parent: door, rz: i * Math.PI / 3, metal: 0.9 });
  K.rivets(-0.38, 0.42, 0.04, 0.38, 0.42, 0.04, 8, 0.015, "#8e9096", { parent: door });
  K.rivets(-0.38, -0.42, 0.04, 0.38, -0.42, 0.04, 8, 0.015, "#8e9096", { parent: door });
  for (const x of [-0.4, 0.4]) K.box(0.14, 0.1, 0.1, "#2a2a2e", x, 0.05, 0.3, O());
  K.box(0.6, 0.4, 0.05, "#d4a017", 0, 0.45, 0.1, O({ metal: 0.85, rough: 0.3 }));      // gold inside
} else if (k === "cabinet" || k === "locker" || k === "fridge" || k === "wardrobe") {
  const c = P.c || (k === "fridge" ? "#eef1f4" : k === "locker" ? "#5a7fa6" : "#8a5530"), tex = k === "fridge" ? "plastic" : k === "locker" ? "paint" : "wood";
  K.box(0.9, 2.0, 0.06, c, 0, 1.0, -0.32, O({ tex }));
  for (const x of [-0.42, 0.42]) K.box(0.06, 2.0, 0.7, c, x, 1.0, 0, O({ tex }));
  K.box(0.9, 0.06, 0.7, c, 0, 1.97, 0, O({ tex })); K.box(0.9, 0.06, 0.7, c, 0, 0.03, 0, O({ tex }));
  for (const y of [0.6, 1.2]) K.box(0.8, 0.03, 0.6, c, 0, y, 0, O({ tex }));
  const door = K.group(0, 1.0, 0.36, O({ shell: true, name: P.door || undefined }));
  K.box(0.86, 1.94, 0.04, c, 0, 0, 0, { parent: door, tex });
  K.box(0.04, 0.4, 0.05, "#c4c8ce", 0.34, 0.05, 0.04, { parent: door, metal: 0.9 });
  if (k === "locker") for (let i = 0; i < 5; i++) K.box(0.4, 0.02, 0.01, "#3a4a5e", 0, 0.75 - i * 0.05, 0.025, { parent: door });
  if (P.text) K.label(P.text, 0.5, 0.12, c, "#1d1d22", 0, 0.6, 0.025, { parent: door });
} else if (k === "chest") {
  const c = P.c || "#8a5530";
  K.box(1.1, 0.6, 0.7, c, 0, 0.3, 0, O({ tex: "wood" }));
  const lid = K.group(0, 0.6, -0.35, O({ shell: true }));
  K.cyl(0.35, 0.35, 1.1, c, 0, 0, 0.35, { parent: lid, rz: Math.PI / 2, tex: "wood" });
  for (const x of [-0.4, 0.4]) { K.box(0.08, 0.62, 0.72, "#5a5a62", x, 0.3, 0, O({ metal: 0.7, tex: "rust" })); }
  K.box(0.14, 0.16, 0.05, "#d4a017", 0, 0.52, 0.36, O({ metal: 0.85 }));
  K.sphere(0.2, "#d4a017", 0, 0.55, 0, O({ metal: 0.9, rough: 0.25 }));
} else if (k === "suitcase") {
  const c = P.c || "#7a3a2a";
  K.box(1.0, 0.7, 0.3, c, 0, 0.38, 0, O({ tex: "rubber" }));
  K.box(1.02, 0.04, 0.31, "#3a2414", 0, 0.38, 0, O());
  K.tube([[-0.14, 0.73, 0], [-0.12, 0.85, 0], [0.12, 0.85, 0], [0.14, 0.73, 0]], 0.025, "#2a1a10", O());
  for (const x of [-0.42, 0.42]) K.cyl(0.035, 0.035, 0.03, "#1d1d22", x, 0.02, 0.1, O({ rz: Math.PI / 2 }));
  if (P.text) K.label(P.text, 0.4, 0.14, "#f3efe6", "#2a1a10", 0.2, 0.5, 0.152, O());
} else if (k === "parcel") {
  K.box(1.0, 0.7, 0.8, P.c || "#c9a26a", 0, 0.35, 0, O({ tex: "paint" }));
  K.box(1.01, 0.08, 0.81, "#e6d3a3", 0, 0.66, 0, O()); K.box(0.12, 0.71, 0.81, "#e6d3a3", 0, 0.35, 0, O());
  K.label(P.text || "FRAGILE", 0.42, 0.14, "#f3efe6", "#c62828", 0.22, 0.32, 0.401, O());
} else if (k === "toolbox") {
  K.box(1.0, 0.5, 0.45, P.c || "#c62828", 0, 0.25, 0, O({ tex: "paint", metal: 0.4 }));
  K.tube([[-0.25, 0.5, 0], [-0.22, 0.68, 0], [0.22, 0.68, 0], [0.25, 0.5, 0]], 0.03, "#2a2a2e", O());
  K.box(0.12, 0.06, 0.04, "#c4c8ce", 0, 0.42, 0.23, O({ metal: 0.9 }));
} else {
  // crate: wooden slats with corner posts, a stencilled word
  const c = P.c || "#b5824a";
  K.box(0.9, 0.9, 0.9, shadeHex(c, -0.35), 0, 0.45, 0, O());
  for (const [x, z] of [[-0.45, 0.45], [0.45, 0.45], [-0.45, -0.45], [0.45, -0.45]]) K.box(0.08, 0.96, 0.08, c, x, 0.48, z, O({ tex: "wood" }));
  for (let i = 0; i < 4; i++) for (const z of [0.46, -0.46]) K.box(0.92, 0.18, 0.03, c, 0, 0.13 + i * 0.22, z, O({ tex: "wood" }));
  for (let i = 0; i < 4; i++) for (const x of [0.46, -0.46]) K.box(0.03, 0.18, 0.92, c, x, 0.13 + i * 0.22, 0, O({ tex: "wood" }));
  K.box(0.92, 0.12, 0.03, c, 0, 0.47, 0.475, O({ tex: "wood", rz: 0.78 }));
  if (P.text) K.label(P.text, 0.6, 0.16, c, "#2a1a10", 0, 0.68, 0.48, O());
}
