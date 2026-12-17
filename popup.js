const DEFAULTS = { enabled: true, paid: true, ads: true, hidden: 0, days: {} };
const PANEL = location.hash === '#panel'; // shown as the card on X, with more room than the popup
const $ = (id) => document.getElementById(id);
const el = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text });
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function fmtSaved(n) {
  const s = n * 6; // ~6s of scrolling/reading per sponsored post
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  return `${(s / 3600).toFixed(1)} hr`;
}

function lastWeek(days) {
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - 6 + i);
    const d = days[dayKey(date)] || { paid: 0, ads: 0, by: {} };
    return { ...d, total: d.paid + d.ads, date };
  });
}

// Ask the current tab whether the extension is really running there.
async function showStatus(enabled) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const r = tab && await chrome.tabs.sendMessage(tab.id, 'status').catch(() => null);
  $('pop').classList.toggle('idle', !r);
  const onX = !!tab?.url; // Chrome only shares the address of X tabs with us
  $('refresh').hidden = !!r || !enabled || !onX;
  $('refresh').onclick = () => { chrome.tabs.reload(tab.id); window.close(); };
  $('status').textContent = !enabled ? 'Paused'
    : r ? `This tab: ${r.posts} posts loaded, ${r.hidden} hidden`
    : onX ? 'Not running in this tab' : 'Open x.com to see it work';
}

function render(s) {
  const week = lastWeek(s.days);
  const sum = (k) => week.reduce((n, d) => n + d[k], 0);
  const max = Math.max(1, ...week.map((d) => d.total));

  $('pop').classList.toggle('off', !s.enabled);
  showStatus(s.enabled);
  $('hidden').textContent = s.hidden.toLocaleString();
  $('saved').textContent = fmtSaved(s.hidden);
  $('today').textContent = week[6].total.toLocaleString();
  $('week').textContent = sum('total').toLocaleString();
  $('paidN').textContent = `${sum('paid').toLocaleString()} in 7 days`;
  $('adsN').textContent = `${sum('ads').toLocaleString()} in 7 days`;

  $('bars').replaceChildren(...week.map((d) => {
    const col = el('div');
    const bar = el('i');
    bar.style.height = `${d.total ? Math.max(4, (d.total / max) * (PANEL ? 84 : 34)) : 2}px`;
    col.title = `${d.date.toLocaleDateString(undefined, { weekday: 'long' })}: ${d.total} hidden`;
    col.append(bar, el('span', d.date.toLocaleDateString(undefined, { weekday: 'narrow' })));
    return col;
  }));

  const by = {};
  for (const d of week) for (const h in d.by) by[h] = (by[h] || 0) + d.by[h];
  const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, PANEL ? 7 : 3);
  $('top').hidden = !top.length;
  $('accounts').replaceChildren(...top.map(([h, n]) => {
    const row = el('div');
    row.append(el('span', h), el('b', n.toLocaleString()));
    return row;
  }));
}

if (PANEL) {
  document.documentElement.classList.add('panel');
  document.addEventListener('keydown', async (e) => {
    if (e.key !== 'Escape') return;
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) chrome.tabs.sendMessage(tab.id, 'close').catch(() => {});
  });
}

$('version').textContent = `v${chrome.runtime.getManifest().version}`;

chrome.storage.local.get(DEFAULTS, (s) => {
  for (const k of ['enabled', 'paid', 'ads']) {
    $(k).checked = s[k];
    $(k).onchange = () => { s[k] = $(k).checked; chrome.storage.local.set({ [k]: s[k] }); render(s); };
  }
  render(s);
  chrome.storage.onChanged.addListener((c) => {
    for (const k in DEFAULTS) if (c[k]) s[k] = c[k].newValue ?? DEFAULTS[k];
    render(s);
  });
});
