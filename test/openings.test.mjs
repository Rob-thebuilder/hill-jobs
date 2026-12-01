import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openingRows, renderOpenings, renderEmployerPage, renderJobType } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const data = JSON.parse(await read('data/employers.json'));
const site = JSON.parse(await read('data/site.json'));
const jobTypes = JSON.parse(await read('data/job-types.json'));
const template = await read('templates/openings.html');
const hill = data.bases.hill;
const TODAY = '2026-11-30';

const jobs = {
  'air-force-civilian-hill': [
    { title: 'Electronics mechanic', url: 'https://www.usajobs.gov/job/857441800', posted: '2026-11-28', pay: { min: 30.63, max: 35.74, per: 'hour' } },
    { title: 'Firefighter', url: 'https://www.usajobs.gov/job/1', posted: '2026-10-01', pay: { min: 52000, max: 67000, per: 'year' } },
  ],
  'lockheed-martin': [
    { title: 'Structures/sheet metal technician (F-35) <script>', firstSeen: '2026-11-29' },
    { title: 'Systems Engineer', url: 'https://lockheedmartin.eightfold.ai/careers/job/1', firstSeen: '2026-11-01' },
  ],
};

test('openings sort by date (newest first, undated last), then employer A–Z, then title', () => {
  const rows = openingRows(jobs, data.employers, jobTypes, TODAY, '2026-11-01');
  assert.deepEqual(rows.map((r) => r.job.title), [
    'Structures/sheet metal technician (F-35) <script>', // first listed Nov 29, after the history began
    'Electronics mechanic', // posted Nov 28
    'Firefighter', // posted Oct 1
    'Systems Engineer', // seen on the day the history began: no date
  ]);
  assert.deepEqual(rows.map((r) => r.isNew), [true, true, false, false]);
  assert.ok(rows[1].types.includes('avionics-electronics'));
  assert.ok(rows[2].types.includes('fire-police-security'));
});

test('the Openings page links each title to its posting, escapes text, and falls back to the job board', () => {
  const html = renderOpenings(jobs, data.employers, jobTypes, hill, site, template, TODAY, '2026-11-01');
  assert.match(html, /<h1>Job openings near Hill AFB<\/h1>/);
  assert.match(html, /4 openings from 2 employers, checked <time datetime="2026-11-30">Nov 30, 2026<\/time>\. 2 new this week\./);
  assert.match(html, /href="https:\/\/www\.usajobs\.gov\/job\/857441800" target="_blank" rel="noopener" data-employer="air-force-civilian-hill" data-link="posting">Electronics mechanic/);
  assert.match(html, /\$30\.63–\$35\.74 an hour/);
  assert.match(html, /Posted <time datetime="2026-11-28">Nov 28<\/time>/);
  assert.match(html, /First listed <time datetime="2026-11-29">Nov 29<\/time>/);
  assert.ok(!html.includes('<script>,') && !html.includes('(F-35) <script>'), 'titles are escaped');
  // No posting link: the title opens the employer's own job board, and says so.
  const lm = data.employers.find((e) => e.id === 'lockheed-martin');
  assert.ok(html.includes(`href="${lm.jobsUrl.replace(/&/g, '&amp;')}" target="_blank" rel="noopener" data-employer="lockheed-martin" data-link="jobs"`));
  assert.match(html, /Search their job board/);
  // Only job types with openings are in the menu, with counts.
  assert.match(html, /<option value="fire-police-security">Fire, police &amp; security \(1\)<\/option>/);
  assert.ok(!html.includes('value="environmental"'));
  assert.match(html, /<a href="\.\/">Openings<\/a>/);
});

test('with no openings, the page still builds and points to the Employer Directory', () => {
  const html = renderOpenings({}, data.employers, jobTypes, hill, site, template, TODAY);
  assert.match(html, /Openings couldn’t be read today/);
  assert.ok(!html.includes('id="olist"'));
  assert.ok(!html.includes('{{'), 'every placeholder is filled');
});

test('employer pages link live titles to postings, with New and pay, and link to all openings', async () => {
  const e = data.employers.find((x) => x.id === 'air-force-civilian-hill');
  const many = { [e.id]: Array.from({ length: 22 }, (_, i) => ({ title: `Job ${i}`, url: `https://www.usajobs.gov/job/${i}`, posted: i === 0 ? '2026-11-29' : '2026-09-01', pay: i === 0 ? { min: 20, max: 25, per: 'hour' } : undefined })) };
  const html = renderEmployerPage(e, hill, data.employers, site, await read('templates/employer.html'), null, null, TODAY, jobTypes, many, '2026-11-01');
  assert.match(html, /<li><a href="https:\/\/www\.usajobs\.gov\/job\/0" target="_blank" rel="noopener" data-employer="air-force-civilian-hill" data-link="posting">Job 0<span class="sr-only"> \(opens in new tab\)<\/span><\/a> <span class="op-new">New<\/span> <span class="op-pay">\$20\.00–\$25\.00 an hour<\/span><\/li>/);
  assert.match(html, /Plus 2 more\. <a href="\.\.\/\.\.\/openings\/\?employer=air-force-civilian-hill">See all 22 with filters →<\/a>/);
});

test('job-type pages link matching openings, show the pay posted on them, and link to the filtered Openings page', async () => {
  const t = jobTypes.types.find((x) => x.id === 'avionics-electronics');
  const html = renderJobType(t, jobTypes, hill, data.employers, site, await read('templates/job-type.html'), null, null, TODAY, jobs);
  assert.match(html, /<a href="https:\/\/www\.usajobs\.gov\/job\/857441800"[^>]*>Electronics mechanic/);
  assert.match(html, /Pay posted on 1 of these openings: <strong>\$30\.63–\$35\.74 an hour<\/strong>/);
  assert.match(html, /<a href="\.\.\/\.\.\/openings\/\?type=avionics-electronics">See all 1 →<\/a>/);
});
