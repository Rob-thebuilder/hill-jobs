import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderTraining, validateTraining, TRAINING_SECTIONS, TRAINING_GROUPS, TRAINING_TIPS } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const file = JSON.parse(await read('data/training.json'));
const html = renderTraining(site, await read('templates/training.html'), file);
const group = (id) => html.match(new RegExp(`<section id="${id}" class="train-path"[\\s\\S]*?\\n  </section>`))?.[0] || '';
const sectionIds = (s) => [...s.matchAll(/<section id="([a-z-]+)" aria-labelledby/g)].map((m) => m[1]);

test('trades and engineering/IT are separate paths, trades first', () => {
  assert.deepEqual(Object.keys(TRAINING_GROUPS), ['trades', 'engineering-it']);
  assert.ok(html.indexOf('<section id="trades"') < html.indexOf('<section id="engineering-it"'));
  assert.deepEqual(sectionIds(group('trades')), ['certificates', 'apprenticeships', 'aviation']);
  assert.deepEqual(sectionIds(group('engineering-it')), ['it-cyber', 'degrees']);
});

test('no engineering, IT or degree card sits under trades, and no trade card under engineering/IT', () => {
  const trades = group('trades');
  for (const id of ['opm-engineer-degree', 'weber-engineering', 'davis-cybersecurity', 'weber-computer-science']) assert.ok(!trades.includes(`id="t-${id}"`), id);
  const tech = group('engineering-it');
  for (const id of ['davis-welding', 'ueta-inside-wireman', 'slcc-aviation-maintenance']) assert.ok(!tech.includes(`id="t-${id}"`), id);
});

test('Paying for training is shared, after both paths', () => {
  const at = html.indexOf('<section id="funding"');
  assert.ok(at > html.indexOf('<section id="engineering-it"'));
  assert.ok(!group('trades').includes('id="funding"') && !group('engineering-it').includes('id="funding"'));
  assert.match(html, /<h2 id="h-funding" class="group-title">Paying for training/);
});

test('headings nest: path h2, section h3, card h4; shared sections stay h2 with h3 cards', () => {
  assert.match(group('trades'), /<h2 id="h-trades" class="path-title">Skilled trades<\/h2>/);
  assert.match(group('trades'), /<h3 id="h-certificates" class="group-title">/);
  assert.match(group('trades'), /<h4 id="t-davis-welding">/);
  assert.match(html, /<h3 id="t-dws-training-funds">/);
  assert.ok(!/<h3 id="t-davis-welding">/.test(html));
});

test('the top of the page offers both paths, with their sections and the shared links', () => {
  const nav = html.match(/<nav class="toc train-paths"[\s\S]*?<\/nav>/)[0];
  assert.match(nav, /<a class="path-link" href="#trades">Skilled trades/);
  assert.match(nav, /<a class="path-link" href="#engineering-it">Engineering, IT and cyber/);
  for (const k of Object.keys(TRAINING_SECTIONS)) assert.match(nav, new RegExp(`<a href="#${k}">`), k);
  assert.match(nav, /For either path: <a href="#funding">Paying for training<\/a> · <a href="#more-paths">/);
});

test('every section belongs to at most one path, and the check catches mistakes', () => {
  assert.deepEqual(validateTraining(file), []);
  const saved = TRAINING_GROUPS.trades[2];
  TRAINING_GROUPS.trades[2] = [...saved, 'degrees'];
  try { assert.ok(validateTraining(file).some((e) => e.includes('more than one group'))); } finally { TRAINING_GROUPS.trades[2] = saved; }
});

test('engineering, software and IT job types link to their half of Get Trained', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(TRAINING_TIPS).map(([k, v]) => [k, v[0]])), { engineering: 'degrees', software: 'degrees', 'it-cybersecurity': 'it-cyber' });
  for (const [, section] of Object.values(TRAINING_TIPS).map((v) => [null, v[0]])) assert.ok(TRAINING_SECTIONS[section]);
});
