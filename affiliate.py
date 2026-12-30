"""Affiliate tab: a TikTok Shop product link -> its data and photos -> one POV "review" photo (Flow, Nano Banana) ->
three 8-second clips (Flow, Veo 3.1 Lite), each starting on the last frame of the one before -> one 9:16 video with
a Vietnamese voice (AI Studio, or Veo's own)."""
import json
import os
import re
import subprocess
import urllib.error
import urllib.parse
import urllib.request

UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/131.0 Safari/537.36")
CLIP_SECONDS = 8
SETTING = "a bright, tidy Vietnamese home, a light wooden table, warm natural window light"


class ProductError(Exception):
    pass


class _PublicRedirects(urllib.request.HTTPRedirectHandler):
    """Follow a redirect only to a public https address (see _public_https)."""
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not _public_https(newurl):
            raise urllib.error.URLError(f"redirect to a non-public address refused: {newurl[:80]}")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept-Language": "vi-VN,vi;q=0.9,en;q=0.5"})
    with urllib.request.build_opener(_PublicRedirects).open(req, timeout=timeout) as r:
        return r.read()


def check_url(url):
    """Only TikTok Shop product pages (shop.tiktok.com / www.tiktok.com .../pdp/...or /view/product/...)."""
    u = urllib.parse.urlparse((url or "").strip())
    host = (u.hostname or "").lower()
    if u.scheme not in ("http", "https") or not (host == "tiktok.com" or host.endswith(".tiktok.com")):
        raise ProductError("Paste a TikTok Shop product link (shop.tiktok.com/…/pdp/…).")
    if not re.search(r"/pdp/|/product/", u.path):
        raise ProductError("That TikTok link is not a product page.")
    return urllib.parse.urlunparse((u.scheme, u.netloc, u.path, "", "", ""))  # the tracking query is dropped


def _product_info(html):
    m = re.search(r'<script[^>]*id="__MODERN_ROUTER_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        raise ProductError("TikTok did not send the product data (the page may ask to sign in or be blocked).")
    data = json.loads(m.group(1))
    found = []

    def walk(o):
        if isinstance(o, dict):
            pi = o.get("product_info")
            if isinstance(pi, dict) and pi.get("title") and pi.get("images"):
                found.append(pi)
            elif isinstance(pi, dict) and isinstance(pi.get("product_model"), dict):
                found.append(_from_legacy(pi))
            for v in o.values():
                walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
    walk(data)
    if not found:
        raise ProductError("The product page has no product data (sold out or removed?).")
    return found[0]


def _from_legacy(pi):
    """The older product_info layout (data under product_model, price under promotion_model) in the current one's
    field names."""
    model = pi["product_model"]
    try:
        low = pi["promotion_model"]["promotion_product_price"]["min_price"]
    except (KeyError, TypeError):
        low = {}
    desc = model.get("description")
    if isinstance(desc, str):
        try:
            desc = json.loads(desc)
        except ValueError:
            desc = [{"type": "text", "text": desc}]
    num = str(low.get("sale_price_decimal") or "").split(".")[0]
    return {"product_id": model.get("product_id", ""), "title": model.get("name", ""), "images": model.get("images"),
            "sold_count": model.get("sold_count", ""), "sale_props": model.get("sale_props") or [],
            "desc_blocks": [b for b in desc or [] if isinstance(b, dict)],
            "specifications": model.get("specifications") or [],
            "price": {"real_price": f"{int(num):,}₫".replace(",", ".") if num.isdigit() else "",
                      "min_sku_price": num, "currency": low.get("currency_name") or "VND"}}


def _price_number(pi):
    price = pi.get("price") or {}
    raw = price.get("min_sku_price") or price.get("real_price") or ""
    digits = re.sub(r"[^\d]", "", raw.split(",")[0]) if price.get("currency") == "VND" else ""
    if not digits:  # the cheapest SKU's price
        skus = [str((k.get("price") or {}).get("sale_price_decimal") or "").split(".")[0] for k in pi.get("skus") or []]
        skus = [int(x) for x in skus if x.isdigit()]
        return min(skus) if skus and (pi.get("price") or {}).get("currency", "VND") == "VND" else None
    return int(digits) if digits else None


def _public_https(url):
    """True for an https address whose host resolves only to public IPs (no localhost / LAN / link-local)."""
    import ipaddress
    import socket
    u = urllib.parse.urlparse(url or "")
    if u.scheme != "https" or not u.hostname:
        return False
    try:
        addrs = {a[4][0] for a in socket.getaddrinfo(u.hostname, u.port or 443, proto=socket.IPPROTO_TCP)}
    except OSError:
        return False
    return bool(addrs) and all(ipaddress.ip_address(a.split("%")[0]).is_global for a in addrs)


def read_saved_page(path):
    """A product page saved from the browser (Ctrl+S): (its HTML, the page's link or "" when the file does not say).
    TikTok answers code with its bot check, so the user's own saved page is the reliable way in."""
    with open(path, "rb") as f:
        html = f.read().decode("utf-8", "replace")
    if "__MODERN_ROUTER_DATA__" not in html:
        raise ProductError("This file has no TikTok Shop product data. Open the product page in Chrome, wait until it "
                           "has loaded, press Ctrl+S and pick the .html file it saves.")
    url = ""
    for pat in (r"<!-- saved from url=\(\d+\)(\S+?) -->", r'<link[^>]+rel="canonical"[^>]+href="([^"]+)"',
                r'<meta[^>]+property="og:url"[^>]+content="([^"]+)"'):
        m = re.search(pat, html)
        if m:
            try:
                url = check_url(m.group(1))
                break
            except ProductError:
                continue
    return html, url


def page_html(url):
    """The product page as TikTok sends it to a plain request; ProductError when TikTok answers with its bot check
    instead (then the page has to be opened in the user's Chrome)."""
    html = _get(check_url(url)).decode("utf-8", "replace")
    if "__MODERN_ROUTER_DATA__" not in html:
        raise ProductError("TikTok answered with its bot check instead of the product page.")
    return html


def fetch(url, folder, html):
    """Read the product page's data (`html`: the page) and save its photos (main ones, then one per colour/variant)
    as JPEGs in <folder>/images. Returns the product: title, price text and number, sold, rating, description,
    specs, images."""
    import cv2
    import numpy as np
    clean = check_url(url) if url else ""
    pi = _product_info(html)
    if not re.fullmatch(r"\d{1,32}", str(pi.get("product_id") or "")):  # it names the product's folder
        raise ProductError("The product page has no valid product id.")
    out = os.path.join(folder, "images")
    os.makedirs(out, exist_ok=True)
    images = []

    def save(img, name, label):
        urls = (img or {}).get("url_list") or []
        for u in urls + urls[:1]:  # the first address once more: one network hiccup should not lose the photo
            if not _public_https(u):  # a saved page is a file anyone could edit: only public https images
                continue
            try:
                buf = np.frombuffer(_get(u), np.uint8)
            except OSError:
                continue
            pic = cv2.imdecode(buf, cv2.IMREAD_COLOR)
            if pic is None:
                continue
            path = os.path.join(out, name + ".jpg")
            cv2.imencode(".jpg", pic, [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tofile(path)
            images.append({"path": path, "label": label, "w": pic.shape[1], "h": pic.shape[0]})
            return
    for i, img in enumerate(pi.get("images") or []):
        save(img, f"main{i + 1:02d}", f"Photo {i + 1}")
    for prop in pi.get("sale_props") or []:
        for i, v in enumerate(prop.get("sale_prop_values") or []):
            if v.get("image"):
                save(v["image"], f"variant{i + 1:02d}", f"{prop.get('prop_name', 'Variant')}: {v.get('prop_value', '')}")
    if not images:
        raise ProductError("Could not download any photo of the product.")
    desc = [b.get("text", "").strip() for b in pi.get("desc_blocks") or [] if (b.get("text") or "").strip()]
    price = pi.get("price") or {}
    return {
        "url": clean, "id": pi.get("product_id", ""), "title": pi.get("title", "").strip(),
        "price": price.get("real_price", ""), "priceNumber": _price_number(pi),
        "sold": pi.get("sold_count", ""), "rating": (pi.get("review") or {}).get("product_rating", ""),
        "description": "\n".join(desc)[:3000],
        "specs": [[s.get("name", ""), s.get("value", "")] for s in pi.get("specifications") or []],
        "images": images,
    }


def short_name(title):
    """The product's name without the shop's keyword list: its first clause, at most 8 words."""
    first = re.split(r"[,|/\-–(\[]", title)[0].strip()
    words = first.split()
    return " ".join(words[:8]) or title[:40]


def default_scenes(product):
    """Three scenes that suit any product: show it, use it, the price and the cart. `action` is for Veo (English),
    `line` is what the voice says (Vietnamese, about 6 s)."""
    name = short_name(product["title"]).lower()
    sold = product.get("sold") or ""
    rating = product.get("rating") or ""
    proof = (f"Đã bán hơn {int(sold):,} cái rồi".replace(",", ".") if str(sold).isdigit() and int(sold) >= 100
             else "Nhìn ngoài còn xinh hơn trong ảnh")
    if rating:
        proof += f", đánh giá {str(rating).replace('.', ',')} sao luôn đó."
    else:
        proof += ", dùng là mê luôn đó."
    n = product.get("priceNumber")
    price = f"Giá chỉ khoảng {round(n / 1000)} nghìn thôi" if n else "Giá đang rẻ lắm"
    return [
        {"action": "She turns the product slowly in her hands so the camera sees it from every side, then brings it "
                   "closer to show the details and the material.",
         "line": f"Mấy bà ơi, {name} này đang hot lắm nè, nhìn kỹ là mê liền."},
        {"action": "She uses the product the way it is meant to be used, showing clearly what it does and how easy "
                   "it is.",
         "line": proof},
        {"action": "She holds the product up next to the camera and gives a happy little nod, showing it one last time.",
         "line": f"{price}, bấm giỏ hàng góc trái để lấy liền nha!"},
    ]


def anchor_prompt(product, setting):
    name = short_name(product["title"])
    return ("Photorealistic vertical 9:16 photo for a TikTok product review, first-person POV from the viewer's eyes. "
            "A young Vietnamese woman's two hands, with short nude-pink nails and a thin gold ring, hold the product "
            f"from the reference photos ({name}) towards the camera. The product must look exactly like the reference "
            "photos: same shape, size, colours, print, logo and packaging. Use the main colour shown in the first "
            f"reference photo. Setting: {setting}, softly blurred background. No face in frame, no text, no captions, "
            "no price tags, no watermark.")


def clip_prompt(scene, voice):
    """`voice`: "google" (nobody speaks: AI Studio reads the line over it) or "veo" (Veo says the line)."""
    text = ("Handheld POV vertical video that starts exactly on this frame and continues it without a cut. "
            f"{scene['action'].strip()} Same two hands, same nails and ring, the same product exactly as in the frame "
            "(shape, colours, print), same room and light, steady camera, no cuts, no text on screen. ")
    if voice == "veo":
        return text + ("A young Vietnamese woman speaks off-camera in natural, cheerful Vietnamese: "
                       f"\"{scene['line'].strip()}\"")
    return text + "Nobody speaks: no voice, no talking, only soft natural room sound."


def model_scenes(product):
    """Three mirror-selfie scenes for the user's own model wearing the product (the "virtual model" style)."""
    pov = default_scenes(product)
    return [
        {"action": "She stands in front of the mirror taking a selfie, the phone covering her face, sways her hips "
                   "gently and turns a little to the left and to the right so the outfit shows from both sides.",
         "line": pov[0]["line"]},
        {"action": "She steps one foot forward and smooths the fabric with her free hand, showing the details, the "
                   "fit and the material in the mirror, the phone still hiding her face.",
         "line": pov[1]["line"]},
        {"action": "She turns side-on to the mirror, strikes a happy little pose and does a small twirl, then faces "
                   "the mirror again with the phone over her face.",
         "line": pov[2]["line"]},
    ]


def outfit_prompt(product):
    """Flow (Nano Banana): the model of the first reference photo, wearing the product of the other ones."""
    name = short_name(product["title"])
    return ("Photorealistic vertical 9:16 photo. The FIRST reference photo shows the model: keep her exactly the same "
            "(body shape, height, skin, hair, the phone hiding her face, the mirror, the room and the light). Dress "
            f"her in the product from the OTHER reference photos ({name}): exactly the same garment, with the same "
            "shape, length, colours, fabric, print and details. If the product is not clothing, she holds or wears it "
            "naturally. Mirror selfie: she stands in front of the mirror holding an iPhone that hides her face, full "
            "body visible from head to toe. No text, no captions, no price tags, no logo, no watermark.")


def model_clip_prompt(scene, voice):
    text = ("Vertical 9:16 video that starts exactly on this frame and continues it without a cut. A mirror selfie: "
            f"{scene['action'].strip()} Her face stays hidden behind the phone the whole time. The same woman, the same "
            "outfit exactly as in the frame (shape, colours, fabric, details), the same room and light, realistic "
            "natural motion, no cuts, no text on screen. ")
    if voice == "veo":
        return text + ("A young Vietnamese woman speaks in natural, cheerful Vietnamese: "
                       f"\"{scene['line'].strip()}\"")
    return text + "Nobody speaks: no voice, no talking, only soft natural room sound."


def last_frame(ffmpeg, mp4, jpg):
    subprocess.run([ffmpeg, "-v", "error", "-y", "-sseof", "-0.05", "-i", mp4, "-frames:v", "1", "-q:v", "1", jpg],
                   check=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return jpg


def _duration(ffprobe, path):
    out = subprocess.run([ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                         capture_output=True, text=True, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return float(out.stdout.strip() or 0)


def stitch(ffmpeg, ffprobe, clips, dst, lines=None, width=720):
    """Join the clips into one 9:16 video `width` wide (1080: upscaled with lanczos and a light sharpen). `lines`: one
    narration WAV per clip (AI Studio), each starting 0.25 s into its clip and sped up when it would run past the
    clip's end; None keeps the clips' own sound (Veo's voice)."""
    args = [ffmpeg, "-v", "error", "-y"]
    for c in clips:
        args += ["-i", c]
    n = len(clips)
    w, h = width, width * 16 // 9
    sharp = ",unsharp=5:5:0.6:5:5:0.0" if width > 720 else ""
    scale = "".join(f"[{i}:v]scale={w}:{h}:force_original_aspect_ratio=increase:flags=lanczos,crop={w}:{h},setsar=1,"
                    f"fps=24{sharp}[v{i}];" for i in range(n))
    if lines is None:
        graph = scale + "".join(f"[v{i}][{i}:a]" for i in range(n)) + f"concat=n={n}:v=1:a=1[v][a]"
    else:
        for w in lines:
            args += ["-i", w]
        starts, t = [], 0.0
        for c in clips:
            starts.append(t)
            t += _duration(ffprobe, c)
        parts = []
        for i, w in enumerate(lines):
            room = _duration(ffprobe, clips[i]) - 0.45
            speed = min(1.35, max(1.0, _duration(ffprobe, w) / room)) if room > 0 else 1.0
            delay = int((starts[i] + 0.25) * 1000)
            parts.append(f"[{n + i}:a]atempo={speed:.3f},adelay={delay}|{delay}[l{i}];")
        mix = "".join(f"[l{i}]" for i in range(len(lines)))
        graph = (scale + "".join(f"[v{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=0[v];" + "".join(parts)
                 + f"{mix}amix=inputs={len(lines)}:normalize=0,apad,atrim=0:{t:.3f}[a]")
    import editor
    _label, enc, pix = editor._encoder_args(ffmpeg, w, h, 24)
    args += ["-filter_complex", graph, "-map", "[v]", "-map", "[a]", *enc, "-pix_fmt", pix,
             "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", dst]
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace",
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if r.returncode:
        raise RuntimeError(f"Joining the clips failed: {r.stderr.strip()[-300:]}")
    return dst


def thumb(path, w=180):
    """A small 9:16 JPEG (a photo, or the middle of a clip) as a data: URL for the tab; "" when unreadable."""
    import base64
    import cv2
    import numpy as np
    img = None
    if path.lower().endswith(".mp4"):
        cap = cv2.VideoCapture(path)
        cap.set(cv2.CAP_PROP_POS_FRAMES, max(0, int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) // 2))
        ok, img = cap.read()
        cap.release()
    elif os.path.isfile(path):
        img = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return ""
    h = w * 16 // 9
    k = min(w / img.shape[1], h / img.shape[0])
    small = cv2.resize(img, (max(1, int(img.shape[1] * k)), max(1, int(img.shape[0] * k))), interpolation=cv2.INTER_AREA)
    canvas = np.full((h, w, 3), 24, np.uint8)
    y, x = (h - small.shape[0]) // 2, (w - small.shape[1]) // 2
    canvas[y:y + small.shape[0], x:x + small.shape[1]] = small
    ok, buf = cv2.imencode(".jpg", canvas, [cv2.IMWRITE_JPEG_QUALITY, 78])
    return "data:image/jpeg;base64," + base64.b64encode(buf.tobytes()).decode() if ok else ""


def remove_sparkle(path):
    """Flow's pictures carry a Gemini sparkle in the lower right corner, and Veo would keep it in every clip: find the
    bright four-point star there (brighter than its blurred surroundings, shaped like the sparkle) and paint it over.
    Returns True if one was found."""
    import math
    import cv2
    import numpy as np
    img = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return False
    h, w = img.shape[:2]
    y0, x0 = int(h * 0.80), int(w * 0.68)
    gray = cv2.cvtColor(img[y0:, x0:], cv2.COLOR_BGR2GRAY)
    bg = cv2.medianBlur(gray, 2 * (w // 14) + 1)
    raw = ((gray.astype(np.int16) - bg.astype(np.int16)) > 8).astype(np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(raw)
    best, best_iou = None, 0.55
    for i in range(1, n):
        x, y, bw, bh, area = stats[i]
        if not (w * 0.03 <= max(bw, bh) <= w * 0.1 and 0.75 <= bw / max(bh, 1) <= 1.33):
            continue
        cx, cy, r = x + bw / 2, y + bh / 2, max(bw, bh) / 2
        pts = [(cx + (r if k % 2 == 0 else r * 0.38) * math.cos(-math.pi / 2 + k * math.pi / 4),
                cy + (r if k % 2 == 0 else r * 0.38) * math.sin(-math.pi / 2 + k * math.pi / 4)) for k in range(8)]
        star = np.zeros_like(raw)
        cv2.fillPoly(star, [np.array(pts, np.int32)], 1)
        comp = (labels == i).astype(np.uint8)
        iou = (star & comp).sum() / max(1, (star | comp).sum())
        if iou > best_iou:
            best, best_iou = i, iou
    if best is None:
        return False
    mask = np.zeros((h, w), np.uint8)
    mask[y0:, x0:][labels == best] = 255
    mask = cv2.dilate(mask, np.ones((11, 11), np.uint8))
    out = cv2.inpaint(img, mask, 9, cv2.INPAINT_TELEA)
    cv2.imencode(os.path.splitext(path)[1] or ".jpg", out, [cv2.IMWRITE_JPEG_QUALITY, 95])[1].tofile(path)
    return True


# ---------- Flow's sparkle on Veo clips: undone by reversing its alpha (masks in assets/watermark) ----------
# The sparkle is a semi-transparent white layer:  seen = (1 - a) * original + a * white, so
# original = (seen - a * white) / (1 - a). The masks (per resolution, built from Flow videos) give a for each pixel;
# the thin band along the star's edge, where compression differs from clip to clip, is replaced by a 7x7 median.
# Ported from the user's faceless-video-studio (src/assembly/watermark.py).
MASK_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "assets", "watermark")
WHITE_Y, WHITE_C = 235, 128            # the star's white in the "tv" range Flow writes
_LUMA_RANGE, _CHROMA_RANGE = (16 * 257, 235 * 257), (16 * 257, 240 * 257)
STRENGTH_RANGE, STRENGTH_ABSENT = (0.6, 1.4), 0.3


def _mask(width, height):
    try:
        with open(os.path.join(MASK_DIR, "masks.json"), encoding="utf-8") as f:
            info = json.load(f).get(f"{width}x{height}")
    except (OSError, ValueError):
        return None
    if not info:
        return None
    folder = os.path.join(MASK_DIR, f"{width}x{height}")
    files = {n: os.path.join(folder, n + ".png") for n in ("alpha_y", "alpha_c", "edge_y", "edge_c", "core_y", "ring_y")}
    return {**info, "files": files} if all(os.path.isfile(p) for p in files.values()) else None


def _strength(ffmpeg, path, mask):
    """How strong the clip's sparkle is against the mask's (k), from frames whose background round the star is even;
    None when the clip has no sparkle (subtracting a star that is not there would print a dark one)."""
    import cv2
    import numpy as np
    x, y, n = mask["x"], mask["y"], mask["size"]
    core = cv2.imread(mask["files"]["core_y"], cv2.IMREAD_GRAYSCALE) > 0
    ring = cv2.imread(mask["files"]["ring_y"], cv2.IMREAD_GRAYSCALE) > 0
    raw = subprocess.run([ffmpeg, "-v", "error", "-i", path, "-vf", f"fps=4,crop={n}:{n}:{x}:{y}", "-f", "rawvideo",
                          "-pix_fmt", "yuv420p", "-"], capture_output=True, check=True,
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
    # the Y plane as stored ("gray" would stretch tv range to full range and overstate k by 255/219)
    size = n * n * 3 // 2
    frames = np.frombuffer(raw, np.uint8)[:len(raw) // size * size].reshape(-1, size)[:, :n * n]
    frames = frames.reshape(-1, n, n).astype(np.float32)
    even, every = [], []
    for f in frames:
        bg = f[ring].mean()
        if bg >= 200:
            continue
        k = (f[core].mean() - bg) / (mask["alpha_core"] * (WHITE_Y - bg))
        every.append(k)
        if f[ring].std() < 12:
            even.append(k)
    if len(even) >= 3:
        k = float(np.median(even))
        return None if k < STRENGTH_ABSENT else min(max(k, STRENGTH_RANGE[0]), STRENGTH_RANGE[1])
    if len(every) >= 3:
        return None if float(np.median(every)) < STRENGTH_ABSENT else 1.0
    return 1.0


def strip_watermark(ffmpeg, ffprobe, path, log=lambda _m: None):
    """Remove Flow's sparkle from the clip at `path` (in place). False when there is no mask for its size or no
    sparkle in it."""
    out = subprocess.run([ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                          "-of", "csv=p=0", path], capture_output=True, text=True,
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout.strip()
    try:
        width, height = (int(v) for v in out.split(",")[:2])
    except ValueError:
        return False
    mask = _mask(width, height)
    if not mask:
        log(f"No sparkle mask for {width}x{height} clips - the sparkle stays")
        return False
    k = _strength(ffmpeg, path, mask)
    if k is None:
        return False
    k = round(k, 4)
    f = mask["files"]
    x, y, n = mask["x"], mask["y"], mask["size"]

    def plane(name, alpha, edge, white, lo, hi):
        expr = f"clip((A-{k}*B*{white * 257}/65535)/(1-{k}*B/65535),{lo},{hi})"
        return (f"[{name}]format=gray16le[{name}16];[{name}16][{alpha}]blend=all_expr='{expr}'[{name}c];"
                f"[{name}c]split[{name}c1][{name}c2];[{name}c2]median=radius=3[{name}m];"
                f"[{name}c1][{name}m][{edge}]maskedmerge,format=gray[{name}f]")
    graph = ";".join([
        "[0:v]format=yuv420p,split[base][reg]",
        f"[reg]crop={n}:{n}:{x}:{y},extractplanes=y+u+v[y][u][v]",
        "[1:v]format=gray16le[ay]", "[2:v]format=gray16le,split[acu][acv]",
        "[3:v]format=gray16le[ey]", "[4:v]format=gray16le,split[ecu][ecv]",
        plane("y", "ay", "ey", WHITE_Y, *_LUMA_RANGE),
        plane("u", "acu", "ecu", WHITE_C, *_CHROMA_RANGE),
        plane("v", "acv", "ecv", WHITE_C, *_CHROMA_RANGE),
        "[yf][uf][vf]mergeplanes=0x001020:yuv420p[clean]",
        f"[base][clean]overlay={x}:{y},format=yuv420p[out]"])
    import editor
    _label, enc, pix = editor._encoder_args(ffmpeg, width, height, 24)
    tmp = path[:-4] + ".clean.mp4"
    args = [ffmpeg, "-v", "error", "-y", "-i", path]
    for name in ("alpha_y", "alpha_c", "edge_y", "edge_c"):
        args += ["-i", f[name]]
    args += ["-filter_complex", graph, "-map", "[out]", "-map", "0:a?", *enc, "-pix_fmt", pix, "-c:a", "copy",
             "-movflags", "+faststart", tmp]
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace",
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if r.returncode or not os.path.isfile(tmp):
        log(f"Removing the sparkle failed: {r.stderr.strip()[-200:]}")
        return False
    os.replace(tmp, path)
    return True


# ---------- Lookbook: one model, several products (outfits), a short clip each, cut to music with a hook ----------
LOOK_HOOK = "Lương 5 củ\nMà tưởng 50 củ\n\nVì diện đồ như này"
LOOK_MUSIC = ("Instrumental only, no vocals. Upbeat, trendy fashion lookbook beat for a TikTok outfit video: punchy "
              "drums, groovy bass, bright synth stabs, confident and stylish, steady 120 BPM, no long intro.")
LOOK_SECONDS = 3.5
LOOK_MAX = 6
LOOK_MOVES = [
    "She turns slowly on the spot to show the outfit from the front and the side, then faces the camera with one hand "
    "on her hip.",
    "She walks two steps towards the camera with a confident model walk, then stops and strikes a pose.",
    "She sways gently, smooths the outfit with both hands and does a small half-turn so the cut and the fabric show.",
    "She does a light twirl so the outfit moves, then faces the camera and opens her arms a little, smiling.",
    "She steps to the side, glances over her shoulder at the camera, then turns back to face it.",
    "She points both hands at the outfit, does a cute little shoulder shimmy and holds a pose.",
]


def look_outfit_prompt(product):
    """Flow (Nano Banana): the model of the first reference photo, in the same room and framing, wearing the product
    of the other ones."""
    name = short_name(product["title"])
    return ("Photorealistic vertical 9:16 photo for a TikTok outfit lookbook. The FIRST reference photo shows the "
            "model: keep her exactly the same (face or the phone hiding it, body shape, height, skin, hair), and keep "
            "the same room, background, light and camera framing. She stands full body, head to toe in frame. Dress "
            f"her in the product from the OTHER reference photos ({name}): exactly the same garment, with the same "
            "shape, length, colours, fabric, print and details, styled with simple matching shoes. If the product is "
            "not clothing, she wears or holds it naturally. No text, no captions, no price tags, no logo, no watermark.")


LOOK_CHAIN_START = 0.25  # a chained clip starts on the cut frame of the one before: only Veo's first instant is cut


def look_redress_prompt():
    """Flow (Nano Banana): the frame where the last scene is cut, the same in every way but the clothes, which become
    the outfit of the second reference photo (the next scene starts on it, so the move goes on without a jump)."""
    return ("Photorealistic vertical 9:16 photo. The FIRST reference photo is a frame of a video: keep it exactly the "
            "same - the same woman (face or the phone hiding it, hair, body), the same pose, hands, position and size "
            "in the frame, the same room, light and camera framing. Change ONLY her clothes and shoes to the outfit she "
            "wears in the SECOND reference photo: exactly the same garment, shape, length, colours, fabric, print and "
            "details. No text, no captions, no logo, no watermark.")


def grab_frame(ffmpeg, video, t, dst):
    """Save the frame of `video` at `t` seconds as a JPEG."""
    r = subprocess.run([ffmpeg, "-v", "error", "-y", "-ss", f"{max(0.0, t):.3f}", "-i", video, "-frames:v", "1",
                        "-q:v", "2", dst], capture_output=True, text=True, encoding="utf-8", errors="replace",
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if r.returncode or not os.path.isfile(dst):
        raise RuntimeError(f"Could not take a frame of {os.path.basename(video)}: {r.stderr.strip()[-200:]}")
    return dst


def look_cut(duration, seconds, offset):
    """(start, length) of the part of a clip `duration` long that the lookbook keeps."""
    a = offset if duration >= seconds + offset + 0.05 else max(0.0, duration - seconds - 0.05)
    return a, min(seconds, duration - a)


def look_clip_prompt(move, chained=False):
    if chained:  # the frame is the cut point of the scene before: the dance goes on from it
        move = ("She is in the middle of a move: she continues it smoothly from this exact pose at the same rhythm, "
                "with no pause at the start. " + move.strip())
    return ("Vertical 9:16 video that starts exactly on this frame and continues it without a cut. A fashion lookbook "
            f"shot, the camera steady at the same framing: {move.strip()} The same woman, the same outfit exactly as "
            "in the frame (shape, colours, fabric, details), the same room and light, realistic natural motion, no "
            "cuts, no text on screen. Nobody speaks: no voice, only soft room sound.")


def _ass_text(text):
    return text.replace("\\", "\\\\").replace("{", "(").replace("}", ")")


def look_hook_ass(path, paragraphs, starts, seconds):
    """Write the hook captions: paragraph k (lines separated by newlines) shows over part k (`seconds`: one length
    for all, or one per part), at the top, the first line yellow and the rest white, bold with a black outline (the
    style of TikTok outfit videos)."""
    lengths = list(seconds) if isinstance(seconds, (list, tuple)) else [seconds] * len(starts)
    def ts(t):
        return f"{int(t // 3600)}:{int(t % 3600 // 60):02d}:{t % 60:05.2f}"
    rows = []
    for k, para in enumerate(paragraphs[:len(starts)]):
        lines = [ln.strip() for ln in para.splitlines() if ln.strip()]
        if not lines or lines == ["-"]:  # "-": this outfit has no text
            continue
        text = "\\N".join(("{\\c&H0033D4FF&}" if i == 0 else "{\\c&H00FFFFFF&}") + _ass_text(ln)
                           for i, ln in enumerate(lines))
        rows.append(f"Dialogue: 0,{ts(starts[k] + 0.05)},{ts(starts[k] + lengths[k] - 0.05)},H,,0,0,0,,{text}")
    with open(path, "w", encoding="utf-8-sig") as f:
        f.write("[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 2\n\n"
                "[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, "
                "BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, "
                "Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\n"
                "Style: H,Segoe UI Black,96,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,6,2,"
                "8,60,60,170,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, "
                "Text\n" + "\n".join(rows) + "\n")
    return bool(rows)


def look_stitch(ffmpeg, ffprobe, clips, dst, hook="", music=None, seconds=LOOK_SECONDS, offsets=None):
    """Join `seconds` (one length, or one per clip) of each clip (from 1 s in, past Veo's still start) into one
    1080x1920 video (`offsets`: where each clip is cut from, default 1 s), the hook
    paragraphs (separated by a blank line) over the outfits in order, the music under it all (the clips' own sound
    is dropped), faded out at the end."""
    import editor
    folder = os.path.dirname(os.path.abspath(dst))
    cuts = []
    lengths = list(seconds) if isinstance(seconds, (list, tuple)) else [seconds] * len(clips)
    offs = list(offsets) if offsets else [1.0] * len(clips)
    for c, seconds, off in zip(clips, lengths, offs):
        cuts.append(look_cut(_duration(ffprobe, c), seconds, off))
    starts, t = [], 0.0
    for _a, ln in cuts:
        starts.append(t)
        t += ln
    total = t
    args = [ffmpeg, "-v", "error", "-y"]
    for c in clips:
        args += ["-i", os.path.abspath(c)]
    n = len(clips)
    parts = [f"[{i}:v]trim=start={a:.3f}:duration={ln:.3f},setpts=PTS-STARTPTS,scale=1080:1920:"
             f"force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920,setsar=1,fps=30,"
             f"unsharp=5:5:0.6:5:5:0.0[v{i}]" for i, (a, ln) in enumerate(cuts)]
    graph = ";".join(parts) + ";" + "".join(f"[v{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=0[cat]"
    paras = [p for p in re.split(r"\n\s*\n", (hook or "").strip()) if p.strip()]
    ass = "lookbook_hook.ass"
    if paras and look_hook_ass(os.path.join(folder, ass), paras, starts, [ln for _a, ln in cuts]):
        graph += f";[cat]subtitles={ass}[v]"   # relative: ffmpeg runs in `folder` (no drive colon to escape)
    else:
        graph += ";[cat]null[v]"
    if music and os.path.isfile(music):
        args += ["-i", os.path.abspath(music)]
        graph += (f";[{n}:a]atrim=0:{total:.3f},asetpts=PTS-STARTPTS,afade=t=in:d=0.3,"
                  f"afade=t=out:st={max(0, total - 1.2):.3f}:d=1.2,apad,atrim=0:{total:.3f}[a]")
    else:
        args += ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"]
        graph += f";[{n}:a]atrim=0:{total:.3f}[a]"
    _label, enc, pix = editor._encoder_args(ffmpeg, 1080, 1920, 30)
    args += ["-filter_complex", graph, "-map", "[v]", "-map", "[a]", *enc, "-pix_fmt", pix, "-c:a", "aac", "-b:a",
             "192k", "-movflags", "+faststart", os.path.abspath(dst)]
    r = subprocess.run(args, capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=folder,
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    if r.returncode:
        raise RuntimeError(f"Joining the lookbook failed: {r.stderr.strip()[-300:]}")
    return dst
