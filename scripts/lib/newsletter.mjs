// The Tuesday email, sent through beehiiv. Node built-ins only.
// The site never stores emails: signup buttons open the beehiiv subscribe page, and beehiiv keeps the list.
// beehiiv's Free plan has no API for creating posts, so this module only builds the issue
// (from data/newsletter-plan.json plus this week's jobs and events) for a person to paste into beehiiv.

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
export function validatePlan(plan, employers, training) {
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

function trainingFacts(t) {
  return [t.provider + (t.city ? `, ${t.city}` : ''), t.length, t.cost, t.credential].filter(Boolean).map(esc).join(' · ');
}

/**
 * Builds the Tuesday email. `issue` is this week's entry from the plan (or null: then only the
 * automatic sections are filled). `employers` and `training` are the site's data lists.
 * Returns { subject, preview, body, newCount, eventCount, warnings }.
 */
export function renderWeeklyEmail({ current, previous, issue = null, tips = {}, employers = [], training = [], site, today, sendDate }) {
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

  // 2. New openings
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

  // 5. Trades & training
  const course = issue && training.find((t) => t.id === issue.training);
  if (issue && !course) warnings.push(`Training "${issue.training}" was not found in training.json.`);
  if (course) {
    parts.push(`<h2>Trades &amp; training: ${esc(course.name)}</h2>`);
    parts.push(`<p>${trainingFacts(course)}</p>`);
    if (course.note) parts.push(`<p>${esc(course.note)}</p>`);
    parts.push(`<p>${link(course.url, 'Program details')} · ${link(`${root}/get-trained/`, 'More training near Hill')}</p>`);
  }

  // 6. Upcoming events
  parts.push(`<h2>Upcoming events</h2>`);
  parts.push(events.length
    ? `<ul>${events.map((e) => `<li><strong>${shortDate(e.start)}</strong>: ${link(e.url, e.title)}${e.city ? ` · ${esc(e.city.replace(/,\s*(UT|Utah)$/i, ''))}` : ''}</li>`).join('')}</ul>`
    : `<p>No dated events in the next month. <a href="${root}/?tab=events">See the yearly job fairs to watch for</a>.</p>`);

  // Footer: beehiiv adds the unsubscribe link and the postal address from its publication settings.
  parts.push(`<hr>\n<p>Work At Hill is free for job seekers. Every employer is listed free, A–Z, and nobody pays to rank higher. Know someone looking for work at Hill? Forward this email.</p>`);
  parts.push(`<p>Work At Hill is an independent directory and is not affiliated with or endorsed by the U.S. Air Force, the Department of Defense, or any listed employer. <a href="${root}/privacy/">Privacy</a></p>`);

  const [, m, d] = sendDate.split('-').map(Number);
  const subject = `Hill jobs this week (${MONTHS[m - 1]} ${d}): ${fresh ? `${newCount} new job${newCount === 1 ? '' : 's'}` : 'new jobs'} and ${events.length} event${events.length === 1 ? '' : 's'}`;
  const preview = issue ? issue.headline : 'New jobs and job fairs around Hill AFB';
  return { subject, preview, body: parts.join('\n'), newCount, eventCount: events.length, warnings };
}

// ---------- the GitHub issue that carries the draft ----------

export const ISSUE_BODY_LIMIT = 60_000; // GitHub's limit is 65,536 characters

/**
 * Markdown for the "Newsletter draft" issue: a checklist, then the email (GitHub renders the HTML).
 * With `beehiiv` = { ok: true, editUrl, previewUrl } the draft is already in beehiiv, so the checklist is
 * an approval list and the email text is folded away. With { ok: false, error } or no beehiiv at all,
 * it is the copy-and-paste version (and the error is shown).
 */
export function renderDraftIssue({ email, sendDate, previewUrl, beehiiv = null }) {
  const when = `**${shortDate(sendDate)}, 6:00 a.m.** Mountain`;
  const inBeehiiv = beehiiv?.ok === true;
  const checks = inBeehiiv
    ? [
        `- [ ] Open the draft in beehiiv: [${beehiiv.editUrl}](${beehiiv.editUrl})${beehiiv.previewUrl ? ` · [preview](${beehiiv.previewUrl})` : ''}`,
        '- [ ] Click every job and event link; take out anything closed or past',
        '- [ ] Send a test to yourself and read it on your phone',
        `- [ ] Approve: schedule it for ${when}`,
      ]
    : [
        `- [ ] In beehiiv: **Start writing** → post title: \`${email.subject}\``,
        `- [ ] Subtitle (preview text): \`${email.preview}\``,
        '- [ ] Copy everything under the line below and paste it into the post body',
        '- [ ] Click every job and event link; take out anything closed or past',
        `- [ ] Send a test to yourself, then schedule it for ${when}`,
      ];
  const warnings = [...email.warnings];
  if (beehiiv && !beehiiv.ok) warnings.push(`The beehiiv draft was not created: ${beehiiv.error} Use the copy-and-paste steps below.`);
  const warn = warnings.length ? `\n> [!WARNING]\n${warnings.map((w) => `> ${w}`).join('\n')}\n` : '';
  const status = inBeehiiv ? '\n**The draft is already in beehiiv.** Nothing is sent until you schedule it.\n' : '';
  const head = `**Send date:** ${shortDate(sendDate)} · ${email.newCount} new job titles · ${email.eventCount} events\n${status}${warn}\n${checks.join('\n')}\n${previewUrl ? `\nPlain HTML copy: the **email-preview** artifact on [this run](${previewUrl}).\n` : ''}\n---\n\n`;
  const [open, close] = inBeehiiv ? ['<details><summary>Email content (same as the beehiiv draft)</summary>\n\n', '\n\n</details>'] : ['', ''];
  const room = ISSUE_BODY_LIMIT - head.length - open.length - close.length;
  const body = email.body.length > room
    ? `${email.body.slice(0, email.body.lastIndexOf('\n', room - 200))}\n\n**The draft was too long for one GitHub issue. Use the email-preview artifact for the full text.**`
    : email.body;
  return `${head}${open}${body}${close}\n`;
}
