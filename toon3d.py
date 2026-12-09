"""Toon3D videos (the 3D tab): 2D flat cartoon people in a 3D toon world (three.js), like the bridge short.

A story arrives as a script package (JSON, made by Claude with E:/projects/cartoon-3d scripts/pack3d.mjs): the
narration, the voice and music settings, the shot list (for show) and `code`, the story's page bundle (engine and
story together). The app voices the narration and times the words with Whisper; the page times its own shots on
those words (window.TOON3D.words), a headless Chrome Portable (with the GPU) draws every frame and ffmpeg encodes
the video with the voice and music.

    python toon3d.py check <package.json> <grid.jpg>     one frame per shot, on the package's own studio timing
"""
import json
import os
import re
import subprocess
import sys

import whatif

FPS = 30
W, H = 1080, 1920
RESTART_EVERY = 450   # frames drawn per Chrome before a fresh one
LOST_JS = "[...document.querySelectorAll('canvas')].some(c => { const g = c.getContext('webgl2') || c.getContext('webgl'); return !!g && g.isContextLost(); })"
CSP = ("default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; "
       "img-src data: blob:; font-src 'none'; connect-src 'none'; worker-src blob:")
# WebGL on the GPU in headless Chrome (without these it falls back to a slow software renderer or none)
GPU_ARGS = ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"]


class Cancelled(Exception):
    pass


# ---------- the package ----------
def load_package(text):
    text = (text or "").strip()
    m = re.search(r"```(?:json)?\s*(.*?)```", text, re.S)
    if m:
        text = m.group(1).strip()
    try:
        pkg = json.loads(text)
    except ValueError:
        raise ValueError("This is not a 3D script package (it should be JSON).")
    if not isinstance(pkg, dict) or pkg.get("kind") != "toon3d":
        raise ValueError("This is not a 3D script package (kind should be \"toon3d\").")
    for key in ("title", "script", "code"):
        if not isinstance(pkg.get(key), str) or not pkg[key].strip():
            raise ValueError(f"The package has no {key}.")
    shots = pkg.get("shots")
    if not isinstance(shots, list) or not shots:
        raise ValueError("The package has no shots.")
    pkg["shots"] = [[str(s[0]), str(s[1])] for s in shots]
    if pkg.get("lang") not in ("en", "ja"):
        pkg["lang"] = "en"
    return pkg


# ---------- checks ----------
def voice_problem(heard, words, script, lang="en"):
    """Why the narration can't be used, or None. `heard`: Whisper's words; `words`: the same spelled as the script.
    AI Studio sometimes reads a part twice, skips one or stops for a long pause, and the shots then land wrong."""
    import difflib
    sw = [whatif._norm(x) for x in whatif.units(script, lang)]
    hw = [whatif._norm(w[2]) for w in heard]
    if len(hw) > len(sw) + 8:
        return f"the voice says {len(hw)} words for a {len(sw)}-word script (a part was read twice)"
    same = sum(b.size for b in difflib.SequenceMatcher(None, sw, hw, autojunk=False).get_matching_blocks())
    if same < 0.85 * len(sw):
        return f"only {same} of the script's {len(sw)} words were heard (a part was skipped)"
    gap = max((b[0] - a[1] for a, b in zip(words, words[1:])), default=0)
    if gap > 2.0:
        return f"a {gap:.1f} s pause in the middle of the voice"
    return None


def _luma(jpg):
    import cv2
    import numpy as np
    im = cv2.imdecode(np.frombuffer(jpg, np.uint8), cv2.IMREAD_GRAYSCALE)
    return float(im[: int(im.shape[0] * 0.7)].mean())   # above the captions


DARK, LIFT_TO, LIFT_MAX = 42.0, 52.0, 1.35


def _measure(page, shots):
    """{shot id: brightness gain} for shots too dark to read on a phone (the frame mean above the captions)."""
    lift = {}
    for s in shots:
        ls = []
        for u in (0.25, 0.6, 0.9):
            page.evaluate("f => toon3d.seek(f)", s["a"] + int(u * (s["b"] - s["a"])))
            ls.append(_luma(page.screenshot(type="jpeg", quality=70)))
        m = sum(ls) / len(ls)
        if m < DARK:
            lift[str(s["id"])] = round(min(LIFT_MAX, LIFT_TO / max(m, 1.0)), 2)
    return lift


def _notes(page, shots):
    """The runtime's safe-frame notes, one line per shot: badges it pulled into the frame, and near people it found
    mostly cut off by the frame's side (left as they are: the package should move them)."""
    raw = page.evaluate("(window.__t3notes || []).splice(0)")
    per = {}
    for r in raw:
        f, what = r.split("|", 1)
        s = next((x for x in shots if x["a"] <= int(f) < x["b"]), None)
        if s:
            per.setdefault(f"{s['id']} {s['kind']}", set()).add(what)
    words = {"badge": "badge pulled into the frame", "cut": "a near person is mostly out of the frame"}
    return [f"shot {k}: {'; '.join(words.get(w, w) for w in sorted(v))}" for k, v in per.items()]


# ---------- the drawing page ----------
def _launch(pw, chrome):
    return pw.chromium.launch(executable_path=chrome, headless=True, chromium_sandbox=True, args=GPU_ARGS)


def _page(browser, pkg, data, errors):
    """A page running the story's bundle, given the narration's timing. Nothing may load from the network."""
    page = browser.new_page(viewport={"width": W, "height": H})
    page.route("**/*", lambda route: route.abort())
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_content(f'<head><meta http-equiv="Content-Security-Policy" content="{CSP}"></head>'
                     f'<body style="margin:0;background:#000;overflow:hidden"><div id="root"></div></body>')
    page.add_script_tag(content="window.TOON3D = " + json.dumps(data) + ";")
    page.add_script_tag(content=pkg["code"])
    try:
        page.wait_for_function("window.toon3d && window.toon3d.frames > 0", timeout=60000)
    except Exception:
        raise RuntimeError("The 3D page did not start: " + (errors[0][:300] if errors else "no error shown"))
    if errors:
        raise RuntimeError("The story's code has an error: " + errors[0][:300])
    return page


# ---------- the video ----------
def render(chrome, ffmpeg, pkg, words, dst, voice, music=None, music_volume=0.16, work=None, captions_on=True,
           on_progress=lambda _v: None, should_cancel=lambda: False, log=lambda _m: None, lang="en"):
    """Draw the whole video and encode it with the voice (and music). `words`: the narration's timed words (spelled
    as the script). Returns the duration."""
    from playwright.sync_api import sync_playwright, Error as PlaywrightError
    work = work or os.path.join(os.path.dirname(dst), "_work")
    os.makedirs(work, exist_ok=True)
    silent = os.path.join(work, "silent.mp4")
    data = {"words": [[w[0], w[1], w[2]] for w in words], "caps": whatif.captions(words, lang), "captions": captions_on}
    errors = []
    with sync_playwright() as pw:
        lift = {}

        def fresh():
            # dense worlds slowly use up the GPU and Chrome drops the WebGL context: a new browser starts clean,
            # and seek(f) draws any frame on its own
            br = _launch(pw, chrome)
            pg = _page(br, pkg, data, errors)
            pg.evaluate("l => { window.__t3lift = l; }", lift)
            return br, pg
        browser, page = fresh()
        try:
            n = page.evaluate("toon3d.frames")
            shots = page.evaluate("toon3d.shots")
            log(f"{len(shots)} shots over {n / FPS:.1f} s")
            on_progress(0.0)
            lift.update(_measure(page, shots))
            page.evaluate("l => { window.__t3lift = l; }", lift)
            for k, g in lift.items():
                log(f"Shot {k} is dark: brightened x{g}")
            fixes = []
            import editor   # the encoder this ffmpeg and this PC have (Quick Sync, NVENC, OpenH264...)
            label, enc_args, pix = editor._encoder_args(ffmpeg, W, H, FPS)
            log(f"Encoding with {label}")
            ff = subprocess.Popen([ffmpeg, "-v", "error", "-y", "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg",
                                   "-i", "-", "-vf", f"format={pix}"] + enc_args + [silent],
                                  stdin=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
            try:
                f, restarts, since = 0, 0, 0
                while f < n:
                    if should_cancel():
                        raise Cancelled()
                    if since >= RESTART_EVERY:
                        fixes += _notes(page, shots)
                        browser.close()
                        browser, page = fresh()
                        since = 0
                    try:
                        page.evaluate("f => toon3d.seek(f)", f)
                        shot_jpg = page.screenshot(type="jpeg", quality=92)
                        # a canvas still on the page that lost its context draws nothing (a crossfade layer that
                        # unmounts drops its own context on purpose, and leaves the page with it)
                        if page.evaluate(LOST_JS):
                            raise PlaywrightError("WebGL context lost")
                    except PlaywrightError as ex:
                        restarts += 1
                        if restarts > 20:
                            raise RuntimeError(f"The 3D page kept crashing at {f / FPS:.1f} s: {str(ex)[:200]}")
                        log(f"3D page lost at frame {f} ({str(ex)[:80]}), restarting Chrome")
                        try:
                            browser.close()
                        except PlaywrightError:
                            pass
                        browser, page = fresh()
                        since = 0
                        continue
                    try:
                        ff.stdin.write(shot_jpg)
                    except OSError:
                        raise RuntimeError("ffmpeg stopped: " + ff.stderr.read().decode("utf-8", "replace")[-400:])
                    if f % 30 == 0:
                        on_progress(0.95 * f / n)
                    if errors:
                        shot = next((s for s in shots if s["a"] <= f < s["b"]), shots[-1])
                        raise RuntimeError(f"Story error at {f / FPS:.1f} s (shot {shot['id']} {shot['kind']}): {errors[0][:300]}")
                    f += 1
                    since += 1
                fixes += _notes(page, shots)
                for line in sorted(set(fixes)):
                    log("Safe frame: " + line)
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
    """One frame per shot (60% into it) on the package's own studio timing: a quick look before rendering."""
    import cv2
    import numpy as np
    from playwright.sync_api import sync_playwright
    errors, tiles = [], []
    with sync_playwright() as pw:
        browser = _launch(pw, chrome)
        try:
            page = _page(browser, pkg, {"captions": False}, errors)
            shots = page.evaluate("toon3d.shots")
            lift = _measure(page, shots)   # the grid shows the shots as the video will: dark ones brightened
            page.evaluate("l => { window.__t3lift = l; }", lift)
            for k, g in lift.items():
                log(f"Shot {k} is dark: brightened x{g}")
            for s in shots:
                f = s["a"] + int(0.6 * (s["b"] - s["a"]))
                page.evaluate("f => toon3d.seek(f)", f)
                im = cv2.imdecode(np.frombuffer(page.screenshot(type="jpeg", quality=85), np.uint8), cv2.IMREAD_COLOR)
                im = cv2.resize(im, (270, 480), interpolation=cv2.INTER_AREA)
                cv2.putText(im, f"{s['id']} {s['kind']}", (6, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (0, 0, 0), 4)
                cv2.putText(im, f"{s['id']} {s['kind']}", (6, 22), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)
                tiles.append(im)
            for line in _notes(page, shots):
                log("Safe frame: " + line)
            if errors:
                raise RuntimeError("Story error: " + errors[0][:300])
        finally:
            browser.close()
    cols = 8
    while len(tiles) % cols:
        tiles.append(np.zeros_like(tiles[0]))
    cv2.imwrite(dst, np.vstack([np.hstack(tiles[r:r + cols]) for r in range(0, len(tiles), cols)]), [cv2.IMWRITE_JPEG_QUALITY, 85])
    log(f"{dst}: {len(tiles)} tiles")
    return dst


if __name__ == "__main__":
    if len(sys.argv) >= 4 and sys.argv[1] == "check":
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import app
        root = app.load_settings().get("ttChromeRoot") or ""
        with open(sys.argv[2], encoding="utf-8-sig") as fh:
            p = load_package(fh.read())
        grid(whatif.chrome_exe(root), p, sys.argv[3])
    else:
        print(__doc__)
