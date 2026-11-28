// Drift Heist - extra districts from a low-poly building set: West Waterfront, East Field and beyond the coast highway
// Set DH.EXTRA_BUILDINGS = false to remove them (nothing else in the world depends on them).
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
DH.EXTRA_BUILDINGS = true;
const FILE = 'assets/buildings/lowpoly/scene.gltf';
DH.LOWPOLY_CREDIT = '"Super Low-poly Background Buildings" by Jungle Jim (Sketchfab), CC-BY 4.0';
// strips of open flat land next to the city (x0, x1, z0, z1), from a survey of zoneAt/groundAt/roads
const AREAS = [
  { x0: -610, x1: -478, z0: -445, z1: 445, maxW: 130 },   // west waterfront
  { x0: 478, x1: 668, z0: -445, z1: 445, maxW: 190 },     // east field
  { x0: 745, x1: 925, z0: -240, z1: 450, maxW: 260 }      // past the coast highway
];

let loading = null;
function load() {
  if (loading) return loading;
  loading = new Promise((res, rej) => new THREE.GLTFLoader().load(FILE, gltf => {
    const sc = gltf.scene; sc.updateMatrixWorld(true);
    let holder = null; sc.traverse(o => { if (!holder && o.children.length > 4 && o.children.every(c => !c.isMesh)) holder = o; });
    const tpls = [];
    for (const b of (holder || sc).children) {
      const bb = new THREE.Box3().setFromObject(b); if (bb.isEmpty()) continue;
      const size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3()), parts = [];
      b.traverse(o => {
        if (!o.isMesh) return;
        const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); g.translate(-c.x, -bb.min.y, -c.z);
        const m = o.material; for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[k]) m[k].anisotropy = 8;
        m.color.multiplyScalar(0.78); m.envMapIntensity = 0.4; m.metalness = Math.min(m.metalness, 0.25); m.roughness = Math.max(m.roughness, 0.55);   // metal facades mirrored the purple night sky as flat pink
        // these two read their detail maps from UV sets r128 can't use; without them the maps would be misaligned
        if (/^(night_Abandoned_warehouse_Facade|concrete4\.005)$/.test(m.name)) { m.normalMap = m.roughnessMap = m.metalnessMap = null; m.roughness = 0.8; m.metalness = 0.1; m.needsUpdate = true; }
        // the night facade is a lit-window texture: let it glow after dark
        if (/night/i.test(m.name) && m.map) { m.emissive = new THREE.Color(0x6e6a62); m.emissiveMap = m.map; m.emissiveIntensity = 0; m.userData.nightGlow = true; }
        parts.push({ g, m });
      });
      tpls.push({ name: b.name, w: size.x, h: size.y, d: size.z, parts });
    }
    res(tpls);
  }, undefined, rej));
  return loading;
}

DH.skylinePopulate = function (world, G) {
  if (world.kind !== 'city') return;
  // wait for the job markers to exist (they are created when Free Roam starts) so nothing gets built on top of one
  const ready = () => G.missions && G.missions.markers && G.missions.markers.length ? Promise.resolve() : new Promise(r => setTimeout(() => r(ready()), 400));
  Promise.all([load(), ready()]).then(([tpls]) => {
    if (!world.group.parent) return;
    const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
    const keep = [];   // points the buildings must stay clear of
    for (const a of [world.jumps, world.ramps, world.chips]) if (a) for (const p of a) if (p && p.x != null) keep.push(p);
    if (G.missions && G.missions.markers) for (const m of G.missions.markers) keep.push(m);
    const clear = (x0, x1, z0, z1) => {
      let lo = 1e9, hi = -1e9;
      for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
        const x = x0 + (x1 - x0) * i / 4, z = z0 + (z1 - z0) * j / 4, r = world.nearestRoad(x, z, { dirt: true });
        if (Math.hypot(r.x - x, r.z - z) < 14 || world.solidAt(x, z)) return null;
        const y = world.groundAt(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y);
      }
      if (hi - lo > 5 || lo < -0.15) return null;   // flat, and fully on land (no wading into the harbour)
      for (const p of keep) if (p.x > x0 - 30 && p.x < x1 + 30 && p.z > z0 - 30 && p.z < z1 + 30) return null;
      return lo;
    };
    const big = tpls.filter(t => t.w > 150 || t.d > 150), normal = tpls.filter(t => !(t.w > 150 || t.d > 150));
    const place = [];   // { t, x, z, y, rot }
    AREAS.forEach((A, ai) => {
      let z = A.z0, n = 0;
      while (z < A.z1 && n < 400) {
        n++; const k = ai * 1000 + n, pool = (A.maxW > 200 && hash(k * 3.1) < 0.25) ? big : normal, t = pool[Math.floor(hash(k) * pool.length)];
        const rot = Math.floor(hash(k + 0.5) * 4), fw = rot % 2 ? t.d : t.w, fd = rot % 2 ? t.w : t.d;
        if (fw > A.x1 - A.x0) { z += 6; continue; }
        // a column or two across the strip
        let x = A.x0 + hash(k + 0.25) * (A.x1 - A.x0 - fw);
        const bx0 = x, bx1 = x + fw, bz0 = z, bz1 = z + fd;
        if (bz1 > A.z1) break;
        const y = clear(bx0 - 2, bx1 + 2, bz0 - 2, bz1 + 2);
        if (y == null || place.some(p => bx0 < p.x1 + 8 && bx1 > p.x0 - 8 && bz0 < p.z1 + 8 && bz1 > p.z0 - 8)) { z += 10; continue; }
        place.push({ t, x0: bx0, x1: bx1, z0: bz0, z1: bz1, y: y - 0.3, rot });
        // sometimes stack a second building across the strip before moving on
        if (hash(k + 0.75) > 0.45) z += fd + 8 + hash(k + 0.9) * 14;
      }
    });
    // instanced per template part, solid walls on each footprint
    const by = new Map(), M = new THREE.Matrix4(), Ry = new THREE.Matrix4(), v = new THREE.Vector3();
    for (const p of place) { let a = by.get(p.t); if (!a) by.set(p.t, a = []); a.push(p); world.addBox(p.x0, p.x1, p.z0, p.z1, 'wall'); }
    for (const [t, list] of by) for (const part of t.parts) {
      const im = new THREE.InstancedMesh(part.g, part.m, list.length), bb = new THREE.Box3();
      list.forEach((p, k) => { M.makeTranslation((p.x0 + p.x1) / 2, p.y, (p.z0 + p.z1) / 2).multiply(Ry.makeRotationY(p.rot * Math.PI / 2)); im.setMatrixAt(k, M); bb.expandByPoint(v.set(p.x0, p.y, p.z0)).expandByPoint(v.set(p.x1, p.y + t.h, p.z1)); });
      part.g.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); im.frustumCulled = true; im.castShadow = false; im.receiveShadow = true; world.group.add(im);   // outside the shadow camera's useful range anyway
      if (part.m.userData.nightGlow && !world.wallMats.includes(part.m)) world.wallMats.push(part.m);
    }
    // a concrete plaza under each one, so they sit on paving rather than straight on the grass
    const pc = document.createElement('canvas'); pc.width = pc.height = 256; const pg = pc.getContext('2d'); pg.fillStyle = '#86847f'; pg.fillRect(0, 0, 256, 256);
    let ps = 5; const pr = () => (ps = (ps * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 5000; i++) { const g = 105 + pr() * 50 | 0; pg.fillStyle = `rgba(${g},${g - 1},${g - 4},0.45)`; pg.fillRect(pr() * 256, pr() * 256, 2, 2); }
    pg.strokeStyle = 'rgba(55,54,50,0.55)'; pg.lineWidth = 2; for (let k = 0; k <= 256; k += 128) { pg.beginPath(); pg.moveTo(k, 0); pg.lineTo(k, 256); pg.moveTo(0, k); pg.lineTo(256, k); pg.stroke(); }
    const padTex = new THREE.CanvasTexture(pc); padTex.wrapS = padTex.wrapT = THREE.RepeatWrapping; padTex.encoding = THREE.sRGBEncoding; padTex.anisotropy = 8;
    const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.9, envMapIntensity: 0.3 });
    padMat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_UV\nvUv = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xz / 6.0;\n#endif'); };   // 3 m slabs in world space
    world.padRects = place.map(p => ({ x0: p.x0 - 5, x1: p.x1 + 5, z0: p.z0 - 5, z1: p.z1 + 5 }));
    const pads = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), padMat, place.length), pb = new THREE.Box3();
    place.forEach((p, k) => { const e = 5; M.makeTranslation((p.x0 + p.x1) / 2, p.y - 0.12, (p.z0 + p.z1) / 2).scale(v.set(p.x1 - p.x0 + e * 2, 1.0, p.z1 - p.z0 + e * 2)); pads.setMatrixAt(k, M); pb.expandByPoint(v.set(p.x0 - e, p.y, p.z0 - e)).expandByPoint(v.set(p.x1 + e, p.y + 1, p.z1 + e)); });
    pads.geometry.boundingSphere = pb.getBoundingSphere(new THREE.Sphere()); pads.frustumCulled = true; pads.receiveShadow = true; world.group.add(pads);
    world.extraBuildings = place.length; DH.G && DH.G.renderer && DH.G.renderer.compile(DH.G.scene, DH.G.camera);   // compile shaders now, not the first time each prop scrolls into view (hitch)
  }).catch(e => console.warn('extra buildings failed to load', e));
};
})(window);
