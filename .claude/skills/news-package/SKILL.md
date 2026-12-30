---
name: news-package
description: Write News packages for the app's News tab - vertical ~1-minute shorts telling a true, odd story about a real person (like the "Tạp Hoá Người Lười" shorts), with real photos/clips of the story cut with meme reaction clips. Use whenever the user gives a news story or person for a News video, or asks for a News package to paste into the app.
---

# Writing a News package

The user pastes the package into the app's News tab (or opens the .json file) and renders. The app voices the
narration in AI Studio, times every word with Whisper, starts each shot on its cue words, and builds the video
(`news.py`): paper background, a rounded card holding the pictures, a small line on top, big captions lit word by
word, and a title bar at the bottom that fills as the video plays.

Nothing is searched by the app: **you find, download and check every picture and clip**, and the package names
the files. The picture must match the sentence exactly (the same rule as the Cast tab: no stand-ins).

## Steps

1. **Story.** A true, recent, odd story about a real person. Check every fact (names, numbers, dates, votes) in
   at least one reliable source and keep the links in the package's `sources`. Never invent a detail; if a fact
   can't be checked, leave it out.
2. **Narration** (`script`), in the channel's language (`lang`, default "vi"), 200–240 words (~55–60 s):
   - Opens on the person: "Đây là Angela." then who they are in one line.
   - The odd turn, the details that make people laugh, the outcome with its real number.
   - Ends on a one-line punch ("Xin chúc mừng Angela.").
   - Light, teasing tone; no insults, nothing sexual, nothing about a private person's family that isn't public.
3. **Pictures.** Fast: one shot per 0.7–2 s of narration (~35–45 shots). Entertainment first, the pictures need
   not match the story 100% (user, 2026-12-23, reference "Thảo Baby" short by Tạp Hoá Người Lười):
   - about half: real photos and clips of the person and the event (news photos, their own posts, TV reports), on
     the names, the numbers and the ending;
   - the other half: cutaway clips that act out a word or phrase literally or as a pun: "đè bẹp" → a steamroller,
     "xuyên không" → a time tunnel, "tã giấy" → a baby dancing in a diaper, "trượt" → a man slipping on a banana
     peel, "đọc trọn" → a fast-talking auctioneer, "cứu rỗi" → light through clouds, "300.000 người theo dõi" →
     a concert crowd. Stock clips, viral clips, old silent films, famous film scenes;
   - every 4–6 shots a green-screen meme reaction (shock, laughing, clapping) laid over a real shot;
   - `split` for a comparison (winner / loser, mother / son, then / now);
   - download into `<mediaDir>\` and look at each one before using it. No other channel's logo, watermark or burned-in
     subtitles: crop them off or pick another source.
4. **Package** (JSON):
   ```json
   {"kind": "news", "title": "Vương Phi xuyên không ứng cử nghị viên", "lang": "vi",
    "headline": "VƯƠNG PHI XUYÊN KHÔNG TRANH CỬ NGHỊ VIÊN",
    "top": "<short line above the card, optional>", "watermark": "<channel name, optional>",
    "voice": "NamMinh", "voiceRate": "+20%", "voicePitch": "-4Hz",
    "mediaDir": "C:\\Users\\…\\Downloads\\shorts\\News\\<story>\\media",
    "sources": ["https://…"],
    "script": "…",
    "shots": [
      {"cue": "Đây là Angela", "media": "angela_office.jpg"},
      {"cue": "Angela là một", "media": "angela_dance.mp4", "ss": 3.5},
      {"cue": "nhưng khi chứng kiến", "media": "candidate.jpg", "over": {"media": "meme_stare.mp4", "ss": 12}},
      {"cue": "Kết quả với", "media": "result_board.jpg", "fit": "fit"}]}
   ```
   - `cue`: the first words of the shot, copied exactly from the script, in order (the first shot starts at 0).
   - `media`: a file in `mediaDir` (or an absolute path). Pictures get a slow push-in; clips play from `ss`.
   - A picture taller than about 4:5 fills the card; a wider one sits in the upper middle on a blurred copy of
     itself. `"fit": "cover"` or `"fit": "fit"` forces one or the other.
   - `voice`: "NamMinh" (default, the male Edge voice the user picked, 2026-12-23, +20% speed, -4Hz pitch) or
     "HoaiMy" are read by Microsoft Edge (edge-tts, no sign-in); any other name is an AI Studio voice with
     `voiceStyle`.
   - `split`: `{"media", "ss", "crop"}`, a second picture: the card splits, `media` on top and this one below.
   - `over`: a meme band laid across the lower middle of the card, over the shot's picture. With `"key": true`
     the meme is a green-screen clip: the person alone stands on the title bar (use green-screen memes, e.g.
     "Green Screens by CreatorSet" uploads).
   - `crop`: `[x0, y0, x1, y1]` (fractions of the frame) on `media` or `over`: cut off TV news logos, tickers
     and burned-in text. A wide picture then loses its sides to fill 60% of the card, so centre the crop on the
     person.
   - TV news reports cut every 2–4 s: a shot that outlasts its scene shows the next one (another person). After
     voicing, time the shots and scan every shot over its real length for scene cuts; move `ss`, split the
     sentence into two shots, or use a still (a frame saved as .jpg gets a push-in).
   - Never use the same moment twice; vary close-ups, wide shots and memes.
5. **Check:** `.venv\Scripts\python.exe news.py check <package.json>` (the files must exist). Save the package as
   `Downloads\shorts\News\packages\<title>.json`, with the title, description and hashtags to copy.
