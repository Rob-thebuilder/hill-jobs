import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeUrl, parseDate, workdayPosted, makePay, payLabel, payRange, usajobsJob, applyHistory, isNew, jobsByEmployer, uniqueByTitle, isClosed } from '../scripts/lib/jobs.mjs';
import { cleanTitle } from '../scripts/lib/usajobs.mjs';

test('links: https only, optionally on the same host; ports and credentials removed or refused', () => {
  assert.equal(safeUrl('https://www.usajobs.gov:443/job/864791600'), 'https://www.usajobs.gov/job/864791600');
  assert.equal(safeUrl('/careers/job/1', 'https://x.eightfold.ai/', 'https://x.eightfold.ai/'), 'https://x.eightfold.ai/careers/job/1');
  assert.equal(safeUrl('https://evil.example/j', 'https://x.eightfold.ai/', 'https://x.eightfold.ai/'), null);
  for (const bad of ['http://www.usajobs.gov/job/1', 'javascript:alert(1)', 'https://user:pw@www.usajobs.gov/', '', null, 42]) assert.equal(safeUrl(bad), null, String(bad));
});

test('dates: the formats job sites use become YYYY-MM-DD; anything else is null', () => {
  assert.equal(parseDate('2026-11-20T00:00:00.0000'), '2026-11-20');
  assert.equal(parseDate('2026-11-30T20:06:48.735+0000'), '2026-11-30');
  assert.equal(parseDate('04/29/19'), '2019-04-29');
  assert.equal(parseDate('11/05/2026'), '2026-11-05');
  assert.equal(parseDate('Oct 19, 2026'), '2026-10-19');
  assert.equal(parseDate(1795027122), '2026-11-18');
  assert.equal(parseDate('1795027122000'), '2026-11-18');
  for (const bad of ['2026-02-30', 'soon', '13/40/2026', '', null, undefined]) assert.equal(parseDate(bad), null, String(bad));
  assert.equal(workdayPosted('Posted Today', '2026-11-30'), '2026-11-30');
  assert.equal(workdayPosted('Posted Yesterday', '2026-11-30'), '2026-11-29');
  assert.equal(workdayPosted('Posted 3 Days Ago', '2026-12-01'), '2026-11-28');
  assert.equal(workdayPosted('Posted 30+ Days Ago', '2026-11-30'), null);
});

test('pay: only real posted ranges, hourly or yearly, shown plainly', () => {
  assert.deepEqual(makePay('96,970', '126,062', 'per year'), { min: 96970, max: 126062, per: 'year' });
  assert.deepEqual(makePay('30.63', '35.74', 'Per Hour'), { min: 30.63, max: 35.74, per: 'hour' });
  assert.deepEqual(makePay('69954', '90935', 'PA'), { min: 69954, max: 90935, per: 'year' });
  assert.deepEqual(makePay('17.70', '17.70', 'PH'), { min: 17.7, max: 17.7, per: 'hour' });
  assert.equal(makePay('0', '0', 'per year'), null);
  assert.equal(makePay('50000', '40000', 'per year'), null, 'max below min');
  assert.equal(makePay('35', '40', 'per year'), null, 'an hourly number labeled yearly');
  assert.equal(makePay('50000', '60000', 'per fortnight'), null);
  assert.equal(payLabel({ min: 30.63, max: 35.74, per: 'hour' }), '$30.63–$35.74 an hour');
  assert.equal(payLabel({ min: 55000, max: 75000, per: 'year' }), '$55,000–$75,000 a year');
  assert.equal(payLabel({ min: 17.7, max: 17.7, per: 'hour' }), '$17.70 an hour');
  assert.deepEqual(payRange([{ pay: { min: 20, max: 25, per: 'hour' } }, { pay: { min: 18, max: 30, per: 'hour' } }, {}]), { hour: { min: 18, max: 30, n: 2 } });
});

test('a USAJOBS result becomes a job with its announcement link, posted date and pay', () => {
  const item = { MatchedObjectDescriptor: {
    PositionTitle: 'ELECTRONICS MECHANIC - DIRECT HIRE AUTHORITY',
    PositionURI: 'https://www.usajobs.gov:443/job/857441800',
    PositionRemuneration: [{ MinimumRange: '30.63', MaximumRange: '35.74', RateIntervalCode: 'Per Hour' }],
    PublicationStartDate: '2026-02-12T00:00:00.0000',
  } };
  assert.deepEqual(usajobsJob(item, cleanTitle), { title: 'Electronics mechanic', url: 'https://www.usajobs.gov/job/857441800', posted: '2026-02-12', pay: { min: 30.63, max: 35.74, per: 'hour' } });
  assert.deepEqual(usajobsJob({ MatchedObjectDescriptor: { PositionTitle: 'Clerk', PositionURI: 'https://phish.example/job/1' } }, cleanTitle), { title: 'Clerk' });
  assert.equal(usajobsJob({}, cleanTitle), null);
});

test('USAJOBS jobs win for federal cards; contractors use their careers site; one row per title', () => {
  const employers = [{ id: 'af' }, { id: 'lm' }, { id: 'none' }];
  const out = jobsByEmployer(employers, { jobs: { af: [{ title: 'A' }, { title: 'A' }] } }, { jobs: { lm: [{ title: 'B', url: 'https://x/1' }] } });
  assert.deepEqual(out, { af: [{ title: 'A' }], lm: [{ title: 'B', url: 'https://x/1' }] });
  assert.deepEqual(uniqueByTitle([{ title: 'X', url: 'https://a/' }, { title: 'X' }, null]), [{ title: 'X', url: 'https://a/' }]);
});

test('a USAJOBS close date is kept, and a posting past its close date never shows', () => {
  const item = { MatchedObjectDescriptor: {
    PositionTitle: 'SHEET METAL MECHANIC (AIRCRAFT)',
    PositionURI: 'https://www.usajobs.gov/job/896535700',
    PublicationStartDate: '2026-12-15T00:00:00.0000',
    ApplicationCloseDate: '2026-12-21T23:59:59.9970',
  } };
  const job = usajobsJob(item, cleanTitle);
  assert.equal(job.closes, '2026-12-21');
  assert.equal(isClosed(job, '2026-12-21'), false, 'still open on its closing day');
  assert.equal(isClosed(job, '2026-12-22'), true);
  assert.equal(isClosed({ title: 'No date' }, '2030-01-01'), false, 'no close date: shown while the source lists it');
  const employers = [{ id: 'af' }];
  const jobs = { af: [{ title: 'Old', closes: '2026-12-10' }, { title: 'Open', closes: '2026-12-21' }, { title: 'Open', closes: '2026-12-01' }] };
  assert.deepEqual(jobsByEmployer(employers, { jobs }, null, '2026-12-16'), { af: [{ title: 'Open', closes: '2026-12-21' }] }, 'closed ones drop before duplicates are merged');
  assert.deepEqual(jobsByEmployer(employers, { jobs: { af: [{ title: 'Old', closes: '2026-12-10' }] } }, null, '2026-12-16'), {}, 'an employer with only closed postings has none');
});

test('history: first run marks nothing new; titles that appear later are new for 7 days; old entries expire', () => {
  const day1 = { af: [{ title: 'A' }] };
  const h1 = applyHistory(day1, null, '2026-11-30');
  assert.equal(h1.started, '2026-11-30');
  assert.equal(isNew(day1.af[0], '2026-11-30', h1.started), false, 'nothing is new on the first run');

  const day2 = { af: [{ title: 'A' }, { title: 'B' }] };
  const h2 = applyHistory(day2, h1, '2026-12-02');
  assert.equal(day2.af[0].firstSeen, '2026-11-30');
  assert.equal(day2.af[1].firstSeen, '2026-12-02');
  assert.equal(isNew(day2.af[1], '2026-12-02', h2.started), true);
  assert.equal(isNew(day2.af[1], '2026-12-09', h2.started), false, 'a week later it is not new');

  // A title gone for more than 45 days is forgotten, so a repost counts as new.
  const h3 = applyHistory({ af: [{ title: 'B' }] }, h2, '2027-01-20');
  assert.ok(!('af\tA' in h3.seen));
  const back = { af: [{ title: 'A' }] };
  applyHistory(back, h3, '2027-01-21');
  assert.equal(back.af[0].firstSeen, '2027-01-21');

  // A posted date beats first-seen.
  assert.equal(isNew({ title: 'X', posted: '2026-11-28', firstSeen: '2026-11-30' }, '2026-11-30', '2026-11-30'), true);
  assert.equal(isNew({ title: 'X', posted: '2026-10-01', firstSeen: '2026-11-29' }, '2026-11-30', '2026-11-01'), false);
  // A broken history file starts over instead of throwing.
  assert.equal(applyHistory({}, { seen: 'nope' }, '2026-11-30').started, '2026-11-30');
});
