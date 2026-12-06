import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderGuide, guideSourceLinks, guideSections } from '../scripts/build.mjs';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const template = await read('templates/guide.html');
const sheet = await read('data/GUIDE-SOURCES.md');
const html = renderGuide(site, template);
const section = html.match(/<section id="after-offer"[\s\S]*?<\/section>/)?.[0] || '';

test('guide: "After the offer" sits between getting on base and getting to work', () => {
  assert.ok(section, 'section missing');
  assert.equal(guideSections(template)['after-offer'], 'After the offer');
  const at = (id) => html.indexOf(`<section id="${id}"`);
  assert.ok(at('getting-on-base') < at('after-offer') && at('after-offer') < at('commute'));
  assert.deepEqual([...section.matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1]), [
    'Federal jobs: a tentative offer, then a firm offer',
    'Before you accept: what you can ask for (GS jobs)',
    'Your first year or two',
    'Federal benefits: the basics for comparing offers',
    'Contractor jobs',
  ]);
});

test('offers: tentative is not official; do not quit or move before the firm offer', () => {
  assert.match(section, /It is <strong>not<\/strong> an official job offer: don't quit your current job or move until you get the <strong>firm \(official\) offer<\/strong>/);
  assert.match(section, /background check, a drug test and a pre-employment physical/);
});

test('before you accept: higher step (up to 10) and leave credit, both decided before day one', () => {
  assert.match(section, /normally starts at step 1/);
  assert.match(section, /up to step 10, but it must approve this before your first day; it can't be done later/);
  assert.match(section, /it has to decide this before you start/);
});

test('probation: 1-year or 2-year, and the written certification rule, as Hill announcements state it', () => {
  assert.match(section, /1-year probationary period or a 2-year trial period/);
  assert.match(section, /written certification that keeping you "advances the public interest\."/);
});

test('benefits: FERS parts, TSP 1% + 4% match on 5%, auto-enroll 5%, FEHB 72%/75%, 60 days, leave 4/6/8 and sick 4', () => {
  assert.match(section, /basic annuity, Social Security and the Thrift Savings Plan/);
  assert.match(section, /1% of your basic pay even if you don't contribute/);
  assert.match(section, /putting in 5% gets you the full 4% match/);
  assert.match(section, /enrolled automatically at 5%/);
  assert.match(section, /lesser of 72% of the average premium or 75% of your plan's premium/);
  assert.match(section, /60 days to enroll/);
  assert.match(section, /4 hours of annual leave a pay period in their first 3 years, 6 hours from 3 to 15 years, and 8 hours after that/);
  assert.match(section, /4 hours of sick leave every pay period/);
});

test('contractors: the Service Contract Act line, sourced to the Labor Department', () => {
  assert.match(section, /Service Contract Act/);
  assert.match(section, /href="https:\/\/www\.dol\.gov\/agencies\/whd\/government-contracts\/service-contracts"/);
});

test('every source is .gov or .mil and recorded in GUIDE-SOURCES.md', () => {
  const links = guideSourceLinks(section);
  assert.ok(links.length >= 14, `${links.length} sources`);
  for (const { url } of links) {
    assert.match(new URL(url).hostname, /\.(gov|mil)$/, url);
    assert.ok(sheet.includes(url), `missing from GUIDE-SOURCES.md: ${url}`);
  }
  assert.match(sheet, /## 4c\. After the offer/);
});

test('Start here, Career moves, search and freshness watches', async () => {
  const paths = JSON.parse(await read('data/paths.json')).paths;
  for (const id of ['veteran', 'trades', 'student', 'spouse']) assert.ok(paths.find((p) => p.id === id).items.some((i) => i.ref === 'guide:after-offer'), id);
  const moves = await read('templates/career-moves.html');
  assert.match(moves, /<strong>Before you accept a federal offer:<\/strong>[^\n]*href="\.\.\/how-hiring-works\/#after-offer"/);
  const pages = JSON.parse(await read('data/site-pages.json'));
  const entry = (pages.pages || pages).find((p) => p.id === 'guide-after-offer');
  assert.equal(entry.path, 'how-hiring-works/#h-after-offer');
  const watch = JSON.parse(await read('data/freshness.json')).watch.map((w) => w.id);
  for (const id of ['tsp-matching', 'fehb-government-share']) assert.ok(watch.includes(id), id);
});
