// Openings page: filter box, job-type and pay menus, "New this week", "Clearance in title", Federal/Contractors and ?employer=.
// Without this file every opening still shows, newest first.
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
  if (!list || !input || !typeSel || !countEl) return;

  const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const rows = [...list.children].map((li) => ({
    li,
    words: ` ${li.dataset.text} `,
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

  const fromUrl = () => {
    const p = new URLSearchParams(location.search);
    const kind = p.get('kind');
    return {
      q: p.get('q') || '',
      type: TYPES.has(p.get('type')) ? p.get('type') : '',
      pay: PAYS.has(p.get('pay')) ? p.get('pay') : '',
      fresh: p.get('new') === '1',
      cleared: p.get('clearance') === '1',
      kind: kind === 'federal' || kind === 'contractor' ? kind : '',
      employer: EMPLOYERS.has(p.get('employer')) ? p.get('employer') : '',
    };
  };
  let state = fromUrl();

  const toUrl = () => {
    const p = new URLSearchParams();
    if (state.q.trim()) p.set('q', state.q.trim());
    if (state.type) p.set('type', state.type);
    if (state.pay) p.set('pay', state.pay);
    if (state.fresh) p.set('new', '1');
    if (state.cleared) p.set('clearance', '1');
    if (state.kind) p.set('kind', state.kind);
    if (state.employer) p.set('employer', state.employer);
    const qs = p.toString();
    return location.pathname + (qs ? `?${qs}` : '');
  };

  // Every word must match the start of a word in the title or employer name ("mech" finds "mechanic").
  const matchesText = (r, words) => words.every((w) => r.words.includes(` ${w}`));

  const render = () => {
    const words = norm(state.q).split(' ').filter(Boolean);
    let shown = 0;
    let unlisted = 0; // match the other filters, but list no pay
    for (const r of rows) {
      const ok = (!words.length || matchesText(r, words))
        && (!state.type || r.types.includes(state.type))
        && (!state.fresh || r.fresh)
        && (!state.cleared || r.cleared)
        && (!state.kind || r.kind === state.kind)
        && (!state.employer || r.employer === state.employer);
      const paid = !state.pay || r.pay >= Number(state.pay);
      if (ok && state.pay && !r.pay) unlisted++;
      r.li.hidden = !(ok && paid);
      if (ok && paid) shown++;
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
    state = { q: '', type: '', pay: '', fresh: false, cleared: false, kind: '', employer: '' };
    input.value = '';
    render();
  };
  resetBtn.addEventListener('click', clearAll);
  $('#oclear')?.addEventListener('click', () => { clearAll(); input.focus(); });

  input.value = state.q;
  render();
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
