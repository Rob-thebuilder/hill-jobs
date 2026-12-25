// The Tuesday email, sent through beehiiv. Node built-ins only.
// The site never stores emails: signup buttons open the beehiiv subscribe page, and beehiiv keeps the list.
// beehiiv's Free plan has no API for creating posts, so this module only builds the issue
// (from data/newsletter-plan.json plus this week's jobs and events) for a person to paste into beehiiv.

import { renderNewsletterSponsor, sponsorConflicts } from './sponsors.mjs';

const MAX_TITLES_PER_EMPLOYER = 8;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const YMD = /^\d{4}-\d{2}-\d{2}$/;

// ---------- settings ----------

const hostOf = (url) => {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
};

/**
 * The beehiiv subscribe page: https, on beehiiv.com or on the site's own domain (a custom
 * newsletter domain on a paid plan), with no username or password in it.
 */
export function validSubscribeUrl(url, siteUrl) {
  if (typeof url !== 'string' || url.length > 300) return false;
  // Merge tags like {{email}} only work inside emails, never on a web page.
  if (/[{}]|%7b|%7d/i.test(url)) return false;
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  // Magic links (magic.beehiiv.com) subscribe whoever an email platform fills in; app.beehiiv.com is the dashboard.
  if (host === 'magic.beehiiv.com' || host === 'app.beehiiv.com') return false;
  const siteHost = hostOf(siteUrl).replace(/^www\./, '');
  return host.endsWith('.beehiiv.com') || (!!siteHost && (host === siteHost || host.endsWith(`.${siteHost}`)));
}

/** True once the site has a beehiiv subscribe page to send people to. */
export function newsletterReady(site) {
  return validSubscribeUrl(site?.newsletter?.subscribeUrl, site?.siteUrl);
}

/** The subscribe page with UTM tags, so beehiiv shows which spot on the site each signup came from. */
export function subscribeLink(site, placement) {
  const u = new URL(site.newsletter.subscribeUrl);
  u.searchParams.set('utm_source', 'workathill.com');
  u.searchParams.set('utm_medium', 'website');
  u.searchParams.set('utm_campaign', String(placement || 'site').replace(/[^a-z0-9-]/gi, '').slice(0, 40) || 'site');
  return u.toString();
}

/** site.json "hiringReport.status": "off" (not built), "preview" (built, unlinked, noindex) or "live". */
export function hiringReportStatus(site) {
  const s = site?.hiringReport?.status;
  return s === 'preview' || s === 'live' ? s : 'off';
}

// ---------- dates ----------

const ymdToUtc = (ymd) => Date.parse(`${ymd}T00:00:00Z`);
const weekday = (ymd) => new Date(ymdToUtc(ymd)).getUTCDay();

/** The next Tuesday on or after `today` (YYYY-MM-DD): the workflow runs Monday for Tuesday's send. */
export function nextTuesday(today) {
  const add = (2 - weekday(today) + 7) % 7;
  return new Date(ymdToUtc(today) + add * 864e5).toISOString().slice(0, 10);
}

function shortDate(ymd) {
  const [y, m, d] = ymd.slice(0, 10).split('-').map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${MONTHS[m - 1]} ${d}`;
}

// ---------- the plan (data/newsletter-plan.json) ----------

const TIP_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const isText = (s, max) => typeof s === 'string' && s.trim().length > 0 && s.length <= max;
const httpsUrl = (s) => typeof s === 'string' && /^https:\/\/[^\s"'<>]+$/.test(s);

/** Checks every issue's date and ids against the employer and training data. Returns error strings. */
/** Checks the plan. `projects` (construction.json) is optional; when given, each issue's `building` ids must exist. */
export function validatePlan(plan, employers, training, projects = null) {
  const errors = [];
  if (!plan || typeof plan.tips !== 'object' || !Array.isArray(plan.issues)) return ['needs "tips" (an object) and "issues" (a list)'];
  for (const [id, t] of Object.entries(plan.tips)) {
    if (!TIP_ID.test(id)) errors.push(`tip id "${id}" should be lowercase words joined by hyphens`);
    if (!isText(t?.title, 80)) errors.push(`tip "${id}": title is missing or over 80 characters`);
    if (!isText(t?.body, 700)) errors.push(`tip "${id}": body is missing or over 700 characters`);
    if (!Array.isArray(t?.links) || !t.links.length || t.links.some((l) => !isText(l?.label, 80) || !httpsUrl(l?.url))) {
      errors.push(`tip "${id}": links must be a non-empty list of { label, url } with https URLs`);
    }
  }
  const employerIds = new Set(employers.map((e) => e.id));
  const trainingIds = new Set(training.map((t) => t.id));
  const dates = new Set();
  for (const [i, issue] of plan.issues.entries()) {
    const at = `issue ${i + 1}${issue?.sendDate ? ` (${issue.sendDate})` : ''}`;
    if (!YMD.test(issue?.sendDate || '') || Number.isNaN(ymdToUtc(issue.sendDate))) {
      errors.push(`${at}: sendDate must be YYYY-MM-DD`);
      continue;
    }
    if (weekday(issue.sendDate) !== 2) errors.push(`${at}: sendDate is not a Tuesday`);
    if (dates.has(issue.sendDate)) errors.push(`${at}: two issues share this sendDate`);
    dates.add(issue.sendDate);
    if (!isText(issue.headline, 90)) errors.push(`${at}: headline is missing or over 90 characters`);
    if (!isText(issue.lead, 700)) errors.push(`${at}: lead is missing or over 700 characters`);
    if (!employerIds.has(issue.spotlight)) errors.push(`${at}: spotlight "${issue.spotlight}" is not an employer id`);
    if (!Object.hasOwn(plan.tips, issue.tip || '')) errors.push(`${at}: tip "${issue.tip}" is not in "tips"`);
    if (!trainingIds.has(issue.training)) errors.push(`${at}: training "${issue.training}" is not a training.json id`);
    // Optional: the 1–2 Building at Hill projects to feature. Left out, the email picks one in turn.
    if (issue.building !== undefined) {
      if (!Array.isArray(issue.building) || issue.building.length < 1 || issue.building.length > 2) errors.push(`${at}: building must be a list of 1 or 2 construction.json ids`);
      else if (projects) for (const id of issue.building) if (!projects.some((p) => p.id === id)) errors.push(`${at}: building "${id}" is not a construction.json id`);
    }
    // Optional: the month ("2026-12") whose Hill hiring report this issue sums up.
    if (issue.hiringReport !== undefined && !/^\d{4}-(0[1-9]|1[0-2])$/.test(issue.hiringReport)) errors.push(`${at}: hiringReport must be YYYY-MM`);
    // Optional: 1–4 "New on Work At Hill" items (what changed on the site that week), each { text, label, url }.
    if (issue.siteNews !== undefined) {
      if (!Array.isArray(issue.siteNews) || issue.siteNews.length < 1 || issue.siteNews.length > 4) errors.push(`${at}: siteNews must be a list of 1 to 4 items`);
      else for (const [n, item] of issue.siteNews.entries()) {
        if (!isText(item?.text, 240)) errors.push(`${at}: siteNews ${n + 1} text is missing or over 240 characters`);
        if (!isText(item?.label, 40)) errors.push(`${at}: siteNews ${n + 1} label is missing or over 40 characters`);
        if (!httpsUrl(item?.url)) errors.push(`${at}: siteNews ${n + 1} url must be https`);
      }
    }
  }
  return errors;
}

// ---------- what's new ----------

/** New titles per employer since the previous snapshot, or null on the first run. */
export function newTitles(current, previous) {
  if (!previous) return null;
  const before = new Map(previous.employers.map((e) => [e.id, new Set(e.titles)]));
  const out = [];
  for (const e of current.employers) {
    const seen = before.get(e.id) || new Set();
    const fresh = e.titles.filter((t) => !seen.has(t));
    if (fresh.length) out.push({ ...e, titles: fresh });
  }
  return out.sort((a, b) => b.titles.length - a.titles.length || a.name.localeCompare(b.name));
}

// ---------- the email ----------

// HTML-escape, and encode every brace so "{{" / "{%" from careers sites can't act as template code anywhere.
export const esc = (s) =>
  String(s ?? '')
    .replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
    .replace(/\{/g, '&#123;')
    .replace(/\}/g, '&#125;');

// Employer descriptions are written as card blurbs, some without a final period.
const sentence = (s) => (/[.!?]$/.test(String(s ?? '').trim()) ? String(s).trim() : `${String(s ?? '').trim()}.`);
const link = (url, text) => `<a href="${esc(url)}">${esc(text)}</a>`;

function employerList(list) {
  return list
    .map((e) => {
      const shown = e.titles.slice(0, MAX_TITLES_PER_EMPLOYER).map((t) => `<li>${esc(t)}</li>`).join('');
      const more = e.titles.length > MAX_TITLES_PER_EMPLOYER ? `<li>…and ${e.titles.length - MAX_TITLES_PER_EMPLOYER} more on their careers site</li>` : '';
      return `<h3>${link(e.jobsUrl, e.name)} (${e.titles.length} new)</h3>\n<ul>${shown}${more}</ul>`;
    })
    .join('\n');
}

/**
 * New titles per job type, for the "New jobs by type" list: [{ id, name, n }], most first, then A–Z.
 * `jobTypes` is [{ id, name, ok }], where ok(title) is the site's own job-type matcher, so a title
 * counts here exactly when the type's page and the Openings menu would show it. A title can fit
 * more than one type. Types with nothing new are left out.
 */
export function newByType(fresh, jobTypes = []) {
  if (!fresh?.length || !jobTypes?.length) return [];
  const titles = fresh.flatMap((e) => e.titles);
  return jobTypes
    .map((t) => ({ id: t.id, name: t.name, n: titles.filter((title) => t.ok(title)).length }))
    .filter((t) => t.n > 0)
    .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}

/**
 * The Building at Hill projects for an issue: the plan's `building` ids when set, otherwise one
 * project in turn (by week number, so each week features a different one).
 */
export function pickProjects(projects, issue, sendDate) {
  if (!projects?.length) return [];
  if (Array.isArray(issue?.building)) return issue.building.map((id) => projects.find((p) => p.id === id)).filter(Boolean);
  const list = [...projects].sort((a, b) => a.id.localeCompare(b.id));
  const week = Math.floor(ymdToUtc(sendDate) / (7 * 864e5));
  return [list[week % list.length]];
}

function trainingFacts(t) {
  return [t.provider + (t.city ? `, ${t.city}` : ''), t.length, t.cost, t.credential].filter(Boolean).map(esc).join(' · ');
}

const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** The hiring report in a few lines: the counts, who posted the most, and the link. */
function renderReportSection(r, employers, root) {
  const name = (id) => employers.find((e) => e.id === id)?.name;
  const month = FULL_MONTHS[Number(r.month.slice(5)) - 1];
  const top = r.employers.filter((x) => x.new > 0 && name(x.id)).slice(0, 5);
  return [
    `<h2>Hill hiring report: ${month}</h2>`,
    `<p>We counted ${r.new} new openings near Hill from ${shortDate(r.from)} to ${shortDate(r.to)}, and ${r.open} were open on the last day. The employers that posted the most:</p>`,
    `<ul>${top.map((x) => `<li>${link(`${root}/employers/${x.id}/`, name(x.id))}: ${x.new} new</li>`).join('')}</ul>`,
    `<p>${link(`${root}/hiring-report/`, 'See the full report')}</p>`,
  ];
}

/**
 * Builds the Tuesday email. `issue` is this week's entry from the plan (or null: then only the
 * automatic sections are filled). `employers` and `training` are the site's data lists.
 * Returns { subject, preview, body, newCount, eventCount, warnings }.
 */
export function renderWeeklyEmail({ current, previous, issue = null, tips = {}, employers = [], training = [], projects = [], reports = [], jobTypes = [], sponsor = null, site, today, sendDate }) {
  const fresh = newTitles(current, previous);
  const horizon = new Date(ymdToUtc(today) + 31 * 864e5).toISOString().slice(0, 10);
  const events = (current.events || []).filter((e) => e.start.slice(0, 10) >= today && e.start.slice(0, 10) <= horizon);
  const newCount = fresh ? fresh.reduce((n, e) => n + e.titles.length, 0) : 0;
  const root = site.siteUrl.replace(/\/$/, '');
  const warnings = [];
  const parts = [];

  // 1. Lead story
  if (issue) {
    parts.push(`<h2>${esc(issue.headline)}</h2>`);
    parts.push(`<p>${esc(issue.lead)}</p>`);
  } else {
    warnings.push(`No issue in data/newsletter-plan.json for ${sendDate}: write a lead, and pick a spotlight, tip and training item by hand.`);
    parts.push(`<p>Here's what's new for job seekers around Hill AFB this week.</p>`);
  }

  // 1b. New on Work At Hill: the plan's optional siteNews items.
  if (Array.isArray(issue?.siteNews) && issue.siteNews.length) {
    parts.push(`<h2>New on Work At Hill</h2>`);
    parts.push(`<ul>${issue.siteNews.map((n) => `<li>${esc(n.text)} ${link(n.url, n.label)}</li>`).join('')}</ul>`);
  }

  // 1c. Hill hiring report: only a finished month, and only once the page it links to is live.
  if (issue?.hiringReport) {
    const r = reports.find((x) => x.month === issue.hiringReport);
    const why = !r ? 'has not been counted yet (scripts/hiring-report.mjs)'
      : !r.complete ? `only covers ${shortDate(r.from)} to ${shortDate(r.to)}; count it again now that the month is over`
      : hiringReportStatus(site) !== 'live' ? 'page is not live yet (data/site.json hiringReport.status)' : null;
    if (why) warnings.push(`Left out the hiring report: the ${issue.hiringReport} report ${why}.`);
    else parts.push(...renderReportSection(r, employers, root));
  }

  // 2a. New jobs by type: one link per kind of work, so each reader can jump to their own. The link
  // opens that type on the Openings page, which lists the newest first (not ?new=1: the site's
  // "new this week" counts by posted date, so it can differ from this list's count).
  const byType = newByType(fresh, jobTypes);
  if (byType.length) {
    parts.push(`<h2>New jobs by type</h2>`);
    parts.push(`<p>Tap your kind of work to see its openings on Work At Hill, newest first.</p>`);
    parts.push(`<ul>${byType.map((t) => `<li>${link(`${root}/openings/?type=${encodeURIComponent(t.id)}`, t.name)}: ${t.n} new</li>`).join('')}</ul>`);
  }

  // 2b. New openings, by employer
  parts.push(`<h2>New jobs near Hill this week</h2>`);
  if (!fresh) parts.push(`<p>Starting next week, this section lists the jobs posted since the last email. Until then, <a href="${root}/">browse every Hill employer</a>.</p>`);
  else if (!fresh.length) parts.push(`<p>No new postings were found this week. <a href="${root}/">Browse every Hill employer</a>.</p>`);
  else parts.push(employerList(fresh));

  // 3. Employer spotlight
  const employer = issue && employers.find((e) => e.id === issue.spotlight);
  if (issue && !employer) warnings.push(`Spotlight "${issue.spotlight}" was not found in employers.json.`);
  if (employer) {
    parts.push(`<h2>Employer spotlight: ${esc(employer.name)}</h2>`);
    parts.push(`<p>${esc(sentence(employer.description))}</p>`);
    parts.push(`<p>${link(employer.jobsUrl, 'View jobs')} · ${link(`${root}/employers/${employer.id}/`, 'More on Work At Hill')}</p>`);
  }

  // 4. Get-hired tip
  const tip = issue && tips[issue.tip];
  if (issue && !tip) warnings.push(`Tip "${issue.tip}" was not found in the plan.`);
  if (tip) {
    parts.push(`<h2>Get-hired tip: ${esc(tip.title)}</h2>`);
    parts.push(`<p>${esc(tip.body)}</p>`);
    parts.push(`<p>${tip.links.map((l) => link(l.url, l.label)).join(' · ')}</p>`);
  }

  // Sponsor: labeled and set off by rules, between the tip and the training pick (sponsorConflicts warns if they overlap).
  warnings.push(...sponsorConflicts(sponsor, issue));
  parts.push(...renderNewsletterSponsor(sponsor));

  // 5. Trades & training
  const course = issue && training.find((t) => t.id === issue.training);
  if (issue && !course) warnings.push(`Training "${issue.training}" was not found in training.json.`);
  if (course) {
    parts.push(`<h2>Trades &amp; training: ${esc(course.name)}</h2>`);
    parts.push(`<p>${trainingFacts(course)}</p>`);
    if (course.note) parts.push(`<p>${esc(course.note)}</p>`);
    parts.push(`<p>${link(course.url, 'Program details')} · ${link(`${root}/get-trained/`, 'More training near Hill')}</p>`);
  }

  // 6. Building at Hill: new construction that points to future jobs (no dollar figures: the issue is public).
  const featured = pickProjects(projects, issue, sendDate);
  if (issue?.building && featured.length !== issue.building.length) warnings.push(`A building id in the plan was not found in construction.json.`);
  if (featured.length) {
    parts.push(`<h2>Building at Hill${featured.length === 1 ? `: ${esc(featured[0].name)}` : ''}</h2>`);
    for (const p of featured) {
      if (featured.length > 1) parts.push(`<h3>${esc(p.name)}</h3>`);
      parts.push(`<p>${esc(p.what)}</p>`);
      parts.push(`<p><strong>What it means for jobs:</strong> ${esc(p.jobs)} <strong>When:</strong> ${esc(p.opens)}.</p>`);
      parts.push(`<p>${link(p.url, `Source: ${p.sourceLabel}`)} · ${link(`${root}/building/#b-${p.id}`, 'Every new project near Hill')}</p>`);
    }
  }

  // 7. Upcoming events
  parts.push(`<h2>Upcoming events</h2>`);
  parts.push(events.length
    ? `<ul>${events.map((e) => `<li><strong>${shortDate(e.start)}</strong>: ${link(e.url, e.title)}${e.city ? ` · ${esc(e.city.replace(/,\s*(UT|Utah)$/i, ''))}` : ''}${e.audience ? ` · <strong>${esc(e.audience)}</strong>` : ''}</li>`).join('')}</ul>`
    : `<p>No dated events in the next month. <a href="${root}/?tab=events">See the yearly job fairs to watch for</a>.</p>`);

  // Footer: beehiiv adds the unsubscribe link and the postal address from its publication settings.
  parts.push(`<hr>\n<p>Work At Hill is free for job seekers. Every employer is listed free, A–Z, and nobody pays to rank higher. Know someone looking for work at Hill? Forward this email.</p>\n<p><strong>Got hired?</strong> Stay on the list and pass along the jobs you hear about. If you work at Hill and would answer a question from a job seeker, reply and tell us what kind of work you do.</p>`);
  parts.push(`<p>Work At Hill is an independent directory and is not affiliated with or endorsed by the U.S. Air Force, the Department of Defense, or any listed employer. <a href="${root}/privacy/">Privacy</a></p>`);

  const [, m, d] = sendDate.split('-').map(Number);
  const subject = `Hill Jobs This Week (${MONTHS[m - 1]} ${d}): ${fresh ? `${newCount} New Job${newCount === 1 ? '' : 's'}` : 'New Jobs'} and ${events.length} Event${events.length === 1 ? '' : 's'}`;
  const preview = issue ? issue.headline : 'New jobs and job fairs around Hill AFB';
  return { subject, preview, body: parts.join('\n'), newCount, typeCount: byType.length, eventCount: events.length, warnings };
}

// ---------- the GitHub issue that carries the draft ----------

export const ISSUE_BODY_LIMIT = 60_000; // GitHub's limit is 65,536 characters

/** Markdown for the "Newsletter draft" issue: a send checklist, then the email (GitHub renders the HTML). */
export function renderDraftIssue({ email, sendDate, previewUrl }) {
  const checks = [
    `- [ ] In beehiiv: **Start writing** → post title: \`${email.subject}\``,
    `- [ ] Subtitle (preview text): \`${email.preview}\``,
    '- [ ] Copy everything under the line below and paste it into the post body',
    '- [ ] Click every job and event link; take out anything closed or past',
    '- [ ] Building at Hill: add the builder or dollar figure in beehiiv if you want them (they never go in GitHub)',
    `- [ ] Send a test to yourself, then schedule it for **${shortDate(sendDate)}, 6:00 a.m.** Mountain`,
  ];
  const warn = email.warnings.length ? `\n> [!WARNING]\n${email.warnings.map((w) => `> ${w}`).join('\n')}\n` : '';
  const head = `**Send date:** ${shortDate(sendDate)} · ${email.newCount} new job titles · ${email.eventCount} events\n${warn}\n${checks.join('\n')}\n${previewUrl ? `\nPlain HTML copy: the **email-preview** artifact on [this run](${previewUrl}).\n` : ''}\n---\n\n`;
  const room = ISSUE_BODY_LIMIT - head.length;
  const body = email.body.length > room
    ? `${email.body.slice(0, email.body.lastIndexOf('\n', room - 200))}\n\n**The draft was too long for one GitHub issue. Use the email-preview artifact for the full text.**`
    : email.body;
  return `${head}${body}\n`;
}
