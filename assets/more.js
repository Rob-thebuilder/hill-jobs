/* "Show more" for long employer lists on job-type and program pages (ul[data-more]).
   The list starts with 12 and grows 12 at a time. Short lists (15 or fewer) show in full,
   and without this script every employer shows. A link to one card (#e-…) opens the list to it. */
(function () {
  'use strict';
  const PAGE = 12;
  for (const list of document.querySelectorAll('ul[data-more]')) {
    const items = [...list.children];
    if (items.length <= PAGE + 3) continue;
    let limit = PAGE;
    const row = document.createElement('p');
    row.className = 'show-more-row';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-more';
    row.append(btn);
    list.after(row);
    const render = () => {
      items.forEach((li, i) => li.classList.toggle('paged-out', i >= limit));
      const left = items.length - limit;
      btn.hidden = left <= 0;
      if (left > 0) btn.textContent = `Show ${Math.min(PAGE, left)} more (${left} left)`;
    };
    btn.addEventListener('click', () => {
      const first = items[limit];
      limit += PAGE;
      render();
      if (btn.hidden) first?.querySelector('a')?.focus();
    });
    const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    const at = target ? items.indexOf(target.closest('li')) : -1;
    if (at >= limit) limit = Math.ceil((at + 1) / PAGE) * PAGE;
    render();
  }
})();
