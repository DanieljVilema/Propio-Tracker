import { useState, useEffect, useRef } from 'react';

const BRIDGE_URL = 'http://127.0.0.1:47832/status';

/**
 * Connects to the local Windows OS Mic/Camera Bridge (`127.0.0.1:47832`)
 * and runs a smart call-detection state machine:
 *  - Filters to target browser(s) (ignores Discord, Zoom, Teams, etc.)
 *  - Distinguishes OPI (Mic only) vs VRI (Mic + Webcam)
 *  - Applies a retroactive minimum duration threshold (`minCallSeconds`) so
 *    short login hardware checks are ignored WITHOUT losing the initial seconds
 *    of real calls!
 *  - Applies a 2.5s hangup grace buffer while preserving exact stop timestamps.
 */
export function useAutoCallBridge({
  isArmed = true,
  enableLocalPolling = false,
  browserFilter = 'any',
  minCallSeconds = 10,
  graceSeconds = 2.5,
  onAutoStart,
  onAutoUpgradeType,
  onAutoStop,
  onAutoAdjustStart,
}) {
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [bridgeInfo, setBridgeInfo] = useState(null);
  const [verifyingCall, setVerifyingCall] = useState(null); // { elapsedSec, targetSec, callType, browsers }
  const [lastIgnoredNotice, setLastIgnoredNotice] = useState(null);

  const callbacksRef = useRef({ onAutoStart, onAutoUpgradeType, onAutoStop, onAutoAdjustStart });
  useEffect(() => {
    callbacksRef.current = { onAutoStart, onAutoUpgradeType, onAutoStop, onAutoAdjustStart };
  }, [onAutoStart, onAutoUpgradeType, onAutoStop, onAutoAdjustStart]);

  const machineRef = useRef({
    phase: 'idle', // 'idle' | 'verifying' | 'active' | 'grace'
    candidateStartMs: 0,
    callType: 'OPI',
    browsers: [],
    sessionKey: '',
    lastSeenSessionKey: '',
    dismissedSessionKey: '',
    dismissedAtMs: 0,
    graceStartedAtMs: 0,
    exactStopMs: 0,
    verifyDropMs: 0,
  });
  const extLastSeenMsRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    let timerId = null;
    let graceTimer = null;
    let verifyTimer = null;

    function clearGraceTimer() {
      if (graceTimer) {
        clearTimeout(graceTimer);
        graceTimer = null;
      }
    }

    function clearVerifyTimer() {
      if (verifyTimer) {
        clearTimeout(verifyTimer);
        verifyTimer = null;
      }
    }

    // If user pauses auto-tracking while verifying, reset internal ref cleanly
    if (!isArmed && machineRef.current.phase === 'verifying') {
      machineRef.current.phase = 'idle';
    }

    function onExtensionMessage(event) {
      if (
        event.source !== window ||
        !event.data ||
        event.data.source !== 'PROPIO_TRACKER_EXTENSION' ||
        event.data.type !== 'BRIDGE_SNAPSHOT'
      ) {
        return;
      }
      const payload = event.data.payload;
      if (!cancelled && payload?.ok) {
        extLastSeenMsRef.current = Date.now();
        setBridgeConnected(true);
        setBridgeInfo(payload);
        processHardwareSample(payload);
      }
    }

    window.addEventListener('message', onExtensionMessage);
    try {
      window.postMessage(
        { source: 'PROPIO_TRACKER_APP', type: 'PING_EXTENSION' },
        window.location.origin
      );
    } catch {
      // Ignore cross-origin ping error
    }

    async function poll() {
      const extFresh = Date.now() - extLastSeenMsRef.current < 6000;
      if (!enableLocalPolling || extFresh) {
        if (!enableLocalPolling && extLastSeenMsRef.current > 0 && !extFresh) {
          extLastSeenMsRef.current = 0;
          setBridgeConnected(false);
          setBridgeInfo(null);
        }
        if (!cancelled) {
          timerId = setTimeout(poll, extFresh ? 2500 : 3000);
        }
        return;
      }

      let connectedNow = false;
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 1500);
        const res = await fetch(BRIDGE_URL, {
          signal: controller.signal,
          cache: 'no-store',
        });
        clearTimeout(timeout);

        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data?.ok) {
            connectedNow = true;
            setBridgeConnected(true);
            setBridgeInfo(data);
            processHardwareSample(data);
          }
        } else if (!cancelled) {
          setBridgeConnected(false);
        }
      } catch {
        if (!cancelled && Date.now() - extLastSeenMsRef.current >= 6000) {
          setBridgeConnected(false);
          if (machineRef.current.phase === 'verifying') {
            machineRef.current.phase = 'idle';
            setVerifyingCall(null);
          }
        }
      }

      if (!cancelled) {
        timerId = setTimeout(poll, connectedNow ? 1000 : 3500);
      }
    }

    function processHardwareSample(data) {
      const m = machineRef.current;
      const now = Date.now();

      const rawMic = Array.isArray(data?.raw?.mic) ? data.raw.mic : [];
      const rawCam = Array.isArray(data?.raw?.cam) ? data.raw.cam : [];

      const isExtSource = data?.source === 'extension';
      const matchesFilter = (item) =>
        isExtSource || browserFilter === 'any' || item.browser === browserFilter;

      const activeMic = rawMic.filter((i) => i.active && matchesFilter(i));
      const activeCam = rawCam.filter((i) => i.active && matchesFilter(i));

      const isMicOn = activeMic.length > 0;
      const isCamOn = activeCam.length > 0;
      const confirmedWebRTC = Boolean(data?.confirmedWebRTC);
      const portalTimerMs = Number(data?.portalTimerStartMs || 0);
      const hasWebRTCCapability = isExtSource && 'confirmedWebRTC' in (data || {});

      // Ignore local camera/mic self-check previews in v1.0.2+ extension snapshots
      // (no connected WebRTC call and no ticking portal call timer, or camera-only preview).
      const isLocalHardwarePreview =
        hasWebRTCCapability &&
        ((!confirmedWebRTC && portalTimerMs <= 0) ||
          (isCamOn && !isMicOn && portalTimerMs <= 0));

      const isHardwareOn = !isLocalHardwarePreview && (isMicOn || isCamOn);
      const detectedBrowsers = [
        ...new Set([...activeMic, ...activeCam].map((i) => i.browser)),
      ];

      // Determine kernel-reported start timestamp (bounded to recent window if stale)
      const kernelStarts = [...activeMic, ...activeCam]
        .map((i) => Number(i.startMs || 0))
        .filter((ms) => ms > 0 && now - ms < 6 * 3600 * 1000);
      const earliestStartMs =
        kernelStarts.length > 0 ? Math.min(...kernelStarts) : now;

      const kernelStops = [...rawMic, ...rawCam]
        .filter(matchesFilter)
        .map((i) => Number(i.stopMs || 0))
        .filter((ms) => ms > 0);
      const latestStopMs =
        kernelStops.length > 0 ? Math.max(...kernelStops) : now;

      const incomingSessionKey =
        typeof data?.sessionKey === 'string' ? data.sessionKey : '';
      if (incomingSessionKey) {
        m.lastSeenSessionKey = incomingSessionKey;
      }
      const effectiveMinSec = confirmedWebRTC ? 0.35 : minCallSeconds;
      const effectiveGraceSec = confirmedWebRTC ? 1.0 : graceSeconds;
      const verifyDropLimitMs = confirmedWebRTC ? 300 : 1200;

      if (!isArmed) {
        return;
      }

      const startVerificationOrPromote = (anchorMs) => {
        m.phase = 'verifying';
        m.candidateStartMs = anchorMs;
        m.callType = isCamOn ? 'VRI' : 'OPI';
        m.browsers = detectedBrowsers;
        m.sessionKey = incomingSessionKey;
        m.verifyDropMs = 0;

        const elapsedSec = Math.max(0, (now - m.candidateStartMs) / 1000);
        if (elapsedSec >= effectiveMinSec) {
          clearVerifyTimer();
          m.phase = 'active';
          setVerifyingCall(null);
          callbacksRef.current.onAutoStart?.({
            startTimeMs: m.candidateStartMs,
            callType: m.callType,
            browsers: m.browsers,
          });
        } else {
          setVerifyingCall({
            elapsedSec,
            targetSec: effectiveMinSec,
            callType: m.callType,
            browsers: m.browsers,
          });
          clearVerifyTimer();
          const remainingMs = Math.max(
            50,
            effectiveMinSec * 1000 - (now - m.candidateStartMs)
          );
          verifyTimer = setTimeout(() => {
            if (cancelled || machineRef.current.phase !== 'verifying') return;
            if (machineRef.current.verifyDropMs === 0) {
              machineRef.current.phase = 'active';
              setVerifyingCall(null);
              callbacksRef.current.onAutoStart?.({
                startTimeMs: machineRef.current.candidateStartMs,
                callType: machineRef.current.callType,
                browsers: machineRef.current.browsers,
              });
            }
          }, remainingMs);
        }
      };

      if (m.phase === 'idle') {
        if (!isHardwareOn) {
          // Portal finally released stuck mic/cam -> clear dismissed lock
          if (m.dismissedSessionKey) {
            m.dismissedSessionKey = '';
            m.dismissedAtMs = 0;
          }
          return;
        }

        if (m.dismissedSessionKey) {
          const isDifferentSession = Boolean(
            incomingSessionKey &&
              m.dismissedSessionKey !== '__STUCK__' &&
              incomingSessionKey !== m.dismissedSessionKey
          );
          const hasFreshPortalTimer =
            portalTimerMs > 0 && portalTimerMs >= m.dismissedAtMs - 5000;

          if (!isDifferentSession && !hasFreshPortalTimer) {
            // Same stuck mic/cam session the user manually stopped/discarded -> stay cleanly idle!
            return;
          }

          // A real new call started (new WebRTC session or fresh portal timer) -> unlock cleanly!
          m.dismissedSessionKey = '';
          m.dismissedAtMs = 0;
          const freshStartAnchor = hasFreshPortalTimer
            ? portalTimerMs
            : now - earliestStartMs <= 15000
              ? earliestStartMs
              : now;
          startVerificationOrPromote(freshStartAnchor);
          return;
        }

        // Trust the extension's real start time up to 4 hours so reloading mid-call
        // or recovering after a GPU glitch resumes at the exact elapsed second.
        const maxTrustWindowMs = isExtSource
          ? 4 * 3600 * 1000
          : Math.max(effectiveMinSec * 1000 + 5000, 30000);
        const startAnchor =
          earliestStartMs > 0 && now - earliestStartMs <= maxTrustWindowMs
            ? earliestStartMs
            : now;
        startVerificationOrPromote(startAnchor);
        return;
      }

      if (m.phase === 'verifying') {
        if (isCamOn && m.callType !== 'VRI') {
          m.callType = 'VRI';
        }
        if (detectedBrowsers.length > 0) {
          m.browsers = detectedBrowsers;
        }

        if (isHardwareOn) {
          const restartedFresh =
            m.verifyDropMs > 0 ||
            Boolean(
              incomingSessionKey &&
              m.sessionKey &&
              incomingSessionKey !== m.sessionKey
            ) ||
            (earliestStartMs > m.candidateStartMs + 250 &&
              now - earliestStartMs < 15000);

          if (restartedFresh) {
            const freshAnchor =
              now - earliestStartMs <= 15000 ? earliestStartMs : now;
            startVerificationOrPromote(freshAnchor);
            return;
          }

          if (!m.sessionKey && incomingSessionKey) {
            m.sessionKey = incomingSessionKey;
          }
          m.verifyDropMs = 0;
          const elapsedSec = Math.max(0, (now - m.candidateStartMs) / 1000);
          if (elapsedSec >= effectiveMinSec) {
            clearVerifyTimer();
            m.phase = 'active';
            setVerifyingCall(null);
            callbacksRef.current.onAutoStart?.({
              startTimeMs: m.candidateStartMs,
              callType: m.callType,
              browsers: m.browsers,
            });
          } else {
            setVerifyingCall({
              elapsedSec,
              targetSec: effectiveMinSec,
              callType: m.callType,
              browsers: m.browsers,
            });
          }
        } else {
          if (!m.verifyDropMs) {
            m.verifyDropMs = now;
          } else if (now - m.verifyDropMs >= verifyDropLimitMs) {
            clearVerifyTimer();
            const briefSec = Math.max(
              1,
              Math.round((m.verifyDropMs - m.candidateStartMs) / 1000)
            );
            m.phase = 'idle';
            m.verifyDropMs = 0;
            m.sessionKey = '';
            setVerifyingCall(null);
            setLastIgnoredNotice({
              seconds: briefSec,
              at: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            });
          }
        }
        return;
      }

      if (m.phase === 'active') {
        if (isHardwareOn) {
          if (
            incomingSessionKey &&
            m.sessionKey &&
            incomingSessionKey !== m.sessionKey
          ) {
            // Back-to-back call on a different WebRTC session -> close old call cleanly, start new one
            clearGraceTimer();
            const prevStopMs =
              latestStopMs >= m.candidateStartMs && latestStopMs <= now + 1000
                ? latestStopMs
                : now;
            callbacksRef.current.onAutoStop?.({ endTimeMs: prevStopMs });
            const nextAnchor =
              now - earliestStartMs <= 15000 ? earliestStartMs : now;
            startVerificationOrPromote(nextAnchor);
            return;
          }

          clearGraceTimer();
          if (!m.sessionKey && incomingSessionKey) {
            m.sessionKey = incomingSessionKey;
          }
          // Snap to the portal's own on-screen call timer (exact match with portal display)
          const portalTimerStartMs = Number(data?.portalTimerStartMs || 0);
          if (portalTimerStartMs > 0) {
            const drift = Math.abs(portalTimerStartMs - m.candidateStartMs);
            if (drift > 150 && drift <= 20000) {
              m.candidateStartMs = portalTimerStartMs;
              callbacksRef.current.onAutoAdjustStart?.({ startTimeMs: portalTimerStartMs });
            }
          }
          if (isCamOn && m.callType !== 'VRI') {
            m.callType = 'VRI';
            callbacksRef.current.onAutoUpgradeType?.('VRI');
          }
        } else {
          m.phase = 'grace';
          m.graceStartedAtMs = now;
          m.exactStopMs =
            latestStopMs >= m.candidateStartMs && now - latestStopMs < 10000
              ? latestStopMs
              : now;
          clearGraceTimer();
          graceTimer = setTimeout(() => {
            if (cancelled || machineRef.current.phase !== 'grace') return;
            const stopMs =
              machineRef.current.exactStopMs || machineRef.current.graceStartedAtMs || Date.now();
            machineRef.current.phase = 'idle';
            machineRef.current.graceStartedAtMs = 0;
            machineRef.current.sessionKey = '';
            callbacksRef.current.onAutoStop?.({ endTimeMs: stopMs });
          }, Math.max(200, effectiveGraceSec * 1000));
        }
        return;
      }

      if (m.phase === 'grace') {
        if (isHardwareOn) {
          if (
            incomingSessionKey &&
            m.sessionKey &&
            incomingSessionKey !== m.sessionKey
          ) {
            clearGraceTimer();
            const stopMs = m.exactStopMs || m.graceStartedAtMs || now;
            m.graceStartedAtMs = 0;
            callbacksRef.current.onAutoStop?.({ endTimeMs: stopMs });
            const nextAnchor =
              now - earliestStartMs <= 15000 ? earliestStartMs : now;
            startVerificationOrPromote(nextAnchor);
            return;
          }

          // Stream resumed within grace window (e.g. device switch) -> keep call alive!
          clearGraceTimer();
          m.phase = 'active';
          m.graceStartedAtMs = 0;
          if (!m.sessionKey && incomingSessionKey) {
            m.sessionKey = incomingSessionKey;
          }
          if (isCamOn && m.callType !== 'VRI') {
            m.callType = 'VRI';
            callbacksRef.current.onAutoUpgradeType?.('VRI');
          }
        } else if ((now - m.graceStartedAtMs) / 1000 >= effectiveGraceSec) {
          clearGraceTimer();
          const stopMs = m.exactStopMs || m.graceStartedAtMs || now;
          m.phase = 'idle';
          m.graceStartedAtMs = 0;
          m.sessionKey = '';
          callbacksRef.current.onAutoStop?.({
            endTimeMs: stopMs,
          });
        }
      }
    }

    poll();

    return () => {
      cancelled = true;
      window.removeEventListener('message', onExtensionMessage);
      if (timerId) clearTimeout(timerId);
      clearGraceTimer();
      clearVerifyTimer();
    };
  }, [isArmed, enableLocalPolling, browserFilter, minCallSeconds, graceSeconds]);

  const forceResetBridgeCall = () => {
    const stuckKey =
      machineRef.current.sessionKey || machineRef.current.lastSeenSessionKey || '__STUCK__';
    machineRef.current.phase = 'idle';
    machineRef.current.sessionKey = '';
    machineRef.current.dismissedSessionKey = stuckKey;
    machineRef.current.dismissedAtMs = Date.now();
    machineRef.current.graceStartedAtMs = 0;
    machineRef.current.verifyDropMs = 0;
    setVerifyingCall(null);
  };

  return {
    bridgeConnected,
    bridgeInfo,
    verifyingCall: isArmed ? verifyingCall : null,
    lastIgnoredNotice,
    forceResetBridgeCall,
  };
}
