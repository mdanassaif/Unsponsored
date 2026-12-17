// Chrome only runs content scripts in pages opened after an install or update.
// Start it in X tabs that are already open, so nobody has to refresh.
chrome.runtime.onInstalled.addListener(async () => {
  const tabs = await chrome.tabs.query({ url: ['https://x.com/*', 'https://twitter.com/*'] });
  for (const tab of tabs) {
    chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] }).catch(() => {});
  }
});

// On X the icon opens a card on the right of the page. Anywhere else it opens the normal popup.
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg === 'ready' && sender.tab) chrome.action.setPopup({ tabId: sender.tab.id, popup: '' });
});
chrome.action.onClicked.addListener((tab) => {
  chrome.tabs.sendMessage(tab.id, 'toggle').catch(() => {});
});
