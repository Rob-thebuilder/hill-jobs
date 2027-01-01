// Site-wide search: training, resume help, programs, events and guide sections found by the same search box.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import {
  renderBase, renderDirectory, renderOpenings, renderFutureJobs, renderCleared, renderCareerMoves, renderTraining, renderGuide, renderAbout, renderEventsPanel, renderJobFairsPage, renderVolunteerPage, renderResourcesPanel,
  pageEntries, volunteerItems, validateSitePages, renderJobType, renderBuilding, renderNewsPage, searchPagesData,
} from '../scripts/build.mjs';

const Search = createRequire(import.meta.url)('../assets/search.js');
const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const json = async (rel) => JSON.parse(await read(rel));

const data = await json('data/employers.json');
const site = await json('data/site.json');
const synonyms = await json('data/synonyms.json');
const sitePages = await json('data/site-pages.json');
const training = (await json('data/training.json')).training;
const resources = (await json('data/resources.json')).resources;
const programs = (await json('data/programs.json')).programs;
const eventsFile = await json('data/events.json');
const extras = { resources, programs, annual: eventsFile.annual, events: [], eventsChecked: '', volunteer: volunteerItems(await json('data/volunteer.json'), programs) };
const jobTypes = await json('data/job-types.json');
const pages = pageEntries(sitePages.pages, { ...extras, jobTypes, employers: data.employers }, training);
extras.pages = pages;

const index = Search.createIndex(pages.map((p) => ({ id: p.id, name: p.title, description: p.text || '', roles: p.keywords, titles: [], last: p.last })), synonyms);
const renderHomeTemplate = await read('templates/base.html');
const renderDirTemplate = await read('templates/employers.html');
const top = (q, n = 5) => Search.rank(index, q, n).ids;

test('site-pages.json is valid, and bad entries are caught', () => {
  assert.deepEqual(validateSitePages(sitePages), []);
  const bad = { pages: [
    { id: 'x', title: 'X', kind: 'K', path: 'https://evil.example/', keywords: ['a'] },
    { id: 'x', title: 'Y', kind: 'K', path: '?tab=resume', keywords: ['Upper'] },
  ] };
  const errors = validateSitePages(bad).join('\n');
  assert.match(errors, /path must be a site page/);
  assert.match(errors, /duplicate id/);
  assert.match(errors, /must be lowercase/);
});

test('every training school, resource, program and yearly event is searchable', () => {
  const ids = new Set(pages.map((p) => p.id));
  for (const t of training) assert.ok(ids.has(`t-${t.id}`), t.id);
  for (const r of resources) assert.ok(ids.has(`r-${r.id}`), r.id);
  for (const p of programs) assert.ok(ids.has(`p-${p.id}`), p.id);
  for (const a of eventsFile.annual) assert.ok(ids.has(`an-${a.id}`), a.id);
  assert.equal(ids.size, pages.length, 'ids are unique');
});

test('every on-site link points at an anchor that exists on that page', async () => {
  const html = {
    '': renderBase('hill', data.bases.hill, data.employers, site, await read('templates/base.html'), null, synonyms, null, extras)
      + renderResourcesPanel(resources) + renderEventsPanel([], eventsFile.annual, ''),
    'get-trained/': renderTraining(site, await read('templates/training.html'), { checked: '2026-11', training }),
    'how-hiring-works/': renderGuide(site, await read('templates/guide.html')),
    'about/': renderAbout(site, await read('templates/about.html'), data.employers.length),
    'employers/': renderDirectory('hill', data.bases.hill, data.employers, site, await read('templates/employers.html')),
    'openings/': renderOpenings({}, data.employers, jobTypes, data.bases.hill, site, await read('templates/openings.html'), '2026-11-30'),
    'future-jobs/': renderFutureJobs({}, data.employers, data.bases.hill, site, await read('templates/future-jobs.html'), '2026-11-30'),
    'cleared/': renderCleared({}, data.employers, jobTypes, data.bases.hill, site, await read('templates/cleared.html'), '2026-11-30'),
    'career-moves/': renderCareerMoves(site, await read('templates/career-moves.html')),
    'news/': renderNewsPage(site, await read('templates/news.html'), JSON.parse(await read('data/news.json'))),
    'building/': renderBuilding(site, await read('templates/building.html'), JSON.parse(await read('data/construction.json')), data.employers),
    'job-fairs/': renderJobFairsPage(site, await read('templates/job-fairs.html'), [], eventsFile.annual, ''),
    'volunteer/': renderVolunteerPage(site, await read('templates/volunteer.html'), JSON.parse(await read('data/volunteer.json')), JSON.parse(await read('data/programs.json')).programs),
  };
  for (const t of jobTypes.types) html[`jobs/${t.id}/`] = renderJobType(t, jobTypes, data.bases.hill, data.employers, site, await read('templates/job-type.html'));
  for (const p of pages.filter((x) => x.path)) {
    const m = p.path.match(/^((?:[a-z-]+\/){0,2})(?:\?tab=[a-z]+)?(?:#(.+))?$/);
    assert.ok(m, `${p.id}: odd path ${p.path}`);
    const page = html[m[1]];
    assert.ok(page !== undefined, `${p.id}: unknown page ${m[1]}`);
    if (m[2]) assert.ok(page.includes(`id="${decodeURIComponent(m[2])}"`), `${p.id}: #${m[2]} not found on /${m[1]}`);
  }
});

test('outside links are https and open in a new tab; on-site links stay on site', () => {
  for (const p of pages) {
    if (p.url) assert.match(p.url, /^https:\/\//, p.id);
    else assert.ok(!/^[a-z]+:/i.test(p.path), p.id);
  }
});

test('searches that find no employer still lead somewhere useful', () => {
  const expect = {
    welder: 't-davis-welding',
    hvac: 't-davis-hvacr',
    plumber: 't-davis-plumbing-apprenticeship',
    apprentice: 's-get-trained-apprenticeships',
    resume: 's-resume-help',
    'cover letter': 'r-davis-tech-career',
    'job fair': 's-events',
    skillbridge: 'p-dod-skillbridge',
    'real id': 's-guide-base',
    recruiter: 's-about-recruiters',
    gs: 's-guide-pay',
    'resume builder': 's-resume-builders',
    'resume template': 's-resume-builders',
  };
  for (const [q, id] of Object.entries(expect)) assert.ok(top(q).includes(id), `"${q}" should show ${id}; got ${top(q).join(', ')}`);
});

test('the best page ranks first', () => {
  assert.equal(top('clearance')[0], 's-guide-clearances');
  assert.equal(top('pay')[0], 's-guide-pay');
  assert.equal(top('veteran')[0], 's-guide-preferences');
  assert.equal(top('resume')[0], 's-resume-help');
  assert.equal(Search.rank(index, 'apprentice', 5).ids.length, 5, 'limited to 5');
  assert.ok(Search.rank(index, 'apprentice', 5).total > 5, 'total counts the rest');
});

test('volunteer searches: the page first for general words, the right card first for specific ones', () => {
  for (const q of ['volunteer', 'volunteering', 'volunteers', 'volunteer opportunities', 'volunteer near me', 'community service', 'give back', 'service hours', 'volunter']) assert.equal(top(q)[0], 's-volunteer', q);
  assert.equal(top('red cross jobs')[0], 'v-red-cross-jobs');
  assert.equal(top('phlebotomy')[0], 'v-red-cross-jobs');
  assert.equal(top('blood drive')[0], 'v-red-cross-northern-utah');
  assert.equal(top('military families')[0], 'v-red-cross-military');
  assert.equal(top('americorps')[0], 'v-united-way-northern-utah');
  assert.equal(top('justserve')[0], 'v-justserve');
  assert.ok(top('red cross').slice(0, 4).every((id) => id === 's-volunteer' || id.startsWith('v-red-cross')), 'red cross: only Red Cross cards and the page');
  assert.ok(top('museum volunteer').includes('p-hill-museum-volunteer'));
  assert.ok(top('veteran volunteer').includes('s-volunteer'));
  // Networking groups (Dec 30, 2026): found by names and plain words ("meet people", "chamber of commerce"), while any "network" word still means IT jobs.
  assert.ok(top('meet people').slice(0, 3).includes('s-volunteer') || top('meet people').some((id) => id.startsWith('v-')), 'meet people → the page or a group');
  assert.ok(top('chamber of commerce').slice(0, 3).some((id) => ['v-toumac', 'v-women-in-business', 's-volunteer'].includes(id)), 'chamber of commerce → a chamber group');
  assert.equal(top('toumac')[0], 'v-toumac');
  assert.equal(top('women in business')[0], 'v-women-in-business');
  assert.ok(top('job search group').slice(0, 3).includes('v-job-search-groups-layton'));
  assert.ok(!top('networking').slice(0, 3).some((id) => id === 's-volunteer' || ['v-toumac', 'v-same-great-basin', 'v-women-in-business', 'v-job-search-groups-layton'].includes(id)), 'networking alone stays IT');
  assert.ok(!top('network engineer').some((id) => id === 's-volunteer' || id === 'v-same-great-basin'), 'network engineer stays IT');
  assert.equal(top('veteran')[0], 's-guide-preferences', 'veteran searches still lead with the guide');
  // Each card opens its own spot on the page.
  const card = pages.find((p) => p.id === 'v-red-cross-jobs');
  assert.equal(card.path, 'volunteer/#v-red-cross-jobs');
  assert.match(card.context, /^Paid · American Red Cross$/);
  assert.ok(!pages.some((p) => p.id === 'v-hill-museum'), 'the museum is found through its program entry, not twice');
});

test('site pages load from search-pages.json: the page points to it, and links resolve from the site root', () => {
  // The pages are not inlined: each page's search data carries only the file's address.
  const dataOf = (html) => JSON.parse(html.match(/id="search-data">([\s\S]*?)<\/script>/)[1]);
  const home = dataOf(renderBase('hill', data.bases.hill, data.employers, site, renderHomeTemplate, null, synonyms, null, { ...extras, pagesFile: 'search-pages.json?v=abc' }));
  assert.equal(home.pages, undefined);
  assert.equal(home.pagesUrl, './search-pages.json?v=abc');
  const dir = dataOf(renderDirectory('hill', data.bases.hill, data.employers, site, renderDirTemplate, null, synonyms, null, 'search-pages.json?v=abc'));
  assert.equal(dir.pages, undefined);
  assert.equal(dir.pagesUrl, '../search-pages.json?v=abc');

  // The file: internal pages keep a path from the site root; outside pages keep their url.
  const file = JSON.parse(searchPagesData(pages));
  assert.equal(file.pages.length, pages.length);
  assert.equal(file.pages.find((p) => p.id === 's-resume-help').path, '?tab=resume');
  assert.ok(/^https:/.test(file.pages.find((p) => p.id === 'p-dod-skillbridge').url));

  // search.js turns paths into links; the homepage marks its own ?tab= and # links to switch tabs in place.
  const root = 'https://workathill.com/';
  const onHome = Search.resolvePages(file.pages, root, true);
  const resume = onHome.find((p) => p.id === 's-resume-help');
  assert.equal(resume.url, 'https://workathill.com/?tab=resume');
  assert.equal(resume.here, true);
  assert.equal(onHome.find((p) => p.id === 's-get-trained').url, 'https://workathill.com/get-trained/#trades');
  assert.equal(onHome.find((p) => p.id === 's-get-trained').here, false);
  assert.equal(onHome.find((p) => p.id === 'p-dod-skillbridge').ext, true);
  const onDir = Search.resolvePages(file.pages, root, false);
  assert.equal(onDir.find((p) => p.id === 's-resume-help').url, 'https://workathill.com/?tab=resume');
  assert.ok(onDir.every((p) => !p.here));
});

test('free resume help always comes before paid resume writers', () => {
  const paid = new Set(resources.filter((r) => r.cost === 'paid').map((r) => `r-${r.id}`));
  for (const q of ['resume', 'federal resume', 'cover letter', 'linkedin']) {
    const ids = Search.rank(index, q).ids;
    const firstPaid = ids.findIndex((id) => paid.has(id));
    if (firstPaid >= 0) assert.ok(ids.slice(firstPaid).every((id) => paid.has(id)), `"${q}": ${ids.join(', ')}`);
  }
});

test('job-type pages are found by their name and by the roles they list', () => {
  assert.equal(top('machinist')[0], 'j-sheet-metal-machinist');
  assert.equal(top('painter')[0], 'j-painting-coatings');
  assert.ok(top('isso').includes('j-it-cybersecurity'));
  assert.ok(top('forklift').includes('j-logistics-supply'));
  assert.ok(top('aircraft mechanic').includes('j-aircraft-mechanic'));
  assert.deepEqual(top('boeing'), [], 'an employer name alone finds no page');
  for (const t of jobTypes.types) {
    const e = pages.find((p) => p.id === `j-${t.id}`);
    assert.ok(e && e.path === `jobs/${t.id}/` && e.kind === 'Job type', t.id);
  }
});
