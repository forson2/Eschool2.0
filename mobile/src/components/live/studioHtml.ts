/**
 * The teacher's studio picture: a small page that opens the camera and microphone, shows the preview, and sends them to
 * each learner over WebRTC, as the old studio page did (live-studio.html connect/onSignal). It has no sign-in and makes no
 * requests of its own: the app polls the class, passes the learners' connection messages in, and posts this page's out.
 *
 * Recording, as the old admin studio does it: once the class is live, the camera and microphone (never the learners')
 * are recorded here and sent to /api/live/<id>/recording in 10-second pieces with the teacher's token.
 *
 * In:  {type:'config', iceServers, name, api, cid, token} · {type:'token', token} · {type:'connect', to}
 *      {type:'answer'|'ice', from, payload} · {type:'bye', from} · {type:'keep', ids} · {type:'cam', on} · {type:'mic', on}
 *      {type:'flip'} · {type:'record'} · {type:'recstop', id} · {type:'stop'}
 * Out: {type:'signal', to, kind:'offer'|'ice', payload} · {type:'checks', cam, mic, heard, facing} · {type:'level', v}
 *      {type:'peers', states} · {type:'rec', on, failed} · {type:'recstopped', id}
 */
export const STUDIO_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{height:100%;background:#0F1626;overflow:hidden;font-family:system-ui,sans-serif}
video{width:100%;height:100%;object-fit:cover;background:#0F1626;display:block}
.mirror{transform:scaleX(-1)}
#slate{position:absolute;inset:0;display:none;align-items:center;justify-content:center;flex-direction:column;gap:10px;color:#cbd5e1;background:#0F1626}
#slate b{width:84px;height:84px;border-radius:50%;background:#1e293b;display:flex;align-items:center;justify-content:center;font-size:30px;color:#fff}
#slate span{font-size:14px}
</style></head><body>
<video id="v" autoplay playsinline muted class="mirror"></video>
<div id="slate"><b id="ini"></b><span id="slateT">Starting your camera…</span></div>
<script>
(function () {
  var RTC = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
  var cam = null, mic = null, camOn = true, micOn = true, facing = 'user', name = '';
  var peers = {}, checks = { cam: '', mic: '', heard: '' };
  var API = '', CID = 0, TOKEN = '';
  var REC = { on: false, mr: null, part: null, queue: Promise.resolve(), failed: 0 };
  var v = document.getElementById('v');
  function out(m) { var s = JSON.stringify(m); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else if (window.parent !== window) window.parent.postMessage(s, '*'); }
  function sendChecks() { out({ type: 'checks', cam: checks.cam, mic: checks.mic, heard: checks.heard, facing: facing }); }
  function sendPeers() { var st = {}; Object.keys(peers).forEach(function (k) { st[k] = peers[k].state; }); out({ type: 'peers', states: st }); }
  function show() {
    v.srcObject = cam ? new MediaStream([cam]) : null;
    v.className = facing === 'user' ? 'mirror' : '';
    var slate = !cam || !camOn;
    document.getElementById('slate').style.display = slate ? 'flex' : 'none';
    document.getElementById('slateT').textContent = cam ? 'Your camera is off' : 'Starting your camera…';
    Object.keys(peers).forEach(function (k) { var p = peers[k];
      if (p.video) p.video.replaceTrack(cam || null).catch(function () {});
      if (p.audio) p.audio.replaceTrack(mic || null).catch(function () {}); });
  }
  async function startCam() {
    try {
      var s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 24, max: 30 } } });
      if (cam) cam.stop();
      cam = s.getVideoTracks()[0]; cam.enabled = camOn; checks.cam = 'ok';
    } catch (e) { checks.cam = 'bad'; }
    show(); sendChecks();
  }
  async function startMic() {
    try {
      var s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (mic) mic.stop();
      mic = s.getAudioTracks()[0]; mic.enabled = micOn; checks.mic = 'ok'; meter(mic);
    } catch (e) { checks.mic = 'bad'; }
    show(); sendChecks();
  }
  var meterT = null, lastLvl = -1;
  function meter(track) {
    try {
      var ctx = new (window.AudioContext || window.webkitAudioContext)();
      var src = ctx.createMediaStreamSource(new MediaStream([track])), an = ctx.createAnalyser();
      an.fftSize = 512; src.connect(an);
      var buf = new Uint8Array(an.fftSize);
      clearInterval(meterT);
      meterT = setInterval(function () {
        an.getByteTimeDomainData(buf); var peak = 0;
        for (var i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i] - 128));
        var lvl = micOn ? Math.min(100, Math.round(peak / 64 * 100)) : 0;
        if (lvl > 6 && checks.heard !== 'ok') { checks.heard = 'ok'; sendChecks(); }
        if (Math.abs(lvl - lastLvl) >= 4) { lastLvl = lvl; out({ type: 'level', v: lvl }); }
      }, 150);
    } catch (e) {}
  }
  /* ---------- recording (the old admin studio's) ---------- */
  function recMime(hasVideo) {
    var list = hasVideo ? ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'] : ['audio/webm;codecs=opus', 'audio/webm'];
    for (var i = 0; i < list.length; i++) if (window.MediaRecorder && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(list[i])) return list[i];
    return '';
  }
  function recState() { out({ type: 'rec', on: !!REC.mr, failed: REC.failed }); }
  function recUrl(q) { return API + '/api/live/' + CID + '/recording?' + q; }
  function recSend(part, blob, final) {
    REC.queue = REC.queue.then(async function () {
      var seq = part.seq++;
      for (var i = 0; i < 4; i++) {
        try {
          var q = new URLSearchParams({ seq: String(seq) });
          if (part.rid) q.set('rid', part.rid);
          if (final) q.set('final', '1');
          var r = await fetch(recUrl(q), { method: 'POST', headers: { 'Content-Type': part.type, Authorization: 'Bearer ' + TOKEN, 'X-Requested-With': 'XMLHttpRequest' }, body: blob });
          var d = await r.json().catch(function () { return {}; });
          if (r.ok && d.success) { part.rid = d.rid; REC.failed = 0; recState(); return; }
          if ([409, 410, 413, 415].indexOf(r.status) >= 0) { recStop(); return; }
        } catch (e) { /* try again */ }
        await new Promise(function (res) { setTimeout(res, 1500 * (i + 1)); });
      }
      REC.failed++; recState();
    });
    return REC.queue;
  }
  function recStart() {
    if (!REC.on || REC.mr || !window.MediaRecorder || !API) return;
    var tracks = [cam, mic].filter(Boolean);
    if (!tracks.length) return;
    var mime = recMime(!!cam), mr;
    try { mr = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 900000, audioBitsPerSecond: 64000 } : {}); }
    catch (e) { return; }
    var part = { rid: null, seq: 0, type: (mr.mimeType || mime || (cam ? 'video/webm' : 'audio/webm')).split(';')[0] };
    REC.mr = mr; REC.part = part;
    mr.ondataavailable = function (e) { if (e.data && e.data.size) recSend(part, e.data, mr.state === 'inactive'); };
    try { mr.start(10000); } catch (e) { REC.mr = null; return; }
    // tell Eschool straight away that the recording has started; the pieces follow every 10 seconds
    REC.queue = REC.queue.then(async function () {
      try {
        var r = await fetch(recUrl('seq=-1'), { method: 'POST', headers: { 'Content-Type': part.type, Authorization: 'Bearer ' + TOKEN, 'X-Requested-With': 'XMLHttpRequest' }, body: new Blob([]) });
        var d = await r.json().catch(function () { return {}; });
        if (r.ok && d.success) part.rid = d.rid;
      } catch (e) { /* the first piece makes it instead */ }
    });
    recState();
  }
  function recStop() {            // resolves once the last piece is sent (or after 10 s)
    var mr = REC.mr; REC.mr = null; REC.on = false;
    var done = Promise.resolve();
    if (mr && mr.state !== 'inactive') {
      done = new Promise(function (res) { mr.addEventListener('stop', function () { setTimeout(res, 0); }, { once: true }); setTimeout(res, 3000); });
      try { mr.stop(); } catch (e) {}
    }
    recState();
    return Promise.race([done.then(function () { return REC.queue; }), new Promise(function (res) { setTimeout(res, 10000); })]);
  }

  function closePeer(id) { var p = peers[id]; if (p) { try { p.pc.close(); } catch (e) {} delete peers[id]; sendPeers(); } }
  async function connect(id) {
    closePeer(id);
    var pc = new RTCPeerConnection(RTC), p = { pc: pc, queue: [], state: 'connecting' };
    peers[id] = p;
    p.video = pc.addTransceiver(cam || 'video', { direction: 'sendonly' }).sender;
    p.audio = pc.addTransceiver(mic || 'audio', { direction: 'sendonly' }).sender;
    pc.onicecandidate = function (e) { if (e.candidate) out({ type: 'signal', to: id, kind: 'ice', payload: e.candidate }); };
    pc.onconnectionstatechange = function () { p.state = pc.connectionState; if (pc.connectionState === 'failed') closePeer(id); else sendPeers(); };
    var offer = await pc.createOffer(); await pc.setLocalDescription(offer);
    out({ type: 'signal', to: id, kind: 'offer', payload: pc.localDescription });
    // share the upload between everyone watching, as the old studio did
    var n = Math.max(1, Object.keys(peers).length), kbps = Math.max(150, Math.min(800, Math.floor(8000 / n)));
    Object.keys(peers).forEach(function (k) { var q = peers[k]; if (!q.video) return;
      var prm = q.video.getParameters(); if (!prm.encodings || !prm.encodings.length) prm.encodings = [{}];
      prm.encodings[0].maxBitrate = kbps * 1000; q.video.setParameters(prm).catch(function () {}); });
    sendPeers();
  }
  async function on(m) {
    if (m.type === 'config') {
      if (m.iceServers && m.iceServers.length) RTC = { iceServers: m.iceServers };
      name = m.name || ''; API = m.api || ''; CID = m.cid || 0; TOKEN = m.token || '';
      document.getElementById('ini').textContent = name.split(/\\s+/).map(function (w) { return w[0] || ''; }).join('').slice(0, 2).toUpperCase();
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { checks.cam = checks.mic = 'bad'; sendChecks(); return; }
      if (!cam) await startCam();
      if (!mic) await startMic();
    } else if (m.type === 'connect') { connect(m.to).catch(function () {}); }
    else if (m.type === 'answer' || m.type === 'ice') {
      var p = peers[m.from]; if (!p) return;
      try {
        if (m.type === 'answer') { await p.pc.setRemoteDescription(m.payload); for (var i = 0; i < p.queue.length; i++) await p.pc.addIceCandidate(p.queue[i]).catch(function () {}); p.queue = []; }
        else if (p.pc.remoteDescription) await p.pc.addIceCandidate(m.payload).catch(function () {}); else p.queue.push(m.payload);
      } catch (e) {}
    } else if (m.type === 'bye') closePeer(m.from);
    else if (m.type === 'keep') { Object.keys(peers).forEach(function (k) { if (m.ids.indexOf(Number(k)) < 0) closePeer(k); }); }
    else if (m.type === 'cam') { camOn = !!m.on; if (cam) cam.enabled = camOn; show(); }
    else if (m.type === 'mic') { micOn = !!m.on; if (mic) mic.enabled = micOn; }
    else if (m.type === 'token') { TOKEN = m.token || TOKEN; }
    else if (m.type === 'record') { REC.on = true; recStart(); }
    else if (m.type === 'recstop') { await recStop(); out({ type: 'recstopped', id: m.id }); }
    else if (m.type === 'flip') {
      // a new camera track: the recording starts a new part with it, as the old studio did on switching
      var wasRec = !!REC.mr; if (wasRec) { await recStop(); REC.on = true; }
      facing = facing === 'user' ? 'environment' : 'user'; await startCam();
      if (wasRec) recStart();
    }
    else if (m.type === 'stop') { if (REC.mr) recStop(); Object.keys(peers).forEach(closePeer); [cam, mic].forEach(function (t) { if (t) t.stop(); }); cam = mic = null; clearInterval(meterT); show(); }
  }
  window.__studio = function (m) { on(m); };
  window.addEventListener('message', function (e) { try { on(JSON.parse(e.data)); } catch (x) {} });
})();
</script></body></html>`;
