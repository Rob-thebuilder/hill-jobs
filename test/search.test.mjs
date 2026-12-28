import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const Search = createRequire(import.meta.url)('../assets/search.js');
const read = async (rel) => JSON.parse(await readFile(new URL(`../${rel}`, import.meta.url), 'utf8'));
const data = await read('data/employers.json');
const synonyms = await read('data/synonyms.json');

// Same entries the page builds (live USAJOBS titles are left out so results are repeatable).
const index = Search.createIndex(
  data.employers.map((e) => ({ id: e.id, name: e.name, description: e.description, roles: e.roles, titles: [] })),
  synonyms,
);
const nameOf = Object.fromEntries(data.employers.map((e) => [e.id, e.name]));
const run = (q, idx = index) => Search.search(idx, q).results;
const ids = (q, idx) => Object.keys(run(q, idx)).sort();

// ---------- the five example searches ----------

const EXAMPLES = ['painter', 'coater', 'LO', 'networking', 'admin'];

test('example searches: each finds employers, and the results are printed', (t) => {
  for (const q of EXAMPLES) {
    const results = run(q);
    const lines = Object.entries(results).map(([id, r]) => `    ${nameOf[id]} (${Search.explain(r.reasons) || 'name'})`);
    t.diagnostic(`"${q}" → ${lines.length} employer${lines.length === 1 ? '' : 's'}`);
    for (const line of lines) t.diagnostic(line);
    assert.ok(lines.length >= 1, `"${q}" found nothing`);
  }
});

test('"painter", "coater" and "LO" find the same employers (LO is a painting/coating trade)', () => {
  assert.deepEqual(ids('painter'), ids('coater'));
  assert.deepEqual(ids('LO'), ids('painter'));
  assert.deepEqual(ids('low observable'), ids('painter'));
});

test('"LO" never matches through "Lockheed", "logistics" or other words starting with "lo"', () => {
  const results = run('LO');
  assert.ok(Object.keys(results).length >= 1);
  for (const [id, r] of Object.entries(results)) {
    for (const reason of r.reasons) {
      assert.ok(reason.kind === 'role' || reason.kind === 'title', `${id} matched LO through its ${reason.kind}`);
      assert.match(reason.text, /\bLO\b|low[\s-]observables?|paint|coat/i, `${id}: ${reason.text}`);
    }
  }
});

test('every example result explains itself with a role', () => {
  for (const q of EXAMPLES) {
    for (const [id, r] of Object.entries(run(q))) {
      assert.match(Search.explain(r.reasons), /^Matches: /, `"${q}" → ${id} has no explanation`);
    }
  }
});

// ---------- matching rules ----------

const mini = (roles, extra = {}) =>
  Search.createIndex([{ id: 'x', name: extra.name || 'Acme', description: extra.description || '', roles, titles: extra.titles || [] }], synonyms);
const hits = (q, roles, extra) => 'x' in run(q, mini(roles, extra));

test('short terms match whole words only', () => {
  assert.equal(hits('lo', ['Logistics analyst'], { name: 'Lockheed', description: 'located near Hill' }), false);
  assert.equal(hits('lo', ['LO technician']), true);
  assert.equal(hits('it', ['Analyst'], { description: 'its own shop' }), false);
  assert.equal(hits('it', ['IT specialist']), true);
});

test('longer terms match the start of words; no matches inside words', () => {
  assert.equal(hits('mech', ['Aircraft mechanic']), true);
  assert.equal(hits('eing', ['Engineer'], { name: 'Boeing' }), false);
  assert.equal(hits('boe', [], { name: 'Boeing' }), true);
});

test('synonyms work in both directions, including phrases', () => {
  assert.equal(hits('coater', ['Aircraft painter']), true);
  assert.equal(hits('painter', ['Aerospace coater']), true);
  assert.equal(hits('low observable', ['LO technician']), true);
  assert.equal(hits('LO', ['Low observable restoration']), true);
  assert.equal(hits('networking', ['Cybersecurity analyst']), true);
  assert.equal(hits('admin', ['Office automation clerk']), true);
  assert.equal(hits('A&P', ['Airframe and powerplant mechanic']), true);
});

test('synonym words match whole words (plural s allowed), not word starts', () => {
  assert.equal(hits('admin', ['Commissary officer']), false); // "office" must not match "officer"
  assert.equal(hits('admin', ['IT systems administrator']), false);
  assert.equal(hits('coatings', ['LO coating specialist']), true);
  assert.equal(hits('network', ['Networks engineer']), true);
});

test('synonyms only expand into roles and job titles, not names or descriptions', () => {
  assert.equal(hits('admin', ['Engineer'], { description: 'Supports the F-16 program office' }), false);
  assert.equal(hits('office', ['Engineer'], { description: 'Supports the F-16 program office' }), true); // the literal word still matches
  assert.equal(hits('networking', ['Engineer'], { titles: ['IT specialist (INFOSEC)'] }), true);
});

test('category labels are not searched', () => {
  const dlaId = 'dla-hill';
  const r = run('Admin & Business');
  assert.ok(!(dlaId in r) || r[dlaId].reasons.every((x) => x.kind !== 'category'));
  assert.equal(hits('Software', ['Engineer']), false);
});

test('accents, case, "A&P" and "F-35" are normalized', () => {
  assert.equal(hits('BÔEING', [], { name: 'Boeing' }), true);
  assert.equal(hits('a&p', ['A&P mechanic']), true);
  assert.equal(hits('F-35', ['Aircraft mechanic (F-35)']), true);
  assert.equal(hits('F-35', ['F-16 engineer'], { description: 'paint booth 35 feet' }), false); // "F-35" is one phrase
});

test('"sheetmetal" written as one word finds sheet metal jobs', () => {
  assert.deepEqual(ids('sheetmetal'), ids('sheet metal'));
  assert.ok(ids('sheetmetal').length >= 1);
});

test('every query part must match (AND)', () => {
  assert.equal(hits('sheet metal', ['Sheet metal mechanic']), true);
  assert.equal(hits('sheet painter', ['Sheet metal mechanic']), false);
});

test('explanations: one role that covers the whole query wins; names need none', () => {
  const r = run('lo tech', mini(['Structures technician', 'LO coatings technician']));
  assert.equal(Search.explain(r.x.reasons), 'Matches: LO coatings technician');
  assert.equal(Search.explain(run('acme', mini(['Welder'])).x.reasons), '');
  assert.equal(Search.explain(run('booth', mini(['Welder'], { description: 'paint booth' })).x.reasons), 'Matches: description');
  assert.equal(Search.explain(run('mech', mini([], { titles: ['Aircraft mechanic'] })).x.reasons), 'Matches: open job “Aircraft mechanic”');
});

test('empty query matches everything with no explanation', () => {
  const r = run('   ');
  assert.equal(Object.keys(r).length, data.employers.length);
  assert.ok(Object.values(r).every((x) => x.reasons.length === 0));
});

// ---------- synonyms file ----------

test('synonyms.json is valid, and bad files are caught', () => {
  assert.deepEqual(Search.validateSynonyms(synonyms), []);
  assert.ok(Search.validateSynonyms({}).length);
  assert.match(Search.validateSynonyms({ groups: [['paint', 'coat'], ['coat', 'seal']] }).join(), /more than one group/);
  assert.match(Search.validateSynonyms({ groups: [['Paint', 'coat']] }).join(), /lowercase/);
  assert.match(Search.validateSynonyms({ groups: [['paint']] }).join(), /at least 2/);
});

// ---------- keyword coverage (Nov 2026 audit) ----------

test('letters and digits split: "F35", "F-35" and "F 35" are the same search; "L3" finds L3Harris', () => {
  assert.deepEqual(ids('F35'), ids('F-35'));
  assert.deepEqual(ids('f 35'), ids('F-35'));
  assert.deepEqual(ids('c130'), ids('C-130'));
  assert.deepEqual(ids('a10'), ids('A-10'));
  assert.ok(ids('F35').length >= 1);
  assert.ok(ids('L3').includes('l3harris'));
});

test('word endings: plurals, "-ing" and "-ship" find the base word', () => {
  assert.deepEqual(ids('mechanics'), ids('mechanic'));
  assert.deepEqual(ids('painters'), ids('painter'));
  assert.deepEqual(ids('interns'), ids('intern'));
  assert.deepEqual(ids('internship'), ids('intern'));
  assert.ok(ids('contracts').includes('dla-hill'), '"contracts" finds Contract specialist');
});

test('typos: a misspelled word is swapped for the closest site word, and says so', () => {
  for (const [typo, fixed, id] of [['northrup', 'northrop', 'northrop-grumman'], ['lockhead', 'lockheed', 'lockheed-martin'], ['machinst', 'machinist', null], ['avoinics', 'avionics', null]]) {
    const r = Search.search(index, typo);
    assert.equal(r.corrected, fixed, typo);
    assert.ok(Object.keys(r.results).length >= 1, typo);
    if (id) assert.ok(r.results[id], `${typo} -> ${id}`);
  }
  // Exact matches never get "corrected", and nonsense finds nothing.
  assert.equal(Search.search(index, 'northrop').corrected, undefined);
  assert.equal(Object.keys(run('zzzzzz')).length, 0);
  assert.equal(Search.search(index, 'zzzzzz').corrected, undefined);
});

test('new synonym groups find the right roles', () => {
  assert.ok(ids('programmer').includes('odyssey-systems'), 'programmer -> software engineer');
  assert.ok(ids('hr').length >= 1, 'hr -> human resources');
  assert.deepEqual(ids('nde'), ids('ndi'));
  assert.deepEqual(ids('ndt'), ids('ndi'));
  assert.deepEqual(ids('accountant'), ids('accounting'));
  assert.deepEqual(ids('qa'), ids('quality assurance'));
  assert.deepEqual(ids('cdl'), ids('driver'));
  assert.ok(ids('electrician').length >= 1, 'electrician -> electrical worker/lineman');
  // "contract specialist" is one phrase now, not "contract" anywhere + "specialist" anywhere.
  const cs = run('contract specialist');
  assert.ok(!cs['el-blake'], 'Help desk specialist is not a contract specialist');
  for (const r of Object.values(cs)) assert.ok(Search.explain(r.reasons), 'every result says why');
});

test('base fire, police and building-trades searches find Air Force civilian jobs', () => {
  const af = 'air-force-civilian-hill';
  // Welder and HVAC came off this card Dec 19, 2026: no Hill posting for either since 2017 (data/ROLES-REVIEW.md).
  for (const q of ['firefighter', 'fire fighter', 'police', 'law enforcement', 'security guard', 'dispatcher']) {
    assert.ok(ids(q).includes(af), `"${q}" should find ${af}`);
  }
  assert.match(Search.explain(run('security guard')[af].reasons), /Police officer/);
  // "security guard" means physical security, not information-system security officers (ISSOs).
  for (const isso of ['accenture-federal', 'command-cyber-solutions', 'fed95']) assert.ok(!ids('security guard').includes(isso), isso);
  assert.ok(ids('teacher').includes('75th-force-support-squadron'), 'teacher -> child and youth program assistant');
  assert.ok(ids('hvac').includes('mc-dean'), 'hvac finds the HVAC critical facility technicians');
  assert.deepEqual(ids('hvacr').sort(), ids('hvac').sort(), 'hvacr is the same as hvac');
});

// The page passes each employer's categories and the category words (see build.mjs searchData).
const catSynonyms = {
  groups: synonyms.groups,
  categories: Object.fromEntries(Object.entries(synonyms.categories).map(([c, terms]) => [c, { label: `Label ${c}`, terms }])),
};
const catIndex = Search.createIndex(
  data.employers.map((e) => ({ id: e.id, name: e.name, description: e.description, roles: e.roles, titles: [], categories: e.categories })),
  catSynonyms,
);
const inCategory = (c) => data.employers.filter((e) => e.categories.includes(c)).map((e) => e.id).sort();

test('category words find every employer in that category, and say which category', () => {
  const entry = inCategory('internships-entry');
  assert.ok(entry.length >= 5);
  for (const q of ['entry level', 'entry-level', 'no experience', 'first job', 'recent graduate']) {
    const found = ids(q, catIndex);
    for (const id of entry) assert.ok(found.includes(id), `"${q}" should find ${id}`);
  }
  const noRole = entry.find((id) => !Search.search(index, 'entry level').results[id]);
  assert.equal(Search.explain(Search.search(catIndex, 'entry level').results[noRole].reasons), 'Matches: Label internships-entry');
  assert.deepEqual(ids('skilled trades', catIndex), inCategory('trades-maintenance'));
});

test('category words rank below real roles in the explanation', () => {
  // An employer with an intern role explains itself with that role, not the category.
  const r = Search.search(catIndex, 'intern').results;
  const withRole = data.employers.find((e) => e.categories.includes('internships-entry') && e.roles.some((x) => /intern/i.test(x)));
  assert.ok(withRole);
  assert.notEqual(Search.explain(r[withRole.id].reasons), 'Matches: Label internships-entry');
});

test('without category data, category words do nothing (the old index still works)', () => {
  assert.deepEqual(ids('no experience'), ids('no experience', Search.createIndex([], synonyms)));
});

// Type words (Dec 28, 2026): "contractor" typed into the search box found only one employer, through a
// "Contractor program security officer" role. The page now passes each employer's type and the type words.
const typeSynonyms = {
  groups: synonyms.groups,
  types: Object.fromEntries(Object.entries(synonyms.types).map(([t, terms]) => [t, { label: `Type ${t}`, terms }])),
};
const typeIndex = Search.createIndex(
  data.employers.map((e) => ({ id: e.id, name: e.name, description: e.description, roles: e.roles, titles: [], categories: e.categories, type: e.type })),
  typeSynonyms,
);
const ofType = (pred) => data.employers.filter((e) => pred(e.type)).map((e) => e.id).sort();

test('type words: "contractor" finds every contractor, and "federal" or "civilian" every federal employer', () => {
  const contractors = ofType((t) => t !== 'federal');
  const federal = ofType((t) => t === 'federal');
  assert.ok(contractors.length >= 50 && federal.length >= 5);
  for (const q of ['contractor', 'contractors', 'Contractor', 'defense contractor', 'government contractor', 'private company']) {
    assert.deepEqual(ids(q, typeIndex), contractors, q);
  }
  for (const q of ['civilian', 'civil service', 'federal civilian', 'gs']) assert.deepEqual(ids(q, typeIndex), federal, q);
  // "federal" also keeps the contractors with Federal in their name.
  const fed = ids('federal', typeIndex);
  for (const id of federal) assert.ok(fed.includes(id), `federal -> ${id}`);
  assert.deepEqual(ids('subcontractor', typeIndex), ofType((t) => t === 'subcontractor'));
  // The card says why: the type's label, unless a role explains it better.
  const noRole = contractors.find((id) => !Search.search(index, 'contractor').results[id]);
  assert.equal(Search.explain(Search.search(typeIndex, 'contractor').results[noRole].reasons), `Matches: Type ${data.employers.find((e) => e.id === noRole).type}`);
  // A type word narrows like any other word, and the halves of a phrase don't turn into type words.
  assert.ok(ids('contractor engineer', typeIndex).every((id) => contractors.includes(id)));
  assert.ok(ids('contractor engineer', typeIndex).length >= 10);
  assert.ok(ids('government', typeIndex).length < 10, 'government alone stays a plain word');
  assert.ok(ids('defense', typeIndex).length < 10, 'defense alone stays a plain word');
});

test('a name split by a space is joined, with a typo fix if needed, and says so', () => {
  for (const [q, fixed, id] of [['lock heed', 'lockheed', 'lockheed-martin'], ['lock head', 'lockheed', 'lockheed-martin'], ['north rop', 'northrop', 'northrop-grumman'], ['boe ing', 'boeing', 'boeing']]) {
    const r = Search.search(index, q);
    assert.equal(r.corrected, fixed, q);
    assert.ok(r.results[id], `${q} -> ${id}`);
  }
  // Two real words that already match are never joined.
  assert.equal(Search.search(index, 'sheet metal').corrected, undefined);
  assert.equal(Search.search(index, 'booz allen').corrected, undefined);
});
