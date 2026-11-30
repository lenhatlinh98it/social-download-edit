"""Story video: an animated vertical video from AI pictures, a narration and an optional music bed.

A project is a folder with project.json:
    {
      "title": str,
      "voice": "voice.wav",                 # the whole narration, one file
      "music": "music.wav" | null,          # optional bed, ducked under the voice
      "options": {"captions": true, "musicVolume": 0.22, "musicStart": 0, "width": 1080, "height": 1920,
                  "motion": "dynamic" | "simple"},   # camera shots + effects, or one slow zoom per scene
      "scenes": [{
          "text": "Day one. I was glued to my phone.",   # the narration of this scene (to time the cut)
          "image": "images/clean/003.jpg",                # relative to the project folder
          "title": "100 DAYS TO\\nLEVEL UP MY LIFE",      # optional big text over the scene
          "hud": {"left": "DAY 1", "right": "LV.1", "bar": 0.01},   # optional counter + progress bar
          "pop": "LEVEL UP!",                             # optional burst: flash, shake, popping text
          "transition": "cut" | "whip"                    # how this scene comes in
      }]
    }
Scene timing comes from the narration's word timestamps (Whisper): a scene starts just before its first word.
"""
import difflib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile

import cv2
import numpy as np

import editor

FPS = 30
LEAD = 0.12  # cut a moment before the first word of a scene
WHIP = 0.22


class Cancelled(Exception):
    pass


# ---------- pictures ----------
def read_image(path):
    return cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR)  # unicode-safe


def write_image(path, img):
    ok, buf = cv2.imencode(os.path.splitext(path)[1] or ".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 95])
    if ok:
        buf.tofile(path)


def _found_mark(img):
    """Mask of a bright compact star near the bottom-right corner, or None."""
    h, w = img.shape[:2]
    x0, x1, y0, y1 = int(w * 0.87), int(w * 0.98), int(h * 0.925), int(h * 0.99)
    roi = cv2.cvtColor(img[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY)
    lift = roi.astype(np.int16) - cv2.medianBlur(roi, 41).astype(np.int16)
    n, lab, st, cent = cv2.connectedComponentsWithStats((lift > 10).astype(np.uint8), connectivity=8)
    exp = (0.925 * w - x0, 0.958 * h - y0)
    best, best_d = None, 0.04 * w
    for i in range(1, n):
        bw, bh = st[i, cv2.CC_STAT_WIDTH], st[i, cv2.CC_STAT_HEIGHT]
        if st[i, cv2.CC_STAT_AREA] < 0.0003 * w * w or not 0.6 < bw / max(bh, 1) < 1.6:
            continue
        d = math.hypot(cent[i][0] - exp[0], cent[i][1] - exp[1])
        if d < best_d:
            best, best_d = i, d
    if best is None:
        return None
    m = np.zeros((h, w), np.uint8)
    m[y0:y1, x0:x1][lab == best] = 255
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    return cv2.dilate(m, np.ones((7, 7), np.uint8), iterations=2)


def _star_mask(w, h, spot=None):
    """The corner sparkle of Flow / Gemini 9:16 pictures sits at a fixed spot. `spot` (centre x, centre y, width)
    as shares of the picture; by default the 2K pictures' spot (measured on 21 pictures: centre 0.9261 w, 0.9587 h,
    0.0306 w across)."""
    sx, sy, sw = spot or (0.9261, 0.9587, 0.0306)
    cx, cy, r = sx * w, sy * h, sw * w / 2 * 1.25
    pts = [(cx + (r if k % 2 == 0 else r * 0.38) * math.cos(-math.pi / 2 + k * math.pi / 4),
            cy + (r if k % 2 == 0 else r * 0.38) * math.sin(-math.pi / 2 + k * math.pi / 4)) for k in range(8)]
    m = np.zeros((h, w), np.uint8)
    cv2.fillPoly(m, [np.array(pts, np.int32)], 255, cv2.LINE_AA)
    return cv2.dilate(m, np.ones((5, 5), np.uint8))


# where the sparkle sits on 9:16 pictures: the 2K download (1536x2752), and the 1K one (768x1376, measured on 16
# pictures: centre 0.8737 w, 0.9295 h, 0.0625 w across) - Flow falls back to 1K when the 2K download does not come
STAR_SPOT_2K = (0.9261, 0.9587, 0.0306)
STAR_SPOT_1K = (0.8737, 0.9295, 0.0625)


# 16:9 pictures: the sparkle is a fixed half-transparent white overlay. Its alpha map (measured on 10 pictures, 200x200
# around its centre 2496, 1280 of the 2K 2752x1536 download) is undone, which keeps the drawing under it.
STAR_16X9 = os.path.join(getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__))), "assets",
                         "flow_star_16x9.png")
STAR_16X9_SPOT = (2496 / 2752, 1280 / 1536)


def _remove_marks_16x9(img):
    h, w = img.shape[:2]
    out, found = img, False
    alpha = cv2.imread(STAR_16X9, cv2.IMREAD_GRAYSCALE)
    if alpha is not None:
        k = w / 2752
        if abs(k - 1) > 0.01:
            alpha = cv2.resize(alpha, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
        a = alpha.astype(np.float32) / 255
        S = a.shape[0] // 2
        X, Y = round(STAR_16X9_SPOT[0] * w), round(STAR_16X9_SPOT[1] * h)
        if S <= X <= w - S and S <= Y <= h - S:
            reg = img[Y - S:Y + S, X - S:X + S].astype(np.float32)
            ring = (a == 0) & (cv2.dilate((a > 0).astype(np.uint8), np.ones((15, 15), np.uint8)) > 0)
            bg = reg[ring].mean(0)
            if np.median(((reg[a > 0.2] - bg) / np.maximum(255 - bg, 1)).mean(1)) > 0.12:  # the sparkle is there
                soft = cv2.GaussianBlur(a, (0, 0), 0.6)[..., None]
                rec = np.clip((reg - soft * 255) / (1 - soft), 0, 255).astype(np.uint8)
                rim = cv2.dilate(((a > 0.02) & (a < 0.2)).astype(np.uint8) * 255, np.ones((3, 3), np.uint8))
                out = img.copy()
                out[Y - S:Y + S, X - S:X + S] = cv2.inpaint(rec, rim, 2, cv2.INPAINT_TELEA)
                found = True
    # some pictures carry a grey "AI" pill in the very corner instead
    k = w / 2752
    x0, y0, x1, y1 = int(w - 88 * k), int(h - 72 * k), int(w - 26 * k), int(h - 28 * k)
    gray = cv2.cvtColor(out, cv2.COLOR_BGR2GRAY).astype(np.float32)
    box, near = gray[y0 + 8:y1 - 8, x0 + 8:x1 - 8], gray[max(y0 - 40, 0):y0 - 10, x0 - 60:x1]
    if near.size and box.mean() - near.mean() > 40:
        pill = np.zeros((h, w), np.uint8)
        cv2.rectangle(pill, (x0, y0), (x1, y1), 255, -1)
        out, found = cv2.inpaint(out, pill, 9, cv2.INPAINT_TELEA), True
    return out, found


def remove_corner_mark(img):
    """(picture without the corner sparkle, whether one was removed). The posts are labelled as AI-generated."""
    h, w = img.shape[:2]
    if abs(w / h - 16 / 9) < 0.03:
        return _remove_marks_16x9(img)
    if abs(w / h - 9 / 16) < 0.02:
        mask = _star_mask(w, h, STAR_SPOT_1K if w < 1100 else STAR_SPOT_2K)
    else:
        mask = _found_mark(img)
    if mask is None:
        return img, False
    return cv2.inpaint(img, mask, 9, cv2.INPAINT_TELEA), True


# other picture shapes (the Smart cut thumbnail): the sparkle's centre in px from the right and the bottom edge, and its
# width, by width / height - measured on Flow's 2K downloads (3:4 1792x2400, 4:3 2400x1792)
STAR_PX = {0.75: (118, 118, 48), 1.34: (299, 299, 117)}


def clean_thumbnail(src, dst):
    """clean_file for any picture shape (the Smart cut thumbnail is 9:16, 3:4 or 4:3): the sparkle is removed at its
    measured spot for the shape, or where it is found for other shapes."""
    img = read_image(src)
    h, w = img.shape[:2]
    shape = min(STAR_PX, key=lambda r: abs(r - w / h))
    if abs(w / h - 9 / 16) < 0.02 or abs(w / h - 16 / 9) < 0.03:
        out, found = remove_corner_mark(img)
    elif abs(shape - w / h) < 0.03:
        k = w / (1792 if shape < 1 else 2400)  # a 1K download: the same spot, smaller
        rx, ry, sw = (v * k for v in STAR_PX[shape])
        mask = _star_mask(w, h, ((w - rx) / w, (h - ry) / h, sw / w))
        out, found = cv2.inpaint(img, mask, 9, cv2.INPAINT_TELEA), True
    else:
        mask = _found_mark(img)
        out, found = (img, False) if mask is None else (cv2.inpaint(img, mask, 9, cv2.INPAINT_TELEA), True)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    write_image(dst, out)
    return found


def clean_file(src, dst):
    out, found = remove_corner_mark(read_image(src))
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    write_image(dst, out)
    return found


# ---------- timing ----------
_NUM = {"zero": "0", "one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6", "seven": "7",
        "eight": "8", "nine": "9", "ten": "10", "hundred": "100"}


def _tokens(text):
    out = []
    for t in re.findall(r"[\w']+", text.lower()):
        out.append(_NUM.get(t, t))
    return out


def scene_starts(scenes, words, total):
    """Start time of each scene from the narration's word timestamps [(start, end, word)].
    The script and the transcript differ a little ("five A.M." vs "5AM"), so they are aligned word by word."""
    script, owner = [], []
    for i, s in enumerate(scenes):
        toks = _tokens(s.get("text") or "")
        script += toks
        owner += [i] * len(toks)
    heard = [_tokens(w)[0] if _tokens(w) else "" for _, _, w in words]
    to_word = {}
    for a, b, n in difflib.SequenceMatcher(None, script, heard, autojunk=False).get_matching_blocks():
        for k in range(n):
            to_word[a + k] = b + k
    starts = []
    for i in range(len(scenes)):
        idx = [k for k, o in enumerate(owner) if o == i]
        t = next((words[to_word[k]][0] for k in idx if k in to_word), None)
        starts.append(t)
    # scenes whose words were not heard: spread them between their neighbours
    starts[0] = 0.0
    for i in range(1, len(starts)):
        if starts[i] is None or starts[i] <= starts[i - 1]:
            j = next((k for k in range(i + 1, len(starts)) if starts[k] is not None and starts[k] > starts[i - 1]), None)
            nxt = starts[j] if j is not None else total
            span = (j if j is not None else len(starts)) - i + 1
            starts[i] = starts[i - 1] + (nxt - starts[i - 1]) / span
        else:
            starts[i] = max(starts[i - 1] + 0.5, starts[i] - LEAD)
    return [round(float(s), 3) for s in starts]


def caption_groups(words, end, breaks=(), size=4):
    """Groups of 1-`size` spoken words, broken at sentence ends, pauses and scene cuts (`breaks`: scene starts -
    Whisper may drop the full stop between two sentences): [(start, end, [(ws, we, word)])]."""
    merged = []
    for w in words:  # Whisper splits "push-up" into "push" + "-up"
        if merged and w[2].strip().startswith("-"):
            merged[-1] = (merged[-1][0], w[1], merged[-1][2].rstrip() + w[2].strip())
        else:
            merged.append(w)
    words = merged
    groups, cur = [], []
    for i, w in enumerate(words):
        cur.append(w)
        nxt = words[i + 1] if i + 1 < len(words) else None
        cut = nxt is not None and any(w[0] < b <= nxt[0] + LEAD for b in breaks)
        if len(cur) >= size or w[2].rstrip().endswith((".", ",", "!", "?")) or nxt is None or nxt[0] - w[1] > 0.35 or cut:
            groups.append(cur)
            cur = []
    out = []
    for gi, g in enumerate(groups):
        g_end = groups[gi + 1][0][0] if gi + 1 < len(groups) else end
        out.append((g[0][0], min(g_end, g[-1][1] + 0.6), g))
    return out


# ---------- picture motion ----------
def _ease_out(u):
    u = min(max(u, 0.0), 1.0)
    return 1 - (1 - u) ** 3


def _window(src, W, H, zoom, fx, fy, dx=0.0, dy=0.0):
    """`src` scaled to fill W x H, zoomed around (fx, fy), never past its edges."""
    sh, sw = src.shape[:2]
    s = max(W / sw, H / sh) * zoom
    cx = min(max(fx * sw, W / (2 * s)), sw - W / (2 * s))
    cy = min(max(fy * sh, H / (2 * s)), sh - H / (2 * s))
    m = np.array([[s, 0, W / 2 - cx * s + dx], [0, s, H / 2 - cy * s + dy]], np.float32)
    return cv2.warpAffine(src, m, (W, H), flags=cv2.INTER_AREA if s < 1 else cv2.INTER_LINEAR,
                          borderMode=cv2.BORDER_REFLECT)


def scene_frame(i, scene, img, t, d, W, H):
    """Slow push / pull (alternating), a punch-in on the cut, shake + flash on a pop."""
    drift = 1.0 + 0.07 * (t / d) if i % 2 == 0 else 1.07 - 0.07 * (t / d)
    punch = 1 + 0.12 * (1 - _ease_out(t / 0.28))
    dx = dy = 0.0
    if scene.get("pop") and t < 0.35:
        k = (1 - t / 0.35) * 18
        dx, dy = math.sin(t * 90) * k, math.cos(t * 77) * k
    out = _window(img, W, H, drift * punch, 0.5, 0.5 + (0.03 if i % 2 else -0.03) * (t / d), dx, dy)
    if scene.get("pop") and t < 0.14:
        out = cv2.addWeighted(out, 1, np.full_like(out, 255), 0.55 * (1 - t / 0.14), 0)
    return out


def whip(a, b, k):
    """`a` slides out to the left and `b` comes in from the right, with motion blur."""
    W = a.shape[1]
    off = int(_ease_out(k) * W)
    canvas = np.empty_like(a)
    canvas[:, :W - off] = a[:, off:]
    canvas[:, W - off:] = b[:, :off]
    return cv2.blur(canvas, (int(10 + 80 * math.sin(k * math.pi)) | 1, 1))


def _rounded(img, x0, y0, x1, y1, r, color):
    cv2.rectangle(img, (x0 + r, y0), (x1 - r, y1), color, -1, cv2.LINE_AA)
    cv2.rectangle(img, (x0, y0 + r), (x1, y1 - r), color, -1, cv2.LINE_AA)
    for cx, cy in ((x0 + r, y0 + r), (x1 - r, y0 + r), (x0 + r, y1 - r), (x1 - r, y1 - r)):
        cv2.circle(img, (cx, cy), r, color, -1, cv2.LINE_AA)


def progress_bar(img, frac):
    W = img.shape[1]
    x0, y0, x1, y1 = 70, 262, W - 70, 294
    back = img.copy()
    _rounded(back, x0 - 4, y0 - 4, x1 + 4, y1 + 4, 18, (20, 20, 20))
    cv2.addWeighted(back, 0.75, img, 0.25, 0, img)
    fill = int(x0 + (x1 - x0) * min(max(frac, 0.02), 1))
    _rounded(img, x0, y0, fill, y1, 16, (40, 200, 255))
    cv2.line(img, (x0 + 14, y0 + 8), (max(x0 + 14, fill - 14), y0 + 8), (170, 240, 255), 4, cv2.LINE_AA)


# ---------- dynamic motion: camera shots, punches on key words, light effects, sound effects ----------
SHOT_SIZE = {"wide": 1.0, "medium": 0.62, "close": 0.42}  # share of the picture's width in view
NO_FACE = (0.5, 0.3, 0.14)
_KEY_NUMBER = re.compile(r"^\$?\d|^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|"
                         r"thirty|forty|fifty|hundred|thousand|million|billion|trillion|first|last|never|zero)$", re.I)


def key_words(words):
    """Start times of the words worth a punch and a gold caption: numbers and names (a capital letter that does
    not start a sentence)."""
    keys = set()
    for k, (ws, we, w) in enumerate(words):
        bare = w.strip(" .,!?;:'\"")
        sentence_start = k == 0 or words[k - 1][2].rstrip().endswith((".", "!", "?"))
        if _KEY_NUMBER.match(bare) or (len(bare) > 2 and bare[0].isupper() and not sentence_start):
            keys.add(ws)
    return keys


def face_spot(img, yunet):
    """(cx, cy, height) of the biggest face in 0..1 - cartoon faces are not always found: then the upper middle."""
    if not yunet:
        return NO_FACE
    h, w = img.shape[:2]
    small = cv2.resize(img, (w // 4, h // 4), interpolation=cv2.INTER_AREA)
    try:
        det = cv2.FaceDetectorYN.create(yunet, "", (small.shape[1], small.shape[0]), 0.6)
        _, faces = det.detect(small)
    except cv2.error:
        return NO_FACE
    if faces is None or not len(faces):
        return NO_FACE
    x, y, fw, fh = max(faces, key=lambda f: f[2] * f[3])[:4]
    return (x + fw / 2) / small.shape[1], (y + fh / 2) / small.shape[0], fh / small.shape[0]


def _near(t, times, before, after):
    """0..1: how close t is to the nearest event (1 on it), counting `before` ahead of it and `after` behind."""
    best = 0.0
    for e in times:
        if e - before <= t <= e + after:
            best = max(best, 1 - (t - e) / after if t >= e else 1 - (e - t) / before)
    return best


def _smooth(u):
    u = min(max(u, 0.0), 1.0)
    return u * u * (3 - 2 * u)


class Clip:
    """A scene's stock footage, read in step with the render: scene time -> clip time, slowed down to 0.6x at most
    to fill a longer scene, then holding its last frame."""

    def __init__(self, path, duration):
        cap = cv2.VideoCapture(path)
        self.path, self.fps = path, cap.get(cv2.CAP_PROP_FPS) or 25.0
        self.n = max(1, int(cap.get(cv2.CAP_PROP_FRAME_COUNT)))
        cap.release()
        self.speed = max(0.6, min(1.0, self.n / self.fps / max(duration, 1e-3)))
        self.cap, self.idx, self.cur = None, -1, None

    def at(self, lt):
        k = min(self.n - 1, max(0, int(lt * self.speed * self.fps)))
        if self.cap is None or k < self.idx:  # asked for an earlier frame (a whip pan looks back): start over
            self.close()
            self.cap, self.idx = cv2.VideoCapture(self.path), -1
        while self.idx < k:
            ok, f = self.cap.read()
            if not ok:
                self.n = max(1, self.idx + 1)
                break
            self.idx, self.cur = self.idx + 1, f
        return self.cur

    def close(self):
        if self.cap is not None:
            self.cap.release()
            self.cap = None


def _scene_still(project_dir, s):
    """The scene's picture - or, for a stock footage scene that has none (Flow draws only the scenes that show a
    picture), the first frame of its footage."""
    if s.get("image") and os.path.isfile(os.path.join(project_dir, s["image"])):
        return read_image(os.path.join(project_dir, s["image"]))
    clip = os.path.join(project_dir, s["stock"]) if s.get("stock") else ""
    if clip and os.path.isfile(clip):
        data = np.fromfile(clip, np.uint8)  # OpenCV cannot open every unicode path: go through a temporary copy
        tmp = os.path.join(tempfile.gettempdir(), f"grabber-still-{os.getpid()}.mp4")
        data.tofile(tmp)
        cap = cv2.VideoCapture(tmp)
        ok, frame = cap.read()
        cap.release()
        os.remove(tmp)
        if ok:
            return frame
    raise FileNotFoundError(f"Scene “{s.get('text', '')[:40]}” has neither its picture nor its stock footage - "
                            "render the story again")


# how much a scene moves: Flow draws `extra` more pictures of it ("a split second later"), the render loops them at
# `rate` drawings a second, cross-fading over the last `blend` share of each drawing (0 = hard cuts, snappy action)
MOTION = {"calm": {"extra": 1, "rate": 2.5, "blend": .7},
          "normal": {"extra": 2, "rate": 4, "blend": .4},
          "action": {"extra": 4, "rate": 6, "blend": 0.0}}
_ACTION = re.compile(r"\b(run|runs|running|ran|fight\w*|battle\w*|war|attack\w*|explo\w*|blast\w*|fire|flames?|burn\w*|"
                     r"storm\w*|crash\w*|chas\w*|danc\w*|jump\w*|fall\w*|fell|shout\w*|scream\w*|rush\w*|flee\w*|"
                     r"wave|waves|rain|lightning|smoke|charg\w*|swing\w*|throw\w*|punch\w*|race|racing|gallop\w*|"
                     r"sink\w*|erupt\w*|collaps\w*|riot|celebrat\w*|cheer\w*|blown|shockwave|trembl\w*|shak\w*|"
                     r"stumbl\w*|smash\w*|shatter\w*|flying|debris|struggl\w*)\b", re.I)
_CALM = re.compile(r"\b(sit|sits|sitting|seated|stand|stands|standing|still|quiet\w*|calm\w*|stares?|staring|gaz\w*|"
                   r"looks?|looking|thinks?|thinking|sleep\w*|asleep|portrait|close-up|reads?|reading|writes?|writing|"
                   r"waits?|waiting|alone|silent\w*|lies|lying|map|letter|document|desk|huddl\w*|podium)\b", re.I)


def motion_level(scene):
    """calm / normal / action: the planner's pick, else read from the scene's words."""
    if scene.get("motionLevel") in MOTION:
        return scene["motionLevel"]
    words = f"{scene.get('visual') or ''} {scene.get('text') or ''}"
    action, calm = len(_ACTION.findall(words)), len(_CALM.findall(words))
    return "action" if action > calm else "calm" if calm > action else "normal"


def motion_extra(scene, level):
    """How many more drawings Flow makes: a long calm / normal scene gets one more, so its loop does not repeat as
    often (the narration reads ~2.9 words a second)."""
    extra = MOTION[level]["extra"]
    if level != "action" and len((scene.get("text") or "").split()) / 2.9 > 5:
        extra += 1
    return extra


class Frames:
    """A scene drawn 2-5 times by Flow (the picture and its "a split second later" edits), played back and forth
    (0, 1, 2, 1, 0, ...) like hand-drawn animation; calm scenes slowly and cross-faded, action scenes fast."""

    def __init__(self, base, edits, level="normal"):
        self.frames = [base] + [_align_edit(base, e) for e in edits]
        n = len(self.frames)
        self.order = list(range(n)) + list(range(n - 2, 0, -1)) if n > 2 else [0, 1]
        m = MOTION.get(level) or MOTION["normal"]
        self.rate, self.blend = m["rate"], m["blend"]

    def at(self, lt):
        pos = max(lt, 0) * self.rate
        k = int(pos)
        a = self.frames[self.order[k % len(self.order)]]
        w = (pos - k - (1 - self.blend)) / self.blend if self.blend else 0
        if w <= 0:
            return a
        b = self.frames[self.order[(k + 1) % len(self.order)]]
        return cv2.addWeighted(a, 1 - w, b, w, 0)


def _align_edit(base, img):
    """Line a Flow edit up on the picture (it may come back shifted or zoomed a little) and give it the picture's
    broad light, so the drawings do not jump or flicker when they take turns."""
    bh, bw = base.shape[:2]
    img = cv2.resize(img, (bw, bh))
    s = 0.25
    g1 = cv2.cvtColor(cv2.resize(base, None, fx=s, fy=s), cv2.COLOR_BGR2GRAY).astype(np.float32)
    g2 = cv2.cvtColor(cv2.resize(img, None, fx=s, fy=s), cv2.COLOR_BGR2GRAY).astype(np.float32)
    warp = np.eye(2, 3, dtype=np.float32)
    try:
        _, warp = cv2.findTransformECC(g1, g2, warp, cv2.MOTION_AFFINE,
                                       (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-5), None, 5)
    except cv2.error:
        warp = np.eye(2, 3, dtype=np.float32)
    warp[:, 2] /= s
    out = cv2.warpAffine(img, warp, (bw, bh), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP,
                         borderMode=cv2.BORDER_REFLECT).astype(np.float32)
    sig = 30 * bw / 1536
    b = base.astype(np.float32)
    out = out * (cv2.GaussianBlur(b, (0, 0), sig) + 8) / (cv2.GaussianBlur(out, (0, 0), sig) + 8)
    return np.clip(out, 0, 255).astype(np.uint8)


def _picture(src, lt):
    return src.at(lt) if isinstance(src, (Clip, Frames, Lazy)) else src


class Lazy:
    """A scene's picture, frames or footage, made when the render first shows it and freed once it is past: a long
    video has hundreds of 2K pictures, too many to hold in memory at once."""

    def __init__(self, make, clip=False, moves=False):
        self.make, self.clip, self.moves, self.src = make, clip, moves, None

    def at(self, lt):
        if self.src is None:
            self.src = self.make()
        return _picture(self.src, lt)

    def close(self):
        if isinstance(self.src, Clip):
            self.src.close()
        self.src = None


class Dynamic:
    """Each scene is cut into 2-3 shots of its picture (wide / medium / close on the face, every ~1.4-2.4 s), each
    with its own push or drift; a zoom punch and a shake on key words, a whip pan with a flash into a scene marked
    "whip", a drifting warm light leak, floating dust, film grain and a vignette. A scene with stock footage
    (`imgs[i]` is a Clip) is one wide shot: the footage moves already."""

    def __init__(self, scenes, imgs, spots, starts, total, words, W, H, seed=7):
        import random
        self.scenes, self.imgs, self.spots, self.starts, self.W, self.H = scenes, imgs, spots, starts, W, H
        rng = random.Random(seed)
        ends = starts[1:] + [total]
        self.shots = []  # (start, end, scene, size, motion)
        for i, (a, b) in enumerate(zip(starts, ends)):
            d = b - a
            n = max(1, min(3, int(round(d / 1.9))))
            seq = (["wide", "close", "medium"] if i % 2 == 0 else ["medium", "close", "wide"])[:n]
            if d < 1.2:
                seq = ["close" if i % 2 else "medium"]
            if isinstance(imgs[i], Clip) or getattr(imgs[i], "clip", False):
                seq = ["wide"]
            cut =[a + d * k / len(seq) for k in range(len(seq))] + [b]
            for k, size in enumerate(seq):
                self.shots.append((cut[k], cut[k + 1], i, size, rng.choice(["in", "out", "left", "right", "up"])))
        self.cuts = [s[0] for s in self.shots[1:]]
        self.whips = [starts[i] for i in range(1, len(scenes)) if scenes[i].get("transition") == "whip"]
        self.pops = [starts[i] for i in range(len(scenes)) if scenes[i].get("pop")]
        punches = []
        for t in sorted(key_words(words) | set(self.pops)):  # at most one punch every 0.9 s
            if not punches or t - punches[-1] > 0.9:
                punches.append(t)
        self.punches = punches
        self.rng = rng
        # overlays, made once
        yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
        v = 1 - 0.38 * np.clip(((xx - W / 2) / (W * 0.62)) ** 2 + ((yy - H / 2) / (H * 0.58)) ** 2, 0, 1) ** 1.4
        self.vign = cv2.merge([v] * 3)
        noise = np.random.default_rng(seed)
        self.grain = [cv2.resize(np.clip(noise.normal(0, 7, (H // 2, W // 2)), -20, 20).astype(np.float32),
                                 (W, H))[..., None] for _ in range(6)]
        self.dust = [(rng.random() * W, rng.random() * H, rng.uniform(1.5, 4.5) * W / 1080, rng.uniform(8, 30),
                      rng.uniform(0, 6.28)) for _ in range(46)]
        self.ly, self.lx = np.mgrid[0:H // 4, 0:W // 4].astype(np.float32) * 4

    def view(self, i, size, motion, u, t, zoom=1.0, dx=0.0, dy=0.0):
        """A W x H window of scene i's picture (its footage's frame at time t) framed `size` around the face, moving
        over the shot (u = 0..1)."""
        img, (fx, fy, _) = _picture(self.imgs[i], t - self.starts[i]), self.spots[i]
        h, w = img.shape[:2]
        frac = SHOT_SIZE[size] / {"in": 1 + 0.07 * u, "out": 1.07 - 0.07 * u}.get(motion, 1.04) / zoom
        cw, ch = w * frac, w * frac * self.H / self.W
        if ch > h:
            ch, cw = h, h * self.W / self.H
        if size == "wide":
            cx, cy = w / 2, h / 2
        else:
            cx, cy = w * (0.5 + (fx - 0.5) * (1 - frac)), h * (fy + (0.06 if size == "close" else 0.12))
        pan = 0.05 * w * frac
        cx += {"left": pan * (0.5 - u), "right": pan * (u - 0.5)}.get(motion, 0) + dx * cw
        cy += {"up": pan * (0.5 - u)}.get(motion, 0) + dy * ch
        x0, y0 = min(max(cx - cw / 2, 0), w - cw), min(max(cy - ch / 2, 0), h - ch)
        sx, sy = self.W / cw, self.H / ch
        m = np.float32([[sx, 0, -x0 * sx], [0, sy, -y0 * sy]])
        return cv2.warpAffine(img, m, (self.W, self.H), flags=cv2.INTER_AREA if sx < 1 else cv2.INTER_LINEAR,
                              borderMode=cv2.BORDER_REFLECT)

    def _shot_at(self, t):
        return self.shots[max(k for k, s in enumerate(self.shots) if s[0] <= t + 1e-9)]

    def _leak(self, t, strength):
        """A warm light leak drifting across the frame (worked out small, then enlarged)."""
        cx, cy = self.W * (0.5 + 0.6 * math.sin(t * 0.35)), self.H * (0.25 + 0.3 * math.cos(t * 0.21))
        g = np.exp(-(((self.lx - cx) / (self.W * 0.7)) ** 2 + ((self.ly - cy) / (self.H * 0.45)) ** 2) * 1.6) * strength
        g = cv2.resize(g, (self.W, self.H))
        return np.dstack([g * 90, g * 170, g * 255])  # BGR orange

    def frame(self, t, n):
        a, b, i, size, motion = self._shot_at(t)
        u = (t - a) / max(b - a, 1e-3)
        hit = _near(t, self.punches, 0.0, 0.32)
        shake = _near(t, self.punches, 0.0, 0.22)
        zoom = (1 + 0.085 * hit ** 2) * (1 + 0.035 * _near(t, self.cuts, 0.0, 0.16))  # a small punch-in on every cut
        dx, dy = (self.rng.random() - 0.5) * 0.018 * shake, (self.rng.random() - 0.5) * 0.018 * shake
        out = self.view(i, size, motion, u, t, zoom, dx, dy)
        w = next((x for x in self.whips if x - WHIP <= t < x + WHIP), None)
        if w is not None:  # whip pan into a time jump
            pa, pb = self._shot_at(w - 1e-3), self._shot_at(w + 1e-3)
            out = whip(self.view(pa[2], pa[3], pa[4], 1.0, w - 1e-3), self.view(pb[2], pb[3], pb[4], 0.0, w),
                       _smooth((t - (w - WHIP)) / (2 * WHIP)))
        f = out.astype(np.float32)
        f = 255 - (255 - f) * (1 - self._leak(t, 0.10 + 0.35 * _near(t, self.whips, 0.3, 0.9)) / 255)  # screen blend
        flash = (_near(t, self.whips, 0.06, 0.18) * 0.55 + _near(t, self.pops, 0.0, 0.14) * 0.5
                 + _near(t, self.punches, 0.0, 0.10) * 0.12)
        if flash:
            f += (255 - f) * min(flash, 0.7)
        out = np.clip(f * self.vign + self.grain[n % len(self.grain)], 0, 255).astype(np.uint8)
        for x0, y0, r, sp, ph in self.dust:  # slow floating specks
            cv2.circle(out, (int((x0 + 12 * math.sin(t * 0.7 + ph)) % self.W), int((y0 - sp * t) % self.H)),
                       max(1, int(r)), (210, 235, 255), -1, cv2.LINE_AA)
        return out, i

    def sound(self, path, total, sr=48000):
        """Soft whooshes on the whip pans (and on some cuts) and low hits on the punches, as a WAV."""
        import wave
        n = int(total * sr) + sr
        out = np.zeros(n, np.float32)
        noise = np.random.default_rng(3)

        def whoosh(t, dur, gain):
            m = int(dur * sr)
            src = noise.normal(0, 1, m).astype(np.float32)
            band, lp, prev = np.zeros(m, np.float32), 0.0, 0.0
            for j in range(m):  # a band that sweeps up then down
                lp += (0.02 + 0.25 * math.sin(math.pi * j / m)) * (src[j] - lp)
                band[j] = lp - prev * 0.6
                prev = lp
            s = int((t - dur * 0.6) * sr)
            if 0 <= s and s + m <= n:
                out[s:s + m] += band * np.sin(np.pi * np.linspace(0, 1, m)) ** 2 * gain / (np.abs(band).max() + 1e-6)

        def thump(t, gain):
            m = int(0.35 * sr)
            tt = np.arange(m) / sr
            s = int(t * sr)
            k = max(0, min(m, n - s))
            out[s:s + k] += (np.sin(2 * np.pi * (70 - 30 * tt) * tt) * np.exp(-tt * 11) * gain).astype(np.float32)[:k]
        for t in self.whips:
            whoosh(t, 0.45, 0.12)
        for t in self.cuts[::3]:
            whoosh(t, 0.25, 0.04)
        for t in self.punches:
            thump(t, 0.12)
        with wave.open(path, "wb") as f:
            f.setnchannels(1)
            f.setsampwidth(2)
            f.setframerate(sr)
            f.writeframes((np.clip(out, -1, 1) * 32767).astype(np.int16).tobytes())


# ---------- text (ASS, burned by ffmpeg) ----------
POP = r"{\fscx135\fscy135\t(0,160,\fscx100\fscy100)}"
GOLD = r"{\c&H0028C8FF&}"
WHITE = r"{\c&HFFFFFF&}"


def _t(sec):
    return f"{int(sec // 3600)}:{int(sec % 3600 // 60):02d}:{sec % 60:05.2f}"


def _esc(text):
    return text.replace("{", "(").replace("}", ")").replace("\n", "\\N")


def write_ass(path, scenes, starts, total, groups, W, H, captions=True, keys=None, place="middle"):
    """`keys`: start times of key words - then the captions are 1-2 big words, key words in gold (the dynamic look);
    without it, groups with each word lighting up as it is spoken. `place`: top / middle / bottom of the frame."""
    ev = []
    for i, s in enumerate(scenes):
        a, b = starts[i], starts[i + 1] if i + 1 < len(scenes) else total
        prev = scenes[i - 1] if i else {}
        if s.get("title"):
            lines = _esc(s["title"]).split("\\N")
            text = lines[0] + "".join("\\N" + GOLD + ln + WHITE for ln in lines[1:])
            below_hud = int(350 * W / 1080) if (s.get("hud") or {}).get("left") or (s.get("hud") or {}).get("right") else 0
            ev.append(f"Dialogue: 2,{_t(a)},{_t(b)},Title,,0,0,{below_hud},,{POP}{text}")  # under the counter
        hud = s.get("hud") or {}
        old = prev.get("hud") or {}
        if hud.get("left"):
            ev.append(f"Dialogue: 1,{_t(a)},{_t(b)},HudL,,0,0,0,,{POP if hud['left'] != old.get('left') else ''}{_esc(hud['left'])}")
        if hud.get("right"):
            ev.append(f"Dialogue: 1,{_t(a)},{_t(b)},HudR,,0,0,0,,{POP if hud['right'] != old.get('right') else ''}{_esc(hud['right'])}")
        if s.get("pop"):
            # with the captions in the middle (keys), the pop goes higher up so the two never cover each other
            at = rf"\pos({W // 2},{int(H * 0.32)})" if captions and place == "middle" else ""
            ev.append(f"Dialogue: 3,{_t(a)},{_t(min(b, a + 1.1))},Pop,,0,0,0,,"
                      r"{\fscx40\fscy40\t(0,180,\fscx115\fscy115)\t(180,320,\fscx100\fscy100)\fad(0,250)"
                      + at + "}" + _esc(s["pop"]))
    if captions and keys is not None:
        for g_start, g_end, g in groups:
            text = " ".join((GOLD + _esc(w.strip().upper()) + WHITE) if ws in keys else _esc(w.strip().upper())
                            for ws, _, w in g)  # upper-case the words only: "\c" (colour) must stay lower-case
            ev.append(f"Dialogue: 4,{_t(g_start)},{_t(g_end)},Mid,,0,0,0,,"
                      r"{\fscx70\fscy70\t(0,90,\fscx112\fscy112)\t(90,170,\fscx100\fscy100)}" + text)
    elif captions:
        for g_start, g_end, g in groups:
            for wi, (ws, _, _) in enumerate(g):
                we = g[wi + 1][0] if wi + 1 < len(g) else g_end
                text = " ".join((GOLD + _esc(w.strip().upper()) + WHITE) if k == wi else _esc(w.strip().upper())
                                for k, (_, _, w) in enumerate(g))
                ev.append(f"Dialogue: 1,{_t(ws)},{_t(we)},Cap,,0,0,0,,{POP if wi == 0 else ''}{text}")
    k = min(W, H) / 1080  # sizes follow the short side: a 16:9 frame is 1080 high, not 1920 wide
    # top: below the big title and the counter; bottom: above TikTok's caption and buttons (16:9: near the edges)
    al, mv = ({"top": (8, int(60 * k)), "bottom": (2, int(80 * k))} if W > H else
              {"top": (8, int(560 * k)), "bottom": (2, int(300 * k))}).get(place, (5, 0))
    style = ("Style: {name},{font},{size},&H00{color},&H00FFFFFF,&H00000000,&H96000000,0,0,0,0,100,100,{sp},0,1,"
             "{ol},{sh},{al},{ml},{ml},{mv},1")
    styles = [
        style.format(name="HudL", font="Impact", size=int(118 * k), color="FFFFFF", sp=2, ol=8, sh=4, al=7, ml=int(70 * k), mv=int(110 * k)),
        style.format(name="HudR", font="Impact", size=int(96 * k), color="28C8FF", sp=2, ol=8, sh=4, al=9, ml=int(70 * k), mv=int(122 * k)),
        style.format(name="Cap", font="Arial Black", size=int(84 * k), color="FFFFFF", sp=0, ol=8, sh=4, al=al, ml=int(70 * k), mv=mv),
        style.format(name="Pop", font="Impact", size=int(150 * k), color="28C8FF", sp=3, ol=10, sh=6, al=5, ml=int(60 * k), mv=0),
        style.format(name="Title", font="Impact", size=int(128 * k), color="FFFFFF", sp=2, ol=9, sh=5, al=8, ml=int(60 * k), mv=int(230 * k)),
        style.format(name="Mid", font="Arial Black", size=int(96 * k), color="FFFFFF", sp=0, ol=9, sh=5, al=al, ml=int(60 * k), mv=mv),
    ]
    head = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "WrapStyle: 0", "",
            "[V4+ Styles]",
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
            "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, "
            "MarginR, MarginV, Encoding", *styles, "",
            "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(head + ev) + "\n")


# ---------- render ----------
def audio_length(ffprobe, path):
    return editor.probe_audio(ffprobe, path)["duration"]


def render(ffmpeg, ffprobe, project_dir, words, dst, on_progress=lambda _v: None, should_cancel=lambda: False,
           log=lambda _m: None, yunet=None):
    """Render the project to `dst`. `words`: the narration's word timestamps [(start, end, word)].
    options.motion "dynamic" (default): camera shots, punches and light effects (class Dynamic) - `yunet` (the face
    model's path) frames the close shots on the face; "simple": one slow push / pull per scene."""
    with open(os.path.join(project_dir, "project.json"), encoding="utf-8") as f:
        project = json.load(f)
    opts = project.get("options") or {}
    W, H = int(opts.get("width") or 1080), int(opts.get("height") or 1920)
    scenes = project["scenes"]
    voice = os.path.join(project_dir, project["voice"])
    spoken = audio_length(ffprobe, voice) + 0.6
    total = max(spoken, float(opts.get("minLength") or 0))  # "over 1 minute": the last scene holds on, with the music
    if total > spoken:
        log(f"The narration is {spoken:.1f} s: the last scene holds {total - spoken:.1f} s longer to reach {total:.0f} s"
            + (" - a longer script would look better" if total - spoken > 5 else ""))
    starts = scene_starts(scenes, words, total)
    if total - spoken > 2.5 and scenes:
        # a long hold on the last picture loses viewers: after the narration the video goes back to the hook's
        # picture (no title), so the end flows into the start when TikTok plays it again
        loop = {k: v for k, v in scenes[0].items() if k not in ("title", "pop", "hud")}
        scenes = scenes + [{**loop, "text": "", "transition": "cut"}]
        starts = starts + [max(spoken, starts[-1] + 1.0)]
        log(f"After the narration the hook's picture comes back for {total - starts[-1]:.1f} s (a loop)")
    durs = [b - a for a, b in zip(starts, starts[1:] + [total])]
    log(f"{len(scenes)} scenes over {total:.1f} s")

    dynamic = opts.get("motion", "dynamic") == "dynamic"
    workdir = tempfile.mkdtemp(prefix="grabber-story-")
    srcs = []
    try:
        for i, s in enumerate(scenes):
            clip = os.path.join(project_dir, s["stock"]) if s.get("stock") else ""
            if clip and os.path.isfile(clip):
                local = os.path.join(workdir, f"stock{i:03d}.mp4")  # OpenCV cannot open every unicode path
                shutil.copyfile(clip, local)
                srcs.append(Lazy(lambda p=local, d=durs[i]: Clip(p, d), clip=True))
                continue
            paths = [os.path.join(project_dir, p) for p in s.get("motion") or []]
            if paths and all(os.path.isfile(p) for p in paths):  # scene motion: Flow's "a split second later" drawings
                def frames(s=s, paths=paths):
                    edits = [read_image(p) for p in paths]
                    if s.get("image") != s.get("original"):  # the picture had its corner mark removed: so do the edits
                        edits = [remove_corner_mark(e)[0] for e in edits]
                    return Frames(_scene_still(project_dir, s), edits, motion_level(s))
                srcs.append(Lazy(frames, moves=True))
            else:
                srcs.append(Lazy(lambda s=s: _scene_still(project_dir, s)))
        if any(x.moves for x in srcs):
            log(f"{sum(1 for x in srcs if x.moves)} scenes move")
        if any(x.clip for x in srcs):
            log(f"{sum(1 for x in srcs if x.clip)} of {len(scenes)} scenes use stock footage")
        dyn = None
        if dynamic:
            spots = [face_spot(_scene_still(project_dir, s), yunet) for s in scenes]  # one picture in memory at a time
            log(f"Dynamic camera: faces found on {sum(1 for s in spots if s != NO_FACE)} of {len(spots)} pictures")
            dyn = Dynamic(scenes, srcs, spots, starts, total, words, W, H)
            dyn.sound(os.path.join(workdir, "sfx.wav"), total)
            write_ass(os.path.join(workdir, "text.ass"), scenes, starts, total,
                      caption_groups(words, total, starts[1:], size=2), W, H, opts.get("captions", True), key_words(words),
                      opts.get("captionPos") or "middle")
        else:
            write_ass(os.path.join(workdir, "text.ass"), scenes, starts, total, caption_groups(words, total, starts[1:]),
                      W, H, opts.get("captions", True), place=opts.get("captionPos") or "bottom")
        label, enc_args, pix = editor._encoder_args(ffmpeg, W, H, FPS)
        music = project.get("music")
        cmd = [ffmpeg, "-hide_banner", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}",
               "-r", str(FPS), "-i", "-", "-i", voice]
        graph = [f"[0:v]ass=text.ass,format={pix}[v]", "[1:a]aresample=48000,asplit=2[vo][key]"]
        mix = ["[vo]"]
        if dyn:
            cmd += ["-i", "sfx.wav"]
            graph.append("[2:a]aresample=48000[fx]")
            mix.append("[fx]")
        if music:
            cmd += ["-stream_loop", "-1", "-ss", f"{float(opts.get('musicStart') or 0):.2f}",
                    "-i", os.path.join(project_dir, music)]
            vol = float(opts.get("musicVolume", 0.22))
            graph += [f"[{3 if dyn else 2}:a]aresample=48000,atrim=duration={total:.3f},volume={vol:.3f},"
                      f"afade=t=out:st={max(total - 1.2, 0):.3f}:d=1.2[mus]",
                      f"[key]apad=whole_dur={total:.3f}[keyp]",  # the ducking ends with its shortest input: pad the voice so the music
                      "[mus][keyp]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=300[duck]"]  # plays on
            mix.append("[duck]")
        else:
            graph.append("[key]anullsink")
        graph.append(f"{''.join(mix)}amix=inputs={len(mix)}:normalize=0,apad=whole_dur={total:.3f},atrim=duration={total:.3f},"
                     "loudnorm=I=-14:TP=-1.5:LRA=9[a]")
        cmd += ["-filter_complex", ";".join(graph), "-map", "[v]", "-map", "[a]", *enc_args,
                "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", os.path.abspath(dst)]
        proc = subprocess.Popen(cmd, cwd=workdir, stdin=subprocess.PIPE, stderr=subprocess.PIPE,
                                creationflags=editor.CREATE_NO_WINDOW)
        frames = int(round(total * FPS))
        drop = 0
        try:
            for f in range(frames):
                if should_cancel():
                    raise Cancelled()
                t = f / FPS
                i = max(k for k, s in enumerate(starts) if s <= t + 1e-9)
                while drop < i - 1:  # a scene two back is never shown again: free its pictures
                    srcs[drop].close()
                    drop += 1
                lt, d = t - starts[i], durs[i]
                if dyn:
                    out, _ = dyn.frame(t, f)
                else:
                    out = scene_frame(i, scenes[i], _picture(srcs[i], lt), lt, d, W, H)
                    if i + 1 < len(scenes) and scenes[i + 1].get("transition") == "whip" and lt > d - WHIP:
                        nxt = scene_frame(i + 1, scenes[i + 1], _picture(srcs[i + 1], 0.0), 0.0, durs[i + 1], W, H)
                        out = whip(out, nxt, (lt - (d - WHIP)) / WHIP)
                hud = scenes[i].get("hud") or {}
                if hud.get("bar") is not None:
                    before = ((scenes[i - 1].get("hud") or {}).get("bar") if i else None)
                    a = hud["bar"] if before is None else before
                    progress_bar(out, a + (hud["bar"] - a) * _ease_out(lt / 0.6))
                proc.stdin.write(out.tobytes())
                if f % 15 == 0:
                    on_progress(f / frames)
            proc.stdin.close()
            err = proc.stderr.read().decode("utf-8", "replace")
            if proc.wait() != 0:
                raise RuntimeError("ffmpeg failed: " + err.strip()[-300:])
        except BaseException:
            proc.kill()
            proc.wait()
            if os.path.exists(dst):
                os.remove(dst)
            raise
        on_progress(1.0)
        log(f"Rendered {total:.1f} s with {label}")
        return {"path": dst, "duration": total, "scenes": len(scenes), "starts": starts}
    finally:
        for x in srcs:
            x.close()  # the clip files are open: Windows would keep them
        shutil.rmtree(workdir, ignore_errors=True)


# ---------- planning: script -> scenes (Gemini, local Ollama when Gemini fails) ----------
DEFAULT_STYLE = "2D hand-drawn cartoon, clean bold outlines, flat colors with soft shading"
NO_CHARACTER = "__none__"  # the character choice for a video without a main character (space, nature, facts...)

PLAN_PROMPT = """You are the storyboard artist of {format}.
{cast}
{part}
Split the narration below into scenes and answer with JSON only:
{{"scenes": [{{"text": "...", "visual": "...", "title": "", "hud": null, "pop": "", "transition": "cut",
  "motionLevel": "normal"}}]}}

Rules:
- "text": the narration of the scene, copied EXACTLY as written, every word, in order. Together the scenes must
  contain the whole narration. Cut at sentence ends; {pace}.
- "visual": one sentence describing the picture: {subject}, the camera shot
  (close-up, wide shot, low angle...) and the light. Keep places consistent across scenes. Never ask for text.
  Scene 1 is the hook people decide on in one second: the most eye-catching picture of the whole story - the
  surprising result, the reveal or the most dramatic moment the narration leads to - shot close and already in
  action, never someone just sitting or standing still. The last scene shows something new, not the shot before it.
- "title": only on the first scene (a 2-line hook in CAPITALS, lines separated by \n, max 5 words per line) that
  names the surprising result or number from the narration, not just the topic ("INSULIN DOWN 25%\nIN 30 DAYS",
  not "NO ALCOHOL\nFOR 30 DAYS?"); and optionally on the last scene
  (a short call to action). Empty elsewhere.
{counter}- "pop": a short burst word like "LEVEL UP!" on at most 3 big milestone scenes, else "".
- "transition": "whip" when the story jumps in time or place, else "cut".
- "motionLevel": how much moves in the picture - "calm" (people sit, stand, talk, think; a still place),
  "normal" (some gestures, walking, things moving a little) or "action" (running, fighting, explosions, storms,
  crowds, anything fast).
{cast_rule}
Narration:
{script}"""

COUNTER_RULE = """- "hud": when the story counts days / steps / levels, a counter shown on the scene:
  {{"left": "DAY 14", "right": "LV.17", "bar": 0.17}} (bar = progress 0..1, never going down). null when the
  scene has no count (the hook, the ending).
"""

CAST_RULE = """- "cast": true when {name} is in the picture; false when the scene is about something else - the backstory,
  the world, the news, history, other people, a place before {name} arrives. Then the "visual" never mentions {name}
  and shows what the narration talks about (countries at war with their flags, crowds, maps, machines, events).
"""


def _json_from(text):
    text = re.sub(r"^```(?:json)?|```$", "", (text or "").strip(), flags=re.M).strip()
    m = re.search(r"\{.*\}", text, re.S)
    return json.loads(m.group(0) if m else text)


def _sentences(script):
    return [s.strip() for s in re.split(r"(?<=[.!?…])\s+", script.strip()) if s.strip()]


def _clean_scenes(raw, script):
    scenes = []
    for s in raw.get("scenes") or []:
        text = str(s.get("text") or "").strip()
        if not text:
            continue
        hud = s.get("hud") if isinstance(s.get("hud"), dict) else None
        if hud:
            try:
                hud = {"left": str(hud.get("left") or "")[:16], "right": str(hud.get("right") or "")[:16],
                       "bar": min(max(float(hud.get("bar") or 0), 0), 1)}
            except (TypeError, ValueError):
                hud = None
        scenes.append({"text": text, "visual": str(s.get("visual") or text).strip(),
                       "title": str(s.get("title") or "").strip()[:60], "hud": hud,
                       "pop": str(s.get("pop") or "").strip()[:16],
                       "transition": "whip" if s.get("transition") == "whip" else "cut",
                       "motionLevel": s.get("motionLevel") if s.get("motionLevel") in MOTION else "",
                       **({"noCast": True} if s.get("cast") is False else {})})
    # the narration must survive the split word for word, or the timing breaks: else fall back to sentences
    if _tokens(" ".join(s["text"] for s in scenes)) != _tokens(script):
        return None
    return scenes


PLAN_PART = 3000  # characters of narration planned in one request: a 20-minute script is planned part by part
FORMATS = {"9:16": ("a vertical animated story video (TikTok / Shorts, 9:16)",
                    "1-2 short sentences per scene (2-5 seconds when spoken)"),
           "16:9": ("a horizontal animated story video (a long YouTube video, 16:9)",
                    "1-3 sentences per scene (3-8 seconds when spoken)")}


def _plan_parts(script):
    parts, cur = [], ""
    for t in _sentences(script):
        if cur and len(cur) + 1 + len(t) > PLAN_PART:
            parts.append(cur)
            cur = t
        else:
            cur = f"{cur} {t}".strip()
    return parts + ([cur] if cur else [])


def plan_scenes(script, character, gemini_keys, ollama_model, counter=True, log=lambda _m: None, ratio="9:16",
                _part="", cast_scenes=False):
    """(scenes, engine). Gemini first - every model on each key, then the next key; the local Ollama model only
    when every key failed; plain sentences as a last resort. A long script is planned part by part.
    `cast_scenes`: the scenes without the main character (the backstory, the world, other people) come back with
    "noCast" - they are drawn without the character sheet."""
    import urllib.error
    parts = [] if _part else _plan_parts(script)
    if len(parts) > 1:
        scenes, engines = [], []
        for k, text in enumerate(parts):
            log(f"Planning part {k + 1} of {len(parts)}…")
            note = "" if k == 0 else (f"This is part {k + 1} of {len(parts)} of a longer story: the first scene is not "
                                      "a hook and no scene has a title" + ("" if k < len(parts) - 1 else
                                      ", except an optional call to action on the last scene") + ".\n")
            got, engine = plan_scenes(text, character, gemini_keys, ollama_model, counter, log, ratio, note or "first",
                                      cast_scenes)
            if k:
                for s in got[:-1] if k == len(parts) - 1 else got:
                    s["title"] = ""
            scenes += got
            engines.append(engine)
        return scenes, ", ".join(sorted(set(engines), key=engines.index))

    import hashtags
    import smartcut
    if character:
        name = character.get("name") or "the hero"
        cast = f"The main character is {name}: {character.get('description') or ''}"
        subject = f"what {name} does, where, the expression"
    else:
        cast = ("There is no main character: each scene shows what its narration talks about (places, objects, "
                "nature, space, events, diagrams of ideas). People appear only when the narration is about them.")
        subject = "what is shown and where, striking and easy to understand at a glance"
    fmt, pace = FORMATS.get(ratio) or FORMATS["9:16"]
    cast_rule = CAST_RULE.format(name=character.get("name") or "the hero") if character and cast_scenes else ""
    prompt = PLAN_PROMPT.format(cast_rule=cast_rule, format=fmt, pace=pace, part="" if _part == "first" else _part, cast=cast,
                                subject=subject, counter=COUNTER_RULE if counter else "", script=script.strip())
    import gemini_web
    text = gemini_web.ask("story-scenes", prompt, log=log)
    if text:
        try:
            scenes = _clean_scenes(_json_from(text), script)
        except Exception:  # noqa: BLE001 - not JSON: the API keys
            scenes = None
        if scenes:
            return scenes, "Gemini skill"
        log("The Gemini skill changed the narration - trying the API keys")
    keys = hashtags.key_list(gemini_keys)
    refused = set()
    for i, key, model, _ in hashtags.attempts(keys):
        if i in refused:
            continue
        name = f" (key {i + 1})" if len(keys) > 1 else ""
        try:
            answer = hashtags._ask(key, model, prompt, False)
            scenes = _clean_scenes(_json_from(list(hashtags._texts(answer))[-1]), script)
            if scenes:
                hashtags.worked(i)
                return scenes, f"Gemini ({model}){name}"
            log(f"Gemini {model}{name} changed the narration - trying again")
        except urllib.error.HTTPError as ex:
            body = ex.read().decode("utf-8", "replace")[:300]
            if ex.code in (400, 401, 403) and re.search(r"API.?key|PERMISSION|UNAUTHENTICATED", body, re.I):
                refused.add(i)
                log(f"Gemini key {i + 1} ({hashtags.masked(key)}) was refused - trying the next key")
            elif ex.code == 429:
                log(f"Gemini {model}{name}: out of free requests - trying the next one")
            else:
                log(f"Gemini {model}{name} failed: HTTP {ex.code}")
        except Exception as ex:  # noqa: BLE001 - busy, timeout, bad JSON: next one
            log(f"Gemini {model}{name} failed: {type(ex).__name__} {str(ex)[:120]}")
    if keys:
        log("No Gemini key could plan the scenes")
    if ollama_model:
        try:
            log(f"Planning with the local model {ollama_model}…")
            scenes = _clean_scenes(_json_from(smartcut._ollama_chat(ollama_model, prompt, timeout=900)), script)
            if scenes:
                return scenes, f"Ollama ({ollama_model})"
            log("The local model changed the narration")
        except Exception as ex:  # noqa: BLE001
            log(f"Ollama failed: {type(ex).__name__} {str(ex)[:120]}")
    log("Using one scene per sentence (no AI planner answered)")
    return [{"text": s, "visual": s, "title": "", "hud": None, "pop": "", "transition": "cut"} for s in _sentences(script)], "sentences"


def character_prompt(description, style=DEFAULT_STYLE):
    return (f"{style} character sheet for an animated storytelling series. One character: {description}. "
            "Show the same character 4 times side by side, full body, same size, evenly spaced and not overlapping: "
            "1) front view, 2) three-quarter view, 3) side view, 4) back view. Neutral standing pose. "
            "Plain solid pure white background, no ground shadow, no text, no labels.")


def scene_prompt(scene, character, style=DEFAULT_STYLE, ratio="9:16"):
    if not character:  # no sheet to follow: the style alone keeps the scenes together
        return (f"{style}. {'Vertical 9:16' if ratio == '9:16' else 'Horizontal 16:9'} frame, cinematic composition, "
                f"striking and detailed, no text, no letters. Shot: {scene['visual'].rstrip('.')}.")
    name = character.get("name") or "the hero"
    return (f"Use the same {style} style and the same character {name} from the character sheet. "
            f"{'Vertical 9:16' if ratio == '9:16' else 'Horizontal 16:9'} frame, cinematic composition, expressive, "
            f"no text, no letters. Shot: {scene['visual'].rstrip('.')}.")


def narration_chunks(scenes, limit=700):
    """The narration in pieces of whole scenes, short enough for one TTS run each."""
    chunks, cur = [], ""
    for s in scenes:
        t = s["text"].strip()
        if cur and len(cur) + 1 + len(t) > limit:
            chunks.append(cur)
            cur = t
        else:
            cur = f"{cur} {t}".strip()
    if cur:
        chunks.append(cur)
    return chunks


def join_audio(ffmpeg, parts, dst, gap=0.25):
    if len(parts) == 1:
        shutil.copyfile(parts[0], dst)
        return dst
    inputs, labels = [], []
    for i, p in enumerate(parts):
        inputs += ["-i", p]
        labels.append(f"[{i}:a]aresample=48000,apad=pad_dur={gap}[p{i}]")
    graph = ";".join(labels) + ";" + "".join(f"[p{i}]" for i in range(len(parts))) + f"concat=n={len(parts)}:v=0:a=1[a]"
    r = editor._run([ffmpeg, "-hide_banner", "-v", "error", "-y", *inputs, "-filter_complex", graph, "-map", "[a]", dst])
    if r.returncode != 0:
        raise RuntimeError("Joining the narration failed: " + r.stderr.strip()[-200:])
    return dst
