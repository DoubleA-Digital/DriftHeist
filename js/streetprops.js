// Drift Heist - street furniture from "Street Objects Pack 2": bins, bags, boxes and litter on the sidewalks, real hydrants,
// roadwork zones, plaza crowd barriers and shop bollards. Light props get knocked flying by cars and reset once you are far away.
// Set DH.STREET_PROPS = false to turn it off.
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
DH.STREET_PROPS = true;
const FILE = 'assets/props/street_objects/scene.gltf';
DH.STREETPROPS_CREDIT = '"Street Objects Pack 2 Revamped" by Paul Cheeseburger (Sketchfab), CC-BY 4.0';
// pack order (the node names are unreadable, so by index): what each one is, its real height, and how it behaves
const KINDS = [
  ['block', 0.9, 'solid'], ['hydrant', 0.85, 'static'], ['boxOpen', 0.35, 'light'], ['boxShut', 0.5, 'light'], ['bollard', 1.0, 'solid'], ['bollard2', 1.0, 'solid'],
  ['bag', 0.75, 'light'], ['bag2', 0.85, 'light'], ['bin', 1.05, 'heavy'], ['barrier', 0.95, 'heavy'], ['fence', 1.1, 'heavy'], ['fenceLong', 1.1, 'heavy'],
  ['drum', 1.05, 'heavy'], ['cone', 0.75, 'light'], ['cup', 0.15, 'litter'], ['cupCrushed', 0.06, 'litter'], ['bottle', 0.3, 'litter'], ['bottleBroken', 0.17, 'litter'],
  ['shard', 0.02, 'litter'], ['shard2', 0.02, 'litter'], ['shard3', 0.01, 'litter'], ['shard4', 0.02, 'litter']
];

let loading = null;
function load() {
  if (loading) return loading;
  loading = new Promise((res, rej) => new THREE.GLTFLoader().load(FILE, gltf => {
    const sc = gltf.scene; sc.updateMatrixWorld(true);
    let holder = null; sc.traverse(o => { if (!holder && o.children.length > 4 && o.children.every(c => !c.isMesh)) holder = o; });
    const T = {};
    (holder ? holder.children : []).forEach((item, i) => {
      const k = KINDS[i]; if (!k) return;
      const bb = new THREE.Box3().setFromObject(item), size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3()), s = k[1] / size.y, parts = [];
      item.traverse(o => {
        if (!o.isMesh) return;
        const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); g.translate(-c.x, -bb.min.y, -c.z); g.scale(s, s, s); g.computeBoundingSphere();
        const m = o.material; m.metalness = Math.min(m.metalness, k[0].startsWith('fence') || k[0].startsWith('bollard') ? 0.5 : 0.1); m.roughness = Math.max(m.roughness, 0.45); m.envMapIntensity = 0.7;
        if (m.map) m.map.anisotropy = 4; parts.push({ g, m });
      });
      T[k[0]] = { parts, w: size.x * s, d: size.z * s, h: k[1], mode: k[2] };
    });
    res(T);
  }, undefined, rej));
  return loading;
}

DH.streetPropsPopulate = function (world, G) {
  if (world.kind !== 'city') return;
  load().then(T => {
    if (!world.group.parent) return;
    const hash = n => { const s = Math.sin(n * 78.233 + 12.9898) * 43758.5453; return s - Math.floor(s); };
    const list = [];   // { kind, x, y, z, yaw, solid }
    const add = (kind, x, z, yaw, extra) => { if (!T[kind]) return; list.push(Object.assign({ kind, x, z, y: world.groundAt(x, z), yaw }, extra)); };
    const inCity = (x, z) => Math.abs(x) < 455 && Math.abs(z) < 455;
    // sidewalk clutter next to the city lamps (lamp -> road direction tells us which way the kerb is)
    (world.lampPos || []).forEach((l, i) => {
      if (l.kind !== 'city' || !inCity(l.x, l.z)) return;
      const rx = -l.nx * l.side, rz = -l.nz * l.side, tx = -rz, tz = rx, yaw = Math.atan2(rx, rz), h = hash(i);
      if (h < 0.38) add('bin', l.x + tx * 2.4 - rx * 0.6, l.z + tz * 2.4 - rz * 0.6, yaw + Math.PI);
      if (h > 0.8) {   // a little pile of rubbish against the building side
        const bx = l.x - rx * 3.2 + tx * 4, bz = l.z - rz * 3.2 + tz * 4;
        for (let k = 0; k < 2 + (hash(i + 7) * 3 | 0); k++) add(['bag', 'bag2', 'boxShut', 'boxOpen'][(hash(i * 3 + k) * 4) | 0], bx + (hash(i + k * 1.3) - 0.5) * 2.2, bz + (hash(i + k * 2.1) - 0.5) * 2.2, hash(i + k) * 6.28);
      }
      if (hash(i + 0.5) < 0.5) for (let k = 0; k < 2; k++) add(['cup', 'cupCrushed', 'bottle', 'bottleBroken', 'shard', 'shard2', 'shard3', 'shard4'][(hash(i * 7 + k) * 8) | 0], l.x + (hash(i + k * 3.7) - 0.5) * 6 - rx, l.z + (hash(i + k * 5.3) - 0.5) * 6 - rz, hash(i * k + 2) * 6.28, { lie: true });
    });
    // hydrants: swap the red cylinders for the real thing
    if (world.hydrants && T.hydrant) { world.hydrants.forEach((h, i) => add('hydrant', h.x, h.z, hash(i + 3) * 6.28)); if (world.hydrantMesh) world.hydrantMesh.visible = false; }
    // roadwork zones in the kerb lane: a taper of cones, drums, a plastic barrier and a concrete block
    const city = (world.lampPos || []).filter(l => l.kind === 'city' && inCity(l.x, l.z));
    for (let n = 0, j = 0; n < 10 && j < city.length; j++) {
      const l = city[(j * 37) % city.length]; if (hash(j + 99) > 0.25) continue;
      const rx = -l.nx * l.side, rz = -l.nz * l.side, tx = -rz, tz = rx, cx = l.x + rx * 4.2, cz = l.z + rz * 4.2;
      if (Math.abs(cx % 150) < 22 && Math.abs(cz % 150) < 22) continue;   // not in an intersection
      n++;
      for (let k = -4; k <= 4; k++) { const off = Math.abs(k) / 4; add(k % 2 ? 'cone' : 'drum', cx + tx * k * 2.6 - rx * off * 1.6, cz + tz * k * 2.6 - rz * off * 1.6, 0); }
      add('barrier', cx + rx * 0.6, cz + rz * 0.6, Math.atan2(tx, tz)); add('block', cx + tx * 13 + rx * 0.2, cz + tz * 13 + rz * 0.2, Math.atan2(tx, tz));
    }
    // plaza: crowd barriers ringing the fountain
    for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2; add('fence', 75 + Math.cos(a) * 11.5, 40 + Math.sin(a) * 11.5, -a); }
    // bollards in front of the garage and spray shops
    for (const sp of Object.values(world.spots || {})) for (const dx of [-10, -8, 8, 10]) add('bollard', sp.x + dx, sp.z - 6, 0);
    // solid ones collide; everything else is instanced and some of it can be knocked about
    for (const p of list) { const t = T[p.kind]; p.mode = t.mode; p.r = Math.max(t.w, t.d) / 2; if (t.mode === 'solid') { const hw = t.w / 2 + 0.05, hd = t.d / 2 + 0.05, c = Math.abs(Math.cos(p.yaw)), s = Math.abs(Math.sin(p.yaw)), ex = c * hw + s * hd, ez = s * hw + c * hd; world.addBox(p.x - ex, p.x + ex, p.z - ez, p.z + ez, 'wall'); } }
    // batched per kind *and* per 120 m tile, so off-screen tiles are frustum-culled and far ones switched off
    const TILE = 120, by = new Map();
    for (const p of list) { p.mk = p.kind + '|' + Math.floor(p.x / TILE) + ',' + Math.floor(p.z / TILE); let a = by.get(p.mk); if (!a) by.set(p.mk, a = []); p.idx = a.length; a.push(p); }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    const mtx = p => { e.set(p.rx || (p.lie ? Math.PI / 2 * (p.kind.startsWith('cup') || p.kind.startsWith('bottle') ? 1 : 0) : 0), p.ry != null ? p.ry : p.yaw, p.rz || 0, 'YXZ'); q.setFromEuler(e); return M.compose(v.set(p.x, p.y + (p.lie && (p.kind.startsWith('cup') || p.kind.startsWith('bottle')) ? 0.04 : 0), p.z), q, one); };
    const meshes = new Map(), tiles = [], SHADOW = new Set(['bin', 'barrier', 'fence', 'fenceLong', 'drum', 'block', 'bollard', 'bollard2']);
    for (const [mk, ps] of by) {
      const kind = ps[0].kind, t = T[kind], bs = new THREE.Box3();
      for (const p of ps) bs.expandByPoint(v.set(p.x, p.y, p.z));
      const sphere = bs.getBoundingSphere(new THREE.Sphere()); sphere.radius += 14;   // room for knocked props to fly a little
      const ims = t.parts.map(pt => {
        const g = new THREE.BufferGeometry(); for (const n in pt.g.attributes) g.setAttribute(n, pt.g.attributes[n]); if (pt.g.index) g.setIndex(pt.g.index); g.boundingSphere = sphere;
        const im = new THREE.InstancedMesh(g, pt.m, ps.length); im.castShadow = SHADOW.has(kind); im.receiveShadow = true; im.frustumCulled = true; world.group.add(im); return im;
      });
      ps.forEach(p => { mtx(p); for (const im of ims) im.setMatrixAt(p.idx, M); });
      meshes.set(mk, ims); tiles.push({ ims, x: sphere.center.x, z: sphere.center.z, far: t.mode === 'litter' ? 90 : t.h < 0.6 ? 150 : 230 });
    }
    // ---- knock-over physics for the loose ones ----
    const CELL = 16, grid = new Map(), key = (i, j) => i * 100000 + j;
    for (const p of list) if (p.mode === 'light' || p.mode === 'heavy') { p.hx = p.x; p.hz = p.z; p.hy = p.y; p.hyaw = p.yaw; const k = key(Math.floor(p.x / CELL), Math.floor(p.z / CELL)); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(p); }
    const flying = new Set(), moved = new Set(), dirty = new Set();
    const write = p => { mtx(p); for (const im of meshes.get(p.mk)) { im.setMatrixAt(p.idx, M); dirty.add(im); } };
    let cullT = 0;
    world.streetPropsTick = (dt, cam) => {
      dt = Math.min(dt, 0.05);
      if ((cullT -= dt) <= 0) { cullT = 0.25; for (const tl of tiles) { const on = Math.hypot(tl.x - cam.x, tl.z - cam.z) < tl.far + 60; for (const im of tl.ims) im.visible = on; } }
      for (const car of G.cars || []) {
        if (!car || car.speed < 2.5 || Math.abs(car.x - cam.x) > 160 || Math.abs(car.z - cam.z) > 160) continue;
        const ci = Math.floor(car.x / CELL), cj = Math.floor(car.z / CELL);
        for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const p of grid.get(key(i, j)) || []) {
          if (flying.has(p) || p.rest > 0) continue; const dx = p.x - car.x, dz = p.z - car.z, rr = p.r + 1.15; if (dx * dx + dz * dz > rr * rr) continue;
          const heavy = p.mode === 'heavy', k = heavy ? 0.75 : 1.15, sp = car.speed, nr = Math.hypot(dx, dz) || 1;
          p.vx = car.vx * k + dx / nr * (2 + sp * 0.15); p.vz = car.vz * k + dz / nr * (2 + sp * 0.15); p.vy = Math.min(heavy ? 5 : 9, 1.5 + sp * (heavy ? 0.12 : 0.22));
          p.wx = (Math.random() - 0.5) * sp * 0.6; p.wy = (Math.random() - 0.5) * sp * 0.4; p.wz = (Math.random() - 0.5) * sp * 0.6; p.rx = p.rx || 0; p.rz = p.rz || 0; p.ry = p.yaw;
          flying.add(p); moved.add(p);
          if (car.isPlayer) { const f = heavy ? 0.97 : 0.995; car.vx *= f; car.vz *= f; if (DH.audio && DH.audio.impact) DH.audio.impact(heavy ? 0.22 : 0.08); }
        }
      }
      for (const p of flying) {
        p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rx += p.wx * dt; p.ry += p.wy * dt; p.rz += p.wz * dt;
        const g = world.groundAt(p.x, p.z);
        if (p.y < g) { p.y = g; if (Math.abs(p.vy) > 1.5) { p.vy *= -0.3; p.vx *= 0.55; p.vz *= 0.55; p.wx *= 0.5; p.wy *= 0.5; p.wz *= 0.5; } else { p.vy = 0; p.vx *= 0.8; p.vz *= 0.8; p.wx *= 0.7; p.wy *= 0.7; p.wz *= 0.7; }
          if (Math.hypot(p.vx, p.vz) < 0.3 && Math.abs(p.vy) < 0.5) { // settle on a side or upright, whichever it is closest to
            p.rx = Math.round(p.rx / (Math.PI / 2)) * Math.PI / 2; p.rz = Math.round(p.rz / (Math.PI / 2)) * Math.PI / 2; flying.delete(p); p.rest = 0.6; } }
        write(p);
      }
      for (const p of moved) if (p.rest > 0) p.rest -= dt;
      // put knocked props back once the camera is well away (the street "gets tidied")
      for (const p of moved) if (!flying.has(p) && Math.hypot(p.hx - cam.x, p.hz - cam.z) > 140 && Math.hypot(p.x - cam.x, p.z - cam.z) > 140) {
        p.x = p.hx; p.z = p.hz; p.y = p.hy; p.yaw = p.hyaw; p.rx = p.rz = 0; p.ry = null; p.rest = 0; write(p); moved.delete(p);
      }
      for (const im of dirty) im.instanceMatrix.needsUpdate = true; dirty.clear();
    };
    DH.G && DH.G.renderer && DH.G.renderer.compile(DH.G.scene, DH.G.camera);   // compile shaders now, not the first time each prop scrolls into view (hitch)
    world.streetProps = { list, count: list.length, tiles: tiles.length };
  }).catch(e => console.warn('street props failed to load', e));
};
})(window);
