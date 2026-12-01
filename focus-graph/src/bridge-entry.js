import { invoke, router } from '@forge/bridge';

// Custom UI runs in a sandboxed iframe: external links go through the Forge router.
window.FG_OPEN = (url) => router.open(url);
document.addEventListener('click', (ev) => {
  const a = ev.target.closest && ev.target.closest('a[target="_blank"]');
  if (!a) return;
  ev.preventDefault();
  router.open(a.href);
}, true);

// Read this site's Focus first, then start the page. A failed read falls back to the sample data.
const start = () => { const s = document.createElement('script'); s.src = './app.js'; document.body.appendChild(s); };
const t0 = Date.now();
invoke('getGraph')
  .then((r) => { window.FG_LIVE = r && r.ok && r.areas && r.areas.length ? r : null; window.FG_RESULT = r; })
  .catch((e) => { window.FG_RESULT = { ok: false, reason: 'invoke-failed', message: String(e && e.message || e) }; })
  .finally(() => { window.FG_RESULT && (window.FG_RESULT.ms = Date.now() - t0); console.log('[focus-graph] live read', window.FG_RESULT); start(); });
