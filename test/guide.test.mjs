import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderGuide, guideSourceLinks, renderBase, renderResourcesPanel } from '../scripts/build.mjs';
import { collectLinks } from '../scripts/check-links.mjs';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const template = await read('templates/guide.html');
const html = renderGuide(site, template);
const sourcesSheet = await read('data/GUIDE-SOURCES.md');

test('the guide has one h1, the seven sections, each a bar that opens', () => {
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  const sections = ['federal-or-contractor', 'applying', 'pay', 'clearances', 'getting-on-base', 'preferences', 'disability'];
  for (const id of sections) {
    assert.match(html, new RegExp(`<section id="${id}"`), id);
    assert.match(html, new RegExp(`<section id="${id}" aria-labelledby="[^"]+">\\s*<details class="guide-sec">`), `bar for ${id}`);
  }
  assert.ok(!/\{\{\w+\}\}/.test(html), 'no leftover placeholders');
  assert.match(html, /<link rel="canonical" href="https:\/\/workathill\.com\/how-hiring-works\/">/);
});

test('every source link is an official .gov or .mil page over https', () => {
  const links = guideSourceLinks(template);
  assert.ok(links.length >= 12, `expected the guide to cite many sources, found ${links.length}`);
  for (const { url } of links) {
    const u = new URL(url);
    assert.equal(u.protocol, 'https:', url);
    // hillfss.com is the 75th Force Support Squadron's official site (linked from hill.af.mil).
    assert.match(u.hostname, /\.(gov|mil)$|^hillfss\.com$/, `not an official source: ${url}`);
  }
});

test('every external link opens safely in a new tab and says so', () => {
  const external = [...html.matchAll(/<a [^>]*href="https?:[^"]*"[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0]);
  assert.ok(external.length >= 12);
  for (const a of external) {
    assert.match(a, /target="_blank" rel="noopener"/, a);
    assert.match(a, /opens in new tab/, a);
  }
});

test('every source on the page is recorded in data/GUIDE-SOURCES.md', () => {
  for (const { url } of guideSourceLinks(template)) assert.ok(sourcesSheet.includes(url), `missing from GUIDE-SOURCES.md: ${url}`);
});

test('the main page links to the guide from the hero, the footer and the Resume help tab', async () => {
  const data = JSON.parse(await read('data/employers.json'));
  const base = await read('templates/base.html');
  const page = renderBase('hill', data.bases.hill, data.employers, site, base, null, null, null, { resources: [] });
  assert.match(page, /<a class="guide-link" href="\.\/how-hiring-works\/">New to Hill hiring\?/);
  assert.match(page, /<nav class="foot-nav" aria-label="Site">[\s\S]*href="\.\/how-hiring-works\/">How hiring at Hill works<\/a>/);
  assert.match(renderResourcesPanel([]), /href="\.\/how-hiring-works\/">how hiring at Hill works<\/a>/);
});

test('the weekly link check includes the guide sources', () => {
  const links = collectLinks({ guide: guideSourceLinks(template) });
  assert.equal(links.length, guideSourceLinks(template).length);
  assert.ok(links.every((l) => l.field === 'guide source'));
});

test('the step-by-step section quotes Hill announcements and OPM, and leaves out what it could not source', () => {
  const start = html.indexOf('<section id="applying"');
  const section = html.slice(start, html.indexOf('<section', start + 1));
  assert.equal((section.match(/<li><strong>/g) || []).length, 6, 'six steps');
  for (const url of ['https://www.usajobs.gov/job/885616700', 'https://www.usajobs.gov/job/896535700', 'what-does-area-of-consideration-mean', 'why-have-i-not-heard-anything-back']) assert.ok(section.includes(url), url);
  assert.match(section, /two pages/);
  assert.match(section, /15–30 days after the announcement closes/);
  assert.ok(!/essay|80 days|101 days|self-assessment/i.test(section), 'unsourced items stay out');
  for (const no of ['essay questions', 'Self-assessment', 'time to hire', 'Firefighter certifications']) assert.match(sourcesSheet, new RegExp(no, 'i'), `${no} is recorded as left out`);
});


test('veterans section: SkillBridge limits by rank, how preference is applied, and the retiree rule', async () => {
  const prefs = template.slice(template.indexOf('id="preferences"'), template.indexOf('id="disability"'));
  for (const days of [120, 90, 60]) assert.match(prefs, new RegExp(`up to ${days} days`));
  assert.match(prefs, /Category rating:<\/strong> no points are added/);
  assert.match(prefs, /5 or 10 points are added to a passing score/);
  assert.match(prefs, /first 180 days after you retire/);
  assert.ok(prefs.indexOf('get selected') < prefs.indexOf('Apply online through the Air Force'), 'an employer picks you before you apply');
  assert.match(prefs, /don't apply to nonappropriated fund jobs/);
  assert.match(prefs, /Military Spouse Preference/);
  assert.match(prefs, /marked with the defense industrial base \(DIB\) icon/);
  assert.match(prefs, /veterans' preference doesn't apply to those hires/);
  const paths = await readFile(new URL('../data/paths.json', import.meta.url), 'utf8');
  assert.match(paths, /dod-skillbridge", "note": "[^"]*depends on your rank/);
});

test('guide: the VA disability rating section exists, links to the preferences section, and the veteran Start page points to it', async () => {
  assert.match(template, /<section id="va-rating" aria-labelledby="h-va-rating">/);
  const sec = template.slice(template.indexOf('id="va-rating"'), template.indexOf('id="disability"'));
  assert.ok(sec.includes('href="#preferences"'));
  assert.ok(sec.includes('https://www.va.gov/get-help-from-accredited-representative/find-rep/'));
  assert.ok(!/\$\d/.test(sec), 'no dollar figures');
  const paths = JSON.parse(await read('data/paths.json'));
  assert.ok(paths.paths.find((p) => p.id === 'veteran').items.some((it) => it.ref === 'guide:va-rating'));
});
