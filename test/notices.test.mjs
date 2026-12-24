import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateNotices, activeNotices, boardNoticeLine } from '../scripts/build.mjs';
import { collectLinks } from '../scripts/check-links.mjs';

const employers = JSON.parse(readFileSync(new URL('../data/employers.json', import.meta.url))).employers;
const file = JSON.parse(readFileSync(new URL('../data/notices.json', import.meta.url)));
const good = { id: 'x', text: 'Board down.', linkText: 'Status', employers: ['axient'], sourceUrl: 'https://status.example.com/', checked: '2026-12-24', until: '2027-01-05' };

test('notices.json is valid against the employer list', () => {
  assert.deepEqual(validateNotices(file, employers), []);
});

test('a notice needs known employers, an https source and an end date', () => {
  assert.deepEqual(validateNotices({ notices: [good] }, employers), []);
  assert.ok(validateNotices({ notices: [{ ...good, employers: ['nobody'] }] }, employers).some((e) => /unknown employer/.test(e)));
  assert.ok(validateNotices({ notices: [{ ...good, sourceUrl: 'http://x.com' }] }, employers).some((e) => /https/.test(e)));
  assert.ok(validateNotices({ notices: [{ ...good, until: '2026-12-01' }] }, employers).some((e) => /before checked/.test(e)));
  assert.ok(validateNotices({ notices: [{ ...good, extra: 1 }] }, employers).some((e) => /unknown field/.test(e)));
});

test('a notice shows from its checked date through its until date, then drops out', () => {
  const f = { notices: [good] };
  assert.equal(activeNotices(f, '2026-12-23').size, 0);
  assert.equal(activeNotices(f, '2026-12-24').get('axient').id, 'x');
  assert.equal(activeNotices(f, '2027-01-05').size, 1);
  assert.equal(activeNotices(f, '2027-01-06').size, 0);
});

test('the notice line is escaped, links its source in a new tab, and is empty without a notice', () => {
  assert.equal(boardNoticeLine({}), '');
  const html = boardNoticeLine({ boardNotice: { ...good, text: 'Down <b>now</b>' } });
  assert.match(html, /^<p class="board-notice" role="note">Down &lt;b&gt;now&lt;\/b&gt; <a href="https:\/\/status\.example\.com\/" target="_blank" rel="noopener">Status/);
});

test('the link check covers each notice source', () => {
  const links = collectLinks({ notices: [good] });
  assert.deepEqual(links.map((l) => [l.field, l.url]), [['board notice', 'https://status.example.com/']]);
});
