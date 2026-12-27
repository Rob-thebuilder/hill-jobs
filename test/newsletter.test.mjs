import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  newsletterReady, validSubscribeUrl, subscribeLink, nextTuesday, validatePlan, newTitles,
  renderWeeklyEmail, renderDraftIssue, ISSUE_BODY_LIMIT, pickProjects,
} from '../scripts/lib/newsletter.mjs';
import { renderSignupFooter, renderPrivacy, validateNewsletter, cspPolicy } from '../scripts/build.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = async (rel) => JSON.parse(await readFile(path.join(ROOT, rel), 'utf8'));
const baseSite = await read('data/site.json');
const plan = await read('data/newsletter-plan.json');
const { employers } = await read('data/employers.json');
const { training } = await read('data/training.json');
const SUB = 'https://workathill.beehiiv.com/subscribe';
const ready = { ...baseSite, newsletter: { subscribeUrl: SUB, postalAddress: 'PO Box 123, Layton, UT 84041' } };
const off = { ...baseSite, newsletter: { subscribeUrl: null, postalAddress: null } };

// ---------- settings ----------

test('signup stays off until a beehiiv subscribe page is set', () => {
  assert.equal(newsletterReady(off), false);
  assert.equal(newsletterReady(ready), true);
  assert.equal(newsletterReady({ ...ready, newsletter: { subscribeUrl: SUB, postalAddress: null } }), true, 'beehiiv carries the address');
  assert.deepEqual(validateNewsletter(baseSite), [], 'the live settings are valid');
  assert.deepEqual(validateNewsletter(off), []);
  assert.deepEqual(validateNewsletter(ready), []);
});

test('only an https beehiiv (or own-domain) subscribe page is accepted', () => {
  const site = 'https://workathill.com';
  for (const ok of [SUB, 'https://workathill.beehiiv.com/', 'https://newsletter.workathill.com/subscribe', 'https://workathill.com/subscribe']) {
    assert.equal(validSubscribeUrl(ok, site), true, ok);
  }
  for (const bad of ['http://workathill.beehiiv.com/subscribe', 'https://beehiiv.com.evil.example/subscribe', 'https://evilbeehiiv.com/x',
    'https://user:pw@workathill.beehiiv.com/', 'javascript:alert(1)', 'https://notworkathill.com/', '', null, 42,
    'https://magic.beehiiv.com/v1/c0284f9b-ab13-40b8-8e96-320fcffca6b8?email={{email}}',
    'https://magic.beehiiv.com/v1/c0284f9b-ab13-40b8-8e96-320fcffca6b8',
    'https://workathill.beehiiv.com/subscribe?email=%7B%7Bemail%7D%7D', 'https://app.beehiiv.com/magic_links']) {
    assert.equal(validSubscribeUrl(bad, site), false, String(bad));
  }
  assert.match(validateNewsletter({ siteUrl: site, newsletter: { subscribeUrl: 'https://example.com/form' } }).join(), /beehiiv subscribe page/);
  assert.match(validateNewsletter({ siteUrl: site, newsletter: { subscribeUrl: null, postalAddress: 'x' } }).join(), /postalAddress/);
  assert.match(validateNewsletter({ siteUrl: site, newsletter: { buttondownUsername: null, sendMode: 'draft' } }).join(), /left over from Buttondown/);
});

test('footer signup is a button to beehiiv with UTM tags, and no form or third-party script', () => {
  assert.equal(renderSignupFooter(off), '');
  const html = renderSignupFooter(ready);
  assert.match(html, /<a class="btn-signup" href="https:\/\/workathill\.beehiiv\.com\/subscribe\?utm_source=workathill\.com&amp;utm_medium=website&amp;utm_campaign=footer" target="_blank" rel="noopener" data-signup="footer">Sign Up Free/);
  assert.match(html, /href="\.\/privacy\/">Privacy<\/a>/);
  assert.match(html, /confirm by email first/);
  assert.ok(!/<form|<script|<iframe/.test(html));
  assert.equal(new URL(subscribeLink(ready, 'x"><b')).searchParams.get('utm_campaign'), 'xb');
});

test('the security policy no longer allows posting forms to an email service', () => {
  const csp = cspPolicy('<html><head></head></html>');
  assert.match(csp, /form-action 'self' https:\/\/api\.web3forms\.com;/);
  assert.ok(!/buttondown|beehiiv/.test(csp));
});

test('privacy page describes the weekly email (beehiiv) only while signup is live', async () => {
  const template = await readFile(path.join(ROOT, 'templates/privacy.html'), 'utf8');
  const on = renderPrivacy(ready, template);
  assert.match(on, /Work At Hill, PO Box 123, Layton, UT 84041/);
  assert.match(on, /The Tuesday email \(optional\)/);
  assert.match(on, /href="https:\/\/www\.beehiiv\.com\/privacy"/);
  assert.match(on, /on Tuesdays/);
  assert.match(on, /mentioned in the next weekly email/);
  assert.ok(!/Buttondown|saved search/i.test(on));
  const off = renderPrivacy({ ...ready, newsletter: { subscribeUrl: null, postalAddress: null } }, template);
  assert.ok(!/weekly email|Tuesday email|beehiiv|PO Box/.test(off), 'no email wording before signup is live');
  for (const html of [on, off]) assert.ok(!html.includes('{{'), 'no unfilled placeholders');
});

test('privacy page has a date, children and changes sections, and a working contact route', async () => {
  const template = await readFile(path.join(ROOT, 'templates/privacy.html'), 'utf8');
  const withForm = renderPrivacy({ ...baseSite, contact: { web3formsKey: '00000000-0000-4000-8000-000000000000' } }, template);
  assert.match(withForm, /Last updated [A-Z][a-z]+ \d{1,2}, \d{4}/);
  assert.match(withForm, /<h2>Children<\/h2>[\s\S]*under 13/);
  assert.match(withForm, /<h2>Changes to this page<\/h2>/);
  assert.match(withForm, /<h2>Contact<\/h2>\s*<p>Questions, or want something deleted\? Use the <a href="\.\.\/#contact-form">Contact Us form<\/a>/);
  assert.ok(!withForm.includes('will be posted here'));
  const nothing = renderPrivacy({ ...baseSite, contact: { web3formsKey: null }, newsletter: { subscribeUrl: null, postalAddress: null } }, template);
  assert.match(nothing, /A way to contact Work At Hill will be posted here soon/);
  assert.ok(!nothing.includes('{{'));
});

// ---------- the plan ----------

test('the newsletter plan is valid: Tuesdays, real employers, tips and training items', () => {
  assert.deepEqual(validatePlan(plan, employers, training), []);
  assert.ok(plan.issues.length >= 12);
  const spot = plan.issues.map((i) => employers.find((e) => e.id === i.spotlight).name);
  assert.deepEqual(spot, [...spot].sort((a, b) => a.localeCompare(b)), 'spotlights go A–Z');
  assert.ok(!plan.issues.some((i) => i.spotlight === 'lockheed-martin'), 'Lockheed waits for the conflict-of-interest check');
});

test('plan validation catches bad dates, ids and tips', () => {
  const bad = {
    tips: { 'Bad Id': { title: '', body: 'x', links: [{ label: 'a', url: 'http://x' }] } },
    issues: [
      { sendDate: '2027-01-06', headline: 'h', lead: 'l', spotlight: 'nope', tip: 'missing', training: 'nada' },
      { sendDate: '2027-01-06', headline: 'h', lead: 'l', spotlight: 'kihomac', tip: 'Bad Id', training: 'davis-composites' },
      { sendDate: 'soon' },
    ],
  };
  const errors = validatePlan(bad, employers, training).join('\n');
  for (const re of [/lowercase words/, /title is missing/, /https URLs/, /not a Tuesday/, /share this sendDate/, /"nope" is not an employer/, /"missing" is not in "tips"/, /"nada" is not a training/, /YYYY-MM-DD/]) {
    assert.match(errors, re);
  }
});

test('next Tuesday: Monday → tomorrow, Tuesday → today, Wednesday → next week', () => {
  assert.equal(nextTuesday('2027-01-04'), '2027-01-05');
  assert.equal(nextTuesday('2027-01-05'), '2027-01-05');
  assert.equal(nextTuesday('2027-01-06'), '2027-01-12');
  assert.equal(nextTuesday('2026-12-31'), '2027-01-05'); // across the new year
});

// ---------- weekly content ----------

const snapshot = (titles, events = []) => ({
  date: '2027-01-04',
  employers: [
    { id: 'kihomac', name: 'KIHOMAC', jobsUrl: 'https://www.kihomac.com/careers/', titles: titles.kihomac || [] },
    { id: 'air-force-civilian-hill', name: 'Air Force civilian jobs at Hill', jobsUrl: 'https://www.usajobs.gov/search/results/?l=Hill%20AFB%2C%20Utah&a=AF1M', titles: titles.af || [] },
  ],
  events,
});
const issue1 = plan.issues.find((i) => i.sendDate === '2027-01-05');
const build = (over = {}) => renderWeeklyEmail({
  current: snapshot({}), previous: snapshot({}), issue: issue1, tips: plan.tips, employers, training,
  site: ready, today: '2027-01-04', sendDate: '2027-01-05', ...over,
});

test('new jobs are the titles that were not there last week; the first run has none', () => {
  const prev = snapshot({ kihomac: ['Machinist'], af: ['Aircraft mechanic'] });
  const cur = snapshot({ kihomac: ['Machinist', 'Master Craftsman Sheet Metal Technician'], af: ['Aircraft mechanic', 'Painter'] });
  assert.deepEqual(newTitles(cur, prev).map((e) => [e.id, e.titles]), [['air-force-civilian-hill', ['Painter']], ['kihomac', ['Master Craftsman Sheet Metal Technician']]]);
  assert.equal(newTitles(cur, null), null);
});

test('a planned issue has all six sections in order, filled from the data files', () => {
  const events = [
    { title: 'Utah Statewide Virtual Job Fair', start: '2027-01-14', city: 'Online (statewide)', url: 'https://jobs.utah.gov/' },
    { title: 'Far Future Fair', start: '2027-03-01T10:00', city: 'Layton, UT', url: 'https://cal.example/2' },
    { title: 'Last Week', start: '2026-12-30T10:00', city: 'Ogden, UT', url: 'https://cal.example/3' },
  ];
  const e = build({ issue: { ...issue1, hiringReport: undefined }, current: snapshot({ kihomac: ['Sheet Metal Technician', 'Aerospace Coater'] }, events), previous: snapshot({ kihomac: [] }) });
  const heads = [...e.body.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
  assert.deepEqual(heads, [
    'Happy New Year: January hiring season is here',
    'New jobs near Hill this week',
    'Employer spotlight: Air Force Civilian Career Training (PALACE Acquire, PCIP, Interns)',
    'Get-hired tip: Let USAJOBS do the searching',
    'Trades &amp; training: Composites',
    'Upcoming events',
  ]);
  assert.match(e.body, /KIHOMAC<\/a> \(2 new\)/);
  assert.match(e.body, /href="https:\/\/workathill\.com\/employers\/af-civilian-career-training\/">More on Work At Hill/);
  assert.match(e.body, /Davis Technical College, Kaysville · 25 credits/);
  assert.match(e.body, /href="https:\/\/usajobshelp\.opm\.gov\/hc\/en-us\/articles\/52888108907411-Create-a-job-alert-to-get-new-jobs-emailed-to-you"/);
  assert.match(e.body, /Thu, Jan 14<\/strong>: <a href="https:\/\/jobs\.utah\.gov\/">Utah Statewide Virtual Job Fair<\/a> · Online \(statewide\)/);
  assert.ok(!e.body.includes('Far Future Fair') && !e.body.includes('Last Week'));
  assert.match(e.body, /not affiliated with or endorsed by/);
  assert.equal(e.subject, 'Hill Jobs This Week (Jan 5): 2 New Jobs and 1 Event');
  assert.equal(e.preview, issue1.headline);
  assert.deepEqual(e.warnings, []);
});

test('every planned issue renders without warnings or template code', () => {
  for (const issue of plan.issues) {
    const e = build({ issue, sendDate: issue.sendDate, projects });
    // With no finished hiring report to quote, an issue that plans one says so and leaves it out.
    assert.equal(e.warnings.length, issue.hiringReport ? 1 : 0, `${issue.sendDate}: ${e.warnings.join()}`);
    assert.ok(!/\{\{|\{%/.test(e.body), issue.sendDate);
  }
});

test('a week with no plan entry still has jobs and events, and warns', () => {
  const e = build({ issue: null, sendDate: '2027-06-01' });
  assert.match(e.warnings.join(), /No issue in data\/newsletter-plan\.json for 2027-06-01/);
  assert.match(e.body, /New jobs near Hill this week/);
  assert.ok(!/Employer spotlight|Get-hired tip/.test(e.body));
});

test('job titles from careers sites cannot inject template code or HTML', () => {
  const e = build({ current: snapshot({ kihomac: ['{{ subscriber.email }} Painter', '<script>x</script> {% if 1 %}Coater'] }) });
  assert.ok(!e.body.includes('{{') && !e.body.includes('{%'));
  assert.ok(!e.body.includes('<script>'));
  assert.match(e.body, /&#123;&#123; subscriber\.email &#125;&#125; Painter/);
});

test('first run says the new-jobs list starts next week', () => {
  const e = build({ current: snapshot({ kihomac: ['Machinist'] }), previous: null });
  assert.match(e.body, /Starting next week, this section lists the jobs posted since the last email/);
  assert.match(e.subject, /: New Jobs and 0 Events/);
});

test('the draft issue has the paste checklist, warnings, and stays under GitHub\'s size limit', () => {
  const md = renderDraftIssue({ email: build(), sendDate: '2027-01-05', previewUrl: 'https://github.com/x/y/actions/runs/1' });
  assert.match(md, /post title: `Hill Jobs This Week \(Jan 5\)/);
  assert.match(md, /schedule it for \*\*Tue, Jan 5, 6:00 a\.m\.\*\* Mountain/);
  assert.match(md, /\[this run\]\(https:\/\/github\.com\/x\/y\/actions\/runs\/1\)/);
  assert.match(md, /---\n\n<h2>Happy New Year/);
  const warned = renderDraftIssue({ email: build({ issue: null, sendDate: '2027-06-01' }), sendDate: '2027-06-01' });
  assert.match(warned, /> \[!WARNING\]\n> No issue in data\/newsletter-plan\.json/);
  const huge = { ...build(), body: '<p>x</p>\n'.repeat(20_000) };
  const cut = renderDraftIssue({ email: huge, sendDate: '2027-01-05' });
  assert.ok(cut.length <= ISSUE_BODY_LIMIT);
  assert.match(cut, /too long for one GitHub issue/);
});

// ---------- the weekly script, end to end, offline ----------

function runWeekly(args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [path.join(ROOT, 'scripts/weekly-email.mjs'), ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    child.stdout.on('data', (d) => (text += d));
    child.stderr.on('data', (d) => (text += d));
    child.on('close', (code) => resolve({ code, text }));
  });
}

test('weekly-email.mjs writes the planned preview, and no draft issue before beehiiv is set up', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'wah-weekly-'));
  try {
    await writeFile(path.join(dir, 'cur.json'), JSON.stringify(snapshot({ kihomac: ['Machinist', 'Aerospace Coater'] })));
    await writeFile(path.join(dir, 'prev.json'), JSON.stringify(snapshot({ kihomac: ['Machinist'] })));
    const out = path.join(dir, 'email.html');
    const issue = path.join(dir, 'issue.md');
    const r = await runWeekly(['--current', path.join(dir, 'cur.json'), '--previous', path.join(dir, 'prev.json'), '--out', out, '--issue', issue, '--send-date', '2027-01-05']);
    assert.equal(r.code, 0, r.text);
    assert.match(r.text, /Send date: 2027-01-05 \(plan: "Happy New Year/);
    assert.match(r.text, /1 new job titles since last week/);
    const html = await readFile(out, 'utf8');
    assert.match(html, /^<!-- Subject: Hill Jobs This Week \(Jan 5\): 1 New Job and 0 Events -->/);
    assert.match(html, /Aerospace Coater/);
    assert.match(html, /Employer spotlight: Air Force Civilian Career Training/);
    if (!newsletterReady(baseSite)) {
      assert.match(r.text, /No draft issue: data\/site\.json newsletter\.subscribeUrl is not set yet/);
      assert.equal(existsSync(issue), false);
    } else {
      assert.match(r.text, /Wrote the draft issue/);
      assert.match(await readFile(issue, 'utf8'), /schedule it for \*\*Tue, Jan 5, 6:00 a\.m\.\*\* Mountain/);
      assert.match(await readFile(`${issue}.title`, 'utf8'), /^Newsletter draft: 2027-01-05 · Happy New Year/);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// ---------- Building at Hill ----------

const { projects } = await read('data/construction.json');

test('Building at Hill: one project in turn by default, placed before events, with no dollar figures', () => {
  const e = build({ projects });
  const heads = [...e.body.matchAll(/<h2>([^<]*)<\/h2>/g)].map((m) => m[1]);
  const at = heads.findIndex((h) => h.startsWith('Building at Hill: '));
  assert.ok(at > -1 && heads[at + 1] === 'Upcoming events', heads.join(' | '));
  assert.match(e.body, /What it means for jobs:<\/strong>/);
  assert.match(e.body, /href="https:\/\/workathill\.com\/building\/#b-[a-z0-9-]+">Every new project near Hill/);
  const section = e.body.slice(e.body.indexOf('<h2>Building at Hill'), e.body.indexOf('<h2>Upcoming events'));
  assert.ok(!/\$|\bbillion\b|\bmillion\b(?!\s+square)/i.test(section), section);
  // Different weeks feature different projects, and every project comes up within one cycle.
  const picks = new Set();
  for (let w = 0; w < projects.length; w++) {
    const d = new Date(Date.UTC(2027, 0, 5 + 7 * w)).toISOString().slice(0, 10);
    picks.add(pickProjects(projects, null, d)[0].id);
  }
  assert.equal(picks.size, projects.length);
});

test('Building at Hill: the plan can feature one or two projects by id; bad ids are caught', () => {
  const two = projects.slice(0, 2).map((p) => p.id);
  const e = build({ projects, issue: { ...issue1, building: two } });
  assert.match(e.body, /<h2>Building at Hill<\/h2>/);
  for (const p of projects.slice(0, 2)) assert.ok(e.body.includes(`<h3>${p.name.replace(/&/g, '&amp;')}</h3>`), p.id);
  const bad = { ...plan, issues: [{ ...issue1, building: ['no-such-project'] }, { ...plan.issues[1], building: [] }] };
  const errors = validatePlan(bad, employers, training, projects).join('\n');
  assert.match(errors, /building "no-such-project" is not a construction\.json id/);
  assert.match(errors, /building must be a list of 1 or 2/);
  assert.deepEqual(validatePlan(plan, employers, training, projects), []);
  assert.equal(build({ projects: [] }).body.includes('Building at Hill'), false);
});

test('the draft checklist reminds you that builders and dollar figures go in beehiiv only', () => {
  const md = renderDraftIssue({ email: build({ projects }), sendDate: '2027-01-05' });
  assert.match(md, /Building at Hill: add the builder or dollar figure in beehiiv if you want them \(they never go in GitHub\)/);
});

// ---------- New on Work At Hill ----------

test('siteNews: optional, 1–4 items, each with text, label and an https link', () => {
  const issue = plan.issues[0];
  const withNews = (siteNews) => ({ ...plan, issues: [{ ...issue, siteNews }] });
  const ok = [{ text: 'A new section for high school students.', label: 'Get Trained', url: 'https://workathill.com/get-trained/#high-school' }];
  assert.deepEqual(validatePlan(withNews(ok), employers, training), []);
  assert.match(validatePlan(withNews([]), employers, training).join(' '), /siteNews must be a list of 1 to 4/);
  assert.match(validatePlan(withNews(Array(5).fill(ok[0])), employers, training).join(' '), /siteNews must be a list of 1 to 4/);
  assert.match(validatePlan(withNews([{ ...ok[0], url: 'http://workathill.com/' }]), employers, training).join(' '), /url must be https/);
  assert.match(validatePlan(withNews([{ ...ok[0], text: 'x'.repeat(241) }]), employers, training).join(' '), /text is missing or over 240/);
  assert.match(validatePlan(withNews([{ ...ok[0], label: '' }]), employers, training).join(' '), /label is missing/);
});

test('siteNews renders as "New on Work At Hill" right under the lead, and not at all when left out', () => {
  const current = { employers: [], events: [] };
  const base = { current, previous: null, tips: plan.tips, employers, training, site: ready, today: '2026-12-14', sendDate: '2026-12-15' };
  const issue = plan.issues.find((i) => i.sendDate === '2026-12-15');
  assert.ok(issue.siteNews?.length, 'the Dec 15 issue has site news');
  const { body } = renderWeeklyEmail({ ...base, issue });
  assert.match(body, /<h2>New on Work At Hill<\/h2>/);
  assert.ok(body.indexOf('New on Work At Hill') < body.indexOf('New jobs near Hill this week'), 'comes before the new jobs');
  for (const n of issue.siteNews) assert.ok(body.includes(n.url.replace(/&/g, '&amp;')), n.url);
  const { siteNews, ...plain } = issue;
  assert.doesNotMatch(renderWeeklyEmail({ ...base, issue: plain }).body, /New on Work At Hill/);
});
