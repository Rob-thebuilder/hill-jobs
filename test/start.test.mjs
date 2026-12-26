import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validatePaths, resolveRef, guideSections, renderStart, renderStartRow, contactErrors, renderStartList } from '../scripts/build.mjs';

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

test('veteran page reads in three stages: still serving, free help, then applying', async () => {
  const p = paths.paths.find((x) => x.id === 'veteran');
  const html = renderStart(p, paths.paths, ctx, base, site, await read('templates/start.html'));
  const heads = [...html.matchAll(/<h2 id="h-stage-\d">([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(heads, ['Still Serving or Getting Out', 'Free Help and Connections', 'Applying and Interviewing']);
  // Every item still shows, once, under a heading; SkillBridge first, the help offices together.
  assert.equal((html.match(/<section class="start-stage"/g) || []).length, 3);
  const at = (s) => html.indexOf(s);
  assert.ok(at('DoD SkillBridge') < at('h-stage-2') && at('h-stage-2') < at('r-hill-mfrc') && at('r-va-vre') < at('h-stage-3'));
  assert.ok(!html.includes('Where to start'), 'the hidden heading is only for pages without stages');
});

test('pages without stages keep one numbered list; stage rules are checked', () => {
  const item = (it) => `<li>${it.ref}</li>`;
  const flat = renderStartList([{ ref: 'a' }, { ref: 'b' }], item);
  assert.equal((flat.match(/<ol class="start-list">/g) || []).length, 1);
  assert.match(flat, /<h2 class="sr-only">Where to start<\/h2>/);
  const staged = renderStartList([{ ref: 'a', stage: 'One' }, { ref: 'b' }, { ref: 'c', stage: 'Two <x>' }], item);
  assert.equal((staged.match(/<ol class="start-list">/g) || []).length, 2);
  assert.match(staged, /<h2 id="h-stage-2">Two &lt;x&gt;<\/h2>/);
  const bad = (items) => validatePaths({ paths: [{ id: 'x', label: 'X', title: 'X', intro: 'X', items }] }, ctx);
  const ok = [{ ref: 'page:openings', stage: 'A' }, { ref: 'page:cleared' }, { ref: 'page:employers', stage: 'B' }];
  assert.deepEqual(bad(ok), []);
  assert.ok(bad([{ ref: 'page:openings' }, { ref: 'page:cleared', stage: 'A' }, { ref: 'page:employers' }]).some((m) => /first item needs a stage/.test(m)));
  assert.ok(bad([{ ref: 'page:openings', stage: 'A' }, { ref: 'page:cleared', stage: 'a' }, { ref: 'page:employers' }]).some((m) => /used once/.test(m)));
  assert.ok(bad([{ ref: 'page:openings', stage: 'x'.repeat(41) }, { ref: 'page:cleared' }, { ref: 'page:employers' }]).some((m) => /short heading/.test(m)));
});

test('veteran page: "help first" is one closed line with the crisis line and verified local help; other pages skip it', async () => {
  const { renderHelpFirst, validateVeteranHelp, VETERAN_CRISIS } = await import('../scripts/build.mjs');
  const help = JSON.parse(await read('data/veteran-help.json'));
  assert.deepEqual(validateVeteranHelp(help), []);
  const p = paths.paths.find((x) => x.id === 'veteran');
  const html = renderStart(p, paths.paths, { ...ctx, veteranHelp: help }, base, site, await read('templates/start.html'));
  assert.equal((html.match(/<details class="help-first">/g) || []).length, 1);
  assert.ok(!/<details class="help-first" open/.test(html), 'closed by default');
  assert.ok(html.indexOf('help-first') < html.indexOf('h-stage-1'), 'sits above the stages');
  assert.ok(html.includes('href="tel:988"') && html.includes('href="sms:838255"'));
  for (const h of help.help) assert.ok(html.includes(`href="${h.url}"`), h.id);
  assert.ok(html.includes('href="tel:+18017379737"'));
  const other = paths.paths.find((x) => x.id === 'trades');
  assert.ok(!renderStart(other, paths.paths, { ...ctx, veteranHelp: help }, base, site, await read('templates/start.html')).includes('help-first'));
  assert.equal(renderHelpFirst([]), '');
  assert.ok(VETERAN_CRISIS.includes('Dial 988, then press 1'));
});

test('veteran-help.json rules: https links, a contact, a checked month, six at most', async () => {
  const { validateVeteranHelp } = await import('../scripts/build.mjs');
  const good = { id: 'x', name: 'X', what: 'Y', url: 'https://a.gov/', contact: { phone: '801-555-1212' }, verified: '2026-12', sourceUrl: 'https://a.gov/' };
  assert.deepEqual(validateVeteranHelp({ help: [good] }), []);
  assert.ok(validateVeteranHelp({ help: [{ ...good, url: 'http://a.gov/' }] }).some((m) => /https/.test(m)));
  assert.ok(validateVeteranHelp({ help: [{ ...good, contact: undefined }] }).some((m) => /needs a contact/.test(m)));
  assert.ok(validateVeteranHelp({ help: [{ ...good, contact: { phone: '8015551212' } }] }).some((m) => /phone/.test(m)));
  assert.ok(validateVeteranHelp({ help: [{ ...good, verified: 'Dec 2026' }] }).some((m) => /verified/.test(m)));
  assert.ok(validateVeteranHelp({ help: Array.from({ length: 7 }, (_, i) => ({ ...good, id: `x${i}` })) }).some((m) => /6 at most/.test(m)));
});

test('veteran help: "Last checked" line, and entries more than 3 months old are flagged', async () => {
  const { renderHelpFirst, staleVeteranHelp } = await import('../scripts/build.mjs');
  const help = JSON.parse(await read('data/veteran-help.json'));
  assert.match(renderHelpFirst(help.help), /<p class="note">Last checked [A-Z][a-z]{2} \d{4}<\/p>/);
  // Rechecked every two months; flagged once an entry is more than 3 months old (one month of slack).
  const file = { help: [{ id: 'old', verified: '2026-08' }, { id: 'edge', verified: '2026-09' }, { id: 'new', verified: '2026-12' }] };
  assert.deepEqual(staleVeteranHelp(file, '2026-12-25'), ['old']);
  assert.deepEqual(staleVeteranHelp(file, '2027-01-02'), ['old', 'edge']);
  // Across a year boundary: Feb 2027 minus 3 months is Nov 2026.
  assert.deepEqual(staleVeteranHelp({ help: [{ id: 'a', verified: '2026-10' }, { id: 'b', verified: '2026-11' }] }, '2027-02-10'), ['a']);
  assert.deepEqual(staleVeteranHelp(file, '2026-12-25', 12), []);
});

test('veteran help: the rating note shows under the state office, with VA\'s accredited-representative search', async () => {
  const { renderHelpFirst, validateVeteranHelp } = await import('../scripts/build.mjs');
  const help = JSON.parse(await read('data/veteran-help.json'));
  const html = renderHelpFirst(help.help);
  const udvma = html.slice(html.indexOf('veterans.utah.gov'), html.indexOf('Vet Center, South Ogden'));
  assert.match(udvma, /<p class="help-tip">Already have a VA rating decision/);
  assert.ok(udvma.includes('href="https://www.va.gov/get-help-from-accredited-representative/find-rep/"'));
  assert.ok(udvma.includes('capped at 20%') && udvma.includes('charge for a first claim'));
  assert.equal((html.match(/class="help-tip"/g) || []).length, help.help.filter((h) => h.tip).length);
  const good = { id: 'x', name: 'X', what: 'Y', url: 'https://a.gov/', contact: { phone: '801-555-1212' }, verified: '2026-12', sourceUrl: 'https://a.gov/' };
  assert.deepEqual(validateVeteranHelp({ help: [{ ...good, tip: 'T', tipLink: { text: 'L', url: 'https://b.gov/' } }] }), []);
  assert.ok(validateVeteranHelp({ help: [{ ...good, tip: 'x'.repeat(261) }] }).some((m) => /tip must be/.test(m)));
  assert.ok(validateVeteranHelp({ help: [{ ...good, tipLink: { text: 'L', url: 'https://b.gov/' } }] }).some((m) => /needs a tip/.test(m)));
  assert.ok(validateVeteranHelp({ help: [{ ...good, tip: 'T', tipLink: { text: 'L', url: 'http://b.gov/' } }] }).some((m) => /tipLink must be/.test(m)));
});
