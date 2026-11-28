// Drift Heist - free-roam life: speed traps, exhaust backfire, storm lightning, bird flocks, radio card, photo mode, cruise tools
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE, clamp = DH.clamp, lerp = DH.lerp, A = DH.audio, $ = id => document.getElementById(id);

// speed traps sit on the long straights; pass under the gantry to record your speed
const TRAPS = [
  { id: 't_coast', name: 'COAST HIGHWAY', x: 700, z: -620, axis: 'z', w: 36 },
  { id: 't_desert', name: 'DESERT STRAIGHT', x: 1000, z: 147, axis: 'x', w: 36 },
  { id: 't_runway', name: 'RUNWAY', x: 1330, z: -180, axis: 'z', w: 82 },
  { id: 't_avenue', name: 'CENTRAL AVENUE', x: 0, z: 75, axis: 'z', w: 18 },
  { id: 't_harbor', name: 'HARBOR ROAD', x: -75, z: 450, axis: 'x', w: 18 },
  { id: 't_south', name: 'COAST SOUTH', x: 700, z: 330, axis: 'z', w: 36 }
];

class FreeRoam {
  constructor(G, world) {
    this.G = G; this.w = world; this.t = 0; this.cool = {}; this.boltT = 10 + Math.random() * 10; this.thrWas = 0; this.gearWas = 0; this.popQ = [];
    G.save.traps = G.save.traps || {};
    this.buildTraps(); this.buildBirds();
    if (G.markerList) for (const t of TRAPS) G.markerList.push({ type: 'trap', label: 'SPEED TRAP', x: t.x, z: t.z, color: '#4dffb8', shape: 'sq', sub: 'trap', passive: true });
  }
  buildTraps() {
    const G = this.G, w = this.w, grp = this.grp = new THREE.Group(); G.scene.add(grp);
    const post = new THREE.MeshStandardMaterial({ color: 0x2a2d36, roughness: 0.5, metalness: 0.6 }), glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 3, 1.8) });
    this.trapGlow = glow;
    for (const t of TRAPS) {
      const g = new THREE.Group(), y = w.groundAt(t.x, t.z), hw = t.w / 2 + 1.5;
      for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7, 0.5), post); p.position.set(s * hw, 3.5, 0); g.add(p); }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 + 0.6, 0.6, 0.7), post); beam.position.y = 7; g.add(beam);
      const bar = new THREE.Mesh(new THREE.BoxGeometry(hw * 2 - 1, 0.12, 0.08), glow); bar.position.set(0, 6.6, 0.36); g.add(bar); const bar2 = bar.clone(); bar2.position.z = -0.36; g.add(bar2);
      for (const s of [-1, 1]) { const cam = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.9), post); cam.position.set(s * hw * 0.4, 6.4, 0); g.add(cam); const lens = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), glow); lens.position.set(s * hw * 0.4, 6.4, 0.46); g.add(lens); }
      g.position.set(t.x, y, t.z); if (t.axis === 'x') g.rotation.y = Math.PI / 2; grp.add(g);
      for (const s of [-1, 1]) { const px = t.axis === 'z' ? t.x + s * hw : t.x, pz = t.axis === 'z' ? t.z : t.z + s * hw; w.addBox(px - 0.35, px + 0.35, pz - 0.35, pz + 0.35, 'pole', true); }
    }
  }
  buildBirds() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, -1, 0.2, -0.2, 0, 0, -0.3, 0, 0, 0.3, 1, 0.2, -0.2, 0, 0, -0.3], 3)); g.computeVertexNormals();
    this.birds = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0x1a1622, side: THREE.DoubleSide }), 36); this.birds.frustumCulled = false; this.G.scene.add(this.birds);
    this.bird = []; for (let i = 0; i < 36; i++) this.bird.push({ a: Math.random() * 6.28, r: 20 + Math.random() * 40, h: Math.random() * 12, ph: Math.random() * 6.28, sp: 0.9 + Math.random() * 0.3 });
    this.flock = { x: 0, z: 0, a: 0 }; this._d = new THREE.Object3D();
  }
  // ---------- per frame ----------
  update(dt) {
    const G = this.G, ph = G.player.phys; this.t += dt;
    this.traps(dt, ph); this.backfire(dt, ph); this.weather(dt); this.flockStep(dt, ph);
    this.trapGlow.color.setRGB(0.4, 2 + Math.sin(this.t * 4) * 1, 1.4);
    for (let i = this.popQ.length - 1; i >= 0; i--) { const q = this.popQ[i]; q.t -= dt; if (q.t <= 0) { this.pop(q.big); this.popQ.splice(i, 1); } }
  }
  traps(dt, ph) {
    const G = this.G;
    for (const t of TRAPS) {
      const k = t.id; if ((this.cool[k] || 0) > 0) { this.cool[k] -= dt; continue; }
      const along = t.axis === 'z' ? ph.z - t.z : ph.x - t.x, across = t.axis === 'z' ? ph.x - t.x : ph.z - t.z;
      if (Math.abs(across) > t.w / 2 + 2 || Math.abs(along) > 3 || ph.speed < 8) continue;
      this.cool[k] = 4; const kmh = Math.round(ph.speed * 3.6), best = G.save.traps[k] || 0;
      if (kmh > best) { G.save.traps[k] = kmh; G.msg('SPEED TRAP ' + kmh + ' km/h · NEW BEST!', '#4dffb8', true); A.good(); G.flash('#4dffb8', 0.12); if (best) G.addCash(Math.min(500, (kmh - best) * 10), 'RECORD BONUS'); }
      else G.msg('SPEED TRAP ' + kmh + ' km/h  (best ' + best + ')', '#bfffe8');
      A.tone('square', 1400, null, 0.06, 0.08);
    }
  }
  // lifting off the gas at high revs (or banging an upshift) pops flames out of the exhaust
  backfire(dt, ph) {
    const thr = ph.throttleOut, rf = ph.rpm / ph.spec.maxRpm;
    if (this.thrWas > 0.75 && thr < 0.25 && rf > 0.62 && ph.speed > 8) { const n = 2 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) this.popQ.push({ t: 0.04 + i * (0.07 + Math.random() * 0.08), big: i === 0 }); }
    if (ph.gear > this.gearWas && thr > 0.8 && rf > 0.45 && Math.random() < 0.6) this.popQ.push({ t: 0.02, big: false });
    this.thrWas = thr; this.gearWas = ph.gear;
  }
  pop(big) {
    const G = this.G, P = G.player; if (!P.flames || !P.flames[0]) return;
    const ph = P.phys, sy = Math.sin(ph.yaw), cy = Math.cos(ph.yaw), v = new THREE.Vector3();
    for (const f of P.flames) { f.getWorldPosition(v); for (let i = 0; i < (big ? 7 : 4); i++) G.sparks.emit(v.x, v.y, v.z, -sy * (5 + Math.random() * 4) + ph.vx * 0.9 + (Math.random() - 0.5) * 2, Math.random() * 1.2, -cy * (5 + Math.random() * 4) + ph.vz * 0.9 + (Math.random() - 0.5) * 2, 0.12 + Math.random() * 0.1, big ? 0.55 : 0.4, 0.1, 1, 0.55 + Math.random() * 0.2, 0.15, 1); }
    A.burst('bandpass', big ? 260 : 420, big ? 0.09 : 0.05, big ? 0.32 : 0.18, 1.4); if (big) A.burst('lowpass', 120, 0.12, 0.25, 1);
  }
  // heavy rain brings lightning: sky flash, then thunder after the "distance" delay
  weather(dt) {
    const G = this.G; if (G.rain < 0.55) return;
    this.boltT -= dt * (0.5 + G.rain);
    if (this.boltT <= 0) { this.boltT = 7 + Math.random() * 14; const d = 0.4 + Math.random() * 2.2;
      G.flash('#dfe6ff', 0.32 + Math.random() * 0.2); setTimeout(() => G.flash('#dfe6ff', 0.18), 110);
      const h = G.hemi, i0 = h.intensity; h.intensity = i0 + 1.6; setTimeout(() => { h.intensity = i0; }, 140);
      setTimeout(() => A.thunder(), d * 1000); }
  }
  flockStep(dt, ph) {
    const G = this.G, f = this.flock, vis = G.night < 0.45 && G.rain < 0.5; this.birds.visible = vis; if (!vis) return;
    f.a += dt * 0.12; const tx = ph.x + Math.sin(f.a) * 140, tz = ph.z + Math.cos(f.a * 0.8) * 140; f.x += (tx - f.x) * Math.min(1, dt * 0.3); f.z += (tz - f.z) * Math.min(1, dt * 0.3);
    if (Math.hypot(f.x - ph.x, f.z - ph.z) > 400) { f.x = tx; f.z = tz; }
    const d = this._d, base = Math.max(55, this.w.groundAt(f.x, f.z) + 45);
    this.bird.forEach((b, i) => { b.a += dt * 0.35 * b.sp; const x = f.x + Math.cos(b.a) * b.r, z = f.z + Math.sin(b.a) * b.r, flap = Math.sin(this.t * 9 * b.sp + b.ph);
      d.position.set(x, base + b.h + flap * 0.3, z); d.rotation.set(0, b.a + Math.PI, flap * 0.5); d.scale.set(1.3, 1 + flap * 0.8, 1.3); d.updateMatrix(); this.birds.setMatrixAt(i, d.matrix); });
    this.birds.instanceMatrix.needsUpdate = true;
  }
  dispose() { this.G.scene.remove(this.grp, this.birds); }
}
FreeRoam.TRAPS = TRAPS;
DH.FreeRoam = FreeRoam;
})(window);
