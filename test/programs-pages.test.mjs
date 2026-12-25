import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  titleCase,
  validateMissions, missionEmployers, missionsFor, missionOpenings, missionPath, renderMission, renderProgramsForward,
  renderJobsIndex, renderEmployerPage, jobTypeOpenings, pageEntries,
} from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const data = JSON.parse(await read('data/employers.json'));
const site = JSON.parse(await read('data/site.json'));
const jobTypes = JSON.parse(await read('data/job-types.json'));
const missions = JSON.parse(await read('data/missions.json'));
const pTemplate = await read('templates/program.html');
const jTemplate = await read('templates/jobs.html');
const eTemplate = await read('templates/employer.html');
const hill = data.bases.hill;
const TODAY = '2026-12-02';
const STARTED = '2026-11-01';
const m = (id) => missions.missions.find((x) => x.id === id);
const ids = (id) => missionEmployers(m(id), data.employers).map((r) => r.e.id);

const jobs = {
  'northrop-grumman': [
    { title: 'Sentinel Field Technician', url: 'https://jobs.northropgrumman.com/careers/job/1', posted: '2026-11-30' },
    { title: 'Principal Systems Engineer - TS/SCI', url: 'https://jobs.northropgrumman.com/careers/job/2', posted: '2026-11-10' },
    { title: 'Buyer', firstSeen: '2026-11-05' },
  ],
  'lockheed-martin': [
    { title: 'LO Coatings Technician (F-35)', url: 'https://lockheedmartin.eightfold.ai/careers/job/9', firstSeen: '2026-12-01' },
    { title: 'Aircraft Mechanic F35 <script>', firstSeen: '2026-11-03' },
    { title: 'Secret Cleared Software Engineer', firstSeen: '2026-11-03' },
  ],
  'air-force-civilian-hill': [
    { title: 'Aircraft mechanic', url: 'https://www.usajobs.gov/job/1', posted: '2026-11-29', pay: { min: 30, max: 35, per: 'hour' } },
    { title: 'Minuteman III program manager', url: 'https://www.usajobs.gov/job/2', posted: '2026-11-20' },
  ],
};

test('missions.json is valid and every program lists at least 2 employers', () => {
  assert.deepEqual(validateMissions(missions, data.employers), []);
  for (const x of missions.missions) assert.ok(missionEmployers(x, data.employers).length >= 2, x.id);
});

test('validation catches bad ids, fields, patterns, dollar figures and unknown related programs', () => {
  const bad = { missions: [
    { id: 'Bad Id', name: 'A', short: 'A', intro: 'Worth $4 billion', match: ['('], exclude: [], titles: [], related: ['nope'], extra: 1 },
  ] };
  const errs = validateMissions(bad, data.employers).join('\n');
  for (const want of ['id must be', 'unknown field "extra"', 'not a valid regular expression', 'dollar figures', 'titles pattern', 'related "nope"']) assert.match(errs, new RegExp(want));
  assert.match(validateMissions({ missions: [{ ...m('a-10'), match: ['zzzqqq'], related: [] }] }, data.employers).join(), /fewer than 2 employers/);
});

test('employers are matched from their published description or roles, with no false positives', () => {
  assert.ok(ids('icbm-sentinel').includes('northrop-grumman'));
  assert.ok(ids('icbm-sentinel').includes('l3harris'), 'Minuteman III counts');
  assert.ok(ids('f-35').includes('rtx-pratt-whitney'), 'F135 is the F-35 engine');
  assert.ok(ids('f-35').includes('419th-fighter-wing'));
  assert.ok(ids('depot').includes('air-force-civilian-hill'));
  assert.ok(ids('networks-data-centers').includes('disa'));
  assert.ok(!ids('f-35').includes('northrop-grumman'));
  assert.ok(!ids('icbm-sentinel').includes('75th-force-support-squadron'));
  assert.ok(!ids('a-10').includes('lockheed-martin'));
  const lm = missionsFor(data.employers.find((e) => e.id === 'lockheed-martin'), missions).map((x) => x.id);
  assert.deepEqual(lm, ['f-35', 'f-16', 'depot']);
});

test('openings that name the program are picked by title, from any Hill employer, newest first', () => {
  const rows = missionOpenings(m('icbm-sentinel'), jobs, data.employers, jobTypes, TODAY, STARTED);
  assert.deepEqual(rows.map((r) => r.job.title), ['Sentinel Field Technician', 'Minuteman III program manager']);
  const f35 = missionOpenings(m('f-35'), jobs, data.employers, jobTypes, TODAY, STARTED).map((r) => r.job.title);
  assert.deepEqual(f35, ['LO Coatings Technician (F-35)', 'Aircraft Mechanic F35 <script>']);
});

test('each program page: one h1, canonical, cards A–Z with why they are listed, escaped openings, no placeholders', () => {
  for (const x of missions.missions) {
    const html = renderMission(x, missions, hill, data.employers, site, pTemplate, jobs, jobTypes, TODAY, STARTED);
    assert.equal((html.match(/<h1>/g) || []).length, 1, x.id);
    assert.ok(!/\{\{\w+\}\}/.test(html), `${x.id}: unfilled placeholder`);
    assert.ok(html.includes(`<link rel="canonical" href="https://workathill.com${missionPath(x)}">`), x.id);
    const cards = [...html.matchAll(/<a class="card-name" href="\.\.\/\.\.\/employers\/([a-z0-9-]+)\/">/g)].map((r) => r[1]);
    assert.deepEqual(cards, missionEmployers(x, data.employers).map((r) => r.e.id), `${x.id}: cards A–Z`);
    const desc = html.match(/<meta name="description" content="([^"]*)">/)[1];
    assert.ok(desc.length <= 160, `${x.id}: description ${desc.length}`);
    assert.ok(!html.includes('F35 <script>'), `${x.id}: unescaped title`);
    assert.ok(!/\$\s?\d/.test(html), `${x.id}: no dollar figures on program pages`);
    for (const a of html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) assert.match(a[0], /rel="noopener"/);
  }
  const f35 = renderMission(m('f-35'), missions, hill, data.employers, site, pTemplate, jobs, jobTypes, TODAY, STARTED);
  assert.match(f35, /<strong>2<\/strong> current openings near Hill name F-35 in the title/);
  assert.match(f35, /1 new this week/);
  assert.match(f35, /Aircraft Mechanic F35 &lt;script&gt;/);
  assert.match(f35, /href="\.\.\/\.\.\/openings\/\?employer=lockheed-martin">3 openings near Hill now<\/a> \(all their jobs/);
  const a10 = renderMission(m('a-10'), missions, hill, data.employers, site, pTemplate, jobs, jobTypes, TODAY, STARTED);
  assert.match(a10, /No current opening titles name A-10/);
});

test('/programs/ forwards to the program list on /jobs/, and is not indexed', () => {
  const html = renderProgramsForward(site);
  assert.match(html, /<meta http-equiv="refresh" content="0; url=\.\.\/jobs\/#programs">/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /<link rel="canonical" href="https:\/\/workathill\.com\/jobs\/">/);
  assert.match(html, /<a href="\.\.\/jobs\/#programs">/);
});

test('/jobs/ index shows live openings per type and links to programs', () => {
  const html = renderJobsIndex(jobTypes, hill, data.employers, site, jTemplate, jobs, TODAY, STARTED, missions);
  const coat = jobTypes.types.find((t) => t.id === 'painting-coatings');
  const n = jobTypeOpenings(coat, data.employers, jobs).length;
  assert.ok(n >= 1);
  assert.match(html, new RegExp(`${titleCase(coat.name).replace(/[&]/g, '&amp;').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}</a> <span class="jt-n">\\d+ employers · ${n} opening`));
  assert.match(html, /<section id="programs" aria-labelledby="jg-programs">/);
  // The program list carries the opening counts the old /programs/ index had.
  assert.match(html, /F-35 Lightning II<\/a> <span class="jt-n">\d+ employers · 2 openings name it, 1 new this week<\/span>/);
  for (const x of missions.missions) assert.ok(html.includes(`href="../programs/${x.id}/"`), x.id);
  // Without openings data it still renders, with employer counts only.
  const bare = renderJobsIndex(jobTypes, hill, data.employers, site, jTemplate);
  assert.ok(!/opening/.test(bare.match(/<main[\s\S]*<\/main>/)[0].replace(/Openings<\/a>/g, '')));
});

test('employer pages show the clearance share from titles and link their programs', () => {
  const lm = data.employers.find((e) => e.id === 'lockheed-martin');
  const html = renderEmployerPage(lm, hill, data.employers, site, eTemplate, null, null, TODAY, jobTypes, jobs, STARTED, null, missions);
  assert.match(html, /1 of 3 current openings mentions a security clearance in the title/);
  assert.match(html, /href="\.\.\/\.\.\/openings\/\?employer=lockheed-martin&amp;clearance=1">See it/);
  assert.match(html, /<p class="emp-browse-label" id="h-related">Related jobs<\/p><ul class="tags emp-cats" aria-labelledby="h-related">[^]*?<li><a href="\.\.\/\.\.\/programs\/f-35\/">F-35<span class="sr-only"> jobs<\/span><\/a>/);
  assert.equal((html.match(/class="emp-browse emp-related"/g) || []).length, 1, 'one Related jobs row, not three');
  assert.ok(!/emp-related[^]*?href="\.\.\/\.\.\/\?cat=/.test(html.slice(html.indexOf('emp-related'), html.indexOf('</ul>', html.indexOf('emp-related')))), 'no broad categories when job types or programs exist');
  assert.ok(!html.includes('Browse by job type') && !html.includes('>Job categories<'));
  // No clearance titles: nothing is said (titles alone can't show a job needs none).
  const af = data.employers.find((e) => e.id === 'air-force-civilian-hill');
  const afHtml = renderEmployerPage(af, hill, data.employers, site, eTemplate, null, null, TODAY, jobTypes, jobs, STARTED, null, missions);
  assert.ok(!/mention(s)? a security clearance/.test(afHtml));
});

test('site search finds program pages by name and by the roles that name them', () => {
  const pages = pageEntries([], { missions, employers: data.employers });
  const f35 = pages.find((p) => p.id === 'm-f-35');
  assert.equal(f35.path, 'programs/f-35/');
  assert.ok(f35.keywords.includes('F135 field service engineer'));
  assert.equal(pages.filter((p) => p.kind === 'Program').length, missions.missions.length);
});
