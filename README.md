# Grabber

Windows desktop app for short-form video work: list and batch-download Shorts / Reels from YouTube, Facebook, Douyin and Instagram, edit them, cut long videos into vertical shorts with local AI, turn a script into an animated story video, and post them to TikTok on a schedule — plus a research tool that finds YouTube channels that are not on TikTok yet.

Requires **Windows 10/11 (64-bit)** and an internet connection.

![Fetching a YouTube Shorts channel: views, length and upload time on every card](docs/images/fetch.jpg)

## What it does

- **Download** — paste a channel / page / profile link, see every video with views, length and how long ago it was posted, pick and download.
- **Edit** — crop, zoom, color, several texts and images, music, speed, clips joined at the end… one video or a queue of several, with presets, batch and merge.
- **Smart cut** — turn a long 16:9 video (a file or a YouTube / Douyin link) into a 9:16 series *Part 1, Part 2…* or the best moments, never cut mid-sentence, with word-by-word captions. Runs on your computer.
- **Story video** — write a script, get a vertical animated story: one main character drawn in Google Flow, scenes that move like hand-drawn animation, real stock footage between them, an AI narrator, music, captions and a DAY / LV counter. Several stories render in a queue.
- **Post to TikTok** — one video or many at once, each with its own caption, Gemini-suggested hashtags and schedule (e.g. every day at 11:00, 18:00 and 21:00), through Chrome Portable profiles with a VPN check.
- **Research** — score hot niches, find young fast-growing Shorts (or long-video) channels and check whether they are already on TikTok.
- **Sync** — share saved channels, downloads, posts, research and presets between two PCs through a private GitHub repo, encrypted.

## Supported sources

| Platform | What to paste | Notes |
|---|---|---|
| **YouTube Shorts** | Channel URL, e.g. `https://www.youtube.com/@channel/shorts` | Uses [yt-dlp](https://github.com/yt-dlp/yt-dlp) |
| **YouTube long videos** | Channel URL without `/shorts`, e.g. `https://www.youtube.com/@channel` | Lists the Videos tab. Pick one and press **Smart cut** to cut it; once clips are made it counts as downloaded |
| **Facebook Reels** | Page URL, e.g. `https://www.facebook.com/page/reels` | Sign in to Facebook inside the app |
| **Douyin** | User URL, e.g. `https://www.douyin.com/user/MS4wLjABAAAA...` | Guests see ~20 latest videos; sign in for the full list |
| **Instagram Reels** | Profile URL, e.g. `https://www.instagram.com/username/reels/` | Guests see ~12 latest reels; sign in for the full list. Saved in 1080p when available |

Each card shows the views (likes on Douyin), the **length** (`1m30s`, `59s`, `17m20s`) and the **upload time** (`6 hours ago`, `3 days ago`; hover for the exact date):

| Platform | Where length and upload time come from |
|---|---|
| YouTube | The Shorts tab has neither: with a YouTube API key (the one used by Research) the whole list is filled at once (`videos.list`, 1 unit per 50 videos); without a key, each visible card is looked up with yt-dlp. |
| Douyin | Part of the list. |
| Instagram, Facebook | Read from each reel's page for the visible cards, together with the caption. |

![A YouTube channel's long videos: pick one and press Smart cut](docs/images/youtube-long.jpg)

Filenames follow the video title or caption. Videos already downloaded (or marked **Add to downloaded**) are hidden on the next fetch.

- **Saved** — the ★ button next to Fetch keeps a channel link for later.
- **Downloaded** — every downloaded video, with the TikTok profiles it was posted to. Select several to **Edit selected** (opens them in the editor queue) or **Post selected**.

## Editor

![Editor with a queue of two videos: Apply to all, Export all, Post all](docs/images/editor.jpg)

- **Edit** — aspect-ratio or free crop, zoom (including motion zoom), rotate/flip, trim, color + built-in filters, speed, volume, background music, fade, strip metadata; undo/redo and keyboard shortcuts (see the keyboard button on the Editor bar).
- **Texts and images** — add as many as you need (top / bottom banners, a channel name, a hook title, a footer, logos). Click one on the output preview to select it and drag it into place; the tabs choose which one the panel edits. Images are drawn under the texts. Presets saved with a single text / logo still load.

  ![Three texts and a logo, each dragged into place on the output preview](docs/images/editor-layers.jpg)
- **Queue** — open several videos at once (drop them on the window, or *Edit selected* in Downloaded). Each box keeps its own edits; **Apply to all** copies the current edits to the others (trims stay per video), **Export all** exports them one after another and **Post all** sends the exported files to TikTok.
- **Join clips at the end** — in Edit, add one or more clips after the video (an outro, a second part). The edits (crop, texts, music…) then apply to the whole joined video; each video in the queue keeps its own clips.
- **Batch** — save an edit as a preset and apply it to many videos.
- **Merge** — combine clips into one video (blurred background, letterbox, or crop; crossfade).
- **Smart cut** — see below.
- Drag-and-drop video, music, or a logo image onto the window.
- Sources above 4K (e.g. 4320×5760 AV1) are exported scaled down to fit 4K, since H.264 encoders stop there.
- When the app is minimized, finished downloads and exports show a Windows toast.

## Smart cut (long video → vertical shorts)

![Smart cut: a 13-minute video cut into Part 1/2 and Part 2/2](docs/images/smartcut.jpg)

Owner edition. In **Editor → Smart cut**, choose a video file, paste a **YouTube or Douyin video link**, or press **Smart cut** on a long video fetched from a YouTube channel or found by Research — the video is downloaded into `<download folder>\Smart cut\` (reused next time) and then cut. The clips are saved in a `<video> - smart cut` folder next to it; **Open all in Editor** or **Post all to TikTok** continues from there.

1. **Speech** — the audio is transcribed with [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (`small`, `medium` or `large-v3-turbo`), with word timestamps. Transcript, scene cuts and motion are cached per video, so a second run is fast.
2. **Choosing what to keep**
   - **Series (Part 1, 2…)** — the important blocks of the whole video in story order, split into N parts of about the chosen length (1 min – 2:30). Sentences are joined into whole thoughts that are never cut, so a part never stops mid-sentence and the next one never starts with its end. Parts are split where the story pauses (a silence, a scene change, a finished thought). Talk-heavy videos weigh the words; footage (ASMR, cooking, gameplay) weighs motion and sound. A **Part 1/3** badge opens each part.
   - **Best moments** — N highlight reels of about the chosen length (1 min – 2:30). The video is split into equal stretches and each one gives every reel one of its best moments (a 5–8 s shot or a whole thought), so a reel shows every stage of the video in time order — not only its loudest scene. Reels never share a moment.
   - With [Ollama](https://ollama.com) running and the model pulled (`ollama pull qwen2.5vl:3b`), a local LLM marks the important and filler sentences and writes a caption per part or reel. Without it, the same choice is made with heuristics. (Settings saved with the old default `qwen2.5:7b` switch to it.)
3. **Reframe to 9:16**
   - *Follow faces* — YuNet face detection with a steady, smoothed crop that jumps at scene cuts; centre crop when nobody is on screen.
   - *Follow action* — for videos without faces (hands at work, a car being washed, someone walking): optical flow finds where the action is and keeps one still framing per shot, with a new framing (a cut, never a pan) when the action moves elsewhere for good. With `qwen2.5vl:3b` in Ollama, the model looks at the frame to tell what the hands are working on.
   - *Centre*, or *Fit + blur* — the whole frame on a blurred background, for slides and screen recordings.

   Black bars in the source are removed first.

   ![Smart cut options with Follow action selected](docs/images/smartcut-action.jpg)
4. **Captions** — burned-in, a few words at a time, each word lighting up as it is spoken; bottom, middle or top.

Whisper uses an NVIDIA GPU when CUDA 12 / cuDNN 9 are available (for example `pip install nvidia-cublas-cu12 nvidia-cudnn-cu12` into `.venv`) and falls back to the CPU otherwise. Models are downloaded on first use into the user data folder.

## Post to TikTok

![Posting two videos with a daily schedule at 11:00, 18:00 and 21:00](docs/images/post-many.jpg)

Post to your TikTok channels, each logged in inside its own profile of **Google Chrome Portable** (with its own VPN extension).

1. Open the **Settings** tab and choose your `GoogleChromePortable` folder — its profiles are listed (from `Data\profile\Local State`).
2. For each profile, set the country its VPN must show (guessed from names like `TT-JP-Leather`), or *No VPN check*.
3. Post:
   - **One video** — the ✈ button in Downloaded, Batch, Merge or the editor: pick the profile, edit the caption, optionally **Schedule** (5-minute steps, at least 15 minutes from now, up to about 30 days ahead).
   - **Several videos** — *Post selected* in Downloaded, *Post all* in the editor queue or Smart cut: one caption and one time per video. Spread the times *every N minutes/hours* from a start time, or *each day at* fixed times (e.g. `11:00, 18:00, 21:00`) — 30 videos then fill 10 days. The VPN is checked once, then each video is uploaded in its own tab.

**# Hashtags** in the post dialog (and **# Hashtags for all** when posting several videos) asks Google Gemini for 5 widely used TikTok hashtags for the title, in the market of the chosen profile (JP, US…), and puts them at the end of the caption, replacing tags added before. Free Gemini API keys are set in the **Settings** tab — add several, and the next one is used when one runs out of free requests (then the local Ollama model). The same keys are used by Story video.

![Post dialog: # Hashtags next to the caption, scheduled post](docs/images/post-hashtags.jpg)

Grabber starts Chrome Portable with a local remote-debugging port, opens the profile, waits until the exit IP is in the chosen country, then fills TikTok Studio's upload page and presses Post — or stops before Post when *Stop before Post* is ticked, so you can check each tab yourself. Chrome stays open for the next post. **Close every Chrome Portable window before the first post** — a Chrome started without the debugging port cannot be controlled. Posts are logged in `tiktok_posts.json`.

Automating uploads may be against TikTok's terms; you are responsible for the accounts you use.

## Story video (script → animated vertical video)

![Frames of a finished story video: opening title, DAY / LV counter with progress bar, captions](docs/images/story-frames.jpg)

Owner edition. In **Editor → Story**, a script becomes a 9:16 animated story with narration (e.g. *"Day one… Day one hundred…"*).

![Story: the main character sheet, the script and its scenes, voice and music settings](docs/images/story.jpg) Google's web apps do the drawing, the voice and the music in a Chrome Portable profile you choose (signed in to Google): [Flow](https://labs.google/fx/tools/flow) for pictures, [AI Studio](https://aistudio.google.com) for the narration (Gemini TTS) and Flow Music for the background track. They are driven one step at a time, like a person would; terms and picture-rights dialogs wait for you to click them.

1. **Main character** — type a name and a description and Flow draws a character sheet (front, three-quarter, side and back views), or use a picture you already have. Characters are kept in a library and reused; the sheet is the reference for every scene, so the character looks the same throughout.
2. **Script → scenes** — paste the narration. It is split into scenes with Gemini (the local Ollama model when Gemini fails, plain sentences as a last resort). Every scene can be edited: what the picture shows, the opening title, the DAY / LV counter and progress bar, a pop word (*LEVEL UP!*) and a cut or whip transition.
3. **Render**
   - **Stock footage** (Pixabay, on by default): Gemini picks about 60 % of the scenes (not the first or the last) and three searches for each, from specific to broad; a clip is kept only when its tags match the subject. These scenes play the real footage instead of a picture.
   - The narration is read in AI Studio with the chosen voice and speaking style. The Voice field suggests AI Studio's voices with their descriptions, lively narrators first.
   - Music: none, a track made in Flow Music, or your own file. It is ducked under the voice and keeps playing to the end.
   - Each remaining scene is drawn in Flow with the character sheet attached — only the scenes that show a picture, since the stock footage is chosen first. The sheet is uploaded once per Flow project and picked again for later scenes. Flow's corner mark is removed.
   - **Scene motion** (on by default): Flow draws every picture twice more, "a split second later", and the video plays the three drawings in a loop (5 a second), so characters and things move like hand-drawn animation. The drawings are lined up and relit to match the picture.
   - **Faces blink & talk** (optional): for up to 6 scenes with a big face (not those that already move), Flow draws the eyes closed and, for a close face, the mouth half open and open; the face blinks every few seconds and the mouth follows the narration.
   - **Motion**: *Dynamic* cuts each scene into wide / medium / close shots framed on the face, with zoom punches and a shake on key words (numbers, names), whip pans, light leaks, dust and grain; *Simple* is one slow zoom per scene.
   - **Length**: *Over 1 minute* always gives at least 1:02 (the last scene holds on, with the music, when the narration is shorter); *Short* follows the narration.
   - Scenes are timed on the narration with Whisper, then rendered with captions (1–2 big words at a time in Dynamic, key words in gold), the counter and the transitions, at -14 LUFS.

**Queue.** Render adds the story to a queue: one story at a time uses Chrome (voice, music, pictures) while the previous one renders on the computer, and each finished story has its own *Open in Editor*, *Post* and *Show file* buttons (*Post all finished* posts them together). A failed or stopped story can be retried and continues where it stopped. While the queue works, the rest of the app stays usable; only TikTok posting and drawing a character wait their turn for Chrome.

The video is saved as `<download folder>\Story video\<title>\<title>.mp4`, next to its pictures, motion drawings, stock clips, voice, music and `project.json`. Rendering the same title again reuses everything that did not change (a scene is only drawn again when its picture description changes). If Flow reports *unusual activity* while drawing the scene pictures, the story stops with a message — the finished pictures are kept; for motion and face drawings it waits a minute and tries again (up to 3 times), and a scene whose drawings fail just stays still.

Needs Gemini API keys for scene planning and a Pixabay API key for stock footage (both in the **Settings** tab), and the Chrome Portable folder from the Settings tab. Automating Google's apps may be against their terms; you are responsible for the account you use. Turn on TikTok's *AI-generated content* label when posting these videos.

## Research (niches → channels → TikTok check)

![Hot niches scored for the US market](docs/images/research-niches.jpg)

Finds promising YouTube Shorts channels in a hot niche that are **not on TikTok yet**. Owner edition. Needs a free YouTube Data API v3 key (Google Cloud Console → enable *YouTube Data API v3* → Credentials → Create API key): paste it in the box at the top of the **Research** tab — it is checked with one API call and kept in the app settings. Click the *API today* chip to change it later. (A `YOUTUBE_API_KEY=` line in a git-ignored `.env` file next to the app also works.)

1. Pick a market (US / UK / DE / JP / KR) and press **Research niches**: 10 niches from a built-in list of 40 are scored by the view velocity of their most-viewed Shorts of the last 14 days, the share of young channels and the number of 100K+ Shorts (scores are kept 24 h, so pressing again scores the next 10). Or type your own niche.
2. **Find channels**: Shorts channels found by the niche keywords, its most used hashtags and channel-name searches, kept when created in the last 36 months, 2K–1M subscribers, ≥ 60 % Shorts, active in the last 45 days, mostly in the market's language and about the niche; ranked by views/day, recent views and upload pace.
3. Up to 25 candidates are checked on TikTok in the Chrome Portable **Research** profile, by typing into TikTok's own search box: TikTok links and `@handles` written on the YouTube channel, handle variants, a user search by name (avatar compared by perceptual hash), a video search by Short titles, and every account found is opened (bio link back to YouTube, avatar, its latest videos compared frame by frame with the Shorts).
4. The run stops once 5 channels are free; each channel shows a verdict — **On TikTok**, **Likely on TikTok**, **Check suspects**, **Only re-uploads** (others repost it, the owner is not there), **Not on TikTok** — with every account found, its evidence and links to verify by hand.

![Channel results with the TikTok accounts found and their evidence](docs/images/research-channels.jpg)

**Long-video channels** (the switch next to the markets) looks for channels to cut with Smart cut instead: the niche's keywords are searched among 4–20 min and 20+ min videos of the last 90 days (no hashtag searches), and channels are kept with 2K–1M subscribers, ≥ 60 % long videos (any age), a long video in the last 60 days, in the market's language and about the niche. Each channel shows its ID and its 5 latest long videos (length, views, date) with a **Smart cut** button that opens the video in Smart cut. The TikTok check is the same, except that lengths are not compared and no frames are downloaded (a whole long video is too big): an account that re-uploads clips under new titles can go unnoticed. These runs are kept apart from the Shorts runs of the same market.

If TikTok refuses searches (it asks to log in), channels with no account found are marked **Not verified** instead of *Not on TikTok* and are not suggested: log in to TikTok in the **Research** profile and run again. **Check on TikTok** runs step 3 for a single YouTube channel link. If TikTok shows a captcha, solve it in the Chrome window; the run waits.

## Accounts

Owner edition. The **Accounts** tab is a small spreadsheet of your accounts, one sheet per country (JP, US, KR by default; **+ Sheet** adds one) with the columns hotmail, passmail, mailtiktok, passtiktok, KEY and Nguồn. Rows and columns can be added and deleted, cells are edited in place, and a block copied from Google Sheets can be pasted into many cells at once. Password columns are masked unless *Show passwords* is ticked. The data is kept unencrypted in `accounts.json` (previous copy: `accounts.json.bak`); Sync uploads it encrypted.

![Accounts: one sheet per country, passwords masked (sample data)](docs/images/accounts.jpg)

## Sync between PCs

Owner edition. The **Sync** button keeps two PCs on the same data: saved channels, downloaded videos, accounts, TikTok posts, the research cache and edit presets. They are packed into one file, encrypted with AES-GCM using a key derived from your passphrase (scrypt), and stored in a **private GitHub repo** — GitHub only sees encrypted bytes, and every upload is a commit, so older copies stay in the repo history. Logins, cookies and settings stay on each PC.

1. Create a private repo (e.g. `myname/grabber-data`) and a fine-grained GitHub token with access to that repo only (*Contents: read and write*).
2. In **Sync**, enter the repo, the token and a passphrase (at least 8 characters, the same on both PCs).
3. **Upload** on one PC, **Fetch** on the other. Upload warns when the other PC uploaded after this one last synced; Fetch warns when this PC has changes that were not uploaded, and keeps the replaced files as `*.before-sync`.

![Sync dialog: private repo, token and passphrase, Upload and Fetch](docs/images/sync.jpg)

## Editions and license activation

`edition.py` picks the build: **owner** (branch `main`: every feature, never locked, plus Research, Smart cut, Story video, Accounts, Sync and a **Keys** tab that makes license keys) or **commercial** (branch `commercial`: none of those, locked until activated). New features land on `main`; merge `main` into `commercial` to ship the ones meant for customers.

The commercial app is locked until it is activated with a key made for that computer:

1. The buyer opens Grabber and sends you the **Machine ID** shown on the activation screen (with the payment).
2. You make the key in the **Keys** tab of the owner app (or `tools\keygen.bat` / `python tools/keygen.py issue <MACHINE-ID> --note "name"`): the key is printed, copied to the clipboard and listed in `%USERPROFILE%\.grabber-keygen\issued.csv`.
3. The buyer pastes the key → activated. The key only works on that machine (Ed25519-signed Machine ID + issue date), so sharing it does nothing. Lifetime by default; `--days N` makes a key that expires, `--minutes N` a short test or trial key.

**Release build for other people** — `build_release.py` (see *Build a `.exe`*) packs the owner edition without the Keys tab and the key generator: every other feature, never locked, no key needed, and no readable source (every module of the app is compiled to machine code). Anyone with the zip can use it and pass it on.

The signing key is `%USERPROFILE%\.grabber-keygen\private.key` — **outside the repo, back it up and never share it**. `python tools/keygen.py init` creates it once and prints the public key embedded in `license.py`. `tools/` is not bundled into the exe. A reinstall of Windows changes the Machine ID: issue a new key.

## Logs

The **Logs** tab records fetches, downloads, exports, Smart cut runs, Story videos, Research and every TikTok posting step (with error details) in `logs.jsonl`, filterable by source or errors only.

## Install (new machine)

1. Clone this repository.
2. Double-click **`setup.bat`**. It will:
   - install Python 3.12 via winget if Python 3.10–3.13 is missing
   - create `.venv` and install `requirements.txt` (includes faster-whisper and OpenCV for Smart cut)
   - install Chromium for Facebook / Douyin / Instagram
   - download a portable ffmpeg (LGPL) into `bin\`
   - install the Microsoft Edge WebView2 runtime if needed
   - create a **Grabber** shortcut on the Desktop
3. Open **Grabber** from the Desktop (or run `run.bat`).

Re-run `setup.bat` anytime to repair or update. Optional, for Smart cut: [Ollama](https://ollama.com) with `ollama pull qwen2.5vl:3b`, and the NVIDIA CUDA packages above for a GPU. Story video and TikTok posting need [Google Chrome Portable](https://portableapps.com/apps/internet/google_chrome_portable).

## User data

Stored under `%USERPROFILE%\.yt-shorts-downloader\` (not in this repo):

`settings.json`, `saved.json`, `downloaded.json`, `accounts.json`, `edit_presets.json`, `tiktok_posts.json`, `research_cache.json`, `logs.jsonl`, Facebook / Douyin / Instagram login sessions, the in-app yt-dlp engine update, Smart cut models (`models\`) and analysis cache (`smartcut_cache\`), and Story screenshots taken when a Google step fails (`story_shots\`).

Story videos and their character library are saved in the download folder: `<download folder>\Story video\` (`Characters\` holds each character's sheet; each story folder has `images\original`, `images\clean`, `images\motion`, `images\anim` and `stock\`).

## Build a `.exe` (optional)

```bat
.venv\Scripts\python -m pip install pyinstaller
.venv\Scripts\python build.py
```

Output is `dist\Grabber\` (includes ffmpeg if `bin\` is present, and faster-whisper / CTranslate2 when installed). The Desktop shortcut then points at the exe.

```bat
.venv\Scripts\python build.py --no-shortcut
```

**Release to give to other people** (no Keys tab, never locked, no readable source):

```bat
.venv\Scripts\python -m pip install nuitka pyinstaller
.venv\Scripts\python build_release.py
```

Every module of the app is compiled to a `.pyd` with [Nuitka](https://nuitka.net) (needs Visual Studio Build Tools with C++), then bundled with PyInstaller. Output is `dist\release\Grabber\` and `dist\release\Grabber.zip`; the build stops if any `.py` / `.pyc` of the app is left inside. Compiled code is much harder to read back than PyInstaller's bytecode, but no packaging is impossible to reverse.

## Layout

| Path | Role |
|---|---|
| `app.py` | Backend and pywebview window |
| `editor.py` | ffmpeg pipeline (crop, color, text/logo, music, presets, merge) |
| `smartcut.py` | Smart cut: transcription, scene/motion scan, series and moment picking, face / action reframe, captions, render |
| `story.py` | Story video: scene planning, corner-mark removal, scene timing, captions, counter, Dynamic camera, scene motion and blinking faces, render |
| `stock.py` | Stock footage for Story video: Gemini picks scenes and searches, Pixabay search and download |
| `labs.py` | Drives Google Flow, AI Studio and Flow Music in a Chrome Portable profile (CDP) |
| `hashtags.py` | Gemini hashtag suggestions for TikTok captions |
| `sync.py` | Encrypted data sync through a private GitHub repo |
| `web/` | UI (`app.js` = sources, Downloaded, TikTok; `accounts.js`; `editor.js` = Edit + queue; `batch.js` = Batch/Merge; `smartcut.js`; `story.js`; `research.js`; `sync.js`; `keys.js`) |
| `facebook.py` / `douyin.py` / `instagram.py` | Listing videos with Playwright |
| `tiktok.py` | Posting through Chrome Portable profiles (CDP) |
| `research.py` | Niche scoring, Shorts channel search and TikTok existence check |
| `license.py` / `ed25519.py` | Machine ID and license key check (pure-Python Ed25519) |
| `edition.py` | owner / commercial build switch |
| `keygen.py`, `tools/keygen.py` | Seller-only license key generator (Keys tab + command line) |
| `engine.py` | Update yt-dlp from PyPI from inside the app |
| `build.py` | Package the `.exe` with PyInstaller |
| `build_release.py` | Release for other people: modules compiled with Nuitka, no Keys tab, zipped |
| `tools/make_icon.py` | Regenerate the icon (needs Pillow) |
| `docs/images/` | Screenshots used in this README |

## Disclaimer

Use this tool only with content you own or have permission to download. Respect YouTube, Facebook, Douyin, Instagram and TikTok terms of service and applicable copyright law. This project is provided as-is for personal use.
