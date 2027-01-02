/* The verification page (src/process/wind_verify.py): tables and charts from the scores in the page, and the last two
   weeks by the hour from wind/verify.json. */
(function () {
  "use strict";
  const box = document.getElementById("v-data");
  if (!box) return;
  const D = JSON.parse(box.textContent), $ = id => document.getElementById(id), ok = v => v !== null && v !== undefined;
  const NAME = { hrrr: "HRRR", rrfs: "RRFS", refs: "REFS average", none: "“Same as now” guess" }, MODELS = ["hrrr", "rrfs", "refs"], ALL = MODELS.concat("none"), LEADS = [12, 24, 36, 48, 72];
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), color = m => css("--w-" + m);
  const mk = (n, at, p, s) => { const e = document.createElementNS("http://www.w3.org/2000/svg", n); for (const k in at) e.setAttribute(k, at[k]); if (s !== undefined) e.textContent = s; if (p) p.appendChild(e); return e; };
  let lead = "24", adj = "asis", id = $("v-pick").value, S = null;
  const sc = (s, set, k) => (D.scores[s][adj][set] || {})[k || lead] || {};
  const leans = v => Math.abs(v) < .5 ? "no lean" : Math.abs(v).toFixed(0) + (v > 0 ? " high" : " low");
  const best = x => { const v = MODELS.filter(m => x[m]).map(m => x[m].miss), b = Math.min(...v); return MODELS.filter(m => x[m] && v.length > 1 && x[m].miss - b < D.close - 1e-6); };
  const cell = (s, on) => s ? `<td class="w-c${on ? " w-best" : ""}"><b>${s.miss.toFixed(1)}</b><span class="cell-sub">${leans(s.lean)}${s.range ? `<br>${s.range[0].toFixed(1)}–${s.range[1].toFixed(1)}` : ""}</span></td>` : '<td class="w-c na">–</td>';
  const head = (first, cols) => `<table class="grid w"><thead><tr><th class="rowhead">${first}</th>${cols.map(c => `<th>${c}</th>`).join("")}</tr></thead><tbody>`;
  const star = s => adj === "ten" && !s.factor ? " *" : "";

  function tables() {
    const rows = D.stations.map(s => ({ s, x: sc(s.id, "same") })).filter(r => MODELS.some(m => r.x[m]));
    const avg = {}; ALL.forEach(m => { if (rows.length && rows.every(r => r.x[m])) avg[m] = { miss: rows.reduce((a, r) => a + r.x[m].miss, 0) / rows.length, lean: rows.reduce((a, r) => a + r.x[m].lean, 0) / rows.length }; });
    const line = (n, sub, x) => { const b = best(x); return `<tr><td class="rowhead"><b>${n}</b>${sub ? `<span class="cell-sub">${sub}</span>` : ""}</td>${ALL.map(m => cell(x[m], b.includes(m))).join("")}</tr>`; };
    $("v-stations").innerHTML = rows.length ? head("Station", ALL.map(m => NAME[m])) + rows.map(r => line(r.s.name + star(r.s), Object.values(r.x)[0].n + " hours", r.x)).join("") + line("All stations", "average", avg) + "</tbody></table>" : '<p class="muted" style="padding:8px 12px">Not enough hours yet.</p>';

    const strong = D.stations.map(s => ({ s, x: sc(s.id, "same") })).filter(r => MODELS.some(m => r.x[m] && ok(r.x[m].caught)));
    const pc = v => ok(v) ? v + "%" : "–", first = r => r.x[MODELS.find(m => r.x[m])];
    $("v-strong").innerHTML = strong.length ? head("Station", MODELS.map(m => NAME[m])) + strong.map(r => `<tr><td class="rowhead"><b>${r.s.name}${star(r.s)}</b><span class="cell-sub">${first(r).sn} hours at ${D.strong}+</span></td>` + MODELS.map(m => { const v = r.x[m];
      return v && ok(v.caught) ? `<td class="w-c">caught <b>${pc(v.caught)}</b><br>right <b>${pc(v.right)}</b><span class="cell-sub">${leans(v.slean)}</span></td>` : '<td class="w-c na">–</td>'; }).join("") + "</tr>").join("") + "</tbody></table>" : '<p class="muted" style="padding:8px 12px">No station has had enough hours of strong wind yet.</p>';

    const nws = D.stations.map(s => ({ s, x: sc(s.id, "zone") })).filter(r => r.x.n);
    $("v-nws").innerHTML = nws.length ? head("Station", ["Inside the range", "Above it", "Below it", "When outside, by"]) + nws.map(r => `<tr><td class="rowhead"><b>${r.s.name}${star(r.s)}</b><span class="cell-sub">${r.x.n} hours</span></td><td class="w-c"><b>${r.x.inside}%</b></td><td class="w-c">${r.x.above}%</td><td class="w-c">${r.x.below}%</td><td class="w-c">${r.x.by.toFixed(1)} kt</td></tr>`).join("") + "</tbody></table>" : '<p class="muted" style="padding:8px 12px">Not enough hours yet.</p>';

    $("v-leads").innerHTML = head("Hours ahead", ALL.map(m => NAME[m])) + LEADS.filter(k => MODELS.some(m => sc(id, "same", k)[m])).map(k => { const x = sc(id, "same", k), b = best(x); return `<tr><td class="rowhead"><b>${k} h</b><span class="cell-sub">${Object.values(x)[0].n} hours</span></td>${ALL.map(m => cell(x[m], b.includes(m))).join("")}</tr>`; }).join("") + "</tbody></table>";
  }

  // a line chart in a box: lines [{m, c, dash, w, p: [[x, y]]}], both ends of the x scale, and its ticks
  function chart(host, lines, x0, x1, ticks, h, label) {
    const W = Math.max(280, host.clientWidth), L = 30, R = 8, T = 18, H = T + h + 24, w = W - L - R;
    const ys = lines.flatMap(l => l.p.map(q => q[1])).filter(ok), top = Math.max(5, ...ys), s = top > 26 ? 10 : top > 9 ? 5 : 2, hi = Math.ceil((top + .2) / s) * s;
    const x = v => L + (v - x0) / (x1 - x0) * w, y = v => T + h - v / hi * h, svg = mk("svg", { viewBox: `0 0 ${W} ${H}`, height: H, role: "img", "aria-label": label });
    for (let v = 0; v <= hi; v += s) { mk("line", { x1: L, x2: W - R, y1: y(v), y2: y(v), stroke: css("--line") }, svg); mk("text", { x: L - 6, y: y(v) + 4, "text-anchor": "end", "font-size": 11.5, fill: css("--ink-2") }, svg, v); }
    mk("text", { x: 4, y: 11, "font-size": 11.5, fill: css("--ink-2") }, svg, "kt");
    let prev = -99;
    for (const [v, t] of ticks) { const X = x(v), n = t.length * 6.3; mk("line", { x1: X, x2: X, y1: T, y2: T + h, stroke: css("--line") }, svg); const e = Math.max(L + n / 2 - 6, Math.min(W - n / 2 - 2, X)); if (e - n / 2 < prev + 8) continue; prev = e + n / 2; mk("text", { x: e, y: H - 6, "text-anchor": "middle", "font-size": 11.5, fill: css("--ink-2") }, svg, t); }
    for (const l of lines) { let d = "", pen = false; for (const [a, b] of l.p) { if (!ok(b)) { pen = false; continue; } d += (pen ? "L" : "M") + x(a).toFixed(1) + " " + y(b).toFixed(1); pen = true; }
      mk("path", { d, fill: "none", stroke: l.c, "stroke-width": l.w || 1.8, "stroke-dasharray": l.dash || "none", "stroke-linejoin": "round" }, svg);
      if (l.dots) l.p.forEach(([a, b]) => { if (ok(b)) mk("circle", { cx: x(a), cy: y(b), r: 4, fill: l.c, stroke: css("--bg"), "stroke-width": 1.5 }, svg); }); }
    const c = mk("g", {}, svg); host.replaceChildren(svg);
    return { x, y, L, w, T, bot: T + h, c };
  }
  const DASH = { hrrr: "", rrfs: "", refs: "7 4", none: "2 4" };
  const swatch = m => `<svg width="24" height="10" aria-hidden="true"><line x1="1" x2="23" y1="5" y2="5" stroke="${m === "obs" ? css("--ink") : color(m)}" stroke-width="2.4" stroke-dasharray="${DASH[m] || "none"}"/></svg>`;
  const local = h => new Date(h * 36e5), F = { timeZone: "America/Los_Angeles" };
  const dayName = h => local(h).toLocaleDateString("en-US", { ...F, weekday: "short" }) + " " + local(h).toLocaleDateString("en-US", { ...F, day: "numeric" }), hourName = h => local(h).toLocaleString("en-US", { ...F, weekday: "short", month: "short", day: "numeric", hour: "numeric" });
  let G = null;
  function trace() {
    const s = S && S[id], host = $("v-chart");
    if (!s) return;
    const f = adj === "ten" && D.stations.find(q => q.id === id).factor || 1, fc = s.fc[lead] || {}, obs = s.obs.map(v => ok(v) ? v * f : null), cut = host.clientWidth < 560 ? 168 : 0, n = obs.length, ms = MODELS.filter(m => fc[m]);      // a phone has room for a week
    const ticks = []; for (let i = cut; i < n; i++) if (+local(s.t0 + i).toLocaleString("en-US", { ...F, hour: "numeric", hourCycle: "h23" }) === 0) ticks.push([i, dayName(s.t0 + i)]);
    const pts = v => v.map((q, i) => [i, q]).slice(cut);
    const g = chart(host, ms.map(m => ({ c: color(m), dash: DASH[m], w: 1.7, p: pts(fc[m]) })).concat({ c: css("--ink"), w: 2.4, p: pts(obs) }), cut, n - 1, ticks, host.clientWidth < 560 ? 190 : 230, "Measured and forecast wind, last " + (cut ? "week" : "two weeks"));
    $("v-key").innerHTML = `<span>${swatch("obs")}Measured</span>` + ms.map(m => `<span>${swatch(m)}${NAME[m]}, ${lead} h ahead</span>`).join("");
    G = { ...g, cut, n, t0: s.t0, obs, fc, ms };
    read(null);
  }
  function read(i) {
    if (!G) return;
    G.c.textContent = "";
    if (i === null) { $("v-read").textContent = `The last ${G.cut ? "week" : "two weeks"}. Point at the chart, or touch it, to read an hour.`; return; }
    const X = G.x(i), r = v => ok(v) ? Math.round(v) + " kt" : "–";
    mk("line", { x1: X, x2: X, y1: G.T, y2: G.bot, stroke: css("--ink"), opacity: .6 }, G.c);
    [["obs", G.obs[i]]].concat(G.ms.map(m => [m, G.fc[m][i]])).forEach(([m, v]) => { if (ok(v)) mk("circle", { cx: X, cy: G.y(v), r: 4, fill: m === "obs" ? css("--ink") : color(m), stroke: css("--bg"), "stroke-width": 1.5 }, G.c); });
    $("v-read").innerHTML = `<b>${hourName(G.t0 + i)}</b>: measured <b>${r(G.obs[i])}</b>` + G.ms.map(m => `, ${NAME[m]} ${r(G.fc[m][i])}`).join("");
  }
  const hit = e => { if (!G) return; const r = $("v-chart").getBoundingClientRect(); read(Math.max(G.cut, Math.min(G.n - 1, G.cut + Math.round((e.clientX - r.left - G.L) / G.w * (G.n - 1 - G.cut))))); };
  $("v-chart").addEventListener("pointermove", hit); $("v-chart").addEventListener("pointerdown", hit);
  $("v-chart").addEventListener("pointerleave", e => { if (e.pointerType === "mouse") read(null); });

  function weeks() {
    const w = D.scores[id][adj].weeks[lead] || [], host = $("v-weeks");
    if (w.length < 3) { host.innerHTML = '<p class="muted">Needs three weeks of scores.</p>'; return; }
    const ms = ALL.filter(m => w.some(q => ok(q[m]))), nm = d => new Date(d * 864e5).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" });
    chart(host, ms.map(m => ({ c: color(m), dash: DASH[m], dots: 1, p: w.map(q => [q.d, q[m]]) })), w[0].d - 1, w[w.length - 1].d + 1, w.map(q => [q.d, "Week of " + nm(q.d)]), 150, "Average miss by week");
    host.insertAdjacentHTML("beforeend", `<div class="w-key">${ms.map(m => `<span>${swatch(m)}${NAME[m]}</span>`).join("")}</div>`);
  }
  function all() { tables(); trace(); weeks(); $("v-hist").hidden = !D.history.includes(id); $("v-hist").href = "wind_history.html?station=" + id; }
  $("v-controls").addEventListener("click", e => { const g = e.target.closest("[data-set]"), v = e.target.dataset.v; if (!g || !v) return; if (g.dataset.set === "lead") lead = v; else adj = v; g.querySelectorAll("button").forEach(q => q.setAttribute("aria-pressed", q === e.target ? "true" : "false")); all(); });
  $("v-pick").onchange = e => { id = e.target.value; all(); };
  $("v-dl").onclick = () => {                                 // every score on the page, one row each
    const z = q => ok(q) ? q : "", rows = ["station,hours_ahead,wind,model,hours,miss_kt,lean_kt,hours_21kt,lean_21kt,caught_pct,right_pct"];
    for (const s of D.stations) for (const w of s.factor ? ["asis", "ten"] : ["asis"]) for (const k of LEADS) { const x = D.scores[s.id][w].same[k] || {}; for (const m of ALL) if (x[m]) rows.push([s.name, k, w === "asis" ? "as measured" : "at 10 m", NAME[m], x[m].n, x[m].miss, x[m].lean, x[m].sn, z(x[m].slean), z(x[m].caught), z(x[m].right)].join(",")); }
    const l = document.createElement("a"), url = URL.createObjectURL(new Blob([rows.join("\n") + "\n"], { type: "text/csv" }));
    l.href = url; l.download = "wind-verification.csv"; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  const q = new URLSearchParams(location.search).get("station");
  if (q && D.scores[q]) { id = q; $("v-pick").value = q; }
  all();
  fetch("wind/verify.json").then(r => { if (!r.ok) throw 0; return r.json(); }).then(j => { S = j; trace(); }).catch(() => { $("v-read").textContent = "The hour by hour chart could not be loaded."; });
  window.addEventListener("resize", () => { trace(); weeks(); });
  new MutationObserver(all).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener("change", all);
})();
