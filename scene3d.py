"""2D-3D video: 2D cartoon characters in simple 3D sets, the camera gliding from shot to shot (assets/s3d/renderer.js,
three.js). A headless Chrome (the Chrome Portable the app already uses) draws every frame; ffmpeg encodes them with
the narration, the music and the captions."""
import base64
import os
import subprocess
import sys
import tempfile

import editor

HERE = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
THREE_JS = os.path.join(HERE, "assets", "vendor", "three.min.js")
RENDERER_JS = os.path.join(HERE, "assets", "s3d", "renderer.js")
RIG_JS = os.path.join(HERE, "assets", "s3d", "rig.js")   # characters with joints, light, post, camera (loaded after)
FPS = 30


class Cancelled(Exception):
    pass


def chrome_exe(root):
    return os.path.join(root, "App", "Chrome-bin", "chrome.exe")


def render_frames(chrome, spec, on_frame, duration, should_cancel=lambda: False, on_progress=lambda _v: None):
    """Draw every frame of `spec` in a headless Chrome; `on_frame(jpeg_bytes)` gets each one."""
    from playwright.sync_api import sync_playwright
    W, H = int(spec.get("width") or 1080), int(spec.get("height") or 1920)
    frames = int(round(duration * FPS))
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=chrome, headless=True,
                                     args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])
        try:
            page = browser.new_page(viewport={"width": 360, "height": 640})
            page.set_content(f'<body style="margin:0;background:#000"><canvas id="c" width="{W}" height="{H}"></canvas></body>')
            page.add_script_tag(path=THREE_JS)
            page.add_script_tag(path=RENDERER_JS)
            page.add_script_tag(path=RIG_JS)
            page.evaluate("spec => s3dSetup(spec)", spec)
            grab = "t => { s3dFrame(t); return document.getElementById('c').toDataURL('image/jpeg', 0.93); }"
            for f in range(frames):
                if should_cancel():
                    raise Cancelled()
                url = page.evaluate(grab, f / FPS)
                on_frame(base64.b64decode(url.split(",", 1)[1]))
                if f % 15 == 0:
                    on_progress(f / frames)
        finally:
            browser.close()
    on_progress(1.0)


def render(chrome, ffmpeg, spec, dst, duration, voice=None, music=None, music_volume=0.18, ass=None,
           on_progress=lambda _v: None, should_cancel=lambda: False, log=lambda _m: None):
    """The video of `spec` (`duration` seconds) to `dst`, with the narration `voice`, the background `music` (looped,
    ducked under the voice) and the captions `ass` burned in."""
    W, H = int(spec.get("width") or 1080), int(spec.get("height") or 1920)
    label, enc_args, pix = editor._encoder_args(ffmpeg, W, H, FPS)
    workdir = tempfile.mkdtemp(prefix="grabber-s3d-")
    cmd = [ffmpeg, "-hide_banner", "-v", "error", "-y", "-f", "image2pipe", "-framerate", str(FPS), "-c:v", "mjpeg",
           "-i", "-"]
    graph, amix = [], []
    vf = "[0:v]"
    if ass:
        import shutil
        shutil.copyfile(ass, os.path.join(workdir, "text.ass"))
        graph.append(f"{vf}ass=text.ass,format={pix}[v]")
    else:
        graph.append(f"{vf}format={pix}[v]")
    n = 1
    if voice:
        cmd += ["-i", voice]
        graph.append(f"[{n}:a]aresample=48000,apad=whole_dur={duration:.3f},asplit=2[vo][key]")
        amix.append("[vo]")
        n += 1
    if music:
        cmd += ["-stream_loop", "-1", "-i", music]
        graph.append(f"[{n}:a]aresample=48000,atrim=duration={duration:.3f},volume={music_volume:.3f},"
                     f"afade=t=out:st={max(duration - 1.2, 0):.3f}:d=1.2[mus]")
        if voice:
            graph.append("[mus][key]sidechaincompress=threshold=0.02:ratio=6:attack=20:release=300[duck]")
            amix.append("[duck]")
        else:
            amix.append("[mus]")
        n += 1
    elif voice:
        graph.append("[key]anullsink")
    maps = ["-map", "[v]"]
    if amix:
        graph.append(f"{''.join(amix)}amix=inputs={len(amix)}:normalize=0,apad=whole_dur={duration:.3f},"
                     f"atrim=duration={duration:.3f},loudnorm=I=-14:TP=-1.5:LRA=9[a]")
        maps += ["-map", "[a]", "-c:a", "aac", "-b:a", "192k"]
    cmd += ["-filter_complex", ";".join(graph), *maps, *enc_args, "-r", str(FPS), "-t", f"{duration:.3f}",
            "-movflags", "+faststart", os.path.abspath(dst)]
    proc = subprocess.Popen(cmd, cwd=workdir, stdin=subprocess.PIPE, stderr=subprocess.PIPE,
                            creationflags=editor.CREATE_NO_WINDOW)
    try:
        render_frames(chrome, spec, proc.stdin.write, duration, should_cancel, on_progress)
        proc.stdin.close()
        err = proc.stderr.read().decode("utf-8", "replace")
        if proc.wait() != 0:
            raise RuntimeError("ffmpeg failed: " + err.strip()[-300:])
    except BaseException:
        proc.kill()
        proc.wait()
        if os.path.exists(dst):
            os.remove(dst)
        raise
    log(f"Rendered {duration:.1f} s with {label}")
    return dst


# ---------- planning: narration -> storyboard (Gemini), then the shots timed on the narration's words ----------
SETS = {"western": "a wild west main street (wooden shops, saloon, telegraph poles, desert mountains)",
        "saloon": "a wild west saloon inside (red wallpaper, card table, bar)",
        "office": "an old wooden office inside (green walls, round windows, a desk with a telegraph key)",
        "room": "a room inside a home or an office (wallpaper, a window to the city, a desk, a rug)",
        "street": "a modern town street (shops with signs, sidewalks, street lamps)",
        "shop": "a shop inside (a counter with a till, shelves of goods)",
        "hall": "a big hall: airport, station or school corridor (tiled floor, big windows, a baggage belt, seats)",
        "spaceship": "inside a spaceship (metal walls, round windows with the Earth, a checkered floor, a space toilet; "
                     "signs[0] is a red warning on the wall)",
        "control": "mission control on Earth (rows of desks with screens, a giant screen showing signs[0], e.g. NO GO)",
        "space": "out in space: the spaceship flying, the Earth, the stars (no people: use view empty)"}
POSES = ["stand", "aim", "draw", "point", "up", "beer", "phone", "shrug", "fall"]
FACES = ["bored", "smug", "shock", "scared", "dizzy", "tongue", "happy", "angry", "sad", "squint"]
VIEWS = ["wide", "medium", "close", "low", "ground", "hands", "zoom", "over", "empty"]
HATS = ["cowboy", "black", "visor"]

PLAN_PROMPT = """You storyboard a 1-minute animated short (9:16) in the style of "Ricks Clips": 2D cartoon people with big
round heads standing in 3D places, the camera moving all the time, a new shot every 1.5-3 seconds.
Answer with JSON only:
{{"cast": {{"id": {{"shirt": "#c9443a", "coat": null, "hat": "cowboy", "hatColor": "#eadcb0", "mustache": null,
   "toothpick": false, "body": "normal", "holster": false, "fringe": false, "scarf": null, "hair": "#6b4226",
   "badge": false, "headset": false}}}},
 "sets": [{{"id": "s1", "type": "street", "time": "day", "signs": ["CAFE", "BANK"]}}],
 "shots": [{{"from": "first words", "set": "s1", "view": "medium", "focus": null, "tr": "glide",
   "actors": [{{"who": "id", "x": 0, "z": 0, "pose": "stand", "face": "bored", "to": null, "fire": false}}],
   "talk": null, "speedlines": false, "flash": false, "sparkles": false}}]}}

Rules:
- "cast": every person who appears, with a short id. Each person looks different (shirt colours, hats, mustaches).
  hat: {hats} or null. hair: a hair colour for people without a hat. body: normal, fat or thin. holster: true only
  for gunfighters. badge: true for uniforms (astronauts, police, staff). headset: true for pilots, astronauts, radio.
- "sets": 1-5 places, each a type of: {sets}. time: day, sunset or night. signs: optional shop signs (short words,
  in the narration's language).
- "shots": cover the whole narration in order. "from" is the first 3-5 words of the narration where the shot
  starts, copied EXACTLY (the first shot starts with the first words). One shot per 1.5-3 seconds of speech.
- view: {views}. "zoom": the camera zooms from far onto one person (outdoor streets only, put them at z -12).
  "ground": for someone lying (pose fall). "hands": a close look at hands or a holster. "over": looking down the
  street past a person. "empty": the place without people - at most once in the video, never twice in a row.
- Every other shot has at least one person: an explanation ("think about the last time your phone...") is shown
  with a person living it (pose phone, beer, point, shrug...), never with an empty place.
- actors: x from -1.5 (left) to 1.5 (right), z from -3 (back) to 1 (front); two people talking stand 0.9 apart.
  "to": [x, z] where they walk to during the shot. pose: {poses}. face: {faces}.
  "fire": true for a burst of effort (with "speedlines": true).
- tr: "glide" (the camera moves on inside the same place), "whip" (a fast turn to another place or moment),
  "iris" (a circle closing then opening, for a jump to an explanation). Change place with "whip" or "iris".
- "talk": the id of a person who says quoted words in this shot, else null. "flash": true on a gunshot or a hit.
  "sparkles": true in space to show a glittering cloud of tiny ice crystals beside the ship.
- Show what each line says: who does what, where, how they feel. Prefer close and low shots for emotions.
- Keep it lively like the samples: use 3-5 places that literally match the story (a space story: spaceship,
  control, space; a wild west story: western, saloon, office), never more than 4 shots in a row in one place,
  never the same view twice in a row, and other people reacting (2-4 people in the cast). Explanations jump to
  where the thing really happens (out in space, at mission control...), not back to the same room. Only use a
  place type whose description fits: a hall is an airport, station or school, never a spaceship deck.

Narration:
{script}"""


def plan(script, gemini_keys, log=lambda _m: None):
    """The storyboard of `script` as a dict (cast, sets, shots); raises when no Gemini key answers."""
    import urllib.error

    import hashtags
    import story
    prompt = PLAN_PROMPT.format(hats=", ".join(HATS), sets="; ".join(f"{k} = {v}" for k, v in SETS.items()),
                                views=", ".join(VIEWS), poses=", ".join(POSES), faces=", ".join(FACES),
                                script=script.strip())
    keys = hashtags.key_list(gemini_keys)
    if not keys:
        raise RuntimeError("The 2D-3D storyboard needs a Gemini key (Settings tab).")
    for i, key, model, _ in hashtags.attempts(keys):
        try:
            answer = hashtags._ask(key, model, prompt, False)
            board = clean_plan(story._json_from(list(hashtags._texts(answer))[-1]))
            if board["shots"]:
                hashtags.worked(i)
                log(f"Storyboard: {len(board['shots'])} shots in {len(board['sets'])} places, by Gemini {model}")
                return board
        except urllib.error.HTTPError as ex:
            log(f"Gemini {model} failed: HTTP {ex.code}")
        except Exception as ex:  # noqa: BLE001 - busy, timeout, bad JSON: the next one
            log(f"Gemini {model} failed: {type(ex).__name__} {str(ex)[:120]}")
    raise RuntimeError("No Gemini key could make the storyboard - try again in a minute.")


def _num(v, lo, hi, default):
    try:
        return min(max(float(v), lo), hi)
    except (TypeError, ValueError):
        return default


def _hex(v, default):
    return v if isinstance(v, str) and len(v) in (4, 7) and v.startswith("#") else default


def clean_plan(raw):
    """Keep only what the engine knows (unknown kinds fall back to safe ones)."""
    cast = {}
    for cid, lk in (raw.get("cast") or {}).items():
        lk = lk if isinstance(lk, dict) else {}
        look = {"shirt": _hex(lk.get("shirt"), "#c9443a"), "coat": _hex(lk.get("coat"), None),
                "hat": lk.get("hat") if lk.get("hat") in HATS else None, "hatColor": _hex(lk.get("hatColor"), None),
                "mustache": lk.get("mustache") if lk.get("mustache") in ("small", "big") else None,
                "toothpick": bool(lk.get("toothpick")), "body": lk.get("body") if lk.get("body") in ("fat", "thin") else None,
                "holster": bool(lk.get("holster")), "fringe": bool(lk.get("fringe")), "scarf": _hex(lk.get("scarf"), None),
                "hair": _hex(lk.get("hair"), None), "badge": bool(lk.get("badge")), "headset": bool(lk.get("headset"))}
        cast[str(cid)[:24]] = {k: v for k, v in look.items() if v not in (None, False) or k == "holster"}
    sets = []
    for s in raw.get("sets") or []:
        if isinstance(s, dict) and s.get("id"):
            d = {"id": str(s["id"])[:24], "type": s.get("type") if s.get("type") in SETS else "room",
                 "time": s.get("time") if s.get("time") in ("day", "sunset", "night") else "day"}
            if d["type"] == "spaceship" and s.get("toilet") is False:
                d["toilet"] = False
            if isinstance(s.get("signs"), list) and s["signs"]:
                d["signs"] = [str(x)[:16].upper() for x in s["signs"]][:8]
            sets.append(d)
    if not sets:
        sets = [{"id": "s1", "type": "room", "time": "day"}]
    ids = {s["id"] for s in sets}
    shots = []
    for sh in raw.get("shots") or []:
        if not isinstance(sh, dict) or not str(sh.get("from") or "").strip():
            continue
        actors = []
        for a in sh.get("actors") or []:
            if isinstance(a, dict) and a.get("who") in cast:
                ac = {"who": a["who"], "x": _num(a.get("x"), -2, 2, 0), "z": _num(a.get("z"), -14, 1.5, 0),
                      "pose": a.get("pose") if a.get("pose") in POSES else "stand",
                      "face": a.get("face") if a.get("face") in FACES else "bored"}
                if isinstance(a.get("to"), list) and len(a["to"]) == 2:
                    ac["to"] = [_num(a["to"][0], -3, 3, ac["x"]), _num(a["to"][1], -14, 1.5, ac["z"])]
                if a.get("fire"):
                    ac["fire"] = True
                actors.append(ac)
        view = sh.get("view") if sh.get("view") in VIEWS else "medium"
        if any(x["id"] == sh.get("set") and x["type"] == "space" for x in sets):   # nobody stands in space
            actors, view = [], "empty"
        shot = {"from": str(sh["from"]).strip(), "set": sh.get("set") if sh.get("set") in ids else sets[0]["id"],
                "view": "empty" if not actors else (view if view != "empty" else "medium"),
                "focus": sh.get("focus") if sh.get("focus") in cast else None,
                "tr": sh.get("tr") if sh.get("tr") in ("glide", "whip", "iris") else "whip",
                "actors": actors, "talk": sh.get("talk") if sh.get("talk") in cast else None}
        if sh.get("speedlines"):
            shot["speedlines"] = True
        if sh.get("flash"):
            shot["flash"] = 0.3
        if sh.get("sparkles"):
            shot["sparkles"] = True
        shots.append(shot)
    return {"cast": cast, "sets": sets, "shots": shots}


def _norm(w):
    import re
    return re.sub(r"[^\w']", "", w.lower())


def timed_spec(board, words, width=1080, height=1920):
    """The renderer's spec: each shot starts at its "from" words in the narration (found in order; a shot whose
    words are not found starts in proportion), and ends where the next one starts. Returns (spec, duration)."""
    W = [_norm(w[2]) for w in words]
    end = words[-1][1] + 0.8 if words else 5.0
    shots, pos = [], 0
    n = len(board["shots"])
    for i, sh in enumerate(board["shots"]):
        want = [x for x in (_norm(x) for x in sh["from"].split()[:4]) if x]
        start = 0.0 if i == 0 else None
        if start is None:
            for j in range(pos, len(W) - len(want) + 1):
                if want and W[j:j + len(want)] == want:
                    start, pos = words[j][0], j + 1
                    break
        if start is None:   # not found: in proportion, after the last shot
            start = max(shots[-1]["start"] + 0.8, end * i / n)
        shots.append(dict(sh, start=start))
    shots.sort(key=lambda s: s["start"])
    for a, b in zip(shots, shots[1:]):
        a["end"] = max(b["start"], a["start"] + 0.2)
    shots[-1]["end"] = end
    talk = [[s["start"], s["end"], s["talk"]] for s in shots if s.get("talk")]
    for s in shots:
        s.pop("from", None)
        s.pop("talk", None)
    return {"width": width, "height": height, "sets": board["sets"], "cast": board["cast"], "shots": shots,
            "talk": talk}, end


def write_captions(path, words, width=1080, height=1920):
    """One word at a time, white with a thick black outline, in the middle (the samples' captions)."""
    def ts(t):
        return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"
    ev = []
    for i, (s0, e0, w) in enumerate(words):
        e1 = words[i + 1][0] if i + 1 < len(words) and words[i + 1][0] - e0 < 0.6 else e0 + 0.15
        text = w.strip().replace("{", "(").replace("}", ")")
        ev.append(f"Dialogue: 0,{ts(s0)},{ts(e1)},Word,,0,0,0,,{{\\pos({width // 2},{int(height * 0.645)})"
                  f"\\fscx88\\fscy88\\t(0,70,\\fscx100\\fscy100)}}{text}")
    head = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {width}", f"PlayResY: {height}", "", "[V4+ Styles]",
            "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
            "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, "
            "MarginR, MarginV, Encoding",
            "Style: Word,Arial Black,84,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,0,0,1,7,3,5,40,40,0,1",
            "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"]
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(head + ev) + "\n")
    return path
