// Builds the Tuesday Work At Hill email for pasting into beehiiv.
// Usage: node scripts/weekly-email.mjs --current snapshot.json [--previous last-week.json]
//          [--out email.html] [--issue issue.md] [--send-date YYYY-MM-DD] [--preview-url URL]
//   snapshot.json comes from: node scripts/build.mjs --snapshot snapshot.json
//   --send-date defaults to the next Tuesday (Mountain time); the issue's lead, spotlight,
//   tip and training item come from data/newsletter-plan.json; the Building at Hill project from data/construction.json
//   (the plan's optional "building" ids, or one project in turn).
//   --issue writes the "Newsletter draft" GitHub issue body, but only once data/site.json
//   "newsletter.subscribeUrl" is set, so nothing is opened before the newsletter exists.
// No API keys: beehiiv's Free plan has no API for creating posts.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { renderWeeklyEmail, renderDraftIssue, newsletterReady, nextTuesday, validatePlan } from './lib/newsletter.mjs';
import { pickSponsor, validateSponsors } from './lib/sponsors.mjs';
import { mountainDate } from './lib/usajobs.mjs';
// The site's own job-type matcher and Title Case, so "New jobs by type" counts what each type's page shows.
import { jobTypeMatcher, titleCase } from './build.mjs';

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

const [site, plan, employersFile, trainingFile, constructionFile, current] = await Promise.all([
  readJson(path.join(ROOT, 'data/site.json')),
  readJson(path.join(ROOT, 'data/newsletter-plan.json')),
  readJson(path.join(ROOT, 'data/employers.json')),
  readJson(path.join(ROOT, 'data/training.json')),
  readJson(path.join(ROOT, 'data/construction.json')),
  readJson(currentPath),
]);
const { reports } = await readJson(path.join(ROOT, 'data/hiring-report.json'));
const sponsorsFile = await readJson(path.join(ROOT, 'data/sponsors.json'));
const jobTypesFile = await readJson(path.join(ROOT, 'data/job-types.json'));
const jobTypes = jobTypesFile.types.map((t) => ({ id: t.id, name: titleCase(t.name), ok: jobTypeMatcher(t) }));
const previousPath = arg('--previous');
const previous = previousPath && existsSync(previousPath) ? await readJson(previousPath) : null;

const planErrors = validatePlan(plan, employersFile.employers, trainingFile.training, constructionFile.projects);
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
const sponsorErrors = validateSponsors(sponsorsFile, employersFile.employers, trainingFile.training);
if (sponsorErrors.length) {
  console.error(`✗ data/sponsors.json has ${sponsorErrors.length} error(s):\n  - ${sponsorErrors.join('\n  - ')}`);
  process.exit(1);
}
// The sponsor running on the send date, if any (approved and in its dates).
const sponsor = pickSponsor(sponsorsFile, 'newsletter', sendDate);
const email = renderWeeklyEmail({
  current, previous, issue, tips: plan.tips,
  employers: employersFile.employers, training: trainingFile.training, projects: constructionFile.projects, reports, jobTypes,
  sponsor, site, today, sendDate,
});

const out = arg('--out');
if (out) await writeFile(out, `<!-- Subject: ${email.subject} -->\n<!-- Preview text: ${email.preview} -->\n${email.body}\n`);
console.log(`Send date: ${sendDate}${issue ? ` (plan: "${issue.headline}")` : ' (no plan entry)'}`);
console.log(`Subject: ${email.subject}`);
if (sponsor) console.log(`Sponsor: ${sponsor.name} (labeled SPONSORED)`);
console.log(`${previous ? `${email.newCount} new job titles since last week, in ${email.typeCount} job types` : 'First run: no previous snapshot, so no "new jobs" list'}; ${email.eventCount} events`);
for (const w of email.warnings) console.warn(`WARN: ${w}`);

const issuePath = arg('--issue');
if (issuePath && newsletterReady(site)) {
  await writeFile(issuePath, renderDraftIssue({ email, sendDate, previewUrl: arg('--preview-url') }));
  // The issue title goes in a sibling file so the workflow never builds it from untrusted text.
  await writeFile(`${issuePath}.title`, `Newsletter draft: ${sendDate}${issue ? ` · ${issue.headline}` : ''}\n`);
  console.log(`Wrote the draft issue to ${issuePath}.`);
} else if (issuePath) {
  console.log('No draft issue: data/site.json newsletter.subscribeUrl is not set yet.');
}
console.log(out ? `Preview written to ${out}.` : 'Preview only.');
