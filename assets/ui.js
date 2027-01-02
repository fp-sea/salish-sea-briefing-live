/* Page behaviour that is not about drawing anything.
 *
 * Kept apart from charts.js, which renders, and times.js, which answers "how
 * old is that". This file is for the small mechanics of the page itself.
 *
 * No dependencies.
 */
(function () {
  'use strict';

  /* ------------------------------------------------------------- prefs
   *
   * ONE stored object, read and written here and nowhere else. The
   * alternative — a key per preference — drifts: each gets written from a
   * different place, cleared independently, and migrated by whoever remembers.
   * The pre-paint script in <head> reads the same object, because a preference
   * that only applies after the body has loaded is a visible repaint.
   *
   * The legacy `theme` key is read once, so a reader who already chose dark
   * does not silently lose it.
   */
  var DEFAULTS = { theme: null, compact: false };
  var root = document.documentElement;

  function readPrefs() {
    var p = {};
    try { p = JSON.parse(localStorage.getItem('prefs') || '{}') || {}; }
    catch (e) { /* private mode, or something else wrote here */ }
    if (p.theme == null) {
      try { p.theme = localStorage.getItem('theme'); } catch (e) { /* ditto */ }
    }
    return Object.assign({}, DEFAULTS, p);
  }
  function writePrefs(p) {
    try { localStorage.setItem('prefs', JSON.stringify(p)); }
    catch (e) { /* private mode: the choice applies, it just is not remembered */ }
  }
  var prefs = readPrefs();

  /* Light and dark.
   *
   * `current()` asks the PAGE, not the stored value: with no choice made the
   * page follows prefers-color-scheme, and the button has to offer the opposite
   * of what is actually on screen rather than the opposite of nothing.
   */
  function wireTheme() {
    var btn = document.getElementById('themetoggle');
    if (!btn) return;
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    function current() {
      return root.getAttribute('data-theme') || (mq.matches ? 'dark' : 'light');
    }
    function label() {
      var dark = current() === 'dark';
      btn.textContent = dark ? 'Light' : 'Dark';
      btn.setAttribute('aria-pressed', String(dark));
    }
    btn.addEventListener('click', function () {
      prefs.theme = current() === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', prefs.theme);
      writePrefs(prefs);
      label();
    });
    // Follow the system only while the reader has NOT chosen — once they have,
    // their choice outranks the OS switching at sunset.
    mq.addEventListener('change', function () {
      if (!root.getAttribute('data-theme')) label();
    });
    label();
  }

  /* Compact: fold away the prose that explains how to read the page.
   *
   * What it hides is .explain and nothing else — blocks tagged in the template
   * as "how to read this", never a caveat about what the data is or is not.
   * Those are the honesty layer and a reader who has folded the explanations
   * has not asked to be told less about the limits of what they are looking at.
   *
   * Off by default at every width, phones included. It folds material a reader
   * may well want; that is a thing to ask for deliberately, not a thing a
   * narrow viewport should decide on their behalf.
   */
  function wireCompact() {
    var btn = document.getElementById('compacttoggle');
    if (!btn) return;
    function label() {
      // What it will DO, not what it currently is: a lone word on a button is
      // read as the action, and "Compact" while already compact reads as a
      // state nobody can act on.
      btn.textContent = prefs.compact ? 'Full' : 'Compact';
      btn.setAttribute('aria-pressed', String(!!prefs.compact));
      btn.setAttribute('aria-label', prefs.compact
        ? 'Show the notes explaining how to read each section'
        : 'Hide the notes explaining how to read each section');
    }
    btn.addEventListener('click', function () {
      prefs.compact = !prefs.compact;
      root.classList.toggle('compact', prefs.compact);
      writePrefs(prefs);
      label();
    });
    root.classList.toggle('compact', !!prefs.compact);
    label();
  }

  /* Safari restores the open state of <details> across a reload.
   *
   * It treats it as form state, the way it restores a text field or a checkbox,
   * so a panel opened once comes back open on every refresh even though the
   * HTML says nothing of the kind and nothing here is stored. It survives a
   * normal reload and a back/forward restore, which is why it presents as "that
   * panel keeps reopening" rather than as anything to do with caching.
   *
   * The markup is the authority: whatever the server wrote is what the reader
   * gets. Applied to every panel rather than to the one that has the problem
   * today, because the next one added would inherit it silently.
   */
  function wireDisclosures() {
    // Restoration can land after this script runs, so the reset is applied more
    // than once — but never after the reader has touched a panel. Closing one
    // that someone deliberately opened is a worse bug than the one being fixed,
    // and this page loads satellite loops and hundreds of model frames, so
    // `load` can fire seconds late.
    var userActed = false;
    document.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('summary')) userActed = true;
    }, true);

    function resetToMarkup() {
      if (userActed) return;
      document.querySelectorAll('details').forEach(function (d) {
        // NOT `d.open = d.hasAttribute('open')`. `open` is a REFLECTED
        // attribute: setting the property sets the attribute, so by the time
        // this runs the restored state and the authored state are the same
        // thing and the check is a no-op. The intent has to be declared
        // somewhere the restoration cannot reach — an attribute of our own.
        d.open = d.getAttribute('data-start') === 'open';
      });
    }
    resetToMarkup();
    document.addEventListener('DOMContentLoaded', resetToMarkup);
    // bfcache: coming back with the back button restores the whole DOM, state
    // and all, without re-running the script.
    window.addEventListener('pageshow', resetToMarkup);
  }

  /* Refresh the radar and satellite images without reloading the page.
   *
   * One button for every live image on the page. Each figure knows its own
   * source (data-live-still, and data-live-loop for a GOES loop), and a figure
   * showing the ANIMATION is refreshed with the animation rather than being
   * replaced by a still — which is what happened when the buttons were
   * per-figure and only knew the still's URL. Shared by the briefing and the
   * Shilshole page: any button with data-refresh-imagery drives it.
   */
  function bust(u) { return u + (u.indexOf('?') < 0 ? '?' : '&') + 't=' + Date.now(); }
  function refreshOne(host, done) {
    var img = host.querySelector('img');
    var playing = img && img.dataset.playing === '1';
    var url = playing ? host.dataset.liveLoop : host.dataset.liveStill;
    if (!img || !url) return done(false);
    var next = new Image();
    var target = bust(url);
    next.onload = function () {
      img.src = target;
      img.removeAttribute('loading');      // it is here now; do not defer it
      if (playing) img.dataset.loop = target;
      else if (img.dataset.still !== undefined) img.dataset.still = target;
      var fig = host.closest('figure') || host;
      var age = fig.querySelector('.imgage');
      // "fetched", not "new". This went to the source and asked for the latest,
      // which is all it can attest to — a similar-looking picture is not proof
      // the agency published a newer frame. Dropping data-since also takes it
      // out of times.js's hands, so the label stays what this button earned.
      if (age) { age.removeAttribute('data-since'); age.textContent = 'fetched just now'; }
      done(true);
    };
    next.onerror = function () { done(false); };
    next.src = target;
  }
  function wireRefresh() {
    document.querySelectorAll('[data-refresh-imagery]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        var hosts = [].slice.call(document.querySelectorAll('[data-live-still]'));
        if (!hosts.length) return;
        var was = btn.textContent, done = 0, ok = 0;
        btn.disabled = true;
        btn.textContent = 'Refreshing…';
        hosts.forEach(function (h) {
          refreshOne(h, function (good) {
            done++; if (good) ok++;
            if (done < hosts.length) return;
            // Says how many, because these are third-party hosts and a partial
            // refusal is a normal outcome rather than a fault here.
            btn.textContent = ok === hosts.length ? 'Updated all ' + ok
                            : 'Updated ' + ok + ' of ' + hosts.length;
            setTimeout(function () { btn.textContent = was; btn.disabled = false; }, 3000);
          });
        });
      });
    });
  }

  /* ------------------------------------------------------- chart detail
   *
   * The synoptic timeline keeps its detail in SVG <title>s. A mouse shows
   * them on hover; iOS never does. So a tap (or click) on any part of the
   * chart that has one shows its text in a line under the chart, and marks
   * the part tapped. Tapping it again, or a bare part of the chart, clears it.
   * Delegated from the document, so it works wherever the chart is drawn.
   */
  function ownTitle(el) {
    for (var i = 0; i < el.children.length; i++) {
      if (el.children[i].tagName.toLowerCase() === 'title') return el.children[i].textContent;
    }
    return null;
  }

  function wireChartTips() {
    document.addEventListener('click', function (ev) {
      var svg = ev.target.closest ? ev.target.closest('svg.syn') : null;
      if (!svg) return;
      var el = ev.target, tip = null;
      while (el && el !== svg) {
        tip = ownTitle(el);
        if (tip) break;
        el = el.parentNode;
      }
      var wrap = svg.parentNode, box = wrap.nextElementSibling;
      if (!box || !box.classList.contains('syn-tip')) {
        box = document.createElement('p');
        box.className = 'syn-tip';
        box.setAttribute('aria-live', 'polite');
        box.hidden = true;
        wrap.parentNode.insertBefore(box, wrap.nextSibling);
      }
      var was = svg.querySelector('.syn-sel');
      if (was) was.classList.remove('syn-sel');
      if (!tip || (was === el && !box.hidden)) { box.hidden = true; box.textContent = ''; return; }
      el.classList.add('syn-sel');
      box.textContent = tip;
      box.hidden = false;
    });
  }

  /* ------------------------------------------------------- now line
   *
   * The timeline's "now" line is drawn where the build ran. Here it moves to
   * the reader's clock, every minute, and is labelled in the reader's own time
   * (with the zone when it is not Pacific, since the day columns are Pacific).
   * Past the chart's end it stays at the edge and says the chart is out of date.
   */
  function placeNow() {
    var svgs = document.querySelectorAll('svg.syn[data-t0]');
    var now = Date.now() / 1000, pacific = true;
    try { pacific = Intl.DateTimeFormat().resolvedOptions().timeZone === 'America/Los_Angeles'; } catch (e) {}
    var opts = {hour: 'numeric', minute: '2-digit'};
    if (!pacific) opts.timeZoneName = 'short';
    var clock = new Date().toLocaleTimeString([], opts);
    for (var i = 0; i < svgs.length; i++) {
      var s = svgs[i], g = s.querySelector('.syn-nowg');
      if (!g) continue;
      var t0 = +s.dataset.t0, t1 = +s.dataset.t1, x0 = +s.dataset.x0, x1 = +s.dataset.x1;
      var f = Math.min(Math.max((now - t0) / (t1 - t0), 0), 1), x = x0 + (x1 - x0) * f;
      var line = g.querySelector('line'), text = g.querySelector('text');
      line.setAttribute('x1', x.toFixed(1));
      line.setAttribute('x2', x.toFixed(1));
      text.textContent = now > t1 ? 'chart out of date' : 'now ' + clock;
      var right = x > x0 + (x1 - x0) * 0.8;
      text.setAttribute('x', (right ? x - 3 : x + 3).toFixed(1));
      text.setAttribute('text-anchor', right ? 'end' : 'start');
    }
  }

  function wireNow() {
    placeNow();
    setInterval(placeNow, 60000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) placeNow(); });
  }

  /* Long "how to read this" notes fold to their first two lines.
   *
   * Only .explain — the same blocks Compact hides whole — and never a .notice:
   * the caveats about what the data is not are the honesty layer and stay in
   * full. A note under about sixty words is left alone; folding it would save
   * a line and cost a tap. "More" opens one note; nothing is remembered, so
   * the page reads the same way every visit. (2026-12-12, the owner.)
   */
  var FOLD_WORDS = 60;
  function wireExplainFolds() {
    document.querySelectorAll('.explain').forEach(function (el) {
      if (el.tagName === 'SPAN' || el.classList.contains('fold') || el.closest('summary')) return;
      if ((el.textContent || '').trim().split(/\s+/).length < FOLD_WORDS) return;
      el.classList.add('fold');
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'fold-btn';
      b.textContent = 'More';
      b.setAttribute('aria-expanded', 'false');
      b.addEventListener('click', function () {
        var open = el.classList.toggle('fold-open');
        b.textContent = open ? 'Less' : 'More';
        b.setAttribute('aria-expanded', String(open));
      });
      el.parentNode.insertBefore(b, el.nextSibling);
    });
  }

  /* On a phone the zone forecasts come first: someone checking from the dock wants them before the
     large-scale charts. The jump list moves with them, so it still matches the page. */
  function wireZonesFirst() {
    if (!window.matchMedia || !matchMedia('(max-width: 700px)').matches) return;
    var sec = document.getElementById('zones-sec'), card = document.getElementById('ai-page');
    // after the short AI card: the zone section runs to many screens, and nothing below it is found by scrolling
    if (!sec || !card || card.parentNode !== sec.parentNode) return;
    card.parentNode.insertBefore(sec, card.nextSibling);
    var first = document.querySelector('.jump a[href="#synoptic"]');
    ['#zones', '#zonetable'].forEach(function (h) {
      var a = document.querySelector('.jump a[href="' + h + '"]');
      if (a && first) { first.parentNode.insertBefore(a, first); first.parentNode.insertBefore(document.createTextNode(' '), first); }
    });
    if (location.hash.length > 1) {
      var to = document.getElementById(location.hash.slice(1));
      if (to) to.scrollIntoView();
    }
  }

  wireChartTips();
  wireDisclosures();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      wireTheme(); wireCompact(); wireRefresh(); wireNow(); wireExplainFolds(); wireZonesFirst();
    });
  } else {
    wireTheme(); wireCompact(); wireRefresh(); wireNow(); wireExplainFolds(); wireZonesFirst();
  }
})();
