// Weekly WARN layoff watch: new mass-layoff and closing notices filed with Utah Workforce Services that
// matter to Hill job seekers. A contractor that loses a Hill contract often files one, and the company
// that wins it often hires the same people, so these are leads for the employer list and for the
// Tuesday email (people who were just laid off, and openings that may follow).
// Source: https://jobs.utah.gov/employer/business/warnnotices.html (robots.txt allows it; checked first
// on every run, with an honest User-Agent). Settings: data/warn-watch.json.
// Writes a report for a person to review; nothing on the site changes. Node 20+ built-ins only.
// Usage: node scripts/warn-watch.mjs [--report warn.md] [--count count.txt] [--prev last-issue.md] [--html page.html]
//   count.txt gets the number of new notices worth a look. --prev is the last WARN watch issue body: its
//   hidden state keeps each notice "new" only once. --html reads a saved copy of the page instead of fetching.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { makeClient, decode } from './lib/careers.mjs';
import { normalizeName, makeMatcher, reviewedNames } from './find-employers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const USER_AGENT = 'WorkAtHill-WarnWatch/1.0 (+https://workathill.com)';
const DAY = 86_400_000;
const iso = (d) => d.toISOString().slice(0, 10);
const pad = (n) => String(n).padStart(2, '0');

// ---------- the page ----------

const cellText = (html) => decode(String(html).replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

/** "06/2/25" or "1/13/2026" -> "2025-06-02", or null. `year` (the table's heading) fills in a missing year. */
export function parseNoticeDate(s, year = null) {
  const m = String(s || '').trim().match(/^(\d{1,2})\/{1,2}(\d{1,2})(?:\/{1,2}(\d{2}|\d{4}))?$/);
  if (!m) return null;
  const mo = Number(m[1]);
  const d = Number(m[2]);
  let y = m[3] ? Number(m[3]) : year;
  if (!y) return null;
  if (y < 100) y += 2000;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}

/** Every notice on the page: [{ date, company, location, workers (number or null), year }], newest first. */
export function parseWarnPage(html) {
  const out = [];
  // Each year's table follows an <h2>YYYY</h2>; split on those headings so each row knows its year.
  const parts = String(html).split(/<h2[^>]*>\s*(\d{4})\s*<\/h2>/i);
  for (let i = 1; i < parts.length; i += 2) {
    const year = Number(parts[i]);
    for (const row of parts[i + 1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
      const cells = [...row[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => cellText(c[1]));
      if (cells.length < 4) continue;
      const date = parseNoticeDate(cells[0], year);
      if (!date || !cells[1]) continue;
      const workers = /^\d[\d,]*$/.test(cells[3]) ? Number(cells[3].replace(/,/g, '')) : null;
      out.push({ date, company: cells[1], location: cells[2], workers, year });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

/** A notice's identity across runs. */
export const noticeKey = (n) => `${n.date}|${normalizeName(n.company)}|${n.location.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;

// ---------- what matters to Hill ----------

const words = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
const hasPhrase = (w, phrase) => {
  const p = words(phrase);
  for (let i = 0; i + p.length <= w.length; i++) if (p.every((x, j) => w[i + j] === x)) return true;
  return false;
};

/** The Hill-area places a location names (Hill AFB, Northern Utah cities, the counties around the base). */
export function nearbyPlaces(location, places) {
  const w = words(location);
  return places.filter((p) => hasPhrase(w, p));
}

/** A matcher from company name to { name, onSite } for site employers, their aliases and reviewed candidates. */
export function companyMatcher({ employers, discoveryAliases = {}, reviewed = [] }) {
  const byId = new Map(employers.map((e) => [e.id, e.name]));
  const entries = [];
  for (const e of employers) {
    entries.push([normalizeName(e.name), { name: e.name, onSite: true }]);
    const inParens = String(e.name).match(/^([^(]+)\(/);
    if (inParens) entries.push([normalizeName(inParens[1]), { name: e.name, onSite: true }]);
    for (const a of e.aliases || []) if (a.length >= 4) entries.push([normalizeName(a), { name: e.name, onSite: true }]);
  }
  for (const [alias, id] of Object.entries(discoveryAliases)) if (byId.has(id)) entries.push([normalizeName(alias), { name: byId.get(id), onSite: true }]);
  for (const r of reviewed) entries.push([normalizeName(r), { name: r, onSite: false }]);
  return makeMatcher(entries);
}

/**
 * Sorts notices into what to look at:
 *   near      a Hill-area place is named
 *   company   a company on the site or reviewed in CANDIDATES.md, anywhere in Utah
 *   statewide no city named (could include Hill-area workers)
 *   other     the rest of Utah (listed folded, for the email's context only)
 * Each notice gets `places` and `match` added.
 */
export function classify(notices, { places, statewide, match }) {
  const out = { near: [], company: [], statewide: [], other: [] };
  for (const n of notices) {
    const x = { ...n, places: nearbyPlaces(n.location, places), match: match(n.company) };
    if (x.places.length) out.near.push(x);
    else if (x.match) out.company.push(x);
    else if (statewide.test(n.location)) out.statewide.push(x);
    else out.other.push(x);
  }
  return out;
}

// ---------- memory between runs ----------

const STATE_RE = /<!-- warn-watch-state (\{[\s\S]*?\}) -->/;

/** { noticeKey: 'YYYY-MM-DD first listed' } from the last report or issue body. */
export function readState(text) {
  const m = String(text || '').match(STATE_RE);
  if (!m) return {};
  try {
    const obj = JSON.parse(m[1]);
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  } catch {
    return {};
  }
}

/** Keeps keys for notices still inside the lookback window (older ones can never come back as new). */
export function nextState(prev, fresh, date, lookbackDays) {
  const cutoff = iso(new Date(Date.parse(date) - (lookbackDays + 30) * DAY));
  const out = {};
  for (const [k, v] of Object.entries(prev)) if (typeof v === 'string' && k.slice(0, 10) >= cutoff) out[k] = v;
  for (const n of fresh) out[noticeKey(n)] ??= date;
  return out;
}

// ---------- the report ----------

// Page text is someone else's: no markup, no links of its own, no @mentions.
const cell = (s) => String(s ?? '').replace(/[<>]/g, '').replace(/([|[\]\\`*_])/g, '\\$1').replace(/@/g, '&#64;').replace(/\s+/g, ' ').trim();
const workersCell = (n) => (n == null ? '?' : String(n));
const who = (m) => (!m ? '–' : m.onSite ? `On the site (${cell(m.name)})` : `Reviewed in CANDIDATES.md (${cell(m.name)})`);

export function renderReport({ near = [], company = [], statewide = [], other = [], date, url, state = {}, totalOnPage = 0 }) {
  const table = (rows, withPlace) => (rows.length
    ? [
      `| Notice date | Company | Location | Workers | Hill employer? |${withPlace ? ' Near Hill |' : ''}`,
      `|---|---|---|---|---|${withPlace ? '---|' : ''}`,
      ...rows.map((n) => `| ${n.date} | ${cell(n.company)} | ${cell(n.location)} | ${workersCell(n.workers)} | ${who(n.match)} |${withPlace ? ` ${n.places.map(cell).join(', ')} |` : ''}`),
    ].join('\n')
    : 'Nothing new.');
  return [
    `WARN watch for ${date}: new layoff and closing notices filed with [Utah Workforce Services](${url}) since the last check that matter to Hill job seekers.`,
    '',
    'Nothing here changes the site. What to do with a notice:',
    '- **A Hill contractor laying off** often means a contract ended or moved. Check who won the work (the weekly employer-leads and construction-watch issues, or USAspending): the new company may be hiring the same jobs. Add it to `data/employers.json` or `data/CANDIDATES.md`.',
    '- **For the Tuesday email:** a short, factual line is enough, such as "Laid off from [company]? Here are openings in the same kind of work" with a link to the matching job-type page, plus Workforce Services\' free layoff help (Rapid Response and dislocated worker services). Only what the notice says: no guesses about why.',
    '- **A company not on the site** near Hill may still be worth a look as an employer (its workers have Hill-type skills).',
    '',
    `## Near Hill (${near.length})`,
    'The notice names Hill AFB, a Northern Utah city, or a county around the base.',
    table(near, true),
    '',
    `## Hill companies elsewhere in Utah (${company.length})`,
    table(company, false),
    '',
    `## Statewide notices (${statewide.length})`,
    'No city named, so some of these workers may be near Hill.',
    table(statewide, false),
    '',
    `<details><summary>Rest of Utah, new this week (${other.length}), for context only</summary>`,
    '',
    other.length ? other.map((n) => `- ${n.date}: ${cell(n.company)}, ${cell(n.location)} (${workersCell(n.workers)})`).join('\n') : 'None.',
    '',
    '</details>',
    '',
    `Read ${totalOnPage} notices on the page. A notice counts as new once; the list of ones already reported is kept below.`,
    '',
    `<!-- warn-watch-state ${JSON.stringify(state)} -->`,
  ].join('\n');
}

// ---------- main ----------

async function main() {
  const arg = (name) => {
    const i = process.argv.indexOf(name);
    return i > -1 ? process.argv[i + 1] : null;
  };
  const read = async (rel) => JSON.parse(await readFile(path.join(ROOT, rel), 'utf8'));
  const cfg = await read('data/warn-watch.json');
  const locs = await read('data/locations.json');
  const { employers } = await read('data/employers.json');
  const discovery = await read('data/discovery.json');
  const candidates = await readFile(path.join(ROOT, 'data/CANDIDATES.md'), 'utf8').catch(() => '');

  const html = arg('--html')
    ? await readFile(arg('--html'), 'utf8')
    : await makeClient(globalThis.fetch, 30_000, USER_AGENT)(cfg.url);
  const notices = parseWarnPage(html);
  // An empty read means the page changed shape or was empty: fail so the run shows up red.
  if (!notices.length) {
    console.error('No notices found on the WARN page: has its layout changed? Check it in a browser and update parseWarnPage.');
    process.exit(1);
  }

  const today = new Date();
  const date = iso(today);
  const since = iso(new Date(today.getTime() - cfg.lookbackDays * DAY));
  const prevPath = arg('--prev');
  const prev = prevPath ? readState(await readFile(prevPath, 'utf8').catch(() => '')) : {};
  const fresh = notices.filter((n) => n.date >= since && !(noticeKey(n) in prev));

  const match = companyMatcher({ employers, discoveryAliases: discovery.aliases, reviewed: reviewedNames(candidates) });
  const places = [...locs.hillNames, ...locs.places, ...(cfg.places || [])];
  const groups = classify(fresh, { places, statewide: new RegExp(cfg.statewidePattern, 'i'), match });
  const state = nextState(prev, fresh, date, cfg.lookbackDays);
  const report = renderReport({ ...groups, date, url: cfg.url, state, totalOnPage: notices.length });
  const count = groups.near.length + groups.company.length + groups.statewide.length;
  if (arg('--report')) await writeFile(arg('--report'), report + '\n');
  if (arg('--count')) await writeFile(arg('--count'), `${count}\n`);
  console.log(report);
  console.log(`\n${count} new worth a look: ${groups.near.length} near Hill, ${groups.company.length} Hill companies elsewhere, ${groups.statewide.length} statewide; ${groups.other.length} elsewhere in Utah; ${notices.length} notices on the page`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
