"""Camera of a reference video, frame by frame (30 fps): hard cuts, fast whip moves between places, how long a
shot lasts, how the camera pans and zooms inside a shot (and how it speeds up and settles), and how much the far
background moves compared with the foreground (parallax: a flat backdrop moves like the scene, a deep one lags).

A cut is a one-frame spike of picture change; a whip is a run of several frames of big change (the camera rushing
somewhere else, motion-blurred), which tracking cannot follow."""
import cv2
import numpy as np

from common import frames, resample, stats

W, H = 216, 384          # small frames are enough for motion
MOVING = 0.0015          # camera speed (share of the frame width per frame) above which the camera "moves"
MAX_STEP_ZOOM = 0.08     # a bigger zoom between two frames is a tracking error, not a camera move


def _motion(prev, cur):
    """(dx, dy, scale, top_flow, bottom_flow) between two grey frames; None when too little can be tracked."""
    pts = cv2.goodFeaturesToTrack(prev, maxCorners=220, qualityLevel=0.01, minDistance=7)
    if pts is None or len(pts) < 12:
        return None
    nxt, st, _ = cv2.calcOpticalFlowPyrLK(prev, cur, pts, None, winSize=(21, 21), maxLevel=3)
    good = st.ravel() == 1
    if good.sum() < 12:
        return None
    a, b = pts[good].reshape(-1, 2), nxt[good].reshape(-1, 2)
    m, _ = cv2.estimateAffinePartial2D(a, b, method=cv2.RANSAC, ransacReprojThreshold=2.0)
    if m is None:
        return None
    flow = np.hypot(*(b - a).T)
    top, bot = flow[a[:, 1] < H / 3], flow[a[:, 1] > 2 * H / 3]
    return (float(m[0, 2]) / W, float(m[1, 2]) / W, float(np.hypot(m[0, 0], m[1, 0])),
            float(np.median(top)) if len(top) > 5 else None, float(np.median(bot)) if len(bot) > 5 else None)


def measure(path):
    rows, prev = [], None
    for i, t, img in frames(path, (W, H)):
        g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        if prev is None:
            rows.append({"t": t, "diff": 0.0, "mo": None})
        else:
            rows.append({"t": t, "diff": float(np.mean(cv2.absdiff(g, prev))), "mo": _motion(prev, g)})
        prev = g
    n = len(rows)
    d = np.array([r["diff"] for r in rows])
    local = np.array([np.median(np.r_[d[max(1, k - 6):k], d[k + 1:k + 7]]) if n > 2 else 0 for k in range(n)])
    cut = (d > 8) & (d > 3 * local)
    cut[0] = False
    base = float(np.median(d[1:])) if n > 1 else 0.0
    busy = (d > max(10.0, 4 * base)) & ~cut
    whips, k = [], 0
    while k < n:                      # runs of 3+ frames of big change = the camera rushing to another place
        if busy[k]:
            j = k
            while j + 1 < n and busy[j + 1]:
                j += 1
            if j - k + 1 >= 3:
                whips.append({"start": rows[k]["t"], "frames": j - k + 1})
            k = j + 1
        else:
            k += 1
    # shots between cuts; inside them the tracked camera motion
    shots, cur, parallax = [], [], []
    for k, r in enumerate(rows):
        if cut[k] and cur:
            shots.append(cur)
            cur = []
        mo = r["mo"]
        if mo and not busy[k] and abs(np.log(mo[2])) < MAX_STEP_ZOOM:
            dx, dy, s, top, bot = mo
            cur.append({"t": r["t"], "speed": float(np.hypot(dx, dy)), "dx": dx, "dy": dy, "zoom": float(np.log(s))})
            if top is not None and bot is not None and bot > 1.0:
                parallax.append(top / bot)
        else:
            cur.append({"t": r["t"], "speed": None, "dx": 0.0, "dy": 0.0, "zoom": 0.0})
    if cur:
        shots.append(cur)
    shots = [s for s in shots if len(s) >= 3]
    out_shots, curves, peaks = [], [], []
    for s in shots:
        sp = [f["speed"] or 0.0 for f in s]
        moving = [x > MOVING for x in sp]
        out_shots.append({"start": s[0]["t"], "dur": s[-1]["t"] - s[0]["t"] + 1 / 30, "moving": float(np.mean(moving)),
                          "speed": float(np.mean(sp)), "zoom_total": float(sum(f["zoom"] for f in s)),
                          "pan_total": [float(sum(f["dx"] for f in s)), float(sum(f["dy"] for f in s))],
                          "whips": sum(1 for w in whips if s[0]["t"] <= w["start"] <= s[-1]["t"])})
    # how a camera move speeds up and settles: every stretch of motion inside a shot, from start to stop
    for s in shots:
        sp = np.array([f["speed"] or 0.0 for f in s])
        mv = np.convolve(sp > MOVING, np.ones(3), mode="same") > 0
        k = 0
        while k < len(sp):
            if mv[k]:
                j = k
                while j + 1 < len(sp) and mv[j + 1]:
                    j += 1
                seg = sp[k:j + 1]
                if len(seg) >= 12 and seg.max() > 2 * MOVING:
                    c = np.convolve(seg, np.ones(3) / 3, mode="same")
                    c = c / (c.max() or 1)
                    curves.append(resample(c))
                    peaks.append(int(np.argmax(c)) / max(len(c) - 1, 1))
                k = j + 1
            else:
                k += 1
    total = n / 30.0
    return {
        "frames": n, "seconds": total, "shots": out_shots, "whip_list": whips,
        "shot_seconds": stats([s["dur"] for s in out_shots]),
        "cuts_per_minute": (len(out_shots) - 1) / total * 60 if total else None,
        "whips_per_minute": len(whips) / total * 60 if total else None,
        "whip_frames": stats([w["frames"] for w in whips]),
        "moving_share": stats([s["moving"] for s in out_shots]),
        "speed": stats([s["speed"] for s in out_shots]),
        "zoom_per_second": stats([s["zoom_total"] / max(s["dur"], 0.1) for s in out_shots]),
        "push_in_share": float(np.mean([s["zoom_total"] > 0.03 for s in out_shots])) if out_shots else None,
        "pull_out_share": float(np.mean([s["zoom_total"] < -0.03 for s in out_shots])) if out_shots else None,
        "move_curve": np.mean(curves, axis=0).tolist() if curves else None,
        "move_peak_at": stats(peaks),
        "move_count": len(curves),
        "parallax_far_vs_near": stats(parallax),
    }


if __name__ == "__main__":
    import json
    import sys
    r = measure(sys.argv[1])
    print(json.dumps({k: v for k, v in r.items() if k not in ("shots", "whip_list")}, indent=1))
    print("cuts at", [round(s["start"], 2) for s in r["shots"]])
    print("whips at", [round(w["start"], 2) for w in r["whip_list"]])
