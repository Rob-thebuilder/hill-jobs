// Weekly Construction watch: new construction at and near Hill AFB, for the Building at Hill page
// (/building/) and the Tuesday email. Writes a report for a person to review; nothing on the site changes.
// Sources (every request checks robots.txt first and identifies itself):
//   - USAspending.gov public API: construction contracts (PSC groups Y and Z) performed at Hill, ZIP 84056.
//   - SAM.gov Opportunities API: construction notices at Hill (future work). Only with SAM_API_KEY set.
//   - News feeds (RSS or Atom) in data/construction-sources.json: stories that mention Hill and building.
// Dollar amounts are removed from everything before the report is written: the issue is public, and
// contract values never go on the site (test/no-contract-dollars.test.mjs).
// Node 20+ built-ins only.
// Usage: node scripts/find-construction.mjs [--report watch.md] [--count count.txt] [--prev last-issue.md]
//   count.txt gets the number of new items. --prev is the last Construction watch issue body: its hidden
//   state keeps each item "new" only once. Env: SAM_API_KEY (optional; never printed).
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { makeClient, decode } from './lib/careers.mjs';
import { redactAmounts, usaspendingBodies } from './find-employers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const USER_AGENT = 'WorkAtHill-ConstructionWatch/1.0 (+https://workathill.com)';
const DAY = 86_400_000;
const iso = (d) => d.toISOString().slice(0, 10);

// Links whose address states an amount ("...-219-million-...") are left out of the public issue.
const AMOUNT_IN_URL = /\d[-.]?(?:million|billion)|defensedaily\.com\/contract-awards\//i;
const safeLink = (url) => (/^https:\/\/\S+$/.test(url || '') && !AMOUNT_IN_URL.test(url) ? url : null);

// ---------- USAspending: construction contracts performed at Hill ----------

/** The request body: same shape as the employer-leads search, limited to construction PSC groups. */
export function constructionBody(cfg, today = new Date()) {
  const base = usaspendingBodies({ days: cfg.days, primeZips: cfg.zips, subRecipientZips: [] }, today).primes;
  return { ...base, filters: { ...base.filters, psc_codes: { require: cfg.pscGroups.map((g) => ['Service', g]) } } };
}

export async function fromUsaspending(cfg, post, today = new Date()) {
  const body = constructionBody(cfg, today);
  const windowStart = body.filters.time_period[0].start_date;
  const rows = [];
  for (let page = 1; page <= (cfg.maxPages ?? 4); page++) {
    const res = await post(cfg.endpoint, { ...body, page });
    rows.push(...(res.results || []));
    if (!res.page_metadata?.hasNext) break;
  }
  // A contract modified recently can have started years ago; only newly started ones are news.
  return rows
    .filter((r) => (r['Start Date'] || '') >= windowStart && r['Recipient Name'])
    .map((r) => ({
      key: `usa:${r['Award ID'] || r.generated_internal_id}`,
      date: r['Start Date'],
      who: r['Recipient Name'],
      text: String(r.Description || 'Construction contract').slice(0, 140),
      url: r.generated_internal_id ? `https://www.usaspending.gov/award/${encodeURIComponent(r.generated_internal_id)}` : 'https://www.usaspending.gov/search',
    }));
}

// ---------- SAM.gov: construction notices at Hill (presolicitations, sources sought, awards) ----------

const mdy = (d) => `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}/${d.getUTCFullYear()}`;
export const SAM_TYPES = { p: 'Presolicitation', r: 'Sources sought', o: 'Solicitation', k: 'Combined synopsis/solicitation', s: 'Special notice', a: 'Award notice' };

/** The search URL, without the key (added only at request time, so it can't end up in a log). */
export function samUrl(cfg, today = new Date()) {
  const u = new URL(cfg.endpoint);
  u.searchParams.set('postedFrom', mdy(new Date(today.getTime() - (cfg.days ?? 14) * DAY)));
  u.searchParams.set('postedTo', mdy(today));
  u.searchParams.set('zip', cfg.zip);
  u.searchParams.set('ptype', cfg.noticeTypes.join(','));
  u.searchParams.set('limit', '200');
  return u;
}

export function samItems(json, cfg) {
  return (json?.opportunitiesData || [])
    .filter((o) => cfg.naicsPrefixes.some((p) => String(o.naicsCode || '').startsWith(p)))
    .map((o) => ({
      key: `sam:${o.noticeId || o.solicitationNumber || o.title}`,
      date: String(o.postedDate || '').slice(0, 10),
      who: o.type || SAM_TYPES[o.baseType] || 'Notice',
      text: String(o.title || '').slice(0, 140),
      url: /^https:\/\/sam\.gov\//.test(o.uiLink || '') ? o.uiLink : 'https://sam.gov/search/?index=opp',
    }));
}

// ---------- news feeds (RSS 2.0 or Atom) ----------

const tag = (xml, name) => {
  const m = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(xml);
  return m ? m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1') : '';
};

// Feeds often escape their HTML (&lt;p&gt;), so decode twice: once for the XML, once for the HTML inside.
const plain = (s) => decode(decode(s));

/** Items from an RSS or Atom feed: [{ title, url, date (YYYY-MM-DD or ''), summary }]. */
export function parseFeed(xml) {
  const blocks = [...String(xml).matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].map((m) => m[2]);
  return blocks.map((b) => {
    const href = /<link[^>]*\bhref="([^"]+)"/i.exec(b)?.[1];
    const url = decode(href || tag(b, 'link')).trim();
    const when = Date.parse(decode(tag(b, 'pubDate') || tag(b, 'published') || tag(b, 'updated') || tag(b, 'dc:date')));
    return {
      title: plain(tag(b, 'title')),
      url,
      date: Number.isNaN(when) ? '' : iso(new Date(when)),
      summary: plain(tag(b, 'description') || tag(b, 'summary') || '').slice(0, 400),
    };
  }).filter((i) => i.title && /^https:\/\//.test(i.url));
}

/** Stories that mention Hill and building something, from the last `days` days. */
export function newsItems(items, feedName, cfg, today = new Date()) {
  const hill = new RegExp(cfg.hillPattern, 'i');
  const build = new RegExp(cfg.buildPattern, 'i');
  const since = iso(new Date(today.getTime() - (cfg.newsDays ?? 45) * DAY));
  return items
    .filter((i) => (!i.date || i.date >= since) && hill.test(`${i.title} ${i.summary}`) && build.test(`${i.title} ${i.summary}`))
    .map((i) => ({ key: `news:${i.url}`, date: i.date, who: feedName, text: i.title.slice(0, 160), url: i.url, summary: i.summary }));
}

/** Which Building at Hill cards an item seems to be about, from the "watch" words. */
export function matchCards(item, watch = {}) {
  const t = `${item.text} ${item.summary || ''}`.toLowerCase();
  return Object.entries(watch).filter(([, words]) => words.some((w) => t.includes(w.toLowerCase()))).map(([id]) => id);
}

// ---------- memory between runs ----------

const STATE_RE = /<!-- construction-watch-state (\{[\s\S]*?\}) -->/;

/** { itemKey: 'YYYY-MM-DD first listed' } from the last report or issue body. */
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

/** Adds this run's new keys and drops ones first listed more than a year ago. */
export function nextState(prev, fresh, date) {
  const cutoff = iso(new Date(Date.parse(date) - 365 * DAY));
  const out = {};
  for (const [k, v] of Object.entries(prev)) if (typeof v === 'string' && v >= cutoff) out[k] = v;
  for (const i of fresh) out[i.key] ??= date;
  return out;
}

// ---------- the report ----------

// Feed text is someone else's: no markup, no links of its own, and no @mentions that would ping a GitHub user.
const cell = (s) => redactAmounts(s).replace(/[<>]/g, '').replace(/([|[\]\\`*_])/g, '\\$1').replace(/@/g, '&#64;').replace(/\s+/g, ' ').trim();
const linkCell = (url) => (safeLink(url) ? `[open](${url})` : '(link left out: its address states an amount)');

export function renderReport({ contracts = [], notices = [], news = [], samOn = false, failed = {}, watch = {}, date, state = {} }) {
  const table = (rows, head, row) => (rows.length ? `${head}\n${rows.map(row).join('\n')}` : 'Nothing new.');
  const cards = (i) => matchCards(i, watch).map((id) => `\`${id}\``).join(', ') || '–';
  const failures = Object.entries(failed);
  return [
    `Construction watch for ${date}: new construction at and near Hill since the last check, for the [Building at Hill](https://workathill.com/building/) page and the Tuesday email.`,
    '',
    'Nothing here is added automatically. To add or update a card, edit `data/construction.json` (no dollar figures or contract winners) and note the evidence in `data/CONSTRUCTION-REVIEW.md`. To post a story on the [News](https://workathill.com/news/) page and the home page preview, add it to `data/news.json` in your own words. To feature a project in an email, add its id to that week\'s `"building"` list in `data/newsletter-plan.json`.',
    '',
    `## News (${news.length})`,
    table(news, '| Date | Source | Headline | About card | Link |\n|---|---|---|---|---|', (i) => `| ${i.date || '?'} | ${cell(i.who)} | ${cell(i.text)} | ${cards(i)} | ${linkCell(i.url)} |`),
    '',
    `## New construction contracts at Hill (${contracts.length})`,
    'From USAspending.gov, which publishes Defense contracts about 90 days late. Builders and repair work, not new employers: a big one often means a new building is coming.',
    table(contracts, '| Started | Company | What | About card | Link |\n|---|---|---|---|---|', (i) => `| ${i.date} | ${cell(i.who)} | ${cell(i.text)} | ${cards(i)} | ${linkCell(i.url)} |`),
    '',
    `## Upcoming construction notices (${samOn ? notices.length : 'not set up'})`,
    samOn
      ? table(notices, '| Posted | Type | Title | About card | Link |\n|---|---|---|---|---|', (i) => `| ${i.date} | ${cell(i.who)} | ${cell(i.text)} | ${cards(i)} | ${linkCell(i.url)} |`)
      : 'SAM.gov notices (presolicitations and sources sought: work that is 1–3 years out) need a free SAM.gov API key. Add it as the `SAM_API_KEY` Actions secret to turn this on.',
    ...(failures.length ? ['', '## Sources that failed', ...failures.map(([k, v]) => `- ${cell(k)}: ${cell(v)}`)] : []),
    '',
    `<!-- construction-watch-state ${JSON.stringify(state)} -->`,
  ].join('\n');
}

// ---------- main ----------

async function main() {
  const arg = (name) => {
    const i = process.argv.indexOf(name);
    return i > -1 ? process.argv[i + 1] : null;
  };
  const cfg = JSON.parse(await readFile(path.join(ROOT, 'data/construction-sources.json'), 'utf8'));
  const client = makeClient(globalThis.fetch, 30_000, USER_AGENT);
  const today = new Date();
  const failed = {};

  let contracts = [];
  try {
    const post = (url, body) => client(url, { method: 'POST', json: true, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
    contracts = await fromUsaspending(cfg.usaspending, post, today);
  } catch (err) {
    failed.USAspending = err.message;
  }

  const key = process.env.SAM_API_KEY || '';
  let notices = [];
  if (key) {
    try {
      const u = samUrl(cfg.sam, today);
      u.searchParams.set('api_key', key);
      notices = samItems(await client(u.toString(), { json: true }), cfg.sam);
    } catch (err) {
      failed['SAM.gov'] = String(err.message).replaceAll(key, '[key]');
    }
  }

  let news = [];
  for (const f of cfg.feeds || []) {
    try {
      news.push(...newsItems(parseFeed(await client(f.url)), f.name, cfg, today));
    } catch (err) {
      failed[`${f.name} feed`] = err.message;
    }
  }
  // The same story can come from two feeds.
  news = [...new Map(news.map((i) => [i.key, i])).values()].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const prevPath = arg('--prev');
  const prev = prevPath ? readState(await readFile(prevPath, 'utf8').catch(() => '')) : {};
  const fresh = (list) => list.filter((i) => !(i.key in prev));
  const out = { contracts: fresh(contracts), notices: fresh(notices), news: fresh(news) };
  const date = iso(today);
  const total = out.contracts.length + out.notices.length + out.news.length;
  const state = nextState(prev, [...out.contracts, ...out.notices, ...out.news], date);
  const report = renderReport({ ...out, samOn: !!key, failed, watch: cfg.watch, date, state });
  if (arg('--report')) await writeFile(arg('--report'), report + '\n');
  if (arg('--count')) await writeFile(arg('--count'), `${total}\n`);
  console.log(report);
  console.log(`\n${total} new: ${out.news.length} news, ${out.contracts.length} contracts, ${key ? `${out.notices.length} SAM.gov notices` : 'SAM.gov off'}; ${Object.keys(failed).length} source(s) failed`);
  // Every source failing means the report says nothing useful: fail the run so it shows up red.
  const sources = 1 + (key ? 1 : 0) + (cfg.feeds || []).length;
  if (Object.keys(failed).length === sources) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
