"""Roblox videos (the Roblox tab): blocky characters in a 3D suburban town, "In this town..." stories.

A story arrives as a script package (JSON, written by Claude, see assets/roblox/README.md): the narration, the voice
and music settings, the cast (looks) and the shot list (set, camera, who is in it, what they do). There is no code in a
package: the kit (assets/roblox/kit.js, three.js) stages and films every shot. The app voices the narration and
times the words with Whisper; each shot starts on its cue words, a headless Chrome draws every frame on the GPU and
ffmpeg encodes the video with the voice and music.

    python roblox.py check <package.json> <grid.jpg>     one frame per shot, on an estimated timing
"""
import json
import mimetypes
import os
import re
import subprocess
import sys

import whatif

FPS = 30
W, H = 1080, 1920
HERE = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(HERE, "assets", "roblox")
ORIGIN = "http://roblox.local/"
GPU_ARGS = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"]

# the kit's names (assets/roblox/kit.js): keep in step with it
SETS = ["street", "house", "road", "crime", "town", "park", "school", "downtown", "townhall", "forest", "lake", "mansion", "farm",
        "office", "bedroom", "living", "classroom", "bank", "shop", "kitchen", "station", "basement", "garage", "vault", "cab", "workshop",
        "float", "floathigh", "space", "clocksquare", "goldtower", "fair", "dome", "domeschool", "seafloor", "surface", "seasurface",
        "globe", "globeedge", "globeroof", "garden", "lawn", "porch", "porchtop", "sill", "dragon", "dragonhead", "train", "trainpark", "traingap",
        "beach", "ice", "icehouse", "icecastle", "summer", "summerhouse", "mirror", "lakeside", "belltower", "gear", "charge",
        "chain", "chainhouse", "skytop", "skyunder", "skymid", "shell", "shellbeach", "shellcoast", "shellschool", "shellplaza", "babyturtle", "turtlehead", "lamptown", "lampshop", "shadowtown", "desert", "desertriver", "mayorhouse", "tearmachine", "bottle", "bottlefield", "bottleneck", "bottleglass", "polar", "polarbakery", "polarhill", "frozenlake", "lastfarm", "edge", "hourtown", "hourgarden", "hourwall", "hourtop", "hourplaza", "legtown", "legfield", "legriver", "clearing", "candy", "chocoriver", "candybakery", "candletop", "cakeedge", "slice", "harbor", "seabed", "shipwreck", "plughole", "duckride",
        "moontown", "moonbakery", "moonroof", "moontop", "churchtower", "chessboard", "chesshome", "chesscastle", "chessking", "chessedge", "chessbox", "chessfinger", "startown", "starporch", "starhill", "seedtown", "seedplot", "seedshop", "seedtower", "seedroots", "oldtree", "musictown", "musicplaza", "musicedge", "musicgears", "musicdrum", "musickey", "musickeynear", "popuptown", "popupnight", "popedge", "beanleaf", "beanschool", "beanclimb", "beanbottom", "balltown", "balledge", "painttown", "painthill", "paintedge", "sandtown", "sandwall", "sandtop", "sandbeach", "sandpost", "sandeastview", "sandsill"]
CAMS = ["wide", "medium", "close", "zoom", "low", "high", "top", "orbit", "dutch", "behind", "push", "pull", "crane",
        "track", "ots", "aerial", "flyover", "drone"]
ACTS = ["idle", "talk", "point", "cheer", "shock", "think", "wave", "shrug", "sit", "type", "lie", "fall", "cry", "give",
        "hold", "dance", "jump", "kneel", "angry", "facepalm", "hug", "scared", "laugh", "phone", "search", "sleep",
        "walkin", "walkout", "walk", "run", "runin", "runout", "chase", "swim", "climb"]
FACES = ["smile", "happy", "o", "open", "flat", "smirk", "frown", "sad", "cry", "angry", "shock", "sleep", "wink", "sweat"]
LOOKS = ["kid", "boy", "girl", "man", "woman", "detective", "police", "grandma", "grandpa", "boss", "rich", "robber",
         "doctor", "teacher", "mailman", "chef", "baker", "mayor", "judge", "clown", "robot", "iceguard", "queen", "diver"]
STYLES = ["spiky", "wavy", "long", "ponytail", "short", "bun", "bald", "cap", "beanie", "police", "chef"]
OUTFITS = ["plain", "suit", "tie", "police", "hoodie", "coat", "apron", "letter", "dollar"]
HAND = ["phone", "letter", "money", "moneybag", "key", "gift", "magnifier", "cup", "book", "trophy", "ticket", "pizza",
        "hammer", "umbrella", "icecream", "flower", "coin", "jar", "cards", "camera", "rod", "sponge", "bowl", "gavel", "spoon", "sock", "cookiejar", "bag", "box", "pan", "teddy",
        "watch", "trumpet", "drum", "milk", "shovel", "flashlight", "wristlight", "sandwich", "wrench", "photo", "wateringcan", "onion", "goldbottle", "lantern", "cane", "skateboard", "broom",
        "moonslice", "star", "starjar", "starknit", "pail", "axe", "brush", "flag", "lidbowl", "walker"]
PROPS = ["police", "car", "cashpile", "gifts", "sign", "moneyrain", "confetti", "truck", "bus", "bench", "bike", "balloons",
         "table", "machine", "door", "globe", "statue", "cake", "screen", "clock", "streetclock", "dog", "jail", "flood",
         "fireworks", "brokenwindow", "cardtable", "bucket", "notebook",
         "trashcan", "trap", "seccam", "loot", "junkstatue", "splat", "chess", "pizzaoven", "stink", "toys", "paper", "longtable", "parts", "msg", "cat", "mower", "ferris", "bedbelt", "fishjar", "tractor", "piano", "tearpipe", "frogs", "crib", "sprouts", "tent", "oldpizza", "candyjail", "jellycar", "teeth", "leghouse", "starsoup", "wheelbed", "paperdog", "paintdog", "steerrope", "pond"]
TIMES = ["day", "dusk", "night"]
WEATHER = ["rain", "snow", "storm"]
SHOPS = ["market", "memory"]


class Cancelled(Exception):
    pass


# ---------- the package ----------
def _names(where, got, allowed):
    if got not in allowed:
        raise ValueError(f"{where}: \"{got}\" is not one of: {', '.join(allowed)}")


def load_package(text):
    text = (text or "").strip()
    m = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    if m:
        text = m.group(1).strip()
    try:
        pkg = json.loads(text)
    except ValueError:
        raise ValueError("This is not a Roblox script package (it should be JSON).")
    if not isinstance(pkg, dict) or pkg.get("kind") != "roblox":
        raise ValueError("This is not a Roblox script package (kind should be \"roblox\").")
    for key in ("title", "script"):
        if not isinstance(pkg.get(key), str) or not pkg[key].strip():
            raise ValueError(f"The package has no {key}.")
    pkg["title"], pkg["script"] = pkg["title"].strip(), pkg["script"].strip()
    pkg["time"] = pkg.get("time") or "dusk"
    _names("time", pkg["time"], TIMES)
    cast = pkg.get("cast") or {}
    if not isinstance(cast, dict):
        raise ValueError("cast should be {name: look}.")
    for name, d in cast.items():
        d = {"look": d} if isinstance(d, str) else d
        if not isinstance(d, dict):
            raise ValueError(f"cast {name}: should be a look name or an object.")
        if "look" in d:
            _names(f"cast {name} look", d["look"], LOOKS)
        if "style" in d:
            _names(f"cast {name} style", d["style"], STYLES)
        if "outfit" in d:
            _names(f"cast {name} outfit", d["outfit"], OUTFITS)
        if "face" in d:
            _names(f"cast {name} face", d["face"], FACES)
        cast[name] = d
    pkg["cast"] = cast
    shots = pkg.get("shots")
    if not isinstance(shots, list) or not shots:
        raise ValueError("The package has no shots.")
    for i, s in enumerate(shots, 1):
        if not isinstance(s, dict) or not str(s.get("cue") or "").strip():
            raise ValueError(f"Shot {i} has no cue (the words it starts on).")
        s["set"] = s.get("set") or "street"
        s["cam"] = s.get("cam") or "wide"
        _names(f"shot {i} set", s["set"], SETS)
        _names(f"shot {i} cam", s["cam"], CAMS)
        if s.get("time"):
            _names(f"shot {i} time", s["time"], TIMES)
        if s.get("weather"):
            _names(f"shot {i} weather", s["weather"], WEATHER)
        if s.get("shop"):
            _names(f"shot {i} shop", s["shop"], SHOPS)
        s["who"] = list(s.get("who") or [])
        for n in s["who"]:
            if n not in cast:
                raise ValueError(f"Shot {i}: \"{n}\" is not in the cast.")
        for n, a in (s.get("acts") or {}).items():
            _names(f"shot {i} act of {n}", a, ACTS)
        for n, f in (s.get("faces") or {}).items():
            _names(f"shot {i} face of {n}", f, FACES)
        for n, p in (s.get("hold") or {}).items():
            _names(f"shot {i} hold of {n}", p, HAND)
        for p in s.get("props") or []:
            _names(f"shot {i} prop", p, PROPS)
        if s.get("leash") and s["leash"] not in cast:
            raise ValueError(f"Shot {i}: leash \"{s['leash']}\" is not in the cast.")
        if s.get("from") not in (None, "left", "right"):
            raise ValueError(f"Shot {i}: from should be left or right.")
    if pkg.get("lang") not in ("en", "ja"):
        pkg["lang"] = "en"
    return pkg


def shot_rows(pkg):
    """[[cue, what], ...] for the tab's shot list."""
    rows = []
    for s in pkg["shots"]:
        who = ", ".join(f"{n} {(s.get('acts') or {}).get(n, '')}".strip() for n in s["who"])
        rows.append([s["cue"], f"{s['set']} · {s['cam']}" + (f" · {who}" if who else "")])
    return rows


def cuts(pkg, words, log=lambda _m: None, lang="en"):
    """[[t0, t1], ...] in the package's shot order: each shot starts on its cue words."""
    edl, _ = whatif.cut_list({"shots": [[s["cue"], i] for i, s in enumerate(pkg["shots"])]}, words, log, lang)
    out = [None] * len(pkg["shots"])
    for i, t0, t1 in edl:
        out[i] = [round(t0, 3), round(t1, 3)]
    return out


def studio_words(script, lang="en", rate=2.7):
    """Words on an even reading pace (2.7 words a second), for a check before the voice exists."""
    out, t = [], 0.3
    for w in whatif.units(script, lang):
        d = 1 / rate + (0.25 if w.endswith((".", "!", "?")) else 0.08 if w.endswith(",") else 0)
        out.append((t, t + 1 / rate * 0.9, w))
        t += d
    return out


def voice_problem(heard, words, script, lang="en"):
    import toon3d
    return toon3d.voice_problem(heard, words, script, lang)


# ---------- the drawing page ----------
def _serve(route):
    """Only the kit's own files (assets/roblox); nothing else loads."""
    url = route.request.url
    if not url.startswith(ORIGIN):
        return route.abort()
    rel = url[len(ORIGIN):].split("?")[0]
    path = os.path.normpath(os.path.join(ASSETS, rel))
    if not path.startswith(os.path.normpath(ASSETS) + os.sep) or not os.path.isfile(path):
        return route.fulfill(status=404, body="")
    ctype = "text/javascript" if path.endswith(".js") else mimetypes.guess_type(path)[0] or "application/octet-stream"
    with open(path, "rb") as f:
        route.fulfill(status=200, body=f.read(), headers={"Content-Type": ctype})


def _launch(pw, chrome):
    exe = chrome if chrome and os.path.isfile(chrome) else None   # the check tool can use Playwright's own Chromium
    return pw.chromium.launch(executable_path=exe, headless=True, args=GPU_ARGS)


def _page(browser, data, errors):
    page = browser.new_page(viewport={"width": W, "height": H})
    page.route("**/*", _serve)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.add_init_script("window.ROBLOX = " + json.dumps(data) + ";")
    page.goto(ORIGIN + "index.html")
    try:
        page.wait_for_function("window.ready === true", timeout=90000)
    except Exception:
        raise RuntimeError("The Roblox page did not start: " + (errors[0][:300] if errors else "no error shown"))
    if errors:
        raise RuntimeError("The Roblox page has an error: " + errors[0][:300])
    return page


def _data(pkg, words, cut, captions_on):
    keep = ("time", "cast", "shots")
    return {"pkg": {k: pkg[k] for k in keep if k in pkg}, "cuts": cut, "words": [[w[0], w[1], w[2]] for w in words],
            "captions": captions_on}


# ---------- the video ----------
def render(chrome, ffmpeg, pkg, words, dst, voice, music=None, music_volume=0.16, work=None, captions_on=True,
           on_progress=lambda _v: None, should_cancel=lambda: False, log=lambda _m: None, lang="en"):
    """Draw the whole video and encode it with the voice (and music). Returns the duration."""
    from playwright.sync_api import sync_playwright, Error as PlaywrightError
    import editor
    work = work or os.path.join(os.path.dirname(dst), "_work")
    os.makedirs(work, exist_ok=True)
    silent = os.path.join(work, "silent.mp4")
    cut = cuts(pkg, words, log, lang)
    cut[-1][1] = max(cut[-1][1], words[-1][1] + 1.0)
    data = _data(pkg, words, cut, captions_on)
    errors = []
    with sync_playwright() as pw:
        browser = _launch(pw, chrome)
        page = _page(browser, data, errors)
        try:
            n = page.evaluate("roblox.frames")
            log(f"{len(pkg['shots'])} shots over {n / FPS:.1f} s")
            label, enc_args, pix = editor._encoder_args(ffmpeg, W, H, FPS)
            log(f"Encoding with {label}")
            ff = subprocess.Popen([ffmpeg, "-v", "error", "-y", "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg",
                                   "-i", "-", "-vf", f"format={pix}"] + enc_args + [silent],
                                  stdin=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            try:
                f, restarts = 0, 0
                while f < n:
                    if should_cancel():
                        raise Cancelled()
                    try:
                        page.evaluate("f => roblox.seek(f)", f)
                        jpg = page.screenshot(type="jpeg", quality=92)
                    except PlaywrightError as ex:
                        restarts += 1
                        if restarts > 10:
                            raise RuntimeError(f"The Roblox page kept crashing at {f / FPS:.1f} s: {str(ex)[:200]}")
                        log(f"Page lost at frame {f} ({str(ex)[:80]}), restarting Chrome")
                        try:
                            browser.close()
                        except PlaywrightError:
                            pass
                        browser = _launch(pw, chrome)
                        page = _page(browser, data, errors)
                        continue
                    try:
                        ff.stdin.write(jpg)
                    except OSError:
                        raise RuntimeError("ffmpeg stopped: " + ff.stderr.read().decode("utf-8", "replace")[-400:])
                    if errors:
                        raise RuntimeError(f"Page error at {f / FPS:.1f} s: {errors[0][:300]}")
                    if f % 30 == 0:
                        on_progress(0.95 * f / n)
                    f += 1
            finally:
                ff.stdin.close()
                ff.wait()
        finally:
            browser.close()
    dur = n / FPS
    amix = (f"[2:a]volume={music_volume},afade=t=out:st={max(dur - 2, 0):.2f}:d=2[m];[1:a][m]amix=inputs=2:duration=first:"
            "normalize=0,loudnorm=I=-14:TP=-1.5[a]") if music else "[1:a]loudnorm=I=-14:TP=-1.5[a]"
    cmd = [ffmpeg, "-v", "error", "-y", "-i", silent, "-i", voice] + (["-stream_loop", "-1", "-i", music] if music else [])
    cmd += ["-filter_complex", amix, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", dst]
    r = subprocess.run(cmd, capture_output=True, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if r.returncode:
        raise RuntimeError("ffmpeg: " + (r.stderr or "")[-400:])
    on_progress(1.0)
    return dur


def grid(chrome, pkg, dst, log=print):
    """One frame per shot (60% into it) on an even reading pace: a quick look before rendering."""
    import cv2
    import numpy as np
    from playwright.sync_api import sync_playwright
    words = studio_words(pkg["script"], pkg.get("lang", "en"))
    cut = cuts(pkg, words, log, pkg.get("lang", "en"))
    errors, tiles = [], []
    with sync_playwright() as pw:
        browser = _launch(pw, chrome)
        try:
            page = _page(browser, _data(pkg, words, cut, True), errors)
            for s in page.evaluate("roblox.shots"):
                page.evaluate("f => roblox.seek(f)", s["a"] + int(0.6 * (s["b"] - s["a"])))
                im = cv2.imdecode(np.frombuffer(page.screenshot(type="jpeg", quality=85), np.uint8), cv2.IMREAD_COLOR)
                im = cv2.resize(im, (270, 480), interpolation=cv2.INTER_AREA)
                for c, w in (((0, 0, 0), 4), ((255, 255, 255), 1)):
                    cv2.putText(im, f"{s['id']} {s['kind']}", (6, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.55, c, w)
                tiles.append(im)
            if errors:
                raise RuntimeError("Page error: " + errors[0][:300])
        finally:
            browser.close()
    cols = 8
    while len(tiles) % cols:
        tiles.append(np.zeros_like(tiles[0]))
    cv2.imwrite(dst, np.vstack([np.hstack(tiles[r:r + cols]) for r in range(0, len(tiles), cols)]), [cv2.IMWRITE_JPEG_QUALITY, 85])
    log(f"{dst}: {len(pkg['shots'])} shots, about {cut[-1][1]:.0f} s")
    return dst


if __name__ == "__main__":
    if len(sys.argv) >= 4 and sys.argv[1] == "check":
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        try:
            import app
            root = app.load_settings().get("ttChromeRoot") or ""
        except Exception:
            root = ""
        with open(sys.argv[2], encoding="utf-8-sig") as fh:
            p = load_package(fh.read())
        grid(whatif.chrome_exe(root) if root else None, p, sys.argv[3])
    else:
        print(__doc__)
