import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { checkUrl, classify, onDomain, setFetch } from '../scripts/check-links.mjs';

const cfg = JSON.parse(await readFile(new URL('../data/link-check.json', import.meta.url), 'utf8'));
const res = (status, headers = {}) => new Response(status === 204 || (status >= 300 && status < 400) ? null : 'x', { status, headers });

test('link-check settings are valid', () => {
  assert.ok(Number.isInteger(cfg.retries) && cfg.retries >= 0 && cfg.retries <= 5);
  assert.ok(cfg.blockedStatuses.every((s) => Number.isInteger(s) && s >= 400));
  for (const d of cfg.skipDomains) {
    assert.match(d.domain, /^[a-z0-9.-]+\.[a-z]+$/, d.domain);
    assert.ok(d.why && d.why.length > 10, `${d.domain} needs a reason`);
  }
});

test('bot refusals are BLOCKED, dead links are BROKEN', () => {
  for (const s of [401, 403, 429, 999]) assert.equal(classify({ status: s }, cfg), 'BLOCKED', String(s));
  assert.equal(classify({ status: 'error', detail: 'timed out after 15 s' }, cfg), 'BLOCKED');
  assert.equal(classify({ status: 'error', detail: 'UND_ERR_CONNECT_TIMEOUT' }, cfg), 'BLOCKED');
  assert.equal(classify({ status: 'error', detail: 'ETIMEDOUT' }, cfg), 'BLOCKED');
  assert.equal(classify({ status: 'error', detail: 'ECONNREFUSED' }, cfg), 'BROKEN');
  assert.equal(classify({ status: 200, wall: 'Workday maintenance page' }, cfg), 'BLOCKED');
  for (const s of [404, 410, 500]) assert.equal(classify({ status: s }, cfg), 'BROKEN', String(s));
  assert.equal(classify({ status: 'error', detail: 'ENOTFOUND' }, cfg), 'BROKEN');
  assert.equal(classify({ status: 200 }, cfg), 'OK');
});

test('skip domains match the domain and its subdomains only', () => {
  assert.ok(onDomain('www.hill.af.mil', 'hill.af.mil'));
  assert.ok(onDomain('hill.af.mil', 'hill.af.mil'));
  assert.ok(!onDomain('nothill.af.mil', 'hill.af.mil'));
});

test('timeouts, 429s and 5xx are retried; a 404 is not', async () => {
  let calls = 0;
  setFetch(async () => (++calls < 3 ? res(503) : res(200)));
  let r = await checkUrl('https://a.example/', { retries: 2, pauseMs: 1 });
  assert.equal(r.status, 200);
  assert.equal(r.attempts, 2); // the first 503 HEAD is retried as GET, then once more

  calls = 0;
  setFetch(async () => { calls++; return res(404); });
  r = await checkUrl('https://a.example/', { retries: 2, pauseMs: 1 });
  assert.equal(r.status, 404);
  assert.equal(r.attempts, 1);
});

test('a redirect to a Workday maintenance page counts as blocked, not moved', async () => {
  setFetch(async (url) => (url.includes('myworkdayjobs') ? res(302, { location: 'https://static.community.workday.com/maintenance-page.html' }) : res(200)));
  const r = await checkUrl('https://x.wd5.myworkdayjobs.com/External', { retries: 0 });
  assert.equal(r.wall, 'Workday maintenance page');
  assert.equal(classify(r, cfg), 'BLOCKED');
  setFetch((...a) => fetch(...a));
});

test('eCFR sending the checker to the Federal Register unblock page counts as blocked, not moved', async () => {
  setFetch(async (url) => (url.includes('ecfr.gov') ? res(302, { location: 'https://unblock.federalregister.gov/' }) : res(200)));
  const r = await checkUrl('https://www.ecfr.gov/current/title-5/section-300.604', { retries: 0 });
  assert.equal(r.wall, 'Federal Register bot check');
  assert.equal(classify(r, cfg), 'BLOCKED');
  setFetch((...a) => fetch(...a));
});

test('a site that sets a cookie and redirects to itself (ADP) is followed, not looped', async () => {
  const url = 'https://recruiting.adp.example/RTI.home?c=1';
  let hops = 0;
  setFetch(async (u, opts) => {
    hops++;
    if ((opts.headers.cookie || '').includes('session=abc')) return res(200);
    return res(302, { location: u, 'set-cookie': 'session=abc; Path=/; HttpOnly' });
  });
  const r = await checkUrl(url, { retries: 0 });
  assert.equal(r.status, 200);
  assert.equal(classify(r, cfg), 'OK');
  assert.ok(hops <= 3, `took ${hops} requests`);
  setFetch((...a) => fetch(...a));
});

test('cookies never go to a different site, and a site cannot set them for one', async () => {
  const { cookieJar } = await import('../scripts/check-links.mjs');
  const jar = cookieJar();
  jar.store(new Response(null, { status: 302, headers: [['set-cookie', 'a=1'], ['set-cookie', 'b=2; Domain=.adp.example'], ['set-cookie', 'evil=3; Domain=other.example']] }), 'https://recruiting.adp.example/x');
  assert.equal(jar.header('https://recruiting.adp.example/y'), 'a=1; b=2');
  assert.equal(jar.header('https://myjobs.adp.example/y'), 'b=2');
  assert.equal(jar.header('https://other.example/'), null);
});

test('a real endless redirect is still reported as broken', async () => {
  setFetch(async (u) => res(302, { location: u }));
  const r = await checkUrl('https://loop.example/', { retries: 0 });
  assert.match(r.detail, /more than 10 redirects/);
  assert.equal(classify(r, cfg), 'BROKEN');
  setFetch((...a) => fetch(...a));
});
