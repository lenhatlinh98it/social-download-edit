"""Translate burned-in Chinese captions to Vietnamese with the user's translator project (E:\\projects\\translator).

That project ("Video Text Translator", Electron + Python `vt`) has its own virtual environment with RapidOCR,
deep-translator and Pillow, so the app only runs it: `vt.cli analyze` finds the captions, their times and boxes and
machine-translates them; subtrans_render.py (run with the same Python) erases them and draws the translations.
The segments are kept beside the video in "<video>.vtproj.json", the translator app's own project file.
"""
import json
import os
import subprocess
import sys
import tempfile

DEFAULT_BACKEND = r"E:\projects\translator\backend"
RENDER_SCRIPT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "subtrans_render.py")
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


class Cancelled(Exception):
    pass


def backend_python(backend):
    py = os.path.join(backend or DEFAULT_BACKEND, ".venv", "Scripts", "python.exe")
    if not os.path.isfile(py):
        raise RuntimeError(f"Translator not found: {py} (run setup.bat in the translator project)")
    return py


def project_path(video):
    return video + ".vtproj.json"


def load_project(video):
    try:
        with open(project_path(video), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def save_project(video, segments, info=None):
    old = load_project(video) or {}
    data = {"version": 1, "video": video, "info": info or old.get("info") or {}, "segments": segments}
    with open(project_path(video), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def output_path(video):
    return os.path.splitext(video)[0] + " (phu de Viet).mp4"


def likely_caption(seg):
    """OCR also reads print on the product (口, 乐, 牙…): single characters or flashes under 0.3 s start unticked."""
    text = "".join((seg.get("text_zh") or "").split())
    return len(text) >= 2 and seg["end"] - seg["start"] >= 0.3


def _run(cmd, cwd, on_line, cancel):
    proc = subprocess.Popen(cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=NO_WINDOW,
                            env={**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1"})
    err_lines = []

    def drain():
        for raw in proc.stderr:
            err_lines.append(raw.decode("utf-8", "replace"))
            del err_lines[:-40]
    import threading
    threading.Thread(target=drain, daemon=True).start()
    result, error = None, ""
    for raw in proc.stdout:
        if cancel and cancel():
            proc.kill()
            raise Cancelled()
        try:
            msg = json.loads(raw.decode("utf-8", "replace"))
        except ValueError:
            continue
        if msg.get("type") == "result":
            result = msg
        elif msg.get("type") == "error":
            error = msg.get("message") or ""
        else:
            on_line(msg)
    proc.wait()
    if cancel and cancel():
        raise Cancelled()
    if result is None:
        raise RuntimeError(error or "".join(err_lines).strip()[-400:] or "The translator stopped without a result")
    return result


def _config(data):
    fd, path = tempfile.mkstemp(prefix="subtrans_", suffix=".json")
    with os.fdopen(fd, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    return path


def analyze(backend, video, progress=None, log=None, cancel=None):
    """OCR + machine translation. Returns (segments, info); every segment gets `enabled` from likely_caption."""
    backend = backend or DEFAULT_BACKEND
    cfg = _config({"video": video, "sample_fps": 2, "source": "zh-CN", "target": "vi"})
    stages = {"scan": (0, 70), "refine": (70, 85), "translate": (85, 100)}

    def on_line(msg):
        if msg.get("type") == "progress" and progress:
            a, b = stages.get(msg.get("stage"), (0, 100))
            progress((a + (b - a) * msg.get("pct", 0) / 100) / 100, msg.get("stage", ""))
        elif msg.get("type") == "warn" and log:
            log(msg.get("message", ""))
    try:
        res = _run([backend_python(backend), "-m", "vt.cli", "analyze", "--config", cfg], backend, on_line, cancel)
    finally:
        os.remove(cfg)
    segments = res.get("segments") or []
    for s in segments:
        s["enabled"] = likely_caption(s)
    return segments, res.get("video") or {}


def render(backend, video, segments, ffmpeg, dst=None, progress=None, cancel=None):
    backend = backend or DEFAULT_BACKEND
    dst = dst or output_path(video)
    cfg = _config({"backend": backend, "video": video, "segments": segments, "mode": "render", "output": dst,
                   "ffmpeg": ffmpeg})
    try:
        _run([backend_python(backend), "-I", RENDER_SCRIPT, cfg], backend,
             lambda m: progress and m.get("type") == "progress" and progress(m.get("pct", 0) / 100), cancel)
    finally:
        os.remove(cfg)
    return dst


def preview(backend, video, segments, t):
    """One frame at `t` seconds with the captions replaced; returns JPEG bytes."""
    backend = backend or DEFAULT_BACKEND
    fd, jpg = tempfile.mkstemp(prefix="subtrans_", suffix=".jpg")
    os.close(fd)
    cfg = _config({"backend": backend, "video": video, "segments": segments, "mode": "preview", "output": jpg,
                   "time": t})
    try:
        _run([backend_python(backend), "-I", RENDER_SCRIPT, cfg], backend, lambda m: None, None)
        with open(jpg, "rb") as f:
            return f.read()
    finally:
        os.remove(cfg)
        os.remove(jpg)


if __name__ == "__main__":  # quick manual run: python subtrans.py <video>
    segs, info = analyze(None, sys.argv[1], lambda f, s: print(f"{s} {f:.0%}", end="\r"))
    for s in segs:
        print(s["enabled"], s["start"], s["end"], s["text_zh"], "->", s["text_vi"])
