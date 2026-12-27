// Weekly Construction watch (scripts/find-construction.mjs): sources, filters, and a public issue with no dollar figures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { deflateRawSync } from 'node:zlib';
import {
  constructionBody, fromUsaspending, samUrls, samItems, fromSam, parseFeed, newsItems, matchCards, readState, nextState, renderReport,
  findDate, midaMeetings, midaNotice, docxParagraphs, minutesLines, fromMida,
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
  assert.deepEqual(rows.map((r) => r.key), ['usa:W1']);
  assert.ok(!JSON.stringify(rows).includes('NEW BUILDER'), 'the winner is dropped as soon as the row is read');
  assert.equal(rows[0].url, 'https://www.usaspending.gov/award/CONT_AWD_W1');
});

const notice = (o) => ({ type: 'Presolicitation', naicsCode: '236220', postedDate: '2026-12-01', uiLink: `https://sam.gov/opp/${o.noticeId}/view`, ...o });
const utah = { state: { code: 'UT', name: 'Utah' } };

test('SAM.gov: two searches (Utah, and "Hill" in the title), and the URLs never carry the key', () => {
  const urls = samUrls(cfg.sam, today);
  assert.deepEqual(urls.map((u) => [u.searchParams.get('state'), u.searchParams.get('title')]), [['UT', null], [null, 'Hill']]);
  for (const u of urls) {
    assert.equal(u.origin + u.pathname, 'https://api.sam.gov/opportunities/v2/search');
    assert.equal(u.searchParams.get('postedTo'), '12/07/2026');
    assert.equal(u.searchParams.get('postedFrom'), '11/23/2026');
    assert.ok(!u.searchParams.has('api_key') && !u.searchParams.has('zip'));
  }
});

test('SAM.gov: Hill is recognized by ZIP, city, title or on-base office, and other places are left out', () => {
  const ids = (list) => samItems(list, cfg.sam, cfg.hillPattern).map((i) => i.key);
  assert.deepEqual(ids([
    notice({ noticeId: 'zip', title: 'F-35 Maintenance Hangar', placeOfPerformance: { ...utah, zip: '84056-5820' } }),
    notice({ noticeId: 'city', title: 'Repair roof', placeOfPerformance: { ...utah, city: { name: 'Hill AFB' } } }),
    notice({ noticeId: 'title', title: 'Hill Air Force Base Gate Design', naicsCode: '541330' }),
    notice({ noticeId: 'office', title: 'Pave lot B', placeOfPerformance: utah, officeAddress: { zipcode: '84056-5820', city: 'HILL AFB', state: 'UT' } }),
  ]), ['sam:zip', 'sam:city', 'sam:title', 'sam:office']);
  assert.deepEqual(ids([
    notice({ noticeId: 'slc', title: 'VA clinic', placeOfPerformance: { ...utah, zip: '84148', city: { name: 'Salt Lake City' } } }),
    notice({ noticeId: 'capitol', title: 'Capitol Hill office renovation' }),
    notice({ noticeId: 'elsewhere', title: 'Missile site repair', placeOfPerformance: { state: { code: 'MT' } }, officeAddress: { zipcode: '84056', city: 'HILL AFB' } }),
    notice({ noticeId: 'blank', title: 'Repair roof', placeOfPerformance: null, officeAddress: null }),
  ]), []);
});

test('SAM.gov: only construction and design notices, no award notices, and only sam.gov links', () => {
  const at = { placeOfPerformance: { ...utah, zip: '84056' } };
  const items = samItems([
    notice({ ...at, noticeId: 'b1', title: 'Office supplies', type: 'Solicitation', naicsCode: '424120' }),
    notice({ ...at, noticeId: 'b2', title: 'Awarded hangar', type: 'Award Notice', baseType: 'Solicitation' }),
    notice({ ...at, noticeId: 'b3', title: 'Combined', type: 'Combined Synopsis/Solicitation' }),
    notice({ ...at, noticeId: 'b4', title: 'Design services', type: 'Sources Sought', naicsCode: '541330', uiLink: 'https://evil.example/x' }),
  ], cfg.sam, cfg.hillPattern);
  assert.deepEqual(items.map((i) => i.text), ['Combined', 'Design services']);
  assert.equal(items[1].url, 'https://sam.gov/search/?index=opp');
});

test('SAM.gov: a notice in both searches is listed once, and a bad or cut-off answer is a failure, not a 0', async () => {
  const hill = notice({ noticeId: 'c1', title: 'Hill AFB hangar', placeOfPerformance: { ...utah, zip: '84056' } });
  const other = notice({ noticeId: 'c2', title: 'VA clinic', placeOfPerformance: { ...utah, zip: '84148' } });
  const both = await fromSam(cfg.sam, cfg.hillPattern, async (u) => {
    const list = u.searchParams.has('state') ? [hill, other] : [hill];
    return { totalRecords: list.length, opportunitiesData: list };
  }, today);
  assert.deepEqual([both.items.map((i) => i.key), both.checked], [['sam:c1'], 2]);
  assert.deepEqual(await fromSam(cfg.sam, cfg.hillPattern, async () => ({ totalRecords: 0 }), today), { items: [], checked: 0 });
  await assert.rejects(fromSam(cfg.sam, cfg.hillPattern, async () => ({ error: 'x' }), today), /no list of notices/);
  await assert.rejects(fromSam(cfg.sam, cfg.hillPattern, async () => ({ totalRecords: 5, opportunitiesData: [hill] }), today), /only 1 of 5/);
});

test('SAM.gov: the report names the source, and tells "nothing at Hill" from "nothing sent" and "could not be read"', () => {
  const report = (o) => renderReport({ date: '2026-12-07', samOn: true, watch: cfg.watch, ...o });
  assert.match(report({ samChecked: 42 }), /## Upcoming construction notices \(0\)\nFrom SAM\.gov: .*Read 42 notices posted in the last 14 days.*\nNothing new\./);
  assert.match(report({ samChecked: 0 }), /From SAM\.gov: .*sent no notices at all/);
  const failed = report({ failed: { 'SAM.gov': 'HTTP 403' } });
  assert.match(failed, /## Upcoming construction notices \(not read\)\nFrom SAM\.gov, which could not be read this time/);
  const one = report({ samChecked: 42, notices: [{ key: 'sam:c1', date: '2026-12-01', who: 'Presolicitation', text: 'Hill AFB hangar', url: 'https://sam.gov/opp/c1/view' }] });
  assert.match(one, /From SAM\.gov: .*\n\| Posted \| Type/);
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
    contracts: [{ key: 'usa:W1', date: '2026-10-01', who: 'NEW BUILDER LLC', // even if a name got this far
      text: 'HANGAR CONSTRUCTION, CEILING $12,500,000.00', url: 'https://www.usaspending.gov/award/X' }],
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
  assert.ok(!md.includes('NEW BUILDER'), 'contract winners stay out of the public issue');
  assert.match(md, /\| Started \| What \| About card \| Link \|\n\|---\|---\|---\|---\|\n\| 2026-10-01 \| HANGAR CONSTRUCTION/);
  assert.ok(!md.includes('219-million'));
  assert.match(md, /\(link left out: its address states an amount\)/);
  assert.ok(!md.includes('@rob-thebuilder') && md.includes('&#64;rob-thebuilder'));
  assert.ok(!md.includes('<script>') && !md.includes('[click](') && md.includes('\\|'));
  assert.match(md, /SAM\.gov notices .* `SAM_API_KEY` Actions secret/);
  assert.match(md, /## Sources that failed\n- Utah Business feed: HTTP 403/);
  assert.deepEqual(readState(md), { 'usa:W1': '2026-12-07' });
});

// ---------- MIDA board (Falcon Hill) ----------

const BODY_URL = 'https://www.utah.gov/pmn/sitemap/publicbody/1077.html';
const BODY_HTML = `<html><body><h1>MIDA Board</h1>
<h2>Upcoming Notices</h2>
<div><a href="/pmn/sitemap/notice/1130865.html">NOTICE OF ANNUAL MEETING SCHEDULE FOR 2027</a> 2027/01/01 12:01 AM</div>
<div><a href="/pmn/sitemap/notice/1129759.html">MIDA Board Meeting</a> 2026/12/15 09:00 AM</div>
<h2>Past Notices</h2>
<div><a href="https://www.utah.gov/pmn/sitemap/notice/1121611.html">MIDA Board Meeting</a> 2026/11/10 09:30 AM</div>
<div><a href="/pmn/sitemap/notice/1117157.html">MIDA Board Meeting</a> 2026/10/22 09:00 AM</div>
<div><a href="/pmn/sitemap/notice/1000001.html">MIDA Board Meeting</a> 2026/06/01 09:00 AM</div>
<div><a href="https://evil.example/pmn/sitemap/notice/9.html">MIDA Board Meeting</a></div>
</body></html>`;
const noticeHtml = (id, date, extra = '') => `<html><body><h1>MIDA Board Meeting</h1>
<p>Event Start Date &amp; Time: ${date}</p>
<ol><li>Review and approval of minutes</li><li>Resolution 2026-31: Davis County funding for the Falcon Hill South End Frontage Road Project</li>
<li>Resolution 2026-26: Military Recreation Facility Project Area fees</li></ol>
<a href="/pmn/files/${id}1.pdf">${date.replaceAll('/', '.')} MIDA Board Meeting Packet.pdf</a>
<a href="/pmn/files/${id}2.m4a">Audio Recording.m4a</a>
<a href="https://evil.example/pmn/files/3.pdf">Not the state's file</a>
${extra}</body></html>`;

// A tiny .docx: a zip holding word/document.xml, compressed the way Word does (deflate).
function docx(paragraphs) {
  const xml = Buffer.from(`<?xml version="1.0"?><w:document><w:body>${paragraphs.map((p) => `<w:p><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`).join('')}</w:body></w:document>`);
  const data = deflateRawSync(xml);
  const name = Buffer.from('word/document.xml');
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(xml.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(xml.length, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(0, 42);
  const cdStart = local.length + name.length + data.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(central.length + name.length, 12); end.writeUInt32LE(cdStart, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}
const MINUTES = [
  'Minutes of the MIDA Board, October 22, 2026',
  'Falcon Hill Project Area update',
  'Footings are in the ground for the 6-story, 275,000 sq. ft. tower at the Roy Innovation Center, targeting delivery in April 2028.',
  'The board thanked staff.',
  'Phase 1 (54,000 sq. ft.) is expected to be 100% leased by yearend. Budget about $7.27 million.',
  'Military Recreation Facility Project Area update',
  'The hotel construction is on schedule.',
];

test('MIDA: dates in the forms the notices use', () => {
  assert.equal(findDate('MIDA Board Meeting 2026/12/15 09:00 AM'), '2026-12-15');
  assert.equal(findDate('2026.10.22 MIDA Board Meeting Packet.pdf'), '2026-10-22');
  assert.equal(findDate('Posted October 20, 2026; meeting 2026/10/22'), '2026-10-20', 'the first date in the text');
  assert.equal(findDate('on 1/5/2027'), '2027-01-05');
  assert.equal(findDate('no date'), '');
});

test('MIDA: meetings from the board page, without the yearly schedule or links off the state site', () => {
  const m = midaMeetings(BODY_HTML, BODY_URL);
  assert.deepEqual(m.map((x) => [x.id, x.date]), [['1129759', '2026-12-15'], ['1121611', '2026-11-10'], ['1117157', '2026-10-22'], ['1000001', '2026-06-01']]);
  assert.equal(m[0].url, 'https://www.utah.gov/pmn/sitemap/notice/1129759.html');
});

test('MIDA: a notice gives its files (no audio, state site only) and the Falcon Hill agenda lines', () => {
  const n = midaNotice(noticeHtml('55', '2026/12/15'), 'https://www.utah.gov/pmn/sitemap/notice/1129759.html', cfg.mida);
  assert.deepEqual(n.files.map((f) => [f.url, f.ext]), [['https://www.utah.gov/pmn/files/551.pdf', 'pdf']]);
  assert.deepEqual(n.agenda, ['Resolution 2026-31: Davis County funding for the Falcon Hill South End Frontage Road Project']);
  assert.equal(n.date, '2026-12-15');
});

test('MIDA: Word minutes are read, and only the Falcon Hill part is kept', () => {
  const paras = docxParagraphs(docx(MINUTES));
  assert.equal(paras.length, MINUTES.length);
  const lines = minutesLines(paras, cfg.mida);
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^Footings are in the ground/);
  assert.match(lines[1], /^Phase 1/);
  assert.ok(!lines.some((l) => /hotel|thanked/.test(l)), 'not the Deer Valley part, not lines about nothing');
  assert.throws(() => docxParagraphs(Buffer.from('not a zip')), /not a \.docx/);
});

test('MIDA: new meetings and files once each, minutes quoted, old meetings skipped; the issue has no dollar figures', async () => {
  const pages = {
    [BODY_URL]: BODY_HTML,
    'https://www.utah.gov/pmn/sitemap/notice/1129759.html': noticeHtml('91', '2026/12/15'),
    'https://www.utah.gov/pmn/sitemap/notice/1121611.html': noticeHtml('92', '2026/11/10'),
    'https://www.utah.gov/pmn/sitemap/notice/1117157.html': noticeHtml('93', '2026/10/22', '<a href="/pmn/files/934.docx">2026.10.22 MIDA Board Meeting Minutes DRAFT.docx</a>'),
  };
  const asked = [];
  const client = async (url, opts = {}) => {
    asked.push(url);
    if (url.endsWith('.docx')) { assert.equal(opts.binary, true); return docx(MINUTES); }
    if (!(url in pages)) throw new Error(`unexpected ${url}`);
    return pages[url];
  };
  const when = new Date('2026-12-28T15:00:00Z');
  // The December meeting and its packet were reported last week; November's packet too. October is new.
  const prev = { 'mida:1129759': '2026-12-21', 'mida-file:911': '2026-12-21', 'mida:1121611': '2026-12-21', 'mida-file:921': '2026-12-21' };
  const { items, keys } = await fromMida(cfg.mida, client, prev, when);
  assert.deepEqual(items.map((i) => i.key), ['mida:1117157']);
  assert.ok(!asked.some((u) => u.includes('1000001')), 'June is outside the window: not opened');
  assert.deepEqual(items[0].files.map((f) => f.ext), ['pdf', 'docx']);
  assert.equal(items[0].lines.length, 2);
  assert.ok(keys.includes('mida-file:934') && keys.includes('mida:1129759'));

  const md = renderReport({ date: '2026-12-28', mida: items, watch: cfg.watch, state: {} });
  assert.match(md, /## MIDA board: Falcon Hill \(1\)/);
  assert.match(md, /\*\*2026-10-22: MIDA Board Meeting\*\* \(\[notice, new\]\(https:\/\/www\.utah\.gov\/pmn\/sitemap\/notice\/1117157\.html\)\) · about `northrop-legacy-building`/);
  assert.match(md, /\[2026\.10\.22 MIDA Board Meeting Minutes DRAFT\.docx\]\(https:\/\/www\.utah\.gov\/pmn\/files\/934\.docx\)/);
  assert.match(md, /Footings are in the ground/);
  assert.ok(!/\$\s?\d|\d\s?(million|billion)\b/i.test(md), md);
  assert.ok(!md.includes('evil.example'));

  await assert.rejects(fromMida(cfg.mida, async () => '<html>new layout</html>', {}, when), /no meetings found/);
});

test('memory: an item is new only once, and entries older than a year are dropped', () => {
  const prev = { 'news:old': '2025-11-01', 'news:kept': '2026-06-01' };
  const next = nextState(prev, [{ key: 'news:new' }, { key: 'news:kept' }], '2026-12-07');
  assert.deepEqual(next, { 'news:kept': '2026-06-01', 'news:new': '2026-12-07' });
  assert.deepEqual(readState('no state here'), {});
  assert.deepEqual(readState('<!-- construction-watch-state {bad json} -->'), {});
});
