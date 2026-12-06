// Sponsors: the only paid spots on Work At Hill. Node built-ins only.
//
// The rules (also on /advertise/ and the About page), enforced here and by test/sponsors.test.mjs:
//   - Free for job seekers, always. Every employer is listed free, A–Z, and nobody pays to rank higher.
//   - A sponsor is always labeled "Sponsored", sits apart from the listings, and its link carries
//     rel="sponsored". It never changes who is listed, the A–Z order, job counts or search results.
//   - A sponsor shows only after Rob approves it ("approved": true) and only between its start and end dates.
//   - Sponsors never get anything about job seekers: the site only counts clicks on the sponsor link.
//
// data/sponsors.json holds the entries; data/site.json "advertise.status" switches the /advertise/ page.

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^[a-z0-9][a-z0-9-]{1,40}$/;
export const SPONSOR_KINDS = ['employer', 'training', 'resume', 'other'];
export const SPONSOR_PLACEMENTS = ['site', 'newsletter'];

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const isText = (s, max) => typeof s === 'string' && s.trim().length > 0 && s.length <= max && s === s.trim();
const httpsUrl = (u) => {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' && !x.username && !x.password;
  } catch {
    return false;
  }
};

/**
 * The /advertise/ page. site.json "advertise.status":
 *   "off"     not built
 *   "preview" built for Rob to review: noindex, marked "Draft", and not linked from anywhere
 *   "live"    indexable, in the sitemap, linked from the About page, the footer and every sponsor box
 */
export function advertiseStatus(site) {
  const s = site?.advertise?.status;
  return s === 'preview' || s === 'live' ? s : 'off';
}

export function validateAdvertise(site) {
  if (site?.advertise === undefined) return [];
  const errors = [];
  const a = site.advertise;
  if (!['off', 'preview', 'live'].includes(a?.status)) errors.push(`advertise.status must be "off", "preview" or "live" (got ${JSON.stringify(a?.status)})`);
  for (const k of ['monthlyVisitors', 'subscribers']) {
    const v = a?.audience?.[k];
    if (v != null && !(Number.isInteger(v) && v > 0)) errors.push(`advertise.audience.${k} must be a whole number above 0, or null`);
  }
  if (a?.audience?.asOf != null && !YMD.test(a.audience.asOf)) errors.push('advertise.audience.asOf must be YYYY-MM-DD, or null');
  if (a?.rates != null) {
    if (!Array.isArray(a.rates)) errors.push('advertise.rates must be a list, or null');
    else for (const [i, r] of a.rates.entries()) {
      if (!SPONSOR_PLACEMENTS.includes(r?.placement) && r?.placement !== 'training') errors.push(`advertise.rates[${i}].placement must be "site", "newsletter" or "training"`);
      if (!isText(r?.price, 40)) errors.push(`advertise.rates[${i}].price is required (≤40 characters, e.g. "$150 per issue")`);
    }
  }
  return errors;
}

/** Problems with data/sponsors.json. employers/training are used to check the ids it points at. */
export function validateSponsors(file, employers = [], training = []) {
  const errors = [];
  if (!file || !Array.isArray(file.sponsors)) return ['sponsors must be a list (it can be empty)'];
  const employerIds = new Set(employers.map((e) => e.id));
  const trainingIds = new Set(training.map((t) => t.id));
  const seen = new Set();
  for (const [i, s] of file.sponsors.entries()) {
    const at = `sponsors[${i}]${s?.id ? ` (${s.id})` : ''}`;
    if (!ID.test(s?.id || '')) errors.push(`${at}: id must be lowercase letters, digits and dashes`);
    if (seen.has(s?.id)) errors.push(`${at}: duplicate id`);
    seen.add(s?.id);
    if (!isText(s?.name, 80)) errors.push(`${at}: name is required (≤80)`);
    if (!SPONSOR_KINDS.includes(s?.kind)) errors.push(`${at}: kind must be one of ${SPONSOR_KINDS.join(', ')}`);
    if (!Array.isArray(s?.placements) || !s.placements.length || s.placements.some((p) => !SPONSOR_PLACEMENTS.includes(p))) errors.push(`${at}: placements must list "site" and/or "newsletter"`);
    if (!isText(s?.headline, 70)) errors.push(`${at}: headline is required (≤70)`);
    if (!isText(s?.body, 220)) errors.push(`${at}: body is required (≤220)`);
    if (!isText(s?.linkText, 40)) errors.push(`${at}: linkText is required (≤40)`);
    if (!httpsUrl(s?.url)) errors.push(`${at}: url must be an https link`);
    if (!YMD.test(s?.start || '') || !YMD.test(s?.end || '')) errors.push(`${at}: start and end must be YYYY-MM-DD`);
    else if (s.end < s.start) errors.push(`${at}: end is before start`);
    if (typeof s?.approved !== 'boolean') errors.push(`${at}: approved must be true or false (true only after Rob checks it)`);
    if (s?.employerId != null && !employerIds.has(s.employerId)) errors.push(`${at}: employerId "${s.employerId}" is not in employers.json`);
    if (s?.kind === 'employer' && s?.employerId == null) errors.push(`${at}: an employer sponsor needs employerId (a listed employer), so the email can keep it apart from the spotlight`);
    if (s?.trainingIds != null) {
      if (!Array.isArray(s.trainingIds)) errors.push(`${at}: trainingIds must be a list`);
      else for (const t of s.trainingIds) if (!trainingIds.has(t)) errors.push(`${at}: training id "${t}" is not in training.json`);
    }
    // A sponsor can't sell what the site promises never to sell.
    const words = `${s?.headline || ''} ${s?.body || ''} ${s?.linkText || ''}`.toLowerCase();
    if (/\b(rank|ranked|ranking|top of the list|listed first|guaranteed? (a )?(job|interview|hire))\b/.test(words)) errors.push(`${at}: copy can't promise ranking or a guaranteed job/interview`);
  }
  return errors;
}

/** Approved sponsors running on `date` (YYYY-MM-DD) in `placement`, in file order. */
export function activeSponsors(file, placement, date) {
  return (file?.sponsors || []).filter((s) => s.approved === true && s.placements?.includes(placement) && s.start <= date && date <= s.end);
}

/** One sponsor for the day: rotates through the active ones by date, so each gets an even share. */
export function pickSponsor(file, placement, date) {
  const list = activeSponsors(file, placement, date);
  if (!list.length) return null;
  const day = Math.floor(Date.UTC(...date.split('-').map((n, i) => (i === 1 ? n - 1 : +n))) / 864e5);
  return list[day % list.length];
}

const NEW_TAB = '<span class="sr-only"> (opens in new tab)</span>';

/**
 * The labeled sponsor box for a site page. `placement` names the page kind for click counts.
 * It's an <aside> outside the listings, so it never sits between employer cards.
 */
export function renderSponsorSlot(sponsor, site, prefix, placement) {
  if (!sponsor) return '';
  const about = advertiseStatus(site) === 'live' ? `${prefix}advertise/` : `${prefix}about/#how-listings-work`;
  return `<aside class="sponsor wrap" aria-label="Sponsored">
  <p class="sponsor-label">Sponsored</p>
  <p class="sponsor-head">${esc(sponsor.headline)}</p>
  <p class="sponsor-body">${esc(sponsor.body)}</p>
  <p class="sponsor-cta"><a href="${esc(sponsor.url)}" target="_blank" rel="sponsored noopener" data-sponsor="${esc(sponsor.id)}" data-placement="${esc(placement)}">${esc(sponsor.linkText)}${NEW_TAB}</a> <span class="sponsor-by">from ${esc(sponsor.name)}</span></p>
  <p class="sponsor-fine">Sponsors pay to appear in this box. They don't change who's listed or the A–Z order. <a href="${about}">How sponsors work</a></p>
</aside>
`;
}

/** The sponsor block for the Tuesday email: set off by rules and labeled, never inside a list of jobs. */
export function renderNewsletterSponsor(sponsor) {
  if (!sponsor) return [];
  return [
    '<hr>',
    `<p><strong>SPONSORED</strong> · ${esc(sponsor.name)}</p>`,
    `<p><strong>${esc(sponsor.headline)}</strong> ${esc(sponsor.body)}</p>`,
    `<p><a href="${esc(sponsor.url)}" rel="sponsored noopener">${esc(sponsor.linkText)}</a></p>`,
    '<p><em>Sponsors pay to appear here. They never change who\'s listed or the A–Z order.</em></p>',
    '<hr>',
  ];
}

/** Warnings when an issue's editorial picks would look paid-for next to this week's sponsor. */
export function sponsorConflicts(sponsor, issue) {
  if (!sponsor || !issue) return [];
  const w = [];
  if (sponsor.employerId && issue.spotlight === sponsor.employerId) w.push(`The sponsor (${sponsor.name}) is also this issue's employer spotlight. Pick another spotlight so the spotlight never looks paid for.`);
  if (sponsor.trainingIds?.includes(issue.training)) w.push(`The sponsor (${sponsor.name}) runs this issue's training pick. Pick another training item so it never looks paid for.`);
  return w;
}
