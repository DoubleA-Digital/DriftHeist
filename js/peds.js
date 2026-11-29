// Drift Heist - pedestrians: people strolling the downtown sidewalks around the player. They walk laps of their block,
// swing their legs and arms, and jump out of the way of a car coming at them (nobody ever gets hit).
// Real low-poly characters (people.js) once loaded, instanced per character and body part; simple figures until then.
// Walkers far away are recycled near the player.
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
const N = 110, G0 = -450, STEP = 150, INSET = 11.2;   // city grid: roads every 150 m from -450..450; sidewalk runs ~11 m in from each road centreline
const SHIRTS = [0x2b5fa8, 0xa83232, 0x2f8a57, 0xd8d2c4, 0x1d1d22, 0xc9a227, 0x6b3fa0, 0xe07b39, 0x3a8fa8, 0x8a8f98, 0xb04c7a, 0x4a4a52];
const PANTS = [0x1f2633, 0x2b2b30, 0x4a3b2a, 0x34495e, 0x15151a, 0x6b6b70];

DH.Pedestrians = class {
  constructor(scene, world) {
    this.w = world;
    const body = new THREE.CylinderGeometry(0.2, 0.17, 0.62, 8); body.translate(0, 1.18, 0);
    const head = new THREE.SphereGeometry(0.13, 10, 8); head.translate(0, 1.64, 0);
    const arms = new THREE.BoxGeometry(0.58, 0.09, 0.09); arms.translate(0, 1.36, 0);   // shoulders bar (arms read as a swing via body roll)
    const top = mergeGeos([body, head, arms]);
    const leg = new THREE.BoxGeometry(0.13, 0.86, 0.14); leg.translate(0, -0.43, 0);   // pivots at the hip
    const mat = new THREE.MeshLambertMaterial({ vertexColors: false });
    this.top = new THREE.InstancedMesh(top, mat, N); this.legL = new THREE.InstancedMesh(leg, mat.clone(), N); this.legR = new THREE.InstancedMesh(leg, this.legL.material, N);
    for (const m of [this.top, this.legL, this.legR]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = true; scene.add(m); }
    const c = new THREE.Color(); this.p = [];
    for (let i = 0; i < N; i++) {
      this.top.setColorAt(i, c.set(SHIRTS[i % SHIRTS.length]).convertSRGBToLinear()); const pc = c.set(PANTS[i % PANTS.length]).convertSRGBToLinear();
      this.legL.setColorAt(i, pc); this.legR.setColorAt(i, pc);
      this.p.push({ bx: 0, bz: 0, s: 0, dir: 1, sp: 1.1 + Math.random() * 0.5, ph: Math.random() * 6, dodge: 0, dx: 0, dz: 0, x: 0, z: 0, yaw: 0, live: false });
    }
    this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.E = new THREE.Euler(); this.V = new THREE.Vector3(); this.S = new THREE.Vector3(1, 1, 1);
    this.scene = scene; this.real = null;
    // real low-poly people (people.js) replace the stick figures once they've loaded: per character, instanced body / legs / arms
    if (DH.loadPeople) DH.loadPeople().then(P => this.useReal(P)).catch(() => {});
  }
  useReal(P) {
    const T = P.types; if (!T.length) return;
    const real = T.map(t => ({ t, ids: [], m: {} }));
    for (let i = 0; i < N; i++) { const r = real[i % T.length]; this.p[i].ti = i % T.length; this.p[i].slot = r.ids.length; r.ids.push(i); }
    for (const r of real) for (const k of ['body', 'legL', 'legR', 'armL', 'armR']) {
      const g = r.t.parts[k]; if (!g || !g.attributes.position.count) continue;
      const m = new THREE.InstancedMesh(g, P.mat, r.ids.length); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = true;
      this.M.makeScale(0, 0, 0); for (let j = 0; j < r.ids.length; j++) m.setMatrixAt(j, this.M);
      this.scene.add(m); r.m[k] = m;
    }
    for (const m of [this.top, this.legL, this.legR]) { this.scene.remove(m); m.visible = false; }
    this.real = real;
  }
  place(q, px, pz) {
    // a random block near the player, a random point on its sidewalk loop, walking either way round
    const gx = Math.floor((px + (Math.random() - 0.5) * 260 - G0) / STEP), gz = Math.floor((pz + (Math.random() - 0.5) * 260 - G0) / STEP);
    if (gx < 0 || gz < 0 || gx > 5 || gz > 5) return false;
    q.bx = G0 + gx * STEP; q.bz = G0 + gz * STEP; q.s = Math.random() * 4 * (STEP - 2 * INSET); q.dir = Math.random() < 0.5 ? 1 : -1; q.dodge = 0; q.live = true;
    this.pos(q); return Math.hypot(q.x - px, q.z - pz) > 25;   // never pop in right next to the camera
  }
  pos(q) {
    const L = STEP - 2 * INSET, s = ((q.s % (4 * L)) + 4 * L) % (4 * L), side = Math.floor(s / L), t = s - side * L, x0 = q.bx + INSET, z0 = q.bz + INSET;
    const pts = [[x0 + t, z0], [x0 + L, z0 + t], [x0 + L - t, z0 + L], [x0, z0 + L - t]][side], dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]][side];
    q.x = pts[0] + q.dx; q.z = pts[1] + q.dz; q.yaw = Math.atan2(dirs[0] * q.dir, dirs[1] * q.dir);
  }
  update(dt, G) {
    const P = G.player && G.player.phys; const on = G.mode === 'city' && P && Math.abs(P.x) < 520 && Math.abs(P.z) < 520;
    const meshes = this.real ? this.real.flatMap(r => Object.values(r.m)) : [this.top, this.legL, this.legR];
    for (const m of meshes) m.visible = on;
    if (!on) return;
    const cars = (G.cars || []).concat(G.traffic && G.traffic.cars || []);
    for (let i = 0; i < N; i++) {
      const q = this.p[i];
      if (!q.live || Math.hypot(q.x - P.x, q.z - P.z) > 190) { q.live = false; for (let t = 0; t < 4 && !q.live; t++) if (!this.place(q, P.x, P.z)) q.live = false; if (!q.live) { this.hide(i); continue; } }
      // a car heading at them: hop sideways away from its path, then drift back onto the walkway
      for (const c of cars) { const ex = q.x - c.x, ez = q.z - c.z, d2 = ex * ex + ez * ez, sp = Math.hypot(c.vx, c.vz); if (d2 < 64 && sp > 3) { const along = (ex * c.vx + ez * c.vz) / sp; if (along > -1) { const lx = -c.vz / sp, lz = c.vx / sp, sd = Math.sign(ex * lx + ez * lz) || 1; q.dodge = 0.6; q.vxd = lx * sd * 7; q.vzd = lz * sd * 7; } } }
      if (q.dodge > 0) { q.dodge -= dt; q.dx += q.vxd * dt; q.dz += q.vzd * dt; } else { q.dx *= 1 - Math.min(1, dt * 0.8); q.dz *= 1 - Math.min(1, dt * 0.8); q.s += q.sp * q.dir * dt; }
      q.ph += dt * (q.dodge > 0 ? 14 : q.sp * 5.2);
      this.pos(q);
      const y = this.w.groundAt(q.x, q.z), sw = Math.sin(q.ph) * (q.dodge > 0 ? 0.9 : 0.5), bob = Math.abs(Math.cos(q.ph)) * 0.05;
      if (this.real) { this.drawReal(q, y, sw, bob); continue; }
      this.E.set(0, q.yaw, Math.sin(q.ph) * 0.04); this.Q.setFromEuler(this.E); this.M.compose(this.V.set(q.x, y + bob, q.z), this.Q, this.S); this.top.setMatrixAt(i, this.M);
      for (const [leg, sg, ox] of [[this.legL, 1, 0.09], [this.legR, -1, -0.09]]) {
        this.E.set(sw * sg, q.yaw, 0, 'YXZ'); this.Q.setFromEuler(this.E);
        this.V.set(Math.cos(q.yaw) * ox, 0.88 + bob, -Math.sin(q.yaw) * ox).add({ x: q.x, y, z: q.z }); this.M.compose(this.V, this.Q, this.S); leg.setMatrixAt(i, this.M);
        this.E.order = 'XYZ';
      }
    }
    for (const m of meshes) m.instanceMatrix.needsUpdate = true;
  }
  drawReal(q, y, sw, bob) {
    // body turned to face the way they walk; legs swing about the hips, arms (opposite phase, smaller) about the shoulders
    const r = this.real[q.ti], j = q.slot, cy = Math.cos(q.yaw), sy = Math.sin(q.yaw);
    for (const k in r.m) {
      const pv = r.t.piv[k], ang = k === 'body' ? 0 : k[0] === 'l' ? sw * (k === 'legL' ? 1 : -1) * 0.8 : -sw * (k === 'armL' ? 1 : -1) * 0.5;
      this.E.set(ang, q.yaw, k === 'body' ? Math.sin(q.ph) * 0.03 : 0, 'YXZ'); this.Q.setFromEuler(this.E);
      this.V.set(q.x + cy * pv.x + sy * pv.z, y + bob + pv.y, q.z - sy * pv.x + cy * pv.z); this.M.compose(this.V, this.Q, this.S); r.m[k].setMatrixAt(j, this.M);
    }
    this.E.order = 'XYZ';
  }
  hide(i) {
    if (this.real) { const r = this.real[this.p[i].ti]; this.M.makeScale(0, 0, 0); for (const k in r.m) r.m[k].setMatrixAt(this.p[i].slot, this.M); return; } this.M.makeScale(0, 0, 0); this.top.setMatrixAt(i, this.M); this.legL.setMatrixAt(i, this.M); this.legR.setMatrixAt(i, this.M); }
};
function mergeGeos(list) {
  // tiny non-indexed merge (r128 has no BufferGeometryUtils on the page)
  const pos = [], nor = [];
  for (let g of list) { g = g.index ? g.toNonIndexed() : g; pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return out;
}
})(window);
