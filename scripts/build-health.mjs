// After each main-branch rebuild: did it work, and did it read the job sources well enough?
// The daily rebuild never fails just because a careers site or USAJOBS couldn't be read (the site
// keeps building, with fewer openings), so a quiet problem could leave old or missing listings
// online for days. This writes a short report and "ok" or "problem"; the deploy workflow's alert
// job opens (or updates) one "Site rebuild problem" issue on a problem and closes it once a
// rebuild is healthy again. Reads the hiring record snapshot (scripts/lib/snapshot.mjs).
// Node built-ins only.
// Usage: node scripts/build-health.mjs SNAPSHOT.json --build RESULT --deploy RESULT [--run URL]
//          [--report health.md] [--status status.txt]
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

// Problems worth an issue. Small, everyday misses (one careers site refusing a bot for a day)
// are covered by the 3-day "last good read" and aren't flagged.
export const LIMITS = { failedEmployers: 3, reusedEmployers: 5 };

/**
 * { status: 'ok' | 'problem', problems: [text], notes: [text] } for one run.
 * snap: the snapshot object, or null when none was written. build/deploy: GitHub job results.
 */
export function assess({ snap, build, deploy }) {
  const problems = [];
  const notes = [];
  if (build !== 'success') problems.push(`The rebuild itself ${build === 'failure' ? 'failed' : `ended as "${build}"`}, so the live site still shows the last good build.`);
  else if (deploy && deploy !== 'success') problems.push(`The site built but didn't go live (deploy ${deploy === 'failure' ? 'failed' : `ended as "${deploy}"`}). The live site still shows the last good build.`);
  if (!snap) {
    if (build === 'success') problems.push('The build wrote no hiring record, so its job reads can\'t be checked.');
    return { status: problems.length ? 'problem' : 'ok', problems, notes };
  }
  const sources = Object.entries(snap.sources || {});
  const usa = sources.filter(([, s]) => s.usajobs);
  const usaRead = usa.filter(([, s]) => s.usajobs === 'read').length;
  if (usa.length && usaRead === 0) {
    const why = usa.every(([, s]) => s.usajobs === 'not-read') ? 'no USAJOBS API key or email reached the build' : 'every USAJOBS request failed';
    problems.push(`USAJOBS wasn't read (${why}), so federal openings are missing. Check the USAJOBS_API_KEY and USAJOBS_EMAIL secrets.`);
  } else if (usa.length && usaRead < usa.length) {
    notes.push(`USAJOBS: ${usa.length - usaRead} of ${usa.length} federal searches failed (${usa.filter(([, s]) => s.usajobs !== 'read').map(([id]) => id).join(', ')}).`);
  }
  const failed = sources.filter(([, s]) => s.status === 'failed').map(([id]) => id);
  if (failed.length >= LIMITS.failedEmployers) problems.push(`${failed.length} employers' job lists couldn't be read and had no recent read to fall back on, so their openings are missing: ${failed.join(', ')}.`);
  else if (failed.length) notes.push(`Couldn't read today (openings missing): ${failed.join(', ')}.`);
  const reused = sources.filter(([, s]) => s.status === 'reused');
  if (reused.length >= LIMITS.reusedEmployers) problems.push(`${reused.length} employers' openings are from an earlier day's read: ${reused.map(([id, s]) => `${id} (${s.readOn})`).join(', ')}.`);
  else if (reused.length) notes.push(`From an earlier read: ${reused.map(([id, s]) => `${id} (${s.readOn})`).join(', ')}.`);
  if ((snap.totals?.openings ?? 0) === 0) problems.push('The build found no openings at all.');
  return { status: problems.length ? 'problem' : 'ok', problems, notes };
}

export function renderReport({ status, problems, notes }, { date, run, snap }) {
  const lines = [
    status === 'problem' ? `**The ${date} rebuild of workathill.com has a problem.**` : `The ${date} rebuild was healthy.`,
    '',
  ];
  if (problems.length) lines.push('## Problems', ...problems.map((p) => `- ${p}`), '');
  if (notes.length) lines.push('## Notes', ...notes.map((n) => `- ${n}`), '');
  if (snap) lines.push(`Openings shown: ${snap.totals?.openings ?? 0} from ${snap.totals?.employersWithOpenings ?? 0} employers. Employers read: ${snap.reads?.read ?? 0} today, ${snap.reads?.reused ?? 0} from an earlier read, ${snap.reads?.failed ?? 0} failed.`, '');
  if (run) lines.push(`Run log: ${run}`, '');
  lines.push('This issue gets a comment after each rebuild that still has a problem, and closes itself after the next healthy one.');
  return lines.join('\n');
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : null);
  const file = argv[0] && !argv[0].startsWith('--') ? argv[0] : null;
  let snap = null;
  if (file) {
    try {
      snap = JSON.parse(await readFile(file, 'utf8'));
    } catch {
      snap = null;
    }
  }
  const result = assess({ snap, build: arg('--build') || 'success', deploy: arg('--deploy') });
  const date = snap?.date || new Date().toISOString().slice(0, 10);
  const report = renderReport(result, { date, run: arg('--run'), snap });
  console.log(report);
  if (arg('--report')) await writeFile(arg('--report'), `${report}\n`);
  if (arg('--status')) await writeFile(arg('--status'), `${result.status}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
