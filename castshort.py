"""The Cast tab's Short: a "then & now" reveal, 9:16, about 40 s.

A short spoken hook (2-3 s) while the thumbnail pans past (captions word by word), then every actor in turn: the
picture of the film with their age and the film's year, a sliced wipe, and today's picture with their age now and
this year (or RIP and the year they died). Built from the project's then & now ending, so it needs the plan's thenNow pieces."""
import os
import time

import cast
import editor

W, H, FPS = 1080, 1920, 30
PIC_H = 1500            # the picture fills the top; its last rows fade into the black under the labels
FADE_FROM = 1020
AGE_Y, YEAR_Y = 1235, 1390
HOOK_TOP_Y = 360         # the hook's words over a thumbnail, clear of its title
THEN_S, NOW_S, WIPE_S = 2.0, 2.1, 0.35
FACE_W = 0.30          # a face at least this share of the frame's width
DEFAULT_HOOK = "This is the {film} cast, {years} years later!"


class ShortError(Exception):
    pass


def hook_text(pkg):
    """The spoken opening: the package's `short.hook`, else a standard one."""
    short = pkg.get("short")
    hook = (short.get("hook") or "").strip() if isinstance(short, dict) else ""
    return hook or DEFAULT_HOOK.format(film=pkg["film"], years=time.localtime().tm_year - int(pkg["year"]))


def lineup(pkg, plan):
    """[(cast entry, then picture, now picture)] in the Short's order: the package's `short.cast` names, else the
    cast list with its first (the star) saved for last. An actor with no then & now piece is left out."""
    pairs = {}
    for p in plan:
        if p.get("kind") == "thenNow" and p.get("who") and p.get("then") and p.get("now") \
                and os.path.isfile(p["then"]) and os.path.isfile(p["now"]):
            pairs.setdefault(p["who"], (p["then"], p["now"]))
    by_name = {c["name"].lower(): c for c in pkg["cast"]}
    short = pkg.get("short")
    names = short.get("cast") if isinstance(short, dict) else None
    if names:
        order = [by_name[n.lower()] for n in names if n.lower() in by_name]
    else:
        order = list(pkg["cast"][1:]) + list(pkg["cast"][:1])
    out = [(c,) + pairs[c.get("id") or c["name"]] for c in order if (c.get("id") or c["name"]) in pairs]
    if not out:
        raise ShortError("No then & now pictures in the plan yet: the Short shows each actor's then & now ending.")
    return out


def labels(c, year):
    """((then age, then year), (now age, now label)) for one actor; an age is "" when the package has no `born`."""
    born, now = c.get("born"), time.localtime().tm_year
    then_age = str(int(year) - born) if born and year else ""
    if c.get("died"):
        return (then_age, str(year)), (str(c["died"] - born) if born else "", f"RIP {c['died']}")
    return (then_age, str(year)), (str(now - born) if born else "", str(now))


def _face(img, yunet):
    """The biggest face's centre (x, y) and width, as shares of the picture; Nones when there is no face."""
    import cv2
    h, w = img.shape[:2]
    k = min(1.0, 640 / max(h, w))
    small = cv2.resize(img, (int(w * k), int(h * k)))
    det = cv2.FaceDetectorYN.create(yunet, "", (small.shape[1], small.shape[0]), 0.6)
    _, found = det.detect(small)
    if found is None or not len(found):
        return None, None, None
    f = max(found, key=lambda f: f[2] * f[3])
    return (f[0] + f[2] / 2) / small.shape[1], (f[1] + f[3] / 2) / small.shape[0], f[2] / small.shape[1]


def frame_picture(src, dst, yunet):
    """The picture cover-cropped into the top of a 1080x1920 frame around the face, fading into black below."""
    import cv2
    import numpy as np
    img = cast.imread(src)
    if img is None:
        raise ShortError(f"Can't open {src}")
    img = cast._trim_black(img)
    h, w = img.shape[:2]
    fw = _face(img, yunet)[2]
    s = max(W / w, PIC_H / h)
    if fw:  # a face far away (a red-carpet photo): come closer, so it reads like a portrait
        s *= min(max(1.0, FACE_W / (fw * w * s / W)), 2.2)
    img = cv2.resize(img, (max(W, round(w * s)), max(PIC_H, round(h * s))), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    h, w = img.shape[:2]
    fx, fy, _ = _face(img, yunet)
    x = int(min(max((fx if fx is not None else 0.5) * w - W / 2, 0), w - W))
    y = int(min(max((fy if fy is not None else 0.35) * h - PIC_H * 0.36, 0), h - PIC_H))  # face in the upper third
    pic = img[y:y + PIC_H, x:x + W].astype(np.float32)
    ramp = np.clip((np.arange(PIC_H) - FADE_FROM) / (PIC_H - FADE_FROM), 0, 1) ** 1.3
    pic *= (1 - ramp)[:, None, None]
    out = np.zeros((H, W, 3), np.uint8)
    out[:PIC_H] = pic.clip(0, 255).astype(np.uint8)
    cv2.imencode(".png", out)[1].tofile(dst)


def _text(age, year):
    font = cast.BLACK
    esc = lambda s: s.replace(":", "\\:").replace("'", "")  # noqa: E731
    parts = []
    if age:
        parts.append(f"drawtext=fontfile='{font}':text='{esc(age)}':fontsize=170:fontcolor=0xFFE600:borderw=7:"
                     f"bordercolor=black:x=(w-tw)/2:y={AGE_Y}-th/2")
    parts.append(f"drawtext=fontfile='{font}':text='{esc(year)}':fontsize=76:fontcolor=white:borderw=4:"
                 f"bordercolor=black:x=(w-tw)/2:y={YEAR_Y}-th/2")
    return ",".join(parts)


def _enc(ff):
    """The encoder the app found on this machine (the bundled ffmpeg has no libx264), and its pixel format."""
    _, enc, pix = editor._encoder_args(ff, W, H, FPS)
    return enc, pix


def actor_clip(ff, then_png, now_png, lab, dst, work):
    (ta, ty), (na, ny) = lab
    a = THEN_S + WIPE_S
    enc, pix = _enc(ff)
    fc = (f"[0:v]{_text(ta, ty)},format=yuv420p,setsar=1[a];[1:v]{_text(na, ny)},format=yuv420p,setsar=1[b];"
          f"[a][b]xfade=transition=hrslice:duration={WIPE_S}:offset={THEN_S},format={pix}[v]")
    cast._run([ff, "-v", "error", "-y", "-loop", "1", "-framerate", str(FPS), "-t", f"{a:.2f}", "-i", then_png,
               "-loop", "1", "-framerate", str(FPS), "-t", f"{NOW_S:.2f}", "-i", now_png, "-filter_complex", fc,
               "-map", "[v]", "-r", str(FPS)] + enc + [dst], cwd=work)
    return THEN_S + NOW_S


def _ts(t):
    return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"


def captions_ass(words, path, length, y=AGE_Y):
    """One word at a time in the middle of the frame, yellow, popping in."""
    family, bold = cast.CAPTION_FONT
    lines = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "",
             "[V4+ Styles]",
             "Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, Outline, Shadow, "
             "Alignment, MarginL, MarginR, MarginV",
             f"Style: C,{family},132,&H0000E6FF,&H00000000,&H80000000,{-1 if bold else 0},7,3,5,40,40,0", "",
             "[Events]", "Format: Layer, Start, End, Style, Text"]
    for k, (a, b, w) in enumerate(words):
        end = words[k + 1][0] if k + 1 < len(words) else min(length, b + 0.6)
        text = w.strip().replace("{", "").replace("}", "")
        lines.append(f"Dialogue: 0,{_ts(a)},{_ts(max(end, a + 0.08))},C,"
                     f"{{\\pos({W // 2},{y})\\fscx135\\fscy135\\t(0,90,\\fscx100\\fscy100)}}{text}")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


def hook_clip(ff, picture, words, length, dst, work, caption_y=AGE_Y):
    """The thumbnail panning across the frame in the hook's 2-3 s, its words on top. No flash: frame one is the cast."""
    import cv2
    img = cast.imread(picture)
    if img is None:
        raise ShortError(f"Can't open {picture}")
    bg = os.path.join(work, "hook_bg.png")
    cv2.imencode(".png", cast._trim_black(img))[1].tofile(bg)
    captions_ass(words, os.path.join(work, "hook.ass"), length, caption_y)
    fonts = f":fontsdir='{cast._ff_path(os.path.dirname(cast._CHANNEL))}'" if cast._CHANNEL else ""
    vf = f"scale=-2:{H},crop={W}:{H}:x='(iw-{W})*t/{length:.2f}':y=0,setsar=1,subtitles=hook.ass{fonts}"
    enc, pix = _enc(ff)
    cast._run([ff, "-v", "error", "-y", "-loop", "1", "-framerate", str(FPS), "-t", f"{length:.2f}", "-i", bg,
               "-vf", f"{vf},format={pix}", "-r", str(FPS)] + enc + [dst], cwd=work)


def music(work, length):
    """A light, steady bed under the whole Short (made here, so it has no rights holder): four chords with a plucked
    pattern on top at 112 bpm, faded in and out."""
    import wave
    import numpy as np
    sr = 48000
    n = int(length * sr)
    t = np.arange(n) / sr
    beat = 60 / 112
    chords = [(220.00, 261.63, 329.63), (174.61, 220.00, 261.63), (261.63, 329.63, 392.00), (196.00, 246.94, 293.66)]
    bar = beat * 4
    left, right = np.zeros(n), np.zeros(n)
    for k in range(int(length / bar) + 1):
        ch = chords[k % 4]
        a, b = int(k * bar * sr), min(n, int((k + 1) * bar * sr) + sr // 4)
        if a >= n:
            break
        tt = t[a:b] - t[a]
        env = np.minimum(1, tt / 0.25) * np.exp(-tt * 0.4)
        pad = sum(np.sin(2 * np.pi * f * tt) + 0.3 * np.sin(4 * np.pi * f * tt) for f in ch) * env * 0.05
        left[a:b] += pad
        right[a:b] += pad
        for s in range(8):  # the pluck: up and down the chord in eighths
            f = ch[[0, 1, 2, 1, 0, 2, 1, 2][s]] * 2
            pa = a + int(s * beat / 2 * sr)
            pb = min(n, pa + int(0.5 * sr))
            if pa >= n:
                break
            pt = t[pa:pb] - t[pa]
            note = np.sin(2 * np.pi * f * pt) * np.exp(-pt * 7) * 0.09
            (left if s % 2 else right)[pa:pb] += note
            (right if s % 2 else left)[pa:pb] += note * 0.6
        for s in range(4):  # a soft pulse on every beat
            pa = a + int(s * beat * sr)
            pb = min(n, pa + int(0.18 * sr))
            if pa >= n:
                break
            pt = t[pa:pb] - t[pa]
            kick = np.sin(2 * np.pi * (55 + 60 * np.exp(-pt * 30)) * pt) * np.exp(-pt * 18) * 0.25
            left[pa:pb] += kick
            right[pa:pb] += kick
    fade = np.minimum(1, np.minimum(t / 0.8, (length - t) / 1.5)).clip(0, 1)
    mix = np.stack([left, right], 1) * fade[:, None]
    mix = (mix / max(1e-6, np.abs(mix).max()) * 0.6 * 32767).astype(np.int16)
    out = os.path.join(work, "music.wav")
    with wave.open(out, "wb") as f:
        f.setnchannels(2)
        f.setsampwidth(2)
        f.setframerate(sr)
        f.writeframes(mix.tobytes())
    return out


def make(ff, pkg, plan, hook_voice, hook_words, hook_picture, dst, work, yunet, progress=lambda _v: None,
         cancel=lambda: False, log=lambda _m: None, titled=False, thens=None):
    """The Short, saved as `dst`. Returns its length in seconds. `titled`: the hook's picture is the thumbnail, its
    title in the lower part, so the hook's words go near the top. `thens`: {actor id: picture} to show instead of the
    ending's THEN (a clear close-up of them in the film)."""
    import wave
    os.makedirs(work, exist_ok=True)
    for f in os.listdir(work):
        if f.endswith((".png", ".mp4", ".ass", ".txt", ".wav")) and not f.startswith("hook_voice"):
            os.remove(os.path.join(work, f))
    with wave.open(hook_voice) as w:
        hook_len = w.getnframes() / w.getframerate() + 0.2
    if hook_len > 4:
        log(f"Short: the hook is {hook_len:.1f} s; keep it to 2-3 s so the first actor comes quickly")
    people = lineup(pkg, plan)
    parts = [os.path.join(work, "part00.mp4")]
    progress(0.05)
    hook_clip(ff, hook_picture, hook_words, hook_len, parts[0], work, HOOK_TOP_Y if titled else AGE_Y)
    length = hook_len
    for k, (c, then, now) in enumerate(people):
        if cancel():
            raise ShortError("Cancelled")
        progress(0.1 + 0.75 * k / len(people))
        a, b = os.path.join(work, f"then{k}.png"), os.path.join(work, f"now{k}.png")
        frame_picture((thens or {}).get(c["id"]) or then, a, yunet)
        frame_picture(now, b, yunet)
        lab = labels(c, pkg.get("year"))
        exact = (pkg["short"].get("ages") or {}).get(c["name"]) if isinstance(pkg.get("short"), dict) else None
        if exact:  # [age in the film, age now / at death] from the birthdays, when the years alone are a year off
            lab = ((str(exact[0]), lab[0][1]), (str(exact[1]), lab[1][1]))
        log(f"Short: {c['name']} {lab[0][0]} ({lab[0][1]}) -> {lab[1][0]} ({lab[1][1]})")
        parts.append(os.path.join(work, f"part{k + 1:02d}.mp4"))
        length += actor_clip(ff, a, b, lab, parts[-1], work)
    with open(os.path.join(work, "parts.txt"), "w", encoding="utf-8") as f:
        f.writelines(f"file '{os.path.basename(p)}'\n" for p in parts)
    progress(0.9)
    cast._run([ff, "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "parts.txt", "-c", "copy", "silent.mp4"],
              cwd=work)
    bed = music(work, length)
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    fc = ("[1:a]aresample=48000,aformat=channel_layouts=stereo,loudnorm=I=-14:TP=-1.5,aresample=48000,apad[v];"
          "[2:a]volume=0.32[m];[v][m]amix=inputs=2:duration=longest:normalize=0[a]")
    cast._run([ff, "-v", "error", "-y", "-i", "silent.mp4", "-i", hook_voice, "-i", bed, "-filter_complex", fc,
               "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-t", f"{length:.2f}",
               "-movflags", "+faststart", dst], cwd=work)
    progress(1)
    return length
