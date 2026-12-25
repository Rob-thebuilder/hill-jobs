#!/usr/bin/env node
// Adds past USAJOBS postings at Hill AFB to a checkout of the `hiring-history` branch, one file per
// month (past-postings/YYYY/YYYY-MM.json), then rebuilds past-postings/postings.csv and SUMMARY.md from
// every month on file. The "Past USAJOBS postings" workflow runs this early each month; git add/commit/push
// happen in the workflow. See scripts/lib/historic.mjs for the source and the Hill filter.
//
//   node scripts/record-past-postings.mjs <history-dir> [--months N] [--skip N] [--end YYYY-MM]
//
// By default it records the last 2 full months (Mountain Time), so the month before last is pulled again
// and its statuses settle. Older months already on file are left alone, so a long backfill can
// be run again and only fetches what's missing. --skip N starts N months further back: the workflow uses it to
// work back six months at a time and save after each batch. Months are read newest first. A month whose
// departments can't all be read is skipped and keeps whatever was on file. Node built-ins only.

import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchMonth, makeMonth, monthText, validateMonth, monthsEnding, lastFullMonth, postingsCsv, summaryMd, PAST_README,
} from './lib/historic.mjs';
import { mountainDate } from './lib/usajobs.mjs';

/** The newest full months are always pulled again, so their statuses settle. Older ones are pulled once. */
export const REFRESH_MONTHS = 2;
/** This many failed months in a row (each after its own retries) means USAJOBS is down: stop asking. */
export const GIVE_UP_AFTER = 2;

export async function recordPastPostings(dir, { months = 2, skip = 0, end = lastFullMonth(), now = new Date(), fetchImpl = globalThis.fetch, log = console, ...fetchOptions } = {}) {
  const root = path.join(dir, 'past-postings');
  const pulled = mountainDate(now);
  const recorded = [];
  const failed = [];
  const onFile = [];
  let inARow = 0;
  const refresh = new Set(monthsEnding(end, REFRESH_MONTHS));
  for (const month of monthsEnding(end, skip + months).slice(0, months).reverse()) {
    if (!refresh.has(month) && await isOnFile(root, month)) {
      onFile.push(month);
      continue;
    }
    if (inARow >= GIVE_UP_AFTER) {
      failed.push(month);
      continue;
    }
    try {
      const { postings, read } = await fetchMonth(month, { ...fetchOptions, fetchImpl, log });
      const m = makeMonth(month, postings, { pulled, read });
      const file = path.join(root, month.slice(0, 4), `${month}.json`);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, monthText(m));
      recorded.push(month);
      inARow = 0;
      log.log(`✓ ${month}: ${m.totals.postings} Hill postings (${m.totals.hill} Hill only, ${m.totals.few} Hill + a few, ${m.totals.nationwide} nationwide)`);
    } catch (err) {
      failed.push(month);
      inARow++;
      log.warn(`WARN: ${month} not recorded (${err.message}); kept what was on file`);
    }
  }

  const all = [];
  let years = [];
  try {
    years = (await readdir(root)).filter((y) => /^\d{4}$/.test(y));
  } catch {
    years = [];
  }
  for (const y of years.sort()) {
    for (const f of (await readdir(path.join(root, y))).filter((x) => /^\d{4}-\d{2}\.json$/.test(x)).sort()) {
      const m = JSON.parse(await readFile(path.join(root, y, f), 'utf8'));
      if (!validateMonth(m).length) all.push(m);
      else log.warn(`WARN: skipped unreadable ${y}/${f}`);
    }
  }
  if (all.length) {
    await mkdir(root, { recursive: true });
    await writeFile(path.join(root, 'postings.csv'), postingsCsv(all));
    await writeFile(path.join(root, 'SUMMARY.md'), summaryMd(all, { generated: pulled }));
    await writeFile(path.join(root, 'README.md'), PAST_README);
  }
  return { recorded, failed, onFile, stopped: inARow >= GIVE_UP_AFTER, monthsOnFile: all.length };
}

/** True if a readable file for this month exists. */
async function isOnFile(root, month) {
  try {
    const m = JSON.parse(await readFile(path.join(root, month.slice(0, 4), `${month}.json`), 'utf8'));
    return m.month === month && !validateMonth(m).length;
  } catch {
    return false;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    return i > -1 ? args[i + 1] : null;
  };
  const dir = args.find((a, i) => !a.startsWith('--') && !['--months', '--skip', '--end'].includes(args[i - 1]));
  const months = Number(opt('--months') || 2);
  const skip = Number(opt('--skip') || 0);
  if (!dir || !Number.isInteger(months) || months < 1 || months > 120 || !Number.isInteger(skip) || skip < 0 || skip > 120) {
    console.error('usage: node scripts/record-past-postings.mjs <history-dir> [--months N (1-120)] [--skip N (0-120)] [--end YYYY-MM]');
    process.exit(2);
  }
  const r = await recordPastPostings(dir, { months, skip, end: opt('--end') || lastFullMonth() });
  console.log(`✓ past postings: recorded ${r.recorded.length} month(s), ${r.onFile.length} already on file, ${r.failed.length} failed; ${r.monthsOnFile} on file in all`);
  if (r.failed.length) {
    // A yellow note on the run's page in GitHub, and a red run, so a gap is never mistaken for a finished backfill.
    console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : ''}Not recorded: ${r.failed.join(', ')}. Run it again to fetch only what's missing.`);
    process.exitCode = r.stopped ? 3 : 1; // 3: USAJOBS looks down, so the workflow stops asking for older months
  }
}
