"use strict";
/* Editor mode: 2D-3D (owner edition) - WhatIf videos: flat cut-out cartoons drawn in SVG, a few shots in Blender.
   1. paste or open a script package (Claude writes it in chat: the narration, the scenes, the shots),
   2. render: AI Studio reads the narration, the shots are timed on its words, Blender renders the 3D shots and a
      headless Chrome draws every frame. */

const s3 = { ready: false, pkg: null, running: false, music: "none", musicFile: "", result: null };

function s3Opts() {
  return {
    profile: $("#s3Profile").value, voice: $("#s3Voice").value.trim() || "Mako", voiceStyle: $("#s3VoiceStyle").value.trim(),
    music: s3.music, musicPrompt: $("#s3MusicPrompt").value.trim(), musicFile: s3.musicFile, captions: $("#s3Captions").checked,
  };
}

function s3RenderShots() {
  const p = s3.pkg;
  $("#s3Shots").innerHTML = p ? p.shots.map(([from, scene], i) => `<div class="st-scene s3-shot">
    <span class="fidx">${i + 1}</span><span class="s3-from" title="The shot starts on these words">“${esc(from)}…”</span>
    <span class="muted s3-who">${esc(scene)}${p.blender[scene] ? " · 3D (Blender)" : ""}</span></div>`).join("")
    : emptyHtml("No script package yet", "Ask Claude for a WhatIf script package, then paste it above or open its .json file.");
}

function s3Render() {
  const busy = s3.running || state.busy;
  $("#s3Start").classList.toggle("hidden", s3.running);
  $("#s3Cancel").classList.toggle("hidden", !s3.running);
  $("#s3Start").disabled = busy || !s3.pkg;
  $("#s3PkgUse").disabled = busy;
  $("#s3PkgOpen").disabled = busy;
  $$("#s3Music button").forEach((b) => b.classList.toggle("on", b.dataset.v === s3.music));
  $("#s3MusicPrompt").hidden = s3.music !== "flow";
  $("#s3MusicPick").hidden = s3.music !== "file";
  $("#s3MusicName").textContent = s3.music === "file" ? (s3.musicFile ? s3.musicFile.split(/[\\/]/).pop() : "No file chosen") : "";
  $("#s3Done").hidden = !s3.result || s3.running;
}

async function s3Load() {
  const res = await api.s3d_state();
  if (!res.ok) return;
  if (!s3.ready) {
    const o = res.opts;
    Object.assign(s3, { music: o.music, musicFile: o.musicFile || "", profile: o.profile });
    $("#s3Voice").value = o.voice;
    $("#s3VoiceStyle").value = o.voiceStyle;
    $("#s3MusicPrompt").value = o.musicPrompt;
    $("#s3Captions").checked = o.captions !== false;
    s3.ready = true;
  }
  const prof = $("#s3Profile");
  const keep = prof.value || s3.profile;
  prof.innerHTML = res.chromeRoot
    ? `<option value="">Choose…</option>` + res.profiles.map((p) => `<option value="${esc(p.dir)}">${esc(p.name)}</option>`).join("")
    : `<option value="">Set the Chrome Portable folder in the Settings tab first</option>`;
  prof.value = res.profiles.some((p) => p.dir === keep) ? keep : "";
  $("#s3Engine").textContent = res.blender ? "3D shots: Blender found" : "Blender not found: packages with 3D shots can't render";
  s3RenderShots();
  s3Render();
}

const s3Save = () => api.s3d_save(s3Opts());

function s3Start(text) {
  s3.result = null;
  $("#s3Log").textContent = "";
  $("#s3Status").textContent = text;
  $("#s3Fill").style.width = "0%";
  $("#s3Track").classList.add("indeterminate");
  s3Render();
}

function s3Finish(text, full) {
  s3.running = false;
  $("#s3Track").classList.remove("indeterminate");
  $("#s3Fill").style.width = full ? "100%" : "0%";
  $("#s3Status").textContent = text;
  s3Render();
}

function s3UsePackage(res) {
  if (!res.ok) return res.cancelled || toast("error", "Can't read the script package", res.error);
  const p = res.package;
  $("#s3Title").value = p.title;
  $("#s3Script").value = p.script;
  if (p.voice) $("#s3Voice").value = p.voice;
  if (p.voiceStyle) $("#s3VoiceStyle").value = p.voiceStyle;
  if (p.musicPrompt) $("#s3MusicPrompt").value = p.musicPrompt;
  $("#s3Pkg").value = "";
  s3.pkg = p;
  s3RenderShots();
  s3Render();
  s3Save();
  const n3 = p.shots.filter(([, sc]) => p.blender[sc]).length;
  // Blender shots are Python scripts that run on this computer: say so, once per package
  if (Object.keys(p.blender).length && !confirm(`This package has ${Object.keys(p.blender).length} Blender shot(s): Python scripts that run on this computer when you render.\n\nOnly use packages you made with Claude or otherwise trust. Load it?`)) {
    s3.pkg = null; s3RenderShots(); s3Render(); return;
  }
  $("#s3Status").textContent = `Script package: ${p.shots.length} shots${n3 ? ` (${n3} in Blender)` : ""} — render when ready`;
}
$("#s3PkgUse").addEventListener("click", async () => s3UsePackage(await api.s3d_package($("#s3Pkg").value)));
$("#s3PkgOpen").addEventListener("click", async () => s3UsePackage(await api.s3d_open_package()));
$("#s3Music").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (b) { s3.music = b.dataset.v; s3Render(); s3Save(); }
});
$("#s3MusicPick").addEventListener("click", async () => {
  const res = await api.story_pick_music();
  if (res.ok) { s3.musicFile = res.path; s3Render(); s3Save(); }
});
["#s3Profile", "#s3Voice", "#s3VoiceStyle", "#s3MusicPrompt", "#s3Captions"].forEach((id) => $(id).addEventListener("change", s3Save));

$("#s3Start").addEventListener("click", async () => {
  const res = await api.s3d_render($("#s3Title").value, $("#s3Script").value, s3.pkg, s3Opts());
  if (!res.ok) return toast("error", "Can't render", res.error);
  s3.running = true;
  s3Start("Starting…");
});
$("#s3Cancel").addEventListener("click", () => api.editor_cancel());
$("#s3Edit").addEventListener("click", () => s3.result && window.openQueue([{ file: s3.result.path, title: s3.result.title }]));
$("#s3Post").addEventListener("click", () => s3.result && window.openPostManyDialog([{ file: s3.result.path, caption: s3.result.title }]));
$("#s3Show").addEventListener("click", () => s3.result && api.reveal_file(s3.result.path));

Object.assign(handlers, {
  s3Progress: (e) => {
    $("#s3Status").textContent = e.text;
    const known = typeof e.value === "number";
    $("#s3Track").classList.toggle("indeterminate", !known);
    if (known) $("#s3Fill").style.width = `${Math.round(e.value * 100)}%`;
  },
  s3Log: (e) => {
    const log = $("#s3Log");
    log.textContent += (log.textContent ? "\n" : "") + e.message;
    log.scrollTop = log.scrollHeight;
  },
  s3Done: (e) => {
    s3.result = e;
    s3Finish(`Done · ${Math.round(e.duration)} s`, true);
    toast("success", "2D-3D video ready", e.name, { label: "Show file", run: () => api.reveal_file(e.path) });
  },
});

const busyBeforeS3 = handlers.busy;
handlers.busy = (e) => {
  busyBeforeS3(e);
  if (!e.busy && s3.running) s3Finish(s3.result ? $("#s3Status").textContent : "Stopped — see the log", !!s3.result);
  s3Render();
};

const s3ModeBefore = window.setEditorMode;
window.setEditorMode = (mode) => {
  s3ModeBefore(mode);
  if (mode === "s3d") s3Load();
};
s3RenderShots();
