import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { jobTypeMatcher } from '../scripts/build.mjs';

const read = async (rel) => JSON.parse(await readFile(new URL(`../${rel}`, import.meta.url), 'utf8'));
const jt = await read('data/job-types.json');
const employers = (await read('data/employers.json')).employers;
const types = jt.types.map((t) => ({ t, ok: jobTypeMatcher(t) }));
const where = (title) => types.filter(({ ok }) => ok(title)).map(({ t }) => t.id);
const trades = new Set(jt.types.filter((t) => t.group === 'trades').map((t) => t.id));

// Real titles from Hill openings (Dec 2026). Engineers belong under Engineering, never on a trades page.
const engineers = ['System Quality Engineer', 'Associate Quality Engineer', 'Staff Software Quality Engineer - 17934', 'Avionics Engineer', 'Composite Structures Engineer', 'Welding Engineer', 'Airframe Structural Engineer', 'HVAC Engineer', 'Low Observable Engineer', 'Paint and Coatings Engineer', 'Sentinel - Manufacturing Engineers', 'Manager Structural Engineering 2 - 19109'];

test('no engineer title lands on a trades page, and each lands on Engineering', () => {
  for (const title of engineers) {
    const got = where(title);
    assert.ok(!got.some((id) => trades.has(id)), `${title}: ${got}`);
    assert.ok(got.includes('engineering'), `${title}: ${got}`);
  }
});

test('no employer role with "engineer" in it is listed on a trades page', () => {
  for (const e of employers) for (const r of e.roles || []) if (/engineer/i.test(r)) assert.ok(!where(r).some((id) => trades.has(id)), `${e.id}: ${r}`);
});

test('trades titles still land on their trades pages', () => {
  const cases = { 'Aircraft Inspector 1/2': 'ndi-quality', 'Non-Destructive Test Technician 1': 'ndi-quality', 'Senior Quality Inspector/NDI Level II Inspector': 'ndi-quality', 'Structures Technician, F-35 - Level 4': 'sheet-metal-machinist', 'Aircraft Electrical System Technician': 'avionics-electronics', 'Maintenance Mechanic 3 / 4 (Millwright)': 'custodial-facilities', 'Aircraft mechanic': 'aircraft-mechanic', 'LO coatings technician (F-35)': 'painting-coatings' };
  for (const [title, id] of Object.entries(cases)) assert.ok(where(title).includes(id), `${title}: ${where(title)}`);
});

test('IT and computer science titles land on the tech pages', () => {
  const cases = { 'Information technology specialist NH-2210-03': 'it-cybersecurity', 'Domain System Administrator': 'it-cybersecurity', 'Computer Support 3 - 19946 - Roy Utah': 'it-cybersecurity', 'Computer Scientist': 'software', 'Data Scientist': 'software' };
  for (const [title, id] of Object.entries(cases)) assert.ok(where(title).includes(id), `${title}: ${where(title)}`);
});

// Environmental cleanup contractors whose hands-on field technicians fit Trades & Maintenance better than Engineering (Rob's call).
const HANDS_ON_FIELD = new Set(['aptim', 'hgl']);

test('Trades & Maintenance employers have at least one trades role', () => {
  for (const e of employers.filter((x) => x.categories.includes('trades-maintenance') && !HANDS_ON_FIELD.has(x.id))) {
    assert.ok((e.roles || []).some((r) => where(r).some((id) => trades.has(id))), `${e.id} is tagged trades-maintenance but no role is a trade`);
  }
});
