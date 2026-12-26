/* The synoptic timeline's time cursor, layer switches and mini map (src/render/synoptic_chart.py).

   Move over the chart (or drag on a phone, or use the arrow keys) and one line runs through every
   row; the readout under it says, for that hour, the flow aloft (the forecasters' and the GFS's),
   the systems, the nearest GFS low (how far and which way from Seattle, its pressure, deepening or
   filling), the zone wind and the pressure at the stations; the map moves each low's dot along its
   track. The layer buttons hide whole rows and close the gap. Pacific time, like the chart. */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  // Pacific time, named (PST or PDT), like the chart's day columns, whatever the reader's own zone
  var fmt = new Intl.DateTimeFormat("en-US", {timeZone: "America/Los_Angeles", weekday: "short",
    day: "numeric", month: "short", hour: "numeric", timeZoneName: "short"});
  var hourFmt = new Intl.DateTimeFormat("en-US", {timeZone: "America/Los_Angeles", weekday: "short", hour: "numeric",
    timeZoneName: "short"});

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;"}[c];
    });
  }

  function at(spans, t) {               // the span covering t: [a, b, ...]
    for (var i = 0; i < spans.length; i++) if (spans[i][0] <= t && t < spans[i][1]) return spans[i];
    return null;
  }

  function interp(path, t) {            // a low at time t: [t, lat, lon, p, nm, dir, mx, my], or null
    if (!path.length || t < path[0][0] || t > path[path.length - 1][0]) return null;
    for (var i = 1; i < path.length; i++) {
      var a = path[i - 1], b = path[i];
      if (t <= b[0]) {
        var f = b[0] === a[0] ? 0 : (t - a[0]) / (b[0] - a[0]);
        var q = [t];
        for (var k = 1; k < a.length; k++) q.push(typeof a[k] === "number" ? a[k] + (b[k] - a[k]) * f : (f < 0.5 ? a[k] : b[k]));
        return q;
      }
    }
    return null;
  }

  function trend(path, t) {             // hPa change over the 6 h around t
    var a = interp(path, t - 3 * 3600e3), b = interp(path, t + 3 * 3600e3);
    return a && b ? b[3] - a[3] : null;
  }

  function value(series, t) {           // a pressure series at t, and its change over the 3 h before
    var v = null, prev = null;
    for (var i = 1; i < series.length; i++) {
      var a = series[i - 1], b = series[i];
      if (a[0] <= t && t <= b[0]) v = a[1] + (b[1] - a[1]) * ((t - a[0]) / Math.max(1, b[0] - a[0]));
      if (a[0] <= t - 3 * 3600e3 && t - 3 * 3600e3 <= b[0]) prev = a[1] + (b[1] - a[1]) * ((t - 3 * 3600e3 - a[0]) / Math.max(1, b[0] - a[0]));
    }
    return v == null ? null : [v, prev == null ? null : v - prev];
  }

  function readout(d, t) {
    var bits = [];
    var f = at(d.flow, t), g = at(d.gfs, t);
    if (f || g) {
      var same = f && g && f[2] === g[2];
      bits.push("<b>Aloft</b> " + (f ? esc(f[2]) : "—") + (g ? (same ? ' <span class="syn-ok">(GFS agrees)</span>' :
        ' <span class="muted">(GFS: ' + esc(g[2]) + ")</span>") : ""));
    }
    var sys = d.sys.filter(function (s) { return s[0] <= t && t < s[1]; });
    if (sys.length) bits.push("<b>Systems</b> " + sys.map(function (s) {
      return esc(s[2]) + (s[3] === "agrees" ? ' <span class="syn-ok">✓</span>' : s[3] === "none" ? ' <span class="muted">?</span>' : "");
    }).join(", "));
    var best = null;
    d.lows.forEach(function (l) {
      var q = interp(l.path, t);
      if (q && (!best || q[4] < best.q[4])) best = {q: q, l: l};
    });
    if (best) {
      var dp = trend(best.l.path, t);
      var tr = dp == null ? "" : dp <= -1 ? ", deepening " + Math.round(-dp) + " hPa in 6 h" : dp >= 1 ? ", filling" : ", steady";
      bits.push("<b>Nearest GFS low</b> " + Math.round(best.q[4] / 10) * 10 + " nm " + esc(best.q[5]) + " of Seattle, " +
        Math.round(best.q[3]) + " hPa" + tr + (best.l.bomb && dp != null && dp <= -6 ? " (a bomb)" : ""));
    }
    var w = d.wind.map(function (r) { var s = at(r[1], t); return s ? esc(r[0]) + " " + esc(s[2]) : null; })
      .filter(Boolean);
    if (w.length) bits.push("<b>Wind</b> " + w.join(" · "));
    var rn = (d.rain || []).map(function (r) { var s = at(r[1], t); return s ? esc(r[0]) + " " + esc(s[2]) : null; })
      .filter(Boolean);
    if (rn.length) bits.push("<b>Rain</b> " + rn.join(" · ") + ' <span class="muted">in 6 h</span>');
    var p = d.mslp.map(function (r) {
      var v = value(r[1], t);
      if (!v) return null;
      var c = v[1] == null ? "" : v[1] <= -1 ? " ↓" + Math.abs(v[1]).toFixed(0) : v[1] >= 1 ? " ↑" + v[1].toFixed(0) : "";
      return esc(r[0]) + " " + v[0].toFixed(0) + c;
    }).filter(Boolean);
    if (p.length) bits.push("<b>Pressure</b> " + p.slice(0, 3).join(" · ") + ' <span class="muted">hPa, 3 h change</span>');
    var sp = d.spread && d.spread.length ? value(d.spread, t) : null;
    if (sp && t >= Date.now() - 3 * 3600e3) bits.push("<b>Ensemble spread</b> ±" + sp[0].toFixed(1) + " hPa" +
      (sp[0] >= 4 ? ' <span class="muted">(the members disagree: timing uncertain)</span>' :
       sp[0] < 1.5 ? ' <span class="muted">(the members agree)</span>' : ""));
    return "<b>" + esc(fmt.format(new Date(t))) + "</b>" + (bits.length ? " — " + bits.join("; ") : "");
  }

  function moveMap(map, d, t) {
    if (!map) return;
    var k = +map.dataset.k || 1;
    d.lows.forEach(function (l) {
      var dot = map.querySelector('.syn-map-dot[data-i="' + l.i + '"]');
      var lab = map.querySelector('.syn-map-lab[data-i="' + l.i + '"]');
      var trk = map.querySelector('.syn-map-trk[data-i="' + l.i + '"]');
      if (!dot) return;
      var q = interp(l.path, t);
      if (!q) { dot.setAttribute("cx", -20); lab.setAttribute("x", -50); if (trk) trk.classList.remove("on"); return; }
      var dp = trend(l.path, t);
      dot.setAttribute("cx", q[6].toFixed(1)); dot.setAttribute("cy", q[7].toFixed(1));
      dot.setAttribute("r", (k * Math.max(3, Math.min(8, 3 + (1010 - q[3]) / 9))).toFixed(2));
      dot.setAttribute("class", "syn-map-dot" + (dp != null && dp <= -1 ? " deep" : dp != null && dp >= 1 ? " fill" : ""));
      lab.setAttribute("x", (q[6] + 8 * k).toFixed(1)); lab.setAttribute("y", (q[7] + 3 * k).toFixed(1));
      lab.textContent = Math.round(q[3]);
      if (trk) trk.classList.add("on");
    });
    fronts(map, d, t);
    var tt = map.querySelector(".syn-map-t");
    if (tt) tt.textContent = hourFmt.format(new Date(t));
  }

  /* With SLIDE on: fronts as WPC and OPC drew them (src/render/synoptic_chart.map_fronts), moving with the cursor:
     between two charts each front linked to its successor slides from one position to the other, and
     a front on only one of them fades in or out; within 13 h before the first or after the last
     chart, that chart as drawn. Tried and dropped (2026-12-14): across gaps over 12 h, the nearer
     chart as drawn instead of sliding. Against WPC's analysis at 30, 36 and 42 h between OPC's 24 h
     and 48 h charts (18 issues), slid fronts were nearer: WPC's fronts with a line within 150 km
     44/38/42% slid, 28/19/31% the nearer chart. */
  function pts(flat) { var o = []; for (var i = 0; i + 1 < flat.length; i += 2) o.push([flat[i], flat[i + 1]]); return o; }
  function resample(P, n) {
    var d = [0], i;
    for (i = 1; i < P.length; i++) d.push(d[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    var L = d[d.length - 1], o = [], j = 0;
    if (!L) { for (i = 0; i < n; i++) o.push(P[0]); return o; }
    for (i = 0; i < n; i++) {
      var s = L * i / (n - 1);
      while (j < d.length - 2 && d[j + 1] < s) j++;
      var f = (s - d[j]) / ((d[j + 1] - d[j]) || 1);
      o.push([P[j][0] + (P[j + 1][0] - P[j][0]) * f, P[j][1] + (P[j + 1][1] - P[j][1]) * f]);
    }
    return o;
  }
  /* Fronts only where someone drew them (2026-12-14): within NEAR of the hour of a chart (WPC's
     analyses, OPC's forecast charts, WPC's coded forecast hours), that chart as drawn, labelled with
     its hour; in between, none, and the label says when the next is. A front moves 100 km or so in
     3 h, a few pixels here. Sliding between charts (below) is kept but off: SLIDE. */
  var SLIDE = false, NEAR = 3 * 3600e3;
  function drawnAt(d, t) {
    var C = [];
    d.fronts.forEach(function (c) { C.push(c); (c.mids || []).forEach(function (m) { C.push(m); }); });
    var best = null, nxt = null;
    C.forEach(function (c) {
      var dt = Math.abs(c.t - t);
      if (dt <= NEAR && (!best || dt < Math.abs(best.t - t))) best = c;
      if (c.t > t && (!nxt || c.t < nxt.t)) nxt = c;
    });
    return [best, nxt];
  }
  function fronts(map, d, t) {
    var g = map.querySelector(".syn-map-fronts"), src = map.querySelector(".syn-map-fsrc");
    if (!g || !d.fronts || !d.fronts.length) return;
    var F = d.fronts, k = +map.dataset.k || 1, H = 13 * 3600e3, items = [], label = "";
    if (!SLIDE) {
      var bn = drawnAt(d, t), c = bn[0];
      if (c) {
        c.lines.forEach(function (l) { items.push([l[0], pts(l[1]), 1]); });
        var off = Math.round((t - c.t) / 3600e3);
        label = c.src + " · " + hourFmt.format(new Date(c.t)) + (off ? " (" + Math.abs(off) + " h off)" : "");
      } else {
        label = "none drawn for this hour" + (bn[1] ? "; next " + (bn[1].short || bn[1].src).split(",")[0] + ", " + hourFmt.format(new Date(bn[1].t)) : "");
      }
      g.innerHTML = items.map(function (it) { return frontSVG(it[0], it[1], k); }).join("");
      if (src) src.textContent = "Fronts: " + label;
      return;
    }
    var last = F[F.length - 1], i = 0;
    while (i < F.length - 1 && F[i + 1].t <= t) i++;
    if (t < F[0].t || t >= last.t) {
      var c = t < F[0].t ? F[0] : last;
      if (Math.abs(c.t - t) <= H) {
        c.lines.forEach(function (l) { items.push([l[0], pts(l[1]), 1]); });
        label = c.src + ", " + hourFmt.format(new Date(c.t));
      }
    } else {
      var a = F[i], b = F[i + 1], f = (t - a.t) / (b.t - a.t), ua = {}, ub = {};
      a.next.forEach(function (m) {
        ua[m[0]] = ub[m[1]] = true;
        var A = pts(a.lines[m[0]][1]), B = pts(b.lines[m[1]][1]);
        if (m[2]) B.reverse();
        var n = Math.max(8, Math.min(80, Math.max(A.length, B.length))), RA = resample(A, n), RB = resample(B, n);
        // through WPC's forecast in between, where it has one: piecewise between the waypoints
        var K = [[a.t, RA]].concat((m[3] || []).map(function (x) { return [x[0], pts(x[1])]; }), [[b.t, RB]]), q = 0;
        while (q < K.length - 2 && K[q + 1][0] <= t) q++;
        var g0 = K[q][1], g1 = K[q + 1][1], h = (t - K[q][0]) / (K[q + 1][0] - K[q][0]);
        items.push([f < 0.5 ? a.lines[m[0]][0] : b.lines[m[1]][0],
          g0.map(function (p, z) { return [p[0] + (g1[z][0] - p[0]) * h, p[1] + (g1[z][1] - p[1]) * h]; }), 1]);
      });
      // a front on only one chart cross-fades, so in between both are faintly there, never neither
      a.lines.forEach(function (l, z) { if (!ua[z] && f < 0.95) items.push([l[0], pts(l[1]), Math.max(0.15, 1 - f)]); });
      b.lines.forEach(function (l, z) { if (!ub[z] && f > 0.05) items.push([l[0], pts(l[1]), Math.max(0.15, f)]); });
      label = f === 0 ? a.src + ", " + hourFmt.format(new Date(a.t))
        : (a.short || a.src) + " → " + ((b.short || b.src).split(" ")[0] === (a.short || a.src).split(" ")[0]
          ? (b.short || b.src).split(" ").slice(1).join(" ") : (b.short || b.src))
          + (a.via ? ", via " + a.via : ", to the hour");
    }
    g.innerHTML = items.map(function (it) {
      var svg = frontSVG(it[0], it[1], k);
      return it[2] < 1 ? '<g opacity="' + it[2].toFixed(2) + '">' + svg + "</g>" : svg;
    }).join("");
    if (src) src.textContent = label ? "Fronts: " + label : "";
  }

  /* One front as OPC draws it: the line, and its pips on the side it moves toward: triangles on a
     cold front, semicircles on a warm one, both in turn on an occlusion, and on a stationary front
     blue triangles one side and red semicircles the other. The charts give positions, not motion, so
     the side is the way such fronts move here: cold fronts east and south, warm fronts north and
     east, occlusions east. A trough is a dashed line with no pips. */
  var PREF = {cold: [1, 0.6], warm: [0.6, -1], occluded: [1, -0.2], stationary: [0.2, 1]};
  function frontSVG(kind, P, k) {
    var pts = P.map(function (q) { return q[0].toFixed(1) + "," + q[1].toFixed(1); }).join(" ");
    var line = '<polyline class="syn-fr syn-fr-' + kind + '" points="' + pts + '"/>';
    if (kind === "trough" || P.length < 2) return line;
    var seg = [], tot = 0;
    for (var i = 1; i < P.length; i++) {
      var dx = P[i][0] - P[i - 1][0], dy = P[i][1] - P[i - 1][1], L = Math.hypot(dx, dy);
      if (L > 0) { seg.push([P[i - 1], dx / L, dy / L, L, tot]); tot += L; }
    }
    if (!seg.length) return line;
    // which side: the normal (-ty, tx) or its opposite, whichever faces the way the front moves
    var pref = PREF[kind] || [1, 0], side = 0;
    seg.forEach(function (s) { side += (-s[2] * pref[0] + s[1] * pref[1]) * s[3]; });
    side = side >= 0 ? 1 : -1;
    var gap = 13 * k, size = 3.6 * k, pips = {cold: [], warm: []}, n = 0;
    for (var at = gap * 0.6; at < tot - size; at += gap, n++) {
      var s = seg.find(function (q) { return at <= q[4] + q[3]; }) || seg[seg.length - 1];
      var u = at - s[4], tx = s[1], ty = s[2];
      var cx = s[0][0] + tx * u, cy = s[0][1] + ty * u, nx = -ty * side, ny = tx * side;
      var tri = kind === "cold" || (kind === "occluded" && n % 2 === 0) || (kind === "stationary" && n % 2 === 0);
      if (kind === "stationary" && !tri) { nx = -nx; ny = -ny; }
      if (tri) {
        pips.cold.push("M" + (cx - tx * size).toFixed(1) + "," + (cy - ty * size).toFixed(1)
          + "L" + (cx + nx * size * 1.25).toFixed(1) + "," + (cy + ny * size * 1.25).toFixed(1)
          + "L" + (cx + tx * size).toFixed(1) + "," + (cy + ty * size).toFixed(1) + "Z");
      } else {
        var arc = [];
        for (var a = 0; a <= 6; a++) {
          var th = Math.PI * a / 6, c = Math.cos(th), sn = Math.sin(th);
          arc.push((cx - tx * size * c + nx * size * sn).toFixed(1) + "," + (cy - ty * size * c + ny * size * sn).toFixed(1));
        }
        pips.warm.push("M" + arc.join("L") + "Z");
      }
    }
    var cls = kind === "stationary" ? ["cold", "warm"] : [kind, kind];
    return line + (kind === "stationary" ? '<polyline class="syn-fr syn-fr-stationary2" points="' + pts + '"/>' : "")
      + (pips.cold.length ? '<path class="syn-pip syn-pip-' + cls[0] + '" d="' + pips.cold.join("") + '"/>' : "")
      + (pips.warm.length ? '<path class="syn-pip syn-pip-' + cls[1] + '" d="' + pips.warm.join("") + '"/>' : "");
  }

  /* The GFS fields on the mini map (src/harvest/gfs_maps.py: 1° grids every 6 h, as ints). For the
     cursor's exact hour the two steps either side are blended, so the pattern moves smoothly as
     you scroll; then drawn here: isobars every 4 hPa with H and L, 500 mb every 6 dam (564 bold),
     the 250 mb jet and the 2 m temperature as smooth shading under the coast, 10 m wind barbs.
     A forecast of the GFS drawn by code, styled after the OPC charts; not an OPC analysis. */
  var SCALE = {p: [0.1, 1000], z: [0.1, 0], j: [1, 0], t2: [0.1, 0], u: [0.1, 0], v: [0.1, 0],
    u5: [1, 0], v5: [1, 0], r: [0.1, 0], te: [0.1, 0]};
  var LAYERS = ["mslp", "z500", "jet", "wind", "temp", "precip", "thetae", "mfront"];
  // 850 mb theta-e, K: a ramp from cold, dry air to warm, moist air; fronts are where it bunches up
  var TE_RAMP = [[264, [94, 60, 153]], [278, [59, 110, 190]], [290, [70, 160, 150]], [302, [170, 190, 80]],
    [314, [240, 170, 60]], [326, [215, 70, 50]]];
  function teColor(v) {
    if (v <= TE_RAMP[0][0]) return TE_RAMP[0][1];
    for (var i = 1; i < TE_RAMP.length; i++) if (v <= TE_RAMP[i][0]) {
      var a = TE_RAMP[i - 1], b = TE_RAMP[i], f = (v - a[0]) / (b[0] - a[0]);
      return [0, 1, 2].map(function (k) { return a[1][k] + (b[1][k] - a[1][k]) * f; });
    }
    return TE_RAMP[TE_RAMP.length - 1][1];
  }

  function decode(step) {
    var out = {t: Date.parse(step.t)};
    Object.keys(SCALE).forEach(function (k) {
      var a = step[k];
      if (!a) return;
      var f = new Float32Array(a.length), s = SCALE[k];
      for (var i = 0; i < a.length; i++) f[i] = a[i] * s[0] + s[1];
      out[k] = f;
    });
    return out;
  }

  function blend(a, b, f, k) {
    if (!a[k] || !b[k]) return a[k] || b[k];
    var o = new Float32Array(a[k].length);
    for (var i = 0; i < o.length; i++) o[i] = a[k][i] + (b[k][i] - a[k][i]) * f;
    return o;
  }

  function upsample(Z, nr, nc) {      // bilinear, twice as fine: rounder contours
    var R = nr * 2 - 1, C = nc * 2 - 1, o = new Float32Array(R * C);
    for (var r = 0; r < R; r++) for (var c = 0; c < C; c++) {
      var r0 = r >> 1, c0 = c >> 1, r1 = Math.min(nr - 1, r0 + (r & 1)), c1 = Math.min(nc - 1, c0 + (c & 1));
      o[r * C + c] = (Z[r0 * nc + c0] + Z[r0 * nc + c1] + Z[r1 * nc + c0] + Z[r1 * nc + c1]) / 4;
    }
    return {Z: o, nr: R, nc: C};
  }

  var CASES = [[], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], null, [[0, 2]], [[3, 2]], [[2, 3]], [[0, 2]], null,
    [[1, 2]], [[1, 3]], [[0, 1]], [[0, 3]], []];

  function iso(g, lev, X, Y) {        // marching squares: [[x1, y1, x2, y2], ...]
    var Z = g.Z, nr = g.nr, nc = g.nc, segs = [];
    for (var r = 0; r < nr - 1; r++) for (var c = 0; c < nc - 1; c++) {
      var v = [Z[r * nc + c], Z[r * nc + c + 1], Z[(r + 1) * nc + c + 1], Z[(r + 1) * nc + c]];
      var k = (v[0] > lev) | (v[1] > lev) << 1 | (v[2] > lev) << 2 | (v[3] > lev) << 3;
      if (k === 0 || k === 15) continue;
      var P = [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]];
      var e = function (i) {
        var j = (i + 1) % 4, t = (lev - v[i]) / ((v[j] - v[i]) || 1e-9);
        return [X(P[i][0] + (P[j][0] - P[i][0]) * t), Y(P[i][1] + (P[j][1] - P[i][1]) * t)];
      };
      var pairs = CASES[k];
      if (!pairs) {                    // a saddle: decided by the cell's middle
        var mid = (v[0] + v[1] + v[2] + v[3]) / 4 > lev;
        pairs = k === 5 ? (mid ? [[3, 2], [0, 1]] : [[3, 0], [1, 2]]) : (mid ? [[0, 3], [1, 2]] : [[0, 1], [2, 3]]);
      }
      pairs.forEach(function (q) { var a = e(q[0]), b = e(q[1]); segs.push([a[0], a[1], b[0], b[1]]); });
    }
    return segs;
  }

  /* The model's fronts (a "Model fronts" layer, off by default; 2026-12-14): the thermal front
     parameter on the GFS 850 mb theta-e, TFP = -grad|grad te| . grad te/|grad te| (Hewson 1998; as in
     src/process/front_guide.py), its zero line where the gradient across it peaks (TFP rising toward
     the warm air), the gradient at least MF_GRAD K per 100 km, and lines at least MF_LEN km long.
     Chosen against the forecasters' fronts on the 14 Dec 06Z run: about 57% of what it draws lies
     within 250 km of a front WPC or OPC drew, and 75% of theirs have a model line near; the rest are
     the model's other theta-e boundaries. The model's view, beside the forecasters', not a correction.
     Under the lines, the gradient itself shaded (MF_STEPS), with a key in the map's corner. */
  var MF_GRAD = 2.5, MF_LEN = 600, KM100 = 111.2 / 100;
  function modelFronts(te, G) {
    var nr = G.nlat, nc = G.nlon, n = nr * nc, s = new Float32Array(n), r, c, i;
    for (r = 0; r < nr; r++) for (c = 0; c < nc; c++) {          // one 3x3 mean, edges held
      var sum = 0;
      for (var dr = -1; dr <= 1; dr++) for (var dc = -1; dc <= 1; dc++) {
        var rr = Math.min(nr - 1, Math.max(0, r + dr)), cc = Math.min(nc - 1, Math.max(0, c + dc));
        sum += te[rr * nc + cc];
      }
      s[r * nc + c] = sum / 9;
    }
    function grad(F) {                  // K per 100 km, as numpy.gradient: central inside, one-sided at the edges
      var gx = new Float32Array(n), gy = new Float32Array(n);
      for (r = 0; r < nr; r++) {
        var kx = G.dlon * KM100 * Math.cos((G.lat0 + r * G.dlat) * Math.PI / 180), ky = G.dlat * KM100;
        for (c = 0; c < nc; c++) {
          i = r * nc + c;
          var c0 = Math.max(0, c - 1), c1 = Math.min(nc - 1, c + 1), r0 = Math.max(0, r - 1), r1 = Math.min(nr - 1, r + 1);
          gx[i] = (F[r * nc + c1] - F[r * nc + c0]) / ((c1 - c0) * kx);
          gy[i] = (F[r1 * nc + c] - F[r0 * nc + c]) / ((r1 - r0) * ky);
        }
      }
      return [gx, gy];
    }
    var d = grad(s), dx = d[0], dy = d[1], g = new Float32Array(n);
    for (i = 0; i < n; i++) g[i] = Math.hypot(dx[i], dy[i]);
    var gg = grad(g), tfp = new Float32Array(n);
    for (i = 0; i < n; i++) tfp[i] = g[i] > 1e-6 ? -(gg[0][i] * dx[i] + gg[1][i] * dy[i]) / g[i] : 0;
    var tt = grad(tfp), mx = new Float32Array(n);
    for (i = 0; i < n; i++) mx[i] = g[i] > 1e-6 ? (tt[0][i] * dx[i] + tt[1][i] * dy[i]) / g[i] : 0;
    function at(F, rf, cf) {
      var r0 = Math.min(nr - 2, Math.max(0, Math.floor(rf))), c0 = Math.min(nc - 2, Math.max(0, Math.floor(cf)));
      var fr = rf - r0, fc = cf - c0;
      return F[r0 * nc + c0] * (1 - fr) * (1 - fc) + F[(r0 + 1) * nc + c0] * fr * (1 - fc)
        + F[r0 * nc + c0 + 1] * (1 - fr) * fc + F[(r0 + 1) * nc + c0 + 1] * fr * fc;
    }
    var id = function (z) { return z; };
    var segs = iso({Z: tfp, nr: nr, nc: nc}, 0, id, id).filter(function (q) {     // grid (col, row) coordinates
      var cm = (q[0] + q[2]) / 2, rm = (q[1] + q[3]) / 2;
      return at(g, rm, cm) >= MF_GRAD && at(mx, rm, cm) > 0;
    });
    // chained into lines through shared ends, then kept if long enough
    var key = function (x, y) { return x.toFixed(3) + "," + y.toFixed(3); }, ends = {}, used = new Uint8Array(segs.length), lines = [];
    segs.forEach(function (q, z) { [key(q[0], q[1]), key(q[2], q[3])].forEach(function (k) { (ends[k] = ends[k] || []).push(z); }); });
    segs.forEach(function (q, z) {
      if (used[z]) return;
      used[z] = 1;
      var L = [[q[0], q[1]], [q[2], q[3]]];
      [true, false].forEach(function (atEnd) {
        for (;;) {
          var p = atEnd ? L[L.length - 1] : L[0], nx = (ends[key(p[0], p[1])] || []).find(function (w) { return !used[w]; });
          if (nx == null) break;
          used[nx] = 1;
          var w = segs[nx], far = key(w[0], w[1]) === key(p[0], p[1]) ? [w[2], w[3]] : [w[0], w[1]];
          if (atEnd) L.push(far); else L.unshift(far);
        }
      });
      var km = 0;
      for (var j = 1; j < L.length; j++) {
        var lat = G.lat0 + (L[j][1] + L[j - 1][1]) / 2 * G.dlat;
        km += 111.2 * Math.hypot((L[j][1] - L[j - 1][1]) * G.dlat, (L[j][0] - L[j - 1][0]) * G.dlon * Math.cos(lat * Math.PI / 180));
      }
      if (km >= MF_LEN) lines.push(L);
    });
    return {lines: lines, g: g};
  }
  // the gradient's shading steps, K per 100 km, and how strongly each is shaded
  var MF_STEPS = [[1.5, 0.14], [2.5, 0.26], [4, 0.4], [6, 0.55]];
  function mfAlpha(v) { var a = 0; MF_STEPS.forEach(function (q) { if (v >= q[0]) a = q[1]; }); return a; }

  function pathOf(segs) {
    var s = "";
    for (var i = 0; i < segs.length; i++) {
      var q = segs[i];
      s += "M" + q[0].toFixed(1) + "," + q[1].toFixed(1) + "L" + q[2].toFixed(1) + "," + q[3].toFixed(1);
    }
    return s;
  }

  function extrema(Z, nr, nc, rad, min) {   // local highs and lows, clear of the edge
    var out = [];
    for (var r = 2; r < nr - 2; r++) for (var c = 2; c < nc - 4; c++) {     // not over the Rockies' edge
      var v = Z[r * nc + c], hi = true, lo = true, sum = 0, n = 0;
      for (var dr = -rad; dr <= rad && (hi || lo); dr++) for (var dc = -rad; dc <= rad; dc++) {
        var rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= nr || cc >= nc || (!dr && !dc)) continue;
        var w = Z[rr * nc + cc];
        if (w >= v) hi = false;
        if (w <= v) lo = false;
        sum += w; n++;
      }
      if (hi && v - sum / n >= min) out.push([r, c, v, "H"]);
      if (lo && sum / n - v >= min) out.push([r, c, v, "L"]);
    }
    return out;
  }

  function barb(x, y, u, v, k) {      // a wind barb: the staff toward where the wind comes from
    var spd = Math.round(Math.sqrt(u * u + v * v) / 5) * 5, L = 7 * k, B = 3.5 * k, S = 1.4 * k;
    if (spd < 5) return ["M" + (x - k).toFixed(1) + "," + y.toFixed(1) + "a" + k + "," + k + " 0 1,0 " + 2 * k + ",0a" + k + "," + k + " 0 1,0 " + -2 * k + ",0", ""];
    var a = Math.atan2(-v, -u);       // toward the source, in map axes (y down: north is up)
    var dx = Math.cos(a), dy = -Math.sin(a), px = -dy, py = dx;   // px,py: left of the staff... barbs side
    var ex = x + dx * L, ey = y + dy * L, d = "M" + x.toFixed(1) + "," + y.toFixed(1) + "L" + ex.toFixed(1) + "," + ey.toFixed(1), f = "";
    var pos = 0, left = spd;
    while (left >= 50) {
      var bx = ex - dx * pos, by = ey - dy * pos;
      f += "M" + bx.toFixed(1) + "," + by.toFixed(1) + "L" + (bx + px * B).toFixed(1) + "," + (by + py * B).toFixed(1) +
        "L" + (bx - dx * S * 1.4).toFixed(1) + "," + (by - dy * S * 1.4).toFixed(1) + "Z";
      pos += S * 1.8; left -= 50;
    }
    while (left >= 10) {
      var cx = ex - dx * pos, cy = ey - dy * pos;
      d += "M" + cx.toFixed(1) + "," + cy.toFixed(1) + "L" + (cx + px * B + dx * S).toFixed(1) + "," + (cy + py * B + dy * S).toFixed(1);
      pos += S; left -= 10;
    }
    if (left >= 5) {
      if (pos === 0) pos = S;
      var hx = ex - dx * pos, hy = ey - dy * pos;
      d += "M" + hx.toFixed(1) + "," + hy.toFixed(1) + "L" + (hx + px * B / 2 + dx * S / 2).toFixed(1) + "," + (hy + py * B / 2 + dy * S / 2).toFixed(1);
    }
    return [d, f];
  }

  function rgb(name) {
    var h = getComputedStyle(document.documentElement).getPropertyValue(name).trim().replace("#", "");
    if (h.length === 3) h = h.split("").map(function (c) { return c + c; }).join("");
    var n = parseInt(h, 16);
    return isNaN(n) ? [128, 128, 128] : [n >> 16 & 255, n >> 8 & 255, n & 255];
  }

  function raster(G, on, a2, cv) {     // temperature and jet shading, one pixel a grid point, smoothed when scaled
    var nr = G.nlat, nc = G.nlon, ctx = cv.getContext("2d"), img = ctx.createImageData(nc, nr), D = img.data;
    var cold = rgb("--syn-cold"), warm = rgb("--syn-warm"), jet = rgb("--syn-p-split"), rain = rgb("--syn-high"), mfc = rgb("--syn-mfront");
    for (var r = 0; r < nr; r++) for (var c = 0; c < nc; c++) {
      var i = r * nc + c, o = ((nr - 1 - r) * nc + c) * 4, R = 0, Gc = 0, B = 0, A = 0;
      // each layer laid over the ones before it ("over" compositing), so theta-e still shows under the rest
      var lay = function (col, a) {
        if (!a) return;
        var na = a + A * (1 - a);
        R = (col[0] * a + R * A * (1 - a)) / na; Gc = (col[1] * a + Gc * A * (1 - a)) / na;
        B = (col[2] * a + B * A * (1 - a)) / na; A = na;
      };
      if (on.thetae && a2.te) lay(teColor(a2.te[i]), 0.32);
      if (on.mfront && a2.tg) lay(mfc, mfAlpha(a2.tg[i]));
      if (on.temp && a2.t2) {
        var T = a2.t2[i];
        lay(T < 0 ? cold : warm, Math.min(0.42, 0.04 + Math.abs(T) / 30 * 0.38));
      }
      if (on.precip && a2.r) {           // mm in 6 h, in green, deeper with more
        var P = a2.r[i];
        lay(rain, P >= 20 ? 0.72 : P >= 10 ? 0.6 : P >= 5 ? 0.48 : P >= 2.5 ? 0.36 : P >= 1 ? 0.26 : P >= 0.5 ? 0.16 : 0);
      }
      if (on.jet && a2.j) {
        var J = a2.j[i];
        lay(jet, J >= 130 ? 0.42 : J >= 100 ? 0.32 : J >= 70 ? 0.22 : 0);
      }
      D[o] = R; D[o + 1] = Gc; D[o + 2] = B; D[o + 3] = Math.round(A * 255);
    }
    ctx.putImageData(img, 0, 0);
    return cv.toDataURL();
  }

  function mapFields(fig, map) {
    if (!map || !map.dataset.maps || !fig) return null;
    var under = map.querySelector(".syn-fld-under"), over = map.querySelector(".syn-fld-over");
    var st = {G: null, steps: [], cycle: null, t: null, key: "", queued: false, rid: 0};
    // the shading is one picture kept in place: a new one is decoded before it replaces the old, so the
    // map does not blink blank at each redraw; the lines drawn with it go in beside it
    var NS = "http://www.w3.org/2000/svg", ras = document.createElementNS(NS, "image"), vec = document.createElementNS(NS, "g");
    ras.setAttribute("class", "syn-fld-img"); ras.setAttribute("preserveAspectRatio", "none"); ras.style.display = "none";
    under.textContent = ""; under.appendChild(ras); under.appendChild(vec);
    var cv = document.createElement("canvas");
    function on() {
      var o = {};
      LAYERS.forEach(function (k) { o[k] = fig.classList.contains("show-" + k); });
      return o;
    }
    function frame() {
      st.queued = false;
      var S = st.steps, G = st.G;
      if (!S.length || st.t == null) return;
      function pair(tt) {
        tt = Math.max(S[0].t, Math.min(S[S.length - 1].t, tt));
        var i = 0;
        while (i < S.length - 2 && S[i + 1].t <= tt) i++;
        var a = S[i], b = S[Math.min(i + 1, S.length - 1)];
        return [a, b, b.t > a.t ? (tt - a.t) / (b.t - a.t) : 0];
      }
      var t = st.t, ab = pair(t), a = ab[0], b = ab[1], f = ab[2];
      var rb = pair(t + 3 * 3600e3);     // a step's rain fell in the 6 h before it: centred, 3 h earlier
      var o = on(), key = Math.round(t / 600e3) + JSON.stringify(o);     // redrawn every 10 min of cursor
      if (key === st.key) return;
      st.key = key;
      var W = +st.w, H = +st.h, nr = G.nlat, nc = G.nlon;
      var lonSpan = st.box[2] - st.box[0], latSpan = st.box[3] - st.box[1];
      function X1(c) { return ((G.lon0 + c * G.dlon) - st.box[0]) / lonSpan * W; }
      function Y1(r) { return (st.box[3] - (G.lat0 + r * G.dlat)) / latSpan * H; }
      var X2 = function (c) { return X1(c / 2); }, Y2 = function (r) { return Y1(r / 2); };
      var A2 = {};
      ["p", "z", "j", "t2", "u", "v", "u5", "v5", "te"].forEach(function (k) { A2[k] = blend(a, b, f, k); });
      A2.r = blend(rb[0], rb[1], rb[2], "r");
      var u = "", v = "", rid = ++st.rid, MF = o.mfront && A2.te ? modelFronts(A2.te, G) : null;
      if (MF) A2.tg = MF.g;
      var shade = (o.temp && A2.t2) || (o.jet && A2.j) || (o.precip && A2.r) || (o.thetae && A2.te) || !!MF;
      if (shade) {
        cv.width = nc; cv.height = nr;
        var x0 = X1(-0.5), x1 = X1(nc - 0.5), yTop = Y1(nr - 0.5), yBot = Y1(-0.5);
        var url = raster(G, o, A2, cv), pre = new Image();
        var put = function () {
          if (rid !== st.rid) return;                  // a newer frame is on its way
          ras.setAttribute("x", x0.toFixed(1)); ras.setAttribute("y", yTop.toFixed(1));
          ras.setAttribute("width", (x1 - x0).toFixed(1)); ras.setAttribute("height", (yBot - yTop).toFixed(1));
          ras.setAttribute("href", url); ras.style.display = "";
        };
        pre.src = url;
        if (pre.decode) pre.decode().then(put, put); else put();
        if (o.temp && A2.t2) u += '<path class="syn-fld-frz" d="' + pathOf(iso(upsample(A2.t2, nr, nc), 0, X2, Y2)) + '"/>';
      }
      var labs = [];
      function label(segs, lev, cls, text) {
        for (var s = 0; s < segs.length; s += 7) {
          var q = segs[s], mx = (q[0] + q[2]) / 2, my = (q[1] + q[3]) / 2;
          if (mx < W * 0.12 || mx > W * 0.92 || my < H * 0.1 || my > H * 0.92) continue;
          if (labs.some(function (l) { return Math.abs(l[0] - mx) < 22 && Math.abs(l[1] - my) < 10; })) continue;
          labs.push([mx, my]);
          return '<text class="' + cls + '" x="' + mx.toFixed(1) + '" y="' + (my + 1.6).toFixed(1) + '">' + text + "</text>";
        }
        return "";
      }
      if (o.thetae && A2.te) {         // contours every 4 K, labelled
        var gt = upsample(A2.te, nr, nc), tmin = Infinity, tmax = -Infinity;
        for (var q3 = 0; q3 < A2.te.length; q3++) { tmin = Math.min(tmin, A2.te[q3]); tmax = Math.max(tmax, A2.te[q3]); }
        for (var lt = Math.ceil(tmin / 4) * 4; lt <= tmax; lt += 4) {
          var stt = iso(gt, lt, X2, Y2);
          v += '<path class="syn-fld-te" d="' + pathOf(stt) + '"/>' + (lt % 8 ? "" : label(stt, lt, "syn-fld-tel", lt));
        }
      }
      if (o.z500 && A2.z) {
        var gz = upsample(A2.z, nr, nc), zmin = Infinity, zmax = -Infinity;
        for (var q = 0; q < A2.z.length; q++) { zmin = Math.min(zmin, A2.z[q]); zmax = Math.max(zmax, A2.z[q]); }
        for (var lz = Math.ceil(zmin / 6) * 6; lz <= zmax; lz += 6) {
          var sz = iso(gz, lz, X2, Y2);
          v += '<path class="syn-fld-z' + (lz === 564 ? " z564" : "") + '" d="' + pathOf(sz) + '"/>' + label(sz, lz, "syn-fld-zl", lz);
        }
        if (A2.u5 && A2.v5) {          // the 500 mb wind, as on the OPC 500 mb chart: between the 10 m barbs
          var zd = "", zf = "";
          for (var r5 = 3; r5 < nr; r5 += 4) for (var c5 = 3; c5 < nc; c5 += 4) {
            var w5 = barb(X1(c5), Y1(r5), A2.u5[r5 * nc + c5], A2.v5[r5 * nc + c5], 1);
            zd += w5[0]; zf += w5[1];
          }
          v += '<path class="syn-fld-barb5" d="' + zd + '"/><path class="syn-fld-flag5" d="' + zf + '"/>';
        }
      }
      if (o.mslp && A2.p) {
        var gp = upsample(A2.p, nr, nc), pmin = Infinity, pmax = -Infinity;
        for (var q2 = 0; q2 < A2.p.length; q2++) { pmin = Math.min(pmin, A2.p[q2]); pmax = Math.max(pmax, A2.p[q2]); }
        for (var lp = Math.ceil(pmin / 4) * 4; lp <= pmax; lp += 4) {
          var sp = iso(gp, lp, X2, Y2);
          v += '<path class="syn-fld-p" d="' + pathOf(sp) + '"/>' + label(sp, lp, "syn-fld-pl", String(lp).slice(-2));
        }
        extrema(A2.p, nr, nc, 4, 2).forEach(function (e) {
          var x = X1(e[1]), y = Y1(e[0]), c = e[3] === "H" ? "H" : "L";
          v += '<text class="syn-fld-' + c + '" x="' + x.toFixed(1) + '" y="' + (y + 2).toFixed(1) + '">' + c + "</text>" +
            '<text class="syn-fld-' + (c === "H" ? "hv" : "lv") + '" x="' + x.toFixed(1) + '" y="' + (y + 8).toFixed(1) + '">' + Math.round(e[2]) + "</text>";
        });
      }
      if (MF) {                         // the model's fronts, and a key to the gradient shading
        var mf = MF.lines.map(function (L) {
          return "M" + L.map(function (p) { return X1(p[0]).toFixed(1) + "," + Y1(p[1]).toFixed(1); }).join("L");
        }).join("");
        v += '<path class="syn-fld-mf" d="' + mf + '"/>';
        var kw = 17, kx = W - 4 - MF_STEPS.length * kw, ky = 4;
        v += '<g class="syn-fld-mfkey"><rect class="syn-fld-mfkbg" x="' + (kx - 3) + '" y="' + ky + '" width="' + (MF_STEPS.length * kw + 5) + '" height="21" rx="2"/>'
          + MF_STEPS.map(function (q, z) {
            return '<rect x="' + (kx + z * kw) + '" y="' + (ky + 2) + '" width="' + (kw - 1) + '" height="6" fill-opacity="' + q[1] + '"/>'
              + '<text x="' + (kx + z * kw + kw / 2) + '" y="' + (ky + 13) + '">' + q[0] + "</text>";
          }).join("") + '<text class="syn-fld-mfku" x="' + (kx + MF_STEPS.length * kw / 2) + '" y="' + (ky + 19) + '">θe K/100 km</text></g>';
      }
      if (o.wind && A2.u && A2.v) {
        var bd = "", bf = "";
        for (var r = 1; r < nr; r += 4) for (var c = 1; c < nc; c += 4) {
          var w = barb(X1(c), Y1(r), A2.u[r * nc + c], A2.v[r * nc + c], 1);
          bd += w[0]; bf += w[1];
        }
        v += '<path class="syn-fld-barb" d="' + bd + '"/><path class="syn-fld-flag" d="' + bf + '"/>';
      }
      if (!shade) ras.style.display = "none";
      vec.innerHTML = u;
      over.innerHTML = v;
      var tt = map.querySelector(".syn-map-t");
      if (tt) tt.textContent = hourFmt.format(new Date(st.t)) + " · GFS " + new Date(st.cycle).toISOString().slice(11, 13) + "Z";
    }
    function draw(t) {
      if (t != null) st.t = t;
      if (!st.queued) { st.queued = true; requestAnimationFrame(frame); }
    }
    draw.set = function (list) {       // the Watch view: the layers for what is being said
      if (!list || !list.length) return;
      LAYERS.forEach(function (k) {
        var on = list.indexOf(k) >= 0, b = fig.querySelector('[data-fld="' + k + '"]');
        fig.classList.toggle("show-" + k, on);
        if (b) b.setAttribute("aria-pressed", on ? "true" : "false");
      });
      draw();
    };
    Array.prototype.forEach.call(fig.querySelectorAll("[data-fld]"), function (b) {
      b.addEventListener("click", function () {
        var k = b.getAttribute("data-fld");
        fig.classList.toggle("show-" + k);
        b.setAttribute("aria-pressed", fig.classList.contains("show-" + k) ? "true" : "false");
        draw();
      });
    });
    fetch(map.dataset.maps).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
      if (!j || !j.steps || !j.steps.length || !j.grid) return;
      st.G = j.grid; st.box = j.box; st.w = j.w; st.h = j.h; st.cycle = Date.parse(j.cycle);
      st.steps = j.steps.map(decode).sort(function (x, y) { return x.t - y.t; });
      draw();
    }).catch(function () {});
    return draw;
  }

  function layers(wrap, svgs) {       // the row buttons drive every chart in the wrap (desktop and phone)
    var applies = svgs.map(function (svg) { return layerOne(wrap, svg); });
    function apply() { applies.forEach(function (f) { f(); }); }
    Array.prototype.forEach.call(wrap.querySelectorAll("[data-layer-btn]"), function (b) {
      var k = b.getAttribute("data-layer-btn");
      b.setAttribute("aria-pressed", wrap.classList.contains("hide-" + k) ? "false" : "true");
      b.addEventListener("click", function () {
        wrap.classList.toggle("hide-" + k);
        b.setAttribute("aria-pressed", wrap.classList.contains("hide-" + k) ? "false" : "true");
        apply();
      });
    });
    apply();
  }

  function layerOne(wrap, svg) {
    var secs = Array.prototype.slice.call(svg.querySelectorAll(".syn-sec"));
    var vb = svg.viewBox.baseVal, full = vb.height;
    var lines = svg.querySelectorAll(".syn-vgrid, .syn-now, .syn-cur");
    var y2 = Array.prototype.map.call(lines, function (l) { return +l.getAttribute("y2"); });
    return function apply() {
      var off = 0;
      secs.forEach(function (s) {
        var hide = wrap.classList.contains("hide-" + s.dataset.layer);
        s.style.display = hide ? "none" : "";
        s.setAttribute("transform", off ? "translate(0," + (-off) + ")" : "");
        if (hide) off += +s.dataset.h;
      });
      svg.setAttribute("viewBox", "0 0 " + vb.width + " " + (full - off));
      Array.prototype.forEach.call(lines, function (l, i) { l.setAttribute("y2", y2[i] - off); });
      svg.dataset.cut = off;
    };
  }

  function init(wrap) {
    var data = wrap.querySelector("script.syn-data");
    var svgs = Array.prototype.slice.call(wrap.querySelectorAll("svg.syn"));
    if (!data || !svgs.length) return;
    wrap.classList.add("syn-js");
    var d;
    try { d = JSON.parse(data.textContent); } catch (e) { return; }
    var read = wrap.querySelector(".syn-read"), map = wrap.querySelector("svg.syn-map");
    // each chart (the desktop one and the phone one) has its own cursor and its own geometry
    var charts = svgs.map(function (svg) {
      var cur = document.createElementNS(NS, "line");
      cur.setAttribute("class", "syn-cur");
      cur.setAttribute("y1", 14);
      cur.setAttribute("y2", svg.viewBox.baseVal.height - 4);
      svg.appendChild(cur);
      return {svg: svg, cur: cur, x0: +svg.dataset.x0, x1: +svg.dataset.x1, w: svg.viewBox.baseVal.width};
    });
    layers(wrap, svgs);
    var fields = mapFields(wrap.querySelector(".syn-mapfig"), map);
    var t = Math.max(d.t0, Math.min(d.t1, (+svgs[0].dataset.built || Date.now() / 1000) * 1000));
    function show(tt) {
      t = Math.max(d.t0, Math.min(d.t1, tt));
      charts.forEach(function (c) {
        var x = c.x0 + (c.x1 - c.x0) * (t - d.t0) / (d.t1 - d.t0);
        c.cur.setAttribute("x1", x.toFixed(1)); c.cur.setAttribute("x2", x.toFixed(1));
        c.cur.setAttribute("y2", c.svg.viewBox.baseVal.height - 4);
      });
      if (read) read.innerHTML = readout(d, t);
      moveMap(map, d, t);
      if (fields) fields(t);
    }
    charts.forEach(function (c) {
      var svg = c.svg;
      function fromEvent(e) {
        var r = svg.getBoundingClientRect();
        var x = (e.clientX - r.left) * (c.w / r.width);
        if (x < c.x0 - 4) return;
        show(d.t0 + (x - c.x0) / (c.x1 - c.x0) * (d.t1 - d.t0));
      }
      svg.addEventListener("pointermove", function (e) { if (e.pointerType === "mouse" || e.buttons) fromEvent(e); });
      svg.addEventListener("pointerdown", fromEvent);
      svg.setAttribute("tabindex", "0");
      svg.addEventListener("keydown", function (e) {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          show(Math.round(t / 3600e3) * 3600e3 + (e.key === "ArrowRight" ? 3 : -3) * 3600e3);
        }
      });
    });
    // the full map under the timeline: drag across it to move the time, at the timeline's rate (its
    // width is the week), and the arrow keys as on the chart; a plain hover or tap leaves it be
    // the readout is two lines at some hours and three at others: hold it at its tallest over the
    // week, so the map under it does not jump as the cursor moves (measured again on a resize)
    if (read && wrap.querySelector(".syn-stack")) {
      var tallest = function () {
        read.style.minHeight = "";
        var h = 0, keep = read.innerHTML;
        for (var tt = d.t0; tt <= d.t1; tt += 3 * 3600e3) { read.innerHTML = readout(d, tt); h = Math.max(h, read.offsetHeight); }
        read.innerHTML = keep;
        read.style.minHeight = h + "px";
      };
      var rw = 0;
      if (window.ResizeObserver) new ResizeObserver(function () {
        if (read.offsetWidth !== rw) { rw = read.offsetWidth; tallest(); }
      }).observe(read);
      else tallest();
    }
    if (map && wrap.querySelector(".syn-stack")) {
      // drawn the chart's width, its lettering would grow with it: scaled back to about what it is at
      // 600 px (--k for the map's own marks, --ks for the fields' labels)
      var k0 = +map.dataset.k || 1;
      var fit = function () {
        var w = map.getBoundingClientRect().width, ks = w > 600 ? 600 / w : 1;
        map.style.setProperty("--ks", ks.toFixed(3));
        map.style.setProperty("--k", (k0 * ks).toFixed(3));
        if (+map.dataset.k !== +(k0 * ks).toFixed(3)) { map.dataset.k = (k0 * ks).toFixed(3); if (d) show(t); }
      };
      fit();
      if (window.ResizeObserver) new ResizeObserver(fit).observe(map);
      var drag = null;
      map.addEventListener("pointerdown", function (e) {
        if (e.button) return;
        drag = {x: e.clientX, t: t, id: e.pointerId};
      });
      map.addEventListener("pointermove", function (e) {
        if (!drag || e.pointerId !== drag.id) return;
        var dx = e.clientX - drag.x;
        if (Math.abs(dx) > 3 && !drag.on) { drag.on = true; try { map.setPointerCapture(e.pointerId); } catch (x) { /* */ } }
        if (drag.on) show(drag.t + dx / map.getBoundingClientRect().width * (d.t1 - d.t0));
      });
      ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (ev) {
        map.addEventListener(ev, function () { drag = null; });
      });
      map.setAttribute("tabindex", "0");
      map.addEventListener("keydown", function (e) {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          show(Math.round(t / 3600e3) * 3600e3 + (e.key === "ArrowRight" ? 3 : -3) * 3600e3);
        }
      });
    }
    show(t);
  }

  // the Watch view (assets/watch.js) moves the same map with the audio: attach(figure, cursor data)
  window.SynMap = {attach: function (fig, d) {
    var map = fig && fig.querySelector("svg.syn-map");
    if (!map || !d) return null;
    var fields = mapFields(fig, map);
    var go = function (t) { moveMap(map, d, t); if (fields) fields(t); };
    go.set = function (list) { if (fields) fields.set(list); };
    return go;
  }};

  function start() { Array.prototype.forEach.call(document.querySelectorAll(".syn-wrap"), init); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
