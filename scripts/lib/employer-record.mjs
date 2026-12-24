// The "Hiring record" line on employer pages: how many different job titles the daily hiring record
// (the public `hiring-history` branch, SPEC.md §6b) has seen from one employer over the last 90 days.
// See SPEC.md §4b-3. Node built-ins only. Reads files; fetches nothing.
//
// Counting rules, the same spirit as the monthly hiring report (lib/hiring-report.mjs):
//   - The same title at the same employer counts once, however many days or postings carry it.
//   - Only days the employer's careers site (or USAJOBS) was actually read count. A "reused" day is a
//     copy of an earlier read, and a failed day says nothing, so neither adds titles or counts as checked.
//   - An employer is shown only when it was read on at least MIN_READ_DAYS days in the window, so a
//     board that answered once or twice never gets a line that looks like a trend.

import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { validateSnapshot } from './snapshot.mjs';

export const RECORD_WINDOW_DAYS = 90;
export const MIN_READ_DAYS = 7;

const YMD = /^(\d{4})-(\d{2})-(\d{2})\.json$/;

/** The YYYY-MM-DD that is `days` days before `ymd`. */
export function daysBefore(ymd, days) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/**
 * Counts snapshots (already read) into { from, to, days, employers: { id: { titles, readDays } } }.
 * Null when there are no days.
 */
export function countEmployerRecords(snaps) {
  const days = [...snaps].sort((a, b) => a.date.localeCompare(b.date));
  if (!days.length) return null;
  const titles = {};
  const readDays = {};
  for (const s of days) {
    const read = new Set(Object.entries(s.sources || {}).filter(([, x]) => x?.status === 'read').map(([id]) => id));
    for (const id of read) readDays[id] = (readDays[id] || 0) + 1;
    for (const o of s.openings || []) {
      if (!read.has(o.employer)) continue;
      (titles[o.employer] ||= new Set()).add(String(o.title || '').trim().toLowerCase());
    }
  }
  const employers = {};
  for (const [id, n] of Object.entries(readDays)) employers[id] = { titles: titles[id]?.size || 0, readDays: n };
  return { from: days[0].date, to: days.at(-1).date, days: days.length, employers };
}

/**
 * Reads the last RECORD_WINDOW_DAYS days (up to `today`) from a checkout of the hiring-history branch
 * and counts them. Null if the folder or its days/ are missing. Unreadable day files are skipped.
 */
export async function readEmployerRecords(dir, today, log = console) {
  const root = path.join(dir, 'days');
  const from = daysBefore(today, RECORD_WINDOW_DAYS - 1);
  let years;
  try {
    years = (await readdir(root)).filter((y) => /^\d{4}$/.test(y) && y >= from.slice(0, 4) && y <= today.slice(0, 4)).sort();
  } catch {
    return null;
  }
  const snaps = [];
  for (const y of years) {
    for (const f of (await readdir(path.join(root, y))).sort()) {
      const m = YMD.exec(f);
      if (!m) continue;
      const date = `${m[1]}-${m[2]}-${m[3]}`;
      if (date < from || date > today) continue;
      try {
        const s = JSON.parse(await readFile(path.join(root, y, f), 'utf8'));
        if (validateSnapshot(s).length || s.date !== date) log.warn(`WARN: hiring record: skipped unreadable ${y}/${f}`);
        else snaps.push(s);
      } catch {
        log.warn(`WARN: hiring record: skipped unreadable ${y}/${f}`);
      }
    }
  }
  return countEmployerRecords(snaps);
}

/** The employer's counts, or null when it shouldn't get a line (not in the record, or read too few days). */
export function employerRecord(records, id) {
  const r = records?.employers?.[id];
  if (!r || r.readDays < MIN_READ_DAYS) return null;
  return { ...r, from: records.from, to: records.to, days: records.days };
}
