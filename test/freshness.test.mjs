import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pageText, checkText, runWatch, dueReminders, staleListings, renderReport, setFetch } from '../scripts/check-freshness.mjs';

const read = async (rel) => JSON.parse(await readFile(new URL(`../${rel}`, import.meta.url), 'utf8'));
const config = await read('data/freshness.json');

test('pageText drops tags and scripts, decodes entities and evens out quotes, dashes and spaces', () => {
  const html = '<p>Currently, the <b>Significant&nbsp;Disability (SD)</b>\n and Disability (D) priority categories are closed.</p><script>var x="closed";</script><p>It&#8217;s &amp; 1&ndash;866</p>';
  const t = pageText(html);
  assert.ok(t.includes('significant disability (sd) and disability (d) priority categories are closed'));
  assert.ok(!t.includes('var x'));
  assert.ok(t.includes("it's & 1-866"));
});

test('checkText: missing "expect" phrases and present "alarm" phrases both mean changed', () => {
  const item = { expect: ['Categories are closed'], alarm: ['announcement has closed'] };
  assert.equal(checkText(item, pageText('<p>categories are CLOSED</p>')).status, 'ok');
  assert.deepEqual(checkText(item, pageText('<p>categories are open</p>')).missing, ['Categories are closed']);
  assert.deepEqual(checkText(item, pageText('categories are closed. This job announcement has closed')).found, ['announcement has closed']);
});

test('runWatch: ok, changed, gone (404) and unreachable (5xx after a retry)', { timeout: 20_000 }, async () => {
  const calls = {};
  setFetch(async (url) => {
    calls[url] = (calls[url] || 0) + 1;
    const page = (status, body) => ({ ok: status < 400, status, text: async () => body });
    if (url.endsWith('/ok')) return page(200, '<p>Still closed for now</p>');
    if (url.endsWith('/changed')) return page(200, '<p>Now open to everyone</p>');
    if (url.endsWith('/gone')) return page(404, 'nope');
    return page(503, 'down');
  });
  const w = (id) => ({ id, what: id, url: `https://example.gov/${id}`, expect: ['closed for now'], update: 'x' });
  const r = await runWatch([w('ok'), w('changed'), w('gone'), w('down')]);
  setFetch((...a) => fetch(...a));
  assert.deepEqual(r.map((x) => x.status), ['ok', 'changed', 'gone', 'unreachable']);
  assert.match(r[1].detail, /no longer says "closed for now"/);
  assert.equal(calls['https://example.gov/gone'], 1, 'a 404 is not retried');
  assert.equal(calls['https://example.gov/down'], 2, 'a server error is retried once');
});

test('dueReminders: due on or after "next"; the resume checker reminder only while it is in preview', () => {
  const rem = [
    { id: 'a', next: '2027-01-15' },
    { id: 'b', next: '2026-12-14', onlyIf: 'resumeCheck:preview' },
  ];
  assert.deepEqual(dueReminders(rem, '2027-01-14', { resumeCheck: { status: 'preview' } }).map((r) => r.id), ['b']);
  assert.deepEqual(dueReminders(rem, '2027-01-15', { resumeCheck: { status: 'live' } }).map((r) => r.id), ['a']);
  assert.deepEqual(dueReminders(rem, '2026-12-01', { resumeCheck: { status: 'preview' } }), []);
});

test('staleListings: older than the limit for its file, oldest first; files without a limit are ignored', () => {
  const files = {
    resources: [{ id: 'new', name: 'New', verified: '2026-11' }, { id: 'old', name: 'Old', verified: '2026-05' }, { id: 'older', name: 'Older', verified: '2025-12' }],
    events: [{ id: 'e', verified: '2020-01' }],
  };
  const s = staleListings(files, { resources: 6 }, '2026-12-05');
  assert.deepEqual(s.map((x) => x.id), ['older', 'old']);
  assert.equal(s[1].age, 7);
});

test('renderReport: unreachable pages alone do not open the issue; anything else does', () => {
  const item = { what: 'Page', url: 'https://example.gov/p', update: 'the guide' };
  const quiet = renderReport({ watch: [{ item, status: 'unreachable', detail: 'HTTP 403' }, { item, status: 'ok' }], today: '2026-12-07' });
  assert.equal(quiet.needsLook, false);
  assert.match(quiet.body, /Couldn't check automatically \(1\)/);
  const loud = renderReport({
    watch: [{ item, status: 'changed', detail: 'no longer says "x"' }],
    due: [{ what: 'Pay tables', next: '2027-01-15', everyMonths: 12, how: 'Update them.' }],
    stale: [{ file: 'resources', id: 'r', name: 'R', verified: '2026-01', age: 11 }],
    today: '2027-01-18',
  });
  assert.equal(loud.needsLook, true);
  assert.match(loud.body, /- \[ \] \*\*Page\*\*: no longer says "x"\. \[Open the page\]\(https:\/\/example\.gov\/p\)\n  Update: the guide/);
  assert.match(loud.body, /Pay tables\*\* \(due 2027-01-15\)\. Update them\. Then move `next`/);
  assert.match(loud.body, /R \(`data\/resources\.json`, id `r`\): last verified Jan 2026/);
});

test('data/freshness.json: well-formed watch list, reminders and stale limits', () => {
  const ids = new Set();
  for (const w of config.watch) {
    assert.ok(/^[a-z0-9-]+$/.test(w.id) && !ids.has(w.id), `bad or duplicate id ${w.id}`);
    ids.add(w.id);
    assert.match(w.url, /^https:\/\//, w.id);
    assert.ok(w.what && w.update, `${w.id}: what and update are required`);
    assert.ok((w.expect || []).length + (w.alarm || []).length > 0, `${w.id}: needs expect or alarm phrases`);
  }
  for (const r of config.reminders) {
    assert.ok(/^[a-z0-9-]+$/.test(r.id) && !ids.has(r.id), `bad or duplicate id ${r.id}`);
    ids.add(r.id);
    assert.match(r.next, /^\d{4}-\d{2}-\d{2}$/, r.id);
    assert.ok(Number.isInteger(r.everyMonths) && r.everyMonths > 0, r.id);
    assert.ok(r.what && r.how, r.id);
    if (r.onlyIf) assert.equal(r.onlyIf, 'resumeCheck:preview');
  }
  for (const [file, n] of Object.entries(config.stale)) {
    assert.ok(['employers', 'resources', 'programs', 'training', 'nearby'].includes(file), file);
    assert.ok(Number.isInteger(n) && n > 0);
  }
});

test('every watched page is one the site cites or links to', async () => {
  const sources = await readFile(new URL('../data/GUIDE-SOURCES.md', import.meta.url), 'utf8');
  const extra = [await readFile(new URL('../templates/resume-check.html', import.meta.url), 'utf8'), await readFile(new URL('../data/RESUME-CHECK-REVIEW.md', import.meta.url), 'utf8'), JSON.stringify(await read('data/programs.json')), JSON.stringify(await read('data/resources.json'))].join('\n');
  for (const w of config.watch) assert.ok(sources.includes(w.url) || extra.includes(w.url), `${w.id}: ${w.url} isn't cited anywhere`);
});
