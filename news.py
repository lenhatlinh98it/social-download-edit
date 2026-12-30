"""News videos (the News tab): a true, odd story about a real person told fast in a vertical short, like the
"Tạp Hoá Người Lười" shorts. Real photos and clips of the story, cut with meme reaction clips, sit in a rounded card on
crumpled paper; a short line sits on top, big captions light up word by word, and a title bar at the bottom fills
as the video plays.

A story arrives as a package (JSON, written by Claude): the narration, the voice, the layout texts and the shot list.
Every shot names a picture or clip already on disk (Claude finds and checks them), so nothing is searched here. The app
voices the narration in AI Studio and times the words with Whisper; each shot starts on its cue words. ffmpeg builds
the card's pictures, a headless Chrome draws the texts (any language's letters), and ffmpeg puts it all together.

    python news.py check <package.json>      the package and its files
"""
import json
import os
import re
import subprocess
import sys

import whatif

FPS = 30
W, H = 1080, 1920
CX, CY, CW, CH = 55, 151, 970, 1572      # the card
BAR_Y, BAR_H = 1481, 56                  # the title bar, inside the card
CAP_Y, CAP_H = 1190, 220                 # the captions strip
IMAGES = (".jpg", ".jpeg", ".png", ".webp", ".bmp")
EDGE_VOICES = {"NamMinh": "vi-VN-NamMinhNeural", "HoaiMy": "vi-VN-HoaiMyNeural"}   # Microsoft Edge read-aloud voices
NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)


class Cancelled(Exception):
    pass


def _media(path, base):
    if not isinstance(path, str) or not path.strip():
        raise ValueError("A shot has no \"media\" file")
    path = path.strip()
    return os.path.normpath(path if os.path.isabs(path) or not base else os.path.join(base, path))


def _crop(c, i):
    """[x0, y0, x1, y1] as fractions of the frame (cuts off a TV channel's logo and tickers), or None."""
    if c is None:
        return None
    if (not isinstance(c, list) or len(c) != 4 or not all(isinstance(v, (int, float)) for v in c)
            or not (0 <= c[0] < c[2] <= 1 and 0 <= c[1] < c[3] <= 1)):
        raise ValueError(f"Shot {i + 1}: \"crop\" is [x0, y0, x1, y1], fractions of the frame")
    return [float(v) for v in c]


def _cropf(c):
    return f"crop=iw*{c[2] - c[0]:.4f}:ih*{c[3] - c[1]:.4f}:iw*{c[0]:.4f}:ih*{c[1]:.4f}," if c else ""


def load_package(text):
    try:
        pkg = json.loads(text)
    except ValueError as ex:
        raise ValueError(f"Not JSON: {ex}")
    if not isinstance(pkg, dict) or pkg.get("kind") != "news":
        raise ValueError("Not a News package (\"kind\": \"news\")")
    for k in ("title", "script"):
        if not isinstance(pkg.get(k), str) or not pkg[k].strip():
            raise ValueError(f"\"{k}\" is missing")
    pkg["lang"] = pkg.get("lang") or "vi"
    pkg["headline"] = (pkg.get("headline") or pkg["title"]).strip()
    pkg["top"] = (pkg.get("top") or "").strip()
    pkg["watermark"] = (pkg.get("watermark") or "").strip()
    base = pkg.get("mediaDir") or ""
    shots = pkg.get("shots")
    if not isinstance(shots, list) or not shots:
        raise ValueError("\"shots\" is missing")
    missing = []
    for i, s in enumerate(shots):
        if not isinstance(s, dict) or not isinstance(s.get("cue"), str) or not s["cue"].strip():
            raise ValueError(f"Shot {i + 1} has no \"cue\" (the first words it starts on)")
        s["media"] = _media(s.get("media"), base)
        s["ss"] = float(s.get("ss") or 0)
        s["crop"] = _crop(s.get("crop"), i)
        if s.get("fit") not in (None, "cover", "fit"):
            raise ValueError(f"Shot {i + 1}: \"fit\" is \"cover\" or \"fit\"")
        files = [s["media"]]
        if s.get("over"):
            o = s["over"] if isinstance(s["over"], dict) else {"media": s["over"]}
            s["over"] = {"media": _media(o.get("media"), base), "ss": float(o.get("ss") or 0),
                         "crop": _crop(o.get("crop"), i), "key": bool(o.get("key"))}
            files.append(s["over"]["media"])
        if s.get("split"):   # a second picture: the card is split, media on top and this one below
            o = s["split"] if isinstance(s["split"], dict) else {"media": s["split"]}
            s["split"] = {"media": _media(o.get("media"), base), "ss": float(o.get("ss") or 0), "crop": _crop(o.get("crop"), i)}
            files.append(s["split"]["media"])
        missing += [f"shot {i + 1}: {f}" for f in files if not os.path.isfile(f)]
    if missing:
        raise ValueError("Files not found: " + "; ".join(missing[:6]) + (" …" if len(missing) > 6 else ""))
    return pkg


def shot_rows(pkg):
    """[[cue, what], ...] for the tab's shot list."""
    return [[s["cue"], os.path.basename(s["media"]) + "".join(f" + {os.path.basename(s[k]['media'])}" for k in ("split", "over")
                                                             if s.get(k))]
            for s in pkg["shots"]]


def cuts(pkg, words, log=lambda _m: None, lang="vi"):
    edl, _ = whatif.cut_list({"shots": [[s["cue"], i] for i, s in enumerate(pkg["shots"])]}, words, log, lang)
    out = [None] * len(pkg["shots"])
    for i, t0, t1 in edl:
        out[i] = [t0, t1]
    return out


def _fold(w):
    """A word without its accents: Whisper often hears Vietnamese tones wrong ("Đàu Viên" for "Đào Viên")."""
    import unicodedata
    w = unicodedata.normalize("NFD", w.lower().replace("đ", "d"))
    return re.sub(r"[\W_]", "", "".join(c for c in w if not unicodedata.combining(c)))


def edge_voice(ffmpeg, text, dst, voice, rate="+20%", pitch="-4Hz", log=lambda _m: None, should_cancel=lambda: False):
    """Read the text with a Microsoft Edge voice (edge-tts, no sign-in) into a wav. The service often closes the
    connection before any audio (NamMinh above all), so it is asked again a few times."""
    import asyncio
    import time
    import edge_tts
    mp3 = os.path.splitext(dst)[0] + ".edge.mp3"
    for attempt in range(12):
        if should_cancel():
            raise Cancelled()
        try:
            asyncio.run(edge_tts.Communicate(text, EDGE_VOICES[voice], rate=rate, pitch=pitch).save(mp3))
            if os.path.getsize(mp3) > 1000:
                break
        except Exception as e:      # noqa: BLE001 - every edge-tts / network error is asked again
            log(f"Edge voice: {type(e).__name__}, asking again ({attempt + 1}/12)")
        time.sleep(3)
    else:
        raise RuntimeError("The Edge voice service kept refusing - try again later or use an AI Studio voice")
    subprocess.run([ffmpeg, "-v", "error", "-y", "-i", mp3, "-ac", "1", "-ar", "24000", dst],
                   check=True, creationflags=NOWIN)
    os.remove(mp3)
    return dst


def voice_problem(heard, words, script, lang="vi"):
    """Why the narration can't be used, or None (a part read twice, skipped, or a long stop)."""
    import difflib
    sw = [_fold(x) for x in whatif.units(script, lang)]
    hw = [_fold(w[2]) for w in heard]
    if len(hw) > len(sw) + 8:
        return f"the voice says {len(hw)} words for a {len(sw)}-word script (a part was read twice)"
    same = sum(b.size for b in difflib.SequenceMatcher(None, sw, hw, autojunk=False).get_matching_blocks())
    if same < 0.85 * len(sw):
        return f"only {same} of the script's {len(sw)} words were heard (a part was skipped)"
    gap = max((b[0] - a[1] for a, b in zip(words, words[1:])), default=0)
    if gap > 2.0:
        return f"a {gap:.1f} s pause in the middle of the voice"
    return None


def caption_states(words, end, most=3, chars=20):
    """[(text html, t0, t1)]: groups of up to 3 words, the word being read in yellow; nothing in a long pause."""
    groups, cur = [], []
    for w in words:
        if cur and (len(cur) >= most or len(" ".join(x[2] for x in cur + [w])) > chars):
            groups.append(cur)
            cur = []
        cur.append(w)
        if w[2].rstrip().endswith((".", ",", "!", "?", ":", ";")):
            groups.append(cur)
            cur = []
    if cur:
        groups.append(cur)
    states = []
    for g, grp in enumerate(groups):
        nxt = groups[g + 1][0][0] if g + 1 < len(groups) else end
        for k, w in enumerate(grp):
            t0 = w[0]
            t1 = grp[k + 1][0] if k + 1 < len(grp) else min(nxt, w[1] + 0.5)
            states.append(([x[2].strip(".,!?:;") for x in grp], k, t0, t1))
    out, t = [], 0.0
    for words_, k, t0, t1 in states:
        t0 = max(t0, t)
        if t0 > t + 0.02:
            out.append((None, None, t, t0))
        if t1 > t0:
            out.append((words_, k, t0, t1))
            t = t1
    if end > t:
        out.append((None, None, t, end))
    return out


# ---------- the texts (Chrome) ----------
PAGE = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:1080px;height:1920px;background:transparent;overflow:hidden}
.f{font-family:Bahnschrift,'Arial Narrow',Arial,sans-serif;font-weight:700;font-stretch:75%;text-transform:uppercase}
#paper{position:absolute;inset:0;background:#e9e9e9}
#paper svg{position:absolute;inset:0}
#shadow{position:absolute;left:55px;top:151px;width:970px;height:1572px;border-radius:22px;background:#777;
 box-shadow:0 10px 26px rgba(0,0,0,.45),0 2px 6px rgba(0,0,0,.3)}
#top{position:absolute;left:0;right:0;top:72px;text-align:center;font-size:44px;color:#111;letter-spacing:.5px}
#mask{position:absolute;inset:0;background:#000}
#mask div{position:absolute;left:0;top:0;width:970px;height:1572px;border-radius:22px;background:#fff}
#title{position:absolute;left:55px;width:970px;top:1625px;height:62px;line-height:62px;text-align:center;font-size:52px;
 color:#fff;-webkit-text-stroke:9px #6d0b0b;paint-order:stroke fill;white-space:nowrap}
#wm{position:absolute;right:120px;top:425px;font-size:46px;color:rgba(255,255,255,.72);
 -webkit-text-stroke:5px rgba(60,60,60,.45);paint-order:stroke fill;letter-spacing:1px}
#cap{position:absolute;left:0;top:0;width:1080px;height:220px;display:flex;align-items:center;justify-content:center}
#cap span{font-size:92px;color:#fff;-webkit-text-stroke:16px #000;paint-order:stroke fill;margin:0 10px;
 text-shadow:0 5px 8px rgba(0,0,0,.45)}
#cap span.on{color:#ffe600}
</style></head><body></body></html>"""

PAPER = """<div id="paper"><svg width="1080" height="1920"><filter id="p" x="0" y="0" width="100%" height="100%">
<feTurbulence type="fractalNoise" baseFrequency=".0035 .005" numOctaves="5" seed="7" result="n"/>
<feDiffuseLighting in="n" lighting-color="#f4f4f4" surfaceScale="3.2"><feDistantLight azimuth="235" elevation="58"/></feDiffuseLighting>
</filter><rect width="1080" height="1920" filter="url(#p)"/></svg></div>"""


def _esc(s):
    return (s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _launch(pw, chrome):
    exe = chrome if chrome and os.path.isfile(chrome) else None
    return pw.chromium.launch(executable_path=exe, headless=True)


def draw_texts(chrome, pkg, states, work, log=lambda _m: None, should_cancel=lambda: False):
    """bg.png (paper, shadow, top line), mask.png (the card's round corners), top.png (title, watermark) and one
    captions strip per state. Returns the captions' concat list for ffmpeg."""
    from playwright.sync_api import sync_playwright
    caps = os.path.join(work, "caps")
    os.makedirs(caps, exist_ok=True)
    lines = []
    with sync_playwright() as pw:
        browser = _launch(pw, chrome)
        try:
            page = browser.new_page(viewport={"width": W, "height": H})
            page.set_content(PAGE)

            def shot(html, dst, clip=None, alpha=True):
                page.evaluate("h => document.body.innerHTML = h", html)
                page.evaluate("document.fonts.ready")
                page.screenshot(path=dst, omit_background=alpha, clip=clip)
            shot(PAPER + '<div id="shadow"></div>' + (f'<div id="top" class="f">{_esc(pkg["top"])}</div>' if pkg["top"] else ""),
                 os.path.join(work, "bg.png"), alpha=False)
            shot('<div id="mask"><div></div></div>', os.path.join(work, "mask.png"),
                 clip={"x": 0, "y": 0, "width": CW, "height": CH}, alpha=False)
            fit = page.evaluate("""t => { document.body.innerHTML = '<div id="title" class="f"></div>';
                const e = document.getElementById('title'); e.innerHTML = '<span></span>'; e.firstChild.textContent = t; let s = 52;
                while (e.firstChild.getBoundingClientRect().width > 930 && s > 26) { s -= 2; e.style.fontSize = s + 'px'; } return s; }""", pkg["headline"])
            shot(f'<div id="title" class="f" style="font-size:{fit}px">{_esc(pkg["headline"])}</div>'
                 + (f'<div id="wm" class="f">{_esc(pkg["watermark"])}</div>' if pkg["watermark"] else ""),
                 os.path.join(work, "top.png"))
            blank = os.path.join(caps, "blank.png")
            shot("", blank, clip={"x": 0, "y": 0, "width": W, "height": CAP_H})
            for n, (ws, k, t0, t1) in enumerate(states):
                if should_cancel():
                    raise Cancelled()
                if ws is None:
                    path = blank
                else:
                    path = os.path.join(caps, f"c{n:04d}.png")
                    spans = "".join(f'<span class="f{" on" if j == k else ""}">{_esc(x)}</span>' for j, x in enumerate(ws))
                    page.evaluate("""h => { document.body.innerHTML = '<div id="cap">' + h + '</div>';
                        const c = document.getElementById('cap'); let s = 92;
                        while ([...c.children].reduce((a, e) => a + e.getBoundingClientRect().width + 20, 0) > 1000 && s > 40) { s -= 4; c.querySelectorAll('span').forEach(e => e.style.fontSize = s + 'px'); } }""",
                                  spans)
                    page.evaluate("document.fonts.ready")
                    page.screenshot(path=path, omit_background=True, clip={"x": 0, "y": 0, "width": W, "height": CAP_H})
                lines.append(f"file '{path.replace(os.sep, '/')}'\nduration {t1 - t0:.3f}")
            lines.append(f"file '{(path if states else blank).replace(os.sep, '/')}'")
        finally:
            browser.close()
    lst = os.path.join(work, "caps.txt")
    with open(lst, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    log(f"Captions: {sum(1 for s in states if s[0])} steps")
    return lst


# ---------- the pictures (ffmpeg) ----------
def _size(path):
    import cv2
    import numpy as np
    if path.lower().endswith(IMAGES):
        im = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR)
        if im is None:
            raise RuntimeError(f"Can't read the picture {path}")
        return im.shape[1], im.shape[0]
    cap = cv2.VideoCapture(path)
    w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    cap.release()
    if not w or not h:
        raise RuntimeError(f"Can't read the clip {path}")
    return w, h


def _input(path, ss, d):
    if path.lower().endswith(IMAGES):
        return ["-loop", "1", "-framerate", str(FPS), "-t", f"{d:.3f}", "-i", path]
    return ["-ss", f"{ss:.3f}", "-stream_loop", "-1", "-t", f"{d:.3f}", "-i", path]


def _even(x):
    return max(2, int(round(x / 2)) * 2)


def _sized(src, path, tw, th, d, zoom, crop=None):
    """Filter: the picture (its crop) scaled and cropped to tw x th, a slow push-in on photos."""
    f = f"[{src}]{_cropf(crop)}scale={tw}:{th}:force_original_aspect_ratio=increase,crop={tw}:{th},setsar=1"
    if zoom and path.lower().endswith(IMAGES):
        z = f"(1+0.07*t/{d:.3f})"
        f += (f",scale=w='trunc({2 * tw}*{z}/2)*2':h='trunc({2 * th}*{z}/2)*2':eval=frame,"
              f"crop={2 * tw}:{2 * th},scale={tw}:{th}")
    return f


def split_clip(ffmpeg, enc, shot, d, dst):
    """A split shot: two pictures stacked, each filling half the card (e.g. then / now, winner / loser)."""
    hh = _even(CH / 2)
    sp = shot["split"]
    cmd = [ffmpeg, "-v", "error", "-y"] + _input(shot["media"], shot["ss"], d) + _input(sp["media"], sp["ss"], d)
    fil = [_sized("0:v", shot["media"], CW, hh, d, True, shot.get("crop")) + "[t]",
           _sized("1:v", sp["media"], CW, CH - hh, d, True, sp.get("crop")) + "[u]",
           f"[t][u]vstack=2:shortest=1,fps={FPS},format=yuv420p[v]"]
    cmd += ["-filter_complex", ";".join(fil), "-map", "[v]", "-t", f"{d:.3f}", "-an"] + enc + [dst]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=NOWIN)
    if r.returncode:
        raise RuntimeError(f"ffmpeg ({os.path.basename(shot['media'])}): " + (r.stderr or "")[-400:])


def shot_clip(ffmpeg, enc, shot, d, dst):
    """One shot as the card's picture (CW x CH): a blurred fill, the picture on it, and a meme band if any."""
    if shot.get("split"):
        return split_clip(ffmpeg, enc, shot, d, dst)
    w, h = _size(shot["media"])
    if shot.get("crop"):
        c = shot["crop"]
        w, h = w * (c[2] - c[0]), h * (c[3] - c[1])
    fh = _even(CW * h / w)
    cover = shot.get("fit") == "cover" or (shot.get("fit") != "fit" and fh >= 0.8 * CH)
    if cover:
        fg_w, fg_h, fg_y = CW, CH, 0
    else:
        fg_w, fg_h = CW, _even(min(max(fh, 0.6 * CH), CH))   # a wide picture loses its sides: it fills 60% of the card
        fg_y = int(min(max(0.42 * CH - fg_h / 2, 0), CH - fg_h))
    cmd = [ffmpeg, "-v", "error", "-y"] + _input(shot["media"], shot["ss"], d)
    fil = [f"[0:v]split[a][b]",
           f"[a]{_cropf(shot.get('crop'))}scale={CW}:{CH}:force_original_aspect_ratio=increase,crop={CW}:{CH},setsar=1,scale=242:394,gblur=sigma=14,scale={CW}:{CH},colorlevels=romax=0.9:gomax=0.9:bomax=0.9[bg]",
           _sized("b", shot["media"], fg_w, fg_h, d, True, shot.get("crop")) + "[fg]",
           f"[bg][fg]overlay=0:{fg_y}:shortest=1[c0]"]
    last = "c0"
    if shot.get("over"):
        o = shot["over"]
        cmd += _input(o["media"], o["ss"], d)
        ow, oh = _size(o["media"])
        if o.get("crop"):
            ow, oh = ow * (o["crop"][2] - o["crop"][0]), oh * (o["crop"][3] - o["crop"][1])
        if o.get("key"):   # a green-screen meme: the person alone, standing on the title bar
            kh = _even(CW * oh / ow)
            fil += [f"[1:v]{_cropf(o.get('crop'))}scale={CW}:{kh},setsar=1,format=yuv444p,"
                    "chromakey=0x00d000:0.18:0.06,despill=green,format=yuva420p[ov]",
                    f"[c0][ov]overlay=0:{BAR_Y - kh}:shortest=1[c1]"]
        else:
            bh = min(_even(CW * oh / ow), _even(0.46 * CH))
            fil += [_sized("1:v", o["media"], CW, bh, d, False, o.get("crop")) + "[ov]",
                    f"[c0][ov]overlay=0:{int(0.49 * CH)}:shortest=1[c1]"]
        last = "c1"
    fil.append(f"[{last}]fps={FPS},format=yuv420p[v]")
    cmd += ["-filter_complex", ";".join(fil), "-map", "[v]", "-t", f"{d:.3f}", "-an"] + enc + [dst]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=NOWIN)
    if r.returncode:
        raise RuntimeError(f"ffmpeg ({os.path.basename(shot['media'])}): " + (r.stderr or "")[-400:])


# ---------- the video ----------
def render(chrome, ffmpeg, pkg, words, dst, voice, music=None, music_volume=0.12, work=None,
           on_progress=lambda _v: None, should_cancel=lambda: False, log=lambda _m: None):
    """The whole video with the voice (and music). Returns the duration."""
    import editor
    lang = pkg.get("lang", "vi")
    work = work or os.path.join(os.path.dirname(dst), "_work")
    os.makedirs(work, exist_ok=True)
    cut = cuts(pkg, words, log, lang)
    end = max(cut[-1][1], words[-1][1] + 0.8)
    cut[-1][1] = end
    label, enc, _pix = editor._encoder_args(ffmpeg, CW, CH, FPS)
    log(f"{len(cut)} shots over {end:.1f} s, encoding with {label}")
    parts = []
    for i, (s, (t0, t1)) in enumerate(zip(pkg["shots"], cut)):
        if should_cancel():
            raise Cancelled()
        on_progress(0.6 * i / len(cut))
        part = os.path.join(work, f"shot{i + 1:02d}.mp4")
        shot_clip(ffmpeg, enc, s, t1 - t0, part)
        parts.append(part)
    lst = os.path.join(work, "shots.txt")
    with open(lst, "w", encoding="utf-8") as f:
        f.write("".join(f"file '{p.replace(os.sep, '/')}'\n" for p in parts))
    card = os.path.join(work, "card.mp4")
    r = subprocess.run([ffmpeg, "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", card],
                       capture_output=True, text=True, creationflags=NOWIN)
    if r.returncode:
        raise RuntimeError("ffmpeg (joining the shots): " + (r.stderr or "")[-400:])
    on_progress(0.65)
    caps = draw_texts(chrome, pkg, caption_states(words, end), work, log, should_cancel)
    on_progress(0.75)
    still = lambda name: ["-loop", "1", "-framerate", str(FPS), "-t", f"{end:.3f}", "-i", os.path.join(work, name)]  # noqa: E731
    label, enc, pix = editor._encoder_args(ffmpeg, W, H, FPS)
    cmd = [ffmpeg, "-v", "error", "-y"] + still("bg.png") + ["-i", card] + still("mask.png") + still("top.png")
    cmd += ["-f", "concat", "-safe", "0", "-i", caps]
    grow = f"(0.08+0.92*t/{end:.3f})*{CW}"
    fil = [f"color=c=0x8a0e0e:s={CW}x{BAR_H}:r={FPS}:d={end:.3f}[bar]",
           f"[1:v][bar]overlay=x='-{CW}+{grow}':y={BAR_Y}:eval=frame,format=rgba[c0]",
           "[2:v]format=gray[m]", "[c0][m]alphamerge[c]",
           f"[0:v][c]overlay={CX}:{CY}[x]", "[x][3:v]overlay=0:0[y]",
           f"[y][4:v]overlay=0:{CAP_Y}:eof_action=pass,format={pix}[v]"]
    silent = os.path.join(work, "silent.mp4")
    cmd += ["-filter_complex", ";".join(fil), "-map", "[v]", "-t", f"{end:.3f}", "-r", str(FPS), "-an"] + enc + [silent]
    log("Putting the video together…")
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=NOWIN)
    if r.returncode:
        raise RuntimeError("ffmpeg (the video): " + (r.stderr or "")[-400:])
    on_progress(0.95)
    # the sound in its own pass: mixed into the same graph as the looped pictures, ffmpeg dropped parts of the voice
    amix = (f"[2:a]volume={music_volume},afade=t=out:st={max(end - 2, 0):.2f}:d=2[mu];[1:a][mu]amix=inputs=2:duration=first:"
            "normalize=0,loudnorm=I=-14:TP=-1.5,aresample=48000[a]") if music else "[1:a]loudnorm=I=-14:TP=-1.5,aresample=48000[a]"
    cmd = [ffmpeg, "-v", "error", "-y", "-i", silent, "-i", voice] + (["-stream_loop", "-1", "-i", music] if music else [])
    cmd += ["-filter_complex", amix, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
            "-t", f"{end:.3f}", "-movflags", "+faststart", dst]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=NOWIN)
    if r.returncode:
        raise RuntimeError("ffmpeg (the sound): " + (r.stderr or "")[-400:])
    on_progress(1.0)
    return end


if __name__ == "__main__":
    if len(sys.argv) >= 3 and sys.argv[1] == "check":
        with open(sys.argv[2], encoding="utf-8-sig") as fh:
            p = load_package(fh.read())
        print(f"{p['title']}: {len(p['shots'])} shots, {len(whatif.units(p['script'], p['lang']))} words")
    else:
        print(__doc__)
