const DEFAULTS = { enabled: true, paid: true, ads: true, hidden: 0 };
const $ = (id) => document.getElementById(id);

function fmtSaved(n) {
  const s = n * 6; // ~6s of scrolling/reading per sponsored post
  if (s < 60) return `${s}s saved`;
  if (s < 3600) return `${Math.round(s / 60)} min saved`;
  return `${(s / 3600).toFixed(1)} hr saved`;
}

function render(s) {
  $('hidden').textContent = s.hidden.toLocaleString();
  $('saved').textContent = fmtSaved(s.hidden);
  $('pop').classList.toggle('off', !s.enabled);
  $('status').textContent = s.enabled ? 'Active on x.com' : 'Paused';
}

chrome.storage.local.get(DEFAULTS, (s) => {
  for (const k of ['enabled', 'paid', 'ads']) {
    $(k).checked = s[k];
    $(k).onchange = () => { s[k] = $(k).checked; chrome.storage.local.set({ [k]: s[k] }); render(s); };
  }
  render(s);
});

chrome.storage.onChanged.addListener((c) => {
  if (c.hidden) { $('hidden').textContent = c.hidden.newValue.toLocaleString(); $('saved').textContent = fmtSaved(c.hidden.newValue); }
});
