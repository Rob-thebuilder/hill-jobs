/* "Show more" for long lists: employers on job-type and program pages (data-more, 12 at a time)
   and stories on the News page (data-more="6"). A list grows by its page size; a list no more
   than 3 past it shows in full, and without this script everything shows. A link to one card
   (#e-…, #n-…) opens the list down to it. */
(function () {
  'use strict';
  for (const list of document.querySelectorAll('ul[data-more], ol[data-more]')) {
    const PAGE = Number(list.dataset.more) || 12;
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
      if (left > 0) btn.textContent = `Show ${Math.min(PAGE, left)} More (${left} Left)`;
    };
    btn.addEventListener('click', () => {
      const first = items[limit];
      limit += PAGE;
      render();
      if (btn.hidden) first?.querySelector('a, summary')?.focus();
    });
    const target = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
    const at = target ? items.indexOf(target.closest('li')) : -1;
    if (at >= limit) limit = Math.ceil((at + 1) / PAGE) * PAGE;
    render();
  }
})();
