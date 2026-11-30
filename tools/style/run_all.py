"""Measure every reference video (camera, characters, look) and write the style bible.

    python tools/style/run_all.py "<folder of reference .mp4>" [--workers 6]

Each video's numbers are cached in <folder>/_measure/<video>.json (delete one to measure it again). The bible is
assets/s3d/style.json (read by the engine) and assets/s3d/STYLE_BIBLE.md (to read): the middle value of the
videos' own middle values, with the range the middle 80% of the videos fall in."""
import datetime
import glob
import json
import os
import sys
from multiprocessing import Pool

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT_JSON = os.path.join(ROOT, "assets", "s3d", "style.json")
OUT_MD = os.path.join(ROOT, "assets", "s3d", "STYLE_BIBLE.md")


def _one(path):
    import measure_camera
    import measure_characters
    import measure_look
    cache = os.path.join(os.path.dirname(path), "_measure", os.path.splitext(os.path.basename(path))[0] + ".json")
    if os.path.isfile(cache):
        return cache
    res = {"video": os.path.basename(path), "camera": measure_camera.measure(path),
           "characters": measure_characters.measure(path), "look": measure_look.measure(path)}
    os.makedirs(os.path.dirname(cache), exist_ok=True)
    with open(cache, "w", encoding="utf-8") as f:
        json.dump(res, f)
    print("measured", os.path.basename(path), flush=True)
    return cache


def _across(vals):
    """Middle value and the 10-90% range of per-video numbers."""
    v = np.asarray([x for x in vals if x is not None], float)
    if not len(v):
        return None
    return {"value": round(float(np.median(v)), 4), "low": round(float(np.percentile(v, 10)), 4),
            "high": round(float(np.percentile(v, 90)), 4), "videos": int(len(v))}


def _med(runs, part, key):
    return _across([(r[part].get(key) or {}).get("median") if isinstance(r[part].get(key), dict) else r[part].get(key)
                    for r in runs])


def _palette(runs, top=10):
    merged = []                                       # colours closer than 30 (BGR distance) are one colour
    for r in runs:
        for p in r["look"]["palette"]:
            c = np.array(p["bgr"], float)
            hit = next((m for m in merged if np.linalg.norm(m["c"] - c) < 30), None)
            if hit:
                hit["c"] = (hit["c"] * hit["w"] + c * p["share"]) / (hit["w"] + p["share"])
                hit["w"] += p["share"]
            else:
                merged.append({"c": c, "w": p["share"]})
    total = sum(m["w"] for m in merged) or 1
    merged.sort(key=lambda m: -m["w"])
    return [{"hex": "#%02x%02x%02x" % (int(m["c"][2]), int(m["c"][1]), int(m["c"][0])), "share": round(m["w"] / total, 3)}
            for m in merged[:top]]


def bible(runs):
    curves = [r["camera"]["move_curve"] for r in runs if r["camera"].get("move_curve")]
    bgr = lambda key: [r["characters"][key] for r in runs if r["characters"].get(key)]  # noqa: E731
    hexc = lambda v: "#%02x%02x%02x" % (int(v[2]), int(v[1]), int(v[0])) if v is not None else None  # noqa: E731
    return {
        "source": f"{len(runs)} reference shorts",
        "measured": datetime.date.today().isoformat(),
        "camera": {
            "shot_seconds": _med(runs, "camera", "shot_seconds"),
            "cuts_per_minute": _med(runs, "camera", "cuts_per_minute"),
            "whips_per_minute": _med(runs, "camera", "whips_per_minute"),
            "whip_frames": _med(runs, "camera", "whip_frames"),
            "moving_share": _med(runs, "camera", "moving_share"),
            "speed_frame_widths_per_frame": _med(runs, "camera", "speed"),
            "zoom_per_second": _med(runs, "camera", "zoom_per_second"),
            "push_in_share": _med(runs, "camera", "push_in_share"),
            "pull_out_share": _med(runs, "camera", "pull_out_share"),
            "move_curve": [round(float(x), 3) for x in np.mean(curves, axis=0)] if curves else None,
            "move_peak_at": _med(runs, "camera", "move_peak_at"),
            "parallax_far_vs_near": _med(runs, "camera", "parallax_far_vs_near"),
        },
        "characters": {
            "figure_height_heads": _med(runs, "characters", "figure_height_heads"),
            "head_height_share": _med(runs, "characters", "head_height_share"),
            "heads_per_frame": _med(runs, "characters", "heads_per_frame"),
            "outline_top": _med(runs, "characters", "outline_top"),
            "outline_side": _med(runs, "characters", "outline_side"),
            "outline_chin": _med(runs, "characters", "outline_chin"),
            "skin": hexc(np.median(bgr("skin_bgr"), axis=0)) if bgr("skin_bgr") else None,
            "ink": hexc(np.median(bgr("ink_bgr"), axis=0)) if bgr("ink_bgr") else None,
            "blink_frames": _med(runs, "characters", "blink_frames"),
            "blink_gap_seconds": _med(runs, "characters", "blink_gap_seconds"),
        },
        "look": {
            "brightness": _med(runs, "look", "brightness"),
            "contrast": _med(runs, "look", "contrast"),
            "saturation": _med(runs, "look", "saturation"),
            "warmth": _med(runs, "look", "warmth"),
            "vignette": _med(runs, "look", "vignette"),
            "palette": _palette(runs),
        },
    }


ROWS = [
    ("Camera", [
        ("camera.shot_seconds", "Độ dài một shot (giây)"),
        ("camera.cuts_per_minute", "Số lần cắt cứng mỗi phút"),
        ("camera.whips_per_minute", "Số cú lia nhanh mỗi phút"),
        ("camera.whip_frames", "Một cú lia nhanh kéo dài (frame)"),
        ("camera.moving_share", "Tỷ lệ thời gian camera chuyển động trong shot"),
        ("camera.speed_frame_widths_per_frame", "Tốc độ camera (bề ngang khung hình mỗi frame)"),
        ("camera.zoom_per_second", "Zoom mỗi giây (log tỷ lệ, + là đẩy vào)"),
        ("camera.push_in_share", "Tỷ lệ shot đẩy vào gần"),
        ("camera.pull_out_share", "Tỷ lệ shot lùi ra xa"),
        ("camera.move_peak_at", "Lúc camera nhanh nhất (0 = đầu cú máy, 1 = cuối)"),
        ("camera.parallax_far_vs_near", "Nền xa chuyển động so với cận cảnh (1 = như nhau)"),
    ]),
    ("Nhân vật", [
        ("characters.figure_height_heads", "Chiều cao người (số đầu)"),
        ("characters.head_height_share", "Đường kính đầu so với chiều cao khung hình"),
        ("characters.heads_per_frame", "Số nhân vật mỗi khung hình"),
        ("characters.outline_top", "Nét viền đầu ở đỉnh (so với đường kính đầu)"),
        ("characters.outline_side", "Nét viền đầu hai bên"),
        ("characters.outline_chin", "Nét viền đầu ở cằm"),
        ("characters.blink_frames", "Một lần chớp mắt (frame)"),
        ("characters.blink_gap_seconds", "Khoảng cách giữa hai lần chớp (giây)"),
    ]),
    ("Màu và ánh sáng", [
        ("look.brightness", "Độ sáng (0-100)"),
        ("look.contrast", "Độ tương phản"),
        ("look.saturation", "Độ bão hoà (0-100)"),
        ("look.warmth", "Độ ấm (+ vàng cam, - xanh)"),
        ("look.vignette", "Góc ảnh so với giữa ảnh (dưới 1 = góc tối hơn)"),
    ]),
]


def _get(d, dotted):
    for k in dotted.split("."):
        d = (d or {}).get(k)
    return d


def write_md(b):
    lines = ["# Style bible 2D-3D", "",
             f"Đo tự động từ {b['source']} ({b['measured']}) bằng `tools/style/run_all.py`, mỗi video quét đủ 30 frame/giây.",
             "Giá trị là trung vị của các video; khoảng là 80% video ở giữa. Engine đọc `style.json` bên cạnh.", ""]
    for title, rows in ROWS:
        lines += [f"## {title}", "", "| Chỉ số | Giá trị | Khoảng | Số video |", "|---|---|---|---|"]
        for key, label in rows:
            v = _get(b, key)
            lines.append(f"| {label} | {v['value']} | {v['low']} – {v['high']} | {v['videos']} |" if v else f"| {label} | chưa đo được | | |")
        lines.append("")
    c = b["characters"]
    lines += [f"Màu da: `{c['skin']}`, màu nét mực: `{c['ink']}`.", ""]
    if b["camera"]["move_curve"]:
        lines += ["## Đường tốc độ một cú máy", "",
                  "20 điểm từ lúc camera bắt đầu chạy tới lúc dừng (1 = nhanh nhất):", "",
                  "`" + " ".join(f"{x:.2f}" for x in b["camera"]["move_curve"]) + "`", ""]
    lines += ["## Bảng màu chính", "", "| Màu | Tỷ lệ |", "|---|---|"]
    lines += [f"| `{p['hex']}` | {p['share']:.1%} |" for p in b["look"]["palette"]]
    with open(OUT_MD, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def main():
    folder = sys.argv[1]
    workers = int(sys.argv[sys.argv.index("--workers") + 1]) if "--workers" in sys.argv else 6
    videos = sorted(glob.glob(os.path.join(folder, "*.mp4")))
    with Pool(workers) as pool:
        caches = pool.map(_one, videos)
    runs = [json.load(open(c, encoding="utf-8")) for c in caches]
    b = bible(runs)
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(b, f, indent=1, ensure_ascii=False)
    write_md(b)
    print("wrote", OUT_JSON, "and", OUT_MD)


if __name__ == "__main__":
    main()
