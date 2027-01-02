/* The home page's sea: the Sea State Explorer (its own site) in a frame, one place at a time. A still picture stands
   there until it is asked for, because each view is a full 3D page that slows the rest; the frame is replaced, not added to,
   when another place is picked. The place is remembered in the browser. Without this script the
   place names are links to the same views. */
(function () {
  "use strict";
  var box = document.getElementById("home-sea-view"); if (!box) return;
  var links = [].slice.call(document.querySelectorAll("#home-sea a[data-place]")), note = document.getElementById("home-sea-note");
  var KEY = "home-sea-place", on = false, now = null, shown = null, saved = null;
  if (!links.length) return;
  try { saved = localStorage.getItem(KEY); } catch (e) { /* private mode */ }
  function show() {
    if (!on || shown === now) return;
    shown = now;
    var f = document.createElement("iframe");
    f.title = "The forecast sea at " + now.textContent; f.src = now.href;
    f.setAttribute("allow", "fullscreen; autoplay; gyroscope; accelerometer");
    box.textContent = ""; box.appendChild(f);
  }
  function pick(a) {
    now = a;
    links.forEach(function (x) { if (x === a) x.setAttribute("aria-current", "true"); else x.removeAttribute("aria-current"); });
    note.textContent = a.dataset.note; show();
  }
  links.forEach(function (a) {
    a.addEventListener("click", function (ev) {
      if (ev.metaKey || ev.ctrlKey || ev.shiftKey) return;
      ev.preventDefault(); pick(a);
      try { localStorage.setItem(KEY, a.dataset.place); } catch (e) { /* private mode */ }
    });
  });
  box.hidden = false;
  pick(links.filter(function (a) { return a.dataset.place === saved; })[0] || links.filter(function (a) { return a.hasAttribute("data-first"); })[0] || links[0]);
  box.querySelector("button").addEventListener("click", function () { on = true; show(); });
})();
