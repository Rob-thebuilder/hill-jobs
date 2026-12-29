import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normUrl, employerNames, feedItems, pickStories, staleClaims, endOf, newsLinks, changedLinks, verifyLinks, readState, nextState, renderReport } from '../scripts/find-news.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const cfg = JSON.parse(await read('data/news-sources.json'));
const linkCfg = JSON.parse(await read('data/link-check.json'));
const news = JSON.parse(await read('data/news.json'));
const TODAY = new Date('2026-12-16T15:00:00Z');

test('settings: every feed is https with a name, and the patterns compile', () => {
  assert.ok(cfg.feeds.length >= 4);
  for (const f of cfg.feeds) {
    assert.ok(f.name && /^https:\/\//.test(f.url), f.name);
    assert.ok(f.checked === null || /^\d{4}-\d{2}$/.test(f.checked), `${f.name} checked`);
  }
  for (const k of ['hillPattern', 'topicPattern', 'placePattern', 'employerTopicPattern']) assert.doesNotThrow(() => new RegExp(cfg[k], 'i'), k);
  for (const f of cfg.feeds) if (f.linkPattern) assert.doesNotThrow(() => new RegExp(f.linkPattern, 'i'), `${f.name} linkPattern`);
});

test('a feed with a linkPattern keeps only matching links (DVIDS: news stories, not photos or videos)', () => {
  const dvids = cfg.feeds.find((f) => /dvidshub/.test(f.url));
  assert.ok(dvids, 'the DVIDS Hill feed is listed');
  const items = [
    { title: '309th MXSS team builds in-house capability to sustain critical Ogden ALC test equipment', url: 'https://www.dvidshub.net/news/579939/309th-mxss-team', date: '2026-11-20', summary: 'Hill AFB maintenance team.' },
    { title: '309th MXSS team builds in-house capability [Image 1 of 3]', url: 'https://www.dvidshub.net/image/10108743/309th-mxss-team', date: '2026-11-20', summary: 'Hill AFB maintenance team.' },
    { title: 'Angel Tree 2026', url: 'https://www.dvidshub.net/video/1033640/angel-tree-2026', date: '2026-12-17', summary: '' },
  ];
  assert.deepEqual(feedItems(items, dvids).map((i) => i.url), ['https://www.dvidshub.net/news/579939/309th-mxss-team']);
  assert.equal(feedItems(items, { name: 'KSL' }).length, 3, 'no linkPattern: every item');
  assert.match('Ogden ALC test equipment', new RegExp(cfg.hillPattern, 'i'), '"Ogden ALC" counts as Hill');
});

test('addresses compare without tracking parameters, www or a trailing slash', () => {
  assert.equal(normUrl('https://www.ksl.com/article/1/?utm_source=x#top'), normUrl('https://ksl.com/article/1'));
  assert.notEqual(normUrl('https://ksl.com/article/1?id=2'), normUrl('https://ksl.com/article/1?id=3'));
});

test('stories: Hill plus a topic, or a listed employer plus a nearby place and hiring news; old and known ones left out', () => {
  const names = employerNames([{ name: 'Williams International' }, { name: 'JT4' }, { name: 'Northrop Grumman (Sentinel)' }]);
  assert.deepEqual(names, ['Williams International', 'Northrop Grumman'], 'short names and parentheses dropped');
  const items = [
    { title: 'Hill Air Force Base breaks ground on new F-35 hangar', url: 'https://www.ksl.com/a/1', date: '2026-12-15', summary: '' },
    { title: 'Hill Air Force Base air show dates set', url: 'https://www.ksl.com/a/2', date: '2026-12-15', summary: 'Thunderbirds return.' },
    { title: 'Northrop Grumman adds 200 jobs in Roy', url: 'https://www.ksl.com/a/3', date: '2026-12-14', summary: '' },
    { title: 'Northrop Grumman wins Navy deal', url: 'https://www.ksl.com/a/4', date: '2026-12-14', summary: 'In California.' },
    { title: 'Hill AFB hiring event', url: 'https://www.ksl.com/a/5', date: '2026-11-01', summary: '' },
    { title: 'Hill AFB job fair returns', url: 'https://www.ksl.com/already-posted/', date: '2026-12-15', summary: '' },
  ];
  const out = pickStories(items, 'KSL', cfg, { names, known: new Set([normUrl('https://ksl.com/already-posted')]), today: TODAY });
  assert.deepEqual(out.map((i) => [i.url, i.why]), [['https://www.ksl.com/a/1', 'Hill'], ['https://www.ksl.com/a/3', 'Northrop Grumman']]);
  assert.equal(out[0].who, 'KSL');
});

test('date phrases end on the right day', () => {
  assert.equal(endOf('fall', 2026), '2026-12-21');
  assert.equal(endOf('winter', 2026), '2027-03-20');
  assert.equal(endOf('February', 2028), '2028-02-29');
  assert.equal(endOf(undefined, 2026), '2026-12-31');
});

test('news lines that look ahead to a date that has passed are flagged', () => {
  const items = [
    { id: 'draper', headline: 'Draper building', date: '2025-08-01', summary: 'Draper started a building. It was scheduled to finish in fall 2026.', jobs: '' },
    { id: 'williams', headline: 'Williams', date: '2025-03-12', summary: 'Williams has been in Ogden since 1978 and will add jobs.', jobs: '' },
    { id: 'future', headline: 'Later', date: '2026-12-01', summary: 'The hangar will open in spring 2027.', jobs: '' },
  ];
  assert.deepEqual(staleClaims(items, '2026-12-16'), [], 'fall 2026 has not ended on Dec 16; 1978 is history; 2027 is ahead');
  const later = staleClaims(items, '2026-12-22');
  assert.deepEqual(later.map((s) => [s.id, s.by]), [['draper', '2026-12-21']]);
  assert.match(later[0].sentence, /scheduled to finish in fall 2026/);
  assert.doesNotThrow(() => staleClaims(news.items, '2026-12-16'), 'the real news file reads fine');
});

test('news links: url and sourceUrl, each address once per item; only new or changed ones for a pull request', () => {
  const items = [
    { id: 'a', headline: 'A', url: 'https://x.gov/1', sourceUrl: 'https://x.gov/1' },
    { id: 'b', headline: 'B', url: null, sourceUrl: 'https://y.gov/2' },
  ];
  assert.deepEqual(newsLinks(items).map((l) => `${l.id} ${l.field}`), ['a url', 'b sourceUrl']);
  const base = [{ id: 'a', headline: 'A', url: 'https://x.gov/1', sourceUrl: 'https://x.gov/1' }];
  assert.deepEqual(changedLinks(items, base).map((l) => l.id), ['b']);
  assert.equal(changedLinks(items, null).length, 2);
  const moved = [{ ...items[0], url: 'https://x.gov/new' }, items[1]];
  assert.deepEqual(changedLinks(moved, items).map((l) => l.url), ['https://x.gov/new']);
});

test('verifying links: OK, BLOCKED (bot refused) or BROKEN, using the link-check settings', async () => {
  const fake = async (url) => (url.includes('dead') ? { status: 404, finalUrl: url } : url.includes('af.mil') ? { status: 403, finalUrl: url } : { status: 200, finalUrl: url });
  const out = await verifyLinks([{ url: 'https://ok.gov/' }, { url: 'https://dead.gov/' }, { url: 'https://www.hill.af.mil/x' }], linkCfg, { check: fake });
  assert.deepEqual(out.map((r) => r.verdict), ['OK', 'BROKEN', 'BLOCKED']);
});

test('state remembers what was shown, for 90 days', () => {
  const state = nextState({ old: '2026-08-01', keep: '2026-12-01' }, ['new'], '2026-12-16');
  assert.deepEqual(state, { keep: '2026-12-01', new: '2026-12-16' });
  const md = renderReport({ date: '2026-12-16', stories: [{ date: '2026-12-15', who: 'KSL', text: 'Hill | <b>x</b> @someone', why: 'Hill', url: 'https://ksl.com/a/1' }], broken: [{ id: 'w', headline: 'W', field: 'url', url: 'https://x.gov/1', status: 404 }], state });
  assert.deepEqual(readState(md), state);
  assert.match(md, /## New stories, link checked \(1\)/);
  assert.match(md, /Hill \\\| bx\/b &#64;someone/, 'feed text is neutralized');
  assert.match(md, /## Broken links on the News page \(1\)/);
});

test('workflows: daily watch opens an issue only when something is new; pull requests re-check news links', async () => {
  const watch = await read('.github/workflows/news-watch.yml');
  assert.match(watch, /cron: '25 14 \* \* \*'/);
  assert.match(watch, /issues: write/);
  assert.match(watch, /contents: read/);
  assert.ok(!/contents: write/.test(watch));
  assert.match(watch, /if \[ "\$total" -gt 0 \]/);
  assert.match(watch, /node scripts\/find-news\.mjs --report watch\.md --count count\.txt --prev last-issue\.md/);
  const links = await read('.github/workflows/news-links.yml');
  assert.match(links, /pull_request:\n\s+paths:\n\s+- 'data\/news\.json'/);
  assert.match(links, /node scripts\/find-news\.mjs --verify data\/news\.json --base base-news\.json/);
  assert.ok(!/secrets\./.test(links), 'no secrets in a pull-request check');
  for (const yml of [watch, links]) {
    for (const m of yml.matchAll(/uses: (\S+)/g)) assert.match(m[1], /@[0-9a-f]{40}$/, `${m[1]} pinned`);
    assert.match(yml, /persist-credentials: false/);
  }
});

test('a crafted feed link cannot end the Markdown link or hide text in the issue', () => {
  const md = renderReport({ date: '2026-12-28', stories: [{ date: '2026-12-27', who: 'KSL', text: 'Hill story', why: 'Hill', url: 'https://ksl.com/a/1)<!--hidden-->[x](https://evil.example' }], state: {} });
  assert.ok(!md.replace(/<!-- news-watch-state [^\n]*-->/, '').includes('<!--'), md);
  assert.ok(md.includes('[open](https://ksl.com/a/1%29%3C!--hidden--%3E%5Bx%5D%28https://evil.example)'), 'same link, encoded');
  assert.ok(!/\]\(https:\/\/evil/.test(md));
});
