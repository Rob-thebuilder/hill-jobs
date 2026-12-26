import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validatePaths, resolveRef, guideSections, renderStart, renderStartRow, contactErrors } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const json = async (rel) => JSON.parse(await read(rel));
const paths = await json('data/paths.json');
const ctx = {
  programs: (await json('data/programs.json')).programs,
  resources: (await json('data/resources.json')).resources,
  training: (await json('data/training.json')).training,
  jobTypes: await json('data/job-types.json'),
  employers: (await json('data/employers.json')).employers,
  guide: guideSections(await read('templates/guide.html')),
};
const site = await json('data/site.json');
const base = (await json('data/employers.json')).bases.hill;

test('paths.json is valid: every item points at something already on the site', () => {
  assert.deepEqual(validatePaths(paths, ctx), []);
  assert.deepEqual(paths.paths.map((p) => p.id), ['veteran', 'trades', 'student', 'cleared', 'moves', 'spouse', 'disability']);
});

test('help offices on the veteran page show how to reach them, checked and tappable', async () => {
  const vet = paths.paths.find((p) => p.id === 'veteran');
  const html = renderStart(vet, paths.paths, ctx, base, site, await read('templates/start.html'));
  for (const id of ['hill-mfrc', 'dws-veterans', 'va-vre']) {
    const r = ctx.resources.find((x) => x.id === id);
    assert.deepEqual(contactErrors(r.contact), [], id);
    assert.ok(r.contact, `${id} has a contact block`);
    if (r.contact.phone) assert.ok(html.includes(`<a href="tel:+1${r.contact.phone.replace(/-/g, '')}">${r.contact.phone}</a>`), id);
    if (r.contact.email) assert.ok(html.includes(`<a href="mailto:${r.contact.email}">${r.contact.email}</a>`), id);
  }
  assert.match(html, /<dt>Office<\/dt><dd>Military &amp; Family Readiness Center, Building 150, 5837 D Avenue, Hill AFB<\/dd>/);
});

test('bad contact blocks are caught', () => {
  assert.deepEqual(contactErrors(undefined), []);
  assert.match(contactErrors({ office: 'x' }).join(), /needs a phone, an email or an address/);
  assert.match(contactErrors({ phone: '(801) 777-4681' }).join(), /look like 801-777-4681/);
  assert.match(contactErrors({ email: 'not an email' }).join(), /plain address/);
  assert.match(contactErrors({ address: 'x', fax: '1' }).join(), /unknown field "fax"/);
});

test('bad refs, ids and hrefs are caught', () => {
  const bad = { paths: [
    { id: 'a', label: 'A', title: 'A', intro: 'A', items: [{ ref: 'program:nope' }, { ref: 'guide:applying' }, { ref: 'nonsense' }] },
    { id: 'a', label: 'Dup', href: 'cleared/' },
    { id: 'b', label: 'B', href: 'https://evil.example/' },
    { id: 'c', label: 'C', title: 'C', intro: 'C', items: [{ ref: 'guide:pay' }] },
  ] };
  const errors = validatePaths(bad, ctx).join('\n');
  assert.match(errors, /"program:nope" doesn't match/);
  assert.match(errors, /"nonsense" doesn't match/);
  assert.match(errors, /path "a": missing, bad or duplicate id/);
  assert.match(errors, /path "b": href must be one of the site's pages/);
  assert.match(errors, /path "c": needs at least 3 items/);
});

test('refs resolve to the right place, with the item\'s own description as the default note', () => {
  assert.deepEqual(resolveRef('guide:applying', ctx), { href: 'how-hiring-works/#applying', title: 'Applying for a federal job, step by step', note: 'From the guide to how hiring at Hill works.' });
  assert.equal(resolveRef('resource:hill-mfrc', ctx).href, '?tab=resume#r-hill-mfrc');
  assert.equal(resolveRef('training-section:funding', ctx).href, 'get-trained/#funding');
  assert.equal(resolveRef('openings:internships-entry', ctx).href, 'openings/?type=internships-entry');
  const prog = resolveRef('program:dod-skillbridge', ctx);
  assert.ok(prog.ext && /^https:\/\//.test(prog.href));
});

test('the home row links each situation, and "Have a clearance" goes straight to /cleared/', () => {
  const row = renderStartRow(paths.paths, './');
  for (const id of ['veteran', 'trades', 'student', 'spouse']) assert.match(row, new RegExp(`href="\\./start/${id}/"`));
  assert.match(row, /href="\.\/cleared\/">Have a clearance</);
});

test('a start page lists its items in order, opens outside links safely, and links the other situations', async () => {
  const p = paths.paths.find((x) => x.id === 'veteran');
  const html = renderStart(p, paths.paths, ctx, base, site, await read('templates/start.html'));
  assert.match(html, /<h1>Leaving the military, or a veteran<\/h1>/);
  const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
  assert.equal((main.match(/<li><a /g) || []).length, p.items.length + paths.paths.length - 1 + ctx.employers.filter((e) => e.vetOwned).length);
  assert.match(html, /target="_blank" rel="noopener">DoD SkillBridge<span class="sr-only"> \(opens in new tab\)<\/span><\/a>/);
  assert.match(html, /href="\.\.\/\.\.\/how-hiring-works\/#preferences"/);
  assert.match(html, /href="\.\.\/\.\.\/cleared\/">Have a clearance/);
  assert.ok(!html.includes('{{'));
});
