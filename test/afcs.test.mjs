import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fetchCareers, USER_AGENT } from '../scripts/lib/careers.mjs';
import { jobsByEmployer, sameTitle } from '../scripts/lib/jobs.mjs';
import { validateJobSources } from '../scripts/build.mjs';

const read = async (p) => JSON.parse(await readFile(new URL(`../${p}`, import.meta.url), 'utf8'));
const places = await read('data/locations.json');
const sources = await read('data/job-sources.json');
const data = await read('data/employers.json');
const quiet = { warn() {}, log() {} };
const fast = { sleep: async () => {} };

// Rows in the shape afciviliancareers.com/wp-json/jobs/v1/hot returned on Dec 24, 2026.
const row = (Name, location_name, extra = {}) => ({
  id: `a05Rw${Name.length}`, Name, location_name, city_location_name: location_name,
  Pay_Min_Range: 89508, Pay_Max_Range: 138370, Pay_Plan: 'NH', Job_Grade_Code: '03',
  Publication_Start_Date: '2026-12-04', Position_Schedule: 'Full Time',
  SeriesCodes: ['0801'], SeriesLabels: ['General Engineering'], ...extra,
});
const HOT = {
  data: [
    row('General Engineer - Materials and Structural (Hill)', 'Layton, Utah'),
    row('General Engineer - Lead', 'Ogden, Utah', { Publication_Start_Date: '2026-11-24' }),
    row('MACHINIST', 'Layton, Utah', { Pay_Min_Range: 45225, Pay_Max_Range: 79807, Pay_Plan: 'WG', Job_Grade_Code: '11', SeriesCodes: ['3414'], SeriesLabels: ['Machining'] }),
    row('(2) General Engineers', 'Layton, Utah', { Pay_Min_Range: 0, Pay_Max_Range: 0 }),
    row('Police Officer', 'Layton, Utah', { Pay_Plan: 'GS', Job_Grade_Code: '07', Pay_Min_Range: 50460, Pay_Max_Range: 65599, SeriesCodes: ['0083'], SeriesLabels: ['Police'] }),
    row('General Engineer/Architect/Civil Engineer', 'Salt Lake, Utah'),
    row('Supervisory Financial Specialist', 'Patuxent River, Maryland'),
  ],
  dataGroups: [], numRows: 7, cached: true,
};

function fakeFetch(body, robots = 'User-agent: *\nDisallow:\n') {
  const calls = [];
  const fn = async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ url: u.toString(), ua: init.headers?.['User-Agent'] });
    if (u.pathname === '/robots.txt') return new Response(robots, { status: 200 });
    if (u.pathname === '/wp-json/jobs/v1/hot') return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    return new Response('not found', { status: 404 });
  };
  fn.calls = calls;
  return fn;
}

const only = { sources: { 'air-force-civilian-hill': sources.sources['air-force-civilian-hill'] } };

test('the Air Force card reads AFCS Direct Hire jobs near Hill, linked to the job map', async () => {
  assert.deepEqual(only.sources['air-force-civilian-hill'], { type: 'afcs', host: 'afciviliancareers.com' });
  const fetchImpl = fakeFetch(HOT);
  const r = await fetchCareers(only, places, { fetchImpl, log: quiet, polite: fast });
  const jobs = r.jobs['air-force-civilian-hill'];
  assert.deepEqual(jobs.map((j) => j.title), ['General Engineer - Materials and Structural (Hill)', 'General Engineer - Lead', 'Machinist', 'General Engineers', 'Police Officer']);
  assert.deepEqual(r.counts['air-force-civilian-hill'], { seen: 7, nearby: 5, partial: false });
  for (const j of jobs) assert.equal(j.url, 'https://afciviliancareers.com/find-a-job/');
  const machinist = jobs.find((j) => j.title === 'Machinist');
  assert.deepEqual(machinist.pay, { min: 45225, max: 79807, per: 'year' });
  assert.deepEqual(machinist.fed, { series: ['3414'], names: ['Machining'], plan: 'WG', low: 11, high: 11 });
  assert.equal(machinist.posted, '2026-12-04');
  assert.equal(jobs.find((j) => j.title === 'General Engineers').pay, undefined, 'no pay when the list gives 0');
  assert.ok(fetchImpl.calls.every((c) => c.ua === USER_AGENT));
  assert.ok(fetchImpl.calls.some((c) => c.url === 'https://afciviliancareers.com/robots.txt'), 'robots.txt is checked first');
  assert.ok(!fetchImpl.calls.some((c) => /\/dha\/api\//.test(c.url)), 'never calls the locked detail lookup');
});

test('a robots.txt that disallows the list, or a broken answer, leaves the card on USAJOBS alone', async () => {
  const blocked = await fetchCareers(only, places, { fetchImpl: fakeFetch(HOT, 'User-agent: *\nDisallow: /wp-json/\n'), log: quiet, polite: fast });
  assert.ok(!blocked.jobs['air-force-civilian-hill']?.length);
  const odd = await fetchCareers(only, places, { fetchImpl: fakeFetch({ unexpected: true }), log: quiet, polite: fast });
  assert.deepEqual(odd.jobs['air-force-civilian-hill'] || [], []);
});

test('USAJOBS openings come first, and AFCS adds only the titles USAJOBS lacks', () => {
  const employers = data.employers.filter((e) => e.id === 'air-force-civilian-hill' || e.id === 'kihomac');
  const jobCounts = { jobs: { 'air-force-civilian-hill': [{ title: 'Police officer', url: 'https://www.usajobs.gov/job/1' }] } };
  const careers = { jobs: {
    'air-force-civilian-hill': [{ title: 'Police Officer', url: 'https://afciviliancareers.com/find-a-job/' }, { title: 'Machinist', url: 'https://afciviliancareers.com/find-a-job/' }],
    kihomac: [{ title: 'Composite technician' }],
  } };
  const out = jobsByEmployer(employers, jobCounts, careers);
  assert.deepEqual(out['air-force-civilian-hill'].map((j) => j.title), ['Police officer', 'Machinist']);
  assert.equal(out['air-force-civilian-hill'][0].url, 'https://www.usajobs.gov/job/1');
  assert.deepEqual(out.kihomac.map((j) => j.title), ['Composite technician']);
  // Without USAJOBS that day, the AFCS list still shows.
  assert.deepEqual(jobsByEmployer(employers, null, careers)['air-force-civilian-hill'].map((j) => j.title), ['Police Officer', 'Machinist']);
  assert.ok(sameTitle('Police  Officer', 'police officer') && !sameTitle('Machinist', 'Machinist helper'));
});

test('only federal cards may use the AFCS source, and other federal sources stay refused', () => {
  assert.deepEqual(validateJobSources(sources, data), []);
  const bad = { sources: { kihomac: { type: 'afcs', host: 'afciviliancareers.com' }, 'dla-hill': { type: 'greenhouse', board: 'x' } } };
  const errors = validateJobSources(bad, data);
  assert.ok(errors.some((e) => /kihomac.*only for federal/.test(e)));
  assert.ok(errors.some((e) => /dla-hill.*federal titles come from USAJOBS/.test(e)));
});
