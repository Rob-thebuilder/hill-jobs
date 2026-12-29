import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderBase, openJobsLine, renderAnalytics, renderNudge } from '../scripts/build.mjs';
import { apiParamsFromJobsUrl } from '../scripts/lib/usajobs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = async (rel) => readFile(path.join(ROOT, rel), 'utf8');
const readFileSyncText = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const data = JSON.parse(await read('data/employers.json'));
const site = JSON.parse(await read('data/site.json'));
const template = await read('templates/base.html');
const usajobsIds = data.employers.filter((e) => apiParamsFromJobsUrl(e.jobsUrl)).map((e) => e.id);
const FED_COUNT = usajobsIds.length;
const render = (counts) => renderBase('hill', data.bases.hill, data.employers, site, template, counts);
const strip = (html) => html.replace(/<[^>]+>/g, '');

// Splits rendered HTML into { id: cardHtml }.
const cards = (html) =>
  Object.fromEntries([...html.matchAll(/<article[^>]*aria-labelledby="e-([^"]+)"[\s\S]*?<\/article>/g)].map((m) => [m[1], m[0]]));

// ---------- rendering ----------

test('counts appear only on cards whose jobs link is a USAJOBS search', () => {
  const counts = { checkedAt: '2026-11-06', counts: Object.fromEntries(usajobsIds.map((id, i) => [id, i + 2])) };
  const byId = cards(render(counts));
  assert.equal(Object.keys(byId).length, data.employers.length);
  for (const [id, card] of Object.entries(byId)) {
    const has = card.includes('class="open-jobs"');
    assert.equal(has, usajobsIds.includes(id), id);
    if (has) assert.match(strip(card), new RegExp(`${counts.counts[id]} open jobs · checked Nov 6, 2026`));
  }
  // The count sits above "View jobs" and carries a machine-readable date.
  const card = byId['dla-hill'];
  assert.ok(card.indexOf('open-jobs') < card.indexOf('btn-jobs'));
  assert.match(card, /<time datetime="2026-11-06">Nov 6, 2026<\/time>/);
});

test('singular, plural and zero wording', () => {
  const c = (n) => strip(openJobsLine('x', { checkedAt: '2026-01-02', counts: { x: n } }));
  assert.equal(c(1).trim(), '1 open job · checked Jan 2, 2026');
  assert.equal(c(23).trim(), '23 open jobs · checked Jan 2, 2026');
  assert.equal(c(0).trim(), 'No open jobs right now · checked Jan 2, 2026');
  assert.equal(openJobsLine('x', { checkedAt: '2026-01-02', counts: {} }), '');
  assert.equal(openJobsLine('x', null), '');
});

test('without counts the page is the same, minus the count lines', () => {
  const without = render(null);
  assert.ok(!without.includes('open-jobs'));
  const withCounts = render({ checkedAt: '2026-11-06', counts: Object.fromEntries(usajobsIds.map((id) => [id, 4])) });
  assert.equal(withCounts.replace(/<p class="open-jobs">.*<\/p>\n/g, ''), without);
});

const searchDataOf = (html) => JSON.parse(html.match(/<script type="application\/json" id="search-data">([\s\S]*?)<\/script>/)[1]);

test('search data: roles always, live titles only when fetched, never counts', () => {
  const synonyms = JSON.parse(readFileSyncText('data/synonyms.json'));
  const without = searchDataOf(renderBase('hill', data.bases.hill, data.employers, site, template, null, synonyms));
  assert.equal(without.employers.length, data.employers.length);
  assert.deepEqual(without.synonyms.groups, synonyms.groups);
  for (const e of without.employers) {
    const src = data.employers.find((x) => x.id === e.id);
    assert.deepEqual(e.roles, src.roles);
    assert.deepEqual(e.titles, []);
    assert.equal(e.name, [src.name, ...(src.aliases || [])].join(' '), 'aliases are searchable with the name');
  }
  const withTitles = searchDataOf(render({ checkedAt: '2026-11-06', counts: { 'dla-hill': 11 }, titles: { 'dla-hill': ['IT specialist (APPSW)'] } }));
  assert.deepEqual(withTitles.employers.find((e) => e.id === 'dla-hill').titles, ['IT specialist (APPSW)']);
  assert.ok(!JSON.stringify(withTitles).includes('11'), 'counts must not be in search data');
});

test('search data cannot break out of its <script> tag', () => {
  const evil = [{ ...data.employers[0], name: 'Evil </script><script>alert(1)</script>', roles: ['a\u2028b', 'x</script>'] }];
  const html = renderBase('hill', data.bases.hill, evil, site, template, null, { groups: [] });
  const closings = (s) => (s.match(/<\/script>/g) || []).length;
  // The template's own scripts, the analytics tag's two and the signup nudge's one; any more would mean the data broke out.
  assert.equal(closings(html), closings(template) + closings(renderAnalytics(site)) + closings(renderNudge(site, './')));
  assert.equal(searchDataOf(html).employers[0].name, 'Evil </script><script>alert(1)</script>');
});

test('every card has an empty, hidden "Matches" line and no old data-text', () => {
  const html = render(null);
  assert.equal((html.match(/<p class="why" hidden><\/p>/g) || []).length, data.employers.length);
  assert.ok(!html.includes('data-text='));
});

// ---------- the build never fails because of the API ----------

// --no-careers keeps these offline; careers sites are tested with fakes in careers.test.mjs.
function runBuild(env, outDir) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'scripts/build.mjs'), '--no-careers', '--no-events', '--out', outDir, '--hiring-record', `${outDir}-record.json`], {
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (out += d));
    child.on('close', (code) => resolve({ code, out }));
  });
}

async function withFakeApi(handler, fn) {
  const server = http.createServer(handler);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    return await fn(`http://127.0.0.1:${server.address().port}/api/search`);
  } finally {
    server.close();
  }
}

const FAKE_KEY = 'FAKE-KEY-456-do-not-log';
const FAKE_EMAIL = 'fake-builder@example.invalid';

async function buildCase(env) {
  const out = await mkdtemp(path.join(tmpdir(), 'wah-build-'));
  try {
    const r = await runBuild(env, out);
    const html = r.code === 0 ? await readFile(path.join(out, 'index.html'), 'utf8') : '';
    const openings = r.code === 0 ? await readFile(path.join(out, 'openings', 'index.html'), 'utf8') : '';
    const record = r.code === 0 ? JSON.parse(await readFile(`${out}-record.json`, 'utf8')) : null;
    return { ...r, html, openings, record };
  } finally {
    await rm(out, { recursive: true, force: true });
    await rm(`${out}-record.json`, { force: true });
  }
}

const articleCount = (html) => (html.match(/<article class="card" /g) || []).length; // employer cards only

test('build with an empty key: succeeds, full page, no counts', async () => {
  // Empty env vars beat .env, so this works on a machine that has a real key in .env.
  const r = await buildCase({ USAJOBS_API_KEY: '', USAJOBS_EMAIL: '' });
  assert.equal(r.code, 0, r.out);
  assert.equal(articleCount(r.html), data.employers.length);
  assert.ok(!r.html.includes('open-jobs'));
  assert.match(r.out, /skipped/);
  // No key: the record says the federal sources weren't read (not that they failed).
  assert.ok(r.record.reads.notRead >= FED_COUNT);
  assert.equal(r.record.reads.read, 0);
});

test('build with a rejected key: succeeds, no counts, key never printed', async () => {
  await withFakeApi((req, res) => res.writeHead(401).end(`bad key ${req.headers['authorization-key']}`), async (apiUrl) => {
    const r = await buildCase({ USAJOBS_API_KEY: FAKE_KEY, USAJOBS_EMAIL: FAKE_EMAIL, USAJOBS_API_URL: apiUrl });
    assert.equal(r.code, 0, r.out);
    assert.equal(articleCount(r.html), data.employers.length);
    assert.ok(!r.html.includes('open-jobs'));
    assert.match(r.out, /HTTP 401/);
    assert.ok(!r.out.includes(FAKE_KEY) && !r.out.includes(FAKE_EMAIL), 'credentials printed');
    assert.ok(!r.html.includes(FAKE_KEY) && !r.html.includes(FAKE_EMAIL), 'credentials in page');
  });
});

test('build with the API unreachable: succeeds, no counts', async () => {
  // A closed port: connection refused for every request.
  const port = await withFakeApi(() => {}, async (apiUrl) => new URL(apiUrl).port);
  const r = await buildCase({ USAJOBS_API_KEY: FAKE_KEY, USAJOBS_EMAIL: FAKE_EMAIL, USAJOBS_API_URL: `http://127.0.0.1:${port}/api/search` });
  assert.equal(r.code, 0, r.out);
  assert.equal(articleCount(r.html), data.employers.length);
  assert.ok(!r.html.includes('open-jobs'));
  assert.match(r.out, new RegExp(`0/${FED_COUNT}, building without counts`));
});

test('build with a working API: counts on the USAJOBS cards, sent with the right headers', async () => {
  const seen = [];
  let apiHost;
  await withFakeApi((req, res) => {
    seen.push({ key: req.headers['authorization-key'], ua: req.headers['user-agent'], host: req.headers.host, q: new URL(req.url, 'http://x').searchParams });
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ SearchResult: { SearchResultCountAll: 6, SearchResultItems: [{ MatchedObjectDescriptor: {
      PositionTitle: 'ELECTRONICS MECHANIC', PositionURI: 'https://www.usajobs.gov:443/job/857441800',
      PositionRemuneration: [{ MinimumRange: '30.63', MaximumRange: '35.74', RateIntervalCode: 'Per Hour' }], PublicationStartDate: '2026-02-12T00:00:00.0000',
      JobCategory: [{ Name: 'Electronics Mechanic', Code: '2604' }], JobGrade: [{ Code: 'WG' }],
      PositionSchedule: [{ Name: 'Full-time', Code: '1' }], PositionOfferingType: [{ Name: 'Term', Code: '15318' }],
      UserArea: { Details: { LowGrade: '11', HighGrade: '11' } },
    } }] } }));
  }, async (apiUrl) => {
    apiHost = new URL(apiUrl).host;
    const r = await buildCase({ USAJOBS_API_KEY: FAKE_KEY, USAJOBS_EMAIL: FAKE_EMAIL, USAJOBS_API_URL: apiUrl });
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, new RegExp(`USAJOBS counts: ${FED_COUNT}/${FED_COUNT}`));
    assert.equal((r.html.match(/class="open-jobs"/g) || []).length, FED_COUNT);
    assert.ok(!r.out.includes(FAKE_KEY) && !r.out.includes(FAKE_EMAIL), 'credentials printed');
    // The fake API returns the same announcement for every federal card: /openings/ lists that posting once
    // (one row per posting, so Save has one id per row), with its announcement link and pay.
    assert.equal((r.openings.match(/href="https:\/\/www\.usajobs\.gov\/job\/857441800"/g) || []).length, 1);
    assert.match(r.openings, /\$30\.63–\$35\.74 an hour/);
    // Grade and appointment from the posting show on the row, and its series and grade are search words.
    assert.match(r.openings, /<span class="op-grade">WG-11<\/span> <span class="op-grade">Term<\/span>/);
    assert.match(r.openings, /data-text="[^"]*\bwg 11\b[^"]*\bwage grade\b[^"]*\bseries 2604\b[^"]*"/);
    // The hiring record: every federal source read, one opening each, counted by job type the same way as the pages.
    assert.equal(r.record.reads.read, FED_COUNT);
    assert.equal(r.record.totals.openings, FED_COUNT);
    assert.equal(r.record.totals.withPay, FED_COUNT);
    assert.ok(r.record.openings.every((o) => /electronics mechanic/i.test(o.title) && o.url === 'https://www.usajobs.gov/job/857441800'));
    assert.ok(r.record.jobTypes['avionics-electronics']?.openings >= 1, JSON.stringify(r.record.jobTypes));
  });
  assert.equal(seen.length, FED_COUNT);
  for (const s of seen) {
    assert.equal(s.key, FAKE_KEY);
    assert.equal(s.ua, FAKE_EMAIL);
    // Node's fetch sets Host from the URL (it's data.usajobs.gov against the real API).
    assert.equal(s.host, apiHost);
    assert.equal(s.q.get('ResultsPerPage'), '500');
  }
});

// ---------- roles in the schema ----------

test('schema requires 1–35 unique roles per employer', async () => {
  const { validateData } = await import('../scripts/build.mjs');
  const schema = JSON.parse(await read('data/employers.schema.json'));
  const ok = structuredClone(data);
  assert.deepEqual(validateData(ok, schema), []);
  const bad = structuredClone(data);
  delete bad.employers[0].roles;
  bad.employers[1].roles = [];
  bad.employers[2].roles = ['Painter', 'Painter', 'Machinist'];
  bad.employers[3].roles = ['x', 'Machinist', 'Welder'];
  bad.employers[4].roles = Array.from({ length: 36 }, (_, i) => `Role ${i}`);
  bad.employers[5].roles = [' Painter', 'Machinist', 'Welder'];
  const errors = validateData(bad, schema).join('\n');
  for (const id of bad.employers.slice(0, 6).map((e) => e.id)) assert.match(errors, new RegExp(`"${id}"`), id);
});

test('synonyms.json category words: known categories, lowercase text terms', async () => {
  const { validateCategoryTerms } = await import('../scripts/build.mjs');
  const synonyms = JSON.parse(await read('data/synonyms.json'));
  assert.deepEqual(validateCategoryTerms(synonyms), []);
  assert.deepEqual(validateCategoryTerms({ groups: [] }), []);
  const errors = validateCategoryTerms({ categories: { nope: ['x'], 'internships-entry': ['Entry Level', ''], engineering: [] } }).join('\n');
  assert.match(errors, /unknown category "nope"/);
  assert.match(errors, /"Entry Level" must be lowercase/);
  assert.match(errors, /empty or non-text term/);
  assert.match(errors, /categories.engineering must be a non-empty array/);
  const typeErrors = validateCategoryTerms({ types: { nope: ['x'], federal: ['Federal'], prime: [] } }).join('\n');
  assert.match(typeErrors, /unknown type "nope"/);
  assert.match(typeErrors, /"Federal" must be lowercase/);
  assert.match(typeErrors, /types.prime must be a non-empty array/);
});

test('the page search data carries each employer\'s categories and the category words with labels', async () => {
  const { searchData } = await import('../scripts/build.mjs');
  const synonyms = JSON.parse(await read('data/synonyms.json'));
  const out = JSON.parse(searchData(data.employers, synonyms, null));
  assert.equal(out.synonyms.categories['internships-entry'].label, 'Internships & Entry-Level');
  assert.equal(out.synonyms.types.prime.label, 'Prime Contractor');
  assert.ok(out.synonyms.types.services.terms.includes('contractor'));
  assert.equal(out.employers.find((e) => e.id === 'kihomac').type, data.employers.find((e) => e.id === 'kihomac').type);
  assert.ok(out.synonyms.categories['internships-entry'].terms.includes('entry level'));
  assert.deepEqual(out.employers[0].categories, data.employers[0].categories);
});

test('worksite: schema checks the format; cards and pages say where; the off-base pill only counts offices in town', async () => {
  const { validateData, worksiteText, cardWhereText, renderBase } = await import('../scripts/build.mjs');
  const schema = JSON.parse(await read('data/employers.schema.json'));
  const bad = structuredClone(data);
  bad.employers[0].worksite = {};
  bad.employers[1].worksite = { onBase: false };
  bad.employers[2].worksite = { offBase: ['Roy', 'Roy'] };
  bad.employers[3].worksite = { gateFree: true };
  const errors = validateData(bad, schema).join('\n');
  for (const id of bad.employers.slice(0, 4).map((e) => e.id)) assert.match(errors, new RegExp(`"${id}"`), id);

  assert.equal(worksiteText({ onBase: true, offBase: ['Roy', 'Clearfield', 'Ogden'] }), 'On base at Hill AFB · Offices in Roy, Clearfield and Ogden');
  assert.equal(worksiteText({ falconHill: true, offBase: ['Clearfield'] }), 'Falcon Hill research park · Office in Clearfield');
  assert.equal(worksiteText(undefined), '');
  // Cards skip the line when the employer is only on base; the employer page still shows it.
  assert.equal(cardWhereText({ onBase: true }), '');
  assert.equal(cardWhereText(undefined), '');
  assert.equal(cardWhereText({ onBase: true, offBase: ['Roy'] }), 'On base at Hill AFB · Office in Roy');
  assert.equal(cardWhereText({ falconHill: true }), 'Falcon Hill research park');

  const site = JSON.parse(await read('data/site.json'));
  const html = renderBase('hill', data.bases.hill, data.employers, site, await read('templates/base.html'), null, null, null, {});
  const withOffice = data.employers.filter((e) => e.worksite?.offBase?.length).length;
  assert.ok(withOffice >= 5);
  assert.equal((html.match(/data-off="1"/g) || []).length, withOffice);
  assert.equal((html.match(/<p class="where">/g) || []).length, data.employers.filter((e) => cardWhereText(e.worksite)).length);
  assert.ok(data.employers.some((e) => e.worksite && !cardWhereText(e.worksite)), 'some on-base-only cards skip the line');
  assert.match(html, /<details class="menu filter-menu" id="where-menu">[\s\S]*data-where="off" aria-pressed="false">Has an Off-Base Office</);
  assert.ok(!/gate access/i.test(html), 'never promises no base visits');
});

test('employer cards carry no category pills (the Category filter covers that)', () => {
  const html = render(null);
  const cards = html.match(/<article class="card"[\s\S]*?<\/article>/g) || [];
  assert.equal(cards.length, data.employers.length);
  for (const c of cards) assert.ok(!c.includes('aria-label="Job categories"'), 'no category pills on a card');
  assert.ok(cards.every((c) => /data-cats="[^"]+"/.test(c)), 'filtering still reads data-cats');
});

test('titleCase: Rob\'s rule, e.g. "Leaving The Military, or a Veteran"', async () => {
  const { titleCase, titleCaseHtml } = await import('../scripts/build.mjs');
  assert.equal(titleCase('Leaving the military, or a veteran'), 'Leaving The Military, or a Veteran');
  assert.equal(titleCase("Who's hiring at Hill AFB, and where to apply"), "Who's Hiring At Hill AFB, and Where to Apply");
  assert.equal(titleCase('Get the Tuesday email'), 'Get The Tuesday Email');
  assert.equal(titleCase('Veterans and military spouses'), 'Veterans and Military Spouses');
  assert.equal(titleCase('Prime contractor'), 'Prime Contractor');
  assert.equal(titleCase('Internships & Entry-level'), 'Internships & Entry-Level');
  assert.equal(titleCase('send this page to a friend'), 'Send This Page to a Friend');
  assert.equal(titleCase('things to watch for'), 'Things to Watch For');
  // Numbers, acronyms, brands and web addresses stay as written.
  assert.equal(titleCase('75th Force Support Squadron (ISSO) at workathill.com via iCIMS'), '75th Force Support Squadron (ISSO) At workathill.com Via iCIMS');
  // A finished page: headings, title lines, crumbs and menus; a title loses its last period.
  const html = titleCaseHtml('<h2 class="signup-title">Get the Tuesday email</h2><p class="menu-head">Where are you starting from?</p><nav class="crumbs"><ol><li><span>Start here</span></li></ol></nav><p class="tagline">Who\'s hiring.</p><h3>How it works.</h3><p>Plain text stays as written.</p>');
  assert.match(html, /<h2 class="signup-title">Get The Tuesday Email<\/h2>/);
  assert.match(html, /<p class="menu-head">Where Are You Starting From\?<\/p>/);
  assert.match(html, /<span>Start Here<\/span>/);
  assert.match(html, /<h3>How It Works<\/h3>/);
  assert.match(html, /<p>Plain text stays as written\.<\/p>/);
  assert.equal(titleCaseHtml('<h2>Internships &amp; entry-level jobs at Hill</h2>'), '<h2>Internships &amp; Entry-Level Jobs At Hill</h2>');
});
