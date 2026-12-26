import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderBase, renderEmployerPage, renderVetOwned, dropExpiredVetCerts, validateData, validatePaths, VET_CERTS } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const data = JSON.parse(await read('data/employers.json'));
const schema = JSON.parse(await read('data/employers.schema.json'));
const site = JSON.parse(await read('data/site.json'));
const review = await read('data/VETERAN-OWNED-REVIEW.md');
const vet = data.employers.filter((e) => e.vetOwned);

test('every veteran-owned label has its SBA evidence in the review file, and none is a federal employer', () => {
  assert.ok(vet.length >= 1);
  for (const e of vet) {
    assert.ok(e.vetOwned.cert in VET_CERTS, e.id);
    assert.notEqual(e.type, 'federal', e.id);
    assert.ok(review.includes(`\`${e.id}\``), `${e.id}: no entry in data/VETERAN-OWNED-REVIEW.md`);
    assert.ok(review.includes(e.vetOwned.until), `${e.id}: end date ${e.vetOwned.until} not in the review file`);
  }
});

test('the schema accepts a VetCert, and rejects unknown certs, bad dates and federal employers', () => {
  assert.deepEqual(validateData(data, schema), []);
  const bad = (vetOwned, type = 'services') => {
    const e = { ...vet[0], type, vetOwned };
    return validateData({ ...data, employers: data.employers.map((x) => (x.id === e.id ? e : x)) }, schema);
  };
  assert.ok(bad({ cert: 'WOSB', checked: '2026-12', until: '2029-01-01' }).some((m) => /not one of/.test(m)));
  assert.ok(bad({ cert: 'VOSB', checked: '2026-12', until: '2029-1-1' }).some((m) => /does not match/.test(m)));
  assert.ok(bad({ cert: 'VOSB', checked: '2026-12' }).some((m) => /missing "until"/.test(m)));
  assert.ok(bad({ cert: 'VOSB', checked: '2026-12', until: '2029-01-01' }, 'federal').some((m) => /not federal employers/.test(m)));
});

test('an expired certificate comes off before anything is built', () => {
  const list = [
    { id: 'a', vetOwned: { cert: 'SDVOSB', checked: '2026-12', until: '2027-03-23' } },
    { id: 'b', vetOwned: { cert: 'VOSB', checked: '2026-12', until: '2027-03-24' } },
    { id: 'c' },
  ];
  assert.deepEqual(dropExpiredVetCerts(list, '2027-03-24'), ['a']);
  assert.equal(list[0].vetOwned, undefined);
  assert.ok(list[1].vetOwned, 'still good on its last day');
});

test('home page: one Veteran-Owned button, and a label only on certified cards', async () => {
  const html = renderBase('hill', data.bases.hill, data.employers, site, await read('templates/base.html'), null, null, null, {});
  assert.equal((html.match(/<button type="button" class="fm-btn fm-toggle" data-vet aria-pressed="false">Veteran-Owned<\/button>/g) || []).length, 1);
  assert.equal((html.match(/data-vet="1"/g) || []).length, vet.length);
  assert.equal((html.match(/<span class="vet-tag">Veteran-Owned<\/span>/g) || []).length, vet.length);
  // No certified employers, no button.
  const none = data.employers.map(({ vetOwned, ...e }) => e);
  assert.ok(!renderBase('hill', data.bases.hill, none, site, await read('templates/base.html'), null, null, null, {}).includes('data-vet'));
});

test('employer pages say veteran-owned only when SBA-certified', async () => {
  const template = await read('templates/employer.html');
  for (const e of data.employers.filter((x) => x.base === 'hill')) {
    const html = renderEmployerPage(e, data.bases.hill, data.employers, site, template, null, null, '2026-12-25');
    assert.equal(html.includes('<strong>Veteran-owned:</strong>'), !!e.vetOwned, e.id);
    if (e.vetOwned) assert.ok(html.includes(`${VET_CERTS[e.vetOwned.cert]} small business, certified by the SBA`), e.id);
  }
});

test('veteran Start page lists them A–Z with a link to the filtered list; other pages do not', () => {
  const html = renderVetOwned(data.employers);
  const names = [...html.matchAll(/<li><a href="\.\.\/\.\.\/employers\/([a-z0-9-]+)\/">/g)].map((m) => m[1]);
  assert.deepEqual([...names].sort(), vet.map((e) => e.id).sort());
  const sorted = [...vet].sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })).map((e) => e.id);
  assert.deepEqual(names, sorted);
  assert.ok(html.includes('href="../../?owner=vet#results"'));
  assert.ok(html.includes('href="https://search.certifications.sba.gov/"'));
  assert.equal(renderVetOwned([]), '');
});

test('paths.json: vetOwned is only ever true', () => {
  const file = { paths: [{ id: 'x', label: 'X', title: 'X', intro: 'X', vetOwned: 'yes', items: [] }] };
  assert.ok(validatePaths(file, {}).some((m) => /vetOwned/.test(m)));
});
