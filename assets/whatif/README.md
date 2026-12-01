# WhatIf script packages (the 2D-3D tab)

A WhatIf video is a ~60–80 s, 9:16 short. It is drawn as flat cut-out cartoons in SVG (most shots), with 1–3 action
shots rendered in Blender. Claude writes the whole story in chat as a **script package**. The user then pastes it into
the 2D-3D tab, or opens the `.json` file. The app voices the narration (AI Studio) and makes the music (Flow Music).
It times the words with Whisper and cuts each shot on its words. It renders the Blender shots and draws every frame in
a headless Chrome.

## Authoring: a folder, packed to JSON

```
story/
  meta.json      title, script, voice, voiceStyle, musicPrompt, shots, cards
  scenes.js      S.<scene> = (lt, t) => "<svg markup>"   one function per drawn shot
  blender/<scene>.py                                      one script per 3D shot (the file name is the scene)
```

```
python whatif.py pack  story/ story.json        # → the package the user pastes / opens
python whatif.py check story.json grid.jpg      # one frame per shot (narration timed at 0.33 s/word); LOOK at it
```

### meta.json

```json
{
  "title": "What If ...",
  "script": "the narration, word for word (200-230 words, over a minute)",
  "voice": "Mako",
  "voiceStyle": "how it reads",
  "musicPrompt": "Instrumental only, no vocals. ...",
  "shots": [["It's nine at", "storeWide"], ["A helicopter swings", "heliFly"]],
  "cards": {"jake": {"who": "jake", "pose": "cheer"}}
}
```

- `shots`: `[words, scene]`. Each shot starts on its words, which must appear in the script in order. 3–4 words is
  enough. Cut on sentence starts. Aim for 2.5–3.5 s per shot (≈ 25 shots for 75 s). Split long sentences.
- A scene is either drawn (`S.<scene>` in scenes.js) or a Blender shot (`blender/<scene>.py`).
- `cards`: the people the Blender shots stand on cards. The value is `{who, pose, extra}` (as in `P()` below).

## scenes.js: the drawn shots

Each scene returns SVG markup for a 1080×1920 frame. `lt` is seconds into the shot and `t` is seconds into the video.
Keep the bottom fifth clear (captions sit around y 1430). Every shot gets a slow push-in (which also drifts sideways). Hard cuts only. **Nobody stands still for a whole shot:** give each person on screen at least one `act` change or `move`. Examples: they walk in, turn, point, draw, throw up their hands, or step back.

```js
S.storeWide = (lt) => `<g transform="${pushIn(lt, 540, 1000, .04)}">${store()}
  ${P("you", "stand", 300, 1560, 1, { face: "happy" })}${P("jake", "hold", 560, 1600, 1.05)}</g>${vig(.7)}`;
```

### Kit (assets/whatif/kit.js) and cast (cast.js)

| Helper | What it does |
|---|---|
| `P(who, pose, x, y, scale, extra, flip)` | A person, feet at (x, y). About 700 px tall at scale 1 (1.2–1.4 for medium shots, 1.6–2.4 for close-ups). |
| **Motion (in `extra`)** | Every `P()` breathes, sways, glances and blinks on its own (`still: true` turns that off). `act: [[t, "pose" \| {...}], ...]` changes the pose over the shot (seconds into the shot; the limbs move smoothly between keys). `move: [[t, dx, dy], ...]` walks or runs along a path (px), with the legs and arms swinging. `talk: true` moves the mouth on the narration's words, or `talk: [from, to]` within the shot. |
| `person(look, pose)` | The raw drawing. `look`: a name from LOOKS, or `{skin, hair, hairStyle: short\|cap\|bun\|messy\|bald, cap, shirt, jacket, pants, shoes, body, zombie, glasses}` |
| LOOKS | `you`, `jake` (red cap, big), `mia` (bun, glasses, jacket), `z1` `z2` `z3` (zombies) |
| POSE | `stand talk point pointUp shrug scared cheer wave shamble hold holdBoth push run crouch paint noseHold` |
| pose extras | `face: neutral\|happy\|scared\|shock\|smug\|angry\|sad\|zombie\|sleepy`, `mouth: "talk"`, `blink`, `head`, `lean`, `armL/armR/foreL/foreR/legL/legR` (+ swings the limb out/up), `hold: "<svg>"` (in the right hand) |
| `pushIn(lt, cx, cy, k=.03, s0=1)` | A transform for the slow zoom. `s0` > 1 starts closer. |
| `pop(lt, t0, svg, cx, cy)` | The svg pops in (springy) at t0. |
| `pow(lt, t0, "BAM!", x, y, color)` | A comic sound word. |
| `tag(x, y, "DAY 3")` | The day/time card (top left: `tag(70, 140, ...)`). |
| `nameTag(x, y, "MIA", ax, ay)` | A name with a hand-drawn arrow to (ax, ay). |
| `bubble(x, y, w, ["line 1", "line 2"], tx, ty)` | A speech bubble with its tail to (tx, ty). |
| `shake(lt, a, b, amp)` | A camera-shake transform between a and b. |
| `vig(o)`, `dark(o)` | Vignette; a darkening layer (night, power cut). |
| `blink(lt, [times])`, `talking(lt, a, b)` | Eye blinks; mouth flaps between a and b. |
| `rng(seed)`, `ease`, `easeOut`, `back`, `clamp` | Utilities. |
| Sets | `store({seed, sign, empty, lightsOff})` supermarket aisle; `storefront(lt, {outside, locked, crack})` glass front at night; `horde(lt, n, {scale, seed, turn})` zombies at the glass; `city(lt)` rooftop over a night city; `heli(x, y, s, lt, light)`; `cart(x, y, s)`; `can(x, y, color)`; `shelfWall(...)` |

| General places | `sky(lt, {time: day\|dawn\|sunset\|night\|storm\|noon, sun, moon, clouds})`; `land(lt, {time, terrain: desert\|canyon\|snow\|grass\|beach\|city\|dirt\|sea, far: mesas\|dunes\|mountains\|hills\|city\|none, horizon})`; `room(lt, {wall, floor: wood\|tile\|carpet\|stone, window: day\|night\|sunset, lamp, planks})`; `waves(lt, y)` |
| Inserts | `poster(lt, {title, name, reward, who, stamp, stampAt})`; `paper(lt, {name, head: [..], who, sub})`; `mapCard(lt, {title, marks: [[x, y, label, red]], path: [[x, y]..], water})`; `chapter(lt, "II", "Title")`; `close(who, pose, extra, lt, bg)` (a face close-up) |
| Props | `campfire(lt, x, y, k)`, `tent`, `palm`, `cactus`, `crate`, `moneyBag`, `goldBar`, `trainSide(lt, x, y, s, {cars})`, `rails(y)`, `ship(lt, x, y, s, {flag, sails})`, `oldCar(lt, x, y, s, color, {spin})`, `circusTent`, `cannon(x, y, s, angle)`, `filmCam`, `label(x, y, text, size)`; effects `speedLines(lt)`, `flash(lt, at)`, `rain(lt)`, `snowfall(lt, n, wind)` |
| Looks extras | `hat: cowboy\|tricorn\|bandana\|flatcap\|fedora\|beret\|tophat\|helmet\|captain\|chef\|crown` (+ `hatColor`), `beard: full\|stubble\|mustache\|goatee`, `hairStyle: long`, `kid: true, headScale: 1.45`, `dress`, `coatLong`. Poses also: `aim handsUp think sit fall sneak` |

New places go in the story's scenes.js as functions, like the sets above. If one proves reusable, move it to kit.js.

## blender/<scene>.py: the 3D shots

Use these for the action beats only: a chase, a fly-over, a crash, the camera moving through space. Before the script
runs, the runner sets up an empty Eevee 9:16 scene. Render scale is 0.5 (≈2.4 s a frame on this PC: a 5 s shot ≈ 6 min). Ink lines are added after.

Names you can use: `FRAMES`, `FPS`, `CARDS`, `bpy`, `math`, `random`, and from bkit.py:

| Helper | What it does |
|---|---|
| `fog(color, near, far)` | Distance fade. Call it first. |
| `sky(bottom, top, mid, strength)` | Gradient sky. |
| `sun(energy, pitch, yaw, color)` | Sun light. |
| `lamp(loc, color, energy)` | Point light. |
| `ground(color, size)`, `box(color, loc, size, rot, parent, glow)`, `cyl(color, loc, r, h, ...)`, `ball(color, loc, r, ...)`, `cone(...)` | Toon-shaded primitives. Z is up, in metres. `glow` makes an emissive part (windows, lamps). |
| `group(name, loc)` | An empty to parent moving parts to. |
| `card(name, loc, height)` | A person from `cards`, standing at loc and facing the camera. |
| `cam, tgt = camera(lens)` | Camera plus look-at target. Call it after the cards. |
| `key(obj, f, loc, rot)` | Keyframe. Loop `for f in range(1, FRAMES + 1)`. |
| `shake(t, amp)` | Handheld wobble. |
| `flipbook(names, loc, height, parent)`, `show(book, f, i)`, `move_book(book, f, loc)` | One person as several drawings (e.g. two stepping poses), switched per frame; place by the feet. |
| Builders | `mesas()`, `dunes()`, `ice_field()`, `ocean()`, `rails()`, `train(cars)`, `car(color, old)`, `sailing_ship()`, `city_blocks()`, `big_top(loc)`: each returns a group to key along +x. |

The shot is exactly as long as its words in the narration (the app passes FRAMES). Write the motion in terms of
`u = (f - 1) / (FRAMES - 1)`. Example: `story/blender/heliFly.py` in the supermarket package.

## Story format (what the user wants)

What If survival fiction: **you + Jake (dumb, funny) + Mia (smart)** stuck somewhere, told as a timeline ("Day one…",
"Hour four…"). The danger rises, one or two real survival facts are woven in, and it ends on a comic or creepy twist.
200–230 words. Voice Mako, a fast tense reading style, and a Flow Music prompt per story.
