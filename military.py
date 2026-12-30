"""Military tab (owner edition): 16:9 documentary history videos from public-domain US government films.

The script is plain narration with a few [tags]. Edge reads it (the word timings come with the voice, no Whisper),
the shots are cut on the sentences, each shot's footage is picked on archive.org (US government films, public
domain) from the film's own preview frames, and a headless Chrome draws the texts: subtitles, labels, quote cards,
the footage's source line and split screens.

Tags (anywhere in the script, from that word on):
  [footage: corduroy road, military roads]   what to look for on archive.org (comma = alternatives)
  [clip: gov.dod.dimoc.29327 @ 7:30]          this exact film and time for the next shot
  [label: LOCAL MATERIALS | overcome obstacles in wartime]   white title plate (+ a small line)
  [alert: NOT UNIVERSAL]                      red title plate
  [quote: US ARMY FM 18-24 · NOV 1944 | Expedient solution for mud holes…]   a quoted document
  [split: RANDOM LOGS | ENGINEERED PATTERN | UNEVEN SINKING]   two films side by side, a red line between
  [title: CORDUROY ROADS]                     a big centred title
"""
import base64
import concurrent.futures
import hashlib
import json
import os
import re
import subprocess
import time
import urllib.parse
import urllib.request

W, H, FPS = 1920, 1080, 30
NOWIN = getattr(subprocess, "CREATE_NO_WINDOW", 0)
UA = {"User-Agent": "GrabberApp/1.0 (archive footage search)"}
IMAGES = (".jpg", ".jpeg", ".png", ".webp", ".bmp")
VOICES = {"Christopher (US, deep)": "en-US-ChristopherNeural", "Guy (US)": "en-US-GuyNeural",
          "Eric (US)": "en-US-EricNeural", "Roger (US)": "en-US-RogerNeural", "Steffan (US)": "en-US-SteffanNeural",
          "Brian (US)": "en-US-BrianMultilingualNeural", "Andrew (US)": "en-US-AndrewMultilingualNeural",
          "Ryan (UK)": "en-GB-RyanNeural", "Thomas (UK)": "en-GB-ThomasNeural"}
KINDS = ("footage", "clip", "label", "alert", "quote", "split", "title")
TAG = re.compile(r"\[(\w+)\s*(?::\s*([^\]]*))?\]")
SPLIT_BOX = [(90, 110, 840, 630), (990, 110, 840, 630)]   # x, y, w, h of the two panels (4:3, as the films are)


class Cancelled(Exception):
    pass


def _run(cmd, what):
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=NOWIN)
    if r.returncode:
        raise RuntimeError(f"ffmpeg ({what}): " + (r.stderr or "")[-400:])
    return r


# ---------- the script ----------
def parse(text):
    """(spoken text, [(kind, [args], word index)]). ValueError names an unknown tag."""
    tags, n, out = [], 0, []
    for para in re.split(r"\n\s*\n", (text or "").strip()):
        pos, parts = 0, []
        for m in TAG.finditer(para):
            parts.append(para[pos:m.start()])
            n += len(para[pos:m.start()].split())
            kind = m.group(1).lower()
            if kind not in KINDS:
                raise ValueError(f"Unknown tag [{m.group(1)}] - use one of: " + ", ".join(KINDS))
            tags.append((kind, [a.strip() for a in (m.group(2) or "").split("|")], n))
            pos = m.end()
        parts.append(para[pos:])
        n += len(para[pos:].split())
        line = " ".join(" ".join(parts).split())
        if line:
            out.append(line)
    spoken = "\n\n".join(out)
    if len(spoken.split()) < 5:
        raise ValueError("Write the narration first (a few sentences at least).")
    return spoken, tags


def voice_key(spoken, voice, rate, pitch):
    return hashlib.sha1(f"{spoken}|{voice}|{rate}|{pitch}".encode("utf-8")).hexdigest()[:16]


def narrate(ffmpeg, spoken, dst, voice, rate="+0%", pitch="+0Hz", log=lambda _m: None, should_cancel=lambda: False):
    """Edge reads the script into dst (wav). Returns the script's words [(t0, t1, word)], timed by the voice itself."""
    import asyncio
    import edge_tts

    async def go(mp3):
        heard = []
        c = edge_tts.Communicate(spoken, VOICES.get(voice, voice), rate=rate, pitch=pitch, boundary="WordBoundary")
        with open(mp3, "wb") as f:
            async for ch in c.stream():
                if ch["type"] == "audio":
                    f.write(ch["data"])
                elif ch["type"] == "WordBoundary":
                    heard.append((ch["offset"] / 1e7, (ch["offset"] + ch["duration"]) / 1e7, ch["text"]))
        return heard
    mp3 = os.path.splitext(dst)[0] + ".edge.mp3"
    for attempt in range(10):
        if should_cancel():
            raise Cancelled()
        try:
            heard = asyncio.run(go(mp3))
            if heard and os.path.getsize(mp3) > 1000:
                break
        except Exception as e:      # noqa: BLE001 - every edge-tts / network error is asked again
            log(f"Edge voice: {type(e).__name__}, asking again ({attempt + 1}/10)")
        time.sleep(3)
    else:
        raise RuntimeError("The Edge voice service kept refusing - try again later or pick another voice")
    _run([ffmpeg, "-v", "error", "-y", "-i", mp3, "-ac", "1", "-ar", "48000", dst], "the voice")
    os.remove(mp3)
    return align(heard, spoken.split())


def _norm(w):
    return re.sub(r"[^\w]", "", w.lower())


def align(heard, script_words):
    """One (t0, t1, word) per script word: the voice's timings on the script's own spelling."""
    import difflib
    sm = difflib.SequenceMatcher(None, [_norm(h[2]) for h in heard], [_norm(w) for w in script_words], autojunk=False)
    out = [None] * len(script_words)
    for tag, i1, i2, j1, j2 in sm.get_opcodes():
        if tag == "equal":
            for a, b in zip(range(i1, i2), range(j1, j2)):
                out[b] = (heard[a][0], heard[a][1], script_words[b])
        elif i2 > i1 and j2 > j1:   # "1944" read as two words, "18-24" as three: spread the time over the words
            t0, t1, n = heard[i1][0], heard[i2 - 1][1], j2 - j1
            for k, b in enumerate(range(j1, j2)):
                out[b] = (t0 + (t1 - t0) * k / n, t0 + (t1 - t0) * (k + 1) / n, script_words[b])
    last = 0.0
    for b, w in enumerate(out):   # a word the voice didn't mark: right after the one before
        if w is None:
            out[b] = (last, last + 0.15, script_words[b])
        last = out[b][1]
    return out


def _ends_sentence(w):
    return w.rstrip("\"')”’").endswith((".", "!", "?"))


def plan_shots(words, tags, title, short=3.0, long_=6.5):
    """[{t0, t1, text, query, split?, pin?}]: shots cut on sentences (3-6.5 s), a new shot on every footage / clip /
    split tag."""
    n = len(words)
    query = title
    starts = {}            # word index -> what the shot starting there needs
    for kind, args, at in tags:
        at = min(at, n - 1)
        if kind == "footage":
            starts.setdefault(at, {})["query"] = ", ".join(a for a in args if a) or title
        elif kind == "clip":
            m = re.match(r"\s*([\w.\-]+)\s*(?:@\s*([\d:.]+))?", args[0] if args else "")
            if m:
                t = 0.0
                for part in (m.group(2) or "0").split(":"):
                    t = t * 60 + float(part or 0)
                starts.setdefault(at, {})["pin"] = {"id": m.group(1), "t": t}
        elif kind == "split":
            starts.setdefault(at, {})["split"] = (args + ["", "", ""])[:3]
    bounds = [0] + sorted(i for i in starts if i > 0)
    shots = []
    for k, b0 in enumerate(bounds):
        b1 = bounds[k + 1] if k + 1 < len(bounds) else n
        need = starts.get(b0, {})
        query = need.get("query", query)
        if need.get("split"):   # the split lasts to its sentence's end; the rest of the part goes on as usual
            e = b0
            while e < b1 - 1 and not _ends_sentence(words[e][2]):
                e += 1
            shots.append({"a": b0, "b": e + 1, "query": query, "split": need["split"]})
            if need.get("pin"):
                shots[-1]["pin"] = need["pin"]
            b0, need = e + 1, {}
            if b0 >= b1:
                continue
        cur = b0
        first = True
        while cur < b1:
            end = cur
            # grow sentence by sentence while the shot is shorter than `short`
            while True:
                e = end
                while e < b1 - 1 and not _ends_sentence(words[e][2]):
                    e += 1
                end = e + 1
                if end >= b1 or words[end - 1][1] - words[cur][0] >= short:
                    break
            # a long sentence: cut it at a comma (or any word) near 4.5 s
            while words[end - 1][1] - words[cur][0] > long_:
                best = None
                for j in range(cur + 1, end - 1):
                    d = words[j][1] - words[cur][0]
                    if 2.5 <= d <= long_ - 1:
                        score = abs(d - 4.5) - (1.5 if words[j][2].endswith((",", ";", ":", "—")) else 0)
                        if best is None or score < best[0]:
                            best = (score, j)
                if not best:
                    break
                shots.append({"a": cur, "b": best[1] + 1, "query": query})
                if first and need.get("pin"):
                    shots[-1]["pin"] = need["pin"]
                    first = False
                cur = best[1] + 1
            if end - cur > 0:
                if shots and words[end - 1][1] - words[cur][0] < 1.6 and shots[-1]["b"] == cur and not shots[-1].get("split") \
                        and (not first or not need):
                    shots[-1]["b"] = end   # a short tail joins the shot before
                else:
                    shots.append({"a": cur, "b": end, "query": query})
                    if first and need.get("pin"):
                        shots[-1]["pin"] = need["pin"]
                first = False
            cur = end
    for k, s in enumerate(shots):
        s["t0"] = 0.0 if k == 0 else words[s["a"]][0]
        s["text"] = " ".join(w[2] for w in words[s["a"]:s["b"]])
    for k, s in enumerate(shots):
        s["t1"] = shots[k + 1]["t0"] if k + 1 < len(shots) else words[-1][1] + 1.2
    return shots


def overlays(words, tags, shots):
    """The texts over the video, each [kind, data, t0, t1] (subtitles, labels, quotes, titles, source lines, split
    frames)."""
    n = len(words)
    end = shots[-1]["t1"]

    def sentence_end(i):
        while i < n - 1 and not _ends_sentence(words[i][2]):
            i += 1
        return words[i][1]
    out = []
    for kind, args, at in tags:
        at = min(at, n - 1)
        t0 = words[at][0]
        if kind in ("label", "alert"):
            out.append([kind, args[:2], t0, min(max(sentence_end(at) + 0.5, t0 + 2.5), t0 + 5.0)])
        elif kind == "quote":
            out.append([kind, args[:2], t0, min(max(sentence_end(at) + 0.8, t0 + 4.0), t0 + 9.0)])
        elif kind == "title":
            out.append([kind, args[:2], t0, t0 + 3.5])
    for s in shots:   # the source line follows the footage on screen, the split frame its shot
        if s.get("split"):
            out.append(["split", [s["split"], [s.get("pick") or {}, s.get("pick2") or {}]], s["t0"], s["t1"]])
        else:
            out.append(["source", [source_line(s.get("pick") or {})], s["t0"], s["t1"]])
    # subtitles: a sentence at a time, a long one in even parts of up to ~84 characters (two lines), cut after a
    # comma where one is near
    sent = []
    for i, w in enumerate(words):
        sent.append(w)
        if _ends_sentence(w[2]) or i == n - 1:
            total = len(" ".join(x[2] for x in sent))
            parts = -(-total // 84)
            cur = []
            for j, x in enumerate(sent):
                cur.append(x)
                left = sent[j + 1:]
                if not left:
                    break
                size = len(" ".join(y[2] for y in cur))
                aim = total / parts
                comma = x[2].endswith((",", ";", ":"))
                if parts > 1 and (size >= aim * (0.75 if comma else 1.0)) and len(" ".join(y[2] for y in left)) > 12:
                    out.append(["sub", " ".join(y[2] for y in cur), cur[0][0], None])
                    total -= size + 1
                    parts -= 1
                    cur = []
            out.append(["sub", " ".join(y[2] for y in cur), cur[0][0], None])
            sent = []
    subs = [o for o in out if o[0] == "sub"]
    for k, o in enumerate(subs):
        nxt = subs[k + 1][2] if k + 1 < len(subs) else end
        last = next(w[1] for w in reversed(words) if w[0] <= nxt - 0.01) if k + 1 < len(subs) else words[-1][1]
        o[3] = nxt if nxt - last < 0.6 else last + 0.4   # a long pause: no subtitle in it
    return out


def source_line(pick):
    if pick.get("src") == "file":
        return ""
    if not pick.get("id"):
        return ""
    who = credit(pick)
    year = pick.get("year")
    title = pick.get("title") or pick["id"]
    if title.isupper():
        title = title.title()
    title = re.split(r"\s*;\s*", title)[0]
    if len(title) > 72:
        title = title[:70].rsplit(" ", 1)[0].rstrip(",:-") + "…"
    return f"Source: {who} ({year + ', ' if year else ''}Public Domain) — {title}"


def credit(pick):
    i, cols = pick.get("id", ""), pick.get("collection") or []
    if i.startswith("gov.dod"):
        return "US Department of Defense"
    if "UniversalNewsreels" in cols:
        return "Universal Newsreel, US National Archives"
    if i.startswith(("gov.archives", "NPC-", "ADC-", "ARC-", "BPR-", "111-", "FB-", "CB-")) or "usgovfilms" in cols:
        return "US National Archives"
    if "prelinger" in cols:
        return "Prelinger Archives"
    return "Internet Archive"


# ---------- archive.org ----------
MIL = ('(army OR navy OR war OR military OR marines OR "air force" OR combat OR soldiers OR troops OR newsreel OR '
       'bulletin OR infantry OR bomber OR invasion OR battle OR engineers OR defense OR aircraft OR warship)')
AVOID = "(concentration OR atrocities OR atrocity OR holocaust OR execution OR corpses OR autopsy)"


def _get(url, timeout=40):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=timeout) as r:
        return r.read()


def search(query, rows=10):
    """Public-domain military films on archive.org for "a, b, c" (each a phrase): [{id, title, year, collection}]."""
    terms = [t.strip() for t in re.split(r"[,;]", query or "") if t.strip()]
    found, seen = [], set()
    asks = [t if re.search(r"\b(AND|OR)\b|\"", t) else f'"{t}"' for t in terms or ["world war"]]
    # nothing for the phrases: the same words anywhere in the record
    stop = {"the", "and", "how", "why", "what", "was", "were", "that", "this", "with", "from", "into", "beat", "their"}
    keys = [[w for w in re.findall(r"[\w\-]{3,}", t) if w.lower() not in stop] for t in terms if len(t.split()) > 1]
    more = [" AND ".join(k) for k in keys if k] + ["(" + " OR ".join(k) + ")" for k in keys if len(k) > 1]
    for q in asks + [None] + more:
        if q is None or (found and q in more):
            if found:
                break
            continue
        if not q:
            continue
        full = (f'(title:({q}) OR description:({q}) OR subject:({q})) AND mediatype:movies AND year:[1900 TO 1980] '
                f'AND (title:{MIL} OR description:{MIL} OR subject:{MIL}) '
                'AND (collection:(FedFlix OR usgovfilms OR UniversalNewsreels) OR licenseurl:*publicdomain*) '
                f'AND NOT collection:(mirrortube OR deemphasize) AND NOT title:(season OR episode) AND NOT title:{AVOID} AND NOT description:{AVOID}')
        url = "https://archive.org/advancedsearch.php?" + urllib.parse.urlencode(
            {"q": full, "fl[]": ["identifier", "title", "year", "collection"], "rows": rows, "output": "json",
             "sort[]": "downloads desc"}, doseq=True)
        try:
            docs = json.loads(_get(url))["response"]["docs"]
        except Exception:  # noqa: BLE001 - one term failing leaves the others
            continue
        for d in docs:
            if d["identifier"] not in seen and not d["identifier"].startswith("youtube-"):
                seen.add(d["identifier"])
                cols = d.get("collection") or []
                found.append({"id": d["identifier"], "title": str(d.get("title") or d["identifier"])[:120],
                              "year": str(d.get("year") or "")[:4], "collection": cols if isinstance(cols, list) else [cols]})
    words = {w for t in terms for w in re.findall(r"[a-z0-9]{3,}", t.lower())}
    found.sort(key=lambda f: -len(words & set(re.findall(r"[a-z0-9]{3,}", f["title"].lower()))))  # stable: downloads next
    return found


def item(cache, ident):
    """A film's details, kept in the cache: its video file (the sharpest that seeks well), length and preview frames."""
    path = os.path.join(cache, "items", re.sub(r"[^\w.\-]", "_", ident) + ".json")
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        pass
    m = json.loads(_get("https://archive.org/metadata/" + urllib.parse.quote(ident)))
    files = m.get("files") or []
    vids = []
    for f in files:
        name, fmt = f.get("name", ""), (f.get("format") or "")
        if not name.lower().endswith((".mp4", ".mpeg", ".mpg", ".m4v", ".mov", ".ogv", ".avi")):
            continue
        try:
            h, length = int(f.get("height") or 0), float(f.get("length") or 0)
        except ValueError:
            h, length = 0, 0
        if ":" in str(f.get("length") or ""):
            length = 0
            for part in str(f["length"]).split(":"):
                length = length * 60 + float(part)
        # h.264 at 360 p or more first, then MPEG-2 (sharp but slow to seek), then the small MP4, then the rest
        rank = (3 if name.endswith(".mp4") and h >= 360 else 2 if fmt.startswith("MPEG2") or name.endswith((".mpeg", ".mpg"))
                else 1 if name.endswith(".mp4") else 0)
        vids.append((rank, h, int(f.get("size") or 0), name, length))
    md = m.get("metadata") or {}
    info = {"id": ident, "title": str(md.get("title") or ident)[:120], "year": str(md.get("year") or md.get("date") or "")[:4],
            "collection": md.get("collection") if isinstance(md.get("collection"), list) else [md.get("collection") or ""],
            "video": "", "length": 0.0, "small": "", "thumbs": []}
    if vids:
        best = max(vids)
        info["video"] = "https://archive.org/download/" + urllib.parse.quote(ident) + "/" + urllib.parse.quote(best[3])
        info["length"] = max(v[4] for v in vids)
        mp4s = sorted((v for v in vids if v[3].endswith(".mp4")), key=lambda v: v[2])
        if mp4s:
            info["small"] = "https://archive.org/download/" + urllib.parse.quote(ident) + "/" + urllib.parse.quote(mp4s[0][3])
    for f in files:
        mm = re.search(r"\.thumbs/.*_(\d+)\.jpg$", f.get("name", ""))
        if mm:
            info["thumbs"].append([int(mm.group(1)), f["name"]])
    info["thumbs"].sort()
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(info, f, ensure_ascii=False)
    return info


def frame_ok(path):
    """A usable picture: not black, not blank, not a title card (light letters on a dark ground)."""
    import cv2
    import numpy as np
    data = np.fromfile(path, np.uint8)
    im = cv2.imdecode(data, cv2.IMREAD_GRAYSCALE) if data.size else None
    if im is None or im.size < 100:
        return None
    m, s = float(im.mean()), float(im.std())
    if m < 30 or m > 225 or s < 24:
        return None
    if m > 170 and float((im < 60).mean()) < 0.02:   # washed out: no real blacks left
        return None
    if np.median(im) < 45 and 0.005 < float((im > 170).mean()) < 0.18:
        return None
    edges = float((cv2.Canny(im, 60, 160) > 0).mean())
    if edges < 0.02:
        return None
    return s + 200 * edges


def _ffgrab(ffmpeg, url, t, dst):
    subprocess.run([ffmpeg, "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", url, "-frames:v", "1", "-vf", "scale=240:-2",
                    "-q:v", "4", dst], capture_output=True, timeout=90, creationflags=NOWIN)
    return os.path.isfile(dst)


def candidates(ffmpeg, cache, info, log=lambda _m: None):
    """The film's usable moments [{id, t, thumb, ...}] from its preview frames (one a minute), the opening titles and
    end credits left out."""
    if not info.get("video") or info.get("length", 0) < 20:
        return []
    folder = os.path.join(cache, "thumbs", re.sub(r"[^\w.\-]", "_", info["id"]))
    os.makedirs(folder, exist_ok=True)
    length = info["length"]
    lo, hi = min(45, length * 0.1), length - min(60, length * 0.12)
    jobs = []
    if len(info["thumbs"]) >= 4:
        for t, name in info["thumbs"]:
            if lo <= t <= hi:
                jobs.append((float(t), "https://archive.org/download/" + urllib.parse.quote(info["id"]) + "/" + urllib.parse.quote(name)))
    else:
        jobs = [(lo + (hi - lo) * k / 13, None) for k in range(1, 13)]

    def fetch(job):
        t, url = job
        dst = os.path.join(folder, f"{int(t):06d}.jpg")
        if not os.path.isfile(dst):
            try:
                if url:
                    data = _get(url, 30)
                    if len(data) < 500:
                        return None
                    with open(dst, "wb") as f:
                        f.write(data)
                else:
                    _ffgrab(ffmpeg, info["small"] or info["video"], t, dst)
            except Exception:  # noqa: BLE001 - a frame that won't load is skipped
                return None
        score = frame_ok(dst) if os.path.isfile(dst) else None
        return None if score is None else {"src": "archive", "id": info["id"], "t": t, "thumb": dst, "score": score,
                                           "title": info["title"], "year": info["year"], "collection": info["collection"]}
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        got = [c for c in ex.map(fetch, jobs) if c]
    return got


def pool(ffmpeg, cache, query, log=lambda _m: None, films=7):
    """Moments for a query, films taken in turn two moments at a time (so a run of shots is not all one film)."""
    found = search(query)
    if not found:
        log(f"Footage: nothing on archive.org for “{query}”")
        return []
    per = []

    def one(f):
        try:
            return candidates(ffmpeg, cache, item(cache, f["id"]), log)
        except Exception as ex:  # noqa: BLE001 - a film that won't load is skipped
            log(f"Footage: {f['id']} skipped ({type(ex).__name__})")
            return []
    # films whose title holds one of the phrases first; the ones that only mention it in their description (a
    # newsreel with ten stories) only when those give too few moments
    phrases = [t.strip(' "').lower() for t in re.split(r"[,;]", query or "") if t.strip()]
    named = [f for f in found if any(ph in f["title"].lower() for ph in phrases)]
    single = [f for f in named if ";" not in f["title"]]   # a newsreel of several stories names them with ";"
    tiers = [single, [f for f in named if f not in single], [f for f in found if f not in named]]
    with concurrent.futures.ThreadPoolExecutor(4) as ex:
        for tier in tiers:
            if per and sum(len(c) for c in per) >= 40:
                break
            for cands in ex.map(one, tier[:films + 3]):
                if cands and len(per) < films:
                    per.append(cands)
    out = []
    while any(per):
        for cands in per:
            out += [cands.pop(0) for _ in range(min(2, len(cands)))]
    log(f"Footage: {len(out)} moments in {len(per)} films for “{query}”")
    return out


def verify(ffmpeg, cache, cand):
    """Archive.org's preview frames can be a few seconds off the film (a fast cut and it is another scene): the
    real frame at the moment is grabbed and checked; the candidate shows it from now on. False: not usable."""
    if cand.get("src") != "archive" or cand.get("real"):
        return True
    info = item(cache, cand["id"])
    folder = os.path.join(cache, "thumbs", re.sub(r"[^\w.\-]", "_", cand["id"]))
    os.makedirs(folder, exist_ok=True)
    dst = os.path.join(folder, f"real{int(cand['t']):06d}.jpg")
    try:
        if not os.path.isfile(dst):
            _ffgrab(ffmpeg, info["small"] or info["video"], cand["t"] + 1.0, dst)
    except Exception:  # noqa: BLE001 - a timeout: not usable
        return False
    if not os.path.isfile(dst) or frame_ok(dst) is None:
        return False
    cand["thumb"], cand["real"] = dst, True
    return True


def pin(ffmpeg, cache, ident, t):
    info = item(cache, ident)
    folder = os.path.join(cache, "thumbs", re.sub(r"[^\w.\-]", "_", ident))
    os.makedirs(folder, exist_ok=True)
    dst = os.path.join(folder, f"pin{int(t):06d}.jpg")
    if not os.path.isfile(dst):
        _ffgrab(ffmpeg, info["small"] or info["video"], t, dst)
    return {"src": "archive", "id": ident, "t": float(t), "thumb": dst if os.path.isfile(dst) else "",
            "title": info["title"], "year": info["year"], "collection": info["collection"]}


def thumb_url(path, size=None):
    if not path or not os.path.isfile(path):
        return ""
    if path.lower().endswith((".jpg", ".jpeg")) and not size:
        with open(path, "rb") as f:
            return "data:image/jpeg;base64," + base64.b64encode(f.read()).decode("ascii")
    import cv2
    import numpy as np
    if path.lower().endswith(IMAGES):
        im = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR)
    else:
        cap = cv2.VideoCapture(path)
        cap.set(cv2.CAP_PROP_POS_MSEC, 1000)
        ok, im = cap.read()
        cap.release()
        if not ok:
            return ""
    if im is None:
        return ""
    im = cv2.resize(im, (240, max(2, int(240 * im.shape[0] / im.shape[1]))))
    ok, buf = cv2.imencode(".jpg", im)
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode("ascii") if ok else ""


# ---------- the footage of each shot ----------
def fetch_span(ffmpeg, pick, d, dst, cache):
    """The shot's footage: a few seconds more than it needs, copied from the film without re-encoding."""
    if os.path.isfile(dst) and os.path.getsize(dst) > 20000:
        return dst
    info = item(cache, pick["id"])
    t = max(0.0, pick["t"] - 0.5)
    tmp = dst + ".part.mkv"
    for url in [u for u in (info["video"], info["small"]) if u]:
        for attempt in range(2):
            try:
                r = subprocess.run([ffmpeg, "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", url, "-t", f"{d + 4:.2f}",
                                    "-map", "0:v:0", "-an", "-sn", "-c:v", "copy", tmp],
                                   capture_output=True, text=True, timeout=120, creationflags=NOWIN)
            except subprocess.TimeoutExpired:   # archive.org stalled: the next try or the small copy
                continue
            if r.returncode == 0 and os.path.isfile(tmp) and os.path.getsize(tmp) > 20000:
                os.replace(tmp, dst)
                return dst
    raise RuntimeError(f"Could not get the footage of {pick['id']} at {int(pick['t'])} s")


def best_start(path, d):
    """Where in the span to start so the shot has no cut to black or a title card in it, when it can."""
    import cv2
    import numpy as np
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 25
    step = max(1, int(round(fps / 6)))
    prev, k, cuts, dark, length = None, 0, [], [], 0.0
    while True:
        ok = cap.grab()
        if not ok:
            break
        if k % step == 0:
            ok, im = cap.retrieve()
            if not ok:
                break
            g = cv2.resize(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (64, 36)).astype(np.float32)
            t = k / fps
            if prev is not None and float(np.abs(g - prev).mean()) > 28:
                cuts.append(t)
            if g.mean() < 22:
                dark.append(t)
            prev = g
            length = t
        k += 1
    cap.release()
    bad = sorted(cuts + dark)
    best = None
    for a in [0.5 + 0.25 * i for i in range(int(max(0, length - d - 0.5) / 0.25) + 1)]:
        hits = [b for b in bad if a <= b <= a + d]
        score = len(hits) * 10 + abs(a - 0.5) * 0.3
        if best is None or score < best[0]:
            best = (score, a)
    return best[1] if best else 0.0


def burned_text(path, ss):
    """True when the copy has a timecode burned in at the bottom (National Archives copies often do)."""
    import cv2
    import numpy as np
    cap = cv2.VideoCapture(path)
    cap.set(cv2.CAP_PROP_POS_MSEC, (ss + 0.8) * 1000)
    ok, im = cap.read()
    cap.release()
    if not ok:
        return False
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    h, w = g.shape
    band = (g[int(h * 0.78):int(h * 0.98), int(w * 0.1):int(w * 0.9)] > 200).astype(np.uint8)
    _n, _lab, st, _c = cv2.connectedComponentsWithStats(band)
    rows = {}
    for x, y, cw, ch, area in st[1:]:   # digit-sized bright marks standing in a row
        if 0.04 * h <= ch <= 0.09 * h and cw <= ch * 1.1 and area >= 8:
            rows[round((y + ch / 2) / (0.02 * h))] = rows.get(round((y + ch / 2) / (0.02 * h)), 0) + 1
    if max(rows.values(), default=0) >= 5:
        return True
    # grey digits in a dark box: thin marks lighter than what is around them, of one height, in a row
    band = g[int(h * 0.74):int(h * 0.98), int(w * 0.03):int(w * 0.97)]
    k = max(3, int(h * 0.06)) | 1
    top = cv2.morphologyEx(band, cv2.MORPH_TOPHAT, cv2.getStructuringElement(cv2.MORPH_RECT, (k, k)))
    _n, _lab, st, _c = cv2.connectedComponentsWithStats((top > 55).astype(np.uint8))
    marks = [(y + ch / 2, ch) for x, y, cw, ch, area in st[1:]
             if 0.03 * h <= ch <= 0.09 * h and 0.15 * ch <= cw <= ch * 1.1 and area >= 6]
    return any(sum(1 for m in marks if abs(m[0] - c) < 0.25 * ch and abs(m[1] - ch) < 0.3 * ch) >= 6 for c, ch in marks)


def look(opts):
    """The archive look: black and white (or the film's own colours), a little contrast, grain, vignette, flicker."""
    f = [f"hue=s={0 if opts.get('bw', True) else 1}" + (":b='0.1*sin(2*PI*t*5.3)'" if opts.get("look", True) else "")]
    if opts.get("look", True):
        f += ["curves=all='0/0.02 0.3/0.25 0.7/0.78 1/0.97'", "colorbalance=rs=0.035:gs=0.01:bs=-0.04",
              "noise=c0s=8:c0f=t", "vignette=angle=PI/4.6"]
    return f


def shot_clip(ffmpeg, enc, src, ss, d, dst, opts, box=(W, H), zoom=True, timecode=False):
    """A shot's footage scaled to fill box (w, h) with a slow push-in and the archive look."""
    bw, bh = box
    image = src.lower().endswith(IMAGES)
    inp = (["-loop", "1", "-framerate", str(FPS), "-t", f"{d:.3f}", "-i", src] if image
           else ["-ss", f"{ss:.3f}", "-t", f"{d:.3f}", "-i", src])
    sw, sh = (bw * 2 // 3) // 2 * 2, (bh * 2 // 3) // 2 * 2
    # the film's frame edge and splices off; a panel also loses the bottom, where archive copies burn in a timecode
    edge = ("crop=iw*0.96:ih*0.76:iw*0.02:ih*0.02" if timecode else "crop=iw*0.96:ih*0.95" if box == (W, H)
            else "crop=iw*0.96:ih*0.86:iw*0.02:ih*0.02")
    f = ["scale=iw*sar:ih", "setsar=1", edge, f"scale={sw}:{sh}:force_original_aspect_ratio=increase",
         f"crop={sw}:{sh}:(iw-ow)/2:(ih-oh)*0.2"]   # 4:3 to 16:9 keeps the top (heads; the timecode is at the bottom)
    if zoom:
        z = f"(1+0.06*t/{d:.3f})"
        f += [f"scale=w='trunc({2 * sw}*{z}/2)*2':h='trunc({2 * sh}*{z}/2)*2':eval=frame", f"crop={2 * sw}:{2 * sh}"]
    f += [f"scale={bw}:{bh}", "setsar=1", f"fps={FPS}"] + look(opts) + ["format=yuv420p"]
    _run([ffmpeg, "-v", "error", "-y"] + inp + ["-vf", ",".join(f), "-t", f"{d:.3f}", "-an", "-r", str(FPS)] + enc + [dst],
         os.path.basename(src))


def split_clip(ffmpeg, enc, a, b, d, dst, opts):
    """Two clips (already graded, panel-sized) on the dark split-screen ground."""
    (x1, y1, _, _), (x2, y2, _, _) = SPLIT_BOX
    _run([ffmpeg, "-v", "error", "-y", "-f", "lavfi", "-i", f"color=c=0x0a0d13:s={W}x{H}:r={FPS}:d={d:.3f}",
          "-i", a, "-i", b, "-filter_complex",
          f"[0:v][1:v]overlay={x1}:{y1}:shortest=1[t];[t][2:v]overlay={x2}:{y2}:shortest=1,format=yuv420p[v]",
          "-map", "[v]", "-t", f"{d:.3f}", "-an", "-r", str(FPS)] + enc + [dst], "split screen")


# ---------- the texts (Chrome) ----------
PAGE = """<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:1920px;height:1080px;background:transparent;overflow:hidden;font-family:'Segoe UI',
 'Noto Sans',Arial,sans-serif}
.sub{position:absolute;left:50%;bottom:88px;transform:translateX(-50%);max-width:1240px;padding:14px 30px;
 background:rgba(12,14,20,.78);border-radius:6px;color:#fff;font-size:44px;font-weight:600;line-height:1.3;
 text-align:center;text-wrap:balance;text-shadow:0 2px 3px rgba(0,0,0,.6)}
.src{position:absolute;left:34px;bottom:18px;padding:4px 10px;background:rgba(0,0,0,.55);color:#d9d9d9;font-size:19px}
.plate{position:absolute;left:50%;top:388px;transform:translateX(-50%);text-align:center}
.plate b{display:inline-block;padding:10px 46px 12px;background:#f2efe8;color:#141414;font-size:80px;font-weight:800;
 letter-spacing:1px;text-transform:uppercase;box-shadow:0 8px 0 -2px #c8102e,6px 12px 18px rgba(0,0,0,.45)}
.plate.alert b{background:#c8102e;color:#fff;box-shadow:6px 10px 18px rgba(0,0,0,.45)}
.plate i{display:table;margin:22px auto 0;padding:6px 20px;background:rgba(14,17,24,.9);color:#eee;font-style:normal;
 font-size:30px;text-transform:uppercase;letter-spacing:1px}
.quote{position:absolute;left:50%;top:640px;transform:translateX(-50%);width:1120px}
.quote .h{display:inline-block;padding:8px 22px;background:#2a2118;border:2px solid #b98a4a;border-bottom:0;
 color:#f0c27a;font-size:26px;font-weight:700;text-transform:uppercase;letter-spacing:.5px}
.quote .q{padding:26px 34px;background:rgba(32,25,19,.93);border:2px solid #b98a4a;color:#fff;font-size:36px;
 font-weight:600;line-height:1.4;text-wrap:pretty}
.title{position:absolute;left:0;right:0;top:400px;text-align:center}
.title b{display:inline-block;padding:0 30px 16px;color:#fff;font-size:118px;font-weight:800;letter-spacing:4px;
 text-transform:uppercase;border-bottom:8px solid #c8102e;text-shadow:0 6px 24px rgba(0,0,0,.8)}
.title i{display:block;margin-top:20px;color:#e6e6e6;font-style:normal;font-size:38px;letter-spacing:6px;text-transform:uppercase}
.panel{position:absolute;border:2px solid #9aa0a6}
.panel span{position:absolute;left:14px;top:14px;padding:8px 16px 8px 14px;background:rgba(14,17,24,.88);
 border-left:7px solid #c8102e;color:#fff;font-size:30px;font-weight:700;text-transform:uppercase}
.link{position:absolute;height:6px;background:#c8102e}
.dot{position:absolute;width:22px;height:22px;border-radius:50%;background:#c8102e;border:3px solid #fff}
.mid{position:absolute;left:50%;transform:translateX(-50%);padding:10px 26px;background:#c8102e;color:#fff;
 font-size:34px;font-weight:800;text-transform:uppercase;box-shadow:0 6px 16px rgba(0,0,0,.5);white-space:nowrap}
</style></head><body></body></html>"""


def _esc(s):
    return (s or "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def _html(items, watermark=""):
    h = []
    for kind, data in items:
        if kind == "sub":
            h.append(f'<div class="sub">{_esc(data)}</div>')
        elif kind == "source" and data[0]:
            h.append(f'<div class="src">{_esc(data[0])}</div>')
        elif kind in ("label", "alert"):
            small = f"<i>{_esc(data[1])}</i>" if len(data) > 1 and data[1] else ""
            h.append(f'<div class="plate{" alert" if kind == "alert" else ""}"><b>{_esc(data[0])}</b>{small}</div>')
        elif kind == "quote":
            head, body = (data + [""])[:2]
            if not body:
                head, body = "", head
            h.append('<div class="quote">' + (f'<div class="h">{_esc(head)}</div>' if head else "")
                     + f'<div class="q">{_esc(body)}</div></div>')
        elif kind == "title":
            small = f"<i>{_esc(data[1])}</i>" if len(data) > 1 and data[1] else ""
            h.append(f'<div class="title"><b>{_esc(data[0])}</b>{small}</div>')
        elif kind == "split":
            names, picks = data
            for (x, y, w, hh), name in zip(SPLIT_BOX, names[:2]):
                h.append(f'<div class="panel" style="left:{x - 2}px;top:{y - 2}px;width:{w}px;height:{hh}px">'
                         + (f"<span>{_esc(name)}</span>" if name else "") + "</div>")
            (x1, y1, w1, h1), (x2, _, _, _) = SPLIT_BOX
            cy = y1 + h1 // 2
            if names[2]:
                h.append(f'<div class="link" style="left:{x1 + w1 - 190}px;width:{x2 - x1 - w1 + 380}px;top:{cy + 40}px"></div>'
                         f'<div class="dot" style="left:{x1 + w1 - 204}px;top:{cy + 29}px"></div>'
                         f'<div class="dot" style="left:{x2 + 170}px;top:{cy + 29}px"></div>'
                         f'<div class="mid" style="top:{cy - 34}px">{_esc(names[2])}</div>')
            src = next((source_line(p) for p in picks if source_line(p)), "")
            if src:
                h.append(f'<div class="src">{_esc(src)}</div>')
    if watermark:
        h.append(f'<div class="src" style="left:auto;right:34px;bottom:auto;top:24px;background:none;color:rgba(255,255,255,.55);'
                 f'font-size:24px;font-weight:700;letter-spacing:2px;text-transform:uppercase">{_esc(watermark)}</div>')
    return "".join(h)


def draw_texts(chrome, overs, end, work, watermark="", log=lambda _m: None, should_cancel=lambda: False):
    """One transparent picture per change of the texts on screen; returns ffmpeg's concat list of them."""
    from playwright.sync_api import sync_playwright
    caps = os.path.join(work, "texts")
    os.makedirs(caps, exist_ok=True)
    order = {"source": 0, "split": 0, "sub": 1, "quote": 2, "label": 3, "alert": 3, "title": 4}
    points = sorted({0.0, end} | {round(o[2], 3) for o in overs} | {round(o[3], 3) for o in overs if o[3] is not None})
    points = [p for p in points if 0 <= p <= end]
    lines, made = [], {}
    with sync_playwright() as pw:
        exe = chrome if chrome and os.path.isfile(chrome) else None
        browser = pw.chromium.launch(executable_path=exe, headless=True)
        try:
            page = browser.new_page(viewport={"width": W, "height": H})
            page.set_content(PAGE)
            for a, b in zip(points, points[1:]):
                if should_cancel():
                    raise Cancelled()
                if b - a < 0.001:
                    continue
                mid = (a + b) / 2
                live = sorted((o for o in overs if o[2] <= mid < o[3]), key=lambda o: order[o[0]])
                html = _html([(o[0], o[1]) for o in live], watermark)
                key = hashlib.sha1(html.encode("utf-8")).hexdigest()[:16]
                if key not in made:
                    made[key] = os.path.join(caps, f"t{len(made):04d}.png")
                    page.evaluate("h => document.body.innerHTML = h", html)
                    page.evaluate("document.fonts.ready")
                    page.screenshot(path=made[key], omit_background=True)
                lines.append(f"file '{made[key].replace(os.sep, '/')}'\nduration {b - a:.3f}")
            lines.append(lines[-1].split("\n")[0])
        finally:
            browser.close()
    lst = os.path.join(work, "texts.txt")
    with open(lst, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    log(f"Texts: {len(made)} pictures")
    return lst


# ---------- the video ----------
def render(chrome, ffmpeg, cache, proj, voice, dst, opts, music=None, work=None,
           on_progress=lambda _v: None, should_cancel=lambda: False, log=lambda _m: None):
    """The whole video from a planned project. Returns its duration."""
    import editor
    shots, words = proj["shots"], proj["words"]
    work = work or os.path.join(os.path.dirname(dst), "_work")
    spans = os.path.join(work, "spans")
    os.makedirs(spans, exist_ok=True)
    end = shots[-1]["t1"]
    label, enc, _pix = editor._encoder_args(ffmpeg, W, H, FPS)
    log(f"{len(shots)} shots over {end:.0f} s, encoding with {label}")
    # 1. the footage, several films at once (archive.org sends each one slowly)
    jobs = []
    for i, s in enumerate(shots):
        for k, p in enumerate([s.get("pick"), s.get("pick2")] if s.get("split") else [s.get("pick")]):
            if not p:
                raise RuntimeError(f"Shot {i + 1} has no footage - pick some in the plan")
            if p.get("src") == "archive":
                key = hashlib.sha1(f"{p['id']}|{p['t']:.1f}".encode()).hexdigest()[:12]
                jobs.append((p, s["t1"] - s["t0"], os.path.join(spans, f"{key}.mkv")))
    done = [0]

    def get(job):
        if should_cancel():
            raise Cancelled()
        out = fetch_span(ffmpeg, job[0], job[1], job[2], cache)
        done[0] += 1
        on_progress(0.45 * done[0] / max(1, len(jobs)))
        return out
    log(f"Getting the footage of {len(jobs)} moments from archive.org…")
    with concurrent.futures.ThreadPoolExecutor(6) as ex:
        list(ex.map(get, jobs))
    # 2. each shot graded and sized
    parts = []
    for i, s in enumerate(shots):
        if should_cancel():
            raise Cancelled()
        on_progress(0.45 + 0.3 * i / len(shots))
        d = s["t1"] - s["t0"]

        def source(p):
            if p.get("src") == "file":
                return p["path"], float(p.get("ss") or 0), False
            key = hashlib.sha1(f"{p['id']}|{p['t']:.1f}".encode()).hexdigest()[:12]
            path = os.path.join(spans, f"{key}.mkv")
            ss = best_start(path, d)
            return path, ss, burned_text(path, ss)
        part = os.path.join(work, f"shot{i + 1:03d}.mp4")
        if s.get("split"):
            ab = []
            for k, p in enumerate((s["pick"], s["pick2"])):
                src, ss, tc = source(p)
                ab.append(os.path.join(work, f"shot{i + 1:03d}{'ab'[k]}.mp4"))
                shot_clip(ffmpeg, enc, src, ss, d, ab[-1], opts, box=tuple(SPLIT_BOX[k][2:]), zoom=False, timecode=tc)
            split_clip(ffmpeg, enc, ab[0], ab[1], d, part, opts)
        else:
            src, ss, tc = source(s["pick"])
            shot_clip(ffmpeg, enc, src, ss, d, part, opts, timecode=tc)
        parts.append(part)
    lst = os.path.join(work, "shots.txt")
    with open(lst, "w", encoding="utf-8") as f:
        f.write("".join(f"file '{p.replace(os.sep, '/')}'\n" for p in parts))
    film = os.path.join(work, "film.mp4")
    _run([ffmpeg, "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", film], "joining the shots")
    # 3. the texts over it
    on_progress(0.78)
    overs = [o for o in overlays(words, proj["tags"], shots) if opts.get("subs", True) or o[0] != "sub"]
    texts = draw_texts(chrome, overs, end, work, opts.get("watermark", ""), log, should_cancel)
    on_progress(0.86)
    label, enc, pix = editor._encoder_args(ffmpeg, W, H, FPS)
    silent = os.path.join(work, "silent.mp4")
    _run([ffmpeg, "-v", "error", "-y", "-i", film, "-f", "concat", "-safe", "0", "-i", texts, "-filter_complex",
          f"[1:v]format=rgba[t];[0:v][t]overlay=0:0:eof_action=pass,format={pix}[v]", "-map", "[v]",
          "-t", f"{end:.3f}", "-r", str(FPS), "-an"] + enc + [silent], "the texts")
    on_progress(0.96)
    vol = float(opts.get("musicVolume") or 0.12)
    amix = (f"[2:a]volume={vol},afade=t=in:d=1.5,afade=t=out:st={max(end - 3, 0):.2f}:d=3[mu];[1:a][mu]amix=inputs=2:"
            "duration=first:normalize=0,loudnorm=I=-14:TP=-1.5,aresample=48000[a]") if music else \
        "[1:a]apad,loudnorm=I=-14:TP=-1.5,aresample=48000[a]"
    cmd = [ffmpeg, "-v", "error", "-y", "-i", silent, "-i", voice] + (["-stream_loop", "-1", "-i", music] if music else [])
    _run(cmd + ["-filter_complex", amix, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
                "-t", f"{end:.3f}", "-movflags", "+faststart", dst], "the sound")
    on_progress(1.0)
    return end


SCRIPT_PROMPT = """Write the narration for a calm, factual military-history documentary video (YouTube, 16:9, archive
footage), about: {topic}

Style: like a museum documentary. Open on one surprising, concrete fact in the first sentence (no greeting, no "in
this video"). Explain how and why, step by step, with real dates, units, field manuals or reports; neutral wording,
no glorifying violence, no gore. End each part on a short line that pulls into the next ("There was another
weakness."). Plain English, short sentences, about {words} words, paragraphs separated by a blank line. Only facts
you are sure of; name the source of numbers.

Put these tags in square brackets inside the text, right before the words they belong to:
[footage: 2-4 search phrases for US government archive films, comma separated]  at the start and whenever the
  subject on screen changes (e.g. [footage: corduroy road, military roads, army engineers])
[label: SHORT HEADLINE | small line]  4-8 times, the key idea in 1-3 words
[alert: SHORT WARNING]  1-2 times, a weakness or a myth
[quote: SOURCE NAME · DATE | the quoted or paraphrased line]  2-3 times, a real document
[split: LEFT NAME | RIGHT NAME | WHAT DIFFERS]  1-2 times, when comparing two things
[title: TOPIC IN 1-3 WORDS]  once, after the first two sentences

Answer with the narration and tags only."""
