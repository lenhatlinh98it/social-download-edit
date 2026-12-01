"""WhatIf videos (the 2D-3D tab): flat cut-out cartoons drawn as SVG, with a few 3D shots from Blender.

A story arrives as a script package (JSON, written by Claude in chat): the narration, the voice and music settings,
the story's own scene drawings (JavaScript using assets/whatif/kit.js and cast.js), the shot list (each shot starts
on its words in the narration) and, for the action beats, Blender scripts (Python using assets/whatif/bkit.py).
The app voices the narration, times the words with Whisper, renders the Blender shots, draws every frame in a
headless Chrome and encodes the video with the voice and music. See assets/whatif/README.md for the format.

    python whatif.py pack <folder> <package.json>      folder: meta.json, scenes.js, blender/<shot>.py
    python whatif.py check <package.json> <grid.jpg>   one frame per shot (Blender shots small), timed at 0.33 s/word
"""
import base64
import difflib
import glob
import hashlib
import json
import os
import re
import subprocess
import sys

HERE = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(HERE, "assets", "whatif")
FPS = 30
W, H = 1080, 1920
BLENDER_SCALE = 0.5            # Blender shots render at half size (four times faster), scaled up after


class Cancelled(Exception):
    pass


def chrome_exe(root):
    return os.path.join(root, "App", "Chrome-bin", "chrome.exe")


def find_blender():
    """blender.exe: the newest under Program Files\\Blender Foundation (or $BLENDER), else None."""
    if os.environ.get("BLENDER") and os.path.isfile(os.environ["BLENDER"]):
        return os.environ["BLENDER"]
    found = []
    for base in {os.environ.get("ProgramFiles", r"C:\Program Files"), r"C:\Program Files"}:
        found += glob.glob(os.path.join(base, "Blender Foundation", "*", "blender.exe"))
    return sorted(found, key=lambda p: [int(x) for x in re.findall(r"\d+", os.path.basename(os.path.dirname(p)))] or [0])[-1] if found else None


# ---------- the package ----------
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
    if len(str(pkg.get("script") or "").split()) < 5:
        raise ValueError("The package has no \"script\" (the narration, word for word).")
    scenes, blender = pkg.get("scenes"), pkg.get("blender") or {}
    if not isinstance(scenes, str) or "S." not in scenes:
        raise ValueError("\"scenes\" must be the story's drawing code (JavaScript that fills S.<name>).")
    if not isinstance(blender, dict) or not all(isinstance(v, str) for v in blender.values()):
        raise ValueError("\"blender\" must map each 3D shot's name to its Blender script.")
    bad = [k for k in list(blender) + list(pkg.get("cards") or {}) if not re.fullmatch(r"[A-Za-z_]\w{0,40}", str(k))]
    if bad:   # names become file names in the work folder
        raise ValueError(f"Blender shot and card names must be plain words (letters, digits, _): {bad[0]!r}")
    drawn = _scene_names(scenes)
    shots = []
    for i, sh in enumerate(pkg.get("shots") or [], 1):
        frm, name = (sh[0], sh[1]) if isinstance(sh, (list, tuple)) else (sh.get("from"), sh.get("scene"))
        if not str(frm or "").strip() or not name:
            raise ValueError(f"Shot {i} needs its words (\"from\") and a scene name.")
        if name not in drawn and name not in blender:
            raise ValueError(f"Shot {i}: scene “{name}” is neither drawn in \"scenes\" (S.{name} = …) nor a Blender shot.")
        shots.append([str(frm).strip(), name])
    if not shots:
        raise ValueError("The package has no \"shots\".")
    cards = pkg.get("cards") or {}
    if blender and not isinstance(cards, dict):
        raise ValueError("\"cards\" must map a name to the person drawn on it: {\"who\": \"jake\", \"pose\": \"wave\", …}.")
    return {"kind": "whatif", "title": str(pkg.get("title") or "WhatIf").strip(), "script": str(pkg["script"]).strip(),
            "voice": str(pkg.get("voice") or "").strip(), "voiceStyle": str(pkg.get("voiceStyle") or "").strip(),
            "musicPrompt": str(pkg.get("musicPrompt") or "").strip(), "scenes": scenes, "shots": shots,
            "blender": blender, "cards": cards}


def pack(folder):
    """A package from a folder: meta.json (title, script, voice, voiceStyle, musicPrompt, shots, cards), scenes.js and
    blender/<shot>.py."""
    with open(os.path.join(folder, "meta.json"), encoding="utf-8") as f:
        pkg = json.load(f)
    with open(os.path.join(folder, "scenes.js"), encoding="utf-8") as f:
        pkg["scenes"] = f.read()
    pkg["blender"] = {}
    for p in sorted(glob.glob(os.path.join(folder, "blender", "*.py"))):
        with open(p, encoding="utf-8") as f:
            pkg["blender"][os.path.splitext(os.path.basename(p))[0]] = f.read()
    return load_package(json.dumps(pkg))


# ---------- timing ----------
def _norm(w):
    return re.sub(r"[^\w]", "", w.lower())


def spell_words(words, script):
    """Whisper's word timings with the script's own words (its spelling and punctuation)."""
    sw = script.split()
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


def cut_list(pkg, words, log=lambda _m: None):
    """[[scene, start, end, kind], ...]: each shot starts on its words (found in order), the first at 0."""
    W_ = [_norm(w[2]) for w in words]
    end = words[-1][1] + 1.2
    edl, pos = [], 0
    for i, (frm, name) in enumerate(pkg["shots"]):
        want = [x for x in (_norm(x) for x in frm.split()) if x]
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
        edl.append([name, start, None, "blender" if name in pkg["blender"] else "svg"])
    edl.sort(key=lambda e: e[1])
    for a, b in zip(edl, edl[1:]):
        a[2] = max(b[1], a[1] + 0.2)
    edl[-1][2] = max(end, edl[-1][1] + 0.5)
    return edl, edl[-1][2]


def captions(words):
    """The narration in short pieces: up to 4 words, a new piece after each comma or sentence end."""
    caps, cur = [], []
    for w in words:
        cur.append(w)
        if len(cur) == 4 or w[2].rstrip().endswith((".", "?", "!", ",")):
            caps.append([cur[0][0], cur[-1][1], " ".join(x[2] for x in cur)])
            cur = []
    if cur:
        caps.append([cur[0][0], cur[-1][1], " ".join(x[2] for x in cur)])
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
                     f'<body style="margin:0;background:#000"><svg id="fg" width="{W}" height="{H}" viewBox="0 0 {W} {H}" '
                     f'xmlns="http://www.w3.org/2000/svg"></svg></body>')
    for js in ("cast.js", "kit.js"):
        page.add_script_tag(path=os.path.join(ASSETS, js))
    page.add_script_tag(content=pkg["scenes"])
    if errors:
        raise RuntimeError("The scenes' code has an error: " + errors[0][:300])
    return page


def _cards(page, pkg, folder):
    """PNG drawings of the people the Blender shots put on cards."""
    out = {}
    os.makedirs(folder, exist_ok=True)
    for name, spec in (pkg.get("cards") or {}).items():
        path = os.path.join(folder, re.sub(r"[^\w-]", "_", name) + ".png")
        page.evaluate("""s => { const look = s.look || s.who, pose = Object.assign({}, POSE[s.pose] || {}, s.extra || {});
            document.body.style.background = 'transparent';
            document.getElementById('fg').innerHTML = `<g transform="translate(540 1880) scale(2.0)">${person(look, pose)}</g>`; }""", spec)
        page.screenshot(path=path, omit_background=True, clip={"x": 0, "y": 200, "width": W, "height": 1700})
        out[name] = path
    page.evaluate("() => { document.body.style.background = '#000'; }")
    return out


# ---------- Blender ----------
def _blender_shot(blender, code, out, frames, cards, scale, only=None, log=lambda _m: None, should_cancel=lambda: False,
                  timeout=3600):
    shot = out + ".py"
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(shot, "w", encoding="utf-8") as f:
        f.write(code)
    cj = out + ".cards.json"
    with open(cj, "w", encoding="utf-8") as f:
        json.dump(cards, f)
    cmd = [blender, "-b", "--factory-startup", "-P", os.path.join(ASSETS, "brun.py"), "--", shot, out, str(frames), cj,
           str(scale), ",".join(map(str, only or []))]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace",
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    tail, done = [], False
    for line in p.stdout:
        tail = (tail + [line.rstrip()])[-25:]
        if "WHATIF_DONE" in line:
            done = True
        if should_cancel():
            p.kill()
            raise Cancelled()
    p.wait(timeout=timeout)
    if not done:
        err = [l for l in tail if "Error" in l or "Traceback" in l or "line " in l][-4:] or tail[-4:]
        raise RuntimeError("Blender shot failed: " + " | ".join(err)[:500])


def render_blender_shots(blender, pkg, edl, cards, work, log=lambda _m: None, on_progress=lambda _v: None,
                         should_cancel=lambda: False, scale=BLENDER_SCALE):
    """Render every Blender shot in the cut list (kept between renders while its script and length stay the same).
    Returns {scene: frame folder}."""
    todo = [e for e in edl if e[3] == "blender"]
    if not todo:
        return {}
    if not blender:
        raise RuntimeError("This story has 3D shots, but Blender isn't installed (blender.org, then render again).")
    with open(os.path.join(ASSETS, "bkit.py"), "rb") as f:
        kit = f.read()
    out = {}
    for k, (name, a, b, _) in enumerate(todo):
        frames = int(round((b - a) * FPS)) + 2
        key = hashlib.sha1(pkg["blender"][name].encode() + kit + json.dumps(cards, sort_keys=True).encode()
                           + f"{frames}:{scale}".encode()).hexdigest()[:12]
        folder = os.path.join(work, f"{name}_{key}")
        if not os.path.isfile(os.path.join(folder, f"f_{frames:04d}.png")):
            log(f"Blender: “{name}”, {frames} frames…")
            on_progress(k / len(todo))
            _blender_shot(blender, pkg["blender"][name], folder, frames, cards, scale, log=log, should_cancel=should_cancel)
        out[name] = folder
    on_progress(1.0)
    return out


def _frame_url(folder, i):
    import cv2
    files = sorted(glob.glob(os.path.join(folder, "f_*.png")))
    if not files:
        return ""
    img = cv2.imread(files[min(i, len(files) - 1)])
    img = cv2.resize(img, (W, H), interpolation=cv2.INTER_CUBIC)
    return "data:image/jpeg;base64," + base64.b64encode(cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 90])[1]).decode()


# ---------- the video ----------
def render(chrome, ffmpeg, pkg, words, dst, voice, music=None, music_volume=0.16, work=None, captions_on=True,
           blender=None, on_progress=lambda _v: None, should_cancel=lambda: False, log=lambda _m: None):
    """Draw the whole video and encode it with the voice (and music). `words`: the narration's timed words (spelled
    as the script). Returns the duration."""
    from playwright.sync_api import sync_playwright
    work = work or os.path.join(os.path.dirname(dst), "_work")
    os.makedirs(work, exist_ok=True)
    edl, dur = cut_list(pkg, words, log)
    log(f"{len(edl)} shots over {dur:.1f} s ({sum(1 for e in edl if e[3] == 'blender')} in Blender)")
    silent = os.path.join(work, "silent.mp4")
    errors = []
    with sync_playwright() as pw:
        browser = _launch(pw, chrome)
        try:
            page = _page(browser, pkg, errors)
            cards = _cards(page, pkg, os.path.join(work, "cards")) if pkg["blender"] else {}
            seq = render_blender_shots(blender or find_blender(), pkg, edl, cards, os.path.join(work, "blender"), log,
                                       lambda v: on_progress(0.35 * v), should_cancel)
            page.evaluate("o => whatifSetup(o)", {"edl": edl, "caps": captions(words), "captions": captions_on,
                                                   "words": [[w[0], w[1]] for w in words]})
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
                    url = _frame_url(seq[shot[0]], int((t - shot[1]) * FPS)) if shot[3] == "blender" else ""
                    page.evaluate("([t, u]) => renderFrame(t, u)", [t, url])
                    try:
                        ff.stdin.write(page.screenshot(type="jpeg", quality=92))
                    except OSError:
                        raise RuntimeError("ffmpeg stopped: " + ff.stderr.read().decode("utf-8", "replace")[-400:])
                    if f % 30 == 0:
                        on_progress(0.35 + 0.6 * f / n)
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


def grid(chrome, pkg, dst, work, blender=None, log=print):
    """One frame per shot (60% into it), with the narration timed at 0.33 s a word: a quick look before rendering.
    Blender shots render just that frame, at a quarter size."""
    import cv2
    import numpy as np
    from playwright.sync_api import sync_playwright
    words = [(i * 0.33, i * 0.33 + 0.27, w) for i, w in enumerate(pkg["script"].split())]
    edl, _ = cut_list(pkg, words, log)
    errors, tiles = [], []
    with sync_playwright() as pw:
        browser = _launch(pw, chrome)
        try:
            page = _page(browser, pkg, errors)
            cards = _cards(page, pkg, os.path.join(work, "cards")) if pkg["blender"] else {}
            page.evaluate("o => whatifSetup(o)", {"edl": edl, "caps": captions(words), "captions": True,
                                                   "words": [[w[0], w[1]] for w in words]})
            for name, a, b, kind in edl:
                t = a + (b - a) * 0.6
                url = ""
                if kind == "blender":
                    f = int((t - a) * FPS) + 1
                    folder = os.path.join(work, "check_" + name)
                    _blender_shot(blender or find_blender(), pkg["blender"][name], folder, int((b - a) * FPS) + 2, cards, 0.25, [f], log)
                    url = _frame_url(folder, 0)
                page.evaluate("([t, u]) => renderFrame(t, u)", [t, url])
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
        print(f"{sys.argv[3]}: {len(p['script'].split())} words, {len(p['shots'])} shots, {len(p['blender'])} in Blender")
    elif sys.argv[1] == "check":
        with open(sys.argv[2], encoding="utf-8") as f:
            p = load_package(f.read())
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import app  # noqa: E402 - the Chrome Portable folder from the app's settings
        root = app.load_settings().get("ttChromeRoot") or ""
        print(grid(chrome_exe(root), p, sys.argv[3], os.path.join(os.path.dirname(os.path.abspath(sys.argv[3])), "_check")))
