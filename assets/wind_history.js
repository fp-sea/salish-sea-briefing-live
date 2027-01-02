/* The wind history chart (src/process/wind_history.py; after the Alenuihaha briefing's). Time is Pacific clock hours
   since 1970, so a day is 24 of them. wind/<station>.json holds every day and the last 100 days by the hour;
   wind/<station>_<year>.json is read when that year is zoomed in far enough to show hours. */
(function () {
  "use strict";
  const root = document.getElementById("h-root");
  if (!root) return;
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const LEVELS = [[21, "Small craft 21"], [34, "Gale 34"]];
  const $ = id => document.getElementById(id), ok = v => v !== null && v !== undefined && Number.isFinite(v);
  const dayOf = (y, m, d) => Math.round(Date.UTC(y, m, d) / 864e5);
  const ymd = d => { const x = new Date(d * 864e5); return { y: x.getUTCFullYear(), m: x.getUTCMonth(), d: x.getUTCDate(), w: x.getUTCDay() }; };
  const doy = d => { const x = ymd(d); return dayOf(2000, x.m, x.d) - dayOf(2000, 0, 1); };       // 1 March is one number every year
  const compass = d => ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round(d / 22.5) % 16];
  const mean = v => v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const mk = (n, at, p, s) => { const e = document.createElementNS("http://www.w3.org/2000/svg", n); for (const k in at) e.setAttribute(k, at[k]); if (s !== undefined) e.textContent = s; if (p) p.appendChild(e); return e; };
  const dname = d => { const x = ymd(d); return WD[x.w] + " " + x.d + " " + MON[x.m] + " " + x.y; };
  const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");

  function make(R) {                                          // one station
    const H = new Map(), S = { R, id: R.id, name: R.name, t0: R.d0 * 24, t1: R.last, years: {}, recent: R.hours.t0 };
    const ten = v => ok(v) ? v / 10 : null;
    S.add = h => h.w.forEach((v, i) => { const t = h.t0 + i; if (!H.has(t)) H.set(t, { w: ten(v), g: ten(h.g[i]), d: h.d[i] }); });
    S.add(R.hours);
    S.hour = (k, t) => { const h = H.get(t); return h ? h[k] : null; };
    const W0 = R.weeks.d0;
    S.at = (g, k, t) => g === "hour" ? S.hour(k === "g" ? "g" : "w", t) : ten(g === "day" ? R.days[k][t / 24 - R.d0] : R.weeks[k][(t / 24 - W0) / 7]);
    S.day = (k, d) => ten(R.days[k][d - R.d0]);
    S.usual = d => { const u = R.usual[doy(d)]; return u && ok(u[0]) ? u.map(v => v / 10) : null; };
    S.rank = (d, v) => {                                      // the share of days near this date, in the other full years, whose windiest 6 hours were lighter
      const x = ymd(d), c = [];
      for (const y of R.years) if (y !== x.y) { const m = dayOf(y, x.m, Math.min(x.d, 28)); for (let i = m - 15; i <= m + 15; i++) { const q = S.day("u", i); if (ok(q)) c.push(q); } }
      return c.length < 60 ? null : c.filter(q => q < v).length / c.length;
    };
    return S;
  }

  const cache = {}, plot = $("h-plot"), nav = $("h-nav"), cv = nav.querySelector("canvas"), win = nav.querySelector("i");
  const calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let A = null, B = null, gust = false, usual = true, a = 0, b = 0, cur = null, G = null, raf = 0, anim = 0, bad = "", to = [0, 0];      // to: where the view is, or is moving to
  const load = id => cache[id] || (cache[id] = fetch("wind/" + id + ".json").then(r => { if (!r.ok) throw 0; return r.json(); }).then(make).catch(e => { delete cache[id]; throw e; }));
  const both = () => B ? [A, B] : [A], color = S => css(S === A ? "--w-a" : "--w-b");
  const grain = (w, hrs) => hrs <= 24 * 95 && w / hrs >= .35 ? "hour" : hrs <= 24 * 366 * 1.6 ? "day" : "week";
  const step = g => g === "hour" ? 1 : g === "day" ? 24 : 168, mid = g => g === "hour" ? 0 : step(g) / 2;
  const snap = (g, t) => g === "hour" ? Math.round(t) : g === "day" ? Math.floor(t / 24) * 24 : Math.floor((t / 24 - 4) / 7) * 168 + 96;     // weeks start on Monday
  const val = (S, g, k, t) => S.at(g, k === "w" && g !== "hour" ? "m" : k, t);      // zoomed out, a day or week is its median hour
  const say = (e, h) => { if (e.innerHTML !== h) e.innerHTML = h; };
  const press = (id, f) => $(id).querySelectorAll("button").forEach(e => e.setAttribute("aria-pressed", f(e.dataset.v) ? "true" : "false"));
  const later = () => { if (!raf) raf = requestAnimationFrame(draw); };

  function ticks(w) {
    const days = (b - a) / 24, per = w / days, out = [];
    if (days <= 5) {
      const st = [1, 3, 6, 12].find(h => per / 24 * h >= 40) || 24;
      for (let t = Math.ceil(a / st) * st; t <= b; t += st) { const h = ((t % 24) + 24) % 24, x = ymd(Math.floor(t / 24)); out.push(h ? { t, s: (h % 12 || 12) + (h < 12 ? " am" : " pm") } : { t, s: WD[x.w] + " " + x.d, big: 1 }); }
      return out;
    }
    const n = [1, 2, 4, 7, 14].find(q => per * q >= 54);
    if (n && days < 130) {
      for (let d = Math.ceil(a / 24); d <= b / 24; d++) { const x = ymd(d); if (n < 7 ? d % n === 0 : [1, 8, 15, 22].slice(0, n === 7 ? 4 : 1).includes(x.d) || (n === 14 && x.d === 15)) out.push({ t: d * 24, s: x.d === 1 || !out.length ? MON[x.m] + " " + x.d : n < 7 ? WD[x.w] + " " + x.d : String(x.d), big: x.d === 1 }); }
      return out;
    }
    const m = [1, 2, 3, 6, 12].find(q => per * 30.4 * q >= 40) || 12, s = ymd(Math.floor(a / 24));
    for (let i = 0; ; i++) { const d = dayOf(s.y, s.m + i, 1); if (d * 24 > b) break; const x = ymd(d); if (d * 24 >= a && x.m % m === 0) out.push({ t: d * 24, s: x.m ? MON[x.m] : String(x.y), big: !x.m }); }
    return out;
  }

  const year = (S, y) => S.years[y] || (S.years[y] = fetch("wind/" + S.id + "_" + y + ".json").then(r => { if (!r.ok) throw 0; return r.json(); }).then(S.add).catch(e => { delete S.years[y]; throw e; }));
  const wanted = (S, p, q) => { const v = []; for (let y = ymd(Math.floor(p / 24)).y; y <= ymd(Math.floor(q / 24)).y; y++) if (S.R.files.includes(y) && Math.max(p, dayOf(y, 0, 1) * 24) < S.recent) v.push(y); return v; };
  function need() {                                           // the years in view, by the hour
    if (G.g !== "hour") return;
    for (const S of both()) for (const y of wanted(S, a, b)) if (!S.years[y])
      year(S, y).then(later).catch(() => { bad = "The hours of " + y + " could not be loaded. Zoomed out, the days still show."; summary(); });
  }
  async function download() {                                 // the hours in view as a CSV file, at either zoom
    const n = $("h-dl"), t = n.textContent, p = Math.max(full()[0], Math.ceil(to[0])), q = Math.min(full()[1] - 1, Math.floor(to[1])), rows = ["station,time_pacific,wind_kt,gust_kt,from_deg"], z = v => ok(v) ? v : "";
    n.disabled = true; n.textContent = "Getting the hours…";
    try {
      for (const S of both()) { await Promise.all(wanted(S, p, q).map(y => year(S, y)));
        for (let h = p; h <= q; h++) if (ok(S.hour("w", h))) rows.push([S.name, new Date(h * 36e5).toISOString().slice(0, 16).replace("T", " "), S.hour("w", h), z(S.hour("g", h)), z(S.hour("d", h))].join(",")); }
      const day = h => new Date(h * 36e5).toISOString().slice(0, 10), l = document.createElement("a"), url = URL.createObjectURL(new Blob([rows.join("\n") + "\n"], { type: "text/csv" }));
      l.href = url; l.download = both().map(S => S.name.toLowerCase().replace(/ /g, "-")).join("_") + "_" + day(p) + "_" + day(q) + ".csv"; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (_) { bad = "Some hours could not be loaded, so no file was made. Try again."; summary(); }
    n.disabled = false; n.textContent = t;
  }

  function draw() {
    raf = 0;
    if (!A || !plot.clientWidth) return;
    const W = Math.max(280, plot.clientWidth), L = 32, Rr = 8, T = 20, h = W < 560 ? 200 : 250, H = T + h + 24, w = W - L - Rr;
    const g = grain(w, b - a), x = t => L + (t - a) / (b - a) * w, st = step(g), t0 = snap(g, a) - st;
    const svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": "Wind history" }), clip = mk("clipPath", { id: "h-clip" }, svg);
    mk("rect", { x: L, y: 0, width: w, height: H }, clip);
    let hi = 24; const lines = [], boxes = [], one = !B;
    for (const S of both().slice().reverse()) for (const k of gust ? ["g", "w"] : ["w"]) {
      const p = [];
      for (let t = t0; t <= b + st; t += st) { const v = val(S, g, k, t); p.push([t + mid(g), v]); if (ok(v) && t + st > a && t < b) hi = Math.max(hi, v); }
      lines.push([S, k, p]);
    }
    if (g !== "hour") for (const S of both()) for (let t = t0; t <= b + st; t += st) {
      const v = ["l", "q", "m", "u", "x"].map(k => S.at(g, k, t));
      if (ok(v[2])) { boxes.push([S, t, v]); if (t + st > a && t < b) hi = Math.max(hi, one ? v[4] : v[3]); }
    }
    const band = usual && !(g === "hour" && b - a < 24 * 3), u = band ? [] : null;
    if (band) { const n = Math.max(1, Math.round((b - a) / 24 / 180)); for (let d = Math.floor(a / 24) - n; d <= b / 24 + n; d += n) { const q = A.usual(d); if (q) { u.push([d * 24 + 12, q]); hi = Math.max(hi, q[2]); } } }
    const s = hi > 26 ? 10 : 5; hi = Math.ceil((hi + 1) / s) * s;
    const y = v => T + h - v / hi * h, line2 = css("--line"), ink = css("--ink"), dim = css("--ink-2");
    let prev = -99;
    for (const k of ticks(w)) { const X = x(k.t); mk("line", { x1: X, x2: X, y1: T, y2: T + h, stroke: line2, "stroke-width": k.big ? 1.6 : 1 }, svg);
      const n = k.s.length * 6.3, e = Math.max(L + n / 2 - 6, Math.min(W - n / 2 - 2, X)); if (e - n / 2 < prev + 6) continue; prev = e + n / 2;
      mk("text", { x: e, y: H - 6, "text-anchor": "middle", "font-size": 11.5, "font-weight": k.big ? 700 : 400, fill: k.big ? ink : dim }, svg, k.s); }
    for (let v = 0; v <= hi; v += s) { mk("line", { x1: L, x2: W - Rr, y1: y(v), y2: y(v), stroke: line2 }, svg); mk("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end", "font-size": 11.5, fill: dim }, svg, v); }
    mk("text", { x: 4, y: 11, "font-size": 11.5, fill: dim }, svg, "kt");
    const gg = mk("g", { "clip-path": "url(#h-clip)" }, svg), P = (t, v) => x(t).toFixed(1) + " " + y(v).toFixed(1);
    if (band && u.length > 1) {
      if (g === "hour") mk("path", { d: "M" + u.map(q => P(q[0], q[1][2])).concat(u.slice().reverse().map(q => P(q[0], q[1][0]))).join("L") + "Z", fill: dim, opacity: .16 }, gg);
      mk("path", { d: "M" + u.map(q => P(q[0], q[1][1])).join("L"), fill: "none", stroke: dim, "stroke-width": 1.2, "stroke-dasharray": "2 4" }, gg);
    }
    if (boxes.length) {                                       // each day or week: pale, all its hours; darker, the middle half
      const px = st / (b - a) * w, bw = Math.max(1, px - (px > 5 ? 1.5 : 0));
      for (const [S, t, v] of boxes) { const X = x(t) + (px - bw) / 2;
        for (const [lo, up, o] of one ? [[v[0], v[4], .2], [v[1], v[3], .42]] : [[v[1], v[3], .3]]) mk("rect", { x: X.toFixed(1), y: y(up).toFixed(1), width: bw.toFixed(1), height: Math.max(1, y(lo) - y(up)).toFixed(1), fill: color(S), opacity: o }, gg); }
    }
    let e = W - Rr;
    for (const [v, name] of LEVELS.slice().reverse()) if (v < hi) {
      mk("line", { x1: L, x2: W - Rr, y1: y(v), y2: y(v), stroke: ink, "stroke-width": 1.1, "stroke-dasharray": "12 5", opacity: .6 }, svg);
      mk("text", { x: e, y: 11, "text-anchor": "end", "font-size": 11.5, "font-weight": 600, fill: ink }, svg, "– – " + name); e -= name.length * 6 + 40;
    }
    for (const [S, k, p] of lines) {
      let d = "", pen = false, dots = [];
      p.forEach(([t, v], i) => { if (!ok(v)) { pen = false; return; } if (!pen && !(p[i + 1] && ok(p[i + 1][1]))) dots.push([t, v]); d += (pen ? "L" : "M") + P(t, v); pen = true; });
      mk("path", { d, fill: "none", stroke: color(S), "stroke-width": k === "g" ? 1.1 : g === "hour" && b - a > 24 * 35 ? 1.4 : 2, opacity: k === "g" ? .6 : 1, "stroke-linejoin": "round", "stroke-linecap": "round" }, gg);
      dots.forEach(q => mk("circle", { cx: x(q[0]), cy: y(q[1]), r: 1.4, fill: color(S) }, gg));         // an hour with none either side
    }
    const c = mk("g", {}, svg), old = plot.querySelector("svg");
    if (old) old.replaceWith(svg); else plot.appendChild(svg);
    G = { x, y, L, w, g, c, T, bot: T + h };
    need(); point(); brush(); summary(); key(band, g, one);
  }

  function key(band, g, one) {
    const sw = (c, o) => `<svg width="22" height="10" aria-hidden="true"><line x1="1" x2="21" y1="5" y2="5" stroke="${c}" stroke-width="${o ? 1.2 : 2.4}" opacity="${o ? .6 : 1}"/></svg>`;
    const box = (c, o) => `<svg width="14" height="12" aria-hidden="true"><rect width="14" height="12" fill="${c}" opacity="${o}"/></svg>`, per = g === "hour" ? "" : g === "day" ? ", median hour of the day" : ", median hour of the week";
    say($("h-key"), both().map(S => `<span>${sw(color(S))}${S.name}${per}</span>` + (per ? `<span>${box(color(S), one ? .55 : .35)}Q25 to Q75 of its hours</span>` : "") + (per && one ? `<span>${box(color(S), .2)}lightest to strongest hour</span>` : "")
      + (gust && S.R.days.g.some(ok) ? `<span>${sw(color(S), 1)}${S.name}, ${per ? "highest gust" : "gusts"}</span>` : "")).join("")
      + (!band ? "" : g === "hour" ? `<span>${box(css("--ink-2"), .2)}Usual range at ${A.name}</span>` : `<span><svg width="22" height="10" aria-hidden="true"><line x1="1" x2="21" y1="5" y2="5" stroke="${css("--ink-2")}" stroke-width="1.6" stroke-dasharray="2 4"/></svg>Usual median at ${A.name}</span>`));
  }

  function point() {                                          // the reading under the cursor, else the newest
    const g = G.g; let t = snap(g, cur === null ? Math.min(b, A.t1) : Math.max(a, Math.min(b, cur)));
    if (cur === null) for (let i = 0; i < 400 && !ok(val(A, g, "w", t)); i++) t -= step(g);
    G.t = t; G.c.textContent = "";
    const X = G.x(t + mid(g));
    if (X >= G.L - 1) mk("line", { x1: X, x2: X, y1: G.T, y2: G.bot, stroke: css("--ink"), opacity: cur === null ? .25 : .65 }, G.c);
    for (const S of both()) { const v = val(S, g, "w", t); if (ok(v) && X >= G.L - 1) mk("circle", { cx: X, cy: G.y(v), r: 4, fill: color(S), stroke: css("--bg"), "stroke-width": 1.5 }, G.c); }
    const d = Math.floor(t / 24), h = t - d * 24, r = v => ok(v) ? Math.round(v) + " kt" : "–";
    const when = g === "hour" ? dname(d) + ", " + (h % 12 || 12) + (h < 12 ? " am" : " pm") : g === "day" ? dname(d) : "Week of " + dname(d).slice(4);
    const cell = S => { const dir = g === "hour" && S.hour("d", t), v = val(S, g, "w", t), z = k => Math.round(S.at(g, k, t));
      return `<div><small>${S.name}${g === "hour" ? "" : ", median"}</small><b>${r(v)}</b><small>${!ok(v) ? "&nbsp;" : g === "hour" ? ok(dir) ? "from " + compass(dir) : "&nbsp;" : `Q25–Q75: ${z("q")} to ${z("u")}<br>all hours ${z("l")} to ${z("x")}`}</small></div>`; };
    const gu = val(A, g, "g", t);
    say($("h-read"), `<div class="h-when"><div><small>${g === "hour" ? "Hour" : g === "day" ? "Day" : "Week"}</small><b>${when}</b></div><button type="button" class="h-day"${g === "hour" && b - a <= 60 ? " disabled" : ""}>Open this ${g === "week" ? "week" : "day"}</button></div>`
      + cell(A) + (B ? cell(B) : "") + `<div><small>${g === "hour" ? "Gust" : "Highest gust"}${B ? ", " + A.name : ""}</small><b>${r(gu)}</b><small>${A.R.has_gust || ok(gu) ? "&nbsp;" : "mostly not in the record"}</small></div><div class="h-cmp">${against(d, g)}</div>`);
  }
  function against(d, g) {
    const u = A.usual(d), v = A.day("u", d), x = ymd(d);
    if (!u) return "";
    const p = g === "week" || !ok(v) ? null : A.rank(d, v), n = p === null ? 0 : Math.round(p * 100);
    return `Usual in ${x.d < 11 ? "early" : x.d < 21 ? "mid" : "late"} ${MON[x.m]} at ${A.name}: <b style="font-size:inherit">${Math.round(u[0])} to ${Math.round(u[2])} kt</b>`
      + (p === null ? "." : `. This day blew ${Math.round(v)} kt or more for 6 hours, ${n >= 100 ? "more than on any such day" : n <= 0 ? "less than on any such day" : "more than on " + n + "% of such days"}.`);
  }
  function summary() {
    if (bad) { say($("h-sum"), bad); bad = ""; return; }
    const v = [];
    for (let d = Math.ceil(a / 24); d < Math.floor(b / 24); d++) if (ok(A.day("x", d))) v.push(d);
    if (v.length < 3) { say($("h-sum"), "Zoom out for a summary of the days in view."); return; }
    const n = f => v.filter(f).length, top = v.reduce((p, d) => A.day("x", d) > A.day("x", p) ? d : p);
    say($("h-sum"), `<b>In view, ${A.name}:</b> ${v.length} days. It reached 21 kt on ${n(d => A.day("x", d) >= 21)}, held 21 or more for 6 hours on ${n(d => A.day("u", d) >= 21)}, and reached 34 on ${n(d => A.day("x", d) >= 34)}. Strongest hour: ${Math.round(A.day("x", top))} kt on ${dname(top)}.`);
  }

  // ---------------------------------------------------------------- the strip below, and moving about
  const full = () => [Math.min(...both().map(S => S.t0)), Math.max(...both().map(S => S.t1)) + 1];
  function overview() {
    const W = nav.clientWidth, r = window.devicePixelRatio || 1, c = cv.getContext("2d"), [f0, f1] = full();
    if (!W) return;
    cv.width = W * r; cv.height = 58 * r; c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, W, 58);
    const per = (f1 - f0) / 24 / W, v = [];
    for (let i = 0; i < W; i++) { const q = []; for (let d = Math.floor(f0 / 24 + i * per); d < f0 / 24 + i * per + Math.max(3, per); d++) { const z = A.day("u", d); if (ok(z)) q.push(z); } v.push(q.length ? mean(q) : null); }
    const top = Math.max(...v.filter(ok));
    c.fillStyle = css("--w-a");
    v.forEach((q, i) => { if (!ok(q)) return; const s = q / top; c.globalAlpha = .18 + .82 * s * s; c.fillRect(i, 42 - s * 40, 1, s * 40); });
    c.globalAlpha = 1; c.fillStyle = css("--ink-2"); c.font = "11.5px -apple-system,sans-serif";
    const y0 = ymd(f0 / 24).y, y1 = ymd(Math.floor(f1 / 24)).y, ev = W / (y1 - y0 + 1) < 32 ? 2 : 1;
    for (let y = y0; y <= y1; y++) { const X = (dayOf(y, 0, 1) * 24 - f0) / (f1 - f0) * W; if (X < -1) continue; if (W - X > 28 && (y - y0) % ev === 0) c.fillText(y, X + 3, 55); c.fillRect(Math.round(X), 42, 1, 14); }
  }
  function brush() { const W = nav.clientWidth, [p, q] = full(), l = (a - p) / (q - p) * W, w = Math.max(14, (b - a) / (q - p) * W); win.style.left = Math.max(0, Math.min(W - w, l)) + "px"; win.style.width = w + "px"; }
  function go(p, q, smooth) {
    const [f0, f1] = full(), n = Math.max(24, Math.min(f1 - f0, q - p)); p = Math.max(f0, Math.min(f1 - n, (p + q - n) / 2)); q = p + n; to = [p, q];
    press("h-range", v => +v ? Math.abs(n - v * 24) < 2 : n > f1 - f0 - 25);
    cancelAnimationFrame(anim);
    if (!smooth || calm || document.hidden) { a = p; b = q; later(); return; }
    const a0 = a, b0 = b, s = performance.now();
    (function f(t) { const k = Math.min(1, Math.max(0, (t - s) / 260)), e = 1 - Math.pow(1 - k, 3); a = a0 + (p - a0) * e; b = b0 + (q - b0) * e; later(); if (k < 1) anim = requestAnimationFrame(f); })(s);
  }
  const zoom = (f, t, smooth) => { const k = t === undefined ? cur === null ? b > A.t1 - 2 ? b : (a + b) / 2 : cur : t, n = Math.max(24, (b - a) * f), r = (k - a) / (b - a); go(k - n * r, k + n * (1 - r), smooth); };
  const open = (d, wk) => { cur = d * 24 + 12; go(d * 24 - 12, d * 24 + (wk ? 180 : 36), true); };
  const at = X => a + (X - plot.getBoundingClientRect().left - G.L) / G.w * (b - a);

  const F = new Map(); let grab = null;
  plot.addEventListener("pointerdown", e => {
    if (!G) return;
    F.set(e.pointerId, e.clientX);
    if (F.size === 2) { const [p, q] = [...F.values()]; grab = { two: 1, d: Math.max(20, Math.abs(p - q)), t: at((p + q) / 2), n: b - a }; }
    else if (e.pointerType === "mouse") grab = { x: e.clientX, a, b };
    else { cur = at(e.clientX); point(); }
    try { plot.setPointerCapture(e.pointerId); } catch (_) { /* gone already */ }
  });
  plot.addEventListener("pointermove", e => {
    if (!G) return;
    if (F.has(e.pointerId)) F.set(e.pointerId, e.clientX);
    if (grab && grab.two && F.size === 2) { const [p, q] = [...F.values()], n = Math.max(24, grab.n * grab.d / Math.max(20, Math.abs(p - q))), r = ((p + q) / 2 - plot.getBoundingClientRect().left - G.L) / G.w; go(grab.t - n * r, grab.t + n * (1 - r)); return; }
    if (grab && !grab.two && Math.abs(e.clientX - grab.x) > 3) { plot.classList.add("drag"); const s = (grab.x - e.clientX) / G.w * (grab.b - grab.a); go(grab.a + s, grab.b + s); return; }
    if (e.pointerType === "mouse" || F.size === 1) { cur = at(e.clientX); point(); }
  });
  const up = e => { F.delete(e.pointerId); if (F.size < 2) grab = null; plot.classList.remove("drag"); };
  plot.addEventListener("pointerup", up); plot.addEventListener("pointercancel", up);
  plot.addEventListener("pointerleave", e => { if (e.pointerType === "mouse" && !grab && G) { cur = null; point(); } });
  plot.addEventListener("keydown", e => { const s = (b - a) / 4;
    if (e.key === "ArrowLeft") go(a - s, b - s, true); else if (e.key === "ArrowRight") go(a + s, b + s, true); else if (e.key === "+" || e.key === "=") zoom(.5, undefined, true); else if (e.key === "-") zoom(2, undefined, true); else return;
    e.preventDefault(); });
  let slide = null;
  nav.addEventListener("pointerdown", e => { if (!A) return; const r = nav.getBoundingClientRect(), [p, q] = full(), t = p + (e.clientX - r.left) / r.width * (q - p), n = b - a; if (t < a || t > b) go(t - n / 2, t + n / 2, true); slide = { x: e.clientX, m: t < a || t > b ? t - n / 2 : a, n }; nav.setPointerCapture(e.pointerId); });
  nav.addEventListener("pointermove", e => { if (!slide) return; const [p, q] = full(), s = (e.clientX - slide.x) / nav.clientWidth * (q - p); if (Math.abs(e.clientX - slide.x) > 2) go(slide.m + s, slide.m + s + slide.n); });
  ["pointerup", "pointercancel"].forEach(k => nav.addEventListener(k, () => { slide = null; }));

  $("h-range").addEventListener("click", e => { const v = e.target.dataset.v; if (!v || !A) return; const [f0, f1] = full(); cur = null; if (+v) { const end = b > f1 - 26 || b - a > 24 * 400 ? f1 : Math.min(f1, (a + b) / 2 + v * 12); go(end - v * 24, end, true); } else go(f0, f1, true); });
  $("h-back").onclick = () => { cur = null; go(a - (b - a) * .8, b - (b - a) * .8, true); };
  $("h-fwd").onclick = () => { cur = null; go(a + (b - a) * .8, b + (b - a) * .8, true); };
  $("h-in").onclick = () => zoom(.5, undefined, true); $("h-out").onclick = () => zoom(2, undefined, true);
  $("h-date").onchange = e => { const v = e.target.value.split("-").map(Number); if (A && v.length === 3 && v[0] >= 2016) open(dayOf(v[0], v[1] - 1, v[2])); };
  $("h-dl").onclick = download;
  $("h-us").onchange = e => { usual = e.target.checked; later(); };
  $("h-gust").onchange = e => { gust = e.target.checked; later(); };
  $("h-read").addEventListener("click", e => { if (e.target.closest(".h-day")) open(Math.floor(G.t / 24), G.g === "week"); });

  function show(ida, idb, day) {                              // choose the stations; the days in view stay
    $("h-a").value = ida; $("h-b").value = idb || "";
    [...$("h-b").options].forEach(o => { o.disabled = o.value === ida; });
    return Promise.all([load(ida), idb ? load(idb) : null]).then(([x, y]) => {
      const first = !A; A = x; B = y; bad = "";
      const h = A.R.height; say($("h-about"), `${A.name}: ${A.R.where}. ${h ? "Wind sensor about " + h.replace(" m", " metres") + " above the water. " : ""}Measured by ${A.R.who}. <a href="verify.html?station=${A.id}#one">How the forecasts did here</a>`);
      if (first) { const e = full()[1]; to = [e - 14 * 24, e]; }
      if (day !== undefined) { if (first) { [a, b] = to; draw(); } open(day); } else go(to[0], to[1]);
      overview();
      try { history.replaceState(null, "", "?station=" + ida + (idb ? "&with=" + idb : "") + location.hash); } catch (_) { /* a file:// page */ }
    }).catch(() => { $("h-sum").textContent = "The station's history could not be loaded. Check the connection and choose it again."; });
  }
  $("h-a").onchange = e => show(e.target.value, $("h-b").value === e.target.value ? "" : $("h-b").value);
  $("h-b").onchange = e => show($("h-a").value, e.target.value);
  $("h-s").onchange = e => document.querySelectorAll("[data-strong]").forEach(n => { n.hidden = n.dataset.strong !== e.target.value; });
  document.querySelectorAll("[data-go]").forEach(n => n.addEventListener("click", () => { const v = n.dataset.go.split("-").map(Number); show(n.dataset.stn, $("h-b").value === n.dataset.stn ? "" : $("h-b").value, dayOf(v[0], v[1] - 1, v[2])); }));
  const redo = () => { if (A) { later(); overview(); } };
  window.addEventListener("resize", redo);
  new MutationObserver(redo).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener("change", redo);
  const q = new URLSearchParams(location.search), has = v => [...$("h-a").options].some(o => o.value === v);
  show(has(q.get("station")) ? q.get("station") : $("h-a").value, has(q.get("with")) && q.get("with") !== q.get("station") ? q.get("with") : "");
})();
