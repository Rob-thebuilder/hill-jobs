import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderGuide, guideSections } from '../scripts/build.mjs';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const template = await read('templates/guide.html');
const html = renderGuide(site, template);
const section = html.match(/<section id="scams"[\s\S]*?<\/section>/)?.[0] || '';

test('the guide has a "Spotting job scams" section as its own bar', () => {
  assert.ok(section, 'scams section');
  assert.equal(guideSections(template).scams, 'Spotting job scams');
  assert.match(html, /<section id="scams"[^>]*>\s*<details class="guide-sec">\s*<summary class="guide-bar"><h2 id="h-scams">Spotting job scams<\/h2>/);
});

test('the scams section says never pay, names USAJOBS, and cites only official sources', () => {
  assert.match(section, /Never pay to get a job/);
  assert.match(section, /USAJOBS/);
  assert.match(section, /ReportFraud\.ftc\.gov/);
  const links = [...section.matchAll(/href="(https:[^"]+)"/g)].map((m) => m[1]);
  assert.ok(links.length >= 4, `expected several sources, found ${links.length}`);
  for (const url of links) assert.match(new URL(url).hostname, /\.(gov|mil)$/, url);
});

test('every scams source is quoted in GUIDE-SOURCES.md', async () => {
  const sheet = await read('data/GUIDE-SOURCES.md');
  assert.match(sheet, /## 1c\. Spotting job scams/);
  for (const url of ['https://consumer.ftc.gov/articles/job-scams', 'https://www.afsc.af.mil/News/Article/4162243/']) {
    assert.ok(sheet.includes(url), url);
  }
});

test('Openings and About link to the scams section', async () => {
  for (const file of ['templates/openings.html', 'templates/about.html']) {
    assert.match(await read(file), /href="\.\.\/how-hiring-works\/#scams"/, file);
  }
});
