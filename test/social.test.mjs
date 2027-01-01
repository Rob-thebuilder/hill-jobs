import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { duePosts, alreadyPosted, validateQueue, imageUrl, LATE_LIMIT_HOURS } from '../scripts/instagram-post.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const queue = JSON.parse(await readFile(path.join(ROOT, 'social/posts.json'), 'utf8'));

test('the Instagram queue is valid: ids, times, captions, hashtags, alt text, images', () => {
  assert.deepEqual(validateQueue(queue), []);
});

test('bio fits Instagram (150 characters) and the name field (30)', () => {
  assert.ok([...queue.profile.bio].length <= 150, `bio is ${[...queue.profile.bio].length}`);
  assert.ok([...queue.profile.name].length <= 30, `name is ${[...queue.profile.name].length}`);
});

test('a post is due once its time passes, and stale after the late limit', () => {
  const posts = [{ id: 'a', publishAt: '2026-12-08T12:00:00-07:00' }, { id: 'b', publishAt: '2026-12-11T12:00:00-07:00' }];
  assert.deepEqual(duePosts(posts, new Date('2026-12-08T18:59:00Z')).due, []);
  assert.deepEqual(duePosts(posts, new Date('2026-12-08T19:07:00Z')).due.map((p) => p.id), ['a']);
  const late = new Date(Date.parse('2026-12-08T19:00:00Z') + (LATE_LIMIT_HOURS + 1) * 3600e3);
  const { due, stale } = duePosts(posts, late);
  assert.deepEqual(due, []);
  assert.deepEqual(stale.map((p) => p.id), ['a']);
});

test('a post already on the account is spotted by its first caption line', () => {
  const post = { caption: 'Want a job at Hill AFB?  Work At Hill…\n\nmore' };
  assert.equal(alreadyPosted(post, ['want a job at hill afb? work at hill…\nedited later']), true);
  assert.equal(alreadyPosted(post, ['Something else']), false);
});

test('images are served from the site', () => {
  assert.equal(imageUrl('https://workathill.com/', { id: '2026-12-08-welcome' }), 'https://workathill.com/assets/social/2026-12-08-welcome.jpg');
});

// ---------- the weekly generator (scripts/lib/social.mjs) ----------
import { buildWeekPosts, cleanTitle, addDays } from '../scripts/lib/social.mjs';

const readData = async (f) => JSON.parse(await readFile(path.join(ROOT, f), 'utf8'));
const plan = await readData('data/newsletter-plan.json');
const employers = (await readData('data/employers.json')).employers.filter((e) => (e.base || 'hill') === 'hill');
const training = (await readData('data/training.json')).training;
const projects = (await readData('data/construction.json')).projects;
const snap = (list) => ({ employers: list.map(([id, name, titles]) => ({ id, name, jobsUrl: 'https://example.com', titles })), events: [] });
const previous = snap([['draper', 'Draper', ['Old job']]]);
const current = snap([['draper', 'Draper', ['Old job', 'Senior Embedded Software Engineer', 'Mechanical Engineer II']], ['dla', 'Defense Logistics Agency', ['Transportation Assistant']]]);
const week = (sendDate, extra = {}) => buildWeekPosts({ sendDate, issue: plan.issues.find((i) => i.sendDate === sendDate), tips: plan.tips, employers, training, projects, current, previous, existing: [], ...extra });

test('weekly posts: Tuesday is the new jobs, Friday a feature, both at noon Mountain', () => {
  const { posts } = week('2027-01-05');
  assert.equal(posts.length, 2);
  assert.equal(posts[0].id, '2027-01-05-new-jobs');
  assert.equal(posts[0].publishAt, '2027-01-05T12:00:00-07:00');
  assert.equal(posts[0].card.title, '3 new jobs near Hill');
  assert.match(posts[0].caption, /• Senior Embedded Software Engineer \(Draper\)/);
  assert.equal(posts[1].publishAt, '2027-01-08T12:00:00-07:00');
  assert.ok(!posts[1].id.endsWith('new-jobs'));
});

test('weekly posts: every planned week makes two valid posts, and Friday rotates through the features', () => {
  const kinds = new Set();
  for (const issue of plan.issues.filter((i) => i.sendDate >= '2027-01-05')) {
    const { posts } = week(issue.sendDate);
    assert.equal(posts.length, 2, issue.sendDate);
    const errs = validateQueue({ posts }, '/nonexistent').filter((e) => !e.includes('no image'));
    assert.deepEqual(errs, [], issue.sendDate);
    for (const p of posts) {
      assert.ok(p.card.lines.length >= 1 && p.card.lines.length <= 7, p.id);
      assert.ok(!/\$\d[\d,]*\s*(million|billion)/i.test(p.caption), `${p.id}: no contract values`);
    }
    kinds.add(posts[1].id.slice(11).split('-')[0]);
  }
  assert.deepEqual([...kinds].sort(), ['building', 'spotlight', 'tip', 'training']);
});

test('weekly posts: a week already in the queue is left alone', () => {
  const { posts, notes } = week('2027-01-05', { existing: [{ id: 'x', publishAt: '2027-01-08T10:00:00-07:00' }] });
  assert.deepEqual(posts, []);
  assert.match(notes[0], /already has x/);
});

test('weekly posts: with nothing to compare, Tuesday is the spotlight and Friday is something else', () => {
  const { posts, notes } = week('2027-01-05', { previous: null });
  assert.match(posts[0].id, /^2027-01-05-spotlight-/);
  assert.ok(!/spotlight/.test(posts[1].id));
  assert.match(notes.join(' '), /No earlier snapshot/);
});

test('job titles from careers sites cannot add hashtags, mentions or extra lines to a caption', () => {
  assert.equal(cleanTitle('#1 Test Tech @Hill\nApply now'), '1 Test Tech Hill Apply now');
  assert.equal(cleanTitle('C# Developer'), 'C# Developer');
  assert.ok(cleanTitle('x'.repeat(200)).length <= 90);
});

test('tip cards keep "U.S." inside its sentence', () => {
  const { posts } = week('2027-01-05');
  for (const p of posts) for (const l of p.card.lines) assert.ok(!/^["”]\s/.test(l), l);
  assert.equal(addDays('2026-12-29', 3), '2027-01-01');
});
