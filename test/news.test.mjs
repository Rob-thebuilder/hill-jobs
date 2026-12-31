// News (/news/), the home page "Latest news" preview, the News button and the RSS feed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import {
  validateNews, renderNewsPage, renderNewsPreview, renderNewsFeed, renderBase, newsOrder, NEWS_CATEGORIES, resolveRef, isProjectUpdate,
} from '../scripts/build.mjs';
import { collectLinks } from '../scripts/check-links.mjs';

const readText = (rel) => readFile(new URL(`../${rel}`, import.meta.url), 'utf8');
const read = async (rel) => JSON.parse(await readText(rel));
const strip = (html) => html.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

const site = await read('data/site.json');
const file = await read('data/news.json');
const data = await read('data/employers.json');
const missions = await read('data/missions.json');
const jobTypes = await read('data/job-types.json');
const { projects } = await read('data/construction.json');
const ctx = { projects, employers: data.employers, missions, jobTypes };
const html = renderNewsPage(site, await readText('templates/news.html'), file);

const item = (over = {}) => ({
  id: 'x', date: '2026-12-01', category: 'construction', headline: 'A hangar opens', summary: 'It opened.', jobs: null,
  related: null, url: 'https://x.example/a', sourceLabel: 'Hill AFB news', sourceUrl: 'https://x.example/b', ...over,
});

test('news.json is valid, and every "related" link is a real page on the site', () => {
  assert.deepEqual(validateNews(file, ctx), []);
});

test('bad items are caught, including dollar figures and links to pages that do not exist', () => {
  const bad = { items: [
    item({ category: 'gossip', date: '2026-13-01' }),
    item({ id: 'x', headline: 'Builder wins $219M job' }),
    item({ id: 'y', summary: 'A 1.2 billion campus.', related: 'building/#b-no-such-project', extra: 1 }),
    item({ id: 'z', related: 'employers/nobody/' }),
    item({ id: 'w', url: null, sourceLabel: null }),
    item({ id: 'v', category: 'site', url: null, sourceLabel: 'Us' }),
    item({ id: 'u', url: 'http://insecure.example' }),
  ] };
  const errors = validateNews(bad, ctx).join('\n');
  for (const want of [/unknown category "gossip"/, /date must be YYYY-MM-DD/, /duplicate id/, /"headline" has a dollar figure/, /"summary" has a dollar figure/,
    /related "building\/#b-no-such-project" is not a page/, /related "employers\/nobody\/" is not a page/, /unknown field "extra"/,
    /may be null only together, and only for site news/, /url must be https/]) {
    assert.match(errors, want);
  }
  assert.deepEqual(validateNews({ items: [item({ related: 'building/#b-east-campus' }), item({ id: 'b', related: 'programs/f-35/' }), item({ id: 'c', category: 'site', url: null, sourceLabel: null, related: 'get-trained/' })] }, ctx), []);
  assert.match(validateNews({}).join(), /non-empty list/);
});

test('the page: one h1, newest first, a badge and date on each story, sources in a new tab, no dollar figures', () => {
  assert.equal((html.match(/<h1[\s>]/g) || []).length, 1);
  assert.ok(!/\{\{\w+\}\}/.test(html));
  const order = newsOrder(file.items);
  let last = -1;
  for (const n of order) {
    const at = html.indexOf(`id="n-${n.id}"`);
    assert.ok(at > last, `${n.id} missing or out of order`);
    last = at;
    const card = html.slice(at, html.indexOf('</article>', at));
    assert.match(card, new RegExp(`badge-news-${n.category}">${NEWS_CATEGORIES[n.category]}<`));
    assert.match(card, new RegExp(`<time class="news-date" datetime="${n.date}">`));
    if (n.url) assert.ok(card.includes(`href="${n.url.replace(/&/g, '&amp;')}" target="_blank" rel="noopener"`), n.id);
    if (n.related) assert.ok(card.includes(`href="../${n.related}"`), n.id);
    assert.ok(!card.includes(n.sourceUrl) || n.sourceUrl === n.url, `${n.id}: internal sourceUrl stays off the page`);
  }
  for (let i = 1; i < order.length; i++) assert.ok(order[i - 1].date >= order[i].date);
  assert.ok(!/\$|\bbillion\b|\bmillion\b(?!\s+square)/i.test(strip(html)));
  assert.match(html, /<link rel="alternate" type="application\/rss\+xml" title="Work At Hill news" href="https:\/\/workathill\.com\/news\/feed\.xml">/);
  assert.match(html, /<h1 class="news-h1"><svg class="megaphone" aria-hidden="true"/);
});

test('a story about a Building at Hill project is a short update that links to the project card', () => {
  const updates = file.items.filter((n) => isProjectUpdate(n));
  assert.ok(updates.length >= 1);
  for (const n of updates) {
    const at = html.lastIndexOf('<article', html.indexOf(`id="n-${n.id}"`));
    const card = html.slice(at, html.indexOf('</article>', at));
    assert.match(card, /^<article class="news-item news-update"/, n.id);
    assert.ok(card.includes(`<a class="train-jobs" href="../${n.related}">See the project on Building at Hill</a>`), n.id);
    // The rest of the story and what it means for jobs are on the project card, not repeated here.
    assert.ok(!card.includes('news-rest') && !card.includes('What it means for jobs'), n.id);
  }
  // Other stories keep the full card.
  const other = file.items.find((n) => !isProjectUpdate(n) && n.jobs);
  const at = html.indexOf(`id="n-${other.id}"`);
  assert.ok(html.slice(at, html.indexOf('</article>', at)).includes('What it means for jobs'));
});

test('home page: News, Job Fairs and Volunteer in the Browse menu (no separate News button), and a "Latest news" preview of the 3 newest', async () => {
  const base = renderBase('hill', data.bases.hill, data.employers, site, await readText('templates/base.html'), null, null, null, { news: file.items });
  const browse = base.slice(base.indexOf('id="browse-menu"'), base.indexOf('</details>', base.indexOf('id="browse-menu"')));
  assert.match(browse, /<a class="guide-link" href="\.\/news\/">News from Hill<\/a>/);
  assert.match(browse, /<a class="guide-link" href="\.\/job-fairs\/">Job fairs and hiring events<\/a>/);
  assert.match(browse, /<a class="guide-link" href="\.\/volunteer\/">Volunteer and network: Red Cross, chambers and local groups<\/a>/);
  assert.equal((browse.match(/<li>/g) || []).length, 8);
  assert.ok(!base.includes('class="news-btn"'), 'the hero has no separate News button');
  const preview = base.slice(base.indexOf('<details class="next-up news-up peek wrap"'), base.indexOf('</details>', base.indexOf('news-up')));
  assert.match(preview, /<summary class="peek-bar"><h2 class="peek-label" id="news-up-heading"><svg class="megaphone"[^]*?<\/svg>Latest News<\/h2>/);
  assert.match(preview, /<a class="next-up-all" href="\.\/news\/">All news/);
  const top = newsOrder(file.items).slice(0, 3);
  for (const n of top) assert.ok(preview.includes(`href="./news/#n-${n.id}"`), n.id);
  assert.equal((preview.match(/<li>/g) || []).length, Math.min(3, file.items.length));
  assert.ok(preview.includes(`<span class="peek-text">`) && preview.includes(top[0].headline.replace(/&/g, '&amp;').slice(0, 20)), 'closed, one line with the newest headline');
  assert.equal(renderNewsPreview([]), '', 'no news, no strip');
});

test('the RSS feed is valid RSS 2.0, newest first, with escaped text and links to each story', () => {
  const xml = renderNewsFeed(site, file);
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<rss version="2\.0"/);
  assert.match(xml, /<atom:link href="https:\/\/workathill\.com\/news\/feed\.xml" rel="self" type="application\/rss\+xml"\/>/);
  const links = [...xml.matchAll(/<item>[\s\S]*?<link>([^<]+)<\/link>/g)].map((m) => m[1]);
  assert.deepEqual(links, newsOrder(file.items).map((n) => `https://workathill.com/news/#n-${n.id}`));
  for (const m of xml.matchAll(/<pubDate>([^<]+)<\/pubDate>/g)) assert.match(m[1], /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} 12:00:00 \+0000$/);
  const tricky = renderNewsFeed(site, { items: [item({ headline: 'Q&A: <b>"Hill" jobs</b>' })] });
  assert.match(tricky, /<title>Q&amp;A: &lt;b&gt;&quot;Hill&quot; jobs&lt;\/b&gt;<\/title>/);
});

test('linked from every footer, Start here and the site search; sources are in the weekly link check', async () => {
  for (const t of (await readdir(new URL('../templates/', import.meta.url))).filter((f) => f.endsWith('.html') && f !== 'og.html')) {
    assert.match(await readText(`templates/${t}`), /<nav class="foot-nav" aria-label="Site">[\s\S]*?">News<\/a>/, t);
  }
  assert.equal(resolveRef('page:news', {}).href, 'news/');
  assert.ok((await read('data/site-pages.json')).pages.some((p) => p.path === 'news/' && p.keywords.includes('news')));
  const links = collectLinks({ news: file.items });
  assert.deepEqual(links.map((l) => l.url), file.items.filter((n) => n.url).map((n) => n.url));
});

test('signup card: what the email has, one big button tagged for the page, and nothing before the newsletter is set up', async () => {
  const ready = { ...site, newsletter: { subscribeUrl: 'https://workathill.beehiiv.com/subscribe' } };
  const page = renderNewsPage(ready, await readText('templates/news.html'), file, 70);
  const card = page.slice(page.indexOf('<section class="signup-card"'), page.indexOf('</section>', page.indexOf('signup-card')));
  assert.match(card, /<div class="signup-card-head"><img class="signup-card-logo" src="\.\.\/assets\/favicon\.svg" alt="" width="52" height="52"><h2 id="signup-card-title">Get the Tuesday email<\/h2><\/div>/);
  assert.match(card, /One building project each week: what it is and when it opens/);
  assert.match(card, /New job openings from 70 employers near Hill, for you or someone you know/);
  assert.match(card, /class="btn-signup" href="https:\/\/workathill\.beehiiv\.com\/subscribe\?utm_source=workathill\.com&amp;utm_medium=website&amp;utm_campaign=news" target="_blank" rel="noopener" data-signup="news">Sign Up Free/);
  assert.match(card, /One email a week, on Tuesdays\. Free, and every email has an unsubscribe link\. <a href="\.\.\/privacy\/">Privacy<\/a>/);
  assert.ok(page.indexOf('signup-card') > page.indexOf('id="stories"'), 'the card comes after the stories, so the news is first');
  const off = renderNewsPage({ ...site, newsletter: { subscribeUrl: null } }, await readText('templates/news.html'), file, 70);
  assert.ok(!off.includes('signup-card'));
  assert.ok(!/\{\{\w+\}\}/.test(off));
});
