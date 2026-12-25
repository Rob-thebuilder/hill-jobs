// Openings page: filter box, job-type, employer and pay menus, "New this week", "Clearance in title" and ?employer=.
// Without this file every opening still shows, newest first. The rules themselves are in match.js;
// saved.js listens for "workathill:filters" to offer "Save this search".
(() => {
  const $ = (sel) => document.querySelector(sel);
  const list = $('#olist');
  const input = $('#oq');
  const typeSel = $('#otype');
  const paySel = $('#opay');
  const payNote = $('#opaynote');
  const payHidden = $('#opayhidden');
  const newBtn = $('#onew');
  const clearBtn = $('#oclearance');
  const kindSel = $('#okind');
  const countEl = $('#ocount');
  const emptyEl = $('#oempty');
  const resetBtn = $('#oreset');
  const empBox = $('#oemployer');
  const empName = $('#oemployer-name');
  const M = window.WorkAtHillMatch;
  if (!list || !input || !typeSel || !countEl || !M) return;

  const rows = [...list.children].map((li) => ({
    li,
    text: li.dataset.text || '',
    types: li.dataset.types ? li.dataset.types.split(' ') : [],
    kind: li.dataset.kind,
    employer: li.dataset.employer,
    fresh: li.dataset.new === '1',
    cleared: li.dataset.clearance === '1',
    pay: Number(li.dataset.pay) || 0, // top of the posted range, as a yearly amount; 0 = none listed
    employerName: li.querySelector('.op-meta a')?.textContent || li.dataset.employer,
  }));
  // The home page's search rules for the filter box, with the site's synonyms (from the page).
  let synonyms = null;
  try { synonyms = JSON.parse($('#osyn')?.textContent || 'null'); } catch { synonyms = null; }
  const searcher = M.useSearch(rows, synonyms);
  const TYPES = new Set([...typeSel.options].map((o) => o.value).filter(Boolean));
  const PAYS = new Set(paySel ? [...paySel.options].map((o) => o.value).filter(Boolean) : []);
  const EMPLOYERS = new Map(rows.map((r) => [r.employer, r.employerName]));

  const known = { types: TYPES, pays: PAYS, employers: new Set(EMPLOYERS.keys()) };

  // The Tuesday-email card under the list: worded for the job type picked, and its link tagged with
  // it (utm_campaign=openings-<type>), so beehiiv shows what each signup was looking for.
  const signup = $('[data-type-signup]');
  const su = signup && {
    h: signup.querySelector('h2'),
    lead: signup.querySelector('.type-signup-lead'),
    a: signup.querySelector('a.btn-signup'),
  };
  const suBase = su && su.h && su.lead && su.a && { title: su.h.textContent, lead: su.lead.textContent, href: su.a.href, placement: signup.dataset.placement || 'openings' };
  const updateSignup = () => {
    if (!suBase) return;
    const opt = state.type ? [...typeSel.options].find((o) => o.value === state.type) : null;
    const typed = !!(opt && opt.dataset.signupTitle && opt.dataset.signupLead);
    const placement = typed ? `${suBase.placement}-${state.type}`.replace(/[^a-z0-9-]/gi, '').slice(0, 40) : suBase.placement;
    su.h.textContent = typed ? opt.dataset.signupTitle : suBase.title;
    su.lead.textContent = typed ? opt.dataset.signupLead : suBase.lead;
    try {
      const u = new URL(suBase.href);
      u.searchParams.set('utm_campaign', placement);
      if (u.protocol === 'https:') su.a.href = u.toString();
    } catch { /* keep the link as built */ }
    su.a.setAttribute('data-signup', placement);
  };
  let state = M.parse(location.search, known);

  const toUrl = () => {
    const qs = M.toQuery(state);
    return location.pathname + (qs ? `?${qs}` : '');
  };

  // "Show more": the list starts with 25 matches and grows 25 at a time; changing any filter or the
  // search starts over at 25. Filters and search always look at every opening. Without this script,
  // every opening shows.
  const PAGE = 25;
  const moreBtn = $('#omore');
  let limit = PAGE;
  let listKey = null;

  // A search that finds nothing tells us what's missing: Google Analytics gets the words (once per
  // page view), never anything that looks like an email address or a long number. See /privacy/.
  const reported = new Set();
  const reportEmpty = (q, extra) => {
    const term = q.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 50);
    if (!term || reported.has(term) || /@|\d{5,}/.test(term) || typeof gtag !== 'function') return;
    reported.add(term);
    gtag('event', 'search_no_results', { search_term: term, ...extra });
  };
  let emptyTimer = 0;

  const render = () => {
    let shown = 0;
    let unlisted = 0; // match the other filters, but list no pay
    for (const r of rows) {
      const fit = M.check(r, state);
      if (fit === 'nopay') unlisted++;
      r.li.hidden = fit !== 'yes';
      if (fit === 'yes') shown++;
    }
    const key = M.toQuery(state);
    if (key !== listKey) { listKey = key; limit = PAGE; }
    let seen = 0;
    for (const r of rows) {
      if (r.li.hidden) { r.li.classList.remove('paged-out'); continue; }
      seen++;
      r.li.classList.toggle('paged-out', seen > limit);
    }
    if (moreBtn) {
      const left = shown - limit;
      moreBtn.hidden = left <= 0;
      if (left > 0) moreBtn.textContent = `Show ${Math.min(PAGE, left)} More (${left} Left)`;
    }
    // A typo fix ("northrup" -> "northrop") says which word it searched instead.
    const fixed = searcher && shown ? searcher.corrected(state.q) : '';
    countEl.textContent = `${shown} opening${shown === 1 ? '' : 's'}${fixed ? ` for “${fixed}”` : ''}`;
    list.hidden = shown === 0;
    emptyEl.hidden = shown !== 0;
    const any = !!(state.q.trim() || state.type || state.pay || state.fresh || state.cleared || state.kind || state.employer);
    resetBtn.hidden = !any;
    // Reported once the box has been still for 1.5 seconds with no openings found.
    clearTimeout(emptyTimer);
    if (state.q.trim() && shown === 0) { const q = state.q; emptyTimer = setTimeout(() => reportEmpty(q, { page: 'openings' }), 1500); }
    if (typeSel.value !== state.type) typeSel.value = state.type;
    if (paySel && paySel.value !== state.pay) paySel.value = state.pay;
    if (payNote) {
      payNote.hidden = !state.pay;
      payHidden.textContent = unlisted ? `${unlisted} more opening${unlisted === 1 ? '' : 's'} list${unlisted === 1 ? 's' : ''} no pay here, so ${unlisted === 1 ? 'it isn’t' : 'they aren’t'} shown.` : '';
    }
    if (input.value !== state.q && document.activeElement !== input) input.value = state.q;
    newBtn?.setAttribute('aria-pressed', String(state.fresh));
    clearBtn?.setAttribute('aria-pressed', String(state.cleared));
    if (kindSel && kindSel.value !== state.kind) kindSel.value = state.kind;
    if (empBox) {
      empBox.hidden = !state.employer;
      if (state.employer) empName.textContent = `Showing ${EMPLOYERS.get(state.employer)} only.`;
    }
    const url = toUrl();
    if (url !== location.pathname + location.search) history.replaceState(null, '', url);
    updateSignup();
    document.dispatchEvent(new CustomEvent('workathill:filters', { detail: { state: { ...state } } }));
  };

  let t = 0;
  input.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => { state.q = input.value; render(); }, 100);
  });
  input.closest('form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    state.q = input.value;
    render();
    input.blur(); // closes the phone keyboard
    const bar = $('.results-bar');
    if (bar && bar.getBoundingClientRect().top > innerHeight * 0.6) bar.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  typeSel.addEventListener('change', () => { state.type = typeSel.value; render(); });
  paySel?.addEventListener('change', () => { state.pay = paySel.value; render(); });
  newBtn?.addEventListener('click', () => { state.fresh = !state.fresh; render(); });
  clearBtn?.addEventListener('click', () => { state.cleared = !state.cleared; render(); });
  kindSel?.addEventListener('change', () => { state.kind = kindSel.value; render(); });
  $('#oemployer-clear')?.addEventListener('click', () => { state.employer = ''; render(); });
  const clearAll = () => {
    state = M.empty();
    input.value = '';
    render();
  };
  resetBtn.addEventListener('click', clearAll);
  $('#oclear')?.addEventListener('click', () => { clearAll(); input.focus(); });

  moreBtn?.addEventListener('click', () => {
    const firstNew = rows.filter((r) => !r.li.hidden)[limit];
    limit += PAGE;
    render();
    // Keep keyboard users in place: if the button went away, go to the first opening it revealed.
    if (moreBtn.hidden) firstNew?.li.querySelector('.op-title')?.focus();
  });
  // A link straight to one opening (#…) shows the list down to it.
  const revealRow = () => {
    const el = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    const li = el?.closest?.('#olist > li');
    if (!li) return;
    const i = rows.filter((r) => !r.li.hidden).findIndex((r) => r.li === li);
    if (i >= limit) { limit = Math.ceil((i + 1) / PAGE) * PAGE; render(); el.scrollIntoView(); }
  };
  window.addEventListener('hashchange', revealRow);

  input.value = state.q;
  render();
  revealRow();
  // saved.js loads after this file; it asks for the current filters once it's ready.
  document.addEventListener('workathill:filters-wanted', render);
})();

// The X at the right end of a search box: empty the box, update the results, keep typing.
// (CSS shows the X only when the box has text, so it follows every way the value changes.)
document.addEventListener('click', (e) => {
  const btn = e.target.closest && e.target.closest('.search-clear');
  if (!btn) return;
  const box = btn.closest('.search-box')?.querySelector('input');
  if (!box) return;
  box.value = '';
  box.dispatchEvent(new Event('input', { bubbles: true }));
  box.focus();
});
