import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';

const require = createRequire(import.meta.url);
const M = require('../assets/match.js');
const S = require('../assets/search.js');
const synonyms = JSON.parse(await readFile(new URL('../data/synonyms.json', import.meta.url), 'utf8'));

// Real titles from the live Openings page (Dec 21, 2026), as the page stores them: norm(title + employer).
const titles = [
  'Child and youth program assistant (ENTRY LEVEL) 75th Force Support Squadron',
  'Aircraft Mechanic Air Force civilian jobs at Hill',
  'A&P Mechanic Boeing',
  'Inventory Management Specialist Defense Logistics Agency',
  'F-35 Structures Technician Lockheed Martin',
  'IT Specialist (INFOSEC) Air Force civilian jobs at Hill',
  'Item Manager Air Force civilian jobs at Hill',
  'Nondestructive Inspector Northrop Grumman',
  'Intern - Engineering Northrop Grumman',
  'Composite Technician Boeing',
  'Aircraft Structures Mechanic 2 Boeing',
  'Physical Scientist Air Force civilian jobs at Hill',
];
const rows = () => titles.map((t, i) => ({ id: String(i), text: S.normalize(t) /* what the build writes into data-text */, types: [], kind: 'contractor', employer: 'x', fresh: false, cleared: false, pay: 0 }));
const find = (rs, q) => rs.filter((r) => M.matches(r, { ...M.empty(), q })).map((r) => titles[Number(r.id)]);

test('Openings filter box: the home page search rules', () => {
  const rs = rows();
  assert.ok(M.useSearch(rs, synonyms));
  // Short words are whole words: "it" isn't "item"; "A&P" is one word, not "a" + "p".
  assert.deepEqual(find(rs, 'it'), ['IT Specialist (INFOSEC) Air Force civilian jobs at Hill']);
  assert.ok(find(rs, 'a&p').includes('A&P Mechanic Boeing') && find(rs, 'a&p').every((t) => /mechanic/i.test(t)));
  // Endings, and "F35" = "F-35".
  assert.equal(find(rs, 'mechanics').length, 3);
  // A synonym phrase also matches its words in any order; "A&P" reaches it through its group.
  assert.ok(find(rs, 'aircraft mechanic').includes('Aircraft Structures Mechanic 2 Boeing'));
  assert.ok(find(rs, 'a&p').includes('Aircraft Structures Mechanic 2 Boeing'));
  assert.equal(find(rs, 'internship').length, 1);
  assert.equal(find(rs, 'composites').length, 1);
  assert.deepEqual(find(rs, 'f35'), ['F-35 Structures Technician Lockheed Martin']);
  // Synonyms: "ndi" finds "Nondestructive".
  assert.deepEqual(find(rs, 'ndi'), ['Nondestructive Inspector Northrop Grumman']);
  // A typo is fixed, and the searcher says which word it used.
  const s = M.useSearch(rs, synonyms);
  assert.equal(find(rs, 'inventroy').length, 1);
  assert.equal(s.corrected('inventroy'), 'inventory');
  // A two-letter "fix" that changes the ending is a different word: "physician" never becomes "physical".
  assert.deepEqual(find(rs, 'physician'), []);
});

test('without useSearch, the filter box falls back to word starts', () => {
  const rs = rows();
  assert.equal(find(rs, 'mech').length, 3);
});

test('everyday words reach the words titles use (data/synonyms.json)', () => {
  const t = ['Senior Software Engineer Draper', 'Manager Software Engineering 3 Northrop Grumman', 'Systems Administrator DLA', 'Database Administrator Lockheed Martin',
    'Sr Principal Systems Engineer Northrop Grumman', 'Custodian 75th Force Support Squadron', 'Information System Security Officer (ISSO) BAE Systems', 'Security Officer Hill AFB'];
  const rs = t.map((x, i) => ({ id: String(i), text: S.normalize(x), types: [], kind: '', employer: '', fresh: false, cleared: false, pay: 0 }));
  M.useSearch(rs, synonyms);
  const f = (q) => rs.filter((r) => M.matches(r, { ...M.empty(), q })).map((r) => t[Number(r.id)]);
  assert.deepEqual(f('developer'), ['Senior Software Engineer Draper']);
  assert.deepEqual(f('software engineer'), ['Senior Software Engineer Draper', 'Manager Software Engineering 3 Northrop Grumman']);
  assert.deepEqual(f('sysadmin'), ['Systems Administrator DLA']);
  assert.deepEqual(f('dba'), ['Database Administrator Lockheed Martin']);
  assert.deepEqual(f('senior engineer'), ['Senior Software Engineer Draper', 'Sr Principal Systems Engineer Northrop Grumman']);
  assert.deepEqual(f('janitor'), ['Custodian 75th Force Support Squadron']);
  assert.deepEqual(f('isso'), ['Information System Security Officer (ISSO) BAE Systems']);
});
