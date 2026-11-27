"use strict";
/* Editor mode: Stickman video (owner edition), two kinds of pictures:
   - "code" (9:16): every frame is drawn with code, no AI pictures - each scene has a template (walk, desk, clock…);
   - "painted" (16:9, as long as the narration): Flow paints every scene with a stick figure character on a detailed
     background - each scene has a picture description.
   1. the script split into scenes, 2. render (AI Studio voice or your own voice file, timed with Whisper). */

const sk = { ready: false, scenes: [], running: false, voiceSource: "studio", voiceFile: "", music: "none", musicFile: "",
  palette: "emerald", palettes: [], templates: {}, icons: [], moods: [], result: null, pictures: "code",
  character: "", characters: [], scenesKind: "code" };
const SK_NEW = "__new__";  // the character choice "draw a new stick figure"

function skOpts() {
  return {
    profile: $("#skProfile").value, voiceSource: sk.voiceSource, voiceFile: sk.voiceFile,
    voice: $("#skVoice").value.trim() || "Knox", voiceStyle: $("#skVoiceStyle").value.trim(),
    music: sk.music, musicPrompt: $("#skMusicPrompt").value.trim(), musicFile: sk.musicFile,
    palette: sk.palette, captions: $("#skCaptions").checked, length: $("#skLength").value,
    pictures: sk.pictures, character: sk.character === SK_NEW ? "" : sk.character, motion: $("#skMotion").value,
    captionPos: $("#skCaptionPos").value, thumbnail: $("#skThumb").checked, paintStyle: $("#skPaintStyle").value,
    flowAgent: $("#skAgent").checked,
  };
}

const skOptions = (list, cur, blank) => (blank ? `<option value="">${blank}</option>` : "") +
  list.map((v) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(v)}</option>`).join("");

function skPaintedSceneHtml(s, i) {
  return `<div class="st-scene sk-scene" data-i="${i}">
    <span class="fidx">${i + 1}</span>
    <textarea data-k="text" title="Narration of this scene (read by the voice, word for word)">${esc(s.text)}</textarea>
    <div class="st-extra">
      <textarea data-k="visual" title="What Flow paints for this scene">${esc(s.visual || "")}</textarea>
      <label class="ed-check" title="Flow paints this scene without the character sheet: the backstory, the world, other people">
        <input type="checkbox" data-k="noCast"${s.noCast ? " checked" : ""}> No main character</label>
    </div>
    <button class="icon-btn" data-a="del" title="Remove this scene">${ROW_ICONS.remove || "✕"}</button>
  </div>`;
}

function skSceneHtml(s, i) {
  if (sk.scenesKind === "painted") return skPaintedSceneHtml(s, i);
  return `<div class="st-scene sk-scene" data-i="${i}">
    <span class="fidx">${i + 1}</span>
    <textarea data-k="text" title="Narration of this scene (read by the voice, word for word)">${esc(s.text)}</textarea>
    <div class="st-extra">
      <select data-k="scene" title="${esc(sk.templates[s.scene] || "")}">${skOptions(Object.keys(sk.templates), s.scene)}</select>
      <input data-k="label" placeholder="Text on screen (optional)" value="${esc(s.label || "")}">
      <div class="sk-pair">
        <select data-k="icon" title="Icon in the bubble, the chart's direction, the vehicle">${skOptions(sk.icons, s.icon, "no icon")}</select>
        <select data-k="mood">${skOptions(sk.moods, s.mood)}</select>
      </div>
      <select data-k="time"><option value="day"${s.time === "night" ? "" : " selected"}>Day</option><option value="night"${s.time === "night" ? " selected" : ""}>Night</option></select>
    </div>
    <button class="icon-btn" data-a="del" title="Remove this scene">${ROW_ICONS.remove || "✕"}</button>
  </div>`;
}

function skRenderScenes() {
  $("#skScenes").innerHTML = sk.scenes.length ? sk.scenes.map(skSceneHtml).join("")
    : emptyHtml("No scenes yet", "Write the narration above and press “Split into scenes”. You can change every scene before rendering.");
}

function skReadScene(row) {
  const s = sk.scenes[Number(row.dataset.i)];
  const v = (k) => row.querySelector(`[data-k="${k}"]`).value;
  if (sk.scenesKind === "painted") {
    Object.assign(s, { text: v("text").trim(), visual: v("visual").trim(),
      noCast: row.querySelector('[data-k="noCast"]').checked });
    return;
  }
  Object.assign(s, { text: v("text").trim(), scene: v("scene"), label: v("label").trim(), icon: v("icon"),
    mood: v("mood"), time: v("time") });
  row.querySelector('[data-k="scene"]').title = sk.templates[s.scene] || "";
}

function skRender() {
  const busy = sk.running || state.busy;
  $("#skStart").classList.toggle("hidden", sk.running);
  $("#skCancel").classList.toggle("hidden", !sk.running);
  $("#skStart").disabled = busy || !sk.scenes.length;
  $("#skPlan").disabled = busy;
  const painted = sk.pictures === "painted";
  $$("#skPictures button").forEach((b) => b.classList.toggle("on", b.dataset.v === sk.pictures));
  $$(".sk-paint").forEach((e) => { e.hidden = !painted; });
  $$(".sk-code").forEach((e) => { e.hidden = painted; });
  $("#skCharCard").hidden = !painted;
  $("#skHint").textContent = painted
    ? "Flow paints every scene (16:9) with the stick figure character on a detailed background. The video is as long as the narration — up to ~20 minutes. Change any scene's picture before rendering."
    : "Every frame is drawn with code — no AI pictures. Gemini picks a scene template for each sentence; change any of them before rendering.";
  const c = sk.characters.find((x) => x.slug === sk.character);
  $("#skCharImg").hidden = !c || !c.url;
  if (c && c.url) $("#skCharImg").src = c.url;
  $("#skCharNew").hidden = sk.character !== SK_NEW;
  $("#skCharMake").disabled = busy;
  $$("#skVoiceSource button").forEach((b) => b.classList.toggle("on", b.dataset.v === sk.voiceSource));
  $(".sk-studio").hidden = sk.voiceSource !== "studio";
  $("#skVoicePick").hidden = sk.voiceSource !== "file";
  $("#skVoiceName").textContent = sk.voiceSource === "file" ? (sk.voiceFile ? sk.voiceFile.split(/[\\/]/).pop() : "No file chosen") : "";
  $$("#skMusic button").forEach((b) => b.classList.toggle("on", b.dataset.v === sk.music));
  $("#skMusicPrompt").hidden = sk.music !== "flow";
  $("#skMusicPick").hidden = sk.music !== "file";
  $("#skMusicName").textContent = sk.music === "file" ? (sk.musicFile ? sk.musicFile.split(/[\\/]/).pop() : "No file chosen") : "";
  $$("#skPalettes button").forEach((b) => b.classList.toggle("on", b.dataset.v === sk.palette));
  $("#skDone").hidden = !sk.result || sk.running;
  $("#skShowThumb").hidden = !(sk.result && sk.result.thumbnail);
}

async function skLoad() {
  const res = await api.stick_state();
  if (!res.ok) return;
  Object.assign(sk, { palettes: res.palettes, templates: res.scenes, icons: res.icons, moods: res.moods,
    characters: res.characters || [] });
  if (!$("#skPaintStyle").options.length) {
    $("#skPaintStyle").innerHTML = (res.paintStyles || []).map((p) => `<option value="${esc(p.id)}">${esc(p.label)}</option>`).join("");
    $("#skPaintStyle").value = res.opts.paintStyle || "dark";
  }
  if (!sk.ready) {
    const o = res.opts;
    Object.assign(sk, { voiceSource: o.voiceSource, voiceFile: o.voiceFile || "", music: o.music, musicFile: o.musicFile || "",
      palette: o.palette, profile: o.profile, pictures: o.pictures || "code", character: o.character || "" });
    $("#skMotion").value = o.motion || "simple";
    $("#skCaptionPos").value = o.captionPos || "bottom";
    $("#skThumb").checked = o.thumbnail !== false;
    $("#skAgent").checked = o.flowAgent !== false;
    $("#skVoice").value = o.voice;
    $("#skVoiceStyle").value = o.voiceStyle;
    $("#skMusicPrompt").value = o.musicPrompt;
    $("#skCaptions").checked = o.captions;
    $("#skLength").value = o.length || "long";
    sk.ready = true;
  }
  $("#skPalettes").innerHTML = sk.palettes.map((p) => `<button data-v="${esc(p.id)}"><span class="sw">${
    p.colors.map((c) => `<i style="background:${c}"></i>`).join("")}</span>${esc(p.label)}</button>`).join("");
  const prof = $("#skProfile");
  const keep = prof.value || sk.profile;
  prof.innerHTML = res.chromeRoot
    ? `<option value="">Choose…</option>` + res.profiles.map((p) => `<option value="${esc(p.dir)}">${esc(p.name)}</option>`).join("")
    : `<option value="">Set the Chrome Portable folder in the Settings tab first</option>`;
  prof.value = res.profiles.some((p) => p.dir === keep) ? keep : "";
  $("#skEngine").textContent = res.gemini ? `Scenes: Gemini · ${res.gemini} key${res.gemini > 1 ? "s" : ""}`
    : "Scenes: local model (add a Gemini key in the Settings tab for better scenes)";
  skFillCharacters();
  skRenderScenes();
  skRender();
}

function skFillCharacters() {
  if (sk.character && sk.character !== SK_NEW && !sk.characters.some((c) => c.slug === sk.character)) sk.character = "";
  if (!sk.character) sk.character = sk.characters.length ? "" : SK_NEW;
  $("#skChar").innerHTML = `<option value="">Choose…</option>` +
    sk.characters.map((c) => `<option value="${esc(c.slug)}">${esc(c.name)}</option>`).join("") +
    `<option value="${SK_NEW}">+ Draw a new stick figure…</option>`;
  $("#skChar").value = sk.character;
}

const skSave = () => api.stick_save(skOpts());

/* ---------- step 1: script -> scenes ---------- */
$("#skPlan").addEventListener("click", async () => {
  const res = await api.stick_plan($("#skScript").value, skOpts());
  if (!res.ok) return toast("error", "Can't split the script", res.error);
  sk.running = true;
  skStart("Splitting the script into scenes…");
});
$("#skPictures").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (!b || b.dataset.v === sk.pictures) return;
  sk.pictures = b.dataset.v;
  if (sk.scenes.length && sk.scenesKind !== sk.pictures) {  // the other kind's scenes do not fit: split again
    sk.scenes = [];
    skRenderScenes();
  }
  skRender();
  skSave();
});
$("#skChar").addEventListener("change", () => { sk.character = $("#skChar").value; skRender(); skSave(); });
$("#skCharMake").addEventListener("click", async () => {
  const res = await api.stick_make_character($("#skCharName").value, $("#skCharLooks").value, skOpts());
  if (!res.ok) return toast("error", "Can't draw the character", res.error);
  sk.running = true;
  skStart("Drawing the stick figure in Flow…");
});
$("#skScenes").addEventListener("input", (e) => { const row = e.target.closest(".sk-scene"); if (row) skReadScene(row); });
$("#skScenes").addEventListener("change", (e) => { const row = e.target.closest(".sk-scene"); if (row) skReadScene(row); });
$("#skScenes").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-a=del]");
  if (!b) return;
  sk.scenes.splice(Number(b.closest(".sk-scene").dataset.i), 1);
  skRenderScenes();
  skRender();
});

/* ---------- settings ---------- */
$("#skVoiceSource").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (b) { sk.voiceSource = b.dataset.v; skRender(); skSave(); }
});
$("#skVoicePick").addEventListener("click", async () => {
  const res = await api.stick_pick_voice();
  if (res.ok) { sk.voiceFile = res.path; skRender(); skSave(); }
});
$("#skMusic").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (b) { sk.music = b.dataset.v; skRender(); skSave(); }
});
$("#skMusicPick").addEventListener("click", async () => {
  const res = await api.story_pick_music();
  if (res.ok) { sk.musicFile = res.path; skRender(); skSave(); }
});
$("#skPalettes").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (b) { sk.palette = b.dataset.v; skRender(); skSave(); }
});
["#skProfile", "#skVoice", "#skVoiceStyle", "#skMusicPrompt", "#skCaptions", "#skLength", "#skMotion", "#skCaptionPos", "#skThumb", "#skPaintStyle", "#skAgent"]
  .forEach((id) => $(id).addEventListener("change", skSave));

/* ---------- step 2: render ---------- */
function skStart(text) {
  sk.result = null;
  $("#skLog").textContent = "";
  $("#skStatus").textContent = text;
  $("#skFill").style.width = "0%";
  $("#skTrack").classList.add("indeterminate");
  skRender();
}
$("#skStart").addEventListener("click", async () => {
  $$("#skScenes .sk-scene").forEach(skReadScene);
  const res = await api.stick_render($("#skTitle").value, sk.scenes, skOpts());
  if (!res.ok) return toast("error", "Can't render", res.error);
  sk.running = true;
  skStart("Starting…");
});
$("#skCancel").addEventListener("click", () => api.editor_cancel());
$("#skEdit").addEventListener("click", () => sk.result && window.openQueue([{ file: sk.result.path, title: sk.result.title }]));
$("#skPost").addEventListener("click", () => sk.result && window.openPostManyDialog([{ file: sk.result.path, caption: sk.result.title }]));
$("#skShow").addEventListener("click", () => sk.result && api.reveal_file(sk.result.path));
$("#skShowThumb").addEventListener("click", () => sk.result && sk.result.thumbnail && api.reveal_file(sk.result.thumbnail));

function skFinish(text, full) {
  sk.running = false;
  $("#skTrack").classList.remove("indeterminate");
  $("#skFill").style.width = full ? "100%" : "0%";
  $("#skStatus").textContent = text;
  skRender();
}

Object.assign(handlers, {
  skProgress: (e) => {
    $("#skStatus").textContent = e.text;
    const known = typeof e.value === "number";
    $("#skTrack").classList.toggle("indeterminate", !known);
    if (known) $("#skFill").style.width = `${Math.round(e.value * 100)}%`;
  },
  skLog: (e) => {
    const log = $("#skLog");
    log.textContent += (log.textContent ? "\n" : "") + e.message;
    log.scrollTop = log.scrollHeight;
  },
  skScript: (e) => { $("#skScript").value = e.script; },
  skScenes: (e) => {
    sk.scenes = e.scenes;
    sk.scenesKind = e.kind || "code";
    skRenderScenes();
    skFinish(`${e.scenes.length} scenes — check them, then render`, true);
  },
  skCharacter: (e) => {
    sk.characters = e.characters;
    sk.character = e.slug;
    skFillCharacters();
    skFinish("Character ready", true);
    skSave();
  },
  skDone: (e) => {
    sk.result = e;
    skFinish(`Done · ${Math.round(e.duration)} s`, true);
    toast("success", "Stickman video ready", e.name, { label: "Show file", run: () => api.reveal_file(e.path) });
  },
});

/* a failed task ends with the generic "error" event, then "busy" */
const busyBeforeSk = handlers.busy;
handlers.busy = (e) => {
  busyBeforeSk(e);
  if (!e.busy && sk.running) skFinish(sk.result ? $("#skStatus").textContent : "Stopped — see the log", !!sk.result);
  skRender();
};

const skModeBefore = window.setEditorMode;
window.setEditorMode = (mode) => {
  skModeBefore(mode);
  if (mode === "stickman") skLoad();
};
skRenderScenes();
