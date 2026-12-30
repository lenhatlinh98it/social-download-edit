---
name: cast-package
description: Write Cast script packages for the app's Cast tab - long 16:9 "classic film cast then and now" videos (channel Reel Then & Now). Use this whenever the user gives a film title or actor names for a cast video, or asks for a Cast package to paste into the app.
---

# Writing a Cast script package

The user gives a film (or actors). You write the whole package: the facts, the narration, and what every part of
the narration must show. The user pastes it into the app's Cast tab (or opens the .json file). The app then finds
photos (Wikimedia Commons) and clips (YouTube), narrates in AI Studio, and shows the plan for review. The format is
checked by `load_package` and `_visuals` in `cast.py`; read them if anything below is unclear.

## Steps

1. **Facts.** Check every fact on Wikipedia/Wikidata before writing it: birth date, roles, awards, marriages,
   death. Write nothing you could not check. Get each actor's `born` year: their age in the film and the age filter
   need it.
2. **Narration** (`script`), English, in paragraphs separated by a blank line:
   - A hook paragraph, about 15–20 s (~50–60 words) (user, 2026-12-17: only 48% of viewers were still watching
     at 0:30, and new videos stopped getting impressions). No date, no "stories the film never told" or other
     set-up line:
     - Sentence 1 (≤ 12 words) is the biggest then/now shock and names the film, e.g. "Forty years after Top
       Gun, one of its stars can no longer speak."
     - Then two more unnamed secrets, one short sentence each.
     - Close on an open loop that keeps people watching: "And the last one, nobody saw coming." That secret
       belongs to an actor told in the second half of the video.
     - Each secret's visual shows the actor it is about (`who`), so the faces appear from the first second.
   - **About 9 actors** (user, 2026-12-29: videos cut to 7–8 min; before that 10–12, since 7 felt like too few
     characters): the leads and the supporting roles viewers remember. One paragraph per actor, about 100–120
     words (40–45 s).
   - **Each actor's story starts in the film's year, not at birth** (user, 2026-12-14: Home Alone (1990) starts
     everyone in 1990; childhood-to-adult stories were too long). No birthplace, no childhood, no school, no early
     career before the film. Give their age in the film instead ("Joe Pesci was 47 when he played Harry"). A fact
     from before the film only when the film itself turns on it, in one clause (a near miss for the role, an Oscar
     won the same year).
   - **Open on a teaser, not a date** (user, 2026-12-09: paragraphs that all start the same read like a
     mass-produced template). The first sentence is the most surprising fact of that actor's story after the film,
     taken from later in the same paragraph (a prison sentence, an Oscar, a six-day marriage, a 23-hour shoot), then
     "<Name> played <role>, …" with their age then. Vary the kind of teaser: a number, a contrast, a then/now, a
     question. Then what the film did for them, the career after it, setbacks, marriages, death or life now. End
     with a line contrasting the film with the actor's life.
   - Two kinds of film (user, 2026-12-09; channel: Hollywood legends, classic 70s–90s films and TV, "every star
     has a story"). **Classic / legends** (Forbidden Planet, Grease, Home Alone): nostalgic, what happened to them
     after the film, the legends we lost. **Recent films with mid-career or young stars** (The Avengers): still then
     and now, told as the road to the top: the steps, setbacks and breaks that took each actor from unknown to where
     they are today.
   - Partway through, a short paragraph asking viewers to comment and subscribe.
   - Length: 7–8 min for a full video, about 1,050–1,200 words (user, 2026-12-29; earlier 10–12 min).
3. **Visuals.** This is the user's rule: the picture must match the words exactly. Photos are from the film's
   year onwards (no childhood photos: the story starts at the film). A part about the actor in the years after the
   film shows them then; old age shows them old; family shows them with the spouse or child; an award shows the
   award; a named film shows that film. Write one visual per sentence, or per group of sentences that show the same
   thing. `from` is the first words of the part, copied exactly from the script and in order.
   - The card visual (`card: true`) starts on the teaser sentence, so the name card shows while the teaser plays.
   - `{"show": "film", "who": name}`: a scene of this film with the actor in it. Leave out `who` for a scene
     with none of the cast, as in the hook and the comments ask.
   - `{"show": "clip", "film": "Airplane", "who": name}`: another film. Its `name` must be in that actor's
     `films`, together with a YouTube `query` (usually "<Title> <year> trailer").
   - `{"show": "photo", "who": name, ...}`: a photo of the actor. Add filters as the words need them:
     - `age: [from, to]` (needs `born`) or `years: [from, to]`: when the photo was taken. A photo with no known date
       never passes this filter.
     - `search`: a Commons search for that moment ("Walter Pidgeon wife", "Anne Francis Emmy").
     - `people: 2`: the photo must show at least two people ("with his wife").
   - `{"show": "thenNow", "who": name}`: the end of every actor's part (their closing line). The app puts a still of
     them in this film beside their latest photo, labelled THEN and NOW, or DIED (year) when the cast entry has
     `died`. Give every actor who has died a `died` year.
   - `card: true` goes on the first visual of each actor's part, so the name card shows there.
   - `note`: what the picture must show, in words. The user checks the plan against it.
   - Mix the parts so viewers don't get bored: after the hook, don't write long runs of one kind. The app plays
     film for about 30% of the time (never more than 40%), in clips that follow the sentences (2.5–8 s), at most 3 in a row. Other film parts
     become stills of that scene. Photos can only come from photo visuals, so put a film or clip visual among every
     3 or so photo parts. The hook (before the first `card`, at most the first ~30 s) is all film, in clips of any length; the
     first picture after it is a still or photo. Keep the hook paragraph 15–20 s.
   - **Check what photos exist first**, for every actor:
     `.venv\Scripts\python.exe -c "import app, cast; print(cast.photo_years('<name>', app.tmdb_key()))"`. It lists the
     years of their Commons photos and TMDB stills (0 = no date) and the undated TMDB portraits. Ask a photo part only
     for years that exist. Where a stretch of life has no photo, show a film or clip of those years instead if the
     words allow it; otherwise keep the photo part, and it will be the one gap the user fills.
   - **Give every moment `years`**, also the ones with a `search` ("with his wife": the years of that marriage). When
     no photo shows the moment, the app takes a photo of the actor from those years (±3) and marks it yellow for
     the user to check.
   Do not loosen a filter to fill a gap. A part with no matching picture is marked red in the app (one red piece
   per part, however long), and the user fills it: drop a file or a picture from the browser on it, or click Google
   Images.
4. **Sources.** Give `filmClips`: 4–6 YouTube searches for scenes of the film ("<Film> <year> <scene> scene"). Give
   each actor's `clips`: searches for their scenes in the film. For a film's `query`, a trailer is fine; for a TV
   show or a film with no trailer online, search a scene with the actor ("Honey West 1965 Anne Francis episode
   scene"). Never "opening" or "theme": title sequences are fast cuts under credits, and nothing in them is usable. Give `commons`: the film's trailer on Commons, if
   there is one ("File:… trailer.webm").
   **Short.** Give `short`: `{"hook": "<one spoken sentence>", "cast": ["<name>", …]}`. The Short button makes a
   ~35 s vertical "then & now" reveal: the hook spoken in 2–3 s while the thumbnail pans past (so viewers see at once
   which film it is; no flash, user 2026-12-11), then each actor's film picture with their age and the film's year,
   a sliced wipe, and today's picture with their age now and this year (or "RIP <year>"). The pictures are the plan's
   THEN | NOW ending, the ages come from `born` / `died`.
   - `hook`: ≤ 10 words, spoken in 2–3 s, e.g. "This is the Home Alone cast, 36 years later!" Left out, the app
     says "This is the <film> cast, <n> years later!".
   - `cast`: the order of the reveal (names as in `cast`). Open on a famous face, keep the star for last. Left out,
     the cast list is used with its first name moved to the end.
   - Optional `ages`: `{"<name>": [<age at the film's release>, <age now or at death>]}` from the exact birthdays,
     for every actor whose age by years alone (year − born) is one off.
   - Optional `picture`: a file the hook pans across. Left out, the app uses the video's thumbnail ("…thumbnail…"
     in the project folder, else "<film> - thumbnail.jpg" beside the packages), else a wide scene of the film.
   On YouTube, link the long video as the Short's "Related video".
   **Thumbnails** (user, 2026-12-29: the split style of the big "cast then and now" channels). The Thumbnail
   button makes 3 split thumbnails, one actor each, without Flow: the actor's best close-up in this film on the
   left, a shocking later photo on the right (the newest close-up among their photos: grey hair, the years showing;
   for an actor who died, their last years), a red curved arrow between, the film's year big in yellow at the bottom
   left and this year, or "R.I.P", at the bottom right. Give `thumbnails`: the 3 actors to make them for, in order
   of the most shocking change (e.g. `["Julia Roberts", "Ralph Bellamy", "Richard Gere"]`). Left out, the app takes
   the lead, the first actor who died and the second lead. The user keeps the best one.
5. **Check.** Load the package before sending it:
   `.venv\Scripts\python.exe -c "import cast; cast.load_package(open(r'<file>', encoding='utf-8').read())"`.
   Fix every error it reports.
6. **Deliver.** Save the package as `Downloads\shorts\Cast Then and Now\packages\<Film>.json`, with a `youtube`
   block `{"title", "description", "tags"}`, and next to it `<Film> - youtube.md` (title, description, tags to
   copy). The YouTube title is the early-video style that got views (user, 2026-12-17): "<Film> (<year>) Cast:
   Then and Now | <hook>", the hook a curiosity line such as "What Really Happened to Them 40 Years Later?" or
   "<n> Years Later". Not "FILM (YEAR) Cast Then and Now (2026)", the format of the videos whose impressions dropped.
   No `<Film> - thumbnail.md` is needed any more: the Thumbnail button makes them. The description ends with "Subscribe to Reel Then & Now and relive the magic, because every star has a
   story!", a line for the credits from credits.txt, and the channel hashtags: #HollywoodThenAndNow
   #ReelThenAndNow #ClassicMovies #MovieStars #CelebrityThenAndNow. Give the user a timeline. Tell them to open the package in the Cast tab and click
   "2 · Find clips & plan". They should then fill the red pieces with My file, review the rest, and render.
   The render does these by itself: crops black bars and the channel logos in them (e.g. "CUT SCENE"); crops an
   upload's burned-in subtitles; and after the render, checks for black gaps. A black gap shows in the log as
   "Piece N goes black…": Change that piece and render again. Prefer studio / Movieclips uploads in `clips` and
   `filmClips`. Fan uploads with logos or subtitles get cropped and lose sharpness.

## Shape

```json
{"kind": "cast", "title": "Forbidden Planet (1956) Cast: Then and Now", "film": "Forbidden Planet", "year": 1956,
 "voice": "Riko",
 "cast": [{"name": "Leslie Nielsen", "role": "Commander John J. Adams", "born": 1926,
           "clips": ["Forbidden Planet 1956 Leslie Nielsen Commander Adams scene"],
           "films": [{"name": "Airplane", "query": "Airplane 1980 trailer"}]}],
 "filmClips": ["Forbidden Planet 1956 clip 4K"], "commons": ["File:Forbidden Planet trailer.webm"],
 "visuals": [{"from": "They landed on a planet", "show": "film", "note": "the starship landing"},
             {"from": "He was legally deaf for most", "show": "film", "who": "Leslie Nielsen", "card": true},
             {"from": "Leslie Nielsen died in his", "show": "photo", "who": "Leslie Nielsen", "age": [74, 84],
              "note": "Leslie Nielsen in his last years"}],
 "short": {"hook": "This is the Forbidden Planet cast, 70 years later!",
           "cast": ["Anne Francis", "Leslie Nielsen"]},
 "thumbnail": {"then": "In 1999, out of money and having lost his house in Malibu", "now": "And then, on July 27, 2024, in Hall H"},
 "script": "…"}
```

The full example is `Downloads\shorts\Cast Then and Now\packages\Forbidden Planet.json`.
