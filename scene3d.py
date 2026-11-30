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
RIG_JS = os.path.join(HERE, "assets", "s3d", "rig.js")
STYLE_JSON = os.path.join(HERE, "assets", "s3d", "style.json")   # measured from the reference shorts (tools/style)   # characters with joints, light, post, camera (loaded after)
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
        "hall": "a big hall or lobby: airport, station, hotel or office lobby, school corridor (tiled floor, big windows, "
                "seats; signs[0] is its big sign, a baggage belt only when it says BAGGAGE / GATE / ARRIVALS)",
        "elevator": "inside an elevator cab (steel walls, a wood back wall with a handrail, a glowing ceiling, the button "
                    "panel on the right wall; signs[0] is the floor display, e.g. 3): people stand in it, x -0.8 to 0.8; the camera looks in from the lobby through its open doors",
        "spaceship": "inside a spaceship (metal walls, round windows with the Earth, a checkered floor, a space toilet; "
                     "signs[0] is a red warning on the wall)",
        "control": "mission control on Earth (rows of desks with screens, a giant screen showing signs[0], e.g. NO GO)",
        "space": "out in space: the spaceship flying, the Earth, the stars (no people: use view empty)",
        "rail": "a railway line through fields and woods: steel rails on sleepers and stones running away from the "
                "camera (along x = 0, people stand beside it at x 1.5-2.5 or on it), telegraph poles, a red signal, a "
                "small hut; the rails are at x -0.72 and 0.72, their top 0.48 m up; time fog = a misty night",
        "cab": "inside the driving cab of a locomotive, truck or ship (gauges, levers, a red valve wheel, a glowing "
               "firebox, round windows): the driver at work"}
# the blue-grid explainer studio is no longer offered: an explanation is shown where the thing really is (the
# renderer still draws it for old storyboards)
POSES = ["stand", "aim", "draw", "point", "up", "beer", "phone", "shrug", "fall", "push", "hug", "press", "place",
         "lever", "wave", "lean", "peer"]
FACES = ["bored", "smug", "shock", "scared", "dizzy", "tongue", "happy", "angry", "sad", "squint"]
VIEWS = ["wide", "medium", "close", "low", "ground", "hands", "zoom", "over", "empty", "item", "rail", "track",
         "aerial", "action"]
HATS = ["cowboy", "black", "visor"]

PLAN_PROMPT = """You storyboard a 1-minute animated short (9:16): a narrator tells the story (voice over) and every
shot SHOWS what the narration says at that moment, acted out by 2D cartoon people in a rich 3D world: the place, the
machines, the vehicles, the objects, all moving. Nobody talks to the camera; people DO things (put an object down,
pull a lever, walk along, lean out of a window, wave, look). The camera never stops drifting, but it rarely cuts:
the reference shorts have ~10 camera moves and only ~3 hard cuts in a minute. Inside one place the camera glides
from one framing to the next (a new shot every 3-6 seconds); it changes place only when the story does.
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
  turning), "press:PART" (pushed in and out), "glow:PART" (lights up), "swing:PART" (dangles), "slideopen:PART" /
  "slideclose:PART" (sliding doors open / shut during the shot), "slid:PART" (they stay open), "open" (the casing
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
  starts, copied EXACTLY (the first shot starts with the first words). One shot per 3-6 seconds of speech (12-18
  shots a minute), most of them in the same place as the shot before (the camera glides there, no cut).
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
  how it works - in the place where the object really is (never a separate studio). A shot without people always uses "item",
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
- One camera follows the action like the reference shorts (they cut only 3-4 times a minute): shots in a row in one
  place look at things near each other (the camera travels from one to the next), keep the same people where they
  were, and change place only when the story does.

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
    import gemini_web
    text = gemini_web.ask("2d3d-storyboard", prompt, log=log)
    if text:
        try:
            board = clean_plan(story._json_from(text))
            if board["shots"]:
                log(f"Storyboard: {len(board['shots'])} shots in {len(board['sets'])} places, by the Gemini skill")
                return board
        except Exception as ex:  # noqa: BLE001 - not a storyboard: the API keys
            log(f"The Gemini skill's storyboard could not be read ({type(ex).__name__}) - trying the API keys")
    keys = hashtags.key_list(gemini_keys)
    if not keys:
        raise RuntimeError("The 2D-3D storyboard needs the Gemini skill or a Gemini key (Settings tab).")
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


ACT = re.compile(r"^(?:(?:spin|spinloop|press|glow|drop|swing|toss|bounce|roll|slideopen|slideclose|slid):[a-z0-9_]{1,24}|time:\d{1,2}:[0-5]\d"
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
    diagram = {str(s["id"])[:24] for s in raw.get("sets") or [] if isinstance(s, dict) and s.get("id") and s.get("type") == "diagram"}
    sets = [s for s in sets if s["id"] not in diagram]
    if not sets:
        sets = [{"id": "s1", "type": "room", "time": "day"}]
    ids = {s["id"] for s in sets}
    last = sets[0]["id"]
    for sh in raw.get("shots") or []:        # an explanation stays in the place of the shots around it
        if isinstance(sh, dict):
            if sh.get("set") in diagram or sh.get("set") not in ids:
                sh["set"] = last
            last = sh["set"]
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
            if inside == "elevator":           # inside the cab's walls
                ac["x"] = max(-0.7, min(0.7, ac["x"]))
            if inside and ac.get("to"):
                ac["to"][1] = max(ac["to"][1], INDOOR[inside])
        for th in things:                    # a big thing in a room (doors, a machine) stands behind the people: in
            if inside and items[th["id"]]["h"] >= 1.2:   # front it would hide them all, the shots around it too
                th["z"] = min(th["z"], INDOOR[inside] - 0.4)
                th["y"] = 0
        if view == "item" and actors and things and all(items[t["id"]]["h"] < 0.4 for t in things):
            view = "action"                 # a small thing with people: their hands and the thing, not a giant cup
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
          "cab": -1.2, "elevator": -1.7}   # the farthest back (z) a person stands in each room: in front of its counter, desks, walls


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


NUMS = {"one": "1", "two": "2", "three": "3", "four": "4", "five": "5", "six": "6", "seven": "7", "eight": "8",
        "nine": "9", "ten": "10", "eleven": "11", "twelve": "12", "fifteen": "15", "twenty": "20", "thirty": "30",
        "forty": "40", "fifty": "50", "sixty": "60", "seventy": "70", "eighty": "80", "ninety": "90", "hundred": "100",
        "thousand": "1000", "twenties": "20s", "thirties": "30s", "forties": "40s", "fifties": "50s", "sixties": "60s",
        "seventies": "70s", "eighties": "80s", "nineties": "90s", "first": "1st", "second": "2nd", "third": "3rd"}


def _norm(w):
    """A word as the narration's words are compared: lower case, no punctuation, numbers as digits ("nineties",
    "'90s" and "1990s" are all "90s")."""
    n = re.sub(r"[^\w']", "", w.lower()).strip("'")
    n = NUMS.get(n, n)
    m = re.fullmatch(r"(?:19|20)?(\d0)'?s", n)
    return m.group(1) + "s" if m else n


ENTER = re.compile(r"\b(?:walks?|steps?|comes?|runs?|rushes?|hops?|jumps?|squeezes?|strolls?|gets?|climbs?)\s+"
                   r"(?:in|into|inside|aboard|on)\b|\benters?\b|\barrives?\b|\bshows up\b", re.I)
WALL_THING = re.compile(r"button|panel|switch|keypad|keyhole|intercom|buzzer|control", re.I)
LOOSE_ACTS = {"place", "drop", "toss", "roll", "bounce", "arrive", "pass", "run", "brake", "tip", "tipleft"}
DOING = ("press", "push", "place", "lever", "point", "hug", "aim", "draw", "peer")


def _stage(shots, board, texts):
    """Stage the shots the way a director would (the storyboard places everyone and everything by itself):
    - someone the narration brings in ("a lady walks in") is not there before, and walks in through the front;
    - the person doing the shot's action stands in front, the others a step behind, never two in one spot;
    - a small thing near someone's hands (a cup, a key) is held by them, not floating;
    - in the elevator a button / panel is on the wall, and whoever presses it stands at it;
    - the elevator's doors are the set's own (open, opening, closing), never a second pair of doors in the cab."""
    types = {s["id"]: s["type"] for s in board["sets"]}
    defs = board.get("items") or {}
    run_seen, prev, spot, ever, holder = set(), None, {}, set(), {}
    for i, sh in enumerate(shots):
        first_in_run = sh["set"] != prev
        if first_in_run:
            run_seen, spot = set(), {}
        prev = sh["set"]
        st, text = types.get(sh["set"]), texts[i]
        actors, things = sh.get("actors") or [], sh.get("items") or []
        back = INDOOR.get(st, -40)
        if st == "elevator":                 # the doors: the set's, opened / closed as the narration says
            things = [it for it in things if not str((defs.get(it["obj"]) or {}).get("code", "")).startswith("// Elevator doors")]
            for it in things:
                it["acts"] = [a for a in it.get("acts") or [] if not a.startswith(("slide", "slid"))]
            said = re.search(r"\bdoors?\b[^.]{0,40}?\b(clos|shut|open)", text, re.I)
            # only what the narration says moves them (the storyboard sprinkles door acts everywhere)
            sh["doors"] = ("close" if said.group(1).lower() in ("clos", "shut") else "opened") if said else "opened"
            sh["items"] = things
        on_wall, seen_code = 0, set()
        if st == "elevator":                 # two wall things built from the same model would be two equal panels
            keep = []
            for it in things:
                code = (defs.get(it["obj"]) or {}).get("code")
                if code and code in seen_code and WALL_THING.search(f'{it["obj"]} {(defs.get(it["obj"]) or {}).get("look", "")}'):
                    continue
                seen_code.add(code)
                keep.append(it)
            things = sh["items"] = keep
        for it in things:
            d = defs.get(it["obj"]) or {}
            if st == "elevator" and d.get("h", 1) <= 0.6 and WALL_THING.search(f'{it["obj"]} {d.get("look", "")}'):
                it.update(x=0.8, y=1.0 + 0.55 * on_wall, z=-2.2, wall=True)   # on the back wall, one above the other
                it["acts"] = [a for a in it.get("acts") or [] if not a.startswith(("glow", "shake"))]   # a glow whites it out
                on_wall += 1
                users = [ac for ac in actors if ac["pose"] in ("press", "push", "lever")][:1]
                for ac in users:
                    ac["at"], ac["uses"] = [0.3, -1.6], True
                    if ac["who"] not in run_seen:
                        ac["x"], ac["z"] = 0.3, -1.6
                if users:                         # everyone else in the cab steps to the left, out of the camera's way
                    for w in spot:                # (also those only kept from the shots before)
                        if w not in {a["who"] for a in actors}:
                            actors.append({"who": w, "x": spot[w][0], "z": spot[w][1], "pose": "stand", "face": "bored"})
                    aside = iter([[-0.6, -0.9], [-0.15, -0.45], [-0.75, -0.2], [0.0, 0.2]])
                    for ac in actors:
                        if ac not in users:
                            ac["at"] = next(aside, [-0.5, 0.4])
                            if ac["who"] not in run_seen:
                                ac["x"], ac["z"] = ac["at"]
                continue
            if (d.get("h", 1) <= 0.35 and st != "diagram" and actors and not set(it.get("acts") or []) & LOOSE_ACTS
                    and not d.get("cars")):           # a small thing near a person: in their hand
                near = next((a for a in actors if a["who"] == holder.get(it["obj"])), None) \
                    or min(actors, key=lambda a: abs(a["x"] - it["x"]) + abs(a["z"] - it["z"]))
                if near["who"] == holder.get(it["obj"]) or abs(near["x"] - it["x"]) + abs(near["z"] - it["z"]) < 1.6:
                    it["hold"] = holder.setdefault(it["obj"], near["who"])   # the same hand all story long
                    if near["pose"] == "stand":
                        near["pose"] = "hold"
        if actors and st != "diagram":       # nothing stands between the camera and a face
            for it in things:
                if it.get("hold") or it.get("wall"):
                    continue
                h = (defs.get(it["obj"]) or {}).get("h", 1)
                for ac in actors:
                    if abs(it["x"] - ac["x"]) < 0.75 and it["z"] > ac["z"] - 0.4:
                        if h >= 1.2:            # a big thing behind them
                            it["z"] = max(ac["z"] - 1.3, INDOOR.get(st, -40) - 0.4)
                        else:                   # a small one beside them, on the side away from the others
                            it["x"] = ac["x"] + (0.9 if ac["x"] >= 0 else -0.9)
                            it["z"] = ac["z"]
                        break
        for ac in actors:                    # someone new to the story is not in the shots before (no early extras)
            if ac["who"] not in ever and not first_in_run:
                ac["late"] = True
        ever |= {a["who"] for a in actors}
        if ENTER.search(text):               # who comes in now walks in, and was not there before
            for ac in actors:
                if ac["who"] not in run_seen and (not first_in_run or len(actors) == 1):
                    ac["enter"] = True
                    ac["from"] = [ac["x"], 1.75] if st == "elevator" else [ac["x"], ac["z"] + 2.6] if st in INDOOR \
                        else [ac["x"] + 4, ac["z"]]
        if len(actors) > 1:                  # the one doing something in front, the others a step behind
            main = next((a for a in actors if a["who"] == sh.get("focus")), None) \
                or next((a for a in actors if a.get("enter")), None) \
                or next((a for a in actors if a["pose"] in DOING or a.get("at")), None) \
                or next((a for a in actors if a["who"] == sh.get("talk")), None) or actors[0]
            mz = main["at"][1] if main.get("at") else main["z"]
            for ac in actors:
                if ac is main or ac.get("at") or ac["who"] in run_seen:
                    continue
                ac["z"] = max(min(ac["z"], mz - 0.35), back)
        # nobody stands right in front of / behind someone else (the heads would cover each other)
        for ac in actors:
            if ac["who"] in run_seen or ac.get("at"):
                continue
            # a free spot in a row (3 across the elevator's doorway), nearest to where the storyboard put them;
            # when the row is full, a second row half a step behind, between the heads in front
            taken = [v for w, v in spot.items() if w != ac["who"]]
            row = [-0.6, 0.0, 0.6] if st == "elevator" else [x / 100 for x in range(-260, 261, 65)]
            free = [x for x in row if all(abs(x - ox) >= 0.5 for ox, oz in taken if abs(oz - ac["z"]) < 0.4)]
            if free:
                ac["x"] = min(free, key=lambda x: abs(x - ac["x"]))
            else:
                ac["z"] = max(ac["z"] - 0.45, back)
                ac["x"] = min([-0.3, 0.3] if st == "elevator" else [x + 0.32 for x in row], key=lambda x: abs(x - ac["x"]))
            spot[ac["who"]] = (ac["x"], ac["z"])
        for ac in actors:
            if ac.get("from") and ac["from"][1] <= ac["z"] + 0.5 and st != "elevator":
                ac["from"][1] = ac["z"] + 2.6
        for ac in actors:
            if ac["who"] in run_seen and ac.get("at"):
                spot[ac["who"]] = tuple(ac["at"])
            elif ac["who"] not in run_seen:
                spot[ac["who"]] = tuple(ac.get("at") or (ac.get("to") or [ac["x"], ac["z"]]))
        if sh.get("view") == "item" and actors and things and all((defs.get(t["obj"]) or {}).get("h", 1) < 0.4 for t in things):
            sh["view"] = "action"            # a small thing with people: their hands and the thing, not a giant cup
        user = next((a for a in actors if a.get("uses")), None)
        if user and sh.get("view") in ("low", "medium", "close", "wide", "action", "hands"):
            sh["view"], sh["focus"] = "action", user["who"]   # pressing the button: their hand on it, close
            sh["camSide"] = 1                 # from the panel's side, the others stepped to the left
        if sh.get("view") == "close" and sh.get("talk") and not sh.get("focus"):
            sh["focus"] = sh["talk"]          # a close shot is on the one talking
        if st == "elevator" and sh.get("view") in ("wide", "medium", "low"):
            sh["side"] = 0.04                 # straight in through the doors, the frame around them
        run_seen |= {a["who"] for a in actors}


def _people_cuts(shots, types):
    """An object alone on screen for long is dull: after ~2.4 s cut to the people (the last shot of them) and,
    when a lot is left, back to the object."""
    out = []
    for i, sh in enumerate(shots):
        dur = sh["end"] - sh["start"]
        ref = next((shots[j] for j in range(i - 1, -1, -1) if shots[j].get("actors") and types.get(shots[j]["set"]) != "diagram"), None) \
            or next((s for s in shots[i + 1:] if s.get("actors") and types.get(s["set"]) != "diagram"), None)
        if sh.get("view") != "item" or dur <= 3.4 or not ref:
            out.append(sh)
            continue
        cut = sh["start"] + min(2.4, dur / 2)
        people = json.loads(json.dumps(ref))
        people.update(start=cut, end=sh["end"], view="medium", tr="whip",
                      focus=None, speedlines=False)
        people.pop("talk", None)
        for ac in people["actors"]:
            for k in ("from", "to", "enter", "at"):
                ac.pop(k, None)
            ac["pose"] = "hold" if ac["pose"] == "hold" else "stand"
        if "doors" in people:
            people["doors"] = "opened"
        out.append(dict(sh, end=cut))
        if sh["end"] - cut > 3.6:                # and back to the object
            people["end"] = cut + 2.0
            out += [people, dict(sh, start=cut + 2.0, tr="glide")]
        else:
            out.append(people)
    return out


def _no_diagram(board):
    """An older storyboard's explainer-studio shots moved into the place of the shots before them."""
    diagram = {s["id"] for s in board.get("sets") or [] if s.get("type") == "diagram"}
    real = [s for s in board.get("sets") or [] if s["id"] not in diagram]
    if not diagram or not real:
        return board
    shots, last = [], real[0]["id"]
    for sh in board["shots"]:
        if sh.get("set") in diagram:
            sh = dict(sh, set=last)
        last = sh["set"]
        shots.append(sh)
    return dict(board, sets=real, shots=shots)


def timed_spec(board, words, width=1080, height=1920):
    """The renderer's spec: each shot starts at its "from" words in the narration (found in order; a shot whose
    words are not found starts in proportion), and ends where the next one starts. Items with a built 3D model
    ("code") stand in their shots. Returns (spec, duration)."""
    board = _no_diagram(board)
    W = [_norm(w[2]) for w in words]
    end = words[-1][1] + 0.8 if words else 5.0
    shots, pos = [], 0
    n = len(board["shots"])
    for i, sh in enumerate(board["shots"]):
        want = [x for x in (_norm(x) for x in sh["from"].split()[:4]) if x]
        start = 0.0 if i == 0 else None
        for n_w in (4, 3, 2):                 # its first 4 words, else 3 or 2 of them, soon after the last shot
            if start is not None or len(want) < n_w:
                continue
            for j in range(pos, min(len(W) - n_w + 1, pos + 80)):
                if W[j:j + n_w] == want[:n_w]:
                    start, pos = words[j][0], j + 1
                    break
        if start is None:   # not found: in proportion, after the last shot
            start = max(shots[-1]["start"] + 0.8, end * i / n)
        shot = dict(json.loads(json.dumps(sh)), start=start)
        defs = board.get("items") or {}
        shot["items"] = [{"kind": "obj", "obj": it["id"], "x": it["x"], "y": it.get("y", 0), "z": it["z"], "acts": it.get("acts") or [],
                          "cars": (defs.get(it["id"]) or {}).get("cars", 0),
                          "many": 1 if any(x["id"] == sh.get("set") and x["type"] == "diagram" for x in board["sets"])
                          else (defs.get(it["id"]) or {}).get("many", 1),   # the explainer shows just one
                          "wobble": any(a.get("pose") in ("push", "hug") for a in sh.get("actors") or []),
                          **({"hold": it["hold"]} if it.get("hold") else {})}   # in someone's hand (a hand-made shot)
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
    texts = [" ".join(w[2] for w in words if s["start"] - 0.05 <= w[0] < s["end"] - 0.05) for s in shots]
    if not board.get("manual"):            # a hand-made storyboard is staged shot by shot already
        _stage(shots, board, texts)
        shots = _people_cuts(shots, {s["id"]: s["type"] for s in board["sets"]})
    talk = [[s["start"], s["end"], s["talk"]] for s in shots if s.get("talk")]
    for s in shots:
        s.pop("from", None)
        s.pop("talk", None)
    objs = {k: {"code": v["code"], "h": v["h"]} for k, v in (board.get("items") or {}).items() if v.get("code")}
    style = {}
    if os.path.isfile(STYLE_JSON):
        with open(STYLE_JSON, encoding="utf-8") as f:
            style = json.load(f)
    return {"width": width, "height": height, "sets": board["sets"], "cast": board["cast"], "shots": shots,
            "talk": talk, "objs": objs, "style": style, **({"extra": board["extra"]} if board.get("extra") else {}),
            **({"manual": True} if board.get("manual") else {})}, end


def snapshots(chrome, spec, times, dst, width=270):
    """One frame at each of `times` (seconds) in a grid image `dst` (the frames' look checked before a long render)."""
    import cv2
    import numpy as np
    from playwright.sync_api import sync_playwright
    W, H = int(spec.get("width") or 1080), int(spec.get("height") or 1920)
    tiles = []
    with sync_playwright() as pw:
        browser = _launch(pw, chrome)
        try:
            page = _engine_page(browser, W, H)
            page.evaluate("spec => s3dSetup(spec)", spec)
            grab = "t => { s3dFrame(t); return document.getElementById('c').toDataURL('image/jpeg', 0.9); }"
            # the frames before each time too, so the motion of the shot is the same as in a render
            for t in times:
                for f in range(max(0, int(t * FPS) - 3), int(t * FPS)):
                    page.evaluate("t => s3dFrame(t)", f / FPS)
                url = page.evaluate(grab, t)
                im = cv2.imdecode(np.frombuffer(base64.b64decode(url.split(",", 1)[1]), np.uint8), cv2.IMREAD_COLOR)
                im = cv2.resize(im, (width, int(width * H / W)))
                cv2.putText(im, f"{t:.1f}s", (6, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 255), 2)
                tiles.append(im)
        finally:
            browser.close()
    cols = 6
    while len(tiles) % cols:
        tiles.append(np.zeros_like(tiles[0]))
    cv2.imwrite(dst, np.vstack([np.hstack(tiles[i:i + cols]) for i in range(0, len(tiles), cols)]))
    return dst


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
LIB_VERSION = 3     # bump when the picking changes: models saved by an older picker are built again
# whole models: (file, words that name the object)
LIBRARY = [("clock", ("watch", "clock", "alarm clock")), ("phone", ("phone", "smartphone", "cellphone")),
           ("torpedo", ("torpedo",)), ("locomotive", ("locomotive", "train", "express")),
           ("vending", ("vending machine", "vending", "snack machine")), ("button", ("crosswalk", "crosswalk button")),
           ("elevator", ("elevator", "lift")),
           ("machine", ("machine", "recycler", "processor", "purifier", "filter unit", "reactor", "pump", "generator",
                        "boiler", "compressor", "sensor", "module", "drum", "dispenser", "unit")), ("panel", ("control panel", "button panel", "button housing", "button box", "door button", "close button",
                                "elevator button", "key switch", "switch box", "panel", "keypad"))]
# families drawn by a generator (library/gen/<file>.js) from a kind: (file, kind, words)
GEN = [("bag", "wallet", ("wallet",)), ("bag", "envelope", ("envelope",)),
       ("bag", "backpack", ("backpack", "rucksack")), ("bag", "handbag", ("handbag", "purse")),
       ("bag", "pouch", ("pouch", "drink pouch", "juice box")), ("bag", "pillow", ("pillow", "cushion")), ("bag", "sack", ("sack", "money bag", "moneybag", "bag")),
       ("ball", "bomb", ("bomb",)), ("ball", "globe", ("globe",)), ("ball", "egg", ("egg",)),
       ("ball", "apple", ("apple",)), ("ball", "orange", ("orange",)), ("ball", "melon", ("melon", "watermelon")),
       ("ball", "balloon", ("balloon",)), ("ball", "ball", ("ball", "orb", "snowball")),
       ("bar", "pipe", ("pipe",)), ("bar", "log", ("log",)), ("bar", "beam", ("beam", "girder")),
       ("bar", "plank", ("plank",)), ("bar", "rope", ("rope",)), ("bar", "chain", ("chain",)),
       ("bar", "ladder", ("ladder",)), ("bar", "fence", ("fence",)), ("bar", "pole", ("pole", "post", "stick")),
       ("bottle", "bottle", ("bottle",)), ("bottle", "can", ("can", "tin can", "soda can")),
       ("bottle", "mug", ("mug",)), ("bottle", "cup", ("cup", "coffee")), ("bottle", "glass", ("glass",)),
       ("bottle", "vase", ("vase",)), ("bottle", "pot", ("pot",)), ("bottle", "bucket", ("bucket",)),
       ("bottle", "jar", ("jar",)),
       ("box", "safe", ("safe",)), ("box", "cabinet", ("cabinet",)), ("box", "locker", ("locker",)),
       ("box", "fridge", ("fridge", "refrigerator")), ("box", "wardrobe", ("wardrobe",)), ("box", "chest", ("chest",)),
       ("box", "suitcase", ("suitcase", "luggage")), ("box", "parcel", ("parcel", "package")),
       ("box", "toolbox", ("toolbox",)), ("box", "crate", ("crate", "box")),
       ("device", "laptop", ("laptop",)), ("device", "radio", ("radio",)), ("device", "speaker", ("speaker",)),
       ("device", "camera", ("camera",)), ("device", "microphone", ("microphone", "mic")),
       ("device", "lamp", ("lamp",)), ("device", "fan", ("fan",)),
       ("device", "tv", ("tv", "television", "monitor", "computer", "screen")),
       ("disc", "plate", ("plate",)), ("disc", "record", ("record", "vinyl")), ("disc", "button", ("button",)),
       ("disc", "token", ("token",)), ("disc", "medal", ("medal",)), ("disc", "badge", ("badge",)),
       ("disc", "coin", ("coin",)),
       ("furniture", "chair", ("chair",)), ("furniture", "stool", ("stool",)), ("furniture", "bench", ("bench",)),
       ("furniture", "shelf", ("shelf", "bookshelf")), ("furniture", "bed", ("bed",)),
       ("furniture", "sofa", ("sofa", "couch")), ("furniture", "counter", ("counter",)),
       ("furniture", "desk", ("desk",)), ("furniture", "table", ("table",)),
       ("paper", "book", ("book",)), ("paper", "ticket", ("ticket",)), ("paper", "map", ("map",)),
       ("paper", "poster", ("poster",)), ("paper", "newspaper", ("newspaper",)),
       ("paper", "letter", ("letter", "note", "page", "paper")),
       ("plant", "pine", ("pine",)), ("plant", "palm", ("palm",)), ("plant", "bush", ("bush",)),
       ("plant", "flower", ("flower",)), ("plant", "cactus", ("cactus",)), ("plant", "tree", ("tree",)),
       ("rail", "rail", ("rail", "railway", "track")),
       ("sign", "billboard", ("billboard",)), ("sign", "road", ("road sign",)), ("sign", "placard", ("placard",)),
       ("sign", "banner", ("banner",)), ("sign", "plaque", ("plaque",)), ("sign", "sign", ("sign",)),
       ("tool", "key", ("key",)), ("tool", "hammer", ("hammer",)), ("tool", "wrench", ("wrench",)),
       ("tool", "shovel", ("shovel",)), ("tool", "knife", ("knife",)), ("tool", "sword", ("sword",)),
       ("tool", "magnifier", ("magnifier", "magnifying glass")), ("tool", "lantern", ("lantern",)),
       ("tool", "umbrella", ("umbrella",)), ("tool", "gun", ("gun", "pistol", "revolver")),
       ("vehicle", "cart", ("cart",)), ("vehicle", "wagon", ("wagon",)), ("vehicle", "carriage", ("carriage",)),
       ("vehicle", "bicycle", ("bicycle", "bike")), ("vehicle", "tractor", ("tractor",)), ("vehicle", "bus", ("bus",)),
       ("vehicle", "truck", ("truck", "lorry")), ("vehicle", "van", ("van",)), ("vehicle", "taxi", ("taxi",)),
       ("vehicle", "police", ("police car",)), ("vehicle", "car", ("car",))]
COLOURS = {"white": "#f3efe6", "black": "#2a2a2e", "red": "#c62828", "blue": "#2f5fa7", "green": "#3d7a3a",
           "yellow": "#f2c14e", "orange": "#e8772e", "brown": "#8a5530", "grey": "#8e9096", "gray": "#8e9096",
           "silver": "#c4c8ce", "steel": "#c4c8ce", "gold": "#d4a017", "golden": "#d4a017", "brass": "#c9a24a",
           "pink": "#e88aa8", "purple": "#7b4fa6", "wooden": "#8a5530"}
GENERIC_JS = os.path.join(LIBRARY_DIR, "generic.js")


def _choices():
    """(file, kind or None, word) for every word: whole models, then the generators' families."""
    return [(n, None, w) for n, words in LIBRARY for w in words] + [(f, k, w) for f, k, words in GEN for w in words]


def _find(text, last=False):
    """The model a text names: with last, the one named at the end (a noun phrase ends on its head noun: "a paper
    coffee cup" is a cup), else the first named; a longer name wins over a shorter one at the same place."""
    hits = []
    for f, k, w in _choices():
        for m in re.finditer(rf"\b{re.escape(w)}(?:e?s)?\b", text):
            hits.append((m.end() if last else -m.start(), len(w), f, k))
    return max(hits, key=lambda h: (h[0], h[1]))[2:] if hits else None


def _crate(iid):
    with open(GENERIC_JS, encoding="utf-8") as f:
        return f.read().replace("LABEL", json.dumps(iid.replace("_", " ").upper()[:14]))


def library_code(iid, item):
    """The three.js (kit) script for the item: the model its id names, else the head noun of its description
    (before "with ..."), else any word of it; a labelled crate when nothing fits. Returns (name, code)."""
    look = str(item.get("look") or "").lower()
    head = re.split(r"\b(?:with|that|which|showing|holding|on|in|under|behind|for)\b|[,.;:(]", look)[0]
    by_id, by_look = _find(re.sub(r"[_\-]", " ", iid.lower()), last=True), _find(head, last=True) or _find(look)
    pick = by_look if by_id and by_look and by_id[0] == by_look[0] and by_id[1] else by_id or by_look
    if not pick:
        return "generic", _crate(iid)
    f, k = pick
    if k is None:
        with open(os.path.join(LIBRARY_DIR, f + ".js"), encoding="utf-8") as fh:
            return f, fh.read()
    colours = [COLOURS[w] for w in re.findall(r"[a-z]+", head) if w in COLOURS]
    quoted = re.findall(r"[\"“]([^\"”]{1,16})[\"”]", str(item.get("look") or ""))
    params = {"kind": k, "look": look, "c": colours[0] if colours else None,
              "c2": colours[1] if len(colours) > 1 else None, "text": quoted[0].upper() if quoted else None}
    with open(os.path.join(LIBRARY_DIR, "gen", f + ".js"), encoding="utf-8") as fh:
        body = fh.read()
    return f"{f}:{k}", f"const P = {json.dumps(params)};\nconst O = o => Object.assign({{}}, o || {{}});\n{body}"


def _note_missing(path, iid, item):
    """Count an object the library has no model for (missing-objects.json, most wanted first): make those next."""
    try:
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        data = {}
    row = data.setdefault(iid, {"count": 0, "looks": []})
    row["count"] += 1
    look = str(item.get("look") or "")
    if look and look not in row["looks"]:
        row["looks"] = (row["looks"] + [look])[-5:]
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(dict(sorted(data.items(), key=lambda kv: -kv[1]["count"])), f, ensure_ascii=False, indent=1)
    except OSError:
        pass


def build_objects(board, _gemini_keys=None, chrome=None, log=lambda _m: None, missing_path=None):
    """Every item gets its model from the local three.js library (no Gemini): checked in Chrome when a Chrome is
    given; a model that fails becomes the labelled crate. Items left as crates are counted in missing_path."""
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
            log(f"3D object “{k}”: the library model “{name}” failed ({errors[k][:80]}), a crate instead")
            name, code = "generic", _crate(k)
        if name == "generic" and missing_path:
            _note_missing(missing_path, k, items[k])
        items[k]["code"] = code
        items[k]["lib"] = LIB_VERSION
        if name == "panel":
            items[k]["h"] = max(items[k]["h"], 0.45)
        elif name == "elevator":
            items[k]["h"] = max(items[k]["h"], 2.4)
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


def spell_words(words, script):
    """Whisper's word timings with the script's own words (its spelling, numbers and punctuation): heard words matched
    to written ones in order; n heard words for m written ones share their time evenly."""
    def norm(w):
        return re.sub(r"[^\w]", "", w.lower())
    import difflib
    sw = script.split()
    sm = difflib.SequenceMatcher(None, [norm(w[2]) for w in words], [norm(x) for x in sw], autojunk=False)
    out = []
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal" or (i2 - i1) == (j2 - j1):
            out += [(words[a][0], words[a][1], sw[b]) for a, b in zip(range(i1, i2), range(j1, j2))]
        elif i2 > i1 and j2 > j1:
            t0, t1 = words[i1][0], words[i2 - 1][1]
            n = j2 - j1
            out += [(t0 + (t1 - t0) * k / n, t0 + (t1 - t0) * (k + 1) / n, sw[b]) for k, b in enumerate(range(j1, j2))]
        elif j2 > j1 and out:                 # written words Whisper missed: squeezed after the last one
            out += [(out[-1][1], out[-1][1] + 0.12, sw[b]) for b in range(j1, j2)]
    return out or words


def load_package(text):
    """A script package written outside the app (JSON): title, script, voice, voiceStyle, musicPrompt and a
    hand-made storyboard (cast, sets, items with their 3D code, shots with cameras, the scene's own JS in "extra").
    Returns the package with board.manual set; ValueError says what is wrong."""
    text = (text or "").strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
    try:
        pkg = json.loads(text)
    except ValueError as ex:
        raise ValueError(f"Not valid JSON: {ex}")
    if not isinstance(pkg, dict) or not isinstance(pkg.get("board"), dict):
        raise ValueError("The package has no \"board\" (the storyboard).")
    if len(str(pkg.get("script") or "").split()) < 5:
        raise ValueError("The package has no \"script\" (the narration, word for word).")
    b = pkg["board"]
    sets, cast, items, shots = b.get("sets"), b.get("cast"), b.get("items") or {}, b.get("shots")
    if not isinstance(sets, list) or not sets or not all(isinstance(s, dict) and s.get("id") and s.get("type") for s in sets):
        raise ValueError("board.sets must be a list of places, each with an id and a type.")
    if not isinstance(cast, dict):
        raise ValueError("board.cast must be an object: name → look.")
    if not isinstance(items, dict):
        raise ValueError("board.items must be an object: id → {h, code}.")
    for iid, it in items.items():
        if not isinstance(it, dict) or not it.get("code") or not isinstance(it.get("h"), (int, float)):
            raise ValueError(f"Item “{iid}” needs its 3D \"code\" and its height \"h\".")
        it.setdefault("look", iid)
    if not isinstance(shots, list) or not shots:
        raise ValueError("board.shots is empty.")
    ids = {s["id"] for s in sets}
    for i, sh in enumerate(shots, 1):
        if not isinstance(sh, dict) or not str(sh.get("from") or "").strip():
            raise ValueError(f"Shot {i} needs \"from\" (the words it starts on).")
        if sh.get("set") not in ids:
            raise ValueError(f"Shot {i}: place “{sh.get('set')}” is not in board.sets.")
        if not isinstance(sh.get("cam"), dict):
            raise ValueError(f"Shot {i} needs its camera \"cam\" (p, l, fov).")
        for a in sh.get("actors") or []:
            if a.get("who") not in cast:
                raise ValueError(f"Shot {i}: “{a.get('who')}” is not in board.cast.")
        for it in sh.get("items") or []:
            if it.get("id") not in items:
                raise ValueError(f"Shot {i}: item “{it.get('id')}” is not in board.items.")
        sh.setdefault("view", "medium")
        sh.setdefault("focus", None)
        sh.setdefault("items", [])
        sh.setdefault("actors", [])
    if b.get("extra") is not None and not isinstance(b["extra"], str):
        raise ValueError("board.extra must be the scene's JavaScript as one string.")
    b["manual"] = True
    b["items"] = items
    return {"title": str(pkg.get("title") or "2D-3D").strip(), "script": str(pkg["script"]).strip(),
            "voice": str(pkg.get("voice") or "").strip(), "voiceStyle": str(pkg.get("voiceStyle") or "").strip(),
            "musicPrompt": str(pkg.get("musicPrompt") or "").strip(), "board": b}
