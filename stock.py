"""Stock footage for Story video: real moving shots (places, crowds, objects) between the AI pictures of the
character, from Pixabay (free licence, commercial use, no credit needed in the video; one clip per scene, not
mass downloads).

Gemini picks which scenes get footage and what to search; the clips are searched vertical (9:16) and saved in the
project folder, so a render that runs again keeps them.
"""
import json
import os
import re
import urllib.error
import urllib.parse
import urllib.request

PIXABAY_VIDEOS = "https://pixabay.com/api/videos/"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36"

SHARE = 0.25  # at most this share of the scenes shows stock footage: the moving pictures carry the video

BROLL_PROMPT = """You edit a vertical biography / story video (TikTok, Shorts). Most scenes show an AI picture of the
main character (and the pictures move). For variety, about 1 scene in 4 - no more - should instead show real stock footage that
illustrates what the narration says (a place, a crowd, an object, a moment) - footage that can be found on a free
stock video site.

Rules:
- Never scene 1 (the hook shows the character), never the last scene (the ending shows him), never a scene that
  introduces the character ("This is ..."), never a scene that is about the character's own face, feeling or a
  specific action only he does.
- Good: places (a city, a stadium, a small town, an office), crowds, money, newspapers, screens, nature, sports
  action seen from far, time passing (clock, calendar), objects named in the narration.
- Never two stock scenes in a row when you can avoid it.
- "queries": 3 searches for the same scene, from specific to broad - a free stock site has common shots only, so
  the 3rd one is a very common stock subject that fits the mood: crowd, city night, fireworks, sky clouds, sunrise,
  ocean, mountains, road, rain, money, phone, laptop, office, newspaper, clock, ball, running, applause
  (e.g. "stadium floodlights rain night", "stadium night lights", "rain night").
  Each: 2-4 plain English words, the MAIN SUBJECT FIRST as one common noun (the thing that must be in the shot),
  then details. No person names, no brands, no team or company names, no logos.

Scenes (number: narration | picture):
{scenes}

Answer with JSON only: {{"broll": [{{"scene": 3, "queries": ["...", "...", "..."]}}]}}"""


class StockError(Exception):
    pass


def plan_broll(scenes, gemini_keys, log=lambda _m: None):
    """{scene index: "query 1 | query 2 | query 3"} (specific to broad) for at most a quarter of the scenes (Gemini,
    every key in turn; extra picks are dropped, evenly). {} when no key answers."""
    import hashtags
    import story
    lines = "\n".join(f"{i + 1}: {s.get('text', '').strip()} | {s.get('visual', '').strip()[:160]}"
                      for i, s in enumerate(scenes))
    prompt = BROLL_PROMPT.format(scenes=lines)

    def picks(raw):
        out = {}
        for b in raw.get("broll") or []:
            n = int(b.get("scene") or 0)
            qs = [re.sub(r"[\s|]+", " ", str(q)).strip()[:60] for q in (b.get("queries") or [b.get("query")]) if q]
            if 2 <= n <= len(scenes) and qs:
                out[n - 1] = " | ".join(dict.fromkeys(q for q in qs if q))
        limit = int(len(scenes) * SHARE + 0.5)
        if len(out) > limit:  # keep picks spread over the video
            keys = sorted(out)
            keep = {keys[round(k * (len(keys) - 1) / max(limit - 1, 1))] for k in range(limit)} if limit else set()
            out = {k: v for k, v in out.items() if k in keep}
        log(f"Stock footage: {len(out)} of {len(scenes)} scenes")
        return out
    import gemini_web
    text = gemini_web.ask("stock-broll", prompt, log=log)
    if text:
        try:
            return picks(story._json_from(text))
        except Exception as ex:  # noqa: BLE001 - not JSON: the API keys
            log(f"Stock footage plan: the Gemini skill's answer could not be read ({type(ex).__name__})")
    for i, key, model, _ in hashtags.attempts(hashtags.key_list(gemini_keys)):
        try:
            out = picks(story._json_from(list(hashtags._texts(hashtags._ask(key, model, prompt, False)))[-1]))
            hashtags.worked(i)
            return out
        except Exception as ex:  # noqa: BLE001 - busy, out of requests, bad JSON: next key / model
            log(f"Stock footage plan: Gemini {model} failed ({type(ex).__name__})")
    log("Stock footage: no Gemini key answered - every scene keeps its picture")
    return {}


def _get_json(url, headers):
    req = urllib.request.Request(url, headers={"User-Agent": UA, **headers})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.load(resp)


def search(key, query, min_seconds, avoid=()):
    """(video id, file url, duration) of the clip that best shows `query`, or None. The query's first word is its
    main subject and must be among the clip's tags (tags match words, not meaning: "gold" and "cup" are in a clip of
    beer); then the most query words in its tags, at least `min_seconds` long, vertical (the render crops the middle
    of a landscape one), Pixabay's order; never a clip already in this video. At least two query words must be in
    its tags. When nothing fits, the search is tried again with the first two words."""
    words = re.findall(r"[a-z]+", query.lower())
    if not words:
        return None
    best = None
    need = min(2, len(set(words)))  # one shared tag is a guess (a music stand tagged "stadium")
    for q in dict.fromkeys([" ".join(words), " ".join(words[:2])]):  # broader the second time
        best = _search(key, q, words[0], set(words), need, min_seconds, avoid)
        if best:
            break
    return best[1:] if best else None


def _has(tags, word):
    """`word` among the tags, plural or singular ("trophy" ~ "trophies", "crowd" ~ "crowds")."""
    stem = word[:-1] if len(word) > 4 and word.endswith("s") else word
    return any(t == word or t.startswith(stem) for t in tags)


def _search(key, query, subject, words, need, min_seconds, avoid):
    """(score, video id, file url, duration) of the best hit for `query` that shows `subject`, scored against
    `words`, or None."""
    url = PIXABAY_VIDEOS + "?" + urllib.parse.urlencode({"key": key, "q": query[:100], "per_page": 20,
                                                         "safesearch": "true", "video_type": "film"})
    try:
        data = _get_json(url, {})
    except urllib.error.HTTPError as ex:
        if ex.code in (400, 401, 403):
            raise StockError("Pixabay refused the API key - check it in the Settings tab > Stock footage") from None
        if ex.code == 429:
            raise StockError("Pixabay: too many searches in a minute - try again shortly") from None
        raise StockError(f"Pixabay search failed: HTTP {ex.code}") from None
    best = None
    for rank, v in enumerate(data.get("hits") or []):
        if v.get("id") in avoid:
            continue
        sizes = [f for f in (v.get("videos") or {}).values() if f.get("url") and f.get("width") and f.get("height")]
        vertical = [f for f in sizes if f["height"] > f["width"] and f["height"] >= 1280]
        pool = vertical or [f for f in sizes if f["height"] >= 1080]
        if not pool:
            continue
        f = min(pool, key=lambda f: abs(max(f["width"], f["height"]) - 1920))  # about 1080p, not 4K
        dur = float(v.get("duration") or 0)
        # what it shows first (the query's words in its tags), then long enough, then vertical, then Pixabay's order
        tags = set(re.findall(r"[a-z]+", (v.get("tags") or "").lower()))
        if not _has(tags, subject) or sum(1 for w in words if _has(tags, w)) < need:
            continue
        score = (sum(1 for w in words if _has(tags, w)), dur >= min_seconds, bool(vertical), -rank)
        if best is None or score > best[0]:
            best = (score, v["id"], f["url"], dur)
    return best


def download(url, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    tmp = dst + ".part"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=120) as resp, open(tmp, "wb") as f:
        while True:
            chunk = resp.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)
    os.replace(tmp, dst)
    return dst
