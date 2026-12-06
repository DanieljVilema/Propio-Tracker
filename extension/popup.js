const BUILTIN_PORTAL_HOSTS = ['propio-ls.com', 'propio.com', 'propioone.com'];
const BUILTIN_TRACKER_HOSTS = ['localhost', '127.0.0.1', 'vercel.app', 'web.app', 'firebaseapp.com'];

function matchesSuffix(hostname, list) {
  return list.some((s) => hostname === s || hostname.endsWith(`.${s}`));
}

async function refreshPopup() {
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');
  const statusSub = document.getElementById('statusSub');
  const domainsList = document.getElementById('domainsList');
  const currentTabCard = document.getElementById('currentTabCard');
  const currentTabHost = document.getElementById('currentTabHost');
  const watchPortalBtn = document.getElementById('watchPortalBtn');
  const watchTrackerBtn = document.getElementById('watchTrackerBtn');
  const actionMsg = document.getElementById('actionMsg');

  try {
    const snap = await chrome.runtime.sendMessage({ type: 'GET_BRIDGE_SNAPSHOT' });
    const hasMic = Boolean(snap?.raw?.mic?.some((i) => i.active));
    const hasCam = Boolean(snap?.raw?.cam?.some((i) => i.active));

    statusDot.className = `dot ${hasCam ? 'vri' : hasMic ? 'opi' : ''}`;
    if (hasCam) {
      statusText.textContent = 'Live VRI Call Detected';
      statusSub.textContent = 'Camera + Mic active on interpreter portal tab.';
    } else if (hasMic) {
      statusText.textContent = 'Live OPI Call Detected';
      statusSub.textContent = 'Microphone active on interpreter portal tab.';
    } else if (snap?.watchedTabsCount > 0) {
      statusText.textContent = `Ready · ${snap.watchedTabsCount} portal tab open`;
      statusSub.textContent = 'Auto-starts timer the instant a call connects.';
    } else {
      statusText.textContent = 'Idle · Waiting for portal tab';
      statusSub.textContent = 'Open your interpreter portal and Shift Tracker in any tabs.';
    }

    const customPortals = snap?.customOrigins?.portals || [];
    const customHosts = customPortals.map((o) => o.replace(/\/\*$/, '').replace(/^https?:\/\//, ''));
    domainsList.textContent = ['Built-in interpreter portals', ...customHosts].join(', ');
  } catch {
    statusText.textContent = 'Sensor background ready';
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url || !tab.url.startsWith('http')) return;
    const url = new URL(tab.url);
    const originPattern = `${url.origin}/*`;
    const isBuiltIn =
      matchesSuffix(url.hostname, BUILTIN_PORTAL_HOSTS) ||
      matchesSuffix(url.hostname, BUILTIN_TRACKER_HOSTS);

    if (isBuiltIn) return;

    currentTabCard.style.display = 'block';
    currentTabHost.textContent = `Domain: ${url.hostname}`;

    const addOrigin = async (storageKey, isPortal) => {
      const granted = await chrome.permissions.request({ origins: [originPattern] });
      if (!granted) {
        actionMsg.style.display = 'block';
        actionMsg.style.color = '#fbbf24';
        actionMsg.textContent = 'Permission denied.';
        return;
      }

      const existing = await chrome.storage.local.get([storageKey]);
      const list = Array.isArray(existing[storageKey]) ? existing[storageKey] : [];
      if (!list.includes(originPattern)) {
        list.push(originPattern);
        await chrome.storage.local.set({ [storageKey]: list });
      }
      await chrome.runtime.sendMessage({ type: 'SYNC_CUSTOM_ORIGINS' });

      if (isPortal) {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          files: ['portal-main-world.js'],
          world: 'MAIN',
        });
        await chrome.scripting.executeScript({
          target: { tabId: tab.id, allFrames: true },
          files: ['portal-bridge.js'],
        });
      } else {
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['tracker-bridge.js'],
        });
      }

      actionMsg.style.display = 'block';
      actionMsg.style.color = '#4ade80';
      actionMsg.textContent = isPortal
        ? `Watching ${url.hostname} now!`
        : `Connected ${url.hostname} to sensor!`;
      await refreshPopup();
    };

    watchPortalBtn.onclick = () => addOrigin('customPortalOrigins', true);
    watchTrackerBtn.onclick = () => addOrigin('customTrackerOrigins', false);
  } catch {
    // Ignore tab permission checks on restricted pages
  }
}

document.addEventListener('DOMContentLoaded', refreshPopup);
