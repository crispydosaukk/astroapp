/**
 * Self-contained 1-on-1 WebRTC Audio/Video Call Bridge for Mobile WebView
 * Shares the exact same Firestore `webrtc_rooms/{roomID}` signaling schema as
 * Web `WebRtcFallbackRoom.tsx`, so Mobile<->Mobile and Mobile<->Web calls connect seamlessly
 * whenever ZegoCloud rejects room login (e.g. error code 1001004 / invalid appid).
 */

import { LIVE_BASE_URL } from '@/config/api';

const FIRESTORE_PROJECT_ID = 'astroparihar-85e2d';
const FIRESTORE_API_KEY = 'AIzaSyCXZ9S7Th0lpAVLMnZnRlgusCH1dPgF98g';
const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents`;

export const ZEGO_ERROR_DETECTOR_JS = `
(function() {
  if (window.__apZegoWatchInstalled) return;
  window.__apZegoWatchInstalled = true;
  var reported = false;
  function notifyFail(reason) {
    if (reported) return;
    reported = true;
    try {
      document.querySelectorAll('audio, video').forEach(function(el) {
        el.pause && el.pause();
        if (el.srcObject && el.srcObject.getTracks) {
          el.srcObject.getTracks().forEach(function(t) { t.stop(); });
        }
        el.srcObject = null;
      });
    } catch (e) {}
    try {
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'ZEGO_LOGIN_FAILED',
        reason: String(reason || '1001004')
      }));
    } catch (e) {}
  }
  try {
    var origErr = console.error;
    console.error = function() {
      try {
        var msg = Array.prototype.slice.call(arguments).map(function(a) {
          if (typeof a === 'string') return a;
          try { return JSON.stringify(a); } catch (e) { return ''; }
        }).join(' ');
        if (/1001004|20012|appid invalid|invalid appid/i.test(msg)) {
          notifyFail(msg.slice(0, 120));
        }
      } catch (e) {}
      return origErr.apply(console, arguments);
    };
  } catch (e) {}
  setInterval(function() {
    if (reported) return;
    try {
      var txt = (document.body && document.body.innerText) || '';
      if (/1001004|Login room Failed|invalid appid|Could not initialize the secure connection/i.test(txt)) {
        notifyFail('Zego dialog 1001004');
      }
    } catch (e) {}
  }, 350);
})();
true;
`;

export function buildWebRtcCallHtml(params: {
  roomID: string;
  role: 'customer' | 'astrologer';
  userName: string;
  isVideo: boolean;
}): string {
  const safeRoom = JSON.stringify(params.roomID || '');
  const safeRole = JSON.stringify(params.role || 'customer');
  const safeName = JSON.stringify(params.userName || 'User');
  const safeVideo = JSON.stringify(Boolean(params.isVideo));
  const safeBase = JSON.stringify(FIRESTORE_BASE);
  const safeKey = JSON.stringify(FIRESTORE_API_KEY);
  const safeApiBase = JSON.stringify(LIVE_BASE_URL);

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; background: #050811; color: #fff; font-family: system-ui, -apple-system, sans-serif; overflow: hidden; }
    .stage { position: relative; width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; background: radial-gradient(circle at top, #18233d 0%, #050811 75%); }
    #remoteVideo { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; background: #050811; }
    .statusWrap { position: relative; z-index: 5; text-align: center; padding: 24px; pointer-events: none; }
    .avatar { width: 92px; height: 92px; border-radius: 46px; margin: 0 auto 14px; background: rgba(201,168,76,0.18); border: 2px solid #C9A84C; display: flex; align-items: center; justify-content: center; font-size: 38px; }
    .title { font-size: 17px; font-weight: 800; color: #FFFFFF; }
    .sub { font-size: 12px; color: #CBD5E1; margin-top: 6px; }
    .err { margin-top: 12px; padding: 8px 12px; border-radius: 10px; background: rgba(239,68,68,0.2); border: 1px solid rgba(239,68,68,0.5); color: #FCA5A5; font-size: 11.5px; display: none; }
    #localVideo { position: absolute; right: 14px; bottom: 92px; width: 104px; height: 146px; border-radius: 16px; object-fit: cover; border: 2px solid #C9A84C; background: #0D1527; z-index: 10; box-shadow: 0 8px 24px rgba(0,0,0,0.6); display: none; }
    .controls { position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 14px; padding: 10px 18px; border-radius: 999px; background: rgba(10,14,26,0.82); border: 1px solid rgba(255,255,255,0.16); backdrop-filter: blur(10px); z-index: 20; }
    .btn { width: 46px; height: 46px; border-radius: 23px; border: none; color: #fff; font-size: 18px; background: rgba(255,255,255,0.16); display: flex; align-items: center; justify-content: center; cursor: pointer; }
    .btn.muted { background: #DC2626; }
    .btn.end { width: 58px; background: #DC2626; font-weight: 800; }
    #audioUnlockBtn { position: absolute; top: 16px; left: 50%; transform: translateX(-50%); z-index: 30; padding: 10px 18px; border-radius: 999px; border: 1px solid #C9A84C; background: rgba(201,168,76,0.95); color: #050811; font-size: 13px; font-weight: 800; display: none; box-shadow: 0 6px 18px rgba(0,0,0,0.45); cursor: pointer; }
  </style>
</head>
<body>
  <div class="stage">
    <audio id="remoteAudio" autoplay playsinline></audio>
    <video id="remoteVideo" autoplay playsinline webkit-playsinline style="display:none;"></video>
    <button id="audioUnlockBtn" type="button">🔊 Tap to Enable Call Audio</button>
    <div id="statusWrap" class="statusWrap">
      <div class="avatar">🔮</div>
      <div id="statusTitle" class="title">Connecting secure call room...</div>
      <div id="statusSub" class="sub"></div>
      <div id="errBox" class="err"></div>
    </div>
    <video id="localVideo" autoplay playsinline webkit-playsinline muted></video>
    <div class="controls">
      <button id="micBtn" class="btn" type="button" aria-label="Toggle Mute">🎙️</button>
      <button id="camBtn" class="btn" type="button" aria-label="Toggle Camera" style="display:none;">📷</button>
      <button id="flipBtn" class="btn" type="button" aria-label="Switch Camera" style="display:none;">🔄</button>
      <button id="endBtn" class="btn end" type="button" aria-label="End Call">📞</button>
    </div>
  </div>
  <script>
    (function() {
      var ROOM_ID = ${safeRoom};
      var ROLE = ${safeRole};
      var USER_NAME = ${safeName};
      var IS_VIDEO = ${safeVideo};
      var FS_BASE = ${safeBase};
      var FS_KEY = ${safeKey};
      var API_BASE = ${safeApiBase};

      var localVideo = document.getElementById('localVideo');
      var remoteVideo = document.getElementById('remoteVideo');
      var remoteAudio = document.getElementById('remoteAudio');
      var audioUnlockBtn = document.getElementById('audioUnlockBtn');
      var statusWrap = document.getElementById('statusWrap');
      var statusTitle = document.getElementById('statusTitle');
      var statusSub = document.getElementById('statusSub');
      var errBox = document.getElementById('errBox');
      var micBtn = document.getElementById('micBtn');
      var camBtn = document.getElementById('camBtn');
      var flipBtn = document.getElementById('flipBtn');
      var endBtn = document.getElementById('endBtn');

      statusSub.textContent = USER_NAME + ' • Room ' + ROOM_ID;

      var pc = null;
      var localStream = null;
      var remoteStream = null;
      var pollTimer = null;
      var keepAliveTimer = null;
      var watchdogTimer = null;
      var disconnectedTimer = null;
      var wakeLockSentinel = null;
      var audioKeepAliveCtx = null;
      var dataChannel = null;
      var stopped = false;
      var ending = false;
      var micMuted = false;
      var camOff = !IS_VIDEO;
      var facingMode = 'user';
      var offerEpoch = 0;
      var answeredEpoch = 0;
      var appliedAnswerEpoch = 0;
      var lastRestartReqAt = 0;
      var isRestartingIce = false;
      var iceRestartCount = 0;
      var lastIceRestartAt = 0;
      var pollFetchInFlight = false;
      var connectedAtMs = 0;
      var hadInboundMedia = false;
      var lastFlowOkAt = 0;
      var lastInboundAudioBytes = -1;
      var lastOutboundAudioBytes = -1;
      var inboundStallTicks = 0;
      var outboundStallTicks = 0;
      var micRecovering = false;
      var seenCands = {};
      var pendingIce = [];
      var futureIceByEpoch = {};

      function showErr(msg) {
        errBox.textContent = msg;
        errBox.style.display = 'block';
      }

      async function acquireWakeLock() {
        try {
          if (navigator.wakeLock && navigator.wakeLock.request && !wakeLockSentinel) {
            wakeLockSentinel = await navigator.wakeLock.request('screen');
            wakeLockSentinel.addEventListener && wakeLockSentinel.addEventListener('release', function() {
              wakeLockSentinel = null;
            });
          }
        } catch (e) {}
      }

      function startAudioContextKeepAlive() {
        try {
          var Ctx = window.AudioContext || window.webkitAudioContext;
          if (!Ctx || audioKeepAliveCtx) return;
          audioKeepAliveCtx = new Ctx();
          var osc = audioKeepAliveCtx.createOscillator();
          var gain = audioKeepAliveCtx.createGain();
          gain.gain.value = 0.00001;
          osc.frequency.value = 30;
          osc.connect(gain);
          gain.connect(audioKeepAliveCtx.destination);
          osc.start();
          if (audioKeepAliveCtx.state === 'suspended' && audioKeepAliveCtx.resume) {
            audioKeepAliveCtx.resume().catch(function(){});
          }
        } catch (e) {}
      }

      function attemptPlayMedia() {
        try {
          if (audioKeepAliveCtx && audioKeepAliveCtx.state === 'suspended' && audioKeepAliveCtx.resume) {
            audioKeepAliveCtx.resume().catch(function(){});
          }
        } catch (e) {}
        var targetEl = IS_VIDEO ? remoteVideo : remoteAudio;
        if (!targetEl || !targetEl.srcObject) return;
        try {
          targetEl.muted = false;
          targetEl.volume = 1.0;
          var p = targetEl.play && targetEl.play();
          if (p && typeof p.then === 'function') {
            p.then(function() {
              if (audioUnlockBtn) audioUnlockBtn.style.display = 'none';
            }).catch(function() {
              if (audioUnlockBtn) audioUnlockBtn.style.display = 'block';
            });
          }
        } catch (e) {
          if (audioUnlockBtn) audioUnlockBtn.style.display = 'block';
        }
      }

      function installIosAudioUnlock() {
        var onUnlockGesture = function() {
          startAudioContextKeepAlive();
          attemptPlayMedia();
        };
        document.addEventListener('touchstart', onUnlockGesture, { passive: true });
        document.addEventListener('pointerdown', onUnlockGesture, { passive: true });
        document.addEventListener('click', onUnlockGesture, { passive: true });
        if (audioUnlockBtn) {
          audioUnlockBtn.addEventListener('click', onUnlockGesture);
        }
      }
      installIosAudioUnlock();

      function stopAll() {
        stopped = true;
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (keepAliveTimer) { clearInterval(keepAliveTimer); keepAliveTimer = null; }
        if (watchdogTimer) { clearInterval(watchdogTimer); watchdogTimer = null; }
        if (disconnectedTimer) { clearTimeout(disconnectedTimer); disconnectedTimer = null; }
        try {
          if (wakeLockSentinel && wakeLockSentinel.release) {
            wakeLockSentinel.release().catch(function(){});
            wakeLockSentinel = null;
          }
        } catch (e) {}
        try {
          if (audioKeepAliveCtx && audioKeepAliveCtx.close) {
            audioKeepAliveCtx.close().catch(function(){});
            audioKeepAliveCtx = null;
          }
        } catch (e) {}
        try {
          if (dataChannel) { dataChannel.close(); dataChannel = null; }
        } catch (e) {}
        try {
          if (localStream) {
            localStream.getTracks().forEach(function(t) { t.stop(); });
            localStream = null;
          }
        } catch (e) {}
        try {
          if (pc) { pc.close(); pc = null; }
        } catch (e) {}
        try {
          localVideo.srcObject = null;
          remoteVideo.srcObject = null;
          remoteAudio.srcObject = null;
        } catch (e) {}
      }

      function roomUrl() {
        return FS_BASE + '/webrtc_rooms/' + encodeURIComponent(ROOM_ID) + '?key=' + FS_KEY;
      }

      function candUrl(sub) {
        return FS_BASE + '/webrtc_rooms/' + encodeURIComponent(ROOM_ID) + '/' + sub + '?key=' + FS_KEY;
      }

      function parseStr(v) { return v && v.stringValue !== undefined ? v.stringValue : ''; }
      function parseIntVal(v) { return v && (v.integerValue !== undefined || v.doubleValue !== undefined) ? Number(v.integerValue !== undefined ? v.integerValue : v.doubleValue) : 0; }

      function sendEndedSignalToRoom() {
        if (!ROOM_ID) return;
        try {
          fetch(
            FS_BASE + '/webrtc_rooms/' + encodeURIComponent(ROOM_ID) + '?updateMask.fieldPaths=status&updateMask.fieldPaths=endedBy&updateMask.fieldPaths=endedAt&key=' + FS_KEY,
            {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              keepalive: true,
              body: JSON.stringify({
                fields: {
                  status: { stringValue: 'ended' },
                  endedBy: { stringValue: ROLE },
                  endedAt: { stringValue: new Date().toISOString() }
                }
              })
            }
          ).catch(function(){});
        } catch (e) {}
      }

      function handlePeerEnded(endedBy) {
        if (ending || stopped) return;
        ending = true;
        var who = endedBy === 'customer' ? 'Customer' : endedBy === 'astrologer' ? 'Astrologer' : 'Other participant';
        statusTitle.textContent = 'Call ended by ' + who;
        statusWrap.style.display = 'block';
        stopAll();
        try {
          window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'PEER_ENDED',
            endedBy: endedBy || (ROLE === 'customer' ? 'astrologer' : 'customer')
          }));
        } catch (e) {}
      }

      window.__apStopCallAudio = stopAll;
      window.__apNotifyAndStopCall = function(who) {
        if (ending || stopped) { stopAll(); return; }
        ending = true;
        try {
          if (dataChannel && dataChannel.readyState === 'open') {
            dataChannel.send(JSON.stringify({ t: 'CALL_ENDED', endedBy: who || ROLE }));
          }
        } catch (e) {}
        sendEndedSignalToRoom();
        stopAll();
      };
      window.addEventListener('pagehide', stopAll);
      window.addEventListener('beforeunload', stopAll);
      document.addEventListener('visibilitychange', function() {
        if (!document.hidden && !stopped) {
          acquireWakeLock();
          if (audioKeepAliveCtx && audioKeepAliveCtx.state === 'suspended' && audioKeepAliveCtx.resume) {
            audioKeepAliveCtx.resume().catch(function(){});
          }
        }
      });

      function flushIce() {
        if (!pc || !pc.remoteDescription) return;
        var keys = Object.keys(futureIceByEpoch);
        for (var ki = 0; ki < keys.length; ki++) {
          var kNum = Number(keys[ki]);
          if (offerEpoch && kNum > 0 && kNum < offerEpoch) {
            delete futureIceByEpoch[keys[ki]];
          }
        }
        var flushKeys = offerEpoch ? [String(offerEpoch), '0'] : ['0'];
        for (var fk = 0; fk < flushKeys.length; fk++) {
          var buffered = futureIceByEpoch[flushKeys[fk]];
          if (buffered && buffered.length) {
            delete futureIceByEpoch[flushKeys[fk]];
            for (var j = 0; j < buffered.length; j++) {
              seenCands[buffered[j].id] = true;
              pendingIce.push(buffered[j].cand);
            }
          }
        }
        while (pendingIce.length > 0) {
          var c = pendingIce.shift();
          try { pc.addIceCandidate(new RTCIceCandidate(c)).catch(function(){}); } catch (e) {}
        }
      }

      function sendIceCandidate(sub, cand) {
        if (!cand || stopped) return;
        fetch(candUrl(sub), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fields: {
              candidate: { stringValue: String(cand.candidate || '') },
              sdpMid: { stringValue: String(cand.sdpMid || '') },
              sdpMLineIndex: { integerValue: String(cand.sdpMLineIndex != null ? cand.sdpMLineIndex : 0) },
              epoch: { integerValue: String(offerEpoch || 0) }
            }
          })
        }).catch(function(){});
      }

      function pollCandidates(sub) {
        fetch(candUrl(sub) + '&pageSize=100')
          .then(function(r) { return r.ok ? r.json() : null; })
          .then(function(data) {
            if (!data || !Array.isArray(data.documents) || stopped) return;
            for (var i = 0; i < data.documents.length; i++) {
              var doc = data.documents[i];
              var id = (doc.name || '').split('/').pop();
              if (!id || seenCands[id]) continue;
              var f = doc.fields || {};
              var ep = parseIntVal(f.epoch);
              var cand = {
                candidate: parseStr(f.candidate),
                sdpMid: parseStr(f.sdpMid),
                sdpMLineIndex: parseIntVal(f.sdpMLineIndex)
              };
              if (!cand.candidate) {
                seenCands[id] = true;
                continue;
              }
              if (offerEpoch && ep && ep < offerEpoch) {
                seenCands[id] = true;
                continue;
              }
              if (!pc || !pc.remoteDescription || !offerEpoch || (ep && ep !== offerEpoch)) {
                var fKey = String(ep || 0);
                if (!futureIceByEpoch[fKey]) futureIceByEpoch[fKey] = [];
                var dup = false;
                for (var k = 0; k < futureIceByEpoch[fKey].length; k++) {
                  if (futureIceByEpoch[fKey][k].id === id) { dup = true; break; }
                }
                if (!dup) futureIceByEpoch[fKey].push({ id: id, cand: cand });
                continue;
              }
              seenCands[id] = true;
              try { pc.addIceCandidate(new RTCIceCandidate(cand)).catch(function(){}); } catch (e) {}
            }
          }).catch(function(){});
      }

      async function fetchDynamicIceServers() {
        var base = [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'stun:stun2.l.google.com:19302' },
          { urls: 'stun:stun3.l.google.com:19302' },
          { urls: 'stun:stun4.l.google.com:19302' },
          { urls: 'stun:global.stun.twilio.com:3478' },
          { urls: 'stun:stun.cloudflare.com:3478' }
        ];
        try {
          if (API_BASE) {
            var ctrl0 = typeof AbortController !== 'undefined' ? new AbortController() : null;
            var t0 = ctrl0 ? setTimeout(function() { ctrl0.abort(); }, 1600) : null;
            var r0 = await fetch(API_BASE + '/api/ice-servers', ctrl0 ? { signal: ctrl0.signal } : undefined);
            if (t0) clearTimeout(t0);
            if (r0 && r0.ok) {
              var j0 = await r0.json();
              if (j0 && Array.isArray(j0.iceServers) && j0.iceServers.length > 0) {
                return j0.iceServers.concat(base);
              }
            }
          }
        } catch (e) {}
        try {
          var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          var t = ctrl ? setTimeout(function() { ctrl.abort(); }, 1500) : null;
          var res = await fetch(FS_BASE + '/settings/general?key=' + FS_KEY, ctrl ? { signal: ctrl.signal } : undefined);
          if (t) clearTimeout(t);
          if (res && res.ok) {
            var json = await res.json();
            var rawIce = json && json.fields && json.fields.webrtcIceServers && json.fields.webrtcIceServers.stringValue;
            if (rawIce) {
              var parsed = JSON.parse(rawIce);
              if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed.concat(base);
              }
            }
          }
        } catch (e) {}
        return base;
      }

      async function performCustomerIceRestart() {
        var now = Date.now();
        if (
          stopped ||
          ending ||
          !pc ||
          ROLE !== 'customer' ||
          isRestartingIce ||
          iceRestartCount >= 8 ||
          now - lastIceRestartAt < 8000
        ) {
          return;
        }
        isRestartingIce = true;
        lastIceRestartAt = now;
        iceRestartCount += 1;
        try {
          var nextEpoch = Date.now();
          if (nextEpoch <= offerEpoch) nextEpoch = offerEpoch + 1;
          offerEpoch = nextEpoch;
          pendingIce = [];
          var offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: IS_VIDEO,
            iceRestart: true
          });
          await pc.setLocalDescription(offer);
          await fetch(roomUrl(), {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fields: {
                roomID: { stringValue: ROOM_ID },
                epoch: { integerValue: String(offerEpoch) },
                customerName: { stringValue: USER_NAME },
                status: { stringValue: 'active' },
                offer: {
                  mapValue: {
                    fields: {
                      type: { stringValue: offer.type },
                      sdp: { stringValue: offer.sdp },
                      epoch: { integerValue: String(offerEpoch) }
                    }
                  }
                },
                answer: { nullValue: null }
              }
            })
          });
        } catch (e) {
          isRestartingIce = false;
        }
      }

      function requestIceRestart() {
        if (stopped || ending || !pc) return;
        if (ROLE === 'customer') {
          performCustomerIceRestart();
          return;
        }
        // Astrologer asks Customer offerer cleanly over DataChannel and Firestore
        try {
          if (dataChannel && dataChannel.readyState === 'open') {
            dataChannel.send(JSON.stringify({ t: 'NEED_ICE_RESTART', ts: Date.now() }));
          }
        } catch (e) {}
        try {
          fetch(
            FS_BASE + '/webrtc_rooms/' + encodeURIComponent(ROOM_ID) + '?updateMask.fieldPaths=restartRequestedAt&key=' + FS_KEY,
            {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fields: {
                  restartRequestedAt: { integerValue: String(Date.now()) }
                }
              })
            }
          ).catch(function(){});
        } catch (e) {}
      }

      async function recoverMicTrackIfEnded() {
        if (stopped || ending || micMuted || micRecovering || !pc) return;
        var curAudio = localStream && localStream.getAudioTracks ? localStream.getAudioTracks()[0] : null;
        if (curAudio && curAudio.readyState === 'live') {
          if (!curAudio.enabled) curAudio.enabled = true;
          return;
        }
        micRecovering = true;
        try {
          var freshStream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: false
          });
          var freshTrack = freshStream && freshStream.getAudioTracks ? freshStream.getAudioTracks()[0] : null;
          if (!freshTrack || stopped || ending || !pc) return;
          freshTrack.enabled = !micMuted;
          if (localStream) {
            if (curAudio) {
              try { localStream.removeTrack(curAudio); curAudio.stop(); } catch (e) {}
            }
            localStream.addTrack(freshTrack);
          } else {
            localStream = freshStream;
          }
          var audioSender = pc.getSenders().find(function(s) {
            return s.track ? s.track.kind === 'audio' : true;
          });
          if (audioSender && audioSender.replaceTrack) {
            await audioSender.replaceTrack(freshTrack);
          } else {
            pc.addTrack(freshTrack, localStream);
          }
        } catch (e) {
        } finally {
          micRecovering = false;
        }
      }

      function startMediaAndRtpWatchdog() {
        if (watchdogTimer) clearInterval(watchdogTimer);
        watchdogTimer = setInterval(async function() {
          if (stopped || ending || !pc) return;
          try {
            if (audioKeepAliveCtx && audioKeepAliveCtx.state === 'suspended' && audioKeepAliveCtx.resume) {
              audioKeepAliveCtx.resume().catch(function(){});
            }
          } catch (e) {}

          try {
            if (remoteStream && remoteStream.getAudioTracks) {
              remoteStream.getAudioTracks().forEach(function(t) {
                if (!t.enabled) t.enabled = true;
              });
              var targetEl = IS_VIDEO ? remoteVideo : remoteAudio;
              if (targetEl) {
                if (targetEl.srcObject !== remoteStream) {
                  targetEl.srcObject = remoteStream;
                }
                if (targetEl.muted) targetEl.muted = false;
                if (targetEl.volume < 1) targetEl.volume = 1.0;
                if (targetEl.paused) {
                  attemptPlayMedia();
                }
              }
            }
          } catch (e) {}

          recoverMicTrackIfEnded();

          try {
            if (!pc.getStats) return;
            var stats = await pc.getStats();
            if (stopped || ending || !pc) return;
            var inBytes = 0;
            var outBytes = 0;
            var hasIn = false;
            var hasOut = false;
            stats.forEach(function(report) {
              if (!report) return;
              var k = report.kind || report.mediaType;
              if (report.type === 'inbound-rtp' && k === 'audio') {
                hasIn = true;
                inBytes += Number(report.bytesReceived || 0);
              } else if (report.type === 'outbound-rtp' && k === 'audio') {
                hasOut = true;
                outBytes += Number(report.bytesSent || 0);
              }
            });

            var now = Date.now();
            if (hasIn && inBytes > 0) hadInboundMedia = true;

            if (hasIn && lastInboundAudioBytes >= 0) {
              if (inBytes > lastInboundAudioBytes) {
                inboundStallTicks = 0;
                lastFlowOkAt = now;
              } else if (hadInboundMedia) {
                inboundStallTicks += 1;
              }
            }
            if (hasIn) lastInboundAudioBytes = inBytes;

            if (hasOut && lastOutboundAudioBytes >= 0) {
              if (outBytes > lastOutboundAudioBytes) {
                outboundStallTicks = 0;
                lastFlowOkAt = now;
              } else if (!micMuted && connectedAtMs && now - connectedAtMs > 6000) {
                outboundStallTicks += 1;
              }
            }
            if (hasOut) lastOutboundAudioBytes = outBytes;

            if (lastFlowOkAt && now - lastFlowOkAt < 4000 && iceRestartCount > 0 && now - lastIceRestartAt > 15000) {
              iceRestartCount = 0;
            }

            // If audio RTP freezes for 6s+ (3 x 2s ticks), re-kick media playback and recover ICE path cleanly
            if ((inboundStallTicks >= 3 || outboundStallTicks >= 3) && (hadInboundMedia || (connectedAtMs && now - connectedAtMs > 10000))) {
              inboundStallTicks = 0;
              outboundStallTicks = 0;
              attemptPlayMedia();
              requestIceRestart();
            }
          } catch (e) {}
        }, 2000);
      }

      function attachDataChannel(ch) {
        if (!ch) return;
        dataChannel = ch;
        ch.onopen = function() {
          if (keepAliveTimer) clearInterval(keepAliveTimer);
          keepAliveTimer = setInterval(function() {
            if (stopped || ending) return;
            try {
              if (dataChannel && dataChannel.readyState === 'open') {
                dataChannel.send(JSON.stringify({ t: 'ping', ts: Date.now() }));
              }
            } catch (e) {}
          }, 4000);
        };
        ch.onmessage = function(ev) {
          try {
            var msg = JSON.parse(ev.data || '{}');
            if (msg.t === 'CALL_ENDED') {
              handlePeerEnded(msg.endedBy);
            } else if (msg.t === 'NEED_ICE_RESTART' && ROLE === 'customer') {
              performCustomerIceRestart();
            }
          } catch (e) {}
        };
        ch.onclose = function() {
          if (stopped || ending) return;
          fetch(roomUrl())
            .then(function(r) { return r.ok ? r.json() : null; })
            .then(function(doc) {
              if (!doc || !doc.fields || stopped || ending) return;
              if (parseStr(doc.fields.status) === 'ended') {
                var whoEnded = parseStr(doc.fields.endedBy);
                if (!whoEnded || whoEnded !== ROLE) handlePeerEnded(whoEnded);
              }
            })
            .catch(function(){});
        };
      }

      async function getMediaWithFallback() {
        statusTitle.textContent = 'Requesting camera & microphone...';
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('WebRTC mediaDevices unavailable in this browser');
        }
        function raceTimeout(promise, ms) {
          return Promise.race([
            promise,
            new Promise(function(_, reject) {
              setTimeout(function() { reject(new Error('Camera/Mic timed out')); }, ms);
            })
          ]);
        }
        try {
          return await raceTimeout(
            navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
              video: IS_VIDEO ? { facingMode: facingMode } : false
            }),
            20000
          );
        } catch (firstErr) {
          if (IS_VIDEO) {
            camOff = true;
            statusTitle.textContent = 'Camera busy — connecting audio...';
            return await raceTimeout(
              navigator.mediaDevices.getUserMedia({ audio: true, video: false }),
              15000
            );
          }
          throw firstErr;
        }
      }

      async function boot() {
        try {
          if (typeof RTCPeerConnection === 'undefined') {
            throw new Error('RTCPeerConnection is not supported');
          }
          acquireWakeLock();
          localStream = await getMediaWithFallback();
          if (stopped) { stopAll(); return; }
          startAudioContextKeepAlive();

          var hasVideoTrack = localStream.getVideoTracks && localStream.getVideoTracks().length > 0;
          if (IS_VIDEO && hasVideoTrack && !camOff) {
            localVideo.srcObject = localStream;
            localVideo.style.display = 'block';
            camBtn.style.display = 'flex';
            flipBtn.style.display = 'flex';
          }

          var iceServers = await fetchDynamicIceServers();
          if (stopped) { stopAll(); return; }

          pc = new RTCPeerConnection({
            iceServers: iceServers,
            iceCandidatePoolSize: 4,
            bundlePolicy: 'max-bundle',
            rtcpMuxPolicy: 'require'
          });

          if (ROLE === 'customer') {
            attachDataChannel(pc.createDataChannel('keepalive', { ordered: true }));
          } else {
            pc.ondatachannel = function(ev) {
              if (ev && ev.channel) attachDataChannel(ev.channel);
            };
          }

          localStream.getTracks().forEach(function(t) { pc.addTrack(t, localStream); });

          remoteStream = new MediaStream();
          pc.ontrack = function(ev) {
            var addUnique = function(t) {
              if (!t) return;
              if (t.kind === 'audio') t.enabled = true;
              var exists = remoteStream.getTracks().some(function(rt) { return rt.id === t.id; });
              if (!exists) remoteStream.addTrack(t);
            };
            if (ev.streams && ev.streams.length) {
              ev.streams.forEach(function(s) {
                s.getTracks().forEach(addUnique);
              });
            } else if (ev.track) {
              addUnique(ev.track);
            }
            if (IS_VIDEO) {
              remoteAudio.muted = true;
              remoteAudio.pause && remoteAudio.pause();
              remoteAudio.srcObject = null;
              remoteVideo.muted = false;
              remoteVideo.volume = 1.0;
              remoteVideo.srcObject = remoteStream;
              remoteVideo.style.display = 'block';
              statusWrap.style.display = 'none';
            } else {
              remoteAudio.muted = false;
              remoteAudio.volume = 1.0;
              remoteAudio.srcObject = remoteStream;
              statusTitle.textContent = 'Live Voice Consultation Active';
            }
            attemptPlayMedia();
          };

          function handleStateChange(st) {
            if (stopped || ending) return;
            if (st === 'connected' || st === 'completed') {
              if (disconnectedTimer) { clearTimeout(disconnectedTimer); disconnectedTimer = null; }
              if (!connectedAtMs) connectedAtMs = Date.now();
              lastFlowOkAt = Date.now();
              isRestartingIce = false;
              if (IS_VIDEO) statusWrap.style.display = 'none';
              else statusTitle.textContent = 'Connected';
              attemptPlayMedia();
            } else if (st === 'disconnected') {
              if (!disconnectedTimer) {
                disconnectedTimer = setTimeout(function() {
                  disconnectedTimer = null;
                  if (stopped || ending || !pc) return;
                  var curIce = pc.iceConnectionState;
                  if (curIce === 'disconnected' || curIce === 'failed') {
                    statusTitle.textContent = 'Reconnecting stream...';
                    statusWrap.style.display = 'block';
                    requestIceRestart();
                  }
                }, 3500);
              }
            } else if (st === 'failed') {
              if (disconnectedTimer) { clearTimeout(disconnectedTimer); disconnectedTimer = null; }
              statusTitle.textContent = 'Reconnecting stream...';
              statusWrap.style.display = 'block';
              requestIceRestart();
            }
          }

          pc.oniceconnectionstatechange = function() {
            if (pc) handleStateChange(pc.iceConnectionState);
          };
          pc.onconnectionstatechange = function() {
            if (pc && (pc.connectionState === 'connected' || pc.connectionState === 'failed')) {
              handleStateChange(pc.connectionState);
            }
          };

          pc.onicecandidate = function(ev) {
            if (!ev.candidate) return;
            sendIceCandidate(ROLE === 'customer' ? 'offerCandidates' : 'answerCandidates', ev.candidate);
          };

          startMediaAndRtpWatchdog();

          if (ROLE === 'customer') {
            try {
              var existingRes = await fetch(roomUrl());
              if (existingRes && existingRes.ok) {
                var existingDoc = await existingRes.json();
                var existingSt = existingDoc && existingDoc.fields && parseStr(existingDoc.fields.status);
                var existingEndedBy = existingDoc && existingDoc.fields && parseStr(existingDoc.fields.endedBy);
                if (existingSt === 'ended' && existingEndedBy !== ROLE) {
                  handlePeerEnded(existingEndedBy);
                  return;
                }
              }
            } catch (e) {}
            offerEpoch = Date.now();
            statusTitle.textContent = 'Waiting for astrologer to join...';
            var offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: IS_VIDEO });
            await pc.setLocalDescription(offer);
            await fetch(roomUrl(), {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                fields: {
                  roomID: { stringValue: ROOM_ID },
                  epoch: { integerValue: String(offerEpoch) },
                  customerName: { stringValue: USER_NAME },
                  status: { stringValue: 'active' },
                  offer: {
                    mapValue: {
                      fields: {
                        type: { stringValue: offer.type },
                        sdp: { stringValue: offer.sdp },
                        epoch: { integerValue: String(offerEpoch) }
                      }
                    }
                  },
                  answer: { nullValue: null }
                }
              })
            });

            pollTimer = setInterval(function() {
              if (stopped || ending || pollFetchInFlight) return;
              pollFetchInFlight = true;
              fetch(roomUrl())
                .then(function(r) { return r.ok ? r.json() : null; })
                .then(async function(doc) {
                  if (!doc || !doc.fields || stopped || ending) return;
                  var roomSt = parseStr(doc.fields.status);
                  if (roomSt === 'ended') {
                    var whoEnded = parseStr(doc.fields.endedBy);
                    if (!whoEnded || whoEnded !== ROLE) {
                      handlePeerEnded(whoEnded);
                      return;
                    }
                  }
                  var reqRestartAt = parseIntVal(doc.fields.restartRequestedAt);
                  if (reqRestartAt && reqRestartAt > lastRestartReqAt) {
                    lastRestartReqAt = reqRestartAt;
                    performCustomerIceRestart();
                    return;
                  }
                  var ansFields = doc.fields.answer && doc.fields.answer.mapValue && doc.fields.answer.mapValue.fields;
                  if (!ansFields) return;
                  var ansEpoch = parseIntVal(ansFields.epoch) || offerEpoch;
                  if (ansEpoch !== offerEpoch || appliedAnswerEpoch === ansEpoch) return;
                  var sdp = parseStr(ansFields.sdp);
                  var typ = parseStr(ansFields.type) || 'answer';
                  if (!sdp) return;
                  appliedAnswerEpoch = ansEpoch;
                  isRestartingIce = false;
                  await pc.setRemoteDescription(new RTCSessionDescription({ type: typ, sdp: sdp }));
                  flushIce();
                }).catch(function(){}).finally(function() { pollFetchInFlight = false; });
              pollCandidates('answerCandidates');
            }, 1200);
          } else {
            statusTitle.textContent = 'Joining live customer stream...';
            pollTimer = setInterval(function() {
              if (stopped || ending || pollFetchInFlight) return;
              pollFetchInFlight = true;
              fetch(roomUrl())
                .then(function(r) { return r.ok ? r.json() : null; })
                .then(async function(doc) {
                  if (!doc || !doc.fields || stopped || ending) return;
                  var roomSt = parseStr(doc.fields.status);
                  if (roomSt === 'ended') {
                    var whoEnded = parseStr(doc.fields.endedBy);
                    if (!whoEnded || whoEnded !== ROLE) {
                      handlePeerEnded(whoEnded);
                      return;
                    }
                  }
                  var offFields = doc.fields.offer && doc.fields.offer.mapValue && doc.fields.offer.mapValue.fields;
                  if (!offFields) return;
                  var ep = parseIntVal(offFields.epoch) || parseIntVal(doc.fields.epoch);
                  if (answeredEpoch && ep <= answeredEpoch) return;
                  var sdp = parseStr(offFields.sdp);
                  var typ = parseStr(offFields.type) || 'offer';
                  if (!sdp) return;
                  answeredEpoch = ep || 1;
                  offerEpoch = answeredEpoch;
                  pendingIce = [];
                  await pc.setRemoteDescription(new RTCSessionDescription({ type: typ, sdp: sdp }));
                  var answer = await pc.createAnswer();
                  await pc.setLocalDescription(answer);
                  await fetch(
                    FS_BASE + '/webrtc_rooms/' + encodeURIComponent(ROOM_ID) + '?updateMask.fieldPaths=answer&updateMask.fieldPaths=astrologerName&key=' + FS_KEY,
                    {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        fields: {
                          astrologerName: { stringValue: USER_NAME },
                          answer: {
                            mapValue: {
                              fields: {
                                type: { stringValue: answer.type },
                                sdp: { stringValue: answer.sdp },
                                epoch: { integerValue: String(offerEpoch) }
                              }
                            }
                          }
                        }
                      })
                    }
                  );
                  flushIce();
                }).catch(function(){}).finally(function() { pollFetchInFlight = false; });
              pollCandidates('offerCandidates');
            }, 1200);
          }
        } catch (err) {
          statusTitle.textContent = 'Unable to access microphone/camera';
          showErr((err && err.message) || 'Camera/Microphone access failed');
        }
      }

      micBtn.addEventListener('click', function() {
        micMuted = !micMuted;
        if (localStream) localStream.getAudioTracks().forEach(function(t) { t.enabled = !micMuted; });
        micBtn.className = micMuted ? 'btn muted' : 'btn';
        micBtn.textContent = micMuted ? '🔇' : '🎙️';
      });

      camBtn.addEventListener('click', function() {
        camOff = !camOff;
        if (localStream) localStream.getVideoTracks().forEach(function(t) { t.enabled = !camOff; });
        camBtn.className = camOff ? 'btn muted' : 'btn';
        localVideo.style.display = camOff ? 'none' : 'block';
      });

      flipBtn.addEventListener('click', async function() {
        if (!IS_VIDEO || !localStream || !pc) return;
        var nextFacing = facingMode === 'user' ? 'environment' : 'user';
        try {
          var s2 = await navigator.mediaDevices.getUserMedia({ video: { facingMode: nextFacing } });
          var nt = s2.getVideoTracks()[0];
          if (!nt) return;
          var ot = localStream.getVideoTracks()[0];
          var sender = pc.getSenders().find(function(s) { return s.track && s.track.kind === 'video'; });
          if (sender) await sender.replaceTrack(nt);
          if (ot) { localStream.removeTrack(ot); ot.stop(); }
          localStream.addTrack(nt);
          localVideo.srcObject = localStream;
          facingMode = nextFacing;
        } catch (e) {}
      });

      endBtn.addEventListener('click', function() {
        if (ending) return;
        ending = true;
        try {
          if (dataChannel && dataChannel.readyState === 'open') {
            dataChannel.send(JSON.stringify({ t: 'CALL_ENDED', endedBy: ROLE }));
          }
        } catch (e) {}
        sendEndedSignalToRoom();
        stopAll();
        try {
          window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'CALL_ENDED', endedBy: ROLE }));
        } catch (e) {}
      });

      boot();
    })();
  </script>
</body>
</html>`;
}
