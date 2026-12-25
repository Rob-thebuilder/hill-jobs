#!/usr/bin/env node
// Adds one day's snapshot to a checkout of the `hiring-history` branch, then rebuilds the CSVs
// and README from every day on file. CI runs this after each main-branch build (deploy.yml, job
// "record"); git add/commit/push happen in the workflow.
//
//   node scripts/record-history.mjs <snapshot.json> <history-dir>
//
// A day that already has a snapshot is replaced only when the new one read at least as many
// sources, so a later build that more sites refused never overwrites a better read.
// Node built-ins only.

import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSnapshot, privateFields, shouldReplace, snapshotText, dailyCsv, employersCsv, groupsCsv, dayPath } from './lib/snapshot.mjs';

const README = `# Work At Hill: daily hiring record

One snapshot per day of every opening near Hill AFB that the workathill.com build read from
USAJOBS and the employers' careers sites. Written automatically by the site's deploy workflow
(scripts/record-history.mjs on the main branch); don't edit by hand.

## Files
- \`days/YYYY/YYYY-MM-DD.json\`: that day's snapshot. One opening per line, so each commit's diff
  shows which openings appeared and disappeared.
- \`daily.csv\`: one row per day (openings, new this week, employers hiring, how many sources were read).
- \`employers.csv\`: one row per employer per day, with how it was read.
- \`groups.csv\`: openings per job type and per program, per day.
- \`past-postings/\`: every USAJOBS posting that listed Hill AFB, month by month, back before this
  record started (its own README; written monthly by scripts/record-past-postings.mjs).

## Read status (use it before comparing days)
Each employer has a \`status\`:
- \`read\`: read that day.
- \`reused\`: the careers site refused that day, so the site showed its last good read (\`read_on\`), up to 3 days old.
- \`failed\`: couldn't be read and nothing recent to reuse. Its openings count is 0 that day, which
  does **not** mean it stopped hiring.
- \`not-read\`: the build didn't try (for example no USAJOBS key that run).

For a trend, compare only employers whose status is \`read\` on both days.

## Notes
- "New" means posted in the last 7 days, or first seen by the build in the last 7 days.
- Pay is only what a posting lists, never estimated.
- No contract awards or contract values are recorded here.
`;

export async function recordDay(snapshotFile, dir, log = console) {
  const snap = JSON.parse(await readFile(snapshotFile, 'utf8'));
  const errors = validateSnapshot(snap);
  if (errors.length) throw new Error(`snapshot rejected: ${errors.join('; ')}`);
  // This branch is public. Stop before writing anything that isn't on the public list.
  const extra = privateFields(snap);
  if (extra.length) throw new Error(`snapshot rejected: not cleared for the public record: ${extra.join(', ')}`);

  // A build that read nothing (every source refused, no USAJOBS key) isn't a day of data: leave a
  // gap rather than a row of zeros that would look like nobody was hiring.
  if (!snap.reads.read && !snap.reads.reused) {
    log.log(`= nothing was read on ${snap.date}; not recorded`);
    return { changed: false, days: null };
  }
  const file = path.join(dir, dayPath(snap.date));
  let existing = null;
  try {
    existing = JSON.parse(await readFile(file, 'utf8'));
  } catch {
    existing = null;
  }
  let changed = false;
  if (shouldReplace(existing, snap)) {
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, snapshotText(snap));
    changed = true;
    log.log(`✓ ${existing ? 'replaced' : 'recorded'} ${snap.date}: ${snap.totals.openings} openings, ${snap.reads.read} employers read, ${snap.reads.reused} reused, ${snap.reads.failed} failed`);
  } else {
    log.log(`= kept the earlier ${snap.date} snapshot (it read ${existing.reads.read} employers; this build read ${snap.reads.read})`);
  }

  // Rebuild the CSVs from every day on file, so they can never drift from the snapshots.
  const snaps = [];
  const daysDir = path.join(dir, 'days');
  let years = [];
  try {
    years = (await readdir(daysDir)).filter((y) => /^\d{4}$/.test(y));
  } catch {
    years = [];
  }
  for (const y of years.sort()) {
    for (const f of (await readdir(path.join(daysDir, y))).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort()) {
      const s = JSON.parse(await readFile(path.join(daysDir, y, f), 'utf8'));
      if (!validateSnapshot(s).length) snaps.push(s);
      else log.warn(`WARN: skipped unreadable ${y}/${f}`);
    }
  }
  await writeFile(path.join(dir, 'daily.csv'), dailyCsv(snaps));
  await writeFile(path.join(dir, 'employers.csv'), employersCsv(snaps));
  await writeFile(path.join(dir, 'groups.csv'), groupsCsv(snaps));
  await writeFile(path.join(dir, 'README.md'), README);
  return { changed, days: snaps.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [snapshotFile, dir] = process.argv.slice(2);
  if (!snapshotFile || !dir) {
    console.error('usage: node scripts/record-history.mjs <snapshot.json> <history-dir>');
    process.exit(2);
  }
  const r = await recordDay(snapshotFile, dir);
  if (r.days != null) console.log(`✓ hiring record: ${r.days} day(s) on file`);
}
