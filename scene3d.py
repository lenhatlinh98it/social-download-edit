"""2D-3D video: 2D cartoon characters in simple 3D sets, the camera gliding from shot to shot (assets/s3d/renderer.js,
three.js). A headless Chrome (the Chrome Portable the app already uses) draws every frame; ffmpeg encodes them with
the narration, the music and the captions."""
import base64
import json
import os
import re
import subprocess
import sys
import tempfile

import editor

HERE = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
THREE_JS = os.path.join(HERE, "assets", "vendor", "three.min.js")
RENDERER_JS = os.path.join(HERE, "assets", "s3d", "renderer.js")
RIG_JS = os.path.join(HERE, "assets", "s3d", "rig.js")   # characters with joints, light, post, camera (loaded after)
OBJECTS_JS = os.path.join(HERE, "assets", "s3d", "objects.js")   # the story's objects, built from the library's scripts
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
        browser = _launch(pw, chrome)
        try:
            page = _engine_page(browser, W, H)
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


# the page runs Gemini's object scripts: no connection of any kind (fetch, WebSocket, images from the web...)
CSP = ("default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; "
       "img-src data: blob:; connect-src 'none'")


def _launch(pw, chrome):
    return pw.chromium.launch(executable_path=chrome, headless=True, chromium_sandbox=True,
                              args=["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"])


def _engine_page(browser, W, H):
    """A page with the engine loaded. Nothing may load from the network: the objects' scripts come from Gemini."""
    page = browser.new_page(viewport={"width": 360, "height": 640})
    page.route("**/*", lambda route: route.abort())

    page.set_content(f'<head><meta http-equiv="Content-Security-Policy" content="{CSP}"></head>'
                     f'<body style="margin:0;background:#000"><canvas id="c" width="{W}" height="{H}"></canvas></body>')
    for js in (THREE_JS, RENDERER_JS, RIG_JS, OBJECTS_JS):
        page.add_script_tag(path=js)
    return page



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
        "space": "out in space: the spaceship flying, the Earth, the stars (no people: use view empty)",
        "rail": "a railway line through fields and woods: steel rails on sleepers and stones running away from the "
                "camera (along x = 0, people stand beside it at x 1.5-2.5 or on it), telegraph poles, a red signal, a "
                "small hut; the rails are at x -0.72 and 0.72, their top 0.48 m up; time fog = a misty night",
        "cab": "inside the driving cab of a locomotive, truck or ship (gauges, levers, a red valve wheel, a glowing "
               "firebox, round windows): the driver at work",
        "diagram": "an explainer studio: a blue grid floor and wall, nothing else - to show how one object works, "
                   "close up (view item), after an iris"}
POSES = ["stand", "aim", "draw", "point", "up", "beer", "phone", "shrug", "fall", "push", "hug", "press", "place",
         "lever", "wave", "lean", "peer"]
FACES = ["bored", "smug", "shock", "scared", "dizzy", "tongue", "happy", "angry", "sad", "squint"]
VIEWS = ["wide", "medium", "close", "low", "ground", "hands", "zoom", "over", "empty", "item", "rail", "track",
         "aerial", "action"]
HATS = ["cowboy", "black", "visor"]

PLAN_PROMPT = """You storyboard a 1-minute animated short (9:16): a narrator tells the story (voice over) and every
shot SHOWS what the narration says at that moment, acted out by 2D cartoon people in a rich 3D world: the place, the
machines, the vehicles, the objects, all moving. Nobody talks to the camera; people DO things (put an object down,
pull a lever, walk along, lean out of a window, wave, look). The camera moves all the time, a new shot every
1.5-3 seconds.
Answer with JSON only:
{{"cast": {{"id": {{"shirt": "#c9443a", "coat": null, "hat": "cowboy", "hatColor": "#eadcb0", "mustache": null,
   "toothpick": false, "body": "normal", "holster": false, "fringe": false, "scarf": null, "hair": "#6b4226",
   "badge": false, "headset": false}}}},
 "sets": [{{"id": "s1", "type": "rail", "time": "fog", "signs": []}}],
 "items": {{"torpedo": {{"look": "a railroad torpedo: a small flat red tin box with two lead straps that clamp it on
   top of a rail", "h": 0.06}},
   "express": {{"look": "a green steam locomotive with a big round headlamp, a tall chimney, a brass dome, six large
   drive wheels with rods and a driver's cab at the back", "h": 4.2, "cars": 5}}}},
 "shots": [{{"from": "first words", "set": "s1", "view": "action", "focus": null, "tr": "glide",
   "actors": [{{"who": "id", "x": 1.4, "z": 0, "pose": "place", "face": "squint", "to": null, "in": null}}],
   "items": [{{"id": "torpedo", "x": 0.72, "y": 0.48, "z": 0, "acts": ["place"]}}],
   "talk": null, "speedlines": false, "flash": false, "rings": false}}]}}

Rules:
- "cast": every person who appears, with a short id. Each person looks different (shirt colours, hats, mustaches).
  hat: {hats} or null. hair: a hair colour for people without a hat. body: normal, fat or thin. holster: true only
  for gunfighters. badge: true for uniforms (rail staff, police, astronauts). headset: true for pilots, radio.
- "sets": 1-5 places, each a type of: {sets}. time: day, sunset, night or fog (a misty night). signs: optional shop
  signs (short words, in the narration's language).
- "items": the 2-6 objects and vehicles of the story, each built as a 3D model at its REAL size. "look": the object
  and its parts in one or two sentences, in the state the story needs, naming the parts that move. "h": the real
  height in metres (a torpedo on a rail 0.06, a watch 0.04, a vending machine 1.9, a car 1.5, a locomotive 4.2) -
  never made bigger: the camera comes close to small things by itself. A train: "look" describes only the
  locomotive (or the first car) and "cars": how many carriages it pulls (0-8); the carriages, with passengers in
  their lit windows, are added by the engine. "many": how many copies of it the place shows (a wall of watches 12,
  a row of vending machines 3; default 1). To show how something works inside, its casing can be opened in a shot
  (act "open"), so describe the inside too.
- "acts" of a shot's item: what moves in it during the shot, from: "spin:PART" (turns once), "spinloop:PART" (keeps
  turning), "press:PART" (pushed in and out), "glow:PART" (lights up), "swing:PART" (dangles), "open" (the casing
  disappears, the inside shows), "place" (a person's hand puts it down at its spot during the first half of the
  shot - use it with the pose "place"), "time:H:MM" (a clock or watch: its hands turn to that time, e.g.
  "time:10:10", "time:8:20"), and real physics: "drop:PART" (falls, bounces and settles), "toss:PART"
  (flies out, lands, bounces), "bounce:PART", "roll:PART", "shake", "tip" / "tipleft" (falls over).
  Vehicles (a train, a car, a cart) face +Z and move along z: "run" (drives on at speed all through the shot),
  "arrive" (comes from far away and brakes to a stop at its x, z), "brake" (slides the last metres with sparks),
  "pass" (rushes by toward the camera), "steam" (smoke puffs from its top), "sparks" (sparks from its wheels).
  On the rail set a train stands on the track at x 0 (z -6 to -40); people stand beside the track at x 1.3-2.5;
  a small thing put on the rail has x 0.72, y 0.48.
  PART is a short part name (wheel, bag, button, lever, door...): use the same names in every shot.
- "y" of an item: how high it sits (0 = on the ground). x from -2 to 2, z from -40 to 1.5.
- "shots": cover the whole narration in order. "from" is the first 3-5 words of the narration where the shot
  starts, copied EXACTLY (the first shot starts with the first words). One shot per 1.5-3 seconds of speech.
- Show the action itself, literally, the way a film would: "he clips a bomb onto the track" = view "action", the
  man (pose "place") beside the rail and the torpedo (act "place") on it; "the express comes out of the fog" =
  view "rail" with the train arriving; "the people on the train are yelling" = view "track" alongside the moving
  train with a passenger (pose "lean", "in": the train's id) leaning out of a window; "the driver stares into the
  grey" = the driver (pose "peer" or "lever") in the cab set. Most shots show the world and the objects; a close
  view of one person only when a feeling matters (at most 1 in 5 shots). Never two talking heads in a row.
- view: {views}.
  "action": low and close on a person doing something with an item at their feet or hands.
  "rail": the camera low on the ground (on the track on the rail set) looking far down the line: an item or person
  far away, a vehicle coming at the camera.
  "track": the camera travels beside a moving vehicle (act "run", "arrive", "brake" or "pass"), looking at its side,
  windows and wheels.
  "aerial": high up looking down on the whole place and the vehicles (an establishing shot, a train on its way).
  "item": a close look at one item ("focus": its id), people optional: when the narration describes the object or
  how it works; in the diagram set (after tr "iris") to explain it. A shot without people always uses "item",
  "rail", "track" or "aerial" - never an empty room.
  "wide", "medium", "low", "close": around the people. "hands": a close look at hands. "empty": the place alone.
  "zoom": the camera zooms from far onto one person. "ground": someone lying (pose fall). "over": past a person.
- actors: x from -2.5 (left) to 2.5 (right), z from -40 (back) to 1.5 (front). "to": [x, z] where they walk to
  during the shot (walking along the line counting, running). "in": the id of a vehicle item of the shot the person
  rides in (a passenger at a window with pose "lean" or "wave"), else null.
  pose: {poses} ("place": crouching, putting the item down; "lever": pulling a lever; "wave": waving an arm;
  "lean": leaning out and shouting; "peer": a hand over the eyes, looking far). face: {faces}.
- tr: "glide" (the camera moves on inside the same place), "whip" (a fast turn to another place or moment),
  "iris" (a circle closing then opening, for a jump to an explanation). Change place with "whip" or "iris".
- "talk": the id of a person who says quoted words in this shot, else null. "flash": true on a bang or a hit.
  "rings": true shows a loud sound (yellow rings spreading out) - a bang, a horn, a whistle, a bell.
- Keep it lively: 2-5 places that literally match the story, never more than 4 shots in a row in one place, never
  the same view twice in a row.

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


ACT = re.compile(r"^(?:(?:spin|spinloop|press|glow|drop|swing|toss|bounce|roll):[a-z0-9_]{1,24}|time:\d{1,2}:[0-5]\d"
                 r"|open|shake|tip|tipleft|arrive|brake|pass|run|steam|sparks|place)$")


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
                 "time": s.get("time") if s.get("time") in ("day", "sunset", "night", "fog") else "day"}
            if d["type"] == "spaceship" and s.get("toilet") is False:
                d["toilet"] = False
            if isinstance(s.get("signs"), list) and s["signs"]:
                d["signs"] = [str(x)[:16].upper() for x in s["signs"]][:8]
            sets.append(d)
    if not sets:
        sets = [{"id": "s1", "type": "room", "time": "day"}]
    ids = {s["id"] for s in sets}
    items = {}
    for iid, it in (raw.get("items") or {}).items():
        if isinstance(it, dict) and str(it.get("look") or "").strip() and len(items) < 8:
            items[str(iid)[:24]] = {"look": str(it["look"]).strip()[:300], "h": _num(it.get("h"), 0.02, 6, 1.0)}
            if _num(it.get("many"), 1, 24, 1) >= 2:
                items[str(iid)[:24]]["many"] = int(_num(it.get("many"), 1, 24, 1))
            if _num(it.get("cars"), 0, 8, 0) >= 1:
                items[str(iid)[:24]]["cars"] = int(_num(it.get("cars"), 0, 8, 0))
    shots = []
    for sh in raw.get("shots") or []:
        if not isinstance(sh, dict) or not str(sh.get("from") or "").strip():
            continue
        actors = []
        for a in sh.get("actors") or []:
            if isinstance(a, dict) and a.get("who") in cast:
                ac = {"who": a["who"], "x": _num(a.get("x"), -3, 3, 0), "z": _num(a.get("z"), -40, 1.5, 0),
                      "pose": a.get("pose") if a.get("pose") in POSES else "stand",
                      "face": a.get("face") if a.get("face") in FACES else "bored"}
                if isinstance(a.get("to"), list) and len(a["to"]) == 2:
                    ac["to"] = [_num(a["to"][0], -3, 3, ac["x"]), _num(a["to"][1], -40, 1.5, ac["z"])]
                if a.get("fire"):
                    ac["fire"] = True
                if a.get("in") in items:
                    ac["in"] = a["in"]
                actors.append(ac)
        view = sh.get("view") if sh.get("view") in VIEWS else "medium"
        things = []
        for it in sh.get("items") or []:
            if isinstance(it, dict) and it.get("id") in items and len(things) < 3:
                acts = [str(a).strip().lower() for a in it.get("acts") or [] if ACT.match(str(a).strip().lower())][:3]
                things.append({"id": it["id"], "x": _num(it.get("x"), -3, 3, 0), "z": _num(it.get("z"), -40, 1.5, 0),
                               "y": _num(it.get("y"), 0, 4, 0),
                               **({"acts": acts} if acts else {})})
        for ac in actors:                    # a passenger rides in a vehicle of the same shot only
            if ac.get("in") and ac["in"] not in {x["id"] for x in things}:
                ac.pop("in")
            elif ac.get("in"):
                ac["z"] = 0                  # at the first carriage's window, where the camera looks
        on_rail = any(x["id"] == sh.get("set") and x["type"] == "rail" for x in sets)
        if on_rail:
            _rail_fixes(sh, actors, things, items)
        if view == "item" and not things and sh.get("focus") in items:
            things = [{"id": sh["focus"], "x": 0, "z": 0}]
        if any(x["id"] == sh.get("set") and x["type"] == "space" for x in sets):   # nobody stands in space
            actors, view, things = [], "empty", []
        if view == "item" and not things:
            view = "medium"
        inside = next((x["type"] for x in sets if x["id"] == sh.get("set") and x["type"] in INDOOR), None)
        for ac in actors:                    # in a room people stand in front of its counter / desks, never in them
            ac["z"] = max(ac["z"], INDOOR[inside]) if inside else ac["z"]
            if inside and ac.get("to"):
                ac["to"][1] = max(ac["to"][1], INDOOR[inside])
        if things and not actors and view not in ("item", "rail", "track", "aerial"):
            view = "item"                   # no people: the object, close (a far small thing is a dot)
        if things and view == "hands":
            view = "action"                 # hands holding a small thing: the thing and the hands, not a torso
        if any(a["pose"] == "place" for a in actors) and view in ("hands", "close", "medium", "low"):
            view = "action"                 # putting something down: the hands and the thing, not a big face
        if any(a.get("in") for a in actors) and view in ("close", "medium", "wide", "low"):
            view = "track"                  # a passenger: framed at the window of the vehicle
        if view == "track" and not things:
            view = "rail"
        if view not in ("item", "rail", "track", "aerial") and not actors:   # the views that need no person
            view = "rail" if any(x["id"] == sh.get("set") and x["type"] == "rail" for x in sets) else "empty"
        elif view == "empty" and actors:
            view = "medium"
        focus = sh.get("focus") if sh.get("focus") in cast or (view == "item" and sh.get("focus") in items) else None
        if view == "item" and focus not in items:
            focus = things[0]["id"]
        shot = {"from": str(sh["from"]).strip(), "set": sh.get("set") if sh.get("set") in ids else sets[0]["id"],
                "view": view, "focus": focus,
                "tr": sh.get("tr") if sh.get("tr") in ("glide", "whip", "iris") else "whip",
                "actors": actors, "talk": sh.get("talk") if sh.get("talk") in cast else None}
        if sh.get("speedlines"):
            shot["speedlines"] = True
        if sh.get("flash"):
            shot["flash"] = 0.3
        if sh.get("sparkles"):
            shot["sparkles"] = True
        if sh.get("rings"):
            shot["rings"] = True
        if things:
            shot["items"] = things
        shots.append(shot)
    return {"cast": cast, "sets": sets, "items": items, "shots": shots}


VEHICLE_ACTS = {"run", "arrive", "brake", "pass"}
INDOOR = {"saloon": -1.4, "office": -1.4, "room": -1.4, "shop": -1.4, "hall": -1.6, "spaceship": -1.4, "control": -1.4,
          "cab": -1.2}   # the farthest back (z) a person stands in each room: in front of its counter, desks, walls


def _rail_fixes(sh, actors, things, items):
    """What the storyboard often forgets on the rail set, fixed here: a passenger (pose lean / wave) with no train
    gets one (a standing line of carriages the engine builds, "_coaches"), people stay off the track beside a train,
    and "walks the line" makes the person walk along it."""
    def vehicle(x):
        return x["id"] == "_coaches" or (items.get(x["id"]) or {}).get("cars") or set(x.get("acts") or []) & VEHICLE_ACTS \
            or (items.get(x["id"]) or {}).get("h", 0) >= 2.5
    for ac in actors:
        if ac["pose"] in ("lean", "wave") and not ac.get("in"):
            train = next((x for x in things if vehicle(x)), None)
            if not train:
                train = {"id": "_coaches", "x": 0, "y": 0, "z": -4}
                things.append(train)
            ac["in"], ac["z"] = train["id"], 0
    if any(vehicle(x) for x in things):
        for ac in actors:
            if not ac.get("in") and abs(ac["x"]) < 1.7:
                ac["x"] = 1.9 if ac["x"] >= 0 else -1.9
    if re.search(r"\bwalk", str(sh.get("from") or ""), re.I):
        for ac in actors:
            if not ac.get("in") and not ac.get("to") and ac["pose"] in ("stand", "point", "peer"):
                ac["to"] = [ac["x"], max(ac["z"] - 5, -40)]


def _norm(w):
    import re
    return re.sub(r"[^\w']", "", w.lower())


def timed_spec(board, words, width=1080, height=1920):
    """The renderer's spec: each shot starts at its "from" words in the narration (found in order; a shot whose
    words are not found starts in proportion), and ends where the next one starts. Items with a built 3D model
    ("code") stand in their shots. Returns (spec, duration)."""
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
        shot = dict(sh, start=start)
        defs = board.get("items") or {}
        shot["items"] = [{"kind": "obj", "obj": it["id"], "x": it["x"], "y": it.get("y", 0), "z": it["z"], "acts": it.get("acts") or [],
                          "cars": (defs.get(it["id"]) or {}).get("cars", 0),
                          "many": 1 if any(x["id"] == sh.get("set") and x["type"] == "diagram" for x in board["sets"])
                          else (defs.get(it["id"]) or {}).get("many", 1),   # the explainer shows just one
                          "wobble": any(a.get("pose") in ("push", "hug") for a in sh.get("actors") or [])}
                         for it in sh.get("items") or [] if (defs.get(it["id"]) or {}).get("code") or it["id"] == "_coaches"]
        for it in shot["items"]:
            if it["obj"] == "_coaches":         # carriages without a locomotive, built by the engine
                it["cars"] = 4
        if any(x["id"] == sh.get("set") and x["type"] == "rail" for x in board["sets"]):
            for it in shot["items"]:            # a vehicle on the rail set runs on the track
                big = (defs.get(it["obj"]) or {}).get("h", 0) >= 2.5
                if it["cars"] or big or set(it["acts"]) & {"run", "arrive", "brake", "pass"}:
                    it["x"], it["y"] = 0, 0.48
        if shot.get("view") == "item" and not shot["items"]:   # its model could not be built
            shot["view"] = "medium" if shot.get("actors") else "empty"
        shots.append(shot)
    shots.sort(key=lambda s: s["start"])
    for a, b in zip(shots, shots[1:]):
        a["end"] = max(b["start"], a["start"] + 0.2)
    shots[-1]["end"] = end
    talk = [[s["start"], s["end"], s["talk"]] for s in shots if s.get("talk")]
    for s in shots:
        s.pop("from", None)
        s.pop("talk", None)
    objs = {k: {"code": v["code"], "h": v["h"]} for k, v in (board.get("items") or {}).items() if v.get("code")}
    return {"width": width, "height": height, "sets": board["sets"], "cast": board["cast"], "shots": shots,
            "talk": talk, "objs": objs}, end


# ---------- the story's objects: three.js models from the local library, checked in Chrome ----------
def check_objects(chrome, defs):
    """Build each object in the headless Chrome: {id: error} for the scripts that fail, their sizes and how many
    broken or stray pieces were dropped."""
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = _launch(pw, chrome)
        try:
            page = _engine_page(browser, 64, 64)
            res = page.evaluate("""defs => { const r = buildObjects(defs);
                return { errors: r.errors, sizes: Object.fromEntries(Object.entries(r.objs).map(([k, v]) => [k, v.size])),
                         dropped: Object.fromEntries(Object.entries(r.objs).map(([k, v]) => [k, v.dropped])) }; }""",
                                defs)
        finally:
            browser.close()
    return res["errors"], res["sizes"], res["dropped"]


LIBRARY_DIR = os.path.join(HERE, "assets", "s3d", "library")
# the library's models, picked by words in the object's id and description (first match wins)
LIBRARY = [("clock", ("watch", "clock", "alarm")), ("phone", ("phone", "smartphone", "mobile")),
           ("torpedo", ("torpedo",)), ("locomotive", ("locomotive", "train", "express", "engine")),
           ("vending", ("vending", "snack machine")), ("button", ("button", "crosswalk"))]


def library_code(iid, item):
    """The three.js (kit) script of the library model that fits the item; a labelled crate when none does."""
    words = f"{iid} {item.get('look', '')}".lower()
    name = next((n for n, keys in LIBRARY if any(re.search(rf"\b{re.escape(k)}", words) for k in keys)), "generic")
    code = open(os.path.join(LIBRARY_DIR, name + ".js"), encoding="utf-8").read()
    if name == "generic":
        code = code.replace("LABEL", json.dumps(iid.replace("_", " ").upper()[:14]))
    return name, code


def build_objects(board, _gemini_keys=None, chrome=None, log=lambda _m: None):
    """Every item gets its model from the local three.js library (no Gemini): checked in Chrome when a Chrome is
    given; an item whose model fails is left without "code" (its shots go on without it)."""
    items = board.get("items") or {}
    want = [k for k, v in items.items() if not v.get("code")]
    if not want:
        return
    picked = {k: library_code(k, items[k]) for k in want}
    errors = {}
    if chrome:
        errors, _sizes, _dropped = check_objects(chrome, {k: {"code": c, "h": items[k]["h"]} for k, (_n, c) in picked.items()})
    for k, (name, code) in picked.items():
        if k in errors:
            log(f"3D object “{k}”: the library model “{name}” failed ({errors[k][:80]})")
            continue
        items[k]["code"] = code
        log(f"3D object “{k}”: library model “{name}”")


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
