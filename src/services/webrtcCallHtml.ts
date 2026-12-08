/**
 * Self-contained 1-on-1 WebRTC Audio/Video Call Bridge for Mobile WebView
 * Shares the exact same Firestore `webrtc_rooms/{roomID}` signaling schema as
 * Web `WebRtcFallbackRoom.tsx`, so Mobile<->Mobile and Mobile<->Web calls connect seamlessly
 * whenever ZegoCloud rejects room login (e.g. error code 1001004 / invalid appid).
 */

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
  </style>
</head>
<body>
  <div class="stage">
    <audio id="remoteAudio" autoplay playsinline></audio>
    <video id="remoteVideo" autoplay playsinline style="display:none;"></video>
    <div id="statusWrap" class="statusWrap">
      <div class="avatar">🔮</div>
      <div id="statusTitle" class="title">Connecting secure call room...</div>
      <div id="statusSub" class="sub"></div>
      <div id="errBox" class="err"></div>
    </div>
    <video id="localVideo" autoplay playsinline muted></video>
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

      var localVideo = document.getElementById('localVideo');
      var remoteVideo = document.getElementById('remoteVideo');
      var remoteAudio = document.getElementById('remoteAudio');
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
      var pollTimer = null;
      var stopped = false;
      var micMuted = false;
      var camOff = !IS_VIDEO;
      var facingMode = 'user';
      var offerEpoch = 0;
      var answeredEpoch = 0;
      var seenCands = {};
      var pendingIce = [];

      function showErr(msg) {
        errBox.textContent = msg;
        errBox.style.display = 'block';
      }

      function stopAll() {
        stopped = true;
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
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

      window.__apStopCallAudio = stopAll;
      window.addEventListener('pagehide', stopAll);
      window.addEventListener('beforeunload', stopAll);
      document.addEventListener('visibilitychange', function() {
        if (document.hidden && ROLE === 'customer') {
          // keep audio running if OS allows during active call unless host explicitly stops via __apStopCallAudio
        }
      });

      function roomUrl() {
        return FS_BASE + '/webrtc_rooms/' + encodeURIComponent(ROOM_ID) + '?key=' + FS_KEY;
      }

      function candUrl(sub) {
        return FS_BASE + '/webrtc_rooms/' + encodeURIComponent(ROOM_ID) + '/' + sub + '?key=' + FS_KEY;
      }

      function parseStr(v) { return v && v.stringValue !== undefined ? v.stringValue : ''; }
      function parseIntVal(v) { return v && (v.integerValue !== undefined || v.doubleValue !== undefined) ? Number(v.integerValue !== undefined ? v.integerValue : v.doubleValue) : 0; }

      function flushIce() {
        if (!pc || !pc.remoteDescription) return;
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
              seenCands[id] = true;
              var f = doc.fields || {};
              var ep = parseIntVal(f.epoch);
              if (offerEpoch && ep && ep !== offerEpoch) continue;
              var cand = {
                candidate: parseStr(f.candidate),
                sdpMid: parseStr(f.sdpMid),
                sdpMLineIndex: parseIntVal(f.sdpMLineIndex)
              };
              if (!cand.candidate) continue;
              if (pc && pc.remoteDescription) {
                try { pc.addIceCandidate(new RTCIceCandidate(cand)).catch(function(){}); } catch (e) {}
              } else {
                pendingIce.push(cand);
              }
            }
          }).catch(function(){});
      }

      async function boot() {
        try {
          try {
            localStream = await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
              video: IS_VIDEO ? { facingMode: facingMode } : false
            });
          } catch (e) {
            if (IS_VIDEO) {
              localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
              camOff = true;
            } else {
              throw e;
            }
          }
          if (stopped) { stopAll(); return; }

          if (IS_VIDEO && !camOff) {
            localVideo.srcObject = localStream;
            localVideo.style.display = 'block';
            camBtn.style.display = 'flex';
            flipBtn.style.display = 'flex';
          }

          pc = new RTCPeerConnection({
            iceServers: [
              { urls: 'stun:stun.l.google.com:19302' },
              { urls: 'stun:stun1.l.google.com:19302' },
              { urls: 'stun:stun2.l.google.com:19302' }
            ]
          });

          localStream.getTracks().forEach(function(t) { pc.addTrack(t, localStream); });

          var remoteStream = new MediaStream();
          pc.ontrack = function(ev) {
            if (ev.streams && ev.streams.length) {
              ev.streams.forEach(function(s) {
                s.getTracks().forEach(function(t) { remoteStream.addTrack(t); });
              });
            } else if (ev.track) {
              remoteStream.addTrack(ev.track);
            }
            remoteAudio.srcObject = remoteStream;
            remoteAudio.play && remoteAudio.play().catch(function(){});
            if (IS_VIDEO) {
              remoteVideo.srcObject = remoteStream;
              remoteVideo.style.display = 'block';
              remoteVideo.play && remoteVideo.play().catch(function(){});
              statusWrap.style.display = 'none';
            } else {
              statusTitle.textContent = 'Live Voice Consultation Active';
            }
          };

          pc.oniceconnectionstatechange = function() {
            var st = pc.iceConnectionState;
            if (st === 'connected' || st === 'completed') {
              if (IS_VIDEO) statusWrap.style.display = 'none';
              else statusTitle.textContent = 'Connected';
            } else if (st === 'disconnected' || st === 'failed') {
              statusTitle.textContent = 'Reconnecting stream...';
              statusWrap.style.display = 'block';
            }
          };

          pc.onicecandidate = function(ev) {
            if (!ev.candidate) return;
            sendIceCandidate(ROLE === 'customer' ? 'offerCandidates' : 'answerCandidates', ev.candidate);
          };

          if (ROLE === 'customer') {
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
              if (stopped) return;
              if (!pc.currentRemoteDescription) {
                fetch(roomUrl())
                  .then(function(r) { return r.ok ? r.json() : null; })
                  .then(async function(doc) {
                    var ansFields = doc && doc.fields && doc.fields.answer && doc.fields.answer.mapValue && doc.fields.answer.mapValue.fields;
                    if (!ansFields || pc.currentRemoteDescription) return;
                    var ansEpoch = parseIntVal(ansFields.epoch);
                    if (ansEpoch && ansEpoch !== offerEpoch) return;
                    var sdp = parseStr(ansFields.sdp);
                    var typ = parseStr(ansFields.type) || 'answer';
                    if (!sdp) return;
                    await pc.setRemoteDescription(new RTCSessionDescription({ type: typ, sdp: sdp }));
                    flushIce();
                  }).catch(function(){});
              }
              pollCandidates('answerCandidates');
            }, 1000);
          } else {
            statusTitle.textContent = 'Joining live customer stream...';
            pollTimer = setInterval(function() {
              if (stopped) return;
              fetch(roomUrl())
                .then(function(r) { return r.ok ? r.json() : null; })
                .then(async function(doc) {
                  var offFields = doc && doc.fields && doc.fields.offer && doc.fields.offer.mapValue && doc.fields.offer.mapValue.fields;
                  if (!offFields) return;
                  var ep = parseIntVal(offFields.epoch) || parseIntVal(doc.fields.epoch);
                  if (answeredEpoch && ep === answeredEpoch) return;
                  var sdp = parseStr(offFields.sdp);
                  var typ = parseStr(offFields.type) || 'offer';
                  if (!sdp) return;
                  answeredEpoch = ep || 1;
                  offerEpoch = answeredEpoch;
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
                }).catch(function(){});
              pollCandidates('offerCandidates');
            }, 1000);
          }
        } catch (err) {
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
        stopAll();
        try {
          window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'CALL_ENDED' }));
        } catch (e) {}
      });

      boot();
    })();
  </script>
</body>
</html>`;
}
