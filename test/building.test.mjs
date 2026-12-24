// Building at Hill (/building/): new construction at and near Hill, and the jobs it means.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { validateConstruction, renderBuilding, constructionOrder, CONSTRUCTION_STATUS, resolveRef, splitFirstSentence } from '../scripts/build.mjs';
import { collectLinks } from '../scripts/check-links.mjs';

const readText = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const read = async (rel) => JSON.parse(await readText(rel));
const strip = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const site = await read('data/site.json');
const file = await read('data/construction.json');
const { employers } = await read('data/employers.json');
const missions = await read('data/missions.json');
const template = await readText('templates/building.html');
const html = renderBuilding(site, template, file, employers, missions);

const entry = (over = {}) => ({
  id: 'x', name: 'New hangar', where: 'on-base', city: 'Hill AFB', status: 'construction', what: 'A hangar.', jobs: 'Mechanics.',
  opens: '2029', employers: ['air-force-civilian-hill'], program: 'f-35', url: 'https://x.example/news', sourceLabel: 'Hill AFB news',
  updated: '2026-11-10', verified: '2026-12', sourceUrl: 'https://x.example/evidence',
  timeline: [{ date: '2026-05', text: 'Ground broken.' }, { date: '2026-11-10', text: 'Walls going up.' }], next: 'Opening in 2029.', ...over,
});

test('construction.json is valid, and every employer and program link resolves', () => {
  assert.deepEqual(validateConstruction(file, employers, missions), []);
});

test('bad projects are caught, including any dollar figure', () => {
  const bad = { checked: 'Dec 2026', projects: [
    entry({ status: 'rumored', where: 'mars' }),
    entry({ id: 'x', what: 'A $218 million hangar.' }),
    entry({ id: 'y', jobs: 'Worth 1.2 billion to the state.', employers: ['no-such-employer'], program: 'b-52', extra: 1 }),
    entry({ id: 'z', url: 'http://insecure.example', updated: '2026-13-01', verified: '2026-12-01' }),
    entry({ id: 'w', opens: 'USD 5M project' }),
  ] };
  const errors = validateConstruction(bad, employers, missions).join('\n');
  for (const want of [/"checked" must be YYYY-MM/, /unknown status "rumored"/, /unknown where "mars"/, /duplicate id/, /"what" has a dollar figure/,
    /"jobs" has a dollar figure/, /"opens" has a dollar figure/, /employer "no-such-employer" is not in employers.json/, /program "b-52" is not a missions.json id/,
    /unknown field "extra"/, /must be https/, /updated must be YYYY-MM-DD/, /verified must be YYYY-MM/]) {
    assert.match(errors, want);
  }
  assert.deepEqual(validateConstruction({ checked: '2026-12', projects: [entry({ what: 'About 1 million square feet of hangars.', program: null, employers: [] })] }, employers, missions), []);
  assert.match(validateConstruction({}).join(), /non-empty list/);
});

test('project timelines: oldest first, no later than the latest news, and no dollar figures', () => {
  const check = (over) => validateConstruction({ checked: '2026-12', projects: [entry(over)] }, employers, missions).join('\n');
  assert.equal(check({}), '');
  assert.equal(check({ next: null }), '');
  assert.match(check({ timeline: [] }), /timeline must be a list of 1 to 6 steps/);
  assert.match(check({ timeline: [{ date: '2026-11-10', text: 'B' }, { date: '2026-05-18', text: 'A' }] }), /oldest first/);
  assert.match(check({ timeline: [{ date: '2026-12-01', text: 'A' }] }), /later than "updated"/);
  assert.match(check({ timeline: [{ date: 'May 2026', text: 'A' }] }), /date must be/);
  assert.match(check({ timeline: [{ date: '2026-05', text: 'A $9 million start' }] }), /dollar figure/);
  assert.match(check({ next: 'A $9 million wing' }), /"next" has a dollar figure/);
});

test('each card shows what has happened so far and what is next', () => {
  for (const p of file.projects) {
    const card = html.slice(html.indexOf(`id="b-${p.id}"`), html.indexOf('</article>', html.indexOf(`id="b-${p.id}"`)));
    for (const s of p.timeline) assert.ok(card.includes(`<time datetime="${s.date}">`), `${p.id} ${s.date}`);
    assert.equal(card.includes('<strong>Next:</strong>'), p.next !== null, p.id);
  }
});

test('the page: one h1, no leftover placeholders, every project once, newest news first', () => {
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.ok(!/\{\{\w+\}\}/.test(html), 'no leftover placeholders');
  const order = constructionOrder(file.projects).map((p) => p.id);
  let last = -1;
  for (const id of order) {
    const at = html.indexOf(`id="b-${id}"`);
    assert.ok(at > last, `${id} missing or out of order`);
    last = at;
  }
  assert.equal((html.match(/class="res-card build-card"/g) || []).length, file.projects.length);
  for (let i = 1; i < order.length; i++) {
    const [a, b] = [file.projects.find((p) => p.id === order[i - 1]), file.projects.find((p) => p.id === order[i])];
    assert.ok(a.updated >= b.updated, `${a.id} before ${b.id}`);
  }
  assert.match(html, /<link rel="canonical" href="https:\/\/workathill\.com\/building\/">/);
  assert.match(html, new RegExp(`${file.projects.length} projects: `));
});

test('each card shows status, where, when, the jobs it means, links to employers and programs, and its source', () => {
  for (const p of file.projects) {
    const card = html.slice(html.indexOf(`id="b-${p.id}"`), html.indexOf('</article>', html.indexOf(`id="b-${p.id}"`)));
    assert.match(card, new RegExp(`class="badge badge-st-${p.status}">${CONSTRUCTION_STATUS[p.status]}<`), p.id);
    assert.match(card, /<dt>When<\/dt>/, p.id);
    assert.match(card, /What it means for jobs:/, p.id);
    for (const id of p.employers) assert.ok(card.includes(`href="../employers/${id}/"`), `${p.id} → ${id}`);
    if (p.program) assert.ok(card.includes(`href="../programs/${p.program}/"`), `${p.id} → ${p.program}`);
    assert.ok(card.includes(`href="${p.url.replace(/&/g, '&amp;')}" target="_blank" rel="noopener"`), `${p.id}: source opens in a new tab`);
    assert.ok(!card.includes(p.sourceUrl) || p.sourceUrl === p.url, `${p.id}: internal sourceUrl stays off the page`);
  }
});

test('no dollar figures, contract numbers or "contract award" wording on the page', () => {
  const text = strip(html);
  assert.ok(!/\$|\bUSD\b|\bbillion\b|\bmillion\b(?!\s+square)/i.test(text), 'no dollar figures');
  assert.ok(!/contract award|awarded to|\bW9\d{3}|\bFA\d{4}/i.test(text), 'no contract wording or numbers');
});

test('the signup line shows only once the newsletter is set up, tagged for this page', () => {
  const off = renderBuilding({ ...site, newsletter: { subscribeUrl: null } }, template, file, employers, missions);
  assert.ok(!off.includes('data-signup="building"') && !off.includes('build-signup'));
  const on = renderBuilding({ ...site, newsletter: { subscribeUrl: 'https://workathill.beehiiv.com/subscribe' } }, template, file, employers, missions);
  assert.match(on, /utm_campaign=building/);
  assert.match(on, /data-signup="building"/);
});

test('linked from the homepage hero, every footer, Start here and the site search', async () => {
  const base = await readText('templates/base.html');
  assert.match(base, /<a class="guide-link" href="\{\{prefix\}\}building\/">New construction at Hill: future jobs/);
  for (const t of (await readdir(new URL('../templates/', import.meta.url))).filter((f) => f.endsWith('.html') && f !== 'og.html')) {
    assert.match(await readText(`templates/${t}`), /<nav class="foot-nav" aria-label="Site">[\s\S]*?href="(?:\.\.\/|\.\.\/\.\.\/|\/|\{\{prefix\}\}|\.\/)?(?:building\/)?">Building at Hill<\/a>/, t);
  }
  assert.equal(resolveRef('page:building', {}).href, 'building/');
  const pages = (await read('data/site-pages.json')).pages;
  assert.ok(pages.some((p) => p.path === 'building/' && p.keywords.includes('construction')));
});

test('the weekly link check covers every project source shown on the page', () => {
  const links = collectLinks({ construction: file.projects });
  assert.deepEqual(links.map((l) => l.url), file.projects.map((p) => p.url));
  assert.ok(links.every((l) => l.field === 'building source'));
});

test('a building card shows its first sentence; the rest and "So far" fold together', async () => {
  assert.deepEqual(splitFirstSentence('One. Two three.'), ['One.', 'Two three.']);
  assert.deepEqual(splitFirstSentence('Only one, U.S. style.'), ['Only one, U.S. style.', '']);
  const tpl = await readText('templates/building.html');
  const file = await read('data/construction.json');
  const html = renderBuilding(site, tpl, file);
  for (const p of file.projects) {
    const card = html.slice(html.indexOf(`id="b-${p.id}"`), html.indexOf('</article>', html.indexOf(`id="b-${p.id}"`)));
    const [first, rest] = splitFirstSentence(p.what);
    const shown = card.slice(0, card.indexOf('<details class="build-sofar">'));
    assert.ok(!rest || !shown.includes(rest.slice(0, 30).replace(/&/g, '&amp;')), `${p.id}: the rest is folded`);
    // One label on Building and News: "Read the rest", with "So far" as the heading inside the fold.
    assert.match(card, /<summary class="build-sofar-btn">Read the rest[\s\S]*<h4 class="build-steps-title">So far<\/h4>/, p.id);
    assert.ok(first.length > 0);
  }
});
