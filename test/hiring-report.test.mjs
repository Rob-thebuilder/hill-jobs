// The monthly Hill hiring report: what counts as new, when months are compared, and the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildReport, validateHiringReport, monthEnd, previousMonth } from '../scripts/lib/hiring-report.mjs';
import { renderHiringReport, renderOpenings, renderNewsPage, optionalPaths, pageEntries, validateHiringReportStatus } from '../scripts/build.mjs';
import { renderWeeklyEmail } from '../scripts/lib/newsletter.mjs';

const readText = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const read = async (rel) => JSON.parse(await readText(rel));
const site = await read('data/site.json');
const { employers, bases } = await read('data/employers.json');
const jobTypes = await read('data/job-types.json');
const file = await read('data/hiring-report.json');
const template = await readText('templates/hiring-report.html');
const live = { ...site, hiringReport: { status: 'live' } };
const preview = { ...site, hiringReport: { status: 'preview' } };

const job = (employer, title, firstSeen, posted = firstSeen) => ({ employer, title, firstSeen, ...(posted ? { posted } : {}) });
const day = (date, openings, status = {}) => {
  const ids = [...new Set([...openings.map((o) => o.employer), ...Object.keys(status)])];
  return { date, openings, sources: Object.fromEntries(ids.map((id) => [id, { status: status[id] || 'read', openings: 0 }])) };
};
const days = (month, n) => Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
const newBy = (r) => Object.fromEntries(r.employers.filter((x) => x.new).map((x) => [x.id, x.new]));

test('new means first seen this month and posted within a week of that', () => {
  const old = job('boeing', 'Old job', '2026-12-01');
  const r = buildReport([
    day('2026-12-04', [old]),
    day('2026-12-05', [old, job('boeing', 'Really new', '2026-12-05'), job('boeing', 'Missed for weeks', '2026-12-05', '2026-10-21'), job('boeing', 'No date given', '2026-12-05', null)]),
  ], '2026-12');
  assert.deepEqual(newBy(r), { boeing: 2 });
  assert.equal(r.open, 4);
  assert.equal(r.complete, false);
});

test('a careers site that half-answers for a day adds nothing when its jobs come back', () => {
  const a = job('draper', 'Engineer A', '2026-12-01');
  const b = job('draper', 'Engineer B', '2026-12-01');
  const r = buildReport([day('2026-12-04', [a, b]), day('2026-12-05', [a]), day('2026-12-06', [a, b])], '2026-12');
  assert.equal(r.new, 0);
  assert.equal(r.open, 2);
});

test("an employer added to the site mid-month doesn't count its whole list as new", () => {
  const b = job('boeing', 'Old job', '2026-12-01');
  const added = [1, 2, 3].map((n) => job('kbr', `Job ${n}`, '2026-12-10', null));
  const r = buildReport([day('2026-12-04', [b]), day('2026-12-10', [b, ...added]), day('2026-12-11', [b, ...added, job('kbr', 'Job 4', '2026-12-11')])], '2026-12');
  assert.deepEqual(newBy(r), { kbr: 1 });
});

test('an older opening with a new posting date is counted apart, not as new', () => {
  const r = buildReport([
    day('2026-12-04', [job('leidos', 'Program Analyst', '2026-12-01', '2026-11-23')]),
    day('2026-12-07', [job('leidos', 'Program Analyst', '2026-12-01', '2026-12-07')]),
    day('2026-12-15', [job('leidos', 'Program Analyst', '2026-12-01', '2026-12-15')]),
  ], '2026-12');
  assert.equal(r.new, 0);
  assert.equal(r.redated, 1);
  assert.deepEqual(r.again, [{ employer: 'leidos', title: 'Program Analyst', dates: 3 }]);
});

test('months are compared only when both are nearly full, and only for employers read steadily in both', () => {
  const month = (m, n, count, status = {}) => days(m, n).map((d) => day(d, [
    ...Array.from({ length: count }, (_, i) => job('boeing', `${m} B${i}`, `${m}-02`)),
    ...Array.from({ length: 20 }, (_, i) => job('kbr', `${m} K${i}`, `${m}-02`)),
  ], status));
  const short = buildReport([...month('2026-12', 12, 10), ...month('2027-01', 31, 20)], '2027-01');
  assert.equal(short.compare, null, 'a 12-day month is not comparable');
  const full = buildReport([...month('2026-12', 28, 10), ...month('2027-01', 31, 20, { kbr: 'failed' })], '2027-01');
  assert.equal(full.compare.employers, 1);
  assert.deepEqual(full.compare.up, [{ id: 'boeing', now: 20, before: 10 }]);
  assert.deepEqual(full.compare.down, [], "kbr couldn't be read in January, so it isn't called a drop");
  assert.equal(full.complete, true);
  assert.equal(monthEnd('2027-02'), '2027-02-28');
  assert.equal(previousMonth('2027-01'), '2026-12');
});

test('hiring-report.json is valid, and bad files are caught', () => {
  assert.deepEqual(validateHiringReport(file), []);
  const r = file.reports[0];
  assert.match(validateHiringReport({ reports: [{ ...r, new: r.new + 1 }] }).join(), /"new" counts don't add up/);
  assert.match(validateHiringReport({ reports: [r, r] }).join(), /newest first, one per month/);
  assert.match(validateHiringReport({}).join(), /must be a list/);
  assert.deepEqual(validateHiringReportStatus(site), []);
  assert.match(validateHiringReportStatus({ hiringReport: { status: 'on' } }).join(), /must be "off", "preview" or "live"/);
});

test('the page: one h1, the counts from the file, links to real pages, and no dollar figures', () => {
  const html = renderHiringReport(live, template, file, employers, jobTypes);
  const r = file.reports[0];
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.ok(!/\{\{\w+\}\}/.test(html), 'no leftover placeholders');
  assert.ok(html.includes(`<strong>${r.new}</strong> <span>new openings</span>`));
  assert.ok(html.includes(`covers the ${r.tracked} employers`));
  const ids = new Set(employers.map((e) => e.id));
  for (const m of html.matchAll(/href="\.\.\/employers\/([a-z0-9-]+)\/"/g)) assert.ok(ids.has(m[1]), m[1]);
  assert.ok(!/\$\d|\bmillion\b|\bbillion\b/.test(html.replace(/<script[\s\S]*?<\/script>/g, '')));
  assert.match(html, /data-signup="hiring-report"/);
  assert.ok(!html.includes('noindex') && !html.includes('Test version'));
});

test('an employer that has left the site is skipped, not shown as a bare id', () => {
  const html = renderHiringReport(live, template, file, employers.filter((e) => e.id !== 'northrop-grumman'), jobTypes);
  const text = html.replace(/<script[\s\S]*?<\/script>/g, '');
  assert.ok(!text.includes('northrop-grumman') && !text.includes('undefined'));
});

test('preview keeps the report out of search engines, the sitemap, site search, News and Openings', async () => {
  const html = renderHiringReport(preview, template, file, employers, jobTypes);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /Test version/);
  assert.ok(!html.includes('googletagmanager'));
  const news = await read('data/news.json');
  const openings = (s) => renderOpenings({}, employers, jobTypes, bases.hill, s, openingsTemplate, '2026-12-15');
  const openingsTemplate = await readText('templates/openings.html');
  const newsTemplate = await readText('templates/news.html');
  for (const [s, on] of [[preview, false], [live, true]]) {
    assert.equal(optionalPaths(s).includes('/hiring-report/'), on);
    assert.equal(renderNewsPage(s, newsTemplate, news).includes('href="../hiring-report/"'), on);
    assert.equal(openings(s).includes('href="../hiring-report/"'), on);
    assert.equal(pageEntries([], { hiringReportLive: on }).some((p) => p.path === 'hiring-report/'), on);
  }
});

test('the Tuesday email quotes the report only when the month is finished and the page is live', () => {
  const done = { ...file.reports[0], complete: true };
  const email = (s, reports) => renderWeeklyEmail({
    current: { employers: [], events: [] }, previous: { employers: [] }, issue: { headline: 'H', lead: 'L', hiringReport: '2026-12' },
    employers, reports, site: s, today: '2027-01-04', sendDate: '2027-01-05',
  });
  const ok = email(live, [done]);
  assert.match(ok.body, /<h2>Hill hiring report: December<\/h2>/);
  assert.ok(ok.body.includes(`We counted ${done.new} new openings near Hill`));
  for (const [s, reports, why] of [[live, [{ ...done, complete: false }], /only covers/], [preview, [done], /not live yet/], [live, [], /has not been counted yet/]]) {
    const e = email(s, reports);
    assert.ok(!e.body.includes('Hill hiring report'));
    assert.match(e.warnings.join(), why);
  }
});
