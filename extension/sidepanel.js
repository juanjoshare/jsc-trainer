const DEFAULT_APP_URL = 'http://192.168.0.177:8017';
const STORAGE_KEY_URL = 'jsc_companion_app_url';

const frameEl = document.getElementById('jsc-frame');
const statusDotEl = document.getElementById('status-dot');
const hostBadgeEl = document.getElementById('host-badge');
const settingsPanelEl = document.getElementById('settings-panel');
const urlInputEl = document.getElementById('server-url-input');
const settingsErrorEl = document.getElementById('settings-error');

let currentBaseUrl = DEFAULT_APP_URL;

function normalizeBaseUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let candidate = raw.trim();
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `http://${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

function buildCompanionUrl(baseUrl) {
  const url = new URL(baseUrl);
  url.searchParams.set('companion', 'sidepanel');
  return url.href;
}

function setConnected(isConnected) {
  statusDotEl.classList.toggle('connected', Boolean(isConnected));
  statusDotEl.title = isConnected
    ? 'Conectado con JSCTrainer Side Panel'
    : 'Cargando JSCTrainer…';
}

function loadFrame(baseUrl) {
  currentBaseUrl = baseUrl;
  setConnected(false);
  try {
    hostBadgeEl.textContent = new URL(baseUrl).host;
  } catch {
    hostBadgeEl.textContent = baseUrl;
  }
  urlInputEl.value = baseUrl;
  frameEl.src = buildCompanionUrl(baseUrl);
}

function sendHelloToFrame() {
  if (!frameEl.contentWindow) return;
  try {
    frameEl.contentWindow.postMessage({ type: 'JSCTRAINER_COMPANION_HELLO', version: 1 }, '*');
  } catch {
    // ignore postMessage error
  }
}

frameEl.addEventListener('load', () => {
  sendHelloToFrame();
});

window.addEventListener('message', async (event) => {
  if (!event || event.source !== frameEl.contentWindow) return;
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'JSCTRAINER_COMPANION_PING') {
    sendHelloToFrame();
    return;
  }

  if (msg.type === 'JSCTRAINER_COMPANION_READY') {
    setConnected(true);
    return;
  }

  if (msg.type === 'JSCTRAINER_OPEN_URL' && typeof msg.url === 'string') {
    setConnected(true);
    try {
      const parsed = new URL(msg.url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      const win = await chrome.windows.getCurrent();
      chrome.runtime.sendMessage({
        type: 'JSCTRAINER_OPEN_URL',
        url: parsed.href,
        title: msg.title || '',
        windowId: win?.id
      });
    } catch {
      // ignore invalid URL
    }
  }
});

document.getElementById('btn-reload').addEventListener('click', () => {
  loadFrame(currentBaseUrl);
});

document.getElementById('btn-full-tab').addEventListener('click', async () => {
  try {
    const win = await chrome.windows.getCurrent();
    await chrome.tabs.create({ windowId: win?.id, url: currentBaseUrl, active: true });
  } catch {
    // ignore
  }
});

document.getElementById('btn-settings').addEventListener('click', () => {
  settingsPanelEl.classList.toggle('hidden');
  settingsErrorEl.classList.add('hidden');
});

async function saveAndApplyUrl(rawUrl) {
  const clean = normalizeBaseUrl(rawUrl);
  if (!clean) {
    settingsErrorEl.textContent = 'Introduce una URL http:// o https:// válida.';
    settingsErrorEl.classList.remove('hidden');
    return;
  }
  settingsErrorEl.classList.add('hidden');
  await chrome.storage.local.set({ [STORAGE_KEY_URL]: clean });
  settingsPanelEl.classList.add('hidden');
  loadFrame(clean);
}

document.getElementById('btn-save-url').addEventListener('click', () => {
  saveAndApplyUrl(urlInputEl.value);
});

urlInputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveAndApplyUrl(urlInputEl.value);
  }
});

document.querySelectorAll('.sp-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    saveAndApplyUrl(chip.getAttribute('data-url'));
  });
});

// Initialize with saved or default URL
chrome.storage.local
  .get(STORAGE_KEY_URL)
  .then((data) => {
    const saved = normalizeBaseUrl(data?.[STORAGE_KEY_URL]);
    loadFrame(saved || DEFAULT_APP_URL);
  })
  .catch(() => {
    loadFrame(DEFAULT_APP_URL);
  });
