// The Watch view of the audio briefing (listen/): a picture for every spoken sentence, in step with the
// audio. listen/watch.json (src/render/watch.py) lists the views and, for each sentence, its start, end
// and view. The views: the synoptic timeline with the span and systems spoken about lit and a cursor
// moving through it, beside the nearest OPC chart; model wind and simulated-radar animations over the
// time named, the stations named circled; OPC charts; the station map; the satellite loop; the NWS
// zone forecast or discussion with the numbers and words spoken marked; the concept card; the past case
// beside today; the warnings. Everything follows the audio clock, so scrubbing, speed and the chapter
// buttons move the pictures too. "Save as video" records the stage and the audio in the browser
// (MediaRecorder: in real time; MP4 where the browser can, else WebM).
(() => {
  const au = document.getElementById("au");
  const host = document.getElementById("watch");
  if (!au || !host || typeof B === "undefined") return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  let W = null, cue = -1, layer = null, shown = -1;

  fetch(`watch.json?v=${encodeURIComponent(B.file)}`).then((r) => (r.ok ? r.json() : null)).then((w) => {
    if (!w || w.file !== B.file || !w.cues?.length) return;          // the pictures of another recording: none
    W = w;
    const st = document.createElement("style");
    st.textContent = w.css || "";
    document.head.append(st);
    host.hidden = false;
    const on = localStorage.getItem("salish-watch:on") !== "0";
    setOn(on);
    $("w-toggle").onclick = () => setOn(host.classList.contains("off"));
    $("w-caps").onclick = () => { host.classList.toggle("nocaps"); cue = -2; $("w-caps").textContent = host.classList.contains("nocaps") ? "Captions off" : "Captions on"; };
    $("w-rec").onclick = record;
    $("w-rec").hidden = w.mode !== "full";       // Save as video: still in development (2026-12-12)
    // preload the first frames of each view, lazily
    sentences();
    tick();
  }).catch(() => {});

  function setOn(on) {
    host.classList.toggle("off", !on);
    localStorage.setItem("salish-watch:on", on ? "1" : "0");
    $("w-toggle").textContent = on ? "Hide pictures" : "Show pictures";
  }

  // ---- the transcript as sentences: tap one to hear it, the one being spoken is marked
  function sentences() {
    const tx = $("tx");
    if (!tx) return;
    tx.querySelectorAll("section").forEach((sec, ci) => {
      const ss = W.cues.map((c, i) => [c, i]).filter(([c]) => c.chapter === ci);
      if (!ss.length) return;
      sec.querySelectorAll("p").forEach((p) => p.remove());
      const p = document.createElement("p");
      p.innerHTML = ss.map(([c, i]) => `<span class="w-s" data-i="${i}">${esc(c.text)}</span>`).join(" ");
      p.querySelectorAll(".w-s").forEach((s) => { s.onclick = () => { au.currentTime = W.cues[+s.dataset.i].t + 0.01; au.play(); }; });
      sec.append(p);
    });
  }

  const cueAt = (t) => {
    let k = -1;
    for (let i = 0; i < W.cues.length; i++) if (t >= W.cues[i].t - 0.05) k = i; else break;
    return k;
  };

  // ---- the clock: every animation frame, and also on the audio's own time updates and on each recorded
  // frame, since a page that is not on screen gets no animation frames (a recording made in a background
  // tab froze on one picture, 2026-12-12)
  function tick() {
    update();
    requestAnimationFrame(tick);
  }
  au.addEventListener("timeupdate", () => update());
  function update() {
    if (!W) return;
    const t = au.currentTime, k = cueAt(t);
    if (k !== cue) {
      cue = k;
      document.querySelectorAll(".w-s.on").forEach((s) => s.classList.remove("on"));
      const s = document.querySelector(`.w-s[data-i="${k}"]`);
      if (s) s.classList.add("on");
      $("w-cap").textContent = k >= 0 ? W.cues[k].text : "";
      $("w-stage").style.setProperty("--caph", (host.classList.contains("nocaps") ? 0 : $("w-cap").offsetHeight) + "px");   // the picture clears the caption
      const v = k >= 0 ? W.cues[k].view : null;
      if (v !== null && v !== shown) show(v);
      if (k >= 0 && layer?.syn) lightSynoptic(layer, W.views[shown]);
    }
    if (layer?.anim) layer.anim(t, k >= 0 ? W.cues[k] : null);
  }

  const phone = () => window.matchMedia("(max-width:640px)").matches;   // as the page's phone layout

  // ---- views
  function show(i) {
    shown = i;
    const v = W.views[i];
    const hasMap = !!(W.synoptic_map && window.SynMap);
    $("w-stage").classList.toggle("short", v.kind === "synoptic" && !v.chart && !(v.charts || []).length && !hasMap);   // the timeline alone: no empty square
    $("w-stage").classList.toggle("pair", v.kind === "synoptic" && (!!(v.charts || []).length || hasMap));
    $("w-title").textContent = (v.title || "") + (v.note ? ` · ${v.note}` : "");
    $("w-credit").textContent = v.credit || "";
    if (v.kind === "synoptic" && layer?.syn) {          // the same timeline: move the light, swap only the charts
      if (layer.mapGo) layer.mapGo.set(v.layers);
      charts(layer, v);
      lightSynoptic(layer, v);
      return;
    }
    const el = document.createElement("div");
    el.className = `w-layer w-${v.kind}`;
    el.innerHTML = render(v);
    const old = layer;
    layer = el;
    $("w-stage").insertBefore(el, $("w-cap"));
    setTimeout(() => el.classList.add("in"), 20);      // a timer, not an animation frame: those stop off screen
    if (old) { old.classList.remove("in"); setTimeout(() => old.remove(), 450); }
    wire(el, v);
  }

  const marks = (v) => (v.marks || []).map((m) => `<span class="w-mark" style="left:${m.x * 100}%;top:${m.y * 100}%"><i></i><b>${esc(m.name)}</b></span>`).join("");

  function render(v) {
    switch (v.kind) {
      case "title": return `<div class="w-card w-big"><h3>${esc(v.title)}</h3><p>${esc(v.sub)}</p></div>`;
      case "image": return `<figure class="w-fig"><img src="${esc(v.src)}" alt="${esc(v.title)}"></figure>`;
      case "loop": return `<figure class="w-fig"><div class="w-box"><img alt="${esc(v.title)}">${marks(v)}<span class="w-time"></span>`
        + (v.legend ? `<img class="w-legend" src="${esc(v.legend)}" alt="Wind speed colour key">` : "") + `</div></figure>`;
      case "radar": return `<figure class="w-fig w-dark"><div class="w-box" style="--ar:${v.w / v.h}">`
        + `<svg viewBox="0 0 ${v.w} ${v.h}" class="w-coast"><path d="${esc(v.coast.join(" "))}"/></svg><img alt="${esc(v.title)}">`
        + `<span class="w-time"></span></div></figure>`;
      case "synoptic": return `<div class="w-synwrap"><div class="w-syn">${W.synoptic_svg || ""}</div><div class="w-low">`
        + mapHTML()
        + (v.chart ? `<figure class="w-fig w-side"><img src="${esc(v.chart.src)}" alt="${esc(v.chart.title)}"><figcaption>${esc(v.chart.title)}</figcaption></figure>` : "")
        + (v.chart ? "" : `<div class="w-pair"></div>`) + `</div></div>`;
      case "text": {
        const rx = v.hl?.length ? new RegExp(`\\b(${v.hl.map((h) => h.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "gi") : null;
        const mark = (s) => (rx ? esc(s).replace(rx, "<mark>$1</mark>") : esc(s));
        return `<div class="w-card w-text">${v.lines.map((l) => `<p>${l.h ? `<b>${esc(l.h)}:</b> ` : ""}${mark(l.t)}</p>`).join("")}</div>`;
      }
      case "card": return `<div class="w-card"><h3>${esc(v.title)}</h3><p>${esc(v.text)}</p></div>`;
      case "case": return `<div class="w-card"><h3>${esc(v.title)}</h3><table>${v.rows.map((r, i) => `<tr>${r.map((c) => i ? `<td>${esc(c ?? "–")}</td>` : `<th>${esc(c)}</th>`).join("")}</tr>`).join("")}</table>`
        + (v.after?.length ? `<p class="w-small">Measured then: ${v.after.map(esc).join(" · ")}</p>` : "") + `</div>`;
      case "alerts": return `<div class="w-card"><h3>${esc(v.title)}</h3>` + (v.items.length ? `<ul>${v.items.map((a) => `<li><b>${esc(a.event)}</b> for ${esc(a.where)}${a.until ? `, until ${esc(a.until)}` : ""}</li>`).join("")}</ul>` : "<p>None in force for our waters.</p>") + `</div>`;
      default: return "";
    }
  }

  // the timeline's mini map (assets/synoptic.js): the GFS lows and fields at the cursor's hour
  function mapHTML() {
    if (!W.synoptic_map || !window.SynMap) return "";
    const full = /data-maps=/.test(W.synoptic_map);
    const btn = (k, l, on) => `<button type="button" data-fld="${k}" aria-pressed="${on}">${l}</button>`;
    return `<figure class="w-syn w-map syn-mapfig show-fronts${full ? " syn-mapfull show-mslp" : ""}">`
      + (full ? `<div class="syn-maptools" role="group" aria-label="Map layers">${btn("fronts", "Fronts", true)}${btn("mslp", "Isobars", true)}${btn("z500", "500 mb", false)}`
        + `${btn("jet", "Jet", false)}${btn("wind", "Wind", false)}${btn("temp", "Temp", false)}${btn("precip", "Rain", false)}${btn("thetae", "θe 850", false)}${btn("mfront", "Model fronts", false)}</div>` : "")
      + W.synoptic_map + `<figcaption>${full ? "GFS forecast drawn by code; fronts as OPC and WPC drew them · " : ""}Pacific time</figcaption></figure>`;
  }

  function wire(el, v) {
    if (v.kind === "loop" || v.kind === "radar") {
      const img = el.querySelector(".w-box > img"), cap = el.querySelector(".w-time");
      if (v.kind === "loop") img.onload = () => { if (img.naturalWidth) el.querySelector(".w-box").style.setProperty("--ar", img.naturalWidth / img.naturalHeight); };
      v.frames.forEach((f) => { const im = new Image(); im.src = f.src; });
      let last = -1;
      el.anim = (t, c) => {
        if (!c) return;
        const dur = Math.max(1, c.e - c.t), per = Math.max(0.6, dur / v.frames.length);
        const k = Math.min(v.frames.length - 1, Math.floor(Math.max(0, t - c.t) / per) % v.frames.length);
        if (k !== last) { last = k; img.src = v.frames[k].src; cap.textContent = v.frames[k].label; el.frame = k; }
      };
      el.anim(au.currentTime, W.cues[cue]);
    }
    if (v.kind === "synoptic") {
      el.syn = el.querySelector(".w-syn svg");
      if (!el.syn) return;
      const svg = el.syn, t0 = +svg.dataset.t0, t1 = +svg.dataset.t1, x0 = +svg.dataset.x0, x1 = +svg.dataset.x1;
      const vb = svg.viewBox.baseVal;
      const X = (ms) => x0 + ((ms / 1000 - t0) / (t1 - t0)) * (x1 - x0);
      const NS = "http://www.w3.org/2000/svg";
      const band = document.createElementNS(NS, "rect"), cur = document.createElementNS(NS, "line");
      band.setAttribute("class", "w-band"); cur.setAttribute("class", "w-cursor");
      band.setAttribute("y", 0); band.setAttribute("height", vb.height);
      cur.setAttribute("y1", 0); cur.setAttribute("y2", vb.height);
      svg.insertBefore(band, svg.firstChild); svg.append(cur);
      el.X = X; el.band = band; el.cur = cur;
      charts(el, v);
      lightSynoptic(el, v);
      el.mapGo = window.SynMap ? window.SynMap.attach(el.querySelector(".w-map"), W.synoptic_data) : null;
      const low = el.querySelector(".w-low"), map = el.querySelector(".w-map");
      if (low && map) map.addEventListener("click", () => {        // a phone: tap the map for the OPC charts
        const pair = low.querySelector(".w-pair");
        if (phone() && pair && !pair.classList.contains("none")) { pair.dataset.taps = "0"; low.classList.add("charts"); }
      });
      if (el.mapGo) { el.mapGo.set(v.layers); el.mapGo(el.win ? el.win[0] : Date.now()); }     // before the audio moves it: the span's start, or now
      el.anim = (t, c) => {
        if (!c || !el.win) return;
        const f = Math.min(1, Math.max(0, (t - c.t) / Math.max(1, c.e - c.t)));
        const ms = el.win[0] + f * (el.win[1] - el.win[0]);
        const x = el.X(ms);
        el.cur.setAttribute("x1", x); el.cur.setAttribute("x2", x);
        if (el.mapGo) el.mapGo(ms);
      };
    }
  }

  // ---- the OPC surface and 500 mb charts for the time spoken about, side by side under the timeline;
  // the one the sentence is about is marked (and on a phone, the only one shown: tap to switch)
  function charts(el, v) {
    const pair = el.querySelector(".w-pair");
    if (!pair) return;
    const list = v.charts || [];
    pair.classList.toggle("none", !list.length);
    pair.classList.toggle("one", list.length === 1);
    pair.dataset.note = v.note || "";
    ["surface_analysis", "500mb"].forEach((prod) => {
      const c = list.find((x) => x.product === prod);
      let fig = pair.querySelector(`[data-p="${prod}"]`);
      if (!fig) {
        fig = document.createElement("figure");
        fig.className = "w-chart"; fig.dataset.p = prod;
        fig.innerHTML = `<div class="w-im"></div><figcaption></figcaption>`;
        fig.onclick = () => {             // tap: this chart becomes the main one, or, if it is, the other
          const all = [...pair.querySelectorAll(".w-chart:not([hidden])")];
          if (phone()) {                  // a phone shows one picture: map -> this chart -> the other -> map
            if (all.length < 2 || pair.dataset.taps === "1") { pair.closest(".w-low").classList.remove("charts"); return; }
            pair.dataset.taps = "1";
          }
          const to = fig.classList.contains("main") ? all.find((f) => f !== fig) || fig : fig;
          all.forEach((f) => f.classList.toggle("main", f === to));
        };
        pair.append(fig);
      }
      fig.hidden = !c;
      if (!c) return;
      fig.classList.toggle("main", !!c.main);
      fig.title = `${c.title}. Its time is marked ▼ on the timeline.`;
      fig.querySelector("figcaption").textContent = c.short;
      const box = fig.querySelector(".w-im"), cur = box.lastElementChild;
      if (cur && cur.dataset.src === c.src) return;
      const im = new Image();
      im.alt = c.title; im.dataset.src = c.src;
      im.onload = () => { box.append(im); setTimeout(() => im.classList.add("in"), 20); if (cur) setTimeout(() => cur.remove(), 500); };
      im.src = c.src;
    });
  }

  // the chart times, marked on the timeline: which moment each chart below shows
  function chartTicks(el, v) {
    const NS = "http://www.w3.org/2000/svg";
    let g = el.syn.querySelector(".w-ticks");
    if (!g) { g = document.createElementNS(NS, "g"); g.setAttribute("class", "w-ticks"); el.syn.append(g); }
    g.innerHTML = "";
    const vb = el.syn.viewBox.baseVal;
    (v.charts || []).forEach((c) => {
      const x = el.X(Date.parse(c.valid));
      const t = document.createElementNS(NS, "g");
      // coloured like the marker in that chart's caption: no labels to crowd the day names
      t.setAttribute("class", `w-tick p-${c.product}` + (c.main ? " main" : ""));
      t.innerHTML = `<line x1="${x}" x2="${x}" y1="12" y2="${vb.height - 4}"/><path d="M${x - 5},1 L${x + 5},1 L${x},10 Z"/>`;
      g.append(t);
    });
  }

  // the span spoken about, and the systems in it (of the kinds named, when it names any)
  function lightSynoptic(el, v) {
    if (!el.syn || !v) return;
    if (!v.a) {                        // the plain timeline: nothing being discussed on it
      el.win = null;
      el.band.setAttribute("width", 0); el.band.style.width = "0px";
      el.cur.setAttribute("x1", -10); el.cur.setAttribute("x2", -10);
      el.syn.querySelectorAll(".syn-item").forEach((g) => g.classList.remove("w-on", "w-dim"));
      chartTicks(el, v);
      return;
    }
    const a = Date.parse(v.a), b = Date.parse(v.b);
    el.win = [a, b];
    const xa = el.X(a), xb = el.X(b);
    const bx = Math.min(xa, xb), bw = Math.max(2, Math.abs(xb - xa));
    el.band.setAttribute("x", bx); el.band.setAttribute("width", bw);
    el.band.style.x = bx + "px"; el.band.style.width = bw + "px";     // CSS, so the band glides (where the browser can)
    chartTicks(el, v);
    const kinds = v.kinds || [];
    el.syn.classList.toggle("w-pressure", v.focus === "pressure");
    el.syn.querySelectorAll(".syn-item").forEach((g) => {
      const ga = Date.parse(g.dataset.a), gb = Date.parse(g.dataset.b);
      const inTime = ga < b && gb > a;
      const kind = (g.dataset.kind || "") + " " + (g.dataset.label || "").toLowerCase();
      const named = !kinds.length || kinds.some((k) => kind.includes(k) || k.includes(g.dataset.kind || "\u0000"));
      g.classList.toggle("w-on", inTime && named);
      g.classList.toggle("w-dim", !(inTime && named));
    });
  }

  au.addEventListener("seeked", () => { cue = -2; });

  // ---- Save as video: the stage drawn on a canvas with the audio, recorded in real time
  let rec = null;
  async function record() {
    if (rec) { rec.stop(); return; }
    if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) {
      alert("This browser cannot record video. Try a current Chrome, Edge, Firefox or Safari.");
      return;
    }
    const mins = Math.round((au.duration || B.seconds) / 60);
    if (!confirm(`The video records as the briefing plays, at normal speed: about ${mins} minutes. Keep this tab in front until it finishes. Start?`)) return;
    const Wd = 1080, Ht = 1080, cv = document.createElement("canvas");
    cv.width = Wd; cv.height = Ht;
    const ctx = cv.getContext("2d");
    const stream = cv.captureStream(30);
    record.ac ||= new AudioContext();
    record.dest ||= (() => { const s = record.ac.createMediaElementSource(au), d = record.ac.createMediaStreamDestination(); s.connect(d); s.connect(record.ac.destination); return d; })();
    await record.ac.resume();
    stream.addTrack(record.dest.stream.getAudioTracks()[0]);
    // H.264 and AAC by exact name first: plain "video/mp4" gave Opus audio in Chrome, which QuickTime and
    // older iPhones will not play
    const mime = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)) || "";
    const chunks = [];
    rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 3e6 } : {});
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const rate = au.playbackRate;
    rec.onstop = () => {
      clearInterval(timer); rec = null;
      delete au.dataset.rec;
      au.playbackRate = rate;
      $("w-rec").textContent = "Save as video";
      host.classList.remove("rec");
      if (!chunks.length) return;
      const blob = new Blob(chunks, { type: mime || "video/webm" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${B.file.replace(/\.m4a$/, "")}.${(mime || "webm").includes("mp4") ? "mp4" : "webm"}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    };
    au.dataset.rec = "1";
    if (au.readyState < 1) await new Promise((r) => au.addEventListener("loadedmetadata", r, { once: true }));
    au.pause(); au.currentTime = 0; au.playbackRate = 1;
    host.classList.add("rec");
    $("w-rec").textContent = "Stop recording";
    rec.start(1000);
    await au.play();
    const timer = setInterval(() => { if (!au.paused) { update(); frame(ctx, Wd, Ht); } }, 1000 / 30);
    au.addEventListener("ended", () => rec && rec.stop(), { once: true });
  }

  const svgCache = new Map();
  // the timeline as a picture, its colours taken from the page (an SVG drawn to a canvas has no CSS)
  function svgImage(el) {
    const key = `${shown}`;
    if (svgCache.has(key)) return svgCache.get(key);
    const src = el.syn, clone = src.cloneNode(true), a = src.querySelectorAll("*"), b = clone.querySelectorAll("*");
    const P = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-dasharray", "stroke-opacity", "opacity", "font-size", "font-weight", "font-family", "display"];
    a.forEach((n, i) => { const cs = getComputedStyle(n); b[i].setAttribute("style", P.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";")); });
    clone.querySelector(".w-cursor")?.remove();
    clone.setAttribute("width", src.viewBox.baseVal.width); clone.setAttribute("height", src.viewBox.baseVal.height);
    const im = new Image();
    im.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(clone));
    svgCache.set(key, im);
    return im;
  }

  const ink = () => getComputedStyle(document.body).color, bg = () => getComputedStyle(document.body).backgroundColor;
  function fit(img, x, y, w, h) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (!iw || !ih) return null;
    const s = Math.min(w / iw, h / ih), dw = iw * s, dh = ih * s, dx = x + (w - dw) / 2, dy = y + (h - dh) / 2;
    return [dx, dy, dw, dh];
  }
  function wrap(ctx, text, x, y, w, lh, max) {
    const words = String(text).split(/\s+/); let line = "", n = 0;
    for (const word of words) {
      const t = line ? line + " " + word : word;
      if (ctx.measureText(t).width > w && line) { ctx.fillText(line, x, y + n * lh); line = word; if (++n >= max) return n; } else line = t;
    }
    if (line && n < max) { ctx.fillText(line, x, y + n * lh); n++; }
    return n;
  }

  function frame(ctx, Wd, Ht) {
    const v = shown >= 0 ? W.views[shown] : null, el = layer, c = W.cues[cue];
    ctx.fillStyle = bg(); ctx.fillRect(0, 0, Wd, Ht);
    ctx.fillStyle = ink(); ctx.font = "600 22px -apple-system, Segoe UI, sans-serif"; ctx.textBaseline = "top";
    ctx.fillText(v?.title || "Salish Sea marine briefing", 24, 16);
    const top = 52, bot = Ht - 120, area = [24, top, Wd - 48, bot - top];
    if (v && el) {
      if (v.kind === "image" || v.kind === "loop" || v.kind === "radar") {
        const img = el.querySelector(".w-box > img") || el.querySelector("img");
        if (v.kind === "radar") { ctx.fillStyle = "#0d1620"; const r = fit({ width: v.w, height: v.h }, ...area); if (r) ctx.fillRect(...r); }
        const r = img && img.complete ? fit(img, ...area) : null;
        if (r) {
          if (v.kind === "radar") {
            ctx.save(); ctx.translate(r[0], r[1]); ctx.scale(r[2] / v.w, r[3] / v.h);
            ctx.strokeStyle = "#7fa8c8"; ctx.lineWidth = 1.2; ctx.stroke(new Path2D(v.coast.join(" "))); ctx.restore();
          }
          ctx.drawImage(img, ...r);
          (v.marks || []).forEach((m) => {
            const mx = r[0] + m.x * r[2], my = r[1] + m.y * r[3];
            ctx.strokeStyle = "#fff"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(mx, my, 11, 0, 7); ctx.stroke();
            ctx.strokeStyle = "#111"; ctx.lineWidth = 2; ctx.stroke();
            ctx.font = "600 16px sans-serif"; ctx.lineWidth = 4; ctx.strokeStyle = "#fff"; ctx.strokeText(m.name, mx + 14, my - 8); ctx.fillStyle = "#111"; ctx.fillText(m.name, mx + 14, my - 8);
          });
          const tl = el.querySelector(".w-time")?.textContent;
          if (tl) { ctx.font = "600 18px sans-serif"; ctx.fillStyle = "rgba(0,0,0,.6)"; ctx.fillRect(r[0], r[1], ctx.measureText(tl).width + 16, 28); ctx.fillStyle = "#fff"; ctx.fillText(tl, r[0] + 8, r[1] + 5); }
        }
      } else if (v.kind === "synoptic" && el.syn) {
        const im = svgImage(el), side = v.chart ? el.querySelector(".w-side img") : null;
        // the timeline across the top, the OPC chart under it (the user's layout, 2026-12-12)
        const sh = side ? Math.min(area[3] * 0.48, area[2] * 0.44) : area[3];
        const r = im.complete ? fit(im, area[0], area[1], area[2], sh) : null;
        if (r) {
          ctx.drawImage(im, ...r);
          if (el.win && c) {           // the cursor, moving through the span
            const f = Math.min(1, Math.max(0, (au.currentTime - c.t) / Math.max(1, c.e - c.t)));
            const x = el.X(el.win[0] + f * (el.win[1] - el.win[0])), vb = el.syn.viewBox.baseVal;
            const px = r[0] + (x / vb.width) * r[2];
            ctx.strokeStyle = "#d97706"; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(px, r[1]); ctx.lineTo(px, r[1] + r[3]); ctx.stroke();
          }
        }
        if (side && side.complete) { const q = fit(side, area[0], area[1] + sh + 10, area[2], area[3] - sh - 10); if (q) ctx.drawImage(side, ...q); }
      } else if (v.kind === "title") {
        ctx.fillStyle = ink(); ctx.textAlign = "center";
        ctx.font = "700 48px -apple-system, Segoe UI, sans-serif"; ctx.fillText(v.title, Wd / 2, Ht / 2 - 80);
        ctx.font = "24px -apple-system, Segoe UI, sans-serif"; ctx.fillText(v.sub, Wd / 2, Ht / 2 - 10);
        ctx.textAlign = "left";
      } else {
        ctx.fillStyle = ink(); ctx.font = "20px -apple-system, Segoe UI, sans-serif";
        if (v.kind !== "text") { ctx.font = "600 26px -apple-system, Segoe UI, sans-serif"; }
        const txt = v.kind === "text" ? v.lines.map((l) => (l.h ? l.h + ": " : "") + l.t).join("  ")
          : v.kind === "card" ? v.text : v.kind === "title" ? v.sub
          : v.kind === "alerts" ? (v.items.map((a) => `${a.event} for ${a.where}${a.until ? ", until " + a.until : ""}`).join(".  ") || "None in force for our waters.")
          : v.kind === "case" ? v.rows.slice(1).map((r) => `${r[0]}: today ${r[1]}, then ${r[2]}`).join(".  ") + (v.after?.length ? ".  Measured then: " + v.after.join(", ") : "") : "";
        wrap(ctx, txt, area[0] + 8, area[1] + 12, area[2] - 16, 30, Math.floor(area[3] / 30));
      }
    }
    // caption, credit and the disclaimer, always burnt in
    ctx.fillStyle = "rgba(0,0,0,.72)"; ctx.fillRect(0, bot + 6, Wd, 72);
    ctx.fillStyle = "#fff"; ctx.font = "22px -apple-system, Segoe UI, sans-serif";
    if (c) wrap(ctx, c.text, 24, bot + 14, Wd - 48, 28, 2);
    ctx.fillStyle = ink(); ctx.font = "14px -apple-system, Segoe UI, sans-serif";
    ctx.fillText((v?.credit ? v.credit + " · " : "") + "AI-written and AI-read; not an official forecast. Sources on the briefing page.", 24, Ht - 30);
  }
})();
