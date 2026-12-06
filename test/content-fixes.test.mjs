import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const events = JSON.parse(await read('data/events.json'));
const resources = JSON.parse(await read('data/resources.json')).resources;
const employers = JSON.parse(await read('data/employers.json')).employers;

test('Statewide Virtual Job Fair: Jan 7, 2027 at 10 a.m., linked to its Workforce Services calendar entry', () => {
  const fair = events.events.find((e) => e.id === 'utah-virtual-job-fair-2027-01');
  assert.equal(fair.start, '2027-01-07T10:00');
  assert.match(fair.url, /^https:\/\/calendar\.time\.ly\/m8f731qv\/stream;event=\d+;instance=20270107/);
  const recurring = events.annual.find((e) => e.id === 'utah-virtual-job-fair');
  assert.equal(recurring.url, 'https://jobs.utah.gov/department/events.html');
  assert.match(recurring.timing, /My Job Search/);
});

test('no event or card sends people to a home page or news tag page instead of the event', () => {
  for (const e of [...events.events, ...events.annual]) {
    assert.notEqual(e.url, 'https://jobs.utah.gov/', e.id);
    assert.ok(!/laytoncityutah\.gov\/tag\//.test(e.url), e.id);
  }
});

test('Clearfield and Ogden Workforce Services cards each link to their own office page', () => {
  const clr = resources.find((r) => r.id === 'dws-clearfield');
  const ogd = resources.find((r) => r.id === 'dws-ogden');
  assert.notEqual(clr.url, ogd.url);
  assert.match(clr.url, /office-search\/detail\?detailId=54/);
  assert.match(ogd.url, /office-search\/detail\?detailId=68/);
});

test('View jobs: SPA and American Water open a Utah search, not the whole national board', () => {
  const url = (id) => employers.find((e) => e.id === id).jobsUrl;
  assert.match(url('spa'), /^https:\/\/spa\.jibeapply\.com\/jobs\?location=Utah/);
  assert.match(url('american-water-hill'), /locationsearch=Utah/);
});

test('CI: the phone checks step has a time limit', async () => {
  const wf = await read('.github/workflows/deploy.yml');
  assert.match(wf, /- name: Phone checks \(headless Chrome\)\n(?:\s+#[^\n]*\n)?\s+timeout-minutes: 10\n/);
});
