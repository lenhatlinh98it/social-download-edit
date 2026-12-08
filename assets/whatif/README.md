# WhatIf script packages (the 2D-3D tab)

A WhatIf video is a ~60–80 s, 9:16 short. Every shot is drawn as flat cut-out cartoons in SVG (no 3D: the
Blender shots were dropped on 2026-12-01 because they looked worse than the 2D ones). Claude writes the whole story in chat as a **script package**. The user then pastes it into
the 2D-3D tab, or opens the `.json` file. The app voices the narration (AI Studio) and makes the music (Flow Music).
It times the words with Whisper and cuts each shot on its words. It draws every frame in a headless Chrome.

## Authoring: a folder, packed to JSON

```
story/
  meta.json      title, script, voice, voiceStyle, musicPrompt, shots
  scenes.js      S.<scene> = (lt, t) => "<svg markup>"   one function per shot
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
  "characters": {
    "tom": {"name": "Old Tom", "about": "a grumpy old park ranger", "skin": "#e0a87e", "hair": "#d8d8d8",
            "hairStyle": "bald", "beard": "full", "jacket": "#3a4a2a", "hat": "flatcap", "body": 1.15}
  }
}
```

- `characters`: the story's own cast. Each key is the name used in `P("tom", ...)`; the value is a look (the keys
  of `person(look)`, see below) plus `name` and `about` (who they are, for the reader of the package). They are
  added to LOOKS for this story only.

- `shots`: `[words, scene]`. Each shot starts on its words, which must appear in the script in order. 3–4 words is
  enough. Cut on sentence starts. Aim for 2.5–3.5 s per shot (≈ 25 shots for 75 s). Split long sentences.
- Every scene is drawn in scenes.js (`S.<scene>`). Action beats (a chase, a fly-over, a crash) are 2D too: move the
  set and the people across the frame, add `speedLines`, `shake`, a fast push-in.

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
| LOOKS | built in: `you`, `jake` (red cap, big), `mia` (bun, glasses, jacket), `z1` `z2` `z3` (zombies); plus the package's `characters` |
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
| Effects (weather) | `rain(lt, n, {wind, ground, gloom})` (ground: splashes on that y), `snowfall`, `lightning(lt, at, {x, y})` (bolt + double flash), `wind(lt, {y0, y1, n, dir})` (gust streaks), `leaves(lt, {n, dir})` |
| Effects (fire, smoke) | `fire(lt, x, y, k)` (flames + glow + sparks, on anything), `torch(lt, x, y)`, `embers(lt, x, y)`, `smoke(lt, x, y, {rise, wind, size, start})` (a rising plume), `fog(lt, k, {x, y, w, h, d})` (smoke filling a room; animate k), `breath(lt, x, y, {dir, size})` (cold) |
| Effects (water) | `drips(lt, [xs], y0, y1)` (drops with splashes), `puddle(lt, x, y, w, k)` (ripples; k grows it), `stream(lt, [[x, y]..], {w, t0, dur})` (running water with flowing chevrons) |
| Light | `glow(lt, x, y, r, {col, op})` (flickering light), `darkness(o, [[x, y, r]..])` (a dark room with lit holes around fires, torches, windows) |
| Explainers | `flowArrow(lt, [[x, y]..], {t0, dur, col})` (a dashed arrow drawing itself: air, smoke, water paths), `infoBadge(lt, t0, x, y, "TITLE", "one line why")` |
| Looks extras | `hat: cowboy\|tricorn\|bandana\|flatcap\|fedora\|beret\|tophat\|helmet\|captain\|chef\|crown` (+ `hatColor`), `beard: full\|stubble\|mustache\|goatee`, `hairStyle: long`, `kid: true, headScale: 1.45`, `dress`, `coatLong`. Poses also: `aim handsUp think sit fall sneak` |

New places go in the story's scenes.js as functions, like the sets above. If one proves reusable, move it to kit.js.

## 3D sets (plates), since 2026-12-08

The look the user wants (like the HazesClips Shorts): **3D-rendered places with the flat 2D people standing in them**.
The package's `plates` maps a set name to a Flow prompt: the place only, empty (the app adds the style: stylised 3D game
render, no people, no text, open ground in the lower middle). At Render the app draws missing sets in Flow (9:16) into
the project's `plates` folder and reuses them while the prompt stays the same. `whatif.py plates <json> <folder>` draws
them from the command line; `whatif.py check <json> <grid.jpg> <folder>` shows them in the grid (grey placeholders without).

| Helper | What it does |
|---|---|
| `set3d(lt, name, cam, inner, {dur})` | The set with a camera move; `inner` (people, props) moves with it. Cameras: `push pull panL panR rise drop orbit orbitL crash hold`, or `[[cx, cy, zoom], [cx, cy, zoom]]`. |
| `cam(lt, c, dur)`, `plate(name)` | The camera transform and the bare picture, for your own layering. |
| `shadow(x, y, w)` | A soft contact shadow under feet on a set. |

Keep people small enough for the place (scale 0.7–1.0 on wide sets, feet around y 1600). Put text on signs, files and
cards as 2D overlays (Flow's lettering is unreliable). One set can serve several shots with different cameras; about
12–15 sets per video.

## Characters

No main character since 2026-12-08 (Finn and his look `LOOKS.finn` stay in cast.js for old packages, but new
stories do not use him). People in a story are extras drawn for it (workers, soldiers, scientists, a pilot),
declared in the package `characters`. Detail options any look can use: `hairStyle: "swoop"`, `iris` (detailed
eyes), `blush`, `freckles`, `scar`, `gear` (jacket zip/collar/pocket/cuffs/patches, cargo pockets, knee patches),
`hood`, `scarf`, `backpack` (+ `mat`), `belt`, `watch`, `boots`.

## Story format (what the user wants)

Since 2026-12-08: **theory / investigation stories** told to the viewer, no main character. A mystery people argue
about (how the pyramids were built, what Area 51 hides, the Bermuda Triangle…): the known facts, three theories each
wilder than the last, a twist, and a last line asking which theory viewers believe. Rumours and unproven claims are
fine, said as theories ("some say…"). **Hook first:** the first sentence states the mystery in ≤ 12 words and the
first shot (`flash0`) flashes forward to the most striking image with the premise in big letters. Viewers left at
0:01 when the videos opened on scene-setting (TikTok analytics, 2026-12-07). 200–230 words. Voice Mako, a fast tense
reading style, and a Flow Music prompt per story.
