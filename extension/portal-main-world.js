(function installPropioMainWorldSensor() {
  if (window.__propioMainSensorInstalled) return;
  window.__propioMainSensorInstalled = true;

  const trackedMediaTracks = new Set();
  const peerConnections = new Set();
  const peerIds = new WeakMap();
  let nextPeerId = 1;
  let everSawPeerConnection = false;

  let wasHardwareActive = false;
  let sessionId = 0;
  let sessionStartMs = 0;
  let lastStopMs = 0;
  let lastActivePeerSet = new Set();
  let lastEmitKey = '';

  function isTrackLive(track) {
    // Only inspect lifecycle state (readyState === 'live').
    // Never check track.enabled so software mutes and silent holds remain active.
    return Boolean(track && track.readyState === 'live');
  }

  function isPeerActive(pc) {
    if (!pc) return false;
    const cs = pc.connectionState;
    const ice = pc.iceConnectionState;
    const sig = pc.signalingState;
    if (
      sig === 'closed' ||
      cs === 'closed' ||
      cs === 'failed' ||
      cs === 'disconnected' ||
      ice === 'closed' ||
      ice === 'failed' ||
      ice === 'disconnected'
    ) {
      return false;
    }
    return cs === 'connected' || cs === 'completed' || ice === 'connected' || ice === 'completed';
  }

  function getPeerId(pc) {
    let id = peerIds.get(pc);
    if (!id) {
      id = nextPeerId++;
      peerIds.set(pc, id);
    }
    return id;
  }

  function emitMediaState(force) {
    const now = Date.now();
    let micActive = false;
    let camActive = false;
    let confirmedWebRTC = false;
    const activePeerSet = new Set();

    // Prune ended tracks from fallback tracking set
    for (const track of trackedMediaTracks) {
      if (!track || track.readyState === 'ended') {
        trackedMediaTracks.delete(track);
      }
    }

    // 1. Authoritative WebRTC connected-peer inspection (ignores pre-call mic checks & ICE setup)
    for (const pc of peerConnections) {
      if (!pc || pc.signalingState === 'closed' || pc.connectionState === 'closed') {
        peerConnections.delete(pc);
        continue;
      }
      if (!isPeerActive(pc) || typeof pc.getSenders !== 'function') continue;

      try {
        let peerHasLiveMedia = false;
        const senders = pc.getSenders();
        for (const sender of senders) {
          const track = sender && sender.track;
          if (isTrackLive(track)) {
            if (track.kind === 'audio') {
              micActive = true;
              peerHasLiveMedia = true;
            }
            if (track.kind === 'video') {
              camActive = true;
              peerHasLiveMedia = true;
            }
          }
        }
        if (peerHasLiveMedia) {
          confirmedWebRTC = true;
          activePeerSet.add(getPeerId(pc));
        }
      } catch {
        // Ignore closed RTCPeerConnection inspection errors
      }
    }

    // 2. Legacy non-WebRTC fallback only if the portal has never instantiated RTCPeerConnection
    if (!everSawPeerConnection) {
      for (const track of trackedMediaTracks) {
        if (isTrackLive(track)) {
          if (track.kind === 'audio') micActive = true;
          if (track.kind === 'video') camActive = true;
        }
      }
    }

    const isHardwareActive = micActive || camActive;
    let peersDisjoint = false;
    if (isHardwareActive && wasHardwareActive && activePeerSet.size > 0 && lastActivePeerSet.size > 0) {
      let overlaps = false;
      for (const id of activePeerSet) {
        if (lastActivePeerSet.has(id)) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) peersDisjoint = true;
    }

    if (isHardwareActive && (!wasHardwareActive || peersDisjoint)) {
      sessionId += 1;
      sessionStartMs = now;
      lastStopMs = 0;
    } else if (!isHardwareActive && wasHardwareActive) {
      lastStopMs = now;
      sessionStartMs = 0;
    }

    wasHardwareActive = isHardwareActive;
    lastActivePeerSet = activePeerSet;

    const peerSig = Array.from(activePeerSet).sort((a, b) => a - b).join(',');
    const emitKey = `${micActive ? 1 : 0}:${camActive ? 1 : 0}:${confirmedWebRTC ? 1 : 0}:${sessionId}:${peerSig}`;
    if (!force && emitKey === lastEmitKey) return;
    lastEmitKey = emitKey;

    try {
      window.postMessage(
        {
          __propioPortalSensor: true,
          micActive,
          camActive,
          confirmedWebRTC,
          sessionId,
          startMs: sessionStartMs,
          stopMs: lastStopMs,
          ts: now,
        },
        '*'
      );
    } catch {
      // Ignore postMessage failures
    }
  }

  function observeTrack(track) {
    if (!track || track.readyState === 'ended') return;
    trackedMediaTracks.add(track);
    if (!track.__propioHooked) {
      track.__propioHooked = true;
      if (typeof track.addEventListener === 'function') {
        track.addEventListener('ended', () => emitMediaState(false));
      }
    }
  }

  function observeStream(stream) {
    if (!stream || typeof stream.getTracks !== 'function') return;
    for (const track of stream.getTracks()) {
      observeTrack(track);
    }
    if (!stream.__propioHooked && typeof stream.addEventListener === 'function') {
      stream.__propioHooked = true;
      stream.addEventListener('addtrack', (ev) => {
        if (ev && ev.track) observeTrack(ev.track);
        emitMediaState(false);
      });
      stream.addEventListener('removetrack', () => emitMediaState(false));
    }
  }

  function attachPeerConnection(pc) {
    if (!pc) return;
    everSawPeerConnection = true;
    if (peerConnections.has(pc)) return;
    peerConnections.add(pc);
    getPeerId(pc);

    if (typeof pc.addEventListener === 'function') {
      const onChange = () => emitMediaState(false);
      pc.addEventListener('connectionstatechange', onChange);
      pc.addEventListener('iceconnectionstatechange', onChange);
      pc.addEventListener('signalingstatechange', onChange);
      pc.addEventListener('negotiationneeded', onChange);
      pc.addEventListener('track', (ev) => {
        if (ev && ev.track) observeTrack(ev.track);
        emitMediaState(false);
      });
    }
    emitMediaState(false);
  }

  // Hook Track stop
  if (typeof MediaStreamTrack !== 'undefined' && MediaStreamTrack.prototype) {
    const origStop = MediaStreamTrack.prototype.stop;
    MediaStreamTrack.prototype.stop = function wrappedStop(...args) {
      const res = origStop.apply(this, args);
      emitMediaState(false);
      return res;
    };
  }

  // Hook getUserMedia (for fallback observability and instant end/track signals)
  if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
    const origGetUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async function wrappedGetUserMedia(...args) {
      const stream = await origGetUserMedia(...args);
      observeStream(stream);
      emitMediaState(false);
      return stream;
    };
  }

  // Hook RTCPeerConnection prototype methods so even SDK-cached constructors are observed
  if (typeof window.RTCPeerConnection === 'function' && window.RTCPeerConnection.prototype) {
    const proto = window.RTCPeerConnection.prototype;

    for (const methodName of ['addTrack', 'addTransceiver', 'setLocalDescription']) {
      if (typeof proto[methodName] === 'function') {
        const origMethod = proto[methodName];
        proto[methodName] = function wrappedPeerMethod(...args) {
          attachPeerConnection(this);
          if (methodName === 'addTrack' && args[0]) observeTrack(args[0]);
          const res = origMethod.apply(this, args);
          if (res && typeof res.then === 'function') {
            res.then(() => emitMediaState(false), () => {});
          } else {
            emitMediaState(false);
          }
          return res;
        };
      }
    }

    if (typeof proto.close === 'function') {
      const origClose = proto.close;
      proto.close = function wrappedClose(...args) {
        const res = origClose.apply(this, args);
        peerConnections.delete(this);
        emitMediaState(false);
        return res;
      };
    }

    const OrigPeerConnection = window.RTCPeerConnection;
    const WrappedPeerConnection = function WrappedRTCPeerConnection(...args) {
      const pc = new OrigPeerConnection(...args);
      attachPeerConnection(pc);
      return pc;
    };
    WrappedPeerConnection.prototype = OrigPeerConnection.prototype;
    Object.setPrototypeOf(WrappedPeerConnection, OrigPeerConnection);
    window.RTCPeerConnection = WrappedPeerConnection;
  }

  if (typeof window.RTCRtpSender === 'function' && window.RTCRtpSender.prototype) {
    const origReplaceTrack = window.RTCRtpSender.prototype.replaceTrack;
    if (typeof origReplaceTrack === 'function') {
      window.RTCRtpSender.prototype.replaceTrack = function wrappedReplaceTrack(...args) {
        if (args[0]) observeTrack(args[0]);
        const res = origReplaceTrack.apply(this, args);
        if (res && typeof res.then === 'function') {
          res.then(() => emitMediaState(false), () => emitMediaState(false));
        } else {
          emitMediaState(false);
        }
        return res;
      };
    }
  }

  emitMediaState(true);
  setInterval(() => emitMediaState(true), 500);
})();
