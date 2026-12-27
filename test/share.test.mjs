// "Send to a friend" and "Got hired?": reasons for people who aren't job hunting to pass the site on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { renderGotHired, renderEmployerPage, renderPrivacy, LISTING_TOPICS } from '../scripts/build.mjs';

const readText = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await readText('data/site.json'));
const { employers, bases } = JSON.parse(await readText('data/employers.json'));

test('"Got hired?" offers the email and a way to help, and links to a real form choice', async () => {
  const html = renderGotHired(site);
  assert.match(html, /data-signup="got-hired"/);
  assert.match(html, /href="\.\.\/about\/\?topic=insider#update"/);
  assert.ok(LISTING_TOPICS.some(([id]) => id === 'insider'));
  assert.equal(renderGotHired({ siteUrl: site.siteUrl }), '', 'nothing to offer, no block');
  // One place since Dec 27, 2026: Career moves, for people already working at Hill.
  assert.match(await readText('templates/career-moves.html'), /\{\{gotHired\}\}/);
  assert.ok(!(await readText('templates/openings.html')).includes('{{gotHired}}'));
});

test('employer pages have a share button that stays hidden until the script runs', async () => {
  const html = renderEmployerPage(employers[0], bases.hill, employers, site, await readText('templates/employer.html'));
  assert.match(html, new RegExp(`<button type="button" class="btn-share" data-share-page="${employers[0].id}"[^>]* hidden>Send This Page to a Friend</button>`));
  assert.match(html, /<script src="\.\.\/\.\.\/assets\/share\.js" defer>/);
});

test('the privacy page says what the share buttons do', async () => {
  assert.match(renderPrivacy(site, await readText('templates/privacy.html')), /The site never sees who you send it to/);
});
