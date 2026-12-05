(function installPropioMainWorldSensor() {
  if (window.__propioMainSensorInstalled) return;
  window.__propioMainSensorInstalled = true;

  const trackedMediaTracks = new Set();
  const peerConnections = new Set();
  let lastStateKey = '';

  function isTrackLive(track) {
    return Boolean(track && track.readyState === 'live');
  }

  function isPeerActive(pc) {
    if (!pc) return false;
    const cs = pc.connectionState;
    const ice = pc.iceConnectionState;
    return cs === 'connected' || cs === 'completed' || ice === 'connected' || ice === 'completed';
  }

  function emitMediaState(force) {
    let micActive = false;
    let camActive = false;

    for (const track of trackedMediaTracks) {
      if (!track || track.readyState === 'ended') {
        trackedMediaTracks.delete(track);
        continue;
      }
      if (isTrackLive(track)) {
        if (track.kind === 'audio') micActive = true;
        if (track.kind === 'video') camActive = true;
      }
    }

    for (const pc of peerConnections) {
      if (!pc || pc.signalingState === 'closed' || pc.connectionState === 'closed') {
        peerConnections.delete(pc);
        continue;
      }
      if (!isPeerActive(pc) || typeof pc.getSenders !== 'function') continue;
      try {
        const senders = pc.getSenders();
        for (const sender of senders) {
          const track = sender && sender.track;
          if (isTrackLive(track)) {
            if (track.kind === 'audio') micActive = true;
            if (track.kind === 'video') camActive = true;
          }
        }
      } catch {
        // Ignore closed RTCPeerConnection inspection errors
      }
    }

    const key = `${micActive ? 1 : 0}:${camActive ? 1 : 0}`;
    if (!force && key === lastStateKey) return;
    lastStateKey = key;

    try {
      window.postMessage(
        {
          __propioPortalSensor: true,
          micActive,
          camActive,
          ts: Date.now(),
        },
        '*'
      );
    } catch {
      // Ignore postMessage failures
    }
  }

  function registerTrack(track) {
    if (!track || trackedMediaTracks.has(track)) return;
    trackedMediaTracks.add(track);

    const onChange = () => emitMediaState(false);
    track.addEventListener('ended', onChange, { passive: true });

    if (typeof track.stop === 'function' && !track.__propioStopWrapped) {
      const origStop = track.stop.bind(track);
      track.stop = function wrappedStop() {
        const res = origStop();
        emitMediaState(false);
        return res;
      };
      track.__propioStopWrapped = true;
    }
  }

  // Hook navigator.mediaDevices.getUserMedia cleanly (UI-proof call audio/video sensor)
  try {
    const md = navigator.mediaDevices;
    if (md && typeof md.getUserMedia === 'function') {
      const origGetUserMedia = md.getUserMedia.bind(md);
      md.getUserMedia = async function wrappedGetUserMedia(constraints) {
        const stream = await origGetUserMedia(constraints);
        if (stream && typeof stream.getTracks === 'function') {
          for (const track of stream.getTracks()) {
            registerTrack(track);
          }
          emitMediaState(false);
        }
        return stream;
      };
    }
  } catch {
    // Ignore locked mediaDevices prototypes
  }

  // Hook RTCPeerConnection state & close transitions
  try {
    const OrigPC = window.RTCPeerConnection || window.webkitRTCPeerConnection;
    if (typeof OrigPC === 'function') {
      const WrappedPC = function (...args) {
        const pc = new OrigPC(...args);
        peerConnections.add(pc);
        const onState = () => emitMediaState(false);
        pc.addEventListener('connectionstatechange', onState);
        pc.addEventListener('iceconnectionstatechange', onState);

        if (typeof pc.close === 'function') {
          const origClose = pc.close.bind(pc);
          pc.close = function wrappedClose() {
            const res = origClose();
            peerConnections.delete(pc);
            emitMediaState(false);
            return res;
          };
        }
        return pc;
      };
      WrappedPC.prototype = OrigPC.prototype;
      Object.setPrototypeOf(WrappedPC, OrigPC);
      window.RTCPeerConnection = WrappedPC;
      if (window.webkitRTCPeerConnection) {
        window.webkitRTCPeerConnection = WrappedPC;
      }
    }
  } catch {
    // Ignore locked RTCPeerConnection
  }

  emitMediaState(true);
  setInterval(() => emitMediaState(true), 1000);
})();
