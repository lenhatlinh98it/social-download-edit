"use strict";
/* Editor mode: Military (owner edition) - documentary videos from public-domain US government films (military.py).
   1. the script (narration with [tags]) -> Plan: Edge reads it, the shots are cut on the sentences and each gets
      a moment of an archive.org film, shown here to check and change,
   2. Render: the footage is fetched, graded (old film look) and a headless Chrome draws the texts. */

const ml = { ready: false, project: null, running: false, music: "none", musicFile: "", result: null, busyShot: -1 };

function mlOpts() {
  return {
    voice: $("#mlVoice").value, rate: $("#mlRate").value.trim() || "+0%", pitch: $("#mlPitch").value.trim() || "+0Hz",
    music: ml.music, musicFile: ml.musicFile, musicVolume: parseFloat($("#mlVolume").value) || 0.12,
    bw: $("#mlBw").checked, look: $("#mlLook").checked, subs: $("#mlSubs").checked, watermark: $("#mlWatermark").value.trim(),
  };
}

const mlTime = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

function mlPicHtml(p) {
  if (!p) return `<div class="ml-pic none"></div>`;
  return `<div class="ml-pic" title="${esc(p.label)}"><img src="${p.thumb}" alt=""></div>`;
}

function mlShotHtml(s) {
  const busy = ml.busyShot === s.i;
  const pick = (p, which) => `<div class="ml-src">${p ? (p.url ? `<a href="#" data-url="${esc(p.url)}">${esc(p.label)}</a>` : esc(p.label)) : "—"}</div>
    <div class="ml-row"><button class="btn ghost sm" data-act="another" data-which="${which}" ${busy ? "disabled" : ""}>Another</button>
    <button class="btn ghost sm" data-act="file" data-which="${which}" ${busy ? "disabled" : ""}>My file</button></div>`;
  return `<div class="ml-shot" data-i="${s.i}">
    <span class="fidx">${s.i + 1}</span>
    <div class="ml-pics">${mlPicHtml(s.pick)}${s.split ? mlPicHtml(s.pick2) : ""}</div>
    <div class="ml-body">
      <span class="ml-time">${mlTime(s.t0)} – ${mlTime(s.t1)} · ${(s.t1 - s.t0).toFixed(1)} s</span>
      ${s.split ? `<span class="ml-split">SPLIT: ${esc(s.split.filter(Boolean).join(" · "))}</span>` : ""}
      <span class="ml-text">${esc(s.text)}</span>
      ${pick(s.pick, "pick")}
      ${s.split ? pick(s.pick2, "pick2") : ""}
      <div class="ml-row"><input value="${esc(s.query)}" spellcheck="false" title="Search archive.org (comma = alternatives)">
        <button class="btn ghost sm" data-act="search" ${busy ? "disabled" : ""}>${busy ? "Searching…" : "Search"}</button></div>
    </div></div>`;
}

function mlRenderShots() {
  const p = ml.project;
  $("#mlShots").innerHTML = p && p.shots.length ? p.shots.map(mlShotHtml).join("")
    : emptyHtml("No plan yet", "Write or paste the script with its [tags], give it a title, then press 1 · Plan.");
}

function mlRender() {
  const busy = ml.running || state.busy;
  $("#mlStart").classList.toggle("hidden", ml.running);
  $("#mlCancel").classList.toggle("hidden", !ml.running);
  $("#mlStart").disabled = busy || !ml.project;
  $("#mlPlan").disabled = busy;
  $$("#mlMusic button").forEach((b) => b.classList.toggle("on", b.dataset.v === ml.music));
  $("#mlMusicPick").hidden = ml.music !== "file";
  $("#mlVolBox").hidden = ml.music !== "file";
  $("#mlMusicName").textContent = ml.music === "file" ? (ml.musicFile ? ml.musicFile.split(/[\\/]/).pop() : "No file chosen") : "";
  $("#mlDone").hidden = !ml.result || ml.running;
}

function mlProjects(list) {
  $("#mlProjects").innerHTML = `<option value="">Open a project…</option>`
    + list.map((p) => `<option value="${esc(p.folder)}">${esc(p.title)}</option>`).join("");
}

function mlShow(project) {
  ml.project = project;
  if (project) {
    $("#mlTitle").value = project.title;
    $("#mlScript").value = project.script;
    if (project.video) ml.result = { path: project.video, title: project.title };
  }
  mlRenderShots();
  mlRender();
}

async function mlLoad() {
  const res = await api.mil_state();
  if (!res.ok) return;
  mlProjects(res.projects);
  if (!ml.ready) {
    const o = res.opts;
    $("#mlVoice").innerHTML = res.voices.map((v) => `<option>${esc(v)}</option>`).join("");
    $("#mlVoice").value = res.voices.includes(o.voice) ? o.voice : res.voices[0];
    $("#mlRate").value = o.rate;
    $("#mlPitch").value = o.pitch;
    $("#mlVolume").value = o.musicVolume;
    $("#mlBw").checked = o.bw;
    $("#mlLook").checked = o.look;
    $("#mlSubs").checked = o.subs;
    $("#mlWatermark").value = o.watermark || "";
    Object.assign(ml, { music: o.music, musicFile: o.musicFile || "" });
    ml.ready = true;
    mlShow(res.project);
  }
  mlRender();
}

const mlSave = () => api.mil_save(mlOpts());

function mlFinish(text, full) {
  ml.running = false;
  $("#mlTrack").classList.remove("indeterminate");
  $("#mlFill").style.width = full ? "100%" : "0%";
  $("#mlStatus").textContent = text;
  mlRender();
}

function mlStartTask(text) {
  ml.running = true;
  ml.finished = false;
  $("#mlLog").textContent = "";
  $("#mlStatus").textContent = text;
  $("#mlFill").style.width = "0%";
  $("#mlTrack").classList.add("indeterminate");
  mlRender();
}

$("#mlProjects").addEventListener("change", async (e) => {
  if (!e.target.value) return;
  const res = await api.mil_open(e.target.value);
  e.target.value = "";
  if (!res.ok) return toast("error", "Can't open the project", res.error);
  ml.result = null;
  mlShow(res.project);
});
$("#mlPrompt").addEventListener("click", async () => {
  const res = await api.mil_script_prompt($("#mlTopic").value, 450);
  if (!res.ok) return toast("error", "No prompt", res.error);
  await navigator.clipboard.writeText(res.prompt);
  toast("success", "Script prompt copied", "Paste it into Gemini / ChatGPT, then paste the answer in the script box.");
});
$("#mlPlan").addEventListener("click", async () => {
  const res = await api.mil_plan($("#mlTitle").value, $("#mlScript").value, mlOpts());
  if (!res.ok) return toast("error", "Can't plan", res.error);
  ml.result = null;
  mlStartTask("Planning…");
});
$("#mlShots").addEventListener("click", async (e) => {
  const link = e.target.closest("a[data-url]");
  if (link) { e.preventDefault(); api.open_url(link.dataset.url); return; }
  const b = e.target.closest("button[data-act]");
  if (!b || !ml.project) return;
  const row = b.closest(".ml-shot");
  const i = +row.dataset.i;
  const which = b.dataset.which || "pick";
  let res;
  ml.busyShot = i;
  row.outerHTML = mlShotHtml(ml.project.shots[i]);
  try {
    if (b.dataset.act === "another") res = await api.mil_another(ml.project.folder, i, which, null);
    else if (b.dataset.act === "search") res = await api.mil_another(ml.project.folder, i, "pick", row.querySelector("input").value);
    else res = await api.mil_file(ml.project.folder, i, which);
  } finally {
    ml.busyShot = -1;
  }
  if (res.ok) ml.project.shots[i] = res.shot;
  else if (!res.cancelled) toast("error", "Can't change the shot", res.error);
  const now = $(`#mlShots .ml-shot[data-i="${i}"]`);
  if (now) now.outerHTML = mlShotHtml(ml.project.shots[i]);
});
$("#mlShots").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && e.target.matches(".ml-row input")) e.target.closest(".ml-row").querySelector("button").click();
});
$("#mlMusic").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-v]");
  if (b) { ml.music = b.dataset.v; mlRender(); mlSave(); }
});
$("#mlMusicPick").addEventListener("click", async () => {
  const res = await api.story_pick_music();
  if (res.ok) { ml.musicFile = res.path; mlRender(); mlSave(); }
});
["#mlVoice", "#mlRate", "#mlPitch", "#mlVolume", "#mlBw", "#mlLook", "#mlSubs", "#mlWatermark"].forEach((id) => $(id).addEventListener("change", mlSave));

$("#mlStart").addEventListener("click", async () => {
  const res = await api.mil_render(ml.project.folder, mlOpts());
  if (!res.ok) return toast("error", "Can't render", res.error);
  ml.result = null;
  mlStartTask("Starting…");
});
$("#mlCancel").addEventListener("click", () => api.editor_cancel());
$("#mlEdit").addEventListener("click", () => ml.result && window.openQueue([{ file: ml.result.path, title: ml.result.title }]));
$("#mlShow").addEventListener("click", () => ml.result && api.reveal_file(ml.result.path));

Object.assign(handlers, {
  mlProgress: (e) => {
    $("#mlStatus").textContent = e.text;
    const known = typeof e.value === "number";
    $("#mlTrack").classList.toggle("indeterminate", !known);
    if (known) $("#mlFill").style.width = `${Math.round(e.value * 100)}%`;
  },
  mlLog: (e) => {
    const log = $("#mlLog");
    log.textContent += (log.textContent ? "\n" : "") + e.message;
    log.scrollTop = log.scrollHeight;
  },
  mlPlan: (e) => {
    ml.finished = true;
    mlShow(e.project);
    const total = e.project.shots.length ? e.project.shots[e.project.shots.length - 1].t1 : 0;
    mlFinish(`Plan ready · ${e.project.shots.length} shots · ${mlTime(total)} — check the footage, then render`, true);
    api.mil_state().then((r) => r.ok && mlProjects(r.projects));
  },
  mlDone: (e) => {
    ml.finished = true;
    ml.result = e;
    mlFinish(`Done · ${mlTime(e.duration)}`, true);
    toast("success", "Military video ready", e.name, { label: "Show file", run: () => api.reveal_file(e.path) });
  },
});

const busyBeforeMl = handlers.busy;
handlers.busy = (e) => {
  busyBeforeMl(e);
  if (!e.busy && ml.running) mlFinish(ml.finished ? $("#mlStatus").textContent : "Stopped — see the log", ml.finished);
  mlRender();
};

const mlModeBefore = window.setEditorMode;
window.setEditorMode = (mode) => {
  mlModeBefore(mode);
  if (mode === "military") mlLoad();
};
mlRenderShots();
