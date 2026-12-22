/* Work At Hill: the Openings filters, shared by the Openings page, the Saved page (window.WorkAtHillMatch)
   and the Node tests (module.exports). One set of rules, so a saved search finds exactly what the
   Openings page shows for the same link.
   The filter box uses the home page's search rules (search.js): short words match whole words only
   ("it" isn't "item", "A&P" is one word), endings ("mechanics", "internship"), "F35" = "F-35",
   synonyms ("child care" finds "child and youth") and typo fixes. A page turns this on with
   useSearch(rows, synonyms); without search.js it falls back to plain word starts. */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const api = factory(isNode ? require('./search.js') : root.WorkAtHillSearch);
  if (isNode) module.exports = api;
  else root.WorkAtHillMatch = api;
})(typeof self !== 'undefined' ? self : this, (Search) => {
  // The filters a link can carry, in the order they're written into it.
  const KEYS = ['q', 'type', 'pay', 'new', 'clearance', 'kind', 'employer'];

  /** Lowercase letters and digits only, accents dropped: the words the filter box compares. */
  const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  const empty = () => ({ q: '', type: '', pay: '', fresh: false, cleared: false, kind: '', employer: '' });

  /**
   * Filters from a link's query string. `ok` lists the values this page knows
   * ({ types, pays, employers }: Sets); a value it doesn't know is ignored. Leave `ok` out to keep them all.
   */
  function parse(search, ok = null) {
    const p = new URLSearchParams(search);
    const keep = (v, set) => (v && (!set || set.has(v)) ? v : '');
    const kind = p.get('kind');
    return {
      q: (p.get('q') || '').slice(0, 100),
      type: keep(p.get('type'), ok?.types),
      pay: keep(p.get('pay'), ok?.pays),
      fresh: p.get('new') === '1',
      cleared: p.get('clearance') === '1',
      kind: kind === 'federal' || kind === 'contractor' ? kind : '',
      employer: keep(p.get('employer'), ok?.employers),
    };
  }

  /** The query string for these filters ("" for none), always in the same order so two links compare equal. */
  function toQuery(state) {
    const p = new URLSearchParams();
    if (state.q && state.q.trim()) p.set('q', state.q.trim());
    if (state.type) p.set('type', state.type);
    if (state.pay) p.set('pay', state.pay);
    if (state.fresh) p.set('new', '1');
    if (state.cleared) p.set('clearance', '1');
    if (state.kind) p.set('kind', state.kind);
    if (state.employer) p.set('employer', state.employer);
    return p.toString();
  }

  /**
   * Whether one opening fits the filters. row: { text (its norm()ed title and employer), types: [ids],
   * kind, employer, fresh, cleared, pay (top of the posted range a year; 0 = none listed) }.
   * The filter box follows the home page's search rules once useSearch() has run for these rows
   * (otherwise each word must start a word in the title or employer: "mech" finds "mechanic").
   * Returns 'yes', 'no', or 'nopay' (fits everything but the pay filter, and lists no pay).
   */
  // Each row list given to useSearch() gets one search index; rows point to it.
  const searcherOf = new WeakMap();

  /**
   * Turns on the home page's search rules for these rows (each { text, ... }). synonyms: { groups }.
   * Returns the searcher (or null without search.js). Call again with new rows to replace it.
   */
  function useSearch(rows, synonyms) {
    if (!Search || !rows) return null;
    const ids = new Map(rows.map((r, i) => [r, String(i)]));
    const index = Search.createIndex(rows.map((r, i) => ({ id: String(i), name: '', description: '', roles: [], titles: [r.text], categories: [] })), { groups: (synonyms && synonyms.groups) || [] });
    let lastQ = null;
    let last = null;
    const run = (q) => {
      if (q !== lastQ) {
        const out = Search.search(index, q);
        lastQ = q;
        last = { ids: new Set(Object.keys(out.results)), corrected: out.corrected || '' };
      }
      return last;
    };
    const s = { has: (row, q) => run(q).ids.has(ids.get(row)), corrected: (q) => (q.trim() ? run(q).corrected : '') };
    for (const r of rows) searcherOf.set(r, s);
    return s;
  }

  /** Whether the filter box's words fit one row. */
  function textFits(row, q) {
    if (!norm(q)) return true;
    const s = searcherOf.get(row);
    if (s) return s.has(row, q);
    const words = ` ${row.text} `;
    return norm(q).split(' ').filter(Boolean).every((w) => words.includes(` ${w}`));
  }

  function check(row, state) {
    const ok = textFits(row, state.q)
      && (!state.type || row.types.includes(state.type))
      && (!state.fresh || row.fresh)
      && (!state.cleared || row.cleared)
      && (!state.kind || row.kind === state.kind)
      && (!state.employer || row.employer === state.employer);
    if (!ok) return 'no';
    if (!state.pay || row.pay >= Number(state.pay)) return 'yes';
    return row.pay ? 'no' : 'nopay';
  }

  const matches = (row, state) => check(row, state) === 'yes';

  return { KEYS, norm, empty, parse, toQuery, check, matches, useSearch };
});
