"use strict";
/* Editor mode: Roblox (owner edition) - blocky "In this town..." stories in a 3D town (roblox.py).
   1. paste or open a Roblox script package (Claude writes it: the narration, cast and shot list),
   2. render: AI Studio reads the narration, the shots are timed on its words and a headless Chrome draws every frame. */

const rb = { ready: false, pkg: null, running: false, music: "none", musicFile: "", lang: "en", result: null };

function rbOpts() {
  return {
    profile: $("#rbProfile").value, voice: $("#rbVoice").value.trim() || "Mako", voiceStyle: $("#rbVoiceStyle").value.trim(),
    music: rb.music, musicPrompt: $("#rbMusicPrompt").value.trim(), musicFile: rb.musicFile, captions: $("#rbCaptions").checked,
    lang: rb.lang,
  };
}

function rbRenderShots() {
  const p = rb.pkg;
  $("#rbShots").innerHTML = p ? p.shots.map(([from, kind], i) => `<div class="st-scene s3-shot">
    <span class="fidx">${i + 1}</span><span class="s3-from" title="The shot starts on these words">“${esc(from)}…”</span>
    <span class="muted s3-who">${esc(kind)}</span></div>`).join("")
    : emptyHtml("No Roblox package yet", "Ask Claude for a Roblox script package, then paste it above or open its .json file.");
}

function rbRender() {
  const busy = rb.running || state.busy;
  $("#rbStart").classList.toggle("hidden", rb.running);
  $("#rbCancel").classList.toggle("hidden", !rb.running);
  $("#rbStart").disabled = busy || !rb.pkg;
  $("#rbPkgUse").disabled = busy;
  $("#rbPkgOpen").disabled = busy;
  $$("#rbMusic button").forEach((b) => b.classList.toggle("on", b.dataset.v === rb.music));
  $("#rbMusicPrompt").hidden = rb.music !== "flow";
  $("#rbMusicPick").hidden = rb.music !== "file";
  $("#rbMusicName").textContent = rb.music === "file" ? (rb.musicFile ? rb.musicFile.split(/[\\/]/).pop() : "No file chosen") : "";
  $("#rbDone").hidden = !rb.result || rb.running;
}

async function rbLoad() {
  const res = await api.rbx_state();
  if (!res.ok) return;
  if (!rb.ready) {
    const o = res.opts;
    Object.assign(rb, { music: o.music, musicFile: o.musicFile || "", profile: o.profile, lang: o.lang === "ja" ? "ja" : "en" });
    $("#rbVoice").value = o.voice;
    $("#rbVoiceStyle").value = o.voiceStyle;
    $("#rbMusicPrompt").value = o.musicPrompt;
    $("#rbCaptions").checked = o.captions !== false;
    rb.ready = true;
  }
  const prof = $("#rbProfile");
  const keep = prof.value || rb.profile;
  prof.innerHTML = res.chromeRoot
    ? `<option value="">Choose…</option>` + res.profiles.map((p) => `<option value="${esc(p.dir)}">${esc(p.name)}</option>`).join("")
    : `<option value="">Set the Chrome Portable folder in the Settings tab first</option>`;
  prof.value = res.profiles.some((p) => p.dir === keep) ? keep : "";
  rbRenderShots();
  rbRender();
}

const rbSave = () => api.rbx_save(rbOpts());

function rbFinish(text, full) {
  rb.running = false;
  $("#rbTrack").classList.remove("indeterminate");
  $("#rbFill").style.width = full ? "100%" : "0%";
  $("#rbStatus").textContent = text;
  rbRender();
}

function rbUsePackage(res) {
  if (!res.ok) return res.cancelled || toast("error", "Can't read the Roblox package", res.error);
  const p = res.package;
  $("#rbTitle").value = p.title;
  $("#rbScript").value = p.script;
  if (p.voice) $("#rbVoice").value = p.voice;
  if (p.voiceStyle) $("#rbVoiceStyle").value = p.voiceStyle;
  if (p.musicPrompt) $("#rbMusicPrompt").value = p.musicPrompt;
  if (p.lang) rb.lang = p.lang;
  $("#rbPkg").value = "";
  rb.pkg = p;
  rbRenderShots();
  rbRender();
  rbSave();
  $("#rbInfo").textContent = `${p.shots.length} shots`;
  $("#rbStatus").textContent = `Roblox package: ${p.shots.length} shots, ${p.cast.length} people, ${p.time} — render when ready`;
}
$("#rbPkgUse").addEventListener("click", async () => rbUsePackage(await api.rbx_package($("#rbPkg").value)));
$("#rbPkgOpen").addEventListener("click", async () => rbUsePackage(await api.rbx_open_package()));
$("#rbMusic").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (b) { rb.music = b.dataset.v; rbRender(); rbSave(); }
});
$("#rbMusicPick").addEventListener("click", async () => {
  const res = await api.story_pick_music();
  if (res.ok) { rb.musicFile = res.path; rbRender(); rbSave(); }
});
["#rbProfile", "#rbVoice", "#rbVoiceStyle", "#rbMusicPrompt", "#rbCaptions"].forEach((id) => $(id).addEventListener("change", rbSave));

$("#rbStart").addEventListener("click", async () => {
  const res = await api.rbx_render($("#rbTitle").value, $("#rbScript").value, rbOpts());
  if (!res.ok) return toast("error", "Can't render", res.error);
  rb.running = true;
  rb.result = null;
  $("#rbLog").textContent = "";
  $("#rbStatus").textContent = "Starting…";
  $("#rbFill").style.width = "0%";
  $("#rbTrack").classList.add("indeterminate");
  rbRender();
});
$("#rbCancel").addEventListener("click", () => api.editor_cancel());
$("#rbEdit").addEventListener("click", () => rb.result && window.openQueue([{ file: rb.result.path, title: rb.result.title }]));
$("#rbPost").addEventListener("click", () => rb.result && window.openPostManyDialog([{ file: rb.result.path, caption: rb.result.title }]));
$("#rbShow").addEventListener("click", () => rb.result && api.reveal_file(rb.result.path));

Object.assign(handlers, {
  rbProgress: (e) => {
    $("#rbStatus").textContent = e.text;
    const known = typeof e.value === "number";
    $("#rbTrack").classList.toggle("indeterminate", !known);
    if (known) $("#rbFill").style.width = `${Math.round(e.value * 100)}%`;
  },
  rbLog: (e) => {
    const log = $("#rbLog");
    log.textContent += (log.textContent ? "\n" : "") + e.message;
    log.scrollTop = log.scrollHeight;
  },
  rbDone: (e) => {
    rb.result = e;
    rbFinish(`Done · ${Math.round(e.duration)} s`, true);
    toast("success", "Roblox video ready", e.name, { label: "Show file", run: () => api.reveal_file(e.path) });
  },
});

const busyBeforeRb = handlers.busy;
handlers.busy = (e) => {
  busyBeforeRb(e);
  if (!e.busy && rb.running) rbFinish(rb.result ? $("#rbStatus").textContent : "Stopped — see the log", !!rb.result);
  rbRender();
};

const rbModeBefore = window.setEditorMode;
window.setEditorMode = (mode) => {
  rbModeBefore(mode);
  if (mode === "roblox") rbLoad();
};
rbRenderShots();
