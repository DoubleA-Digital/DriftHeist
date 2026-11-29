// Drift Heist - jobs: races, drift challenges, deliveries, getaways, stunt jumps, paint shops
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE, clamp = DH.clamp, wrapPi = DH.wrapPi, A = DH.audio, $ = id => document.getElementById(id);
const fmtT = s => { s = Math.max(0, s); return Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };

const RACES = [
  { id: 'r_neon', name: 'NEON MILE', start: [-150, -150], cps: [[150, -150], [150, 150], [-150, 150], [-150, -150], [0, -150], [0, 0]], reward: 2200, color: '#00e5ff', limit: 150 },
  { id: 'r_harbor', name: 'HARBOR DASH', start: [-300, 300], cps: [[-300, 450], [0, 450], [300, 450], [300, 150], [0, 150], [-300, 150], [-300, 300]], reward: 3200, color: '#00e5ff', limit: 200 },
  { id: 'r_summit', name: 'SUMMIT SPRINT', start: [-300, -470], cps: [[-345, -620], [-500, -740], [-390, -880], [-230, -850], [-60, -740], [160, -720], [300, -540], [300, -450]], reward: 4500, color: '#00e5ff', limit: 220 },
  { id: 'r_pass', name: 'FROST PASS', start: [-230, -850], cps: [[-380, -1120], [-150, -1250], [200, -1330], [460, -1180], [700, -920]], reward: 6500, color: '#00e5ff', limit: 240 },
  { id: 'r_rally', name: 'RED ROCK RALLY', start: [720, 150], cps: [[1190, 150], [1080, -420], [860, -800], [700, -920], [700, -300], [700, 150]], reward: 6000, color: '#00e5ff', limit: 300 },
  { id: 'r_drag', name: 'RUNWAY DRAG', start: [1315, 690], cps: [[1315, 200], [1315, -480]], reward: 2500, color: '#00e5ff', limit: 60, free: true },
  { id: 'r_coast', name: 'COAST RUN', start: [450, -300], cps: [[700, -300], [700, 150], [700, 500], [700, 900]], reward: 3800, color: '#00e5ff', limit: 150 }
];
const DRIFTS = [
  { id: 'd_plaza', name: 'PLAZA SLIDE', at: [0, -300], zone: [150, -300, 36], target: 5000, time: 60, reward: 1200 },
  { id: 'd_dock', name: 'DOCK DRIFT', at: [150, 450], zone: [150, 520, 48], target: 9000, time: 70, reward: 1800 },
  { id: 'd_hill', name: 'HAIRPIN HILL', at: [-300, -450], zone: [-345, -620, 60], target: 7500, time: 80, reward: 2400 },
  { id: 'd_apron', name: 'APRON SLIDE', at: [1180, 150], zone: [1240, 250, 52], target: 12000, time: 75, reward: 2600 },
  { id: 'd_pass', name: 'PEAK HAIRPINS', at: [-200, -960], zone: [-330, -1150, 110], target: 9000, time: 90, reward: 3200 },
  { id: 'd_park', name: 'DRIFT PARK TRIAL', at: [772, -290], zone: [823, -480, 160], target: 25000, time: 90, reward: 3500 }
];
const DELIVS = [
  { id: 'v_cargo', name: 'CARGO RUN', a: [-450, 150], b: [450, -150], reward: 1100, hp: 0.35 },
  { id: 'v_fragile', name: 'FRAGILE GOODS', a: [150, -450], b: [-300, 450], reward: 1500, hp: 0.2 },
  { id: 'v_air', name: 'AIR FREIGHT', a: [-150, 0], b: [1230, 140], reward: 3200, hp: 0.3 },
  { id: 'v_cabin', name: 'MOUNTAIN SUPPLIES', a: [450, -150], b: [200, -1330], reward: 3600, hp: 0.35 },
  { id: 'v_night', name: 'COAST COURIER', a: [700, -300], b: [-300, -450], reward: 2000, hp: 0.3 }
];
const GETAWAYS = [
  { id: 'g_bank', name: 'BANK JOB', a: [225, 150], heat: 3, reward: 3500 },
  { id: 'g_vault', name: 'VAULT RUN', a: [-375, -150], heat: 4, reward: 6000 },
  { id: 'g_jet', name: 'JET SET HEIST', a: [1170, 150], heat: 4, reward: 8000 },
  { id: 'g_last', name: 'THE LAST SCORE', a: [450, 300], heat: 5, reward: 11000 }
];
const MT = { value: 0 };
const ICONS = { race: '🏁', drift: '🌀', deliv: '📦', getaway: '💰', shop: '🎨', garage: '🔧' }, KIND = { race: 'RACE', drift: 'DRIFT CHALLENGE', deliv: 'DELIVERY', getaway: 'HEIST', shop: 'RESPRAY', garage: 'GARAGE' };
const G_restart = el => { el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); };
// floating badge: icon disc + job type + name + reward
function badgeTex(b, col) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = 'rgba(8,5,22,0.82)'; g.strokeStyle = col; g.lineWidth = 5; g.beginPath(); g.roundRect ? g.roundRect(70, 60, 430, 140, 26) : g.rect(70, 60, 430, 140); g.fill(); g.stroke();
  g.beginPath(); g.arc(92, 128, 70, 0, 7); g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 30; g.fill(); g.shadowBlur = 0;
  g.font = '70px "Apple Color Emoji","Segoe UI Emoji",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(b.icon, 92, 132);
  g.textAlign = 'left'; g.fillStyle = col; g.font = '700 26px Orbitron, Arial, sans-serif'; g.fillText(b.kind, 180, 95);
  g.fillStyle = '#fff'; g.font = '900 38px Orbitron, Arial Black, sans-serif'; let nm = b.name; while (g.measureText(nm).width > 300 && nm.length > 4) nm = nm.slice(0, -1); g.fillText(nm, 180, 140);
  if (b.reward) { g.fillStyle = '#7dff9a'; g.font = '700 28px Orbitron, Arial, sans-serif'; g.fillText('$' + b.reward.toLocaleString(), 180, 178); }
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
}
const COLORS = { race: '#00e5ff', drift: '#ff2d95', deliv: '#ffd23a', getaway: '#ff3b4a', shop: '#e040ff', garage: '#7dff9a', jump: '#ffd23a' };

class Missions {
  constructor(G, world) {
    this.G = G; this.w = world; this.markers = []; this.active = null; this.cd = 0; this.air = null; this.wantedWarn = false; this.racers = [];
    G.markerList = this.markers; const grp = this.grp = new THREE.Group(); G.scene.add(grp);
    const add = (type, label, x, z, extra) => { const m = Object.assign({ type, label, x, z, color: COLORS[type], shape: 'c' }, extra); this.makeVis(m); this.markers.push(m); return m; };
    for (const r of RACES) add('race', r.name, r.start[0], r.start[1], { def: r, sub: 'race' });
    for (const d of DRIFTS) add('drift', d.name, d.at[0], d.at[1], { def: d, sub: 'drift' });
    for (const d of DELIVS) add('deliv', d.name, d.a[0], d.a[1], { def: d, sub: 'deliv' });
    for (const g of GETAWAYS) add('getaway', g.name, g.a[0], g.a[1], { def: g, sub: 'getaway' });
    for (const s of world.shops) add('shop', 'SPRAY SHOP', s.x, s.z, { sub: 'shop', shape: 'sq' });
    this.garage = add('garage', 'GARAGE', world.garageSpot.x, world.garageSpot.z, { sub: 'garage', shape: 'sq' });
    for (const j of world.jumps) this.markers.push({ type: 'jump', label: j.name, x: j.x, z: j.z, color: COLORS.jump, shape: 'sq', sub: 'jump', jump: j, noVis: true });
    this.beacon = this.beam('#ffd23a', 60); this.beacon.visible = false; grp.add(this.beacon);
    this.rings = []; this.panel = $('mission');
    this.G.interact = () => this.interact();
  }
  // hologram marker: soft rising light column with scanlines, pulsing ground rings, optional floating badge
  beam(col, h, badge) {
    const c = new THREE.Color(col), g = new THREE.Group();
    const colM = new THREE.ShaderMaterial({ uniforms: { uC: { value: c }, uT: MT, uO: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uC; uniform float uT,uO; varying vec2 vU; void main(){ float f=pow(1.0-vU.y,2.2); float sl=0.75+0.25*step(0.5,fract(vU.y*40.0-uT*1.5)); float rim=0.55+0.45*pow(abs(vU.x*2.0-1.0),0.5); gl_FragColor=vec4(uC*(0.04+0.42*f)*sl*rim*uO,1.0); }' });
    const column = new THREE.Mesh(new THREE.CylinderGeometry(2.7, 3.4, h, 28, 1, true), colM); column.position.y = h / 2; g.add(column);
    const ringM = new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(1.6), transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(5.2, 6.0, 48), ringM); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.35; g.add(ring);
    const dash = new THREE.Mesh(new THREE.RingGeometry(6.4, 6.7, 48, 1, 0, Math.PI * 1.6), ringM); dash.rotation.x = -Math.PI / 2; dash.position.y = 0.36; g.add(dash);
    const pulse = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 48), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending })); pulse.rotation.x = -Math.PI / 2; pulse.position.y = 0.38; g.add(pulse);
    g.userData.ring = dash; g.userData.pulse = pulse; g.userData.colM = colM;
    if (badge) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex(badge, col), transparent: true, depthWrite: false, fog: false })); sp.scale.set(14, 7, 1); sp.position.y = 11; g.add(sp); g.userData.badge = sp; }
    return g;
  }
  setFade(v, k) { if (!v) return; v.userData.colM.uniforms.uO.value = k; if (v.userData.badge) v.userData.badge.material.opacity = Math.min(1, k * 1.4); }
  animVis(v, dt, i) { const u = v.userData; u.ring.rotation.z += dt * 0.6; const p = (MT.value * 0.55 + i * 0.37) % 1; u.pulse.scale.setScalar(1 + p * 6); u.pulse.material.opacity = 0.7 * (1 - p); if (u.badge) u.badge.position.y = 11 + Math.sin(MT.value * 1.6 + i) * 0.35; }
  makeVis(m) { const v = this.beam(m.color, 70, { icon: ICONS[m.sub] || '★', kind: KIND[m.sub] || '', name: m.label, reward: m.def && m.def.reward }); const y = this.w.groundAt(m.x, m.z); v.position.set(m.x, y, m.z); this.grp.add(v); m.vis = v; }
  // ---------- HUD ----------
  hud(title, obj, time) { const p = this.panel; if (!title) { p.style.display = 'none'; return; } p.style.display = 'block'; $('mTitle').textContent = title; $('mObj').textContent = obj; $('mTime').textContent = time == null ? '' : time; }
  fadeBeam(v) { if (v && v.visible && v.userData.colM) this.setFade(v, clamp((Math.hypot(v.position.x - this.G.camera.position.x, v.position.z - this.G.camera.position.z) - 5) / 18, 0, 1)); }
  setWaypoint(x, z) { const G = this.G; if (x != null && !(this.active && this.active.type === 'race')) { const w = this.w, ph = G.player.phys, pth = DH.findPath(w, w.nearestNode(ph.x, ph.z), w.nearestNode(x, z), true); G.route = pth ? [{ x: ph.x, z: ph.z }].concat(pth, [{ x, z }]) : null; } else if (x == null) G.route = null;
    this.G.waypoint = x == null ? null : { x, z }; if (x == null) this.beacon.visible = false; else { this.beacon.visible = true; this.beacon.position.set(x, this.w.groundAt(x, z), z); } }
  // ---------- start / end ----------
  start(m) {
    const G = this.G; if (this.active || this.cd > 0) return;
    if (m.sub === 'garage') { if (G.wanted > 0) { G.toast('Lose the cops before heading home!'); this.cd = 2; return; } this.cd = 2; G.openGarage(); return; }
    if (m.sub === 'shop') { this.cd = 2; return this.shop(m); }
    if (m.sub === 'jump') return;
    if (G.wanted > 0 && m.sub !== 'getaway') { G.toast('Too hot! Lose the cops first.'); this.cd = 2; return; }
    A.good(); this.cd = 1;
    const fn = { race: 'startRace', drift: 'startDrift', deliv: 'startDeliv', getaway: 'startGetaway' }[m.sub]; this[fn](m);
  }
  fail(why) { if (!this.active) return; const a = this.active; this.G.msg('MISSION FAILED: ' + why, '#ff3b4a', true); A.bad(); this.endMission(); this.cd = 4; }
  win(cash, why) { const a = this.active; { const cs = this.G.save.career || (this.G.save.career = { step: 0, n: {} }); cs.n[a.type] = (cs.n[a.type] || 0) + 1; } this.G.addCash(cash, why || 'MISSION COMPLETE'); this.G.msg('MISSION COMPLETE', '#7dff9a', true); A.good(); this.G.save.done[a.def.id] = (this.G.save.done[a.def.id] || 0) + 1; this.G.saveNow(); this.endMission(); this.cd = 4; }
  endMission() {
    const G = this.G, a = this.active; if (!a) return;
    if (a.vis) a.vis.forEach(v => { this.grp.remove(v); }); if (a.cleanup) a.cleanup();
    for (const r of this.racers) { G.scene.remove(r.mesh.root); G.cars = G.cars.filter(c => c !== r.phys); } this.racers = [];
    G.noControl = false; this.active = null; this.hud(); this.setWaypoint(null); G.route = null; G.routeFrom = 0;
    const ph = G.player.phys; for (const m of this.markers) if (Math.hypot(m.x - ph.x, m.z - ph.z) < 24) m.armed = false; G.forceSlow = 0; for (const m of this.markers) if (m.vis && m.sub !== 'garage') m.hidden = false;
  }
  // ---------- RACE ----------
  startRace(m) {
    const G = this.G, w = this.w, d = m.def, ph = G.player.phys, pts = [d.start].concat(d.cps), cps = d.cps.map(c => ({ x: c[0], z: c[1] }));
    const path = []; let prev = w.nearestNode(d.start[0], d.start[1]);
    if (d.free) { let q = { x: d.start[0], z: d.start[1] }; for (const c of cps) { const n = Math.ceil(Math.hypot(c.x - q.x, c.z - q.z) / 10); for (let k = 1; k <= n; k++) path.push({ x: q.x + (c.x - q.x) * k / n, z: q.z + (c.z - q.z) * k / n }); q = c; } }
    else for (const c of cps) { const nb = w.nearestNode(c.x, c.z), seg = DH.findPath(w, prev, nb, true); if (seg) path.push(...seg); else path.push({ x: c.x, z: c.z }); prev = nb; }
    for (let i = path.length - 1; i > 0; i--) if (Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z) < 1) path.splice(i, 1);
    G.route = path;
    // route index of each checkpoint, so passing it counts even when you cut or drift wide of the exact point
    const cpPi = []; let from = 0; for (const c of cps) { let bi = from, bd = 1e9; for (let i = from; i < path.length; i++) { const dd = Math.hypot(path[i].x - c.x, path[i].z - c.z); if (dd < bd) { bd = dd; bi = i; } if (bd < 3 && dd > 60) break; } cpPi.push(Math.max(bi - 1, from)); from = bi; }
    cpPi[cpPi.length - 1] = Math.max(cpPi[cpPi.length - 1], path.length - 3);
    const dir = Math.atan2(cps[0].x - d.start[0], cps[0].z - d.start[1]), yaw = Math.atan2(path[Math.min(3, path.length - 1)].x - d.start[0], path[Math.min(3, path.length - 1)].z - d.start[1]);
    const sy = Math.sin(yaw), cy = Math.cos(yaw), slot = (f, s) => ({ x: d.start[0] + sy * f + cy * s, z: d.start[1] + cy * f - sy * s });
    const grid = [slot(10, 2.6), slot(10, -2.6), slot(0, -2.6)], me = slot(0, 2.6);
    G.respawnAt(me.x, me.z, yaw); G.camYaw = yaw; G.noControl = true; this.active = { type: 'race', def: d, cps, cpPi, idx: 0, t: -3.2, started: false, path, vis: [], lap: 0, ppi: 0 };
    const types = ['vireo', 'velox', 'furia']; this.racers = [];
    types.forEach((id, i) => {
      const spec = DH.CARS[id], p = new DH.CarPhysics(spec), q = grid[i]; p.reset(q.x, q.z, yaw, w.groundAt(q.x, q.z)); p.tune = DH.defaultTune(); p.tune.assist = 0.8; p.input = { throttle: 0, brake: 1, steer: 0, handbrake: 1 }; p.isRacer = true; p.nitro = 0.3;
      const mesh = G.makeCarMesh(id, { paint: spec.colors[(i + 1) % spec.colors.length], rim: spec.rim, rimColor: '#ddd', neon: ['#ff2d95', '#00e5ff', '#ffd23a'][i] }); G.scene.add(mesh.root);
      const r = { phys: p, mesh, pi: 0, idx: 0, lost: 0, skill: 0.9 + i * 0.03 + (d.reward > 3000 ? 0.04 : 0), stuckT: 0, backT: 0, name: spec.name, finished: false, ft: 0 }; p.cop = null; G.cars.push(p); G.snap(p); this.racers.push(r);
    });
    this.makeCpVis(); this.hud(d.name, 'GET READY', '3'); G.msg('RACE: ' + d.name, '#00e5ff', true);
    for (const mk of this.markers) mk.sub !== 'garage' && (mk.hidden = mk.sub !== 'jump' ? true : mk.hidden);
  }
  makeCpVis() { const a = this.active, G = this.G; const v = this.beam('#00e5ff', 40);
    const gate = new THREE.Group(), gm = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 2.2, 2.6) });
    const tor = new THREE.Mesh(new THREE.TorusGeometry(9, 0.32, 8, 64), gm); gate.add(tor);
    for (let i = 0; i < 3; i++) { const ch = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.18, 4, 3, Math.PI * 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.0, 0.4) })); ch.rotation.z = -Math.PI * 0.75; ch.position.set(0, -2 + i * 1.6, 0); gate.add(ch); }
    gate.position.y = 8.6; v.add(gate); v.userData.gate = tor; this.grp.add(v); a.cpv = v; a.vis.push(v); this.setWaypoint(a.cps[0].x, a.cps[0].z); this.placeCp(); }
  placeCp() { const a = this.active, c = a.cps[a.idx]; if (!c) return; a.cpv.position.set(c.x, this.w.groundAt(c.x, c.z), c.z); this.setWaypoint(c.x, c.z);
    const k = a.cpPi ? a.cpPi[a.idx] : 0, p0 = a.path[Math.max(0, k - 2)], p1 = a.path[Math.min(a.path.length - 1, k + 2)]; if (p0 && p1) a.cpv.rotation.y = Math.atan2(p1.x - p0.x, p1.z - p0.z); }
  stepRace(dt) {
    const G = this.G, a = this.active, ph = G.player.phys; a.t += dt;
    if (!a.started) { const n = Math.ceil(-a.t); this.hud(a.def.name, 'GET READY', n > 0 ? String(n) : 'GO!'); if (a.t >= 0) { a.started = true; G.noControl = false; G.msg('GO!', '#7dff9a', true); A.tone('square', 880, null, 0.4, 0.15); } else if (Math.ceil(-a.t) !== a.lastN) { a.lastN = Math.ceil(-a.t); A.tone('square', 440, null, 0.15, 0.12); } this.racersDrive(dt, false); return; }
    this.racersDrive(dt, true);
    const c = a.cps[a.idx]; a.ppi = this.advance(a.path, a.ppi, ph.x, ph.z); G.routeFrom = a.ppi;
    if (Math.hypot(ph.x - c.x, ph.z - c.z) < 22 || a.ppi >= a.cpPi[a.idx]) { a.idx++; A.coin(); if (a.idx >= a.cps.length) return this.finishRace(); this.placeCp(); }
    // standings
    const prog = (idx, pi) => idx * 10000 + pi, me = prog(a.idx, a.ppi); let pos = 1; for (const r of this.racers) if (r.finished || prog(r.idx, r.pi) > me) pos++;
    for (const r of this.racers) if (r.finished && !r.gone && a.t - r.ft > 2.5) { r.gone = true; G.scene.remove(r.mesh.root); G.cars = G.cars.filter(c => c !== r.phys); }
    a.pos = pos; this.hud(a.def.name, 'POSITION ' + pos + '/4 · CHECKPOINT ' + Math.min(a.idx + 1, a.cps.length) + '/' + a.cps.length, fmtT(a.t));
    const nf = this.racers.filter(r => r.finished).length; if (nf > (a.nf || 0)) { a.nf = nf; G.msg(nf === 1 ? 'A RIVAL FINISHED!' : nf + ' RIVALS FINISHED', '#ffd23a'); }
    if (nf === this.racers.length && !a.lastWarn) { a.lastWarn = true; a.deadline = a.t + 45; }
    if (a.deadline && a.t > a.deadline) this.fail('Everyone else finished');
    else if (a.t > a.def.limit) this.fail('Out of time');
  }
  finishRace() { const a = this.active, pos = 1 + this.racers.filter(r => r.finished).length; const share = [1, 0.55, 0.25, 0][pos - 1] || 0; this.G.save.stats.races++; if (share > 0) this.win(Math.round(a.def.reward * share), pos === 1 ? '1ST PLACE' : 'PLACE ' + pos); else this.fail('Finished last'); }
  racersDrive(dt, go) {
    const a = this.active, w = this.w;
    for (const r of this.racers) {
      const p = r.phys, inp = p.input; if (!go || r.finished) { inp.throttle = 0; inp.brake = r.finished ? 0.4 : 1; inp.handbrake = r.finished ? 0 : 1; inp.steer = 0; continue; }
      const path = a.path; r.pi = this.advance(path, r.pi, p.x, p.z);
      const c = a.cps[Math.min(r.idx, a.cps.length - 1)]; if (Math.hypot(p.x - c.x, p.z - c.z) < 24 || r.pi >= a.cpPi[r.idx]) { r.idx++; if (r.idx >= a.cps.length) { r.finished = true; r.ft = a.t; continue; } }
      // look ahead along the route: steer at a point ~speed-scaled ahead, cap speed for the sharpest bend within braking range
      let k = r.pi, dist = 0; const la = 9 + p.speed * 0.45; while (k < path.length - 1 && dist < la) { dist += Math.hypot(path[k + 1].x - path[k].x, path[k + 1].z - path[k].z); k++; }
      const q = path[k], lat = 9.5 * (p.spec.mu || 1.1), dec = 8.5, D = 25 + p.speed * p.speed / (2 * dec); let vAllow = 99; dist = 0;
      for (let j = Math.max(1, r.pi); j < path.length - 1 && dist < D; j++) {
        const ax = path[j].x - path[j - 1].x, az = path[j].z - path[j - 1].z, bx = path[j + 1].x - path[j].x, bz = path[j + 1].z - path[j].z, l = Math.hypot(bx, bz) || 1, ang = Math.abs(wrapPi(Math.atan2(bx, bz) - Math.atan2(ax, az)));
        if (ang > 0.02) { const vl = Math.sqrt(lat * (l + Math.hypot(ax, az)) * 0.5 / ang); vAllow = Math.min(vAllow, Math.sqrt(vl * vl + 2 * dec * dist)); }
        dist += l;
      }
      const lead = r.pi - a.ppi + (r.idx - a.idx) * 40, band = clamp(1 - lead / 400, 0.85, 1.0);
      this.aiSteer(r, q.x, q.z, dt, r.skill * band, Math.max(9, vAllow * (0.86 + r.skill * 0.1)));
      const off = Math.hypot(path[r.pi].x - p.x, path[r.pi].z - p.z); r.lost = (off > 30 || p.speed < 2 || p.flipped || p.inWater) ? r.lost + dt : Math.max(0, r.lost - dt * 2);
      if (r.lost > 4) { const k2 = Math.min(path.length - 2, r.pi + 1), A0 = path[k2], A1 = path[k2 + 1], ry = Math.atan2(A1.x - A0.x, A1.z - A0.z), cam = this.G.camera.position;
        if (Math.hypot(A0.x - cam.x, A0.z - cam.z) > 25) { p.reset(A0.x, A0.z, ry, w.groundAt(A0.x, A0.z)); p.vx = Math.sin(ry) * 12; p.vz = Math.cos(ry) * 12; this.G.snap(p); r.lost = 0; r.backT = 0; r.stuckT = 0; } }
    }
  }
  // nearest route index, searching forward a little from the last one
  advance(path, pi, x, z) { let best = pi, bd = 1e9; for (let i = pi; i < Math.min(path.length, pi + 30); i++) { const d = Math.hypot(path[i].x - x, path[i].z - z); if (d < bd) { bd = d; best = i; } } return bd < 45 ? best : pi; }
  aiSteer(r, tx, tz, dt, skill, vTarget) {
    const G = this.G, w = this.w, p = r.phys, inp = p.input, des = Math.atan2(tx - p.x, tz - p.z), err = wrapPi(des - p.yaw), sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), L = 8 + p.speed * 0.8;
    let lb = false, rb = false, fb = false; for (const t of [0.4, 0.8, 1]) { const d = L * t; if (w.solidAt(p.x + sy * d, p.z + cy * d)) fb = true; if (w.solidAt(p.x + Math.sin(p.yaw + 0.55) * d, p.z + Math.cos(p.yaw + 0.55) * d)) lb = true; if (w.solidAt(p.x + Math.sin(p.yaw - 0.55) * d, p.z + Math.cos(p.yaw - 0.55) * d)) rb = true; }
    let steer = clamp(err * 2.6, -1, 1), thr = 1, brk = 0; if (lb && !rb) steer = Math.min(steer, -0.6); else if (rb && !lb) steer = Math.max(steer, 0.6); else if (fb) steer = err >= 0 ? 0.9 : -0.9;
    const vmax = p.spec.topSpeed * skill, cv = Math.min(vTarget || 99, 26 / (1 + Math.abs(err) * 2.2) + 7 + (vTarget ? 40 : 0)); if (p.speed > cv) { thr = 0; brk = clamp((p.speed - cv) / 8, 0, 1); } else if (p.speed > cv - 2) thr = 0.4; if (p.speed > vmax) thr = 0.2; if (fb && p.speed > 12) { thr = 0; brk = 0.6; }
    if (r.backT > 0) { r.backT -= dt; inp.throttle = 0; inp.brake = 1; inp.steer = -r.bs; inp.handbrake = 0; return; }
    if (p.speed < 1.5 && thr > 0.5) { r.stuckT += dt; if (r.stuckT > 1.2) { r.stuckT = 0; r.backT = 1.2; r.bs = steer; } } else r.stuckT = 0;
    if (p.flipped) { r.fl = (r.fl || 0) + dt; if (r.fl > 2.5) { p.upright(G.env); r.fl = 0; } }
    inp.throttle = thr; inp.brake = brk; inp.steer = steer; inp.handbrake = 0; inp.nitro = p.nitro > 0.2 && Math.abs(err) < 0.1 && p.speed > 20 && p.speed < cv - 8;
  }
  // ---------- DRIFT ----------
  startDrift(m) {
    const G = this.G, d = m.def, z = d.zone, ring = new THREE.Mesh(new THREE.RingGeometry(z[2] - 1.2, z[2], 56), new THREE.MeshBasicMaterial({ color: 0xff2d95, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })); ring.rotation.x = -Math.PI / 2; ring.position.set(z[0], this.w.groundAt(z[0], z[1]) + 0.35, z[1]); this.grp.add(ring);
    this.active = { type: 'drift', def: d, score: 0, t: d.time, vis: [ring], cleanup: () => { }, zone: z }; this.setWaypoint(z[0], z[1]); G.msg('DRIFT CHALLENGE', '#ff2d95', true); this.hud(d.name, 'Drift inside the ring', fmtT(d.time));
  }
  inZone(z) { const p = this.G.player.phys; return Math.hypot(p.x - z[0], p.z - z[1]) < z[2]; }
  stepDrift(dt) {
    const a = this.active, G = this.G; a.t -= dt; const ch = G.drift.chain, inz = this.inZone(a.zone);
    if (ch > (a.lastChain || 0) && inz) a.score += ch - (a.lastChain || 0); a.lastChain = ch;
    this.hud(a.def.name, 'SCORE ' + Math.round(a.score).toLocaleString() + ' / ' + a.def.target.toLocaleString() + (this.inZone(a.zone) ? '' : '  · RETURN TO RING'), fmtT(a.t));
    if (a.score >= a.def.target) this.win(a.def.reward, 'DRIFT KING'); else if (a.t <= 0) this.fail('Time up');
  }
  onDriftBank(pts) { }
  // ---------- DELIVERY ----------
  startDeliv(m) {
    const G = this.G, d = m.def, ph = G.player.phys, dist = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
    const dest = this.beam('#ffd23a', 70, { icon: '📍', kind: 'DROP-OFF', name: 'DELIVER HERE' }); dest.position.set(d.b[0], this.w.groundAt(d.b[0], d.b[1]), d.b[1]); this.grp.add(dest);
    this.active = { type: 'deliv', def: d, t: dist * 1.45 / 22 + 30, hp0: ph.health, vis: [dest] }; this.setWaypoint(d.b[0], d.b[1]); G.msg('PACKAGE LOADED', '#ffd23a', true);
    this.hud(d.name, 'Deliver the package · keep it intact', fmtT(this.active.t));
  }
  stepDeliv(dt) {
    const a = this.active, G = this.G, ph = G.player.phys, d = a.def; a.t -= dt; const loss = a.hp0 - ph.health;
    this.hud(d.name, 'DELIVER · DAMAGE ' + Math.round(clamp(loss / d.hp, 0, 1) * 100) + '%/100%', fmtT(a.t));
    if (loss > d.hp) return this.fail('Package destroyed'); if (a.t <= 0) return this.fail('Too late');
    if (Math.hypot(ph.x - d.b[0], ph.z - d.b[1]) < 14) { const bonus = Math.round(a.t * 8 + (1 - loss / d.hp) * 300); this.win(d.reward + bonus, 'DELIVERED +TIME BONUS'); }
  }
  // ---------- GETAWAY ----------
  startGetaway(m) {
    const G = this.G, d = m.def; this.active = { type: 'getaway', def: d, stage: 0, vis: [] }; G.police.setLevel(d.heat); G.police.heat = Math.max(G.police.heat, d.heat); G.police.lostT = 0; G.police.updateLevel(0);
    G.msg('CREW ABOARD — GO GO GO!', '#ff3b4a', true); G.toast('HEIST: break line of sight until the stars stop flashing, then drive to the safehouse', 5500); this.hud(d.name, 'LOSE THE COPS', ''); this.setWaypoint(null);
  }
  stepGetaway(dt) {
    const a = this.active, G = this.G, ph = G.player.phys, sp = this.w.garageSpot;
    if (a.stage === 0) { this.hud(a.def.name, G.wanted > 0 ? 'LOSE THE COPS · LEVEL ' + G.wanted : 'CLEAN!', G.police.sees ? 'SPOTTED' : ''); if (G.wanted === 0) { a.stage = 1; G.msg('Head to the safehouse', '#7dff9a'); this.setWaypoint(sp.x, sp.z); } }
    else { this.hud(a.def.name, 'REACH THE SAFEHOUSE', Math.round(Math.hypot(sp.x - ph.x, sp.z - ph.z)) + ' m'); if (Math.hypot(ph.x - sp.x, ph.z - sp.z) < 14) this.win(a.def.reward, 'GETAWAY PAYOUT'); }
  }
  onEscape() { }
  // ---------- SHOPS ----------
  shop(m) {
    const G = this.G, P = G.police;
    if (P.level > 0) { for (const c of P.cops) if (!c.dead && !c.rb && Math.hypot(c.phys.x - m.x, c.phys.z - m.z) < 45) { G.toast('Cops are right on you — shake them first!'); return; } }
    const cost = P.level > 0 ? 150 : 100; if (G.save.cash < cost) { G.toast('Need $' + cost); return; }
    const rec = G.player.rec, cols = DH.PAINTS || ['#ff2d95'], c = cols[Math.floor(Math.random() * cols.length)];
    G.fade(() => { rec.paint = c; G.player.mesh.setPaint(c); G.addCash(-cost, 'RESPRAY'); if (P.level > 0) { P.clear(true); } G.player.phys.vx *= 0.2; G.player.phys.vz *= 0.2; });
    A.good();
  }
  interact() { const m = this.offer; if (!m || this.active || this.cd > 0) return; this.showOffer(null); m.armed = false; this.start(m); }
  showOffer(m) {
    if (m === this.offer) return; this.offer = m; const el = $('offer'); if (!el) return;
    if (!m) { el.classList.remove('on'); return; }
    const d = m.def || {}, P = this.G.police, info = {
      race: () => `Race 3 rivals through ${(d.cps || []).length} checkpoints${d.free ? ' — flat-out drag' : ''}. Finish top 3 to get paid.`,
      drift: () => `Score ${(d.target || 0).toLocaleString()} drift points inside the ring in ${d.time}s.`,
      deliv: () => `Deliver the package across the map. Too much damage and it breaks.`,
      getaway: () => `Heist! Survive a ${d.heat}-star police chase, lose them, then reach the safehouse.`,
      shop: () => `Fresh paint job — instantly clears your wanted level. Costs $${P && P.level > 0 ? 150 : 100}.`,
      garage: () => `Buy, upgrade and paint your cars.` }[m.sub];
    el.style.setProperty('--oc', m.color || '#00e5ff');
    el.querySelector('.oi').textContent = ICONS[m.sub] || '★'; el.querySelector('.ok').textContent = KIND[m.sub] || ''; el.querySelector('.on2').textContent = m.label;
    el.querySelector('.od').textContent = info ? info() : ''; el.querySelector('.orw').textContent = d.reward ? '$' + d.reward.toLocaleString() : '';
    G_restart(el); A.tone('triangle', 660, 990, 0.12, 0.08);
  }
  cancel() { if (!this.active) return; this.G.msg('JOB CANCELLED', '#ff9a5a', true); A.bad(); this.endMission(); this.cd = 2; }
  sync(alpha) { for (const r of this.racers) { r.mesh.sync(this.G.renderState(r.phys, alpha)); r.mesh.setBrake(r.phys.braking > 0.1); } }
  // ---------- stunt jumps ----------
  onLand(imp, crash, air) {
    const G = this.G, ph = G.player.phys, a = this.air; if (!a) return; this.air = null;
    if (crash || air < 0.9) return;
    for (const j of this.w.jumps) {
      if (Math.hypot(a.x - j.x, a.z - j.z) > 32) continue;
      const d = Math.hypot(ph.x - j.tx, ph.z - j.tz); if (d > 28) continue;
      const dist = Math.round(Math.hypot(ph.x - a.x, ph.z - a.z)), flips = Math.floor(Math.abs(a.pitch) / 5.5), spins = Math.floor(Math.abs(a.yaw) / 5.5), first = !G.save.jumps.includes(j.id);
      let cash = (first ? 400 : 120) + dist * 8 + flips * 500 + spins * 300; if (first) G.save.jumps.push(j.id); G.save.stats.jumps++;
      G.msg('STUNT JUMP · ' + dist + 'm' + (flips ? ' · ' + flips + ' FLIP' : '') + (spins ? ' · ' + spins + ' SPIN' : ''), '#ffd23a', true); G.addCash(cash); A.good(); G.flash('#ffd23a', 0.2); return;
    }
  }
  onHit(info, amt) { }
  onNearMiss() { }
  // ---------- main step ----------
  step(dt) {
    const G = this.G, ph = G.player.phys, w = this.w; this.cd = Math.max(0, this.cd - dt);
    // airtime tracking
    if (!ph.grounded && !this.air) this.air = { x: ph.x, z: ph.z, yaw: 0, pitch: 0, py: ph.yaw, pp: ph.airPitch };
    if (this.air && !ph.grounded) { this.air.yaw += wrapPi(ph.yaw - this.air.py); this.air.py = ph.yaw; this.air.pitch += ph.airPitch - this.air.pp; this.air.pp = ph.airPitch; }
    if (this.air && ph.grounded && ph.airTime === 0) this.air = null;
    // wreck
    if (ph.health <= 0 && !this.wrecked) { this.wrecked = true; G.msg('WRECKED', '#ff3b4a', true); A.bad(); G.fade(() => { const cost = Math.min(G.save.cash, 400); G.addCash(-cost, 'TOW & REPAIR'); G.player.phys.repair(); G.player.rec.dmg = Object.assign({}, G.player.phys.dmg); G.player.mesh.resetDents(); G.police.clear(false); if (this.active) this.fail('Wrecked'); const r = w.nearestRoad(ph.x, ph.z); G.respawnAt(r.x, r.z, r.yaw); this.wrecked = false; }); }
    // markers
    let near = null;
    const cam = G.camera.position;
    MT.value += dt; let offer = null, vi = 0;
    for (const m of this.markers) { if (m.vis) { m.vis.visible = !m.hidden && Math.hypot(m.x - ph.x, m.z - ph.z) < 900; if (m.vis.visible) { this.animVis(m.vis, dt, vi++); this.setFade(m.vis, clamp((Math.hypot(m.x - cam.x, m.z - cam.z) - 5) / 18, 0, 1)); } } if (m.hidden || m.sub === 'jump' || m.passive || this.active) continue; const d = Math.hypot(m.x - ph.x, m.z - ph.z); if (d > 24) m.armed = true; if (d < 10 && m.armed !== false && !offer) offer = m; else if (d < 40 && !near) near = m; }
    this.showOffer(this.active ? null : offer);
    if (!this.active) { if (near && !G.hintLock) { const k = { race: 'RACE', drift: 'DRIFT', deliv: 'DELIVERY', getaway: 'HEIST', shop: 'RESPRAY $100', garage: 'GARAGE' }[near.sub] || '', rw = near.def && near.def.reward ? ' · $' + near.def.reward.toLocaleString() : ''; G.hint(k + ' · ' + near.label + rw + ' — drive into the ring'); } else if (!G.hintLock && G.rHold == null && !ph.flipped) G.hint(); }
    this.fadeBeam(this.beacon); if (this.beacon.visible) this.animVis(this.beacon, dt, 0); const a = this.active; if (a && a.vis) a.vis.forEach((v, i) => { if (v.userData && v.userData.colM) { this.fadeBeam(v); this.animVis(v, dt, i); } if (v.userData && v.userData.gate) v.userData.gate.rotation.z += dt * 0.5; });
    if (!a) { this.hud(); return; }
    if (!G.hintLock && G.rHold == null && !ph.flipped && a.type !== 'getaway') G.hint('X — cancel job');
    if (a.type !== 'race' && G.waypoint && G.route) { this.rrT = (this.rrT || 0) - dt; if (this.rrT <= 0) { this.rrT = 2; const r0 = G.route[0]; let dmin = 1e9; for (const q of G.route) dmin = Math.min(dmin, Math.hypot(q.x - ph.x, q.z - ph.z)); if (dmin > 30) this.setWaypoint(G.waypoint.x, G.waypoint.z); else { let bi = 0, bd = 1e9; G.route.forEach((q, i) => { const dd = Math.hypot(q.x - ph.x, q.z - ph.z); if (dd < bd) { bd = dd; bi = i; } }); if (bi > 0) G.route = G.route.slice(bi); } } }
    if (a.type === 'race') this.stepRace(dt); else if (a.type === 'drift') this.stepDrift(dt); else if (a.type === 'deliv') this.stepDeliv(dt); else if (a.type === 'getaway') this.stepGetaway(dt);
  }
}
DH.PAINTS = ['#c8102e', '#f2b705', '#1b1b1f', '#2a6fdb', '#00d2ff', '#ff2d95', '#7a3cff', '#e8832a', '#4c8c3c', '#f4f4f4', '#ff6a00', '#00ffa0', '#8a8f9c', '#6b1f2a'];
DH.Missions = Missions;
})(window);
