// Adds next week's two Instagram posts to social/posts.json, from the same plan entry and job
// snapshots as the Tuesday email (see scripts/lib/social.mjs for what each post holds).
// Usage: node scripts/weekly-social.mjs --current snapshot.json [--previous last-week.json]
//          [--send-date YYYY-MM-DD] [--pr-body pr.md]
//   --send-date defaults to the next Tuesday (Mountain time).
//   Prints the new post ids, one per line, to stdout (nothing when the week is already filled);
//   notes go to stderr. --pr-body writes the pull request text: each post's time, caption and alt
//   text, so Rob can review it, or post by hand, straight from the pull request.
// Run by .github/workflows/instagram-week.yml after the Monday email draft. Then render the
// images with: node scripts/make-social-images.mjs <id> [<id>...]
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { buildWeekPosts, nextTuesday } from './lib/social.mjs';
import { mountainDate } from './lib/usajobs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : null; };
const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));

const currentPath = arg('--current');
if (!currentPath) {
  console.error('Usage: node scripts/weekly-social.mjs --current snapshot.json [--previous last-week.json] [--send-date YYYY-MM-DD] [--pr-body pr.md]');
  process.exit(2);
}
const sendDate = arg('--send-date') || nextTuesday(mountainDate(new Date()));
if (!/^\d{4}-\d{2}-\d{2}$/.test(sendDate) || new Date(`${sendDate}T12:00:00Z`).getUTCDay() !== 2) {
  console.error('✗ --send-date must be a Tuesday, YYYY-MM-DD');
  process.exit(2);
}

const queuePath = path.join(ROOT, 'social/posts.json');
const [site, plan, employersFile, trainingFile, constructionFile, queue, current] = await Promise.all([
  readJson(path.join(ROOT, 'data/site.json')),
  readJson(path.join(ROOT, 'data/newsletter-plan.json')),
  readJson(path.join(ROOT, 'data/employers.json')),
  readJson(path.join(ROOT, 'data/training.json')),
  readJson(path.join(ROOT, 'data/construction.json')),
  readJson(queuePath),
  readJson(currentPath),
]);
const previousPath = arg('--previous');
const previous = previousPath && existsSync(previousPath) ? await readJson(previousPath) : null;

const { posts, notes } = buildWeekPosts({
  sendDate,
  issue: plan.issues.find((i) => i.sendDate === sendDate) || null,
  tips: plan.tips,
  employers: employersFile.employers.filter((e) => (e.base || 'hill') === 'hill'),
  training: trainingFile.training,
  projects: constructionFile.projects,
  current, previous,
  existing: queue.posts,
  root: site.siteUrl.replace(/\/$/, ''),
});
for (const n of notes) console.error(`· ${n}`);
if (!posts.length) process.exit(0);

queue.posts.push(...posts);
await writeFile(queuePath, `${JSON.stringify(queue, null, 2)}\n`);
for (const p of posts) console.log(p.id);

const prBody = arg('--pr-body');
if (prBody) {
  const when = (iso) => new Date(iso).toLocaleString('en-US', { timeZone: 'America/Denver', weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const fence = (s) => `\`\`\`\n${s.replace(/```/g, "'''")}\n\`\`\``;
  const body = [
    `Instagram posts for the week of the ${sendDate} email, made from the same plan entry and job list. **Merging approves them.** Edit any caption in \`social/posts.json\` first if it needs it (then rerun \`node scripts/make-social-images.mjs <id>\` if you change a card).`,
    'While automatic posting is off, you can schedule these by hand from here: save each image, copy the caption and alt text.',
    ...(notes.length ? [`Notes:\n${notes.map((n) => `- ${n}`).join('\n')}`] : []),
    ...posts.map((p) => [
      `### ${when(p.publishAt)} Mountain · \`${p.id}\``,
      `Image: \`assets/social/${p.id}.jpg\` (in this pull request's files)`,
      '**Caption**', fence(p.caption),
      '**Alt text**', fence(p.alt),
    ].join('\n\n')),
    'Checked by `node --test test/social.test.mjs` (caption length, hashtags, alt text, image present).',
  ].join('\n\n');
  await writeFile(prBody, `${body}\n`);
}
