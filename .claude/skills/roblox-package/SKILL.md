---
name: roblox-package
description: Write Roblox script packages for the app's Roblox tab: short "In this town…" fictional stories acted by blocky characters in a 3D town (kit in assets/roblox). Use whenever the user asks for In this town stories, Roblox-style scripts, or a package to paste into the Roblox tab.
---

# Writing a Roblox script package

The user pastes the package into the app's Roblox tab, or opens its .json file, and renders it. The app does the
voice (AI Studio), the music, the timing and the drawing. Your job is the story, the cast and the shot list. Check
them before you send.

Read `assets/roblox/README.md` first. It covers the format and every set, camera, act, face, look and prop name.

## Story

- **Setting (user, 2026-12-18):** fantasy towns like the reference videos, a different city per story (floating houses, clock city, under the sea, snow globe, giant's garden, dragon, train, ice, mirror lake, robot city; see the README). Told in first person ("I", "my mom"). Open and close on the city's own aerial and drone shots, not `town`.
- **Opening:** the first sentence starts with "In this town," and states a strange rule ("every lie you tell turns
  your shirt green").
- **Shape:** the rule, then how people live with it, then one hero who breaks or uses it, then a twist.
- **Second half (user, 2026-12-16: the first ten had weak second halves):** around the middle, the hero finds a
  secret that flips the rule (who is really behind it, or why it exists). Then a payoff, then one funny last
  sting before the question ("That one wasn't me.").
- **Ending:** the last line asks the viewer something ("Would you…?").
- **Length:** over 1 minute (user, 2026-12-16): 200–220 words. The AI Studio voice reads about 2.8 words a second, so 133 words came out at only 47 s. The `check` estimate runs long (about 87 s for 210 words).
- **Content:** fictional, playful, safe for kids. No real brands, and no Roblox names or logos.
- **Voice:** Mako, with a fast, playful reading style.
- **Music:** a Flow Music prompt that starts with "Instrumental only, no vocals."

## Shot list

- Cut about every 2.5–3.5 s, roughly 26–30 shots. Each `cue` is the shot's first words, exactly as in the script.
- Open with `town` and an aerial camera, and close with `town` and a drone camera.
- Vary the cameras. Do not use the same one twice in a row: mix close, zoom, low, ots, orbit, crane and dutch.
- Act out the verb in each sentence (laughs → laugh, runs → run or chase, gives → give with a hand prop).
- To show a change of clothes, add a second cast entry with the same look and a different shirt (Mayor and
  MayorGreen, for example).
- **Match every line (user, 2026-12-16: every video looked like the same house and street, and night lines were drawn in
  daylight):** pick the place the line names (school → school, "edge of town" → farm, "behind the shop" → downtown,
  basement → basement), set `time` on night or morning shots, `weather` for rain or snow, and add the objects the line
  mentions (truck, machine, door, snow globe, statue, cake, table, screen). Spread a story over many places, and give
  street, house and road shots different `spot` numbers so the houses change.
- **Build what is missing (user, 2026-12-17: a market with empty shelves stood in for every shop, and the picture did
  not match the voice):** never stand in an object or place the kit does not have with a near one. If a line needs a
  thing the kit lacks (a dog, a clock showing 3:00, jail bars, a flooded street, a judge), add it to `kit.js` and
  `roblox.py` first, check it in a test grid, then use it. Split a list line ("Clowns. Fireworks. A parade.") into one
  shot per item.
- Use rooms for indoor beats (office, bedroom, living, classroom, bank, shop). Use street, house and road for
  outdoor beats. Use crime for police scenes.

## Check and deliver

```
.venv\Scripts\python.exe roblox.py check <package.json> <grid.jpg>
```

Look at the grid. Check that every shot shows the people it should, that nobody is cut off or hidden behind a wall,
and that the faces fit the beat. Fix the package and check again.

Save the packages to `Downloads\shorts\Roblox packages\`.
