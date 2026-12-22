import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comparePages, pickPages, renderReport } from '../scripts/pr-screenshots.mjs';

const tree = (o) => new Map(Object.entries(o).map(([k, v]) => [k, Buffer.from(v)]));

test('comparePages finds changed, new and removed pages, and shared file changes', () => {
  const before = tree({ 'index.html': 'a', 'news/index.html': 'n', 'old/index.html': 'o', 'assets/styles.css': 'x' });
  const after = tree({ 'index.html': 'a', 'news/index.html': 'N', 'new/index.html': 'w', 'assets/styles.css': 'x' });
  assert.deepEqual(comparePages(before, after), { changed: ['new/', 'news/'], removed: ['old/'], shared: false });
  after.set('assets/styles.css', Buffer.from('y'));
  assert.equal(comparePages(before, after).shared, true);
});

test('pickPages takes one of each kind first and respects the limit', () => {
  const changed = ['about/', 'employers/a/', 'employers/b/', 'employers/c/', 'news/'];
  const all = tree(Object.fromEntries(changed.map((p) => [`${p}index.html`, ''])));
  const picked = pickPages({ changed, shared: false }, all, { max: 3 });
  assert.deepEqual([...picked].sort(), ['about/', 'employers/a/', 'news/']);
  assert.equal(pickPages({ changed, shared: false }, all).length, 5);
});

test('pickPages adds key pages only for a shared change or a sample', () => {
  const all = tree({ 'index.html': '', 'news/index.html': '' });
  assert.deepEqual(pickPages({ changed: [], shared: false }, all), []);
  assert.deepEqual(pickPages({ changed: [], shared: true }, all), ['', 'news/']);
  assert.deepEqual(pickPages({ changed: [], shared: false }, all, { sample: true }), ['', 'news/']);
});

test('renderReport escapes page names, marks new pages and lists the rest', () => {
  const html = renderReport({
    shots: [{ page: 'x<script>/', sizes: [{ name: 'Phone', before: null, after: 'QUJD' }] }],
    changed: ['x<script>/', 'about/'],
    removed: ['gone/'],
  });
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('This page is new.'));
  assert.match(html, /Changed pages not pictured \(1\)/);
  assert.match(html, /Pages removed \(1\)/);
});
