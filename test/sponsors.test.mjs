// Sponsors: the only paid spots. Free for job seekers, every employer listed free A–Z, nobody pays
// to rank higher, and any sponsor clearly labeled and kept apart from the listings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  advertiseStatus, validateAdvertise, validateSponsors, activeSponsors, pickSponsor,
  renderSponsorSlot, renderNewsletterSponsor, sponsorConflicts,
} from '../scripts/lib/sponsors.mjs';
import {
  renderBase, renderJobType, renderAdvertise, renderAbout, renderPrivacy, renderAnalytics, optionalPaths, withSecurityMeta,
} from '../scripts/build.mjs';
import { renderWeeklyEmail } from '../scripts/lib/newsletter.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const json = async (rel) => JSON.parse(await read(rel));
const data = await json('data/employers.json');
const site = await json('data/site.json');
const file = await json('data/sponsors.json');
const { training } = await json('data/training.json');
const jobTypes = await json('data/job-types.json');
const plan = await json('data/newsletter-plan.json');
const T = {
  base: await read('templates/base.html'),
  jobType: await read('templates/job-type.html'),
  advertise: await read('templates/advertise.html'),
  about: await read('templates/about.html'),
  privacy: await read('templates/privacy.html'),
};

const sponsor = (over = {}) => ({ ...file._example, id: 'acme-school', approved: true, start: '2027-02-01', end: '2027-02-28', ...over });
const withSponsors = (...s) => ({ sponsors: s });
const live = { ...site, advertise: { ...site.advertise, status: 'live' } };
const preview = { ...site, advertise: { ...site.advertise, status: 'preview' } };
const off = { ...site, advertise: { ...site.advertise, status: 'off' } };

test('sponsors.json and the advertise settings are valid; the page ships as a preview', () => {
  assert.deepEqual(validateSponsors(file, data.employers, training), []);
  assert.deepEqual(validateAdvertise(site), []);
  assert.equal(advertiseStatus(site), 'preview', 'the sponsor page stays unlinked until Rob turns it on');
  assert.deepEqual(validateSponsors(withSponsors(file._example), data.employers, training), [], 'the documented example is itself valid');
});

test('validation catches unsafe or broken sponsors', () => {
  const errs = (s) => validateSponsors(withSponsors(s), data.employers, training).join('\n');
  assert.match(errs(sponsor({ url: 'http://example.com/' })), /https/);
  assert.match(errs(sponsor({ url: 'javascript:alert(1)' })), /https/);
  assert.match(errs(sponsor({ end: '2027-01-01' })), /end is before start/);
  assert.match(errs(sponsor({ approved: 'yes' })), /approved/);
  assert.match(errs(sponsor({ placements: ['listings'] })), /placements/);
  assert.match(errs(sponsor({ kind: 'employer', employerId: null })), /employerId/);
  assert.match(errs(sponsor({ kind: 'employer', employerId: 'not-a-real-employer' })), /not in employers\.json/);
  assert.match(errs(sponsor({ trainingIds: ['nope'] })), /not in training\.json/);
  assert.match(errs(sponsor({ headline: 'Get ranked first on Work At Hill' })), /ranking/);
  assert.match(errs(sponsor({ body: 'Finish our course, guaranteed job at Hill.' })), /guaranteed/);
  assert.match(errs(sponsor({ headline: 'x'.repeat(71) })), /headline/);
  assert.match(validateSponsors(withSponsors(sponsor(), sponsor()), data.employers, training).join(), /duplicate id/);
  assert.match(validateAdvertise({ advertise: { status: 'on' } }).join(), /advertise\.status/);
  assert.match(validateAdvertise({ advertise: { status: 'live', audience: { monthlyVisitors: 'lots' } } }).join(), /monthlyVisitors/);
  assert.match(validateAdvertise({ advertise: { status: 'live', rates: [{ placement: 'site' }] } }).join(), /price/);
});

test('a sponsor shows only when approved and inside its dates; several take turns by day', () => {
  const a = sponsor({ id: 'a' });
  const b = sponsor({ id: 'b', placements: ['site'] });
  const unapproved = sponsor({ id: 'c', approved: false });
  const f = withSponsors(a, b, unapproved);
  assert.deepEqual(activeSponsors(f, 'site', '2027-01-31').map((s) => s.id), []);
  assert.deepEqual(activeSponsors(f, 'site', '2027-02-01').map((s) => s.id), ['a', 'b']);
  assert.deepEqual(activeSponsors(f, 'site', '2027-02-28').map((s) => s.id), ['a', 'b']);
  assert.deepEqual(activeSponsors(f, 'site', '2027-03-01').map((s) => s.id), []);
  assert.deepEqual(activeSponsors(f, 'newsletter', '2027-02-10').map((s) => s.id), ['a']);
  const picks = new Set(['2027-02-01', '2027-02-02', '2027-02-03'].map((d) => pickSponsor(f, 'site', d).id));
  assert.deepEqual([...picks].sort(), ['a', 'b'], 'both sponsors get days');
  assert.equal(pickSponsor(f, 'site', '2027-02-02').id, pickSponsor(f, 'site', '2027-02-02').id, 'same day, same sponsor');
  assert.equal(pickSponsor(withSponsors(), 'site', '2027-02-02'), null);
  assert.equal(pickSponsor(file, 'site', '2027-02-02'), null, 'no sponsors shipped');
});

test('the sponsor box is labeled, marked rel="sponsored", escaped and counted', () => {
  const html = renderSponsorSlot(sponsor({ headline: 'Night <b>classes</b>' }), site, '../../', 'job_type');
  assert.match(html, /^<aside class="sponsor wrap" aria-label="Sponsored">/);
  assert.match(html, /<p class="sponsor-label">Sponsored<\/p>/);
  assert.match(html, /rel="sponsored noopener"/);
  assert.match(html, /data-sponsor="acme-school" data-placement="job_type"/);
  assert.match(html, /Night &lt;b&gt;classes&lt;\/b&gt;/);
  assert.match(html, /don't change who's listed or the A–Z order/);
  assert.ok(!/data-employer=/.test(html), 'a sponsor click is never counted as an employer "View jobs" click');
  assert.match(html, /href="\.\.\/\.\.\/about\/#how-listings-work"/, 'links to the About rules while the sponsor page is unlinked');
  assert.match(renderSponsorSlot(sponsor(), live, '../../', 'job_type'), /href="\.\.\/\.\.\/advertise\/"/);
  assert.equal(renderSponsorSlot(null, site, '', 'home'), '');
  assert.ok(!/style=/.test(html), 'no inline styles (CSP)');
});

const strip = (html) => html.replace(/<aside class="sponsor[\s\S]*?<\/aside>\n/, '');
const cardOrder = (html) => [...html.matchAll(/data-employer="([^"]+)"/g)].map((m) => m[1]);

test('a sponsor never changes the listings: home page and job-type pages are identical apart from the box', () => {
  const s = sponsor({ kind: 'employer', employerId: data.employers.find((e) => e.base === 'hill').id });
  const home = (sp) => renderBase('hill', data.bases.hill, data.employers, site, T.base, null, null, null, { sponsor: sp });
  const without = home(null);
  const withBox = home(s);
  assert.notEqual(withBox, without);
  assert.equal(strip(withBox), without);
  assert.deepEqual(cardOrder(withBox), cardOrder(without), 'A–Z order unchanged');
  assert.ok(withBox.indexOf('class="sponsor wrap"') > withBox.indexOf('</main>'), 'the box sits outside the listings');
  for (const t of jobTypes.types.slice(0, 5)) {
    const page = (sp) => renderJobType(t, jobTypes, data.bases.hill, data.employers, site, T.jobType, null, null, '2027-02-02', null, sp);
    const a = page(null);
    const b = page(s);
    assert.equal(strip(b), a, `${t.id}: only the sponsor box differs`);
    assert.ok(b.indexOf('class="sponsor wrap"') > b.indexOf('</main>'), `${t.id}: box after the listings`);
  }
});

test('pages with a sponsor box still pass the CSP (no new inline script or style)', () => {
  const html = withSecurityMeta(renderBase('hill', data.bases.hill, data.employers, site, T.base, null, null, null, { sponsor: sponsor() }));
  const box = html.match(/<aside class="sponsor[\s\S]*?<\/aside>/)[0];
  assert.ok(!/<script|style=|\son\w+=/.test(box));
});

test('/advertise/: a noindex draft linked from nowhere until it goes live', () => {
  const counts = { employers: 70, jobTypes: jobTypes.types.length };
  const draft = renderAdvertise(preview, T.advertise, counts);
  assert.match(draft, /<meta name="robots" content="noindex">/);
  assert.match(draft, /<strong>Draft\.<\/strong>/);
  assert.ok(!optionalPaths(preview).includes('/advertise/'), 'not in the sitemap');
  const about = (s) => renderAbout(s, T.about, 70);
  assert.ok(!about(preview).includes('advertise/'), 'About page does not link the draft');
  assert.ok(!about(preview).includes('Sponsor or advertise'), 'no form choice yet');
  const homePreview = renderBase('hill', data.bases.hill, data.employers, preview, T.base, null, null, null, {});
  assert.ok(!homePreview.includes('advertise/'), 'footer does not link the draft');

  const pub = renderAdvertise(live, T.advertise, counts);
  assert.ok(!pub.includes('noindex'));
  assert.ok(!pub.includes('Draft.'));
  assert.ok(optionalPaths(live).includes('/advertise/'));
  assert.match(about(live), /href="\.\.\/advertise\/"/);
  assert.match(about(live), /data-topic="sponsor"/);
  assert.match(renderBase('hill', data.bases.hill, data.employers, live, T.base, null, null, null, {}), /<a href="\.\/advertise\/">Sponsor<\/a>/);
  assert.equal(renderAdvertise(off, T.advertise, counts).includes('Sponsor Work At Hill'), true, 'renders, but the build skips it when off');
});

test('/advertise/ states the rules and never invents audience numbers', () => {
  const page = renderAdvertise(live, T.advertise, { employers: 70, jobTypes: 30 });
  for (const rule of ['Free for job seekers, always', 'Listings can\'t be bought', 'Always labeled', 'No job seeker data', 'Editorial stays separate']) assert.ok(page.includes(rule), rule);
  assert.ok(!/people a month use the site|people get the Tuesday email/.test(page), 'no audience numbers until Rob fills them in');
  assert.match(page, /Rates on request/);
  const filled = renderAdvertise({ ...live, advertise: { status: 'live', audience: { monthlyVisitors: 4200, subscribers: 310, asOf: '2027-03-01' }, rates: [{ placement: 'newsletter', price: '$100 per issue' }] } }, T.advertise, { employers: 70 });
  assert.match(filled, /<strong>4,200<\/strong> people a month use the site \(as of /);
  assert.match(filled, /<strong>310<\/strong> people get the Tuesday email/);
  assert.match(filled, /<strong>Tuesday email:<\/strong> \$100 per issue/);
  assert.ok(!filled.includes('Rates on request'));
  assert.ok(!/\{\{|\}\}/.test(page), 'every placeholder filled');
});

test('privacy page explains sponsor click counts only when sponsors can appear', () => {
  assert.ok(!renderPrivacy(site, T.privacy).includes('Sponsors:'));
  const on = renderPrivacy(site, T.privacy, { sponsorsOn: true });
  assert.match(on, /<strong>Sponsors:<\/strong>/);
  assert.match(on, /never shares your name, email or anything else with a sponsor/);
});

test('analytics counts sponsor clicks as their own event', () => {
  const tag = renderAnalytics(site);
  assert.match(tag, /closest\('a\[data-sponsor\]'\)/);
  assert.match(tag, /gtag\('event', 'sponsor_click'/);
  assert.doesNotThrow(() => new Function(tag.match(/<script>\n([\s\S]*?)<\/script>/)[1]));
});

test('Tuesday email: one labeled sponsor block between rules, never touching the job list', () => {
  const snapshot = { date: '2027-02-08', employers: [{ id: 'kihomac', name: 'KIHOMAC', jobsUrl: 'https://www.kihomac.com/careers/', titles: ['Machinist'] }], events: [] };
  const prev = { ...snapshot, employers: [{ ...snapshot.employers[0], titles: [] }] };
  const issue = plan.issues[0];
  const ready = { ...site, newsletter: { subscribeUrl: 'https://workathill.beehiiv.com/subscribe', postalAddress: 'PO Box 1, Clearfield, UT 84089' } };
  const email = (sp) => renderWeeklyEmail({ current: snapshot, previous: prev, issue, tips: plan.tips, employers: data.employers, training, sponsor: sp, site: ready, today: '2027-02-08', sendDate: '2027-02-09' });
  const plain = email(null);
  const paid = email(sponsor());
  assert.ok(!plain.body.includes('SPONSORED'));
  const block = renderNewsletterSponsor(sponsor()).join('\n');
  assert.ok(paid.body.includes(block));
  assert.equal(paid.body.replace(`${block}\n`, ''), plain.body, 'the rest of the email is unchanged');
  assert.ok(paid.body.indexOf('SPONSORED') > paid.body.indexOf('New jobs near Hill this week'), 'after the job list');
  assert.match(block, /^<hr>\n<p><strong>SPONSORED<\/strong>/);
  assert.match(block, /rel="sponsored noopener"/);

  const spotlightClash = email(sponsor({ kind: 'employer', employerId: issue.spotlight }));
  assert.ok(spotlightClash.warnings.some((w) => /spotlight/.test(w)));
  assert.deepEqual(sponsorConflicts(sponsor({ trainingIds: [issue.training] }), issue).length, 1);
  assert.deepEqual(sponsorConflicts(sponsor(), issue), []);
});
