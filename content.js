const DEFAULTS = { enabled: true, paid: true, ads: true, mode: 'hide' };
const STATS0 = { total: 0, paid: 0, ads: 0, seen: 0, days: {}, handles: {}, since: 0 };
let settings = { ...DEFAULTS };

// ---------- stats: collect deltas, flush in batches so storage isn't hammered ----------
let delta = { total: 0, paid: 0, ads: 0, seen: 0, handles: {} };
let flushTimer = null;
const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const alive = () => { try { return !!chrome.runtime?.id; } catch { return false; } };

function flush() {
  flushTimer = null;
  if (!alive()) return;
  const d = delta;
  delta = { total: 0, paid: 0, ads: 0, seen: 0, handles: {} };
  chrome.storage.local.get({ stats: null, hidden: 0 }, ({ stats, hidden }) => {
    // Migrate the v1 counter into the new stats object.
    const s = stats || { ...STATS0, total: hidden, since: Date.now() };
    s.total += d.total; s.paid += d.paid; s.ads += d.ads; s.seen += d.seen;
    if (d.total) {
      const k = dayKey();
      s.days[k] = (s.days[k] || 0) + d.total;
      const keys = Object.keys(s.days).sort();
      while (keys.length > 60) delete s.days[keys.shift()];
    }
    for (const h in d.handles) s.handles[h] = (s.handles[h] || 0) + d.handles[h];
    const hs = Object.entries(s.handles);
    if (hs.length > 80) s.handles = Object.fromEntries(hs.sort((a, b) => b[1] - a[1]).slice(0, 60));
    chrome.storage.local.set({ stats: s });
  });
}
const queueFlush = () => { if (!flushTimer) flushTimer = setTimeout(flush, 1200); };

// ---------- detection ----------
const LABELS = { 'Paid partnership': 'paid', 'Ad': 'ad', 'Promoted': 'ad' };

function labelOf(article) {
  // Look at every bit of text in the post, whatever tag X wraps it in,
  // but never inside the post body so a tweet that just says "Ad" is safe.
  const w = document.createTreeWalker(article, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    const kind = LABELS[n.nodeValue.replace(/\s+/g, ' ').trim()];
    if (kind && !n.parentElement?.closest('[data-testid="tweetText"]')) return kind;
  }
  // Fallback: label split across several text nodes in one small element.
  for (const el of article.querySelectorAll('span, a, div')) {
    if (el.closest('[data-testid="tweetText"]') || el.textContent.length > 24) continue;
    const kind = LABELS[el.textContent.replace(/\s+/g, ' ').trim()];
    if (kind) return kind;
  }
  return null;
}

function handleOf(article) {
  for (const el of article.querySelectorAll('[data-testid="User-Name"] span')) {
    const t = el.textContent.trim();
    if (t.startsWith('@') && !el.childElementCount) return t;
  }
  return null;
}

const wants = (kind) => settings.enabled && (kind === 'paid' ? settings.paid : settings.ads);

// ---------- fold mode pill ----------
const CLOUD = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M7.5 19a4.5 4.5 0 0 1-.6-8.96A5.5 5.5 0 0 1 17.6 9.2 4.9 4.9 0 0 1 17 19H7.5Z"/></svg>';

function injectStyle() {
  if (document.getElementById('uns-style')) return;
  const st = document.createElement('style');
  st.id = 'uns-style';
  st.textContent = `
  .uns-pill{display:flex;align-items:center;gap:8px;margin:6px 16px;padding:6px 0;color:rgb(113,118,123);font:13px/1.3 -apple-system,system-ui,sans-serif}
  .uns-pill .uns-ic{display:none}
  .uns-pill .uns-t{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .uns-pill b{font-weight:600}
  .uns-pill button{all:unset;cursor:pointer;font-weight:600;color:rgb(29,155,240)}
  .uns-pill button:hover{text-decoration:underline}`;
  document.head.appendChild(st);
}

function pillFor(cell, article, kind, handle) {
  const p = document.createElement('div');
  p.className = 'uns-pill';
  const what = kind === 'paid' ? 'Paid partnership' : 'Ad';
  p.innerHTML = `<span class="uns-ic">${CLOUD}</span><span class="uns-t">${what}${handle ? ' from <b></b>' : ''} hidden</span><button type="button">Show</button>`;
  if (handle) p.querySelector('b').textContent = handle;
  p.querySelector('button').onclick = (e) => {
    e.stopPropagation();
    article.dataset.unsPeek = '1';
    restore(cell);
  };
  return p;
}

// ---------- apply / restore ----------
function restore(cell) {
  cell.dataset.unsHidden = '';
  cell.style.display = '';
  const a = cell.querySelector('article[data-testid="tweet"]');
  if (a) a.style.display = '';
  cell.querySelector(':scope .uns-pill')?.remove();
}

function hide(cell, article, kind, handle) {
  cell.dataset.unsHidden = settings.mode;
  if (settings.mode === 'fold') {
    cell.style.display = '';
    article.style.display = 'none';
    if (!cell.querySelector('.uns-pill')) article.parentNode.insertBefore(pillFor(cell, article, kind, handle), article);
  } else {
    cell.querySelector('.uns-pill')?.remove();
    article.style.display = '';
    cell.style.display = 'none';
  }
}

function scan() {
  document.querySelectorAll('article[data-testid="tweet"]').forEach((article) => {
    const cell = article.closest('[data-testid="cellInnerDiv"]') || article;
    // X recycles cells, so key the bookkeeping on the article node itself.
    if (!article.dataset.unsSeen) {
      article.dataset.unsSeen = '1';
      delta.seen++;
      queueFlush();
    }
    // The Ad / Paid partnership label often renders after the post itself,
    // so keep checking until one shows up.
    if (!article.dataset.unsKind) {
      const kind = labelOf(article);
      if (kind) {
        article.dataset.unsKind = kind;
        const h = handleOf(article);
        article.dataset.unsHandle = h || '';
        if (wants(kind)) {
          delta.total++; delta[kind === 'paid' ? 'paid' : 'ads']++;
          if (h) delta.handles[h] = (delta.handles[h] || 0) + 1;
          queueFlush();
        }
      }
    }
    const kind = article.dataset.unsKind;
    const should = kind && wants(kind) && article.dataset.unsPeek !== '1';
    if (should && cell.dataset.unsHidden !== settings.mode) hide(cell, article, kind, article.dataset.unsHandle);
    else if (!should && cell.dataset.unsHidden) restore(cell);
  });
}

let queued = false;
const schedule = () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; scan(); });
};

chrome.storage.local.get(DEFAULTS, (s) => {
  settings = s;
  injectStyle();
  scan();
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
});

chrome.storage.onChanged.addListener((changes) => {
  let touched = false;
  for (const k in DEFAULTS) if (changes[k]) { settings[k] = changes[k].newValue; touched = true; }
  if (touched) scan();
});

window.addEventListener('pagehide', () => { if (flushTimer) { clearTimeout(flushTimer); flush(); } });
