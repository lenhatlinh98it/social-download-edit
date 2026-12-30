"""Cast Then & Now videos (owner edition): a long 16:9 video about the cast of a classic film, from a script package.

1. gather: photos of each actor from Wikimedia Commons (with author and licence for the credits) and clips from YouTube
   (scenes of the film, the actors' other films) and the film's trailer on Commons.
2. scan: every clip is cut into shots; YuNet finds the faces, SFace tells which actor each one is (their photos are the
   reference), PP-OCR finds title and credit text.
3. plan: every stretch of the narration shows exactly what the package's visuals ask for (the actor young or old,
   with the family, at an award, the film the words name). A piece with no such picture is marked for the user to
   fill with their own file; the plan can be changed piece by piece before rendering.
4. render: the pieces (photos with a slow zoom), a name card when an actor is introduced, captions, the voice.
"""
import base64
import glob
import hashlib
import json
import os
import re
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request

import editor
import smartcut
import whatif

W, H, FPS = 1920, 1080, 60
UA = {"User-Agent": "ReelThenNow/1.0 (personal video tool)"}  # Wikimedia asks every client to name itself
ZOO = "https://github.com/opencv/opencv_zoo/raw/main/models"
SFACE_FILE = "face_recognition_sface_2021dec.onnx"
SFACE_URL = f"{ZOO}/face_recognition_sface/{SFACE_FILE}"
TEXT_FILE = "text_detection_en_ppocrv3_2023may.onnx"
TEXT_URL = f"{ZOO}/text_detection_ppocr/{TEXT_FILE}"
MATCH = 0.40        # SFace cosine: 0.363 is its "same person" line; a little stricter for old film
SURE = 0.45         # weaker matches were often the wrong person
TEXT_MAX = 0.06     # share of the frame covered by text: more is a title card or credits
TEXT_MAX_OTHER = 0.15  # ...for another film named in the story, whose uploads are mostly trailers with captions on
CHANNEL_FONT = ("UTM Futura Extra.ttf", "UTM Futura Extra")  # the channel's font (file, family), where installed


def _font_file(name):
    """An installed font: for all users, or for this user only. "" when it is not installed."""
    for d in (os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts"),
              os.path.join(os.environ.get("LOCALAPPDATA", ""), "Microsoft", "Windows", "Fonts")):
        if os.path.isfile(os.path.join(d, name)):
            return os.path.join(d, name)
    return ""


def _ff_path(path):
    """A path as ffmpeg's filters want it: forward slashes and the drive's colon escaped."""
    return path.replace("\\", "/").replace(":", "\\:", 1)


_CHANNEL = _font_file(CHANNEL_FONT[0])
FONT = _ff_path(_CHANNEL or r"C:\Windows\Fonts\arialbd.ttf")    # name cards
BLACK = _ff_path(_CHANNEL or r"C:\Windows\Fonts\ariblk.ttf")    # the big THEN / NOW labels
CAPTION_FONT = (CHANNEL_FONT[1], 0) if _CHANNEL else ("Arial", 1)  # (family, synthetic bold) for the captions
PHOTOS = 16         # photos per actor, spread over the years of their life
CLIP_MAX = 420      # seconds: longer uploads are whole films or compilations
CLIP_SHARE = 0.30   # after the hook, film footage plays for about this share of the time (more risks copyright claims)
CLIP_SHARE_MAX = 0.40  # ...and never more than this, even to break a long run of pictures
FILM_SHARE = (0.65, 0.70)  # the same two for a film analysis video (kind "film"): mostly the film, still capped
CLIP_LONGEST = 8.0  # after the hook a clip follows the voice: a sentence (or a few short ones) up to this long, cut
CLIP_SHORTEST = 2.5  # at sentence ends, never shorter than this; the hook's clips can be any length
NEAR_YEARS = 3      # no photo of the exact moment: one of the actor this many years either side, marked for checking
SOURCE_SOFT_MAX = 5  # an upload used this many times is picked only when no less-used one fits
MAX_RUN = 3         # at most this many clips, or pictures, in a row (a picture of the film's scene breaks it up)
HOOK_MAX = 30.0     # seconds: the hook ends at the first name card or the first visual starting after this
MOVES = ("in", "right", "out", "left", "up", "down")  # how photos move, one after another


class CastError(Exception):
    pass


def slug(name):
    return re.sub(r"\W+", "_", name).strip("_")


def imread(path):
    """cv2.imread cannot open a path with non-ASCII characters on Windows: read the bytes ourselves."""
    import cv2
    import numpy as np
    try:
        return cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR)
    except (OSError, ValueError):
        return None


def _key(text):
    return re.sub(r"[^a-z0-9]+", " ", (text or "").lower()).strip()


# ---------- the package ----------
def load_package(text):
    """A Cast script package (JSON, written by Claude): the film, its cast, what to search for, and the narration.
    A Film package (`"kind": "film"`, the Film tab) is an analysis of one film: mostly its scenes, each visual naming
    the `scene` to search for; its cast list is optional (only for photos of the actors)."""
    try:
        p = json.loads(text)
    except ValueError as ex:
        raise ValueError(f"Not valid JSON: {ex}") from ex
    kind = "film" if isinstance(p, dict) and p.get("kind") == "film" else "cast"
    if kind == "film":
        p.setdefault("cast", [])
    if not isinstance(p, dict) or not isinstance(p.get("cast"), list):
        raise ValueError("This is not a Cast package (it has no \"cast\" list).")
    film = str(p.get("film") or "").strip()
    script = str(p.get("script") or "").strip()
    if not film or not script:
        raise ValueError("The package needs the film's name (\"film\") and the narration (\"script\").")
    cast = []
    for c in p["cast"]:
        name = str((c or {}).get("name") or "").strip()
        if not name:
            raise ValueError("Every cast member needs a \"name\".")
        films = [{"name": str(f.get("name") or "").strip(), "query": str(f.get("query") or "").strip()}
                 for f in c.get("films") or [] if isinstance(f, dict)]
        born, died = c.get("born"), c.get("died")
        cast.append({"name": name, "role": str(c.get("role") or "").strip(), "id": slug(name),
                     "born": int(born) if str(born or "").isdigit() else None,
                     "died": int(died) if str(died or "").isdigit() else None,
                     "films": [f for f in films if f["name"] and f["query"]],
                     "clips": [str(q).strip() for q in c.get("clips") or [] if str(q).strip()]})
    if not cast and kind == "cast":
        raise ValueError("The cast list is empty.")
    default = f"{film}: Film Analysis" if kind == "film" else f"{film} Cast: Then and Now"
    pkg = {"kind": kind, "title": str(p.get("title") or default).strip(), "film": film,
           "year": str(p.get("year") or "").strip(), "script": script, "cast": cast,
           "filmClips": [str(q).strip() for q in p.get("filmClips") or [] if str(q).strip()],
           "commons": [str(q).strip() for q in p.get("commons") or [] if str(q).strip()],
           "voice": str(p.get("voice") or "").strip(), "voiceStyle": str(p.get("voiceStyle") or "").strip(),
           "youtube": p.get("youtube") if isinstance(p.get("youtube"), dict) else {},
           "short": [str(q).strip() for q in p.get("short") or [] if str(q).strip()],
           "thumbnail": {k: str(v).strip() for k, v in (p.get("thumbnail") or {}).items()
                         if k in ("then", "now", "text", "line") and str(v).strip()} if isinstance(p.get("thumbnail"), dict) else {},
           "thumbnails": [str(n).strip() for n in p.get("thumbnails") or [] if str(n).strip()]
                         if isinstance(p.get("thumbnails"), list) else []}
    pkg["visuals"] = _visuals(p.get("visuals"), pkg)
    return pkg


def _visuals(items, pkg):
    """What each stretch of the narration must show, from its first words to the next item's: the user's rule is that
    the picture matches the words exactly (young or old, with the family, at an award, the film it names).
      show "film"  - a scene of this film (with `who` in it when given; without: a scene with none of the cast)
      show "clip"  - a scene of another film, `film` naming one of the cast's films
      show "photo" - a photo of `who`; `age` [from, to] (needs their `born`) or `years` [from, to] the photo was taken;
                     `search` a Commons search the photo must come from ("Leslie Nielsen Emmy"); `people` the least
                     number of faces in it (2 for "with his wife")
      show "thenNow" - the end of an actor's part: a still of `who` in this film beside their latest photo (or one from
                     their last years, when the cast list gives the year they `died`), with THEN and NOW / DIED (year)
      `card`: the actor's name card on its first picture; `note`: what the picture must show, in words, for checking;
      `scene` (film): a YouTube search for the very scene the words talk about ("The Green Mile 1999 Mr Jingles scene");
      `video` + `at` (film): a YouTube video given by its address (another channel's analysis of the film, any length)
                     and the [from, to] seconds in it whose scenes match these words."""
    if not isinstance(items, list) or not items:
        raise ValueError("The package needs \"visuals\": what every part of the narration shows.")
    by_name = {c["name"].lower(): c for c in pkg["cast"]}
    films = {_key(f["name"]): f["name"] for c in pkg["cast"] for f in c["films"]}
    words = [_key(w) for w in pkg["script"].split()]
    words = [w for w in words if w]
    out, pos = [], 0
    for n, v in enumerate(items, 1):
        if not isinstance(v, dict):
            raise ValueError(f"Visual {n} is not an object.")
        frm = str(v.get("from") or "").strip()
        want = [w for w in (_key(x) for x in frm.split()) if w]
        at = next((j for j in range(pos, len(words) - len(want) + 1) if want and words[j:j + len(want)] == want), None)
        if at is None:
            raise ValueError(f"Visual {n}: “{frm}” is not in the narration (after visual {n - 1}).")
        pos = at + 1
        show = v.get("show")
        if show not in ("film", "clip", "photo", "thenNow"):
            raise ValueError(f"Visual {n}: \"show\" must be film, clip, photo or thenNow.")
        who = by_name.get(str(v.get("who") or "").strip().lower())
        if v.get("who") and not who:
            raise ValueError(f"Visual {n}: {v['who']} is not in the cast list.")
        if show == "thenNow" and pkg["kind"] == "film":
            raise ValueError(f"Visual {n}: a Film package has no thenNow.")
        if show in ("photo", "thenNow") and not who:
            raise ValueError(f"Visual {n}: a {show} needs \"who\".")
        tag = _key(pkg["film"])
        if show == "clip":
            tag = _key(v.get("film"))
            if tag not in films:
                raise ValueError(f"Visual {n}: “{v.get('film')}” is not one of the cast's films (add it to their \"films\").")
        years = v.get("years")
        if v.get("age") is not None:
            if not who or not who["born"]:
                raise ValueError(f"Visual {n}: \"age\" needs the actor's \"born\" year in the cast list.")
            years = [who["born"] + int(a) for a in v["age"]]
        if years is not None and (not isinstance(years, list) or len(years) != 2):
            raise ValueError(f"Visual {n}: \"age\" and \"years\" are [from, to].")
        out.append({"from": frm, "show": show, "who": who["id"] if who else None, "tag": tag,
                    "years": [int(y) for y in years] if years else None, "search": str(v.get("search") or "").strip(),
                    "people": int(v.get("people") or 1), "card": bool(v.get("card")),
                    "note": str(v.get("note") or "").strip(),
                    "scene": str(v.get("scene") or "").strip() if show == "film" else "",
                    "video": str(v.get("video") or "").strip() if show == "film" else "",
                    "at": [float(x) for x in v["at"]] if show == "film" and v.get("video") and v.get("at") else None})
    return out


# ---------- 1. gather ----------
def _get(url):
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60))


def _fetch(url, dst, cancel):
    """Download one file; a server that answers 429 (asked too fast) is waited for and tried again, unless it asks
    for more than a minute (Commons asks ten minutes for an original file): then the file is skipped."""
    for wait in (0.3, 10, 30):
        if cancel():
            raise CastError("Cancelled")
        time.sleep(wait)
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
                data = r.read()
            with open(dst, "wb") as f:
                f.write(data)
            return True
        except urllib.error.HTTPError as ex:
            if ex.code != 429:
                raise
            after = ex.headers.get("Retry-After") or ""
            if after.isdigit() and int(after) > 60:
                return False
    return False


def _commons_thumb(ii):
    """A cached thumbnail of a Commons file: 1280, 960 or 500 px wide, below the original's width. The original file
    itself is throttled hard (429, wait ten minutes), and other widths are refused."""
    url = ii["url"].split("?")[0]
    w = next((s for s in (1280, 960, 500) if s < ii.get("width", 0)), None)
    if not w or "/wikipedia/commons/" not in url:
        return url
    base, name = url.rsplit("/", 1)
    return base.replace("upload.wikimedia.org/wikipedia/commons/", "thumb.wikimedia.org/wikipedia/commons/thumb/") \
        + f"/{name}/{w}px-{name}"


def _clean_html(s):
    return re.sub(r"\s+", " ", re.sub("<[^>]+>", "", s or "")).strip()


def _year(md, title):
    """The year the photo was taken: its date, else a year in its file name or description. None when unknown."""
    for text in (_clean_html(md.get("DateTimeOriginal", {}).get("value")), title,
                 _clean_html(md.get("ImageDescription", {}).get("value"))):
        m = re.search(r"\b(18[6-9]\d|19\d\d|20[0-4]\d)\b", text or "")
        if m:
            return int(m.group(1))
    return None


def commons_photos(name, folder, cancel, n=PHOTOS, search=None, prefix="photo"):
    """Photos free to use (CC or public domain) with author, licence and the year taken. Without `search`: files whose
    name names the person; with it: what Commons finds for those words (the face check says who is in them)."""
    q = urllib.parse.urlencode({"action": "query", "generator": "search",
                                "gsrsearch": f"{search} filetype:bitmap" if search else f'intitle:"{name}" filetype:bitmap',
                                "gsrnamespace": 6, "gsrlimit": 40, "prop": "imageinfo", "iiprop": "url|size|extmetadata",
                                "format": "json"})
    pages = (_get("https://commons.wikimedia.org/w/api.php?" + q).get("query") or {}).get("pages", {}).values()
    found, surname = [], name.split()[-1].lower()
    for p in sorted(pages, key=lambda p: p.get("index", 0)):
        ii = (p.get("imageinfo") or [{}])[0]
        md = ii.get("extmetadata", {})
        lic = md.get("LicenseShortName", {}).get("value", "")
        if (not search and surname not in p["title"].lower()) or ii.get("height", 0) < 500 \
                or not re.search(r"CC|Public domain|PD", lic, re.I):
            continue
        found.append((p, ii, md, lic))
    if not search:  # one photo from every five years of their life first, then the rest: young and old both get in
        seen, first, rest = set(), [], []
        for f in found:
            y = _year(f[2], f[0]["title"])
            (rest if (y or 0) // 5 in seen else first).append(f)
            seen.add((y or 0) // 5)
        found = first + rest
    got = []
    for p, ii, md, lic in found:
        dst = os.path.join(folder, f"{prefix}{len(got) + 1}.jpg")
        if not _fetch(_commons_thumb(ii), dst, cancel) or not _fix_photo(dst):
            continue
        got.append({"file": dst, "title": p["title"], "license": lic, "author": _clean_html(md.get("Artist", {}).get("value")),
                    "page": ii.get("descriptionurl", ""), "year": _year(md, p["title"]), "search": search or ""})
        if len(got) >= n:
            break
    return got


OPENVERSE = "https://api.openverse.org/v1/images/"
OPENVERSE_V = 1  # bump to fetch Openverse photos again for projects gathered before
OPENVERSE_LICENSES = "by,by-sa,cc0,pdm"  # free for a monetised channel: no NC (non-commercial) or ND (no derivatives)


def openverse_photos(name, folder, cancel, n=8, search=None, prefix="ov"):
    """Free photos from Openverse (mostly Flickr) with author and licence. Commons files are left out: commons_photos
    has them already. Without `search`: photos titled with the person's surname; with it: what Openverse finds."""
    q = urllib.parse.urlencode({"q": search or name, "license": OPENVERSE_LICENSES, "page_size": 20})  # 20 is the most without an API key
    found, surname = [], name.split()[-1].lower()
    for r in _get(f"{OPENVERSE}?{q}").get("results", []):
        if r.get("source") == "wikimedia" or (r.get("height") or 0) < 500 \
                or (not search and surname not in (r.get("title") or "").lower()):
            continue
        found.append(r)
    got = []
    for r in found:
        dst = os.path.join(folder, f"{prefix}{len(got) + 1}.jpg")
        try:
            if not _fetch(r["url"], dst, cancel) or not _fix_photo(dst):
                continue
        except (OSError, ValueError):  # a Flickr file that is gone
            continue
        lic = r.get("license", "")
        lic = {"cc0": "CC0", "pdm": "Public domain"}.get(lic) or f"CC {lic.upper()} {r.get('license_version') or ''}".strip()
        title = (r.get("title") or name).strip()
        got.append({"file": dst, "title": title, "license": lic, "author": (r.get("creator") or "").strip(),
                    "source": "openverse", "page": r.get("foreign_landing_url") or "", "year": _year({}, title),
                    "search": search or ""})
        if len(got) >= n:
            break
    return got


COMMONS_VIDEO_MAX = 200 * 1024 * 1024


def commons_videos(film, folder, cancel, titles=()):
    """The film's trailer (or other film files) on Commons: the titles the package names, else a search."""
    if not titles:
        q = urllib.parse.urlencode({"action": "query", "list": "search", "srsearch": f'intitle:"{film}" filetype:video',
                                    "srnamespace": 6, "srlimit": 3, "format": "json"})
        titles = [r["title"] for r in (_get("https://commons.wikimedia.org/w/api.php?" + q).get("query") or {}).get("search", [])]
    got = []
    for t in titles[:3]:
        q = urllib.parse.urlencode({"action": "query", "titles": t, "prop": "imageinfo", "iiprop": "url|size|extmetadata", "format": "json"})
        ii = (next(iter(_get("https://commons.wikimedia.org/w/api.php?" + q)["query"]["pages"].values())).get("imageinfo") or [None])[0]
        if not ii or (ii.get("size") or 0) > COMMONS_VIDEO_MAX:  # a trailer is small; a whole film or talk is not one
            continue
        ext = os.path.splitext(urllib.parse.urlparse(ii["url"]).path)[1].lower()  # the URL ends in ?utm_source=…
        dst = os.path.join(folder, f"commons{len(got) + 1}{ext or '.webm'}")
        if os.path.isfile(dst) or _fetch(ii["url"], dst, cancel):
            got.append({"file": dst, "id": f"commons{len(got) + 1}", "title": t, "tag": film,
                        "license": ii.get("extmetadata", {}).get("LicenseShortName", {}).get("value", ""),
                        "page": ii.get("descriptionurl", "")})
    return got


def youtube_url(url, folder, film, cancel):
    """One YouTube video by its address, whatever its length (a film analysis the package cuts scenes from)."""
    import yt_dlp
    if cancel():
        raise CastError("Cancelled")
    with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "noplaylist": True}) as ydl:
        e = ydl.extract_info(url, download=False)
    dst = os.path.join(folder, f"{e['id']}.mp4")
    if not os.path.isfile(dst):
        fmt = "bv*[vcodec^=avc1][height<=720]+ba[ext=m4a]/b[vcodec^=avc1][height<=720]/bv*[height<=720]+ba/b[height<=720]/b"
        with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "format": fmt, "merge_output_format": "mp4",
                               "outtmpl": dst, "noplaylist": True, "noprogress": True}) as ydl:
            ydl.download([url])
    return {"file": dst, "id": e["id"], "title": e.get("title") or "", "channel": e.get("channel") or "", "tag": film,
            "url": url}


def youtube(query, folder, must, cancel, log, n=1):
    """The first `n` short uploads for a search whose title has `must` in it (the film's name)."""
    import yt_dlp
    with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "noprogress": True, "extract_flat": True}) as ydl:
        found = ydl.extract_info(f"ytsearch{n * 5}:{query}", download=False).get("entries") or []
    got = []
    fmt = ("bv*[vcodec^=avc1][height<=720]+ba[ext=m4a]/b[vcodec^=avc1][height<=720]/"
           "bv*[height<=720]+ba/b[height<=720]/b")
    for e in found:
        if cancel():
            raise CastError("Cancelled")
        dur, title = e.get("duration") or 0, e.get("title") or ""
        if not dur or dur > CLIP_MAX or (must and _key(must) not in _key(title)):
            continue
        dst = os.path.join(folder, f"{e['id']}.mp4")
        if not os.path.isfile(dst):
            try:
                with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "format": fmt, "merge_output_format": "mp4",
                                       "outtmpl": dst, "noplaylist": True, "noprogress": True}) as ydl:
                    ydl.download([f"https://www.youtube.com/watch?v={e['id']}"])
            except yt_dlp.utils.DownloadError as ex:
                log(f"  skipped {title[:60]}: {str(ex).splitlines()[0][:100]}")
                continue
        if os.path.isfile(dst):
            got.append({"file": dst, "id": e["id"], "title": title, "channel": e.get("channel") or "", "tag": must})
        if len(got) >= n:
            break
    return got


def _readable(ff, fp, path, log):
    """OpenCV reads H.264 here, not AV1 or VP9: re-encode those with this PC's encoder. Returns the .mp4 path."""
    codec = subprocess.run([fp, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name", "-of",
                            "csv=p=0", path], capture_output=True, text=True, stdin=subprocess.DEVNULL,
                           creationflags=editor.CREATE_NO_WINDOW).stdout.strip()
    out = os.path.splitext(path)[0] + ".mp4"
    if codec == "h264" and path == out:
        return out
    _, enc, pix = editor._encoder_args(ff, 1280, 720, 30)
    tmp = os.path.splitext(path)[0] + ".tmp.mp4"
    r = subprocess.run([ff, "-v", "error", "-y", "-i", path, "-an", "-vf", f"format={pix}"] + enc + [tmp],
                       capture_output=True, text=True, stdin=subprocess.DEVNULL, creationflags=editor.CREATE_NO_WINDOW)
    if r.returncode:
        log(f"  can't read {os.path.basename(path)}: {r.stderr.strip()[-150:]}")
        return None
    os.remove(path)
    os.replace(tmp, out)
    return out


def _fix_photo(path):
    """Re-save through OpenCV: some JPEGs from Commons make ffmpeg loop forever. False when unreadable."""
    import cv2
    img = imread(path)
    if img is None:
        os.remove(path)
        return False
    cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tofile(path)
    return True


TMDB = "https://api.themoviedb.org/3"
TMDB_STILLS = ("backdrop", "still")  # tagged images of these kinds are scenes; posters are left out
TMDB_V = 2                           # what fetched TMDB photos are like; older ones are fetched again


def _tmdb(path, key, **params):
    """A TMDB API call: a v3 API key goes in the query, a v4 read access token in the header."""
    head = dict(UA)
    if len(key) > 40:
        head["Authorization"] = f"Bearer {key}"
    else:
        params["api_key"] = key
    url = f"{TMDB}{path}?{urllib.parse.urlencode(params)}"
    return json.load(urllib.request.urlopen(urllib.request.Request(url, headers=head), timeout=60))


def tmdb_photos(name, key, folder, cancel, n=30):
    """The actor's portraits on TMDB and the stills they are tagged in. A portrait has no date, so it only fits parts
    that ask no age; a tagged still carries its film's release year."""
    hits = _tmdb("/search/person", key, query=name).get("results", [])
    hits = [h for h in hits if h.get("name", "").lower() == name.lower()] or hits[:1]
    if not hits:
        return []
    pid = hits[0]["id"]
    recs = [(im["file_path"], None, "portrait", "TMDB portrait")
            for im in _tmdb(f"/person/{pid}/images", key).get("profiles", []) if im.get("height", 0) >= 500]
    try:
        tagged = _tmdb(f"/person/{pid}/tagged_images", key).get("results", [])
    except (OSError, ValueError):
        tagged = []
    for im in tagged:
        m = im.get("media") or {}
        date = m.get("release_date") or m.get("first_air_date") or ""
        if im.get("height", 0) >= 500 and im.get("image_type") in TMDB_STILLS:  # a poster is a title, not a photo
            recs.append((im["file_path"], int(date[:4]) if date[:4].isdigit() else None, "tagged",
                         m.get("title") or m.get("name") or "TMDB still"))
    got = []
    for fp, year, kind, title in recs[:n]:
        dst = os.path.join(folder, f"t{len(got) + 1}{os.path.splitext(fp)[1] or '.jpg'}")
        if not _fetch("https://image.tmdb.org/t/p/original" + fp, dst, cancel) or not _fix_photo(dst):
            continue
        got.append({"file": dst, "title": title, "license": "TMDB", "author": "", "source": "tmdb", "kind": kind,
                    "page": f"https://www.themoviedb.org/person/{pid}", "year": year, "search": ""})
    return got


def photo_years(name, tmdb_key=""):
    """Which photos of the actor the app will find (nothing downloaded): the years of their Commons photos and TMDB
    stills, and how many undated TMDB portraits. For writing the visuals: ask only for years that exist."""
    q = urllib.parse.urlencode({"action": "query", "generator": "search", "gsrsearch": f'intitle:"{name}" filetype:bitmap',
                                "gsrnamespace": 6, "gsrlimit": 40, "prop": "imageinfo", "iiprop": "size|extmetadata",
                                "format": "json"})
    pages = (_get("https://commons.wikimedia.org/w/api.php?" + q).get("query") or {}).get("pages", {}).values()
    surname, commons = name.split()[-1].lower(), []
    for p in pages:
        ii = (p.get("imageinfo") or [{}])[0]
        md = ii.get("extmetadata", {})
        if surname in p["title"].lower() and ii.get("height", 0) >= 500 \
                and re.search(r"CC|Public domain|PD", md.get("LicenseShortName", {}).get("value", ""), re.I):
            commons.append(_year(md, p["title"]))
    out = {"commons": sorted(y or 0 for y in commons), "tmdb": [], "portraits": 0}
    if tmdb_key:
        hits = _tmdb("/search/person", tmdb_key, query=name).get("results", [])
        hits = [h for h in hits if h.get("name", "").lower() == name.lower()] or hits[:1]
        if hits:
            pid = hits[0]["id"]
            out["portraits"] = len(_tmdb(f"/person/{pid}/images", tmdb_key).get("profiles", []))
            for im in _tmdb(f"/person/{pid}/tagged_images", tmdb_key).get("results", []):
                if im.get("image_type") not in TMDB_STILLS:
                    continue
                m = im.get("media") or {}
                date = m.get("release_date") or m.get("first_air_date") or ""
                out["tmdb"].append(int(date[:4]) if date[:4].isdigit() else 0)
            out["tmdb"].sort()
    return out


def gather(pkg, folder, ff, fp, log, progress, cancel, tmdb_key=""):
    """Photos and clips for every actor and the film, kept in `folder`/src; sources.json lists them (and is reused,
    so a second run only fetches what is missing)."""
    path = os.path.join(folder, "sources.json")
    try:
        with open(path, encoding="utf-8") as f:
            src = json.load(f)
    except (OSError, ValueError):
        src = {}
    jobs = [("film", None)] + [(c["id"], c) for c in pkg["cast"]]
    for k, (who, c) in enumerate(jobs):
        progress(f"Finding photos and clips ({k + 1}/{len(jobs)}): {c['name'] if c else pkg['film']}…", 0.02 + 0.2 * k / len(jobs))
        item = src.setdefault(who, {"photos": [], "clips": [], "queries": []})
        sub = os.path.join(folder, "src", who)
        os.makedirs(sub, exist_ok=True)
        if c and (not item["photos"] or item.get("spread") != PHOTOS):  # fetched before photos were spread over the years
            try:
                item["photos"] = commons_photos(c["name"], sub, cancel)
                item["searches"] = []
                item.pop("tmdb", None)
                item["spread"] = PHOTOS
            except (OSError, ValueError, KeyError) as ex:
                log(f"  Commons photos of {c['name']}: {ex}")
            log(f"{c['name']}: {len(item['photos'])} photo(s) on Wikimedia Commons, years: "
                + ", ".join(str(p["year"] or "?") for p in item["photos"]))
        if c and tmdb_key and item.get("tmdb") != TMDB_V:  # not yet, or fetched when posters still got in
            try:
                found = tmdb_photos(c["name"], tmdb_key, sub, cancel)
                item["photos"] = [p for p in item["photos"] if p.get("source") != "tmdb"] + found
                item["tmdb"] = TMDB_V
                log(f"{c['name']}: {len(found)} photo(s) on TMDB, years: "
                    + ", ".join(str(p["year"] or "?") for p in found))
            except (OSError, ValueError, KeyError) as ex:
                log(f"  TMDB photos of {c['name']}: {ex}")
        if c and item.get("openverse") != OPENVERSE_V:
            try:
                found = openverse_photos(c["name"], sub, cancel)
                item["photos"] = [p for p in item["photos"] if p.get("source") != "openverse" or p.get("search")] + found
                item["openverse"] = OPENVERSE_V
                log(f"{c['name']}: {len(found)} photo(s) on Openverse, years: "
                    + ", ".join(str(p["year"] or "?") for p in found))
            except (OSError, ValueError, KeyError) as ex:
                log(f"  Openverse photos of {c['name']}: {ex}")
        for v in pkg["visuals"] if c else []:  # the photos one part of the story asks for: "with his wife", "Emmy"…
            if v["who"] != who or not v["search"] or v["search"] in item.setdefault("searches", []):
                continue
            try:
                found = commons_photos(c["name"], sub, cancel, 6, v["search"], f"s{len(item['searches']) + 1}_")
            except (OSError, ValueError, KeyError) as ex:
                log(f"  Commons search “{v['search']}”: {ex}")
                continue
            if len(found) < 3:  # Commons has little of that moment: Openverse (Flickr) may have it
                try:
                    found += openverse_photos(c["name"], sub, cancel, 4, v["search"], f"ovs{len(item['searches']) + 1}_")
                except (OSError, ValueError, KeyError) as ex:
                    log(f"  Openverse search “{v['search']}”: {ex}")
            item["photos"] += found
            item["searches"].append(v["search"])
            log(f"Commons/Openverse “{v['search']}”: {len(found)} photo(s)")
        scenes = list(dict.fromkeys(v.get("scene") for v in pkg["visuals"] if v.get("scene")))
        queries = ([(q, pkg["film"], 3) for q in pkg["filmClips"]] + [(q, pkg["film"], 1) for q in scenes] if not c else
                   [(q, pkg["film"], 2) for q in c["clips"]] + [(f["query"], f["name"], 1) for f in c["films"]])
        for url in dict.fromkeys(v.get("video") for v in pkg["visuals"] if v.get("video")) if not c else ():
            if url in item["queries"]:
                continue
            try:
                got = youtube_url(url, sub, pkg["film"], cancel)
                item["clips"].append(got)
                item["queries"].append(url)
                log(f"{url}: {got['title'][:60]}")
            except CastError:
                raise
            except Exception as ex:  # noqa: BLE001 - a video that will not download must not stop the rest
                log(f"  Video {url}: {str(ex).splitlines()[0][:120]}")
        if not c and "commons" not in item["queries"]:
            try:
                item["clips"] += commons_videos(pkg["film"], sub, cancel, pkg["commons"])
            except (OSError, ValueError, KeyError) as ex:
                log(f"  Commons trailer: {ex}")
            item["queries"].append("commons")
        have = {x["id"] for v in src.values() for x in v["clips"]}
        for q, must, n in queries:
            if q in item["queries"]:
                continue
            try:
                found = youtube(q, sub, must, cancel, log, n)
                if not c and q in scenes:  # these clips show that scene, also one an earlier search found
                    by_id = {x["id"]: x for v in src.values() for x in v["clips"]}
                    for x in found:
                        for y in (x, by_id.get(x["id"])):
                            if y is not None and q not in y.setdefault("scenes", []):
                                y["scenes"].append(q)
                new = [x for x in found if x["id"] not in have]
            except CastError:
                raise
            except Exception as ex:  # noqa: BLE001 - one failed search must not stop the others
                log(f"  YouTube search “{q}”: {str(ex).splitlines()[0][:120]}")
                continue
            item["clips"] += new
            have |= {x["id"] for x in new}
            item["queries"].append(q)
            log(f"“{q}”: " + (", ".join(x["title"][:50] for x in new) or "nothing usable"))
        for x in item["clips"]:
            if os.path.isfile(x["file"]) and not x.get("checked"):
                x["file"] = _readable(ff, fp, x["file"], log)
                x["checked"] = bool(x["file"])
        item["clips"] = [x for x in item["clips"] if x.get("file") and os.path.isfile(x["file"])]
        with open(path, "w", encoding="utf-8") as f:
            json.dump(src, f, ensure_ascii=False, indent=1)
    return src


# ---------- 2. scan ----------
def _model(models_dir, name, url):
    path = os.path.join(models_dir, name)
    if not os.path.isfile(path):
        os.makedirs(models_dir, exist_ok=True)
        urllib.request.urlretrieve(url, path + ".part")
        os.replace(path + ".part", path)
    return path


class Eyes:
    """Faces (YuNet), who they are (SFace against the actors' photos) and on-screen text (PP-OCR)."""

    def __init__(self, models_dir):
        import cv2
        self.cv2 = cv2
        self.yunet = smartcut.ensure_yunet(models_dir)
        self.rec = cv2.FaceRecognizerSF.create(_model(models_dir, SFACE_FILE, SFACE_URL), "")
        self.text = cv2.dnn_TextDetectionModel_DB(_model(models_dir, TEXT_FILE, TEXT_URL))
        self.text.setBinaryThreshold(0.3).setPolygonThreshold(0.5).setMaxCandidates(200).setUnclipRatio(2.0)
        self.text.setInputParams(1.0 / 255.0, (736, 736), (122.67891434, 116.66876762, 104.00698793), True)
        self.refs = {}

    def faces(self, img, thr=0.75):
        """[(unit SFace feature, share of the frame, box)] for every face big enough to compare."""
        import numpy as np
        h, w = img.shape[:2]
        k = 640 / max(h, w)
        small = self.cv2.resize(img, (int(w * k), int(h * k))) if k < 1 else img
        k = min(k, 1)
        det = self.cv2.FaceDetectorYN.create(self.yunet, "", (small.shape[1], small.shape[0]), thr)
        _, found = det.detect(small)
        out = []
        for f in (found if found is not None else []):
            if f[2] < 28:
                continue
            feat = self.rec.feature(self.rec.alignCrop(small, f)).flatten()
            out.append((feat / np.linalg.norm(feat), float(f[2] * f[3]) / (small.shape[0] * small.shape[1]), f[:4] / k))
        return out

    def who_is(self, feat):
        best, score = None, MATCH
        for who, feats in self.refs.items():
            s = max((float(feat @ r) for r in feats), default=0)
            if s > score:
                best, score = who, s
        return best, score

    def text_share(self, img):
        return self.text_info(img)[0]

    def text_boxes(self, img):
        """Every line of text in the picture, as corner points in the picture's own pixels."""
        h, w = img.shape[:2]
        boxes, _ = self.text.detect(self.cv2.resize(img, (736, 736)))
        return [b.reshape(-1, 2) * (w / 736, h / 736) for b in boxes]

    def text_info(self, img):
        """(share of the frame covered by text, whether text sits in a corner: a channel's logo or watermark)."""
        boxes, _ = self.text.detect(self.cv2.resize(img, (736, 736)))
        share = sum(self.cv2.contourArea(b.astype("float32")) for b in boxes) / (736 * 736)
        corner = any((cx < 0.3 * 736 or cx > 0.7 * 736) and (cy < 0.15 * 736 or cy > 0.85 * 736)
                     for cx, cy in (b.reshape(-1, 2).mean(0) for b in boxes))
        return share, corner

    def learn(self, actors):
        """Each actor's face from their photos. In group photos keep the face that looks like their other photos;
        a stranger in the photo set (it matches none of the others) is dropped."""
        import numpy as np
        for who, files in actors.items():
            per = [self.faces(img, .45) for img in (imread(p) for p in files) if img is not None]
            single = [f[0][0] for f in per if len(f) == 1]
            if not single:
                allf = [x[0] for f in per for x in f]
                if allf:
                    single = [max(allf, key=lambda a: sum(float(a @ b) > MATCH for b in allf))]
            mean = np.mean(single, 0) if single else None
            feats = list(single)
            for f in per:
                if len(f) > 1 and mean is not None:
                    best = max(f, key=lambda x: float(x[0] @ mean))
                    if float(best[0] @ mean) > MATCH:
                        feats.append(best[0])
            if len(feats) > 2:
                feats = [f for i, f in enumerate(feats) if any(float(f @ g) > MATCH for j, g in enumerate(feats) if j != i)]
            self.refs[who] = feats

    def frame(self, path, t):
        c = self.cv2.VideoCapture(path)
        c.set(self.cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, img = c.read()
        c.release()
        return img if ok else None

    def shots(self, path, cancel, step=0.5):
        """Shots of one clip: a new shot where the middle of the picture jumps (letterbox bars hide nothing there).
        Frames are read in order (seeking is not exact in every file), one every `step` seconds."""
        import numpy as np
        cv2 = self.cv2
        cap = cv2.VideoCapture(path)
        fps = cap.get(cv2.CAP_PROP_FPS) or 25
        every = max(1, round(fps * step))
        out, cur, prev, t, n = [], None, None, 0.0, -1
        while True:
            n += 1
            if not cap.grab():
                break
            if n % every:
                continue
            if cancel():
                raise CastError("Cancelled")
            ok, img = cap.retrieve()
            if not ok:
                break
            t = n / fps
            h, w = img.shape[:2]
            mid = cv2.resize(cv2.cvtColor(img[h // 5:h - h // 5, w // 8:w - w // 8], cv2.COLOR_BGR2GRAY), (64, 36)).astype(np.float32)
            cut = prev is None or float(np.mean(np.abs(mid - prev))) > 28
            prev = mid
            if cut:
                if cur:
                    cur["end"] = t
                    out.append(cur)
                cur = {"start": t, "end": None, "who": {}, "face": 0.0, "faces": 0}
            fs = self.faces(img)
            cur["faces"] = max(cur["faces"], len(fs))
            for feat, area, _box in fs:
                name, s = self.who_is(feat)
                cur["face"] = max(cur["face"], area)
                if name:
                    cur["who"][name] = max(cur["who"].get(name, 0), round(float(s), 3))
        cap.release()
        if cur:
            cur["end"] = t
            out.append(cur)
        return [s for s in out if s["end"] - s["start"] >= 1.0]


def photo_files(src, who):
    """The photos to learn the actor's face from: not film stills they are only tagged in, often with others."""
    return [p["file"] for p in src.get(who, {}).get("photos", []) if os.path.isfile(p["file"]) and p.get("kind") != "tagged"]


def scan(pkg, folder, src, eyes, log, progress, cancel):
    """Every clip's shots with who is in them. Kept per clip in shots/, and redone when the photos change."""
    eyes.learn({c["id"]: photo_files(src, c["id"]) for c in pkg["cast"]})
    for c in pkg["cast"]:
        log(f"{c['name']}: {len(eyes.refs.get(c['id'], []))} reference face(s)")
    refs_key = hashlib.sha1(json.dumps({k: [round(float(x), 4) for f in v for x in f[:8]] for k, v in eyes.refs.items()},
                                       sort_keys=True).encode()).hexdigest()[:12]
    clips = [(who, x) for who, v in src.items() for x in v["clips"]]
    os.makedirs(os.path.join(folder, "shots"), exist_ok=True)
    out = []
    for k, (who, x) in enumerate(clips):
        progress(f"Looking for the actors in the clips ({k + 1}/{len(clips)})…", 0.22 + 0.33 * k / max(1, len(clips)))
        cache = os.path.join(folder, "shots", f"{x['id']}.json")
        try:
            with open(cache, encoding="utf-8") as f:
                got = json.load(f)
            if got.get("refs") != refs_key:
                raise ValueError
            ss = got["shots"]
        except (OSError, ValueError, KeyError):
            ss = eyes.shots(x["file"], cancel)
            with open(cache, "w", encoding="utf-8") as f:
                json.dump({"refs": refs_key, "shots": ss}, f)
        for s in ss:
            s.update(file=x["file"], tag=x.get("tag") or "", owner=who, trailer="trailer" in x.get("title", "").lower(),
                     scenes=x.get("scenes") or [], url=x.get("url") or "")
        out += ss
        log(f"{x.get('title', x['id'])[:60]}: {len(ss)} shots, "
            + ", ".join(f"{c['name'].split()[-1]} {sum(1 for s in ss if s['who'].get(c['id'], 0) >= SURE)}" for c in pkg["cast"]))
    return out


# ---------- 3. plan ----------
REQ = ("t0", "t1", "show", "who", "tag", "years", "search", "people", "card", "note", "v", "text", "hook", "scene",
       "video", "at")


def frame_at(path, t):
    import cv2
    c = cv2.VideoCapture(path)
    c.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
    ok, img = c.read()
    c.release()
    return img if ok else None


def thumb(p, w=320):
    """A small JPEG of a piece (the middle of the part of the clip we use, or the photo) as a data: URL; "" if none."""
    import cv2
    import numpy as np
    if p.get("kind") not in ("clip", "photo", "still", "thenNow") or not p.get("file"):
        return ""
    img = frame_at(p["file"], p.get("ss", 0) + (p["t1"] - p["t0"]) / 2) if p["kind"] == "clip" else imread(p["file"])
    h = w * 9 // 16
    canvas = np.zeros((h, w, 3), np.uint8)
    if img is not None:
        k = min(w / img.shape[1], h / img.shape[0])
        small = cv2.resize(img, (max(1, int(img.shape[1] * k)), max(1, int(img.shape[0] * k))), interpolation=cv2.INTER_AREA)
        y, x = (h - small.shape[0]) // 2, (w - small.shape[1]) // 2
        canvas[y:y + small.shape[0], x:x + small.shape[1]] = small
    ok, buf = cv2.imencode(".jpg", canvas, [cv2.IMWRITE_JPEG_QUALITY, 75])
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode()


def review_sheets(plan, folder, per_sheet=20):
    """Contact sheets of the plan to check it in one look: for each piece its number, its words and what it shows
    (a clip's start, middle and end; a still or photo). Written to <folder>\\review\\sheet-NN.jpg; returns the paths."""
    import cv2
    import numpy as np
    out_dir = os.path.join(folder, "review")
    os.makedirs(out_dir, exist_ok=True)
    for f in os.listdir(out_dir):
        if f.startswith("sheet-") and f.endswith(".jpg"):
            os.remove(os.path.join(out_dir, f))
    w, h, text_w = 240, 135, 520
    rows = []
    for n, p in enumerate(plan, 1):
        d = p["t1"] - p["t0"]
        if p["kind"] == "clip" and p.get("file"):
            imgs = [frame_at(p["file"], p.get("ss", 0) + t) for t in (0.2, d / 2, d - 0.2)]
        else:
            imgs = [imread(p["file"]) if p.get("file") else None]
        row = np.zeros((h + 22, w * 3 + text_w, 3), np.uint8)
        for k, img in enumerate(imgs):
            if img is not None:
                row[22:, k * w:(k + 1) * w] = cv2.resize(img, (w, h), interpolation=cv2.INTER_AREA)
        src = os.path.splitext(os.path.basename(p.get("clip") or p.get("file") or ""))[0]
        head = f"{n}  {p['kind']}  {src[:16]}  {p.get('ss', '') if p['kind'] in ('clip', 'still') else ''}"
        flag = p.get("why") or ("check" if p.get("near") else "") or ("NO PICTURE" if p["kind"] == "missing" else "")
        cv2.putText(row, head, (4, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 255, 255), 1, cv2.LINE_AA)
        if flag:
            cv2.putText(row, flag[:60], (w * 3 + 8, 16), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 140, 255), 1, cv2.LINE_AA)
        line, y = "", 44
        for word in p["text"].encode("ascii", "replace").decode().split():
            if len(line) + len(word) > 56:
                cv2.putText(row, line, (w * 3 + 8, y), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA)
                line, y = "", y + 20
            line += word + " "
        cv2.putText(row, line, (w * 3 + 8, y), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (255, 255, 255), 1, cv2.LINE_AA)
        rows.append(row)
    paths = []
    for i in range(0, len(rows), per_sheet):
        path = os.path.join(out_dir, f"sheet-{i // per_sheet + 1:02d}.jpg")
        cv2.imencode(".jpg", np.vstack(rows[i:i + per_sheet]), [cv2.IMWRITE_JPEG_QUALITY, 85])[1].tofile(path)
        paths.append(path)
    return paths


class Planner:
    """A picture for every piece of the narration that shows exactly what its visual asks for, never the same shot or
    photo twice. A piece with no such picture is left "missing" for the user to fill: never a generic stand-in."""

    def __init__(self, pkg, src, shots, eyes, stills_dir):
        import numpy as np
        self.np, self.pkg, self.eyes, self.stills_dir = np, pkg, eyes, stills_dir
        self.shots = [dict(s, who={k: v for k, v in s["who"].items() if v >= SURE}) for s in shots]
        # a clip may play on across cuts in the same upload (as the film itself does): where each shot's run ends
        self.run_end = {}
        for f in {x["file"] for x in self.shots}:
            run = sorted((x for x in self.shots if x["file"] == f), key=lambda x: x["start"])
            end = None
            for a, b in zip(reversed(run), [None] + list(reversed(run))[:-1]):
                end = a["end"] if b is None or b["start"] - a["end"] > 0.3 else end
                self.run_end[(f, a["start"])] = end
        self.names = {c["id"]: (c["name"].upper(), c["role"]) for c in pkg["cast"]}
        self._bad, self._looks, self._corner = {}, {}, False
        self.photos = {c["id"]: self._distinct(self._of_actor(
            [p for p in src.get(c["id"], {}).get("photos", []) if os.path.isfile(p["file"])], c["id"])) for c in pkg["cast"]}

    # what a shot or photo shows
    def frame(self, path, t):
        return frame_at(path, t)

    def card(self, img):
        """(a card or black frame, the share covered by text). A card is one flat colour with text on it; a soft
        black-and-white scene is flat too, without text."""
        np = self.np
        h, w = img.shape[:2]
        mid = img[h // 6:h - h // 6, w // 10:w - w // 10]
        med = np.median(mid.reshape(-1, 3), 0)
        flat = float(np.mean(np.all(np.abs(mid.astype(int) - med) < 28, 2)))
        b, g, r = med
        share, corner = self.eyes.text_info(img)
        self._corner = corner   # read by clean(): text in a corner does not spoil a shot, it only asks for a look
        # a dark scene still has texture; only a near-black, even frame counts as black
        return ((mid.mean() < 24 and mid.std() < 9) or flat > 0.97 or (flat > 0.55 and share > 0.02) or (g > r + 40 and g > b + 40)), share

    def bad(self, s, text_max=TEXT_MAX):
        """Rating and title cards, black frames, credits, a trailer's first seconds. A long shot (often several
        scenes run together by a fade) is judged only in the part that is used: see clean()."""
        key = (s["file"], s["start"])
        if key not in self._bad:
            verdict, text = s.get("trailer") and s["start"] < 6, 0.0
            for f in (0.25, 0.5, 0.75) if s["end"] - s["start"] <= 8 else ():
                img = None if verdict else self.frame(s["file"], s["start"] + (s["end"] - s["start"]) * f)
                if img is not None:
                    is_card, share = self.card(img)
                    verdict, text = verdict or is_card, max(text, share)
            self._bad[key] = (bool(verdict), text)
        verdict, text = self._bad[key]
        return verdict or text > text_max

    def look(self, s):
        """A small normalised picture of the shot: the same scene in another upload looks the same."""
        key = (s["file"], s["start"])
        if key not in self._looks:
            np, cv2 = self.np, self.eyes.cv2
            img = self.frame(s["file"], (s["start"] + s["end"]) / 2)
            g = cv2.resize(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), (48, 27)).astype(np.float32) if img is not None else np.zeros((27, 48), np.float32)
            self._looks[key] = (g - g.mean()) / (g.std() + 1e-6)
        return self._looks[key]

    def shows(self, path, t, who):
        img = self.frame(path, t)
        return img is not None and any(self.eyes.who_is(e)[0] == who for e, _a, _b in self.eyes.faces(img))

    def best_window(self, s, d, who):
        """Where in the shot to start: around the biggest face of `who` (or any face), not an empty wall."""
        best, t, score = None, s["start"], -1
        while t + 0.01 < s["end"]:
            img = self.frame(s["file"], t)
            if img is not None:
                for feat, area, _box in self.eyes.faces(img):
                    v = area * (3 if who and self.eyes.who_is(feat)[0] == who else 1)
                    if v > score:
                        best, score = t, v
            t += 0.5
        if best is None:
            best = (s["start"] + s["end"]) / 2
        return max(s["start"], min(best - d / 2, s["end"] - d))

    def clean(self, s, ss, d, text_max=TEXT_MAX):
        """(usable, what the user should check in it): no card or credits, and no more text than allowed. Words on
        the picture (allowed for another film's trailer) or a logo in a corner are fine but asked to be checked."""
        why = ""
        # a clip can run past its scene into a card or a black gap: look at it every ~0.75 s and at its last frame
        n = max(3, int(d / 0.75) + 1)
        for t in [ss + 0.05 + (d - 0.1) * k / (n - 1) for k in range(n)]:
            img = self.frame(s["file"], t)
            if img is not None:
                is_card, share = self.card(img)
                if is_card or share > text_max:
                    return False, ""
                if share > TEXT_MAX:
                    why = "words on the picture"
                elif self._corner and not why:
                    why = "a logo or watermark in a corner"
        return True, why

    def _of_actor(self, recs, who):
        """Only photos where the actor's own face is found (a file name can say the name and show a comic page),
        with the number of faces in them."""
        out = []
        for r in recs:
            img = imread(r["file"])
            fs = self.eyes.faces(img, .5) if img is not None else []
            if any(self.eyes.who_is(e)[0] == who for e, _a, _b in fs):
                out.append(dict(r, faces=len(fs)))
        return out

    def _distinct(self, recs):
        """The same photo twice (another crop, another upload) scores ~0.9 in SFace, two photos of one person less."""
        keep, seen = [], []
        for r in recs:
            img = imread(r["file"])
            fs = self.eyes.faces(img, .5) if img is not None else []
            e = max(fs, key=lambda q: q[1])[0] if fs else None
            if e is None or all(float(e @ o) < 0.85 for o in seen):
                keep.append(r)
                if e is not None:
                    seen.append(e)
        return keep

    # picking
    def clip(self, pred, piece, plan, skip, key=lambda s: -s["face"], face=True):
        """The best shot that is long enough, unused, not near a used one, not the same scene again, clean of text
        in the part we use, and showing the piece's actor in the middle when it was picked for them (`face`)."""
        d, who = piece["t1"] - piece["t0"], piece["who"]
        text_max = TEXT_MAX_OTHER if piece["show"] == "clip" else TEXT_MAX
        clips = [dict(p, file=p.get("clip") or p["file"]) for p in plan  # stills come from shots too
                 if p and p["kind"] in ("clip", "still") and not p.get("custom")]
        used = {(p["file"], p["src"]) for p in clips}
        looks = [self.look({"file": p["file"], "start": p["src"], "end": p["srcend"]}) for p in clips]
        uses = {}
        for p in clips:
            uses[p["file"]] = uses.get(p["file"], 0) + 1
        long = lambda s: dict(s, end=self.run_end.get((s["file"], s["start"]), s["end"]))  # noqa: E731
        # an upload already used a lot goes to the back, so one clip does not fill the video
        pool = sorted((long(s) for s in self.shots if pred(s) and self.run_end.get((s["file"], s["start"]), s["end"]) - s["start"] >= d - 0.1
                       and (s["file"], s["start"]) not in used and (s["file"], s["start"]) not in skip
                       and all(not (s["file"] == p["file"] and abs(s["start"] - p["src"]) < 8) for p in clips)),
                      key=lambda s: (uses.get(s["file"], 0) >= SOURCE_SOFT_MAX, key(s)))
        backup = None   # a usable shot with something to check: taken only when no clean one is found
        for s in pool[:40]:
            if self.bad(s, text_max) or any(float(self.np.mean(self.look(s) * o)) > 0.85 for o in looks):
                continue
            best = self.best_window(s, d, who)
            lo, hi = s["start"], max(s["start"], s["end"] - d)
            # around the face first; a long shot can run into a fade or a card, so then try its other parts
            tries = dict.fromkeys(round(min(hi, max(lo, t)), 2) for t in (best, best - d / 2, best + d / 2, lo, hi))
            for ss in tries:
                # a shot's run can reach a part another piece already plays (other shots of the same run lead there)
                if any(s["file"] == p["file"] and abs(ss - p.get("ss", p["src"])) < 8 for p in clips):
                    continue
                ok, why = self.clean(s, ss, d, text_max)
                if not ok:
                    continue
                if face and who and who in s["who"] and not self.shows(s["file"], ss + d / 2, who):
                    continue
                if piece["card"] and not (self.shows(s["file"], ss + 0.2, who) and self.shows(s["file"], ss + d - 0.2, who)):
                    continue
                got = {"kind": "clip", "file": s["file"], "src": s["start"], "srcend": s["end"], "ss": round(ss, 3)}
                if not why:
                    return got
                backup = backup or dict(got, near=True, why=why)
                break
        return backup

    def pinned(self, piece, plan, skip):
        """The package names the exact seconds (`at`) of an upload: play inside them, whatever the shot cuts or faces
        say, and not a second another piece already plays. A stretch shorter than the piece plays on from its start."""
        f = next((s["file"] for s in self.shots if s.get("url") == piece["video"]), None)
        if not f:
            return None
        d, (a, b) = piece["t1"] - piece["t0"], piece["at"]
        played = [(p.get("ss", p["src"]), p.get("ss", p["src"]) + p["t1"] - p["t0"]) for p in plan
                  if p and p["kind"] in ("clip", "still") and not p.get("custom") and (p.get("clip") or p["file"]) == f]
        played += [(x[1], x[1] + d) for x in skip if isinstance(x, tuple) and x[0] == f and x[1] is not None]
        backup = None
        for k in range(int(max(0.0, b - a - d) / 0.5) + 1):
            ss = round(a + k * 0.5, 3)
            if any(ss < e - 0.05 and ss + d > s + 0.05 for s, e in played):
                continue
            ok, why = self.clean({"file": f}, ss, d)
            if not ok:
                continue
            got = {"kind": "clip", "file": f, "src": ss, "srcend": round(ss + d, 3), "ss": ss}
            if not why:
                return got
            backup = backup or dict(got, near=True, why=why)
        return backup

    def photo(self, piece, plan, skip):
        """A photo of the actor that meets the piece's ask: from its Commons search, taken in its years (a photo
        with no known date never counts as young or old), with enough people in it."""
        used = {p["file"] for p in plan if p and p["kind"] == "photo"}

        def find(search, years, people):
            for r in self.photos.get(piece["who"], []):
                if r["file"] in used or r["file"] in skip:
                    continue
                if search and r.get("search") != search:
                    continue
                if years and not (r.get("year") and years[0] <= r["year"] <= years[1]):
                    continue
                if r.get("faces", 1) < people:
                    continue
                return r
            return None

        r = find(piece["search"], piece["years"], piece["people"])
        if r:
            return {"kind": "photo", "file": r["file"], "year": r.get("year")}
        # nothing shows that moment (the wedding, the award): the actor in those years, marked for the user to check
        if piece["years"]:
            r = find("", [piece["years"][0] - NEAR_YEARS, piece["years"][1] + NEAR_YEARS], 1)
            if r:
                return {"kind": "photo", "file": r["file"], "year": r.get("year"), "near": True,
                        "why": "a photo from those years, not of that moment"}
        return None

    def still(self, got, piece):
        """A frame of the chosen shot as a picture (shown with the slow zoom): the scene the words name, without
        playing more film than the share allows."""
        os.makedirs(self.stills_dir, exist_ok=True)
        t = got["ss"] + (piece["t1"] - piece["t0"]) / 2
        img = self.frame(got["file"], t)
        if img is None:
            return None
        dst = os.path.join(self.stills_dir, hashlib.sha1(f"{got['file']}|{t:.2f}".encode()).hexdigest()[:16] + ".jpg")
        self.eyes.cv2.imencode(".jpg", img, [self.eyes.cv2.IMWRITE_JPEG_QUALITY, 92])[1].tofile(dst)
        return dict(got, kind="still", clip=got["file"], file=dst)

    def then_now(self, piece, plan, skip):
        """The actor in this film (a still of their biggest face in its clips, else a photo from the film's years)
        beside their latest dated photo - from their last years when they died."""
        who = piece["who"]
        actor = next(c for c in self.pkg["cast"] if c["id"] == who)
        short = dict(piece, show="film", t1=piece["t0"] + 2.0, card=False, hook=False)
        got = self._film(short, plan, skip)
        then = (self.still(got, short) or {}).get("file", "") if got else ""
        year = int(self.pkg["year"]) if str(self.pkg["year"]).isdigit() else None
        if not then and year:
            r = self.photo(dict(short, show="photo", years=[year - 5, year + 5], search="", people=1), plan, skip)
            then = r["file"] if r else ""
        dated = sorted((r for r in self.photos.get(who, []) if r.get("year") and r["file"] != then
                        and (not actor["died"] or r["year"] <= actor["died"])
                        and r["year"] >= (year or 0) + 10), key=lambda r: -r["year"])  # NOW: not the film's years
        used = {p.get("file") for p in plan if p}
        now = next((r for r in dated if r["file"] not in used), dated[0] if dated else None)
        p = {"kind": "thenNow", "file": "", "then": then, "now": now["file"] if now else "",
             "year": now["year"] if now else None, "label": f"DIED ({actor['died']})" if actor["died"] else "NOW"}
        return compose(p, self.stills_dir, self.eyes, who)

    def pick(self, piece, plan, skip=frozenset(), still=False):
        if piece["show"] == "thenNow":
            return self.then_now(piece, plan, skip)
        if piece["show"] == "photo":
            return self.photo(piece, plan, skip)
        got = self._film(piece, plan, skip)
        return self.still(got, piece) if got and still else got

    def _film(self, piece, plan, skip):
        who, tag = piece["who"], piece["tag"]
        same = lambda s: _key(s["tag"]) == tag  # noqa: E731
        T = lambda pred, key=lambda s: -s["face"], face=True: self.clip(pred, piece, plan, skip, key, face)  # noqa: E731
        if piece["show"] == "film" and piece.get("video") and piece.get("at"):  # that stretch of the given video
            a, b = piece["at"]
            got = self.pinned(piece, plan, skip) or T(lambda s: s.get("url") == piece["video"] and s["start"] < b and s["end"] > a, face=False)
            if got:
                return got
            if not piece.get("scene"):
                got = T(same, face=False)
                return dict(got, near=True, why="not from the given part of the video") if got else None
        if piece["show"] == "film" and piece.get("scene"):  # the scene the words talk about; else another, to check
            scene = lambda s: same(s) and piece["scene"] in s.get("scenes", [])  # noqa: E731
            got = (T(lambda s: scene(s) and who in s["who"]) if who else None) or T(scene, face=False)
            if got:
                return got
            got = (T(lambda s: same(s) and who in s["who"]) if who else None) or T(same, face=False)
            return dict(got, near=True, why="not the scene the words name") if got else None
        if piece["show"] == "film":   # this film: with the actor in it, or (no actor named) a scene with none of the cast
            if who:
                return T(lambda s: same(s) and who in s["who"])
            return T(lambda s: same(s) and not s["who"], key=lambda s: (s["faces"], s["start"])) or T(same)
        # another film: the actor in it if we can see them, else any scene of that film
        got = T(lambda s: same(s) and who in s["who"]) if who else None
        if got or not who:
            return got or T(same, face=False)
        got = T(same, face=False)
        name = next(c["name"] for c in self.pkg["cast"] if c["id"] == who)
        return dict(got, near=True, why=f"{name} is not in this scene") if got else None

    def pieces(self, words, log=lambda _m: None):
        """The narration cut where each visual's words start. The hook (before the first actor's name card, at most
        the first ~30 s) is film, in clips of any length; after it a stretch of film is cut into clips, and a
        stretch of photos into pictures of ~5.5 s. A film stretch is cut where sentences end, so a clip lasts as long as
        its words (2.5-8 s), not a fixed length."""
        edl, _end = whatif.cut_list({"shots": [(v["from"], i) for i, v in enumerate(self.pkg["visuals"])]}, words, log)
        hook_end = next((t0 for i, t0, _t1 in edl if self.pkg["visuals"][i]["card"] or t0 >= HOOK_MAX), HOOK_MAX)
        out = []
        for i, t0, t1 in edl:
            v = self.pkg["visuals"][i]
            hook = bool(t0 < hook_end - 0.01)  # numpy floats from Whisper would make it a numpy bool, which JSON refuses
            d = t1 - t0
            n = int(1 if v["show"] == "thenNow" else max(1, round(d / 6)) if hook
                    else -(-d // CLIP_LONGEST) if v["show"] != "photo" else max(1, round(d / 5.5)))
            cuts = [t0 + d * k / n for k in range(n)] + [t1]
            if n > 1 and v["show"] != "photo" and not hook:   # move each cut to the nearest sentence end, else word
                ends = [w[1] for w in words if t0 + CLIP_SHORTEST <= w[1] <= t1 - CLIP_SHORTEST and w[2].rstrip()[-1:] in ".!?,;:"]
                starts = [w[0] for w in words if t0 + CLIP_SHORTEST <= w[0] <= t1 - CLIP_SHORTEST]
                for k in range(1, n):
                    near = [e for e in ends if abs(e - cuts[k]) <= 1.5] or starts
                    if near:
                        c = min(near, key=lambda e: abs(e - cuts[k]))
                        if cuts[k - 1] + CLIP_SHORTEST <= c <= t1 - CLIP_SHORTEST:
                            cuts[k] = c
            for k in range(n):
                a, b = cuts[k], cuts[k + 1]
                text = " ".join(w[2] for w in words if a - 0.05 <= w[0] < b - 0.05)
                out.append(dict({x: v.get(x, "") for x in ("show", "who", "tag", "years", "search", "people", "note", "scene", "video", "at")},
                                t0=round(a, 3), t1=round(b, 3), card=v["card"] and k == 0, v=i, text=text, hook=hook))
        return out

    def plan(self, pieces, progress=lambda _t, _v: None, cancel=lambda: False):
        plan, played = [], 0.0
        hook_end = next((p["t0"] for p in pieces if not p["hook"]), 0.0)
        for i, piece in enumerate(pieces):
            if cancel():
                raise CastError("Cancelled")
            progress(f"Choosing the pictures ({i + 1}/{len(pieces)})…", 0.6 + 0.35 * i / max(1, len(pieces)))
            # after the hook: film plays for about its share of the time, and pictures of one kind don't run on (two
            # or three in a row is fine, five is boring) - the scene the words name is otherwise shown as a still
            d = piece["t1"] - piece["t0"]
            elapsed = piece["t1"] - hook_end
            run_clip = run_other = 0
            for p in reversed(plan):
                if p.get("hook") or (p["kind"] == "clip") != (plan[-1]["kind"] == "clip"):
                    break
                run_clip, run_other = (run_clip + 1, 0) if p["kind"] == "clip" else (0, run_other + 1)
            share, share_max = FILM_SHARE if self.pkg.get("kind") == "film" else (CLIP_SHARE, CLIP_SHARE_MAX)
            over = played + d > share * elapsed
            still = not piece["hook"] and (run_clip >= MAX_RUN or (over and (run_other < MAX_RUN
                                                                             or played + d > share_max * elapsed)))
            got = self.pick(piece, plan, still=still)
            if got and got["kind"] == "clip" and not piece["hook"]:
                played += d
            last = plan[-1] if plan else None
            if not got and last and last["v"] == piece["v"] and last["kind"] in ("photo", "missing"):
                last["t1"] = piece["t1"]   # no second photo that fits: the first stays on longer, or one gap to fill, not three
                last["text"] += " " + piece["text"]
                continue
            plan.append(self.piece(piece, got))
        return plan

    def piece(self, piece, got):
        p = dict(piece, **(got or {"kind": "missing", "file": ""}))
        if piece["card"]:
            p["name"] = self.names[piece["who"]]
        return p

    def change(self, plan, i):
        """Another picture that meets the same ask: not one shown anywhere in the video, nor one this piece had."""
        old = plan[i]
        seen = old.get("seen", []) + ([[old.get("clip") or old["file"], old.get("src")]] if old["file"] else [])
        skip = {(f, s) for f, s in seen} | {f for f, s in seen if s is None}  # clips and stills by shot, photos by file
        others = plan[:i] + [None] + plan[i + 1:]
        piece = {k: old.get(k) for k in REQ}
        got = self.pick(piece, others, skip, still=old["kind"] == "still")
        if not got:
            return None
        new = self.piece(piece, got)
        new["seen"] = seen
        return new

    def thumb(self, p):
        return thumb(p)


def _trim_black(img):
    """Cut the black bars a frame of a film (letterbox, pillarbox) or a scan has round it."""
    rows = (img.max(axis=2) > 24).mean(axis=1) > 0.05
    cols = (img.max(axis=2) > 24).mean(axis=0) > 0.05
    if rows.sum() < img.shape[0] * 0.3 or cols.sum() < img.shape[1] * 0.3:
        return img
    y0, y1 = rows.argmax(), len(rows) - rows[::-1].argmax()
    x0, x1 = cols.argmax(), len(cols) - cols[::-1].argmax()
    return img[y0:y1, x0:x1]


_BOXES = {}


def picture_box(path, n=12):
    """(x, y, w, h): the picture inside the black bars of an upload, judged over the whole file. A channel's logo in a
    bar ("CUT SCENE" in the corner of a fan upload) is not picture: a column or row counts only when it is lit over a
    good part of its length in some frame."""
    import cv2
    import numpy as np
    if path in _BOXES:
        return _BOXES[path]
    c = cv2.VideoCapture(path)
    fw, fh = int(c.get(cv2.CAP_PROP_FRAME_WIDTH)), int(c.get(cv2.CAP_PROP_FRAME_HEIGHT))
    total = c.get(cv2.CAP_PROP_FRAME_COUNT) or 0
    rows = cols = None
    for k in range(n if total > n else 0):
        c.set(cv2.CAP_PROP_POS_FRAMES, int(total * (k + 0.5) / n))
        ok, img = c.read()
        if not ok:
            continue
        lit = img.max(axis=2) > 24
        r, cl = lit.mean(axis=1), lit.mean(axis=0)
        rows, cols = (r, cl) if rows is None else (np.maximum(rows, r), np.maximum(cols, cl))
    c.release()
    box = (0, 0, fw, fh)
    if rows is not None:
        ys, xs = np.flatnonzero(rows > 0.35), np.flatnonzero(cols > 0.35)
        if len(ys) > fh * 0.3 and len(xs) > fw * 0.3:
            x0, x1, y0, y1 = int(xs[0]), int(xs[-1]) + 1, int(ys[0]), int(ys[-1]) + 1
            if x0 < 0.02 * fw and fw - x1 < 0.02 * fw:   # a dark edge a few pixels wide is not a bar
                x0, x1 = 0, fw
            if y0 < 0.02 * fh and fh - y1 < 0.02 * fh:
                y0, y1 = 0, fh
            if (x0, y0, x1, y1) != (0, 0, fw, fh):   # a soft edge round the picture: step in a little
                x0, x1 = (x0 + 4, x1 - 4) if x1 - x0 < fw else (x0, x1)
                y0, y1 = (y0 + 4, y1 - 4) if y1 - y0 < fh else (y0, y1)
            box = (x0, y0, x1 - x0, y1 - y0)
    _BOXES[path] = box
    return box


_SUBS = {}


def subtitle_top(eyes, path, box, n=24):
    """Where an upload's burned-in subtitles start in its picture (pixels from the picture's top), or None. Subtitles
    run through the whole upload at one height: text centred in the lowest fifth of a good share of its frames, at
    tops within a few pixels of each other. A sign, a chocolate bar or a cue card in one scene is not that."""
    import cv2
    import numpy as np
    if path in _SUBS:
        return _SUBS[path]
    x, y, w, h = box
    c = cv2.VideoCapture(path)
    total = c.get(cv2.CAP_PROP_FRAME_COUNT) or 0
    tops, seen = [], 0
    for k in range(n if total > n else 0):
        c.set(cv2.CAP_PROP_POS_FRAMES, int(total * (k + 0.5) / n))
        ok, img = c.read()
        if not ok:
            continue
        pic = img[y:y + h, x:x + w]
        if pic.mean() < 20:   # a dark frame has no say
            continue
        seen += 1
        low = [p for p in eyes.text_boxes(pic) if p.mean(0)[1] > 0.8 * h and abs(p.mean(0)[0] - w / 2) < 0.25 * w]
        if low:
            tops.append(min(float(p[:, 1].min()) for p in low))
    c.release()
    top = None
    if seen and len(tops) >= 0.3 * seen:
        mid = float(np.median(tops))
        band = [t for t in tops if abs(t - mid) <= 15]
        if len(band) >= max(3, 0.6 * len(tops)):
            top = min(band)
    _SUBS[path] = top
    return top


def frame_crop(box, size, sub_top=None):
    """[x, y, w, h] to cut out of the upload's frames, or None for the whole frame: the picture without its bars, above
    the subtitles, and made 16:9 when it is close to that already (a 4:3 picture keeps its bars; a scope picture its
    letterbox)."""
    x, y, w, h = box
    if sub_top is not None and sub_top - 6 >= 0.7 * h:   # more would zoom in too far: leave the subtitles
        h = int(sub_top) - 6
    else:
        sub_top = None
    a = w / h
    if sub_top is not None or 1.5 <= a <= 2.0:
        if a > 16 / 9:
            nw = int(h * 16 / 9)
            x, w = x + (w - nw) // 2, nw
        else:
            nh = int(w * 9 / 16)
            y, h = (y if sub_top is not None else y + (h - nh) // 2), nh
    crop = [x - x % 2, y - y % 2, w - w % 2, h - h % 2]
    return None if crop[2] >= size[0] - 1 and crop[3] >= size[1] - 1 else crop


def piece_crop(p, eyes=None):
    """The crop for one clip or film still of the plan (None for photos, the user's own files and clean frames)."""
    if p.get("custom") or p["kind"] not in ("clip", "still"):
        return None
    src = p["file"] if p["kind"] == "clip" else p.get("clip")
    if not src or not os.path.isfile(src):
        return None
    box = picture_box(src)
    import cv2
    c = cv2.VideoCapture(src)
    size = (int(c.get(cv2.CAP_PROP_FRAME_WIDTH)), int(c.get(cv2.CAP_PROP_FRAME_HEIGHT)))
    c.release()
    return frame_crop(box, size, subtitle_top(eyes, src, box) if eyes is not None else None)


def black_spots(ff, path, plan, least=0.4):
    """Where the finished video goes black during the narration (a clip that ran past its scene):
    [(piece number, start s, length s)]."""
    r = subprocess.run([ff, "-v", "info", "-i", path, "-vf", f"scale=320:-2,blackdetect=d={least}:pix_th=0.06", "-an",
                        "-f", "null", "-"], capture_output=True, text=True, errors="replace", stdin=subprocess.DEVNULL,
                       creationflags=editor.CREATE_NO_WINDOW)
    end = plan[-1]["t1"] if plan else 0
    out = []
    for m in re.finditer(r"black_start:([\d.]+) black_end:([\d.]+)", r.stderr or ""):
        a, b = float(m[1]), float(m[2])
        if a < end - 0.05:
            out.append((next((i + 1 for i, p in enumerate(plan) if p["t0"] <= a < p["t1"]), 0), a, b - a))
    return out


def compose(p, folder, eyes=None, who=None):
    """Then & now as one 16:9 picture: each photo cropped to its half around the biggest face (a half with no photo yet
    is left dark). Sets p["file"]; the labels are drawn when the video is made."""
    import cv2
    import numpy as np
    canvas = np.full((H, W, 3), 18, np.uint8)
    for half, x0 in (("then", 0), ("now", W // 2)):
        img = imread(p[half]) if p.get(half) else None
        if img is None:
            continue
        img = _trim_black(img)
        hw = W // 2
        k = max(hw / img.shape[1], H / img.shape[0])
        img = cv2.resize(img, (max(hw, round(img.shape[1] * k)), max(H, round(img.shape[0] * k))), interpolation=cv2.INTER_AREA)
        cx, cy = img.shape[1] / 2, img.shape[0] * 0.4
        faces = eyes.faces(img, .5) if eyes else []
        faces = [f for f in faces if who and eyes.who_is(f[0])[0] == who] or faces  # the actor, not whoever is biggest
        if faces:
            _f, _a, (bx, by, bw, bh) = max(faces, key=lambda q: q[1])
            cx, cy = bx + bw / 2, by + bh / 2 + bh * 0.6   # the face in the upper part, the label under it
        x = int(min(max(cx - hw / 2, 0), img.shape[1] - hw))
        y = int(min(max(cy - H / 2, 0), img.shape[0] - H))
        canvas[:, x0:x0 + hw] = img[y:y + H, x:x + hw]
    canvas[:, W // 2 - 3:W // 2 + 3] = 0
    os.makedirs(folder, exist_ok=True)
    key = hashlib.sha1(f"{p.get('then')}|{p.get('now')}".encode()).hexdigest()[:16]
    p["file"] = os.path.join(folder, f"thennow_{key}.jpg")
    cv2.imencode(".jpg", canvas, [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tofile(p["file"])
    return p


def own_half(piece, half, path, folder, eyes=None):
    """The user's own photo for one half of a then & now piece."""
    if half not in ("then", "now") or piece.get("kind") != "thenNow":
        raise CastError("Only a then & now piece has halves.")
    new = dict(piece, **{half: path})
    return compose(new, folder, eyes, piece.get("who"))


def own_file(piece, path):
    """The user's own picture or video for a piece (the "My file" button), used as it is."""
    kind = "clip" if os.path.splitext(path)[1].lower() in (".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi") else "photo"
    new = {k: piece[k] for k in REQ if k in piece}
    new.update(kind=kind, file=path, custom=True, ss=0.0, src=0.0, srcend=0.0, seen=piece.get("seen", []))
    if piece.get("name"):
        new["name"] = piece["name"]
    return new


def set_start(piece, start, stills_dir):
    """The piece with its clip starting at `start` s (the user picked that part in the preview): kept inside the video,
    as long as the piece. A film still is taken again from the middle of that part. No longer marked for checking."""
    import cv2
    src = piece.get("clip") if piece["kind"] == "still" else piece["file"]
    if piece["kind"] not in ("clip", "still") or not src or not os.path.isfile(src):
        raise CastError("Only a clip or a film still can start somewhere else.")
    c = cv2.VideoCapture(src)
    fps, frames = c.get(cv2.CAP_PROP_FPS) or 0, c.get(cv2.CAP_PROP_FRAME_COUNT) or 0
    c.release()
    d = piece["t1"] - piece["t0"]
    total = frames / fps if fps > 0 else 0
    if total and total < d:
        raise CastError(f"This video is only {total:.1f} s long; this piece needs {d:.1f} s.")
    ss = round(max(0.0, min(start, total - d if total else start)), 3)
    new = dict(piece, ss=ss, near=False, why="")
    if piece["kind"] == "still":
        img = frame_at(src, ss + d / 2)
        if img is None:
            raise CastError("Can't read the video there.")
        os.makedirs(stills_dir, exist_ok=True)
        dst = os.path.join(stills_dir, hashlib.sha1(f"{src}|{ss + d / 2:.2f}".encode()).hexdigest()[:16] + ".jpg")
        cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tofile(dst)
        new["file"] = dst
    return new


def download_own(url, folder):
    """A picture dragged in from the browser: its address, a Google Images result's original address, or the data:
    URL of a thumbnail, saved in `folder`."""
    m = re.search(r"[?&]imgurl=([^&]+)", url)
    if m:
        url = urllib.parse.unquote(m.group(1))
    os.makedirs(folder, exist_ok=True)
    dst = os.path.join(folder, hashlib.sha1(url.encode()).hexdigest()[:16] + ".jpg")
    if url.startswith("data:image/"):
        with open(dst, "wb") as f:
            f.write(base64.b64decode(url.split(",", 1)[1]))
    elif re.match(r"https?://", url):
        _fetch(url, dst, lambda: False)
    else:
        raise CastError("Drop a picture, or a picture's address.")
    if not _fix_photo(dst):
        raise CastError("That address is not a picture. Open the picture in the browser first, then drag it.")
    return dst


# ---------- thumbnail ----------
THUMB_CAST = 4  # actors on the thumbnail: more would be too small to tell apart


def _line_picture(plan, words, line, half):
    """The picture on screen when the narration says `line` (a sentence of the script, word for word): a photo or
    film still, a frame of a clip, or one half (`then` / `now`) of a then & now pair."""
    a, b = short_parts(words, [line])[0]
    t = (a + b) / 2 if b - a < 1 else a + 0.5
    p = next((p for p in plan if p["t0"] <= t < p["t1"] and p.get("file") and p["kind"] != "missing"), None)
    if not p:
        raise CastError(f'No picture is on screen at the "{half}" line of the thumbnail: "{line}"')
    if p["kind"] == "thenNow":
        return imread(p.get(half) or p["file"])
    if p["kind"] == "clip":
        return _trim_black(frame_at(p["file"], p.get("ss", 0) + t - p["t0"]))
    return imread(p["file"])


def _side_by_side(left, right, h=720):
    import cv2
    import numpy as np
    fit = lambda img: cv2.resize(img, (round(img.shape[1] * h / img.shape[0]), h), interpolation=cv2.INTER_AREA)  # noqa: E731
    return np.hstack([fit(left), np.full((h, 16, 3), 255, np.uint8), fit(right)])


def thumbnail_refs(pkg, plan, work, words=None):
    """The references Flow draws the thumbnail from: every actor's THEN | NOW picture of the video's ending, one
    reference each (a shared sheet mixed the faces up), and a wide frame of the film for the set. Returns (the actors'
    pictures, set, the actors as cast entries); the set is "" when the plan has no picture of the film itself.
    A video about one person has only that person's THEN | NOW (the package's `thumbnail` lines pick the two
    pictures, else the ending's pair) and no set: a frame of the film would bring its other actors in."""
    import cv2
    os.makedirs(work, exist_ok=True)
    pairs = [p for p in plan if p["kind"] == "thenNow" and p.get("then") and p.get("now") and os.path.isfile(p["file"])]
    if len(pkg["cast"]) == 1:
        pick = pkg.get("thumbnail") or {}
        pair = pairs[0] if pairs else {}
        half = lambda k: (_line_picture(plan, words or [], pick[k], k) if pick.get(k)  # noqa: E731
                          else imread(pair[k]) if pair.get(k) else None)
        then, now = half("then"), half("now")
        if then is None or now is None:
            raise CastError('No then & now pictures yet: fill the ending in the plan, or name the two lines in the '
                            'package as "thumbnail": {"then": "…", "now": "…"}')
        actors = [os.path.join(work, "actor1.jpg")]
        cv2.imencode(".jpg", _side_by_side(then, now), [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tofile(actors[0])
        return actors, "", [dict(pkg["cast"][0], nowYear=None if pick.get("now") else pair.get("year"))]
    if not pairs:
        raise CastError("No then & now ending is ready yet: fill them in the plan first")
    pairs = pairs[:THUMB_CAST]
    actors = []
    for k, p in enumerate(pairs):
        actors.append(os.path.join(work, f"actor{k + 1}.jpg"))
        cv2.imencode(".jpg", imread(p["file"]), [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tofile(actors[-1])
    film = pkg["film"].lower()
    best, set_path = -1.0, ""
    for p in plan:  # the film's own scenes, the wide ones without a named actor first
        if p["kind"] not in ("clip", "still") or (p.get("tag") or "").lower() != film:
            continue
        img = frame_at(p["file"], p.get("ss", 0) + (p["t1"] - p["t0"]) / 2) if p["kind"] == "clip" else imread(p["file"])
        if img is None:
            continue
        img = _trim_black(img)
        score = float(img.mean()) + (60 if not p.get("who") else 0) + (30 if p.get("people", 1) != 1 else 0)
        if score > best:
            best, set_path = score, os.path.join(work, "cast_set.jpg")
            cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tofile(set_path)
    who = [dict(next(c for c in pkg["cast"] if c["id"] == p["who"]), nowYear=p.get("year")) for p in pairs]
    return actors, set_path, who


def thumbnail_prompt(pkg, who, has_set):
    """Kept short: Flow's prompt box is typed into, and a long prompt runs out of time."""
    year = pkg.get("year") or ""
    then_age = lambda c: f"{int(year) - c['born']}" if year and c.get("born") else "young"  # noqa: E731
    # the later photo's age: its year, else (a photo picked by hand) the last years of life, else today
    now_age = lambda c: (f"{(c.get('nowYear') or c.get('died') or time.localtime().tm_year) - c['born']}"  # noqa: E731
                         if c.get("born") else "old")
    refs = "; ".join(f"ref {k + 1}: {c['name']}, about {then_age(c)} then and {now_age(c)} later"
                     for k, c in enumerate(who))
    dead = [c["name"] for c in who if c.get("died")]
    if len(pkg["cast"]) == 1:
        c = who[0]
        lines = [
            f"Photorealistic 16:9 YouTube thumbnail about {c['name']}, then and now.",
            f"The reference shows {c['name']} twice: the earlier photo left, the later photo right"
            + (f" (about {now_age(c)} years old)" if c.get("born") else "") + ".",
            f"Show only {c['name']}, twice, standing side by side and seen from the knees up: the earlier look on the "
            "left, the later look on the right, each with the clothes of its photo, both looking at the camera. Faces "
            "exactly as in the reference, sharp and detailed, flattering glamorous film-studio light. No other people.",
            "Background: each side keeps the mood and colours of its own photo, rich and vivid, blending in the middle. "
            "One real photo with the same light on both, not a collage. Keep faces out of the bottom left corner.",
        ]
        if dead:
            lines.append("The later figure has big white angel wings and a thin golden halo; the earlier one has none.")
        lines.append("No text, letters or logos.")
        return " ".join(lines)
    lines = [
        f"Photorealistic 16:9 YouTube thumbnail: the cast of {pkg['film']}{f' ({year})' if year else ''}, then and now.",
        f"Each reference shows one actor: film still left, later photo right ({refs}).",
        "Show each actor twice, young and old, all standing together as one happy group posing for a cast reunion "
        "photo, seen from the knees up, smiling at the camera, filling the frame from edge to edge. Faces exactly as "
        "in the references, sharp and detailed, flattering glamorous film-studio light, rich vivid 1950s-60s "
        "Technicolor colours, costumes from the film for the young ones. The old figures look their age: wrinkles, "
        "grey hair, never younger.",
        ("Background: the place in the last reference" if has_set else f"Background: a famous set of {pkg['film']}")
        + ", in focus. One real photo with the same light on everyone, not a collage. "
        "Keep faces out of the bottom left corner.",
    ]
    if dead:
        lines.append(f"{' and '.join(dead)} died: only the OLD figure of {'that actor' if len(dead) == 1 else 'each'} "
                     "has big, clearly visible white angel wings spreading from the shoulders and a thin golden halo almost "
                     "touching the hair. Young "
                     "figures and living actors have no wings or halo.")
    lines.append("No text, letters or logos.")
    return " ".join(lines)


THUMB_FONT = _ff_path(r"C:\Windows\Fonts\impact.ttf")  # the thumbnail title: tall and narrow, as on the first ones


def _text_width(ff, textfile, size, work, font=BLACK):
    """How wide `textfile` is in pixels in `font` at `size`, as ffmpeg draws it."""
    import cv2
    png = os.path.join(work, "measure.png")
    _run([ff, "-v", "error", "-y", "-f", "lavfi", "-i", f"color=black:s=4000x{size * 2}", "-vf",
          f"drawtext=fontfile='{font}':textfile={textfile}:fontsize={size}:fontcolor=white:x=20:y={size // 2}",
          "-frames:v", "1", png], cwd=work)
    cols = (imread(png).max(axis=(0, 2)) > 100).nonzero()[0]
    return max(1, int(cols[-1] - cols[0] + 1)) if len(cols) else size * 10


def thumbnail_title(ff, src, dst, pkg, work):
    """The title over the drawn picture, small in the bottom left corner as on the channel's first thumbnails
    (Forbidden Planet): the film and its year in white, "THEN AND NOW" in yellow and a little bigger under it, in a
    tall narrow font with a black outline and shadow, so the people stay the picture. A video about one person has
    its own title instead (or the package's `thumbnail` "text"): the part before ":" in white (else the person), the
    part after it in yellow. A 1280 x 720 JPEG."""
    os.makedirs(work, exist_ok=True)
    film, year = pkg["film"], pkg.get("year")
    if len(pkg["cast"]) == 1:
        head, _, tail = ((pkg.get("thumbnail") or {}).get("text") or pkg.get("title") or "").partition(":")
        top = (head.strip() if tail.strip() else pkg["cast"][0]["name"]).upper()
        low = (tail.strip() or "THEN AND NOW").upper()
    else:
        top = f"{film} {year}".upper() if year else film.upper()
        low = "THEN AND NOW"
    with open(os.path.join(work, "thumb_top.txt"), "w", encoding="utf-8") as f:
        f.write(top)
    with open(os.path.join(work, "thumb_low.txt"), "w", encoding="utf-8") as f:
        f.write(low)
    most = 760  # the text keeps to the left ~60% of the picture
    w1 = _text_width(ff, "thumb_top.txt", 100, work, THUMB_FONT)
    w2 = _text_width(ff, "thumb_low.txt", 100, work, THUMB_FONT)
    f1 = min(78, int(100 * most / w1))
    f2 = min(round(f1 * 1.25), int(100 * most / w2))
    x, y2 = 36, 720 - 40 - f2
    y1 = y2 - f1 - 4
    text = lambda fn, size, y, col: (f"drawtext=fontfile='{THUMB_FONT}':textfile={fn}:fontsize={size}:fontcolor={col}:"  # noqa: E731
                                     f"borderw={max(3, size // 18)}:bordercolor=black:shadowx=3:shadowy=3:"
                                     f"shadowcolor=black@0.6:x={x}:y={y}")
    _run([ff, "-v", "error", "-y", "-i", src, "-vf",
          "scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,"
          + text("thumb_top.txt", f1, y1, "white") + "," + text("thumb_low.txt", f2, y2, "0xffe600"),
          "-frames:v", "1", "-q:v", "2", dst], cwd=work)
    return dst


SPLIT_THUMBS = 3  # split thumbnails made per Cast video, one actor each: the user keeps the best one


def split_thumbnail_pairs(pkg, plan):
    """The then & now endings the split thumbnails are made from: the package's `thumbnails` (actor names) when
    given, else the lead, the first actor who died and the second lead."""
    pairs = {p["who"]: p for p in plan
             if p["kind"] == "thenNow" and p.get("then") and p.get("now") and os.path.isfile(p.get("file") or "")}
    by_name = {c["name"]: c for c in pkg["cast"]}
    names = pkg.get("thumbnails") or [n for n in (
        pkg["cast"][0]["name"],
        next((c["name"] for c in pkg["cast"] if c.get("died")), None),
        pkg["cast"][1]["name"] if len(pkg["cast"]) > 1 else None) if n]
    out = []
    for n in dict.fromkeys(names):
        c = by_name.get(n)
        if c and c["id"] in pairs:
            out.append((c, pairs[c["id"]]))
    if not out:
        raise CastError("No then & now ending is ready yet: fill them in the plan first")
    return out[:SPLIT_THUMBS]


def _arrow(img, p0, p1, bend, color=(30, 30, 230), width=26):
    """A thick curved arrow from p0 to p1 with a black outline, bowed by `bend` px."""
    import cv2
    import numpy as np
    (x0, y0), (x1, y1) = p0, p1
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2 - bend
    t = np.linspace(0, 0.82, 40)[:, None]
    pts = ((1 - t) ** 2 * np.array(p0) + 2 * (1 - t) * t * np.array((mx, my)) + t ** 2 * np.array(p1)).astype(np.int32)
    tip = np.array(p1, np.float32)
    d = tip - pts[-1].astype(np.float32)
    d /= max(1e-6, float(np.hypot(*d)))
    n = np.array((-d[1], d[0]))
    base = tip - d * width * 2.4
    head = np.array([tip, base + n * width * 1.6, base - n * width * 1.6], np.int32)
    for col, extra in (((0, 0, 0), 10), (color, 0)):
        cv2.polylines(img, [pts], False, col, width + extra, cv2.LINE_AA)
        cv2.fillPoly(img, [head], col, cv2.LINE_AA)
        if extra:
            cv2.polylines(img, [head], True, col, extra, cv2.LINE_AA)


def shock_photo(actor, photos, eyes, film_year=None):
    """The NOW picture that shocks most next to the film still (user, 2026-12-29): among the actor's photos, a recent
    one (the last years of life for an actor who died) with one big, sharp face - a close-up shows the years best.
    `photos`: the actor's entries in sources.json. Returns a path, or None."""
    import cv2
    dated = [p for p in photos if str(p.get("year") or "").isdigit() and os.path.isfile(p.get("file") or "")]
    if film_year:
        dated = [p for p in dated if int(p["year"]) >= int(film_year) + 15]
    if not dated:
        return None
    last = max(int(p["year"]) for p in dated)
    best, path = -1e9, None
    for p in dated:
        img = imread(p["file"])
        if img is None or min(img.shape[:2]) < 400:
            continue
        faces = sorted(eyes.faces(img, 0.8), key=lambda f: -f[1]) if eyes else []
        if not faces:
            continue
        share, (x, y, w, h) = faces[0][1], [int(v) for v in faces[0][2]]
        face = img[max(0, y):y + h, max(0, x):x + w]
        sharp = cv2.Laplacian(cv2.cvtColor(face, cv2.COLOR_BGR2GRAY), cv2.CV_64F).var() if face.size else 0
        score = (min(share, 0.15) * 400 - 30 * (len(faces) > 1) - 6 * (last - int(p["year"]))
                 + min(sharp, 300) / 15 + min(h, 400) / 20)
        if score > best:
            best, path = score, p["file"]
    return path


def best_film_face(pkg, plan, actor, eyes):
    """The actor's best close-up in the film: among the plan's scenes of the film showing them, the frame with one
    big, sharp face and no on-screen text. Returns a picture, or None."""
    import cv2
    film = pkg["film"].lower()
    best, pic = -1e9, None
    for p in plan:
        if (p["kind"] not in ("clip", "still") or p.get("who") != actor["id"] or not p.get("file")
                or (p.get("tag") or "").lower() != film):
            continue
        if p["kind"] == "clip":
            span = p["t1"] - p["t0"]
            imgs = [frame_at(p["file"], p.get("ss", 0) + span * k) for k in (0.2, 0.5, 0.8)]
        else:
            imgs = [imread(p["file"])]
        for img in imgs:
            if img is None:
                continue
            img = _trim_black(img)
            if img.shape[0] < 300 or img.mean() < 35 or eyes.text_share(img) > 0.004:
                continue
            faces = sorted(eyes.faces(img, 0.8), key=lambda f: -f[1])
            if not faces or (eyes.refs.get(actor["id"]) and eyes.who_is(faces[0][0])[0] != actor["id"]):
                continue  # the biggest face must be the actor's, not a co-star's in the same scene
            share, (x, y, w, h) = faces[0][1], [int(v) for v in faces[0][2]]
            face = img[max(0, y):y + h, max(0, x):x + w]
            sharp = cv2.Laplacian(cv2.cvtColor(face, cv2.COLOR_BGR2GRAY), cv2.CV_64F).var() if face.size else 0
            score = min(share, 0.12) * 600 + min(sharp, 400) / 20 - 30 * (len(faces) > 1) + float(img.mean()) / 10
            if score > best:
                best, pic = score, img
    return pic


def _face_half(img, eyes, w, h):
    """`img` cut to w x h around its biggest face, close: the face about 45% of the height, in the upper part."""
    import cv2
    faces = sorted(eyes.faces(img, 0.8), key=lambda f: -f[1]) if eyes else []
    ih, iw = img.shape[:2]
    if faces:
        fx, fy, fw, fh = faces[0][2]
        cx, cy = fx + fw / 2, fy + fh / 2
        k = max(0.45 * h / fh, w / iw, h / ih)
    else:
        cx, cy, k = iw / 2, ih * 0.4, max(w / iw, h / ih)
    img = cv2.resize(img, (max(w, round(iw * k)), max(h, round(ih * k))), interpolation=cv2.INTER_CUBIC)
    x = int(min(max(cx * k - w / 2, 0), img.shape[1] - w))
    y = int(min(max(cy * k - h * 0.4, 0), img.shape[0] - h))
    return img[y:y + h, x:x + w]


def split_thumbnail(ff, pair, actor, pkg, dst, work, now=None, eyes=None, then=None):
    """A split then & now thumbnail (the style of the big "cast then and now" channels): the actor in the film left
    (`then`, a picture, else the plan's ending) and a shocking later photo right (`now`, a path, else the ending), a
    red curved arrow between them, the film's year big in the bottom left and this year (or "R.I.P" for an actor who
    died) big in the bottom right. A 1280 x 720 JPEG."""
    import cv2
    import numpy as np
    os.makedirs(work, exist_ok=True)
    W, H = 1280, 720
    img = cv2.resize(imread(pair["file"]), (W, H), interpolation=cv2.INTER_AREA)
    if then is not None:
        img[:, :W // 2] = _face_half(then, eyes, W // 2, H)
    pic = imread(now) if now else None
    if pic is not None:
        img[:, W // 2:] = _face_half(pic, eyes, W // 2, H)
    img = img.astype(np.float32) / 255
    img = np.clip((img - 0.5) * 1.12 + 0.5, 0, 1)
    grey = img.mean(axis=2, keepdims=True)
    img = (np.clip(grey + (img - grey) * 1.2, 0, 1) * 255).astype(np.uint8)
    img[:, W // 2 - 4:W // 2 + 4] = 255
    _arrow(img, (int(W * 0.40), int(H * 0.50)), (int(W * 0.60), int(H * 0.44)), 70)
    canvas = os.path.join(work, "split_bg.png")
    cv2.imencode(".png", img)[1].tofile(canvas)
    left = str(pkg.get("year") or "THEN")
    right = "R.I.P" if actor.get("died") else str(time.localtime().tm_year)
    for name, s in (("split_l.txt", left), ("split_r.txt", right)):
        with open(os.path.join(work, name), "w", encoding="utf-8") as f:
            f.write(s)
    room = int(W * 0.42)
    size = min(170, *(int(100 * room / _text_width(ff, n, 100, work, THUMB_FONT)) for n in ("split_l.txt", "split_r.txt")))
    text = lambda fn, x: (f"drawtext=fontfile='{THUMB_FONT}':textfile={fn}:fontsize={size}:fontcolor=0xffd400:"  # noqa: E731
                          f"borderw={max(5, size // 14)}:bordercolor=black:shadowx=5:shadowy=5:shadowcolor=black@0.7:"
                          f"x={x}:y={H - 28}-text_h")
    _run([ff, "-v", "error", "-y", "-i", canvas, "-vf",
          text("split_l.txt", 30) + "," + text("split_r.txt", f"{W - 30}-text_w"),
          "-frames:v", "1", "-q:v", "2", dst], cwd=work)
    return dst


# ---------- film thumbnail ----------
FILM_THUMBS = 3  # thumbnails made per Film video, each from a different scene: the user keeps the best one


def _film_frames(pkg, plan, eyes, words=None, per=3):
    """[(score, picture, face box)] of the film's own scenes in the plan: frames cut out of their bars and above
    burned-in subtitles, scored by one big, sharp face and no on-screen text. The package's `thumbnail` "line" (a
    sentence of the script) puts the picture on screen at that line first."""
    import cv2
    film = pkg["film"].lower()
    line = (pkg.get("thumbnail") or {}).get("line")
    want = None
    if line and words:
        a, b = short_parts(words, [line])[0]
        want = (a + b) / 2
    out = []
    for p in plan:
        if p["kind"] not in ("clip", "still") or not p.get("file") or (p.get("tag") or "").lower() != film:
            continue
        crop = piece_crop(p, eyes)
        if p["kind"] == "clip":
            span = p["t1"] - p["t0"]
            imgs = [frame_at(p["file"], p.get("ss", 0) + span * k) for k in ((0.2, 0.5, 0.8) if per > 1 else (0.5,))]
        else:
            imgs = [imread(p["file"])]
        for img in imgs:
            if img is None:
                continue
            if crop and p["kind"] == "clip":
                x, y, w, h = crop
                img = img[y:y + h, x:x + w]
            img = _trim_black(img)
            if img.shape[0] < 200 or img.mean() < 28 or eyes.text_share(img) > 0.004:
                continue
            faces = sorted(eyes.faces(img, 0.8), key=lambda f: -f[1])
            if not faces:
                continue
            share, box = faces[0][1], faces[0][2]
            x, y, w, h = [int(v) for v in box]
            face = img[max(0, y):y + h, max(0, x):x + w]
            sharp = cv2.Laplacian(cv2.cvtColor(face, cv2.COLOR_BGR2GRAY), cv2.CV_64F).var() if face.size else 0
            score = min(share, 0.12) * 600 + min(sharp, 400) / 20 - 25 * (len(faces) > 2) - 40 * (img.shape[0] < 480)
            if re.search(r"interview|making|behind|featurette|premiere|press", (p.get("scene") or "") + " " + (p.get("note") or ""), re.I):
                score -= 60   # the film itself, not a talking head from its extras
            if want is not None and p["t0"] <= want < p["t1"]:
                score += 1000
            out.append((score, img, (x, y, w, h), p["file"]))
    return out


def _thumb_lines(text):
    """The thumbnail words in two lines: at "|" when given, else split where the two lines are closest in length."""
    text = " ".join(text.upper().split())
    if "|" in text:
        a, _, b = text.partition("|")
        return a.strip(), b.strip()
    ws = text.split()
    if len(ws) < 2:
        return "", text
    k = min(range(1, len(ws)), key=lambda i: abs(len(" ".join(ws[:i])) - len(" ".join(ws[i:]))))
    return " ".join(ws[:k]), " ".join(ws[k:])


def film_thumbnail(ff, img, face, text, dst, work):
    """A Phê Phim style thumbnail: the film frame graded richer with the face pushed to one side, a dark fade on the
    other and the hook words big there in two lines (white, then yellow) with a black outline. A 1280 x 720 JPEG."""
    import cv2
    import numpy as np
    os.makedirs(work, exist_ok=True)
    W, H = 1280, 720
    h, w = img.shape[:2]
    k = max(W / w, H / h) * 1.12  # a little zoom: room to move the face sideways
    img = cv2.resize(img, (round(w * k), round(h * k)), interpolation=cv2.INTER_CUBIC)
    fx, fy = (face[0] + face[2] / 2) * k, (face[1] + face[3] / 2) * k
    left = fx < img.shape[1] / 2   # the face stays on its own side; the words go on the other
    x0 = int(min(max(fx - W * (0.3 if left else 0.7), 0), img.shape[1] - W))
    y0 = int(min(max(fy - H * 0.42, 0), img.shape[0] - H))
    pic = img[y0:y0 + H, x0:x0 + W].astype(np.float32) / 255
    # grade: more contrast and colour, the film's own tones
    pic = np.clip((pic - 0.5) * 1.18 + 0.5, 0, 1)
    grey = pic.mean(axis=2, keepdims=True)
    pic = np.clip(grey + (pic - grey) * 1.25, 0, 1)
    ramp = np.linspace(0, 1, W, dtype=np.float32)
    shade = np.clip((ramp - 0.42) / 0.4, 0, 1) if left else np.clip((0.58 - ramp) / 0.4, 0, 1)
    pic *= (1 - 0.62 * shade)[None, :, None]
    canvas = os.path.join(work, "film_thumb_bg.png")
    cv2.imencode(".png", (pic * 255).astype(np.uint8))[1].tofile(canvas)
    top, low = _thumb_lines(text)
    font = THUMB_FONT if (top + low).isascii() else BLACK  # Impact has no Vietnamese marks
    for name, s in (("film_top.txt", top), ("film_low.txt", low)):
        with open(os.path.join(work, name), "w", encoding="utf-8") as f:
            f.write(s or " ")
    room = int(W * 0.48)
    w2 = _text_width(ff, "film_low.txt", 100, work, font)
    f2 = min(170, int(100 * room / w2))
    f1 = min(f2, int(100 * room / _text_width(ff, "film_top.txt", 100, work, font))) if top else 0
    block = f1 + f2 + (12 if top else 0)
    y1 = (H - block) // 2
    y2 = y1 + (f1 + 12 if top else 0)
    cx = W * 0.735 if left else W * 0.265
    text_at = lambda fn, size, y, col: (f"drawtext=fontfile='{font}':textfile={fn}:fontsize={size}:fontcolor={col}:"  # noqa: E731
                                        f"borderw={max(4, size // 16)}:bordercolor=black:shadowx=4:shadowy=4:"
                                        f"shadowcolor=black@0.7:x={int(cx)}-text_w/2:y={y}")
    vf = ([text_at("film_top.txt", f1, y1, "white")] if top else []) + [text_at("film_low.txt", f2, y2, "0xffd400")]
    _run([ff, "-v", "error", "-y", "-i", canvas, "-vf", ",".join(vf), "-frames:v", "1", "-q:v", "2", dst], cwd=work)
    return dst


def film_thumbnails(ff, pkg, plan, eyes, folder, work, words=None, n=FILM_THUMBS, name="Film"):
    """`n` thumbnails from the best frames of different scenes; returns their paths (best first)."""
    frames = sorted(_film_frames(pkg, plan, eyes, words), key=lambda f: -f[0])
    if not frames:
        raise CastError("No scene of the film with a clear face yet: find the scenes and make the plan first")
    t = pkg.get("thumbnail") or {}
    text = t.get("text") or pkg["film"]
    picked, used = [], set()
    for f in frames:
        if f[3] in used:
            continue
        used.add(f[3])
        picked.append(f)
        if len(picked) == n:
            break
    out = []
    for k, (_, img, face, _) in enumerate(picked):
        dst = editor.unique_output(folder, f"{name} thumbnail {k + 1}", ".jpg")
        out.append(film_thumbnail(ff, img, face, text, dst, work))
    return out


# ---------- 4. render ----------
END_CARD = 15.0  # seconds after the narration: thanks and subscribe, room for YouTube's end screen (5-20 s)


def _end_card(ff, plan, work, enc, pix, kind="cast"):
    """The closing card: the video's last film picture blurred and darkened, "THANKS FOR WATCHING" and "SUBSCRIBE"
    in the channel font, high in the frame (YouTube's end screen elements go in the middle and below). "" if the plan
    has no picture to make it from."""
    src = (next((p for p in reversed(plan) if p["kind"] in ("clip", "still")), None)
           or next((p for p in reversed(plan) if p.get("file") and p["kind"] != "missing"), None))
    if not src:
        return ""
    t = src.get("ss", 0) + (src["t1"] - src["t0"]) / 2 if src["kind"] == "clip" else 0
    more = "for more films, beyond the frame" if kind == "film" else "for more casts, then and now"
    key = hashlib.sha1(json.dumps([src["file"], round(t, 2), END_CARD, FPS, "end2", more]).encode()).hexdigest()[:16]
    out = os.path.join(work, f"endcard_{key}.mp4")
    if os.path.isfile(out) and os.path.getsize(out) > 1000:
        return out
    bg = os.path.join(work, f"endcard_{key}.jpg")
    if src["kind"] == "clip":
        _run([ff, "-v", "error", "-y", "-ss", f"{t:.2f}", "-i", src["file"], "-frames:v", "1", "-q:v", "2", bg], cwd=work)
    else:
        bg = src["file"]
    for fn, text in (("end_thanks.txt", "THANKS FOR WATCHING"), ("end_sub.txt", "SUBSCRIBE"),
                     ("end_more.txt", more)):
        with open(os.path.join(work, fn), "w", encoding="utf-8") as f:
            f.write(text)
    frames = int(END_CARD * FPS)
    txt = lambda fn, size, col, y, t0: (f"drawtext=fontfile='{BLACK}':textfile={fn}:fontsize={size}:fontcolor={col}:"  # noqa: E731
                                        f"borderw={max(4, size // 14)}:bordercolor=black:x=(W-tw)/2:"
                                        f"y={y}+max(0\\,({t0}+0.45-t)*200):alpha='min(1\\,max(0\\,(t-{t0})/0.4))'")
    still = os.path.join(work, f"endcard_{key}.png")
    _run([ff, "-v", "error", "-y", "-i", bg, "-vf",
          f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},gblur=sigma=25,"
          "colorchannelmixer=rr=.45:gg=.45:bb=.45", "-frames:v", "1", still], cwd=work)
    vf = (f"{txt('end_thanks.txt', 110, 'white', 90, 0.3)},{txt('end_sub.txt', 150, '0xffe600', 215, 0.9)},"
          f"{txt('end_more.txt', 50, 'white', 385, 1.4)},format={pix}")
    tmp = out + ".tmp.mp4"
    _glide(ff, still, frames, lambda t: (1 + 0.06 * t, 0.5, 0.5), vf, enc, tmp, work)
    os.replace(tmp, out)
    return out


def _end_music(work):
    """A soft, slow pad for the end card (made here, so it has no rights holder): four warm chords, each fading into
    the next, with a quiet bell note on top; stereo, faded in and out. Kept in `work`."""
    import wave
    import numpy as np
    out = os.path.join(work, "endmusic_v1.wav")
    if os.path.isfile(out):
        return out
    sr, n = 48000, int(END_CARD * 48000)
    t = np.arange(n) / sr
    chords = [(174.61, 220.00, 261.63, 329.63), (220.00, 261.63, 329.63, 392.00),   # Fmaj7, Am7
              (196.00, 246.94, 293.66, 392.00), (130.81, 196.00, 261.63, 329.63)]   # G, C
    seg = END_CARD / len(chords)
    left, right = np.zeros(n), np.zeros(n)
    for k, chord in enumerate(chords):
        # each chord swells in and out, overlapping its neighbours by a second
        env = np.clip(np.minimum((t - k * seg + 1) / 1.5, (k * seg + seg + 1 - t) / 1.5), 0, 1) ** 2
        for f in chord:
            for side, detune in ((left, 0.998), (right, 1.002)):
                side += env * (np.sin(2 * np.pi * f * detune * t) + 0.25 * np.sin(4 * np.pi * f * detune * t))
        bell_at = k * seg + 0.6  # one soft high note per chord, ringing out
        bt = np.clip(t - bell_at, 0, None)
        bell = (t >= bell_at) * np.exp(-bt * 1.6) * np.sin(2 * np.pi * chord[-1] * 2 * t)
        left += 0.8 * bell
        right += 0.6 * bell
    fade = np.clip(np.minimum(t / 2.0, (END_CARD - t) / 3.0), 0, 1)
    peak = max(np.abs(left).max(), np.abs(right).max())
    pcm = (np.stack([left, right], 1) * (fade / peak * 0.18)[:, None] * 32767).astype(np.int16)
    with wave.open(out + ".tmp", "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    os.replace(out + ".tmp", out)
    return out


def _run(cmd, cwd=None):
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=600, stdin=subprocess.DEVNULL, cwd=cwd,
                       creationflags=editor.CREATE_NO_WINDOW)  # no console window flashing up for every ffmpeg run
    if r.returncode:
        raise CastError(r.stderr.strip()[-600:])


def _glide(ff, still, frames, path, vf, enc, dst, work):
    """A still picture moving for `frames` frames: `path(t)` gives (zoom, x, y) for t from 0 to 1, x and y the
    crop's place across the room the zoom leaves (0 left/top, 1 right/bottom). Each frame is cut out with sub-pixel
    precision and sent to ffmpeg (`vf` after it): ffmpeg's zoompan rounds the crop to whole pixels, so a slow zoom
    stood still every other frame and jumped on the next."""
    import cv2
    import numpy as np
    img = imread(still)
    if img is None:
        raise CastError(f"Can't read {still}")
    if img.shape[:2] != (H, W):
        img = cv2.resize(img, (W, H), interpolation=cv2.INTER_AREA if img.shape[1] > W else cv2.INTER_CUBIC)
    proc = subprocess.Popen([ff, "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{W}x{H}",
                             "-r", str(FPS), "-i", "-", "-vf", vf, "-frames:v", str(frames)] + enc + [dst],
                            stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, cwd=work,
                            creationflags=editor.CREATE_NO_WINDOW)
    try:
        for i in range(frames):
            z, fx, fy = path(i / max(1, frames - 1))
            x0, y0 = (W - W / z) * fx, (H - H / z) * fy
            m = np.float32([[z, 0, -x0 * z], [0, z, -y0 * z]])
            proc.stdin.write(cv2.warpAffine(img, m, (W, H), flags=cv2.INTER_CUBIC,
                                            borderMode=cv2.BORDER_REFLECT).tobytes())
    except OSError:
        pass  # ffmpeg stopped: its error is read below
    finally:
        try:
            proc.stdin.close()
        except OSError:
            pass
        err = proc.stderr.read().decode("utf-8", "replace")
        proc.wait()
    if proc.returncode:
        raise CastError(err.strip()[-600:])


def _upscale(ff, path, work):
    """A photo smaller than the frame, made 4x bigger by Real-ESRGAN (bin\\realesrgan, from setup.ps1) so it is not
    blurry on screen; kept in `work`. The photo itself when it is big enough, or the tool is missing or fails."""
    exe = os.path.join(os.path.dirname(ff), "realesrgan", "realesrgan-ncnn-vulkan.exe")
    img = imread(path)
    # up to 1.5x, lanczos and unsharp in the render are enough (the tool takes ~10 s a photo on a laptop GPU)
    if not os.path.isfile(exe) or img is None or min((W - 80) / img.shape[1], (H - 60) / img.shape[0]) <= 1.5:
        return path
    dst = os.path.join(work, "up_" + hashlib.sha1(f"{path}|{os.path.getmtime(path)}".encode()).hexdigest()[:16] + ".png")
    if os.path.isfile(dst):
        return dst
    tmp = dst[:-4] + ".tmp.png"
    for tile in ("128", "64"):  # big tiles lose the device on laptop GPUs (vkQueueSubmit failed): smaller ones then
        r = subprocess.run([exe, "-i", path, "-o", tmp, "-n", "realesrgan-x4plus", "-s", "4", "-t", tile],
                           capture_output=True, text=True, timeout=600, stdin=subprocess.DEVNULL,
                           cwd=os.path.dirname(exe), creationflags=editor.CREATE_NO_WINDOW)
        if not r.returncode and "failed" not in (r.stderr or "") and imread(tmp) is not None:
            os.replace(tmp, dst)
            return dst
    return path


def _ts(t):
    return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"


def render(ff, plan, words, voice, dst, work, captions_on=True, progress=lambda _v: None, cancel=lambda: False,
           eyes=None, kind="cast"):
    """The pieces one by one (kept in `work`, so a changed piece is the only one made again), then captions and voice.
    Film is cut out of its black bars (and a logo in them) and, with `eyes`, above burned-in subtitles."""
    missing = [str(n + 1) for n, p in enumerate(plan)
               if p["kind"] == "missing" or (p["kind"] == "thenNow" and not (p.get("then") and p.get("now")))]
    if missing:
        raise CastError("No picture yet for piece " + ", ".join(missing) + ": choose a file for each with My file.")
    os.makedirs(work, exist_ok=True)
    _, enc, pix = editor._encoder_args(ff, W, H, FPS)
    fit = f"scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:black,setsar=1,fps={FPS}"
    parts = []
    crops_file = os.path.join(work, "crops.json")
    try:
        with open(crops_file, encoding="utf-8") as f:
            crops = json.load(f)
    except (OSError, ValueError):
        crops = {}
    for n, p in enumerate(plan):
        if cancel():
            raise CastError("Cancelled")
        # whole frames between the piece's own start and end frame, so the rounding never adds up against the voice
        frames = round(p["t1"] * FPS) - round(p["t0"] * FPS)
        d = frames / FPS
        photo = p["kind"] not in ("clip", "thenNow")
        if photo:  # never the same move twice in a row
            move = MOVES[n % len(MOVES)]
            prev = MOVES[(n - 1) % len(MOVES)] if n and plan[n - 1]["kind"] not in ("clip", "thenNow") else None
            move = MOVES[(n + 1) % len(MOVES)] if move == prev else move
        ck = json.dumps([p["kind"], p["file"], p.get("ss"), round(d, 3), p.get("custom", False), eyes is not None])
        if ck not in crops:
            crops[ck] = piece_crop(p, eyes)
            with open(crops_file, "w", encoding="utf-8") as f:
                json.dump(crops, f)
        crop = crops[ck]
        key = hashlib.sha1(json.dumps([p["kind"], p["file"], p.get("ss"), round(d, 3),
                                       p.get("name") and [*p["name"], "card2"], p.get("label")]
                                      + ([move, "sharp2"] if photo else []) + [FPS, "glide1"]
                                      + ([crop] if crop else [])).encode()).hexdigest()[:16]
        out = os.path.join(work, f"piece_{key}.mp4")
        parts.append(out)
        progress(n / len(plan))
        if os.path.isfile(out) and os.path.getsize(out) > 1000:
            continue
        name = ""
        if p.get("name"):
            big, role = p["name"]
            for fn, text in ((f"name_{key}.txt", big), (f"role_{key}.txt", f"as {role}" if role else "")):
                with open(os.path.join(work, fn), "w", encoding="utf-8") as f:
                    f.write(text)
            # a lower third made once as a picture: a yellow bar and a dark band fading out to the right, the name
            # and role on it; it slides in from the left while it fades in, and fades out before the cut
            top, bot = H - 340, H - 160
            card = (f"color=c=black@0:s={W}x{H}:d=1,format=rgba,"
                    f"geq=r='if(lt(X,98),255,0)':g='if(lt(X,98),211,0)':b='if(lt(X,98),77,0)':"
                    f"a='if(between(Y,{top},{bot}),if(between(X,84,97),255,"
                    f"if(gt(X,97),205*pow(max(0,1-(X-98)/1150),1.25),0)),0)',"
                    f"drawtext=fontfile='{FONT}':textfile=name_{key}.txt:x=128:y={top + 24}:fontsize=80:"
                    f"fontcolor=white:shadowcolor=black@0.55:shadowx=3:shadowy=3,"
                    f"drawtext=fontfile='{FONT}':textfile=role_{key}.txt:x=131:y={top + 122}:fontsize=36:"
                    f"fontcolor=0xffd34d:shadowcolor=black@0.55:shadowx=2:shadowy=2")
            _run([ff, "-v", "error", "-y", "-f", "lavfi", "-i", card, "-frames:v", "1", f"card_{key}.png"], cwd=work)
            out_at = max(0.6, d - 0.55)
            name = (f",format=rgba[v];movie=card_{key}.png,loop=loop=-1:size=1,setpts=N/{FPS}/TB,"
                    f"fade=t=in:st=0.15:d=0.45:alpha=1,fade=t=out:st={out_at:.2f}:d=0.45:alpha=1[c];"
                    f"[v][c]overlay=x='-70*pow(max(0\\,1-(t-0.15)/0.5)\\,3)':y=0:eval=frame:shortest=1")
        tmp = out + ".tmp.mp4"
        if p["kind"] == "clip":
            cut = "crop={2}:{3}:{0}:{1},".format(*crop) if crop else ""
            _run([ff, "-v", "error", "-y", "-ss", f"{p['ss']:.2f}", "-i", p["file"], "-t", f"{d:.3f}", "-an",
                  "-vf", cut + fit + ",tpad=stop_mode=clone:stop_duration=10" + name + f",format={pix}",
                  "-fps_mode", "cfr", "-r", str(FPS), "-frames:v", str(frames)] + enc + [tmp], cwd=work)
        elif p["kind"] == "thenNow":
            for fn, text in ((f"then_{key}.txt", "THEN"), (f"now_{key}.txt", p.get("label") or "NOW")):
                with open(os.path.join(work, fn), "w", encoding="utf-8") as f:
                    f.write(text)
            # each label rises into place and fades in, NOW a moment after THEN
            lab = lambda fn, cx, col, t0: (f"drawtext=fontfile='{BLACK}':textfile={fn}:fontsize=120:fontcolor={col}:"  # noqa: E731
                                           f"borderw=9:bordercolor=black:x={cx}-tw/2:"
                                           f"y=H-200+max(0\\,({t0}+0.45-t)*260):alpha='min(1\\,max(0\\,(t-{t0})/0.35))'")
            vf = (f"{lab(f'then_{key}.txt', W // 4, 'white', 0.3)},"
                  f"{lab(f'now_{key}.txt', 3 * W // 4, '0xffe600', 0.8)},format={pix}")
            _glide(ff, p["file"], frames, lambda t: (1 + 0.04 * t, 0.5, 0.5), vf, enc, tmp, work)
        else:
            # small photos are blown up a lot: sharpen them more (lanczos keeps the edges, unsharp brings detail back)
            src = p["file"]
            if crop:   # a film still: the same cut as its clip would get
                img = imread(src)
                if img is not None:
                    x, y, cw, ch = crop
                    src = os.path.join(work, f"crop_{key}.png")
                    import cv2
                    cv2.imencode(".png", img[y:y + ch, x:x + cw])[1].tofile(src)
            src = _upscale(ff, src, work)
            img = imread(src)
            grow = min((W - 80) / img.shape[1], (H - 60) / img.shape[0]) if img is not None else 1.0
            sharp = round(min(1.3, 0.5 + 0.4 * max(0.0, grow - 1)), 2)
            glide = {"in": lambda t: (1 + 0.12 * t, 0.5, 0.5), "out": lambda t: (1.12 - 0.12 * t, 0.5, 0.5),
                     "right": lambda t: (1.12, t, 0.5), "left": lambda t: (1.12, 1 - t, 0.5),
                     "down": lambda t: (1.12, 0.5, t), "up": lambda t: (1.12, 0.5, 1 - t)}[move]
            still = os.path.join(work, f"still_{key}.png")
            kb = (f"[0]format=rgb24,split[a][b];[a]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},"
                  f"gblur=sigma=30,colorchannelmixer=rr=.7:gg=.7:bb=.7[bg];"
                  f"[b]scale={W - 80}:{H - 60}:force_original_aspect_ratio=decrease:flags=lanczos,"
                  f"unsharp=5:5:{sharp}:5:5:0[ph];"
                  f"[bg][ph]overlay=(W-w)/2:(H-h)/2")
            _run([ff, "-v", "error", "-y", "-i", src, "-filter_complex", kb, "-frames:v", "1", still], cwd=work)
            _glide(ff, still, frames, glide, name.lstrip(",") + ("," if name else "") + f"format={pix}", enc, tmp, work)
        os.replace(tmp, out)
    end = _end_card(ff, plan, work, enc, pix, kind)
    if end:
        parts.append(end)
    with open(os.path.join(work, "list.txt"), "w", encoding="utf-8") as f:
        f.writelines(f"file '{os.path.basename(x)}'\n" for x in parts)
    _run([ff, "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "list.txt", "-c", "copy", "silent.mp4"], cwd=work)
    vf = f"format={pix}"
    if captions_on:
        ass = ["[Script Info]", "ScriptType: v4.00+", f"PlayResX: {W}", f"PlayResY: {H}", "", "[V4+ Styles]",
               "Format: Name, Fontname, Fontsize, PrimaryColour, OutlineColour, BackColour, Bold, BorderStyle, Outline, "
               "Shadow, Alignment, MarginV",
               f"Style: C,{CAPTION_FONT[0]},52,&H00FFFFFF,&H00000000,&H64000000,{CAPTION_FONT[1]},1,4,1,2,60", "",
               "[Events]", "Format: Layer, Start, End, Style, Text"]
        ass += [f"Dialogue: 0,{_ts(c[0])},{_ts(c[1])},C,{c[2]}" for c in whatif.captions([tuple(w) for w in words])]
        with open(os.path.join(work, "caps.ass"), "w", encoding="utf-8") as f:
            f.write("\n".join(ass))
        vf = "subtitles=caps.ass" + (f":fontsdir='{_ff_path(os.path.dirname(_CHANNEL))}'" if _CHANNEL else "") + "," + vf
    progress(0.97)
    # loudnorm works at 192 kHz: back to the usual 48 kHz, in stereo; apad: the voice track runs on under the end card
    voice_af = "[1:a]loudnorm=I=-14:TP=-1.5,aresample=48000,aformat=channel_layouts=stereo,apad"
    if end:  # soft music under the end card, from the moment the narration stops
        at = int(round(plan[-1]["t1"] * 1000))
        audio = ["-i", _end_music(work), "-filter_complex",
                 f"{voice_af}[v];[2:a]aresample=48000,aformat=channel_layouts=stereo,adelay={at}:all=1[m];"
                 "[v][m]amix=inputs=2:duration=first:normalize=0[a]", "-map", "0:v", "-map", "[a]"]
    else:
        audio = ["-filter_complex", f"{voice_af}[a]", "-map", "0:v", "-map", "[a]"]
    _run([ff, "-v", "error", "-y", "-i", "silent.mp4", "-i", voice] + audio + ["-vf", vf] + enc
         + ["-c:a", "aac", "-b:a", "192k", "-shortest", dst], cwd=work)
    for f in glob.glob(os.path.join(work, "piece_*.mp4")) + glob.glob(os.path.join(work, "endcard_*.mp4")):
        if f not in parts:  # pieces no longer in the plan
            os.remove(f)
    return (plan[-1]["t1"] + (END_CARD if end else 0)) if plan else 0


# ---------- 5. the Short ----------
def _token(w):
    return re.sub(r"[^0-9a-z]", "", w.lower())


def short_parts(words, short):
    """[(start, end)] of the voice for each sentence of the package's `short` list (the best lines, in the order
    given), cut in the quiet between words so no word before or after is heard."""
    toks = [_token(w[2]) for w in words]
    parts = []
    for line in short:
        want = [t for t in (_token(x) for x in line.split()) if t]
        hit = next((i for i in range(len(toks) - len(want) + 1) if want and toks[i:i + len(want)] == want), None)
        if hit is None:
            raise CastError(f'This "short" line is not in the narration: "{line}". Copy it from the script word for word.')
        i, j = hit, hit + len(want) - 1
        a = max(words[i][0] - 0.10, (words[i - 1][1] + words[i][0]) / 2 if i else 0.0)
        b = min(words[j][1] + 0.30, words[j + 1][0] - 0.02) if j + 1 < len(words) else words[j][1] + 0.30
        parts.append((a, b))
    return parts


def credits(src):
    """Photo credits for the description: every CC photo with its author and licence."""
    lines = []
    for v in src.values():
        for p in v.get("photos", []):
            if p.get("author") and not re.search(r"public domain|^pd|cc0", p.get("license", ""), re.I):
                title = p["title"][5:].rsplit(".", 1)[0] if p["title"].startswith("File:") else p["title"]
                lines.append(f"\"{title}\" by {p['author']}, {p['license']}")
    if any(p.get("source") == "tmdb" for v in src.values() for p in v.get("photos", [])):
        lines.append("Some images from TMDB (themoviedb.org). This product uses the TMDB API but is not endorsed or "
                     "certified by TMDB.")
    return lines
