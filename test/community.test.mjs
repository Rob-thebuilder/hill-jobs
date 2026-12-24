import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RESOURCE_KINDS, validateResources, renderResourcesPanel } from '../scripts/build.mjs';

const resources = JSON.parse(readFileSync(new URL('../data/resources.json', import.meta.url)));

test('community job centers: kind label, free, listed with the free help', () => {
  assert.equal(RESOURCE_KINDS.community, 'Community job center');
  assert.deepEqual(validateResources(resources), []);
  const centers = resources.resources.filter((r) => r.kind === 'community');
  assert.ok(centers.length >= 1);
  for (const c of centers) assert.equal(c.cost, 'free');
  const html = renderResourcesPanel(resources.resources);
  const free = html.slice(html.indexOf('id="resume-free"'), html.indexOf('id="resume-builders"'));
  for (const c of centers) assert.ok(free.includes(`id="r-${c.id}"`), `${c.id} is in the free group`);
});

test('Utah VR card names a local job coach provider and keeps the waitlist note', () => {
  const vr = resources.resources.find((r) => r.id === 'utah-vr');
  assert.match(vr.description, /Beautiful Ability/);
  assert.match(vr.description, /waitlist/);
});

test('title case keeps the Church name spelled "Latter-day"', async () => {
  const { titleCase } = await import('../scripts/build.mjs');
  assert.equal(titleCase('Latter-day saint employment centers'), 'Latter-day Saint Employment Centers');
  assert.equal(titleCase('entry-level jobs'), 'Entry-Level Jobs');
});
