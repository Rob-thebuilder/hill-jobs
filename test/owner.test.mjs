// Rob's own words and photo (data/site.json "owner"): hidden while empty, checked when filled.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateOwner, renderOwnerNote, renderOwnerPhoto, renderBase, renderAbout } from '../scripts/build.mjs';

const read = async (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const site = JSON.parse(await read('data/site.json'));
const data = JSON.parse(await read('data/employers.json'));
const readSync = { base: await read('templates/base.html'), about: await read('templates/about.html') };
const withOwner = (o) => ({ ...site, owner: { ...site.owner, ...o } });

test('the committed owner block is valid and empty, so nothing shows yet', () => {
  assert.deepEqual(validateOwner(site), []);
  assert.equal(renderOwnerNote(site), '');
  assert.equal(renderOwnerPhoto(site), '');
  const home = renderBase('hill', data.bases.hill, data.employers, site, readSync.base);
  assert.ok(!home.includes('owner-note') && !/\{\{\w+\}\}/.test(home));
  const about = renderAbout(site, readSync.about, data.employers.length);
  assert.ok(!about.includes('owner-photo') && !/\{\{\w+\}\}/.test(about));
});

test('a note shows under the home tagline, signed, with a link to About', () => {
  const s = withOwner({ note: 'I\'ve worked on jets around Hill for 15 years & built this so nobody has to dig.' });
  const home = renderBase('hill', data.bases.hill, data.employers, s, readSync.base);
  assert.match(home, /<p class="tagline">[^<]*<\/p>\n    <p class="owner-note">I&#39;ve worked on jets around Hill for 15 years &amp; built this so nobody has to dig\. <span class="owner-sig">Rob Smith · <a href="\.\/about\/#who">About this site<\/a><\/span><\/p>/);
});

test('a photo shows on About with its alt text and caption', () => {
  const s = withOwner({ photo: 'assets/og.png', photoAlt: 'The flight line at sunrise', photoCaption: 'Hill Aerospace Museum, Dec 2026' });
  assert.deepEqual(validateOwner(s), []);
  const about = renderAbout(s, readSync.about, 80);
  assert.match(about, /<h2 id="h-who">Who's behind this<\/h2>\n    <figure class="owner-photo"><img src="\.\.\/assets\/og\.png" alt="The flight line at sunrise" loading="lazy" decoding="async"><figcaption>Hill Aerospace Museum, Dec 2026<\/figcaption><\/figure>/);
});

test('bad owner fields are caught', () => {
  const errs = (o) => validateOwner(withOwner(o)).join(' | ');
  assert.match(errs({ note: 'x'.repeat(201) }), /200 characters/);
  assert.match(errs({ note: 'Pays $30 an hour' }), /dollar figure/);
  assert.match(errs({ photo: 'https://example.com/a.jpg', photoAlt: 'x' }), /look like assets\//);
  assert.match(errs({ photo: 'assets/not-there.jpg', photoAlt: 'x' }), /isn't in the repo/);
  assert.match(errs({ photo: 'assets/og.png', photoAlt: '' }), /photoAlt is required/);
});

