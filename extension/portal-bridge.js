(function installPropioPortalBridge() {
  if (window.__propioPortalBridgeInstalled) return;
  window.__propioPortalBridgeInstalled = true;

  // Last WebRTC media state received from the MAIN-world sensor
  let lastMedia = {
    micActive: false,
    camActive: false,
    confirmedWebRTC: false,
    sessionId: 0,
    startMs: 0,
    stopMs: 0,
  };
  let lastSentTimerSig = '';

  function sendSafe(payload) {
    try {
      chrome.runtime.sendMessage(payload).catch(() => {});
    } catch {
      // Ignore invalidated extension context after reload/update
    }
  }

  // ---------------------------------------------------------------------------
  // On-screen call timer alignment
  // Detects any element whose own text is a ticking HH:MM:SS / MM:SS counter
  // (e.g. the portal's "00:02:13" call duration) and derives the exact instant
  // the portal considers the call started: tickTime - displayedSeconds.
  // Purely generic (no selectors), so it survives portal UI redesigns.
  // ---------------------------------------------------------------------------
  const TIMER_RE = /^(?:(\d{1,2}):)?([0-5]?\d):([0-5]\d)$/;
  const timerStates = new Map(); // element -> { value, changeMs, streak, estimates: [] }
  const TIMER_STALE_MS = 3500;

  function parseTimerText(text) {
    if (!text || text.length > 9) return null;
    const m = TIMER_RE.exec(text.trim());
    if (!m) return null;
    const h = m[1] ? parseInt(m[1], 10) : 0;
    const min = parseInt(m[2], 10);
    const s = parseInt(m[3], 10);
    if ([h, min, s].some((n) => Number.isNaN(n))) return null;
    return h * 3600 + min * 60 + s;
  }

  function inspectElement(el, nowMs) {
    if (!el || el.nodeType !== 1 || el.childElementCount > 0) return;
    const value = parseTimerText(el.textContent || '');
    if (value === null) return;

    const prev = timerStates.get(el);
    if (!prev) {
      timerStates.set(el, { value, changeMs: nowMs, streak: 0, estimates: [] });
      return;
    }
    if (prev.value === value) return;

    if (value === prev.value + 1) {
      prev.streak += 1;
      prev.estimates.push(nowMs - value * 1000);
      if (prev.estimates.length > 6) prev.estimates.shift();
    } else {
      prev.streak = 0;
      prev.estimates = [];
    }
    prev.value = value;
    prev.changeMs = nowMs;

    if (prev.streak >= 2) maybeSendTimerUpdate(false);
  }

  function inspectNode(node, nowMs) {
    if (!node) return;
    if (node.nodeType === 3) {
      inspectElement(node.parentElement, nowMs);
    } else if (node.nodeType === 1) {
      if (node.childElementCount === 0) {
        inspectElement(node, nowMs);
      } else if ((node.textContent || '').length <= 400) {
        const leaves = node.querySelectorAll('*');
        for (const leaf of leaves) {
          if (leaf.childElementCount === 0) inspectElement(leaf, nowMs);
        }
      }
    }
  }

  function getConfirmedTimerStarts() {
    const nowMs = Date.now();
    const starts = [];
    for (const [el, st] of timerStates.entries()) {
      if (!el.isConnected || nowMs - st.changeMs > TIMER_STALE_MS) {
        if (!el.isConnected || nowMs - st.changeMs > 60000) timerStates.delete(el);
        continue;
      }
      if (st.streak >= 2 && st.estimates.length > 0) {
        // Earliest estimate removes render/setInterval latency jitter
        starts.push(Math.round(Math.min(...st.estimates)));
      }
    }
    return starts.slice(0, 6);
  }

  function sendMediaState() {
    const timerStarts = getConfirmedTimerStarts();
    lastSentTimerSig = timerStarts.map((ms) => Math.round(ms / 100)).join(',');
    sendSafe({
      type: 'PORTAL_MEDIA_STATE',
      ...lastMedia,
      timerStarts,
      host: window.location.hostname,
      ts: Date.now(),
    });
  }

  function maybeSendTimerUpdate(force) {
    const sig = getConfirmedTimerStarts()
      .map((ms) => Math.round(ms / 100))
      .join(',');
    if (force || sig !== lastSentTimerSig) sendMediaState();
  }

  function startTimerObserver() {
    const root = document.documentElement || document.body;
    if (!root || typeof MutationObserver !== 'function') return;
    const observer = new MutationObserver((mutations) => {
      const nowMs = Date.now();
      for (const mut of mutations) {
        if (mut.type === 'characterData') {
          inspectNode(mut.target, nowMs);
        } else if (mut.type === 'childList') {
          if (mut.target && mut.target.nodeType === 1 && mut.target.childElementCount === 0) {
            inspectElement(mut.target, nowMs);
          }
          for (const added of mut.addedNodes) inspectNode(added, nowMs);
        }
      }
    });
    observer.observe(root, { subtree: true, characterData: true, childList: true });
    // Re-evaluate staleness periodically (timer disappears / stops ticking)
    setInterval(() => maybeSendTimerUpdate(false), 1000);
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data || event.data.__propioPortalSensor !== true) {
      return;
    }
    lastMedia = {
      micActive: Boolean(event.data.micActive),
      camActive: Boolean(event.data.camActive),
      confirmedWebRTC: Boolean(event.data.confirmedWebRTC),
      sessionId: Number(event.data.sessionId || 0),
      startMs: Number(event.data.startMs || 0),
      stopMs: Number(event.data.stopMs || 0),
    };
    sendMediaState();
  });

  sendSafe({
    type: 'PORTAL_TAB_READY',
    host: window.location.hostname,
    ts: Date.now(),
  });

  if (document.documentElement) {
    startTimerObserver();
  } else {
    document.addEventListener('DOMContentLoaded', startTimerObserver, { once: true });
  }

  window.addEventListener('pagehide', () => {
    sendSafe({
      type: 'PORTAL_TAB_UNLOAD',
      host: window.location.hostname,
      ts: Date.now(),
    });
  });
})();
