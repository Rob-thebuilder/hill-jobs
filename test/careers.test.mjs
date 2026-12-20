import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isNearby, parseRobots, robotsAllows, extractJsonAfter, fetchCareers, USER_AGENT, retryAfterMs, hostGroup } from '../scripts/lib/careers.mjs';

const places = JSON.parse(await readFile(new URL('../data/locations.json', import.meta.url), 'utf8'));
const sources = JSON.parse(await readFile(new URL('../data/job-sources.json', import.meta.url), 'utf8'));
const quiet = { warn() {}, log() {} };
// No real waiting in tests: pauses and retries are tested with a fake clock below.
const fast = { sleep: async () => {} };

// ---------- location filter ----------

test('Hill AFB and Northern Utah places count as nearby; elsewhere does not', () => {
  for (const loc of [
    'Hill AFB, UT', 'Hill AFB, UT, US', 'Hill Air Force Base UT', 'Hill AFB, Utah, United States',
    'Roy, UT, US', 'United States-Utah-Roy', 'Clearfield, UT, US', 'Layton, Utah', 'Sunset, UT',
    'Ogden, Utah, United States', 'Brigham City, UT', 'North Ogden, UT',
  ]) assert.equal(isNearby(loc, places), true, loc);
  for (const loc of [
    'Salt Lake City, UT', 'Draper, UT, US', 'Bluffdale, UT, US', 'UT,US', 'Clinton, MD', 'Layton, NJ',
    'Roy, NM', 'Ogden, IA', 'Wright Patterson AFB, OH, US', '2 Locations', '', null,
  ]) assert.equal(isNearby(loc, places), false, String(loc));
});

// ---------- robots.txt ----------

test('robots.txt rules are read for "*" and matched by longest path', () => {
  const eightfold = parseRobots('User-agent: *\nDisallow: /\nAllow: /$\nAllow: /careers\nAllow: /api/pcsx\n\nUser-agent: Googlebot\nAllow: /\n');
  assert.equal(robotsAllows(eightfold, '/api/pcsx/search?domain=ngc.com'), true);
  assert.equal(robotsAllows(eightfold, '/api/apply/v2/jobs'), false);
  assert.equal(robotsAllows(eightfold, '/'), true);
  assert.equal(robotsAllows(eightfold, '/other'), false);

  const boeing = parseRobots('User-agent: *\nDisallow:/search-jobs/\n');
  assert.equal(robotsAllows(boeing, '/search-jobs/results?x=1'), false);
  assert.equal(robotsAllows(boeing, '/job/layton/project-manager/185/1'), true);

  const amentum = parseRobots('User-agent: *\nDisallow: /api/\nDisallow: /jobs/search?query=\nDisallow: /jobs/search?*&query=\n');
  assert.equal(robotsAllows(amentum, '/jobs/search?location=Utah'), true);
  assert.equal(robotsAllows(amentum, '/jobs/search?location=Utah&query=x'), false);
  assert.equal(robotsAllows(amentum, '/api/jobs'), false);

  assert.deepEqual(parseRobots('User-agent: *\nDisallow:\n'), []); // empty Disallow allows everything
  assert.equal(robotsAllows([], '/anything'), true);
});

test('robots.txt rules for our own user agent take priority over "*"', () => {
  const rules = parseRobots(`User-agent: *\nAllow: /\n\nUser-agent: ${USER_AGENT.split('/')[0]}\nDisallow: /\n`);
  assert.equal(robotsAllows(rules, '/jobs'), false);
});

test('embedded JSON is pulled out of a page, even with braces inside strings', () => {
  const html = '<script>var x = {"a":1,"eagerLoadRefineSearch":{"totalHits":2,"data":{"jobs":[{"title":"Say \\"hi\\" {ok}"}]}},"b":{}};</script>';
  assert.deepEqual(extractJsonAfter(html, '"eagerLoadRefineSearch":'), { totalHits: 2, data: { jobs: [{ title: 'Say "hi" {ok}' }] } });
  assert.equal(extractJsonAfter('nothing here', '"x":'), null);
});

// ---------- each careers system, with fake responses ----------

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const text = (body, status = 200) => new Response(body, { status });

/** A fake fetch: routes by URL; robots.txt allows everything unless overridden. */
function fakeFetch(routes, robots = {}) {
  const calls = [];
  const fn = async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ url: u.toString(), method: init.method || 'GET', ua: init.headers?.['User-Agent'] });
    if (u.pathname === '/robots.txt') {
      const r = robots[u.host];
      if (typeof r === 'number') return text('', r);
      return text(r ?? 'User-agent: *\nAllow: /\n');
    }
    for (const [pattern, handler] of routes) if (pattern.test(u.toString())) return handler(u, init);
    return text('not found', 404);
  };
  fn.calls = calls;
  return fn;
}

const only = (...ids) => ({ sources: Object.fromEntries(ids.map((id) => [id, sources.sources[id]])) });

test('Eightfold: keeps nearby jobs and stops at the first page with none', async () => {
  const page = (n, loc) => Array.from({ length: 10 }, (_, i) => ({ name: `JOB ${n}-${i}`, locations: [loc], standardizedLocations: [loc] }));
  const fetchImpl = fakeFetch([
    [/start=0&/, () => json({ data: { positions: page(0, 'Hill AFB, UT, US') } })],
    [/start=10&/, () => json({ data: { positions: [...page(1, 'Clearfield, UT, US').slice(0, 5), ...page(1, 'Denver, CO, US').slice(5)] } })],
    [/start=20&/, () => json({ data: { positions: page(2, 'Denver, CO, US') } })],
    [/start=30&/, () => { throw new Error('should have stopped'); }],
  ]);
  const r = await fetchCareers(only('lockheed-martin'), places, { fetchImpl, log: quiet, polite: fast });
  assert.equal(r.titles['lockheed-martin'].length, 15);
  assert.equal(r.titles['lockheed-martin'][0], 'Job 0-0'); // ALL-CAPS titles are tidied
  assert.deepEqual(r.counts['lockheed-martin'], { seen: 30, nearby: 15, partial: false });
  assert.ok(fetchImpl.calls.every((c) => c.ua === USER_AGENT));
});

test('Workday: looks up postings that list several locations', async () => {
  const fetchImpl = fakeFetch([
    [/\/jobs$/, () => json({ total: 3, jobPostings: [
      { title: 'Network Engineer', locationsText: 'Sunset, UT' },
      { title: 'Analyst', locationsText: 'Reston, VA' },
      { title: 'SATCOM Specialist', locationsText: '2 Locations', externalPath: '/job/x' },
    ] })],
    [/\/job\/x$/, () => json({ jobPostingInfo: { location: 'Reston, VA', additionalLocations: ['Ogden, UT'] } })],
  ]);
  const r = await fetchCareers(only('leidos'), places, { fetchImpl, log: quiet, polite: fast });
  assert.deepEqual(r.titles.leidos, ['Network Engineer', 'SATCOM Specialist']);
  assert.ok(fetchImpl.calls.some((c) => c.method === 'POST'));
});

test('Phenom: reads the embedded results and pages by 20', async () => {
  const jobs = (n, loc) => Array.from({ length: n }, (_, i) => ({ title: `Engineer ${i}`, location: loc, multi_location: [loc] }));
  const pageHtml = (list) => `<html><script>phApp.ddo = {"eagerLoadRefineSearch":${JSON.stringify({ totalHits: 25, data: { jobs: list } })},"other":{}}</script>`;
  const fetchImpl = fakeFetch([
    [/from=0$/, () => text(pageHtml(jobs(20, 'Hill AFB, Utah, United States')))],
    [/from=20$/, () => text(pageHtml(jobs(5, 'Austin, Texas, United States')))],
  ]);
  const r = await fetchCareers(only('bae-systems'), places, { fetchImpl, log: quiet, polite: fast });
  assert.equal(r.titles['bae-systems'].length, 20);
  assert.ok(!fetchImpl.calls.some((c) => /[?&]s=1/.test(c.url)), 'the s=1 parameter makes Phenom ignore keywords');
});

test('Workable, ApplicantPro and ES3 lists are filtered to nearby jobs', async () => {
  const fetchImpl = fakeFetch([
    [/workable\.com\/api/, () => json({ jobs: [{ title: 'Aerospace Coater', city: 'Layton', state: 'Utah' }, { title: 'Accountant', city: 'Byron', state: 'Georgia' }] })],
    [/elblakecorp.*core\/jobs/, () => json({ data: { jobs: [{ title: 'Technical Writer', city: 'Hill Air Force Base', abbreviation: 'UT' }, { title: 'HR Coordinator', city: 'Columbus', abbreviation: 'GA' }] } })],
    [/es3inc\.com/, () => text(`<div id="jobposter-table">
      <div><div><h3><a href="https://www.es3inc.com/employment-opportunity/1">NDI Technician &amp; Inspector</a></h3></div> <div>Layton, UT</div> <div>Full-Time</div></div>
      <div><div><h3><a href="https://www.es3inc.com/employment-opportunity/2">Chemist</a></h3></div> <div>Oklahoma City, OK</div> <div>Full-Time</div></div></div>`)],
  ]);
  const r = await fetchCareers(only('kihomac', 'el-blake', 'es3'), places, { fetchImpl, log: quiet, polite: fast });
  assert.deepEqual(r.titles.kihomac, ['Aerospace Coater']);
  assert.deepEqual(r.titles['el-blake'], ['Technical Writer']);
  assert.deepEqual(r.titles.es3, ['NDI Technician & Inspector']);
});

test('Radancy sitemap: opens only job pages whose city is nearby, and checks the state there', async () => {
  const sitemap = `<urlset>
    <url><loc>https://jobs.boeing.com/job/layton/project-manager/185/1</loc></url>
    <url><loc>https://jobs.boeing.com/job/clinton/clinton-maryland-job/185/2</loc></url>
    <url><loc>https://jobs.boeing.com/job/seattle/engineer/185/3</loc></url></urlset>`;
  const fetchImpl = fakeFetch([
    [/sitemap\.xml$/, () => text(sitemap)],
    [/\/job\/layton\//, () => text('<h1>Project Manager (Associate)</h1><span class="job-location">Layton, Utah</span>')],
    [/\/job\/clinton\//, () => text('<h1>Clinton Job</h1><span class="job-location">Clinton, Maryland</span>')],
    [/\/job\/seattle\//, () => { throw new Error('should not open far-away jobs'); }],
  ]);
  const r = await fetchCareers(only('boeing'), places, { fetchImpl, log: quiet, polite: fast });
  assert.deepEqual(r.titles.boeing, ['Project Manager (Associate)']);
});

// ---------- robots.txt and failures ----------

test('a path disallowed by robots.txt is never requested', async () => {
  const fetchImpl = fakeFetch([[/workable/, () => json({ jobs: [] })]], { 'apply.workable.com': 'User-agent: *\nDisallow: /api/\n' });
  const r = await fetchCareers(only('kihomac'), places, { fetchImpl, log: quiet, polite: fast });
  assert.match(r.failed.kihomac, /robots\.txt disallows/);
  assert.ok(!('kihomac' in r.titles));
  assert.ok(!fetchImpl.calls.some((c) => c.url.includes('/api/')));
});

test('a site that refuses robots.txt (401/403/5xx) is skipped; a missing robots.txt is allowed', async () => {
  for (const status of [401, 403, 503]) {
    const fetchImpl = fakeFetch([[/workable/, () => json({ jobs: [] })]], { 'apply.workable.com': status });
    const r = await fetchCareers(only('kihomac'), places, { fetchImpl, log: quiet, polite: fast });
    assert.match(r.failed.kihomac, /refuses/, String(status));
  }
  const fetchImpl = fakeFetch([[/workable/, () => json({ jobs: [{ title: 'Machinist', city: 'Layton', state: 'UT' }] })]], { 'apply.workable.com': 404 });
  const r = await fetchCareers(only('kihomac'), places, { fetchImpl, log: quiet, polite: fast });
  assert.deepEqual(r.titles.kihomac, ['Machinist']);
});

test('one failing site does not stop the others, and nothing throws', async () => {
  const fetchImpl = fakeFetch([
    [/workable/, () => text('oops', 500)],
    [/elblakecorp/, () => json({ data: { jobs: [{ title: 'Writer', city: 'Ogden', abbreviation: 'UT' }] } })],
    [/es3inc/, () => { throw new TypeError('fetch failed'); }],
    [/isolvedhire/, () => text('<html>not json</html>')],
  ]);
  const lines = [];
  const r = await fetchCareers(only('kihomac', 'el-blake', 'es3', 'systems-implementers'), places, { fetchImpl, log: { warn: (m) => lines.push(m) } });
  assert.deepEqual(r.titles['el-blake'], ['Writer']);
  assert.deepEqual(Object.keys(r.failed).sort(), ['es3', 'kihomac', 'systems-implementers']);
  assert.equal(lines.length, 3);
});

test('job-sources.json covers every non-federal employer, as a source or a documented skip', async () => {
  const data = JSON.parse(await readFile(new URL('../data/employers.json', import.meta.url), 'utf8'));
  const { validateJobSources, validatePlaces } = await import('../scripts/build.mjs');
  assert.deepEqual(validateJobSources(sources, data), []);
  assert.deepEqual(validatePlaces(places), []);
  const usajobs = (e) => e.jobsUrl.startsWith('https://www.usajobs.gov/');
  for (const e of data.employers.filter((x) => !usajobs(x))) {
    assert.ok(sources.sources[e.id] || sources.skipped[e.id], `${e.id} is neither a source nor skipped`);
  }
  assert.match(validateJobSources({ sources: { nobody: { type: 'workable' } } }, data).join(), /not an employer/);
  assert.match(validateJobSources({ sources: { kihomac: { type: 'carrier-pigeon' } } }, data).join(), /unknown type/);
  assert.match(validateJobSources({ sources: { 'dla-hill': { type: 'workable' } } }, data).join(), /federal/);
});

test('a slow later page keeps the titles already read; a failed first page drops the source', async () => {
  const page = (n) => Array.from({ length: 10 }, (_, i) => ({ name: `Job ${n}-${i}`, locations: ['Clearfield, UT, US'] }));
  const timeout = () => { throw Object.assign(new Error('timed out'), { name: 'TimeoutError' }); };
  const lines = [];
  const fetchImpl = fakeFetch([
    [/start=0&/, () => json({ data: { positions: page(0) } })],
    [/start=10&/, () => json({ data: { positions: page(1) } })],
    [/start=20&/, timeout],
  ]);
  const r = await fetchCareers(only('northrop-grumman'), places, { fetchImpl, log: { warn: (m) => lines.push(m) } });
  assert.equal(r.titles['northrop-grumman'].length, 20);
  assert.equal(r.counts['northrop-grumman'].partial, true);
  assert.ok(!('northrop-grumman' in r.failed));
  assert.match(lines.join('\n'), /partly read/);

  const first = await fetchCareers(only('northrop-grumman'), places, { fetchImpl: fakeFetch([[/start=0&/, timeout]]), log: quiet, polite: fast });
  assert.equal(first.failed['northrop-grumman'], 'timed out');
  assert.ok(!('northrop-grumman' in first.titles));
});

// ---------- links, posted dates and pay (field names checked in a browser 2026-11-30) ----------

test('each careers system keeps the posting link, posted date and pay where the site gives them', async () => {
  const fetchImpl = fakeFetch([
    [/lockheedmartin\.eightfold\.ai\/api\/pcsx/, () => json({ data: { positions: [
      { name: 'Hardware Engineer Sr - E3', locations: ['Hill AFB, UT, US'], positionUrl: '/careers/job/996477990886', postedTs: 1795027122 },
      { name: 'Evil', locations: ['Hill AFB, UT, US'], positionUrl: 'https://evil.example/job/1' },
    ] } })],
    [/workable\.com\/api/, () => json({ jobs: [{ title: 'Aerospace Coater', city: 'Layton', state: 'Utah', url: 'https://apply.workable.com/j/637A706B20', published_on: '2026-11-25' }] })],
    [/elblakecorp.*core\/jobs/, () => json({ data: { jobs: [{ title: ' Technical Publications Specialist', city: 'Hill Air Force Base', abbreviation: 'UT', jobUrl: 'https://elblakecorp.applicantpro.com/jobs/4247746', startDateRef: 'Oct 19, 2026', minSalary: '55,000', maxSalary: '75,000', payTypeFrame: 'per year' }] } })],
    [/es3inc\.com/, () => text(`<div><div><h3><a href="https://www.es3inc.com/employment-opportunity/1">NDI Technician</a></h3></div> <div>Layton, UT</div></div>`)],
    [/baesystems.*search-results/, () => text(`<script>phApp.ddo = {"eagerLoadRefineSearch":${JSON.stringify({ totalHits: 1, data: { jobs: [{ title: 'Cybersecurity Analyst - ISSO', location: 'Hill AFB, Utah, United States', jobId: '126357BR', postedDate: '2026-11-30T20:06:48.735+0000' }] } })}}</script>`)],
    [/leidos.*\/jobs$/, () => json({ total: 1, jobPostings: [{ title: 'Network Engineer', locationsText: 'Sunset, UT', externalPath: '/job/Sunset-UT/Network-Engineer_R-1', postedOn: 'Posted 3 Days Ago' }] })],
  ]);
  const r = await fetchCareers(only('lockheed-martin', 'kihomac', 'el-blake', 'es3', 'bae-systems', 'leidos'), places, { fetchImpl, log: quiet, polite: fast, today: '2026-11-30' });
  assert.deepEqual(r.jobs['lockheed-martin'][0], { title: 'Hardware Engineer Sr - E3', url: 'https://lockheedmartin.eightfold.ai/careers/job/996477990886', posted: '2026-11-18' });
  assert.equal(r.jobs['lockheed-martin'][1].url, undefined, 'a link to another site is dropped');
  assert.deepEqual(r.jobs.kihomac[0], { title: 'Aerospace Coater', url: 'https://apply.workable.com/j/637A706B20', posted: '2026-11-25' });
  assert.deepEqual(r.jobs['el-blake'][0], { title: 'Technical Publications Specialist', url: 'https://elblakecorp.applicantpro.com/jobs/4247746', posted: '2026-10-19', pay: { min: 55000, max: 75000, per: 'year' } });
  assert.equal(r.jobs.es3[0].url, 'https://www.es3inc.com/employment-opportunity/1');
  assert.deepEqual(r.jobs['bae-systems'][0], { title: 'Cybersecurity Analyst - ISSO', url: 'https://jobs.baesystems.com/global/en/job/126357BR/Cybersecurity-Analyst-ISSO', posted: '2026-11-30' });
  assert.deepEqual(r.jobs.leidos[0], { title: 'Network Engineer', url: 'https://leidos.wd5.myworkdayjobs.com/External/job/Sunset-UT/Network-Engineer_R-1', posted: '2026-11-27' });
  assert.deepEqual(r.titles['el-blake'], ['Technical Publications Specialist'], 'titles still match the jobs');
});

// ---------- politeness: pacing, retries after 429/503, and a time budget ----------

/** A fake clock: sleep() moves time forward instead of waiting. */
function fakeClock() {
  const c = { t: 1_000_000, waits: [] };
  c.now = () => c.t;
  c.sleep = async (ms) => { c.waits.push(ms); c.t += ms; };
  return c;
}
const leidosJobs = () => json({ total: 1, jobPostings: [{ title: 'Network Engineer', locationsText: 'Sunset, UT', externalPath: '/job/x_R-1' }] });

test('a 429 is retried after the Retry-After the site asks for, then succeeds', async () => {
  const clock = fakeClock();
  let tries = 0;
  const fetchImpl = fakeFetch([[/leidos.*\/jobs$/, () => (++tries === 1 ? new Response('', { status: 429, headers: { 'Retry-After': '3' } }) : leidosJobs())]]);
  const r = await fetchCareers(only('leidos'), places, { fetchImpl, log: quiet, polite: { ...clock, random: () => 0 } });
  assert.deepEqual(r.titles.leidos, ['Network Engineer']);
  assert.equal(tries, 2);
  assert.ok(clock.waits.includes(3000), `waited ${clock.waits}`);
});

test('without Retry-After it backs off 2 s, 4 s (+ jitter), gives up after 2 retries, then once more on the second pass', async () => {
  const clock = fakeClock();
  let tries = 0;
  const fetchImpl = fakeFetch([[/leidos.*\/jobs$/, () => { tries++; return new Response('', { status: 429 }); }]]);
  const r = await fetchCareers(only('leidos'), places, { fetchImpl, log: quiet, polite: { ...clock, random: () => 0.5 } });
  assert.equal(tries, 6, '(first try + 2 retries) × 2 passes');
  assert.equal(r.failed.leidos, 'HTTP 429');
  assert.ok(clock.waits.includes(2500) && clock.waits.includes(4500), `waited ${clock.waits}`);
  assert.equal(r.titles.leidos, undefined);
});

test('a huge Retry-After is capped, and a 503 is retried like a 429', async () => {
  const clock = fakeClock();
  let tries = 0;
  const fetchImpl = fakeFetch([[/leidos.*\/jobs$/, () => (++tries === 1 ? new Response('', { status: 503, headers: { 'Retry-After': '3600' } }) : leidosJobs())]]);
  const r = await fetchCareers(only('leidos'), places, { fetchImpl, log: quiet, polite: { ...clock, maxWaitMs: 30_000 } });
  assert.deepEqual(r.titles.leidos, ['Network Engineer']);
  assert.ok(clock.waits.includes(30_000) && !clock.waits.some((w) => w > 30_000), `waited ${clock.waits}`);
});

test('requests to different Workday tenants are spaced 2.5 s apart, because Workday limits them together', async () => {
  const clock = fakeClock();
  const times = [];
  const fetchImpl = fakeFetch([
    [/myworkdayjobs\.com\/wday/, () => { times.push(clock.t); return json({ total: 0, jobPostings: [] }); }],
  ]);
  await fetchCareers(only('leidos', 'kbr', 'draper'), places, { fetchImpl, log: quiet, polite: clock });
  assert.equal(times.length, 3);
  for (let i = 1; i < times.length; i++) assert.ok(times[i] - times[i - 1] >= 2500, `gap ${times[i] - times[i - 1]} ms`);
});

test('the time budget stops new requests instead of hanging the build', async () => {
  const clock = fakeClock();
  const fetchImpl = fakeFetch([[/leidos.*\/jobs$/, () => new Response('', { status: 429 })], [/kbr|trinzic/, leidosJobs]]);
  const r = await fetchCareers(only('leidos', 'kbr'), places, { fetchImpl, log: quiet, polite: { ...clock, budgetMs: 5_000, random: () => 0 } });
  assert.ok(['HTTP 429', 'timed out'].includes(r.failed.leidos), `no retry waits past the budget (${r.failed.leidos})`);
  assert.ok(clock.t - 1_000_000 <= 5_000 + 2500, `took ${clock.t - 1_000_000} ms of fake time`);
  assert.ok(r.failed.kbr || r.titles.kbr, 'the next source either fits in the budget or is skipped cleanly');
});

test('Retry-After as seconds or a date; Workday hosts share one group', () => {
  assert.equal(retryAfterMs('3', 0), 3000);
  assert.equal(retryAfterMs('Wed, 21 Oct 2026 07:28:10 GMT', Date.parse('Wed, 21 Oct 2026 07:28:00 GMT')), 10_000);
  assert.equal(retryAfterMs('soon', 0), null);
  assert.equal(retryAfterMs(null, 0), null);
  assert.equal(hostGroup('leidos.wd5.myworkdayjobs.com'), 'myworkdayjobs.com');
  assert.equal(hostGroup('bah.wd1.myworkdayjobs.com'), 'myworkdayjobs.com');
  assert.equal(hostGroup('jobs.baesystems.com'), 'jobs.baesystems.com');
});

test('a site still saying 429 gets one more try after the others, and is kept if it answers', async () => {
  const clock = fakeClock();
  let leidosTries = 0;
  const fetchImpl = fakeFetch([
    [/leidos.*\/jobs$/, () => (++leidosTries <= 3 ? new Response('', { status: 429 }) : leidosJobs())],
    [/trinzic.*\/jobs$/, leidosJobs],
  ], {});
  const notes = [];
  const r = await fetchCareers(only('leidos', 'kbr'), places, { fetchImpl, log: { warn: (m) => notes.push(m) }, polite: { ...clock, random: () => 0 } });
  assert.deepEqual(r.titles.leidos, ['Network Engineer']);
  assert.ok(!r.failed.leidos, 'recovered on the second pass');
  assert.ok(notes.some((m) => /trying leidos again in 20 s/.test(m)) && notes.some((m) => /leidos read on the second try/.test(m)), notes.join(' | '));
  assert.ok(clock.waits.includes(20_000));
});

test('a robots.txt that answered 429 is asked again on the second pass', async () => {
  const clock = fakeClock();
  let robots = 0;
  const fetchImpl = fakeFetch([[/leidos.*\/jobs$/, leidosJobs]], {});
  const wrapped = async (url, init) => {
    if (new URL(url).pathname === '/robots.txt' && /leidos/.test(url) && ++robots <= 3) return new Response('', { status: 429 });
    return fetchImpl(url, init);
  };
  const r = await fetchCareers(only('leidos'), places, { fetchImpl: wrapped, log: quiet, polite: { ...clock, random: () => 0 } });
  assert.deepEqual(r.titles.leidos, ['Network Engineer']);
  assert.equal(robots, 4);
});

test('no second pass when the time budget is nearly used up', async () => {
  const clock = fakeClock();
  const fetchImpl = fakeFetch([[/leidos.*\/jobs$/, () => new Response('', { status: 429 })]]);
  const notes = [];
  const r = await fetchCareers(only('leidos'), places, { fetchImpl, log: { warn: (m) => notes.push(m) }, polite: { ...clock, random: () => 0, budgetMs: 40_000 } });
  assert.equal(r.failed.leidos, 'HTTP 429');
  assert.ok(!notes.some((m) => /again in/.test(m)), notes.join(' | '));
});

test('a source that fails today shows its last good read for up to 3 days, with that date', async () => {
  const { useLastGood } = await import('../scripts/lib/careers.mjs');
  const today = '2026-12-02';
  const careers = { titles: { kihomac: ['Coater'] }, jobs: { kihomac: [{ title: 'Coater', url: 'https://apply.workable.com/j/1' }] }, failed: { leidos: 'HTTP 429', draper: 'HTTP 429', kbr: 'HTTP 429' } };
  const prev = {
    leidos: { date: '2026-11-30', titles: ['Network Engineer'], jobs: [{ title: 'Network Engineer', url: 'https://leidos.wd5.myworkdayjobs.com/External/job/x' }] },
    draper: { date: '2026-11-25', titles: ['Old'], jobs: [{ title: 'Old' }] }, // too old
    kihomac: { date: '2026-11-30', titles: ['Stale'], jobs: [] }, // replaced by today's read
  };
  const r = useLastGood(careers, prev, today);
  assert.deepEqual(r.reused, ['leidos']);
  assert.deepEqual(r.careers.titles.leidos, ['Network Engineer']);
  assert.equal(r.careers.jobs.leidos[0].url, 'https://leidos.wd5.myworkdayjobs.com/External/job/x');
  assert.deepEqual(r.careers.checked, { kihomac: today, leidos: '2026-11-30' });
  assert.equal(r.careers.titles.draper, undefined, 'older than 3 days is not shown');
  assert.equal(r.careers.titles.kbr, undefined, 'nothing saved, nothing shown');
  // Saved for next time: today's good reads, plus still-usable old ones (keeping their old date).
  assert.deepEqual(Object.keys(r.lastGood).sort(), ['kihomac', 'leidos']);
  assert.equal(r.lastGood.kihomac.date, today);
  assert.equal(r.lastGood.leidos.date, '2026-11-30');
  // A broken or missing file just means nothing to reuse.
  assert.deepEqual(useLastGood(careers, 'nope', today).reused, []);
  assert.deepEqual(useLastGood(careers, null, today).reused, []);
});

test('Greenhouse: reads the public board API, keeps Hill-area jobs, links the board page and reads pay', async () => {
  const fetchImpl = fakeFetch([
    [/boards-api\.greenhouse\.io\/v1\/boards\/c3el\/jobs/, () => json({ jobs: [
      { id: 5058073007, title: 'AISR NOC Technician', location: { name: 'Hill AFB, UT' }, absolute_url: 'https://job-boards.greenhouse.io/c3el/jobs/5058073007', first_published: '2026-02-20T13:38:41-05:00', content: '&lt;p&gt;Pay range: $60,000 - $75,000 per year&lt;/p&gt;' },
      { id: 5058177007, title: 'AISR NOC Technician', location: { name: 'Scott AFB, IL' }, absolute_url: 'https://job-boards.greenhouse.io/c3el/jobs/5058177007' },
      { id: 1, title: 'Bad Link', location: { name: 'Ogden, UT' }, absolute_url: 'https://evil.example/jobs/1' },
    ] })],
  ], { 'boards-api.greenhouse.io': 'User-agent: *\nDisallow: /embed/\n' });
  const r = await fetchCareers(only('c3el'), places, { fetchImpl, log: quiet, polite: fast });
  assert.deepEqual(r.titles.c3el, ['AISR NOC Technician', 'Bad Link']);
  const [noc, bad] = r.jobs.c3el;
  assert.equal(noc.url, 'https://job-boards.greenhouse.io/c3el/jobs/5058073007');
  assert.equal(noc.posted, '2026-02-20');
  assert.ok(noc.pay, 'pay read from the escaped description');
  assert.equal(bad.url ?? null, null, 'a link off the board is dropped');
  assert.ok(fetchImpl.calls.some((c) => c.url.includes('content=true')));
});

test('iCIMS: limits the list to Utah, reads each job with its locations, and stops when a page adds nothing', async () => {
  const row = (id, title, loc) => `<div class="row">
    <div class="col-xs-12 title"><a href="https://careers-spa.icims.com/jobs/${id}/${title.toLowerCase().replace(/\W+/g, '-')}/job?in_iframe=1" class="iCIMS_Anchor" title="${id} - ${title}"><span class="sr-only field-label">Title</span><h3>${title}</h3></a></div>
    <div class="col-xs-6 header left"><span class="sr-only field-label">Job Locations</span><span>${loc}</span></div>
    <div class="col-xs-6 header right"><span class="sr-only field-label">ID</span><span>2026-${id}</span></div></div>`;
  const fetchImpl = fakeFetch([
    [/pr=0/, () => text(row(19293, 'Sentinel ICBM Operations Program Manager', 'US-UT-Ogden') + row(19300, 'Systems Engineer &amp; Analyst', 'US-UT-Hill Air Force Base') + row(19301, 'Program Analyst', 'US-VA-Arlington'))],
    [/pr=1/, () => text(row(19293, 'Sentinel ICBM Operations Program Manager', 'US-UT-Ogden'))],
  ]);
  const r = await fetchCareers(only('spa'), places, { fetchImpl, log: quiet, polite: fast });
  assert.deepEqual(r.titles.spa, ['Sentinel ICBM Operations Program Manager', 'Systems Engineer & Analyst']);
  assert.equal(r.jobs.spa[0].url, 'https://careers-spa.icims.com/jobs/19293/sentinel-icbm-operations-program-manager/job');
  assert.equal(r.counts.spa.seen, 3);
  const listCalls = fetchImpl.calls.filter((c) => c.url.includes('/jobs/search'));
  assert.equal(listCalls.length, 2, 'page 1 added no new job, so paging stopped');
  assert.ok(listCalls.every((c) => c.url.includes('searchLocation=-12828-')), 'limited to Utah');
});
