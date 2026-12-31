import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderJobFairsPage, eventsJsonLd, renderEventsPanel, mountainOffset } from '../scripts/build.mjs';

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const eventsFile = JSON.parse(await read('data/events.json'));
const template = await read('templates/job-fairs.html');
const upcoming = [
  { id: 'online-fair', title: 'Statewide Virtual Job Fair', type: 'job-fair', start: '2027-01-07T10:00', city: 'Online (statewide)', host: 'Utah Department of Workforce Services', hostUrl: 'https://example.gov/', url: 'https://example.gov/virtual' },
  { id: 'davis-fair', title: 'Davis Tech Career Fair', type: 'job-fair', start: '2027-02-10T09:00', end: '2027-02-10T12:00', venue: 'Davis Tech', city: 'Kaysville, UT', host: 'Davis Technical College', hostUrl: 'https://example.edu/', url: 'https://example.edu/fair' },
  { id: 'resume-ws', title: 'Federal resume workshop', type: 'workshop', start: '2027-01-20T18:00', city: 'Online', host: 'DWS', hostUrl: 'https://example.gov/', url: 'https://example.gov/ws' },
];

test('job fairs page: titled for Hill AFB job fair searches, one h1, canonical, events and yearly events', () => {
  const html = renderJobFairsPage(site, template, upcoming, eventsFile.annual, 'Event calendars last checked Dec 13, 2026.');
  assert.match(html, /<title>Hill AFB Job Fairs and Hiring Events · Work At Hill<\/title>/);
  assert.equal((html.match(/<h1>/g) || []).length, 1);
  assert.match(html, /<h1>Hill AFB job fairs and hiring events<\/h1>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/workathill\.com\/job-fairs\/">/);
  for (const e of upcoming) assert.ok(html.includes(`id="ev-${e.id}"`), e.id);
  for (const a of eventsFile.annual) assert.ok(html.includes(`id="an-${a.id}"`), a.id);
  assert.ok(!html.includes('id="events-heading"'), 'the page heading replaces the tab intro');
  assert.match(html, /<a href="\.\/">Job fairs<\/a>/, 'footer marks this page');
  assert.ok(!html.includes('{{'));
});

test('job fairs page: with no dated events it still lists the yearly events (not a thin page)', () => {
  const html = renderJobFairsPage(site, template, [], eventsFile.annual, '');
  assert.match(html, /No dated events are posted right now/);
  assert.ok(eventsFile.annual.length >= 5);
  assert.match(html, /<script type="application\/ld\+json">\[\]<\/script>/);
});

test('Event data: valid JSON, online events get a VirtualLocation, others a Utah place', () => {
  const ld = JSON.parse(eventsJsonLd(upcoming));
  assert.equal(ld.length, 3);
  for (const e of ld) {
    assert.equal(e['@type'], 'Event');
    assert.match(e.startDate, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00-0[67]:00$/);
    assert.ok(e.name && e.url && e.organizer.name && e.organizer.url);
  }
  assert.equal(ld[0].location['@type'], 'VirtualLocation');
  assert.equal(ld[0].eventAttendanceMode, 'https://schema.org/OnlineEventAttendanceMode');
  assert.deepEqual(ld[1].location, { '@type': 'Place', name: 'Davis Tech', address: { '@type': 'PostalAddress', addressLocality: 'Kaysville', addressRegion: 'UT', addressCountry: 'US' } });
  assert.ok(!eventsJsonLd([{ ...upcoming[1], title: '</script><b>' }]).includes('</script>'), 'escaped');
});

test('Event data: every event has a description, and the image only when one is given', () => {
  const ld = JSON.parse(eventsJsonLd(upcoming, 'https://workathill.com/assets/og.png'));
  for (const e of ld) {
    assert.ok(typeof e.description === 'string' && e.description.length > 10 && e.description.length <= 300, e.name);
    assert.deepEqual(e.image, ['https://workathill.com/assets/og.png']);
    assert.ok(!('offers' in e) && !('performer' in e), 'no price or performer is claimed');
  }
  assert.ok(!('image' in JSON.parse(eventsJsonLd(upcoming))[0]));
  const [own, made, online] = JSON.parse(eventsJsonLd([
    { ...upcoming[1], details: 'Bring a resume.' },
    { ...upcoming[1], details: undefined, type: 'job-fair', venue: 'Davis Tech', city: 'Kaysville, UT', host: 'Davis Technical College', organizer: undefined },
    { ...upcoming[1], details: undefined, type: 'workshop', venue: undefined, city: 'Online (statewide)', host: 'Utah Department of Workforce Services', organizer: undefined },
  ]));
  assert.equal(own.description, 'Bring a resume.');
  assert.equal(made.description, 'Job fair hosted by Davis Technical College at Davis Tech, Kaysville, UT.');
  assert.match(online.description, /hosted by Utah Department of Workforce Services, online\.$/);
});

test('Event data: organizer link, end time, and the real host when an event is on someone else\'s calendar', () => {
  const [, fair] = JSON.parse(eventsJsonLd(upcoming));
  assert.deepEqual(fair.organizer, { '@type': 'Organization', name: 'Davis Technical College', url: 'https://example.edu/' });
  assert.equal(fair.endDate, '2027-02-10T12:00:00-07:00');
  const [none, hosted, allDay] = JSON.parse(eventsJsonLd([
    { ...upcoming[1], end: upcoming[1].start },
    { ...upcoming[1], organizer: { name: 'Warrior Revival', url: 'https://example.org/' } },
    { ...upcoming[1], start: '2027-02-10T00:00', end: '2027-02-10T23:59', allDay: true },
  ]));
  assert.ok(!('endDate' in none), 'no end time is claimed when the calendar gives none');
  assert.equal(hosted.organizer.name, 'Warrior Revival');
  assert.equal(hosted.organizer.url, 'https://example.org/');
  assert.equal(allDay.startDate, '2027-02-10');
  for (const e of JSON.parse(eventsJsonLd(eventsFile.events))) assert.match(e.organizer.url || '', /^https:\/\//, e.name);
});

test('the home Events tab links to the page, and every footer links to it', async () => {
  assert.match(renderEventsPanel([], eventsFile.annual, ''), /<a href="job-fairs\/">workathill\.com\/job-fairs<\/a>/);
  for (const f of ['base.html', 'guide.html', 'employers.html', 'employer.html', 'news.html', 'openings.html', '404.html']) {
    const t = await read(`templates/${f}`);
    assert.match(t.slice(t.indexOf('<footer')), /job-fairs\/">Job fairs<\/a>/, f);
  }
});

test('Mountain Time offset: standard time in winter, daylight time from the 2nd Sunday of March to the 1st Sunday of November', () => {
  assert.equal(mountainOffset('2027-01-07T10:00'), '-07:00');
  assert.equal(mountainOffset('2027-03-13T10:00'), '-07:00'); // day before DST (Mar 14, 2027)
  assert.equal(mountainOffset('2027-03-14T10:00'), '-06:00');
  assert.equal(mountainOffset('2027-07-04T10:00'), '-06:00');
  assert.equal(mountainOffset('2027-11-06T10:00'), '-06:00');
  assert.equal(mountainOffset('2027-11-07T10:00'), '-07:00'); // DST ends Nov 7, 2027
});
