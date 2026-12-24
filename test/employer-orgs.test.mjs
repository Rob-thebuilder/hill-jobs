import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderEmployerPage, orgsList } from '../scripts/build.mjs';
import { collectLinks } from '../scripts/check-links.mjs';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const data = JSON.parse(await read('data/employers.json'));
const template = await read('templates/employer.html');
const af = data.employers.find((e) => e.id === 'air-force-civilian-hill');

test('the Air Force page lists who hires at Hill, each with a safe link to where it posts', () => {
  const html = renderEmployerPage(af, data.bases.hill, data.employers, site, template);
  assert.match(html, /<h3 id="who-hires">Who Hires at Hill<\/h3>/);
  for (const o of af.page.orgs) {
    assert.ok(o.url.startsWith('https://'), o.name);
    assert.ok(html.includes(`<a href="${o.url.replace(/&/g, '&amp;')}" target="_blank" rel="noopener"`), o.name);
  }
  for (const name of ['Ogden Air Logistics Complex', '75th Air Base Wing', 'Air Force Life Cycle Management Center', 'Air Force Nuclear Weapons Center', 'Air Force Civilian Service']) {
    assert.ok(af.page.orgs.some((o) => o.name.startsWith(name)), name);
  }
  const section = html.slice(html.indexOf('id="who-hires"'), html.indexOf('</ul>', html.indexOf('id="who-hires"')));
  assert.ok(section.indexOf('Ogden') < section.indexOf('Nuclear Weapons'), 'kept in data order');
});

test('orgs are escaped, and pages without them are unchanged', () => {
  const out = orgsList({ id: 'x', page: { orgs: [{ name: 'A <b>', what: 'Does "this" & that', how: 'Posts here.', label: 'Jobs', url: 'https://example.mil/?a=1&b=2' }] } });
  assert.ok(out.includes('A &lt;b&gt;') && out.includes('&quot;this&quot; &amp; that') && out.includes('href="https://example.mil/?a=1&amp;b=2"'));
  assert.equal(orgsList({ id: 'y', page: null }), '');
  const dla = data.employers.find((e) => e.id === 'dla-hill');
  assert.ok(!renderEmployerPage(dla, data.bases.hill, data.employers, site, template).includes('id="who-hires"'));
});

test('the weekly link check opens every org link', () => {
  const links = collectLinks({ employers: data.employers });
  for (const o of af.page.orgs) assert.ok(links.some((l) => l.field === 'page org' && l.url === o.url), o.url);
});
