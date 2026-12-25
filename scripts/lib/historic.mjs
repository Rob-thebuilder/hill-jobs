// Past USAJOBS postings at Hill AFB, from the official USAJOBS Historic JOA API
// (https://developer.usajobs.gov/api-reference/get-api-historicjoa). It covers every current and past
// USAJOBS posting, needs no key, and is documented for programs to call (the data.usajobs.gov robots.txt
// is aimed at crawlers; the build's job counts already use the documented Search API on the same host).
//
// The API can't filter by place, so each month is pulled for the departments that hire at Hill and
// filtered here to postings that list Hill AFB, Utah. Each posting gets a scope:
//   'hill'        every location is in Utah (most list only Hill AFB)
//   'few'         Hill plus up to 9 other places (e.g. AFMC direct-hire postings for 6 test bases, DLA IT jobs at 8 sites)
//   'nationwide'  11+ places (some list 45-82 bases); these say little about Hill and stay out of the summary's job ranking
//
// Field names checked against the live API on 2026-12-06 (they are lowercase in the response:
// positionlocations, jobcategories, hiringpaths). Node built-ins only.

import { cleanTitle } from './usajobs.mjs';

export const HISTORIC_URL = 'https://data.usajobs.gov/api/historicjoa';
export const USER_AGENT = 'WorkAtHill-PastPostings/1.0 (+https://workathill.com)';
export const PAST_SCHEMA = 1;

// Departments with employers on the site: Air Force (AF0M, AF1M, AF1Y), Defense agencies (DLA, DISA,
// DeCA, DHA, DCMA) and the Army (Corps of Engineers). In Oct 2026 AF had 69 Hill postings, DD 41, AR 0.
export const DEPARTMENTS = ['AF', 'DD', 'AR'];

/** A posting listing this many places or more is nationwide. Nov 2026: 25 Hill-only, 56 at 2-10 places, 9 at 45+. */
export const NATIONWIDE_AT = 11;

const pad = (n) => String(n).padStart(2, '0');

/** First and last day of a YYYY-MM month: ['2026-10-01', '2026-10-31']. */
export function monthRange(month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')) throw new Error(`bad month "${month}" (want YYYY-MM)`);
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${month}-01`, `${month}-${pad(last)}`];
}

/** The `count` months ending with `end` (YYYY-MM), oldest first. */
export function monthsEnding(end, count) {
  monthRange(end);
  let [y, m] = end.split('-').map(Number);
  const out = [];
  for (let i = 0; i < count; i++) {
    out.unshift(`${y}-${pad(m)}`);
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}

/** The last full month before `date`, in Mountain Time. */
export function lastFullMonth(date = new Date()) {
  const [y, m] = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit' })
    .format(date).split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${pad(m - 1)}`;
}

/** The first page's URL for one department and month. */
export function monthUrl(dept, month, base = HISTORIC_URL) {
  const [from, to] = monthRange(month);
  const u = new URL(base);
  u.searchParams.set('HiringDepartmentCodes', dept);
  u.searchParams.set('StartPositionOpenDate', from);
  u.searchParams.set('EndPositionOpenDate', to);
  return u;
}

/** The API's `paging.next` (a path like "/api/historicjoa?continuationtoken=…") as a URL on the same host, or null. */
export function nextUrl(next, base = HISTORIC_URL) {
  if (typeof next !== 'string' || !next.trim()) return null;
  let u;
  try {
    u = new URL(next, base);
  } catch {
    return null;
  }
  const b = new URL(base);
  return u.protocol === 'https:' && u.host === b.host && u.pathname.toLowerCase() === b.pathname.toLowerCase() ? u : null;
}

const locationsOf = (d) => (Array.isArray(d?.positionlocations) ? d.positionlocations : []);
const isHillPlace = (l) => /^hill\s+(afb|air force base)\b/i.test(String(l?.positionLocationCity || '').trim()) && /^(utah|ut)$/i.test(String(l?.positionLocationState || '').trim());
const inUtah = (l) => /^(utah|ut)$/i.test(String(l?.positionLocationState || '').trim());

/** 'hill', 'few' or 'nationwide' (see the top of this file). */
export function scopeOf(locs) {
  if (locs.length && locs.every(inUtah)) return 'hill';
  return locs.length >= NATIONWIDE_AT ? 'nationwide' : 'few';
}

/** True if a posting lists Hill AFB, Utah among its locations. */
export const isHillPosting = (d) => locationsOf(d).some(isHillPlace);

const yn = (v) => v === true || /^y(es)?$/i.test(String(v ?? ''));
const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const text = (v) => (v == null ? null : String(v).replace(/\s+/g, ' ').trim() || null);
const day = (v) => (/^\d{4}-\d{2}-\d{2}/.test(String(v ?? '')) ? String(v).slice(0, 10) : null);

/** The fields kept for one Hill posting (public announcement facts only; nothing about applicants). */
export function toRecord(d) {
  const id = Number(d.usajobsControlNumber);
  const locs = locationsOf(d);
  const per = /hour/i.test(d.salaryType || '') ? 'hour' : /year|annum/i.test(d.salaryType || '') ? 'year' : null;
  const min = num(d.minimumSalary);
  const max = num(d.maximumSalary);
  const grade = [text(d.minimumGrade), text(d.maximumGrade)].filter(Boolean);
  return {
    id,
    announcement: text(d.announcementNumber),
    opened: day(d.positionOpenDate),
    closes: day(d.positionCloseDate),
    status: text(d.positionOpeningStatus),
    agencyCode: text(d.hiringAgencyCode),
    agency: text(d.hiringAgencyName),
    office: text(d.hiringSubelementName),
    title: cleanTitle(d.positionTitle),
    series: (Array.isArray(d.jobcategories) ? d.jobcategories : []).map((c) => text(c?.series)).filter(Boolean),
    payScale: text(d.payScale),
    grades: grade.length === 2 && grade[0] === grade[1] ? grade[0] : grade.join('-') || null,
    pay: min || max ? { min, max, per } : null,
    appointment: text(d.appointmentType),
    schedule: text(d.workSchedule),
    openings: text(d.totalOpenings)?.toLowerCase() ?? null,
    hiringPaths: (Array.isArray(d.hiringpaths) ? d.hiringpaths : []).map((h) => text(h?.hiringPath)).filter(Boolean),
    clearance: text(d.securityClearance),
    locations: locs.length,
    scope: scopeOf(locs),
    url: Number.isInteger(id) && id > 0 ? `https://www.usajobs.gov/job/${id}` : null,
  };
}

/** Waits before each new try of a page that failed. A 36-month run on Dec 25, 2026 met long spells of HTTP 503. */
export const RETRY_WAITS_MS = [5_000, 20_000, 60_000];
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * One page of the API as JSON. Tries again after a timeout, a dropped connection, HTTP 429 or 5xx, or a
 * reply that isn't JSON (all seen from this API); any other status fails at once. HTTP 204 (an empty page)
 * gives null; fetchMonth decides whether that's the end of the list.
 */
async function getPage(url, label, { fetchImpl, timeoutMs, retryWaitsMs, sleep, log }) {
  for (let attempt = 0; ; attempt++) {
    let problem;
    let final = false;
    try {
      const res = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(timeoutMs) });
      if (res.status === 204) return null;
      if (res.ok) {
        try {
          return await res.json();
        } catch (err) {
          problem = err?.name === 'TimeoutError' ? 'timed out' : 'response was not JSON';
        }
      } else {
        res.body?.cancel?.();
        problem = `HTTP ${res.status}`;
        final = res.status !== 429 && res.status < 500;
      }
    } catch (err) {
      problem = err?.name === 'TimeoutError' ? 'timed out' : err?.name || 'network error';
    }
    if (final || attempt >= retryWaitsMs.length) throw new Error(`${label}: ${problem}`);
    log.log(`  ${label}: ${problem}, trying again in ${Math.round(retryWaitsMs[attempt] / 1000)} s`);
    await sleep(retryWaitsMs[attempt]);
  }
}

/**
 * Every Hill posting that opened in `month`, from every department. Throws if any department can't be
 * read completely, so a month is never recorded with a department missing.
 */
export async function fetchMonth(month, { departments = DEPARTMENTS, base = HISTORIC_URL, fetchImpl = globalThis.fetch, timeoutMs = 60_000, maxPages = 60, retryWaitsMs = RETRY_WAITS_MS, sleep = realSleep, log = console } = {}) {
  const byId = new Map();
  const seen = {};
  for (const dept of departments) {
    let url = monthUrl(dept, month, base);
    let pages = 0;
    let rows = 0;
    let total = null;
    while (url) {
      if (++pages > maxPages) throw new Error(`${dept} ${month}: more than ${maxPages} pages`);
      const body = await getPage(url, `${dept} ${month}`, { fetchImpl, timeoutMs, retryWaitsMs, sleep, log });
      // When a list ends exactly on a full page, the API still links a next page and answers it with an empty
      // 204 (Army, February 2024: 5,500 postings at 500 a page). It's the end only if every posting was read.
      if (body === null && total !== null && rows === total) break;
      if (!Array.isArray(body?.data)) throw new Error(`${dept} ${month}: no data list in response`);
      rows += body.data.length;
      // The first page's count is the whole list; later pages count what's left.
      if (pages === 1 && Number.isInteger(body?.paging?.metadata?.totalCount)) total = body.paging.metadata.totalCount;
      for (const d of body.data) {
        if (!isHillPosting(d)) continue;
        const r = toRecord(d);
        if (Number.isInteger(r.id) && r.id > 0 && r.title) byId.set(r.id, r);
      }
      url = nextUrl(body?.paging?.next, base);
    }
    seen[dept] = rows;
    log.log(`  ${dept} ${month}: ${rows} postings read, ${pages} page(s)`);
  }
  const postings = [...byId.values()].sort((a, b) => (a.opened || '').localeCompare(b.opened || '') || a.id - b.id);
  return { postings, read: seen };
}

/** One month's file. */
export function makeMonth(month, postings, { pulled, read = {} }) {
  return {
    schema: PAST_SCHEMA,
    month,
    pulled,
    source: HISTORIC_URL,
    departments: Object.keys(read),
    read,
    totals: {
      postings: postings.length,
      hill: postings.filter((p) => p.scope === 'hill').length,
      few: postings.filter((p) => p.scope === 'few').length,
      nationwide: postings.filter((p) => p.scope === 'nationwide').length,
    },
    postings,
  };
}

/** The month as text, one posting per line, so each commit's diff shows what changed. */
export function monthText(m) {
  const { postings, ...head } = m;
  const top = JSON.stringify(head, null, 1).replace(/\n}$/, '');
  const rows = postings.map((p) => ` ${JSON.stringify(p)}`).join(',\n');
  return `${top},\n "postings": [\n${rows}${rows ? '\n' : ''} ]\n}\n`;
}

export function validateMonth(m) {
  const errors = [];
  if (!m || typeof m !== 'object') return ['not an object'];
  if (m.schema !== PAST_SCHEMA) errors.push(`schema must be ${PAST_SCHEMA}`);
  try { monthRange(m.month); } catch { errors.push('month must be YYYY-MM'); }
  if (!Array.isArray(m.postings)) errors.push('postings must be a list');
  return errors;
}

// ---------- CSV and summary, rebuilt from every month on file ----------

const csvCell = (v) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`; // a spreadsheet must not read a title as a formula
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvRow = (cells) => cells.map(csvCell).join(',');

/** postings.csv: one row per posting, every month on file. */
export function postingsCsv(months) {
  const head = ['month', 'opened', 'closes', 'usajobs_id', 'title', 'series', 'pay_scale', 'grades', 'pay_min', 'pay_max', 'pay_per', 'agency_code', 'agency', 'office', 'appointment', 'schedule', 'openings', 'open_to_public', 'scope', 'locations', 'status', 'url'];
  const rows = [];
  for (const m of [...months].sort((a, b) => a.month.localeCompare(b.month))) {
    for (const p of m.postings) {
      rows.push(csvRow([
        m.month, p.opened, p.closes, p.id, p.title, p.series.join(' '), p.payScale, p.grades, p.pay?.min, p.pay?.max, p.pay?.per,
        p.agencyCode, p.agency, p.office, p.appointment, p.schedule, p.openings, openToPublic(p) ? 'yes' : 'no', p.scope, p.locations, p.status, p.url,
      ]));
    }
  }
  return `${[csvRow(head), ...rows].join('\n')}\n`;
}

export const openToPublic = (p) => p.hiringPaths.some((h) => /^the public$/i.test(h));
const titleKey = (t) => t.toLowerCase().replace(/\s+/g, ' ').trim();
const mdCell = (s) => String(s ?? '').replace(/[|\\`*_<>[\]]/g, (c) => `\\${c}`);

/**
 * SUMMARY.md: what Hill posts on USAJOBS and how often, over the last 12 months on file. Ranks jobs by
 * postings that are Hill-only or list Hill with a few other places; nationwide postings are counted per
 * month but left out of the ranking (one that lists 80 bases says little about Hill).
 */
export function summaryMd(months, { generated } = {}) {
  const sorted = [...months].sort((a, b) => a.month.localeCompare(b.month));
  const recent = sorted.slice(-12);
  const local = (p) => p.scope === 'hill' || p.scope === 'few';
  const posts = recent.flatMap((m) => m.postings.filter(local).map((p) => ({ ...p, month: m.month })));
  const span = recent.length ? `${recent[0].month} to ${recent[recent.length - 1].month}` : 'no months yet';

  const groups = new Map();
  for (const p of posts) {
    const k = titleKey(p.title);
    const g = groups.get(k) || { title: p.title, series: new Set(), n: 0, hill: 0, months: new Set(), last: '', public: 0 };
    g.n++;
    if (p.scope === 'hill') g.hill++;
    g.months.add(p.month);
    p.series.forEach((s) => g.series.add(s));
    if ((p.opened || '') > g.last) g.last = p.opened || '';
    if (openToPublic(p)) g.public++;
    groups.set(k, g);
  }
  const top = [...groups.values()].sort((a, b) => b.months.size - a.months.size || b.n - a.n || a.title.localeCompare(b.title)).slice(0, 40);

  const bySeries = new Map();
  for (const p of posts) for (const s of p.series) bySeries.set(s, (bySeries.get(s) || 0) + 1);
  const series = [...bySeries.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 20);

  const byAgency = new Map();
  for (const p of posts) {
    const k = `${p.agency || p.agencyCode || 'Unknown'}${p.agencyCode ? ` (${p.agencyCode})` : ''}`;
    byAgency.set(k, (byAgency.get(k) || 0) + 1);
  }
  const count = (m, scope) => m.postings.filter((p) => p.scope === scope).length;

  return [
    '# Hill AFB on USAJOBS: what gets posted, and how often',
    '',
    `Built ${generated || 'automatically'} from \`past-postings/\` (USAJOBS Historic JOA API). Covers ${span}.`,
    '"Hill only": every location is in Utah. "Hill + a few": Hill and up to 9 other places (often a test-center or DLA posting for several sites). "Nationwide": 11+ places; counted below but left out of the rankings.',
    '',
    '## Postings per month',
    '| Month | Hill only | Hill + a few | Open to the public (of those) | Nationwide |',
    '|---|---|---|---|---|',
    ...sorted.slice(-24).map((m) => `| ${m.month} | ${count(m, 'hill')} | ${count(m, 'few')} | ${m.postings.filter((p) => local(p) && openToPublic(p)).length} | ${count(m, 'nationwide')} |`),
    '',
    '## Jobs Hill posts again and again (last 12 months)',
    '"Months" is how many different months it was posted in: the higher, the more likely it opens again soon. Grades are left out, so GS-7 and GS-9 versions of a job count together.',
    '',
    '| Job title | Series | Months | Postings | Hill only | Open to the public | Last opened |',
    '|---|---|---|---|---|---|---|',
    ...top.map((g) => `| ${mdCell(g.title)} | ${[...g.series].sort().join(', ')} | ${g.months.size} | ${g.n} | ${g.hill} | ${g.public} | ${g.last} |`),
    '',
    '## Most-posted job series (last 12 months)',
    '| Series | Postings |',
    '|---|---|',
    ...series.map(([s, n]) => `| ${s} | ${n} |`),
    '',
    '## By hiring agency (last 12 months)',
    '| Agency | Postings |',
    '|---|---|',
    ...[...byAgency.entries()].sort((a, b) => b[1] - a[1]).map(([a, n]) => `| ${mdCell(a)} | ${n} |`),
    '',
  ].join('\n');
}

export const PAST_README = `# Past USAJOBS postings at Hill AFB

Every USAJOBS posting that listed Hill AFB, Utah, month by month, from the official
[USAJOBS Historic JOA API](https://developer.usajobs.gov/api-reference/get-api-historicjoa).
Written by \`scripts/record-past-postings.mjs\` (workflow "Past USAJOBS postings", early each month);
don't edit by hand.

## Files
- \`YYYY/YYYY-MM.json\`: postings that **opened** that month (Air Force, Defense agencies and Army),
  one per line. Status is as of the day it was pulled (\`pulled\`); the last two months are pulled again
  each run, so statuses settle.
- \`postings.csv\`: every posting on file, one row each.
- \`SUMMARY.md\`: postings per month, and the jobs Hill posts again and again.

## Notes
- \`scope\`: \`hill\` (every location in Utah), \`few\` (Hill and up to 9 other places) or
  \`nationwide\` (11+ places; some list 80 bases). Leave nationwide postings out of Hill trends.
- A posting can cover several hires ("openings": "few", "many" or a number); one row is one posting,
  not one hire.
- Pay and grades are only what the posting listed. Nothing about applicants is in this data.
`;
