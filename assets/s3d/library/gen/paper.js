// paper things standing up, their face toward +Z: newspaper, letter, map, ticket, poster, book, note
// P.kind, P.text (headline / title), P.c (paper or cover colour)
const k = P.kind;
if (k === "book") {
  const cover = P.c || "#8c2f39";
  K.box(0.7, 1.0, 0.16, cover, 0, 0.5, 0, O({ tex: "fabric" }));
  K.box(0.66, 0.96, 0.13, "#f3ecd8", 0.03, 0.5, 0, O());                       // the pages, seen at the edge
  K.box(0.08, 1.0, 0.17, P.c2 || "#5e1f27", -0.33, 0.5, 0, O({ tex: "fabric" }));   // spine
  K.label(P.text || "BOOK", 0.5, 0.14, cover, "#f2d16b", 0.02, 0.68, 0.081, O());
  K.box(0.5, 0.02, 0.005, "#f2d16b", 0.02, 0.58, 0.082, O());
} else if (k === "ticket") {
  K.box(1.0, 0.45, 0.012, P.c || "#f2c14e", 0, 0.225, 0, O());
  K.label(P.text || "TICKET", 0.62, 0.16, P.c || "#f2c14e", "#3a2414", -0.1, 0.27, 0.008, O());
  for (let i = 0; i < 7; i++) K.box(0.012, 0.03, 0.004, "#3a2414", 0.3, 0.06 + i * 0.055, 0.008, O());   // tear line
  K.label("No 0427", 0.24, 0.06, P.c || "#f2c14e", "#7a2a1a", 0.39, 0.12, 0.008, O());
} else if (k === "map") {
  const g = K.group(0, 0.5, 0, O({ rx: -0.12 }));
  K.box(1.2, 0.85, 0.01, P.c || "#e6d3a3", 0, 0, 0, { parent: g, tex: "paint" });
  for (const [x, y, r, c] of [[-0.3, 0.12, 0.2, "#7fae6a"], [0.25, -0.1, 0.26, "#6f9e5e"], [0.35, 0.22, 0.1, "#5a8fc0"]]) K.cyl(r, r, 0.004, c, x, y, 0.007, { parent: g, rx: Math.PI / 2, seg: 9 });
  K.tube([[-0.5, -0.3, 0.012], [-0.2, -0.1, 0.012], [0.05, -0.22, 0.012], [0.3, 0.05, 0.012]], 0.008, "#b23a2a", { parent: g });
  K.box(0.09, 0.016, 0.006, "#c62828", 0.3, 0.05, 0.016, { parent: g, rz: 0.78 }); K.box(0.09, 0.016, 0.006, "#c62828", 0.3, 0.05, 0.016, { parent: g, rz: -0.78 });
  if (P.text) K.label(P.text, 0.5, 0.1, "#e6d3a3", "#3a2414", 0, 0.33, 0.008, { parent: g });
} else if (k === "poster") {
  K.box(0.8, 1.1, 0.012, P.c || "#f3efe6", 0, 0.55, 0, O());
  K.box(0.66, 0.55, 0.006, P.c2 || "#c62828", 0, 0.66, 0.008, O());
  K.label(P.text || "WANTED", 0.7, 0.16, P.c || "#f3efe6", "#2a1a10", 0, 0.24, 0.008, O());
} else {
  // newspaper, letter, note, page: a sheet slightly curled back, printed lines
  const news = k === "newspaper", w = news ? 0.75 : 0.62, h = news ? 1.0 : 0.85;
  const g = K.group(0, h / 2, 0, O({ rx: -0.1 }));
  K.box(w, h, 0.008, P.c || (news ? "#eeeae0" : "#fbf8f0"), 0, 0, 0, { parent: g });
  if (news) {
    K.label(P.text || "DAILY NEWS", w * 0.9, 0.12, "#eeeae0", "#1d1d22", 0, h * 0.4, 0.006, { parent: g });
    K.box(w * 0.9, 0.012, 0.003, "#1d1d22", 0, h * 0.32, 0.006, { parent: g });
    K.box(w * 0.42, 0.28, 0.003, "#8e9096", -w * 0.22, h * 0.12, 0.006, { parent: g });   // the photo
    for (let i = 0; i < 9; i++) K.box(w * 0.4, 0.014, 0.003, "#5a5a62", w * 0.23, h * 0.24 - i * 0.045, 0.006, { parent: g });
    for (let i = 0; i < 6; i++) K.box(w * 0.88, 0.014, 0.003, "#5a5a62", 0, -h * 0.1 - i * 0.05, 0.006, { parent: g });
  } else {
    if (P.text) K.label(P.text, w * 0.8, 0.09, "#fbf8f0", "#1d2a5c", 0, h * 0.38, 0.005, { parent: g });
    for (let i = 0; i < 10; i++) K.box(w * (i === 9 ? 0.4 : 0.78), 0.01, 0.003, "#3a4a8c", i === 9 ? w * 0.18 : 0, h * 0.25 - i * 0.065, 0.005, { parent: g });
  }
}
