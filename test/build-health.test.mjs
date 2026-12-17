import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { assess, renderReport, LIMITS } from '../scripts/build-health.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');

const snap = (sources, openings = 500) => ({
  date: '2026-12-16',
  totals: { openings, employersWithOpenings: 20 },
  reads: { read: 0, reused: 0, failed: 0 },
  sources,
});
const read1 = { usajobs: 'read', status: 'read' };
const careersRead = { careers: 'read', status: 'read' };

test('a normal rebuild is ok, with one-off misses only as notes', () => {
  const r = assess({ build: 'success', deploy: 'success', snap: snap({ af: read1, lm: careersRead, kih: { careers: 'failed', status: 'failed' }, bae: { careers: 'reused', status: 'reused', readOn: '2026-12-14' } }) });
  assert.equal(r.status, 'ok');
  assert.deepEqual(r.problems, []);
  assert.match(r.notes.join(' '), /kih/);
  assert.match(r.notes.join(' '), /bae \(2026-12-14\)/);
});

test('a failed build or deploy is a problem', () => {
  assert.equal(assess({ build: 'failure', deploy: 'skipped', snap: null }).status, 'problem');
  const r = assess({ build: 'success', deploy: 'failure', snap: snap({ af: read1 }) });
  assert.equal(r.status, 'problem');
  assert.match(r.problems[0], /didn't go live/);
});

test('USAJOBS not read at all, many failed careers sites, or no openings are problems', () => {
  const noKey = assess({ build: 'success', deploy: 'success', snap: snap({ af: { usajobs: 'not-read', status: 'not-read' }, dla: { usajobs: 'not-read', status: 'not-read' }, lm: careersRead }) });
  assert.equal(noKey.status, 'problem');
  assert.match(noKey.problems[0], /USAJOBS_API_KEY/);
  const many = Object.fromEntries(Array.from({ length: LIMITS.failedEmployers }, (_, i) => [`c${i}`, { careers: 'failed', status: 'failed' }]));
  assert.equal(assess({ build: 'success', deploy: 'success', snap: snap({ af: read1, ...many }) }).status, 'problem');
  assert.equal(assess({ build: 'success', deploy: 'success', snap: snap({ af: read1 }, 0) }).status, 'problem');
});

test('the report says what happened and links the run', () => {
  const r = assess({ build: 'failure', deploy: 'skipped', snap: null });
  const md = renderReport(r, { date: '2026-12-16', run: 'https://github.com/x/y/actions/runs/1', snap: null });
  assert.match(md, /2026-12-16 rebuild of workathill\.com has a problem/);
  assert.match(md, /Run log: https:\/\/github\.com\/x\/y\/actions\/runs\/1/);
});

test('deploy workflow: the alert job runs after main-branch rebuilds and opens or closes one issue', async () => {
  const yml = await read('.github/workflows/deploy.yml');
  const job = yml.slice(yml.indexOf('  alert:'), yml.indexOf('  indexnow:') > yml.indexOf('  alert:') ? yml.indexOf('  indexnow:') : undefined);
  assert.match(job, /needs: \[build, deploy\]/);
  assert.match(job, /if: \$\{\{ !cancelled\(\) && github\.event_name != 'pull_request' && github\.ref == 'refs\/heads\/main' \}\}/);
  assert.match(job, /issues: write/);
  assert.match(job, /node scripts\/build-health\.mjs record\/snapshot\.json/);
  assert.match(job, /gh issue close/);
  assert.ok(!/contents: write/.test(job), 'the alert job never writes to the repo');
});

test('the site refreshes several times a day, since GitHub starts scheduled runs late or skips them', async () => {
  const yml = await read('.github/workflows/deploy.yml');
  const daily = [...yml.matchAll(/^\s+- cron: '\d+ \d+ \* \* \*'/gm)];
  assert.ok(daily.length >= 3, `expected 3+ daily refreshes, found ${daily.length}`);
});
