// Weekly Construction watch (scripts/find-construction.mjs): sources, filters, and a public issue with no dollar figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  constructionBody, fromUsaspending, samUrl, samItems, parseFeed, newsItems, matchCards, readState, nextState, renderReport,
} from '../scripts/find-construction.mjs';

const read = async (rel) => JSON.parse(await readFile(new URL(`../${rel}`, import.meta.url), 'utf8'));
const cfg = await read('data/construction-sources.json');
const { projects } = await read('data/construction.json');
const today = new Date('2026-12-07T15:00:00Z');

test('settings: https feeds, patterns that compile, and watch words only for cards that exist', () => {
  for (const f of cfg.feeds) assert.match(f.url, /^https:\/\//, f.name);
  new RegExp(cfg.hillPattern, 'i');
  new RegExp(cfg.buildPattern, 'i');
  const ids = new Set(projects.map((p) => p.id));
  for (const [id, words] of Object.entries(cfg.watch)) {
    assert.ok(ids.has(id), `watch: "${id}" is not a construction.json id`);
    assert.ok(words.length && words.every((w) => w === w.toLowerCase()), id);
  }
});

test('USAspending: construction PSC groups only, performed at Hill, and only contracts that started in the window', async () => {
  const body = constructionBody(cfg.usaspending, today);
  assert.deepEqual(body.filters.psc_codes, { require: [['Service', 'Y'], ['Service', 'Z']] });
  assert.deepEqual(body.filters.place_of_performance_locations, [{ country: 'USA', state: 'UT', zip: '84056' }]);
  const start = body.filters.time_period[0].start_date;
  const sent = [];
  const post = async (url, b) => {
    sent.push(b);
    return { results: [
      { 'Recipient Name': 'NEW BUILDER LLC', 'Start Date': '2026-10-01', Description: 'HANGAR CONSTRUCTION, CEILING $12,500,000.00', 'Award ID': 'W1', generated_internal_id: 'CONT_AWD_W1' },
      { 'Recipient Name': 'OLD CO', 'Start Date': '2019-01-01', Description: 'modified this year, started long ago', 'Award ID': 'W2' },
    ], page_metadata: { hasNext: false } };
  };
  const rows = await fromUsaspending(cfg.usaspending, post, today);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].page, 1);
  assert.ok('2026-10-01' >= start);
  assert.deepEqual(rows.map((r) => r.who), ['NEW BUILDER LLC']);
  assert.equal(rows[0].url, 'https://www.usaspending.gov/award/CONT_AWD_W1');
});

test('SAM.gov: the URL never carries the key, and only construction-type notices are kept', () => {
  const u = samUrl(cfg.sam, today);
  assert.equal(u.origin + u.pathname, 'https://api.sam.gov/opportunities/v2/search');
  assert.equal(u.searchParams.get('zip'), '84056');
  assert.equal(u.searchParams.get('postedTo'), '12/07/2026');
  assert.equal(u.searchParams.get('postedFrom'), '11/23/2026');
  assert.ok(!u.searchParams.has('api_key'));
  const items = samItems({ opportunitiesData: [
    { noticeId: 'a1', title: 'F-35 Maintenance Hangar', type: 'Presolicitation', naicsCode: '236220', postedDate: '2026-12-01', uiLink: 'https://sam.gov/opp/a1/view' },
    { noticeId: 'a2', title: 'Office supplies', type: 'Solicitation', naicsCode: '424120', postedDate: '2026-12-02', uiLink: 'https://sam.gov/opp/a2/view' },
    { noticeId: 'a3', title: 'Design services', type: 'Sources Sought', naicsCode: '541330', postedDate: '2026-12-03', uiLink: 'https://evil.example/x' },
  ] }, cfg.sam);
  assert.deepEqual(items.map((i) => i.text), ['F-35 Maintenance Hangar', 'Design services']);
  assert.equal(items[1].url, 'https://sam.gov/search/?index=opp', 'only sam.gov links');
});

const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>News</title>
<item><title><![CDATA[Hill Air Force Base breaks ground on new F-35 hangar]]></title><link>https://news.example/a</link><pubDate>Tue, 01 Dec 2026 12:00:00 +0000</pubDate><description>&lt;p&gt;The East Campus grows.&lt;/p&gt;</description></item>
<item><title>Hill AFB airman wins award</title><link>https://news.example/b</link><pubDate>Tue, 01 Dec 2026 12:00:00 +0000</pubDate></item>
<item><title>New hangar in Denver</title><link>https://news.example/c</link><pubDate>Tue, 01 Dec 2026 12:00:00 +0000</pubDate></item>
<item><title>Old: Falcon Hill ribbon cutting</title><link>https://news.example/d</link><pubDate>Mon, 01 Jun 2026 12:00:00 +0000</pubDate></item>
</channel></rss>`;
const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Draper building at Falcon Hill opens</title><link rel="alternate" href="https://news.example/e"/><updated>2026-12-03T10:00:00Z</updated><summary>New facility for 100 engineers.</summary></entry></feed>`;

test('news: RSS and Atom are read; only recent stories about Hill and building are kept', () => {
  const rss = parseFeed(RSS);
  assert.equal(rss.length, 4);
  assert.equal(rss[0].title, 'Hill Air Force Base breaks ground on new F-35 hangar');
  assert.equal(rss[0].summary, 'The East Campus grows.');
  assert.equal(rss[0].date, '2026-12-01');
  const kept = newsItems(rss, 'Test News', cfg, today);
  assert.deepEqual(kept.map((i) => i.url), ['https://news.example/a'], 'not the award story, not Denver, not June');
  const atom = newsItems(parseFeed(ATOM), 'Atom News', cfg, today);
  assert.deepEqual(atom.map((i) => [i.url, i.date]), [['https://news.example/e', '2026-12-03']]);
  assert.deepEqual(matchCards(kept[0], cfg.watch), ['east-campus', 'f35-hangar-composite']);
  assert.deepEqual(matchCards(atom[0], cfg.watch), ['draper-falcon-hill']);
});

test('the public issue: no dollar figures, no links whose address states an amount, no markup or @mentions from feeds', () => {
  const md = renderReport({
    date: '2026-12-07',
    contracts: [{ key: 'usa:W1', date: '2026-10-01', who: 'NEW BUILDER LLC', text: 'HANGAR CONSTRUCTION, CEILING $12,500,000.00', url: 'https://www.usaspending.gov/award/X' }],
    news: [
      { key: 'news:1', date: '2026-12-01', who: 'Feed', text: 'Builder wins $219M hangar job, 1.2 billion campus', url: 'https://news.example/builder-wins-219-million-hangar' },
      { key: 'news:2', date: '2026-12-02', who: 'Feed', text: 'Hello @rob-thebuilder [click](https://evil.example) <script>x</script> | pipe', url: 'https://news.example/ok' },
    ],
    samOn: false,
    failed: { 'Utah Business feed': 'HTTP 403' },
    watch: cfg.watch,
    state: { 'usa:W1': '2026-12-07' },
  });
  assert.ok(!/\$\s?\d|\d\s?(million|billion)\b/i.test(md), md);
  assert.ok(!md.includes('219-million'));
  assert.match(md, /\(link left out: its address states an amount\)/);
  assert.ok(!md.includes('@rob-thebuilder') && md.includes('&#64;rob-thebuilder'));
  assert.ok(!md.includes('<script>') && !md.includes('[click](') && md.includes('\\|'));
  assert.match(md, /SAM\.gov notices .* `SAM_API_KEY` Actions secret/);
  assert.match(md, /## Sources that failed\n- Utah Business feed: HTTP 403/);
  assert.deepEqual(readState(md), { 'usa:W1': '2026-12-07' });
});

test('memory: an item is new only once, and entries older than a year are dropped', () => {
  const prev = { 'news:old': '2025-11-01', 'news:kept': '2026-06-01' };
  const next = nextState(prev, [{ key: 'news:new' }, { key: 'news:kept' }], '2026-12-07');
  assert.deepEqual(next, { 'news:kept': '2026-06-01', 'news:new': '2026-12-07' });
  assert.deepEqual(readState('no state here'), {});
  assert.deepEqual(readState('<!-- construction-watch-state {bad json} -->'), {});
});
