// Weekly WARN layoff watch (scripts/warn-watch.mjs). The fixture is a trimmed copy of the real
// Utah Workforce Services page, saved 2026-12-06.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  parseNoticeDate, parseWarnPage, noticeKey, nearbyPlaces, companyMatcher, classify, readState, nextState, renderReport,
} from '../scripts/warn-watch.mjs';
import { reviewedNames } from '../scripts/find-employers.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const json = async (rel) => JSON.parse(await read(rel));
const cfg = await json('data/warn-watch.json');
const locs = await json('data/locations.json');
const { employers } = await json('data/employers.json');
const discovery = await json('data/discovery.json');
const html = await read('test/fixtures/warn-notices.html');
const places = [...locs.hillNames, ...locs.places, ...cfg.places];
const statewide = new RegExp(cfg.statewidePattern, 'i');

test('settings: the official page over https, a pattern that compiles, a lookback', () => {
  assert.equal(cfg.url, 'https://jobs.utah.gov/employer/business/warnnotices.html');
  assert.ok(statewide.test('State of Utah') && statewide.test('Statewide') && statewide.test('Utah'));
  assert.ok(!statewide.test('Salt Lake City') && !statewide.test('North Salt Lake'));
  assert.ok(cfg.lookbackDays >= 30 && cfg.lookbackDays <= 400);
});

test('dates: the page\'s short forms, including a one-digit day', () => {
  assert.equal(parseNoticeDate('10/30/26'), '2026-10-30');
  assert.equal(parseNoticeDate('06/2/25'), '2025-06-02');
  assert.equal(parseNoticeDate('1/7/2027'), '2027-01-07');
  assert.equal(parseNoticeDate('01/07//09'), '2009-01-07', 'a typo on the 2009 table');
  assert.equal(parseNoticeDate('3/4', 2026), '2026-03-04');
  assert.equal(parseNoticeDate('02/30/26'), null);
  assert.equal(parseNoticeDate('TBD'), null);
});

test('page: every row of every year, newest first, with workers as numbers and <br> as a space', () => {
  const n = parseWarnPage(html);
  assert.equal(n.length, 38);
  assert.deepEqual(n[0], { date: '2026-10-30', company: 'Point Designs', location: 'Bountiful', workers: 8, year: 2026 });
  assert.ok(n.some((x) => x.date === '2025-06-02' && x.company === 'Clearfield Job Corps' && x.workers === 370));
  assert.ok(n.some((x) => x.company === 'Emery County Coal Resources aka - Lila Canyon Mine'));
  assert.ok(n.every((x, i) => i === 0 || n[i - 1].date >= x.date));
  assert.deepEqual(parseWarnPage('<h2>WARN Notices</h2><p>No table</p>'), []);
});

test('places: Northern Utah cities and counties near Hill count; Salt Lake and Utah County do not', () => {
  assert.deepEqual(nearbyPlaces('Ogden', places), ['Ogden']);
  assert.deepEqual(nearbyPlaces('Hill AFB', places), ['Hill AFB']);
  assert.deepEqual(nearbyPlaces('Davis County', places), ['Davis County']);
  assert.deepEqual(nearbyPlaces('Salt Lake City', places), []);
  assert.deepEqual(nearbyPlaces('North Salt Lake', places), [], 'not on the list (Salt Lake County line)');
  assert.deepEqual(nearbyPlaces('Provo and Springville', places), []);
  assert.deepEqual(nearbyPlaces('Roy', places), ['Roy']);
  assert.deepEqual(nearbyPlaces('Royal Oak', places), [], 'whole words only');
});

test('companies: site employers, their aliases and reviewed candidates match; look-alikes do not', async () => {
  const match = companyMatcher({ employers, discoveryAliases: discovery.aliases, reviewed: reviewedNames(await read('data/CANDIDATES.md')) });
  assert.deepEqual(match('Sumaria Systems Inc.'), { name: 'Sumaria Systems', onSite: false });
  assert.deepEqual(match('Northrop Grumman Systems Corporation'), { name: 'Northrop Grumman', onSite: true });
  assert.deepEqual(match('Lockheed Martin Corporation'), { name: 'Lockheed Martin', onSite: true });
  assert.equal(match('Booz Allen Hamilton Inc.')?.onSite, true, 'discovery alias');
  assert.equal(match('Domo Inc.'), null);
  assert.equal(match('Systems Inc.'), null);
});

test('classify: near Hill, Hill companies elsewhere, statewide, then the rest', () => {
  const match = (name) => (/northrop/i.test(name) ? { name: 'Northrop Grumman', onSite: true } : null);
  const notices = [
    { date: '2026-11-01', company: 'Northrop Grumman', location: 'Salt Lake City', workers: 120 },
    { date: '2026-11-02', company: 'Acme', location: 'Clearfield', workers: 100 },
    { date: '2026-11-03', company: 'Big Bank', location: 'State of Utah', workers: 20 },
    { date: '2026-11-04', company: 'Candy Co', location: 'Orem', workers: 60 },
  ];
  const g = classify(notices, { places, statewide, match });
  assert.deepEqual([g.near, g.company, g.statewide, g.other].map((l) => l.map((x) => x.company)), [['Acme'], ['Northrop Grumman'], ['Big Bank'], ['Candy Co']]);
  assert.deepEqual(g.near[0].places, ['Clearfield']);
});

test('state: a notice is new once; old keys fall out after the lookback', () => {
  const n = { date: '2026-01-13', company: 'Sumaria Systems Inc.', location: 'Ogden' };
  assert.equal(noticeKey(n), '2026-01-13|sumaria systems|ogden');
  const s1 = nextState({}, [n], '2026-12-07', 365);
  assert.deepEqual(s1, { '2026-01-13|sumaria systems|ogden': '2026-12-07' });
  const s2 = nextState({ ...s1, '2024-01-01|old|x': '2024-02-01', bad: 7 }, [], '2026-12-14', 365);
  assert.deepEqual(s2, s1);
  const md = renderReport({ date: '2026-12-07', url: cfg.url, state: s1 });
  assert.deepEqual(readState(md), s1);
  assert.deepEqual(readState('no state here'), {});
  assert.deepEqual(readState('<!-- warn-watch-state [1] -->'), {});
});

test('report: tables per group, page text escaped, no stray links or @mentions', () => {
  const g = classify([
    { date: '2026-10-30', company: 'Point Designs', location: 'Bountiful', workers: 8 },
    { date: '2026-10-29', company: '[Evil](https://x.example) @someone <b>', location: 'Layton', workers: null },
  ], { places, statewide, match: () => null });
  const md = renderReport({ ...g, date: '2026-12-07', url: cfg.url, totalOnPage: 38 });
  assert.match(md, /## Near Hill \(2\)/);
  assert.match(md, /\| 2026-10-30 \| Point Designs \| Bountiful \| 8 \| – \| Bountiful \|/);
  assert.match(md, /\\\[Evil\\\]\(https:\/\/x\.example\) &#64;someone b \| Layton \| \? \|/);
  assert.ok(!md.includes('<b>'));
  assert.match(md, /## Hill companies elsewhere in Utah \(0\)\nNothing new\./);
  assert.match(md, /Read 38 notices on the page/);
});

test('real page: a first run flags Sumaria in Ogden as a reviewed Hill company', async () => {
  const match = companyMatcher({ employers, discoveryAliases: discovery.aliases, reviewed: reviewedNames(await read('data/CANDIDATES.md')) });
  const recent = parseWarnPage(html).filter((n) => n.date >= '2025-12-07');
  const g = classify(recent, { places, statewide, match });
  const sumaria = g.near.find((n) => /sumaria/i.test(n.company));
  assert.deepEqual([sumaria.places, sumaria.match.onSite, sumaria.workers], [['Ogden'], false, 59]);
  assert.deepEqual(g.near.map((n) => n.company), ['Point Designs', 'Sumaria Systems Inc.']);
  assert.deepEqual(g.statewide.map((n) => n.company), ['Nordstrom Card Services']);
});

test('workflow: weekly, read-only contents, pinned actions, new issue only when something is new', async () => {
  const yml = await read('.github/workflows/warn-watch.yml');
  assert.match(yml, /cron: '0 15 \* \* 1'/);
  assert.match(yml, /permissions:\n  contents: read\n  issues: write/);
  assert.match(yml, /persist-credentials: false/);
  for (const m of yml.matchAll(/uses: (\S+)/g)) assert.match(m[1], /@[0-9a-f]{40}$/, `${m[1]} pinned to a commit`);
  assert.match(yml, /if \[ "\$total" -gt 0 \]/);
  assert.match(yml, /--label warn-watch/);
});
