---
name: whatif-package
description: Write WhatIf script packages for the app's 2D-3D tab. A package is a short "theory / investigation" story (how were the pyramids built? what is inside Area 51?) drawn as flat cut-out cartoons in SVG, every shot in 2D. Use this whenever the user asks for 2D-3D scripts, What If stories, or a package to paste into the app.
---

# Writing a WhatIf script package

The user pastes the package into the app's 2D-3D tab (or opens the .json file) and renders. The app does the voice,
music, timing and drawing. Your job is the story, the drawings and the shot list, checked before you send.

Read `assets/whatif/README.md` (the format and the kit), then copy `assets/whatif/examples/supermarket/`. It is a
complete package: meta.json and scenes.js.

## Steps

1. **Story:** a theory / investigation story told to the viewer, with no main character (user, 2026-12-08: Finn
   is gone). A mystery people argue about: how the pyramids were built, what Area 51 hides, the Bermuda Triangle,
   Stonehenge, the Mary Celeste, the Wow! signal, the Nazca lines, Atlantis… Shape:
   - **Hook** (first sentence, ≤ 12 words): the mystery as a stake or a shocking number ("2.3 million stone
     blocks. No wheels. No iron tools.").
   - **The case:** what is known, quickly, in "you" / storyteller voice ("Here's what we know.").
   - **Three theories, each wilder than the last:** what supports it and its weak spot.
   - **Twist:** a new find, a leaked claim or the strangest theory saved for last.
   - **Last line:** asks which theory viewers believe ("Which one do you believe?").
   Rumours, legends and unproven claims are fine (user, 2026-12-08): say them as "some say…", "one theory…",
   "a former worker claimed…"; no need to verify every claim. 200–230 words, so it runs over a minute. Use voice
   Mako, a fast tense reading style, and a Flow Music prompt ("Instrumental only, no vocals. …").
2. **3D sets (user, 2026-12-08: visuals like the HazesClips Shorts):** write `plates` in meta.json, about 12–15
   Flow prompts for the places (empty, no people, no text; see README "3D sets"), and build most shots with
   `set3d(lt, "<set>", "<camera>", people)`. Inserts (evidence board, newspaper, map, theory cards) may stay 2D.
   Draw the sets yourself with `whatif.py plates` (ask the user first: it opens Chrome Portable), check the grid with
   the plates folder, and copy the drawn sets into `Downloads\shortsD-3D\<title>\plates` so Render reuses them.
3. **Shot list:** cut on sentence starts, about one shot per 2.5–3.5 s (≈25 shots). Draw the people and props in 2D (on the 3D sets), the
   action beats too (no Blender: the user found the 3D shots ugly, 2026-12-01). Draw the theory, not a hero: the
   place itself, cutaways and diagrams (`flowArrow`, `infoBadge`), an evidence board with red string, maps, "TOP
   SECRET" files, workers hauling blocks, soldiers at a gate, a UFO in the sky. People are extras for this story
   only (declare new looks in meta.json `characters`). Make it move: the set sliding past, people running across,
   `speedLines`, `shake`, a fast push-in.
4. **Work folder:** `<scratchpad>/<story>/` holding meta.json and scenes.js. Reuse the kit's sets.
   Write the new places as functions in scenes.js. Keep the bottom fifth of the frame clear for captions.
5. **Pack and check:**
   ```
   .venv\Scripts\python.exe whatif.py pack <folder> <folder>.json
   .venv\Scripts\python.exe whatif.py check <folder>.json <grid.jpg>
   ```
   Look at the grid. Check that every shot reads at phone size, people are not cut off, nothing is too dark, and the faces
   fit the beat. Fix it and check again.
6. **Deliver:** save the .json next to the other packages
   (`Downloads\shorts\2D-3D\What If packages\`). Publish a copy page whose Copy button copies the whole JSON. Tell the
   user to paste it in the 2D-3D tab, pick music, and Render.

## Things that went wrong before

- **Slow openings (TikTok analytics, 2026-12-07):** views were 99% For You, but most viewers left at 0:01. The
  videos opened on scene-setting ("Sunday barbecue…", "It's nine at night…"). The first sentence must state the
  stake in ≤ 12 words ("Nobody can explain how they lifted these stones."). The first shot `flash0` is a
  flash-forward of the story's biggest moment with the premise in big letters on a dark top band:
  `S.flash0 = (lt, t) => S.<bigScene>(lt + 1.2, t) + `<rect width="1080" height="470" fill="#140d12" opacity=".9"/>` + pop(lt, .05, label(540, 250, "LINE 1", 104, "#ffd34d", -3) + label(540, 380, "LINE 2", 104, "#fff", -3), 540, 310)`.
  The scene-setting opening comes after it.
- **Too tame, no comments (user, 2026-12-07):** every story needs comment bait: theories that split people, one
  bold "hot take" near the end, and a last line that asks viewers to pick a side.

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
