// Before/after pictures of the pages a pull request changes, as one self-contained HTML file.
// Used by .github/workflows/pr-screenshots.yml. Node 22+ built-ins only, plus Chrome.
// Usage: node scripts/pr-screenshots.mjs --before DIR --after DIR --out FILE [--sample] [--summary FILE]
//   DIR       two builds made the same way (--no-careers --no-events), so only the change differs
//   --sample  also picture the key pages, even if nothing on them changed
//   --summary writes {"shown":n,"changed":n,"removed":n} for the pull request comment
//   CHROME=/path/to/chrome and CHROME_FLAGS as in verify-page.mjs
import http from 'node:http';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchChrome } from './lib/chrome.mjs';

export const MAX_PAGES = 10;
// Pictured when a shared file (styles, scripts) changes, since that can touch every page.
export const KEY_PAGES = ['', 'employers/', 'employers/northrop-grumman/', 'openings/', 'news/', 'get-trained/', 'job-fairs/', 'how-hiring-works/'];
// Heights are capped so a picture stays under WebP's 16,383 px limit.
const SIZES = [
  { name: 'Phone', width: 390, height: 844, scale: 1.5, max: 10_000, mobile: true },
  { name: 'Desktop', width: 1280, height: 900, scale: 1, max: 10_000, mobile: false },
];
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
const GA_BLOCK = ['*googletagmanager.com*', '*google-analytics.com*', '*analytics.google.com*'];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Every file under dir, as a map of relative path → contents. */
export async function readTree(dir, rel = '') {
  const out = new Map();
  for (const e of await readdir(path.join(dir, rel), { withFileTypes: true })) {
    const p = path.posix.join(rel, e.name);
    if (e.isDirectory()) for (const [k, v] of await readTree(dir, p)) out.set(k, v);
    else out.set(p, await readFile(path.join(dir, p)));
  }
  return out;
}

const pageOf = (file) => (file === 'index.html' ? '' : file.endsWith('/index.html') ? file.slice(0, -'index.html'.length) : file);
const fileOf = (page) => (page === '' || page.endsWith('/') ? `${page}index.html` : page);

/** Compares two builds: which pages are different or new, which are gone, and whether a shared file changed. */
export function comparePages(before, after) {
  const same = (f) => before.has(f) && Buffer.compare(before.get(f), after.get(f)) === 0;
  const changed = [...after.keys()].filter((f) => f.endsWith('.html') && !same(f)).map(pageOf).sort();
  const removed = [...before.keys()].filter((f) => f.endsWith('.html') && !after.has(f)).map(pageOf).sort();
  const shared = [...after.keys()].some((f) => /\.(css|js|svg)$/.test(f) && !same(f));
  return { changed, removed, shared };
}

/** Up to max pages, one of each kind first (one employer page, one job type…), so a sitewide change shows variety. */
export function pickPages({ changed, shared }, all, { max = MAX_PAGES, sample = false } = {}) {
  const kinds = new Map();
  for (const p of changed) {
    // "employers/boeing/" and "employers/saic/" are one kind; "news/" and "about/" are each their own.
    const parts = p.split('/').filter(Boolean);
    const kind = parts.length > 1 ? `${parts[0]}/*` : p;
    kinds.set(kind, [...(kinds.get(kind) || []), p]);
  }
  const key = KEY_PAGES.filter((p) => all.has(fileOf(p)));
  const first = [...kinds.values()].map((list) => list.find((p) => key.includes(p)) ?? list[0]);
  const order = [
    ...key.filter((p) => first.includes(p)),
    ...first,
    ...(shared || sample ? key : []),
    ...changed,
  ];
  return [...new Set(order)].slice(0, max);
}

const label = (page) => (page === '' ? 'Home' : `/${page}`);

/** The finished file. Before and after share one scrolling frame: swipe sideways to compare the same spot. */
export function renderReport({ shots, changed, removed }) {
  const img = (src, name) => (src
    ? `<figure><figcaption>${name}</figcaption><img src="data:image/webp;base64,${src}" alt="${name}"></figure>`
    : `<figure><figcaption>${name}</figcaption><p>This page is new.</p></figure>`);
  const looksSame = (s) => s.sizes.every((x) => x.before === x.after);
  const sections = [...shots].sort((a, b) => looksSame(a) - looksSame(b)).map((s) => {
    const views = looksSame(s)
      ? `<p>No visible difference in the pictures.</p><details><summary>Show the page</summary>${s.sizes.map((x) => `<h3>${x.name}</h3><div class="frame">${img(x.after, 'Now')}</div>`).join('')}</details>`
      : s.sizes.map((x) => (x.before === x.after
        ? `<h3>${x.name}</h3><p>No visible difference.</p>`
        : `<h3>${x.name}</h3><div class="frame">${img(x.before, 'Before')}${img(x.after, 'After')}</div>`)).join('');
    return `<section><h2>${esc(label(s.page))}</h2>${views}</section>`;
  }).join('\n');
  const pictured = new Set(shots.map((s) => s.page));
  const rest = changed.filter((p) => !pictured.has(p));
  const list = (title, items) => (items.length ? `<details><summary>${title} (${items.length})</summary><ul>${items.map((p) => `<li>${esc(label(p))}</li>`).join('')}</ul></details>` : '');
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Before and After</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;margin:0 auto;max-width:2700px;padding:16px;color:#14202e;background:#fff}
h2{margin:32px 0 4px;padding-top:16px;border-top:2px solid #14202e;overflow-wrap:anywhere}
h3{margin:16px 0 4px}
.frame{display:flex;gap:12px;align-items:flex-start;overflow:auto;max-height:80vh;border:1px solid #8a94a0;background:#e8ebee;padding:0 8px 8px}
figure{margin:0;flex:none}
figcaption{position:sticky;top:0;background:#14202e;color:#fff;padding:4px 8px;font-weight:700}
img{display:block;height:auto}
section h3:nth-of-type(1)+.frame img{width:min(390px,84vw)}
section h3:nth-of-type(2)+.frame img{width:min(1280px,170vw)}
summary{cursor:pointer;padding:8px 0}
</style></head><body>
<h1>Before and After</h1>
<p>Swipe sideways inside a frame to compare. Live job openings and calendar events are left out of these pictures, so those lists look empty or short.</p>
${sections}
${list('Changed pages not pictured', rest)}
${list('Pages removed', removed)}
</body></html>
`;
}

async function serve(tree) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1);
    p = fileOf(p);
    const body = tree.get(p);
    if (!body) return res.writeHead(404).end('not found');
    res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }).end(body);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

async function shoot(chrome, url, size) {
  const { targetId } = await chrome.send('Target.createTarget', { url: 'about:blank' });
  try {
    const { sessionId } = await chrome.send('Target.attachToTarget', { targetId, flatten: true });
    const s = (m, p) => chrome.send(m, p, sessionId);
    await s('Page.enable');
    await s('Network.enable');
    await s('Network.setBlockedURLs', { urls: GA_BLOCK });
    await s('Emulation.setDeviceMetricsOverride', { width: size.width, height: size.height, deviceScaleFactor: size.scale, mobile: size.mobile });
    // Reduced motion: the runway jet stands still, so two pictures of the same page match.
    await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }, { name: 'prefers-reduced-motion', value: 'reduce' }] });
    const loaded = chrome.waitFor(sessionId, 'Page.loadEventFired', 30_000);
    loaded.catch(() => {});
    await s('Page.navigate', { url });
    await loaded;
    await new Promise((r) => setTimeout(r, 300));
    const { cssContentSize } = await s('Page.getLayoutMetrics');
    const { data } = await s('Page.captureScreenshot', {
      format: 'webp', quality: 70, captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: size.width, height: Math.min(Math.ceil(cssContentSize.height), size.max), scale: 1 },
    });
    return data;
  } finally {
    await chrome.send('Target.closeTarget', { targetId });
  }
}

async function main(argv) {
  const arg = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
  const [beforeDir, afterDir, out] = ['--before', '--after', '--out'].map(arg);
  if (!beforeDir || !afterDir || !out) throw new Error('usage: pr-screenshots.mjs --before DIR --after DIR --out FILE [--sample] [--summary FILE]');
  const [before, after] = [await readTree(beforeDir), await readTree(afterDir)];
  const diff = comparePages(before, after);
  const pages = pickPages(diff, after, { sample: argv.includes('--sample') });
  const shots = [];
  if (pages.length) {
    const chrome = await launchChrome();
    const [old, now] = [await serve(before), await serve(after)];
    try {
      for (const page of pages) {
        const sizes = [];
        for (const size of SIZES) {
          sizes.push({
            name: size.name,
            before: before.has(fileOf(page)) ? await shoot(chrome, `${old.origin}/${page}`, size) : null,
            after: await shoot(chrome, `${now.origin}/${page}`, size),
          });
        }
        shots.push({ page, sizes });
        console.log(`✓ ${label(page)}`);
      }
    } finally {
      await chrome.close();
      old.close();
      now.close();
    }
    await mkdir(path.dirname(path.resolve(out)), { recursive: true });
    await writeFile(out, renderReport({ shots, ...diff }));
  }
  const summary = { shown: shots.length, changed: diff.changed.length, removed: diff.removed.length };
  if (arg('--summary')) await writeFile(arg('--summary'), JSON.stringify(summary));
  console.log(`${summary.changed} pages changed, ${summary.removed} removed, ${summary.shown} pictured`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
