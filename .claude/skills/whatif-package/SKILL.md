---
name: whatif-package
description: Write WhatIf script packages for the app's 2D-3D tab. A package is a fictional "What If" survival story drawn as flat cut-out cartoons in SVG, every shot in 2D. Use this whenever the user asks for 2D-3D scripts, What If stories, or a package to paste into the app.
---

# Writing a WhatIf script package

The user pastes the package into the app's 2D-3D tab (or opens the .json file) and renders. The app does the voice,
music, timing and drawing. Your job is the story, the drawings and the shot list, checked before you send.

Read `assets/whatif/README.md` (the format and the kit), then copy `assets/whatif/examples/supermarket/`. It is a
complete package: meta.json and scenes.js.

## Steps

1. **Story:** a What If where you, Jake (dumb, funny) and Mia (smart) are stuck somewhere. Tell it as a timeline ("Day
   one…", "Hour four…"). The danger rises, one or two real survival facts are woven in (check them first), and it ends
   on a twist. 200–230 words, so it runs over a minute. Use voice Mako, a fast tense reading style, and a Flow Music
   prompt ("Instrumental only, no vocals. …").
2. **Shot list:** cut on sentence starts, about one shot per 2.5–3.5 s (≈25 shots). Draw every shot in 2D, the
   action beats too (no Blender: the user found the 3D shots ugly, 2026-12-01). Make them move: the set sliding past,
   people running across, `speedLines`, `shake`, a fast push-in.
3. **Work folder:** `<scratchpad>/<story>/` holding meta.json and scenes.js. Reuse the kit's sets.
   Write the new places as functions in scenes.js. Keep the bottom fifth of the frame clear for captions.
4. **Pack and check:**
   ```
   .venv\Scripts\python.exe whatif.py pack <folder> <folder>.json
   .venv\Scripts\python.exe whatif.py check <folder>.json <grid.jpg>
   ```
   Look at the grid. Check that every shot reads at phone size, people are not cut off, nothing is too dark, and the faces
   fit the beat. Fix it and check again.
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
  - A frozen run pose sliding sideways reads as flying: alternate two stepping poses, or use `move` with the run pose
    so the legs swing.
- In bash, write patch scripts to files with the Write tool. Inline heredocs with quotes and backticks break.
