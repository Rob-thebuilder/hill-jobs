/* Work At Hill: the "came back from a job link" offer for the Tuesday email (SPEC §7a).
 *
 * Every "View Jobs" and opening link (a[data-employer]) opens the employer's site in a new tab. When
 * someone has opened one and comes back to this tab, a small bar at the bottom offers the email, once
 * per 30 days per browser. It never opens on its own, never covers the page's controls, and closes with
 * its × button or Escape. The subscribe link comes from this script tag's data-href (https only).
 * Nothing here runs without JavaScript; the page's own signup cards still work.
 */
(function () {
  'use strict';
  var me = document.currentScript;
  var href = me && me.getAttribute('data-href');
  if (!href || href.indexOf('https://') !== 0) return;

  var KEY = 'wah-signup-nudge';
  var WAIT = 30 * 24 * 60 * 60 * 1000;
  var last = function () {
    try { return Number(window.localStorage.getItem(KEY)) || 0; } catch (e) { return 0; }
  };
  var mark = function () {
    try { window.localStorage.setItem(KEY, String(Date.now())); } catch (e) { /* storage off: show once per page */ }
  };
  if (Date.now() - last() < WAIT) return;

  var opened = false;
  var shown = false;
  var bar = null;

  function onClick(e) {
    if (e.type === 'auxclick' && e.button !== 1) return;
    var a = e.target && e.target.closest ? e.target.closest('a[data-employer]') : null;
    if (a) opened = true;
  }

  function close() {
    if (!bar) return;
    bar.parentNode.removeChild(bar);
    bar = null;
    document.removeEventListener('keydown', onKey);
  }

  function onKey(e) {
    if (e.key === 'Escape') close();
  }

  function show() {
    if (shown || Date.now() - last() < WAIT) return;
    shown = true;
    mark();
    bar = document.createElement('aside');
    bar.className = 'signup-nudge';
    bar.setAttribute('aria-label', 'The Tuesday email');

    var text = document.createElement('p');
    var strong = document.createElement('strong');
    strong.textContent = 'Find something worth a look?';
    text.appendChild(strong);
    text.appendChild(document.createTextNode(' Get new Hill jobs every Tuesday. Free, one email a week.'));

    var link = document.createElement('a');
    link.className = 'btn-signup';
    link.href = href;
    link.target = '_blank';
    link.rel = 'noopener';
    link.setAttribute('data-signup', 'return-prompt');
    link.textContent = 'Sign Up Free';
    var sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = ' (opens in new tab)';
    link.appendChild(sr);
    link.addEventListener('click', function () { window.setTimeout(close, 0); });

    var x = document.createElement('button');
    x.type = 'button';
    x.className = 'signup-nudge-close';
    x.setAttribute('aria-label', 'Close');
    x.textContent = '×';
    x.addEventListener('click', close);

    bar.appendChild(text);
    bar.appendChild(link);
    bar.appendChild(x);
    document.body.appendChild(bar);
    document.addEventListener('keydown', onKey);
  }

  document.addEventListener('click', onClick);
  document.addEventListener('auxclick', onClick);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && opened) show();
  });
})();
