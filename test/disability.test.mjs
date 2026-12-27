import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderGuide, guideSourceLinks, guideSections, renderResourcesPanel, RESOURCE_KINDS } from '../scripts/build.mjs';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const template = await read('templates/guide.html');
const sheet = await read('data/GUIDE-SOURCES.md');
const html = renderGuide(site, template);
const section = html.match(/<section id="disability"[\s\S]*?<\/section>/)?.[0] || '';
const paths = JSON.parse(await read('data/paths.json')).paths;
const programs = JSON.parse(await read('data/programs.json')).programs;
const resources = JSON.parse(await read('data/resources.json')).resources;

test('guide: a "Job seekers who have a disability" section with federal, applying and Utah parts', () => {
  assert.ok(section, 'section missing');
  assert.equal(guideSections(template).disability, 'Job seekers who have a disability');
  assert.deepEqual([...section.matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1]), [
    'Federal hiring under Schedule A',
    'Asking for accommodations when you apply',
    'Free help in Utah',
  ]);
  assert.match(html, /<section id="disability"[^>]*>\s*<details class="guide-sec">\s*<summary class="guide-bar"><h2 id="h-disability">Job seekers who have a disability<\/h2>/);
});

test('guide: states the current rules accurately', () => {
  assert.match(section, /doesn't guarantee you a job/);
  assert.match(section, /doesn't need to describe your disability or your medical history/);
  assert.match(section, /Since September 21, 2026, they no longer have to/);
  assert.match(section, /rules against disability discrimination, and their duty to provide reasonable accommodations, haven't changed/);
  assert.match(section, /Expect a waitlist/);
  assert.match(section, /1-866-454-8397/);
  assert.match(section, /hp=disability/);
});

test('every source in the section is an official page recorded in GUIDE-SOURCES.md', () => {
  const links = guideSourceLinks(section);
  assert.ok(links.length >= 10, `${links.length} sources`);
  for (const { url } of links) {
    assert.match(new URL(url).hostname, /\.(gov|mil)$/, url);
    assert.ok(sheet.includes(url), `missing from GUIDE-SOURCES.md: ${url}`);
  }
});

test('Start here: a disability path whose items point at the new listings', () => {
  const p = paths.find((x) => x.id === 'disability');
  assert.ok(p);
  assert.equal(p.label, 'Have a disability');
  const refs = p.items.map((i) => i.ref);
  for (const r of ['guide:disability', 'program:usajobs-disability', 'resource:utah-vr', 'program:workforce-recruitment-program']) assert.ok(refs.includes(r), r);
});

test('listings: the USAJOBS search is the Hill disability hiring path, and Utah VR is a free disability service', () => {
  const u = new URL(programs.find((x) => x.id === 'usajobs-disability').url);
  assert.equal(u.hostname, 'www.usajobs.gov');
  assert.equal(u.searchParams.get('hp'), 'disability');
  assert.equal(u.searchParams.get('l'), 'Hill AFB, Utah');
  const vr = resources.find((x) => x.id === 'utah-vr');
  assert.equal(vr.cost, 'free');
  assert.equal(RESOURCE_KINDS[vr.kind], 'Disability services');
  assert.match(vr.description, /waitlist/);
  assert.match(renderResourcesPanel(resources), /aria-labelledby="r-utah-vr">\n<div class="card-top">[^\n]*Disability services/);
});
