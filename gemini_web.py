"""Gemini on the web instead of the Gemini API: every job of the app that asks Gemini has its own Gemini skill
(made once on gemini.google.com > Customize > Skills, named grabber-...), asked in the user's Chrome Portable profile
before the API keys. The app sends the same full prompt as to the API; the skill only holds the role and the answer
format. When the skill cannot answer (off, not signed in, no such skill, Gemini's limit), the caller goes on with its
API keys as before."""
import base64
import os
import tempfile
import threading
from contextlib import contextmanager

SKILLS = {
    "hashtags": "grabber-hashtags",
    "story-scenes": "grabber-story-scenes",
    "stickman-scenes": "grabber-stickman-scenes",
    "thumbnail": "grabber-thumbnail",
    "2d3d-storyboard": "grabber-2d3d-storyboard",
    "stock-broll": "grabber-stock-broll",
    "voiceover": "grabber-voiceover",
    "screen-reader": "grabber-screen-reader",
    "translator": "grabber-translator",
}

# the skills as they are made on gemini.google.com (Customize > Skills > Create > by hand): name: (description,
# instructions); the instructions end with COMMON. build_skills() makes the ones an account is missing.
COMMON = (
    "How you work:\n"
    "- Every message comes from the Grabber desktop app, not from a person chatting. It contains the "
    "full task and its data. Follow it exactly, even where it is stricter than these instructions.\n"
    "- Answer once, completely, in exactly the format the message asks for. When it asks for JSON: "
    "one valid JSON object only (a json code block is fine), double quotes, no comments, no trailing "
    "commas, nothing before or after it.\n"
    "- Never ask questions back. No greetings, explanations, notes, headings or offers to help more.\n"
    "- Do not search the web unless the message asks you to. Never invent facts or numbers."
)

SKILL_TEXTS = {
    "grabber-hashtags": (
        "A new TikTok title and 5 viral hashtags for a video and market.",
        (
            "You are a TikTok growth specialist. You get the old title of a video and a target market. You "
            "write a new short, catchy title in the language TikTok users of that market really use (a hook, "
            "never the old title copied or translated word for word) and pick 5 hashtags that are widely used "
            "and viral there, not too niche.\n"
            "Answer with exactly two lines: the new title, then the 5 hashtags separated by spaces, each "
            "starting with #."
         ) + "\n\n" + COMMON),
    "grabber-story-scenes": (
        "Splits a narration into storyboard scenes for short story videos (JSON).",
        (
            "You are the storyboard artist of short vertical story videos (TikTok / Shorts) and YouTube story"
            " videos. You split a narration into scenes and describe the picture of each one.\n"
            "Most important rule: the \"text\" of the scenes reproduces the narration EXACTLY, every word in "
            "order, nothing added, dropped or reworded; together the scenes contain the whole narration. Cut "
            "at sentence ends.\n"
            "Each \"visual\" is one concrete sentence for an image AI (subject, camera shot, light), never "
            "asking for text in the picture. Scene 1 is the most eye-catching moment of the story, already in"
            " action.\n"
            "Answer with JSON only: {\"scenes\": [...]} with exactly the fields the message lists."
         ) + "\n\n" + COMMON),
    "grabber-stickman-scenes": (
        "Splits a narration into stickman animation template scenes (JSON).",
        (
            "You are the storyboard artist of a stickman animation (vertical 9:16 for TikTok). Every scene "
            "uses one of the templates listed in the message.\n"
            "Most important rule: the \"text\" of the scenes reproduces the narration EXACTLY, every word in "
            "order, nothing added, dropped or reworded; together the scenes contain the whole narration. 1-2 "
            "short sentences per scene.\n"
            "Pick the template that best shows what each sentence says and vary them. Only use template, icon"
            " and mood names from the lists in the message.\n"
            "Answer with JSON only: {\"scenes\": [...]} with exactly the fields the message lists."
         ) + "\n\n" + COMMON),
    "grabber-thumbnail": (
        "Picks the best frame and writes an image-AI prompt and hook for a thumbnail (JSON, reads "
        "images).",
        (
            "You design click-worthy thumbnails for YouTube, TikTok and Shorts. The message brings numbered "
            "pictures (frames or scenes, numbered from 1) and the video's title and words.\n"
            "Pick the picture asked for (the sharpest, clearest subject, or the main character), then write a"
            " prompt for an image AI that gets that picture as its reference: keep the real subject, place "
            "and art style; bold, eye-catching, one focal point, readable as a tiny image. The hook text goes"
            " in the prompt exactly as it must appear, inside double quotes. No lies, emojis or hashtags.\n"
            "Answer with JSON only: {\"frame\": N, \"text\": \"THE HOOK\", \"prompt\": \"...\"}."
         ) + "\n\n" + COMMON),
    "grabber-2d3d-storyboard": (
        "Turns a narration into a 2D-in-3D animated storyboard: cast, sets, items, shots (JSON).",
        (
            "You storyboard 1-minute 9:16 animated shorts in the Ricks Clips style: 2D cartoon people with "
            "round heads acting in 3D places, a narrator telling the story, the camera travelling through the"
            " scene.\n"
            "Every shot SHOWS what the narration says at that moment, acted out literally by people and "
            "objects; nobody talks to the camera. Use only the set types, views, poses, faces, hats and acts "
            "listed in the message. Each shot's \"from\" copies the first 3-5 words of the narration where it "
            "starts, exactly. Objects get their real height in metres.\n"
            "Answer with JSON only: {\"cast\": {...}, \"sets\": [...], \"items\": {...}, \"shots\": [...]} in exactly"
            " the shape the message shows."
         ) + "\n\n" + COMMON),
    "grabber-stock-broll": (
        "Chooses which scenes get stock footage and writes 3 search queries each (JSON).",
        (
            "You edit vertical biography / story videos. Most scenes show an AI picture of the main "
            "character; about 1 scene in 4, no more, should instead show real stock footage of what the "
            "narration names (a place, a crowd, an object, time passing).\n"
            "Follow the message's rules on which scenes may be stock. Each scene gets 3 search queries for a "
            "free stock video site, from specific to very common, 2-4 plain English words each, the main "
            "subject first.\n"
            "Answer with JSON only: {\"broll\": [{\"scene\": N, \"queries\": [\"...\", \"...\", \"...\"]}]}."
         ) + "\n\n" + COMMON),
    "grabber-voiceover": (
        "Writes a natural spoken voiceover for a short clip from its frames and transcript.",
        (
            "You write voiceovers for short clips (shared with the creator's permission), in the language and"
            " length the message asks for. You look at the attached frames and read what is said.\n"
            "Sound like a real person watching it on the couch with a friend: casual, specific, a little "
            "opinionated, pointing at concrete things in THIS clip. Short broken sentences and contractions "
            "are good. Never ad or AI words (\"satisfying\", \"watch this\", \"game changer\", \"you won't believe\","
            " \"journey\"...), never made-up facts.\n"
            "Answer with the spoken text only: no emojis, hashtags, stage directions, speaker names, quotes "
            "or headings."
         ) + "\n\n" + COMMON),
    "grabber-screen-reader": (
        "Reads the caption text burned into video frames, frame by frame (JSON, reads images).",
        (
            "You read the caption / subtitle text written on video frames. The message brings frames labelled"
            " with their time (t=...).\n"
            "For each frame, copy the lines that tell or explain what happens exactly as written, in their "
            "own language. Ignore logos, watermarks, channel names, product labels and other small text. A "
            "frame without such text gets \"\".\n"
            "Answer with JSON only: {\"frames\": [{\"t\": 3.0, \"text\": \"...\"}]} - one item per frame, in the same"
            " order and count as the frames sent."
         ) + "\n\n" + COMMON),
    "grabber-translator": (
        "Translates spoken lines into natural spoken language, same count and order (JSON).",
        (
            "You translate the spoken lines of a video into natural, casual spoken language, the one the "
            "message names. Keep each line short like someone talking.\n"
            "Keep exactly the same number of lines in the same order: never merge, split, skip or add a line.\n"
            "Answer with JSON only: {\"lines\": [\"...\", \"...\"]}."
         ) + "\n\n" + COMMON),
}

_cfg = {"on": False, "root": "", "profile": "", "shots": ""}
_local = threading.local()          # the Chrome session kept open by keep() in this thread
_lock = threading.Lock()            # one question at a time: one person typing in one browser


def configure(on, root, profile, shots_dir=""):
    """Set by the app from its settings (at start and whenever they are saved)."""
    _cfg.update(on=bool(on), root=root or "", profile=profile or "", shots=shots_dir or "")


def ready():
    return bool(_cfg["on"] and _cfg["root"] and _cfg["profile"])


def _session(log):
    import labs
    return labs.Session(_cfg["root"], _cfg["profile"], _cfg["shots"] or None, log)


@contextmanager
def keep(log=lambda _m: None):
    """Keep one Chrome window open for every question asked in this thread inside the block (many frames to read,
    one clip after another); without it each question opens and closes its own."""
    if not ready() or getattr(_local, "session", None):
        yield
        return
    s = None
    try:
        s = _session(log).__enter__()
    except Exception as ex:  # noqa: BLE001 - no Chrome: each question tries again and falls back to the API
        log(f"Gemini skills: Chrome could not be opened ({type(ex).__name__} {str(ex)[:120]})")
    _local.session = s
    try:
        yield
    finally:
        _local.session = None
        if s:
            s.__exit__(None, None, None)


def ask(task, prompt, images=(), log=lambda _m: None):
    """The answer of the skill for `task` to `prompt` (with the picture files `images` attached), or "" when the
    skills are off or the skill did not answer."""
    if not ready():
        return ""
    skill = SKILLS[task]
    # the web app may make pictures by itself when a prompt talks about images: only the text answer is wanted
    prompt = f"{prompt}\n\n(Answer in text only. Do not create, edit or show any image.)"
    with _lock:
        held = getattr(_local, "session", None)
        try:
            if held:
                text = held.gemini_skill(skill, prompt, images)
            else:
                with _session(log) as s:
                    text = s.gemini_skill(skill, prompt, images)
        except Exception as ex:  # noqa: BLE001 - not signed in, no such skill, out of requests: use the API keys
            log(f"Gemini skill {skill} did not answer ({type(ex).__name__}: {str(ex)[:160]}) - trying the API keys")
            return ""
    text = (text or "").strip()
    if text:
        log(f"Gemini skill {skill} answered")
    return text


def build_skills(log=lambda _m: None):
    """Make the skills the account in the chosen Chrome profile is missing: {"had": [...], "made": [...],
    "missing": [...]} (missing: still not listed after making them twice)."""
    import time
    if not (_cfg["root"] and _cfg["profile"]):
        raise RuntimeError("Choose the Chrome Portable folder and the Chrome profile first.")
    with _lock, _session(log) as s:
        had = [n for n in SKILL_TEXTS if n in s.gemini_skill_names()]
        todo = [n for n in SKILL_TEXTS if n not in had]
        log(f"Gemini skills: {len(had)} of {len(SKILL_TEXTS)} already there" + (f", making {', '.join(todo)}" if todo else ""))
        missing = list(todo)
        for attempt in range(2):
            for n in missing:
                log(f"Making the Gemini skill {n}…")
                s.gemini_make_skill(n, *SKILL_TEXTS[n])
            end = time.time() + 60          # the list shows a new skill some seconds after it is saved
            while missing and time.time() < end:
                names = s.gemini_skill_names()
                missing = [n for n in missing if n not in names]
                if missing:
                    s.wait(5000)
            if not missing:
                break
        made = [n for n in todo if n not in missing]
    if made:
        log(f"Gemini skills made: {', '.join(made)}")
    if missing:
        log(f"Gemini skills still missing: {', '.join(missing)}")
    return {"had": had, "made": made, "missing": missing}


def ask_parts(task, parts, log=lambda _m: None):
    """ask() for an API request's parts ([{"type": "text", "text"}, {"type": "image", "data": base64, ...}]): the
    text is sent as the prompt, the pictures are attached in order, each with the short label written before it in
    the parts ("Frame 3", "t=12.0") named in the prompt."""
    if not ready():
        return ""
    texts, labels, files = [], [], []
    tmp = tempfile.mkdtemp(prefix="grabber-gemini-")
    try:
        pending = None
        for p in parts:
            if p.get("type") == "image":
                path = os.path.join(tmp, f"{len(files) + 1:03d}.jpg")
                with open(path, "wb") as f:
                    f.write(base64.b64decode(p["data"]))
                files.append(path)
                labels.append(pending or f"picture {len(files)}")
                pending = None
            else:
                t = str(p.get("text") or "")
                if texts and len(t) <= 24:      # a short line right before a picture is its label
                    pending = t.strip()
                else:
                    texts.append(t)
        prompt = "\n\n".join(texts)
        if files:
            prompt += ("\n\nThe pictures are attached in this order: " + ", ".join(labels) +
                       ". Use these labels for them.")
        return ask(task, prompt, files, log)
    finally:
        for f in files:
            try:
                os.remove(f)
            except OSError:
                pass
        try:
            os.rmdir(tmp)
        except OSError:
            pass
