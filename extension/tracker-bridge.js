(function installPropioTrackerBridge() {
  if (window.__propioTrackerBridgeInstalled) return;
  window.__propioTrackerBridgeInstalled = true;

  let port = null;
  let reconnectTimer = null;

  function forwardSnapshot(payload) {
    if (!payload || !payload.ok) return;
    try {
      window.postMessage(
        {
          source: 'PROPIO_TRACKER_EXTENSION',
          type: 'BRIDGE_SNAPSHOT',
          payload,
        },
        '*'
      );
    } catch {
      // Ignore postMessage failures
    }
  }

  function requestSnapshot() {
    try {
      chrome.runtime
        .sendMessage({ type: 'GET_BRIDGE_SNAPSHOT' })
        .then((res) => {
          if (res) forwardSnapshot(res);
        })
        .catch(() => {});
    } catch {
      // Ignore context invalidated errors
    }
  }

  function connectPort() {
    try {
      port = chrome.runtime.connect({ name: 'propio-tracker-ui' });
      port.onMessage.addListener((msg) => {
        if (msg && msg.type === 'BRIDGE_SNAPSHOT' && msg.payload) {
          forwardSnapshot(msg.payload);
        }
      });
      port.onDisconnect.addListener(() => {
        port = null;
        if (!reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connectPort();
          }, 1200);
        }
      });
    } catch {
      port = null;
    }
  }

  window.addEventListener('message', (event) => {
    if (
      event.source === window &&
      event.data &&
      event.data.source === 'PROPIO_TRACKER_APP' &&
      event.data.type === 'PING_EXTENSION'
    ) {
      requestSnapshot();
    }
  });

  connectPort();
  requestSnapshot();
  setInterval(requestSnapshot, 1000);
})();
