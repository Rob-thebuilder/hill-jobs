import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderTraining, validateTraining, TRAINING_SECTIONS } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const file = JSON.parse(await read('data/training.json'));
const html = renderTraining(site, await read('templates/training.html'), file);
const section = html.match(/<section id="it-cyber"[\s\S]*?<\/section>/)?.[0] || '';

test('Get Trained has an IT and cybersecurity section, before Paying for training', () => {
  const keys = Object.keys(TRAINING_SECTIONS);
  assert.ok(keys.indexOf('it-cyber') >= 0 && keys.indexOf('it-cyber') < keys.indexOf('funding'));
  assert.ok(section, 'section missing');
  assert.match(section, /DoD 8140/);
  assert.match(html, /<h1>Get Trained for a Job at Hill<\/h1>/);
});

test('the DoD 8140 lookup comes first in the section, then the schools A–Z', () => {
  const ids = [...section.matchAll(/id="t-([a-z0-9-]+)"/g)].map((m) => m[1]);
  assert.equal(ids[0], 'dod-8140-matrix');
  assert.deepEqual(ids.slice(1), ['davis-catalyst-cybersecurity', 'davis-it', 'davis-cybersecurity', 'otech-cybersecurity', 'weber-cybersecurity']);
});

test('"first" must be true when present', () => {
  const bad = structuredClone(file);
  bad.training.find((t) => t.id === 'davis-it').first = false;
  assert.ok(validateTraining(bad).some((e) => e.includes('"first" may only be true')));
  assert.deepEqual(validateTraining(file), []);
});

test('IT and cyber entries come from official pages, and Air Force COOL is under funding', () => {
  const it = file.training.filter((t) => t.section === 'it-cyber');
  assert.equal(it.length, 6);
  for (const t of it) assert.match(new URL(t.url).hostname, /(davistech\.edu|otech\.edu|weber\.edu|cyber\.mil|cyberworkforce\.mil|davis\.k12\.ut\.us)$/, t.id);
  const cool = file.training.find((t) => t.id === 'af-cool');
  assert.equal(cool.section, 'funding');
  assert.match(new URL(cool.url).hostname, /\.af\.mil$/);
  assert.match(cool.note, /\$4,500 per lifetime/);
});
