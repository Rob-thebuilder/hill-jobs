import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { withFooterBase } from '../scripts/build.mjs';

const read = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');

test('footer bottom line: "© <year> Work At Hill" goes after the links, once', () => {
  const page = '<footer class="site-footer">\n  <div class="wrap">\n    <div class="foot-main"><p class="disclaimer">x</p></div>\n    <nav class="foot-nav" aria-label="Site">\n    </nav>\n  </div>\n</footer>';
  const out = withFooterBase(page, '2027');
  assert.match(out, /<\/nav>\n    <p class="foot-base">© 2027 Work At Hill<\/p>\n  <\/div>\n<\/footer>/);
  assert.equal(withFooterBase(out, '2027'), out, 'not added twice');
  assert.equal(withFooterBase('<main>no footer</main>', '2027'), '<main>no footer</main>');
});

test('every template footer: the part before the links sits in .foot-main, so laptops can put the links beside it', async () => {
  for (const f of (await readdir(new URL('../templates/', import.meta.url))).filter((n) => n.endsWith('.html'))) {
    const t = await read(`templates/${f}`);
    if (!t.includes('<footer class="site-footer">')) continue;
    assert.match(t, /<footer class="site-footer">\n  <div class="wrap">\n    <div class="foot-main">[\s\S]*?\n    <\/div>\n    <nav class="foot-nav"[\s\S]*?<\/nav>\n  <\/div>\n<\/footer>/, f);
  }
});
