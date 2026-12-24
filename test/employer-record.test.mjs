import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { countEmployerRecords, employerRecord, readEmployerRecords, daysBefore, MIN_READ_DAYS } from '../scripts/lib/employer-record.mjs';
import { recordLine, dayRangeLabel, renderEmployerPage } from '../scripts/build.mjs';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');

const snap = (date, sources, openings) => ({
  schema: 1, date, builtAt: `${date}T13:00:00Z`, historyStarted: '2026-12-01',
  totals: { openings: openings.length }, reads: { read: 1, reused: 0, failed: 0, notRead: 0 },
  sources, jobTypes: {}, programs: {}, openings,
});

test('counts each title once, and only on days the employer was read', () => {
  const r = countEmployerRecords([
    snap('2026-12-05', { a: { status: 'read' }, b: { status: 'read' } }, [{ employer: 'a', title: 'Welder' }, { employer: 'b', title: 'Clerk' }]),
    snap('2026-12-04', { a: { status: 'read' }, b: { status: 'reused' } }, [{ employer: 'a', title: 'welder ' }, { employer: 'a', title: 'Machinist' }, { employer: 'b', title: 'Old copy' }]),
    snap('2026-12-06', { a: { status: 'failed' }, b: { status: 'read' } }, [{ employer: 'a', title: 'Never read' }]),
  ]);
  assert.equal(r.from, '2026-12-04');
  assert.equal(r.to, '2026-12-06');
  assert.equal(r.days, 3);
  assert.deepEqual(r.employers.a, { titles: 2, readDays: 2 });
  assert.deepEqual(r.employers.b, { titles: 1, readDays: 2 });
  assert.equal(countEmployerRecords([]), null);
});

test('an employer read on too few days gets no line', () => {
  const recs = { from: '2026-12-04', to: '2026-12-24', days: 21, employers: { a: { titles: 3, readDays: MIN_READ_DAYS - 1 }, b: { titles: 3, readDays: MIN_READ_DAYS } } };
  assert.equal(employerRecord(recs, 'a'), null);
  assert.equal(employerRecord(recs, 'zz'), null);
  assert.equal(employerRecord(null, 'b'), null);
  assert.deepEqual(employerRecord(recs, 'b'), { titles: 3, readDays: MIN_READ_DAYS, from: '2026-12-04', to: '2026-12-24', days: 21 });
});

test('the line says how many titles, where, the dates, and the days checked', () => {
  const base = { from: '2026-12-04', to: '2026-12-24', days: 21 };
  assert.equal(recordLine({ type: 'services' }, null), '');
  assert.match(recordLine({ type: 'services' }, { ...base, titles: 24, readDays: 21 }), /Hiring record: <strong>24<\/strong> different Hill-area job titles on their careers site, Dec 4–24, 2026\.<\/p>/);
  assert.match(recordLine({ type: 'federal' }, { ...base, titles: 1, readDays: 21 }), /<strong>1<\/strong> different Hill-area job title on USAJOBS/);
  assert.match(recordLine({ type: 'services' }, { ...base, titles: 0, readDays: 17 }), /no Hill-area openings on their careers site, Dec 4–24, 2026\. Checked on 17 of those 21 days\./);
  assert.ok(!recordLine({ type: 'prime' }, { ...base, titles: 5, readDays: 21 }).includes('Checked on'));
});

test('date ranges read naturally', () => {
  assert.equal(dayRangeLabel('2026-12-04', '2026-12-24'), 'Dec 4–24, 2026');
  assert.equal(dayRangeLabel('2026-11-28', '2026-12-05'), 'Nov 28 – Dec 5, 2026');
  assert.equal(dayRangeLabel('2026-12-28', '2027-01-05'), 'Dec 28, 2026 – Jan 5, 2027');
  assert.equal(dayRangeLabel('2026-12-04', '2026-12-04'), 'Dec 4, 2026');
  assert.equal(daysBefore('2027-01-01', 1), '2026-12-31');
});

test('reads only the last 90 days of a hiring-history checkout, skipping bad files', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'record-'));
  try {
    await mkdir(path.join(dir, 'days', '2026'), { recursive: true });
    await mkdir(path.join(dir, 'days', '2027'), { recursive: true });
    const put = (d, s) => writeFile(path.join(dir, 'days', d.slice(0, 4), `${d}.json`), typeof s === 'string' ? s : JSON.stringify(s));
    await put('2026-09-01', snap('2026-09-01', { a: { status: 'read' } }, [{ employer: 'a', title: 'Too old' }]));
    await put('2026-12-04', snap('2026-12-04', { a: { status: 'read' } }, [{ employer: 'a', title: 'Welder' }]));
    await put('2027-01-02', snap('2027-01-02', { a: { status: 'read' } }, [{ employer: 'a', title: 'Painter' }]));
    await put('2027-01-03', '{not json');
    await put('2027-01-09', snap('2027-01-09', { a: { status: 'read' } }, [{ employer: 'a', title: 'Future' }]));
    const quiet = { warn() {} };
    const r = await readEmployerRecords(dir, '2027-01-05', quiet);
    assert.equal(r.days, 2);
    assert.equal(r.from, '2026-12-04');
    assert.equal(r.to, '2027-01-02');
    assert.deepEqual(r.employers.a, { titles: 2, readDays: 2 });
    assert.equal(await readEmployerRecords(path.join(dir, 'missing'), '2027-01-05', quiet), null);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('employer pages show the line in the apply box only when there is a record', async () => {
  const site = JSON.parse(await read('data/site.json'));
  const data = JSON.parse(await read('data/employers.json'));
  const template = await read('templates/employer.html');
  const e = data.employers.find((x) => x.id === 'kihomac');
  const rec = { titles: 24, readDays: 21, from: '2026-12-04', to: '2026-12-24', days: 21 };
  const withLine = renderEmployerPage(e, data.bases.hill, data.employers, site, template, null, null, '2026-12-24', null, null, null, null, null, rec);
  const box = withLine.slice(withLine.indexOf('class="emp-apply"'), withLine.indexOf('</section>', withLine.indexOf('class="emp-apply"')));
  assert.match(box, /Hiring record: <strong>24<\/strong>/);
  const without = renderEmployerPage(e, data.bases.hill, data.employers, site, template);
  assert.ok(!without.includes('Hiring record'));
  assert.ok(!/\{\{\w+\}\}/.test(without));
});

test('the deploy build reads the hiring record from a read-only clone', async () => {
  const wf = await read('.github/workflows/deploy.yml');
  assert.match(wf, /git clone --quiet --depth 1 --branch hiring-history "https:\/\/github\.com\/\$REPO\.git" \.hiring-days \|\|/);
  assert.match(wf, /--hiring-days \.hiring-days/);
  const step = wf.slice(wf.indexOf('Get the hiring record'), wf.indexOf('- name: Build'));
  assert.ok(!/token|secrets|\$\{\{[^}]*\}\}[^\n]*\n\s*run:/.test(step.replace(/REPO: \$\{\{ github\.repository \}\}/, '')), 'no credentials and no expression inside run');
  assert.match(await read('.gitignore'), /^\.hiring-days\/$/m);
});
