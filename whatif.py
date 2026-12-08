"""WhatIf videos (the 2D-3D tab): flat cut-out cartoons drawn as SVG, every shot in 2D.

A story arrives as a script package (JSON, written by Claude in chat): the narration, the voice and music settings,
the story's own scene drawings (JavaScript using assets/whatif/kit.js and cast.js) and the shot list (each shot starts
on its words in the narration). The app voices the narration, times the words with Whisper, draws every frame in a
headless Chrome and encodes the video with the voice and music. See assets/whatif/README.md for the format.

    python whatif.py pack <folder> <package.json>      folder: meta.json, scenes.js
    python whatif.py check <package.json> <grid.jpg> [plates folder]   one frame per shot, 0.33 s/word
    python whatif.py plates <package.json> <plates folder>  draw the package's 3D sets in Flow (Chrome Portable)
"""
import base64
import difflib
import json
import os
import re
import subprocess
import sys

HERE = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(HERE, "assets", "whatif")
FPS = 30
W, H = 1080, 1920


class Cancelled(Exception):
    pass


def chrome_exe(root):
    return os.path.join(root, "App", "Chrome-bin", "chrome.exe")


# ---------- the package ----------
_JA = re.compile(r"[぀-ヿ㐀-鿿]")
# Japanese has no spaces: a unit is one character, with any opening bracket before it and punctuation after it
_JA_UNIT = re.compile(r"[「『（(“]*[^\s「『（(“][、。，．！？!?,.」』）)”…]*")


def detect_lang(text):
    return "ja" if _JA.search(text or "") else "en"


def units(text, lang="en"):
    """The script's timing units: words in English, characters in Japanese."""
    return _JA_UNIT.findall(text or "") if lang == "ja" else (text or "").split()


def _scene_names(js):
    return set(re.findall(r"\bS\.([A-Za-z_]\w*)\s*=", js))


def load_package(text):
    """Check a WhatIf script package; returns it tidied. ValueError says what is wrong."""
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", (text or "").strip())
    try:
        pkg = json.loads(text)
    except ValueError as ex:
        raise ValueError(f"Not valid JSON: {ex}")
    if not isinstance(pkg, dict):
        raise ValueError("The package must be a JSON object.")
    if "board" in pkg and "scenes" not in pkg:
        raise ValueError("This is an old 3D package. The 2D-3D tab now takes WhatIf packages (scenes + shots).")
    script = str(pkg.get("script") or "")
    if len(units(script, detect_lang(script))) < 5:
        raise ValueError("The package has no \"script\" (the narration, word for word).")
    scenes = pkg.get("scenes")
    if not isinstance(scenes, str) or "S." not in scenes:
        raise ValueError("\"scenes\" must be the story's drawing code (JavaScript that fills S.<name>).")
    if pkg.get("blender"):
        raise ValueError("This package has Blender shots, which the app no longer renders. Ask Claude for the 2D version.")
    drawn = _scene_names(scenes)
    shots = []
    for i, sh in enumerate(pkg.get("shots") or [], 1):
        frm, name = (sh[0], sh[1]) if isinstance(sh, (list, tuple)) else (sh.get("from"), sh.get("scene"))
        if not str(frm or "").strip() or not name:
            raise ValueError(f"Shot {i} needs its words (\"from\") and a scene name.")
        if name not in drawn:
            raise ValueError(f"Shot {i}: scene “{name}” is not drawn in \"scenes\" (S.{name} = …).")
        shots.append([str(frm).strip(), name])
    if not shots:
        raise ValueError("The package has no \"shots\".")
    chars = pkg.get("characters") or {}
    if not isinstance(chars, dict) or not all(isinstance(v, dict) and re.fullmatch(r"[A-Za-z_]\w*", k)
                                               for k, v in chars.items()):
        raise ValueError("\"characters\" must map a name (letters, digits, _) to that character's look, "
                         "e.g. {\"grandpa\": {\"name\": \"Grandpa Joe\", \"hairStyle\": \"bald\", \"beard\": \"full\"}}.")
    plates = pkg.get("plates") or {}
    if not isinstance(plates, dict) or not all(re.fullmatch(r"[A-Za-z_]\w*", k) and isinstance(v, str) and v.strip()
                                                for k, v in plates.items()):
        raise ValueError("\"plates\" must map a set name (letters, digits, _) to the Flow prompt that draws it.")
    return {"kind": "whatif", "characters": chars, "plates": {k: v.strip() for k, v in plates.items()}, "title": str(pkg.get("title") or "WhatIf").strip(), "script": str(pkg["script"]).strip(),
            "voice": str(pkg.get("voice") or "").strip(), "voiceStyle": str(pkg.get("voiceStyle") or "").strip(),
            "musicPrompt": str(pkg.get("musicPrompt") or "").strip(), "scenes": scenes, "shots": shots,
            "lang": pkg.get("lang") if pkg.get("lang") in ("en", "ja") else detect_lang(script)}


def pack(folder):
    """A package from a folder: meta.json (title, script, voice, voiceStyle, musicPrompt, shots) and scenes.js."""
    with open(os.path.join(folder, "meta.json"), encoding="utf-8") as f:
        pkg = json.load(f)
    with open(os.path.join(folder, "scenes.js"), encoding="utf-8") as f:
        pkg["scenes"] = f.read()
    pkg.pop("cards", None)
    return load_package(json.dumps(pkg))


# ---------- 3D sets (plates) ----------
PLATE_STYLE = ("Stylized 3D animated game render, like a polished indie video game cutscene: soft global illumination, "
               "rich saturated colours, clean simple shapes with real textures, gentle depth of field, cinematic wide "
               "framing, vertical 9:16. Empty set: no people, no characters, no animals, no text, no letters, no logos. "
               "Keep the lower middle of the picture as open ground or floor where characters can stand.")


def plate_prompt(prompt):
    return f"{prompt.strip().rstrip('.')}. {PLATE_STYLE}"


def plate_path(folder, name):
    return os.path.join(folder, name + ".png")


def plates_missing(pkg, folder):
    """[(prompt, dst)] of the package's sets not drawn yet, or drawn from another prompt (plates.json keeps them)."""
    try:
        with open(os.path.join(folder, "plates.json"), encoding="utf-8") as f:
            done = json.load(f)
    except (OSError, ValueError):
        done = {}
    return [(plate_prompt(pr), plate_path(folder, k)) for k, pr in (pkg.get("plates") or {}).items()
            if done.get(k) != pr or not os.path.isfile(plate_path(folder, k))]


def plates_saved(pkg, folder):
    """Remember which prompt drew each picture that is there now."""
    try:
        with open(os.path.join(folder, "plates.json"), encoding="utf-8") as f:
            done = json.load(f)
    except (OSError, ValueError):
        done = {}
    for k, pr in (pkg.get("plates") or {}).items():
        if os.path.isfile(plate_path(folder, k)):
            done[k] = pr
    with open(os.path.join(folder, "plates.json"), "w", encoding="utf-8") as f:
        json.dump(done, f, ensure_ascii=False, indent=1)


def draw_plates(session, pkg, folder, log=lambda _m: None):
    """Flow draws the sets that are missing (one more try for those that fail). Returns the names still missing."""
    os.makedirs(folder, exist_ok=True)
    jobs = plates_missing(pkg, folder)
    if jobs:
        log(f"Flow: drawing {len(jobs)} 3D set(s)")
        _, failed = session.flow_pictures(jobs, refs=[], ratio="9:16")
        if failed:
            session.flow_pictures(failed, refs=[], ratio="9:16")
    plates_saved(pkg, folder)
    return [os.path.basename(d)[:-4] for _, d in plates_missing(pkg, folder)]


def plate_urls(pkg, folder):
    """{name: data URL} of the sets drawn so far (the drawing page loads nothing from the network)."""
    out = {}
    for k in (pkg.get("plates") or {}):
        path = plate_path(folder or "", k)
        if folder and os.path.isfile(path):
            # Flow's pictures are 1536x2752 PNGs of 5-7 MB: a JPEG a little bigger than the frame (the camera zooms in)
            # keeps the page small
            import cv2
            import numpy as np
            img = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR)
            if img is None:
                continue
            if img.shape[1] > 1400:
                img = cv2.resize(img, (1400, round(img.shape[0] * 1400 / img.shape[1])), interpolation=cv2.INTER_AREA)
            ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 90])
            if ok:
                out[k] = "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode()
    return out


# ---------- timing ----------
def _norm(w):
    return re.sub(r"[^\w]", "", w.lower())


def _split_chars(words):
    """Whisper's Japanese tokens cut into characters, each with an even share of its token's time."""
    out = []
    for t0, t1, w in words:
        cs = [c for c in w if not c.isspace()]
        out += [(t0 + (t1 - t0) * k / len(cs), t0 + (t1 - t0) * (k + 1) / len(cs), c) for k, c in enumerate(cs)]
    return out


def spell_words(words, script, lang="en"):
    """Whisper's word timings with the script's own words (its spelling and punctuation).
    In Japanese the "words" are the script's characters."""
    if lang == "ja":
        words = [w for w in _split_chars(words) if _norm(w[2])]
    sw = units(script, lang)
    sm = difflib.SequenceMatcher(None, [_norm(w[2]) for w in words], [_norm(x) for x in sw], autojunk=False)
    out = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal" or (i2 - i1) == (j2 - j1):
            out += [(words[a][0], words[a][1], sw[b]) for a, b in zip(range(i1, i2), range(j1, j2))]
        elif i2 > i1 and j2 > j1:
            t0, t1, n = words[i1][0], words[i2 - 1][1], j2 - j1
            out += [(t0 + (t1 - t0) * k / n, t0 + (t1 - t0) * (k + 1) / n, sw[b]) for k, b in enumerate(range(j1, j2))]
        elif j2 > j1 and out:
            out += [(out[-1][1], out[-1][1] + 0.12, sw[b]) for b in range(j1, j2)]
    return out or words


def cut_list(pkg, words, log=lambda _m: None, lang="en"):
    """[[scene, start, end], ...]: each shot starts on its words (found in order), the first at 0."""
    W_ = [_norm(w[2]) for w in words]
    end = words[-1][1] + 1.2
    edl, pos = [], 0
    for i, (frm, name) in enumerate(pkg["shots"]):
        want = [x for x in (_norm(x) for x in units(frm, lang)) if x]
        start = 0.0 if i == 0 else None
        for j in range(pos, len(W_) - len(want) + 1):
            if W_[j:j + len(want)] == want:
                if i:
                    start = words[j][0]
                pos = j + 1
                break
        if start is None:
            start = (edl[-1][1] + 0.8) if edl else 0.0
            log(f"Shot {i + 1} (“{frm}”): words not found in the narration; placed after the shot before")
        edl.append([name, start, None])
    edl.sort(key=lambda e: e[1])
    for a, b in zip(edl, edl[1:]):
        a[2] = max(b[1], a[1] + 0.2)
    edl[-1][2] = max(end, edl[-1][1] + 0.5)
    return edl, edl[-1][2]


def captions(words, lang="en"):
    """The narration in short pieces: up to 4 words (Japanese: 12 characters), a new piece after each comma or
    sentence end."""
    caps, cur = [], []
    most, ends, sep = (12, ("、", "。", "！", "？", "!", "?", "」", "』"), "") if lang == "ja" else (4, (".", "?", "!", ","), " ")
    for w in words:
        cur.append(w)
        if len(cur) >= most or w[2].rstrip().endswith(ends):
            caps.append([cur[0][0], cur[-1][1], sep.join(x[2] for x in cur)])
            cur = []
    if cur:
        caps.append([cur[0][0], cur[-1][1], sep.join(x[2] for x in cur)])
    for a, b in zip(caps, caps[1:]):
        a[1] = max(a[1], min(b[0], a[1] + 0.4))
    return caps


# ---------- the drawing page ----------
CSP = ("default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; "
       "img-src data: blob:; font-src 'none'; connect-src 'none'")


def _launch(pw, chrome):
    return pw.chromium.launch(executable_path=chrome, headless=True, chromium_sandbox=True)


def _page(browser, pkg, errors):
    """A page with the kit and the story's scenes. Nothing may load from the network."""
    page = browser.new_page(viewport={"width": W, "height": H})
    page.route("**/*", lambda route: route.abort())
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_content(f'<head><meta http-equiv="Content-Security-Policy" content="{CSP}"></head>'
                     f'<body style="margin:0;background:#000"><svg id="plates" width="0" height="0" style="position:absolute">'
                     f'</svg><svg id="fg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
                     f'xmlns="http://www.w3.org/2000/svg"></svg></body>')
    for js in ("cast.js", "kit.js"):
        page.add_script_tag(path=os.path.join(ASSETS, js))
    # the story's own cast before its scenes: they may read LOOKS.<name> when they load
    page.evaluate("c => Object.assign(LOOKS, c)", pkg.get("characters") or {})
    page.add_script_tag(content=pkg["scenes"])
    if errors:
        raise RuntimeError("The scenes' code has an error: " + errors[0][:300])
    return page


# ---------- the video ----------
def render(chrome, ffmpeg, pkg, words, dst, voice, music=None, music_volume=0.16, work=None, captions_on=True,
           on_progress=lambda _v: None, should_cancel=lambda: False, log=lambda _m: None, lang="en", plates=None):
    """Draw the whole video and encode it with the voice (and music). `words`: the narration's timed words (spelled
    as the script). Returns the duration."""
    from playwright.sync_api import sync_playwright
    work = work or os.path.join(os.path.dirname(dst), "_work")
    os.makedirs(work, exist_ok=True)
    edl, dur = cut_list(pkg, words, log, lang)
    log(f"{len(edl)} shots over {dur:.1f} s")
    silent = os.path.join(work, "silent.mp4")
    errors = []
    with sync_playwright() as pw:
        browser = _launch(pw, chrome)
        try:
            page = _page(browser, pkg, errors)
            page.evaluate("o => whatifSetup(o)", {"edl": edl, "caps": captions(words, lang), "captions": captions_on,
                                                   "words": [[w[0], w[1]] for w in words], "lang": lang,
                                                   "characters": pkg.get("characters") or {}, "plates": plate_urls(pkg, plates)})
            import editor   # the encoder this ffmpeg and this PC have (Quick Sync, NVENC, OpenH264...)
            label, enc_args, pix = editor._encoder_args(ffmpeg, W, H, FPS)
            log(f"Encoding with {label}")
            ff = subprocess.Popen([ffmpeg, "-v", "error", "-y", "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg",
                                   "-i", "-", "-vf", f"format={pix}"] + enc_args + [silent],
                                  stdin=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            n = int(dur * FPS)
            try:
                for f in range(n):
                    if should_cancel():
                        raise Cancelled()
                    t = f / FPS
                    shot = next((e for e in edl if e[1] <= t < e[2]), edl[-1])
                    page.evaluate("t => renderFrame(t)", t)
                    try:
                        ff.stdin.write(page.screenshot(type="jpeg", quality=92))
                    except OSError:
                        raise RuntimeError("ffmpeg stopped: " + ff.stderr.read().decode("utf-8", "replace")[-400:])
                    if f % 30 == 0:
                        on_progress(0.95 * f / n)
                    if errors:
                        raise RuntimeError(f"Scene error at {t:.1f} s ({shot[0]}): {errors[0][:300]}")
            finally:
                ff.stdin.close()
                ff.wait()
        finally:
            browser.close()
    amix = (f"[2:a]volume={music_volume},afade=t=out:st={max(dur - 2, 0):.2f}:d=2[m];[1:a][m]amix=inputs=2:duration=first:"
            "normalize=0,loudnorm=I=-14:TP=-1.5[a]") if music else "[1:a]loudnorm=I=-14:TP=-1.5[a]"
    cmd = [ffmpeg, "-v", "error", "-y", "-i", silent, "-i", voice] + (["-stream_loop", "-1", "-i", music] if music else [])
    cmd += ["-filter_complex", amix, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", dst]
    r = subprocess.run(cmd, capture_output=True, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if r.returncode:
        raise RuntimeError("ffmpeg: " + (r.stderr or "")[-400:])
    on_progress(1.0)
    return dur


def grid(chrome, pkg, dst, log=print, plates=None):
    """One frame per shot (60% into it), with the narration timed at 0.33 s a word: a quick look before rendering."""
    import cv2
    import numpy as np
    from playwright.sync_api import sync_playwright
    lang = pkg.get("lang", "en")
    step = 0.12 if lang == "ja" else 0.33   # Japanese: about 8 characters a second
    words = [(i * step, i * step + step * .8, w) for i, w in enumerate(units(pkg["script"], lang))]
    edl, _ = cut_list(pkg, words, log, lang)
    errors, tiles = [], []
    with sync_playwright() as pw:
        browser = _launch(pw, chrome)
        try:
            page = _page(browser, pkg, errors)
            page.evaluate("o => whatifSetup(o)", {"edl": edl, "caps": captions(words, lang), "captions": True,
                                                   "words": [[w[0], w[1]] for w in words], "lang": lang,
                                                   "characters": pkg.get("characters") or {}, "plates": plate_urls(pkg, plates)})
            for name, a, b in edl:
                t = a + (b - a) * 0.6
                page.evaluate("t => renderFrame(t)", t)
                img = cv2.imdecode(np.frombuffer(page.screenshot(type="jpeg", quality=85), np.uint8), 1)
                img = cv2.resize(img, (216, 384))
                cv2.putText(img, f"{t:.1f} {name}", (4, 16), 0, .45, (0, 255, 255), 1)
                tiles.append(img)
        finally:
            browser.close()
    if errors:
        log("PAGE ERRORS: " + " | ".join(errors[:3]))
    while len(tiles) % 7:
        tiles.append(np.zeros_like(tiles[0]))
    cv2.imwrite(dst, cv2.vconcat([cv2.hconcat(tiles[i:i + 7]) for i in range(0, len(tiles), 7)]))
    return dst


if __name__ == "__main__":
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    if sys.argv[1] == "pack":
        p = pack(sys.argv[2])
        with open(sys.argv[3], "w", encoding="utf-8") as f:
            json.dump(p, f, ensure_ascii=False)
        print(f"{sys.argv[3]}: {len(units(p['script'], p['lang']))} {'characters' if p['lang'] == 'ja' else 'words'}, {len(p['shots'])} shots")
    elif sys.argv[1] == "check":
        with open(sys.argv[2], encoding="utf-8") as f:
            p = load_package(f.read())
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import app  # noqa: E402 - the Chrome Portable folder from the app's settings
        root = app.load_settings().get("ttChromeRoot") or ""
        print(grid(chrome_exe(root), p, sys.argv[3], plates=sys.argv[4] if len(sys.argv) > 4 else None))
    elif sys.argv[1] == "plates":
        with open(sys.argv[2], encoding="utf-8") as f:
            p = load_package(f.read())
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import app  # noqa: E402
        import labs  # noqa: E402
        s = app.load_settings()
        prof = (s.get("s3d") or {}).get("profile") or ""
        with labs.Session(s.get("ttChromeRoot") or "", prof, os.path.join(sys.argv[3], "_shots"), print, lambda: False) as sess:
            left = draw_plates(sess, p, sys.argv[3], print)
        print("missing: " + ", ".join(left) if left else "all sets drawn")
