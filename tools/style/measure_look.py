"""Look of a reference video, frame by frame (30 fps): brightness, contrast, saturation, warmth, the darkened
corners (vignette) and the main colours."""
import cv2
import numpy as np

from common import frames, stats

W, H = 270, 480


def measure(path):
    L, contrast, sat, warm, vign, pixels = [], [], [], [], [], []
    for i, t, img in frames(path, (W, H)):
        lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32)
        hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
        l = lab[:, :, 0]
        L.append(float(l.mean()) / 2.55)
        contrast.append(float(l.std()) / 2.55)
        sat.append(float(hsv[:, :, 1].mean()) / 2.55)
        warm.append(float(lab[:, :, 2].mean() - 128))           # + yellow/orange, - blue
        cw, ch = W // 6, H // 8
        corners = np.concatenate([l[:ch, :cw].ravel(), l[:ch, -cw:].ravel(), l[-ch:, :cw].ravel(), l[-ch:, -cw:].ravel()])
        mid = l[H * 3 // 8:H * 5 // 8, W // 3:W * 2 // 3]
        vign.append(float(corners.mean() / max(mid.mean(), 1)))
        if i % 15 == 0:
            pixels.append(img.reshape(-1, 3)[np.random.default_rng(i).choice(W * H, 600, replace=False)])
    palette = []
    if pixels:
        px = np.concatenate(pixels).astype(np.float32)
        _, lab_, centres = cv2.kmeans(px, 8, None, (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_MAX_ITER, 30, 0.5), 3,
                                      cv2.KMEANS_PP_CENTERS)
        share = np.bincount(lab_.ravel(), minlength=8) / len(lab_)
        palette = sorted(({"bgr": [round(float(x)) for x in c], "share": float(s)} for c, s in zip(centres, share)),
                         key=lambda d: -d["share"])
    return {"brightness": stats(L), "contrast": stats(contrast), "saturation": stats(sat), "warmth": stats(warm),
            "vignette": stats(vign), "palette": palette}


if __name__ == "__main__":
    import json
    import sys
    print(json.dumps(measure(sys.argv[1]), indent=1))
