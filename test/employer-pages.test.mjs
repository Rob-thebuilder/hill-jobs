import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderEmployerPage, employerHeading, similarEmployers, employerPath, renderBase, LABELS } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const data = JSON.parse(await read('data/employers.json'));
const site = JSON.parse(await read('data/site.json'));
const template = await read('templates/employer.html');
const hill = data.employers.filter((e) => e.base === 'hill');
const page = (e, jobCounts = null, careerTitles = null) =>
  renderEmployerPage(e, data.bases.hill, data.employers, site, template, jobCounts, careerTitles, '2026-11-26');

test('every Hill employer gets a page with one h1, its name, a canonical URL and a careers link', () => {
  for (const e of hill) {
    const html = page(e);
    const name = e.name.replace(/&/g, '&amp;');
    assert.equal((html.match(/<h1>/g) || []).length, 1, e.id);
    assert.ok(html.includes(`<h1>${employerHeading(e, data.bases.hill).replace(/&/g, '&amp;')}</h1>`), e.id);
    assert.equal((employerHeading(e, data.bases.hill).match(/\bjobs\b/gi) || []).length, 1, e.id);
    assert.equal((employerHeading(e, data.bases.hill).match(/\bHill\b/g) || []).length, 1, e.id);
    assert.ok(html.includes(`<link rel="canonical" href="https://workathill.com${employerPath(e)}">`), e.id);
    assert.ok(html.includes(`href="${e.jobsUrl.replace(/&/g, '&amp;')}" target="_blank" rel="noopener"`), e.id);
    assert.ok(html.includes(`badge-${e.type}">${LABELS.types[e.type].replace(/&/g, '&amp;')}`), e.id);
    assert.ok(!/\{\{\w+\}\}/.test(html), `${e.id}: unfilled placeholder`);
    const desc = html.match(/<meta name="description" content="([^"]*)">/)[1].replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    assert.ok(desc.length <= 160, `${e.id}: description ${desc.length} chars`);
  }
});

test('At a Glance: apply box and key facts in one aside; Where always, up to 3 job types one per line, no employer type', () => {
  for (const e of hill) {
    const html = page(e);
    const side = html.slice(html.indexOf('<aside class="emp-side"'), html.indexOf('</aside>'));
    assert.ok(side.includes('class="emp-apply"') && side.includes('class="btn-jobs"'), `${e.id}: apply box inside the aside`);
    assert.match(side, /<p class="emp-glance-h">At a Glance<\/p>/, e.id);
    assert.match(side, /<dt>Where<\/dt><dd>[^<]+<\/dd>/, e.id);
    assert.ok(!side.includes('Employer type'), e.id);
    const n = (side.match(/<ul class="emp-glance-list">(.*?)<\/ul>/)?.[1].match(/<li>/g) || []).length;
    assert.ok(n <= 3, `${e.id}: ${n} job types`);
    assert.ok(html.indexOf('<aside class="emp-side"') < html.indexOf('id="h-what"'), `${e.id}: the aside comes first, so phones see the button first`);
  }
});

test('page shows roles, links each category to the filtered home page, and has valid breadcrumbs', () => {
  const e = hill.find((x) => x.roles.length >= 2);
  const html = page(e);
  for (const r of e.roles) assert.ok(html.includes(`<li>${r.replace(/&/g, '&amp;')}</li>`), r);
  for (const c of e.categories) assert.ok(html.includes(`href="../../?cat=${c}"`), c);
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(ld['@type'], 'BreadcrumbList');
  assert.deepEqual(ld.itemListElement.map((i) => i.item), ['https://workathill.com/', 'https://workathill.com/employers/', `https://workathill.com${employerPath(e)}`]);
});

test('names with markup are escaped everywhere, including the JSON-LD block', () => {
  const evil = { ...hill[0], id: 'x', name: 'A</script><b>&co', description: 'Desc <i>x</i>', roles: ['<img src=x>'] };
  const html = renderEmployerPage(evil, data.bases.hill, [evil, ...data.employers], site, template);
  assert.ok(!html.includes('<b>&co') && !html.includes('<i>x</i>') && !html.includes('<img src=x>'));
  const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
  assert.ok(!ld.includes('</'), 'no closing tag can end the JSON-LD block early');
});

test('live job titles show (deduped, capped at 20) only when the build read some', () => {
  const contractor = hill.find((e) => e.type !== 'federal');
  assert.ok(!page(contractor).includes('Recent openings'));
  const titles = [...Array.from({ length: 25 }, (_, i) => `Title ${i}`), 'Title 0'];
  const html = page(contractor, null, { [contractor.id]: titles });
  assert.ok(html.includes('Recent openings near Hill'));
  assert.equal((html.match(/<li>Title \d+<\/li>/g) || []).length, 20);
  assert.match(html, /Plus 5 more on their site/);
  assert.match(html, /datetime="2026-11-26"/);

  const fed = hill.find((e) => e.type === 'federal');
  const jc = { checkedAt: '2026-11-25', counts: { [fed.id]: 3 }, titles: { [fed.id]: ['Aircraft Mechanic', 'Engineer'] } };
  const fh = page(fed, jc);
  assert.match(fh, /<strong>3<\/strong> open jobs/);
  assert.match(fh, /<li>Aircraft Mechanic<\/li>/);
  assert.match(fh, /datetime="2026-11-25"/);
});

test('similar employers share a category, never include the employer itself, and link to real pages', () => {
  const ids = new Set(hill.map((e) => e.id));
  for (const e of hill) {
    const sim = similarEmployers(e, data.employers);
    assert.ok(sim.length <= 6);
    for (const o of sim) {
      assert.notEqual(o.id, e.id);
      assert.ok(o.categories.some((c) => e.categories.includes(c)), `${e.id} → ${o.id}`);
    }
    for (const m of page(e).matchAll(/<ul class="emp-similar">([\s\S]*?)<\/ul>/g)) {
      for (const h of m[1].matchAll(/href="\.\.\/([a-z0-9-]+)\/"/g)) assert.ok(ids.has(h[1]), h[1]);
    }
    // Each type shows once, as a small heading over its names; no type line under every name.
    const html = page(e);
    const groups = [...html.matchAll(/<h3 class="emp-sim-group">([^<]+)<\/h3>/g)].map((x) => x[1]);
    assert.equal(groups.length, new Set(sim.map((o) => o.type)).size, e.id);
    assert.equal(new Set(groups).size, groups.length, `${e.id}: a type appears twice`);
    assert.ok(!html.includes('emp-sim-type'), e.id);
  }
});

test('trade employers point to Get Trained; federal ones note the two-page resume limit', () => {
  const trades = hill.find((e) => e.categories.includes('trades-maintenance'));
  assert.match(page(trades), /href="\.\.\/\.\.\/get-trained\/"/);
  const fed = hill.find((e) => e.type === 'federal');
  assert.match(page(fed), /<h2 id="h-next">Before you apply<\/h2>[\s\S]*Federal resumes can't be longer than two pages\./);
});

test('"Before you apply" only holds what is true of that employer; the general links are one line', () => {
  // An employer with no tips of its own and not federal: no "Before you apply" section at all.
  const plain = hill.find((e) => !e.page?.tips?.length && e.type !== 'federal');
  const html = page(plain);
  assert.ok(!html.includes('id="h-next"'), plain.id);
  assert.match(html, /<nav class="emp-ready-nav" aria-label="Getting ready">\s*<p class="emp-ready"><span class="emp-ready-item"><a href="\.\.\/\.\.\/how-hiring-works\/">How hiring works<\/a><\/span><span class="emp-ready-item"><a href="\.\.\/\.\.\/\?tab=resume#resume-help">free resume help<\/a><\/span>/);
  // The old boilerplate bullets are gone everywhere.
  for (const e of hill) {
    const h = page(e);
    assert.ok(!/screen resumes by keyword|where recruiters often meet applicants/.test(h), e.id);
  }
  // An employer with its own tips keeps them, in order, with the links underneath.
  const tipped = hill.find((e) => e.page?.tips?.length);
  const t = page(tipped);
  assert.ok(t.indexOf('id="h-next"') < t.indexOf('class="emp-ready"'));
  for (const tip of tipped.page.tips) assert.ok(t.includes(tip.replace(/&/g, '&amp;').replace(/'/g, '&#39;')) || t.includes(tip), tip.slice(0, 30));
});

test('home page cards link each name to its employer page', async () => {
  const home = renderBase('hill', data.bases.hill, data.employers, site, await read('templates/base.html'));
  for (const e of hill) assert.ok(home.includes(`<a class="card-name" href="./employers/${e.id}/">`), e.id);
});


test('aliases ("LM", "LMCO") find the employer in search but never appear on the page', async () => {
  const { createRequire } = await import('node:module');
  const Search = createRequire(import.meta.url)('../assets/search.js');
  const { searchData } = await import('../scripts/build.mjs');
  const synonyms = JSON.parse(await read('data/synonyms.json'));
  const sd = JSON.parse(searchData(data.employers, synonyms, null, null));
  const index = Search.createIndex(sd.employers, synonyms);
  for (const q of ['LM', 'lmco', 'Lockheed']) assert.ok(Search.search(index, q).results['lockheed-martin'], q);
  const lm = hill.find((e) => e.id === 'lockheed-martin');
  assert.ok(!page(lm).includes('LMCO'));
});


test('hand-checked page details show on that page only, escaped, with the month checked', async () => {
  const schema = JSON.parse(await read('data/employers.schema.json'));
  const { validateData } = await import('../scripts/build.mjs');
  const detailed = hill.filter((e) => e.page);
  assert.deepEqual(detailed.map((e) => e.id).sort(), ['75th-medical-group', 'air-force-civilian-hill', 'amentum', 'american-systems', 'dcs-corp', 'disa', 'dla-hill', 'es3', 'guidehouse', 'hgl', 'peerless-technologies']);
  for (const e of detailed) {
    const html = page(e);
    const plain = html.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&');
    for (const t of [...e.page.more, ...e.page.tips, e.page.description]) assert.ok(plain.includes(t), `${e.id}: ${t.slice(0, 40)}`);
    assert.ok(plain.includes(`<title>${e.page.title} · `), e.id);
    for (const id of e.page.related?.ids || []) assert.ok(html.includes(`href="../${id}/"`), `${e.id} → ${id}`);
    assert.match(html, /Details checked/);
  }
  const without = hill.find((e) => !e.page);
  assert.ok(!page(without).includes('Details checked'));
  const evil = { ...detailed[0], page: { ...detailed[0].page, more: ['<b>x</b>'], tips: ['<i>y</i>'] } };
  assert.ok(!page(evil).includes('<b>x</b>') && !page(evil).includes('<i>y</i>'));

  const bad = (change) => validateData({ ...data, employers: data.employers.map((e) => (e.id === 'disa' ? { ...e, page: { ...e.page, ...change } } : e)) }, schema).join('\n');
  assert.equal(bad({}), '');
  assert.match(bad({ tips: ['The posting said it pays $30 an hour to start.'] }), /dollar figure/);
  assert.match(bad({ related: { text: 'Also hiring here:', ids: ['nobody'] } }), /unknown employer "nobody"/);
});

test('no employer page tells people a federal resume should be long', () => {
  for (const e of hill) assert.ok(!/long, detailed resume/.test(page(e)), e.id);
  assert.match(page(hill.find((e) => e.type === 'federal')), /longer than two pages/);
});
