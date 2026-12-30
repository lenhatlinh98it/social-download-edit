"use strict";
/* Editor mode: Watermark (owner edition) - remove watermarks from pictures and videos (watermark.py).
   Add files, drag boxes over the watermark on the preview (kept as fractions of the frame, so the same boxes fit
   every file of the same layout), then Remove: pictures are painted over, videos filled from nearby frames. */

const wm = { files: [], sel: -1, running: false, drag: null };

function wmCur() { return wm.files[wm.sel] || null; }

function wmRenderFiles() {
  $("#wmFiles").innerHTML = wm.files.length ? wm.files.map((f, i) => {
    const meta = `${f.kind === "video" ? `Video · ${fmtDur(f.duration)}` : "Picture"} · ${f.width}×${f.height} · ${f.boxes.length} box${f.boxes.length === 1 ? "" : "es"}`;
    const st = f.state ? `<span class="fstate ${f.state}" title="${esc(f.error || f.output || "")}">${{ working: `${f.pct || 0}%`,
      done: "✓ Done", failed: "Failed", cancelled: "Cancelled" }[f.state] || ""}</span>` : "<span></span>";
    return `<div class="file-row${i === wm.sel ? " on" : ""}" data-i="${i}" title="${esc(f.path)}">
      <span class="fidx">${i + 1}</span>
      <div class="finfo"><span class="fname">${esc(f.name)}</span><span class="fmeta mono">${meta}</span></div>
      ${st}
      <div class="factions">${f.state === "done" && f.output ? `<button class="icon-btn" data-a="show" title="Show the result">${ROW_ICONS.show}</button>` : ""}<button class="icon-btn" data-a="remove" title="Remove">${ROW_ICONS.remove}</button></div>
    </div>`;
  }).join("") : emptyHtml("No files yet", "Add or drop pictures and videos with a watermark.");
  $("#wmCount").textContent = wm.files.length ? ` · ${wm.files.length}` : "";
}

function wmRenderBoxes() {
  const f = wmCur();
  $("#wmStage").classList.toggle("on", !!f);
  $("#wmBoxes").innerHTML = f ? f.boxes.map(([x, y, w, h], i) =>
    `<div class="wm-box" style="left:${x * 100}%;top:${y * 100}%;width:${w * 100}%;height:${h * 100}%"><span>${i + 1}</span></div>`).join("") : "";
  $("#wmBoxInfo").textContent = f ? ` · ${f.boxes.length} on this file` : "";
  $("#wmBoxUndo").disabled = !f || !f.boxes.length || wm.running;
  $("#wmBoxAll").disabled = !f || wm.files.length < 2 || wm.running;
}

function wmRender() {
  const busy = wm.running || state.busy;
  $("#wmStart").classList.toggle("hidden", wm.running);
  $("#wmCancel").classList.toggle("hidden", !wm.running);
  $("#wmStart").disabled = busy || !wm.files.length;
  $("#wmAdd").disabled = wm.running;
  $("#wmClear").disabled = wm.running || !wm.files.length;
  wmRenderFiles();
  wmRenderBoxes();
}

function wmSelect(i) {
  wm.sel = i;
  const f = wmCur();
  if (f) $("#wmImg").src = f.preview;
  wmRender();
}

async function wmAdd(paths) {
  const res = await api.wm_pick(paths || null);
  if (res.cancelled) return;
  if (!res.ok) return toast("error", res.error || "Can't read these files");
  const prev = wmCur();
  for (const f of res.files) {
    if (wm.files.some((o) => o.path === f.path)) continue;
    // a file of the same size as the one on screen starts with its boxes (same layout, same watermark place)
    const boxes = prev && prev.width === f.width && prev.height === f.height ? prev.boxes.map((b) => [...b]) : [];
    wm.files.push({ ...f, boxes });
  }
  if (res.failed?.length) toast("info", "Some files were skipped", res.failed.slice(0, 3).join("\n"));
  wmSelect(wm.sel < 0 ? 0 : wm.sel);
}

$("#wmAdd").addEventListener("click", () => wmAdd());
$("#wmClear").addEventListener("click", () => { wm.files = []; wm.sel = -1; wmRender(); });
$("#wmFiles").addEventListener("click", (e) => {
  const row = e.target.closest(".file-row");
  if (!row) return;
  const i = +row.dataset.i;
  const a = e.target.closest("button[data-a]")?.dataset.a;
  if (a === "remove") {
    if (wm.running) return;
    wm.files.splice(i, 1);
    wmSelect(Math.min(wm.sel, wm.files.length - 1));
  } else if (a === "show") api.reveal_file(wm.files[i].output);
  else wmSelect(i);
});
$("#wmBoxUndo").addEventListener("click", () => { const f = wmCur(); if (f) { f.boxes.pop(); wmRender(); } });
$("#wmBoxAll").addEventListener("click", () => {
  const f = wmCur();
  if (!f) return;
  wm.files.forEach((o) => { if (o !== f) o.boxes = f.boxes.map((b) => [...b]); });
  wmRender();
  toast("success", "Boxes copied", `${f.boxes.length} box(es) on every file`);
});

/* drawing boxes on the preview */
function wmPoint(e) {
  const r = $("#wmImg").getBoundingClientRect();
  return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
}
$("#wmStage").addEventListener("pointerdown", (e) => {
  if (!wmCur() || wm.running || e.button !== 0) return;
  e.preventDefault();
  $("#wmStage").setPointerCapture(e.pointerId);
  wm.drag = { a: wmPoint(e), el: document.createElement("div") };
  wm.drag.el.className = "wm-box";
  $("#wmBoxes").appendChild(wm.drag.el);
});
$("#wmStage").addEventListener("pointermove", (e) => {
  if (!wm.drag) return;
  const [ax, ay] = wm.drag.a, [bx, by] = wmPoint(e);
  Object.assign(wm.drag.el.style, { left: `${Math.min(ax, bx) * 100}%`, top: `${Math.min(ay, by) * 100}%`,
    width: `${Math.abs(bx - ax) * 100}%`, height: `${Math.abs(by - ay) * 100}%` });
});
$("#wmStage").addEventListener("pointerup", (e) => {
  if (!wm.drag) return;
  const [ax, ay] = wm.drag.a, [bx, by] = wmPoint(e);
  wm.drag = null;
  const f = wmCur();
  const box = [Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)];
  if (f && box[2] * f.width >= 4 && box[3] * f.height >= 4) f.boxes.push(box.map((v) => +v.toFixed(5)));
  wmRender();
});

$("#wmStart").addEventListener("click", async () => {
  const items = wm.files.map((f) => ({ path: f.path, boxes: f.boxes }));
  const res = await api.wm_run(items, $("#wmAuto").checked);
  if (!res.ok) return toast("error", res.error || "Can't start");
  wm.running = true;
  wm.files.forEach((f) => { f.state = ""; f.output = ""; f.error = ""; });
  $("#wmStatus").textContent = "Working…";
  wmRender();
});
$("#wmCancel").addEventListener("click", () => api.editor_cancel());

Object.assign(handlers, {
  wmItem: (e) => {
    const f = wm.files[e.index];
    if (!f) return;
    Object.assign(f, { state: e.state, pct: e.pct, output: e.output || f.output, error: e.error || "" });
    wmRenderFiles();
  },
  wmDone: (e) => {
    wm.running = false;
    $("#wmStatus").textContent = e.cancelled ? "Stopped" : `${e.ok}/${e.total} done`;
    if (e.failed?.length) toast("error", "Some files failed", e.failed.slice(0, 3).join("\n"));
    else if (!e.cancelled) toast("success", "Watermark removed", `${e.ok} file(s) saved next to the originals`);
    wmRender();
  },
});

const busyBeforeWm = handlers.busy;
handlers.busy = (e) => { busyBeforeWm(e); if (!e.busy) wm.running = false; wmRender(); };

const wmCard = $("#wmCard");
wmCard.addEventListener("dragover", (e) => { e.preventDefault(); wmCard.classList.add("wm-drop"); });
wmCard.addEventListener("dragleave", () => wmCard.classList.remove("wm-drop"));
wmCard.addEventListener("drop", () => wmCard.classList.remove("wm-drop"));  // the path arrives as filesDropped
const filesDroppedBeforeWm = handlers.filesDropped;
handlers.filesDropped = (e) => {
  const here = state.view === "editor" && $("#view-editor").dataset.mode === "watermark";
  if (!here) return filesDroppedBeforeWm(e);
  const media = e.files.filter((f) => f.kind === "video" || f.kind === "image");
  if (!media.length) return toast("error", "Drop pictures or videos");
  if (!wm.running) wmAdd(media.map((f) => f.path));
};

wmRender();
