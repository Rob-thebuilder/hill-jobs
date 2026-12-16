#!/usr/bin/env node
// Counts one month of the daily hiring record into data/hiring-report.json, which the build turns
// into /hiring-report/ and the Tuesday email can quote. Run it again any time: the month is replaced.
//
//   git worktree add ../history origin/hiring-history
//   node scripts/hiring-report.mjs ../history --month 2026-12
//
// Node built-ins only. Reads files; fetches nothing.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildReport, validateHiringReport } from './lib/hiring-report.mjs';
import { validateSnapshot } from './lib/snapshot.mjs';
import { jobTypeEmployers, jobTypeMatcher } from './build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'data/hiring-report.json');
const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));

/** Every valid day on file in a checkout of the hiring-history branch. */
export async function readHistory(dir, log = console) {
  const snaps = [];
  const root = path.join(dir, 'days');
  for (const y of (await readdir(root)).filter((x) => /^\d{4}$/.test(x)).sort()) {
    for (const f of (await readdir(path.join(root, y))).filter((x) => /^\d{4}-\d{2}-\d{2}\.json$/.test(x)).sort()) {
      const s = await readJson(path.join(root, y, f));
      if (validateSnapshot(s).length) log.warn(`WARN: skipped unreadable ${y}/${f}`);
      else snaps.push(s);
    }
  }
  return snaps;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const dir = argv[0];
  const month = argv.includes('--month') ? argv[argv.indexOf('--month') + 1] : null;
  if (!dir || dir.startsWith('--') || !month) {
    console.error('usage: node scripts/hiring-report.mjs <hiring-history checkout> --month YYYY-MM');
    process.exit(2);
  }
  const { employers } = await readJson(path.join(ROOT, 'data/employers.json'));
  const jobTypes = await readJson(path.join(ROOT, 'data/job-types.json'));
  const checks = jobTypes.types.map((t) => ({ id: t.id, who: new Set(jobTypeEmployers(t, employers).map((r) => r.e.id)), ok: jobTypeMatcher(t) }));
  const report = buildReport(await readHistory(dir), month, (id, title) => checks.filter((c) => c.who.has(id) && c.ok(title)).map((c) => c.id));
  const file = await readJson(FILE);
  file.reports = [report, ...file.reports.filter((r) => r.month !== month)].sort((a, b) => b.month.localeCompare(a.month));
  const errors = validateHiringReport(file);
  if (errors.length) {
    console.error(`✗ ${errors.join('\n✗ ')}`);
    process.exit(1);
  }
  await writeFile(FILE, `${JSON.stringify(file, null, 1)}\n`);
  console.log(`✓ ${month}: ${report.new} new openings, ${report.open} open on ${report.to}, ${report.days} days counted${report.complete ? '' : ' (month not finished)'}`);
}
