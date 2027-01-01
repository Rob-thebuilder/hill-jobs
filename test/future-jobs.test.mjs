import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderFutureJobs, renderFutureNews, renderOpenings, renderEmployerPage, futureCards } from '../scripts/build.mjs';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const data = JSON.parse(await read('data/employers.json'));
const site = JSON.parse(await read('data/site.json'));
const jobTypes = JSON.parse(await read('data/job-types.json'));
const hill = data.bases.hill;
const TODAY = '2026-12-31';
const STI = 'sti-strategic-technology-institute';
const future = {
  rmc: [
    { title: 'Radar Engineer <b>', url: 'https://jobs.workable.com/view/a', posted: '2026-12-16', pay: { min: 136700, max: 160900, per: 'year' }, future: 'award' },
    { title: 'Software Engineer', url: 'https://jobs.workable.com/view/b', posted: '2026-12-23', future: 'award' },
  ],
  [STI]: [{ title: 'Maintenance Machinist', url: 'https://www.sti-inc.com/jobs/#sti-jobs-1-8618', future: 'ahead' }],
  nobody: [{ title: 'Ghost', future: 'award' }],
};
const page = async (f, open = 0) => renderFutureJobs(f, data.employers, hill, site, await read('templates/future-jobs.html'), TODAY, open);

test('one card per employer and reason, newest posting first, undated last', () => {
  assert.deepEqual(futureCards(future, data.employers).map((c) => [c.id, c.jobs.map((j) => j.title)]), [
    ['f-rmc', ['Software Engineer', 'Radar Engineer <b>']],
    [`f-${STI}-ahead`, ['Maintenance Machinist']],
  ]);
});

test('the page says these are not open jobs, why, and links each posting', async () => {
  const html = await page(future, 780);
  assert.match(html, /These aren't open jobs yet\./);
  assert.match(html, /3 jobs posted ahead of time by 2 employers/);
  assert.match(html, /depends on a contract award/);
  assert.match(html, /already has this contract/);
  assert.match(html, /href="https:\/\/jobs\.workable\.com\/view\/b" target="_blank" rel="noopener"/);
  assert.ok(html.includes('Radar Engineer &lt;b&gt;') && !html.includes('Engineer <b>'), 'titles are escaped');
  assert.match(html, /\$136,700–\$160,900 a year/);
  assert.match(html, /<a class="tab" href="\.\.\/openings\/">Open Now <span class="tab-n">780<\/span><\/a><a class="tab" href="\.\/" aria-current="page">Future Jobs <span class="tab-n">3<\/span>/);
  assert.ok(!html.includes('Ghost') && !html.includes('{{'));
  assert.ok(!html.includes('op-new'), 'a future job is never marked New');
});

test('with none, the page still builds and points to open jobs; News leaves the list out', async () => {
  assert.match(await page({}), /No future jobs are listed today\. <a href="\.\.\/openings\/">/);
  assert.match(await page(undefined), /No future jobs/);
  assert.equal(renderFutureNews({}, data.employers), '');
  assert.match(renderFutureNews(future, data.employers), /href="\.\.\/future-jobs\/#f-rmc">Resource Management Concepts: 2 jobs<\/a>/);
});

test('Openings shows the tab but none of the jobs; the employer page has one line about them', async () => {
  const jobs = { rmc: [{ title: 'Radar Technical Advisor', url: 'https://jobs.workable.com/view/c', posted: '2026-11-05' }] };
  const o = renderOpenings(jobs, data.employers, jobTypes, hill, site, await read('templates/openings.html'), TODAY, null, null, null, future);
  assert.match(o, /href="\.\.\/future-jobs\/">Future Jobs <span class="tab-n">3</);
  assert.ok(!o.includes('Software Engineer') && !o.includes('Maintenance Machinist'));
  assert.match(o, /^1 opening|>1 opening</m);
  const rmc = data.employers.find((e) => e.id === 'rmc');
  const emp = async (f) => renderEmployerPage(rmc, hill, data.employers, site, await read('templates/employer.html'), null, { rmc: ['Radar Technical Advisor'] }, TODAY, jobTypes, jobs, null, TODAY, null, null, f);
  assert.match(await emp(future), /<strong>2 future jobs:<\/strong>.*future-jobs\/#f-rmc">See them on Future Jobs/);
  assert.ok(!(await emp({})).includes('emp-future'));
});
