---
name: film-package
description: Write Film packages for the app's Film tab - long 16:9 film recap + analysis videos (story, themes, characters, hidden meanings of one film), mostly its scenes. Use this whenever the user gives a film to analyse, or a reference "film analysis / what's in this film" video to write one like, or asks for a Film package to paste into the app.
---

# Writing a Film package

A Film package is an analysis of one film: what it means, not a summary. The user pastes it into the app's Film tab
(or opens the .json file). The app searches YouTube for every scene the package names, narrates it in AI Studio,
picks a picture for every sentence and shows the plan for review. It shares the Cast tab's code: `load_package` and
`_visuals` in `cast.py` check the format (`"kind": "film"`). Read them if anything below is unclear.

## Steps

1. **Story first, not sources** (user, 2026-12-16). The channel is now **recap + explanation**: what happens in the
   film and what it means. In-film details, dialogue and readings need no source; just don't contradict the film.
   Spend the effort on pulling viewers in, not on verifying. A reference video the user gives (e.g. Dưa Leo, Phê
   Phim) shows the angle and pacing to follow: read its transcript, take its ideas, write your own words.
2. **Narration** (`script`), English, paragraphs separated by a blank line, about 1,800–2,700 words (10–15 min, the
   user's length since 2026-12-07). The videos are for the user's channel **Beyond The Frame** (2026-12-09): "Watching
   a movie is one thing. Understanding it is another." Its promise is hidden meanings, complex or misunderstood
   characters, controversial themes and endings explained. Retelling the plot is
   fine (user, 2026-12-11) as long as each stretch digs into something viewers missed or did not understand: a hidden
   detail, a mystery, the "why" behind a choice. Cut plain retelling and filler praise.
   - **No production trivia at all** (user, 2026-12-16: "Lt. Dan's legs were erased by VFX" is not needed). Out:
     VFX tricks, body doubles, casting and voice secrets, real footage reused, making-of, director's life, box
     office, budget, awards, rankings, real-world spin-offs (restaurants, landmarks). Every line is about the story.
   - Give the video one **spine** the whole way through, and the same rhythm in every section so it flows (user,
     2026-12-16: the first Forrest outline felt disjointed). E.g. "every scene has two versions: the first time you
     watch it you see…, watch it again and you notice…". Each section: recap the scene → explain it → a bridge
     into the next one. No jumps from a gag to an unrelated thesis: the hook's example must prove the thesis.
   - Hook (~30 s): a fun or striking moment from the film told in a chatty way, that leads straight into the
     thesis, then an open loop the ending pays off ("stick around, one tiny line near the end flips the whole film").
     Plant another open loop every 1–2 minutes.
   - Tone: playful and chatty, like telling a friend: short sentences, rhetorical questions ("Did he care? Nope."),
     comic timing on funny scenes; slower and warmer on the sad ones.
   - Give one main character a full psychological arc.
   - One controversial theme or reading that splits people → the comment ask (a real question, partway) and subscribe.
   - End on the film's last image and one line that turns the theme to the viewer.
   - Description hashtags: #MovieAnalysis #MovieExplained #FilmBreakdown #HiddenMovieDetails #BeyondTheFrame.
   - Voice: `"voice": "Knox"` (warm and low, so the Film channel sounds unlike the Cast videos, which use Riko;
     user's choice 2026-12-07). `voiceStyle`: playful, chatty, warm, quick comic timing, softer and slower on the sad beats.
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
   style rules, then **3 variants** for YouTube's Test & Compare, each a ready-to-paste prompt in the **Screen Rant
   style** (user, 2026-12-30; the old clue-inset circle + red arrow + red brush underline "did not pull clicks"; the
   Inception prompts S1–S3 in `Inception - thumbnail.md` are the model):
   - 16:9 1280x720 photorealistic cinematic, "in the style of a big movie-news channel".
   - **2–3 characters** (always the leads, see the both-leads rule), each as the film's actor played them at the
     film's age ("as he looked in <year>, mid-thirties"), costume by costume, cut out, big and razor-sharp, chest-up,
     filling the right ~60%; one looks into the camera, **one clear emotion** each (haunted, afraid, sad, dangerous -
     never a vague smile), strong rim light, faces brighter than everything else.
   - Behind them a dramatic, recognisable set from the film (a storm, fire, a collapsing city), darker and slightly
     blurred.
   - Lower left: a **2–4 word** curiosity hook (IT WAS NEVER THE TOP, HE WAS INNOCENT), two lines, **heavy italic
     condensed white sans-serif with a dark drop shadow**, often ending with "?"; under it the film's name small in
     thin wide-spaced white capitals ("I N C E P T I O N").
   - Never: inset circles, arrows, underlines, stickers, yellow text boxes, logos, watermarks, the AI "sparkle icon",
     extra words. Bottom-right corner kept empty (YouTube's duration badge).
   Every word and clue must come from the script. Tell the user that Gemini adds a sparkle icon near the bottom right
   (often on a character's clothes): make the picture in Flow or remove it before uploading. Then the key facts from the script the pictures rely on, then the full script. Give the user a YouTube title, an SEO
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
