import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderGuide, guideSourceLinks, guideSections, renderTraining } from '../scripts/build.mjs';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const template = await read('templates/guide.html');
const sheet = await read('data/GUIDE-SOURCES.md');
const html = renderGuide(site, template);
const interviews = html.match(/<section id="interviews"[\s\S]*?<\/section>/)?.[0] || '';
const prefs = html.match(/<section id="preferences"[\s\S]*?<\/section>/)?.[0] || '';
const paths = JSON.parse(await read('data/paths.json')).paths;
const resources = JSON.parse(await read('data/resources.json')).resources;
const training = JSON.parse(await read('data/training.json'));
const freshness = JSON.parse(await read('data/freshness.json'));
const OPM = 'https://www.opm.gov/policy-data-oversight/assessment-and-selection/other-assessment-methods/structured-interviews/';
const VAE = 'https://www.va.gov/careers-employment/vocational-rehabilitation/eligibility/';

test('guide: a "Job interviews" section before "Getting on base for an interview"', () => {
  assert.ok(interviews, 'section missing');
  assert.equal(guideSections(template).interviews, 'Job interviews');
  assert.ok(html.indexOf('<section id="interviews"') < html.indexOf('<section id="getting-on-base"'));
  assert.deepEqual([...interviews.matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1]), ['Federal jobs: structured and panel interviews', 'Contractor jobs', 'Practice for free']);
  assert.match(html, /<li><a href="#interviews">Job interviews<\/a><\/li>\s*<li><a href="#getting-on-base">/);
});

test('interviews: OPM structured and panel interviews, behavioral and situational questions, SAR', () => {
  assert.match(interviews, /same set of questions/);
  assert.match(interviews, /scored by a panel/);
  assert.match(interviews, /<strong>Behavioral<\/strong>[\s\S]*<strong>Situational<\/strong>/);
  assert.match(interviews, /SAR technique/);
  assert.ok(interviews.includes(`href="${OPM}"`));
  assert.ok(interviews.includes('href="../?tab=resume"'));
});

test('guide: VR&E under Veterans and military spouses, with the VA rules', () => {
  assert.match(prefs, /<h2 id="h-preferences">Veterans and military spouses<\/h2>/);
  assert.match(prefs, /<h3>Veterans with a service-connected disability: VR&amp;E<\/h3>/);
  assert.match(prefs, /VA disability rating of at least 10%/);
  assert.match(prefs, /didn't receive a dishonorable discharge/);
  assert.match(prefs, /on or after January 1, 2013, there's no time limit/);
  assert.match(prefs, /pre-discharge rating of 20% or more/);
  assert.ok(prefs.includes(`href="${VAE}"`));
  assert.ok(prefs.includes('href="../get-trained/#funding"'));
});

test('every new guide link is recorded in GUIDE-SOURCES.md', () => {
  for (const { url } of guideSourceLinks(interviews + prefs)) {
    assert.match(new URL(url).hostname, /\.(gov|mil)$|^hillfss\.com$/, url);
    assert.ok(sheet.includes(url), `missing from GUIDE-SOURCES.md: ${url}`);
  }
  assert.match(sheet, /## 4a\. Job interviews/);
  assert.match(sheet, /### 5a\. VA Veteran Readiness and Employment/);
});

test('VR&E: a Resume Resources card (veterans) and a Paying for training card', () => {
  const r = resources.find((x) => x.id === 'va-vre');
  assert.equal(r.kind, 'veterans');
  assert.equal(r.cost, 'free');
  assert.match(r.who, /10% or more/);
  const t = training.training.find((x) => x.id === 'va-vre');
  assert.equal(t.section, 'funding');
  assert.match(t.note, /10% or more/);
  const page = renderTraining(site, '{{sections}}', training);
  assert.match(page.match(/<section id="funding"[\s\S]*?<\/section>/)[0], /VA Veteran Readiness and Employment/);
});

test('Start here: veterans and disability pages link VR&E; veteran, spouse, trades and student pages link interviews', () => {
  const refs = Object.fromEntries(paths.filter((p) => p.items).map((p) => [p.id, p.items.map((i) => i.ref)]));
  for (const id of ['veteran', 'disability']) assert.ok(refs[id].includes('resource:va-vre'), id);
  for (const id of ['veteran', 'spouse', 'trades', 'student']) assert.ok(refs[id].includes('guide:interviews'), id);
  assert.ok(!JSON.stringify(paths).includes('ticket'), 'Ticket to Work was left out on purpose');
});

test('the weekly freshness check watches both new sources', () => {
  const urls = freshness.watch.map((w) => w.url);
  assert.ok(urls.includes(VAE));
  assert.ok(urls.includes(OPM));
});

test('AFSC interviewing tips: competency-based interviews, and interview training for Hill employees', async () => {
  const AFSC = 'https://www.afsc.af.mil/Portals/24/documents/AFSC%20Wage%20Grade%20Career%20Path/Shared%20Documents/7%20-%20Interview/Interview%20Tips.pdf';
  assert.match(interviews, /<strong>competency based<\/strong>/);
  assert.match(interviews, /Already work at Hill\? Employees can get interview training through Hill's Education and Training Office/);
  assert.ok(interviews.includes(`href="${AFSC}"`));
  const moves = await read('templates/career-moves.html');
  assert.match(moves, /<strong>Interview training:<\/strong> Hill employees can get it through the Education and Training Office/);
  assert.match(moves, /href="\.\.\/how-hiring-works\/#interviews"/);
  assert.ok(sheet.includes(AFSC));
  const skip = JSON.parse(await read('data/link-check.json')).skipDomains.map((d) => d.domain);
  assert.ok(skip.includes('afsc.af.mil'));
});
