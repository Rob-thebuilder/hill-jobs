// Openings page: filter box, job-type and pay menus, "New this week", "Clearance in title", Federal/Contractors and ?employer=.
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
  const kindChips = [...document.querySelectorAll('.chip[data-kind]')];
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
  const TYPES = new Set([...typeSel.options].map((o) => o.value).filter(Boolean));
  const PAYS = new Set(paySel ? [...paySel.options].map((o) => o.value).filter(Boolean) : []);
  const EMPLOYERS = new Map(rows.map((r) => [r.employer, r.employerName]));

  const known = { types: TYPES, pays: PAYS, employers: new Set(EMPLOYERS.keys()) };
  let state = M.parse(location.search, known);

  const toUrl = () => {
    const qs = M.toQuery(state);
    return location.pathname + (qs ? `?${qs}` : '');
  };

  const render = () => {
    let shown = 0;
    let unlisted = 0; // match the other filters, but list no pay
    for (const r of rows) {
      const fit = M.check(r, state);
      if (fit === 'nopay') unlisted++;
      r.li.hidden = fit !== 'yes';
      if (fit === 'yes') shown++;
    }
    countEl.textContent = `${shown} opening${shown === 1 ? '' : 's'}`;
    list.hidden = shown === 0;
    emptyEl.hidden = shown !== 0;
    const any = !!(state.q.trim() || state.type || state.pay || state.fresh || state.cleared || state.kind || state.employer);
    resetBtn.hidden = !any;
    if (typeSel.value !== state.type) typeSel.value = state.type;
    if (paySel && paySel.value !== state.pay) paySel.value = state.pay;
    if (payNote) {
      payNote.hidden = !state.pay;
      payHidden.textContent = unlisted ? `${unlisted} more opening${unlisted === 1 ? '' : 's'} list${unlisted === 1 ? 's' : ''} no pay here, so ${unlisted === 1 ? 'it isn’t' : 'they aren’t'} shown.` : '';
    }
    if (input.value !== state.q && document.activeElement !== input) input.value = state.q;
    newBtn?.setAttribute('aria-pressed', String(state.fresh));
    clearBtn?.setAttribute('aria-pressed', String(state.cleared));
    for (const c of kindChips) c.setAttribute('aria-pressed', String(c.dataset.kind === state.kind));
    if (empBox) {
      empBox.hidden = !state.employer;
      if (state.employer) empName.textContent = `Showing ${EMPLOYERS.get(state.employer)} only.`;
    }
    const url = toUrl();
    if (url !== location.pathname + location.search) history.replaceState(null, '', url);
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
  for (const c of kindChips) c.addEventListener('click', () => { state.kind = c.dataset.kind; render(); });
  $('#oemployer-clear')?.addEventListener('click', () => { state.employer = ''; render(); });
  const clearAll = () => {
    state = M.empty();
    input.value = '';
    render();
  };
  resetBtn.addEventListener('click', clearAll);
  $('#oclear')?.addEventListener('click', () => { clearAll(); input.focus(); });

  input.value = state.q;
  render();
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
