import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderGuide, renderFederalEmployers } from '../scripts/build.mjs';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const { employers } = JSON.parse(await read('data/employers.json'));
const template = await read('templates/guide.html');

test('the guide lists every federal employer on the site, each linked to its own page', () => {
  const html = renderGuide(site, template, employers);
  const fed = employers.filter((e) => e.base === 'hill' && e.type === 'federal');
  assert.ok(fed.length >= 5, 'the data has federal employers');
  assert.match(html, /<h3 id="who-hires-federal">Who Hires on the Federal Side at Hill<\/h3>/);
  for (const e of fed) assert.ok(html.includes(`<a href="../employers/${e.id}/">`), e.id);
  assert.ok(html.includes(`These ${fed.length} federal employers`));
  const section = html.slice(html.indexOf('id="who-hires-federal"'), html.indexOf('</ul>', html.indexOf('id="who-hires-federal"')));
  for (const e of employers.filter((x) => x.type !== 'federal')) assert.ok(!section.includes(`/employers/${e.id}/"`), `${e.id} is not federal`);
});

test('the federal list sits in the "Federal job or contractor job?" section', () => {
  const html = renderGuide(site, template, employers);
  const start = html.indexOf('id="h-federal"');
  const end = html.indexOf('</section>', start);
  assert.ok(start > 0 && html.indexOf('id="who-hires-federal"') > start && html.indexOf('id="who-hires-federal"') < end);
});

test('the federal list escapes names and descriptions, and is empty with no federal employers', () => {
  const out = renderFederalEmployers([{ id: 'x', base: 'hill', type: 'federal', name: 'A <b>', description: 'Does "things" & more' }]);
  assert.ok(out.includes('A &lt;b&gt;'));
  assert.ok(out.includes('Does &quot;things&quot; &amp; more.'));
  assert.equal(renderFederalEmployers([{ id: 'y', base: 'hill', type: 'services', name: 'Co' }]), '');
  assert.ok(!/\{\{\w+\}\}/.test(renderGuide(site, template)), 'no leftover placeholder without employers');
});
