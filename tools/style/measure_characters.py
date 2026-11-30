"""Characters of a reference video, frame by frame (30 fps): round white heads with a dark outline are found, then
for each head: its size, the outline's thickness at the top, sides and chin, the skin and outline colours, how tall
the whole figure is in heads (only figures seen from head to feet), and the eyes' darkness over time (blinks:
the eye area gets lighter for 1-8 frames when the lids close)."""
import math

import cv2
import numpy as np

from common import frames, stats

W, H = 540, 960
ANGLES = np.linspace(0, 2 * math.pi, 24, endpoint=False)


def _dark(hsv):
    return hsv[:, :, 2] < 80


def _ring_dark(dark, cx, cy, r):
    """Share of the 24 directions where the ring just outside the head is dark (the ink outline)."""
    hit = 0
    for a in ANGLES:
        for f in (1.04, 1.1, 1.17):
            x, y = int(cx + math.cos(a) * r * f), int(cy + math.sin(a) * r * f)
            if 0 <= x < W and 0 <= y < H and dark[y, x]:
                hit += 1
                break
    return hit / len(ANGLES)


def _thickness(dark, cx, cy, r, ang):
    """Length of the dark run going out from the head's edge in one direction, in pixels (None when it does not
    end within 0.25 r: it ran into a body outline or a dark background)."""
    dx, dy = math.cos(ang), math.sin(ang)
    k, run, started = r * 0.85, 0, False
    while k < r * 1.35:
        x, y = int(round(cx + dx * k)), int(round(cy + dy * k))
        if not (0 <= x < W and 0 <= y < H):
            return None
        if dark[y, x]:
            started, run = True, run + 1
            if run > r * 0.25:
                return None
        elif started:
            return run
        k += 1
    return None


def heads(img):
    """[{cx, cy, r}] for each round pale head with a dark ink outline in a W x H frame: circles found on the edges
    (hair and hats hide part of the outline, lamps tint the skin), kept when the inside is pale and mostly light
    (eyes, mouth and glasses are dark) and the ring around it is ink. Circles under 14 px are skipped: caption
    letters like "o" and "e" have the same look."""
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    dark = _dark(hsv)
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    cs = cv2.HoughCircles(g, cv2.HOUGH_GRADIENT_ALT, dp=1.5, minDist=20, param1=150, param2=0.75, minRadius=14,
                          maxRadius=int(W * 0.48))
    found = []
    if cs is None:
        return found, hsv, dark
    V, S = hsv[:, :, 2], hsv[:, :, 1]
    for cx, cy, r in cs[0]:
        x0, x1, y0, y1 = int(max(cx - 1.2 * r, 0)), int(min(cx + 1.2 * r, W)), int(max(cy - 1.2 * r, 0)), int(min(cy + 1.2 * r, H))
        yy, xx = np.ogrid[y0:y1, x0:x1]
        d2 = (xx - cx) ** 2 + (yy - cy) ** 2
        disk, ring = d2 < (0.8 * r) ** 2, (d2 < (1.15 * r) ** 2) & (d2 > r * r)
        v, s = V[y0:y1, x0:x1], S[y0:y1, x0:x1]
        if not disk.any() or not ring.any():
            continue
        if np.median(v[disk]) > 150 and np.median(s[disk]) < 95 and (v[disk] < 80).mean() < 0.45 and (v[ring] < 90).mean() > 0.4:
            found.append({"cx": float(cx), "cy": float(cy), "r": float(r)})
    return found, hsv, dark


def _figure(labels, lstats, dark, h):
    """How tall the figure is in heads: the dark ink (outline, stick legs) joined to the head's outline, from the
    top of the head to its lowest point; None unless the whole figure is in the frame."""
    cx, cy, r = h["cx"], h["cy"], h["r"]
    votes = {}
    for a in ANGLES:
        for f in (1.04, 1.1, 1.17):
            x, y = int(cx + math.cos(a) * r * f), int(cy + math.sin(a) * r * f)
            if 0 <= x < W and 0 <= y < H and dark[y, x]:
                votes[labels[y, x]] = votes.get(labels[y, x], 0) + 1
                break
    if not votes:
        return None
    lab = max(votes, key=votes.get)
    x0, y0, w, hh, _ = lstats[lab]
    bottom = y0 + hh
    if bottom >= H - 3 or w > 6 * r or cy - r < 2:
        return None
    tall = (bottom - (cy - r)) / (2 * r)
    return tall if 1.4 <= tall <= 6 else None


def measure(path):
    sizes, tall, thick, skin, ink, per_frame = [], [], {"top": [], "side": [], "chin": []}, [], [], []
    tracks = []                                     # [{cx, cy, r, last, eyes: [(frame, value)]}]
    for i, t, img in frames(path, (W, H)):
        found, hsv, dark = heads(img)
        per_frame.append(len(found))
        if not found:
            continue
        labels, lstats = None, None
        for h in found:
            cx, cy, r = h["cx"], h["cy"], h["r"]
            sizes.append(2 * r / H)
            for key, angs in (("top", [-math.pi / 2]), ("side", [0, math.pi]), ("chin", [math.pi / 2 - 0.35, math.pi / 2 + 0.35])):
                for a in angs:
                    k = _thickness(dark, cx, cy, r, a)
                    if k is not None:
                        thick[key].append(k / (2 * r))
            if r >= 18:                                         # colours and eyes only on heads big enough
                yy, xx = np.ogrid[:H, :W]
                disk = (xx - cx) ** 2 + (yy - cy) ** 2 < (0.7 * r) ** 2
                inner = disk & ~dark
                if inner.sum() > 30:
                    skin.append(np.median(img[inner], axis=0).tolist())
                ring = ((xx - cx) ** 2 + (yy - cy) ** 2 < (1.12 * r) ** 2) & ((xx - cx) ** 2 + (yy - cy) ** 2 > (0.98 * r) ** 2) & dark
                if ring.sum() > 20:
                    ink.append(np.median(img[ring], axis=0).tolist())
                y0, y1, x0, x1 = int(cy - 0.15 * r), int(cy + 0.2 * r), int(cx - 0.6 * r), int(cx + 0.6 * r)
                eye = float(dark[max(y0, 0):max(y1, 0), max(x0, 0):max(x1, 0)].mean()) if y1 > y0 and x1 > x0 else None
                if eye is not None:
                    tr = next((q for q in tracks if i - q["last"] <= 2 and math.hypot(q["cx"] - cx, q["cy"] - cy) < 0.5 * r
                               and abs(q["r"] - r) < 0.25 * r), None)
                    if tr is None:
                        tr = {"eyes": []}
                        tracks.append(tr)
                    tr.update(cx=cx, cy=cy, r=r, last=i)
                    tr["eyes"].append((i, eye))
            if labels is None:
                n, labels, lstats, _ = cv2.connectedComponentsWithStats(dark.astype(np.uint8), connectivity=8)
            ft = _figure(labels, lstats, dark, h)
            if ft is not None:
                tall.append(ft)
        tracks = [q for q in tracks if i - q["last"] <= 60 or len(q["eyes"]) >= 45]
    blinks, gaps, blink_tracks = [], [], 0
    for q in tracks:
        e = q["eyes"]
        if len(e) < 45:
            continue
        v = np.array([x for _, x in e])
        if np.median(v) < 0.03:
            continue
        blink_tracks += 1
        roll = np.array([np.median(v[max(0, k - 15):k + 16]) for k in range(len(v))])   # eyes open, around now
        low = v < 0.5 * roll
        k, last = 0, None
        while k < len(v):
            if low[k]:
                j = k
                while j + 1 < len(v) and low[j + 1]:
                    j += 1
                before, after = v[max(0, k - 3):k], v[j + 1:j + 4]
                steady = len(before) == 3 and len(after) == 3 and before.min() >= 0.8 * roll[k] and after.min() >= 0.8 * roll[j]
                # 2-6 frames in a row, eyes open just before and after: a blink, not the head turning away
                if 2 <= j - k + 1 <= 6 and e[j][0] - e[k][0] == j - k and steady:
                    blinks.append(j - k + 1)
                    if last is not None:
                        gaps.append((e[k][0] - last) / 30)
                    last = e[k][0]
                k = j + 1
            else:
                k += 1
    seconds = len(per_frame) / 30
    tracked = sum(len(q["eyes"]) for q in tracks if len(q["eyes"]) >= 45) / 30
    return {
        "frames": len(per_frame),
        "heads_per_frame": stats(per_frame),
        "head_height_share": stats(sizes),
        "figure_height_heads": stats(tall),
        "outline_top": stats(thick["top"]), "outline_side": stats(thick["side"]), "outline_chin": stats(thick["chin"]),
        "skin_bgr": np.median(skin, axis=0).tolist() if skin else None,
        "ink_bgr": np.median(ink, axis=0).tolist() if ink else None,
        "blink_frames": stats(blinks),
        "blink_gap_seconds": stats(gaps),
        "blinks_per_head_minute": len(blinks) / tracked * 60 if tracked else None,
        "tracked_head_seconds": tracked, "seconds": seconds,
    }


if __name__ == "__main__":
    import json
    import sys
    print(json.dumps(measure(sys.argv[1]), indent=1))
