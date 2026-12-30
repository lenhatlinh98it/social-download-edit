"""Shorts / Reels downloader - pywebview desktop app (HTML/CSS UI) on top of yt-dlp + Playwright."""
import concurrent.futures
import ctypes
import datetime
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import traceback
import urllib.parse
import urllib.request
import wave
import webbrowser
from concurrent.futures import ThreadPoolExecutor

import webview

import douyin
import editor
import engine
import facebook
import gemini_web
import hashtags
import instagram
import edition
import license
import tiktok

try:  # the key generator: left out of the release build (build_release.py)
    import keygen
except ImportError:
    keygen = None
try:  # owner edition only
    import research
except ImportError:
    research = None
try:  # owner edition only (local AI: faster-whisper, OpenCV, Ollama)
    import smartcut
except ImportError:
    smartcut = None
try:  # owner edition only (OpenCV; drives Google Flow / AI Studio in a Chrome profile)
    import labs
    import whatif
    import stickman
    import stock
    import story
    import cast
    import castshort
    import toon3d
    import roblox
    import affiliate
    import news
    import military
    import watermark
    import subtrans
except ImportError:
    labs = whatif = stickman = stock = story = cast = castshort = toon3d = roblox = affiliate = news = military = None
    watermark = subtrans = None
try:  # owner edition only (needs the cryptography package)
    import sync
except ImportError:
    sync = None

engine.activate()  # must run before yt_dlp is imported
import yt_dlp  # noqa: E402

if getattr(sys, "frozen", False):
    BASE_DIR = sys._MEIPASS
else:
    BASE_DIR = os.path.dirname(os.path.abspath(__file__))
WEB_DIR = os.path.join(BASE_DIR, "web")
ICON_FILE = os.path.join(BASE_DIR, "assets", "icon.ico")
FONT_DIR = os.path.join(BASE_DIR, "assets", "fonts")  # Japanese fonts shipped with the app (OFL / Apache, licences beside them)
BUNDLED_FONTS = {"NotoSansJP-Bold.otf": "Noto Sans JP Bold (JP)", "MPLUSRounded1c-Bold.ttf": "M PLUS Rounded 1c Bold (JP)",
                 "ZenMaruGothic-Bold.ttf": "Zen Maru Gothic Bold (JP)", "DelaGothicOne-Regular.ttf": "Dela Gothic One (JP)",
                 "KosugiMaru-Regular.ttf": "Kosugi Maru (JP)", "ShipporiMincho-SemiBold.ttf": "Shippori Mincho SemiBold (JP)"}
FFMPEG_DIR = os.path.join(BASE_DIR, "bin")  # filled by setup.ps1; falls back to ffmpeg on PATH
APP_ID = "grabber.shorts-reels-downloader"
SAVED_FILE = os.path.join(facebook.DATA_DIR, "saved.json")
DOWNLOADED_FILE = os.path.join(facebook.DATA_DIR, "downloaded.json")
SETTINGS_FILE = os.path.join(facebook.DATA_DIR, "settings.json")
PRESETS_FILE = os.path.join(facebook.DATA_DIR, "edit_presets.json")
TT_POSTS_FILE = os.path.join(facebook.DATA_DIR, "tiktok_posts.json")
LOG_FILE = os.path.join(facebook.DATA_DIR, "logs.jsonl")
LICENSE_FILE = os.path.join(facebook.DATA_DIR, "license.key")
ACCOUNTS_FILE = os.path.join(facebook.DATA_DIR, "accounts.json")  # owner edition: plain JSON, by the user's choice
ACCOUNT_COLUMNS = ["hotmail", "passmail", "mailtiktok", "passtiktok", "KEY", "Nguồn"]
OWNER = edition.EDITION == "owner"
LOG_MAX_BYTES = 2_000_000
LOG_EVENTS = {"list", "done", "editDone", "batchDone", "queueDone", "stripDone", "mergeDone", "fbExpired",
              "dyLoginRequired", "igLoginRequired"}
TASK_SOURCES = {"_fetch_task": "fetch", "_download_task": "download", "_export_task": "editor",
                "_editor_voice_task": "editor", "_editor_transcribe_task": "editor", "_batch_task": "editor",
                "_merge_task": "editor", "_strip_task": "editor", "_export_many_task": "editor",
                "_tt_post_task": "tiktok", "_tt_post_many_task": "tiktok", "_smartcut_task": "smartcut",
                "_story_character_task": "story", "_story_plan_task": "story",
                "_stick_plan_task": "stickman", "_stick_render_task": "stickman", "_stick_character_task": "stickman",
                "_stick_paint_task": "stickman", "_s3d_render_task": "2d3d", "_t3d_render_task": "3d",
                "_cast_prepare_task": "cast", "_cast_render_task": "cast", "_cast_split_thumbnail_task": "cast", "_film_thumbnail_task": "cast",
                "_cast_short_task": "cast", "_mil_plan_task": "military", "_mil_render_task": "military",
                "_wm_task": "watermark", "_tr_analyze_task": "translate", "_tr_render_task": "translate"}
# tasks that drive Chrome Portable: they take turns with the story queue's Chrome step (one Chrome, one task at a time)
CHROME_TASKS = {"_tt_post_task", "_tt_post_many_task", "_story_character_task", "_stick_render_task",
                "_stick_character_task", "_s3d_render_task", "_t3d_render_task", "_cast_prepare_task",
                "_cast_short_task", "_editor_voice_task"}
CAST_TTS_TABS = 3  # AI Studio tabs reading a Cast narration at the same time
DROP_KINDS = {**dict.fromkeys((".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi"), "video"),
              **dict.fromkeys((".mp3", ".m4a", ".aac", ".wav", ".ogg", ".flac"), "audio"),
              **dict.fromkeys((".png", ".jpg", ".jpeg", ".webp"), "image"),
              **dict.fromkeys((".html", ".htm"), "page")}
DEFAULT_DIR = os.path.join(os.path.expanduser("~"), "Downloads", "shorts")
PARALLEL_DOWNLOADS = 3
FINAL_EXTS = (".mp4", ".webm", ".mkv")
WINDOWS_RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}


def normalize_shorts_url(url: str) -> str:
    """Point the channel URL at its /shorts tab - or at its /videos tab (long videos, for Smart cut) when the link
    names no /shorts tab."""
    url = url.strip().rstrip("/")
    if not url:
        return url
    if not url.startswith("http"):
        url = "https://" + url
    url = re.sub(r"/(videos|streams|featured|playlists|community|about)$", "", url)
    if not url.endswith("/shorts"):
        channel = re.search(r"youtube\.com/(@[^/?#]+|channel/[\w-]+|c/[^/?#]+|user/[^/?#]+)$", url)
        url += "/videos" if channel else "/shorts"
    return url


def detect_kind(url):
    host = re.sub(r"^https?://", "", url.strip().lower()).split("/")[0]
    if host.endswith("youtube.com") or host == "youtu.be":
        return "youtube"
    if host.endswith("facebook.com") or host == "fb.com":
        return "facebook"
    if host.endswith("douyin.com") or host.endswith("iesdouyin.com"):
        return "douyin"
    if host.endswith("instagram.com") or host == "instagr.am":
        return "instagram"
    return None


def normalize_url(kind, url):
    if kind == "youtube":
        return normalize_shorts_url(url)
    if kind == "douyin":
        return douyin.normalize_user_url(url)
    if kind == "instagram":
        return instagram.normalize_user_url(url)
    return facebook.normalize_reels_url(url)


def iso_duration(text):
    """YouTube's ISO 8601 duration (PT1M30S, P1DT2H) -> seconds."""
    m = re.fullmatch(r"P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?", text or "")
    if not m:
        return None
    d, h, mi, s = (int(x or 0) for x in m.groups())
    return d * 86400 + h * 3600 + mi * 60 + s or None


def compact_number(n):
    if not n:
        return ""
    for div, unit in ((1_000_000_000, "B"), (1_000_000, "M"), (1_000, "K")):
        if n >= div:
            return f"{n / div:.1f}".rstrip("0").rstrip(".") + unit
    return str(n)


def safe_name(text, fallback="video", limit=150):
    """A file/folder name that is valid on Windows."""
    name = yt_dlp.utils.sanitize_filename(text or "").replace("\\", "＼").strip()[:limit].rstrip(". ")
    if not name:
        return fallback
    return f"_{name}" if name.split(".")[0].upper() in WINDOWS_RESERVED else name


def _read_json(path, default):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def _write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def load_settings():
    return _read_json(SETTINGS_FILE, {})


def save_setting(key, value):
    settings = load_settings()
    settings[key] = value
    _write_json(SETTINGS_FILE, settings)


def pixabay_key(settings=None):
    """The Pixabay API key (Settings tab); an older one saved with the Story options still counts."""
    settings = settings if settings is not None else load_settings()
    return (settings.get("pixabayKey") or (settings.get("story") or {}).get("pixabayKey") or "").strip()


def tmdb_key(settings=None):
    """The TMDB API key or read access token (Settings tab): more actor photos for the Cast tab."""
    settings = settings if settings is not None else load_settings()
    return (settings.get("tmdbKey") or "").strip()


def gemini_keys(settings=None):
    """The saved Gemini keys, in the order they are tried (older settings kept a single "geminiApiKey")."""
    settings = load_settings() if settings is None else settings
    return hashtags.key_list(settings.get("geminiApiKeys") or settings.get("geminiApiKey") or [])


def save_gemini_keys(keys):
    keys = hashtags.key_list(keys)
    save_setting("geminiApiKeys", keys)
    save_setting("geminiApiKey", keys[0] if keys else "")  # the first key, for builds that read the old setting


def apply_gemini_web(settings=None):
    """Tell gemini_web whether to ask the Gemini skills first, and in which Chrome Portable profile."""
    settings = load_settings() if settings is None else settings
    gw = settings.get("geminiWeb") or {}
    gemini_web.configure(gw.get("on"), settings.get("ttChromeRoot") or "", gw.get("profile") or "",
                         os.path.join(facebook.DATA_DIR, "story_shots"))


def load_saved():
    return _read_json(SAVED_FILE, [])


def write_saved(items):
    _write_json(SAVED_FILE, items)


def load_downloaded():
    """{"youtube": {id: {...}}, "facebook": {id: {...}}} - ids are only unique per platform."""
    return _read_json(DOWNLOADED_FILE, {})


def write_downloaded(data):
    _write_json(DOWNLOADED_FILE, data)


_downloaded_lock = threading.Lock()
_log_lock = threading.Lock()


def append_log(entry):
    """One JSON object per line; trimmed to the newest half once the file passes LOG_MAX_BYTES."""
    with _log_lock:
        os.makedirs(os.path.dirname(LOG_FILE), exist_ok=True)
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(json.dumps(entry, ensure_ascii=False) + "\n")
        if os.path.getsize(LOG_FILE) > LOG_MAX_BYTES:
            with open(LOG_FILE, encoding="utf-8") as f:
                lines = f.readlines()
            with open(LOG_FILE, "w", encoding="utf-8") as f:
                f.writelines(lines[len(lines) // 2:])


def read_logs(limit=3000):
    try:
        with open(LOG_FILE, encoding="utf-8") as f:
            lines = f.readlines()[-limit:]
    except OSError:
        return []
    entries = []
    for line in reversed(lines):
        try:
            entries.append(json.loads(line))
        except ValueError:
            pass
    return entries


def mark_downloaded(kind, video, title, file):
    with _downloaded_lock:  # parallel downloads finish concurrently
        data = load_downloaded()
        data.setdefault(kind, {})[video["id"]] = {
            "title": title,
            "at": time.strftime("%Y-%m-%d %H:%M:%S"),
            "url": video["url"],
            "thumb": video.get("thumb") or "",
            "file": file or "",
        }
        write_downloaded(data)


def video_url(kind, video_id):
    if kind == "youtube":
        return f"https://www.youtube.com/shorts/{video_id}"
    if kind == "douyin":
        return douyin.video_url(video_id)
    if kind == "instagram":
        return instagram.video_url(video_id)
    return f"https://www.facebook.com/reel/{video_id}"


def downloaded_file(info):
    downloads = (info or {}).get("requested_downloads") or [{}]
    return downloads[0].get("filepath") or ""


def reel_page(ydl, video):
    """(upload time, caption) of a Facebook reel from its page: the "creation_time" and "message" next to the
    reel's own id (the page also carries the ones of the suggested reels that follow)."""
    try:
        html = ydl.urlopen(video["url"]).read().decode("utf-8", "replace")
    except Exception:  # noqa: BLE001 - both are optional
        return None, ""
    ids = [m.start() for m in re.finditer(re.escape(video["id"]), html)]

    def nearest(pattern):
        best = min(((min(abs(m.start() - i) for i in ids), m) for m in re.finditer(pattern, html)),
                   key=lambda x: x[0], default=(None, None))
        return best[1] if best[0] is not None and best[0] <= 3000 else None

    when = nearest(r'"creation_time":(\d{9,10})')
    text = nearest(r'"message":\{"text":"((?:[^"\\]|\\.)*)"')
    try:
        caption = json.loads(f'"{text.group(1)}"') if text else ""
    except ValueError:
        caption = ""
    return (int(when.group(1)) if when else None), caption


def reel_caption(info, reel_id, page_caption=""):
    """Facebook reels have title 'Video' or 'Facebook'; the real caption is the description's (or else the reel
    page's) first line."""
    for line in (info.get("description") or page_caption or "").splitlines():
        line = line.strip()
        if line:
            return line[:100].rstrip()
    title = (info.get("title") or "").strip()
    return title if title and title.lower() not in ("video", "facebook") else f"reel_{reel_id}"


def youtube_original_title(video_id):
    """The title as the creator wrote it: YouTube shows yt-dlp the creator's English translation when there is
    one, oEmbed always gives the original. "" when it can't be read."""
    url = "https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote(f"https://www.youtube.com/shorts/{video_id}")
    try:
        with urllib.request.urlopen(url, timeout=15) as r:
            return (json.load(r).get("title") or "").strip()
    except (OSError, ValueError):
        return ""


def fetch_youtube(url, _status):
    opts = {"extract_flat": "in_playlist", "quiet": True, "skip_download": True}
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=False)
    videos = []
    for e in info.get("entries") or []:
        if not e or not e.get("id"):
            continue
        thumbs = e.get("thumbnails") or []
        videos.append({
            "id": e["id"],
            "title": e.get("title") or e["id"],
            "url": e.get("url") or (f"https://www.youtube.com/watch?v={e['id']}" if url.endswith("/videos")
                                    else f"https://www.youtube.com/shorts/{e['id']}"),
            "views": compact_number(e.get("view_count")),
            "duration": e.get("duration"),  # the Shorts tab has neither: filled by Api._youtube_meta
            "uploaded": e.get("timestamp"),
            "thumb": thumbs[0]["url"] if thumbs else f"https://i.ytimg.com/vi/{e['id']}/hqdefault.jpg",
        })
    handle = re.search(r"/(@[^/?#]+)", url)
    source = (info.get("channel") or info.get("uploader") or re.sub(r" - (Shorts|Videos)$", "", info.get("title") or "")
              or (handle.group(1) if handle else ""))
    return videos, source


def fetch_facebook(url, status):
    reels, page_name = facebook.fetch_reels(url, lambda n: status(f"Scrolling reels page… found {n}"))
    if not page_name and reels:  # a personal profile has its name only in the page body: the reel knows it
        try:
            with facebook.cookie_copy() as cookies, yt_dlp.YoutubeDL(
                    {"cookiefile": cookies, "quiet": True, "no_warnings": True}) as ydl:
                page_name = (ydl.extract_info(reels[0]["url"], download=False).get("uploader") or "").strip()
        except Exception:  # noqa: BLE001 - fall back to the link
            pass
    page_name = page_name or facebook.page_slug(url)
    return [{
        "id": r["id"],
        "url": r["url"],
        "thumb": r["thumb"],
        "title": "",
        "views": r.get("views") or "",
    } for r in reels], page_name


def fetch_douyin(url, status):
    videos, nickname, limited = douyin.fetch_user_videos(url, lambda n: status(f"Loading Douyin videos\u2026 found {n}"))
    for v in videos:
        v["views"] = compact_number(v["likes"])
        v["stat"] = "likes"
    return videos, nickname, limited


def fetch_instagram(url, status):
    reels, username, limited = instagram.fetch_user_reels(url, lambda n: status(f"Loading Instagram reels\u2026 found {n}"))
    for v in reels:
        v["views"] = compact_number(v["plays"])
    return reels, username, limited


PLATFORM_NAMES = {"youtube": "YouTube", "facebook": "Facebook", "douyin": "Douyin", "instagram": "Instagram"}


class Api:
    """Methods exposed to the web UI. Long tasks run in threads and report back through events."""

    def __init__(self):
        self._window = None
        self._busy = False
        self._lock = threading.Lock()
        self._lists = {"youtube": [], "facebook": [], "douyin": [], "instagram": []}
        self._sources = {"youtube": "", "facebook": "", "douyin": "", "instagram": ""}
        self._gen = {"youtube": 0, "facebook": 0, "douyin": 0, "instagram": 0}
        self._caption_requested = set()
        self._yt_api_gen = None  # YouTube list whose details come from the Data API
        self._meta_pool = ThreadPoolExecutor(max_workers=3)
        self._ig_lock = threading.Lock()
        self._ig_wanted = []  # (gen, index) of Instagram cards to resolve, newest request last
        self._ig_jobs = {}  # reel code -> (gen, index) being resolved
        self._ig_running = False
        self._cancel = threading.Event()
        self._names_lock = threading.Lock()
        self._reserved_names = set()
        self._latest_engine = None
        self._media = editor.MediaServer()
        self._edit_cancel = threading.Event()
        self._cast_vi_lock = threading.Lock()
        self._notifier = None
        self._fonts = None
        apply_gemini_web()
        self._research_lock = threading.Lock()
        self._research_cancel = threading.Event()
        self._research_running = False
        self._stq = []  # story queue: {id, title, slug, scenes, opts, state, text, value, path, error}
        self._stq_lock = threading.Lock()
        self._stq_render_lock = threading.Lock()
        self._chrome_lock = threading.Lock()  # Chrome Portable: one task at a time (story queue, posting, character)
        self._stq_cancel = threading.Event()
        self._stq_worker = False
        self._stq_renders = 0
        self._stq_seq = 0
        self._stq_last = 0.0
        self._license = {"ok": True} if OWNER else license.load(LICENSE_FILE)

    # ---------- plumbing ----------
    def _emit(self, type_, **data):
        payload = json.dumps({"type": type_, **data}, ensure_ascii=False)
        if type_ in LOG_EVENTS:
            self._log_event(type_, data)
        try:
            self._window.evaluate_js(f"window.onPy({payload})")
        except Exception:  # noqa: BLE001 - window may be closing
            pass

    def _run(self, target, *args):
        """Start a background task unless another one is running."""
        if not self._license["ok"]:
            self._emit("licenseRequired")
            return False
        with self._lock:
            if self._busy:
                return False
            self._busy = True
        self._emit("busy", busy=True)

        def wrapper():
            chrome = target.__name__ in CHROME_TASKS
            try:
                if chrome and not self._chrome_lock.acquire(blocking=False):
                    self._emit("status", text="Waiting for the story queue to finish with Chrome…", progress=None)
                    self._chrome_lock.acquire()
                target(*args)
            except Exception as ex:  # noqa: BLE001 - surface any error to the UI
                self._log("error", TASK_SOURCES.get(target.__name__, "app"), str(ex), traceback.format_exc())
                self._emit("error", message=str(ex))
            finally:
                if chrome:
                    self._chrome_lock.release()
                with self._lock:
                    self._busy = False
                self._emit("busy", busy=False)

        threading.Thread(target=wrapper, daemon=True).start()
        return True

    # ---------- logs ----------
    def _log(self, level, source, message, detail=""):
        entry = {"t": time.strftime("%Y-%m-%d %H:%M:%S"), "level": level, "source": source,
                 "message": message, "detail": detail}
        try:
            append_log(entry)
        except OSError:
            pass
        self._emit("log", entry=entry)

    def _log_event(self, type_, data):
        """Turn the UI events that end a task into log lines."""
        if type_ == "list":
            hidden = f" ({data['hidden']} already downloaded)" if data.get("hidden") else ""
            self._log("info", "fetch", f"{PLATFORM_NAMES[data['kind']]}: {len(data['videos'])} new videos from "
                                       f"{data.get('source') or data['url']}{hidden}", data["url"])
        elif type_ == "done":
            failed = data.get("failed") or []
            level = "warning" if failed or data.get("cancelled") else "success"
            self._log(level, "download", f"Downloaded {data['ok']}/{data['total']}" + (
                f", {len(failed)} failed" if failed else "") + (f", {data['cancelled']} cancelled" if data.get("cancelled") else ""),
                      "\n".join([data.get("dir") or "", *failed]).strip())
        elif type_ == "editDone":
            self._log("success", "editor", f"Exported {data['name']} ({data['width']}×{data['height']}, {data['encoder']})", data["path"])
        elif type_ in ("batchDone", "queueDone", "stripDone"):
            failed = data.get("failed") or []
            what = {"batchDone": "Batch export", "queueDone": "Export all"}.get(type_, "Metadata strip")
            self._log("warning" if failed else "success", "editor", f"{what}: {data['ok']}/{data['total']} done", "\n".join(failed))
        elif type_ == "mergeDone" and not data.get("cancelled"):
            self._log("success", "editor", f"Merged into {data['name']} ({data['width']}×{data['height']})", data["path"])
        elif type_ in ("fbExpired", "dyLoginRequired", "igLoginRequired"):
            self._log("warning", "fetch", data.get("message") or type_)

    def logs_list(self):
        return read_logs()

    def logs_clear(self):
        with _log_lock:
            try:
                os.remove(LOG_FILE)
            except OSError:
                pass
        return []

    def logs_reveal(self):
        if os.path.isfile(LOG_FILE):
            self.reveal_file(LOG_FILE)

    # ---------- state ----------
    # ---------- accounts (owner edition): one sheet per country, free columns, like the Google Sheet ----------
    def accounts_load(self):
        if not OWNER:
            return {"ok": False, "error": "Not available in this edition."}
        doc = _read_json(ACCOUNTS_FILE, None)
        if not doc:
            doc = {"sheets": [{"name": n, "columns": list(ACCOUNT_COLUMNS), "rows": []} for n in ("JP", "US", "KR")]}
        return {"ok": True, "doc": doc, "path": ACCOUNTS_FILE}

    def accounts_save(self, doc):
        """Replace the whole document (it is small). Written to a temp file first and the previous version kept as
        accounts.json.bak, so a crash mid-write never loses the list."""
        if not OWNER:
            return {"ok": False, "error": "Not available in this edition."}
        sheets = []
        for sh in (doc or {}).get("sheets") or []:
            columns = [str(c) for c in sh.get("columns") or []]
            rows = [[str(v) if v is not None else "" for v in (r or [])][:len(columns)] for r in sh.get("rows") or []]
            rows = [r + [""] * (len(columns) - len(r)) for r in rows]
            name = str(sh.get("name") or "").strip() or f"Sheet {len(sheets) + 1}"
            sheets.append({"name": name[:40], "columns": columns, "rows": rows})
        tmp = ACCOUNTS_FILE + ".tmp"
        try:
            _write_json(tmp, {"sheets": sheets})
            if os.path.isfile(ACCOUNTS_FILE):
                shutil.copyfile(ACCOUNTS_FILE, ACCOUNTS_FILE + ".bak")
            os.replace(tmp, ACCOUNTS_FILE)
        except OSError as ex:
            return {"ok": False, "error": f"Could not save: {ex}"}
        return {"ok": True}

    def accounts_open_link(self, url):
        """Links in the cells (sources): only web links are opened."""
        if re.match(r"^https?://[^\s]+$", (url or "").strip(), re.I):
            webbrowser.open(url.strip())

    # ---------- license ----------
    def license_info(self):
        lic = self._license
        return {"ok": lic["ok"], "machine": license.machine_id(), "reason": lic.get("reason", ""),
                "issued": lic.get("issued", ""), "expires": lic.get("expires", ""), "edition": edition.EDITION}

    def license_activate(self, key):
        result = license.check(key)
        if not result["ok"]:
            self._log("warning", "app", f"License activation failed: {result['reason']}")
            return {**self.license_info(), "ok": False, "reason": result["reason"]}
        license.save(LICENSE_FILE, key)
        self._license = {**result, "key": key.strip()}
        self._log("success", "app", f"Grabber activated on {license.machine_id()}")
        return self.license_info()

    def _watch_license(self):
        """Re-check the saved key every minute so a key that expires while Grabber is open locks it again."""
        while True:
            time.sleep(60)
            if not self._license["ok"]:
                continue
            result = license.check(self._license.get("key", ""))
            if not result["ok"]:
                self._license = {**result, "key": self._license.get("key", "")}
                self._log("warning", "app", f"License stopped working: {result['reason']}")
                self._emit("licenseRequired")

    # ---------- license keys (owner edition) ----------
    def keys_state(self):
        if not keygen:
            return {"available": False}
        return {"available": True, **keygen.status(), "issued": keygen.issued(), "machine": license.machine_id()}

    def keys_init(self):
        if not keygen:
            return {"ok": False, "error": "Not available in this edition."}
        pub = keygen.init()
        self._log("info", "app", "License signing key ready", keygen.PRIVATE)
        return {"ok": True, "publicKey": pub, **self.keys_state()}

    def keys_issue(self, machine, days=0, note="", minutes=0):
        if not keygen:
            return {"ok": False, "error": "Not available in this edition."}
        try:
            key = keygen.issue(machine, int(days or 0), (note or "").strip(), int(minutes or 0))
        except keygen.KeygenError as ex:
            return {"ok": False, "error": str(ex)}
        self._log("success", "app", f"License key issued for {license.machine_id(license.parse_machine_id(machine))}"
                                    + (f" — {note.strip()}" if (note or "").strip() else ""))
        return {"ok": True, "key": key, "issued": keygen.issued()}

    def init(self):
        threading.Thread(target=self._check_engine, daemon=True).start()
        if not OWNER:
            threading.Thread(target=self._watch_license, daemon=True).start()
        return {
            "edition": edition.EDITION,
            "license": self.license_info(),
            "saved": load_saved(),
            "fbLoggedIn": facebook.is_logged_in(),
            "dyLoggedIn": douyin.is_logged_in(),
            "igLoggedIn": instagram.is_logged_in(),
            "dir": load_settings().get("dir") or DEFAULT_DIR,
            "engine": yt_dlp.version.__version__,
        }

    def choose_dir(self, current):
        result = self._window.create_file_dialog(webview.FileDialog.FOLDER, directory=current or "")
        if not result:
            return None
        save_setting("dir", result[0])
        return result[0]

    def open_folder(self, path):
        """Open a folder; one not created yet (nothing saved there so far) opens its nearest existing parent."""
        path = os.path.normpath(path) if path else ""
        while path and not os.path.isdir(path) and os.path.dirname(path) != path:
            path = os.path.dirname(path)
        if path and os.path.isdir(path):
            os.startfile(path)

    # ---------- engine (yt-dlp) ----------
    def _check_engine(self):
        try:
            latest, urls = engine.latest_version()
        except Exception:  # noqa: BLE001 - offline: just skip the check
            return
        self._latest_engine = (latest, urls)
        current = yt_dlp.version.__version__
        self._emit("engine", current=current, latest=latest,
                   updateAvailable=engine.parse_version(latest) > engine.parse_version(current))

    def update_engine(self):
        return self._run(self._update_engine_task)

    def _update_engine_task(self):
        self._emit("status", text="Checking the latest yt-dlp…", progress=None)
        latest, urls = engine.latest_version()
        current = yt_dlp.version.__version__
        if engine.parse_version(latest) <= engine.parse_version(current):
            self._emit("engine", current=current, latest=latest, updateAvailable=False, upToDate=True)
            self._emit("status", text=f"yt-dlp {current} is up to date", progress=0)
            return
        self._emit("status", text=f"Downloading yt-dlp {latest}…", progress=None)
        engine.install(latest, urls)
        self._emit("engine", current=current, latest=latest, updateAvailable=False, installed=latest)
        self._emit("status", text=f"yt-dlp {latest} installed — restart to use it", progress=0)

    def restart(self):
        if getattr(sys, "frozen", False):
            args = [sys.executable, *sys.argv[1:]]
        else:
            args = [sys.executable, os.path.abspath(sys.argv[0]), *sys.argv[1:]]
        subprocess.Popen(args, cwd=os.getcwd())
        self._window.destroy()

    # ---------- fetch ----------
    def fetch(self, kind, url):
        url = normalize_url(kind, url or "")
        if not url:
            return {"ok": False, "error": "Please enter a URL."}
        if detect_kind(url) != kind:
            return {"ok": False, "error": f"This is not a {PLATFORM_NAMES[kind]} link."}
        if kind == "facebook" and not facebook.is_logged_in():
            return {"ok": False, "error": "Connect your Facebook account first."}
        if kind == "douyin" and "/user/" not in url:
            return {"ok": False, "error": "Use a Douyin user link, e.g. https://www.douyin.com/user/MS4wLjABAAAA\u2026"}
        if kind == "instagram" and not instagram.username_of(url):
            return {"ok": False, "error": "Use an Instagram profile link, e.g. https://www.instagram.com/username/reels/"}
        worker = {"youtube": fetch_youtube, "facebook": fetch_facebook, "douyin": fetch_douyin,
                  "instagram": fetch_instagram}[kind]
        if not self._run(self._fetch_task, kind, url, worker):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True, "url": url}

    def _fetch_task(self, kind, url, worker):
        self._emit("status", text="Fetching list…", progress=None)
        try:
            fetched, source, *extra = worker(url, lambda text: self._emit("status", text=text, progress=None))
        except facebook.NotLoggedIn as ex:
            self._emit("fbExpired", message=str(ex))
            self._emit("status", text=str(ex), progress=0)
            return
        except douyin.LoginRequired as ex:
            self._emit("dyLoginRequired", message=str(ex), loggedIn=douyin.is_logged_in())
            self._emit("status", text=str(ex), progress=0)
            return
        except instagram.LoginRequired as ex:
            self._emit("igLoginRequired", message=str(ex), loggedIn=instagram.is_logged_in())
            self._emit("status", text=str(ex), progress=0)
            return
        done_ids = load_downloaded().get(kind, {})
        videos = [v for v in fetched if v["id"] not in done_ids]
        hidden = len(fetched) - len(videos)
        self._gen[kind] += 1
        self._lists[kind] = videos
        self._sources[kind] = source
        limited = bool(extra and extra[0])
        if kind == "douyin":
            self._emit("dyLogin", loggedIn=douyin.is_logged_in())
        if kind == "instagram":
            self._emit("igLogin", loggedIn=instagram.is_logged_in())
        self._emit("list", kind=kind, gen=self._gen[kind], url=url, videos=videos, hidden=hidden,
                   source=source, folder=safe_name(source, fallback=kind), limited=limited,
                   long=kind == "youtube" and url.endswith("/videos"))
        if kind == "youtube" and load_settings().get("youtubeApiKey") and any(not v.get("uploaded") for v in videos):
            self._yt_api_gen = self._gen[kind]  # lazy per-card lookups are not needed for this list
            threading.Thread(target=self._youtube_meta, args=(self._gen[kind], videos), daemon=True).start()
        note = f" ({hidden} already downloaded, hidden)" if hidden else ""
        self._emit("status", text=f"Found {len(videos)} new videos{note}", progress=0)
        self._notify("Fetch finished", f"{len(videos)} new videos from {source or url}")

    def load_captions(self, kind, indices):
        """Facebook / Instagram grids show no captions, and the YouTube Shorts tab / Instagram grid no duration or
        upload time: they are resolved lazily for visible cards."""
        if kind not in ("facebook", "instagram", "youtube"):
            return
        gen = self._gen[kind]
        if kind == "youtube" and self._yt_api_gen == gen:
            return  # the YouTube API fills this list in one go
        videos = self._lists[kind]
        for idx in reversed(indices):  # the Instagram queue is served last-in first: top card of the screen first
            key = (gen, idx)
            if key in self._caption_requested or idx >= len(videos) or (videos[idx]["title"] and videos[idx].get("uploaded")):
                continue
            self._caption_requested.add(key)
            if kind == "instagram":
                with self._ig_lock:
                    self._ig_wanted.append(key)
                    start, self._ig_running = not self._ig_running, True
                if start:
                    threading.Thread(target=self._ig_captions, daemon=True).start()
            else:
                self._meta_pool.submit(self._caption_job, kind, gen, idx, videos[idx])

    def _ig_captions(self):
        """Resolve Instagram cards in one browser window, a few at a time, the cards the user scrolled to last
        first - so a long list never keeps the visible cards waiting behind ones scrolled past."""
        def next_code():
            with self._ig_lock:
                while self._ig_wanted:
                    gen, idx = self._ig_wanted.pop()
                    if gen == self._gen["instagram"] and idx < len(self._lists["instagram"]):
                        code = self._lists["instagram"][idx]["id"]
                        self._ig_jobs[code] = (gen, idx)
                        return code
            return None

        def done(code, found):
            gen, idx = self._ig_jobs.pop(code)
            if found and gen == self._gen["instagram"]:
                self._caption_job("instagram", gen, idx, self._lists["instagram"][idx], found)

        while True:
            try:
                instagram.resolve_many(next_code, done)
            except Exception as ex:  # noqa: BLE001 - the cards keep their placeholders
                message = str(ex) if isinstance(ex, instagram.RateLimited) else \
                    f"could not load reel details ({type(ex).__name__})"
                self._log("warning", "fetch", f"Instagram: {message}")
                self._emit("status", text=f"Instagram: {message}", progress=0)
                with self._ig_lock:
                    self._ig_wanted.clear()
                    self._ig_jobs.clear()
            with self._ig_lock:
                if not self._ig_wanted:
                    self._ig_running = False
                    return

    def _caption_job(self, kind, gen, idx, video, found=None):
        if gen != self._gen[kind]:
            return
        if kind == "instagram":
            video["media"], caption, meta = found
            video["title"] = video["title"] or caption or f"reel_{video['id']}"
            video["duration"] = video.get("duration") or meta["duration"]
            video["uploaded"] = video.get("uploaded") or meta["uploaded"]
        else:
            try:
                if kind == "youtube":
                    with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True}) as ydl:
                        info = ydl.extract_info(video["url"], download=False, process=False)
                    if not video.get("titleOk"):
                        video["title"] = youtube_original_title(video["id"]) or video["title"]
                        video["titleOk"] = True
                else:
                    with facebook.cookie_copy() as cookies, yt_dlp.YoutubeDL(
                            {"cookiefile": cookies, "quiet": True, "no_warnings": True}) as ydl:
                        info = ydl.extract_info(video["url"], download=False)
                        page_time, page_caption = reel_page(ydl, video)  # yt-dlp gives no upload time for reels
                        info["timestamp"] = info.get("timestamp") or page_time
            except Exception:  # noqa: BLE001 - keep the placeholder title
                return
            if kind == "facebook":
                video["title"] = reel_caption(info, video["id"], page_caption)
            video["duration"] = video.get("duration") or info.get("duration")
            video["uploaded"] = video.get("uploaded") or info.get("timestamp") or info.get("release_timestamp")
        if gen == self._gen[kind]:
            self._emit("caption", kind=kind, gen=gen, index=idx, title=video["title"],
                       duration=video.get("duration"), uploaded=video.get("uploaded"))

    def _youtube_meta(self, gen, videos):
        """Duration and upload time of a fetched YouTube list from the Data API (50 videos per call, 1 unit each)."""
        key = load_settings().get("youtubeApiKey") or ""
        by_id = {v["id"]: i for i, v in enumerate(videos)}
        ids = [v["id"] for v in videos if not v.get("uploaded") or not v.get("titleOk")]
        for start in range(0, len(ids), 50):
            if gen != self._gen["youtube"]:
                return
            query = urllib.parse.urlencode({"part": "contentDetails,snippet", "id": ",".join(ids[start:start + 50]),
                                            "fields": "items(id,contentDetails/duration,snippet/publishedAt,snippet/title)",
                                            "key": key})
            try:
                with urllib.request.urlopen(f"https://www.googleapis.com/youtube/v3/videos?{query}", timeout=20) as r:
                    items = json.load(r).get("items") or []
            except (OSError, ValueError) as ex:
                self._yt_api_gen = None  # fall back to the lazy per-card lookups
                self._log("warning", "fetch", f"YouTube API: could not read durations and upload times ({type(ex).__name__})")
                return
            out = []
            for it in items:
                i = by_id.get(it.get("id"))
                if i is None:
                    continue
                v = videos[i]
                v["duration"] = v.get("duration") or iso_duration((it.get("contentDetails") or {}).get("duration"))
                original = ((it.get("snippet") or {}).get("title") or "").strip()  # not the creator's translation
                if original:
                    v["title"], v["titleOk"] = original, True
                published = (it.get("snippet") or {}).get("publishedAt") or ""
                try:
                    v["uploaded"] = int(datetime.datetime.fromisoformat(published.replace("Z", "+00:00")).timestamp())
                except ValueError:
                    pass
                out.append({"index": i, "duration": v.get("duration"), "uploaded": v.get("uploaded"), "title": v["title"]})
            if gen == self._gen["youtube"] and out:
                self._emit("meta", kind="youtube", gen=gen, items=out)

    # ---------- facebook login ----------
    def fb_login(self):
        return self._run(self._login_task)

    def _login_task(self):
        self._emit("status", text="Log in to Facebook in the opened browser window…", progress=None)
        ok = facebook.login()
        self._emit("fbLogin", loggedIn=facebook.is_logged_in())
        self._emit("status", text="Facebook connected" if ok else "Facebook login cancelled", progress=0)

    def ig_login(self):
        return self._run(self._ig_login_task)

    def _ig_login_task(self):
        self._emit("status", text="Log in to Instagram in the opened browser window\u2026", progress=None)
        ok = instagram.login()
        self._emit("igLogin", loggedIn=instagram.is_logged_in())
        self._emit("status", text="Instagram connected" if ok else "Instagram login cancelled", progress=0)

    def dy_login(self):
        return self._run(self._dy_login_task)

    def _dy_login_task(self):
        self._emit("status", text="Log in to Douyin in the opened browser window (scan the QR code)\u2026", progress=None)
        ok = douyin.login()
        self._emit("dyLogin", loggedIn=douyin.is_logged_in())
        self._emit("status", text="Douyin connected" if ok else "Douyin login cancelled", progress=0)

    # ---------- download ----------
    def download(self, kind, indices, out_dir):
        videos = self._lists.get(kind) or []
        items = [(i, videos[i]) for i in sorted(set(indices)) if 0 <= i < len(videos)]
        if not items:
            return {"ok": False, "error": "Select at least one video."}
        out_dir = (out_dir or "").strip()
        if not out_dir:
            return {"ok": False, "error": "Choose a folder to save to."}
        if not self._run(self._download_task, kind, items, out_dir):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def cancel_download(self):
        self._cancel.set()
        self._emit("status", text="Cancelling…", progress=None)

    def mark_as_downloaded(self, kind, indices):
        """Record selected videos as already downloaded (e.g. saved before this app) so fetches hide them."""
        if self._busy:
            return {"ok": False, "error": "Please wait for the current task to finish."}
        videos = self._lists.get(kind) or []
        picked = {i for i in indices if 0 <= i < len(videos)}
        if not picked:
            return {"ok": False, "error": "Select at least one video."}
        now = time.strftime("%Y-%m-%d %H:%M:%S")
        with _downloaded_lock:
            data = load_downloaded()
            entries = data.setdefault(kind, {})
            for i in picked:
                v = videos[i]
                entries[v["id"]] = {
                    "title": v["title"] or f"{kind}_{v['id']}",
                    "at": now,
                    "url": v["url"],
                    "thumb": v.get("thumb") or "",
                    "file": "",
                    "manual": True,
                }
            write_downloaded(data)
        # re-publish the list without them; indices change, so this is a new generation
        self._lists[kind] = [v for i, v in enumerate(videos) if i not in picked]
        self._gen[kind] += 1
        return {"ok": True, "count": len(picked), "gen": self._gen[kind], "videos": self._lists[kind]}

    def _reserve_template(self, target_dir, title, fallback):
        """Output template with a name no other file (or running download) uses: "Title", "Title (2)", ..."""
        base = safe_name(title, fallback=fallback)
        with self._names_lock:
            name, n = base, 2
            while name.lower() in self._reserved_names or any(
                    os.path.exists(os.path.join(target_dir, name + ext)) for ext in FINAL_EXTS):
                name, n = f"{base} ({n})", n + 1
            self._reserved_names.add(name.lower())
        return name, os.path.join(target_dir, name.replace("%", "%%") + ".%(ext)s")

    @staticmethod
    def _remove_partials(target_dir, name):
        prefix = name + "."
        for file in os.listdir(target_dir):
            if file.startswith(prefix) and (file.endswith((".part", ".ytdl")) or re.search(r"\.f\d+\.\w+$", file)):
                try:
                    os.remove(os.path.join(target_dir, file))
                except OSError:
                    pass

    def _download_task(self, kind, items, out_dir):
        target_dir = os.path.join(out_dir, safe_name(self._sources.get(kind), fallback=kind))
        os.makedirs(target_dir, exist_ok=True)
        self._cancel.clear()
        self._reserved_names = set()
        total = len(items)
        fractions = {idx: 0.0 for idx, _ in items}
        results = {"done": 0, "failed": [], "cancelled": 0}
        progress_lock = threading.Lock()
        last_report = [0.0]
        self._emit("downloading", active=True)

        def report(force=False):
            now = time.monotonic()
            if not force and now - last_report[0] < 0.25:
                return
            last_report[0] = now
            with progress_lock:
                overall = sum(fractions.values()) / total
                finished = results["done"] + len(results["failed"]) + results["cancelled"]
            self._emit("status", text=f"Downloading — {finished}/{total} finished", progress=overall)

        def job(idx, v):
            if self._cancel.is_set():
                with progress_lock:
                    results["cancelled"] += 1
                self._emit("item", kind=kind, index=idx, state="cancelled", pct=0)
                return
            label = v["title"] or f"Reel {v['id']}"
            last = [0.0]

            def progress(frac):
                now = time.monotonic()
                if now - last[0] < 0.2:
                    return
                last[0] = now
                with progress_lock:
                    fractions[idx] = frac
                self._emit("item", kind=kind, index=idx, state="downloading", pct=round(frac * 100))
                report()

            def hook(d):
                if self._cancel.is_set():
                    raise yt_dlp.utils.DownloadCancelled("Cancelled by user")
                if d.get("status") != "downloading":
                    return
                size = d.get("total_bytes") or d.get("total_bytes_estimate")
                progress(min(d["downloaded_bytes"] / size, 1) if size else 0)

            opts = {
                "format": "bv*[ext=mp4]+ba[ext=m4a]/bv*+ba/b",
                "merge_output_format": "mp4",
                **({"ffmpeg_location": FFMPEG_DIR} if os.path.isfile(os.path.join(FFMPEG_DIR, "ffmpeg.exe")) else {}),
                "windowsfilenames": True,
                "quiet": True,
                "no_warnings": True,
                "noprogress": True,
                "progress_hooks": [hook],
            }
            self._emit("item", kind=kind, index=idx, state="downloading", pct=0)
            name = None
            try:
                if kind == "facebook":
                    with facebook.cookie_copy() as cookies, yt_dlp.YoutubeDL({**opts, "cookiefile": cookies}) as ydl:
                        info = ydl.extract_info(v["url"], download=False)
                        title = v.get("title") or reel_caption(info, v["id"], reel_page(ydl, v)[1])
                        name, template = self._reserve_template(target_dir, title, f"reel_{v['id']}")
                        info["title"] = title
                        ydl.params["outtmpl"]["default"] = template
                        file = downloaded_file(ydl.process_ie_result(info, download=True))
                elif kind == "douyin":
                    title = v["title"]
                    name, _ = self._reserve_template(target_dir, title, f"douyin_{v['id']}")
                    file = douyin.download(v["media"], os.path.join(target_dir, name + ".mp4"), progress,
                                           self._cancel.is_set, yt_dlp.utils.DownloadCancelled)
                elif kind == "instagram":
                    if not v.get("media"):
                        v["media"], caption, _ = instagram.resolve(v["id"])
                        v["title"] = v["title"] or caption
                    title = v["title"] or f"reel_{v['id']}"
                    name, _ = self._reserve_template(target_dir, title, f"reel_{v['id']}")
                    path = os.path.join(target_dir, name + ".mp4")
                    ffmpeg = self._tools()[0]
                    try:
                        file = instagram.download(v["media"], path, ffmpeg, progress, self._cancel.is_set,
                                                  yt_dlp.utils.DownloadCancelled)
                    except instagram.DownloadExpired:  # cached links went stale; read fresh ones
                        v["media"], _, _ = instagram.resolve(v["id"])
                        file = instagram.download(v["media"], path, ffmpeg, progress, self._cancel.is_set,
                                                  yt_dlp.utils.DownloadCancelled)
                else:
                    if kind == "youtube" and not v.get("titleOk"):  # the card was never shown: no original title yet
                        v["title"] = youtube_original_title(v["id"]) or v["title"]
                        v["titleOk"] = True
                    title = v["title"]
                    name, template = self._reserve_template(target_dir, title, v["id"])
                    with yt_dlp.YoutubeDL({**opts, "outtmpl": template}) as ydl:
                        file = downloaded_file(ydl.extract_info(v["url"], download=True))
                mark_downloaded(kind, v, title, file)
                with progress_lock:
                    fractions[idx] = 1.0
                    results["done"] += 1
                self._emit("item", kind=kind, index=idx, state="done", pct=100)
            except Exception as ex:  # noqa: BLE001 - keep going with the remaining videos
                if name:
                    self._remove_partials(target_dir, name)
                with progress_lock:
                    fractions[idx] = 0.0
                    if self._cancel.is_set():
                        results["cancelled"] += 1
                    else:
                        results["failed"].append(f"{label}: {ex}")
                state = "cancelled" if self._cancel.is_set() else "failed"
                self._emit("item", kind=kind, index=idx, state=state, pct=0)
            report()

        try:
            with ThreadPoolExecutor(max_workers=PARALLEL_DOWNLOADS) as pool:
                for idx, v in items:
                    pool.submit(job, idx, v)
        finally:
            self._emit("downloading", active=False)

        done, failed, cancelled = results["done"], results["failed"], results["cancelled"]
        report(force=True)
        summary = f"Downloaded {done}/{total} to {target_dir}" + (f" — {cancelled} cancelled" if cancelled else "")
        self._emit("status", text=summary, progress=done / total)
        self._emit("done", total=total, ok=done, cancelled=cancelled, dir=target_dir, failed=failed[:20])
        self._notify("Download finished", f"{done}/{total} videos saved" + (f", {len(failed)} failed" if failed else ""))

    # ---------- saved links ----------
    def saved_add(self, title, url):
        title, url = (title or "").strip(), (url or "").strip()
        if not title or not url:
            return {"ok": False, "error": "Please enter both Title and Link."}
        kind = detect_kind(url)
        if not kind:
            return {"ok": False, "error": "Only YouTube, Facebook, Douyin and Instagram links are supported."}
        url = normalize_url(kind, url)
        items = load_saved()
        existing = next((it for it in items if it["url"] == url), None)
        if existing:
            existing["title"] = title
        else:
            items.append({"title": title, "url": url})
        write_saved(items)
        return {"ok": True, "saved": items, "updated": bool(existing)}

    def saved_delete(self, url):
        items = [it for it in load_saved() if it["url"] != url]
        write_saved(items)
        return items

    def detect_kind(self, url):
        return detect_kind(url or "")

    # ---------- download history ----------
    def history_list(self):
        posts = {}
        for rec in _read_json(TT_POSTS_FILE, []):
            posts.setdefault(os.path.normcase(rec["file"]), []).append(rec)
        items = []
        for kind, entries in load_downloaded().items():
            for vid, rec in entries.items():
                file = rec.get("file") or ""
                items.append({
                    "kind": kind,
                    "id": vid,
                    "title": rec.get("title") or vid,
                    "at": rec.get("at") or "",
                    "url": rec.get("url") or video_url(kind, vid),
                    "thumb": rec.get("thumb") or (f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg" if kind == "youtube" else ""),
                    "file": file,
                    "fileExists": bool(file) and os.path.isfile(file),
                    "manual": bool(rec.get("manual")),
                    "posts": [f"{x['profileName']} ({x['when'] or x['at']})" for x in posts.get(os.path.normcase(file), [])
                              if x["status"] == "posted"] if file else [],
                })
        items.sort(key=lambda it: it["at"], reverse=True)
        return items

    def history_remove(self, kind, video_id):
        with _downloaded_lock:
            data = load_downloaded()
            data.get(kind, {}).pop(video_id, None)
            write_downloaded(data)
        return self.history_list()

    def open_url(self, url):
        if detect_kind(url or ""):
            webbrowser.open(url)

    def cast_search_images(self, words):
        """Google Images for one piece's words, in the default browser (the Cast tab's Google Images button)."""
        words = " ".join(str(words or "").split())[:200]
        if words:
            webbrowser.open("https://www.google.com/search?tbm=isch&q=" + urllib.parse.quote(words))
        return {"ok": bool(words)}

    def reveal_file(self, path):
        """Open the file's folder in Explorer with the file selected.
        Not `explorer /select,<path>` from a list: Python quotes the whole "/select,..." argument when the path has
        a space, Explorer cannot parse that and opens Documents instead."""
        if not path or not os.path.isfile(path):
            return
        path = os.path.normpath(os.path.abspath(path))
        shell32, ole32 = ctypes.windll.shell32, ctypes.windll.ole32
        shell32.ILCreateFromPathW.restype = ctypes.c_void_p
        shell32.ILCreateFromPathW.argtypes = [ctypes.c_wchar_p]
        shell32.SHOpenFolderAndSelectItems.argtypes = [ctypes.c_void_p, ctypes.c_uint, ctypes.c_void_p, ctypes.c_uint]
        shell32.ILFree.argtypes = [ctypes.c_void_p]
        ole32.CoInitialize(None)  # js_api calls run on worker threads
        try:
            pidl = shell32.ILCreateFromPathW(path)
            if pidl:
                try:
                    if shell32.SHOpenFolderAndSelectItems(pidl, 0, None, 0) == 0:
                        return
                finally:
                    shell32.ILFree(pidl)
        finally:
            ole32.CoUninitialize()
        subprocess.Popen(f'explorer /select,"{path}"')  # fallback: quote only the path

    # ---------- niche & channel research ----------
    @staticmethod
    def _research_key():
        """(key, source): the key saved in the app wins over YOUTUBE_API_KEY in the environment / a .env file."""
        saved = load_settings().get("youtubeApiKey") or ""
        if saved:
            return saved, "app"
        key = research.load_api_key(os.path.dirname(os.path.abspath(sys.argv[0])), os.path.dirname(sys.executable),
                                    BASE_DIR, facebook.DATA_DIR)
        return key, ".env" if key else ""

    def _research(self):
        key = self._research_key()[0]

        def log(level, message, detail=""):
            self._log(level, "research", message, detail)

        def progress(stage, text, frac=None):
            self._emit("researchProgress", stage=stage, text=text, value=frac)

        return research.Research(key, facebook.DATA_DIR, self._tools()[0], load_settings().get("ttChromeRoot") or "",
                                 log, progress, self._research_cancel.is_set)

    def research_state(self, market="US", fmt="shorts"):
        if not research:
            return {"ok": False, "error": "Not available in this edition."}
        try:
            r = self._research()
            has_key, quota, niches = True, r.quota(), r.niche_results(market)
            last = (r.cache.get("runs") or {}).get(market if fmt != "long" else f"{market}/long")
        except research.ResearchError:
            has_key, quota, niches, last = False, 0, [], None
        lang = research.MARKETS.get(market, research.MARKETS["US"])["lang"]
        key, source = self._research_key()
        return {"markets": list(research.MARKETS), "hasKey": has_key, "quota": quota, "quotaMax": research.DAILY_QUOTA,
                "keyMasked": f"{key[:4]}…{key[-4:]}" if len(key) > 8 else "", "keySource": source,
                "niches": niches, "running": self._research_running, "last": last,
                "catalog": [{"id": n[0], "name": n[1], "keyword": n[2][lang][0]} for n in research.NICHES],
                "chromeRoot": bool(load_settings().get("ttChromeRoot"))}

    def _start_research(self, name, fn, *args):
        if not self._license["ok"]:
            self._emit("licenseRequired")
            return {"ok": False, "error": "Activate Grabber first."}
        with self._research_lock:
            if self._research_running:
                return {"ok": False, "error": "A research run is already going."}
            self._research_running = True
        self._research_cancel.clear()

        def run():
            try:
                fn(*args)
            except research.Cancelled:
                self._emit("researchDone", kind=name, cancelled=True)
                self._log("info", "research", "Research cancelled")
            except Exception as ex:  # noqa: BLE001 - report every failure in the Research tab and the log
                self._log("error", "research", f"{name}: {ex}", traceback.format_exc())
                self._emit("researchDone", kind=name, error=str(ex))
            finally:
                self._research_running = False
                self._emit("researchQuota", quota=self._research().quota() if self._has_research_key() else 0)

        threading.Thread(target=run, daemon=True).start()
        return {"ok": True}

    def _has_research_key(self):
        try:
            self._research()
            return True
        except research.ResearchError:
            return False

    def research_set_key(self, key):
        """Check the key with one cheap API call (1 unit), then keep it in settings.json."""
        if not research:
            return {"ok": False, "error": "Not available in this edition."}
        key = (key or "").strip()
        if not key:
            settings = load_settings()
            settings.pop("youtubeApiKey", None)
            _write_json(SETTINGS_FILE, settings)
            self._log("info", "research", "YouTube API key removed from the app")
            return {"ok": True}
        if not re.fullmatch(r"[A-Za-z0-9_\-]{30,60}", key):
            return {"ok": False, "error": "This does not look like a Google API key (it usually starts with “AIza”)."}
        try:
            research.YouTube(key, lambda _units: None).call("channels", part="id", forHandle="@YouTube")
        except research.ResearchError as ex:
            return {"ok": False, "error": f"YouTube rejected the key: {ex}"}
        except OSError as ex:
            return {"ok": False, "error": f"Could not reach YouTube to check the key: {ex}"}
        save_setting("youtubeApiKey", key)
        self._log("success", "research", f"YouTube API key saved ({key[:4]}…{key[-4:]})")
        return {"ok": True}

    def research_cancel(self):
        self._research_cancel.set()

    def research_niches(self, market, count=10):
        if not research:
            return {"ok": False, "error": "Not available in this edition."}
        if market not in research.MARKETS:
            return {"ok": False, "error": "Unknown market."}
        return self._start_research("niches", self._research_niches_task, market, int(count or 10))

    def _research_niches_task(self, market, count):
        r = self._research()
        self._log("info", "research", f"Scoring {count} niches for {market}")
        rows = r.research_niches(market, count)
        self._emit("researchDone", kind="niches", market=market, niches=rows)

    def research_channels(self, market, niche, fmt="shorts"):
        """`niche`: a catalog id or a free-text keyword typed by the user; `fmt`: "shorts" channels or "long"-video
        channels (to cut with Smart cut)."""
        if not research:
            return {"ok": False, "error": "Not available in this edition."}
        niche = (niche or "").strip()
        if market not in research.MARKETS or not niche:
            return {"ok": False, "error": "Choose a market and a niche."}
        if not load_settings().get("ttChromeRoot"):
            return {"ok": False, "error": "Choose your Chrome Portable folder in the Settings tab first (the TikTok check runs in its 'Research' profile)."}
        return self._start_research("channels", self._research_channels_task, market, niche, fmt == "long")

    def _research_channels_task(self, market, niche, long=False):
        r = self._research()
        lang = research.MARKETS[market]["lang"]
        typed = niche.casefold()
        entry = research.NICHE_BY_ID.get(niche) or next(
            (n for n in research.NICHES if typed == n[1].casefold() or any(typed == k.casefold() for ks in n[2].values() for k in ks)), None)
        name, keywords = (entry[1], entry[2][lang][:2]) if entry else (niche, [niche])
        topic_words = [name, *keywords, *entry[2]["en"]] if entry else []
        kind = "long-video" if long else "Shorts"
        self._log("info", "research", f"Finding {kind} channels for “{name}” in {market}", ", ".join(keywords))
        found = r.find_channels(market, keywords, topic_words, long=long)
        candidates = found[:25]
        if candidates:
            r.check_tiktok(candidates, stop_after=5)
        checked = [c for c in candidates if c.get("tiktok")]
        free = [c for c in checked if c["tiktok"]["verdict"] in ("none", "reup")]
        free.sort(key=lambda c: (c["tiktok"]["verdict"] != "none", -c["score"]))
        picks = free[:5]
        for c in found:  # keep the saved run small: a few example videos per checked channel (5 long ones to cut)
            c["recent"] = c.get("recent", [])[:5 if long else 3] if c in candidates else []
            c.pop("popular", None)
        run = {"market": market, "niche": name, "keywords": keywords, "at": time.strftime("%Y-%m-%d %H:%M"),
               "found": len(found), "picks": [c["id"] for c in picks], "format": "long" if long else "shorts",
               "channels": checked + [c for c in found if c not in candidates][:20]}
        with r._lock:
            r.cache.setdefault("runs", {})[f"{market}/long" if long else market] = run
            r._save()
        summary = ", ".join(c["title"] + (" (only re-uploaded)" if c["tiktok"]["verdict"] == "reup" else "")
                            for c in picks) or "none"
        self._log("success" if picks else "warning", "research",
                  f"{name} [{market}]: {len(picks)} promising {kind} channels not on TikTok", summary)
        self._emit("researchDone", kind="channels", run=run)
        self._notify("Research finished", f"{name}: {len(picks)} channels not on TikTok yet")

    def research_check(self, url):
        if not research:
            return {"ok": False, "error": "Not available in this edition."}
        if not load_settings().get("ttChromeRoot"):
            return {"ok": False, "error": "Choose your Chrome Portable folder in the Settings tab first."}
        return self._start_research("check", self._research_check_task, (url or "").strip())

    def _research_check_task(self, url):
        r = self._research()
        c = r.channel_by_url(url)
        r.check_tiktok([c])
        c["recent"] = c.get("recent", [])[:5 if c.get("format") == "long" else 3]
        c.pop("popular", None)
        self._emit("researchDone", kind="check", channel=c)

    def research_open(self, url):
        host = re.sub(r"^https?://", "", (url or "").lower()).split("/")[0]
        if host.endswith(("youtube.com", "tiktok.com")) or host == "console.cloud.google.com":
            webbrowser.open(url)

    def research_login(self):
        """Open the Research Chrome profile on the TikTok login page so the user can sign in there themselves."""
        if not research:
            return {"ok": False, "error": "Not available in this edition."}
        root = load_settings().get("ttChromeRoot")
        if not root:
            return {"ok": False, "error": "Choose your Chrome Portable folder in the Settings tab first."}
        try:
            tiktok._open_window(root, research.RESEARCH_PROFILE, "https://www.tiktok.com/login")
        except (tiktok.PostError, OSError) as ex:
            return {"ok": False, "error": str(ex)}
        return {"ok": True}

    # ---------- Sync between PCs (owner edition, private GitHub repo, encrypted) ----------
    def _sync(self):
        if not (OWNER and sync):
            raise RuntimeError("Not available in this edition.")
        settings = load_settings()
        if not (settings.get("syncRepo") and settings.get("syncToken") and settings.get("syncPass")):
            raise RuntimeError("Set up Sync first.")
        return settings, sync.GitHub(settings["syncRepo"], settings["syncToken"])

    def sync_state(self):
        settings = load_settings()
        token = settings.get("syncToken") or ""
        return {"available": bool(OWNER and sync), "repo": settings.get("syncRepo") or "",
                "token": f"{token[:4]}…{token[-4:]}" if token else "", "hasPass": bool(settings.get("syncPass")),
                "lastSync": settings.get("syncAt") or ""}

    def sync_setup(self, repo, token, passphrase):
        """Check the repo and token, and that the passphrase opens what is already in the repo, then save them."""
        if not (OWNER and sync):
            return {"ok": False, "error": "Not available in this edition."}
        settings = load_settings()
        token = (token or "").strip() or settings.get("syncToken") or ""
        passphrase = passphrase or settings.get("syncPass") or ""
        if len(passphrase) < 8:
            return {"ok": False, "error": "Use a passphrase of at least 8 characters."}
        try:
            gh = sync.GitHub(repo, token)
            gh.check()
            _sha, blob = gh.download()
            if blob:
                sync.unpack(blob, passphrase)
        except sync.SyncError as ex:
            return {"ok": False, "error": str(ex)}
        if gh.repo != settings.get("syncRepo"):
            for k in ("syncSha", "syncDigest", "syncAt"):
                settings.pop(k, None)
        settings.update(syncRepo=gh.repo, syncToken=token, syncPass=passphrase)
        _write_json(SETTINGS_FILE, settings)
        self._log("success", "sync", f"Sync set up with {gh.repo}")
        return {"ok": True}

    def _sync_done(self, settings, sha, files, when):
        settings.update(syncSha=sha, syncDigest=sync.digest(files), syncAt=when)
        _write_json(SETTINGS_FILE, settings)

    def sync_upload(self, force=False):
        try:
            settings, gh = self._sync()
            files = sync.read_local(facebook.DATA_DIR)
            sha, blob = gh.download()
            if sha and sha != settings.get("syncSha") and not force:
                return {"ok": False, "conflict": "remote", "meta": sync.unpack(blob, settings["syncPass"])["meta"]}
            new_blob, meta = sync.pack(files, settings["syncPass"])
            new_sha = gh.upload(new_blob, sha, f"Sync from {meta['host']}")
        except (RuntimeError, sync.SyncError) as ex:
            return {"ok": False, "error": str(ex)}
        self._sync_done(settings, new_sha, files, meta["time"])
        self._log("success", "sync", f"Uploaded {len(files)} data files to {gh.repo}")
        return {"ok": True, "files": len(files)}

    def sync_fetch(self, force=False):
        if self._busy or self._research_running:
            return {"ok": False, "error": "Wait until the current download or research run finishes."}
        try:
            settings, gh = self._sync()
            sha, blob = gh.download()
            if not sha:
                return {"ok": False, "error": "Nothing uploaded yet. Press Upload on the other PC first."}
            local = sync.read_local(facebook.DATA_DIR)
            changed = sync.digest(local) != settings.get("syncDigest")
            if sha == settings.get("syncSha") and not changed:
                return {"ok": True, "upToDate": True}
            data = sync.unpack(blob, settings["syncPass"])
            if changed and local and not force:
                return {"ok": False, "conflict": "local", "meta": data["meta"]}
            sync.write_local(facebook.DATA_DIR, data["files"])
        except (RuntimeError, sync.SyncError) as ex:
            return {"ok": False, "error": str(ex)}
        except OSError as ex:
            return {"ok": False, "error": f"Could not write the data files: {ex}"}
        self._sync_done(settings, sha, sync.read_local(facebook.DATA_DIR), data["meta"]["time"])
        self._log("success", "sync", f"Fetched data uploaded by {data['meta']['host']} at {data['meta']['time']}")
        return {"ok": True, "meta": data["meta"]}

    # ---------- TikTok posting (Chrome Portable profiles) ----------
    def tt_state(self):
        settings = load_settings()
        root = settings.get("ttChromeRoot") or ""
        countries = settings.get("ttCountries") or {}
        state = {"root": root, "profiles": [], "error": "", "posts": _read_json(TT_POSTS_FILE, [])[-50:][::-1]}
        if root:
            try:
                state["profiles"] = [{**pr, "auto": pr["country"], "country": countries.get(pr["dir"], pr["country"])}
                                     for pr in tiktok.list_profiles(root)]
            except (tiktok.PostError, OSError, ValueError) as ex:
                state["error"] = str(ex)
        state["countries"] = tiktok.COUNTRIES
        return state

    def tt_choose_root(self):
        current = load_settings().get("ttChromeRoot") or os.path.join(os.path.expanduser("~"), "Desktop")
        result = self._window.create_file_dialog(webview.FileDialog.FOLDER, directory=current)
        if not result:
            return None
        try:
            tiktok.chrome_paths(result[0])
        except tiktok.PostError as ex:
            return {"error": str(ex)}
        save_setting("ttChromeRoot", result[0])
        return self.tt_state()

    def tt_hashtags(self, caption, country):
        """{ok, caption, title, tags}: a new title written for the TikTok account's country (not the downloaded
        video's own title) with 5 viral hashtags at its end. Keeps the old title when Gemini gives no new one."""
        settings = load_settings()
        title = hashtags.append(caption, [])  # the title without hashtags added before
        try:
            new_title, tags = hashtags.generate(title, country, gemini_keys(settings),
                                                settings.get("hashtagPrompt") or "",
                                                lambda m: self._log("info", "tiktok", m))
        except hashtags.HashtagError as ex:
            return {"ok": False, "error": str(ex)}
        return {"ok": True, "title": new_title, "tags": tags, "caption": hashtags.append(new_title or caption, tags)}

    def tt_hashtag_settings(self, key=None, prompt=None, remove=None):
        """Read, or change when given: `key` adds Gemini key(s) (several separated by new lines, spaces or commas),
        `remove` drops the key at that position, `prompt` sets the hashtag prompt ("" = the default prompt).
        The keys are tried in order: when one is out of free requests, the next one is used."""
        if key is not None:
            save_gemini_keys(gemini_keys() + re.split(r"[\s,;]+", key))
        if remove is not None:
            keys = gemini_keys()
            if 0 <= int(remove) < len(keys):
                del keys[int(remove)]
                save_gemini_keys(keys)
        if prompt is not None:
            save_setting("hashtagPrompt", "" if prompt.strip() == hashtags.DEFAULT_PROMPT.strip() else prompt.strip())
        settings = load_settings()
        keys = gemini_keys(settings)
        return {"hasKey": bool(keys), "keys": [hashtags.masked(k) for k in keys],
                "prompt": settings.get("hashtagPrompt") or hashtags.DEFAULT_PROMPT}

    def gemini_web_settings(self, on=None, profile=None):
        """Read, or change when given, the Gemini skills setting: `on` asks the grabber-... skills on
        gemini.google.com first, in the Chrome Portable `profile` (signed in to the Google account with the skills)."""
        settings = load_settings()
        gw = dict(settings.get("geminiWeb") or {})
        if on is not None or profile is not None:
            if on is not None:
                gw["on"] = bool(on)
            if profile is not None:
                gw["profile"] = profile
            save_setting("geminiWeb", gw)
            settings = load_settings()
            apply_gemini_web(settings)
        root = settings.get("ttChromeRoot") or ""
        try:
            profiles = [{"dir": p["dir"], "name": p["name"]} for p in tiktok.list_profiles(root)] if root else []
        except (OSError, ValueError, tiktok.PostError):
            profiles = []
        return {"on": bool(gw.get("on")), "profile": gw.get("profile") or "", "profiles": profiles, "chromeRoot": bool(root),
                "skills": list(gemini_web.SKILLS.values())}

    def gemini_web_build(self):
        """Make the grabber-... skills the chosen profile's Google account is missing: {"ok", "had", "made",
        "missing"} or {"ok": False, "error"}."""
        notes = []
        try:
            res = gemini_web.build_skills(notes.append)
        except Exception as ex:  # noqa: BLE001 - no Chrome, not signed in, the page changed
            return {"ok": False, "error": str(ex)[:300]}
        return {"ok": not res["missing"], **res}

    def gemini_web_test(self):
        """Ask the hashtag skill once: {"ok", "answer" | "error"}."""
        if not gemini_web.ready():
            return {"ok": False, "error": "Turn Gemini skills on and choose the Chrome profile first."}
        notes = []
        answer = gemini_web.ask("hashtags", hashtags.DEFAULT_PROMPT.replace("{market}", "the United States")
                                .replace("{title}", "Washing a very dirty car"), log=notes.append)
        if answer:
            return {"ok": True, "answer": answer}
        return {"ok": False, "error": (notes[-1] if notes else "The skill did not answer.")}

    def pixabay_settings(self, key=None):
        """Read, or set when given ("" removes it), the Pixabay API key for Story video's stock footage."""
        if key is not None:
            save_setting("pixabayKey", key.strip())
        key = pixabay_key()
        return {"hasKey": bool(key), "key": hashtags.masked(key) if key else ""}

    def tmdb_settings(self, key=None):
        """Read, or set when given ("" removes it), the TMDB key for the Cast tab's actor photos."""
        if key is not None:
            save_setting("tmdbKey", key.strip())
        key = tmdb_key()
        return {"hasKey": bool(key), "key": hashtags.masked(key) if key else ""}

    def tt_set_country(self, profile_dir, country):
        countries = load_settings().get("ttCountries") or {}
        countries[profile_dir] = country or ""
        save_setting("ttCountries", countries)
        return True

    def tt_post(self, req):
        root = load_settings().get("ttChromeRoot") or ""
        file = (req or {}).get("file") or ""
        if not root:
            return {"ok": False, "error": "Choose your Chrome Portable folder in the Settings tab first."}
        if not os.path.isfile(file):
            return {"ok": False, "error": "The video file no longer exists."}
        profile = next((pr for pr in self.tt_state()["profiles"] if pr["dir"] == req.get("profile")), None)
        if not profile:
            return {"ok": False, "error": "Choose a Chrome profile."}
        when = None
        if req.get("schedule"):
            when = datetime.datetime.strptime(req["schedule"], "%Y-%m-%dT%H:%M")
            if when < datetime.datetime.now() + datetime.timedelta(minutes=15):
                return {"ok": False, "error": "Schedule at least 15 minutes from now."}
        if not self._run(self._tt_post_task, root, profile, file, (req.get("caption") or "").strip(), when,
                         bool(req.get("review"))):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _save_tt_post(self, record):
        posts = _read_json(TT_POSTS_FILE, [])
        posts.append(record)
        _write_json(TT_POSTS_FILE, posts[-500:])

    def tt_post_many(self, req):
        """Post several videos to one profile: {"profile", "review", "items": [{"file", "caption", "schedule"}]}."""
        root = load_settings().get("ttChromeRoot") or ""
        if not root:
            return {"ok": False, "error": "Choose your Chrome Portable folder in the Settings tab first."}
        profile = next((pr for pr in self.tt_state()["profiles"] if pr["dir"] == (req or {}).get("profile")), None)
        if not profile:
            return {"ok": False, "error": "Choose a Chrome profile."}
        jobs = []
        soon = datetime.datetime.now() + datetime.timedelta(minutes=15)
        for n, it in enumerate(req.get("items") or [], 1):
            if not os.path.isfile(it.get("file") or ""):
                return {"ok": False, "error": f"Video {n}: the file no longer exists."}
            when = None
            if it.get("schedule"):
                when = datetime.datetime.strptime(it["schedule"], "%Y-%m-%dT%H:%M")
                if when < soon:
                    return {"ok": False, "error": f"Video {n}: schedule at least 15 minutes from now."}
            jobs.append({"video": it["file"], "caption": (it.get("caption") or "").strip(), "when": when})
        if not jobs:
            return {"ok": False, "error": "No videos to post."}
        if not self._run(self._tt_post_many_task, root, profile, jobs, bool(req.get("review"))):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _tt_post_many_task(self, root, profile, jobs, review):
        name = profile["name"]
        self._log("info", "tiktok", f"{name}: start {len(jobs)} videos{' (stop before Post)' if review else ''}",
                  "\n".join(os.path.basename(j["video"]) for j in jobs))

        def status(text):
            self._emit("status", text=f"{name}: {text}", progress=None)
            self._log("info", "tiktok", f"{name}: {text}")

        results = [None] * len(jobs)

        def on_item(i, error):
            job = jobs[i]
            when = job["when"]
            record = {"file": job["video"], "profile": profile["dir"], "profileName": name, "caption": job["caption"],
                      "at": time.strftime("%Y-%m-%d %H:%M"), "when": when.strftime("%Y-%m-%d %H:%M") if when else "",
                      "status": "failed" if error else "review" if review else "posted", "error": error or "",
                      "country": profile["country"]}
            results[i] = record
            self._save_tt_post(record)
            if error:
                self._log("error", "tiktok", f"Video {i + 1}/{len(jobs)} to {name} failed: {error}", job["video"])
            else:
                done = "Ready for review in" if review else "Scheduled on" if when else "Posted to"
                self._log("success", "tiktok", f"{done} {name}" + (f" for {record['when']}" if when else "")
                          + f" — {os.path.basename(job['video'])}", job["caption"])
            self._emit("ttBatchItem", index=i, state="failed" if error else "done", error=error or "")
            self._emit("ttPosted", record=record, batch=True)

        try:
            tiktok.post_many(root, profile["dir"], jobs, profile["country"], review, status,
                             shots_dir=os.path.join(facebook.DATA_DIR, "tiktok-errors"), on_item=on_item)
        except Exception as ex:  # noqa: BLE001 - VPN / Chrome failed before any video: every video fails
            error = str(ex) if isinstance(ex, (tiktok.PostError, tiktok.ChromeBusy)) else f"{type(ex).__name__}: {ex}"
            for i in range(len(jobs)):
                if results[i] is None:
                    on_item(i, error)
        ok = sum(1 for r in results if r and r["status"] != "failed")
        verb = "ready for review" if review else "posted"
        self._emit("status", text=f"{name}: {ok}/{len(jobs)} videos {verb}", progress=0)
        self._emit("ttBatchDone", ok=ok, total=len(jobs), review=review)
        self._notify("TikTok", f"{name}: {ok}/{len(jobs)} videos {verb}")

    def _tt_post_task(self, root, profile, file, caption, when, review):
        name = profile["name"]
        self._log("info", "tiktok", f"{name}: start {'scheduling for ' + when.strftime('%Y-%m-%d %H:%M') if when else 'posting now'}"
                                    f"{' (stop before Post)' if review else ''} — {os.path.basename(file)}", caption)

        def status(text):
            self._emit("status", text=f"{name}: {text}", progress=None)
            self._log("info", "tiktok", f"{name}: {text}")

        record = {"file": file, "profile": profile["dir"], "profileName": name, "caption": caption,
                  "at": time.strftime("%Y-%m-%d %H:%M"), "when": when.strftime("%Y-%m-%d %H:%M") if when else "",
                  "status": "", "error": ""}
        try:
            country = tiktok.post(root, profile["dir"], file, caption, when, profile["country"], review, status,
                                  shots_dir=os.path.join(facebook.DATA_DIR, "tiktok-errors"))
            record["status"] = "review" if review else "posted"
            record["country"] = country
        except (tiktok.PostError, tiktok.ChromeBusy) as ex:
            record["status"], record["error"] = "failed", str(ex)
            record["trace"] = traceback.format_exc()
        except Exception as ex:  # noqa: BLE001 - Playwright / network errors: report and keep the app alive
            record["status"], record["error"] = "failed", f"{type(ex).__name__}: {ex}"
            record["trace"] = traceback.format_exc()
        self._save_tt_post(record)
        done = {"posted": "Scheduled on" if when else "Posted to", "review": "Ready for review in"}.get(record["status"])
        if done:
            self._log("success", "tiktok", f"{done} {name}" + (f" for {record['when']}" if when else "")
                      + f" — {os.path.basename(file)}", caption)
        else:
            self._log("error", "tiktok", f"Posting to {name} failed: {record['error']}", record.get("trace", ""))
        self._emit("status", text=f"{done} {name}" if done else f"Posting to {name} failed", progress=0)
        self._emit("ttPosted", record=record)
        self._notify("TikTok", f"{done} {name}" if done else f"Posting to {name} failed")

    # ---------- editor ----------
    @staticmethod
    def _tools():
        return editor.find_tool("ffmpeg", FFMPEG_DIR), editor.find_tool("ffprobe", FFMPEG_DIR)

    def editor_open(self, path=None):
        """Open a video for editing (file dialog when no path); returns its info and a local preview URL."""
        if not path:
            picked = self._window.create_file_dialog(
                webview.FileDialog.OPEN, file_types=("Video files (*.mp4;*.mov;*.mkv;*.webm;*.m4v)", "All files (*.*)"))
            if not picked:
                return {"ok": False, "cancelled": True}
            path = picked[0]
        if not os.path.isfile(path):
            return {"ok": False, "error": "File not found."}
        try:
            info = editor.probe(self._tools()[1], path)
        except (OSError, RuntimeError, ValueError) as ex:
            return {"ok": False, "error": f"Cannot open this video: {ex}"}
        threading.Thread(target=self._detect_encoder, daemon=True).start()
        stem = os.path.splitext(os.path.basename(path))[0]
        return {"ok": True, "path": path, "name": os.path.basename(path), "dir": os.path.dirname(path),
                "suggestedName": f"{stem} (edited)", "url": self._media.url_for(path), "info": info}

    def editor_pick_music(self, path=None):
        """Background music (file dialog when no path); returns its duration and a preview URL."""
        if not path:
            picked = self._window.create_file_dialog(
                webview.FileDialog.OPEN, file_types=("Audio files (*.mp3;*.m4a;*.aac;*.wav;*.ogg;*.flac)", "All files (*.*)"))
            if not picked:
                return {"ok": False, "cancelled": True}
            path = picked[0]
        try:
            info = editor.probe_audio(self._tools()[1], path)
        except (OSError, RuntimeError, ValueError) as ex:
            return {"ok": False, "error": f"Cannot use this file: {ex}"}
        return {"ok": True, "path": path, "name": os.path.basename(path), "duration": info["duration"],
                "url": self._media.url_for(path)}

    def editor_pick_logo(self, path=None):
        """An image for the video (file dialog when no path, several files allowed: all of them are in "files")."""
        picked = [path] if path else self._window.create_file_dialog(
            webview.FileDialog.OPEN, allow_multiple=True, file_types=("Images (*.png;*.jpg;*.jpeg;*.webp)", "All files (*.*)"))
        if not picked:
            return {"ok": False, "cancelled": True}
        files = [{"path": p, "name": os.path.basename(p), "url": self._media.url_for(p)} for p in picked if os.path.isfile(p)]
        if not files:
            return {"ok": False, "error": "File not found."}
        return {"ok": True, **files[0], "files": files}

    def editor_pick_texture(self, path=None):
        """A texture for the whole video: a video (looped) or an image (file dialog when no path)."""
        if not path:
            picked = self._window.create_file_dialog(webview.FileDialog.OPEN, file_types=(
                "Videos and images (*.mp4;*.mov;*.webm;*.mkv;*.png;*.jpg;*.jpeg;*.webp)", "All files (*.*)"))
            if not picked:
                return {"ok": False, "cancelled": True}
            path = picked[0]
        if not os.path.isfile(path):
            return {"ok": False, "error": "File not found."}
        still = os.path.splitext(path)[1].lower() in (".png", ".jpg", ".jpeg", ".webp", ".bmp")
        return {"ok": True, "path": path, "name": os.path.basename(path), "url": self._media.url_for(path),
                "still": still}

    def list_fonts(self):
        """Installed TrueType/OpenType fonts (one entry per face) with a URL so the preview can load the same file."""
        if self._fonts is None:
            import winreg
            fonts = {}
            key = r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts"
            for hive in (winreg.HKEY_LOCAL_MACHINE, winreg.HKEY_CURRENT_USER):
                try:
                    k = winreg.OpenKey(hive, key)
                except OSError:
                    continue
                i = 0
                while True:
                    try:
                        name, value, _ = winreg.EnumValue(k, i)
                    except OSError:
                        break
                    i += 1
                    path = value if os.path.isabs(value) else os.path.join(os.environ.get("WINDIR", "C:\\Windows"), "Fonts", value)
                    if os.path.splitext(path)[1].lower() in (".ttf", ".otf", ".ttc") and os.path.isfile(path):
                        fonts[re.sub(r"\s*\((TrueType|OpenType)\)$", "", name)] = path
            bundled = [{"name": n, "path": os.path.join(FONT_DIR, f)} for f, n in BUNDLED_FONTS.items()
                       if os.path.isfile(os.path.join(FONT_DIR, f))]
            self._fonts = bundled + [{"name": n, "path": p} for n, p in sorted(fonts.items(), key=lambda kv: kv[0].lower())]
        return self._fonts

    def font_url(self, path):
        return self._media.url_for(path) if path and os.path.isfile(path) else ""

    def editor_probe_many(self, paths=None):
        """Info for several videos (file dialog when no paths) - used by batch and merge lists."""
        if not paths:
            picked = self._window.create_file_dialog(
                webview.FileDialog.OPEN, allow_multiple=True,
                file_types=("Video files (*.mp4;*.mov;*.mkv;*.webm;*.m4v)", "All files (*.*)"))
            if not picked:
                return []
            paths = list(picked)
        ffprobe = self._tools()[1]
        items = []
        for p in paths:
            try:
                i = editor.probe(ffprobe, p)
                items.append({"ok": True, "path": p, "name": os.path.basename(p), "duration": i["duration"],
                              "width": i["width"], "height": i["height"]})
            except (OSError, RuntimeError, ValueError) as ex:
                items.append({"ok": False, "path": p, "name": os.path.basename(p), "error": str(ex)})
        return items

    # ---------- edit presets ----------
    def presets_list(self):
        return _read_json(PRESETS_FILE, [])

    def preset_save(self, name, preset):
        name = (name or "").strip()
        if not name:
            return {"ok": False, "error": "Give the preset a name."}
        items = [p for p in self.presets_list() if p["name"] != name]
        items.append({"name": name, "preset": preset, "saved": time.strftime("%Y-%m-%d %H:%M")})
        _write_json(PRESETS_FILE, items)
        return {"ok": True, "presets": items}

    def preset_delete(self, name):
        items = [p for p in self.presets_list() if p["name"] != name]
        _write_json(PRESETS_FILE, items)
        return items

    def preset_resolve(self, preset, path):
        """Spec of a preset for one video (crop adapted to its frame)."""
        try:
            return {"ok": True, "spec": editor.resolve_preset(preset, editor.probe(self._tools()[1], path))}
        except (OSError, RuntimeError, ValueError) as ex:
            return {"ok": False, "error": str(ex)}

    # ---------- batch export ----------
    def batch_start(self, paths, preset, out_dir, suffix):
        paths = [p for p in (paths or []) if os.path.isfile(p)]
        if not paths:
            return {"ok": False, "error": "Add some videos first."}
        if not preset:
            return {"ok": False, "error": "Choose a preset."}
        if not self._run(self._batch_task, paths, preset, (out_dir or "").strip(), suffix or ""):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def batch_pick_dir(self, current=""):
        result = self._window.create_file_dialog(webview.FileDialog.FOLDER, directory=current or "")
        return result[0] if result else None

    def _batch_task(self, paths, preset, out_dir, suffix):
        ffmpeg, ffprobe = self._tools()
        self._edit_cancel.clear()
        done, failed = 0, []
        for idx, path in enumerate(paths):
            if self._edit_cancel.is_set():
                self._emit("batchItem", index=idx, state="cancelled", pct=0)
                continue
            self._emit("batchItem", index=idx, state="working", pct=0)
            last = [0.0]

            def progress(frac, idx=idx):
                now = time.monotonic()
                if now - last[0] >= 0.25:
                    last[0] = now
                    self._emit("batchItem", index=idx, state="working", pct=round(frac * 100))

            try:
                info = editor.probe(ffprobe, path)
                spec = editor.resolve_preset(preset, info)
                folder = out_dir or os.path.dirname(path)
                os.makedirs(folder, exist_ok=True)
                stem = os.path.splitext(os.path.basename(path))[0]
                dst = editor.unique_output(folder, safe_name(stem + suffix, fallback="edited"))
                editor.export(ffmpeg, path, dst, info, spec, progress, self._edit_cancel.is_set)
                done += 1
                self._emit("batchItem", index=idx, state="done", pct=100, output=dst)
            except editor.Cancelled:
                self._emit("batchItem", index=idx, state="cancelled", pct=0)
            except Exception as ex:  # noqa: BLE001 - keep going with the other files
                failed.append(f"{os.path.basename(path)}: {ex}")
                self._emit("batchItem", index=idx, state="failed", pct=0, error=str(ex)[:200])
        self._emit("batchDone", total=len(paths), ok=done, failed=failed[:20], cancelled=self._edit_cancel.is_set())
        self._notify("Batch export finished", f"{done}/{len(paths)} videos exported")

    # ---------- merge ----------
    def merge_start(self, paths, opts, out_name):
        paths = [p for p in (paths or []) if os.path.isfile(p)]
        if len(paths) < 2:
            return {"ok": False, "error": "Add at least two clips."}
        dst = editor.unique_output(os.path.dirname(paths[0]), safe_name((out_name or "").strip(), fallback="merged"))
        if not self._run(self._merge_task, paths, opts or {}, dst):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True, "dst": dst}

    def _merge_task(self, paths, opts, dst):
        ffmpeg, ffprobe = self._tools()
        self._edit_cancel.clear()
        infos = [editor.probe(ffprobe, p) for p in paths]
        last = [0.0]

        def progress(frac):
            now = time.monotonic()
            if now - last[0] >= 0.2:
                last[0] = now
                self._emit("mergeProgress", value=frac)

        self._emit("mergeProgress", value=None)
        try:
            res = editor.merge(ffmpeg, paths, infos, dst, opts, progress, self._edit_cancel.is_set)
        except editor.Cancelled:
            self._emit("mergeDone", cancelled=True)
            return
        self._emit("mergeDone", path=res["path"], name=os.path.basename(res["path"]), width=res["width"],
                   height=res["height"], duration=res["duration"], encoder=res["encoder"])
        self._notify("Merge finished", os.path.basename(res["path"]))

    # ---------- smart cut (owner edition) ----------
    def smartcut_state(self):
        if not smartcut:
            return {"ok": False, "error": "Not available in this edition."}
        opts = {**smartcut.defaults(), **(load_settings().get("smartCut") or {})}
        if opts["llmModel"] == smartcut.OLD_DEFAULT_LLM:  # saved before the default changed, not picked by hand
            opts["llmModel"] = smartcut.DEFAULT_LLM
        return {"ok": True, "opts": opts, "whisperModels": list(smartcut.WHISPER_MODELS),
                "ollama": smartcut.ollama_models(), "cuda": smartcut.cuda_devices(), "visionModel": smartcut.VISION_MODEL}

    def smartcut_start(self, path, opts):
        """`path`: a video file, or a YouTube / Douyin link that is downloaded first."""
        if not smartcut:
            return {"ok": False, "error": "Not available in this edition."}
        path = (path or "").strip()
        if re.match(r"^(https?://|www\.|youtu\.be/|v\.douyin\.com/)", path, re.I):
            if detect_kind(path) not in ("youtube", "douyin"):
                return {"ok": False, "error": "Paste a YouTube or Douyin video link."}
        elif not path or not os.path.isfile(path):
            return {"ok": False, "error": "Choose a video first."}
        opts = {**smartcut.defaults(), **(opts or {})}
        opts["count"] = min(max(int(opts["count"]), 1), 20)
        opts["style"] = "moments" if opts["style"] == "moments" else "series"
        opts["target"] = min(max(float(opts["target"]), 20), 180)
        if opts["whisper"] not in (*smartcut.WHISPER_MODELS, "off"):
            opts["whisper"] = "small"
        if opts["reframe"] not in ("face", "action", "center", "fit"):
            opts["reframe"] = "face"
        if opts.get("frame") not in smartcut.FRAMES:
            opts["frame"] = "9:16"
        if opts["subPos"] not in smartcut.SUB_POSITIONS:
            opts["subPos"] = "bottom"
        save_setting("smartCut", opts)
        if not self._run(self._smartcut_task, path, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _smartcut_download(self, url, progress, log, cancel):
        """Download a YouTube / Douyin video into <download folder>/Smart cut (reused when already there)."""
        folder = os.path.join(load_settings().get("dir") or DEFAULT_DIR, "Smart cut")
        os.makedirs(folder, exist_ok=True)
        if not url.startswith("http"):
            url = "https://" + url
        kind = detect_kind(url)
        progress("Reading the link…", None)
        m = re.search(r"(?:[?&]v=|youtu\.be/|/shorts/|/live/|/embed/)([\w-]{11})(?![\w-])", url) if kind == "youtube" else None
        if m:  # already downloaded: no need to ask YouTube again
            done = next((os.path.join(folder, f) for f in os.listdir(folder) if f"[{m.group(1)}]" in f and f.endswith(".mp4")), None)
            if done:
                log(f"Already downloaded: {os.path.basename(done)}")
                return done
        if kind == "douyin":
            v = douyin.resolve_video(url)
            vid, title = v["id"], v["title"]
        else:
            with yt_dlp.YoutubeDL({"quiet": True, "no_warnings": True, "noplaylist": True}) as ydl:
                info = ydl.extract_info(url, download=False, process=False)
            if info.get("_type") in ("playlist", "multi_video"):
                raise RuntimeError("This is a playlist or channel link - paste the link of one video.")
            vid = info["id"]
            title = youtube_original_title(vid) or info.get("title") or vid  # not the creator's English translation
        tag = f"[{vid}]"
        done = next((os.path.join(folder, f) for f in os.listdir(folder) if tag in f and f.endswith(".mp4")), None)
        if done:
            log(f"Already downloaded: {os.path.basename(done)}")
            return done
        dst = os.path.join(folder, safe_name(f"{title[:80]} {tag}", fallback=tag) + ".mp4")
        log(f"Downloading “{title[:80]}”")
        last = [0.0]

        def report(frac):
            now = time.monotonic()
            if now - last[0] >= 0.3:
                last[0] = now
                progress(f"Downloading the video… {round(frac * 100)}%", frac)

        if kind == "douyin":
            return douyin.download(v["media"], dst, report, cancel, editor.Cancelled)

        def hook(d):
            if cancel():
                raise yt_dlp.utils.DownloadCancelled("Cancelled by user")
            size = d.get("total_bytes") or d.get("total_bytes_estimate")
            if d.get("status") == "downloading" and size:
                report(min(d["downloaded_bytes"] / size, 1))

        opts = {"format": "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]/b",
                "merge_output_format": "mp4", "outtmpl": {"default": dst[:-4] + ".%(ext)s"}, "noplaylist": True,
                **({"ffmpeg_location": FFMPEG_DIR} if os.path.isfile(os.path.join(FFMPEG_DIR, "ffmpeg.exe")) else {}),
                "quiet": True, "no_warnings": True, "noprogress": True, "progress_hooks": [hook]}
        try:
            with yt_dlp.YoutubeDL(opts) as ydl:
                return downloaded_file(ydl.extract_info(url, download=True)) or dst
        except yt_dlp.utils.DownloadCancelled:
            raise editor.Cancelled() from None

    def _smartcut_task(self, path, opts):
        ffmpeg, ffprobe = self._tools()
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set
        name = os.path.basename(path) if os.path.isfile(path) else path

        def progress(text, value):
            self._emit("scProgress", text=text, value=value)

        def log(message):
            self._log("info", "smartcut", f"{name}: {message}")
            self._emit("scLog", message=message)

        clips = []
        link = "" if os.path.isfile(path) else path
        try:
            if link:  # a link: download it, then cut the file
                try:
                    path = self._smartcut_download(path, progress, log, cancel)
                except (douyin.LoginRequired, yt_dlp.utils.DownloadError) as ex:
                    raise RuntimeError(re.sub(r"^ERROR:\s*", "", str(ex))) from None
                name = os.path.basename(path)
                p_info = editor.probe(ffprobe, path)
                self._emit("scSource", path=path, name=name, duration=p_info["duration"], width=p_info["width"],
                           height=p_info["height"])
            info = editor.probe(ffprobe, path)
            data = smartcut.analyze(ffmpeg, path, info, opts, facebook.DATA_DIR, progress, cancel, log)
            progress("Choosing the best moments…", 0.6)
            moments, method = smartcut.series(data, info, opts, cancel, log)
            if not moments:
                raise RuntimeError("Nothing to cut in this video.")
            if opts["style"] == "series":
                log(f"Series of {len(moments)} part(s), " + ("blocks chosen with the LLM" if method == "llm" else "heuristics")
                    + ": " + "; ".join(f"Part {m['part']}: {round(m['length'])} s, {smartcut._fmt(m['start'])}-"
                                       f"{smartcut._fmt(m['end'])}" for m in moments))
            else:
                log(f"{len(moments)} highlight reel(s), " + ("moments chosen with the LLM" if method == "llm" else "heuristics")
                    + ": " + "; ".join(f"{round(m['length'])} s, {m['reason']}" for m in moments))
            self._emit("scPlan", method=method, moments=moments, language=data["language"])
            progress("Looking for black bars…", 0.61)
            bars = smartcut.detect_bars(path, info["duration"])
            if bars and bars[0] * bars[1] < info["width"] * info["height"] * 0.96:
                log(f"Black bars removed: the picture is {bars[0]}×{bars[1]}")
            else:
                bars = None
            pic_w, pic_h = (bars[0], bars[1]) if bars else (info["width"], info["height"])
            size = smartcut.FRAMES.get(opts.get("frame"), smartcut.FRAMES["9:16"])  # the clips' frame
            aspect = size[0] / size[1]
            yunet = vision = None
            if opts["reframe"] == "action" and pic_w / pic_h > aspect:
                if smartcut.VISION_MODEL in (smartcut.ollama_models() or []):
                    vision = smartcut.VISION_MODEL
                    log(f"Follow action: {vision} picks what to frame in each shot")
                else:
                    log(f"Follow action: movement only (for better framing run: ollama pull {smartcut.VISION_MODEL})")
            if opts["reframe"] == "face" and pic_w / pic_h > aspect:
                progress("Getting the face detector…", 0.62)
                yunet = smartcut.ensure_yunet(os.path.join(facebook.DATA_DIR, "models"))
            stem = os.path.splitext(name)[0]
            video_title = re.sub(r"\s*\[[\w-]{6,}\]$", "", stem).strip() or stem  # a downloaded video ends in " [id]"
            folder = os.path.join(os.path.dirname(path), safe_name(f"{stem} - smart cut", fallback="smart cut"))
            os.makedirs(folder, exist_ok=True)
            voices = self._smartcut_voiceover(path, moments, data, video_title, folder, opts, progress, log,
                                              cancel) if opts.get("voiceover") else {}
            span = 0.37 / len(moments)
            for i, m in enumerate(moments):
                if cancel():
                    raise editor.Cancelled()
                base = 0.62 + i * span
                start, end = m["start"], m["end"]
                keys_list = [[(0.0, 0.5)] for _ in m["parts"]]
                if yunet or (opts["reframe"] == "action" and pic_w / pic_h > aspect):
                    progress(f"Clip {i + 1}/{len(moments)}: " + ("following faces…" if yunet else "following the action…"), base)
                    for k, (a, b) in enumerate(m["parts"]):
                        cuts = [c - a for c in data["cuts"] if a < c < b]
                        if yunet:
                            samples = smartcut.track_faces(path, a, b, yunet, cancel, bars)
                            keys_list[k] = smartcut.camera_path(samples, cuts, (pic_h * aspect) / pic_w)
                        else:  # one still framing per shot, centred on the work
                            keys_list[k] = smartcut.action_path(path, a, b, (pic_h * aspect) / pic_w, cuts, cancel, bars,
                                                                vision, log)
                subs = None
                tmp_subs = os.path.join(folder, f".clip{i + 1}.ass")
                label = f"Part {m['part']}/{m['of']}" if m.get("part") and opts["partLabel"] and m["of"] > 1 else ""
                vo = voices.get(i)  # (voice file, its captions, its language)
                if vo and (vo[1] or label):  # captions of the voiceover, on the clip's own timeline
                    length = sum(b - a for a, b in m["parts"])
                    if smartcut.write_ass(tmp_subs, vo[1], [(0.0, length)], vo[2], opts["subPos"], label, size):
                        subs = tmp_subs
                elif (opts["subtitles"] and data["segments"]) or label:
                    segs = data["segments"] if opts["subtitles"] else []
                    if smartcut.write_ass(tmp_subs, segs, m["parts"], data["language"], opts["subPos"], label, size):
                        subs = tmp_subs
                # the video's own title, so the file name is the TikTok caption as it is: "<title> Part 2" / "<title> 2"
                suffix = f"Part {m['part']}" if m.get("part") else f"{i + 1}"
                title = f"{video_title} {suffix}"
                dst = editor.unique_output(folder, f"{safe_name(video_title, fallback='clip', limit=100)} {suffix}")
                last = [0.0]

                def on_progress(frac, i=i, base=base):
                    now = time.monotonic()
                    if now - last[0] >= 0.25:
                        last[0] = now
                        progress(f"Clip {i + 1}/{len(moments)}: rendering… {round(frac * 100)}%", base + span * (0.3 + 0.7 * frac))

                try:
                    progress(f"Clip {i + 1}/{len(moments)}: rendering…", base + span * 0.3)
                    smartcut.render(ffmpeg, path, dst, info, m["parts"], keys_list, subs, on_progress, cancel, opts["reframe"], bars,
                                    vo[0] if vo else None, size)
                finally:
                    if subs:
                        os.remove(subs)
                    if vo and os.path.isfile(vo[0]):
                        os.remove(vo[0])
                clip = {"index": i, "path": dst, "name": os.path.basename(dst), "title": title, "reason": m.get("reason", ""),
                        "start": start, "end": end, "score": m.get("score"),
                        "length": round(sum(b - a for a, b in m["parts"]), 1), "shots": len(m["parts"])}
                clips.append(clip)
                self._emit("scClip", **clip)
            if clips and opts.get("thumbnail"):
                thumb = self._smartcut_thumbnail(path, moments, data, video_title, folder, opts, progress, log, cancel)
                if thumb:
                    self._emit("scThumb", path=thumb, url=self._media.url_for(thumb))
        except (editor.Cancelled, smartcut.Cancelled) + ((labs.Cancelled,) if labs else ()):
            self._emit("scDone", clips=clips, cancelled=True)
            return
        vid = re.search(r"\[([\w-]{11})\]", name)  # a downloaded YouTube video ends in " [id]"
        if clips and vid and detect_kind(link) == "youtube":  # cut: hidden from the next fetch, like a downloaded Short
            mark_downloaded("youtube", {"id": vid.group(1), "url": f"https://www.youtube.com/watch?v={vid.group(1)}",
                                        "thumb": f"https://i.ytimg.com/vi/{vid.group(1)}/hqdefault.jpg"},
                            video_title, path)
        self._log("success", "smartcut", f"{name}: {len(clips)} clip(s) made", os.path.dirname(clips[0]["path"]) if clips else "")
        self._emit("scDone", clips=clips, cancelled=False, folder=os.path.dirname(clips[0]["path"]) if clips else "")
        self._notify("Smart cut finished", f"{len(clips)} clips from {name}")

    def _smartcut_thumbnail(self, path, moments, data, title, folder, opts, progress, log, cancel):
        """One thumbnail for the whole video: Gemini looks at frames of the chosen moments and what is said, picks the
        frame that shows the subject best and writes the prompt with a short hook; Flow draws it with that frame as its
        reference, in the Chrome profile chosen in the Story tab. Returns the picture's path, or "" when it could not be
        made (the clips are kept either way)."""
        if not (labs and story):
            log("Thumbnail: not available in this edition")
            return ""
        keys = gemini_keys()
        if not hashtags.key_list(keys):
            log("Thumbnail: skipped - it needs a Gemini key (Settings tab)")
            return ""
        ffmpeg = self._tools()[0]
        parts = [p for m in sorted(moments, key=lambda m: m["start"]) for p in m["parts"]]
        lang = opts.get("voLang") or data["language"] or "en"
        ratio = smartcut.THUMB_RATIOS.get(opts.get("frame"), "9:16")
        tmp = tempfile.mkdtemp(prefix="grabber-thumb-")
        try:
            root, profile = self._story_profile({**self.STORY_DEFAULTS, **(load_settings().get("story") or {})})
            progress("Thumbnail: Gemini looks at the video…", None)
            frames = smartcut.clip_frames(ffmpeg, path, parts, tmp, count=8, width=1280)
            if not frames:
                log("Thumbnail: could not take frames from the video")
                return ""
            plan = smartcut.thumbnail_plan(keys, title, smartcut.clip_text(data["segments"], parts), frames, lang, ratio, log)
            if not plan:
                log("Thumbnail: no Gemini key answered")
                return ""
            idx, text, prompt = plan
            log(f'Thumbnail: frame {idx + 1}/{len(frames)} as the reference, hook "{text}"')
            raw = os.path.join(tmp, "thumbnail.jpg")
            if not self._chrome_lock.acquire(blocking=False):  # one Chrome task at a time (the story queue uses it too)
                progress("Thumbnail: waiting for the story queue to finish with Chrome…", None)
                self._chrome_lock.acquire()
            try:
                with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as s:
                    progress("Thumbnail: Flow draws it…", None)
                    _, failed = s.flow_pictures([(prompt, raw)], refs=[frames[idx]], ratio=ratio)
            finally:
                self._chrome_lock.release()
            if failed or not os.path.isfile(raw):
                log("Thumbnail: Flow could not draw it")
                return ""
            dst = editor.unique_output(folder, f"{safe_name(title, fallback='video', limit=100)} thumbnail", ".jpg")
            story.clean_thumbnail(raw, dst)  # Flow's corner mark
            if opts.get("frame") == "4:5":  # Flow draws 3:4: cut it to the clips' 4:5
                cut = os.path.join(tmp, "cut.jpg")
                r = editor._run([ffmpeg, "-hide_banner", "-v", "error", "-y", "-i", dst, "-vf", "crop=iw:trunc(iw*5/8)*2",
                                 "-q:v", "2", cut])
                if r.returncode == 0 and os.path.isfile(cut):
                    shutil.move(cut, dst)
            log(f"Thumbnail saved: {os.path.basename(dst)}")
            return dst
        except (editor.Cancelled, labs.Cancelled):
            raise
        except Exception as ex:  # noqa: BLE001 - Chrome busy, Flow error, no profile: the clips are done anyway
            log(f"Thumbnail: not made - {str(ex).splitlines()[0][:200] if str(ex) else type(ex).__name__}")
            return ""
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def _smartcut_voiceover(self, path, moments, data, title, folder, opts, progress, log, cancel):
        """{clip index: (voice WAV, its caption segments, language)}: Gemini looks at each clip (a few frames and what
        is said) and writes a commentary, AI Studio reads it in the Chrome profile chosen in the Story tab. A clip
        Gemini could not write for keeps its own sound."""
        if not (labs and story):
            raise RuntimeError("AI voiceover is not available in this edition.")
        keys = gemini_keys()
        if not hashtags.key_list(keys):
            raise RuntimeError("AI voiceover needs a Gemini key - add one in the Settings tab.")
        root, profile = self._story_profile({**self.STORY_DEFAULTS, **(load_settings().get("story") or {})})
        ffmpeg = self._tools()[0]
        lang = opts.get("voLang") or data["language"] or "en"
        amount = opts.get("voAmount") or "light"
        texts, screen, screen_text = {}, {}, {}  # screen: {clip: start time of each on-screen line}; and its lines
        tmp = tempfile.mkdtemp(prefix="grabber-vo-")
        try:
            for i, m in enumerate(moments):
                if cancel():
                    raise editor.Cancelled()
                if amount == "screen":  # read out the captions written on the video, each when it appears
                    progress(f"Voiceover: reading the text on clip {i + 1}/{len(moments)}…", None)
                    lines = smartcut.clean_screen_lines(smartcut.screen_lines(ffmpeg, path, m["parts"], keys, tmp, log))
                    spoken = [t for _, _, t in lines]
                    if spoken and opts.get("voLang") and opts["voLang"] != smartcut.text_language(spoken):
                        spoken = smartcut.translate_lines(keys, spoken, opts["voLang"], log) or spoken
                    screen_text[i] = spoken
                    text = " ".join(x if re.search(r"[.!?。！？]$", x) else x + ("。" if smartcut.CJK.search(x) else ".")
                                    for x in spoken)
                    if text:
                        screen[i] = [a for a, _, _ in lines]
                        log(f"Voiceover {i + 1}: {len(lines)} line(s) of on-screen text")
                else:
                    progress(f"Voiceover: Gemini watches clip {i + 1}/{len(moments)}…", None)
                    frames = smartcut.clip_frames(ffmpeg, path, m["parts"], tmp)
                    said = smartcut.clip_text(data["segments"], m["parts"])
                    text = smartcut.write_voiceover(keys, title, said, frames, sum(b - a for a, b in m["parts"]), lang, log,
                                                    amount)
                if text:
                    texts[i] = text
                    log(f"Voiceover {i + 1}: {text}")
                else:
                    log(f"Voiceover {i + 1}: no Gemini key answered - this clip keeps its own sound")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        if not texts:
            return {}
        wavs = {}
        if not self._chrome_lock.acquire(blocking=False):  # one Chrome task at a time (the story queue uses it too)
            progress("Voiceover: waiting for the story queue to finish with Chrome…", None)
            self._chrome_lock.acquire()
        try:
            with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as s:
                for i, text in texts.items():
                    chunks, cur = [], ""  # AI Studio reads up to ~700 characters at a time
                    for sent in re.split(r"(?<=[.!?。！？])\s+", text):
                        if cur and len(cur) + 1 + len(sent) > 700:
                            chunks.append(cur)
                            cur = sent
                        else:
                            cur = f"{cur} {sent}".strip()
                    chunks.append(cur)
                    parts = []
                    for k, chunk in enumerate(chunks):
                        progress(f"Voiceover: AI Studio reads clip {i + 1}" + (f" ({k + 1}/{len(chunks)})" if len(chunks) > 1 else "")
                                 + "…", None)
                        parts.append(s.tts(chunk, os.path.join(folder, f".voice{i + 1}_{k + 1}.wav"), opts.get("voice") or "Knox",
                                           opts.get("voStyle") or smartcut.VO_STYLE))
                    wavs[i] = os.path.join(folder, f".voice{i + 1}.wav")
                    story.join_audio(ffmpeg, parts, wavs[i])
                    for p in parts:
                        if os.path.abspath(p) != os.path.abspath(wavs[i]) and os.path.isfile(p):
                            os.remove(p)
        finally:
            self._chrome_lock.release()
        out = {}
        model = opts["whisper"] if opts["whisper"] in smartcut.WHISPER_MODELS else "small"
        light = amount == "light"
        for i, wav in wavs.items():
            length = sum(b - a for a, b in moments[i]["parts"])
            if i in screen:  # each line when its text appears; the text is already on the video, so no captions
                starts = screen[i]
                progress(f"Voiceover: matching the reading of clip {i + 1} to the text…", None)
                said, _ = smartcut.transcribe(wav, model, os.path.join(facebook.DATA_DIR, "models"),
                                              smartcut.text_language(screen_text[i]) or None, lambda _f: None, cancel, log)
                spans = smartcut.align_lines(ffmpeg, wav, screen_text[i], said)
                if spans is None:  # nothing heard: cut at the longest pauses
                    spans = smartcut.speech_spans(ffmpeg, wav, len(starts))
                if len(spans) != len(starts):
                    log(f"Voiceover {i + 1}: could not split the reading into {len(starts)} lines - it plays from the first one")
                    with wave.open(wav, "rb") as w:
                        spans, starts = [(0.0, w.getnframes() / float(w.getframerate()))], starts[:1]
                placed_wav = os.path.join(folder, f".voice{i + 1}_placed.wav")
                played = smartcut.place_spans(ffmpeg, wav, spans, starts, length, placed_wav)
                if played:
                    os.remove(wav)
                    wav = placed_wav
                    if played < len(spans):
                        log(f"Voiceover {i + 1}: {len(spans) - played} line(s) at the end did not fit in the clip")
                    log(f"Voiceover {i + 1}: {played} line(s) placed when their text appears")
                else:
                    log(f"Voiceover {i + 1}: could not place the lines - the reading plays from the start")
                out[i] = (wav, [], lang)
                continue
            segs = []
            if opts["subtitles"] or light:  # word times: for the captions, and to spread the light lines
                progress(f"Voiceover: timing clip {i + 1}…", None)
                segs, _ = smartcut.transcribe(wav, model, os.path.join(facebook.DATA_DIR, "models"), lang,
                                              lambda _f: None, cancel, log)
            if light:  # hook at the start, remark in the middle, question at the end - the clip plays in between
                spread = os.path.join(folder, f".voice{i + 1}_spread.wav")
                moved = smartcut.spread_voice(ffmpeg, wav, segs, sum(b - a for a, b in moments[i]["parts"]), spread)
                if moved is not None:
                    os.remove(wav)
                    wav, segs = spread, moved
            out[i] = (wav, segs if opts["subtitles"] else [], lang)
        return out

    # ---------- notifications & drag-drop ----------
    # ---------- story video (owner edition) ----------
    STORY_DEFAULTS = {"profile": "", "voice": "Knox", "voiceStyle": "Energetic, charismatic young storyteller. "
                      "Conversational and playful, punchy pacing with short dramatic pauses between lines.",
                      "artStyle": "", "music": "none", "musicPrompt": "Instrumental only, no vocals. Warm, upbeat, "
                      "motivational background music for a storytelling video, building toward a triumphant ending. "
                      "Clean mix, smooth highs.", "musicFile": "", "captions": True, "counter": True,
                      "removeMark": True, "hires": True, "character": "", "motion": "dynamic",
                      "stock": True, "length": "long", "sceneMotion": True, "captionPos": "middle",
                      "flowTabs": 3}

    def _story_root(self):
        return os.path.join(load_settings().get("dir") or DEFAULT_DIR, "Story video")

    def _story_characters(self):
        folder = os.path.join(self._story_root(), "Characters")
        out = []
        if os.path.isdir(folder):
            for slug in sorted(os.listdir(folder)):
                meta = os.path.join(folder, slug, "character.json")
                if not os.path.isfile(meta):
                    continue
                try:
                    with open(meta, encoding="utf-8") as f:
                        c = json.load(f)
                except (OSError, ValueError):
                    continue
                shown = os.path.join(folder, slug, c.get("shown") or c.get("sheet") or "")
                out.append({"slug": slug, "name": c.get("name") or slug, "description": c.get("description") or "",
                            "style": c.get("style") or "", "url": self._media.url_for(shown) if os.path.isfile(shown) else ""})
        return out

    def _story_character(self, slug):
        if slug == story.NO_CHARACTER:  # scenes only: no sheet, nobody to keep the same
            return None, {}
        folder = os.path.join(self._story_root(), "Characters", slug)
        with open(os.path.join(folder, "character.json"), encoding="utf-8") as f:
            return folder, json.load(f)

    def _story_save_character(self, name, description, style, image):
        """Keep a character: its sheet (as made) plus a copy without the corner mark for the screen."""
        slug = safe_name(name, fallback="character", limit=60)
        folder = os.path.join(self._story_root(), "Characters", slug)
        os.makedirs(folder, exist_ok=True)
        ext = os.path.splitext(image)[1].lower() or ".jpg"
        sheet = os.path.join(folder, "sheet" + ext)
        if os.path.abspath(image) != os.path.abspath(sheet):
            shutil.copyfile(image, sheet)
        story.clean_file(sheet, os.path.join(folder, "sheet_clean.jpg"))
        with open(os.path.join(folder, "character.json"), "w", encoding="utf-8") as f:
            json.dump({"name": name, "description": description, "style": style, "sheet": os.path.basename(sheet),
                       "shown": "sheet_clean.jpg"}, f, ensure_ascii=False, indent=1)
        return slug

    def story_state(self):
        if not story:
            return {"ok": False, "error": "Not available in this edition."}
        s = load_settings()
        root = s.get("ttChromeRoot") or ""
        try:
            profiles = [{"dir": p["dir"], "name": p["name"]} for p in tiktok.list_profiles(root)] if root else []
        except (OSError, ValueError, tiktok.PostError):
            profiles = []
        return {"ok": True, "opts": {**self.STORY_DEFAULTS, **(s.get("story") or {})}, "profiles": profiles,
                "chromeRoot": bool(root), "characters": self._story_characters(), "gemini": len(gemini_keys(s)),
                "ollama": smartcut.ollama_models() if smartcut else None, "folder": self._story_root()}

    def story_save(self, opts):
        save_setting("story", {**self.STORY_DEFAULTS, **{k: v for k, v in (opts or {}).items() if k in self.STORY_DEFAULTS}})
        return {"ok": True}

    def story_character_file(self, name, description, style):
        """Use a picture you already have as the character sheet."""
        if not story:
            return {"ok": False, "error": "Not available in this edition."}
        if not (name or "").strip():
            return {"ok": False, "error": "Give the character a name first."}
        picked = self._window.create_file_dialog(
            webview.FileDialog.OPEN, file_types=("Images (*.png;*.jpg;*.jpeg;*.webp)", "All files (*.*)"))
        if not picked:
            return {"ok": False, "cancelled": True}
        slug = self._story_save_character(name.strip(), (description or "").strip(), (style or "").strip(), picked[0])
        return {"ok": True, "slug": slug, "characters": self._story_characters()}

    def _story_profile(self, opts):
        root = load_settings().get("ttChromeRoot") or ""
        if not root:
            raise RuntimeError("Choose the Google Chrome Portable folder in the Settings tab first.")
        if not opts.get("profile"):
            raise RuntimeError("Choose the Chrome profile that is signed in to Google (Flow, AI Studio).")
        return root, opts["profile"]

    def story_make_character(self, name, description, style, opts):
        if not story:
            return {"ok": False, "error": "Not available in this edition."}
        if not (name or "").strip() or not (description or "").strip():
            return {"ok": False, "error": "Write the character's name and description first."}
        opts = {**self.STORY_DEFAULTS, **(opts or {})}
        self.story_save(opts)
        try:
            self._story_profile(opts)
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        if not self._run(self._story_character_task, name.strip(), description.strip(), (style or "").strip(), opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _story_logger(self, source_name):
        def progress(text, value=None):
            self._emit("stProgress", text=text, value=value)

        def log(message):
            self._log("info", "story", f"{source_name}: {message}")
            self._emit("stLog", message=message)
        return progress, log

    def _story_character_task(self, name, description, style, opts):
        self._edit_cancel.clear()
        progress, log = self._story_logger(name)
        slug = self._draw_character(name, description, style, opts, progress, log)
        self._emit("stCharacter", slug=slug, characters=self._story_characters())

    def _draw_character(self, name, description, style, opts, progress, log):
        root, profile = self._story_profile(opts)
        tmp = os.path.join(self._story_root(), "Characters", safe_name(name, fallback="character", limit=60), "sheet.jpg")
        progress("Drawing the character in Flow…", None)
        shots = os.path.join(facebook.DATA_DIR, "story_shots")
        with labs.Session(root, profile, shots, log, self._edit_cancel.is_set) as s:
            _, failed = s.flow_pictures([(story.character_prompt(description, style or story.DEFAULT_STYLE), tmp)],
                                        refs=[], ratio="16:9", hires=opts.get("hires", True))
        if failed:
            raise RuntimeError("Flow could not draw the character - try again or change the description.")
        slug = self._story_save_character(name, description, style, tmp)
        log("Character sheet saved")
        return slug

    def story_plan(self, script, slug, counter=True):
        if not story:
            return {"ok": False, "error": "Not available in this edition."}
        if len((script or "").split()) < 5:
            return {"ok": False, "error": "Write the script first (the narration, word for word)."}
        if not slug:
            return {"ok": False, "error": "Choose or make the main character first (step 1)."}
        args = (script.strip(), slug, bool(counter))
        if not self._run(self._story_plan_task, *args):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _story_plan_task(self, script, slug, counter):
        progress, log = self._story_logger("plan")
        _, char = self._story_character(slug)
        progress("Splitting the script into scenes…", None)
        key = gemini_keys()
        local = smartcut.DEFAULT_LLM if smartcut and smartcut.DEFAULT_LLM in (smartcut.ollama_models() or []) else ""
        scenes, engine_name = story.plan_scenes(script, char, key, local, counter, log)
        log(f"{len(scenes)} scenes planned with {engine_name}")
        self._emit("stScenes", scenes=scenes, engine=engine_name)

    def story_render(self, title, slug, scenes, opts):
        if not story:
            return {"ok": False, "error": "Not available in this edition."}
        title = (title or "").strip() or "Story"
        scenes = [s for s in (scenes or []) if (s.get("text") or "").strip()]
        if not scenes:
            return {"ok": False, "error": "Plan the scenes first (step 2)."}
        if not slug:
            return {"ok": False, "error": "Choose the main character first (step 1)."}
        opts = {**self.STORY_DEFAULTS, **(opts or {})}
        self.story_save(opts)
        if opts["music"] == "file" and not os.path.isfile(opts.get("musicFile") or ""):
            return {"ok": False, "error": "Choose the music file, or pick another music option."}
        try:
            self._story_profile(opts)
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        if not self._stq_add(title, slug, scenes, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def story_pick_music(self):
        picked = self._window.create_file_dialog(
            webview.FileDialog.OPEN, file_types=("Audio files (*.mp3;*.m4a;*.aac;*.wav;*.ogg;*.flac)", "All files (*.*)"))
        return {"ok": True, "path": picked[0]} if picked else {"ok": False, "cancelled": True}

    # ---------- story queue: the Chrome steps run one story at a time, each story's render overlaps the next
    # story's Chrome steps (renders also one at a time, so they don't fight over the CPU) ----------
    def _stq_add(self, title, slug, scenes, opts):
        with self._stq_lock:
            if not self._stq_worker and not self._stq_renders:  # the queue does not hold the app: other tasks go on
                self._stq_cancel.clear()
            self._stq_seq += 1
            self._stq.append({"id": self._stq_seq, "title": title, "slug": slug, "scenes": scenes, "opts": opts,
                              "state": "queued", "text": "Waiting…", "value": None, "path": "", "error": ""})
            start = not self._stq_worker
            self._stq_worker = True
        self._stq_emit(force=True)
        if start:
            threading.Thread(target=self._stq_work, daemon=True).start()
        return True

    def _stq_emit(self, force=False):
        now = time.monotonic()
        if not force and now - self._stq_last < 0.3:
            return
        self._stq_last = now
        with self._stq_lock:
            items = [{k: j[k] for k in ("id", "title", "state", "text", "value", "path", "error")} for j in self._stq]
            active = self._stq_worker or self._stq_renders > 0
        self._emit("stQueue", items=items, active=active)

    def _stq_job_logger(self, job):
        def progress(text, value=None):
            job["text"], job["value"] = text, value
            self._stq_emit()

        def log(message):
            self._log("info", "story", f"{job['title']}: {message}")
            self._emit("stLog", message=f"{job['title']}: {message}")
        return progress, log

    def _stq_failed(self, job, ex, stage):
        stopped = self._stq_cancel.is_set() or isinstance(ex, (labs.Cancelled, story.Cancelled))
        job["state"] = "stopped" if stopped else "failed"
        job["value"] = None
        job["text"] = f"Stopped during {stage}" if stopped else f"Failed during {stage}"
        job["error"] = "" if stopped else str(ex)[:300]
        if not stopped:
            self._log("error", "story", f"{job['title']}: {ex}", traceback.format_exc())
            self._emit("error", message=f"{job['title']}: {ex}")
        self._stq_emit(force=True)

    def _stq_work(self):
        while True:
            with self._stq_lock:
                job = next((j for j in self._stq if j["state"] == "queued"), None)
                if job is None or self._stq_cancel.is_set():
                    for j in self._stq:
                        if j["state"] == "queued":
                            j.update(state="stopped", text="Not started (queue stopped)")
                    self._stq_worker = False
                    break
                job["state"] = "chrome"
            progress, log = self._stq_job_logger(job)
            try:
                if not self._chrome_lock.acquire(blocking=False):
                    progress("Waiting for Chrome (another task is using it)…")
                    self._chrome_lock.acquire()
                try:
                    ctx = self._story_prepare(job["title"], job["slug"], job["scenes"], job["opts"], progress, log,
                                              self._stq_cancel.is_set)
                finally:
                    self._chrome_lock.release()
            except Exception as ex:  # noqa: BLE001 - this story stops, the next one goes on
                self._stq_failed(job, ex, "the pictures / voice / music")
                continue
            with self._stq_lock:
                job["state"], job["text"], job["value"] = "render", "Waiting to render…", None
                self._stq_renders += 1
            self._stq_emit(force=True)
            threading.Thread(target=self._stq_render, args=(job, ctx, progress, log), daemon=True).start()
        self._stq_idle()

    def _stq_render(self, job, ctx, progress, log):
        try:
            with self._stq_render_lock:
                job["state"] = "rendering"
                res = self._story_finish(ctx, progress, log, self._stq_cancel.is_set)
            job.update(state="done", text=f"Done · {res['duration']:.0f} s", value=1, path=res["path"])
            self._emit("stDone", path=res["path"], name=os.path.basename(res["path"]), duration=res["duration"],
                       folder=ctx["folder"], title=job["title"])
        except Exception as ex:  # noqa: BLE001
            self._stq_failed(job, ex, "the render")
        finally:
            with self._stq_lock:
                self._stq_renders -= 1
            self._stq_emit(force=True)
            self._stq_idle()

    def _stq_idle(self):
        with self._stq_lock:
            if self._stq_worker or self._stq_renders:
                return
        self._stq_emit(force=True)

    def story_stop(self):
        """Stop the story queue: the story in Chrome and the one rendering stop (their pictures are kept), the waiting
        ones are not started."""
        self._stq_cancel.set()
        return {"ok": True}

    def story_queue_remove(self, job_id):
        with self._stq_lock:
            self._stq = [j for j in self._stq if not (j["id"] == job_id and j["state"] in ("queued", "done", "failed", "stopped"))]
        self._stq_emit(force=True)
        return {"ok": True}

    def story_queue_retry(self, job_id):
        """Run a stopped / failed story again (what it already made is kept, it picks up where it stopped)."""
        with self._stq_lock:
            job = next((j for j in self._stq if j["id"] == job_id and j["state"] in ("failed", "stopped")), None)
            if job:
                self._stq.remove(job)
        if not job:
            return {"ok": False, "error": "This story is not stopped."}
        if not self._stq_add(job["title"], job["slug"], job["scenes"], job["opts"]):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def story_queue_state(self):
        with self._stq_lock:
            items = [{k: j[k] for k in ("id", "title", "state", "text", "value", "path", "error")} for j in self._stq]
            return {"ok": True, "items": items, "active": self._stq_worker or self._stq_renders > 0}

    # ---------- Stickman video: every frame drawn with code, the scenes picked from templates ----------
    STICK_DEFAULTS = {"profile": "", "voiceSource": "studio", "voiceFile": "", "voice": "Knox",
                      "voiceStyle": "Fast-paced, punchy TikTok storyteller: energetic, confident, short pauses only, "
                      "keeps the momentum, never slow or sleepy.", "music": "none",
                      "musicPrompt": "Instrumental only, no vocals. Light, playful background music for an animated "
                      "story video, building toward an emotional ending. Clean mix.", "musicFile": "",
                      "palette": "emerald", "captions": True, "length": "long", "pictures": "code", "character": "",
                      "motion": "simple", "captionPos": "bottom", "thumbnail": True, "paintStyle": "dark",
                      "flowAgent": True}

    # ---------- 2D-3D: WhatIf videos, flat cut-out cartoons drawn in SVG (whatif.py) ----------
    S3D_DEFAULTS = {"profile": "", "voice": "Mako", "voiceStyle": "Energetic, playful YouTube Shorts storyteller: "
                    "fast-paced and punchy, a little cheeky, short pauses only, keeps the momentum, never slow or sleepy.",
                    "music": "none", "musicPrompt": "Instrumental only, no vocals. Light, quirky background music for a "
                    "funny animated story short, plucky and curious, building a little toward a twist. Clean mix.",
                    "musicFile": "", "captions": True, "lang": "en"}

    def _s3d_root(self):
        return os.path.join(load_settings().get("dir") or DEFAULT_DIR, "2D-3D")

    def s3d_state(self):
        if not whatif:
            return {"ok": False, "error": "Not available in this edition."}
        s = load_settings()
        root = s.get("ttChromeRoot") or ""
        try:
            profiles = [{"dir": p["dir"], "name": p["name"]} for p in tiktok.list_profiles(root)] if root else []
        except (OSError, ValueError, tiktok.PostError):
            profiles = []
        return {"ok": True, "opts": {**self.S3D_DEFAULTS, **(s.get("s3d") or {})}, "profiles": profiles,
                "chromeRoot": bool(root)}

    def s3d_save(self, opts):
        save_setting("s3d", {**self.S3D_DEFAULTS, **{k: v for k, v in (opts or {}).items() if k in self.S3D_DEFAULTS}})
        return {"ok": True}

    def _s3d_logger(self):
        def progress(text, value=None):
            self._emit("s3Progress", text=text, value=value)

        def log(message):
            self._log("info", "2d3d", message)
            self._emit("s3Log", message=message)
        return progress, log

    def s3d_package(self, text):
        """A WhatIf script package pasted or opened in the 2D-3D tab (written by Claude: scenes and shots)."""
        if not whatif:
            return {"ok": False, "error": "Not available in this edition."}
        try:
            return {"ok": True, "package": whatif.load_package(text)}
        except ValueError as ex:
            return {"ok": False, "error": str(ex)}

    def s3d_open_package(self):
        picked = self._window.create_file_dialog(webview.FileDialog.OPEN, file_types=("Script package (*.json;*.txt)", "All files (*.*)"))
        if not picked:
            return {"ok": False, "cancelled": True}
        try:
            with open(picked[0], encoding="utf-8-sig") as f:
                return self.s3d_package(f.read())
        except OSError as ex:
            return {"ok": False, "error": str(ex)}

    def s3d_render(self, title, script, pkg, opts):
        if not whatif:
            return {"ok": False, "error": "Not available in this edition."}
        opts = {**self.S3D_DEFAULTS, **(opts or {})}
        if opts["lang"] not in ("en", "ja"):
            opts["lang"] = "en"
        self.s3d_save(opts)
        if not pkg or pkg.get("kind") != "whatif":
            return {"ok": False, "error": "Paste or open a script package first."}
        if opts["music"] == "file" and not os.path.isfile(opts.get("musicFile") or ""):
            return {"ok": False, "error": "Choose the music file, or pick another music option."}
        try:
            self._story_profile(opts)
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        if not self._run(self._s3d_render_task, (title or "").strip() or "2D-3D", script.strip(), pkg, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _s3d_render_task(self, title, script, pkg, opts):
        """AI Studio reads the script (Flow Music makes the music), Whisper times the words, every shot starts at
        its words, and the headless Chrome draws every frame."""
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set
        progress, log = self._s3d_logger()
        ffmpeg, ffprobe = self._tools()
        folder = os.path.join(self._s3d_root(), safe_name(title, fallback="2D-3D", limit=80))
        os.makedirs(folder, exist_ok=True)
        pj = os.path.join(folder, "project.json")
        try:
            with open(pj, encoding="utf-8") as f:
                old = json.load(f)
        except (OSError, ValueError):
            old = {}
        voice = os.path.join(folder, "voice.wav")
        edge = opts["voice"] in news.EDGE_VOICES
        need_voice = (not os.path.isfile(voice) or old.get("script") != script or old.get("voice") != opts["voice"]
                      or old.get("voiceStyle") != opts["voiceStyle"] or old.get("voiceRate") != opts["voiceRate"]
                      or old.get("voicePitch") != opts["voicePitch"])
        music = None
        if opts["music"] == "file":
            music = os.path.join(folder, "music" + os.path.splitext(opts["musicFile"])[1].lower())
            shutil.copyfile(opts["musicFile"], music)
        elif opts["music"] == "flow":
            music = os.path.join(folder, "music.wav")
        need_music = opts["music"] == "flow" and (not os.path.isfile(music) or old.get("musicPrompt") != opts["musicPrompt"])
        plates = os.path.join(folder, "plates")
        need_plates = bool(whatif.plates_missing(pkg, plates))
        if need_voice or need_music or need_plates:
            root, profile = self._story_profile(opts)
            with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as s:
                if need_voice:
                    chunks = story.narration_chunks([{"text": t} for t in story._sentences(script)])
                    parts = []
                    for k, text in enumerate(chunks):
                        progress(f"Narrating in AI Studio ({k + 1}/{len(chunks)})…", 0.02 + 0.2 * k / len(chunks))
                        parts.append(s.tts(text, os.path.join(folder, f"voice_part{k + 1}.wav"), opts["voice"], opts["voiceStyle"]))
                    story.join_audio(ffmpeg, parts, voice)
                    for part in parts:
                        os.remove(part)
                if need_music:
                    progress("Making the background music in Flow Music…", 0.25)
                    s.music(opts["musicPrompt"], music)
                if need_plates:
                    progress("Drawing the 3D sets in Flow…", 0.27)
                    left = whatif.draw_plates(s, pkg, plates, log)
                    if left:
                        raise RuntimeError("Flow could not draw these 3D sets: " + ", ".join(left) + ". Render again to retry.")
        pkg = dict(pkg, script=script)
        with open(pj, "w", encoding="utf-8") as f:
            json.dump({"title": title, "script": script, "voice": opts["voice"], "voiceStyle": opts["voiceStyle"],
                       "musicPrompt": opts["musicPrompt"], "package": pkg}, f, ensure_ascii=False, indent=1)
        progress("Timing the shots on the narration…", 0.3)
        _, words = self._stick_words(voice, log, opts["lang"])
        words = whatif.spell_words(words, script, opts["lang"])
        dst = editor.unique_output(folder, safe_name(title, fallback="2D-3D", limit=100))
        root, _ = self._story_profile(opts)
        duration = whatif.render(whatif.chrome_exe(root), ffmpeg, pkg, words, dst, voice, music=music,
                                 work=os.path.join(folder, "_work"), captions_on=opts["captions"],
                                 on_progress=lambda v: progress("Drawing the frames…", 0.35 + 0.65 * v),
                                 should_cancel=cancel, log=log, lang=opts["lang"], plates=plates)
        self._log("success", "2d3d", f"{title}: {duration:.0f} s video made", dst)
        self._notify("2D-3D video finished", f"{title} ({duration:.0f} s)")
        self._emit("s3Done", path=dst, name=os.path.basename(dst), duration=duration, title=title)

    # ---------- 3D: Toon3D videos, flat cartoon people in a 3D toon world (toon3d.py) ----------
    T3D_DEFAULTS = {"profile": "", "voice": "Mako", "voiceStyle": "Fast, tense investigative storyteller for a YouTube "
                    "Short: punchy, curious, short pauses only, keeps the momentum, never slow.",
                    "music": "none", "musicPrompt": "Instrumental only, no vocals. Tense, mysterious background music for "
                    "an animated documentary short, building toward a reveal. Clean mix.",
                    "musicFile": "", "captions": True, "lang": "en"}

    def _t3d_root(self):
        return os.path.join(load_settings().get("dir") or DEFAULT_DIR, "3D")

    def t3d_state(self):
        if not toon3d:
            return {"ok": False, "error": "Not available in this edition."}
        s = load_settings()
        root = s.get("ttChromeRoot") or ""
        try:
            profiles = [{"dir": p["dir"], "name": p["name"]} for p in tiktok.list_profiles(root)] if root else []
        except (OSError, ValueError, tiktok.PostError):
            profiles = []
        return {"ok": True, "opts": {**self.T3D_DEFAULTS, **(s.get("t3d") or {})}, "profiles": profiles,
                "chromeRoot": bool(root)}

    def t3d_save(self, opts):
        save_setting("t3d", {**self.T3D_DEFAULTS, **{k: v for k, v in (opts or {}).items() if k in self.T3D_DEFAULTS}})
        return {"ok": True}

    def t3d_package(self, text):
        """A 3D script package pasted or opened in the 3D tab (made by Claude: the narration and the story's page)."""
        if not toon3d:
            return {"ok": False, "error": "Not available in this edition."}
        try:
            pkg = toon3d.load_package(text)
        except ValueError as ex:
            return {"ok": False, "error": str(ex)}
        self._t3d_pkg = pkg   # the page code (over a megabyte) stays here; the tab gets the rest
        return {"ok": True, "package": {k: v for k, v in pkg.items() if k != "code"}}

    def t3d_open_package(self):
        picked = self._window.create_file_dialog(webview.FileDialog.OPEN, file_types=("3D script package (*.json)", "All files (*.*)"))
        if not picked:
            return {"ok": False, "cancelled": True}
        try:
            with open(picked[0], encoding="utf-8-sig") as f:
                return self.t3d_package(f.read())
        except OSError as ex:
            return {"ok": False, "error": str(ex)}

    def t3d_render(self, title, script, opts):
        if not toon3d:
            return {"ok": False, "error": "Not available in this edition."}
        opts = {**self.T3D_DEFAULTS, **(opts or {})}
        if opts["lang"] not in ("en", "ja"):
            opts["lang"] = "en"
        self.t3d_save(opts)
        pkg = getattr(self, "_t3d_pkg", None)
        if not pkg:
            return {"ok": False, "error": "Paste or open a 3D script package first."}
        if opts["music"] == "file" and not os.path.isfile(opts.get("musicFile") or ""):
            return {"ok": False, "error": "Choose the music file, or pick another music option."}
        try:
            self._story_profile(opts)
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        if not self._run(self._t3d_render_task, (title or "").strip() or "3D", script.strip(), pkg, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _t3d_render_task(self, title, script, pkg, opts):
        """AI Studio reads the script (Flow Music makes the music), Whisper times the words, the story's page times
        its shots on them and the headless Chrome draws every frame on the GPU."""
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set

        def progress(text, value=None):
            self._emit("t3Progress", text=text, value=value)

        def log(message):
            self._log("info", "3d", message)
            self._emit("t3Log", message=message)
        ffmpeg, _ffprobe = self._tools()
        folder = os.path.join(self._t3d_root(), safe_name(title, fallback="3D", limit=80))
        os.makedirs(folder, exist_ok=True)
        pj = os.path.join(folder, "project.json")
        try:
            with open(pj, encoding="utf-8") as f:
                old = json.load(f)
        except (OSError, ValueError):
            old = {}
        voice = os.path.join(folder, "voice.wav")
        need_voice = (not os.path.isfile(voice) or old.get("script") != script or old.get("voice") != opts["voice"]
                      or old.get("voiceStyle") != opts["voiceStyle"])
        music = None
        if opts["music"] == "file":
            music = os.path.join(folder, "music" + os.path.splitext(opts["musicFile"])[1].lower())
            shutil.copyfile(opts["musicFile"], music)
        elif opts["music"] == "flow":
            music = os.path.join(folder, "music.wav")
        need_music = opts["music"] == "flow" and (not os.path.isfile(music) or old.get("musicPrompt") != opts["musicPrompt"])
        def make(need_voice, need_music):
            if need_voice and edge:
                progress(f"Narrating with the Edge voice {opts['voice']}…", 0.05)
                news.edge_voice(ffmpeg, " ".join(story._sentences(script)), voice, opts["voice"], opts["voiceRate"],
                                opts["voicePitch"], log, cancel)
                need_voice = False
            if not (need_voice or need_music):
                return
            root, profile = self._story_profile(opts)
            with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as s:
                if need_voice:
                    chunks = story.narration_chunks([{"text": t} for t in story._sentences(script)])
                    parts = []
                    for k, text in enumerate(chunks):
                        progress(f"Narrating in AI Studio ({k + 1}/{len(chunks)})…", 0.02 + 0.2 * k / len(chunks))
                        parts.append(s.tts(text, os.path.join(folder, f"voice_part{k + 1}.wav"), opts["voice"], opts["voiceStyle"]))
                    story.join_audio(ffmpeg, parts, voice)
                    for part in parts:
                        os.remove(part)
                if need_music:
                    progress("Making the background music in Flow Music…", 0.25)
                    s.music(opts["musicPrompt"], music)
        if need_voice or need_music:
            make(need_voice, need_music)
        with open(pj, "w", encoding="utf-8") as f:
            json.dump({"title": title, "script": script, "voice": opts["voice"], "voiceStyle": opts["voiceStyle"],
                       "musicPrompt": opts["musicPrompt"]}, f, ensure_ascii=False, indent=1)
        for attempt in range(3):   # a narration read wrong (a part twice, skipped, a long stop) is read again
            progress("Timing the shots on the narration…", 0.3)
            _, heard = self._stick_words(voice, log, opts["lang"])
            words = whatif.spell_words(heard, script, opts["lang"])
            problem = toon3d.voice_problem(heard, words, script, opts["lang"])
            if not problem:
                break
            if attempt == 2:
                raise RuntimeError(f"The narration came out wrong three times ({problem}). Try another voice or reading style.")
            log(f"The narration is not usable: {problem}. Reading it again.")
            make(True, False)
        dst = editor.unique_output(folder, safe_name(title, fallback="3D", limit=100))
        root, _ = self._story_profile(opts)
        duration = toon3d.render(whatif.chrome_exe(root), ffmpeg, pkg, words, dst, voice, music=music,
                                 work=os.path.join(folder, "_work"), captions_on=opts["captions"],
                                 on_progress=lambda v: progress("Drawing the frames…", 0.35 + 0.65 * v),
                                 should_cancel=cancel, log=log, lang=opts["lang"])
        self._log("success", "3d", f"{title}: {duration:.0f} s video made", dst)
        self._notify("3D video finished", f"{title} ({duration:.0f} s)")
        self._emit("t3Done", path=dst, name=os.path.basename(dst), duration=duration, title=title)

    # ---------- Roblox: blocky "In this town..." stories in a 3D town (roblox.py) ----------
    RBX_DEFAULTS = {"profile": "", "voice": "Mako", "voiceStyle": "Fast, playful storyteller for a viral 'In this town' "
                    "cartoon short: upbeat and punchy, a little dramatic on the twist, short pauses only, never slow.",
                    "music": "none", "musicPrompt": "Instrumental only, no vocals. Playful, quirky background music for a "
                    "blocky cartoon short, light pizzicato and soft drums, building toward the twist. Clean mix.",
                    "musicFile": "", "captions": True, "lang": "en"}

    def _rbx_root(self):
        return os.path.join(load_settings().get("dir") or DEFAULT_DIR, "Roblox")

    def rbx_state(self):
        if not roblox:
            return {"ok": False, "error": "Not available in this edition."}
        s = load_settings()
        root = s.get("ttChromeRoot") or ""
        try:
            profiles = [{"dir": p["dir"], "name": p["name"]} for p in tiktok.list_profiles(root)] if root else []
        except (OSError, ValueError, tiktok.PostError):
            profiles = []
        return {"ok": True, "opts": {**self.RBX_DEFAULTS, **(s.get("rbx") or {})}, "profiles": profiles,
                "chromeRoot": bool(root)}

    def rbx_save(self, opts):
        save_setting("rbx", {**self.RBX_DEFAULTS, **{k: v for k, v in (opts or {}).items() if k in self.RBX_DEFAULTS}})
        return {"ok": True}

    def rbx_package(self, text):
        """A Roblox script package pasted or opened in the Roblox tab (written by Claude: narration, cast, shots)."""
        if not roblox:
            return {"ok": False, "error": "Not available in this edition."}
        try:
            pkg = roblox.load_package(text)
        except ValueError as ex:
            return {"ok": False, "error": str(ex)}
        self._rbx_pkg = pkg
        return {"ok": True, "package": {"title": pkg["title"], "script": pkg["script"], "voice": pkg.get("voice"),
                                        "voiceStyle": pkg.get("voiceStyle"), "musicPrompt": pkg.get("musicPrompt"),
                                        "lang": pkg["lang"], "time": pkg["time"], "cast": list(pkg["cast"]),
                                        "shots": roblox.shot_rows(pkg)}}

    def rbx_open_package(self):
        picked = self._window.create_file_dialog(webview.FileDialog.OPEN, file_types=("Roblox script package (*.json)", "All files (*.*)"))
        if not picked:
            return {"ok": False, "cancelled": True}
        try:
            with open(picked[0], encoding="utf-8-sig") as f:
                return self.rbx_package(f.read())
        except OSError as ex:
            return {"ok": False, "error": str(ex)}

    def rbx_render(self, title, script, opts):
        if not roblox:
            return {"ok": False, "error": "Not available in this edition."}
        opts = {**self.RBX_DEFAULTS, **(opts or {})}
        if opts["lang"] not in ("en", "ja"):
            opts["lang"] = "en"
        self.rbx_save(opts)
        pkg = getattr(self, "_rbx_pkg", None)
        if not pkg:
            return {"ok": False, "error": "Paste or open a Roblox script package first."}
        if opts["music"] == "file" and not os.path.isfile(opts.get("musicFile") or ""):
            return {"ok": False, "error": "Choose the music file, or pick another music option."}
        try:
            self._story_profile(opts)
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        pkg = {**pkg, "script": script.strip() or pkg["script"]}
        if not self._run(self._rbx_render_task, (title or "").strip() or "Roblox", pkg["script"], pkg, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _rbx_render_task(self, title, script, pkg, opts):
        """AI Studio reads the script (Flow Music makes the music), Whisper times the words, each shot starts on its
        cue words and the headless Chrome draws every frame of the blocky town on the GPU."""
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set

        def progress(text, value=None):
            self._emit("rbProgress", text=text, value=value)

        def log(message):
            self._log("info", "roblox", message)
            self._emit("rbLog", message=message)
        ffmpeg, _ffprobe = self._tools()
        folder = os.path.join(self._rbx_root(), safe_name(title, fallback="Roblox", limit=80))
        os.makedirs(folder, exist_ok=True)
        pj = os.path.join(folder, "project.json")
        try:
            with open(pj, encoding="utf-8") as f:
                old = json.load(f)
        except (OSError, ValueError):
            old = {}
        voice = os.path.join(folder, "voice.wav")
        need_voice = (not os.path.isfile(voice) or old.get("script") != script or old.get("voice") != opts["voice"]
                      or old.get("voiceStyle") != opts["voiceStyle"])
        music = None
        if opts["music"] == "file":
            music = os.path.join(folder, "music" + os.path.splitext(opts["musicFile"])[1].lower())
            shutil.copyfile(opts["musicFile"], music)
        elif opts["music"] == "flow":
            music = os.path.join(folder, "music.wav")
        need_music = opts["music"] == "flow" and (not os.path.isfile(music) or old.get("musicPrompt") != opts["musicPrompt"])

        def make(need_voice, need_music):
            root, profile = self._story_profile(opts)
            with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as s:
                if need_voice:
                    chunks = story.narration_chunks([{"text": t} for t in story._sentences(script)])
                    parts = []
                    for k, text in enumerate(chunks):
                        progress(f"Narrating in AI Studio ({k + 1}/{len(chunks)})…", 0.02 + 0.2 * k / len(chunks))
                        parts.append(s.tts(text, os.path.join(folder, f"voice_part{k + 1}.wav"), opts["voice"], opts["voiceStyle"]))
                    story.join_audio(ffmpeg, parts, voice)
                    for part in parts:
                        os.remove(part)
                if need_music:
                    progress("Making the background music in Flow Music…", 0.25)
                    s.music(opts["musicPrompt"], music)
        if need_voice or need_music:
            make(need_voice, need_music)
        with open(pj, "w", encoding="utf-8") as f:
            json.dump({"title": title, "script": script, "voice": opts["voice"], "voiceStyle": opts["voiceStyle"],
                       "musicPrompt": opts["musicPrompt"]}, f, ensure_ascii=False, indent=1)
        for attempt in range(3):   # a narration read wrong (a part twice, skipped, a long stop) is read again
            progress("Timing the shots on the narration…", 0.3)
            _, heard = self._stick_words(voice, log, opts["lang"])
            words = whatif.spell_words(heard, script, opts["lang"])
            problem = roblox.voice_problem(heard, words, script, opts["lang"])
            if not problem:
                break
            if attempt == 2:
                raise RuntimeError(f"The narration came out wrong three times ({problem}). Try another voice or reading style.")
            log(f"The narration is not usable: {problem}. Reading it again.")
            make(True, False)
        dst = editor.unique_output(folder, safe_name(title, fallback="Roblox", limit=100))
        root, _ = self._story_profile(opts)
        duration = roblox.render(whatif.chrome_exe(root), ffmpeg, pkg, words, dst, voice, music=music,
                                 work=os.path.join(folder, "_work"), captions_on=opts["captions"],
                                 on_progress=lambda v: progress("Drawing the frames…", 0.35 + 0.65 * v),
                                 should_cancel=cancel, log=log, lang=opts["lang"])
        self._log("success", "roblox", f"{title}: {duration:.0f} s video made", dst)
        self._notify("Roblox video finished", f"{title} ({duration:.0f} s)")
        self._emit("rbDone", path=dst, name=os.path.basename(dst), duration=duration, title=title)

    # ---------- News: a true, odd story about a real person, real pictures + meme clips (news.py) ----------
    NEWS_DEFAULTS = {"profile": "", "voice": "NamMinh", "voiceRate": "+20%", "voicePitch": "-4Hz", "voiceStyle": "Giọng kể chuyện tin tức hài hước trên TikTok: nhanh, "
                     "rõ chữ, hơi châm biếm, nhấn vào chi tiết bất ngờ, ngắt nghỉ thật ngắn, không bao giờ chậm.",
                     "music": "none", "musicPrompt": "Instrumental only, no vocals. Light, quirky comedic background music "
                     "for a funny news short, pizzicato and soft percussion. Clean mix.", "musicFile": "",
                     "watermark": ""}

    def _news_root(self):
        return os.path.join(load_settings().get("dir") or DEFAULT_DIR, "News")

    def news_state(self):
        if not news:
            return {"ok": False, "error": "Not available in this edition."}
        s = load_settings()
        root = s.get("ttChromeRoot") or ""
        try:
            profiles = [{"dir": p["dir"], "name": p["name"]} for p in tiktok.list_profiles(root)] if root else []
        except (OSError, ValueError, tiktok.PostError):
            profiles = []
        return {"ok": True, "opts": {**self.NEWS_DEFAULTS, **(s.get("news") or {})}, "profiles": profiles,
                "chromeRoot": bool(root)}

    def news_save(self, opts):
        save_setting("news", {**self.NEWS_DEFAULTS, **{k: v for k, v in (opts or {}).items() if k in self.NEWS_DEFAULTS}})
        return {"ok": True}

    def news_package(self, text):
        """A News package pasted or opened in the News tab (written by Claude: narration, layout texts, shots)."""
        if not news:
            return {"ok": False, "error": "Not available in this edition."}
        try:
            pkg = news.load_package(text)
        except ValueError as ex:
            return {"ok": False, "error": str(ex)}
        self._news_pkg = pkg
        return {"ok": True, "package": {"title": pkg["title"], "script": pkg["script"], "voice": pkg.get("voice"),
                                        "voiceStyle": pkg.get("voiceStyle"), "musicPrompt": pkg.get("musicPrompt"),
                                        "watermark": pkg["watermark"], "headline": pkg["headline"],
                                        "shots": news.shot_rows(pkg)}}

    def news_open_package(self):
        picked = self._window.create_file_dialog(webview.FileDialog.OPEN, file_types=("News package (*.json)", "All files (*.*)"))
        if not picked:
            return {"ok": False, "cancelled": True}
        try:
            with open(picked[0], encoding="utf-8-sig") as f:
                return self.news_package(f.read())
        except OSError as ex:
            return {"ok": False, "error": str(ex)}

    def news_render(self, title, script, opts):
        if not news:
            return {"ok": False, "error": "Not available in this edition."}
        opts = {**self.NEWS_DEFAULTS, **(opts or {})}
        self.news_save(opts)
        pkg = getattr(self, "_news_pkg", None)
        if not pkg:
            return {"ok": False, "error": "Paste or open a News package first."}
        if opts["music"] == "file" and not os.path.isfile(opts.get("musicFile") or ""):
            return {"ok": False, "error": "Choose the music file, or pick another music option."}
        try:
            if opts["voice"] not in news.EDGE_VOICES or opts["music"] == "flow":
                self._story_profile(opts)
            elif not load_settings().get("ttChromeRoot"):
                raise RuntimeError("Choose the Google Chrome Portable folder in the Settings tab first.")
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        pkg = {**pkg, "script": script.strip() or pkg["script"], "watermark": opts["watermark"].strip() or pkg["watermark"]}
        if not self._run(self._news_render_task, (title or "").strip() or pkg["title"], pkg["script"], pkg, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _news_render_task(self, title, script, pkg, opts):
        """AI Studio reads the script (Flow Music makes the music), Whisper times the words, each shot starts on its
        cue words; ffmpeg builds the card's pictures and Chrome draws the texts."""
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set
        lang = pkg.get("lang", "vi")

        def progress(text, value=None):
            self._emit("nwProgress", text=text, value=value)

        def log(message):
            self._log("info", "news", message)
            self._emit("nwLog", message=message)
        ffmpeg, _ffprobe = self._tools()
        folder = os.path.join(self._news_root(), safe_name(title, fallback="News", limit=80))
        os.makedirs(folder, exist_ok=True)
        pj = os.path.join(folder, "project.json")
        try:
            with open(pj, encoding="utf-8") as f:
                old = json.load(f)
        except (OSError, ValueError):
            old = {}
        voice = os.path.join(folder, "voice.wav")
        need_voice = (not os.path.isfile(voice) or old.get("script") != script or old.get("voice") != opts["voice"]
                      or old.get("voiceStyle") != opts["voiceStyle"])
        music = None
        if opts["music"] == "file":
            music = os.path.join(folder, "music" + os.path.splitext(opts["musicFile"])[1].lower())
            shutil.copyfile(opts["musicFile"], music)
        elif opts["music"] == "flow":
            music = os.path.join(folder, "music.wav")
        need_music = opts["music"] == "flow" and (not os.path.isfile(music) or old.get("musicPrompt") != opts["musicPrompt"])

        def make(need_voice, need_music):
            root, profile = self._story_profile(opts)
            with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as s:
                if need_voice:
                    chunks = story.narration_chunks([{"text": t} for t in story._sentences(script)])
                    parts = []
                    for k, text in enumerate(chunks):
                        progress(f"Narrating in AI Studio ({k + 1}/{len(chunks)})…", 0.02 + 0.2 * k / len(chunks))
                        parts.append(s.tts(text, os.path.join(folder, f"voice_part{k + 1}.wav"), opts["voice"], opts["voiceStyle"]))
                    story.join_audio(ffmpeg, parts, voice)
                    for part in parts:
                        os.remove(part)
                if need_music:
                    progress("Making the background music in Flow Music…", 0.25)
                    s.music(opts["musicPrompt"], music)
        if need_voice or need_music:
            make(need_voice, need_music)
        with open(pj, "w", encoding="utf-8") as f:
            json.dump({"title": title, "script": script, "voice": opts["voice"], "voiceStyle": opts["voiceStyle"],
                       "voiceRate": opts["voiceRate"], "voicePitch": opts["voicePitch"],
                       "musicPrompt": opts["musicPrompt"]}, f, ensure_ascii=False, indent=1)
        for attempt in range(3):   # a narration read wrong (a part twice, skipped, a long stop) is read again
            progress("Timing the shots on the narration…", 0.3)
            _, heard = self._stick_words(voice, log, lang)
            words = whatif.spell_words(heard, script, lang)
            problem = news.voice_problem(heard, words, script, lang)
            if not problem:
                break
            if attempt == 2:
                raise RuntimeError(f"The narration came out wrong three times ({problem}). Try another voice or reading style.")
            log(f"The narration is not usable: {problem}. Reading it again.")
            make(True, False)
        dst = editor.unique_output(folder, safe_name(title, fallback="News", limit=100))
        root = load_settings().get("ttChromeRoot") or ""
        duration = news.render(whatif.chrome_exe(root), ffmpeg, pkg, words, dst, voice, music=music,
                               work=os.path.join(folder, "_work"),
                               on_progress=lambda v: progress("Making the video…", 0.35 + 0.65 * v),
                               should_cancel=cancel, log=log)
        self._log("success", "news", f"{title}: {duration:.0f} s video made", dst)
        self._notify("News video finished", f"{title} ({duration:.0f} s)")
        self._emit("nwDone", path=dst, name=os.path.basename(dst), duration=duration, title=title)

    # ---------- Military: documentary videos from public-domain archive films (military.py) ----------
    MIL_DEFAULTS = {"voice": "Christopher (US, deep)", "rate": "+0%", "pitch": "+0Hz", "music": "none", "musicFile": "",
                    "musicVolume": 0.12, "bw": True, "look": True, "subs": True, "watermark": ""}

    def _mil_root(self):
        return os.path.join(load_settings().get("dir") or DEFAULT_DIR, "Military")

    def _mil_cache(self):
        return os.path.join(self._mil_root(), "_archive")

    @staticmethod
    def _mil_load(folder):
        try:
            with open(os.path.join(folder, "project.json"), encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return {}

    @staticmethod
    def _mil_write(folder, proj):
        tmp = os.path.join(folder, "project.json.tmp")
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(proj, f, ensure_ascii=False, indent=1)
        os.replace(tmp, os.path.join(folder, "project.json"))

    @staticmethod
    def _mil_pick_view(p):
        if not p:
            return None
        if p.get("src") == "file":
            return {"thumb": military.thumb_url(p["path"], 240), "label": os.path.basename(p["path"]), "url": ""}
        t = int(p.get("t") or 0)
        return {"thumb": military.thumb_url(p.get("thumb")), "label": f"{p.get('title') or p['id']} ({p.get('year') or '?'}) "
                f"· {t // 60}:{t % 60:02d}", "url": f"https://archive.org/details/{p['id']}?start={t}"}

    def _mil_shot_view(self, i, s):
        return {"i": i, "t0": s["t0"], "t1": s["t1"], "text": s["text"], "query": s["query"], "split": s.get("split"),
                "pick": self._mil_pick_view(s.get("pick")), "pick2": self._mil_pick_view(s.get("pick2"))}

    def _mil_view(self, folder, proj):
        video = proj.get("video") or ""
        return {"folder": folder, "title": proj.get("title", ""), "script": proj.get("script", ""),
                "shots": [self._mil_shot_view(i, s) for i, s in enumerate(proj.get("shots") or [])],
                "video": video if video and os.path.isfile(video) else ""}

    def _mil_projects(self):
        root = self._mil_root()
        out = []
        for d in os.listdir(root) if os.path.isdir(root) else []:
            pj = os.path.join(root, d, "project.json")
            if not d.startswith("_") and os.path.isfile(pj):
                out.append((os.path.getmtime(pj), {"folder": os.path.join(root, d), "title": d}))
        return [p for _, p in sorted(out, key=lambda x: -x[0])[:40]]

    def mil_state(self):
        if not military:
            return {"ok": False, "error": "Not available in this edition."}
        s = load_settings()
        last = s.get("milLast") or ""
        proj = self._mil_load(last) if last else {}
        return {"ok": True, "opts": {**self.MIL_DEFAULTS, **(s.get("mil") or {})}, "voices": list(military.VOICES),
                "projects": self._mil_projects(), "project": self._mil_view(last, proj) if proj.get("shots") else None}

    def mil_save(self, opts):
        save_setting("mil", {**self.MIL_DEFAULTS, **{k: v for k, v in (opts or {}).items() if k in self.MIL_DEFAULTS}})
        return {"ok": True}

    def mil_open(self, folder):
        proj = self._mil_load(folder or "")
        if not proj.get("shots"):
            return {"ok": False, "error": "That project has no plan yet."}
        save_setting("milLast", folder)
        return {"ok": True, "project": self._mil_view(folder, proj)}

    def mil_script_prompt(self, topic, words=450):
        if not military:
            return {"ok": False, "error": "Not available in this edition."}
        return {"ok": True, "prompt": military.SCRIPT_PROMPT.format(topic=(topic or "").strip() or "<your topic>",
                                                                  words=int(words or 450))}

    def mil_plan(self, title, script, opts):
        if not military:
            return {"ok": False, "error": "Not available in this edition."}
        title = (title or "").strip()
        if not title:
            return {"ok": False, "error": "Give the video a title first."}
        try:
            military.parse(script)
        except ValueError as ex:
            return {"ok": False, "error": str(ex)}
        opts = {**self.MIL_DEFAULTS, **(opts or {})}
        self.mil_save(opts)
        if not self._run(self._mil_plan_task, title, script, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _mil_logger(self):
        def progress(text, value=None):
            self._emit("mlProgress", text=text, value=value)

        def log(message):
            self._log("info", "military", message)
            self._emit("mlLog", message=message)
        return progress, log

    def _mil_pool(self, proj, query, log):
        pools = proj.setdefault("pools", {})
        if not pools.get(query):
            ffmpeg, _ = self._tools()
            pools[query] = military.pool(ffmpeg, self._mil_cache(), query, log)
        return pools[query]

    @staticmethod
    def _mil_used(proj):
        return {(p["id"], round(p["t"], 1)) for s in proj.get("shots") or [] for p in (s.get("pick"), s.get("pick2"))
                if p and p.get("src") == "archive"}

    def _mil_plan_task(self, title, script, opts):
        """Edge reads the script (its word timings come with it), the shots are cut on the sentences and each one
        gets a moment of an archive film; a shot planned before with the same words keeps its footage."""
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set
        progress, log = self._mil_logger()
        ffmpeg, _ = self._tools()
        folder = os.path.join(self._mil_root(), safe_name(title, fallback="Military", limit=80))
        os.makedirs(folder, exist_ok=True)
        old = self._mil_load(folder)
        spoken, tags = military.parse(script)
        key = military.voice_key(spoken, opts["voice"], opts["rate"], opts["pitch"])
        voice = os.path.join(folder, "voice.wav")
        if old.get("voiceKey") == key and old.get("words") and os.path.isfile(voice):
            words = old["words"]
        else:
            progress("Reading the script (Edge voice)…", None)
            words = military.narrate(ffmpeg, spoken, voice, opts["voice"], opts["rate"], opts["pitch"], log, cancel)
        first = next((", ".join(a for a in args if a) for kind, args, _ in tags if kind == "footage"), "")
        shots = military.plan_shots(words, tags, first or re.sub(r"[^\w\s-]", " ", title.split(":")[0]).strip())
        log(f"{len(shots)} shots over {shots[-1]['t1']:.0f} s")
        kept = {(s["query"], s["text"], bool(s.get("split"))): s for s in old.get("shots") or []}
        proj = {"title": title, "script": script, "voiceKey": key, "words": words, "tags": tags, "shots": shots,
                "pools": old.get("pools") or {}, "video": old.get("video") or ""}
        for s in shots:
            k = kept.get((s["query"], s["text"], bool(s.get("split"))))
            if k and not s.get("pin"):
                s["pick"], s["pick2"] = k.get("pick"), k.get("pick2")
        queries = list(dict.fromkeys(s["query"] for s in shots if not s.get("pick")))
        for n, q in enumerate(queries):
            if cancel():
                raise RuntimeError("Stopped.")
            progress(f"Looking for footage on archive.org ({n + 1}/{len(queries)}): {q}", 0.1 + 0.85 * n / max(1, len(queries)))
            self._mil_pool(proj, q, log)
        used = self._mil_used(proj)
        for s in shots:
            if s.get("pin") and not s.get("pick"):
                try:
                    s["pick"] = military.pin(ffmpeg, self._mil_cache(), s["pin"]["id"], s["pin"]["t"])
                    used.add((s["pick"]["id"], round(s["pick"]["t"], 1)))
                except Exception as ex:  # noqa: BLE001 - a wrong id: the shot gets footage like the others
                    log(f"[clip: {s['pin']['id']}] could not be read ({type(ex).__name__}) - picking footage instead")
            for which in (["pick", "pick2"] if s.get("split") else ["pick"]):
                if not s.get(which):
                    c = next((c for c in proj["pools"].get(s["query"]) or [] if (c["id"], round(c["t"], 1)) not in used), None)
                    if c:
                        s[which] = c
                        used.add((c["id"], round(c["t"], 1)))
        # the real frames of the picks (archive.org's previews can be seconds off); a bad one gets the next moment
        for rnd in range(4):
            todo = [(s, w) for s in shots for w in ("pick", "pick2") if s.get(w) and not s[w].get("real")
                    and s[w].get("src") == "archive"]
            if not todo:
                break
            progress(f"Checking the footage of {len(todo)} shots…", 0.95)
            with concurrent.futures.ThreadPoolExecutor(8) as ex:
                oks = list(ex.map(lambda sw: military.verify(ffmpeg, self._mil_cache(), sw[0][sw[1]]), todo))
            for (s, w), ok in zip(todo, oks):
                if not ok:
                    c = next((c for c in proj["pools"].get(s["query"]) or [] if (c["id"], round(c["t"], 1)) not in used), None)
                    s[w] = c
                    if c:
                        used.add((c["id"], round(c["t"], 1)))
        missing = sum(1 for s in shots if not s.get("pick") or (s.get("split") and not s.get("pick2")))
        self._mil_write(folder, proj)
        save_setting("milLast", folder)
        if missing:
            log(f"{missing} shots found no footage: change their search or use My file")
        self._emit("mlPlan", project=self._mil_view(folder, proj))

    def _mil_shot(self, folder, index):
        proj = self._mil_load(folder or "")
        shots = proj.get("shots") or []
        if not 0 <= index < len(shots):
            raise ValueError("Plan the video first.")
        return proj, shots[index]

    def mil_another(self, folder, index, which="pick", query=None):
        """The shot's next unused moment (in its search, or a new search)."""
        try:
            proj, s = self._mil_shot(folder, int(index))
            if query is not None and query.strip():
                s["query"] = query.strip()
            pool = self._mil_pool(proj, s["query"], lambda m: self._log("info", "military", m))
            if not pool:
                return {"ok": False, "error": f"Nothing found on archive.org for “{s['query']}” - try other words."}
            used = self._mil_used(proj)
            cur = s.get(which) or {}
            at = next((k for k, c in enumerate(pool) if c["id"] == cur.get("id") and round(c["t"], 1) == round(cur.get("t", -1), 1)), -1)
            order = pool[at + 1:] + pool[:at + 1]
            ffmpeg, _ = self._tools()
            c = next((c for c in order if (c["id"], round(c["t"], 1)) not in used
                      and military.verify(ffmpeg, self._mil_cache(), c)), None)
            if not c:
                return {"ok": False, "error": "Every moment of this search is used - search other words."}
            s[which] = c
            self._mil_write(folder, proj)
            return {"ok": True, "shot": self._mil_shot_view(int(index), s)}
        except (ValueError, OSError) as ex:
            return {"ok": False, "error": str(ex)}

    def mil_file(self, folder, index, which="pick"):
        picked = self._window.create_file_dialog(webview.FileDialog.OPEN, file_types=(
            "Video or picture (*.mp4;*.mov;*.mkv;*.webm;*.m4v;*.jpg;*.jpeg;*.png;*.webp)", "All files (*.*)"))
        if not picked:
            return {"ok": False, "cancelled": True}
        try:
            proj, s = self._mil_shot(folder, int(index))
        except ValueError as ex:
            return {"ok": False, "error": str(ex)}
        s[which] = {"src": "file", "path": picked[0], "ss": 0}
        self._mil_write(folder, proj)
        return {"ok": True, "shot": self._mil_shot_view(int(index), s)}

    def mil_render(self, folder, opts):
        if not military:
            return {"ok": False, "error": "Not available in this edition."}
        opts = {**self.MIL_DEFAULTS, **(opts or {})}
        self.mil_save(opts)
        proj = self._mil_load(folder or "")
        if not proj.get("shots"):
            return {"ok": False, "error": "Plan the video first."}
        if military.voice_key(military.parse(proj["script"])[0], opts["voice"], opts["rate"], opts["pitch"]) != proj.get("voiceKey"):
            return {"ok": False, "error": "The voice settings changed since the plan - press 1 · Plan again first."}
        if opts["music"] == "file" and not os.path.isfile(opts.get("musicFile") or ""):
            return {"ok": False, "error": "Choose the music file, or pick None."}
        if not self._run(self._mil_render_task, folder, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _mil_render_task(self, folder, opts):
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set
        progress, log = self._mil_logger()
        ffmpeg, _ = self._tools()
        proj = self._mil_load(folder)
        title = proj["title"]
        music = opts["musicFile"] if opts["music"] == "file" else None
        dst = editor.unique_output(folder, safe_name(title, fallback="Military", limit=100))
        root = load_settings().get("ttChromeRoot") or ""
        try:
            duration = military.render(whatif.chrome_exe(root), ffmpeg, self._mil_cache(), proj,
                                       os.path.join(folder, "voice.wav"), dst, opts, music=music,
                                       work=os.path.join(folder, "_work"),
                                       on_progress=lambda v: progress("Making the video…", v),
                                       should_cancel=cancel, log=log)
        except military.Cancelled:
            raise RuntimeError("Stopped.") from None
        proj["video"] = dst
        self._mil_write(folder, proj)
        self._log("success", "military", f"{title}: {duration:.0f} s video made", dst)
        self._notify("Military video finished", f"{title} ({duration:.0f} s)")
        self._emit("mlDone", path=dst, name=os.path.basename(dst), duration=duration, title=title)

    # ---------- Affiliate: TikTok Shop product -> POV review video (affiliate.py, Flow Veo 3.1 Lite) ----------
    AFF_DEFAULTS = {"profile": "", "voiceMode": "google", "voice": "Autonoe", "style": "model", "modelPhoto": "",
                    "voiceStyle": "Giọng nữ trẻ người Việt đang quay video review sản phẩm trên TikTok: vui tươi, hào hứng, "
                                  "tự nhiên như nói chuyện với bạn, nhịp nhanh, ngắt nghỉ ngắn."}
    AFF_MODEL, AFF_CREDITS = "Veo 3.1 - Lite", 10

    def _aff_root(self):
        return os.path.join(load_settings().get("dir") or DEFAULT_DIR, "Affiliate")

    def _aff_load(self, folder):
        try:
            with open(os.path.join(folder, "project.json"), encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return {}

    def _aff_view(self, folder):
        """What the tab shows of a product's folder: the product, its photos, the script and the clips made so far."""
        proj = self._aff_load(folder)
        product = proj["product"]
        clips = [os.path.join(folder, f"clip{k + 1}.mp4") for k in range(len(proj["scenes"]))]
        anchor = os.path.join(folder, "anchor.jpg")
        return {"folder": folder, "product": {k: v for k, v in product.items() if k != "images"},
                "images": [{"path": i["path"], "label": i["label"], "thumb": affiliate.thumb(i["path"], 120)}
                           for i in product["images"]],
                "picks": proj["picks"], "setting": proj["setting"], "scenes": proj["scenes"],
                "anchor": affiliate.thumb(anchor) if os.path.isfile(anchor) else "",
                "clips": [affiliate.thumb(c) if os.path.isfile(c) else "" for c in clips],
                "video": proj.get("video") if proj.get("video") and os.path.isfile(proj["video"]) else ""}

    def aff_state(self):
        if not affiliate:
            return {"ok": False, "error": "Not available in this edition."}
        s = load_settings()
        root = s.get("ttChromeRoot") or ""
        try:
            profiles = [{"dir": p["dir"], "name": p["name"]} for p in tiktok.list_profiles(root)] if root else []
        except (OSError, ValueError, tiktok.PostError):
            profiles = []
        opts = self._aff_opts()
        model = opts["modelPhoto"]
        return {"ok": True, "opts": opts, "profiles": profiles, "chromeRoot": bool(root), "credits": self.AFF_CREDITS,
                "modelThumb": affiliate.thumb(model) if model and os.path.isfile(model) else ""}

    def aff_model_photo(self):
        """Pick the photo of the user's own model (a mirror selfie, the phone over her face); a copy is kept in
        Affiliate\\_model so every product uses the same model."""
        if not affiliate:
            return {"ok": False, "error": "Not available in this edition."}
        picked = self._window.create_file_dialog(webview.FileDialog.OPEN,
                                                 file_types=("Images (*.png;*.jpg;*.jpeg;*.webp)", "All files (*.*)"))
        if not picked:
            return {"ok": False, "cancelled": True}
        import cv2
        import numpy as np
        img = cv2.imdecode(np.fromfile(picked[0], np.uint8), cv2.IMREAD_COLOR)
        if img is None:
            return {"ok": False, "error": "That file is not a picture."}
        folder = os.path.join(self._aff_root(), "_model")
        os.makedirs(folder, exist_ok=True)
        dst = os.path.join(folder, f"model_{int(time.time())}.jpg")
        cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 95])[1].tofile(dst)
        save_setting("aff", {**self._aff_opts(), "modelPhoto": dst})
        return {"ok": True, "thumb": affiliate.thumb(dst)}

    @staticmethod
    def _flow_take(prompt):
        """The prompt with a word of its own for this drawing: Flow's pictures are told apart by their prompt, and a
        picture drawn earlier with the same prompt (an older model photo, the photo being made again) was saved
        instead of the new one."""
        return f"{prompt} Take {time.strftime('%H%M%S')}{os.getpid() % 100:02d}."

    def _aff_opts(self, opts=None):
        """The tab's settings: the saved ones, then `opts` from the page (which does not send the model photo). A
        model photo lost by an older save comes back as the newest one in Affiliate\\_model."""
        out = {**self.AFF_DEFAULTS, **(load_settings().get("aff") or {}),
               **{k: v for k, v in (opts or {}).items() if k in self.AFF_DEFAULTS and k != "modelPhoto"}}
        if not (out["modelPhoto"] and os.path.isfile(out["modelPhoto"])):
            folder = os.path.join(self._aff_root(), "_model")
            pics = sorted((os.path.join(folder, f) for f in (os.listdir(folder) if os.path.isdir(folder) else [])
                           if re.fullmatch(r"model_\d+\.jpg", f)), key=os.path.getmtime)
            out["modelPhoto"] = pics[-1] if pics else ""
        return out

    def aff_save(self, opts):
        save_setting("aff", self._aff_opts(opts))
        return {"ok": True}

    def aff_fetch_file(self, path=None):
        """Read a product page the user saved from Chrome (Ctrl+S): no bot check, no Chrome needed."""
        if not affiliate:
            return {"ok": False, "error": "Not available in this edition."}
        if not path:
            picked = self._window.create_file_dialog(webview.FileDialog.OPEN,
                                                     file_types=("Saved web pages (*.html;*.htm)", "All files (*.*)"))
            if not picked:
                return {"ok": False, "cancelled": True}
            path = picked[0]
        try:
            html, url = affiliate.read_saved_page(path)
        except affiliate.ProductError as ex:
            return {"ok": False, "error": str(ex)}
        except OSError as ex:
            return {"ok": False, "error": f"Could not read the file: {ex}"}
        return self.aff_fetch(url, html=html)

    def aff_fetch(self, url, html=None):
        """Read a TikTok Shop product page (`html`: the page already saved by the user); its photos go to
        Affiliate\\<product>. A product opened before keeps its script, picks and clips."""
        if not affiliate:
            return {"ok": False, "error": "Not available in this edition."}
        try:
            clean = affiliate.check_url(url) if url or html is None else ""
            pid = re.search(r"(\d{6,})", clean) if clean else None
            old = next((os.path.join(self._aff_root(), d) for d in (os.listdir(self._aff_root())
                        if os.path.isdir(self._aff_root()) else []) if pid and d.endswith(pid.group(1))), None)
            if old and self._aff_load(old).get("product"):
                return {"ok": True, **self._aff_view(old)}
            if html is None:
                try:
                    html = affiliate.page_html(clean)
                except affiliate.ProductError:
                    html = self._aff_page_in_chrome(clean)
            tmp = os.path.join(self._aff_root(), "_fetch")
            shutil.rmtree(tmp, ignore_errors=True)
            product = affiliate.fetch(clean, tmp, html)
        except affiliate.ProductError as ex:
            return {"ok": False, "error": str(ex)}
        except (OSError, ValueError, labs.LabsError) as ex:
            return {"ok": False, "error": f"Could not read the product page: {str(ex).splitlines()[0]}"}
        folder = os.path.join(self._aff_root(), safe_name(affiliate.short_name(product["title"]), fallback="Product",
                                                          limit=60) + " " + product["id"])
        if os.path.dirname(os.path.realpath(folder)) != os.path.realpath(self._aff_root()):
            shutil.rmtree(tmp, ignore_errors=True)
            return {"ok": False, "error": "Invalid product folder."}
        if self._aff_load(folder).get("product"):  # opened before (from a saved page, which has no link to match)
            shutil.rmtree(tmp, ignore_errors=True)
            return {"ok": True, **self._aff_view(folder)}
        shutil.rmtree(folder, ignore_errors=True)
        shutil.move(tmp, folder)
        for img in product["images"]:
            img["path"] = os.path.join(folder, "images", os.path.basename(img["path"]))
        variants = [i["path"] for i in product["images"] if not os.path.basename(i["path"]).startswith("main")]
        picks = ([variants[0]] if variants else []) + [i["path"] for i in product["images"]
                                                      if os.path.basename(i["path"]).startswith("main")][:2]
        style = (load_settings().get("aff") or {}).get("style", self.AFF_DEFAULTS["style"])
        proj = {"product": product, "picks": picks or [product["images"][0]["path"]], "setting": affiliate.SETTING,
                "scenes": (affiliate.model_scenes if style == "model" else affiliate.default_scenes)(product)}
        with open(os.path.join(folder, "project.json"), "w", encoding="utf-8") as f:
            json.dump(proj, f, ensure_ascii=False, indent=1)
        self._log("info", "affiliate", f"{product['title'][:60]}: {len(product['images'])} photos", folder)
        return {"ok": True, **self._aff_view(folder)}

    def _aff_page_in_chrome(self, url):
        """TikTok sent its bot check to the plain request: open the product page in the chosen Chrome profile, as the
        user would, and read it there. A CAPTCHA is left to the user (never solved here)."""
        opts = {**self.AFF_DEFAULTS, **(load_settings().get("aff") or {})}
        try:
            root, profile = self._story_profile(opts)
        except RuntimeError:
            raise affiliate.ProductError("TikTok blocked the plain request - choose the Chrome profile on the right "
                                         "and press Fetch again (the page is then opened in that Chrome).") from None
        with self._chrome_lock, labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots")) as s:
            s.page.goto(url, wait_until="domcontentloaded", timeout=60000)
            for _ in range(20):
                s.wait(1500)
                html = s.page.content()
                if "__MODERN_ROUTER_DATA__" in html:
                    return html
            if re.search(r"captcha|verify|xác minh", s.page.inner_text("body"), re.I):
                # the user passes the check in this Chrome window; the page then loads and is read here
                s.page.bring_to_front()
                self._emit("afProgress", text="TikTok shows a check: pass it in the Chrome window that just opened "
                                              "(waiting up to 3 minutes)…", value=None)
                for _ in range(120):
                    try:
                        s.wait(1500)
                        html = s.page.content()
                    except Exception:   # noqa: BLE001 - the window was closed or the page is navigating
                        if s.page.is_closed():
                            break
                        continue
                    if "__MODERN_ROUTER_DATA__" in html:
                        return html
                raise affiliate.ProductError("The TikTok check was not passed in the Chrome window - press Fetch "
                                             "again and drag the puzzle piece there.")
            raise affiliate.ProductError("The product page did not load in Chrome.")

    def aff_default_script(self, folder, style=None):
        proj = self._aff_load(folder or "")
        if not proj.get("product"):
            return {"ok": False, "error": "Fetch a product first."}
        make = affiliate.model_scenes if style == "model" else affiliate.default_scenes
        return {"ok": True, "scenes": make(proj["product"])}

    REF_PROMPT = """You get frames (in order) and the transcript of a short TikTok fashion / product video. Another
video like it will be made with Veo 3.1 from ONE photo of a model (a mirror selfie, her face hidden behind her phone)
wearing this product: {product}.
Split the reference video into exactly {n} parts of about 8 seconds. For each part write:
- "action": what the model does in that part, in English, for Veo: her moves, poses, turns, how she shows the outfit,
  the camera; one to three sentences. She never shows her face (the phone hides it). No cuts inside a part.
- "line": what she says in that part, in Vietnamese, as close as possible to the reference's words but about this
  product; at most about 22 words (it must fit in 8 seconds). If nothing is said, write a short natural line.
Answer with JSON only: {{"scenes": [{{"action": "...", "line": "..."}}]}}

Transcript of the reference video:
{transcript}"""

    def _ref_pick(self, path):
        if path:
            return path
        picked = self._window.create_file_dialog(
            webview.FileDialog.OPEN, file_types=("Video files (*.mp4;*.mov;*.mkv;*.webm;*.m4v)", "All files (*.*)"))
        return picked[0] if picked else None

    def _ref_ask(self, path, work, prompt_for):
        """Ask Gemini about a reference video, as in the tutorial: its frames (about one a second, in order) and its
        Whisper transcript go to the Gemini API keys with the prompt `prompt_for(duration, transcript)`. Returns
        (JSON answer or None, error or "")."""
        if not smartcut:
            return None, "Not available in this edition."
        keys = gemini_keys()
        if not keys:
            return None, "Add a Gemini API key in the Settings tab first."
        import base64
        ffmpeg, ffprobe = self._tools()
        shutil.rmtree(work, ignore_errors=True)
        os.makedirs(work, exist_ok=True)

        def log(m):
            self._log("info", "affiliate", m)
            self._emit("afLog", message=m)
        try:
            dur = affiliate._duration(ffprobe, path)
            if dur <= 0:
                return None, "Cannot read that video."
            frames = smartcut.clip_frames(ffmpeg, path, [(0.0, dur)], work, count=min(24, max(6, int(dur))))
            wav = os.path.join(work, "a.wav")
            transcript = ""
            if editor._run([ffmpeg, "-v", "error", "-y", "-i", path, "-vn", "-ac", "1", "-ar", "16000", wav]).returncode == 0:
                try:
                    segs, _ = smartcut.transcribe(wav, "small", os.path.join(facebook.DATA_DIR, "models"), "vi",
                                                  lambda *_a: None, lambda: False, log)
                    transcript = " ".join((sg["text"] if isinstance(sg, dict) else sg[2]).strip() for sg in segs)
                except Exception as ex:  # noqa: BLE001 - no Whisper model: frames only
                    log(f"Reference video: no transcript ({type(ex).__name__})")
            parts = [{"type": "text", "text": prompt_for(dur, transcript or "(nothing is said)")}]
            for f in frames:
                with open(f, "rb") as fh:
                    parts.append({"type": "image", "data": base64.b64encode(fh.read()).decode("ascii"),
                                  "mime_type": "image/jpeg"})
            log(f"Gemini reads the reference video ({len(frames)} frames)…")
            return smartcut._gemini_json(keys, parts, log, "Reference video"), ""
        except (OSError, RuntimeError, ValueError) as ex:
            return None, f"Could not read the reference video: {ex}"

    def aff_reference(self, folder, path=None):
        """Write the scenes from a reference video (as in the tutorial: Gemini reads it and writes each part's action
        and line)."""
        proj = self._aff_load(folder or "")
        if not proj.get("product"):
            return {"ok": False, "error": "Fetch a product first."}
        path = self._ref_pick(path)
        if not path:
            return {"ok": False, "cancelled": True}
        name = affiliate.short_name(proj["product"]["title"])
        out, err = self._ref_ask(path, os.path.join(folder, "reference"), lambda dur, tr: self.REF_PROMPT.format(
            product=name, n=max(1, min(4, round(dur / 8))), transcript=tr))
        if err:
            return {"ok": False, "error": err}
        scenes = [{"action": str(sc.get("action") or "").strip(), "line": str(sc.get("line") or "").strip()}
                  for sc in ((out or {}).get("scenes") or []) if isinstance(sc, dict)]
        scenes = [sc for sc in scenes if sc["action"] and sc["line"]]
        if not scenes:
            return {"ok": False, "error": "Gemini did not answer with the scenes - try again."}
        return {"ok": True, "scenes": scenes}

    def aff_generate(self, folder, picks, setting, scenes, opts, redo=None, stage="video"):
        """Make (or finish) the video of the product in `folder`. `redo`: "anchor" or a clip index to make again -
        every clip after it is made again too, since each starts on the last frame of the one before."""
        if not affiliate:
            return {"ok": False, "error": "Not available in this edition."}
        opts = self._aff_opts(opts)
        self.aff_save(opts)
        proj = self._aff_load(folder or "")
        if not proj.get("product") or os.path.dirname(os.path.abspath(folder)) != os.path.abspath(self._aff_root()):
            return {"ok": False, "error": "Fetch a product first."}
        picks = [p for p in picks or [] if any(p == i["path"] for i in proj["product"]["images"])][:3]
        scenes = [{"action": (s.get("action") or "").strip(), "line": (s.get("line") or "").strip()} for s in scenes or []]
        if not picks:
            return {"ok": False, "error": "Tick at least one photo of the product."}
        if not scenes or any(not s["action"] or not s["line"] for s in scenes):
            return {"ok": False, "error": "Every scene needs what happens and what she says."}
        try:
            self._story_profile(opts)
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        style = "model" if opts.get("style") == "model" else "pov"
        if style == "model" and not (opts.get("modelPhoto") and os.path.isfile(opts["modelPhoto"])):
            return {"ok": False, "error": "Choose the photo of your model first (on the right)."}
        if style != proj.get("style", "pov"):  # another look: the photo and every clip are made again
            proj["anchorKey"] = None
        proj.update(picks=picks, setting=(setting or "").strip() or affiliate.SETTING, scenes=scenes, style=style,
                    model=opts.get("modelPhoto", "") if style == "model" else "")
        if redo == "anchor":
            proj["anchorTake"] = proj.get("anchorTake", 0) + 1
        elif isinstance(redo, int) and 0 <= redo < len(scenes):
            takes = proj.setdefault("takes", [0] * len(scenes))
            takes.extend([0] * (len(scenes) - len(takes)))
            takes[redo] += 1
        with open(os.path.join(folder, "project.json"), "w", encoding="utf-8") as f:
            json.dump(proj, f, ensure_ascii=False, indent=1)
        if not self._run(self._aff_task, folder, opts, "photos" if stage == "photos" else "video"):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _aff_task(self, folder, opts, stage="video"):
        """Flow draws the POV photo from the product's photos (Nano Banana), Veo 3.1 Lite makes each clip from the
        last frame of the one before, AI Studio reads the lines (or Veo says them), ffmpeg joins it all."""
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set

        def progress(text, value=None):
            self._emit("afProgress", text=text, value=value)

        def log(message):
            self._log("info", "affiliate", message)
            self._emit("afLog", message=message)

        def save():
            with open(os.path.join(folder, "project.json"), "w", encoding="utf-8") as f:
                json.dump(proj, f, ensure_ascii=False, indent=1)
        sha = lambda *parts: hashlib.sha1(json.dumps(parts, ensure_ascii=False).encode()).hexdigest()[:16]  # noqa: E731
        ffmpeg, ffprobe = self._tools()
        proj = self._aff_load(folder)
        product, scenes, mode = proj["product"], proj["scenes"], opts["voiceMode"]
        n = len(scenes)
        takes = (proj.get("takes") or []) + [0] * n
        anchor = os.path.join(folder, "anchor.jpg")
        # "model": the user's model wears the product, every clip starts on that photo (as in the tutorial), so a
        # clip made again leaves the others; "pov": hands in POV, each clip starts on the last frame of the one before
        model = proj.get("style") == "model"
        refs = ([proj["model"]] if model else []) + proj["picks"]
        a_prompt = affiliate.outfit_prompt(product) if model else affiliate.anchor_prompt(product, proj["setting"])
        c_prompt = affiliate.model_clip_prompt if model else affiliate.clip_prompt
        a_key = sha(a_prompt, refs, proj.get("anchorTake", 0))
        keys, prev = [], a_key
        for k, sc in enumerate(scenes):
            keys.append(sha(a_key if model else prev, c_prompt(sc, mode), takes[k]))
            prev = keys[-1]
        clips = [os.path.join(folder, f"clip{k + 1}.mp4") for k in range(n)]
        need_anchor = not os.path.isfile(anchor) or proj.get("anchorKey") != a_key
        todo = [k for k in range(n) if need_anchor or not os.path.isfile(clips[k]) or (proj.get("clipKeys") or [None] * n)[k:k + 1] != [keys[k]]]
        if not model and todo:
            todo = list(range(min(todo), n))
        if stage == "video" and need_anchor:  # the tutorial checks the dressed model before Veo spends credits
            raise RuntimeError("The photo of the model in the product is not made or no longer matches: press "
                               "3 · Dress the model and check it first.")
        if stage == "photos":
            todo = []
        root, profile = self._story_profile(opts)
        with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as s:
            if need_anchor or todo:
                url = s.flow_open(proj.get("flowProject"))
                proj["flowProject"] = url
                save()
            if need_anchor:
                progress("Flow dresses your model in the product…" if model else "Flow draws the POV photo of the product…", 0.03)
                raw = os.path.join(folder, "anchor_drawn.jpg")
                if os.path.isfile(raw):
                    os.remove(raw)
                _, failed = s.flow_pictures([(self._flow_take(a_prompt), raw)], refs=refs, project_url=url,
                                            ratio="9:16", all_refs=True)
                if failed or not os.path.isfile(raw):
                    raise RuntimeError("Flow could not draw the POV photo of the product.")
                os.replace(raw, anchor)
                if affiliate.remove_sparkle(anchor):
                    log("Removed Flow's sparkle from the POV photo (Veo would keep it in every clip)")
                proj["anchorKey"] = a_key
                proj["clipKeys"] = [None] * n
                save()
                self._emit("afAnchor", thumb=affiliate.thumb(anchor))
                s.flow_open(url)
            for j, k in enumerate(todo):
                s.check()
                start = anchor if k == 0 or model else affiliate.last_frame(ffmpeg, clips[k - 1], os.path.join(folder, f"start{k + 1}.jpg"))
                progress(f"Veo makes clip {k + 1}/{n} ({self.AFF_CREDITS} credits)…", 0.1 + 0.7 * j / max(1, len(todo)))
                if os.path.isfile(clips[k]):
                    os.remove(clips[k])
                s.flow_video(start, c_prompt(scenes[k], mode), clips[k], self.AFF_MODEL, self.AFF_CREDITS)
                if affiliate.strip_watermark(ffmpeg, ffprobe, clips[k], log):
                    log(f"Removed Flow's sparkle from clip {k + 1}")
                keys_now = (proj.get("clipKeys") or [None] * n) + [None] * n
                keys_now[k] = keys[k]
                proj["clipKeys"] = keys_now[:n]
                save()
                log(f"Clip {k + 1} made")
                self._emit("afClip", index=k, thumb=affiliate.thumb(clips[k]))
            if stage == "photos":
                self._emit("afPhotos", count=1)
                return
            lines = None
            if mode == "google":
                lines = [os.path.join(folder, f"line{k + 1}.wav") for k in range(n)]
                tkeys = [sha(sc["line"], opts["voice"], opts["voiceStyle"]) for sc in scenes]
                jobs = [(scenes[k]["line"], lines[k]) for k in range(n)
                        if not os.path.isfile(lines[k]) or (proj.get("lineKeys") or [None] * n)[k:k + 1] != [tkeys[k]]]
                if jobs:
                    progress("AI Studio reads the lines…", 0.85)
                    s.page.goto("about:blank")
                    s.tts_many(jobs, opts["voice"], opts["voiceStyle"], tabs=min(3, len(jobs)))
                    proj["lineKeys"] = tkeys
                    save()
        progress("Joining the clips…", 0.95)
        dst = editor.unique_output(folder, safe_name(affiliate.short_name(product["title"]), fallback="Affiliate", limit=80))
        affiliate.stitch(ffmpeg, ffprobe, clips, dst, lines, width=1080 if model else 720)
        proj["video"] = dst
        save()
        title = affiliate.short_name(product["title"])
        self._log("success", "affiliate", f"{title}: video made", dst)
        self._notify("Affiliate video finished", title)
        self._emit("afDone", path=dst, name=os.path.basename(dst), title=title)

    # ---------- Affiliate lookbook: one model, several products, a short clip each, cut to music ----------
    def _look_folder(self):
        return os.path.join(self._aff_root(), "_lookbook")

    def _look_load(self):
        try:
            with open(os.path.join(self._look_folder(), "project.json"), encoding="utf-8") as f:
                proj = json.load(f)
        except (OSError, ValueError):
            proj = {}
        proj.setdefault("items", [])
        proj.setdefault("hook", affiliate.LOOK_HOOK)
        proj.setdefault("music", affiliate.LOOK_MUSIC)
        proj.setdefault("seconds", affiliate.LOOK_SECONDS)
        return proj

    def _look_save(self, proj):
        os.makedirs(self._look_folder(), exist_ok=True)
        with open(os.path.join(self._look_folder(), "project.json"), "w", encoding="utf-8") as f:
            json.dump(proj, f, ensure_ascii=False, indent=1)

    def _look_view(self, proj=None):
        proj = proj or self._look_load()
        folder = self._look_folder()
        items = []
        for k, it in enumerate(proj["items"]):
            look = os.path.join(folder, f"look{k + 1}.jpg")
            clip = os.path.join(folder, f"look{k + 1}.mp4")
            items.append({"title": it["title"], "move": it.get("move", ""),
                          "thumb": affiliate.thumb(it["picks"][0], 120) if it["picks"] else "",
                          "look": affiliate.thumb(look) if os.path.isfile(look) else "",
                          "clip": affiliate.thumb(clip) if os.path.isfile(clip) else ""})
        scenes = []
        for k, sc in enumerate(self._look_scenes(proj)):
            clip = os.path.join(folder, f"scene{k + 1}.mp4")
            scenes.append({**sc, "clip": affiliate.thumb(clip) if os.path.isfile(clip) else ""})
        video = proj.get("video") if proj.get("video") and os.path.isfile(proj["video"]) else ""
        return {"ok": True, "items": items, "scenes": scenes, "hook": proj["hook"], "music": proj["music"], "seconds": proj["seconds"],
                "video": video, "max": affiliate.LOOK_MAX, "ask": proj.get("ask") or self.LOOK_ASK,
                "chat": proj.get("geminiChat", "")}

    def aff_look_state(self):
        if not affiliate:
            return {"ok": False, "error": "Not available in this edition."}
        return self._look_view()

    def aff_look_add(self, folder, picks):
        """Add the open product (with its ticked photos) as the next outfit of the lookbook."""
        prod = self._aff_load(folder or "")
        if not prod.get("product") or os.path.dirname(os.path.abspath(folder)) != os.path.abspath(self._aff_root()):
            return {"ok": False, "error": "Open a product first."}
        picks = [p for p in picks or [] if any(p == i["path"] for i in prod["product"]["images"])][:3]
        if not picks:
            return {"ok": False, "error": "Tick at least one photo of the product."}
        proj = self._look_load()
        same = next((it for it in proj["items"] if it["folder"] == folder), None)
        if same:  # already in: its ticked photos are updated (its outfit photo is drawn again if they changed)
            same["picks"] = picks
            self._look_save(proj)
            return {**self._look_view(proj), "updated": True}
        if len(proj["items"]) >= affiliate.LOOK_MAX:
            return {"ok": False, "error": f"A lookbook takes {affiliate.LOOK_MAX} outfits at most."}
        k = len(proj["items"])
        proj["items"].append({"folder": folder, "title": affiliate.short_name(prod["product"]["title"]), "picks": picks,
                              "move": affiliate.LOOK_MOVES[k % len(affiliate.LOOK_MOVES)]})
        self._look_save(proj)
        return self._look_view(proj)

    def aff_look_add_files(self, paths=None):
        """Add several saved product pages (Ctrl+S) to the lookbook in one go, each with its default photos ticked
        (the first colour, then the main photos). Returns the lookbook and the files that could not be added."""
        if not affiliate:
            return {"ok": False, "error": "Not available in this edition."}
        if not paths:
            paths = self._window.create_file_dialog(webview.FileDialog.OPEN, allow_multiple=True,
                                                    file_types=("Saved web pages (*.html;*.htm)", "All files (*.*)"))
            if not paths:
                return {"ok": False, "cancelled": True}
        failed = []
        for path in paths:
            name = os.path.basename(path)
            view = self.aff_fetch_file(path)
            if not view.get("ok"):
                failed.append(f"{name}: {view.get('error')}")
                continue
            res = self.aff_look_add(view["folder"], view["picks"])
            if not res.get("ok"):
                failed.append(f"{name}: {res.get('error')}")
        return {**self._look_view(), "failed": failed}

    def aff_look_remove(self, index):
        """Take an outfit out; the pictures and clips of the ones after it move up with them."""
        proj = self._look_load()
        if not isinstance(index, int) or not 0 <= index < len(proj["items"]):
            return {"ok": False, "error": "No such outfit."}
        folder = self._look_folder()
        n = len(proj["items"])
        for ext in ("jpg", "mp4"):
            gone = os.path.join(folder, f"look{index + 1}.{ext}")
            if os.path.isfile(gone):
                os.remove(gone)
            for k in range(index + 1, n):
                src = os.path.join(folder, f"look{k + 1}.{ext}")
                if os.path.isfile(src):
                    os.replace(src, os.path.join(folder, f"look{k}.{ext}"))
        proj["items"].pop(index)
        for sc in proj.get("scenes") or []:  # scenes on the outfits after it move up with them
            if isinstance(sc.get("outfit"), int) and sc["outfit"] > index:
                sc["outfit"] = min(sc["outfit"] - (sc["outfit"] > index + 1), len(proj["items"]))
        for key in ("lookKeys", "clipKeys"):
            if isinstance(proj.get(key), list) and index < len(proj[key]):
                proj[key].pop(index)
        self._look_save(proj)
        return self._look_view(proj)

    def aff_look_clear(self):
        """Start a new lookbook (the finished videos stay where they are)."""
        folder = self._look_folder()
        for name in os.listdir(folder) if os.path.isdir(folder) else []:
            if re.fullmatch(r"(look|scene)\d+(_frame|_start)?\.(jpg|mp4)|lookbook_hook\.ass|music\.wav|project\.json", name):
                os.remove(os.path.join(folder, name))
        return self._look_view()

    LOOK_ASK = "Viết giúp tôi câu lệnh của từng đoạn kèm bối cảnh, nhân vật, hành động giống hệt video tham chiếu"
    LOOK_JSON = """Gom tất cả các phân cảnh bạn vừa phân tích vào MỘT khối JSON, giữ nguyên thứ tự và nội dung, đúng dạng:
{"scenes": [{"start": 0.0, "end": 3.3, "outfit": 1, "wear": "...", "text": "dòng 1\\ndòng 2", "prompt": "..."}]}
- start, end: giây bắt đầu và kết thúc của cảnh trong video tham chiếu.
- outfit: bộ đồ thứ mấy nhân vật mặc trong video (1 = bộ đầu tiên xuất hiện; cảnh nào cùng bộ đồ thì cùng số).
- wear: trang phục của nhân vật trong cảnh, ngắn gọn.
- text: nguyên văn chữ hiện trên màn hình trong cảnh ("" nếu không có).
- prompt: câu lệnh tiếng Anh của cảnh cho Veo 3 (bối cảnh, nhân vật, hành động theo thứ tự, camera, ánh sáng), BỎ phần tả quần áo vì trang phục lấy từ ảnh."""

    def aff_look_reference(self, path=None, opts=None, ask=None):
        """Step 1 of the tutorial: in the chosen Chrome profile, open gemini.google.com, upload the reference video and
        ask the user's question as it is; Gemini splits the video into scenes by itself. A second message in the same
        chat asks for those scenes as JSON. The chat stays open in Chrome so the user can check it. Each scene keeps
        its prompt, its words on screen and its length, and gets an outfit: the reference's first outfit (before the
        change) the model photo as it is, the others the lookbook's outfits in order."""
        if not affiliate:
            return {"ok": False, "error": "Not available in this edition."}
        opts = self._aff_opts(opts)
        proj = self._look_load()
        if not proj["items"]:
            return {"ok": False, "error": "Add the products first."}
        try:
            root, profile = self._story_profile(opts)
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        path = self._ref_pick(path)
        if not path:
            return {"ok": False, "cancelled": True}
        ask = (ask or "").strip() or self.LOOK_ASK

        def log(m):
            self._log("info", "affiliate", m)
            self._emit("afLog", message=m)
        log("Gemini (Chrome): uploading the reference video and asking…")
        try:
            with self._chrome_lock, labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log) as s:
                for attempt in range(2):  # Gemini hangs now and then: a new chat (the page reloaded) once more
                    s.gemini_chat_url = ""
                    try:
                        _answer, code = s.gemini_skill(None, ask, [path], timeout=420, followup=self.LOOK_JSON)
                        break
                    except labs.LabsError as ex:
                        if attempt or "stalled" not in str(ex) and "did not finish" not in str(ex):
                            raise
                        log(f"{str(ex).splitlines()[0][:120]} - reloading Gemini and asking again")
                chat = s.gemini_chat_url
                if chat:
                    s.keep_tab(chat)  # the chat stays open in Chrome for the user to check
            out = smartcut._json_answer(code) if smartcut else None
        except (labs.LabsError, OSError, ValueError) as ex:
            return {"ok": False, "error": f"Gemini did not answer: {str(ex).splitlines()[0][:200]}"}
        except Exception as ex:  # noqa: BLE001 - the answer is not JSON
            return {"ok": False, "error": f"Gemini's answer has no readable JSON block ({type(ex).__name__}) - "
                                          "look at the chat in Chrome and try again."}
        raw = [c for c in ((out or {}).get("scenes") or []) if isinstance(c, dict) and str(c.get("prompt") or "").strip()]
        if not raw:
            return {"ok": False, "error": "Gemini did not answer with the scenes - look at the chat in Chrome and try again."}

        def num(v, d):
            try:
                return float(v)
            except (TypeError, ValueError):
                return d
        groups = []
        for c in raw:
            g = str(c.get("outfit") or "")
            if g not in groups:
                groups.append(g)
        n = len(proj["items"])
        scenes = []
        for i, c in enumerate(raw):
            g = groups.index(str(c.get("outfit") or ""))
            if len(groups) > 1:  # the first outfit is "before": the model as she is; then the products in order
                outfit = 0 if g == 0 else (g - 1) % n + 1
            else:  # one outfit all along: the products take turns
                outfit = i % n + 1
            length = num(c.get("end"), 0) - num(c.get("start"), 0)
            scenes.append({"prompt": str(c["prompt"]).strip(), "wear": str(c.get("wear") or "").strip(),
                           "text": str(c.get("text") or "").replace("\\n", "\n").strip(), "outfit": outfit,
                           "seconds": round(min(7.0, max(2.0, length if length > 0 else proj["seconds"])), 1)})
        proj["scenes"] = scenes
        texts = [sc["text"] for sc in scenes]
        if any(texts):  # one paragraph per scene; "-" keeps a scene without text
            proj["hook"] = "\n\n".join(t or "-" for t in texts).strip()
        proj.update(reference=path, ask=ask, geminiChat=chat)
        self._look_save(proj)
        log(f"Gemini split the reference into {len(scenes)} scenes" + (f" - the chat: {chat}" if chat else ""))
        return {**self._look_view(proj), "fromReference": len(scenes), "chat": chat}

    def _look_scenes(self, proj):
        """The scenes of the video: Gemini's (from the reference), else one per outfit with a default move."""
        n = len(proj["items"])
        scenes = [dict(sc) for sc in proj.get("scenes") or [] if isinstance(sc, dict)]
        if not scenes:
            scenes = [{"prompt": it.get("move") or affiliate.LOOK_MOVES[k % len(affiliate.LOOK_MOVES)], "wear": "",
                       "text": "", "outfit": k + 1, "seconds": proj["seconds"]} for k, it in enumerate(proj["items"])]
        for sc in scenes:
            if not isinstance(sc.get("outfit"), int) or not 0 <= sc["outfit"] <= n:
                sc["outfit"] = min(1, n)
        return scenes

    def aff_look_generate(self, hook, music, seconds, scenes, opts, redo=None, stage="video"):
        """Make the lookbook in the tutorial's two steps. stage "photos": Flow dresses the model in each product (to
        be checked); stage "video": Veo makes each outfit's clip from its checked photo, then music and the cut.
        `scenes`: [{prompt, outfit, seconds}] as edited on the page. `redo`: ("look", k) for an outfit photo,
        ("clip", k) for scene k's clip."""
        if not affiliate:
            return {"ok": False, "error": "Not available in this edition."}
        opts = self._aff_opts(opts)
        self.aff_save(opts)
        proj = self._look_load()
        if not proj["items"]:
            return {"ok": False, "error": "Add the products to the lookbook first."}
        if not (opts.get("modelPhoto") and os.path.isfile(opts["modelPhoto"])):
            return {"ok": False, "error": "Choose the photo of your model first (on the right)."}
        try:
            self._story_profile(opts)
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        try:
            sec = min(6.0, max(2.0, float(seconds)))
        except (TypeError, ValueError):
            sec = affiliate.LOOK_SECONDS
        proj["seconds"] = sec
        cur = self._look_scenes(proj)
        if isinstance(scenes, list) and len(scenes) == len(cur):
            for sc, new in zip(cur, scenes):
                if not isinstance(new, dict):
                    continue
                if str(new.get("prompt") or "").strip():
                    sc["prompt"] = str(new["prompt"]).strip()
                if isinstance(new.get("outfit"), int) and 0 <= new["outfit"] <= len(proj["items"]):
                    sc["outfit"] = new["outfit"]
                try:
                    sc["seconds"] = round(min(7.0, max(2.0, float(new.get("seconds")))), 1)
                except (TypeError, ValueError):
                    pass
            proj["scenes"] = cur
        proj.update(hook=(hook or "").strip(), music=(music or "").strip(), seconds=sec, model=opts["modelPhoto"])
        if isinstance(redo, list) and len(redo) == 2 and isinstance(redo[1], int):
            key, size = ("lookTakes", len(proj["items"])) if redo[0] == "look" else ("sceneTakes", len(cur))
            if 0 <= redo[1] < size:
                takes = proj.setdefault(key, [])
                takes.extend([0] * (size - len(takes)))
                takes[redo[1]] += 1
        self._look_save(proj)
        if not self._run(self._look_task, opts, "photos" if stage == "photos" else "video"):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _look_task(self, opts, stage="video"):
        """Flow dresses the model in each product, Veo 3.1 Lite makes a clip of each scene from its outfit photo (or
        the model photo as it is), Flow's sparkle removed, Flow Music makes the track, ffmpeg cuts it all together."""
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set

        def progress(text, value=None):
            self._emit("afProgress", text=text, value=value)

        def log(message):
            self._log("info", "affiliate", message)
            self._emit("afLog", message=message)
        sha = lambda *parts: hashlib.sha1(json.dumps(parts, ensure_ascii=False).encode()).hexdigest()[:16]  # noqa: E731
        ffmpeg, ffprobe = self._tools()
        proj = self._look_load()
        folder = self._look_folder()
        items = proj["items"]
        n = len(items)
        scenes = self._look_scenes(proj)
        m = len(scenes)
        lt = (proj.get("lookTakes") or []) + [0] * n
        ct = (proj.get("sceneTakes") or []) + [0] * m
        looks = [os.path.join(folder, f"look{k + 1}.jpg") for k in range(n)]
        clips = [os.path.join(folder, f"scene{k + 1}.mp4") for k in range(m)]
        lkeys = []
        for k, it in enumerate(items):
            prod = self._aff_load(it["folder"]).get("product") or {"title": it["title"]}
            lkeys.append(sha(affiliate.look_outfit_prompt(prod), proj["model"], it["picks"], lt[k]))
        # the scenes are a chain, as in one dance: scene 1 starts on its outfit photo (or the model photo), each
        # next one on the frame where the one before is cut, dressed by Flow in its own outfit when that changes
        outfit_pic = lambda o: proj["model"] if o == 0 else looks[o - 1]  # noqa: E731
        outfit_key = lambda o: proj["model"] if o == 0 else lkeys[o - 1]  # noqa: E731
        ckeys, prev = [], None
        for k, sc in enumerate(scenes):
            prev = sha(prev, outfit_key(sc["outfit"]), affiliate.look_clip_prompt(sc["prompt"], k > 0), ct[k],
                       scenes[k - 1]["seconds"] if k else None)
            ckeys.append(prev)
        offsets = [1.0] + [affiliate.LOOK_CHAIN_START] * (m - 1)
        old_l = (proj.get("lookKeys") or []) + [None] * n
        old_c = (proj.get("sceneKeys") or []) + [None] * m
        need_look = [k for k in range(n) if not os.path.isfile(looks[k]) or old_l[k] != lkeys[k]]
        need_clip = [k for k in range(m) if not os.path.isfile(clips[k]) or old_c[k] != ckeys[k]]
        if need_clip:  # a scene made again moves the cut frame: the ones after it follow
            need_clip = list(range(need_clip[0], m))
        music = os.path.join(folder, "music.wav")
        mkey = sha(proj["music"])
        need_music = bool(proj["music"]) and (not os.path.isfile(music) or proj.get("musicKey") != mkey)
        if stage == "video" and need_look:  # the tutorial checks the dressed model before Veo spends credits
            raise RuntimeError("Outfit photo " + ", ".join(str(k + 1) for k in need_look) + " is not made or no longer "
                               "matches its product: press 3 · Dress the model and check the photos first.")
        if stage == "photos":
            need_clip, need_music = [], False
        root, profile = self._story_profile(opts)
        with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as s:
            url = None
            if need_look or need_clip:
                url = s.flow_open(proj.get("flowProject"))
                proj["flowProject"] = url
                self._look_save(proj)
            for j, k in enumerate(need_look):
                s.check()
                it = items[k]
                prod = self._aff_load(it["folder"]).get("product") or {"title": it["title"]}
                progress(f"Flow dresses your model in outfit {k + 1}/{n}…", 0.05 + 0.25 * j / max(1, len(need_look)))
                raw = looks[k][:-4] + "_drawn.jpg"
                if os.path.isfile(raw):
                    os.remove(raw)
                _, failed = s.flow_pictures([(self._flow_take(affiliate.look_outfit_prompt(prod)), raw)],
                                            refs=[proj["model"]] + it["picks"],
                                            project_url=url, ratio="9:16", all_refs=True)
                if failed or not os.path.isfile(raw):
                    raise RuntimeError(f"Flow could not draw outfit {k + 1} ({it['title']}).")
                os.replace(raw, looks[k])
                affiliate.remove_sparkle(looks[k])
                lk = (proj.get("lookKeys") or []) + [None] * n
                lk[k] = lkeys[k]
                proj["lookKeys"] = lk[:n]
                self._look_save(proj)
                self._emit("afLook", index=k, look=affiliate.thumb(looks[k]))
            for j, k in enumerate(need_clip):
                s.check()
                start = outfit_pic(scenes[k]["outfit"])
                if k:  # the frame where scene k-1 is cut, in scene k's outfit
                    a, ln = affiliate.look_cut(affiliate._duration(ffprobe, clips[k - 1]), scenes[k - 1]["seconds"],
                                               offsets[k - 1])
                    start = affiliate.grab_frame(ffmpeg, clips[k - 1], a + ln - 0.04,
                                                 os.path.join(folder, f"scene{k + 1}_frame.jpg"))
                    if scenes[k]["outfit"] != scenes[k - 1]["outfit"]:
                        progress(f"Flow dresses the cut frame in scene {k + 1}'s outfit…", 0.3 + 0.5 * j / max(1, len(need_clip)))
                        dressed = os.path.join(folder, f"scene{k + 1}_start.jpg")
                        raw = dressed[:-4] + "_drawn.jpg"
                        if os.path.isfile(raw):
                            os.remove(raw)
                        _, failed = s.flow_pictures([(self._flow_take(affiliate.look_redress_prompt()), raw)],
                                                    refs=[start, outfit_pic(scenes[k]["outfit"])], project_url=url,
                                                    ratio="9:16", all_refs=True)
                        if failed or not os.path.isfile(raw):
                            raise RuntimeError(f"Flow could not dress the cut frame of scene {k + 1}.")
                        os.replace(raw, dressed)
                        affiliate.remove_sparkle(dressed)
                        start = dressed
                progress(f"Veo makes scene {k + 1}/{m} ({self.AFF_CREDITS} credits)…", 0.3 + 0.5 * j / max(1, len(need_clip)))
                if os.path.isfile(clips[k]):
                    os.remove(clips[k])
                s.flow_video(start, affiliate.look_clip_prompt(scenes[k]["prompt"], k > 0), clips[k], self.AFF_MODEL,
                             self.AFF_CREDITS)
                if affiliate.strip_watermark(ffmpeg, ffprobe, clips[k], log):
                    log(f"Removed Flow's sparkle from scene {k + 1}")
                ck = (proj.get("sceneKeys") or []) + [None] * m
                ck[k] = ckeys[k]
                proj["sceneKeys"] = ck[:m]
                self._look_save(proj)
                self._emit("afScene", index=k, clip=affiliate.thumb(clips[k]))
            if need_music:
                progress("Flow Music makes the track…", 0.85)
                if os.path.isfile(music):
                    os.remove(music)
                s.music(proj["music"], music)
                proj["musicKey"] = mkey
                self._look_save(proj)
        if stage == "photos":
            self._emit("afPhotos", count=n)
            return
        progress("Cutting the lookbook together…", 0.95)
        dst = editor.unique_output(folder, safe_name(f"Lookbook - {items[0]['title']}", fallback="Lookbook", limit=80))
        affiliate.look_stitch(ffmpeg, ffprobe, clips, dst, proj["hook"], music if proj["music"] else None,
                              [sc["seconds"] for sc in scenes], offsets)
        proj["video"] = dst
        self._look_save(proj)
        title = f"Lookbook: {n} outfits"
        self._log("success", "affiliate", f"{title}: video made", dst)
        self._notify("Lookbook video finished", title)
        self._emit("afDone", path=dst, name=os.path.basename(dst), title=items[0]["title"])

    # ---------- Cast: classic film cast "then and now" videos (cast.py) ----------
    CAST_DEFAULTS = {"profile": "", "voice": "Riko", "voiceStyle": "Confident documentary narrator for a classic-Hollywood "
                     "'cast then and now' video: clear, engaging and brisk, keeps the momentum, short pauses only, a touch "
                     "of warmth on the sad parts.", "captions": True}

    def _cast_root(self):
        return os.path.join(load_settings().get("dir") or DEFAULT_DIR, "Cast Then and Now")

    def _cast_folder(self, title):
        # plain ASCII: OpenCV cannot open video files under a path with other characters on Windows
        name = re.sub(r"\s+", " ", re.sub(r"[^A-Za-z0-9 ()&,.'-]", " ", title)).strip(" .")
        return os.path.join(self._cast_root(), safe_name(name, fallback="Cast", limit=80))

    def cast_state(self):
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        s = load_settings()
        root = s.get("ttChromeRoot") or ""
        try:
            profiles = [{"dir": p["dir"], "name": p["name"]} for p in tiktok.list_profiles(root)] if root else []
        except (OSError, ValueError, tiktok.PostError):
            profiles = []
        return {"ok": True, "opts": {**self.CAST_DEFAULTS, **(s.get("cast") or {})}, "profiles": profiles,
                "chromeRoot": bool(root)}

    def cast_save(self, opts):
        save_setting("cast", {**self.CAST_DEFAULTS, **{k: v for k, v in (opts or {}).items() if k in self.CAST_DEFAULTS}})
        return {"ok": True}

    def _cast_logger(self):
        def progress(text, value=None):
            self._emit("caProgress", text=text, value=value)

        def log(message):
            self._log("info", "cast", message)
            self._emit("caLog", message=message)
        return progress, log

    def cast_package(self, text):
        """A Cast script package pasted or opened in the Cast tab (written by Claude). With a plan made before for
        the same title and narration, that plan comes back too, so it can be checked and rendered again."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        try:
            pkg = cast.load_package(text)
        except ValueError as ex:
            return {"ok": False, "error": str(ex)}
        return {"ok": True, "package": pkg, **self._cast_saved_plan(pkg)}

    def _cast_saved_plan(self, pkg):
        try:
            proj = self._cast_project(pkg["title"])
        except (OSError, ValueError):
            return {}
        if proj.get("script") != pkg["script"] or not proj.get("plan"):
            return {}
        return {"plan": [{k: v for k, v in p.items() if k != "seen"} for p in proj["plan"]], "thumbs": proj.get("thumbs", [])}

    def cast_open_package(self):
        picked = self._window.create_file_dialog(webview.FileDialog.OPEN, file_types=("Script package (*.json;*.txt)", "All files (*.*)"))
        if not picked:
            return {"ok": False, "cancelled": True}
        try:
            with open(picked[0], encoding="utf-8-sig") as f:
                return self.cast_package(f.read())
        except OSError as ex:
            return {"ok": False, "error": str(ex)}

    def cast_prepare(self, pkg, opts):
        """Step 2: find the photos and clips, narrate, time the words and choose a picture for every sentence."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        opts = {**self.CAST_DEFAULTS, **(opts or {})}
        self.cast_save(opts)
        if not pkg or pkg.get("kind") not in ("cast", "film"):
            return {"ok": False, "error": "Paste or open a script package first."}
        try:
            self._story_profile(opts)
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        if not self._run(self._cast_prepare_task, pkg, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _cast_eyes(self):
        return cast.Eyes(os.path.join(facebook.DATA_DIR, "models"))

    def _cast_project(self, title):
        with open(os.path.join(self._cast_folder(title), "project.json"), encoding="utf-8") as f:
            return json.load(f)

    def _cast_write(self, folder, proj):
        """Written whole to a temporary file first: a failed write never leaves a half project.json behind."""
        path = os.path.join(folder, "project.json")
        text = json.dumps(proj, ensure_ascii=False, indent=1)
        with open(path + ".tmp", "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(path + ".tmp", path)

    def _cast_prepare_task(self, pkg, opts):
        """Photos and clips (Commons, YouTube), who is in every shot, the voice (AI Studio), the word timing (Whisper)
        and a picture for every sentence. The plan is shown for checking before anything is rendered."""
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set
        progress, log = self._cast_logger()
        ffmpeg, ffprobe = self._tools()
        folder = self._cast_folder(pkg["title"])
        os.makedirs(folder, exist_ok=True)
        try:
            old = self._cast_project(pkg["title"])
        except (OSError, ValueError):
            old = {}
        src = cast.gather(pkg, folder, ffmpeg, ffprobe, log, progress, cancel, tmdb_key())
        eyes = self._cast_eyes()
        shots = cast.scan(pkg, folder, src, eyes, log, progress, cancel)
        voice = os.path.join(folder, "voice.wav")
        script = pkg["script"]
        words = old.get("words")
        if (not os.path.isfile(voice) or old.get("script") != script or old.get("voice") != opts["voice"]
                or old.get("voiceStyle") != opts["voiceStyle"]):
            root, profile = self._story_profile(opts)
            with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as s:
                chunks = story.narration_chunks([{"text": t} for t in story._sentences(script)])
                parts, todo = [], []
                for k, text in enumerate(chunks):
                    part = os.path.join(folder, f"voice_part{k + 1}.wav")
                    # a run that stopped halfway left its finished parts: keep each one whose words and voice match
                    key = json.dumps([text, opts["voice"], opts["voiceStyle"]], ensure_ascii=False)
                    try:
                        with open(part + ".txt", encoding="utf-8") as f:
                            done = f.read() == key and os.path.getsize(part) > 0
                    except OSError:
                        done = False
                    if done:
                        log(f"Voice part {k + 1}/{len(chunks)}: made before, kept")
                    else:
                        todo.append((k, text, part, key))
                    parts.append(part)

                def saved(i):  # one part is on disk: note what it says, so a later run keeps it
                    _k, _, part, key = todo[i]
                    with open(part + ".txt", "w", encoding="utf-8") as f:
                        f.write(key)
                    progress(f"Narrating in AI Studio ({len(chunks) - len(todo) + i + 1}/{len(chunks)} parts)…",
                             0.55 + 0.03 * (len(chunks) - len(todo) + i + 1) / len(chunks))

                if todo:
                    progress(f"Narrating in AI Studio ({len(chunks) - len(todo)}/{len(chunks)} parts)…", 0.55)
                    s.tts_many([(text, part) for _, text, part, _ in todo], opts["voice"], opts["voiceStyle"],
                               tabs=CAST_TTS_TABS, on_done=saved)
                story.join_audio(ffmpeg, parts, voice)
                for part in parts:
                    os.remove(part)
                    os.remove(part + ".txt")
            words = None
        if not words:
            progress("Timing the narration…", 0.58)
            _, words = self._stick_words(voice, log, "en")
            words = whatif.spell_words(words, script)
        planner = cast.Planner(pkg, src, shots, eyes, os.path.join(folder, "stills"))
        plan = planner.plan(planner.pieces(words, log), progress, cancel)
        progress("Making the preview pictures…", 0.96)
        thumbs = [planner.thumb(p) for p in plan]
        sheets = cast.review_sheets(plan, folder)
        log(f"Review sheets: {os.path.dirname(sheets[0])} ({len(sheets)} pictures)" if sheets else "No review sheets")
        self._cast_planner = (pkg["title"], planner)
        try:  # keep the Vietnamese lines of the last plan: a line with the same words is not translated again
            old = {p.get("text"): p["vi"] for p in self._cast_project(pkg["title"]).get("plan") or [] if p.get("vi")}
        except (OSError, ValueError):
            old = {}
        for p in plan:
            if old.get(p.get("text")):
                p["vi"] = old[p["text"]]
        self._cast_write(folder, {"title": pkg["title"], "script": script, "voice": opts["voice"],
                                  "voiceStyle": opts["voiceStyle"], "package": pkg, "words": [list(w) for w in words],
                                  "plan": plan, "thumbs": thumbs})
        with open(os.path.join(folder, "credits.txt"), "w", encoding="utf-8") as f:
            f.write("\n".join(cast.credits(src)))
        count = {k: sum(1 for p in plan if p["kind"] == k) for k in ("clip", "still", "photo", "missing")}
        film = sum(p["t1"] - p["t0"] for p in plan if p["kind"] == "clip") / max(1, plan[-1]["t1"])
        log(f"Plan: {len(plan)} pieces ({count['clip']} clips, {count['still']} film stills, {count['photo']} photos, "
            f"{count['missing']} with no matching picture), film plays {film:.0%} of {words[-1][1] / 60:.1f} min")
        progress("Plan ready: check the pictures, change any you don't like, then render", 1)
        self._emit("caPlan", plan=[{k: v for k, v in p.items() if k != "seen"} for p in plan], thumbs=thumbs)

    CAST_VI_CHUNK = 4000  # characters per request: Google's free endpoint takes up to 5000

    @staticmethod
    def _vi_lines(lines, log):
        """`lines` in Vietnamese with deep-translator, as the translator tool does: Google (free, no key), then
        MyMemory if Google fails. Lines go in chunks joined by newlines; a chunk that comes back with another line
        count is done line by line. None for a line nothing could translate."""
        from deep_translator import GoogleTranslator, MyMemoryTranslator
        engines = [("Google", GoogleTranslator(source="en", target="vi")),
                   ("MyMemory", MyMemoryTranslator(source="en-GB", target="vi-VN"))]

        def call(text):
            for name, eng in list(engines):
                if name == "MyMemory" and len(text) > 480:   # MyMemory takes 500 characters a request: go line by line
                    return None
                err = None
                for _ in range(2):
                    try:
                        got = eng.translate(text) or ""
                        if got.upper().startswith("MYMEMORY WARNING"):   # its daily free quota is used up
                            raise RuntimeError("free quota used up for today")
                        return got
                    except Exception as ex:  # noqa: BLE001 - network, quota, a blocked page: try again, then the next
                        err = ex
                        time.sleep(1.0)
                log(f"Vietnamese lines: {name} failed ({str(err).split('.')[0]})"
                    + (f", using {engines[1][0]}" if len(engines) > 1 else ""))
                engines.pop(0)
            return None

        out, chunk = [], []
        for line in lines + [None]:
            if line is not None and sum(len(x) + 1 for x in chunk) + len(line) < Api.CAST_VI_CHUNK:
                chunk.append(" ".join(line.split()))
                continue
            if chunk:
                got = call("\n".join(chunk))
                parts = [x.strip() for x in (got or "").split("\n")]
                out += parts if got and len(parts) == len(chunk) else [call(x) for x in chunk]
            chunk = [" ".join(line.split())] if line is not None else []
        return out

    def _cast_vi(self, plan, log=lambda _m: None, saved=lambda: None):
        """Each piece's `vi`: its narration in Vietnamese, shown under the words in the plan. Pieces that have one
        keep it. The Gemini skill (grabber-translator, then the API keys) goes first, 40 lines a request, and
        `saved()` runs after each request so the lines are kept even if the app closes; Google / MyMemory only
        for lines Gemini did not answer. True when anything was added."""
        todo = [p for p in plan if p.get("text") and not p.get("vi")]
        if not todo:
            return False
        added = False
        keys = gemini_keys()
        if smartcut and (gemini_web.ready() or keys):
            for a in range(0, len(todo), 40):
                part = todo[a:a + 40]
                more = smartcut.translate_lines(keys, [p["text"] for p in part], "vi", log) or []
                for p, line in zip(part, more):
                    if line:
                        p["vi"] = line
                        added = True
                if more:
                    saved()
        left = [p for p in todo if not p.get("vi")]
        if left:   # Gemini off or did not answer: Google, then MyMemory
            log(f"Vietnamese lines: {len(left)} left, asking Google Translate")
            for p, line in zip(left, self._vi_lines([p["text"] for p in left], log)):
                if line:
                    p["vi"] = line
                    added = True
        if not added:
            log("Vietnamese lines: no translation service answered")
        return added

    def cast_translate(self, title):
        """The plan's Vietnamese lines for a plan made before they existed (or after Change): filled in the
        background, saved in the project, sent back as caVi."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}

        def run():
            try:
                with self._cast_vi_lock:
                    plan = self._cast_project(title).get("plan") or []

                    def save():
                        # Gemini takes a while: merge into the project as it is now (a Change may have saved meanwhile)
                        proj = self._cast_project(title)
                        vi = {(p["t0"], p.get("text")): p["vi"] for p in plan if p.get("vi")}
                        for p in proj.get("plan") or []:
                            p.setdefault("vi", vi.get((p["t0"], p.get("text")), ""))
                            if not p["vi"]:
                                p.pop("vi")
                        self._cast_write(self._cast_folder(title), proj)
                        self._emit("caVi", title=title, vi=[p.get("vi", "") for p in proj["plan"]])

                    if self._cast_vi(plan, lambda m: self._log("warn", "cast", f"{title}: {m}"), save):
                        save()
            except (OSError, ValueError, KeyError) as ex:
                self._log("error", "cast", f"{title}: Vietnamese lines not made", str(ex))
        threading.Thread(target=run, daemon=True).start()
        return {"ok": True}

    CAST_VI_PROMPT = ("Translate these spoken lines of a video into natural spoken Vietnamese. Keep them short and "
                      "casual like someone talking. Answer with the lines only, one per line, each starting with its "
                      "number in square brackets exactly as given, e.g. [12] ...\n\n")

    def cast_vi_prompt(self, title):
        """Translate by hand: a prompt with the plan's lines that have no Vietnamese yet, numbered by piece, to paste
        in Gemini (or any chat)."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        try:
            plan = self._cast_project(title).get("plan") or []
        except (OSError, ValueError) as ex:
            return {"ok": False, "error": str(ex)}
        todo = [(i, " ".join(p["text"].split())) for i, p in enumerate(plan) if p.get("text") and not p.get("vi")]
        if not todo:  # all done: give every line, so a bad translation can be fixed the same way
            todo = [(i, " ".join(p["text"].split())) for i, p in enumerate(plan) if p.get("text")]
        return {"ok": True, "count": len(todo), "total": sum(1 for p in plan if p.get("text")),
                "prompt": self.CAST_VI_PROMPT + "\n".join(f"[{i}] {t}" for i, t in todo)}

    def cast_vi_apply(self, title, text):
        """Put the pasted answer to cast_vi_prompt into the plan ("[12] ..." lines) and save it."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        got = {}
        for line in (text or "").splitlines():
            m = re.match(r"^\s*[*_-]*\s*\[(\d+)\]\s*[*_]*\s*[.:)-]?\s*(.+?)\s*$", line)
            if m and m.group(2):
                got[int(m.group(1))] = m.group(2)
        if not got:
            return {"ok": False, "error": "No “[number] line” found in the text. Paste Gemini's whole answer."}
        try:
            with self._cast_vi_lock:
                proj = self._cast_project(title)
                plan = proj.get("plan") or []
                n = 0
                for i, line in got.items():
                    if 0 <= i < len(plan) and plan[i].get("text"):
                        plan[i]["vi"] = line
                        n += 1
                self._cast_write(self._cast_folder(title), proj)
        except (OSError, ValueError) as ex:
            return {"ok": False, "error": str(ex)}
        self._emit("caVi", title=title, vi=[p.get("vi", "") for p in plan])
        return {"ok": True, "applied": n, "left": sum(1 for p in plan if p.get("text") and not p.get("vi"))}

    def cast_change(self, title, index):
        """Another picture for one piece of the plan (the Change button under its preview)."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        if self._busy:
            return {"ok": False, "error": "Wait for the running task to finish."}
        try:
            proj = self._cast_project(title)
            plan = proj["plan"]
            index = int(index)
            if not 0 <= index < len(plan):
                raise ValueError("No such piece.")
            cached = getattr(self, "_cast_planner", None)
            if cached and cached[0] == title:
                planner = cached[1]
            else:  # the app was restarted: the shots and photos are kept on disk
                folder = self._cast_folder(title)
                with open(os.path.join(folder, "sources.json"), encoding="utf-8") as f:
                    src = json.load(f)
                eyes = self._cast_eyes()
                shots = cast.scan(proj["package"], folder, src, eyes, lambda _m: None, lambda *_a: None, lambda: False)
                planner = cast.Planner(proj["package"], src, shots, eyes, os.path.join(folder, "stills"))
                self._cast_planner = (title, planner)
            new = planner.change(plan, index)
        except (OSError, ValueError, KeyError, cast.CastError) as ex:
            return {"ok": False, "error": str(ex)}
        if not new:
            return {"ok": False, "error": "No other picture that matches what this piece needs: use My file."}
        plan[index] = new
        proj["thumbs"][index] = thumb = planner.thumb(new)
        self._cast_write(self._cast_folder(title), proj)
        return {"ok": True, "piece": {k: v for k, v in new.items() if k != "seen"}, "thumb": thumb}

    def cast_preview(self, title, index):
        """The full picture or video of one piece of the plan, for the preview popup (a click on its thumbnail)."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        try:
            plan = self._cast_project(title)["plan"]
            p = plan[int(index)]
        except (OSError, ValueError, KeyError, IndexError):
            return {"ok": False, "error": "No such piece."}
        url = lambda f: self._media.url_for(f) if f and os.path.isfile(f) else ""  # noqa: E731
        if p["kind"] == "thenNow":
            return {"ok": True, "kind": "pair", "then": url(p.get("then")), "now": url(p.get("now")), "text": p.get("text", "")}
        if not url(p.get("file")):
            return {"ok": False, "error": "This piece has no picture yet."}
        src = p.get("clip") if p["kind"] == "still" else p["file"]   # a film still: the clip it was taken from
        video = p["kind"] in ("clip", "still") and src and os.path.isfile(src)
        start = float(p.get("ss") or 0)
        return {"ok": True, "kind": "video" if video else "image", "url": url(src if video else p["file"]), "start": start,
                "end": start + p["t1"] - p["t0"], "length": p["t1"] - p["t0"], "editable": bool(video),
                "still": p["kind"] == "still", "text": p.get("text", "")}

    def cast_set_start(self, title, index, start):
        """The preview popup's Use this part: the clip (or the film still) now starts at `start` s of its video. The
        piece keeps its length, which is the time its words take."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        if self._busy:
            return {"ok": False, "error": "Wait for the running task to finish."}
        try:
            proj = self._cast_project(title)
            index = int(index)
            new = cast.set_start(proj["plan"][index], float(start), os.path.join(self._cast_folder(title), "stills"))
        except (OSError, ValueError, KeyError, IndexError, cast.CastError) as ex:
            return {"ok": False, "error": str(ex)}
        proj["plan"][index] = new
        proj["thumbs"][index] = thumb = cast.thumb(new)
        self._cast_write(self._cast_folder(title), proj)
        return {"ok": True, "piece": {k: v for k, v in new.items() if k != "seen"}, "thumb": thumb}

    def cast_use_file(self, title, index, half=None):
        """The user's own picture or video for one piece (the My file button): for a piece no source had a matching
        picture for, or one they want to replace."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        if self._busy:
            return {"ok": False, "error": "Wait for the running task to finish."}
        picked = self._window.create_file_dialog(webview.FileDialog.OPEN, file_types=(
            "Pictures and videos (*.jpg;*.jpeg;*.png;*.webp;*.mp4;*.mov;*.mkv;*.webm;*.m4v)", "All files (*.*)"))
        if not picked:
            return {"ok": False, "cancelled": True}
        return self._cast_use(title, index, picked[0], half)

    def cast_use_path(self, title, index, path, half=None):
        """A file dropped on a piece."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        if self._busy:
            return {"ok": False, "error": "Wait for the running task to finish."}
        if os.path.splitext(path or "")[1].lower() not in (".jpg", ".jpeg", ".png", ".webp", ".mp4", ".mov", ".mkv",
                                                            ".webm", ".m4v"):
            return {"ok": False, "error": "Drop a picture or a video."}
        return self._cast_use(title, index, path, half)

    def cast_use_url(self, title, index, url, half=None):
        """A picture dragged from the browser onto a piece: downloaded into the project's own/ folder."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        if self._busy:
            return {"ok": False, "error": "Wait for the running task to finish."}
        try:
            path = cast.download_own(url or "", os.path.join(self._cast_folder(title), "own"))
        except (OSError, ValueError, cast.CastError) as ex:
            return {"ok": False, "error": str(ex)}
        return self._cast_use(title, index, path, half)

    def _cast_use(self, title, index, path, half=None):
        """`half` ("then" or "now"): one side of a then & now piece; else the whole piece."""
        try:
            proj = self._cast_project(title)
            index = int(index)
            folder = self._cast_folder(title)
            new = (cast.own_half(proj["plan"][index], half, path, os.path.join(folder, "stills"), self._cast_eyes())
                   if half else cast.own_file(proj["plan"][index], path))
        except (OSError, ValueError, KeyError, IndexError, cast.CastError) as ex:
            return {"ok": False, "error": str(ex)}
        proj["plan"][index] = new
        proj["thumbs"][index] = thumb = cast.thumb(new)
        self._cast_write(self._cast_folder(title), proj)
        return {"ok": True, "piece": {k: v for k, v in new.items() if k != "seen"}, "thumb": thumb}

    def cast_render(self, title, opts):
        """Step 3: render the checked plan."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        opts = {**self.CAST_DEFAULTS, **(opts or {})}
        self.cast_save(opts)
        try:
            plan = self._cast_project(title)["plan"]
        except (OSError, ValueError, KeyError):
            return {"ok": False, "error": "Find the clips and make the plan first."}
        missing = [str(n + 1) for n, p in enumerate(plan) if p["kind"] == "missing"
                   or (p["kind"] == "thenNow" and not (p.get("then") and p.get("now")))]
        if missing:
            return {"ok": False, "error": "No picture yet for piece " + ", ".join(missing) + ": use My file on each."}
        if not self._run(self._cast_render_task, title, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _cast_render_task(self, title, opts):
        self._edit_cancel.clear()
        progress, log = self._cast_logger()
        ffmpeg, _ = self._tools()
        folder = self._cast_folder(title)
        proj = self._cast_project(title)
        dst = editor.unique_output(folder, safe_name(title, fallback="Cast", limit=100))
        duration = cast.render(ffmpeg, proj["plan"], proj["words"], os.path.join(folder, "voice.wav"), dst,
                               os.path.join(folder, "_work"), opts["captions"],
                               lambda v: progress("Putting the video together…", v), self._edit_cancel.is_set,
                               eyes=self._cast_eyes(), kind=proj.get("package", {}).get("kind", "cast"))
        proj = self._cast_project(title)  # the Short is cut from this video
        proj["video"] = dst
        self._cast_write(folder, proj)
        progress("Checking the video for black gaps…", 1)
        for n, at, length in cast.black_spots(ffmpeg, dst, proj["plan"]):
            log(f"Piece {n} goes black for {length:.1f} s at {int(at // 60)}:{int(at % 60):02d}: pick another picture "
                "for it (Change) and render again")
        self._log("success", "cast", f"{title}: {duration / 60:.1f} min video made", dst)
        self._notify("Cast video finished", f"{title} ({duration / 60:.1f} min)")
        self._emit("caDone", path=dst, name=os.path.basename(dst), duration=duration, title=title)

    def cast_thumbnail(self, title, opts):
        """YouTube thumbnails: split then & now pictures, one actor each (Film tab: cut from the film's scenes)."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        opts = {**self.CAST_DEFAULTS, **(opts or {})}
        self.cast_save(opts)
        try:
            film = self._cast_project(title)["package"].get("kind") == "film"
        except (OSError, ValueError, KeyError):
            return {"ok": False, "error": "Find the scenes and make the plan first."}
        if film:
            if not self._run(self._film_thumbnail_task, title):
                return {"ok": False, "error": "Another task is running."}
            return {"ok": True}
        try:
            proj = self._cast_project(title)
            cast.split_thumbnail_pairs(proj["package"], proj["plan"])
        except (OSError, ValueError, KeyError):
            return {"ok": False, "error": "Find the clips and make the plan first."}
        except cast.CastError as ex:
            return {"ok": False, "error": str(ex)}
        if not self._run(self._cast_split_thumbnail_task, title):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def cast_short(self, title, short=None, opts=None):
        """The "then & now" Short: a spoken hook, then every actor's film picture and age, a wipe, and today's picture
        and age. `short`: the package's "short" ({"hook", "cast"}) now in the tab, kept in the project (pasting it
        again would make the plan again); `opts`: the tab's voice settings, for the hook."""
        if not castshort:
            return {"ok": False, "error": "Not available in this edition."}
        try:
            proj = self._cast_project(title)
        except (OSError, ValueError):
            return {"ok": False, "error": "Find the clips and make the plan first."}
        try:
            castshort.lineup(proj["package"] if not isinstance(short, dict) else dict(proj["package"], short=short),
                             proj["plan"])
        except castshort.ShortError as ex:
            return {"ok": False, "error": str(ex)}
        if isinstance(short, dict) and proj["package"].get("short") != short:
            proj["package"]["short"] = short
            self._cast_write(self._cast_folder(title), proj)
        opts = {**self.CAST_DEFAULTS, **(load_settings().get("cast") or {}), **(opts or {})}
        try:
            self._story_profile(opts)
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        if not self._run(self._cast_short_task, title, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _cast_video(self, title, proj):
        """The rendered video of the project: the last render, else the newest video in its folder."""
        folder = self._cast_folder(title)
        if proj.get("video") and os.path.isfile(proj["video"]):
            return proj["video"]
        videos = [os.path.join(folder, f) for f in os.listdir(folder) if f.lower().endswith(".mp4")]
        return max(videos, key=os.path.getmtime) if videos else ""

    def _cast_short_hook(self, folder, pkg, opts, log, progress, cancel):
        """The hook's voice (AI Studio, made again only when its words or voice change) and its word timing."""
        work = os.path.join(folder, "_work", "short")
        os.makedirs(work, exist_ok=True)
        text = castshort.hook_text(pkg)
        voice, key_file = os.path.join(work, "hook_voice.wav"), os.path.join(work, "hook_voice.json")
        key = [text, opts["voice"], opts["voiceStyle"]]
        try:
            with open(key_file, encoding="utf-8") as f:
                old = json.load(f)
        except (OSError, ValueError):
            old = {}
        if old.get("key") != key or not os.path.isfile(voice):
            progress("Short: the hook's voice in AI Studio…", None)
            root, profile = self._story_profile(opts)
            with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as s:
                s.tts(text, voice, opts["voice"], opts["voiceStyle"])
            progress("Short: timing the hook…", None)
            _, words = self._stick_words(voice, log, "en")
            words = [list(w) for w in whatif.spell_words(words, text)]
            with open(key_file, "w", encoding="utf-8") as f:
                json.dump({"key": key, "words": words}, f, ensure_ascii=False)
        else:
            words = old["words"]
        log(f"Short hook: {text}")
        return voice, [tuple(w) for w in words]

    def _cast_short_picture(self, folder, proj):
        """What the hook pans across, and whether it is a thumbnail with its title on: the package's
        `short.picture`, else the video's thumbnail (the newest made in the app, else "<film> - thumbnail.jpg"
        beside the packages), else a wide scene of the film, else the first actor's film picture."""
        pkg, short = proj["package"], proj["package"].get("short")
        mine = short.get("picture") if isinstance(short, dict) else ""
        if mine and os.path.isfile(mine):
            return mine, "thumbnail" in os.path.basename(mine).lower()
        made = [os.path.join(folder, f) for f in os.listdir(folder)
                if "thumbnail" in f.lower() and f.lower().endswith((".jpg", ".jpeg", ".png", ".webp"))]
        packed = os.path.join(os.path.dirname(folder), "packages", f"{pkg['film']} - thumbnail.jpg")
        if made or os.path.isfile(packed):
            return (max(made, key=os.path.getmtime) if made else packed), True
        work = os.path.join(folder, "_work", "thumbnail")
        try:
            set_pic = cast.thumbnail_refs(pkg, proj["plan"], work, proj.get("words"))[1]
        except cast.CastError:
            set_pic = ""
        return set_pic or castshort.lineup(pkg, proj["plan"])[0][1], False

    def _cast_short_task(self, title, opts):
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set
        progress, log = self._cast_logger()
        ffmpeg, _ = self._tools()
        folder = self._cast_folder(title)
        proj = self._cast_project(title)
        voice, words = self._cast_short_hook(folder, proj["package"], opts, log, progress, cancel)
        picture, titled = self._cast_short_picture(folder, proj)
        log(f"Short: the hook pans across {os.path.basename(picture)}")
        yunet = smartcut.ensure_yunet(os.path.join(facebook.DATA_DIR, "models"))
        thens = self._cast_short_thens(folder, proj, progress)
        dst = editor.unique_output(os.path.join(folder, "Shorts"), f"{safe_name(title, fallback='Cast', limit=100)} Short")
        length = castshort.make(ffmpeg, proj["package"], proj["plan"], voice, words, picture, dst,
                                os.path.join(folder, "_work", "short"), yunet,
                                lambda v: progress("Short: then & now…", v), cancel, log, titled, thens)
        log(f"Short saved: {os.path.basename(dst)} ({length:.0f} s)")
        self._log("success", "cast", f"{title}: {length:.0f} s Short made", dst)
        progress(f"Short ready · {length:.0f} s", 1)
        self._emit("caShort", path=dst, name=os.path.basename(dst), duration=length)

    def _cast_short_thens(self, folder, proj, progress):
        """{actor id: their clearest close-up in the film} for the Short's THEN pictures: the ending's THEN is often a
        frame with the actor turned away or small in a wide shot."""
        import cv2
        pkg = proj["package"]
        try:
            with open(os.path.join(folder, "sources.json"), encoding="utf-8") as f:
                sources = json.load(f)
        except (OSError, ValueError):
            sources = {}
        progress("Short: looking for each actor's clearest face in the film…", None)
        eyes = self._cast_eyes()
        eyes.learn({c["id"]: cast.photo_files(sources, c["id"]) for c in pkg["cast"]})
        work = os.path.join(folder, "_work", "short_then")
        os.makedirs(work, exist_ok=True)
        ending = {p["who"]: p["then"] for p in proj["plan"]
                  if p.get("kind") == "thenNow" and p.get("who") and p.get("then") and os.path.isfile(p["then"])}
        picked = (pkg.get("short") or {}).get("then") if isinstance(pkg.get("short"), dict) else None
        out = {}
        for c in pkg["cast"]:
            if os.path.isfile((picked or {}).get(c["name"]) or ""):
                out[c["id"]] = picked[c["name"]]  # chosen by hand: {"then": {name: picture}} in the Short
                continue
            if not eyes.refs.get(c["id"]):
                continue  # their face is unknown: a "better" frame could be someone else
            old = cast.imread(ending[c["id"]]) if c["id"] in ending else None
            faces = sorted(eyes.faces(old, 0.8), key=lambda f: -f[1]) if old is not None else []
            share = faces[0][1] if faces and eyes.who_is(faces[0][0])[0] == c["id"] else 0
            if len(faces) > 1 and faces[1][1] > 0.4 * faces[0][1]:
                share = 0  # two big faces: the Short's crop may land on the other one
            img = cast.best_film_face(pkg, proj["plan"], c, eyes)
            new = sorted(eyes.faces(img, 0.8), key=lambda f: -f[1]) if img is not None else []
            if new and new[0][1] > share * 1.3:  # a clearly bigger face of them than the ending's THEN
                out[c["id"]] = os.path.join(work, f"{c['id']}.jpg")
                cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tofile(out[c["id"]])
        return out

    def _cast_split_thumbnail_task(self, title):
        """Cast tab: split then & now thumbnails, one actor each (film still | a shocking later photo, red arrow,
        the years big), no Flow. The user keeps the best one."""
        self._edit_cancel.clear()
        progress, log = self._cast_logger()
        ffmpeg, _ = self._tools()
        folder = self._cast_folder(title)
        proj = self._cast_project(title)
        pkg = proj["package"]
        try:
            with open(os.path.join(folder, "sources.json"), encoding="utf-8") as f:
                sources = json.load(f)
        except (OSError, ValueError):
            sources = {}
        eyes = self._cast_eyes()
        eyes.learn({c["id"]: cast.photo_files(sources, c["id"]) for c in pkg["cast"]})
        work = os.path.join(folder, "_work", "thumbnail")
        paths = []
        for k, (actor, pair) in enumerate(cast.split_thumbnail_pairs(pkg, proj["plan"])):
            progress(f"Thumbnail: {actor['name']}…", k / cast.SPLIT_THUMBS)
            now = cast.shock_photo(actor, (sources.get(actor["id"]) or {}).get("photos") or [], eyes, pkg.get("year"))
            dst = editor.unique_output(folder, safe_name(f"{title} thumbnail - {actor['name']}", fallback="Cast",
                                                         limit=120), ".jpg")
            then = cast.best_film_face(pkg, proj["plan"], actor, eyes)
            cast.split_thumbnail(ffmpeg, pair, actor, pkg, dst, work, now, eyes, then)
            log(f"Thumbnail saved: {os.path.basename(dst)}"
                + (f" (now: {os.path.basename(now)})" if now else " (now: the plan's ending)"))
            paths.append(dst)
        self._log("success", "cast", f"{title}: {len(paths)} thumbnails made", paths[0])
        progress(f"{len(paths)} thumbnails ready", 1)
        self._emit("caThumb", path=paths[0], name=os.path.basename(paths[0]))

    def _film_thumbnail_task(self, title):
        """Film tab: thumbnails cut from the film's own scenes in the plan (Phê Phim style), no Flow."""
        self._edit_cancel.clear()
        progress, log = self._cast_logger()
        ffmpeg, _ = self._tools()
        folder = self._cast_folder(title)
        proj = self._cast_project(title)
        progress("Thumbnail: looking for the best faces in the scenes…", None)
        paths = cast.film_thumbnails(ffmpeg, proj["package"], proj["plan"], self._cast_eyes(), folder,
                                     os.path.join(folder, "_work", "thumbnail"), proj.get("words"),
                                     name=safe_name(title, fallback="Film", limit=100))
        for p in paths:
            log(f"Thumbnail saved: {os.path.basename(p)}")
        self._log("success", "cast", f"{title}: {len(paths)} thumbnails made", paths[0])
        progress(f"{len(paths)} thumbnails ready", 1)
        self._emit("caThumb", path=paths[0], name=os.path.basename(paths[0]))

    def _cast_thumbnail_kit(self, title):
        """What Flow draws the thumbnail from: (work folder, prompt, reference pictures, the people, set picture).
        The prompt is also saved as prompt.txt."""
        proj = self._cast_project(title)
        pkg = proj["package"]
        work = os.path.join(self._cast_folder(title), "_work", "thumbnail")
        actors, set_pic, who = cast.thumbnail_refs(pkg, proj["plan"], work, proj.get("words"))
        prompt = cast.thumbnail_prompt(pkg, who, bool(set_pic))
        with open(os.path.join(work, "prompt.txt"), "w", encoding="utf-8") as f:
            f.write(prompt)
        return work, prompt, actors + ([set_pic] if set_pic else []), who, set_pic

    def cast_thumbnail_kit(self, title):
        """The "By hand" button: the prompt and references to make the thumbnail in Flow yourself, without waiting
        for the automatic thumbnail to fail."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        try:
            _, prompt, refs, _, _ = self._cast_thumbnail_kit(title)
        except (OSError, ValueError, KeyError):
            return {"ok": False, "error": "Find the clips and make the plan first."}
        except cast.CastError as ex:
            return {"ok": False, "error": str(ex)}
        return {"ok": True, "title": title, "prompt": prompt,
                "refs": [{"path": r, "url": self._media.url_for(r), "name": os.path.basename(r)} for r in refs]}

    def _cast_thumbnail_finish(self, title, picture, log=lambda _m: None):
        """The drawn picture (by Flow or by the user) cleaned of Flow's corner mark, with the title on it."""
        ffmpeg, _ = self._tools()
        folder = self._cast_folder(title)
        pkg = self._cast_project(title)["package"]
        work = os.path.join(folder, "_work", "thumbnail")
        os.makedirs(work, exist_ok=True)
        clean = os.path.join(work, "clean.jpg")
        story.clean_thumbnail(picture, clean)  # Flow's corner mark
        dst = editor.unique_output(folder, f"{safe_name(title, fallback='Cast', limit=100)} thumbnail", ".jpg")
        cast.thumbnail_title(ffmpeg, clean, dst, pkg, work)
        log(f"Thumbnail saved: {os.path.basename(dst)}")
        self._log("success", "cast", f"{title}: thumbnail made", dst)
        self._emit("caThumb", path=dst, name=os.path.basename(dst))
        return dst

    def cast_open_flow(self):
        """The thumbnail popup's "Open Flow": Google Flow in the default browser."""
        webbrowser.open("https://labs.google/fx/tools/flow")
        return {"ok": True}

    def cast_thumbnail_use(self, title, path=None, url=None):
        """The thumbnail popup's "Use my picture": the picture the user made in Flow - a file (dropped, or picked in
        a dialog when no path) or a picture dragged straight from Flow's page (`url`). Flow's watermark is removed
        and the title goes on."""
        if not cast:
            return {"ok": False, "error": "Not available in this edition."}
        if url:
            try:
                path = cast.download_own(url, os.path.join(self._cast_folder(title), "_work", "thumbnail"))
            except (OSError, ValueError, cast.CastError) as ex:
                return {"ok": False, "error": str(ex)}
        if not path:
            picked = self._window.create_file_dialog(webview.FileDialog.OPEN, file_types=(
                "Pictures (*.jpg;*.jpeg;*.png;*.webp)", "All files (*.*)"))
            if not picked:
                return {"ok": False, "cancelled": True}
            path = picked[0]
        try:
            dst = self._cast_thumbnail_finish(title, path)
        except (OSError, ValueError, KeyError, cast.CastError, RuntimeError) as ex:
            return {"ok": False, "error": str(ex)}
        return {"ok": True, "path": dst, "name": os.path.basename(dst), "url": self._media.url_for(dst)}

    def _stick_root(self):
        return os.path.join(load_settings().get("dir") or DEFAULT_DIR, "Stickman video")

    def stick_state(self):
        if not stickman:
            return {"ok": False, "error": "Not available in this edition."}
        s = load_settings()
        root = s.get("ttChromeRoot") or ""
        try:
            profiles = [{"dir": p["dir"], "name": p["name"]} for p in tiktok.list_profiles(root)] if root else []
        except (OSError, ValueError, tiktok.PostError):
            profiles = []
        return {"ok": True, "opts": {**self.STICK_DEFAULTS, **(s.get("stickman") or {})}, "profiles": profiles,
                "chromeRoot": bool(root), "gemini": len(gemini_keys(s)),
                "palettes": [{"id": k, "label": v["label"],
                              "colors": ["#%02x%02x%02x" % v[c] for c in ("top", "accent", "shirt")]}
                             for k, v in stickman.PALETTES.items()],
                "scenes": stickman.SCENES, "icons": stickman.ICONS, "moods": stickman.MOODS,
                "characters": self._story_characters() if story else [],
                "paintStyles": [{"id": k, "label": v[0]} for k, v in stickman.PAINT_STYLES.items()]}

    def stick_save(self, opts):
        save_setting("stickman", {**self.STICK_DEFAULTS,
                                  **{k: v for k, v in (opts or {}).items() if k in self.STICK_DEFAULTS}})
        return {"ok": True}

    def stick_pick_voice(self):
        picked = self._window.create_file_dialog(
            webview.FileDialog.OPEN, file_types=("Audio files (*.wav;*.mp3;*.m4a;*.aac;*.ogg;*.flac)", "All files (*.*)"))
        return {"ok": True, "path": picked[0]} if picked else {"ok": False, "cancelled": True}

    def stick_plan(self, script, opts):
        if not stickman:
            return {"ok": False, "error": "Not available in this edition."}
        opts = {**self.STICK_DEFAULTS, **(opts or {})}
        self.stick_save(opts)
        script = (script or "").strip()
        from_file = opts["voiceSource"] == "file" and os.path.isfile(opts.get("voiceFile") or "")
        if len(script.split()) < 5 and not from_file:
            return {"ok": False, "error": "Paste the script first, or choose your voice file (its words become the script)."}
        if opts["pictures"] == "painted" and not opts.get("character"):
            return {"ok": False, "error": "Choose the stick figure character first (or draw one in Flow)."}
        if not self._run(self._stick_plan_task, script, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _stick_logger(self):
        def progress(text, value=None):
            self._emit("skProgress", text=text, value=value)

        def log(message):
            self._log("info", "stickman", message)
            self._emit("skLog", message=message)
        return progress, log

    def _stick_words(self, wav, log, lang=None):
        segs, _ = smartcut.transcribe(wav, "small", os.path.join(facebook.DATA_DIR, "models"), lang,
                                      lambda _v: None, self._edit_cancel.is_set, log)
        return segs, [(w["start"], w["end"], w["word"]) for seg in segs for w in seg["words"]]

    def _stick_plan_task(self, script, opts):
        self._edit_cancel.clear()
        progress, log = self._stick_logger()
        if len(script.split()) < 5:  # no script: the voice file's own words
            progress("Listening to the voice file…", None)
            ffmpeg, _ = self._tools()
            wav = os.path.join(facebook.DATA_DIR, "stickman_listen.wav")
            r = editor._run([ffmpeg, "-hide_banner", "-v", "error", "-y", "-i", opts["voiceFile"], "-ac", "1",
                             "-ar", "16000", wav])
            if r.returncode != 0:
                raise RuntimeError("Can't read the voice file: " + r.stderr.strip()[-200:])
            segs, _ = self._stick_words(wav, log)
            script = " ".join(seg["text"].strip() for seg in segs).strip()
            self._emit("skScript", script=script)
        progress("Picking a scene for every sentence…", None)
        local = smartcut.DEFAULT_LLM if smartcut and smartcut.DEFAULT_LLM in (smartcut.ollama_models() or []) else ""
        if opts["pictures"] == "painted":  # Flow paints the scenes: a picture description for each, 16:9
            _, char = self._story_character(opts["character"])
            scenes, engine_name = story.plan_scenes(script, char, gemini_keys(), local, False, log, "16:9",
                                                    cast_scenes=True)
            for sc in scenes:  # a long YouTube video: no TikTok hook card or burst words over the pictures
                sc["title"], sc["pop"] = "", ""
        else:
            scenes, engine_name = stickman.plan(script, gemini_keys(), local, log)
        log(f"{len(scenes)} scenes planned with {engine_name}")
        self._emit("skScenes", scenes=scenes, engine=engine_name, kind=opts["pictures"])

    def stick_render(self, title, scenes, opts):
        if not stickman:
            return {"ok": False, "error": "Not available in this edition."}
        scenes = [s for s in (scenes or []) if (s.get("text") or "").strip()]
        if not scenes:
            return {"ok": False, "error": "Split the script into scenes first."}
        opts = {**self.STICK_DEFAULTS, **(opts or {})}
        self.stick_save(opts)
        if opts["voiceSource"] == "file" and not os.path.isfile(opts.get("voiceFile") or ""):
            return {"ok": False, "error": "Choose your voice file, or let AI Studio read the script."}
        if opts["music"] == "file" and not os.path.isfile(opts.get("musicFile") or ""):
            return {"ok": False, "error": "Choose the music file, or pick another music option."}
        painted = opts["pictures"] == "painted"
        if painted and not opts.get("character"):
            return {"ok": False, "error": "Choose the stick figure character first (or draw one in Flow)."}
        if painted or opts["voiceSource"] == "studio" or opts["music"] == "flow":
            try:
                self._story_profile(opts)
            except RuntimeError as ex:
                return {"ok": False, "error": str(ex)}
        task = self._stick_paint_task if painted else self._stick_render_task
        if not self._run(task, (title or "").strip() or "Stickman", scenes, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _stick_render_task(self, title, scenes, opts):
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set
        progress, log = self._stick_logger()
        ffmpeg, ffprobe = self._tools()
        folder = os.path.join(self._stick_root(), safe_name(title, fallback="Stickman", limit=80))
        os.makedirs(folder, exist_ok=True)
        pj = os.path.join(folder, "project.json")
        try:
            with open(pj, encoding="utf-8") as f:
                old = json.load(f)
        except (OSError, ValueError):
            old = {}
        narration = " ".join(s["text"].strip() for s in scenes)
        voice = os.path.join(folder, "voice.wav")
        source = opts["voiceFile"] if opts["voiceSource"] == "file" else f"studio:{opts['voice']}"
        need_voice = not os.path.isfile(voice) or old.get("narration") != narration or old.get("voiceFrom") != source
        if opts["voiceSource"] == "file" and need_voice:
            r = editor._run([ffmpeg, "-hide_banner", "-v", "error", "-y", "-i", opts["voiceFile"], "-ac", "1",
                             "-ar", "48000", voice])
            if r.returncode != 0:
                raise RuntimeError("Can't read the voice file: " + r.stderr.strip()[-200:])
            need_voice = False
        music = None
        if opts["music"] == "file":
            music = "music" + os.path.splitext(opts["musicFile"])[1].lower()
            shutil.copyfile(opts["musicFile"], os.path.join(folder, music))
        elif opts["music"] == "flow":
            music = "music.wav"
        need_music = opts["music"] == "flow" and (not os.path.isfile(os.path.join(folder, music))
                                                  or old.get("musicPrompt") != opts["musicPrompt"])
        if need_voice or need_music:
            root, profile = self._story_profile(opts)
            with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as s:
                if need_voice:
                    parts = []
                    chunks = story.narration_chunks(scenes)
                    for k, text in enumerate(chunks):
                        progress(f"Narrating in AI Studio ({k + 1}/{len(chunks)})…", 0.02 + 0.2 * k / len(chunks))
                        parts.append(s.tts(text, os.path.join(folder, f"voice_part{k + 1}.wav"), opts["voice"],
                                           opts["voiceStyle"]))
                    story.join_audio(ffmpeg, parts, voice)
                    for part in parts:
                        os.remove(part)
                if need_music:
                    progress("Making the background music in Flow Music…", 0.25)
                    s.music(opts["musicPrompt"], os.path.join(folder, music))
        log(f"Narration: {story.audio_length(ffprobe, voice):.1f} s")
        project = {"title": title, "narration": narration, "voice": "voice.wav", "voiceFrom": source, "music": music,
                   "musicPrompt": opts["musicPrompt"], "scenes": scenes,
                   "options": {"palette": opts["palette"], "captions": bool(opts["captions"]), "musicVolume": 0.22,
                               "minLength": 62 if opts["length"] == "long" else 0}}
        with open(pj, "w", encoding="utf-8") as f:
            json.dump(project, f, ensure_ascii=False, indent=1)
        progress("Timing the scenes on the narration…", 0.3)
        _, words = self._stick_words(voice, log)
        dst = editor.unique_output(folder, safe_name(title, fallback="Stickman", limit=100))
        res = stickman.render(ffmpeg, ffprobe, folder, words, dst,
                              lambda v: progress("Drawing the frames…", 0.35 + 0.65 * v), cancel, log)
        self._log("success", "stickman", f"{title}: {res['duration']:.0f} s video made", dst)
        self._notify("Stickman video finished", f"{title} ({res['duration']:.0f} s)")
        self._emit("skDone", path=dst, name=os.path.basename(dst), duration=res["duration"], title=title)

    def stick_make_character(self, name, description, opts):
        """A stick figure character for the painted stickman videos, drawn in Flow (kept with the Story characters)."""
        if not stickman or not story:
            return {"ok": False, "error": "Not available in this edition."}
        if not (name or "").strip() or not (description or "").strip():
            return {"ok": False, "error": "Write the character's name and looks first."}
        opts = {**self.STICK_DEFAULTS, **(opts or {})}
        self.stick_save(opts)
        try:
            self._story_profile(opts)
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        if not self._run(self._stick_character_task, name.strip(), description.strip(), opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _stick_character_task(self, name, description, opts):
        self._edit_cancel.clear()
        progress, log = self._stick_logger()
        style = (stickman.PAINT_STYLES.get(opts.get("paintStyle")) or stickman.PAINT_STYLES["dark"])[1]
        slug = self._draw_character(name, stickman.paint_character(description), style, opts, progress, log)
        self._emit("skCharacter", slug=slug, characters=self._story_characters())

    def _stick_paint_task(self, title, scenes, opts):
        """Painted stickman video (16:9, as long as the narration): Flow paints every scene with the stick figure
        character, then the Story pipeline narrates, times and renders it."""
        self._edit_cancel.clear()
        cancel = self._edit_cancel.is_set
        progress, log = self._stick_logger()
        sopts = {**self.STORY_DEFAULTS,
                 **{k: opts[k] for k in ("profile", "voice", "voiceStyle", "music", "musicPrompt", "musicFile",
                                         "captions", "motion", "voiceSource", "voiceFile")},
                 "character": opts["character"], "artStyle": stickman.PAINT_STYLE, "frame": "16:9", "stock": False,
                 "sceneMotion": False, "length": "short", "captionPos": opts.get("captionPos") or "bottom",
                 "flowAgent": opts.get("flowAgent", True)}
        if not self._chrome_lock.acquire(blocking=False):
            progress("Waiting for Chrome (another task is using it)…")
            self._chrome_lock.acquire()
        try:
            ctx = self._story_prepare(title, opts["character"], scenes, sopts, progress, log, cancel,
                                      root_dir=self._stick_root())
        finally:
            self._chrome_lock.release()
        res = self._story_finish(ctx, progress, log, cancel)
        thumb = self._stick_thumbnail(ctx, title, progress, log, cancel) if opts.get("thumbnail") else ""
        self._emit("skDone", path=res["path"], name=os.path.basename(res["path"]), duration=res["duration"], title=title,
                   thumbnail=thumb)

    def _stick_thumbnail(self, ctx, title, progress, log, cancel):
        """A 16:9 YouTube thumbnail for the painted stickman video: Gemini looks at the scene pictures and the
        narration, picks the strongest picture and writes the prompt with a short hook; Flow draws it with that picture
        (and the character sheet) as references. Returns its path, or "" (the video is kept either way)."""
        import cv2
        keys = gemini_keys()
        if not hashtags.key_list(keys):
            log("Thumbnail: skipped - it needs a Gemini key (Settings tab)")
            return ""
        folder, opts = ctx["folder"], ctx["opts"]
        with open(os.path.join(folder, "project.json"), encoding="utf-8") as f:
            project = json.load(f)
        pics = [os.path.join(folder, s["image"]) for s in project["scenes"] if s.get("image")]
        pics = [p for p in pics if os.path.isfile(p)]
        if not pics:
            log("Thumbnail: no scene picture to start from")
            return ""
        tmp = tempfile.mkdtemp(prefix="grabber-thumb-")
        try:
            frames = []  # up to 10 pictures spread over the story, small JPEGs for Gemini
            for k, p in enumerate(pics[i * len(pics) // 10] for i in range(min(10, len(pics)))):
                img = story.read_image(p)
                small = os.path.join(tmp, f"f{k}.jpg")
                story.write_image(small, cv2.resize(img, (1280, round(1280 * img.shape[0] / img.shape[1])),
                                                    interpolation=cv2.INTER_AREA))
                frames.append(small)
            progress("Thumbnail: Gemini looks at the pictures…", None)
            plan = stickman.youtube_thumbnail_plan(keys, title, project.get("narration", ""), frames, log)
            if not plan:
                log("Thumbnail: no Gemini key answered")
                return ""
            idx, text, prompt = plan
            log(f'Thumbnail: picture {idx + 1}/{len(frames)} as the reference, hook "{text}"')
            _, char = self._story_character(opts["character"])
            sheet = os.path.join(self._story_root(), "Characters", opts["character"], char.get("sheet") or "")
            refs = [frames[idx]] + ([sheet] if char.get("sheet") and os.path.isfile(sheet) else [])
            raw = os.path.join(tmp, "thumbnail.jpg")
            root, profile = self._story_profile(opts)
            if not self._chrome_lock.acquire(blocking=False):
                progress("Thumbnail: waiting for Chrome (another task is using it)…", None)
                self._chrome_lock.acquire()
            try:
                with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as s:
                    progress("Thumbnail: Flow draws it…", None)
                    _, failed = s.flow_pictures([(prompt, raw)], refs=refs, ratio="16:9")
            finally:
                self._chrome_lock.release()
            if failed or not os.path.isfile(raw):
                log("Thumbnail: Flow could not draw it")
                return ""
            clean = os.path.join(tmp, "clean.jpg")
            story.clean_thumbnail(raw, clean)  # Flow's corner mark
            dst = editor.unique_output(folder, f"{safe_name(title, fallback='video', limit=100)} thumbnail", ".jpg")
            img = story.read_image(clean)  # YouTube: 1280 x 720, under 2 MB
            story.write_image(dst, cv2.resize(img, (1280, 720), interpolation=cv2.INTER_AREA))
            log(f"Thumbnail saved: {os.path.basename(dst)}")
            return dst
        except (editor.Cancelled, labs.Cancelled, story.Cancelled):
            raise
        except Exception as ex:  # noqa: BLE001 - the video is done: a thumbnail that fails only says so
            log(f"Thumbnail failed: {str(ex)[:200]}")
            return ""
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    UNUSUAL_WAITS = [180, 300, 600, 900, 1200]  # seconds: the pauses when Flow reports unusual activity

    def _story_prepare(self, title, slug, scenes, opts, progress, log, cancel, root_dir=None):
        """The Chrome part of a story (voice, music, pictures) plus the pictures' clean-up and the stock footage."""
        ffmpeg, ffprobe = self._tools()
        root, profile = self._story_profile(opts)
        char_dir, char = self._story_character(slug)
        refs = [os.path.join(char_dir, char["sheet"])] if char_dir else []
        style = char.get("style") or opts.get("artStyle") or story.DEFAULT_STYLE
        folder = os.path.join(root_dir or self._story_root(), safe_name(title, fallback="Story", limit=80))
        os.makedirs(os.path.join(folder, "images", "original"), exist_ok=True)
        pj = os.path.join(folder, "project.json")
        old = {}
        if os.path.isfile(pj):
            try:
                with open(pj, encoding="utf-8") as f:
                    old = json.load(f)
            except (OSError, ValueError):
                old = {}
        old_prompts = {s.get("prompt"): s.get("original") for s in old.get("scenes") or []}
        ratio = "16:9" if opts.get("frame") == "16:9" else "9:16"
        narration = " ".join(s["text"].strip() for s in scenes)
        voice = os.path.join(folder, "voice.wav")
        need_voice = not os.path.isfile(voice) or old.get("narration") != narration or old.get("voiceName") != opts["voice"]
        voice_file = opts["voiceFile"] if opts.get("voiceSource") == "file" else ""  # the painted stickman's own voice
        if voice_file:
            if not os.path.isfile(voice) or old.get("voiceFrom") != voice_file:
                r = editor._run([ffmpeg, "-hide_banner", "-v", "error", "-y", "-i", voice_file, "-ac", "1", "-ar", "48000",
                                 voice])
                if r.returncode != 0:
                    raise RuntimeError("Can't read the voice file: " + r.stderr.strip()[-200:])
            need_voice = False

        music = None
        if opts["music"] == "file":
            music = "music" + os.path.splitext(opts["musicFile"])[1].lower()
            shutil.copyfile(opts["musicFile"], os.path.join(folder, music))
        elif opts["music"] == "flow":
            music = "music.wav"
        need_music = opts["music"] == "flow" and (not os.path.isfile(os.path.join(folder, music))
                                                  or old.get("musicPrompt") != opts["musicPrompt"])
        project = {"title": title, "character": slug, "narration": narration, "voice": "voice.wav", "voiceName": opts["voice"],
                   **({"voiceFrom": voice_file} if voice_file else {}),
                   "music": music, "musicPrompt": opts["musicPrompt"], "flowProject": old.get("flowProject"),
                   "options": {"captions": bool(opts["captions"]), "musicVolume": 0.22, "motion": opts["motion"],
                               "minLength": 62 if opts["length"] == "long" and ratio == "9:16" else 0,  # 16:9: as long
                               "captionPos": opts["captionPos"],  # as the narration
                               **({"width": 1920, "height": 1080} if ratio == "16:9" else {})},
                   "scenes": scenes}

        def save():
            with open(pj, "w", encoding="utf-8") as f:
                json.dump(project, f, ensure_ascii=False, indent=1)
        save()
        # stock footage first (Pixabay + Gemini, no Chrome): Flow then draws only the scenes that show a picture
        if opts.get("stock") and pixabay_key():
            self._story_stock(folder, scenes, old, pixabay_key(), lambda text, _v=None: progress(text, None), log, save)
        jobs = []
        for i, s in enumerate(scenes):
            s["prompt"] = story.scene_prompt(s, None if s.get("noCast") else char, style, ratio)
            reuse = old_prompts.get(s["prompt"])
            if reuse and os.path.isfile(os.path.join(folder, reuse)):  # same picture asked as last time: keep it
                s["original"] = reuse
                continue
            if s.get("stock"):  # its footage plays instead of a picture
                s.pop("original", None)
                continue
            s["original"] = os.path.join("images", "original", f"{i + 1:03d}.jpg")
            jobs.append((s["prompt"], os.path.join(folder, s["original"])))
        no_cast = {s["prompt"] for s in scenes if s.get("noCast")}  # drawn without the character sheet
        if sum(1 for s in scenes if s.get("stock")):
            log(f"Flow draws {len(jobs)} picture(s): {sum(1 for s in scenes if s.get('stock'))} scene(s) use stock "
                "footage instead")
        save()

        if need_voice or need_music or jobs:
            shots = os.path.join(facebook.DATA_DIR, "story_shots")
            with labs.Session(root, profile, shots, log, cancel) as s:
                if need_voice:
                    parts = []
                    chunks = story.narration_chunks(scenes)
                    for k, text in enumerate(chunks):
                        progress(f"Narrating in AI Studio ({k + 1}/{len(chunks)})…", 0.02 + 0.08 * k / len(chunks))
                        parts.append(s.tts(text, os.path.join(folder, f"voice_part{k + 1}.wav"), opts["voice"], opts["voiceStyle"]))
                    story.join_audio(ffmpeg, parts, voice)
                    for part in parts:
                        os.remove(part)
                    log(f"Narration ready: {story.audio_length(ffprobe, voice):.1f} s")
                if need_music:
                    progress("Making the background music in Flow Music…", 0.11)
                    s.music(opts["musicPrompt"], os.path.join(folder, music))
                if jobs:
                    total = sum(1 for s in scenes if s.get("original"))  # stock footage scenes have no picture
                    done = [total - len(jobs)]  # pictures kept from an earlier run that stopped

                    def picture(_p, _d):
                        done[0] += 1
                        progress(f"Pictures {done[0]}/{total}…", 0.15 + 0.55 * done[0] / total)

                    def flow_project(url):  # kept right away: a run that stops continues in the same Flow project
                        project["flowProject"] = url
                        save()
                    if done[0]:
                        log(f"Continuing: {done[0]} of {total} pictures are already done")
                    progress(f"Pictures {done[0]}/{total}…", 0.15 + 0.55 * done[0] / total)
                    def draw(js, agent):  # the scenes without the main character first: no sheet attached yet
                        failed = []
                        for group, group_refs in (([j for j in js if j[0] in no_cast], []),
                                                  ([j for j in js if j[0] not in no_cast], refs)):
                            if group:
                                failed += s.flow_pictures(group, group_refs, project.get("flowProject"), ratio,
                                                          hires=opts.get("hires", True), on_picture=picture,
                                                          on_project=flow_project, agent=agent)[1]
                        return failed
                    for attempt, wait in enumerate(self.UNUSUAL_WAITS + [None]):
                        try:
                            failed = draw(jobs, bool(opts.get("flowAgent")))
                            break
                        except labs.LabsError as ex:
                            # Flow lets pictures through again after a pause: wait, then go on with the pictures
                            # still missing in the same project (the saved ones are kept)
                            if "unusual activity" not in str(ex) or wait is None:
                                raise
                            log(f"Flow reports unusual activity ({done[0]} of {total} pictures done) - waiting "
                                f"{wait // 60} minutes, then going on with the rest (pause {attempt + 1} of "
                                f"{len(self.UNUSUAL_WAITS)})")
                            for left in range(wait, 0, -1):
                                if cancel():
                                    raise labs.Cancelled() from None
                                if left % 10 == 0:
                                    progress(f"Pictures {done[0]}/{total} - Flow asked for a pause, going on in "
                                             f"{left // 60}:{left % 60:02d}…", 0.15 + 0.55 * done[0] / total)
                                time.sleep(1)
                            jobs = [j for j in jobs if not os.path.isfile(j[1])]
                    if failed:
                        log(f"{len(failed)} picture(s) failed - trying them once more")
                        failed = draw(failed, False)
                    if failed:
                        raise RuntimeError(f"Flow could not draw {len(failed)} scene(s). Change their description and "
                                           "render again - the finished pictures are kept.")
        progress("Removing the corner mark…" if opts["removeMark"] else "Preparing the pictures…", 0.72)
        for s in scenes:
            if not s.get("original"):  # a stock footage scene
                s.pop("image", None)
            elif opts["removeMark"]:
                s["image"] = os.path.join("images", "clean", os.path.basename(s["original"]))
                story.clean_file(os.path.join(folder, s["original"]), os.path.join(folder, s["image"]))
            else:
                s["image"] = s["original"]
        save()
        if opts.get("sceneMotion"):
            self._story_motion(folder, scenes, root, profile, opts, progress, log, cancel, save)
        return {"title": title, "folder": folder, "voice": voice, "opts": opts}

    def _flow_edits(self, src, jobs, root, profile, opts, log, cancel, what):
        """Flow edits of the picture `src` ([(prompt, dst)]), in a new Flow project. "Unusual activity" is tried again
        after a minute (the user's experience: Flow lets pictures through again then), up to 3 times.
        False when Chrome itself does not answer (the caller stops asking it)."""
        shots = os.path.join(facebook.DATA_DIR, "story_shots")
        for attempt in range(3):
            jobs = [j for j in jobs if not os.path.isfile(j[1])]
            if not jobs or cancel():
                return
            try:
                with labs.Session(root, profile, shots, log, cancel) as sess:
                    sess.flow_pictures(jobs, [src], None, opts.get("frame") or "9:16", hires=opts.get("hires", True))
            except (tiktok.ChromeBusy, tiktok.PostError) as ex:
                log(f"{what} stays still ({str(ex)[:160]})")
                return False
            except labs.LabsError as ex:
                if "unusual activity" not in str(ex) or attempt == 2:
                    log(f"{what} stays still ({str(ex)[:120]})")
                    return
                log("Flow reports unusual activity - waiting a minute, then trying again")
                for _ in range(65):
                    if cancel():
                        return
                    time.sleep(1)

    MOTION_KEEP = ("Edit the reference picture into the next frame of a hand-drawn animation. Keep exactly the same "
                   "drawing style, line art, colors, lighting, framing and camera angle, the same background, and "
                   "every character's face, body and clothes. Nothing is added or removed. ")
    MOTION_WHEN = ("A split second later", "A moment later, a little further than a small step",
                   "A moment after that, further still", "Later still, the furthest along")
    MOTION_LOOK = {
        "calm": "only tiny, natural movements: the characters breathe, blink, their hair and clothes stir, light and "
                "smoke drift softly. Bodies stay in place.",
        "normal": "the characters' heads, arms and hands move as they keep doing what they are doing, and loose things "
                  "(papers, smoke, sparks, rain, clouds, lightning, flames, water, leaves) shift.",
        "action": "the action goes on: bodies, arms and legs move clearly as they keep doing what they are doing, and "
                  "flying things (dust, sparks, debris, water, smoke, flames) move along fast."}

    def _story_motion(self, folder, scenes, root, profile, opts, progress, log, cancel, save):
        """Scene motion: Flow draws every picture scene 1-4 more times, "a split second later" - few for a calm
        scene, more for action or a long scene (story.motion_level / motion_extra) - and the render loops the drawings.
        `flowTabs` scenes at a time, each in its own Flow tab, drawn side by side; a scene whose tab fails is tried
        again on its own (with the minute's wait on "unusual activity"). Never stops the story: a scene whose drawings
        fail stays still."""
        os.makedirs(os.path.join(folder, "images", "motion"), exist_ok=True)

        def fresh(rel, src):  # drawn from this very picture
            p = os.path.join(folder, rel)
            return os.path.isfile(p) and os.path.getmtime(p) >= os.path.getmtime(src)
        work = []  # (scene index, its picture, the drawing files, the jobs still to draw, level)
        for i, s in enumerate(scenes):
            if s.get("stock"):
                continue
            s.pop("motion", None)
            src = os.path.join(folder, s["original"])
            name = os.path.splitext(os.path.basename(s["original"]))[0]
            level = story.motion_level(s)
            extra = story.motion_extra(s, level)
            tag = {"calm": "c", "action": "a"}.get(level, "")  # "normal" keeps the names drawings had before
            files = [os.path.join("images", "motion", f"{name}_{tag}{n}.jpg") for n in range(1, extra + 1)]
            steps = [f"{self.MOTION_WHEN[n]}: {self.MOTION_LOOK[level]}" for n in range(extra)]
            jobs = [(self.MOTION_KEEP + step, os.path.join(folder, f)) for f, step in zip(files, steps)
                    if not fresh(f, src)]
            work.append((i, src, files, jobs, level))
        tabs = max(1, min(4, int(opts.get("flowTabs") or 1)))
        todo = [w for w in work if w[3]]
        if todo and len(work) > len(todo):
            log(f"Scene motion: {len(work) - len(todo)} scene(s) already drawn")
        if todo:
            log(f"Scene motion: {len(todo)} scene(s), {tabs} at a time")
        for k in range(0, len(todo), tabs):
            if cancel():
                break
            part = todo[k:k + tabs]
            names = ", ".join(str(i + 1) for i, *_ in part)
            progress(f"Scene motion: scene{'s' if len(part) > 1 else ''} {names} ({k + len(part)}/{len(todo)})…", None)
            failed = {g: "" for g in range(len(part))}
            if tabs > 1:
                try:
                    with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, cancel) as sess:
                        failed = sess.flow_pictures_tabs([(src, jobs) for _, src, _, jobs, _ in part],
                                                         opts.get("frame") or "9:16", hires=opts.get("hires", True))
                except labs.Cancelled:
                    raise
                except (tiktok.ChromeBusy, tiktok.PostError) as ex:  # Chrome itself: asking again only waits longer
                    log(f"Scene motion stopped: {str(ex)[:160]} The other scenes stay still.")
                    break
                except Exception as ex:  # noqa: BLE001 - Chrome / Flow trouble: every scene of the group, one by one
                    log(f"Scene motion: the tabs stopped ({str(ex)[:120]}) - drawing these scenes one by one")
                for g, why in failed.items():
                    if why:
                        log(f"Scene motion: scene {part[g][0] + 1} again on its own ({why[:100]})")
            chrome_ok = True
            for g in failed:  # one by one: what the tabs did not draw (or every scene, with one tab)
                i, src, files, jobs, _ = part[g]
                if cancel():
                    break
                if self._flow_edits(src, jobs, root, profile, opts, log, cancel, f"Scene motion: scene {i + 1}") is False:
                    chrome_ok = False
                    break
            for i, src, files, _, _ in part:
                if all(fresh(f, src) for f in files):
                    scenes[i]["motion"] = files
            save()
            if not chrome_ok:
                log("Scene motion stopped: Chrome is not answering. The other scenes stay still.")
                break
        for i, src, files, jobs, _ in work:
            if not jobs:
                scenes[i]["motion"] = files
        save()
        log(f"Scene motion: {sum(1 for s in scenes if s.get('motion'))} of {len(work)} picture scenes move")

    def _story_finish(self, ctx, progress, log, cancel):
        """The local part of a story: time the scenes on the narration (Whisper) and render the video."""
        ffmpeg, ffprobe = self._tools()
        title, folder, opts = ctx["title"], ctx["folder"], ctx["opts"]
        progress("Timing the scenes on the narration…", 0.74)
        segs, _ = smartcut.transcribe(ctx["voice"], "small", os.path.join(facebook.DATA_DIR, "models"), None,
                                      lambda _v: None, cancel, log)
        words = [(w["start"], w["end"], w["word"]) for seg in segs for w in seg["words"]]
        dst = editor.unique_output(folder, safe_name(title, fallback="Story", limit=100))
        yunet = None
        if opts["motion"] == "dynamic":
            try:  # frames the close shots on the face
                yunet = smartcut.ensure_yunet(os.path.join(facebook.DATA_DIR, "models"))
            except OSError as ex:
                log(f"Face model unavailable ({ex}) - close shots aim at the upper middle")
        res = story.render(ffmpeg, ffprobe, folder, words, dst, lambda v: progress("Rendering…", 0.76 + 0.24 * v), cancel, log,
                           yunet)
        self._log("success", "story", f"{title}: {res['duration']:.0f} s video made", dst)
        self._notify("Story video finished", f"{title} ({res['duration']:.0f} s)")
        return {"path": dst, "duration": res["duration"]}

    def _story_stock(self, folder, scenes, old, key, progress, log, save):
        """Real footage (Pixabay) for at most a quarter of the scenes, between the pictures of the character. Gemini picks the
        scenes and the searches once; the clips are kept in the project and reused while a scene's search is the same."""
        before = {s.get("text"): s for s in old.get("scenes") or []}
        for s in scenes:
            o = before.get(s["text"]) or {}
            if "broll" not in s and "broll" in o:
                s["broll"] = o["broll"]
            if s.get("broll") and s["broll"] == o.get("broll") and o.get("stock")                     and os.path.isfile(os.path.join(folder, o["stock"])):
                s["stock"], s["stockId"] = o["stock"], o.get("stockId")
        if any("broll" not in s for s in scenes):
            progress("Choosing the stock footage…", 0.72)
            picks = stock.plan_broll(scenes, gemini_keys(), log)
            for i, s in enumerate(scenes):
                s["broll"] = picks.get(i, "")
        for s in scenes:
            if not s.get("broll"):
                s.pop("stock", None)
        save()
        used = {s.get("stockId") for s in scenes if s.get("stock")}
        todo = [(i, s) for i, s in enumerate(scenes) if s.get("broll") and not s.get("stock")]
        for n, (i, s) in enumerate(todo):
            progress(f"Stock footage {n + 1}/{len(todo)}: {s['broll'].split(' | ')[0]}…",
                     0.72 + 0.02 * n / max(len(todo), 1))
            try:
                hit = None
                for query in s["broll"].split(" | "):  # specific to broad: the first one that finds a clip
                    hit = stock.search(key, query, 6.0, used)
                    if hit:
                        break
                if not hit:
                    log(f"Stock footage: nothing for “{s['broll']}” - scene {i + 1} keeps its picture")
                    continue
                vid, url, _dur = hit
                rel = os.path.join("stock", f"{i + 1:03d}.mp4")
                stock.download(url, os.path.join(folder, rel))
                s["stock"], s["stockId"] = rel, vid
                used.add(vid)
                save()
            except (stock.StockError, OSError) as ex:
                log(f"Stock footage stopped: {ex} - the other scenes keep their pictures")
                break
        log(f"Stock footage: {sum(1 for s in scenes if s.get('stock'))} of {len(scenes)} scenes")

    def _notify(self, title, message):
        try:
            if self._notifier:
                self._notifier.notify(title, message)
        except Exception:  # noqa: BLE001 - a notification must never break a task
            pass

    def _setup_window(self):
        """Called once the page has loaded: tray notifications + file drag & drop."""
        self._notifier = Notifier(self._window)
        from webview.dom import DOMEventHandler
        doc = self._window.dom.document
        # dragover is cancelled in app.js: a pywebview handler serializes every event to Python (~0.4 s each,
        # fired every ~50 ms while dragging), which froze the window during any drag. Only drop needs the paths.
        doc.events.drop += DOMEventHandler(self._on_drop, prevent_default=True)

    def _on_drop(self, event):
        files = (event.get("dataTransfer") or {}).get("files") or []
        dropped = []
        for f in files:
            path = f.get("pywebviewFullPath")
            kind = DROP_KINDS.get(os.path.splitext(path or "")[1].lower())
            if path and kind:
                dropped.append({"path": path, "name": os.path.basename(path), "kind": kind})
        if dropped:
            self._emit("filesDropped", files=dropped)

    def _detect_encoder(self):
        try:
            label = editor.detect_encoder(self._tools()[0])[1]
        except Exception as ex:  # noqa: BLE001 - shown in the editor panel
            label = f"unavailable ({ex})"
        self._emit("editEncoder", label=label)

    def editor_export(self, path, spec, out_name):
        if not path or not os.path.isfile(path):
            return {"ok": False, "error": "Open a video first."}
        out_name = safe_name((out_name or "").strip(), fallback="edited")
        dst = editor.unique_output(os.path.dirname(path), out_name)
        if not self._run(self._export_task, path, spec, dst):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True, "dst": dst}

    def editor_export_many(self, jobs):
        """Export several edited videos one after another: [{"path", "spec", "outName"}], each with its own edits."""
        jobs = [j for j in (jobs or []) if os.path.isfile(j.get("path") or "")]
        if not jobs:
            return {"ok": False, "error": "No videos to export."}
        if not self._run(self._export_many_task, jobs):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _export_many_task(self, jobs):
        ffmpeg, ffprobe = self._tools()
        self._edit_cancel.clear()
        done, failed = 0, []
        for idx, job in enumerate(jobs):
            if self._edit_cancel.is_set():
                self._emit("queueItem", index=idx, state="cancelled", pct=0)
                continue
            self._emit("queueItem", index=idx, state="working", pct=0)
            last = [0.0]

            def progress(frac, idx=idx):
                now = time.monotonic()
                if now - last[0] >= 0.25:
                    last[0] = now
                    self._emit("queueItem", index=idx, state="working", pct=round(frac * 100))
                    self._emit("editProgress", value=(idx + frac) / len(jobs),
                               text=f"Exporting video {idx + 1}/{len(jobs)}… {round(frac * 100)}%")

            path = job["path"]
            try:
                info = editor.probe(ffprobe, path)
                dst = editor.unique_output(os.path.dirname(path), safe_name((job.get("outName") or "").strip(), fallback="edited"))
                res = editor.export_with_clips(ffmpeg, ffprobe, path, dst, info, job["spec"], progress,
                                               self._edit_cancel.is_set)
                done += 1
                self._emit("queueItem", index=idx, state="done", pct=100, output=res["path"], name=os.path.basename(res["path"]))
            except editor.Cancelled:
                self._emit("queueItem", index=idx, state="cancelled", pct=0)
            except Exception as ex:  # noqa: BLE001 - keep going with the other videos
                failed.append(f"{os.path.basename(path)}: {ex}")
                self._emit("queueItem", index=idx, state="failed", pct=0, error=str(ex)[:200])
        self._emit("queueDone", total=len(jobs), ok=done, failed=failed[:20], cancelled=self._edit_cancel.is_set())
        self._notify("Export finished", f"{done}/{len(jobs)} videos exported")

    def editor_cancel(self):
        self._edit_cancel.set()

    def _export_task(self, path, spec, dst):
        ffmpeg, ffprobe = self._tools()
        self._edit_cancel.clear()
        info = editor.probe(ffprobe, path)
        self._emit("editProgress", value=None, text="Preparing encoder…")
        last = [0.0]

        def progress(frac):
            now = time.monotonic()
            if now - last[0] >= 0.2:
                last[0] = now
                self._emit("editProgress", value=frac, text=f"Exporting… {round(frac * 100)}%")

        try:
            res = editor.export_with_clips(ffmpeg, ffprobe, path, dst, info, spec, progress, self._edit_cancel.is_set)
        except editor.Cancelled:
            self._emit("editCancelled")
            return
        self._emit("editProgress", value=None, text="Checking the video (black frames, silence, clipping)…")
        try:
            quiet, t = [], 0.0  # the intro's picture cards are silent on purpose
            for p in spec.get("prepend") or []:
                if os.path.splitext(p)[1].lower() not in editor.IMAGE_EXTS:
                    break
                t += float(spec.get("imageSeconds") or 3)
            if t:
                quiet.append((0.0, t))
            qc = editor.quality_check(ffmpeg, ffprobe, res["path"], quiet=quiet)
        except (OSError, RuntimeError, ValueError) as ex:
            qc = {"ok": False, "issues": [f"Could not check the video: {ex}"]}
        self._emit("editDone", path=res["path"], name=os.path.basename(res["path"]),
                   encoder=res["encoder"], width=res["width"], height=res["height"], qc=qc)
        self._notify("Export finished", os.path.basename(res["path"]))

    def editor_clips(self, paths=None):
        """Intro / outro items (file dialog when no paths): videos, or pictures shown as cards."""
        if not paths:
            picked = self._window.create_file_dialog(
                webview.FileDialog.OPEN, allow_multiple=True,
                file_types=("Videos and pictures (*.mp4;*.mov;*.mkv;*.webm;*.m4v;*.png;*.jpg;*.jpeg;*.webp)", "All files (*.*)"))
            if not picked:
                return []
            paths = list(picked)
        ffprobe, items = self._tools()[1], []
        for p in paths:
            if os.path.splitext(p)[1].lower() in editor.IMAGE_EXTS and os.path.isfile(p):
                items.append({"ok": True, "path": p, "name": os.path.basename(p), "duration": None, "image": True})
                continue
            try:
                i = editor.probe(ffprobe, p)
                items.append({"ok": True, "path": p, "name": os.path.basename(p), "duration": i["duration"]})
            except (OSError, RuntimeError, ValueError) as ex:
                items.append({"ok": False, "path": p, "name": os.path.basename(p), "error": str(ex)})
        return items

    def editor_voice(self, text, voice=None, style=None):
        """A voiceover read in AI Studio (the Cast tab's Chrome profile and voice): "edVoice" event when done."""
        text = (text or "").strip()
        if len(text) < 2:
            return {"ok": False, "error": "Write the words to read first."}
        opts = {**self.CAST_DEFAULTS, **(load_settings().get("cast") or {})}
        opts["voice"] = (voice or "").strip() or opts["voice"]
        opts["voiceStyle"] = style if style is not None else opts["voiceStyle"]
        try:
            self._story_profile(opts)
        except RuntimeError as ex:
            return {"ok": False, "error": str(ex)}
        if not self._run(self._editor_voice_task, text, opts):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _editor_voice_task(self, text, opts):
        self._edit_cancel.clear()
        folder = os.path.join(facebook.DATA_DIR, "editor_voice")
        os.makedirs(folder, exist_ok=True)
        dst = os.path.join(folder, time.strftime("voice_%Y%m%d_%H%M%S.wav"))
        log = lambda m: self._log("info", "editor", m)  # noqa: E731
        self._emit("editProgress", value=None, text=f"AI Studio reads the voiceover ({opts['voice']})…")
        root, profile = self._story_profile(opts)
        with labs.Session(root, profile, os.path.join(facebook.DATA_DIR, "story_shots"), log, self._edit_cancel.is_set) as s:
            s.tts(text, dst, opts["voice"], opts["voiceStyle"])
        info = editor.probe_audio(self._tools()[1], dst)
        self._emit("editProgress", value=1, text="Voiceover ready")
        self._emit("edVoice", path=dst, name=os.path.basename(dst), duration=info["duration"], url=self._media.url_for(dst),
                   text=text)

    def editor_transcribe(self, path, language=None):
        """The words spoken in a video or audio file, for subtitles: "edWords" event with [[start, end, word]]."""
        if not smartcut:
            return {"ok": False, "error": "Auto subtitles need the owner edition (local speech recognition)."}
        if not path or not os.path.isfile(path):
            return {"ok": False, "error": "File not found."}
        if not self._run(self._editor_transcribe_task, path, language or None):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _editor_transcribe_task(self, path, language):
        self._edit_cancel.clear()
        ffmpeg = self._tools()[0]
        wav = os.path.join(facebook.DATA_DIR, "editor_listen.wav")
        self._emit("editProgress", value=None, text="Listening to the speech…")
        r = editor._run([ffmpeg, "-hide_banner", "-v", "error", "-y", "-i", path, "-vn", "-ac", "1", "-ar", "16000", wav])
        if r.returncode != 0:
            raise RuntimeError("This file has no sound to listen to.")
        log = lambda m: self._log("info", "editor", m)  # noqa: E731
        segs, _ = smartcut.transcribe(wav, "small", os.path.join(facebook.DATA_DIR, "models"), language,
                                      lambda v: self._emit("editProgress", value=v, text=f"Listening… {round((v or 0) * 100)}%"),
                                      self._edit_cancel.is_set, log)
        words = [[w["start"], w["end"], w["word"].strip()] for seg in segs for w in seg["words"] if w["word"].strip()]
        self._emit("editProgress", value=1, text=f"Heard {len(words)} words")
        self._emit("edWords", path=path, words=words)

    def strip_files(self, paths=None):
        """Remove metadata from files in place (no re-encode). Opens a multi-select dialog when no paths."""
        if not paths:
            picked = self._window.create_file_dialog(
                webview.FileDialog.OPEN, allow_multiple=True,
                file_types=("Video files (*.mp4;*.mov;*.mkv;*.webm;*.m4v)", "All files (*.*)"))
            if not picked:
                return {"ok": False, "cancelled": True}
            paths = list(picked)
        paths = [p for p in paths if os.path.isfile(p)]
        if not paths:
            return {"ok": False, "error": "No files to process."}
        if not self._run(self._strip_task, paths):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True, "count": len(paths)}

    def wm_pick(self, paths=None):
        """Pictures / videos for the Watermark tab (dialog when no paths): each with its size and a preview frame."""
        if not watermark:
            return {"ok": False, "error": "Not available in this edition."}
        if not paths:
            picked = self._window.create_file_dialog(webview.FileDialog.OPEN, allow_multiple=True, file_types=(
                "Videos and pictures (*.mp4;*.mov;*.mkv;*.webm;*.m4v;*.avi;*.png;*.jpg;*.jpeg;*.webp)", "All files (*.*)"))
            if not picked:
                return {"ok": False, "cancelled": True}
            paths = list(picked)
        import base64
        import cv2
        ffmpeg, ffprobe = self._tools()
        files, failed = [], []
        for p in paths:
            kind = watermark.kind_of(p or "")
            if not kind or not os.path.isfile(p):
                failed.append(os.path.basename(p or ""))
                continue
            try:
                if kind == "video":
                    info = watermark.probe(ffprobe, p)
                    img = watermark.video_frame(ffmpeg, p, min(1.0, info["duration"] / 2))
                else:
                    img = watermark.read_image(p)
                    info = {"duration": 0}
                h, w = img.shape[:2]
                scale = min(1.0, 900 / max(w, h))
                small = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA) if scale < 1 else img
                ok, buf = cv2.imencode(".jpg", small, [cv2.IMWRITE_JPEG_QUALITY, 88])
                files.append({"path": p, "name": os.path.basename(p), "kind": kind, "width": w, "height": h,
                              "duration": info["duration"], "preview": "data:image/jpeg;base64," + base64.b64encode(buf).decode()})
            except (OSError, ValueError, RuntimeError) as ex:
                failed.append(f"{os.path.basename(p)}: {ex}")
        return {"ok": bool(files), "files": files, "failed": failed, "error": "" if files else "Can't read these files."}

    def wm_run(self, items, auto=True):
        """Remove the watermark from each item {path, boxes} (boxes as fractions of the frame); the result is saved
        next to the file as "<name> (no watermark)"."""
        if not watermark:
            return {"ok": False, "error": "Not available in this edition."}
        jobs = [(i, it["path"], it.get("boxes") or []) for i, it in enumerate(items or []) if os.path.isfile(it.get("path") or "")]
        if not jobs:
            return {"ok": False, "error": "Add a picture or a video first."}
        if not auto and not any(b for _, _, b in jobs):
            return {"ok": False, "error": "Draw a box over the watermark, or tick Find the Gemini sparkle."}
        self._edit_cancel.clear()
        if not self._run(self._wm_task, jobs, bool(auto)):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _wm_task(self, jobs, auto):
        ffmpeg, ffprobe = self._tools()
        done, failed = 0, []
        for n, (idx, path, boxes) in enumerate(jobs):
            if self._edit_cancel.is_set():
                self._emit("wmItem", index=idx, state="cancelled", pct=0)
                continue
            stem, ext = os.path.splitext(path)
            dst = f"{stem} (no watermark){ext if watermark.kind_of(path) == 'image' else '.mp4'}"
            log = lambda m, _p=path: self._log("info", "watermark", f"{os.path.basename(_p)}: {m}")
            self._emit("wmItem", index=idx, state="working", pct=0)
            try:
                if watermark.kind_of(path) == "image":
                    watermark.clean_image(path, dst, boxes, auto, log)
                else:
                    def prog(f, _i=idx, _n=n):
                        self._emit("wmItem", index=_i, state="working", pct=int(f * 100))
                        self._emit("editProgress", value=(_n + f) / len(jobs), text=f"Removing the watermark {_n + 1}/{len(jobs)}…")
                    watermark.clean_video(ffmpeg, ffprobe, path, dst, boxes, auto, log, prog, self._edit_cancel.is_set)
                done += 1
                self._emit("wmItem", index=idx, state="done", pct=100, output=dst)
            except watermark.Cancelled:
                self._emit("wmItem", index=idx, state="cancelled", pct=0)
            except Exception as ex:  # noqa: BLE001 - keep going with the other files
                failed.append(f"{os.path.basename(path)}: {ex}")
                self._log("error", "watermark", f"{os.path.basename(path)}: {ex}", traceback.format_exc())
                self._emit("wmItem", index=idx, state="failed", pct=0, error=str(ex)[:200])
        self._emit("editProgress", value=1, text="")
        self._emit("wmDone", total=len(jobs), ok=done, failed=failed[:20], cancelled=self._edit_cancel.is_set())
        self._notify("Watermark removed", f"{done}/{len(jobs)} files")

    def tr_open(self, path=None):
        """A video for the Translate tab (dialog when no path): its size and the segments saved beside it, if any."""
        if not subtrans:
            return {"ok": False, "error": "Not available in this edition."}
        if not path:
            picked = self._window.create_file_dialog(webview.FileDialog.OPEN, file_types=(
                "Video files (*.mp4;*.mov;*.mkv;*.webm;*.m4v)", "All files (*.*)"))
            if not picked:
                return {"ok": False, "cancelled": True}
            path = picked[0]
        if not os.path.isfile(path):
            return {"ok": False, "error": "File not found."}
        try:
            info = editor.probe(self._tools()[1], path)
        except (OSError, RuntimeError, ValueError) as ex:
            return {"ok": False, "error": f"Cannot open this video: {ex}"}
        proj = subtrans.load_project(path) or {}
        return {"ok": True, "path": path, "name": os.path.basename(path), "info": info,
                "segments": proj.get("segments") or [], "output": subtrans.output_path(path)}

    def tr_save(self, path, segments):
        if not subtrans or not os.path.isfile(path or ""):
            return {"ok": False, "error": "Open a video first."}
        subtrans.save_project(path, segments)
        return {"ok": True}

    def tr_preview(self, path, segments, t):
        """One frame at `t` s with the ticked captions replaced, as a data URL."""
        if not subtrans or not os.path.isfile(path or ""):
            return {"ok": False, "error": "Open a video first."}
        import base64
        try:
            jpg = subtrans.preview(load_settings().get("translatorDir") or None, path, segments, float(t))
        except (OSError, RuntimeError) as ex:
            return {"ok": False, "error": str(ex)}
        return {"ok": True, "image": "data:image/jpeg;base64," + base64.b64encode(jpg).decode()}

    def tr_analyze(self, path):
        if not subtrans or not os.path.isfile(path or ""):
            return {"ok": False, "error": "Open a video first."}
        self._edit_cancel.clear()
        if not self._run(self._tr_analyze_task, path):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _tr_analyze_task(self, path):
        def prog(f, stage):
            label = {"scan": "Reading the Chinese text", "refine": "Timing the captions", "translate": "Translating"}.get(stage, "Working")
            self._emit("editProgress", value=f, text=f"{label}… {int(f * 100)}%")
        log = lambda m: self._log("info", "translate", m)
        try:
            segments, info = subtrans.analyze(load_settings().get("translatorDir") or None, path, prog, log,
                                              self._edit_cancel.is_set)
        except subtrans.Cancelled:
            self._emit("editProgress", value=1, text="")
            self._emit("trAnalyzed", ok=False, cancelled=True)
            return
        self._emit("editProgress", value=1, text="")
        subtrans.save_project(path, segments, info)
        self._emit("trAnalyzed", ok=True, segments=segments)

    def tr_render(self, path, segments):
        if not subtrans or not os.path.isfile(path or ""):
            return {"ok": False, "error": "Open a video first."}
        if not any(s.get("enabled", True) and (s.get("text_vi") or "").strip() for s in segments or []):
            return {"ok": False, "error": "Tick at least one caption with a Vietnamese line."}
        subtrans.save_project(path, segments)
        self._edit_cancel.clear()
        if not self._run(self._tr_render_task, path, segments):
            return {"ok": False, "error": "Another task is running."}
        return {"ok": True}

    def _tr_render_task(self, path, segments):
        prog = lambda f: self._emit("editProgress", value=f, text=f"Rendering… {int(f * 100)}%")
        try:
            dst = subtrans.render(load_settings().get("translatorDir") or None, path, segments, self._tools()[0],
                                  progress=prog, cancel=self._edit_cancel.is_set)
        except subtrans.Cancelled:
            self._emit("editProgress", value=1, text="")
            self._emit("trRendered", ok=False, cancelled=True)
            return
        self._emit("editProgress", value=1, text="")
        self._emit("trRendered", ok=True, output=dst)
        self._notify("Captions translated", os.path.basename(dst))

    def _strip_task(self, paths):
        ffmpeg = self._tools()[0]
        failed = []
        for n, p in enumerate(paths, 1):
            self._emit("editProgress", value=(n - 1) / len(paths), text=f"Removing metadata {n}/{len(paths)}…")
            try:
                editor.strip_metadata(ffmpeg, p)
            except (OSError, RuntimeError) as ex:
                failed.append(f"{os.path.basename(p)}: {ex}")
        self._emit("stripDone", total=len(paths), ok=len(paths) - len(failed), failed=failed[:20])
        self._notify("Metadata removed", f"{len(paths) - len(failed)}/{len(paths)} files")


class Notifier:
    """Tray balloon (shown by Windows 10/11 as a toast) + taskbar flash - only while the app is in the background."""

    def __init__(self, window):
        self._window = window
        self._icon = None

    def _hwnd(self):
        return int(self._window.native.Handle.ToInt64())

    def in_background(self):
        user32 = ctypes.windll.user32
        hwnd = self._hwnd()
        return bool(user32.IsIconic(hwnd)) or user32.GetForegroundWindow() != hwnd

    def notify(self, title, message):
        if not self.in_background():
            return
        self._flash()
        from System import Action
        self._window.native.Invoke(Action(lambda: self._show(title, message)))

    def _show(self, title, message):  # UI thread
        from System.Drawing import Icon
        from System.Windows.Forms import NotifyIcon, ToolTipIcon
        if self._icon is None:
            self._icon = NotifyIcon()
            self._icon.Icon = Icon(ICON_FILE)
            self._icon.Text = "Grabber"
            self._icon.BalloonTipClicked += lambda *_: self._restore()
            self._icon.Click += lambda *_: self._restore()
        self._icon.Visible = True
        self._icon.ShowBalloonTip(5000, title, message, ToolTipIcon.Info)

    def _restore(self):  # UI thread
        from System.Windows.Forms import FormWindowState
        form = self._window.native
        if form.WindowState == FormWindowState.Minimized:
            form.WindowState = FormWindowState.Normal
        form.Activate()

    def _flash(self):
        class FLASHWINFO(ctypes.Structure):
            _fields_ = [("cbSize", ctypes.c_uint), ("hwnd", ctypes.c_void_p), ("dwFlags", ctypes.c_uint),
                        ("uCount", ctypes.c_uint), ("dwTimeout", ctypes.c_uint)]
        info = FLASHWINFO(ctypes.sizeof(FLASHWINFO), self._hwnd(), 0x3 | 0xC, 0, 0)  # FLASHW_ALL | FLASHW_TIMERNOFG
        ctypes.windll.user32.FlashWindowEx(ctypes.byref(info))

    def dispose(self):
        if self._icon is not None:
            from System import Action
            icon = self._icon
            self._icon = None

            def hide():
                icon.Visible = False  # otherwise a dead icon stays in the tray until hovered
                icon.Dispose()
            try:
                self._window.native.Invoke(Action(hide))
            except Exception:  # noqa: BLE001 - window already gone
                pass


def main():
    if os.name == "nt":
        # own taskbar group, so Windows shows our icon instead of python.exe's
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID(APP_ID)
    api = Api()
    window = webview.create_window(
        "Grabber — Shorts & Reels Downloader", os.path.join(WEB_DIR, "index.html"), js_api=api,
        width=1280, height=860, min_size=(860, 620), background_color="#07071a")
    api._window = window
    window.events.loaded += api._setup_window
    window.events.closing += lambda: api._notifier and api._notifier.dispose()
    webview.start(icon=ICON_FILE)


if __name__ == "__main__":
    main()
