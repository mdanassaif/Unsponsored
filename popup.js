const DEFAULTS = { enabled: true, paid: true, ads: true, mode: 'hide', stats: null, hidden: 0 };
const $ = (id) => document.getElementById(id);
let state = {};

const dayKey = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function fmtSaved(n) {
  const s = n * 6; // ~6s of reading/scrolling per sponsored post
  if (s < 60) return `${s}s saved`;
  if (s < 3600) return `${Math.round(s / 60)} min saved`;
  return `${(s / 3600).toFixed(1)} hr saved`;
}

function stats() {
  return state.stats || { total: state.hidden || 0, paid: 0, ads: 0, seen: 0, days: {}, handles: {} };
}

function render() {
  const s = stats();
  $('pop').classList.toggle('off', !state.enabled);
  $('total').textContent = s.total.toLocaleString();
  $('mood').textContent = state.enabled ? 'ads hidden' : 'paused';
  $('saved').textContent = fmtSaved(s.total);

  const now = new Date();
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now); d.setDate(now.getDate() - i);
    days.push(s.days[dayKey(d)] || 0);
  }
  $('today').textContent = days[6].toLocaleString();
  $('week').textContent = days.reduce((a, b) => a + b, 0).toLocaleString();

  // Only posts counted since v2 have a matching "seen" count.
  const tracked = s.paid + s.ads;
  const seen = Math.max(s.seen, tracked);
  $('purity').textContent = seen >= 20 ? `${Math.round((1 - tracked / seen) * 100)}%` : '—';

  const max = Math.max(5, ...days);
  $('bars').innerHTML = days
    .map((n, i) => `<i class="${i === 6 ? 'today' : ''}" title="${n}" style="height:${Math.max(8, (n / max) * 100)}%"></i>`)
    .join('');

  const top = Object.entries(s.handles).sort((a, b) => b[1] - a[1]).slice(0, 3);
  $('topWrap').hidden = !top.length;
  $('top').innerHTML = '';
  for (const [h, n] of top) {
    const li = document.createElement('li');
    li.append(h);
    const c = document.createElement('span');
    c.textContent = n;
    li.append(c);
    $('top').append(li);
  }

  $('enabled').checked = state.enabled;
  $('paid').checked = state.paid;
  $('ads').checked = state.ads;
  $('fold').checked = state.mode === 'fold';
}

for (const k of ['enabled', 'paid', 'ads']) {
  $(k).onchange = () => { state[k] = $(k).checked; chrome.storage.local.set({ [k]: state[k] }); render(); };
}
$('fold').onchange = () => {
  state.mode = $('fold').checked ? 'fold' : 'hide';
  chrome.storage.local.set({ mode: state.mode });
};

// Two-click reset instead of a dialog.
$('reset').onclick = () => {
  const b = $('reset');
  if (!b.classList.contains('warn')) {
    b.classList.add('warn'); b.textContent = 'Click again to reset';
    setTimeout(() => { b.classList.remove('warn'); b.textContent = 'Reset stats'; }, 3000);
    return;
  }
  state.stats = { total: 0, paid: 0, ads: 0, seen: 0, days: {}, handles: {}, since: Date.now() };
  chrome.storage.local.set({ stats: state.stats, hidden: 0 });
  b.classList.remove('warn'); b.textContent = 'Reset stats';
  render();
};
$('ver').textContent = `v${chrome.runtime.getManifest().version}`;

chrome.storage.local.get(DEFAULTS, (s) => { state = s; render(); });
chrome.storage.onChanged.addListener((c) => { for (const k in c) state[k] = c[k].newValue; render(); });
