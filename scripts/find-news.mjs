// Daily News watch: new stories about Hill AFB and its employers, for the News page (/news/), the
// home page preview and the Tuesday email. Writes a report for a person (or the daily Claude news
// task) to review; nothing on the site changes automatically.
//   1. Reads the RSS/Atom feeds in data/news-sources.json and keeps stories from the last few days
//      that mention Hill plus jobs, hiring, contracts or construction, or that mention a listed
//      employer plus a nearby place and hiring news.
//   2. Opens every story's link before listing it. Links that are broken are left out; links whose
//      site refuses automated checks are listed separately, to open in a browser first.
//   3. Re-checks every link already on the News page (url and sourceUrl), and flags lines that
//      promised something by a date that has now passed ("scheduled to finish in fall 2026").
// Each item is reported once (a hidden list at the bottom of the issue remembers what was shown).
//
// Also the pull-request check for news links: --verify FILE [--base BASE] opens the url and
// sourceUrl of every news item that is new or changed compared with BASE (or every item) and
// exits 1 if any is broken, so a news post can't go live with a dead link.
// Node 20+ built-ins only.
// Usage: node scripts/find-news.mjs [--report watch.md] [--count count.txt] [--prev last-issue.md]
//        node scripts/find-news.mjs --verify data/news.json [--base base-news.json]
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { makeClient } from './lib/careers.mjs';
import { parseFeed, mdUrl } from './find-construction.mjs';
import { checkUrl, classify } from './check-links.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const USER_AGENT = 'WorkAtHill-NewsWatch/1.0 (+https://workathill.com)';
const DAY = 86_400_000;
const iso = (d) => d.toISOString().slice(0, 10);

// ---------- finding stories ----------

/** The same address with tracking parameters, the fragment and a trailing slash removed, for comparing. */
export function normUrl(url) {
  try {
    const u = new URL(url);
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid|gclid|mc_)/i.test(k)) u.searchParams.delete(k);
    return `${u.protocol}//${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}${u.search}`.toLowerCase();
  } catch {
    return String(url || '').toLowerCase();
  }
}

const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Employer names worth matching on their own (long enough not to be an everyday word). */
export function employerNames(employers = [], nearby = []) {
  const names = new Set();
  for (const e of [...employers, ...nearby]) {
    const n = String(e.name || '').replace(/\s*\(.*?\)\s*/g, ' ').trim();
    if (n.length >= 6 && !/^(Air Force|Department|Defense|U\.S\.)/i.test(n)) names.add(n);
  }
  return [...names];
}

/**
 * A feed's items, keeping only links that match its optional `linkPattern` (the DVIDS feed mixes
 * news stories with photos, videos and podcasts; only /news/ links are stories).
 */
export function feedItems(items, feed = {}) {
  if (!feed.linkPattern) return items;
  const re = new RegExp(feed.linkPattern, 'i');
  return items.filter((i) => re.test(i.url));
}

/**
 * Stories worth a look: from the last `days` days, about Hill plus a topic, or about a listed
 * employer plus a nearby place and hiring news. Leaves out ones already on the News page.
 * items: parseFeed() results. Returns [{ key, date, who, text, url, summary, why }].
 */
export function pickStories(items, feedName, cfg, { names = [], known = new Set(), today = new Date() } = {}) {
  const hill = new RegExp(cfg.hillPattern, 'i');
  const topic = new RegExp(cfg.topicPattern, 'i');
  const place = new RegExp(cfg.placePattern, 'i');
  const empTopic = new RegExp(cfg.employerTopicPattern, 'i');
  const nameRes = names.map((n) => [n, new RegExp(`\\b${escRe(n)}\\b`)]);
  const since = iso(new Date(today.getTime() - (cfg.days ?? 14) * DAY));
  const out = [];
  for (const i of items) {
    if (i.date && i.date < since) continue;
    if (known.has(normUrl(i.url))) continue;
    const text = `${i.title} ${i.summary}`;
    let why = '';
    if (hill.test(text) && topic.test(text)) why = 'Hill';
    else {
      const hit = nameRes.find(([, re]) => re.test(text));
      if (hit && place.test(text) && empTopic.test(text)) why = hit[0];
    }
    if (why) out.push({ key: `news:${normUrl(i.url)}`, date: i.date, who: feedName, text: i.title.slice(0, 160), url: i.url, summary: i.summary, why });
  }
  return out;
}

// ---------- time-bound lines that have passed ----------

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const SEASON_END = { spring: '06-20', summer: '09-22', fall: '12-21', autumn: '12-21', winter: '03-20' };
const FUTURE = /\b(scheduled|expected|expects|set to|planned|plans|plan to|will|slated|due|on track|aims?|targets?|is to|are to)\b/i;
const WHEN = /\b(?:(early|mid|late|end of)[- ]?)?(january|february|march|april|may|june|july|august|september|october|november|december|spring|summer|fall|autumn|winter)?,?\s*(20\d\d)\b/gi;

/** The last day (YYYY-MM-DD) a date phrase like "fall 2026", "March 2027" or "2026" covers. */
export function endOf(word, year) {
  const w = (word || '').toLowerCase();
  if (SEASON_END[w]) return `${w === 'winter' ? year + 1 : year}-${SEASON_END[w]}`;
  const m = MONTH_NAMES.indexOf(w);
  if (m > -1) return iso(new Date(Date.UTC(year, m + 1, 0)));
  return `${year}-12-31`;
}

/**
 * News items with a sentence that looks ahead ("will", "scheduled", "expected") to a date that
 * has passed. Returns [{ id, headline, sentence, by }].
 */
export function staleClaims(items, today) {
  const out = [];
  for (const n of items || []) {
    const text = [n.summary, n.jobs].filter(Boolean).join(' ');
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      if (!FUTURE.test(sentence)) continue;
      for (const m of sentence.matchAll(WHEN)) {
        const year = Number(m[3]);
        const by = endOf(m[2], year);
        // A bare year counts only when nothing more specific was said, and the story is from before that year ended.
        if (!m[2] && n.date && n.date.slice(0, 4) > m[3]) continue;
        if (by < today) {
          out.push({ id: n.id, headline: n.headline, sentence: sentence.trim(), by });
          break;
        }
      }
    }
  }
  return out;
}

// ---------- checking links ----------

/** Every link a news item shows or keeps: [{ id, headline, field, url }]. */
export function newsLinks(items) {
  const out = [];
  for (const n of items || []) {
    for (const field of ['url', 'sourceUrl']) {
      if (typeof n[field] === 'string' && n[field]) out.push({ id: n.id, headline: n.headline, field, url: n[field] });
    }
  }
  // url and sourceUrl are often the same address: check it once.
  const seen = new Set();
  return out.filter((l) => !seen.has(`${l.id}|${l.url}`) && seen.add(`${l.id}|${l.url}`));
}

/** Links that are new or changed compared with the base file's items (all links when there's no base). */
export function changedLinks(items, baseItems = null) {
  const links = newsLinks(items);
  if (!baseItems) return links;
  const before = new Set(newsLinks(baseItems).map((l) => `${l.id}|${l.url}`));
  return links.filter((l) => !before.has(`${l.id}|${l.url}`));
}

/** Opens each link (5 at a time) and adds { verdict: OK | BLOCKED | BROKEN, status, detail }. */
export async function verifyLinks(links, cfg, { check = checkUrl, concurrency = 5 } = {}) {
  const out = new Array(links.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, links.length) }, async () => {
    while (next < links.length) {
      const i = next++;
      const r = await check(links[i].url, { retries: cfg.retries ?? 2 });
      out[i] = { ...links[i], ...r, verdict: classify(r, cfg), detail: r.wall || r.detail || '' };
    }
  }));
  return out;
}

// ---------- memory between runs ----------

const STATE_RE = /<!-- news-watch-state (\{[\s\S]*?\}) -->/;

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

/** Adds this run's keys; drops ones first shown more than 90 days ago. */
export function nextState(prev, keys, date) {
  const cutoff = iso(new Date(Date.parse(date) - 90 * DAY));
  const out = {};
  for (const [k, v] of Object.entries(prev)) if (typeof v === 'string' && v >= cutoff) out[k] = v;
  for (const k of keys) out[k] ??= date;
  return out;
}

// ---------- the report ----------

// Feed text is someone else's: no markup, no links of its own, and no @mentions.
const cell = (s) => String(s ?? '').replace(/[<>]/g, '').replace(/([|[\]\\`*_])/g, '\\$1').replace(/@/g, '&#64;').replace(/\s+/g, ' ').trim();
const link = (url) => (/^https:\/\/\S+$/.test(url || '') ? `[open](${mdUrl(url)})` : '(no https link)');

export function renderReport({ date, stories = [], unverified = [], droppedBroken = [], broken = [], stale = [], failed = {}, state = {} }) {
  const table = (rows, head, row) => (rows.length ? `${head}\n${rows.map(row).join('\n')}` : 'Nothing new.');
  const failures = Object.entries(failed);
  return [
    `News watch for ${date}: new stories about Hill and its employers since the last check, for the [News](https://workathill.com/news/) page, the home page preview and the Tuesday email.`,
    '',
    'Nothing here is posted automatically. To post a story, add it to `data/news.json` in your own words, following `content-quality-standard` (who is hiring, what jobs, where; no contract dollar figures). The pull request re-checks the link before it can merge.',
    '',
    `## New stories, link checked (${stories.length})`,
    table(stories, '| Date | Source | Headline | Matched | Link |\n|---|---|---|---|---|', (i) => `| ${i.date || '?'} | ${cell(i.who)} | ${cell(i.text)} | ${cell(i.why)} | ${link(i.url)} |`),
    '',
    `## New stories whose site refused an automated check (${unverified.length})`,
    'The link may be fine: open it in a browser before using the story.',
    table(unverified, '| Date | Source | Headline | Matched | Link | Check |\n|---|---|---|---|---|---|', (i) => `| ${i.date || '?'} | ${cell(i.who)} | ${cell(i.text)} | ${cell(i.why)} | ${link(i.url)} | ${cell(`${i.status}${i.detail ? ` (${i.detail})` : ''}`)} |`),
    ...(droppedBroken.length ? ['', `Left out: ${droppedBroken.length} matching ${droppedBroken.length === 1 ? 'story' : 'stories'} whose link didn't open (${droppedBroken.map((i) => cell(i.text)).join('; ')}).`] : []),
    '',
    `## Broken links on the News page (${broken.length})`,
    broken.length ? 'Fix or replace these in `data/news.json`: find the same story on the source\'s site (or another official page that says the same thing), and check the new link opens.' : '',
    table(broken, '| News item | Field | Link | Status |\n|---|---|---|---|', (b) => `| \`${cell(b.id)}\` ${cell(b.headline)} | ${b.field} | ${cell(b.url)} | ${cell(`${b.status}${b.detail ? ` (${b.detail})` : ''}`)} |`),
    '',
    `## News lines whose date has passed (${stale.length})`,
    stale.length ? 'Each line looked ahead to a date that is now past. Find out what happened and add an update, or reword it as history ("was scheduled to finish in fall 2026").' : '',
    table(stale, '| News item | Line | Date passed |\n|---|---|---|', (s) => `| \`${cell(s.id)}\` ${cell(s.headline)} | ${cell(s.sentence)} | ${s.by} |`),
    ...(failures.length ? ['', '## Feeds that failed', ...failures.map(([k, v]) => `- ${cell(k)}: ${cell(v)}`)] : []),
    '',
    `<!-- news-watch-state ${JSON.stringify(state)} -->`,
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

// ---------- main ----------

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : null;
};
const readJson = async (rel) => JSON.parse(await readFile(path.isAbsolute(rel) ? rel : path.join(ROOT, rel), 'utf8'));

async function verifyMain() {
  const file = await readJson(arg('--verify'));
  const base = arg('--base') ? await readJson(arg('--base')).catch(() => null) : null;
  const cfg = await readJson('data/link-check.json');
  const links = changedLinks(file.items, base?.items || null);
  if (!links.length) {
    console.log('No new or changed news links to check.');
    return;
  }
  const results = await verifyLinks(links, cfg);
  for (const r of results) console.log(`${r.verdict}  ${r.status}${r.detail ? ` (${r.detail})` : ''}  ${r.id} ${r.field}  ${r.url}`);
  const broken = results.filter((r) => r.verdict === 'BROKEN');
  const blocked = results.filter((r) => r.verdict === 'BLOCKED');
  for (const b of blocked) console.log(`::warning::${b.id} ${b.field}: ${b.url} refused an automated check (${b.status}). Open it in a browser before merging.`);
  for (const b of broken) console.log(`::error::${b.id} ${b.field}: ${b.url} is broken (${b.status}${b.detail ? `, ${b.detail}` : ''}). Fix the link before merging.`);
  if (broken.length) process.exit(1);
}

async function watchMain() {
  const cfg = await readJson('data/news-sources.json');
  const linkCfg = await readJson('data/link-check.json');
  const news = (await readJson('data/news.json')).items || [];
  const employers = (await readJson('data/employers.json')).employers || [];
  const nearby = (await readJson('data/nearby.json').catch(() => ({ employers: [] }))).employers || [];
  const client = makeClient(globalThis.fetch, 30_000, USER_AGENT);
  const today = new Date();
  const date = iso(today);
  const failed = {};

  const known = new Set(newsLinks(news).map((l) => normUrl(l.url)));
  const names = employerNames(employers.filter((e) => e.base === 'hill'), nearby);
  let found = [];
  for (const f of cfg.feeds || []) {
    try {
      found.push(...pickStories(feedItems(parseFeed(await client(f.url)), f), f.name, cfg, { names, known, today }));
    } catch (err) {
      failed[`${f.name} feed`] = err.message;
    }
  }
  // The same story can come from two feeds.
  found = [...new Map(found.map((i) => [i.key, i])).values()].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const prev = arg('--prev') ? readState(await readFile(arg('--prev'), 'utf8').catch(() => '')) : {};
  const freshStories = found.filter((i) => !(i.key in prev));
  const checked = await verifyLinks(freshStories, linkCfg);
  const stories = checked.filter((i) => i.verdict === 'OK');
  const unverified = checked.filter((i) => i.verdict === 'BLOCKED');
  const droppedBroken = checked.filter((i) => i.verdict === 'BROKEN');

  const current = await verifyLinks(newsLinks(news), linkCfg);
  const broken = current.filter((r) => r.verdict === 'BROKEN');
  const stale = staleClaims(news, date);

  // Broken links and passed dates stay in every report until fixed, but only count as "new" once.
  const brokenKey = (b) => `broken:${b.id}|${b.url}`;
  const staleKey = (s) => `stale:${s.id}|${s.by}`;
  const newCount = stories.length + unverified.length + broken.filter((b) => !(brokenKey(b) in prev)).length + stale.filter((s) => !(staleKey(s) in prev)).length;
  const state = nextState(prev, [...freshStories.map((i) => i.key), ...broken.map(brokenKey), ...stale.map(staleKey)], date);
  const report = renderReport({ date, stories, unverified, droppedBroken, broken, stale, failed, state });
  if (arg('--report')) await writeFile(arg('--report'), `${report}\n`);
  if (arg('--count')) await writeFile(arg('--count'), `${newCount}\n`);
  console.log(report);
  console.log(`\n${newCount} new: ${stories.length} stories, ${unverified.length} to check by hand, ${broken.length} broken news links, ${stale.length} passed dates; ${Object.keys(failed).length} feed(s) failed`);
  // Every feed failing means the report says nothing useful about new stories: fail the run so it shows up red.
  if ((cfg.feeds || []).length && Object.keys(failed).length === cfg.feeds.length) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  (process.argv.includes('--verify') ? verifyMain() : watchMain()).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
