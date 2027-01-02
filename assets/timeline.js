/* The timeline archive (timeline.html, src/render/timeline_archive.py): every published synoptic
   timeline, one row per build (oldest at the top), over what the stations measured. Times are Pacific
   wall clock throughout ("YYYY-MM-DD HH:MM"), placed on a linear axis. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const D = JSON.parse($("ta-data").textContent);
  const NS = "http://www.w3.org/2000/svg";
  const H = 3600e3, DAY = 24 * H;
  const svg = $("ta-svg"), wrap = $("ta-wrap"), tip = $("ta-tip"), panel = $("ta-panel"), more = $("ta-more");

  const ms = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10), +s.slice(11, 13), +s.slice(14, 16));
  const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MO = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const clock = (d) => `${d.getUTCHours() % 12 || 12}${d.getUTCMinutes() ? ":" + String(d.getUTCMinutes()).padStart(2, "0") : ""} ${d.getUTCHours() < 12 ? "AM" : "PM"}`;
  const day = (t) => { const d = new Date(t); return `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}`; };
  const when = (t) => `${day(t)}, ${clock(new Date(t))}`;
  const span = (a, b) => (new Date(a).toISOString().slice(0, 10) === new Date(b).toISOString().slice(0, 10))
    ? `${day(a)}, ${clock(new Date(a))} to ${clock(new Date(b))}` : `${when(a)} to ${when(b)}`;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const hrs = (x) => { const h = Math.round(x / H); return Math.abs(h) >= 48 ? `${(Math.abs(h) / 24).toFixed(1)} days` : `${Math.abs(h)} h`; };

  // ---- the data, on the axis
  const NOW = ms(D.built);
  const runs = D.runs.map((r, i) => ({ ...r, i, t: ms(r.made),
    features: r.features.map((f) => ({ ...f, a: ms(f.start), b: ms(f.end) })),
    pattern: r.pattern.map((p) => ({ ...p, a: ms(p.start), b: ms(p.end) })) }));
  const FAMILY = { cold: "Fronts", occl: "Fronts", front: "Fronts", trough: "Fronts", warm: "Warm fronts", low: "Lows",
    high: "Highs and ridges", ridge: "Highs and ridges", ar: "Atmospheric rivers", outflow: "Outflow", offshore: "Outflow",
    cz: "Convergence zones", onshore: "Onshore pushes" };
  const FAMCLS = { "Fronts": "cold", "Warm fronts": "warm", "Lows": "low", "Highs and ridges": "high",
    "Atmospheric rivers": "ar", "Outflow": "outflow", "Convergence zones": "cz", "Onshore pushes": "onshore" };
  const STNS = Object.entries(D.measured).map(([id, s]) => {
    const st = D.stations.indexOf(s.name) + 1;
    const t0 = ms(s.start);
    return { id, name: s.name, st, t0, pres: s.pres, wdir: s.wdir, wspd: s.wspd, atmp: s.atmp };
  }).sort((a, b) => a.st - b.st);
  const LASTOBS = Math.max(...STNS.map((s) => { let i = s.pres.length - 1; while (i >= 0 && s.pres[i] == null) i--; return s.t0 + i * H; }));
  const FC = Object.fromEntries(Object.entries(D.forecast || {}).map(([n, pts]) => [n, pts.map(([t, v]) => [ms(t), v])]));
  const events = D.events.map((e) => ({ ...e, t: ms(e.time) }));
  const verdict = D.verdicts || {};
  const byTrack = {};
  runs.forEach((r) => r.features.forEach((f) => (byTrack[f.track] = byTrack[f.track] || []).push({ r, f })));

  // ---- state
  let days = 9, showAll = false, fam = null, pinned = null, hover = null;
  let detail = (() => { try { return localStorage.getItem("ta-detail"); } catch (e) { return null; } })()
    || (document.getElementById("ta-wrap").clientWidth < 640 ? "simple" : "detailed");
  let v0 = NOW - days * DAY * 0.35;
  const dark = () => document.documentElement.dataset.theme === "dark" ||
    (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);

  // ---- sunrise and sunset at Seattle (NOAA's approximation, to a minute or two), as Pacific wall clock
  const LAT = 47.61, LON = -122.33;
  function pacificOffset(t) {          // hours: -8 or -7, for the UTC instant t
    const p = new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hourCycle: "h23", day: "numeric" })
      .formatToParts(new Date(t));
    const h = +p.find((x) => x.type === "hour").value, d = +p.find((x) => x.type === "day").value;
    let off = h - new Date(t).getUTCHours();
    if (d !== new Date(t).getUTCDate()) off -= 24;
    return off > 0 ? off - 24 : off;
  }
  const sunCache = {};
  function sun(dayStart) {             // [sunrise, sunset] in wall-clock ms for the wall-clock day at dayStart
    if (sunCache[dayStart]) return sunCache[dayStart];
    const d = new Date(dayStart), n = Math.round((dayStart - Date.UTC(d.getUTCFullYear(), 0, 0)) / DAY);
    const rad = Math.PI / 180, B = 2 * Math.PI * (n - 81) / 364;
    const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);
    const decl = 23.44 * Math.sin(2 * Math.PI * (284 + n) / 365) * rad;
    const cosH = (Math.sin(-0.833 * rad) - Math.sin(LAT * rad) * Math.sin(decl)) / (Math.cos(LAT * rad) * Math.cos(decl));
    const half = Math.acos(Math.max(-1, Math.min(1, cosH))) / rad / 15;
    const tz = pacificOffset(dayStart + 20 * H);
    const noon = 12 - LON / 15 - eot / 60 + tz;
    return (sunCache[dayStart] = [dayStart + (noon - half) * H, dayStart + (noon + half) * H]);
  }

  // ---- drawing
  function el(tag, attrs, parent, text) {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    (parent || svg).appendChild(e);
    return e;
  }
  const OPAC = { weak: 0.45, moderate: 0.7, strong: 0.92 };
  let geo = null;

  const AREAS = D.areas || [];
  const ZONES = (D.zones || []).map((z) => ({ ...z, a: ms(z.start), b: ms(z.end) }));
  const ADV = Object.fromEntries(Object.entries(D.advisories || {}).map(([k, v]) => [k, v.map((q) => ({ ...q, a: ms(q.start), b: ms(q.end) }))]));
  const SEAS = Object.entries(D.seas || {}).map(([id, s]) => ({ id, name: s.name, t0: ms(s.start), v: s.wvht }));
  const RAIN = Object.entries(D.rain || {}).map(([id, s]) => ({ id, name: s.name, area: s.area, t0: ms(s.start), v: s.inches }));
  const RAINMAX = (() => {          // the wettest airport each hour, for Simple
    if (!RAIN.length) return null;
    const t0 = RAIN[0].t0, n = Math.max(...RAIN.map((r) => r.v.length));
    const v = [], who = [];
    for (let i = 0; i < n; i++) {
      let best = null, w = null;
      RAIN.forEach((r) => { const q = r.v[i]; if (q != null && (best == null || q > best)) { best = q; w = r.name; } });
      v.push(best); who.push(w);
    }
    return { t0, v, who };
  })();
  const SEA_STYLE = { "46041": ["var(--ink)", null, 1.6], "46087": ["var(--ink-2)", null, 1.3], "46088": ["var(--ink-3)", "4 3", 1.3] };
  const VERD = { inside: "var(--ok)", above: "var(--syn-warm)", below: "var(--syn-cold)" };
  const VWORD = { inside: "inside the forecast range", above: "stronger than forecast", below: "lighter than forecast" };
  const SHORT = { "Coast": "Coast", "Strait": "Strait", "Northern waters": "North", "Puget Sound": "Sound" };
  const ADVORDER = { sca: 0, gale: 1, storm: 2 };
  // one line from hourly values (None breaks it), clipped to what is near the view
  function series(t0, vals, fx, fy, t1, t2) {
    let d = "", pen = false;
    vals.forEach((v, i) => {
      const t = t0 + i * H;
      if (t < t1 || t > t2 || v == null) { pen = false; return; }
      d += `${pen ? "L" : "M"}${fx(t).toFixed(1)},${fy(v).toFixed(1)}`; pen = true;
    });
    return d;
  }
  // the six stations' average where at least three report
  const MEAN = (() => {
    if (!STNS.length) return null;
    const t0 = Math.min(...STNS.map((s) => s.t0)), n = Math.max(...STNS.map((s) => s.t0 + s.pres.length * H)) - t0;
    const v = [];
    for (let i = 0; i < n / H; i++) {
      const got = STNS.map((s) => s.pres[(t0 + i * H - s.t0) / H]).filter((q) => q != null);
      v.push(got.length >= 3 ? got.reduce((a, b) => a + b, 0) / got.length : null);
    }
    return { t0, v };
  })();
  const FCMEAN = (() => {
    const lists = Object.values(FC);
    if (!lists.length) return [];
    const by = {};
    lists.forEach((pts) => pts.forEach(([t, v]) => (by[t] = by[t] || []).push(v)));
    return Object.entries(by).filter(([, vs]) => vs.length >= 3).map(([t, vs]) => [+t, vs.reduce((a, b) => a + b, 0) / vs.length]).sort((a, b) => a[0] - b[0]);
  })();

  function draw() {
    const W = Math.max(320, wrap.clientWidth), phone = W < 640, simple = detail === "simple";
    const G = phone ? 64 : 124, R = W - 10, span_ = days * DAY;
    const x = (t) => G + (t - v0) / span_ * (R - G);
    // the runs that drew the window: every build made in it (or the day before), so a wider or
    // earlier window brings its own runs; never fewer than the last `keep` made before its end
    const keep = simple ? 4 : 8, w1 = v0 + span_;
    let vis = runs.filter((r) => r.t >= v0 - DAY && r.t <= w1);
    if (vis.length < keep) vis = runs.filter((r) => r.t <= w1).slice(-keep);
    if (!vis.length) vis = runs.slice(-keep);
    if (showAll) vis = runs;
    const newest = runs[runs.length - 1];
    const TOP = simple ? 2 : 9;
    const ROW = simple ? (phone ? 26 : 30) : (phone ? 34 : 40), GAP = phone ? 14 : 20, NEWROW = phone ? 52 : 62;
    let y = 40;
    const rowY = new Map();
    vis.forEach((r) => { const h = r === newest ? NEWROW : ROW; rowY.set(r.i, [y, h]); y += h + GAP; });
    let Y = y - GAP + 50;               // room for three lanes of trough labels
    const P = {};
    const add = (name, h, gap) => { P[name] = [Y, h]; Y += h + gap; };
    add("pres", phone ? 96 : (simple ? 110 : 130), 26);
    if (ZONES.length || Object.keys(ADV).length) {
      if (simple) add("zones1", 16, 22); else add("zones", AREAS.length * 17, 22);
    }
    if (RAIN.length) { if (simple) add("rain1", 20, 18); else add("rain", RAIN.length * 15, 18); }
    if (!simple) {
      add("wind", 36, 18);
      if (SEAS.length) add("seas", phone ? 46 : 60, 18);
      add("temp", phone ? 52 : 70, 18);
    }
    const END = Y - 18, HEIGHT = END + 20, PY = P.pres[0], PH = P.pres[1];
    svg.setAttribute("viewBox", `0 0 ${W} ${HEIGHT}`);
    svg.setAttribute("height", HEIGHT);
    while (svg.lastChild && svg.lastChild.tagName !== "title") svg.removeChild(svg.lastChild);
    const ink = "var(--ink)", ink2 = "var(--ink-2)", ink3 = "var(--ink-3)", line = "var(--line)";
    const defs = el("defs", {});
    const cp = el("clipPath", { id: "ta-clip" }, defs);
    el("rect", { x: G, y: 0, width: R - G, height: HEIGHT }, cp);
    const plot = el("g", { "clip-path": "url(#ta-clip)" });
    const t1 = v0 - DAY, t2 = v0 + span_ + DAY, inView = (t) => t >= v0 && t <= v0 + span_;
    const title = (yy, big, small) => {
      if (phone) { el("text", { x: 8, y: yy - 6, "font-size": 10.5, fill: ink, "font-weight": 500 }, svg, small || big); return; }
      el("text", { x: 8, y: yy + 11, "font-size": 12, fill: ink, "font-weight": 500 }, svg, big);
      if (small) el("text", { x: 8, y: yy + 25, "font-size": 11, fill: ink2 }, svg, small);
    };

    // nights (behind what was measured), then days and their grid
    const first = Math.floor(v0 / DAY) * DAY - DAY;
    for (let d0 = first; d0 < v0 + span_ + DAY; d0 += DAY) {
      const [, set] = sun(d0), [rise2] = sun(d0 + DAY);
      el("rect", { x: x(set), y: PY - 2, width: Math.max(0, x(rise2) - x(set)), height: END - PY + 4, fill: ink, "fill-opacity": dark() ? 0.07 : 0.045 }, plot);
      el("rect", { x: x(set), y: 22, width: Math.max(0, x(rise2) - x(set)), height: 4, fill: ink, "fill-opacity": 0.18 }, plot);
      el("line", { x1: x(d0), x2: x(d0), y1: 26, y2: END, stroke: line, "stroke-width": 1 }, plot);
      const mid = x(d0 + 12 * H), px = (R - G) / days, d = new Date(d0);
      if (mid > G + 12 && mid < R - 12 && (px >= 30 || Math.round(d0 / DAY) % 2 === 0)) {
        el("text", { x: mid, y: 16, "text-anchor": "middle", "font-size": phone ? 11 : 12, fill: ink, "font-weight": 500 }, svg,
          px >= 96 ? `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MO[d.getUTCMonth()]}` : px >= 60 ? `${WD[d.getUTCDay()]} ${d.getUTCDate()}` : String(d.getUTCDate()));
      }
      if (!phone) for (const hh of [6, 12, 18]) el("line", { x1: x(d0 + hh * H), x2: x(d0 + hh * H), y1: 24, y2: 30, stroke: ink3 }, plot);
    }

    // each run: what was already past when it was made, its flow aloft, its systems
    const ribbons = el("g", {}, plot), bars = el("g", {}, plot), marks = el("g", {}, plot);
    const pos = {};
    vis.forEach((r) => {
      const [ry, rh] = rowY.get(r.i);
      const isNew = r === newest;
      el("rect", { x: G, y: ry - 2, width: Math.max(0, x(r.t) - G), height: rh + 4, fill: ink, "fill-opacity": dark() ? 0.07 : 0.04 }, bars);
      if (!simple) r.pattern.forEach((p, k) => {
        const b = el("rect", { x: x(p.a), y: ry, width: Math.max(1, x(p.b) - x(p.a) - 1), height: 6, rx: 2,
          style: `fill:var(--syn-${p.cls})`, "fill-opacity": 0.55 }, bars);
        Object.assign(b.dataset, { kind: "pattern", row: r.i, p: k, tr: "pattern" });
      });
      const lanes = [], laneH = isNew ? 16 : (phone ? 7 : 9), laneGap = isNew ? 3 : 2;
      r.features.forEach((f, k) => {
        let ln = 0;
        while (lanes[ln] != null && lanes[ln] > f.a) ln++;
        lanes[ln] = f.b;
        const maxLanes = Math.max(1, Math.floor((rh - TOP) / (laneH + laneGap)));
        if (ln >= maxLanes) ln = maxLanes - 1;
        const by = ry + TOP + ln * (laneH + laneGap), x1 = x(f.a), x2 = Math.max(x1 + 3, x(f.b) - 1);
        const famOn = !fam || FAMILY[f.cls] === fam;
        const b = el("rect", { x: x1, y: by, width: x2 - x1, height: laneH, rx: 2.5,
          style: `fill:var(--syn-${f.cls});stroke:var(--syn-${f.cls})`, "fill-opacity": famOn ? (OPAC[f.strength] || 0.7) : 0.1,
          "stroke-width": f.confidence === "low" ? 1.2 : 0, "stroke-dasharray": f.confidence === "low" ? "3 2" : null,
          "stroke-opacity": famOn ? 1 : 0.15, class: "ta-bar" }, bars);
        Object.assign(b.dataset, { kind: "feature", row: r.i, f: k, tr: f.track });
        if (isNew && x2 - x1 > 46) {
          const room = Math.floor((x2 - x1 - 8) / 6.3), lab = f.label.length > room ? f.label.slice(0, Math.max(0, room - 1)) + "…" : f.label;
          const t = el("text", { x: x1 + 5, y: by + laneH - 4.5, "font-size": 11, fill: "#fff", "font-weight": 500, "pointer-events": "none",
            "fill-opacity": famOn ? 1 : 0.2 }, bars, lab);
          t.dataset.tr = f.track;
        }
        (pos[f.track] = pos[f.track] || []).push({ x1, x2, y1: by, y2: by + laneH, cls: f.cls, fam: FAMILY[f.cls] });
        const v = verdict[f.track];
        if (v && v.run === r.made) {
          const ok = v.hours === 0;
          el("text", { x: x2 + 3, y: by + laneH - 1, "font-size": 10, fill: ok ? "var(--ok)" : "var(--warn-ink)", "font-weight": 600 },
            marks, v.hours == null ? "dry?" : ok ? "✓" : (v.hours > 0 ? `+${v.hours}h` : `${v.hours}h`));
        }
      });
    });
    Object.entries(pos).forEach(([tr, ps]) => {
      for (let k = 1; k < ps.length; k++) {
        const a = ps[k - 1], b = ps[k], m = (a.y2 + b.y1) / 2;
        const famOn = !fam || a.fam === fam;
        const p = el("path", { d: `M${a.x1},${a.y2} L${a.x2},${a.y2} C${a.x2},${m} ${b.x2},${m} ${b.x2},${b.y1} L${b.x1},${b.y1} C${b.x1},${m} ${a.x1},${m} ${a.x1},${a.y2} Z`,
          style: `fill:var(--syn-${b.cls})`, "fill-opacity": famOn ? 0.16 : 0.03, class: "ta-rib" }, ribbons);
        p.dataset.tr = tr;
      }
    });
    let pts = "";
    vis.forEach((r) => {
      const [ry, rh] = rowY.get(r.i), cx = x(r.t), cy = ry + rh / 2;
      pts += `${cx},${cy} `;
      el("path", { d: `M${cx},${cy - 5} L${cx + 4},${cy} L${cx},${cy + 5} L${cx - 4},${cy} Z`, fill: ink, stroke: "var(--bg)", "stroke-width": 1.5 }, marks);
    });
    el("polyline", { points: pts, fill: "none", stroke: ink2, "stroke-width": 1, "stroke-dasharray": "2 3" }, ribbons);
    vis.forEach((r) => {
      const [ry, rh] = rowY.get(r.i), d = new Date(r.t), cy = ry + rh / 2;
      const g = el("g", { class: "ta-runlab", style: "cursor:pointer" });
      g.dataset.row = r.i;
      el("rect", { x: 0, y: ry - 2, width: G - 4, height: rh + 4, fill: "transparent" }, g);
      el("text", { x: 8, y: cy - 2, "font-size": phone ? 10.5 : 12, fill: ink, "font-weight": r === newest ? 600 : 500 }, g,
        phone ? `${WD[d.getUTCDay()]} ${d.getUTCDate()}` : day(r.t));
      el("text", { x: 8, y: cy + 11, "font-size": phone ? 10 : 11, fill: ink2 }, g,
        clock(d) + (r.kind === "manual" ? " · extra" : r.kind === "this build" ? " · this build" : "") + (r.carried ? " · kept" : ""));
    });

    // measured pressure: six stations, or their average; this build's model forecast dashed after
    let lo = 1e9, hi = -1e9;
    const widen = (v) => { lo = Math.min(lo, v); hi = Math.max(hi, v); };
    if (simple && MEAN) MEAN.v.forEach((v, i) => { if (v != null && inView(MEAN.t0 + i * H)) widen(v); });
    else STNS.forEach((s) => s.pres.forEach((v, i) => { if (v != null && inView(s.t0 + i * H)) widen(v); }));
    (simple ? [FCMEAN] : Object.values(FC)).forEach((ps) => ps.forEach(([t, v]) => { if (t > LASTOBS && inView(t)) widen(v); }));
    if (lo > hi) { lo = 1005; hi = 1025; }
    lo = Math.floor((lo - 1) / 5) * 5; hi = Math.ceil((hi + 1) / 5) * 5;
    const py = (v) => PY + PH - (v - lo) / (hi - lo) * PH;
    title(PY, "Measured", simple ? (phone ? "hPa, average" : "hPa, average") : (phone ? "hPa" : "pressure, hPa"));
    for (let v = lo; v <= hi; v += (phone && hi - lo > 20 ? 10 : 5)) {
      el("line", { x1: G, x2: R, y1: py(v), y2: py(v), stroke: line }, plot);
      el("text", { x: G - 5, y: py(v) + 4, "font-size": 10, fill: ink2, "text-anchor": "end" }, svg, v);
    }
    if (simple && MEAN) {
      const d = series(MEAN.t0, MEAN.v, x, py, t1, t2);
      if (d) el("path", { d, fill: "none", stroke: ink, "stroke-width": 2.2, "stroke-linejoin": "round" }, plot);
      const fp = FCMEAN.filter(([t]) => t >= LASTOBS && t >= t1 && t <= t2);
      if (fp.length > 1) el("path", { d: fp.map(([t, v], k) => `${k ? "L" : "M"}${x(t).toFixed(1)},${py(v).toFixed(1)}`).join(""),
        fill: "none", stroke: ink, "stroke-width": 1.8, "stroke-dasharray": "5 4", "stroke-opacity": 0.7 }, plot);
    } else {
      STNS.forEach((s) => {
        const d = series(s.t0, s.pres, x, py, t1, t2);
        if (d) el("path", { d, fill: "none", style: `stroke:var(--syn-st${s.st})`, "stroke-width": 1.6, "stroke-linejoin": "round" }, plot);
        const fp = (FC[s.name] || []).filter(([t]) => t >= LASTOBS && t >= t1 && t <= t2);
        if (fp.length > 1) el("path", { d: fp.map(([t, v], k) => `${k ? "L" : "M"}${x(t).toFixed(1)},${py(v).toFixed(1)}`).join(""),
          fill: "none", style: `stroke:var(--syn-st${s.st})`, "stroke-width": 1.4, "stroke-dasharray": "5 4", "stroke-opacity": 0.85 }, plot);
      });
    }
    if (x(LASTOBS) < R && x(LASTOBS) > G) {
      el("line", { x1: x(LASTOBS), x2: x(LASTOBS), y1: PY, y2: END, stroke: ink3, "stroke-width": 1 }, plot);
      el("text", { x: x(LASTOBS) + 5, y: PY + PH - 5, "font-size": 10.5, fill: ink2 }, plot, "model forecast, dashed →");
      el("text", { x: x(LASTOBS) - 5, y: PY + PH - 5, "font-size": 10.5, fill: ink2, "text-anchor": "end" }, plot, "← measured");
    }

    // the wind against the NWS zone forecast made about a day ahead, under the advisories in force
    const advBand = (list, yy, h, key) => list.slice().sort((a, b) => ADVORDER[a.cls] - ADVORDER[b.cls]).forEach((q) => {
      if (q.b < t1 || q.a > t2) return;
      const b = el("rect", { x: x(q.a), y: yy, width: Math.max(2, x(q.b) - x(q.a)), height: h, rx: 1.5,
        style: `fill:var(--${q.cls}-line)`, "fill-opacity": 0.9 }, plot);
      b.dataset.adv = `${key}: ${q.event}, ${span(q.a, q.b)}`;
    });
    const zoneBlock = (z, yy, h, idx, list) => {
      if (z.b < t1 || z.a > t2) return;
      const x1 = x(z.a) + 0.5, w = Math.max(2, x(z.b) - x(z.a) - 1);
      const b = el("rect", { x: x1, y: yy, width: w, height: h, rx: 2, style: `fill:${VERD[z.verdict]}`, "fill-opacity": 0.75 }, plot);
      if (list) b.dataset.zones = list; else b.dataset.zone = idx;
      if (w > 24 && h >= 9) el("text", { x: x1 + w / 2, y: yy + h - 2, "font-size": 9, fill: "#fff", "text-anchor": "middle", "pointer-events": "none", "font-weight": 600 }, plot, z.obs);
    };
    if (P.zones) {
      const [zy] = P.zones;
      if (!phone) el("text", { x: 8, y: zy - 7, "font-size": 12, fill: ink, "font-weight": 500 }, svg, "Wind vs forecast");
      else el("text", { x: 8, y: zy - 6, "font-size": 10.5, fill: ink, "font-weight": 500 }, svg, "Wind vs fcst");
      AREAS.forEach((area, k) => {
        const ry = zy + k * 17;
        el("text", { x: G - 6, y: ry + 12, "font-size": 10.5, fill: ink2, "text-anchor": "end" }, svg, phone ? SHORT[area] || area : area);
        el("line", { x1: G, x2: R, y1: ry + 15.5, y2: ry + 15.5, stroke: line, "stroke-dasharray": "1 3" }, plot);
        advBand(ADV[area] || [], ry, 4, area);
        ZONES.forEach((z, i) => { if (z.area === area) zoneBlock(z, ry + 5, 10, i); });
      });
    }
    if (P.zones1) {
      const [zy] = P.zones1;
      title(zy - 2, phone ? "Wind vs fcst" : "Wind vs forecast");
      const all = Object.entries(ADV).flatMap(([area, l]) => l.map((q) => ({ ...q, area })));
      advBand(all, zy, 4, "Advisory");
      const per = {};
      ZONES.forEach((z, i) => (per[z.start] = per[z.start] || []).push(i));
      Object.values(per).forEach((ix) => {
        const zs = ix.map((i) => ZONES[i]);
        const v = zs.some((z) => z.verdict === "above") ? "above" : zs.some((z) => z.verdict === "below") ? "below" : "inside";
        zoneBlock({ ...zs[0], verdict: v, obs: Math.max(...zs.map((z) => z.obs)) }, zy + 5, 11, null, ix.join(","));
      });
    }

    // rain each hour at the airports (inches; the scale tops out at 0.3 in an hour)
    const rainRow = (t0, vals, yy, h, who) => vals.forEach((v, i) => {
      const t = t0 + i * H;
      if (v == null || v <= 0 || t < t1 || t > t2) return;
      const bh = Math.max(1.5, Math.min(v, 0.3) / 0.3 * h), w = Math.max(1.5, x(t) - x(t - H) - 0.6);
      const b = el("rect", { x: x(t - H), y: yy + h - bh, width: w, height: bh, style: "fill:var(--syn-ar)", "fill-opacity": v < 0.01 ? 0.45 : 0.9 }, plot);
      b.dataset.rain = `${typeof who === "string" ? who : who[i]}, ${when(t - H)} to ${clock(new Date(t))}: ${v < 0.01 ? "a trace" : v.toFixed(2) + " in"}`;
    });
    if (P.rain) {
      const [ry0] = P.rain;
      if (!phone) el("text", { x: 8, y: ry0 - 7, "font-size": 12, fill: ink, "font-weight": 500 }, svg, "Rain, each hour");
      else el("text", { x: 8, y: ry0 - 6, "font-size": 10.5, fill: ink, "font-weight": 500 }, svg, "Rain");
      RAIN.forEach((r, k) => {
        const yy = ry0 + k * 15;
        el("text", { x: G - 6, y: yy + 11, "font-size": 10.5, fill: ink2, "text-anchor": "end" }, svg, r.name);
        el("line", { x1: G, x2: R, y1: yy + 13.5, y2: yy + 13.5, stroke: line, "stroke-dasharray": "1 3" }, plot);
        rainRow(r.t0, r.v, yy, 13, r.name);
      });
    }
    if (P.rain1 && RAINMAX) {
      title(P.rain1[0] - 2, "Rain", phone ? null : "wettest airport");
      el("line", { x1: G, x2: R, y1: P.rain1[0] + 18.5, y2: P.rain1[0] + 18.5, stroke: line, "stroke-dasharray": "1 3" }, plot);
      rainRow(RAINMAX.t0, RAINMAX.v, P.rain1[0], 18, RAINMAX.who);
    }

    // wind: arrows pointing where it blows, every 3 h, at West Point and the Neah Bay buoy
    if (P.wind) [["WPOW1", "West Point"], ["46087", "Neah Bay"]].forEach(([id, name], k) => {
      const s = STNS.find((q) => q.id === id), cy = P.wind[0] + 9 + k * 18;
      el("text", { x: 8, y: cy + 4, "font-size": phone ? 10 : 11, fill: ink2 }, svg, phone ? (k ? "Wind Neah" : "Wind W Pt") : `Wind, ${name}`);
      if (!s) return;
      const step = days > 10 ? 6 : 3;
      s.wdir.forEach((d, i) => {
        const t = s.t0 + i * H, sp = s.wspd[i];
        if (d == null || sp == null || !inView(t) || (new Date(t).getUTCHours() % step)) return;
        const L = 4 + Math.min(sp, 40) / 40 * 12, a = (d + 180) * Math.PI / 180, cx = x(t);
        const dx = Math.sin(a) * L / 2, dy = -Math.cos(a) * L / 2;
        const col = sp >= 34 ? "var(--gale-ink)" : sp >= 21 ? "var(--sca-ink)" : ink2;
        const ln = el("line", { x1: cx - dx, y1: cy - dy, x2: cx + dx, y2: cy + dy, stroke: col, "stroke-width": sp >= 21 ? 2 : 1.4, "stroke-linecap": "round" }, plot);
        const hx = cx + dx, hy = cy + dy, ah = 3.2, a1 = a + 2.6, a2 = a - 2.6;
        el("path", { d: `M${hx},${hy} L${hx + Math.sin(a1) * ah},${hy - Math.cos(a1) * ah} M${hx},${hy} L${hx + Math.sin(a2) * ah},${hy - Math.cos(a2) * ah}`,
          stroke: col, "stroke-width": 1.4, "stroke-linecap": "round", fill: "none" }, plot);
        ln.dataset.wind = `${name} ${when(t)}: ${Math.round(sp)} kt from ${["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.floor(((d + 22.5) % 360) / 45)]}`;
      });
    });

    // seas at the buoys, feet
    if (P.seas) {
      const [sy, sh] = P.seas;
      let top = 4;
      SEAS.forEach((s) => s.v.forEach((v, i) => { if (v != null && inView(s.t0 + i * H)) top = Math.max(top, v); }));
      top = Math.ceil(top / 4) * 4;
      const fy = (v) => sy + sh - v / top * sh;
      title(sy, "Seas, ft", phone ? null : "buoys");
      for (let v = 0; v <= top; v += top > 12 ? 8 : 4) {
        el("line", { x1: G, x2: R, y1: fy(v), y2: fy(v), stroke: line, "stroke-dasharray": "1 3" }, plot);
        el("text", { x: G - 5, y: fy(v) + 4, "font-size": 10, fill: ink2, "text-anchor": "end" }, svg, v);
      }
      const labs = [];
      SEAS.forEach((s) => {
        const [col, dash, wdt] = SEA_STYLE[s.id] || [ink2, null, 1.3];
        const d = series(s.t0, s.v, x, fy, t1, t2);
        if (d) el("path", { d, fill: "none", stroke: col, "stroke-width": wdt, "stroke-dasharray": dash, "stroke-linejoin": "round" }, plot);
        let last = null;
        s.v.forEach((v, i) => { const t = s.t0 + i * H; if (v != null && inView(t)) last = [t, v]; });
        if (last && x(last[0]) > G + 60) labs.push({ x: x(last[0]) + 4, y: fy(last[1]) + 3, col, name: s.name });
      });
      labs.sort((a, b) => a.y - b.y).forEach((l, k) => {          // names beside the line ends, never on each other
        if (k && l.y < labs[k - 1].y + 11) l.y = labs[k - 1].y + 11;
        el("text", { x: l.x, y: l.y, "font-size": 10, fill: l.col }, plot, l.name);
      });
    }

    // air temperature
    if (P.temp) {
      const [TY, TH] = P.temp;
      let tlo = 1e9, thi = -1e9;
      STNS.forEach((s) => s.atmp.forEach((v, i) => { if (v != null && inView(s.t0 + i * H)) { tlo = Math.min(tlo, v); thi = Math.max(thi, v); } }));
      title(TY, phone ? "Air °C" : "Air temperature", phone ? null : "°C");
      if (tlo <= thi) {
        tlo = Math.floor(tlo - 0.5); thi = Math.ceil(thi + 0.5);
        const ty = (v) => TY + TH - (v - tlo) / (thi - tlo) * TH;
        const stepT = thi - tlo > 12 ? 5 : 2;
        for (let v = Math.ceil(tlo / stepT) * stepT; v <= thi; v += stepT) {
          el("line", { x1: G, x2: R, y1: ty(v), y2: ty(v), stroke: line, "stroke-dasharray": "1 3" }, plot);
          el("text", { x: G - 5, y: ty(v) + 4, "font-size": 10, fill: ink2, "text-anchor": "end" }, svg, v);
        }
        STNS.forEach((s) => {
          const d = series(s.t0, s.atmp, x, ty, t1, t2);
          if (d) el("path", { d, fill: "none", style: `stroke:var(--syn-st${s.st})`, "stroke-width": 1.3, "stroke-opacity": 0.85 }, plot);
        });
      }
    }

    // measured pressure troughs: a line through everything, labelled above the pressure
    // their labels in up to three lanes, so close troughs (a 2-week window on a phone) do not run
    // together; one that fits nowhere keeps just its line, and its full text in the table view
    const laneEnd = [-1e9, -1e9, -1e9];
    events.forEach((e, i) => {
      const ex = x(e.t);
      if (ex < G || ex > R) return;
      el("line", { x1: ex, x2: ex, y1: 30, y2: END, stroke: ink2, "stroke-width": 1.2, "stroke-dasharray": "5 4" }, plot);
      const w = (e.wind || []).filter((q) => Math.abs(q.turn) >= 30).sort((a, b) => Math.abs(b.turn) - Math.abs(a.turn))[0];
      const lab = `▼ ${Math.round(e.low_hpa)}` + (w ? ` · ${w.from}→${w.to}` : "") + (e.dtemp != null && Math.abs(e.dtemp) >= 1 ? ` · ${e.dtemp > 0 ? "+" : "−"}${Math.abs(Math.round(e.dtemp))}°` : "");
      let lane = laneEnd.findIndex((end) => end < ex);
      let text = lab;
      if (lane < 0) { text = `▼ ${Math.round(e.low_hpa)}`; lane = laneEnd.findIndex((end) => end < ex); }
      if (lane < 0) return;
      laneEnd[lane] = ex + 4 + text.length * 6.2 + 6;
      const t = el("text", { x: ex + 4, y: PY - 8 - lane * 12, "font-size": 10.5, fill: ink, "font-weight": 500, class: "ta-ev" }, plot, text);
      t.dataset.ev = i;
    });
    if (x(NOW) >= G && x(NOW) <= R) {
      el("line", { x1: x(NOW), x2: x(NOW), y1: 24, y2: END, stroke: "var(--syn-st5)", "stroke-width": 1.5 }, plot);
      el("text", { x: x(NOW) + 4, y: 34, "font-size": 10.5, fill: "var(--syn-st5)", "font-weight": 500 }, plot, "now");
    }
    geo = { x, G, R };
    applyHighlight();
    const sw = (c, w = ".9rem", h = ".55rem") => `<i style="display:inline-block;width:${w};height:${h};border-radius:2px;vertical-align:middle;background:${c}"></i>`;
    const parts = [];
    if (showAll || runs.length > vis.length) parts.push(`<button type="button" id="ta-all" class="linkish">${showAll ? "Show only the runs made in view" : `Show all ${runs.length} runs`}</button>`);
    parts.push(simple ? `${sw("var(--ink)", ".9rem", "2px")} pressure, average of six stations`
      : STNS.map((s) => `<span style="white-space:nowrap">${sw(`var(--syn-st${s.st})`, ".9rem", "2px")} ${esc(s.name)}</span>`).join(" &nbsp;"));
    if (P.zones || P.zones1) parts.push(`Wind vs the NWS zone forecast a day ahead: ${sw(VERD.inside)} inside its range ${sw(VERD.above)} stronger ${sw(VERD.below)} lighter`
      + (RAIN.length ? ` · ${sw("var(--syn-ar)", ".45rem", ".7rem")} rain at the airports (full bar 0.3 in an hour)` : "")
      + ` · advisories ${sw("var(--sca-line)", ".9rem", ".3rem")} small craft ${sw("var(--gale-line)", ".9rem", ".3rem")} gale ${sw("var(--storm-line)", ".9rem", ".3rem")} storm`);
    more.innerHTML = parts.join("<br>");
    const all = $("ta-all");
    if (all) all.onclick = () => { showAll = !showAll; draw(); };
  }

  // ---- highlight one system through the runs
  function applyHighlight() {
    const tr = pinned != null ? pinned : hover;
    svg.querySelectorAll("[data-tr]").forEach((e) => {
      if (tr == null) { e.style.opacity = ""; return; }
      e.style.opacity = String(e.dataset.tr) === String(tr) ? "1" : "0.25";
      if (e.classList.contains("ta-rib") && String(e.dataset.tr) === String(tr)) e.setAttribute("fill-opacity", 0.38);
    });
    if (tr == null) svg.querySelectorAll(".ta-rib").forEach((e) => e.setAttribute("fill-opacity", !fam ? 0.16 : e.getAttribute("fill-opacity")));
  }

  function tipAt(evt, html) {
    tip.innerHTML = html;
    tip.classList.add("on");
    const r = wrap.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    let left = evt.clientX - r.left + 14, top = evt.clientY - r.top + 14;
    if (left + w > r.width - 6) left = evt.clientX - r.left - w - 14;
    if (top + h > r.height - 6) top = evt.clientY - r.top - h - 10;
    tip.style.left = Math.max(6, left) + "px";
    tip.style.top = Math.max(6, top) + "px";
  }

  function featureTip(r, f) {
    const v = verdict[f.track];
    return `<b>${esc(f.label)}</b><span class="muted">${esc(f.kind)}${f.strength ? ", " + esc(f.strength) : ""}${f.confidence === "low" ? ", low confidence" : ""}</span><br>`
      + `${esc(span(f.a, f.b))}<br><span class="muted">In the run of ${esc(when(r.t))}</span>`
      + (f.note ? `<br>${esc(f.note)}` : "") + (f.model_note ? `<br><span class="muted">${esc(f.model_note)}</span>` : "")
      + (f.also && f.also.length ? `<br><span class="muted">Also described as: ${esc(f.also.join(", "))}</span>` : "")
      + (f.gfs ? `<br><span class="muted">${esc(f.gfs)}</span>` : "")
      + (v && v.run === r.made ? `<br><b style="margin-top:.3rem">${esc(v.word)}</b>${esc(v.text)}` : "")
      + `<br><span class="muted">Click to follow it through the runs.</span>`;
  }

  // ---- the panel under the chart: one system's history, or one run's timeline
  function history(tr) {
    const items = byTrack[tr];
    if (!items) { panel.innerHTML = ""; return; }
    const lastF = items[items.length - 1].f, firstI = items[0];
    const mid = (f) => (f.a + f.b) / 2;
    let rows = "", prev = null;
    items.forEach(({ r, f }) => {
      let change = "first seen";
      if (prev) {
        const d = mid(f) - mid(prev), len = (f.b - f.a) - (prev.b - prev.a);
        change = Math.abs(d) < 3 * H ? `<span class="ta-held">held</span>` : `<span class="${d > 0 ? "ta-late" : "ta-early"}">${hrs(d)} ${d > 0 ? "later" : "earlier"}</span>`;
        if (Math.abs(len) >= 6 * H) change += `, ${hrs(len)} ${len > 0 ? "longer" : "shorter"}`;
        if (f.kind !== prev.kind) change += `, now “${esc(f.kind)}”`;
      }
      if (f.change) change += `<div class="muted">${esc(f.change)}</div>`;
      rows += `<tr><td>${esc(when(r.t))}</td><td>${esc(f.label)}</td><td>${esc(span(f.a, f.b))}</td><td class="ta-shift">${change}</td><td>${esc(f.strength || "")}</td></tr>`;
      prev = f;
    });
    const drift = mid(lastF) - mid(firstI.f);
    const v = verdict[tr];
    panel.innerHTML = `<h2><span class="syn-chip" style="display:inline-block;width:.8rem;height:.8rem;border-radius:3px;vertical-align:-1px;background:var(--syn-${lastF.cls})"></span> ${esc(lastF.label)}</h2>`
      + `<p>${items.length === 1 ? `In one run so far (${esc(when(firstI.r.t))}).`
        : `In ${items.length} runs, first in the run of ${esc(when(firstI.r.t))}. Since then its middle has moved `
          + (Math.abs(drift) < 3 * H ? "less than 3 hours." : `${hrs(drift)} ${drift > 0 ? "later" : "earlier"}.`)}</p>`
      + (v ? `<p class="ta-verdict"><strong>${esc(v.word)}</strong> in the last run before it (${esc(when(ms(v.run)))}). ${esc(v.text)}</p>` : "")
      + `<table class="ta-hist"><thead><tr><th>Run</th><th>Named</th><th>When</th><th>Change</th><th>Strength</th></tr></thead><tbody>${rows}</tbody></table>`
      + (lastF.note ? `<p class="muted" style="margin-top:.6rem">Latest note: ${esc(lastF.note)}</p>` : "")
      + `<p><button type="button" class="linkish" id="ta-clear">Clear</button></p>`;
    $("ta-clear").onclick = () => { pinned = null; panel.innerHTML = ""; applyHighlight(); };
  }

  function changeList(ch) {
    if (!ch) return "";
    const li = [];
    let held = 0;
    (ch.systems || []).forEach((c) => {
      if (c.what === "held" && !c.why) { held++; return; }
      li.push(`<li><b>${esc(c.label)}</b>: ${esc(c.what)}${c.why ? ". " + esc(c.why) : ""}</li>`);
    });
    (ch.dropped || []).forEach((c) => li.push(`<li><b>${esc(c.label)}</b>: dropped. ${esc(c.why || "")}</li>`));
    if (ch.pattern && !/^unchanged/i.test(ch.pattern)) li.push(`<li>Flow aloft: ${esc(ch.pattern)}</li>`);
    return `<p><b>Since the build of ${esc(ch.since)}:</b></p><ul>${li.join("")}</ul>`
      + (held ? `<p class="muted">${li.length ? `The other ${held} held.` : `All ${held} systems held.`}</p>` : "");
  }

  function runPanel(i) {
    const r = runs[i];
    const li = (x, isP) => `<tr><td><span style="display:inline-block;width:.75rem;height:.6rem;border-radius:2px;background:var(--syn-${x.cls})"></span> ${esc(isP ? x.kind : x.label)}</td>`
      + `<td>${esc(span(x.a, x.b))}</td><td>${esc(x.note || "")}${x.model_note ? `<br><span class="muted">${esc(x.model_note)}</span>` : ""}`
      + `${x.gfs ? `<br><span class="muted">${esc(x.gfs)}</span>` : ""}</td></tr>`;
    const m = r.model;
    const model = m ? `<p><b>The GFS (${esc(m.run || "")}), measured by code:</b> ${esc(m.summary || "")}`
      + (m.aloft ? `<br><span class="muted">Its flow aloft: ${esc(m.aloft)}.</span>` : "") + `</p>`
      + (m.centres && m.centres.length ? `<ul class="muted">${m.centres.map((c) => `<li>${esc(c[0].toUpperCase() + c.slice(1))}.</li>`).join("")}</ul>` : "") : "";
    panel.innerHTML = `<h2>The run of ${esc(when(r.t))}${r.kind === "manual" ? " (an extra build)" : ""}</h2>`
      + (r.carried ? `<p class="muted">This build could not write its own timeline; it showed the one from ${esc(when(ms(r.carried)))}.</p>` : "")
      + changeList(r.changes)
      + `<table class="ta-hist"><thead><tr><th>System</th><th>When</th><th>Note</th></tr></thead><tbody>${r.features.map((f) => li(f, false)).join("")}`
      + `<tr><th colspan="3">Flow aloft</th></tr>${r.pattern.map((p) => li(p, true)).join("")}</tbody></table>`
      + model
      + `<p><button type="button" class="linkish" id="ta-clear">Clear</button></p>`;
    $("ta-clear").onclick = () => { panel.innerHTML = ""; };
  }

  // ---- pointer: hover, click, drag
  let drag = null, frame = 0;
  const redraw = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; draw(); }); };
  wrap.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, v: v0, moved: false }; });
  window.addEventListener("pointerup", () => { if (drag && drag.moved) wrap.classList.remove("drag"); setTimeout(() => (drag = null), 0); });
  wrap.addEventListener("pointermove", (e) => {
    if (drag && e.buttons) {
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 4) { drag.moved = true; wrap.classList.add("drag"); tip.classList.remove("on"); }
      if (drag.moved && geo) { v0 = drag.v - dx / (geo.R - geo.G) * days * DAY; redraw(); }
      return;
    }
    const t = e.target, ds = t.dataset || {};
    if (ds.kind === "feature") {
      const r = runs[+ds.row], f = r.features[+ds.f];
      if (hover !== f.track) { hover = f.track; applyHighlight(); }
      tipAt(e, featureTip(r, f));
    } else if (ds.kind === "pattern") {
      const r = runs[+ds.row], p = r.pattern[+ds.p];
      tipAt(e, `<b>Flow aloft: ${esc(p.kind)}</b>${esc(span(p.a, p.b))}<br><span class="muted">In the run of ${esc(when(r.t))}</span>${p.note ? "<br>" + esc(p.note) : ""}`);
    } else if (ds.ev != null) {
      tipAt(e, `<b>Measured pressure trough</b>${esc(events[+ds.ev].text)}`);
    } else if (ds.wind) {
      tipAt(e, esc(ds.wind));
    } else if (ds.rain) {
      tipAt(e, esc(ds.rain));
    } else if (ds.adv) {
      tipAt(e, esc(ds.adv) + `<br><span class="muted">As issued; one cancelled early still shows its issued end.</span>`);
    } else if (ds.zone != null || ds.zones) {
      const zs = ds.zones ? ds.zones.split(",").map((i) => ZONES[+i]) : [ZONES[+ds.zone]];
      tipAt(e, `<b>${esc(zs[0].period)}: the wind against the NWS forecast</b>` + zs.map((z) =>
        `${esc(z.area)}: forecast ${z.lo === z.hi ? z.hi : `${z.lo}–${z.hi}`} kt a day ahead, measured up to ${z.obs} kt (${esc(z.where)}): <b style="display:inline;color:${VERD[z.verdict]}">${VWORD[z.verdict]}</b>`).join("<br>"));
    } else {
      tip.classList.remove("on");
      if (hover != null) { hover = null; applyHighlight(); }
    }
  });
  wrap.addEventListener("pointerleave", () => { tip.classList.remove("on"); if (hover != null) { hover = null; applyHighlight(); } });
  wrap.addEventListener("click", (e) => {
    if (drag && drag.moved) return;
    const ds = e.target.dataset || {};
    const lab = e.target.closest && e.target.closest(".ta-runlab");
    if (ds.kind === "feature") {
      const f = runs[+ds.row].features[+ds.f];
      pinned = pinned === f.track ? null : f.track;
      applyHighlight();
      if (pinned != null) history(pinned); else panel.innerHTML = "";
    } else if (lab) {
      runPanel(+lab.dataset.row);
    }
  });
  wrap.addEventListener("wheel", (e) => {
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && geo) {
      e.preventDefault();
      v0 += e.deltaX / (geo.R - geo.G) * days * DAY;
      redraw();
    }
  }, { passive: false });
  wrap.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      v0 += (e.key === "ArrowLeft" ? -1 : 1) * DAY / 2;
      draw();
    }
  });
  $("ta-back").onclick = () => { v0 -= days * DAY / 2; draw(); };
  $("ta-fwd").onclick = () => { v0 += days * DAY / 2; draw(); };
  $("ta-now").onclick = () => { v0 = NOW - days * DAY * 0.35; draw(); };
  const setDetail = (v) => {
    detail = v;
    try { localStorage.setItem("ta-detail", v); } catch (e) { /* private mode */ }
    document.querySelectorAll("[data-detail]").forEach((q) => q.setAttribute("aria-pressed", q.dataset.detail === v ? "true" : "false"));
  };
  setDetail(detail);
  document.querySelectorAll("[data-detail]").forEach((b) => b.onclick = () => { setDetail(b.dataset.detail); draw(); });
  document.querySelectorAll("[data-days]").forEach((b) => b.onclick = () => {
    const c = v0 + days * DAY / 2;
    days = +b.dataset.days;
    v0 = c - days * DAY / 2;
    document.querySelectorAll("[data-days]").forEach((q) => q.setAttribute("aria-pressed", q === b ? "true" : "false"));
    draw();
  });
  // the key: show one family
  const fams = [...new Set(runs.flatMap((r) => r.features.map((f) => FAMILY[f.cls])).filter(Boolean))];
  $("ta-key").innerHTML = fams.map((n) => `<button type="button" aria-pressed="false" data-fam="${esc(n)}"><i style="background:var(--syn-${FAMCLS[n]})"></i>${esc(n)}</button>`).join("");
  $("ta-key").querySelectorAll("button").forEach((b) => b.onclick = () => {
    fam = fam === b.dataset.fam ? null : b.dataset.fam;
    $("ta-key").querySelectorAll("button").forEach((q) => q.setAttribute("aria-pressed", q.dataset.fam === fam ? "true" : "false"));
    draw();
  });
  if (wrap.clientWidth < 640) { days = 5; v0 = NOW - days * DAY * 0.35; document.querySelectorAll("[data-days]").forEach((q) => q.setAttribute("aria-pressed", q.dataset.days === "5" ? "true" : "false")); }
  new ResizeObserver(redraw).observe(wrap);
  new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  draw();
})();
