// Builds a week of Instagram posts from the same data as the Tuesday email:
//   Tuesday noon: the new jobs since last week (from the job snapshots), or the employer
//                 spotlight when there's nothing to compare yet;
//   Friday noon:  one of the issue's features in turn: spotlight, tip, training pick, Building at Hill.
// Every word comes from the site's checked data (employers.json, the plan's tips, training.json,
// construction.json) or the employers' own job titles; nothing is made up. Rob approves by merging.
import { newTitles, nextTuesday, pickProjects } from './newsletter.mjs';

const MONTHS = ['Jan.', 'Feb.', 'March', 'April', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'];
const ROTATION = ['spotlight', 'tip', 'training', 'building'];
const TAGS = {
  'new-jobs': '#HillAFB #UtahJobs #FederalJobs #DefenseJobs #NowHiring',
  spotlight: '#HillAFB #UtahJobs #DavisCounty #NowHiring #DefenseJobs',
  tip: '#HillAFB #USAJOBS #FederalJobs #UtahJobs #JobSearchTips',
  training: '#HillAFB #OgdenUtah #UtahJobs #SkilledTrades #CareerTraining',
  building: '#HillAFB #BuildingAtHill #UtahConstruction #SkilledTrades #UtahJobs',
};
const MAX_CARD_LINE = 46;

const DAY = 864e5;
const utc = (ymd) => Date.parse(`${ymd}T00:00:00Z`);
export const addDays = (ymd, n) => new Date(utc(ymd) + n * DAY).toISOString().slice(0, 10);
const niceDate = (ymd) => { const [, m, d] = ymd.split('-').map(Number); return `${MONTHS[m - 1]} ${d}`; };
const sentence = (s) => { const t = String(s ?? '').trim(); return /[.!?]$/.test(t) ? t : `${t}.`; };
// Splits at a sentence end followed by a capital, so "U.S." and "e.g." inside a sentence stay put.
const sentences = (s) => String(s ?? '').trim().split(/(?<=[.!?]["”’)]?)\s+(?=["“A-Z0-9])/).map((x) => x.trim()).filter((x) => /[.!?]["”’)]?$/.test(x));
const siteLink = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/#.*$/, '').replace(/\/$/, '');

/**
 * Text from employers' careers sites goes into a public caption, so it is cleaned: no control
 * characters, no new hashtags or @mentions, one line, and a sane length.
 */
export function cleanTitle(s) {
  let t = String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/(^|\s)#+/g, '$1').replace(/(^|\s)@+/g, '$1');
  return t.length > 90 ? `${t.slice(0, 87).trimEnd()}…` : t;
}

const altFor = (card) => `${card.kicker} graphic: ${card.title}. ${card.lines.join('. ')}. workathill.com`.replace(/\.\./g, '.');
const caption = (paragraphs, tags) => `${paragraphs.filter(Boolean).join('\n\n')}\n\n${tags}`;

/** Up to `max` titles, one per employer in turn, so the list isn't all one company. */
function sampleTitles(fresh, max = 6) {
  const out = [];
  for (let round = 0; out.length < max; round++) {
    let added = false;
    for (const e of fresh) {
      if (out.length >= max) break;
      const t = e.titles[round];
      if (t) { out.push(`• ${cleanTitle(t)} (${e.name})`); added = true; }
    }
    if (!added) break;
  }
  return out;
}

export function newJobsPost({ fresh, sendDate }) {
  const count = fresh.reduce((n, e) => n + e.titles.length, 0);
  const top = fresh.slice(0, 6).map((e) => `${e.name} · ${e.titles.length}`);
  if (fresh.length > 6) top.push(`+ ${fresh.length - 6} more employer${fresh.length - 6 === 1 ? '' : 's'}`);
  const card = { kicker: 'New this week', title: `${count} new job${count === 1 ? '' : 's'} near Hill`, lines: top };
  return {
    kind: 'new-jobs',
    card,
    caption: caption([
      `${count} new job title${count === 1 ? '' : 's'} went up around Hill AFB in the week before our ${niceDate(sendDate)} email. ${count > 6 ? 'A few of them:' : 'Here they are:'}`,
      sampleTitles(fresh).join('\n'),
      'Federal postings can close within days, so check them soon. Every listing links straight to the employer\'s own site.',
      'Full list: workathill.com/openings (link in bio). New jobs land in your inbox every Tuesday.',
    ], TAGS['new-jobs']),
  };
}

export function spotlightPost({ employer }) {
  const roles = (employer.roles || []).slice(0, 6);
  const cardRoles = roles.filter((r) => r.length <= MAX_CARD_LINE).slice(0, 4);
  const card = { kicker: 'Employer spotlight', title: employer.name, lines: cardRoles.length ? cardRoles : ['Hiring at Hill AFB'] };
  return {
    kind: 'spotlight',
    card,
    caption: caption([
      `Employer spotlight: ${employer.name}`,
      sentence(employer.description),
      roles.length ? `Roles include:\n${roles.map((r) => `• ${r}`).join('\n')}` : '',
      `Their current openings, and where to apply: workathill.com/employers/${employer.id} (link in bio).`,
    ], TAGS.spotlight),
  };
}

export function tipPost({ tip, root }) {
  // Only the tip's opening sentence goes on the card; sentences picked from the middle read out of context.
  const first = sentences(tip.body)[0];
  const lines = first && first.length <= 90 ? [first, 'The full tip is in the caption'] : ['The full tip is in the caption'];
  const card = { kicker: 'Get-hired tip', title: tip.title, lines };
  let links = [...new Set((tip.links || []).filter((l) => l.url.startsWith(root)).map((l) => siteLink(l.url)))];
  if (links.length > 1) links = links.filter((l) => l.includes('/'));
  return {
    kind: 'tip',
    card,
    caption: caption([
      `Get-hired tip: ${tip.title}`,
      tip.body,
      links.length ? `More: ${links.join(' · ')} (link in bio).` : 'More get-hired help at workathill.com (link in bio).',
    ], TAGS.tip),
  };
}

export function trainingPost({ course }) {
  const facts = [course.provider + (course.city ? `, ${course.city}` : ''), course.length, course.cost, course.credential].filter(Boolean);
  const lines = facts.filter((f) => f.length <= MAX_CARD_LINE * 1.5).slice(0, 4);
  const card = { kicker: 'Training pick', title: course.name, lines: lines.length ? lines : [course.provider] };
  return {
    kind: 'training',
    card,
    caption: caption([
      `Training pick: ${course.name} (${course.provider}).`,
      facts.slice(1).map((f) => `• ${f}`).join('\n'),
      course.note || '',
      `Details on the provider's site. More training that leads to Hill jobs: workathill.com/get-trained (link in bio).`,
    ], TAGS.training),
  };
}

export function buildingPost({ project }) {
  const lines = [project.city, project.opens].filter(Boolean);
  const jobsFirst = sentences(project.jobs)[0];
  if (jobsFirst && jobsFirst.length <= 70) lines.push(jobsFirst.replace(/\.$/, ''));
  const card = { kicker: 'Building at Hill', title: project.name, lines };
  return {
    kind: 'building',
    card,
    caption: caption([
      `New buildings mean new jobs. Building at Hill: ${project.name}`,
      project.what,
      `What it means for jobs: ${project.jobs}`,
      project.opens ? `When: ${sentence(project.opens)}` : '',
      `Every new project near Hill: workathill.com/building (link in bio).`,
    ], TAGS.building),
  };
}

/**
 * The posts for the week of `sendDate` (a Tuesday). Returns { posts, notes }; posts are ready for
 * social/posts.json (images still to render). Skips the week when the queue already has a post in it.
 */
export function buildWeekPosts({ sendDate, issue, tips, employers, training, projects, current, previous, existing = [], root = 'https://workathill.com' }) {
  const notes = [];
  const weekEnd = addDays(sendDate, 6);
  const taken = existing.filter((p) => { const d = p.publishAt.slice(0, 10); return d >= sendDate && d <= weekEnd; });
  if (taken.length) return { posts: [], notes: [`The week of ${sendDate} already has ${taken.map((p) => p.id).join(', ')}; nothing added.`] };

  const employer = issue && employers.find((e) => e.id === issue.spotlight);
  const tip = issue && tips?.[issue.tip];
  const course = issue && training.find((t) => t.id === issue.training);
  const project = pickProjects(projects, issue, sendDate)[0];
  if (!issue) notes.push(`No plan entry for ${sendDate}: only the new-jobs post can be made.`);

  const makers = {
    spotlight: () => employer && spotlightPost({ employer }),
    tip: () => tip && tipPost({ tip, root }),
    training: () => course && trainingPost({ course }),
    building: () => project && buildingPost({ project }),
  };

  const fresh = newTitles(current, previous);
  let tuesday = fresh?.length ? newJobsPost({ fresh, sendDate }) : null;
  if (!tuesday) {
    notes.push(fresh ? 'No new job titles this week, so Tuesday is the employer spotlight.' : 'No earlier snapshot to compare, so Tuesday is the employer spotlight.');
    tuesday = makers.spotlight();
  }

  // Friday: the features in turn by week number, skipping whatever Tuesday already used or the plan lacks.
  const week = Math.floor(utc(sendDate) / (7 * DAY));
  let friday = null;
  for (let i = 0; i < ROTATION.length && !friday; i++) {
    const kind = ROTATION[(week + i) % ROTATION.length];
    if (kind !== tuesday?.kind) friday = makers[kind]();
  }

  const posts = [];
  const add = (post, date) => {
    if (!post) return;
    const slug = post.kind === 'spotlight' ? `spotlight-${employer.id}` : post.kind === 'training' ? `training-${course.id}` : post.kind === 'building' ? `building-${project.id}` : post.kind === 'tip' ? `tip-${issue.tip}` : 'new-jobs';
    posts.push({
      id: `${date}-${slug}`.slice(0, 60).replace(/-+$/, ''),
      publishAt: `${date}T12:00:00-07:00`,
      source: `Newsletter ${sendDate}: ${post.kind} (made by scripts/weekly-social.mjs)`,
      card: post.card,
      alt: altFor(post.card),
      caption: post.caption,
    });
  };
  add(tuesday, sendDate);
  add(friday, addDays(sendDate, 3));
  return { posts, notes };
}

export { nextTuesday };
