"use strict";
/* Editor mode: Translate (owner edition) - swap burned-in Chinese captions for Vietnamese (subtrans.py, which runs
   the user's translator project). Open a video, Find & translate captions, check / edit each Vietnamese line
   (click a caption to preview that moment), then Render "<name> (phu de Viet).mp4". */

const tr = { path: "", name: "", segs: [], sel: -1, running: false, output: "", saveTimer: 0 };

function trTime(t) {
  t = Math.max(0, t || 0);
  return `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;
}

function trRenderList() {
  $("#trList").innerHTML = tr.segs.length ? tr.segs.map((s, i) => `
    <div class="file-row tr-row${i === tr.sel ? " on" : ""}${s.enabled ? "" : " off"}" data-i="${i}">
      <input type="checkbox" data-a="tick" ${s.enabled ? "checked" : ""} title="Replace this caption">
      <span class="tr-time mono">${trTime(s.start)}–${trTime(s.end)}</span>
      <div class="tr-text"><span class="tr-zh muted" title="${esc(s.text_zh || "")}">${esc(s.text_zh || "")}</span>
        <input type="text" data-a="vi" value="${esc(s.text_vi || "")}" placeholder="Vietnamese line"></div>
    </div>`).join("") : emptyHtml(tr.path ? "No captions yet" : "No video",
    tr.path ? "Click Find & translate captions." : "Open or drop a video with Chinese captions.");
  const on = tr.segs.filter((s) => s.enabled).length;
  $("#trCount").textContent = tr.segs.length ? ` · ${on}/${tr.segs.length} ticked` : "";
}

function trRender() {
  const busy = tr.running || state.busy;
  $("#trOpen").disabled = tr.running;
  $("#trAnalyze").disabled = busy || !tr.path;
  $("#trRender").disabled = busy || !tr.segs.some((s) => s.enabled);
  $("#trRender").classList.toggle("hidden", tr.running);
  $("#trCancel").classList.toggle("hidden", !tr.running);
  $("#trAll").disabled = $("#trNone").disabled = tr.running || !tr.segs.length;
  $("#trShow").classList.toggle("hidden", !tr.output);
  $("#trName").textContent = tr.path ? tr.name : "No video. Open or drop a Douyin video with Chinese captions.";
}

function trSave() {  // keep the edits in "<video>.vtproj.json"
  clearTimeout(tr.saveTimer);
  tr.saveTimer = setTimeout(() => tr.path && api.tr_save(tr.path, tr.segs), 600);
}

async function trPreview(i) {
  const s = tr.segs[i];
  if (!s || !tr.path) return;
  $("#trImgHint").textContent = "Loading the preview…";
  const res = await api.tr_preview(tr.path, tr.segs, (s.start + s.end) / 2);
  if (tr.sel !== i) return;
  if (!res.ok) { $("#trImgHint").textContent = ""; return toast("error", "Can't preview", res.error || ""); }
  $("#trImg").src = res.image;
  $("#trImgHint").textContent = `At ${trTime((s.start + s.end) / 2)}`;
}

function trSelect(i) {
  tr.sel = i;
  $$("#trList .tr-row").forEach((r) => r.classList.toggle("on", +r.dataset.i === i));
  trPreview(i);
}

async function trOpen(path) {
  const res = await api.tr_open(path || null);
  if (res.cancelled) return;
  if (!res.ok) return toast("error", res.error || "Can't open this video");
  Object.assign(tr, { path: res.path, name: res.name, segs: res.segments || [], sel: -1, output: "" });
  $("#trImg").removeAttribute("src");
  $("#trImgHint").textContent = "";
  $("#trStatus").textContent = tr.segs.length ? "Loaded the captions saved with this video." : "";
  trRenderList();
  trRender();
  const first = tr.segs.findIndex((s) => s.enabled);
  if (first >= 0) trSelect(first);
}

$("#trOpen").addEventListener("click", () => trOpen());
$("#trAll").addEventListener("click", () => { tr.segs.forEach((s) => { s.enabled = true; }); trRenderList(); trRender(); trSave(); });
$("#trNone").addEventListener("click", () => { tr.segs.forEach((s) => { s.enabled = false; }); trRenderList(); trRender(); trSave(); });
$("#trList").addEventListener("click", (e) => {
  const row = e.target.closest(".tr-row");
  if (!row || e.target.matches("input[type=text]")) return;
  const i = +row.dataset.i;
  if (e.target.dataset.a === "tick") {
    tr.segs[i].enabled = e.target.checked;
    row.classList.toggle("off", !e.target.checked);
    trRenderList(); trRender(); trSave();
    if (tr.sel === i) trPreview(i);
    return;
  }
  if (i !== tr.sel) trSelect(i);
});
$("#trList").addEventListener("input", (e) => {
  if (e.target.dataset.a !== "vi") return;
  tr.segs[+e.target.closest(".tr-row").dataset.i].text_vi = e.target.value;
  trSave();
});
$("#trList").addEventListener("change", (e) => {  // refresh the preview once a line is edited
  if (e.target.dataset.a !== "vi") return;
  const i = +e.target.closest(".tr-row").dataset.i;
  if (i === tr.sel) trPreview(i); else trSelect(i);
});

$("#trAnalyze").addEventListener("click", async () => {
  if (tr.segs.length && !confirm("Find the captions again? Your edited lines will be replaced.")) return;
  const res = await api.tr_analyze(tr.path);
  if (!res.ok) return toast("error", res.error || "Can't start");
  tr.running = true;
  $("#trStatus").textContent = "Reading and translating the captions…";
  trRender();
});
$("#trRender").addEventListener("click", async () => {
  clearTimeout(tr.saveTimer);
  const res = await api.tr_render(tr.path, tr.segs);
  if (!res.ok) return toast("error", res.error || "Can't start");
  tr.running = true;
  tr.output = "";
  $("#trStatus").textContent = "Rendering…";
  trRender();
});
$("#trCancel").addEventListener("click", () => api.editor_cancel());
$("#trShow").addEventListener("click", () => tr.output && api.reveal_file(tr.output));

Object.assign(handlers, {
  trAnalyzed: (e) => {
    tr.running = false;
    if (e.ok) {
      tr.segs = e.segments || [];
      const on = tr.segs.filter((s) => s.enabled).length;
      $("#trStatus").textContent = `${on} caption(s) found${tr.segs.length > on ? `, ${tr.segs.length - on} other text unticked` : ""}.`;
      trRenderList();
      const first = tr.segs.findIndex((s) => s.enabled);
      if (first >= 0) trSelect(first);
    } else $("#trStatus").textContent = e.cancelled ? "Stopped" : "";
    trRender();
  },
  trRendered: (e) => {
    tr.running = false;
    if (e.ok) {
      tr.output = e.output;
      $("#trStatus").textContent = "Saved next to the video.";
      toast("success", "Captions translated", e.output.split(/[\\/]/).pop());
    } else $("#trStatus").textContent = e.cancelled ? "Stopped" : "";
    trRender();
  },
});

const busyBeforeTr = handlers.busy;
handlers.busy = (e) => { busyBeforeTr(e); if (!e.busy) tr.running = false; trRender(); };

const filesDroppedBeforeTr = handlers.filesDropped;
handlers.filesDropped = (e) => {
  const here = state.view === "editor" && $("#view-editor").dataset.mode === "translate";
  if (!here) return filesDroppedBeforeTr(e);
  const video = e.files.find((f) => f.kind === "video");
  if (!video) return toast("error", "Drop a video");
  if (!tr.running) trOpen(video.path);
};

trRenderList();
trRender();
