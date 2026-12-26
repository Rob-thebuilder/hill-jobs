// The search-result description on employer pages: today's opening count first, then the page's own description.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { employerDescription, renderEmployerPage } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const data = JSON.parse(await read('data/employers.json'));
const site = JSON.parse(await read('data/site.json'));
const template = await read('templates/employer.html');
const hill = data.bases.hill;
const byId = (id) => data.employers.find((e) => e.id === id);
const about = (e) => (/[.!?]$/.test(e.description) ? e.description : `${e.description}.`);
const metaDescription = (html) => html.match(/<meta name="description" content="([^"]*)">/)[1];

test('with openings, the description starts with the count and the date they were checked', () => {
  const e = byId('kihomac');
  const d = employerDescription(e, hill, about(e), 14, '2026-12-25');
  assert.ok(d.startsWith('14 openings near Hill AFB as of Dec 25. KIHOMAC at Hill AFB: '), d);
  assert.ok(d.length <= 160, String(d.length));
  assert.equal(employerDescription(e, hill, about(e), 1, '2026-12-25').slice(0, 39), '1 opening near Hill AFB as of Dec 25. K');
});

test('a hand-written page description keeps its words after the count, clipped to 160', () => {
  for (const id of ['amentum', 'es3', 'hgl', 'dla-hill', '75th-medical-group', 'disa']) {
    const e = byId(id);
    const d = employerDescription(e, hill, about(e), 23, '2026-12-25');
    assert.ok(d.startsWith('23 openings near Hill AFB as of Dec 25. '), `${id}: ${d}`);
    assert.ok(d.length <= 160, `${id}: ${d.length}`);
    // The start of the hand-written description follows the count.
    assert.ok(d.includes(e.page.description.slice(0, 30)), `${id}: ${d}`);
  }
});

test('no openings, no date, or a board that isn\'t read: the description alone, never "0 openings"', () => {
  const e = byId('amentum');
  assert.equal(employerDescription(e, hill, about(e), 0, '2026-12-25'), e.page.description);
  assert.equal(employerDescription(e, hill, about(e), 5, null), e.page.description);
  const k = byId('kihomac');
  assert.match(employerDescription(k, hill, about(k), 0, '2026-12-25'), /^KIHOMAC at Hill AFB: /);
});

test('the page\'s meta description uses the count of the openings it lists, dated by the read', () => {
  const e = byId('kihomac');
  const jobs = { kihomac: [{ title: 'Aircraft Mechanic', url: 'https://kihomac.workable.com/j/1' }, { title: 'Sheet Metal Tech "A" <b>', url: 'https://kihomac.workable.com/j/2' }] };
  const html = renderEmployerPage(e, hill, data.employers, site, template, null, null, '2026-12-25', null, jobs, null, '2026-12-23');
  assert.match(metaDescription(html), /^2 openings near Hill AFB as of Dec 23\. KIHOMAC at Hill AFB: /, 'an earlier read keeps its own date');
  assert.match(html, /<meta property="og:description" content="2 openings near Hill AFB as of Dec 23\./);
  const none = renderEmployerPage(e, hill, data.employers, site, template, null, null, '2026-12-25');
  assert.match(metaDescription(none), /^KIHOMAC at Hill AFB: /);
});
