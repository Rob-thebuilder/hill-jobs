// Posted pay: only a range the posting states, for a job here, with a clear unit. Wording copied from live postings, 2026-12-17.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { payFromText, payFromPage, postingRequest, addPostedPay, toText, PAY_VERSION } from '../scripts/lib/pay.mjs';
import { payLabel, payTop, typicalPay } from '../scripts/lib/jobs.mjs';
import { renderOpenings, renderJobType } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const places = JSON.parse(await read('data/locations.json'));
const pay = (html) => payFromText(html, places);
const year = (min, max, more = {}) => ({ min, max, per: 'year', ...more });
const hour = (min, max) => ({ min, max, per: 'hour' });

test('reads the range each employer states, in its own wording', () => {
  const cases = [
    ['Northrop Grumman', '<p>#MPR</p><p></p>Primary Level Salary Range: $81,400.00 - $122,000.00<p></p>The above salary range represents a general guideline;', year(81400, 122000)],
    ['Booz Allen', 'The projected compensation range for this position is $61,900.00 to $141,000.00 (annualized USD). The estimate displayed', year(61900, 141000)],
    ['Leidos', '<p>Target pay for this position is around $75,000</p><p>Pay Range:</p><p>Pay Range $48,100.00 - $86,950.00</p><p>The Leidos pay range for this job level is a general guideline', year(48100, 86950)],
    ['BAE Systems (escaped twice)', '&lt;b&gt;Pay Information&lt;/b&gt;&lt;br&gt;Full-Time Salary Range: $88189 - $149922&lt;br&gt;Please note', year(88189, 149922)],
    ['Boeing', 'Summary pay range: $91,800 - $124,200', year(91800, 124200)],
    ['Draper', 'Job Location - State: Utah Job Location - Postal Code: 84015 The US base salary range for this full-time position is $95,000.00 - $237,500.00 Our salary ranges', year(95000, 237500)],
    ['CACI', 'The proposed salary range for this position is: $90,300-$189,600 CACI is an Equal Opportunity Employer', year(90300, 189600)],
    ['KIHOMAC hourly', 'Salary:&nbsp; The projected salary range for this position is $30-$38 per hour plus Travel Pay', hour(30, 38)],
    ['KIHOMAC /hour', 'The projected salary range for this position is $20 - $25/hour. This is not a guarantee', hour(20, 25)],
    ['KIHOMAC /hr, stray space', 'The projected salary range for this position is $25-$ 30/hr. This is not', hour(25, 30)],
    ['KIHOMAC one dollar sign', 'Salary:&nbsp; $90,000 - 115,000 Salary rates for this position are competitive', year(90000, 115000)],
    ['Northrop Grumman hourly, no unit', '#campusjobs</p><p></p>Primary Level Salary Range: $18.50 - $33.50<p></p>The above', hour(18.5, 33.5)],
    ['thousands', 'Pay range: $86K – $120K', year(86000, 120000)],
  ];
  for (const [who, html, want] of cases) assert.deepEqual(pay(html), want, who);
});

test('two job levels become one span that says so', () => {
  const p = pay('Primary Level Salary Range: $44,400.00 - $74,000.00<p></p>Secondary Level Salary Range: $52,700.00 - $87,900.00<p></p>The above');
  assert.deepEqual(p, year(44400, 87900, { levels: 2 }));
  assert.equal(payLabel(p), '$44,400–$87,900 a year, across 2 levels');
});

test('a benefit named in the sentence before the pay doesn\'t hide it', () => {
  const ng = '<p>This role may offer a competitive relocation assistance package. </p>Primary Level Salary Range: $65,800.00 - $98,800.00<p></p>Secondary Level Salary Range: $79,300.00 - $118,900.00<p></p>The above salary';
  assert.deepEqual(pay(ng), year(65800, 118900, { levels: 2 }));
  assert.deepEqual(pay('Eligible for a bonus. The salary range is $88,189 to $149,922.'), year(88189, 149922));
});

test('a posting with a range for each city uses the local one, and never another state\'s', () => {
  const kbr = 'Basic Compensation:<p>$92,100.00-$112,600.00</p><p>This range is for the El Segundo, CA area only.</p><p>$88,100.00-$107,600.00 This range is for the King of Prussia, PA area only. $80,100.00-$97,800.00 This range is for the San Antonio, TX area only. $76,100.00-$93,000.00 This range is for the Clearfield, UT area only. The offered rate';
  assert.deepEqual(pay(kbr), year(76100, 93000));
  assert.equal(pay(kbr.replace(/\$76,100[\s\S]*/, '')), null, 'no Utah range: nothing shows');
  assert.equal(pay('The annual base salary range for this position in California, Massachusetts, Colorado and Hawaii is $104,900 - $194,700. Please note'), null);
  assert.equal(pay('For Colorado residents, the salary range is $80,000 - $100,000.'), null);
});

test('leaves out money that isn\'t this job\'s pay, and anything unclear', () => {
  for (const s of [
    'opportunities valued at $100 million or more',
    'Manage a budget of $50,000 - $90,000 for parts',
    'Pay is competitive. Sign-on bonus of $10,000 - $15,000',
    'Salary range: $4,000 - $5,000 per month',
    'Salary range: $25 - $30', // no unit
    'Pay range: $60,000 - $80,000. Pay range: $70,000 - $95,000', // two, and no levels to tell them apart
    'Tools worth $20,000 - $30,000',
    'Salary range: $10,000 - $400,000', // too wide to mean anything
    'Competitive salary',
    '', null,
  ]) assert.equal(pay(s), null, String(s));
});

test('a whole page: its JobPosting data comes first, and scripts are never read as text', () => {
  const ld = `<script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', description: 'Full-Time Salary Range: $60016 - $96026' })}</script>`;
  assert.deepEqual(payFromPage(`${ld}<p>Similar job. Salary Range: $10,500 - $12,000</p>`, places), year(60016, 96026));
  assert.deepEqual(payFromPage('<script>var x="Salary Range: $10,500 - $12,000"</script><p>Summary pay range: $91,800 - $124,200</p>', places), year(91800, 124200));
  assert.equal(toText('<p>A&nbsp;&ndash; B</p><p>C</p>'), 'A – B\nC');
});

const SRC = {
  ng: { type: 'eightfold', host: 'jobs.example.com', domain: 'ngc.com' },
  wd: { type: 'workday', host: 'x.wd1.myworkdayjobs.com', tenant: 'x', site: 'Ext' },
};

test('each posting is read from the employer\'s own site only', () => {
  assert.equal(postingRequest(SRC.ng, 'https://jobs.example.com/careers/job/123').url, 'https://jobs.example.com/api/pcsx/position_details?position_id=123&domain=ngc.com&hl=en');
  assert.equal(postingRequest(SRC.wd, 'https://x.wd1.myworkdayjobs.com/Ext/job/Hill-AFB-UT/A_R1').url, 'https://x.wd1.myworkdayjobs.com/wday/cxs/x/Ext/job/Hill-AFB-UT/A_R1');
  assert.equal(postingRequest(SRC.ng, 'https://elsewhere.com/careers/job/123'), null);
  assert.equal(postingRequest(SRC.ng, 'http://jobs.example.com/careers/job/123'), null);
  assert.equal(postingRequest({ type: 'workable', account: 'k' }, 'https://apply.workable.com/j/1'), null, 'already read with the job list');
});

/** A fake site: body(id) gives each posting's description, or a status number. */
function fakeSite(body) {
  const asked = [];
  const fetchImpl = async (url) => {
    if (url.endsWith('/robots.txt')) return new Response('', { status: 404 });
    const id = new URL(url).searchParams.get('position_id');
    asked.push(id);
    const b = body(id);
    return typeof b === 'number' ? new Response('', { status: b }) : Response.json({ data: { jobDescription: b } });
  };
  return { asked, fetchImpl };
}
const quiet = { log() {}, warn() {} };
const fast = { minGapMs: 0, sleep: async () => {} };
const job = (id, posted, more = {}) => ({ title: `Job ${id}`, url: `https://jobs.example.com/careers/job/${id}`, posted, ...more });
const run = (jobs, site, more = {}) => addPostedPay({ ng: jobs }, { sources: { ng: SRC.ng } }, places, { today: '2026-12-17', fetchImpl: site.fetchImpl, polite: fast, log: quiet, ...more });

test('postings are read once, newest first, then remembered; openings that already have pay are left alone', async () => {
  const site = fakeSite((id) => (id === '3' ? 'Competitive pay' : `Salary Range: $${id}0,000 - $${id}5,000`));
  const jobs = [job('3', '2026-12-01'), job('4', '2026-12-10'), job('5', '2026-12-16'), job('6', '2026-12-16', { pay: hour(30, 40) })];
  const first = await run(jobs, site);
  assert.deepEqual(site.asked, ['5', '4', '3']);
  assert.deepEqual(jobs.map((j) => j.pay), [undefined, year(40000, 45000), year(50000, 55000), hour(30, 40)]);
  assert.deepEqual([first.stats.read, first.stats.withPay, first.stats.waiting], [3, 2, 0]);

  const again = [job('3'), job('4'), job('7')];
  const second = await run(again, site, { cache: first.cache, today: '2026-12-18' });
  assert.deepEqual(site.asked.slice(3), ['7'], 'only the new one');
  assert.deepEqual(again[1].pay, year(40000, 45000));
  assert.equal(second.stats.remembered, 2);

  // Two weeks on, the posting without pay is looked at again; one with pay isn't yet.
  site.asked.length = 0;
  await run([job('3'), job('4')], site, { cache: second.cache, today: '2027-01-01' });
  assert.deepEqual(site.asked, ['3']);
  // Gone for 45 days: forgotten. A new reading rule: read everything again.
  assert.deepEqual(Object.keys((await run([], site, { cache: second.cache, today: '2027-03-01' })).cache.postings), []);
  site.asked.length = 0;
  await run([job('4')], site, { cache: { ...second.cache, version: PAY_VERSION + 1 } });
  assert.deepEqual(site.asked, ['4']);
});

test('a site that says "too many requests", or keeps failing, is left alone until the next build', async () => {
  const busy = fakeSite(() => 429);
  const jobs = ['1', '2', '3', '4', '5'].map((id) => job(id, '2026-12-10'));
  const r = await run(jobs, busy);
  assert.equal(busy.asked.length, 2, 'one long pause and one more try, then stop');
  assert.equal(r.stats.waiting, 5);
  assert.deepEqual(r.cache.postings, {}, 'a failed read is never remembered as "no pay"');
  const down = fakeSite(() => 500);
  const d = await run(jobs, down);
  assert.equal(down.asked.length, 3);
  assert.equal(d.stats.waiting, 5);
});

test('reading stops when the time budget is used up', async () => {
  let t = 0;
  const site = fakeSite(() => { t += 1000; return 'Salary Range: $50,000 - $60,000'; });
  const r = await run(Array.from({ length: 20 }, (_, i) => job(String(i + 1), '2026-12-10')), site, { budgetMs: 5000, polite: { ...fast, now: () => t } });
  assert.ok(r.stats.read >= 4 && r.stats.read <= 6, String(r.stats.read));
  assert.equal(r.stats.read + r.stats.waiting, 20);
});

test('hourly pay is compared at 2,080 hours a year, and the typical range ignores outliers', () => {
  assert.equal(payTop(hour(30, 38)), 79040);
  assert.equal(payTop(year(50000, 61000)), 61000);
  assert.equal(payTop(undefined), 0);
  const jobs = [[50, 60], [60, 80], [70, 90], [80, 100], [90, 400]].map(([a, b]) => ({ pay: year(a * 1000, b * 1000) }));
  assert.deepEqual(typicalPay(jobs), { year: { min: 70000, max: 90000, n: 5 } });
  assert.deepEqual(typicalPay(jobs.slice(1)), {}, 'too few to say');
});

test('Openings page: a pay menu with counts, only when some openings list pay', async () => {
  const data = JSON.parse(await read('data/employers.json'));
  const site = JSON.parse(await read('data/site.json'));
  const jobTypes = JSON.parse(await read('data/job-types.json'));
  const template = await read('templates/openings.html');
  const page = (jobs) => renderOpenings({ kihomac: jobs }, data.employers, jobTypes, data.bases.hill, site, template, '2026-12-17', '2026-12-01');
  const html = page([{ title: 'Machinist', pay: hour(25, 30) }, { title: 'Engineer', pay: year(90000, 100000) }, { title: 'Planner' }]);
  assert.match(html, /<option value="1">Pay listed \(2\)<\/option>/);
  assert.match(html, /<option value="60000">Reaches \$60,000 \(2\)<\/option>/); // $30 an hour is $62,400
  assert.match(html, /<option value="100000">Reaches \$100,000 \(1\)<\/option>/);
  assert.ok(!html.includes('value="125000"'), 'no empty choices');
  assert.equal((html.match(/ data-pay="/g) || []).length, 2);
  const none = page([{ title: 'Planner' }]);
  assert.ok(!none.includes('id="opay"') && !none.includes('{{'));

  const jt = jobTypes.types.find((t) => t.id === 'engineering');
  const eng = Array.from({ length: 5 }, (_, i) => ({ title: `Systems Engineer ${i}`, pay: year(80000 + i * 1000, 120000 + i * 1000) }));
  const jobPage = renderJobType(jt, jobTypes, data.bases.hill, data.employers, site, await read('templates/job-type.html'), null, null, '2026-12-17', { kihomac: eng });
  assert.match(jobPage, /In the middle: \$82,000–\$122,000 a year \(the median low and high ends\)\./);
});
