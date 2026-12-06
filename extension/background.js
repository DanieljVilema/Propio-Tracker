const STALE_FRAME_MS = 4500;
const CUSTOM_PORTAL_KEY = 'customPortalOrigins';
const CUSTOM_TRACKER_KEY = 'customTrackerOrigins';

// Per-tab, per-frame active media state: { [tabId]: { [frameId]: { micActive, camActive, confirmedWebRTC, sessionId, startMs, stopMs, host, updatedAt } } }
const tabFrames = new Map();
const trackerPorts = new Set();

let activeSinceMs = 0;
let lastStopMs = 0;
let wasHardwareActive = false;
let activeSessionKey = '';

function pruneStaleFrames(now) {
  for (const [tabId, framesMap] of tabFrames.entries()) {
    for (const [frameId, info] of framesMap.entries()) {
      if (now - info.updatedAt > STALE_FRAME_MS) {
        framesMap.delete(frameId);
      }
    }
    if (framesMap.size === 0) {
      tabFrames.delete(tabId);
    }
  }
}

function aggregateState() {
  const now = Date.now();
  pruneStaleFrames(now);

  let anyMic = false;
  let anyCam = false;
  let anyConfirmedWebRTC = false;
  let minStartMs = 0;
  const timerStartCandidates = [];
  let maxStopMs = 0;
  const activeSessionParts = [];
  const hosts = new Set();

  for (const [tabId, framesMap] of tabFrames.entries()) {
    for (const [frameId, info] of framesMap.entries()) {
      if (info.host) hosts.add(info.host);
      if (Array.isArray(info.timerStarts)) {
        for (const ms of info.timerStarts) {
          if (ms > 0 && now - ms < 6 * 3600 * 1000) timerStartCandidates.push(ms);
        }
      }
      const frameActive = Boolean(info.micActive || info.camActive);
      if (info.micActive) anyMic = true;
      if (info.camActive) anyCam = true;
      if (frameActive) {
        if (info.confirmedWebRTC) anyConfirmedWebRTC = true;
        activeSessionParts.push(`${tabId}:${frameId}:${info.sessionId || 0}`);
        if (info.startMs > 0 && (minStartMs === 0 || info.startMs < minStartMs)) {
          minStartMs = info.startMs;
        }
      } else if (info.stopMs > maxStopMs) {
        maxStopMs = info.stopMs;
      }
    }
  }

  const nextSessionKey = activeSessionParts.length > 0 ? activeSessionParts.sort().join('|') : '';
  const isHardwareActive = anyMic || anyCam;
  if (isHardwareActive && (!wasHardwareActive || (nextSessionKey && nextSessionKey !== activeSessionKey))) {
    activeSinceMs = minStartMs > 0 ? minStartMs : now;
    activeSessionKey = nextSessionKey;
  } else if (!isHardwareActive && wasHardwareActive) {
    lastStopMs = maxStopMs > 0 ? maxStopMs : now;
    activeSinceMs = 0;
    activeSessionKey = '';
  }
  wasHardwareActive = isHardwareActive;

  // Align to the portal's own on-screen call timer when one is ticking near the
  // WebRTC connect instant (filters unrelated idle/status timers).
  let portalTimerStartMs = 0;
  if (isHardwareActive && activeSinceMs > 0 && timerStartCandidates.length > 0) {
    let bestDiff = Infinity;
    for (const ms of timerStartCandidates) {
      const diff = Math.abs(ms - activeSinceMs);
      if (diff <= 20000 && diff < bestDiff) {
        bestDiff = diff;
        portalTimerStartMs = ms;
      }
    }
  }
  const reportedStartMs = portalTimerStartMs || activeSinceMs || now;

  updateActionBadge(anyMic, anyCam);

  return {
    ok: true,
    source: 'extension',
    version: 'Edge Ext v1.0.3',
    confirmedWebRTC: anyConfirmedWebRTC,
    portalTimerStartMs,
    sessionKey: nextSessionKey,
    watchedTabsCount: tabFrames.size,
    watchedHosts: Array.from(hosts),
    raw: {
      mic: anyMic
        ? [{ browser: 'msedge', active: true, startMs: reportedStartMs, stopMs: 0 }]
        : lastStopMs > 0
          ? [{ browser: 'msedge', active: false, startMs: 0, stopMs: lastStopMs }]
          : [],
      cam: anyCam
        ? [{ browser: 'msedge', active: true, startMs: reportedStartMs, stopMs: 0 }]
        : lastStopMs > 0
          ? [{ browser: 'msedge', active: false, startMs: 0, stopMs: lastStopMs }]
          : [],
    },
  };
}

function updateActionBadge(anyMic, anyCam) {
  try {
    if (anyCam) {
      chrome.action.setBadgeText({ text: 'VRI' });
      chrome.action.setBadgeBackgroundColor({ color: '#7c3aed' });
    } else if (anyMic) {
      chrome.action.setBadgeText({ text: 'OPI' });
      chrome.action.setBadgeBackgroundColor({ color: '#16a34a' });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  } catch {
    // Ignore badge errors during worker restart
  }
}

function broadcastSnapshot() {
  const snapshot = aggregateState();
  for (const port of trackerPorts) {
    try {
      port.postMessage({ type: 'BRIDGE_SNAPSHOT', payload: snapshot });
    } catch {
      trackerPorts.delete(port);
    }
  }
  return snapshot;
}

async function syncCustomScripts() {
  try {
    const data = await chrome.storage.local.get([CUSTOM_PORTAL_KEY, CUSTOM_TRACKER_KEY]);
    const customPortals = Array.isArray(data[CUSTOM_PORTAL_KEY]) ? data[CUSTOM_PORTAL_KEY] : [];
    const customTrackers = Array.isArray(data[CUSTOM_TRACKER_KEY]) ? data[CUSTOM_TRACKER_KEY] : [];

    const existing = await chrome.scripting.getRegisteredContentScripts();
    const idsToUnregister = existing
      .map((s) => s.id)
      .filter((id) => id === 'propio-custom-portal-main' || id === 'propio-custom-portal-bridge' || id === 'propio-custom-tracker');
    if (idsToUnregister.length > 0) {
      await chrome.scripting.unregisterContentScripts({ ids: idsToUnregister });
    }

    const toRegister = [];
    if (customPortals.length > 0) {
      toRegister.push(
        {
          id: 'propio-custom-portal-main',
          matches: customPortals,
          js: ['portal-main-world.js'],
          runAt: 'document_start',
          world: 'MAIN',
          allFrames: true,
          persistAcrossSessions: true,
        },
        {
          id: 'propio-custom-portal-bridge',
          matches: customPortals,
          js: ['portal-bridge.js'],
          runAt: 'document_start',
          allFrames: true,
          persistAcrossSessions: true,
        }
      );
    }
    if (customTrackers.length > 0) {
      toRegister.push({
        id: 'propio-custom-tracker',
        matches: customTrackers,
        js: ['tracker-bridge.js'],
        runAt: 'document_start',
        persistAcrossSessions: true,
      });
    }

    if (toRegister.length > 0) {
      await chrome.scripting.registerContentScripts(toRegister);
    }
  } catch (err) {
    console.warn('Could not sync custom domain scripts:', err);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  syncCustomScripts();
});

chrome.runtime.onStartup.addListener(() => {
  syncCustomScripts();
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'propio-tracker-ui') return;
  trackerPorts.add(port);
  try {
    port.postMessage({ type: 'BRIDGE_SNAPSHOT', payload: aggregateState() });
  } catch {
    trackerPorts.delete(port);
  }
  port.onDisconnect.addListener(() => {
    trackerPorts.delete(port);
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return false;

  if (msg.type === 'PORTAL_MEDIA_STATE' && sender.tab && typeof sender.tab.id === 'number') {
    const tabId = sender.tab.id;
    const frameId = typeof sender.frameId === 'number' ? sender.frameId : 0;
    if (!tabFrames.has(tabId)) tabFrames.set(tabId, new Map());
    tabFrames.get(tabId).set(frameId, {
      micActive: Boolean(msg.micActive),
      camActive: Boolean(msg.camActive),
      confirmedWebRTC: Boolean(msg.confirmedWebRTC),
      sessionId: Number(msg.sessionId || 0),
      startMs: Number(msg.startMs || 0),
      stopMs: Number(msg.stopMs || 0),
      timerStarts: Array.isArray(msg.timerStarts)
        ? msg.timerStarts.map(Number).filter((ms) => ms > 0).slice(0, 6)
        : [],
      host: msg.host || '',
      updatedAt: Date.now(),
    });
    broadcastSnapshot();
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'PORTAL_TAB_READY' && sender.tab && typeof sender.tab.id === 'number') {
    const tabId = sender.tab.id;
    const frameId = typeof sender.frameId === 'number' ? sender.frameId : 0;
    if (!tabFrames.has(tabId)) tabFrames.set(tabId, new Map());
    if (!tabFrames.get(tabId).has(frameId)) {
      tabFrames.get(tabId).set(frameId, {
        micActive: false,
        camActive: false,
        confirmedWebRTC: false,
        sessionId: 0,
        startMs: 0,
        stopMs: 0,
        host: msg.host || '',
        updatedAt: Date.now(),
      });
    }
    broadcastSnapshot();
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'PORTAL_TAB_UNLOAD' && sender.tab && typeof sender.tab.id === 'number') {
    const tabId = sender.tab.id;
    const frameId = typeof sender.frameId === 'number' ? sender.frameId : 0;
    if (frameId === 0) {
      tabFrames.delete(tabId);
    } else if (tabFrames.has(tabId)) {
      tabFrames.get(tabId).delete(frameId);
    }
    broadcastSnapshot();
    sendResponse({ ok: true });
    return false;
  }

  if (msg.type === 'GET_BRIDGE_SNAPSHOT') {
    const snap = aggregateState();
    chrome.storage.local
      .get([CUSTOM_PORTAL_KEY, CUSTOM_TRACKER_KEY])
      .then((data) => {
        sendResponse({
          ...snap,
          customOrigins: {
            portals: Array.isArray(data[CUSTOM_PORTAL_KEY]) ? data[CUSTOM_PORTAL_KEY] : [],
            trackers: Array.isArray(data[CUSTOM_TRACKER_KEY]) ? data[CUSTOM_TRACKER_KEY] : [],
          },
        });
      })
      .catch(() => {
        sendResponse(snap);
      });
    return true;
  }

  if (msg.type === 'SYNC_CUSTOM_ORIGINS') {
    syncCustomScripts().then(() => {
      sendResponse({ ok: true });
    });
    return true;
  }

  return false;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabFrames.delete(tabId)) {
    broadcastSnapshot();
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.status === 'loading' && tabFrames.delete(tabId)) {
    broadcastSnapshot();
  }
});
