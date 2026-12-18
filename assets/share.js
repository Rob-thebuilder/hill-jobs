// "Share" buttons: a small one on each opening (Openings page), and "Send this page to a friend" on each employer page.
// They use the phone's own share menu, or copy a link where there isn't one. Without this file the
// buttons don't show. Nothing about who a link goes to ever reaches the site.
(() => {
  const root = new URL('..', document.currentScript.src).href;

  const status = document.createElement('p');
  status.className = 'sr-only';
  status.setAttribute('role', 'status');
  document.body.append(status);

  // Each opening gets a link to the Openings page showing just that job, so a friend who opens it
  // after the job closes still lands on every other opening.
  for (const li of document.querySelectorAll('#olist > .op')) {
    const a = li.querySelector('.op-title');
    if (!a) continue;
    const title = a.firstChild.textContent.trim();
    const employer = li.querySelector('.op-meta a')?.textContent.trim() || '';
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn-share btn-share-sm';
    b.textContent = 'Share';
    const more = document.createElement('span');
    more.className = 'sr-only';
    more.textContent = `: ${title}${employer ? ` at ${employer}` : ''}`;
    b.append(more);
    b.dataset.shareJob = li.dataset.employer;
    b.dataset.shareText = `${title}${employer ? ` at ${employer}` : ''}, near Hill AFB`;
    b.dataset.shareUrl = `${root}openings/?${new URLSearchParams({ q: title, employer: li.dataset.employer })}`;
    li.append(b);
  }
  for (const b of document.querySelectorAll('[data-share-page]')) b.hidden = false;

  const said = (b, text) => {
    const label = b.firstChild;
    b.dataset.label ||= label.textContent;
    label.textContent = text;
    status.textContent = text;
    clearTimeout(b.shareTimer);
    b.shareTimer = setTimeout(() => { label.textContent = b.dataset.label; status.textContent = ''; }, 2500);
  };

  document.addEventListener('click', async (e) => {
    const b = e.target.closest?.('.btn-share');
    if (!b) return;
    const text = b.dataset.shareText;
    const url = b.dataset.shareUrl || document.querySelector('link[rel="canonical"]')?.href || location.href;
    let method = 'share';
    try {
      if (navigator.share) await navigator.share({ title: text, text, url });
      else {
        method = 'copy';
        await navigator.clipboard.writeText(`${text}: ${url}`);
        said(b, 'Link copied');
      }
    } catch (err) {
      if (err?.name === 'AbortError') return; // they closed the share menu
      method = 'email';
      location.href = `mailto:?subject=${encodeURIComponent(text)}&body=${encodeURIComponent(url)}`;
    }
    if (typeof gtag === 'function') gtag('event', 'share', { method, content_type: b.dataset.shareJob ? 'job' : 'employer', item_id: b.dataset.shareJob || b.dataset.sharePage });
  });
})();
