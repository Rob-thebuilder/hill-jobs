// Weekly Construction watch: new construction at and near Hill AFB, for the Building at Hill page
// (/building/) and the Tuesday email. Writes a report for a person to review; nothing on the site changes.
// Sources (every request checks robots.txt first and identifies itself):
//   - USAspending.gov public API: construction contracts (PSC groups Y and Z) performed at Hill, ZIP 84056.
//   - SAM.gov Opportunities API: construction notices at Hill (future work), found by ZIP, city, title or
//     contracting office. Only with SAM_API_KEY set.
//   - News feeds (RSS or Atom) in data/construction-sources.json: stories that mention Hill and building.
//   - MIDA board notices (Falcon Hill) on Utah's Public Notice Website: new meetings and files, the
//     Falcon Hill agenda lines, and the Falcon Hill part of Word (.docx) minutes.
// Dollar amounts are removed from everything before the report is written: the issue is public, and
// contract values never go on the site (test/no-contract-dollars.test.mjs).
// Node 20+ built-ins only.
// Usage: node scripts/find-construction.mjs [--report watch.md] [--count count.txt] [--prev last-issue.md]
//   count.txt gets the number of new items. --prev is the last Construction watch issue body: its hidden
//   state keeps each item "new" only once. Env: SAM_API_KEY (optional; never printed).
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';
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

/**
 * The search URLs, without the key (added only at request time, so it can't end up in a log).
 * Two searches, because SAM.gov's place fields are often blank: everything placed in Utah, and everything
 * with "Hill" in the title anywhere. samItems() then keeps only the Hill construction notices. Notice types
 * are filtered there too, not in the URL: SAM.gov doesn't say how to send several types at once.
 */
export function samUrls(cfg, today = new Date()) {
  return [['state', cfg.state], ['title', cfg.titleWord]].map(([name, value]) => {
    const u = new URL(cfg.endpoint);
    u.searchParams.set('postedFrom', mdy(new Date(today.getTime() - (cfg.days ?? 14) * DAY)));
    u.searchParams.set('postedTo', mdy(today));
    u.searchParams.set(name, value);
    u.searchParams.set('limit', '1000');
    u.searchParams.set('offset', '0');
    return u;
  });
}

const letters = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');

/** Is this notice for Hill? By ZIP, by city, by title, or a Utah job run by a contracting office on base. */
export function samAtHill(o, cfg, hillPattern) {
  const place = o.placeOfPerformance || {};
  const office = o.officeAddress || {};
  const atHill = (zip, city) => cfg.zips.some((z) => String(zip || '').startsWith(z)) || /^hill (afb|air force base)\b/i.test(String(city || '').trim());
  return atHill(place.zip, place.city?.name)
    || new RegExp(hillPattern, 'i').test(o.title || '')
    || (place.state?.code === cfg.state && atHill(office.zipcode || office.zip, office.city));
}

export function samItems(notices, cfg, hillPattern) {
  const types = new Set(cfg.noticeTypes.map((t) => letters(SAM_TYPES[t])));
  const items = notices
    .filter((o) => cfg.naicsPrefixes.some((p) => String(o.naicsCode || '').startsWith(p)))
    .filter((o) => types.has(letters(o.type || o.baseType)))
    .filter((o) => samAtHill(o, cfg, hillPattern))
    .map((o) => ({
      key: `sam:${o.noticeId || o.solicitationNumber || o.title}`,
      date: String(o.postedDate || '').slice(0, 10),
      who: o.type || o.baseType,
      text: String(o.title || '').slice(0, 140),
      url: /^https:\/\/sam\.gov\//.test(o.uiLink || '') ? o.uiLink : 'https://sam.gov/search/?index=opp',
    }));
  return [...new Map(items.map((i) => [i.key, i])).values()]; // the two searches overlap
}

/** Runs both searches. `checked` is how many notices were read, so "0 at Hill" can be told from "SAM.gov sent nothing". */
export async function fromSam(cfg, hillPattern, get, today = new Date()) {
  const seen = new Map();
  for (const u of samUrls(cfg, today)) {
    const json = await get(u);
    const list = json?.opportunitiesData ?? (json?.totalRecords === 0 ? [] : null);
    if (!Array.isArray(list)) throw new Error('unexpected answer (no list of notices)');
    if (json.totalRecords > list.length) throw new Error(`only ${list.length} of ${json.totalRecords} notices were sent`);
    for (const o of list) seen.set(o.noticeId || `${o.solicitationNumber}|${o.title}`, o);
  }
  return { items: samItems([...seen.values()], cfg, hillPattern), checked: seen.size };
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

// ---------- MIDA board (Falcon Hill): meeting notices on Utah's Public Notice Website ----------
// The Military Installation Development Authority runs Falcon Hill. Its notices carry the agenda, and
// files (packet, project area updates, minutes) are added to the same notice as they come out. Word
// minutes (.docx) are read with zlib; PDFs can't be read with Node built-ins, so they are only linked.
// MIDA also runs a project area near Deer Valley, so only the Falcon Hill part of the minutes is quoted.

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const pad = (n) => String(n).padStart(2, '0');

/** The first date in some text, as YYYY-MM-DD: 2026/12/15, 2026.12.15, 12/15/2026 or December 15, 2026. */
export function findDate(text) {
  const s = String(text || '');
  const ymd = /\b(20\d\d)[/.-](\d{1,2})[/.-](\d{1,2})\b/.exec(s);
  const mdyNum = /\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/.exec(s);
  const named = new RegExp(`\\b(${MONTHS.join('|')})\\s+(\\d{1,2}),?\\s+(20\\d\\d)\\b`, 'i').exec(s);
  const found = [
    ymd && { at: ymd.index, v: `${ymd[1]}-${pad(ymd[2])}-${pad(ymd[3])}` },
    mdyNum && { at: mdyNum.index, v: `${mdyNum[3]}-${pad(mdyNum[1])}-${pad(mdyNum[2])}` },
    named && { at: named.index, v: `${named[3]}-${pad(MONTHS.indexOf(named[1].toLowerCase()) + 1)}-${pad(named[2])}` },
  ].filter(Boolean).sort((a, b) => a.at - b.at);
  return found[0]?.v || '';
}

/** Every link on a page: [{ url (absolute), text, at (index in the html), end }]. */
function links(html, base) {
  return [...String(html).matchAll(/<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].flatMap((m) => {
    try {
      return [{ url: new URL(m[1].replace(/&amp;/g, '&'), base).href, text: decode(m[2]), at: m.index, end: m.index + m[0].length }];
    } catch {
      return [];
    }
  });
}

/** The page as lines of plain text (block tags end a line). */
export function pageLines(html) {
  return String(html)
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|td|th|dd|dt|h\d|section|article)>/gi, '\n')
    .split('\n').map(decode).filter(Boolean);
}

const PMN_NOTICE = /^https:\/\/(?:www|secure)\.utah\.gov\/pmn\/sitemap\/notice\/(\d+)\.html$/;
const PMN_FILE = /^https:\/\/(?:www|secure)\.utah\.gov\/pmn\/files\/(\d+)\.([a-z0-9]+)$/i;

/** Board meetings listed on a public body's page, newest first as the page lists them: [{ id, url, title, date }]. */
export function midaMeetings(html, pageUrl) {
  const all = links(html, pageUrl).filter((l) => PMN_NOTICE.test(l.url));
  const seen = new Set();
  const out = [];
  all.forEach((l, i) => {
    const id = PMN_NOTICE.exec(l.url)[1];
    if (seen.has(id)) return;
    seen.add(id);
    // The meeting's date is in the link or in the text between it and the next notice.
    const after = decode(String(html).slice(l.end, all[i + 1]?.at ?? l.end + 600));
    const title = l.text || 'Board meeting';
    if (!/meeting/i.test(title) || /schedule/i.test(title)) return; // not the yearly schedule notice
    out.push({ id, url: l.url, title: title.slice(0, 120), date: findDate(l.text) || findDate(after) });
  });
  return out;
}

/** One notice page: its files (no audio) and the agenda lines that name Falcon Hill or a city by the base. */
export function midaNotice(html, pageUrl, cfg) {
  const files = [];
  for (const l of links(html, pageUrl)) {
    const m = PMN_FILE.exec(l.url);
    if (!m || files.some((f) => f.id === m[1]) || /^(m4a|mp3|mp4|wav)$/i.test(m[2])) continue;
    files.push({ id: m[1], url: l.url, ext: m[2].toLowerCase(), name: (l.text || `File ${m[1]}`).slice(0, 120) });
  }
  const agendaRe = new RegExp(cfg.agendaPattern, 'i');
  const agenda = pageLines(html).filter((t) => agendaRe.test(t) && t.length <= 400).slice(0, cfg.maxAgendaLines ?? 8);
  const date = findDate(files.map((f) => f.name).join(' ')) || findDate(pageLines(html).join('\n'));
  return { files, agenda: [...new Set(agenda)], date };
}

/** The text of word/document.xml in a .docx (a zip file), read with zlib. Returns paragraphs. */
export function docxParagraphs(buf, maxBytes = 20 * 1024 * 1024) {
  const b = Buffer.from(buf);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) if (b.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a .docx (zip) file');
  const count = b.readUInt16LE(eocd + 10);
  let p = b.readUInt32LE(eocd + 16);
  for (let n = 0; n < count && p + 46 <= b.length; n++) {
    if (b.readUInt32LE(p) !== 0x02014b50) break;
    const method = b.readUInt16LE(p + 10);
    const size = b.readUInt32LE(p + 20);
    const full = b.readUInt32LE(p + 24);
    const nameLen = b.readUInt16LE(p + 28);
    const skip = nameLen + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
    const local = b.readUInt32LE(p + 42);
    const name = b.toString('utf8', p + 46, p + 46 + nameLen);
    p += 46 + skip;
    if (name !== 'word/document.xml') continue;
    if (full > maxBytes) throw new Error('minutes file too large');
    const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
    const raw = b.subarray(start, start + size);
    const xml = (method === 8 ? inflateRawSync(raw, { maxOutputLength: maxBytes }) : raw).toString('utf8');
    return [...xml.matchAll(/<w:p[\s>][\s\S]*?<\/w:p>/g)]
      .map((m) => decode([...m[0].matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((t) => t[1]).join('')))
      .filter(Boolean);
  }
  throw new Error('no word/document.xml in the file');
}

/** Lines from the Falcon Hill part of the minutes that say something about building, leasing or opening. */
export function minutesLines(paragraphs, cfg) {
  const start = new RegExp(cfg.sectionStart, 'i');
  const end = new RegExp(cfg.sectionEnd, 'i');
  const keep = new RegExp(cfg.linePattern, 'i');
  const out = [];
  let inside = false;
  for (const p of paragraphs) {
    if (end.test(p)) inside = false;
    else if (start.test(p)) inside = true;
    if (inside && keep.test(p) && !end.test(p)) out.push(p.length > 300 ? `${p.slice(0, 297)}...` : p);
  }
  return [...new Set(out)].slice(0, cfg.maxLines ?? 10);
}

/**
 * Meetings with something not reported before (the meeting itself, or a file added since).
 * Returns { items, keys }: keys are every meeting and file key to remember.
 */
export async function fromMida(cfg, client, prev = {}, today = new Date()) {
  const meetings = midaMeetings(await client(cfg.url), cfg.url);
  if (!meetings.length) throw new Error('no meetings found on the page (has its layout changed?)');
  const since = iso(new Date(today.getTime() - (cfg.days ?? 75) * DAY));
  const items = [];
  const keys = [];
  for (const m of meetings.slice(0, cfg.maxMeetings ?? 6)) {
    if (m.date && m.date < since) continue;
    const notice = midaNotice(await client(m.url), m.url, cfg);
    const date = m.date || notice.date;
    if (date && date < since) continue;
    const key = `mida:${m.id}`;
    const newFiles = notice.files.filter((f) => !(`mida-file:${f.id}` in prev));
    keys.push(key, ...notice.files.map((f) => `mida-file:${f.id}`));
    if (key in prev && !newFiles.length) continue;
    let lines = [];
    let minutesError = null;
    for (const f of newFiles.filter((x) => x.ext === 'docx' && /minutes/i.test(x.name))) {
      try {
        lines.push(...minutesLines(docxParagraphs(await client(f.url, { binary: true })), cfg));
      } catch (err) {
        minutesError = `${f.name}: ${err.message}`;
      }
    }
    lines = [...new Set(lines)].slice(0, cfg.maxLines ?? 10);
    items.push({ key, isNew: !(key in prev), date, who: cfg.name, text: m.title, url: m.url, agenda: notice.agenda, files: newFiles, lines, minutesError });
  }
  return { items, keys };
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
// Characters that could end a Markdown link early, start a hidden comment or break the table are
// percent-encoded, so the link still opens the same page but can't add text to the issue.
export const mdUrl = (url) => String(url).replace(/[()<>[\]|`"']/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
const linkCell = (url) => (safeLink(url) ? `[open](${mdUrl(url)})` : '(link left out: its address states an amount)');

// Only links to Utah's Public Notice Website, and file names can't add markup.
const pmnLink = (label, url) => {
  const text = cell(String(label).replace(/[[\]()]/g, ' '));
  return PMN_NOTICE.test(url) || PMN_FILE.test(url) ? `[${text}](${url})` : text;
};

function midaSection(meetings, watch) {
  if (!meetings.length) return 'Nothing new.';
  return meetings.map((m) => {
    const files = m.files.map((f) => pmnLink(f.name, f.url));
    const cards = matchCards({ text: [m.text, ...m.agenda, ...m.lines].join(' ') }, watch);
    return [
      `**${m.date || '?'}: ${cell(m.text)}** (${pmnLink(m.isNew ? 'notice, new' : 'notice', m.url)})${cards.length ? ` · about ${cards.map((c) => `\`${c}\``).join(', ')}` : ''}`,
      ...(m.agenda.length ? ['- Agenda items naming Falcon Hill or a city by the base:', ...m.agenda.map((t) => `  - ${cell(t)}`)] : []),
      ...(files.length ? [`- New files: ${files.join(' · ')}`] : []),
      ...(m.lines.length ? ['- From the draft minutes, Falcon Hill part (check against the file before using it):', ...m.lines.map((t) => `  - ${cell(t)}`)] : []),
      ...(m.minutesError ? [`- Couldn't read the minutes: ${cell(m.minutesError)}`] : []),
    ].join('\n');
  }).join('\n\n');
}

export function renderReport({ contracts = [], notices = [], news = [], mida = [], samOn = false, samChecked = null, samDays = 14, failed = {}, watch = {}, date, state = {} }) {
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
    `## MIDA board: Falcon Hill (${mida.length})`,
    "The Military Installation Development Authority runs Falcon Hill. New meetings and files from its notices on Utah's Public Notice Website. Project news is usually in the \"Project Area Updates\" file or the minutes; PDFs are linked, not read. A building's tenant needs a first-party source before it goes on a card.",
    midaSection(mida, watch),
    '',
    `## New construction contracts at Hill (${contracts.length})`,
    'From USAspending.gov, which publishes Defense contracts about 90 days late. Builders and repair work, not new employers: a big one often means a new building is coming.',
    table(contracts, '| Started | Company | What | About card | Link |\n|---|---|---|---|---|', (i) => `| ${i.date} | ${cell(i.who)} | ${cell(i.text)} | ${cards(i)} | ${linkCell(i.url)} |`),
    '',
    `## Upcoming construction notices (${!samOn ? 'not set up' : samChecked === null ? 'not read' : notices.length})`,
    ...(samOn && samChecked !== null ? [`From SAM.gov: work that is usually 1–3 years out. ${samChecked ? `Read ${samChecked} notices posted in the last ${samDays} days (placed in Utah, or with "Hill" in the title) and kept new construction and design work at Hill.` : 'SAM.gov sent no notices at all, not even for the rest of Utah, so check the search before trusting this 0.'}`] : []),
    samOn && samChecked === null ? 'From SAM.gov, which could not be read this time. See "Sources that failed" below.' : samOn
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
  let samChecked = null; // stays null when SAM.gov couldn't be read
  if (key) {
    try {
      const get = (u) => {
        u.searchParams.set('api_key', key);
        return client(u.toString(), { json: true });
      };
      ({ items: notices, checked: samChecked } = await fromSam(cfg.sam, cfg.hillPattern, get, today));
    } catch (err) {
      failed['SAM.gov'] = String(err.message).replaceAll(key, '[key]');
    }
  }

  const prevPath = arg('--prev');
  const prev = prevPath ? readState(await readFile(prevPath, 'utf8').catch(() => '')) : {};

  let mida = { items: [], keys: [] };
  if (cfg.mida) {
    try {
      mida = await fromMida(cfg.mida, client, prev, today);
    } catch (err) {
      failed[cfg.mida.name] = err.message;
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

  const fresh = (list) => list.filter((i) => !(i.key in prev));
  const out = { contracts: fresh(contracts), notices: fresh(notices), news: fresh(news), mida: mida.items };
  const date = iso(today);
  const total = out.contracts.length + out.notices.length + out.news.length + out.mida.length;
  const state = nextState(prev, [...out.contracts, ...out.notices, ...out.news, ...mida.keys.map((k) => ({ key: k }))], date);
  const report = renderReport({ ...out, samOn: !!key, samChecked, samDays: cfg.sam.days, failed, watch: cfg.watch, date, state });
  if (arg('--report')) await writeFile(arg('--report'), report + '\n');
  if (arg('--count')) await writeFile(arg('--count'), `${total}\n`);
  console.log(report);
  console.log(`\n${total} new: ${out.news.length} news, ${out.mida.length} MIDA meetings, ${out.contracts.length} contracts, ${key ? `${out.notices.length} SAM.gov notices` : 'SAM.gov off'}; ${Object.keys(failed).length} source(s) failed`);
  // Every source failing means the report says nothing useful: fail the run so it shows up red.
  const sources = 1 + (key ? 1 : 0) + (cfg.mida ? 1 : 0) + (cfg.feeds || []).length;
  if (Object.keys(failed).length === sources) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
