import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderCareerMoves, guideSourceLinks } from '../scripts/build.mjs';
import { collectLinks } from '../scripts/check-links.mjs';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const template = await read('templates/career-moves.html');
const html = renderCareerMoves(site, template);
const sheet = await read('data/GUIDE-SOURCES.md');

test('career moves: one h1, four sections, each a bar that opens', () => {
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  for (const id of ['federal-employees', 'contractor-to-federal', 'federal-to-contractor', 'contract-changes']) {
    assert.match(html, new RegExp(`<section id="${id}"`), id);
    assert.match(html, new RegExp(`<section id="${id}" aria-labelledby="[^"]+">\\s*<details class="guide-sec">`), `bar for ${id}`);
  }
  assert.ok(!/\{\{\w+\}\}/.test(html));
  assert.match(html, /<link rel="canonical" href="https:\/\/workathill\.com\/career-moves\/">/);
});

test('every source is an official https .gov page, opens in a new tab, and is recorded in GUIDE-SOURCES.md', () => {
  const links = guideSourceLinks(template);
  assert.ok(links.length >= 8, `${links.length} sources`);
  for (const { url } of links) {
    const u = new URL(url);
    assert.equal(u.protocol, 'https:', url);
    assert.match(u.hostname, /\.(gov|mil)$/, url);
    assert.ok(sheet.includes(url), `missing from GUIDE-SOURCES.md: ${url}`);
  }
  for (const m of template.matchAll(/<a class="src"[^>]*>/g)) assert.match(m[0], /target="_blank" rel="noopener"/);
});

test('states the current contract rule accurately and keeps dollar figures out', () => {
  assert.match(html, /doesn't have to offer you a job/);
  assert.match(html, /December 22, 2025/);
  assert.match(html, /previous contractor's union contract/);
  assert.ok(!/\$\s?\d/.test(html.replace(/<script[\s\S]*?<\/script>/g, '')), 'no dollar figures');
});

test('the weekly link check covers the career moves sources too', async () => {
  const links = collectLinks({ guide: guideSourceLinks(template) });
  assert.equal(links.length, guideSourceLinks(template).length);
});
