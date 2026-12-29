// The job-type signup (job-type pages and Openings) and the Tuesday email's "New jobs by type" list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  renderTypeSignup, typeSignupText, lowerFirst, renderJobType, renderOpenings, jobTypeMatcher, titleCase, titleCaseHtml,
} from '../scripts/build.mjs';
import { newByType, renderWeeklyEmail } from '../scripts/lib/newsletter.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const data = JSON.parse(await read('data/employers.json'));
const site = JSON.parse(await read('data/site.json'));
const jobTypes = JSON.parse(await read('data/job-types.json'));
const plan = JSON.parse(await read('data/newsletter-plan.json'));
const off = { ...site, newsletter: { subscribeUrl: null, postalAddress: null } };
const ready = { ...site, newsletter: { subscribeUrl: 'https://workathill.beehiiv.com/subscribe', postalAddress: null } };
const byId = (id) => jobTypes.types.find((t) => t.id === id);
const TODAY = '2026-11-30';
const typeTpl = await read('templates/job-type.html');

test('lowerFirst keeps acronyms: "IT, network…" and "NDI & …" stay as written', () => {
  assert.equal(lowerFirst('Aircraft mechanic'), 'aircraft mechanic');
  assert.equal(lowerFirst('IT, network & cybersecurity'), 'IT, network & cybersecurity');
  assert.equal(lowerFirst('NDI & quality inspection'), 'NDI & quality inspection');
});

test('the job-type signup is off until beehiiv is set up, then names the type and tags the link', () => {
  const t = byId('aircraft-mechanic');
  assert.equal(renderTypeSignup(off, 'type-aircraft-mechanic', '../../', t), '');
  const html = renderTypeSignup(ready, `type-${t.id}`, '../../', t);
  assert.match(html, /<h2 id="type-signup-title">Get New Aircraft Mechanic Jobs Every Tuesday<\/h2>/);
  assert.match(html, /with a link to the new aircraft mechanic jobs whenever there are some\./);
  assert.match(html, /href="https:\/\/workathill\.beehiiv\.com\/subscribe\?utm_source=workathill\.com&amp;utm_medium=website&amp;utm_campaign=type-aircraft-mechanic" target="_blank" rel="noopener" data-signup="type-aircraft-mechanic">Sign Up Free/);
  assert.match(html, /href="\.\.\/\.\.\/privacy\/">Privacy<\/a>/);
  assert.ok(!/<form|<script|<iframe/.test(html));
  // One email for everyone: the card never promises a separate per-type email.
  const text = html.replace(/<span class="sr-only">[^<]*<\/span>/g, '').replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(text, /\bonly\b|just for you|alert/i);
});

test('every job type gets a Title Case heading, an escaped lead and a UTM tag within beehiiv\'s 40 characters', () => {
  for (const t of jobTypes.types) {
    const html = renderTypeSignup(ready, `type-${t.id}`, '../../', t);
    const tag = `type-${t.id}`;
    assert.ok(tag.length <= 40, tag);
    assert.ok(html.includes(`utm_campaign=${tag}"`), t.id);
    const { title } = typeSignupText(t);
    assert.equal(titleCase(title), title, `${t.id}: ${title}`);
    assert.ok(!/ & /.test(html.replace(/&amp;/g, '')), `${t.id}: unescaped &`);
  }
  assert.match(typeSignupText(byId('it-cybersecurity')).lead, /new IT, network & cybersecurity jobs/);
});

test('each job-type page shows the signup after the employer cards and before "Good to know"', () => {
  const tpl = typeTpl;
  const t = byId('aircraft-mechanic');
  const html = titleCaseHtml(renderJobType(t, jobTypes, data.bases.hill, data.employers, ready, tpl, null, null, TODAY));
  const cards = html.indexOf('</ul>', html.indexOf('jt-grid'));
  const card = html.indexOf('data-type-signup');
  const tips = html.indexOf('id="h-tips"');
  assert.ok(cards > 0 && card > cards && tips > card, JSON.stringify({ cards, card, tips }));
  assert.match(html, /utm_campaign=type-aircraft-mechanic/);
  assert.doesNotMatch(renderJobType(t, jobTypes, data.bases.hill, data.employers, off, tpl, null, null, TODAY), /data-type-signup/);
});

const jobs = {
  'air-force-civilian-hill': [{ title: 'Aircraft mechanic', url: 'https://www.usajobs.gov/job/1', posted: '2026-11-28' }],
  'lockheed-martin': [{ title: 'Systems Engineer', url: 'https://lockheedmartin.eightfold.ai/careers/job/1', firstSeen: '2026-11-01' }],
};

test('Openings shows the signup under the list (after "Show more"), with each type\'s wording on its menu option', async () => {
  const tpl = await read('templates/openings.html');
  const html = renderOpenings(jobs, data.employers, jobTypes, data.bases.hill, ready, tpl, TODAY, '2026-11-01');
  const list = html.indexOf('id="olist"');
  const more = html.indexOf('id="omore"');
  const card = html.indexOf('data-type-signup');
  assert.ok(list > 0 && more > list && card > more, JSON.stringify({ list, more, card }));
  assert.match(html, /data-placement="openings"/);
  assert.match(html, /utm_campaign=openings"/);
  assert.match(html, /Get New Hill Jobs Every Tuesday/);
  assert.match(html, /<option value="aircraft-mechanic" data-signup-title="Get New Aircraft Mechanic Jobs Every Tuesday" data-signup-lead="[^"]*new aircraft mechanic jobs whenever there are some\.">Aircraft Mechanic \(1\)<\/option>/);
  // No openings, no card; no beehiiv, no card.
  assert.doesNotMatch(renderOpenings({}, data.employers, jobTypes, data.bases.hill, ready, tpl, TODAY, '2026-11-01'), /data-type-signup/);
  assert.doesNotMatch(renderOpenings(jobs, data.employers, jobTypes, data.bases.hill, off, tpl, TODAY, '2026-11-01'), /data-type-signup/);
});

test('openings.js retags the signup link only as https, and keeps the tag short and plain', async () => {
  const js = await read('assets/openings.js');
  assert.match(js, /utm_campaign', placement/);
  assert.match(js, /u\.protocol === 'https:'/);
  assert.match(js, /replace\(\/\[\^a-z0-9-\]\/gi, ''\)\.slice\(0, 40\)/);
  assert.match(js, /textContent = typed \? opt\.dataset\.signupTitle/, 'text, never innerHTML');
  assert.doesNotMatch(js, /innerHTML/);
});

// ---------- the Tuesday email ----------

const types = jobTypes.types.map((t) => ({ id: t.id, name: titleCase(t.name), ok: jobTypeMatcher(t) }));
const snap = (titles) => ({
  date: '2027-01-04',
  employers: [{ id: 'kihomac', name: 'KIHOMAC', jobsUrl: 'https://www.kihomac.com/careers/', titles }],
  events: [],
});

test('newByType counts new titles with the site\'s own matchers, most first, and skips empty types', () => {
  const fresh = [{ id: 'kihomac', titles: ['Aircraft Mechanic', 'Aircraft Mechanic II', 'Software Engineer', 'Zzz'] }];
  const got = newByType(fresh, types);
  assert.equal(got[0].id, 'aircraft-mechanic');
  assert.equal(got[0].n, 2);
  assert.ok(got.every((t) => t.n > 0));
  assert.ok(got.some((t) => t.id === 'software'));
  assert.deepEqual(newByType(null, types), []);
  assert.deepEqual(newByType(fresh, []), []);
});

test('the email lists "New jobs by type" before the employer list, each linking that type on Openings', () => {
  const issue = plan.issues.find((i) => i.sendDate === '2027-01-05');
  const e = renderWeeklyEmail({
    current: snap(['Aircraft Mechanic', 'Medical Technician <b>']), previous: snap([]), issue: { ...issue, hiringReport: undefined },
    tips: plan.tips, employers: data.employers, training: [], jobTypes: types, site: ready, today: '2027-01-04', sendDate: '2027-01-05',
  });
  const heads = [...e.body.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
  assert.ok(heads.indexOf('New jobs by type') === heads.indexOf('New jobs near Hill this week') - 1, heads.join(' | '));
  assert.match(e.body, /<li><a href="https:\/\/workathill\.com\/openings\/\?type=aircraft-mechanic">Aircraft Mechanic<\/a>: 1 new<\/li>/);
  assert.match(e.body, /Medical &amp; Dental<\/a>: 1 new/);
  assert.ok(!e.body.includes('<b>'));
  assert.ok(e.typeCount >= 2);
  // Nothing new: no by-type list.
  const none = renderWeeklyEmail({ current: snap([]), previous: snap([]), issue, tips: plan.tips, employers: data.employers, jobTypes: types, site: ready, today: '2027-01-04', sendDate: '2027-01-05' });
  assert.doesNotMatch(none.body, /New jobs by type/);
});

// Dec 29, 2026: offer the email where job seekers are. Employer pages (where most search visitors land)
// had no signup at all, and every job link opens a new tab, so the moment someone comes back is the ask.
test('the signup card can show a real count of new openings, and leaves it out at zero', () => {
  const html = renderTypeSignup(ready, 'openings', '../', null, { newCount: 63 });
  assert.match(html, /<p class="signup-count"><strong>63 new openings<\/strong> near Hill in the last 7 days\.<\/p>/);
  assert.match(renderTypeSignup(ready, 'openings', '../', null, { newCount: 1 }), /<strong>1 new opening<\/strong>/);
  assert.doesNotMatch(renderTypeSignup(ready, 'openings', '../', null, { newCount: 0 }), /signup-count/);
  assert.doesNotMatch(renderTypeSignup(ready, 'openings', '../', null, { newCount: '5<b>' }), /signup-count/);
});

test('every employer page offers the email after its openings, tagged emp-<id> within beehiiv\'s 40 characters', async () => {
  const { renderEmployerPage } = await import('../scripts/build.mjs');
  const tpl = await read('templates/employer.html');
  const e = data.employers.find((x) => x.id === 'kihomac');
  const jobs = { kihomac: [{ title: 'Craftsman Machinist Technician', posted: '2026-11-28' }, { title: 'Quality Analyst', posted: '2026-10-01' }] };
  const html = renderEmployerPage(e, data.bases.hill, data.employers, ready, tpl, null, null, TODAY, jobTypes, jobs, null);
  assert.match(html, /utm_campaign=emp-kihomac" target="_blank" rel="noopener" data-signup="emp-kihomac"/);
  assert.match(html, /<strong>1 new opening<\/strong> near Hill/);
  assert.match(html, /<script src="\.\.\/\.\.\/assets\/nudge\.js" data-href="https:\/\/workathill\.beehiiv\.com\/subscribe\?[^"]*utm_campaign=return-prompt" defer><\/script>/);
  assert.equal(renderEmployerPage(e, data.bases.hill, data.employers, off, tpl, null, null, TODAY, jobTypes, jobs, null).includes('nudge.js'), false);
  assert.equal(renderEmployerPage(e, data.bases.hill, data.employers, off, tpl, null, null, TODAY, jobTypes, jobs, null).includes('signup-card'), false);
  // beehiiv keeps 40 characters of a UTM tag: the longest ids are cut, never rejected.
  const long = data.employers.reduce((a, x) => (x.id.length > a.id.length ? x : a));
  const longHtml = renderEmployerPage(long, data.bases.hill, data.employers, ready, tpl, null, null, TODAY, jobTypes, {}, null);
  const tag = longHtml.match(/data-signup="(emp-[^"]+)"/)[1];
  assert.ok(tag.length <= 40 && `emp-${long.id}`.startsWith(tag), tag);
});

test('nudge.js builds its bar from text only, takes only an https link, and survives blocked storage', async () => {
  const js = await read('assets/nudge.js');
  assert.match(js, /href\.indexOf\('https:\/\/'\) !== 0\) return;/);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML|document\.write|eval\(/);
  assert.match(js, /try \{ return Number\(window\.localStorage\.getItem\(KEY\)\) \|\| 0; \} catch/);
  assert.match(js, /setAttribute\('data-signup', 'return-prompt'\)/);
  assert.match(js, /a\[data-employer\]/);
});
