/* The What If cast as flat cut-out drawings (same build as the WhatIf prototype's character.js: warm ink outline,
   one base and one shadow tone per part, every limb a separate part turning at its joint).
   person(look, pose) -> SVG, feet at (0,0), y up is negative, about 700 units tall.
   look: skin, hair, hairStyle (short|cap|bun|messy|bald), shirt, jacket, pants, shoes, body (1 = normal, 1.25 = big),
         zombie (green skin, torn clothes, milky eyes), glasses, beanie
   pose: armL/armR/foreL/foreR/legL/legR/head (degrees), face (neutral|happy|scared|shock|smug|angry|sad|talk|zombie|sleepy),
         mouth (talk), blink, hold (an SVG string drawn in the right hand) */
"use strict";
const INK = "#1b1013";
let _uid = 0;
const uid = (p) => `${p}${++_uid}`;
function part(d, fill, shadowD, shadowFill, w = 5, extra = "") {
  const id = uid("k");
  let s = `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" fill="${fill}"/>`;
  if (shadowD) s += `<path d="${shadowD}" fill="${shadowFill}" clip-path="url(#${id})"/>`;
  s += extra.replace(/CLIP/g, `url(#${id})`);
  return s + `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
}
const line = (d, w = 3, c = INK) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const joint = (x, y, deg, inner) => `<g transform="rotate(${deg} ${x} ${y})">${inner}</g>`;
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16); let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = (c) => Math.round(k < 0 ? c * (1 + k) : c + (255 - c) * k);
  return "#" + [f(r), f(g), f(b)].map((c) => c.toString(16).padStart(2, "0")).join("");
}

const LOOKS = {
  you: { skin: "#f0bf98", hair: "#3a2418", hairStyle: "short", shirt: "#2f6fb0", jacket: null, pants: "#2d3340", shoes: "#e9e4da" },
  jake: { skin: "#e8b48c", hair: "#c06a2a", hairStyle: "cap", cap: "#d8432f", shirt: "#3fa34d", pants: "#4b4a52", shoes: "#2a2a30", body: 1.22 },
  mia: { skin: "#c98d66", hair: "#1d1210", hairStyle: "bun", shirt: "#7d4fb0", jacket: "#2b2f45", pants: "#232634", shoes: "#c94f4f", glasses: true },
  z1: { skin: "#9fb58e", hair: "#2b2b2b", hairStyle: "messy", shirt: "#5d6b4a", pants: "#3b3530", shoes: "#2a2420", zombie: true },
  z2: { skin: "#a7b897", hair: "#5a3a22", hairStyle: "bald", shirt: "#7a4a4a", pants: "#2e2a2a", shoes: "#2a2420", zombie: true, body: 1.18 },
  z3: { skin: "#93ab88", hair: "#7a5a3a", hairStyle: "bun", shirt: "#55606e", pants: "#2a2e36", shoes: "#2a2420", zombie: true },
};

function face(L, pose) {
  const f = pose.face || "neutral", z = L.zombie || f === "zombie";
  let s = "";
  const eye = (x, sd) => {
    if (z) return `<circle cx="${x}" cy="-648" r="${sd > 0 ? 12 : 10}" fill="#eef0d6" stroke="${INK}" stroke-width="3"/><circle cx="${x + 2}" cy="${sd > 0 ? -646 : -651}" r="2.5" fill="#8a8a70"/>`;
    if (pose.blink || f === "sleepy") return line(`M${x - 10},-648 Q${x},-644 ${x + 10},-648`, 4);
    if (f === "happy") return line(`M${x - 11},-646 Q${x},-658 ${x + 11},-646`, 5);
    const big = f === "shock" || f === "scared";
    const r = big ? 11 : 8.5, py = f === "sad" ? -645 : -649;
    return `<ellipse cx="${x}" cy="${py}" rx="${r}" ry="${r * 1.15}" fill="#fbf6ec" stroke="${INK}" stroke-width="3"/><circle cx="${x + (f === "smug" ? 3 : 0)}" cy="${py + 1}" r="${big ? 4 : 4.6}" fill="${INK}"/>`;
  };
  s += eye(-21, -1) + eye(21, 1);
  const brow = { angry: [[-34, -672, -10, -662], [10, -662, 34, -672]], sad: [[-34, -664, -10, -672], [10, -672, 34, -664]],
    scared: [[-34, -668, -10, -676], [10, -676, 34, -668]], shock: [[-34, -680, -10, -684], [10, -684, 34, -680]],
    smug: [[-34, -668, -10, -668], [10, -674, 34, -670]] }[f] || [[-34, -670, -10, -668], [10, -668, 34, -670]];
  if (!z) for (const [a, b, c, d] of brow) s += line(`M${a},${b} L${c},${d}`, 5.5);
  if (L.glasses && !z) s += `<g fill="none" stroke="${INK}" stroke-width="3.5"><circle cx="-21" cy="-649" r="15"/><circle cx="21" cy="-649" r="15"/><path d="M-6,-650 L6,-650"/></g>`;
  s += line("M1,-640 L-4,-626 L5,-624", 3);
  const talk = pose.mouth === "talk";
  if (z) s += `<path d="M-18,-612 L16,-616 L14,${-602 + (talk ? 8 : 0)} L-16,${-600 + (talk ? 8 : 0)} Z" fill="#3d1418" stroke="${INK}" stroke-width="3"/>` +
    `<path d="M-14,-612 L-10,-606 L-6,-613 L-2,-606 L2,-614 L6,-607 L10,-615" fill="none" stroke="#efe8c8" stroke-width="3"/>`;
  else if (f === "shock" || f === "scared") s += `<ellipse cx="0" cy="-606" rx="${f === "shock" ? 11 : 9}" ry="${f === "shock" ? 14 : 8}" fill="#5a2622" stroke="${INK}" stroke-width="3"/>`;
  else if (talk) s += `<path d="M-13,-610 Q0,-596 13,-610 Q0,-604 -13,-610 Z" fill="#5a2622" stroke="${INK}" stroke-width="3"/>`;
  else if (f === "happy") s += `<path d="M-16,-612 Q0,-594 16,-612 Z" fill="#5a2622" stroke="${INK}" stroke-width="3"/>`;
  else if (f === "smug") s += line("M-12,-608 Q4,-604 16,-614", 4);
  else if (f === "sad" || f === "angry") s += line("M-13,-604 Q0,-612 13,-604", 4);
  else s += line("M-11,-608 L11,-609", 4);
  if (f === "scared" && !z) s += `<path d="M44,-676 Q50,-664 44,-658 Q38,-664 44,-676 Z" fill="#8fd0ff" stroke="${INK}" stroke-width="2.5"/>`;
  return s;
}

function hairTop(L) {
  const H = L.hair, Hs = shade(H, -0.3);
  switch (L.hairStyle) {
    case "cap": return part("M-52,-680 Q-54,-736 0,-742 Q54,-736 52,-680 Q0,-694 -52,-680 Z", L.cap, "M10,-744 L60,-744 L60,-676 L14,-680 Z", shade(L.cap, -0.25), 5)
      + part("M-52,-684 Q-10,-694 10,-690 L86,-678 Q90,-668 78,-668 L-4,-674 Q-30,-674 -52,-676 Z", shade(L.cap, -0.12), null, null, 4.5)
      + part("M-54,-680 Q-58,-660 -52,-640 L-46,-644 Q-50,-664 -46,-680 Z", H, null, null, 3.5);
    case "bun": return part("M-52,-656 Q-60,-716 0,-722 Q60,-716 52,-656 Q40,-690 0,-692 Q-40,-690 -52,-656 Z", H, "M14,-724 L64,-724 L64,-650 L20,-660 Z", Hs, 5)
      + part("M-26,-726 Q-28,-760 0,-762 Q28,-760 26,-726 Q0,-716 -26,-726 Z", H, "M6,-764 L32,-764 L32,-720 L8,-720 Z", Hs, 4.5);
    case "messy": return part("M-54,-654 L-60,-690 L-44,-688 L-46,-716 L-22,-704 L-12,-730 L4,-708 L22,-728 L28,-702 L50,-712 L46,-686 L60,-684 L52,-654 Q40,-682 0,-688 Q-40,-682 -54,-654 Z", H, null, null, 4.5);
    case "bald": return line("M-30,-700 Q0,-712 30,-700", 2.5, shade(L.skin, -0.25));
    case "long": return part("M-56,-560 Q-70,-640 -58,-690 Q-30,-730 0,-728 Q30,-730 58,-690 Q70,-640 56,-560 Q40,-600 44,-660 Q20,-690 0,-692 Q-30,-686 -44,-660 Q-40,-600 -56,-560 Z", H, "M20,-734 L76,-734 L76,-556 L40,-556 Z", Hs, 5);
    default: return part("M-54,-652 Q-60,-716 0,-724 Q60,-716 54,-652 Q44,-682 12,-688 Q20,-700 6,-704 Q-20,-688 -54,-652 Z", H, "M12,-726 L64,-726 L64,-650 L22,-680 Z", Hs, 5);
  }
}

/* hats drawn over the hair: cowboy | tricorn | bandana | flatcap | fedora | beret | tophat | helmet | captain | chef | crown */
function hat(L) {
  const c = L.hatColor || { cowboy: "#7a5a3a", tricorn: "#2a2226", bandana: "#c62828", flatcap: "#5a5048", fedora: "#3a3440", beret: "#2a2a36",
    tophat: "#1d1a20", helmet: "#d8d4c8", captain: "#1f2a44", chef: "#f4f2ea", crown: "#f2c14e" }[L.hat] || "#5a4a3a";
  const sh = shade(c, -0.3), b = L.hatBand || shade(c, -0.45);
  switch (L.hat) {
    case "cowboy": return part("M-112,-690 Q-60,-708 0,-706 Q60,-708 112,-690 Q118,-676 100,-678 Q0,-696 -100,-678 Q-118,-676 -112,-690 Z", c, "M20,-712 L124,-712 L124,-670 L20,-670 Z", sh, 5)
      + part("M-56,-700 Q-60,-752 -42,-778 Q-18,-764 0,-768 Q18,-764 42,-778 Q60,-752 56,-700 Q0,-712 -56,-700 Z", c, "M14,-786 L72,-786 L72,-698 L18,-698 Z", sh, 5)
      + part("M-57,-716 Q0,-728 57,-716 L56,-700 Q0,-712 -56,-700 Z", b, null, null, 3.5);
    case "tricorn": return part("M-120,-684 Q-80,-760 0,-772 Q80,-760 120,-684 Q60,-712 0,-704 Q-60,-712 -120,-684 Z", c, "M10,-780 L130,-780 L130,-680 L10,-690 Z", sh, 5)
      + line("M-110,-690 Q0,-716 110,-690", 4, "#c9a24a") + `<circle cx="0" cy="-736" r="10" fill="#f4efe2" stroke="${INK}" stroke-width="3"/>`;
    case "bandana": return part("M-54,-664 Q-58,-724 0,-728 Q58,-724 54,-664 Q0,-690 -54,-664 Z", c, "M14,-732 L64,-732 L64,-660 L20,-670 Z", sh, 5)
      + part("M48,-676 L86,-660 L74,-640 L52,-660 Z", c, null, null, 4) + `<circle cx="-20" cy="-700" r="5" fill="#fff"/><circle cx="14" cy="-708" r="5" fill="#fff"/>`;
    case "flatcap": return part("M-56,-676 Q-58,-722 0,-728 Q58,-722 58,-680 Q70,-676 92,-668 Q70,-660 50,-664 Q0,-690 -56,-676 Z", c, "M14,-732 L96,-732 L96,-660 L20,-670 Z", sh, 5);
    case "fedora": return part("M-100,-688 Q0,-708 100,-688 Q104,-678 90,-678 Q0,-692 -90,-678 Q-104,-678 -100,-688 Z", c, null, null, 5)
      + part("M-54,-698 Q-56,-748 -30,-760 Q0,-746 30,-760 Q56,-748 54,-698 Q0,-708 -54,-698 Z", c, "M14,-766 L64,-766 L64,-696 L18,-696 Z", sh, 5)
      + part("M-55,-714 Q0,-724 55,-714 L54,-698 Q0,-708 -54,-698 Z", b, null, null, 3.5);
    case "beret": return part("M-62,-690 Q-70,-734 0,-740 Q70,-734 64,-694 Q0,-712 -62,-690 Z", c, "M14,-744 L76,-744 L76,-690 L20,-698 Z", sh, 5) + line("M0,-740 L4,-756", 5);
    case "tophat": return part("M-90,-698 Q0,-714 90,-698 Q94,-686 80,-688 Q0,-700 -80,-688 Q-94,-686 -90,-698 Z", c, null, null, 5)
      + part("M-48,-704 L-44,-812 Q0,-820 44,-812 L48,-704 Q0,-714 -48,-704 Z", c, "M14,-820 L60,-820 L60,-700 L18,-700 Z", sh, 5)
      + part("M-47,-728 Q0,-736 47,-728 L48,-712 Q0,-720 -48,-712 Z", L.hatBand || "#8a1c1c", null, null, 3.5);
    case "helmet": return part("M-60,-660 Q-66,-740 0,-746 Q66,-740 60,-660 Q0,-676 -60,-660 Z", c, "M14,-750 L72,-750 L72,-656 L20,-664 Z", sh, 5)
      + part("M-62,-664 Q0,-682 62,-664 L66,-650 Q0,-668 -66,-650 Z", shade(c, -0.15), null, null, 4) + line("M0,-744 L0,-676", 5, sh);
    case "captain": return part("M-60,-688 Q-64,-730 0,-736 Q64,-730 60,-688 Q0,-702 -60,-688 Z", c, "M14,-740 L72,-740 L72,-684 L20,-690 Z", sh, 5)
      + part("M-58,-690 Q0,-700 58,-690 L82,-676 Q0,-688 -50,-678 Z", "#161616", null, null, 4) + `<circle cx="0" cy="-712" r="9" fill="#f2c14e" stroke="${INK}" stroke-width="3"/>`;
    case "chef": return part("M-48,-690 L-48,-720 Q-80,-740 -60,-776 Q-40,-800 -10,-786 Q10,-812 40,-792 Q76,-786 64,-744 Q60,-728 48,-720 L48,-690 Z", c, null, null, 5);
    case "crown": return part("M-50,-700 L-56,-760 L-28,-730 L0,-772 L28,-730 L56,-760 L50,-700 Q0,-712 -50,-700 Z", c, "M14,-776 L64,-776 L64,-696 L20,-700 Z", sh, 5)
      + `<circle cx="0" cy="-724" r="8" fill="#c62828" stroke="${INK}" stroke-width="3"/>`;
    default: return "";
  }
}
function beard(L) {
  const H = L.beardColor || L.hair, f = L.beard;
  if (f === "full") return part("M-52,-640 Q-54,-596 -30,-570 Q0,-548 30,-570 Q54,-596 52,-640 Q40,-610 24,-600 Q0,-592 -24,-600 Q-40,-610 -52,-640 Z", H, null, null, 4.5)
    + part("M-26,-612 Q-14,-622 0,-616 Q14,-622 26,-612 L30,-600 Q0,-606 -30,-600 Z", H, null, null, 3);
  if (f === "stubble") { let s = ""; for (let i = 0; i < 60; i++) { const a = (i * 137.5) % 360 * Math.PI / 180, r = 16 + (i * 7.3) % 26, x = Math.cos(a) * r * 1.2, y = -604 + Math.sin(a) * r * .5; if (y > -628 && Math.abs(x) < 40) s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.5" fill="${H}" opacity=".75"/>`; } return s; }
  if (f === "mustache") return part("M-30,-612 Q-14,-626 0,-618 Q14,-626 30,-612 L34,-598 Q16,-608 0,-606 Q-16,-608 -34,-598 Z", H, null, null, 3);
  if (f === "goatee") return part("M-12,-598 L12,-598 L4,-570 L-4,-570 Z", H, null, null, 3);
  return "";
}

function person(look, pose = {}) {
  const L = Object.assign({ skin: "#e8b48c", hair: "#2a1c17", hairStyle: "short", shirt: "#7d93ad", jacket: null, pants: "#3a3d48", shoes: "#2a2a30", body: 1 }, typeof look === "string" ? LOOKS[look] : look);
  const P = Object.assign({ armR: 7, foreR: 4, armL: 7, foreL: 4, legR: 0, legL: 0, head: 0, lean: 0 }, pose);
  const z = L.zombie, skinSh = shade(L.skin, -0.22), shirtSh = shade(L.shirt, -0.25), pantsSh = shade(L.pants, -0.3), bw = L.body;
  const tear = (cx, cy) => z ? `<g clip-path="CLIP"><path d="M${cx - 26},${cy} L${cx - 16},${cy - 6} L${cx - 8},${cy + 2} L${cx + 2},${cy - 7} L${cx + 12},${cy + 1} L${cx + 24},${cy - 5} L${cx + 20},${cy + 9} L${cx + 8},${cy + 13} L${cx - 4},${cy + 8} L${cx - 16},${cy + 14} Z" fill="${skinSh}" stroke="${INK}" stroke-width="2.5"/></g>` : "";
  const dirt = z ? `<g clip-path="CLIP" opacity=".35"><circle cx="-40" cy="-430" r="26" fill="#3a2a20"/><circle cx="44" cy="-500" r="20" fill="#3a2a20"/></g>` : "";
  const leg = (sd) => {
    const x = sd * 34 * bw;
    const thigh = `M${x - 36},-350 L${x + 36},-350 L${x + 30},-190 L${x - 30},-190 Z`, shin = `M${x - 30},-200 L${x + 30},-200 L${x + 28},-46 L${x - 28},-46 Z`;
    const shoe = `M${x - 30},-52 L${x + 30},-52 L${x + 32},-20 Q${x + sd * 62},-18 ${x + sd * 64},0 L${x - sd * 30},0 Q${x - 32},-24 ${x - 30},-52 Z`;
    const shS = `M${x + 6},-360 L${x + 50},-360 L${x + 50},-40 L${x + 8},-40 Z`;
    return part(shin, L.pants, sd > 0 ? shS : null, pantsSh, 5, tear(x, -120)) + part(shoe, L.shoes, `M${x - 40},-14 L${x + 70},-14 L${x + 70},0 L${x - 40},0 Z`, shade(L.shoes, -0.3))
      + part(thigh, L.pants, sd > 0 ? shS : null, pantsSh);
  };
  const legs = joint(-34 * bw, -330, P.legL, leg(-1)) + joint(34 * bw, -330, -P.legR, leg(1));
  const tw = 92 * bw;
  const torsoD = `M${-tw},-560 Q${-tw - 6},-470 ${-tw + 16},-352 L${tw - 16},-352 Q${tw + 6},-470 ${tw},-560 Q0,-590 ${-tw},-560 Z`;
  let torso = part(torsoD, L.shirt, `M14,-590 L${tw + 10},-590 L${tw + 10},-340 L30,-340 Q44,-470 14,-590 Z`, shirtSh, 5.5, dirt + tear(-30, -470) + tear(40, -400));
  if (L.jacket) for (const sd of [-1, 1]) torso += part(`M${sd * 16},-576 L${sd * tw},-558 Q${sd * (tw + 6)},-470 ${sd * (tw - 16)},-352 L${sd * 26},-352 Z`, L.jacket, sd > 0 ? `M${sd * 16},-590 L${sd * (tw + 10)},-590 L${sd * (tw + 10)},-340 L${sd * 40},-340 Z` : null, shade(L.jacket, -0.3), 5);
  if (L.dress) torso += part(`M${-tw + 10},-372 L${tw - 10},-372 L${tw + 40},-120 Q0,-100 ${-tw - 40},-120 Z`, L.dress, `M20,-380 L${tw + 50},-380 L${tw + 50},-100 L40,-100 Z`, shade(L.dress, -0.25), 5.5);
  else if (L.coatLong) for (const sd of [-1, 1]) torso += part(`M${sd * 20},-560 L${sd * tw},-556 L${sd * (tw + 22)},-170 L${sd * 34},-170 Z`, L.coatLong, null, null, 5);
  else torso += part(`M${-tw + 14},-366 L${tw - 14},-366 L${tw - 14},-342 L${-tw + 14},-342 Z`, shade(L.pants, -0.45), null, null, 4);
  const neck = part("M-20,-602 L20,-602 L22,-560 L-22,-560 Z", L.skin, "M4,-602 L30,-602 L30,-556 L6,-556 Z", skinSh, 4);
  // head
  const headD = "M-50,-668 Q-54,-628 -40,-606 Q-22,-584 0,-582 Q22,-584 40,-606 Q54,-628 50,-668 Q48,-712 0,-714 Q-48,-712 -50,-668 Z";
  let head = part("M-56,-650 Q-68,-642 -60,-626 Q-54,-620 -48,-628 Z", L.skin, null, null, 3.5) + part("M56,-650 Q68,-642 60,-626 Q54,-620 48,-628 Z", skinSh, null, null, 3.5);
  head += part(headD, L.skin, "M14,-716 L72,-716 L72,-580 L6,-580 Q34,-600 40,-640 Q42,-690 14,-716 Z", skinSh, 5.5,
    z ? `<g clip-path="CLIP"><path d="M-44,-690 L-6,-668" stroke="${INK}" stroke-width="3"/>${[0, 1, 2, 3].map((i) => `<path d="M${-40 + i * 10},-692 L${-34 + i * 10},-${670 - i * 2}" stroke="${INK}" stroke-width="2.5"/>`).join("")}<circle cx="30" cy="-610" r="9" fill="${shade(L.skin, -0.4)}" opacity=".6"/></g>` : "");
  head += face(L, P) + beard(L) + (L.hat && L.hairStyle !== "long" ? (L.hairStyle === "bald" ? "" : part("M-54,-650 Q-58,-690 -44,-700 L44,-700 Q58,-690 54,-650 Q40,-672 0,-676 Q-40,-672 -54,-650 Z", L.hair, null, null, 4)) : hairTop(L)) + (L.hat ? hat(L) : "");
  if (L.hat && L.hairStyle === "long") head = hairTop(L) + head;
  const hs = L.headScale || 1;
  const heads = joint(0, -590, P.head, hs === 1 ? head : `<g transform="translate(0 -590) scale(${hs}) translate(0 590)">${head}</g>`);
  const arm = (sd, a, f, hold) => {
    const x = sd * (tw - 6);
    const upper = `M${x - 28},-534 Q${x - 28},-572 ${x},-574 Q${x + 28},-572 ${x + 28},-534 L${x + 22},-414 L${x - 22},-414 Z`;
    const fore = `M${x - 22},-432 L${x + 22},-432 L${x + 18},-312 L${x - 18},-312 Z`;
    const hand = `M${x - 19},-318 L${x + 19},-318 Q${x + 24},-276 ${x + 3},-262 Q${x - 22},-268 ${x - 19},-318 Z`;
    const sleeve = L.jacket || L.shirt, slSh = shade(sleeve, -0.28);
    const shU = sd > 0 ? `M${x + 6},-580 L${x + 36},-580 L${x + 36},-410 L${x + 6},-410 Z` : null;
    let g = (hold || "") + part(hand, L.skin, sd > 0 ? `M${x + 2},-322 L${x + 30},-322 L${x + 30},-256 L${x + 2},-256 Z` : null, skinSh, 4.5);
    const foreArm = L.jacket ? part(fore, L.jacket, sd > 0 ? `M${x + 4},-436 L${x + 30},-436 L${x + 30},-300 L${x + 4},-300 Z` : null, slSh, 5) : part(fore, L.skin, sd > 0 ? `M${x + 4},-436 L${x + 30},-436 L${x + 30},-300 L${x + 4},-300 Z` : null, skinSh, 5, tear(x, -380));
    const foreG = joint(x, -424, -sd * f, foreArm + g);
    return joint(x, -548, -sd * a, foreG + part(upper, sleeve, shU, slSh, 5));
  };
  const armL = arm(-1, P.armL, P.foreL, P.holdL), armR = arm(1, P.armR, P.foreR, P.hold);
  const out = `<g transform="rotate(${P.lean} 0 -300)">${legs}${torso}${armL}${neck}${heads}${armR}</g>`;
  return L.kid ? `<g transform="scale(.62)">${out}</g>` : out;
}

/* ready-made poses */
const POSE = {          // arm angles: + swings the arm out from the body (and up); legs: + spreads the leg
  stand: {}, talk: { mouth: "talk", armR: 28, foreR: 50 },
  point: { armR: 95, foreR: 0 }, pointUp: { armR: 160, foreR: 8, head: -6 },
  shrug: { armL: 45, foreL: 85, armR: 45, foreR: 85, head: 6 },
  scared: { armL: 30, foreL: -165, armR: 30, foreR: -165, face: "scared", legL: 6, legR: 6 },
  cheer: { armL: 150, foreL: 15, armR: 150, foreR: 15, face: "happy" },
  wave: { armR: 140, foreR: 25, face: "happy" },
  shamble: { armL: -80, foreL: -6, armR: 85, foreR: 6, head: 10, lean: 6, face: "zombie" },
  hold: { armR: 20, foreR: -105 }, holdBoth: { armR: 20, foreR: -100, armL: 20, foreL: -100 },
  push: { armL: -70, foreL: -15, armR: 75, foreR: 10, lean: 10 },
  run: { armL: 40, foreL: -70, armR: -35, foreR: 80, legL: 26, legR: -20, lean: 10 },
  crouch: { armL: 15, foreL: -90, armR: 15, foreR: -90, legL: 18, legR: 18 },
  paint: { armR: 40, foreR: 45, armL: 20, foreL: -40, lean: 6, head: 12, legL: 14, legR: 14 },
  noseHold: { armR: 15, foreR: -160, face: "sad" },
  aim: { armR: 92, foreR: 0, armL: 40, foreL: -60, face: "angry", lean: -3 },
  handsUp: { armL: 150, foreL: 30, armR: 150, foreR: 30, face: "scared" },
  think: { armR: 20, foreR: -150, head: 8, face: "smug" },
  sit: { legL: 75, legR: 75, armL: 10, foreL: -40, armR: 10, foreR: -40 },
  fall: { armL: 120, foreL: 40, armR: 110, foreR: -30, legL: 30, legR: 40, lean: 35, face: "shock" },
  sneak: { armL: 35, foreL: -110, armR: 30, foreR: -100, legL: 16, legR: 16, lean: 14, face: "smug" },
};
/* a kid: give the look {kid: true, headScale: 1.45} (a short body, a big head) */
if (typeof module !== "undefined") module.exports = { person, LOOKS, POSE, part, line, shade, INK };
