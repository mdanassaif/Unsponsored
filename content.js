(() => {
// Never run twice in one page (an update can race with a page that is still loading).
if (globalThis.unsponsoredRunning?.()) return;
const runtime = chrome.runtime;
globalThis.unsponsoredRunning = () => !!runtime?.id;

const DEFAULTS = { enabled: true, paid: true, ads: true };
let settings = { ...DEFAULTS };

// Covers X's older and newer layouts. Quoted posts are nested, so only the outermost one counts.
const POST = 'article, [role="article"]';
const posts = () => [...document.querySelectorAll(POST)].filter((p) => !p.parentElement.closest(POST));
const PAID_LINK = 'a[href*="/paid-partnership"]'; // X's policy link, the same in every language
const PAID = /^paid partnership$/i;
const AD = /^(ad|promoted)(\s+from\s*[^\s]+\.[^\s]+)?$/i; // "Ad", "Promoted", "Ad from example.com"
// Text written by people, where "Ad" is just a word and not X's own label.
const USER_TEXT = '[data-testid="tweetText"], [data-testid="User-Name"], [lang][dir="auto"], [id$="-author"]';

function labelOf(article) {
  if (!settings.enabled) return null;
  const link = article.querySelector(PAID_LINK);
  if (link && settings.paid && !link.closest(USER_TEXT)) return 'paid';
  // Check every tag: X changes which one wraps the label, and may split its text.
  for (const el of article.querySelectorAll('*')) {
    const raw = el.textContent;
    if (!raw || raw.length > 120) continue;
    const text = raw.replace(/[\u200b-\u200f\u2060-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim();
    const kind = PAID.test(text) ? 'paid' : AD.test(text) ? 'ads' : null;
    if (kind && settings[kind] && !el.closest(USER_TEXT)) return kind;
  }
  return null;
}

// ---------- counting: each post once per day, saved on this device only ----------
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
let pending = [];
let timer = null;

function describe(article, kind) {
  const href = article.dataset.href || article.querySelector('a[href*="/status/"]')?.getAttribute('href') || '';
  const [, user, status] = href.match(/([^/]+)\/status\/(\d+)/) || [];
  const name = article.querySelector('[data-testid="User-Name"], [id$="-author"]');
  const handle = name?.textContent.match(/@\w{1,15}/)?.[0] || (user ? `@${user}` : '');
  const id = status || handle + article.textContent.slice(0, 80);
  return { id, kind, handle };
}

function save() {
  timer = null;
  if (!chrome.runtime?.id) return;
  const batch = pending;
  pending = [];
  chrome.storage.local.get({ hidden: 0, days: {}, seen: { day: '', ids: [] } }, ({ hidden, days, seen }) => {
    const today = dayKey(new Date());
    const ids = new Set(seen.day === today ? seen.ids : []);
    const d = days[today] || (days[today] = { paid: 0, ads: 0, by: {} });
    for (const p of batch) {
      if (ids.has(p.id)) continue;
      ids.add(p.id);
      hidden++;
      d[p.kind]++;
      if (p.handle) d.by[p.handle] = (d.by[p.handle] || 0) + 1;
    }
    for (const old of Object.keys(days).sort().slice(0, -7)) delete days[old];
    chrome.storage.local.set({ hidden, days, seen: { day: today, ids: [...ids] } });
  });
}

function count(article, kind) {
  pending.push(describe(article, kind));
  if (!timer) timer = setTimeout(save, 500);
}

function scan() {
  posts().forEach((article) => {
    const cell = article.closest('[data-testid="cellInnerDiv"]') || article;
    const hit = labelOf(article);
    if (hit && cell.dataset.hpHidden !== '1') {
      cell.dataset.hpHidden = '1';
      cell.style.display = 'none';
      count(article, hit);
    } else if (!hit && cell.dataset.hpHidden === '1') {
      cell.dataset.hpHidden = '';
      cell.style.display = '';
    }
  });
}

let queued = false;
let observer;
const schedule = () => {
  if (queued) return;
  if (!chrome.runtime?.id) return observer.disconnect(); // replaced by a newer version
  queued = true;
  requestAnimationFrame(() => { queued = false; scan(); });
};

chrome.storage.local.get(DEFAULTS, (s) => {
  settings = s;
  scan();
  observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
});

// ---------- the card on the right ----------
const PANEL = 'unsponsored-panel';
const closePanel = () => document.getElementById(PANEL)?.remove();

function togglePanel() {
  if (document.getElementById(PANEL)) return closePanel();
  const frame = document.createElement('iframe');
  frame.id = PANEL;
  frame.title = 'Unsponsored';
  frame.src = chrome.runtime.getURL('popup.html#panel');
  frame.style.cssText = 'all:initial;position:fixed;top:8px;right:8px;width:380px;height:min(760px,calc(100vh - 16px));'
    + 'border:1px solid #2f2f35;border-radius:14px;background:#0e0e11;box-shadow:0 12px 40px rgba(0,0,0,.45);z-index:2147483647';
  document.documentElement.append(frame);
  frame.focus();
}

closePanel(); // left over from an older version
document.addEventListener('pointerdown', closePanel, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePanel(); }, true);
chrome.runtime.sendMessage('ready').catch(() => {});

// The popup asks what this tab sees, which also tells it whether the tab needs a refresh.
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg === 'toggle') togglePanel();
  if (msg === 'close') closePanel();
  if (msg === 'status') reply({ posts: posts().length, hidden: document.querySelectorAll('[data-hp-hidden="1"]').length });
});

chrome.storage.onChanged.addListener((changes) => {
  for (const k in DEFAULTS) if (changes[k]) settings[k] = changes[k].newValue;
  if (changes.paid || changes.ads || changes.enabled) scan();
});
})();
