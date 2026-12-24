const STORAGE_KEY_TAB_MAP = 'jsc_companion_tab_by_window';

function configureSidePanel() {
  if (!chrome.sidePanel) return;
  if (typeof chrome.sidePanel.setPanelBehavior === 'function') {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
  if (typeof chrome.sidePanel.setOptions === 'function') {
    chrome.sidePanel.setOptions({ path: 'sidepanel.html', enabled: true }).catch(() => {});
  }
}

// Configure on load, install/update, and browser startup
configureSidePanel();
chrome.runtime.onInstalled.addListener(configureSidePanel);
chrome.runtime.onStartup.addListener(configureSidePanel);

function isValidHttpUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false;
  try {
    const parsed = new URL(rawUrl.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function readTabMap() {
  try {
    const store = chrome.storage.session || chrome.storage.local;
    const data = await store.get(STORAGE_KEY_TAB_MAP);
    return data && typeof data[STORAGE_KEY_TAB_MAP] === 'object' ? { ...data[STORAGE_KEY_TAB_MAP] } : {};
  } catch {
    return {};
  }
}

async function writeTabMap(map) {
  try {
    const store = chrome.storage.session || chrome.storage.local;
    await store.set({ [STORAGE_KEY_TAB_MAP]: map });
  } catch {
    // ignore storage error
  }
}

async function openOrReuseCompanionTab(url, windowId) {
  const targetWindowId = typeof windowId === 'number' ? windowId : (await chrome.windows.getLastFocused()).id;
  const tabMap = await readTabMap();
  const winKey = String(targetWindowId);
  const existingTabId = tabMap[winKey];

  if (typeof existingTabId === 'number') {
    try {
      const existing = await chrome.tabs.get(existingTabId);
      if (existing && existing.windowId === targetWindowId) {
        await chrome.tabs.update(existingTabId, { url, active: true });
        return { ok: true, reused: true, tabId: existingTabId };
      }
    } catch {
      // Tab was closed; fall through to create a new one
    }
  }

  // If the currently active tab is a blank new tab, reuse it cleanly
  try {
    const [activeTab] = await chrome.tabs.query({ active: true, windowId: targetWindowId });
    if (
      activeTab &&
      typeof activeTab.id === 'number' &&
      (!activeTab.url ||
        activeTab.url === 'chrome://newtab/' ||
        activeTab.url === 'edge://newtab/' ||
        activeTab.url === 'about:blank')
    ) {
      await chrome.tabs.update(activeTab.id, { url, active: true });
      tabMap[winKey] = activeTab.id;
      await writeTabMap(tabMap);
      return { ok: true, reused: true, tabId: activeTab.id };
    }
  } catch {
    // ignore query error
  }

  const created = await chrome.tabs.create({ windowId: targetWindowId, url, active: true });
  if (created && typeof created.id === 'number') {
    tabMap[winKey] = created.id;
    await writeTabMap(tabMap);
  }
  return { ok: true, reused: false, tabId: created?.id ?? null };
}

chrome.tabs.onRemoved.addListener(async (removedTabId) => {
  const tabMap = await readTabMap();
  let changed = false;
  for (const [winKey, tabId] of Object.entries(tabMap)) {
    if (tabId === removedTabId) {
      delete tabMap[winKey];
      changed = true;
    }
  }
  if (changed) {
    await writeTabMap(tabMap);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message || message.type !== 'JSCTRAINER_OPEN_URL') {
    return false;
  }
  if (!isValidHttpUrl(message.url)) {
    sendResponse({ ok: false, error: 'Invalid http(s) URL.' });
    return false;
  }

  const winId = typeof message.windowId === 'number' ? message.windowId : sender?.tab?.windowId;
  openOrReuseCompanionTab(message.url.trim(), winId)
    .then((res) => sendResponse(res))
    .catch((err) => sendResponse({ ok: false, error: err?.message || 'Failed to open tab.' }));

  return true;
});
