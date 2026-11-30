"""Shared helpers for the style measurements: reading every frame of a reference video, and small statistics."""
import cv2
import numpy as np


def frames(path, size=None):
    """Every frame of the video (no skipping: a blink lasts 2-3 frames), as (index, seconds, BGR image), resized
    to `size` (w, h) when given."""
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    i = 0
    try:
        while True:
            ok, img = cap.read()
            if not ok:
                break
            if size:
                img = cv2.resize(img, size, interpolation=cv2.INTER_AREA)
            yield i, i / fps, img
            i += 1
    finally:
        cap.release()


def fps_of(path):
    cap = cv2.VideoCapture(path)
    try:
        return cap.get(cv2.CAP_PROP_FPS) or 30.0
    finally:
        cap.release()


def stats(values):
    """{n, median, p10, p90, mean} of a list of numbers (None for an empty list)."""
    v = np.asarray([x for x in values if x is not None and np.isfinite(x)], float)
    if not len(v):
        return None
    return {"n": int(len(v)), "median": float(np.median(v)), "p10": float(np.percentile(v, 10)),
            "p90": float(np.percentile(v, 90)), "mean": float(v.mean())}


def resample(curve, bins=20):
    """A curve of any length stretched to `bins` points (for averaging shots of different lengths)."""
    c = np.asarray(curve, float)
    if len(c) < 2:
        return None
    return np.interp(np.linspace(0, len(c) - 1, bins), np.arange(len(c)), c).tolist()
