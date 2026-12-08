"use strict";
/* Editor mode: 3D (owner edition) - Toon3D videos: flat cartoon people in a 3D toon world (toon3d.py).
   1. paste or open a 3D script package (Claude makes it: the narration and the story's 3D page),
   2. render: AI Studio reads the narration, the shots are timed on its words and a headless Chrome draws every frame. */

const t3 = { ready: false, pkg: null, running: false, music: "none", musicFile: "", lang: "en", result: null };

function t3Opts() {
  return {
    profile: $("#t3Profile").value, voice: $("#t3Voice").value.trim() || "Mako", voiceStyle: $("#t3VoiceStyle").value.trim(),
    music: t3.music, musicPrompt: $("#t3MusicPrompt").value.trim(), musicFile: t3.musicFile, captions: $("#t3Captions").checked,
    lang: t3.lang,
  };
}

function t3RenderShots() {
  const p = t3.pkg;
  $("#t3Shots").innerHTML = p ? p.shots.map(([from, kind], i) => `<div class="st-scene s3-shot">
    <span class="fidx">${i + 1}</span><span class="s3-from" title="The shot starts on these words">“${esc(from)}…”</span>
    <span class="muted s3-who">${esc(kind)}</span></div>`).join("")
    : emptyHtml("No 3D package yet", "Ask Claude for a 3D script package, then paste it above or open its .json file.");
}

function t3Render() {
  const busy = t3.running || state.busy;
  $("#t3Start").classList.toggle("hidden", t3.running);
  $("#t3Cancel").classList.toggle("hidden", !t3.running);
  $("#t3Start").disabled = busy || !t3.pkg;
  $("#t3PkgUse").disabled = busy;
  $("#t3PkgOpen").disabled = busy;
  $$("#t3Music button").forEach((b) => b.classList.toggle("on", b.dataset.v === t3.music));
  $("#t3MusicPrompt").hidden = t3.music !== "flow";
  $("#t3MusicPick").hidden = t3.music !== "file";
  $("#t3MusicName").textContent = t3.music === "file" ? (t3.musicFile ? t3.musicFile.split(/[\\/]/).pop() : "No file chosen") : "";
  $("#t3Done").hidden = !t3.result || t3.running;
}

async function t3Load() {
  const res = await api.t3d_state();
  if (!res.ok) return;
  if (!t3.ready) {
    const o = res.opts;
    Object.assign(t3, { music: o.music, musicFile: o.musicFile || "", profile: o.profile, lang: o.lang === "ja" ? "ja" : "en" });
    $("#t3Voice").value = o.voice;
    $("#t3VoiceStyle").value = o.voiceStyle;
    $("#t3MusicPrompt").value = o.musicPrompt;
    $("#t3Captions").checked = o.captions !== false;
    t3.ready = true;
  }
  const prof = $("#t3Profile");
  const keep = prof.value || t3.profile;
  prof.innerHTML = res.chromeRoot
    ? `<option value="">Choose…</option>` + res.profiles.map((p) => `<option value="${esc(p.dir)}">${esc(p.name)}</option>`).join("")
    : `<option value="">Set the Chrome Portable folder in the Settings tab first</option>`;
  prof.value = res.profiles.some((p) => p.dir === keep) ? keep : "";
  t3RenderShots();
  t3Render();
}

const t3Save = () => api.t3d_save(t3Opts());

function t3Finish(text, full) {
  t3.running = false;
  $("#t3Track").classList.remove("indeterminate");
  $("#t3Fill").style.width = full ? "100%" : "0%";
  $("#t3Status").textContent = text;
  t3Render();
}

function t3UsePackage(res) {
  if (!res.ok) return res.cancelled || toast("error", "Can't read the 3D package", res.error);
  const p = res.package;
  $("#t3Title").value = p.title;
  $("#t3Script").value = p.script;
  if (p.voice) $("#t3Voice").value = p.voice;
  if (p.voiceStyle) $("#t3VoiceStyle").value = p.voiceStyle;
  if (p.musicPrompt) $("#t3MusicPrompt").value = p.musicPrompt;
  if (p.lang) t3.lang = p.lang;
  $("#t3Pkg").value = "";
  t3.pkg = p;
  t3RenderShots();
  t3Render();
  t3Save();
  $("#t3Info").textContent = `${p.shots.length} shots`;
  $("#t3Status").textContent = `3D package: ${p.shots.length} shots — render when ready`;
}
$("#t3PkgUse").addEventListener("click", async () => t3UsePackage(await api.t3d_package($("#t3Pkg").value)));
$("#t3PkgOpen").addEventListener("click", async () => t3UsePackage(await api.t3d_open_package()));
$("#t3Music").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (b) { t3.music = b.dataset.v; t3Render(); t3Save(); }
});
$("#t3MusicPick").addEventListener("click", async () => {
  const res = await api.story_pick_music();
  if (res.ok) { t3.musicFile = res.path; t3Render(); t3Save(); }
});
["#t3Profile", "#t3Voice", "#t3VoiceStyle", "#t3MusicPrompt", "#t3Captions"].forEach((id) => $(id).addEventListener("change", t3Save));

$("#t3Start").addEventListener("click", async () => {
  const res = await api.t3d_render($("#t3Title").value, $("#t3Script").value, t3Opts());
  if (!res.ok) return toast("error", "Can't render", res.error);
  t3.running = true;
  t3.result = null;
  $("#t3Log").textContent = "";
  $("#t3Status").textContent = "Starting…";
  $("#t3Fill").style.width = "0%";
  $("#t3Track").classList.add("indeterminate");
  t3Render();
});
$("#t3Cancel").addEventListener("click", () => api.editor_cancel());
$("#t3Edit").addEventListener("click", () => t3.result && window.openQueue([{ file: t3.result.path, title: t3.result.title }]));
$("#t3Post").addEventListener("click", () => t3.result && window.openPostManyDialog([{ file: t3.result.path, caption: t3.result.title }]));
$("#t3Show").addEventListener("click", () => t3.result && api.reveal_file(t3.result.path));

Object.assign(handlers, {
  t3Progress: (e) => {
    $("#t3Status").textContent = e.text;
    const known = typeof e.value === "number";
    $("#t3Track").classList.toggle("indeterminate", !known);
    if (known) $("#t3Fill").style.width = `${Math.round(e.value * 100)}%`;
  },
  t3Log: (e) => {
    const log = $("#t3Log");
    log.textContent += (log.textContent ? "\n" : "") + e.message;
    log.scrollTop = log.scrollHeight;
  },
  t3Done: (e) => {
    t3.result = e;
    t3Finish(`Done · ${Math.round(e.duration)} s`, true);
    toast("success", "3D video ready", e.name, { label: "Show file", run: () => api.reveal_file(e.path) });
  },
});

const busyBeforeT3 = handlers.busy;
handlers.busy = (e) => {
  busyBeforeT3(e);
  if (!e.busy && t3.running) t3Finish(t3.result ? $("#t3Status").textContent : "Stopped — see the log", !!t3.result);
  t3Render();
};

const t3ModeBefore = window.setEditorMode;
window.setEditorMode = (mode) => {
  t3ModeBefore(mode);
  if (mode === "t3d") t3Load();
};
t3RenderShots();
