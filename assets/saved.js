// Saved jobs and saved searches, kept only in this browser (localStorage). Nothing is sent to the site.
// - Every opening row (.op[data-id]) gets a Save button.
// - The Openings page gets "Save this search", and marks openings that are new since the person last
//   looked at a saved search.
// - The Saved page (#saved-app) lists both, with today's counts from /openings/openings.json.
// Without this file, or where the browser won't store anything, none of it shows.
(() => {
  const KEY = 'workathill.saved.v1';
  const MAX_JOBS = 200;
  const MAX_SEARCHES = 20;
  const MAX_SEEN = 1500;
  const M = window.WorkAtHillMatch;
  const root = new URL('..', document.currentScript.src).href;
  const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, the visitor's own day
  const str = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : '');
  const httpsUrl = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };
  const track = (name) => { if (typeof gtag === 'function') gtag('event', name); };

  // ---------- storage ----------
  const canStore = (() => {
    try {
      localStorage.setItem(`${KEY}.test`, '1');
      localStorage.removeItem(`${KEY}.test`);
      return true;
    } catch {
      return false; // storage off, or a private window that refuses it
    }
  })();

  /** What's saved, cleaned up: anything malformed (or edited by hand) is dropped, never shown raw. */
  function load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY)); } catch { d = null; }
    const jobs = (Array.isArray(d?.jobs) ? d.jobs : [])
      .filter((j) => j && typeof j.id === 'string' && j.title)
      .map((j) => ({ id: str(j.id, 40), title: str(j.title), employer: str(j.employer, 80), employerName: str(j.employerName, 120), url: httpsUrl(j.url), pay: str(j.pay, 80), savedAt: str(j.savedAt, 10) }))
      .slice(0, MAX_JOBS);
    const searches = (Array.isArray(d?.searches) ? d.searches : [])
      .filter((s) => s && typeof s.query === 'string' && s.query)
      .map((s) => ({ id: str(s.id, 40), query: str(s.query, 400), label: str(s.label, 300), savedAt: str(s.savedAt, 10), seen: (Array.isArray(s.seen) ? s.seen : []).filter((x) => typeof x === 'string').slice(0, MAX_SEEN) }))
      .slice(0, MAX_SEARCHES);
    return { v: 1, jobs, searches };
  }
  function store(d) {
    try {
      localStorage.setItem(KEY, JSON.stringify(d));
      return true;
    } catch {
      return false; // full, or turned off since the page loaded
    }
  }
  if (!canStore || !M) {
    const app = document.querySelector('#saved-app');
    if (app) app.querySelector('[data-state="nostore"]').hidden = false;
    return;
  }

  const status = document.createElement('p');
  status.className = 'sr-only';
  status.setAttribute('role', 'status');
  document.body.append(status);
  const say = (text) => { status.textContent = ''; setTimeout(() => { status.textContent = text; }, 50); };

  const refreshLinks = () => {
    const d = load();
    const n = d.jobs.length + d.searches.length;
    for (const el of document.querySelectorAll('[data-saved-link]')) {
      el.hidden = n === 0;
      const c = el.querySelector('[data-saved-count]');
      if (c) c.textContent = String(n);
    }
  };

  // ---------- Save buttons on opening rows ----------
  const rowJob = (li) => {
    const a = li.querySelector('.op-title');
    return {
      id: li.dataset.id,
      title: (a?.firstChild?.textContent || '').trim(),
      employer: li.dataset.employer || '',
      employerName: (li.querySelector('.op-meta a')?.textContent || '').trim(),
      url: httpsUrl(a?.href),
      pay: (li.querySelector('.op-pay')?.textContent || '').trim(),
      savedAt: today(),
    };
  };
  const paint = (b, on) => {
    b.setAttribute('aria-pressed', String(on));
    b.firstChild.textContent = on ? 'Saved' : 'Save'; // the star is CSS, so it isn't read out
  };
  const savedIds = () => new Set(load().jobs.map((j) => j.id));
  {
    const have = savedIds();
    for (const li of document.querySelectorAll('.op[data-id]')) {
      const job = rowJob(li);
      if (!job.title) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn-save';
      b.dataset.saveId = job.id;
      b.append(document.createTextNode(''));
      const more = document.createElement('span');
      more.className = 'sr-only';
      more.textContent = `: ${job.title}${job.employerName ? ` at ${job.employerName}` : ''}`;
      b.append(more);
      paint(b, have.has(job.id));
      li.append(b);
    }
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('.btn-save');
    if (!b) return;
    const li = b.closest('.op');
    const d = load();
    const i = d.jobs.findIndex((j) => j.id === b.dataset.saveId);
    if (i >= 0) {
      d.jobs.splice(i, 1);
      if (store(d)) { paint(b, false); say('Removed from your saved jobs'); track('unsave_job'); }
    } else if (d.jobs.length >= MAX_JOBS) {
      say(`You can save up to ${MAX_JOBS} jobs. Remove some on your Saved page first.`);
    } else {
      d.jobs.unshift(rowJob(li));
      if (store(d)) { paint(b, true); say('Saved. Find it on your Saved page.'); track('save_job'); }
      else say('Your browser wouldn’t save it. Its storage may be full or turned off.');
    }
    refreshLinks();
  });

  // ---------- Openings page: "Save this search" and "New since your last look" ----------
  const list = document.querySelector('#olist');
  const saveBtn = document.querySelector('#osave');
  if (list && saveBtn) {
    const rows = [...list.children].filter((li) => li.dataset.id).map((li) => ({
      li,
      id: li.dataset.id,
      text: li.dataset.text || '',
      types: li.dataset.types ? li.dataset.types.split(' ') : [],
      kind: li.dataset.kind,
      employer: li.dataset.employer,
      fresh: li.dataset.new === '1',
      cleared: li.dataset.clearance === '1',
      pay: Number(li.dataset.pay) || 0,
    }));
    // Same search rules and synonyms as the filter box (openings.js).
    try { M.useSearch(rows, JSON.parse(document.querySelector('#osyn')?.textContent || 'null')); } catch { /* plain word starts */ }
    const optionText = (sel, v) => [...(document.querySelector(sel)?.options || [])].find((o) => o.value === v)?.textContent.replace(/\s*\(\d+\)\s*$/, '') || '';
    const label = (s) => [
      s.q.trim() ? `“${s.q.trim()}”` : '',
      s.type ? optionText('#otype', s.type) : '',
      s.pay ? (s.pay === '1' ? 'Pay listed' : `Pay ${optionText('#opay', s.pay).toLowerCase()}`) : '',
      s.cleared ? 'Clearance in title' : '',
      s.kind === 'federal' ? 'Federal jobs' : s.kind === 'contractor' ? 'Contractor jobs' : '',
      s.employer ? (rows.find((r) => r.employer === s.employer)?.li.querySelector('.op-meta a')?.textContent.trim() || s.employer) : '',
    ].filter(Boolean).join(' · ');
    // "New this week" isn't part of a saved search: the search itself tracks what's new since the last look.
    const keyOf = (s) => M.toQuery({ ...s, fresh: false });
    const idsFor = (s) => rows.filter((r) => M.matches(r, { ...s, fresh: false })).map((r) => r.id);
    let current = null;
    let marked = '';

    const unmark = () => {
      for (const el of list.querySelectorAll('.op-seen-new')) el.remove();
      marked = '';
    };
    const update = (state) => {
      current = state;
      const key = keyOf(state);
      saveBtn.hidden = !key;
      const d = load();
      const s = key && d.searches.find((x) => x.query === key);
      saveBtn.setAttribute('aria-pressed', String(!!s));
      saveBtn.textContent = s ? 'Search Saved' : 'Save This Search';
      if (marked && marked !== key) unmark();
      if (!s || marked === key) return;
      // First look at a saved search on this visit: tag what's new since last time, then remember it all as seen.
      const seen = new Set(s.seen);
      const ids = idsFor(state);
      for (const r of rows) {
        if (seen.has(r.id) || !ids.includes(r.id)) continue;
        let tags = r.li.querySelector('.op-tags');
        if (!tags) {
          tags = document.createElement('p');
          tags.className = 'op-tags';
          r.li.querySelector('.op-meta').after(tags);
        }
        const t = document.createElement('span');
        t.className = 'op-seen-new';
        t.textContent = 'New since your last look';
        tags.prepend(t);
      }
      marked = key;
      s.seen = ids.slice(0, MAX_SEEN);
      store(d);
    };
    document.addEventListener('workathill:filters', (e) => update(e.detail.state));
    document.dispatchEvent(new Event('workathill:filters-wanted'));

    saveBtn.addEventListener('click', () => {
      if (!current) return;
      const key = keyOf(current);
      if (!key) return;
      const d = load();
      const i = d.searches.findIndex((x) => x.query === key);
      if (i >= 0) {
        d.searches.splice(i, 1);
        if (store(d)) { say('Search removed'); track('unsave_search'); }
      } else if (d.searches.length >= MAX_SEARCHES) {
        say(`You can save up to ${MAX_SEARCHES} searches. Remove one on your Saved page first.`);
        return;
      } else {
        d.searches.unshift({ id: Math.random().toString(36).slice(2, 10), query: key, label: label(current) || 'All openings', savedAt: today(), seen: idsFor(current).slice(0, MAX_SEEN) });
        if (store(d)) { say('Search saved. Your Saved page shows what’s new each time you come back.'); track('save_search'); }
        else say('Your browser wouldn’t save it. Its storage may be full or turned off.');
      }
      marked = '';
      update(current);
      refreshLinks();
    });
  }

  // ---------- The Saved page ----------
  const app = document.querySelector('#saved-app');
  if (app) {
    const el = (tag, cls, text) => {
      const x = document.createElement(tag);
      if (cls) x.className = cls;
      if (text != null) x.textContent = text;
      return x;
    };
    const short = (iso) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
      return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
    };
    const removeBtn = (what, onRemove) => {
      const b = el('button', 'reset saved-remove', 'Remove');
      b.type = 'button';
      b.append(el('span', 'sr-only', `: ${what}`));
      b.addEventListener('click', onRemove);
      return b;
    };
    let openings = null; // null until loaded; false if it couldn't be
    let synonymsData = null; // the site's synonym groups, from openings.json
    const draw = () => {
      const d = load();
      const searchList = app.querySelector('#saved-searches');
      const jobList = app.querySelector('#saved-jobs');
      searchList.replaceChildren();
      jobList.replaceChildren();
      app.querySelector('[data-state="nosearches"]').hidden = d.searches.length > 0;
      app.querySelector('[data-state="nojobs"]').hidden = d.jobs.length > 0;
      app.querySelector('[data-state="offline"]').hidden = openings !== false;

      const rows = openings ? openings.map((o) => ({ id: o.id, text: o.x, types: o.ty, kind: o.k, employer: o.e, fresh: !!o.new, cleared: !!o.c, pay: o.p || 0 })) : [];
      if (openings) M.useSearch(rows, synonymsData); // the Openings page's search rules, so counts match
      for (const s of d.searches) {
        const li = el('li', 'saved-item');
        li.append(el('p', 'saved-title', s.label));
        const meta = el('p', 'saved-meta');
        if (openings) {
          const state = M.parse(s.query);
          const ids = rows.filter((r) => M.matches(r, state)).map((r) => r.id);
          const seen = new Set(s.seen);
          const fresh = ids.filter((id) => !seen.has(id)).length;
          meta.append(`${ids.length} opening${ids.length === 1 ? '' : 's'} match today`);
          if (fresh) meta.append(' · ', el('strong', 'saved-new', `${fresh} new since your last look`));
        } else if (s.savedAt) meta.append(`Saved ${short(s.savedAt)}`);
        li.append(meta);
        const actions = el('p', 'saved-actions');
        const a = el('a', 'saved-open', 'See the openings');
        a.href = `${root}openings/?${s.query}`;
        actions.append(a, removeBtn(s.label, () => {
          const x = load();
          x.searches = x.searches.filter((y) => y.query !== s.query);
          store(x);
          say('Search removed');
          track('unsave_search');
          draw();
        }));
        li.append(actions);
        searchList.append(li);
      }

      const live = openings ? new Set(openings.map((o) => o.id)) : null;
      let gone = 0;
      for (const j of d.jobs) {
        const li = el('li', 'saved-item');
        const title = el('p', 'saved-title');
        if (j.url) {
          const a = el('a', 'saved-job', j.title);
          a.href = j.url;
          a.target = '_blank';
          a.rel = 'noopener';
          a.append(el('span', 'sr-only', ' (opens the posting in a new tab)'));
          title.append(a);
        } else title.textContent = j.title;
        li.append(title);
        li.append(el('p', 'saved-meta', [j.employerName, j.pay, j.savedAt ? `Saved ${short(j.savedAt)}` : ''].filter(Boolean).join(' · ')));
        if (live && !live.has(j.id)) {
          gone++;
          li.append(el('p', 'saved-gone', 'No longer listed here. The posting may have closed.'));
        }
        const actions = el('p', 'saved-actions');
        actions.append(removeBtn(j.title, () => {
          const x = load();
          x.jobs = x.jobs.filter((y) => y.id !== j.id);
          store(x);
          say('Job removed');
          track('unsave_job');
          draw();
        }));
        li.append(actions);
        jobList.append(li);
      }
      const clearGone = app.querySelector('#saved-clear-gone');
      clearGone.hidden = !gone;
      clearGone.textContent = `Remove the ${gone} No Longer Listed`;
      app.querySelector('#saved-jobs-count').textContent = d.jobs.length ? ` (${d.jobs.length})` : '';
      app.querySelector('#saved-searches-count').textContent = d.searches.length ? ` (${d.searches.length})` : '';
      app.querySelector('[data-state="ready"]').hidden = false;
    };
    app.querySelector('#saved-clear-gone').addEventListener('click', () => {
      if (!openings) return;
      const live = new Set(openings.map((o) => o.id));
      const x = load();
      const before = x.jobs.length;
      x.jobs = x.jobs.filter((j) => live.has(j.id));
      store(x);
      say(`Removed ${before - x.jobs.length} jobs`);
      draw();
    });
    // Saved in another tab: show it here too.
    addEventListener('storage', (e) => { if (e.key === KEY) draw(); });
    draw();
    fetch(`${root}openings/openings.json`, { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data) => { openings = Array.isArray(data?.openings) ? data.openings : false; synonymsData = data?.syn || null; })
      .catch(() => { openings = false; })
      .then(draw);
  }

  refreshLinks();
})();
