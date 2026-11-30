"use strict";
/* Editor mode: 2D-3D (owner edition) - 2D cartoon people in 3D places, the camera always moving (three.js):
   1. Gemini turns the narration into a storyboard (people, places, shots - each shot starts on its words),
   2. render: AI Studio reads the narration, the shots are timed on its words, a headless Chrome draws the frames. */

const s3 = { ready: false, board: null, running: false, music: "none", musicFile: "", views: [], sets: {}, result: null };

function s3Opts() {
  return {
    profile: $("#s3Profile").value, voice: $("#s3Voice").value.trim() || "Mako", voiceStyle: $("#s3VoiceStyle").value.trim(),
    music: s3.music, musicPrompt: $("#s3MusicPrompt").value.trim(), musicFile: s3.musicFile, captions: $("#s3Captions").checked,
  };
}

function s3ShotHtml(sh, i) {
  const set = (s3.board.sets.find((x) => x.id === sh.set) || {});
  const who = [...(sh.actors || []).map((a) => `${a.who} (${a.pose}, ${a.face})`),
    ...(sh.items || []).map((it) => `object ${it.id}`)].join(" · ") || "nobody";
  if (s3.board.manual) return `<div class="st-scene s3-shot s3-manual" data-i="${i}">
    <span class="fidx">${i + 1}</span>
    <input data-k="from" title="The shot starts on these words of the narration" value="${esc(sh.from)}">
    <span class="muted s3-who" title="Hand-made shot: its camera and staging come from the package">${esc(sh.set)} · ${esc(who)}${sh.talk ? ` · ${esc(sh.talk)} talks` : ""}</span>
  </div>`;
  return `<div class="st-scene s3-shot" data-i="${i}">
    <span class="fidx">${i + 1}</span>
    <input data-k="from" title="The shot starts on these words of the narration" value="${esc(sh.from)}">
    <select data-k="set" title="The place">${s3.board.sets.map((x) => `<option value="${esc(x.id)}"${x.id === sh.set ? " selected" : ""}>${esc(x.id)} · ${esc(x.type)} · ${esc(x.time)}</option>`).join("")}</select>
    <select data-k="view" title="The kind of shot">${s3.views.map((v) => `<option${v === sh.view ? " selected" : ""}>${v}</option>`).join("")}</select>
    <span class="muted s3-who" title="${esc(set.type || "")}">${esc(who)}${sh.talk ? ` · ${esc(sh.talk)} talks` : ""}</span>
  </div>`;
}

function s3ItemHtml([id, it]) {
  return `<div class="st-scene s3-item" data-id="${esc(id)}">
    <span class="fidx" title="An object of the story: Gemini builds it in 3D">obj</span>
    <b class="s3-item-id">${esc(id)}</b>
    <textarea data-k="look" title="The object and its parts, in the state the story needs (Gemini builds it in 3D)">${esc(it.look)}</textarea>
  </div>`;
}

function s3RenderShots() {
  const items = Object.entries((s3.board && s3.board.items) || {});
  $("#s3Shots").innerHTML = s3.board && s3.board.shots.length ? items.map(s3ItemHtml).join("") + s3.board.shots.map(s3ShotHtml).join("")
    : emptyHtml("No storyboard yet", "Write the narration above and press “Make the storyboard”. You can change where each shot starts, its place and its kind.");
}

function s3ReadShot(row) {
  const sh = s3.board.shots[Number(row.dataset.i)];
  const v = (k) => row.querySelector(`[data-k="${k}"]`).value;
  if (s3.board.manual) { sh.from = v("from").trim(); return; }
  Object.assign(sh, { from: v("from").trim(), set: v("set"), view: v("view") });
}

function s3Render() {
  const busy = s3.running || state.busy;
  $("#s3Start").classList.toggle("hidden", s3.running);
  $("#s3Cancel").classList.toggle("hidden", !s3.running);
  $("#s3Start").disabled = busy || !(s3.board && s3.board.shots.length);
  $("#s3Plan").disabled = busy;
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
  s3.views = res.views; s3.sets = res.sets;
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
  $("#s3Engine").textContent = res.gemini ? `Storyboard: Gemini · ${res.gemini} key${res.gemini > 1 ? "s" : ""}` : "Add a Gemini key in the Settings tab";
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

$("#s3Plan").addEventListener("click", async () => {
  const res = await api.s3d_plan($("#s3Script").value, s3Opts());
  if (!res.ok) return toast("error", "Can't make the storyboard", res.error);
  s3.running = true;
  s3Start("Gemini is making the storyboard…");
});
function s3UsePackage(res) {
  if (!res.ok) return res.cancelled || toast("error", "Can't read the script package", res.error);
  const p = res.package;
  $("#s3Title").value = p.title;
  $("#s3Script").value = p.script;
  if (p.voice) $("#s3Voice").value = p.voice;
  if (p.voiceStyle) $("#s3VoiceStyle").value = p.voiceStyle;
  if (p.musicPrompt) $("#s3MusicPrompt").value = p.musicPrompt;
  $("#s3Pkg").value = "";
  s3.board = p.board;
  s3RenderShots();
  s3Render();
  s3Save();
  $("#s3Status").textContent = `Script package: ${p.board.shots.length} hand-made shots — render when ready`;
}
$("#s3PkgUse").addEventListener("click", async () => s3UsePackage(await api.s3d_package($("#s3Pkg").value)));
$("#s3PkgOpen").addEventListener("click", async () => s3UsePackage(await api.s3d_open_package()));
$("#s3Shots").addEventListener("change", (e) => { const row = e.target.closest(".s3-shot"); if (row) s3ReadShot(row); });
$("#s3Shots").addEventListener("input", (e) => {
  const row = e.target.closest(".s3-item");
  if (row && s3.board.items[row.dataset.id]) s3.board.items[row.dataset.id].look = e.target.value.trim();
});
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
  $$("#s3Shots .s3-shot").forEach(s3ReadShot);
  const res = await api.s3d_render($("#s3Title").value, $("#s3Script").value, s3.board, s3Opts());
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
  s3Plan: (e) => {
    s3.board = e.board;
    s3RenderShots();
    s3Finish(`${e.board.shots.length} shots — check them, then render`, true);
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
