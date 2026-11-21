const DEFAULTS = { enabled: true, paid: true, ads: true, hidden: 0 };
let settings = { ...DEFAULTS };
let sessionHidden = 0;

const PAID = new Set(['Paid partnership']);
const ADS = new Set(['Ad', 'Promoted']);

function labelOf(article) {
  if (!settings.enabled) return null;
  // Labels render as their own small span; match exact text so tweet bodies never trigger it.
  for (const el of article.querySelectorAll('span, div[dir]')) {
    if (el.childElementCount) continue;
    const t = el.textContent.trim();
    if (settings.paid && PAID.has(t)) return 'paid';
    if (settings.ads && ADS.has(t)) return 'ad';
  }
  return null;
}

function scan() {
  document.querySelectorAll('article[data-testid="tweet"]').forEach((article) => {
    const cell = article.closest('[data-testid="cellInnerDiv"]') || article;
    const hit = labelOf(article);
    if (hit && cell.dataset.hpHidden !== '1') {
      cell.dataset.hpHidden = '1';
      cell.style.display = 'none';
      sessionHidden++;
      chrome.storage.local.set({ hidden: (settings.hidden = settings.hidden + 1) });
    } else if (!hit && cell.dataset.hpHidden === '1') {
      cell.dataset.hpHidden = '';
      cell.style.display = '';
    }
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
  scan();
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
});

chrome.storage.onChanged.addListener((changes) => {
  for (const k in changes) settings[k] = changes[k].newValue;
  if (changes.paid || changes.ads || changes.enabled) scan();
});
