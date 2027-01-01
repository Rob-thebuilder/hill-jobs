// Automated phone checks from SPEC §12, run against dist/ in headless Chrome.
// Node 22+ built-ins only (http, zlib, child_process, global WebSocket).
// Usage: node scripts/build.mjs && node scripts/verify-page.mjs
//   CHROME=/path/to/chrome to override the browser location.
import http from 'node:http';
import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { LABELS, TRAINING_SECTIONS, TRAINING_GROUPS } from './build.mjs';
import { createRequire } from 'node:module';
import { launchChrome } from './lib/chrome.mjs';

// Get Trained: one <section> per path, one per training section, plus "More paths to Hill".
const TRAINED_SECTIONS = Object.keys(TRAINING_GROUPS).length + Object.keys(TRAINING_SECTIONS).length + 1;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// VERIFY_DIST=/path checks another build (e.g. one made with --site to preview the email signup).
const DIST = process.env.VERIFY_DIST ? path.resolve(process.env.VERIFY_DIST) : path.join(ROOT, 'dist');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- results ----------
let failures = 0;
function check(name, ok, detail = '') {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}

// ---------- oracle: expected results computed from the data, not the page ----------
const data = JSON.parse(await readFile(path.join(ROOT, 'data/employers.json'), 'utf8'));
const hill = data.employers.filter((e) => e.base === 'hill');
// Expected results use the shared search engine (unit-tested in test/search.test.mjs) over the
// search data embedded in the built page, so live USAJOBS titles are included.
const Search = createRequire(import.meta.url)('../assets/search.js');
const builtHtml = await readFile(path.join(DIST, 'index.html'), 'utf8').catch(() => '');
const embedded = builtHtml.match(/<script type="application\/json" id="search-data">([\s\S]*?)<\/script>/);
const searchIndex = embedded ? Search.createIndex(JSON.parse(embedded[1]).employers, JSON.parse(embedded[1]).synonyms) : null;
function expected({ q = '', type = '', cats = [] }) {
  const results = searchIndex ? Search.search(searchIndex, q).results : {};
  return hill.filter((e) => results[e.id] && (!type || e.type === type) && (!cats.length || e.categories.some((c) => cats.includes(c)))).length;
}
const nameOf = Object.fromEntries(hill.map((e) => [e.id, e.name]));

// ---------- static server (gzip, like GitHub Pages) ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(DIST, path.normalize(p));
    if (!file.startsWith(DIST)) throw new Error('outside dist');
    let body = await readFile(file);
    const ext = path.extname(file);
    const headers = { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': 'no-store' };
    if (ext !== '.png' && /gzip/.test(req.headers['accept-encoding'] || '')) {
      body = gzipSync(body);
      headers['content-encoding'] = 'gzip';
    }
    res.writeHead(200, headers).end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
// Google Analytics (gtag.js) is the one third party the pages may load.
const GA_HOSTS = ['www.googletagmanager.com', 'www.google-analytics.com', 'analytics.google.com'];
const GA_BLOCK = ['*googletagmanager.com*', '*google-analytics.com*', '*analytics.google.com*'];
const isGa = (u) => { try { const h = new URL(u).hostname; return GA_HOSTS.includes(h) || h.endsWith('.google-analytics.com'); } catch { return false; } };

// ---------- Chrome + CDP ----------
await stat(path.join(DIST, 'index.html')).catch(() => {
  console.error('dist/index.html missing: run node scripts/build.mjs first');
  process.exit(1);
});
const chrome = await launchChrome();
const { send, waitFor, listeners } = chrome;
async function cleanup() {
  await chrome.close();
  server.close();
}
const hardStop = setTimeout(async () => {
  console.error('FAIL  verify timed out after 300 s');
  await cleanup();
  process.exit(1);
}, 300_000);

/** Opens a fresh tab with the given emulation and returns helpers bound to it. */
const cspViolations = [];
const CSP_WATCH = `window.__cspViolations = [];
document.addEventListener('securitypolicyviolation', (e) => {
  window.__cspViolations.push(e.violatedDirective + ' blocked ' + (e.blockedURI || 'inline'));
});`;

async function openPage(url, { width = 390, height = 844, js = true, scheme = 'light', reducedMotion = false } = {}) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Network.enable');
  // Google Analytics is blocked in every check, so test runs never send fake visits to the real property.
  await s('Network.setBlockedURLs', { urls: GA_BLOCK });
  // Record any Content-Security-Policy violation from the first byte, so a too-strict policy is caught.
  await s('Page.addScriptToEvaluateOnNewDocument', { source: CSP_WATCH });
  const requests = [];
  const urlOf = new Map();
  let bytes = 0; // first-party only: the 100 KB budget covers the site's own files
  const onNet = (m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Network.requestWillBeSent') {
      requests.push(m.params.request.url);
      urlOf.set(m.params.requestId, m.params.request.url);
    }
    if (m.method === 'Network.loadingFinished' && (urlOf.get(m.params.requestId) || '').startsWith(ORIGIN)) bytes += m.params.encodedDataLength;
  };
  listeners.add(onNet);
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 3, mobile: true });
  await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await s('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-color-scheme', value: scheme },
      { name: 'prefers-reduced-motion', value: reducedMotion ? 'reduce' : 'no-preference' },
    ],
  });
  if (!js) await s('Emulation.setScriptExecutionDisabled', { value: true });
  const loaded = waitFor(sessionId, 'Page.loadEventFired');
  await s('Page.navigate', { url });
  await loaded;
  const evaluate = async (expression) => {
    const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`page error: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result.value;
  };
  return {
    evaluate,
    requests,
    get bytes() { return bytes; },
    type: async (text) => {
      await evaluate(`document.querySelector('#q').focus()`);
      await s('Input.insertText', { text });
      await sleep(250); // > 100 ms debounce
    },
    key: async (key) => {
      await s('Input.dispatchKeyEvent', { type: 'keyDown', key, code: key });
      await s('Input.dispatchKeyEvent', { type: 'keyUp', key, code: key });
    },
    nextLoad: () => waitFor(sessionId, 'Page.loadEventFired'),
    close: async () => {
      if (js) {
        const v = await evaluate('window.__cspViolations || []').catch(() => []);
        for (const x of v) cspViolations.push(`${url}: ${x}`);
      }
      listeners.delete(onNet);
      await send('Target.closeTarget', { targetId });
    },
  };
}

// Reads the page's filter state in one round trip.
const STATE = `(() => ({
  // Every card the filters let through, whether on screen now or behind "Show more" (checked separately).
  shown: [...document.querySelectorAll('#list > li')].filter(li => !li.hidden).length,
  hiddenButShown: [...document.querySelectorAll('#list > li')].filter(li => li.hidden && li.getClientRects().length > 0).length,
  count: document.querySelector('#count').textContent,
  empty: document.querySelector('#empty').getClientRects().length > 0,
  search: location.search,
  pressed: [...document.querySelectorAll('.chip[aria-pressed="true"]')].map(c => c.dataset.type ?? c.dataset.cat).filter(Boolean),
  allPressed: document.querySelector('.chip[data-type=""]').getAttribute('aria-pressed') === 'true',
  q: document.querySelector('#q').value,
}))()`;
const click = (sel) => `document.querySelector(${JSON.stringify(sel)}).click()`;
const nextPop = `new Promise(r => addEventListener('popstate', () => setTimeout(r, 30), { once: true }))`;

// Contrast of each visible text element against its effective background.
const CONTRAST = `(() => {
  const parse = (c) => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
  const blend = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const bgOf = (el) => {
    const layers = [];
    for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } }
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    for (const l of layers.reverse()) bg = blend(l, bg);
    return bg;
  };
  const sels = ['h1', '.eyebrow', '.tagline', '.stat', '.stat strong', '.search label', '.chip-label', '.chip', '.fm-btn', '.fm-label', '.fm-value', '.peek-label', '.peek-text', '.peek-text .nu-date', '.count', '.badge', '.vet-tag', '.card h2', '.desc', '.tags li', '.btn-jobs', '.link-secondary', '.open-jobs', '.open-jobs .checked', '.card-more-btn', '.foot-h', '.btn-contact', '.contact-toggle-text', '.site-footer p', '.recruiter', '.reset', '.empty p', '.btn-clear', '.search input', '.why', '.suggest', '.empty-usajobs a', '.tab', '.tab-n', '.nu-date', '.nu-title', '.nu-where', '.next-up-head h2', '.next-up-all', '.panel-intro h2', '.panel-intro p', '.group-n', '.note', '.kind', '.res-facts dt', '.res-facts dd', '.btn-outline', '.ev-mon', '.ev-day', '.ev-when', '.ev-repeats', '.ev-where', '.ev-host', '.ev-link', '.annual-timing', '.empty-note', '.more-cal a', '.fine-print', '.alert-title', '.signup-fine', '.signup-fine a', '.btn-signup', '.signup-title', '.signup-lead', '.signup-row input', '.more-ways h2', '.more-ways-lead', '.way-name', '.way-who', '.way-checked', '.empty-more a', '.page-hits-title', '.page-hits-list a', '.ph-kind', '.ph-context', '.page-hits-more', '.bb-label', '.bb-count', '.bb-title', '.bb-meta', '.bb-empty'];
  const out = [];
  for (const sel of sels) for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height || el.closest('[hidden]')) continue;
    const cs = getComputedStyle(el);
    const fg = blend(parse(cs.color), bgOf(el));
    const L1 = lum(fg), L2 = lum(bgOf(el));
    const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
    const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
    out.push({ sel, ratio: Math.round(ratio * 100) / 100, need, ok: ratio >= need });
  }
  return out;
})()`;

const H = `${ORIGIN}/`;
const total = hill.length;

try {
  // 1. No horizontal page scroll at phone widths, in default, all-chips and empty states.
  const allCats = Object.keys(LABELS.categories).join(',');
  for (const [w, h] of [[320, 640], [360, 740], [390, 844], [414, 896], [844, 390]]) {
    for (const [label, qs] of [['default', ''], ['all categories on', `?cat=${allCats}`], ['empty state', '?q=zzqqxx']]) {
      const p = await openPage(H + qs, { width: w, height: h });
      const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, iw: innerWidth, bw: document.body.scrollWidth })`);
      // Compare with the screen width set above: on mobile, innerWidth grows along with any overflow.
      check(`no sideways scroll ${w}×${h} (${label})`, r.sw <= w && r.bw <= w && r.iw === w, `scrollWidth ${r.sw}, innerWidth ${r.iw}, screen ${w}`);
      await p.close();
    }
  }

  // 2. Filter dropdowns on a phone: closed, the row fits; open, the list fits the screen with 44 px items.
  {
    const p = await openPage(H, { width: 390 });
    await p.evaluate(`document.querySelector('#cat-menu').open = true`);
    const r = await p.evaluate(`(() => { const items = [...document.querySelectorAll('#cat-menu .chip')].map(c => { const b = c.getBoundingClientRect(); return { h: Math.round(b.height), r: Math.round(b.right) }; }); return { n: items.length, small: items.filter(x => x.h < 44).length, out: items.filter(x => x.r > 390).length, sw: document.documentElement.scrollWidth, btn: Math.round(document.querySelector('#type-menu summary').getBoundingClientRect().height) }; })()`);
    check('filter dropdowns at 390 px: 44 px button and items, nothing off screen', r.n > 3 && r.small === 0 && r.out === 0 && r.sw <= 390 && r.btn >= 44, JSON.stringify(r));
    await p.close();
  }

  // 2b. Employer card "More" menu on a phone: opens on screen, 44 px items, Escape closes it.
  {
    const p = await openPage(H, { width: 390 });
    await p.evaluate(`document.querySelectorAll('#list .card-more summary')[1].scrollIntoView({ block: 'center' })`);
    await p.evaluate(`document.querySelectorAll('#list .card-more summary')[1].click()`);
    const r = await p.evaluate(`(() => { const m = document.querySelectorAll('#list .card-more')[1]; const items = [...m.querySelectorAll('.card-more-list a')].map(a => a.getBoundingClientRect()); const pb = m.querySelector('.card-more-panel').getBoundingClientRect(); return { open: m.open, n: items.length, small: items.filter(b => b.height < 44).length, inView: pb.left >= 0 && pb.right <= innerWidth && pb.top >= 0, sw: document.documentElement.scrollWidth }; })()`);
    await p.key('Escape');
    const closed = await p.evaluate(`!document.querySelectorAll('#list .card-more')[1].open`);
    check('card "More" menu at 390 px: on screen, 44 px items, Escape closes it', r.open && r.n >= 2 && r.small === 0 && r.inView && r.sw <= 390 && closed, JSON.stringify({ ...r, closed }));
    await p.close();
  }

  // 3. Without JavaScript: every employer and link is visible; JS-only controls are hidden.
  {
    const p = await openPage(H, { width: 390, js: false });
    const r = await p.evaluate(`(() => {
      const arts = [...document.querySelectorAll('ul.grid > li > article')];
      return {
        className: document.documentElement.className,
        articles: arts.length,
        visible: arts.filter(a => a.getBoundingClientRect().height > 0).length,
        links: arts.filter(a => { const l = a.querySelector('a.btn-jobs'); return l && /^https:\\/\\//.test(l.href) && l.getBoundingClientRect().height > 0; }).length,
        searchShown: getComputedStyle(document.querySelector('.search')).display !== 'none',
        filtersShown: getComputedStyle(document.querySelector('.filters')).display !== 'none',
        count: document.querySelector('#count').textContent,
      };
    })()`);
    check('no-JS: page stays in no-js mode', r.className === 'no-js', r.className);
    check(`no-JS: all ${total} employers visible`, r.articles === total && r.visible === total, `${r.visible}/${r.articles}`);
    check('no-JS: every card has a visible https "View jobs" link', r.links === total, `${r.links}/${total}`);
    check('no-JS: search box and chips hidden', !r.searchShown && !r.filtersShown);
    check('no-JS: count shows full total', r.count === `${total} employers`, r.count);
    const panels = await p.evaluate(`[...document.querySelectorAll('.panel')].map(s => s.id + ':' + (s.getClientRects().length > 0))`);
    check('no-JS: all three sections (employers, resume help, events) are visible', panels.join() === 'employers:true,resume-help:true,events:true', panels.join());
    const bb = await p.evaluate(`(() => ({ shown: [...document.querySelectorAll('#billboard .bb-slide')].filter((x) => x.getClientRects().length > 0 && getComputedStyle(x).visibility !== 'hidden').length, ctrl: document.querySelector('#billboard .bb-ctrl')?.getClientRects().length > 0, all: !!document.querySelector('#billboard .next-up-all')?.getClientRects().length }))()`);
    check('no-JS: the events billboard shows the next event and "All events", without the controls', bb.shown === 1 && !bb.ctrl && bb.all, JSON.stringify(bb));
    await p.close();
  }

  // 3b. Tabs: switch, URL, Back, keyboard, and links into the Events tab.
  {
    const TABSTATE = `(() => ({
      visible: [...document.querySelectorAll('.panel')].filter(s => s.getClientRects().length > 0).map(s => s.id).join(),
      selected: document.querySelector('.tab[aria-selected="true"]')?.dataset.tab,
      search: location.search,
      roles: document.querySelector('.tabs-row').getAttribute('role') + '/' + document.querySelector('.tab').getAttribute('role') + '/' + document.querySelector('.panel').getAttribute('role'),
    }))()`;
    const p = await openPage(H, { width: 390 });
    let t = await p.evaluate(TABSTATE);
    check('tabs: Employers is the default tab, with ARIA tab roles', t.visible === 'employers' && t.selected === 'employers' && t.roles === 'tablist/tab/tabpanel', JSON.stringify(t));
    // Phones show the same counts as desktop (Rob, Dec 22), and all three tabs still fit on one line.
    // Measured in Arial (Liberation Sans on Linux, which Chrome always installs): phones use San Francisco or
    // Roboto, which are as narrow or narrower, while a bare Linux machine falls back to the much wider DejaVu Sans.
    // The badges are also set to a three-digit employer count and two-digit resume and event counts, for headroom.
    for (const w of [320, 340, 375, 390, 1280]) {
      const tp = await openPage(H, { width: w });
      const r = await tp.evaluate(`(() => { document.documentElement.style.setProperty('--font', 'Arial, "Liberation Sans"');
        const ns = [...document.querySelectorAll('.tab-n')]; ['123', '17', '24'].forEach((v, i) => { if (ns[i]) ns[i].textContent = v; });
        const row = document.querySelector('.tabs-row'); return {
        shown: [...document.querySelectorAll('.tab-n')].filter(n => n.getClientRects().length && /^\\d+$/.test(n.textContent.trim())).length,
        fits: row.scrollWidth <= row.clientWidth, page: document.documentElement.scrollWidth <= innerWidth }; })()`);
      check(`tabs: the employer, resume and event counts show and all three tabs fit at ${w}px`, r.shown === 3 && r.fits && r.page, JSON.stringify(r));
      await tp.close();
    }
    await p.evaluate(click('#tab-resume'));
    t = await p.evaluate(TABSTATE);
    check('tabs: Resume help shows only its panel and goes in the URL', t.visible === 'resume-help' && t.selected === 'resume' && t.search === '?tab=resume', JSON.stringify(t));
    await p.evaluate(click('#tab-events'));
    t = await p.evaluate(TABSTATE);
    check('tabs: Events shows only its panel', t.visible === 'events' && t.search === '?tab=events', JSON.stringify(t));
    await p.evaluate(`(() => { const w = ${nextPop}; history.back(); return w; })()`);
    t = await p.evaluate(TABSTATE);
    const back1 = t.visible;
    await p.evaluate(`(() => { const w = ${nextPop}; history.back(); return w; })()`);
    t = await p.evaluate(TABSTATE);
    check('tabs: Back steps through the tabs you visited', back1 === 'resume-help' && t.visible === 'employers' && t.search === '', `${back1} → ${t.visible}`);
    await p.evaluate(`document.querySelector('#tab-employers').focus()`);
    await p.evaluate(`document.querySelector('#tab-employers').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))`);
    t = await p.evaluate(TABSTATE);
    const focused = await p.evaluate('document.activeElement.id');
    check('tabs: arrow keys move between tabs', t.selected === 'resume' && focused === 'tab-resume', `${t.selected}, focus ${focused}`);
    await p.evaluate(click('#tab-employers'));
    await p.evaluate(click('[data-tab-link="events"]'));
    t = await p.evaluate(TABSTATE);
    check('"All events" in the Upcoming strip opens the Events tab', t.visible === 'events', t.visible);
    await p.type('mechanic');
    t = await p.evaluate(TABSTATE);
    check('typing a search from another tab switches to Employers', t.visible === 'employers' && /q=mechanic/.test(t.search), JSON.stringify(t));
    await p.close();

    const e = await openPage(H + '?tab=events', { width: 390 });
    t = await e.evaluate(TABSTATE);
    check('a shared ?tab=events link opens the Events tab', t.visible === 'events', t.visible);
    const r = await e.evaluate(`({ upcoming: document.querySelectorAll('#events .event-card').length, annual: document.querySelectorAll('#events .annual-card').length, empty: !!document.querySelector('#events .empty-note'), more: document.querySelector('#events .ev-more a')?.getAttribute('href') })`);
    check('events tab lists upcoming events (or says none), then links to the yearly events on Job Fairs', (r.upcoming > 0 || r.empty) && r.annual === 0 && r.more === 'job-fairs/#annual', JSON.stringify(r));
    {
      // Job Fairs: yearly events fold into one closed bar; none repeats a dated card; links open the bar.
      const JF = `${ORIGIN}/job-fairs/`;
      const jf = await openPage(JF, { width: 390 });
      const norm = "t => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()";
      const st = await jf.evaluate(`(() => { const n = ${norm}; const dated = [...document.querySelectorAll('.event-card h3')].map(h => n(h.textContent)); const yearly = [...document.querySelectorAll('.annual-card h3')].map(h => n(h.textContent)); const d = document.querySelector('#annual > details'); return { open: d.open, shownCards: [...document.querySelectorAll('.annual-card')].filter(c => c.checkVisibility()).length, yearly: yearly.length, dupes: yearly.filter(t => dated.includes(t)), h: Math.round(d.querySelector('summary').getBoundingClientRect().height), sw: document.documentElement.scrollWidth }; })()`);
      await jf.evaluate(click('#annual summary'));
      const opened = await jf.evaluate(`[...document.querySelectorAll('.annual-card')].filter(c => c.checkVisibility()).length`);
      check('job fairs: yearly events are one closed bar, open on tap, and none repeats a dated event', !st.open && st.shownCards === 0 && st.yearly > 0 && st.dupes.length === 0 && st.h >= 44 && st.sw <= 390 && opened === st.yearly, JSON.stringify({ ...st, opened }));
      await jf.close();
      const an = await openPage(`${JF}#annual`, { width: 390 });
      const a1 = await an.evaluate(`document.querySelector('#annual > details').open`);
      await an.close();
      const one = await openPage(`${JF}#an-hill-hiring-event`, { width: 390 });
      const a2 = await one.evaluate(`(() => { const el = document.getElementById('an-hill-hiring-event'); const b = el.getBoundingClientRect(); return { vis: el.checkVisibility(), top: Math.round(b.top), inView: b.top >= -2 && b.top < innerHeight }; })()`);
      await one.close();
      check('job fairs: the Events tab link (#annual) and a yearly-event link open the bar', a1 && a2.vis && a2.inView, JSON.stringify({ a1, a2 }));
    }
    await e.close();
    {
      // Resume Help: three closed bars with counts; tapping one opens its cards.
      const rp = await openPage(H + '?tab=resume', { width: 390 });
      const before = await rp.evaluate(`({ bars: [...document.querySelectorAll('#resume-help .res-group > details')].map(d => d.open), cards: [...document.querySelectorAll('#resume-help .res-card')].filter(c => c.checkVisibility()).length, h: Math.round(document.querySelector('#resume-help .guide-bar').getBoundingClientRect().height), sw: document.documentElement.scrollWidth })`);
      await rp.evaluate(click('#resume-builders .guide-bar'));
      const after = await rp.evaluate(`[...document.querySelectorAll('#resume-help .res-card')].filter(c => c.checkVisibility()).length`);
      check('resume help: groups are closed bars that open on tap', before.bars.length === 3 && before.bars.every((o) => !o) && before.cards === 0 && before.h >= 44 && before.sw <= 390 && after > 0, JSON.stringify({ before, after }));
      await rp.close();
    }
    const h = await openPage(H + '#resume-help', { width: 390 });
    t = await h.evaluate(TABSTATE);
    check('an old #resume-help link opens the Resume help tab', t.visible === 'resume-help', t.visible);
    await h.close();
  }

  // 4. Search + chips combine with AND; empty state; Clear filters.
  {
    const p = await openPage(H, { width: 390 });
    let s = await p.evaluate(STATE);
    check('initial view shows everything ("All" type pressed)', s.shown === total && s.count === `${total} employers` && s.pressed.join() === '' && s.allPressed, JSON.stringify(s));

    await p.type('Boeing');
    s = await p.evaluate(STATE);
    check('search "Boeing"', s.shown === expected({ q: 'Boeing' }) && s.shown >= 1, `${s.shown} shown, expected ${expected({ q: 'Boeing' })}`);
    check('URL holds the search term', s.search === '?q=Boeing', s.search);

    await p.evaluate(click('.chip[data-cat="engineering"]'));
    s = await p.evaluate(STATE);
    const e1 = expected({ q: 'Boeing', cats: ['engineering'] });
    check('search "Boeing" + Engineering', s.shown === e1 && s.search === '?q=Boeing&cat=engineering', `${s.shown} shown (expected ${e1}), ${s.search}`);

    await p.evaluate(click('.chip[data-cat="engineering"]'));
    await p.evaluate(click('.chip[data-cat="base-services"]'));
    s = await p.evaluate(STATE);
    const e2 = expected({ q: 'Boeing', cats: ['base-services'] });
    check('search "Boeing" + Base services hides Boeing → empty state', s.shown === 0 && e2 === 0 && s.empty && s.count === '0 employers', JSON.stringify(s));

    await p.evaluate(click('#clear'));
    s = await p.evaluate(STATE);
    const focused = await p.evaluate(`document.activeElement.id`);
    check('Clear filters resets everything', s.shown === total && s.q === '' && s.search === '' && s.pressed.join() === '' && !s.empty && focused === 'q', JSON.stringify(s));

    await p.type('bôeing');
    s = await p.evaluate(STATE);
    check('accents ignored ("bôeing" finds Boeing)', s.shown === expected({ q: 'boeing' }) && s.shown >= 1, `${s.shown} shown`);
    await p.evaluate(click('#reset'));

    await p.type('SENTINEL icbm');
    s = await p.evaluate(STATE);
    check('case-insensitive multi-word search ("SENTINEL icbm")', s.shown === expected({ q: 'sentinel icbm' }) && s.shown >= 1, `${s.shown} shown, expected ${expected({ q: 'sentinel icbm' })}`);
    await p.evaluate(click('#reset'));

    await p.evaluate(click('.chip[data-type="federal"]'));
    s = await p.evaluate(STATE);
    check('type chip "Federal civilian"', s.shown === expected({ type: 'federal' }) && s.pressed.join() === 'federal', `${s.shown} shown, expected ${expected({ type: 'federal' })}`);

    await p.evaluate(click('.chip[data-cat="trades-maintenance"]'));
    await p.evaluate(click('.chip[data-cat="software-it"]'));
    s = await p.evaluate(STATE);
    const e3 = expected({ type: 'federal', cats: ['trades-maintenance', 'software-it'] });
    check('type AND any-of categories', s.shown === e3, `${s.shown} shown, expected ${e3}`);

    // 5. Live region text changes with each filter change.
    const live = await p.evaluate(`(() => { const c = document.querySelector('#count'); return c.getAttribute('aria-live') + '|' + c.getAttribute('role'); })()`);
    check('result count is an aria-live="polite" status region', live === 'polite|status', live);
    check('result count text matches results', s.count === `${e3} employer${e3 === 1 ? '' : 's'}`, s.count);

    // 6. Back button restores each previous view.
    const before = [];
    await p.evaluate(click('#reset'));
    before.push(await p.evaluate(STATE)); // clean
    await p.evaluate(click('.chip[data-type="prime"]'));
    before.push(await p.evaluate(STATE));
    await p.evaluate(click('.chip[data-cat="engineering"]'));
    before.push(await p.evaluate(STATE));
    await p.evaluate(click('.chip[data-cat="software-it"]'));
    let ok = true;
    const trail = [];
    for (let i = before.length - 1; i >= 0; i--) {
      await p.evaluate(`(() => { const w = ${nextPop}; history.back(); return w; })()`);
      const now = await p.evaluate(STATE);
      trail.push(now.search || '(none)');
      if (now.search !== before[i].search || now.shown !== before[i].shown || now.pressed.join() !== before[i].pressed.join()) ok = false;
    }
    check('Back button restores each previous filter view', ok, trail.join(' → '));

    await p.close();
  }

  // One history entry per typing burst, not per letter; Back then undoes the whole word.
  {
    const p = await openPage(H, { width: 390 });
    const len0 = await p.evaluate('history.length');
    await p.type('l');
    await p.type('o');
    await p.type('g');
    const len1 = await p.evaluate('history.length');
    check('typing a word adds one history entry, not one per letter', len1 - len0 === 1, `history grew by ${len1 - len0}`);
    await p.evaluate(`(() => { const w = ${nextPop}; history.back(); return w; })()`);
    const s = await p.evaluate(STATE);
    check('Back after typing restores the unfiltered view', s.search === '' && s.q === '' && s.shown === total, JSON.stringify(s));
    await p.close();
  }

  // 6b. The five example searches from SPEC §5, typed into the real page.
  {
    const p = await openPage(H, { width: 390 });
    for (const q of ['painter', 'coater', 'LO', 'networking', 'admin']) {
      await p.evaluate(click('#reset'));
      await p.evaluate(`(() => { const i = document.querySelector('#q'); i.value = ''; })()`);
      await p.type(q);
      const r = await p.evaluate(`[...document.querySelectorAll('#list > li')].filter(li => !li.hidden).map(li => ({ id: li.querySelector('.card').dataset.id, why: li.querySelector('.why').hidden ? '' : li.querySelector('.why').textContent }))`);
      const want = expected({ q });
      check(`example search "${q}" finds ${want} employer(s), each with a "Matches:" line`,
        r.length === want && want >= 1 && r.every((x) => x.why.startsWith('Matches: ')),
        r.map((x) => `${nameOf[x.id]} — ${x.why || '(no reason shown)'}`).join('; '));
    }
    await p.evaluate(click('#reset'));
    const whyHidden = await p.evaluate(`[...document.querySelectorAll('.why')].every(w => w.hidden)`);
    check('no "Matches:" lines when the search is empty', whyHidden);
    const anyHiddenVisible = await p.evaluate(`[...document.querySelectorAll('[hidden]')].filter(el => el.getClientRects().length > 0).map(el => el.id || el.className)`);
    check('elements marked hidden are really hidden on screen', anyHiddenVisible.length === 0, anyHiddenVisible.join(', '));
    await p.close();
  }

  // 6c. A search with no results shows a helpful empty state.
  {
    const p = await openPage(H + '?q=zzqqxx', { width: 390 });
    const r = await p.evaluate(`({
      title: document.querySelector('#empty-title').textContent,
      suggestions: [...document.querySelectorAll('.suggest')].map(b => b.textContent),
      usajobsShown: !document.querySelector('#empty-usajobs').hidden,
      usajobs: document.querySelector('#usajobs-link').href,
      emptyShown: !document.querySelector('#empty').hidden,
    })`);
    const u = new URL(r.usajobs);
    check('empty state names the search and offers suggestions', r.emptyShown && r.title === 'No Employers List “zzqqxx” Yet' && r.suggestions.length >= 3, `${r.title} | ${r.suggestions.join(', ')}`);
    check('empty state links to the same search on USAJOBS at Hill', r.usajobsShown && u.hostname === 'www.usajobs.gov' && u.searchParams.get('k') === 'zzqqxx' && u.searchParams.get('l') === 'Hill AFB, Utah', r.usajobs);
    await p.evaluate(click('.suggest[data-q="mechanic"]'));
    const s = await p.evaluate(STATE);
    check('tapping a suggestion runs that search', s.q === 'mechanic' && s.shown === expected({ q: 'mechanic' }) && s.shown > 0 && s.search === '?q=mechanic', JSON.stringify(s));
    await p.close();

    // Live job titles change which employers match "painter", so pick a chip that hides them all
    // at test time instead of hard-coding one.
    const without = expected({ q: 'painter' });
    const allCats = [...new Set(hill.flatMap((e) => e.categories))];
    const hiding = [...['prime', 'subcontractor', 'federal', 'services'].map((type) => ({ type, cats: [] })), ...allCats.map((c) => ({ type: '', cats: [c] }))]
      .find((f) => expected({ q: 'painter', ...f }) === 0);
    if (!hiding) {
      check('empty state says when the chips are hiding matches', true, 'skipped: every chip shows a "painter" match in this build');
    } else {
      const qs = hiding.type ? `type=${hiding.type}` : `cat=${hiding.cats[0]}`;
      const f = await openPage(H + `?q=painter&${qs}`, { width: 390 });
      const msg = await f.evaluate(`(() => { const e = document.querySelector('#empty-filtered'); return e.hidden ? '' : e.textContent; })()`);
      check('empty state says when the chips are hiding matches', without > 0 && msg.includes(`${without} employer`), `${qs}: ${msg || '(nothing shown)'}`);
      await f.close();
    }
  }

  // 6d. "More ways to find Hill jobs": only on the Employers tab; the empty-state link jumps to it.
  {
    const p = await openPage(H + '?q=zzqqxx', { width: 390 });
    const has = await p.evaluate(`!!document.querySelector('#more-ways')`);
    if (!has) {
      check('"More ways to find Hill jobs" section (no programs listed yet, skipped)', true);
    } else {
      const vis = `document.querySelector('#more-ways').getClientRects().length > 0`;
      check('"More ways" section shows on the Employers tab', await p.evaluate(vis));
      await p.evaluate(click('.empty-more a'));
      await sleep(1000); // smooth scroll; the taller hero (Start here row) makes the trip longer
      const r = await p.evaluate(`(() => { const b = document.querySelector('#more-ways').getBoundingClientRect(); return { top: Math.round(b.top), third: Math.round(innerHeight / 3), focus: document.activeElement.id }; })()`);
      // The section should land near the top of the screen (exact spot varies with smooth scrolling and the sticky tabs).
      check('"More ways ↓" in the empty state jumps to the section', r.top >= 0 && r.top <= r.third && r.focus === 'more-ways', JSON.stringify(r));
      await p.evaluate(click('#tab-events'));
      check('"More ways" section is hidden on other tabs', !(await p.evaluate(vis)));
      await p.evaluate(click('.foot-nav a[href="#more-ways"]'));
      await sleep(400);
      const t = await p.evaluate(`({ tab: document.querySelector('.tab[aria-selected="true"]').dataset.tab, shown: ${vis}, open: document.querySelector('#more-ways').open })`);
      check('footer "More ways" link opens the Employers tab and the More ways bar', t.tab === 'employers' && t.shown && t.open, JSON.stringify(t));
    }
    await p.close();
  }

  // 7. Shared filtered URLs open in the same view.
  for (const [qs, want, pressed] of [
    ['?cat=trades-maintenance', expected({ cats: ['trades-maintenance'] }), 'trades-maintenance'],
    ['?q=boeing&type=prime&cat=engineering', expected({ q: 'boeing', type: 'prime', cats: ['engineering'] }), 'prime,engineering'],
    ['?cat=engineering&cat=base-services', expected({ cats: ['engineering', 'base-services'] }), 'engineering,base-services'],
    ['?type=bogus&cat=nope', total, ''],
  ]) {
    const p = await openPage(H + qs, { width: 390 });
    const s = await p.evaluate(STATE);
    const sorted = (x) => x.split(',').sort().join();
    check(`shared URL ${qs}`, s.shown === want && sorted(s.pressed.join()) === sorted(pressed), `${s.shown} shown (expected ${want}), pressed [${s.pressed}]`);
    await p.close();
  }

  // 7f. Footer at 1280 px: signup and disclaimer on the left, link groups on the right, © line across the bottom.
  {
    const p = await openPage(H, { width: 1280, height: 900 });
    const r = await p.evaluate(`(() => { const main = document.querySelector('.site-footer .foot-main').getBoundingClientRect(); const nav = document.querySelector('.site-footer .foot-nav').getBoundingClientRect(); const base = document.querySelector('.site-footer .foot-base'); const bb = base.getBoundingClientRect(); const fine = document.querySelector('.site-footer .signup-fine'); const lh = parseFloat(getComputedStyle(fine).lineHeight) || 20; return { side: nav.left > main.right, top: Math.abs(nav.top - main.top) < 40, base: base.textContent.trim(), under: bb.top >= Math.max(main.bottom, nav.bottom), fineLines: Math.round(fine.getBoundingClientRect().height / lh), sw: document.documentElement.scrollWidth }; })()`);
    check('footer at 1280 px: links beside the signup, "© year Work At Hill" across the bottom, fine print not spread out', r.side && r.top && /^© 20\d\d Work At Hill$/.test(r.base) && r.under && r.fineLines <= 3 && r.sw <= 1280, JSON.stringify(r));
    await p.close();
  }

  // 8. Tap targets ≥ 44×44 and search input ≥ 16 px (no zoom on iOS focus).
  {
    const p = await openPage(H, { width: 390 });
    const r = await p.evaluate(`(() => {
      const small = [...document.querySelectorAll('a, button, input')]
        .filter(el => !el.classList.contains('skip') && !el.closest('[hidden]'))
        .map(el => { const b = el.getBoundingClientRect(); return { el: (el.className || el.tagName) + ': ' + el.textContent.trim().slice(0, 30), w: Math.round(b.width), h: Math.round(b.height) }; })
        .filter(x => x.w > 0 && (x.w < 44 || x.h < 44));
      return { small, inputFont: parseFloat(getComputedStyle(document.querySelector('#q')).fontSize) };
    })()`);
    check('all tap targets are at least 44×44 px', r.small.length === 0, r.small.slice(0, 5).map((x) => `${x.el} ${x.w}×${x.h}`).join('; '));
    check('search input font-size ≥ 16 px', r.inputFont >= 16, `${r.inputFont}px`);
    await p.close();
  }

  // 9. Contrast in both themes (with a pressed chip and the empty state rendered too).
  for (const scheme of ['light', 'dark']) {
    for (const qs of ['?cat=engineering', '?q=zzqqxx', '?q=resume', '?tab=resume', '?tab=events']) {
      const p = await openPage(H + qs, { width: 390, scheme });
      const res = await p.evaluate(CONTRAST);
      const bad = res.filter((x) => !x.ok);
      const worst = res.reduce((a, b) => (b.ratio / b.need < a.ratio / a.need ? b : a), res[0]);
      check(`contrast WCAG AA, ${scheme} theme (${qs})`, bad.length === 0 && res.length > 5,
        bad.length ? [...new Map(bad.map((b) => [b.sel, b])).values()].map((b) => `${b.sel} ${b.ratio}:1 < ${b.need}`).join('; ') : `${res.length} elements, lowest ${worst.sel} ${worst.ratio}:1`);
      await p.close();
    }
  }
  {
    const p = await openPage(H, { width: 390, scheme: 'dark' });
    const bg = await p.evaluate(`getComputedStyle(document.body).backgroundColor`);
    check('dark mode applies the dark theme', bg === 'rgb(8, 17, 31)', bg);
    await p.close();
  }

  // 9b. Runway jet: starts just past the left bars, stops just before the right bars, and moves with the dashes.
  for (const width of [320, 390, 1280]) {
    const p = await openPage(H, { width });
    const at = (t) => p.evaluate(`(() => {
      const an = document.getAnimations().filter(a => a.animationName === 'roll' || a.animationName === 'taxi');
      an.forEach(a => { a.pause(); a.currentTime = ${t}; });
      const keys = [...document.querySelectorAll('.runway-keys rect')].map(r => r.getBoundingClientRect());
      const j = document.querySelector('.runway-jet').getBoundingClientRect();
      return { n: an.length, jetL: j.left, jetR: j.right, leftEnd: keys[3].right, rightStart: keys[4].left, bg: parseFloat(getComputedStyle(document.querySelector('.runway .centerline')).backgroundPositionX) };
    })()`);
    const a = await at(0);
    const m = await at(1800);
    const z = await at(5000);
    const r = { n: a.n, start: Math.round(a.jetL - a.leftEnd), stop: Math.round(z.rightStart - z.jetR), jetMoved: Math.round(m.jetL - a.jetL), dashesMoved: Math.round(m.bg - a.bg) };
    check(`runway jet at ${width}px: rolls from the left bars to just before the right bars, with the dashes`, r.n === 2 && r.start > 0 && r.start < 16 && r.stop > 0 && r.stop < 16 && Math.abs(r.jetMoved - r.dashesMoved) <= 1 && r.jetMoved > 0, JSON.stringify(r));
    await p.close();
  }

  // 9c. "Show more": 12 cards to start, 12 more per click, back to 12 on a new search; no sideways scroll.
  {
    const p = await openPage(H, { width: 390 });
    const look = `(() => { const lis = [...document.querySelectorAll('#list > li')]; const b = document.getElementById('show-more'); return { onScreen: lis.filter(li => li.getClientRects().length > 0).length, matched: lis.filter(li => !li.hidden).length, btn: b.hidden ? '' : b.textContent, h: Math.round(b.getBoundingClientRect().height), countShown: document.getElementById('count').getClientRects().length > 0 && !document.getElementById('count').classList.contains('sr-only') }; })()`;
    const a = await p.evaluate(look);
    await p.evaluate(click('#show-more'));
    const b = await p.evaluate(look);
    await p.type('engineer');
    const c = await p.evaluate(look);
    const sw = await p.evaluate('document.documentElement.scrollWidth');
    const total = hill.length;
    check('home "Show more": 12 cards, then 24, and a new search starts over at 12 (all employers still searched)',
      a.onScreen === Math.min(12, total) && a.matched === total && /^Show 12 More \(\d+ Left\)$/.test(a.btn) && a.h >= 44 && !a.countShown
      && b.onScreen === Math.min(24, total) && c.onScreen === Math.min(12, c.matched) && c.countShown && sw <= 390,
      JSON.stringify({ a, b, c, sw }));
    await p.close();
  }

  // 7g. Page titles and subtitles: no single word alone on the last line (text-wrap: balance).
  {
    const LONE = `(() => [...document.querySelectorAll('.hero h1, .tagline')].map((el) => {
      const words = []; const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n; (n = walk.nextNode());) { if (n.parentElement.closest('.sr-only')) continue; for (const m of n.data.matchAll(/\\S+/g)) { const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length); const b = r.getClientRects()[0]; if (b) words.push({ w: m[0], top: Math.round(b.top) }); } }
      const tops = [...new Set(words.map((x) => x.top))];
      const last = words.filter((x) => x.top === tops[tops.length - 1]);
      return { t: el.textContent.trim().slice(0, 40), lines: tops.length, lone: tops.length > 1 && last.length === 1 ? last[0].w : '' };
    }).filter((x) => x.lone))()`;
    const bad = [];
    for (const path of ['how-hiring-works/', 'start/veteran/', 'job-fairs/', 'volunteer/', 'about/', 'building/', 'news/', 'jobs/', 'employers/']) {
      for (const width of [390, 1280]) {
        const p = await openPage(`${ORIGIN}/${path}`, { width });
        for (const x of await p.evaluate(LONE)) bad.push(`${path} @${width}: "${x.t}" ends "${x.lone}"`);
        await p.close();
      }
    }
    check('page titles and subtitles never leave one word alone on the last line (8 pages, 390 and 1280 px)', bad.length === 0, bad.slice(0, 4).join('; '));
  }

  // 9b. Volunteer page: fits 320 px, Free and Paid labels, 44 px buttons, footer link from home.
  {
    const p = await openPage(`${ORIGIN}/volunteer/`, { width: 320, height: 640 });
    const r = await p.evaluate(`({ cards: document.querySelectorAll('.vol-card').length, paid: document.querySelectorAll('.vol-card .badge-paid').length, free: document.querySelectorAll('.vol-card .badge-free').length, sw: document.documentElement.scrollWidth, small: [...document.querySelectorAll('.vol-card .card-actions a')].map((a) => a.getBoundingClientRect()).filter((b) => b.height < 44 || b.width < 44).length, out: [...document.querySelectorAll('.vol-card a')].filter((a) => !/^https:\\/\\//.test(a.href) || a.target !== '_blank').length })`);
    check('volunteer page: cards with Free and Paid labels, https links in a new tab, 44 px buttons, fits 320 px', r.cards >= 5 && r.paid >= 1 && r.free >= 3 && r.sw <= 320 && !r.small && !r.out, JSON.stringify(r));
    await p.close();
    const h = await openPage(H, { width: 390 });
    const link = await h.evaluate(`!!document.querySelector('.foot-nav a[href="./volunteer/"]')`);
    check('home footer links to the volunteer page', link, String(link));
    await h.close();
  }

  // 10. Reduced motion: no animations.
  {
    const p = await openPage(H, { width: 390 });
    const n = await p.evaluate('document.getAnimations().length');
    await p.close();
    const q = await openPage(H, { width: 390, reducedMotion: true });
    const m = await q.evaluate('document.getAnimations().length');
    check('prefers-reduced-motion stops the runway animation', n > 0 && m === 0, `${n} animation(s) normally, ${m} with reduced motion`);
    await q.close();
  }

  // 11. Network: no third parties except Google Analytics (blocked here); the site's own files under 100 KB.
  {
    const p = await openPage(H, { width: 390 });
    await sleep(300);
    const third = p.requests.filter((u) => !u.startsWith(ORIGIN) && !u.startsWith('data:'));
    const other = third.filter((u) => !isGa(u));
    check('no third-party requests except Google Analytics', other.length === 0, other.join(', ') || `${p.requests.length - third.length} same-origin, ${third.length} Google Analytics (blocked in tests)`);
    const own = p.requests.filter((u) => u.startsWith(ORIGIN)).length;
    const kb = p.bytes / 1024;
    check('site\'s own files transfer under 100 KB (Google Analytics not counted)', kb < 100, `${kb.toFixed(1)} KB over ${own} same-origin requests`);
    // Only charset, CSP and referrer <meta> tags may come before the GA tag.
    const tag = await p.evaluate(`(() => { let h = document.head.firstElementChild; while (h && h.tagName === 'META') h = h.nextElementSibling; return h && h.tagName === 'SCRIPT' ? h.src : ''; })()`);
    const gaId = JSON.parse(await readFile(path.join(ROOT, 'data/site.json'), 'utf8')).analyticsId;
    if (gaId) check('GA4 tag is the first script in <head> (after the charset and security meta tags)', tag === `https://www.googletagmanager.com/gtag/js?id=${gaId}`, tag || '(no tag)');
    else check('no GA4 tag when analyticsId is null', !tag.includes('googletagmanager'), tag || '(no tag)');
    const missing = await p.evaluate(`Promise.all([...document.querySelectorAll('link[rel~=icon], link[rel=apple-touch-icon], link[rel=stylesheet]')].map(l => fetch(l.href).then(r => r.ok ? null : l.getAttribute('href'))))`);
    check('linked css/icons all load', missing.every((x) => !x), missing.filter(Boolean).join(', '));
    await p.close();
  }

  // 11a-2. How hiring works: a link from another page to a section opens that bar and lands on it.
  {
    const p = await openPage(`${ORIGIN}/how-hiring-works/#scams`, { width: 390 });
    await sleep(300);
    const r = await p.evaluate(`(() => { const s = document.getElementById('scams'); const d = s.querySelector('details'); return { open: d.open, others: document.querySelectorAll('details.guide-sec[open]').length, top: Math.round(s.getBoundingClientRect().top), bodyShown: d.querySelector('.guide-body').checkVisibility() }; })()`);
    check('how hiring works: a #scams link opens that section and scrolls to it', r.open && r.others === 1 && r.bodyShown && r.top >= -2 && r.top < 200, JSON.stringify(r));
    await p.close();
  }

  // 11a-3. Get Trained and Career moves: every section starts as a closed bar, and a link to one opens it.
  for (const [path, hash] of [['get-trained/', 'apprenticeships'], ['career-moves/', 'contract-changes']]) {
    const p = await openPage(`${ORIGIN}/${path}#${hash}`, { width: 390 });
    await sleep(300);
    const r = await p.evaluate(`(() => { const bars = [...document.querySelectorAll('main section > details.guide-sec')]; return { bars: bars.length, open: bars.filter(d => d.open).map(d => d.parentElement.id), top: Math.round(document.getElementById('${hash}').getBoundingClientRect().top), sw: document.documentElement.scrollWidth }; })()`);
    check(`${path}: sections are closed bars, and #${hash} opens just that one`, r.bars >= 4 && r.open.join() === hash && r.top >= -2 && r.top < 200 && r.sw <= 390, JSON.stringify(r));
    await p.close();
  }

  // 11a-3b. Buttons read in Title Case ("Sign Up Free", "View Jobs", "Show 12 More (67 Left)"); short joining words stay lowercase.
  {
    const SEL = '.btn-jobs, .btn-signup, .btn-share, .btn-more, .btn-outline, .btn-clear, .btn-save-search, .btn-contact, .menu-btn, .fm-btn .fm-label, .peek-label, [role=tab], .rc-btn, button.reset, .card-more-btn, .chip, h1, h2, h3, h4, .crumbs a, .crumbs span, .menu-list a, .menu-head, .foot-nav a, .foot-h, .start-other a, .start-list > li > a, .nu-title, .empty-title, .path-title, .way-name, .emp-browse-label, .job-tags-label, .jt-label, .signup-card-head';
    const bad = [];
    for (const rel of ['', 'employers/', `employers/${hill[0].id}/`, 'jobs/', 'jobs/admin-hr/', 'programs/f-35/', 'openings/', 'future-jobs/', 'cleared/', 'job-fairs/', 'volunteer/', 'news/', 'building/', 'how-hiring-works/', 'career-moves/', 'start/veteran/', 'start/trades/', 'about/', 'privacy/', 'resume-check/', 'get-trained/', 'saved/']) {
      const p = await openPage(`${ORIGIN}/${rel}`, { width: 1280 });
      const found = await p.evaluate(`(() => {
        const small = new Set(['a', 'an', 'and', 'but', 'or', 'nor', 'to', 'of', 'vs']); // Rob's rule: "Leaving The Military, or a Veteran"
        const out = [];
        for (const el of document.querySelectorAll('${SEL}')) {
          const c = el.cloneNode(true);
          c.querySelectorAll('.sr-only, svg, .chip-n, .group-n, .fm-value, [aria-hidden="true"]').forEach((x) => x.remove());
          const text = c.textContent.replace(/\\s+/g, ' ').replace(/[→↓]/g, '').replace(/Work At Hill/g, 'WorkAtHill').trim(); // the brand keeps its capital A
          if (!text) continue;
          const words = text.split(' ').filter((w) => /[A-Za-z]/.test(w));
          const ok = words.every((w, i) => {
            const bare = w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, '');
            if (i > 0 && i < words.length - 1 && small.has(bare.toLowerCase())) return bare === bare.toLowerCase();
            return /^[^a-z]/.test(bare);
          });
          // A title doesn't end with a period (abbreviations like "Inc." are fine).
          const period = !el.matches('.btn-jobs, .btn-signup, .btn-share, .btn-more, .chip') && /(^|\\s)[A-Za-z][a-z]{2,}[a-z0-9)]*\\.$/.test(text);
          if (!ok || period) out.push(text);
        }
        return [...new Set(out)];
      })()`);
      for (const t of found) bad.push(`/${rel}: "${t}"`);
      await p.close();
    }
    check('buttons, titles, menus, breadcrumbs and footer links read in Title Case on every main page', bad.length === 0, bad.slice(0, 12).join('; '));
  }

  // 11a-3e. The employer type in an employer page's navy header is readable (AA, 4.5:1) in both themes.
  {
    const bad = [];
    for (const scheme of ['light', 'dark']) {
      const p = await openPage(`${ORIGIN}/employers/${hill[0].id}/`, { width: 390, scheme });
      const r = await p.evaluate(`(() => {
        const rgb = (c) => c.match(/[\\d.]+/g).slice(0, 3).map(Number);
        const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const el = document.querySelector('.hero .badge');
        const fg = rgb(getComputedStyle(el).color);
        const bg = [18, 48, 90]; // --navy-2 (#12305a), the lightest navy behind the badge
        const a = lum(fg), b = lum(bg);
        return { text: el.textContent.trim(), ratio: Math.round(((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)) * 10) / 10 };
      })()`);
      if (r.ratio < 4.5) bad.push(`${scheme}: ${JSON.stringify(r)}`);
      await p.close();
    }
    check('employer page header: the employer type is readable (4.5:1) in light and dark', bad.length === 0, bad.join('; '));
  }

  // 11a-3h. A search that finds nothing is reported to Google Analytics once (words only; never an
  // email address or a long number), so missing jobs and words can be added.
  {
    const stub = `window.__ev = []; window.gtag = (...a) => window.__ev.push(a);`;
    const h = await openPage(`${ORIGIN}/`, { width: 390 });
    await h.evaluate(stub);
    await h.type('zqxwv');
    await sleep(300);
    await h.evaluate(`document.querySelector('#q').blur()`);
    await sleep(100);
    const home = await h.evaluate(`JSON.stringify(window.__ev)`);
    await h.evaluate(`(() => { const i = document.querySelector('#q'); i.focus(); i.value = 'me@example.com'; i.dispatchEvent(new Event('input')); })()`);
    await sleep(300);
    await h.evaluate(`document.querySelector('#q').blur()`);
    await sleep(100);
    const home2 = await h.evaluate(`JSON.stringify(window.__ev)`);
    await h.close();
    const o = await openPage(`${ORIGIN}/openings/`, { width: 390 });
    await o.evaluate(stub);
    await o.evaluate(`(() => { const i = document.querySelector('#oq'); i.value = 'zqxwv'; i.dispatchEvent(new Event('input')); })()`);
    await sleep(1900);
    const op = await o.evaluate(`JSON.stringify(window.__ev)`);
    const hasList = await o.evaluate(`!!document.querySelector('#olist > li')`); // a build with no openings has no list
    await o.close();
    const want = (page) => JSON.stringify([['event', 'search_no_results', { search_term: 'zqxwv', page }]]);
    check('a search with no results is reported once with its words, never an email address', home === want('home') && home2 === home && op === (hasList ? want('openings') : '[]'), JSON.stringify({ home, home2, op, hasList }));
  }

  // 11a-3d. Headlines are normal case, not ALL CAPS, and none runs off a phone screen.
  {
    const bad = [];
    for (const rel of ['', 'employers/', 'programs/f-35/', 'jobs/', 'job-fairs/', 'get-trained/', 'news/', 'start/veteran/']) {
      const p = await openPage(`${ORIGIN}/${rel}`, { width: 375 });
      const r = await p.evaluate(`(() => { const h = document.querySelector('h1'); return { tt: getComputedStyle(h).textTransform, over: h.scrollWidth > h.clientWidth + 1, sw: document.documentElement.scrollWidth }; })()`);
      if (r.tt !== 'none' || r.over || r.sw > 375) bad.push(`/${rel} ${JSON.stringify(r)}`);
      await p.close();
    }
    check('headlines are normal case and fit a 375 px phone', bad.length === 0, bad.join('; '));
  }

  // 11a-3c. About: "Link to Work At Hill" is one closed bar; a link to #link-to-us opens it with the copy buttons.
  {
    const ab = await openPage(`${ORIGIN}/about/`, { width: 390 });
    const a = await ab.evaluate(`(() => { const d = document.querySelector('#link-to-us > details'); return { open: d.open, blurb: document.getElementById('blurb').checkVisibility(), h: Math.round(d.querySelector('summary').getBoundingClientRect().height), after: !!document.querySelector('#link-to-us > details + p a[href="../#contact-form"]') }; })()`);
    await ab.close();
    const ab2 = await openPage(`${ORIGIN}/about/#link-to-us`, { width: 390 });
    const b = await ab2.evaluate(`({ open: document.querySelector('#link-to-us > details').open, blurb: document.getElementById('blurb').checkVisibility(), copy: [...document.querySelectorAll('[data-copy]')].filter(x => x.checkVisibility()).length })`);
    await ab2.close();
    check('about: "Link to Work At Hill" starts closed; #link-to-us opens it with both copy buttons', !a.open && !a.blurb && a.h >= 44 && a.after && b.open && b.blurb && b.copy === 2, JSON.stringify({ a, b }));
  }

  // 11a-3f. Openings: every filter button fits on a 375 px phone, none cut off at the edge.
  {
    const p = await openPage(`${ORIGIN}/openings/`, { width: 375 });
    const r = await p.evaluate(`(() => { const row = document.querySelector('.chip-row'); const out = [...row.querySelectorAll('button')].filter(b => b.checkVisibility()).map(b => ({ t: b.textContent.trim(), r: Math.round(b.getBoundingClientRect().right) })); return { cut: out.filter(b => b.r > innerWidth), sw: row.scrollWidth, cw: row.clientWidth, n: out.length }; })()`);
    await p.close();
    check('openings: every filter button fits a 375 px phone (none cut off)', r.n > 0 && r.cut.length === 0 && r.sw <= r.cw + 1, JSON.stringify(r));
  }

  // 11a-3g. Home search also links to matching openings, with the same count the Openings page shows.
  {
    const p = await openPage(`${ORIGIN}/`, { width: 390 });
    await p.type('engineer');
    await sleep(900);
    const h = await p.evaluate(`(() => { const a = document.getElementById('jump-openings'); return { hidden: a.hidden, text: a.textContent, href: a.getAttribute('href'), h: Math.round(a.getBoundingClientRect().height) }; })()`);
    await p.close();
    const o = await openPage(`${ORIGIN}/openings/?q=engineer`, { width: 390 });
    await sleep(300);
    const c = await o.evaluate(`({ count: document.querySelector('#ocount').textContent, rows: document.querySelectorAll('#olist > li').length })`);
    await o.close();
    const n = Number((h.text.match(/^(\d+)/) || [])[1] || 0);
    check('home search: "N openings match" links to the Openings page with the same count', c.rows === 0 ? h.hidden : (!h.hidden && n > 0 && c.count.startsWith(`${n} opening`) && /\/openings\/\?q=engineer$/.test(h.href) && h.h >= 44), JSON.stringify({ h, c }));
  }

  // 11a-4. News stories show their first sentence with the rest a tap away; Building cards fold "So far".
  {
    const n = await openPage(`${ORIGIN}/news/`, { width: 390 });
    const r = await n.evaluate(`(() => { const items = [...document.querySelectorAll('.news-item')]; const btns = [...document.querySelectorAll('.news-rest-btn')]; return { items: items.length, firstShown: items.filter(i => !i.closest('li').classList.contains('paged-out')).every(i => i.querySelector('.news-summary').checkVisibility()), rest: btns.length, closed: document.querySelectorAll('.news-rest[open]').length === 0, small: btns.filter(b => b.checkVisibility() && b.getBoundingClientRect().height < 44).length }; })()`);
    await n.evaluate(`document.querySelector('.news-rest-btn')?.click()`);
    const opened = await n.evaluate(`!!document.querySelector('.news-rest[open] .news-summary')?.checkVisibility()`);
    check('news: each story shows its first sentence, and "Read the rest" (44 px) opens the rest', r.items > 0 && r.firstShown && r.closed && r.small === 0 && (r.rest === 0 || opened), JSON.stringify({ ...r, opened }));
    {
      // 6 stories, then "Show 6 more (N left)"; after the last click, focus moves to the first new story.
      const look = `(() => { const lis = [...document.querySelectorAll('.news-list > li')]; const b = document.querySelector('#stories .btn-more'); return { all: lis.length, onScreen: lis.filter(li => li.checkVisibility()).length, btn: b && !b.hidden ? b.textContent : '', h: b ? Math.round(b.getBoundingClientRect().height) : 0 }; })()`;
      const n2 = await openPage(`${ORIGIN}/news/`, { width: 390 });
      const a = await n2.evaluate(look);
      while (await n2.evaluate(`!!document.querySelector('#stories .btn-more:not([hidden])')`)) await n2.evaluate(click('#stories .btn-more:not([hidden])'));
      const b2 = await n2.evaluate(`({ onScreen: [...document.querySelectorAll('.news-list > li')].filter(li => li.checkVisibility()).length, focus: !!document.activeElement.closest('.news-item') })`);
      await n2.close();
      check('news: 6 stories, then "Show 6 more", until every story shows', a.all <= 9 ? a.onScreen === a.all && a.btn === '' : a.onScreen === 6 && /^Show \d+ More \(\d+ Left\)$/.test(a.btn) && a.h >= 44 && b2.onScreen === a.all && b2.focus, JSON.stringify({ a, b2 }));
      const last = await (async () => { const x = await openPage(`${ORIGIN}/news/`, { width: 390 }); const id = await x.evaluate(`[...document.querySelectorAll('.news-item')].at(-1).id`); await x.close(); return id; })();
      const n3 = await openPage(`${ORIGIN}/news/#${last}`, { width: 390 });
      const t = await n3.evaluate(`document.getElementById('${last}').checkVisibility()`);
      await n3.close();
      check('news: a link to an older story opens the list down to it', t, last);
    }
    await n.close();
    const b = await openPage(`${ORIGIN}/building/`, { width: 390 });
    const q = await b.evaluate(`({ cards: document.querySelectorAll('.build-card').length, folds: document.querySelectorAll('.build-card details.build-sofar:not([open])').length, sw: document.documentElement.scrollWidth })`);
    check('building: every card folds its "So far" timeline', q.cards > 0 && q.folds === q.cards && q.sw <= 390, JSON.stringify(q));
    {
      // Each card shows one sentence; "Read the rest" opens the rest and the timeline together.
      const f = await b.evaluate(`(() => { const c = [...document.querySelectorAll('.build-card')].find(c => c.querySelector('.build-sofar > .desc')); if (!c) return null; const d = c.querySelector('.build-sofar'); const hid = !c.querySelector('.build-sofar > .desc').checkVisibility() && !c.querySelector('.build-steps').checkVisibility(); const btn = d.querySelector('summary'); const h = Math.round(btn.getBoundingClientRect().height); btn.click(); return { label: btn.textContent.trim(), hid, h, shown: c.querySelector('.build-sofar > .desc').checkVisibility() && c.querySelector('.build-steps').checkVisibility() }; })()`);
      check('building: "Read the rest" opens the rest of the description and "So far" together', f && f.label === 'Read the rest' && f.hid && f.shown && f.h >= 44, JSON.stringify(f));
    }
    await b.close();
  }

  // 11a-5. Long job-type pages show 12 employers and a "Show more" button; the Employers page groups are closed bars
  // that open when you search.
  {
    const p = await openPage(`${ORIGIN}/jobs/engineering/`, { width: 390 });
    const look = `(() => { const lis = [...document.querySelectorAll('.jt-grid > li')]; const b = document.querySelector('.show-more-row .btn-more'); return { all: lis.length, onScreen: lis.filter(li => li.checkVisibility()).length, btn: b && !b.hidden ? b.textContent : '' }; })()`;
    const a = await p.evaluate(look);
    await p.evaluate(click('.show-more-row .btn-more'));
    const b = await p.evaluate(look);
    check('job-type page: 12 employers, then 24 with "Show more"', a.all > 15 && a.onScreen === 12 && /^Show 12 More \(\d+ Left\)$/.test(a.btn) && b.onScreen === Math.min(24, a.all), JSON.stringify({ a, b }));
    await p.close();
    const d = await openPage(`${ORIGIN}/employers/`, { width: 390 });
    const closed = await d.evaluate(`[...document.querySelectorAll('.dir-sec')].filter(x => x.open).length`);
    const setQ = (v) => d.evaluate(`(() => { const i = document.getElementById('dq'); i.value = '${v}'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await setQ('boeing');
    await sleep(250);
    const r = await d.evaluate(`({ open: [...document.querySelectorAll('.dir-group:not([hidden]) .dir-sec')].map(x => x.open), card: !!document.querySelector('.dir-group li:not([hidden]) .card[data-id="boeing"]')?.checkVisibility() })`);
    await setQ('');
    await sleep(250);
    const after = await d.evaluate(`[...document.querySelectorAll('.dir-sec')].filter(x => x.open).length`);
    check('employers page: groups start closed, a search opens the ones with matches, clearing closes them', closed === 0 && r.open.length >= 1 && r.open.every(Boolean) && r.card && after === 0, JSON.stringify({ closed, r, after }));
    await d.close();
  }

  // 11b. The "How hiring at Hill works" guide page.
  {
    const G = `${ORIGIN}/how-hiring-works/`;
    for (const w of [320, 390, 414]) {
      const p = await openPage(G, { width: w });
      const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, iw: innerWidth, h1: document.querySelectorAll('h1').length, sections: document.querySelectorAll('main section').length, bars: document.querySelectorAll('main section > details.guide-sec > summary h2').length, open: document.querySelectorAll('main details.guide-sec[open]').length })`);
      check(`guide page: no sideways scroll at ${w}px, one h1, every section a closed bar`, r.sw <= w && r.iw === w && r.h1 === 1 && r.sections >= 10 && r.bars === r.sections && r.open === 0, JSON.stringify(r));
      await p.close();
    }
    const guideSels = "const sels = ['h1', '.eyebrow a', '.tagline', '.guide h2', '.guide h3', '.guide p', '.guide li', '.guide a', '.guide-note', '.site-footer p', '.site-footer a'];";
    const GUIDE_CONTRAST = CONTRAST.replace(/const sels = \[[^\]]*\];/, guideSels);
    for (const scheme of ['light', 'dark']) {
      const p = await openPage(G, { width: 390, scheme });
      const res = await p.evaluate(GUIDE_CONTRAST);
      const bad = res.filter((x) => !x.ok);
      check(`guide page contrast WCAG AA, ${scheme} theme`, bad.length === 0 && res.length > 20, bad.length ? [...new Map(bad.map((b) => [b.sel, b])).values()].map((b) => `${b.sel} ${b.ratio}:1`).join('; ') : `${res.length} elements`);
      await p.close();
    }
    {
      const p = await openPage(G, { width: 390 });
      // Inline links inside sentences are exempt (WCAG 2.5.8); navigation links must be 44px.
      const small = await p.evaluate(`[...document.querySelectorAll('.toc a, .back-home, .site-footer a')].map(a => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim(), h: Math.round(b.height), w: Math.round(b.width) }; }).filter(x => x.h < 44 || x.w < 44)`);
      check('guide page: navigation links are at least 44px tap targets', small.length === 0, small.map((x) => `${x.t} ${x.w}×${x.h}`).join('; '));
      await p.close();
    }
    {
      const p = await openPage(H, { width: 390 });
      const loaded = p.nextLoad();
      await p.evaluate(click('.guide-link[href$="how-hiring-works/"]'));
      await loaded;
      const path = await p.evaluate('location.pathname');
      check('the hero "How it works" link opens the guide', path === '/how-hiring-works/', path);
      await p.close();
    }
  }

  // 11b-2. The Get Trained page.
  {
    const T = `${ORIGIN}/get-trained/`;
    for (const w of [320, 390, 414, 768]) {
      const p = await openPage(T, { width: w });
      const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, iw: innerWidth, h1: document.querySelectorAll('h1').length, sections: document.querySelectorAll('main section').length, cards: document.querySelectorAll('.train-card').length, paths: document.querySelectorAll('main .train-path').length })`);
      check(`get-trained page: no sideways scroll at ${w}px, one h1, two paths, ${TRAINED_SECTIONS} sections`, r.sw <= w && r.iw === w && r.h1 === 1 && r.sections === TRAINED_SECTIONS && r.paths === 2 && r.cards > 20, JSON.stringify(r));
      await p.close();
    }
    const trainSels = "const sels = ['h1', '.eyebrow a', '.tagline', '.training h2', '.training h3', '.training p', '.training li', '.training a', '.training dt', '.training dd', '.kind', '.site-footer p', '.site-footer a'];";
    const TRAIN_CONTRAST = CONTRAST.replace(/const sels = \[[^\]]*\];/, trainSels);
    for (const scheme of ['light', 'dark']) {
      const p = await openPage(T, { width: 390, scheme });
      const res = await p.evaluate(TRAIN_CONTRAST);
      const bad = res.filter((x) => !x.ok);
      check(`get-trained page contrast WCAG AA, ${scheme} theme`, bad.length === 0 && res.length > 50, bad.length ? [...new Map(bad.map((b) => [b.sel, b])).values()].map((b) => `${b.sel} ${b.ratio}:1`).join('; ') : `${res.length} elements`);
      await p.close();
    }
    {
      const p = await openPage(T, { width: 390 });
      const small = await p.evaluate(`[...document.querySelectorAll('.toc a, .back-home, .btn-outline, .train-jobs, .site-footer a')].map(a => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim(), h: Math.round(b.height), w: Math.round(b.width) }; }).filter(x => x.h < 44 || x.w < 44)`);
      check('get-trained page: buttons and navigation links are at least 44px tap targets', small.length === 0, small.map((x) => `${x.t} ${x.w}×${x.h}`).join('; '));
      await p.close();
    }
    {
      const p = await openPage(H, { width: 390 });
      const loaded = p.nextLoad();
      await p.evaluate(click('.guide-link[href$="get-trained/"]'));
      await loaded;
      const path = await p.evaluate('location.pathname');
      check('the hero "Get trained" link opens the page', path === '/get-trained/', path);
      await p.close();
    }
    {
      const p = await openPage(T, { width: 390 });
      const loaded = p.nextLoad();
      await p.evaluate(click('.train-jobs[href*="q=NDI"]'));
      await loaded;
      await sleep(400);
      const r = await p.evaluate(`({ q: document.getElementById('q').value, shown: [...document.querySelectorAll('.card')].filter(c => c.offsetParent !== null).length })`);
      check('a "Hill jobs: Search …" link opens the homepage search with matching employers', r.q === 'NDI' && r.shown > 0, JSON.stringify(r));
      await p.close();
    }
  }

  // 11b-3. The Building at Hill page.
  {
    const B = `${ORIGIN}/building/`;
    for (const w of [320, 390, 414, 768]) {
      const p = await openPage(B, { width: w });
      const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, iw: innerWidth, h1: document.querySelectorAll('h1').length, cards: document.querySelectorAll('.build-card').length, badges: document.querySelectorAll('.build-card .badge').length })`);
      check(`building page: no sideways scroll at ${w}px, one h1, a status on every card`, r.sw <= w && r.iw === w && r.h1 === 1 && r.cards >= 3 && r.badges === r.cards, JSON.stringify(r));
      await p.close();
    }
    const buildSels = "const sels = ['h1', '.eyebrow a', '.tagline', '.building h2', '.building h3', '.building h4', '.building time', '.building p', '.building li', '.building a', '.building dt', '.building dd', '.building strong', '.kind', '.badge', '.site-footer p', '.site-footer a'];";
    const BUILD_CONTRAST = CONTRAST.replace(/const sels = \[[^\]]*\];/, buildSels);
    for (const scheme of ['light', 'dark']) {
      const p = await openPage(B, { width: 390, scheme });
      const res = await p.evaluate(BUILD_CONTRAST);
      const bad = res.filter((x) => !x.ok);
      check(`building page contrast WCAG AA, ${scheme} theme`, bad.length === 0 && res.length > 50, bad.length ? [...new Map(bad.map((b) => [b.sel, b])).values()].map((b) => `${b.sel} ${b.ratio}:1`).join('; ') : `${res.length} elements`);
      await p.close();
    }
    {
      const p = await openPage(B, { width: 390 });
      // "Jobs at" on Building cards is a line of text links (Dec 24, 2026), which the inline-link rule lets be text height.
      const small = await p.evaluate(`[...document.querySelectorAll('.back-home, .train-jobs, .job-tags a:not(.build-card .job-tags a), .build-card .meta a, .signup-card a, .site-footer a')].filter(a => a.getClientRects().length).map(a => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim().slice(0, 30), h: Math.round(b.height), w: Math.round(b.width) }; }).filter(x => x.h < 44 || x.w < 44)`);
      check('building page: links are at least 44px tap targets', small.length === 0, small.map((x) => `${x.t} ${x.w}×${x.h}`).join('; '));
      // Measured in Arial (Liberation Sans on Linux), like phone fonts: a bare Linux machine falls back to the wider DejaVu Sans.
      const tags = await p.evaluate(`(() => { document.documentElement.style.setProperty('--font', 'Arial, "Liberation Sans"'); return [...document.querySelectorAll('.build-card .job-tags')].map((t) => Math.round(t.getBoundingClientRect().height)); })()`);
      check('building cards: "Jobs at" is one wrapped line of links, at most three lines tall at 390px', tags.length > 0 && tags.every((h) => h <= 80), tags.join(','));
      const folded = await p.evaluate(`[...document.querySelectorAll('.build-card')].every((c) => c.querySelector('.build-sofar .meta a[href^="https://"]') && !c.querySelector(':scope > .meta'))`);
      check('building cards: the source and latest-news date fold into the card\'s Read the rest / So far', folded);
      await p.close();
    }
    {
      const p = await openPage(H, { width: 390 });
      const loaded = p.nextLoad();
      await p.evaluate(click('.guide-link[href$="building/"]'));
      await loaded;
      const path = await p.evaluate('location.pathname');
      check('the hero "New construction" link opens the Building at Hill page', path === '/building/', path);
      await p.close();
    }
  }

  // 11b-3a. The Hill hiring report (built in "preview" and "live").
  if (existsSync(path.join(DIST, 'hiring-report', 'index.html'))) {
    const R = `${ORIGIN}/hiring-report/`;
    for (const w of [320, 390, 768]) {
      const p = await openPage(R, { width: w });
      const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, h1: document.querySelectorAll('h1').length, rows: document.querySelectorAll('.rep-table tbody tr').length, small: [...document.querySelectorAll('.back-home, .rep-table a, .signup-card a, .site-footer a')].map(a => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim().slice(0, 30), h: Math.round(b.height), w: Math.round(b.width) }; }).filter(x => x.h < 44 || x.w < 44) })`);
      check(`hiring report: no sideways scroll at ${w}px, one h1, rows in the tables, 44 px links`, r.sw <= w && r.h1 === 1 && r.rows >= 5 && r.small.length === 0, JSON.stringify(r).slice(0, 300));
      await p.close();
    }
    const REP_CONTRAST = CONTRAST.replace(/const sels = \[[^\]]*\];/, "const sels = ['h1', '.tagline', '.report h2', '.report p', '.report li', '.report a', '.report caption', '.report th', '.report td', '.rep-tiles strong', '.rep-tiles span', '.site-footer p', '.site-footer a'];");
    for (const scheme of ['light', 'dark']) {
      const p = await openPage(R, { width: 390, scheme });
      const res = await p.evaluate(REP_CONTRAST);
      const bad = res.filter((x) => !x.ok);
      check(`hiring report contrast WCAG AA, ${scheme} theme`, bad.length === 0 && res.length > 40, bad.length ? [...new Map(bad.map((b) => [b.sel, b])).values()].map((b) => `${b.sel} ${b.ratio}:1`).join('; ') : `${res.length} elements`);
      await p.close();
    }
  }

  // 11b-3b. "Send to a friend": the employer page button shares that page; each opening shares itself.
  {
    const FAKE = "window.__sent = []; Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.__sent.push(d); } });";
    const p = await openPage(`${ORIGIN}/employers/${hill[0].id}/`, { width: 390 });
    await p.evaluate(FAKE);
    await p.evaluate(click('.btn-share'));
    await sleep(100);
    const r = await p.evaluate(`({ sent: window.__sent, h: Math.round(document.querySelector('.btn-share').getBoundingClientRect().height) })`);
    check('employer page: "Send this page to a friend" shares that page (44 px)', r.h >= 44 && r.sent.length === 1 && r.sent[0].url.endsWith(`/employers/${hill[0].id}/`), JSON.stringify(r));
    {
      // Kinds of work: 6, then "Show All N"; one Related jobs row; similar employers grouped by type, each type once, names lined up.
      const ep = await openPage(`${ORIGIN}/employers/air-force-civilian-hill/`, { width: 390 });
      const a = await ep.evaluate(`(() => { const lis = [...document.querySelectorAll('.emp-roles > li')]; const b = document.querySelector('.emp-roles + .show-more-row .btn-more'); const ul = document.querySelector('.emp-roles'); return { aligned: !!b && Math.abs(b.getBoundingClientRect().left - ul.getBoundingClientRect().left) < 2, all: lis.length, onScreen: lis.filter(li => li.checkVisibility()).length, btn: b && !b.hidden ? b.textContent : '', h: b ? Math.round(b.getBoundingClientRect().height) : 0, rows: document.querySelectorAll('.emp-browse').length, related: document.querySelectorAll('.emp-related a').length, sim: (() => { const g = [...document.querySelectorAll('.emp-sim-group')].map((h) => h.textContent.trim()); return [...document.querySelectorAll('.emp-sim-col')].flatMap((col) => { const cards = [...col.querySelectorAll('.emp-similar a')].map((a) => a.getBoundingClientRect()); return cards.map((b) => Math.round(b.left) === Math.round(cards[0].left) && b.height >= 44 && b.right <= innerWidth && g.length > 0 && new Set(g).size === g.length && !document.querySelector('.emp-sim-type')); }); })(), sw: document.documentElement.scrollWidth }; })()`);
      await ep.evaluate(click('.emp-roles + .show-more-row .btn-more'));
      const b = await ep.evaluate(`({ onScreen: [...document.querySelectorAll('.emp-roles > li')].filter(li => li.checkVisibility()).length, focus: document.activeElement.closest('.emp-roles') !== null })`);
      await ep.close();
      check('employer page: 6 kinds of work then "Show All", one Related jobs row, similar employers as cards grouped by type (once each), lined up, 44 px', a.all > 9 && a.onScreen === 6 && a.btn === `Show All ${a.all}` && a.h >= 44 && b.onScreen === a.all && b.focus && a.aligned && a.rows === 1 && a.related > 0 && a.sim.length > 0 && a.sim.every(Boolean) && a.sw <= 390, JSON.stringify({ a, b }));
    }
    await p.close();
    const o = await openPage(`${ORIGIN}/openings/`, { width: 390 });
    const n = await o.evaluate(`({ rows: document.querySelectorAll('#olist > li').length, btns: document.querySelectorAll('#olist .btn-share').length })`);
    check('openings: every opening has a Share button', n.rows === n.btns, JSON.stringify(n));
    if (n.rows) {
      // "Show more": 25 openings on screen, 25 more per click, back to 25 when a filter changes.
      const look = `(() => { const lis = [...document.querySelectorAll('#olist > li')]; const b = document.getElementById('omore'); return { matched: lis.filter(li => !li.hidden).length, onScreen: lis.filter(li => li.checkVisibility()).length, btn: b.hidden ? '' : b.textContent, h: Math.round(b.getBoundingClientRect().height) }; })()`;
      const a = await o.evaluate(look);
      await o.evaluate(click('#omore'));
      const b = await o.evaluate(look);
      await o.evaluate(click('#onew'));
      const c = await o.evaluate(look);
      await o.evaluate(click('#onew'));
      check('openings: 25 on screen, "Show more" adds 25, and a filter starts over at 25',
        a.onScreen === Math.min(25, a.matched) && (a.matched <= 25 ? a.btn === '' : /^Show 25 More \(\d+ Left\)$/.test(a.btn) && a.h >= 44)
        && b.onScreen === Math.min(50, b.matched) && c.onScreen === Math.min(25, c.matched),
        JSON.stringify({ a, b, c }));
      // The Employer menu (All employers / Federal civilian / Contractors) filters by kind. Pull-request
      // builds have no USAJOBS key, so federal can be 0 there; each kind must still match its own rows exactly.
      for (const kind of ['federal', 'contractor']) {
        await o.evaluate(`(() => { const s = document.getElementById('okind'); s.value = '${kind}'; s.dispatchEvent(new Event('change')); })()`);
        const k = await o.evaluate(`(() => { const all = [...document.querySelectorAll('#olist > li')]; const shown = all.filter(li => !li.hidden); return { n: shown.length, want: all.filter(li => li.dataset.kind === '${kind}').length, kinds: [...new Set(shown.map(li => li.dataset.kind))], url: location.search }; })()`);
        check(`openings: Employer menu "${kind}" shows exactly the ${kind} openings`, k.n === k.want && k.kinds.every((x) => x === kind) && k.url.includes(`kind=${kind}`), JSON.stringify(k));
      }
      await o.evaluate(`(() => { const s = document.getElementById('okind'); s.value = ''; s.dispatchEvent(new Event('change')); })()`);
      await o.evaluate(FAKE);
      await o.evaluate(click('#olist .btn-share'));
      await sleep(100);
      const sent = await o.evaluate(`({ d: window.__sent[0], title: document.querySelector('#olist .op-title').firstChild.textContent.trim() })`);
      const f = await openPage(sent.d.url.replace(/^https?:\/\/[^/]+/, ORIGIN), { width: 390 });
      const got = await f.evaluate(`[...document.querySelectorAll('#olist > li')].filter(li => !li.hidden).map(li => li.querySelector('.op-title').firstChild.textContent.trim())`);
      check('openings: the link a friend gets shows that opening', got.includes(sent.title) && got.length < n.rows, JSON.stringify({ url: sent.d.url, got: got.slice(0, 4) }));
      await f.close();
    }
    await o.close();
  }

  // 11b-5. The clear (X) button at the right end of each search box.
  for (const [path, sel, word] of [['/', '#q', 'paint'], ['/employers/', '#dq', 'paint'], ['/openings/', '#oq', 'mechanic']]) {
    for (const w of [390, 1024]) {
      const p = await openPage(`${ORIGIN}${path}`, { width: w });
      const vis = `(() => { const b = document.querySelector('${sel} ~ .search-clear'); return !!(b && b.getClientRects().length); })()`;
      const before = await p.evaluate(vis);
      await p.evaluate(`(() => { const i = document.querySelector('${sel}'); i.focus(); i.value = ${JSON.stringify(word)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await sleep(300);
      const r = await p.evaluate(`(() => {
        const i = document.querySelector('${sel}'), b = document.querySelector('${sel} ~ .search-clear'), box = i.closest('.search-box');
        const bb = b.getBoundingClientRect(), xb = box.getBoundingClientRect(), ib = i.getBoundingClientRect();
        const slash = document.querySelector('${sel} ~ .slash');
        return { shown: b.getClientRects().length > 0, w: Math.round(bb.width), h: Math.round(bb.height), atRight: bb.left >= ib.right - 1 && bb.right <= xb.right + 1, label: b.getAttribute('aria-label'), slashHidden: !slash || slash.getClientRects().length === 0, search: location.search };
      })()`);
      check(`${path} search at ${w}px: X hidden when empty, shown at the right end once you type (44px, labeled)`, !before && r.shown && r.w >= 44 && r.h >= 44 && r.atRight && r.label === 'Clear search' && r.slashHidden, JSON.stringify(r));
      await p.evaluate(click(`${sel} ~ .search-clear`));
      await sleep(300);
      const after = await p.evaluate(`(() => ({ value: document.querySelector('${sel}').value, focused: document.activeElement === document.querySelector('${sel}'), shown: ${vis}, q: new URLSearchParams(location.search).get('q') }))()`);
      check(`${path} search at ${w}px: tapping X empties the box, keeps the cursor there and resets the results`, after.value === '' && after.focused && !after.shown && !after.q, JSON.stringify(after));
      await p.close();
    }
  }

  // 11b-4. News: the page, the hero button and the home page preview.
  {
    const N = `${ORIGIN}/news/`;
    for (const w of [320, 390, 768]) {
      const p = await openPage(N, { width: w });
      const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, iw: innerWidth, h1: document.querySelectorAll('h1').length, items: document.querySelectorAll('.news-item').length, badges: document.querySelectorAll('.news-item .badge').length })`);
      check(`news page: no sideways scroll at ${w}px, one h1, a category on every story`, r.sw <= w && r.iw === w && r.h1 === 1 && r.items >= 3 && r.badges === r.items, JSON.stringify(r));
      await p.close();
    }
    const newsSels = "const sels = ['h1', '.eyebrow a', '.tagline', '.news h2', '.news h3', '.news p', '.news a', '.news strong', '.news time', '.badge', '.site-footer p', '.site-footer a'];";
    const NEWS_CONTRAST = CONTRAST.replace(/const sels = \[[^\]]*\];/, newsSels);
    for (const scheme of ['light', 'dark']) {
      const p = await openPage(N, { width: 390, scheme });
      const res = await p.evaluate(NEWS_CONTRAST);
      const bad = res.filter((x) => !x.ok);
      check(`news page contrast WCAG AA, ${scheme} theme`, bad.length === 0 && res.length > 40, bad.length ? [...new Map(bad.map((b) => [b.sel, b])).values()].map((b) => `${b.sel} ${b.ratio}:1`).join('; ') : `${res.length} elements`);
      await p.close();
    }
    {
      const p = await openPage(N, { width: 390 });
      const small = await p.evaluate(`[...document.querySelectorAll('.back-home, .news-item .train-jobs, .news-item .meta a, .signup-card a, .news-feed a, .site-footer a')].filter(a => a.getClientRects().length).map(a => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim().slice(0, 30), h: Math.round(b.height), w: Math.round(b.width) }; }).filter(x => x.h < 44 || x.w < 44)`);
      check('news page: links are at least 44px tap targets', small.length === 0, small.map((x) => `${x.t} ${x.w}×${x.h}`).join('; '));
      await p.close();
    }
    for (const w of [320, 390, 1024]) {
      const p = await openPage(H, { width: w });
      const r = await p.evaluate(`(() => { const row = [...document.querySelectorAll('.hero-actions > *')].filter(e => e.getClientRects().length); const tops = new Set(row.map(e => Math.round(e.getBoundingClientRect().top))); const cards = [...document.querySelectorAll('.news-up .next-up-list a')].filter(a => a.checkVisibility()).length; const line = document.querySelector('.news-up .peek-text'); return { n: row.length, rows: tops.size, btn: !!document.querySelector('.hero .news-btn'), cards, compact: !!(line && line.checkVisibility()), sw: document.documentElement.scrollWidth }; })()`);
      check(`home at ${w}px: three hero buttons (Start Here, Latest Openings, Browse) on ${w >= 768 ? 'one row' : w >= 390 ? 'at most two rows' : 'at most three rows'}, no separate News button, news bar closed to one line`, r.n === 3 && !r.btn && r.rows <= (w >= 768 ? 1 : w >= 390 ? 2 : 3) && r.cards === 0 && r.compact && r.sw <= w, JSON.stringify(r));
      await p.close();
    }
    {
      const p = await openPage(H, { width: 390 });
      await p.evaluate(click('#browse-menu > summary'));
      const links = await p.evaluate(`[...document.querySelectorAll('#browse-menu .menu-list a')].map(a => ({ t: a.textContent.trim(), h: a.getAttribute('href'), px: Math.round(a.getBoundingClientRect().height) }))`);
      const ok = links.some((l) => l.h === './news/' && l.t === 'News From Hill') && links.some((l) => l.h === './job-fairs/' && l.t === 'Job Fairs and Hiring Events') && links.some((l) => l.h === './volunteer/' && l.t.startsWith('Volunteer and Network: Red Cross')) && links.every((l) => l.px >= 44);
      check('Browse menu holds News, Job Fairs and Volunteer, every link 44px', ok, JSON.stringify(links));
      const loaded = p.nextLoad();
      await p.evaluate(`document.querySelector('#browse-menu a[href="./news/"]').click()`);
      await loaded;
      const path = await p.evaluate('location.pathname');
      check('Browse → News From Hill opens the News page', path === '/news/', path);
      await p.close();
    }
    {
      const p = await openPage(H, { width: 390, scheme: 'dark' });
      const res = await p.evaluate(CONTRAST.replace(/const sels = \[[^\]]*\];/, "const sels = ['.news-up h2', '.news-up a', '.news-up span'];"));
      const bad = res.filter((x) => !x.ok);
      check('home news preview contrast WCAG AA (dark)', bad.length === 0 && res.length > 2, bad.map((b) => `${b.sel} ${b.ratio}:1`).join('; ') || `${res.length} elements`);
      await p.close();
    }
  }

  // 11c. The Contractors and Employers page.
  {
    const D = `${ORIGIN}/employers/`;
    for (const w of [320, 390, 414, 639, 768]) {
      const p = await openPage(D, { width: w });
      const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, iw: innerWidth, h1: document.querySelectorAll('h1').length, groups: document.querySelectorAll('.dir-group').length, cols: getComputedStyle(document.querySelector('.dir-group .grid')).gridTemplateColumns.split(' ').length })`);
      const wantCols = w < 640 ? 1 : 2;
      check(`directory page at ${w}px: no sideways scroll, one h1, ${wantCols} column(s)`, r.sw <= w && r.iw === w && r.h1 === 1 && r.groups >= 3 && r.cols === wantCols, JSON.stringify(r));
      await p.close();
    }
    {
      const p = await openPage(D, { width: 390 });
      const all = await p.evaluate(`document.querySelectorAll('.dir-group .card').length`);
      await p.evaluate(`(() => { const i = document.getElementById('dq'); i.value = 'painter'; i.dispatchEvent(new Event('input')); })()`);
      const s = await p.evaluate(`({ shown: document.querySelectorAll('.dir-group li:not([hidden]) .card').length, count: document.getElementById('dcount').textContent, why: document.querySelector('.dir-group li:not([hidden]) .why')?.textContent || '', url: location.search })`);
      check('directory search "painter" narrows the list and explains matches', s.shown > 0 && s.shown < all && s.count === `${s.shown} employer${s.shown === 1 ? '' : 's'}` && /Matches/.test(s.why) && s.url === '?q=painter', JSON.stringify(s));
      await p.evaluate(`(() => { const i = document.getElementById('dq'); i.value = ''; i.dispatchEvent(new Event('input')); document.querySelector('#dtype-menu summary').click(); document.querySelector('.chip[data-type="federal"]').click(); })()`);
      const f = await p.evaluate(`({ types: [...new Set([...document.querySelectorAll('.dir-group li:not([hidden]) .card')].map(c => c.dataset.type))], groupsShown: document.querySelectorAll('.dir-group:not([hidden])').length, label: document.getElementById('dtype-value').textContent, closed: !document.getElementById('dtype-menu').open, pressed: document.querySelector('.chip[data-type="federal"]').getAttribute('aria-pressed') })`);
      check('directory Employer type "Federal civilian" shows only that group and labels the button', f.types.join() === 'federal' && f.groupsShown === 1 && f.pressed === 'true' && f.label === 'Federal Civilian' && f.closed, JSON.stringify(f));
      await p.evaluate(`document.querySelector('.chip[data-type=""]').click()`);
      const back = await p.evaluate(`document.querySelectorAll('.dir-group li:not([hidden]) .card').length`);
      check('directory "All" pill shows every employer again', back === all, `${back} of ${all}`);
      await p.close();
    }
    {
      const p = await openPage(D, { width: 390 });
      const small = await p.evaluate(`[...document.querySelectorAll('.fm-btn, .chip, .btn-jobs, .back-home, .site-footer a')].filter(a => a.checkVisibility()).map(a => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim().slice(0, 30), h: Math.round(b.height), w: Math.round(b.width) }; }).filter(x => x.h < 44 || x.w < 44)`);
      check('directory page: pills, buttons and links are at least 44px tap targets', small.length === 0, small.map((x) => `${x.t} ${x.w}×${x.h}`).join('; '));
      await p.close();
    }
    const dirSels = "const sels = ['h1', '.eyebrow a', '.tagline', '.search label', '.chip-label', '.chip', '.count', '.group-title', '.group-n', '.badge', '.card h3', '.desc', '.tags li', '.btn-jobs', '.link-secondary', '.meta span', '.site-footer p', '.site-footer a'];";
    const DIR_CONTRAST = CONTRAST.replace(/const sels = \[[^\]]*\];/, dirSels);
    for (const scheme of ['light', 'dark']) {
      const p = await openPage(D, { width: 390, scheme });
      const res = await p.evaluate(DIR_CONTRAST);
      const bad = res.filter((x) => !x.ok);
      check(`directory page contrast WCAG AA, ${scheme} theme`, bad.length === 0 && res.length > 20, bad.length ? [...new Map(bad.map((b) => [b.sel, b])).values()].map((b) => `${b.sel} ${b.ratio}:1`).join('; ') : `${res.length} elements`);
      await p.close();
    }
    {
      const p = await openPage(H, { width: 390 });
      const loaded = p.nextLoad();
      await p.evaluate(click('.guide-link[href$="employers/"]'));
      await loaded;
      const path = await p.evaluate('location.pathname');
      check('the hero "Employers" link opens the directory', path === '/employers/', path);
      await p.close();
    }
  }

  // 7h. Job Fairs at 1280 px: cards and both bars at the News reading width (760 px), not stretched.
  {
    const p = await openPage(`${ORIGIN}/job-fairs/`, { width: 1280, height: 900 });
    const r = await p.evaluate(`[...document.querySelectorAll('.job-fairs .event-list, .job-fairs .annual-peek, .job-fairs .more-cal-peek')].map((el) => Math.round(el.getBoundingClientRect().width))`);
    check('job fairs at 1280 px: event cards and the two bars are 760 px wide at most', r.length >= 2 && r.every((w) => w > 600 && w <= 760), JSON.stringify(r));
    await p.close();
  }

  // 12. Semantics and link hygiene.
  {
    const p = await openPage(H, { width: 390 });
    const r = await p.evaluate(`(() => {
      const blank = [...document.querySelectorAll('a[target=_blank]')];
      return {
        h1: document.querySelectorAll('h1').length,
        main: document.querySelectorAll('main').length,
        cards: document.querySelectorAll('ul.grid > li > article').length,
        chips: document.querySelectorAll('.chip').length,
        chipsPressable: [...document.querySelectorAll('.chip')].every(c => c.tagName === 'BUTTON' && c.hasAttribute('aria-pressed')),
        blank: blank.length,
        blankOk: blank.every(a => /\\bnoopener\\b/.test(a.rel) && /opens in new tab/.test(a.textContent)),
        disclaimer: document.querySelector('footer').textContent.includes('Work At Hill is an independent directory and is not affiliated with or endorsed by the U.S. Air Force, the Department of Defense, or any listed employer.'),
        title: document.title,
        meta: ['description', 'twitter:card'].every(n => document.querySelector('meta[name="' + n + '"]')?.content) && ['og:title', 'og:image', 'og:description', 'og:url'].every(n => document.querySelector('meta[property="' + n + '"]')?.content),
        canonical: document.querySelector('link[rel=canonical]')?.href,
        jsonLd: document.querySelectorAll('script[type="application/ld+json"]').length,
        sourceLeak: document.documentElement.outerHTML.includes('sourceUrl'),
        openJobs: [...document.querySelectorAll('.card')].map(c => ({
          usajobs: c.querySelector('a.btn-jobs').href.startsWith('https://www.usajobs.gov/search/results/'),
          text: c.querySelector('.open-jobs')?.textContent.replace(/\\s+/g, ' ').trim() ?? null,
        })),
      };
    })()`);
    check('one <h1>, one <main>', r.h1 === 1 && r.main === 1, `h1 ${r.h1}, main ${r.main}`);
    check(`cards are articles in a list (${total})`, r.cards === total, String(r.cards));
    check('chips are <button aria-pressed>', r.chips > 0 && r.chipsPressable);
    check('new-tab links have rel=noopener and "opens in new tab" text', r.blank >= total && r.blankOk, `${r.blank} links`);
    check('footer disclaimer present (exact text)', r.disclaimer);
    check('title, description, Open Graph and Twitter tags present', r.meta && !!r.title, r.title);
    check('canonical URL is https://workathill.com/', r.canonical === 'https://workathill.com/', r.canonical);
    check('no JobPosting structured data', r.jsonLd === 0);
    const withCount = r.openJobs.filter((c) => c.text !== null);
    const misplaced = withCount.filter((c) => !c.usajobs).length;
    const badText = withCount.filter((c) => !/^(\d+ open jobs?|No open jobs right now) · checked [A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(c.text));
    check('open-job counts only on USAJOBS cards, in the right format',
      misplaced === 0 && badText.length === 0,
      withCount.length ? `${withCount.length} cards with counts${badText.length ? `; bad: ${badText.map((c) => c.text).join(' | ')}` : ''}` : 'no counts in this build');
    const html = await readFile(path.join(DIST, 'index.html'), 'utf8');
    const leaked = hill.filter((e) => html.includes(e.sourceUrl) && e.sourceUrl !== e.jobsUrl && e.sourceUrl !== e.secondaryUrl);
    check('internal sourceUrl values never appear on the page', leaked.length === 0, leaked.map((e) => e.id).join(', '));
    await p.close();
  }

  // 3c. Site-wide search: training, resume help and events show above employers, and lead to the right spot.
  {
    const HITS = `(() => {
      const box = document.querySelector('#page-hits');
      return {
        shown: !!box && box.getClientRects().length > 0,
        links: box ? [...box.querySelectorAll('a')].map(a => a.getAttribute('href')) : [],
        small: box ? [...box.querySelectorAll('a')].filter(a => a.getBoundingClientRect().height < 44).length : 0,
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
    })()`;
    // Site pages come from search-pages.json, loaded when search is used: wait for it (up to 3 s).
    const hitsWhenReady = async (pg) => { let x; for (let i = 0; i < 30; i++) { x = await pg.evaluate(HITS); if (x.shown) break; await sleep(100); } return x; };
    let p = await openPage(`${H}?q=welder`, { width: 320 });
    let r = await hitsWhenReady(p);
    check('site search: "welder" (no employer) shows Get Trained welding schools', r.shown && r.links.some((h) => h.includes('get-trained/#t-') && h.includes('welding')), r.links.join(' '));
    check('site search: result links are 44 px tall and the page never scrolls sideways at 320 px', r.small === 0 && !r.overflow, JSON.stringify(r));
    await p.close();

    p = await openPage(H, { width: 390 });
    await p.type('federal resume');
    r = await hitsWhenReady(p);
    check('site search: typing "federal resume" shows resume help', r.shown && r.links.some((h) => h.includes('?tab=resume')), r.links.join(' '));
    await p.evaluate(`document.querySelector('#page-hits a[href*="#r-"]').click()`);
    // Smooth scrolling takes longer the further down the card is, so wait for it to stop (up to 4 s), not a fixed time.
    for (let i = 0, last = -1; i < 20; i++) {
      await sleep(200);
      const y = await p.evaluate('scrollY');
      if (y === last) break;
      last = y;
    }
    const at = await p.evaluate(`(() => {
      const id = decodeURIComponent(new URL(document.querySelector('#page-hits a[href*="#r-"]').href).hash.slice(1));
      const t = document.getElementById(id);
      const b = t.getBoundingClientRect();
      return { panel: [...document.querySelectorAll('.panel')].filter(s => s.getClientRects().length > 0).map(s => s.id).join(), inView: b.top >= -1 && b.top < innerHeight, focused: document.activeElement === t, search: location.search };
    })()`);
    check('site search: an in-page result opens its tab and scrolls to the card', at.panel === 'resume-help' && at.inView && at.focused && at.search.includes('tab=resume'), JSON.stringify(at));
    await p.close();

    p = await openPage(`${H}?tab=resume#r-hill-mfrc`, { width: 390 });
    await sleep(400);
    const arrive = await p.evaluate(`(() => { const b = document.getElementById('r-hill-mfrc').getBoundingClientRect(); return { inView: b.top >= -1 && b.top < innerHeight, panel: [...document.querySelectorAll('.panel')].filter(s => s.getClientRects().length > 0).map(s => s.id).join() }; })()`);
    check('site search: arriving at /?tab=resume#r-… from another page lands on the card', arrive.inView && arrive.panel === 'resume-help', JSON.stringify(arrive));
    await p.close();

    p = await openPage(`${ORIGIN}/employers/?q=apprentice`, { width: 390 });
    r = await hitsWhenReady(p);
    // Links resolve from the site root (search-pages.json), so none point inside /employers/.
    check('site search: the Employer Directory shows page results too, linking back to the site\'s pages', r.shown && r.links.length && r.links.every((h) => { const u = new URL(h, `${ORIGIN}/employers/`); return u.origin !== ORIGIN || !u.pathname.startsWith('/employers/'); }), r.links.join(' '));
    await p.close();

    p = await openPage(`${H}?q=boeing`, { width: 390 });
    r = await p.evaluate(HITS);
    check('site search: the box stays hidden when no page matches', !r.shown, r.links.join(' '));
    await p.close();
  }

  // 11d. Employer pages: fit a small phone, and card names on the home page lead to them.
  {
    const longest = [...hill].sort((a, b) => b.name.length - a.name.length)[0];
    for (const e of [hill[0], longest]) {
      for (const w of [320, 390]) {
        const p = await openPage(`${ORIGIN}/employers/${e.id}/`, { width: w });
        const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, iw: innerWidth, h1: document.querySelectorAll('h1').length, btn: !!document.querySelector('.emp-apply .btn-jobs[target="_blank"]'), crumbs: document.querySelectorAll('.crumbs li').length })`);
        check(`employer page ${e.id} at ${w}px: no sideways scroll, one h1, careers button, breadcrumbs`, r.sw <= w && r.iw === w && r.h1 === 1 && r.btn && r.crumbs === 3, JSON.stringify(r));
        await p.close();
      }
    }
    const p = await openPage(`${ORIGIN}/`, { width: 390 });
    const href = await p.evaluate(`document.querySelector('.card .card-name')?.getAttribute('href') || ''`);
    check('home card names link to employer pages', /^\.\/employers\/[a-z0-9-]+\/$/.test(href), href);
    await p.close();
  }

  // 11e. Jobs by type: the index and a type page fit a small phone; home links to the index.
  {
    for (const [rel, w] of [['jobs/', 320], ['jobs/sheet-metal-machinist/', 320], ['jobs/aircraft-mechanic/', 390]]) {
      const p = await openPage(`${ORIGIN}/${rel}`, { width: w });
      const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, iw: innerWidth, h1: document.querySelectorAll('h1').length, links: document.querySelectorAll('main a').length, cards: document.querySelectorAll('.jt-grid .card').length })`);
      const cardsOk = rel === 'jobs/' ? r.cards === 0 : r.cards >= 2;
      check(`${rel} at ${w}px: no sideways scroll, one h1, links${rel === 'jobs/' ? '' : ' and employer cards'}`, r.sw <= w && r.iw === w && r.h1 === 1 && r.links > 3 && cardsOk, JSON.stringify(r));
      await p.close();
    }
    const p = await openPage(`${ORIGIN}/`, { width: 390 });
    const has = await p.evaluate(`!!document.querySelector('.guide-link[href$="jobs/"]')`);
    check('home hero links to Jobs by type', has);
    await p.close();
  }

  // 11e-1b. Reading pages: the text column starts at the heading's left edge on desktop (Dec 24, 2026).
  {
    const off = [];
    for (const rel of [`employers/${hill[0].id}/`, 'about/', 'how-hiring-works/', 'jobs/', 'start/veteran/', 'career-moves/', 'privacy/']) {
      for (const w of [1280, 1600]) {
        const p = await openPage(`${ORIGIN}/${rel}`, { width: w });
        const r = await p.evaluate(`({ h: Math.round(document.querySelector('h1').getBoundingClientRect().left), m: Math.round(document.querySelector('main > :not(.emp-side)').getBoundingClientRect().left) })`);
        if (Math.abs(r.h - r.m) > 2) off.push(`${rel}@${w}: h1 ${r.h}, text ${r.m}`);
        await p.close();
      }
    }
    check('reading pages: the text lines up with the page heading on desktop', off.length === 0, off.join('; '));
  }

  // 11e-1c. Employer pages, At a Glance (Dec 31, 2026): on laptops the apply box and facts sit right of the
  // 760px text column without overlapping it and stay in view while scrolling; on phones the facts are hidden
  // and the button still comes right under the heading.
  {
    const rel = `employers/${hill[0].id}/`;
    const d = await openPage(`${ORIGIN}/${rel}`, { width: 1280 });
    const r = await d.evaluate(`(() => { const s = document.querySelector('.emp-side').getBoundingClientRect(); const t = document.querySelector('#h-what').getBoundingClientRect(); const g = getComputedStyle(document.querySelector('.emp-glance')).display; scrollTo(0, 1500); const top = Math.round(document.querySelector('.emp-side').getBoundingClientRect().top); return { right: s.left >= t.right, textW: Math.round(document.querySelector('main > section:not(.emp-apply)').getBoundingClientRect().width), g, top }; })()`);
    await d.close();
    const m = await openPage(`${ORIGIN}/${rel}`, { width: 390 });
    const q = await m.evaluate(`({ g: getComputedStyle(document.querySelector('.emp-glance')).display, btnAbove: document.querySelector('.btn-jobs').getBoundingClientRect().top < document.querySelector('#h-what').getBoundingClientRect().top })`);
    await m.close();
    check('employer page: At a Glance box beside the text on laptops, sticky; hidden facts on phones', r.right && r.textW <= 762 && r.g === 'block' && r.top >= 0 && r.top < 60 && q.g === 'none' && q.btnAbove, JSON.stringify({ r, q }));
  }

  // 11e-2. Jobs by program: the index and every program page fit a small phone, with 44 px links.
  {
    const programIds = JSON.parse(await readFile(path.join(ROOT, 'data/missions.json'), 'utf8')).missions.map((m) => m.id);
    // /programs/ forwards to the program list on /jobs/ (Dec 24, 2026).
    {
      const p = await openPage(`${ORIGIN}/programs/`, { width: 390 });
      let at = '';
      for (let i = 0; i < 30 && !at.startsWith('/jobs/'); i++) { await sleep(100); at = await p.evaluate('location.pathname + location.hash'); }
      const r = await p.evaluate(`({ n: document.querySelectorAll('#programs .jt-index li').length })`);
      check('/programs/ forwards to Jobs by type or program, at the program list', at === '/jobs/#programs' && r.n >= 5, `${at} ${r.n}`);
      await p.close();
    }
    for (const [rel, w] of programIds.map((id) => [`programs/${id}/`, 320])) {
      const p = await openPage(`${ORIGIN}/${rel}`, { width: w, height: 640 });
      const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, h1: document.querySelectorAll('h1').length, cards: document.querySelectorAll('.jt-grid .card').length, small: [...document.querySelectorAll('.jt-index a, .jt-related a, .crumbs a, .btn-jobs, .site-footer a')].filter(a => a.checkVisibility()).map(a => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim().slice(0, 30), h: Math.round(b.height), w: Math.round(b.width) }; }).filter(x => x.h < 44 || x.w < 44) })`);
      const cardsOk = rel === 'programs/' ? r.cards === 0 : r.cards >= 2;
      check(`${rel} at ${w}px: no sideways scroll, one h1, ${rel === 'programs/' ? 'program links' : 'employer cards'}, 44 px links`, r.sw <= w && r.h1 === 1 && cardsOk && r.small.length === 0, JSON.stringify(r).slice(0, 300));
      await p.close();
    }
    const home = await openPage(`${ORIGIN}/`, { width: 390 });
    // One Browse item, "Jobs By Type or Program", leads to /jobs/, which lists the programs too.
    check('home hero links to Jobs by type or program', await home.evaluate(`[...document.querySelectorAll('.hero a.guide-link[href$="jobs/"]')].some((a) => /Program/.test(a.textContent))`));
    await home.close();
  }

  // 11f. Analytics: a "View jobs" click sends a view_jobs event with the employer and page type.
  for (const [rel, want] of [['', 'home'], ['employers/', 'directory'], [`employers/${hill[0].id}/`, 'employer'], ['jobs/aircraft-mechanic/', 'job_type']]) {
    const p = await openPage(`${ORIGIN}/${rel}`, { width: 390 });
    const ev = await p.evaluate(`(() => {
      const tagged = !!document.querySelector('script[src*="googletagmanager.com/gtag/js"]');
      if (!tagged) return { skipped: 'no analytics tag in this build' };
      if (typeof gtag !== 'function' || !window.dataLayer) return { broken: 'analytics tag is on the page but its script did not run' };
      document.addEventListener('click', (e) => e.preventDefault()); // stay on the page
      const a = document.querySelector('a.btn-jobs[data-employer]');
      a.click();
      const hit = [...window.dataLayer].reverse().find((x) => x[0] === 'event' && x[1] === 'view_jobs');
      return hit ? { employer: hit[2].employer_id, page: hit[2].page_type, job: hit[2].job_type || null, expected: a.getAttribute('data-employer') } : { none: true };
    })()`);
    check(`analytics: "View jobs" click on /${rel} sends view_jobs (${want})`, ev.skipped || (ev.employer === ev.expected && ev.page === want && (want !== 'job_type' || ev.job === 'aircraft-mechanic')), JSON.stringify(ev));
    await p.close();
  }

  // 11g. Phone search: results are reachable without scrolling blind.
  {
    const p = await openPage(H, { width: 390, height: 844 });
    let r = await p.evaluate(`(() => {
      const vis = (sel) => { const e = document.querySelector(sel); return !!e && e.checkVisibility(); };
      const on = [...document.querySelectorAll('#billboard .bb-slide')].filter((s) => s.checkVisibility({ visibilityProperty: true }));
      const bb = document.querySelector('#billboard .bb').getBoundingClientRect();
      return { shown: on.length, h: Math.round(bb.height), ctrl: vis('#billboard .bb-ctrl'), jump: vis('#jump') };
    })()`);
    check('phone: the events billboard shows one event at a time, with its controls, and stays compact', r.shown === 1 && r.ctrl && r.h <= 240, JSON.stringify(r));
    check('phone: no "See N employers" link before searching', !r.jump, JSON.stringify(r));
    await p.type('painter');
    const want = expected({ q: 'painter' });
    r = await p.evaluate(`(() => ({
      jump: document.querySelector('#jump').getClientRects().length > 0 ? document.querySelector('#jump').textContent : null,
      strip: document.querySelector('.next-up').getClientRects().length > 0,
    }))()`);
    check('phone: typing shows "See N employers ↓" under the search box', r.jump === `See ${want} employer${want === 1 ? '' : 's'}↓`, JSON.stringify(r));
    check('phone: the events strip steps aside while searching', !r.strip, JSON.stringify(r));
    await p.evaluate(`document.querySelector('.search').requestSubmit()`);
    await sleep(900); // smooth scroll
    r = await p.evaluate(`(() => {
      const top = document.querySelector('#count').getBoundingClientRect().top;
      const tabs = document.querySelector('.tabs').getBoundingClientRect().bottom;
      return { top: Math.round(top), tabs: Math.round(tabs), h: innerHeight, focus: document.activeElement.id };
    })()`);
    check('phone: pressing Search scrolls the result count into view, below the sticky tabs', r.top >= r.tabs && r.top < r.h / 2 && r.focus !== 'q', JSON.stringify(r));
    await p.close();

    const w = await openPage(H, { width: 1280, height: 900 });
    const state = `(() => { const s = [...document.querySelectorAll('#billboard .bb-slide')]; const i = s.findIndex((x) => x.classList.contains('is-on')); return { n: s.length, i, title: s[i]?.querySelector('.bb-title')?.textContent, count: document.querySelector('#billboard .bb-count')?.textContent, tabCount: Number(document.querySelector('#tab-events .tab-n')?.textContent), allText: document.querySelector('#billboard .next-up-all')?.textContent.replace(/\\s+/g, ' ').trim(), tabbable: s.filter((x) => !x.inert).length, live: document.querySelector('#billboard .bb-track')?.getAttribute('aria-live'), paused: document.querySelector('#billboard .bb-pause')?.getAttribute('aria-label'), all: !!document.querySelector('#billboard .next-up-all')?.checkVisibility() }; })()`;
    const d0 = await w.evaluate(state);
    check('desktop: the billboard starts on the next event, its "1 of N" and "All N events" match the Events tab count, and only that event can take focus', d0.n >= 2 && d0.i === 0 && d0.count === (d0.n === d0.tabCount ? `1 of ${d0.n}` : `1 of ${d0.n} · next ${d0.n} of ${d0.tabCount}`) && d0.allText === `All ${d0.tabCount} events →` && d0.tabbable === 1 && d0.all && d0.live === 'off', JSON.stringify(d0));
    await w.evaluate(`document.querySelector('#billboard .bb-next').click()`);
    const d1 = await w.evaluate(state);
    check('desktop: Next shows the second event', d1.i === 1 && d1.count === `2 of ${d1.n}` && d1.title !== d0.title, JSON.stringify(d1));
    await w.evaluate(`document.querySelector('#billboard .bb-prev').click(); document.querySelector('#billboard .bb-prev').click()`);
    const d2 = await w.evaluate(state);
    check('desktop: Previous wraps around to the last event', d2.i === d2.n - 1, JSON.stringify(d2));
    await w.evaluate(`document.querySelector('#billboard .bb-pause').click()`);
    const d3 = await w.evaluate(state);
    check('desktop: Pause stops the rotation, turns into Play, and lets screen readers hear changes', d3.paused === 'Play' && d3.live === 'polite', JSON.stringify(d3));
    await w.close();

    // Rotates on its own (short wait), but not for visitors who ask for reduced motion.
    const r1 = await openPage(H, { width: 1280, height: 900 });
    await r1.evaluate(`document.querySelector('#billboard').dispatchEvent(new Event('mouseleave'))`);
    await sleep(7600);
    const moved = await r1.evaluate(state);
    check('desktop: the billboard moves to the next event after about 7 seconds', moved.i === 1, JSON.stringify(moved));
    await r1.close();
    const rm = await openPage(H, { width: 1280, height: 900, reducedMotion: true });
    await sleep(7600);
    const still = await rm.evaluate(state);
    check('reduced motion: the billboard starts paused and stays on the first event', still.i === 0 && still.paused === 'Play', JSON.stringify(still));
    await rm.close();
  }

  // 11i. "Has an off-base office" pill on the home page.
  {
    const p = await openPage(H, { width: 390 });
    const want = hill.filter((e) => e.worksite?.offBase?.length).length;
    await p.evaluate(click('.chip[data-where="off"]'));
    const r = await p.evaluate(`({ shown: [...document.querySelectorAll('#list > li')].filter(li => !li.hidden).map(li => li.querySelector('.card').dataset.off === '1'), url: location.search, pressed: document.querySelector('.chip[data-where="off"]').getAttribute('aria-pressed'), where: document.querySelector('#list > li:not([hidden]) .where')?.textContent || '', label: document.getElementById('where-value').textContent, open: document.getElementById('where-menu').open })`);
    check('home: Where "Has an off-base office" shows only employers with an office in town, labels the button, and goes in the URL', r.shown.length === want && r.shown.every(Boolean) && r.url.includes('where=off') && r.pressed === 'true' && /Office/.test(r.where) && r.label === 'Off-Base Office' && !r.open, JSON.stringify({ n: r.shown.length, want, url: r.url, where: r.where }));
    await p.close();
  }

  // 11i2. "Veteran-Owned" button: only SBA-certified employers, labeled on their cards, in the URL, and off again.
  {
    const want = hill.filter((e) => e.vetOwned).length;
    const p = await openPage(H, { width: 320, height: 640 });
    await p.evaluate(click('button[data-vet]'));
    const on = await p.evaluate(`({ shown: [...document.querySelectorAll('#list > li')].filter(li => !li.hidden).map(li => ({ vet: li.querySelector('.card').dataset.vet === '1', tag: li.querySelector('.vet-tag')?.textContent || '' })), url: location.search, pressed: document.querySelector('button[data-vet]').getAttribute('aria-pressed'), h: Math.round(document.querySelector('button[data-vet]').getBoundingClientRect().height), sw: document.documentElement.scrollWidth, reset: !document.getElementById('reset').hidden })`);
    check('home: "Veteran-Owned" shows only the SBA-certified employers, each labeled, goes in the URL, fits 320 px', want > 0 && on.shown.length === want && on.shown.every((x) => x.vet && x.tag === 'Veteran-Owned') && on.url.includes('owner=vet') && on.pressed === 'true' && on.h >= 44 && on.sw <= 320 && on.reset, JSON.stringify({ n: on.shown.length, want, url: on.url, h: on.h, sw: on.sw }));
    await p.evaluate(click('button[data-vet]'));
    const off = await p.evaluate(`({ n: [...document.querySelectorAll('#list > li')].filter(li => !li.hidden).length, url: location.search, pressed: document.querySelector('button[data-vet]').getAttribute('aria-pressed') })`);
    check('home: pressing "Veteran-Owned" again shows everyone', off.n === hill.length && !off.url.includes('owner') && off.pressed === 'false', JSON.stringify(off));
    await p.close();
    const s = await openPage(`${ORIGIN}/start/veteran/`, { width: 320, height: 640 });
    const r = await s.evaluate(`({ n: document.querySelectorAll('.vet-owned li').length, small: [...document.querySelectorAll('.vet-owned a, .vo-more a')].map(a => Math.round(a.getBoundingClientRect().height)).filter(h => h < 44), more: document.querySelector('.vo-more a')?.getAttribute('href') })`);
    check('start/veteran: lists every veteran-owned employer with 44 px links and a link to the filtered list', r.n === want && !r.small.length && r.more === '../../?owner=vet#results', JSON.stringify(r));
    await s.close();
    const f = await openPage(`${ORIGIN}/?owner=vet`, { width: 390 });
    const n = await f.evaluate(`[...document.querySelectorAll('#list > li')].filter(li => !li.hidden).length`);
    check('home: a shared ?owner=vet link opens with the filter on', n === want, `${n} of ${want}`);
    await f.close();
  }

  // 11i3. Veteran Start page in stages: each stage has a heading and its own list, in order.
  {
    const want = JSON.parse(await readFile(path.join(ROOT, 'data/paths.json'), 'utf8')).paths.find((p) => p.id === 'veteran').items.filter((it) => it.stage).map((it) => it.stage);
    const p = await openPage(`${ORIGIN}/start/veteran/`, { width: 320, height: 640 });
    const r = await p.evaluate(`[...document.querySelectorAll('.start-stage')].map(s => ({ h: s.querySelector('h2').textContent, n: s.querySelectorAll('.start-list > li').length }))`);
    check('start/veteran: stages show in order, each with a heading and at least one item', want.length >= 2 && r.length === want.length && r.every((x, i) => x.h === want[i] && x.n >= 1), JSON.stringify(r));
    await p.close();
  }

  // 11i4. Veteran "help first": closed by default, opens to the crisis line and local help, fits 320 px.
  {
    const p = await openPage(`${ORIGIN}/start/veteran/`, { width: 320, height: 640 });
    const closed = await p.evaluate(`({ n: document.querySelectorAll('details.help-first').length, open: document.querySelector('details.help-first')?.open, sh: Math.round(document.querySelector('.help-first > summary')?.getBoundingClientRect().height || 0) })`);
    await p.evaluate(`document.querySelector('.help-first > summary').click()`);
    const r = await p.evaluate(`({ items: document.querySelectorAll('.help-list > li').length, crisis: !!document.querySelector('.help-crisis a[href="tel:988"]'), sw: document.documentElement.scrollWidth, small: [...document.querySelectorAll('.help-list > li > a, .help-first .res-facts a, .help-crisis a, .help-tip a')].map(a => Math.round(a.getBoundingClientRect().height)).filter(h => h < 44) })`);
    const arrow = await p.evaluate(`(() => { const s = document.querySelector('.help-first > summary'); const c = s.querySelector('.chev'); const sb = s.getBoundingClientRect(); const cb = c.getBoundingClientRect(); return { right: sb.right - cb.right < 24, marker: getComputedStyle(s).display !== 'list-item', turned: getComputedStyle(c).transform !== 'none' }; })()`);
    check('start/veteran: "help first" has the site\'s right-side arrow (no ▶), turned when open', arrow.right && arrow.marker && arrow.turned, JSON.stringify(arrow));
    check('start/veteran: "help first" starts closed, opens to the crisis line and local help, 44 px links, fits 320 px', closed.n === 1 && !closed.open && closed.sh >= 44 && r.items >= 3 && r.crisis && r.sw <= 320 && !r.small.length, JSON.stringify({ closed, r }));
    await p.close();
  }

  // 11j. "Start here": the home row, and each situation page fits a small phone with 44 px links.
  {
    const startIds = JSON.parse(await readFile(path.join(ROOT, 'data/paths.json'), 'utf8')).paths.filter((p) => !p.href).map((p) => p.id);
    const home = await openPage(H, { width: 390 });
    await home.evaluate(`document.querySelector('#start-menu').open = true`);
    const row = await home.evaluate(`[...document.querySelectorAll('.start-chip')].map(a => { const b = a.getBoundingClientRect(); return { href: a.getAttribute('href'), h: Math.round(b.height) }; })`);
    check('home: "Start here" menu links every situation with 44 px items', row.length === startIds.length + 2 && row.every((x) => x.h >= 44) && row.some((x) => x.href.endsWith('cleared/')), JSON.stringify(row));
    await home.close();
    for (const id of startIds) {
      const p = await openPage(`${ORIGIN}/start/${id}/`, { width: 320, height: 640 });
      const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, h1: document.querySelectorAll('h1').length, items: document.querySelectorAll('.start-list > li').length, small: [...document.querySelectorAll('.start-list > li > a, .start-other a, .crumbs a, .site-footer a')].map(a => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim().slice(0, 30), h: Math.round(b.height), w: Math.round(b.width) }; }).filter(x => x.h < 44 || x.w < 44) })`);
      check(`start/${id}: fits 320 px, one h1, items listed, 44 px links`, r.sw <= 320 && r.h1 === 1 && r.items >= 3 && r.small.length === 0, JSON.stringify(r).slice(0, 300));
      await p.close();
    }
  }

  // 11k. Career moves page: fits a small phone; table of contents and nav links are 44 px.
  for (const [w, h] of [[320, 640], [390, 844]]) {
    const p = await openPage(`${ORIGIN}/career-moves/`, { width: w, height: h });
    const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, h1: document.querySelectorAll('h1').length, sections: document.querySelectorAll('main section').length, small: [...document.querySelectorAll('.toc a, .back-home, .site-footer a')].map(a => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim().slice(0, 30), h: Math.round(b.height), w: Math.round(b.width) }; }).filter(x => x.h < 44 || x.w < 44) })`);
    check(`career-moves: fits ${w} px, one h1, four sections, 44 px navigation links`, r.sw <= w && r.h1 === 1 && r.sections === 4 && r.small.length === 0, JSON.stringify(r).slice(0, 300));
    await p.close();
  }

  // 11h. Openings page: fits small phones, filters work, and still lists everything without JS.
  {
    const O = `${ORIGIN}/openings/`;
    for (const [w, h] of [[320, 640], [390, 844]]) {
      const p = await openPage(O, { width: w, height: h });
      const r = await p.evaluate(`({ sw: document.documentElement.scrollWidth, small: [...document.querySelectorAll('.op-title, .chip, .btn-save, #otype, #opay, .crumbs a, .site-footer a')].filter(a => a.getClientRects().length).map(a => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim().slice(0, 30), h: Math.round(b.height), w: Math.round(b.width) }; }).filter(x => x.h < 44 || x.w < 44) })`);
      check(`openings: no sideways scroll at ${w} px, and links, pills and menu are 44 px tap targets`, r.sw <= w && r.small.length === 0, JSON.stringify(r).slice(0, 300));
      await p.close();
    }
    const p = await openPage(O, { width: 390 });
    const info = await p.evaluate(`(() => {
      const rows = [...document.querySelectorAll('#olist > li')];
      const word = rows.length ? (rows[0].dataset.text.split(' ').find(x => x.length >= 4) || rows[0].dataset.text.split(' ')[0]) : '';
      return { total: rows.length, word, expect: rows.filter(r => (' ' + r.dataset.text + ' ').includes(' ' + word)).length,
        emp: rows[0]?.dataset.employer || '', empN: rows.filter(r => r.dataset.employer === rows[0]?.dataset.employer).length,
        type: document.querySelector('#otype option[value]:not([value=""])')?.value || '',
        newN: rows.filter(r => r.dataset.new === '1').length,
        links: rows.filter(r => /^https:\\/\\//.test(r.querySelector('.op-title')?.href || '')).length };
    })()`);
    const count = `document.querySelector('#ocount').textContent`;
    check('openings: the count matches the list, and every title links to an https posting or job board', (await p.evaluate(count)) === `${info.total} opening${info.total === 1 ? '' : 's'}` && info.links === info.total, JSON.stringify(info));
    if (info.total) {
      await p.evaluate(`(() => { const i = document.querySelector('#oq'); i.value = ${JSON.stringify(info.word)}; i.dispatchEvent(new Event('input')); })()`);
      await sleep(250);
      const c = await p.evaluate(`({ count: ${count}, shown: [...document.querySelectorAll('#olist > li')].filter(li => !li.hidden).length, url: location.search })`);
      check('openings: the filter box narrows the list and goes in the URL', c.shown >= 1 && c.shown >= info.expect && c.shown <= info.total && new RegExp(`^${c.shown} openings?( for “[^”]+”)?$`).test(c.count) && c.url.includes('q='), JSON.stringify({ ...c, ...info }));
      await p.evaluate(`document.querySelector('#oreset').click()`);
      {
        // The filter box uses the home page's search rules: endings ("mechanics" = "mechanic"),
        // "F35" = "F-35", and short words as whole words ("it" never matches "item").
        const n = async (q) => { await p.evaluate(`(() => { const i = document.querySelector('#oq'); i.value = ${JSON.stringify(q)}; i.dispatchEvent(new Event('input')); })()`); await sleep(250); return p.evaluate(`[...document.querySelectorAll('#olist > li')].filter(li => !li.hidden).map(li => li.dataset.text)`); };
        const mech = (await n('mechanic')).length, mechs = (await n('mechanics')).length;
        const f = (await n('f-35')).length, f2 = (await n('f35')).length;
        const it = await n('it');
        // "it" is a whole word, or one of its synonyms (network, cyber, information technology), never "item".
        const itOk = (t) => / (it|network\w*|cyber\w*|information technology) /.test(` ${t} `);
        await p.evaluate(`document.querySelector('#oreset').click()`);
        check('openings: filter box handles endings, "F35" and short words like the home search', mech === mechs && f === f2 && it.every(itOk), JSON.stringify({ mech, mechs, f, f2, it: it.length, itBad: it.filter((t) => !itOk(t)).slice(0, 3) }));
      }
      if (info.type) {
        await p.evaluate(`(() => { const s = document.querySelector('#otype'); s.value = ${JSON.stringify(info.type)}; s.dispatchEvent(new Event('change')); })()`);
        const t = await p.evaluate(`({ shown: [...document.querySelectorAll('#olist > li')].filter(li => !li.hidden).map(li => li.dataset.types.split(' ').includes(${JSON.stringify(info.type)})), url: location.search })`);
        check('openings: the job-type menu shows only that type', t.shown.length > 0 && t.shown.every(Boolean) && t.url.includes(`type=${info.type}`), JSON.stringify({ n: t.shown.length, url: t.url }));
        await p.evaluate(`document.querySelector('#oreset').click()`);
      }
      const pays = await p.evaluate(`[...document.querySelectorAll('#opay option')].map(o => o.value).filter(Boolean)`);
      for (const v of pays.slice(0, 3)) {
        await p.evaluate(`document.querySelector('#oreset').click()`);
        const q = await p.evaluate(`(() => { const s = document.querySelector('#opay'); s.value = ${JSON.stringify(v)}; s.dispatchEvent(new Event('change'));
          const rows = [...document.querySelectorAll('#olist > li')];
          return { shown: rows.filter(li => !li.hidden).length, want: rows.filter(li => Number(li.dataset.pay || 0) >= ${Number(v)}).length, none: rows.filter(li => !li.dataset.pay).length,
            note: document.querySelector('#opaynote').hidden ? '' : document.querySelector('#opayhidden').textContent, option: s.selectedOptions[0].textContent, url: location.search, sw: document.documentElement.scrollWidth }; })()`);
        check(`openings: the pay menu (${v}) shows only ranges that reach it, and says how many list no pay`, q.shown > 0 && q.shown === q.want && q.option.includes(`(${q.want})`) && q.url === `?pay=${v}` && (q.none ? q.note.startsWith(`${q.none} more`) : q.note === '') && q.sw <= 390, JSON.stringify(q));
      }
      if (pays.length) await p.evaluate(`document.querySelector('#oreset').click()`);
      await p.evaluate(`document.querySelector('#onew').click()`);
      const n = await p.evaluate(`[...document.querySelectorAll('#olist > li')].filter(li => !li.hidden).length`);
      const emptyShown = await p.evaluate(`!document.querySelector('#oempty').hidden`);
      check('openings: "New this week" shows only new openings (or the empty message)', info.newN ? n === info.newN : n === 0 && emptyShown, `${n} shown, ${info.newN} new`);
      await p.close();
      const e = await openPage(`${O}?employer=${encodeURIComponent(info.emp)}`, { width: 390 });
      const er = await e.evaluate(`({ shown: [...document.querySelectorAll('#olist > li')].filter(li => !li.hidden).length, label: document.querySelector('#oemployer').hidden ? null : document.querySelector('#oemployer-name').textContent })`);
      check('openings: ?employer= (from an employer page) shows only that employer', er.shown === info.empN && !!er.label, JSON.stringify(er));
      await e.close();
    } else {
      check('openings: with no openings read, the page says so and points to the directory', await p.evaluate(`/couldn’t be read today/.test(document.querySelector('.tagline').textContent)`));
      await p.close();
    }
    const nj = await openPage(O, { width: 390, js: false });
    const r = await nj.evaluate(`({ rows: [...document.querySelectorAll('#olist > li')].filter(li => li.getClientRects().length).length, filters: document.querySelector('.op-filters').getClientRects().length > 0 })`);
    check('openings no-JS: every opening shows and the filters are hidden', r.rows === info.total && !r.filters, JSON.stringify(r));
    await nj.close();
    // Clearance chip and the /cleared/ page.
    const cl = await openPage(`${O}?clearance=1`, { width: 390 });
    const cr = await cl.evaluate(`({ shown: [...document.querySelectorAll('#olist > li')].filter(li => !li.hidden).map(li => li.dataset.clearance === '1'), all: document.querySelectorAll('#olist > li[data-clearance="1"]').length, pressed: document.querySelector('#oclearance')?.getAttribute('aria-pressed') })`);
    // With no openings in the build there's no list, so the filter script has nothing to do.
    check('openings: ?clearance=1 shows only titles that mention a clearance', info.total === 0 || (cr.pressed === 'true' && cr.shown.every(Boolean) && cr.shown.length === cr.all), JSON.stringify({ n: cr.shown.length, all: cr.all, total: info.total }));
    await cl.close();
    for (const [w, h] of [[320, 640], [390, 844]]) {
      const c = await openPage(`${ORIGIN}/cleared/`, { width: w, height: h });
      const r = await c.evaluate(`({ sw: document.documentElement.scrollWidth, h1: document.querySelector('h1')?.textContent, small: [...document.querySelectorAll('.op-title, .btn-jobs, .cl-employers a, .crumbs a, .site-footer a')].filter(a => a.getClientRects().length).map(a => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim().slice(0, 30), h: Math.round(b.height), w: Math.round(b.width) }; }).filter(x => x.h < 44 || x.w < 44) })`);
      check(`cleared page: fits ${w} px, with 44 px links`, r.sw <= w && r.h1 === 'Have a Security Clearance?' && r.small.length === 0, JSON.stringify(r).slice(0, 300));
      await c.close();
    }
    const home = await openPage(H, { width: 390 });
    check('home hero links to the Openings page', await home.evaluate(`!!document.querySelector('.hero a.openings-btn[href$="openings/"]')`));
    await home.close();
  }

  // 11l. Resume screen checker (only when site.json turns it on): runs both examples on small phones,
  // with no sideways scroll, 44 px buttons and AA contrast in both themes.
  const RC = `${ORIGIN}/resume-check/`;
  const hasChecker = await stat(path.join(DIST, 'resume-check', 'index.html')).then(() => true, () => false);
  if (hasChecker) {
    const runExample = (mode) => `(async () => {
      document.querySelector('input[name=mode][value=${mode}]').click();
      document.querySelector('#rc-example').click();
      await new Promise((r) => setTimeout(r, 150));
      const out = document.querySelector('#rc-results');
      return {
        sw: document.documentElement.scrollWidth, h1: document.querySelectorAll('h1').length,
        form: !document.querySelector('#rc-form').hidden, shown: !out.hidden,
        boxes: out.querySelectorAll('.rc-box').length, ring: !!out.querySelector('.rc-ring'),
        spec: !!out.querySelector('.rc-spec'), chips: out.querySelectorAll('.rc-chip').length,
        small: [...document.querySelectorAll('.rc-btn, .rc-mode label, .crumbs a, .site-footer a')].filter((a) => a.getClientRects().length).map((a) => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim().slice(0, 30), h: Math.round(b.height), w: Math.round(b.width) }; }).filter((x) => x.h < 44 || x.w < 44),
      };
    })()`;
    for (const [w, h] of [[320, 640], [390, 844]]) {
      const p = await openPage(RC, { width: w, height: h });
      const c = await p.evaluate(runExample('contractor'));
      check(`resume checker: contractor example runs at ${w} px with no sideways scroll and 44 px buttons`, c.sw <= w && c.h1 === 1 && c.form && c.shown && c.ring && c.boxes >= 4 && c.chips > 3 && c.small.length === 0, JSON.stringify(c).slice(0, 300));
      const f = await p.evaluate(runExample('federal'));
      check(`resume checker: federal example shows the specialized experience paragraph at ${w} px`, f.sw <= w && f.shown && f.spec && f.boxes >= 5, JSON.stringify(f).slice(0, 300));
      await p.close();
    }
    {
      const p = await openPage(RC, { width: 390, js: false });
      const r = await p.evaluate(`({ form: !!document.querySelector('#rc-form:not([hidden])'), note: document.querySelector('#rc-noscript').getClientRects().length > 0 })`);
      check('resume checker without JavaScript: says it needs JavaScript instead of showing a dead form', !r.form && r.note, JSON.stringify(r));
      await p.close();
    }
    const rcSels = "const sels = ['h1', '.tagline', '.crumbs a', '.rc-privacy', '.rc-preview', '.rc-hint', '.rc-mode legend', '.rc-mode label', '.rc-field label', '.rc-btn', '.rc-score h2', '.rc-score p', '.rc-check strong', '.rc-check p', '.rc-chip', '.rc-tag', '.rc-near li', '.rc-spec', 'mark.rc-y', 'mark.rc-n', '.rc-honesty', '.rc-faq summary', '.site-footer p', '.site-footer a'];";
    const RC_CONTRAST = CONTRAST.replace(/const sels = \[[^\]]*\];/, rcSels);
    for (const scheme of ['light', 'dark']) {
      for (const mode of ['contractor', 'federal']) {
        const p = await openPage(RC, { width: 390, scheme });
        await p.evaluate(runExample(mode));
        const res = await p.evaluate(RC_CONTRAST);
        const bad = res.filter((x) => !x.ok);
        check(`resume checker contrast WCAG AA, ${mode} results, ${scheme} theme`, bad.length === 0 && res.length > 30, bad.length ? [...new Map(bad.map((b) => [b.sel, b])).values()].map((b) => `${b.sel} ${b.ratio}:1`).join('; ') : `${res.length} elements`);
        await p.close();
      }
    }
  }

  // 11i-2. Openings rows (Jan 1, 2027): from 768px Share and Save sit top right of each row, beside the
  // title, and the three filter menus share one row; on phones the buttons stay under the job.
  {
    const O = `${ORIGIN}/openings/`;
    const d = await openPage(O, { width: 1280 });
    const rows = await d.evaluate(`document.querySelectorAll('#olist > li .btn-save').length`);
    if (rows) {
      const r = await d.evaluate(`(() => { const li = document.querySelector('#olist > li'); const t = li.querySelector('.op-title').getBoundingClientRect(), s = li.querySelector('.btn-share-sm').getBoundingClientRect(), v = li.querySelector('.btn-save').getBoundingClientRect();
        const sel = ['#otype', '#okind', '#opay'].map((id) => document.querySelector(id)).filter(Boolean).map((e) => Math.round(e.getBoundingClientRect().top));
        return { beside: s.top < t.bottom && s.left >= t.right - 1 && v.left > s.left, oneRow: sel.length < 2 || sel.every((y) => Math.abs(y - sel[0]) < 4), sel }; })()`);
      const m = await openPage(O, { width: 390 });
      const q = await m.evaluate(`(() => { const li = document.querySelector('#olist > li'); return li.querySelector('.btn-save').getBoundingClientRect().top >= li.querySelector('.op-title').getBoundingClientRect().bottom - 1; })()`);
      await m.close();
      check('Openings: Share and Save beside the title on laptops, under it on phones; the filter menus share one row', r.beside && r.oneRow && q, JSON.stringify({ r, q }));
    }
    await d.close();
  }

  // 11j. Saved jobs and searches: kept in this browser only, and the Saved page reads them back.
  {
    const O = `${ORIGIN}/openings/`;
    const KEY = 'workathill.saved.v1';
    const p = await openPage(O, { width: 390 });
    const total = await p.evaluate(`document.querySelectorAll('#olist > li').length`);
    if (total) {
      const r = await p.evaluate(`(() => {
        const rows = [...document.querySelectorAll('#olist > li')];
        const b = rows[0].querySelector('.btn-save');
        b.click();
        const d = JSON.parse(localStorage.getItem('${KEY}'));
        return { buttons: rows.filter(li => li.querySelector('.btn-save')).length, ids: new Set(rows.map(li => li.dataset.id)).size, pressed: b.getAttribute('aria-pressed'), name: b.textContent,
          saved: d.jobs.length, sameId: d.jobs[0].id === rows[0].dataset.id, link: document.querySelector('[data-saved-link]').hidden ? '' : document.querySelector('[data-saved-link]').textContent,
          searchBtn: document.querySelector('#osave').hidden };
      })()`);
      check('saved: every opening has a Save button with its own id, and saving one stores it and shows the Saved link', r.buttons === total && r.ids === total && r.pressed === 'true' && r.saved === 1 && r.sameId && r.link.includes('(1)') && /^Saved: /.test(r.name) && r.searchBtn, JSON.stringify(r));
      const type = await p.evaluate(`document.querySelector('#otype option[value]:not([value=""])').value`);
      await p.evaluate(`(() => { const s = document.querySelector('#otype'); s.value = ${JSON.stringify(type)}; s.dispatchEvent(new Event('change')); document.querySelector('#osave').click(); })()`);
      const s = await p.evaluate(`(() => { const d = JSON.parse(localStorage.getItem('${KEY}')); const b = document.querySelector('#osave');
        return { n: d.searches.length, query: d.searches[0]?.query, label: d.searches[0]?.label, seen: d.searches[0]?.seen.length, shown: [...document.querySelectorAll('#olist > li')].filter(li => !li.hidden).length, pressed: b.getAttribute('aria-pressed'), text: b.textContent }; })()`);
      check('saved: "Save this search" stores the filters, a label and every opening it shows as seen', s.n === 1 && s.query === `type=${type}` && s.label && !/\(\d+\)/.test(s.label) && s.seen === s.shown && s.pressed === 'true' && s.text === 'Search Saved', JSON.stringify(s));
      // Pretend two of those openings appeared since the last look.
      await p.evaluate(`(() => { const d = JSON.parse(localStorage.getItem('${KEY}')); d.searches[0].seen = d.searches[0].seen.slice(2); localStorage.setItem('${KEY}', JSON.stringify(d)); })()`);
      await p.close();
      const sv = await openPage(`${ORIGIN}/saved/`, { width: 390 });
      await sleep(400);
      const v = await sv.evaluate(`({ searches: [...document.querySelectorAll('#saved-searches > li')].map(li => li.textContent), jobs: document.querySelectorAll('#saved-jobs > li').length,
        link: document.querySelector('.saved-open')?.getAttribute('href'), offline: !document.querySelector('[data-state="offline"]').hidden })`);
      check('saved page: lists the saved search with today\'s count and what\'s new, and the saved job', v.searches.length === 1 && v.searches[0].includes(`${s.shown} opening`) && v.searches[0].includes('2 new since your last look') && v.jobs === 1 && v.link.endsWith(`openings/?type=${type}`) && !v.offline, JSON.stringify(v));
      await sv.close();
      const back = await openPage(`${O}?type=${type}`, { width: 390 });
      const m = await back.evaluate(`({ tagged: document.querySelectorAll('#olist .op-seen-new').length, seen: JSON.parse(localStorage.getItem('${KEY}')).searches[0].seen.length })`);
      check('saved: opening a saved search tags the 2 new openings, then remembers them as seen', m.tagged === 2 && m.seen === s.shown, JSON.stringify(m));
      await back.close();
      for (const [w, h] of [[320, 640], [390, 844]]) {
        const q = await openPage(`${ORIGIN}/saved/`, { width: w, height: h });
        await sleep(400);
        const r2 = await q.evaluate(`({ sw: document.documentElement.scrollWidth, h1: document.querySelector('h1').textContent, small: [...document.querySelectorAll('#saved-app button, .saved-open, .saved-job, .crumbs a')].filter(a => a.getClientRects().length).map(a => { const b = a.getBoundingClientRect(); return { t: a.textContent.trim().slice(0, 30), h: Math.round(b.height), w: Math.round(b.width) }; }).filter(x => x.h < 44 || x.w < 44), noindex: !!document.querySelector('meta[name="robots"][content="noindex"]') })`);
        check(`saved page: fits ${w} px with 44 px buttons, and stays out of search engines`, r2.sw <= w && r2.h1 === 'Your Saved Jobs and Searches' && r2.small.length === 0 && r2.noindex, JSON.stringify(r2).slice(0, 300));
        await q.close();
      }
      const rm = await openPage(`${ORIGIN}/saved/`, { width: 390 });
      await sleep(400);
      await rm.evaluate(`[...document.querySelectorAll('.saved-remove')].forEach(b => b.click())`);
      await rm.evaluate(`document.querySelector('.saved-remove')?.click()`);
      const e = await rm.evaluate(`({ d: JSON.parse(localStorage.getItem('${KEY}')), noJobs: !document.querySelector('[data-state="nojobs"]').hidden, noSearches: !document.querySelector('[data-state="nosearches"]').hidden })`);
      check('saved page: Remove deletes each item and the page says how to save new ones', e.d.jobs.length === 0 && e.d.searches.length === 0 && e.noJobs && e.noSearches, JSON.stringify(e));
      await rm.evaluate(`localStorage.removeItem('${KEY}')`);
      await rm.close();
    } else {
      check('saved: with no openings in the build, the Saved page still loads', true);
      await p.close();
    }
    const nj = await openPage(`${ORIGIN}/saved/`, { width: 390, js: false });
    const r3 = await nj.evaluate(`({ note: document.querySelector('.saved-nojs').getClientRects().length > 0, ready: document.querySelector('[data-state="ready"]').getClientRects().length > 0 })`);
    check('saved page without JavaScript: says saving needs it and points to Openings', r3.note && !r3.ready, JSON.stringify(r3));
    await nj.close();
  }

  // Every page, once more, then: nothing on the site may trip the Content-Security-Policy.
  for (const rel of ['', 'employers/', `employers/${hill[0].id}/`, 'jobs/', 'jobs/aircraft-mechanic/', 'programs/f-35/', 'openings/', 'openings/?type=engineering&new=1&clearance=1', 'future-jobs/', 'cleared/', 'saved/', 'start/veteran/', 'start/trades/', 'career-moves/', 'how-hiring-works/', 'get-trained/', 'building/', 'news/', ...(existsSync(path.join(DIST, 'hiring-report', 'index.html')) ? ['hiring-report/'] : []), 'job-fairs/', 'about/?topic=fix&company=Boeing', 'privacy/', 'thanks/', ...(hasChecker ? ['resume-check/'] : [])]) {
    const p = await openPage(`${ORIGIN}/${rel}`, { width: 390 });
    await sleep(300);
    await p.close();
  }
  check('no Content-Security-Policy violations on any page', cspViolations.length === 0, cspViolations.slice(0, 5).join(' | '));
} catch (err) {
  failures++;
  console.error('FAIL  verify crashed:', err);
} finally {
  clearTimeout(hardStop);
  await cleanup();
}

console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
process.exit(failures ? 1 : 0);
