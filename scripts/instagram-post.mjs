// Publishes due posts from social/posts.json to the @workathill Instagram account, through the
// Instagram API with Instagram Login (graph.instagram.com). Run hourly by .github/workflows/instagram.yml.
//
//   node scripts/instagram-post.mjs                 publish what's due (needs IG_ACCESS_TOKEN)
//   node scripts/instagram-post.mjs --dry-run       show what's due without posting
//   node scripts/instagram-post.mjs --now 2026-12-11T19:30:00Z --dry-run
//   node scripts/instagram-post.mjs --refresh       print a refreshed 60-day token (for gh secret set)
//
// A post is due when its publishAt has passed by no more than LATE_LIMIT_HOURS. Before posting, the
// script reads the account's recent posts and skips any whose caption is already there, so a re-run
// never double-posts. The image must already be live on the site (deploy.yml publishes assets/).
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const API = 'https://graph.instagram.com/v26.0';
export const LATE_LIMIT_HOURS = 36;
export const CAPTION_LIMIT = 2200;
export const HASHTAG_LIMIT = 5;

const firstLine = (s) => String(s || '').split('\n')[0].replace(/\s+/g, ' ').trim().toLowerCase();

/** Posts whose time has come, oldest first; ones more than LATE_LIMIT_HOURS late are reported as stale. */
export function duePosts(posts, now = new Date()) {
  const due = [];
  const stale = [];
  for (const p of posts) {
    const at = new Date(p.publishAt);
    const lateMs = now - at;
    if (lateMs < 0) continue;
    (lateMs <= LATE_LIMIT_HOURS * 3600e3 ? due : stale).push(p);
  }
  const byTime = (a, b) => new Date(a.publishAt) - new Date(b.publishAt);
  return { due: due.sort(byTime), stale: stale.sort(byTime) };
}

/** True if a recent caption on the account starts with this post's first line. */
export function alreadyPosted(post, recentCaptions) {
  const key = firstLine(post.caption);
  return recentCaptions.some((c) => firstLine(c) === key);
}

/** Problems with the queue, as readable strings (empty array = OK). */
export function validateQueue(queue, root = ROOT) {
  const errs = [];
  const ids = new Set();
  for (const p of queue.posts || []) {
    const where = `post ${p.id || '(no id)'}`;
    if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/.test(p.id || '')) errs.push(`${where}: id must look like 2026-12-08-some-name`);
    if (ids.has(p.id)) errs.push(`${where}: duplicate id`);
    ids.add(p.id);
    if (!/[+-]\d{2}:\d{2}$|Z$/.test(p.publishAt || '') || Number.isNaN(new Date(p.publishAt).getTime())) {
      errs.push(`${where}: publishAt needs a date, time and UTC offset, e.g. 2026-12-08T12:00:00-07:00`);
    }
    if (!p.caption) errs.push(`${where}: caption is empty`);
    else {
      if (p.caption.length > CAPTION_LIMIT) errs.push(`${where}: caption is ${p.caption.length} characters (max ${CAPTION_LIMIT})`);
      const tags = p.caption.match(/#[\p{L}\p{N}_]+/gu) || [];
      if (tags.length > HASHTAG_LIMIT) errs.push(`${where}: ${tags.length} hashtags (max ${HASHTAG_LIMIT})`);
    }
    if (!p.alt || p.alt.length > 1000) errs.push(`${where}: alt text is missing or over 1,000 characters`);
    if (!p.card?.title || !Array.isArray(p.card?.lines)) errs.push(`${where}: card needs a title and lines`);
    if (!existsSync(path.join(root, 'assets/social', `${p.id}.jpg`))) {
      errs.push(`${where}: no image; run node scripts/make-social-images.mjs ${p.id}`);
    }
  }
  const firsts = (queue.posts || []).map((p) => firstLine(p.caption));
  firsts.forEach((f, i) => { if (firsts.indexOf(f) !== i) errs.push(`post ${queue.posts[i].id}: same first caption line as another post (used to spot repeats)`); });
  return errs;
}

export const imageUrl = (siteUrl, post) => `${siteUrl.replace(/\/$/, '')}/assets/social/${post.id}.jpg`;

async function api(method, pathAndQuery, token, body) {
  const res = await fetch(`${API}${pathAndQuery}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.error) {
    const e = json.error || {};
    throw new Error(`Instagram API ${method} ${pathAndQuery.split('?')[0]}: ${res.status} ${e.message || ''} (code ${e.code ?? '?'}${e.error_subcode ? `/${e.error_subcode}` : ''})`);
  }
  return json;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function publish(post, { token, igId, siteUrl }) {
  const url = imageUrl(siteUrl, post);
  const head = await fetch(url, { method: 'HEAD' });
  const type = head.headers.get('content-type') || '';
  if (!head.ok || !type.includes('jpeg')) throw new Error(`${post.id}: image not live at ${url} (${head.status} ${type}); has the site deployed?`);

  const { id: containerId } = await api('POST', `/${igId}/media`, token, { image_url: url, caption: post.caption, alt_text: post.alt });
  // Meta suggests checking about once a minute for up to 5 minutes; images are usually ready in seconds.
  for (let i = 0; i < 30; i++) {
    const { status_code: status } = await api('GET', `/${containerId}?fields=status_code`, token);
    if (status === 'FINISHED') break;
    if (status === 'ERROR' || status === 'EXPIRED') throw new Error(`${post.id}: Instagram could not process the image (${status})`);
    if (i === 29) throw new Error(`${post.id}: image still processing after 5 minutes`);
    await sleep(10_000);
  }
  const { id: mediaId } = await api('POST', `/${igId}/media_publish`, token, { creation_id: containerId });
  return mediaId;
}

async function main(argv) {
  const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const token = process.env.IG_ACCESS_TOKEN;

  if (argv.includes('--refresh')) {
    if (!token) throw new Error('IG_ACCESS_TOKEN is not set');
    const res = await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${encodeURIComponent(token)}`);
    const json = await res.json();
    if (!res.ok || !json.access_token) throw new Error(`Token refresh failed: ${res.status} ${json.error?.message || ''}`);
    console.error(`Token refreshed; good for ${Math.round(json.expires_in / 86400)} more days.`);
    process.stdout.write(json.access_token);
    return;
  }

  const queue = JSON.parse(await readFile(path.join(ROOT, 'social/posts.json'), 'utf8'));
  const problems = validateQueue(queue);
  if (problems.length) throw new Error(`social/posts.json has problems:\n- ${problems.join('\n- ')}`);

  const now = arg('--now') ? new Date(arg('--now')) : new Date();
  const dryRun = argv.includes('--dry-run') || !token;
  const siteUrl = process.env.SITE_URL || 'https://workathill.com';
  const { due, stale } = duePosts(queue.posts, now);
  for (const p of stale) console.log(`· ${p.id}: more than ${LATE_LIMIT_HOURS} h past its time, not posting`);
  if (!due.length) { console.log('Nothing due.'); return; }

  if (dryRun) {
    for (const p of due) console.log(`Would post ${p.id} (${p.publishAt}) with ${imageUrl(siteUrl, p)}`);
    if (!token) console.log('(dry run: IG_ACCESS_TOKEN is not set)');
    return;
  }

  const me = await api('GET', '/me?fields=user_id,username', token);
  const igId = me.user_id || me.id;
  const recent = await api('GET', `/${igId}/media?fields=caption&limit=50`, token);
  const captions = (recent.data || []).map((m) => m.caption || '');
  console.log(`Signed in as @${me.username}`);

  for (const p of due) {
    if (alreadyPosted(p, captions)) { console.log(`· ${p.id}: already on Instagram`); continue; }
    const mediaId = await publish(p, { token, igId, siteUrl });
    console.log(`✓ Posted ${p.id} (media ${mediaId})`);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => { console.error(e.message); process.exit(1); });
}
