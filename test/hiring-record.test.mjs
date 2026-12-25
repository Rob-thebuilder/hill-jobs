import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { makeSnapshot, snapshotText, validateSnapshot, privateFields, shouldReplace, dailyCsv, employersCsv, groupsCsv, dayPath } from '../scripts/lib/snapshot.mjs';
import { recordDay } from '../scripts/record-history.mjs';

const employers = [
  { id: 'usa-fed', name: 'Fed' },
  { id: 'acme', name: 'Acme, "Inc"' },
  { id: 'busy', name: 'Busy' },
  { id: 'down', name: 'Down' },
  { id: 'untracked', name: 'Untracked' },
];
const jobsById = {
  'usa-fed': [
    { title: 'Aircraft Mechanic', url: 'https://www.usajobs.gov/job/1', posted: '2026-12-02', pay: { min: 30, max: 35, per: 'hour' } },
    { title: 'Program Analyst', posted: '2026-11-01' },
  ],
  acme: [
    { title: 'F-35 Sheet Metal Mechanic - Secret', firstSeen: '2026-12-03' },
    { title: 'Buyer', firstSeen: '2026-11-02' },
  ],
  busy: [{ title: 'Sentinel Test Engineer', firstSeen: '2026-11-20' }],
};
const base = (over = {}) => makeSnapshot({
  date: '2026-12-04',
  builtAt: '2026-12-04T13:20:00Z',
  employers,
  jobsById,
  jobCounts: { counts: { 'usa-fed': 2 } },
  careers: { checked: { acme: '2026-12-04', busy: '2026-12-02' } },
  careerSourceIds: ['acme', 'busy', 'down'],
  usajobsIds: ['usa-fed'],
  historyStarted: '2026-11-01',
  jobTypesFor: (id, title) => (/mechanic/i.test(title) ? ['aircraft-mechanic'] : []),
  programsFor: (title) => (/f-35/i.test(title) ? ['f-35'] : /sentinel/i.test(title) ? ['icbm-sentinel'] : []),
  ...over,
});

test('each employer gets one read status, so a refused site is never counted as "not hiring"', () => {
  const s = base();
  assert.equal(s.sources['usa-fed'].status, 'read');
  assert.equal(s.sources.acme.status, 'read');
  assert.deepEqual(s.sources.busy, { careers: 'reused', readOn: '2026-12-02', status: 'reused', openings: 1, new: 0 });
  assert.deepEqual(s.sources.down, { careers: 'failed', status: 'failed', openings: 0, new: 0 });
  assert.ok(!('untracked' in s.sources), 'employers with nothing to read are left out');
  assert.deepEqual(s.reads, { read: 2, reused: 1, failed: 1, notRead: 0 });
  // No USAJOBS key that run: "not-read", not "failed".
  const noKey = base({ jobCounts: null });
  assert.equal(noKey.sources['usa-fed'].status, 'not-read');
});

test('totals, new this week, pay, clearance, job types and programs', () => {
  const s = base();
  assert.deepEqual(s.totals, { openings: 5, new: 2, employersWithOpenings: 3, withPay: 1, clearanceInTitle: 1 });
  assert.equal(s.sources['usa-fed'].new, 1);
  assert.equal(s.sources.acme.new, 1);
  assert.deepEqual(s.jobTypes, { 'aircraft-mechanic': { openings: 2, new: 2 } });
  assert.deepEqual(s.programs, { 'f-35': { openings: 1, new: 1 }, 'icbm-sentinel': { openings: 1, new: 0 } });
  const mech = s.openings.find((o) => o.title === 'Aircraft Mechanic');
  assert.deepEqual(mech, { employer: 'usa-fed', title: 'Aircraft Mechanic', posted: '2026-12-02', pay: { min: 30, max: 35, per: 'hour' }, url: 'https://www.usajobs.gov/job/1', new: true });
  assert.deepEqual(validateSnapshot(s), []);
});

test('the day file is valid JSON with one opening per line (small, readable diffs)', () => {
  const s = base();
  const text = snapshotText(s);
  assert.deepEqual(JSON.parse(text), s);
  const lines = text.split('\n').filter((l) => l.startsWith(' {"employer"'));
  assert.equal(lines.length, s.openings.length);
  assert.deepEqual(JSON.parse(snapshotText({ ...s, openings: [] })).openings, []);
});

test('validation rejects broken snapshots', () => {
  assert.match(validateSnapshot({ ...base(), schema: 2 }).join(), /schema/);
  assert.match(validateSnapshot({ ...base(), date: '2026-13-45' }).join(), /date/);
  assert.match(validateSnapshot({ ...base(), openings: [{ title: 'x' }] }).join(), /employer and title/);
  assert.match(validateSnapshot(null).join(), /not an object/);
});

test('a same-day snapshot is only replaced by one that read at least as many sources', () => {
  const good = base();
  const worse = { ...good, reads: { ...good.reads, read: 1 } };
  assert.equal(shouldReplace(null, good), true);
  assert.equal(shouldReplace(good, worse), false);
  assert.equal(shouldReplace(worse, good), true);
  assert.equal(shouldReplace(good, good), true);
});

test('CSVs: one row per day, per employer and per group, with quoting', () => {
  const a = base();
  const b = { ...base(), date: '2026-12-03' };
  const daily = dailyCsv([a, b]).trim().split('\n');
  assert.equal(daily[0], 'date,openings,new,employers_with_openings,with_pay,clearance_in_title,sources_read,sources_reused,sources_failed,sources_not_read');
  assert.deepEqual(daily.slice(1).map((r) => r.split(',')[0]), ['2026-12-03', '2026-12-04'], 'oldest first');
  assert.equal(daily[2], '2026-12-04,5,2,3,1,1,2,1,1,0');
  const emp = employersCsv([a]).trim().split('\n');
  assert.equal(emp[0], 'date,employer,status,openings,new,usajobs,careers,read_on');
  assert.ok(emp.includes('2026-12-04,busy,reused,1,0,,reused,2026-12-02'));
  assert.ok(emp.includes('2026-12-04,down,failed,0,0,,failed,'));
  const groups = groupsCsv([a]).trim().split('\n');
  assert.ok(groups.includes('2026-12-04,job-type,aircraft-mechanic,2,2'));
  assert.ok(groups.includes('2026-12-04,program,f-35,1,1'));
  assert.equal(dayPath('2026-12-04'), 'days/2026/2026-12-04.json');
  // Values with commas or quotes are quoted (ids never have them, but the writer must be safe).
  const odd = { ...a, sources: { 'x,"y"': { status: 'read', openings: 1, new: 0 } } };
  assert.ok(employersCsv([odd]).includes('"x,""y"""'));
});

test('recordDay: writes the day, keeps a better same-day read, rebuilds CSVs, skips empty builds', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'wah-hist-'));
  const quiet = { log() {}, warn() {} };
  try {
    const snapFile = path.join(dir, 'snap.json');
    await writeFile(snapFile, JSON.stringify(base()));
    const hist = path.join(dir, 'history');
    let r = await recordDay(snapFile, hist, quiet);
    assert.deepEqual(r, { changed: true, days: 1 });
    const day = JSON.parse(await readFile(path.join(hist, 'days/2026/2026-12-04.json'), 'utf8'));
    assert.equal(day.totals.openings, 5);

    // A later build the same day that more sites refused doesn't overwrite it.
    await writeFile(snapFile, JSON.stringify({ ...base(), totals: { ...base().totals, openings: 1 }, reads: { read: 1, reused: 0, failed: 3, notRead: 0 } }));
    r = await recordDay(snapFile, hist, quiet);
    assert.equal(r.changed, false);
    assert.equal(JSON.parse(await readFile(path.join(hist, 'days/2026/2026-12-04.json'), 'utf8')).totals.openings, 5);

    // A second day; CSVs cover both, README is written.
    await writeFile(snapFile, JSON.stringify({ ...base(), date: '2026-12-05' }));
    r = await recordDay(snapFile, hist, quiet);
    assert.deepEqual(r, { changed: true, days: 2 });
    assert.equal((await readFile(path.join(hist, 'daily.csv'), 'utf8')).trim().split('\n').length, 3);
    assert.match(await readFile(path.join(hist, 'README.md'), 'utf8'), /compare only employers whose status is `read`/);

    // A build that read nothing leaves a gap, not a day of zeros.
    await writeFile(snapFile, JSON.stringify({ ...base({ jobCounts: null, careers: null, jobsById: {} }), date: '2026-12-06' }));
    r = await recordDay(snapFile, hist, quiet);
    assert.equal(r.changed, false);
    await assert.rejects(readFile(path.join(hist, 'days/2026/2026-12-06.json'), 'utf8'));

    // A broken snapshot is refused.
    await writeFile(snapFile, JSON.stringify({ schema: 1 }));
    await assert.rejects(recordDay(snapFile, hist, quiet), /snapshot rejected/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('only public fields reach the public record; anything more detailed stops the write', async () => {
  assert.deepEqual(privateFields(base()), [], 'what the build makes today is all public');
  const levels = base({ jobsById: { acme: [{ title: 'Engineer 3 / 4', pay: { min: 1, max: 2, per: 'year', levels: 2 } }] } });
  assert.deepEqual(privateFields(levels), [], 'a pay range across several levels is already public');
  // Details the build knows about a job don't leak in on their own.
  const rich = base({ jobsById: { acme: [{ title: 'Buyer', firstSeen: '2026-11-02', closes: '2026-12-31', fed: { series: ['1102'] }, description: 'x' }] } });
  assert.deepEqual(privateFields(rich), []);
  const s = base();
  s.detail = {};
  s.openings[0] = { ...s.openings[0], closes: '2026-12-31', pay: { min: 1, max: 2, per: 'hour', raw: 'x' } };
  assert.deepEqual(privateFields(s), ['detail', 'openings.closes', 'openings.pay.raw']);
  const dir = await mkdtemp(path.join(tmpdir(), 'public-guard-'));
  try {
    const file = path.join(dir, 'snap.json');
    await writeFile(file, JSON.stringify(s));
    await assert.rejects(recordDay(file, path.join(dir, 'history'), { log() {}, warn() {} }), /not cleared for the public record: detail, openings\.closes/);
    await assert.rejects(readFile(path.join(dir, 'history', dayPath(s.date))), /ENOENT/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
