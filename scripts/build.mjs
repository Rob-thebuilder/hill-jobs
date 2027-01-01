// Validates data/employers.json, then renders one static page per base into dist/.
// Node built-ins only. Usage: node scripts/build.mjs [--check] [--no-counts] [--no-careers] [--out DIR]
//   --check      validate only (no network, no output)
//   --no-counts  skip the USAJOBS open-job counts and titles
//   --no-careers skip the contractor careers-site job titles
//   --no-events  skip reading public event calendars (curated events still show)
//   --snapshot F write this build's live job titles and events to F (for scripts/weekly-email.mjs)
//   --site F     use site settings from F instead of data/site.json (previews)
//   --out DIR    write the site somewhere other than dist/
// Env (from .env locally, Actions secrets in CI): USAJOBS_API_KEY, USAJOBS_EMAIL
import { readEmployerRecords, employerRecord } from './lib/employer-record.mjs';
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fetchUsajobs } from './lib/usajobs.mjs';
import { fetchCareers, useLastGood } from './lib/careers.mjs';
import { fetchEvents, upcoming, EVENT_TYPES } from './lib/events.mjs';
import { jobsByEmployer, applyHistory, isNew, NEW_DAYS, payLabel, payRange, payTop, typicalPay, HOURS_A_YEAR, mentionsClearance } from './lib/jobs.mjs';
import { addPostedPay } from './lib/pay.mjs';
import { mountainDate, apiParamsFromJobsUrl } from './lib/usajobs.mjs';
import { makeSnapshot } from './lib/snapshot.mjs';
import { newsletterReady, subscribeLink, validSubscribeUrl, validatePlan, hiringReportStatus } from './lib/newsletter.mjs';
import { validateHiringReport, LONG_OPEN_DAYS } from './lib/hiring-report.mjs';
import { advertiseStatus, validateAdvertise, validateSponsors, pickSponsor, renderSponsorSlot } from './lib/sponsors.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BUDGET_BYTES = 100 * 1024;
const Search = createRequire(import.meta.url)('../assets/search.js');

// The single slug → label map. The schema enums must match these keys.
export const LABELS = {
  types: {
    prime: 'Prime Contractor',
    subcontractor: 'Subcontractor / Supplier',
    federal: 'Federal Civilian',
    services: 'Services / Support',
  },
  categories: {
    'trades-maintenance': 'Trades & Maintenance',
    engineering: 'Engineering',
    'software-it': 'Software & IT',
    'logistics-supply': 'Logistics & Supply',
    'admin-business': 'Admin & Business',
    'internships-entry': 'Internships & Entry-Level',
    'base-services': 'Base Services',
  },
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const readJson = async (rel) => JSON.parse(await readFile(path.join(ROOT, rel), 'utf8'));

// ---------- validation ----------

// Small JSON Schema validator: covers only the keywords employers.schema.json uses.
function validate(schema, value, at, errors) {
  const types = schema.type ? [].concat(schema.type) : null;
  if (types) {
    const actual = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
    const ok = types.some((t) => t === actual || (t === 'integer' && Number.isInteger(value)));
    if (!ok) return errors.push(`${at}: expected ${types.join(' or ')}, got ${actual}`);
  }
  if (value === null) return;
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${at}: "${value}" is not one of ${schema.enum.join(', ')}`);
  }
  if (typeof value === 'string') {
    if (schema.minLength != null && value.length < schema.minLength) errors.push(`${at}: shorter than ${schema.minLength} chars`);
    if (schema.maxLength != null && value.length > schema.maxLength) errors.push(`${at}: ${value.length} chars, max ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) errors.push(`${at}: "${value}" does not match ${schema.pattern}`);
  }
  if (Array.isArray(value)) {
    if (schema.minItems != null && value.length < schema.minItems) errors.push(`${at}: needs at least ${schema.minItems} items`);
    if (schema.maxItems != null && value.length > schema.maxItems) errors.push(`${at}: at most ${schema.maxItems} items, has ${value.length}`);
    if (schema.uniqueItems && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) errors.push(`${at}: items must be unique`);
    if (schema.items) value.forEach((v, i) => validate(schema.items, v, `${at}[${i}]`, errors));
  } else if (typeof value === 'object') {
    const props = schema.properties || {};
    for (const key of schema.required || []) if (!(key in value)) errors.push(`${at}: missing "${key}"`);
    if (schema.minProperties != null && Object.keys(value).length < schema.minProperties) errors.push(`${at}: needs at least ${schema.minProperties} entries`);
    for (const [key, v] of Object.entries(value)) {
      if (props[key]) validate(props[key], v, `${at}.${key}`, errors);
      else if (schema.additionalProperties === false) errors.push(`${at}: unknown field "${key}"`);
      else if (typeof schema.additionalProperties === 'object') validate(schema.additionalProperties, v, `${at}.${key}`, errors);
    }
  }
}

function sameKeys(a, b) {
  return a.length === b.length && [...a].sort().join() === [...b].sort().join();
}

export function validateData(data, schema) {
  const errors = [];
  validate(schema, data, 'data', errors);
  // Name schema errors by employer id rather than array index where possible.
  const named = errors.map((e) =>
    e.replace(/^data\.employers\[(\d+)\]/, (m, i) => `employer "${data.employers?.[i]?.id ?? i}"`),
  );

  const seen = new Set();
  for (const e of data.employers || []) {
    if (seen.has(e.id)) named.push(`employer "${e.id}": duplicate id`);
    seen.add(e.id);
    if (data.bases && !(e.base in data.bases)) named.push(`employer "${e.id}": unknown base "${e.base}"`);
    if (e.vetOwned && e.type === 'federal') named.push(`employer "${e.id}": vetOwned is for SBA-certified companies, not federal employers`);
    if (e.page) {
      for (const id of e.page.related?.ids || []) if (id === e.id || !data.employers.some((o) => o.id === id)) named.push(`employer "${e.id}": page.related has an unknown employer "${id}"`);
      if (MONEY.test(JSON.stringify(e.page))) named.push(`employer "${e.id}": page has a dollar figure; pay and contract values never go there`);
    }
  }

  const emp = schema.properties.employers.items.properties;
  if (!sameKeys(emp.type.enum, Object.keys(LABELS.types))) named.push('schema type enum and LABELS.types differ');
  if (!sameKeys(emp.categories.items.enum, Object.keys(LABELS.categories))) named.push('schema category enum and LABELS.categories differ');
  return named;
}

// ---------- rendering ----------

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const NEW_TAB = '<span class="sr-only"> (opens in new tab)</span>';

function formUrl(form, requestType, company) {
  if (!form) return null;
  const u = new URL(form.formUrl);
  u.searchParams.set('usp', 'pp_url');
  u.searchParams.set(form.requestTypeEntry, requestType);
  if (company) u.searchParams.set(form.companyEntry, company);
  return u.toString();
}

/**
 * Where "Suggest a change" and "Recruiter? Add or update your company" point. With the
 * Web3Forms key set, they open the listing form on the About page (same tab), with the request
 * type and company filled in by about.html's script. Otherwise the optional Google Form.
 */
export function listingLink(site, prefix, topic, company) {
  if (contactReady(site)) {
    const q = new URLSearchParams({ topic });
    if (company) q.set('company', company);
    return { href: `${prefix}about/?${q}#update`, newTab: false };
  }
  const url = formUrl(site?.form, topic === 'add' ? site?.form?.addValue : site?.form?.fixValue, company);
  return url ? { href: url, newTab: true } : null;
}

function verifiedLabel(ym) {
  const [y, m] = ym.split('-');
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

/** One "Checked …" line for a whole section instead of one per card: "Checked Nov 2026" or "Checked Nov–Dec 2026". */
export function checkedLine(list) {
  const months = [...new Set(list.map((x) => x.verified).filter(Boolean))].sort();
  if (!months.length) return '';
  const [a, b] = [months[0], months.at(-1)];
  const [ay, am] = a.split('-');
  const [by, bm] = b.split('-');
  const range = a === b ? verifiedLabel(a)
    : ay === by ? `${MONTHS[Number(am) - 1]}–${MONTHS[Number(bm) - 1]} ${by}`
      : `${verifiedLabel(a)} – ${verifiedLabel(b)}`;
  return `<p class="section-checked">Checked ${range}</p>`;
}

function dateLabel(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** "23 open jobs · checked Nov 6, 2026", or '' when there's no count for this employer. */
export function openJobsLine(id, jobCounts) {
  const n = jobCounts?.counts?.[id];
  if (!Number.isInteger(n)) return '';
  const what = n === 0 ? 'No open jobs right now' : `<strong>${n}</strong> open job${n === 1 ? '' : 's'}`;
  return `<p class="open-jobs">${what} <span class="checked">· checked <time datetime="${esc(jobCounts.checkedAt)}">${dateLabel(jobCounts.checkedAt)}</time></span></p>\n`;
}

/** "Dec 4–24, 2026", "Nov 28 – Dec 5, 2026" or "Dec 28, 2026 – Jan 5, 2027". */
export function dayRangeLabel(a, b) {
  if (a === b) return dateLabel(a);
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  if (ay !== by) return `${dateLabel(a)} – ${dateLabel(b)}`;
  if (am !== bm) return `${MONTHS[am - 1]} ${ad} – ${MONTHS[bm - 1]} ${bd}, ${by}`;
  return `${MONTHS[am - 1]} ${ad}–${bd}, ${by}`;
}

/**
 * The employer page's "Hiring record" line (SPEC §4b-3): different Hill-area job titles the daily
 * hiring record saw from this employer over the last 90 days, counting only days its site was read.
 * '' when the employer isn't in the record or was read on too few days (lib/employer-record.mjs).
 */
export function recordLine(e, rec) {
  if (!rec) return '';
  const where = e.type === 'federal' ? 'on USAJOBS' : 'on their careers site';
  const what = rec.titles === 0 ? 'no Hill-area openings' : `<strong>${rec.titles}</strong> different Hill-area job title${rec.titles === 1 ? '' : 's'}`;
  const checked = rec.readDays < rec.days ? ` Checked on ${rec.readDays} of those ${rec.days} days.` : '';
  return `    <p class="emp-fine emp-record">Hiring record: ${what} ${where}, ${esc(dayRangeLabel(rec.from, rec.to))}.${checked}</p>\n`;
}

/** "On base at Hill AFB · Offices in Roy and Clearfield", from the employer's worksite, or ''. */
export function worksiteText(w) {
  if (!w) return '';
  const list = (a) => (a.length < 2 ? a[0] : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  return [
    w.onBase ? 'On base at Hill AFB' : '',
    w.falconHill ? 'Falcon Hill research park' : '',
    w.offBase?.length ? `${w.offBase.length === 1 ? 'Office' : 'Offices'} in ${list(w.offBase)}` : '',
  ].filter(Boolean).join(' · ');
}

/** The card's place line: worksiteText(), or '' when the employer is only on base. */
export function cardWhereText(w) {
  return w && (w.falconHill || w.offBase?.length) ? worksiteText(w) : '';
}

/* ---- Title Case (Rob's rule, Dec 2026): buttons, page and section titles, menu items, breadcrumbs,
   footer links and list titles. Following Rob's examples ("Leaving The Military, or a Veteran",
   "Who's Hiring At Hill AFB, and Where to Apply"), only a, an, and, but, or, nor, to, of and vs stay
   lowercase, unless first, last or after a colon; "The", "At", "For", "In" are capitalized.
   Acronyms, mixed-case brands (iCIMS, beehiiv), proper names with a set spelling (Latter-day), web addresses and numbers are left as written. ---- */
const SMALL_WORDS = new Set(['a', 'an', 'and', 'but', 'or', 'nor', 'to', 'of', 'vs']);
const KEEP_WORDS = new Set(['beehiiv', 'icims', 'ebay', 'e.g.', 'i.e.', 'latter-day']);

function titleWord(w, force) {
  const lower = w.toLowerCase();
  const core = lower.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
  if (!/[a-z]/i.test(w) || /^\W*\d/.test(w) || KEEP_WORDS.has(core) || KEEP_WORDS.has(lower) || /[@/]|\.[a-z]{2,}/i.test(w.replace(/[.,;:!?)]+$/, ''))) return w;
  const first = w.search(/[a-z]/i);
  // Leave words that are already mixed case past their first letter (iPhone, McDonald's, LaunchPad).
  if (/[A-Z]/.test(w.slice(first + 1)) && /[a-z]/.test(w.slice(first + 1))) return w;
  if (!force && SMALL_WORDS.has(core) && !/[A-Z]{2}/.test(w)) return w.toLowerCase();
  // Capitalize the first letter, and each part after a hyphen ("Entry-Level", "Off-Base"); "F-35" is unchanged.
  return w.slice(0, first) + w.charAt(first).toUpperCase() + w.slice(first + 1).replace(/([-–])([a-z])(?=[a-z])/g, (m, d, c) => `${d}${c.toUpperCase()}`);
}

/** Title Case for plain text: "send this page to a friend" -> "Send This Page to a Friend". */
export function titleCase(s) {
  return titleCaseParts([String(s)])[0];
}

/** Title Case across text pieces that belong together (the text between a heading's inner tags). */
function titleCaseParts(parts) {
  const toks = parts.map((p) => p.split(/(\s+)/));
  const words = [];
  toks.forEach((t, pi) => t.forEach((w, wi) => { if (w.trim() && /[a-z]/i.test(w)) words.push([pi, wi]); }));
  words.forEach(([pi, wi], k) => {
    const prev = k > 0 ? toks[words[k - 1][0]][words[k - 1][1]] : '';
    const force = k === 0 || k === words.length - 1 || /[:—–?]$/.test(prev);
    toks[pi][wi] = titleWord(toks[pi][wi], force);
  });
  // HTML entities stay lowercase ("&amp;", not "&Amp;").
  return toks.map((t) => t.join('').replace(/&[a-z]+;|&#x?[0-9a-f]+;/gi, (e) => e.toLowerCase()));
}

/** Title Case the text of one element's inner HTML, leaving tags, scripts and SVG untouched.
 *  A title doesn't end with a period ("Where to Apply", not "Where to Apply."), unless the last
 *  word is an abbreviation ("Inc.", "U.S."). */
function titleCaseInner(inner) {
  const pieces = inner.split(/(<svg[\s\S]*?<\/svg>|<[^>]+>)/);
  // Screen-reader-only text (" at Boeing", " (opens in new tab)") is left as written.
  let hidden = false;
  const textIdx = [];
  pieces.forEach((p, i) => {
    if (i % 2) { if (/^<span\b[^>]*class="sr-only"/.test(p)) hidden = true; else if (hidden && p === '</span>') hidden = false; return; }
    if (!hidden) textIdx.push(i);
  });
  const fixed = titleCaseParts(textIdx.map((i) => pieces[i]));
  textIdx.forEach((i, k) => { pieces[i] = fixed[k]; });
  const lastText = [...textIdx].reverse().find((i) => pieces[i].trim());
  if (lastText !== undefined) pieces[lastText] = pieces[lastText].replace(/(\s|^)([A-Za-z][a-z]{2,}[a-z0-9)]*)\.(\s*)$/, '$1$2$3');
  return pieces.join('');
}

// Title-like lines that aren't headings: signup and empty-state titles, menu heads, labels.
const TITLE_CLASSES = ['emp-glance-h', 'nu-title', 'empty-title', 'menu-head', 'path-title', 'way-name', 'emp-browse-label', 'job-tags-label', 'jt-label', 'page-hits-title', 'signup-card-head', 'foot-h', 'group-title', 'peek-label', 'recruiter', 'contact-toggle-text', 'bb-title'];

/**
 * Title Case for a finished page: headings (h1–h4), the Start Here and Browse menus, breadcrumbs,
 * footer links, the Start pages' step titles and "Other starting points", and small tags (ul.tags). Running text, job titles
 * on the Openings page and links inside sentences are left as written.
 */
export function titleCaseHtml(html) {
  const each = (re) => { html = html.replace(re, (m, open, inner, close) => open + titleCaseInner(inner) + close); };
  const inBlock = (blockRe, itemRe) => { html = html.replace(blockRe, (block) => block.replace(itemRe, (m, open, inner, close) => open + titleCaseInner(inner) + close)); };
  each(/(<h[1-4]\b[^>]*>)([\s\S]*?)(<\/h[1-4]>)/g);
  html = html.replace(new RegExp(`(<(p|span|div|strong|a)\\b[^>]*class="(?:[^"]* )?(?:${TITLE_CLASSES.join('|')})(?: [^"]*)?"[^>]*>)([\\s\\S]*?)(</\\2>)`, 'g'), (m, open, tag, inner, close) => open + titleCaseInner(inner) + close);
  inBlock(/<nav class="crumbs"[\s\S]*?<\/nav>/g, /(<(?:a|span)\b[^>]*>)([^<]*)(<\/(?:a|span)>)/g);
  inBlock(/<ul class="menu-list">[\s\S]*?<\/ul>/g, /(<a\b[^>]*>)([\s\S]*?)(<\/a>)/g);
  inBlock(/<nav class="foot-nav"[\s\S]*?<\/nav>/g, /(<(?:a|p)\b[^>]*>)([^<]*)(<)/g);
  inBlock(/<ul class="start-other">[\s\S]*?<\/ul>/g, /(<a\b[^>]*>)([\s\S]*?)(<\/a>)/g);
  inBlock(/<ol class="start-list">[\s\S]*?<\/ol>/g, /(<li><a\b[^>]*>)([\s\S]*?)(<\/a>)/g);
  inBlock(/<ul class="tags\b[^"]*"[^>]*>[\s\S]*?<\/ul>/g, /(<li>)([\s\S]*?)(<\/li>)/g);
  return html;
}

// SBA veteran certifications (VetCert), from SBA's own search. Evidence in data/VETERAN-OWNED-REVIEW.md.
export const VET_CERTS = { SDVOSB: 'Service-disabled veteran-owned', VOSB: 'Veteran-owned' };

/**
 * Takes the veteran-owned label off any employer whose SBA certificate end date ("until") has passed,
 * so the site never shows an expired one. Returns the ids taken off; the build warns about them.
 */
export function dropExpiredVetCerts(employers, today) {
  const gone = [];
  for (const e of employers) {
    if (e.vetOwned && e.vetOwned.until < today) { gone.push(e.id); delete e.vetOwned; }
  }
  return gone;
}

function renderCard(e, site, jobCounts, h = 'h2', prefix = './') {
  const typeLabel = LABELS.types[e.type];
  // No category pills on the card: the Category filter does that job, and the employer's own page lists them.
  const suggest = listingLink(site, prefix, 'fix', e.name);
  // Most Hill employers work on base, so a card names the place only when there's more to it: an office
  // in town or Falcon Hill. On-base-only cards skip the line; the employer page still says "On base".
  const where = cardWhereText(e.worksite);
  return `<li><article class="card" data-type="${esc(e.type)}" data-cats="${esc(e.categories.join(' '))}" data-id="${esc(e.id)}"${e.worksite?.offBase?.length ? ' data-off="1"' : ''}${e.vetOwned ? ' data-vet="1"' : ''} aria-labelledby="e-${esc(e.id)}">
<div class="card-top"><span class="badge badge-${esc(e.type)}">${esc(typeLabel)}</span>${e.vetOwned ? '<span class="vet-tag">Veteran-Owned</span>' : ''}</div>
<${h} id="e-${esc(e.id)}"><a class="card-name" href="${prefix}employers/${esc(e.id)}/">${esc(e.name)}</a></${h}>
<p class="desc">${esc(e.description)}</p>
${where ? `<p class="where"><span class="sr-only">Where they work: </span>${esc(where)}</p>\n` : ''}<p class="why" hidden></p>
<div class="card-actions">
${boardNoticeLine(e)}${openJobsLine(e.id, jobCounts)}<a class="btn-jobs btn-quiet" href="${esc(e.jobsUrl)}" target="_blank" rel="noopener" data-employer="${esc(e.id)}">View Jobs<span class="sr-only"> at ${esc(e.name)}</span>${NEW_TAB}</a>
<details class="card-more"><summary class="card-more-btn">More<span class="sr-only"> about ${esc(e.name)}</span>${CHEVRON}</summary>
<div class="card-more-panel"><ul class="card-more-list">
<li><a href="${prefix}employers/${esc(e.id)}/">About this employer</a></li>
${e.secondaryUrl ? `<li><a class="link-secondary" href="${esc(e.secondaryUrl)}" target="_blank" rel="noopener" data-employer="${esc(e.id)}" data-link="secondary">${e.type === 'federal' ? 'Agency hiring page' : 'More openings'}<span class="sr-only"> for ${esc(e.name)}</span>${NEW_TAB}</a></li>\n` : ''}${suggest ? `<li><a href="${esc(suggest.href)}"${suggest.newTab ? ' target="_blank" rel="noopener"' : ''}>Suggest a change<span class="sr-only"> for ${esc(e.name)}</span>${suggest.newTab ? NEW_TAB : ''}</a></li>\n` : ''}</ul>
<p class="meta">Jobs link checked ${verifiedLabel(e.verified)}</p></div>
</details>
</div>
</article></li>`;
}

function renderChips(employers) {
  const usedTypes = Object.keys(LABELS.types).filter((t) => employers.some((e) => e.type === t));
  const usedCats = Object.keys(LABELS.categories).filter((c) => employers.some((e) => e.categories.includes(c)));
  const typeChips = [`<button type="button" class="chip" data-type="" aria-pressed="true">All</button>`]
    .concat(usedTypes.map((t) => `<button type="button" class="chip" data-type="${t}" aria-pressed="false">${esc(titleCase(LABELS.types[t]))}</button>`))
    .join('');
  const catChips = usedCats
    .map((c) => `<button type="button" class="chip" data-cat="${c}" aria-pressed="false">${esc(titleCase(LABELS.categories[c]))}</button>`)
    .join('');
  // Only employers whose sources name an office in town; it doesn't promise no base visits.
  const whereChip = employers.some((e) => e.worksite?.offBase?.length)
    ? `<details class="menu filter-menu" id="where-menu"><summary class="fm-btn"><span class="fm-label">Where:</span> <span class="fm-value" id="where-value">Anywhere</span>${CHEVRON}</summary><div class="menu-panel"><div class="fm-list" role="group" aria-label="Where"><button type="button" class="chip" data-where="" aria-pressed="true">Anywhere</button><button type="button" class="chip" data-where="off" aria-pressed="false">Has an Off-Base Office</button></div></div></details>`
    : '';
  // One on/off button, not another menu: the filter row stays short.
  const vetChip = employers.some((e) => e.vetOwned)
    ? `<button type="button" class="fm-btn fm-toggle" data-vet aria-pressed="false">Veteran-Owned</button>`
    : '';
  return { typeChips, catChips, whereChip, vetChip };
}

const countText = (n) => `${n} employer${n === 1 ? '' : 's'}`;

function fill(template, values) {
  return template.replace(/\{\{(\w+)\}\}/g, (m, key) => {
    if (!(key in values)) throw new Error(`template placeholder {{${key}}} has no value`);
    return values[key];
  });
}

/** Checks synonyms.json "categories" and "types": known ids, each with lowercase text terms. */
export function validateCategoryTerms(synonyms) {
  const errors = [];
  for (const [key, known, what] of [['categories', LABELS.categories, 'category'], ['types', LABELS.types, 'type']]) {
    const map = synonyms?.[key];
    if (map === undefined) continue;
    if (!map || typeof map !== 'object' || Array.isArray(map)) { errors.push(`"${key}" must be an object`); continue; }
    for (const [c, terms] of Object.entries(map)) {
      if (!(c in known)) errors.push(`${key}: unknown ${what} "${c}"`);
      if (!Array.isArray(terms) || !terms.length) { errors.push(`${key}.${c} must be a non-empty array`); continue; }
      for (const t of terms) {
        if (typeof t !== 'string' || !Search.normalize(t)) errors.push(`${key}.${c}: empty or non-text term`);
        else if (t !== t.toLowerCase()) errors.push(`${key}.${c}: "${t}" must be lowercase`);
      }
    }
  }
  return errors;
}

/**
 * search-pages.json: the site pages that search can find. Internal pages carry a path relative to the
 * site root ("job-fairs/#ev-x", "?tab=resume"); outside pages carry their url. search.js resolvePages()
 * turns paths into links for the page that loaded the file.
 */
export function searchPagesData(pages) {
  return JSON.stringify({
    pages: (pages || []).map((p) => ({
      id: p.id,
      kind: p.kind,
      title: p.title,
      context: p.context || '',
      keywords: p.keywords,
      text: p.text || '',
      ...(p.url ? { url: p.url } : { path: p.path }),
      ...(p.last ? { last: true } : {}),
    })),
  });
}

/**
 * JSON for the page's search: synonyms plus each employer's searchable text. Safe inside <script>.
 * The site pages (guides, events, training…) are not inlined: they live in search-pages.json, which the
 * page loads the first time someone uses the search box (pagesUrl), to keep the home page light.
 */
export function searchData(employers, synonyms, jobCounts, careerTitles = null, pagesUrl = '') {
  const data = {
    synonyms: {
      groups: synonyms?.groups || [],
      // Plain words for a whole category ("entry level", "no experience"), with the label shown on a match.
      categories: Object.fromEntries(Object.entries(synonyms?.categories || {}).map(([c, terms]) => [c, { label: LABELS.categories[c], terms }])),
      // Plain words for a whole employer type ("contractor", "federal"), with the type's label shown on a match.
      types: Object.fromEntries(Object.entries(synonyms?.types || {}).map(([t, terms]) => [t, { label: LABELS.types[t], terms }])),
    },
    employers: employers.map((e) => ({
      id: e.id,
      type: e.type,
      categories: e.categories || [],
      // Short names people type ("LM") match like the name, but are never shown.
      name: e.aliases?.length ? `${e.name} ${e.aliases.join(' ')}` : e.name,
      description: e.description,
      roles: e.roles || [],
      titles: jobCounts?.titles?.[e.id] || careerTitles?.[e.id] || [],
    })),
  };
  if (pagesUrl) data.pagesUrl = pagesUrl;
  return JSON.stringify(data).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}


// ---------- Contractors and Employers page (/employers/) ----------

/** Plural headings for the directory's groups, in LABELS.types order. */
export const GROUP_TITLES = {
  prime: 'Prime contractors',
  subcontractor: 'Subcontractors & suppliers',
  federal: 'Federal civilian employers',
  services: 'Services & support',
};

// ---------- Aerospace employers near Hill, off base (data/nearby.json) ----------
// Plants in Davis and Weber counties that make or repair aerospace parts, test equipment or airport equipment but don't staff Hill itself
// (SPEC 4b-2a). Kept apart from the directory: no cards, no job counts, not in search.

const NOTICE_KEYS = ['id', 'text', 'linkText', 'employers', 'sourceUrl', 'checked', 'until'];

/** Checks data/notices.json: each notice covers known employers, cites an https page and ends on a set date. */
export function validateNotices(file, employers = []) {
  const errors = [];
  if (!Array.isArray(file?.notices)) return ['"notices" must be a list'];
  const ids = new Set(employers.map((e) => e.id));
  const seen = new Set();
  const day = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  for (const n of file.notices) {
    const at = `notice "${n?.id}"`;
    for (const k of NOTICE_KEYS) if (!(k in (n || {}))) errors.push(`${at}: missing "${k}"`);
    for (const k of Object.keys(n || {})) if (!NOTICE_KEYS.includes(k)) errors.push(`${at}: unknown field "${k}"`);
    if (seen.has(n?.id)) errors.push(`${at}: duplicate id`);
    seen.add(n?.id);
    if (!isText(n?.text, 200)) errors.push(`${at}: text must be 1–200 characters`);
    if (!isText(n?.linkText, 40)) errors.push(`${at}: linkText must be 1–40 characters`);
    if (!isHttps(n?.sourceUrl)) errors.push(`${at}: sourceUrl must be https`);
    if (!day.test(n?.checked || '') || !day.test(n?.until || '')) errors.push(`${at}: checked and until must be YYYY-MM-DD`);
    else if (n.until < n.checked) errors.push(`${at}: until is before checked`);
    if (!Array.isArray(n?.employers) || !n.employers.length) errors.push(`${at}: employers must be a non-empty list`);
    else for (const id of n.employers) if (!ids.has(id)) errors.push(`${at}: unknown employer "${id}"`);
  }
  return errors;
}

/** The notice to show per employer id today (the first one that still applies), or an empty map. */
export function activeNotices(file, today) {
  const out = new Map();
  for (const n of file?.notices || []) {
    if (!today || n.until < today || n.checked > today) continue;
    for (const id of n.employers) if (!out.has(id)) out.set(id, n);
  }
  return out;
}

/** The line shown above an employer's View Jobs button while its board is down (empty when none). */
export function boardNoticeLine(e) {
  const n = e?.boardNotice;
  if (!n) return '';
  return `<p class="board-notice" role="note">${esc(n.text)} <a href="${esc(n.sourceUrl)}" target="_blank" rel="noopener">${esc(n.linkText)}${NEW_TAB}</a></p>\n`;
}

const NEARBY_KEYS = ['id', 'name', 'city', 'what', 'url', 'verified', 'sourceUrl'];

/** Checks data/nearby.json. `employers` catches a company that is already in the main directory. */
export function validateNearby(file, employers = []) {
  const errors = [];
  if (!Array.isArray(file?.employers)) return ['"employers" must be a list'];
  const listed = new Set(employers.map((e) => e.id));
  const seen = new Set();
  for (const n of file.employers) {
    const at = `nearby "${n?.id}"`;
    for (const k of NEARBY_KEYS) if (!(k in (n || {}))) errors.push(`${at}: missing "${k}"`);
    for (const k of Object.keys(n || {})) if (!NEARBY_KEYS.includes(k)) errors.push(`${at}: unknown field "${k}"`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(n?.id || '') || seen.has(n?.id)) errors.push(`${at}: missing, bad or duplicate id`);
    seen.add(n?.id);
    if (listed.has(n?.id)) errors.push(`${at}: already in employers.json; list it in one place only`);
    if (!isText(n?.name, 80) || !isText(n?.city, 40)) errors.push(`${at}: name (≤80) and city (≤40) are required`);
    if (!isText(n?.what, 160)) errors.push(`${at}: "what" must be 1–160 characters`);
    if (!isHttps(n?.url) || !isHttps(n?.sourceUrl)) errors.push(`${at}: url and sourceUrl must be https`);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(n?.verified || '')) errors.push(`${at}: verified must be YYYY-MM`);
  }
  return errors;
}

/** The "Aerospace employers near Hill (off base)" section at the bottom of /employers/. Empty list → nothing. */
export function renderNearby(list) {
  if (!list?.length) return '';
  const items = [...list]
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }))
    .map((n) => `        <li class="nearby-item"><a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.name)}${NEW_TAB}</a> <span class="nearby-city">${esc(n.city)}</span><br><span class="nearby-what">${esc(n.what)}</span></li>`)
    .join('\n');
  return `    <section class="dir-nearby" id="nearby" aria-labelledby="g-nearby">
      <h2 class="group-title" id="g-nearby">Aerospace employers near Hill (off base) <span class="group-n">${list.length}</span></h2>
      <p class="note">These companies build or repair aircraft parts, test equipment or airport equipment in Davis and Weber counties. Their jobs are at their own plants, not on Hill AFB, so they're listed here instead of in the directory above. Links go to each company's own site unless the line says otherwise.</p>
      <ul class="nearby-list">
${items}
      </ul>
      ${checkedLine(list)}
    </section>`;
}

/** All employers for a base on one page, grouped by type, A–Z within each group. Built at deploy time. */
export function renderDirectory(baseId, base, allEmployers, site, template, jobCounts = null, synonyms = null, careerTitles = null, pagesFile = '', nearby = null) {
  const employers = allEmployers
    .filter((e) => e.base === baseId)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }));
  const root = site.siteUrl.replace(/\/$/, '');
  const label = `${base.name}, ${STATE_NAMES[base.state] || base.state}`;
  const groups = Object.keys(LABELS.types)
    .map((t) => [t, employers.filter((e) => e.type === t)])
    .filter(([, list]) => list.length)
    // Each type is a closed bar with its count; searching or picking a type opens the groups with matches.
    .map(([t, list]) => `    <section class="dir-group" id="type-${t}" aria-labelledby="g-${t}">
      <details class="guide-sec dir-sec">
      <summary class="guide-bar"><h2 class="group-title" id="g-${t}">${esc(GROUP_TITLES[t])} <span class="group-n">${list.length}</span></h2>${CHEVRON}</summary>
      <div class="guide-body">
      <ul class="grid">
${list.map((e) => renderCard(e, site, jobCounts, 'h3', '../')).join('\n')}
      </ul>
      </div>
      </details>
    </section>`)
    .join('\n');
  return fill(template, {
    nudge: renderNudge(site, '../'),
    chevron: CHEVRON,
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    baseLabel: esc(label),
    baseName: esc(base.name),
    canonical: esc(`${root}/employers/`),
    ogImage: esc(`${root}/assets/og.png`),
    description: esc(`All ${employers.length} contractors and employers at and near ${label}, grouped by type: prime contractors, federal agencies, suppliers and base services, with direct links to each careers page.`),
    count: countText(employers.length),
    typeChips: renderChips(employers).typeChips,
    groups,
    nearby: renderNearby(nearby),
    searchData: searchData(employers, synonyms, jobCounts, careerTitles, pagesFile ? `../${pagesFile}` : ''),
  });
}

// ---------- One page per employer (/employers/<id>/) ----------

/** The employer page's path, e.g. /employers/boeing/. */
export const employerPath = (e) => `/employers/${e.id}/`;

/** Cuts text at a word boundary so meta descriptions stay under the length search engines show. */
function clip(s, max) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), 40)).replace(/[\s,;:–-]+$/, '')}…`;
}

/** Up to `n` other employers at the same base that share the most job categories (same type breaks ties). */
/**
 * The similar-employer list, grouped by type so the type shows once (Dec 24, 2026): six names that
 * each said "Services / Support" underneath read like a template.
 */
export function similarGroups(sim) {
  const types = [...new Set(sim.map((o) => o.type))];
  // Dec 29, 2026: each type is a column of small cards (side by side on laptops, stacked on phones).
  return `    <div class="emp-sim-groups">
${types.map((t) => `      <div class="emp-sim-col">
        <h3 class="emp-sim-group">${esc(LABELS.types[t])}</h3>
        <ul class="emp-similar">
${sim.filter((o) => o.type === t).map((o) => `          <li><a href="../${esc(o.id)}/"><span class="emp-sim-name">${esc(o.name)}</span><span class="emp-sim-arrow" aria-hidden="true">→</span></a></li>`).join('\n')}
        </ul>
      </div>`).join('\n')}
    </div>`;
}

export function similarEmployers(e, allEmployers, n = 6) {
  return allEmployers
    .filter((o) => o.base === e.base && o.id !== e.id)
    .map((o) => ({ o, score: o.categories.filter((c) => e.categories.includes(c)).length * 2 + (o.type === e.type ? 1 : 0) }))
    .filter((x) => x.score >= 2)
    .sort((a, b) => b.score - a.score || a.o.name.localeCompare(b.o.name, 'en', { sensitivity: 'base', numeric: true }))
    .slice(0, n)
    .map((x) => x.o);
}

const MAX_PAGE_TITLES = 20;

/** The employer page's h1: says "jobs" and Hill once, for searches like "<employer> jobs Hill AFB". */
export function employerHeading(e, base) {
  if (/\bjobs\b/i.test(e.name)) return e.name;
  return /\bHill\b/.test(e.name) ? `${e.name} jobs` : `${e.name} jobs at ${base.name}`;
}

/**
 * "Who hires at Hill" on an employer page with page.orgs (e.g. each Air Force organization): the name,
 * what it does, how it posts jobs, and a link to where it posts. '' without orgs.
 */
export function orgsList(e) {
  const orgs = e.page?.orgs || [];
  if (!orgs.length) return '';
  const items = orgs.map((o) => `      <li><strong>${esc(o.name)}</strong><br>${esc(o.what)} ${esc(o.how)} <a href="${esc(o.url)}" target="_blank" rel="noopener" data-employer="${esc(e.id)}" data-link="org">${esc(o.label)}${NEW_TAB}</a></li>`);
  return `    <h3 id="who-hires">Who Hires at Hill</h3>\n    <ul class="emp-orgs">\n${items.join('\n')}\n    </ul>\n`;
}

/** One employer's own page: what they do at Hill, kinds of work, live job titles, similar employers. */
/**
 * The search-result description for an employer page. With openings read today (or on the dated earlier
 * read), it starts with the count and its date, "14 openings near Hill AFB as of Dec 25.", so the line
 * under the title says something current. Search engines cut descriptions around 155 characters, so the
 * count goes first and the rest (the hand-written page.description, or the default) is clipped to 160.
 * With no openings read, or an employer whose board isn't read, it's the description alone: never "0 openings".
 */
export function employerDescription(e, base, about, openings = 0, checked = null) {
  const rest = e.page?.description || `${e.name} at ${base.name}: ${about} See kinds of work, recent openings and where to apply.`;
  if (!(openings > 0) || !/^\d{4}-\d{2}-\d{2}/.test(checked || '')) return clip(rest, 160);
  const [, m, d] = checked.slice(0, 10).split('-').map(Number);
  return clip(`${openings} opening${openings === 1 ? '' : 's'} near ${base.name} as of ${MONTHS[m - 1]} ${d}. ${rest}`, 160);
}

/** The employer page's veteran-owned line, or ''. Anyone can apply: the certificate is about who owns the company. */
function vetLine(e) {
  if (!e.vetOwned) return '';
  return `    <p class="where-page"><strong>Veteran-owned:</strong> ${esc(VET_CERTS[e.vetOwned.cert])} small business, certified by the SBA (checked ${verifiedLabel(e.vetOwned.checked)}). Anyone can apply.</p>\n`;
}

export function renderEmployerPage(e, base, allEmployers, site, template, jobCounts = null, careerTitles = null, today = null, jobTypes = null, jobs = null, historyStarted = null, careerChecked = null, missions = null, record = null, futureById = null) {
  const root = site.siteUrl.replace(/\/$/, '');
  const label = `${base.name}, ${STATE_NAMES[base.state] || base.state}`;
  const canonical = `${root}${employerPath(e)}`;
  const prefix = '../../';
  const name = esc(e.name);

  const secondary = e.secondaryUrl
    ? `    <a class="link-secondary" href="${esc(e.secondaryUrl)}" target="_blank" rel="noopener" data-employer="${esc(e.id)}" data-link="secondary">${e.type === 'federal' ? 'Agency hiring page' : 'More openings'}<span class="sr-only"> for ${name}</span>${NEW_TAB}</a>\n`
    : '';
  const roles = e.roles.length
    ? `    <p>${name} hires people at Hill for work like:</p>\n    <ul class="emp-roles" data-more="6" data-more-all>\n${e.roles.map((r) => `      <li>${esc(r)}</li>`).join('\n')}\n    </ul>\n`
    : '';
  const categories = e.categories
    .map((c) => `<li><a href="${prefix}?cat=${encodeURIComponent(c)}">${esc(LABELS.categories[c])}<span class="sr-only">: more Hill employers</span></a></li>`)
    .join('');

  // Live titles: USAJOBS for federal employers, careers sites for contractors (both read at build time).
  const usaTitles = jobCounts?.titles?.[e.id];
  const list = (usaTitles?.length ? usaTitles : careerTitles?.[e.id]) || [];
  // A careers site that couldn't be read today shows its last good read, dated as such.
  const checked = usaTitles?.length ? jobCounts.checkedAt : careerChecked || today;
  // With job records (link, date, pay), titles link to the posting; otherwise they're plain text.
  const records = jobs?.[e.id]?.length ? jobs[e.id] : [...new Set(list)].map((title) => ({ title }));
  const shown = records.slice(0, MAX_PAGE_TITLES);
  const titleItem = (j) => {
    const fresh = today && isNew(j, today, historyStarted) ? ' <span class="op-new">New</span>' : '';
    const pay = j.pay ? ` <span class="op-pay">${esc(payLabel(j.pay))}</span>` : '';
    const t = j.url
      ? `<a href="${esc(j.url)}" target="_blank" rel="noopener" data-employer="${esc(e.id)}" data-link="posting">${esc(j.title)}${NEW_TAB}</a>`
      : esc(j.title);
    return `      <li>${t}${fresh}${pay}</li>`;
  };
  const allLink = jobs?.[e.id]?.length ? ` <a href="${prefix}openings/?employer=${encodeURIComponent(e.id)}">See all ${records.length} with filters →</a>` : '';
  // How many current titles say a clearance is needed. Only titles are checked, so 0 is never shown as "none needed".
  const clearedN = jobs?.[e.id]?.length ? records.filter((j) => mentionsClearance(j.title)).length : 0;
  const clearLine = clearedN
    ? `\n    <p class="note emp-clear">${clearedN} of ${records.length} current opening${records.length === 1 ? '' : 's'} mention${clearedN === 1 ? 's' : ''} a security clearance in the title. Many cleared jobs only say so inside the posting. <a href="${prefix}openings/?employer=${encodeURIComponent(e.id)}&amp;clearance=1">See ${clearedN === 1 ? 'it' : 'them'} →</a></p>`
    : '';
  const titles = shown.length
    ? `
  <section aria-labelledby="h-titles">
    <h2 id="h-titles">Recent openings near Hill</h2>
    <p class="note">Job titles listed on ${name}'s site${checked ? `, checked <time datetime="${esc(checked)}">${dateLabel(checked)}</time>` : ''}. Openings change daily, so confirm on their site.</p>
    <ul class="emp-titles">
${shown.map(titleItem).join('\n')}
    </ul>${records.length > shown.length ? `\n    <p class="note">Plus ${records.length - shown.length} more${allLink ? `.${allLink}` : ' on their site.'}</p>` : ''}${clearLine}
  </section>
`
    : '';

  // "Before you apply" holds only what's true of this employer: hand-checked tips, plus the two-page
  // limit for federal resumes. The general links every page used to repeat as bullets (Dec 24, 2026:
  // 85 pages carried the same four lines) are one short line instead.
  const tipItems = [
    ...(e.page?.tips || []).map((t) => `      <li>${esc(t)}</li>`),
    e.type === 'federal' ? `      <li>Federal resumes can't be longer than two pages.</li>` : '',
  ].filter(Boolean);
  const readyLinks = [
    `<a href="${prefix}how-hiring-works/">How hiring works</a>`,
    `<a href="${prefix}?tab=resume#resume-help">free resume help</a>`,
    e.categories.includes('trades-maintenance') ? `<a href="${prefix}get-trained/#trades">trade schools</a>` : '',
    `<a href="${prefix}job-fairs/">job fairs</a>`,
  ].filter(Boolean);
  // Each link sits in its own span and the dot is drawn before it (CSS), so a line never starts or ends on a lone dot.
  const ready = `    <p class="emp-ready">${readyLinks.map((a) => `<span class="emp-ready-item">${a}</span>`).join('')}</p>\n`;

  const types = jobTypesFor(e, jobTypes);
  const progs = missionsFor(e, missions);
  // One "Related jobs" row of small tags: job types, then programs. The broad categories (Trades &
  // Maintenance, Software & IT…) are left off: they repeat the job types, and the home page's
  // Job Category filter covers them. An employer with no job type or program falls back to its categories.
  const seen = new Set();
  const once = (label) => { const k = label.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; };
  const specific = [
    ...types.filter((t) => once(t.name)).map((t) => `<li><a href="${prefix}jobs/${esc(t.id)}/">${esc(titleCase(t.name))}<span class="sr-only"> jobs</span></a></li>`),
    ...progs.filter((m) => once(m.short)).map((m) => `<li><a href="${prefix}programs/${esc(m.id)}/">${esc(titleCase(m.short))}<span class="sr-only"> jobs</span></a></li>`),
  ];
  const related = specific.length ? specific
    : e.categories.map((c) => `<li><a href="${prefix}?cat=${encodeURIComponent(c)}">${esc(LABELS.categories[c])}<span class="sr-only">: more Hill employers</span></a></li>`);
  const jobTypeLinks = related.length
    ? `    <div class="emp-browse emp-related"><p class="emp-browse-label" id="h-related">Related jobs</p><ul class="tags emp-cats" aria-labelledby="h-related">${related.join('')}</ul></div>\n`
    : '';

  // "At a Glance" (Dec 31, 2026, Rob's yes): on laptops the apply box and these few facts sit in a
  // column on the right, which used to be empty. On phones the facts stay hidden (CSS), because the
  // page body says the same things right below the button.
  const glanceTypes = [...types.map((t) => ({ href: `${prefix}jobs/${t.id}/`, label: titleCase(t.name) })),
    ...progs.map((m) => ({ href: `${prefix}programs/${m.id}/`, label: titleCase(m.short) }))]
    .filter((x, i, a) => a.findIndex((y) => y.label.toLowerCase() === x.label.toLowerCase()) === i).slice(0, 3);
  const glanceRows = [
    ['Where', esc(e.worksite ? worksiteText(e.worksite) : 'Hill AFB')],
    // One job type per line: names like "Sheet Metal, Composites, Machining & Manufacturing" hold commas.
    glanceTypes.length ? ['Hires for', `<ul class="emp-glance-list">${glanceTypes.map((x) => `<li><a href="${esc(x.href)}">${esc(x.label)}<span class="sr-only"> jobs</span></a></li>`).join('')}</ul>`] : null,
    e.vetOwned ? ['Veteran-owned', `${esc(VET_CERTS[e.vetOwned.cert])}, SBA-certified`] : null,
  ].filter(Boolean);
  const glance = `  <div class="emp-glance">
    <p class="emp-glance-h">At a Glance</p>
    <dl>
${glanceRows.map(([k, v]) => `      <div><dt>${k}</dt><dd>${v}</dd></div>`).join('\n')}
    </dl>
  </div>
`;

  const sim = similarEmployers(e, allEmployers);
  const similar = sim.length
    ? `
  <section aria-labelledby="h-similar">
    <h2 id="h-similar">Similar employers at Hill</h2>
${similarGroups(sim)}
    <p><a href="../">All employers at Hill →</a></p>
  </section>
`
    : '';

  const fix = listingLink(site, prefix, 'fix', e.name);
  const suggest = fix
    ? `  <p class="emp-fine emp-suggest">Something out of date? <a href="${esc(fix.href)}"${fix.newTab ? ' target="_blank" rel="noopener"' : ''}>Suggest a change<span class="sr-only"> for ${name}</span>${fix.newTab ? NEW_TAB : ''}</a></p>\n`
    : '';

  const breadcrumbs = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.siteName, item: `${root}/` },
      { '@type': 'ListItem', position: 2, name: 'Employers', item: `${root}/employers/` },
      { '@type': 'ListItem', position: 3, name: e.name, item: canonical },
    ],
  }).replace(/</g, '\\u003c');

  const about = /[.!?]$/.test(e.description) ? e.description : `${e.description}.`;
  // Hand-checked detail for this page only (data/EMPLOYER-PAGES-REVIEW.md has the evidence).
  const relatedTo = (e.page?.related?.ids || []).map((id) => allEmployers.find((o) => o.id === id)).filter(Boolean);
  const more = e.page
    ? `${e.page.more.map((t) => `    <p>${esc(t)}</p>`).join('\n')}\n${orgsList(e)}${relatedTo.length ? `    <p>${esc(e.page.related.text)} ${relatedTo.map((o) => `<a href="../${esc(o.id)}/">${esc(o.name)}</a>`).join(' · ')}</p>\n` : ''}`
    : '';
  const moreChecked = e.page ? `    <p class="note">Details checked ${verifiedLabel(e.page.checked)}. Each posting is different, so go by the one you're applying to.</p>\n` : '';
  const next = tipItems.length
    ? `  <section aria-labelledby="h-next">
    <h2 id="h-next">Before you apply</h2>
    <ul>
${tipItems.join('\n')}
    </ul>
${moreChecked}${ready}  </section>
`
    : `  <nav class="emp-ready-nav" aria-label="Getting ready">
${moreChecked}${ready}  </nav>
`;
  return fill(template, {
    nudge: renderNudge(site, '../../'),
    signup: renderTypeSignup(site, `emp-${e.id}`.slice(0, 40), '../../', null, { newCount: newOpeningCount(jobs, allEmployers, today, historyStarted) }),
    where: (e.worksite ? `    <p class="where-page"><strong>Where they work:</strong> ${esc(worksiteText(e.worksite))}.${e.worksite.falconHill ? ' Falcon Hill has buildings both inside and outside the base fence, so ask whether you’ll need base access.' : ''}</p>\n` : '') + vetLine(e),
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    title: esc(`${e.page?.title || `${e.name} jobs at ${base.name}, ${base.state}`} · ${site.siteName}`),
    ogTitle: esc(e.page?.title || `${e.name} jobs at ${label}`),
    description: esc(employerDescription(e, base, about, records.length, checked)),
    canonical: esc(canonical),
    ogImage: esc(`${root}/assets/og.png`),
    breadcrumbs,
    name,
    type: esc(e.type),
    typeLabel: esc(LABELS.types[e.type]),
    baseLabel: esc(label),
    heading: esc(employerHeading(e, base)),
    openJobs: openJobsLine(e.id, jobCounts) ? `    ${openJobsLine(e.id, jobCounts)}` : '',
    record: recordLine(e, record),
    glance,
    boardNotice: boardNoticeLine(e) ? `    ${boardNoticeLine(e)}` : '',
    jobsUrl: esc(e.jobsUrl),
    id: esc(e.id),
    secondary,
    verified: verifiedLabel(e.verified),
    about: esc(about),
    more,
    roles,
    categories,
    jobTypeLinks,
    titles: titles + futureLine(e, futureById, allEmployers),
    next,
    similar,
    suggest,
    share: `  <p class="share-row"><button type="button" class="btn-share" data-share-page="${esc(e.id)}" data-share-text="${esc(`Hill AFB jobs at ${e.name}`)}" hidden>Send This Page to a Friend</button></p>\n`,
  });
}

// ---------- Job-type pages (/jobs/ and /jobs/<id>/) ----------

export const jobTypePath = (t) => `/jobs/${t.id}/`;

/** Problems with data/job-types.json (ids, groups, patterns that don't compile, unknown related ids). */
export function validateJobTypes(file, employers = []) {
  const errors = [];
  const groups = file?.groups || {};
  const types = Array.isArray(file?.types) ? file.types : [];
  if (!types.length) return ['types must be a non-empty array'];
  const ids = new Set();
  for (const [i, t] of types.entries()) {
    const at = `types[${i}]${t?.id ? ` (${t.id})` : ''}`;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t?.id || '')) errors.push(`${at}: id must be lowercase-with-dashes`);
    else if (ids.has(t.id)) errors.push(`${at}: duplicate id`);
    ids.add(t?.id);
    if (!isText(t?.name, 60)) errors.push(`${at}: name is required (60 characters max)`);
    if (!(t?.group in groups)) errors.push(`${at}: group must be one of ${Object.keys(groups).join(', ')}`);
    if (!isText(t?.intro, 500)) errors.push(`${at}: intro is required (500 characters max)`);
    if (!['wg', 'gs', 'mixed'].includes(t?.pay)) errors.push(`${at}: pay must be wg, gs or mixed`);
    if (typeof t?.trades !== 'boolean') errors.push(`${at}: trades must be true or false`);
    if (t?.category !== undefined && !(t.category in LABELS.categories)) errors.push(`${at}: unknown category "${t.category}"`);
    for (const key of ['match', 'exclude']) {
      if (!Array.isArray(t?.[key])) { errors.push(`${at}: ${key} must be an array`); continue; }
      for (const p of t[key]) {
        try { new RegExp(p, 'i'); } catch { errors.push(`${at}: ${key} pattern "${p}" is not a valid regular expression`); }
      }
    }
    if (!t?.category && !t?.match?.length) errors.push(`${at}: needs at least one match pattern (or a category)`);
    if (t?.programs !== undefined) {
      if (!Array.isArray(t.programs) || t.programs.length < 2 || t.programs.length > 8) errors.push(`${at}: programs must list 2 to 8 items`);
      else for (const [j, p] of t.programs.entries()) {
        for (const [k, max] of [['name', 80], ['what', 330], ['how', 220], ['label', 60]]) if (!isText(p?.[k], max)) errors.push(`${at}: programs[${j}].${k} is required (${max} characters max)`);
        if (!/^https:\/\/[^\s]+$/.test(p?.url || '')) errors.push(`${at}: programs[${j}].url must be an https link`);
        if (MONEY.test(JSON.stringify(p))) errors.push(`${at}: programs[${j}] has a dollar figure`);
      }
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(t.programsChecked || '')) errors.push(`${at}: programsChecked (YYYY-MM) is required with programs`);
    }
  }
  for (const t of types) {
    for (const r of t.related || []) if (!ids.has(r)) errors.push(`${t.id}: related "${r}" is not a job type`);
  }
  if (!errors.length) {
    for (const t of types) {
      if (jobTypeEmployers(t, employers).length === 0) errors.push(`${t.id}: matches no employer`);
    }
  }
  return errors;
}

/** A test for one role or job title: matches a 'match' pattern and no 'exclude' pattern. */
export function jobTypeMatcher(t) {
  const yes = (t.match || []).map((p) => new RegExp(p, 'i'));
  const no = (t.exclude || []).map((p) => new RegExp(p, 'i'));
  return (text) => yes.some((r) => r.test(text)) && !no.some((r) => r.test(text));
}

/** Hill employers for a job type, A–Z, each with the roles that matched. */
export function jobTypeEmployers(t, employers) {
  const ok = jobTypeMatcher(t);
  return employers
    .filter((e) => e.base === 'hill')
    .map((e) => ({ e, roles: e.roles.filter(ok) }))
    .filter(({ e, roles }) => (t.category ? e.categories.includes(t.category) : roles.length > 0))
    .sort((a, b) => a.e.name.localeCompare(b.e.name, 'en', { sensitivity: 'base', numeric: true }));
}

/** Job types that list this employer (for links on its page). */
export function jobTypesFor(e, jobTypes) {
  return (jobTypes?.types || []).filter((t) => jobTypeEmployers(t, [e]).length > 0);
}

const MAX_TITLES_PER_ROW = 3;

const PAY_TIPS = {
  wg: 'Federal trades jobs are paid by the hour on the WG (wage grade) scale; contractors set their own pay.',
  gs: 'Federal jobs in this field are usually on the GS scale (some say "NH" pay bands); contractors set their own pay.',
  mixed: 'Federal jobs here may be on the GS or WG scale, and some are nonappropriated-fund (NAF) jobs; contractors set their own pay.',
};

/** " In the middle: $62,000–$98,000 a year (the median low and high ends)." or '' with fewer than 5 ranges. */
function typicalText(jobs) {
  const typ = typicalPay(jobs);
  const parts = ['hour', 'year'].filter((u) => typ[u]).map((u) => payLabel({ min: typ[u].min, max: typ[u].max, per: u }));
  return parts.length ? ` In the middle: ${parts.map(esc).join(', or ')} (the median low and high ends).` : '';
}

/** One job type's page: who hires for it at Hill, the matching roles, and live matching openings. */
/**
 * "Student Programs at Hill" (or any type's programs): who each program is for and where to apply,
 * from job-types.json "programs". '' without them.
 */
export function jobTypePrograms(t) {
  const list = t.programs || [];
  if (!list.length) return '';
  const items = list.map((p) => `      <li><strong>${esc(p.name)}</strong><br>${esc(p.what)} ${esc(p.how)} <a href="${esc(p.url)}" target="_blank" rel="noopener" data-link="program">${esc(p.label)}${NEW_TAB}</a></li>`);
  return `  <section aria-labelledby="h-programs">
    <h2 id="h-programs">Student Programs at Hill</h2>
    <ul class="jt-programs">
${items.join('\n')}
    </ul>
    <p class="note">Checked ${verifiedLabel(t.programsChecked)}. Dates and rules change each year, so read the program's own page before you apply.</p>
  </section>
`;
}

export function renderJobType(t, jobTypes, base, allEmployers, site, template, jobCounts = null, careerTitles = null, today = null, jobs = null, sponsor = null) {
  const root = site.siteUrl.replace(/\/$/, '');
  const label = `${base.name}, ${STATE_NAMES[base.state] || base.state}`;
  const prefix = '../../';
  const ok = jobTypeMatcher(t);
  const rows = jobTypeEmployers(t, allEmployers);
  const lower = t.name.charAt(0).toLowerCase() + t.name.slice(1);

  let openTotal = 0;
  const matched = []; // every matching opening across employers, for the pay line
  const cards = rows.map(({ e, roles }) => {
    const usa = jobCounts?.titles?.[e.id];
    const live = jobs?.[e.id]?.length
      ? jobs[e.id].filter((j) => ok(j.title))
      : [...new Set(((usa?.length ? usa : careerTitles?.[e.id]) || []).filter(ok))].map((title) => ({ title }));
    openTotal += live.length;
    matched.push(...live);
    const shownTitles = live.slice(0, MAX_TITLES_PER_ROW);
    const titleHtml = (j) => (j.url ? `<a href="${esc(j.url)}" target="_blank" rel="noopener" data-employer="${esc(e.id)}" data-link="posting">${esc(j.title)}${NEW_TAB}</a>` : esc(j.title));
    const what = roles.length
      ? `<p class="jt-roles"><span class="jt-label">Roles:</span> ${roles.map(esc).join(', ')}</p>`
      : `<p class="desc">${esc(e.description)}</p>`;
    const open = shownTitles.length
      ? `\n<p class="jt-open"><span class="jt-label">Open now:</span> ${shownTitles.map(titleHtml).join(', ')}${live.length > shownTitles.length ? ` <span class="jt-more">+${live.length - shownTitles.length} more</span>` : ''}</p>`
      : '';
    return `<li><article class="card" aria-labelledby="jt-${esc(e.id)}">
<div class="card-top"><span class="badge badge-${esc(e.type)}">${esc(LABELS.types[e.type])}</span></div>
<h2 id="jt-${esc(e.id)}"><a class="card-name" href="../../employers/${esc(e.id)}/">${esc(e.name)}</a></h2>
${what}${open}
<div class="card-actions">
${boardNoticeLine(e)}<a class="btn-jobs btn-quiet" href="${esc(e.jobsUrl)}" target="_blank" rel="noopener" data-employer="${esc(e.id)}">View Jobs<span class="sr-only"> at ${esc(e.name)}</span>${NEW_TAB}</a>
</div>
</article></li>`;
  });

  // Pay actually posted on these openings (federal postings always carry it; most big contractors do).
  const pr = payRange(matched);
  const payParts = ['hour', 'year'].filter((u) => pr[u]).map((u) => payLabel({ min: pr[u].min, max: pr[u].max, per: u }));
  const payN = (pr.hour?.n || 0) + (pr.year?.n || 0);
  const payLine = payParts.length
    ? `    <p class="jt-pay">Pay posted on ${payN} of these openings: <strong>${payParts.map(esc).join('</strong> or <strong>')}</strong>. Check each posting for its own range.${typicalText(matched)}</p>\n`
    : '';
  const seeAll = jobs && openTotal ? ` <a href="../../openings/?type=${encodeURIComponent(t.id)}">See all ${openTotal} →</a>` : '';
  const openLine = openTotal
    ? `<p class="jt-summary"><strong>${openTotal}</strong> matching opening${openTotal === 1 ? '' : 's'} on these employers' sites${today ? `, checked <time datetime="${esc(today)}">${dateLabel(today)}</time>` : ''}.${seeAll}</p>\n${payLine}`
    : '';

  const tips = [
    `<li>${esc(PAY_TIPS[t.pay])} <a href="${prefix}how-hiring-works/#pay">How pay works at Hill</a>.</li>`,
    `<li>Federal or contractor? <a href="${prefix}how-hiring-works/#federal-or-contractor">The difference, and how each one hires</a>.</li>`,
    t.trades ? `<li>Need a certificate or apprenticeship first? <a href="${prefix}get-trained/#trades">Trade schools and apprenticeships near Hill</a>.</li>` : '',
    TRAINING_TIPS[t.id] ? `<li>${esc(TRAINING_TIPS[t.id][1])} <a href="${prefix}get-trained/#${TRAINING_TIPS[t.id][0]}">${esc(TRAINING_TIPS[t.id][2])}</a>.</li>` : '',
    `<li><a href="${prefix}?tab=resume#resume-help">Free resume help near Hill</a>, and <a href="${prefix}job-fairs/">upcoming job fairs</a>.</li>`,
  ].filter(Boolean).join('\n      ');

  const byId = new Map(jobTypes.types.map((x) => [x.id, x]));
  const related = (t.related || []).map((id) => byId.get(id)).filter(Boolean);
  const relatedHtml = related.length
    ? `
  <section aria-labelledby="h-related">
    <h2 id="h-related">Related job types</h2>
    <ul class="jt-related">
${related.map((r) => `      <li><a href="../${esc(r.id)}/">${esc(r.name)} jobs</a></li>`).join('\n')}
    </ul>
    <p><a href="../">All job types →</a></p>
  </section>
`
    : '';

  const canonical = `${root}${jobTypePath(t)}`;
  const breadcrumbs = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.siteName, item: `${root}/` },
      { '@type': 'ListItem', position: 2, name: 'Job types', item: `${root}/jobs/` },
      { '@type': 'ListItem', position: 3, name: `${t.name} jobs`, item: canonical },
    ],
  }).replace(/</g, '\\u003c');

  return fill(template, {
    nudge: renderNudge(site, '../../'),
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    title: esc(`${t.name} jobs at ${base.name}, ${base.state} · ${site.siteName}`),
    ogTitle: esc(`${t.name} jobs at ${label}`),
    description: esc(clip(`${t.name} jobs at ${base.name}: ${countText(rows.length)} that hire for this work, with roles, current openings and direct links to apply.`, 160)),
    canonical: esc(canonical),
    ogImage: esc(`${root}/assets/og.png`),
    breadcrumbs,
    name: esc(t.name),
    lower: esc(lower),
    baseLabel: esc(label),
    baseName: esc(base.name),
    count: countText(rows.length),
    intro: esc(t.intro),
    programs: jobTypePrograms(t),
    openLine,
    cards: cards.join('\n'),
    tips,
    related: relatedHtml,
    signup: renderTypeSignup(site, `type-${t.id}`, prefix, t),
    sponsorSlot: renderSponsorSlot(sponsor, site, '../../', 'job_type'),
  });
}

// ---------- Openings page (/openings/) ----------

/** Short date for a row: "Nov 28". */
function shortDate(ymd) {
  const [, m, d] = ymd.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

/**
 * Every current opening, one row each: { e, job, types, isNew, date }. Sorted by date (newest first,
 * undated last), then employer A–Z, then title, so nobody can rank by paying.
 */
export function openingRows(jobsById, employers, jobTypes, today, historyStarted = null) {
  const byId = new Map(employers.map((e) => [e.id, e]));
  const matchers = (jobTypes?.types || []).map((t) => [t.id, jobTypeMatcher(t)]);
  const rows = [];
  for (const [id, jobs] of Object.entries(jobsById || {})) {
    const e = byId.get(id);
    if (!e || e.base !== 'hill') continue;
    for (const job of jobs) {
      // A first-seen date only means something after the history began (on day one, everything is "seen").
      const seen = job.firstSeen && historyStarted && job.firstSeen > historyStarted ? job.firstSeen : null;
      rows.push({ e, job, types: matchers.filter(([, ok]) => ok(job.title)).map(([tid]) => tid), isNew: isNew(job, today, historyStarted), date: job.posted || seen, cleared: mentionsClearance(job.title) });
    }
  }
  // One row per posting. A USAJOBS announcement can be read for two employers (e.g. a child and youth
  // job under both the 75th Force Support Squadron and Air Force civilian jobs at Hill); it shows once,
  // under the more specific employer: the one with fewer openings. Saved jobs key on the posting, so
  // two rows with one id would break Save.
  const size = (e) => (jobsById?.[e.id] || []).length;
  const best = new Map();
  for (const r of rows) {
    const key = openingId(r.e, r.job);
    const had = best.get(key);
    if (!had || size(r.e) < size(had.e) || (size(r.e) === size(had.e) && r.e.name.localeCompare(had.e.name) < 0)) best.set(key, r);
  }
  return [...best.values()].sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.e.name.localeCompare(b.e.name) || a.job.title.localeCompare(b.job.title));
}

/** Yearly amounts in the Openings page's pay menu. */
const PAY_STEPS = [40000, 60000, 80000, 100000, 125000, 150000];

/** Lowercase words of a row, for the page's filter box. */
// The search engine's own word rules (search.js), so "A&P" stays one word ("ap") and "F35" = "F-35".
const filterText = (s) => Search.normalize(s);

/** Hidden search words for a federal opening: grade ("gs 11 gs 12"), series ("2210" and its name),
 *  pay-plan names ("general schedule", "wage grade"), schedule and appointment ("part time", "term"). */
export function fedWords(fed) {
  if (!fed) return '';
  const out = [];
  if (fed.plan && fed.low) for (let g = fed.low; g <= Math.min(fed.high, fed.low + 15); g++) out.push(`${fed.plan} ${g}`);
  if (fed.plan === 'GS') out.push('general schedule');
  if (/^W[GLS]$/.test(fed.plan || '')) out.push('wage grade');
  for (const c of fed.series || []) out.push(`series ${c} ${fed.plan ? `${fed.plan} ${c}` : ''}`);
  out.push(...(fed.names || []), fed.schedule || '', fed.type || '');
  return out.filter(Boolean).join(' ');
}

/** "GS-11–12" (or "WG-10") for an opening's tag line, or ''. */
export const gradeLabel = (fed) => (fed?.plan && fed.low ? `${fed.plan}-${fed.low}${fed.high > fed.low ? `–${fed.high}` : ''}` : '');

/**
 * A short id for one opening that stays the same from build to build: from its posting link, or the
 * employer and title when it has none. Saved jobs and saved searches (assets/saved.js) remember these.
 */
export const openingId = (e, job) => createHash('sha256').update(job.url || `${e.id}|${job.title}`).digest('base64url').slice(0, 12);

/**
 * /openings/openings.json: today's openings for the Saved page, which counts what each saved search
 * finds. Short keys keep it small. No personal data: it's the same list the Openings page shows.
 */
/** The synonym groups for a page's filter box, as JSON that's safe inside <script>. */
export const synonymsJson = (synonyms) => JSON.stringify({ groups: synonyms?.groups || [] }).replace(/</g, '\\u003c');

export function openingsData(rows, today, synonyms = null) {
  return {
    checked: today,
    // The Saved page counts each saved search with the Openings page's rules, synonyms included.
    syn: { groups: synonyms?.groups || [] },
    openings: rows.map((r) => ({
      id: openingId(r.e, r.job),
      t: r.job.title,
      e: r.e.id,
      n: r.e.name,
      k: r.e.type === 'federal' ? 'federal' : 'contractor',
      ty: r.types,
      x: filterText(`${r.job.title} ${r.e.name} ${fedWords(r.job.fed)}`),
      ...(r.job.pay ? { p: payTop(r.job.pay) } : {}),
      ...(r.isNew ? { new: 1 } : {}),
      ...(r.cleared ? { c: 1 } : {}),
    })),
  };
}

/** One opening as a list row: title links to the posting (or the employer's job board). */
export function renderOpeningRow({ e, job, types, isNew: fresh, date, cleared }, prefix = '../') {
  const href = job.url || e.jobsUrl;
  const kind = e.type === 'federal' ? 'federal' : 'contractor';
  const meta = [
    `<a href="${prefix}employers/${esc(e.id)}/">${esc(e.name)}</a>`,
    esc(kind === 'federal' ? 'Federal Civilian' : 'Contractor'),
    job.posted ? `Posted <time datetime="${esc(job.posted)}">${shortDate(job.posted)}</time>` : date ? `First listed <time datetime="${esc(date)}">${shortDate(date)}</time>` : '',
    job.closes ? `<span class="op-closes">Closes <time datetime="${esc(job.closes)}">${shortDate(job.closes)}</time></span>` : '',
  ].filter(Boolean).join(' · ');
  const tags = [
    fresh ? '<span class="op-new">New</span>' : '',
    cleared ? '<span class="op-clear">Clearance in title</span>' : '',
    job.pay ? `<span class="op-pay">${esc(payLabel(job.pay))}</span>` : '',
    // Federal: the grade, and the schedule or appointment when it isn't the usual full-time permanent job.
    gradeLabel(job.fed) ? `<span class="op-grade">${esc(gradeLabel(job.fed))}</span>` : '',
    job.fed?.schedule && !/^full/i.test(job.fed.schedule) ? `<span class="op-grade">${esc(job.fed.schedule)}</span>` : '',
    job.fed?.type && !/^permanent/i.test(job.fed.type) ? `<span class="op-grade">${esc(job.fed.type)}</span>` : '',
    job.url ? '' : '<span class="op-board">Search their job board</span>',
  ].filter(Boolean).join(' ');
  return `<li class="op" data-id="${openingId(e, job)}" data-types="${esc(types.join(' '))}" data-kind="${kind}" data-employer="${esc(e.id)}"${fresh ? ' data-new="1"' : ''}${cleared ? ' data-clearance="1"' : ''}${job.pay ? ` data-pay="${payTop(job.pay)}"` : ''} data-text="${esc(filterText(`${job.title} ${e.name} ${fedWords(job.fed)}`))}">
<a class="op-title" href="${esc(href)}" target="_blank" rel="noopener" data-employer="${esc(e.id)}" data-link="${job.url ? 'posting' : 'jobs'}">${esc(job.title)}<span class="sr-only"> at ${esc(e.name)}</span>${NEW_TAB}</a>
<p class="op-meta">${meta}</p>${tags ? `\n<p class="op-tags">${tags}</p>` : ''}
</li>`;
}

/** "Openings from Lockheed Martin are from Dec 14, the last time its site could be read." or ''. */
export function reusedNote(rows, checked, today) {
  if (!checked) return '';
  const old = new Map();
  for (const r of rows) {
    const on = checked[r.e.id];
    if (on && on < today) old.set(r.e.id, { name: r.e.name, on });
  }
  if (!old.size) return '';
  const list = [...old.values()].sort((a, b) => a.name.localeCompare(b.name));
  const earliest = list.reduce((m, x) => (x.on < m ? x.on : m), list[0].on);
  const names = list.length <= 3 ? list.map((x) => x.name).join(list.length === 2 ? ' and ' : ', ') : `${list.length} employers`;
  const one = list.length === 1;
  return ` Openings from ${esc(names)} are from ${list.every((x) => x.on === earliest) ? '' : 'as early as '}<time datetime="${esc(earliest)}">${dateLabel(earliest)}</time>, the last time ${one ? 'its site' : 'their sites'} could be read.`;
}

export function renderOpenings(jobsById, employers, jobTypes, base, site, template, today, historyStarted = null, checked = null, synonyms = null, futureById = null) {
  const root = site.siteUrl.replace(/\/$/, '');
  const label = `${base.name}, ${STATE_NAMES[base.state] || base.state}`;
  const rows = openingRows(jobsById, employers, jobTypes, today, historyStarted);
  const employerCount = new Set(rows.map((r) => r.e.id)).size;
  const newCount = rows.filter((r) => r.isNew).length;
  const clearCount = rows.filter((r) => r.cleared).length;
  const typeCounts = new Map();
  for (const r of rows) for (const t of r.types) typeCounts.set(t, (typeCounts.get(t) || 0) + 1);
  const typeOptions = (jobTypes?.types || [])
    .filter((t) => typeCounts.get(t.id))
    .map((t) => {
      // data-signup-title/lead: the signup card's wording for this type (openings.js swaps it in).
      const s = typeSignupText(t);
      return `        <option value="${esc(t.id)}" data-signup-title="${esc(s.title)}" data-signup-lead="${esc(s.lead)}">${esc(titleCase(t.name))} (${typeCounts.get(t.id)})</option>`;
    })
    .join('\n');
  const n = rows.length;
  // Pay menu: how many openings list pay, then how many have a range that reaches each amount.
  const tops = rows.map((r) => payTop(r.job.pay)).filter(Boolean);
  const payOptions = tops.length
    ? ['        <option value="">Any pay, listed or not</option>', `        <option value="1">Pay listed (${tops.length})</option>`]
      .concat(PAY_STEPS.map((amount) => [amount, tops.filter((t) => t >= amount).length]).filter(([, k]) => k)
        .map(([amount, k]) => `        <option value="${amount}">Reaches $${amount.toLocaleString('en-US')} (${k})</option>`))
      .join('\n')
    : '';
  const payRow = payOptions
    ? `    <div class="op-filter-row">
      <label class="op-select-label" for="opay">Pay a year</label>
      <select id="opay" name="pay" class="op-select" aria-describedby="opaynote">
${payOptions}
      </select>
    </div>`
    : '';
  const tagline = n
    ? `${n} opening${n === 1 ? '' : 's'} from ${countText(employerCount)}, checked <time datetime="${esc(today)}">${dateLabel(today)}</time>.${newCount ? ` ${newCount} new this week.` : ''}${reusedNote(rows, checked, today)}`
    : 'Openings couldn’t be read today. Every employer’s careers site is in the <a class="hero-link" href="../employers/">list of Hill contractors and employers</a>.';
  const list = n
    ? `    <ul class="op-list" id="olist">\n${rows.map((r) => renderOpeningRow(r)).join('\n')}\n    </ul>`
    : '';
  const note = 'Titles come from USAJOBS and each employer’s careers site, for employers whose job lists can be read automatically (others are in the <a href="../employers/">list of Hill contractors and employers</a>). Each link opens the posting on the employer’s own site, where you apply. Openings change daily, so check the details there.';
  const canonical = `${root}/openings/`;
  const breadcrumbs = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.siteName, item: `${root}/` },
      { '@type': 'ListItem', position: 2, name: 'Openings', item: canonical },
    ],
  }).replace(/</g, '\\u003c');
  return fill(template, {
    nudge: renderNudge(site, '../'),
    // The filter box uses the home page's search rules and synonyms (match.js + search.js).
    synonymsJson: synonymsJson(synonyms),
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    title: esc(`Job openings near ${base.name}, ${base.state} · ${site.siteName}`),
    description: esc(clip(`${n ? `${n} current job openings` : 'Current job openings'} at ${base.name} contractors and federal employers, newest first, with direct links to apply on each employer's site.`, 160)),
    canonical: esc(canonical),
    ogImage: esc(`${root}/assets/og.png`),
    baseLabel: esc(label),
    breadcrumbs,
    tagline,
    typeOptions,
    payRow,
    payNote: `Pay is what the employer’s own posting lists, never an estimate. An opening matches when the top of its range reaches the amount; hourly pay counts as ${HOURS_A_YEAR.toLocaleString('en-US')} hours a year.`,
    newCount: String(newCount),
    clearCount: String(clearCount),
    count: `${n} opening${n === 1 ? '' : 's'}`,
    note: hiringReportStatus(site) === 'live' ? `${note} <a href="../hiring-report/">See who's posting the most this month</a>.` : note,
    list,
    tabs: renderOpeningTabs('open', n, futureCards(futureById, employers).reduce((k, c) => k + c.jobs.length, 0)),
    signup: n ? renderTypeSignup(site, 'openings', '../', null, { newCount }) : '',
  });
}

// ---------- Future jobs (/future-jobs/) ----------

/** The two tabs on Openings and Future Jobs: plain links, so they work without JavaScript. */
export function renderOpeningTabs(current, openCount, futureCount) {
  const tab = (id, href, label, n) => `<a class="tab" href="${href}"${id === current ? ' aria-current="page"' : ''}>${label}${n ? ` <span class="tab-n">${n}</span>` : ''}</a>`;
  return `  <nav class="page-tabs" aria-label="Open and future jobs"><div class="wrap tabs-row">${tab('open', current === 'open' ? './' : '../openings/', 'Open Now', openCount)}${tab('future', current === 'future' ? './' : '../future-jobs/', 'Future Jobs', futureCount)}</div></nav>`;
}

// Why a job isn't open yet, as the posting says it. Contracts, their values and who's bidding
// are never named here: that's contract watch, which stays off the site.
const FUTURE_KINDS = {
  award: { badge: 'Waiting on a contract award', short: 'waiting on a contract award', text: 'Each posting says the job depends on a contract award. If the contract comes through, these are jobs it would bring to Hill.' },
  ahead: { badge: 'Hiring ahead', short: 'hiring ahead', text: 'The company already has this contract, and its postings cover current and future openings. Its recruiters tell you whether there’s an opening now.' },
};

/**
 * One card per employer and reason: { e, kind, id, jobs, date }. Newest posting first, undated last,
 * then A–Z, so nobody can rank by paying. futureById comes from fetchCareers().future.
 */
export function futureCards(futureById, employers) {
  const cards = [];
  for (const [eid, list] of Object.entries(futureById || {})) {
    const e = employers.find((x) => x.id === eid);
    if (!e || e.base !== 'hill') continue;
    for (const kind of Object.keys(FUTURE_KINDS)) {
      const jobs = list.filter((j) => j.future === kind).sort((a, b) => (b.posted || '').localeCompare(a.posted || '') || a.title.localeCompare(b.title));
      if (jobs.length) cards.push({ e, kind, id: `f-${e.id}${kind === 'award' ? '' : `-${kind}`}`, jobs, date: jobs[0].posted || null });
    }
  }
  return cards.sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.e.name.localeCompare(b.e.name));
}

const futureJobs = (n) => `${n} future job${n === 1 ? '' : 's'}`;

/** The News page's short list of future jobs, one line per card, or '' when there are none. */
export function renderFutureNews(futureById, employers, prefix = '../') {
  const cards = futureCards(futureById, employers);
  if (!cards.length) return '';
  return `  <section class="future-news" id="future" aria-labelledby="h-future">
    <h2 id="h-future" class="group-title">Future jobs at Hill</h2>
    <p class="note">Jobs employers have posted ahead of time. They aren’t open yet.</p>
    <ul class="future-lines">
${cards.map((c) => `      <li><a href="${prefix}future-jobs/#${esc(c.id)}">${esc(c.e.name)}: ${c.jobs.length} job${c.jobs.length === 1 ? '' : 's'}</a><span class="future-why">${esc(FUTURE_KINDS[c.kind].short)}</span></li>`).join('\n')}
    </ul>
  </section>
`;
}

/** An employer page's line about its future jobs, or ''. */
function futureLine(e, futureById, employers) {
  const cards = futureCards({ [e.id]: futureById?.[e.id] || [] }, employers);
  if (!cards.length) return '';
  const n = cards.reduce((k, c) => k + c.jobs.length, 0);
  return `
  <p class="note emp-future"><strong>${futureJobs(n)}:</strong> posted ahead of time, so not counted as open. <a href="../../future-jobs/#${esc(cards[0].id)}">See ${n === 1 ? 'it' : 'them'} on Future Jobs →</a></p>
`;
}

export function renderFutureJobs(futureById, employers, base, site, template, today, openCount = 0, checked = null) {
  const root = site.siteUrl.replace(/\/$/, '');
  const canonical = `${root}/future-jobs/`;
  const cards = futureCards(futureById, employers);
  const n = cards.reduce((k, c) => k + c.jobs.length, 0);
  const row = (c, j) => `        <li class="op"><a class="op-title" href="${esc(j.url || c.e.jobsUrl)}" target="_blank" rel="noopener" data-employer="${esc(c.e.id)}" data-link="${j.url ? 'posting' : 'jobs'}">${esc(j.title)}<span class="sr-only"> at ${esc(c.e.name)}</span>${NEW_TAB}</a>${j.posted || j.pay ? `<p class="op-meta">${[j.posted ? `Posted <time datetime="${esc(j.posted)}">${shortDate(j.posted)}</time>` : '', j.pay ? `<span class="op-pay">${esc(payLabel(j.pay))}</span>` : ''].filter(Boolean).join(' · ')}</p>` : ''}</li>`;
  const card = (c) => {
    const on = checked?.[c.e.id] || today;
    return `    <li><article class="news-item future-item" id="${esc(c.id)}" aria-labelledby="h-${esc(c.id)}">
      <div class="card-top"><span class="badge badge-future">${esc(titleCase(FUTURE_KINDS[c.kind].badge))}</span><span class="news-date">Checked <time datetime="${esc(on)}">${dateLabel(on)}</time></span></div>
      <h2 id="h-${esc(c.id)}">${esc(c.e.name)}: ${futureJobs(c.jobs.length)}</h2>
      <p class="news-summary">${esc(FUTURE_KINDS[c.kind].text)}</p>
      <ul class="op-list" data-more="5" data-more-all>
${c.jobs.map((j) => row(c, j)).join('\n')}
      </ul>
      <p class="future-about"><a class="train-jobs" href="../employers/${esc(c.e.id)}/">About ${esc(c.e.name)}</a></p>
    </article></li>`;
  };
  const employerCount = new Set(cards.map((c) => c.e.id)).size;
  const breadcrumbs = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.siteName, item: `${root}/` },
      { '@type': 'ListItem', position: 2, name: 'Openings', item: `${root}/openings/` },
      { '@type': 'ListItem', position: 3, name: 'Future Jobs', item: canonical },
    ],
  }).replace(/</g, '\\u003c');
  return fill(template, {
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    canonical: esc(canonical),
    ogImage: esc(`${root}/assets/og.png`),
    breadcrumbs,
    tagline: n ? `${n} job${n === 1 ? '' : 's'} posted ahead of time by ${countText(employerCount)}.` : 'Jobs that Hill employers post ahead of time.',
    tabs: renderOpeningTabs('future', openCount, n),
    list: n ? `  <ul class="news-list">\n${cards.map(card).join('\n')}\n  </ul>` : '  <p>No future jobs are listed today. <a href="../openings/">See what’s open now</a>.</p>',
  });
}

// ---------- Have a clearance? (/cleared/) ----------

const CLEARED_NEWEST = 10;

/** The clearance page: newest openings whose titles mention a clearance, employers by how many, and where else to look. */
export function renderCleared(jobsById, employers, jobTypes, base, site, template, today, historyStarted = null, programs = []) {
  const root = site.siteUrl.replace(/\/$/, '');
  const label = `${base.name}, ${STATE_NAMES[base.state] || base.state}`;
  const rows = openingRows(jobsById, employers, jobTypes, today, historyStarted).filter((r) => r.cleared);
  const n = rows.length;
  const byEmployer = new Map();
  for (const r of rows) {
    const x = byEmployer.get(r.e.id) || { e: r.e, n: 0 };
    x.n++;
    byEmployer.set(r.e.id, x);
  }
  const ranked = [...byEmployer.values()].sort((a, b) => b.n - a.n || a.e.name.localeCompare(b.e.name));
  const tagline = n
    ? `${n} opening${n === 1 ? '' : 's'} near ${esc(label)} mention a clearance in the title, from ${countText(ranked.length)}. Checked <time datetime="${esc(today)}">${dateLabel(today)}</time>.`
    : `No opening titles mention a clearance today. The places below list many more cleared jobs.`;
  const cta = n
    ? `    <p class="cl-cta"><a class="btn-jobs" href="../openings/?clearance=1">See All ${n} On The Openings Page <span aria-hidden="true">→</span></a></p>\n`
    : '';
  const newest = n
    ? `  <section aria-labelledby="h-newest">
    <h2 id="h-newest">Newest</h2>
    <ul class="op-list">
${rows.slice(0, CLEARED_NEWEST).map((r) => renderOpeningRow(r)).join('\n')}
    </ul>
${savedLink('../')}
  </section>`
    : '';
  const employersHtml = ranked.length
    ? `  <section aria-labelledby="h-cl-employers">
    <h2 id="h-cl-employers">Employers with the most right now</h2>
    <ul class="cl-employers">
${ranked.map(({ e, n: k }) => `      <li><a href="../openings/?employer=${encodeURIComponent(e.id)}&amp;clearance=1">${esc(e.name)}</a> <span class="cl-n">${k} opening${k === 1 ? '' : 's'}</span></li>`).join('\n')}
    </ul>
  </section>`
    : '';
  const cj = programs.find((p) => p.id === 'clearancejobs-hill');
  const moreLinks = [
    cj ? `      <li><a href="${esc(cj.url)}" target="_blank" rel="noopener">${esc(cj.name)}${NEW_TAB}</a>: a job board for cleared jobs, filtered to Hill.</li>` : '',
    `      <li><a href="../jobs/it-cybersecurity/">IT, network &amp; cybersecurity jobs</a> and <a href="../jobs/fire-police-security/">fire, police &amp; security jobs</a>: fields where many jobs need a clearance.</li>`,
    `      <li><a href="../programs/icbm-sentinel/">Sentinel &amp; Minuteman III jobs</a> and <a href="../programs/networks-data-centers/">network and data-center jobs</a>: programs at Hill where many jobs need a clearance.</li>`,
    `      <li><a href="../openings/">Every current opening</a>, and <a href="../employers/">every employer's own careers site</a>.</li>`,
  ].filter(Boolean).join('\n');
  const canonical = `${root}/cleared/`;
  const breadcrumbs = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.siteName, item: `${root}/` },
      { '@type': 'ListItem', position: 2, name: 'Openings', item: `${root}/openings/` },
      { '@type': 'ListItem', position: 3, name: 'Have a clearance?', item: canonical },
    ],
  }).replace(/</g, '\\u003c');
  return fill(template, {
    nudge: renderNudge(site, '../'),
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    title: esc(`Cleared jobs near ${base.name}, ${base.state}: Secret, TS/SCI · ${site.siteName}`),
    description: esc(clip(`${n ? `${n} current openings` : 'Openings'} near ${base.name} for people with a security clearance (Secret, Top Secret, TS/SCI), with direct links to apply on each employer's site.`, 160)),
    canonical: esc(canonical),
    ogImage: esc(`${root}/assets/og.png`),
    baseLabel: esc(label),
    breadcrumbs,
    tagline,
    cta,
    newest,
    employers: employersHtml,
    moreLinks,
  });
}

// ---------- Start here (/start/<id>/) ----------

const START_PAGES = { openings: ['openings/', 'Every current opening near Hill'], cleared: ['cleared/', 'Have a security clearance?'], 'career-moves': ['career-moves/', 'Career moves at Hill'], 'get-trained': ['get-trained/', 'Get Trained for a Job at Hill'], 'get-trained-trades': ['get-trained/#trades', 'Get Trained: skilled trades schools and apprenticeships'], building: ['building/', 'Building at Hill: new construction and future jobs'], news: ['news/', 'News: hiring and growth at Hill'], employers: ['employers/', 'Hill AFB Contractors and Employers'], jobs: ['jobs/', 'Job types'], volunteer: ['volunteer/', 'Volunteer and network near Hill: free roles, Red Cross jobs and local groups'] };

/** Section titles of the hiring guide, from its template: { id: title }. */
export function guideSections(guideTemplate) {
  const out = {};
  for (const m of String(guideTemplate || '').matchAll(/<section id="([a-z-]+)" aria-labelledby="[^"]+">\s*(?:<details[^>]*>\s*<summary[^>]*>\s*)?<h2 id="[^"]+">([^<]+)<\/h2>/g)) out[m[1]] = m[2].trim();
  return out;
}

/**
 * One "Start here" item as { href (from the site root), title, note, ext }, or null if the ref doesn't
 * resolve. ctx: { programs, resources, training, jobTypes, employers, guide (section titles), pages }.
 */
export function resolveRef(ref, ctx) {
  const m = /^([a-z-]+):([a-z0-9-]+)$/.exec(String(ref || ''));
  if (!m) return null;
  const [, kind, id] = m;
  const find = (list) => (list || []).find((x) => x.id === id);
  switch (kind) {
    case 'guide': return ctx.guide?.[id] ? { href: `how-hiring-works/#${id}`, title: ctx.guide[id], note: 'From the guide to how hiring at Hill works.' } : null;
    case 'program': { const p = find(ctx.programs); return p ? { href: p.url, title: p.name, note: p.who, ext: true } : null; }
    case 'resource': { const r = find(ctx.resources); return r ? { href: `?tab=resume#r-${r.id}`, title: r.name, note: `${r.who}. ${r.city}.`, contact: r.contact } : null; }
    case 'training': { const t = find(ctx.training); return t ? { href: `get-trained/#t-${t.id}`, title: `${t.name} (${t.provider})`, note: [t.length, t.cost].filter(Boolean).join(' · ') } : null; }
    case 'training-section': return TRAINING_SECTIONS[id] ? { href: `get-trained/#${id}`, title: TRAINING_SECTIONS[id][0], note: TRAINING_SECTIONS[id][1] } : null;
    case 'jobtype': { const t = find(ctx.jobTypes?.types); return t ? { href: `jobs/${t.id}/`, title: `${t.name} jobs at Hill`, note: t.intro } : null; }
    case 'openings': { const t = find(ctx.jobTypes?.types); return t ? { href: `openings/?type=${t.id}`, title: `Current ${t.name.charAt(0).toLowerCase()}${t.name.slice(1)} openings`, note: '' } : null; }
    case 'employer': { const e = find(ctx.employers); return e ? { href: `employers/${e.id}/`, title: e.name, note: e.description } : null; }
    case 'page': { const pg = (ctx.pages || START_PAGES)[id]; return pg ? { href: pg[0], title: pg[1], note: '' } : null; }
    default: return null;
  }
}

/** Checks data/paths.json: ids, labels, and that every ref resolves. */
export function validatePaths(file, ctx) {
  const errors = [];
  const paths = file?.paths;
  if (!Array.isArray(paths) || !paths.length) return ['"paths" must be a non-empty list'];
  const seen = new Set();
  for (const p of paths) {
    const at = `path "${p?.id}"`;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p?.id || '') || seen.has(p.id)) errors.push(`${at}: missing, bad or duplicate id`);
    seen.add(p?.id);
    if (!isText(p?.label, 40)) errors.push(`${at}: label is required (40 characters max)`);
    if (p?.href !== undefined) {
      if (!/^[a-z-]+\/$/.test(p.href) || !Object.values(ctx.pages || START_PAGES).some((x) => x[0] === p.href)) errors.push(`${at}: href must be one of the site's pages, like "cleared/"`);
      continue;
    }
    if (!isText(p?.title, 70) || !isText(p?.intro, 200)) errors.push(`${at}: title (≤70) and intro (≤200) are required`);
    if (p?.vetOwned !== undefined && p.vetOwned !== true) errors.push(`${at}: vetOwned, if set, must be true (shows the veteran-owned employers)`);
    if (p?.helpFirst !== undefined && p.helpFirst !== true) errors.push(`${at}: helpFirst, if set, must be true (shows data/veteran-help.json)`);
    if (!Array.isArray(p?.items) || p.items.length < 3) { errors.push(`${at}: needs at least 3 items`); continue; }
    for (const it of p.items) {
      if (!resolveRef(it?.ref, ctx)) errors.push(`${at}: "${it?.ref}" doesn't match anything on the site`);
      if (it?.note !== undefined && !isText(it.note, 200)) errors.push(`${at}: note for "${it?.ref}" must be text (≤200)`);
      if (it?.stage !== undefined && !isText(it.stage, 40)) errors.push(`${at}: stage on "${it?.ref}" must be a short heading (≤40)`);
    }
    if (p.items.some((it) => it?.stage !== undefined)) {
      if (p.items[0]?.stage === undefined) errors.push(`${at}: the first item needs a stage, since later items have one`);
      const titles = p.items.filter((it) => it?.stage !== undefined).map((it) => String(it.stage).toLowerCase());
      if (new Set(titles).size !== titles.length) errors.push(`${at}: each stage heading can be used once`);
    }
  }
  return errors;
}

/** Down-pointing arrow for the hero dropdown buttons; turns over when the menu is open. */
export const CHEVRON = '<svg class="chev" aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="18" height="18"><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** The "Start here" dropdown button under the home search box: one item per situation. */
export function renderStartRow(paths, prefix = './') {
  if (!paths?.length) return '';
  return `<details class="menu" id="start-menu"><summary class="menu-btn menu-btn-primary">Start Here${CHEVRON}</summary><div class="menu-panel"><p class="menu-head">Where are you starting from?</p><ul class="menu-list">${paths
    .map((p) => `<li><a class="start-chip" href="${prefix}${esc(p.href || `start/${p.id}/`)}">${esc(p.label)}</a></li>`)
    .join('')}</ul></div></details>`;
}

export function renderStart(p, paths, ctx, base, site, template) {
  const root = site.siteUrl.replace(/\/$/, '');
  const prefix = '../../';
  const item = (it) => {
    const r = resolveRef(it.ref, ctx);
    const note = it.note ?? r.note;
    const href = r.ext ? r.href : `${prefix}${r.href}`;
    // Help offices show how to reach them right on the Start page (Dec 25, 2026).
    const contact = r.contact ? `<dl class="res-facts start-contact">${contactRows(r.contact)}</dl>` : '';
    return `    <li><a href="${esc(href)}"${r.ext ? ' target="_blank" rel="noopener"' : ''}>${esc(r.title)}${r.ext ? NEW_TAB : ''}</a>${note ? `<p>${esc(note)}</p>` : ''}${contact}</li>`;
  };
  const list = renderStartList(p.items, item);
  const vetOwned = p.vetOwned ? renderVetOwned(ctx.employers || [], prefix) : '';
  const helpFirst = p.helpFirst ? renderHelpFirst(ctx.veteranHelp?.help) : '';
  const others = paths.filter((x) => x.id !== p.id).map((x) => `      <li><a href="${prefix}${esc(x.href || `start/${x.id}/`)}">${esc(x.label)}</a></li>`).join('\n');
  const canonical = `${root}/start/${p.id}/`;
  return fill(template, {
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    title: esc(`${p.title} · ${site.siteName}`),
    ogTitle: esc(`${p.title}: jobs at ${base.name}`),
    description: esc(clip(`${p.intro} Free links to training, hiring help and current openings near ${base.name}, Utah.`, 160)),
    canonical: esc(canonical),
    ogImage: esc(`${root}/assets/og.png`),
    breadcrumbs: JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: site.siteName, item: `${root}/` },
        { '@type': 'ListItem', position: 2, name: p.title, item: canonical },
      ],
    }).replace(/</g, '\\u003c'),
    label: esc(p.label),
    heading: esc(p.title),
    intro: esc(p.intro),
    helpFirst,
    list,
    vetOwned,
    others,
  });
}

/**
 * A Start page's items: one numbered list, or, when items carry a "stage" (the first item of each stage
 * names it), one short headed list per stage, numbered from 1 in each (Dec 25, 2026: the veteran page
 * reads as still serving, free help, then applying).
 */
export function renderStartList(items, item) {
  if (!items.some((it) => it.stage)) return `  <h2 class="sr-only">Where to start</h2>\n  <ol class="start-list">\n${items.map(item).join('\n')}\n  </ol>\n`;
  const stages = [];
  for (const it of items) {
    if (it.stage) stages.push({ title: it.stage, items: [] });
    stages[stages.length - 1].items.push(it);
  }
  return stages.map((st, i) => `  <section class="start-stage" aria-labelledby="h-stage-${i + 1}">
    <h2 id="h-stage-${i + 1}">${esc(st.title)}</h2>
    <ol class="start-list">
${st.items.map(item).join('\n')}
    </ol>
  </section>
`).join('');
}

/** The veteran Start page's short list of SBA-certified veteran-owned employers (plain links; works without JavaScript). */
export function renderVetOwned(employers, prefix = '../../') {
  const list = employers.filter((e) => e.vetOwned).sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  if (!list.length) return '';
  const checked = list.map((e) => e.vetOwned.checked).sort()[0];
  return `  <section aria-labelledby="h-vet-owned">
    <h2 id="h-vet-owned">Veteran-Owned Companies at Hill</h2>
    <p>${list.length} employers on this site are certified by the SBA as veteran-owned small businesses. Anyone can apply to them.</p>
    <ul class="vet-owned">
${list.map((e) => `      <li><a href="${prefix}employers/${esc(e.id)}/">${esc(e.name)}</a> <span class="vo-cert">${esc(VET_CERTS[e.vetOwned.cert])}</span></li>`).join('\n')}
    </ul>
    <p class="note">From <a href="https://search.certifications.sba.gov/" target="_blank" rel="noopener">SBA's certification search${NEW_TAB}</a>, checked ${verifiedLabel(checked)}.</p>
    <p class="vo-more"><a href="${prefix}?owner=vet#results">Show them in the employer list →</a></p>
  </section>
`;
}

/** Current openings on a job type's page: matching titles from the employers it lists (job records only). */
export function jobTypeOpenings(t, allEmployers, jobs) {
  if (!jobs) return [];
  const ok = jobTypeMatcher(t);
  return jobTypeEmployers(t, allEmployers).flatMap(({ e }) => (jobs[e.id] || []).filter((j) => ok(j.title)));
}

/** "38 openings, 6 new this week" (or '' with none). */
function openingsText(list, today, historyStarted) {
  if (!list.length) return '';
  const fresh = today ? list.filter((j) => isNew(j, today, historyStarted)).length : 0;
  return `${list.length} opening${list.length === 1 ? '' : 's'}${fresh ? `, ${fresh} new this week` : ''}`;
}

/** The /jobs/ index: every job type, grouped, with how many employers hire for it and how many openings are live. */
export function renderJobsIndex(jobTypes, base, allEmployers, site, template, jobs = null, today = null, historyStarted = null, missions = null) {
  const root = site.siteUrl.replace(/\/$/, '');
  const label = `${base.name}, ${STATE_NAMES[base.state] || base.state}`;
  const item = (t) => {
    const open = openingsText(jobTypeOpenings(t, allEmployers, jobs), today, historyStarted);
    return `      <li><a href="./${esc(t.id)}/">${esc(titleCase(t.name))}</a> <span class="jt-n">${countText(jobTypeEmployers(t, allEmployers).length)}${open ? ` · ${open}` : ''}</span></li>`;
  };
  const groups = Object.entries(jobTypes.groups)
    .map(([g, title]) => [g, title, jobTypes.types.filter((t) => t.group === g)])
    .filter(([, , list]) => list.length)
    .map(([g, title, list]) => `  <section aria-labelledby="jg-${esc(g)}">
    <h2 id="jg-${esc(g)}">${esc(title)}</h2>
    <ul class="jt-index">
${list.map(item).join('\n')}
    </ul>
  </section>`)
    .join('\n');
  // Programs live here too (Dec 24, 2026): /programs/ forwards to this section, so it carries that
  // page's opening counts and its note on how employers are matched to a program.
  const programItem = (m) => {
    const open = jobs ? missionOpenings(m, jobs, allEmployers, jobTypes, today, historyStarted) : [];
    const fresh = open.filter((r) => r.isNew).length;
    const extra = open.length ? ` · ${open.length} opening${open.length === 1 ? '' : 's'} name it${fresh ? `, ${fresh} new this week` : ''}` : '';
    return `      <li><a href="../programs/${esc(m.id)}/">${esc(titleCase(m.name))}</a> <span class="jt-n">${countText(missionEmployers(m, allEmployers).length)}${extra}</span></li>`;
  };
  const programs = missions?.missions?.length
    ? `\n  <section id="programs" aria-labelledby="jg-programs">
    <h2 id="jg-programs">Or browse programs</h2>
    <p>Looking for work on a certain aircraft or mission?</p>
    <ul class="jt-index">
${missions.missions.map(programItem).join('\n')}
    </ul>
    <p class="note">An employer is listed under a program when its own public description or job roles name it. Opening counts only include titles that name the program; many program jobs don't, so check each employer too.</p>
  </section>`
    : '';
  const checked = jobs && today
    ? `  <p class="note">Opening counts come from each employer's careers site and USAJOBS, checked <time datetime="${esc(today)}">${dateLabel(today)}</time>. Some employers' sites can't be read automatically, so check the employer pages too.</p>\n`
    : '';
  return fill(template, {
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    baseLabel: esc(label),
    canonical: esc(`${root}/jobs/`),
    ogImage: esc(`${root}/assets/og.png`),
    description: esc(clip(`Jobs at ${label} by type (aircraft mechanic, LO coatings, engineering, IT and cyber, logistics) or by program (Sentinel, F-35, F-16, A-10), with every employer for each.`, 160)),
    groups: groups + programs + checked,
  });
}

// ---------- Jobs by program (/programs/ and /programs/<id>/, data/missions.json) ----------
// "Missions" in code so they aren't confused with data/programs.json ("More ways to find Hill jobs").

export const missionPath = (m) => `/programs/${m.id}/`;
const MISSION_KEYS = ['id', 'name', 'short', 'intro', 'match', 'exclude', 'titles', 'related'];
const MAX_MISSION_OPENINGS = 25;

const anyOf = (patterns) => {
  const rs = (patterns || []).map((p) => new RegExp(p, 'i'));
  return (text) => rs.some((r) => r.test(text));
};

/** Hill employers on a program's page, A–Z, each with its roles that name the program. */
export function missionEmployers(m, employers) {
  const yes = anyOf(m.match);
  const no = anyOf(m.exclude);
  const ok = (s) => yes(s) && !no(s);
  return employers
    .filter((e) => e.base === 'hill')
    .filter((e) => ok(e.description) || e.roles.some(ok))
    .map((e) => ({ e, roles: e.roles.filter(ok) }))
    .sort((a, b) => a.e.name.localeCompare(b.e.name, 'en', { sensitivity: 'base', numeric: true }));
}

/** Programs that list this employer (for links on its page). */
export function missionsFor(e, missions) {
  return (missions?.missions || []).filter((m) => missionEmployers(m, [e]).length > 0);
}

/** Current openings whose titles name the program, newest first (any Hill employer). */
export function missionOpenings(m, jobsById, employers, jobTypes, today, historyStarted = null) {
  const ok = anyOf(m.titles);
  return openingRows(jobsById, employers, jobTypes, today, historyStarted).filter((r) => ok(r.job.title));
}

/** Problems with data/missions.json. */
export function validateMissions(file, employers = []) {
  const errors = [];
  const list = Array.isArray(file?.missions) ? file.missions : [];
  if (!list.length) return ['missions must be a non-empty array'];
  const ids = new Set();
  for (const [i, m] of list.entries()) {
    const at = `missions[${i}]${m?.id ? ` (${m.id})` : ''}`;
    for (const k of Object.keys(m || {})) if (!MISSION_KEYS.includes(k)) errors.push(`${at}: unknown field "${k}"`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m?.id || '')) errors.push(`${at}: id must be lowercase-with-dashes`);
    else if (ids.has(m.id)) errors.push(`${at}: duplicate id`);
    ids.add(m?.id);
    if (!isText(m?.name, 60)) errors.push(`${at}: name is required (60 characters max)`);
    if (!isText(m?.short, 30)) errors.push(`${at}: short is required (30 characters max)`);
    if (!isText(m?.intro, 600)) errors.push(`${at}: intro is required (600 characters max)`);
    // No dollar figures or contract values on program pages (same rule as the rest of the site).
    if (/\$\s?\d|\bbillion\b|\bmillion\b/i.test(m?.intro || '')) errors.push(`${at}: intro must not contain dollar figures`);
    for (const key of ['match', 'exclude', 'titles']) {
      if (!Array.isArray(m?.[key])) { errors.push(`${at}: ${key} must be an array`); continue; }
      for (const p of m[key]) {
        try { new RegExp(p, 'i'); } catch { errors.push(`${at}: ${key} pattern "${p}" is not a valid regular expression`); }
      }
    }
    if (!m?.match?.length) errors.push(`${at}: needs at least one match pattern`);
    if (!m?.titles?.length) errors.push(`${at}: needs at least one titles pattern`);
    if (!Array.isArray(m?.related)) errors.push(`${at}: related must be an array`);
  }
  for (const m of list) for (const r of m.related || []) if (!ids.has(r)) errors.push(`${m.id}: related "${r}" is not a program`);
  if (!errors.length) for (const m of list) if (missionEmployers(m, employers).length < 2) errors.push(`${m.id}: lists fewer than 2 employers`);
  return errors;
}

/** One program's page: who works on it at Hill (and why they're listed), plus live openings that name it. */
export function renderMission(m, file, base, allEmployers, site, template, jobsById = null, jobTypes = null, today = null, historyStarted = null) {
  const root = site.siteUrl.replace(/\/$/, '');
  const label = `${base.name}, ${STATE_NAMES[base.state] || base.state}`;
  const prefix = '../../';
  const rows = missionEmployers(m, allEmployers);
  const openings = jobsById ? missionOpenings(m, jobsById, allEmployers, jobTypes, today, historyStarted) : [];
  const n = openings.length;
  const fresh = openings.filter((r) => r.isNew).length;
  const shortName = esc(m.short);

  const openSection = n
    ? `  <section aria-labelledby="h-open">
    <h2 id="h-open">Openings that name ${shortName}</h2>
    <p class="jt-summary"><strong>${n}</strong> current opening${n === 1 ? '' : 's'} near Hill name${n === 1 ? 's' : ''} ${shortName} in the title${today ? `, checked <time datetime="${esc(today)}">${dateLabel(today)}</time>` : ''}.${fresh ? ` ${fresh} new this week.` : ''}</p>
    <ul class="op-list">
${openings.slice(0, MAX_MISSION_OPENINGS).map((r) => renderOpeningRow(r, prefix)).join('\n')}
    </ul>${n > MAX_MISSION_OPENINGS ? `\n    <p class="note">Plus ${n - MAX_MISSION_OPENINGS} more. <a href="${prefix}openings/">See every opening →</a></p>` : ''}
    <p class="note">Many jobs on this program don't name it in the title, so check each employer below too.</p>
${savedLink(prefix)}
  </section>
`
    : `  <p class="note">No current opening titles name ${shortName}${today ? ` (checked ${dateLabel(today)})` : ''}. Many jobs on this program don't say so in the title, so check each employer below.</p>
`;

  const cards = rows.map(({ e, roles }) => {
    const live = jobsById?.[e.id]?.length || 0;
    const what = `<p class="desc">${esc(e.description)}</p>${roles.length ? `\n<p class="jt-roles"><span class="jt-label">Roles:</span> ${roles.map(esc).join(', ')}</p>` : ''}`;
    const open = live
      ? `\n<p class="jt-open"><a href="${prefix}openings/?employer=${encodeURIComponent(e.id)}">${live} opening${live === 1 ? '' : 's'} near Hill now</a> (all their jobs, not only this program)</p>`
      : '';
    return `<li><article class="card" aria-labelledby="pg-${esc(e.id)}">
<div class="card-top"><span class="badge badge-${esc(e.type)}">${esc(LABELS.types[e.type])}</span></div>
<h2 id="pg-${esc(e.id)}"><a class="card-name" href="${prefix}employers/${esc(e.id)}/">${esc(e.name)}</a></h2>
${what}${open}
<div class="card-actions">
${boardNoticeLine(e)}<a class="btn-jobs btn-quiet" href="${esc(e.jobsUrl)}" target="_blank" rel="noopener" data-employer="${esc(e.id)}">View Jobs<span class="sr-only"> at ${esc(e.name)}</span>${NEW_TAB}</a>
</div>
</article></li>`;
  });

  const byId = new Map(file.missions.map((x) => [x.id, x]));
  const related = (m.related || []).map((id) => byId.get(id)).filter(Boolean);
  const relatedHtml = related.length
    ? `
  <section aria-labelledby="h-related">
    <h2 id="h-related">Related programs</h2>
    <ul class="jt-related">
${related.map((r) => `      <li><a href="../${esc(r.id)}/">${esc(r.short)} jobs</a></li>`).join('\n')}
    </ul>
    <p><a href="../">All programs →</a></p>
  </section>
`
    : `\n  <p><a href="../">All programs →</a></p>\n`;

  const canonical = `${root}${missionPath(m)}`;
  const breadcrumbs = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.siteName, item: `${root}/` },
      { '@type': 'ListItem', position: 2, name: 'Job types and programs', item: `${root}/jobs/` },
      { '@type': 'ListItem', position: 3, name: `${m.short} jobs`, item: canonical },
    ],
  }).replace(/</g, '\\u003c');

  return fill(template, {
    nudge: renderNudge(site, '../../'),
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    title: esc(`${m.short} jobs at ${base.name}, ${base.state} · ${site.siteName}`),
    ogTitle: esc(`${m.short} jobs at ${label}`),
    description: esc(clip(`${m.short} jobs at ${base.name}: ${countText(rows.length)} that work on ${m.short} at Hill, current openings and direct links to apply.`, 160)),
    canonical: esc(canonical),
    ogImage: esc(`${root}/assets/og.png`),
    breadcrumbs,
    name: esc(m.name),
    short: shortName,
    baseLabel: esc(label),
    baseName: esc(base.name),
    count: countText(rows.length),
    intro: esc(m.intro),
    openings: openSection,
    cards: cards.join('\n'),
    related: relatedHtml,
  });
}

/** The /programs/ index: every program with its employer count and openings that name it. */
/**
 * /programs/ forwards to the program list on /jobs/ (Dec 24, 2026): the two lists were the same, so the
 * program pages (/programs/<id>/) stay and the index became one section of Jobs by type or program.
 * Not indexed, no analytics, and the visible link works without the refresh.
 */
export function renderProgramsForward(site) {
  const root = site.siteUrl.replace(/\/$/, '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Jobs by program · ${esc(site.siteName)}</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${esc(root)}/jobs/">
<meta http-equiv="refresh" content="0; url=../jobs/#programs">
<meta name="color-scheme" content="light dark">
<link rel="icon" href="../assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="../assets/styles.css">
</head>
<body>
<main id="main" class="wrap prose">
  <h1>Programs</h1>
  <p>Programs are now listed with jobs by type: <a href="../jobs/#programs">Job types and programs</a>.</p>
</main>
</body>
</html>
`;
}

// ---------- email signup (beehiiv) ----------

/**
 * Footer signup: a button to the beehiiv subscribe page (no third-party script on the site).
 * Shown once data/site.json newsletter.subscribeUrl is set. data-signup tells GA4 which spot was clicked.
 */
export function renderSignupFooter(site, prefix = './') {
  if (!newsletterReady(site)) return '';
  return `<section class="signup" aria-labelledby="signup-title">
      <h2 class="signup-title" id="signup-title">Get the Tuesday email</h2>
      <p class="signup-lead">New jobs near Hill, one employer to know, a get-hired tip and upcoming job fairs. Free, once a week.</p>
      <p class="signup-row"><a class="btn-signup" href="${esc(subscribeLink(site, 'footer'))}" target="_blank" rel="noopener" data-signup="footer">Sign Up Free<span class="sr-only"> (opens in new tab)</span></a></p>
      <p class="signup-fine">Signup is on beehiiv, our email service. You'll confirm by email first, and every email has an unsubscribe link. <a href="${prefix}privacy/">Privacy</a></p>
    </section>`;
}

/**
 * The signup card at the top of the News, Building at Hill, Hiring report and Job fairs pages: what's
 * in the email, then one big button. '' until the newsletter is set up. `employerCount` makes the jobs
 * line concrete. `follow` words it for people who aren't job hunting: they came to see what's changing
 * at Hill, so that leads and the job list comes second. Every line must be something each email has.
 */
export function renderSignupCard(site, placement, prefix = '../', employerCount = 0, { follow = false } = {}) {
  if (!newsletterReady(site)) return '';
  const openings = employerCount ? `New job openings from ${employerCount} employers near Hill` : 'New job openings near Hill';
  // One name for the email everywhere (Dec 27, 2026): "the Tuesday email". `follow` only changes the lines.
  const title = 'Get the Tuesday email';
  const lines = follow
    ? ['One building project each week: what it is and when it opens', `${openings}, for you or someone you know`, 'Job fairs and hiring events coming up']
    : [openings, "What's being built at Hill, and the jobs it brings", 'Job fairs and hiring events coming up'];
  return `  <section class="signup-card" aria-labelledby="signup-card-title">
    <div class="signup-card-head"><img class="signup-card-logo" src="${prefix}assets/favicon.svg" alt="" width="52" height="52"><h2 id="signup-card-title">${title}</h2></div>
    <ul class="signup-card-list">
${lines.map((l) => `      <li>${l}</li>`).join('\n')}
    </ul>
    <p class="signup-card-row"><a class="btn-signup" href="${esc(subscribeLink(site, placement))}" target="_blank" rel="noopener" data-signup="${esc(placement)}">Sign Up Free <span aria-hidden="true">→</span><span class="sr-only"> (opens in new tab)</span></a></p>
    <p class="signup-fine">One email a week, on Tuesdays. Free, and every email has an unsubscribe link. <a href="${prefix}privacy/">Privacy</a></p>
  </section>
`;
}

/** How many Hill openings are new (first seen or posted in the last NEW_DAYS days), as on /openings/. */
export function newOpeningCount(jobsById, employers, today, historyStarted = null) {
  if (!today || !jobsById) return 0;
  const hill = new Set((employers || []).filter((e) => e.base === 'hill').map((e) => e.id));
  let n = 0;
  for (const [id, jobs] of Object.entries(jobsById)) {
    if (!hill.has(id)) continue;
    for (const job of jobs || []) if (isNew(job, today, historyStarted)) n++;
  }
  return n;
}

/**
 * The "came back from a job link" offer (§7a): assets/nudge.js waits until someone opens an employer's
 * jobs (any a[data-employer]) and comes back to the tab, then shows a small bar, once per 30 days,
 * linking the subscribe page with utm_campaign=return-prompt. No markup without JavaScript; '' until
 * the newsletter is set up.
 */
export function renderNudge(site, prefix = '../') {
  if (!newsletterReady(site)) return '';
  return `<script src="${prefix}assets/nudge.js" data-href="${esc(subscribeLink(site, 'return-prompt'))}" defer></script>`;
}

/** "Aircraft mechanic" -> "aircraft mechanic", but "IT, network…" and "NDI & …" keep their capitals. */
export function lowerFirst(s) {
  const str = String(s ?? '');
  return /^[A-Z][a-z]/.test(str) ? str.charAt(0).toLowerCase() + str.slice(1) : str;
}

/** The job-type signup's heading and lead (also used by openings.js through data attributes). */
export function typeSignupText(type) {
  if (!type) {
    return {
      title: 'Get New Hill Jobs Every Tuesday',
      lead: 'The free Tuesday email lists the week’s new openings near Hill, with a link to the new ones in each kind of work.',
    };
  }
  return {
    title: `Get New ${titleCase(type.name)} Jobs Every Tuesday`,
    lead: `The free Tuesday email lists the week’s new openings near Hill, with a link to the new ${lowerFirst(type.name)} jobs whenever there are some.`,
  };
}

/**
 * The signup card on each job-type page and under the first openings on /openings/: the same Tuesday
 * email, worded for one kind of work. Everyone gets one email; its "New jobs by type" list links each
 * type's openings (§7a), so the card promises that and nothing more. '' until the newsletter is set up.
 * The UTM campaign says which job type a signup came from ("type-aircraft-mechanic"). On /openings/
 * (type null) openings.js rewords the card and retags the link when someone picks a job type.
 */
export function renderTypeSignup(site, placement, prefix = '../', type = null, { newCount = 0 } = {}) {
  if (!newsletterReady(site)) return '';
  const { title, lead } = typeSignupText(type);
  // A real number from today's build ("118 new openings near Hill in the last 7 days"), kept in its own
  // line so openings.js can reword the lead without touching it.
  const count = Number.isInteger(newCount) && newCount > 0
    ? `    <p class="signup-count"><strong>${newCount} new ${newCount === 1 ? 'opening' : 'openings'}</strong> near Hill in the last ${NEW_DAYS} days.</p>\n`
    : '';
  return `  <section class="signup-card type-signup" aria-labelledby="type-signup-title" data-type-signup data-placement="${esc(placement)}">
    <div class="signup-card-head"><img class="signup-card-logo" src="${prefix}assets/favicon.svg" alt="" width="52" height="52"><h2 id="type-signup-title">${esc(title)}</h2></div>
    <p class="type-signup-lead">${esc(lead)}</p>
${count}    <p class="signup-card-row"><a class="btn-signup" href="${esc(subscribeLink(site, placement))}" target="_blank" rel="noopener" data-signup="${esc(placement)}">Sign Up Free <span aria-hidden="true">→</span><span class="sr-only"> (opens in new tab)</span></a></p>
    <p class="signup-fine">One email a week, on Tuesdays. Free, and every email has an unsubscribe link. <a href="${prefix}privacy/">Privacy</a></p>
  </section>
`;
}

/**
 * "Got hired?" block (Career moves only since Dec 27, 2026; it was also on Openings): keep the email coming, and offer to answer a job
 * seeker's question. Offers arrive through the About page's form as "I work at Hill and can help a job seeker".
 */
export function renderGotHired(site, prefix = '../') {
  const help = contactReady(site) ? listingLink(site, prefix, 'insider') : null;
  if (!help && !newsletterReady(site)) return '';
  return `<aside class="got-hired" aria-labelledby="got-hired-title">
    <h2 id="got-hired-title">Got hired? Help the next person</h2>
${newsletterReady(site) ? `    <p>Keep getting the Tuesday email, and forward it when you see a job that fits someone you know. <a href="${esc(subscribeLink(site, 'got-hired'))}" target="_blank" rel="noopener" data-signup="got-hired">Sign up free${NEW_TAB}</a>.</p>\n` : ''}${help ? `    <p>Already work at Hill? If you'd answer a question from someone trying to get in, <a href="${esc(help.href)}">tell me what kind of work you do</a>. Use a personal email, and share only what's public.</p>\n` : ''}  </aside>`;
}

/** Full state names for the label at the top of a base's page ("Hill AFB, Utah"). */
const STATE_NAMES = { UT: 'Utah' };

// ---------- "Contact Us" contact form (Web3Forms) ----------

export const WEB3FORMS_ACTION = 'https://api.web3forms.com/submit';
const WEB3FORMS_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** True once data/site.json has a Web3Forms access key. Web3Forms emails each message to the key's account. */
export const contactReady = (site) => WEB3FORMS_KEY.test(site?.contact?.web3formsKey || '');

// ---- Google Analytics 4 (site.analyticsId; null = no tag). gtag.js only: never also the GTM container. ----
const GA4_ID = /^G-[A-Z0-9]{4,20}$/;

export function validateAnalytics(site) {
  const id = site?.analyticsId;
  return id != null && !GA4_ID.test(id) ? ['analyticsId should be a GA4 measurement ID like G-XXXXXXXXXX, or null'] : [];
}

/** The GA4 tag, placed immediately after <head> on every indexable page (not /thanks/). */
export function renderAnalytics(site) {
  const id = site?.analyticsId;
  if (!id || !GA4_ID.test(id)) return '';
  return `<script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', '${id}');
  // "View jobs" clicks: which employer, from which kind of page. Links carry data-employer.
  (function () {
    function send(e) {
      var s = e.target && e.target.closest ? e.target.closest('a[data-signup]') : null;
      if (s && !(e.type === 'auxclick' && e.button !== 1)) gtag('event', 'newsletter_signup_click', { placement: s.getAttribute('data-signup'), transport_type: 'beacon' });
      var sp = e.target && e.target.closest ? e.target.closest('a[data-sponsor]') : null;
      if (sp && !(e.type === 'auxclick' && e.button !== 1)) gtag('event', 'sponsor_click', { sponsor_id: sp.getAttribute('data-sponsor'), placement: sp.getAttribute('data-placement'), transport_type: 'beacon' });
      var a = e.target && e.target.closest ? e.target.closest('a[data-employer]') : null;
      if (!a || (e.type === 'auxclick' && e.button !== 1)) return;
      var parts = location.pathname.split('/').filter(Boolean);
      var jobType = parts[0] === 'jobs' && parts.length === 2 ? parts[1] : undefined;
      var q = new URLSearchParams(location.search).get('q');
      gtag('event', 'view_jobs', {
        employer_id: a.getAttribute('data-employer'),
        link_type: a.getAttribute('data-link') || 'jobs',
        page_type: !parts.length ? 'home' : parts[0] === 'employers' ? (parts.length === 1 ? 'directory' : 'employer') : jobType ? 'job_type' : parts[0] === 'programs' ? 'program' : parts[0] === 'openings' || parts[0] === 'cleared' || parts[0] === 'future-jobs' ? parts[0] : 'other',
        job_type: jobType,
        search_term: q ? q.slice(0, 100) : undefined,
        transport_type: 'beacon'
      });
    }
    document.addEventListener('click', send);
    document.addEventListener('auxclick', send);
  })();
</script>
`;
}

// ---- Security: Content-Security-Policy and Referrer-Policy as <meta> tags ----
// GitHub Pages can't send custom response headers, so the policy rides in each page's <head>.
// Inline scripts are allowed by their SHA-256 hash only, so injected markup can't run code.
// The Google domains are the ones Google documents for GA4 (with Google signals).
const GA_HOSTS = 'https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com https://*.g.doubleclick.net https://*.google.com';

export function cspPolicy(html) {
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
  // Pages without the GA tag (e.g. /thanks/) don't allow any Google hosts.
  const ga = html.includes('googletagmanager.com/gtag/js');
  const gaScript = ga ? ' https://www.googletagmanager.com' : '';
  const gaHosts = ga ? ` ${GA_HOSTS}` : '';
  return [
    "default-src 'self'",
    `script-src 'self'${gaScript} ${[...new Set(hashes)].join(' ')}`.trim(),
    "style-src 'self'",
    `img-src 'self' data:${gaHosts}`,
    `connect-src 'self' https://api.web3forms.com${gaHosts}`,
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://api.web3forms.com",
    'upgrade-insecure-requests',
  ].join('; ');
}

/**
 * The footer's bottom line on every page: "© <year> Work At Hill", the year taken from the build date in
 * Mountain Time, so it rolls over on its own at the first build of January.
 */
export function withFooterBase(html, year = mountainDate(new Date()).slice(0, 4)) {
  if (html.includes('class="foot-base"')) return html;
  return html.replace(/(<footer class="site-footer">[\s\S]*?<\/nav>\n)(  <\/div>\n<\/footer>)/, `$1    <p class="foot-base">© ${esc(year)} Work At Hill</p>\n$2`);
}

/** Puts charset first, then the CSP and referrer tags, ahead of every script (including GA). */
export function withSecurityMeta(html) {
  html = titleCaseHtml(html); // every finished page: Title Case for titles, menus and nav links
  html = withFooterBase(html);
  const head = html.match(/<head>\n([\s\S]*?)<meta charset="utf-8">\n/);
  if (!head) throw new Error('page has no <head> followed by <meta charset="utf-8">');
  const meta = `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${esc(cspPolicy(html))}">\n<meta name="referrer" content="strict-origin-when-cross-origin">\n`;
  return html.replace(head[0], `<head>\n${meta}${head[1]}`);
}

// ---- IndexNow (site.indexNowKey; null = off). The key file proves to search engines that pings come from this site. ----
const INDEXNOW_KEY = /^[A-Za-z0-9-]{8,128}$/;

export function validateIndexNow(site) {
  const key = site?.indexNowKey;
  return key != null && !INDEXNOW_KEY.test(key) ? ['indexNowKey should be 8–128 letters, digits or dashes, or null'] : [];
}

/** { name, body } of the key file served at the site root, or null when IndexNow is off. */
export function indexNowKeyFile(site) {
  const key = site?.indexNowKey;
  return key && INDEXNOW_KEY.test(key) ? { name: `${key}.txt`, body: key } : null;
}

export function validateContact(site) {
  const key = site?.contact?.web3formsKey;
  return key != null && !WEB3FORMS_KEY.test(key) ? ['web3formsKey should look like xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx'] : [];
}

/**
 * Footer contact form. A plain HTML post works without JavaScript: Web3Forms emails the
 * message and redirects to /thanks/. app.js sends it in the background instead and shows the result inline.
 */
export function renderContact(site, prefix = './') {
  if (!contactReady(site)) return '';
  const root = site.siteUrl.replace(/\/$/, '');
  // Closed, one line and a "Contact Us" button; open, the form.
  return `<details class="contact-peek" id="contact">
    <summary class="contact-toggle"><span class="contact-toggle-text">Questions, ideas or a correction?</span> <span class="btn-contact">Contact Us${CHEVRON}</span></summary>
    <form class="contact" id="contact-form" action="${WEB3FORMS_ACTION}" method="post" aria-labelledby="contact-title">
      <h2 class="signup-title" id="contact-title">Contact Us</h2>
      <p class="signup-lead">Send a message.</p>
      <input type="hidden" name="access_key" value="${esc(site.contact.web3formsKey)}">
      <input type="hidden" name="subject" value="New message from ${esc(new URL(root).host)}">
      <input type="hidden" name="from_name" value="${esc(site.siteName)}">
      <input type="hidden" name="redirect" value="${esc(root)}/thanks/">
      <input type="checkbox" name="botcheck" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="contact-row">
        <p class="field"><label for="contact-name">Name</label><input id="contact-name" name="name" required autocomplete="name" maxlength="100"></p>
        <p class="field"><label for="contact-email">Email</label><input id="contact-email" type="email" name="email" required autocomplete="email" inputmode="email" maxlength="200"></p>
      </div>
      <p class="field"><label for="contact-message">Message</label><textarea id="contact-message" name="message" required rows="5" maxlength="4000"></textarea></p>
      <button type="submit" class="btn-signup">Send Message</button>
      <p class="contact-status" id="contact-status" role="status" aria-live="polite"></p>
      <p class="signup-fine">Your email is used only to reply to you. <a href="${prefix}privacy/">Privacy</a></p>
    </form>
    </details>`;
}

/** Request types on the About page's listing form: [value in the URL, label in the menu and the email]. */
export const LISTING_TOPICS = [
  ['add', 'Add my company'],
  ['fix', 'Fix a listing'],
  ['remove', 'Remove a listing'],
  ['resume', 'List my resume service'],
  ['event', 'Add an event'],
  ['partner', 'Link to or partner with the site'],
  ['insider', 'I work at Hill and can help a job seeker'],
  ['other', 'Something else'],
];

/**
 * The About page's listing form (recruiters, employers, partners). Same Web3Forms inbox as Let's
 * Connect. A plain post, so it works without JavaScript; about.html's script only fills in the
 * request type and company from ?topic= and ?company=.
 */
export function renderUpdateForm(site) {
  if (!contactReady(site)) return '';
  const root = site.siteUrl.replace(/\/$/, '');
  const topics = advertiseStatus(site) === 'live' ? [...LISTING_TOPICS.slice(0, -1), ['sponsor', 'Sponsor or advertise'], LISTING_TOPICS.at(-1)] : LISTING_TOPICS;
  const options = topics.map(([v, label]) => `<option value="${esc(label)}" data-topic="${v}">${esc(label)}</option>`).join('');
  return `<form class="contact" id="update-form" action="${WEB3FORMS_ACTION}" method="post" aria-labelledby="update-title">
      <h2 class="signup-title" id="update-title">Add or fix a listing</h2>
      <p class="signup-lead">Tell me what to add or change, or how you can help. I check every request by hand, usually within a few days.</p>
      <input type="hidden" name="access_key" value="${esc(site.contact.web3formsKey)}">
      <input type="hidden" name="subject" value="Listing request from ${esc(new URL(root).host)}">
      <input type="hidden" name="from_name" value="${esc(site.siteName)}">
      <input type="hidden" name="redirect" value="${esc(root)}/thanks/">
      <input type="checkbox" name="botcheck" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      <div class="contact-row">
        <p class="field"><label for="update-topic">What's this about?</label><select id="update-topic" name="request" required>${options}</select></p>
        <p class="field"><label for="update-company">Company or organization</label><input id="update-company" name="company" autocomplete="organization" maxlength="120"></p>
      </div>
      <div class="contact-row">
        <p class="field"><label for="update-name">Your name</label><input id="update-name" name="name" required autocomplete="name" maxlength="100"></p>
        <p class="field"><label for="update-email">Your email</label><input id="update-email" type="email" name="email" required autocomplete="email" inputmode="email" maxlength="200"></p>
      </div>
      <p class="field"><label for="update-message">Details</label><textarea id="update-message" name="message" required rows="5" maxlength="4000" placeholder="For example: the right careers link, what your team does at Hill, or the event date and link."></textarea></p>
      <button type="submit" class="btn-signup">Send Request</button>
      <p class="signup-fine">Your email is used only to reply to you. <a href="../privacy/">Privacy</a></p>
    </form>`;
}

/**
 * Rob's own words and photo (data/site.json "owner"), so it's clear a real person runs the site.
 * Each part is hidden while its field is empty.
 */
export function validateOwner(site, root = ROOT) {
  const o = site?.owner;
  if (o === undefined) return [];
  const errors = [];
  if (typeof o.note !== 'string' || o.note.length > 200) errors.push('owner.note must be text, 200 characters max ("" hides it)');
  else if (MONEY.test(o.note)) errors.push('owner.note has a dollar figure');
  if (typeof o.photo !== 'string') errors.push('owner.photo must be a path in assets/ or ""');
  else if (o.photo) {
    if (!/^assets\/[a-z0-9-]+\.(jpe?g|png|webp)$/.test(o.photo)) errors.push('owner.photo must look like assets/rob-hill.jpg (lowercase, .jpg, .png or .webp)');
    else if (!existsSync(path.join(root, o.photo))) errors.push(`owner.photo: ${o.photo} isn't in the repo`);
    if (!isText(o.photoAlt, 150)) errors.push('owner.photoAlt is required with a photo (150 characters max)');
  }
  if (o.photoCaption != null && (typeof o.photoCaption !== 'string' || o.photoCaption.length > 140)) errors.push('owner.photoCaption must be text, 140 characters max');
  return errors;
}

/** The signed line under the home page tagline, or '' while owner.note is empty. */
export function renderOwnerNote(site, prefix = './') {
  const note = site?.owner?.note?.trim();
  if (!note) return '';
  return `    <p class="owner-note">${esc(note)} <span class="owner-sig">Rob Smith · <a href="${prefix}about/#who">About this site</a></span></p>\n`;
}

/** Rob's photo on the About page, or '' while owner.photo is empty. */
export function renderOwnerPhoto(site, prefix = '../') {
  const o = site?.owner;
  if (!o?.photo) return '';
  const cap = o.photoCaption?.trim();
  return `    <figure class="owner-photo"><img src="${prefix}${esc(o.photo)}" alt="${esc(o.photoAlt)}" loading="lazy" decoding="async">${cap ? `<figcaption>${esc(cap)}</figcaption>` : ''}</figure>\n`;
}

export function renderAbout(site, template, employerCount) {
  const root = site.siteUrl.replace(/\/$/, '');
  // "That hire at and around", not "hiring at": some listed employers have no opening on a given day,
  // and some work near the base rather than on it. Other sites paste this text, so it stays careful.
  const blurb = `${site.siteName} (${new URL(root).host}) is a free, independent directory of the ${employerCount} employers that hire at and around Hill AFB, with direct links to each careers page, plus job fairs, training and resume help.`;
  const subscribeUrl = newsletterReady(site) ? site.newsletter.subscribeUrl : null;
  const linkHtml = `<a href="${root}/">${site.siteName}: jobs at Hill AFB</a>`;
  const updateForm = renderUpdateForm(site);
  return fill(template, {
    chevron: CHEVRON,
    ownerPhoto: renderOwnerPhoto(site, '../'),
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    canonical: esc(`${root}/about/`),
    ogImage: esc(`${root}/assets/og.png`),
    siteUrl: esc(root + '/'),
    count: String(employerCount),
    blurb: esc(blurb),
    blurbEmail: subscribeUrl
      ? `      <p class="blurb-email">Free Tuesday email with new Hill jobs: <a href="${esc(subscribeUrl)}">${esc(subscribeUrl.replace(/^https:\/\//, ''))}</a></p>\n`
      : '',
    linkHtml: esc(linkHtml),
    updateForm: updateForm
      ? updateForm
      : '<p>A request form will be posted here soon.</p>',
    advertiseLine: advertiseStatus(site) === 'live' ? '    <p>Want to reach people looking for work at Hill? See <a href="../advertise/">how sponsor spots work</a>. Listings stay free and A–Z either way.</p>\n' : '',
  });
}

/** Link to the Saved page, shown by assets/saved.js once something is saved. */
const savedLink = (prefix) => `    <p class="saved-link" data-saved-link hidden><a href="${prefix}saved/">Your saved jobs and searches (<span data-saved-count>0</span>)</a></p>`;

/** The Saved page (/saved/): noindex and out of the sitemap, since it's different for every visitor. */
export function renderSaved(site, template) {
  return fill(template, { analytics: renderAnalytics(site), siteName: esc(site.siteName) });
}

export function renderThanks(site, template) {
  return fill(template, { siteName: esc(site.siteName) });
}

/** The 404 page: noindex, no analytics, root-absolute links so it works at any URL depth. */
export function renderNotFound(site, template) {
  return fill(template, { siteName: esc(site.siteName) });
}

const PRIVACY_CONTACT = `
  <h2>The contact and listing forms (optional)</h2>
  <ul>
    <li><strong>Which forms:</strong> the Contact Us form on the home page and the "Add or fix a listing" form on the <a href="../about/">About page</a>.</li>
    <li><strong>What's sent:</strong> what you type: your name, email address and message, plus the request type and company on the listing form. Nothing is sent until you press the send button.</li>
    <li><strong>How it's sent:</strong> <a href="https://web3forms.com/privacy" rel="noopener">Web3Forms</a>, a form service, emails your message to Work At Hill. Work At Hill keeps it in its email inbox.</li>
    <li><strong>How it's used:</strong> only to read and reply to your message. It's never added to any mailing list, sold, rented or shared.</li>
    <li><strong>Deleting it:</strong> ask in a message, and it will be deleted.</li>
  </ul>
`;

// Change this whenever the privacy page's wording changes.
export const PRIVACY_UPDATED = 'December 27, 2026';

const CONNECT_LINK = `the <a href="../#contact-form">Contact Us form</a> on the home page`;

// Shown only while signup is live, like the contact-form section.
function privacyNewsletter(contactOn) {
  const ask = contactOn ? `write to us through ${CONNECT_LINK}, or reply to any email` : 'reply to any email';
  return `
  <h2>The Tuesday email (optional)</h2>
  <ul>
    <li><strong>What's kept:</strong> your email address. When you sign up from this site, beehiiv also notes which page you came from.</li>
    <li><strong>Who keeps it:</strong> <a href="https://www.beehiiv.com/privacy" rel="noopener">beehiiv</a>, the email service that runs the signup page, stores the list and sends the email. Work At Hill never sells, rents or shares your address.</li>
    <li><strong>Confirming:</strong> after you sign up, you'll get an email asking you to confirm. Nothing is sent until you do.</li>
    <li><strong>What you get:</strong> one email a week, on Tuesdays, with new jobs near Hill, an employer spotlight, a get-hired tip and upcoming events.</li>
    <li><strong>Stopping:</strong> every email has an unsubscribe link. Unsubscribing stops all emails.</li>
    <li><strong>Deleting your data:</strong> to have your address deleted, ${ask}.</li>
  </ul>
`;
}

export function renderPrivacy(site, template, { sponsorsOn = false } = {}) {
  const newsOn = newsletterReady(site);
  const contactOn = contactReady(site);
  const short = renderAnalytics(site)
    ? ['Work At Hill uses Google Analytics, which sets cookies, to count visits and see which employer links get clicked. It never sells personal information.']
    : ['browsing Work At Hill collects nothing about you.'];
  if (newsOn) short.push('If you sign up for the weekly email, your email address is kept by our email service, beehiiv, and used only to send you that email.');
  if (contactOn) short.push("If you send a message through the Contact Us form, it's used only to reply to you.");
  const contact = [];
  if (contactOn) contact.push(`  <p>Questions, or want something deleted? Use ${CONNECT_LINK}.</p>`);
  const address = site.newsletter?.postalAddress;
  if (typeof address === 'string' && address.trim().length >= 10) contact.push(`  <p>${esc(`Work At Hill, ${address.trim()}`)}</p>`);
  if (!contact.length) contact.push('  <p>A way to contact Work At Hill will be posted here soon.</p>');
  return fill(template, {
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    canonical: esc(site.siteUrl.replace(/\/$/, '') + '/privacy/'),
    updated: PRIVACY_UPDATED,
    shortVersion: short.join(' '),
    newsletter: newsOn ? privacyNewsletter(contactOn) : '',
    contactForm: contactOn ? PRIVACY_CONTACT : '',
    resumeCheck: resumeCheckStatus(site) === 'off' ? '' : `    <li><strong>Resume checker:</strong> the job posting and resume you paste into the ${resumeCheckStatus(site) === 'live' ? '<a href="../resume-check/">resume screen checker</a>' : 'resume screen checker'} are read only by your own browser. They're never uploaded, saved or sent anywhere. ${renderAnalytics(site) ? 'Google Analytics counts that a check was run and whether it was for a contractor or federal job, nothing more.' : ''}</li>\n`.replace(' </li>', '</li>'),
    sponsors: sponsorsOn ? `    <li><strong>Sponsors:</strong> sponsor boxes are labeled "Sponsored". ${renderAnalytics(site) ? 'Google Analytics counts clicks on a sponsor\'s link (which sponsor and which kind of page), and sponsors see only that count.' : 'Sponsors get nothing about you.'} Work At Hill never shares your name, email or anything else with a sponsor.</li>\n` : '',
    changesEmail: newsOn ? ' A change that affects subscribers is also mentioned in the next weekly email.' : '',
    contact: contact.join('\n'),
  });
}

/** "Career moves at Hill" (/career-moves/): a static, sourced page like the guide. */
export function renderCareerMoves(site, template) {
  const root = site.siteUrl.replace(/\/$/, '');
  return fill(template, {
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    canonical: esc(`${root}/career-moves/`),
    ogImage: esc(`${root}/assets/og.png`),
    gotHired: renderGotHired(site),
  });
}

/**
 * Resume screen checker (/resume-check/). site.json "resumeCheck.status":
 *   "off"     not built at all
 *   "preview" built at /resume-check/ for testing: noindex, a "test version" note, and no links to it
 *             from the rest of the site (left out of the sitemap, site search and the Resume tab)
 *   "live"    indexable, in the sitemap and site search, and linked from the Resume tab
 */
export function resumeCheckStatus(site) {
  const s = site?.resumeCheck?.status;
  return s === 'preview' || s === 'live' ? s : 'off';
}
export function validateResumeCheck(site) {
  if (site?.resumeCheck === undefined) return [];
  const s = site.resumeCheck?.status;
  return ['off', 'preview', 'live'].includes(s) ? [] : [`resumeCheck.status must be "off", "preview" or "live" (got ${JSON.stringify(s)})`];
}
/** Site paths that exist only when a switch in site.json turns them on (sitemap, IndexNow). */
export function optionalPaths(site) {
  return [
    ...(resumeCheckStatus(site) === 'live' ? ['/resume-check/'] : []),
    ...(advertiseStatus(site) === 'live' ? ['/advertise/'] : []),
    ...(hiringReportStatus(site) === 'live' ? ['/hiring-report/'] : []),
  ];
}

/**
 * Sponsor page (/advertise/): who sponsors reach, the spots, the rules and rates. Built from
 * site.json "advertise" (see scripts/lib/sponsors.mjs). Audience numbers appear only when Rob
 * fills them in from Google Analytics and beehiiv; nothing is estimated.
 */
export function renderAdvertise(site, template, counts = {}) {
  const root = site.siteUrl.replace(/\/$/, '');
  const preview = advertiseStatus(site) === 'preview';
  const a = site.advertise || {};
  const n = (v) => Number(v).toLocaleString('en-US');
  const asOf = a.audience?.asOf ? ` (as of ${dateLabel(a.audience.asOf)})` : '';
  const audience = [];
  if (a.audience?.monthlyVisitors) audience.push(`<strong>${n(a.audience.monthlyVisitors)}</strong> people a month use the site${asOf}.`);
  if (a.audience?.subscribers) audience.push(`<strong>${n(a.audience.subscribers)}</strong> people get the Tuesday email${asOf}.`);
  if (counts.employers) audience.push(`They come to compare the ${n(counts.employers)} employers hiring at Hill${counts.jobTypes ? ` across ${n(counts.jobTypes)} kinds of work` : ''}, find training, and get ready to apply.`);
  if (newsletterReady(site)) audience.push('The Tuesday email goes out weekly with new jobs near Hill, an employer spotlight, a get-hired tip and upcoming job fairs.');
  const LABEL = { newsletter: 'Tuesday email', site: 'On the site', training: 'Training and resume help' };
  const rates = Array.isArray(a.rates) && a.rates.length
    ? `    <ul>\n${a.rates.map((r) => `      <li><strong>${esc(LABEL[r.placement] || r.placement)}:</strong> ${esc(r.price)}</li>`).join('\n')}\n    </ul>\n`
    : '    <p>Rates on request. Spots are limited so each sponsor gets noticed.</p>\n';
  const startLink = contactReady(site)
    ? 'Tell me what you\'d like to promote and when with the <a href="../about/?topic=sponsor#update">request form on the About page</a>. I reply within a few days.'
    : 'A way to get in touch will be posted here soon.';
  return fill(template, {
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    canonical: esc(`${root}/advertise/`),
    ogImage: esc(`${root}/assets/og.png`),
    robots: preview ? '<meta name="robots" content="noindex">\n' : '',
    preview: preview ? '  <p class="rc-preview" role="note"><strong>Draft.</strong> This page isn\'t linked from the rest of the site yet.</p>\n' : '',
    audience: audience.map((x) => `      <li>${x}</li>\n`).join(''),
    rates,
    startLink,
  });
}
export function renderResumeCheck(site, template) {
  const root = site.siteUrl.replace(/\/$/, '');
  const preview = resumeCheckStatus(site) === 'preview';
  return fill(template, {
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    canonical: esc(`${root}/resume-check/`),
    ogImage: esc(`${root}/assets/og.png`),
    robots: preview ? '<meta name="robots" content="noindex">\n' : '',
    preview: preview ? '  <p class="rc-preview" role="note"><strong>Test version.</strong> This page is still being tested and isn\'t linked from the rest of the site yet.</p>\n' : '',
  });
}

/**
 * "Who hires on the federal side at Hill": one line per federal employer on the site, each linked
 * to its own page, with its one-line description. Built from employers.json, so it stays in step
 * with the employer scans. Empty when there are none.
 */
export function renderFederalEmployers(employers = []) {
  const fed = employers.filter((e) => e.base === 'hill' && e.type === 'federal');
  if (!fed.length) return '';
  const items = fed.map((e) => {
    const d = String(e.description || '').trim();
    const line = d ? `<br>${esc(/[.!?]$/.test(d) ? d : `${d}.`)}` : '';
    return `      <li><a href="..${esc(employerPath(e))}">${esc(e.name)}</a>${line}</li>`;
  });
  return `    <h3 id="who-hires-federal">Who Hires on the Federal Side at Hill</h3>
    <p>These ${fed.length} federal employers hire for jobs at Hill. Each page says what they do and where to apply.</p>
    <ul class="fed-list">
${items.join('\n')}
    </ul>
`;
}

export function renderGuide(site, template, employers = []) {
  const root = site.siteUrl.replace(/\/$/, '');
  return fill(template, {
    federalEmployers: renderFederalEmployers(employers),
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    canonical: esc(`${root}/how-hiring-works/`),
    ogImage: esc(`${root}/assets/og.png`),
  });
}

/** Every indexable page the build writes. /thanks/ is left out: it's noindex. */
export function sitemapPaths(bases, employers = [], jobTypes = null, startIds = [], missions = null, extra = []) {
  const jobs = jobTypes?.types?.length ? ['/jobs/', ...jobTypes.types.map(jobTypePath)] : [];
  const progs = missions?.missions?.length ? missions.missions.map(missionPath) : []; // /programs/ forwards to /jobs/#programs
  return [...new Set([...Object.values(bases).map((b) => b.path), '/employers/', '/openings/', '/future-jobs/', '/cleared/', '/career-moves/', ...startIds.map((id) => `/start/${id}/`), ...jobs, ...progs, '/get-trained/', '/building/', '/news/', '/job-fairs/', '/volunteer/', '/how-hiring-works/', ...extra, '/about/', '/privacy/', ...employers.filter((e) => e.base === 'hill').map(employerPath)])];
}

/**
 * sitemap.xml for the indexable pages. No <lastmod> (Dec 30, 2026): the site rebuilds three times a day, so a
 * build date on every page told Google each page changed each time, and Google ignores lastmod it can't trust.
 * `date` is kept in the signature so callers don't change.
 */
export function renderSitemap(site, bases, date, employers = [], jobTypes = null, startIds = [], missions = null) {
  const root = site.siteUrl.replace(/\/$/, '');
  const urls = sitemapPaths(bases, employers, jobTypes, startIds, missions, optionalPaths(site))
    .map((p) => `  <url>\n    <loc>${esc(root + p)}</loc>\n  </url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function renderRobots(site) {
  const root = site.siteUrl.replace(/\/$/, '');
  // The site search's data file isn't a page: Search Console listed copies of it as "crawled, not indexed" (Dec 2026).
  return `User-agent: *\nAllow: /\nDisallow: /search-pages.json\n\nSitemap: ${root}/sitemap.xml\n`;
}

/** Official source links on the guide page (links marked class="src"). */
export function guideSourceLinks(template) {
  return [...template.matchAll(/<a class="src" href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({
    url: m[1].replace(/&amp;/g, '&'),
    label: m[2].replace(/<[^>]+>/g, '').replace(/\s*\(opens in new tab\)\s*/, '').trim(),
  }));
}

export function validateNewsletter(site) {
  const n = site?.newsletter;
  if (!n) return [];
  const errors = [];
  if (n.subscribeUrl != null && !validSubscribeUrl(n.subscribeUrl, site.siteUrl)) {
    errors.push('subscribeUrl must be your beehiiv subscribe page, e.g. https://workathill.beehiiv.com/subscribe (https, on beehiiv.com or your own domain). Not a magic link (magic.beehiiv.com) or a link with {{email}} in it.');
  }
  if (n.postalAddress != null && !(typeof n.postalAddress === 'string' && n.postalAddress.trim().length >= 10)) {
    errors.push('postalAddress should be a full mailing address (a PO box is fine), or null');
  }
  for (const key of ['buttondownUsername', 'sendMode']) {
    if (key in n) errors.push(`"${key}" is left over from Buttondown; remove it`);
  }
  return errors;
}

// ---------- more ways to find Hill jobs ----------

export const PROGRAM_KINDS = {
  program: 'Programs',
  'job-board': 'Job boards',
  'state-service': 'State services',
  'on-base-help': 'On-base help',
  college: 'College job boards',
};
const PROGRAM_KEYS = ['id', 'name', 'kind', 'who', 'url', 'verified', 'sourceUrl'];

export function validatePrograms(file) {
  const errors = [];
  if (!Array.isArray(file?.programs)) return ['"programs" must be a list'];
  const seen = new Set();
  for (const p of file.programs) {
    const at = `program "${p?.id}"`;
    for (const k of PROGRAM_KEYS) if (!(k in (p || {}))) errors.push(`${at}: missing "${k}"`);
    for (const k of Object.keys(p || {})) if (!PROGRAM_KEYS.includes(k)) errors.push(`${at}: unknown field "${k}"`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p?.id || '') || seen.has(p?.id)) errors.push(`${at}: missing, bad or duplicate id`);
    seen.add(p?.id);
    if (!(p?.kind in PROGRAM_KINDS)) errors.push(`${at}: unknown kind "${p?.kind}"`);
    if (typeof p?.name !== 'string' || !p.name.trim() || p.name.length > 80) errors.push(`${at}: name must be 1–80 characters`);
    if (typeof p?.who !== 'string' || !p.who.trim() || p.who.length > 100) errors.push(`${at}: "who" must be 1–100 characters`);
    if (!/^https:\/\/\S+$/.test(p?.url || '') || !/^https:\/\/\S+$/.test(p?.sourceUrl || '')) errors.push(`${at}: url and sourceUrl must be https`);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(p?.verified || '')) errors.push(`${at}: verified must be YYYY-MM`);
  }
  return errors;
}

/** The section, plus the links to it from the empty state and the footer ('' when there are no programs). */
export function renderMoreWays(programs) {
  if (!programs?.length) return { section: '', emptyLink: '', footerLink: '' };
  const groups = Object.keys(PROGRAM_KINDS)
    .map((kind) => [kind, programs.filter((p) => p.kind === kind).sort((a, b) => a.name.localeCompare(b.name))])
    .filter(([, list]) => list.length);
  // Closed, one line naming a few of them; open, the program and job-board cards.
  const names = programs.slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => p.name.replace(/\s*\(.*\)$/, '').replace(/:.*$/, ''));
  const peek = `${programs.length} programs and job boards: ${[...new Set(names)].slice(0, 3).join(', ')} and more`;
  const section = `<details class="more-ways peek wrap" id="more-ways" tabindex="-1">
    <summary class="peek-bar"><h2 class="peek-label" id="more-ways-heading">More Ways to Find Hill Jobs</h2><span class="peek-text">${esc(peek)}</span>${CHEVRON}</summary>
    <div class="peek-body">
    <p class="more-ways-lead">Programs and job boards that cover many employers at once.</p>
${groups.map(([kind, list]) => `    <h3 class="group-title">${esc(PROGRAM_KINDS[kind])} <span class="group-n">${list.length}</span></h3>
    <ul class="ways-list">
${list.map((p) => `      <li><a class="way-name" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.name)}${NEW_TAB}</a><p class="way-who">${esc(p.who)}</p></li>`).join('\n')}
    </ul>`).join('\n')}
    ${checkedLine(programs)}
    </div>
  </details>`;
  return {
    section,
    emptyLink: `<p class="empty-more"><a href="#more-ways" data-tab-link="employers">More Ways to Find Hill Jobs <span aria-hidden="true">↓</span></a></p>`,
    footerLink: `<li><a href="#more-ways" data-tab-link="employers">More Ways to Find Hill Jobs</a></li>`,
  };
}

// ---------- Get Trained page (/get-trained/) ----------

/** Sections of the Get Trained page, in page order: [heading, intro]. */
export const TRAINING_SECTIONS = {
  certificates: ['Fast certificates', 'Hands-on certificates at the two tech colleges closest to Hill. Davis Tech lengths are for part-time study (15 hours a week). At OTECH, a full-time student finishes about 1 credit a week.'],
  apprenticeships: ['Apprenticeships', 'Get paid on the job while you take the required classes. Union programs place you with an employer. For the college programs, you find a job as an apprentice first, then take the classes.'],
  aviation: ['Aircraft mechanic (A&P) schools', 'These Utah programs prepare you for the FAA mechanic exams (airframe and powerplant, or "A&P"). None is in Davis or Weber County yet.'],
  'it-cyber': ['IT and cybersecurity', 'Many IT and cyber jobs at Hill, federal and contractor, need a DoD 8140 qualification, often a certification such as CompTIA Security+. Look up what your job role needs first, then pick a program. Davis Tech lengths are for part-time study (15 hours a week).'],
  degrees: ['Engineering and computer science degrees', "Hill's federal engineering and software groups and its defense contractors hire engineers and computer scientists with bachelor's degrees. Federal jobs have degree rules, shown first, so check them before you pick a program."],
  'high-school': ['For high school students', 'Programs only for students still in high school, run by the local school districts. You earn high school credit, and many programs also give college credit or prepare you for a certification before you graduate. Not in high school? Use the two paths above.'],
  funding: ['Training costs and funding', 'Grants, state help, free tuition, military credentialing programs and scholarships, for either path.'],
};
/** Job-type pages that aren't trades link to their half of Get Trained: [section, lead-in, link text]. */
export const TRAINING_TIPS = {
  engineering: ['degrees', 'Federal engineer jobs have specific degree rules.', 'Which degrees count, and engineering schools near Hill'],
  software: ['degrees', 'Federal computer scientist jobs have specific degree rules.', 'Which degrees count, and computer science programs near Hill'],
  'it-cybersecurity': ['it-cyber', 'Many IT and cyber jobs need a DoD 8140 certification, such as Security+.', 'IT and cyber training near Hill'],
};
/** The page's two paths. Each TRAINING_SECTIONS key sits in at most one group; the rest (funding) are shared and come after both. */
export const TRAINING_GROUPS = {
  trades: ['Skilled trades', 'Hands-on jobs: welding, machining, composites, inspection (NDI), electrical, plumbing, HVAC and aircraft maintenance. Most start with a certificate or an apprenticeship, not a college degree. Federal trades jobs at Hill are paid by the hour on the Wage Grade (WG) scale.', ['certificates', 'apprenticeships', 'aviation']],
  'engineering-it': ['Engineering, IT and cyber', "IT, cybersecurity, engineering and software jobs. IT and cyber jobs often need a certification. Engineering and computer scientist jobs usually need a bachelor's degree. Federal jobs in this group are paid on the General Schedule (GS).", ['it-cyber', 'degrees']],
};
const TRAINING_KEYS = ['id', 'section', 'name', 'provider', 'city', 'length', 'cost', 'credential', 'note', 'search', 'url', 'verified', 'sourceUrl'];
const isYearMonth = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(s || '');

export function validateTraining(file, searchIndex = null) {
  const errors = [];
  const inGroups = Object.values(TRAINING_GROUPS).flatMap(([, , keys]) => keys);
  for (const k of inGroups) if (!TRAINING_SECTIONS[k]) errors.push(`TRAINING_GROUPS: unknown section "${k}"`);
  if (new Set(inGroups).size !== inGroups.length) errors.push('TRAINING_GROUPS: a section is in more than one group');
  if (!Array.isArray(file?.training)) return ['"training" must be a list'];
  if (!isYearMonth(file.checked)) errors.push('"checked" must be YYYY-MM');
  const seen = new Set();
  for (const t of file.training) {
    const at = `training "${t?.id}"`;
    for (const k of TRAINING_KEYS) if (!(k in (t || {}))) errors.push(`${at}: missing "${k}"`);
    for (const k of Object.keys(t || {})) if (!TRAINING_KEYS.includes(k) && k !== 'first') errors.push(`${at}: unknown field "${k}"`);
    if ('first' in (t || {}) && t.first !== true) errors.push(`${at}: "first" may only be true (leave it out otherwise)`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t?.id || '') || seen.has(t?.id)) errors.push(`${at}: missing, bad or duplicate id`);
    seen.add(t?.id);
    if (!(t?.section in TRAINING_SECTIONS)) errors.push(`${at}: unknown section "${t?.section}"`);
    if (!isText(t?.name, 80) || !isText(t?.provider, 100) || !isText(t?.city, 60)) errors.push(`${at}: name (≤80), provider (≤100) and city (≤60) are required`);
    for (const [k, max] of [['length', 60], ['cost', 60], ['credential', 110], ['note', 170], ['search', 30]]) {
      if (t?.[k] !== null && !isText(t?.[k], max)) errors.push(`${at}: "${k}" must be null or 1–${max} characters`);
    }
    if (!isHttps(t?.url) || !isHttps(t?.sourceUrl)) errors.push(`${at}: url and sourceUrl must be https`);
    if (!isYearMonth(t?.verified)) errors.push(`${at}: verified must be YYYY-MM`);
    // A "Hill jobs" link must lead somewhere: the term has to find employers by their researched roles.
    if (t?.search && searchIndex && !Object.keys(Search.search(searchIndex, t.search).results).length) {
      errors.push(`${at}: search "${t.search}" finds no employer`);
    }
  }
  for (const s of Object.keys(TRAINING_SECTIONS)) {
    if (!file.training.some((t) => t?.section === s)) errors.push(`section "${s}" has no entries`);
  }
  return errors;
}

function renderTrainingCard(t, prefix, level = 3) {
  const id = `t-${t.id}`;
  const facts = [['Length', t.length], ['Cost', t.cost], ['Credential', t.credential]].filter(([, v]) => v);
  // The "Hill jobs" link sits with the facts, so the card ends with one button and its checked date.
  const jobs = t.search
    ? `<div class="train-jobs-row"><dt>Hill jobs</dt><dd><a class="train-jobs" href="${prefix}?q=${esc(encodeURIComponent(t.search))}">Search “${esc(t.search)}”</a></dd></div>`
    : '';
  return `<li><article class="res-card train-card" aria-labelledby="${esc(id)}">
<div class="card-top"><span class="kind">${esc(t.provider)}</span></div>
<h${level} id="${esc(id)}">${esc(t.name)}</h${level}>
<dl class="res-facts"><div><dt>Where</dt><dd>${esc(t.city)}</dd></div>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}${jobs}</dl>
${t.note ? `<p class="desc">${esc(t.note)}</p>\n` : ''}<div class="card-actions"><a class="btn-outline" href="${esc(t.url)}" target="_blank" rel="noopener">Visit Website<span class="sr-only"> for ${esc(t.name)}, ${esc(t.provider)}</span>${NEW_TAB}</a>
</div>
</article></li>`;
}

/** The Get Trained page: two paths (TRAINING_GROUPS), each with its sections, then the shared sections. Cards A–Z by provider, then name. */
export function renderTraining(site, template, file) {
  const root = site.siteUrl.replace(/\/$/, '');
  const prefix = '../';
  // Optional "first": true pins a card (like the DoD 8140 lookup) above the A–Z list in its section.
  const byProvider = (a, b) => (b.first === true) - (a.first === true) || a.provider.localeCompare(b.provider) || a.name.localeCompare(b.name);
  const grouped = new Set(Object.values(TRAINING_GROUPS).flatMap(([, , keys]) => keys));
  const section = (key, h, indent) => {
    const [heading, intro] = TRAINING_SECTIONS[key];
    const list = file.training.filter((t) => t.section === key).sort(byProvider);
    const pad = ' '.repeat(indent);
    // Each section is a closed bar with its name and count; tap to open its cards.
    return `${pad}<section id="${key}" aria-labelledby="h-${key}">
${pad}  <details class="guide-sec train-sec">
${pad}    <summary class="guide-bar"><h${h} id="h-${key}" class="group-title">${esc(heading)} <span class="group-n">${list.length}</span></h${h}>${CHEVRON}</summary>
${pad}    <div class="guide-body">
${pad}  <p class="note">${esc(intro)}</p>
${pad}  <ul class="res-grid">
${list.map((t) => renderTrainingCard(t, prefix, h + 1)).join('\n')}
${pad}  </ul>
${pad}  ${checkedLine(list)}
${pad}    </div>
${pad}  </details>
${pad}</section>`;
  };
  const groups = Object.entries(TRAINING_GROUPS).map(([id, [heading, intro, keys]]) => `  <section id="${id}" class="train-path" aria-labelledby="h-${id}">
    <h2 id="h-${id}" class="path-title">${esc(heading)}</h2>
    <p class="path-intro">${esc(intro)}</p>
${keys.map((k) => section(k, 3, 4)).join('\n')}
  </section>`);
  const shared = Object.keys(TRAINING_SECTIONS).filter((k) => !grouped.has(k)).map((k) => section(k, 2, 2));
  const sections = [...groups, ...shared].join('\n');
  return fill(template, {
    siteName: esc(site.siteName),
    analytics: renderAnalytics(site),
    canonical: esc(`${root}/get-trained/`),
    ogImage: esc(`${root}/assets/og.png`),
    count: String(file.training.length),
    checked: verifiedLabel(file.checked),
    sections,
  });
}

// ---------- Building at Hill (/building/) ----------

/** Project status, in the order a project moves through: { slug: label }. */
export const CONSTRUCTION_STATUS = { planned: 'Planned', design: 'In Design', construction: 'Under Construction', open: 'Up and Running' };
export const CONSTRUCTION_WHERE = { 'on-base': 'On base', 'falcon-hill': 'Falcon Hill, on base', nearby: 'Next to the base' };
const CONSTRUCTION_KEYS = ['id', 'name', 'where', 'city', 'status', 'what', 'jobs', 'opens', 'employers', 'program', 'url', 'sourceLabel', 'updated', 'verified', 'sourceUrl', 'timeline', 'next'];
// The site never shows contract values (SPEC 4b-10, 4d-2): no dollar figures in any project text.
const MONEY = /\$|\bUSD\b|\b(?:million|billion)s?\b(?!\s+(?:square|sq\b))/i; // "1 million square feet" is fine
const isYmd = (s) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s || '');

/** Checks data/construction.json; `employers` and `missions` resolve the employer and program links. */
export function validateConstruction(file, employers = [], missions = null) {
  const errors = [];
  if (!Array.isArray(file?.projects) || !file.projects.length) return ['"projects" must be a non-empty list'];
  if (!isYearMonth(file.checked)) errors.push('"checked" must be YYYY-MM');
  const employerIds = new Set(employers.map((e) => e.id));
  const missionIds = new Set((missions?.missions || []).map((m) => m.id));
  const seen = new Set();
  for (const p of file.projects) {
    const at = `project "${p?.id}"`;
    for (const k of CONSTRUCTION_KEYS) if (!(k in (p || {}))) errors.push(`${at}: missing "${k}"`);
    for (const k of Object.keys(p || {})) if (!CONSTRUCTION_KEYS.includes(k)) errors.push(`${at}: unknown field "${k}"`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p?.id || '') || seen.has(p?.id)) errors.push(`${at}: missing, bad or duplicate id`);
    seen.add(p?.id);
    if (!(p?.where in CONSTRUCTION_WHERE)) errors.push(`${at}: unknown where "${p?.where}"`);
    if (!(p?.status in CONSTRUCTION_STATUS)) errors.push(`${at}: unknown status "${p?.status}"`);
    for (const [k, max] of [['name', 80], ['city', 60], ['what', 300], ['jobs', 240], ['opens', 60], ['sourceLabel', 40]]) {
      if (!isText(p?.[k], max)) errors.push(`${at}: "${k}" is required (${max} characters max)`);
      else if (MONEY.test(p[k])) errors.push(`${at}: "${k}" has a dollar figure; contract values never go on the site`);
    }
    if (!Array.isArray(p?.employers) || p.employers.length > 4) errors.push(`${at}: "employers" must be a list of up to 4 employer ids`);
    else for (const id of p.employers) if (!employerIds.has(id)) errors.push(`${at}: employer "${id}" is not in employers.json`);
    if (p?.program !== null && !missionIds.has(p?.program)) errors.push(`${at}: program "${p?.program}" is not a missions.json id (or null)`);
    if (!isHttps(p?.url) || !isHttps(p?.sourceUrl)) errors.push(`${at}: url and sourceUrl must be https`);
    if (!isYmd(p?.updated)) errors.push(`${at}: updated must be YYYY-MM-DD`);
    if (!isYearMonth(p?.verified)) errors.push(`${at}: verified must be YYYY-MM`);
    // timeline: what has happened so far, oldest first; next: what to watch for (or null).
    const steps = p?.timeline;
    if (!Array.isArray(steps) || !steps.length || steps.length > 6) errors.push(`${at}: timeline must be a list of 1 to 6 steps`);
    else {
      for (const [i, s] of steps.entries()) {
        if (!isYmd(s?.date) && !isYearMonth(s?.date)) errors.push(`${at}: timeline ${i + 1} date must be YYYY-MM-DD or YYYY-MM`);
        if (!isText(s?.text, 120)) errors.push(`${at}: timeline ${i + 1} text is required (120 characters max)`);
        else if (MONEY.test(s.text)) errors.push(`${at}: timeline ${i + 1} has a dollar figure; contract values never go on the site`);
        if (i && String(s?.date) < String(steps[i - 1]?.date)) errors.push(`${at}: timeline must be oldest first`);
      }
      if (String(steps.at(-1)?.date) > String(p?.updated)) errors.push(`${at}: the newest timeline step is later than "updated"`);
    }
    if (p?.next !== null && !isText(p?.next, 120)) errors.push(`${at}: next must be text (120 characters max) or null`);
    else if (p?.next && MONEY.test(p.next)) errors.push(`${at}: "next" has a dollar figure; contract values never go on the site`);
  }
  return errors;
}

/** Projects newest news first (ties A–Z), as the page and the weekly email show them. */
export const constructionOrder = (projects) => [...projects].sort((a, b) => b.updated.localeCompare(a.updated) || a.name.localeCompare(b.name));

function renderProjectCard(p, employers, missions, prefix) {
  const id = `b-${p.id}`;
  // In view: where, when, the first sentence, "What it means for jobs" (the same words as News) and the
  // Jobs at links (one wrapped line).
  // The rest of the description, the "So far" timeline and the source open together (Dec 24, 2026: shorter cards).
  const [first, rest] = splitFirstSentence(p.what);
  const links = [
    ...p.employers.map((eid) => employers.find((e) => e.id === eid)).filter(Boolean)
      .map((e) => `<li><a href="${prefix}employers/${esc(e.id)}/"><span>${esc(e.name)}</span></a></li>`),
    ...[missions?.missions?.find((m) => m.id === p.program)].filter(Boolean)
      .map((m) => `<li><a href="${prefix}programs/${esc(m.id)}/"><span>${esc(titleCase(m.name))}</span></a></li>`),
  ];
  return `<li><article class="res-card build-card" id="${esc(id)}" aria-labelledby="h-${esc(id)}">
<div class="card-top"><span class="badge badge-st-${esc(p.status)}">${esc(CONSTRUCTION_STATUS[p.status])}</span><span class="kind">${esc(CONSTRUCTION_WHERE[p.where])}</span></div>
<h3 id="h-${esc(id)}">${esc(p.name)}</h3>
<dl class="res-facts"><div><dt>Where</dt><dd>${esc(p.city)}</dd></div><div><dt>When</dt><dd>${esc(p.opens)}</dd></div></dl>
<p class="desc">${esc(first)}</p>
<p class="build-jobs"><strong>What it means for jobs:</strong> ${esc(p.jobs)}</p>
${links.length ? `<div class="job-tags"><span class="job-tags-label" id="jt-${esc(id)}">Jobs at</span><ul aria-labelledby="jt-${esc(id)}">${links.join('')}</ul></div>\n` : ''}<details class="build-sofar"><summary class="build-sofar-btn">Read the rest${CHEVRON}</summary>
${rest ? `<p class="desc">${esc(rest)}</p>\n` : ''}<h4 class="build-steps-title">So far</h4>
<ol class="build-steps">${p.timeline.map((s) => `<li><time datetime="${esc(s.date)}">${s.date.length === 7 ? verifiedLabel(s.date) : dateLabel(s.date)}</time> ${esc(s.text)}</li>`).join('')}${p.next ? `<li class="build-next"><strong>Next:</strong> ${esc(p.next)}</li>` : ''}</ol>
<p class="meta"><span>Latest news <time datetime="${esc(p.updated)}">${dateLabel(p.updated)}</time></span><a href="${esc(p.url)}" target="_blank" rel="noopener">Source: ${esc(p.sourceLabel)}<span class="sr-only"> for ${esc(p.name)}</span>${NEW_TAB}</a></p></details>
</article></li>`;
}

/** The Building at Hill page: every project, newest news first, plus a status legend. */
export function renderBuilding(site, template, file, employers = [], missions = null) {
  const root = site.siteUrl.replace(/\/$/, '');
  const projects = constructionOrder(file.projects);
  const counts = Object.keys(CONSTRUCTION_STATUS)
    .map((s) => [s, projects.filter((p) => p.status === s).length])
    .filter(([, n]) => n);
  const summary = counts.map(([s, n]) => `${n} ${CONSTRUCTION_STATUS[s].toLowerCase()}`).join(', ');
  const signup = renderSignupCard(site, 'building', '../', employers.filter((e) => e.base === 'hill').length, { follow: true });
  const canonical = `${root}/building/`;
  const breadcrumbs = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.siteName, item: `${root}/` },
      { '@type': 'ListItem', position: 2, name: 'Building at Hill', item: canonical },
    ],
  }).replace(/</g, '\\u003c');
  return fill(template, {
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    canonical: esc(canonical),
    ogImage: esc(`${root}/assets/og.png`),
    breadcrumbs,
    count: String(projects.length),
    summary: esc(summary),
    checked: verifiedLabel(file.checked),
    signup,
    cards: projects.map((p) => renderProjectCard(p, employers, missions, '../')).join('\n'),
  });
}

// ---------- Hill hiring report (/hiring-report/) ----------

const LONG_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (ym) => `${LONG_MONTHS[Number(ym.slice(5)) - 1]} ${ym.slice(0, 4)}`;
const REPORT_ROWS = 10;
const num = (n) => Number(n).toLocaleString('en-US');
const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

export function validateHiringReportStatus(site) {
  if (site?.hiringReport === undefined) return [];
  const v = site.hiringReport?.status;
  return ['off', 'preview', 'live'].includes(v) ? [] : [`hiringReport.status must be "off", "preview" or "live" (got ${JSON.stringify(v)})`];
}

/**
 * The monthly report, newest month in full and earlier months as one line each. site.json
 * "hiringReport.status": "preview" builds it noindex, marked as a test and linked from nowhere;
 * "live" adds the links, sitemap and site search. Every number comes from data/hiring-report.json.
 */
export function renderHiringReport(site, template, file, employers = [], jobTypes = null) {
  const root = site.siteUrl.replace(/\/$/, '');
  const preview = hiringReportStatus(site) !== 'live';
  const [r, ...older] = file.reports;
  const byId = new Map(employers.map((e) => [e.id, e]));
  const typeById = new Map((jobTypes?.types || []).map((t) => [t.id, t]));
  const hill = employers.filter((e) => e.base === 'hill').length;
  const name = monthName(r.month);
  const span = `${dateLabel(r.from)} to ${dateLabel(r.to)}`;

  const top = [...r.employers].sort((a, b) => b.open - a.open)[0];
  const rest = r.employers.filter((x) => x !== top && x.open > 0).length;
  // One employer with a big share hides what everyone else is doing, so say both halves.
  const share = top && byId.has(top.id) && top.open >= r.open * 0.4
    ? `<p>${esc(byId.get(top.id).name)} had ${num(top.open)} of the ${num(r.open)} openings on ${dateLabel(r.to)}. The other ${num(rest)} employers with openings had ${num(r.open - top.open)} between them.</p>`
    : '';
  const tiles = [
    [num(r.new), 'new openings'],
    [num(r.open), `open on ${dateLabel(r.to)}`],
    [num(r.employers.filter((x) => x.new > 0).length), 'employers posted something new'],
    [num(r.longOpen.count), `posted more than ${LONG_OPEN_DAYS} days ago and still open`],
  ].map(([n, label]) => `<li><strong>${n}</strong> <span>${label}</span></li>`).join('\n');

  const rows = (list, cell) => list.slice(0, REPORT_ROWS).map((x) => `      <tr><th scope="row">${cell(x)}</th><td>${num(x.new)}</td><td>${num(x.open)}</td></tr>`).join('\n');
  const table = (caption, head, body) => `    <table class="rep-table">
      <caption>${caption}</caption>
      <thead><tr><th scope="col">${head}</th><th scope="col">New</th><th scope="col">Open now</th></tr></thead>
      <tbody>
${body}
      </tbody>
    </table>`;
  const emps = r.employers.filter((x) => x.new > 0 && byId.has(x.id));
  const types = r.types.filter((x) => x.new > 0 && typeById.has(x.id));
  const cap = `${esc(name)}, counted ${span}. "Open now" is ${dateLabel(r.to)}.`;
  const more = emps.length > REPORT_ROWS ? `    <p class="note">${num(emps.length - REPORT_ROWS)} more posted ${emps[REPORT_ROWS].new === 1 ? 'one new opening each' : `${emps[REPORT_ROWS].new} or fewer`}. <a href="../openings/?new=1">See this week's new openings</a>.</p>\n` : '';

  const again = r.again.filter((x) => byId.has(x.employer));
  const againList = again.length >= 3
    ? `    <p>These carried three or more posting dates during the month:</p>\n    <ul>${again.map((x) => `<li>${esc(x.title)}, ${esc(byId.get(x.employer).name)}</li>`).join('')}</ul>\n`
    : '';

  const c = r.compare;
  const changeList = (list) => `<ul>${list.filter((x) => byId.has(x.id)).map((x) => `<li><a href="../employers/${esc(x.id)}/">${esc(byId.get(x.id).name)}</a>: ${num(x.now)} new, from ${num(x.before)}</li>`).join('')}</ul>`;
  const change = c
    ? `    <p>The ${plural(c.employers, 'employer')} we could read steadily in both months posted ${num(c.now)} new openings, ${c.now === c.before ? `the same as in ${monthName(c.month)}` : `${c.now > c.before ? 'up' : 'down'} from ${num(c.before)} in ${monthName(c.month)}`}.</p>
${c.up.length ? `    <h3>Posting more</h3>\n    ${changeList(c.up)}\n` : ''}${c.down.length ? `    <h3>Posting less</h3>\n    ${changeList(c.down)}\n    <p class="note">Fewer postings can mean the jobs were filled, a contract ended or the timing was off. It doesn't tell you why.</p>\n` : ''}${!c.up.length && !c.down.length ? '    <p>No single employer changed much.</p>\n' : ''}`
    : `    <p>There's nothing to compare yet. The daily count started on December 4, 2026, and two full months are needed to show who's posting more or less.</p>\n`;

  const history = older.length
    ? `  <section aria-labelledby="h-months">
    <h2 id="h-months">Earlier months</h2>
    <table class="rep-table">
      <caption>New openings counted during each month, and openings on its last counted day.</caption>
      <thead><tr><th scope="col">Month</th><th scope="col">New</th><th scope="col">Open at the end</th></tr></thead>
      <tbody>
${older.map((o) => `      <tr><th scope="row">${monthName(o.month)}</th><td>${num(o.new)}</td><td>${num(o.open)}</td></tr>`).join('\n')}
      </tbody>
    </table>
  </section>\n`
    : '';

  const canonical = `${root}/hiring-report/`;
  return fill(template, {
    analytics: preview ? '' : renderAnalytics(site),
    robots: preview ? '<meta name="robots" content="noindex">\n' : '',
    previewNote: preview ? '  <p class="rep-preview"><strong>Test version.</strong> This page isn\'t linked from the site or shown to search engines yet.</p>\n' : '',
    siteName: esc(site.siteName),
    canonical: esc(canonical),
    ogImage: esc(`${root}/assets/og.png`),
    month: esc(name),
    soFar: r.complete ? '' : ' so far',
    tagline: `New openings around Hill AFB, counted every day. ${r.complete ? `${esc(name)}, all month.` : `${span}.`}`,
    tiles,
    share,
    employersTable: table(cap, 'Employer', rows(emps, (x) => `<a href="../employers/${esc(x.id)}/">${esc(byId.get(x.id).name)}</a>`)),
    more,
    typesTable: table(`${cap} A job can count under more than one kind.`, 'Kind of work', rows(types, (x) => `<a href="../jobs/${esc(x.id)}/">${esc(typeById.get(x.id).name)}</a>`)),
    redated: num(r.redated),
    againList,
    change,
    history,
    tracked: num(r.tracked),
    total: num(hill),
    days: plural(r.days, 'day'),
    signup: renderSignupCard(site, 'hiring-report', '../', hill, { follow: true }),
  });
}

// ---------- News (/news/, the home page preview and /news/feed.xml) ----------

export const NEWS_CATEGORIES = { construction: 'Construction', base: 'Base News', hiring: 'Hiring', site: 'Site News' };
const NEWS_KEYS = ['id', 'date', 'category', 'headline', 'summary', 'jobs', 'related', 'url', 'sourceLabel', 'sourceUrl'];
const NEWS_PAGES = new Set(['building/', 'get-trained/', 'openings/', 'future-jobs/', 'cleared/', 'how-hiring-works/', 'career-moves/', 'employers/', 'programs/', 'jobs/', 'hiring-report/']);

/** A megaphone: the News button and the preview heading. Decorative (the text says "News"). */
export const MEGAPHONE = '<svg class="megaphone" aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="20" height="20"><path fill="currentColor" d="M3 10v4a1 1 0 0 0 1 1h2l1.2 4.2a1 1 0 0 0 1 .8h1.3a1 1 0 0 0 1-1.2L10.6 15H11l7.4 3.7A1 1 0 0 0 20 17.8V6.2a1 1 0 0 0-1.6-.9L11 9H4a1 1 0 0 0-1 1Zm19 2a3 3 0 0 0-1-2.2v4.4A3 3 0 0 0 22 12Z"/></svg>';

/** Checks data/news.json. `ctx` ({ projects, employers, missions, jobTypes }) resolves the "related" links. */
export function validateNews(file, ctx = {}) {
  const errors = [];
  if (!Array.isArray(file?.items) || !file.items.length) return ['"items" must be a non-empty list'];
  const seen = new Set();
  const has = (list, id) => (list || []).some((x) => x.id === id);
  for (const n of file.items) {
    const at = `news "${n?.id}"`;
    for (const k of NEWS_KEYS) if (!(k in (n || {}))) errors.push(`${at}: missing "${k}"`);
    for (const k of Object.keys(n || {})) if (!NEWS_KEYS.includes(k)) errors.push(`${at}: unknown field "${k}"`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(n?.id || '') || seen.has(n?.id)) errors.push(`${at}: missing, bad or duplicate id`);
    seen.add(n?.id);
    if (!isYmd(n?.date)) errors.push(`${at}: date must be YYYY-MM-DD`);
    if (!(n?.category in NEWS_CATEGORIES)) errors.push(`${at}: unknown category "${n?.category}"`);
    for (const [k, max, optional] of [['headline', 100], ['summary', 400], ['jobs', 200, true]]) {
      if (optional && n?.[k] === null) continue;
      if (!isText(n?.[k], max)) errors.push(`${at}: "${k}" is required (${max} characters max)`);
      else if (MONEY.test(n[k])) errors.push(`${at}: "${k}" has a dollar figure; contract values never go on the site`);
    }
    const r = n?.related;
    if (r !== null) {
      const m = /^(building|employers|programs|jobs)\/(?:([a-z0-9-]+)\/|#b-([a-z0-9-]+))$/.exec(r || '');
      const ok = NEWS_PAGES.has(r)
        || (m?.[1] === 'building' && m[3] && has(ctx.projects, m[3]))
        || (m?.[1] === 'employers' && m[2] && has(ctx.employers, m[2]))
        || (m?.[1] === 'programs' && m[2] && has(ctx.missions?.missions, m[2]))
        || (m?.[1] === 'jobs' && m[2] && has(ctx.jobTypes?.types, m[2]));
      if (!ok) errors.push(`${at}: related "${r}" is not a page on this site (or null)`);
    }
    if (n?.url === null || n?.sourceLabel === null) {
      if (n?.category !== 'site' || n?.url !== null || n?.sourceLabel !== null) errors.push(`${at}: url and sourceLabel may be null only together, and only for site news`);
    } else {
      if (!isHttps(n?.url)) errors.push(`${at}: url must be https`);
      if (!isText(n?.sourceLabel, 40)) errors.push(`${at}: sourceLabel is required (40 characters max)`);
    }
    if (!isHttps(n?.sourceUrl)) errors.push(`${at}: sourceUrl must be https`);
  }
  return errors;
}

/** Newest first (same day: site news last, then A–Z by headline). */
export const newsOrder = (items) => [...items].sort((a, b) => b.date.localeCompare(a.date) || (a.category === 'site') - (b.category === 'site') || a.headline.localeCompare(b.headline));

const NEWS_RELATED = (r) => (r.startsWith('building/') ? 'Read more on Building at Hill' : 'Read more on Work At Hill');

/** A story's first sentence, with the rest folded behind "Read the rest" (nothing to fold if it's one sentence). */
/** [first sentence, the rest] ("rest" is '' for one sentence). Skips "U.S." and "Mr." style abbreviations. */
export function splitFirstSentence(text) {
  const m = String(text).match(/(?<![A-Z])(?<!\b[A-Z][a-z])[.!?]["”]?\s+(?=[A-Z])/);
  return m ? [text.slice(0, m.index + m[0].trimEnd().length), text.slice(m.index + m[0].length)] : [String(text), ''];
}

export function newsSummary(text, more = '') {
  const [first, rest] = splitFirstSentence(text);
  // A "Read more on…" link goes inside the folded part (a one-sentence story has none; its caller shows the link).
  return `<p class="news-summary">${esc(first)}</p>${rest ? `\n<details class="news-rest"><summary class="news-rest-btn">Read the rest${CHEVRON}</summary><p class="news-summary">${esc(rest)}</p>${more}</details>` : ''}`;
}

/** A story about a project that has a Building at Hill card ("related": "building/#b-…"). */
export const isProjectUpdate = (n) => /^building\/#b-[a-z0-9-]+$/.test(n?.related || '');

function renderNewsItem(n, prefix) {
  const id = `n-${n.id}`;
  // A project update shows once in full, on its Building at Hill card (Dec 24, 2026). Here it's a short
  // card: date, headline, first sentence, a link to the project, and the source. The rest of the story
  // and "What it means for jobs" are on the card it links to.
  if (isProjectUpdate(n)) {
    const [first] = splitFirstSentence(n.summary);
    return `<li><article class="news-item news-update" id="${esc(id)}" aria-labelledby="h-${esc(id)}">
<div class="card-top"><span class="badge badge-news-${esc(n.category)}">${esc(NEWS_CATEGORIES[n.category])}</span><time class="news-date" datetime="${esc(n.date)}">${dateLabel(n.date)}</time></div>
<h3 id="h-${esc(id)}">${esc(n.headline)}</h3>
<p class="news-summary">${esc(first)}</p>
<div class="news-links"><a class="train-jobs" href="${prefix}${esc(n.related)}">See the project on Building at Hill</a></div>
${n.url ? `<p class="meta"><span>Source</span><a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.sourceLabel)}<span class="sr-only"> for ${esc(n.headline)}</span>${NEW_TAB}</a></p>\n` : ''}</article></li>`;
  }
  const links = [
    n.related ? `<a class="train-jobs" href="${prefix}${esc(n.related)}">${NEWS_RELATED(n.related)}</a>` : '',
  ].filter(Boolean);
  const more = links.length ? `<div class="news-links">${links.join('')}</div>` : '';
  const summary = newsSummary(n.summary, more);
  return `<li><article class="news-item" id="${esc(id)}" aria-labelledby="h-${esc(id)}">
<div class="card-top"><span class="badge badge-news-${esc(n.category)}">${esc(NEWS_CATEGORIES[n.category])}</span><time class="news-date" datetime="${esc(n.date)}">${dateLabel(n.date)}</time></div>
<h3 id="h-${esc(id)}">${esc(n.headline)}</h3>
${summary}
${n.jobs ? `<p class="build-jobs"><strong>What it means for jobs:</strong> ${esc(n.jobs)}</p>\n` : ''}${summary.includes('news-rest') || !more ? '' : `${more}\n`}${n.url ? `<p class="meta"><span>Source</span><a href="${esc(n.url)}" target="_blank" rel="noopener">${esc(n.sourceLabel)}<span class="sr-only"> for ${esc(n.headline)}</span>${NEW_TAB}</a></p>\n` : ''}</article></li>`;
}

/** The News page: every item, newest first, with a feed link and (when set up) the email signup. */
export function renderNewsPage(site, template, file, employerCount = 0, future = '') {
  const root = site.siteUrl.replace(/\/$/, '');
  const items = newsOrder(file.items);
  const canonical = `${root}/news/`;
  const signup = renderSignupCard(site, 'news', '../', employerCount, { follow: true });
  const breadcrumbs = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.siteName, item: `${root}/` },
      { '@type': 'ListItem', position: 2, name: 'News', item: canonical },
    ],
  }).replace(/</g, '\\u003c');
  return fill(template, {
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    canonical: esc(canonical),
    feedUrl: esc(`${root}/news/feed.xml`),
    ogImage: esc(`${root}/assets/og.png`),
    breadcrumbs,
    megaphone: MEGAPHONE,
    future,
    count: String(items.length),
    signup,
    items: items.map((n) => renderNewsItem(n, '../')).join('\n'),
    reportLink: hiringReportStatus(site) === 'live' ? ' Who\'s posting jobs, month by month, is in the <a href="../hiring-report/">Hill hiring report</a>.' : '',
  });
}

/** The home page's "Latest news" strip: 3 cards on wider screens, the newest one on one line on phones. */
export function renderNewsPreview(items, prefix = './') {
  if (!items?.length) return '';
  const list = newsOrder(items).slice(0, 3);
  const card = (n) => {
    const [, m, d] = n.date.split('-').map(Number);
    return `<li><a href="${prefix}news/#n-${esc(n.id)}"><span class="nu-date">${MONTHS[m - 1]} ${d} · ${esc(NEWS_CATEGORIES[n.category])}</span><span class="nu-title">${esc(n.headline)}</span></a></li>`;
  };
  const first = list[0];
  const [, fm, fd] = first.date.split('-').map(Number);
  // Closed, it's one line with the newest headline; open, it shows the 3 newest.
  return `<details class="next-up news-up peek wrap" id="news-peek">
<summary class="peek-bar"><h2 class="peek-label" id="news-up-heading">${MEGAPHONE}Latest News</h2><span class="peek-text"><span class="nu-date">${MONTHS[fm - 1]} ${fd}</span> <span class="nu-title">${esc(first.headline)}</span></span>${CHEVRON}</summary>
<div class="peek-body"><ul class="next-up-list">${list.map(card).join('')}</ul><a class="next-up-all" href="${prefix}news/">All news <span aria-hidden="true">→</span></a></div>
</details>`;
}

const rfc822 = (ymd) => new Date(`${ymd}T12:00:00Z`).toUTCString().replace('GMT', '+0000');
const xmlEsc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]);

/** RSS 2.0 feed of the news, newest first, each item linking to its spot on /news/. */
export function renderNewsFeed(site, file) {
  const root = site.siteUrl.replace(/\/$/, '');
  const items = newsOrder(file.items);
  const entries = items.map((n) => `  <item>
    <title>${xmlEsc(n.headline)}</title>
    <link>${xmlEsc(`${root}/news/#n-${n.id}`)}</link>
    <guid isPermaLink="false">${xmlEsc(`workathill-news-${n.id}`)}</guid>
    <pubDate>${rfc822(n.date)}</pubDate>
    <category>${xmlEsc(NEWS_CATEGORIES[n.category])}</category>
    <description>${xmlEsc(n.jobs ? `${n.summary} What it means for jobs: ${n.jobs}` : n.summary)}</description>
  </item>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>${xmlEsc(`${site.siteName} news`)}</title>
  <link>${xmlEsc(`${root}/news/`)}</link>
  <atom:link href="${xmlEsc(`${root}/news/feed.xml`)}" rel="self" type="application/rss+xml"/>
  <description>Hiring and growth news at and around Hill AFB, Utah.</description>
  <language>en-us</language>
  <lastBuildDate>${rfc822(items[0].date)}</lastBuildDate>
${entries}
</channel>
</rss>
`;
}

// ---------- resume help + events ----------

export const RESOURCE_KINDS = {
  military: 'Military & family',
  state: 'State job center',
  veterans: 'Veterans',
  college: 'College career center',
  private: 'Private resume writer',
  builder: 'Online resume builder',
  disability: 'Disability services',
  library: 'Public library',
  community: 'Community job center',
};

function renderResource(r) {
  const id = `r-${r.id}`;
  return `<li><article class="res-card" aria-labelledby="${esc(id)}">
<div class="card-top"><span class="badge badge-${r.cost}">${r.cost === 'free' ? 'Free' : 'Paid'}</span><span class="kind">${esc(RESOURCE_KINDS[r.kind])}</span></div>
<h3 id="${esc(id)}">${esc(r.name)}</h3>
<p class="desc">${esc(r.description)}</p>
<ul class="tags" aria-label="Services">${r.services.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
<dl class="res-facts"><div><dt>For</dt><dd>${esc(r.who)}</dd></div><div><dt>Where</dt><dd>${esc(r.city)}</dd></div>${contactRows(r.contact)}</dl>
<div class="card-actions"><a class="btn-outline" href="${esc(r.url)}" target="_blank" rel="noopener">Visit Website<span class="sr-only"> for ${esc(r.name)}</span>${NEW_TAB}</a></div>
</article></li>`;
}

export function renderResourcesPanel(resources, prefix = './', checkerLive = false) {
  const free = resources.filter((r) => r.cost === 'free' && r.kind !== 'builder');
  const builders = resources.filter((r) => r.kind === 'builder');
  const paid = resources.filter((r) => r.cost === 'paid');
  const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true });
  return `<div class="panel-intro">
<h2 id="resume-heading">Resume Help Near Hill</h2>
<p>Free resume help at the base, job centers, colleges and public libraries, then online builders and paid local pros.</p>
<p>Applying for a federal job for the first time? Read <a href="${prefix}how-hiring-works/">how hiring at Hill works</a>: pay, clearances, getting on base and hiring preferences.</p>
${checkerLive ? `<p class="rc-callout">Will your resume get past the screening software? <a href="${prefix}resume-check/">Check it against a job posting</a>: missing keywords, likely knockouts and USAJOBS format problems. It runs in your browser, and nothing is uploaded.</p>\n` : ''}</div>
${resGroup('resume-free', 'Resources', free.sort(byName), '')}
${builders.length ? `${resGroup('resume-builders', 'Build your resume online', builders.sort(byName), 'Free tools that walk you through writing a resume. Federal jobs only accept resumes up to two pages, and the USAJOBS builder enforces that.')}\n` : ''}${resGroup('resume-pros', 'Resume professionals', paid.sort(byName), "Listed for convenience: Work At Hill doesn't endorse them, and nobody pays to be listed. Ask for samples (especially federal resumes) and check reviews before you buy.")}`;
}

/** One Resume Help group: a closed bar with its name and count; tap to open its cards. (note is trusted HTML.) */
function resGroup(id, title, list, note) {
  return `<section class="res-group" id="${id}" aria-labelledby="g-${id}">
<details class="guide-sec">
<summary class="guide-bar"><h3 class="group-title" id="g-${id}">${esc(title)} <span class="group-n">${list.length}</span></h3>${CHEVRON}</summary>
<div class="guide-body">
${note ? `<p class="note">${note}</p>\n` : ''}<ul class="res-grid">
${list.map(renderResource).join('\n')}
</ul>
${checkedLine(list)}
</div>
</details>
</section>`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** "Sun, Nov 29, 2026 · 10:00 a.m." from "2026-11-29T10:00" (Mountain Time, as published). */
export function eventWhen(e) {
  const [y, m, d] = e.start.slice(0, 10).split('-').map(Number);
  const wd = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  let out = `${wd}, ${MONTHS[m - 1]} ${d}, ${y}`;
  const hm = e.start.slice(11, 16);
  if (!e.allDay && hm && hm !== '00:00') {
    let [h, min] = hm.split(':').map(Number);
    const ampm = h >= 12 ? 'p.m.' : 'a.m.';
    h = h % 12 || 12;
    out += ` · ${h}:${String(min).padStart(2, '0')} ${ampm}`;
  }
  return out;
}

function renderEvent(e, anchor = '') {
  const id = `ev-${e.id}`;
  const [, m, d] = e.start.slice(0, 10).split('-').map(Number);
  const where = [e.venue, e.city].filter(Boolean).join(', ');
  const repeats = e.moreDates ? ` <span class="ev-repeats">· repeats (${e.moreDates} more date${e.moreDates === 1 ? '' : 's'})</span>` : '';
  return `<li><article class="event-card"${anchor ? ` id="${esc(anchor)}"` : ''} aria-labelledby="${esc(id)}">
<div class="ev-date" aria-hidden="true"><span class="ev-mon">${MONTHS[m - 1]}</span><span class="ev-day">${d}</span></div>
<div class="ev-body">
${e.type === 'job-fair' ? '' : `<span class="badge badge-ev badge-ev-${esc(e.type)}">${esc(EVENT_TYPES[e.type] || 'Event')}</span>\n`}<h3 id="${esc(id)}">${esc(e.title)}</h3>
<p class="ev-when"><time datetime="${esc(e.start)}">${eventWhen(e)}</time>${repeats}</p>
${where ? `<p class="ev-where">${esc(where)}</p>` : ''}
${e.audience ? `<p class="ev-audience"><strong>${esc(e.audience)}</strong>, per ${esc(e.audienceBy)}</p>\n` : ''}${e.details ? `<p class="ev-details">${esc(e.details)}</p>\n` : ''}<p class="ev-foot"><a class="ev-link" href="${esc(e.url)}" target="_blank" rel="noopener">Event details<span class="sr-only"> for ${esc(e.title)}</span>${NEW_TAB}</a><span class="ev-host">Listed by ${esc(e.host)}</span></p>
</div>
</article></li>`;
}

function renderAnnual(a) {
  return `<li><article class="annual-card" aria-labelledby="an-${esc(a.id)}">
${a.type === 'job-fair' ? '' : `<span class="badge badge-ev badge-ev-${esc(a.type)}">${esc(EVENT_TYPES[a.type] || 'Event')}</span>\n`}<h3 id="an-${esc(a.id)}">${esc(a.title)}</h3>
<p class="annual-timing">${esc(a.timing)}</p>
<p class="ev-host">${esc(a.host)}</p>
<a class="ev-link" href="${esc(a.url)}" target="_blank" rel="noopener">Where it's announced<span class="sr-only"> for ${esc(a.title)}</span>${NEW_TAB}</a>
</article></li>`;
}

const MORE_CALENDARS = [
  ['Utah Workforce Services events calendar', 'https://jobs.utah.gov/department/events.html'],
  ['Air Force civilian hiring events', 'https://afciviliancareers.com/events/'],
  ['Utah Veterans and Military Affairs events', 'https://veterans.utah.gov/events/'],
  ['Layton City job-seeker news', 'https://lcecon.laytoncityutah.gov/tag/job-seekers/'],
  ['Weber State Career Services events', 'https://www.weber.edu/careerservices/events/'],
  ['Ogden-Weber Tech events', 'https://www.otech.edu/events/'],
];

export function renderEventsPanel(list, annual, checkedLabel, { intro = true } = {}) {
  const upcomingHtml = list.length
    ? `<ul class="event-list">\n${list.map(renderEvent).join('\n')}\n</ul>`
    : `<p class="empty-note">No dated events are posted right now. ${intro ? 'The Job Fairs page lists the yearly events to watch for.' : 'The yearly events below are the ones to watch for.'}</p>`;
  if (intro) {
    // The Events tab shows only what's coming up; the yearly events and other calendars live on the Job Fairs page.
    return `<div class="panel-intro">
<h2 id="events-heading">Job Fairs, Workshops and Meet-and-Greets</h2>
<p>At Hill and in Northern Utah. To share this list, use <a href="job-fairs/">workathill.com/job-fairs</a>.</p>
</div>
<h3 class="group-title">Coming up <span class="group-n">${list.length}</span></h3>
${upcomingHtml}
<p class="ev-more"><a href="job-fairs/#annual">Yearly events and ${MORE_CALENDARS.length} more event calendars</a></p>
<p class="fine-print">${esc(checkedLabel)}</p>`;
  }
  // A yearly event that already has a date coming up shows once, as the dated card. Its old #an- link
  // lands on that card. The rest fold into one "Yearly events to watch for" bar.
  const norm = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const datedFor = new Map();
  for (const a of annual) {
    const e = list.find((x) => !datedFor.has(x) && (String(x.id).startsWith(`${a.id}-`) || norm(x.title) === norm(a.title)));
    if (e) datedFor.set(e, a);
  }
  const covered = new Set(datedFor.values());
  const yearly = annual.filter((a) => !covered.has(a));
  const datedHtml = list.length
    ? `<ul class="event-list">\n${list.map((e) => renderEvent(e, datedFor.has(e) ? `an-${datedFor.get(e).id}` : '')).join('\n')}\n</ul>`
    : upcomingHtml;
  return `<h3 class="group-title">Coming up <span class="group-n">${list.length}</span></h3>
${datedHtml}
<section id="annual" class="annual-sec" aria-labelledby="annual-h">
<details class="peek annual-peek">
<summary class="peek-bar"><h3 class="peek-label" id="annual-h">Yearly Events to Watch For</h3><span class="peek-text">${yearly.length} that come back each year</span>${CHEVRON}</summary>
<div class="peek-body"><ul class="annual-grid">
${yearly.map(renderAnnual).join('\n')}
</ul></div>
</details>
</section>
<details class="peek more-cal-peek">
<summary class="peek-bar"><h3 class="peek-label">More Event Calendars</h3><span class="peek-text">${MORE_CALENDARS.length} calendars from the state, the Air Force, cities and schools</span>${CHEVRON}</summary>
<div class="peek-body"><ul class="more-cal">
${MORE_CALENDARS.map(([label, url]) => `<li><a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}${NEW_TAB}</a></li>`).join('\n')}
</ul></div>
</details>
<p class="fine-print">${esc(checkedLabel)}</p>`;
}

/** "-07:00" or "-06:00": Mountain Time's offset on a local date (daylight time from the 2nd Sunday of March to the 1st Sunday of November). */
export function mountainOffset(isoDate) {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const nthSunday = (month, n) => { const first = new Date(Date.UTC(y, month - 1, 1)).getUTCDay(); return 1 + ((7 - first) % 7) + 7 * (n - 1); };
  const day = m * 100 + d;
  return day >= 300 + nthSunday(3, 2) && day < 1100 + nthSunday(11, 1) ? '-06:00' : '-07:00';
}

/** An event time for schema.org: with Mountain Time's offset, or the date alone when there's no time. */
const ldTime = (t, allDay) => (t.length === 16 && !allDay ? `${t}:00${mountainOffset(t)}` : t.slice(0, 10));

/** schema.org Event data for the dated events, so search engines can read them as events. Online events get a VirtualLocation. */
/**
 * schema.org Event data for /job-fairs/. `image` is the site's share picture (absolute URL), since events carry none
 * of their own. Dec 30, 2026: description and image added after Search Console's Events report asked for them. Price
 * ("offers"), performer and end times the calendar doesn't give are left out on purpose: we never claim a fact we don't have.
 */
export function eventsJsonLd(list, image = '') {
  const items = list.map((e) => {
    const online = /online|virtual/i.test(`${e.city || ''} ${e.venue || ''}`);
    const place = online
      ? { '@type': 'VirtualLocation', url: e.url }
      : { '@type': 'Place', name: e.venue || e.city, address: { '@type': 'PostalAddress', addressLocality: (e.city || '').replace(/,\s*(UT|Utah)$/i, ''), addressRegion: 'UT', addressCountry: 'US' } };
    return {
      '@context': 'https://schema.org',
      '@type': 'Event',
      name: e.title,
      description: eventDescription(e),
      ...(image && { image: [image] }),
      startDate: ldTime(e.start, e.allDay),
      ...(e.end && e.end > e.start && { endDate: ldTime(e.end, e.allDay) }),
      eventAttendanceMode: `https://schema.org/${online ? 'Online' : 'Offline'}EventAttendanceMode`,
      eventStatus: 'https://schema.org/EventScheduled',
      location: place,
      organizer: { '@type': 'Organization', name: e.organizer?.name || e.host, url: e.organizer?.url || e.hostUrl },
      url: e.url,
    };
  });
  return JSON.stringify(items).replace(/</g, '\\u003c');
}

/** One plain line about an event: its own details if the host gave any, otherwise its type, host and place. */
export function eventDescription(e) {
  const details = String(e.details || '').replace(/\s+/g, ' ').trim();
  if (details) return details.length > 300 ? `${details.slice(0, 297).replace(/\s+\S*$/, '')}…` : details;
  const label = EVENT_TYPES[e.type] || 'Event';
  const kind = label.charAt(0) + label.slice(1).toLowerCase(); // "Job Fair" reads as "Job fair" mid-sentence
  const where = /online|virtual/i.test(`${e.city || ''} ${e.venue || ''}`) ? 'online' : [e.venue, e.city].filter(Boolean).join(', ');
  return `${kind} hosted by ${e.organizer?.name || e.host}${where ? (where === 'online' ? ', online' : ` at ${where}`) : ''}.`;
}

/** /job-fairs/: the Events tab as its own page, so "Hill AFB job fair" searches have a page to land on. */
export function renderJobFairsPage(site, template, list, annual, checkedLabel, employerCount = 0) {
  const root = site.siteUrl.replace(/\/$/, '');
  const canonical = `${root}/job-fairs/`;
  const breadcrumbs = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.siteName, item: `${root}/` },
      { '@type': 'ListItem', position: 2, name: 'Job fairs', item: canonical },
    ],
  }).replace(/</g, '\\u003c');
  const fairs = list.filter((e) => e.type === 'job-fair').length;
  return fill(template, {
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    canonical: esc(canonical),
    ogImage: esc(`${root}/assets/og.png`),
    breadcrumbs,
    eventsLd: eventsJsonLd(list, `${root}/assets/og.png`),
    upcomingCount: String(list.length),
    fairCount: String(fairs),
    signup: renderSignupCard(site, 'job-fairs', '../', employerCount),
    events: renderEventsPanel(list, annual, checkedLabel, { intro: false }),
  });
}

// ---------- Volunteer (/volunteer/) ----------
const VOL_GROUPS = ['red-cross', 'more', 'network'];
const VOL_KEYS = ['id', 'group', 'cost', 'name', 'org', 'where', 'note', 'url', 'links', 'verified', 'sourceUrl', 'program', 'keywords'];

/** Checks data/volunteer.json: free and paid volunteer roles near Hill (Dec 30, 2026). `programs` is data/programs.json's list. */
export function validateVolunteer(file, programs = []) {
  const errors = [];
  const groups = file?.groups;
  if (!Array.isArray(groups) || groups.map((g) => g?.id).join() !== VOL_GROUPS.join()) errors.push(`"groups" must be ${VOL_GROUPS.join(', ')}, in that order`);
  for (const g of groups || []) if (!isText(g?.title, 40) || !isText(g?.intro, 200)) errors.push(`group "${g?.id}": title (≤40) and intro (≤200) are required`);
  const list = file?.items;
  if (!Array.isArray(list) || !list.length) return [...errors, '"items" must be a non-empty list'];
  const seen = new Set();
  for (const v of list) {
    const at = `item "${v?.id}"`;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(v?.id || '') || seen.has(v.id)) errors.push(`${at}: missing, bad or duplicate id`);
    seen.add(v?.id);
    for (const k of Object.keys(v || {})) if (!VOL_KEYS.includes(k)) errors.push(`${at}: unknown field "${k}"`);
    if (!VOL_GROUPS.includes(v?.group)) errors.push(`${at}: group must be one of ${VOL_GROUPS.join(', ')}`);
    if (!['free', 'paid', 'fee'].includes(v?.cost)) errors.push(`${at}: cost must be "free", "paid" or "fee"`);
    if (v?.cost === 'fee' && v?.group !== 'network') errors.push(`${at}: "fee" (dues or event fees) is only for networking groups`);
    if (v?.cost === 'paid' && v?.group === 'network') errors.push(`${at}: networking groups are "free" or "fee", not "paid"`);
    if (v?.keywords !== undefined && !(Array.isArray(v.keywords) && v.keywords.length <= 8 && v.keywords.every((k) => typeof k === 'string' && /^[a-z0-9][a-z0-9 '&-]{0,39}$/.test(k)))) errors.push(`${at}: keywords must be up to 8 lowercase words or phrases`);
    if (!isText(v?.org, 60) || !isText(v?.where, 80)) errors.push(`${at}: org (≤60) and where (≤80) are required`);
    if (v?.program !== undefined) {
      if (!programs.some((p) => p.id === v.program)) errors.push(`${at}: program "${v.program}" isn't in data/programs.json`);
      if (['name', 'note', 'url', 'links', 'verified', 'sourceUrl'].some((k) => v[k] !== undefined)) errors.push(`${at}: an item with "program" takes its name, note, link and checked month from data/programs.json`);
      continue;
    }
    if (!isText(v?.name, 60) || !isText(v?.note, 260)) errors.push(`${at}: name (≤60) and note (≤260) are required`);
    if ((v?.url === undefined) === (v?.links === undefined)) errors.push(`${at}: needs exactly one of url or links`);
    if (v?.url !== undefined && !isHttps(v.url)) errors.push(`${at}: url must be https`);
    if (v?.links !== undefined) {
      const ok = Array.isArray(v.links) && v.links.length >= 1 && v.links.length <= 3 && v.links.every((l) => l && typeof l === 'object' && Object.keys(l).every((k) => ['label', 'url'].includes(k)) && isText(l.label, 30) && isHttps(l.url));
      if (!ok) errors.push(`${at}: links must be 1 to 3 of { label (≤30), url (https) }`);
    }
    if (!isHttps(v?.sourceUrl)) errors.push(`${at}: sourceUrl must be https`);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v?.verified || '')) errors.push(`${at}: verified must be YYYY-MM`);
  }
  for (const g of VOL_GROUPS) if (!list.some((v) => v?.group === g)) errors.push(`group "${g}" has no items`);
  return errors;
}

/** Items with a "program" filled in from data/programs.json (name, link, note, checked month). */
export function volunteerItems(file, programs = []) {
  return (file?.items || []).map((v) => {
    if (!v.program) return v;
    const p = programs.find((x) => x.id === v.program);
    return p ? { ...v, name: p.name, url: p.url, note: `${p.who}.`, verified: p.verified, sourceUrl: p.sourceUrl } : null;
  }).filter(Boolean);
}

/** One card: Free or Paid, who runs it, the name, where, a line or two, and its link buttons. */
function volunteerCard(v) {
  const cost = v.cost === 'paid' ? '<span class="badge badge-paid">Paid</span>' : v.cost === 'fee' ? '<span class="badge badge-fee">Fee</span>' : '<span class="badge badge-free">Free</span>';
  const links = v.links || [{ label: 'Visit Website', url: v.url }];
  const buttons = links.map((l) => `<a class="btn-outline" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}<span class="sr-only"> for ${esc(v.name)}</span>${NEW_TAB}</a>`).join('');
  return `<li><article class="res-card vol-card" id="v-${esc(v.id)}" aria-labelledby="vh-${esc(v.id)}">
<div class="card-top">${cost}<span class="kind">${esc(v.org)}</span></div>
<h3 id="vh-${esc(v.id)}">${esc(v.name)}</h3>
<p class="desc">${esc(v.note)}</p>
<dl class="res-facts"><div><dt>Where</dt><dd>${esc(v.where)}</dd></div></dl>
<div class="card-actions">${buttons}</div>
</article></li>`;
}

/** The page's groups, in data order: a heading, one line, then the cards. */
export function renderVolunteerGroups(file, items) {
  return (file?.groups || []).map((g) => {
    const list = items.filter((v) => v.group === g.id);
    if (!list.length) return '';
    return `  <section class="vol-group" aria-labelledby="h-vol-${esc(g.id)}">
    <h2 id="h-vol-${esc(g.id)}" class="group-title">${esc(g.title)}</h2>
    <p class="note">${esc(g.intro)}</p>
    <ul class="res-grid${list.length === 4 ? ' two-up' : ''}">
${list.map(volunteerCard).join('\n')}
    </ul>
  </section>`;
  }).filter(Boolean).join('\n');
}

/** /volunteer/ ("Volunteer and Network"): free volunteer work at and near Hill, paid Red Cross jobs nearby, and local
 * networking groups (Rob, Dec 30, 2026). */
export function renderVolunteerPage(site, template, file, programs = [], employerCount = 0) {
  const root = site.siteUrl.replace(/\/$/, '');
  const canonical = `${root}/volunteer/`;
  const items = volunteerItems(file, programs);
  const breadcrumbs = JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.siteName, item: `${root}/` },
      { '@type': 'ListItem', position: 2, name: 'Volunteer and Network', item: canonical },
    ],
  }).replace(/</g, '\\u003c');
  const checked = items.map((v) => v.verified).filter(Boolean).sort()[0];
  return fill(template, {
    analytics: renderAnalytics(site),
    siteName: esc(site.siteName),
    canonical: esc(canonical),
    ogImage: esc(`${root}/assets/og.png`),
    breadcrumbs,
    groups: renderVolunteerGroups(file, items),
    checked: esc(checked ? verifiedLabel(checked) : ''),
    signup: renderSignupCard(site, 'volunteer', '../', employerCount),
  });
}

// Up to 12 so it normally shows every upcoming event and its "1 of N" matches the Events tab (Rob, Dec 30, 2026).
export const BILLBOARD_MAX = 12;
const BB_ICONS = {
  prev: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  next: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  pause: '<svg class="i-pause" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M8 5v14M16 5v14" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg><svg class="i-play" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>',
};

/**
 * Home page "Upcoming Events" billboard: one event at a time, up to BILLBOARD_MAX. Its count always agrees with
 * the Events tab: "1 of 7" when it shows them all, "1 of 12 · next 12 of 15" when there are more than it shows.
 * Without JavaScript it shows the next event and "All events". app.js turns on the controls and
 * moves to the next event every few seconds; it stops on hover, focus or Pause, and doesn't start
 * on its own for people who ask for reduced motion.
 */
export function renderNextUp(list) {
  const shown = list.slice(0, BILLBOARD_MAX);
  const n = shown.length;
  const total = list.length;
  const more = total > n ? ` · next ${n} of ${total}` : '';
  const slides = shown.map((e, k) => {
    const [, m, d] = e.start.slice(0, 10).split('-').map(Number);
    const where = (e.city || '').replace(/,\s*(UT|Utah)$/i, '');
    const when = eventWhen(e).replace(/, \d{4}/, '');
    const meta = [when, where, EVENT_TYPES[e.type] || 'Event', e.audience].filter(Boolean).join(' · ');
    return `<li class="bb-slide${k === 0 ? ' is-on' : ''}" aria-roledescription="slide" aria-label="${k + 1} of ${n}"><a class="bb-link" href="${esc(e.url)}" target="_blank" rel="noopener"><span class="ev-date bb-date" aria-hidden="true"><span class="ev-mon">${MONTHS[m - 1]}</span><span class="ev-day">${d}</span></span><span class="bb-text"><span class="bb-title">${e.audience ? `${esc(e.audience)}: ` : ''}${esc(e.title)}</span><span class="bb-meta">${esc(meta)}</span></span>${NEW_TAB}</a></li>`;
  });
  const track = n
    ? `<ul class="bb-track" aria-live="off">${slides.join('')}</ul>`
    : `<p class="bb-empty">No dated events right now. Yearly job fairs are listed under Events.</p>`;
  const ctrl = n > 1
    ? `<div class="bb-ctrl" hidden><button type="button" class="bb-btn bb-prev" aria-label="Previous event">${BB_ICONS.prev}</button><button type="button" class="bb-btn bb-pause" aria-label="Pause">${BB_ICONS.pause}</button><button type="button" class="bb-btn bb-next" aria-label="Next event">${BB_ICONS.next}</button></div>`
    : '';
  return `<section class="next-up billboard wrap" id="billboard" aria-labelledby="next-up-heading" aria-roledescription="carousel">
<div class="bb">
<div class="bb-head"><h2 class="bb-label" id="next-up-heading">Upcoming Events</h2>${n > 1 ? `<span class="bb-count" data-more="${esc(more)}" hidden>1 of ${n}${esc(more)}</span>` : ''}</div>
${ctrl}${track}<a class="next-up-all" href="#events" data-tab-link="events">${total > 1 ? `All ${total} events` : 'All events'} <span aria-hidden="true">→</span></a>
</div>
</section>`;
}

const RESOURCE_KEYS = ['id', 'name', 'cost', 'kind', 'description', 'services', 'who', 'city', 'url', 'verified', 'sourceUrl'];
// Optional: how to reach the office (Dec 25, 2026). Checked on the organization's own site; evidence in RESOURCES-REVIEW.md.
const RESOURCE_OPTIONAL = ['contact'];
const CONTACT_KEYS = ['office', 'address', 'phone', 'email', 'hours'];

/** Problems with a resource's optional "contact" block, as messages (none if it's fine or absent). */
export function contactErrors(c) {
  if (c === undefined) return [];
  if (!c || typeof c !== 'object' || Array.isArray(c)) return ['contact must be an object'];
  const errors = [];
  for (const k of Object.keys(c)) if (!CONTACT_KEYS.includes(k)) errors.push(`contact: unknown field "${k}"`);
  if (!c.phone && !c.email && !c.address) errors.push('contact needs a phone, an email or an address');
  if (c.office != null && !isText(c.office, 80)) errors.push('contact.office must be 1–80 characters');
  if (c.address != null && !isText(c.address, 100)) errors.push('contact.address must be 1–100 characters');
  if (c.phone != null && !/^\d{3}-\d{3}-\d{4}$/.test(c.phone)) errors.push('contact.phone must look like 801-777-4681');
  if (c.email != null && !/^[a-z0-9._-]+@[a-z0-9.-]+\.(gov|mil|org|edu|com)$/i.test(c.email)) errors.push('contact.email must be a plain address');
  if (c.hours != null && !isText(c.hours, 100)) errors.push('contact.hours must be 1–100 characters');
  return errors;
}

/** The contact lines for a resource, as <dl> rows: Office, Call, Email, Hours. */
function contactRows(c) {
  if (!c) return '';
  const rows = [];
  if (c.office || c.address) rows.push(`<div><dt>Office</dt><dd>${esc([c.office, c.address].filter(Boolean).join(', '))}</dd></div>`);
  if (c.phone) rows.push(`<div><dt>Call</dt><dd><a href="tel:+1${c.phone.replace(/-/g, '')}">${esc(c.phone)}</a></dd></div>`);
  if (c.email) rows.push(`<div><dt>Email</dt><dd><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></dd></div>`);
  if (c.hours) rows.push(`<div><dt>Hours</dt><dd>${esc(c.hours)}</dd></div>`);
  return rows.join('');
}
const isHttps = (u) => typeof u === 'string' && /^https:\/\/\S+$/.test(u);
const isText = (s, max) => typeof s === 'string' && s.trim().length > 0 && s.length <= max;

// ---------- Help first: the veteran Start page's collapsed line (data/veteran-help.json) ----------

const HELP_KEYS = ['id', 'name', 'what', 'url', 'contact', 'tip', 'tipLink', 'verified', 'sourceUrl'];

/** The Veterans Crisis Line, as its own site gives it (veteranscrisisline.net, checked Dec 2026). */
export const VETERAN_CRISIS = 'In crisis? <a href="tel:988">Dial 988, then press 1</a>, or <a href="sms:838255">text 838255</a>. The <a href="https://www.veteranscrisisline.net/" target="_blank" rel="noopener">Veterans Crisis Line<span class="sr-only"> (opens in new tab)</span></a> is free and confidential, any time.';

/** Checks data/veteran-help.json: local help a veteran may need before a job search. */
/**
 * Ids of help entries last checked more than `months` months before today (YYYY-MM-DD); the build warns about them.
 * A Claude task rechecks them every two months, so the default gives one month of slack for a late run.
 */
export const VETERAN_HELP_MAX_MONTHS = 3;
export function staleVeteranHelp(file, today, months = VETERAN_HELP_MAX_MONTHS) {
  const [y, m] = today.split('-').map(Number);
  const back = y * 12 + (m - 1) - months;
  const cutoff = `${Math.floor(back / 12)}-${String((back % 12) + 1).padStart(2, '0')}`;
  return (file?.help || []).filter((h) => h.verified < cutoff).map((h) => h.id);
}

export function validateVeteranHelp(file) {
  const list = file?.help;
  if (!Array.isArray(list) || !list.length) return ['"help" must be a non-empty list'];
  if (list.length > 6) return ['"help" has room for 6 at most: it stays a short, quiet list'];
  const errors = [];
  const seen = new Set();
  for (const h of list) {
    const at = `help "${h?.id}"`;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(h?.id || '') || seen.has(h.id)) errors.push(`${at}: missing, bad or duplicate id`);
    seen.add(h?.id);
    for (const k of Object.keys(h || {})) if (!HELP_KEYS.includes(k)) errors.push(`${at}: unknown field "${k}"`);
    if (!isText(h?.name, 80) || !isText(h?.what, 200)) errors.push(`${at}: name (≤80) and what (≤200) are required`);
    if (!isHttps(h?.url) || !isHttps(h?.sourceUrl)) errors.push(`${at}: url and sourceUrl must be https`);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(h?.verified || '')) errors.push(`${at}: verified must be YYYY-MM`);
    if (h?.contact === undefined) errors.push(`${at}: needs a contact (phone, email or address)`);
    // Optional extra line under the entry (e.g. what to know before hiring a lawyer), with at most one https link.
    if (h?.tip !== undefined && !isText(h.tip, 260)) errors.push(`${at}: tip must be text (≤260)`);
    if (h?.tipLink !== undefined) {
      if (h.tip === undefined) errors.push(`${at}: tipLink needs a tip`);
      const ok = h.tipLink && typeof h.tipLink === 'object' && Object.keys(h.tipLink).every((k) => ['text', 'url'].includes(k));
      if (!ok || !isText(h.tipLink.text, 60) || !isHttps(h.tipLink.url)) errors.push(`${at}: tipLink must be { text (≤60), url (https) }`);
    }
    errors.push(...contactErrors(h?.contact).map((m) => `${at}: ${m}`));
  }
  return errors;
}

/** An entry's optional extra line, with its one link. */
function helpTip(h) {
  if (!h.tip) return '';
  const link = h.tipLink ? ` <a href="${esc(h.tipLink.url)}" target="_blank" rel="noopener">${esc(h.tipLink.text)}${NEW_TAB}</a>` : '';
  return `<p class="help-tip">${esc(h.tip)}${link}</p>`;
}

/** One collapsed line under the veteran Start page intro: help to sort out before (or while) job hunting. Closed by default. */
export function renderHelpFirst(list) {
  if (!list?.length) return '';
  const checked = list.map((h) => h.verified).sort()[0];
  return `  <details class="help-first">
    <summary><span class="help-first-text">Need help with benefits, health care, counseling or housing first?</span>${CHEVRON}</summary>
    <div class="help-first-body">
    <p class="help-crisis">${VETERAN_CRISIS}</p>
    <ul class="help-list">
${list.map((h) => `      <li><a href="${esc(h.url)}" target="_blank" rel="noopener">${esc(h.name)}${NEW_TAB}</a><p>${esc(h.what)}</p><dl class="res-facts start-contact">${contactRows(h.contact)}</dl>${helpTip(h)}</li>`).join('\n')}
    </ul>
    <p class="note">Last checked ${verifiedLabel(checked)}</p>
    </div>
  </details>
`;
}

export function validateResources(file) {
  const errors = [];
  const seen = new Set();
  if (!Array.isArray(file?.resources)) return ['"resources" must be a list'];
  for (const r of file.resources) {
    const at = `resource "${r?.id}"`;
    for (const k of RESOURCE_KEYS) if (!(k in (r || {}))) errors.push(`${at}: missing "${k}"`);
    for (const k of Object.keys(r || {})) if (!RESOURCE_KEYS.includes(k) && !RESOURCE_OPTIONAL.includes(k)) errors.push(`${at}: unknown field "${k}"`);
    for (const msg of contactErrors(r?.contact)) errors.push(`${at}: ${msg}`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(r?.id || '')) errors.push(`${at}: bad id`);
    if (seen.has(r?.id)) errors.push(`${at}: duplicate id`);
    seen.add(r?.id);
    if (!['free', 'paid'].includes(r?.cost)) errors.push(`${at}: cost must be "free" or "paid"`);
    if (!(r?.kind in RESOURCE_KINDS)) errors.push(`${at}: unknown kind "${r?.kind}"`);
    if (r?.kind === 'builder' && r?.cost !== 'free') errors.push(`${at}: online resume builders must be free`);
    if (!isText(r?.name, 80)) errors.push(`${at}: name must be 1–80 characters`);
    if (!isText(r?.description, 160)) errors.push(`${at}: description must be 1–160 characters`);
    if (!isText(r?.who, 100) || !isText(r?.city, 40)) errors.push(`${at}: "who" (≤100) and "city" (≤40) are required`);
    if (!Array.isArray(r?.services) || r.services.length < 1 || r.services.length > 6 || !r.services.every((x) => isText(x, 40))) errors.push(`${at}: 1–6 services, each ≤40 characters`);
    if (!isHttps(r?.url) || !isHttps(r?.sourceUrl)) errors.push(`${at}: url and sourceUrl must be https`);
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(r?.verified || '')) errors.push(`${at}: verified must be YYYY-MM`);
  }
  return errors;
}

export function validateEvents(file, sourcesFile) {
  const errors = [];
  const types = Object.keys(EVENT_TYPES);
  if (!Array.isArray(file?.events) || !Array.isArray(file?.annual)) return ['"events" and "annual" must be lists'];
  const ids = new Set();
  for (const e of file.events) {
    const at = `event "${e?.id}"`;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e?.id || '') || ids.has(e.id)) errors.push(`${at}: missing, bad or duplicate id`);
    ids.add(e?.id);
    if (!isText(e?.title, 120)) errors.push(`${at}: title must be 1–120 characters`);
    if (!types.includes(e?.type)) errors.push(`${at}: type must be one of ${types.join(', ')}`);
    if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(e?.start || '')) errors.push(`${at}: start must be YYYY-MM-DD or YYYY-MM-DDTHH:MM`);
    if (e?.end != null && !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(e.end)) errors.push(`${at}: bad end`);
    if (!isText(e?.city, 60) || !isText(e?.host, 80)) errors.push(`${at}: city and host are required`);
    if (!isHttps(e?.url) || !isHttps(e?.sourceUrl)) errors.push(`${at}: url and sourceUrl must be https`);
    if (!isHttps(e?.hostUrl)) errors.push(`${at}: hostUrl (the host's own home page) is required and must be https`);
    if (e?.details != null && !isText(e.details, 200)) errors.push(`${at}: details must be text (≤200)`);
  }
  for (const h of sourcesFile?.hosts || []) {
    if (!isText(h?.name, 80) || !isHttps(h?.url)) errors.push(`event-sources.json: host "${h?.name}" needs a name and an https url`);
  }
  for (const a of sourcesFile?.audiences || []) {
    if (!isText(a?.title, 120) || !/^\d{4}-\d{2}-\d{2}$/.test(a?.date || '') || !isText(a?.audience, 40) || !isText(a?.statedBy, 80) || !isHttps(a?.sourceUrl)) errors.push(`event-sources.json: audience for "${a?.title}" needs title, date, audience, statedBy and an https sourceUrl`);
  }
  for (const a of file.annual) {
    const at = `annual "${a?.id}"`;
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a?.id || '') || ids.has(a.id)) errors.push(`${at}: missing, bad or duplicate id`);
    ids.add(a?.id);
    if (!types.includes(a?.type)) errors.push(`${at}: bad type`);
    if (!isText(a?.title, 120) || !isText(a?.timing, 160) || !isText(a?.host, 80)) errors.push(`${at}: title, timing and host are required`);
    if (!isHttps(a?.url) || !isHttps(a?.sourceUrl)) errors.push(`${at}: url and sourceUrl must be https`);
  }
  try {
    new RegExp(sourcesFile?.keywords || '');
  } catch {
    errors.push('event-sources.json: keywords is not a valid pattern');
  }
  for (const src of sourcesFile?.sources || []) {
    if (src.type !== 'tribe' || !isHttps(src.base) || !src.id || !src.name) errors.push(`event-sources.json: source "${src.id}" needs id, name, type "tribe" and an https base`);
  }
  return errors;
}

// ---------- site-wide search (pages, training, resources, programs, events) ----------

const PAGE_PATH = /^(?:(?:get-trained|building|news|how-hiring-works|about|employers|openings|future-jobs|cleared|career-moves|volunteer)\/(?:#[a-z0-9-]+)?|\?tab=(?:resume|events)(?:#[a-z0-9-]+)?|#[a-z0-9-]+)$/;
const PAGE_KEYS = ['id', 'title', 'kind', 'path', 'keywords'];

/** Checks data/site-pages.json: the hand-listed pages and sections the search box should find. */
export function validateSitePages(file) {
  const errors = [];
  if (!Array.isArray(file?.pages)) return ['"pages" must be a list'];
  const seen = new Set();
  for (const p of file.pages) {
    const at = `page "${p?.id}"`;
    for (const k of Object.keys(p || {})) if (!PAGE_KEYS.includes(k)) errors.push(`${at}: unknown field "${k}"`);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p?.id || '') || seen.has(p?.id)) errors.push(`${at}: missing, bad or duplicate id`);
    seen.add(p?.id);
    if (!isText(p?.title, 90) || !isText(p?.kind, 30)) errors.push(`${at}: title (≤90) and kind (≤30) are required`);
    if (!PAGE_PATH.test(p?.path || '')) errors.push(`${at}: path must be a site page like "get-trained/#funding", "?tab=resume" or "#more-ways"`);
    const kw = p?.keywords;
    if (!Array.isArray(kw) || !kw.length || kw.length > 30) errors.push(`${at}: keywords must be a list of 1–30 terms`);
    else for (const k of kw) if (!isText(k, 40) || k !== k.toLowerCase()) errors.push(`${at}: keyword "${k}" must be lowercase text (≤40)`);
  }
  return errors;
}

/**
 * Everything besides employers that the search box finds, in display-tie order: hand-listed
 * pages first, then training, resume resources, programs and events (from their own data).
 * Each entry has `path` (relative to the site root) or `url` (an outside site, opened in a new tab).
 */
export function pageEntries(sitePages, extras = {}, training = []) {
  const out = [];
  for (const p of sitePages || []) out.push({ id: `s-${p.id}`, kind: p.kind, title: p.title, path: p.path, keywords: p.keywords });
  if (extras.resumeCheckLive) {
    out.push({
      id: 's-resume-check', kind: 'Resume Help', title: 'Resume screen checker: will your resume pass the screen?', path: 'resume-check/',
      keywords: ['resume checker', 'resume check', 'resume scanner', 'resume score', 'ats', 'applicant tracking system', 'keywords', 'resume keywords', 'screening', 'knockout questions', 'federal resume', 'usajobs resume', 'specialized experience'],
    });
  }
  if (extras.hiringReportLive) {
    out.push({
      id: 's-hiring-report', kind: 'News', title: 'Hill hiring report: who is posting jobs this month', path: 'hiring-report/',
      keywords: ['hiring report', 'hiring trends', 'job market', 'statistics', 'stats', 'how many jobs', "who's hiring", 'most jobs', 'report', 'trends'],
    });
  }
  // Job-type pages: found by their name and by every employer role they list ("machinist", "isso").
  for (const t of extras.jobTypes?.types || []) {
    const roles = [...new Set(jobTypeEmployers(t, extras.employers || []).flatMap((r) => r.roles))];
    out.push({ id: `j-${t.id}`, kind: 'Job type', title: `${t.name} jobs at Hill`, path: `jobs/${t.id}/`, keywords: [t.name, ...roles] });
  }
  // Program pages: found by their names and by every employer role that names the program ("f135").
  for (const m of extras.missions?.missions || []) {
    const roles = [...new Set(missionEmployers(m, extras.employers || []).flatMap((r) => r.roles))];
    out.push({ id: `m-${m.id}`, kind: 'Program', title: `${m.short} jobs at Hill`, path: `programs/${m.id}/`, keywords: [m.name, m.short, ...roles].slice(0, 30), text: m.intro });
  }
  for (const p of extras.paths || []) {
    if (!p.href) out.push({ id: `st-${p.id}`, kind: 'Start here', title: p.title, path: `start/${p.id}/`, keywords: [p.label, p.title], text: p.intro });
  }
  for (const t of training) {
    out.push({
      id: `t-${t.id}`, kind: 'Training', title: t.name, context: `${t.provider} · ${t.city}`, path: `get-trained/#t-${t.id}`,
      // The name is a keyword too, so synonym groups apply to it ("welder" finds "Welding Technology").
      keywords: [t.name, t.search, TRAINING_SECTIONS[t.section]?.[0]].filter(Boolean),
      text: [t.credential, t.note].filter(Boolean).join('. '),
    });
  }
  for (const r of extras.resources || []) {
    out.push({
      id: `r-${r.id}`, kind: 'Resume Help', title: r.name, context: `${RESOURCE_KINDS[r.kind] || ''} · ${r.city}`, path: `?tab=resume#r-${r.id}`,
      keywords: [...r.services, RESOURCE_KINDS[r.kind]].filter(Boolean), text: `${r.description} ${r.who}`,
      last: r.cost === 'paid', // paid resume writers follow free help, as on the Resume Help tab
    });
  }
  for (const p of extras.programs || []) {
    out.push({ id: `p-${p.id}`, kind: 'Program', title: p.name, context: PROGRAM_KINDS[p.kind] || '', url: p.url, keywords: [PROGRAM_KINDS[p.kind]].filter(Boolean), text: p.who });
  }
  // Volunteer cards (Dec 30, 2026): each one is found by its name, org, note and own keywords, and opens its card on
  // /volunteer/. Networking-group cards add "meet people" and "professional groups", never a "network" word: those mean IT
  // networking on this site (data/synonyms.json). The plain word "volunteer" stays on the page's own entry, so a search for it shows the page first. The museum card is left out here because its program entry above already finds it.
  for (const v of extras.volunteer || []) {
    if (v.program) continue;
    out.push({
      id: `v-${v.id}`, kind: v.group === 'network' ? 'Networking' : 'Volunteer', title: v.name, context: `${{ paid: 'Paid', fee: 'Fee' }[v.cost] || 'Free'} · ${v.org}`, path: `volunteer/#v-${encodeURIComponent(v.id)}`,
      keywords: [...(v.cost === 'paid' ? ['paid job'] : []), ...(v.group === 'network' ? ['meet people', 'professional groups'] : []), v.org.toLowerCase(), ...(v.keywords || [])], text: `${v.note} ${v.where}.`,
    });
  }
  for (const a of extras.annual || []) {
    out.push({ id: `an-${a.id}`, kind: 'Event', title: a.title, context: a.host, path: `job-fairs/#an-${encodeURIComponent(a.id)}`, keywords: [EVENT_TYPES[a.type]].filter(Boolean), text: a.timing });
  }
  for (const e of extras.events || []) {
    out.push({
      id: `ev-${e.id}`, kind: 'Event', title: e.title, context: [eventWhen(e).split(' · ')[0], e.city].filter(Boolean).join(' · '),
      path: `job-fairs/#ev-${encodeURIComponent(e.id)}`, keywords: [EVENT_TYPES[e.type]].filter(Boolean), text: [e.host, e.audience, e.details].filter(Boolean).join('. '),
    });
  }
  return out;
}

export function renderBase(baseId, base, allEmployers, site, template, jobCounts = null, synonyms = null, careerTitles = null, extras = {}) {
  const employers = allEmployers
    .filter((e) => e.base === baseId)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base', numeric: true }));
  const depth = base.path.split('/').filter(Boolean).length;
  const prefix = depth ? '../'.repeat(depth) : './';
  const { typeChips, catChips, whereChip, vetChip } = renderChips(employers);
  const add = listingLink(site, prefix, 'add');
  const recruiterLink = add
    ? `<a class="recruiter" href="${esc(add.href)}"${add.newTab ? ' target="_blank" rel="noopener"' : ''}>Recruiter? Add or update your company${add.newTab ? NEW_TAB : ''}</a>`
    : '';
  const canonical = site.siteUrl.replace(/\/$/, '') + base.path;
  const description = `${countText(employers.length)} hiring at ${base.name}, ${base.state}: defense contractors and federal employers, with direct links to each careers page.`;
  const moreWays = renderMoreWays(extras.programs || []);
  return fill(template, {
    nudge: renderNudge(site, prefix),
    analytics: renderAnalytics(site),
    title: esc(`${site.siteName}: who's hiring at ${base.name}`),
    description: esc(description),
    canonical: esc(canonical),
    ogImage: esc(site.siteUrl.replace(/\/$/, '') + '/assets/og.png'),
    prefix,
    siteName: esc(site.siteName),
    baseName: esc(base.name),
    ownerNote: renderOwnerNote(site, prefix),
    baseLabel: esc(`${base.name}, ${STATE_NAMES[base.state] || base.state}`),
    count: countText(employers.length),
    total: String(employers.length),
    recruiterLink,
    signupFooter: renderSignupFooter(site, prefix),
    contactForm: renderContact(site, prefix),
    typeChips,
    catChips,
    whereChip,
    vetChip,
    cards: employers.map((e) => renderCard(e, site, jobCounts, 'h2', prefix)).join('\n'),
    searchData: searchData(employers, synonyms, jobCounts, careerTitles, extras.pagesFile ? prefix + extras.pagesFile : ''),
    resourceCount: String((extras.resources || []).length),
    eventCount: String((extras.events || []).length),
    nextUp: renderNextUp(extras.events || []),
    startRow: renderStartRow(extras.paths || [], prefix),
    newsPreview: renderNewsPreview(extras.news || [], prefix),
    openingsLink: `<a class="menu-btn openings-btn" href="${prefix}openings/">${extras.openingsCount ? `Latest Openings (${extras.openingsCount})` : 'Latest Openings'}</a>`,
    chevron: CHEVRON,
    resourcesPanel: renderResourcesPanel(extras.resources || [], prefix, extras.resumeCheckLive),
    moreWays: moreWays.section,
    moreWaysEmptyLink: moreWays.emptyLink,
    moreWaysFooterLink: moreWays.footerLink,
    eventsPanel: renderEventsPanel(extras.events || [], extras.annual || [], extras.eventsChecked || ''),
    sponsorSlot: renderSponsorSlot(extras.sponsor || null, site, prefix, 'home'),
    advertiseFooterLink: advertiseStatus(site) === 'live' ? `<li><a href="${prefix}advertise/">Sponsor</a></li>` : '',
  });
}

const SOURCE_TYPES = ['eightfold', 'workday', 'phenom', 'workable', 'applicantpro', 'es3', 'radancy-sitemap', 'greenhouse', 'afcs', 'workable-company', 'directemployers', 'paylocity', 'sti'];
// Federal employers get their titles from USAJOBS. The one extra source a federal card may have is
// Air Force Civilian Service's Direct Hire list, which is added to its USAJOBS openings (jobsByEmployer).
const FEDERAL_SOURCE_TYPES = ['afcs'];

export function validateJobSources(cfg, data) {
  const errors = [];
  const ids = new Set(data.employers.map((e) => e.id));
  for (const [id, src] of Object.entries(cfg?.sources || {})) {
    if (!ids.has(id)) errors.push(`"${id}" is not an employer id`);
    if (!SOURCE_TYPES.includes(src?.type)) errors.push(`"${id}": unknown type "${src?.type}"`);
    const fed = data.employers.find((e) => e.id === id)?.type === 'federal';
    if (fed && !FEDERAL_SOURCE_TYPES.includes(src?.type)) errors.push(`"${id}" is federal; federal titles come from USAJOBS`);
    if (!fed && FEDERAL_SOURCE_TYPES.includes(src?.type)) errors.push(`"${id}": type "${src.type}" is only for federal employers`);
  }
  for (const id of Object.keys(cfg?.skipped || {})) {
    if (!ids.has(id)) errors.push(`skipped "${id}" is not an employer id`);
    if (cfg.sources?.[id]) errors.push(`"${id}" is both a source and skipped`);
  }
  return errors;
}

export function validatePlaces(p) {
  const errors = [];
  for (const key of ['hillNames', 'places', 'state']) {
    if (!Array.isArray(p?.[key]) || !p[key].length || p[key].some((x) => typeof x !== 'string' || !x.trim())) errors.push(`"${key}" must be a non-empty list of names`);
  }
  return errors;
}

// ---------- main ----------

async function main() {
  const argv = process.argv.slice(2);
  const checkOnly = argv.includes('--check');
  const outArg = argv.includes('--out') ? argv[argv.indexOf('--out') + 1] : null;
  const DIST = outArg ? path.resolve(outArg) : path.join(ROOT, 'dist');
  const [data, schema, site, synonyms, jobSources, places, resourcesFile, eventsFile, eventSources, programsFile, trainingFile, sitePagesFile] = await Promise.all([
    readJson('data/employers.json'),
    readJson('data/employers.schema.json'),
    // --site FILE swaps in other site settings (e.g. to preview the email signup before setup).
    argv.includes('--site') ? JSON.parse(await readFile(path.resolve(argv[argv.indexOf('--site') + 1]), 'utf8')) : readJson('data/site.json'),
    readJson('data/synonyms.json'),
    readJson('data/job-sources.json'),
    readJson('data/locations.json'),
    readJson('data/resources.json'),
    readJson('data/events.json'),
    readJson('data/event-sources.json'),
    readJson('data/programs.json'),
    readJson('data/training.json'),
    readJson('data/site-pages.json'),
  ]);
  const jobTypes = await readJson('data/job-types.json');
  const newsletterPlan = await readJson('data/newsletter-plan.json');
  const pathsFile = await readJson('data/paths.json');
  const missions = await readJson('data/missions.json');
  const constructionFile = await readJson('data/construction.json');
  const newsFile = await readJson('data/news.json');
  const hiringReportFile = await readJson('data/hiring-report.json');
  const nearbyFile = await readJson('data/nearby.json');
  const noticesFile = await readJson('data/notices.json');
  const sponsorsFile = await readJson('data/sponsors.json');
  const veteranHelp = await readJson('data/veteran-help.json');
  const volunteerFile = await readJson('data/volunteer.json');
  const startCtx = {
    programs: programsFile.programs, resources: resourcesFile.resources, training: trainingFile.training, jobTypes, employers: data.employers,
    guide: guideSections(await readFile(path.join(ROOT, 'templates/guide.html'), 'utf8')),
    veteranHelp,
  };
  const rolesIndex = Search.createIndex(
    data.employers.map((e) => ({ id: e.id, name: e.name, description: e.description, roles: e.roles || [], titles: [] })),
    synonyms,
  );

  const errors = [
    ...validateData(data, schema),
    ...Search.validateSynonyms(synonyms).map((e) => `synonyms.json: ${e}`),
    ...validateCategoryTerms(synonyms).map((e) => `synonyms.json: ${e}`),
    ...validateJobSources(jobSources, data).map((e) => `job-sources.json: ${e}`),
    ...validatePlaces(places).map((e) => `locations.json: ${e}`),
    ...validateResources(resourcesFile).map((e) => `resources.json: ${e}`),
    ...validatePrograms(programsFile).map((e) => `programs.json: ${e}`),
    ...validateTraining(trainingFile, rolesIndex).map((e) => `training.json: ${e}`),
    ...validateSitePages(sitePagesFile).map((e) => `site-pages.json: ${e}`),
    ...validateEvents(eventsFile, eventSources).map((e) => `events.json: ${e}`),
    ...validateJobTypes(jobTypes, data.employers).map((e) => `job-types.json: ${e}`),
    ...validateNewsletter(site).map((e) => `site.json newsletter: ${e}`),
    ...validatePlan(newsletterPlan, data.employers, trainingFile.training, constructionFile.projects).map((e) => `newsletter-plan.json: ${e}`),
    ...validateContact(site).map((e) => `site.json contact: ${e}`),
    ...validateAnalytics(site).map((e) => `site.json: ${e}`),
    ...validateIndexNow(site).map((e) => `site.json: ${e}`),
    ...validateResumeCheck(site).map((e) => `site.json: ${e}`),
    ...validateAdvertise(site).map((e) => `site.json: ${e}`),
    ...validateOwner(site).map((e) => `site.json: ${e}`),
    ...validateHiringReportStatus(site).map((e) => `site.json: ${e}`),
    ...validateHiringReport(hiringReportFile).map((e) => `hiring-report.json: ${e}`),
    ...validateSponsors(sponsorsFile, data.employers, trainingFile.training).map((e) => `sponsors.json: ${e}`),
    ...validatePaths(pathsFile, startCtx).map((e) => `paths.json: ${e}`),
    ...validateMissions(missions, data.employers).map((e) => `missions.json: ${e}`),
    ...validateConstruction(constructionFile, data.employers, missions).map((e) => `construction.json: ${e}`),
    ...validateNews(newsFile, { projects: constructionFile.projects, employers: data.employers, missions, jobTypes }).map((e) => `news.json: ${e}`),
    ...validateNearby(nearbyFile, data.employers).map((e) => `nearby.json: ${e}`),
    ...validateNotices(noticesFile, data.employers).map((e) => `notices.json: ${e}`),
    ...validateVeteranHelp(veteranHelp).map((e) => `veteran-help.json: ${e}`),
    ...validateVolunteer(volunteerFile, programsFile.programs).map((e) => `volunteer.json: ${e}`),
  ];
  if (errors.length) {
    console.error(`✗ ${errors.length} data error(s):\n  - ${errors.join('\n  - ')}`);
    process.exit(1);
  }
  console.log(`✓ data valid: ${data.employers.length} employers, ${Object.keys(data.bases).length} base(s)`);
  // Board notices (data/notices.json): attach today's to each employer it covers; expired ones drop out.
  const notices = activeNotices(noticesFile, mountainDate(new Date()));
  for (const e of data.employers) if (notices.has(e.id)) e.boardNotice = notices.get(e.id);
  // Veteran "help first" entries: rechecked every two months; warn if one slips past three.
  const staleHelp = staleVeteranHelp(veteranHelp, mountainDate(new Date()));
  if (staleHelp.length) console.warn(`WARN: veteran-help.json: not checked in over ${VETERAN_HELP_MAX_MONTHS} months: ${staleHelp.join(', ')} (recheck on each one's own site; see data/RESOURCES-REVIEW.md)`);
  const staleVol = staleVeteranHelp({ help: volunteerItems(volunteerFile, programsFile.programs) }, mountainDate(new Date()));
  if (staleVol.length) console.warn(`WARN: volunteer.json: not checked in over ${VETERAN_HELP_MAX_MONTHS} months: ${staleVol.join(', ')} (recheck on each one's own site; see data/VOLUNTEER-REVIEW.md)`);
  // Veteran-owned labels (SBA VetCert): one whose certificate has ended comes off until it's rechecked.
  for (const id of dropExpiredVetCerts(data.employers, mountainDate(new Date()))) console.warn(`WARN: ${id}: its SBA veteran certificate has ended; the Veteran-Owned label is off until it's rechecked (data/VETERAN-OWNED-REVIEW.md)`);
  if (notices.size) console.log(`  board notices: ${[...new Set(notices.values())].map((n) => `${n.id} (${n.employers.length} employers, until ${n.until})`).join(', ')}`);
  if (checkOnly) return;

  const template = await readFile(path.join(ROOT, 'templates/base.html'), 'utf8');
  // USAJOBS counts. Any failure here only drops the counts; it never stops the build.
  let jobCounts = null;
  if (!argv.includes('--no-counts')) {
    try {
      const envFile = path.join(ROOT, '.env');
      if (existsSync(envFile)) process.loadEnvFile(envFile); // existing env vars (CI secrets) win
      jobCounts = await fetchUsajobs(data.employers, {
        key: process.env.USAJOBS_API_KEY,
        email: process.env.USAJOBS_EMAIL,
        apiUrl: process.env.USAJOBS_API_URL || undefined, // tests point this at a local fake API
      });
      if (jobCounts) {
        const got = Object.keys(jobCounts.counts).length;
        const titled = Object.values(jobCounts.titles).reduce((n, t) => n + t.length, 0);
        if (got) console.log(`✓ USAJOBS counts: ${got}/${jobCounts.eligible} (checked ${jobCounts.checkedAt}), ${titled} job titles`);
        else console.warn(`WARN: USAJOBS counts: 0/${jobCounts.eligible}, building without counts`);
      }
    } catch (err) {
      console.warn(`WARN: USAJOBS counts failed (${err?.name || 'error'}), building without counts`);
      jobCounts = null;
    }
  }

  // Contractor job titles from careers sites (Hill AFB + Northern Utah only). Never stops the build.
  let careerTitles = null;
  let careers = null;
  if (!argv.includes('--no-careers')) {
    try {
      const r = await fetchCareers(jobSources, places);
      careers = r;
      careerTitles = r.titles;
      const ok = Object.keys(r.titles).length;
      const total = Object.values(r.titles).reduce((n, t) => n + t.length, 0);
      const all = Object.keys(jobSources.sources).length;
      console.log(`${ok === all ? '✓' : 'WARN:'} Contractor job titles: ${ok}/${all} sources, ${total} titles near Hill`);
      console.log(`  near Hill, by employer: ${Object.entries(r.titles).map(([id, t]) => `${id} ${t.length}`).join(', ')}`);
    } catch (err) {
      console.warn(`WARN: contractor job titles failed (${err?.name || 'error'}), building without them`);
    }
  }

  // Events: curated ones plus job-related events read from public calendars. Never stops the build.
  const today = mountainDate(new Date());
  let pulled = [];
  let eventsChecked = 'Dates come from each host, so check the event page before you go.';
  if (!argv.includes('--no-events')) {
    try {
      const r = await fetchEvents(eventSources, places, { today });
      pulled = r.events;
      const ok = eventSources.sources.length - Object.keys(r.failed).length;
      eventsChecked = `Dates come from each host, so check the event page before you go. Event calendars last checked ${dateLabel(today)}.`;
      console.log(`${ok === eventSources.sources.length ? '✓' : 'WARN:'} Event calendars: ${ok}/${eventSources.sources.length} read, ${pulled.length} job-related events nearby`);
    } catch (err) {
      console.warn(`WARN: event calendars failed (${err?.name || 'error'}), showing curated events only`);
    }
  }
  // --history FILE keeps first-seen dates between builds (CI restores it from the Actions cache).
  // Next to it, careers-last-good.json keeps each careers site's last good read: a site that can't be
  // read today (usually "too many requests") shows its openings from up to 3 days ago, with that date.
  const historyPath = argv.includes('--history') ? path.resolve(argv[argv.indexOf('--history') + 1]) : null;
  if (historyPath && careers) {
    const lastGoodPath = path.join(path.dirname(historyPath), 'careers-last-good.json');
    let prevGood = null;
    try {
      prevGood = JSON.parse(await readFile(lastGoodPath, 'utf8'));
    } catch {
      prevGood = null;
    }
    const r = useLastGood(careers, prevGood, today);
    careers = r.careers;
    careerTitles = careers.titles;
    for (const id of r.reused) console.warn(`WARN: Careers titles: ${id} couldn't be read today; showing its openings from ${careers.checked[id]}`);
    await mkdir(path.dirname(lastGoodPath), { recursive: true });
    await writeFile(lastGoodPath, JSON.stringify(r.lastGood));
  }

  // Every opening as a job record (link, posted date, pay), plus when each was first seen.
  const jobsById = jobsByEmployer(data.employers, jobCounts, careers, today);
  let historyStarted = null;
  if (historyPath) {
    let prev = null;
    try {
      prev = JSON.parse(await readFile(historyPath, 'utf8'));
    } catch {
      prev = null; // first run, or an unreadable file: start a new history
    }
    const hadHistory = !!prev;
    const next = applyHistory(jobsById, prev, today);
    historyStarted = next.started;
    // Only save when this build actually read openings, so a failed fetch doesn't age every entry out.
    if (Object.keys(jobsById).length) {
      await mkdir(path.dirname(historyPath), { recursive: true });
      await writeFile(historyPath, JSON.stringify(next));
    }
    console.log(`✓ title history: ${Object.keys(next.seen).length} titles (${hadHistory ? `since ${next.started}` : 'new history started today'})`);
  }
  const openingsCount = Object.values(jobsById).reduce((n, j) => n + j.length, 0);

  // Pay from contractors' own postings, for openings whose job list doesn't carry it. Needs --history's
  // folder, because each posting is read once and remembered there. Never stops the build.
  if (historyPath && careers && !argv.includes('--no-pay')) {
    const payPath = path.join(path.dirname(historyPath), 'posting-pay.json');
    let payCache = null;
    try {
      payCache = JSON.parse(await readFile(payPath, 'utf8'));
    } catch {
      payCache = null; // first run, or an unreadable file: read the postings again
    }
    try {
      const { cache, stats } = await addPostedPay(jobsById, jobSources, places, { cache: payCache, today });
      await writeFile(payPath, JSON.stringify(cache));
      console.log(`✓ posted pay: read ${stats.read} postings (${stats.withPay} list pay), ${stats.remembered} already known, ${stats.waiting} waiting for the next build`);
    } catch (err) {
      console.warn(`WARN: posted pay failed (${err?.name || 'error'}), building with the pay the job lists give`);
    }
    const tally = Object.entries(jobsById).map(([id, list]) => [id, list.filter((j) => j.pay).length, list.length]).sort((a, b) => b[2] - a[2]);
    console.log(`  openings with pay: ${tally.map(([id, k, of]) => `${id} ${k}/${of}`).join(', ')}`);
  }

  // --hiring-record FILE: today's openings for the permanent hiring record (scripts/record-history.mjs
  // adds it to the hiring-history branch). Job types and programs are counted the same way their pages count them.
  // (Not --snapshot: that one is the newsletter's weekly snapshot, further down.)
  if (argv.includes('--hiring-record')) {
    const snapFile = path.resolve(argv[argv.indexOf('--hiring-record') + 1]);
    const typeChecks = jobTypes.types.map((t) => ({ id: t.id, who: new Set(jobTypeEmployers(t, data.employers).map((r) => r.e.id)), ok: jobTypeMatcher(t) }));
    const progChecks = missions.missions.map((m) => ({ id: m.id, ok: (title) => m.titles.some((p) => new RegExp(p, 'i').test(title)) }));
    const snap = makeSnapshot({
      date: today,
      builtAt: new Date().toISOString(),
      employers: data.employers,
      jobsById,
      jobCounts,
      careers,
      careerSourceIds: Object.keys(jobSources.sources),
      usajobsIds: data.employers.filter((e) => apiParamsFromJobsUrl(e.jobsUrl)).map((e) => e.id),
      historyStarted,
      jobTypesFor: (id, title) => typeChecks.filter((c) => c.who.has(id) && c.ok(title)).map((c) => c.id),
      programsFor: (title) => progChecks.filter((c) => c.ok(title)).map((c) => c.id),
    });
    await mkdir(path.dirname(snapFile), { recursive: true });
    await writeFile(snapFile, JSON.stringify(snap));
    console.log(`✓ hiring record: ${snap.totals.openings} openings, ${snap.reads.read} employers read, ${snap.reads.reused} reused, ${snap.reads.failed} failed → ${path.relative(ROOT, snapFile)}`);
  }

  const curated = eventsFile.events.map((e) => ({ ...e, start: e.start, end: e.end || null, allDay: !/T/.test(e.start), venue: e.venue || '' }));
  const eventList = upcoming([...curated, ...pulled], today);
  const extras = { news: newsFile.items, resources: resourcesFile.resources, events: eventList, annual: eventsFile.annual, eventsChecked, programs: programsFile.programs, volunteer: volunteerItems(volunteerFile, programsFile.programs), openingsCount, paths: pathsFile.paths };
  extras.resumeCheckLive = resumeCheckStatus(site) === 'live';
  extras.hiringReportLive = hiringReportStatus(site) === 'live';
  // Today's site sponsor (approved, in its dates), or none. It never touches listings or their order.
  const siteSponsor = pickSponsor(sponsorsFile, 'site', today);
  extras.sponsor = siteSponsor;
  if (siteSponsor) console.log(`✓ sponsor box: ${siteSponsor.name} (labeled Sponsored)`);
  extras.pages = pageEntries(sitePagesFile.pages, { ...extras, jobTypes, missions, employers: data.employers }, trainingFile.training);
  // The pages list goes in its own file, named with a hash of its contents so a new build is never
  // served an old cached copy; the home and directory pages point to it (see searchData).
  const pagesJson = searchPagesData(extras.pages);
  extras.pagesFile = `search-pages.json?v=${createHash('sha256').update(pagesJson).digest('hex').slice(0, 10)}`;

  if (!contactReady(site) && !site.form) console.warn('WARN: no contact.web3formsKey or "form" config in data/site.json; "Suggest a change" and recruiter links are left out.');
  if (!contactReady(site)) console.warn('WARN: data/site.json has no contact.web3formsKey; the Let\'s Connect form is left out.');
  if (!newsletterReady(site)) console.warn('WARN: data/site.json newsletter.subscribeUrl is not set; the email signup is left out.');

  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
  await cp(path.join(ROOT, 'assets'), path.join(DIST, 'assets'), { recursive: true });
  await cp(path.join(ROOT, 'CNAME'), path.join(DIST, 'CNAME'));
  await writeFile(path.join(DIST, '.nojekyll'), '');
  await writeFile(path.join(DIST, 'search-pages.json'), pagesJson);

  const gz = async (rel) => gzipSync(await readFile(path.join(DIST, rel))).length;
  const sharedAssets = ['assets/styles.css', 'assets/search.js', 'assets/app.js', 'assets/favicon.svg'];
  let failed = false;
  for (const [id, base] of Object.entries(data.bases)) {
    const html = withSecurityMeta(renderBase(id, base, data.employers, site, template, jobCounts, synonyms, careerTitles, extras));
    const dir = path.join(DIST, base.path);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.html'), html);
    const rel = path.join(base.path, 'index.html').replace(/^\//, '');
    const sizes = [gzipSync(html).length, ...(await Promise.all(sharedAssets.map(gz)))];
    const total = sizes.reduce((a, b) => a + b, 0);
    const kb = (total / 1024).toFixed(1);
    if (total > BUDGET_BYTES) {
      console.error(`✗ ${rel}: ${kb} KB gzipped, over the 100 KB budget`);
      failed = true;
    } else {
      console.log(`✓ wrote ${path.relative(ROOT, path.join(DIST, rel)) || rel} (${kb} KB gzipped incl. css/js/favicon)`);
    }
  }
  // Privacy page (always: it also covers what browsing collects, which is nothing).
  const privacyTemplate = await readFile(path.join(ROOT, 'templates/privacy.html'), 'utf8');
  await mkdir(path.join(DIST, 'privacy'), { recursive: true });
  await writeFile(path.join(DIST, 'privacy', 'index.html'), withSecurityMeta(renderPrivacy(site, privacyTemplate, { sponsorsOn: advertiseStatus(site) === 'live' || (sponsorsFile.sponsors || []).some((s) => s.approved === true) })));

  // Contractors and Employers: every Hill employer on one page, grouped by type.
  const dirTemplate = await readFile(path.join(ROOT, 'templates/employers.html'), 'utf8');
  await mkdir(path.join(DIST, 'employers'), { recursive: true });
  await writeFile(path.join(DIST, 'employers', 'index.html'), withSecurityMeta(renderDirectory('hill', data.bases.hill, data.employers, site, dirTemplate, jobCounts, synonyms, careerTitles, extras.pagesFile, nearbyFile.employers)));

  // One page per Hill employer, linked from every card.
  const empTemplate = await readFile(path.join(ROOT, 'templates/employer.html'), 'utf8');
  // --hiring-days DIR: a checkout of the public hiring-history branch, for each page's "Hiring record"
  // line (SPEC §4b-3). Without it, or if it can't be read, the pages are built without that line.
  const recordDir = argv.includes('--hiring-days') ? path.resolve(argv[argv.indexOf('--hiring-days') + 1]) : null;
  const employerRecords = recordDir ? await readEmployerRecords(recordDir, today) : null;
  if (recordDir) console.log(employerRecords ? `✓ hiring record: ${employerRecords.days} days (${employerRecords.from} to ${employerRecords.to})` : `WARN: no hiring record in ${recordDir}; employer pages built without the Hiring record line`);
  const hillEmployers = data.employers.filter((e) => e.base === 'hill');
  for (const e of hillEmployers) {
    const dir = path.join(DIST, 'employers', e.id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.html'), withSecurityMeta(renderEmployerPage(e, data.bases.hill, data.employers, site, empTemplate, jobCounts, careerTitles, today, jobTypes, jobsById, historyStarted, careers?.checked?.[e.id], missions, employerRecord(employerRecords, e.id), careers?.future)));
  }
  console.log(`✓ wrote ${hillEmployers.length} employer pages`);

  // Jobs by type: an index at /jobs/ and one page per job type (data/job-types.json).
  const jobsTemplate = await readFile(path.join(ROOT, 'templates/jobs.html'), 'utf8');
  const jobTypeTemplate = await readFile(path.join(ROOT, 'templates/job-type.html'), 'utf8');
  await mkdir(path.join(DIST, 'jobs'), { recursive: true });
  await writeFile(path.join(DIST, 'jobs', 'index.html'), withSecurityMeta(renderJobsIndex(jobTypes, data.bases.hill, data.employers, site, jobsTemplate, jobsById, today, historyStarted, missions)));
  for (const t of jobTypes.types) {
    const dir = path.join(DIST, 'jobs', t.id);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.html'), withSecurityMeta(renderJobType(t, jobTypes, data.bases.hill, data.employers, site, jobTypeTemplate, jobCounts, careerTitles, today, jobsById, siteSponsor)));
  }
  console.log(`✓ wrote ${jobTypes.types.length} job-type pages and /jobs/`);

  // Jobs by program: one page per aircraft or mission (data/missions.json); /programs/ forwards to /jobs/#programs.
  const programTemplate = await readFile(path.join(ROOT, 'templates/program.html'), 'utf8');
  await mkdir(path.join(DIST, 'programs'), { recursive: true });
  await writeFile(path.join(DIST, 'programs', 'index.html'), withSecurityMeta(renderProgramsForward(site)));
  for (const m of missions.missions) {
    await mkdir(path.join(DIST, 'programs', m.id), { recursive: true });
    await writeFile(path.join(DIST, 'programs', m.id, 'index.html'), withSecurityMeta(renderMission(m, missions, data.bases.hill, data.employers, site, programTemplate, jobsById, jobTypes, today, historyStarted)));
  }
  console.log(`✓ wrote ${missions.missions.length} program pages and /programs/`);

  // Openings: every current posting, newest first, with links straight to each posting.
  const openingsTemplate = await readFile(path.join(ROOT, 'templates/openings.html'), 'utf8');
  await mkdir(path.join(DIST, 'openings'), { recursive: true });
  await writeFile(path.join(DIST, 'openings', 'index.html'), withSecurityMeta(renderOpenings(jobsById, data.employers, jobTypes, data.bases.hill, site, openingsTemplate, today, historyStarted, careers?.checked, synonyms, careers?.future)));
  // Future Jobs: postings that depend on a contract award, or cover openings still to come (SPEC §4b-5b).
  const futureTemplate = await readFile(path.join(ROOT, 'templates/future-jobs.html'), 'utf8');
  await mkdir(path.join(DIST, 'future-jobs'), { recursive: true });
  await writeFile(path.join(DIST, 'future-jobs', 'index.html'), withSecurityMeta(renderFutureJobs(careers?.future, data.employers, data.bases.hill, site, futureTemplate, today, openingRows(jobsById, data.employers, jobTypes, today, historyStarted).length, careers?.checked)));
  console.log(`✓ wrote /future-jobs/ (${futureCards(careers?.future, data.employers).map((c) => `${c.e.id} ${c.jobs.length} ${c.kind}`).join(', ') || 'none today'})`);
  await writeFile(path.join(DIST, 'openings', 'openings.json'), JSON.stringify(openingsData(openingRows(jobsById, data.employers, jobTypes, today, historyStarted), today, synonyms)));
  // Saved jobs and searches: one page, filled in by assets/saved.js from this browser's own storage.
  await mkdir(path.join(DIST, 'saved'), { recursive: true });
  await writeFile(path.join(DIST, 'saved', 'index.html'), withSecurityMeta(renderSaved(site, await readFile(path.join(ROOT, 'templates/saved.html'), 'utf8'))));
  const allJobs = Object.values(jobsById).flat();
  const clearedTemplate = await readFile(path.join(ROOT, 'templates/cleared.html'), 'utf8');
  await mkdir(path.join(DIST, 'cleared'), { recursive: true });
  await writeFile(path.join(DIST, 'cleared', 'index.html'), withSecurityMeta(renderCleared(jobsById, data.employers, jobTypes, data.bases.hill, site, clearedTemplate, today, historyStarted, programsFile.programs)));
  console.log(`✓ wrote /openings/ (${openingsCount} openings: ${allJobs.filter((j) => j.url).length} link straight to the posting, ${allJobs.filter((j) => j.posted).length} have a posted date, ${allJobs.filter((j) => j.pay).length} show pay)`);

  // Start here: one page per situation (data/paths.json).
  const startTemplate = await readFile(path.join(ROOT, 'templates/start.html'), 'utf8');
  const startPaths = pathsFile.paths.filter((p) => !p.href);
  for (const p of startPaths) {
    await mkdir(path.join(DIST, 'start', p.id), { recursive: true });
    await writeFile(path.join(DIST, 'start', p.id, 'index.html'), withSecurityMeta(renderStart(p, pathsFile.paths, startCtx, data.bases.hill, site, startTemplate)));
  }
  console.log(`✓ wrote ${startPaths.length} Start here pages`);

  // Thank-you page the contact form returns to when JavaScript is off.
  const thanksTemplate = await readFile(path.join(ROOT, 'templates/thanks.html'), 'utf8');
  await mkdir(path.join(DIST, 'thanks'), { recursive: true });
  await writeFile(path.join(DIST, 'thanks', 'index.html'), withSecurityMeta(renderThanks(site, thanksTemplate)));

  // Custom 404. GitHub Pages serves /404.html for any missing path at any depth, so it uses root-absolute links.
  const notFoundTemplate = await readFile(path.join(ROOT, 'templates/404.html'), 'utf8');
  await writeFile(path.join(DIST, '404.html'), withSecurityMeta(renderNotFound(site, notFoundTemplate)));

  // "Career moves at Hill" (every fact sourced; see data/GUIDE-SOURCES.md, section 6).
  const movesTemplate = await readFile(path.join(ROOT, 'templates/career-moves.html'), 'utf8');
  await mkdir(path.join(DIST, 'career-moves'), { recursive: true });
  await writeFile(path.join(DIST, 'career-moves', 'index.html'), withSecurityMeta(renderCareerMoves(site, movesTemplate)));

  // Resume screen checker: runs in the visitor's browser (assets/resume-check.js); see data/RESUME-CHECK-REVIEW.md.
  if (resumeCheckStatus(site) !== 'off') {
    const rcTemplate = await readFile(path.join(ROOT, 'templates/resume-check.html'), 'utf8');
    await mkdir(path.join(DIST, 'resume-check'), { recursive: true });
    await writeFile(path.join(DIST, 'resume-check', 'index.html'), withSecurityMeta(renderResumeCheck(site, rcTemplate)));
    console.log(`✓ wrote /resume-check/ (${resumeCheckStatus(site)})`);
  }

  // Sponsor page (/advertise/): the rules and the spots. See scripts/lib/sponsors.mjs.
  if (advertiseStatus(site) !== 'off') {
    const adTemplate = await readFile(path.join(ROOT, 'templates/advertise.html'), 'utf8');
    await mkdir(path.join(DIST, 'advertise'), { recursive: true });
    await writeFile(path.join(DIST, 'advertise', 'index.html'), withSecurityMeta(renderAdvertise(site, adTemplate, { employers: data.employers.filter((e) => e.base === 'hill').length, jobTypes: jobTypes.types.length })));
    console.log(`✓ wrote /advertise/ (${advertiseStatus(site)})`);
  }

  // "How hiring at Hill works" guide (every fact sourced; see data/GUIDE-SOURCES.md).
  const guideTemplate = await readFile(path.join(ROOT, 'templates/guide.html'), 'utf8');
  await mkdir(path.join(DIST, 'how-hiring-works'), { recursive: true });
  await writeFile(path.join(DIST, 'how-hiring-works', 'index.html'), withSecurityMeta(renderGuide(site, guideTemplate, data.employers)));

  // Get Trained: schools, apprenticeships and funding for trades jobs (evidence in data/TRAINING-REVIEW.md).
  const trainingTemplate = await readFile(path.join(ROOT, 'templates/training.html'), 'utf8');
  await mkdir(path.join(DIST, 'get-trained'), { recursive: true });
  await writeFile(path.join(DIST, 'get-trained', 'index.html'), withSecurityMeta(renderTraining(site, trainingTemplate, trainingFile)));

  // Building at Hill: new buildings and construction that point to future jobs (evidence in data/CONSTRUCTION-REVIEW.md).
  const buildingTemplate = await readFile(path.join(ROOT, 'templates/building.html'), 'utf8');
  await mkdir(path.join(DIST, 'building'), { recursive: true });
  await writeFile(path.join(DIST, 'building', 'index.html'), withSecurityMeta(renderBuilding(site, buildingTemplate, constructionFile, data.employers, missions)));

  // News: short items about hiring and growth at Hill, plus an RSS feed (data/news.json).
  const newsTemplate = await readFile(path.join(ROOT, 'templates/news.html'), 'utf8');
  await mkdir(path.join(DIST, 'news'), { recursive: true });
  await writeFile(path.join(DIST, 'news', 'index.html'), withSecurityMeta(renderNewsPage(site, newsTemplate, newsFile, data.employers.filter((e) => e.base === 'hill').length, renderFutureNews(careers?.future, data.employers))));
  await writeFile(path.join(DIST, 'news', 'feed.xml'), renderNewsFeed(site, newsFile));

  // Hill hiring report: monthly counts from the daily hiring record (scripts/hiring-report.mjs writes the data).
  if (hiringReportStatus(site) !== 'off' && hiringReportFile.reports.length) {
    const reportTemplate = await readFile(path.join(ROOT, 'templates/hiring-report.html'), 'utf8');
    await mkdir(path.join(DIST, 'hiring-report'), { recursive: true });
    await writeFile(path.join(DIST, 'hiring-report', 'index.html'), withSecurityMeta(renderHiringReport(site, reportTemplate, hiringReportFile, data.employers, jobTypes)));
    console.log(`✓ wrote /hiring-report/ (${hiringReportStatus(site)}, ${hiringReportFile.reports[0].month})`);
  }

  // Job fairs: the Events tab as its own page (dated events carry schema.org Event data).
  const volunteerTemplate = await readFile(path.join(ROOT, 'templates/volunteer.html'), 'utf8');
  await mkdir(path.join(DIST, 'volunteer'), { recursive: true });
  await writeFile(path.join(DIST, 'volunteer', 'index.html'), withSecurityMeta(renderVolunteerPage(site, volunteerTemplate, volunteerFile, programsFile.programs, data.employers.filter((e) => e.base === 'hill').length)));
  const jobFairsTemplate = await readFile(path.join(ROOT, 'templates/job-fairs.html'), 'utf8');
  await mkdir(path.join(DIST, 'job-fairs'), { recursive: true });
  await writeFile(path.join(DIST, 'job-fairs', 'index.html'), withSecurityMeta(renderJobFairsPage(site, jobFairsTemplate, extras.events || [], extras.annual || [], extras.eventsChecked || '', data.employers.filter((e) => e.base === 'hill').length)));

  // About / For recruiters: who runs the site, how listings work, and the listing request form.
  const aboutTemplate = await readFile(path.join(ROOT, 'templates/about.html'), 'utf8');
  await mkdir(path.join(DIST, 'about'), { recursive: true });
  const hillCount = data.employers.filter((e) => e.base === 'hill').length;
  await writeFile(path.join(DIST, 'about', 'index.html'), withSecurityMeta(renderAbout(site, aboutTemplate, hillCount)));

  // Sitemap and robots.txt for search engines (indexable pages only; /thanks/ is noindex).
  const startIds = pathsFile.paths.filter((p) => !p.href).map((p) => p.id);
  await writeFile(path.join(DIST, 'sitemap.xml'), renderSitemap(site, data.bases, today, data.employers, jobTypes, startIds, missions));
  await writeFile(path.join(DIST, 'robots.txt'), renderRobots(site));
  console.log(`✓ wrote sitemap.xml (${sitemapPaths(data.bases, data.employers, jobTypes, startIds, missions, optionalPaths(site)).length} pages) and robots.txt`);
  const keyFile = indexNowKeyFile(site);
  if (keyFile) {
    await writeFile(path.join(DIST, keyFile.name), keyFile.body);
    console.log(`✓ wrote IndexNow key file /${keyFile.name}`);
  }

  // Snapshot for the weekly email: this build's live job titles and upcoming events.
  const snapshotOut = argv.includes('--snapshot') ? argv[argv.indexOf('--snapshot') + 1] : null;
  if (snapshotOut) {
    const snapshot = {
      date: today,
      employers: data.employers
        .filter((e) => e.base === 'hill')
        .map((e) => ({ id: e.id, name: e.name, jobsUrl: e.jobsUrl, titles: jobCounts?.titles?.[e.id] || careerTitles?.[e.id] || [] })),
      events: eventList.map(({ title, start, city, type, url, audience }) => ({ title, start, city, type, url, audience })),
    };
    await writeFile(path.resolve(snapshotOut), JSON.stringify(snapshot, null, 1));
    console.log(`✓ wrote snapshot ${snapshotOut}`);
  }
  if (failed) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
