// The monthly Hill hiring report (/hiring-report/ and the Tuesday email), counted from the daily
// hiring record on the `hiring-history` branch. See SPEC.md §4d-5. Node built-ins only; nothing here fetches.
//
// What the counts allow for, so the report never mistakes a reading problem for hiring news:
//   - Some careers sites refuse or half-answer the build on some days, so an employer's count can drop
//     and come back overnight. New openings are counted over the whole month, never as one day minus another.
//   - The record's own job-type totals move when the site's job-type rules change, so types are always
//     recounted here from the titles, with one set of rules for both months.
//   - Months are compared only when both have at least FULL_MONTH_DAYS recorded days.

import { daysBetween } from './jobs.mjs';

export const FULL_MONTH_DAYS = 25;
export const LONG_OPEN_DAYS = 90;
const FRESH_WITHIN = 7; // an opening first seen today but posted weeks ago was missed earlier, not new
const CHANGE_MIN = 5; // smallest rise or fall worth naming an employer for
const CHANGE_SHARE = 0.25;
const READ_SHARE = 0.6; // an employer is compared only if it was read on this share of the days in both months

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const isYmd = (s) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s || '');
const byCount = (a, b) => b.new - a.new || b.open - a.open || a.id.localeCompare(b.id);

/** The last day of a YYYY-MM month. */
export function monthEnd(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function previousMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

/** One row per opening (employer + title) seen in a month, with every posting date it carried. */
function openingsIn(days) {
  const out = new Map();
  for (const s of days) {
    for (const o of s.openings) {
      const k = `${o.employer}\t${o.title}`;
      let r = out.get(k);
      if (!r) out.set(k, (r = { employer: o.employer, title: o.title, firstSeen: o.firstSeen || s.date, posted: [] }));
      if (o.firstSeen && o.firstSeen < r.firstSeen) r.firstSeen = o.firstSeen;
      if (o.posted && !r.posted.includes(o.posted)) r.posted.push(o.posted);
    }
  }
  return [...out.values()];
}

/** Counts one month. Null when the record has no days in it. */
function countMonth(snaps, month) {
  const days = snaps.filter((s) => s.date.startsWith(`${month}-`));
  if (!days.length) return null;
  const from = days[0].date;
  const to = days.at(-1).date;
  const recordStart = snaps[0].date;
  // The first day each employer was read at all. One added later brings its whole list on day one: not new.
  const joined = {};
  for (const s of snaps) for (const [id, x] of Object.entries(s.sources)) if (!joined[id] && x.status === 'read') joined[id] = s.date;

  const rows = openingsIn(days);
  const isNew = (r) => {
    if (r.firstSeen < from) return false;
    if (joined[r.employer] > recordStart && r.firstSeen <= joined[r.employer]) return false;
    const first = [...r.posted].sort()[0];
    return !first || daysBetween(first, r.firstSeen) <= FRESH_WITHIN;
  };
  const readDays = {};
  for (const s of days) for (const [id, x] of Object.entries(s.sources)) if (x.status === 'read') readDays[id] = (readDays[id] || 0) + 1;
  return { month, from, to, days: days.length, last: days.at(-1), rows, fresh: rows.filter(isNew), readDays };
}

const tally = (rows, idsOf) => {
  const n = {};
  for (const r of rows) for (const id of idsOf(r)) n[id] = (n[id] || 0) + 1;
  return n;
};

/**
 * One month's report from every daily snapshot (any order).
 * typesFor(employerId, title) -> [job type id], the same matching as the /jobs/<id>/ pages.
 */
export function buildReport(snapshots, month, typesFor = () => []) {
  if (!MONTH.test(month)) throw new Error('month must be YYYY-MM');
  const snaps = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const now = countMonth(snaps, month);
  if (!now) throw new Error(`the hiring record has no days in ${month}`);

  const table = (idsOf) => {
    const fresh = tally(now.fresh, idsOf);
    const open = tally(now.last.openings, idsOf);
    return [...new Set([...Object.keys(fresh), ...Object.keys(open)])].map((id) => ({ id, new: fresh[id] || 0, open: open[id] || 0 })).sort(byCount);
  };
  const dated = now.last.openings.filter((o) => o.posted);
  const redated = now.rows.filter((r) => r.posted.length > 1 && !now.fresh.includes(r));
  return {
    month,
    from: now.from,
    to: now.to,
    days: now.days,
    complete: now.to === monthEnd(month) || snaps.at(-1).date > monthEnd(month),
    tracked: Object.keys(now.readDays).length,
    open: now.last.openings.length,
    new: now.fresh.length,
    redated: redated.length,
    longOpen: { count: dated.filter((o) => daysBetween(o.posted, now.to) > LONG_OPEN_DAYS).length, of: dated.length },
    employers: table((o) => [o.employer]),
    types: table((o) => typesFor(o.employer, o.title)),
    again: redated.filter((r) => r.posted.length >= 3)
      .sort((a, b) => b.posted.length - a.posted.length || a.employer.localeCompare(b.employer) || a.title.localeCompare(b.title))
      .slice(0, 8).map((r) => ({ employer: r.employer, title: r.title, dates: r.posted.length })),
    compare: compareMonths(now, countMonth(snaps, previousMonth(month))),
  };
}

/** Change since the month before, or null when either month is too short to compare. */
function compareMonths(now, prev) {
  if (!prev || now.days < FULL_MONTH_DAYS || prev.days < FULL_MONTH_DAYS) return null;
  const a = tally(now.fresh, (r) => [r.employer]);
  const b = tally(prev.fresh, (r) => [r.employer]);
  const steady = Object.keys(now.readDays).filter((id) => now.readDays[id] >= now.days * READ_SHARE && (prev.readDays[id] || 0) >= prev.days * READ_SHARE);
  const changes = steady.map((id) => ({ id, now: a[id] || 0, before: b[id] || 0 }))
    .filter((c) => Math.abs(c.now - c.before) >= CHANGE_MIN && Math.abs(c.now - c.before) >= Math.max(c.now, c.before) * CHANGE_SHARE);
  const sum = (n) => steady.reduce((t, id) => t + (n[id] || 0), 0);
  return {
    month: prev.month,
    employers: steady.length,
    now: sum(a),
    before: sum(b),
    up: changes.filter((c) => c.now > c.before).sort((x, y) => (y.now - y.before) - (x.now - x.before) || x.id.localeCompare(y.id)),
    down: changes.filter((c) => c.now < c.before).sort((x, y) => (x.now - x.before) - (y.now - y.before) || x.id.localeCompare(y.id)),
  };
}

/**
 * Checks data/hiring-report.json. An id the site no longer knows is fine: an employer can leave the
 * site, and an old month's numbers stay as they were counted (the page leaves the row out).
 */
export function validateHiringReport(file) {
  const errors = [];
  if (!Array.isArray(file?.reports)) return ['"reports" must be a list'];
  let last = '9999-99';
  for (const r of file.reports) {
    const at = `report "${r?.month}"`;
    if (!MONTH.test(r?.month || '')) { errors.push(`${at}: month must be YYYY-MM`); continue; }
    if (r.month >= last) errors.push(`${at}: reports must be newest first, one per month`);
    last = r.month;
    if (!isYmd(r.from) || !isYmd(r.to) || r.from > r.to || !r.from.startsWith(r.month) || !r.to.startsWith(r.month)) errors.push(`${at}: from and to must be days in that month`);
    if (typeof r.complete !== 'boolean') errors.push(`${at}: complete must be true or false`);
    for (const k of ['days', 'tracked', 'open', 'new', 'redated']) if (!Number.isInteger(r[k]) || r[k] < 0) errors.push(`${at}: ${k} must be a whole number`);
    for (const k of ['employers', 'types', 'again']) if (!Array.isArray(r[k])) errors.push(`${at}: ${k} must be a list`);
    if (Array.isArray(r.employers)) for (const k of ['new', 'open']) if (r.employers.reduce((n, x) => n + x[k], 0) !== r[k]) errors.push(`${at}: the employers' "${k}" counts don't add up to ${r[k]}`);
  }
  return errors;
}
