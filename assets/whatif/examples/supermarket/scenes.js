/* ---------- shots ---------- */
S.storeWide = (lt) => `<g transform="${pushIn(lt, 540, 1000, .04)}">${store()}${P("you", "stand", 300, 1560, 1, { face: "happy", move: [[0, -60, 0], [1.2, 0, 0]] })}${P("jake", "stand", 560, 1600, 1.05, { face: "happy", move: [[0, -60, 0], [1.2, 0, 0]], act: [[0, "stand"], [.6, "hold"]] })}${P("mia", "stand", 820, 1570, 1, { face: "smug", move: [[0, -60, 0], [1.2, 0, 0]] })}</g>${vig(.7)}`;
S.trioTags = (lt) => {
  let g = `<g transform="${pushIn(lt, 540, 1100, .03, 1.25)}">${store({ seed: 5 })}${P("you", "stand", 260, 1700, 1.25, { face: "neutral", act: [[0, { head: 12 }], [.3, "wave"], [1.2, "stand"]] })}${P("jake", "stand", 560, 1730, 1.3, { face: "happy", act: [[0, "stand"], [.7, "cheer"], [1.8, "hold"]] })}${P("mia", "stand", 850, 1700, 1.25, { face: "smug", act: [[0, "stand"], [1.2, "think"]] })}</g>${vig(.7)}`;
  g += pop(lt, .1, nameTag(190, 480, "YOU", 240, 690), 190, 460) + pop(lt, .6, nameTag(560, 360, "JAKE", 560, 600), 560, 340) + pop(lt, 1.1, nameTag(880, 480, "MIA", 860, 700), 880, 460);
  return g;
};
S.trioScream = (lt) => `<g transform="${shake(lt, .2, .7, 8)} ${pushIn(lt, 540, 900, .05, 1.6)}">${store({ seed: 5 })}${P("you", "stand", 250, 1620, 1.3, { face: "shock", act: [[0, "stand"], [.25, "scared"]], move: [[.2, 0, 0], [.6, -50, 0]] })}${P("jake", "stand", 560, 1650, 1.35, { face: "shock", act: [[0, "stand"], [.3, "scared"]], move: [[.2, 0, 0], [.6, 0, 30]] })}${P("mia", "stand", 860, 1620, 1.3, { face: "shock", act: [[0, { head: 0 }], [.4, { head: -18, armL: 30, foreL: -120 }]], move: [[.2, 0, 0], [.6, 40, 0]] })}</g>${vig(.8)}${pow(lt, .25, "AAAH!", 760, 520, "#ff5a4a", 8)}`;
S.windowsRun = (lt) => {
  let out = ""; const r = rng(21);
  for (let i = 0; i < 6; i++) { const sp = 700 + r() * 500, x = -300 + ((i * 260 + (i % 2) * 130) % 1700) - 600, y = 1000 + r() * 30;
    out += `<g opacity=".95">${P({ skin: "#4a4f6e", hair: "#2a2d44", shirt: ["#6a5a8a", "#4f6e8a", "#8a5a5a"][i % 3], pants: "#2a2d44", shoes: "#1a1b28" }, "run", x, y, .62, { face: "scared", move: [[0, 0, 0], [3, sp * 3, 0]] })}</g>`; }
  return `<g transform="${pushIn(lt, 540, 800, .035)}">${storefront(lt, { outside: out })}</g>${vig(.8)}`;
};
S.glassSlam = (lt) => {
  const hit = lt > .35, k = hit ? easeOut((lt - .35) / .15) : 0;
  const z = `<g transform="translate(560 ${1180 + (1 - k) * 60}) scale(${.95 + k * .25})">${person("z1", { armL: 150, foreL: 15, armR: 150, foreR: 15, face: "zombie", mouth: "talk", head: -4 })}</g>`;
  let g = `<g transform="${shake(lt, .35, .7, 16)} ${pushIn(lt, 540, 800, .05, 1.15)}">${storefront(lt, { outside: hit ? z : "" })}`;
  if (hit) for (const [x, y] of [[420, 520], [700, 540]]) g += `<path d="M${x - 40},${y + 20} Q${x - 20},${y - 50} ${x + 10},${y - 10} Q${x + 40},${y - 50} ${x + 50},${y + 30} Q${x + 10},${y + 70} ${x - 40},${y + 20} Z" fill="#9fb58e" opacity=".5"/>`;
  return g + `</g>${vig(.85)}` + (hit ? pow(lt, .38, "BAM!", 760, 420, "#f4f4f0", -10) : "");
};
S.miaLock = (lt) => {
  const k = ease((lt - .4) / .4);
  let g = `<g transform="${pushIn(lt, 540, 900, .04, 1.3)}">${storefront(lt, { locked: lt > .7, outside: horde(lt, 3, { scale: .85, seed: 3 }) })}`;
  g += P("mia", "stand", 420, 1940, 1.75, { face: "angry", head: -6, move: [[0, -180, 0], [.4, 0, 0]], act: [[0, "run"], [.4, { armR: 95, foreR: 20, armL: 20, foreL: -60 }], [.8, { armR: 105, foreR: -10, armL: 20, foreL: -60 }]] });
  g += `<rect x="620" y="${880 - 40 * k}" width="90" height="38" rx="8" fill="#c9a24a" stroke="#170a0b" stroke-width="5"/>`;
  return g + `</g>${vig(.8)}` + pow(lt, .75, "CLICK", 760, 640, "#ffd34d", -6);
};
S.jakeCart = (lt) => {
  let g = `<g transform="${pushIn(lt, 540, 1100, .03, 1.15)}">${store({ seed: 7 })}${cart(700, 1700, 1.15)}`;
  g += P("jake", "push", 330, 1720, 1.35, { face: "happy", talk: [1.6, 4.2], move: [[0, -160, 0], [1.2, 0, 0]], act: [[0, { armR: 70, foreR: 20 }], [1.5, "cheer"]] });
  g += P("you", "stand", 980, 1760, 1.2, { face: "smug", act: [[0, "stand"], [2.2, "shrug"]] }) + `</g>${vig(.7)}`;
  return g + pop(lt, 1.5, bubble(80, 300, 700, ["Relax! We've got food", "for a hundred years!"], 330, 640), 430, 420);
};
S.powerCut = (lt) => {
  const off = lt > .55, flick = !off && Math.floor(lt * 20) % 3 === 0;
  let g = `<g transform="${pushIn(lt, 540, 1100, .03)}">${store({ seed: 9, lightsOff: off || flick })}${P("you", "stand", 300, 1600, 1.1, { face: "shock", act: [[0, "stand"], [.6, "scared"]] })}${P("jake", "stand", 560, 1630, 1.15, { face: "shock", act: [[0, { head: -10 }], [.6, "scared"]] })}${P("mia", "stand", 820, 1600, 1.1, { face: "scared", act: [[0, { head: -12 }], [.7, { head: 10, armL: 30, foreL: -110 }]] })}</g>`;
  g += dark(off ? .82 : flick ? .5 : 0) + vig(.9);
  return g + tag(70, 140, "NIGHT 1");
};
S.emergency = (lt) => {
  const pulse = .7 + .3 * Math.sin(lt * 5);
  let g = `<g transform="${pushIn(lt, 540, 1000, .03, 1.2)}">${store({ seed: 9, lightsOff: true })}${P("you", "stand", 300, 1640, 1.15, { face: "scared", act: [[0, "stand"], [.5, "crouch"], [1.6, { head: 14 }]] })}${P("jake", "stand", 560, 1660, 1.2, { face: "scared", act: [[0, "stand"], [.7, "crouch"], [1.8, { head: -14 }]] })}${P("mia", "stand", 820, 1640, 1.15, { face: "sad", act: [[0, "stand"], [.6, "crouch"], [1.5, { armR: 95, foreR: 0 }]] })}</g>`;
  g += dark(.74) + `<rect width="${W}" height="${H}" fill="url(#red)" opacity="${pulse.toFixed(2)}" style="mix-blend-mode:screen"/>`;
  g += `<g stroke="#170a0b" stroke-width="5"><rect x="470" y="80" width="140" height="56" rx="8" fill="#3a3d42"/><rect x="490" y="92" width="100" height="32" rx="6" fill="#ff3a2a" opacity="${pulse}"/></g>`;
  return g + vig(.9);
};
S.glassHorde = (lt) => `<g transform="${pushIn(lt, 540, 900, .035, 1.0)}">${storefront(lt, { locked: true, outside: horde(lt, 9, { scale: .78 }) })}</g>${dark(.18)}${P("you", "stand", 200, 1960, 1.6, { face: "scared", head: 10, move: [[0, 60, -40], [1.8, 0, 0]], act: [[0, "stand"], [1.2, "scared"]] })}${vig(.9)}`;
S.hordeStare = (lt) => `<g transform="${pushIn(lt, 540, 900, .05, 1.55)}">${storefront(lt, { locked: true, outside: horde(lt, 7, { scale: 1.05, seed: 13 }) })}</g>${dark(.15)}${vig(1)}`;
S.stink = (lt) => {
  let g = `<g transform="${pushIn(lt, 540, 1100, .03, 1.1)}">${store({ seed: 11, sign: "DAIRY · MEAT" })}`;
  g += `<g stroke="#170a0b" stroke-width="6"><rect x="60" y="560" width="960" height="560" rx="10" fill="#c9d6de"/><rect x="90" y="590" width="900" height="500" fill="#7f8f9a" opacity=".55"/></g>`;
  for (let i = 0; i < 7; i++) g += `<g stroke="#170a0b" stroke-width="4"><rect x="${110 + i * 125}" y="${900 + (i % 2) * 40}" width="100" height="70" rx="10" fill="#c45a5a"/><rect x="${118 + i * 125}" y="${910 + (i % 2) * 40}" width="40" height="22" rx="6" fill="#f4efe2"/></g>`;
  for (let i = 0; i < 5; i++) { const x = 180 + i * 180, ph = (lt * .8 + i * .2) % 1; g += `<path d="M${x},${880 - ph * 200} q20,-30 0,-60 q-20,-30 0,-60" fill="none" stroke="#7fae4a" stroke-width="10" stroke-linecap="round" opacity="${(1 - ph).toFixed(2)}"/>`; }
  g += P("jake", "stand", 350, 1720, 1.3, { face: "sad", act: [[0, "stand"], [.5, "noseHold"]], move: [[.4, 0, 0], [1.2, -60, 0]] }) + P("mia", "stand", 760, 1700, 1.25, { face: "angry", act: [[0, "stand"], [1.4, "point"]] }) + `</g>${vig(.7)}`;
  return g + tag(70, 140, "DAY 3");
};
S.stack = (lt) => {
  let g = `<g transform="${pushIn(lt, 540, 1200, .03, 1.1)}">${store({ seed: 12, sign: "BACK DOOR", empty: .4 })}`;
  g += `<g stroke="#170a0b" stroke-width="6"><rect x="640" y="620" width="340" height="540" fill="#6e5a46"/><rect x="660" y="640" width="300" height="520" fill="#4a3a2c"/><rect x="900" y="880" width="30" height="40" rx="6" fill="#c9a24a"/></g>`;
  const n = Math.floor(clamp(lt / 3.6, 0, 1) * 15);
  for (let i = 0; i < n; i++) g += can(150 + (i % 5) * 64, 1520 - Math.floor(i / 5) * 76, GOODS[i % 6]);
  g += `<g stroke="#170a0b" stroke-width="5"><rect x="520" y="1440" width="110" height="150" rx="12" fill="#9fd0e8" fill-opacity=".85"/><rect x="545" y="1410" width="60" height="40" fill="#2f78c4"/><rect x="660" y="1470" width="150" height="120" rx="20" fill="#f4efe2"/><text x="735" y="1545" text-anchor="middle" font-family="${FONT}" font-size="32" fill="#7a2018" stroke="none">RICE</text></g>`;
  g += P("mia", "stand", 860, 1760, 1.2, { face: "smug", act: [[0, "stand"], [.4, "point"], [2.4, "think"]] }, true) + P("you", "holdBoth", 420, 1800, 1.25, { face: "neutral", hold: can(-28, -320, "#d84a33"), move: [[0, 160, 0], [1.4, 0, 0], [2.4, 0, 0], [3.4, 120, 0]] }) + `</g>${vig(.7)}`;
  return g;
};
S.chips = (lt) => {
  const bag = `<g transform="translate(70 -360) rotate(${lt > 1.2 ? -20 : 0})"><path d="M-50,-90 L50,-90 L60,60 L-60,60 Z" fill="#f2b632" stroke="#170a0b" stroke-width="6"/><text x="0" y="-10" text-anchor="middle" font-family="${FONT}" font-size="30" fill="#c22a20">CHIPS</text></g>`;
  let g = `<g transform="${shake(lt, 1.2, 1.5, 6)} ${pushIn(lt, 540, 1100, .04, 1.25)}">${store({ seed: 14, lightsOff: true })}${dark(.55)}${P("jake", "hold", 540, 2050, 1.55, { face: lt > 1.2 ? "happy" : "neutral", act: [[0, { armR: 25, foreR: -95, armL: 7, foreL: 4 }], [1.1, { armR: 30, foreR: -110, armL: 30, foreL: -110 }], [1.6, { armR: 25, foreR: -95, armL: 7, foreL: 4, head: 14 }]] })}<g transform="translate(560 1520) scale(1.6)">${bag}</g></g>${vig(.9)}`;
  return g + tag(70, 140, "DAY 7") + pow(lt, 1.2, "CRUNCH!", 600, 520, "#ffd34d", -6);
};
S.headsTurn = (lt) => `<g transform="${pushIn(lt, 540, 900, .06, 1.35)}">${storefront(lt, { locked: true, outside: horde(lt, 8, { scale: .95, seed: 15, turn: lt < .4 ? 1 : -1 }) })}</g>${dark(.15)}${vig(1)}${lt > .4 ? `<rect width="${W}" height="${H}" fill="#fff" opacity="${clamp(1 - (lt - .4) / .12, 0, 1) * .5}"/>` : ""}`;
S.crack = (lt) => `<g transform="${shake(lt, .1, .4, 6)} ${pushIn(lt, 540, 800, .035)}">${storefront(lt, { locked: true, crack: easeOut(lt / 2.2), outside: horde(lt, 8, { scale: .82, seed: 16 }) })}</g>${dark(.15)}${vig(.9)}${tag(70, 140, "DAY 12")}`;
S.crackClose = (lt) => `<g transform="${pushIn(lt, 660, 760, .05, 2.4)}">${storefront(lt, { locked: true, crack: 1, outside: horde(lt, 8, { scale: .82, seed: 16 }) })}</g>${dark(.15)}${vig(1)}`;
S.miaRoof = (lt) => `<g transform="${pushIn(lt, 540, 1000, .035, 1.25)}">${store({ seed: 17, lightsOff: true })}${dark(.5)}${P("mia", "stand", 420, 1780, 1.4, { face: "angry", act: [[0, "stand"], [.4, "pointUp"], [2.2, "point"]] })}${P("you", "stand", 820, 1760, 1.3, { face: "scared", act: [[0, { head: -12 }], [1.5, { head: 6, face: "angry" }]], move: [[1.2, 0, 0], [2.2, -60, 0]] })}</g>${vig(.9)}`;
S.ladder = (lt) => {
  let g = `<g transform="${pushIn(lt, 540, 1000, .03)}"><rect width="${W}" height="${H}" fill="#2a2420"/>`;
  for (let i = 0; i < 6; i++) g += `<rect x="${80 + (i % 3) * 320}" y="${300 + Math.floor(i / 3) * 420}" width="260" height="360" fill="#6e5a46" stroke="#170a0b" stroke-width="6"/>`;
  g += `<g stroke="#170a0b" stroke-width="8"><path d="M430,300 L470,1700 M650,300 L690,1700" fill="none" stroke="#c9ced6" stroke-width="22"/>`;
  for (let y = 380; y < 1700; y += 120) g += `<path d="M${430 + (y - 300) / 35},${y} L${650 + (y - 300) / 35},${y}" stroke="#c9ced6" stroke-width="18"/>`;
  g += `</g><rect x="420" y="160" width="300" height="150" fill="#3a3d42" stroke="#170a0b" stroke-width="6"/><rect x="${450 + ease((lt - 1.8) / .4) * 160}" y="220" width="70" height="30" fill="#c9a24a" stroke="#170a0b" stroke-width="5"/>`;
  g += P("you", "pointUp", 560, 1500 - lt * 140, 1.0, { face: "angry", act: [[0, { armL: 160, foreL: 5, armR: 120, foreR: 20, legL: 20, legR: -10 }], [.5, { armL: 120, foreL: 20, armR: 160, foreR: 5, legL: -10, legR: 20 }], [1, { armL: 160, foreL: 5, armR: 120, foreR: 20, legL: 20, legR: -10 }], [1.5, { armL: 120, foreL: 20, armR: 160, foreR: 5, legL: -10, legR: 20 }], [2, { armL: 160, foreL: 5, armR: 120, foreR: 20, legL: 20, legR: -10 }]] }) + `</g>${dark(.3)}${vig(.9)}`;
  return g + pow(lt, 2.2, "CLANK", 760, 520, "#f4f4f0");
};
S.painting = (lt) => {
  let g = `<g transform="${pushIn(lt, 540, 1300, .03, 1.15)}">${city(lt)}`;
  g += `<path d="M180,1500 L${180 + 600 * ease(lt / 2.4)},1520" stroke="#f4f4f0" stroke-width="44" stroke-linecap="round"/>`;
  g += P("jake", "paint", 640, 1720, 1.25, { face: "happy", move: [[0, -300, 0], [2.4, 0, 0]], act: [[0, "paint"], [.6, { armR: 55, foreR: 25 }], [1.2, "paint"], [1.8, { armR: 55, foreR: 25 }]] }) + `<g stroke="#170a0b" stroke-width="5"><rect x="780" y="1620" width="90" height="100" rx="8" fill="#c9ced6"/><path d="M790,1640 L860,1640" stroke="#f4f4f0" stroke-width="14"/></g>`;
  g += P("you", "stand", 220, 1700, 1.1, { face: "neutral", act: [[0, "stand"], [1.2, "think"]] }) + P("mia", "stand", 400, 1690, 1.05, { face: "smug", act: [[0, "stand"], [1.6, { head: 12, armR: 30, foreR: -140 }]] }) + `</g>${vig(.8)}`;
  return g;
};
S.listen = (lt) => {
  let g = `<g transform="${pushIn(lt, 540, 900, .03, 1.1)}">${city(lt)}${P("you", "stand", 280, 1760, 1.3, { face: "shock", act: [[0, { head: 6 }], [.8, { head: -16 }], [1.8, "pointUp"]] })}${P("jake", "stand", 560, 1790, 1.35, { face: "happy", act: [[0, { head: 6 }], [1.2, { head: -12 }], [2.2, "cheer"]] })}${P("mia", "stand", 830, 1760, 1.3, { face: "shock", act: [[0, { head: 8 }], [.6, { head: -18, armL: 30, foreL: -130 }]] })}</g>${vig(.8)}`;
  g += tag(70, 140, "DAY 15");
  if (lt > 1.6) { const k = (lt * 3) % 1; g += `<text x="540" y="560" text-anchor="middle" font-family="${FONT}" font-size="${80 + k * 20}" fill="#f4f4f0" stroke="#170a0b" stroke-width="12" paint-order="stroke" opacity="${(.6 + .4 * (1 - k)).toFixed(2)}">WHUP WHUP</text>`; }
  return g;
};
S.heliPass = (lt) => {
  const x = -300 + lt * 330, y = 520 - Math.sin(clamp(lt / 5, 0, 1) * Math.PI) * 120;
  let g = `<g transform="${pushIn(lt, 540, 1000, .02, 1.05)}">${city(lt)}${heli(x, y, 1.1, lt)}`;
  g += P("you", "stand", 260, 1760, 1.25, { face: "happy", act: [[0, "stand"], [.4, "wave"], [.9, { armR: 110, foreR: 50 }], [1.4, "wave"]] }) + P("jake", "stand", 540, 1790, 1.3, { face: "happy", act: [[0, "stand"], [.5, "cheer"]], move: [[.5, 0, 0], [.8, 0, -40], [1.1, 0, 0]] }) + P("mia", "stand", 820, 1760, 1.25, { face: "happy", act: [[0, "stand"], [.6, "wave"], [3.0, "shrug"]] }) + `</g>${vig(.8)}`;
  if (lt > 3) g += pop(lt, 3, bubble(560, 760, 460, ["Wait... where", "are you going?!"], 820, 1080), 790, 860);
  return g;
};
S.reveal = (lt) => {   // from above: the roof, the message painted huge
  let g = `<g transform="${pushIn(lt, 540, 900, .05, 1.0)}"><rect width="${W}" height="${H}" fill="#5d5f63"/>`;
  const r = rng(31); for (let i = 0; i < 60; i++) g += `<circle cx="${(r() * W).toFixed(0)}" cy="${(r() * H).toFixed(0)}" r="${(4 + r() * 10).toFixed(0)}" fill="#4f5155"/>`;
  g += `<rect x="40" y="40" width="1000" height="1840" fill="none" stroke="#7a7d82" stroke-width="40"/>`;
  g += `<text x="540" y="1060" text-anchor="middle" font-family="${FONT}" font-size="300" fill="#f4f4f0" transform="rotate(-6 540 960)">HELLO</text>`;
  g += P("jake", "stand", 250, 1500, .5, { face: "happy", act: [[0, "stand"], [.4, "wave"]] }) + P("you", "stand", 160, 1480, .48, { act: [[0, "stand"], [1.2, "shrug"]] }) + P("mia", "stand", 340, 1480, .48, { face: "shock", act: [[0, "stand"], [.9, "scared"]] });
  return g + `</g>${vig(.7)}`;
};
S.jakeProud = (lt) => `<g transform="${pushIn(lt, 540, 700, .05, 2.3)}">${city(lt)}${P("jake", "stand", 540, 1500, 1.3, { face: "happy", act: [[0, "stand"], [.3, "wave"], [.9, { armR: 30, foreR: -150, armL: 30, foreL: -150 }]] })}</g>${vig(.8)}`;
S.helpHello = (lt) => {
  let g = `<g transform="${pushIn(lt, 540, 900, .03, 1.1)}">${city(lt)}${heli(1400 - lt * 260, 360, .7, lt, false)}`;
  g += P("you", "stand", 260, 1760, 1.2, { face: "angry", act: [[0, "stand"], [1.0, "shrug"]] }) + P("mia", "stand", 820, 1760, 1.2, { face: "angry", act: [[0, "stand"], [1.4, { armL: 40, foreL: -150, head: 10 }]] }) + P("jake", "wave", 540, 1790, 1.3, { face: "happy", act: [[0, "wave"], [.5, { armR: 110, foreR: 50 }], [1, "wave"], [1.5, { armR: 110, foreR: 50 }], [2, "wave"]] }) + `</g>${vig(.8)}`;
  g += `<g transform="translate(540 520) rotate(-4)"><text text-anchor="middle" font-family="${FONT}" font-size="150" fill="#f4f4f0" stroke="#170a0b" stroke-width="16" paint-order="stroke">HELP</text>`;
  g += lt > 1.0 ? `<path d="M-200,-60 L200,10" stroke="#c22a20" stroke-width="22" stroke-linecap="round"/>` : "";
  g += `</g>` + pop(lt, 1.8, `<text x="540" y="760" text-anchor="middle" font-family="${FONT}" font-size="170" fill="#ffd34d" stroke="#170a0b" stroke-width="18" paint-order="stroke" transform="rotate(3 540 700)">HELLO</text>`, 540, 700);
  return g;
};

S.heliFly = S.heliPass;   // the rescue helicopter, drawn in 2D
