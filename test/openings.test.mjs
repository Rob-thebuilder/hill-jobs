import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openingRows, openingId, renderOpenings, renderEmployerPage, renderJobType } from '../scripts/build.mjs';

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
  assert.match(html, /<option value="fire-police-security" data-signup-title="Get New Fire, Police &amp; Security Jobs Every Tuesday" data-signup-lead="[^"]+">Fire, Police &amp; Security \(1\)<\/option>/);
  assert.ok(!html.includes('value="environmental"'));
  assert.match(html, /<a href="\.\/">Openings<\/a>/);
});

test('openings shown from an earlier read say so, with that date; closing dates show', () => {
  const withClose = { ...jobs, 'air-force-civilian-hill': [{ ...jobs['air-force-civilian-hill'][0], closes: '2026-12-04' }, jobs['air-force-civilian-hill'][1]] };
  const html = renderOpenings(withClose, data.employers, jobTypes, hill, site, template, TODAY, '2026-11-01', { 'lockheed-martin': '2026-11-28', 'air-force-civilian-hill': TODAY });
  assert.match(html, /checked <time datetime="2026-11-30">Nov 30, 2026<\/time>\. 2 new this week\. Openings from Lockheed Martin are from <time datetime="2026-11-28">Nov 28, 2026<\/time>, the last time its site could be read\./);
  assert.match(html, /Closes <time datetime="2026-12-04">Dec 4<\/time>/);
  const fresh = renderOpenings(jobs, data.employers, jobTypes, hill, site, template, TODAY, '2026-11-01', { 'lockheed-martin': TODAY });
  assert.ok(!fresh.includes('the last time'), 'no note when every site was read today');
  assert.ok(!fresh.includes('Closes'), 'no close date, no label');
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

test('clearance words in a title are spotted; ordinary titles are not', async () => {
  const { mentionsClearance } = await import('../scripts/lib/jobs.mjs');
  for (const t of ['Stress Analyst - Clearance Required', 'Systems Engineer III (Senior) - Secret clearance', 'Cyber Analyst TS/SCI', 'Network Engineer - TS / SCI w/ Polygraph', 'Top Secret Software Engineer', 'Analyst (Full-Scope Poly)']) assert.ok(mentionsClearance(t), t);
  for (const t of ['Electronics mechanic', 'Secretary', 'Customer Experience Associate', 'Science Teacher', 'Scientist']) assert.ok(!mentionsClearance(t), t);
});

test('the Openings page tags and counts clearance titles, and the clearance page ranks employers by them', async () => {
  const withClear = { ...jobs, 'bae-systems': [{ title: 'Cybersecurity Analyst - TS/SCI', url: 'https://jobs.baesystems.com/global/en/job/1/x', posted: '2026-11-29' }],
    'lockheed-martin': [...jobs['lockheed-martin'], { title: 'Stress Analyst - Clearance Required', url: 'https://lockheedmartin.eightfold.ai/careers/job/2' }, { title: 'Systems Engineer III - Secret clearance', url: 'https://lockheedmartin.eightfold.ai/careers/job/3' }] };
  const o = renderOpenings(withClear, data.employers, jobTypes, hill, site, template, TODAY, '2026-11-01');
  assert.match(o, /Clearance In Title <span class="chip-n">3<\/span>/);
  assert.equal((o.match(/data-clearance="1"/g) || []).length, 3);
  assert.equal((o.match(/<span class="op-clear">Clearance in title<\/span>/g) || []).length, 3);
  const { renderCleared } = await import('../scripts/build.mjs');
  const programs = JSON.parse(await read('data/programs.json')).programs;
  const c = renderCleared(withClear, data.employers, jobTypes, hill, site, await read('templates/cleared.html'), TODAY, '2026-11-01', programs);
  assert.match(c, /3 openings near Hill AFB, Utah mention a clearance in the title, from 2 employers\./);
  assert.match(c, /href="\.\.\/openings\/\?clearance=1">See All 3 On The Openings Page/);
  // Most first (Lockheed 2), then BAE 1.
  assert.ok(c.indexOf('employer=lockheed-martin&amp;clearance=1') < c.indexOf('employer=bae-systems&amp;clearance=1'));
  assert.match(c, /href="https:\/\/www\.clearancejobs\.com\/jobs\/hill-afb-ut"/);
  assert.match(c, /href="\.\.\/how-hiring-works\/#clearances"/);
  assert.ok(!c.includes('{{'));
  const none = renderCleared({}, data.employers, jobTypes, hill, site, await read('templates/cleared.html'), TODAY, null, programs);
  assert.match(none, /No opening titles mention a clearance today/);
  assert.ok(!none.includes('op-list'));
});

test('a posting read for two employers shows once, under the more specific employer', () => {
  const employers = [
    { id: 'air-force-civilian-hill', name: 'Air Force civilian jobs at Hill', type: 'federal', base: 'hill', jobsUrl: 'https://x' },
    { id: '75th-force-support-squadron', name: '75th Force Support Squadron', type: 'federal', base: 'hill', jobsUrl: 'https://x' },
  ];
  const cy = { title: 'Child and youth program assistant', url: 'https://www.usajobs.gov/job/897496900', posted: '2026-12-21' };
  const jobs = {
    'air-force-civilian-hill': [cy, { title: 'Engineer', url: 'https://www.usajobs.gov/job/1', posted: '2026-12-20' }, { title: 'Nurse', url: 'https://www.usajobs.gov/job/2', posted: '2026-12-19' }],
    '75th-force-support-squadron': [cy],
  };
  const rows = openingRows(jobs, employers, { types: [] }, '2026-12-21');
  assert.equal(rows.length, 3);
  const r = rows.filter((x) => x.job.url === cy.url);
  assert.equal(r.length, 1);
  assert.equal(r[0].e.id, '75th-force-support-squadron');
  assert.equal(new Set(rows.map((x) => openingId(x.e, x.job))).size, rows.length, 'every row has its own id');
});
