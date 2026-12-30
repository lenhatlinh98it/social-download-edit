"""Remove watermarks from pictures and videos.

The user draws boxes over the watermark (kept as fractions of the frame, so one set of boxes fits every file of the
same layout); Flow / Veo's Gemini sparkle can also be found by itself (the masks of affiliate.py).

- Pictures: the boxes are painted over (OpenCV inpainting).
- Videos: each box is filled with real pixels from nearby frames, warped with dense optical flow (when the camera
  moves, the frames around show what the watermark hides). Where no nearby frame shows it (a still camera), the box
  is painted over. Frames are streamed through a window of nearby frames, so long videos do not fill the memory.
"""
import collections
import os
import shutil
import subprocess

NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
VIDEO_EXTS = (".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi")
IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".webp")
STEPS = (3, -3, 6, -6, 9, -9, 12, -12, 16, -16, 20, -20, 26, -26)  # the nearby frames a hidden pixel is taken from
REACH = max(abs(d) for d in STEPS)


class Cancelled(Exception):
    pass


def kind_of(path):
    ext = os.path.splitext(path)[1].lower()
    return "video" if ext in VIDEO_EXTS else "image" if ext in IMAGE_EXTS else ""


def probe(ffprobe, path):
    """{width, height, fps, duration, audio} of a video, as shown (a rotated phone clip has its sides swapped)."""
    import json
    out = subprocess.run([ffprobe, "-v", "error", "-show_entries",
                          "stream=codec_type,width,height,r_frame_rate:stream_side_data=rotation:format=duration",
                          "-of", "json", path], capture_output=True, text=True, encoding="utf-8", errors="replace",
                         creationflags=NO_WINDOW)
    data = json.loads(out.stdout or "{}")
    streams = data.get("streams") or []
    v = next((s for s in streams if s.get("codec_type") == "video"), None)
    if not v:
        raise ValueError("No video stream")
    w, h = int(v["width"]), int(v["height"])
    rot = next((int(sd.get("rotation", 0)) for sd in v.get("side_data_list") or [] if "rotation" in sd), 0)
    if abs(rot) % 180 == 90:
        w, h = h, w
    num, _, den = (v.get("r_frame_rate") or "30/1").partition("/")
    fps = float(num) / float(den or 1) if float(den or 1) else 30.0
    return {"width": w, "height": h, "fps": fps or 30.0, "duration": float((data.get("format") or {}).get("duration") or 0),
            "audio": any(s.get("codec_type") == "audio" for s in streams)}


def read_image(path):
    import cv2
    import numpy as np
    img = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        raise ValueError("Can't read the picture")
    return img


def write_image(img, path):
    import cv2
    ext = os.path.splitext(path)[1].lower() or ".png"
    params = [cv2.IMWRITE_JPEG_QUALITY, 95] if ext in (".jpg", ".jpeg") else []
    ok, buf = cv2.imencode(".jpg" if ext == ".jpeg" else ext, img, params)
    if not ok:
        raise ValueError("Can't write the picture")
    buf.tofile(path)


def video_frame(ffmpeg, path, t):
    """The frame of a video at `t` seconds (BGR), through ffmpeg (OpenCV cannot open every path on Windows)."""
    import cv2
    import numpy as np
    r = subprocess.run([ffmpeg, "-v", "error", "-ss", f"{max(0.0, t):.3f}", "-i", path, "-frames:v", "1", "-f", "image2pipe",
                        "-vcodec", "png", "-"], capture_output=True, creationflags=NO_WINDOW)
    img = cv2.imdecode(np.frombuffer(r.stdout, np.uint8), cv2.IMREAD_COLOR) if r.stdout else None
    if img is None:
        raise ValueError("Can't read a frame of the video")
    return img


def boxes_px(w, h, boxes, grow=4):
    """Boxes as fractions [x, y, w, h] -> pixel rectangles (x0, y0, x1, y1) inside the frame, grown a little."""
    out = []
    for b in boxes or []:
        try:
            x, y, bw, bh = (float(v) for v in b)
        except (TypeError, ValueError):
            continue
        x0, y0 = int(max(0, x * w - grow)), int(max(0, y * h - grow))
        x1, y1 = int(min(w, (x + bw) * w + grow)), int(min(h, (y + bh) * h + grow))
        if x1 - x0 >= 2 and y1 - y0 >= 2:
            out.append((x0, y0, x1, y1))
    return out


def _mask(w, h, rects):
    import numpy as np
    m = np.zeros((h, w), np.uint8)
    for x0, y0, x1, y1 in rects:
        m[y0:y1, x0:x1] = 1
    return m


def image_shape(img, rect):
    """The watermark's own outline inside a box of one picture: the pixels that stand out from the smooth
    background around them (a white or dark mark, letters). None when nothing clearly stands out (the whole box is
    painted over then)."""
    import cv2
    import numpy as np
    x0, y0, x1, y1 = rect
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    pad = max(8, (y1 - y0) // 2, (x1 - x0) // 2)
    X0, Y0 = max(0, x0 - pad), max(0, y0 - pad)
    region = gray[Y0:min(gray.shape[0], y1 + pad), X0:min(gray.shape[1], x1 + pad)]
    k = int(min(51, max(9, (min(x1 - x0, y1 - y0) // 2) | 1)))
    diff = cv2.absdiff(region, cv2.medianBlur(region, k))[y0 - Y0:y1 - Y0, x0 - X0:x1 - X0]
    mark = (diff > max(14, float(np.percentile(diff, 50)) * 3)).astype(np.uint8)
    if mark.sum() < 6:
        return None
    m = cv2.morphologyEx(mark, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(m, cnts, -1, 1, -1)
    m = cv2.dilate(m, np.ones((7, 7), np.uint8))
    return m if m.mean() < 0.7 else None


def clean_image(src, dst, boxes, auto=True, log=lambda _m: None):
    """Write `src` without its watermark to `dst`."""
    import cv2
    import numpy as np
    shutil.copyfile(src, dst)
    if auto:
        import affiliate
        if affiliate.remove_sparkle(dst):
            log("Removed the Gemini sparkle")
    if boxes:
        img = read_image(dst)
        h, w = img.shape[:2]
        rects = boxes_px(w, h, boxes)
        if rects:
            m = np.zeros((h, w), np.uint8)
            for r in rects:
                x0, y0, x1, y1 = r
                shape = image_shape(img, r)
                m[y0:y1, x0:x1] = 255 if shape is None else np.maximum(m[y0:y1, x0:x1], shape * 255)
                if shape is not None:
                    log(f"Found the watermark's outline in a box ({shape.mean():.0%} of it)")
            img = cv2.inpaint(img, m, 7, cv2.INPAINT_TELEA)
            write_image(img, dst)
            log(f"Painted over {len(rects)} box(es)")
    return dst


class _BoxFill:
    """Fills one box of every frame with pixels warped from nearby frames (DIS optical flow over a region around it)."""

    def __init__(self, w, h, rect, shape=None):
        import cv2
        import numpy as np
        x0, y0, x1, y1 = rect
        margin = int(max(96, 0.8 * max(x1 - x0, y1 - y0)))
        self.R = (max(0, x0 - margin), max(0, y0 - margin), min(w, x1 + margin), min(h, y1 + margin))
        rx0, ry0, rx1, ry1 = self.R
        H, W = ry1 - ry0, rx1 - rx0
        self.M = np.zeros((H, W), np.uint8)
        self.M[y0 - ry0:y1 - ry0, x0 - rx0:x1 - rx0] = 1
        if shape is not None:  # the watermark's own outline inside the box (see watermark_shape)
            self.M = shape.astype(np.uint8)
        self.Mf = self.M.astype(np.float32)
        self.valid = (cv2.dilate(self.M, np.ones((15, 15), np.uint8)) == 0).astype(np.float32)
        self.band = (cv2.dilate(self.M, np.ones((25, 25), np.uint8)) - self.M) > 0
        # the ring the camera's motion is measured on (just outside the box, wide enough to be reliable)
        ring = int(max(24, 0.35 * max(x1 - x0, y1 - y0))) * 2 + 1
        self.ring = (cv2.dilate(self.M, np.ones((ring, ring), np.uint8)) - cv2.dilate(self.M, np.ones((9, 9), np.uint8))) > 0
        self.feather = cv2.GaussianBlur(self.Mf, (11, 11), 3)[..., None]
        self.yy, self.xx = np.mgrid[0:H, 0:W].astype(np.float32)
        k = int(min(61, max(21, (min(H, W) // 4) * 2 + 1)))
        self.k = (k, k)
        self.den = cv2.GaussianBlur(self.valid, self.k, k / 3.4) + 1e-6
        self.dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
        self.real = []  # per frame: the share of the box filled with real pixels

    def crop(self, frame):
        rx0, ry0, rx1, ry1 = self.R
        return frame[ry0:ry1, rx0:rx1]

    def gray(self, frame):
        import cv2
        c = self.crop(frame)
        return cv2.cvtColor(cv2.inpaint(c, self.M * 255, 5, cv2.INPAINT_TELEA), cv2.COLOR_BGR2GRAY)

    def _flow_fill(self, fl):
        """The flow over the box replaced by the camera's motion: an affine motion fitted (robustly) to the flow of
        the ring around it. A smooth average of the flow around was thrown off by a person moving past the box."""
        import cv2
        import numpy as np
        ys, xs = np.nonzero(self.ring)
        if len(xs) > 2000:
            pick = np.linspace(0, len(xs) - 1, 2000).astype(int)
            ys, xs = ys[pick], xs[pick]
        src = np.stack([xs, ys], 1).astype(np.float32)
        dst = src + fl[ys, xs]
        A, _inl = cv2.estimateAffine2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=1.5, maxIters=500)
        out = fl.copy()
        inside = self.valid == 0
        if A is None:
            for i in (0, 1):
                out[..., i][inside] = float(np.median(fl[..., i][self.ring]))
            return out
        px, py = self.xx[inside], self.yy[inside]
        out[..., 0][inside] = A[0, 0] * px + A[0, 1] * py + A[0, 2] - px
        out[..., 1][inside] = A[1, 0] * px + A[1, 1] * py + A[1, 2] - py
        return out

    def fill(self, crops, grays, t):
        """The filled region for frame t; `crops`/`grays` map frame index -> region (only nearby frames are there)."""
        import cv2
        import numpy as np
        cur = crops[t]
        H, W = self.M.shape
        acc = np.zeros((H, W, 3), np.float32)
        wsum = np.zeros((H, W), np.float32)
        for d in STEPS:
            s = t + d
            if s not in crops:
                continue
            fl = self._flow_fill(self.dis.calc(grays[t], grays[s], None))
            mx, my = self.xx + fl[..., 0], self.yy + fl[..., 1]
            src = cv2.remap(crops[s], mx, my, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
            bad = cv2.remap(self.Mf, mx, my, cv2.INTER_LINEAR, borderValue=1) > 0.01
            okp = (self.M > 0) & ~bad
            if not okp.any():
                continue
            # a neighbour that does not line up around the box (the motion guess was wrong) is not used
            if np.abs(src[self.band].astype(np.float32) - cur[self.band].astype(np.float32)).mean() > 14:
                continue
            gain = (cur[self.band].astype(np.float32).mean(0) + 1) / (src[self.band].astype(np.float32).mean(0) + 1)
            wgt = okp.astype(np.float32) / (1 + abs(d) / 6)
            acc += np.clip(src.astype(np.float32) * gain, 0, 255) * wgt[..., None]
            wsum += wgt
        res = cur.astype(np.float32)
        have = wsum > 0
        res[have] = acc[have] / wsum[have][:, None]
        self.real.append(float(have[self.M > 0].mean()))
        hole = ((self.M > 0) & ~have).astype(np.uint8) * 255
        if hole.any():
            res = cv2.inpaint(res.astype(np.uint8), hole, 5, cv2.INPAINT_TELEA).astype(np.float32)
        return (res * self.feather + cur * (1 - self.feather)).astype(np.uint8)


def watermark_shape(ffmpeg, path, R, rect, duration, samples=40):
    """The watermark's own outline inside a box, in the coordinates of region R: a watermark stays put while the
    scene moves with the camera, so its edges are there in nearly every frame. None when the scene does not move
    enough to tell (then the whole box is filled); all zeros when the scene moves and nothing in the box stays put
    (no watermark left there, e.g. the sparkle was already removed)."""
    import cv2
    import numpy as np
    rx0, ry0, rx1, ry1 = R
    W, H = rx1 - rx0, ry1 - ry0
    fps = max(0.2, samples / max(1.0, duration))
    raw = subprocess.run([ffmpeg, "-v", "error", "-i", path, "-vf", f"fps={fps:.4f},crop={W}:{H}:{rx0}:{ry0}",
                          "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True, creationflags=NO_WINDOW).stdout
    n = len(raw) // (W * H)
    if n < 8:
        return None
    frames = np.frombuffer(raw[:n * W * H], np.uint8).reshape(n, H, W)
    freq = np.mean([cv2.Canny(cv2.GaussianBlur(f, (3, 3), 0), 30, 90) > 0 for f in frames], 0)
    box = np.zeros((H, W), np.uint8)
    x0, y0, x1, y1 = rect
    box[y0 - ry0:y1 - ry0, x0 - rx0:x1 - rx0] = 1
    ring = (cv2.dilate(box, np.ones((41, 41), np.uint8)) > 0) & (box == 0)
    if ((freq > 0.55) & ring).sum() > 0.04 * ring.sum():
        return None  # the scene around barely moves: its edges stay put too, and can't be told from the watermark
    wm = ((freq > 0.55) & (box > 0)).astype(np.uint8)
    if wm.sum() < 8:
        return np.zeros((H, W), np.uint8)
    m = cv2.morphologyEx(cv2.dilate(wm, np.ones((5, 5), np.uint8)), cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8))
    cnts, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    cv2.drawContours(m, cnts, -1, 1, -1)  # the flat inside of letters and logos has no edges: fill it
    m = cv2.dilate(m, np.ones((7, 7), np.uint8)) & box
    return m if m.sum() < 0.85 * box.sum() else None


def clean_video(ffmpeg, ffprobe, src, dst, boxes, auto=True, log=lambda _m: None, progress=lambda _f: None,
                should_cancel=lambda: False):
    """Write `src` without its watermark to `dst` (same size and frame rate, the sound kept)."""
    import editor
    import numpy as np
    folder = os.path.dirname(os.path.abspath(dst))
    tmp = os.path.join(folder, f".wm-{os.getpid()}-{os.path.basename(dst)}")
    shutil.copyfile(src, tmp)
    try:
        if auto:
            import affiliate
            if affiliate.strip_watermark(ffmpeg, ffprobe, tmp, log):
                log("Removed the Gemini sparkle (Flow / Veo)")
        info = probe(ffprobe, tmp)
        w, h, fps = info["width"], info["height"], info["fps"]
        rects = boxes_px(w, h, boxes)
        if not rects:
            os.replace(tmp, dst)
            progress(1.0)
            return dst
        total = max(1, int(round(info["duration"] * fps)))
        fills = []
        for n, r in enumerate(rects, 1):
            bf = _BoxFill(w, h, r)
            shape = watermark_shape(ffmpeg, tmp, bf.R, r, info["duration"])
            if shape is not None and not shape.any():
                log(f"Box {n}: nothing stays put in it (no watermark there), left as it is")
                continue
            if shape is not None:
                log(f"Found the watermark's outline in the box ({shape.sum() / max(1, (r[2] - r[0]) * (r[3] - r[1])):.0%} of it)")
                bf = _BoxFill(w, h, r, shape)
            fills.append(bf)
        if not fills:
            os.replace(tmp, dst)
            progress(1.0)
            return dst
        reader = subprocess.Popen([ffmpeg, "-v", "error", "-i", tmp, "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
                                  stdout=subprocess.PIPE, creationflags=NO_WINDOW)
        _label, enc, pix = editor._encoder_args(ffmpeg, w, h, fps)
        audio = ["-map", "1:a?", "-c:a", "aac", "-b:a", "192k"] if info["audio"] else []
        writer = subprocess.Popen([ffmpeg, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{w}x{h}",
                                   "-r", f"{fps:.6f}", "-i", "-", "-i", tmp, "-map", "0:v", *audio, *enc, "-pix_fmt", pix,
                                   "-movflags", "+faststart", "-shortest", dst],
                                  stdin=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=NO_WINDOW)
        size = w * h * 3
        frames, crops, grays = {}, [dict() for _ in fills], [dict() for _ in fills]
        order = collections.deque()
        nxt, done, eof = 0, 0, False

        def emit(t):
            f = frames[t].copy()
            for i, bf in enumerate(fills):
                rx0, ry0, rx1, ry1 = bf.R
                f[ry0:ry1, rx0:rx1] = bf.fill(crops[i], grays[i], t)
            writer.stdin.write(f.tobytes())

        try:
            while True:
                if should_cancel():
                    raise Cancelled()
                if not eof:
                    buf = reader.stdout.read(size)
                    if len(buf) < size:
                        eof = True
                    else:
                        f = np.frombuffer(buf, np.uint8).reshape(h, w, 3)
                        frames[nxt] = f
                        for i, bf in enumerate(fills):
                            crops[i][nxt] = bf.crop(f).copy()
                            grays[i][nxt] = bf.gray(f)
                        order.append(nxt)
                        nxt += 1
                # frame `done` can be made once the frames REACH after it are read (or the video has ended)
                if done < nxt and (eof or nxt - done > REACH):
                    emit(done)
                    done += 1
                    while order and order[0] < done - REACH:  # no longer needed by any frame still to make
                        old = order.popleft()
                        frames.pop(old, None)
                        for i in range(len(fills)):
                            crops[i].pop(old, None)
                            grays[i].pop(old, None)
                    if done % 10 == 0:
                        progress(min(0.99, done / total))
                elif eof and done >= nxt:
                    break
        finally:
            try:
                writer.stdin.close()
            except OSError:
                pass
            err = writer.stderr.read().decode("utf-8", "replace")
            writer.wait()
            reader.kill()
            reader.wait()
        if writer.returncode:
            raise RuntimeError(f"Writing the video failed: {err.strip()[-300:]}")
        share = [sum(bf.real) / max(1, len(bf.real)) for bf in fills]
        log("Filled with real pixels from nearby frames: " + ", ".join(f"{s:.0%}" for s in share)
            + " of the box (the rest painted over)")
        progress(1.0)
        return dst
    except BaseException:
        if os.path.isfile(dst) and os.path.isfile(tmp):
            try:
                os.remove(dst)
            except OSError:
                pass
        raise
    finally:
        if os.path.isfile(tmp):
            try:
                os.remove(tmp)
            except OSError:
                pass
