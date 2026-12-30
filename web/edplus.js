/* Editor extras on top of editor.js: scenes, logo removal, audio clean-up / EQ, voiceover and effects, subtitles,
   intro, export settings and the quality check. The edits live in `ed` (undo / redo and the queue keep them);
   editSpec() sends them to the export as `edx.spec()`. */
(() => {
  const SVG_X = '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  const SVG_UP = '<svg viewBox="0 0 24 24"><path d="M6 15l6-6 6 6"/></svg>';
  const mmss = (t) => `${Math.floor((t || 0) / 60)}:${((t || 0) % 60).toFixed(1).padStart(4, "0")}`;
  const audios = new Map(); // track path -> <audio> for the preview
  let playSeg = -1;

  function defaults() {
    return {
      segments: [], blurs: [], audio: { bass: 0, mid: 0, treble: 0, denoise: 0, normalize: false, duck: true },
      tracks: [], prepend: [], imageSeconds: 3,
      subs: { lines: [], size: 5.5, y: 0.9, words: 6, color: "#ffffff", outlineColor: "#000000", box: false },
      output: { codec: "h264", bitrate: 0, fps: 0, height: 0, audioBitrate: 192, crf: 0 },
    };
  }

  const segs = () => (ed.segments || []).filter((g) => g.end - g.start >= 0.05);

  /* output time (before any intro) of a source time, or null when that moment is cut out */
  function outTime(t) {
    const list = segs();
    if (!list.length) return (t - ed.start) / ed.speed;
    let acc = 0;
    for (const g of list) {
      if (t >= g.start && t < g.end) return (acc + t - g.start) / ed.speed;
      acc += g.end - g.start;
    }
    return null;
  }

  function subStyle() {
    const s = ed.subs;
    return { size: s.size, x: 0.5, y: s.y, align: "center", color: s.color, outline: 8, outlineColor: s.outlineColor, box: s.box,
      boxColor: "#000000", boxOpacity: 0.55, opacity: 1, font: defaultFontPath };
  }

  function spec() {
    const r = Math.round;
    const [ow, oh] = ed.crop ? outputSize() : [0, 0];
    const style = subStyle();
    const list = segs();
    return {
      segments: list.length > 1 || (list.length === 1 && (list[0].start !== ed.start || list[0].end !== ed.end))
        ? list.map((g) => ({ start: g.start, end: g.end })) : [],
      blurs: (ed.blurs || []).map((b) => ({ x: r(b.x), y: r(b.y), w: r(b.w), h: r(b.h) })),
      audio: { ...ed.audio },
      tracks: (ed.tracks || []).map((t) => ({ path: t.path, at: t.at, volume: t.volume, kind: t.kind })),
      subtitles: ed.subs.lines.length && style.font ? {
        ...style,
        lines: ed.subs.lines.filter((l) => l.text.trim()).map((l) => ({ start: l.start, end: l.end,
          text: textLayout({ ...style, content: l.text }, ow, oh)?.lines.join("\n") || l.text })),
      } : null,
      prepend: (ed.prepend || []).map((c) => c.path),
      imageSeconds: ed.imageSeconds,
      output: { ...ed.output },
    };
  }

  /* ---------- scenes ---------- */
  function renderSegs() {
    const list = ed.segments || [];
    const total = segs().reduce((a, g) => a + g.end - g.start, 0);
    $("#segVal").textContent = list.length ? `${list.length} · ${mmss(total / ed.speed)}` : "";
    $("#segList").innerHTML = list.map((g, i) => `<div class="append-row seg-row" data-go="${i}">
        <span class="append-name">${i + 1}. ${mmss(g.start).slice(0, -2)}–${mmss(g.end).slice(0, -2)}</span><span class="mono">${(g.end - g.start).toFixed(1)}s</span>
        <button class="icon-btn" data-up="${i}" title="Play earlier"${i ? "" : " disabled"}>${SVG_UP}</button>
        <button class="icon-btn" data-rm="${i}" title="Cut this scene out">${SVG_X}</button>
      </div>`).join("");
  }
  $("#segSplit").addEventListener("click", () => {
    if (!ed.loaded) return;
    const t = video.currentTime;
    const list = (ed.segments && ed.segments.length) ? ed.segments.map((g) => ({ ...g })) : [{ start: ed.start, end: ed.end }];
    const i = list.findIndex((g) => t > g.start + 0.1 && t < g.end - 0.1);
    if (i < 0) return toast("info", "Move the playhead inside a scene", "A scene is split at the playhead.");
    list.splice(i, 1, { start: list[i].start, end: t }, { start: t, end: list[i].end });
    ed.segments = list;
    syncPanel();
  });
  $("#segReset").addEventListener("click", () => { ed.segments = []; syncPanel(); });
  $("#segList").addEventListener("click", (e) => {
    const up = e.target.closest("button[data-up]");
    const rm = e.target.closest("button[data-rm]");
    const list = [...(ed.segments || [])];
    if (rm) {
      list.splice(Number(rm.dataset.rm), 1);
      if (!list.length) return toast("info", "Keep at least one scene", "Use Reset to go back to the whole trim.");
    } else if (up) {
      const i = Number(up.dataset.up);
      [list[i - 1], list[i]] = [list[i], list[i - 1]];
    } else {
      const row = e.target.closest("[data-go]");
      if (row) seekTo(list[Number(row.dataset.go)].start + 0.01);
      return;
    }
    ed.segments = list;
    syncPanel();
  });

  /* ---------- logo / watermark areas ---------- */
  function renderBlurs() {
    const list = ed.blurs || [];
    $("#blurVal").textContent = list.length ? String(list.length) : "";
    $("#blurList").innerHTML = list.map((b, i) => `<div class="append-row">
        <span class="append-name">Area ${i + 1}</span><span class="mono">${Math.round(b.w)}×${Math.round(b.h)}</span>
        <button class="icon-btn" data-rm="${i}" title="Remove">${SVG_X}</button></div>`).join("");
    const wrap = $("#srcWrap");
    wrap.querySelectorAll(".blur-box").forEach((el) => el.remove());
    list.forEach((_, i) => {
      const el = document.createElement("div");
      el.className = "blur-box";
      el.dataset.i = i;
      el.innerHTML = '<i data-h="se"></i>';
      wrap.appendChild(el);
    });
  }
  $("#blurAdd").addEventListener("click", () => {
    if (!ed.loaded) return;
    const [rw, rh] = frameSize();
    ed.blurs = [...(ed.blurs || []), { x: rw * 0.04, y: rh * 0.04, w: rw * 0.18, h: rh * 0.08 }];
    syncPanel();
  });
  $("#blurList").addEventListener("click", (e) => {
    const rm = e.target.closest("button[data-rm]");
    if (!rm) return;
    ed.blurs = ed.blurs.filter((_, i) => i !== Number(rm.dataset.rm));
    syncPanel();
  });
  $("#srcWrap").addEventListener("pointerdown", (e) => {
    const el = e.target.closest(".blur-box");
    if (!el || !ed.loaded) return;
    e.preventDefault();
    e.stopPropagation();
    const b = ed.blurs[Number(el.dataset.i)];
    const start = { ...b };
    const [rw, rh] = frameSize();
    const resize = e.target.dataset.h === "se";
    const px = e.clientX;
    const py = e.clientY;
    el.setPointerCapture(e.pointerId);
    const onMove = (ev) => {
      const dx = (ev.clientX - px) / ed.srcScale;
      const dy = (ev.clientY - py) / ed.srcScale;
      if (resize) {
        b.w = Math.min(Math.max(8, start.w + dx), rw - b.x);
        b.h = Math.min(Math.max(8, start.h + dy), rh - b.y);
      } else {
        b.x = Math.min(Math.max(0, start.x + dx), rw - b.w);
        b.y = Math.min(Math.max(0, start.y + dy), rh - b.h);
      }
      kick();
    };
    const onUp = () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      syncPanel();
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
  }, true);

  function placeBoxes(off, wrapRect) {
    $("#srcWrap").querySelectorAll(".blur-box").forEach((el) => {
      const b = (ed.blurs || [])[Number(el.dataset.i)];
      if (!b) return;
      el.style.left = `${off.left - wrapRect.left + b.x * ed.srcScale}px`;
      el.style.top = `${off.top - wrapRect.top + b.y * ed.srcScale}px`;
      el.style.width = `${b.w * ed.srcScale}px`;
      el.style.height = `${b.h * ed.srcScale}px`;
    });
  }

  /* the preview blurs the areas (the export fills them in from around them, which looks cleaner) */
  function drawBlurs(ctx, region, dx, dy, dw, dh) {
    if (!(ed.blurs || []).length) return;
    const k = dw / region.w;
    const m = ctx.getTransform();
    ed.blurs.forEach((b) => {
      const x = dx + (b.x - region.x) * k;
      const y = dy + (b.y - region.y) * k;
      const w = b.w * k;
      const h = b.h * k;
      if (x + w < dx || y + h < dy || x > dx + dw || y > dy + dh) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(Math.max(x, dx), Math.max(y, dy), w, h);
      ctx.clip();
      ctx.filter = `blur(${Math.max(3, Math.min(w, h) / 5)}px)`;
      const pad = Math.min(w, h) / 2;
      ctx.drawImage(ctx.canvas, (x - pad) * m.a + m.e, (y - pad) * m.d + m.f, (w + 2 * pad) * m.a, (h + 2 * pad) * m.d,
        x - pad, y - pad, w + 2 * pad, h + 2 * pad);
      ctx.restore();
    });
  }

  /* ---------- audio ---------- */
  const AUDIO_SLIDERS = [["aDenoise", "denoise", (v) => (v ? `${v}%` : "Off")], ["aBass", "bass", (v) => `${v} dB`],
    ["aMid", "mid", (v) => `${v} dB`], ["aTreble", "treble", (v) => `${v} dB`]];
  AUDIO_SLIDERS.forEach(([id, key]) => $(`#${id}`).addEventListener("input", (e) => {
    ed.audio = { ...ed.audio, [key]: Number(e.target.value) };
    syncPanel();
  }));
  $("#aNormalize").addEventListener("change", (e) => { ed.audio = { ...ed.audio, normalize: e.target.checked }; syncPanel(); });
  $("#aDuck").addEventListener("change", (e) => { ed.audio = { ...ed.audio, duck: e.target.checked }; syncPanel(); });

  /* ---------- voiceover & effects ---------- */
  function nowOut() {
    return Math.max(0, outTime(video.currentTime) ?? 0);
  }
  function addTrack(res, kind) {
    ed.tracks = [...(ed.tracks || []), { path: res.path, name: res.name, url: res.url, duration: res.duration,
      at: Math.round(nowOut() * 10) / 10, volume: 1, kind }];
    syncPanel();
  }
  async function pickTrack(kind) {
    if (!ed.loaded) return;
    const res = await api.editor_pick_music();
    if (!res.ok) {
      if (!res.cancelled) toast("error", "Can't use this file", res.error);
      return;
    }
    addTrack(res, kind);
  }
  $("#trackVoice").addEventListener("click", () => pickTrack("voice"));
  $("#trackSfx").addEventListener("click", () => pickTrack("sfx"));
  function renderTracks() {
    const list = ed.tracks || [];
    $("#trackVal").textContent = list.length ? String(list.length) : "";
    $("#trackList").innerHTML = list.map((t, i) => `<div class="track-row" title="${esc(t.path)}">
        <div class="append-row"><span class="append-name">${t.kind === "voice" ? "🎙" : "🔊"} ${esc(t.name)}</span>
          <span class="mono">${mmss(t.duration)}</span>
          <button class="icon-btn" data-rm="${i}" title="Remove">${SVG_X}</button></div>
        <div class="track-ctl">
          <label>At <input type="number" min="0" step="0.1" value="${t.at}" data-at="${i}"> s</label>
          <button class="btn ghost sm" data-here="${i}" title="Start it at the playhead">Playhead</button>
          <label>Vol <input type="range" min="0" max="200" step="5" value="${Math.round(t.volume * 100)}" data-vol="${i}"></label>
        </div></div>`).join("");
  }
  $("#trackList").addEventListener("click", (e) => {
    const rm = e.target.closest("button[data-rm]");
    const here = e.target.closest("button[data-here]");
    if (rm) ed.tracks = ed.tracks.filter((_, i) => i !== Number(rm.dataset.rm));
    else if (here) ed.tracks[Number(here.dataset.here)].at = Math.round(nowOut() * 10) / 10;
    else return;
    syncPanel();
  });
  $("#trackList").addEventListener("change", (e) => {
    const at = e.target.dataset.at;
    const vol = e.target.dataset.vol;
    if (at != null) ed.tracks[Number(at)].at = Math.max(0, Number(e.target.value) || 0);
    else if (vol != null) ed.tracks[Number(vol)].volume = Number(e.target.value) / 100;
    else return;
    syncPanel();
  });
  $("#ttsGo").addEventListener("click", async () => {
    if (!ed.loaded) return;
    const res = await api.editor_voice($("#ttsText").value, $("#ttsVoice").value, $("#ttsStyle").value || null);
    if (!res.ok) toast("error", "Can't make the voiceover", res.error);
  });

  function trackAudio(t) {
    let a = audios.get(t.path);
    if (!a) {
      a = new Audio(t.url);
      a.preload = "auto";
      audios.set(t.path, a);
    }
    return a;
  }
  function stopTracks() {
    audios.forEach((a) => a.pause());
  }
  function playTracks() {
    const T = outTime(video.currentTime);
    (ed.tracks || []).forEach((t) => {
      if (!t.url) return;
      const a = trackAudio(t);
      a.volume = Math.min(1, t.volume);
      const pos = T == null ? -1 : T - t.at;
      if (pos < 0 || pos >= (t.duration || 0) || video.paused) {
        if (!a.paused) a.pause();
        return;
      }
      if (Math.abs(a.currentTime - pos) > 0.3) a.currentTime = pos;
      if (a.paused) a.play().catch(() => {});
    });
  }

  /* ---------- scene playback in the preview ---------- */
  function tick() {
    const list = segs();
    if (list.length) {
      const t = video.currentTime;
      if (playSeg >= 0 && playSeg < list.length && t >= list[playSeg].end - 0.04) {
        playSeg = (playSeg + 1) % list.length;
        seekTo(list[playSeg].start);
      } else if (!(playSeg >= 0 && playSeg < list.length && t >= list[playSeg].start - 0.1 && t < list[playSeg].end)) {
        playSeg = list.findIndex((g) => t >= g.start && t < g.end);
        if (playSeg < 0) {
          playSeg = 0;
          seekTo(list[0].start);
        }
      }
    }
    playTracks();
  }
  video.addEventListener("pause", stopTracks);
  video.addEventListener("seeked", () => { if (video.paused) stopTracks(); });

  /* ---------- subtitles ---------- */
  function drawSubs(ctx, k, ow, oh) {
    const T = outTime(video.currentTime);
    if (T == null) return;
    const line = ed.subs.lines.find((l) => T >= l.start && T < l.end && l.text.trim());
    if (!line) return;
    const t = { ...subStyle(), content: line.text };
    const L = textLayout(t, ow, oh);
    if (!L) return;
    const x0 = (ow - L.tw) * t.x;
    const y0 = (oh - L.th) * t.y;
    ctx.save();
    ctx.scale(k, k);
    if (t.box) {
      ctx.globalAlpha = t.boxOpacity;
      ctx.fillStyle = t.boxColor;
      ctx.fillRect(x0 - L.pad, y0 - L.pad, L.tw + 2 * L.pad, L.th + 2 * L.pad);
      ctx.globalAlpha = 1;
    }
    ctx.font = fontCss(L.fs, t.font);
    ctx.textBaseline = "alphabetic";
    L.lines.forEach((s, i) => {
      const y = y0 + i * (L.natural + L.spacing) + L.ascent;
      ctx.lineJoin = "round";
      ctx.lineWidth = 2 * L.border;
      ctx.strokeStyle = t.outlineColor;
      const lx = x0 + (L.tw - ctx.measureText(s).width) / 2; // centred like the export (text_align=C)
      ctx.strokeText(s, lx, y);
      ctx.fillStyle = t.color;
      ctx.fillText(s, lx, y);
    });
    ctx.restore();
  }

  function renderSubs() {
    const lines = ed.subs.lines;
    $("#subVal").textContent = lines.length ? String(lines.length) : "";
    const list = $("#subList");
    if (list.contains(document.activeElement)) return; // don't redraw under the cursor
    list.innerHTML = lines.map((l, i) => `<div class="sub-row">
        <input class="mono" type="number" step="0.1" min="0" value="${l.start.toFixed(1)}" data-s="${i}" title="Start (s)">
        <input class="mono" type="number" step="0.1" min="0" value="${l.end.toFixed(1)}" data-e="${i}" title="End (s)">
        <input type="text" value="${esc(l.text)}" data-t="${i}" spellcheck="false">
        <button class="icon-btn" data-rm="${i}" title="Remove">${SVG_X}</button></div>`).join("");
  }
  $("#subList").addEventListener("change", (e) => {
    const d = e.target.dataset;
    const lines = ed.subs.lines.map((l) => ({ ...l }));
    if (d.s != null) lines[Number(d.s)].start = Math.max(0, Number(e.target.value) || 0);
    else if (d.e != null) lines[Number(d.e)].end = Math.max(0, Number(e.target.value) || 0);
    else if (d.t != null) lines[Number(d.t)].text = e.target.value;
    else return;
    ed.subs = { ...ed.subs, lines };
    syncPanel();
  });
  $("#subList").addEventListener("click", (e) => {
    const rm = e.target.closest("button[data-rm]");
    if (rm) {
      ed.subs = { ...ed.subs, lines: ed.subs.lines.filter((_, i) => i !== Number(rm.dataset.rm)) };
      syncPanel();
      return;
    }
    const row = e.target.closest(".sub-row");
    if (row && e.target.tagName !== "INPUT") {
      const l = ed.subs.lines[[...row.parentNode.children].indexOf(row)];
      const src = sourceTime(l.start);
      if (src != null) seekTo(src);
    }
  });
  /* source time of an output time (to jump to a subtitle) */
  function sourceTime(T) {
    const list = segs();
    let t = T * ed.speed;
    if (!list.length) return ed.start + t;
    for (const g of list) {
      if (t < g.end - g.start) return g.start + t;
      t -= g.end - g.start;
    }
    return null;
  }
  $("#subAdd").addEventListener("click", () => {
    if (!ed.loaded) return;
    const T = Math.round(nowOut() * 10) / 10;
    const lines = [...ed.subs.lines, { start: T, end: T + 2, text: "Subtitle" }].sort((a, b) => a.start - b.start);
    ed.subs = { ...ed.subs, lines };
    syncPanel();
  });
  $("#subClear").addEventListener("click", () => { ed.subs = { ...ed.subs, lines: [] }; syncPanel(); });
  $("#subAuto").addEventListener("click", async () => {
    if (!ed.loaded) return;
    listening = { kind: "video" };
    const res = await api.editor_transcribe(ed.path, null);
    if (!res.ok) toast("error", "Can't listen to the speech", res.error);
  });
  $("#subVoice").addEventListener("click", async () => {
    const t = (ed.tracks || []).find((x) => x.kind === "voice");
    if (!t) return toast("info", "Add a voiceover first", "Then its words become the subtitles.");
    listening = { kind: "track", at: t.at };
    const res = await api.editor_transcribe(t.path, null);
    if (!res.ok) toast("error", "Can't listen to the voiceover", res.error);
  });
  let listening = null;

  /* words [[start, end, word]] -> lines of a few words, in output time */
  function wordsToLines(words) {
    const n = ed.subs.words || 6;
    const lines = [];
    let cur = null;
    for (const [s, e, w] of words) {
      if (cur && (cur.n >= n || s - cur.end > 0.7 || /[.!?…]$/.test(cur.text))) {
        lines.push(cur);
        cur = null;
      }
      if (!cur) cur = { start: s, end: e, text: w, n: 1 };
      else Object.assign(cur, { end: e, text: `${cur.text} ${w}`, n: cur.n + 1 });
    }
    if (cur) lines.push(cur);
    return lines.map((l) => ({ start: Math.round(l.start * 100) / 100, end: Math.round(l.end * 100) / 100, text: l.text }));
  }

  /* ---------- intro (before the video) ---------- */
  function renderPrepend() {
    const list = ed.prepend || [];
    $("#prependVal").textContent = list.length ? String(list.length) : "";
    $("#prependList").innerHTML = list.map((c, i) => `<div class="append-row" title="${esc(c.path)}">
        <span class="append-name">${i + 1}. ${esc(c.name)}</span><span class="mono">${c.image ? `${ed.imageSeconds}s pic` : mmss(c.duration)}</span>
        <button class="icon-btn" data-up="${i}" title="Move up"${i ? "" : " disabled"}>${SVG_UP}</button>
        <button class="icon-btn" data-rm="${i}" title="Remove">${SVG_X}</button></div>`).join("");
  }
  $("#prependAdd").addEventListener("click", async () => {
    if (!ed.loaded) return;
    const items = await api.editor_clips();
    const bad = items.filter((it) => !it.ok);
    if (bad.length) toast("error", `Can't use ${bad.length} file(s)`, bad.map((b) => b.name).join(", "));
    const ok = items.filter((it) => it.ok).map((it) => ({ path: it.path, name: it.name, duration: it.duration, image: !!it.image }));
    if (!ok.length) return;
    ed.prepend = [...(ed.prepend || []), ...ok];
    syncPanel();
  });
  $("#prependList").addEventListener("click", (e) => {
    const up = e.target.closest("button[data-up]");
    const rm = e.target.closest("button[data-rm]");
    const list = [...(ed.prepend || [])];
    if (rm) list.splice(Number(rm.dataset.rm), 1);
    else if (up && Number(up.dataset.up) > 0) {
      const i = Number(up.dataset.up);
      [list[i - 1], list[i]] = [list[i], list[i - 1]];
    } else return;
    ed.prepend = list;
    syncPanel();
  });
  $("#imgSec").addEventListener("input", (e) => { ed.imageSeconds = Number(e.target.value); syncPanel(); });

  /* ---------- subtitle style ---------- */
  [["subSize", "size", (v) => v], ["subY", "y", (v) => v / 100], ["subWords", "words", (v) => v]].forEach(([id, key, f]) =>
    $(`#${id}`).addEventListener("input", (e) => { ed.subs = { ...ed.subs, [key]: f(Number(e.target.value)) }; syncPanel(); }));
  $("#subColor").addEventListener("input", (e) => { ed.subs = { ...ed.subs, color: e.target.value }; syncPanel(); });
  $("#subOutline").addEventListener("input", (e) => { ed.subs = { ...ed.subs, outlineColor: e.target.value }; syncPanel(); });
  $("#subBox").addEventListener("change", (e) => { ed.subs = { ...ed.subs, box: e.target.checked }; syncPanel(); });

  /* ---------- export settings & info ---------- */
  [["oCodec", "codec", String], ["oHeight", "height", Number], ["oFps", "fps", Number], ["oBitrate", "bitrate", Number],
    ["oAbr", "audioBitrate", Number], ["oCrf", "crf", Number]].forEach(([id, key, f]) =>
    $(`#${id}`).addEventListener("change", (e) => { ed.output = { ...ed.output, [key]: f(e.target.value) }; syncPanel(); }));

  function renderInfo() {
    const i = ed.info;
    if (!i) return;
    const kb = (v) => (v ? `${Math.round(v / 1000)} kbps` : "—");
    const rows = [["Container", i.container], ["Video", `${i.vcodec}${i.profile ? ` (${i.profile})` : ""} · ${i.width}×${i.height} · ${i.fps} fps · ${i.pixfmt || ""}`],
      ["Video bitrate", kb(i.vbitrate)], ["Audio", i.hasAudio ? `${i.acodec} · ${i.sampleRate || "?"} Hz · ${i.channels || "?"} ch · ${kb(i.abitrate)}` : "none"],
      ["Total bitrate", kb(i.bitrate)], ["Length", mmss(i.duration)], ["Size", `${((i.size || 0) / 1048576).toFixed(1)} MB`]];
    const tags = Object.entries(i.tags || {});
    $("#edInfo").innerHTML = rows.map(([k, v]) => `<div><span>${k}</span><b>${esc(String(v ?? "—"))}</b></div>`).join("")
      + (tags.length ? `<div class="ed-info-tags">${tags.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(String(v))}</b></div>`).join("")}</div>`
        : "<div><span>Metadata</span><b>none</b></div>");
  }

  function showQc(qc) {
    const box = $("#edQc");
    if (!qc) { box.innerHTML = ""; return; }
    box.className = `ed-qc ${qc.ok ? "ok" : "warn"}`;
    box.innerHTML = qc.ok ? "✓ Check: no black frames, long silences or clipping"
      : `⚠ Check:<br>${qc.issues.map(esc).join("<br>")}`;
  }

  /* ---------- panel ---------- */
  function sync() {
    if (!ed.audio) Object.assign(ed, defaults());
    const a = ed.audio;
    AUDIO_SLIDERS.forEach(([id, key, label]) => {
      $(`#${id}`).value = a[key] || 0;
      $(`#${id}Val`).textContent = label(a[key] || 0);
    });
    $("#aNormalize").checked = !!a.normalize;
    $("#aDuck").checked = a.duck !== false;
    const s = ed.subs;
    $("#subSize").value = s.size;
    $("#subSizeVal").textContent = s.size;
    $("#subY").value = Math.round(s.y * 100);
    $("#subYVal").textContent = `${Math.round(s.y * 100)}%`;
    $("#subWords").value = s.words;
    $("#subWordsVal").textContent = s.words;
    $("#subColor").value = s.color;
    $("#subOutline").value = s.outlineColor;
    $("#subBox").checked = !!s.box;
    $("#imgSec").value = ed.imageSeconds;
    $("#imgSecVal").textContent = `${ed.imageSeconds}s`;
    const o = ed.output;
    $("#oCodec").value = o.codec;
    $("#oHeight").value = String(o.height);
    $("#oFps").value = String(o.fps);
    $("#oBitrate").value = String(o.bitrate);
    $("#oAbr").value = String(o.audioBitrate);
    $("#oCrf").value = String(o.crf || 0);
    $("#oCrf").disabled = o.bitrate > 0; // a fixed bitrate replaces the quality mode
    renderSegs();
    renderBlurs();
    renderTracks();
    renderSubs();
    renderPrepend();
    renderInfo();
  }

  Object.assign(handlers, {
    edVoice: (e) => {
      addTrack(e, "voice");
      toast("success", "Voiceover ready", `Placed at ${mmss(ed.tracks[ed.tracks.length - 1].at)}`);
    },
    edWords: (e) => {
      if (!listening) return;
      const off = listening.kind === "track" ? listening.at : null;
      const words = e.words.map(([s, en, w]) => {
        if (off != null) return [s + off, en + off, w];
        const a = outTime(s);
        const b = outTime(Math.max(s, en - 0.01));
        return a == null || b == null || a < 0 ? null : [a, b, w];
      }).filter(Boolean);
      listening = null;
      if (!words.length) return toast("info", "No speech heard", "Nothing was said in the kept part.");
      ed.subs = { ...ed.subs, lines: wordsToLines(words) };
      syncPanel();
      toast("success", "Subtitles written", `${ed.subs.lines.length} lines: check the words before exporting.`);
    },
  });

  window.edx = { defaults, spec, outTime, sync, tick, drawBlurs, placeBoxes, drawSubs, showQc };
})();
