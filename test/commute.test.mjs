import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderGuide, guideSourceLinks, guideSections } from '../scripts/build.mjs';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const template = await read('templates/guide.html');
const sheet = await read('data/GUIDE-SOURCES.md');
const html = renderGuide(site, template);
const section = html.match(/<section id="commute"[\s\S]*?<\/section>/)?.[0] || '';
const FS = 'https://www.hill.af.mil/About-Us/Fact-Sheets/Display/Article/837849/mass-transportation-benefit-program/';

test('guide: "Getting to work at Hill" comes right after "Getting on base for an interview"', () => {
  assert.ok(section, 'section missing');
  assert.equal(guideSections(template).commute, 'Getting to work at Hill');
  assert.ok(html.indexOf('<section id="getting-on-base"') < html.indexOf('<section id="commute"'));
  assert.match(html, /<section id="getting-on-base"[\s\S]*?<\/section>\s*<section id="commute"[^>]*>\s*<details class="guide-sec">\s*<summary class="guide-bar"><h2 id="h-commute">Getting to work at Hill<\/h2>/);
  assert.deepEqual([...section.matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1]), ['The transit benefit for Defense Department workers', 'Vanpools', 'Contractor employees']);
});

test('the transit benefit: who, what it covers at Hill, the 10-day rule, limits and how to apply', () => {
  assert.match(section, /civilian, a military member or a nonappropriated fund employee/);
  assert.match(section, /At Hill it covers <strong>FrontRunner<\/strong> and <strong>vanpools<\/strong>/);
  assert.match(section, /at least 10 days a month\. Telework, leave and temporary duty don't count/);
  assert.match(section, /\$340 in 2026/);
  assert.match(section, /\$350 starting January 1, 2027/);
  assert.match(section, /hill\.tip@us\.af\.mil/);
  assert.match(section, /6 to 8 weeks/);
  assert.match(section, /only for Defense Department employees/);
  assert.ok(!/Fitzgerald|Clausing|Douglas/.test(section), 'no named staff contacts');
});

test('every cited source is .gov or .mil and recorded in GUIDE-SOURCES.md; UTA links are plain links, not sources', () => {
  const links = guideSourceLinks(section);
  assert.ok(links.length >= 6, `${links.length} sources`);
  for (const { url } of links) {
    assert.match(new URL(url).hostname, /\.(gov|mil)$/, url);
    assert.ok(sheet.includes(url), `missing from GUIDE-SOURCES.md: ${url}`);
  }
  assert.ok(section.includes(`href="${FS}"`));
  assert.match(section, /<a href="https:\/\/rideuta\.com\/vanpool"/);
  assert.match(sheet, /## 4b\. Getting to work at Hill/);
});

test('Start here pages, search and the yearly limit reminder', async () => {
  const paths = JSON.parse(await read('data/paths.json')).paths;
  for (const id of ['veteran', 'trades', 'student', 'spouse']) assert.ok(paths.find((p) => p.id === id).items.some((i) => i.ref === 'guide:commute'), id);
  const pages = JSON.parse(await read('data/site-pages.json'));
  const entry = (pages.pages || pages).find((p) => p.id === 'guide-commute');
  assert.equal(entry.path, 'how-hiring-works/#h-commute');
  for (const k of ['frontrunner', 'vanpool', 'mtbp']) assert.ok(entry.keywords.includes(k), k);
  const fresh = JSON.parse(await read('data/freshness.json'));
  assert.ok(fresh.reminders.some((r) => r.id === 'transit-benefit-limit'));
  const allow = JSON.parse(await read('data/link-allowlist.json')).entries.map((e) => e.url);
  assert.ok(allow.includes(FS));
});
