/**
 * The live class picture: a small page that receives the teacher's camera or screen and voice (WebRTC), as the
 * old page's player did (live.html onOffer). It has no sign-in and makes no requests of its own: the app polls
 * the class and passes the teacher's connection messages in, and sends this page's answers back out.
 *
 * In:  {type:'config', iceServers, relay} · {type:'offer', payload} · {type:'ice', payload} · {type:'close'} · {type:'sound', on}
 * Out: {type:'answer', payload} · {type:'ice', payload} · {type:'status', pc, media, muted}
 */
export const PLAYER_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{height:100%;background:#0F1626;overflow:hidden}
video{width:100%;height:100%;object-fit:contain;background:#0F1626;display:block}
</style></head><body>
<video id="v" autoplay playsinline muted disablepictureinpicture controlslist="nodownload"></video>
<script>
(function () {
  var RTC = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
  var pc = null, queue = [], seq = 0, media = false, wantSound = true;
  var v = document.getElementById('v');
  function out(m) { var s = JSON.stringify(m); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else if (window.parent !== window) window.parent.postMessage(s, '*'); }
  // connected? (older Android WebViews only have iceConnectionState)
  function pcState() {
    if (!pc) return 'none';
    if (pc.connectionState) return pc.connectionState;
    var i = pc.iceConnectionState;
    return i === 'completed' ? 'connected' : i === 'checking' ? 'connecting' : i;
  }
  function status() { out({ type: 'status', pc: pcState(), media: media, muted: v.muted }); }
  function closePc(keepQueue) {
    if (pc) { try { pc.close(); } catch (e) {} }
    pc = null; media = false; if (!keepQueue) queue = [];
    v.srcObject = null;
  }
  function play() {
    v.muted = !wantSound;
    v.play().then(status).catch(function () { v.muted = true; v.play().catch(function () {}); status(); });
  }
  async function onOffer(offer) {
    var my = ++seq;
    closePc(true);                       // keep candidates that came in just before this offer
    var p = new RTCPeerConnection(RTC);
    pc = p;
    var stale = function () { return seq !== my; };
    p.ontrack = function (e) {
      if (stale()) return;
      if (!v.srcObject) v.srcObject = new MediaStream();
      v.srcObject.addTrack(e.track); media = true;
      play();
    };
    p.onicecandidate = function (e) { if (e.candidate && !stale()) out({ type: 'ice', payload: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
    p.onconnectionstatechange = function () { if (!stale()) status(); };
    p.oniceconnectionstatechange = function () { if (!stale()) status(); };
    await p.setRemoteDescription(offer);
    if (stale()) { try { p.close(); } catch (e) {} return; }
    var q = queue; queue = [];
    for (var i = 0; i < q.length; i++) await p.addIceCandidate(q[i]).catch(function () {});
    var ans = await p.createAnswer();
    if (stale()) { try { p.close(); } catch (e) {} return; }
    await p.setLocalDescription(ans);
    out({ type: 'answer', payload: { type: p.localDescription.type, sdp: p.localDescription.sdp } });
    status();
  }
  async function handle(m) {
    try {
      if (m.type === 'config') { if (m.iceServers && m.iceServers.length) RTC = { iceServers: m.iceServers }; if (m.relay) RTC.iceTransportPolicy = 'relay'; }
      else if (m.type === 'offer') await onOffer(m.payload);
      else if (m.type === 'ice') { if (pc && pc.remoteDescription) await pc.addIceCandidate(m.payload).catch(function () {}); else queue.push(m.payload); }
      else if (m.type === 'close') { closePc(false); status(); }
      else if (m.type === 'sound') { wantSound = !!m.on; v.muted = !wantSound; if (wantSound) v.play().catch(function () {}); status(); }
    } catch (e) { status(); }
  }
  window.__live = handle;
  window.addEventListener('message', function (e) { if (e.source === window.parent && typeof e.data === 'string') { try { handle(JSON.parse(e.data)); } catch (x) {} } });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  if (!window.RTCPeerConnection) out({ type: 'status', pc: 'unsupported', media: false, muted: true });
  else status();
})();
</script></body></html>`;
