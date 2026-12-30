"""Erase burned-in captions and draw the translations, with the translator project's Python (`vt`, Pillow).

Run by subtrans.py as `<translator venv python> subtrans_render.py <config.json>`; never imported by the app.
The config holds: backend (translator backend folder), video, segments, mode ("render" or "preview"), output,
ffmpeg, and for a preview `time`. vt's own layout squeezes the text into the Chinese box (up to 1.7x wide, not kept
inside the frame), so long Vietnamese lines run off the edge and every caption gets a different size; here every
caption uses one size, wraps inside 89% of the width and is split into two balanced lines.
Prints JSON lines: {"type": "progress", "pct"} and {"type": "result", "output"} or {"type": "error", "message"}.
"""
import json
import subprocess
import sys


def out(**payload):
    sys.__stdout__.write(json.dumps(payload) + "\n")  # ASCII: -I ignores PYTHONIOENCODING
    sys.__stdout__.flush()


ENCODERS = [("libx264", ["-c:v", "libx264", "-crf", "18", "-preset", "medium"]),
            ("h264_nvenc", ["-c:v", "h264_nvenc", "-rc", "vbr", "-cq", "19", "-b:v", "0", "-preset", "p5"]),
            ("h264_qsv", ["-c:v", "h264_qsv", "-global_quality", "18"]),
            ("h264_amf", ["-c:v", "h264_amf", "-rc", "cqp", "-qp_i", "18", "-qp_p", "18"]),
            ("libopenh264", ["-c:v", "libopenh264", "-b:v", "12M"])]


def pick_encoder(ffmpeg):
    for name, args in ENCODERS:
        probe = [ffmpeg, "-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=256x256:d=0.2",
                 "-c:v", name, "-f", "null", "-"]
        if subprocess.run(probe, capture_output=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).returncode == 0:
            return args
    raise RuntimeError("ffmpeg has no H.264 encoder")


def main():
    cfg = json.load(open(sys.argv[1], encoding="utf-8"))
    sys.path.insert(0, cfg["backend"])
    import cv2
    import numpy as np
    from PIL import Image, ImageDraw, ImageFont
    from vt.render import erase
    from vt.util import find_font

    cap = cv2.VideoCapture(cfg["video"])
    if not cap.isOpened():
        raise RuntimeError("Cannot open the video")
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
    size = max(16, round(w * float(cfg.get("size", 0.05))))
    max_w, stroke = w * 0.89, max(2, round(size / 13))
    font = ImageFont.truetype(find_font(cfg.get("font") or None), size)

    def wrap(text):
        words, lines, cur = text.split(), [], ""
        for word in words:
            trial = f"{cur} {word}".strip()
            if cur and font.getlength(trial) > max_w:
                lines.append(cur)
                cur = word
            else:
                cur = trial
        lines.append(cur)
        if len(lines) == 2:  # split two lines evenly rather than a long line and a short one
            best = None
            for i in range(1, len(words)):
                a, b = " ".join(words[:i]), " ".join(words[i:])
                widest = max(font.getlength(a), font.getlength(b))
                if widest <= max_w and (best is None or widest < best[0]):
                    best = (widest, [a, b])
            lines = best[1] if best else lines
        return lines

    segs = [s for s in cfg["segments"] if s.get("enabled", True)]
    for s in segs:
        s["_lines"] = wrap((s.get("text_vi") or "").strip()) if (s.get("text_vi") or "").strip() else []

    def apply(frame, t):
        on = [s for s in segs if s["start"] <= t < s["end"]]
        for s in on:
            erase(frame, s, "smart")
        if not any(s["_lines"] for s in on):
            return frame
        img = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        draw = ImageDraw.Draw(img)
        line_h = int(size * 1.25)
        for s in on:
            x, y, bw, bh = s["box"]
            top = y + bh / 2 - line_h * len(s["_lines"]) / 2 + (line_h - size) / 2 - size * 0.1
            top = min(max(0, top), h - line_h * len(s["_lines"]))
            for i, line in enumerate(s["_lines"]):
                draw.text((w / 2 - font.getlength(line) / 2, top + i * line_h), line, font=font,
                          fill=(255, 255, 255), stroke_width=stroke, stroke_fill=(0, 0, 0))
        return cv2.cvtColor(np.array(img), cv2.COLOR_RGB2BGR)

    if cfg.get("mode") == "preview":
        idx = min(total - 1, max(0, int(float(cfg["time"]) * fps)))
        cap.set(cv2.CAP_PROP_POS_FRAMES, idx)
        ok, frame = cap.read()
        if not ok:
            raise RuntimeError("Cannot read that frame")
        cv2.imencode(".jpg", apply(frame, idx / fps), [cv2.IMWRITE_JPEG_QUALITY, 88])[1].tofile(cfg["output"])
        out(type="result", output=cfg["output"])
        return

    cmd = [cfg["ffmpeg"], "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}", "-r", repr(fps),
           "-i", "-", "-i", cfg["video"], "-map", "0:v", "-map", "1:a?", *pick_encoder(cfg["ffmpeg"]),
           "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", cfg["output"]]
    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stderr=subprocess.PIPE,
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    k = 0
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            proc.stdin.write(apply(frame, k / fps).tobytes())
            k += 1
            if k % 15 == 0:
                out(type="progress", pct=min(99, int(k * 100 / total)))
    finally:
        proc.stdin.close()
    err = proc.stderr.read().decode("utf-8", "replace")
    if proc.wait() != 0:
        raise RuntimeError(err.strip()[-400:] or "ffmpeg failed")
    out(type="result", output=cfg["output"], frames=k)


if __name__ == "__main__":
    sys.stdout = sys.stderr  # keep stdout for JSON lines
    try:
        main()
    except Exception as ex:  # noqa: BLE001 - reported to the app as one JSON line
        out(type="error", message=str(ex))
        sys.exit(1)
