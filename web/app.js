"use strict";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const ICONS = {
  check: '<svg viewBox="0 0 24 24"><path d="M5 12l5 5L20 7"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  info: '<svg viewBox="0 0 24 24"><path d="M12 8h.01M11 12h1v5h1"/></svg>',
  yt: '<svg viewBox="0 0 24 24"><path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15V9l5.2 3z"/></svg>',
  fb: '<svg viewBox="0 0 24 24"><path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.3v7A10 10 0 0 0 22 12z"/></svg>',
  dy: '<svg viewBox="0 0 24 24"><path d="M16.6 3c.4 2.1 1.8 3.6 3.9 3.9v3.2c-1.5 0-2.9-.4-4-1.2v6.4a5.6 5.6 0 1 1-5.6-5.6c.3 0 .6 0 .9.1v3.2a2.5 2.5 0 1 0 1.6 2.3V3z"/></svg>',
  ig: '<svg viewBox="0 0 24 24"><path fill-rule="evenodd" d="M7.5 2h9A5.5 5.5 0 0 1 22 7.5v9a5.5 5.5 0 0 1-5.5 5.5h-9A5.5 5.5 0 0 1 2 16.5v-9A5.5 5.5 0 0 1 7.5 2zm0 2A3.5 3.5 0 0 0 4 7.5v9A3.5 3.5 0 0 0 7.5 20h9a3.5 3.5 0 0 0 3.5-3.5v-9A3.5 3.5 0 0 0 16.5 4zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 2a3 3 0 1 0 0 6 3 3 0 0 0 0-6zm5.3-3.3a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4z"/></svg>',
  send: '<svg viewBox="0 0 24 24"><path d="M3.4 20.4l17.4-7.5a1 1 0 0 0 0-1.8L3.4 3.6a.99.99 0 0 0-1.39.91L2 9.12c0 .5.37.93.87.99L17 12 2.87 13.88c-.5.07-.87.5-.87 1l.01 4.61c0 .71.73 1.2 1.39.91z"/></svg>',
  heart: '<svg viewBox="0 0 24 24"><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.6 1.1 5 2.9 1.4-1.8 3-2.9 5-2.9 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z"/></svg>',
  trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
  open: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  external: '<svg viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>',
  folder: '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  undo: '<svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  scissors: '<svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12"/></svg>',
};

const SOURCES = {
  youtube: {
    placeholder: "Paste a YouTube channel URL — …/@channel/shorts for Shorts, …/@channel for long videos (Smart cut)",
    emptyTitle: "Grab YouTube Shorts",
    emptySub: "Paste a channel link above and hit Fetch. All Shorts of the channel will show up here.",
  },
  facebook: {
    placeholder: "Paste a Facebook page URL — e.g. https://www.facebook.com/page/reels",
    emptyTitle: "Grab Facebook Reels",
    emptySub: "Connect your Facebook account once, then paste a fanpage link and hit Fetch.",
  },
  douyin: {
    placeholder: "Paste a Douyin user URL — e.g. https://www.douyin.com/user/MS4wLjABAAAA…",
    emptyTitle: "Grab Douyin videos",
    emptySub: "Paste a Douyin user link and hit Fetch. Guests only get the ~20 newest videos for a few visits — connect Douyin to load every video reliably.",
  },
  instagram: {
    placeholder: "Paste an Instagram profile URL — e.g. https://www.instagram.com/username/reels/",
    emptyTitle: "Grab Instagram Reels",
    emptySub: "Paste a profile link and hit Fetch. Guests only get the ~12 newest reels — connect Instagram to load every reel.",
  },
};

const PLATFORMS = {
  youtube: { name: "YouTube", icon: () => ICONS.yt },
  facebook: { name: "Facebook", icon: () => ICONS.fb },
  douyin: { name: "Douyin", icon: () => ICONS.dy },
  instagram: { name: "Instagram", icon: () => ICONS.ig },
};

function kindOfUrl(url) {
  if (/douyin\.com/i.test(url)) return "douyin";
  if (/instagram\.com|instagr\.am/i.test(url)) return "instagram";
  if (/facebook\.com|fb\.com/i.test(url)) return "facebook";
  return "youtube";
}

const state = {
  view: "youtube",
  busy: false,
  downloading: false,
  engine: { current: "", latest: "", updateAvailable: false, installed: "" },
  dir: "",
  saved: [],
  history: [],
  histFilter: "all",
  histQuery: "",
  histSelected: new Set(), // "kind:id" of downloaded videos picked for Edit / Post selected
  fbLoggedIn: false,
  dyLoggedIn: false,
  igLoggedIn: false,
  lists: {
    youtube: { videos: [], selected: new Set(), gen: 0, hidden: 0, folder: "" },
    facebook: { videos: [], selected: new Set(), gen: 0, hidden: 0, folder: "" },
    douyin: { videos: [], selected: new Set(), gen: 0, hidden: 0, folder: "", limited: false },
    instagram: { videos: [], selected: new Set(), gen: 0, hidden: 0, folder: "", limited: false },
  },
};
let api = null;

/* ---------- views & tabs ---------- */
function setView(view) {
  state.view = view;
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === view));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${view}`));
  $("#dock").classList.toggle("hidden", ["saved", "downloaded", "tiktok", "research", "keys", "logs", "editor"].includes(view));
  window.onEditorView?.(view === "editor");
  movePill();
  updateCounts();
  renderDir();
  if (LAZY_CAPTIONS.includes(view)) scheduleCaptions();
  if (view === "downloaded") loadHistory();
  if (view === "tiktok") loadTT();
  if (view === "logs") loadLogs();
  if (view === "research") window.loadResearch?.();
  if (view === "keys") window.loadKeys?.();
  if (view === "accounts") window.loadAccounts?.();
}

function movePill() {
  const active = $(".tab.active");
  if (!active) return;
  const pill = $("#tabPill");
  pill.style.width = `${active.offsetWidth}px`;
  pill.style.transform = `translateX(${active.offsetLeft}px)`;
}

function buildSourceView(kind) {
  const view = $(`#view-${kind}`);
  view.append($("#sourceTpl").content.cloneNode(true));
  const cfg = SOURCES[kind];
  const url = $(".url", view);
  url.placeholder = cfg.placeholder;
  url.addEventListener("keydown", (e) => { if (e.key === "Enter") fetchList(kind); });
  $(".fetch", view).addEventListener("click", () => fetchList(kind));
  $(".save-link", view).addEventListener("click", () => saveFromSource(kind));
  $(".select-all", view).addEventListener("click", () => selectAll(kind, true));
  $(".clear", view).addEventListener("click", () => selectAll(kind, false));
  $(".empty-title", view).textContent = cfg.emptyTitle;
  $(".empty-sub", view).textContent = cfg.emptySub;
  $(".empty", view).classList.add("on");
  $(".grid", view).addEventListener("click", (e) => {
    const card = e.target.closest(".card:not(.skeleton)");
    if (card) toggleCard(kind, card);
  });
  if (LAZY_CAPTIONS.includes(kind)) setupCaptionObserver(view);
}

/* ---------- grid ---------- */
function showSkeleton(kind) {
  const view = $(`#view-${kind}`);
  $(".empty", view).classList.remove("on");
  $(".grid", view).innerHTML = Array.from({ length: 14 },
    () => '<div class="card skeleton"><div class="thumb"></div><div class="title"></div></div>').join("");
}

function showSkeletonOff(kind) {
  if ($(`#view-${kind} .card.skeleton`)) renderGrid(kind);
}

/* 90 -> "1m30s", 10 -> "10s", 1040 -> "17m20s", 3725 -> "1h2m5s" */
function fmtLength(sec) {
  sec = Math.round(Number(sec) || 0);
  if (sec <= 0) return "";
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? `${h}h` : "") + (m ? `${m}m` : "") + (s || (!h && !m) ? `${s}s` : "");
}

/* unix seconds -> "40 minutes ago", "1 day ago", "40 days ago" */
function timeAgo(ts) {
  if (!ts) return "";
  const s = Math.max(0, Date.now() / 1000 - Number(ts));
  const say = (n, unit) => `${n} ${unit}${n === 1 ? "" : "s"} ago`;
  if (s < 60) return "just now";
  if (s < 3600) return say(Math.floor(s / 60), "minute");
  if (s < 86400) return say(Math.floor(s / 3600), "hour");
  return say(Math.floor(s / 86400), "day");
}

function cardMetaHTML(v) {
  const ago = timeAgo(v.uploaded);
  return ago ? `<span title="${esc(new Date(v.uploaded * 1000).toLocaleString())}">${ago}</span>` : "";
}

/* duration / upload time arrived after the card was drawn */
function updateCardMeta(kind, i) {
  const card = cardEl(kind, i);
  const v = state.lists[kind].videos[i];
  if (!card || !v) return;
  const len = fmtLength(v.duration);
  let dur = $(".dur", card);
  if (len && !dur) {
    dur = document.createElement("div");
    dur.className = "dur";
    $(".thumb", card).appendChild(dur);
  }
  if (dur) dur.textContent = len;
  $(".ago", card).innerHTML = cardMetaHTML(v);
}

function cardHTML(v, i) {
  const title = v.title || "Loading caption…";
  return `<div class="card" data-i="${i}">
    <div class="thumb">
      <img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(v.thumb)}" onload="this.classList.add('loaded')" alt="">
      <div class="shade"></div>
      <span class="badge"></span>
      <div class="check">${ICONS.check}</div>
      ${v.views ? `<div class="views">${v.stat === "likes" ? ICONS.heart : ICONS.play}${esc(v.views)}</div>` : ""}
      ${v.duration ? `<div class="dur">${fmtLength(v.duration)}</div>` : ""}
      <div class="cbar"><i></i></div>
    </div>
    <div class="title${v.title ? "" : " pending"}" title="${esc(v.title)}">${esc(title)}</div>
    <div class="ago">${cardMetaHTML(v)}</div>
  </div>`;
}

function renderGrid(kind) {
  const view = $(`#view-${kind}`);
  const L = state.lists[kind];
  const grid = $(".grid", view);
  $(".grid-wrap", view).scrollTop = 0;
  grid.innerHTML = L.videos.map(cardHTML).join("");
  const empty = $(".empty", view);
  empty.classList.toggle("on", L.videos.length === 0);
  if (!L.videos.length && L.hidden) {
    $(".empty-title", view).textContent = "You're all caught up";
    $(".empty-sub", view).textContent = `All ${L.hidden} videos of this source were already downloaded.`;
  } else if (!L.videos.length) {
    $(".empty-title", view).textContent = "No videos found";
    $(".empty-sub", view).textContent = "Double-check the link, or try another channel / page.";
  }
  if (LAZY_CAPTIONS.includes(kind)) observeCards(kind);
  updateCounts();
}

function cardEl(kind, i) {
  return $(`#view-${kind} .card[data-i="${i}"]`);
}

function toggleCard(kind, card) {
  const i = Number(card.dataset.i);
  const sel = state.lists[kind].selected;
  sel.has(i) ? sel.delete(i) : sel.add(i);
  card.classList.toggle("selected", sel.has(i));
  updateCounts();
}

function selectAll(kind, on) {
  const L = state.lists[kind];
  L.selected = on ? new Set(L.videos.map((_, i) => i)) : new Set();
  $$(`#view-${kind} .card:not(.skeleton)`).forEach((c) => c.classList.toggle("selected", on));
  updateCounts();
}

function updateCounts() {
  for (const kind of Object.keys(state.lists)) {
    const L = state.lists[kind];
    const chip = $(`#view-${kind} .count`);
    if (chip) chip.innerHTML = `<b>${L.selected.size}</b>&nbsp;/ ${L.videos.length} selected`
      + (L.hidden ? `&nbsp;·&nbsp;${L.hidden} downloaded hidden` : "");
  }
  const L = state.lists[state.view];
  $("#dlCount").textContent = L ? L.selected.size : 0;
  $("#savedCount").textContent = state.saved.length;
  $("#historyCount").textContent = state.history.length;
  syncDisabled();
}

/* ---------- captions, durations and upload times (lazy, for visible cards) ---------- */
const LAZY_CAPTIONS = ["facebook", "instagram", "youtube"];
let captionTimer = null;
const captionsRequested = { facebook: new Set(), instagram: new Set(), youtube: new Set() };

function setupCaptionObserver(view) {
  $(".grid-wrap", view).addEventListener("scroll", scheduleCaptions, { passive: true });
  window.addEventListener("resize", scheduleCaptions);
  // scroll events are frame-driven and can stall while the window is occluded; poll as a fallback
  setInterval(requestVisibleCaptions, 1000);
}

function observeCards(kind) {
  captionsRequested[kind] = new Set();
  scheduleCaptions();
}

function scheduleCaptions() {
  clearTimeout(captionTimer);
  captionTimer = setTimeout(requestVisibleCaptions, 200);
}

function requestVisibleCaptions() {
  const kind = state.view;
  if (!LAZY_CAPTIONS.includes(kind) || !api) return;
  const wrap = $(`#view-${kind} .grid-wrap`).getBoundingClientRect();
  const videos = state.lists[kind].videos;
  const requested = captionsRequested[kind];
  const wanted = [];
  for (const card of $$(`#view-${kind} .card:not(.skeleton)`)) {
    const r = card.getBoundingClientRect();
    if (r.bottom < wrap.top - 300 || r.top > wrap.bottom + 300) continue;
    const i = Number(card.dataset.i);
    if (videos[i] && (!videos[i].title || !videos[i].uploaded) && !requested.has(i)) wanted.push(i);
  }
  if (!wanted.length) return;
  wanted.forEach((i) => requested.add(i));
  api.load_captions(kind, wanted);
}

/* ---------- busy / progress ---------- */
function setBusy(busy) {
  state.busy = busy;
  $("#sysDot").classList.toggle("busy", busy);
  $("#sysText").textContent = busy ? "WORKING" : "READY";
  syncDisabled();
}

function syncDisabled() {
  $$(".fetch").forEach((b) => (b.disabled = state.busy));
  $$(".fb-connect button").forEach((b) => (b.disabled = state.busy));
  $("#engineBtn").disabled = state.busy && !state.engine.installed;
  const L = state.lists[state.view];
  $("#dlBtn").disabled = state.busy || !L || L.selected.size === 0;
  $("#dlBtn").classList.toggle("hidden", state.downloading);
  $("#markBtn").disabled = $("#dlBtn").disabled;
  $("#markBtn").classList.toggle("hidden", state.downloading);
  $("#scBtn").classList.toggle("hidden", state.downloading || state.view !== "youtube" || !L?.long);
  $("#scBtn").disabled = state.busy || !L || L.selected.size !== 1;
  $("#cancelBtn").classList.toggle("hidden", !state.downloading);
}

function renderEngine() {
  const e = state.engine;
  const btn = $("#engineBtn");
  btn.classList.toggle("update", e.updateAvailable && !e.installed);
  btn.classList.toggle("restart", !!e.installed);
  if (e.installed) {
    $("#engineText").textContent = `Restart to use ${e.installed}`;
    btn.title = "A newer yt-dlp is installed — click to restart the app";
  } else if (e.updateAvailable) {
    $("#engineText").textContent = `Update yt-dlp → ${e.latest}`;
    btn.title = `Installed: ${e.current}. Click to update to ${e.latest}`;
  } else {
    $("#engineText").textContent = `yt-dlp ${e.current}`;
    btn.title = "Download engine (yt-dlp) — click to check for updates";
  }
  syncDisabled();
}

async function engineClick() {
  if (state.engine.installed) return api.restart();
  if (!(await api.update_engine())) toast("error", "Busy", "Please wait for the current task to finish.");
}

function setStatus(text, progress) {
  if (text) $("#statusText").textContent = text;
  const track = $("#dock .track");
  if (progress === null) {
    track.classList.add("indeterminate");
    $("#pctText").textContent = "";
  } else if (typeof progress === "number") {
    track.classList.remove("indeterminate");
    $("#pfill").style.width = `${Math.round(progress * 100)}%`;
    $("#pctText").textContent = progress > 0 ? `${Math.round(progress * 100)}%` : "";
  }
}

/* ---------- toasts ---------- */
function toast(type, title, message = "", action = null) {
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  const icon = type === "success" ? ICONS.check : type === "error" ? ICONS.x : ICONS.info;
  el.innerHTML = `<div class="ti">${icon}</div><div class="tb"><div class="tt">${esc(title)}</div>${message ? `<div class="tm">${esc(message)}</div>` : ""}</div>`;
  if (action) {
    const btn = document.createElement("button");
    btn.className = "btn ghost sm ta";
    btn.textContent = action.label;
    btn.addEventListener("click", action.run);
    $(".tb", el).append(btn);
  }
  $("#toasts").append(el);
  const close = () => { el.classList.add("out"); setTimeout(() => el.remove(), 300); };
  setTimeout(close, type === "error" ? 8000 : 4500);
  el.addEventListener("dblclick", close);
}

/* ---------- actions ---------- */
async function fetchList(kind) {
  if (state.busy) return;
  const input = $(`#view-${kind} .url`);
  const res = await api.fetch(kind, input.value);
  if (!res.ok) return toast("error", "Can't fetch", res.error);
  input.value = res.url;
  state.lists[kind].selected = new Set();
  showSkeleton(kind);
  updateCounts();
}

async function download() {
  const kind = state.view;
  const L = state.lists[kind];
  if (!L || !L.selected.size) return;
  const res = await api.download(kind, [...L.selected], state.dir);
  if (!res.ok) toast("error", "Can't download", res.error);
}

async function markDownloaded() {
  const kind = state.view;
  const L = state.lists[kind];
  if (!L || !L.selected.size) return;
  const res = await api.mark_as_downloaded(kind, [...L.selected]);
  if (!res.ok) return toast("error", "Can't add", res.error);
  const wrap = $(`#view-${kind} .grid-wrap`);
  const top = wrap.scrollTop;
  L.videos = res.videos;
  L.gen = res.gen;
  L.selected = new Set();
  L.hidden += res.count;
  renderGrid(kind);
  wrap.scrollTop = top;
  loadHistory();
  toast("success", `Added ${res.count} video${res.count > 1 ? "s" : ""} to downloaded`,
    "They are hidden from now on. Undo from the Downloaded tab.");
}

async function chooseDir() {
  const dir = await api.choose_dir(state.dir);
  if (dir) {
    state.dir = dir;
    renderDir();
  }
}

function renderDir() {
  const folder = state.lists[state.view]?.folder;
  const sep = state.dir.includes("/") && !state.dir.includes("\\") ? "/" : "\\";
  const full = folder ? `${state.dir.replace(/[\\/]+$/, "")}${sep}${folder}` : state.dir;
  $("#dirText").textContent = full;
  $("#folderBtn").title = folder ? `${full}\n(a subfolder per channel / page is created automatically)` : state.dir;
}

function renderFbConnect() {
  const box = $("#view-facebook .fb-connect");
  box.innerHTML = state.fbLoggedIn
    ? '<span class="status-pill"><i></i>Facebook connected</span><button class="btn ghost sm">Reconnect</button>'
    : '<span class="status-pill off"><i></i>Not connected</span><button class="btn primary sm">Connect Facebook</button>';
  $("button", box).addEventListener("click", async () => {
    if (!(await api.fb_login())) toast("error", "Busy", "Another task is running.");
  });
  syncDisabled();
}

function renderDyConnect() {
  const box = $("#view-douyin .fb-connect");
  box.innerHTML = state.dyLoggedIn
    ? '<span class="status-pill"><i></i>Douyin connected</span><button class="btn ghost sm">Reconnect</button>'
    : '<span class="status-pill guest" title="Douyin only shows the ~20 newest videos to guests"><i></i>Guest mode</span><button class="btn primary sm">Connect Douyin</button>';
  $("button", box).addEventListener("click", async () => {
    if (!(await api.dy_login())) toast("error", "Busy", "Another task is running.");
  });
  syncDisabled();
}

function renderIgConnect() {
  const box = $("#view-instagram .fb-connect");
  box.innerHTML = state.igLoggedIn
    ? '<span class="status-pill"><i></i>Instagram connected</span><button class="btn ghost sm">Reconnect</button>'
    : '<span class="status-pill guest" title="Instagram only shows the ~12 newest reels to guests"><i></i>Guest mode</span><button class="btn primary sm">Connect Instagram</button>';
  $("button", box).addEventListener("click", async () => {
    if (!(await api.ig_login())) toast("error", "Busy", "Another task is running.");
  });
  syncDisabled();
}

/* ---------- saved ---------- */
function renderSaved() {
  const list = $("#savedList");
  if (!state.saved.length) {
    list.innerHTML = `<div class="saved-row" style="justify-content:center;color:var(--muted)">No saved sources yet — fetch a channel and press ☆, or add one above.</div>`;
  } else {
    list.innerHTML = state.saved.map((it, i) => {
      const kind = kindOfUrl(it.url);
      return `<div class="saved-row" style="animation-delay:${Math.min(i * 30, 300)}ms" data-url="${esc(it.url)}" data-kind="${kind}">
        <div class="platform ${kind}">${PLATFORMS[kind].icon()}</div>
        <div class="saved-info">
          <div class="saved-title">${esc(it.title)}</div>
          <div class="saved-url mono">${esc(it.url)}</div>
        </div>
        <button class="btn primary sm open">${ICONS.open}Open</button>
        <button class="icon-btn del" title="Delete">${ICONS.trash}</button>
      </div>`;
    }).join("");
  }
  updateCounts();
}

$("#savedList").addEventListener("click", async (e) => {
  const row = e.target.closest(".saved-row[data-url]");
  if (!row) return;
  const { url, kind } = row.dataset;
  if (e.target.closest(".open")) {
    if (state.busy) return toast("error", "Busy", "Please wait for the current task to finish.");
    $(`#view-${kind} .url`).value = url;
    setView(kind);
    fetchList(kind);
  } else if (e.target.closest(".del")) {
    const btn = e.target.closest(".del");
    if (!btn.classList.contains("confirm")) {
      btn.classList.add("confirm");
      btn.textContent = "Delete?";
      setTimeout(() => { if (btn.isConnected) { btn.classList.remove("confirm"); btn.innerHTML = ICONS.trash; } }, 3000);
      return;
    }
    state.saved = await api.saved_delete(url);
    renderSaved();
  }
});

$("#savedForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const res = await api.saved_add($("#sTitle").value, $("#sLink").value);
  if (!res.ok) return toast("error", "Can't save", res.error);
  state.saved = res.saved;
  toast("success", res.updated ? "Title updated" : "Saved", $("#sTitle").value.trim());
  $("#sTitle").value = "";
  $("#sLink").value = "";
  renderSaved();
});

function saveFromSource(kind) {
  const url = $(`#view-${kind} .url`).value.trim();
  setView("saved");
  $("#sLink").value = url;
  $("#sTitle").value = state.saved.find((it) => url && it.url === url)?.title || "";
  $("#sTitle").focus();
}

/* ---------- downloaded history ---------- */
async function loadHistory() {
  if (!api) return;
  state.history = await api.history_list();
  renderHistory();
}

function renderHistory() {
  const q = state.histQuery.trim().toLowerCase();
  const items = state.history.filter((it) =>
    (state.histFilter === "all" || it.kind === state.histFilter)
    && (!q || it.title.toLowerCase().includes(q) || it.id.toLowerCase().includes(q)));
  $("#histCountChip").textContent = `${items.length} video${items.length === 1 ? "" : "s"}`;
  const list = $("#histList");
  if (!items.length) {
    list.innerHTML = state.history.length
      ? '<div class="hist-empty"><b>No matches</b>Try another keyword or platform filter.</div>'
      : '<div class="hist-empty"><b>Nothing downloaded yet</b>Videos you download will be listed here.</div>';
  } else {
    list.innerHTML = items.map((it) => {
      const icon = (PLATFORMS[it.kind] || PLATFORMS.youtube).icon();
      const name = (PLATFORMS[it.kind] || PLATFORMS.youtube).name;
      const key = `${it.kind}:${it.id}`;
      return `<div class="hist-row${state.histSelected.has(key) ? " selected" : ""}" data-kind="${esc(it.kind)}" data-id="${esc(it.id)}">
        <button class="hist-check" title="${it.fileExists ? "Select for Edit / Post selected" : "File not found"}" ${it.fileExists ? "" : "disabled"}>${ICONS.check}</button>
        <div class="hist-thumb"><span class="ph">${icon}</span>${it.thumb
          ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(it.thumb)}" onerror="this.remove()" alt="">` : ""}</div>
        <div class="hist-info">
          <div class="hist-title" title="${esc(it.title)}">${esc(it.title)}</div>
          <div class="hist-meta"><span class="pf-tag ${esc(it.kind)}">${icon}${name}</span>
            <span class="mono">${esc(it.at)}</span><span class="mono">· ${esc(it.id)}</span>${it.manual ? '<span class="manual-tag">added manually</span>' : ""}${
              it.posts?.length ? `<span class="posted-tag" title="${esc(it.posts.join("\n"))}">TikTok: ${esc(it.posts.join(", "))}</span>` : ""}</div>
        </div>
        <div class="hist-actions">
          <button class="icon-btn h-tt" title="${it.fileExists ? "Post to TikTok" : "File not found"}" ${it.fileExists ? "" : "disabled"}>${ICONS.send}</button>
          <button class="icon-btn h-edit" title="${it.fileExists ? "Edit in the Editor" : "File not found"}" ${it.fileExists ? "" : "disabled"}>${ICONS.scissors}</button>
          <button class="icon-btn h-open" title="Open on ${name}">${ICONS.external}</button>
          <button class="icon-btn h-file" title="${it.fileExists ? "Show file in folder" : it.manual ? "No file (added manually)" : "File not found"}" ${it.fileExists ? "" : "disabled"}>${ICONS.folder}</button>
          <button class="icon-btn h-del" title="Remove from history — it will show up again on the next fetch">${ICONS.undo}</button>
        </div>
      </div>`;
    }).join("");
  }
  renderHistSelection();
  updateCounts();
}

/* the selection keeps the click order: that is the order of the boxes in the Editor and of the posts */
function selectedHistory() {
  return [...state.histSelected].map((key) => state.history.find((h) => `${h.kind}:${h.id}` === key))
    .filter((it) => it && it.fileExists);
}

function renderHistSelection() {
  const n = selectedHistory().length;
  $("#histSel").hidden = !n;
  $("#histSelCount").textContent = `${n} selected`;
}

$("#histEditSel").addEventListener("click", () =>
  window.openQueue(selectedHistory().map((it) => ({ file: it.file, title: it.title }))));
$("#histPostSel").addEventListener("click", () =>
  openPostManyDialog(selectedHistory().map((it) => ({ file: it.file, caption: it.title }))));
$("#histSelClear").addEventListener("click", () => { state.histSelected.clear(); renderHistory(); });

$("#histList").addEventListener("click", async (e) => {
  const row = e.target.closest(".hist-row");
  if (!row) return;
  const it = state.history.find((h) => h.kind === row.dataset.kind && h.id === row.dataset.id);
  if (!it) return;
  if (e.target.closest(".hist-check")) {
    const key = `${it.kind}:${it.id}`;
    if (!state.histSelected.delete(key)) state.histSelected.add(key);
    row.classList.toggle("selected", state.histSelected.has(key));
    renderHistSelection();
  } else if (e.target.closest(".h-open")) api.open_url(it.url);
  else if (e.target.closest(".h-file")) api.reveal_file(it.file);
  else if (e.target.closest(".h-edit")) window.openInEditor(it.file);
  else if (e.target.closest(".h-tt")) openPostDialog(it.file, it.title);
  else if (e.target.closest(".h-del")) {
    const btn = e.target.closest(".h-del");
    if (!btn.classList.contains("confirm")) {
      btn.classList.add("del", "confirm");
      btn.textContent = "Remove?";
      setTimeout(() => { if (btn.isConnected) { btn.classList.remove("del", "confirm"); btn.innerHTML = ICONS.undo; } }, 3000);
      return;
    }
    state.history = await api.history_remove(it.kind, it.id);
    renderHistory();
    toast("info", "Removed from history", "It will show up again the next time you fetch this source.");
  }
});

$("#histFilter").addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-f]");
  if (!btn) return;
  state.histFilter = btn.dataset.f;
  $$("#histFilter button").forEach((b) => b.classList.toggle("on", b === btn));
  renderHistory();
});

$("#histSearch").addEventListener("input", (e) => {
  state.histQuery = e.target.value;
  renderHistory();
});

/* ---------- TikTok posting ---------- */
const tt = { root: "", profiles: [], posts: [], countries: [], file: "", lastProfile: "" };
const pad2 = (n) => String(n).padStart(2, "0");

async function loadTT() {
  if (!api) return;
  Object.assign(tt, await api.tt_state());
  renderTT();
  loadHashtagSettings();
  loadGeminiWeb();
  loadPixabay();
}

function renderTT() {
  $("#ttRoot").textContent = tt.root || "Not set — choose your GoogleChromePortable folder";
  $("#ttRoot").title = tt.root;
  const box = $("#ttProfiles");
  if (tt.error) box.innerHTML = `<div class="tt-empty">${esc(tt.error)}</div>`;
  else if (!tt.profiles.length) box.innerHTML = '<div class="tt-empty">Choose the GoogleChromePortable folder to list its profiles.</div>';
  else {
    box.innerHTML = tt.profiles.map((p) => `<div class="tt-row" data-dir="${esc(p.dir)}">
      <div class="tt-name">${esc(p.name)}<span class="tt-sub mono">${esc(p.dir)}</span></div>
      <select title="Country the VPN of this profile should show before posting">
        <option value="">No VPN check</option>
        ${tt.countries.map((c) => `<option value="${c}" ${c === p.country ? "selected" : ""}>VPN: ${c}${c === p.auto ? " (from name)" : ""}</option>`).join("")}
      </select>
    </div>`).join("");
  }
  const posts = $("#ttPosts");
  posts.innerHTML = tt.posts.length ? tt.posts.map((r) => {
    const label = { posted: r.when ? "Scheduled" : "Posted", review: "Review", failed: "Failed" }[r.status] || r.status;
    const file = r.file.split(/[\\/]/).pop();
    return `<div class="tt-row">
      <span class="tt-status ${esc(r.status)}">${esc(label)}</span>
      <div class="tt-name" title="${esc(r.caption)}">${esc(r.profileName)}<span class="tt-sub">${esc(file)}</span>${r.error ? `<span class="tt-err">${esc(r.error)}</span>` : ""}</div>
      <span class="mono tt-sub">${esc(r.when ? `for ${r.when}` : r.at)}</span>
    </div>`;
  }).join("") : '<div class="tt-empty">Nothing posted yet — use the ✈ button on a video in the Downloaded tab.</div>';
}

function fillWhen() {
  const start = new Date(Date.now() + 60 * 60 * 1000);
  start.setMinutes(Math.ceil(start.getMinutes() / 5) * 5, 0, 0);
  const days = [];
  for (let i = 0; i <= 30; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const value = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
    const name = i === 0 ? "Today" : i === 1 ? "Tomorrow" : d.toLocaleDateString("en-GB", { weekday: "short" });
    days.push(`<option value="${value}">${name} · ${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}</option>`);
  }
  $("#ttDate").innerHTML = days.join("");
  $("#ttDate").value = `${start.getFullYear()}-${pad2(start.getMonth() + 1)}-${pad2(start.getDate())}`;
  $("#ttHour").innerHTML = Array.from({ length: 24 }, (_, h) => `<option>${pad2(h)}</option>`).join("");
  $("#ttMin").innerHTML = Array.from({ length: 12 }, (_, m) => `<option>${pad2(m * 5)}</option>`).join("");
  $("#ttHour").value = pad2(start.getHours());
  $("#ttMin").value = pad2(start.getMinutes());
}

async function openPostDialog(file, title) {
  await loadTT();
  if (!tt.profiles.length) {
    toast("error", "No Chrome profiles yet", "Choose your Chrome Portable folder in the Settings tab first.",
      { label: "Open Settings", run: () => setView("tiktok") });
    return;
  }
  tt.file = file;
  $("#ttFile").textContent = file;
  $("#ttProfile").innerHTML = tt.profiles.map((p) =>
    `<option value="${esc(p.dir)}">${esc(p.name)}${p.country ? ` — VPN ${p.country}` : ""}</option>`).join("");
  if (tt.profiles.some((p) => p.dir === tt.lastProfile)) $("#ttProfile").value = tt.lastProfile;
  $("#ttCaption").value = title || "";
  delete $("#ttCaption").dataset.tagsFor;
  $("#ttSchedule").checked = false;
  $("#ttWhen").classList.add("off");
  $("#ttReview").checked = false;
  fillWhen();
  syncPostButton();
  $("#ttModal").hidden = false;
  $("#ttCaption").focus();
}

function closePostDialog() { $("#ttModal").hidden = true; }

function syncPostButton() {
  $("#ttSubmit").textContent = $("#ttReview").checked ? "Fill in" : $("#ttSchedule").checked ? "Schedule" : "Post now";
}

$("#ttSchedule").addEventListener("change", () => {
  $("#ttWhen").classList.toggle("off", !$("#ttSchedule").checked);
  syncPostButton();
});
$("#ttReview").addEventListener("change", syncPostButton);
$("#ttCancel").addEventListener("click", closePostDialog);
$("#ttModal").addEventListener("mousedown", (e) => { if (e.target.id === "ttModal") closePostDialog(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#ttModal").hidden) closePostDialog(); });
$("#ttForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const req = {
    file: tt.file,
    profile: $("#ttProfile").value,
    caption: $("#ttCaption").value,
    schedule: $("#ttSchedule").checked ? `${$("#ttDate").value}T${$("#ttHour").value}:${$("#ttMin").value}` : "",
    review: $("#ttReview").checked,
  };
  const res = await api.tt_post(req);
  if (!res.ok) { toast("error", "Cannot post", res.error); return; }
  tt.lastProfile = req.profile;
  closePostDialog();
  const name = $("#ttProfile").selectedOptions[0]?.textContent || "";
  toast("info", "Posting to TikTok…", `${name} — follow the progress in the status bar.`);
});
/* ---------- post several videos: one row each (caption + schedule), one VPN check, one tab per video ---------- */
const ttm = { items: [] };

function localInputValue(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

async function openPostManyDialog(items) {
  if (!items.length) return;
  if (items.length === 1) return openPostDialog(items[0].file, items[0].caption);
  await loadTT();
  if (!tt.profiles.length) {
    toast("error", "No Chrome profiles yet", "Choose your Chrome Portable folder in the Settings tab first.",
      { label: "Open Settings", run: () => setView("tiktok") });
    return;
  }
  ttm.items = items.map((it) => ({ ...it, when: "" }));
  delete ttm.tagsFor;
  $("#ttmTagsNote").textContent = "";
  $("#ttmTitle").textContent = `Post ${items.length} videos to TikTok`;
  $("#ttmProfile").innerHTML = tt.profiles.map((p) =>
    `<option value="${esc(p.dir)}">${esc(p.name)}${p.country ? ` — VPN ${p.country}` : ""}</option>`).join("");
  if (tt.profiles.some((p) => p.dir === tt.lastProfile)) $("#ttmProfile").value = tt.lastProfile;
  const start = new Date(Date.now() + 60 * 60 * 1000);
  start.setMinutes(Math.ceil(start.getMinutes() / 5) * 5, 0, 0);
  $("#ttmStart").value = localInputValue(start);
  $("#ttmSchedule").checked = false;
  syncPostManyMode();
  fillPostManyTimes();
  syncPostMany();
  $("#ttmModal").hidden = false;
}
window.openPostManyDialog = openPostManyDialog;

function renderPostManyRows() {
  const schedule = $("#ttmSchedule").checked;
  $("#ttmRows").innerHTML = ttm.items.map((it, i) => `<div class="ttm-row" data-i="${i}">
      <div class="ttm-head"><b>${i + 1}</b><span class="mono" title="${esc(it.file)}">${esc(it.file.split(/[\\/]/).pop())}</span></div>
      <textarea class="ttm-caption" rows="2" maxlength="4000" spellcheck="false" placeholder="Caption, #hashtags…">${esc(it.caption)}</textarea>
      ${schedule ? `<input type="datetime-local" class="ttm-when" step="300" value="${esc(it.when)}" aria-label="Schedule for video ${i + 1}">` : ""}
    </div>`).join("");
}

/* "11:00, 18h, 21:30" -> sorted unique minutes of the day; null when a time is invalid or off TikTok's 5-minute steps */
function parseDailySlots(text) {
  const out = new Set();
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d{1,2})(?:[:hH](\d{2})?)?$/);
    if (!m) return null;
    const h = Number(m[1]), min = Number(m[2] || 0);
    if (h > 23 || min > 59 || min % 5) return null;
    out.add(h * 60 + min);
  }
  return out.size ? [...out].sort((a, b) => a - b) : null;
}

/* every mode: first video at the start time, the next ones every N minutes;
   daily mode: the videos fill the day's time slots in order, from the start time on, day after day */
function fillPostManyTimes() {
  const start = new Date($("#ttmStart").value);
  if (isNaN(start)) return;
  const plan = $("#ttmPlan");
  plan.textContent = "";
  if ($("#ttmMode").value === "daily") {
    const slots = parseDailySlots($("#ttmSlots").value);
    if (!slots) {
      if ($("#ttmSchedule").checked) toast("error", "Check the times of day", "Write them like 11:00, 18:00, 21:00 — minutes in 5-minute steps.");
      return;
    }
    const day = new Date(start);
    day.setHours(0, 0, 0, 0);
    let i = 0;
    while (i < ttm.items.length) {
      for (const s of slots) {
        if (i >= ttm.items.length) break;
        const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(s / 60), s % 60);
        if (t < start) continue;
        ttm.items[i++].when = localInputValue(t);
      }
      day.setDate(day.getDate() + 1);
    }
  } else {
    const every = Number($("#ttmEvery").value);
    ttm.items.forEach((it, i) => { it.when = localInputValue(new Date(start.getTime() + i * every * 60000)); });
  }
  const last = new Date(ttm.items[ttm.items.length - 1].when);
  const days = Math.round((new Date(last).setHours(0, 0, 0, 0) - new Date(start).setHours(0, 0, 0, 0)) / 864e5) + 1;
  plan.textContent = `${ttm.items.length} videos over ${days} day${days > 1 ? "s" : ""}, last on ${last.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}.`;
  if ((last - Date.now()) / 864e5 > 30) {
    plan.textContent += " TikTok only schedules about 30 days ahead — the later videos will be refused.";
  }
  renderPostManyRows();
}

function syncPostManyMode() {
  const daily = $("#ttmMode").value === "daily";
  $("#ttmSlots").hidden = !daily;
  $("#ttmEvery").hidden = daily;
  $("#ttmStartLabel").textContent = daily ? "From" : "First at";
}

function syncPostMany() {
  const schedule = $("#ttmSchedule").checked;
  $("#ttmSpread").classList.toggle("off", !schedule);
  $("#ttmSubmit").textContent = $("#ttmReview").checked ? "Fill in all" : schedule ? "Schedule all" : "Post all now";
  renderPostManyRows();
}

$("#ttmRows").addEventListener("input", (e) => {
  const row = e.target.closest(".ttm-row");
  if (!row) return;
  const it = ttm.items[Number(row.dataset.i)];
  if (e.target.classList.contains("ttm-caption")) it.caption = e.target.value;
  if (e.target.classList.contains("ttm-when")) it.when = e.target.value;
});
$("#ttmSchedule").addEventListener("change", syncPostMany);
$("#ttmReview").addEventListener("change", syncPostMany);
$("#ttmFill").addEventListener("click", fillPostManyTimes);
$("#ttmMode").addEventListener("change", () => { syncPostManyMode(); fillPostManyTimes(); });
$("#ttmSlots").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); fillPostManyTimes(); } });
$("#ttmCancel").addEventListener("click", () => { $("#ttmModal").hidden = true; });
$("#ttmModal").addEventListener("mousedown", (e) => { if (e.target.id === "ttmModal") $("#ttmModal").hidden = true; });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#ttmModal").hidden) $("#ttmModal").hidden = true; });
$("#ttmForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const schedule = $("#ttmSchedule").checked;
  if (schedule) {
    const bad = ttm.items.findIndex((it) => !it.when || Number(it.when.slice(-2)) % 5);
    if (bad >= 0) { toast("error", `Video ${bad + 1}: pick a time`, "TikTok schedules in 5-minute steps (e.g. 14:05, 14:10)."); return; }
  }
  const req = {
    profile: $("#ttmProfile").value,
    review: $("#ttmReview").checked,
    items: ttm.items.map((it) => ({ file: it.file, caption: it.caption, schedule: schedule ? it.when : "" })),
  };
  const res = await api.tt_post_many(req);
  if (!res.ok) { toast("error", "Cannot post", res.error); return; }
  tt.lastProfile = req.profile;
  $("#ttmModal").hidden = true;
  const name = $("#ttmProfile").selectedOptions[0]?.textContent || "";
  toast("info", `Posting ${req.items.length} videos…`, `${name} — follow the progress in the status bar.`);
});

$("#ttChoose").addEventListener("click", async () => {
  const res = await api.tt_choose_root();
  if (!res) return;
  if (res.error) { toast("error", "Not a Chrome Portable folder", res.error); return; }
  Object.assign(tt, res);
  renderTT();
  toast("success", `Found ${tt.profiles.length} Chrome profiles`, tt.root);
});
$("#ttRefresh").addEventListener("click", loadTT);

/* ---------- hashtags: 5 viral tags for the profile's country, from Gemini ---------- */
const profileCountry = (dir) => tt.profiles.find((p) => p.dir === dir)?.country || "";

/* several keys: tried in order, the next one when a key is out of free requests (then the local model) */
function showGeminiKeys(s) {
  $("#ttGeminiKey").value = "";
  $("#ttGeminiKey").placeholder = s.keys.length ? "Add another Gemini API key (used when the ones above run out)" : "Gemini API key";
  $("#ttGeminiKeys").innerHTML = s.keys.map((k, i) =>
    `<span class="tt-key mono" title="Tried ${i ? `after key ${i}` : "first"}">Key ${i + 1} ${esc(k)}<button type="button" data-rm="${i}" title="Remove this key">✕</button></span>`).join("");
}
async function loadHashtagSettings() {
  const s = await api.tt_hashtag_settings();
  showGeminiKeys(s);
  $("#ttPrompt").value = s.prompt;
}
$("#ttGeminiLink").addEventListener("click", (e) => { e.preventDefault(); api.open_url("https://aistudio.google.com/apikey"); });
$("#ttGeminiSave").addEventListener("click", async () => {
  const key = $("#ttGeminiKey").value.trim();
  if (!key) return;
  const before = $$("#ttGeminiKeys .tt-key").length;
  const s = await api.tt_hashtag_settings(key, null);
  showGeminiKeys(s);
  toast("success", s.keys.length > before ? "Gemini key added" : "This key is already saved", `${s.keys.length} key(s) saved`);
});
$("#ttGeminiKeys").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-rm]");
  if (!b) return;
  showGeminiKeys(await api.tt_hashtag_settings(null, null, Number(b.dataset.rm)));
});
/* ---------- Gemini skills: asked on gemini.google.com before the API keys ---------- */
function showGeminiWeb(s) {
  $("#gwOn").checked = s.on;
  $("#gwProfile").innerHTML = (s.profiles.length ? "" : `<option value="">${s.chromeRoot ? "No Chrome profiles" : "Choose the Chrome Portable folder first"}</option>`) +
    s.profiles.map((p) => `<option value="${esc(p.dir)}"${p.dir === s.profile ? " selected" : ""}>${esc(p.name)}</option>`).join("");
  if (s.profiles.length && !s.profiles.some((p) => p.dir === s.profile)) $("#gwProfile").value = "";
}
async function loadGeminiWeb() {
  if ($("#gwOn")) showGeminiWeb(await api.gemini_web_settings());
}
$("#gwOn")?.addEventListener("change", async () => {
  const s = await api.gemini_web_settings($("#gwOn").checked, $("#gwProfile").value);
  showGeminiWeb(s);
  toast("success", s.on ? "Gemini skills on" : "Gemini skills off", s.on ? "Asked before the Gemini API keys" : "Only the Gemini API keys are used");
});
$("#gwProfile")?.addEventListener("change", async () => {
  showGeminiWeb(await api.gemini_web_settings(null, $("#gwProfile").value));
});
$("#gwBuild")?.addEventListener("click", async () => {
  const b = $("#gwBuild");
  b.disabled = true;
  $("#gwStatus").textContent = "Checking the skills on gemini.google.com…";
  try {
    const r = await api.gemini_web_build();
    if (r.error) {
      $("#gwStatus").textContent = "";
      toast("error", "Could not build the skills", r.error);
    } else if (r.missing.length) {
      $("#gwStatus").textContent = `Still missing: ${r.missing.join(", ")}`;
      toast("error", "Some skills are still missing", r.missing.join(", "));
    } else {
      $("#gwStatus").textContent = r.made.length ? `Made ${r.made.length}, ${r.had.length} were already there` : `All ${r.had.length} skills are there`;
      toast("success", r.made.length ? `Made ${r.made.length} Gemini skill(s)` : "Every Gemini skill is there", r.made.join(", "));
    }
  } finally {
    b.disabled = false;
  }
});
$("#gwTest")?.addEventListener("click", async () => {
  const b = $("#gwTest");
  b.disabled = true;
  $("#gwStatus").textContent = "Asking grabber-hashtags…";
  try {
    const r = await api.gemini_web_test();
    $("#gwStatus").textContent = r.ok ? r.answer : "";
    if (r.ok) toast("success", "Gemini skills work", r.answer);
    else toast("error", "Gemini skills did not answer", r.error);
  } finally {
    b.disabled = false;
  }
});

/* ---------- Pixabay key: stock footage for Story video ---------- */
function showPixabay(s) {
  $("#pxKey").value = "";
  $("#pxKey").placeholder = s.hasKey ? "Replace the Pixabay API key" : "Pixabay API key";
  $("#pxKeyShow").innerHTML = s.hasKey
    ? `<span class="tt-key mono">Key ${esc(s.key)}<button type="button" data-rm="1" title="Remove the key">✕</button></span>` : "";
}
async function loadPixabay() {
  if ($("#pxKey")) showPixabay(await api.pixabay_settings());
  if ($("#tmKey")) showTmdb(await api.tmdb_settings());
}
function showTmdb(s) {
  $("#tmKey").value = "";
  $("#tmKey").placeholder = s.hasKey ? "Replace the TMDB API key" : "TMDB API key";
  $("#tmKeyShow").innerHTML = s.hasKey
    ? `<span class="tt-key mono">Key ${esc(s.key)}<button type="button" data-rm="1" title="Remove the key">✕</button></span>` : "";
}
$("#tmKeyLink")?.addEventListener("click", (e) => { e.preventDefault(); api.open_url("https://www.themoviedb.org/settings/api"); });
$("#tmKeySave")?.addEventListener("click", async () => {
  const key = $("#tmKey").value.trim();
  if (!key) return;
  showTmdb(await api.tmdb_settings(key));
  toast("success", "TMDB key saved", "The Cast tab adds actor photos from TMDB");
});
$("#tmKeyShow")?.addEventListener("click", async (e) => {
  if (e.target.closest("button[data-rm]")) showTmdb(await api.tmdb_settings(""));
});
$("#pxKeyLink")?.addEventListener("click", (e) => { e.preventDefault(); api.open_url("https://pixabay.com/api/docs/"); });
$("#pxKeySave")?.addEventListener("click", async () => {
  const key = $("#pxKey").value.trim();
  if (!key) return;
  showPixabay(await api.pixabay_settings(key));
  toast("success", "Pixabay key saved", "Story video can add stock footage");
});
$("#pxKeyShow")?.addEventListener("click", async (e) => {
  if (e.target.closest("button[data-rm]")) showPixabay(await api.pixabay_settings(""));
});

$("#ttPromptSave").addEventListener("click", async () => {
  await api.tt_hashtag_settings(null, $("#ttPrompt").value);
  toast("success", "Prompt saved");
});
$("#ttPromptReset").addEventListener("click", async () => {
  await api.tt_hashtag_settings(null, "");
  await loadHashtagSettings();
});

async function addHashtags(caption, country, button) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = "Asking Gemini…";
  try {
    return await api.tt_hashtags(caption, country);
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

$("#ttTags").addEventListener("click", async () => {
  const country = profileCountry($("#ttProfile").value);
  const res = await addHashtags($("#ttCaption").value, country, $("#ttTags"));
  if (!res.ok) { toast("error", "No hashtags", res.error); return; }
  $("#ttCaption").value = res.caption;
  $("#ttCaption").dataset.tagsFor = country;
});
$("#ttProfile").addEventListener("change", () => {
  const made = $("#ttCaption").dataset.tagsFor;
  if (made !== undefined && made !== profileCountry($("#ttProfile").value)) {
    toast("info", `The hashtags were made for ${made || "no country"}`, "Press # Hashtags again for this profile's country.");
  }
});

$("#ttmTags").addEventListener("click", async () => {
  const country = profileCountry($("#ttmProfile").value);
  let done = 0;
  for (const [i, it] of ttm.items.entries()) {
    $("#ttmTagsNote").textContent = `Video ${i + 1}/${ttm.items.length}…`;
    const res = await addHashtags(it.caption, country, $("#ttmTags"));
    if (!res.ok) { toast("error", `No hashtags for video ${i + 1}`, res.error); break; }
    it.caption = res.caption;
    done += 1;
  }
  $("#ttmTagsNote").textContent = done ? `Hashtags for ${country || "no country"} added to ${done} video(s)` : "";
  ttm.tagsFor = done ? country : ttm.tagsFor;
  renderPostManyRows();
});
$("#ttmProfile").addEventListener("change", () => {
  if (ttm.tagsFor !== undefined && ttm.tagsFor !== profileCountry($("#ttmProfile").value)) {
    toast("info", `The hashtags were made for ${ttm.tagsFor || "no country"}`, "Press # Hashtags for all again for this profile's country.");
  }
});
$("#ttProfiles").addEventListener("change", async (e) => {
  const row = e.target.closest(".tt-row");
  if (!row) return;
  await api.tt_set_country(row.dataset.dir, e.target.value);
  const p = tt.profiles.find((x) => x.dir === row.dataset.dir);
  if (p) p.country = e.target.value;
});

/* ---------- logs ---------- */
const logs = { items: [], filter: "all", query: "" };

async function loadLogs() {
  if (!api) return;
  logs.items = await api.logs_list();
  renderLogs();
}

function logRowHTML(e) {
  return `<div class="log-row">
    <span class="mono">${esc(e.t)}</span>
    <span class="lv ${esc(e.level)}">${esc(e.level)}</span>
    <span class="log-src">${esc(e.source)}</span>
    <div class="msg">${esc(e.message)}${e.detail ? `<details><summary>Details</summary><pre>${esc(e.detail)}</pre></details>` : ""}</div>
  </div>`;
}

function renderLogs() {
  const q = logs.query.trim().toLowerCase();
  const items = logs.items.filter((e) =>
    (logs.filter === "all" || (logs.filter === "error" ? e.level === "error" || e.level === "warning" : e.source === logs.filter))
    && (!q || `${e.message}\n${e.detail}`.toLowerCase().includes(q)));
  $("#logList").innerHTML = items.length ? items.slice(0, 1500).map(logRowHTML).join("")
    : `<div class="hist-empty"><b>${logs.items.length ? "No matches" : "No logs yet"}</b>${logs.items.length
      ? "Try another filter or keyword." : "Downloads, exports and TikTok posts are recorded here."}</div>`;
}

$("#logFilter").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  logs.filter = b.dataset.f;
  $$("#logFilter button").forEach((x) => x.classList.toggle("on", x === b));
  renderLogs();
});
$("#logSearch").addEventListener("input", (e) => { logs.query = e.target.value; renderLogs(); });
$("#logReveal").addEventListener("click", () => api.logs_reveal());
$("#logClear").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  if (!btn.classList.contains("confirm")) {
    btn.classList.add("confirm");
    btn.textContent = "Clear all?";
    setTimeout(() => { btn.classList.remove("confirm"); btn.textContent = "Clear"; }, 3000);
    return;
  }
  btn.classList.remove("confirm");
  btn.textContent = "Clear";
  logs.items = await api.logs_clear();
  renderLogs();
});

/* ---------- events from Python ---------- */
const handlers = {
  busy: (e) => setBusy(e.busy),
  status: (e) => setStatus(e.text, e.progress),
  error: (e) => {
    toast("error", "Something went wrong", e.message);
    setStatus("Error", 0);
    Object.keys(state.lists).forEach(showSkeletonOff);
  },
  fbLogin: (e) => {
    state.fbLoggedIn = e.loggedIn;
    renderFbConnect();
    if (e.loggedIn) toast("success", "Facebook connected");
  },
  dyLogin: (e) => {
    const changed = state.dyLoggedIn !== e.loggedIn;
    state.dyLoggedIn = e.loggedIn;
    renderDyConnect();
    if (changed && e.loggedIn) toast("success", "Douyin connected");
  },
  dyLoginRequired: (e) => {
    state.dyLoggedIn = e.loggedIn;
    renderDyConnect();
    showSkeletonOff("douyin");
    toast("error", "Douyin login required", e.message, {
      label: "Connect Douyin",
      run: async () => { if (!(await api.dy_login())) toast("error", "Busy", "Another task is running."); },
    });
  },
  igLogin: (e) => {
    const changed = state.igLoggedIn !== e.loggedIn;
    state.igLoggedIn = e.loggedIn;
    renderIgConnect();
    if (changed && e.loggedIn) toast("success", "Instagram connected");
  },
  igLoginRequired: (e) => {
    state.igLoggedIn = e.loggedIn;
    renderIgConnect();
    showSkeletonOff("instagram");
    toast("error", "Instagram login required", e.message, {
      label: "Connect Instagram",
      run: async () => { if (!(await api.ig_login())) toast("error", "Busy", "Another task is running."); },
    });
  },
  fbExpired: (e) => {
    state.fbLoggedIn = false;
    renderFbConnect();
    showSkeletonOff("facebook");
    toast("error", "Facebook session expired", e.message, {
      label: "Reconnect Facebook",
      run: async () => { if (!(await api.fb_login())) toast("error", "Busy", "Another task is running."); },
    });
  },
  engine: (e) => {
    Object.assign(state.engine, { current: e.current, latest: e.latest, updateAvailable: e.updateAvailable });
    if (e.installed) {
      state.engine.installed = e.installed;
      toast("success", `yt-dlp ${e.installed} installed`, "Restart the app to start using it.", { label: "Restart now", run: () => api.restart() });
    } else if (e.upToDate) {
      toast("info", "yt-dlp is up to date", e.current);
    }
    renderEngine();
  },
  downloading: (e) => {
    state.downloading = e.active;
    $("#cancelBtn").disabled = false;
    syncDisabled();
  },
  list: (e) => {
    const L = state.lists[e.kind];
    L.videos = e.videos;
    L.gen = e.gen;
    L.selected = new Set();
    L.hidden = e.hidden || 0;
    L.folder = e.folder || "";
    L.long = !!e.long;
    $(`#view-${e.kind} .url`).value = e.url;
    renderGrid(e.kind);
    renderDir();
    const note = L.hidden ? `${L.hidden} already downloaded — hidden` : e.url;
    toast("success", `Found ${e.videos.length} new videos`, note);
    if (e.limited) {
      const pf = e.kind === "instagram"
        ? { name: "Instagram", login: () => api.ig_login() }
        : { name: "Douyin", login: () => api.dy_login() };
      toast("info", "Only the newest videos are shown",
        `${pf.name} limits guests to the first page of a profile. Connect ${pf.name} to load every video.`,
        { label: `Connect ${pf.name}`, run: async () => { if (!(await pf.login())) toast("error", "Busy", "Another task is running."); } });
    }
  },
  caption: (e) => {
    const L = state.lists[e.kind];
    if (e.gen !== L.gen || !L.videos[e.index]) return;
    const v = L.videos[e.index];
    v.title = e.title;
    if (e.duration) v.duration = e.duration;
    if (e.uploaded) v.uploaded = e.uploaded;
    const t = $(".title", cardEl(e.kind, e.index) || document.createElement("div"));
    if (t) { t.textContent = e.title; t.title = e.title; t.classList.remove("pending"); }
    updateCardMeta(e.kind, e.index);
  },
  meta: (e) => {
    const L = state.lists[e.kind];
    if (e.gen !== L.gen) return;
    for (const it of e.items) {
      const v = L.videos[it.index];
      if (!v) continue;
      if (it.duration) v.duration = it.duration;
      if (it.uploaded) v.uploaded = it.uploaded;
      if (it.title && it.title !== v.title) {
        v.title = it.title;
        const t = $(".title", cardEl(e.kind, it.index) || document.createElement("div"));
        if (t) { t.textContent = it.title; t.title = it.title; }
      }
      updateCardMeta(e.kind, it.index);
    }
  },
  item: (e) => {
    const card = cardEl(e.kind, e.index);
    if (!card) return;
    const badge = $(".badge", card);
    const bar = $(".cbar", card);
    badge.className = `badge on ${e.state}`;
    badge.textContent = { done: "✓ Saved", failed: "Failed", cancelled: "Cancelled" }[e.state] || `${e.pct}%`;
    bar.classList.toggle("on", e.state === "downloading");
    $("i", bar).style.width = `${e.pct}%`;
  },
  licenseRequired: async () => showLicense(await api.license_info()),
  log: (e) => {
    logs.items.unshift(e.entry);
    if (state.view === "logs") renderLogs();
  },
  ttBatchDone: (e) => {
    const action = { label: "Open Settings", run: () => setView("tiktok") };
    const what = e.review ? "ready for review — check each tab in Chrome and press Post" : "posted";
    toast(e.ok === e.total ? "success" : "error", `${e.ok}/${e.total} videos ${e.review ? "filled in" : "posted"}`,
      e.ok === e.total ? `All videos ${what}.` : "See the Settings tab or Logs for the failed ones.", action);
  },
  ttPosted: (e) => {
    const r = e.record;
    const action = { label: "Open Settings", run: () => setView("tiktok") };
    if (e.batch && r.status !== "failed") { loadHistory(); if (state.view === "tiktok") loadTT(); return; }
    if (r.status === "failed") toast("error", `Posting to ${r.profileName} failed`, r.error, action);
    else if (r.status === "review") toast("info", `Ready in ${r.profileName}`, "Check the Chrome window and press Post yourself.");
    else toast("success", r.when ? `Scheduled on ${r.profileName}` : `Posted to ${r.profileName}`, r.when ? `Goes live ${r.when}` : r.caption);
    loadHistory();
    if (state.view === "tiktok") loadTT();
  },
  done: (e) => {
    loadHistory();
    const action = { label: "Open folder", run: () => api.open_folder(e.dir) };
    if (e.failed.length) toast("error", `${e.ok}/${e.total} downloaded`, e.failed.join("\n"), action);
    else if (e.cancelled) toast("info", `Cancelled — ${e.ok}/${e.total} downloaded`, e.dir, action);
    else toast("success", `Downloaded ${e.total} video${e.total > 1 ? "s" : ""}`, e.dir, action);
    // HTTP 403 from YouTube almost always means the yt-dlp engine is out of date
    if (e.failed.some((f) => /HTTP Error 403/.test(f)) && !state.engine.installed) {
      toast("info", "YouTube refused some downloads (HTTP 403)",
        "The download engine (yt-dlp) is probably out of date. Update it, restart Grabber and download again.",
        { label: "Update yt-dlp", run: engineClick });
    }
  },
};
window.onPy = (e) => handlers[e.type]?.(e);

/* ---------- boot ---------- */
buildSourceView("youtube");
buildSourceView("facebook");
buildSourceView("douyin");
buildSourceView("instagram");
$$(".tab").forEach((t) => t.addEventListener("click", () => setView(t.dataset.view)));
$("#folderBtn").addEventListener("click", chooseDir);
// the folder shown next to it: the channel/page subfolder the videos are saved in
$("#openDirBtn").addEventListener("click", () => api.open_folder($("#dirText").textContent || state.dir));
$("#dlBtn").addEventListener("click", download);
$("#markBtn").addEventListener("click", markDownloaded);
$("#scBtn").addEventListener("click", () => {  // a long video of the Videos tab goes to Smart cut
  const L = state.lists.youtube;
  const v = L.videos[[...L.selected][0]];
  if (!v) return;
  setView("editor");
  window.setEditorMode("smartcut");
  $("#scUrl").value = v.url;
  scUseUrl();
});
$("#cancelBtn").addEventListener("click", () => { $("#cancelBtn").disabled = true; api.cancel_download(); });
$("#engineBtn").addEventListener("click", engineClick);
window.addEventListener("resize", movePill);
document.fonts?.ready.then(movePill);
setView("youtube");

/* ---------- license ---------- */
function showLicense(info) {
  $("#licMachine").textContent = info.machine;
  $("#licError").textContent = info.reason || "";
  $("#licModal").hidden = false;
  $("#licKey").focus();
}

$("#licCopy").addEventListener("click", async () => {
  const text = $("#licMachine").textContent;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const range = document.createRange();
    range.selectNodeContents($("#licMachine"));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    document.execCommand("copy");
  }
  toast("success", "Machine ID copied", text);
});
$("#licForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const key = $("#licKey").value.trim();
  if (!key) { $("#licError").textContent = "Paste your license key."; return; }
  const res = await api.license_activate(key);
  if (!res.ok) { $("#licError").textContent = res.reason; return; }
  $("#licModal").hidden = true;
  toast("success", "Grabber activated", "Thank you! This computer is now licensed.");
});

// allow dropping files anywhere; the drop itself goes to Python (app._on_drop) for the full paths
document.addEventListener("dragover", (e) => e.preventDefault());

window.addEventListener("pywebviewready", async () => {
  api = window.pywebview.api;
  const init = await api.init();
  if (init.edition !== "owner") $$(".owner-only").forEach((el) => el.remove());
  movePill();
  if (!init.license.ok) showLicense(init.license);
  state.dir = init.dir;
  state.saved = init.saved;
  state.fbLoggedIn = init.fbLoggedIn;
  state.dyLoggedIn = init.dyLoggedIn;
  state.igLoggedIn = init.igLoggedIn;
  state.engine.current = init.engine;
  renderEngine();
  renderDir();
  renderSaved();
  renderFbConnect();
  renderDyConnect();
  renderIgConnect();
  loadHistory();
});
