// signs with words facing +Z: sign on a post, shop board, placard, billboard, road sign, plaque, banner
const k = P.kind, text = P.text || "SIGN", c = P.c || "#2f5fa7", fg = P.c2 || "#ffffff";
if (k === "billboard") {
  for (const x of [-1.0, 1.0]) K.box(0.12, 2.0, 0.12, "#5a5a62", x, 1.0, -0.05, O({ metal: 0.6 }));
  K.box(2.8, 1.3, 0.1, "#3a3a40", 0, 2.6, 0, O({ metal: 0.5 }));
  K.label(text, 2.6, 1.1, c, fg, 0, 2.6, 0.06, O());
  for (const x of [-0.9, 0, 0.9]) K.lamp(0.07, "#fff2c0", x, 3.3, 0.25, O());
} else if (k === "road") {
  K.cyl(0.04, 0.04, 2.2, "#c4c8ce", 0, 1.1, -0.04, O({ metal: 0.8 }));
  K.cyl(0.4, 0.4, 0.04, "#ffffff", 0, 2.0, 0, O({ rx: Math.PI / 2, seg: P.c === "#d62828" ? 8 : 32 }));
  K.cyl(0.36, 0.36, 0.05, c, 0, 2.0, 0, O({ rx: Math.PI / 2, seg: P.c === "#d62828" ? 8 : 32 }));
  K.label(text, 0.56, 0.2, c, fg, 0, 2.0, 0.03, O());
} else if (k === "placard" || k === "banner") {
  if (k === "placard") { K.box(0.05, 1.3, 0.05, "#8a5530", 0, 0.65, -0.04, O({ tex: "wood" })); K.box(0.8, 0.5, 0.03, "#f3efe6", 0, 1.35, 0, O({ tex: "paint" })); K.label(text, 0.72, 0.4, "#f3efe6", c, 0, 1.35, 0.017, O()); }
  else { for (const x of [-1.1, 1.1]) K.cyl(0.03, 0.03, 2.2, "#8a5530", x, 1.1, 0, O({ tex: "wood" })); K.box(2.2, 0.6, 0.02, c, 0, 1.8, 0, O({ tex: "fabric" })); K.label(text, 2.0, 0.45, c, fg, 0, 1.8, 0.012, O()); }
} else if (k === "plaque") {
  K.box(1.0, 0.6, 0.06, P.c || "#d4a017", 0, 0.3, 0, O({ metal: 0.85, rough: 0.3 }));
  K.label(text, 0.85, 0.42, P.c || "#d4a017", "#3a2414", 0, 0.3, 0.032, O({ metal: 0.8 }));
} else {
  // a wooden sign on a post, or a shop board (k "board")
  if (k !== "board") K.box(0.1, 1.5, 0.1, "#6b4a2e", 0, 0.75, -0.06, O({ tex: "wood" }));
  const y = k === "board" ? 0.5 : 1.55;
  K.box(1.2, 0.55, 0.06, P.c || "#b5824a", 0, y, 0, O({ tex: "wood" }));
  K.box(1.26, 0.61, 0.04, shadeHex(P.c || "#b5824a", -0.3), 0, y, -0.02, O({ tex: "wood" }));
  K.label(text, 1.05, 0.4, P.c || "#b5824a", P.c2 || "#2a1a10", 0, y, 0.032, O());
}
