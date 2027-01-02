/* The OPC charts one time at a time, larger: one to three chart types beside or above each other, stepped through the
   five times together. Brought over from the Alenuihaha briefing (2026-12-26). Everything is read from the chart table on
   the page; without this script the table is all there is. The table is the first view unless it says otherwise
   (data-view="panes", the home page). The choice is remembered in the browser, for each page by its data-key. */
(function () {
  "use strict";
  var table = document.querySelector("table.opc-matrix");
  if (!table) return;
  var box = table.parentNode, heads = [].slice.call(table.rows[0].cells, 1).map(function (c) { return c.textContent; });
  var rows = [].slice.call(table.rows, 1).map(function (r) {
    return { name: r.cells[0].dataset.name, cells: [].slice.call(r.cells, 1) };
  });
  if (!rows.length) return;
  var KEY = table.dataset.key || "opc-view", s = { view: table.dataset.view || "matrix", on: [0, 1], stack: false }, t = 0;
  try { Object.assign(s, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) { /* private mode */ }
  s.on = (Array.isArray(s.on) ? s.on : []).filter(function (k) { return rows[k]; }).slice(-3);
  if (!s.on.length) s.on = [0];
  function save() { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } }

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function group(label, names, click) {
    var g = el("div", "op-g"); g.setAttribute("role", "group"); g.setAttribute("aria-label", label);
    g.items = names.map(function (n, k) {
      var b = el("button", "", n); b.type = "button"; b.addEventListener("click", function () { click(k); draw(); }); g.appendChild(b); return b;
    });
    return g;
  }
  function press(g, test) { g.items.forEach(function (b, k) { b.setAttribute("aria-pressed", String(!!test(k))); }); }

  var view = group("Chart view", ["All charts", "Large charts"], function (k) { s.view = k ? "panes" : "matrix"; save(); });
  var which = group("Chart types, one to three", rows.map(function (r) { return r.name; }), function (k) {
    var i = s.on.indexOf(k);
    if (i < 0) s.on.push(k); else if (s.on.length > 1) s.on.splice(i, 1);
    if (s.on.length > 3) s.on.shift();                     // a fourth takes the place of the one picked first
    save();
  });
  var lay = group("Layout", ["Side by side", "Stacked"], function (k) { s.stack = !!k; save(); });
  lay.classList.add("op-lay");
  var times = group("Time", heads, function (k) { t = k; });
  function arrow(text, label, d) {
    var b = el("button", "op-ar", text); b.type = "button"; b.setAttribute("aria-label", label);
    b.addEventListener("click", function () { step(d); }); return b;
  }
  var prev = arrow("←", "Earlier chart", -1), next = arrow("→", "Later chart", 1);
  var top = el("div", "op-bar"), when = el("div", "op-bar op-when"), panes = el("div", "opc-panes");
  top.appendChild(view); top.appendChild(which); top.appendChild(lay);
  when.appendChild(prev); when.appendChild(times); when.appendChild(next);
  panes.tabIndex = 0; panes.setAttribute("role", "group"); panes.setAttribute("aria-label", "Large OPC charts; left and right arrow keys change the time");
  // their own wrapper, so the sticky time bar lets go where the charts end instead of following the whole page
  var wrap = el("div", "op-wrap"); box.parentNode.insertBefore(wrap, box);
  [top, when, panes, box].forEach(function (e) { wrap.appendChild(e); });

  function step(d) { var k = t + d; if (k >= 0 && k < heads.length) { t = k; draw(); } }
  function pic(r, c) { return rows[r].cells[c] && rows[r].cells[c].querySelector("a > img"); }
  function href(r, c) { var i = pic(r, c); return i && i.getAttribute("src"); }      // the page's own copy, full size

  function pane(r) {
    var f = el("figure", "op-pane"), cell = rows[r].cells[t], src = href(r, t), cap = el("figcaption");
    cap.appendChild(el("b", "", rows[r].name + " · " + heads[t]));
    if (src) {
      var from = pic(r, t), a = el("a"), im = el("img");
      a.href = src; a.target = "_blank"; im.loading = "lazy"; im.src = src; im.alt = from.alt; im.width = 1200; im.height = 764;
      im.addEventListener("load", function () { f.style.setProperty("--ar", im.naturalWidth / im.naturalHeight); ahead(r); });
      a.appendChild(im);
      f.appendChild(cap); f.appendChild(a);
      var m = cell.querySelector(".opc-meta"); if (m) f.appendChild(m.cloneNode(true));
    } else {
      f.appendChild(cap); var no = el("div", "op-none"); no.innerHTML = cell.innerHTML; f.appendChild(no);
    }
    return f;
  }

  function draw() {
    var big = s.view === "panes", n = s.on.length;
    press(view, function (k) { return !!k === big; });
    which.hidden = lay.hidden = when.hidden = panes.hidden = !big; box.hidden = big;
    if (!big) { panes.textContent = ""; return; }
    lay.hidden = n < 2;
    press(which, function (k) { return s.on.indexOf(k) >= 0; });
    press(lay, function (k) { return !!k === s.stack; });
    press(times, function (k) { return k === t; });
    prev.disabled = t === 0; next.disabled = t === heads.length - 1;
    panes.className = "opc-panes op-n" + n + (s.stack || n < 2 ? " op-stack" : "");
    var fresh = document.createDocumentFragment();
    s.on.slice().sort().forEach(function (r) { fresh.appendChild(pane(r)); });
    // a chart from an earlier run can be 12 h off the others, which is close enough to compare
    var at = [].map.call(fresh.querySelectorAll(".opc-meta"), function (m) { return Date.parse(m.dataset.vt); }).filter(function (x) { return x === x; });
    var gap = at.length > 1 ? Math.round((Math.max.apply(null, at) - Math.min.apply(null, at)) / 36e5) : 0;
    if (gap > 12) fresh.insertBefore(el("p", "op-mix opc-flag", "These charts are valid up to " + gap + " h apart: check the time under each."), fresh.firstChild);
    panes.textContent = ""; panes.appendChild(fresh);
  }
  // the charts either side, once this one is on screen: a page left unscrolled fetches none
  function ahead(r) { [t + 1, t - 1].forEach(function (c) { var u = c >= 0 && c < heads.length && href(r, c); if (u) new Image().src = u; }); }

  function keys(ev) {
    var d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
    if (d && !ev.metaKey && !ev.ctrlKey && !ev.altKey) { ev.preventDefault(); step(d); }
  }
  panes.addEventListener("keydown", keys); when.addEventListener("keydown", keys);
  var x0 = null, y0 = 0;
  panes.addEventListener("touchstart", function (ev) { x0 = ev.touches.length === 1 ? ev.touches[0].clientX : null; y0 = ev.touches[0].clientY; }, { passive: true });
  panes.addEventListener("touchend", function (ev) {
    if (x0 === null) return;
    var dx = ev.changedTouches[0].clientX - x0, dy = ev.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
  }, { passive: true });
  // the time buttons stop below the page's menu bar, whose height depends on the window
  function bar() { var j = document.querySelector(".jump"); wrap.style.setProperty("--jumph", (j ? j.offsetHeight : 0) + "px"); }
  bar(); window.addEventListener("resize", bar);
  draw();
})();
