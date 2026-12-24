/**
 * The call page: a small web page inside the app that does what the old eschool-calls.js did for a call, with the same
 * server addresses and the same steps, so calls work between the app and the website in both directions:
 *  - one-to-one: start (offer → /api/calls/start), answer (/answer), connection messages (/ice), the status every
 *    1.5 s, and repairing a dropped connection (/restart, /reanswer); end (/end).
 *  - group calls of up to 8: start (/api/group-calls/start) or join (/join), then everyone connected to everyone, with
 *    the connection messages through /signal and /state (polled every 1.5 s, which also shares mute and camera), adding
 *    people (/invite) and leaving (/leave).
 * It draws only the pictures (the other person, your own small preview, or a grid for a group). The app draws the
 * names, the timer and the buttons, and sends the commands.
 *
 * In:  {type:'start', api, token, iceServers, kind, me, callee} · {type:'answer', api, token, iceServers, id, me}
 *      {type:'startGroup', api, token, iceServers, kind, me, ids, title} · {type:'join', api, token, iceServers, id, kind, me}
 *      {type:'token', token} · {type:'mic'|'cam', on} · {type:'flip'} · {type:'invite', ids} · {type:'end'}
 * Out: {type:'state', state:'calling'|'ringing'|'connecting'|'connected'|'reconnecting', since?} · {type:'call', id}
 *      {type:'members', list:[{id,name,status,muted,cam_off,is_me,avatar_url}], title, kind} · {type:'pill', text}
 *      {type:'ended', message} · {type:'invited', problems}
 */
export const CALL_HTML = `<!DOCTYPE html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>
*{margin:0;padding:0;box-sizing:border-box}
html,body{height:100%;background:#101828;overflow:hidden;font-family:system-ui,-apple-system,sans-serif}
#remote{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#101828;display:none}
#local{position:absolute;right:14px;top:96px;width:104px;height:150px;object-fit:cover;border-radius:18px;background:#1d2939;display:none;transform:scaleX(-1);box-shadow:0 8px 24px rgba(0,0,0,.35)}
#local.back{transform:none}
#grid{position:absolute;left:10px;right:10px;top:92px;bottom:150px;display:none;gap:8px;grid-template-columns:1fr 1fr;grid-auto-rows:1fr}
.tile{position:relative;border-radius:20px;overflow:hidden;background:#1d2939;display:flex;align-items:center;justify-content:center}
.tile video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:none}
.tile.vid video{display:block}
.tile.me video{transform:scaleX(-1)}
.tile b{width:64px;height:64px;border-radius:50%;background:#344054;color:#fff;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:700}
.tile span{position:absolute;left:10px;bottom:8px;right:10px;color:#fff;font-size:13px;font-weight:600;text-shadow:0 1px 3px rgba(0,0,0,.6);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tile.talk{box-shadow:inset 0 0 0 3px #7fe3d4}
.tile.wait{opacity:.55}
.tile i{position:absolute;right:10px;top:10px;width:24px;height:24px;border-radius:12px;background:rgba(217,83,74,.9);display:none}
.tile.muted i{display:block}
</style></head><body>
<video id="remote" autoplay playsinline></video>
<video id="local" autoplay playsinline muted></video>
<audio id="audio" autoplay></audio>
<div id="grid"></div>
<script>
(function () {
  var API = '', TOKEN = '', RTC = { iceServers: [] }, me = { id: 0, name: '' };
  var call = null, gcall = null, facing = 'user';
  var remote = document.getElementById('remote'), local = document.getElementById('local'), audio = document.getElementById('audio'), grid = document.getElementById('grid');
  function out(m) { var s = JSON.stringify(m); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s); else if (window.parent !== window) window.parent.postMessage(s, '*'); }
  function api(url, method, body) {
    return fetch(API + url, { method: method || 'GET', headers: { 'Authorization': 'Bearer ' + TOKEN, 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      body: body ? JSON.stringify(body) : undefined }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || d.success === false) { var e = new Error(d.message || d.detail || 'Something went wrong.'); e.status = r.status; throw e; }
        return d;
      });
    });
  }
  function media(kind) {
    return navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: kind === 'video' ? { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } } : false
    });
  }
  function mediaError(err, kind) {
    var n = err && err.name;
    if (n === 'NotAllowedError' || n === 'SecurityError') return kind === 'video' ? 'Allow the camera and microphone to make video calls.' : 'Allow the microphone to make calls.';
    if (n === 'NotFoundError') return kind === 'video' ? 'No camera or microphone was found.' : 'No microphone was found.';
    if (n === 'NotReadableError') return 'Your camera or microphone is being used by another app.';
    return (err && err.message) || 'Could not start the call.';
  }
  function play() { [remote, audio].forEach(function (el) { if (el.srcObject) el.play().catch(function () {}); }); }

  /* ===================== one-to-one ===================== */
  function makePeer() {
    var pc = new RTCPeerConnection(RTC);
    call.pc = pc; call.pendingIce = []; call.waitingIce = []; call.iceAfter = 0;
    call.local.getTracks().forEach(function (t) { pc.addTrack(t, call.local); });
    call.remoteVideo = new MediaStream(); call.remoteAudio = new MediaStream();
    pc.onicecandidate = function (e) {
      if (!e.candidate) return;
      var c = JSON.stringify(e.candidate);
      if (call && call.id) sendIce(c); else if (call) call.pendingIce.push(c);
    };
    pc.ontrack = function (e) {
      if (!call) return;
      if (e.track.kind === 'video') {
        call.remoteVideo.getVideoTracks().forEach(function (t) { call.remoteVideo.removeTrack(t); });
        call.remoteVideo.addTrack(e.track); remote.srcObject = call.remoteVideo; remote.style.display = 'block';
      } else {
        call.remoteAudio.getAudioTracks().forEach(function (t) { call.remoteAudio.removeTrack(t); });
        call.remoteAudio.addTrack(e.track); audio.srcObject = call.remoteAudio;
      }
      play();
    };
    pc.onconnectionstatechange = onConn; pc.oniceconnectionstatechange = onConn;
    return pc;
  }
  function onConn() {
    if (!call || !call.pc) return;
    var s = call.pc.connectionState || call.pc.iceConnectionState;
    if (s === 'connected' || s === 'completed') {
      clearTimeout(call.giveUp); clearTimeout(call.repair);
      if (!call.since) call.since = Date.now();
      call.reconnecting = false;
      out({ type: 'state', state: 'connected', since: call.since });
      play();
    } else if (s === 'disconnected' || s === 'failed') {
      if (!call.since) return;
      call.reconnecting = true;
      out({ type: 'state', state: 'reconnecting', since: call.since });
      if (call.role === 'caller') { clearTimeout(call.repair); call.repair = setTimeout(restartIce, s === 'failed' ? 300 : 2500); }
      clearTimeout(call.giveUp);
      call.giveUp = setTimeout(function () { if (call && call.reconnecting) end('The call dropped. Check your internet and try again.'); }, 25000);
    }
  }
  function restartIce() {
    if (!call || !call.pc || call.role !== 'caller') return;
    var pc = call.pc;
    pc.createOffer({ iceRestart: true }).then(function (o) { return pc.setLocalDescription(o); })
      .then(function () { return api('/api/calls/' + call.id + '/restart', 'POST', { offer: JSON.stringify(pc.localDescription) }); })
      .then(function (d) { if (call) call.restartSeq = d.seq; }).catch(function () {});
  }
  function handleRestart(c) {
    var seq = c.restart_seq || 0;
    if (!seq || seq <= (call.seenRestart || 0)) return;
    call.seenRestart = seq;
    var pc = call.pc;
    var go = pc.signalingState === 'have-local-offer' ? pc.setLocalDescription({ type: 'rollback' }) : Promise.resolve();
    go.then(function () { return pc.setRemoteDescription(JSON.parse(c.offer)); })
      .then(function () { return pc.createAnswer(); }).then(function (a) { return pc.setLocalDescription(a); })
      .then(function () { return api('/api/calls/' + call.id + '/reanswer', 'POST', { answer: JSON.stringify(pc.localDescription), seq: seq }); })
      .catch(function () { if (call) call.seenRestart = seq - 1; });
  }
  function sendIce(c) { if (call && call.id) api('/api/calls/' + call.id + '/ice', 'POST', { candidate: c }).catch(function () {}); }
  function pollIce() {
    if (!call || !call.id || call.icePolling) return;
    call.icePolling = true;
    var me1 = call;
    api('/api/calls/' + call.id + '/ice?after=' + call.iceAfter).then(function (d) {
      if (call !== me1) return;
      (d.candidates || []).forEach(function (c) {
        call.iceAfter = Math.max(call.iceAfter, c.id);
        if (call.pc.remoteDescription) call.pc.addIceCandidate(JSON.parse(c.candidate)).catch(function () {});
        else call.waitingIce.push(c.candidate);
      });
    }).catch(function () {}).then(function () { me1.icePolling = false; });
  }
  function flushIce() { call.waitingIce.splice(0).forEach(function (c) { call.pc.addIceCandidate(JSON.parse(c)).catch(function () {}); }); }
  var ENDED = { declined: 'They declined the call', cancelled: 'The call was cancelled', missed: 'No answer', ended: 'Call ended' };
  function pollStatus() {
    if (!call || !call.id || call.polling) return;
    call.polling = true;
    var me1 = call;
    api('/api/calls/' + call.id).then(function (d) {
      if (call !== me1) return;
      var c = d.call;
      if (ENDED[c.status]) { end(c.status === 'ended' && call.since ? 'Call ended' : ENDED[c.status], true); return; }
      if (call.role === 'caller') {
        if (c.status === 'ringing') { if (!call.rang) { call.rang = true; out({ type: 'state', state: 'ringing' }); } }
        else if (c.status === 'accepted' && c.answer) {
          var seq = c.answer_seq || 0;
          if (!call.answered) {
            call.answered = true; call.appliedAnswer = seq;
            out({ type: 'state', state: 'connecting' });
            call.pc.setRemoteDescription(JSON.parse(c.answer)).then(flushIce).catch(function () {});
          } else if (seq && seq !== call.appliedAnswer && seq === call.restartSeq) {
            call.appliedAnswer = seq;
            call.pc.setRemoteDescription(JSON.parse(c.answer)).then(flushIce).catch(function () {});
          }
        }
      } else if (c.status === 'accepted') handleRestart(c);
    }).catch(function (e) {
      if (call !== me1) return;
      if (e.status === 404 || e.status === 401) end('Call ended', true);
    }).then(function () { me1.polling = false; });
  }
  function startPolling() {
    call.timer = setInterval(function () { pollStatus(); pollIce(); }, 1500);
    pollStatus(); pollIce();
  }
  function showLocal(kind) {
    if (kind !== 'video') return;
    local.srcObject = (call || gcall).local; local.className = facing === 'user' ? '' : 'back'; local.style.display = 'block';
  }
  function start(m) {
    call = { role: 'caller', kind: m.kind, id: 0 };
    out({ type: 'state', state: 'calling' });
    media(m.kind).then(function (stream) {
      if (!call) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      call.local = stream; showLocal(m.kind);
      var pc = makePeer();
      return pc.createOffer().then(function (o) { return pc.setLocalDescription(o); }).then(function () {
        return api('/api/calls/start', 'POST', { callee_id: m.callee, kind: m.kind, offer: JSON.stringify(pc.localDescription) });
      }).then(function (d) {
        if (!call) { api('/api/calls/' + d.call_id + '/end', 'POST').catch(function () {}); return; }
        call.id = d.call_id; out({ type: 'call', id: call.id });
        call.pendingIce.splice(0).forEach(sendIce);
        startPolling();
      });
    }).catch(function (err) { end(err && err.status ? err.message : mediaError(err, m.kind), true); });
  }
  function answer(m) {
    call = { role: 'callee', id: m.id };
    out({ type: 'state', state: 'connecting' }); out({ type: 'call', id: m.id });
    api('/api/calls/' + m.id).then(function (d) {
      var info = d.call; call.kind = info.kind;
      return media(info.kind).catch(function (err) {
        api('/api/calls/' + m.id + '/decline', 'POST').catch(function () {});
        throw err;
      }).then(function (stream) {
        if (!call) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
        call.local = stream; showLocal(info.kind);
        var pc = makePeer();
        return pc.setRemoteDescription(JSON.parse(info.offer)).then(function () { return pc.createAnswer(); })
          .then(function (a) { return pc.setLocalDescription(a); })
          .then(function () { return api('/api/calls/' + m.id + '/answer', 'POST', { answer: JSON.stringify(pc.localDescription) }); })
          .then(function () { call.pendingIce.splice(0).forEach(sendIce); startPolling(); });
      });
    }).catch(function (err) { end(err && err.status ? err.message : mediaError(err, call && call.kind), true); });
  }
  function end(message, fromServer) {
    if (gcall) { gEnd(message, fromServer); return; }
    if (!call) return;
    var c = call; call = null;
    clearInterval(c.timer); clearTimeout(c.giveUp); clearTimeout(c.repair);
    if (c.id && !fromServer) api('/api/calls/' + c.id + '/end', 'POST').catch(function () {});
    if (c.local) c.local.getTracks().forEach(function (t) { t.stop(); });
    if (c.pc) try { c.pc.close(); } catch (e) {}
    remote.srcObject = null; audio.srcObject = null; local.srcObject = null;
    out({ type: 'ended', message: message || 'Call ended' });
  }

  /* ===================== group calls ===================== */
  function initials(n) { return String(n || '?').split(/\\s+/).filter(Boolean).map(function (w) { return w[0]; }).join('').slice(0, 2).toUpperCase(); }
  function tile(uid, person, isMe) {
    var t = gcall.tiles[uid];
    if (!t) {
      var el = document.createElement('div'); el.className = 'tile' + (isMe ? ' me' : '');
      el.innerHTML = '<video autoplay playsinline' + (isMe ? ' muted' : '') + '></video><b></b><span></span><i></i>';
      grid.appendChild(el);
      t = gcall.tiles[uid] = { el: el, video: el.querySelector('video') };
    }
    t.el.querySelector('b').textContent = initials(person.name);
    t.el.querySelector('span').textContent = isMe ? 'You' : person.name;
    layout();
    return t;
  }
  function removeTile(uid) { var t = gcall.tiles[uid]; if (t) { t.el.remove(); delete gcall.tiles[uid]; layout(); } }
  function layout() {
    var n = Object.keys(gcall ? gcall.tiles : {}).length;
    grid.style.gridTemplateColumns = n <= 1 ? '1fr' : n <= 4 ? '1fr 1fr' : '1fr 1fr 1fr';
  }
  function signal(to, type, data) { return gcall ? api('/api/group-calls/' + gcall.id + '/signal', 'POST', { to: to, type: type, data: data }).catch(function () {}) : null; }
  function gPeer(uid, offerer) {
    if (gcall.peers[uid]) return gcall.peers[uid];
    var member = (gcall.members || []).filter(function (m) { return m.id === uid; })[0] || { id: uid, name: 'Someone' };
    var pc = new RTCPeerConnection(RTC);
    var peer = gcall.peers[uid] = { pc: pc, offerer: offerer, created: Date.now(), waitingIce: [], remote: new MediaStream(), audio: new Audio() };
    peer.audio.autoplay = true;
    gcall.local.getTracks().forEach(function (t) { pc.addTrack(t, gcall.local); });
    var t = tile(uid, member, false); t.el.classList.remove('wait');
    pc.onicecandidate = function (e) { if (e.candidate) signal(uid, 'ice', JSON.stringify(e.candidate)); };
    pc.ontrack = function (e) {
      if (e.track.kind === 'video') {
        var tl = gcall.tiles[uid] || tile(uid, member, false);
        tl.video.srcObject = new MediaStream([e.track]);
        if (!member.cam_off) tl.el.classList.add('vid');
        e.track.onmute = function () { tl.el.classList.remove('vid'); };
        e.track.onunmute = function () { tl.el.classList.add('vid'); tl.video.play().catch(function () {}); };
        tl.video.play().catch(function () {});
      } else {
        peer.remote.getAudioTracks().forEach(function (x) { peer.remote.removeTrack(x); });
        peer.remote.addTrack(e.track); peer.audio.srcObject = peer.remote; peer.audio.play().catch(function () {});
      }
    };
    pc.onconnectionstatechange = function () {
      var s = pc.connectionState;
      if (s === 'connected') { peer.connected = true; if (!gcall.since) { gcall.since = Date.now(); out({ type: 'state', state: 'connected', since: gcall.since }); } }
    };
    return peer;
  }
  function closePeer(uid) {
    var p = gcall.peers[uid]; if (!p) return;
    try { p.pc.close(); } catch (e) {}
    p.audio.srcObject = null; delete gcall.peers[uid]; removeTile(uid);
  }
  function gOffer(uid) {
    var p = gcall.peers[uid]; if (!p) return;
    p.pc.createOffer().then(function (o) { return p.pc.setLocalDescription(o); })
      .then(function () { return signal(uid, 'offer', JSON.stringify(p.pc.localDescription)); }).catch(function () {});
  }
  function flushPeer(p) { p.waitingIce.splice(0).forEach(function (c) { try { p.pc.addIceCandidate(JSON.parse(c)).catch(function () {}); } catch (e) {} }); }
  function gSignal(s) {
    var from = s.from_id;
    if (s.type === 'offer') {
      var peer = gPeer(from, false), pc = peer.pc;
      var go = pc.signalingState === 'have-local-offer' ? pc.setLocalDescription({ type: 'rollback' }) : Promise.resolve();
      go.then(function () { return pc.setRemoteDescription(JSON.parse(s.data)); }).then(function () { return pc.createAnswer(); })
        .then(function (a) { return pc.setLocalDescription(a); })
        .then(function () { flushPeer(peer); return signal(from, 'answer', JSON.stringify(pc.localDescription)); }).catch(function () {});
    } else if (s.type === 'answer') {
      var p2 = gcall.peers[from];
      if (p2) p2.pc.setRemoteDescription(JSON.parse(s.data)).then(function () { flushPeer(p2); }).catch(function () {});
    } else if (s.type === 'ice') {
      var p3 = gcall.peers[from];
      if (!p3) return;
      if (p3.pc.remoteDescription) p3.pc.addIceCandidate(JSON.parse(s.data)).catch(function () {}); else p3.waitingIce.push(s.data);
    }
  }
  function sendMembers(c) {
    out({ type: 'members', title: c.title || '', kind: c.kind, list: (c.members || []).map(function (m) {
      return { id: m.id, name: m.name, status: m.status, muted: !!m.muted, cam_off: !!m.cam_off, is_me: !!m.is_me, avatar_url: m.avatar_url || null }; }) });
  }
  function gPoll() {
    if (!gcall || gcall.polling) return;
    var g = gcall; g.polling = true;
    var body = null;
    if (g.sendFlags) { body = { muted: g.muted, cam_off: g.camOff }; g.sendFlags = false; }
    api('/api/group-calls/' + g.id + '/state?after=' + g.after, body ? 'POST' : 'GET', body).then(function (d) {
      if (gcall !== g) return;
      var c = d.call;
      if (c.status !== 'active' || c.my_status !== 'joined') { gEnd(c.status !== 'active' ? 'The group call has ended' : 'You are no longer in the call', true); return; }
      g.members = c.members; sendMembers(c);
      (d.signals || []).forEach(function (s) { g.after = Math.max(g.after, s.id); gSignal(s); });
      var joined = {};
      c.members.forEach(function (m) {
        if (m.is_me) return;
        if (m.status === 'joined') {
          joined[m.id] = true;
          var t = g.tiles[m.id];
          if (t) { t.el.classList.toggle('muted', !!m.muted); if (m.cam_off) t.el.classList.remove('vid'); t.el.querySelector('span').textContent = m.name; }
        } else if (m.status === 'invited') {
          if (!g.tiles[m.id]) { var w = tile(m.id, m, false); w.el.classList.add('wait'); w.el.querySelector('span').textContent = m.name + ' · ringing'; }
        } else if (g.peers[m.id]) closePeer(m.id);
        else if (g.tiles[m.id]) removeTile(m.id);
      });
      Object.keys(joined).forEach(function (k) { var uid = Number(k); if (!g.peers[uid] && g.offerTo.indexOf(uid) > -1) { gPeer(uid, true); gOffer(uid); } });
      Object.keys(g.peers).forEach(function (k) { if (!joined[k]) closePeer(Number(k)); });
      Object.keys(g.peers).forEach(function (k) {
        var p = g.peers[k];
        if (p.offerer && !p.connected && p.pc.signalingState === 'have-local-offer' && Date.now() - p.created > 15000 && !p.resent) {
          p.resent = true; p.pc.setLocalDescription({ type: 'rollback' }).then(function () { gOffer(Number(k)); }).catch(function () {});
        }
      });
      var others = c.members.filter(function (m) { return !m.is_me && (m.status === 'joined' || m.status === 'invited'); }).length;
      if (!others) {
        g.alone = g.alone || Date.now();
        out({ type: 'pill', text: 'Everyone else has left. The call ends in a moment unless someone joins.' });
        if (Date.now() - g.alone > 20000) gEnd('Everyone else left the call');
      } else if (g.alone) { g.alone = null; out({ type: 'pill', text: '' }); }
    }).catch(function (e) {
      if (gcall !== g) return;
      if (e.status === 404 || e.status === 401) gEnd('The group call has ended', true);
    }).then(function () { g.polling = false; });
  }
  function gBegin(c, stream, offerTo, after) {
    gcall = { id: c.id, kind: c.kind, local: stream, peers: {}, tiles: {}, members: c.members, after: after || 0, offerTo: offerTo || [], muted: false, camOff: false };
    out({ type: 'call', id: c.id }); sendMembers(c);
    out({ type: 'state', state: offerTo && offerTo.length ? 'connecting' : 'ringing' });
    grid.style.display = 'grid';
    var mine = (c.members || []).filter(function (m) { return m.is_me; })[0] || me;
    var t = tile(mine.id, mine, true);
    if (c.kind === 'video') { t.video.srcObject = stream; t.el.classList.add('vid'); t.video.play().catch(function () {}); }
    gcall.offerTo.forEach(function (uid) { gPeer(uid, true); gOffer(uid); });
    gcall.timer = setInterval(gPoll, 1500);
    gPoll();
  }
  function startGroup(m) {
    var stream = null;
    out({ type: 'state', state: 'calling' });
    media(m.kind).then(function (s) { stream = s; return api('/api/group-calls/start', 'POST', { member_ids: m.ids, kind: m.kind, title: m.title || '' }); })
      .then(function (d) { gBegin(d.call, stream, [], 0); if (d.problems && d.problems.length) out({ type: 'pill', text: d.problems.join(' ') }); })
      .catch(function (err) { if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); out({ type: 'ended', message: err && err.status ? err.message : mediaError(err, m.kind) }); });
  }
  function joinGroup(m) {
    var stream = null;
    out({ type: 'state', state: 'connecting' });
    media(m.kind).then(function (s) { stream = s; return api('/api/group-calls/' + m.id + '/join', 'POST'); })
      .then(function (d) { gBegin(d.call, stream, d.call.peers || [], d.signal_after || 0); })
      .catch(function (err) {
        if (stream) stream.getTracks().forEach(function (t) { t.stop(); }); else api('/api/group-calls/' + m.id + '/decline', 'POST').catch(function () {});
        out({ type: 'ended', message: err && err.status ? err.message : mediaError(err, m.kind) });
      });
  }
  function gEnd(message, fromServer) {
    var g = gcall; if (!g) return; gcall = null;
    clearInterval(g.timer);
    if (!fromServer) api('/api/group-calls/' + g.id + '/leave', 'POST').catch(function () {});
    Object.keys(g.peers).forEach(function (k) { try { g.peers[k].pc.close(); } catch (e) {} g.peers[k].audio.srcObject = null; });
    if (g.local) g.local.getTracks().forEach(function (t) { t.stop(); });
    grid.innerHTML = ''; grid.style.display = 'none';
    out({ type: 'ended', message: message || 'You left the call' });
  }

  /* ===================== commands ===================== */
  function setup(m) { API = m.api; TOKEN = m.token; me = m.me || me; if (m.iceServers && m.iceServers.length) RTC = { iceServers: m.iceServers }; }
  function track(kind) { var c = call || gcall; return c && c.local ? (kind === 'audio' ? c.local.getAudioTracks()[0] : c.local.getVideoTracks()[0]) : null; }
  function flip() {
    var c = call || gcall; if (!c || !c.local || !track('video')) return;
    facing = facing === 'user' ? 'environment' : 'user';
    navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 640 }, height: { ideal: 480 } } }).then(function (s) {
      var fresh = s.getVideoTracks()[0], old = track('video');
      fresh.enabled = old ? old.enabled : true;
      var pcs = call ? [call.pc] : Object.keys(gcall.peers).map(function (k) { return gcall.peers[k].pc; });
      pcs.forEach(function (pc) { var snd = pc.getSenders().filter(function (x) { return x.track && x.track.kind === 'video'; })[0]; if (snd) snd.replaceTrack(fresh).catch(function () {}); });
      if (old) { c.local.removeTrack(old); old.stop(); }
      c.local.addTrack(fresh);
      if (call) showLocal('video'); else { var mine = gcall.tiles[(gcall.members || []).filter(function (m) { return m.is_me; }).map(function (m) { return m.id; })[0]]; if (mine) mine.video.srcObject = c.local; }
    }).catch(function () {});
  }
  function on(m) {
    if (!m || !m.type) return;
    if (m.type === 'start') { setup(m); start(m); }
    else if (m.type === 'answer') { setup(m); answer(m); }
    else if (m.type === 'startGroup') { setup(m); startGroup(m); }
    else if (m.type === 'join') { setup(m); joinGroup(m); }
    else if (m.type === 'token') TOKEN = m.token;
    else if (m.type === 'mic') { var a = track('audio'); if (a) a.enabled = m.on; if (gcall) { gcall.muted = !m.on; gcall.sendFlags = true; gPoll(); } }
    else if (m.type === 'cam') {
      var v = track('video'); if (v) v.enabled = m.on;
      local.style.opacity = m.on ? 1 : 0.25;
      if (gcall) { gcall.camOff = !m.on; gcall.sendFlags = true; gPoll(); }
    }
    else if (m.type === 'flip') flip();
    else if (m.type === 'invite' && gcall) {
      api('/api/group-calls/' + gcall.id + '/invite', 'POST', { member_ids: m.ids }).then(function (d) { out({ type: 'invited', problems: d.problems || [] }); gPoll(); })
        .catch(function (e) { out({ type: 'invited', problems: [e.message] }); });
    }
    else if (m.type === 'end') end(gcall ? 'You left the call' : 'Call ended');
    else if (m.type === 'play') play();
  }
  window.__call = on;
  window.addEventListener('message', function (e) { try { on(JSON.parse(e.data)); } catch (x) {} });
  window.addEventListener('pagehide', function () { if (call || gcall) end(); });
})();
</script></body></html>`;
