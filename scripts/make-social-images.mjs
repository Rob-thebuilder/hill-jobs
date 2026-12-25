// Renders the Instagram images in social/posts.json to assets/social/<id>.jpg (1080×1350, 4:5)
// plus the profile picture assets/social/profile.jpg (1080×1080), using headless Chrome.
// Instagram's publishing API takes JPEG only. Run after adding or editing a post's card:
//   node scripts/make-social-images.mjs            (all images)
//   node scripts/make-social-images.mjs <id> [<id>...]  (just those posts, no profile picture)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { launchChrome } from './lib/chrome.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets/social');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function cardHtml(card, logoSvg) {
  const logo = `data:image/svg+xml;base64,${Buffer.from(logoSvg).toString('base64')}`;
  const titleSize = card.title.length > 48 ? 80 : card.title.length > 34 ? 92 : card.title.length > 22 ? 104 : 120;
  const lineSize = card.lines.some((l) => l.length > 56) ? 38 : card.lines.some((l) => l.length > 40) ? 42 : 48;
  const gap = card.lines.length > 6 ? 20 : 30;
  const numbered = card.lines.every((l) => /^\d+\. /.test(l));
  return `<!doctype html><meta charset="utf-8"><style>
  *{box-sizing:border-box}html,body{margin:0}
  body{width:1080px;height:1350px;background:#0b1f3a;color:#fff;
    font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;
    display:flex;flex-direction:column;padding:96px 88px 80px;position:relative;overflow:hidden}
  body::before{content:"";position:absolute;right:-220px;top:-220px;width:640px;height:640px;border-radius:50%;
    background:radial-gradient(circle,#12305a 0%,rgba(18,48,90,0) 70%)}
  .streak{position:absolute;right:70px;top:110px;display:flex;flex-direction:column;gap:22px;transform:rotate(-45deg);opacity:.55}
  .streak i{display:block;height:8px;border-radius:4px;background:#ffb81c}
  .kicker{align-self:flex-start;background:#ffb81c;color:#0b1f3a;font-weight:800;font-size:34px;
    letter-spacing:.06em;text-transform:uppercase;padding:14px 26px;border-radius:10px;position:relative}
  h1{font-size:${titleSize}px;line-height:1.04;font-weight:850;margin:56px 0 0;letter-spacing:-.02em;position:relative}
  ul{list-style:none;margin:${card.lines.length > 6 ? 48 : 64}px 0 0;padding:0;display:flex;flex-direction:column;gap:${gap}px;position:relative}
  li{font-size:${lineSize}px;line-height:1.25;color:#e8edf5;padding-left:52px;position:relative}
  li::before{content:"";position:absolute;left:0;top:.42em;width:24px;height:24px;border-radius:6px;background:#ffb81c}
  ${numbered ? 'li{padding-left:0}li::before{display:none}li b{color:#ffb81c;margin-right:14px}' : ''}
  footer{margin-top:auto;display:flex;align-items:center;gap:24px;border-top:3px solid #12305a;padding-top:40px}
  footer img{width:84px;height:84px}
  footer b{font-size:44px;font-weight:800}footer span{display:block;font-size:30px;color:#aab6c8;margin-top:4px}
  </style>
  <div class="streak"><i style="width:120px"></i><i style="width:80px;margin-left:30px"></i><i style="width:60px;margin-left:10px"></i></div>
  <div class="kicker">${esc(card.kicker)}</div>
  <h1>${esc(card.title)}</h1>
  <ul>${card.lines.map((l) => (numbered ? `<li>${esc(l).replace(/^(\d+)\. /, '<b>$1</b>')}</li>` : `<li>${esc(l)}</li>`)).join('')}</ul>
  <footer><img src="${logo}" alt=""><div><b>workathill.com</b><span>Free for job seekers · New jobs every Tuesday</span></div></footer>`;
}

async function shoot(chrome, html, width, height, file) {
  const { targetId } = await chrome.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await chrome.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => chrome.send(m, p, sessionId);
  await s('Page.enable');
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const loaded = chrome.waitFor(sessionId, 'Page.loadEventFired');
  await s('Page.navigate', { url: `data:text/html;base64,${Buffer.from(html).toString('base64')}` });
  await loaded;
  const { data } = await s('Page.captureScreenshot', { format: 'jpeg', quality: 90, clip: { x: 0, y: 0, width, height, scale: 1 } });
  await writeFile(file, Buffer.from(data, 'base64'));
  await chrome.send('Target.closeTarget', { targetId });
  console.log(`✓ ${path.relative(ROOT, file)} (${width}×${height})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const only = process.argv.slice(2);
  const { posts } = JSON.parse(await readFile(path.join(ROOT, 'social/posts.json'), 'utf8'));
  const logoSvg = await readFile(path.join(ROOT, 'assets/favicon.svg'), 'utf8');
  await mkdir(OUT, { recursive: true });
  const chrome = await launchChrome();
  try {
    for (const p of posts) {
      if (only.length && !only.includes(p.id)) continue;
      await shoot(chrome, cardHtml(p.card, logoSvg), 1080, 1350, path.join(OUT, `${p.id}.jpg`));
    }
    const missing = only.filter((id) => !posts.some((p) => p.id === id));
    if (missing.length) throw new Error(`Not in social/posts.json: ${missing.join(', ')}`);
    if (!only.length) {
      // Profile picture: the logo full-bleed (Instagram crops it to a circle).
      const svg = logoSvg.replace(' rx="14"', '');
      const html = `<!doctype html><style>html,body{margin:0;background:#0b1f3a}img{display:block;width:1080px;height:1080px}</style><img src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">`;
      await shoot(chrome, html, 1080, 1080, path.join(OUT, 'profile.jpg'));
    }
  } finally {
    await chrome.close();
  }
}
