// vehicles facing +Z (they drive along z): car, taxi, truck, van, bus, police car, cart, wagon, carriage, bicycle,
// tractor. Wheels are named "wheel" (spin:wheel turns them)
const k = P.kind, c = P.c || ({ taxi: "#f2c14e", police: "#f3efe6", bus: "#e8772e", truck: "#c62828" }[k] || "#2f5fa7");
const wheels = (xs, zs, r, w, col) => { for (const x of xs) for (const z of zs) K.wheel(r, w, col || "#2a2a2e", x, r, z, O({ name: "wheel" })); };
const lamps = (y, z, x) => { for (const s of [-1, 1]) K.lamp(0.08, "#fff2c0", s * x, y, z, O()); };
if (k === "cart" || k === "wagon" || k === "carriage") {
  const wood = P.c || "#8a5530";
  K.box(1.2, 0.5, 2.0, wood, 0, 0.85, 0, O({ tex: "wood" }));
  K.box(1.1, 0.42, 1.9, shadeHex(wood, -0.3), 0, 0.9, 0, O());
  wheels([-0.66, 0.66], k === "cart" ? [0] : [-0.65, 0.65], 0.45, 0.08, "#5a3a22");
  if (k === "wagon") for (let i = 0; i < 5; i++) K.torus(0.62, 0.025, "#6b4a2e", 0, 1.1, -0.9 + i * 0.45, O());
  if (k === "wagon") K.cyl(0.62, 0.62, 1.95, P.c2 || "#efe6d0", 0, 1.1, 0, O({ rx: Math.PI / 2, tex: "fabric" }));
  if (k === "carriage") { K.box(1.15, 0.8, 1.2, P.c2 || "#2a1a10", 0, 1.5, -0.2, O({ tex: "paint" })); K.glass(0.02, 0.4, 0.5, 0.58, 1.55, -0.2, O()); }
  for (const x of [-0.25, 0.25]) K.box(0.06, 0.06, 1.4, "#6b4a2e", x, 0.7, 1.6, O({ tex: "wood" }));   // shafts
} else if (k === "bicycle") {
  for (const z of [-0.5, 0.5]) K.torus(0.33, 0.03, "#1d1d22", 0, 0.35, z, O({ ry: Math.PI / 2 }));
  K.tube([[0, 0.35, -0.5], [0, 0.75, -0.1], [0, 0.78, 0.35], [0, 0.35, 0.5]], 0.025, c, O());
  K.tube([[0, 0.35, -0.5], [0, 0.4, 0], [0, 0.75, -0.1]], 0.025, c, O());
  K.box(0.12, 0.04, 0.22, "#1d1d22", 0, 0.82, -0.12, O());
  K.tube([[-0.25, 0.95, 0.38], [0, 0.92, 0.36], [0.25, 0.95, 0.38]], 0.02, "#5a5a62", O());
} else if (k === "tractor") {
  K.box(0.9, 0.7, 1.5, c === "#2f5fa7" ? "#3a8f4b" : c, 0, 0.9, 0.3, O({ tex: "paint" }));
  K.box(0.9, 0.9, 0.8, c === "#2f5fa7" ? "#3a8f4b" : c, 0, 1.4, -0.5, O({ tex: "paint" }));
  K.glass(0.8, 0.6, 0.02, 0, 1.55, -0.09, O());
  K.cyl(0.06, 0.06, 0.6, "#2a2a2e", 0.3, 1.5, 0.7, O());
  wheels([-0.6, 0.6], [-0.6], 0.6, 0.3); wheels([-0.5, 0.5], [0.75], 0.35, 0.2);
  lamps(0.95, 1.06, 0.3);
} else {
  // motor vehicles: a body, a cabin with windows, bumpers, lamps, wheels
  const big = k === "bus" || k === "truck", Lb = big ? 4.0 : k === "van" ? 3.2 : 2.6, W = big ? 1.4 : 1.15, low = 0.35;
  K.box(W, 0.55, Lb, c, 0, low + 0.3, 0, O({ tex: "paint", metal: 0.3 }));
  if (k === "truck") {
    K.box(W, 0.9, 1.0, c, 0, low + 0.95, Lb / 2 - 0.55, O({ tex: "paint" }));
    K.glass(W * 0.85, 0.45, 0.02, 0, low + 1.1, Lb / 2 - 0.04, O());
    K.box(W, 1.2, Lb - 1.2, P.c2 || "#d9d4c8", 0, low + 1.05, -0.55, O({ tex: "metal" }));
  } else if (k === "bus" || k === "van") {
    K.box(W, 0.95, Lb * 0.96, c, 0, low + 1.0, -0.02, O({ tex: "paint" }));
    for (let i = 0; i < (k === "bus" ? 5 : 2); i++) for (const s of [-1, 1]) K.glass(0.02, 0.4, 0.55, s * W / 2, low + 1.15, Lb / 2 - 0.7 - i * 0.7, O());
    K.glass(W * 0.85, 0.5, 0.02, 0, low + 1.15, Lb * 0.48 + 0.01, O());
  } else {
    K.box(W * 0.92, 0.5, Lb * 0.5, shadeHex(c, 0.05), 0, low + 0.8, -0.15, O({ tex: "paint" }));
    K.glass(W * 0.8, 0.36, 0.02, 0, low + 0.82, Lb * 0.1 + 0.02, O({ rx: -0.3 }));
    for (const s of [-1, 1]) K.glass(0.02, 0.3, Lb * 0.4, s * W * 0.465, low + 0.82, -0.15, O());
    if (k === "taxi") K.label("TAXI", 0.4, 0.14, "#1d1d22", "#f2c14e", 0, low + 1.12, -0.15, O());
    if (k === "police") { K.box(W, 0.12, Lb * 0.5, "#1d2a5c", 0, low + 0.45, -0.15, O()); K.box(0.5, 0.1, 0.15, "#c62828", -0.13, low + 1.1, -0.15, O({ glow: 1 })); K.box(0.25, 0.1, 0.15, "#2f5fa7", 0.13, low + 1.1, -0.15, O({ glow: 1 })); }
  }
  K.box(W + 0.04, 0.12, 0.1, "#3a3a40", 0, low + 0.08, Lb / 2, O({ metal: 0.6 }));
  K.box(W + 0.04, 0.12, 0.1, "#3a3a40", 0, low + 0.08, -Lb / 2, O({ metal: 0.6 }));
  K.grille(W * 0.5, 0.18, 5, "#2a2a2e", 0, low + 0.32, Lb / 2 + 0.01, O());
  lamps(low + 0.4, Lb / 2 + 0.01, W * 0.36);
  for (const s of [-1, 1]) K.box(0.18, 0.08, 0.02, "#c62828", s * W * 0.38, low + 0.42, -Lb / 2 - 0.01, O({ glow: 0.6 }));
  wheels([-W / 2 + 0.05, W / 2 - 0.05], big ? [-Lb * 0.33, Lb * 0.33] : [-Lb * 0.32, Lb * 0.32], 0.34, 0.22);
  if (P.text) K.label(P.text, Lb * 0.4, 0.2, c, "#ffffff", W / 2 + 0.01, low + 0.35, 0, O({ ry: Math.PI / 2 }));
}
