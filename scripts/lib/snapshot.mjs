// The daily hiring record: one snapshot per day of every opening the build saw, kept on the
// public `hiring-history` branch (scripts/record-history.mjs adds each day). See SPEC.md §6b.
//
// Every snapshot says, for each employer, whether its sources were read that day, reused from an
// earlier day's read, or failed. Trend numbers must only compare employers that were read both
// days, or a site that refused the build would look like a hiring freeze.
// Node built-ins only. Nothing here fetches.

import { isNew, mentionsClearance } from './jobs.mjs';

export const SNAPSHOT_SCHEMA = 1;

/**
 * Everything the public record may hold. The hiring-history branch can be copied by anyone, so any
 * more detailed field belongs in private storage, never here. recordDay() refuses a snapshot with
 * anything else in it. Adding a field to these lists publishes it for good: ask Rob first.
 */
export const PUBLIC_SNAPSHOT_FIELDS = ['schema', 'date', 'builtAt', 'historyStarted', 'totals', 'reads', 'sources', 'jobTypes', 'programs', 'openings'];
export const PUBLIC_OPENING_FIELDS = ['employer', 'title', 'posted', 'firstSeen', 'pay', 'url', 'new'];
const PUBLIC_PAY_FIELDS = ['min', 'max', 'per', 'levels']; // levels: how many job levels the range covers

/**
 * Builds one day's snapshot.
 *  date            YYYY-MM-DD (Mountain)
 *  builtAt         ISO time of the build
 *  employers       data/employers.json employers
 *  jobsById        { id: [job] } as the pages use it (firstSeen already applied)
 *  jobCounts       fetchUsajobs() result or null
 *  careers         fetchCareers() result after useLastGood() (has .checked), or null
 *  careerSourceIds ids in data/job-sources.json
 *  usajobsIds      ids the build asks USAJOBS about
 *  historyStarted  first day of the title history (for "new")
 *  jobTypesFor(employerId, title) -> [job type id]  (the same matching as /jobs/<id>/ pages)
 *  programsFor(title) -> [program id]               (titles that name the program, as on /programs/<id>/)
 */
export function makeSnapshot({
  date, builtAt, employers, jobsById, jobCounts = null, careers = null,
  careerSourceIds = [], usajobsIds = [], historyStarted = null,
  jobTypesFor = () => [], programsFor = () => [],
}) {
  const careerSet = new Set(careerSourceIds);
  const usaSet = new Set(usajobsIds);
  const sources = {};
  const openings = [];
  const byType = {};
  const byProgram = {};
  const bump = (obj, id, fresh) => {
    obj[id] ||= { openings: 0, new: 0 };
    obj[id].openings++;
    if (fresh) obj[id].new++;
  };
  let fresh = 0;
  let withPay = 0;
  let cleared = 0;

  for (const e of [...employers].sort((a, b) => a.id.localeCompare(b.id))) {
    const jobs = jobsById?.[e.id] || [];
    const s = {};
    if (usaSet.has(e.id)) {
      // null jobCounts means no API key that run, which is "not read", not "failed".
      s.usajobs = !jobCounts ? 'not-read' : e.id in (jobCounts.counts || {}) ? 'read' : 'failed';
    }
    if (careerSet.has(e.id)) {
      const on = careers?.checked?.[e.id];
      s.careers = !careers ? 'not-read' : !on ? 'failed' : on === date ? 'read' : 'reused';
      if (on && on !== date) s.readOn = on;
    }
    // One status per employer: read today by any source wins, then an earlier day's read, then failed.
    s.status = !s.usajobs && !s.careers ? 'not-tracked'
      : s.usajobs === 'read' || s.careers === 'read' ? 'read'
      : s.careers === 'reused' ? 'reused'
      : s.usajobs === 'failed' || s.careers === 'failed' ? 'failed'
      : 'not-read';
    if (s.status === 'not-tracked') continue; // no USAJOBS search or careers source to read
    s.openings = jobs.length;
    let n = 0;
    for (const j of jobs) {
      const isFresh = isNew(j, date, historyStarted);
      if (isFresh) { n++; fresh++; }
      if (j.pay) withPay++;
      if (mentionsClearance(j.title)) cleared++;
      for (const t of jobTypesFor(e.id, j.title)) bump(byType, t, isFresh);
      for (const p of programsFor(j.title)) bump(byProgram, p, isFresh);
      const row = { employer: e.id, title: j.title };
      for (const k of ['posted', 'firstSeen', 'pay', 'url']) if (j[k]) row[k] = j[k];
      if (isFresh) row.new = true;
      openings.push(row);
    }
    s.new = n;
    sources[e.id] = s;
  }

  const vals = Object.values(sources);
  const count = (pred) => vals.filter(pred).length;
  return {
    schema: SNAPSHOT_SCHEMA,
    date,
    builtAt,
    historyStarted: historyStarted || null,
    totals: {
      openings: openings.length,
      new: fresh,
      employersWithOpenings: count((s) => s.openings > 0),
      withPay,
      clearanceInTitle: cleared,
    },
    reads: {
      read: count((s) => s.status === 'read'),
      reused: count((s) => s.status === 'reused'),
      failed: count((s) => s.status === 'failed'),
      notRead: count((s) => s.status === 'not-read'),
    },
    sources,
    jobTypes: sortKeys(byType),
    programs: sortKeys(byProgram),
    openings,
  };
}

const sortKeys = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));

/**
 * The snapshot as text, one opening per line, so each day's commit diff shows exactly which
 * openings came and went (and git stores the days compactly).
 */
export function snapshotText(snap) {
  const { openings, ...head } = snap;
  const top = JSON.stringify(head, null, 1).replace(/\n}$/, '');
  const rows = openings.map((o) => ` ${JSON.stringify(o)}`).join(',\n');
  return `${top},\n "openings": [\n${rows}${rows ? '\n' : ''} ]\n}\n`;
}

/** Problems that make a snapshot unusable (checked before it is recorded). */
export function validateSnapshot(snap) {
  const errors = [];
  if (!snap || typeof snap !== 'object') return ['not an object'];
  if (snap.schema !== SNAPSHOT_SCHEMA) errors.push(`schema must be ${SNAPSHOT_SCHEMA}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(snap.date || '') || Number.isNaN(Date.parse(`${snap.date}T00:00:00Z`))) errors.push('date must be YYYY-MM-DD');
  if (!snap.sources || typeof snap.sources !== 'object') errors.push('sources missing');
  if (!Array.isArray(snap.openings)) errors.push('openings must be an array');
  else if (snap.openings.some((o) => !o || typeof o.employer !== 'string' || typeof o.title !== 'string')) errors.push('every opening needs employer and title');
  if (!snap.reads || typeof snap.reads.read !== 'number') errors.push('reads missing');
  return errors;
}

/** Names of any fields in a snapshot that aren't cleared for the public record (empty when it's safe to publish). */
export function privateFields(snap) {
  const extra = new Set();
  const check = (obj, allowed, prefix = '') => {
    for (const k of Object.keys(obj || {})) if (!allowed.includes(k)) extra.add(prefix + k);
  };
  check(snap, PUBLIC_SNAPSHOT_FIELDS);
  for (const o of snap?.openings || []) {
    check(o, PUBLIC_OPENING_FIELDS, 'openings.');
    if (o.pay && typeof o.pay === 'object') check(o.pay, PUBLIC_PAY_FIELDS, 'openings.pay.');
  }
  return [...extra].sort();
}

/**
 * Should `next` replace a snapshot already recorded for the same day? Only when it read at least
 * as many sources, so a later build that was refused by more sites never overwrites a better one.
 */
export function shouldReplace(existing, next) {
  if (!existing) return true;
  return (next.reads?.read || 0) >= (existing.reads?.read || 0);
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const csvRow = (cells) => cells.map(csvCell).join(',');

/** daily.csv: one row per day, for a spreadsheet or a trend chart. Days sorted oldest first. */
export function dailyCsv(snaps) {
  const head = ['date', 'openings', 'new', 'employers_with_openings', 'with_pay', 'clearance_in_title', 'sources_read', 'sources_reused', 'sources_failed', 'sources_not_read'];
  const rows = [...snaps].sort((a, b) => a.date.localeCompare(b.date)).map((s) => csvRow([
    s.date, s.totals.openings, s.totals.new, s.totals.employersWithOpenings, s.totals.withPay, s.totals.clearanceInTitle,
    s.reads.read, s.reads.reused, s.reads.failed, s.reads.notRead,
  ]));
  return `${[csvRow(head), ...rows].join('\n')}\n`;
}

/** employers.csv: one row per employer per day, with how it was read (to leave out bad days). */
export function employersCsv(snaps) {
  const head = ['date', 'employer', 'status', 'openings', 'new', 'usajobs', 'careers', 'read_on'];
  const rows = [];
  for (const s of [...snaps].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const [id, x] of Object.entries(s.sources)) {
      if (x.status === 'not-tracked') continue;
      rows.push(csvRow([s.date, id, x.status, x.openings, x.new, x.usajobs || '', x.careers || '', x.readOn || '']));
    }
  }
  return `${[csvRow(head), ...rows].join('\n')}\n`;
}

/** groups.csv: openings per job type and per program, per day. */
export function groupsCsv(snaps) {
  const head = ['date', 'kind', 'id', 'openings', 'new'];
  const rows = [];
  for (const s of [...snaps].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const [kind, obj] of [['job-type', s.jobTypes || {}], ['program', s.programs || {}]]) {
      for (const [id, x] of Object.entries(obj)) rows.push(csvRow([s.date, kind, id, x.openings, x.new]));
    }
  }
  return `${[csvRow(head), ...rows].join('\n')}\n`;
}

/** Path of a day's file in the history branch: days/2026/2026-12-04.json */
export const dayPath = (date) => `days/${date.slice(0, 4)}/${date}.json`;
