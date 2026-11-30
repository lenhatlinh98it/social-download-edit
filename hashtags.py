"""5 viral TikTok hashtags for a video title and the market of the TikTok account, from Google's Gemini API
(free key from Google AI Studio). Standard library only."""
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
    "I will send you a video title. Research and send me 5 hashtags for a TikTok video on that topic. "
    "The hashtags must be widely used and viral, not too niche. The video is for the {market} market: use the "
    "hashtags TikTok users in {market} actually use, in their language.\n"
    "Answer with only the 5 hashtags on one line, separated by spaces.\n\n"
    "Video title: {title}")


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


def generate(title, country, keys, template="", log=None):
    """5 hashtags for `title` on a TikTok account in `country` (JP, US…). `keys`: one Gemini key or several - when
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
    tags = parse(gemini_web.ask("hashtags", prompt, log=log or (lambda _m: None)))
    if tags:
        if log:
            log(f"Hashtags from the Gemini skill: {' '.join(tags)}")
        return tags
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
        tags = parse(list(_texts(answer))[-1] if list(_texts(answer)) else "")
        if tags:
            worked(i)
            if log:
                log(f"Hashtags from {model}" + (f" ({name})" if len(keys) > 1 else "") +
                    (" with Google Search" if search else "") + f": {' '.join(tags)}")
            return tags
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
