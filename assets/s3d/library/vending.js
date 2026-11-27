// Snack Vending Machine (h: 1.9m)
const root = K.group(0, 0, 0);

// --- NON-SHELL CABINET FRAME & INTERIOR ---
// Base Frame & Adjustable Feet
K.box(1.04, 0.08, 0.74, "#141416", 0, 0.04, 0, { parent: root, tex: "metal", rough: 0.8 });
[-0.46, 0.46].forEach(x => {
  [-0.30, 0.30].forEach(z => {
    K.cyl(0.04, 0.04, "#333333", x, -0.02, z, { parent: root, tex: "metal" });
  });
});

// Outer Cabinet Shell (Back, Sides, Top, Bottom Floor)
K.box(1.0, 1.76, 0.04, "#d81b1b", 0, 0.96, -0.35, { parent: root, tex: "paint" }); // Back wall outer
K.box(0.04, 1.76, 0.70, "#e52424", -0.48, 0.96, 0, { parent: root, tex: "paint" }); // Left outer side
K.box(0.04, 1.76, 0.70, "#e52424", 0.48, 0.96, 0, { parent: root, tex: "paint" }); // Right outer side
K.box(1.0, 0.04, 0.70, "#d81b1b", 0, 1.84, 0, { parent: root, tex: "paint" }); // Top roof panel
K.box(0.92, 0.02, 0.66, "#222226", 0, 0.09, 0, { parent: root, tex: "metal" }); // Interior bottom floor

// Cabinet Side Seam Details & Corner Reinforcements
K.panel(0.02, 1.70, "#b01212", -0.495, 0.96, 0, { parent: root, tex: "paint" });
K.panel(0.02, 1.70, "#b01212", 0.495, 0.96, 0, { parent: root, tex: "paint" });
K.rivets(0.02, 1.70, 8, 2, "#888888", -0.496, 0.96, 0, { parent: root, axis: "y" });
K.rivets(0.02, 1.70, 8, 2, "#888888", 0.496, 0.96, 0, { parent: root, axis: "y" });

// Interior Back Wall & Vertical Support Rails
K.box(0.66, 1.52, 0.01, "#18181c", -0.15, 1.00, -0.32, { parent: root, tex: "metal" });
K.box(0.025, 1.48, 0.02, "#3a3a40", -0.45, 1.00, -0.30, { parent: root, tex: "metal" });
K.box(0.025, 1.48, 0.02, "#3a3a40", 0.15, 1.00, -0.30, { parent: root, tex: "metal" });

// Vertical Interior LED Light Strips (Glow effect inside display area)
K.box(0.015, 1.40, 0.015, "#ffffff", -0.46, 1.00, 0.28, { parent: root, glow: 0.9, tex: "glass" });
K.box(0.015, 1.40, 0.015, "#ffffff", 0.16, 1.00, 0.28, { parent: root, glow: 0.9, tex: "glass" });
K.light(-0.15, 1.40, 0.10, "#fff5cc", 1.2, 2.5, { parent: root });

// Interior Delivery Chute Sloped Ramp (behind flap space)
K.box(0.64, 0.02, 0.42, "#2a2a30", -0.15, 0.20, 0.02, { parent: root, rx: -0.32, tex: "metal", rough: 0.4 });
K.box(0.64, 0.26, 0.02, "#121214", -0.15, 0.24, -0.18, { parent: root, tex: "metal" });

// --- 5 INTERIOR SHELVES & SPIRALS & SNACKS ---
const shelfY = [1.54, 1.28, 1.02, 0.76, 0.50];
const colX = [-0.375, -0.225, -0.075, 0.075];

const snackData = [
  { name: "CHIPS", col: "#ff2233", labelCol: "#ffff00" },
  { name: "PUFFS", col: "#ff9900", labelCol: "#ffffff" },
  { name: "NUTS",  col: "#00cc66", labelCol: "#ffffff" },
  { name: "BAR",   col: "#9933ff", labelCol: "#ffcc00" },
  { name: "GUM",   col: "#00cccc", labelCol: "#ffffff" },
  { name: "POPO",  col: "#ff33aa", labelCol: "#ffff00" },
  { name: "NACHO", col: "#ffcc00", labelCol: "#cc0000" },
  { name: "CRUNCH",col: "#2277ff", labelCol: "#ffffff" }
];

shelfY.forEach((y, rowIdx) => {
  // Metal Shelf Tray
  K.box(0.64, 0.02, 0.52, "#b0b4b8", -0.15, y, -0.02, { parent: root, tex: "metal", metal: 0.8, rough: 0.2 });
  // Front Price/Selection Strip
  K.box(0.64, 0.035, 0.01, "#1a1a1c", -0.15, y - 0.005, 0.245, { parent: root, tex: "plastic" });

  const rowChar = String.fromCharCode(65 + rowIdx); // A, B, C, D, E

  colX.forEach((x, colIdx) => {
    // Price tag label under spiral
    K.label(`${rowChar}${colIdx + 1}`, 0.06, 0.022, "#ffffff", "#cc0000", x, y - 0.005, 0.252, { parent: root });

    // Metal Spiral Wire Coil
    K.helix(0.042, 0.004, 0.44, 7, "#e0e4e8", x, y + 0.055, 0.01, { parent: root, axis: "z", metal: 0.95, rough: 0.1 });

    // Skip placing normal bag at the stuck location (Row 2, Col 1 -> Row 'C', Col 2)
    const isStuckLocation = (rowIdx === 2 && colIdx === 1);

    if (!isStuckLocation) {
      // 2 snack bags in depth per spiral coil
      [-0.10, 0.06].forEach(z => {
        const itemIdx = (rowIdx * 3 + colIdx + (z > 0 ? 1 : 0)) % snackData.length;
        const item = snackData[itemIdx];
        const bagBox = K.box(0.085, 0.12, 0.035, item.col, x, y + 0.085, z, { parent: root, rx: 0.08, tex: "plastic" });
        K.label(item.name, 0.07, 0.028, item.labelCol, item.col, x, y + 0.085, z + 0.018, { parent: root });
        // Crimped top seal detail
        K.torus(0.018, 0.003, "#ffffff", x, y + 0.14, z, { parent: root, rx: 1.57 });
      });
    }
  });
});

// --- THE STUCK CHIP BAG (NAMED MOVING PART: "bag") ---
// Hanging precariously off row 2, col 1 spiral front tip
const stuckBag = K.group(-0.225, 0.96, 0.23, { parent: root, name: "bag", rx: 0.38, rz: -0.42, ry: 0.18 });
K.box(0.095, 0.145, 0.038, "#ff0033", 0, 0, 0, { parent: stuckBag, tex: "plastic" });
K.box(0.098, 0.012, 0.008, "#dd0022", 0, 0.075, 0, { parent: stuckBag, tex: "metal" });
K.box(0.098, 0.012, 0.008, "#dd0022", 0, -0.075, 0, { parent: stuckBag, tex: "metal" });
K.label("HOT CHIPS", 0.08, 0.035, "#ffff00", "#d60000", 0, 0.012, 0.02, { parent: stuckBag });
K.sphere(0.018, "#ffcc00", 0, -0.03, 0.02, { parent: stuckBag });

// --- OUTER SHELL (FRONT CASING / DOOR COMPONENTS) ---
// 1. Front Outer Red Bezel Frame
K.box(1.0, 0.12, 0.04, "#cc1616", 0, 1.78, 0.34, { parent: root, shell: true, tex: "paint" }); // Top header bezel
K.box(1.0, 0.10, 0.04, "#cc1616", 0, 0.07, 0.34, { parent: root, shell: true, tex: "paint" }); // Bottom bezel
K.box(0.05, 1.77, 0.04, "#cc1616", -0.475, 0.945, 0.34, { parent: root, shell: true, tex: "paint" }); // Left edge bezel
K.box(0.04, 1.77, 0.04, "#b01212", 0.17, 0.945, 0.34, { parent: root, shell: true, tex: "paint" }); // Center divider
K.box(0.05, 1.77, 0.04, "#cc1616", 0.475, 0.945, 0.34, { parent: root, shell: true, tex: "paint" }); // Right edge bezel

// 2. Clear Glass Front Window over Snack Display
K.glass(0.64, 1.26, 0.015, -0.15, 1.11, 0.34, { parent: root, shell: true });

// 3. Right Side Interface / Control Panel Faceplate
K.panel(0.26, 1.34, "#1c1c20", 0.33, 1.05, 0.345, { parent: root, shell: true, tex: "plastic" });

// Illuminated Brand Header Screen
K.box(0.24, 0.08, 0.02, "#ffcc00", 0.33, 1.64, 0.36, { parent: root, shell: true, glow: 0.6 });
K.label("SNACKS", 0.22, 0.06, "#cc0000", "#ffcc00", 0.33, 1.64, 0.372, { parent: root, shell: true });

// Digital Screen
K.screen(0.22, 0.09, "SELECT A1-E4", "#041824", "#00ffcc", 0.33, 1.50, 0.36, { parent: root, shell: true });

// Keypad Module
K.box(0.22, 0.28, 0.015, "#2a2a30", 0.33, 1.27, 0.36, { parent: root, shell: true, tex: "plastic" });
const keys = ["A", "B", "C", "D", "1", "2", "3", "4", "5", "6", "*", "#"];
for (let r = 0; r < 4; r++) {
  for (let c = 0; c < 3; c++) {
    const kx = 0.27 + c * 0.06;
    const ky = 1.36 - r * 0.06;
    const keyVal = keys[r * 3 + c];
    const isSpecial = keyVal === "*" || keyVal === "#";
    K.box(0.048, 0.045, 0.012, isSpecial ? "#dd2222" : "#e4e8ec", kx, ky, 0.37, { parent: root, shell: true, tex: "plastic" });
    K.label(keyVal, 0.03, 0.03, isSpecial ? "#ffffff" : "#111111", isSpecial ? "#dd2222" : "#e4e8ec", kx, ky, 0.377, { parent: root, shell: true });
  }
}

// Coin Insert & Bill Acceptor
K.box(0.12, 0.10, 0.02, "#242428", 0.33, 1.05, 0.36, { parent: root, shell: true, tex: "metal" });
K.box(0.045, 0.006, 0.008, "#000000", 0.33, 1.075, 0.372, { parent: root, shell: true }); // Slot
K.cyl(0.016, 0.012, "#dd2222", 0.36, 1.03, 0.37, { parent: root, shell: true, rx: 1.57 }); // Return button
K.label("PUSH", 0.025, 0.01, "#ffffff", "#dd2222", 0.36, 1.03, 0.377, { parent: root, shell: true });

K.box(0.18, 0.07, 0.02, "#18181c", 0.33, 0.93, 0.36, { parent: root, shell: true, tex: "plastic" });
K.box(0.12, 0.01, 0.01, "#00ff44", 0.33, 0.93, 0.372, { parent: root, shell: true, glow: 0.8 }); // Green glow slot
K.label("BILL ACCEPTOR", 0.16, 0.018, "#aaaaaa", "#18181c", 0.33, 0.905, 0.372, { parent: root, shell: true });

// Instruction Decal
K.label("INSERT COIN OR BILL", 0.22, 0.035, "#ffffff", "#222228", 0.33, 0.84, 0.36, { parent: root, shell: true });

// 4. Pickup Flap Assembly (Bottom Left Shell)
K.box(0.64, 0.26, 0.02, "#1a1a1e", -0.15, 0.30, 0.345, { parent: root, shell: true, tex: "metal" });
K.box(0.58, 0.20, 0.02, "#2c2d32", -0.15, 0.30, 0.355, { parent: root, shell: true, tex: "metal", rough: 0.3 });
K.label("PUSH FOR SNACKS", 0.36, 0.07, "#ffffff", "#c81414", -0.15, 0.31, 0.367, { parent: root, shell: true });
K.cyl(0.01, 0.48, "#d0d4d8", -0.15, 0.37, 0.37, { parent: root, shell: true, rz: 1.57, metal: 0.9 }); // Grab handle bar

// 5. Bottom Ventilation Grille (Right Bottom Shell)
K.grille(0.24, 0.24, 6, "#141416", 0.33, 0.30, 0.35, { parent: root, shell: true, tex: "metal" });

return root;