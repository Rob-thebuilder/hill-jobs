// Saved jobs and searches: shared filter rules, stable ids, the data file and the Saved page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { openingId, openingsData, openingRows, renderOpeningRow, renderSaved, renderPrivacy, sitemapPaths } from '../scripts/build.mjs';

const M = createRequire(import.meta.url)('../assets/match.js');
const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const row = (more = {}) => ({ text: 'aircraft structures mechanic northrop grumman', types: ['aircraft-mechanic'], kind: 'contractor', employer: 'northrop-grumman', fresh: false, cleared: false, pay: 0, ...more });

test('a link turns into filters and back the same way every time', () => {
  const s = M.parse('?employer=kihomac&type=trades&q=ndi%20tech&pay=60000&clearance=1&new=1&kind=contractor');
  assert.equal(M.toQuery(s), 'q=ndi+tech&type=trades&pay=60000&new=1&clearance=1&kind=contractor&employer=kihomac');
  assert.deepEqual(M.parse('?kind=spies&type=nope', { types: new Set(['trades']), pays: new Set(), employers: new Set() }), M.empty());
  assert.equal(M.toQuery(M.empty()), '');
});

test('the filter rules: word starts, type, employer, clearance, and pay (with "lists no pay" kept apart)', () => {
  const s = (q) => ({ ...M.empty(), ...q });
  assert.ok(M.matches(row(), s({ q: 'mech north' })));
  assert.ok(!M.matches(row(), s({ q: 'chanic' })), 'only the start of a word');
  assert.ok(M.matches(row(), s({ q: 'Aircraft-STRUCTURES' })), 'case and punctuation are ignored');
  assert.ok(M.matches(row({ text: M.norm('Técnico de aeronaves') }), s({ q: 'tecnico' })), 'accents are ignored');
  assert.ok(M.matches(row(), s({ type: 'aircraft-mechanic', kind: 'contractor', employer: 'northrop-grumman' })));
  assert.ok(!M.matches(row(), s({ cleared: true })));
  assert.equal(M.check(row(), s({ pay: '60000' })), 'nopay');
  assert.equal(M.check(row({ pay: 50000 }), s({ pay: '60000' })), 'no');
  assert.equal(M.check(row({ pay: 62400 }), s({ pay: '60000' })), 'yes');
});

const employers = [{ id: 'kihomac', name: 'KIHOMAC', type: 'contractor', base: 'hill', jobsUrl: 'https://apply.workable.com/kihomac/' }];
const jobTypes = { types: [{ id: 'trades', name: 'Trades', match: ['machinist'] }] };

test('each opening keeps the same id from build to build, from its link or its title', () => {
  const e = employers[0];
  assert.equal(openingId(e, { title: 'A', url: 'https://x.com/1' }), openingId(e, { title: 'B', url: 'https://x.com/1' }));
  assert.notEqual(openingId(e, { title: 'A', url: 'https://x.com/1' }), openingId(e, { title: 'A', url: 'https://x.com/2' }));
  assert.match(openingId(e, { title: 'No link' }), /^[A-Za-z0-9_-]{12}$/);
  const rows = openingRows({ kihomac: [{ title: 'Machinist', url: 'https://x.com/1', pay: { min: 25, max: 30, per: 'hour' } }] }, employers, jobTypes, '2026-12-17');
  assert.match(renderOpeningRow(rows[0]), new RegExp(`data-id="${openingId(e, { url: 'https://x.com/1' })}"`));
});

test('openings.json carries what the filters need, and nothing more', () => {
  const rows = openingRows({ kihomac: [{ title: 'Machinist (Secret)', url: 'https://x.com/1', pay: { min: 25, max: 30, per: 'hour' } }, { title: 'Planner' }] }, employers, jobTypes, '2026-12-17');
  const d = openingsData(rows, '2026-12-17');
  assert.equal(d.checked, '2026-12-17');
  const m = d.openings.find((o) => o.t.startsWith('Machinist'));
  assert.deepEqual(Object.keys(m).sort(), ['c', 'e', 'id', 'k', 'n', 'p', 't', 'ty', 'x'].sort());
  assert.equal(m.p, 62400);
  assert.deepEqual(m.ty, ['trades']);
  // What the Saved page counts is exactly what the Openings page filter would show.
  const asRow = (o) => ({ text: o.x, types: o.ty, kind: o.k, employer: o.e, fresh: !!o.new, cleared: !!o.c, pay: o.p || 0 });
  assert.equal(d.openings.filter((o) => M.matches(asRow(o), M.parse('q=mach&pay=60000'))).length, 1);
});

test('the Saved page: noindex, never in the sitemap, and the privacy page says where saved items live', async () => {
  const site = JSON.parse(await read('data/site.json'));
  const html = renderSaved(site, await read('templates/saved.html'));
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.ok(!/\{\{\w+\}\}/.test(html));
  assert.match(html, /src="\.\.\/assets\/match\.js" defer><\/script>\n<script src="\.\.\/assets\/saved\.js" defer>/);
  const data = JSON.parse(await read('data/employers.json'));
  assert.ok(!sitemapPaths(data.bases, data.employers).some((p) => p.includes('saved')));
  assert.match(renderPrivacy(site, await read('templates/privacy.html')), /Saved jobs and searches:<\/strong> what you save is kept in your own browser/);
});

test('saved.js never writes stored text into the page as HTML', async () => {
  const js = await read('assets/saved.js');
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(js));
});
