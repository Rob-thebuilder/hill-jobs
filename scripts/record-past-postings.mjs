#!/usr/bin/env node
// Adds past USAJOBS postings at Hill AFB to a checkout of the `hiring-history` branch, one file per
// month (past-postings/YYYY/YYYY-MM.json), then rebuilds past-postings/postings.csv and SUMMARY.md from
// every month on file. The "Past USAJOBS postings" workflow runs this early each month; git add/commit/push
// happen in the workflow. See scripts/lib/historic.mjs for the source and the Hill filter.
//
//   node scripts/record-past-postings.mjs <history-dir> [--months N] [--end YYYY-MM]
//
// By default it records the last 2 full months (Mountain Time), so the month before last is pulled again
// and its statuses settle. --months 36 fills in three years (about 10 minutes). A month whose departments
// can't all be read is skipped and keeps whatever was on file. Node built-ins only.

import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchMonth, makeMonth, monthText, validateMonth, monthsEnding, lastFullMonth, postingsCsv, summaryMd, PAST_README,
} from './lib/historic.mjs';
import { mountainDate } from './lib/usajobs.mjs';

export async function recordPastPostings(dir, { months = 2, end = lastFullMonth(), now = new Date(), fetchImpl = globalThis.fetch, log = console } = {}) {
  const root = path.join(dir, 'past-postings');
  const pulled = mountainDate(now);
  const recorded = [];
  const failed = [];
  for (const month of monthsEnding(end, months)) {
    try {
      const { postings, read } = await fetchMonth(month, { fetchImpl, log });
      const m = makeMonth(month, postings, { pulled, read });
      const file = path.join(root, month.slice(0, 4), `${month}.json`);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, monthText(m));
      recorded.push(month);
      log.log(`✓ ${month}: ${m.totals.postings} Hill postings (${m.totals.hill} Hill only, ${m.totals.few} Hill + a few, ${m.totals.nationwide} nationwide)`);
    } catch (err) {
      failed.push(month);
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
  return { recorded, failed, monthsOnFile: all.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const opt = (name) => {
    const i = args.indexOf(name);
    return i > -1 ? args[i + 1] : null;
  };
  const dir = args.find((a, i) => !a.startsWith('--') && !['--months', '--end'].includes(args[i - 1]));
  const months = Number(opt('--months') || 2);
  if (!dir || !Number.isInteger(months) || months < 1 || months > 120) {
    console.error('usage: node scripts/record-past-postings.mjs <history-dir> [--months N (1-120)] [--end YYYY-MM]');
    process.exit(2);
  }
  const r = await recordPastPostings(dir, { months, end: opt('--end') || lastFullMonth() });
  console.log(`✓ past postings: recorded ${r.recorded.length} month(s), ${r.failed.length} failed, ${r.monthsOnFile} on file`);
  // Nothing read at all means the API was down or changed: fail so the run shows up red.
  if (!r.recorded.length) process.exit(1);
}
