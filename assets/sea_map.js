/* The home page's wind map, current or wave map, and 3D sea: one clock, one view and one boat between them.
   The data are output/maps/ (src/process/sea_maps.py). Both maps zoom and move together; the current map takes finer tiles
   as it is zoomed in. The boat can be dragged, put down with a tap, or moved with the arrow keys; the figures under the maps
   are for where she is, and the Sea State Explorer (its own site, in a frame) shows the forecast sea there. Nothing is
   fetched until the section is near the screen. If the maps cannot be read, the links to the 3D views stay. */
(function () {
  "use strict";
  var sec = document.getElementById("home-sea"), box = document.getElementById("sm"); if (!box) return;
  var $ = function (id) { return document.getElementById("sm-" + id); };
  var PLACES = JSON.parse($("places").textContent), ROOT = box.dataset.root, V = box.dataset.v, EXPLORER = box.dataset.explorer;
  var COS = Math.cos(48 * Math.PI / 180), DOOR = -124.73, KEY = "home-sea-boat";
  var PT = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  function pt(d) { return PT[Math.round(d / 22.5) % 16]; }
  function deg(x, y) { return (Math.atan2(x, y) * 180 / Math.PI + 360) % 360; }
  function clock(t, o) { return new Date(t * 1000).toLocaleString("en-US", Object.assign({ timeZone: "America/Los_Angeles" }, o)); }
  function when(t) { return clock(t, { weekday: "short", month: "short", day: "numeric" }) + ", " + clock(t, { hour: "numeric", timeZoneName: "short" }); }      // PST or PDT, as it is on that day
  // the same colors as the briefing's model maps; waves have their own
  var WIND = [[0, "#ffffff"], [2.5, "#bfbfff"], [7.5, "#bfffbf"], [12.5, "#ffcc99"], [17.5, "#ffff7f"], [22.5, "#ff7f7f"], [27.5, "#cecece"], [32.5, "#7fff91"], [37.5, "#aaefef"], [42.5, "#7791ef"], [47.5, "#ef1616"]];
  var CUR = [[0, "#eaf4fb"], [1, "#9ecae1"], [2, "#3182bd"], [3, "#08519c"], [4, "#fdae61"], [5, "#f46d43"], [6, "#d73027"], [7, "#a50026"]];
  var SEA = [[0, "#f3f8f7"], [1, "#d3ebe6"], [2, "#a9d8d0"], [3, "#79c0bb"], [4, "#4ba3a8"], [6, "#2f829a"], [8, "#3a6295"], [11, "#5b468f"], [15, "#7d2f7f"], [20, "#9c1f5c"], [26, "#6d0026"]];
  function rgb(c) { return [1, 3, 5].map(function (o) { return parseInt(c.slice(o, o + 2), 16); }); }
  [WIND, CUR, SEA].forEach(function (b) { b.forEach(function (x) { x.push(rgb(x[1])); }); });

  var D, B, hours, k = 0, waves = false, boat = { lat: 48.334, lon: -123.179, id: "46088" }, maps = [], land = null, tiles = {}, moving = !matchMedia("(prefers-reduced-motion: reduce)").matches, seen = false;
  var view = null, whole = 1, W = 0, H = 0, OVER = 1.5;                 // view: the middle and how many degrees of latitude the map is high

  // ---- data ----
  function gz(name) {
    return fetch(ROOT + name + "?v=" + V).then(function (r) { if (!r.ok) throw new Error(name + " " + r.status); return new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(); });
  }
  // a grid's bytes: all at once, or for the wide ones the file with the hour on show first and the rest after it
  function load(G, ready) {
    if (!G) return Promise.resolve();
    G.n = G.ny * G.nx;
    if (!G.part) return G.p = G.p || gz(G.file).then(function (b) { G.a = new Int8Array(b); });
    var T = G.t.length, h = Math.max(0, G.t.indexOf(hours[now()])), first = Math.floor(h / G.part), all = [];
    G.a = new Int8Array(G.vars.length * T * G.n).fill(-128);
    function get(i) {
      return gz(G.file.replace("{}", i)).then(function (b) {
        var a = new Int8Array(b), n = Math.min(G.part, T - i * G.part) * G.n;
        for (var v = 0; v < G.vars.length; v++) G.a.set(a.subarray(v * n, v * n + n), (v * T + i * G.part) * G.n);
      });
    }
    return get(first).then(function () {
      for (var i = 0; i * G.part < T; i++) if (i !== first) all.push(get(i).then(ready, function () { /* those hours stay empty */ }));
    });
  }
  function least(G) { return D.waves && (G === D.waves.out || G === D.waves.far) ? .4 : 1e-6; }       // the ocean model's cells are 10 miles or more: not up the inlets
  // the values of a grid at a place and hour, read between the cells round it; null where none has any
  function read(G, lat, lon, t) {
    if (!G || !G.a) return null;
    var h = G.t.indexOf(t); if (h < 0) return null;
    var y = (lat - G.s) / G.dy, x = (lon - G.w) / G.dx, j = Math.floor(y), i = Math.floor(x);
    if (j < 0 || i < 0 || j >= G.ny - 1 || i >= G.nx - 1) return null;
    y -= j; x -= i;
    var c = h * G.n + j * G.nx + i, w = [(1 - y) * (1 - x), (1 - y) * x, y * (1 - x), y * x], at = [c, c + 1, c + G.nx, c + G.nx + 1], sum = 0, big = 0, best = -1, out = [];
    for (var q = 0; q < 4; q++) { if (G.a[at[q]] === -128) w[q] = 0; else { sum += w[q]; if (w[q] >= big) { big = w[q]; best = q; } } }
    if (sum < least(G)) return null;
    for (var v = 0, off = 0; v < G.vars.length; v++, off += G.t.length * G.n) {
      if (G.vars[v] === "dir" || G.vars[v] === "tp") { out.push(G.a[at[best] + off]); continue; }      // no mean across north, or of two wave trains
      var s = 0; for (q = 0; q < 4; q++) if (w[q]) s += w[q] * G.a[at[q] + off]; out.push(s / sum);
    }
    return out;
  }
  function tileAt(lat, lon) { var F = D.cur && D.cur.fine; return F ? Math.floor((lat - F.s) / (F.n * F.dy)) + "_" + Math.floor((lon - F.w) / (F.n * F.dx)) : null; }
  function tile(key) {
    var F = D.cur.fine; if (tiles[key] || F.tiles.indexOf(key) < 0) return tiles[key];
    var p = key.split("_"), G = tiles[key] = { file: "cur_" + key + ".gz", s: F.s + p[0] * F.n * F.dy, w: F.w + p[1] * F.n * F.dx, dy: F.dy, dx: F.dx, ny: F.n + 1, nx: F.n + 1, vars: ["u", "v"], t: D.cur.t };
    load(G).then(function () { redraw(); figures(); }, function () { /* the wide map stays */ }); return G;
  }
  function windAt(lat, lon, t) { var q = read(D.wind, lat, lon, t), u = D.wind.unit; return q && [q[0] * u, q[1] * u, q[2] * u]; }
  function curAt(lat, lon, t) { if (!D.cur) return null; var q = read(tiles[tileAt(lat, lon)], lat, lon, t) || read(D.cur, lat, lon, t); return q && [q[0] * D.cur.unit, q[1] * D.cur.unit]; }
  function sound(lat, lon) { return lat <= 48 && lon > -123.2 && lon < -122.1; }
  // inside, UBC's; else NOAA's west coast grid; else its global one. src/process/sea_maps.py has emptied each where another is to be used
  function waveAt(lat, lon, t) {
    if (!D.waves || sound(lat, lon)) return null; var u = D.waves.unit, q = read(D.waves["in"], lat, lon, t) || (strait(lat, lon) ? null : read(D.waves.out, lat, lon, t) || read(D.waves.far, lat, lon, t));
    return q && [(q[0] + 127) * u.hs, (q[1] + 127) * u.tp, (q[2] + 127) * u.dir];
  }
  function strait(lat, lon) { return lon > DOOR && lat > 48 && lat < 50.4 && lon < -122.2; }         // where the 3D sea takes UBC's waves (the Explorer's own rule)

  // The values over a whole picture, for coloring and for the streaks: read between cells like read() above, but in one pass
  // without making an object a point, which is what lets a map redraw in a few milliseconds. A layer only fills what those before it left.
  function field(kind, R, w, h, st, t) {
    var n = w * h, u = new Float32Array(n).fill(NaN), v = new Float32Array(n), s = new Float32Array(n), sc = H / R.d, X = new Int32Array(w), FX = new Float32Array(w);
    var W3 = D.waves, L = kind === "wind" ? [D.wind] : kind === "waves" ? [W3["in"], W3.out, W3.far] : Object.keys(tiles).map(function (q) { return tiles[q]; }).concat([D.cur]);
    L.forEach(function (G) {
      if (!G || !G.a) return; var hr = G.t.indexOf(t); if (hr < 0) return;
      var a = G.a, nx = G.nx, off = G.t.length * G.n, min = least(G), i0 = w, i1 = -1, x, y, q = kind === "waves" ? W3.unit : G.unit || D.cur.unit;
      for (x = 0; x < w; x++) { var gx = (R.lon + ((x + .5) * st - w * st / 2) / sc / COS - G.w) / G.dx, c = Math.floor(gx); if (c >= 0 && c < nx - 1) { X[x] = c; FX[x] = gx - c; if (x < i0) i0 = x; i1 = x; } }
      for (y = 0; y < h; y++) {
        var gy = (R.lat - ((y + .5) * st - h * st / 2) / sc - G.s) / G.dy, j = Math.floor(gy); if (j < 0 || j >= G.ny - 1) continue;
        var fy = gy - j, row = hr * G.n + j * nx, o = y * w + i0;
        for (x = i0; x <= i1; x++, o++) {
          if (u[o] === u[o]) continue;
          var p = row + X[x], fx = FX[x], A = a[p], B1 = a[p + 1], C = a[p + nx], E = a[p + nx + 1], wa = A === -128 ? 0 : (1 - fy) * (1 - fx), wb = B1 === -128 ? 0 : (1 - fy) * fx, wc = C === -128 ? 0 : fy * (1 - fx), we = E === -128 ? 0 : fy * fx, sum = wa + wb + wc + we;
          if (sum < min) continue;
          var m = (wa * A + wb * B1 + wc * C + we * E) / sum;
          if (kind === "waves") {
            var b = wa >= wb && wa >= wc && wa >= we ? p : wb >= wc && wb >= we ? p + 1 : wc >= we ? p + nx : p + nx + 1, d = (a[b + 2 * off] + 127) * q.dir * Math.PI / 180;
            s[o] = (m + 127) * q.hs; u[o] = -Math.sin(d); v[o] = -Math.cos(d);
          } else { u[o] = m * q; v[o] = (wa * a[p + off] + wb * a[p + 1 + off] + wc * a[p + nx + off] + we * a[p + nx + 1 + off]) / sum * q; s[o] = Math.sqrt(u[o] * u[o] + v[o] * v[o]); }
        }
      }
    });
    if (kind === "waves") for (var k2 = 0; k2 < n; k2++) { if (u[k2] !== u[k2]) continue; var la = R.lat - (Math.floor(k2 / w) * st - h * st / 2) / sc, lo = R.lon + (k2 % w * st - w * st / 2) / sc / COS; if (sound(la, lo)) u[k2] = NaN; }
    return { u: u, v: v, s: s, w: w, h: h, st: st };
  }

  // ---- the land: one coarse outline for the wide view, half-degree squares of the full shoreline for the rest ----
  function squares(a, b) { var L = D.land, out = []; for (var j = Math.floor((a[0] - L.s) / L.square); j <= (b[0] - L.s) / L.square; j++) for (var i = Math.floor((a[1] - L.w) / L.square); i <= (b[1] - L.w) / L.square; i++) if (land[j + "_" + i]) out.push(land[j + "_" + i]); return out; }
  function ground(g, R, w, h, r) {                         // fills the land of picture R, w by h page dots, into context g at r dots a page dot
    var s = H / R.d, a = [R.lat - h / 2 / s, R.lon - w / 2 / s / COS], b = [R.lat + h / 2 / s, R.lon + w / 2 / s / COS];
    g.setTransform(r * s * COS, 0, 0, -r * s, r * (w / 2 - R.lon * s * COS), r * (h / 2 + R.lat * s)); (R.d > 2.2 ? [land.all] : squares(a, b)).forEach(function (p) { g.fill(p, "evenodd"); });
  }

  // Shaded hills (assets/sea/relief.webp, made by scripts/map_relief.py): laid on the land in degrees, as ground() draws it. Plain land until it is here.
  var relief = null, RELIEF = { w: -129.4, n: 51.3, a: 240 };
  function hills() {
    var im = new Image(); im.onload = function () { var p = pad.createPattern(im, "no-repeat"); if (!p || !p.setTransform) return; p.setTransform(new DOMMatrix([1 / RELIEF.a, 0, 0, -1 / RELIEF.a, RELIEF.w, RELIEF.n])); relief = p; redraw(); };
    im.src = box.dataset.stills + "relief.webp";
  }

  // ---- view ----
  function px(lat, lon) { var s = H / view.d; return [W / 2 + (lon - view.lon) * COS * s, H / 2 - (lat - view.lat) * s]; }
  function geo(x, y) { var s = H / view.d; return [view.lat - (y - H / 2) / s, view.lon + (x - W / 2) / s / COS]; }
  function hold() {
    view.d = Math.min(whole, Math.max(.12, view.d));
    var hh = view.d / 2, hw = hh * W / H / COS, mid = [(B.s + B.n) / 2, (B.w + B.e) / 2];
    view.lat = 2 * hh >= B.n - B.s ? mid[0] : Math.min(B.n - hh, Math.max(B.s + hh, view.lat));
    view.lon = 2 * hw >= B.e - B.w ? mid[1] : Math.min(B.e - hw, Math.max(B.w + hw, view.lon));
    box.classList.toggle("sm-in", view.d < whole * .98);
    $("out").disabled = view.d >= whole * .98; $("inn").disabled = view.d <= .121;
  }
  function zoom(f, x, y) { glide++; var a = x === undefined ? null : geo(x, y); view.d = Math.min(whole, Math.max(.12, view.d / f)); if (a) { var b = geo(x, y); view.lat += a[0] - b[0]; view.lon += a[1] - b[1]; } move(); }
  // Putting the boat somewhere brings both maps to the water round her: about 27 miles high inside, 75 offshore. A map already closer
  // in keeps its scale, and moves only when she is near its edge, so small shifts do not make it jump. A pick from the list always centers her.
  var NEAR = .45, OFF = 1.25, glide = 0;
  function focus(sure) {
    var d = Math.min(whole, !strait(boat.lat, boat.lon) && !sound(boat.lat, boat.lon) && boat.lon < -123 ? OFF : NEAR), q = px(boat.lat, boat.lon); $("area").value = "boat";
    if (!sure && view.d <= d * 1.05) { if (q[0] > W * .2 && q[0] < W * .8 && q[1] > H * .2 && q[1] < H * .8) return; d = view.d; }
    var S = view, E = { lat: boat.lat, lon: boat.lon, d: d }, t0 = performance.now(), me = ++glide; if (matchMedia("(prefers-reduced-motion: reduce)").matches) { view = E; redraw(); return; }
    (function step() {
      if (me !== glide) return; var e = Math.min(1, (performance.now() - t0) / 450); e = 1 - Math.pow(1 - e, 3); var z = S.d * Math.pow(E.d / S.d, e), f = Math.abs(S.d - E.d) < .01 ? 1 - e : (z - E.d) / (S.d - E.d) * (1 - e * e);
      view = { lat: E.lat + (S.lat - E.lat) * f, lon: E.lon + (S.lon - E.lon) * f, d: z }; if (e < 1) { move(); requestAnimationFrame(step); } else redraw();
    })();
  }
  function go(w, s, e, n) { glide++; view = { lat: (s + n) / 2, lon: (w + e) / 2, d: Math.max(n - s, (e - w) * COS * H / W) }; redraw(); }

  // ---- one map ----
  function chart(id) {
    var el = $(id), base = el.querySelector(".sm-base"), flow = el.querySelector(".sm-flow"), mark = el.querySelector(".sm-boat"), tip = el.querySelector(".sm-tip");
    var M = { el: el, P: [], R: null, F: null, kind: function () { return id === "wind" ? "wind" : waves ? "waves" : "cur"; } };
    var shade = document.createElement("canvas"), wet = document.createElement("canvas"), wg = wet.getContext("2d", { willReadFrequently: true });
    M.at = function (lat, lon, t) { var q; switch (M.kind()) { case "wind": return windAt(lat, lon, t); case "cur": return curAt(lat, lon, t);
      default: q = waveAt(lat, lon, t); if (!q) return null; var a = q[2] * Math.PI / 180; return [-Math.sin(a), -Math.cos(a), q[0], q[1], q[2]]; } };
    M.bands = function () { return { wind: WIND, cur: CUR, waves: SEA }[M.kind()]; };
    // Drawn half as big again as the frame. While the map is dragged or zoomed the finished picture is only moved (M.move), which costs the
    // browser almost nothing; it is drawn afresh when the hand rests, or when the picture no longer covers the frame.
    M.draw = function () {
      var r = Math.min(2, devicePixelRatio || 1), st = 2, nx = Math.ceil(W * OVER / st), ny = Math.ceil(H * OVER / st), w = nx * st, h = ny * st, g = base.getContext("2d"), t = hours[k], b = M.bands(), kind = M.kind(), n = nx * ny, i;
      var R = M.R = { lat: view.lat, lon: view.lon, d: view.d }, s = H / R.d;
      if (base.width !== Math.round(w * r)) { base.width = Math.round(w * r); base.height = Math.round(h * r); }
      base.style.width = w + "px"; base.style.height = h + "px"; base.style.left = (W - w) / 2 + "px"; base.style.top = (H - h) / 2 + "px";
      if (kind === "cur" && D.cur && R.d < 1.3) {
        var F = D.cur.fine, dy = F.n * F.dy, dx = F.n * F.dx, hh = R.d / 2, hw = hh * W / H / COS;
        for (var j = Math.floor((R.lat - hh - F.s) / dy); j <= (R.lat + hh - F.s) / dy; j++) for (i = Math.floor((R.lon - hw - F.w) / dx); i <= (R.lon + hw - F.w) / dx; i++) tile(j + "_" + i);
      }
      var f = M.F = field(kind, R, nx, ny, st, t); shade.width = nx; shade.height = ny; var sg = shade.getContext("2d"), im = sg.createImageData(nx, ny), px32 = new Uint32Array(im.data.buffer), top = b.length - 1;
      var ink = b.map(function (x) { return 255 << 24 | x[2][2] << 16 | x[2][1] << 8 | x[2][0]; });      // little-endian, as every current device is
      for (i = 0; i < n; i++) { if (f.u[i] !== f.u[i]) continue; var c = top, z = f.s[i]; while (c && z < b[c][0]) c--; px32[i] = ink[c]; }
      sg.putImageData(im, 0, 0);
      wet.width = nx; wet.height = ny; wg.fillStyle = "#000"; ground(wg, R, w, h, 1 / st); var dry = wg.getImageData(0, 0, nx, ny).data; for (i = 0; i < n; i++) if (dry[i * 4 + 3] > 127) f.u[i] = NaN;      // no streak or arrow ashore
      g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = "#dfe5ea"; g.fillRect(0, 0, base.width, base.height); g.imageSmoothingEnabled = false; g.drawImage(shade, 0, 0, w * r, h * r);
      g.fillStyle = relief || "#bdb29c"; g.imageSmoothingEnabled = true; ground(g, R, w, h, r); g.setTransform(r, 0, 0, r, 0, 0);
      if (!moving || kind === "waves") arrows(g, f, kind);
      g.lineWidth = 3; g.lineJoin = "round"; g.strokeStyle = "rgba(255,255,255,.8)"; g.textAlign = "center"; var used = [];
      PLACES.names.forEach(function (N) {
        if (R.d > N[3]) return; g.font = (N[4] ? "italic " : "") + "600 11px system-ui,sans-serif"; g.fillStyle = N[4] ? "#174a75" : "#26313b"; var q = [w / 2 + (N[2] - R.lon) * COS * s, h / 2 - (N[1] - R.lat) * s], e = g.measureText(N[0]).width / 2 + 4; if (q[0] < e || q[0] > w - e || q[1] < 14 || q[1] > h - 6) return;
        if (R.d >= whole * .98) q[0] = Math.max((w - W) / 2 + e, Math.min((w + W) / 2 - e, q[0]));       // whole names at the edge of the wide view
        if (used.some(function (u) { return Math.abs(u[0] - q[0]) < u[2] + e && Math.abs(u[1] - q[1]) < 14; })) return; used.push([q[0], q[1], e]);
        g.strokeText(N[0], q[0], q[1]); g.fillText(N[0], q[0], q[1]);
      });
      r = Math.min(1.5, r); if (flow.width !== Math.round(W * r)) { flow.width = Math.round(W * r); flow.height = Math.round(H * r); } else { var e2 = flow.getContext("2d"); e2.setTransform(1, 0, 0, 1, 0, 0); e2.clearRect(0, 0, flow.width, flow.height); }
      M.P = []; M.move();
    };
    M.move = function () {
      var R = M.R; if (!R) return; var c = px(R.lat, R.lon), z = R.d / view.d, m = "translate(" + (c[0] - W / 2) + "px," + (c[1] - H / 2) + "px) scale(" + z + ")"; base.style.transform = flow.style.transform = m; M.still = Math.abs(z - 1) < 1e-6 && Math.abs(c[0] - W / 2) < .5 && Math.abs(c[1] - H / 2) < .5;
      var bq = px(boat.lat, boat.lon); mark.querySelector("g").setAttribute("transform", "rotate(" + heading() + ")"); mark.style.left = bq[0] + "px"; mark.style.top = bq[1] + "px"; mark.hidden = bq[0] < 0 || bq[1] < 0 || bq[0] > W || bq[1] > H;
    };
    M.covers = function () { var R = M.R; if (!R) return false; var c = px(R.lat, R.lon), z = R.d / view.d * OVER / 2; return c[0] - W * z < 1 && c[0] + W * z > W - 1 && c[1] - H * z < 1 && c[1] + H * z > H - 1; };
    function arrows(g, f, kind) {
      var s = 30, lines = new Path2D(), w = f.w * f.st, h = f.h * f.st;
      for (var y = s / 2; y < h; y += s) for (var x = s / 2; x < w; x += s) {
        var o = Math.floor(y / f.st) * f.w + Math.floor(x / f.st), u = f.u[o], v = f.v[o], n = f.s[o]; if (u !== u) continue; var q = Math.hypot(u, v); if (q < .15) continue;
        var L = kind === "wind" ? Math.min(22, 7 + n * .5) : kind === "cur" ? Math.min(22, 7 + n * 6) : Math.min(22, 9 + n), ax = u / q, ay = -v / q, X = x + ax * L / 2, Y = y + ay * L / 2;
        lines.moveTo(x - ax * L / 2, y - ay * L / 2); lines.lineTo(X, Y); lines.moveTo(X - ax * 5 + ay * 3.4, Y - ay * 5 - ax * 3.4); lines.lineTo(X, Y); lines.lineTo(X - ax * 5 - ay * 3.4, Y - ay * 5 + ax * 3.4);
      }
      g.lineCap = "round"; g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 3.4; g.stroke(lines); g.strokeStyle = "#1c2833"; g.lineWidth = 1.3; g.stroke(lines);
    }
    M.step = function (dt) {                                // streaks along the wind or current, read from the picture's own field
      var f = M.F; if (!f || !M.still || M.kind() === "waves") return; var g = flow.getContext("2d"), r = flow.width / W, want = Math.round(W * H / 420), fast = M.kind() === "wind" ? 2.6 : 26, p = new Path2D(), ox = (f.w * f.st - W) / 2, oy = (f.h * f.st - H) / 2;
      while (M.P.length < want) M.P.push({ age: 1e9 }); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = "destination-out"; g.fillStyle = "rgba(0,0,0,.07)"; g.fillRect(0, 0, flow.width, flow.height); g.globalCompositeOperation = "source-over"; g.setTransform(r, 0, 0, r, 0, 0);
      M.P.forEach(function (q) {
        if (q.age > 1e8 || q.age > q.life) { q.x = Math.random() * W; q.y = Math.random() * H; q.age = 0; q.life = 1 + Math.random() * 2.5; }
        var o = Math.floor((q.y + oy) / f.st) * f.w + Math.floor((q.x + ox) / f.st), u = f.u[o], v = f.v[o]; q.age += dt; if (u !== u) { q.age = 1e9; return; }
        var c = Math.min(1, 45 / Math.max(1, f.s[o] * fast)) * fast * dt, x = q.x + u * c, y = q.y - v * c; p.moveTo(q.x, q.y); p.lineTo(x, y); q.x = x; q.y = y; if (x < 0 || y < 0 || x >= W || y >= H) q.age = 1e9;
      });
      g.strokeStyle = "rgba(28,40,51,.75)"; g.lineWidth = 1.1; g.stroke(p);
    };

    // ---- hands on the map ----
    var down = {}, drag = null, pinch = null;
    function spot(ev) { var q = el.getBoundingClientRect(); return [ev.clientX - q.left, ev.clientY - q.top]; }
    el.addEventListener("pointerdown", function (ev) {
      if (ev.button) return; glide++; var s = spot(ev); down[ev.pointerId] = s; el.setPointerCapture(ev.pointerId); var ids = Object.keys(down);
      if (ids.length === 2) { var a = down[ids[0]], b = down[ids[1]]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); drag = null; return; }
      drag = { x: s[0], y: s[1], boat: !!ev.target.closest(".sm-boat"), moved: false, touch: ev.pointerType === "touch" };
    });
    el.addEventListener("pointermove", function (ev) {
      var s = spot(ev); if (!down[ev.pointerId]) { hover(s); return; } down[ev.pointerId] = s; var ids = Object.keys(down);
      if (ids.length === 2 && pinch) { var a = down[ids[0]], b = down[ids[1]], n = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom(n / pinch, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); pinch = n; return; }
      if (!drag) return; var dx = s[0] - drag.x, dy = s[1] - drag.y; if (!drag.moved && Math.hypot(dx, dy) < 6) return; drag.moved = true;
      if (drag.boat) { var g = geo(s[0], s[1]); put(g[0], g[1]); } else { var p = H / view.d; view.lat += dy / p; view.lon -= dx / p / COS; drag.x = s[0]; drag.y = s[1]; tip.hidden = true; move(); }
    });
    function up(ev) { var s = spot(ev); if (ev.type === "pointerup" && drag && drag.moved === drag.boat && Object.keys(down).length === 1) { var g = geo(s[0], s[1]); put(g[0], g[1]); focus(); } delete down[ev.pointerId]; pinch = null; drag = null; }
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", function () { tip.hidden = true; });
    el.addEventListener("wheel", function (ev) { if (!ev.ctrlKey && !ev.metaKey) return; ev.preventDefault(); var s = spot(ev); zoom(Math.exp(-ev.deltaY * .01), s[0], s[1]); }, { passive: false });      // a plain wheel scrolls the page
    function hover(s) {
      var g = geo(s[0], s[1]), v = ashore(g[0], g[1]) ? null : M.at(g[0], g[1], hours[k]); tip.hidden = !v; if (!v) return; tip.textContent = say(M.kind(), v);
      tip.style.left = Math.min(W - tip.offsetWidth - 4, s[0] + 14) + "px"; tip.style.top = Math.max(2, s[1] - 30) + "px";
    }
    mark.addEventListener("keydown", function (ev) { var d = { ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[ev.key]; if (!d) return; ev.preventDefault(); var s = view.d / 60; put(boat.lat + d[0] * s, boat.lon + d[1] * s / COS); if (view.d <= OFF) focus(); });
    M.key = function () { var b = M.bands(), u = M.kind() === "waves" ? " ft" : " kt"; el.parentNode.querySelector(".sm-key").innerHTML = b.map(function (x, i) { return '<span><i style="background:' + x[1] + '"></i>' + x[0] + (i === b.length - 1 ? "+" + u : "") + "</span>"; }).join(""); };
    return M;
  }
  function say(kind, v) {
    if (kind === "wind") { var s = Math.hypot(v[0], v[1]); return Math.round(s) + " kt from " + pt(deg(-v[0], -v[1])) + ", gusts " + Math.round(v[2]); }
    if (kind === "cur") { var c = Math.hypot(v[0], v[1]); return c < .15 ? "almost no current" : c.toFixed(1) + " kt toward " + pt(deg(v[0], v[1])); }
    return v[2].toFixed(v[2] < 10 ? 1 : 0) + " ft, " + Math.round(v[3]) + " s from " + pt(v[4]);
  }
  function ashore(lat, lon) { return !!land && squares([lat, lon], [lat, lon]).some(function (p) { return pad.isPointInPath(p, lon, lat, "evenodd"); }); }
  var pad = document.createElement("canvas").getContext("2d");

  // ---- the boat, the figures and the sea ----
  // Which way she points, in degrees true. Until someone turns her she reaches with the wind 70 degrees off the port bow, the Explorer's own rule;
  // the 3D sea is told the same heading, so the two agree.
  function heading() { if (boat.h !== undefined && boat.h !== null) return boat.h; var w = windAt(boat.lat, boat.lon, hours[k]); return w ? Math.round((deg(-w[0], -w[1]) + 70) / 5) * 5 % 360 : 0; }
  function headed() {
    var h = heading(), w = windAt(boat.lat, boat.lon, hours[k]), a = w && Math.hypot(w[0], w[1]) >= 1 ? Math.round(((deg(-w[0], -w[1]) - h + 540) % 360) - 180) : null, b = Math.abs(a);
    $("hdg").textContent = "Heading " + ("00" + h).slice(-3) + "° true (" + pt(h) + ")" + (a === null ? "" : b < 5 ? ", wind ahead" : b > 175 ? ", wind astern" : ", wind " + b + "° off the " + (a > 0 ? "starboard" : "port") + " bow");
    $("auto").hidden = boat.h === undefined || boat.h === null; maps.forEach(function (M) { M.move(); });
  }
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(boat)); } catch (e) { /* private mode */ } }
  function turn(h) {                                       // h: a heading, or null for her own choice
    boat.h = h === null ? null : (h + 360) % 360; keep(); headed(); var d = playing && inner(), c = d && d.getElementById("course");
    if (c && told) { c.value = heading(); c.dispatchEvent(new (d.defaultView.Event)("input")); sent = heading(); shown = address(); } else sea();
  }
  function near(list, far) { var best = null, d = far; list.forEach(function (p) { var q = Math.hypot((p[1] - boat.lat) * 60, (p[2] - boat.lon) * 60 * COS); if (q < d) { d = q; best = p; } }); return best && { p: best, d: d }; }
  function put(lat, lon, id) {
    boat = { lat: Math.min(B.n - .01, Math.max(B.s + .01, lat)), lon: Math.min(B.e - .01, Math.max(B.w + .01, lon)), id: id || null, h: boat.h };
    keep();
    $("place").value = id || ""; if (D.cur && D.cur.fine) tile(tileAt(boat.lat, boat.lon)); figures(); sea();
  }
  function figures() {
    headed();
    var t = hours[k], dry = ashore(boat.lat, boat.lon), w = windAt(boat.lat, boat.lon, t), c = curAt(boat.lat, boat.lon, t), v = waveAt(boat.lat, boat.lon, t);
    $("fw").textContent = "At the boat: " + (w ? say("wind", w) : "no wind figure for this hour");
    var cu = dry ? "on land" : c ? say("cur", c) : !D.cur || D.cur.t.indexOf(t) < 0 ? "no current forecast for this hour" : "outside the current model";
    var wa = dry ? "" : v ? "waves " + say("waves", [0, 0, v[0], v[1], v[2]]) : sound(boat.lat, boat.lon) ? "no wave model for Puget Sound" : D.waves && D.waves.out.t.indexOf(t) >= 0 && !(strait(boat.lat, boat.lon) && D.waves["in"] && D.waves["in"].t.indexOf(t) < 0) ? "no wave forecast here" : "no wave forecast for this hour";
    $("fc").textContent = "At the boat: " + (dry ? cu : waves ? wa + "; current " + cu : cu + "; " + wa);
  }
  // A still picture stands in for the 3D sea until it is asked for: the moving one is a full 3D page, and the maps lag beside it.
  var wait = 0, shown = "", sent = 0, told = false, playing = false, STILLS = [1, 2, 3, 5, 8, 12, 17];
  function sea() { clearTimeout(wait); wait = setTimeout(frame, playing ? 900 : 60); }
  function address() { return EXPLORER + "?picture#" + (boat.id && /^\d+$/.test(boat.id) ? boat.id : boat.lat.toFixed(4) + "," + boat.lon.toFixed(4)) + "&at=" + hours[k] + "&b=ps37&c=" + heading(); }
  // UBC adds hours between this page's builds, and the 3D sea reads UBC as it stands: past the saved end it may be tried. missed: where it last had nothing
  var missed = null;
  function newest() { var d = new Date(); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 2, 5) / 1000; }      // the farthest UBC's day's last issue reaches
  function tried() {
    var d = playing && inner(), m = d && d.getElementById("seamsg"); if (!m || !/^Couldn.t load/.test(m.textContent.trim())) return;
    var i = D.waves && D.waves["in"]; if (!i || !strait(boat.lat, boat.lon) || hours[k] <= i.t[i.t.length - 1] || shown !== address()) return; missed = { t: hours[k], at: Date.now() }; frame();
  }
  function frame() {
    if (!seen) return; var t = hours[k], la = boat.lat, lo = boat.lon, ins = strait(la, lo), W3 = D.waves, wi = W3 && W3["in"], end = wi && wi.t[wi.t.length - 1], v = waveAt(la, lo, t), why = "", late = ins && end && t > end && !ashore(la, lo);
    if (ashore(la, lo)) why = "The boat is on land. Put her on the water to see the sea there.";
    else if (sound(la, lo)) why = "There is no 3D sea for Puget Sound yet: the wave model stops at 48° N, near Port Townsend. The wind and current maps cover it.";
    else if (late && (t > newest() || missed && t >= missed.t && Date.now() - missed.at < 18e5)) why = "No wave forecast for the inside waters at this hour yet. UBC's reaches only a day or two ahead and grows during the day.";
    else if (W3 && W3.out && W3.out.a && !ins && !(read(W3.out, la, lo, t) || read(W3.far, la, lo, t))) why = "The 3D sea does not reach here: the ocean wave model has no value this close in.";
    var b = near(PLACES.buoys, 4), n = why ? "" : b ? "Buoy " + b.p[0] + (b.d < .3 ? " is here" : " is " + b.d.toFixed(1) + " nm away") + ": check the height against it." : "Model only: no wave buoy near here to check it.";
    if (!why && !ins) n += " Offshore, the effect of current is not included."; if (!why && ins && la < 48.25 && lo > -122.95) n += " Seas from the south may be shown too low.";
    if (!why && late && playing) n += " This hour comes from UBC's newest forecast, later than the one the maps here were made from.";
    $("last").hidden = !late; if (late) $("last").textContent = "Back to " + when(end) + ", the last with waves here";
    $("note").textContent = n; $("still").hidden = $("go").hidden = $("ex").hidden = !!why || playing; $("why").hidden = !why; $("why").textContent = why; $("tools").hidden = !playing || !!why;
    if (!why && !playing) {
      var ft = v ? v[0] : 3, f = STILLS.reduce(function (a, x) { return Math.abs(x - ft) < Math.abs(a - ft) ? x : a; }), src = box.dataset.stills + ("0" + f).slice(-2) + ".webp";
      if ($("still").getAttribute("src") !== src) $("still").src = src;
      $("go").textContent = late ? "▶ Try the newest forecast" : "▶ Play the 3D sea";
      $("ex").textContent = late ? "Example picture, not this hour's sea. The waves saved with this page end " + when(end) + "; UBC may have a newer forecast." : "Example picture: a " + f + " ft sea by day." + (v ? " The forecast here is " + v[0].toFixed(v[0] < 10 ? 1 : 0) + " ft." : "");
    }
    var url = why || !playing ? "" : address();
    if (url === shown) return; shown = url; sent = heading(); told = false; var old = $("view").querySelector("iframe"); if (old) old.remove(); if (!url) return;
    var e = document.createElement("iframe"); e.title = "The forecast sea at the boat"; e.setAttribute("allow", "fullscreen; autoplay; gyroscope; accelerometer"); e.src = url; $("view").appendChild(e);
  }
  // The Explorer is on the same site as this page, so its own instruments, which it shows only in full screen, can be set under the small picture too.
  // Read from anywhere else (a saved copy, a test) the browser refuses, and the button is not shown.
  var DIALS = "home-sea-dials", dials = true; try { dials = localStorage.getItem(DIALS) !== "off"; } catch (e) { /* private mode */ }
  var LAID = ".picture .seabox:not(.big,:fullscreen)>.helm.docked:not([hidden]){position:static;transform:none;opacity:1;display:grid;grid-template-columns:86px minmax(0,1fr);gap:12px;width:auto;max-width:none;margin:0;padding:8px 12px;border-radius:0;background:none}.picture .seabox:not(.big,:fullscreen)>.helm.docked svg{width:86px;margin:0}" +
    ".picture .seabox:not(.big,:fullscreen)>.helm.docked dl{grid-template-columns:repeat(3,minmax(0,1fr));gap:2px 8px}.picture .seabox:not(.big,:fullscreen)>.helm.docked.four dl{grid-template-columns:repeat(2,minmax(0,1fr))}.picture .seabox:not(.big,:fullscreen)>.helm.docked dt{font-size:12px}.picture .seabox:not(.big,:fullscreen)>.helm.docked dd{font-size:19px}.picture .seabox:not(.big,:fullscreen)>.helm.docked small{font-size:12px}";
  function inner() { try { var f = $("view").querySelector("iframe"), d = f && f.contentDocument; return d && d.getElementById("seabox") ? d : null; } catch (e) { return null; } }
  function steered() {                                     // turned in the 3D sea itself, which full screen allows: the maps follow
    var d = playing && inner(), c = d && d.getElementById("course"); if (!c) return; var v = Math.round(+c.value) % 360;
    if (v === sent) told = true; else if (told) { sent = boat.h = v; keep(); headed(); shown = address(); }
  }
  function lay() {
    var d = playing && inner(), helm = d && d.querySelector(".helm"), b = d && d.getElementById("seabox"), scene = b && b.querySelector(".scene"); $("dials").hidden = !(helm && scene); $("view").classList.toggle("sm-dialled", !!(helm && scene && dials)); if (!helm || !scene) return;
    if (!d.getElementById("sm-laid")) { var s = d.createElement("style"); s.id = "sm-laid"; s.textContent = LAID; d.head.appendChild(s); }
    if (d.fullscreenElement || b.classList.contains("big")) return;                                  // full screen has its own place and button for them
    if (dials && helm.parentNode !== b) { helm.smHome = helm.smHome || [helm.parentNode, helm.nextSibling]; scene.after(helm); }
    if (!dials && helm.parentNode === b && helm.smHome) helm.smHome[0].insertBefore(helm, helm.smHome[1]);
    helm.classList.toggle("docked", dials);
  }
  function still(yes) { var d = inner(), p = d && d.getElementById("pause"); if (p && p.textContent === (yes ? "Pause" : "Play")) { p.click(); return true; } return false; }      // off the screen it stops, and goes on when back
  $("go").addEventListener("click", function () { playing = true; frame(); $("stop").focus({ preventScroll: true }); });
  $("stop").addEventListener("click", function () { playing = false; frame(); $("go").focus({ preventScroll: true }); });
  $("left").addEventListener("click", function () { turn(heading() - 10); }); $("right").addEventListener("click", function () { turn(heading() + 10); }); $("auto").addEventListener("click", function () { turn(null); });
  function dialled() { $("dials").setAttribute("aria-pressed", String(dials)); } dialled();
  $("dials").addEventListener("click", function () { dials = !dials; try { localStorage.setItem(DIALS, dials ? "on" : "off"); } catch (e) { /* private mode */ } dialled(); lay(); });
  setInterval(function () { lay(); steered(); tried(); }, 400);
  $("last").addEventListener("click", function () { var i = D.waves["in"].t; hour(hours.indexOf(i[i.length - 1]), true); });

  // ---- the clock ----
  function now() { var t = Date.now() / 1000, b = 0; hours.forEach(function (h, i) { if (Math.abs(h - t) < Math.abs(hours[b] - t)) b = i; }); return b; }
  var follow = true;
  function hour(i, mine) { k = Math.max(0, Math.min(hours.length - 1, i)); if (mine) follow = k === now(); $("t").value = k; $("t").setAttribute("aria-valuetext", when(hours[k])); $("when").textContent = when(hours[k]); $("now").disabled = k === now(); $("prev").disabled = !k; $("next").disabled = k === hours.length - 1; redraw(); figures(); sea(); }
  // redraw: the pictures again, with the next frame. move: only shift them now, and draw them again once the hand has rested.
  var asked = "", rest = 0, drawn = 0;
  function redraw() { ask("draw"); }
  function move() { ask("move"); }
  function ask(what) {
    if (!W) return; var was = asked; if (what === "draw" || !asked) asked = what; if (was) return;
    requestAnimationFrame(function () {
      var q = asked; asked = ""; hold(); clearTimeout(rest);
      if (q === "move") { maps.forEach(function (M) { M.move(); }); if (performance.now() - drawn < 160 || maps.every(function (M) { return M.covers(); })) { rest = setTimeout(redraw, 160); return; } }
      maps.forEach(function (M) { M.draw(); }); drawn = performance.now();
    });
  }
  function fit() { var r = $("wind").getBoundingClientRect(); if (!r.width) return; var was = whole; W = r.width; H = r.height; whole = Math.max(B.n - B.s, (B.e - B.w) * COS * H / W); if (!view || view.d >= was * .98) view = { lat: (B.s + B.n) / 2, lon: (B.w + B.e) / 2, d: whole }; redraw(); }
  var last = 0; function tick(ts) { if (!on || !moving) return; if (ts - last > 32) { var dt = Math.min(.06, (ts - last) / 1000); last = ts; if (W) maps.forEach(function (M) { M.step(dt); }); } requestAnimationFrame(tick); }
  var on = false; function run(yes) { var was = on; on = yes; if (yes && !was) requestAnimationFrame(tick); }

  function start() {
    fetch(ROOT + "maps.json?v=" + V).then(function (r) { if (!r.ok) throw new Error("maps.json " + r.status); return r.json(); }).then(function (d) {
      D = d; B = d.box; hours = d.hours; if (typeof DecompressionStream === "undefined") throw new Error("this browser cannot open the maps");
      if (hours[hours.length - 1] < Date.now() / 1000) throw new Error("the forecast has run out");
      return Promise.all([load(D.wind, function () { redraw(); figures(); }), gz(D.land.file)]);
    }).then(function (g) {
      var p = new Uint16Array(g[1]), o = 0, L = D.land; land = {};
      Object.keys(L.sets).forEach(function (key) {
        if (!L.sets[key].length) return; var q = land[key] = new Path2D();
        L.sets[key].forEach(function (n) { for (var i = 0; i < n; i++, o += 2) q[i ? "lineTo" : "moveTo"](L.w + p[o] * L.unit, L.s + p[o + 1] * L.unit); q.closePath(); });
      });
      try { var s = JSON.parse(localStorage.getItem(KEY)); if (s && s.lat > B.s && s.lat < B.n && s.lon > B.w && s.lon < B.e) boat = s; } catch (e) { /* private mode */ }
      box.hidden = false; $("plain").hidden = true; maps = [chart("wind"), chart("cur")]; hills(); $("t").max = hours.length - 1;
      if (!D.waves) $("waves").hidden = true;
      var z = function (t) { return clock(t, { weekday: "short", hour: "numeric", timeZoneName: "short" }); };
      $("runs").textContent = "Runs: wind " + D.wind.model + " " + z(D.wind.run) + (D.cur ? "; current " + D.cur.model + " " + z(D.cur.run) : "") + (D.waves ? "; waves offshore " + z(D.waves.run) : "") + ".";
      maps.forEach(function (M) { M.key(); }); fit(); hour(now()); put(boat.lat, boat.lon, boat.id);
      var more = function () { redraw(); figures(); sea(); }; [D.cur, D.waves && D.waves["in"], D.waves && D.waves.out, D.waves && D.waves.far].forEach(function (G) { load(G, more).then(more, function () { /* its figures say none */ }); });
      new ResizeObserver(fit).observe($("wind")); new IntersectionObserver(function (es) { run(es[es.length - 1].isIntersecting); }).observe($("wind").parentNode.parentNode);
      var held = false; new IntersectionObserver(function (es) { var on = es[es.length - 1].isIntersecting; if (on && !seen) { seen = true; frame(); } if (!on) held = still(true) || held; else if (held) { still(false); held = false; } }, { rootMargin: "150px" }).observe($("view"));
      setInterval(function () { if (follow && !document.hidden && now() !== k) hour(now()); }, 60000);
    }).catch(function (e) { box.hidden = true; $("plain").hidden = false; if (window.console) console.warn("maps:", e.message); });
  }
  $("t").addEventListener("input", function () { hour(+this.value, true); });
  $("prev").addEventListener("click", function () { hour(k - 1, true); }); $("next").addEventListener("click", function () { hour(k + 1, true); }); $("now").addEventListener("click", function () { hour(now(), true); });
  $("inn").addEventListener("click", function () { var q = px(boat.lat, boat.lon); if (q[0] > 0 && q[1] > 0 && q[0] < W && q[1] < H) { view.lat = boat.lat; view.lon = boat.lon; } zoom(1.6); }); $("out").addEventListener("click", function () { zoom(1 / 1.6); });
  $("place").addEventListener("change", function () { var p = PLACES.places.filter(function (x) { return x[3] === $("place").value; })[0]; if (!p) return; put(p[1], p[2], p[3]); focus(true); });
  $("area").addEventListener("change", function () { if (this.value === "boat") { focus(true); return; } var a = this.value.split(",").map(Number); if (a.length === 4) go(a[0], a[1], a[2], a[3]); else go(B.w, B.s, B.e, B.n); });
  [["cur1", false], ["waves", true]].forEach(function (q) { $(q[0]).addEventListener("click", function () { waves = q[1]; $("cur1").setAttribute("aria-pressed", String(!waves)); $("waves").setAttribute("aria-pressed", String(waves)); maps[1].key(); redraw(); figures(); }); });
  function motion() { $("move").textContent = moving ? "Stop motion" : "Show motion"; } motion();
  $("move").addEventListener("click", function () { moving = !moving; motion(); redraw(); if (moving && on) requestAnimationFrame(tick); });
  var first = new IntersectionObserver(function (es) { if (es.some(function (e) { return e.isIntersecting; })) { first.disconnect(); start(); } }, { rootMargin: "300px" }); first.observe(sec);
})();
