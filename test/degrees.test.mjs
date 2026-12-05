import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderTraining, TRAINING_SECTIONS } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const file = JSON.parse(await read('data/training.json'));
const template = await read('templates/training.html');
const html = renderTraining(site, template, file);
const section = html.match(/<section id="degrees"[\s\S]*?<\/section>/)?.[0] || '';
const funding = html.match(/<section id="funding"[\s\S]*?<\/section>/)?.[0] || '';

test('Get Trained has an engineering and computer science degrees section, after IT and before funding', () => {
  const keys = Object.keys(TRAINING_SECTIONS);
  assert.ok(keys.indexOf('it-cyber') < keys.indexOf('degrees') && keys.indexOf('degrees') < keys.indexOf('funding'));
  assert.ok(section, 'section missing');
  assert.match(section, /Engineering and computer science degrees/);
});

test('the two OPM degree rules come first, then the schools A–Z', () => {
  const ids = [...section.matchAll(/id="t-([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids.slice(0, 2).sort(), ['opm-computer-science-degree', 'opm-engineer-degree']);
  assert.deepEqual(ids.slice(2), ['usu-engineering', 'weber-computer-science', 'weber-engineering']);
});

test('the OPM cards state the actual degree rules and link to opm.gov', () => {
  const eng = file.training.find((t) => t.id === 'opm-engineer-degree');
  const cs = file.training.find((t) => t.id === 'opm-computer-science-degree');
  assert.match(eng.note, /ABET/);
  assert.match(cs.note, /30 credit hours/);
  for (const t of [eng, cs]) assert.match(t.url, /^https:\/\/www\.opm\.gov\//);
});

test('no tuition figures are shown for the degree programs', () => {
  for (const t of file.training.filter((x) => x.section === 'degrees')) assert.ok(!/\$/.test(t.cost || ''), t.id);
});

test('SMART is under Paying for training, sourced from a .mil page', () => {
  const smart = file.training.find((t) => t.id === 'smart-scholarship');
  assert.equal(smart.section, 'funding');
  assert.match(smart.sourceUrl, /\.mil\//);
  assert.match(funding, /SMART Scholarship-for-Service/);
});

test('More paths points engineering and CS students to the Air Force intern programs', () => {
  assert.match(html, /href="\.\.\/employers\/af-civilian-career-training\/">Air Force civilian intern and trainee programs<\/a>/);
});

test('site search finds the section', async () => {
  const pages = JSON.parse(await read('data/site-pages.json'));
  const entry = (pages.pages || pages).find((p) => p.id === 'get-trained-degrees');
  assert.equal(entry.path, 'get-trained/#degrees');
  for (const k of ['abet', 'computer science degree', 'smart scholarship']) assert.ok(entry.keywords.includes(k), k);
});
