// Builds the Tuesday Work At Hill email for pasting into beehiiv.
// Usage: node scripts/weekly-email.mjs --current snapshot.json [--previous last-week.json]
//          [--out email.html] [--issue issue.md] [--send-date YYYY-MM-DD] [--preview-url URL]
//   snapshot.json comes from: node scripts/build.mjs --snapshot snapshot.json
//   --send-date defaults to the next Tuesday (Mountain time); the issue's lead, spotlight,
//   tip and training item come from data/newsletter-plan.json.
//   --issue writes the "Newsletter draft" GitHub issue body, but only once data/site.json
//   "newsletter.subscribeUrl" is set, so nothing is opened before the newsletter exists.
//   --beehiiv also creates the email as a DRAFT post in beehiiv, but only when the BEEHIIV_API_KEY and
//   BEEHIIV_PUBLICATION_ID environment variables are set (beehiiv Pro or Enterprise). It never schedules
//   or sends; if anything fails, the issue falls back to the copy-and-paste steps.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { renderWeeklyEmail, renderDraftIssue, newsletterReady, nextTuesday, validatePlan } from './lib/newsletter.mjs';
import { mountainDate } from './lib/usajobs.mjs';
import { beehiivConfigured, createDraftPost } from './lib/beehiiv.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? process.argv[i + 1] : null;
};
const readJson = async (p) => JSON.parse(await readFile(p, 'utf8'));

const currentPath = arg('--current');
if (!currentPath) {
  console.error('Usage: node scripts/weekly-email.mjs --current snapshot.json [--previous last-week.json] [--out email.html] [--issue issue.md] [--send-date YYYY-MM-DD]');
  process.exit(2);
}

const [site, plan, employersFile, trainingFile, current] = await Promise.all([
  readJson(path.join(ROOT, 'data/site.json')),
  readJson(path.join(ROOT, 'data/newsletter-plan.json')),
  readJson(path.join(ROOT, 'data/employers.json')),
  readJson(path.join(ROOT, 'data/training.json')),
  readJson(currentPath),
]);
const previousPath = arg('--previous');
const previous = previousPath && existsSync(previousPath) ? await readJson(previousPath) : null;

const planErrors = validatePlan(plan, employersFile.employers, trainingFile.training);
if (planErrors.length) {
  console.error(`✗ data/newsletter-plan.json has ${planErrors.length} error(s):\n  - ${planErrors.join('\n  - ')}`);
  process.exit(1);
}

const today = mountainDate(new Date());
const sendDate = arg('--send-date') || nextTuesday(today);
if (!/^\d{4}-\d{2}-\d{2}$/.test(sendDate)) {
  console.error('✗ --send-date must be YYYY-MM-DD');
  process.exit(2);
}
const issue = plan.issues.find((i) => i.sendDate === sendDate) || null;
const email = renderWeeklyEmail({
  current, previous, issue, tips: plan.tips,
  employers: employersFile.employers, training: trainingFile.training,
  site, today, sendDate,
});

const out = arg('--out');
if (out) await writeFile(out, `<!-- Subject: ${email.subject} -->\n<!-- Preview text: ${email.preview} -->\n${email.body}\n`);
console.log(`Send date: ${sendDate}${issue ? ` (plan: "${issue.headline}")` : ' (no plan entry)'}`);
console.log(`Subject: ${email.subject}`);
console.log(`${previous ? `${email.newCount} new job titles since last week` : 'First run: no previous snapshot, so no "new jobs" list'}; ${email.eventCount} events`);
for (const w of email.warnings) console.warn(`WARN: ${w}`);

const issuePath = arg('--issue');
let beehiiv = null;
if (process.argv.includes('--beehiiv') && newsletterReady(site)) {
  if (beehiivConfigured()) {
    beehiiv = await createDraftPost({ title: email.subject, subtitle: email.preview, subject: email.subject, previewText: email.preview, html: email.body });
    console.log(beehiiv.ok ? `Created the beehiiv draft: ${beehiiv.editUrl}` : `WARN: ${beehiiv.error}`);
  } else {
    console.log('beehiiv drafts are off (no BEEHIIV_API_KEY / BEEHIIV_PUBLICATION_ID secrets); the issue has the copy-and-paste steps.');
  }
}
if (issuePath && newsletterReady(site)) {
  await writeFile(issuePath, renderDraftIssue({ email, sendDate, previewUrl: arg('--preview-url'), beehiiv }));
  // The issue title goes in a sibling file so the workflow never builds it from untrusted text.
  const label = beehiiv?.ok ? 'Approve newsletter' : 'Newsletter draft';
  await writeFile(`${issuePath}.title`, `${label}: ${sendDate}${issue ? ` · ${issue.headline}` : ''}\n`);
  console.log(`Wrote the draft issue to ${issuePath}.`);
} else if (issuePath) {
  console.log('No draft issue: data/site.json newsletter.subscribeUrl is not set yet.');
}
console.log(out ? `Preview written to ${out}.` : 'Preview only.');
