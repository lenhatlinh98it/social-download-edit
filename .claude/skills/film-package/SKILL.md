---
name: film-package
description: Write Film packages for the app's Film tab - long 16:9 film analysis videos (themes, characters, symbols, behind the scenes of one film), mostly its scenes. Use this whenever the user gives a film to analyse, or a reference "film analysis / what's in this film" video to write one like, or asks for a Film package to paste into the app.
---

# Writing a Film package

A Film package is an analysis of one film: what it means, not a summary. The user pastes it into the app's Film tab
(or opens the .json file). The app searches YouTube for every scene the package names, narrates it in AI Studio,
picks a picture for every sentence and shows the plan for review. It shares the Cast tab's code: `load_package` and
`_visuals` in `cast.py` check the format (`"kind": "film"`). Read them if anything below is unclear.

## Steps

1. **Facts.** Check every fact on Wikipedia (the film's page, the novel's, the actors') before writing it: year,
   setting, plot points, casting stories, awards, box office, quotes. Write nothing you could not check. A detail
   you only remember from the film (a line of dialogue, a prop) is out unless a source states it.
   A reference analysis video the user gives (e.g. Phê Phim) counts as a checked source (user, 2026-12-07): read its
   transcript (YouTube "Show transcript" in the browser) and use its facts and readings. A number in it that clashes
   with what you know, leave out or say vaguely, and list it as unconfirmed.
2. **Narration** (`script`), English, paragraphs separated by a blank line, about 1,800–2,700 words (10–15 min, the
   user's length since 2026-12-07):
   - Hook (~20 s): the film's sharpest question or contradiction, no title card talk.
   - The title or premise explained, then one paragraph per theme: a relationship, a symbol, a villain, the
     miracle or twist, the ending. Tell each through the scenes that show it, then say what it means.
   - A short paragraph asking viewers to comment (a real question that splits people) and subscribe, partway.
   - Context: the time the film is set in, what each character stands for, and the criticism it got.
   - Behind the scenes: casting, how it was made, what it earned (checked facts only).
   - End on the film's last image and one line that turns the theme to the viewer.
   - Voice: `"voice": "Knox"` (warm and low, so the Film channel sounds unlike the Cast videos, which use Riko;
     user's choice 2026-12-07). `voiceStyle` stays brisk with short pauses, warm and intimate in tone.
3. **Visuals.** The user's rule: the picture matches the words. One visual per sentence or per group of sentences
   about the same moment. `from` is the first words of the part, copied exactly and in order.
   - `{"show": "film", "scene": "<Film> <year> <moment> scene", "note": "…"}`: the scene the words talk about. The
     app searches YouTube for `scene` (the upload's title must contain the film's name) and plays that scene; if
     none is found it takes another scene and marks it yellow. Reuse the same `scene` text for parts about the same
     scene. Add `"who": name` when a cast member must be in the shot.
   - `{"show": "film", "video": "<YouTube address>", "at": [from_s, to_s]}`: scenes from a reference video the user
     gave (the user allows downloading it; its own sound is never used). `at` is the stretch, in seconds, where that
     video talks about the same thing (its transcript times). Add a `scene` too where the words name one exact moment:
     the video's stretch is tried first, then the search.
   - `{"show": "film"}` with no `scene`: any scene of the film (title talk, general mood).
   - `{"show": "photo", "who": name, "years": [from, to]}` for behind-the-scenes parts (the author, the director, an
     actor's life). Check what exists first:
     `.venv\Scripts\python.exe -c "import app, cast; print(cast.photo_years('<name>', app.tmdb_key()))"`.
   - `{"show": "clip", "film": "Armageddon", "who": name}`: another film named in the words; it must be in that
     person's `films` with a YouTube `query`.
   - `note` on every visual: what the picture must show. No `card`, no `thenNow`.
   - The app plays film about 65% of the time (never over 70%), clips that follow the sentences (2.5–8 s), the rest stills of the same scenes.
     The hook (first ~30 s) is all film.
4. **Sources.** `filmClips`: 4–6 general searches ("<Film> <year> clip 4K"). `cast`: optional, only people who are
   in a `who` (actors to recognise in scenes, the author or director for photos), each with `clips` for their
   scenes. Never "opening" or "theme" searches.
   **Short.** Give `short`: 9–12 of the script's strongest lines, copied word for word (whole sentences, or a
   clause that stands alone), in story order: the hook first, the turning points, the payoff last. Together they
   must read as one tiny story and last 40–50 s (≈ 2.9 words a second, so 120–145 words). The Short button in the
   tab cuts them out of the rendered video into one vertical Short with captions.
5. **Check.** `.venv\Scripts\python.exe -c "import cast; cast.load_package(open(r'<file>', encoding='utf-8').read())"`.
6. **Deliver.** Save as `Downloads\shorts\Film Analysis\packages\<Film>.json`. Give the user a YouTube title, an SEO
   description and a facts timeline to review. Tell them to open it in the Film tab, click "2 · Find clips & plan",
   check the yellow pieces (another scene than the one named), fill the red ones with My file, and render.

## Shape

```json
{"kind": "film", "title": "The Green Mile (1999): The Miracle They Executed", "film": "The Green Mile", "year": 1999,
 "voice": "Knox", "voiceStyle": "…",
 "cast": [{"name": "Michael Clarke Duncan", "role": "John Coffey", "born": 1957, "died": 2012,
           "clips": ["The Green Mile 1999 John Coffey scene"],
           "films": [{"name": "Armageddon", "query": "Armageddon 1998 trailer"}]}],
 "filmClips": ["The Green Mile 1999 clip 4K"],
 "visuals": [{"from": "A man who could heal", "show": "film", "scene": "The Green Mile 1999 John Coffey execution scene",
              "note": "John Coffey walked to the electric chair"}],
 "short": ["A man who could heal was sent to the electric chair.", "…"],
 "script": "…"}
```
