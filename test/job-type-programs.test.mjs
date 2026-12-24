import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderJobType, jobTypePrograms, validateJobTypes } from '../scripts/build.mjs';
import { collectLinks } from '../scripts/check-links.mjs';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const data = JSON.parse(await read('data/employers.json'));
const jobTypes = JSON.parse(await read('data/job-types.json'));
const template = await read('templates/job-type.html');
const intern = jobTypes.types.find((t) => t.id === 'internships-entry');

test('the internships page explains the student programs at Hill, each linked to its own page', () => {
  const html = renderJobType(intern, jobTypes, data.bases.hill, data.employers, site, template);
  assert.match(html, /<h2 id="h-programs">Student Programs at Hill<\/h2>/);
  for (const name of ['PCIP', 'PALACE Acquire', 'SMART', 'Pathways', 'Workforce Recruitment Program']) assert.ok(intern.programs.some((p) => p.name.includes(name)), name);
  for (const p of intern.programs) assert.ok(html.includes(`href="${p.url.replace(/&/g, '&amp;')}" target="_blank" rel="noopener"`), p.name);
  assert.ok(html.indexOf('id="h-programs"') < html.indexOf('id="h-tips"'), 'before Good to know');
  assert.match(html, /Checked Dec 2026\./);
  assert.ok(!/\$/.test(JSON.stringify(intern.programs)), 'no dollar figures');
});

test('types without programs are unchanged, and bad programs are refused', () => {
  const other = jobTypes.types.find((t) => !t.programs);
  assert.ok(!renderJobType(other, jobTypes, data.bases.hill, data.employers, site, template).includes('h-programs'));
  assert.equal(jobTypePrograms({}), '');
  assert.deepEqual(validateJobTypes(jobTypes, data.employers), []);
  const bad = structuredClone(jobTypes);
  const t = bad.types.find((x) => x.id === 'internships-entry');
  t.programs[0].url = 'http://example.com';
  t.programs[1].what = 'Pays $5,000 a year';
  delete t.programsChecked;
  const errors = validateJobTypes(bad, data.employers);
  assert.ok(errors.some((e) => /programs\[0\]\.url/.test(e)));
  assert.ok(errors.some((e) => /programs\[1\] has a dollar figure/.test(e)));
  assert.ok(errors.some((e) => /programsChecked/.test(e)));
});

test('escapes program text, and the link check opens every program link', () => {
  const out = jobTypePrograms({ programsChecked: '2026-12', programs: [{ name: 'A <b>', what: 'x "y" & z', how: 'Apply.', label: 'Go', url: 'https://example.gov/?a=1&b=2' }] });
  assert.ok(out.includes('A &lt;b&gt;') && out.includes('x &quot;y&quot; &amp; z') && out.includes('href="https://example.gov/?a=1&amp;b=2"'));
  const links = collectLinks({ jobTypes: jobTypes.types });
  for (const p of intern.programs) assert.ok(links.some((l) => l.field === 'job-type program' && l.url === p.url), p.url);
});
