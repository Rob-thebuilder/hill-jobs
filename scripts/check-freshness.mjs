// Weekly freshness check: is anything on the site likely out of date? Node 22 built-ins only.
// Usage: node scripts/check-freshness.mjs [--report report.md] [--today YYYY-MM-DD]
// Reads data/freshness.json:
//   watch      official pages behind facts on the site. "expect" phrases must still be on the page;
//              "alarm" phrases (like "announcement has closed") must not be. A page that can't be read
//              is listed under "Couldn't check", which alone doesn't open the issue.
//   reminders  dated jobs nothing can check automatically (due when today >= "next").
//   stale      listings whose "verified" month is more than N months old, per data file.
// Exit 1 when something needs a look (the workflow then opens or updates the "freshness" issue),
// exit 0 when nothing does, and exit 2 if the check itself crashed.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const UA = 'WorkAtHill-FreshnessCheck/1.0 (+https://workathill.com)';
const TIMEOUT_MS = 20_000;

let fetchImpl = (...a) => fetch(...a);
export const setFetch = (fn) => { fetchImpl = fn; }; // for tests
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: '-', mdash: '-' };
/** Visible text of an HTML page, lowercased, with entities decoded, quotes and dashes plain, spaces collapsed. */
export function pageText(html) {
  return String(html)
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―−]/g, '-')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}
const norm = (s) => pageText(s).trim();

/** One watched page against its phrases: { status: 'ok' | 'changed', missing: [], found: [] }. */
export function checkText(item, text) {
  const missing = (item.expect || []).filter((p) => !text.includes(norm(p)));
  const found = (item.alarm || []).filter((p) => text.includes(norm(p)));
  return { status: missing.length || found.length ? 'changed' : 'ok', missing, found };
}

async function getPage(url) {
  let last = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetchImpl(url, { redirect: 'follow', signal: ctl.signal, headers: { 'user-agent': UA, accept: 'text/html,application/xhtml+xml' } });
      const body = await res.text();
      if (res.ok) return { ok: true, html: body };
      last = `HTTP ${res.status}`;
      if (res.status === 404 || res.status === 410) return { ok: false, gone: true, why: last };
    } catch (e) {
      last = e.name === 'AbortError' ? 'timed out' : (e.cause?.code || e.message);
    } finally {
      clearTimeout(timer);
    }
    if (attempt < 2) await sleep(3000);
  }
  return { ok: false, why: last };
}

/** Every watched page: [{ item, status: 'ok'|'changed'|'gone'|'unreachable', detail }]. */
export async function runWatch(watch = []) {
  const out = [];
  for (const item of watch) {
    const page = await getPage(item.url);
    if (!page.ok) {
      out.push({ item, status: page.gone ? 'gone' : 'unreachable', detail: page.why });
      continue;
    }
    const r = checkText(item, pageText(page.html));
    const detail = [
      ...r.missing.map((p) => `no longer says "${p}"`),
      ...r.found.map((p) => `now says "${p}"`),
    ].join('; ');
    out.push({ item, status: r.status, detail });
  }
  return out;
}

/** Reminders due on `today` (YYYY-MM-DD), skipping any whose onlyIf doesn't match the site. */
export function dueReminders(reminders = [], today, site = {}) {
  return reminders.filter((r) => {
    if (r.onlyIf === 'resumeCheck:preview' && site?.resumeCheck?.status !== 'preview') return false;
    return typeof r.next === 'string' && r.next <= today;
  });
}

const monthIndex = (ym) => { const [y, m] = ym.split('-').map(Number); return y * 12 + (m - 1); };
/** Listings whose verified month (YYYY-MM) is more than `limits[file]` months before today. */
export function staleListings(files, limits = {}, today) {
  const now = monthIndex(today.slice(0, 7));
  const out = [];
  for (const [file, list] of Object.entries(files)) {
    const max = limits[file];
    if (!max) continue;
    for (const x of list || []) {
      if (!/^\d{4}-\d{2}$/.test(x.verified || '')) continue;
      const age = now - monthIndex(x.verified);
      if (age > max) out.push({ file, id: x.id, name: x.name || x.title || x.id, verified: x.verified, age });
    }
  }
  return out.sort((a, b) => b.age - a.age);
}

const fmtMonth = (ym) => new Date(`${ym}-01T12:00:00Z`).toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/** The issue body. `needsLook` is false when only unreachable pages (or nothing) came up. */
export function renderReport({ watch = [], due = [], stale = [], today }) {
  const changed = watch.filter((w) => w.status === 'changed' || w.status === 'gone');
  const unreachable = watch.filter((w) => w.status === 'unreachable');
  const okCount = watch.filter((w) => w.status === 'ok').length;
  const needsLook = changed.length + due.length + stale.length > 0;
  const lines = [`Freshness check, ${today}. ${needsLook ? 'Some things on the site may be out of date.' : 'Nothing on the site looks out of date.'}`, ''];
  if (changed.length) {
    lines.push(`## Facts that may have changed (${changed.length})`, '');
    for (const w of changed) {
      lines.push(`- [ ] **${w.item.what}**: ${w.status === 'gone' ? `the page is gone (${w.detail})` : w.detail}. [Open the page](${w.item.url})`);
      lines.push(`  Update: ${w.item.update}`);
    }
    lines.push('');
  }
  if (due.length) {
    lines.push(`## Reminders due (${due.length})`, '');
    for (const r of due) lines.push(`- [ ] **${r.what}** (due ${r.next}). ${r.how} Then move \`next\` in data/freshness.json forward ${r.everyMonths} month${r.everyMonths === 1 ? '' : 's'}.`);
    lines.push('');
  }
  if (stale.length) {
    lines.push(`## Listings not checked in a while (${stale.length})`, '');
    const shown = stale.slice(0, 40);
    for (const s of shown) lines.push(`- [ ] ${s.name} (\`data/${s.file}.json\`, id \`${s.id}\`): last verified ${fmtMonth(s.verified)}`);
    if (stale.length > shown.length) lines.push(`- …and ${stale.length - shown.length} more`);
    lines.push('', 'Re-check each listing against its own page, then set `verified` to the current month.', '');
  }
  if (unreachable.length) {
    lines.push(`## Couldn't check automatically (${unreachable.length})`, '');
    for (const w of unreachable) lines.push(`- ${w.item.what}: ${w.detail}. [Open it in a browser](${w.item.url})`);
    lines.push('');
  }
  lines.push(`Pages checked and unchanged: ${okCount} of ${watch.length}. Watch list and reminders: \`data/freshness.json\`.`);
  if (needsLook) lines.push('', 'This issue closes itself after a weekly check finds nothing due. The monthly Claude freshness task works through it and opens a pull request.');
  return { body: lines.join('\n') + '\n', needsLook };
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
  const today = arg('--today') || new Date().toLocaleDateString('en-CA', { timeZone: 'America/Denver' });
  const read = async (rel) => JSON.parse(await readFile(path.join(ROOT, rel), 'utf8'));
  const config = await read('data/freshness.json');
  const site = await read('data/site.json');
  const files = {
    employers: (await read('data/employers.json')).employers.filter((e) => e.base === 'hill'),
    resources: (await read('data/resources.json')).resources,
    programs: (await read('data/programs.json')).programs,
    training: (await read('data/training.json')).training,
    nearby: (await read('data/nearby.json')).employers,
  };
  const watch = await runWatch(config.watch);
  const due = dueReminders(config.reminders, today, site);
  const stale = staleListings(files, config.stale, today);
  const { body, needsLook } = renderReport({ watch, due, stale, today });
  const out = arg('--report');
  if (out) await writeFile(path.resolve(out), body);
  console.log(body);
  process.exit(needsLook ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(2);
  });
}
