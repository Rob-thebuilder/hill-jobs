// Creates the weekly email as a DRAFT post in beehiiv. Node built-ins only.
// Needs beehiiv's Create post API, which is on the Pro and Enterprise plans only.
// Never publishes or schedules: status is always "draft", so a person approves and schedules it in beehiiv.
// The API key is only ever sent in the Authorization header; it never appears in returned errors.

const API = 'https://api.beehiiv.com/v2';
const PUB_ID = /^pub_[0-9a-fA-F-]{8,64}$/;
const POST_ID = /^post_([0-9a-fA-F-]{8,64})$/;
const TIMEOUT_MS = 30_000;
const MAX_RETRY_WAIT_S = 30;

/** Both GitHub secrets present and the publication id well formed. */
export function beehiivConfigured(env = process.env) {
  return typeof env.BEEHIIV_API_KEY === 'string' && env.BEEHIIV_API_KEY.trim().length >= 16
    && typeof env.BEEHIIV_PUBLICATION_ID === 'string' && PUB_ID.test(env.BEEHIIV_PUBLICATION_ID.trim());
}

/** The beehiiv editor link for a post id like post_<uuid> (the app's URLs use the bare uuid). */
export function editUrl(postId) {
  const m = POST_ID.exec(String(postId || ''));
  return m ? `https://app.beehiiv.com/posts/${m[1]}/edit` : 'https://app.beehiiv.com/posts';
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function explain(status) {
  if (status === 401) return 'beehiiv rejected the API key (401). Check the BEEHIIV_API_KEY secret.';
  if (status === 403) return 'beehiiv refused (403). Creating posts by API needs the Pro or Enterprise plan, and a key with post access.';
  if (status === 404) return 'beehiiv could not find the publication (404). Check the BEEHIIV_PUBLICATION_ID secret.';
  if (status === 422 || status === 400) return `beehiiv rejected the post content (${status}).`;
  if (status === 429) return 'beehiiv rate limit (429) after one retry.';
  return `beehiiv returned an error (${status}).`;
}

/**
 * Creates a draft post. Returns { ok: true, id, editUrl, previewUrl } or { ok: false, error }.
 * One retry on 429 and 5xx, honoring Retry-After up to 30 s. Never throws.
 */
export async function createDraftPost({ title, subtitle, subject, previewText, html }, { env = process.env, fetchImpl = fetch } = {}) {
  if (!beehiivConfigured(env)) return { ok: false, error: 'beehiiv API key or publication id is not set.' };
  const pub = env.BEEHIIV_PUBLICATION_ID.trim();
  const body = JSON.stringify({
    title,
    subtitle,
    body_content: html,
    status: 'draft',
    email_settings: { email_subject_line: subject, email_preview_text: previewText },
    content_tags: ['weekly'],
  });
  for (let attempt = 1; attempt <= 2; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let res;
    try {
      res = await fetchImpl(`${API}/publications/${encodeURIComponent(pub)}/posts`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.BEEHIIV_API_KEY.trim()}`, 'Content-Type': 'application/json', Accept: 'application/json' },
        body,
        signal: ctrl.signal,
        redirect: 'error',
      });
    } catch (e) {
      clearTimeout(timer);
      if (attempt === 2) return { ok: false, error: e?.name === 'AbortError' ? 'beehiiv did not answer within 30 seconds.' : 'Could not reach beehiiv.' };
      await sleep(2000);
      continue;
    }
    clearTimeout(timer);
    if (res.status === 201 || res.status === 200) {
      let data = {};
      try {
        data = (await res.json())?.data || {};
      } catch {
        /* fall through with no id */
      }
      const id = POST_ID.test(String(data.id || '')) ? data.id : null;
      const preview = typeof data.preview_url === 'string' && data.preview_url.startsWith('https://') ? data.preview_url : null;
      return { ok: true, id, editUrl: editUrl(id), previewUrl: preview };
    }
    if (attempt === 1 && (res.status === 429 || res.status >= 500)) {
      const header = res.headers?.get?.('retry-after');
      const ra = header == null || header === '' ? NaN : Number(header);
      const wait = Number.isFinite(ra) && ra >= 0 ? Math.min(ra, MAX_RETRY_WAIT_S) : 5;
      await sleep(wait * 1000);
      continue;
    }
    return { ok: false, error: explain(res.status) };
  }
  return { ok: false, error: 'beehiiv draft was not created.' };
}
