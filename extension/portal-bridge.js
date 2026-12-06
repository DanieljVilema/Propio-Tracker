(function installPropioPortalBridge() {
  if (window.__propioPortalBridgeInstalled) return;
  window.__propioPortalBridgeInstalled = true;

  function sendSafe(payload) {
    try {
      chrome.runtime.sendMessage(payload).catch(() => {});
    } catch {
      // Ignore invalidated extension context after reload/update
    }
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.__propioPortalSensor !== true) {
      return;
    }
    sendSafe({
      type: 'PORTAL_MEDIA_STATE',
      micActive: Boolean(event.data.micActive),
      camActive: Boolean(event.data.camActive),
      confirmedWebRTC: Boolean(event.data.confirmedWebRTC),
      sessionId: Number(event.data.sessionId || 0),
      startMs: Number(event.data.startMs || 0),
      stopMs: Number(event.data.stopMs || 0),
      host: window.location.hostname,
      ts: Number(event.data.ts || Date.now()),
    });
  });

  sendSafe({
    type: 'PORTAL_TAB_READY',
    host: window.location.hostname,
    ts: Date.now(),
  });

  window.addEventListener('pagehide', () => {
    sendSafe({
      type: 'PORTAL_TAB_UNLOAD',
      host: window.location.hostname,
      ts: Date.now(),
    });
  });
})();
