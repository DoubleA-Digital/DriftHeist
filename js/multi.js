// Drift Heist - online free roam with a friend (peer-to-peer via PeerJS, no game server).
// HOST gets a 5-letter room code; the friend types it in. Each side streams its car ~15 times a second and draws the
// other's car (their model and paint) smoothly interpolated, with a name tag. Cars are ghosts to each other (no collisions).
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
const PEER_JS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js', PREFIX = 'driftheist-v1-';
const FIELDS = ['x', 'y', 'z', 'pitch', 'yaw', 'roll', 'flip', 'pitchS', 'rollS', 'heave', 'wheelRot', 'steer'];
let G = null, peer = null, conn = null, remote = null, sendT = 0, status = null;

function loadPeer() {
  if (root.Peer) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = PEER_JS; s.onload = res; s.onerror = () => rej(new Error('Could not load PeerJS')); document.head.appendChild(s); });
}
const code5 = () => Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.random() * 24 | 0]).join('');
function setStatus(t) { if (status) status.textContent = t; const h = document.getElementById('mpHud'); if (h) { h.textContent = t; h.style.display = t ? '' : 'none'; } }

function hookConn(c) {
  conn = c;
  c.on('open', () => { setStatus('FRIEND CONNECTED'); sendHello(); if (G.mode === 'title') G.startOnline && G.startOnline(); });
  c.on('data', onData);
  c.on('close', () => { setStatus('FRIEND LEFT'); dropRemote(); conn = null; });
  c.on('error', () => setStatus('CONNECTION ERROR'));
}
function sendHello() { if (!conn || !conn.open || !G.player) return; const r = G.save.cars[G.player.id] || {}; conn.send({ t: 'hi', car: G.player.id, paint: r.paint, rim: r.rim, rimColor: r.rimColor, neon: r.neon || null, name: G.save.name || 'FRIEND' }); }
function onData(d) {
  if (!d || !G) return;
  if (d.t === 'hi') { dropRemote(); if (!G.scene || !DH.CARS[d.car]) return; const m = G.makeCarMesh(d.car, { paint: d.paint, rim: d.rim, rimColor: d.rimColor, neon: d.neon }); G.scene.add(m.root); remote = { mesh: m, car: d.car, buf: [], tag: makeTag(d.name) }; m.root.add(remote.tag); return; }
  if (d.t === 's' && remote) { remote.buf.push(Object.assign({ at: performance.now() }, d.s)); if (remote.buf.length > 30) remote.buf.shift(); }
  if (d.t === 'need') sendHello();   // they joined before our car existed
}
function makeTag(name) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d');
  g.font = '900 30px Orbitron, sans-serif'; g.textAlign = 'center'; g.fillStyle = 'rgba(10,6,28,.6)'; g.fillRect(28, 8, 200, 46); g.fillStyle = '#00e5ff'; g.fillText(String(name).slice(0, 10), 128, 43);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true })); s.scale.set(3.2, 0.8, 1); s.position.y = 2.6; s.renderOrder = 10; return s;
}
function dropRemote() { if (remote) { G.scene.remove(remote.mesh.root); remote = null; } }

DH.Multi = {
  init(g) { G = g; },
  get on() { return !!(conn && conn.open); },
  async host(statusEl) {
    status = statusEl; setStatus('CONNECTING…'); await loadPeer(); const code = code5();
    peer = new root.Peer(PREFIX + code); peer.on('open', () => setStatus('ROOM CODE: ' + code + ' · waiting for your friend…'));
    peer.on('connection', c => { if (conn && conn.open) { c.close(); return; } hookConn(c); });
    peer.on('error', e => setStatus(e.type === 'unavailable-id' ? 'Code clash, try again' : 'ONLINE ERROR: ' + e.type));
    return code;
  },
  async join(code, statusEl) {
    status = statusEl; code = String(code || '').trim().toUpperCase(); if (code.length !== 5) { setStatus('Enter the 5-letter code'); return; }
    setStatus('CONNECTING…'); await loadPeer(); peer = new root.Peer(); DH.Multi.guest = true;
    peer.on('open', () => hookConn(peer.connect(PREFIX + code, { reliable: false })));
    peer.on('error', e => setStatus(e.type === 'peer-unavailable' ? 'No room with that code' : 'ONLINE ERROR: ' + e.type));
  },
  // every frame: stream our car, draw theirs ~100 ms behind real time (smooth even with jittery packets)
  update(dt, rs) {
    if (!conn || !conn.open || !G.player) return;
    if (!remote && (sendT -= dt) < -2) { sendT = 0; conn.send({ t: 'need' }); }
    if ((sendT -= dt) <= 0) { sendT = 1 / 15; const s = {}; for (const f of FIELDS) s[f] = +(rs[f] || 0).toFixed(3); conn.send({ t: 's', s }); }
    if (!remote || remote.buf.length < 2) return;
    const T = performance.now() - 110, B = remote.buf; let i = 1; while (i < B.length - 1 && B[i].at < T) i++;
    const a = B[i - 1], b = B[i], k = Math.max(0, Math.min(1.5, (T - a.at) / ((b.at - a.at) || 1))), st = {};
    for (const f of FIELDS) st[f] = a[f] + (b[f] - a[f]) * k;
    st.yaw = a.yaw + DH.wrapPi(b.yaw - a.yaw) * k; remote.mesh.sync(st);
  },
  carChanged() { sendHello(); }
};
})(window);
