"use strict";
/* Editor mode: News (owner edition) - a true, odd story about a real person, real pictures + meme clips (news.py).
   1. paste or open a News package (Claude writes it: the narration, title bar and shots with their files),
   2. render: AI Studio reads the narration, the shots are timed on its words and a headless Chrome draws every frame. */

const nw = { ready: false, pkg: null, running: false, music: "none", musicFile: "", result: null };

function nwOpts() {
  return {
    profile: $("#nwProfile").value, voice: $("#nwVoice").value.trim() || "NamMinh", voiceStyle: $("#nwVoiceStyle").value.trim(),
    voiceRate: $("#nwVoiceRate").value.trim() || "+20%", voicePitch: $("#nwVoicePitch").value.trim() || "-4Hz",
    music: nw.music, musicPrompt: $("#nwMusicPrompt").value.trim(), musicFile: nw.musicFile, watermark: $("#nwWatermark").value.trim(),
  };
}

function nwRenderShots() {
  const p = nw.pkg;
  $("#nwShots").innerHTML = p ? p.shots.map(([from, kind], i) => `<div class="st-scene s3-shot">
    <span class="fidx">${i + 1}</span><span class="s3-from" title="The shot starts on these words">“${esc(from)}…”</span>
    <span class="muted s3-who">${esc(kind)}</span></div>`).join("")
    : emptyHtml("No News package yet", "Ask Claude for a News package, then paste it above or open its .json file.");
}

function nwRender() {
  const busy = nw.running || state.busy;
  $("#nwStart").classList.toggle("hidden", nw.running);
  $("#nwCancel").classList.toggle("hidden", !nw.running);
  $("#nwStart").disabled = busy || !nw.pkg;
  $("#nwPkgUse").disabled = busy;
  $("#nwPkgOpen").disabled = busy;
  $$("#nwMusic button").forEach((b) => b.classList.toggle("on", b.dataset.v === nw.music));
  $("#nwMusicPrompt").hidden = nw.music !== "flow";
  $("#nwMusicPick").hidden = nw.music !== "file";
  $("#nwMusicName").textContent = nw.music === "file" ? (nw.musicFile ? nw.musicFile.split(/[\\/]/).pop() : "No file chosen") : "";
  $("#nwDone").hidden = !nw.result || nw.running;
}

async function nwLoad() {
  const res = await api.news_state();
  if (!res.ok) return;
  if (!nw.ready) {
    const o = res.opts;
    Object.assign(nw, { music: o.music, musicFile: o.musicFile || "", profile: o.profile });
    $("#nwVoice").value = o.voice;
    $("#nwVoiceStyle").value = o.voiceStyle;
    $("#nwVoiceRate").value = o.voiceRate;
    $("#nwVoicePitch").value = o.voicePitch;
    $("#nwMusicPrompt").value = o.musicPrompt;
    $("#nwWatermark").value = o.watermark || "";
    nw.ready = true;
  }
  const prof = $("#nwProfile");
  const keep = prof.value || nw.profile;
  prof.innerHTML = res.chromeRoot
    ? `<option value="">Choose…</option>` + res.profiles.map((p) => `<option value="${esc(p.dir)}">${esc(p.name)}</option>`).join("")
    : `<option value="">Set the Chrome Portable folder in the Settings tab first</option>`;
  prof.value = res.profiles.some((p) => p.dir === keep) ? keep : "";
  nwRenderShots();
  nwRender();
}

const nwSave = () => api.news_save(nwOpts());

function nwFinish(text, full) {
  nw.running = false;
  $("#nwTrack").classList.remove("indeterminate");
  $("#nwFill").style.width = full ? "100%" : "0%";
  $("#nwStatus").textContent = text;
  nwRender();
}

function nwUsePackage(res) {
  if (!res.ok) return res.cancelled || toast("error", "Can't read the News package", res.error);
  const p = res.package;
  $("#nwTitle").value = p.title;
  $("#nwScript").value = p.script;
  if (p.voice) $("#nwVoice").value = p.voice;
  if (p.voiceStyle) $("#nwVoiceStyle").value = p.voiceStyle;
  if (p.voiceRate) $("#nwVoiceRate").value = p.voiceRate;
  if (p.voicePitch) $("#nwVoicePitch").value = p.voicePitch;
  if (p.musicPrompt) $("#nwMusicPrompt").value = p.musicPrompt;
  if (p.watermark && !$("#nwWatermark").value.trim()) $("#nwWatermark").value = p.watermark;
  $("#nwPkg").value = "";
  nw.pkg = p;
  nwRenderShots();
  nwRender();
  nwSave();
  $("#nwInfo").textContent = `${p.shots.length} shots`;
  $("#nwStatus").textContent = `News package: ${p.shots.length} shots, title bar “${p.headline}” — render when ready`;
}
$("#nwPkgUse").addEventListener("click", async () => nwUsePackage(await api.news_package($("#nwPkg").value)));
$("#nwPkgOpen").addEventListener("click", async () => nwUsePackage(await api.news_open_package()));
$("#nwMusic").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (b) { nw.music = b.dataset.v; nwRender(); nwSave(); }
});
$("#nwMusicPick").addEventListener("click", async () => {
  const res = await api.story_pick_music();
  if (res.ok) { nw.musicFile = res.path; nwRender(); nwSave(); }
});
["#nwProfile", "#nwVoice", "#nwVoiceStyle", "#nwVoiceRate", "#nwVoicePitch", "#nwMusicPrompt", "#nwWatermark"].forEach((id) => $(id).addEventListener("change", nwSave));

$("#nwStart").addEventListener("click", async () => {
  const res = await api.news_render($("#nwTitle").value, $("#nwScript").value, nwOpts());
  if (!res.ok) return toast("error", "Can't render", res.error);
  nw.running = true;
  nw.result = null;
  $("#nwLog").textContent = "";
  $("#nwStatus").textContent = "Starting…";
  $("#nwFill").style.width = "0%";
  $("#nwTrack").classList.add("indeterminate");
  nwRender();
});
$("#nwCancel").addEventListener("click", () => api.editor_cancel());
$("#nwEdit").addEventListener("click", () => nw.result && window.openQueue([{ file: nw.result.path, title: nw.result.title }]));
$("#nwPost").addEventListener("click", () => nw.result && window.openPostManyDialog([{ file: nw.result.path, caption: nw.result.title }]));
$("#nwShow").addEventListener("click", () => nw.result && api.reveal_file(nw.result.path));

Object.assign(handlers, {
  nwProgress: (e) => {
    $("#nwStatus").textContent = e.text;
    const known = typeof e.value === "number";
    $("#nwTrack").classList.toggle("indeterminate", !known);
    if (known) $("#nwFill").style.width = `${Math.round(e.value * 100)}%`;
  },
  nwLog: (e) => {
    const log = $("#nwLog");
    log.textContent += (log.textContent ? "\n" : "") + e.message;
    log.scrollTop = log.scrollHeight;
  },
  nwDone: (e) => {
    nw.result = e;
    nwFinish(`Done · ${Math.round(e.duration)} s`, true);
    toast("success", "News video ready", e.name, { label: "Show file", run: () => api.reveal_file(e.path) });
  },
});

const busyBeforeNw = handlers.busy;
handlers.busy = (e) => {
  busyBeforeNw(e);
  if (!e.busy && nw.running) nwFinish(nw.result ? $("#nwStatus").textContent : "Stopped — see the log", !!nw.result);
  nwRender();
};

const nwModeBefore = window.setEditorMode;
window.setEditorMode = (mode) => {
  nwModeBefore(mode);
  if (mode === "news") nwLoad();
};
nwRenderShots();
