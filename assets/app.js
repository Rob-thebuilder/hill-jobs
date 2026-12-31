// Work At Hill — search, filter chips and URL state. The page is fully usable without this file.
// Matching rules live in search.js (shared with the Node tests).
(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  const Search = window.WorkAtHillSearch;
  const input = $('#q');
  const form = $('.search');
  const list = $('#list');
  const countEl = $('#count');
  const emptyEl = $('#empty');
  const emptyTitle = $('#empty-title');
  const emptyFiltered = $('#empty-filtered');
  const emptyUsajobs = $('#empty-usajobs');
  const emptyRemote = $('#empty-remote');
  const usajobsLink = $('#usajobs-link');
  const usajobsQ = $('#usajobs-q');
  const resetBtn = $('#reset');
  const resultsEl = $('#results');
  const jump = $('#jump');
  // "N openings match “welder” →": the same search, run on today's openings (openings.json, loaded on
  // the first search) with the Openings page's rules (match.js), so the number matches that page.
  const jumpOpenings = $('#jump-openings');
  const Match = window.WorkAtHillMatch;
  let openingRows = null; // null: not loaded yet; false: couldn't load
  let openingsLoading = false;
  const loadOpenings = () => {
    if (openingsLoading || !jumpOpenings || !Match) return;
    openingsLoading = true;
    fetch(new URL('openings.json', jumpOpenings.href), { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((data) => {
        const rows = Array.isArray(data?.openings) ? data.openings.map((o) => ({ text: o.x || '', types: o.ty || [], kind: o.k, employer: o.e, fresh: !!o.new, cleared: !!o.c, pay: o.p || 0 })) : [];
        Match.useSearch(rows, data?.syn || null);
        openingRows = rows;
      })
      .catch(() => { openingRows = false; })
      .then(() => render());
  };
  const tabLinks = $$('.tab[data-tab]');
  const panels = $$('.panel[data-panel]');
  const tabsRow = $('.tabs-row');
  const typeChips = $$('.chip[data-type]');
  const catChips = $$('.chip[data-cat]');
  const whereChip = $('.chip[data-where="off"]');
  const anywhereChip = $('.chip[data-where=""]');
  const whereMenu = $('#where-menu');
  const whereValue = $('#where-value');
  const vetChip = $('button[data-vet]');
  const typeMenu = $('#type-menu');
  const catMenu = $('#cat-menu');
  const typeValue = $('#type-value');
  const catValue = $('#cat-value');

  // Dropdown menus and the one-line bars are handled by menus.js.

  if (!Search || !input || !list) return;

  let index;
  try {
    const data = JSON.parse($('#search-data').textContent);
    index = Search.createIndex(data.employers, data.synonyms);
  } catch {
    return; // without search data the static page still works
  }

  const cards = $$('.card', list).map((el) => ({
    li: el.parentElement,
    id: el.dataset.id,
    type: el.dataset.type,
    cats: el.dataset.cats.split(' '),
    off: el.dataset.off === '1',
    vet: el.dataset.vet === '1',
    why: $('.why', el),
  }));
  const TYPES = new Set(typeChips.map((c) => c.dataset.type).filter(Boolean));
  const CATS = new Set(catChips.map((c) => c.dataset.cat));
  const USAJOBS_BASE = usajobsLink.href;

  // ---- tabs (plain links without JS; real tabs with it) ----
  const TABS = new Set(tabLinks.map((t) => t.dataset.tab));
  const HASH_TO_TAB = Object.fromEntries(tabLinks.map((t) => [t.getAttribute('href'), t.dataset.tab]));
  if (tabsRow) {
    tabsRow.setAttribute('role', 'tablist');
    tabsRow.setAttribute('aria-label', 'Sections');
    for (const t of tabLinks) {
      const panel = $(t.getAttribute('href'));
      t.setAttribute('role', 'tab');
      t.setAttribute('aria-controls', panel.id);
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', t.id);
    }
  }

  // ---- site pages (training, resume help, events, hiring guide…) found by the same search ----
  const PAGE_LIMIT = 5;
  const pagesBox = $('#page-hits');
  const pagesList = $('#page-hits-list');
  const pagesMore = $('#page-hits-more');
  // The site pages live in search-pages.json, loaded the first time someone uses the search box, so the
  // page itself stays light. Until it arrives (or if it can't be read), search shows employers only.
  let pageById = {};
  let pageIndex = null;
  let onPagesReady = () => {};
  const wantPages = () => {
    if (pageIndex || !Search.loadPages) return;
    let data;
    try { data = JSON.parse($('#search-data').textContent); } catch { return; }
    if (!data.pagesUrl) return;
    Search.loadPages(data.pagesUrl, data.synonyms, true)
      .then((r) => { pageIndex = r.index; pageById = r.byId; onPagesReady(); })
      .catch(() => {});
  };
  const pageItem = (p) => {
    const li = document.createElement('li');
    const a = document.createElement('a');
    a.href = p.url;
    const kind = document.createElement('span');
    kind.className = 'ph-kind';
    kind.textContent = p.kind;
    a.append(kind, p.title);
    if (p.ext) {
      a.target = '_blank';
      a.rel = 'noopener';
      const sr = document.createElement('span');
      sr.className = 'sr-only';
      sr.textContent = ' (opens in new tab)';
      a.append(sr);
    }
    if (p.here) a.dataset.here = '1';
    li.append(a);
    if (p.context) {
      const c = document.createElement('span');
      c.className = 'ph-context';
      c.textContent = p.context;
      li.append(c);
    }
    return li;
  };
  const renderPages = (q) => {
    if (!pagesBox) return;
    const r = q && pageIndex ? Search.rank(pageIndex, q, PAGE_LIMIT) : { ids: [], total: 0 };
    const key = r.ids.join('|');
    if (pagesBox.dataset.key !== key) {
      pagesBox.dataset.key = key;
      pagesList.replaceChildren(...r.ids.map((id) => pageItem(pageById[id])));
    }
    pagesBox.hidden = !r.ids.length;
    const more = r.total - r.ids.length;
    pagesMore.textContent = more > 0 ? `${more} more. Add a word to narrow it down.` : '';
    pagesMore.hidden = more <= 0;
  };
  onPagesReady = () => renderPages(state.q.trim());
  // Load the site pages when someone heads for the search box, so they're ready by the first word.
  input.addEventListener('focus', wantPages, { once: true });
  input.addEventListener('pointerenter', wantPages, { once: true });

  // ---- state <-> URL ----
  const fromUrl = () => {
    const p = new URLSearchParams(location.search);
    const type = p.get('type') || '';
    const cats = p.getAll('cat').flatMap((v) => v.split(',')).filter((c) => CATS.has(c));
    const tab = TABS.has(p.get('tab')) ? p.get('tab') : HASH_TO_TAB[location.hash] || 'employers';
    return { q: p.get('q') || '', type: TYPES.has(type) ? type : '', cats: new Set(cats), off: !!whereChip && p.get('where') === 'off', vet: !!vetChip && p.get('owner') === 'vet', tab };
  };
  const toUrl = (s) => {
    const p = new URLSearchParams();
    if (s.q.trim()) p.set('q', s.q.trim());
    if (s.type) p.set('type', s.type);
    // Keep chip order so the same filters always give the same URL.
    const cats = catChips.map((c) => c.dataset.cat).filter((c) => s.cats.has(c));
    if (cats.length) p.set('cat', cats.join(','));
    if (s.off) p.set('where', 'off');
    if (s.vet) p.set('owner', 'vet');
    if (s.tab && s.tab !== 'employers') p.set('tab', s.tab);
    const qs = p.toString().replace(/%2C/g, ',');
    return location.pathname + (qs ? `?${qs}` : '');
  };
  const current = () => location.pathname + location.search;

  let state = fromUrl();
  if (state.q.trim()) wantPages(); // a shared ?q= link shows page hits too

  // ---- render ----
  const passesChips = (c) => (!state.type || c.type === state.type) && (!state.cats.size || c.cats.some((cat) => state.cats.has(cat))) && (!state.off || c.off) && (!state.vet || c.vet);

  const renderTabs = () => {
    for (const t of tabLinks) {
      const on = t.dataset.tab === state.tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    }
    for (const p of panels) p.hidden = p.dataset.panel !== state.tab;
  };

  // "Show more": with JavaScript the list starts with 12 cards and grows 12 at a time. A new search or
  // filter starts over at 12. Search and filters still look at every employer.
  const PAGE = 12;
  const moreBtn = $('#show-more');
  let limit = PAGE;
  let listKey = null;

  const render = () => {
    renderTabs();
    const q = state.q.trim();
    const { results, corrected } = Search.search(index, q);
    renderPages(q);
    let shown = 0;
    for (const c of cards) {
      const hit = results[c.id];
      const match = !!hit && passesChips(c);
      c.li.hidden = !match;
      const why = match && q ? Search.explain(hit.reasons) : '';
      if (c.why.textContent !== why) c.why.textContent = why;
      c.why.hidden = !why;
      if (match) shown++;
    }
    const key = [q, state.type, [...state.cats].sort().join(','), state.off, state.vet].join('|');
    if (key !== listKey) { listKey = key; limit = PAGE; }
    let seen = 0;
    for (const c of cards) {
      if (c.li.hidden) { c.li.classList.remove('paged-out'); continue; }
      seen++;
      c.li.classList.toggle('paged-out', seen > limit);
    }
    if (moreBtn) {
      const left = shown - limit;
      moreBtn.hidden = left <= 0;
      if (left > 0) moreBtn.textContent = `Show ${Math.min(PAGE, left)} More (${left} Left)`;
    }
    // Unfiltered, the tab already shows the total, so the count line is kept for screen readers only.
    countEl.classList.toggle('sr-only', !(q || state.type || state.cats.size || state.off || state.vet));
    // A typo fix ("northrup" -> "northrop") says which word it searched instead.
    lastShown = shown;
    const text = `${shown} employer${shown === 1 ? '' : 's'}${corrected && shown ? ` · showing results for “${corrected}”` : ''}`;
    if (countEl.textContent !== text) countEl.textContent = text;
    // While searching, hide the events strip so results sit closer to the search box, and show a
    // "See N employers ↓" link under the box: on a phone the results start below the fold.
    document.documentElement.classList.toggle('searching', !!q);
    if (jump) {
      const jumpText = shown ? `See ${shown} employer${shown === 1 ? '' : 's'}` : 'No employers match. See other options';
      if (jump.firstChild?.textContent !== jumpText) {
        const arrow = document.createElement('span');
        arrow.setAttribute('aria-hidden', 'true');
        arrow.textContent = '↓';
        jump.replaceChildren(jumpText, arrow);
      }
      jump.hidden = !q || state.tab !== 'employers';
    }
    if (jumpOpenings) {
      if (q && openingRows === null) loadOpenings();
      const n = q && openingRows ? openingRows.filter((r) => Match.matches(r, { ...Match.empty(), q })).length : 0;
      jumpOpenings.hidden = !n;
      if (n) {
        const href = `${new URL('./', jumpOpenings.href).pathname}?q=${encodeURIComponent(q)}`;
        if (jumpOpenings.getAttribute('href') !== href) jumpOpenings.setAttribute('href', href);
        const t = `${n} opening${n === 1 ? ' matches' : 's match'} “${q}”`;
        if (jumpOpenings.firstChild?.textContent !== t) {
          const arrow = document.createElement('span');
          arrow.setAttribute('aria-hidden', 'true');
          arrow.textContent = '→';
          jumpOpenings.replaceChildren(t, arrow);
        }
      }
    }

    const filtersOn = !!(state.type || state.cats.size || state.off || state.vet);
    emptyEl.hidden = shown !== 0;
    list.hidden = shown === 0;
    if (shown === 0) {
      emptyTitle.textContent = q ? `No Employers List “${q}” Yet` : 'No Employers Match These Filters';
      // Would the search find anything without the chips?
      const withoutChips = q ? cards.filter((c) => results[c.id]).length : 0;
      emptyFiltered.textContent = withoutChips
        ? `${withoutChips} employer${withoutChips === 1 ? '' : 's'} match “${q}” if you clear the filters.`
        : '';
      emptyFiltered.hidden = !(filtersOn && withoutChips);
      emptyUsajobs.hidden = !q;
      if (emptyRemote) emptyRemote.hidden = !/\b(remote|telework|work from home|wfh)\b/i.test(q);
      if (q) {
        const u = new URL(USAJOBS_BASE);
        u.searchParams.set('k', q);
        usajobsLink.href = u.toString();
        usajobsQ.textContent = `“${q}”`;
      }
    }
    resetBtn.hidden = !(q || filtersOn);
    for (const chip of typeChips) chip.setAttribute('aria-pressed', String(chip.dataset.type === state.type));
    for (const chip of catChips) chip.setAttribute('aria-pressed', String(state.cats.has(chip.dataset.cat)));
    whereChip?.setAttribute('aria-pressed', String(state.off));
    anywhereChip?.setAttribute('aria-pressed', String(!state.off));
    if (whereValue) whereValue.textContent = state.off ? 'Off-Base Office' : 'Anywhere';
    whereMenu?.classList.toggle('is-set', state.off);
    vetChip?.setAttribute('aria-pressed', String(state.vet));
    // The filter dropdown buttons say what's picked: "All" or the type; "Any", the one category, or "N picked".
    if (typeValue) {
      const t = typeChips.find((c) => c.dataset.type === state.type);
      typeValue.textContent = t ? t.textContent : 'All';
      typeMenu.classList.toggle('is-set', !!state.type);
    }
    if (catValue) {
      const picked = catChips.filter((c) => state.cats.has(c.dataset.cat)).map((c) => c.textContent);
      catValue.textContent = picked.length > 1 ? `${picked.length} picked` : picked[0] || 'Any';
      catMenu.classList.toggle('is-set', picked.length > 0);
    }
    if (input.value !== state.q && document.activeElement !== input) input.value = state.q;
  };

  const commit = (mode) => {
    const url = toUrl(state);
    if (url === current()) return;
    history[mode === 'push' ? 'pushState' : 'replaceState'](null, '', url);
  };

  // ---- search: debounced; one history entry per typing burst ----
  let debounce = 0;
  let burstTimer = 0;
  let inBurst = false;
  // A search that finds nothing tells us what's missing: Google Analytics gets the words (once per
  // page view), never anything that looks like an email address or a long number. See /privacy/.
  const reported = new Set();
  const reportEmpty = (q, extra) => {
    const term = q.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 50);
    if (!term || reported.has(term) || /@|\d{5,}/.test(term) || typeof gtag !== 'function') return;
    reported.add(term);
    gtag('event', 'search_no_results', { search_term: term, ...extra });
  };
  // When a typing burst ends, a search that found no employers is reported.
  let lastShown = null;
  const endBurst = () => {
    inBurst = false;
    if (state.q.trim() && lastShown === 0) reportEmpty(state.q, { page: 'home' });
  };
  input.addEventListener('input', () => {
    wantPages();
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      state.q = input.value;
      state.tab = 'employers'; // the search box searches employers
      render();
      commit(inBurst ? 'replace' : 'push');
      inBurst = true;
      clearTimeout(burstTimer);
      burstTimer = setTimeout(endBurst, 1200);
    }, 100);
  });
  input.addEventListener('blur', endBurst);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && input.value) {
      e.preventDefault();
      input.value = '';
      input.dispatchEvent(new Event('input'));
    }
  });
  // Bring the results into view, unless their top is already in the upper part of the screen.
  const showResults = ({ force = false } = {}) => {
    if (!resultsEl) return;
    const top = resultsEl.getBoundingClientRect().top;
    if (!force && top >= 0 && top <= innerHeight * 0.6) return;
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    resultsEl.scrollIntoView({ block: 'start', behavior });
  };
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    // Run any pending search now, so Enter right after typing shows the right results.
    if (input.value !== state.q) {
      clearTimeout(debounce);
      state.q = input.value;
      state.tab = 'employers';
      render();
      commit(inBurst ? 'replace' : 'push');
    }
    input.blur(); // closes the phone keyboard
    if (state.q.trim()) requestAnimationFrame(() => showResults());
  });
  jump?.addEventListener('click', (e) => {
    e.preventDefault();
    input.blur();
    showResults({ force: true });
    resultsEl.focus({ preventScroll: true });
  });

  moreBtn?.addEventListener('click', () => {
    const firstNew = cards.filter((c) => !c.li.hidden)[limit];
    limit += PAGE;
    render();
    // Keep keyboard users in place: if the button went away, go to the first card it revealed.
    if (moreBtn.hidden) firstNew?.li.querySelector('.card-name')?.focus();
  });
  // A link straight to one card (#e-<id>) shows the list down to that card.
  const revealCard = () => {
    const el = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    const li = el?.closest?.('#list > li');
    if (!li) return;
    const i = cards.filter((c) => !c.li.hidden).findIndex((c) => c.li === li);
    if (i >= limit) { limit = Math.ceil((i + 1) / PAGE) * PAGE; render(); el.scrollIntoView(); }
  };
  window.addEventListener('hashchange', revealCard);

  // ---- chips ----
  for (const chip of typeChips) {
    chip.addEventListener('click', () => {
      state.type = chip.dataset.type;
      if (typeMenu) typeMenu.open = false; // pick one, and the menu closes
      endBurst();
      render();
      commit('push');
    });
  }
  for (const chip of catChips) {
    chip.addEventListener('click', () => {
      const cat = chip.dataset.cat;
      if (state.cats.has(cat)) state.cats.delete(cat);
      else state.cats.add(cat);
      endBurst();
      render();
      commit('push');
    });
  }

  // "Where" menu: Anywhere, or only employers with an office off base. Pick one, and the menu closes.
  for (const [chip, off] of [[anywhereChip, false], [whereChip, true]]) {
    chip?.addEventListener('click', () => {
      state.off = off;
      if (whereMenu) whereMenu.open = false;
      endBurst();
      render();
      commit('push');
    });
  }

  // "Veteran-Owned": one button that turns the SBA-certified filter on and off.
  vetChip?.addEventListener('click', () => {
    state.vet = !state.vet;
    endBurst();
    render();
    commit('push');
  });

  // Suggestion buttons in the empty state run that search (keeping the chips as they are).
  for (const btn of $$('.suggest')) {
    btn.addEventListener('click', () => {
      state.q = btn.dataset.q;
      input.value = state.q;
      endBurst();
      render();
      commit('push');
    });
  }

  const showTab = (tab, { focusTab = false } = {}) => {
    if (!TABS.has(tab)) return;
    state.tab = tab;
    endBurst();
    render();
    commit('push');
    if (focusTab) tabLinks.find((t) => t.dataset.tab === tab)?.focus();
  };
  for (const t of tabLinks) {
    t.addEventListener('click', (e) => {
      e.preventDefault();
      showTab(t.dataset.tab);
    });
    t.addEventListener('keydown', (e) => {
      const i = tabLinks.indexOf(t);
      const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabLinks.length - 1 }[e.key];
      if (next === undefined) return;
      e.preventDefault();
      showTab(tabLinks[(next + tabLinks.length) % tabLinks.length].dataset.tab, { focusTab: true });
    });
  }
  for (const a of $$('[data-tab-link]')) {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      showTab(a.dataset.tabLink);
      // Scroll to the link's target inside the tab (e.g. #more-ways), or to the top of the tab.
      const target = $(a.getAttribute('href'));
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      if (target && !target.classList.contains('panel')) {
        target.scrollIntoView({ block: 'start', behavior });
        target.focus({ preventScroll: true });
      } else tabsRow?.scrollIntoView({ block: 'start', behavior });
    });
  }

  const clearAll = () => {
    state = { q: '', type: '', cats: new Set(), off: false, vet: false, tab: 'employers' };
    input.value = '';
    endBurst();
    render();
    commit('push');
    input.focus();
  };
  $('#clear').addEventListener('click', clearAll);
  resetBtn.addEventListener('click', clearAll);

  window.addEventListener('popstate', () => {
    state = fromUrl();
    input.value = state.q;
    endBurst();
    render();
  });

  // "/" focuses search (desktop), unless already typing somewhere.
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    e.preventDefault();
    if (state.tab !== 'employers') showTab('employers');
    input.focus();
    input.select();
  });

  // Page results that live on this page ("?tab=resume#r-…", "#more-ways") switch tabs in place.
  const scrollToHash = (hash, smooth = true) => {
    let target = null;
    try { target = hash && document.getElementById(decodeURIComponent(hash.slice(1))); } catch { target = null; }
    const behavior = smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto';
    if (!target || target.classList.contains('panel')) { if (smooth) tabsRow?.scrollIntoView({ block: 'start', behavior }); return; }
    // A link to a card's name ("?tab=resume#r-…") shows the whole card, badges and name below the sticky tabs.
    (target.closest('.panel li > article') || target).scrollIntoView({ block: 'start', behavior });
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  };
  pagesList?.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-here]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey || e.button) return;
    e.preventDefault();
    const u = new URL(a.href);
    showTab(TABS.has(u.searchParams.get('tab')) ? u.searchParams.get('tab') : 'employers');
    scrollToHash(u.hash);
  });

  input.value = state.q;
  render();
  revealCard();
  // Arriving from another page at an item inside a tab (e.g. /?tab=resume#r-hill-mfrc).
  if (location.hash && !HASH_TO_TAB[location.hash]) requestAnimationFrame(() => scrollToHash(location.hash, false));
})();

// "Contact Us" form: send in the background and show the result here, instead of leaving the page.
// Without JavaScript the form still posts normally and Web3Forms returns to /thanks/.
(() => {
  const form = document.getElementById('contact-form');
  const status = document.getElementById('contact-status');
  if (!form || !status || !window.fetch) return;
  const button = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    delete data.redirect;
    button.disabled = true;
    status.className = 'contact-status';
    status.textContent = 'Sending…';
    try {
      const res = await fetch(form.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(data),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.success === false) throw new Error(body.message || `HTTP ${res.status}`);
      form.reset();
      status.textContent = "Thanks! Your message was sent. We'll reply by email.";
    } catch {
      status.classList.add('err');
      status.textContent = "Sorry, your message didn't send. Please try again in a minute.";
    } finally {
      button.disabled = false;
    }
  });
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

// Upcoming Events billboard: show one event, then the next every few seconds. It stops while the
// pointer or keyboard focus is on it, while it's off screen or the tab is hidden, and when Pause is
// pressed. With reduced motion asked for, it starts paused. Without this file it shows the next event.
(() => {
  const bb = document.getElementById('billboard');
  const slides = bb ? [...bb.querySelectorAll('.bb-slide')] : [];
  if (slides.length < 2) return;
  const DELAY = 7000;
  const track = bb.querySelector('.bb-track');
  const ctrl = bb.querySelector('.bb-ctrl');
  const count = bb.querySelector('.bb-count');
  const pauseBtn = bb.querySelector('.bb-pause');
  let i = 0;
  let timer = 0;
  let paused = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let hover = false;
  let focus = false;
  let onScreen = true;
  const show = (n) => {
    i = (n + slides.length) % slides.length;
    slides.forEach((s, k) => {
      const on = k === i;
      s.classList.toggle('is-on', on);
      s.inert = !on;
      if (on) s.removeAttribute('aria-hidden'); else s.setAttribute('aria-hidden', 'true');
    });
    count.textContent = `${i + 1} of ${slides.length}${count.dataset.more || ''}`; // same total as the Events tab
  };
  const sync = () => {
    clearInterval(timer);
    const run = !paused && !hover && !focus && onScreen && !document.hidden;
    timer = run ? setInterval(() => show(i + 1), DELAY) : 0;
    track.setAttribute('aria-live', run ? 'off' : 'polite');
    pauseBtn.classList.toggle('is-paused', paused);
    pauseBtn.setAttribute('aria-label', paused ? 'Play' : 'Pause');
  };
  ctrl.hidden = false;
  count.hidden = false;
  show(0);
  bb.querySelector('.bb-prev').addEventListener('click', () => { show(i - 1); sync(); });
  bb.querySelector('.bb-next').addEventListener('click', () => { show(i + 1); sync(); });
  pauseBtn.addEventListener('click', () => { paused = !paused; sync(); });
  bb.addEventListener('mouseenter', () => { hover = true; sync(); });
  bb.addEventListener('mouseleave', () => { hover = false; sync(); });
  bb.addEventListener('focusin', () => { focus = true; sync(); });
  bb.addEventListener('focusout', (e) => { if (!bb.contains(e.relatedTarget)) { focus = false; sync(); } });
  document.addEventListener('visibilitychange', sync);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver((entries) => { onScreen = entries[entries.length - 1].isIntersecting; sync(); }).observe(bb);
  }
  sync();
})();
