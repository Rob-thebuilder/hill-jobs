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
