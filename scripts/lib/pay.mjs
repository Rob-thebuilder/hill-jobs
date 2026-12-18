// Posted pay: finds the range an employer states in its own posting, and reads those postings politely.
// Nothing is estimated. A range is kept only when the posting labels it as pay, gives its unit (or is
// plainly yearly), isn't for some other place, and is the only one (or one per job level). Otherwise
// the opening shows no pay. Wording checked on each live site 2026-12-17 (SPEC.md §4b-5).
// Node built-ins only. (careers.mjs and this file import each other; both only call functions at run time.)
import { makePay, daysBetween, safeUrl } from './jobs.mjs';
import { makeClient, isNearby, hostGroup, USER_AGENT } from './careers.mjs';

// ---------- text ----------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—' };

/** Plain text with a line break for each block, so one paragraph's words never run into the next. */
export function toText(html) {
  let s = String(html ?? '');
  for (let i = 0; i < 2; i++) { // some sites escape their HTML twice
    s = s
      .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<\/?(p|br|li|ul|ol|div|h[1-6]|tr|td|section)\b[^>]*>/gi, '\n')
      .replace(/<\/?[a-z][^>]*>/gi, '')
      .replace(/&(amp|lt|gt|quot|apos|nbsp|ndash|mdash);/gi, (m, n) => ENTITIES[n.toLowerCase()])
      .replace(/&#x([0-9a-f]{1,5});/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
      .replace(/&#(\d{1,6});/g, (m, n) => String.fromCodePoint(Math.min(Number(n), 0x10ffff)));
  }
  return s.replace(/[^\S\n]+/g, ' ').replace(/ ?\n[ \n]*/g, '\n').trim();
}

/** The job description from a posting page: its JobPosting data when it has any, else the page's text. */
export function postingText(page) {
  for (const m of String(page).matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const j = JSON.parse(m[1]);
      const job = [j, ...(Array.isArray(j) ? j : []), ...(j['@graph'] || [])].find((x) => x?.['@type'] === 'JobPosting');
      if (job?.description) return String(job.description);
    } catch {
      // unreadable block: use the page itself
    }
  }
  return String(page);
}

// ---------- finding the range ----------

const AMOUNT = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)\s?([kK]\b)?`;
const RANGE = new RegExp(String.raw`\$\s?${AMOUNT}\s*(?:-|–|—|to)\s*\$?\s?${AMOUNT}`, 'g');
const LABEL = /\b(salary|pay|compensation|wages?)\b/i;
// Money that isn't the job's base pay.
const NOT_PAY = /\b(bonus|sign[- ]?on|relocation|referral|per diem|tuition|stipend|reimburse\w*|incentive|allowance|differential|fringe|health (and|&) welfare|contract value|budget)\b/i;
const LEVEL = /\b(level|grade|tier|band|associate|entry|mid|experienced|senior|sr|lead|principal|staff|journeyman|craftsman)\b/i;

const STATES = 'Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia';
const ABBR = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|VT|VA|WA|WV|WI|WY|DC';
const OTHER_STATE = new RegExp(String.raw`\b(?:${STATES})\b|,\s?(?:${ABBR})\b|\b[Ii]n (?:${ABBR})\b`);
const UTAH = /\bUtah\b|\bUT\b/;

/** 'near' (names a Northern Utah place), 'utah', 'elsewhere' (names only other states) or '' (names no place). */
function placeOf(s, places) {
  if (places && isNearby(s, places)) return 'near';
  if (UTAH.test(s)) return 'utah';
  return OTHER_STATE.test(s) ? 'elsewhere' : '';
}

function unitOf(before, after, min, range) {
  const next = after.slice(0, 32);
  if (/^[\s.,)]*(?:usd\s*)?(?:\(?\s*)(?:(?:per|an|a)\s+|\/\s?)(?:hour|hr)\b|^[^.$\n]{0,12}\bhourly\b/i.test(next)) return 'hour';
  if (/^[\s.,)]*(?:usd\s*)?(?:\(?\s*)(?:(?:per|a)\s+|\/\s?)(?:year|yr|annum)\b|^[^.$\n]{0,12}\b(?:annual\w*|yearly)\b/i.test(next)) return 'year';
  if (/^[\s.,)]*(?:(?:per|a)\s+|\/\s?)(?:month|week|day|mile|shift)\b|^[^.$\n]{0,12}\b(?:monthly|weekly|daily|biweekly)\b/i.test(next)) return null;
  if (/\bhourly\b|\bper hour\b/i.test(before)) return 'hour';
  if (min >= 10000) return 'year'; // a five-digit amount labelled as pay is yearly
  // "$18.50 - $33.50": cents on both ends of a two-digit range can only be hourly. "$25 - $30" could mean thousands.
  return min < 100 && (range.match(/\.\d\d\b/g) || []).length === 2 ? 'hour' : null;
}

/**
 * The pay range a posting states, as { min, max, per, levels? }, or null.
 * levels: how many job levels the posting gives a range for ("Primary Level", "Secondary Level");
 * min and max then run from the lowest level's low end to the highest level's top.
 */
export function payFromText(html, places = null) {
  const text = toText(html);
  const found = [];
  let prevEnd = -Infinity;
  for (const m of text.matchAll(RANGE)) {
    const end = m.index + m[0].length;
    const before = text.slice(Math.max(0, m.index - 250), m.index);
    const near = before.slice(-110);
    const after = text.slice(end, end + 130).split('$')[0];
    const labelled = LABEL.test(near) || m.index - prevEnd < 150; // a second range right after a labelled one
    // Only words in the same sentence count: "…relocation assistance package." often comes just before the pay.
    const sentence = before.split(/\n|[.!?]\s(?=[A-Z])/).pop();
    if (!labelled || NOT_PAY.test(sentence.slice(-60)) || NOT_PAY.test(after.split('\n')[0].slice(0, 25))) continue;
    const num = (n, k) => Number(n.replace(/,/g, '')) * (k ? 1000 : 1);
    const max = num(m[3], m[4]);
    const min = num(m[1], m[2] || (m[4] && num(m[1]) < 1000 ? 'k' : '')); // "$86-120K"
    const pay = makePay(min, max, unitOf(near, after, min, m[0]));
    if (!pay || pay.max > pay.min * 5) continue;
    prevEnd = end;
    // The place, if the range has one: in its own sentence ("…in Colorado and California is $…"),
    // or right after it ("$… This range is for the Clearfield, UT area only.").
    const where = placeOf(after.split('\n')[0].split(/(?<=[a-z)]{2}\.)\s/).slice(0, 2).join(' '), places) || placeOf(sentence, places);
    found.push({ ...pay, where, level: LEVEL.test(before.slice(-70)) });
  }
  const here = ['near', 'utah', ''].map((w) => found.filter((f) => f.where === w)).find((l) => l.length);
  if (!here) return null; // none, or only for other places
  const unique = [...new Map(here.map((f) => [`${f.min}-${f.max}-${f.per}`, f])).values()];
  const { min, max, per } = unique[0];
  if (unique.length === 1) return { min, max, per };
  if (unique.length > 4 || !unique.every((f) => f.level && f.per === per)) return null; // can't tell which one applies
  return { min: Math.min(...unique.map((f) => f.min)), max: Math.max(...unique.map((f) => f.max)), per, levels: unique.length };
}

/** The same, from a whole posting page: its JobPosting data first, else the page's text. */
export function payFromPage(page, places = null) {
  const job = postingText(page);
  return payFromText(job, places) || (job === page ? null : payFromText(page, places));
}

// ---------- reading the postings ----------

/** Where a posting can be read: { url, json, text(body) }, or null if this source isn't read one by one. */
export function postingRequest(src, jobUrl) {
  const u = safeUrl(jobUrl);
  if (!u) return null;
  const { hostname, pathname } = new URL(u);
  if (src.type === 'eightfold') {
    const id = pathname.match(/\/job\/(\d+)/)?.[1];
    if (!id || hostname !== src.host) return null;
    return { url: `https://${src.host}/api/pcsx/position_details?position_id=${id}&domain=${encodeURIComponent(src.domain)}&hl=en`, json: true, text: (d) => d?.data?.jobDescription };
  }
  if (src.type === 'workday') {
    if (hostname !== src.host || !pathname.startsWith(`/${src.site}/job/`)) return null;
    return { url: `https://${src.host}/wday/cxs/${src.tenant}${pathname}`, json: true, text: (d) => d?.jobPostingInfo?.jobDescription };
  }
  const home = { phenom: src.url, es3: src.url, applicantpro: `https://${src.host}/` }[src.type];
  if (!home || hostname !== new URL(home).hostname) return null;
  return { url: u, json: false, text: (page) => page }; // Workable and Radancy (Boeing) pay comes with the job list
}

// Raise this when payFromText changes, so every posting is read again.
export const PAY_VERSION = 1;
const REREAD_DAYS = { pay: 30, none: 14 }; // postings rarely change; one without pay is looked at sooner
const KEEP_DAYS = 45;
const MAX_FAILS = 3; // in a row on one site: leave it alone until the next build
const BUSY_WAIT_MS = 60_000; // after the first "too many requests" from a site; the second one stops it

/**
 * Adds posted pay to contractor openings that don't have it, from each posting's own page.
 * Changes jobsById in place. Each posting is read once and remembered in `cache`, new ones first, so a
 * build only reads what it hasn't seen; whatever doesn't fit in the time budget waits for the next build.
 * Sites are read side by side, one request at a time each, 2.5 s apart (faster got "too many requests").
 * Never throws. Returns { cache, stats: { read, withPay, remembered, waiting, stopped: { site: reason } } }.
 */
export async function addPostedPay(jobsById, config, places, { cache = null, today, fetchImpl = globalThis.fetch, timeoutMs = 15_000, budgetMs = 5 * 60_000, polite = {}, log = console } = {}) {
  const prev = cache?.version === PAY_VERSION && cache.postings && typeof cache.postings === 'object' ? cache.postings : {};
  const next = {};
  for (const [url, e] of Object.entries(prev)) if (e?.seen && daysBetween(e.seen, today) <= KEEP_DAYS) next[url] = e;
  const stats = { read: 0, withPay: 0, remembered: 0, waiting: 0, stopped: {} };
  const queues = new Map();
  for (const [id, src] of Object.entries(config?.sources || {})) {
    for (const job of jobsById[id] || []) {
      if (job.pay || !job.url) continue;
      const req = postingRequest(src, job.url);
      if (!req) continue;
      const e = next[job.url];
      if (e) {
        e.seen = today;
        if (e.pay) job.pay = e.pay;
        if (daysBetween(e.read, today) < REREAD_DAYS[e.pay ? 'pay' : 'none']) {
          stats.remembered++;
          continue;
        }
      }
      const site = hostGroup(new URL(req.url).hostname);
      if (!queues.has(site)) queues.set(site, []);
      queues.get(site).push({ job, req, seen: !!e });
    }
  }
  const get = makeClient(fetchImpl, timeoutMs, USER_AGENT, {
    minGapMs: 2500,
    retries: 0, // waited out below instead
    budgetMs,
    log: (m) => log.warn(`Posted pay: ${m}`),
    ...polite,
  });
  await Promise.all([...queues].map(async ([site, queue]) => {
    queue.sort((a, b) => a.seen - b.seen || (b.job.posted || '').localeCompare(a.job.posted || ''));
    let fails = 0;
    let waited = false;
    while (queue.length) {
      const { job, req } = queue[0];
      try {
        const body = req.text(await get(req.url, { json: req.json }));
        if (!body) throw new Error('no description in the posting');
        const pay = req.json ? payFromText(body, places) : payFromPage(body, places);
        next[job.url] = { read: today, seen: today, ...(pay ? { pay } : {}) };
        if (pay) job.pay = pay;
        else delete job.pay;
        stats.read++;
        if (pay) stats.withPay++;
        fails = 0;
        queue.shift();
      } catch (err) {
        if (get.timeLeft() <= 0) break; // out of time, not a problem with the site
        if (err?.message === 'HTTP 429' && !waited && get.timeLeft() > BUSY_WAIT_MS * 1.5) {
          waited = true;
          get.forgetBusy();
          await get.pause(BUSY_WAIT_MS);
          continue;
        }
        fails++;
        const stop = err?.message === 'HTTP 429' || /^Robots/.test(err?.name || '') || fails >= MAX_FAILS;
        if (stop) {
          stats.stopped[site] = err?.message || 'error';
          log.warn(`Posted pay: ${site} stopped (${stats.stopped[site]}); ${queue.length} postings wait for the next build`);
          break;
        }
        queue.shift();
        stats.waiting++;
      }
    }
    stats.waiting += queue.length;
  }));
  return { cache: { version: PAY_VERSION, postings: next }, stats };
}
