/* Dropdowns and one-line bars built on <details> (hero "Start here" and "Browse", the filter
   menus, each employer card's "More", the events/news/"More ways" bars, the contact form).
   They open and close without this script; it adds the extras:
   - only one dropdown menu open at a time; Escape or a click outside closes it;
   - a link to something inside a closed one (#more-ways, #contact-form, a How hiring works
     section like #scams) opens it first. */
(function () {
  'use strict';
  const MENUS = 'details.menu, details.card-more';
  const all = () => [...document.querySelectorAll(MENUS)];
  const closeMenus = (except) => all().forEach((m) => { if (m !== except) m.open = false; });

  document.addEventListener('toggle', (e) => {
    const m = e.target;
    if (m.matches?.(MENUS) && m.open) closeMenus(m);
  }, true);
  document.addEventListener('click', (e) => { if (!e.target.closest(MENUS)) closeMenus(); });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = all().find((m) => m.open);
    if (!open) return;
    open.open = false;
    open.querySelector('summary').focus();
  });

  // Open every closed <details> around the element a #link points to.
  function reveal(id, scroll) {
    const el = id && document.getElementById(decodeURIComponent(id));
    if (!el) return;
    let opened = false;
    for (let d = el.parentElement?.closest('details'); d; d = d.parentElement?.closest('details')) {
      if (!d.open) { d.open = true; opened = true; }
    }
    // A link to a section (or its heading) on How hiring works opens that section's bar.
    const own = el.matches('details') ? el : el.querySelector(':scope > details');
    if (own && !own.open) { own.open = true; opened = true; }
    if (opened && scroll) el.scrollIntoView();
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href*="#"]');
    if (!a) return;
    const url = new URL(a.href, location.href);
    if (url.pathname === location.pathname && url.hash) reveal(url.hash.slice(1));
  }, true);
  window.addEventListener('hashchange', () => reveal(location.hash.slice(1), true));
  reveal(location.hash.slice(1), true);
})();
