// Weekly employer-leads check: lists companies with Hill-area activity that aren't on the site yet.
// Sources (both allow automated reading; every request checks robots.txt first):
//   - Hiring Our Heroes job board: Hill AFB and nearby-town pages, jobs that mention Hill AFB / OO-ALC.
//   - Jobs by Workable (jobs.workable.com, the public search across every company on Workable): Utah jobs
//     near Hill that mention Hill AFB / OO-ALC.
//   - USAspending.gov public API: service contracts performed at Hill (ZIP 84056, construction skipped)
//     and subcontracts won by companies based in Hill-area ZIPs.
//   - SAM.gov Entity API (weekly run only, and only when SAM_API_KEY is set): companies that newly registered
//     to do federal work from a Hill-area ZIP, in the industries listed in discovery.json "sam.naicsPrefixes".
//     Public data only. Sole proprietors (often a person's own name) and government offices are left out.
// Nothing is added to employers.json; the report is for a person to review (see data/CANDIDATES.md).
// Node 20+ built-ins only. Env: SAM_API_KEY (optional; never printed).
// Usage: node scripts/find-employers.mjs [--report leads.md] [--count counts.txt] [--prev last-issue.md]
//        node scripts/find-employers.mjs --sweep [--report sweep.md] [--count counts.txt] [--parts-dir parts]
//   --sweep is the yearly deep check: USAspending over discovery.json "sweep.days" (about 3 years), every company
//   not on the site listed (no week-to-week memory), and companies reviewed before with only contract activity listed
//   too, so they get their yearly second look. --parts-dir writes the report in issue-sized pieces (1.md, 2.md, ...).
//   counts.txt gets "<new this week> <reviewed before, hiring again> <still to review>".
//   --prev is the last employer-leads issue body; its hidden state keeps a company "new" for one week only.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { makeClient } from './lib/careers.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const USER_AGENT = 'WorkAtHill-EmployerLeads/1.0 (+https://workathill.com)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- names ----------

const SUFFIXES = new Set(['inc', 'incorporated', 'llc', 'l', 'c', 'corp', 'corporation', 'co', 'company', 'companies', 'ltd', 'lp', 'llp', 'pllc', 'pc', 'p', 'the', 'dba']);
// Legal-form words that never tell companies apart, dropped wherever they appear ("CACI, Inc. - Federal").
const LEGAL = new Set(['inc', 'incorporated', 'llc', 'corp', 'corporation', 'ltd', 'llp', 'pllc']);
// Single words too generic to match a longer name by prefix ("aerospace" must not claim "Aerospace Dynamics").
const GENERIC = new Set([
  'aerospace', 'american', 'applied', 'advanced', 'systems', 'technologies', 'technology', 'solutions', 'services', 'general',
  'national', 'international', 'global', 'federal', 'united', 'integrated', 'engineering', 'defense', 'management', 'research',
  'consulting', 'logistics', 'summit', 'canvas', 'command', 'strategic', 'mission', 'data', 'digital', 'precision',
]);

/** Lowercase words with punctuation, "&" and company-type endings removed: "The Boeing Company" -> "boeing". */
export function normalizeName(name) {
  const words = String(name || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length > 1) for (let i = words.length - 1; i >= 0; i--) if (LEGAL.has(words[i]) && words.length > 1) words.splice(i, 1);
  while (words.length > 1 && SUFFIXES.has(words[words.length - 1])) words.pop();
  while (words.length > 1 && SUFFIXES.has(words[0])) words.shift();
  return words.join(' ');
}

/** Every key a known name can be matched by: the name, the name without its parenthetical, and what's inside it. */
function keysFor(name) {
  const keys = [normalizeName(name)];
  for (const m of String(name).matchAll(/\(([^)]*)\)/g)) {
    for (const part of m[1].split(/[,;&]| and /)) keys.push(normalizeName(part));
  }
  return keys.filter((k) => k.length >= 2);
}

/**
 * Matches names against { key -> label }. A key matches a name that equals it, or (for keys of two or
 * more words, or one distinctive word of 4+ letters) a name that starts with it as whole words.
 */
export function makeMatcher(entries) {
  const map = new Map();
  for (const [key, label] of entries) if (key && !map.has(key)) map.set(key, label);
  const prefixable = [...map.keys()].filter((k) => {
    const words = k.split(' ');
    return words.length >= 2 || (k.length >= 4 && !GENERIC.has(k));
  });
  return (name) => {
    const n = normalizeName(name);
    if (!n) return null;
    if (map.has(n)) return map.get(n);
    const hit = prefixable.find((k) => n.startsWith(k + ' '));
    return hit ? map.get(hit) : null;
  };
}

/** Names already reviewed in data/CANDIDATES.md: bold names, headings and first table cells. */
export function reviewedNames(markdown) {
  const out = new Set();
  const add = (s) => {
    for (const part of String(s).split(/;|[,/](?![^(]*\))/)) {
      const n = part.replace(/\*|`|⚑/g, '').trim();
      if (n && n.length <= 80 && !/^(employer|name|verdict|why|---|round|added|maybes?)$/i.test(n)) out.add(n);
    }
  };
  for (const line of String(markdown).split('\n')) {
    let m;
    if ((m = line.match(/^#{3,4}\s+(.+?)(\s+·.*)?$/))) add(m[1]);
    if ((m = line.match(/^\|\s*([^|]+?)\s*\|/)) && !/^-+$/.test(m[1])) add(m[1]);
    for (const b of line.matchAll(/^- \*\*([^*]+)\*\*/g)) add(b[1]);
  }
  return [...out];
}

// ---------- Hiring Our Heroes ----------

/** Every job object in a Hiring Our Heroes page: `window.jobsList = window.jobsList.concat([...])`. */
export function parseJobsList(html) {
  const jobs = [];
  const marker = 'window.jobsList.concat(';
  let from = 0;
  for (;;) {
    const at = html.indexOf(marker, from);
    if (at < 0) break;
    const start = at + marker.length;
    let depth = 0;
    let inString = false;
    let end = -1;
    for (let i = start; i < html.length; i++) {
      const c = html[i];
      if (inString) {
        if (c === '\\') i++;
        else if (c === '"') inString = false;
      } else if (c === '"') inString = true;
      else if (c === '[' || c === '{') depth++;
      else if ((c === ']' || c === '}') && --depth === 0) {
        end = i + 1;
        break;
      }
    }
    if (end < 0) break;
    try {
      const arr = JSON.parse(html.slice(start, end));
      if (Array.isArray(arr)) jobs.push(...arr);
    } catch {
      /* skip a block that isn't valid JSON */
    }
    from = end;
  }
  return jobs;
}

const stripTags = (s) => String(s || '').replace(/<[^>]+>/g, ' ');

export async function fromHiringOurHeroes(cfg, hill, get, { delayMs = cfg.delayMs ?? 1000 } = {}) {
  const leads = [];
  const seen = new Set();
  for (const place of cfg.places) {
    for (let page = 1; page <= (cfg.maxPages ?? 5); page++) {
      const url = `${cfg.origin}/jobs/in-${place}-utah-united-states${page > 1 ? `?page=${page}` : ''}`;
      const jobs = parseJobsList(await get(url));
      if (!jobs.length) break;
      for (const j of jobs) {
        if (seen.has(j.id)) continue;
        seen.add(j.id);
        const text = `${j.location || ''} ${j.title || ''} ${stripTags(j.description)}`;
        if (!hill.test(text) || !j.employer?.name) continue;
        leads.push({
          name: j.employer.name,
          source: 'Hiring Our Heroes',
          date: String(j.posted_at || '').slice(0, 10),
          evidence: `${j.title} (${j.location || 'Utah'})`,
          url: `${cfg.origin}/jobs/in-${place}-utah-united-states`,
        });
      }
      if (delayMs) await sleep(delayMs);
    }
  }
  return leads;
}

// ---------- Jobs by Workable ----------

/**
 * Jobs by Workable's public search (the JSON behind jobs.workable.com/search). Each place is read page by page
 * through `nextPageToken`; only Utah jobs that mention Hill AFB, HAFB or OO-ALC become leads. Posting text is
 * untrusted: it's only tested against the Hill pattern and the title goes through cell() in the report.
 */
export async function fromWorkable(cfg, hill, get, { delayMs = cfg.delayMs ?? 1000 } = {}) {
  const leads = [];
  const seen = new Set();
  for (const place of cfg.places) {
    let token = '';
    for (let page = 1; page <= (cfg.maxPages ?? 10); page++) {
      const q = new URLSearchParams({ location: place });
      if (token) q.set('pageToken', token);
      const data = await get(`${cfg.origin}/api/v1/jobs?${q}`);
      const jobs = Array.isArray(data?.jobs) ? data.jobs : [];
      for (const j of jobs) {
        const id = j?.id || j?.url;
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const name = typeof j.company?.title === 'string' ? j.company.title : '';
        const loc = j.location || {};
        const utah = loc.subregion === 'Utah' || (Array.isArray(j.locations) && j.locations.some((l) => /\bUtah\b/.test(String(l))));
        if (!name || !utah) continue;
        const text = `${loc.city || ''} ${Array.isArray(j.locations) ? j.locations.join(' ') : ''} ${j.title || ''} ${stripTags(j.description)}`;
        if (!hill.test(text)) continue;
        const url = typeof j.url === 'string' && j.url.startsWith(`${cfg.origin}/view/`) ? j.url : `${cfg.origin}/search?${new URLSearchParams({ location: place })}`;
        leads.push({
          name,
          source: 'Jobs by Workable',
          date: String(j.created || '').slice(0, 10),
          evidence: `${j.title || 'Job'} (${loc.city || 'Utah'})`,
          url,
        });
      }
      token = typeof data?.nextPageToken === 'string' ? data.nextPageToken : '';
      if (!jobs.length || !token) break;
      if (delayMs) await sleep(delayMs);
    }
  }
  return leads;
}

// ---------- USAspending ----------

const iso = (d) => d.toISOString().slice(0, 10);

/** Request bodies for the two USAspending searches (exported for tests). */
export function usaspendingBodies(cfg, today = new Date()) {
  const start = new Date(today.getTime() - (cfg.days ?? 120) * 86_400_000);
  const time_period = [{ start_date: iso(start), end_date: iso(today) }];
  const award_type_codes = ['A', 'B', 'C', 'D'];
  return {
    primes: {
      limit: 100,
      sort: 'Start Date',
      order: 'desc',
      fields: ['Recipient Name', 'Start Date', 'Description', 'Award ID'],
      filters: {
        award_type_codes,
        time_period,
        place_of_performance_locations: cfg.primeZips.map((zip) => ({ country: 'USA', state: 'UT', zip })),
        psc_codes: { require: [['Service']], exclude: (cfg.excludePscGroups || []).map((g) => ['Service', g]) },
      },
    },
    subs: {
      spending_level: 'subawards',
      limit: 100,
      sort: 'Sub-Award Date',
      order: 'desc',
      fields: ['Sub-Awardee Name', 'Sub-Award Date', 'Prime Recipient Name', 'Sub-Award Description'],
      filters: {
        award_type_codes,
        time_period,
        recipient_locations: cfg.subRecipientZips.map((zip) => ({ country: 'USA', state: 'UT', zip })),
      },
    },
  };
}

async function pages(post, endpoint, body, maxPages) {
  const rows = [];
  for (let page = 1; page <= maxPages; page++) {
    const res = await post(endpoint, { ...body, page });
    rows.push(...(res.results || []));
    if (!res.page_metadata?.hasNext) break;
  }
  return rows;
}

export async function fromUsaspending(cfg, post, today = new Date()) {
  const bodies = usaspendingBodies(cfg, today);
  const max = cfg.maxPages ?? 5;
  const windowStart = bodies.primes.filters.time_period[0].start_date;
  // A contract modified recently can have started years ago; only newly started ones are leads.
  const primes = (await pages(post, cfg.endpoint, bodies.primes, max)).filter((r) => (r['Start Date'] || '') >= windowStart);
  const subs = await pages(post, cfg.endpoint, bodies.subs, max);
  const awardUrl = (id) => (id ? `https://www.usaspending.gov/award/${encodeURIComponent(id)}` : 'https://www.usaspending.gov/search');
  return [
    ...primes.map((r) => ({
      name: r['Recipient Name'],
      source: 'USAspending: contract at Hill',
      date: r['Start Date'] || '',
      evidence: String(r.Description || 'Contract').slice(0, 90),
      url: awardUrl(r.generated_internal_id),
    })),
    ...subs.map((r) => ({
      name: r['Sub-Awardee Name'],
      source: 'USAspending: Hill-area subcontractor',
      date: r['Sub-Award Date'] || '',
      evidence: `Sub to ${r['Prime Recipient Name'] || '?'}: ${String(r['Sub-Award Description'] || '').slice(0, 70)}`,
      url: awardUrl(r.prime_award_generated_internal_id),
    })),
  ].filter((l) => l.name);
}

// ---------- SAM.gov: new registrations in Hill-area ZIPs ----------
// A public SAM.gov key allows only 10 requests a day (1,000 with a SAM.gov role), and the Entity API returns
// 10 companies a page, so the search is narrow (registered in the last `days` days) and stops at `maxPages`.

const mdy = (d) => `${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}/${d.getUTCFullYear()}`;

/** One page of the search, without the key (added only at request time, so it can't end up in a log). */
export function samEntityUrl(cfg, page = 0, today = new Date()) {
  const u = new URL(cfg.endpoint);
  const start = new Date(today.getTime() - (cfg.days ?? 14) * 86_400_000);
  u.searchParams.set('registrationStatus', 'A');
  u.searchParams.set('physicalAddressProvinceOrStateCode', 'UT');
  u.searchParams.set('physicalAddressZipPostalCode', cfg.zips.join('~'));
  u.searchParams.set('registrationDate', `[${mdy(start)},${mdy(today)}]`);
  u.searchParams.set('includeSections', 'entityRegistration,coreData,assertions');
  u.searchParams.set('page', String(page));
  u.searchParams.set('size', '10');
  return u;
}

const ymd = (s) => {
  const t = String(s || '');
  const m = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  return m ? `${m[3]}-${m[1]}-${m[2]}` : t.slice(0, 10);
};

/**
 * Leads from one page of Entity API results, and why the rest were skipped.
 * Skipped: sole proprietors (the name is often a person's), government offices, grants-only registrations (Z1)
 * and industries outside `naicsPrefixes`.
 */
export function samEntityLeads(json, cfg) {
  const leads = [];
  const skipped = { soleProprietor: 0, government: 0, grantsOnly: 0, otherIndustry: 0 };
  for (const e of json?.entityData || []) {
    const reg = e.entityRegistration || {};
    const core = e.coreData || {};
    const gs = e.assertions?.goodsAndServices || {};
    const structure = `${core.generalInformation?.entityStructureCode || ''} ${core.generalInformation?.entityStructureDesc || ''}`;
    if (!reg.legalBusinessName) continue;
    if (/\b2J\b|sole proprietor/i.test(structure)) skipped.soleProprietor++;
    else if (/\b2A\b|government/i.test(structure)) skipped.government++;
    else if (reg.purposeOfRegistrationCode === 'Z1') skipped.grantsOnly++;
    else {
      const naics = String(gs.primaryNaics || '');
      if (!cfg.naicsPrefixes.some((p) => naics.startsWith(p))) {
        skipped.otherIndustry++;
        continue;
      }
      const what = (gs.naicsList || []).find((n) => String(n.naicsCode) === naics)?.naicsDescription || `NAICS ${naics}`;
      const city = core.physicalAddress?.city || 'Utah';
      const site = String(core.entityInformation?.entityURL || '').trim();
      leads.push({
        name: reg.legalBusinessName,
        source: 'SAM.gov: new registration',
        date: ymd(reg.registrationDate),
        evidence: `${what} (${city})${reg.dbaName ? `, also known as ${reg.dbaName}` : ''}${reg.ueiSAM ? `, UEI ${reg.ueiSAM}` : ''}`,
        url: /^https:\/\/[^\s"<>]+$/.test(site) ? site : '',
      });
    }
  }
  return { leads, skipped };
}

/** Every page up to `maxPages`; `more` is true when SAM.gov had more than were read. */
export async function fromSamEntities(cfg, get, today = new Date()) {
  const leads = [];
  const skipped = { soleProprietor: 0, government: 0, grantsOnly: 0, otherIndustry: 0 };
  let total = null;
  let read = 0;
  let more = false;
  for (let page = 0; page < (cfg.maxPages ?? 4); page++) {
    const json = await get(samEntityUrl(cfg, page, today));
    const rows = json?.entityData || [];
    if (Number.isFinite(json?.totalRecords)) total = json.totalRecords;
    read += rows.length;
    const r = samEntityLeads(json, cfg);
    leads.push(...r.leads);
    for (const k of Object.keys(skipped)) skipped[k] += r.skipped[k];
    const done = rows.length < 10 || (total != null && read >= total);
    if (done) break;
    if (page === (cfg.maxPages ?? 4) - 1) more = true;
  }
  return { leads, skipped, read, total: total ?? read, more };
}

/** One line for the report: what SAM.gov returned and what was left out. */
export function samSummary(r) {
  if (!r) return '';
  const s = r.skipped;
  const left = [
    s.otherIndustry && `${s.otherIndustry} in other industries`,
    s.soleProprietor && `${s.soleProprietor} sole proprietors`,
    s.government && `${s.government} government offices`,
    s.grantsOnly && `${s.grantsOnly} registered for grants only`,
  ].filter(Boolean);
  return `SAM.gov: ${r.total} new registration${r.total === 1 ? '' : 's'} in Hill-area ZIPs, ${r.leads.length} listed above${left.length ? `; left out: ${left.join(', ')}` : ''}.${r.more ? ` Only the first ${r.read} were read (daily request limit): search SAM.gov for the rest.` : ''}`;
}

// ---------- memory between runs ----------
// The report embeds the names it has listed so far in a hidden comment; the workflow passes the
// last employer-leads issue back in, so a company is "new this week" only once.

const STATE_RE = /<!-- employer-leads-state (\{[\s\S]*?\}) -->/;

/** { normalizedName: 'YYYY-MM-DD first listed' } from a previous report or issue body. */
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

/** Adds this run's new names and drops ones first listed more than a year ago. */
export function nextState(prev, newRows, date) {
  const cutoff = new Date(new Date(date).getTime() - 365 * 86_400_000).toISOString().slice(0, 10);
  const out = {};
  for (const [k, v] of Object.entries(prev)) if (typeof v === 'string' && v >= cutoff) out[k] = v;
  for (const r of newRows) out[normalizeName(r.name)] ??= date;
  return out;
}

// ---------- grouping and report ----------

// Sources that show a company exists near Hill, but not that it's hiring: a company reviewed before
// isn't "hiring again" because of them, or a recurring contract would re-list it every week.
const ACTIVITY_ONLY = /^(USAspending|SAM\.gov)/;

/** Groups leads by company and sorts them into on-site, reviewed-before, ignored and new. */
export function classifyLeads(leads, { employers, reviewed, aliases = {}, ignore = [], state = {} }) {
  const onSite = makeMatcher([
    ...employers.flatMap((e) => [...keysFor(e.name), ...(e.aliases || []).map(normalizeName), normalizeName(e.id.replace(/-/g, ' '))].map((k) => [k, e.id])),
    ...Object.entries(aliases).map(([k, id]) => [normalizeName(k), id]),
  ]);
  const seenBefore = makeMatcher(reviewed.flatMap((n) => keysFor(n).map((k) => [k, n])));
  const ignored = makeMatcher(ignore.map((n) => [normalizeName(n), n]));

  const groups = new Map();
  for (const l of leads) {
    const key = normalizeName(l.name);
    if (!key) continue;
    if (!groups.has(key)) groups.set(key, { name: l.name, sources: new Set(), latest: '', evidence: [], urls: [], count: 0 });
    const g = groups.get(key);
    g.count++;
    g.sources.add(l.source);
    if (l.date > g.latest) g.latest = l.date;
    if (g.evidence.length < 3 && !g.evidence.includes(l.evidence)) g.evidence.push(l.evidence);
    if (g.urls.length < 1 && l.url) g.urls.push(l.url);
  }
  const out = { new: [], pending: [], returning: [], reviewedQuiet: [], onSite: [], ignored: [] };
  for (const g of groups.values()) {
    const row = { ...g, sources: [...g.sources] };
    if (ignored(g.name)) out.ignored.push(row);
    else if ((row.employerId = onSite(g.name))) out.onSite.push(row);
    else if ((row.reviewedAs = seenBefore(g.name))) {
      // Already reviewed: only a job posting is news. A recurring contract would re-list it every week.
      if (row.sources.some((s) => !ACTIVITY_ONLY.test(s))) out.returning.push(row);
      else out.reviewedQuiet.push(row);
    } else if (state[normalizeName(g.name)]) {
      row.firstListed = state[normalizeName(g.name)];
      out.pending.push(row);
    } else out.new.push(row);
  }
  const order = (a, b) => b.latest.localeCompare(a.latest) || b.count - a.count || a.name.localeCompare(b.name);
  for (const k of Object.keys(out)) out[k].sort(order);
  return out;
}

// Contract amounts never go in the public issue (same rule as the repo; see test/no-contract-dollars.test.mjs).
// USAspending descriptions sometimes quote one ("CONTRACT CEILING OF $16,233,789.65"), possibly cut off mid-number.
const AMOUNT = [
  /(?:US)?\$\s?\d[\d,]*(?:\.\d*)?(?:\s?(?:[kmb]|mm|thousand|mil\w*|bil\w*)\b)?/gi, // $16,233,789.65  $1.2M  $40 million
  /\bUSD\s?\d[\d,]*(?:\.\d*)?(?:\s?(?:[kmb]|mm|thousand|mil\w*|bil\w*)\b)?/gi, // USD 1,000,000
  /\b\d[\d,]*(?:\.\d+)?\s?(?:thousand|million|billion|mil|bil)\b(?:\s?dollars)?/gi, // 21.6 million
  /\b\d[\d,]*(?:\.\d+)?\s?dollars\b/gi, // 500,000 dollars
];
export const redactAmounts = (s) => AMOUNT.reduce((t, re) => t.replace(re, '[amount removed]'), String(s));

// Issue text is read by people and by Claude tasks, so outside text can't add markup, links, hidden
// comments or @mentions: angle brackets are dropped, Markdown characters escaped, @ written as &#64;
// (the same rule as find-news.mjs and warn-watch.mjs).
export const cell = (s) =>
  redactAmounts(s ?? '').replace(/[<>]/g, '').replace(/([|[\]\\`*_])/g, '\\$1').replace(/@/g, '&#64;').replace(/\s+/g, ' ').trim();

// A source link only when it's https with nothing that could end the Markdown link early or open a comment.
export const sourceLink = (url) => {
  if (typeof url !== 'string' || !/^https:\/\/[^\s<>()\[\]`"']+$/.test(url) || redactAmounts(url) !== url) return '';
  return ` ([source](${url}))`;
};

export function renderReport(c, { date, failed = {}, state = {}, sweep = false, notes = [] }) {
  const table = (rows, extra) =>
    rows.length
      ? '| Company | Seen in | Latest | Evidence |\n|---|---|---|---|\n' +
        rows.map((r) => `| ${cell(r.name)}${extra ? extra(r) : ''} | ${cell(r.sources.join(', '))} | ${r.latest || '?'} | ${cell(r.evidence.join('; '))}${sourceLink(r.urls[0])} |`).join('\n')
      : 'None.';
  const failures = Object.entries(failed);
  const pending = c.pending || [];
  if (sweep) return renderSweep(c, { date, failures, table });
  return [
    `Employer leads for ${date}: companies with Hill-area activity that aren't on the site yet.`,
    '',
    'Review each one the usual way (data/CANDIDATES.md): a real Hill presence, and at least one Hill-area job open today on its own careers page (not one that depends on a contract it has yet to win). Construction, supply-only and staffing-for-a-client firms are skipped. Nothing here is added automatically. Logging a company in CANDIDATES.md takes it off this list.',
    '',
    `## New this week (${c.new.length})`,
    table(c.new),
    '',
    `## Reviewed before, hiring again (${c.returning.length})`,
    'Already in data/CANDIDATES.md but not on the site, with a Hill-related job posting this week. They may now qualify.',
    table(c.returning, (r) => (normalizeName(r.reviewedAs) !== normalizeName(r.name) ? ` (as "${cell(r.reviewedAs)}")` : '')),
    '',
    `<details><summary>Still to review from earlier weeks (${pending.length})</summary>`,
    '',
    table(pending, (r) => ` (listed ${r.firstListed})`),
    '',
    '</details>',
    '',
    `On the site already: ${c.onSite.length} employers seen this week. Reviewed before with contract activity only: ${(c.reviewedQuiet || []).length}. Ignored (government offices): ${c.ignored.length}.`,
    ...notes.filter(Boolean).map((n) => cell(n)),
    ...(failures.length ? ['', '## Sources that failed', ...failures.map(([k, v]) => `- ${cell(k)}: ${cell(v)}`)] : []),
    '',
    `<!-- employer-leads-state ${JSON.stringify(state)} -->`,
  ].join('\n');
}

function renderSweep(c, { date, failures, table }) {
  const never = [...c.new, ...(c.pending || [])];
  const quiet = c.reviewedQuiet || [];
  return [
    `Annual employer sweep for ${date}: every company with Hill-area activity in about the last 3 years that isn't on the site.`,
    '',
    'Review each one the usual way (data/CANDIDATES.md): a real Hill presence, and at least one Hill-area job open today on its own careers page (not one that depends on a contract it has yet to win). Construction, supply-only and staffing-for-a-client firms are skipped. Nothing here is added automatically. This issue is a one-time list; the weekly employer-leads check is unchanged.',
    '',
    `## Never reviewed (${never.length})`,
    table(never),
    '',
    `## Reviewed before, hiring again (${c.returning.length})`,
    'Already in data/CANDIDATES.md but not on the site, with a current Hill-related job posting. They may now qualify.',
    table(c.returning, (r) => (normalizeName(r.reviewedAs) !== normalizeName(r.name) ? ` (as "${cell(r.reviewedAs)}")` : '')),
    '',
    `## Reviewed before, contract activity only (${quiet.length})`,
    'Already in data/CANDIDATES.md, with Hill contract activity but no job posting found. Worth a yearly look at their careers pages.',
    table(quiet, (r) => (normalizeName(r.reviewedAs) !== normalizeName(r.name) ? ` (as "${cell(r.reviewedAs)}")` : '')),
    '',
    `On the site already: ${c.onSite.length} employers seen in the sweep. Ignored (government offices): ${c.ignored.length}.`,
    ...(failures.length ? ['', '## Sources that failed', ...failures.map(([k, v]) => `- ${cell(k)}: ${cell(v)}`)] : []),
  ].join('\n');
}

/** Splits a report at line breaks into pieces of at most `max` characters (GitHub issues and comments cap at 65,536). */
export function splitReport(md, max = 60_000) {
  const parts = [];
  let cur = '';
  for (const line of String(md).split('\n')) {
    const piece = line.length > max ? line.slice(0, max - 1) + '…' : line;
    if (cur && cur.length + 1 + piece.length > max) {
      parts.push(cur);
      cur = piece;
    } else cur = cur ? `${cur}\n${piece}` : piece;
  }
  if (cur || !parts.length) parts.push(cur);
  return parts.map((p, i, all) => (all.length > 1 ? `${p}\n\n_Part ${i + 1} of ${all.length}._` : p));
}

// ---------- main ----------

async function main() {
  const arg = (name) => {
    const i = process.argv.indexOf(name);
    return i > -1 ? process.argv[i + 1] : null;
  };
  const sweep = process.argv.includes('--sweep');
  const cfg = JSON.parse(await readFile(path.join(ROOT, 'data/discovery.json'), 'utf8'));
  if (sweep) cfg.usaspending = { ...cfg.usaspending, days: cfg.sweep.days, maxPages: cfg.sweep.maxPages };
  const { employers } = JSON.parse(await readFile(path.join(ROOT, 'data/employers.json'), 'utf8'));
  const reviewed = reviewedNames(await readFile(path.join(ROOT, 'data/CANDIDATES.md'), 'utf8'));
  const hill = new RegExp(cfg.hillPattern, 'i');
  const client = makeClient(globalThis.fetch, 30_000, USER_AGENT);

  const leads = [];
  const failed = {};
  try {
    leads.push(...(await fromHiringOurHeroes(cfg.hiringOurHeroes, hill, (url) => client(url))));
  } catch (err) {
    failed['Hiring Our Heroes'] = err.message;
  }
  if (cfg.workable) {
    try {
      leads.push(...(await fromWorkable(cfg.workable, hill, (url) => client(url, { json: true }))));
    } catch (err) {
      failed['Jobs by Workable'] = err.message;
    }
  }
  try {
    const post = (url, body) => client(url, { method: 'POST', json: true, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
    leads.push(...(await fromUsaspending(cfg.usaspending, post)));
  } catch (err) {
    failed.USAspending = err.message;
  }
  // SAM.gov: weekly run only (the yearly sweep would need far more than the daily request limit).
  const key = process.env.SAM_API_KEY || '';
  let sam = null;
  if (key && !sweep && cfg.sam) {
    try {
      const get = (u) => {
        const withKey = new URL(u);
        withKey.searchParams.set('api_key', key);
        return client(withKey.toString(), { json: true });
      };
      sam = await fromSamEntities(cfg.sam, get);
      leads.push(...sam.leads);
    } catch (err) {
      failed['SAM.gov'] = String(err.message).replaceAll(key, '[key]');
    }
  }
  const tried = 2 + (cfg.workable ? 1 : 0) + (key && !sweep && cfg.sam ? 1 : 0);

  const prevPath = arg('--prev');
  const prev = prevPath && !sweep ? readState(await readFile(prevPath, 'utf8').catch(() => '')) : {};
  const date = new Date().toISOString().slice(0, 10);
  const c = classifyLeads(leads, { employers, reviewed, aliases: cfg.aliases, ignore: cfg.ignore, state: prev });
  const state = nextState(prev, c.new, date);
  const notes = sweep ? [] : [sam ? samSummary(sam) : key ? '' : 'SAM.gov new registrations: off (no SAM_API_KEY).'];
  const report = renderReport(c, { date, failed, state, sweep, notes });
  const counts = { fresh: c.new.length, returning: c.returning.length, pending: c.pending.length };
  const reportPath = arg('--report');
  if (reportPath) await writeFile(reportPath, report + '\n');
  const partsDir = arg('--parts-dir');
  if (partsDir) {
    await mkdir(partsDir, { recursive: true });
    const parts = splitReport(report);
    for (const [i, p] of parts.entries()) await writeFile(path.join(partsDir, `${i + 1}.md`), p + '\n');
  }
  const countPath = arg('--count');
  if (countPath) await writeFile(countPath, `${counts.fresh} ${counts.returning} ${counts.pending}\n`);
  console.log(report);
  console.log(`\n${leads.length} raw leads: ${counts.fresh} new this week, ${counts.pending} still to review, ${counts.returning} reviewed before and hiring again, ${c.onSite.length} on the site, ${c.ignored.length} ignored`);
  // Every source failing means the report says nothing useful: fail the run so it shows up red.
  if (Object.keys(failed).length >= tried) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
