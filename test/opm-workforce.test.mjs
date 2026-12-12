import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const yml = await readFile(new URL('../.github/workflows/opm-workforce.yml', import.meta.url), 'utf8');
const py = await readFile(new URL('../scripts/opm-workforce.py', import.meta.url), 'utf8');

test('OPM workflow: runs only by hand, read-only, pinned actions, no saved credentials', () => {
  assert.match(yml, /on:\n  workflow_dispatch:/);
  assert.doesNotMatch(yml, /^\s*(push|schedule|pull_request)\s*:/m, 'never runs on its own');
  assert.match(yml, /permissions:\n  contents: read\n/);
  assert.doesNotMatch(yml, /git push|contents: write/);
  assert.match(yml, /persist-credentials: false/);
  for (const m of yml.matchAll(/uses: (\S+)/g)) assert.match(m[1], /@[0-9a-f]{40}$/, `${m[1]} pinned to a commit`);
  assert.match(yml, /duckdb==\d+\.\d+\.\d+/, 'the one package is pinned');
  assert.match(yml, /case "\$MONTHS" in ''\|\*\[!0-9\]\*\)/, 'the months input must be a number before it reaches the shell');
});

test('OPM script: only data.opm.gov, and totals with small groups left out', () => {
  const hosts = [...py.matchAll(/https:\/\/([^/"\s]+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(hosts)], ['data.opm.gov']);
  assert.match(py, /MIN_GROUP = 11/);
  assert.match(py, /if n >= MIN_GROUP/);
});
