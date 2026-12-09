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
   user's length since 2026-12-07). The videos are for the user's channel **Beyond The Frame** (2026-12-09): "Watching
   a movie is one thing. Understanding it is another." Its promise is hidden meanings, complex or misunderstood
   characters, dark secrets behind the scenes, controversial themes and endings explained, **not recaps**.
   - Shape, by share of the words: **analysis and character psychology ~55%**, **behind the scenes ~30%**, hook +
     setup + ending ~15%. The Charlie script went 32% analysis, 45% production history, and still had a recap, a
     cast roll call and box office. That is what to avoid.
   - Hook (~20 s): the film's sharpest contradiction, hidden meaning or dark secret. No title-card talk.
   - Setup: only the plot a viewer needs for the first theme, 2–4 sentences. No scene-by-scene recap. Give more of
     the plot only when a theme needs it, inside that theme.
   - Themes, one paragraph each: a symbol, a relationship, what a character wants and fears (why they act as they
     do, what wound drives them, what they stand for), the twist, the ending explained. Tell each through the scenes
     that show it, then say what it means. Give one main character a full psychological arc.
   - Behind the scenes, **woven in**: put each fact beside the theme it explains (the director's own life ↔ the
     hero's, a cut scene that changes the meaning, a studio fight over the ending). Do not save them all for the end.
     Keep a fact only if it is surprising, a "secret", or changes how the film reads: dangerous stunts, practical
     effects, a role someone fought for, a secret recording, an actor's real feelings. Out: lists of writers and
     directors who were considered, deal dates, premiere venues, and roll calls of who plays whom.
   - The numbers, in **one short beat (~20–30 s)**, told as a story and not a list (user, 2026-12-09: viewers want
     them): the budget, the release date, what it earned, and the big nominations or wins. Frame them as a stake or
     a turn: "$150 million on a dark film for children… it made $475 million, the 8th biggest of 2005", or flop →
     cult classic. Put the beat where it lands best: after the risk the studio took, or near the end with the
     reception.
   - One controversial theme or reading that splits people → the comment ask (a real question, partway) and subscribe.
   - End on the film's last image and one line that turns the theme to the viewer.
   - Description hashtags: #MovieAnalysis #MovieExplained #FilmBreakdown #HiddenMovieDetails #BeyondTheFrame.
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
   - **Plan the scenes before writing visuals** (user, 2026-12-08: the Charlie plan repeated one scene for pieces
     69–71 and many pieces did not match the words). The Charlie package gave 124 visuals only ~20 broad scenes, and
     the app picks inside a matched upload by face size, not by the words, so the same shots came back again and again:
     - A 15-min script needs ~40+ distinct `scene` texts. Each one is a single moment ("Veruca thrown down the garbage
       chute", not "nut room"). Split a long stretch about one place into its moments.
     - Name only scenes that exist as their own YouTube upload (Movieclips-style titles: "<Film> (2005) - <Moment>
       Scene"). A scene nobody uploaded ("Wonka greeting the children") finds nothing and the app fills it with a
       random clip.
     - Behind-the-scenes lines (casting, writers, money, release, music, sets) do not get a film scene. Add
       `filmClips` searches for "<Film> <year> making of", "behind the scenes", "<director> interview", and point
       those lines at them (`"scene": "<Film> <year> making of <topic>"`), or use a `photo`.
     - Never point two neighbouring visuals at the same `scene` unless they are about the same moment.
     After the plan, check `<project>\review\sheet-NN.jpg`: start, middle and end frame of every piece beside its words.
   - **Where each kind of line finds its picture** (what fixed the Charlie video, 2026-12-08):
     - Production / history lines (casting, the director's choices, sets, squirrels, music): making-of interviews,
       where the person speaks with a name card on screen.
     - Writer, producer and release-date lines: the trailer's end credits ("Screenplay by …", "The Factory Opens
       July 2005"). Add a `filmClips` search for the official trailer.
     - Premiere / event lines: a picture of the place (e.g. the Grauman's handprints), as a `photo` or My file.
     - Prefer studio / Movieclips uploads. Fan uploads with a channel logo ("CUT SCENE") or burned-in subtitles
       are cropped by the app, but cropping costs sharpness: use them only when no clean upload has the scene.
4. **Sources.** `filmClips`: 4–6 general searches ("<Film> <year> clip 4K"). `cast`: optional, only people who are
   in a `who` (actors to recognise in scenes, the author or director for photos), each with `clips` for their
   scenes. Never "opening" or "theme" searches.
   **Short.** Give `short`: 9–12 of the script's strongest lines, copied word for word (whole sentences, or a
   clause that stands alone), in story order: the hook first, the turning points, the payoff last. Together they
   must read as one tiny story and last 40–50 s (≈ 2.9 words a second, so 120–145 words). The Short button in the
   tab cuts them out of the rendered video into one vertical Short with captions.
   **Thumbnail.** Give `thumbnail`: `{"text": "THE MIRACLE | THEY EXECUTED", "line": "<a script sentence>"}`.
   `text` is the hook in 2–5 big words (a `|` splits the two lines: white, then yellow), the way Phê Phim's
   thumbnails do it, not the film's title. `line` (optional) is a sentence, word for word, whose scene shows a
   character's face. The Thumbnail button in the Film tab makes 3 thumbnails from the film's own scenes (the
   biggest sharp face, no on-screen text), the first from that line's scene.
5. **Check.** `.venv\Scripts\python.exe -c "import cast; cast.load_package(open(r'<file>', encoding='utf-8').read())"`.
6. **Deliver.** Save as `Downloads\shorts\Film Analysis\packages\<Film>.json`, and next to it
   `<Film> - thumbnail.md` (user, 2026-12-09: they paste it into Gemini/Flow to draw the thumbnail; the channel's
   market is the US). The .md holds, in English: the YouTube title, the video's angle in one or two sentences, the US
   style rules, then **3 variants** for YouTube's Test & Compare, each a ready-to-paste prompt: 16:9 1280x720
   photorealistic; **2–4 words** that open a curiosity gap (WONKA'S DARK SECRET, HE WAS INNOCENT, JENNY WASN'T THE
   VILLAIN), not a summary of the theme; the main character as the film's actor played them, described costume by
   costume, chest-up on the right 45%, eyes to camera, no sunglasses, **one clear emotion** (sad, haunted, afraid -
   never a vague smile); a recognisable set from the film; a **clue inset** circle showing the hidden detail with a thick
   red arrow to the face; the left 45% dark for the text (white line, yellow #FFD400 line, tall heavy condensed
   sans-serif, thick red brush underline); no logos, watermarks or extra words, bottom-right corner kept clean. Every
   word and clue must come from the script. Then the key facts from the script the pictures rely on, then the full script. Give the user a YouTube title, an SEO
   description and a facts timeline to review. Tell them to open it in the Film tab, click "2 · Find clips & plan",
   check the yellow pieces (another scene than the one named), fill the red ones with My file, and render.
   The render does these by itself (no need to ask Claude): crops black bars, and the channel logos sitting in them;
   crops an upload's burned-in subtitles; and after the render, checks for black gaps. A black gap shows in the log
   as "Piece N goes black…": Change that piece and render again (only changed pieces are rebuilt).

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
 "thumbnail": {"text": "THE MIRACLE | THEY EXECUTED", "line": "A man who could heal was sent to the electric chair."},
 "script": "…"}
```
