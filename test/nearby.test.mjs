import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderDirectory, renderNearby, validateNearby, validateResources, renderResourcesPanel, RESOURCE_KINDS } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const data = JSON.parse(await read('data/employers.json'));
const site = JSON.parse(await read('data/site.json'));
const nearby = JSON.parse(await read('data/nearby.json'));
const resources = JSON.parse(await read('data/resources.json'));
const template = await read('templates/employers.html');

test('nearby.json is valid and lists no one who is already in the directory', () => {
  assert.deepEqual(validateNearby(nearby, data.employers), []);
  const ids = new Set(data.employers.map((e) => e.id));
  for (const n of nearby.employers) assert.ok(!ids.has(n.id), n.id);
});

test('validateNearby rejects duplicates of directory employers, bad fields and dollar-free text over 160', () => {
  const good = nearby.employers[0];
  const dup = { ...good, id: data.employers[0].id };
  assert.match(validateNearby({ employers: [dup] }, data.employers).join('\n'), /already in employers\.json/);
  assert.match(validateNearby({ employers: [{ ...good, what: 'x'.repeat(161) }] }).join('\n'), /"what" must be 1–160/);
  assert.match(validateNearby({ employers: [{ ...good, extra: 1 }] }).join('\n'), /unknown field "extra"/);
  assert.match(validateNearby({ employers: [{ ...good, url: 'http://x.example' }] }).join('\n'), /https/);
  assert.match(validateNearby({ employers: [good, good] }).join('\n'), /duplicate id/);
});

test('directory shows the off-base section after the groups, A–Z, links in a new tab', () => {
  const html = renderDirectory('hill', data.bases.hill, data.employers, site, template, null, null, null, null, nearby.employers);
  const at = html.indexOf('id="nearby"');
  assert.ok(at > html.lastIndexOf('class="dir-group"'), 'after the employer groups');
  assert.match(html, new RegExp(`Aerospace employers near Hill \\(off base\\) <span class="group-n">${nearby.employers.length}</span>`));
  const block = html.slice(at);
  const names = [...block.matchAll(/<li class="nearby-item"><a href="https:[^"]+" target="_blank" rel="noopener">([^<]+)</g)].map((m) => m[1]);
  assert.equal(names.length, nearby.employers.length);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true })));
  assert.match(block, /not on Hill AFB/);
  // Not counted as directory employers.
  assert.equal((html.match(/<article class="card"/g) || []).length, data.employers.filter((e) => e.base === 'hill').length);
});

test('directory without a nearby list renders no off-base section', () => {
  assert.equal(renderNearby([]), '');
  const html = renderDirectory('hill', data.bases.hill, data.employers, site, template);
  assert.doesNotMatch(html, /id="nearby"/);
});

test('public libraries are a resume-help kind and show with the free resources', () => {
  assert.equal(RESOURCE_KINDS.library, 'Public library');
  assert.deepEqual(validateResources(resources), []);
  const libs = resources.resources.filter((r) => r.kind === 'library');
  assert.ok(libs.length >= 1);
  const panel = renderResourcesPanel(resources.resources);
  const freeBlock = panel.slice(0, panel.indexOf('id="resume-builders"'));
  for (const r of libs) assert.ok(freeBlock.includes(`id="r-${r.id}"`), r.id);
  assert.match(panel, /public libraries/);
});
