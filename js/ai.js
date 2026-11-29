// Drift Heist - traffic, police, wanted system
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE, clamp = DH.clamp, lerp = DH.lerp, wrapPi = DH.wrapPi, A = DH.audio;
const TCOLORS = ['#c0392b', '#2a6fdb', '#e8e8ee', '#1b1b22', '#e8a317', '#2f8f5b', '#8e8e9a', '#8e44ad', '#16a0b0', '#d35400'];

// sample a lane position on an edge. s = distance along edge from node a (0..len)
function sampleEdge(e, s, out) {
  s = clamp(s, 0, e.len); const c = e.cum; let k = 1; while (k < c.length - 1 && c[k] < s) k++;
  const a = e.pts[k - 1], b = e.pts[k], l = c[k] - c[k - 1] || 1, t = (s - c[k - 1]) / l;
  out.x = a.x + (b.x - a.x) * t; out.z = a.z + (b.z - a.z) * t; out.tx = (b.x - a.x) / l; out.tz = (b.z - a.z) / l; return out;
}
function laneOff(e, lane) { return e.kind === 'hwy' ? 4.6 + lane * 4.8 : e.kind === 'hill' ? 3.2 : 3.8; }
const _p = {};
function lanePoint(e, s, dir, lane, out) {
  sampleEdge(e, s, _p); const dx = _p.tx * dir, dz = _p.tz * dir, off = laneOff(e, lane);
  out.x = _p.x - dz * off; out.z = _p.z + dx * off; out.dx = dx; out.dz = dz; return out;
}
DH.lanePoint = lanePoint; DH.sampleEdge = sampleEdge;

// ---------------- A* over road graph (returns dense point list) ----------------
function findPath(world, na, nb, dirt) {
  const N = world.nodes, E = world.edges, g = new Map([[na, 0]]), from = new Map(), open = [[0, na]], closed = new Set();
  while (open.length) {
    open.sort((a, b) => a[0] - b[0]); const [, n] = open.shift(); if (n === nb) break; if (closed.has(n)) continue; closed.add(n);
    for (const ei of N[n].edges) { const e = E[ei]; if (e.kind === 'dirt' && !dirt) continue; const m = e.a === n ? e.b : e.a, ng = g.get(n) + e.len; if (!g.has(m) || ng < g.get(m)) { g.set(m, ng); from.set(m, [n, ei]); open.push([ng + Math.hypot(N[m].x - N[nb].x, N[m].z - N[nb].z), m]); } }
  }
  if (!from.has(nb) && na !== nb) return null;
  const segs = []; let c = nb; while (c !== na) { const [p, ei] = from.get(c); segs.push([p, ei]); c = p; } segs.reverse();
  const pts = []; for (const [p, ei] of segs) { const e = E[ei], fw = e.a === p; for (let i = 0; i < e.pts.length; i += 2) { const q = e.pts[fw ? i : e.pts.length - 1 - i]; pts.push({ x: q.x, z: q.z }); } }
  return pts;
}
DH.findPath = findPath;

// ---------------- Traffic ----------------
class Traffic {
  constructor(G, world) { if (DH.loadTrafficModels) DH.loadTrafficModels();   // real car / bus models (trafficmodels.js)
    this.G = G; this.w = world; this.cars = []; this.t = 0; this.max = 34; this.nm = 0; this.nmT = 0; this.edgesW = world.edges.filter(e => e.kind !== 'dirt'); this.totLen = this.edgesW.reduce((s, e) => s + e.len, 0); }
  spawn() {
    const G = this.G, w = this.w, ph = G.player.phys; let r = Math.random() * this.totLen, e = this.edgesW[0]; for (const q of this.edgesW) { r -= q.len; if (r <= 0) { e = q; break; } }
    const dir = Math.random() < 0.5 ? 1 : -1, s = Math.random() * e.len, lane = Math.floor(Math.random() * e.lanes), P = {}; lanePoint(e, s, dir, lane, P);
    const dx = P.x - ph.x, dz = P.z - ph.z, d = Math.hypot(dx, dz); if (d < 100 || d > 360) return;
    const cf = G.camera.getWorldDirection(new THREE.Vector3()); if (d < 230 && (dx * cf.x + dz * cf.z) / d > 0.15) return;
    for (const c of this.cars) if ((c.x - P.x) ** 2 + (c.z - P.z) ** 2 < 150) return;
    let kind, k, mesh;
    const RM = DH.trafficModels;
    if (RM && RM.length) {
      // real models: mostly everyday cars, the odd city bus (fewer on the highway)
      const buses = RM.filter(m => m.bus), cars = RM.filter(m => !m.bus), m = buses.length && Math.random() < (e.kind === 'hwy' ? 0.05 : 0.1) ? buses[0] : cars[Math.floor(Math.random() * cars.length)];
      kind = m.bus ? 'bus' : m.name; k = { len: m.dims.len, wid: m.dims.wid, h: m.dims.hgt, mass: m.mass, spd: m.spd };
      mesh = new THREE.Mesh(m.geo, m.mats);
    } else {
      const kinds = e.kind === 'hwy' ? ['sedan', 'sedan', 'suv', 'truck', 'hatch', 'bus'] : ['sedan', 'hatch', 'sedan', 'suv', 'hatch', 'bus', 'truck']; kind = kinds[Math.floor(Math.random() * kinds.length)]; k = DH.TRAFFIC_KINDS[kind];
      mesh = new THREE.Mesh(DH.trafficGeo(kind, TCOLORS[Math.floor(Math.random() * TCOLORS.length)]), DH.trafficMat);
    }
    const blob = DH.shadowBlob(k.len, k.wid); mesh.add(blob); G.scene.add(mesh);
    const c = { isTraffic: true, kind, dims: { len: k.len, wid: k.wid, hgt: k.h }, mass: k.mass, Iz: k.mass * Math.pow(0.3 * k.len, 2), e, dir, lane, s, x: P.x, z: P.z, y: 0, yaw: Math.atan2(P.dx, P.dz), vx: 0, vz: 0, yawRate: 0, speed: Math.min(e.speed * k.spd, 12), cruise: e.speed * k.spd * (0.8 + Math.random() * 0.35), state: 'drive', mesh, next: null, lat: 0, px: P.x, pz: P.z, pyaw: 0, age: 0, nm: 99, hit: false, honkT: 0 };
    c.pyaw = c.yaw; c.vx = Math.sin(c.yaw) * c.speed; c.vz = Math.cos(c.yaw) * c.speed;
    c.onHit = info => { if (c.state === 'drive') { c.state = 'crashed'; c.crashT = 0; } c.hit = true; };
    c.restitution = 0.3; this.cars.push(c);
  }
  pickNext(c) {
    const w = this.w, node = c.dir > 0 ? c.e.b : c.e.a, N = w.nodes[node], opts = N.edges.filter(i => i !== c.e.id && w.edges[i].kind !== 'dirt');
    if (!opts.length) return { e: c.e, dir: -c.dir, s: c.dir > 0 ? c.e.len : 0, uturn: true };
    // prefer straight
    let best = null, bs = -9; const hx = c.dir * (c.dir > 0 ? 1 : 1);
    sampleEdge(c.e, c.dir > 0 ? c.e.len - 1 : 1, _p); const cx = _p.tx * c.dir, cz = _p.tz * c.dir;
    for (const i of opts) { const e2 = w.edges[i], fw = e2.a === node; sampleEdge(e2, fw ? 1 : e2.len - 1, _p); const nx = _p.tx * (fw ? 1 : -1), nz = _p.tz * (fw ? 1 : -1), dot = cx * nx + cz * nz, sc = dot * 0.9 + Math.random() * 1.4; if (sc > bs) { bs = sc; best = { e: e2, dir: fw ? 1 : -1, s: fw ? 0 : e2.len }; } }
    return best;
  }
  step(dt) {
    const G = this.G, ph = G.player.phys, w = this.w; this.t += dt; this.nmT = Math.max(0, this.nmT - dt); if (this.nmT === 0) this.nm = 0;
    if (this.t > 0.2 && this.cars.length < this.max) { this.t = 0; for (let i = 0; i < 3; i++) this.spawn(); }
    const T = {};
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const c = this.cars[i], dxp = c.x - ph.x, dzp = c.z - ph.z, dp = Math.hypot(dxp, dzp); c.age += dt;
      if (dp > 430 || (c.state === 'crashed' && c.crashT > 25 && dp > 80)) { G.scene.remove(c.mesh); this.cars.splice(i, 1); continue; }
      c.px = c.x; c.pz = c.z; c.pyaw = c.yaw;
      if (c.state === 'crashed') {
        c.crashT += dt; const sp = Math.hypot(c.vx, c.vz), dec = Math.min(sp, 7 * dt); if (sp > 0.01) { c.vx -= c.vx / sp * dec; c.vz -= c.vz / sp * dec; } c.yawRate *= 1 - 1.2 * dt; c.x += c.vx * dt; c.z += c.vz * dt; c.yaw = wrapPi(c.yaw + c.yawRate * dt); c.speed = sp;
        _tmp.length = 0; w.statics(c.x, c.z, 4, _tmp); for (const b of _tmp) DH.collideBox(c, b); c.y = w.groundAt(c.x, c.z); continue;
      }
      // follow lane with pure pursuit
      if (!c.next && c.s + (c.dir > 0 ? 0 : 0) > 0 && (c.dir > 0 ? c.e.len - c.s : c.s) < 40) c.next = this.pickNext(c);
      // look-ahead
      const L = 5 + c.speed * 0.35; let tgt;
      const remain = c.dir > 0 ? c.e.len - c.s : c.s;
      if (remain > L || !c.next) { const ss = clamp(c.s + c.dir * L, 0, c.e.len); tgt = lanePoint(c.e, ss, c.dir, c.lane % c.e.lanes, T); }
      else { const n = c.next, ss = clamp(n.s + n.dir * (L - remain), 0, n.e.len); tgt = lanePoint(n.e, ss, n.dir, c.lane % n.e.lanes, T); }
      // lateral dodge from player
      let tx = tgt.x, tz = tgt.z;
      const des = Math.atan2(tx - c.x, tz - c.z), err = wrapPi(des - c.yaw);
      const turn = clamp(err * 3.0, -0.9, 0.9) * Math.max(0.2, Math.min(1, c.speed / 4)) * 1.2; c.yawRate += (turn * clamp(c.speed / 6, 0.1, 1) - c.yawRate) * Math.min(1, dt * 6); c.yaw = wrapPi(c.yaw + c.yawRate * dt);
      // speed control
      let vt = c.cruise * (1 - clamp(Math.abs(err) * 0.9, 0, 0.7));
      const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
      const chk = (ox, oz, ovx, ovz, len, wid) => { const rx = ox - c.x, rz = oz - c.z, f = rx * fx + rz * fz, l = Math.abs(rx * fz - rz * fx); if (f > 0 && f < 10 + c.speed * 1.6 && l < wid + c.dims.wid * 0.5 + 0.9) { const gap = f - len / 2 - c.dims.len / 2, osp = ovx * fx + ovz * fz; vt = Math.min(vt, Math.max(0, osp * 0.9 - 0.3 + gap * 0.9)); if (gap < 2.5) vt = 0; return true; } return false; };
      chk(ph.x, ph.z, ph.vx, ph.vz, ph.dims.len, ph.dims.wid * 0.5);
      for (const o of this.cars) if (o !== c) chk(o.x, o.z, o.vx, o.vz, o.dims.len, o.dims.wid * 0.5);
      for (const o of G.cars) if (o !== ph) chk(o.x, o.z, o.vx, o.vz, o.dims.len, o.dims.wid * 0.5);
      // honk / spook when player screams up behind
      const rel = (ph.x - c.x) * fx + (ph.z - c.z) * fz; if (rel < 0 && rel > -22 && Math.abs((ph.x - c.x) * fz - (ph.z - c.z) * fx) < 3 && ph.speed > c.speed + 14) { vt = Math.max(vt, c.cruise * 1.1); if (c.honkT <= 0) { A.horn(clamp(-(ph.x - c.x) / 30, -1, 1)); c.honkT = 3; } }
      c.honkT -= dt;
      const ac = vt > c.speed ? 3.2 : 9; c.speed += clamp(vt - c.speed, -ac * dt, ac * dt * (c.kind === 'bus' ? 0.5 : 1));
      c.vx = Math.sin(c.yaw) * c.speed; c.vz = Math.cos(c.yaw) * c.speed; c.x += c.vx * dt; c.z += c.vz * dt; c.y = w.groundAt(c.x, c.z);
      // progress carrot
      c.s += c.dir * c.speed * dt;
      if ((c.dir > 0 && c.s >= c.e.len) || (c.dir < 0 && c.s <= 0)) {
        const n = c.next || this.pickNext(c), over = Math.abs(c.dir > 0 ? c.s - c.e.len : c.s); c.e = n.e; c.dir = n.dir; c.s = clamp(n.s + n.dir * over, 0, n.e.len); c.next = null; c.lane = Math.floor(Math.random() * c.e.lanes);
      }
      // near miss
      const d = Math.hypot(ph.x - c.x, ph.z - c.z), edge = d - c.dims.wid * 0.5 - ph.dims.wid * 0.5;
      if (ph.speed > 20 && !c.hit) { if (edge < 2.6) c.nm = Math.min(c.nm, edge); else if (c.nm < 2.6 && c.nm > 0.05 && d > 5) { const pts = 60 + Math.round((2.6 - c.nm) * 80); this.nm++; this.nmT = 4; G.addCash(pts, 'NEAR MISS' + (this.nm > 1 ? ' x' + this.nm : '')); ph.nitro = Math.min(ph.nitroCap, ph.nitro + 0.05 * Math.min(this.nm, 4)); c.nm = 99; G.missions && G.missions.onNearMiss && G.missions.onNearMiss(); } else if (edge > 3.5) c.nm = 99; }
    }
    // collisions with physics cars
    for (const c of this.cars) for (const o of G.cars) { if (DH.collideBodies(c, o)) { if (o === ph) { c.hit = true; } } }
    for (let i = 0; i < this.cars.length; i++) for (let j = i + 1; j < this.cars.length; j++) { const a = this.cars[i], b = this.cars[j]; if (a.state === 'crashed' || b.state === 'crashed') if (DH.collideBodies(a, b)) { if (a.state === 'drive') a.state = 'crashed', a.crashT = 0; if (b.state === 'drive') b.state = 'crashed', b.crashT = 0; } }
  }
  sync(alpha) { for (const c of this.cars) { c.mesh.position.set(lerp(c.px, c.x, alpha), c.y, lerp(c.pz, c.z, alpha)); c.mesh.rotation.y = c.pyaw + wrapPi(c.yaw - c.pyaw) * alpha; } }
}
const _tmp = [];

// ---------------- Police ----------------
class Police {
  constructor(G, world) { this.G = G; this.w = world; this.cops = []; this.heat = 0; this.level = 0; this.lostT = 0; this.spawnT = 0; this.blockT = 15; this.last = { x: 0, z: 0 }; this.sees = false; this.bustT = 0; this.escapeBanner = 0; this.shown = -1; }
  addHeat(v) { if (this.G.noHeat) return; const old = this.level; this.heat = clamp(this.heat + v, 0, 5.99); this.lostT = 0; this.updateLevel(old); }
  setLevel(l) { const old = this.level; this.heat = Math.max(this.heat, l); this.lostT = 0; this.updateLevel(old); }
  updateLevel(old) { this.level = Math.floor(this.heat); this.G.wanted = this.level; if (old === 0 && this.level > 0) { this.blockT = 18; this.spawnT = 1.5; } if (this.level > old) { A.tone('square', 600, 900, 0.3, 0.12); this.G.msg('WANTED LEVEL ' + this.level, '#ff3b4a', true); } if (this.level > 0) this.G.missions && (this.G.missions.wantedWarn = true); this.hud(); }
  clear(escaped) { const had = this.level; this.heat = 0; this.level = 0; this.G.wanted = 0; this.retire(); if (escaped && had > 0) { this.G.msg('ESCAPED!', '#7dff9a', true); this.G.addCash(had * 250, 'ESCAPE BONUS'); this.G.save.stats.escapes++; A.good(); this.G.missions && this.G.missions.onEscape && this.G.missions.onEscape(); } this.hud(); }
  retire() { for (const c of this.cops) { c.retire = true; if (c.rb) this.remove(c); } this.cops = this.cops.filter(c => !c.removed); }
  hud() { const s = document.getElementById('stars'); if (!s) return; [...s.querySelectorAll('.s')].forEach((e, i) => e.classList.toggle('on', i < this.level)); s.classList.toggle('flash', this.level > 0 && !this.sees); document.getElementById('starTxt').textContent = this.level > 0 ? (this.sees ? 'PURSUIT' : 'SEARCHING ' + Math.max(0, Math.ceil(10 - this.lostT)) + 's') : ''; }
  onPlayerHit(info, amt) {
    const o = info.other; if (!o) { if (info.kind === 'pole' && info.dv > 3) this.addHeat(0.04); return; }
    if (o.isTraffic && info.dv > 1.5) this.addHeat(0.22); else if (o.isCop && info.dv > 1.2) this.addHeat(0.35);
  }
  spawnCop(rb) {
    const G = this.G, w = this.w, ph = G.player.phys, lvl = this.level; const spec = DH.CARS[(lvl >= 4 && Math.random() < 0.6) ? 'interceptor' : 'cruiser'];
    let pos = null;
    if (rb) pos = rb; else for (let t = 0; t < 14 && !pos; t++) {
      const e = w.edges[Math.floor(Math.random() * w.edges.length)]; if (e.kind === 'dirt') continue; const s = Math.random() * e.len, P = {}; sampleEdge(e, s, P); const d = Math.hypot(P.x - ph.x, P.z - ph.z);
      if (d < 130 || d > 260) continue; const cf = G.camera.getWorldDirection(new THREE.Vector3()); if (((P.x - ph.x) * cf.x + (P.z - ph.z) * cf.z) / d > 0.3 && !w.losBlocked(ph.x, ph.z, P.x, P.z)) continue; pos = { x: P.x, z: P.z, yaw: Math.atan2(P.tx, P.tz) };
    }
    if (!pos) return null;
    const phys = new DH.CarPhysics(spec); phys.reset(pos.x, pos.z, pos.yaw, w.groundAt(pos.x, pos.z)); phys.isCop = true; phys.tune = DH.defaultTune(); phys.tune.assist = 0.7; phys.input = { throttle: 0, brake: 0, steer: 0, handbrake: 0 }; phys.nitro = 0;
    const mesh = G.makeCarMesh(spec.id, { paint: spec.colors[0], rim: 'disc', rimColor: '#222' }); G.scene.add(mesh.root);
    const cop = { phys, mesh, spec, state: 'chase', stuckT: 0, backT: 0, path: null, pi: 0, pathT: 0, id: Math.random(), rb: !!rb, dead: false, retire: false, age: 0 }; phys.isCop = true; phys.cop = cop; phys.mass = spec.mass; phys.damageScale = 1.3;
    phys.onHit = info => { const am = DH.carHitDamage(phys, info); if (info.dv > 2) { mesh.dent(info.lf, info.ll, am + 0.02); if (info.other === G.player.phys) { A.impact(0.3); } } if (phys.health <= 0 && !cop.dead) { cop.dead = true; cop.deadT = 0; if (!rb) { this.addHeat(0.5); G.msg('COP DOWN', '#7dff9a'); } } };
    G.cars.push(phys); this.cops.push(cop); G.snap(phys); return cop;
  }
  remove(c) { this.G.scene.remove(c.mesh.root); this.G.cars = this.G.cars.filter(x => x !== c.phys); c.removed = true; }
  step(dt) {
    const G = this.G, w = this.w, ph = G.player.phys; this.spawnT -= dt; this.blockT -= dt;
    // vision
    let sees = false, near = 1e9;
    for (const c of this.cops) { if (c.dead || c.rb) continue; const d = Math.hypot(c.phys.x - ph.x, c.phys.z - ph.z); near = Math.min(near, d); if (d < 230 && !w.losBlocked(c.phys.x, c.phys.z, ph.x, ph.z)) { sees = true; break; } }
    if (this.stepHeli(dt)) sees = true;
    this.stepSpikes(dt);
    this.sees = sees;
    if (this.level > 0) {
      if (sees) { this.lostT = 0; this.last.x = ph.x; this.last.z = ph.z; }
      else { this.lostT += dt; if (this.lostT > 10) { this.heat -= 0.5 * dt * 3; if (this.heat < 1) { this.clear(true); } else { const o = this.level; this.level = Math.floor(this.heat); G.wanted = this.level; } } }
      const want = [0, 2, 3, 4, 6, 8][this.level], active = this.cops.filter(c => !c.dead && !c.rb && !c.retire).length;
      if (active < want && this.spawnT <= 0) { this.spawnT = 1.8; this.spawnCop(); }
      if (this.level >= 3 && this.blockT <= 0) { this.blockT = 24; this.makeBlock(); }
      this.hud(); G.hudWanted = true;
      // busted
      let close = 0; for (const c of this.cops) if (!c.dead && !c.rb && Math.hypot(c.phys.x - ph.x, c.phys.z - ph.z) < 10) close++;
      if (close >= 2 && ph.speed < 5) { this.bustT += dt; G.hint('BUSTING… ' + (3 - this.bustT).toFixed(1)); G.hintLock = true; if (this.bustT > 3) this.busted(); } else { if (this.bustT > 0) { G.hintLock = false; G.hint(); } this.bustT = Math.max(0, this.bustT - dt * 2); }
    }
    for (let i = this.cops.length - 1; i >= 0; i--) {
      const c = this.cops[i], p = c.phys; c.age += dt; const dp = Math.hypot(p.x - ph.x, p.z - ph.z);
      if (c.dead) { c.deadT += dt; p.input = { throttle: 0, brake: 0.5, steer: 0, handbrake: 1 }; if (c.deadT > 12 && dp > 40) { this.remove(c); this.cops.splice(i, 1); } continue; }
      if (c.rb) { p.input = { throttle: 0, brake: 1, steer: 0, handbrake: 1 }; if (dp > 480 || this.level < 3) { this.remove(c); this.cops.splice(i, 1); } continue; }
      if (c.retire) { p.input = { throttle: 0.5, brake: 0, steer: 0, handbrake: 0 }; if (dp > 90 || c.age > 40) { this.remove(c); this.cops.splice(i, 1); } continue; }
      if (dp > 520) { this.remove(c); this.cops.splice(i, 1); continue; }
      this.drive(c, dt, sees);
    }
    if (this.level === 0 && this.cops.length && !this.cops.every(c => c.retire || c.rb)) this.retire();
  }
  makeBlock() {
    const G = this.G, w = this.w, ph = G.player.phys, vd = ph.speed > 8 ? Math.atan2(ph.vx, ph.vz) : ph.yaw;
    for (const d of [300, 240, 360, 200]) {
      const px = ph.x + Math.sin(vd) * d, pz = ph.z + Math.cos(vd) * d, r = w.nearestRoad(px, pz); if (!r.edge || r.edge.kind === 'hill' && false) continue; const dd = Math.hypot(r.x - ph.x, r.z - ph.z); if (dd < 150 || dd > 380) continue;
      const nx = Math.cos(r.yaw), nz = -Math.sin(r.yaw), n = r.edge.kind === 'hwy' ? 5 : 3, sp = r.edge.kind === 'hwy' ? 7 : 5.2;
      for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * sp; this.spawnCop({ x: r.x + nx * o, z: r.z + nz * o, yaw: r.yaw + Math.PI / 2 + (i % 2 ? 0.25 : -0.2) }); }
      // 4+ stars: a spike strip across the road on the approach side, in front of the block
      if (this.level >= 4) { const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw), sg = Math.sign((ph.x - r.x) * fx + (ph.z - r.z) * fz) || 1; this.addSpikes(r.x + fx * sg * 26, r.z + fz * sg * 26, r.yaw, (n - 1) * sp + 9); }
      G.msg(this.level >= 4 ? 'ROADBLOCK + SPIKES AHEAD' : 'ROADBLOCK AHEAD', '#ff6a6a'); return;
    }
  }
  // ---- spike strips: drive over one and your tyres shred (much less grip and speed) until you repair or 25 s pass
  addSpikes(x, z, yaw, len) {
    const G = this.G, grp = new THREE.Group(), y = this.w.groundAt(x, z) + 0.06;
    const base = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.6), new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.6, metalness: 0.5 })); grp.add(base);
    const spk = new THREE.InstancedMesh(new THREE.ConeGeometry(0.06, 0.22, 4), new THREE.MeshStandardMaterial({ color: 0xc8ccd4, metalness: 0.9, roughness: 0.25 }), Math.floor(len / 0.35)), m = new THREE.Matrix4();
    for (let i = 0; i < spk.count; i++) { m.makeTranslation(-len / 2 + 0.2 + i * 0.35, 0.13, (i % 2 ? 0.15 : -0.15)); spk.setMatrixAt(i, m); } grp.add(spk);
    grp.position.set(x, y, z); grp.rotation.y = yaw + Math.PI / 2; G.scene.add(grp);   // length runs across the road
    (this.spikes || (this.spikes = [])).push({ x, z, yaw, len, grp, t: 0 });
  }
  stepSpikes(dt) {
    const G = this.G, ph = G.player.phys;
    if (ph.spikedT > 0) { ph.spikedT -= dt; if (ph.spikedT <= 0 || ph.health >= 0.999 && ph._spikeHealth < 0.999) this.unspike(); }
    for (let i = (this.spikes || []).length - 1; i >= 0; i--) {
      const S = this.spikes[i]; S.t += dt; const dx = ph.x - S.x, dz = ph.z - S.z, along = dx * Math.cos(S.yaw) - dz * Math.sin(S.yaw), across = dx * Math.sin(S.yaw) + dz * Math.cos(S.yaw);
      if (Math.abs(along) < S.len / 2 + 0.5 && Math.abs(across) < 1.4 && ph.grounded && !(ph.spikedT > 0)) this.spike();
      if (S.t > 45 || Math.hypot(dx, dz) > 500) { G.scene.remove(S.grp); this.spikes.splice(i, 1); }
    }
  }
  spike() {
    const G = this.G, ph = G.player.phys, T = ph.tune; ph.spikedT = 25; ph._spikeHealth = ph.health; ph._spikeGrip = [T.gripF, T.gripR];
    T.gripF *= 0.55; T.gripR *= 0.5; ph._spikeSpec = ph.spec; ph.spec = Object.assign({}, ph.spec, { topSpeed: ph.spec.topSpeed * 0.55 });
    G.msg('TYRES SPIKED!', '#ff6a6a', true); A.impact(0.5); G.shakeAmt = Math.max(G.shakeAmt || 0, 0.8);
    for (let i = 0; i < 30; i++) G.sparks && G.sparks.emit(ph.x + (Math.random() - 0.5) * 2, ph.y + 0.2, ph.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 4, 1 + Math.random() * 3, (Math.random() - 0.5) * 4, 0.5, 0.4, 0.1, 1, 0.6, 0.2, 0.8);
  }
  unspike() {
    const ph = this.G.player.phys; if (!ph._spikeGrip) return; ph.tune.gripF = ph._spikeGrip[0]; ph.tune.gripR = ph._spikeGrip[1]; ph.spec = ph._spikeSpec || ph.spec; ph._spikeGrip = null; ph.spikedT = 0;
    this.G.toast('Tyres fixed', 1400);
  }
  // ---- helicopter: joins at 4+ stars, hovers over you with a searchlight and keeps you spotted unless you outrun it
  stepHeli(dt) {
    const G = this.G, ph = G.player.phys;
    if (this.level >= 4 && !this.heli) this.heli = makeHeli(G, ph);
    const H = this.heli; if (!H) return false;
    if (this.level < 4) { H.leave = true; }
    const tx = ph.x + ph.vx * 1.2, tz = ph.z + ph.vz * 1.2;
    if (H.leave) { H.x += H.vx * dt; H.z += H.vz * dt; H.y += 6 * dt; if (Math.hypot(H.x - ph.x, H.z - ph.z) > 600) { G.scene.remove(H.grp, H.beam, H.pool); this.heli = null; return false; } }
    else { const dx = tx - H.x, dz = tz - H.z, d = Math.hypot(dx, dz) || 1, sp = Math.min(38, d * 0.9); H.vx += (dx / d * sp - H.vx) * Math.min(1, dt * 1.2); H.vz += (dz / d * sp - H.vz) * Math.min(1, dt * 1.2); H.x += H.vx * dt; H.z += H.vz * dt; H.y += (this.w.groundAt(H.x, H.z) + 55 - H.y) * Math.min(1, dt); }
    H.grp.position.set(H.x, H.y, H.z); H.grp.rotation.y = Math.atan2(H.vx, H.vz); H.grp.rotation.x = Math.min(0.35, Math.hypot(H.vx, H.vz) / 100); H.rotor.rotation.y += dt * 40; H.tail.rotation.x += dt * 60;
    // searchlight: cone from the heli to a pool on the ground near you
    const gx = H.x + (ph.x - H.x) * 0.85, gz = H.z + (ph.z - H.z) * 0.85, gy = this.w.groundAt(gx, gz), len = Math.hypot(gx - H.x, gy - H.y, gz - H.z);
    H.beam.position.set((H.x + gx) / 2, (H.y + gy) / 2, (H.z + gz) / 2); H.beam.scale.set(1, len, 1); H.beam.lookAt(gx, gy, gz); H.beam.rotateX(Math.PI / 2);
    H.pool.position.set(gx, gy + 0.15, gz); const on = G.night > 0.3; H.beam.visible = H.pool.visible = on && !H.leave;
    H.lamp.material.color.setHex((G.time * 2.5 | 0) % 2 ? 0xff2030 : 0x30ff60);
    // rotor thump, louder the closer it is
    const hd = Math.hypot(H.x - ph.x, H.z - ph.z, H.y - ph.y); H.thT -= dt; if (H.thT <= 0) { H.thT = 0.115; A.burst('lowpass', 95, 0.09, clamp(1 - hd / 260, 0, 1) * 0.22); }
    return !H.leave && Math.hypot(H.x - ph.x, H.z - ph.z) < 90;   // spotted from above
  }
  busted() {
    const G = this.G; this.bustT = 0; G.hintLock = false; G.hint(); const fine = Math.min(G.save.cash, 300 + this.level * 150); G.msg('BUSTED!', '#ff3b4a', true); A.bad();
    G.fade(() => { G.addCash(-fine, 'FINE'); this.clear(false); G.missions && G.missions.fail('Busted'); const r = G.world.nearestRoad(G.player.phys.x, G.player.phys.z); G.respawnAt(r.x, r.z, r.yaw); });
  }
  drive(c, dt, sees) {
    const G = this.G, w = this.w, ph = G.player.phys, p = c.phys, inp = p.input, lvl = this.level;
    // target selection
    let tx, tz, direct = false; const dist = Math.hypot(ph.x - p.x, ph.z - p.z);
    c.pathT -= dt;
    if (sees && dist < 160 && !w.losBlocked(p.x, p.z, ph.x, ph.z)) {
      direct = true; const lead = clamp(dist / 40, 0, 1.2); tx = ph.x + ph.vx * lead * 0.5; tz = ph.z + ph.vz * lead * 0.5; c.path = null;
      // close in, cops split up: some aim alongside your front wheels to box you in / PIT you instead of all queuing behind
      if (dist < 45 && ph.speed > 6) { const side = (c.id < 0.5 ? 1 : -1) * (lvl >= 2 ? 1 : 0), py = Math.atan2(ph.vx, ph.vz); tx += Math.cos(py) * side * 3.2 + Math.sin(py) * 3; tz += -Math.sin(py) * side * 3.2 + Math.cos(py) * 3; }
    }
    else {
      if (!c.path || c.pathT <= 0) { c.pathT = 2.5; const tgt = sees ? ph : this.last, na = w.nearestNode(p.x, p.z), nb = w.nearestNode(tgt.x, tgt.z); c.path = findPath(w, na, nb); c.pi = 0; }
      if (c.path && c.path.length) { while (c.pi < c.path.length - 1 && Math.hypot(c.path[c.pi].x - p.x, c.path[c.pi].z - p.z) < 16) c.pi++; const q = c.path[Math.min(c.path.length - 1, c.pi + 1)]; tx = q.x; tz = q.z; } else { tx = ph.x; tz = ph.z; }
    }
    const des = Math.atan2(tx - p.x, tz - p.z); let err = wrapPi(des - p.yaw);
    // whiskers
    const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), L = 9 + p.speed * 0.9; let fb = false, lb = false, rb = false;
    for (const t of [0.35, 0.7, 1]) { const d = L * t; if (w.solidAt(p.x + sy * d, p.z + cy * d)) fb = true; if (w.solidAt(p.x + Math.sin(p.yaw + 0.55) * d, p.z + Math.cos(p.yaw + 0.55) * d)) lb = true; if (w.solidAt(p.x + Math.sin(p.yaw - 0.55) * d, p.z + Math.cos(p.yaw - 0.55) * d)) rb = true; }
    let steer = clamp(err * 2.6, -1, 1), thr = 1, brk = 0;
    if (lb && !rb) steer = Math.min(steer, -0.7); else if (rb && !lb) steer = Math.max(steer, 0.7); else if (fb) { steer = err >= 0 ? 0.9 : -0.9; }
    if (fb) { thr = 0.3; if (p.speed > 14) brk = 0.6; }
    const lim = (c.spec.id === 'interceptor' ? 1.08 : 1) * (0.78 + lvl * 0.06);
    const cornerV = (direct ? 60 : 28) / (1 + Math.abs(err) * 2.2) + 6; if (p.speed > cornerV) { thr = 0; brk = clamp((p.speed - cornerV) / 12, 0, 0.8); }
    if (p.speed > c.spec.topSpeed * lim) thr = 0.3;
    if (direct && dist < 14 && ph.speed < 6) { thr = 0; brk = 0.6; }
    if (Math.abs(err) > 1.9 && p.speed > 6 && !direct) { thr = 0.5; }
    // handbrake turn for sharp corners at speed
    inp.handbrake = (Math.abs(err) > 1.3 && p.speed > 14 && Math.abs(err) < 2.8) ? 1 : 0;
    // stuck / reverse
    if (c.backT > 0) { c.backT -= dt; inp.throttle = 0; inp.brake = 1; inp.steer = -c.backSteer; inp.handbrake = 0; return; }
    if (p.speed < 1.5 && thr > 0.5) { c.stuckT += dt; if (c.stuckT > 1.1) { c.stuckT = 0; c.backT = 1.2; c.backSteer = steer; } } else c.stuckT = Math.max(0, c.stuckT - dt);
    if (p.flipped) { c.flipT = (c.flipT || 0) + dt; if (c.flipT > 3) { p.upright(G.env); c.flipT = 0; } }
    inp.throttle = thr; inp.brake = brk; inp.steer = steer; inp.nitro = lvl >= 5 && direct && dist > 40;
  }
  sync(alpha) { for (const c of this.cops) { const rs = this.G.renderState(c.phys, alpha); c.mesh.sync(rs); c.mesh.setBrake(c.phys.braking > 0.1); const on = (this.G.time * 5 | 0) % 2; if (c.mesh.bar) { c.mesh.bar.r.color.setHex(on && !c.dead ? 0xff1020 : 0x220004); c.mesh.bar.b.color.setHex(!on && !c.dead ? 0x2050ff : 0x000422); } } }
  sirenInfo(cam) {
    if (this.level <= 0) return { vol: 0, pan: 0 }; let best = 1e9, pan = 0; const rx = Math.cos(Math.atan2(cam.getWorldDirection(new THREE.Vector3()).x, cam.getWorldDirection(new THREE.Vector3()).z));
    const f = cam.getWorldDirection(new THREE.Vector3());
    for (const c of this.cops) { if (c.dead || c.rb) continue; const dx = c.phys.x - cam.position.x, dz = c.phys.z - cam.position.z, d = Math.hypot(dx, dz); if (d < best) { best = d; pan = -(dx * f.z - dz * f.x) / (d || 1); } }
    return { vol: clamp(1 - best / 300, 0, 1) ** 1.5, pan };
  }
}
function makeHeli(G, ph) {
  const grp = new THREE.Group(), body = new THREE.MeshStandardMaterial({ color: 0x1c2333, roughness: 0.5, metalness: 0.4 }), stripe = new THREE.MeshStandardMaterial({ color: 0xe8ecf2, roughness: 0.5 });
  const cab = new THREE.Mesh(new THREE.SphereGeometry(1.6, 14, 10), body); cab.scale.set(1, 0.9, 1.7); grp.add(cab);
  const glass = new THREE.Mesh(new THREE.SphereGeometry(1.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0a1018, roughness: 0.1, metalness: 0.8 })); glass.position.set(0, 0.25, 1.3); glass.rotation.x = 0.5; grp.add(glass);
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.4, 6, 8), body); boom.rotation.x = Math.PI / 2; boom.position.set(0, 0.3, -4.3); grp.add(boom);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.9), stripe); fin.position.set(0, 0.9, -7.1); grp.add(fin);
  for (const sx of [-0.9, 0.9]) { const sk = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 3.4), stripe); sk.position.set(sx, -1.5, 0.2); grp.add(sk); }
  const rotor = new THREE.Group(); for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 11), body); b.rotation.y = i * Math.PI / 4 * 2; rotor.add(b); } rotor.position.y = 1.7; grp.add(rotor);
  const tail = new THREE.Group(); for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.8, 0.15), body); b.rotation.x = i * Math.PI / 2; tail.add(b); } tail.position.set(0.25, 0.9, -7.1); grp.add(tail);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2030 })); lamp.position.set(0, -1.3, -6.9); grp.add(lamp);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xbfd4ff, transparent: true, opacity: 0.022, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 6, 1, 20, 1, true), beamMat); G.scene.add(beam);
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const cg = cv.getContext('2d'), gr = cg.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.55, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); cg.fillStyle = gr; cg.fillRect(0, 0, 128, 128);
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), color: 0x9fb4d8, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })); pool.rotation.x = -Math.PI / 2; G.scene.add(pool);
  const a = Math.random() * 6.28, H = { grp, rotor, tail, lamp, beam, pool, x: ph.x + Math.sin(a) * 260, z: ph.z + Math.cos(a) * 260, y: 90, vx: 0, vz: 0, thT: 0, leave: false };
  grp.traverse(o => { if (o.isMesh) o.castShadow = true; }); G.scene.add(grp);
  G.msg('POLICE HELICOPTER', '#ff6a6a'); return H;
}
DH.Traffic = Traffic; DH.Police = Police;
})(window);
