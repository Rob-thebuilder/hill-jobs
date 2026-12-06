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

test('look-alike words do not pull jobs into the wrong field', () => {
  const not = {
    'Sentinel - Electromagnetic Environmental Effects System Engineer - 17924*': 'environmental',
    'Principal/Sr. Principal Mechanical Engineer - Environmental Control Systems': 'environmental',
    'Sentinel - Systems Engineer - Power & Distribution (Levels T03/T04) - 20756': 'logistics-supply',
    'Power Supply Design Engineer': 'logistics-supply',
    'Industrial Security Analyst - Level 2/3': 'it-cybersecurity',
    'International Trade Specialist': 'internships-entry',
    'Internal Auditor': 'internships-entry',
    'Business Developer': 'software',
    'Data Restore Technician': 'retail-food',
  };
  for (const [title, id] of Object.entries(not)) assert.ok(!where(title).includes(id), `${title} should not be on ${id}: ${where(title)}`);
  const is = { 'Industrial Security Analyst - Level 2/3': 'fire-police-security', 'Security Controls Assessor Representative (SCAR)': 'it-cybersecurity', 'Application Security Engineer': 'it-cybersecurity', 'Engineer (Palace Acquire Intern)': 'internships-entry', 'Store Associate': 'retail-food', 'Sentinel Principal / Sr Principal Environmental Engineer - 20680': 'environmental' };
  for (const [title, id] of Object.entries(is)) assert.ok(where(title).includes(id), `${title} should be on ${id}: ${where(title)}`);
});

test('Engineering employers have an engineering role, unless they are tagged for other work too', () => {
  const ok = jobTypeMatcher(jt.types.find((t) => t.id === 'engineering'));
  for (const e of employers.filter((x) => x.categories.includes('engineering') && x.categories.length === 1)) {
    assert.ok((e.roles || []).some(ok), `${e.id} is listed only under Engineering but has no engineering role`);
  }
});

test('program, contracts, writing, logistics, manufacturing and science titles land on their pages (Dec 6 openings)', () => {
  const cases = {
    'Sentinel Principal Project Management - 20481': 'business-finance',
    'Program Cost and Schedule Control Analyst': 'business-finance',
    'Sentinel - Principal Configuration Analyst - 16313': 'business-finance',
    'Contract Administrator (Level 2 or Level 3)': 'business-finance',
    'Principal / Sr Principal Proposal Analyst - Level 3 or 4': 'business-finance',
    'Strategic Buyer': 'business-finance',
    'Director of Programs 1 - Launch Center': 'business-finance',
    'Electrical Systems Architect/ Principal Electrical Systems Architect*': 'engineering',
    'Test Conductor / Principal Test Conductor - 20772': 'engineering',
    'Computer Aided Design Operator 3 - Sustaining Engineering (17835)': 'engineering',
    'ECAD Layout Designer': 'engineering',
    'Structural Engineering Support (HSTAB) Principal F-16-214': 'engineering',
    'HR Specialist (Classification & Recruitment/Placement)': 'admin-hr',
    'Paralegal 3/4': 'admin-hr',
    'Sentinel - Technical Editor / Writer - 18881 18882': 'admin-hr',
    'Aircraft Equipment Expediter 2/3 (B-Shift)': 'logistics-supply',
    'Driver Heavy Vehicles Level 2': 'logistics-supply',
    'Transportation Assistant': 'logistics-supply',
    'Manufacturing Technician – Level 2': 'sheet-metal-machinist',
    'Maintenance Technician Level 3/4': 'custodial-facilities',
    'Occupational safety and health specialist': 'environmental',
    Physicist: 'science',
    Chemist: 'science',
    Mathematician: 'science',
    'Operations Research Analyst': 'science',
    'Research Scientist Sr - E3': 'science',
  };
  for (const [title, id] of Object.entries(cases)) assert.ok(where(title).includes(id), `${title}: ${where(title)}`);
});

test('the wider business rules do not pull in engineers, and science does not take software titles', () => {
  for (const t of ['Sentinel - Subcontract Technical Engineer (T02 - T03) - 19139*', 'Sentinel - Systems/Principal Systems Engineer - Supplier Management - 18920', 'Project Engineering Manager']) {
    assert.ok(!where(t).includes('business-finance'), `${t}: ${where(t)}`);
  }
  for (const t of ['Computer Scientist', 'Data Scientist']) {
    assert.ok(!where(t).includes('science'), `${t}: ${where(t)}`);
    assert.ok(where(t).includes('software'), `${t}: ${where(t)}`);
  }
});
