"""Post videos to TikTok from the user's Google Chrome Portable profiles.

All profiles live in one Chrome user-data dir, so one Chrome process serves them all. The app starts that
Chrome itself with a remote-debugging port, opens a window of the chosen profile (its own cookies and VPN
extension), and drives TikTok Studio's upload page over CDP: check the exit country, pick the file, fill the
caption, set the schedule and press Post. Chrome keeps running afterwards for the next post.
"""
import json
import os
import re
import subprocess
import tempfile
import time
import urllib.request
import uuid
from datetime import datetime

from playwright.sync_api import Error as PlaywrightError
from playwright.sync_api import TimeoutError as PlaywrightTimeout
from playwright.sync_api import sync_playwright

PORT = 9340
UPLOAD_URL = "https://www.tiktok.com/tiktokstudio/upload?from=creator_center&tab=video"
IP_URL = "https://ipinfo.io/json"
MAX_CAPTION = 4000
COUNTRIES = ["JP", "US", "KR", "VN", "GB", "DE", "FR", "TW", "TH", "ID", "PH", "MY", "SG", "CA", "AU", "BR", "MX"]


class ChromeBusy(Exception):
    pass


class PostError(Exception):
    pass


def chrome_paths(root):
    """(chrome.exe, user-data dir) of a GoogleChromePortable folder."""
    chrome = os.path.join(root, "App", "Chrome-bin", "chrome.exe")
    data = os.path.join(root, "Data", "profile")
    if not os.path.isfile(chrome) or not os.path.isfile(os.path.join(data, "Local State")):
        raise PostError("This folder is not a Google Chrome Portable folder (App\\Chrome-bin\\chrome.exe and "
                        "Data\\profile are missing).")
    return chrome, data


def guess_country(name):
    tokens = re.split(r"[^A-Za-z]+", name or "")
    return next((t.upper() for t in tokens if t.upper() in COUNTRIES), "")


def list_profiles(root):
    """[{dir, name, country}] in Chrome's own order."""
    _, data = chrome_paths(root)
    with open(os.path.join(data, "Local State"), encoding="utf-8") as f:
        info = json.load(f).get("profile") or {}
    cache = info.get("info_cache") or {}
    order = [d for d in info.get("profiles_order") or [] if d in cache] + sorted(d for d in cache if d not in (info.get("profiles_order") or []))
    return [{"dir": d, "name": cache[d].get("name") or d, "country": guess_country(cache[d].get("name"))} for d in order]


def _cdp_up():
    try:
        urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/version", timeout=1).close()
        return True
    except OSError:
        return False


def _cdp_answers(timeout=30):
    """True when Chrome's debugging port answers within `timeout` seconds - a Chrome that hangs never does, and
    connecting to it could wait for a long time."""
    end = time.time() + timeout
    while time.time() < end:
        try:
            urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/version", timeout=3).close()
            return True
        except OSError:
            time.sleep(0.5)
    return False


def _open_window(root, profile_dir, url):
    chrome, data = chrome_paths(root)
    subprocess.Popen([chrome, f"--user-data-dir={data}", f"--remote-debugging-port={PORT}",
                      f"--profile-directory={profile_dir}",
                      f"--disk-cache-dir={os.path.join(tempfile.gettempdir(), 'GoogleChromePortable')}",
                      "--no-first-run", "--no-default-browser-check", url],
                     creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP, close_fds=True)


def _chrome_pids(chrome):
    """Process ids of this Chrome Portable (not the user's own Google Chrome, which runs from another chrome.exe)."""
    path = chrome.replace("'", "''")
    r = subprocess.run(["powershell", "-NoProfile", "-Command",
                        f"(Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | "
                        f"Where-Object {{ $_.ExecutablePath -eq '{path}' }}).ProcessId"],
                       capture_output=True, text=True, timeout=30, creationflags=subprocess.CREATE_NO_WINDOW)
    return [int(x) for x in r.stdout.split() if x.isdigit()]


def close_chrome(root):
    """Close every window of this Chrome Portable: asked politely first (Chrome saves its tabs), then forced."""
    chrome, _ = chrome_paths(root)
    for force in (False, True):
        pids = _chrome_pids(chrome)
        if not pids:
            return
        subprocess.run(["taskkill"] + (["/F"] if force else []) + [x for pid in pids for x in ("/PID", str(pid))],
                       capture_output=True, timeout=30, creationflags=subprocess.CREATE_NO_WINDOW)
        for _ in range(20):
            if not _chrome_pids(chrome):
                break
            time.sleep(0.5)
    time.sleep(1)  # Chrome lets go of its profile folder a moment after the last process ends


def _open_profile_page(p, root, profile_dir):
    """Open a window of the profile and return (browser, page) connected over CDP. When the Chrome Portable that is
    already open cannot be used (opened by hand, without the debugging port, or not answering), it is closed and
    started again."""
    if not _cdp_up() and _chrome_pids(chrome_paths(root)[0]):  # opened by hand, without the debugging port
        close_chrome(root)
    try:
        return _attach_profile_page(p, root, profile_dir)
    except (ChromeBusy, PostError):
        close_chrome(root)
    return _attach_profile_page(p, root, profile_dir)


def _attach_profile_page(p, root, profile_dir):
    token = uuid.uuid4().hex[:12]
    was_up = _cdp_up()
    _open_window(root, profile_dir, f"{IP_URL}?grabber={token}")
    if not was_up:
        for _ in range(40):
            if _cdp_up():
                break
            time.sleep(0.5)
        else:
            raise ChromeBusy("Chrome Portable is already open, so Grabber cannot connect to it. Close every Chrome "
                             "Portable window and post again — Grabber will reopen it.")
    for _ in range(60):  # wait for the window's tab before connecting, so it is in the initial page list
        try:
            with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/list", timeout=2) as resp:
                if any(token in t.get("url", "") for t in json.load(resp)):
                    break
        except (OSError, ValueError):  # Chrome busy for a moment: ask again
            pass
        time.sleep(0.5)
    else:
        raise PostError("The Chrome window for this profile did not open.")
    if not _cdp_answers():
        raise ChromeBusy("Chrome Portable is not answering. Close every Chrome Portable window (in Task Manager "
                         "too) and try again — Grabber will reopen it.")
    browser = p.chromium.connect_over_cdp(f"http://127.0.0.1:{PORT}", timeout=60000)
    page = None
    for _ in range(20):  # the new window can take a moment to show up in the connection
        page = next((pg for ctx in browser.contexts for pg in ctx.pages if token in pg.url), None)
        if page:
            break
        other = next((pg for ctx in browser.contexts for pg in ctx.pages), None)
        other.wait_for_timeout(500) if other else time.sleep(0.5)  # waiting through Playwright lets new pages arrive
    if not page:
        browser.close()
        raise PostError("Could not attach to the Chrome window of this profile.")
    return browser, page


def _wait_vpn(page, expected, status, timeout=90):
    """Reload an IP lookup until the exit country matches the profile's VPN country."""
    deadline = time.time() + timeout
    country = "?"
    page.wait_for_timeout(3000)  # the VPN extension reconnects when the profile starts
    while time.time() < deadline:
        try:
            page.goto(IP_URL, timeout=20000)
            country = (json.loads(page.inner_text("body")).get("country") or "?").upper()
        except (PlaywrightError, ValueError):
            country = "?"
        if country != "?" and (not expected or country == expected):
            status(f"Exit country: {country}")
            return country
        status(f"Waiting for the VPN to reach {expected}… (now {country})")
        page.wait_for_timeout(3000)
    raise PostError(f"The VPN of this profile is not on {expected} (exit country is {country}). "
                    "Check NordVPN in that Chrome window and post again.")


def _type_caption(page, caption):
    editor = page.locator('[data-e2e="caption_container"] [contenteditable="true"]')
    editor.click()
    page.keyboard.press("Control+A")
    page.keyboard.press("Backspace")
    for i, line in enumerate(caption[:MAX_CAPTION].split("\n")):
        if i:
            page.keyboard.press("Escape")  # close a hashtag / mention suggestion so Enter makes a new line
            page.keyboard.press("Enter")
        page.keyboard.type(line, delay=10)
    page.keyboard.press("Escape")
    page.wait_for_timeout(500)


SCHEDULE_INPUTS = '[data-e2e="schedule_container"] input.TUXTextInputCore-input'


def _month_steps(when):
    today = datetime.now()
    return (when.year * 12 + when.month) - (today.year * 12 + today.month)


def _set_schedule(page, when):
    """TikTok serves two schedule pickers (A/B test): Picker popovers with aria-labels, or two read-only
    inputs (time "HH:MM", date "YYYY-MM-DD") with a calendar and a scroll list. Both are handled."""
    page.locator('[data-e2e="schedule_container"] input[name="postSchedule"][value="schedule"]').check(force=True)
    try:
        page.wait_for_function(f"""() => document.querySelector('[aria-label="Select date"]')
            || document.querySelectorAll('{SCHEDULE_INPUTS}').length >= 2""", timeout=10000)
    except PlaywrightTimeout:
        raise PostError("TikTok's schedule picker did not appear after choosing Schedule.") from None
    if page.locator('[aria-label="Select date"]').count():
        _schedule_picker(page, when)
    else:
        _schedule_inputs(page, when)


def _schedule_picker(page, when):
    page.click('[aria-label="Select date"]')
    for _ in range(_month_steps(when)):
        page.click('[aria-label="Next month"]')
        page.wait_for_timeout(300)
    day = page.locator('.DatePicker__day[data-outside="false"]', has_text=re.compile(rf"^{when.day}$"))
    if not day.count() or day.first.get_attribute("data-disabled") == "true":
        raise PostError("TikTok does not allow scheduling on that date (it accepts today up to ~30 days ahead).")
    day.first.click()
    page.wait_for_timeout(500)

    shown = ""
    for _attempt in range(3):  # the hour list may still be scrolling when clicked: check, and pick again if it slipped
        page.click('[aria-label="Select time"]')
        page.wait_for_timeout(400)
        for label in (f"Hours {when.hour:02d}", f"Minutes {when.minute:02d}"):
            option = page.locator(f'[aria-label="{label}"]')
            if not option.count() or option.first.get_attribute("data-disabled") == "true":
                raise PostError(f"TikTok does not allow {when:%H:%M} on that day — pick a later time.")
            option.first.evaluate("e => e.scrollIntoView({block: 'center'})")
            page.wait_for_timeout(500)  # let the list stop moving before the click
            option.first.click()
            page.wait_for_timeout(400)
        page.keyboard.press("Escape")
        page.wait_for_timeout(400)
        shown = page.inner_text('[aria-label="Select time"] .Picker__value').strip()
        if shown == f"{when:%H:%M}":
            return
    raise PostError(f"Could not set the schedule time (TikTok shows {shown}).")


def _schedule_inputs(page, when):
    inputs = page.locator(SCHEDULE_INPUTS)
    values = [inputs.nth(i).input_value() for i in range(inputs.count())]
    date_in = inputs.nth(next(i for i, v in enumerate(values) if re.fullmatch(r"\d{4}-\d{2}-\d{2}", v)))
    time_in = inputs.nth(next(i for i, v in enumerate(values) if re.fullmatch(r"\d{1,2}:\d{2}", v)))

    date_in.click()
    page.wait_for_selector(".calendar-wrapper", timeout=5000)
    for _ in range(_month_steps(when)):
        page.locator(".calendar-wrapper .arrow").last.click()
        page.wait_for_timeout(300)
    day = page.locator(".calendar-wrapper .day.valid", has_text=re.compile(rf"^{when.day}$"))
    if not day.count():
        raise PostError("TikTok does not allow scheduling on that date (it accepts today up to ~30 days ahead).")
    day.first.click()
    page.wait_for_timeout(500)
    if date_in.input_value() != f"{when:%Y-%m-%d}":
        raise PostError(f"Could not set the schedule date (TikTok shows {date_in.input_value()}).")

    time_in.click()
    page.wait_for_selector(".tiktok-timepicker-time-picker-container:not(.tiktok-timepicker-invisible)", timeout=5000)
    for side, value in (("left", when.hour), ("right", when.minute)):
        option = page.locator(f".tiktok-timepicker-option-text.tiktok-timepicker-{side}", has_text=re.compile(rf"^{value:02d}$"))
        if not option.count() or "disabled" in (option.first.get_attribute("class") or ""):
            raise PostError(f"TikTok does not allow {when:%H:%M} on that day — pick a later time.")
        option.first.click()
        page.wait_for_timeout(300)
    page.locator('[data-e2e="schedule_container"] .scheduled-title-container').click()  # close the list
    page.wait_for_timeout(300)
    if time_in.input_value() != f"{when:%H:%M}":
        raise PostError(f"Could not set the schedule time (TikTok shows {time_in.input_value()}) — pick a later time.")


def _wait_posted(page, timeout=180):
    """Wait until TikTok accepts the post: the upload form goes away or the page navigates."""
    deadline = time.time() + timeout
    while time.time() < deadline:
        if "/tiktokstudio/upload" not in page.url or not page.locator('[data-e2e="post_video_button"]').count():
            return
        dialog = page.locator('[role="dialog"]:visible')
        if dialog.count():
            text = " ".join(dialog.first.inner_text().split())[:300]
            raise PostError(f"TikTok asked for confirmation — finish it in the Chrome window: {text}")
        page.wait_for_timeout(1000)
    raise PostError("TikTok did not confirm the post in time — check the Chrome window.")


NOTICES_JS = """() => [...document.querySelectorAll('[role="alert"], [role="alertdialog"], [role="dialog"], [class*="toast" i], [class*="notice" i], [class*="error" i]')]
    .filter(e => e.offsetParent !== null && e.innerText.trim())
    .map(e => e.innerText.trim().replace(/\\s+/g, ' ').slice(0, 200))"""


def _diagnose(page, shots_dir, profile_dir, step):
    """Screenshot + visible TikTok messages at the moment a post fails, so the cause can be read afterwards."""
    shot, notices = "", []
    try:
        notices = list(dict.fromkeys(page.evaluate(NOTICES_JS)))[:4]
    except PlaywrightError:
        pass
    if shots_dir:
        try:
            os.makedirs(shots_dir, exist_ok=True)
            shot = os.path.join(shots_dir, f"{time.strftime('%Y%m%d-%H%M%S')}_{re.sub(r'[^A-Za-z0-9]+', '', profile_dir)}_{step.split()[0]}.png")
            page.screenshot(path=shot, full_page=True)
        except PlaywrightError:
            shot = ""
    return shot, notices


def post(root, profile_dir, video, caption, when=None, expected_country="", review=False, status=lambda _t: None,
         shots_dir=None):
    """Upload `video` to the profile's TikTok. `when` (local datetime) schedules it. Returns the exit country.
    On failure the error names the step, TikTok's visible messages and a screenshot saved in `shots_dir`."""
    with sync_playwright() as p:
        status("Opening the Chrome profile…")
        browser, page = _open_profile_page(p, root, profile_dir)
        step = "checking the VPN"

        def stage(name, text):
            nonlocal step
            step = name
            status(text)

        try:
            return _post_steps(page, video, caption, when, expected_country, review, status, stage)
        except Exception as ex:  # noqa: BLE001 - add where it failed and what TikTok showed, then re-raise as PostError
            raise PostError(_failure(page, shots_dir, profile_dir, step, ex)) from ex
        finally:
            browser.close()  # only disconnects; Chrome stays open


def post_many(root, profile_dir, jobs, expected_country="", review=False, status=lambda _t: None, shots_dir=None,
              on_item=lambda _i, _error: None):
    """Upload several videos to one profile: the VPN is checked once, then each job ({"video", "caption", "when"})
    gets its own tab, one after another. A failed job is reported through on_item(index, error) and the next one
    goes on; on_item(index, None) means that job is posted (or filled in, with `review`). Returns the exit country."""
    with sync_playwright() as p:
        status("Opening the Chrome profile…")
        browser, page = _open_profile_page(p, root, profile_dir)
        try:
            page.bring_to_front()
            country = _wait_vpn(page, expected_country, status)
            context = page.context  # the first tab closes once its video is posted
            for i, job in enumerate(jobs):
                tab = page if i == 0 else context.new_page()
                tab.bring_to_front()
                where = {"step": "opening TikTok Studio"}

                def stage(name, text, i=i, where=where):
                    where["step"] = name
                    status(f"Video {i + 1}/{len(jobs)}: {text}")

                try:
                    _upload_steps(tab, job["video"], job["caption"], job.get("when"), review,
                                  lambda text, i=i: status(f"Video {i + 1}/{len(jobs)}: {text}"), stage)
                    on_item(i, None)
                except Exception as ex:  # noqa: BLE001 - one video failing must not stop the others
                    on_item(i, _failure(tab, shots_dir, profile_dir, where["step"], ex))
            return country
        finally:
            browser.close()  # only disconnects; Chrome and the review tabs stay open


def _failure(page, shots_dir, profile_dir, step, ex):
    """Error text naming the failed step, TikTok's visible messages and a screenshot."""
    shot, notices = _diagnose(page, shots_dir, profile_dir, step)
    detail = str(ex).strip().splitlines()[0] if str(ex).strip() else type(ex).__name__
    msg = f"Failed while {step}: {detail}"
    if notices:
        msg += " | TikTok shows: " + " / ".join(notices)
    if shot:
        msg += f" | Screenshot: {shot}"
    return msg


def _set_local_file(page, selector, path):
    """Hand the file path to Chrome (same machine) instead of page.set_input_files: over connect_over_cdp
    Playwright streams the file's bytes, which fails above 50 MB and times out on large files."""
    cdp = page.context.new_cdp_session(page)
    try:
        root = cdp.send("DOM.getDocument", {"depth": 0})["root"]["nodeId"]
        node = cdp.send("DOM.querySelector", {"nodeId": root, "selector": selector})["nodeId"]
        if not node:
            raise PostError("TikTok Studio's file input was not found.")
        cdp.send("DOM.setFileInputFiles", {"nodeId": node, "files": [os.path.abspath(path)]})
    finally:
        cdp.detach()


def _post_steps(page, video, caption, when, expected_country, review, status, stage):
    page.bring_to_front()
    country = _wait_vpn(page, expected_country, status)
    _upload_steps(page, video, caption, when, review, status, stage)
    return country


def _upload_steps(page, video, caption, when, review, status, stage):
    stage("opening TikTok Studio", "Opening TikTok Studio…")
    page.goto(UPLOAD_URL, wait_until="domcontentloaded", timeout=60000)
    try:
        page.wait_for_selector("input[type=file]", state="attached", timeout=60000)
    except PlaywrightTimeout:
        if "login" in page.url:
            raise PostError("This profile is not logged in to TikTok.") from None
        raise PostError("TikTok Studio's upload page did not load.") from None
    stage("uploading the video", "Uploading the video to TikTok…")
    _set_local_file(page, "input[type=file]", video)
    page.wait_for_selector('[data-e2e="caption_container"] [contenteditable="true"]', timeout=120000)
    stage("waiting for TikTok to process the upload", "Waiting for TikTok to process the upload…")
    try:
        page.wait_for_function("""() => {
            const b = document.querySelector('[data-e2e="post_video_button"]');
            return b && b.getAttribute('aria-disabled') !== 'true' && !b.disabled
                && document.querySelector('[data-e2e="cover_container"] img');
        }""", timeout=600000)
    except PlaywrightTimeout:
        raise PostError("TikTok did not finish processing the upload within 10 minutes") from None
    stage("filling in the caption", "Filling in the caption…")
    _type_caption(page, caption)
    if when:
        stage("setting the schedule", "Setting the schedule…")
        _set_schedule(page, when)
    if review:
        status("Ready — review it in Chrome and press Post yourself")
        return
    stage("posting", "Posting…")
    page.click('[data-e2e="post_video_button"]')
    _wait_posted(page)
    page.close()  # posted: drop this tab so windows don't pile up; failures stay open to inspect
