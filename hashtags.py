"""A new title and 5 viral TikTok hashtags for a video, for the market of the TikTok account, from Google's Gemini
(the grabber-hashtags skill, then the API with a free key from Google AI Studio). Standard library only."""
import json
import re
import urllib.error
import urllib.request

ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions"
API_REVISION = "2026-05-20"
# (model, Google Search): a free key gets no Google Search (429) and no 2.5 models (404) any more, so the models
# answer from what they know; the next one is tried when one is busy (503) or out of free requests (429)
ATTEMPTS = [("gemini-3.6-flash", False), ("gemini-3.8-flash", False), ("gemini-3.5-flash-lite", False)]
MARKETS = {"JP": "Japan", "US": "the United States", "KR": "South Korea", "VN": "Vietnam", "GB": "the United Kingdom",
           "DE": "Germany", "FR": "France", "TW": "Taiwan", "TH": "Thailand", "ID": "Indonesia", "PH": "the Philippines",
           "MY": "Malaysia", "SG": "Singapore", "CA": "Canada", "AU": "Australia", "BR": "Brazil", "MX": "Mexico"}
DEFAULT_PROMPT = (
    "I will send you the title of a video downloaded from YouTube. It is reposted on TikTok for the {market} market.\n"
    "1. Write a NEW short, catchy TikTok title for it (at most 80 characters) in the language TikTok users in "
    "{market} use. Do not copy or translate the old title word for word: rewrite it as a hook that makes people "
    "watch. No hashtags in the title.\n"
    "2. Pick 5 hashtags for it that are widely used and viral in {market}, not too niche, in their language.\n"
    "Answer with exactly two lines: the new title on line 1, the 5 hashtags separated by spaces on line 2. "
    "Nothing else.\n\n"
    "Old title: {title}")


class HashtagError(Exception):
    pass


def _ask(key, model, prompt, search, timeout=60):
    body = {"model": model, "input": prompt}
    if search:
        body["tools"] = [{"type": "google_search"}]
    req = urllib.request.Request(ENDPOINT, data=json.dumps(body).encode("utf-8"), method="POST", headers={
        "x-goog-api-key": key, "Content-Type": "application/json", "Api-Revision": API_REVISION})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def key_list(keys):
    """The keys as a list (a single key string is still accepted), blanks and repeats dropped."""
    keys = [keys] if isinstance(keys, str) else list(keys or [])
    out = []
    for k in (k.strip() for k in keys if isinstance(k, str)):
        if k and k not in out:
            out.append(k)
    return out


def masked(key):
    return f"…{key[-4:]}" if len(key) > 8 else "…"


_last_good = [0]  # the key that answered last: tried first next time, so a used-up key is not asked again and again


def attempts(keys):
    """(key number from 1, key, model) to try in order: every model on one key, then the next key. Gemini's free
    limits are per key and per model, so a key out of requests for one model may still answer with another."""
    keys = key_list(keys)
    if not keys:
        return
    start = _last_good[0] % len(keys)
    for i in list(range(start, len(keys))) + list(range(start)):
        for model, search in ATTEMPTS:
            yield i, keys[i], model, search


def worked(index):
    _last_good[0] = index


def _texts(obj):
    """Every "text" string in the answer, in order: the reply is the last one."""
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k == "text" and isinstance(v, str):
                yield v
            else:
                yield from _texts(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from _texts(v)


def parse(text, n=5):
    tags = []
    for t in re.findall(r"#[^\s#,、，。！？!?]+", text or ""):
        t = t.rstrip(".:;)]」』")
        if len(t) > 1 and t.lower() not in (x.lower() for x in tags):
            tags.append(t)
    return tags[:n]


def parse_title(text):
    """The new title in Gemini's answer: the first line that is not just hashtags ("" when there is none)."""
    for line in (text or "").splitlines():
        line = re.sub(r"#[^\s#]+", "", line).strip()
        line = re.sub(r"^(?:\*\*)?(?:new\s+)?(?:tiktok\s+)?title\s*[:：]\s*(?:\*\*)?", "", line, flags=re.I)
        line = line.strip().strip("*").strip().strip('"“”「」').strip()
        if line and not re.fullmatch(r"(?:\d+[.)]\s*)?(?:hashtags?)?\s*[:：]?", line, re.I):
            return re.sub(r"^\d+[.)]\s*", "", line)
    return ""


def generate(title, country, keys, template="", log=None):
    """(new title, 5 hashtags) for a video titled `title` on a TikTok account in `country` (JP, US…). The new title
    is "" when Gemini gave none (a custom prompt asking for hashtags only). `keys`: one Gemini key or several - when
    one is out of free requests or refused, the next one is used."""
    import gemini_web
    keys = key_list(keys)
    if not keys and not gemini_web.ready():
        raise HashtagError("Add your free Gemini API key in the Settings tab first.")
    if not (title or "").strip():
        raise HashtagError("Write the title first.")
    market = MARKETS.get((country or "").upper(), (country or "").upper() or "the worldwide")
    template = template or DEFAULT_PROMPT
    prompt = template.replace("{market}", market).replace("{country}", (country or "").upper())
    prompt = prompt.replace("{title}", title.strip()) if "{title}" in template else f"{prompt}\n\n{title.strip()}"
    answer = gemini_web.ask("hashtags", prompt, log=log or (lambda _m: None))
    tags = parse(answer)
    if tags:
        if log:
            log(f"Title and hashtags from the Gemini skill: {parse_title(answer)} {' '.join(tags)}")
        return parse_title(answer), tags
    if not keys:
        raise HashtagError("The Gemini skill did not give hashtags and there is no Gemini API key in the Settings tab.")
    last, codes, refused = None, [], set()
    for i, key, model, search in attempts(keys):
        if i in refused:
            continue
        name = f"key {i + 1}" if len(keys) > 1 else "the key"
        try:
            answer = _ask(key, model, prompt, search)
        except urllib.error.HTTPError as ex:
            detail = ex.read().decode("utf-8", "replace")[:300]
            if ex.code in (400, 401, 403) and re.search(r"API.?key|PERMISSION|UNAUTHENTICATED", detail, re.I):
                refused.add(i)
                last = f"{name} was refused"
                if log:
                    log(f"Hashtags: Gemini {name} ({masked(key)}) was refused - trying the next key")
                continue
            last = f"{model} with {name}: HTTP {ex.code} {detail}"
            codes.append(ex.code)
            if log:
                log(f"Hashtags: {last}")
            continue
        except (OSError, ValueError) as ex:
            last = f"{model} with {name}: {type(ex).__name__}"
            continue
        text = list(_texts(answer))[-1] if list(_texts(answer)) else ""
        tags = parse(text)
        if tags:
            worked(i)
            if log:
                log(f"Title and hashtags from {model}" + (f" ({name})" if len(keys) > 1 else "") +
                    (" with Google Search" if search else "") + f": {parse_title(text)} {' '.join(tags)}")
            return parse_title(text), tags
        last = f"{model}: no hashtags in the answer"
    if len(refused) == len(keys):
        raise HashtagError("The Gemini API key was refused - check it in the Settings tab." if len(keys) == 1 else
                           "Every Gemini API key was refused - check them in the Settings tab.")
    if codes and all(c == 429 for c in codes):
        raise HashtagError("Gemini's free limit is used up for now on every key - try again later, or add another key.")
    if codes and all(c in (429, 503) for c in codes):
        raise HashtagError("Gemini is busy right now - try again in a minute.")
    raise HashtagError(f"Gemini did not give hashtags ({last}).")


def append(caption, tags):
    """The caption with these tags at the end, replacing hashtags already at its end."""
    base = re.sub(r"(\s*#[^\s#]+)+\s*$", "", caption or "").rstrip()
    return f"{base} {' '.join(tags)}".strip()
