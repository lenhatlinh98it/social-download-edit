---
name: whatif-package
description: Write WhatIf script packages for the app's 2D-3D tab. A package is a fictional "What If" survival story drawn as flat cut-out cartoons in SVG, with 1–3 Blender action shots. Use this whenever the user asks for 2D-3D scripts, What If stories, or a package to paste into the app.
---

# Writing a WhatIf script package

The user pastes the package into the app's 2D-3D tab (or opens the .json file) and renders. The app does the voice,
music, timing, Blender and drawing. Your job is the story, the drawings and the shot list, checked before you send.

Read `assets/whatif/README.md` (the format and the kit), then copy `assets/whatif/examples/supermarket/`. It is a
complete package: meta.json, scenes.js, and blender/heliFly.py.

## Steps

1. **Story:** a What If where you, Jake (dumb, funny) and Mia (smart) are stuck somewhere. Tell it as a timeline ("Day
   one…", "Hour four…"). The danger rises, one or two real survival facts are woven in (check them first), and it ends
   on a twist. 200–230 words, so it runs over a minute. Use voice Mako, a fast tense reading style, and a Flow Music
   prompt ("Instrumental only, no vocals. …").
2. **Shot list:** cut on sentence starts, about one shot per 2.5–3.5 s (≈25 shots). Pick 1–3 action beats for Blender:
   a fly-over, a chase, a collapse, or a camera rushing through a place. Draw everything else.
3. **Work folder:** `<scratchpad>/<story>/` holding meta.json, scenes.js and blender/*.py. Reuse the kit's sets.
   Write the new places as functions in scenes.js. Keep the bottom fifth of the frame clear for captions.
4. **Pack and check:**
   ```
   .venv\Scripts\python.exe whatif.py pack <folder> <folder>.json
   .venv\Scripts\python.exe whatif.py check <folder>.json <grid.jpg>
   ```
   Look at the grid. Check that every shot reads at phone size, people are not cut off, nothing is too dark, the faces
   fit the beat, and the Blender frame shows the people and the action. Fix it and check again.
5. **Deliver:** save the .json next to the other packages
   (`Downloads\shorts\2D-3D\What If packages\`). Publish a copy page whose Copy button copies the whole JSON. Tell the
   user to paste it in the 2D-3D tab, pick music, and Render.

## Things that went wrong before

- Static characters (the user's main complaint, 2026-12-01): every person in every shot needs an `act` (a pose change) or a `move` (walking in or out, stepping closer). Look for the verb in the narration and act it out: "catches you" → walks in and aims; "laughs" → leans back; "tosses the key" → throws, then turns and walks away.

- Arms: `+` swings a limb out and up on both sides. Zombies reach with `shamble` (both arms to one side), or with
  arms up (150) against glass.
- Night scenes: keep `dark()` at 0.15–0.45 over places with zombies or people in them, or the figures disappear.
- People must stand ON things (user, 2026-12-01: the train robber "looked like flying"):
  - In 2D, never draw a big person floating over a small vehicle. Either a close shot of them standing on the roof
    or deck, or a wide shot at matching scale.
  - A person on a moving vehicle in 3D: parent the card to the vehicle and put the feet on its top (`move_book`;
    card height ≈ 1.8–2.7 m). A frozen run pose sliding sideways reads as flying: use `flipbook` with two stepping
    drawings (legs ±12–16°, no lean) and `show(book, f, int(t*8) % 2)`. A runner works best coming toward the camera.
  - A chase wide shot: frame it like the prototype, with the camera alongside at about 14–17 m (lens 26) and a
    little slower than the vehicle.
- Blender: put the cards within about ±1.2 m of the camera's x. Camera at about 5–7 m and lens 20–24. Aim the target
  so the people sit in the lower third.
- In bash, write patch scripts to files with the Write tool. Inline heredocs with quotes and backticks break.
