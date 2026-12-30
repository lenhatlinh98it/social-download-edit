"use strict";
/* Editor mode: Cast (owner edition) - classic film cast "then and now" videos, 16:9.
   1. paste or open a Cast script package (Claude writes it in chat: the film, the cast, the searches, the narration),
   2. find the photos and clips, narrate and plan a picture for every sentence - then check the plan, change any piece,
   3. render.
   Film (owner edition) uses the same panel for a film analysis video: a Film package ("kind": "film") whose pictures
   are mostly the scenes the words talk about. Each tab keeps its own package and plan. */

const ca = { ready: false, pkg: null, plan: [], thumbs: [], running: false, result: null, mode: "cast", saved: {} };

const CA_TEXT = {
  cast: { pkg: "Paste a Cast script package from Claude (JSON: the film, its cast, what to search for and the narration)",
    hint: "A long 16:9 video about a classic film's cast: photos from Wikimedia Commons, clips from YouTube, an AI Studio voice. Every actor's part starts with their full name.",
    empty: ["No script package yet", "Ask Claude for a Cast script package, then paste it above or open its .json file."],
    done: "Cast video ready" },
  film: { pkg: "Paste a Film package from Claude (JSON: the film, the scenes to search for and the narration)",
    hint: "A 16:9 film analysis video: the scenes the words talk about (YouTube), about two thirds of the time playing, the rest stills, and an AI Studio voice.",
    empty: ["No film package yet", "Ask Claude for a Film package (film analysis), then paste it above or open its .json file."],
    done: "Film video ready" },
};

function caSetMode(mode) {
  if (mode === ca.mode) return;
  ca.saved[ca.mode] = { pkg: ca.pkg, plan: ca.plan, thumbs: ca.thumbs, result: ca.result };
  Object.assign(ca, { pkg: null, plan: [], thumbs: [], result: null }, ca.saved[mode] || {}, { mode });
  $("#caPkg").placeholder = CA_TEXT[mode].pkg;
  $("#caHint").textContent = CA_TEXT[mode].hint;
  if (!ca.running) $("#caStatus").textContent = "Ready";
  caRenderCast();
  caRenderPlan();
}

function caOpts() {
  return { profile: $("#caProfile").value, voice: $("#caVoice").value.trim() || "Riko",
    voiceStyle: $("#caVoiceStyle").value.trim(), captions: $("#caCaptions").checked };
}

function caRenderCast() {
  const p = ca.pkg;
  $("#caInfo").textContent = p ? `${p.film}${p.year ? ` (${p.year})` : ""} · ${p.script.split(/\s+/).length} words` : "";
  const scenes = p && p.kind === "film" ? new Set(p.visuals.map((v) => v.scene).filter(Boolean)).size : 0;
  $("#caCast").innerHTML = p ? (p.kind === "film" ? `<span><b>${scenes} scenes</b> to search for</span>` : "")
    + p.cast.map((c) => `<span><b>${esc(c.name)}</b>${c.role ? ` · ${esc(c.role)}` : ""}</span>`).join("")
    : emptyHtml(...CA_TEXT[ca.mode].empty);
}

const caHalfMissing = (p) => p.kind === "thenNow" ? ["then", "now"].filter((h) => !p[h]) : [];

function caThenNowHtml(p, i, who) {
  const gaps = caHalfMissing(p);
  const btn = (cls, half, text) => `<button class="btn ghost sm ${cls}" data-half="${half}">${text}</button>`;
  return `<div class="ca-piece ca-thennow${gaps.length ? " ca-missing" : ""}" data-i="${i}" title="Drop a photo on the left (THEN) or right (NOW) half">
    ${ca.thumbs[i] ? `<img src="${esc(ca.thumbs[i])}" alt="">` : `<div class="ca-hole">Then &amp; now</div>`}
    <div class="ca-meta"><span class="fidx">${i + 1}</span><span class="mono">${fmtDur(p.t0)}</span>
      <span class="ca-kind">THEN · ${esc(p.label || "NOW")}${p.year && p.label === "NOW" ? ` (photo ${p.year})` : ""}</span>
      <div class="ed-spacer"></div><span class="muted">${esc(who)}</span></div>
    ${gaps.length ? `<div class="ca-need">No photo yet for ${gaps.map((h) => h === "then" ? "THEN (left)" : "NOW (right)").join(" and ")} — drop one on that half</div>` : ""}
    <div class="ca-text" title="${esc(p.text)}">${esc(p.text)}</div>
    ${p.vi ? `<div class="ca-vi" title="${esc(p.vi)}">VN: ${esc(p.vi)}</div>` : ""}
    <div class="ca-btns">${btn("ca-file", "then", "Then: file…")}${btn("ca-file", "now", "Now: file…")}
      ${gaps.map((h) => btn("ca-google", h, `Google: ${h}`)).join("")}</div></div>`;
}

function caPieceHtml(p, i) {
  const who = p.who && ca.pkg ? (ca.pkg.cast.find((c) => c.id === p.who) || {}).name || "" : "";
  if (p.kind === "thenNow") return caThenNowHtml(p, i, who);
  const missing = p.kind === "missing";
  const near = !missing && !p.custom && p.near;
  const kind = (missing ? "No match" : p.custom ? "My file" : p.kind === "photo" ? `Photo${p.year ? ` ${p.year}` : ""}`
    : p.kind === "still" ? "Film still" : `Clip ${Math.round(p.t1 - p.t0)} s`) + (near ? " · check" : "");
  return `<div class="ca-piece${missing ? " ca-missing" : ""}${near ? " ca-near" : ""}" data-i="${i}" title="Drop a picture or video here, or drag one from the browser">
    ${missing ? `<div class="ca-hole">No picture matches — drop your own here</div>` : ca.thumbs[i] ? `<img src="${esc(ca.thumbs[i])}" alt="">` : `<div class="ca-hole ca-nothumb">${esc(p.file.split(/[\\/]/).pop())}</div>`}
    <div class="ca-meta"><span class="fidx">${i + 1}</span><span class="mono">${fmtDur(p.t0)}</span>
      <span class="ca-kind">${kind}</span>${p.name ? `<span class="ca-name">Name card</span>` : ""}
      <div class="ed-spacer"></div><span class="muted">${esc(who)}</span></div>
    ${p.note ? `<div class="ca-need" title="What this picture must show">${esc(p.note)}</div>` : ""}
    ${near && p.why ? `<div class="ca-why">Check: ${esc(p.why)}</div>` : ""}
    <div class="ca-text" title="${esc(p.text)}">${esc(p.text)}</div>
    ${p.vi ? `<div class="ca-vi" title="${esc(p.vi)}">VN: ${esc(p.vi)}</div>` : ""}
    <div class="ca-btns"><button class="btn ghost sm ca-change"${missing ? " disabled" : ""}>Change</button>
      <button class="btn ghost sm ca-file">My file…</button>
      <button class="btn ghost sm ca-google" title="Search Google Images for this picture in your browser">Google Images</button></div></div>`;
}

function caRenderPlan() {
  caRenderPlanInfo();
  $("#caGrid").innerHTML = ca.plan.map(caPieceHtml).join("");
  // Vietnamese lines for a plan made before they existed (or a piece changed since): asked once per plan state
  const need = ca.pkg && ca.plan.some((p) => p.text && !p.vi);
  const key = ca.pkg ? `${ca.pkg.title}|${ca.plan.length}|${ca.plan.filter((p) => p.vi).length}` : "";
  if (need && ca.viAsked !== key) { ca.viAsked = key; api.cast_translate(ca.pkg.title); }
}

function caRenderPlanInfo() {
  $("#caPlanCard").hidden = !ca.plan.length;
  const n = (k) => ca.plan.filter((p) => p.kind === k).length;
  const missing = n("missing") + ca.plan.filter((p) => caHalfMissing(p).length).length;
  const near = ca.plan.filter((p) => p.near && !p.custom && p.kind !== "missing").length;
  const end = ca.plan.length ? ca.plan[ca.plan.length - 1].t1 : 1;
  const film = ca.plan.filter((p) => p.kind === "clip").reduce((a, p) => a + p.t1 - p.t0, 0) / end;
  $("#caPlanInfo").textContent = ca.plan.length
    ? `${ca.plan.length} pieces · ${n("clip")} clips (${Math.round(film * 100)}% of the time) · ${n("still")} film stills · ${n("photo")} photos${missing ? ` · ${missing} to fill` : ""}${near ? ` · ${near} to check` : ""} · ${fmtDur(end)}` : "";
}

function caRender() {
  const busy = ca.running || state.busy;
  $("#caPrepare").classList.toggle("hidden", ca.running);
  $("#caStart").classList.toggle("hidden", ca.running);
  $("#caThumb").classList.toggle("hidden", ca.running);
  $("#caThumb").disabled = busy || (ca.mode === "film" ? !ca.plan.some((p) => p.kind === "clip" || p.kind === "still")
    : !ca.plan.some((p) => p.kind === "thenNow" && p.then && p.now));
  $("#caThumb").title = ca.mode === "film" ? "Three thumbnails from the film's own scenes: a big face on one side, the package's thumbnail text big on the other"
    : "Flow draws the actors then & now on the film's set (wings and a halo for those who died), then the title goes on";
  $("#caThumbHand").classList.toggle("hidden", ca.running || ca.mode === "film");
  $("#caThumbHand").disabled = busy || !ca.plan.length;
  $("#caShort").classList.toggle("hidden", ca.running);
  $("#caShort").disabled = busy || !ca.plan.length;
  $("#caCancel").classList.toggle("hidden", !ca.running);
  $("#caPrepare").disabled = busy || !ca.pkg;
  $("#caStart").disabled = busy || !ca.plan.length;
  $("#caPkgUse").disabled = busy;
  $("#caPkgOpen").disabled = busy;
  $$("#caGrid .ca-change").forEach((b) => { b.disabled = busy || b.closest(".ca-missing") !== null; });
  $$("#caGrid .ca-file").forEach((b) => { b.disabled = busy; });
  $("#caDone").hidden = !(ca.result || ca.out) || ca.running;
  $("#caDoneVideo").hidden = !ca.result;
  $("#caOutShow").hidden = !ca.out;
  if (ca.out) $("#caOutShow").textContent = `Show ${ca.out.what}`;
}

async function caLoad() {
  const res = await api.cast_state();
  if (!res.ok) return;
  if (!ca.ready) {
    const o = res.opts;
    ca.profile = o.profile;
    $("#caVoice").value = o.voice;
    $("#caVoiceStyle").value = o.voiceStyle;
    $("#caCaptions").checked = o.captions !== false;
    ca.ready = true;
  }
  const prof = $("#caProfile");
  const keep = prof.value || ca.profile;
  prof.innerHTML = res.chromeRoot
    ? `<option value="">Choose…</option>` + res.profiles.map((p) => `<option value="${esc(p.dir)}">${esc(p.name)}</option>`).join("")
    : `<option value="">Set the Chrome Portable folder in the Settings tab first</option>`;
  prof.value = res.profiles.some((p) => p.dir === keep) ? keep : "";
  caRenderCast();
  caRender();
}

const caSave = () => api.cast_save(caOpts());

function caStart(text, keepResult) {
  ca.runMode = ca.mode;
  if (!keepResult) ca.result = null;   // a thumbnail or a Short keeps the rendered video's buttons
  $("#caLog").textContent = "";
  $("#caStatus").textContent = text;
  $("#caFill").style.width = "0%";
  $("#caTrack").classList.add("indeterminate");
  caRender();
}

function caFinish(text, full) {
  ca.running = false;
  $("#caTrack").classList.remove("indeterminate");
  $("#caFill").style.width = full ? "100%" : "0%";
  $("#caStatus").textContent = text;
  caRender();
}

function caUsePackage(res) {
  if (!res.ok) return res.cancelled || toast("error", "Can't read the script package", res.error);
  const p = res.package;
  if (p.kind !== ca.mode) {
    return toast("error", "Wrong tab for this package", p.kind === "film" ? "This is a Film package: use it in the Film tab."
      : "This is a Cast package: use it in the Cast tab.");
  }
  ca.pkg = p;
  ca.out = null;
  ca.plan = res.plan || [];
  ca.thumbs = res.thumbs || [];
  if (p.voice) $("#caVoice").value = p.voice;
  if (p.voiceStyle) $("#caVoiceStyle").value = p.voiceStyle;
  $("#caPkg").value = "";
  caRenderCast();
  caRenderPlan();
  caRender();
  caSave();
  $("#caStatus").textContent = ca.plan.length ? "The plan made before is back — check it, or render"
    : p.kind === "film" ? "Find the scenes and make the plan when ready"
    : `${p.cast.length} actors — find the clips and make the plan when ready`;
}
$("#caPkgUse").addEventListener("click", async () => caUsePackage(await api.cast_package($("#caPkg").value)));
$("#caPkgOpen").addEventListener("click", async () => caUsePackage(await api.cast_open_package()));
["#caProfile", "#caVoice", "#caVoiceStyle", "#caCaptions"].forEach((id) => $(id).addEventListener("change", caSave));

$("#caPrepare").addEventListener("click", async () => {
  const res = await api.cast_prepare(ca.pkg, caOpts());
  if (!res.ok) return toast("error", "Can't start", res.error);
  ca.running = true;
  caStart("Starting…");
});
$("#caStart").addEventListener("click", async () => {
  const res = await api.cast_render(ca.pkg.title, caOpts());
  if (!res.ok) return toast("error", "Can't render", res.error);
  ca.running = true;
  caStart("Starting…");
});
$("#caThumb").addEventListener("click", async () => {
  const res = await api.cast_thumbnail(ca.pkg.title, caOpts());
  if (!res.ok) return toast("error", "Can't make the thumbnail", res.error);
  ca.running = true;
  caStart("Starting the thumbnail…", true);
});
$("#caThumbHand").addEventListener("click", async () => {
  const res = await api.cast_thumbnail_kit(ca.pkg.title);
  if (!res.ok) return toast("error", "Can't make the thumbnail", res.error);
  caTmShow(res, "Make the picture in Flow from this prompt and these references, or edit one yourself.");
});
$("#caShort").addEventListener("click", async () => {
  const short = ca.pkg.short && !Array.isArray(ca.pkg.short) ? ca.pkg.short : null;
  const res = await api.cast_short(ca.pkg.title, short, caOpts());
  if (!res.ok) return toast("error", "Can't make the Short", res.error);
  ca.running = true;
  caStart("Starting the Short…", true);
});
$("#caCancel").addEventListener("click", () => api.editor_cancel());
$("#caViHand").addEventListener("click", async () => {
  if (!ca.pkg) return;
  const res = await api.cast_vi_prompt(ca.pkg.title);
  if (!res.ok) return toast("error", "Can't make the prompt", res.error);
  $("#caVmWhy").textContent = res.count < res.total ? `${res.count} of ${res.total} lines have no Vietnamese yet.`
    : `Every line has Vietnamese already: all ${res.total} are here, so you can redo them.`;
  $("#caVmPrompt").value = res.prompt;
  $("#caVmResult").value = "";
  $("#caVm").hidden = false;
});
$("#caVmCopy").addEventListener("click", async () => {
  const box = $("#caVmPrompt");
  try {
    await navigator.clipboard.writeText(box.value);
  } catch {
    box.select();
    document.execCommand("copy");
  }
  toast("success", "Prompt copied", "Paste it in Gemini, then paste its answer in the box below");
});
$("#caVmGemini").addEventListener("click", () => api.open_url("https://gemini.google.com/app"));
$("#caVmApply").addEventListener("click", async () => {
  const res = await api.cast_vi_apply(ca.pkg.title, $("#caVmResult").value);
  if (!res.ok) return toast("error", "Can't apply the lines", res.error);
  toast("success", `${res.applied} lines applied`, res.left ? `${res.left} lines still have no Vietnamese` : "Every line has Vietnamese now");
  if (!res.left) $("#caVm").hidden = true;
  else $("#caViHand").click();   // the prompt for what is left
});
$("#caVmClose").addEventListener("click", () => { $("#caVm").hidden = true; });
$("#caTmCopy").addEventListener("click", async () => {
  const box = $("#caTmPrompt");
  try {
    await navigator.clipboard.writeText(box.value);
  } catch {
    box.select();
    document.execCommand("copy");
  }
  toast("success", "Prompt copied", "Paste it in Flow's prompt bar");
});
$("#caTmFiles").addEventListener("click", () => ca.tm && ca.tm.refs.length && api.reveal_file(ca.tm.refs[0].path));
$("#caTmFlow").addEventListener("click", () => api.cast_open_flow());
/* The picture made in Flow: picked, dropped as a file, or dragged straight from Flow's page. The finished thumbnail
   (watermark removed, title on) shows in the popup. */
async function caTmUse(path, url) {
  $("#caTmDropText").textContent = "Removing the watermark and putting the title on…";
  const res = await api.cast_thumbnail_use(ca.tm.title, path || null, url || null);
  $("#caTmDropText").textContent = res.ok ? `Saved: ${res.name}. Drop another picture to make it again.`
    : "Drop the picture you made in Flow here: its watermark is removed and the title goes on.";
  if (!res.ok) return res.cancelled || toast("error", "Can't use this picture", res.error);
  ca.tmPath = res.path;
  $("#caTmResult").src = res.url;
  $("#caTmResult").hidden = false;
}
$("#caTmUse").addEventListener("click", () => caTmUse());
function caTmShow(e, why) {
  ca.tm = e;
  $("#caTmWhy").textContent = why;
  $("#caTmRefs").innerHTML = e.refs.map((r) => `<img src="${esc(r.url)}" alt="${esc(r.name)}" title="${esc(r.name)}" draggable="true">`).join("");
  $("#caTmPrompt").value = e.prompt;
  $("#caTmDropText").textContent = "Drop the picture you made in Flow here: its watermark is removed and the title goes on.";
  $("#caTmResult").hidden = true;
  $("#caTm").hidden = false;
}
$("#caTmDrop").addEventListener("dragover", () => $("#caTmDrop").classList.add("ca-drop"));
$("#caTmDrop").addEventListener("dragleave", () => $("#caTmDrop").classList.remove("ca-drop"));
$("#caTmDrop").addEventListener("drop", (e) => {
  $("#caTmDrop").classList.remove("ca-drop");
  if (!ca.tm) return;
  e.preventDefault();
  const dt = e.dataTransfer;
  const src = (dt.getData("text/html").match(/<img[^>]+src="([^"]+)"/i) || [])[1];
  const url = (src || dt.getData("text/uri-list").split(String.fromCharCode(10)).map((l) => l.trim()).find((l) => l && !l.startsWith("#"))
    || dt.getData("text/plain") || "").replace(/&amp;/g, "&").trim();
  if (/^(https?:|data:image\/)/i.test(url)) caTmUse(null, url);
  else if (dt.files.length) ca.tmDrop = true;   // the path arrives as filesDropped
});
$("#caTmResult").addEventListener("click", () => ca.tmPath && api.reveal_file(ca.tmPath));
$("#caTmClose").addEventListener("click", () => { $("#caTm").hidden = true; });
function caSearchWords(p, half) {
  const who = p.who && ca.pkg ? (ca.pkg.cast.find((c) => c.id === p.who) || {}).name || "" : "";
  if (half === "then") return `${who} ${ca.pkg.film} ${ca.pkg.year || ""}`.trim();
  if (half === "now") return `${who} ${/^DIED/.test(p.label || "") ? "last photo" : "recent photo"}`;
  if (!who) return `${ca.pkg.film} ${ca.pkg.year || ""} ${p.note || ""}`.trim();
  const words = p.note || `${who} ${p.search || ""}`;
  return words.toLowerCase().includes(who.toLowerCase()) ? words : `${who} ${words}`;
}

async function caReplace(i, call) {
  const card = $(`#caGrid .ca-piece[data-i="${i}"]`);
  card?.classList.add("ca-busy");
  const res = await call();
  card?.classList.remove("ca-busy");
  if (!res.ok) return res.cancelled || toast("error", "Can't change this piece", res.error);
  ca.plan[i] = res.piece;
  ca.thumbs[i] = res.thumb;
  if (card) card.outerHTML = caPieceHtml(res.piece, i);
  caRenderPlanInfo();
  caRender();
}

/* A click on a piece's thumbnail opens it full size: the photo, or the part of the clip the video uses (looped). */
function caPrevClose() {
  const v = $("#caPrevBody video");
  if (v) v.pause();
  $("#caPrevBody").innerHTML = "";
  $("#caPrev").hidden = true;
}

async function caPreview(i) {
  const res = await api.cast_preview(ca.pkg.title, i);
  if (!res.ok) return toast("error", "Can't show this piece", res.error);
  const img = (url, label) => `<div>${url ? `<img src="${esc(url)}" alt="">` : `<div class="ca-hole">No photo yet</div>`}${label ? `<b>${label}</b>` : ""}</div>`;
  $("#caPrevBody").innerHTML = res.kind === "pair" ? img(res.then, "THEN") + img(res.now, "NOW")
    : res.kind === "image" ? img(res.url) : `<div><video src="${esc(res.url)}" controls autoplay muted playsinline></video></div>`;
  const vi = (ca.plan[i] || {}).vi;
  $("#caPrevText").innerHTML = esc(res.text || "") + (vi ? `<span class="ca-vi">VN: ${esc(vi)}</span>` : "");
  $("#caPrevEdit").hidden = !res.editable;
  const v = $("#caPrevBody video");
  if (v) {
    const part = { start: res.start, len: res.length || res.end - res.start, loop: true };
    ca.prev = { i, v, part };
    v.addEventListener("loadedmetadata", () => { v.currentTime = part.start; caPrevShow(); }, { once: true });
    v.addEventListener("timeupdate", () => {
      if (part.loop && part.len > 0 && v.currentTime >= part.start + part.len) v.currentTime = part.start;
    });
    // looking elsewhere in the video stops the loop, so the user can find the right part
    v.addEventListener("seeking", () => { if (v.currentTime < part.start - 0.2 || v.currentTime > part.start + part.len + 0.2) part.loop = false; });
    caPrevShow();
  }
  $("#caPrev").hidden = false;
}

/* The part of the video a clip uses: it starts where the user says and lasts as long as its words (the voice). */
function caPrevShow() {
  const { v, part } = ca.prev || {};
  if (!part) return;
  const max = v && v.duration ? Math.max(0, v.duration - part.len) : Infinity;
  part.start = Math.max(0, Math.min(part.start, max));
  $("#caPrevStart").value = part.start.toFixed(1);
  $("#caPrevEnd").value = (part.start + part.len).toFixed(1);
  $("#caPrevLen").textContent = `${part.len.toFixed(1)} s, as long as its words`;
}

function caPrevPlay() {
  const { v, part } = ca.prev;
  part.loop = true;
  v.currentTime = part.start;
  v.play();
}

$("#caPrevHere").addEventListener("click", () => { ca.prev.part.start = ca.prev.v.currentTime; caPrevShow(); caPrevPlay(); });
$("#caPrevStart").addEventListener("change", (e) => { ca.prev.part.start = +e.target.value || 0; caPrevShow(); caPrevPlay(); });
$("#caPrevEnd").addEventListener("change", (e) => { ca.prev.part.start = (+e.target.value || 0) - ca.prev.part.len; caPrevShow(); caPrevPlay(); });
$("#caPrevPlay").addEventListener("click", caPrevPlay);
$("#caPrevUse").addEventListener("click", async () => {
  const { i, part } = ca.prev;
  await caReplace(i, () => api.cast_set_start(ca.pkg.title, i, part.start));
  toast("success", "Clip changed", `Piece ${i + 1} now starts at ${fmtDur(part.start)} (${part.start.toFixed(1)} s)`);
  caPrevClose();
});

$("#caPrevClose").addEventListener("click", caPrevClose);
$("#caPrev").addEventListener("click", (e) => { if (e.target.id === "caPrev") caPrevClose(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#caPrev").hidden) caPrevClose(); });

$("#caGrid").addEventListener("click", (e) => {
  if (e.target.matches(".ca-piece img") && ca.pkg) return caPreview(+e.target.closest(".ca-piece").dataset.i);
  const b = e.target.closest(".ca-change, .ca-file, .ca-google");
  if (!b || !ca.pkg) return;
  const i = +b.closest(".ca-piece").dataset.i;
  const half = b.dataset.half || null;
  if (b.classList.contains("ca-google")) {
    return api.cast_search_images(caSearchWords(ca.plan[i], half));
  }
  const own = b.classList.contains("ca-file");
  caReplace(i, () => (own ? api.cast_use_file(ca.pkg.title, i, half) : api.cast_change(ca.pkg.title, i)));
});

/* Drop on a piece: a file from the computer (its path comes from Python, as filesDropped) or a picture dragged from
   the browser (its address is read here). */
ca.dropIndex = null;
$("#caGrid").addEventListener("dragover", (e) => {
  const card = e.target.closest(".ca-piece");
  $$("#caGrid .ca-drop").forEach((c) => c !== card && c.classList.remove("ca-drop"));
  card?.classList.add("ca-drop");
});
$("#caGrid").addEventListener("dragleave", (e) => {
  if (!e.relatedTarget || !e.currentTarget.contains(e.relatedTarget)) $$("#caGrid .ca-drop").forEach((c) => c.classList.remove("ca-drop"));
});
$("#caGrid").addEventListener("drop", (e) => {
  const card = e.target.closest(".ca-piece");
  $$("#caGrid .ca-drop").forEach((c) => c.classList.remove("ca-drop"));
  if (!card || !ca.pkg || ca.running || state.busy) return;
  e.preventDefault();
  const i = +card.dataset.i;
  const r = card.getBoundingClientRect();
  const half = ca.plan[i].kind === "thenNow" ? (e.clientX < r.left + r.width / 2 ? "then" : "now") : null;
  const dt = e.dataTransfer;
  const html = dt.getData("text/html");
  const src = (html.match(/<img[^>]+src="([^"]+)"/i) || [])[1];
  const url = (src || dt.getData("text/uri-list").split(/\r?\n/).find((l) => l && !l.startsWith("#"))
    || dt.getData("text/plain") || "").replace(/&amp;/g, "&").trim();
  if (/^(https?:|data:image\/)/i.test(url)) {
    ca.dropIndex = null;
    caReplace(i, () => api.cast_use_url(ca.pkg.title, i, url, half));
  } else if (dt.files.length) {
    ca.dropIndex = i;   // the path arrives as filesDropped
    ca.dropHalf = half;
  }
});
$("#caEdit").addEventListener("click", () => ca.result && window.openQueue([{ file: ca.result.path, title: ca.result.title }]));
$("#caShow").addEventListener("click", () => ca.result && api.reveal_file(ca.result.path));
$("#caOutShow").addEventListener("click", () => ca.out && api.reveal_file(ca.out.path));

Object.assign(handlers, {
  caProgress: (e) => {
    $("#caStatus").textContent = e.text;
    const known = typeof e.value === "number";
    $("#caTrack").classList.toggle("indeterminate", !known);
    if (known) $("#caFill").style.width = `${Math.round(e.value * 100)}%`;
  },
  caLog: (e) => {
    const log = $("#caLog");
    log.textContent += (log.textContent ? "\n" : "") + e.message;
    log.scrollTop = log.scrollHeight;
  },
  caPlan: (e) => {
    if (ca.runMode && ca.runMode !== ca.mode) {   // made for the other tab (Cast / Film): kept there
      Object.assign(ca.saved[ca.runMode] || {}, { plan: e.plan, thumbs: e.thumbs });
      return caFinish("Plan ready in the other tab", true);
    }
    ca.plan = e.plan;
    ca.thumbs = e.thumbs;
    caRenderPlan();
    caFinish("Plan ready — check the pictures, change any you don't like, then render", true);
  },
  caVi: (e) => {
    if (!ca.pkg || e.title !== ca.pkg.title || e.vi.length !== ca.plan.length) return;
    e.vi.forEach((v, i) => { if (v) ca.plan[i].vi = v; });
    caRenderPlan();
  },
  caThumb: (e) => {
    ca.out = { what: "thumbnail", path: e.path };
    caFinish("Thumbnail ready", true);
    toast("success", "Thumbnail ready", e.name, { label: "Show file", run: () => api.reveal_file(e.path) });
  },
  caThumbManual: (e) => {
    caFinish("Thumbnail: make it in Flow yourself, then Use my picture", false);
    caTmShow(e, `Flow could not be driven this time (${e.error}). Everything it needs is here.`);
  },
  caShort: (e) => {
    ca.out = { what: "Short", path: e.path };
    caFinish(`Short ready · ${fmtDur(e.duration)}`, true);
    toast("success", "Short ready", e.name, { label: "Show file", run: () => api.reveal_file(e.path) });
  },
  caDone: (e) => {
    const mode = ca.runMode || ca.mode;
    if (mode === ca.mode) ca.result = e;
    else Object.assign(ca.saved[mode] || {}, { result: e });
    caFinish(`Done · ${fmtDur(e.duration)}`, true);
    toast("success", CA_TEXT[mode].done, e.name, { label: "Show file", run: () => api.reveal_file(e.path) });
  },
});

const filesDroppedBeforeCa = handlers.filesDropped;
handlers.filesDropped = (e) => {
  if (ca.tmDrop) {
    ca.tmDrop = false;
    const pic = e.files.find((f) => f.kind === "image");
    return pic ? caTmUse(pic.path) : toast("error", "Not a picture", "Drop the JPG or PNG you downloaded from Flow");
  }
  const i = ca.dropIndex;
  ca.dropIndex = null;
  if (i === null || !ca.pkg) return filesDroppedBeforeCa(e);
  caReplace(i, () => api.cast_use_path(ca.pkg.title, i, e.files[0].path, ca.dropHalf));
};

const busyBeforeCa = handlers.busy;
handlers.busy = (e) => {
  busyBeforeCa(e);
  if (!e.busy && ca.running) caFinish(ca.result ? $("#caStatus").textContent : "Stopped — see the log", !!ca.result);
  caRender();
};

const caModeBefore = window.setEditorMode;
window.setEditorMode = (mode) => {
  caModeBefore(mode);
  if (mode === "cast" || mode === "film") {
    caSetMode(mode);
    caLoad();
  }
};
caRenderCast();
