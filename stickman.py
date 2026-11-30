"""Stickman video: a narration becomes a vertical stickman animation where every frame is drawn with code (OpenCV) -
no AI pictures. A planner (Gemini, else the local model) splits the script into scenes and picks one of the scene
templates below for each; the scenes are timed on the narration's word timestamps; text (labels, captions) is an ASS
layer burned in by ffmpeg; synthesized sound effects and the music play under the voice."""
import json
import math
import os
import re
import shutil
import subprocess
import tempfile
import wave

import cv2
import numpy as np

import editor
import story

W, H, FPS = 1080, 1920, 30
# "Painted by Flow": Flow paints every scene (16:9) with stick figure characters. The art style is the character's:
# it is kept with the character sheet, and every scene of a video with that character is drawn the same way.
PAINT_STYLE = ("2D hand-drawn cartoon storybook illustration, thick clean black outlines, richly detailed painted "
               "backgrounds, muted desaturated colours, moody cinematic lighting, characters are simple stick figures "
               "with big round heads and thin black stick limbs")
PAINT_STYLES = {
    "dark": ("Dark painted — survival, horror, drama", PAINT_STYLE),
    "ink": ("Ink explainer — history, facts, documentaries",
            "simple hand-drawn ink illustration on warm cream paper, like an animated history explainer: clean black "
            "ink outlines, flat muted colours with a few soft accents, light paper texture, simple uncluttered "
            "backgrounds that show only the key places and objects, characters are simple stick figures with big round "
            "white heads, small black dot eyes and thin black stick limbs, light gentle humour"),
}


def paint_character(looks):
    return f"a stick figure with a big round white head, small black dot eyes and thin black stick limbs; {looks}"


YT_THUMB_PROMPT = """You design the YouTube thumbnail (16:9) of the animated video "{title}". It has to make people click.
The pictures are numbered from 1: they are scenes of the video. Pick the one that shows the main character best.
Then write the prompt for an image AI that gets that picture (and the character sheet) as its reference:
- TEXT: 2-5 huge words in CAPITALS built on the title (keep its key words; for "30 Days After the Nuclear War":
  "30 DAYS AFTER NUCLEAR WAR"), bold white letters with a thick black outline, one key word in red or yellow, stacked
  on 2-3 lines on the left third, never over the face. Write the text in the prompt exactly, inside double quotes.
- PICTURE: the main character big on the right (head and shoulders fill about half the frame), with an extreme
  emotion (terrified, screaming, eyes wide, sweat), turned toward the danger; the most dramatic danger of the story
  made huge behind them (for a nuclear war: a giant glowing mushroom cloud over a burning city); a dark background with
  hot orange and red light, a bright rim light around the character, sparks and ash in the air, strong contrast,
  one clear focal point, readable as a tiny image.
- STYLE: the same art style as the reference picture: 2D hand-drawn cartoon, thick black outlines, painted
  background, the stick figure with its big round white head. Only the text in quotes, no other letters.
Answer with JSON only: {{"frame": 1, "text": "THE TEXT", "prompt": "..."}}

What the video tells:
{story}"""


def youtube_thumbnail_plan(gemini_keys, title, story, frames, log):
    """(index of the reference picture, thumbnail text, Flow prompt) for a long video's thumbnail, or None."""
    import base64
    import smartcut
    parts = [{"type": "text", "text": YT_THUMB_PROMPT.format(title=title, story=(story or "")[:3000])}]
    for k, f in enumerate(frames):
        with open(f, "rb") as fh:
            parts += [{"type": "text", "text": f"Picture {k + 1}"},
                      {"type": "image", "data": base64.b64encode(fh.read()).decode("ascii"), "mime_type": "image/jpeg"}]
    got = smartcut._gemini_json(gemini_keys, parts, log, "Thumbnail", task="thumbnail")
    if not got or not str(got.get("prompt") or "").strip():
        return None
    try:
        idx = min(max(int(got.get("frame") or 1), 1), len(frames)) - 1
    except (TypeError, ValueError):
        idx = 0
    return idx, str(got.get("text") or "").strip(), str(got["prompt"]).strip()
GROUND = 1420  # feet of the characters: the captions sit below
AA = cv2.LINE_AA


class Cancelled(Exception):
    pass


def _bgr(rgb):
    return (rgb[2], rgb[1], rgb[0])


# colour styles: (r, g, b)
PALETTES = {
    "emerald": {"label": "Emerald — green & gold", "top": (24, 78, 52), "bot": (8, 30, 20), "ground": (12, 38, 27),
                "accent": (245, 205, 70), "shirt": (235, 95, 60), "shirt2": (236, 236, 228), "sky1": (150, 210, 185),
                "sky2": (40, 120, 85), "city": (25, 80, 55), "win": (240, 225, 140), "night1": (10, 22, 38),
                "night2": (18, 40, 34), "warm": (250, 190, 120)},
    "ember": {"label": "Ember — red & coal, for drama", "top": (92, 30, 20), "bot": (30, 10, 8), "ground": (36, 12, 10),
              "accent": (255, 175, 60), "shirt": (235, 85, 50), "shirt2": (240, 228, 205), "sky1": (250, 170, 110),
              "sky2": (130, 50, 35), "city": (62, 22, 16), "win": (255, 190, 90), "night1": (22, 8, 10),
              "night2": (52, 16, 12), "warm": (255, 150, 80)},
    "arctic": {"label": "Arctic — cold blue, for science & tech", "top": (22, 54, 86), "bot": (8, 20, 40),
               "ground": (10, 26, 46), "accent": (120, 220, 255), "shirt": (240, 125, 70), "shirt2": (236, 240, 246),
               "sky1": (175, 215, 240), "sky2": (50, 110, 160), "city": (30, 70, 112), "win": (200, 240, 255),
               "night1": (6, 12, 30), "night2": (16, 34, 60), "warm": (200, 230, 255)},
    "sakura": {"label": "Sakura — peach pink, for love stories", "top": (122, 62, 84), "bot": (50, 22, 36),
               "ground": (62, 28, 42), "accent": (255, 196, 214), "shirt": (90, 170, 225), "shirt2": (255, 150, 175),
               "sky1": (255, 214, 222), "sky2": (205, 122, 152), "city": (150, 80, 112), "win": (255, 236, 200),
               "night1": (30, 14, 34), "night2": (66, 30, 52), "warm": (255, 200, 170)},
    "retro": {"label": "Retro — old film, for nostalgia", "top": (92, 72, 46), "bot": (40, 30, 20), "ground": (46, 36, 26),
              "accent": (240, 200, 120), "shirt": (200, 92, 60), "shirt2": (110, 150, 130), "sky1": (240, 212, 162),
              "sky2": (172, 132, 90), "city": (112, 86, 60), "win": (250, 226, 150), "night1": (28, 22, 18),
              "night2": (58, 44, 30), "warm": (250, 210, 140)},
}

SCENES = {
    "title": "opening card: the date / place / hook in big letters over a city at sunrise",
    "walk": "the hero walks through the city (going somewhere, a normal day)",
    "run": "the hero runs fast (escaping, rushing, chasing a goal)",
    "desk": "the hero works at a desk with a laptop; label = a word or date on the wall board",
    "think": "the hero thinks or dreams; icon (or label) in a thought bubble",
    "talk": "the hero talks with another person; icon (or label) in a speech bubble",
    "crowd": "the hero in front of a crowd (cheering when happy, angry when angry)",
    "clock": "a big clock; label = the time, like 8:15",
    "explosion": "a blinding flash and a huge blast in the distance (bomb, volcano, disaster)",
    "night": "the hero sits alone at night under the moon (sad, lonely, waiting)",
    "travel": "the hero travels; icon = train / car / plane / ship; label = where to, on a sign",
    "sign": "a big sign or headline; label = the place name or headline",
    "celebrate": "the hero jumps for joy with confetti (success, victory)",
    "money": "coins rain down; label = the amount, like $1,000",
    "chart": "a chart going up or down; icon = up / down; label = the number",
    "shock": "the hero is shocked, hands on head (bad news, disaster, surprise)",
    "phone": "the hero looks at a phone; label = the message, a few words",
    "family": "the hero with family at home, hearts (love, home, children)",
}
ICONS = ["home", "money", "heart", "idea", "question", "star", "clock", "warning", "check", "cross", "food", "globe",
         "book", "up", "down", "train", "car", "plane", "ship"]
MOODS = ["happy", "calm", "sad", "shock", "angry"]


def ease(x):
    x = min(max(x, 0.0), 1.0)
    return x * x * (3 - 2 * x)


def gradient(top, bot, h=H):
    t = np.linspace(0, 1, h, dtype=np.float32)[:, None, None]
    img = np.array(_bgr(top), np.float32) * (1 - t) + np.array(_bgr(bot), np.float32) * t
    return np.repeat(img, W, axis=1).astype(np.uint8)


def glow(img, center, radius, rgb, strength=0.8):
    small = np.zeros((H // 8, W // 8, 3), np.uint8)  # blurred at 1/8 size: the same soft light, far faster
    cv2.circle(small, (int(center[0]) // 8, int(center[1]) // 8), max(1, int(radius) // 8), _bgr(rgb), -1, AA)
    small = cv2.GaussianBlur(small, (0, 0), max(1.0, radius * 0.6 / 8))
    layer = cv2.resize(small, (W, H), interpolation=cv2.INTER_LINEAR)
    return cv2.add(img, (layer * strength).astype(np.uint8))


def mix(a, b, k):
    return tuple(int(x + (y - x) * k) for x, y in zip(a, b))


def skyline(img, seed, base, rgb, win=None, scale=1.0, ruined=False):
    rng = np.random.default_rng(seed)
    x = -20
    while x < W + 20:
        w, h = int(rng.integers(70, 150) * scale), int(rng.integers(140, 420) * scale)
        if ruined:
            pts = [(x, base), (x, base - h)] + [(x + w * k // 5, base - h + int(rng.integers(0, max(1, h // 2))))
                                                for k in range(1, 5)]
            pts += [(x + w, base - int(h * rng.uniform(.2, .6))), (x + w, base)]
            cv2.fillPoly(img, [np.array(pts, np.int32)], _bgr(rgb), AA)
        else:
            cv2.rectangle(img, (x, base - h), (x + w, base), _bgr(rgb), -1)
            if win is not None:
                for wy in range(base - h + 20, base - 20, int(34 * scale) + 4):
                    for wx in range(x + 14, x + w - 14, int(28 * scale) + 4):
                        if rng.random() < .45:
                            cv2.rectangle(img, (wx, wy), (wx + int(12 * scale), wy + int(16 * scale)), _bgr(win), -1)
        x += w + int(rng.integers(4, 18))


def particles(img, t, seed, n, rgb, rise=40, size=3, fall=False):
    rng = np.random.default_rng(seed)
    xs, ys, sp, ph = rng.uniform(0, W, n), rng.uniform(0, H, n), rng.uniform(.5, 1.5, n), rng.uniform(0, 6, n)
    for x, y, v, p in zip(xs, ys, sp, ph):
        yy = (y + t * rise * v) % H if fall else (y - t * rise * v) % H
        cv2.circle(img, (int(x + 12 * math.sin(t * v + p)), int(yy)), size, _bgr(rgb), -1, AA)


# ---------- the stickman ----------
def _limb(img, p0, a1, l1, a2, l2, s, accent):
    p0 = np.array(p0, float)
    p1 = p0 + l1 * np.array([math.sin(math.radians(a1)), math.cos(math.radians(a1))])
    p2 = p1 + l2 * np.array([math.sin(math.radians(a1 + a2)), math.cos(math.radians(a1 + a2))])
    pts = [tuple(int(v) for v in p) for p in (p0, p1, p2)]
    for th, c in ((int(17 * s), _bgr(accent)), (int(10 * s), (22, 22, 22))):
        cv2.line(img, pts[0], pts[1], c, th, AA)
        cv2.line(img, pts[1], pts[2], c, th, AA)
    return pts[2]


def stickman(img, x, y, pal, s=1.0, pose="stand", t=0.0, facing=1, face="smile", shirt=None, lean=0.0, blink=None):
    """(x, y) = the feet. Poses: stand, walk, run, sit, jump, cheer (arms up), head (hands on the head), phone,
    point, type (at a desk). Angles count from straight down, positive = the way he faces."""
    f, acc, shirt = facing, pal["accent"], shirt or pal["shirt"]
    sit = pose in ("sit", "type")
    if pose == "jump":
        y -= int(abs(math.sin(t * 5.5)) * 120 * s)
    hip = (x, y - (62 if sit else 112) * s)
    ph = t * 2 * math.pi * (2.6 if pose == "run" else 1.6)
    if sit:
        legs = [(90, -90), (80, -80)]
    elif pose in ("walk", "run"):
        amp = 46 if pose == "run" else 28
        a = amp * math.sin(ph)
        legs = [(a, -max(0, 45 * math.sin(ph + 1.6))), (-a, -max(0, -45 * math.sin(ph + 1.6)))]
    elif pose == "jump":
        legs = [(20, -30), (-20, -10)]
    else:
        legs = [(6, 0), (-6, 0)]
    if pose == "run":
        lean = lean or 22
    neck = (x + lean * s * f, y - (165 if sit else 215) * s)
    sh = (neck[0], neck[1] + 14 * s)
    sw = (34 if pose == "run" else 24) * math.sin(ph)
    arms = {"walk": ((-sw, -15), (sw, -15)), "run": ((-sw - 20, -70), (sw + 20, -70)),
            "cheer": ((150 + 10 * math.sin(t * 6), -10), (160 + 10 * math.sin(t * 6 + 1), -10)),
            "jump": ((155, -10), (165, -10)), "head": ((140, -120), (150, -120)),
            "phone": ((-10, -10), (60, -120)), "point": ((-10, -10), (115 + 4 * math.sin(t * 3), 0)),
            "type": ((60, -40), (70 + 6 * math.sin(t * 14), -50)), "sit": ((30, -40), (40, -40))
            }.get(pose, ((-8 + 3 * math.sin(t * 2), -15), (8 + 3 * math.sin(t * 2 + 1), -15)))
    _limb(img, hip, legs[1][0] * f, 55 * s, legs[1][1] * f, 55 * s, s, acc)
    _limb(img, sh, arms[0][0] * f, 46 * s, arms[0][1] * f, 44 * s, s, acc)
    torso = np.array([(neck[0] - 27 * s, neck[1] + 4 * s), (neck[0] + 27 * s, neck[1] + 4 * s),
                      (hip[0] + 21 * s, hip[1] + 6 * s), (hip[0] - 21 * s, hip[1] + 6 * s)], np.int32)
    cv2.fillPoly(img, [torso], _bgr(shirt), AA)
    for dx in (-20, 20):
        cv2.circle(img, (int(neck[0] + dx * s), int(neck[1] + 12 * s)), int(12 * s), _bgr(shirt), -1, AA)
    _limb(img, hip, legs[0][0] * f, 55 * s, legs[0][1] * f, 55 * s, s, acc)
    hand = _limb(img, sh, arms[1][0] * f, 46 * s, arms[1][1] * f, 44 * s, s, acc)
    if pose == "phone":
        cv2.rectangle(img, (hand[0] - int(14 * s), hand[1] - int(40 * s)), (hand[0] + int(14 * s), hand[1] + int(4 * s)),
                      (30, 30, 30), -1, AA)
    bob = 3 * s * math.sin(t * 2.4) if pose in ("stand", "sit", "type", "phone", "point") else 0
    c = (int(neck[0] + 2 * f * s), int(neck[1] - 40 * s + bob))
    r = int(40 * s)
    cv2.circle(img, c, r + int(5 * s), _bgr(acc), -1, AA)
    cv2.circle(img, c, r, (12, 14, 12), -1, AA)
    ex = int(6 * f * s)
    blink = (t % 3.1) < 0.12 if blink is None else blink
    white = (240, 245, 245)
    for dx in (-13, 13):
        e = (c[0] + int(dx * s) + ex, c[1] - int(6 * s))
        if blink and face != "shock":
            cv2.line(img, (e[0] - int(5 * s), e[1]), (e[0] + int(5 * s), e[1]), white, max(1, int(3 * s)), AA)
        else:
            cv2.circle(img, e, int((8 if face == "shock" else 5.5) * s), white, -1, AA)
    m = (c[0] + ex, c[1] + int(14 * s))
    th = max(1, int(3 * s))
    if face == "shock":
        cv2.circle(img, m, int(7 * s), white, th, AA)
    elif face == "sad":
        cv2.ellipse(img, (m[0], m[1] + int(8 * s)), (int(11 * s), int(7 * s)), 0, 200, 340, white, th, AA)
    elif face == "angry":
        cv2.line(img, (m[0] - int(10 * s), m[1] + int(2 * s)), (m[0] + int(10 * s), m[1] + int(2 * s)), white, th, AA)
        for dx, k in ((-13, 1), (13, -1)):
            e = (c[0] + int(dx * s) + ex, c[1] - int(18 * s))
            cv2.line(img, (e[0] - int(8 * s), e[1] - int(4 * s * k)), (e[0] + int(8 * s), e[1] + int(4 * s * k)), white, th, AA)
    elif face == "calm":
        cv2.line(img, (m[0] - int(8 * s), m[1]), (m[0] + int(8 * s), m[1]), white, th, AA)
    else:
        cv2.ellipse(img, (m[0], m[1] - int(4 * s)), (int(12 * s), int(8 * s)), 0, 20, 160, white, th, AA)
    return c


def face_for(mood):
    return {"happy": "smile", "calm": "calm", "sad": "sad", "shock": "shock", "angry": "angry"}.get(mood, "smile")


# ---------- icons (thought / speech bubbles) ----------
def icon(img, kind, cx, cy, s, pal):
    def P(*pts):
        return np.array([(int(cx + x * s), int(cy + y * s)) for x, y in pts], np.int32)
    red, gold, dark, green = _bgr((210, 70, 55)), _bgr((245, 190, 50)), (40, 40, 40), _bgr((70, 170, 90))
    if kind == "home":
        cv2.fillPoly(img, [P((-70, 5), (0, -60), (70, 5))], red, AA)
        cv2.rectangle(img, (int(cx - 52 * s), int(cy + 5 * s)), (int(cx + 52 * s), int(cy + 75 * s)), _bgr((240, 160, 70)), -1, AA)
        cv2.rectangle(img, (int(cx - 14 * s), int(cy + 32 * s)), (int(cx + 14 * s), int(cy + 75 * s)), _bgr((110, 70, 40)), -1, AA)
    elif kind == "money":
        cv2.circle(img, (cx, cy), int(62 * s), gold, -1, AA)
        cv2.circle(img, (cx, cy), int(50 * s), _bgr((220, 160, 30)), int(5 * s), AA)
        cv2.putText(img, "$", (int(cx - 24 * s), int(cy + 28 * s)), cv2.FONT_HERSHEY_DUPLEX, 2.4 * s, _bgr((160, 110, 10)), int(6 * s), AA)
    elif kind == "heart":
        cv2.circle(img, (int(cx - 28 * s), int(cy - 15 * s)), int(32 * s), red, -1, AA)
        cv2.circle(img, (int(cx + 28 * s), int(cy - 15 * s)), int(32 * s), red, -1, AA)
        cv2.fillPoly(img, [P((-58, -2), (58, -2), (0, 62))], red, AA)
    elif kind == "idea":
        cv2.circle(img, (cx, int(cy - 15 * s)), int(48 * s), gold, -1, AA)
        cv2.rectangle(img, (int(cx - 22 * s), int(cy + 30 * s)), (int(cx + 22 * s), int(cy + 62 * s)), (120, 120, 120), -1, AA)
        for a in range(-150, -20, 32):
            r0, r1 = 62 * s, 84 * s
            ar = math.radians(a)
            cv2.line(img, (int(cx + r0 * math.cos(ar)), int(cy - 15 * s + r0 * math.sin(ar))),
                     (int(cx + r1 * math.cos(ar)), int(cy - 15 * s + r1 * math.sin(ar))), gold, int(6 * s), AA)
    elif kind == "question":
        cv2.ellipse(img, (cx, int(cy - 25 * s)), (int(36 * s), int(36 * s)), 0, 180, 405, dark, int(14 * s), AA)
        cv2.line(img, (cx, int(cy + 8 * s)), (cx, int(cy + 30 * s)), dark, int(14 * s), AA)
        cv2.circle(img, (cx, int(cy + 58 * s)), int(9 * s), dark, -1, AA)
    elif kind == "star":
        pts = [(math.sin(math.radians(k * 36)) * (70 if k % 2 == 0 else 30), -math.cos(math.radians(k * 36)) * (70 if k % 2 == 0 else 30))
               for k in range(10)]
        cv2.fillPoly(img, [P(*pts)], gold, AA)
    elif kind == "clock":
        cv2.circle(img, (cx, cy), int(62 * s), dark, int(8 * s), AA)
        cv2.line(img, (cx, cy), (cx, int(cy - 40 * s)), dark, int(8 * s), AA)
        cv2.line(img, (cx, cy), (int(cx + 30 * s), cy), dark, int(8 * s), AA)
    elif kind == "warning":
        cv2.fillPoly(img, [P((0, -65), (70, 55), (-70, 55))], gold, AA)
        cv2.line(img, (cx, int(cy - 25 * s)), (cx, int(cy + 15 * s)), dark, int(12 * s), AA)
        cv2.circle(img, (cx, int(cy + 36 * s)), int(7 * s), dark, -1, AA)
    elif kind == "check":
        cv2.polylines(img, [P((-50, 0), (-12, 40), (55, -45))], False, green, int(20 * s), AA)
    elif kind == "cross":
        cv2.line(img, (int(cx - 45 * s), int(cy - 45 * s)), (int(cx + 45 * s), int(cy + 45 * s)), red, int(20 * s), AA)
        cv2.line(img, (int(cx + 45 * s), int(cy - 45 * s)), (int(cx - 45 * s), int(cy + 45 * s)), red, int(20 * s), AA)
    elif kind == "food":
        cv2.ellipse(img, (cx, int(cy + 5 * s)), (int(70 * s), int(50 * s)), 0, 0, 180, _bgr((235, 235, 230)), -1, AA)
        cv2.ellipse(img, (cx, int(cy + 5 * s)), (int(70 * s), int(14 * s)), 0, 0, 360, _bgr((240, 200, 120)), -1, AA)
        for dx in (-25, 0, 25):
            cv2.line(img, (int(cx + dx * s), int(cy - 20 * s)), (int(cx + (dx + 8) * s), int(cy - 55 * s)), (170, 170, 170), int(4 * s), AA)
    elif kind == "globe":
        cv2.circle(img, (cx, cy), int(62 * s), _bgr((70, 140, 220)), -1, AA)
        cv2.ellipse(img, (int(cx - 15 * s), int(cy - 10 * s)), (int(25 * s), int(30 * s)), 20, 0, 360, green, -1, AA)
        cv2.ellipse(img, (int(cx + 28 * s), int(cy + 22 * s)), (int(18 * s), int(22 * s)), -20, 0, 360, green, -1, AA)
    elif kind == "book":
        cv2.fillPoly(img, [P((-70, -40), (0, -25), (0, 55), (-70, 40))], _bgr((80, 130, 210)), AA)
        cv2.fillPoly(img, [P((70, -40), (0, -25), (0, 55), (70, 40))], _bgr((100, 150, 230)), AA)
    elif kind in ("up", "down"):
        k = -1 if kind == "up" else 1
        cv2.fillPoly(img, [P((0, 60 * k), (-55, 0), (-22, 0), (-22, -60 * k), (22, -60 * k), (22, 0), (55, 0))],
                     green if kind == "up" else red, AA)
    elif kind in ("train", "car", "plane", "ship"):
        cv2.rectangle(img, (int(cx - 60 * s), int(cy - 30 * s)), (int(cx + 60 * s), int(cy + 30 * s)), _bgr(pal["shirt2"]), -1, AA)


def bubble(img, cx, cy, r, k, tail=None, thought=True):
    if k <= 0:
        return
    r = int(r * k)
    white = (245, 248, 248)
    if tail:
        if thought:
            for j, (tx, ty, rr) in enumerate(tail):
                cv2.circle(img, (int(tx), int(ty)), int(rr * k), white, -1, AA)
        else:
            cv2.fillPoly(img, [np.array([(cx - 30, cy + r - 20), (cx + 30, cy + r - 20), tail[0][:2]], np.int32)], white, AA)
    cv2.ellipse(img, (cx, cy), (int(r * 1.25), r), 0, 0, 360, white, -1, AA)


# ---------- the scenes: static(c) builds the background once, draw(c, img) adds what moves ----------
class Ctx:
    def __init__(self, scene, pal, i, a, b):
        self.s, self.p, self.i, self.a, self.b = scene, pal, i, a, b
        self.d = max(b - a, 0.1)
        self.night = scene.get("time") == "night"
        self.face = face_for(scene.get("mood"))
        self.t = 0.0
        self.T = 0.0


def bg_room(c):
    p = c.p
    img = gradient(p["top"], p["bot"])
    win = (110, 420, 520, 900)
    sky = gradient(p["night1"], p["night2"]) if c.night else gradient(p["sky1"], p["sky2"])
    img[win[1]:win[3], win[0]:win[2]] = sky[win[1]:win[3], win[0]:win[2]]
    sub = img[win[1]:win[3], win[0]:win[2]].copy()
    tmp = np.zeros((H, W, 3), np.uint8)
    tmp[win[1]:win[3], win[0]:win[2]] = sub
    skyline(tmp, 21 + c.i, win[3], mix(p["city"], p["sky2"], .3), p["win"] if c.night else None, scale=.6)
    img[win[1]:win[3], win[0]:win[2]] = tmp[win[1]:win[3], win[0]:win[2]]
    if c.night:
        cv2.circle(img, (440, 500), 34, _bgr((235, 235, 215)), -1, AA)
    frame = _bgr(mix(p["top"], (0, 0, 0), .4))
    cv2.rectangle(img, (win[0], win[1]), (win[2], win[3]), frame, 14)
    cv2.line(img, ((win[0] + win[2]) // 2, win[1]), ((win[0] + win[2]) // 2, win[3]), frame, 10)
    cv2.rectangle(img, (0, GROUND), (W, H), _bgr(p["ground"]), -1)
    return img


def bg_city(c, warm=False):
    p = c.p
    if c.night:
        img = gradient(p["night1"], p["night2"])
        cv2.circle(img, (820, 380), 64, _bgr((235, 235, 215)), -1, AA)
    elif warm:
        img = gradient(p["warm"], p["sky2"])
        img = glow(img, (540, 1050), 170, mix(p["warm"], (255, 255, 230), .5), 1.0)
        cv2.circle(img, (540, 1060), 110, _bgr(mix(p["warm"], (255, 255, 235), .7)), -1, AA)
    else:
        img = gradient(p["sky1"], p["sky2"])
    skyline(img, 7 + c.i, GROUND - 40, mix(p["city"], p["sky2"] if not c.night else p["night2"], .45), None, scale=.8)
    skyline(img, 11 + c.i, GROUND, p["city"], p["win"])
    cv2.rectangle(img, (0, GROUND), (W, H), _bgr(p["ground"]), -1)
    cv2.rectangle(img, (0, GROUND), (W, GROUND + 14), _bgr(mix(p["ground"], p["city"], .6)), -1)
    return img


def bg_plain(c, top=None, bot=None):
    p = c.p
    img = gradient(top or p["top"], bot or p["bot"])
    cv2.rectangle(img, (0, GROUND), (W, H), _bgr(p["ground"]), -1)
    return img


def sc_title(c, img):
    particles(img, c.T, 1, 40, (255, 240, 200), 25, 2)
    return img


def sc_walk(c, img):
    dist = min(760, 230 * c.d)
    x = 540 - dist / 2 + dist * c.t / c.d
    stickman(img, int(x), GROUND + 30, c.p, 1.3, "walk", c.t, face=c.face)
    return img


def sc_run(c, img):
    img = np.roll(img, -int(c.t * 520) % W, axis=1)
    for k in range(9):  # speed lines
        y = 300 + k * 120 + 40 * math.sin(k * 7)
        x = (W - (c.t * 1800 + k * 260) % (W + 400)) + 200
        cv2.line(img, (int(x), int(y)), (int(x + 220), int(y)), (235, 240, 240), 5, AA)
    stickman(img, 520, GROUND + 30, c.p, 1.3, "run", c.t, face=c.face)
    particles(img, c.t, 3, 12, mix(c.p["ground"], (255, 255, 255), .4), 0, 4)
    return img


def sc_desk(c, img):
    p = c.p
    cv2.rectangle(img, (650, 470), (900, 760), _bgr((245, 240, 225)), -1, AA)  # wall board
    cv2.rectangle(img, (650, 470), (900, 530), _bgr((200, 60, 50)), -1, AA)
    if not c.s.get("label"):
        for k in range(4):
            cv2.line(img, (680, 580 + k * 42), (870 - 30 * (k % 2), 580 + k * 42), (150, 150, 150), 8, AA)
    cv2.rectangle(img, (380, 1180), (1000, 1210), _bgr((120, 80, 50)), -1)
    cv2.rectangle(img, (410, 1210), (435, GROUND), _bgr((100, 65, 40)), -1)
    cv2.rectangle(img, (945, 1210), (970, GROUND), _bgr((100, 65, 40)), -1)
    img = glow(img, (690, 1080), 160, p["accent"], .25)
    cv2.fillPoly(img, [np.array([(600, 1180), (780, 1180), (760, 1050), (620, 1050)], np.int32)], (40, 40, 40), AA)
    cv2.fillPoly(img, [np.array([(612, 1170), (768, 1170), (750, 1062), (630, 1062)], np.int32)],
                 _bgr(mix(p["accent"], (255, 255, 255), .5)), AA)
    stickman(img, 330, GROUND, p, 1.3, "type", c.t, face=c.face)
    return img


def _bubble_icon(c, img, cx, cy, thought, tail):
    k = ease((c.t - 0.25) / 0.35)
    bubble(img, cx, cy, 165, k, tail, thought)
    if k > .7 and c.s.get("icon") and not c.s.get("label"):
        icon(img, c.s["icon"], cx, cy + int(6 * math.sin(c.t * 3)), 1.15, c.p)


def sc_think(c, img):
    head = stickman(img, 330, GROUND + 30, c.p, 1.35, "point" if c.s.get("mood") == "happy" else "stand", c.t,
                    face=c.face)
    _bubble_icon(c, img, 690, 780, True, [(head[0] + 70, head[1] - 80, 18), (head[0] + 130, head[1] - 150, 28)])
    particles(img, c.T, 4, 25, mix(c.p["accent"], (255, 255, 255), .5), 20, 2)
    return img


def sc_talk(c, img):
    stickman(img, 300, GROUND + 30, c.p, 1.3, "point", c.t, face=c.face)
    stickman(img, 780, GROUND + 30, c.p, 1.3, "stand", c.t + 1.3, facing=-1, shirt=c.p["shirt2"])
    _bubble_icon(c, img, 560, 780, False, [(380, 1000, 0)])
    return img


def sc_crowd(c, img):
    p = c.p
    cheer = c.s.get("mood") in ("happy", "calm", "", None)
    img = glow(img, (540, 900), 300, p["accent"], .35)
    cv2.rectangle(img, (260, GROUND - 60), (820, GROUND - 10), _bgr(mix(p["ground"], p["accent"], .3)), -1)
    stickman(img, 540, GROUND - 60, p, 1.4, "cheer" if cheer else "head", c.t, face=c.face)
    for row, (y, s, n) in enumerate(((1700, 1.1, 7), (1890, 1.3, 6))):  # the crowd, in front of the stage
        for k in range(n):
            x = int((k + .5) * W / n + (40 if row else 0))
            stickman(img, x, y, p, s, "cheer" if cheer else "stand", c.t + k * .7, facing=1 if x < 540 else -1,
                     face="smile" if cheer else "angry", shirt=mix(p["shirt2"], p["bot"], .35 + .1 * (k % 3)), blink=False)
    return img


def sc_clock(c, img):
    lab = re.search(r"(\d{1,2})[:.h](\d{2})", c.s.get("label") or "")
    hh, mm = (int(lab.group(1)), int(lab.group(2))) if lab else (7, 30)
    cen, R = (540, 860), int(330 * (1 + .04 * ease(c.t / c.d)))
    img = glow(img, cen, R, c.p["accent"], .35)
    cv2.circle(img, cen, R + 18, _bgr(c.p["accent"]), -1, AA)
    cv2.circle(img, cen, R, _bgr((245, 240, 225)), -1, AA)
    for k in range(60):
        a = math.radians(k * 6)
        r0 = R - (40 if k % 5 == 0 else 20)
        cv2.line(img, (int(cen[0] + r0 * math.sin(a)), int(cen[1] - r0 * math.cos(a))),
                 (int(cen[0] + (R - 10) * math.sin(a)), int(cen[1] - (R - 10) * math.cos(a))), (22, 22, 22),
                 8 if k % 5 == 0 else 3, AA)

    def hand(deg, length, th, col):
        a = math.radians(deg)
        cv2.line(img, cen, (int(cen[0] + length * math.sin(a)), int(cen[1] - length * math.cos(a))), col, th, AA)
    hand((hh % 12) * 30 + mm * .5, R * .5, 18, (22, 22, 22))
    hand(mm * 6, R * .78, 12, (22, 22, 22))
    hand(int(c.t) * 6 + 300, R * .85, 4, _bgr((200, 60, 50)))
    cv2.circle(img, cen, 16, (22, 22, 22), -1, AA)
    return img


def sc_explosion(c, img):
    k = ease((c.t - 0.15) / max(1.0, c.d * .7))
    img = glow(img, (560, 1200), int(120 + 260 * k), (255, 200, 120), .9)
    layer = img.copy()
    top = 1210 - int(620 * k)
    cv2.rectangle(layer, (560 - int(45 * k), top + 80), (560 + int(45 * k), 1210), _bgr((170, 140, 120)), -1, AA)
    for j, (dx, dy, r) in enumerate([(0, 0, 190), (-150, 40, 130), (150, 40, 130), (-80, -70, 140), (90, -80, 140), (0, 90, 120)]):
        col = (250, 170 - j * 8, 90) if k < .5 else (200 - j * 6, 170 - j * 6, 150 - j * 6)
        cv2.circle(layer, (560 + int(dx * k), top + int(dy * k)), max(1, int(r * k)), _bgr(col), -1, AA)
    img = cv2.addWeighted(layer, .95, img, .05, 0)
    r = int(c.t * 900)
    cv2.ellipse(img, (560, 1260), (r, r // 4), 0, 180, 360, (220, 245, 255), 10, AA)
    skyline(img, 31, GROUND, (40, 30, 28))
    cv2.rectangle(img, (0, GROUND), (W, H), _bgr((30, 22, 20)), -1)
    return img


def sc_night(c, img):
    particles(img, c.T, 5, 50, (255, 245, 210), 6, 2)
    if c.s.get("mood") in ("sad", "shock", "angry"):
        particles(img, c.T, 6, 40, (255, 140, 50), 90, 3)
    img = glow(img, (520, GROUND - 60), 160, c.p["accent"], .18 + .06 * math.sin(c.T * 3))
    stickman(img, 520, GROUND + 10, c.p, 1.2, "sit", c.t, face=c.face if c.s.get("mood") else "sad")
    return img


def sc_travel(c, img):
    p, kind = c.p, c.s.get("icon") if c.s.get("icon") in ("car", "plane", "ship") else "train"
    t = c.t
    if kind == "plane":
        for k in range(6):  # clouds
            x = int((k * 260 - t * 500) % 1500) - 200
            y = 300 + (k * 197) % 900
            for dx, r in ((0, 60), (55, 75), (115, 55)):
                cv2.circle(img, (x + dx, y), r, (245, 245, 245), -1, AA)
        y = 900 + int(12 * math.sin(t * 2))
        cv2.ellipse(img, (540, y), (330, 70), 0, 0, 360, _bgr(p["shirt2"]), -1, AA)
        cv2.fillPoly(img, [np.array([(480, y), (660, y), (560, y + 200)], np.int32)], _bgr(mix(p["shirt2"], (0, 0, 0), .2)), AA)
        cv2.fillPoly(img, [np.array([(220, y - 10), (290, y - 10), (230, y - 140)], np.int32)], _bgr(p["accent"]), AA)
        for wx in range(330, 800, 70):
            cv2.circle(img, (wx, y - 15), 18, _bgr((170, 210, 235)), -1, AA)
        stickman_head(img, (680, y - 15), p, .4, c.t)
        return img
    if kind == "ship":
        y = 1180 + int(16 * math.sin(t * 1.6))
        cv2.fillPoly(img, [np.array([(200, y), (880, y), (800, y + 150), (280, y + 150)], np.int32)], _bgr(mix(p["shirt"], (0, 0, 0), .2)), AA)
        cv2.rectangle(img, (380, y - 140), (700, y), _bgr(p["shirt2"]), -1, AA)
        cv2.rectangle(img, (560, y - 260), (620, y - 140), _bgr(p["accent"]), -1, AA)
        stickman(img, 460, y, p, 1.0, "stand", c.t, face=c.face)
        for k in range(3):
            yy = GROUND + 10 + k * 60
            pts = [(x, yy + int(14 * math.sin(x / 60 + t * 3 + k))) for x in range(0, W + 40, 40)]
            cv2.polylines(img, [np.array(pts, np.int32)], False, _bgr(mix(p["sky2"], (255, 255, 255), .4)), 8, AA)
        return img
    for k in range(8):  # poles
        x = int((k * 200 - t * 900) % 1600) - 200
        cv2.line(img, (x, 940), (x, GROUND), _bgr((50, 40, 35)), 8, AA)
    for k in range(30):
        x = int((k * 60 - t * 900) % 1800) - 60
        cv2.rectangle(img, (x, GROUND + 100), (x + 26, GROUND + 118), _bgr((80, 60, 45)), -1)
    cv2.line(img, (0, GROUND + 96), (W, GROUND + 96), (150, 150, 150), 6)
    bob = int(3 * math.sin(c.T * 20))
    if kind == "car":
        cv2.rectangle(img, (230, GROUND - 120 + bob), (850, GROUND + 40 + bob), _bgr(p["shirt"]), -1, AA)
        cv2.fillPoly(img, [np.array([(330, GROUND - 120 + bob), (420, GROUND - 230 + bob), (680, GROUND - 230 + bob), (760, GROUND - 120 + bob)], np.int32)], _bgr(p["shirt"]), AA)
        cv2.fillPoly(img, [np.array([(360, GROUND - 125 + bob), (432, GROUND - 210 + bob), (530, GROUND - 210 + bob), (530, GROUND - 125 + bob)], np.int32)], _bgr((205, 230, 235)), AA)
        stickman_head(img, (470, GROUND - 160 + bob), p, .6, c.t)
        for wx in (360, 720):
            cv2.circle(img, (wx, GROUND + 50), 50, (22, 22, 22), -1, AA)
            cv2.circle(img, (wx, GROUND + 50), 20, (150, 150, 150), -1, AA)
        return img
    cv2.rectangle(img, (60, GROUND - 240 + bob), (1020, GROUND + 80 + bob), _bgr(mix(p["city"], p["shirt2"], .2)), -1, AA)
    cv2.rectangle(img, (60, GROUND - 240 + bob), (1020, GROUND - 205 + bob), _bgr(p["accent"]), -1, AA)
    for wx in (120, 380, 640):
        cv2.rectangle(img, (wx, GROUND - 170 + bob), (wx + 200, GROUND - 20 + bob), _bgr((210, 235, 225)), -1, AA)
    stickman_head(img, (480, GROUND - 90 + bob), p, .75, c.t)
    for wx in (180, 900):
        cv2.circle(img, (wx, GROUND + 85 + bob), 38, (22, 22, 22), -1, AA)
    if c.s.get("label"):
        sign_board(img, c, start=.55)
    return img


def stickman_head(img, center, pal, s, t):
    cv2.rectangle(img, (center[0] - int(30 * s), center[1] + int(40 * s)), (center[0] + int(30 * s), center[1] + int(110 * s)),
                  _bgr(pal["shirt"]), -1, AA)
    r = int(40 * s)
    cv2.circle(img, center, r + max(2, int(5 * s)), _bgr(pal["accent"]), -1, AA)
    cv2.circle(img, center, r, (12, 14, 12), -1, AA)
    white = (240, 245, 245)
    for dx in (-13, 13):
        cv2.circle(img, (center[0] + int((dx + 6) * s), center[1] - int(6 * s)), max(2, int(5.5 * s)), white, -1, AA)
    cv2.ellipse(img, (center[0] + int(6 * s), center[1] + int(10 * s)), (int(12 * s), int(8 * s)), 0, 20, 160, white,
                max(1, int(3 * s)), AA)


SIGN_BOX = (190, 560, 890, 820)


def sign_board(img, c, start=0.15):
    k = ease((c.t - c.d * start) / .3) if start > .2 else ease((c.t - start) / .3)
    if k <= 0:
        return
    drop = int((1 - k) * -700)
    x0, y0, x1, y1 = SIGN_BOX
    cv2.line(img, (x0 + 160, 0), (x0 + 160, y0 + drop), (30, 30, 30), 6, AA)
    cv2.line(img, (x1 - 160, 0), (x1 - 160, y0 + drop), (30, 30, 30), 6, AA)
    cv2.rectangle(img, (x0, y0 + drop), (x1, y1 + drop), (245, 248, 248), -1, AA)
    cv2.rectangle(img, (x0, y0 + drop), (x1, y1 + drop), _bgr((200, 60, 50)), 12, AA)


def sc_sign(c, img):
    sign_board(img, c)
    stickman(img, 380, GROUND + 30, c.p, 1.3, "point", c.t, face=c.face)
    return img


def confetti(img, t, seed, n=70):
    rng = np.random.default_rng(seed)
    cols = [(245, 205, 70), (235, 95, 60), (90, 170, 225), (120, 210, 120), (255, 150, 175)]
    for k in range(n):
        x = rng.uniform(0, W) + 40 * math.sin(t * rng.uniform(1, 3) + k)
        y = (rng.uniform(-H, 0) + t * rng.uniform(250, 450)) % (H + 100) - 50
        a = t * rng.uniform(2, 6) + k
        dx, dy = 14 * math.cos(a), 7 * math.sin(a)
        cv2.line(img, (int(x - dx), int(y - dy)), (int(x + dx), int(y + dy)), _bgr(cols[k % len(cols)]), 8, AA)


def sc_celebrate(c, img):
    img = glow(img, (540, 1050), 360, c.p["accent"], .4)
    stickman(img, 540, GROUND + 30, c.p, 1.5, "jump", c.t, face="smile")
    confetti(img, c.t, c.i)
    return img


def sc_money(c, img):
    rng = np.random.default_rng(c.i)
    img = glow(img, (540, 1000), 320, (245, 205, 70), .35)
    for k in range(int(30 * min(1, c.t / c.d + .3))):  # the pile grows
        x, y = int(240 + rng.uniform(0, 600)), int(GROUND + 20 - rng.uniform(0, 140) * (1 - abs(rng.uniform(-1, 1))))
        cv2.ellipse(img, (x, y), (44, 16), 0, 0, 360, _bgr((220, 165, 30)), -1, AA)
        cv2.ellipse(img, (x, y - 5), (44, 16), 0, 0, 360, _bgr((250, 205, 60)), -1, AA)
    for k in range(26):
        x = rng.uniform(80, W - 80)
        y = (rng.uniform(-H, 0) + c.t * rng.uniform(500, 800)) % (GROUND + 100) - 60
        w = abs(math.cos(c.t * 5 + k)) * 40 + 6
        cv2.ellipse(img, (int(x), int(y)), (int(w), 40), 0, 0, 360, _bgr((250, 205, 60)), -1, AA)
        cv2.ellipse(img, (int(x), int(y)), (int(w), 40), 0, 0, 360, _bgr((200, 140, 20)), 4, AA)
    stickman(img, 540, GROUND - 60, c.p, 1.3, "cheer" if c.s.get("mood") != "shock" else "head", c.t, face=c.face)
    return img


def sc_chart(c, img):
    p = c.p
    x0, y0, x1, y1 = 150, 560, 930, 1180
    cv2.rectangle(img, (x0 - 30, y0 - 30), (x1 + 30, y1 + 30), (245, 245, 240), -1, AA)
    for k in range(5):
        y = y0 + k * (y1 - y0) // 4
        cv2.line(img, (x0, y), (x1, y), (215, 215, 210), 3, AA)
    down = c.s.get("icon") == "down" or c.s.get("mood") in ("sad", "shock")
    rng = np.random.default_rng(c.i)
    n = 9
    ys = np.cumsum(rng.uniform(.2, 1, n) * (-1 if down else 1))
    ys = (ys - ys.min()) / max(1e-6, ys.max() - ys.min())
    pts = [(int(x0 + (x1 - x0) * k / (n - 1)), int(y1 - 40 - (y1 - y0 - 80) * v)) for k, v in enumerate(ys)]
    shown = ease(c.t / max(.8, c.d * .7)) * (n - 1)
    col = _bgr((210, 70, 55)) if down else _bgr((60, 170, 90))
    full = int(shown)
    line = pts[:full + 1]
    if full < n - 1:
        f = shown - full
        line.append((int(pts[full][0] + (pts[full + 1][0] - pts[full][0]) * f), int(pts[full][1] + (pts[full + 1][1] - pts[full][1]) * f)))
    cv2.polylines(img, [np.array(line, np.int32)], False, col, 14, AA)
    cv2.circle(img, line[-1], 20, col, -1, AA)
    stickman(img, 830, GROUND + 30, p, 1.2, "point", c.t, facing=-1, face=c.face)
    return img


def sc_shock(c, img):
    pulse = .5 + .5 * math.sin(c.T * 9)
    img = glow(img, (540, 1050), 420, (255, 70, 40), .35 + .25 * pulse)
    head = (540, GROUND - 270)
    for k in range(16):  # burst lines
        a = math.radians(k * 22.5 + c.t * 20)
        r0, r1 = 230, 420 + 40 * math.sin(c.t * 8 + k)
        cv2.line(img, (int(head[0] + r0 * math.cos(a)), int(head[1] + r0 * math.sin(a))),
                 (int(head[0] + r1 * math.cos(a)), int(head[1] + r1 * math.sin(a))), (235, 240, 255), 6, AA)
    stickman(img, 540, GROUND + 30, c.p, 1.5, "head", c.t, face="shock")
    return img


def sc_phone(c, img):
    stickman(img, 300, GROUND + 30, c.p, 1.3, "phone", c.t, face=c.face)
    k = ease((c.t - .2) / .35)
    if k > 0:
        x0, y0 = 560, int(560 + (1 - k) * 200)
        cv2.rectangle(img, (x0, y0), (x0 + 400, y0 + 720), (25, 25, 25), -1, AA)
        cv2.rectangle(img, (x0 + 22, y0 + 60), (x0 + 378, y0 + 660), _bgr(mix(c.p["sky1"], (255, 255, 255), .5)), -1, AA)
        cv2.ellipse(img, (x0 + 200, y0 + 300), (150, 90), 0, 0, 360, (250, 250, 250), -1, AA)
        if c.s.get("icon") and not c.s.get("label"):
            icon(img, c.s["icon"], x0 + 200, y0 + 300, .9, c.p)
    return img


def sc_family(c, img):
    icon(img, "home", 540, 760, 4.0, c.p)
    stickman(img, 380, GROUND + 30, c.p, 1.3, "stand", c.t, face=c.face)
    stickman(img, 640, GROUND + 30, c.p, 1.25, "stand", c.t + 1, facing=-1, shirt=c.p["shirt2"])
    stickman(img, 800, GROUND + 30, c.p, .8, "jump", c.t * .6, facing=-1, shirt=c.p["accent"])
    for k in range(6):
        y = (GROUND - 200 - (c.t * 120 + k * 160) % 900)
        x = 380 + 300 * math.sin(k * 2.1) + 30 * math.sin(c.t * 2 + k)
        icon(img, "heart", int(x), int(y), .35, c.p)
    return img


TEMPLATES = {  # name: (static background, draw)
    "title": (lambda c: bg_city(c, warm=True), sc_title),
    "walk": (bg_city, sc_walk),
    "run": (bg_city, sc_run),
    "desk": (bg_room, sc_desk),
    "think": (lambda c: bg_plain(c), sc_think),
    "talk": (bg_city, sc_talk),
    "crowd": (lambda c: bg_plain(c), sc_crowd),
    "clock": (lambda c: gradient(c.p["top"], c.p["bot"]), sc_clock),
    "explosion": (lambda c: gradient((250, 200, 150), (120, 90, 70)), sc_explosion),
    "night": (lambda c: bg_city(Ctx({**c.s, "time": "night"}, c.p, c.i, c.a, c.b)), sc_night),
    "travel": (lambda c: bg_plain(c, c.p["sky1"], c.p["sky2"]) if c.s.get("icon") == "plane" else bg_plain(c, c.p["warm"], c.p["sky2"]), sc_travel),
    "sign": (bg_city, sc_sign),
    "celebrate": (lambda c: bg_plain(c), sc_celebrate),
    "money": (lambda c: bg_plain(c), sc_money),
    "chart": (lambda c: bg_plain(c), sc_chart),
    "shock": (lambda c: bg_plain(c, (120, 40, 25), (40, 12, 10)), sc_shock),
    "phone": (lambda c: bg_plain(c), sc_phone),
    "family": (lambda c: bg_plain(c, c.p["warm"], c.p["sky2"]), sc_family),
}
SHAKE = {"explosion": 1.2, "shock": .5}


class Painter:
    def __init__(self, scenes, starts, total, palette):
        self.p = PALETTES.get(palette) or PALETTES["emerald"]
        self.ctx = [Ctx(s, self.p, i, a, b) for i, (s, a, b) in
                    enumerate(zip(scenes, starts, starts[1:] + [total]))]
        self.cache = (None, None)
        self.rng = np.random.default_rng(0)

    def frame(self, T):
        i = max(k for k, c in enumerate(self.ctx) if c.a <= T + 1e-9)
        c = self.ctx[i]
        c.t, c.T = T - c.a, T
        build, draw = TEMPLATES.get(c.s.get("scene"), TEMPLATES["walk"])
        if self.cache[0] != i:
            self.cache = (i, build(c))
        img = draw(c, self.cache[1].copy())
        zoom = 1 + .05 * (c.t / c.d) + .08 * (1 - ease(c.t / .25)) * (i > 0)
        M = cv2.getRotationMatrix2D((W / 2, H / 2), 0, zoom)
        if c.t < SHAKE.get(c.s.get("scene"), 0):
            M[:, 2] += self.rng.integers(-18, 19, 2)
        img = cv2.warpAffine(img, M, (W, H), borderMode=cv2.BORDER_REFLECT)
        if c.s.get("scene") == "explosion":  # the flash
            k = ease(c.t / .12) * (1 - ease((c.t - .2) / .8))
            if k > 0:
                img = cv2.addWeighted(img, 1 - k, np.full_like(img, 255), k, 0)
        return img


# ---------- text: labels where the scene shows them + word-timed captions ----------
LABEL_AT = {"title": ("Big", 540, 560), "desk": ("Board", 775, 640), "think": ("Bubble", 690, 780),
            "talk": ("Bubble", 560, 780), "clock": ("Big", 540, 1300), "sign": ("Board", 540, 690),
            "travel": ("Board", 540, 690), "phone": ("Bubble", 760, 860)}


def write_ass(path, scenes, starts, total, words, captions=True):
    ev = []
    for i, s in enumerate(scenes):
        label = (s.get("label") or "").strip()
        if not label:
            continue
        a, b = starts[i], starts[i + 1] if i + 1 < len(scenes) else total
        style, x, y = LABEL_AT.get(s.get("scene"), ("Big", 540, 420))
        move = ""
        if s.get("scene") in ("travel", "sign"):  # the text drops in with its board (sign_board)
            a = a + ((b - a) * .55 if s.get("scene") == "travel" else .15)
            move = rf"\move({x},{y - 700},{x},{y},0,300)"
        elif style == "Bubble":
            a += .55
        size = ""
        lines = [label]
        if style in ("Board", "Bubble"):
            box = {"Board": 660, "Bubble": 380}[style] if s.get("scene") != "desk" else 200
            parts = label.split()
            if len(label) > box / 40 and len(parts) > 1:  # too long for one line: two lines, split near the middle
                cut = min(range(1, len(parts)), key=lambda k: abs(len(" ".join(parts[:k])) - len(" ".join(parts[k:]))))
                lines = [" ".join(parts[:cut]), " ".join(parts[cut:])]
            longest = max(len(ln) for ln in lines)
            size = rf"\fs{max(24, min(90 if style == 'Board' else 64, int(box * 1.6 / max(1, longest))))}"
        text = "\\N".join(story._esc(ln.upper() if style != "Bubble" else ln) for ln in lines)
        anim = "" if move else r"\fscx60\fscy60\t(0,180,\fscx100\fscy100)"
        place = move or rf"\pos({x},{y})"
        ev.append(f"Dialogue: 2,{story._t(a)},{story._t(b)},{style},,0,0,0,,{{{place}{size}{anim}}}{text}")
    if captions:
        for g_start, g_end, g in story.caption_groups(words, total, starts[1:]):
            for wi, (ws, _, _) in enumerate(g):
                we = g[wi + 1][0] if wi + 1 < len(g) else g_end
                text = " ".join((story.GOLD + story._esc(w.strip().upper()) + story.WHITE) if k == wi else story._esc(w.strip().upper())
                                for k, (_, _, w) in enumerate(g))
                ev.append(f"Dialogue: 1,{story._t(ws)},{story._t(we)},Cap,,0,0,0,,{story.POP if wi == 0 else ''}{text}")
    style = ("Style: {name},{font},{size},&H00{color},&H00FFFFFF,&H00{outline},&H96000000,0,0,0,0,100,100,{sp},0,1,"
             "{ol},{sh},{al},40,40,{mv},1")
    styles = [
        style.format(name="Cap", font="Arial Black", size=74, color="FFFFFF", outline="000000", sp=0, ol=7, sh=3, al=2, mv=150),
        style.format(name="Big", font="Impact", size=120, color="28C8FF", outline="101010", sp=3, ol=9, sh=5, al=5, mv=0),
        style.format(name="Board", font="Arial Black", size=80, color="303030", outline="FFFFFF", sp=1, ol=0, sh=0, al=5, mv=0),
        style.format(name="Bubble", font="Arial Black", size=56, color="303030", outline="FFFFFF", sp=0, ol=0, sh=0, al=5, mv=0),
    ]
    head = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "WrapStyle: 0", "",
            "[V4+ Styles]",
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
            "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, "
            "MarginR, MarginV, Encoding", *styles, "",
            "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(head + ev) + "\n")


# ---------- sound effects ----------
SR = 44100


def _smooth_noise(n, width, rng):
    k = np.ones(width, np.float32) / width
    return np.convolve(rng.standard_normal(n + width).astype(np.float32), k, "same")[:n]


def sound(path, scenes, starts, total):
    n = int(total * SR) + SR
    out = np.zeros(n, np.float32)
    rng = np.random.default_rng(0)

    def add(t, sig, vol):
        i = int(max(t, 0) * SR)
        sig = sig[: max(0, n - i)]
        out[i:i + len(sig)] += sig * vol

    def x_env(d, attack=.01, decay=5):
        x = np.linspace(0, d, int(d * SR), False)
        return x, np.minimum(1, x / attack) * np.exp(-x * decay / d)

    def whoosh(d=.35):
        x = np.linspace(0, 1, int(d * SR))
        return _smooth_noise(len(x), 12, rng) * 3 * np.sin(np.pi * x) ** 2

    def thump(f0=90, d=.5):
        x, e = x_env(d)
        return np.sin(2 * np.pi * (f0 * x - 40 * x * x)) * e

    def click(f=2200):
        x, e = x_env(.04, .001)
        return (rng.standard_normal(len(x)) * .5 + np.sin(2 * np.pi * f * x)) * e

    def chime():
        x, e = x_env(.9, .005, 4)
        return (np.sin(2 * np.pi * 1320 * x) + .6 * np.sin(2 * np.pi * 1980 * x)) * e

    for i, s in enumerate(scenes):
        a = starts[i]
        b = starts[i + 1] if i + 1 < len(scenes) else total
        kind = s.get("scene")
        if i:
            add(a - .15, whoosh(), .3)
        if kind == "title":
            add(a + .2, thump(), .7)
        elif kind == "clock":
            for k in np.arange(a + .2, b, 1.0):
                add(k, click(), .45)
        elif kind == "explosion":
            x = np.linspace(0, 3, int(3 * SR), False)
            rumble = _smooth_noise(len(x), 40, rng) * 8
            add(a, (np.sin(2 * np.pi * (55 * x - 6 * x * x)) + rumble) * np.exp(-x * 1.3) * np.minimum(1, x / .02), .9)
        elif kind == "shock":
            add(a, thump(70, .6), 1.0)
        elif kind in ("celebrate", "money"):
            add(a + .1, chime(), .35)
            if kind == "money":
                for k in np.arange(a + .2, min(b, a + 2.5), .16):
                    add(k, click(3500 + 400 * math.sin(k * 9)), .18)
        elif kind == "travel" and s.get("icon") in ("", None, "train"):
            for k in np.arange(a + .1, b, .55):
                add(k, click(1200), .3)
                add(k + .12, click(1200), .22)
        elif kind in ("sign", "think", "talk", "phone") or (s.get("label") and kind not in ("desk",)):
            add(a + .5, thump(160, .25), .35)
    out /= max(1.0, float(np.abs(out).max()) / .9)
    with wave.open(path, "wb") as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(SR)
        f.writeframes((out * 32767).astype(np.int16).tobytes())


# ---------- render ----------
def render(ffmpeg, ffprobe, project_dir, words, dst, on_progress=lambda _v: None, should_cancel=lambda: False,
           log=lambda _m: None):
    with open(os.path.join(project_dir, "project.json"), encoding="utf-8") as f:
        project = json.load(f)
    opts = project.get("options") or {}
    scenes = project["scenes"]
    voice = os.path.join(project_dir, project["voice"])
    spoken = story.audio_length(ffprobe, voice) + 0.6
    total = max(spoken, float(opts.get("minLength") or 0))
    if total > spoken:
        log(f"The narration is {spoken:.1f} s: the last scene holds {total - spoken:.1f} s longer to reach {total:.0f} s")
    starts = story.scene_starts(scenes, words, total)
    log(f"{len(scenes)} scenes over {total:.1f} s ({opts.get('palette', 'emerald')} colours)")
    workdir = tempfile.mkdtemp(prefix="grabber-stickman-")
    try:
        write_ass(os.path.join(workdir, "text.ass"), scenes, starts, total, words, opts.get("captions", True))
        sound(os.path.join(workdir, "sfx.wav"), scenes, starts, total)
        painter = Painter(scenes, starts, total, opts.get("palette"))
        label, enc_args, pix = editor._encoder_args(ffmpeg, W, H, FPS)
        music = project.get("music")
        cmd = [ffmpeg, "-hide_banner", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}",
               "-r", str(FPS), "-i", "-", "-i", voice, "-i", "sfx.wav"]
        graph = [f"[0:v]ass=text.ass,format={pix}[v]", "[1:a]aresample=48000,asplit=2[vo][key]",
                 "[2:a]aresample=48000,volume=0.8[fx]"]
        mixes = ["[vo]", "[fx]"]
        if music:
            cmd += ["-stream_loop", "-1", "-i", os.path.join(project_dir, music)]
            graph += [f"[3:a]aresample=48000,atrim=duration={total:.3f},volume={float(opts.get('musicVolume', .22)):.3f},"
                      f"afade=t=out:st={max(total - 1.2, 0):.3f}:d=1.2[mus]", f"[key]apad=whole_dur={total:.3f}[keyp]",
                      "[mus][keyp]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=300[duck]"]
            mixes.append("[duck]")
        else:
            graph.append("[key]anullsink")
        graph.append(f"{''.join(mixes)}amix=inputs={len(mixes)}:normalize=0,apad=whole_dur={total:.3f},atrim=duration={total:.3f},"
                     "loudnorm=I=-14:TP=-1.5:LRA=9[a]")
        cmd += ["-filter_complex", ";".join(graph), "-map", "[v]", "-map", "[a]", *enc_args,
                "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", os.path.abspath(dst)]
        proc = subprocess.Popen(cmd, cwd=workdir, stdin=subprocess.PIPE, stderr=subprocess.PIPE,
                                creationflags=editor.CREATE_NO_WINDOW)
        frames = int(round(total * FPS))
        try:
            for fr in range(frames):
                if should_cancel():
                    raise Cancelled()
                proc.stdin.write(painter.frame(fr / FPS).tobytes())
                if fr % 15 == 0:
                    on_progress(fr / frames)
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
        return {"path": dst, "duration": total}
    finally:
        shutil.rmtree(workdir, ignore_errors=True)


# ---------- planning ----------
PLAN_PROMPT = """You are the storyboard artist of a stickman animation (vertical 9:16 video for TikTok). Every scene is
drawn from one of these templates:
{templates}

Split the narration below into scenes and answer with JSON only:
{{"scenes": [{{"text": "...", "scene": "walk", "label": "", "icon": "", "mood": "happy", "time": "day"}}]}}

Rules:
- "text": the narration of the scene, copied EXACTLY as written, every word, in order. Together the scenes must
  contain the whole narration. Cut at sentence ends; 1-2 short sentences per scene (2-4 seconds when spoken).
- "scene": the template that shows best what THIS sentence says. Start with "title" when the story opens with a
  date, a place or a hook. Vary the templates: never the same one 3 times in a row.
- "label": short text the template shows (max 3 words, max 20 characters): the date / place / hook on "title",
  the time on "clock", the amount on "money" and "chart", the place on "sign" and "travel", a word on the "desk"
  board, a few words in the "think" / "talk" bubble or on the "phone". Empty when not needed.
- "icon": one of {icons} - for "think", "talk", "phone" (when there is no label), "chart" (up / down) and
  "travel" (train / car / plane / ship). Else "".
- "mood": one of {moods}. "time": "day" or "night".

Narration:
{script}"""


def _clean(raw, script):
    scenes = []
    for s in raw.get("scenes") or []:
        text = str(s.get("text") or "").strip()
        if not text:
            continue
        scenes.append({"text": text, "scene": s.get("scene") if s.get("scene") in SCENES else "walk",
                       "label": str(s.get("label") or "").strip()[:24],
                       "icon": s.get("icon") if s.get("icon") in ICONS else "",
                       "mood": s.get("mood") if s.get("mood") in MOODS else "calm",
                       "time": "night" if s.get("time") == "night" else "day"})
    if story._tokens(" ".join(s["text"] for s in scenes)) != story._tokens(script):
        return None  # the narration must survive word for word, or the timing breaks
    return scenes


def plan(script, gemini_keys, ollama_model, log=lambda _m: None):
    """(scenes, engine): Gemini (every model on each key), then the local Ollama model, then one scene per sentence."""
    import urllib.error

    import hashtags
    import smartcut
    prompt = PLAN_PROMPT.format(templates="\n".join(f'- "{k}": {v}' for k, v in SCENES.items()),
                                icons=", ".join(ICONS), moods=", ".join(MOODS), script=script.strip())
    import gemini_web
    text = gemini_web.ask("stickman-scenes", prompt, log=log)
    if text:
        try:
            scenes = _clean(story._json_from(text), script)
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
            scenes = _clean(story._json_from(list(hashtags._texts(hashtags._ask(key, model, prompt, False)))[-1]), script)
            if scenes:
                hashtags.worked(i)
                return scenes, f"Gemini ({model}){name}"
            log(f"Gemini {model}{name} changed the narration - trying again")
        except urllib.error.HTTPError as ex:
            body = ex.read().decode("utf-8", "replace")[:300]
            if ex.code in (400, 401, 403) and re.search(r"API.?key|PERMISSION|UNAUTHENTICATED", body, re.I):
                refused.add(i)
                log(f"Gemini key {i + 1} was refused - trying the next key")
            else:
                log(f"Gemini {model}{name} failed: HTTP {ex.code}")
        except Exception as ex:  # noqa: BLE001 - busy, timeout, bad JSON: the next one
            log(f"Gemini {model}{name} failed: {type(ex).__name__} {str(ex)[:120]}")
    if ollama_model:
        try:
            log(f"Planning with the local model {ollama_model}…")
            scenes = _clean(story._json_from(smartcut._ollama_chat(ollama_model, prompt, timeout=900)), script)
            if scenes:
                return scenes, f"Ollama ({ollama_model})"
            log("The local model changed the narration")
        except Exception as ex:  # noqa: BLE001
            log(f"Ollama failed: {type(ex).__name__} {str(ex)[:120]}")
    log("Using one scene per sentence (no AI planner answered)")
    cycle = ["walk", "think", "desk", "talk", "night", "sign"]
    return [{"text": t, "scene": "title" if k == 0 else cycle[k % len(cycle)], "label": "", "icon": "idea" if k % 6 == 1 else "",
             "mood": "calm", "time": "day"} for k, t in enumerate(story._sentences(script))], "sentences"
