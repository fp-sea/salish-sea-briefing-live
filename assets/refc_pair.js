/* Main page — HRRR and RRFS simulated reflectivity, side by side. Self-contained.
 *
 * Reads <script type="application/json" data-refc-pair-data> (built by
 * src/process/refc_pair.view) and draws into [data-refc-pair]: a switch between
 * the 18 h and 48 h loops, one panel per model, ONE bar (step, play, slider) that
 * drives both, and the dBZ key. Same habits as the Shilshole loop
 * it replaced (2026-12-12): frames stacked and revealed by a class, no autoplay,
 * opens on the hour nearest the reader's clock, pausing returns there.
 *
 * Both panels share one time line: every hour either run covers. A run that
 * starts later or ends sooner than the other shows "no frame" for those hours
 * rather than being stretched. Each mode's images are created the first time
 * that mode is shown, so the 48 h frames cost nothing until asked for.
 */
(function () {
  'use strict';

  var SVGNS = 'http://www.w3.org/2000/svg';
  var STEP_MS = 420, WRAP_MS = 1100;

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function button(label, aria, cls) {
    var b = el('button', 'refc-btn' + (cls ? ' ' + cls : ''), label);
    b.type = 'button';
    b.setAttribute('aria-label', aria);
    b.title = aria;
    return b;
  }

  function overlay(data) {
    var svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('class', 'refc-over');
    svg.setAttribute('viewBox', '0 0 ' + data.w + ' ' + data.h);
    svg.setAttribute('aria-hidden', 'true');
    var g = document.createElementNS(SVGNS, 'g');
    g.setAttribute('class', 'refc-coast');
    (data.coast || []).forEach(function (d) {
      var p = document.createElementNS(SVGNS, 'path');
      p.setAttribute('d', d);
      g.appendChild(p);
    });
    svg.appendChild(g);
    if (data.home) {
      var c = document.createElementNS(SVGNS, 'circle');
      c.setAttribute('class', 'refc-home');
      c.setAttribute('cx', data.home.x);
      c.setAttribute('cy', data.home.y);
      c.setAttribute('r', 6);
      svg.appendChild(c);
    }
    return svg;
  }

  function wire(host, data) {
    var modeKeys = ['short', 'ext'].filter(function (k) { return data.modes && data.modes[k]; });
    if (!modeKeys.length) return;
    host.textContent = '';

    // ---- the mode switch
    var sw = el('div', 'rp-modes');
    sw.setAttribute('role', 'group');
    sw.setAttribute('aria-label', 'Forecast length');
    var modeBtn = {};
    modeKeys.forEach(function (k) {
      var b = button(k === 'short' ? 'Next 18 h' : 'Extended 48 h',
        k === 'short' ? 'Next 18 hours, from the hourly runs' : 'Extended to 48 hours, from the 00/06/12/18Z runs');
      modeBtn[k] = b;
      sw.appendChild(b);
    });
    var warn = el('p', 'rp-warn muted',
      'Extended: past about 12 hours read it for timing and pattern; where individual showers fall is not reliable.');

    // ---- one panel per model
    var grid = el('div', 'rp-grid');
    var panels = {};
    data.models.forEach(function (m) {
      var p = el('div', 'rp-panel');
      var head = el('div', 'refc-head');
      var box = el('div', 'refc');
      box.style.aspectRatio = data.w + ' / ' + data.h;
      box.tabIndex = 0;
      box.setAttribute('role', 'img');
      box.setAttribute('aria-label', data.labels[m] + ' simulated reflectivity; left and right arrow keys step the hour');
      var none = el('div', 'rp-none', 'No ' + data.labels[m] + ' frame for this hour');
      box.appendChild(overlay(data));
      box.appendChild(none);
      p.appendChild(head);
      p.appendChild(box);
      p.style.gridArea = m;
      grid.appendChild(p);
      panels[m] = {head: head, box: box, none: none, stacks: {}};
    });

    // ---- the shared bar and the key
    var bar = el('div', 'refc-bar');
    var prev = button('◀', 'Previous hour');
    var play = button('Play', 'Play the loop', 'refc-play');
    var next = button('▶', 'Next hour');
    var scrub = el('input', 'refc-scrub');
    scrub.type = 'range';
    scrub.min = '0';
    scrub.step = '1';
    scrub.setAttribute('aria-label', 'Forecast hour');
    var label = el('span', 'refc-now');
    label.setAttribute('aria-live', 'polite');
    [prev, play, next, scrub, label].forEach(function (n) { bar.appendChild(n); });
    var key = el('div', 'refc-legend');
    (data.legend || []).forEach(function (b) {
      var s = el('span', 'refc-swatch');
      var i = el('i');
      i.style.background = b.rgb;
      s.appendChild(i);
      s.appendChild(document.createTextNode(b.label));
      key.appendChild(s);
    });
    key.appendChild(el('span', 'muted', 'dBZ · below ' + data.floor + ' left blank'));

    // The bar sits in the grid: under both panels side by side, and between
    // them when they stack on a phone, so it is never a screen away.
    bar.style.gridArea = 'bar';
    grid.appendChild(bar);
    host.appendChild(sw);
    host.appendChild(warn);
    host.appendChild(grid);
    host.appendChild(key);

    var mode = null, frames = [], at = 0, timer = null;

    // The images of one model in one mode, made the first time they are needed.
    function stack(m, k) {
      var P = panels[m];
      if (P.stacks[k]) return P.stacks[k];
      var holder = el('div', 'rp-stack');
      var imgs = data.modes[k].frames.map(function (f) {
        var src = f.imgs[m];
        if (!src) return null;
        var im = el('img', 'refc-frame');
        im.src = src;
        im.width = data.w;
        im.height = data.h;
        im.alt = '';
        im.decoding = 'async';
        holder.appendChild(im);
        return im;
      });
      P.box.insertBefore(holder, P.box.firstChild);
      P.stacks[k] = {holder: holder, imgs: imgs};
      return P.stacks[k];
    }

    function nowIndex() {
      var t = Date.now(), best = 0, gap = Infinity;
      frames.forEach(function (f, k) {
        var d = Math.abs(Date.parse(f.valid) - t);
        if (d < gap) { gap = d; best = k; }
      });
      return {at: best, near: gap <= 30 * 60 * 1000};
    }

    function show(i) {
      at = ((i % frames.length) + frames.length) % frames.length;
      scrub.value = String(at);
      var f = frames[at];
      data.models.forEach(function (m) {
        var s = stack(m, mode);
        s.imgs.forEach(function (im, k) { if (im) im.classList.toggle('on', k === at); });
        panels[m].none.hidden = !!s.imgs[at];
      });
      var n = nowIndex();
      label.textContent = f.day + ' ' + f.hhmm + (data.tz ? ' ' + data.tz : '') +
        (n.near && at === n.at ? '  · now' : '');
    }

    function setMode(k) {
      stop();
      mode = k;
      frames = data.modes[k].frames;
      scrub.max = String(frames.length - 1);
      modeKeys.forEach(function (j) {
        modeBtn[j].classList.toggle('on', j === k);
        modeBtn[j].setAttribute('aria-pressed', j === k ? 'true' : 'false');
      });
      warn.hidden = k !== 'ext';
      data.models.forEach(function (m) {
        var r = data.modes[k].runs[m] || {};
        var P = panels[m];
        P.head.textContent = '';
        var s = el('strong', null, r.label || data.labels[m]);
        P.head.appendChild(s);
        P.head.appendChild(document.createTextNode(r.available
          ? ' ' + r.init + (data.tz ? ' ' + data.tz : '') + ' run, ' + r.init_day
          : ' — not available this build'));
        stack(m, k);
        Object.keys(P.stacks).forEach(function (j) { P.stacks[j].holder.hidden = j !== k; });
      });
      show(nowIndex().at);
    }

    function stop() {
      if (timer) { clearTimeout(timer); timer = null; }
      play.textContent = 'Play';
      play.setAttribute('aria-label', 'Play the loop');
      play.title = 'Play the loop';
      play.classList.remove('on');
    }

    function pause() { stop(); show(nowIndex().at); }

    function start() {
      if (timer) return;
      function tick() {
        var last = at === frames.length - 1;
        show(at + 1);
        timer = setTimeout(tick, last ? WRAP_MS : STEP_MS);
      }
      timer = setTimeout(tick, STEP_MS);
      play.textContent = 'Pause';
      play.setAttribute('aria-label', 'Pause the loop');
      play.title = 'Pause the loop';
      play.classList.add('on');
    }

    modeKeys.forEach(function (k) { modeBtn[k].addEventListener('click', function () { if (k !== mode) setMode(k); }); });
    play.addEventListener('click', function () { if (timer) pause(); else start(); });
    prev.addEventListener('click', function () { stop(); show(at - 1); });
    next.addEventListener('click', function () { stop(); show(at + 1); });
    scrub.addEventListener('input', function () { stop(); show(+scrub.value); });

    data.models.forEach(function (m) {
      var box = panels[m].box, drag = null;
      box.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowLeft') { stop(); show(at - 1); e.preventDefault(); }
        else if (e.key === 'ArrowRight') { stop(); show(at + 1); e.preventDefault(); }
        else if (e.key === ' ' || e.key === 'Enter') { if (timer) pause(); else start(); e.preventDefault(); }
      });
      // A sideways drag across either panel scrubs both (touch-action:pan-y
      // in the CSS leaves vertical scrolling to the page).
      box.addEventListener('pointerdown', function (e) {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        drag = {x: e.clientX, from: at, moved: false, id: e.pointerId};
      });
      box.addEventListener('pointermove', function (e) {
        if (!drag || e.pointerId !== drag.id) return;
        var dx = e.clientX - drag.x;
        if (!drag.moved && Math.abs(dx) < 8) return;
        if (!drag.moved) {
          drag.moved = true;
          stop();
          try { box.setPointerCapture(e.pointerId); } catch (_) { /* old engines */ }
        }
        var per = box.clientWidth / Math.max(frames.length, 1);
        show(Math.max(0, Math.min(frames.length - 1, drag.from + Math.round(dx / Math.max(per, 1)))));
      });
      box.addEventListener('pointerup', function () { drag = null; });
      box.addEventListener('pointercancel', function () { drag = null; });
    });

    setMode(modeKeys[0]);
    setInterval(function () { if (!timer) show(at); }, 60000);
  }

  function init() {
    document.querySelectorAll('[data-refc-pair]').forEach(function (host) {
      var src = (host.parentNode || document).querySelector('script[data-refc-pair-data]');
      if (!src) return;
      var data;
      try { data = JSON.parse(src.textContent); } catch (e) { return; }
      wire(host, data);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
