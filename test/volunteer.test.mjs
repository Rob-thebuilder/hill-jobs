import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateVolunteer, volunteerItems, renderVolunteerGroups, renderVolunteerPage } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const file = JSON.parse(await read('data/volunteer.json'));
const programs = JSON.parse(await read('data/programs.json')).programs;
const review = await read('data/VOLUNTEER-REVIEW.md');
const site = JSON.parse(await read('data/site.json'));

test('volunteer.json is valid', () => {
  assert.deepEqual(validateVolunteer(file, programs), []);
});

test('volunteer.json: Red Cross has both free volunteering and paid jobs, and every link is https', () => {
  const items = volunteerItems(file, programs);
  const rc = items.filter((v) => v.group === 'red-cross');
  assert.ok(rc.some((v) => v.cost === 'free') && rc.some((v) => v.cost === 'paid'), 'Red Cross: free and paid');
  for (const v of items) for (const u of [v.url, ...(v.links || []).map((l) => l.url)].filter(Boolean)) assert.match(u, /^https:\/\//, v.id);
});

test('volunteer.json: every item has evidence in VOLUNTEER-REVIEW.md, and no dollar figures', () => {
  for (const v of volunteerItems(file, programs)) {
    assert.ok(review.includes(v.name.replace(/^Volunteer At /, '')) || review.includes(v.org), `${v.id}: no evidence row`);
    assert.doesNotMatch(`${v.name} ${v.note}`, /\$\d/, `${v.id}: no pay or dollar figures`);
  }
});

test('volunteer.json: bad files are caught', () => {
  const bad = structuredClone(file);
  bad.items[0].cost = 'cheap';
  bad.items[1].url = 'http://example.com';
  bad.items.push({ ...bad.items[2], id: bad.items[2].id });
  const errs = validateVolunteer(bad, programs).join('\n');
  assert.match(errs, /cost must be "free", "paid" or "fee"/);
  assert.match(errs, /url must be https/);
  assert.match(errs, /duplicate id/);
  const prog = structuredClone(file);
  prog.items.find((v) => v.program).program = 'nope';
  assert.match(validateVolunteer(prog, programs).join('\n'), /isn't in data\/programs.json/);
  const kw = structuredClone(file);
  kw.items[0].keywords = ['Red Cross'];
  assert.match(validateVolunteer(kw, programs).join('\n'), /keywords must be up to 8 lowercase/);
});

test('volunteer page: Free and Paid badges, buttons per link, escaped text', () => {
  const html = renderVolunteerGroups(file, volunteerItems(file, programs));
  assert.match(html, /<span class="badge badge-paid">Paid<\/span>/);
  assert.match(html, /<span class="badge badge-free">Free<\/span>/);
  assert.match(html, />Layton Jobs<span class="sr-only"> for Red Cross Jobs Near Hill<\/span>/);
  assert.match(html, /href="https:\/\/www\.redcrossblood\.org\/local-homepage\/location\/layton-american-red-cross\.html"[^>]*>Layton Donation Center<span class="sr-only"> for Volunteer Across Northern Utah<\/span>/);
  assert.match(html, /aria-labelledby="h-vol-red-cross"/);
  const evil = structuredClone(file);
  evil.items[0].note = '<script>x</script>';
  assert.doesNotMatch(renderVolunteerGroups(evil, volunteerItems(evil, programs)), /<script>/);
});

test('networking groups: their own section, Free or Fee badges (never Paid), and "fee" only there', () => {
  const items = volunteerItems(file, programs);
  const net = items.filter((v) => v.group === 'network');
  assert.ok(net.length >= 3 && net.length <= 6, `3 to 6 networking groups (${net.length})`);
  assert.ok(net.every((v) => ['free', 'fee'].includes(v.cost)));
  const html = renderVolunteerGroups(file, items);
  assert.match(html, /<h2 id="h-vol-network" class="group-title">Networking Groups<\/h2>/);
  assert.match(html, /<span class="badge badge-fee">Fee<\/span>/);
  assert.ok(html.indexOf('h-vol-more') < html.indexOf('h-vol-network'), 'networking comes after the volunteer groups');
  const bad = structuredClone(file);
  bad.items.find((v) => v.group === 'red-cross' && v.cost === 'free').cost = 'fee';
  bad.items.find((v) => v.group === 'network').cost = 'paid';
  const errs = validateVolunteer(bad, programs).join('\n');
  assert.match(errs, /"fee" \(dues or event fees\) is only for networking groups/);
  assert.match(errs, /networking groups are "free" or "fee"/);
});

test('volunteer page: museum card comes from programs.json, and the page fills every placeholder', async () => {
  const items = volunteerItems(file, programs);
  const museum = programs.find((p) => p.id === 'hill-museum-volunteer');
  assert.equal(items.find((v) => v.program === 'hill-museum-volunteer').url, museum.url);
  const page = renderVolunteerPage(site, await read('templates/volunteer.html'), file, programs, 86);
  assert.doesNotMatch(page, /\{\{/);
  assert.match(page, /<link rel="canonical" href="https:\/\/[^"]+\/volunteer\/">/);
  assert.match(page, /Checked [A-Z][a-z]{2} 20\d\d\./);
});

test('every footer links to the volunteer page, and the veteran Start page points to it', async () => {
  const { readdir } = await import('node:fs/promises');
  for (const f of (await readdir(new URL('../templates/', import.meta.url))).filter((n) => n.endsWith('.html'))) {
    const t = await read(`templates/${f}`);
    if (!t.includes('<p class="foot-h">Get ready</p>')) continue;
    assert.match(t, /<li><a href="[^"]*">Volunteer and Network<\/a><\/li>/, f);
  }
  assert.match(await read('data/paths.json'), /"ref": "page:volunteer"/);
});
