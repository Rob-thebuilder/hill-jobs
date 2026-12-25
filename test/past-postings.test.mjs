// Past USAJOBS postings (scripts/lib/historic.mjs, scripts/record-past-postings.mjs).
// Records below are trimmed copies of real Historic JOA API rows (checked 2026-12-06).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  monthRange, monthsEnding, lastFullMonth, monthUrl, nextUrl, isHillPosting, toRecord, fetchMonth, makeMonth, monthText,
  validateMonth, postingsCsv, summaryMd, scopeOf, DEPARTMENTS, NATIONWIDE_AT,
} from '../scripts/lib/historic.mjs';
import { recordPastPostings } from '../scripts/record-past-postings.mjs';

const loc = (city, state) => ({ positionLocationCity: city, positionLocationCountry: 'United States', positionLocationState: state });
const HILL_ONLY = {
  usajobsControlNumber: 886757000, announcementNumber: 'AFMC-13076699-145605-9R-EFA', hiringAgencyCode: 'AF0M',
  hiringAgencyName: 'Headquarters, Air Force Reserve Command', hiringDepartmentCode: 'AF', hiringSubelementName: null,
  hiringpaths: [{ hiringPath: 'Veterans' }, { hiringPath: 'Federal employees - Competitive service' }],
  jobcategories: [{ series: '0343' }], minimumGrade: '12', maximumGrade: '12', minimumSalary: 89508, maximumSalary: 116362,
  payScale: 'GS', salaryType: 'Per Year', positionOpenDate: '2026-10-02', positionCloseDate: '2026-10-08',
  positionOpeningStatus: 'Applications under review', positionTitle: 'MANAGEMENT AND PROGRAM ANALYST',
  positionlocations: [loc('Hill AFB', 'Utah')], securityClearance: 'Other', totalOpenings: 'FEW',
  appointmentType: 'Permanent', workSchedule: 'Full-time',
};
const NATIONWIDE = {
  ...HILL_ONLY, usajobsControlNumber: 887071800, hiringAgencyCode: 'AF1Y', hiringAgencyName: 'Air Force Civilian Career Training',
  hiringpaths: [{ hiringPath: 'Students' }, { hiringPath: 'The public' }], jobcategories: [{ series: '1301' }],
  minimumGrade: '7', maximumGrade: '9', positionTitle: 'Physical Scientist', positionOpenDate: '2026-10-01', totalOpenings: null,
  positionlocations: [loc('Dyess AFB', 'Texas'), loc('Hill AFB', 'Utah'), loc('Tyndall AFB', 'Florida')],
};
const ELSEWHERE = { ...HILL_ONLY, usajobsControlNumber: 869419000, positionTitle: 'BARISTA', positionlocations: [loc('Vance AFB', 'Oklahoma')] };
const PUBLIC_MECHANIC = {
  ...HILL_ONLY, usajobsControlNumber: 880000001, positionTitle: 'COMPOSITE/PLASTIC FABRICATOR', jobcategories: [{ series: '8852' }],
  payScale: 'WG', minimumGrade: '10', maximumGrade: '10', salaryType: 'Per Hour', minimumSalary: 30.12, maximumSalary: 35.14,
  hiringpaths: [{ hiringPath: 'The public' }], positionOpenDate: '2026-10-15', totalOpenings: '3',
};

test('months: ranges, runs of months across a year end, and the last full month in Mountain Time', () => {
  assert.deepEqual(monthRange('2026-02'), ['2026-02-01', '2026-02-28']);
  assert.deepEqual(monthRange('2028-02'), ['2028-02-01', '2028-02-29']);
  assert.throws(() => monthRange('2026-13'));
  assert.deepEqual(monthsEnding('2026-02', 4), ['2025-11', '2025-12', '2026-01', '2026-02']);
  assert.equal(lastFullMonth(new Date('2026-12-06T12:00:00Z')), '2026-11');
  assert.equal(lastFullMonth(new Date('2027-01-01T05:00:00Z')), '2026-11', 'still Dec 31 in Utah');
  assert.equal(lastFullMonth(new Date('2027-01-03T15:00:00Z')), '2026-12');
});

test('request: department and the month\'s open dates; paging stays on the API', () => {
  const u = monthUrl('AF', '2026-10');
  assert.equal(u.origin + u.pathname, 'https://data.usajobs.gov/api/historicjoa');
  assert.equal(u.searchParams.get('HiringDepartmentCodes'), 'AF');
  assert.equal(u.searchParams.get('StartPositionOpenDate'), '2026-10-01');
  assert.equal(u.searchParams.get('EndPositionOpenDate'), '2026-10-31');
  const next = nextUrl('/api/historicjoa?continuationtoken=uPee6EYdPlvoyAvVT7CtfA%3D%3D&hiringdepartmentcodes=AF');
  assert.equal(next.searchParams.get('continuationtoken'), 'uPee6EYdPlvoyAvVT7CtfA==');
  assert.equal(nextUrl('https://evil.example/api/historicjoa?x=1'), null);
  assert.equal(nextUrl('/api/search?x=1'), null);
  assert.equal(nextUrl(null), null);
  assert.equal(nextUrl(''), null);
  assert.deepEqual(DEPARTMENTS, ['AF', 'DD', 'AR']);
});

test('scope: Utah only is "hill", up to 10 places is "few", 11+ is "nationwide"', () => {
  const bases = (n) => Array.from({ length: n }, (_, i) => loc(`Base ${i}`, 'Texas'));
  assert.equal(scopeOf([loc('Hill AFB', 'Utah')]), 'hill');
  assert.equal(scopeOf([loc('Hill AFB', 'Utah'), loc('Ogden', 'Utah')]), 'hill');
  assert.equal(scopeOf([loc('Hill AFB', 'Utah'), ...bases(9)]), 'few');
  assert.equal(scopeOf([loc('Hill AFB', 'Utah'), ...bases(10)]), 'nationwide');
  assert.equal(NATIONWIDE_AT, 11);
});

test('Hill filter: Hill AFB, Utah anywhere in the locations; other Utah places and other bases are not Hill', () => {
  assert.ok(isHillPosting(HILL_ONLY));
  assert.ok(isHillPosting(NATIONWIDE));
  assert.ok(!isHillPosting(ELSEWHERE));
  assert.ok(!isHillPosting({ positionlocations: [loc('Ogden', 'Utah'), loc('Roy', 'Utah')] }));
  assert.ok(!isHillPosting({ positionlocations: [loc('Hill AFB', 'Texas')] }));
  assert.ok(isHillPosting({ positionlocations: [loc('Hill Air Force Base', 'UT')] }));
  assert.ok(!isHillPosting({}));
});

test('record: tidy title, grades, pay as posted, hiring paths, scope and the USAJOBS link', () => {
  const r = toRecord(HILL_ONLY);
  assert.equal(r.title, 'Management and program analyst');
  assert.equal(r.grades, '12');
  assert.deepEqual(r.pay, { min: 89508, max: 116362, per: 'year' });
  assert.deepEqual(r.series, ['0343']);
  assert.equal(r.openings, 'few');
  assert.equal(r.scope, 'hill');
  assert.equal(r.locations, 1);
  assert.equal(r.url, 'https://www.usajobs.gov/job/886757000');
  const n = toRecord(NATIONWIDE);
  assert.equal(n.grades, '7-9');
  assert.equal(n.scope, 'few');
  assert.equal(n.locations, 3);
  assert.equal(n.openings, null);
  assert.deepEqual(toRecord(PUBLIC_MECHANIC).pay, { min: 30.12, max: 35.14, per: 'hour' });
  assert.equal(toRecord({ ...HILL_ONLY, minimumSalary: 0, maximumSalary: null }).pay, null);
});

/** A fake API: { dept: [page1rows, page2rows, ...] }, chained by paging.next like the real one. */
function fakeApi(pages, { failDept = null, status = 200 } = {}) {
  const calls = [];
  const fetchImpl = async (url) => {
    const u = new URL(url);
    calls.push(u.toString());
    const dept = u.searchParams.get('HiringDepartmentCodes') || u.searchParams.get('hiringdepartmentcodes');
    if (dept === failDept) return { ok: false, status, body: { cancel() {} } };
    const i = Number(u.searchParams.get('continuationtoken') || 0);
    const list = pages[dept] || [[]];
    const next = i + 1 < list.length ? `/api/historicjoa?continuationtoken=${i + 1}&hiringdepartmentcodes=${dept}` : null;
    return { ok: true, status: 200, json: async () => ({ paging: { metadata: { totalCount: 99 }, next }, data: list[i] }) };
  };
  return { fetchImpl, calls };
}
const quiet = { log() {}, warn() {} };
const noWait = { retryWaitsMs: [] };

test('fetchMonth: follows every page of every department and keeps only Hill postings, once each', async () => {
  const { fetchImpl, calls } = fakeApi({ AF: [[HILL_ONLY, ELSEWHERE], [NATIONWIDE, HILL_ONLY]], DD: [[PUBLIC_MECHANIC]], AR: [[]] });
  const { postings, read } = await fetchMonth('2026-10', { fetchImpl, log: quiet });
  assert.equal(calls.length, 4);
  assert.deepEqual(read, { AF: 4, DD: 1, AR: 0 });
  assert.deepEqual(postings.map((p) => p.id), [887071800, 886757000, 880000001], 'sorted by open date');
});

test('fetchMonth: a department that fails stops the month (never recorded with a department missing)', async () => {
  const { fetchImpl } = fakeApi({ AF: [[HILL_ONLY]] }, { failDept: 'DD', status: 503 });
  await assert.rejects(fetchMonth('2026-10', { fetchImpl, log: quiet, ...noWait }), /DD 2026-10: HTTP 503/);
  const bad = async () => ({ ok: true, status: 200, json: async () => ({ paging: {}, data: 'nope' }) });
  await assert.rejects(fetchMonth('2026-10', { fetchImpl: bad, log: quiet }), /no data list/);
});

test('fetchMonth: a page that fails with 503, a timeout or a non-JSON reply is tried again; a 404 is not', async () => {
  const waits = [];
  const opts = { log: quiet, departments: ['AF'], retryWaitsMs: [5, 20, 60], sleep: async (ms) => waits.push(ms) };
  const ok = { ok: true, status: 200, json: async () => ({ paging: { next: null }, data: [HILL_ONLY] }) };
  const replies = [
    { ok: false, status: 503, body: { cancel() {} } },
    { ok: true, status: 200, json: async () => { throw new SyntaxError('Unexpected token <'); } },
    Object.assign(new Error('slow'), { name: 'TimeoutError' }),
    ok,
  ];
  const { postings } = await fetchMonth('2026-10', { ...opts, fetchImpl: async () => { const r = replies.shift(); if (r instanceof Error) throw r; return r; } });
  assert.deepEqual(postings.map((p) => p.id), [886757000]);
  assert.deepEqual(waits, [5, 20, 60]);
  let calls = 0;
  const always = (status) => async () => { calls++; return { ok: false, status, body: { cancel() {} } }; };
  await assert.rejects(fetchMonth('2026-10', { ...opts, fetchImpl: always(503) }), /AF 2026-10: HTTP 503/);
  assert.equal(calls, 4, 'three more tries, then the month fails');
  calls = 0;
  await assert.rejects(fetchMonth('2026-10', { ...opts, fetchImpl: always(404) }), /HTTP 404/);
  assert.equal(calls, 1);
});

test('fetchMonth: an empty 204 page ends the list only when every posting was read', async () => {
  const page = (total) => async (u) => (String(u).includes('continuationtoken')
    ? new Response(null, { status: 204 })
    : new Response(JSON.stringify({ paging: { metadata: { totalCount: total, pageSize: 2 }, next: '/api/historicjoa?continuationtoken=x' }, data: [HILL_ONLY, ELSEWHERE] })));
  const opts = { log: quiet, departments: ['AR'], ...noWait };
  const done = await fetchMonth('2024-02', { ...opts, fetchImpl: page(2) });
  assert.deepEqual([done.postings.length, done.read.AR], [1, 2]);
  await assert.rejects(fetchMonth('2024-02', { ...opts, fetchImpl: page(4) }), /no data list/, 'postings are missing, so the month is not recorded');
  await assert.rejects(fetchMonth('2024-02', { ...opts, fetchImpl: async () => new Response(null, { status: 204 }) }), /no data list/, 'an empty first page is not trusted');
});

test('month file: totals, one posting per line, and it reads back', () => {
  const m = makeMonth('2026-10', [HILL_ONLY, NATIONWIDE].map(toRecord), { pulled: '2026-12-06', read: { AF: 2476 } });
  assert.deepEqual(m.totals, { postings: 2, hill: 1, few: 1, nationwide: 0 });
  const text = monthText(m);
  assert.equal(text.split('\n').filter((l) => l.startsWith(' {"id":')).length, 2);
  assert.deepEqual(JSON.parse(text), m);
  assert.deepEqual(validateMonth(m), []);
  assert.ok(validateMonth({ schema: 1, month: 'x', postings: [] }).length);
});

test('CSV: one row per posting, public flag, no formulas from titles', () => {
  const m = makeMonth('2026-10', [toRecord(PUBLIC_MECHANIC), { ...toRecord(HILL_ONLY), title: '=HYPERLINK("x")' }], { pulled: '2026-12-06' });
  const csv = postingsCsv([m]);
  const lines = csv.trim().split('\n');
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^month,opened,closes,usajobs_id,title/);
  assert.match(lines[1], /Composite\/plastic fabricator,8852,WG,10,30\.12,35\.14,hour/);
  assert.match(lines[1], /,yes,hill,1,/, 'open to the public, Hill only, 1 location');
  assert.match(lines[2], /"'=HYPERLINK\(""x""\)"/);
});

test('summary: ranks jobs by months posted, counting Hill-only and few-place postings; nationwide left out', () => {
  const far = Array.from({ length: 12 }, (_, i) => loc(`Base ${i}`, 'Texas'));
  const months = ['2026-08', '2026-09', '2026-10'].map((month, i) => makeMonth(month, [
    { ...toRecord(PUBLIC_MECHANIC), id: 100 + i, opened: `${month}-10` },
    ...(i === 2 ? [toRecord(HILL_ONLY), toRecord(NATIONWIDE), toRecord({ ...HILL_ONLY, usajobsControlNumber: 7, positionTitle: 'Far job', positionlocations: [loc('Hill AFB', 'Utah'), ...far] })] : []),
  ], { pulled: '2026-12-06' }));
  const md = summaryMd(months, { generated: '2026-12-06' });
  assert.match(md, /Covers 2026-08 to 2026-10/);
  assert.match(md, /\| 2026-10 \| 2 \| 1 \| 2 \| 1 \|/, 'hill 2, few 1, public 2 of those, nationwide 1');
  const rows = md.split('\n').filter((l) => /^\| (Composite|Management|Physical|Far)/.test(l));
  assert.match(rows[0], /^\| Composite\/plastic fabricator \| 8852 \| 3 \| 3 \| 3 \| 3 \| 2026-10-10 \|$/);
  assert.deepEqual(rows.slice(1).map((r) => r.split(' | ')[0]), ['| Management and program analyst', '| Physical Scientist']);
  assert.match(rows[2], /\| 1301 \| 1 \| 1 \| 0 \| 1 \|/, 'few-place posting counted, not Hill only, open to the public');
  assert.ok(!md.includes('Far job'), 'nationwide posting left out of the ranking');
});

test('recordPastPostings: writes the months, keeps a month on file when its pull fails, rebuilds CSV and summary', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'past-'));
  // An earlier run left 2026-09 on file.
  await mkdir(path.join(dir, 'past-postings/2026'), { recursive: true });
  const old = makeMonth('2026-09', [{ ...toRecord(PUBLIC_MECHANIC), id: 5 }], { pulled: '2026-10-03' });
  await writeFile(path.join(dir, 'past-postings/2026/2026-09.json'), monthText(old));
  let n = 0;
  const fetchImpl = async (url) => {
    const u = new URL(url);
    if (u.searchParams.get('StartPositionOpenDate') === '2026-09-01') return { ok: false, status: 500, body: { cancel() {} } };
    n++;
    return { ok: true, status: 200, json: async () => ({ paging: { next: null }, data: n === 1 ? [HILL_ONLY, ELSEWHERE] : [] }) };
  };
  const r = await recordPastPostings(dir, { months: 2, end: '2026-10', now: new Date('2026-12-06T18:00:00Z'), fetchImpl, log: quiet, ...noWait });
  assert.deepEqual(r, { recorded: ['2026-10'], failed: ['2026-09'], onFile: [], stopped: false, monthsOnFile: 2 });
  const oct = JSON.parse(await readFile(path.join(dir, 'past-postings/2026/2026-10.json'), 'utf8'));
  assert.equal(oct.pulled, '2026-12-06');
  assert.deepEqual(oct.postings.map((p) => p.id), [886757000]);
  const sep = JSON.parse(await readFile(path.join(dir, 'past-postings/2026/2026-09.json'), 'utf8'));
  assert.equal(sep.pulled, '2026-10-03', 'failed pull left the old month alone');
  const csv = await readFile(path.join(dir, 'past-postings/postings.csv'), 'utf8');
  assert.equal(csv.trim().split('\n').length, 3);
  assert.match(await readFile(path.join(dir, 'past-postings/SUMMARY.md'), 'utf8'), /Covers 2026-09 to 2026-10/);
  assert.match(await readFile(path.join(dir, 'past-postings/README.md'), 'utf8'), /Historic JOA API/);
});

test('backfill: newest first, in batches, and older months on file are not fetched again', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'past-'));
  const asked = [];
  const fetchImpl = async (url) => {
    const u = new URL(url);
    if (u.searchParams.get('HiringDepartmentCodes') === 'AF') asked.push(u.searchParams.get('StartPositionOpenDate').slice(0, 7));
    return { ok: true, status: 200, json: async () => ({ paging: { next: null }, data: [] }) };
  };
  const run = (over) => recordPastPostings(dir, { end: '2026-10', now: new Date('2026-12-06T18:00:00Z'), fetchImpl, log: quiet, ...noWait, ...over });
  await run({ months: 3 });
  assert.deepEqual(asked.splice(0), ['2026-10', '2026-09', '2026-08']);
  await run({ months: 2, skip: 3 });
  assert.deepEqual(asked.splice(0), ['2026-07', '2026-06'], 'the next batch carries on further back');
  const again = await run({ months: 6 });
  assert.deepEqual(asked.splice(0), ['2026-10', '2026-09', '2026-05'], 'the last two are refreshed and only the missing month is added');
  assert.deepEqual(again.onFile, ['2026-08', '2026-07', '2026-06']);
  assert.equal(again.monthsOnFile, 6);
  await writeFile(path.join(dir, 'past-postings/2026/2026-06.json'), '{"broken');
  await run({ months: 6 }).catch(() => {});
  assert.ok(asked.includes('2026-06'), 'an unreadable month is fetched again');
});

test('backfill: two failed months in a row means USAJOBS is down, so it stops asking', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'past-'));
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: false, status: 503, body: { cancel() {} } }; };
  const r = await recordPastPostings(dir, { months: 6, end: '2026-10', fetchImpl, log: quiet, ...noWait });
  assert.equal(calls, 2);
  assert.equal(r.stopped, true);
  assert.equal(r.failed.length, 6);
});

test('workflow: monthly, pinned actions, no saved credentials, writes only the hiring-history branch', async () => {
  const yml = await readFile(new URL('../.github/workflows/past-postings.yml', import.meta.url), 'utf8');
  assert.match(yml, /cron: '17 15 3 \* \*'/);
  assert.match(yml, /permissions:\n  contents: write/);
  assert.match(yml, /group: hiring-history/, 'never pushes at the same time as the daily record');
  assert.match(yml, /persist-credentials: false/);
  for (const m of yml.matchAll(/uses: (\S+)/g)) assert.match(m[1], /@[0-9a-f]{40}$/, `${m[1]} pinned to a commit`);
  const pushes = [...yml.matchAll(/git push[^\n]*/g)].map((m) => m[0]);
  assert.deepEqual(pushes, []);
  assert.deepEqual([...yml.matchAll(/ push --quiet[^\n]*/g)].map((m) => m[0]), [' push --quiet origin hiring-history'], 'one push, to that branch only');
  assert.match(yml, /\|\| code=\$\?\n\s+save\n/, 'each batch is saved before the next one starts');
  assert.match(yml, /case "\$MONTHS" in ''\|\*\[!0-9\]\*\)/, 'the months input must be a number before it reaches the shell');
});
