/* The Vancouver Island guide's tools (output/vi_guide.html, src/render/vi_guide.py). Each [data-tool] box is filled by the function of that name.
   Numbers come from window.VI_GUIDE (config/vi_findings.json, guide_vi/front.json, guide_vi/quiz.json); the formulas are textbook ones, named in the guide. */
(function () {
  "use strict";
  var D = window.VI_GUIDE, G = 9.81, KT = 0.514444, NS = "http://www.w3.org/2000/svg";
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === "text") e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (k) { if (k) e.appendChild(k); });
    return e;
  }
  function s(parent, tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    parent.appendChild(e);
    return e;
  }
  function svg(box, h, label) {
    var w = Math.max(280, box.clientWidth);
    box.textContent = "";
    return s(box, "svg", { viewBox: "0 0 " + w + " " + h, width: w, height: h, role: "img", "aria-label": label, "class": "vt-svg" });
  }
  function pick(label, options, value, on) {
    var x = el("select", { "aria-label": label }, options.map(function (o) { return el("option", { value: o[0], text: o[1] }); }));
    x.value = value; x.addEventListener("change", on);
    return { box: el("label", { "class": "vt-ctl" }, [el("span", { text: label }), x]), get: function () { return x.value; } };
  }
  function slide(label, min, max, step, value, show, on) {
    var x = el("input", { type: "range", min: min, max: max, step: step, "aria-label": label }), out = el("b", {});
    x.value = value;
    function say() { out.textContent = show(+x.value); x.setAttribute("aria-valuetext", out.textContent); }
    x.addEventListener("input", function () { say(); on(); }); say();
    return { box: el("label", { "class": "vt-ctl vt-range" }, [el("span", { text: label + " " }, [out]), x]), get: function () { return +x.value; } };
  }
  function parts(box, controls) {
    var p = { chart: el("div", { "class": "vt-chart" }), read: el("p", { "class": "vt-read", "aria-live": "polite" }), more: el("div", {}) };
    box.textContent = "";
    box.appendChild(el("div", { "class": "vt-ctls" }, controls.map(function (c) { return c.box; })));
    box.appendChild(p.chart); box.appendChild(p.read); box.appendChild(p.more);
    return p;
  }
  function table(host, head, rows) {
    var old = host.querySelector("details"), open = old && old.open;
    host.textContent = "";
    var d = el("details", { "class": "vic-table" }, [el("summary", { text: "Table view" }), el("div", { "class": "tablewrap" }, [
      el("table", { "class": "grid" }, [el("thead", {}, [el("tr", {}, head.map(function (h) { return el("th", { text: h }); }))]),
        el("tbody", {}, rows.map(function (r) { return el("tr", {}, r.map(function (c, i) { return el(i ? "td" : "th", { text: c }); })); }))])])]);
    d.open = !!open; host.appendChild(d);
  }
  function redraw(box, draw) {
    var w = 0;
    new ResizeObserver(function () { if (box.clientWidth !== w) { w = box.clientWidth; draw(); } }).observe(box);
  }
  /* point at a column of a chart: on(i) for the nearest of n columns between x0 and x1 */
  function hover(v, x0, x1, n, on) {
    function at(e) { var r = v.getBoundingClientRect(), x = (e.clientX - r.left) * v.viewBox.baseVal.width / r.width;
      on(Math.max(0, Math.min(n - 1, Math.floor((x - x0) / (x1 - x0) * n)))); }
    v.addEventListener("pointermove", at); v.addEventListener("pointerdown", at);
  }
  function buoys(need) { return Object.keys(D.buoys).filter(function (b) { return !need || D.buoys[b][need]; }).map(function (b) { return [b, D.buoys[b].name]; }); }
  var TRIP = [4, 9];       /* May to early October: shaded in the month charts */

  function months(v, x, w, top, bottom) {
    s(v, "rect", { x: x(TRIP[0]), y: top, width: x(TRIP[1]) + w * .33 - x(TRIP[0]), height: bottom - top, "class": "vt-trip" });
    MON.forEach(function (m, i) { s(v, "text", { x: x(i) + w / 2, y: bottom + 14, "text-anchor": "middle", "class": "vt-ax" }, w < 30 ? m[0] : m); });
  }

  var tools = {};

  tools.season = function (box) {
    var c = [pick("Buoy", buoys(), "46206", draw), pick("Wind up to", D.winds.map(function (w, i) { return [i, w + " kt"]; }), 2, draw),
      pick("Sea up to", D.seas.map(function (w, i) { return [i, w + " m"]; }), 3, draw),
      pick("Days in a row", D.spells.map(function (n) { return [n, n === 1 ? "1 day" : n + " days"]; }), 1, draw)];
    var p = parts(box, c), best;
    function say(i) {
      var b = D.buoys[c[0].get()], n = c[3].get(), v = b.within[n][i + 1][c[1].get()][c[2].get()];
      p.read.textContent = LONG[i] + ", " + b.name + ": " + (v < 1 && v > 0 ? "under 1" : Math.round(v)) + "% of " + (n === "1" ? "days" : n + "-day spells") +
        " stayed within " + D.winds[c[1].get()] + " kt and " + D.seas[c[2].get()] + " m (" + b.days[i + 1] + " days with records, " + b.years[i + 1] + " years).";
    }
    function draw() {
      var b = D.buoys[c[0].get()], vals = MON.map(function (_, i) { return b.within[c[3].get()][i + 1][c[1].get()][c[2].get()]; });
      var v = svg(p.chart, 210, "Share of days within the limits, by month; the table in the guide's text has the main figures"), W = v.viewBox.baseVal.width, w = W / 12, H = 180;
      var x = function (i) { return i * w; };
      months(v, x, w, 8, H);
      s(v, "line", { x1: 0, x2: W, y1: H, y2: H, "class": "vt-base" });
      var marks = vals.map(function (a, i) {
        var h = Math.max(a > 0 ? 1.5 : 0, a * 1.45), m = s(v, "path", { d: bar(x(i) + w * .18, H - h, w * .64, h), "class": "vt-bar" });
        s(v, "text", { x: x(i) + w / 2, y: H - h - 5, "text-anchor": "middle", "class": "vt-val" }, a > 0 && a < 1 ? "<1" : Math.round(a));
        return m;
      });
      best = vals.indexOf(Math.max.apply(null, vals));
      hover(v, 0, W, 12, function (i) { marks.forEach(function (m, k) { m.classList.toggle("on", k === i); }); say(i); });
      say(best);
    }
    redraw(box, draw);
  };
  function bar(x, y, w, h) {
    var r = Math.min(4, h, w / 2);
    return "M" + x + "," + (y + h) + "V" + (y + r) + "Q" + x + "," + y + " " + (x + r) + "," + y + "H" + (x + w - r) + "Q" + (x + w) + "," + y + " " + (x + w) + "," + (y + r) + "V" + (y + h) + "Z";
  }

  tools.way = function (box) {
    var c = [pick("Buoy", buoys("ahead"), "46132", draw)], p = parts(box, c), NAMES = ["Going up (NW)", "Going down (SE)"];
    function say(i) { var a = D.buoys[c[0].get()].ahead[i + 1]; p.read.textContent = LONG[i] + ": wind of 15 kt or more ahead " + Math.round(a[0]) + "% of the time going up, " + Math.round(a[1]) + "% going down."; }
    function draw() {
      var a = D.buoys[c[0].get()].ahead, v = svg(p.chart, 230, "Share of hours with a headwind, going up and down the coast, by month; table below"), W = v.viewBox.baseVal.width, w = (W - 30) / 12, top = 30, H = 200;
      var x = function (i) { return 30 + i * w; }, y = function (q) { return H - q / 40 * (H - top); };
      months(v, x, w, top, H);
      [0, 20, 40].forEach(function (q) { s(v, "line", { x1: 30, x2: W, y1: y(q), y2: y(q), "class": q ? "vt-grid" : "vt-base" }); s(v, "text", { x: 26, y: y(q) + 4, "text-anchor": "end", "class": "vt-ax" }, q + "%"); });
      var cur = s(v, "line", { y1: top, y2: H, "class": "vt-cur", visibility: "hidden" });
      [0, 1].forEach(function (k) {
        s(v, "path", { d: MON.map(function (_, i) { return (i ? "L" : "M") + (x(i) + w / 2) + "," + y(a[i + 1][k]); }).join(""), "class": "vt-line s" + k });
        MON.forEach(function (_, i) { s(v, "circle", { cx: x(i) + w / 2, cy: y(a[i + 1][k]), r: 4, "class": "vt-dot s" + k }); });
        s(v, "circle", { cx: 36 + k * (W / 2 - 10), cy: 11, r: 5, "class": "vt-dot s" + k });
        s(v, "text", { x: 46 + k * (W / 2 - 10), y: 15, "class": "vt-key" }, NAMES[k]);
      });
      hover(v, 30, W, 12, function (i) { cur.setAttribute("x1", x(i) + w / 2); cur.setAttribute("x2", x(i) + w / 2); cur.setAttribute("visibility", "visible"); say(i); });
      say(6);
      table(p.more, ["Month"].concat(NAMES), MON.map(function (m, i) { return [m, Math.round(a[i + 1][0]) + "%", Math.round(a[i + 1][1]) + "%"]; }));
    }
    redraw(box, draw);
  };

  tools.clock = function (box) {
    var c = [pick("Buoy", buoys(), "46206", draw), pick("Month", LONG.map(function (m, i) { return [i + 1, m]; }), 7, draw)], p = parts(box, c);
    function hh(h) { return (h < 10 ? "0" : "") + h + ":00"; }
    function say(a, h) { p.read.textContent = hh(h) + ": usually " + Math.round(a[h][1]) + " kt, Q25 to Q75 " + Math.round(a[h][0]) + " to " + Math.round(a[h][2]) + " kt."; }
    function draw() {
      var a = D.buoys[c[0].get()].hours[c[1].get()], v = svg(p.chart, 200, "Usual wind by hour of the day; table below"), W = v.viewBox.baseVal.width, top = 12, H = 172, L = 34;
      var x = function (h) { return L + (h + .5) / 24 * (W - L); }, y = function (k) { return H - k / 30 * (H - top); };
      [0, 10, 20, 30].forEach(function (k) { s(v, "line", { x1: L, x2: W, y1: y(k), y2: y(k), "class": k ? "vt-grid" : "vt-base" }); s(v, "text", { x: L - 4, y: y(k) + 4, "text-anchor": "end", "class": "vt-ax" }, k === 30 ? "30 kt" : k); });
      [0, 6, 12, 18].forEach(function (h) { s(v, "text", { x: x(h), y: H + 16, "text-anchor": "middle", "class": "vt-ax" }, h < 10 ? "0" + h : h); });
      s(v, "path", { d: a.map(function (q, h) { return (h ? "L" : "M") + x(h) + "," + y(q[2]); }).join("") + a.map(function (_, i) { var h = 23 - i; return "L" + x(h) + "," + y(a[h][0]); }).join("") + "Z", "class": "vt-band" });
      s(v, "path", { d: a.map(function (q, h) { return (h ? "L" : "M") + x(h) + "," + y(q[1]); }).join(""), "class": "vt-line s0" });
      var dot = s(v, "circle", { r: 5, "class": "vt-dot s0", visibility: "hidden" });
      hover(v, L, W, 24, function (h) { dot.setAttribute("cx", x(h)); dot.setAttribute("cy", y(a[h][1])); dot.setAttribute("visibility", "visible"); say(a, h); });
      var med = a.map(function (q) { return q[1]; }), lo = med.indexOf(Math.min.apply(null, med)), hi = med.indexOf(Math.max.apply(null, med));
      p.read.textContent = med[hi] - med[lo] < 2 ? "Little daily rhythm: the usual wind stays within 2 kt all day." :
        "Lightest about " + hh(lo) + " (" + Math.round(med[lo]) + " kt), strongest about " + hh(hi) + " (" + Math.round(med[hi]) + " kt).";
      table(p.more, ["Hour", "Q25", "Usual", "Q75"], a.map(function (q, h) { return [hh(h)].concat(q.map(function (k) { return k + " kt"; })); }));
    }
    redraw(box, draw);
  };

  tools.height = function (box) {
    var c = [slide("Swell", 0, 6, .5, 3, m, draw), slide("Wind sea", 0, 6, .5, 2, m, draw), slide("Waves you will meet", 1, 4, .5, 3, function (q) { return "about " + n(q); }, draw)];
    function m(q) { return q + " m"; }
    function n(q) { return Math.round(+Math.pow(10, q).toPrecision(1)); }
    var p = parts(box, c);
    function draw() {
      var hs = Math.hypot(c[0].get(), c[1].get()), top = hs * Math.sqrt(Math.log(n(c[2].get())) / 2);
      var rows = [["Average of all waves", hs * .63], ["Significant height (the forecast)", hs], ["Likely highest of " + n(c[2].get()), top]];
      var v = svg(p.chart, 132, "Bars of wave height"), W = v.viewBox.baseVal.width, k = (W - 60) / 18.5;
      rows.forEach(function (r, i) {
        s(v, "text", { x: 0, y: 14 + i * 44, "class": "vt-key" }, r[0]);
        s(v, "rect", { x: 0, y: 20 + i * 44, width: Math.max(1, r[1] * k), height: 14, rx: 3, "class": "vt-bar" + (i === 1 ? " on" : "") });
        s(v, "text", { x: r[1] * k + 6, y: 32 + i * 44, "class": "vt-val" }, r[1].toFixed(1) + " m");
      });
      p.read.textContent = "Together " + hs.toFixed(1) + " m, not " + (c[0].get() + c[1].get()) + " m. One wave near " + top.toFixed(1) + " m is likely; a higher one is possible.";
    }
    redraw(box, draw);
  };

  /* a wave train from deep water onto depth h with current U along it (m/s, negative = against): null if it is stopped */
  function onBar(H0, T, h, U) {
    var w = 2 * Math.PI / T, prev = 0, k, sig = function (q) { return Math.sqrt(G * q * Math.tanh(q * h)); };
    for (k = 1e-4; k < 20; k *= 1.01) { if (sig(k) + k * U >= w) break; prev = k; }
    if (k >= 20) return null;
    for (var i = 0; i < 40; i++) { var mid = (prev + k) / 2; if (sig(mid) + mid * U >= w) k = mid; else prev = mid; }
    var si = sig(k), cg = si / (2 * k) * (1 + 2 * k * h / Math.sinh(Math.min(2 * k * h, 300))) + U;
    if (cg <= 0) return null;
    var L = 2 * Math.PI / k, H = H0 * Math.sqrt(si / w * (G / (2 * w)) / cg), max = .142 * L * Math.tanh(k * h);
    return { H: H, L: L, max: max };
  }
  tools.bar = function (box) {
    var c = [slide("Swell offshore", .5, 5, .5, 2, function (q) { return q + " m"; }, draw), slide("Period", 5, 18, 1, 12, function (q) { return q + " s"; }, draw),
      slide("Depth on the bar", 6, 40, 1, 12, function (q) { return q + " m"; }, draw),
      slide("Current", -3, 6, .5, 0, function (q) { return q > 0 ? q + " kt against the waves" : q < 0 ? -q + " kt with the waves" : "none"; }, draw)];
    var p = parts(box, c);
    function draw() {
      var H0 = c[0].get(), T = c[1].get(), L0 = G * T * T / (2 * Math.PI), r = onBar(H0, T, c[2].get(), -c[3].get() * KT);
      var v = svg(p.chart, 190, "The waves offshore and on the bar, heights drawn 8 times too tall"), W = v.viewBox.baseVal.width, span = 300, kx = W / span, ky = kx * 8;
      function train(y, H, L, name, cls) {
        var d = "", a = Math.min(H / 2 * ky, 42);
        for (var x = 0; x <= W; x += 2) d += (x ? "L" : "M") + x + "," + (y - a * Math.cos(2 * Math.PI * x / kx / L)).toFixed(1);
        s(v, "path", { d: d + "L" + W + "," + (y + 44) + "L0," + (y + 44) + "Z", "class": "vt-sea" }); s(v, "path", { d: d, "class": "vt-line " + cls });
        s(v, "text", { x: 4, y: y + 40, "class": "vt-key" }, name);
      }
      train(50, H0, L0, "Offshore: " + H0 + " m high, " + Math.round(L0) + " m long", "s0");
      var said;
      if (!r) { s(v, "text", { x: 4, y: 150, "class": "vt-key" }, "On the bar: stopped"); said = "The current is too strong for these waves to get past. They pile up and break where it stops them, at the edge of the stream."; }
      else {
        var H = Math.min(r.H, r.max);
        train(143, H, r.L, "On the bar: " + H.toFixed(1) + " m high, " + Math.round(r.L) + " m long", "s1");
        said = (r.H >= r.max ? "Breaking: the waves reach their limit of about " + r.max.toFixed(1) + " m here." :
          r.H * 1.9 >= r.max ? "The biggest waves of the set would break here; this one does not." : "Not breaking in this simple picture.") +
          " Steepness: " + (H / r.L / (H0 / L0)).toFixed(1) + " times offshore.";
      }
      p.read.textContent = said + " Heights are drawn 8 times too tall.";
    }
    redraw(box, draw);
  };

  /* Coastal Engineering Manual: fetch- and duration-limited growth; U10 in m/s, X in m, t in s */
  function grow(U, X, t) {
    var u2 = .001 * (1.1 + .035 * U) * U * U, u = Math.sqrt(u2), full = 211.5 * u2 / G, need = 77.23 * Math.pow(X, .67) / (Math.pow(U, .34) * Math.pow(G, .33));
    var lim = t < need; if (lim) X = Math.pow(t * Math.pow(U, .34) * Math.pow(G, .33) / 77.23, 1 / .67);
    var g = G * X / u2;
    return { H: Math.min(full, .0413 * Math.sqrt(g) * u2 / G), T: Math.min(239.8 * u / G, .751 * Math.pow(g, 1 / 3) * u / G), lim: lim, need: need / 3600 };
  }
  tools.fetch = function (box) {
    var c = [slide("Wind along the channel", 10, 50, 5, 30, function (q) { return q + " kt"; }, draw), slide("Open water upwind", 2, 60, 2, 10, function (q) { return q + " nautical miles"; }, draw),
      slide("Blowing for", 1, 12, 1, 6, function (q) { return q + (q === 1 ? " hour" : " hours"); }, draw)], p = parts(box, c);
    function draw() {
      var U = c[0].get() * KT, t = c[2].get() * 3600, X = c[1].get(), v = svg(p.chart, 200, "Sea height against distance downwind"), W = v.viewBox.baseVal.width, L = 34, top = 12, H = 168;
      var x = function (q) { return L + q / 60 * (W - L - 8); }, y = function (q) { return H - q / 5 * (H - top); }, d = "";
      [0, 1, 2, 3, 4, 5].forEach(function (q) { s(v, "line", { x1: L, x2: W, y1: y(q), y2: y(q), "class": q ? "vt-grid" : "vt-base" }); s(v, "text", { x: L - 4, y: y(q) + 4, "text-anchor": "end", "class": "vt-ax" }, q === 5 ? "5 m" : q); });
      [0, 20, 40, 60].forEach(function (q) { s(v, "text", { x: x(q), y: H + 16, "text-anchor": q === 60 ? "end" : "middle", "class": "vt-ax" }, q + (q === 60 ? " miles downwind" : "")); });
      for (var q = .5; q <= 60; q += .5) d += (d ? "L" : "M") + x(q).toFixed(1) + "," + y(grow(U, q * 1852, t).H).toFixed(1);
      s(v, "path", { d: d, "class": "vt-line s0" });
      var r = grow(U, X * 1852, t); s(v, "circle", { cx: x(X), cy: y(r.H), r: 6, "class": "vt-dot s0" });
      p.read.textContent = "About " + r.H.toFixed(1) + " m, " + Math.round(r.T) + " s. " + (r.lim ? "It is still growing: this wind needs about " + Math.ceil(r.need) + " hours over that distance." : "The distance sets the limit: blowing longer adds little.") + " Current not counted.";
    }
    redraw(box, draw);
  };

  /* capes and straits: the wind by hour at a shore station, and the share of days that stay at or under 20 kt all day */
  tools.capes = function (box) {
    var S = D.stations.stations, c = [pick("Station", Object.keys(S).map(function (k) { return [k, S[k].name]; }), "CWQK", draw), pick("Month", LONG.map(function (m, i) { return [i + 1, m]; }), 7, draw)], p = parts(box, c);
    var line = el("div", { "class": "vt-chart" }); box.insertBefore(line, p.chart);
    function hh(h) { return (h < 10 ? "0" : "") + h + ":00"; }
    function draw() {
      var st = S[c[0].get()], mo = +c[1].get(), a = st.hours[mo], v = svg(line, 200, "Wind by hour of the day; table below"), W = v.viewBox.baseVal.width, top = 12, H = 172, L = 34, top_ = 40;
      var x = function (h) { return L + (h + .5) / 24 * (W - L); }, y = function (k) { return H - Math.min(k, top_) / top_ * (H - top); };
      [0, 10, 20, 30, 40].forEach(function (k) { s(v, "line", { x1: L, x2: W, y1: y(k), y2: y(k), "class": k ? "vt-grid" : "vt-base" }); s(v, "text", { x: L - 4, y: y(k) + 4, "text-anchor": "end", "class": "vt-ax" }, k === 40 ? "40 kt" : k); });
      [0, 6, 12, 18].forEach(function (h) { s(v, "text", { x: x(h), y: H + 16, "text-anchor": "middle", "class": "vt-ax" }, hh(h)); });
      s(v, "path", { d: a.map(function (q, h) { return (h ? "L" : "M") + x(h) + "," + y(q[2]); }).join("") + a.map(function (_, i) { var h = 23 - i; return "L" + x(h) + "," + y(a[h][0]); }).join("") + "Z", "class": "vt-band" });
      s(v, "path", { d: a.map(function (q, h) { return (h ? "L" : "M") + x(h) + "," + y(q[1]); }).join(""), "class": "vt-line s0" });
      var dot = s(v, "circle", { r: 5, "class": "vt-dot s0", visibility: "hidden" });
      hover(v, L, W, 24, function (h) { dot.setAttribute("cx", x(h)); dot.setAttribute("cy", y(a[h][1])); dot.setAttribute("visibility", "visible");
        p.read.textContent = hh(h) + ": usually " + Math.round(a[h][1]) + " kt, Q25 to Q75 " + Math.round(a[h][0]) + " to " + Math.round(a[h][2]) + " kt; 20 kt or more " + a[h][3] + "% of the time."; });
      var m = st.months[mo], g = svg(p.chart, 168, "Share of days that stay at or under 20 kt all day, by month"), w = W / 12, B = 140, gx = function (i) { return i * w; };
      s(g, "text", { x: 0, y: 12, "class": "vt-key" }, "Days at or under 20 kt all day, %"); months(g, gx, w, 18, B); s(g, "line", { x1: 0, x2: W, y1: B, y2: B, "class": "vt-base" });
      MON.forEach(function (_, i) { var q = st.months[i + 1].quiet, h = q * .95; s(g, "path", { d: bar(gx(i) + w * .18, B - h, w * .64, h), "class": "vt-bar" + (i + 1 === mo ? " on" : "") }); s(g, "text", { x: gx(i) + w / 2, y: B - h - 4, "text-anchor": "middle", "class": "vt-val" }, Math.round(q)); });
      p.read.textContent = LONG[mo - 1] + ", " + st.name + ": " + Math.round(m.quiet) + "% of days stayed at or under 20 kt all day (" + m.spread[0] + " to " + m.spread[1] + "% in single years). Wind of 20 kt or more came from the east or southeast " + Math.round(m.east) + "% of the time, and from the west or northwest " + Math.round(m.west) + "%.";
      table(p.more, ["Hour", "Usual kt", "Q25 to Q75", "20 kt or more"], a.map(function (q, h) { return [hh(h), Math.round(q[1]), Math.round(q[0]) + " to " + Math.round(q[2]), q[3] + "%"]; }));
    }
    redraw(box, draw);
  };

  tools.fog = function (box) {
    var S = D.stations.fog, c = [pick("Airport", Object.keys(S).map(function (k) { return [k, S[k].name]; }), "CYAZ", draw), pick("Month", LONG.map(function (m, i) { return [i + 1, m]; }), 8, draw)], p = parts(box, c);
    var line = el("div", { "class": "vt-chart" }); box.insertBefore(line, p.read);
    function hh(h) { return (h < 10 ? "0" : "") + h + ":00"; }
    function draw() {
      var st = S[c[0].get()], mo = +c[1].get(), m = st.months[mo], g = svg(p.chart, 150, "Share of days with fog, by month"), W = g.viewBox.baseVal.width, w = W / 12, B = 122, gx = function (i) { return i * w; };
      s(g, "text", { x: 0, y: 12, "class": "vt-key" }, "Days with fog between 6:00 and 20:00, %"); months(g, gx, w, 18, B); s(g, "line", { x1: 0, x2: W, y1: B, y2: B, "class": "vt-base" });
      MON.forEach(function (_, i) { var q = st.months[i + 1].any, h = q * 2.1; s(g, "path", { d: bar(gx(i) + w * .18, B - h, w * .64, h), "class": "vt-bar" + (i + 1 === mo ? " on" : "") }); s(g, "text", { x: gx(i) + w / 2, y: B - h - 4, "text-anchor": "middle", "class": "vt-val" }, q > 0 && q < 1 ? "<1" : Math.round(q)); });
      var a = st.hours[mo], v = svg(line, 140, "Share of hours with fog, by time of day"), L = 34, H = 116, hw = (W - L) / 24, y = function (q) { return H - q / 30 * (H - 24); };
      s(v, "text", { x: 0, y: 12, "class": "vt-key" }, "Fog by time of day, " + LONG[mo - 1]);
      [0, 10, 20, 30].forEach(function (k) { s(v, "line", { x1: L, x2: W, y1: y(k), y2: y(k), "class": k ? "vt-grid" : "vt-base" }); s(v, "text", { x: L - 4, y: y(k) + 4, "text-anchor": "end", "class": "vt-ax" }, k + "%"); });
      a.forEach(function (q, h) { if (q === null) s(v, "rect", { x: L + h * hw, y: 24, width: hw, height: H - 24, "class": "vt-trip" }); else if (q > 0) s(v, "path", { d: bar(L + h * hw + 1, y(q), hw - 2, H - y(q)), "class": "vt-bar" }); });
      [0, 6, 12, 18].forEach(function (h) { s(v, "text", { x: L + (h + .5) * hw, y: H + 16, "text-anchor": "middle", "class": "vt-ax" }, hh(h)); });
      hover(v, L, W, 24, function (h) { p.read.textContent = hh(h) + ", " + LONG[mo - 1] + ": " + (a[h] === null ? "the airport does not report at this hour." : "fog " + (a[h] > 0 && a[h] < 1 ? "under 1" : Math.round(a[h])) + "% of the time."); });
      p.read.textContent = LONG[mo - 1] + ", " + st.name + ": fog on " + Math.round(m.any) + "% of days (" + m.spread[0] + " to " + m.spread[1] + "% in single years)" + (m.any >= 3 ? ", usually for about " + Math.round(m.usual_hours) + (Math.round(m.usual_hours) === 1 ? " hour." : " hours.") : ".") + (a[0] === null ? " Shaded hours have no reports." : "");
    }
    redraw(box, draw);
  };

  /* the outer coast from satellite radar: a map and a line along the coast, both as a share of the wind on the open water outside */
  var COAST = [[0, "C. Flattery"], [70, "Ucluelet"], [112, "Tofino"], [160, "Estevan"], [244, "Kyuquot"], [284, "Brooks"], [318, "Quatsino"], [362, "C. Scott"]];
  tools.coast = function (box) {
    var C = D.coast, KIND = { nw: "Northwest, 12 kt or more outside", se: "Southeast, 12 kt or more outside", any: "Any wind" };
    var YR = C.seasons, c = [pick("Season", Object.keys(YR).map(function (k) { return [k, YR[k].label]; }), "summer", fill), pick("Wind", [["nw", KIND.nw]], "nw", draw)], p = parts(box, c), NAMES = ["3 to 12 km from land", "12 to 30 km"];
    var line = el("div", { "class": "vt-chart" }); box.insertBefore(line, p.read);
    function fill() {                                /* a season has only the winds it has enough passes for */
      var x = c[1].box.querySelector("select"), was = x.value, K = Object.keys(YR[c[0].get()].kinds);
      x.textContent = ""; K.forEach(function (k) { x.appendChild(el("option", { value: k, text: KIND[k] })); }); x.value = K.indexOf(was) < 0 ? K[0] : was; draw();
    }
    function val(ch) { return ch === "." ? null : 30 + 5 * (ch.charCodeAt(0) - 65); }
    function near(km) { return COAST.reduce(function (a, q) { return Math.abs(q[0] - km) < Math.abs(a[0] - km) ? q : a; })[1]; }
    function draw() {
      var K = YR[c[0].get()].kinds[c[1].get()], B = C.box, ny = K.map.length, nx = K.map[0].length, W = Math.min(560, Math.max(280, p.chart.clientWidth || box.clientWidth - 26));
      var H = Math.round(W * (B[1] - B[0]) / ((B[3] - B[2]) * Math.cos(49.65 * Math.PI / 180)));
      p.chart.textContent = "";
      var v = s(p.chart, "svg", { viewBox: "0 0 " + W + " " + (H + 40), width: W, height: H + 40, role: "img", "aria-label": "Map of the wind off the west coast of Vancouver Island as a share of the wind outside; the table has the figures along the coast", "class": "vt-svg", style: "max-width:" + W + "px" });
      var x = function (o) { return (o - B[2]) / (B[3] - B[2]) * W; }, y = function (a) { return (B[1] - a) / (B[1] - B[0]) * H; }, cw = W / ((B[3] - B[2]) / .075), ch = H / ((B[1] - B[0]) / .05);
      s(v, "rect", { x: 0, y: 0, width: W, height: H, "class": "vt-none" });
      function paint(a) { var d = a - 100; return Math.abs(d) <= 5 ? { "class": "vt-same" } : { "class": d < 0 ? "vt-less" : "vt-more", "fill-opacity": Math.min(.92, .12 + Math.abs(d) / (d < 0 ? 62 : 30) * .8).toFixed(2) }; }
      K.map.forEach(function (r, i) {
        for (var j = 0; j < nx; j++) { var a = val(r[j]); if (a === null) continue;
          var q = paint(a); q.x = Math.round(j * cw); q.y = Math.round(H - (i + 1) * ch); q.width = Math.round((j + 1) * cw) - q.x; q.height = Math.round(H - i * ch) - q.y; s(v, "rect", q); }
      });
      C.land.forEach(function (ring) { s(v, "path", { d: ring.map(function (q, i) { return (i ? "L" : "M") + x(q[0]).toFixed(1) + "," + y(q[1]).toFixed(1); }).join("") + "Z", "class": "vt-land" }); });
      [["Tofino", 49.15, -125.9], ["Estevan", 49.38, -126.5], ["Brooks", 50.1, -127.75], ["C. Scott", 50.72, -128.3]].forEach(function (q) { s(v, "text", { x: x(q[2]) + 6, y: y(q[1]), "class": "vt-place" }, q[0]); });
      [40, 60, 80, 100, 115, 130].forEach(function (a, i) { var q = paint(a), w = W / 6; q.x = i * w; q.y = H + 8; q.width = w - 2; q.height = 10; s(v, "rect", q);
        s(v, "text", { x: i * w + w / 2, y: H + 32, "text-anchor": "middle", "class": "vt-ax" }, a + "%"); });
      v.addEventListener("pointerdown", function (e) {
        var r = v.getBoundingClientRect(), j = Math.floor((e.clientX - r.left) * W / r.width / cw), i = ny - 1 - Math.floor((e.clientY - r.top) * (H + 40) / r.height / ch), a = i >= 0 && i < ny && j >= 0 && j < nx ? val(K.map[i][j]) : null;
        if (a !== null) p.read.textContent = "There: about " + a + "% of the wind outside" + (K.outside_kt ? ", so near " + Math.round(a * K.outside_kt / 100) + " kt when it is " + Math.round(K.outside_kt) + " kt offshore." : ".");
      });
      var g = svg(line, 236, "Wind along the coast, from Cape Flattery to Cape Scott, in two bands off the shore; table below"), L = 36, GW = g.viewBox.baseVal.width, top = 30, b = 196;
      var gx = function (k) { return L + k / 400 * (GW - L - 4); }, gy = function (q) { return b - (q - .2) / 1.2 * (b - top); };
      [.2, .4, .6, .8, 1, 1.2, 1.4].forEach(function (q, i) { s(g, "line", { x1: L, x2: GW, y1: gy(q), y2: gy(q), "class": i && q !== 1 ? "vt-grid" : "vt-base" }); s(g, "text", { x: L - 4, y: gy(q) + 4, "text-anchor": "end", "class": "vt-ax" }, Math.round(q * 100) + "%"); });
      COAST.forEach(function (q, i) { s(g, "line", { x1: gx(q[0]), x2: gx(q[0]), y1: top, y2: b + 4, "class": "vt-grid" }); s(g, "text", { x: gx(q[0]), y: b + (i % 2 ? 32 : 17), "text-anchor": i ? "middle" : "start", "class": "vt-ax" }, q[1]); });
      ["near", "mid"].forEach(function (k, n) {
        var P = Object.keys(K.line[k]).map(Number).sort(function (a, z) { return a - z; }), last = -99;
        s(g, "path", { d: P.map(function (q) { var m = (q - last > 10 ? "M" : "L") + gx(q).toFixed(1) + "," + gy(K.line[k][q][0]).toFixed(1); last = q; return m; }).join(""), "class": "vt-line s" + n });
        s(g, "circle", { cx: 42 + n * (GW / 2), cy: 11, r: 5, "class": "vt-dot s" + n }); s(g, "text", { x: 52 + n * (GW / 2), y: 15, "class": "vt-key" }, NAMES[n]);
      });
      var cur = s(g, "line", { y1: top, y2: b, "class": "vt-cur", visibility: "hidden" });
      function pc(k, km) { var q = K.line[k][km]; return q ? Math.round(q[0] * 100) + "%" : null; }
      hover(g, L, GW - 4, 40, function (i) {
        var km = i * 10 + 5, a = pc("near", km), m = pc("mid", km); cur.setAttribute("x1", gx(km)); cur.setAttribute("x2", gx(km)); cur.setAttribute("visibility", "visible");
        p.read.textContent = "Near " + near(km) + ", " + km + " km along: " + (a || m ? (a ? a + " of the wind outside close in" : "too few passes close in") + (m ? ", " + m + " farther out." : ".") : "too few passes.");
      });
      p.read.textContent = K.passes + " satellite passes, " + Math.round(K.outside_kt) + " kt usual outside. Touch the map or the lines for a figure. Water left plain has too few passes, or is within 3 km of land.";
      table(p.more, ["Along the coast"].concat(NAMES), COAST.map(function (q) { var km = Math.floor(q[0] / 10) * 10 + 5; return [q[1], pc("near", km) || "too few", pc("mid", km) || "too few"]; }));
    }
    redraw(box, fill);
  };

  tools.slack = function (box) {
    var f = function (q) { return q + " kt"; }, c = [slide("Peak of the stream before", 1, 15, .5, 8, f, draw), slide("Peak of the stream after", 1, 15, .5, 10, f, draw), slide("The most you accept", .5, 4, .5, 2, f, draw)], p = parts(box, c);
    function draw() {
      var half = 372, a = c[0].get(), b = c[1].get(), lim = c[2].get(), mins = function (V) { return V <= lim ? half / 2 : half / Math.PI * Math.asin(lim / V); }, A = mins(a), B = mins(b);
      var v = svg(p.chart, 170, "The stream around slack water"), W = v.viewBox.baseVal.width, x = function (t) { return W / 2 + t / 190 * W / 2; }, y = function (k) { return 80 - k / 15 * 66; }, d = "";
      s(v, "rect", { x: x(-A), y: 8, width: x(B) - x(-A), height: 144, "class": "vt-ok" }); s(v, "line", { x1: 0, x2: W, y1: 80, y2: 80, "class": "vt-base" });
      for (var t = -190; t <= 190; t += 5) d += (d ? "L" : "M") + x(t).toFixed(1) + "," + y((t < 0 ? a : b) * Math.sin(-Math.PI * t / half)).toFixed(1);
      s(v, "path", { d: d, "class": "vt-line s0" }); s(v, "circle", { cx: x(0), cy: 80, r: 5, "class": "vt-dot s0" });
      [-180, -120, -60, 0, 60, 120, 180].forEach(function (t) { s(v, "text", { x: x(t), y: 166, "text-anchor": t === -180 ? "start" : t === 180 ? "end" : "middle", "class": "vt-ax" }, t ? (t > 0 ? "+" : "-") + Math.abs(t / 60) + " h" : "slack"); });
      p.read.textContent = "Under " + lim + " kt from about " + Math.round(A) + " minutes before slack to " + Math.round(B) + " minutes after. This assumes a smooth rise and fall over 6.2 hours; real passes turn unevenly, so use the published times and be early.";
    }
    redraw(box, draw);
  };

  tools.front = function (box) {
    var F = D.front, n = F.hours.length, c = [slide("Hour", 0, n - 1, 1, 3, function (i) { return F.hours[i] + ":00 " + F.zone; }, draw)], p = parts(box, c), asked = false;
    var DIR = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"], next = el("button", { type: "button", "class": "vt-btn", text: "Next hour" });
    next.addEventListener("click", function () { var x = box.querySelector("input"); x.value = +x.value + 1; x.dispatchEvent(new Event("input")); });
    box.querySelector(".vt-ctls").appendChild(next);
    var quiz = el("div", { hidden: "" }); box.appendChild(quiz);
    ask(quiz, { q: "It is 10:00. La Perouse Bank has turned: pressure up, wind down and swinging to the south. Neah Bay still has an easterly. When does the wind turn at Neah Bay?",
      a: ["Within the hour", "In 2 to 6 hours", "Not today"], ok: 1, why: "The pressure there bottomed at 11:00, 2 hours after La Perouse, which is the usual lead. The wind held from the east until 13:00 and went southwest by 15:00. Move on and see." });
    function draw() {
      var i = c[0].get(), v = svg(p.chart, 3 * 86 + 18, "Pressure at three buoys up to the chosen hour"), W = v.viewBox.baseVal.width, x = function (h) { return 8 + h / (n - 1) * (W - 16); };
      F.stations.forEach(function (st, k) {
        var P = st.rows.map(function (r) { return r[0]; }), lo = Math.min.apply(null, P), hi = Math.max.apply(null, P), y0 = k * 86, y = function (q) { return y0 + 76 - (q - lo) / (hi - lo) * 46; }, r = st.rows[i];
        s(v, "line", { x1: 0, x2: W, y1: y0 + 82, y2: y0 + 82, "class": "vt-grid" });
        s(v, "text", { x: 0, y: y0 + 15, "class": "vt-name" }, st.name);
        s(v, "text", { x: W, y: y0 + 15, "text-anchor": "end", "class": "vt-key" }, DIR[Math.round(r[1] / 45) % 8] + " " + r[2] + " kt, " + r[0].toFixed(1) + " hPa" + (r[3] !== undefined ? ", " + r[3].toFixed(1) + " m" : ""));
        s(v, "path", { d: P.slice(0, i + 1).map(function (q, h) { return (h ? "L" : "M") + x(h) + "," + y(q); }).join(""), "class": "vt-line s0" });
        if (i > st.turn) { s(v, "line", { x1: x(st.turn), x2: x(st.turn), y1: y0 + 24, y2: y0 + 82, "class": "vt-cur" }); s(v, "text", { x: x(st.turn) + 4, y: y0 + 34, "class": "vt-ax" }, "lowest " + st.turn + ":00"); }
        s(v, "circle", { cx: x(i), cy: y(r[0]), r: 5, "class": "vt-dot s0" });
      });
      [0, 6, 12, 18].forEach(function (h) { s(v, "text", { x: x(h), y: 3 * 86 + 12, "text-anchor": h ? (h === 18 ? "end" : "middle") : "start", "class": "vt-ax" }, (h < 10 ? "0" : "") + h + ":00"); });
      next.disabled = i === n - 1;
      if (i >= 10) asked = true;
      quiz.hidden = !asked;
      p.read.textContent = i < 8 ? "All three are falling, with the wind from the southeast or east. Nothing has passed yet." : i < 9 ? "South Brooks has stopped falling. Watch its wind next." :
        i < 10 ? "South Brooks has turned: pressure up, wind south and half what it was. La Perouse is at its lowest." : i < 11 ? "La Perouse has turned too: pressure up, wind down. The sea at South Brooks is still 6.6 m." :
        i < 12 ? "Neah Bay's pressure is at its lowest, and its wind is still easterly." : i < 14 ? "Neah Bay's pressure is rising, but its wind is still easterly." : i < 15 ? "Neah Bay's wind is starting to swing." : "The front has passed all three.";
    }
    redraw(box, draw);
  };

  function ask(host, q) {
    var why = el("p", { "class": "vt-why", "aria-live": "polite" }), done = [];
    var b = q.a.map(function (a, i) {
      var x = el("button", { type: "button", "class": "vt-btn", text: a });
      x.addEventListener("click", function () {
        done.forEach(function (k) { k.classList.remove("right", "wrong"); });
        x.classList.add(i === q.ok ? "right" : "wrong"); done = [x];
        why.textContent = (i === q.ok ? "Right. " + q.why : "Not that one. Have another look.");
      });
      return x;
    });
    host.appendChild(el("div", { "class": "vt-q" }, [el("p", { text: q.q }), el("div", { "class": "vt-as" }, b), why]));
  }
  tools.quiz = function (box) { box.textContent = ""; D.quiz.forEach(function (q) { ask(box, q); }); };

  window.VI_GUIDE_MATH = { onBar: onBar, grow: grow };
  document.querySelectorAll("[data-tool]").forEach(function (b) { tools[b.dataset.tool](b); });
})();
