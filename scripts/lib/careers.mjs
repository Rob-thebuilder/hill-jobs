// Build-time job titles from contractor careers sites, limited to Hill AFB and Northern Utah.
// Node built-ins only. Every request first checks the site's robots.txt. Kept per job: the title,
// and where the site gives them, the posting's link, posted date and pay. Any failure drops that
// employer's titles; it never throws.
import { cleanTitle, mountainDate } from './usajobs.mjs';
import { safeUrl, parseDate, workdayPosted, makePay, tidy, uniqueByTitle } from './jobs.mjs';
import { payFromText, payFromPage, postingText, toText } from './pay.mjs';

export const USER_AGENT = 'WorkAtHill-JobTitles/1.0 (+https://workathill.com)';
const MAX_PAGES = 60; // safety cap per source (Northrop Grumman alone has 300+ jobs in Clearfield)

// ---------- location filter ----------

const words = (s) =>
  String(s ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

function hasPhrase(w, phrase) {
  const p = words(phrase);
  for (let i = 0; i + p.length <= w.length; i++) if (p.every((x, j) => w[i + j] === x)) return true;
  return false;
}

/** True if a location string is at Hill AFB, or names a Northern Utah place together with Utah/UT. */
export function isNearby(location, places) {
  const w = words(location);
  if (!w.length) return false;
  if (places.hillNames.some((h) => hasPhrase(w, h))) return true;
  const inUtah = places.state.some((s) => hasPhrase(w, s));
  return inUtah && places.places.some((p) => hasPhrase(w, p));
}

// ---------- robots.txt ----------

/** Rules for "*" (or our agent) from a robots.txt body: [{ allow, path }]. */
export function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === 'user-agent') {
      if (!lastWasAgent) groups.push((current = { agents: [], rules: [] }));
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (current && (key === 'allow' || key === 'disallow')) current.rules.push({ allow: key === 'allow', path: value });
    }
  }
  const ours = groups.filter((g) => g.agents.some((a) => a && a !== '*' && USER_AGENT.toLowerCase().startsWith(a)));
  const chosen = ours.length ? ours : groups.filter((g) => g.agents.includes('*'));
  return chosen.flatMap((g) => g.rules).filter((r) => r.path !== ''); // an empty rule means "allow everything"
}

function ruleMatches(path, pattern) {
  if (pattern === '') return false; // "Disallow:" (empty) allows everything
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp('^' + body + (anchored ? '$' : '')).test(path);
}

/** Longest matching rule wins; Allow wins a tie. No matching rule means allowed. */
export function robotsAllows(rules, pathWithQuery) {
  let best = null;
  for (const r of rules) {
    if (!ruleMatches(pathWithQuery, r.path)) continue;
    const len = r.path.replace(/\$$/, '').length;
    if (!best || len > best.len || (len === best.len && r.allow)) best = { len, allow: r.allow };
  }
  return best ? best.allow : true;
}

// ---------- polite fetch ----------

const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Requests to *.myworkdayjobs.com share one rate limit (Workday throttles by caller across tenants). */
export const hostGroup = (host) => (/(^|\.)myworkdayjobs\.com$/i.test(host) ? 'myworkdayjobs.com' : host.toLowerCase());

// Hosts that answer 429 to quick callers: requests go 2.5 s apart (Paylocity seen in PR #309's live build).
const SLOW_HOSTS = new Set(['myworkdayjobs.com', 'recruiting.paylocity.com']);

/** Seconds or an HTTP date from a Retry-After header, as milliseconds; null if missing or unreadable. */
export function retryAfterMs(value, nowMs) {
  if (value == null || value === '') return null;
  const s = String(value).trim();
  if (/^\d+$/.test(s)) return Number(s) * 1000;
  const t = Date.parse(s);
  return Number.isNaN(t) ? null : Math.max(0, t - nowMs);
}

/**
 * A fetch that checks robots.txt first, identifies itself and times out. Shared with events.mjs.
 * Politeness (options):
 *  - minGapMs: least time between two requests to the same host group (Workday hosts are one group,
 *    2.5 s apart: Cloudflare in front of Workday answers 429 to faster callers; Paylocity does too).
 *  - retries: extra tries after a 429 or 503 ("slow down"). The wait is the server's Retry-After
 *    (capped at maxWaitMs), else 2 s, 4 s, 8 s… plus up to 1 s of jitter.
 *  - budgetMs: total time (10 min by default) for every request made through this client. Past it, requests fail fast
 *    (and no retry waits past it), so a slow day can't hang the build.
 */
export function makeClient(fetchImpl, timeoutMs, userAgent = USER_AGENT, {
  minGapMs = (group) => (SLOW_HOSTS.has(group) ? 2500 : 0),
  retries = 2,
  maxWaitMs = 30_000,
  budgetMs = 10 * 60_000,
  sleep = realSleep,
  now = () => Date.now(),
  random = Math.random,
  log = null,
} = {}) {
  const started = now();
  const deadline = started + budgetMs;
  const lastAt = new Map(); // host group -> time of the last request
  const gapFor = typeof minGapMs === 'function' ? minGapMs : () => minGapMs;
  const overBudget = () => Object.assign(new Error('time budget for careers sites used up'), { name: 'TimeoutError' });

  async function paced(url, init) {
    const group = hostGroup(new URL(url).hostname);
    for (let attempt = 0; ; attempt++) {
      const gap = gapFor(group);
      const wait = lastAt.has(group) ? lastAt.get(group) + gap - now() : 0;
      if (wait > 0) {
        if (now() + wait > deadline) throw overBudget();
        await sleep(wait);
      }
      if (now() > deadline) throw overBudget();
      lastAt.set(group, now());
      const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
      if ((res.status !== 429 && res.status !== 503) || attempt >= retries) return res;
      const asked = retryAfterMs(res.headers?.get?.('retry-after'), now());
      const backoff = asked != null ? Math.min(asked, maxWaitMs) : Math.min(2000 * 2 ** attempt + Math.floor(random() * 1000), maxWaitMs);
      res.body?.cancel?.();
      if (now() + backoff > deadline) return res; // no time left to wait: report the 429 as is
      // Which request, and which server or proxy answered, so a block can be told apart from throttling.
      const via = ['server', 'via', 'x-cdn', 'cf-ray', 'x-akamai-request-id'].map((h) => res.headers?.get?.(h) ? `${h}=${String(res.headers.get(h)).slice(0, 40)}` : '').filter(Boolean).join(' ');
      log?.(`${group}: HTTP ${res.status} on ${init.method || 'GET'} ${new URL(url).hostname}${new URL(url).pathname.slice(0, 40)}${via ? ` (${via})` : ''}, retrying in ${Math.round(backoff / 100) / 10} s`);
      await sleep(backoff);
      lastAt.set(group, now());
    }
  }

  const robotsCache = new Map();
  async function rulesFor(origin) {
    if (!robotsCache.has(origin)) {
      robotsCache.set(origin, (async () => {
        const res = await paced(`${origin}/robots.txt`, { headers: { 'User-Agent': userAgent } });
        if (res.status === 401 || res.status === 403) return { blocked: true };
        if (res.status >= 500) return { blocked: true }; // RFC 9309: server error means don't crawl
        if (res.status === 429) return { blocked: true, busy: true }; // still "slow down" after retries: try another day
        if (!res.ok) return { rules: [] }; // no robots.txt: allowed
        return { rules: parseRobots(await res.text()) };
      })());
    }
    return robotsCache.get(origin);
  }
  // binary: true returns a Buffer (for files such as .docx), not text.
  async function politeFetch(url, { method = 'GET', body, json = false, binary = false, headers = {} } = {}) {
    const u = new URL(url);
    const robots = await rulesFor(u.origin);
    if (robots.busy) throw Object.assign(new Error('HTTP 429'), { name: 'HttpError' });
    if (robots.blocked) throw Object.assign(new Error('site refuses automated requests'), { name: 'RobotsBlocked' });
    if (!robotsAllows(robots.rules, u.pathname + u.search)) throw Object.assign(new Error(`robots.txt disallows ${u.pathname}`), { name: 'RobotsDisallowed' });
    const res = await paced(url, {
      method,
      body,
      headers: { 'User-Agent': userAgent, Accept: json ? 'application/json' : 'text/html,application/xml;q=0.9,*/*;q=0.8', ...headers },
    });
    if (!res.ok) {
      res.body?.cancel?.();
      throw Object.assign(new Error(`HTTP ${res.status}`), { name: 'HttpError' });
    }
    if (binary) return Buffer.from(await res.arrayBuffer());
    return json ? res.json() : res.text();
  }
  // For a second pass: forget robots.txt answers that were 429, report time left, and wait politely.
  politeFetch.forgetBusy = () => { for (const [k, v] of robotsCache) v.then((r) => r.busy && robotsCache.delete(k)).catch(() => robotsCache.delete(k)); };
  politeFetch.timeLeft = () => deadline - now();
  politeFetch.pause = (ms) => sleep(ms);
  return politeFetch;
}

// ---------- adapters: each returns [{ title, locations: [..], url?, posted?, pay? }] ----------
// url is the posting on the employer's own site (same host as the source, checked by safeUrl);
// posted and pay are only kept when the site gives them (field names checked in a browser 2026-11-30).
// Where the list doesn't carry pay, pay.mjs reads it from each posting afterwards.

export const decode = (s) =>
  String(s)
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Fetches one page of a paged list. If a later page fails (e.g. a slow site times out), the
 * titles already read are kept and paging stops; only a failure on the first page drops the source.
 */
async function pageOrStop(page, out, fetchPage) {
  try {
    return await fetchPage();
  } catch (err) {
    if (page === 0) throw err;
    out.partial = true;
    return null;
  }
}

/**
 * True when a posting says the job depends on a contract the company hasn't won ("This position is
 * contingent on contract award", "Pending award"). Site rule: those jobs go on Future Jobs, never with
 * the open ones. An offer that's contingent on a background check or clearance doesn't count.
 */
export const awaitsAward = (html) =>
  /\bcontingent\b[^.\n]{0,60}\baward(s|ed)?\b|\bpending\s+(?:[\w-]+\s+){0,3}award\b/i.test(toText(html));

/**
 * Why a posting isn't an open job yet, or null when it is one:
 *   'award'  it depends on a contract award
 *   'ahead'  the company has the contract but says the posting covers "current and future opportunities"
 */
export const futureKind = (html) =>
  awaitsAward(html) ? 'award' : /\bcurrent and future (opportunities|openings|positions)\b/i.test(toText(html)) ? 'ahead' : null;

const adapters = {
  // Air Force Civilian Service's job map (afciviliancareers.com/find-a-job/): its public list of
  // Direct Hire ("Hot") jobs, the same file the page itself loads. Many Hill Direct Hire jobs are
  // posted here and not on USAJOBS. The list has no per-job link (the page's detail lookup is locked
  // to the page itself, so it isn't used): every row links to the job map. Pay and grade come from the list.
  async afcs(src, get) {
    const host = src.host;
    const mapUrl = `https://${host}/find-a-job/`;
    const data = await get(`https://${host}/wp-json/jobs/v1/hot`, { json: true });
    const rows = Array.isArray(data?.data) ? data.data : [];
    return rows.map((j) => {
      const plan = /^[A-Z]{2}$/.test(String(j?.Pay_Plan || '').trim()) ? String(j.Pay_Plan).trim() : '';
      const g = Number(String(j?.Job_Grade_Code ?? '').trim());
      const series = (Array.isArray(j?.SeriesCodes) ? j.SeriesCodes : []).map((c) => String(c).trim()).filter((c) => /^\d{4}$/.test(c));
      const names = (Array.isArray(j?.SeriesLabels) ? j.SeriesLabels : []).map((n) => String(n).trim()).filter((n) => n && n.length <= 80);
      const fed = {};
      if (series.length) fed.series = [...new Set(series)];
      if (names.length) fed.names = [...new Set(names)];
      if (plan) fed.plan = plan;
      if (plan && Number.isInteger(g) && g > 0 && g < 30) { fed.low = g; fed.high = g; }
      return {
        title: String(j?.Name || '').replace(/^\(\d+\)\s*/, ''),
        locations: [j?.location_name, j?.city_location_name].filter((l) => typeof l === 'string'),
        url: mapUrl,
        posted: parseDate(j?.Publication_Start_Date),
        pay: makePay(j?.Pay_Min_Range, j?.Pay_Max_Range, 'year'),
        fed: Object.keys(fed).length ? fed : null,
      };
    });
  },

  // Eightfold (Northrop Grumman, Lockheed Martin, CACI): results come sorted by distance from Hill,
  // so stop at the first page with no nearby jobs.
  async eightfold(src, get, places) {
    const out = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const url = `https://${src.host}/api/pcsx/search?domain=${encodeURIComponent(src.domain)}&query=&location=${encodeURIComponent('Hill AFB, UT')}&start=${page * 10}&sort_by=distance`;
      const data = await pageOrStop(page, out, () => get(url, { json: true }));
      if (!data) break;
      const positions = data?.data?.positions || [];
      const jobs = positions.map((p) => ({
        title: p.name,
        locations: [...(p.locations || []), ...(p.standardizedLocations || [])],
        url: safeUrl(p.positionUrl, `https://${src.host}/`, `https://${src.host}/`),
        posted: parseDate(p.postedTs),
      }));
      out.push(...jobs);
      if (positions.length < 10 || !jobs.some((j) => j.locations.some((l) => isNearby(l, places)))) break;
    }
    return out;
  },

  // Workday (Leidos): text search, then look up each posting that lists several locations.
  async workday(src, get, places, today) {
    const base = `https://${src.host}/wday/cxs/${src.tenant}/${src.site}`;
    const out = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      const data = await pageOrStop(page, out, () =>
        get(`${base}/jobs`, {
          method: 'POST',
          json: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: page * 20, searchText: src.searchText }),
        }),
      );
      if (!data) break;
      const postings = data?.jobPostings || [];
      for (const p of postings) {
        let locations = [p.locationsText];
        let pay = null;
        if (/^\d+ Locations$/i.test(p.locationsText || '') && p.externalPath) {
          try {
            const d = await get(`${base}${p.externalPath}`, { json: true });
            locations = [d?.jobPostingInfo?.location, ...(d?.jobPostingInfo?.additionalLocations || [])];
            pay = payFromText(d?.jobPostingInfo?.jobDescription, places);
          } catch {
            locations = [];
          }
        }
        out.push({
          title: p.title,
          locations,
          url: p.externalPath ? safeUrl(`/${src.site}${p.externalPath}`, `https://${src.host}/`, `https://${src.host}/`) : null,
          posted: workdayPosted(p.postedOn, today),
          pay,
        });
      }
      if (postings.length < 20 || (page + 1) * 20 >= (data?.total ?? 0)) break;
    }
    return out;
  },

  // Phenom (BAE Systems): the search page embeds its results as JSON.
  async phenom(src, get) {
    const out = [];
    for (let page = 0; page < MAX_PAGES; page++) {
      // Note: adding "&s=1" makes Phenom ignore the keywords, so it's left off.
      const html = await pageOrStop(page, out, () => get(`${src.url}?keywords=${encodeURIComponent(src.keywords)}&from=${page * 20}`));
      if (html === null) break;
      const block = extractJsonAfter(html, '"eagerLoadRefineSearch":');
      const jobs = block?.data?.jobs || [];
      // Job pages live at …/job/<jobId>/<Title-Slug> next to the search page.
      out.push(...jobs.map((j) => ({
        title: j.title,
        locations: [j.location, ...(j.multi_location || [])],
        url: j.jobId && /^[A-Za-z0-9-]+$/.test(j.jobId) ? safeUrl(`job/${j.jobId}/${String(j.title || '').trim().replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '')}`, src.url.replace(/search-results\/?$/, ''), src.url) : null,
        posted: parseDate(j.postedDate),
      })));
      if (!jobs.length || (page + 1) * 20 >= (block?.totalHits ?? 0)) break;
    }
    return out;
  },

  // Workable (KIHOMAC): one public list of all jobs, descriptions included (that's where pay is).
  async workable(src, get, places) {
    const data = await get(`https://apply.workable.com/api/v1/widget/accounts/${encodeURIComponent(src.account)}?details=true`, { json: true });
    return (data?.jobs || []).map((j) => ({
      title: j.title,
      locations: [[j.city, j.state].filter(Boolean).join(', '), ...(j.locations || []).map((l) => [l.city, l.region].filter(Boolean).join(', '))],
      url: safeUrl(j.url || j.shortlink, 'https://apply.workable.com/', 'https://apply.workable.com/'),
      posted: parseDate(j.published_on),
      pay: payFromText(j.description, places),
      future: futureKind(j.description),
    }));
  },

  // ApplicantPro / isolved Hire (E.L. Blake, NexOne, Davidson Technologies): public job list JSON.
  async applicantpro(src, get) {
    const data = await get(`https://${src.host}/core/jobs/${src.domainId}?getParams=${encodeURIComponent(JSON.stringify({ isInternal: 0 }))}`, { json: true });
    const jobs = data?.data?.jobs || [];
    return jobs.map((j) => ({
      title: j.title,
      locations: [[j.city, j.abbreviation || j.state].filter(Boolean).join(', '), j.jobLocation].filter(Boolean),
      url: safeUrl(j.jobUrl, `https://${src.host}/`, `https://${src.host}/`),
      posted: parseDate(j.startDateRef),
      pay: makePay(j.minSalary, j.maxSalary, /hour/i.test(j.payTypeFrame || '') ? 'hour' : /year/i.test(j.payTypeFrame || '') ? 'year' : null),
    }));
  },

  // ES3: a plain table of openings with a location column.
  async es3(src, get) {
    const html = await get(src.url);
    const rows = [...html.matchAll(/<h3>\s*<a[^>]*href="([^"]*employment-opportunity\/\d+[^"]*)"[^>]*>([\s\S]*?)<\/a>\s*<\/h3>\s*<\/div>\s*<div>([\s\S]*?)<\/div>/g)];
    return rows.map((m) => ({ title: decode(m[2]), locations: [decode(m[3])], url: safeUrl(decode(m[1]), src.url, src.url) }));
  },

  // Greenhouse (C3EL, Dark Wolf Solutions): the public job board API lists every job, descriptions
  // included (that's where pay is). Links point to the board's own job pages.
  async greenhouse(src, get, places) {
    const board = encodeURIComponent(src.board);
    const data = await get(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs?content=true`, { json: true });
    const home = `https://job-boards.greenhouse.io/${board}/`;
    return (data?.jobs || []).map((j) => ({
      title: j.title,
      locations: [j.location?.name, ...(j.offices || []).map((o) => o?.location || o?.name)].filter(Boolean),
      url: safeUrl(j.absolute_url, home, home),
      posted: parseDate(j.first_published || j.updated_at),
      pay: payFromText(j.content, places),
      future: futureKind(j.content),
    }));
  },

  // Workable's own job board (RMC): a company page there, for companies whose apply.workable.com
  // account name isn't public. 20 jobs a page, descriptions included.
  async 'workable-company'(src, get, places) {
    const home = 'https://jobs.workable.com/';
    const out = [];
    let token = '';
    for (let page = 0; page < MAX_PAGES; page++) {
      const url = `${home}api/v1/companies/${encodeURIComponent(src.company)}${token ? `?pageToken=${encodeURIComponent(token)}` : ''}`;
      const data = await pageOrStop(page, out, () => get(url, { json: true }));
      if (!data) break;
      for (const j of data.jobs || []) {
        const body = [j.description, j.requirementsSection, j.benefitsSection].filter(Boolean).join('\n'); // RMC states pay under benefits
        out.push({
          title: j.title,
          locations: [...(j.locations || []), [j.location?.city, j.location?.subregion].filter(Boolean).join(', ')].filter((l) => typeof l === 'string'),
          url: safeUrl(j.url, home, home),
          posted: parseDate(j.created),
          pay: payFromText(body, places),
          future: futureKind(body),
        });
      }
      if (!data.nextPageToken || data.nextPageToken === token) break;
      token = data.nextPageToken;
    }
    return out;
  },

  // DirectEmployers career sites (Textron): the JSON search behind the site's own job list, 10 a page.
  // One site covers every Textron company, so only the recruiting company named in the source is kept.
  async directemployers(src, get, places) {
    const home = `https://${src.host}/`;
    const slug = (v) => words(v).join('-');
    const out = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const data = await pageOrStop(page - 1, out, () => get(`${home}api/v1/solr/search?location=${encodeURIComponent(src.location)}&page=${page}&num_items=10`, { json: true }));
      if (!data) break;
      for (const j of data.jobs || []) {
        let recruiter = '';
        try {
          recruiter = String(JSON.parse(j.other || '{}')?.recruiting_company ?? '').trim();
        } catch {
          // no readable company: not kept
        }
        if (recruiter !== src.company) continue;
        const id = /^[A-F0-9]{32}$/i.test(j.guid || '') ? j.guid : null;
        out.push({
          title: j.title_exact,
          locations: [j.location_exact].filter(Boolean),
          url: id && slug(j.location_exact) && /^[a-z0-9-]+$/.test(j.title_slug || '') ? safeUrl(`${slug(j.location_exact)}/${j.title_slug}/${id}/job/`, home, home) : null,
          posted: parseDate(j.date_new),
          pay: payFromText(j.description, places),
          future: futureKind(j.description),
        });
      }
      if (!data.pagination?.has_more_pages) break;
    }
    return out;
  },

  // Paylocity (GMRE): the board page carries its whole list as JSON, without descriptions, so each
  // nearby posting is opened for its pay and to tell open jobs from future ones.
  // "Remote Worker" entries carry the head office's town, not where the work is, so they're left out.
  async paylocity(src, get, places) {
    const home = 'https://recruiting.paylocity.com/';
    const data = extractJsonAfter(await get(src.url), 'window.pageData = ');
    if (!Array.isArray(data?.Jobs)) throw new Error('job list not found on the page');
    const nearby = data.Jobs.filter((j) => !j.IsInternal && !j.IsRemote && !/^remote\b/i.test(j.LocationName || '') && Number.isInteger(j.JobId))
      .map((j) => ({ j, loc: [j.JobLocation?.City, j.JobLocation?.State].filter(Boolean).join(', ') }))
      .filter(({ loc }) => isNearby(loc, places))
      .slice(0, 40);
    const out = [];
    let lastError = null;
    for (const { j, loc } of nearby) {
      const url = `${home}Recruiting/Jobs/Details/${j.JobId}`;
      try {
        const page = await get(url);
        out.push({ title: j.JobTitle, locations: [loc], url: safeUrl(url, home, home), posted: parseDate(j.PublishedDate), pay: payFromPage(page, places), future: futureKind(postingText(page)) });
      } catch (err) {
        lastError = err; // can't tell an open job from a future one: leave it out today
        out.partial = true;
      }
    }
    if (lastError && !out.length) throw lastError;
    return out;
  },

  // STi: every job on one page, in <details> blocks. Each block's line says "Active contract" or
  // "Pending award". No posting dates or pay. The link opens the page at that job.
  async sti(src, get) {
    const html = await get(src.url);
    const blocks = [...html.matchAll(/<details class="sti-job"([^>]*)>([\s\S]*?)<\/details>/g)];
    if (!blocks.length) throw new Error('job list not found on the page');
    const attr = (tag, name) => decode((tag.match(new RegExp(`\\s${name}="([^"]*)"`)) || [])[1] || '');
    return blocks.map((m) => {
      const id = attr(m[1], 'id');
      return {
        title: attr(m[1], 'data-job-title'),
        locations: [attr(m[1], 'data-job-location')],
        url: safeUrl(/^[a-z0-9-]+$/.test(id) ? `#${id}` : src.url, src.url, src.url),
        future: futureKind(m[2]),
      };
    });
  },

  // Radancy sitemaps (Boeing, L3Harris): job URLs carry a city slug; open only the nearby ones.
  async 'radancy-sitemap'(src, get, places) {
    const xml = await get(src.sitemap);
    const nearbySlugs = new Set([...places.hillNames, ...places.places].map((p) => words(p).join('-')));
    const urls = [...xml.matchAll(/<loc>([^<]*\/job\/([^/<]+)\/[^<]+)<\/loc>/g)].filter((m) => nearbySlugs.has(m[2])).map((m) => m[1]);
    const out = [];
    for (const url of urls.slice(0, 40)) {
      try {
        const page = await get(url);
        const title = decode((page.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) || [])[1] || '');
        const loc = decode((page.match(/class="[^"]*job-location[^"]*"[^>]*>([\s\S]*?)<\//) || [])[1] || '');
        const fromLd = [...page.matchAll(/"addressLocality"\s*:\s*"([^"]+)"[\s\S]{0,200}?"addressRegion"\s*:\s*"([^"]+)"/g)].map((m) => `${m[1]}, ${m[2]}`);
        if (title) out.push({ title, locations: [loc, ...fromLd], url: safeUrl(url, src.sitemap, src.sitemap), pay: payFromPage(page, places) });
      } catch {
        // skip this one job page
      }
    }
    return out;
  },
};

/** Parses the JSON object that starts right after `marker` in a page, or null. */
export function extractJsonAfter(text, marker) {
  const at = text.indexOf(marker);
  if (at < 0) return null;
  const s = text.slice(at + marker.length);
  let depth = 0;
  let inString = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (c === '\\') i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try {
        return JSON.parse(s.slice(0, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

/**
 * Reads nearby job titles for every configured source.
 * Jobs that aren't open yet (futureKind) are kept apart in `future`, so they never count as openings.
 * Returns { titles: { id: [title, ...] }, jobs: { id: [job, ...] }, future: { id: [job + { future }, ...] }, counts: { id: { seen, nearby } }, failed: { id: reason } }.
 */
export async function fetchCareers(config, places, { fetchImpl = globalThis.fetch, timeoutMs = 15_000, log = console, today = mountainDate(new Date()), polite = {}, secondPassWaitMs = 20_000 } = {}) {
  const get = makeClient(fetchImpl, timeoutMs, USER_AGENT, { log: (m) => log.warn(`Careers titles: ${m}`), ...polite });
  const titles = {};
  const jobsOut = {};
  const futureOut = {};
  const counts = {};
  const failed = {};
  const readSource = async (id, src) => {
    const adapter = adapters[src.type];
    if (!adapter) {
      failed[id] = `unknown source type "${src.type}"`;
      return;
    }
    try {
      const jobs = await adapter(src, get, places, today);
      delete failed[id];
      const nearby = jobs.filter((j) => j.title && (j.locations || []).some((l) => isNearby(l, places)));
      const clean = (list) => list.map((j) => ({ ...tidy({ ...j, title: cleanTitle(j.title) }), ...(j.future ? { future: j.future } : {}) })).filter((j) => j.title);
      jobsOut[id] = uniqueByTitle(clean(nearby.filter((j) => !j.future)));
      delete futureOut[id];
      const later = uniqueByTitle(clean(nearby.filter((j) => j.future)));
      if (later.length) futureOut[id] = later;
      titles[id] = jobsOut[id].map((j) => j.title);
      counts[id] = { seen: jobs.length, nearby: nearby.length, partial: !!jobs.partial };
      if (jobs.partial) log.warn(`Careers titles: ${id} partly read (a later page failed; kept ${titles[id].length} titles)`);
    } catch (err) {
      failed[id] = err?.name === 'TimeoutError' ? 'timed out' : err?.message || err?.name || 'error';
      log.warn(`Careers titles: ${id} skipped (${failed[id]})`);
    }
  };
  const sources = Object.entries(config?.sources || {});
  for (const [id, src] of sources) await readSource(id, src);

  // Second pass: a site that still said "too many requests" gets one more try after a pause,
  // once everything else has been read, if the time budget allows.
  const busy = sources.filter(([id]) => failed[id] === 'HTTP 429');
  if (busy.length && get.timeLeft() > secondPassWaitMs + 30_000) {
    log.warn(`Careers titles: trying ${busy.map(([id]) => id).join(', ')} again in ${secondPassWaitMs / 1000} s`);
    await get.pause(secondPassWaitMs);
    get.forgetBusy();
    await new Promise((r) => setTimeout(r, 0)); // let forgetBusy's checks finish
    for (const [id, src] of busy) {
      await readSource(id, src);
      if (!failed[id]) log.warn(`Careers titles: ${id} read on the second try`);
    }
  }
  return { titles, jobs: jobsOut, future: futureOut, counts, failed };
}

/**
 * Fills in sources that failed today with their last good read, if it's at most maxAgeDays old,
 * so a day of "too many requests" doesn't empty an employer's openings.
 * lastGood: { id: { date: 'YYYY-MM-DD', titles: [...], jobs: [...] } } or null.
 * Returns { careers (with titles/jobs filled in and checked: { id: date }), lastGood (updated), reused: [id] }.
 */
export function useLastGood(careers, lastGood, today, maxAgeDays = 3) {
  const days = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
  const prev = lastGood && typeof lastGood === 'object' ? lastGood : {};
  const next = {};
  const checked = {};
  const reused = [];
  const out = { ...careers, titles: { ...(careers?.titles || {}) }, jobs: { ...(careers?.jobs || {}) }, future: { ...(careers?.future || {}) } };
  for (const id of Object.keys(out.titles)) {
    next[id] = { date: today, titles: out.titles[id], jobs: out.jobs[id] || out.titles[id].map((title) => ({ title })), ...(out.future[id]?.length ? { future: out.future[id] } : {}) };
    checked[id] = today;
  }
  for (const id of Object.keys(careers?.failed || {})) {
    const p = prev[id];
    if (!p || !/^\d{4}-\d{2}-\d{2}$/.test(p.date || '') || !Array.isArray(p.titles)) continue;
    const age = days(p.date, today);
    if (age < 0 || age > maxAgeDays) continue;
    out.titles[id] = p.titles;
    out.jobs[id] = Array.isArray(p.jobs) ? p.jobs : p.titles.map((title) => ({ title }));
    if (Array.isArray(p.future) && p.future.length) out.future[id] = p.future;
    next[id] = p;
    checked[id] = p.date;
    reused.push(id);
  }
  out.checked = checked;
  return { careers: out, lastGood: next, reused };
}
