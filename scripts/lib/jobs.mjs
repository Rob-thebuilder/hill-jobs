// Job postings shared by the Openings page, employer pages and job-type pages.
// A job is { title, url?, posted?, pay?, firstSeen? }:
//   url       https link to the posting on the employer's own site (or USAJOBS), checked here
//   posted    YYYY-MM-DD the source says it was posted
//   pay       { min, max, per: 'hour' | 'year', levels? } as posted, never estimated (levels: the posting
//             gives a range for each of that many job levels; min and max cover them all)
//   firstSeen YYYY-MM-DD the build first saw it (from the title history file)
// Node built-ins only. Nothing here fetches.

/** The https URL, resolved against base, or null. With `sameHostAs`, the host must match that URL's host. */
export function safeUrl(raw, base, sameHostAs = null) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let u;
  try {
    u = new URL(raw.trim(), base);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  if (sameHostAs) {
    let h;
    try {
      h = new URL(sameHostAs).hostname;
    } catch {
      return null;
    }
    if (u.hostname !== h) return null;
  }
  u.port = ''; // USAJOBS gives "https://www.usajobs.gov:443/job/…"
  return u.toString();
}

const pad = (n) => String(n).padStart(2, '0');
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

const MOUNTAIN = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Denver', year: 'numeric', month: '2-digit', day: '2-digit' });

/** YYYY-MM-DD from the date formats job sites use, or null. Unix seconds/ms become the Mountain Time date. */
export function parseDate(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number' || /^\d{9,13}$/.test(String(v))) {
    const n = Number(v);
    const d = new Date(n < 1e11 ? n * 1000 : n);
    if (Number.isNaN(d.getTime())) return null;
    const ymd = MOUNTAIN.format(d);
    return ymd >= '2000-01-01' && ymd <= '2100-12-31' ? ymd : null;
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/); // 04/29/19 or 04/29/2019
  if (m) return valid(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1], +m[2]);
  m = s.match(/^([A-Za-z]{3})[a-z]*\.? (\d{1,2}), (\d{4})$/); // Oct 19, 2026
  if (m && MONTHS[m[1].toLowerCase()]) return valid(+m[3], MONTHS[m[1].toLowerCase()], +m[2]);
  return null;
}
function valid(y, mo, d) {
  if (y < 2000 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCDate() === d ? `${y}-${pad(mo)}-${pad(d)}` : null;
}

/** Days from date a to date b (YYYY-MM-DD). */
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

/** Workday's "Posted Today" / "Posted Yesterday" / "Posted 3 Days Ago" as a date; "30+ Days Ago" gives null. */
export function workdayPosted(text, today) {
  const s = String(text || '');
  let n = null;
  if (/posted today/i.test(s)) n = 0;
  else if (/posted yesterday/i.test(s)) n = 1;
  else {
    const m = s.match(/posted (\d+) days? ago/i);
    if (m) n = Number(m[1]);
  }
  if (n === null || !today) return null;
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

const money = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null;
  if (typeof v !== 'string') return null;
  const n = Number(v.replace(/[$,\s]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * { min, max, per } from posted numbers, or null. `per` comes from words like "per year", "PA",
 * "Per Hour", "PH". Hourly pay must be $5–$300 and yearly $10,000–$500,000, so a typo never shows.
 */
export function makePay(min, max, interval) {
  const lo = money(min);
  const hi = money(max) ?? lo;
  const i = String(interval || '').toLowerCase().replace(/[^a-z]/g, '');
  const per = /^(ph|perhour|hour|hourly)$/.test(i) ? 'hour' : /^(pa|peryear|year|yearly|annual|annually|perannum|salary)$/.test(i) ? 'year' : null;
  if (!lo || !per || hi < lo) return null;
  const [floor, ceil] = per === 'hour' ? [5, 300] : [10000, 500000];
  if (lo < floor || hi > ceil) return null;
  return { min: lo, max: hi, per };
}

/** "$30.63–$35.74 an hour", "$55,000–$75,000 a year" (", across 2 levels"), or "$61,000 a year" when min = max. */
export function payLabel(pay) {
  if (!pay) return '';
  const f = (n) => (pay.per === 'hour' ? `$${n.toFixed(2)}` : `$${Math.round(n).toLocaleString('en-US')}`);
  const range = pay.min === pay.max ? f(pay.min) : `${f(pay.min)}–${f(pay.max)}`;
  return `${range} ${pay.per === 'hour' ? 'an hour' : 'a year'}${pay.levels > 1 ? `, across ${pay.levels} levels` : ''}`;
}

// Full-time hours in a year (40 x 52), only for comparing hourly with yearly pay in the filter. What shows is always as posted.
export const HOURS_A_YEAR = 2080;

/** The top of a job's posted range as a whole yearly amount, for the pay filter; 0 with no posted pay. */
export const payTop = (pay) => (pay ? Math.round(pay.per === 'hour' ? pay.max * HOURS_A_YEAR : pay.max) : 0);

/** Middle value of a list (the lower one of two), so it's always a number someone posted. */
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)];

/**
 * What most postings pay: the middle low end and the middle top end, per unit, when at least `least`
 * openings post pay that way: { hour: { min, max, n }, year: {…} }. One outlier can't stretch it.
 */
export function typicalPay(jobs, least = 5) {
  const out = {};
  for (const per of ['hour', 'year']) {
    const list = jobs.filter((j) => j.pay?.per === per).map((j) => j.pay);
    if (list.length >= least) out[per] = { min: middle(list.map((p) => p.min)), max: middle(list.map((p) => p.max)), n: list.length };
  }
  return out;
}

/** Lowest and highest posted pay per unit across jobs: { hour: { min, max, n }, year: {…} }. */
export function payRange(jobs) {
  const out = {};
  for (const j of jobs) {
    if (!j.pay) continue;
    const r = (out[j.pay.per] ||= { min: Infinity, max: -Infinity, n: 0 });
    r.min = Math.min(r.min, j.pay.min);
    r.max = Math.max(r.max, j.pay.max);
    r.n++;
  }
  return out;
}

/** One USAJOBS search result item as a job, or null without a usable title. */
export function usajobsJob(item, cleanTitle) {
  const d = item?.MatchedObjectDescriptor;
  const title = cleanTitle(d?.PositionTitle);
  if (!title) return null;
  const rem = Array.isArray(d?.PositionRemuneration) ? d.PositionRemuneration[0] : null;
  const url = safeUrl(d?.PositionURI, undefined, 'https://www.usajobs.gov/');
  return tidy({
    title,
    url,
    posted: parseDate(d?.PublicationStartDate),
    closes: parseDate(d?.ApplicationCloseDate),
    pay: rem ? makePay(rem.MinimumRange, rem.MaximumRange, rem.RateIntervalCode) : null,
    fed: fedInfo(d),
  });
}

/**
 * The federal details a job seeker searches by, from documented USAJOBS fields: occupational series
 * (JobCategory: "2210", "Information Technology Management"), pay plan and grade range (JobGrade,
 * UserArea.Details.LowGrade/HighGrade: GS 11–12), schedule ("Full-time") and appointment ("Permanent").
 * Anything malformed is dropped. Returns null when nothing is usable.
 */
export function fedInfo(d) {
  const str = (v, max) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : '');
  const cats = Array.isArray(d?.JobCategory) ? d.JobCategory : [];
  const series = cats.map((c) => String(c?.Code ?? '').trim()).filter((c) => /^\d{4}$/.test(c));
  const names = cats.map((c) => str(c?.Name, 80)).filter(Boolean);
  const planRaw = Array.isArray(d?.JobGrade) ? str(d.JobGrade[0]?.Code, 4).toUpperCase() : '';
  const plan = /^[A-Z]{2}$/.test(planRaw) ? planRaw : '';
  const grade = (v) => { const g = String(v ?? '').trim(); return /^\d{1,2}$/.test(g) && Number(g) > 0 ? Number(g) : 0; };
  const det = d?.UserArea?.Details || {};
  let low = grade(det.LowGrade);
  let high = grade(det.HighGrade) || low;
  if (!low) low = high;
  if (low > high) [low, high] = [high, low];
  const schedule = Array.isArray(d?.PositionSchedule) ? str(d.PositionSchedule[0]?.Name, 30) : '';
  const type = Array.isArray(d?.PositionOfferingType) ? str(d.PositionOfferingType[0]?.Name, 30) : '';
  const out = {};
  if (series.length) out.series = [...new Set(series)];
  if (names.length) out.names = [...new Set(names)];
  if (plan) out.plan = plan;
  if (plan && low) { out.low = low; out.high = high; }
  if (schedule) out.schedule = schedule;
  if (type) out.type = type;
  return Object.keys(out).length ? out : null;
}

/** The posting's close date (USAJOBS gives one) is before today (YYYY-MM-DD, Mountain). */
export function isClosed(job, today) {
  return !!job?.closes && job.closes < today;
}

/** Drops empty fields so the JSON stays small. */
export function tidy(job) {
  const out = { title: job.title };
  for (const k of ['url', 'posted', 'closes', 'pay', 'fed', 'firstSeen']) if (job[k]) out[k] = job[k];
  return out;
}

/** One entry per title (the first one seen keeps its link and date). */
export function uniqueByTitle(jobs) {
  const seen = new Map();
  for (const j of jobs) if (j?.title && !seen.has(j.title)) seen.set(j.title, j);
  return [...seen.values()];
}

/** Two job titles name the same job when they match ignoring case, spacing and punctuation. */
export const sameTitle = (a, b) => String(a || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() === String(b || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Every employer's current jobs: USAJOBS for federal cards when it has any, else the careers site,
 * the same rule the pages already use for titles. A federal card with both gets USAJOBS plus the
 * careers source's other titles. Returns { id: [job, …] }.
 */
export function jobsByEmployer(employers, jobCounts, careers, today = null) {
  const out = {};
  for (const e of employers) {
    const usa = jobCounts?.jobs?.[e.id];
    const site = careers?.jobs?.[e.id] || [];
    // A federal employer with a careers source too (Air Force Civilian Service's Direct Hire list) gets
    // both: USAJOBS first, then the other source's titles that USAJOBS doesn't already have.
    const raw = usa?.length ? (site.length ? [...usa, ...site.filter((j) => !usa.some((u) => sameTitle(u.title, j.title)))] : usa) : site;
    // A posting whose close date has passed never shows, even if a source still lists it.
    const list = today ? raw.filter((j) => !isClosed(j, today)) : raw;
    if (list.length) out[e.id] = uniqueByTitle(list);
  }
  return out;
}

const HISTORY_KEEP_DAYS = 45;

/**
 * Adds firstSeen to every job from the history file and returns the updated history.
 * history: { started: 'YYYY-MM-DD', seen: { "<employer id>\t<title>": 'YYYY-MM-DD' } } or null.
 * Entries not seen for 45 days are dropped, so a reposted job counts as new again.
 */
export function applyHistory(byId, history, today) {
  const prev = history && typeof history === 'object' && history.seen && typeof history.seen === 'object' ? history : null;
  const started = prev?.started && parseDate(prev.started) ? prev.started : today;
  const seen = {};
  const lastSeen = {};
  for (const [k, v] of Object.entries(prev?.seen || {})) {
    const first = parseDate(Array.isArray(v) ? v[0] : v);
    const last = parseDate(Array.isArray(v) ? v[1] : v) || first;
    if (first && last && daysBetween(last, today) <= HISTORY_KEEP_DAYS) {
      seen[k] = first;
      lastSeen[k] = last;
    }
  }
  for (const [id, jobs] of Object.entries(byId)) {
    for (const j of jobs) {
      const k = `${id}\t${j.title}`;
      if (!seen[k]) seen[k] = today;
      lastSeen[k] = today;
      j.firstSeen = seen[k];
    }
  }
  const out = { started, seen: {} };
  for (const k of Object.keys(seen).sort()) out.seen[k] = [seen[k], lastSeen[k]];
  return out;
}

export const NEW_DAYS = 7;

/**
 * True when the job is new this week: posted in the last 7 days, or (with no posted date) first seen
 * in the last 7 days but after the history began. On the very first run nothing counts as new.
 */
export function isNew(job, today, historyStarted = null) {
  if (job.posted) {
    const d = daysBetween(job.posted, today);
    return d >= 0 && d < NEW_DAYS;
  }
  if (!job.firstSeen || !historyStarted || job.firstSeen <= historyStarted) return false;
  const d = daysBetween(job.firstSeen, today);
  return d >= 0 && d < NEW_DAYS;
}

/** The date to sort by and show: posted if known, else first seen. */
export const jobDate = (job) => job.posted || job.firstSeen || null;


/**
 * True when a title says a clearance is involved: "Secret clearance", "TS/SCI", "Top Secret",
 * "Clearance Required", "Polygraph". Only the title is checked, so this misses jobs that mention a
 * clearance only in the posting; the pages say so.
 */
export function mentionsClearance(title) {
  return /\b(secret|ts\s*\/\s*sci|sci|clearance|clearances|polygraph|full[\s-]scope poly|ci poly)\b/i.test(String(title || ''));
}
