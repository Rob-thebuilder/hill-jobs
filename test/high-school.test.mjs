import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderTraining, TRAINING_SECTIONS, TRAINING_GROUPS } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const file = JSON.parse(await read('data/training.json'));
const html = renderTraining(site, await read('templates/training.html'), file);
const section = html.match(/<section id="high-school"[\s\S]*?<\/section>/)?.[0] || '';
const nav = html.match(/<nav class="toc train-paths"[\s\S]*?<\/nav>/)?.[0] || '';

test('high school programs have their own section, outside both paths and before Paying for training', () => {
  const keys = Object.keys(TRAINING_SECTIONS);
  assert.ok(keys.indexOf('high-school') >= 0 && keys.indexOf('high-school') < keys.indexOf('funding'));
  assert.ok(!Object.values(TRAINING_GROUPS).some(([, , k]) => k.includes('high-school')));
  assert.match(section, /For high school students/);
  assert.match(section, /Not in high school\? Use the two paths above\./);
});

test('every high school card says so in its name and note', () => {
  const hs = file.training.filter((t) => t.section === 'high-school');
  assert.ok(hs.length >= 1);
  for (const t of hs) {
    assert.match(t.name, /high school only/i, t.id);
    assert.match(t.note, /^High school students/, t.id);
    assert.ok(section.includes(`id="t-${t.id}"`), t.id);
  }
  assert.ok(!file.training.some((t) => t.section !== 'high-school' && /high school only/i.test(t.name)));
});

test('the top of the page sends high schoolers to their section, apart from "For either path"', () => {
  assert.match(nav, /Still in high school\? <a href="#high-school">For high school students<\/a>/);
  assert.doesNotMatch(nav.match(/For either path:[^\n]*/)[0], /#high-school/);
});
