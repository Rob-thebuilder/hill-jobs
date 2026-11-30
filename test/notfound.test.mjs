import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderNotFound, withSecurityMeta } from '../scripts/build.mjs';

const read = (p) => readFile(new URL(`../${p}`, import.meta.url), 'utf8');

test('404 page: noindex, no analytics, and every link is root-absolute so it works at any depth', async () => {
  const site = JSON.parse(await read('data/site.json'));
  const html = withSecurityMeta(renderNotFound(site, await read('templates/404.html')));
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /Content-Security-Policy/);
  assert.ok(!html.includes('googletagmanager') && !html.includes('gtag('), 'no analytics on the 404 page');
  assert.ok(!html.includes('{{'), 'all placeholders filled');
  const refs = [...html.matchAll(/\s(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(refs.length > 5);
  for (const r of refs) assert.match(r, /^\//, `${r} must start with /`);
  for (const p of ['/', '/employers/', '/jobs/', '/get-trained/', '/about/']) assert.ok(refs.includes(p), p);
});
