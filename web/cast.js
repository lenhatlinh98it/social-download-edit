"use strict";
/* Editor mode: Cast (owner edition) - classic film cast "then and now" videos, 16:9.
   1. paste or open a Cast script package (Claude writes it in chat: the film, the cast, the searches, the narration),
   2. find the photos and clips, narrate and plan a picture for every sentence - then check the plan, change any piece,
   3. render. */

const ca = { ready: false, pkg: null, plan: [], thumbs: [], running: false, result: null };

function caOpts() {
  return { profile: $("#caProfile").value, voice: $("#caVoice").value.trim() || "Riko",
    voiceStyle: $("#caVoiceStyle").value.trim(), captions: $("#caCaptions").checked };
}

function caRenderCast() {
  const p = ca.pkg;
  $("#caInfo").textContent = p ? `${p.film}${p.year ? ` (${p.year})` : ""} · ${p.script.split(/\s+/).length} words` : "";
  $("#caCast").innerHTML = p ? p.cast.map((c) => `<span><b>${esc(c.name)}</b>${c.role ? ` · ${esc(c.role)}` : ""}</span>`).join("")
    : emptyHtml("No script package yet", "Ask Claude for a Cast script package, then paste it above or open its .json file.");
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
    <div class="ca-btns"><button class="btn ghost sm ca-change"${missing ? " disabled" : ""}>Change</button>
      <button class="btn ghost sm ca-file">My file…</button>
      <button class="btn ghost sm ca-google" title="Search Google Images for this picture in your browser">Google Images</button></div></div>`;
}

function caRenderPlan() {
  caRenderPlanInfo();
  $("#caGrid").innerHTML = ca.plan.map(caPieceHtml).join("");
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
  $("#caThumb").disabled = busy || !ca.plan.some((p) => p.kind === "thenNow" && p.then && p.now);
  $("#caCancel").classList.toggle("hidden", !ca.running);
  $("#caPrepare").disabled = busy || !ca.pkg;
  $("#caStart").disabled = busy || !ca.plan.length;
  $("#caPkgUse").disabled = busy;
  $("#caPkgOpen").disabled = busy;
  $$("#caGrid .ca-change").forEach((b) => { b.disabled = busy || b.closest(".ca-missing") !== null; });
  $$("#caGrid .ca-file").forEach((b) => { b.disabled = busy; });
  $("#caDone").hidden = !ca.result || ca.running;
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

function caStart(text) {
  ca.result = null;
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
  ca.pkg = p;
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
  caStart("Starting the thumbnail…");
});
$("#caCancel").addEventListener("click", () => api.editor_cancel());
function caSearchWords(p, half) {
  const who = p.who && ca.pkg ? (ca.pkg.cast.find((c) => c.id === p.who) || {}).name || "" : "";
  if (half === "then") return `${who} ${ca.pkg.film} ${ca.pkg.year || ""}`.trim();
  if (half === "now") return `${who} ${/^DIED/.test(p.label || "") ? "last photo" : "recent photo"}`;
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
  $("#caPrevText").textContent = res.text || "";
  const v = $("#caPrevBody video");
  if (v) {
    v.addEventListener("loadedmetadata", () => { v.currentTime = res.start; }, { once: true });
    v.addEventListener("timeupdate", () => { if (res.end > res.start && v.currentTime >= res.end) v.currentTime = res.start; });
  }
  $("#caPrev").hidden = false;
}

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
    ca.plan = e.plan;
    ca.thumbs = e.thumbs;
    caRenderPlan();
    caFinish("Plan ready — check the pictures, change any you don't like, then render", true);
  },
  caThumb: (e) => {
    caFinish("Thumbnail ready", true);
    toast("success", "Thumbnail ready", e.name, { label: "Show file", run: () => api.reveal_file(e.path) });
  },
  caDone: (e) => {
    ca.result = e;
    caFinish(`Done · ${fmtDur(e.duration)}`, true);
    toast("success", "Cast video ready", e.name, { label: "Show file", run: () => api.reveal_file(e.path) });
  },
});

const filesDroppedBeforeCa = handlers.filesDropped;
handlers.filesDropped = (e) => {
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
  if (mode === "cast") caLoad();
};
caRenderCast();
