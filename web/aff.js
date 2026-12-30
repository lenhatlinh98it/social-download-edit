"use strict";
/* Editor mode: Affiliate (owner edition) - a TikTok Shop product link -> a POV "review" video (affiliate.py).
   1. fetch the product (its data and photos), tick the photos Flow copies it from,
   2. edit the 3 scenes (what happens for Veo, what she says in Vietnamese),
   3. generate: Flow draws the POV photo, Veo 3.1 Lite makes each clip from the last frame of the one before,
      AI Studio reads the lines (or Veo says them) and the clips are joined. */

const af = { ready: false, view: null, picks: [], running: false, voiceMode: "google", style: "model", result: null };

function afOpts() {
  return {
    profile: $("#afProfile").value, voiceMode: af.voiceMode, voice: $("#afVoice").value.trim() || "Autonoe",
    voiceStyle: $("#afVoiceStyle").value.trim(), style: af.style,
  };
}

function afScenes() {
  return $$("#afScenes .af-scene").map((row) => ({
    action: row.querySelector(".af-action").value, line: row.querySelector(".af-line").value,
  }));
}

function afRenderProduct() {
  const v = af.view;
  if (!v) {
    $("#afProduct").textContent = "";
    $("#afImages").innerHTML = emptyHtml("No product yet", "Paste a TikTok Shop product link above and press Fetch.");
    $("#afScenes").innerHTML = "";
    $("#afInfo").textContent = "";
    return;
  }
  const p = v.product;
  $("#afInfo").textContent = `${v.images.length} photos`;
  $("#afProduct").innerHTML = `<b>${esc(p.title)}</b><br>${esc(p.price || "")}`
    + (p.sold ? ` · sold ${esc(String(p.sold))}` : "") + (p.rating ? ` · ${esc(String(p.rating))}★` : "");
  $("#afImages").innerHTML = v.images.map((img) => {
    const n = af.picks.indexOf(img.path);
    return `<div class="af-img${n >= 0 ? " on" : ""}" data-path="${esc(img.path)}" title="${esc(img.label)}">
      <img src="${esc(img.thumb)}" alt="">${n >= 0 ? `<span class="af-n">${n + 1}</span>` : ""}
      <span class="af-l">${esc(img.label)}</span></div>`;
  }).join("");
}

function afRenderScenes(scenes) {
  $("#afScenes").innerHTML = scenes.map((s, i) => `<div class="af-scene">
    <span class="fidx">${i + 1}</span>
    <label class="ed-field">What happens (for Veo, English)<textarea class="af-action" rows="3" spellcheck="false">${esc(s.action)}</textarea></label>
    <label class="ed-field">What she says (Vietnamese, ~6 s)<textarea class="af-line" rows="3" spellcheck="false">${esc(s.line)}</textarea></label>
  </div>`).join("");
}

function afRenderClips() {
  const v = af.view;
  if (!v) { $("#afClips").innerHTML = ""; return; }
  const cell = (label, thumb, redo) => `<div class="af-clip">
    ${thumb ? `<img class="af-pic" src="${esc(thumb)}" alt="">` : `<div class="af-pic">Not made yet</div>`}
    <span>${esc(label)}</span>
    ${thumb ? `<button class="btn ghost sm" data-redo="${redo}">Make again</button>` : ""}</div>`;
  $("#afClips").innerHTML = cell(af.style === "model" ? "Model in the product" : "POV photo", v.anchor, "anchor")
    + v.clips.map((t, i) => cell(`Clip ${i + 1}`, t, i)).join("");
}

function afRender() {
  const busy = af.running || state.busy;
  $("#afStart").classList.toggle("hidden", af.running);
  $("#afCancel").classList.toggle("hidden", !af.running);
  const look = af.style === "lookbook";
  $("#afStart").disabled = busy || (look ? !af.look || !af.look.items.length : !af.view);
  $$(".af-look").forEach((el) => { el.hidden = !look; });
  $$(".af-single").forEach((el) => { el.hidden = look; });
  $("#afLookAdd").disabled = busy || !af.view;
  $("#afLookNew").disabled = busy;
  $("#afLookFiles").disabled = busy;
  $("#afLookRef").disabled = busy || !af.look || !af.look.items.length;
  $("#afPhotos").disabled = $("#afStart").disabled;
  $("#afPhotos").classList.toggle("hidden", af.running);
  $$("#afLookItems button, #afLookScenes button").forEach((b) => { b.disabled = busy; });
  $("#afFetch").disabled = busy;
  $("#afReset").disabled = busy || !af.view;
  $$("#afClips button[data-redo]").forEach((b) => { b.disabled = busy; });
  $$("#afVoiceMode button").forEach((b) => b.classList.toggle("on", b.dataset.v === af.voiceMode));
  $$(".af-google").forEach((el) => { el.hidden = af.voiceMode !== "google"; });
  $$("#afStyle button").forEach((b) => b.classList.toggle("on", b.dataset.v === af.style));
  $$(".af-model").forEach((el) => { el.hidden = af.style === "pov"; });
  $$(".af-pov").forEach((el) => { el.hidden = af.style !== "pov"; });
  $("#afClipsHint").textContent = af.style === "model"
    ? "Every clip starts on the photo of your model — redo any clip on its own"
    : "Each clip starts on the last frame of the one before — redoing one redoes the clips after it";
  $("#afFile").disabled = busy;
  $("#afRef").disabled = busy || !af.view;
  $("#afModelPick").disabled = busy;
  $("#afDone").hidden = !af.result || af.running;
}

function afShow(view) {
  af.view = view;
  af.picks = view ? view.picks.slice() : [];
  af.result = view && view.video ? { path: view.video, title: view.product.title } : null;
  $("#afSetting").value = view ? view.setting : "";
  afRenderProduct();
  afRenderScenes(view ? view.scenes : []);
  afRenderClips();
  afRender();
}

async function afLoad() {
  const res = await api.aff_state();
  if (!res.ok) return;
  if (!af.ready) {
    const o = res.opts;
    af.voiceMode = o.voiceMode === "veo" ? "veo" : "google";
    af.style = ["pov", "lookbook"].includes(o.style) ? o.style : "model";
    af.profile = o.profile;
    $("#afVoice").value = o.voice;
    $("#afVoiceStyle").value = o.voiceStyle;
    af.ready = true;
  }
  const prof = $("#afProfile");
  const keep = prof.value || af.profile;
  prof.innerHTML = res.chromeRoot
    ? `<option value="">Choose…</option>` + res.profiles.map((p) => `<option value="${esc(p.dir)}">${esc(p.name)}</option>`).join("")
    : `<option value="">Set the Chrome Portable folder in the Settings tab first</option>`;
  prof.value = res.profiles.some((p) => p.dir === keep) ? keep : "";
  $("#afModelPic").innerHTML = res.modelThumb ? `<img src="${esc(res.modelThumb)}" alt="">` : "No photo yet";
  if (!af.view) afRenderProduct();
  const lk = await api.aff_look_state();
  if (lk.ok) afLookShow(lk, !af.lookReady);
  af.lookReady = true;
  afRender();
}

/* Lookbook: the products added in order, each with its move, outfit picture and clip. */
function afLookShow(view, fields) {
  af.look = view;
  if (fields) {
    $("#afLookHook").value = view.hook;
    $("#afLookMusic").value = view.music;
    $("#afLookSec").value = view.seconds;
    $("#afLookAsk").value = view.ask || "";
  }
  if (view.video) af.lookResult = { path: view.video, title: view.items[0] ? view.items[0].title : "Lookbook" };
  $("#afLookInfo").textContent = `${view.items.length}/${view.max} outfits`;
  const pic = (t, label) => (t ? `<img class="af-lp" src="${esc(t)}" alt="">` : `<div class="af-lp">${label}</div>`);
  $("#afLookItems").innerHTML = view.items.length ? view.items.map((it, i) => `<div class="af-look-item" data-i="${i}">
    <span class="fidx">${i + 1}</span>
    ${it.thumb ? `<img class="af-lt" src="${esc(it.thumb)}" alt="">` : `<div class="af-lp"></div>`}
    <div class="af-lname"><b>${esc(it.title)}</b><span class="muted">Outfit ${i + 1}</span></div>
    ${pic(it.look, "Outfit photo")}
    <div class="af-lb">
      ${it.look ? `<button class="btn ghost sm" data-redo="look">New photo</button>` : ""}
      <button class="btn ghost sm" data-del="1">Remove</button>
    </div></div>`).join("")
    : emptyHtml("No outfits yet", "Open a product, tick its photos, then press Add to lookbook.");
  const opts = [`<option value="0">Model photo as it is</option>`]
    .concat(view.items.map((it, i) => `<option value="${i + 1}">Outfit ${i + 1} · ${esc(it.title.slice(0, 28))}</option>`)).join("");
  const scenes = view.scenes || [];
  $("#afLookScenes").innerHTML = scenes.length ? scenes.map((sc, i) => `<div class="af-scene" data-i="${i}">
    <span class="fidx">${i + 1}</span>
    <label class="ed-field">${sc.wear ? `<span class="muted">Reference: ${esc(sc.wear)}</span>` : `<span class="muted">Scene ${i + 1}</span>`}<textarea class="af-move" rows="3" spellcheck="false">${esc(sc.prompt)}</textarea></label>
    <div class="af-scene-set"><select class="af-sc-outfit">${opts}</select>
      <label class="muted">Seconds <input class="af-sc-sec" type="number" min="2" max="7" step="0.1" value="${sc.seconds}"></label></div>
    ${pic(sc.clip, "Clip")}
    <div class="af-lb">${sc.clip ? `<button class="btn ghost sm" data-redo="clip">New clip</button>` : ""}</div></div>`).join("")
    : emptyHtml("No scenes yet", "Press 1 · From the reference video: Gemini splits it into scenes.");
  $$("#afLookScenes .af-sc-outfit").forEach((sel, i) => { sel.value = String(scenes[i].outfit); });
  afRender();
}

function afLookScenes() {
  return $$("#afLookScenes .af-scene").map((row) => ({
    prompt: row.querySelector(".af-move").value,
    outfit: Number(row.querySelector(".af-sc-outfit").value),
    seconds: Number(row.querySelector(".af-sc-sec").value),
  }));
}

$("#afLookAdd").addEventListener("click", async () => {
  if (!af.view) return;
  const res = await api.aff_look_add(af.view.folder, af.picks);
  if (!res.ok) return toast("error", "Can't add it", res.error);
  afLookShow(res, false);
  if (res.updated) toast("success", "Photos of this outfit updated");
  else toast("success", `Outfit ${res.items.length} added`, "Open the next product's saved page to add another.");
});

async function afLookFiles(paths) {
  $("#afLookFiles").disabled = true;
  $("#afStatus").textContent = "Reading the saved pages…";
  const res = await api.aff_look_add_files(paths || null);
  $("#afStatus").textContent = "Ready";
  afRender();
  if (!res.ok) { if (!res.cancelled) toast("error", "Can't add them", res.error); return; }
  afLookShow(res, false);
  if (res.failed.length) toast("error", `${res.failed.length} page(s) not added`, res.failed.join("\n"));
  else toast("success", `${res.items.length} outfits in the lookbook`);
}
$("#afLookFiles").addEventListener("click", () => afLookFiles());
$("#afLookNew").addEventListener("click", async () => {
  if (af.look && af.look.items.length && !confirm("Start a new lookbook? The outfits, photos and clips of this one are cleared (finished videos stay).")) return;
  const res = await api.aff_look_clear();
  if (res.ok) { af.lookResult = null; afLookShow(res, true); }
});
$("#afLookItems").addEventListener("click", async (e) => {
  const row = e.target.closest(".af-look-item");
  const b = e.target.closest("button");
  if (!row || !b) return;
  const i = Number(row.dataset.i);
  if (b.dataset.del) {
    const res = await api.aff_look_remove(i);
    if (res.ok) afLookShow(res, false);
    return;
  }
  afLookGenerate([b.dataset.redo, i], "photos");
});
function afLookRestore(keep) {  // what the user typed survives a redraw of the list
  $$("#afLookScenes .af-scene").forEach((row, i) => {
    if (!keep[i]) return;
    row.querySelector(".af-move").value = keep[i].prompt;
    row.querySelector(".af-sc-outfit").value = String(keep[i].outfit);
    row.querySelector(".af-sc-sec").value = keep[i].seconds;
  });
}
$("#afLookScenes").addEventListener("click", (e) => {
  const row = e.target.closest(".af-scene");
  const b = e.target.closest("button[data-redo]");
  if (row && b) afLookGenerate(["clip", Number(row.dataset.i)], "video");
});

async function afLookGenerate(redo, stage) {
  const res = await api.aff_look_generate($("#afLookHook").value, $("#afLookMusic").value, $("#afLookSec").value,
    afLookScenes(), afOpts(), redo || null, stage || "video");
  af.stageDone = false;
  if (!res.ok) return toast("error", "Can't generate", res.error);
  af.running = true;
  af.result = null;
  $("#afLog").textContent = "";
  $("#afStatus").textContent = "Starting…";
  $("#afFill").style.width = "0%";
  $("#afTrack").classList.add("indeterminate");
  afRender();
}

const afSave = () => api.aff_save(afOpts());

$("#afFetch").addEventListener("click", async () => {
  const url = $("#afUrl").value.trim();
  if (!url) return toast("error", "Paste a product link first");
  $("#afFetch").disabled = true;
  $("#afStatus").textContent = "Reading the product page…";
  const res = await api.aff_fetch(url);
  $("#afFetch").disabled = false;
  if (!res.ok) { $("#afStatus").textContent = "Ready"; return toast("error", "Can't read the product", res.error); }
  afShow(res);
  $("#afStatus").textContent = `${res.images.length} photos — tick the ones to copy, check the script, then generate`;
});
$("#afUrl").addEventListener("keydown", (e) => { if (e.key === "Enter") $("#afFetch").click(); });

async function afOpenFile(path) {
  $("#afFile").disabled = true;
  $("#afStatus").textContent = "Reading the saved page…";
  const res = await api.aff_fetch_file(path || null);
  $("#afFile").disabled = false;
  if (!res.ok) { $("#afStatus").textContent = "Ready"; if (!res.cancelled) toast("error", "Can't read the product", res.error); return; }
  afShow(res);
  $("#afStatus").textContent = `${res.images.length} photos — tick the ones to copy, check the script, then generate`;
}
$("#afFile").addEventListener("click", () => afOpenFile());
const afCard = $("#afImages").closest(".st-card");
afCard.addEventListener("dragover", (e) => { e.preventDefault(); afCard.classList.add("af-drop"); });
afCard.addEventListener("dragleave", () => afCard.classList.remove("af-drop"));
afCard.addEventListener("drop", () => afCard.classList.remove("af-drop"));  // the path arrives as filesDropped
const filesDroppedBeforeAf = handlers.filesDropped;
handlers.filesDropped = (e) => {
  const page = e.files.find((f) => f.kind === "page");
  const here = state.view === "editor" && $("#view-editor").dataset.mode === "affiliate";
  if (!page) {
    if (here) return toast("error", "Drop the .html file of the saved page");
    return filesDroppedBeforeAf(e);
  }
  if (!here || af.running) return toast("info", "Open the Affiliate tab first", "Then drop the saved product page.");
  const pages = e.files.filter((f) => f.kind === "page");
  if (af.style === "lookbook" && pages.length > 1) return afLookFiles(pages.map((f) => f.path));
  afOpenFile(page.path);
};

$("#afModelPick").addEventListener("click", async () => {
  const res = await api.aff_model_photo();
  if (!res.ok) { if (!res.cancelled) toast("error", "Can't use that photo", res.error); return; }
  $("#afModelPic").innerHTML = `<img src="${esc(res.thumb)}" alt="">`;
});

$("#afStyle").addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-v]");
  if (!b || b.dataset.v === af.style || af.running) return;
  af.style = b.dataset.v;
  afRender();
  afRenderClips();
  afSave();
  if (af.view && af.style !== "lookbook") {  // the other style's scenes
    const res = await api.aff_default_script(af.view.folder, af.style);
    if (res.ok) afRenderScenes(res.scenes);
  }
});

$("#afRef").addEventListener("click", async () => {
  if (!af.view) return;
  $("#afRef").disabled = true;
  $("#afStatus").textContent = "Gemini is reading the reference video…";
  const res = await api.aff_reference(af.view.folder, null);
  afRender();
  $("#afStatus").textContent = "Ready";
  if (!res.ok) { if (!res.cancelled) toast("error", "Can't use the reference video", res.error); return; }
  afRenderScenes(res.scenes);
  toast("success", `${res.scenes.length} scenes written from the reference video`, "Check them, then generate.");
});

$("#afImages").addEventListener("click", (e) => {
  const tile = e.target.closest(".af-img");
  if (!tile || af.running) return;
  const path = tile.dataset.path;
  const i = af.picks.indexOf(path);
  if (i >= 0) af.picks.splice(i, 1);
  else if (af.picks.length >= 3) return toast("info", "Three photos at most", "Untick one first.");
  else af.picks.push(path);
  afRenderProduct();
});

$("#afReset").addEventListener("click", async () => {
  if (!af.view) return;
  const res = await api.aff_default_script(af.view.folder, af.style);
  if (res.ok) afRenderScenes(res.scenes);
});

$("#afVoiceMode").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (b) { af.voiceMode = b.dataset.v; afRender(); afSave(); }
});
["#afProfile", "#afVoice", "#afVoiceStyle"].forEach((id) => $(id).addEventListener("change", afSave));

async function afGenerate(redo, stage) {
  if (!af.view) return;
  const res = await api.aff_generate(af.view.folder, af.picks, $("#afSetting").value, afScenes(), afOpts(), redo, stage || "video");
  af.stageDone = false;
  if (!res.ok) return toast("error", "Can't generate", res.error);
  af.running = true;
  af.result = null;
  $("#afLog").textContent = "";
  $("#afStatus").textContent = "Starting…";
  $("#afFill").style.width = "0%";
  $("#afTrack").classList.add("indeterminate");
  afRender();
}
$("#afStart").addEventListener("click", () => (af.style === "lookbook" ? afLookGenerate(null, "video") : afGenerate(null, "video")));
$("#afPhotos").addEventListener("click", () => (af.style === "lookbook" ? afLookGenerate(null, "photos") : afGenerate(null, "photos")));
$("#afLookRef").addEventListener("click", async () => {
  $("#afLookRef").disabled = true;
  $("#afStatus").textContent = "Gemini (in Chrome) is reading the reference video…";
  const res = await api.aff_look_reference(null, afOpts(), $("#afLookAsk").value);
  $("#afStatus").textContent = "Ready";
  afRender();
  if (!res.ok) { if (!res.cancelled) toast("error", "Can't use the reference video", res.error); return; }
  afLookShow(res, true);
  toast("success", `Gemini split the reference into ${res.fromReference} scenes`,
    "The chat is open in Chrome to compare. Check each scene's prompt and outfit, then press 3 · Dress the model.");
});
$("#afClips").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-redo]");
  if (b) afGenerate(b.dataset.redo === "anchor" ? "anchor" : Number(b.dataset.redo), b.dataset.redo === "anchor" ? "photos" : "video");
});
$("#afCancel").addEventListener("click", () => api.editor_cancel());
$("#afEdit").addEventListener("click", () => af.result && window.openQueue([{ file: af.result.path, title: af.result.title }]));
$("#afPost").addEventListener("click", () => af.result && window.openPostManyDialog([{ file: af.result.path, caption: af.result.title }]));
$("#afShow").addEventListener("click", () => af.result && api.reveal_file(af.result.path));

function afFinish(text, full) {
  af.running = false;
  $("#afTrack").classList.remove("indeterminate");
  $("#afFill").style.width = full ? "100%" : "0%";
  $("#afStatus").textContent = text;
  afRender();
}

Object.assign(handlers, {
  afProgress: (e) => {
    $("#afStatus").textContent = e.text;
    const known = typeof e.value === "number";
    $("#afTrack").classList.toggle("indeterminate", !known);
    if (known) $("#afFill").style.width = `${Math.round(e.value * 100)}%`;
  },
  afLog: (e) => {
    const log = $("#afLog");
    log.textContent += (log.textContent ? "\n" : "") + e.message;
    log.scrollTop = log.scrollHeight;
  },
  afAnchor: (e) => {
    if (!af.view) return;
    af.view.anchor = e.thumb;
    af.view.clips = af.view.clips.map(() => "");
    afRenderClips();
    afRender();
  },
  afClip: (e) => {
    if (!af.view) return;
    af.view.clips[e.index] = e.thumb;
    for (let k = e.index + 1; k < af.view.clips.length; k++) af.view.clips[k] = "";
    afRenderClips();
    afRender();
  },
  afLook: (e) => {
    if (!af.look || !af.look.items[e.index]) return;
    const keep = afLookScenes();
    af.look.items[e.index].look = e.look;
    afLookShow(af.look, false);
    afLookRestore(keep);
  },
  afScene: (e) => {
    if (!af.look || !af.look.scenes || !af.look.scenes[e.index]) return;
    const keep = afLookScenes();
    af.look.scenes[e.index].clip = e.clip;
    afLookShow(af.look, false);
    afLookRestore(keep);
  },
  afPhotos: (e) => {
    af.stageDone = true;
    afFinish(e.count > 1 ? "Outfit photos ready — check each one (New photo redoes it), then press 4 · Generate video"
      : "Photo ready — check it (Make again redoes it), then press 4 · Generate video", true);
    toast("success", "Check the dressed model", "Then press 4 · Generate video: Veo makes the clips from these photos.");
  },
  afDone: (e) => {
    af.result = e;
    afFinish("Done", true);
    toast("success", "Affiliate video ready", e.name, { label: "Show file", run: () => api.reveal_file(e.path) });
  },
});

const busyBeforeAf = handlers.busy;
handlers.busy = (e) => {
  busyBeforeAf(e);
  if (!e.busy && af.running) afFinish(af.result || af.stageDone ? $("#afStatus").textContent : "Stopped — see the log", !!af.result || af.stageDone);
  afRender();
};

const afModeBefore = window.setEditorMode;
window.setEditorMode = (mode) => {
  afModeBefore(mode);
  if (mode === "affiliate") afLoad();
};
afRenderProduct();
