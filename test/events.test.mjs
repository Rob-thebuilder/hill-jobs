import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { classify, dedupe, upcoming, fetchEvents, EVENTS_USER_AGENT } from '../scripts/lib/events.mjs';
import {
  renderBase, renderResourcesPanel, renderEventsPanel, renderNextUp, BILLBOARD_MAX, eventWhen, validateResources, validateEvents,
} from '../scripts/build.mjs';

const read = async (rel) => JSON.parse(await readFile(new URL(`../${rel}`, import.meta.url), 'utf8'));
const places = await read('data/locations.json');
const resources = await read('data/resources.json');
const eventsFile = await read('data/events.json');
const eventSources = await read('data/event-sources.json');
const quiet = { warn() {}, log() {} };
const strip = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// ---------- data files ----------

test('resources.json and events.json are valid', () => {
  assert.deepEqual(validateResources(resources), []);
  assert.deepEqual(validateEvents(eventsFile, eventSources), []);
});

test('bad resource and event entries are caught', () => {
  const bad = structuredClone(resources);
  bad.resources[0].cost = 'cheap';
  bad.resources[1].url = 'http://example.com';
  bad.resources[2].id = bad.resources[3].id;
  bad.resources[4].services = [];
  delete bad.resources[5].sourceUrl;
  bad.resources[6].extra = 1;
  const errors = validateResources(bad).join('\n');
  for (const want of [/cost must be/, /must be https/, /duplicate id/, /1–6 services/, /missing "sourceUrl"/, /unknown field "extra"/]) assert.match(errors, want);

  const badEvents = {
    events: [{ id: 'x', title: 'Fair', type: 'party', start: 'Nov 3', city: 'Ogden', host: 'Someone', url: 'https://a.example', sourceUrl: 'https://a.example' }],
    annual: [{ id: 'x', title: 'Dup', type: 'job-fair', timing: 'Yearly', host: 'H', url: 'https://a.example', sourceUrl: 'https://a.example' }],
  };
  const e = validateEvents(badEvents, { keywords: '(', sources: [] }).join('\n');
  for (const want of [/type must be/, /start must be/, /duplicate id/, /hostUrl .* is required/, /not a valid pattern/]) assert.match(e, want);
});

// ---------- classification, de-duplication, upcoming ----------

test('event titles are sorted into job fairs, workshops and meet-and-greets', () => {
  assert.equal(classify('Hill AFB Hiring Event'), 'job-fair');
  assert.equal(classify('Manufacturing and Construction Career Fair'), 'job-fair');
  assert.equal(classify('Two-Page Federal Resume Workshop'), 'workshop');
  assert.equal(classify('Military Networking hosted by Warrior Revival'), 'meet-greet');
  assert.equal(classify('Employer Meet & Greet'), 'meet-greet');
  assert.equal(classify('Veterans Day Concert'), 'other');
});

const ev = (start, title, city = 'Ogden, UT') => ({ id: `${start}-${title}`, title, start, city, type: 'meet-greet', url: 'https://x.example', host: 'Host' });

test('the same event listed twice on one day is shown once', () => {
  const list = dedupe([
    ev('2026-11-29T10:00', 'Military Networking hosted by Warrior Revival'),
    ev('2026-11-29T10:00', 'Warrior Revival Military Networking'),
    ev('2026-11-29T10:00', 'Resume Workshop'),
  ]);
  assert.deepEqual(list.map((e) => e.title), ['Military Networking hosted by Warrior Revival', 'Resume Workshop']);
});

test('upcoming: past events drop off, soonest first, a monthly series shows once', () => {
  const list = upcoming([
    ev('2026-12-27T10:00', 'Military Networking'),
    ev('2026-11-07T10:00', 'Yesterday Fair'),
    ev('2026-11-29T10:00', 'Military Networking'),
    ev('2026-11-20T11:30', 'Veteran Networking', 'Kaysville, UT'),
    { ...ev('2026-11-07T09:00', 'Two-day Expo'), end: '2026-11-08T17:00' },
  ], '2026-11-08');
  assert.deepEqual(list.map((e) => `${e.start.slice(0, 10)} ${e.title} +${e.moreDates}`), [
    '2026-11-07 Two-day Expo +0', // still on today
    '2026-11-20 Veteran Networking +0',
    '2026-11-29 Military Networking +1',
  ]);
});

test('event dates read naturally', () => {
  assert.equal(eventWhen({ start: '2026-11-29T10:00' }), 'Sun, Nov 29, 2026 · 10:00 a.m.');
  assert.equal(eventWhen({ start: '2026-11-20T13:30' }), 'Fri, Nov 20, 2026 · 1:30 p.m.');
  assert.equal(eventWhen({ start: '2027-01-14T00:00' }), 'Thu, Jan 14, 2027');
  assert.equal(eventWhen({ start: '2027-03-11', allDay: true }), 'Thu, Mar 11, 2027');
});

// ---------- reading calendars (fake responses) ----------

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
function fakeFetch(handler, robots = 'User-agent: *\nAllow: /\n') {
  const calls = [];
  const fn = async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ url: u.toString(), ua: init.headers?.['User-Agent'] });
    if (u.pathname === '/robots.txt') return typeof robots === 'number' ? new Response('', { status: robots }) : new Response(robots);
    return handler(u);
  };
  fn.calls = calls;
  return fn;
}
const tribe = (...events) => json({ events, total: events.length });
const tEvent = (title, start, venue = null, extra = {}) => ({ title, start_date: start, end_date: start, all_day: false, url: 'https://cal.example/e/1', venue: venue || [], categories: [], ...extra });

test('calendar events are kept only if job-related and nearby', async () => {
  const cfg = { keywords: eventSources.keywords, hosts: eventSources.hosts, sources: [{ id: 'vets', name: 'Utah Veterans', type: 'tribe', base: 'https://cal.example' }] };
  const fetchImpl = fakeFetch(() => tribe(
    tEvent('Military Networking hosted by Warrior Revival', '2026-11-29 10:00:00', { venue: 'BBQ', city: 'Ogden', state: 'UT' }),
    tEvent('Veterans Day Concert', '2026-11-11 19:00:00', { city: 'Ogden', state: 'UT' }),
    tEvent('Career Fair', '2026-12-01 10:00:00', { city: 'Provo', state: 'UT' }),
    tEvent('Hill AFB Hiring Event', '2027-01-14 09:00:00'),
    tEvent('Resume Workshop', '2026-12-02 10:00:00', { city: 'Layton', state: 'UT' }, { url: 'http://insecure.example' }),
  ));
  const r = await fetchEvents(cfg, places, { fetchImpl, today: '2026-11-08', log: quiet });
  assert.deepEqual(r.events.map((e) => e.title), ['Military Networking hosted by Warrior Revival', 'Hill AFB Hiring Event']);
  assert.equal(r.events[0].type, 'meet-greet');
  assert.equal(r.events[0].start, '2026-11-29T10:00');
  assert.equal(r.events[0].city, 'Ogden, UT');
  assert.equal(r.events[0].hostUrl, 'https://cal.example/');
  assert.deepEqual(r.events[0].organizer, { name: 'Warrior Revival', url: 'https://www.warrior-revival.org/' });
  assert.ok(!r.events[1].organizer, 'otherwise the calendar is the organizer');
  assert.ok(fetchImpl.calls.every((c) => c.ua === EVENTS_USER_AGENT));
  assert.match(fetchImpl.calls[1].url, /start_date=2026-11-08/);
});

test('a calendar with no venue uses its default city, and pages are followed', async () => {
  const cfg = { keywords: 'fair', sources: [{ id: 'otech', name: 'OTECH', type: 'tribe', base: 'https://cal.example', defaultCity: 'Ogden, UT' }] };
  let page = 0;
  const fetchImpl = fakeFetch(() => {
    page++;
    return json({
      events: [tEvent(`Career Fair ${page}`, `2026-11-1${page} 14:00:00`)],
      next_rest_url: page < 2 ? 'https://cal.example/wp-json/tribe/events/v1/events?page=2' : undefined,
    });
  });
  const r = await fetchEvents(cfg, places, { fetchImpl, today: '2026-11-08', log: quiet });
  assert.deepEqual(r.events.map((e) => e.title), ['Career Fair 1', 'Career Fair 2']);
});

test('robots.txt is respected and a broken calendar does not stop the others', async () => {
  const cfg = {
    keywords: 'fair',
    sources: [
      { id: 'blocked', name: 'Blocked', type: 'tribe', base: 'https://blocked.example' },
      { id: 'broken', name: 'Broken', type: 'tribe', base: 'https://broken.example' },
      { id: 'ok', name: 'OK', type: 'tribe', base: 'https://ok.example' },
    ],
  };
  const calls = [];
  const fetchImpl = async (url) => {
    const u = new URL(url);
    calls.push(u.toString());
    if (u.pathname === '/robots.txt') return new Response(u.host === 'blocked.example' ? 'User-agent: *\nDisallow: /wp-json/\n' : '');
    if (u.host === 'broken.example') return new Response('<html>oops</html>', { status: 500 });
    return tribe(tEvent('Job Fair', '2026-12-01 10:00:00', { city: 'Layton', state: 'UT' }, { url: 'https://ok.example/event/job-fair/' }));
  };
  const r = await fetchEvents(cfg, places, { fetchImpl, today: '2026-11-08', log: quiet });
  assert.match(r.failed.blocked, /robots\.txt disallows/);
  assert.match(r.failed.broken, /HTTP 500/);
  assert.deepEqual(r.events.map((e) => e.source), ['ok']);
  assert.ok(!calls.some((c) => c.startsWith('https://blocked.example/wp-json')));
});

// ---------- rendering ----------

test('online resume builders must be free', () => {
  const bad = structuredClone(resources);
  bad.resources.find((r) => r.kind === 'builder').cost = 'paid';
  assert.ok(validateResources(bad).some((e) => /online resume builders must be free/.test(e)));
});

test('resume help: free listings first, then online builders, then paid with the no-endorsement note', () => {
  const html = renderResourcesPanel(structuredClone(resources.resources));
  const text = strip(html);
  const freeN = resources.resources.filter((r) => r.cost === 'free' && r.kind !== 'builder').length;
  const builderN = resources.resources.filter((r) => r.kind === 'builder').length;
  const freeAt = text.indexOf(`Resources ${freeN}`);
  const buildersAt = text.indexOf(`Build your resume online ${builderN}`);
  assert.ok(freeAt > -1 && buildersAt > -1, 'both group headings show their counts');
  assert.ok(freeAt < buildersAt);
  assert.ok(buildersAt < text.indexOf('Resume professionals'));
  assert.match(html, /<section class="res-group" id="resume-builders" aria-labelledby="g-resume-builders">\n<details class="guide-sec">/);
  assert.equal((html.match(/<details class="guide-sec">/g) || []).length, 3, 'each group is a closed bar');
  assert.match(text, /only accept resumes up to two pages/);
  for (const r of resources.resources) assert.ok(html.includes(r.name.replace(/&/g, '&amp;')), r.name);
  assert.match(text, /doesn't endorse them, and nobody pays to be listed/);
  for (const r of resources.resources) if (r.sourceUrl !== r.url) assert.ok(!html.includes(r.sourceUrl), `sourceUrl leaked: ${r.id}`);
});

test('events panel: upcoming events, yearly events and an honest empty state', () => {
  const list = upcoming([ev('2026-11-29T10:00', 'Military Networking'), ev('2026-12-27T10:00', 'Military Networking')], '2026-11-08');
  const html = renderEventsPanel(list, eventsFile.annual, 'Event calendars last checked Nov 8, 2026.', { intro: false });
  assert.match(strip(html), /Sun, Nov 29, 2026 · 10:00 a\.m\. · repeats \(1 more date\)/);
  for (const a of eventsFile.annual) assert.ok(html.includes(`id="an-${a.id}"`));
  assert.match(strip(renderEventsPanel([], eventsFile.annual, '', { intro: false })), /No dated events are posted right now\. The yearly events below/);
  // The home Events tab shows only what's coming up, then one link to the full Job Fairs page.
  const tab = renderEventsPanel(list, eventsFile.annual, '');
  assert.match(strip(tab), /Sun, Nov 29, 2026/);
  assert.ok(!tab.includes('id="an-'), 'yearly events live on the Job Fairs page only');
  assert.match(tab, /<a href="job-fairs\/#annual">Yearly events and \d+ more event calendars<\/a>/);
  assert.match(strip(renderEventsPanel([], eventsFile.annual, '')), /No dated events are posted right now\. The Job Fairs page lists the yearly events/);
});

test('the "Upcoming events" billboard shows every upcoming event (up to 12), one at a time, and its count matches the Events tab', () => {
  const day = (d) => `2026-12-${String(d).padStart(2, '0')}T10:00`;
  const seven = [1, 2, 3, 4, 5, 6, 7].map((d) => ev(day(d), `Job Fair ${d}`));
  const html = renderNextUp(seven);
  assert.equal(BILLBOARD_MAX, 12);
  assert.equal((html.match(/<li class="bb-slide/g) || []).length, 7, 'all 7 events, like the Events tab');
  assert.equal((html.match(/bb-slide is-on/g) || []).length, 1, 'only the first event starts shown');
  assert.match(html, /<li class="bb-slide is-on" aria-roledescription="slide" aria-label="1 of 7">/);
  assert.match(html, /<span class="bb-count" data-more="" hidden>1 of 7<\/span>/);
  assert.match(html, />All 7 events <span aria-hidden="true">→<\/span><\/a>/);
  assert.match(html, /<div class="bb-ctrl" hidden>/, 'controls wait for JavaScript');
  assert.match(html, /aria-label="Pause"/);
  assert.match(strip(html), /Tue, Dec 1 · 10:00 a\.m\./);
  assert.match(html, /href="#events" data-tab-link="events"/);
  assert.match(html, /target="_blank" rel="noopener"/);
  // More than it shows: it says so, with the same total as the tab.
  const fifteen = Array.from({ length: 15 }, (_, k) => ev(day(k + 1), `Job Fair ${k + 1}`));
  const many = renderNextUp(fifteen);
  assert.equal((many.match(/<li class="bb-slide/g) || []).length, 12);
  assert.match(many, /<span class="bb-count" data-more=" · next 12 of 15" hidden>1 of 12 · next 12 of 15<\/span>/);
  assert.match(many, />All 15 events </);
  // One event: no controls and no count; none: a plain line.
  const one = renderNextUp(seven.slice(0, 1));
  assert.ok(!one.includes('bb-ctrl') && !one.includes('bb-count'));
  assert.match(strip(renderNextUp([])), /No dated events right now/);
  // Outside text is escaped.
  assert.match(renderNextUp([{ ...seven[0], title: 'Fair <b>x</b>' }]), /Fair &lt;b&gt;x&lt;\/b&gt;/);
});

test('who an event is for: shown when the host states it, on that date only', async () => {
  assert.deepEqual(validateEvents(eventsFile, { ...eventSources, audiences: [{ title: 'X' }] }).length, 1);
  const cfg = { ...eventSources, sources: [{ id: 'vets', name: 'Utah Veterans', type: 'tribe', base: 'https://cal.example' }] };
  const venue = { venue: 'BBQ', city: 'Ogden', state: 'UT' };
  const fetchImpl = fakeFetch(() => tribe(
    tEvent('Military Networking\u00a0hosted\u00a0by Warrior Revival', '2026-12-27 10:00:00', venue),
    tEvent('Military Networking hosted by Warrior Revival', '2027-01-31 10:00:00', venue),
  ));
  const { events } = await fetchEvents(cfg, places, { fetchImpl, today: '2026-12-17', log: quiet });
  assert.deepEqual(events.map((e) => e.audience), ['Veteran only', undefined]);
  const list = upcoming(events, '2026-12-17');
  assert.match(renderEventsPanel(list, [], ''), /<p class="ev-audience"><strong>Veteran only<\/strong>, per Warrior Revival<\/p>/);
  const strip3 = renderNextUp(list);
  assert.match(strip3, /Ogden · Meet &amp; Greet · Veteran only/);
  assert.match(strip3, /<span class="bb-title">Veteran only: Military Networking/);
  assert.ok(!renderEventsPanel(upcoming(events, '2026-12-28'), [], '').includes('Veteran only'), 'later dates are not labeled until the host says so');
});

test('a curated event can carry a short details line, escaped and checked', () => {
  const base = { id: 'x-fair', title: 'X Fair', type: 'job-fair', start: '2027-01-07T10:00', city: 'Ogden, UT', host: 'Host', hostUrl: 'https://h.example/', url: 'https://h.example/e', sourceUrl: 'https://h.example/e' };
  assert.deepEqual(validateEvents({ events: [{ ...base, details: 'Prep workshop the day before.' }], annual: [] }, eventSources), []);
  assert.match(validateEvents({ events: [{ ...base, details: 'x'.repeat(201) }], annual: [] }, eventSources).join(), /details must be text/);
  const html = renderEventsPanel(upcoming([{ ...base, details: 'Bring <3 resumes' }], '2027-01-01'), [], '');
  assert.match(html, /<p class="ev-details">Bring &lt;3 resumes<\/p>/);
  assert.ok(!renderEventsPanel(upcoming([base], '2027-01-01'), [], '').includes('ev-details'), 'no empty line without details');
  const fair = eventsFile.events.find((e) => e.id === 'utah-virtual-job-fair-2027-01');
  assert.match(fair.details, /Prep workshop the day before/);
});

test('the page has three tabs and three panels, with counts', async () => {
  const data = await read('data/employers.json');
  const site = await read('data/site.json');
  const template = await readFile(new URL('../templates/base.html', import.meta.url), 'utf8');
  const list = upcoming([ev('2026-11-29T10:00', 'Military Networking')], '2026-11-08');
  const html = renderBase('hill', data.bases.hill, data.employers, site, template, null, null, null, {
    resources: resources.resources, events: list, annual: eventsFile.annual, eventsChecked: 'x',
  });
  for (const id of ['employers', 'resume-help', 'events']) assert.match(html, new RegExp(`<section id="${id}" class="panel`));
  assert.match(html, new RegExp(`data-tab="resume">Resume Help <span class="tab-n">${resources.resources.length}</span>`));
  assert.match(html, /<h2 id="resume-heading">Resume Help Near Hill<\/h2>/);
  assert.match(html, /data-tab="events">Events <span class="tab-n">1<\/span>/);
  assert.equal((html.match(/<h1>/g) || []).length, 1);
  assert.match(html, /<p class="eyebrow">Hill AFB, Utah<\/p>/);
});

test('job fairs page: a yearly event with a date coming up shows once, and the rest fold into one bar', () => {
  const vjf = eventsFile.annual.find((a) => a.id === 'utah-virtual-job-fair');
  const list = [
    { ...ev('2027-01-07T10:00', 'Utah Statewide Virtual Job Fair'), id: 'utah-virtual-job-fair-2027-01' },
    ev('2027-01-20T10:00', 'Some Other Fair'),
  ];
  const html = renderEventsPanel(list, eventsFile.annual, '', { intro: false });
  assert.ok(vjf);
  assert.equal((html.match(/id="an-utah-virtual-job-fair"/g) || []).length, 1, 'one anchor for the yearly event');
  assert.match(html, /<article class="event-card" id="an-utah-virtual-job-fair"/, 'its old link lands on the dated card');
  assert.ok(!html.includes('<article class="annual-card" aria-labelledby="an-utah-virtual-job-fair"'), 'no second card');
  const n = eventsFile.annual.length - 1;
  assert.match(html, /<section id="annual" class="annual-sec" aria-labelledby="annual-h">\n<details class="peek annual-peek">/);
  assert.match(strip(html), new RegExp(`Yearly Events to Watch For ${n} that come back each year`));
  assert.equal((html.match(/class="annual-card"/g) || []).length, n);
  // Matched by title too (calendar events don't share our ids).
  const byTitle = renderEventsPanel([ev('2027-09-09', 'Hill AFB Area Veterans Job Fair')], eventsFile.annual, '', { intro: false });
  assert.match(byTitle, /<article class="event-card" id="an-hill-veterans-job-fair"/);
});

test('calendar events must link to the calendar\'s own site, and long titles are skipped', async () => {
  const cfg = { keywords: 'fair', sources: [{ id: 'vets', name: 'Utah Veterans', type: 'tribe', base: 'https://veterans.example' }] };
  const fetchImpl = fakeFetch((u) => {
    if (u.searchParams.get('page') === '2') return tribe(tEvent('Second Page Job Fair', '2026-12-04 10:00:00', { city: 'Ogden', state: 'UT' }, { url: 'https://veterans.example/e/2' }));
    return json({
      events: [
        tEvent('Job Fair At Hill AFB', '2026-12-01 10:00:00', { city: 'Layton', state: 'UT' }, { url: 'https://www.veterans.example/event/job-fair/' }),
        tEvent('Job Fair (Submitted)', '2026-12-02 10:00:00', { city: 'Layton', state: 'UT' }, { url: 'https://scam.example/apply' }),
        tEvent('Job Fair Lookalike Host', '2026-12-02 10:00:00', { city: 'Layton', state: 'UT' }, { url: 'https://veterans.example.scam.example/e' }),
        tEvent(`Job Fair ${'x'.repeat(250)}`, '2026-12-03 10:00:00', { city: 'Layton', state: 'UT' }, { url: 'https://veterans.example/e/3' }),
      ],
      // A next page on another host is never followed.
      next_rest_url: 'https://evil.example/wp-json/tribe/events/v1/events?page=2',
    });
  });
  const r = await fetchEvents(cfg, places, { fetchImpl, today: '2026-11-08', log: quiet });
  assert.deepEqual(r.events.map((e) => e.title), ['Job Fair At Hill AFB']);
  assert.ok(!fetchImpl.calls.some((c) => c.url.includes('evil.example')), 'off-site next page not fetched');
});
