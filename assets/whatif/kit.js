/* The WhatIf drawing kit: what every story's scenes use. Loaded after cast.js, before the story's own scenes.
   A story fills S.<scene> = (lt, t) => "<svg markup>" (lt: seconds into the shot, t: seconds into the video).
   Coordinates: a 1080 x 1920 frame; the bottom fifth is kept for the captions. */
"use strict";
const W = 1080, H = 1920;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (k) => (k = clamp(k, 0, 1), k * k * (3 - 2 * k));
const easeOut = (k) => 1 - Math.pow(1 - clamp(k, 0, 1), 3);
const back = (k) => { k = clamp(k, 0, 1); const c = 1.9; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
const FONT = "Segoe UI Black, Arial Black, sans-serif", FONTB = "Segoe UI Semibold, Segoe UI, Arial, sans-serif";
const rng = (seed) => { let r = seed; return () => (r = (r * 16807) % 2147483647) / 2147483647; };
const pushIn = (lt, cx, cy, k = 0.03, s0 = 1, drift = null) => {
  const s = s0 * Math.exp(k * lt), d = drift === null ? (SHOT_I % 2 ? 1 : -1) * 14 : drift;   // px per second, sideways
  return `translate(${(d * lt).toFixed(1)} 0) translate(${cx} ${cy}) scale(${s}) translate(${-cx} ${-cy})`; };
const pop = (lt, t0, inner, cx, cy, dur = .2) => lt < t0 ? "" : `<g transform="translate(${cx} ${cy}) scale(${back((lt - t0) / dur)}) translate(${-cx} ${-cy})">${inner}</g>`;
const blink = (lt, ts) => ts.some((b) => lt >= b && lt < b + .1);
const talking = (lt, a = 0, b = 99) => lt >= a && lt < b && Math.floor(lt * 7.5) % 2 === 0;
const shake = (lt, a, b, amp = 10) => lt > a && lt < b ? `translate(${(Math.sin(lt * 97) * amp).toFixed(1)} ${(Math.cos(lt * 83) * amp * .6).toFixed(1)})` : "";
/* P(who, pose, x, y, scale, extra, flip): a person, alive. extra may hold:
   act:  [[t, "pose" | {...}], ...]  poses over the shot (seconds into the shot); limbs move smoothly between them
   move: [[t, dx, dy], ...]          walk/run along a path (px from x, y); legs and arms swing while moving
   talk: true                        the mouth moves on the narration's words (or talk: [from, to] seconds)
   still: true                       no idle motion (props, photos, posters) */
const NUM = ["armL", "armR", "foreL", "foreR", "legL", "legR", "head", "lean"];
const hashStr = (v) => { let h = 7; for (const c of String(typeof v === "string" ? v : JSON.stringify(v))) h = (h * 31 + c.charCodeAt(0)) % 9973; return h; };
function poseAt(pose, extra, lt) {
  const base = Object.assign({}, POSE[pose] || {}, extra);
  const keys = (extra.act || []).map(([t, p]) => [t, Object.assign({}, POSE.stand, typeof p === "string" ? POSE[p] || {} : p)]);
  if (!keys.length) return base;
  let a = keys[0], b = keys[0];
  for (const k of keys) { if (k[0] <= lt) a = k; if (k[0] >= lt) { b = k; break; } b = k; }
  const span = Math.min(.35, Math.max(b[0] - a[0], .001)), u = b === a ? 1 : ease((lt - (b[0] - span)) / span);
  const out = Object.assign({}, base, u < .5 ? a[1] : b[1]);
  for (const f of NUM) { const va = a[1][f] !== undefined ? a[1][f] : base[f] || 0, vb = b[1][f] !== undefined ? b[1][f] : base[f] || 0; out[f] = va + (vb - va) * u; }
  return out;
}
function pathAt(move, lt) {
  if (!move || !move.length) return [0, 0, 0];
  let a = move[0], b = move[move.length - 1];
  for (let i = 0; i + 1 < move.length; i++) if (lt >= move[i][0] && lt <= move[i + 1][0]) { a = move[i]; b = move[i + 1]; break; }
  if (lt <= move[0][0]) return [move[0][1], move[0][2], 0];
  if (lt >= b[0] && b === move[move.length - 1]) return [b[1], b[2], 0];
  const u = clamp((lt - a[0]) / Math.max(b[0] - a[0], .001), 0, 1), e = ease(u);
  const sp = Math.hypot(b[1] - a[1], b[2] - a[2]) / Math.max(b[0] - a[0], .001);
  return [a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e, u > 0 && u < 1 ? sp : 0];
}
function speaking(t) { return WORDS.some((w) => t >= w[0] && t < w[1]) && Math.floor(t * 9) % 2 === 0; }
const P = (who, pose, x, y, s = 1, extra = {}, flip = false) => {
  const lt = SHOT_LT, t = NOW_T, seed = hashStr(who) + Math.round(x) * 7, ph = seed % 100 / 16;
  const p = poseAt(pose, extra, lt);
  const [dx, dy, speed] = pathAt(extra.move, lt);
  let breath = 1, sway = 0, bob = 0;
  if (!extra.still) {
    breath = 1 + .011 * Math.sin(t * 2.3 + ph);
    sway = .9 * Math.sin(t * 1.1 + ph);
    p.head = (p.head || 0) + 2.2 * Math.sin(t * 1.6 + ph * 1.7);
    p.armL = (p.armL || 0) + 2.5 * Math.sin(t * 1.9 + ph); p.armR = (p.armR || 0) + 2.5 * Math.sin(t * 1.7 + ph + 1);
    if (p.blink === undefined) p.blink = ((t * .31 + ph * .13) % 1) < .045;
  }
  if (speed > 5) {                         // walking or running: swing the legs and arms, bob the body
    const run = speed > 420, f = (run ? 11 : 7.5), w = Math.sin(t * f);
    p.legL = (p.legL || 0) + (run ? 30 : 20) * w; p.legR = (p.legR || 0) - (run ? 30 : 20) * w;
    p.armL = (p.armL || 0) - (run ? 30 : 16) * w; p.armR = (p.armR || 0) + (run ? 30 : 16) * w;
    p.lean = (p.lean || 0) + (run ? 10 : 3) * (Math.sign((extra.move[extra.move.length - 1][1] - extra.move[0][1]) || 1));
    bob = -Math.abs(Math.sin(t * f)) * (run ? 18 : 9);
  }
  if (extra.talk && (extra.talk === true ? speaking(t) : t >= extra.talk[0] + EDL_START && t < extra.talk[1] + EDL_START && Math.floor(t * 9) % 2 === 0)) p.mouth = "talk";
  return `<g transform="translate(${(x + dx).toFixed(1)} ${(y + dy + bob).toFixed(1)}) rotate(${sway.toFixed(2)}) scale(${flip ? -s : s} ${(s * breath).toFixed(4)})">${person(who, p)}</g>`;
};

const DEFS = `<defs>
 <radialGradient id="vig" cx="540" cy="900" r="1150" gradientUnits="userSpaceOnUse"><stop offset=".5" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#05030a" stop-opacity=".8"/></radialGradient>
 <linearGradient id="night" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070a1c"/><stop offset=".6" stop-color="#16193a"/><stop offset="1" stop-color="#2c2140"/></linearGradient>
 <linearGradient id="floorG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b9b6ad"/><stop offset="1" stop-color="#8d8a82"/></linearGradient>
 <radialGradient id="red" cx="540" cy="160" r="1300" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ff2a1a" stop-opacity=".55"/><stop offset=".6" stop-color="#7a0a08" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
 <radialGradient id="beam" cx="0" cy="0" r="1"><stop offset="0" stop-color="#fff8d8" stop-opacity=".85"/><stop offset="1" stop-color="#fff8d8" stop-opacity="0"/></radialGradient>
 <linearGradient id="cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffbe0" stop-opacity=".75"/><stop offset="1" stop-color="#fffbe0" stop-opacity="0"/></linearGradient>
 <radialGradient id="hole"><stop offset="0" stop-color="#000"/><stop offset=".45" stop-color="#000"/><stop offset="1" stop-color="#fff"/></radialGradient>
 <filter id="soft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="14"/></filter>
 <filter id="softer" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="34"/></filter>
 <filter id="sepia"><feColorMatrix type="matrix" values=".39 .77 .19 0 0  .35 .69 .17 0 0  .27 .53 .13 0 0  0 0 0 1 0"/></filter><filter id="blur4"><feGaussianBlur stdDeviation="4"/></filter><filter id="blur12"><feGaussianBlur stdDeviation="12"/></filter>
</defs>`;
const vig = (o = 1) => `<rect width="${W}" height="${H}" fill="url(#vig)" opacity="${o}"/>`;
const dark = (o) => `<rect width="${W}" height="${H}" fill="#04060f" opacity="${o}"/>`;

/* captions: a few words at a time, low in the frame (the bottom fifth stays clear) */
function caption(t) {
  const c = CAPS.find((x) => t >= x[0] - .05 && t < x[1]);
  if (!c) return "";
  const words = c[2].split(" "), lines = [""];
  if (LANG === "ja") { for (const ch of c[2]) { const l = lines[lines.length - 1]; if (l.length >= 12 && !"、。！？!?」』）…".includes(ch)) lines.push(ch); else lines[lines.length - 1] = l + ch; } }
  else for (const w of words) { if ((lines[lines.length - 1] + " " + w).trim().length > 20) lines.push(w); else lines[lines.length - 1] = (lines[lines.length - 1] + " " + w).trim(); }
  const k = back((t - c[0]) / .12), y0 = 1430 - (lines.length - 1) * 70;
  return `<g transform="translate(540 1430) scale(${(.85 + .15 * k).toFixed(3)}) translate(-540 -1430)">` + lines.map((l, i) => `<text x="540" y="${y0 + i * 70}" text-anchor="middle" font-family="${FONT}" font-size="62" fill="#fff" stroke="#120a0c" stroke-width="14" paint-order="stroke">${l.replace(/&/g, "&amp;")}</text>`).join("") + "</g>";
}
function tag(x, y, text, rot = -3) {
  const w = [...String(text)].reduce((n, ch) => n + (ch.charCodeAt(0) >= 0x2e80 ? 60 : 36), 0) + 80;
  return `<g transform="translate(${x},${y}) rotate(${rot})"><rect width="${w}" height="104" rx="10" fill="#f6efe2" stroke="#170a0b" stroke-width="7"/><text x="${w / 2}" y="74" text-anchor="middle" font-family="${FONT}" font-size="58" fill="#170a0b">${text}</text></g>`;
}
function nameTag(x, y, text, ax, ay) {
  const a = Math.atan2(ay - (y + 30), ax - x);
  let s = `<text x="${x}" y="${y}" text-anchor="middle" font-family="${FONT}" font-size="54" fill="#fff" stroke="#170a0b" stroke-width="12" paint-order="stroke">${text}</text>`;
  const d = `M${x},${y + 16} Q${x + (ax - x) * .2 + 30},${(y + ay) / 2} ${ax},${ay}`, h = `M${ax - Math.cos(a - .5) * 24},${ay - Math.sin(a - .5) * 24} L${ax},${ay} L${ax - Math.cos(a + .5) * 24},${ay - Math.sin(a + .5) * 24}`;
  for (const [c, w] of [["#170a0b", 12], ["#fff", 5]]) s += `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/><path d="${h}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  return s;
}
function bubble(x, y, w, lines, tx, ty) {
  const h = 66 + lines.length * 58, r = 50, mx = clamp(tx, x + 60, x + w - 60);
  let s = `<path d="M${x + r},${y} L${x + w - r},${y} Q${x + w},${y} ${x + w},${y + r} L${x + w},${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} L${mx + 30},${y + h} L${tx},${ty} L${mx - 30},${y + h} L${x + r},${y + h} Q${x},${y + h} ${x},${y + h - r} L${x},${y + r} Q${x},${y} ${x + r},${y} Z" fill="#fffdf6" stroke="#170a0b" stroke-width="6" stroke-linejoin="round"/>`;
  lines.forEach((l, i) => s += `<text x="${x + w / 2}" y="${y + 76 + i * 58}" text-anchor="middle" font-family="${FONTB}" font-weight="700" font-size="46" fill="#170a0b">${l}</text>`);
  return s;
}
const pow = (lt, t0, text, x, y, col = "#ffd34d", rot = -8) => pop(lt, t0, `<g transform="translate(${x} ${y}) rotate(${rot})"><text text-anchor="middle" font-family="${FONT}" font-size="130" fill="${col}" stroke="#170a0b" stroke-width="16" paint-order="stroke">${text}</text></g>`, x, y - 40, .16);

/* ---------- sets ---------- */
const GOODS = ["#d84a33", "#f2b632", "#3f9a4f", "#2f78c4", "#f4efe2", "#8a4fb0", "#e8732e", "#e85f8a", "#22a39a"];
function shelfWall(y0, h, seed, empty = 0) {     // a wall of shelves full of products (empty: share of gaps)
  const r = rng(seed); let s = `<rect x="-200" y="${y0}" width="1480" height="${h}" fill="#7e858f"/>`;
  const rows = 5, rh = h / rows;
  for (let i = 0; i < rows; i++) {
    const y = y0 + i * rh;
    for (let x = -180; x < 1260;) {
      const w = 34 + r() * 46, ph = rh * (.45 + r() * .38), c = GOODS[Math.floor(r() * GOODS.length)];
      if (r() > empty) s += `<rect x="${x.toFixed(0)}" y="${(y + rh - 14 - ph).toFixed(0)}" width="${w.toFixed(0)}" height="${ph.toFixed(0)}" rx="5" fill="${c}" stroke="#170a0b" stroke-width="4"/><rect x="${(x + 6).toFixed(0)}" y="${(y + rh - 14 - ph * .7).toFixed(0)}" width="${(w - 12).toFixed(0)}" height="${(ph * .22).toFixed(0)}" fill="#fff" opacity=".55"/>`;
      x += w + 6;
    }
    s += `<rect x="-200" y="${(y + rh - 14).toFixed(0)}" width="1480" height="16" fill="#c9ced6" stroke="#170a0b" stroke-width="4"/>`;
  }
  return s;
}
function store(o = {}) {         // the inside of the store: shelves, a hanging aisle sign, tiled floor in perspective
  let s = `<rect width="${W}" height="${H}" fill="#d8d3c4"/><rect width="${W}" height="190" fill="#9aa0a8"/>`;
  for (let i = 0; i < 4; i++) s += `<rect x="${60 + i * 270}" y="70" width="190" height="26" rx="6" fill="${o.lightsOff ? "#4a4f58" : "#fffef0"}" stroke="#170a0b" stroke-width="4"/>`;
  s += shelfWall(260, 900, o.seed || 3, o.empty || 0);
  s += `<g transform="translate(540 230) rotate(-2)"><path d="M-120,-140 L-120,-30 M120,-140 L120,-30" stroke="#3a3d42" stroke-width="5"/><rect x="-230" y="-40" width="460" height="100" rx="10" fill="#1f5fa8" stroke="#170a0b" stroke-width="6"/><text y="28" text-anchor="middle" font-family="${FONT}" font-size="52" fill="#fff">${o.sign || "AISLE 4 · SNACKS"}</text></g>`;
  s += `<path d="M0,1160 L1080,1160 L1080,1920 L0,1920 Z" fill="url(#floorG)"/>`;
  for (let i = -8; i <= 8; i++) s += `<path d="M${540 + i * 40},1160 L${540 + i * 260},1920" stroke="#6f6c66" stroke-width="3" opacity=".6"/>`;
  for (const y of [1190, 1240, 1310, 1410, 1550, 1740]) s += `<path d="M0,${y} L1080,${y}" stroke="#6f6c66" stroke-width="3" opacity=".6"/>`;
  return s;
}
function storefront(lt, o = {}) {   // looking at the glass front from inside: the night outside, the automatic doors
  let s = `<rect width="${W}" height="${H}" fill="url(#night)"/>`;
  s += `<rect x="0" y="980" width="${W}" height="200" fill="#1c1d2a"/><path d="M0,1080 L1080,1080" stroke="#f2d64a" stroke-width="6" stroke-dasharray="40 30" opacity=".5"/>`;
  s += `<g><rect x="760" y="420" width="16" height="580" fill="#2a2c36"/><rect x="700" y="400" width="140" height="24" rx="6" fill="#2a2c36"/><ellipse cx="770" cy="440" rx="190" ry="90" fill="#ffd98a" opacity=".18" filter="url(#blur12)"/><rect x="730" y="420" width="80" height="14" fill="#ffe9a8"/></g>`;
  s += `<rect x="160" y="760" width="260" height="140" rx="20" fill="#2d2f3c"/><rect x="190" y="720" width="190" height="70" rx="16" fill="#25273a"/><circle cx="210" cy="900" r="34" fill="#111"/><circle cx="370" cy="900" r="34" fill="#111"/>`;
  s += o.outside || "";
  // the glass: big panes, a sliding door in the middle, a frame
  s += `<rect width="${W}" height="${H}" fill="#9ec4d8" opacity=".08"/>`;
  for (let i = 0; i < 6; i++) s += `<path d="M${-80 + i * 240},300 L${60 + i * 240},300 L${-120 + i * 240},1200 L${-260 + i * 240},1200 Z" fill="#fff" opacity=".045"/>`;
  s += `<g fill="#3a3e48" stroke="#170a0b" stroke-width="6"><rect x="0" y="240" width="${W}" height="60"/><rect x="0" y="1170" width="${W}" height="60"/><rect x="0" y="240" width="40" height="990"/><rect x="1040" y="240" width="40" height="990"/><rect x="330" y="240" width="30" height="990"/><rect x="720" y="240" width="30" height="990"/><rect x="525" y="300" width="30" height="870"/></g>`;
  s += `<rect x="440" y="680" width="200" height="60" rx="8" fill="#f2f2ea" stroke="#170a0b" stroke-width="4"/><text x="540" y="724" text-anchor="middle" font-family="${FONT}" font-size="34" fill="#c22a20">${o.locked ? "LOCKED" : "OPEN 24/7"}</text>`;
  if (o.crack) {                    // a long thin crack down the middle pane
    const k = clamp(o.crack, 0, 1), pts = [[700, 300], [660, 420], [690, 540], [640, 660], [670, 790], [620, 920], [650, 1050], [610, 1170]];
    const n = Math.max(2, Math.ceil(k * pts.length));
    s += `<path d="M${pts.slice(0, n).map((p) => p.join(",")).join(" L")}" fill="none" stroke="#f4fbff" stroke-width="7" stroke-linejoin="round"/><path d="M${pts.slice(0, n).map((p) => p.join(",")).join(" L")}" fill="none" stroke="#170a0b" stroke-width="2.5"/>`;
    if (k > .5) s += `<path d="M670,790 L740,830 M640,660 L590,700 M650,1050 L700,1100" stroke="#f4fbff" stroke-width="4"/>`;
  }
  s += `<rect x="0" y="1230" width="${W}" height="690" fill="#b9b6ad"/>`;
  for (let i = -8; i <= 8; i++) s += `<path d="M${540 + i * 60},1230 L${540 + i * 240},1920" stroke="#6f6c66" stroke-width="3" opacity=".5"/>`;
  return s;
}
function horde(lt, n, o = {}) {    // the dead outside the glass: a row of figures, pressed close, swaying
  let s = ""; const r = rng(o.seed || 9);
  const list = Array.from({ length: n }, (_, i) => ({ x: (i + .5) * (1180 / n) - 50 + (r() - .5) * 40, y: 1180 + r() * 40, s: (o.scale || .9) * (.9 + r() * .2), w: ["z1", "z2", "z3"][i % 3], ph: r() * 6 }));
  list.sort((a, b) => a.y - b.y);
  for (const z of list) {
    const turn = o.turn !== undefined ? o.turn : 0, sway = Math.sin(lt * 2 + z.ph) * 3;
    s += `<g transform="translate(${z.x.toFixed(0)} ${z.y.toFixed(0)}) rotate(${sway.toFixed(1)}) scale(${z.s.toFixed(2)})">${person(z.w, { armL: 150 + Math.sin(lt * 3 + z.ph) * 8, foreL: 12, armR: 152, foreR: 14, head: turn * 12, face: "zombie", mouth: Math.sin(lt * 4 + z.ph) > .4 ? "talk" : "" })}</g>`;
  }
  return `<g opacity="${o.op || 1}">${s}</g><ellipse cx="540" cy="900" rx="700" ry="420" fill="#cfe0ff" opacity=".10" filter="url(#blur12)"/>`;
}
function city(lt, o = {}) {        // rooftop view: night sky, towers, distant fires
  let s = `<rect width="${W}" height="${H}" fill="url(#night)"/>`; const r = rng(17);
  for (let i = 0; i < 70; i++) s += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * 700).toFixed(0)}" r="${(r() * 2 + .6).toFixed(1)}" fill="#e8e4ff" opacity="${(.3 + r() * .5).toFixed(2)}"/>`;
  s += `<circle cx="820" cy="300" r="70" fill="#efe7cf"/><circle cx="820" cy="300" r="160" fill="#efe7cf" opacity=".12"/>`;
  for (let i = 0; i < 12; i++) {
    const x = i * 95 - 20, h = 260 + r() * 420, w = 80 + r() * 50, y = 1100 - h;
    s += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${w.toFixed(0)}" height="${h.toFixed(0)}" fill="${i % 2 ? "#1a1d2e" : "#22263a"}" stroke="#0b0c14" stroke-width="4"/>`;
    for (let yy = y + 30; yy < 1080; yy += 46) for (let xx = x + 14; xx < x + w - 18; xx += 30) if (r() < .12) s += `<rect x="${xx.toFixed(0)}" y="${yy.toFixed(0)}" width="14" height="20" fill="#ffcf7a"/>`;
  }
  for (const [x, k] of [[180, 1], [640, .7]]) s += `<ellipse cx="${x}" cy="1080" rx="${160 * k}" ry="${70 * k}" fill="#ff7a30" opacity=".45" filter="url(#blur12)"/><path d="M${x - 30},1080 Q${x - 60},${960 - 40 * Math.sin(lt * 3)} ${x},${880} Q${x + 70},${980} ${x + 30},1080 Z" fill="#ffb04a" opacity=".55" filter="url(#blur4)"/>`;
  s += `<rect x="0" y="1100" width="${W}" height="820" fill="#5d5f63"/><rect x="0" y="1100" width="${W}" height="40" fill="#7a7d82" stroke="#170a0b" stroke-width="5"/>`;
  s += `<g stroke="#170a0b" stroke-width="5"><rect x="760" y="900" width="230" height="260" fill="#6e7278"/><rect x="800" y="960" width="110" height="200" fill="#3a3d42"/><rect x="60" y="1050" width="170" height="110" fill="#8a8e94"/><circle cx="145" cy="1105" r="38" fill="#5a5e64"/></g>`;
  return s;
}
function heli(x, y, s = 1, lt = 0, light = true) {
  const rot = Math.sin(lt * 60) * 200;
  let g = light ? `<path d="M${x - 40},${y + 50} L${x - 380},${y + 1300} L${x + 300},${y + 1300} L${x + 40},${y + 50} Z" fill="url(#cone)" opacity=".55"/>` : "";
  g += `<g transform="translate(${x} ${y}) scale(${s})" stroke="#170a0b" stroke-width="6" stroke-linejoin="round">
    <path d="M-110,-10 Q-110,-70 -20,-74 L60,-74 Q130,-66 140,0 Q130,48 60,52 L-60,52 Q-110,44 -110,-10 Z" fill="#c62828"/>
    <path d="M40,-60 Q120,-56 126,-4 L40,-4 Z" fill="#9fd0e8"/><path d="M-110,-20 L-330,-34 L-330,-8 L-110,10 Z" fill="#a51f1f"/>
    <path d="M-330,-70 L-300,-70 L-300,0 L-330,0 Z" fill="#a51f1f"/><path d="M-70,52 L-70,80 M60,52 L60,80 M-110,82 L110,82" fill="none"/>
    <path d="M-10,-74 L-10,-96" /><path d="M${-260 + rot * .1},-100 L${260 - rot * .1},-96" stroke-width="10"/><text x="-10" y="14" text-anchor="middle" font-family="${FONT}" font-size="34" fill="#fff" stroke="none">RESCUE</text></g>`;
  return g;
}
const can = (x, y, c) => `<g stroke="#170a0b" stroke-width="4"><rect x="${x}" y="${y}" width="56" height="72" rx="6" fill="#c9ced6"/><rect x="${x}" y="${y + 18}" width="56" height="36" fill="${c}"/></g>`;
function cart(x, y, s = 1) {
  let g = `<g transform="translate(${x} ${y}) scale(${s})" stroke="#170a0b" stroke-width="6" stroke-linejoin="round">`;
  const r = rng(4);
  for (let i = 0; i < 14; i++) { const bx = -150 + (i % 7) * 46 + r() * 10, by = -330 - Math.floor(i / 7) * 60 - r() * 30; g += i % 3 === 0
    ? `<path d="M${bx},${by + 40} Q${bx + 20},${by - 30} ${bx + 70},${by + 10}" fill="none" stroke="#f6d743" stroke-width="22"/><path d="M${bx},${by + 40} Q${bx + 20},${by - 30} ${bx + 70},${by + 10}" fill="none"/>`
    : `<rect x="${bx}" y="${by}" width="70" height="44" rx="14" fill="#d49a4c"/><path d="M${bx + 16},${by + 8} L${bx + 26},${by + 36} M${bx + 36},${by + 8} L${bx + 46},${by + 36}" stroke="#a8702e" stroke-width="4"/>`; }
  g += `<path d="M-190,-300 L190,-300 L160,-110 L-160,-110 Z" fill="#c9ced6" fill-opacity=".55"/>`;
  for (let i = -150; i <= 150; i += 50) g += `<path d="M${i},-300 L${i * .84},-110" stroke-width="4"/>`;
  g += `<path d="M-180,-240 L180,-240 M-170,-170 L170,-170" stroke-width="4"/><path d="M190,-300 L250,-360 L290,-360" stroke-width="10" fill="none"/>`;
  g += `<path d="M-160,-110 L-150,-40 L150,-40 L160,-110" fill="none" stroke-width="6"/><circle cx="-130" cy="-20" r="22" fill="#2a2a30"/><circle cx="130" cy="-20" r="22" fill="#2a2a30"/></g>`;
  return g;
}



/* ================= general places and props (any story) ================= */
const SKIES = {
  day: ["#3f8fd8", "#bfe3f5"], dawn: ["#5a6aa8", "#f6c08a"], sunset: ["#2a1838", "#f6b766", "#8d3a3f", "#d8703f"],
  night: ["#070a1c", "#2c2140"], storm: ["#2a2f3a", "#6a7380"], noon: ["#2f8fd8", "#e8f2f6"],
};
/* the sky: o.time day|dawn|sunset|night|storm|noon; o.sun / o.moon [x, y]; o.clouds count; o.stars */
function sky(lt, o = {}) {
  const t = o.time || "day", c = SKIES[t] || SKIES.day, id = "sky" + t;
  let s = `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c[0]}"/>${c[2] ? `<stop offset=".45" stop-color="${c[2]}"/><stop offset=".65" stop-color="${c[3]}"/>` : ""}<stop offset="1" stop-color="${c[1]}"/></linearGradient><rect width="${W}" height="${H}" fill="url(#${id})"/>`;
  const r = rng(o.seed || 5);
  if (t === "night" || o.stars) for (let i = 0; i < 80; i++) s += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * 900).toFixed(0)}" r="${(r() * 2 + .6).toFixed(1)}" fill="#e8e4ff" opacity="${(.3 + r() * .6).toFixed(2)}"/>`;
  const sun = o.sun || (t === "sunset" ? [540, 1050] : t === "day" || t === "noon" ? [820, 260] : null), moon = o.moon || (t === "night" ? [800, 300] : null);
  if (sun) s += `<circle cx="${sun[0]}" cy="${sun[1]}" r="260" fill="#fff0c0" opacity=".25"/><circle cx="${sun[0]}" cy="${sun[1]}" r="${t === "sunset" ? 120 : 80}" fill="${t === "sunset" ? "#ffd98a" : "#fff6d8"}"/>`;
  if (moon) s += `<circle cx="${moon[0]}" cy="${moon[1]}" r="170" fill="#efe7cf" opacity=".12"/><circle cx="${moon[0]}" cy="${moon[1]}" r="66" fill="#efe7cf"/><circle cx="${moon[0] - 20}" cy="${moon[1] - 14}" r="12" fill="#ddd3b1"/>`;
  const nc = o.clouds !== undefined ? o.clouds : (t === "day" || t === "noon" ? 4 : t === "storm" ? 7 : 2);
  for (let i = 0; i < nc; i++) { const x = ((r() * 1400 + lt * (12 + r() * 10)) % 1500) - 200, y = 120 + r() * 600, k = .6 + r() * .8, col = t === "storm" ? "#4a5260" : t === "night" ? "#2a2e4a" : t === "sunset" ? "#f4a07a" : "#ffffff";
    s += `<g transform="translate(${x.toFixed(0)} ${y.toFixed(0)}) scale(${k.toFixed(2)})" opacity="${t === "storm" ? .95 : .85}"><ellipse cx="0" cy="0" rx="110" ry="46" fill="${col}"/><ellipse cx="70" cy="-26" rx="80" ry="50" fill="${col}"/><ellipse cx="-70" cy="-10" rx="70" ry="38" fill="${col}"/></g>`; }
  return s;
}
const GROUNDS = { desert: ["#d9a66a", "#b9824a"], canyon: ["#b9693c", "#93432a"], snow: ["#eef3f8", "#cfdbe8"], grass: ["#6aa84f", "#4f8a3a"],
  beach: ["#ead6a2", "#d4b97c"], city: ["#6e7076", "#55575c"], dirt: ["#8a6a4a", "#6a4f36"], deck: ["#9a6a3a", "#7a4f28"] };
/* an outdoor place: sky + far hills + ground. o.terrain desert|canyon|snow|grass|beach|city|dirt|sea; o.horizon (y);
   o.far: mesas|dunes|mountains|hills|city|none */
function land(lt, o = {}) {
  const hz = o.horizon || 1120, terr = o.terrain || "grass", g = GROUNDS[terr] || GROUNDS.grass, night = o.time === "night", r = rng(o.seed || 9);
  let s = sky(lt, o);
  const far = o.far || { desert: "dunes", canyon: "mesas", snow: "mountains", grass: "hills", beach: "none", city: "city", dirt: "hills", sea: "none" }[terr];
  const fc = night ? "#1d2140" : { mesas: "#a5502e", dunes: "#d79a5a", mountains: "#c8d4e4", hills: "#5f8f4a", city: "#4a5066" }[far] || "#888";
  if (far === "mesas") for (let i = 0; i < 6; i++) { const x = i * 220 - 60 + r() * 60, w = 160 + r() * 120, h = 140 + r() * 220; s += `<path d="M${x},${hz} L${x + 20},${hz - h} L${x + w - 20},${hz - h} L${x + w},${hz} Z" fill="${fc}" stroke="#170a0b" stroke-width="5"/><path d="M${x + 20},${hz - h} L${x + w - 20},${hz - h} L${x + w - 26},${hz - h + 24} L${x + 26},${hz - h + 24} Z" fill="${shade(fc, .15)}"/>`; }
  if (far === "dunes") for (let i = 0; i < 4; i++) { const x = i * 360 - 200; s += `<path d="M${x},${hz} Q${x + 200},${hz - 160 - r() * 80} ${x + 420},${hz} Z" fill="${shade(fc, i % 2 ? -.06 : .05)}"/>`; }
  if (far === "mountains") for (let i = 0; i < 5; i++) { const x = i * 260 - 120, h = 280 + r() * 260; s += `<path d="M${x},${hz} L${x + 160},${hz - h} L${x + 320},${hz} Z" fill="${fc}" stroke="#170a0b" stroke-width="4"/><path d="M${x + 110},${hz - h * .7} L${x + 160},${hz - h} L${x + 210},${hz - h * .7} Z" fill="#ffffff"/>`; }
  if (far === "hills") s += `<path d="M0,${hz} Q200,${hz - 150} 420,${hz - 40} Q640,${hz - 180} 860,${hz - 50} Q980,${hz - 120} 1080,${hz - 60} L1080,${hz} Z" fill="${fc}"/>`;
  if (far === "city") for (let i = 0; i < 12; i++) { const x = i * 95 - 20, h = 200 + r() * 360; s += `<rect x="${x}" y="${hz - h}" width="${80 + r() * 40}" height="${h}" fill="${shade(fc, (i % 3) * .06)}" stroke="#14141c" stroke-width="4"/>`; }
  if (terr === "sea") { s += `<rect y="${hz}" width="${W}" height="${H - hz}" fill="${night ? "#102040" : "#1f7fb0"}"/>` + waves(lt, hz + 30, night ? "#1a3460" : "#3a9ad0"); }
  else { s += `<rect y="${hz}" width="${W}" height="${H - hz}" fill="${g[0]}"/>`; for (let i = 0; i < 26; i++) s += `<ellipse cx="${(r() * W).toFixed(0)}" cy="${(hz + 40 + r() * (H - hz)).toFixed(0)}" rx="${(20 + r() * 60).toFixed(0)}" ry="${(6 + r() * 10).toFixed(0)}" fill="${g[1]}" opacity=".6"/>`; }
  if (night) s += `<rect width="${W}" height="${H}" fill="#0a0c24" opacity=".35"/>`;
  return s;
}
function waves(lt, y0, col = "#3a9ad0") {
  let s = "";
  for (let row = 0; row < 8; row++) { const y = y0 + row * row * 14 + row * 30, a = 10 + row * 4, ph = lt * (1.5 + row * .3) + row;
    let d = `M-40,${y}`; for (let x = -40; x <= 1120; x += 40) d += ` Q${x + 20},${y - a * Math.sin(ph + x * .02)} ${x + 40},${y}`;
    s += `<path d="${d}" fill="none" stroke="${col}" stroke-width="${4 + row}" stroke-linecap="round" opacity=".7"/>`; }
  return s;
}
/* an interior: back wall, floor, optional window. o.wall, o.floor wood|tile|carpet|stone, o.window day|night|sunset|null, o.planks */
function room(lt, o = {}) {
  const wall = o.wall || "#c8b89a", fy = o.floorY || 1180;
  let s = `<rect width="${W}" height="${fy}" fill="${wall}"/>`;
  if (o.planks) for (let x = 0; x < W; x += 90) s += `<rect x="${x}" y="0" width="90" height="${fy}" fill="${shade(wall, ((x / 90) % 3 - 1) * .05)}" stroke="${shade(wall, -.3)}" stroke-width="3"/>`;
  else s += `<rect y="${fy - 60}" width="${W}" height="60" fill="${shade(wall, -.25)}"/>`;
  if (o.window) { const wx = o.windowX || 640; s += `<g><rect x="${wx}" y="300" width="320" height="400" fill="${{ day: "#bfe3f5", night: "#16193a", sunset: "#f6b766" }[o.window]}" stroke="#170a0b" stroke-width="8"/><path d="M${wx + 160},300 L${wx + 160},700 M${wx},500 L${wx + 320},500" stroke="#5a3a22" stroke-width="12"/>${o.window === "night" ? `<circle cx="${wx + 240}" cy="380" r="30" fill="#efe7cf"/>` : ""}</g>`; }
  const fl = o.floor || "wood", fc = { wood: "#8a5a34", tile: "#b9b6ad", carpet: "#7a2e2e", stone: "#7a7670" }[fl];
  s += `<rect y="${fy}" width="${W}" height="${H - fy}" fill="${fc}"/>`;
  if (fl === "wood") for (let y = fy + 40; y < H; y += 70) s += `<path d="M0,${y} L${W},${y}" stroke="${shade(fc, -.25)}" stroke-width="4"/>`;
  if (fl === "tile" || fl === "stone") for (let i = -8; i <= 8; i++) s += `<path d="M${540 + i * 40},${fy} L${540 + i * 240},${H}" stroke="${shade(fc, -.25)}" stroke-width="3"/>`;
  if (o.lamp) s += `<path d="M540,0 L540,140" stroke="#222" stroke-width="5"/><path d="M480,140 L600,140 L570,190 L510,190 Z" fill="#3a3d42" stroke="#170a0b" stroke-width="5"/><ellipse cx="540" cy="700" rx="520" ry="560" fill="#ffd98a" opacity=".14"/>`;
  return s;
}
/* a wooden board background for inserts (posters, maps, papers) */
const boardBg = () => `<rect width="${W}" height="${H}" fill="#5d3b25"/>` + [140, 380, 620, 860, 1100, 1340, 1580, 1820].map((y) => `<path d="M0,${y} L${W},${y}" stroke="#3e2617" stroke-width="6"/><path d="M0,${y + 60} Q300,${y + 50} 600,${y + 66} T1080,${y + 58}" stroke="#4d301e" stroke-width="5" fill="none"/>`).join("");
/* WANTED poster: o.title, o.name, o.reward, o.who (a look name/obj), o.stamp (red stamp word, appears at o.stampAt) */
function poster(lt, o = {}) {
  let g = `<g transform="${pushIn(lt, 540, 820, .035)}">${boardBg()}<g transform="rotate(-3 540 820)"><rect x="200" y="280" width="680" height="1020" fill="#efe0bf" stroke="#170a0b" stroke-width="7"/>`;
  g += `<text x="540" y="420" text-anchor="middle" font-family="Cambria, Georgia, serif" font-weight="700" font-size="${o.titleSize || 110}" fill="#2a1a12" letter-spacing="4">${o.title || "WANTED"}</text>`;
  g += `<rect x="300" y="460" width="480" height="440" fill="#d9c49a" stroke="#170a0b" stroke-width="5"/><svg x="300" y="460" width="480" height="440" viewBox="-170 -800 340 312"><g filter="url(#sepia)">${person(o.who || "you", { face: o.face || "smug" })}</g></svg>`;
  g += `<text x="540" y="990" text-anchor="middle" font-family="Cambria, Georgia, serif" font-weight="700" font-size="70" fill="#2a1a12">${o.name || ""}</text>`;
  g += `<text x="540" y="1100" text-anchor="middle" font-family="Cambria, Georgia, serif" font-weight="700" font-size="96" fill="#7a2018">${o.reward || ""}</text>`;
  g += `<path d="M300,1160 L780,1160 M300,1200 L700,1200 M300,1240 L740,1240" stroke="#a8946e" stroke-width="10"/></g>`;
  if (o.stamp && lt > (o.stampAt || .9)) { const k = easeOut((lt - (o.stampAt || .9)) / .16); g += `<g transform="translate(560 760) rotate(-14) scale(${2.2 - 1.2 * k})" opacity="${clamp(k * 1.4, 0, .92)}"><rect x="-280" y="-74" width="560" height="148" rx="12" fill="none" stroke="#c22a20" stroke-width="14"/><text x="0" y="36" text-anchor="middle" font-family="${FONT}" font-size="92" fill="#c22a20">${o.stamp}</text></g>`; }
  return g + `</g>${vig(.7)}`;
}
/* a newspaper: o.name, o.head [line1, line2], o.who, o.sub */
function paper(lt, o = {}) {
  const k = easeOut(lt / .35), rot = -8 + 5 * k, sc = 1.25 - .25 * k;
  let g = `<g transform="${pushIn(lt, 540, 860, .03)}">${boardBg()}<g transform="translate(540 880) rotate(${rot}) scale(${sc}) translate(-540 -880)"><rect x="140" y="320" width="800" height="1100" fill="#ece3cf" stroke="#170a0b" stroke-width="7"/>`;
  g += `<text x="540" y="430" text-anchor="middle" font-family="Cambria, Georgia, serif" font-weight="700" font-size="66" fill="#1d1612">${o.name || "THE DAILY STAR"}</text><path d="M190,460 L890,460 M190,472 L890,472" stroke="#1d1612" stroke-width="4"/>`;
  (o.head || ["BIG NEWS!"]).forEach((l, i) => g += `<text x="540" y="${600 + i * 118}" text-anchor="middle" font-family="${FONT}" font-size="${o.headSize || 100}" fill="#1d1612">${l}</text>`);
  g += `<rect x="200" y="${o.head && o.head.length > 1 ? 790 : 680}" width="320" height="380" fill="#cfc4ad" stroke="#170a0b" stroke-width="4"/><svg x="200" y="${o.head && o.head.length > 1 ? 790 : 680}" width="320" height="380" viewBox="-170 -800 340 400"><g filter="url(#sepia)">${person(o.who || "you", { face: o.face || "neutral" })}</g></svg>`;
  for (let i = 0; i < 9; i++) g += `<path d="M560,${830 + i * 40} L${880 - (i % 3) * 40},${830 + i * 40}" stroke="#8d8270" stroke-width="10"/>`;
  if (o.sub) g += `<text x="200" y="1250" font-family="Cambria, Georgia, serif" font-style="italic" font-size="40" fill="#1d1612">${o.sub}</text>`;
  return g + `</g></g>${vig(.6)}`;
}
/* a map: o.title, o.marks [[x, y, label]], o.path [[x, y], ...] drawn in over the shot, o.water path d */
function mapCard(lt, o = {}) {
  let g = `<g transform="${pushIn(lt, 600, 900, .04)}">${boardBg()}<g transform="rotate(2 540 960)"><path d="M110,320 L970,290 L1000,1600 L80,1630 Z" fill="#e8d3a4" stroke="#170a0b" stroke-width="7"/>`;
  if (o.title) g += `<text x="540" y="430" text-anchor="middle" font-family="Cambria, Georgia, serif" font-weight="700" font-size="54" fill="#6a5034" letter-spacing="6">${o.title}</text>`;
  if (o.water) g += `<path d="${o.water}" fill="none" stroke="#6d8fae" stroke-width="14"/>`;
  for (let i = 0; i < 9; i++) { const x = 200 + i * 70, y = 540 + (i % 2) * 20; g += `<path d="M${x},${y} l28,-48 l28,48" fill="none" stroke="#8a6a44" stroke-width="5"/>`; }
  for (const [x, y, label, red] of o.marks || []) g += `<circle cx="${x}" cy="${y}" r="15" fill="${red ? "#7a2018" : "#2a1a12"}"/><text x="${x + 26}" y="${y + 14}" font-family="Cambria, Georgia, serif" font-weight="700" font-size="44" fill="${red ? "#7a2018" : "#2a1a12"}">${label}</text>`;
  const pts = o.path || [];
  if (pts.length > 1) {
    const k = ease((lt - .3) / 1.6), segs = (pts.length - 1) * 10, n = Math.max(1, Math.floor(k * segs)); let d = "";
    for (let i = 0; i <= n; i++) { const u = i / 10, j = Math.min(Math.floor(u), pts.length - 2), f = u - j; d += (i ? " L" : "M") + (pts[j][0] + (pts[j + 1][0] - pts[j][0]) * f).toFixed(1) + "," + (pts[j][1] + (pts[j + 1][1] - pts[j][1]) * f).toFixed(1); }
    g += `<path d="${d}" fill="none" stroke="#c22a20" stroke-width="11" stroke-dasharray="24 16" stroke-linecap="round"/>`;
    if (k >= .99) { const e = pts[pts.length - 1]; g += pop(lt, 1.95, `<circle cx="${e[0]}" cy="${e[1]}" r="56" fill="none" stroke="#c22a20" stroke-width="10"/>`, e[0], e[1]); }
  }
  return g + `</g></g>${vig(.6)}`;
}
/* a chapter card: big and readable on a phone */
function chapter(lt, n, title) {
  const a = clamp(lt / .2, 0, 1);
  return `<rect width="${W}" height="${H}" fill="#060506"/><g opacity="${a}" transform="${pushIn(lt, 540, 900, .02)}"><text x="540" y="780" text-anchor="middle" font-family="Cambria, Georgia, serif" font-size="56" fill="#c9a46a" letter-spacing="16">CHAPTER ${n}</text>
   <path d="M300,820 L780,820" stroke="#c9a46a" stroke-width="4"/><text x="540" y="950" text-anchor="middle" font-family="Cambria, Georgia, serif" font-weight="700" font-style="italic" font-size="${title.length > 14 ? 96 : 118}" fill="#f0e2c8">${title}</text></g>`;
}
/* a close-up: the face fills the top half (hooks, reactions). o: pose extras */
const close = (who, pose = "stand", o = {}, lt = 0, bg = "") => `${bg}<g transform="${pushIn(lt, 540, 700, .04)}">${P(who, pose, 540, 2460, 2.9, o)}</g>`;
const speedLines = (lt, vx = 540, vy = 960) => { const r = rng(3 + Math.floor(lt * 10)); let s = ""; for (let i = 0; i < 46; i++) { const a = r() * Math.PI * 2, d0 = 560 + r() * 260, d1 = d0 + 260 + r() * 420; s += `<line x1="${vx + Math.cos(a) * d0}" y1="${vy + Math.sin(a) * d0 * 1.5}" x2="${vx + Math.cos(a) * d1}" y2="${vy + Math.sin(a) * d1 * 1.5}" stroke="#fff3dc" stroke-opacity="${(.15 + r() * .3).toFixed(2)}" stroke-width="${(2 + r() * 6).toFixed(1)}" stroke-linecap="round"/>`; } return s; };
const flash = (lt, a = 0, dur = .35) => lt < a ? "" : `<rect width="${W}" height="${H}" fill="#fff8e8" opacity="${clamp(1 - (lt - a) / dur, 0, 1)}"/>`;
/* rain: o.wind (slant, px per drop), o.ground (y: drops splash there), o.gloom (darkening), o.top (y it starts at) */
function rain(lt, n = 110, o = {}) {
  const wind = o.wind ?? 14, gloom = o.gloom ?? .25, top = o.top || 0, bottom = o.ground || H;
  let s = gloom ? `<rect width="${W}" height="${H}" fill="#0a0c1a" opacity="${gloom}"/>` : "";
  for (let i = 0; i < n; i++) {
    const len = 50 + (i % 5) * 12, sp = 2300 + (i % 7) * 120, x = ((i * 97 + lt * 300 + i * i * 13) % (W + 200)) - 100, y = top + ((i * 211) + lt * sp) % (bottom - top);
    s += `<line x1="${x.toFixed(0)}" y1="${y.toFixed(0)}" x2="${(x - wind * len / 70).toFixed(0)}" y2="${(y + len).toFixed(0)}" stroke="#a9b6e8" stroke-opacity="${(.35 + (i % 4) * .1).toFixed(2)}" stroke-width="${2 + i % 3}"/>`;
  }
  if (o.ground) for (let i = 0; i < n / 4; i++) {   // little splashes where the drops land
    const k = ((lt * 2.2 + i * .37) % 1), x = (i * 173 + Math.floor(lt * 2.2 + i * .37) * 311) % W;
    s += `<ellipse cx="${x}" cy="${o.ground}" rx="${(4 + 16 * k).toFixed(1)}" ry="${(2 + 4 * k).toFixed(1)}" fill="none" stroke="#c9d4f4" stroke-width="2.5" opacity="${(.7 * (1 - k)).toFixed(2)}"/>`;
  }
  return s;
}
function snowfall(lt, n = 120, wind = 0) { let s = ""; for (let i = 0; i < n; i++) { const x = ((i * 89 + Math.sin(lt * 2 + i) * 30 + lt * wind) % W + W) % W, y = ((i * 173) + lt * 240) % H; s += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${3 + i % 4}" fill="#fff" opacity=".85"/>`; } return s; }
function campfire(lt, x, y, k = 1) {
  let g = `<ellipse cx="${x}" cy="${y + 18}" rx="${130 * k}" ry="${34 * k}" fill="#140d08"/>`;
  g += `<g stroke="#170a0b" stroke-width="5"><rect x="${x - 95 * k}" y="${y - 10}" width="${190 * k}" height="30" rx="14" fill="#5a3520" transform="rotate(-10 ${x} ${y})"/><rect x="${x - 95 * k}" y="${y - 10}" width="${190 * k}" height="30" rx="14" fill="#6e4326" transform="rotate(12 ${x} ${y})"/></g>`;
  const fl = (sc, col, ph) => { const sy = sc * k * (1 + .09 * Math.sin(lt * 17 + ph)), sx = sc * k * (1 + .04 * Math.sin(lt * 13 + ph)); return `<path transform="translate(${x},${y - 6}) scale(${sx.toFixed(3)} ${sy.toFixed(3)})" d="M-70,0 Q-92,-70 -48,-120 Q-46,-80 -24,-70 Q-34,-150 6,-210 Q10,-140 34,-120 Q44,-160 30,-190 Q96,-120 70,0 Z" fill="${col}" stroke="#170a0b" stroke-width="${sc === 1 ? 5 : 0}"/>`; };
  g += fl(1, "#e2572a", 0) + fl(.74, "#f39a35", 1.3) + fl(.46, "#ffd86b", 2.1);
  return g + `<ellipse cx="${x}" cy="${y - 80}" rx="${420 * k}" ry="${380 * k}" fill="#ff9a3c" opacity=".16"/>`;
}

/* ================= effects: weather, fire, smoke, water, light, explainer marks ================= */
// points along a polyline: [x, y, angle] at share k (0-1) of its length
function along(pts, k) {
  const seg = []; let tot = 0;
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); tot += l; }
  let d = clamp(k, 0, 1) * tot;
  for (let i = 0; i < seg.length; i++) {
    if (d <= seg[i] || i === seg.length - 1) { const a = pts[i], b = pts[i + 1], f = seg[i] ? clamp(d / seg[i], 0, 1) : 0;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI, i]; }
    d -= seg[i];
  }
  return [pts[0][0], pts[0][1], 0, 0];
}
const polyD = (pts) => "M" + pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" L");
// the part of a polyline up to share k of its length
function polyUpTo(pts, k) { const e = along(pts, k); return [...pts.slice(0, e[3] + 1), [e[0], e[1]]]; }

/* lightning: a bolt from the sky at `at` s into the shot, with a double flash. o.x, o.y (where it ends), o.seed */
function lightning(lt, at, o = {}) {
  const k = lt - at;
  if (k < 0 || k > .45) return "";
  const r = rng(o.seed || 7), x0 = o.x ?? 540, y1 = o.y ?? 900, pts = [[x0 + (r() - .5) * 200, -20]];
  while (pts[pts.length - 1][1] < y1) { const p = pts[pts.length - 1]; pts.push([p[0] + (r() - .5) * 120, Math.min(y1, p[1] + 60 + r() * 70)]); }
  const on = k < .12 || (k > .2 && k < .3), d = polyD(pts);
  return (on ? `<path d="${d}" fill="none" stroke="#9fc2ff" stroke-width="34" opacity=".35" filter="url(#soft)"/><path d="${d}" fill="none" stroke="#fff" stroke-width="9" stroke-linejoin="round"/>` : "")
    + `<rect width="${W}" height="${H}" fill="#dfe8ff" opacity="${(on ? .45 : .12) * (1 - k / .45)}"/>`;
}

/* smoke rising from (x, y): soft puffs that grow and fade. o.n, o.rise (px/s), o.wind (px/s sideways), o.size,
   o.col, o.op, o.life (s), o.start (s into the shot it starts; the plume builds from there), o.spread */
function smoke(lt, x, y, o = {}) {
  const n = o.n || 14, life = o.life || 3, rise = o.rise ?? 150, wind = o.wind || 0, size = o.size || 36, sp = o.spread ?? 1, op = o.op ?? .5;
  let s = `<g filter="url(#soft)">`;
  for (let i = 0; i < n; i++) {
    const age = (lt + i * life / n) % life;
    if (o.start !== undefined && lt - o.start < age) continue;
    const k = age / life, px = x + wind * age + Math.sin(age * 2.2 + i) * 22 * sp, py = y - rise * age, r = size * (1 + k * 2.6 * sp);
    s += `<circle cx="${px.toFixed(0)}" cy="${py.toFixed(0)}" r="${r.toFixed(0)}" fill="${o.col || "#cfcfcf"}" opacity="${(op * Math.sin(Math.PI * Math.min(1, k * 1.15))).toFixed(2)}"/>`;
  }
  return s + "</g>";
}

/* smoke (or fog, steam) filling a box: k = how thick, 0-1 (animate it: clamp(lt / 2, 0, 1)). o.x o.y o.w o.h, o.col;
   o.d: an SVG path to fill instead of the whole box (a room's outline) */
function fog(lt, k, o = {}) {
  if (k <= 0) return "";
  const x = o.x || 0, y = o.y || 0, w = o.w || W, h = o.h || H, id = "fog" + hashStr([x, y, w, h, o.d || ""]);
  const shape = o.d ? `<path d="${o.d}"/>` : `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
  let s = `<clipPath id="${id}">${shape}</clipPath><g clip-path="url(#${id})" opacity="${clamp(k, 0, 1).toFixed(2)}"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${o.col || "#d6d6ce"}" opacity=".55"/><g filter="url(#softer)">`;
  for (let i = 0; i < 16; i++) {
    const cx = x + ((i * 0.618) % 1) * w + Math.sin(lt * .5 + i) * 60, cy = y + h * (.15 + ((i * .37) % 1) * .8) + Math.cos(lt * .4 + i * 2) * 30;
    s += `<ellipse cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" rx="${(w * .22).toFixed(0)}" ry="${(h * .18).toFixed(0)}" fill="${i % 3 ? "#eeeee8" : "#b8b8b0"}" opacity=".75"/>`;
  }
  return s + "</g></g>";
}

/* warm (or any) light around a point, flickering like a flame. o.col, o.op, o.flicker (0 = steady) */
function glow(lt, x, y, r, o = {}) {
  const col = o.col || "#ff9a3c", id = "glw" + col.slice(1), f = o.flicker ?? 1;
  const op = (o.op ?? .5) * (1 + f * (.07 * Math.sin(lt * 11) + .05 * Math.sin(lt * 23 + 1)));
  return `<radialGradient id="${id}"><stop offset="0" stop-color="${col}" stop-opacity="1"/><stop offset=".4" stop-color="${col}" stop-opacity=".45"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id})" opacity="${op.toFixed(3)}"/>`;
}

/* darkness with lit holes: o = how dark, lights = [[x, y, r], ...] (a fire, a torch, a window) */
function darkness(o, lights = [], col = "#04060f") {
  const id = "dk" + hashStr(lights);
  const box = `x="-300" y="-300" width="${W + 600}" height="${H + 600}"`;   // bigger than the frame: it may sit in a zoomed group
  return `<mask id="${id}" maskUnits="userSpaceOnUse" ${box}><rect ${box} fill="#fff"/>${lights.map((l) => `<circle cx="${l[0]}" cy="${l[1]}" r="${l[2]}" fill="url(#hole)"/>`).join("")}</mask><rect ${box} fill="${col}" opacity="${o}" mask="url(#${id})"/>`;
}

/* flames only (no logs): a fire on anything. Adds its glow and sparks */
function fire(lt, x, y, k = 1, o = {}) {
  const fl = (sc, col, ph) => { const sy = sc * k * (1 + .1 * Math.sin(lt * 17 + ph)), sx = sc * k * (1 + .05 * Math.sin(lt * 13 + ph)); return `<path transform="translate(${x},${y}) scale(${sx.toFixed(3)} ${sy.toFixed(3)})" d="M-70,0 Q-92,-70 -48,-120 Q-46,-80 -24,-70 Q-34,-150 6,-210 Q10,-140 34,-120 Q44,-160 30,-190 Q96,-120 70,0 Z" fill="${col}" stroke="#170a0b" stroke-width="${sc === 1 ? 5 : 0}"/>`; };
  return (o.glow === false ? "" : glow(lt, x, y - 90 * k, 420 * k)) + fl(1, "#e2572a", 0) + fl(.74, "#f39a35", 1.3) + fl(.46, "#ffd86b", 2.1) + (o.sparks === false ? "" : embers(lt, x, y - 120 * k, { h: 260 * k }));
}

/* sparks rising from a fire. o.n, o.h (how high), o.w (how wide) */
function embers(lt, x, y, o = {}) {
  let s = "";
  const n = o.n || 10, h = o.h || 300, w = o.w || 60;
  for (let i = 0; i < n; i++) { const k = (lt * .8 + i / n) % 1, px = x + Math.sin(i * 3.1) * w * k + Math.sin(lt * 6 + i) * 10, py = y - h * k;
    s += `<circle cx="${px.toFixed(0)}" cy="${py.toFixed(0)}" r="${(4 - 2 * k).toFixed(1)}" fill="${i % 2 ? "#ffd86b" : "#ff8a2a"}" opacity="${(1 - k).toFixed(2)}"/>`; }
  return s;
}

/* a torch on a wall: bracket, stick, small flame and its light */
function torch(lt, x, y, k = 1) {
  return glow(lt, x, y - 70 * k, 300 * k, { op: .55 }) + `<g stroke="#170a0b" stroke-width="5"><path d="M${x - 8 * k},${y} L${x + 8 * k},${y} L${x + 14 * k},${y - 60 * k} L${x - 14 * k},${y - 60 * k} Z" fill="#5a3520"/><rect x="${x - 22 * k}" y="${y - 70 * k}" width="${44 * k}" height="${16 * k}" fill="#3a3d42"/></g>` + fire(lt, x, y - 66 * k, .45 * k, { glow: false, sparks: false });
}

/* water drops falling from a ceiling (y0) to the floor (y1), each with a small splash. xs = where they fall */
function drips(lt, xs, y0, y1, o = {}) {
  const per = o.period || 1.3;
  let s = "";
  xs.forEach((x, i) => {
    const k = ((lt + i * .53) % per) / per;
    if (k < .2) { const g = k / .2; s += `<path transform="translate(${x} ${y0 + 6 * g}) scale(${(.4 + .6 * g).toFixed(2)})" d="M0,-12 Q11,4 0,12 Q-11,4 0,-12 Z" fill="#7cc8ff" stroke="#170a0b" stroke-width="3"/>`; }
    else if (k < .6) { const f = (k - .2) / .4, y = y0 + (y1 - y0) * f * f; s += `<path transform="translate(${x} ${y.toFixed(0)})" d="M0,-16 Q12,4 0,12 Q-12,4 0,-16 Z" fill="#7cc8ff" stroke="#170a0b" stroke-width="3"/>`; }
    else { const f = (k - .6) / .4; s += `<ellipse cx="${x}" cy="${y1}" rx="${(8 + 34 * f).toFixed(0)}" ry="${(3 + 9 * f).toFixed(0)}" fill="none" stroke="#9fd8ff" stroke-width="4" opacity="${(1 - f).toFixed(2)}"/>`
      + (f < .5 ? `<circle cx="${x - 16 * f * 2}" cy="${y1 - 30 * Math.sin(Math.PI * f * 2)}" r="4" fill="#9fd8ff"/><circle cx="${x + 16 * f * 2}" cy="${y1 - 26 * Math.sin(Math.PI * f * 2)}" r="4" fill="#9fd8ff"/>` : ""); }
  });
  return s;
}

/* a puddle with ripples; k = its size, 0-1 (animate it to make it grow) */
function puddle(lt, x, y, w, k = 1) {
  if (k <= 0) return "";
  const rx = w / 2 * k, ry = rx * .22;
  let s = `<ellipse cx="${x}" cy="${y}" rx="${rx.toFixed(0)}" ry="${ry.toFixed(0)}" fill="#3f8fd0" opacity=".8" stroke="#1f5a8a" stroke-width="4"/><ellipse cx="${x - rx * .25}" cy="${y - ry * .3}" rx="${(rx * .35).toFixed(0)}" ry="${(ry * .25).toFixed(0)}" fill="#bfe6ff" opacity=".6"/>`;
  for (let j = 0; j < 2; j++) { const f = (lt * .8 + j * .5) % 1; s += `<ellipse cx="${x}" cy="${y}" rx="${(rx * f).toFixed(0)}" ry="${(ry * f).toFixed(0)}" fill="none" stroke="#d8f0ff" stroke-width="3" opacity="${(.8 * (1 - f)).toFixed(2)}"/>`; }
  return s;
}

/* running water along a path (a channel, a stream, a leak), with chevrons flowing the way it runs.
   o.w (width), o.col, o.t0 + o.dur (it runs in along the path), o.arrows (count, 0 = none) */
function stream(lt, pts, o = {}) {
  const w = o.w || 22, col = o.col || "#3fa0e8", g = o.t0 === undefined ? 1 : easeOut((lt - o.t0) / (o.dur || 1));
  if (g <= 0) return "";
  const p = polyUpTo(pts, g), d = polyD(p);
  let s = `<path d="${d}" fill="none" stroke="#123a5c" stroke-width="${w + 10}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<path d="${d}" fill="none" stroke="#d8f2ff" stroke-width="${(w * .25).toFixed(1)}" stroke-dasharray="26 48" stroke-dashoffset="${(-lt * 140).toFixed(0)}" stroke-linecap="round" opacity=".8"/>`;
  const na = o.arrows ?? 3;
  for (let j = 0; j < na; j++) { const e = along(p, (j / na + lt * .35) % 1); s += `<path transform="translate(${e[0].toFixed(0)} ${e[1].toFixed(0)}) rotate(${e[2].toFixed(0)})" d="M-10,-${w * .45} L6,0 L-10,${w * .45}" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`; }
  return s;
}

/* gusts of wind: curling streaks blowing across. o.y0 o.y1 (band), o.n, o.dir (1 = to the right), o.speed, o.op */
function wind(lt, o = {}) {
  const n = o.n || 8, y0 = o.y0 ?? 200, y1 = o.y1 ?? 1300, dir = o.dir || 1, sp = o.speed || 900;
  let s = "";
  for (let i = 0; i < n; i++) {
    const len = 180 + (i % 3) * 80, x = ((i * 377 + lt * sp * (.8 + (i % 4) * .15)) % (W + len + 400)) - len - 200, y = y0 + ((i * .618) % 1) * (y1 - y0) + Math.sin(lt * 3 + i) * 20;
    const X = dir > 0 ? x : W - x, L = len * dir, curl = i % 3 === 0 ? ` q${24 * dir},-6 ${20 * dir},-30 q${-6 * dir},-20 ${-26 * dir},-8` : "";
    s += `<path d="M${X.toFixed(0)},${y.toFixed(0)} q${(L * .5).toFixed(0)},-18 ${L},0${curl}" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity="${o.op ?? .55}"/>`;
  }
  return s;
}

/* leaves blown across the frame (wind, a storm). o.n, o.dir, o.col */
function leaves(lt, o = {}) {
  const n = o.n || 10, dir = o.dir || 1;
  let s = "";
  for (let i = 0; i < n; i++) { const x = ((i * 251 + lt * (500 + i * 40)) % (W + 200)) - 100, X = dir > 0 ? x : W - x, y = 200 + ((i * 397) % 1100) + Math.sin(lt * 4 + i) * 60, a = lt * 300 * (i % 2 ? 1 : -1) + i * 40;
    s += `<path transform="translate(${X.toFixed(0)} ${y.toFixed(0)}) rotate(${a.toFixed(0)})" d="M-16,0 Q0,-12 16,0 Q0,12 -16,0 Z" fill="${o.col || ["#7aa83f", "#c98a2e", "#5f8f3a"][i % 3]}" stroke="#170a0b" stroke-width="2.5"/>`; }
  return s;
}

/* cold breath: small clouds from a mouth at (x, y) every few seconds. o.dir (-1 = to the left), o.every */
function breath(lt, x, y, o = {}) {
  const every = o.every || 2, dir = o.dir || 1, k = (lt % every) / every, z = o.size || 1;
  if (k > .55) return "";
  const f = k / .55;
  let s = `<g opacity="${(.8 * Math.sin(Math.PI * f)).toFixed(2)}">`;
  for (let j = 0; j < 3; j++) s += `<circle cx="${(x + dir * (20 + 70 * f + j * 22) * z).toFixed(0)}" cy="${(y - (18 * f + j * 6) * z).toFixed(0)}" r="${((6 + 12 * f + j * 3) * z).toFixed(0)}" fill="#eef3fb"/>`;
  return s + "</g>";
}

/* an explainer arrow drawn along a path (air flowing, smoke escaping, a route): dashed, with a head.
   o.t0 + o.dur (it draws in), o.col, o.w */
function flowArrow(lt, pts, o = {}) {
  const g = easeOut((lt - (o.t0 || 0)) / (o.dur || .8));
  if (g <= 0) return "";
  const p = polyUpTo(pts, g), d = polyD(p), e = along(p, 1), col = o.col || "#ffa23c", w = o.w || 12;
  return `<path d="${d}" fill="none" stroke="#170a0b" stroke-width="${w + 8}" stroke-dasharray="${w * 3} ${w * 1.6}" stroke-dashoffset="${(-lt * 60).toFixed(0)}" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-dasharray="${w * 3} ${w * 1.6}" stroke-dashoffset="${(-lt * 60).toFixed(0)}" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<path transform="translate(${e[0].toFixed(0)} ${e[1].toFixed(0)}) rotate(${e[2].toFixed(0)})" d="M${-w * 2.4},${-w * 2} L${w * .8},0 L${-w * 2.4},${w * 2} Z" fill="${col}" stroke="#170a0b" stroke-width="5" stroke-linejoin="round"/>`;
}

/* a titled info card that pops in at t0: what this is called, and one line on why */
function infoBadge(lt, t0, x, y, title, sub = "", o = {}) {
  const col = o.col || "#ffd34d", w = Math.max(title.length * 36, sub.length * 17) + 90, h = sub ? 130 : 92;
  return pop(lt, t0, `<g><rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="22" fill="#101a2c" fill-opacity=".9" stroke="${col}" stroke-width="5"/>`
    + `<text x="${x}" y="${y + (sub ? -6 : 18)}" text-anchor="middle" font-family="${FONT}" font-size="56" fill="${col}">${title}</text>`
    + (sub ? `<text x="${x}" y="${y + 40}" text-anchor="middle" font-family="${FONTB}" font-size="30" fill="#e8eef8">${sub}</text>` : "") + "</g>", x, y);
}
function tent(x, y, s = 1, col = "#e3c063") { return `<g transform="translate(${x} ${y}) scale(${s})" stroke="#170a0b" stroke-width="6" stroke-linejoin="round"><path d="M-220,0 L0,-330 L220,0 Z" fill="${col}"/><path d="M0,-330 L220,0 L80,0 Z" fill="${shade(col, -.25)}"/><path d="M-40,0 L0,-150 L40,0 Z" fill="#3a2414"/></g>`; }
function palm(x, y, s = 1, lean = 1) { let g = `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0,0 Q${40 * lean},-260 ${90 * lean},-520" fill="none" stroke="#170a0b" stroke-width="44" stroke-linecap="round"/><path d="M0,0 Q${40 * lean},-260 ${90 * lean},-520" fill="none" stroke="#8a6a44" stroke-width="32" stroke-linecap="round"/>`;
  for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * .5; g += `<path d="M${90 * lean},-520 Q${90 * lean + Math.cos(a) * 120},${-520 + Math.sin(a) * 120 - 40} ${90 * lean + Math.cos(a) * 240},${-520 + Math.sin(a) * 200 + 60}" fill="none" stroke="#2f6a2f" stroke-width="34" stroke-linecap="round"/><path d="M${90 * lean},-520 Q${90 * lean + Math.cos(a) * 120},${-520 + Math.sin(a) * 120 - 40} ${90 * lean + Math.cos(a) * 240},${-520 + Math.sin(a) * 200 + 60}" fill="none" stroke="#4fa04a" stroke-width="22" stroke-linecap="round"/>`; }
  return g + `</g>`; }
function cactus(x, y, s = 1) { return `<g transform="translate(${x} ${y}) scale(${s})" stroke="#170a0b" stroke-width="6" fill="#4f8a3a"><rect x="-30" y="-300" width="60" height="300" rx="30"/><path d="M-30,-160 L-80,-160 L-80,-230" fill="none" stroke="#170a0b" stroke-width="44" stroke-linecap="round"/><path d="M-30,-160 L-80,-160 L-80,-230" fill="none" stroke="#4f8a3a" stroke-width="32" stroke-linecap="round"/><path d="M30,-200 L80,-200 L80,-260" fill="none" stroke="#170a0b" stroke-width="44" stroke-linecap="round"/><path d="M30,-200 L80,-200 L80,-260" fill="none" stroke="#4f8a3a" stroke-width="32" stroke-linecap="round"/></g>`; }
function crate(x, y, s = 1, c = "#b8854a") { return `<g transform="translate(${x} ${y}) scale(${s})" stroke="#170a0b" stroke-width="6"><rect x="-80" y="-150" width="160" height="150" fill="${c}"/><path d="M-80,-150 L80,0 M80,-150 L-80,0" stroke="${shade(c, -.3)}" stroke-width="10"/><rect x="-80" y="-150" width="160" height="150" fill="none"/></g>`; }
function moneyBag(x, y, s = 1) { return `<g transform="translate(${x} ${y}) scale(${s})" stroke="#170a0b" stroke-width="6"><path d="M-70,0 Q-100,-90 -40,-130 L-30,-160 L30,-160 L40,-130 Q100,-90 70,0 Z" fill="#c9a46a"/><path d="M-36,-150 L36,-150" stroke="#7a5a3a" stroke-width="12"/><text x="0" y="-40" text-anchor="middle" font-family="${FONT}" font-size="70" fill="#2f6a2f" stroke="none">$</text></g>`; }
function goldBar(x, y, s = 1) { return `<g transform="translate(${x} ${y}) scale(${s})" stroke="#170a0b" stroke-width="5"><path d="M-70,0 L-50,-40 L50,-40 L70,0 Z" fill="#f2c14e"/><path d="M-50,-40 L50,-40 L40,-50 L-40,-50 Z" fill="#ffe08a"/></g>`; }
/* a steam train seen from the side: o.cars, o.smoke; x is the locomotive's front */
function trainSide(lt, x, y, s = 1, o = {}) {
  let g = `<g transform="translate(${x} ${y}) scale(${s})" stroke="#170a0b" stroke-width="6" stroke-linejoin="round">`;
  g += `<rect x="-420" y="-260" width="300" height="180" fill="#2f4a3a"/><rect x="-470" y="-330" width="150" height="250" fill="#7a2a22"/><rect x="-450" y="-310" width="80" height="70" fill="#f0c66e"/><rect x="-180" y="-360" width="50" height="100" fill="#2a2a2c"/><path d="M-120,-80 L-60,-80 L-100,-150 Z" fill="#2a2a2c"/><circle cx="-130" cy="-200" r="24" fill="#ffe9a8"/>`;
  for (const wx of [-430, -330, -230]) g += `<circle cx="${wx}" cy="-60" r="50" fill="#3a2b27"/><circle cx="${wx}" cy="-60" r="14" fill="#c9a24a"/>`;
  for (let k = 0; k < (o.cars || 2); k++) { const cx = -500 - k * 420 - 400; g += `<rect x="${cx}" y="-300" width="390" height="220" fill="${["#6b2b22", "#3b4f3e", "#5a4a2a"][k % 3]}"/><rect x="${cx - 10}" y="-320" width="410" height="26" fill="#3a2a24"/>`;
    for (let w = 0; w < 4; w++) g += `<rect x="${cx + 30 + w * 90}" y="-260" width="56" height="60" fill="#f0c66e"/>`;
    for (const wx of [cx + 70, cx + 320]) g += `<circle cx="${wx}" cy="-60" r="40" fill="#3a2b27"/>`; }
  if (o.smoke !== false) for (let i = 0; i < 10; i++) { const ph = (i + lt * 2.4) % 10; g += `<circle cx="${-155 + ph * 70}" cy="${-380 - ph * 36}" r="${30 + ph * 10}" fill="${ph < 4 ? "#f4ebe1" : "#e0cbbd"}" opacity="${(1 - ph / 11).toFixed(2)}"/>`; }
  return g + `</g>`;
}
function rails(y, lt = 0, speed = 0) { let s = `<rect x="0" y="${y}" width="${W}" height="40" fill="#5a4030"/>`; for (let x = -((lt * speed) % 60); x < W; x += 60) s += `<rect x="${x}" y="${y + 6}" width="30" height="28" fill="#3a2a20"/>`; return s + `<path d="M0,${y + 8} L${W},${y + 8}" stroke="#9a948e" stroke-width="8"/>`; }
/* a sailing ship from the side: o.flag (skull), o.sails color */
function ship(lt, x, y, s = 1, o = {}) {
  const rock = Math.sin(lt * 1.4) * 3;
  let g = `<g transform="translate(${x} ${y}) rotate(${rock.toFixed(2)}) scale(${s})" stroke="#170a0b" stroke-width="6" stroke-linejoin="round">`;
  g += `<path d="M-420,-120 L420,-120 L360,40 L-340,40 Z" fill="#6a3f22"/><path d="M-420,-120 L420,-120 L410,-90 L-410,-90 Z" fill="#c9a24a"/>`;
  for (let i = 0; i < 6; i++) g += `<circle cx="${-280 + i * 110}" cy="-50" r="16" fill="#1d1a1a"/>`;
  for (const [mx, h] of [[-160, 620], [140, 700]]) { g += `<rect x="${mx - 10}" y="${-120 - h}" width="20" height="${h}" fill="#5a3a22"/>`;
    g += `<path d="M${mx - 180},${-120 - h + 60} Q${mx},${-120 - h + 40} ${mx + 180},${-120 - h + 60} Q${mx + 200},${-120 - h / 2} ${mx + 170},${-200} L${mx - 170},${-200} Q${mx - 200},${-120 - h / 2} ${mx - 180},${-120 - h + 60} Z" fill="${o.sails || "#f2ead4"}"/>`; }
  if (o.flag) g += `<path d="M140,-820 L260,-800 L250,-740 L140,-760 Z" fill="#1d1a1a"/><circle cx="196" cy="-786" r="16" fill="#f4efe2" stroke="none"/>`;
  return g + `</g>`;
}
/* a 1920s car from the side, facing right */
function oldCar(lt, x, y, s = 1, col = "#2a2a30", o = {}) {
  const sp = (o.spin || 0) * lt * 20;
  let g = `<g transform="translate(${x} ${y}) scale(${s})" stroke="#170a0b" stroke-width="6" stroke-linejoin="round">`;
  g += `<path d="M-320,-60 L-320,-160 L-170,-170 L-130,-290 L120,-290 L170,-170 L300,-160 Q340,-150 340,-60 Z" fill="${col}"/><path d="M-110,-270 L-90,-180 L60,-180 L60,-270 Z M80,-270 L80,-180 L150,-180 L110,-270 Z" fill="#9fc4d8"/>`;
  g += `<path d="M300,-140 L340,-140" stroke="#c9a24a" stroke-width="12"/><circle cx="330" cy="-180" r="18" fill="#ffe9a8"/>`;
  for (const wx of [-200, 200]) g += `<g transform="translate(${wx} -40) rotate(${sp})"><circle r="70" fill="#1d1d22"/><circle r="34" fill="#c9ced6"/><path d="M-30,0 L30,0 M0,-30 L0,30" stroke-width="6"/></g>`;
  return g + `</g>`;
}
/* the big top: a striped circus tent */
function circusTent(x, y, s = 1) { let g = `<g transform="translate(${x} ${y}) scale(${s})" stroke="#170a0b" stroke-width="6" stroke-linejoin="round"><path d="M-420,0 L-420,-260 L0,-620 L420,-260 L420,0 Z" fill="#f4efe2"/>`;
  for (let i = -4; i < 4; i += 2) g += `<path d="M${i * 105},-260 L0,-620 L${(i + 1) * 105},-260 L${(i + 1) * 105},0 L${i * 105},0 Z" fill="#c62828"/>`;
  return g + `<path d="M-420,-260 L420,-260" stroke-width="8"/><path d="M0,-620 L0,-700 L60,-680 L0,-660" fill="#f2c14e"/><path d="M-70,0 L-70,-170 Q0,-210 70,-170 L70,0 Z" fill="#3a1a1a"/></g>`; }
function cannon(x, y, s = 1, ang = -35) { return `<g transform="translate(${x} ${y}) scale(${s})" stroke="#170a0b" stroke-width="6"><g transform="rotate(${ang})"><rect x="-40" y="-60" width="420" height="120" rx="40" fill="#c62828"/><rect x="330" y="-74" width="60" height="148" rx="16" fill="#f2c14e"/><path d="M40,-60 L40,60 M160,-60 L160,60" stroke="#f2c14e" stroke-width="16"/></g><circle cx="0" cy="40" r="90" fill="#5a3a22"/><circle cx="0" cy="40" r="26" fill="#c9a24a"/></g>`; }
/* a movie camera on a tripod */
function filmCam(x, y, s = 1) { return `<g transform="translate(${x} ${y}) scale(${s})" stroke="#170a0b" stroke-width="6"><path d="M0,-200 L-90,0 M0,-200 L90,0 M0,-200 L0,0" stroke-width="10"/><rect x="-90" y="-320" width="180" height="120" rx="10" fill="#2a2a30"/><circle cx="-50" cy="-360" r="50" fill="#2a2a30"/><circle cx="50" cy="-360" r="50" fill="#2a2a30"/><rect x="90" y="-290" width="70" height="60" fill="#3a3d42"/></g>`; }
const label = (x, y, text, size = 64, col = "#fff", rot = 0) => `<text x="${x}" y="${y}" text-anchor="middle" font-family="${FONT}" font-size="${size}" fill="${col}" stroke="#170a0b" stroke-width="${Math.round(size / 5)}" paint-order="stroke" transform="rotate(${rot} ${x} ${y})">${text}</text>`;

/* ---------- the frame loop (called by whatif.py) ---------- */
const S = {};
let EDL = [], CAPS = [], CAPTIONS = true, WORDS = [], NOW_T = 0, SHOT_LT = 0, SHOT_I = 0, EDL_START = 0, LANG = "en";
/* Japanese: every text in a heavy Japanese font (the Latin black fonts have no kana) */
const JA_STYLE = `<style>text{font-family:"Yu Gothic UI","Yu Gothic","Meiryo",sans-serif !important;font-weight:700 !important}</style>`;
/* ---------- 3D sets: the package's "plates", drawn by Flow as stylised 3D renders, with a camera move ----------
   The pictures sit once in a hidden <svg id="plates"> and every frame only points at them (<use>). */
let PLATES = {};
const CAMS = { push: [[540, 960, 1.04], [540, 900, 1.24]], pull: [[540, 900, 1.26], [540, 960, 1.05]],
  panL: [[660, 960, 1.2], [420, 960, 1.2]], panR: [[420, 960, 1.2], [660, 960, 1.2]], rise: [[540, 1120, 1.18], [540, 820, 1.18]],
  drop: [[540, 820, 1.18], [540, 1120, 1.18]], orbit: [[400, 1000, 1.1], [680, 900, 1.3]], orbitL: [[680, 1000, 1.1], [400, 900, 1.3]],
  crash: [[540, 960, 1.0], [540, 900, 1.5]], hold: [[540, 960, 1.08], [540, 950, 1.12]] };
/* the camera: c is a preset name or [[cx, cy, zoom], [cx, cy, zoom]]; it travels over dur seconds (the zoom keeps the
   frame filled, so keep zoom >= 1 and the centre within the zoomed margin) */
function cam(lt, c = "push", dur = 3) {
  const [a, b] = typeof c === "string" ? (CAMS[c] || CAMS.push) : c, k = c === "crash" ? easeOut(lt / .5) : ease(lt / dur) * .85 + clamp(lt / dur, 0, 1) * .15;
  const z = a[2] + (b[2] - a[2]) * k, half = (v, m) => clamp(v, m / 2 / z, (m - m / 2 / z));
  const cx = half(a[0] + (b[0] - a[0]) * k, W), cy = half(a[1] + (b[1] - a[1]) * k, H);
  return `translate(${W / 2} ${H / 2}) scale(${z.toFixed(4)}) translate(${(-cx).toFixed(1)} ${(-cy).toFixed(1)})`;
}
function plate(name) {
  if (PLATES[name]) return `<use href="#pl_${name}"/>`;
  return `<rect width="${W}" height="${H}" fill="#3a4250"/><text x="540" y="900" text-anchor="middle" font-family="${FONT}" font-size="60" fill="#9aa4b4">3D SET</text><text x="540" y="980" text-anchor="middle" font-family="${FONT}" font-size="54" fill="#cfd6e2">${name}</text>`;
}
/* a 3D set with people in it: everything inside moves with the camera. o.dur: the camera's travel time */
const set3d = (lt, name, c = "push", inner = "", o = {}) => `<g transform="${cam(lt, c, o.dur || 3)}">${plate(name)}${inner}</g>`;
/* a soft contact shadow under someone's feet on a 3D set */
const shadow = (x, y, w = 150, o = .35) => `<ellipse cx="${x}" cy="${y}" rx="${w}" ry="${w * .2}" fill="#000" opacity="${o}" filter="url(#blur12)"/>`;
function platesSetup(p) {
  PLATES = p || {}; let d = "";
  for (const k in PLATES) d += `<image id="pl_${k}" href="${PLATES[k]}" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>`;
  document.getElementById("plates").innerHTML = `<defs>${d}</defs>`;
}
function whatifSetup(o) { Object.assign(LOOKS, o.characters || {}); EDL = o.edl; CAPS = o.caps || []; CAPTIONS = o.captions !== false; WORDS = o.words || []; LANG = o.lang === "ja" ? "ja" : "en"; platesSetup(o.plates); }
function renderFrame(t) {
  const shot = EDL.find((e) => t >= e[1] && t < e[2]) || EDL[EDL.length - 1];
  const [name, a] = shot, lt = t - a, fn = S[name];
  NOW_T = t; SHOT_LT = lt; SHOT_I = EDL.indexOf(shot); EDL_START = a;
  let svg = "";
  if (fn) svg = fn(lt, t);
  else svg = `<rect width="${W}" height="${H}" fill="#300"/><text x="540" y="960" text-anchor="middle" font-size="60" fill="#fff">missing scene ${name}</text>`;
  document.getElementById("fg").innerHTML = (LANG === "ja" ? JA_STYLE : "") + DEFS + svg + (CAPTIONS ? caption(t) : "");
  return name;
}
