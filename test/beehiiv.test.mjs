import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beehiivConfigured, editUrl, createDraftPost } from '../scripts/lib/beehiiv.mjs';
import { renderDraftIssue } from '../scripts/lib/newsletter.mjs';

const KEY = 'test-key-0123456789abcdef';
const env = { BEEHIIV_API_KEY: KEY, BEEHIIV_PUBLICATION_ID: 'pub_00000000-0000-4000-8000-000000000000' };
const post = { title: 'Hill jobs this week (Jan 5): 3 new jobs and 1 event', subtitle: 'Welcome', subject: 'Hill jobs this week (Jan 5): 3 new jobs and 1 event', previewText: 'Welcome', html: '<h2>Hi</h2>' };
const json = (status, data, headers = {}) => ({ status, headers: new Map(Object.entries(headers)), json: async () => data });

test('beehiiv drafts stay off until both secrets are set and well formed', () => {
  assert.equal(beehiivConfigured({}), false);
  assert.equal(beehiivConfigured({ BEEHIIV_API_KEY: KEY }), false);
  assert.equal(beehiivConfigured({ ...env, BEEHIIV_PUBLICATION_ID: 'workathill' }), false);
  assert.equal(beehiivConfigured({ ...env, BEEHIIV_API_KEY: 'short' }), false);
  assert.equal(beehiivConfigured(env), true);
});

test('edit link uses the bare uuid, like the beehiiv app', () => {
  assert.equal(editUrl('post_a274acd8-7d21-40c1-b432-e114f1a5e08f'), 'https://app.beehiiv.com/posts/a274acd8-7d21-40c1-b432-e114f1a5e08f/edit');
  assert.equal(editUrl(null), 'https://app.beehiiv.com/posts');
  assert.equal(editUrl('post_../../evil'), 'https://app.beehiiv.com/posts');
});

test('creates a DRAFT (never scheduled) with subject and preview text', async () => {
  let sent;
  const r = await createDraftPost(post, {
    env,
    fetchImpl: async (url, opts) => {
      sent = { url, opts, body: JSON.parse(opts.body) };
      return json(201, { data: { id: 'post_11111111-2222-4333-8444-555555555555', preview_url: 'https://workathill.beehiiv.com/p/preview' } });
    },
  });
  assert.equal(sent.url, 'https://api.beehiiv.com/v2/publications/pub_00000000-0000-4000-8000-000000000000/posts');
  assert.equal(sent.opts.method, 'POST');
  assert.equal(sent.opts.headers.Authorization, `Bearer ${KEY}`);
  assert.equal(sent.body.status, 'draft');
  assert.ok(!('scheduled_at' in sent.body), 'never scheduled by the robot');
  assert.equal(sent.body.body_content, '<h2>Hi</h2>');
  assert.deepEqual(sent.body.email_settings, { email_subject_line: post.subject, email_preview_text: 'Welcome' });
  assert.deepEqual(r, { ok: true, id: 'post_11111111-2222-4333-8444-555555555555', editUrl: 'https://app.beehiiv.com/posts/11111111-2222-4333-8444-555555555555/edit', previewUrl: 'https://workathill.beehiiv.com/p/preview' });
});

test('a plan without the API (403) fails softly, with a plain reason and no key in it', async () => {
  const r = await createDraftPost(post, { env, fetchImpl: async () => json(403, { errors: [{ message: 'nope' }] }) });
  assert.equal(r.ok, false);
  assert.match(r.error, /Pro or Enterprise/);
  assert.ok(!r.error.includes(KEY));
});

test('retries once on 429/5xx, then gives up; network errors and timeouts never throw', async () => {
  let calls = 0;
  const r1 = await createDraftPost(post, { env, fetchImpl: async () => (++calls === 1 ? json(429, {}, { 'retry-after': '0' }) : json(201, { data: { id: 'post_11111111-2222-4333-8444-555555555555' } })) });
  assert.equal(calls, 2);
  assert.equal(r1.ok, true);
  calls = 0;
  const r2 = await createDraftPost(post, { env, fetchImpl: async () => { calls++; return json(500, {}, { 'retry-after': '0' }); } });
  assert.equal(calls, 2);
  assert.equal(r2.ok, false);
  calls = 0;
  const r3 = await createDraftPost(post, { env, fetchImpl: async () => { calls++; throw new TypeError(`fetch failed for ${KEY}`); } });
  assert.equal(calls, 2);
  assert.deepEqual(r3, { ok: false, error: 'Could not reach beehiiv.' });
  const r4 = await createDraftPost(post, { env: {}, fetchImpl: async () => assert.fail('must not call beehiiv without secrets') });
  assert.equal(r4.ok, false);
});

const email = { subject: 'Hill jobs this week (Jan 5): 3 new jobs and 1 event', preview: 'Welcome', body: '<h2>Welcome</h2>\n<p>Hi</p>', newCount: 3, eventCount: 1, warnings: [] };

test('issue becomes an approval list when the draft is in beehiiv', () => {
  const md = renderDraftIssue({ email, sendDate: '2027-01-05', beehiiv: { ok: true, editUrl: 'https://app.beehiiv.com/posts/abc12345/edit', previewUrl: 'https://workathill.beehiiv.com/p/x' } });
  assert.match(md, /\*\*The draft is already in beehiiv\.\*\* Nothing is sent until you schedule it\./);
  assert.match(md, /- \[ \] Open the draft in beehiiv: \[https:\/\/app\.beehiiv\.com\/posts\/abc12345\/edit\]/);
  assert.match(md, /- \[ \] Approve: schedule it for \*\*Tue, Jan 5, 6:00 a\.m\.\*\* Mountain/);
  assert.match(md, /<details><summary>Email content \(same as the beehiiv draft\)<\/summary>\n\n<h2>Welcome<\/h2>/);
  assert.ok(!md.includes('Copy everything under the line'));
});

test('issue falls back to copy-and-paste, with the reason, when the draft fails', () => {
  const md = renderDraftIssue({ email, sendDate: '2027-01-05', beehiiv: { ok: false, error: 'beehiiv refused (403).' } });
  assert.match(md, /> \[!WARNING\]\n> The beehiiv draft was not created: beehiiv refused \(403\)\. Use the copy-and-paste steps below\./);
  assert.match(md, /Copy everything under the line below/);
  assert.ok(!md.includes('<details>'));
  const plain = renderDraftIssue({ email, sendDate: '2027-01-05' });
  assert.match(plain, /Copy everything under the line below/);
  assert.ok(!plain.includes('WARNING'));
});
