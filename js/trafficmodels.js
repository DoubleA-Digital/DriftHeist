// Drift Heist - real traffic: "Generic Passenger Car Pack" by Comrade1280 (ten everyday cars: compact, coupe, hatchback,
// minivan, off-roader, pickup, sedan, sports car, SUV, wagon) and "City Bus - Rigged" (RoAZ-5236) by Yo.Ri, Sketchfab, CC-BY 4.0.
// Each vehicle becomes one merged multi-material geometry: centred, wheels on y=0, nose toward +z, in metres.
// ai.js spawns these once loaded; the procedural traffic shapes are the fallback until then.
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
DH.TRAFFIC_CREDIT = '"Generic Passenger Car Pack" by Comrade1280, "City Bus - Rigged" by Yo.Ri (Sketchfab), CC-BY 4.0';
// gameplay feel per body style (speed factor like DH.TRAFFIC_KINDS.spd)
const STYLE = { compact: 0.95, coupe: 1.05, hatchback: 0.95, minivan: 0.9, offroad: 0.92, pickup: 0.92, sedan: 1, sport: 1.1, suv: 0.92, wagon: 0.97 };

function matFor(src, cache) {
  if (cache.has(src)) return cache.get(src);
  const glass = /glass/i.test(src.name), optics = /optic/i.test(src.name), cut = !glass && src.transparent && src.map;   // the bus body: windows cut out by the texture's alpha
  const m = new THREE.MeshStandardMaterial({ map: src.map || null, color: src.color ? src.color.clone() : 0xffffff, roughness: glass ? 0.08 : optics ? 0.3 : 0.45, metalness: glass ? 0.2 : 0.1, envMapIntensity: glass ? 1 : 0.7 });
  if (cut) { m.transparent = true; m.alphaTest = 0.02; m.side = THREE.DoubleSide; }
  if (glass) { m.transparent = true; m.opacity = 0.55; m.color.set(0x1a2026); m.depthWrite = false; }
  // lamps: the light units in the texture glow softly (bright enough to read at night, not a bloom flare)
  if (optics && src.map) { m.emissiveMap = src.map; m.emissive.set(0x4a4a4a); }
  if (src.emissiveMap) { m.emissiveMap = src.emissiveMap; m.emissive.set(0x666666); }
  cache.set(src, m); return m;
}
// meshes (world space) -> one geometry with a group per material, transformed by `xf` (world -> vehicle frame)
function bake(meshes, xf, cache) {
  const by = new Map(), v = new THREE.Vector3();
  for (const o of meshes) {
    const g = o.geometry, P = g.attributes.position, U = g.attributes.uv, ix = g.index, n = ix ? ix.count : P.count, m = matFor(o.material, cache);
    let e = by.get(m); if (!e) by.set(m, e = { p: [], u: [] });
    // (the bus body is rigged: pose it by its bones)
    for (let t = 0; t < n; t++) { const i = ix ? ix.getX(t) : t; v.fromBufferAttribute(P, i); if (o.isSkinnedMesh) o.boneTransform(i, v); v.applyMatrix4(o.matrixWorld).applyMatrix4(xf); e.p.push(v.x, v.y, v.z); e.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); }
  }
  const g = new THREE.BufferGeometry(), mats = [], P = [], U = [];
  for (const [m, e] of by) { g.addGroup(P.length / 3, e.p.length / 3, mats.length); mats.push(m); for (let i = 0; i < e.p.length; i++) P.push(e.p[i]); for (let i = 0; i < e.u.length; i++) U.push(e.u[i]); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.computeVertexNormals(); g.computeBoundingBox();
  const bb = g.boundingBox, s = bb.getSize(new THREE.Vector3());
  return { geo: g, mats, dims: { len: s.z, wid: s.x, hgt: s.y } };
}
// bounds of the meshes as drawn (skinned ones posed by their bones, which Box3.setFromObject ignores)
const centre = (list) => { const b = new THREE.Box3(), v = new THREE.Vector3(); list.forEach(r => r.traverse(o => { if (!o.isMesh) return; const P = o.geometry.attributes.position; for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i); if (o.isSkinnedMesh) o.boneTransform(i, v); b.expandByPoint(v.applyMatrix4(o.matrixWorld)); } })); return b; };
// a frame that puts `fwd` (unit, in xz) along +z, the footprint centre at the origin and the lowest point on y=0
function frame(box, fwd) {
  const c = box.getCenter(new THREE.Vector3()), ang = Math.atan2(fwd.x, fwd.z);
  return new THREE.Matrix4().makeRotationY(-ang).multiply(new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z));
}

DH.loadTrafficModels = function () {
  if (DH._trafficP) return DH._trafficP;
  const load = f => new Promise(res => new THREE.GLTFLoader().load(f, g => res(g.scene), undefined, e => { console.warn('traffic model failed', f, e); res(null); }));
  return DH._trafficP = Promise.all([load('assets/traffic/cars/scene.gltf'), load('assets/traffic/bus/scene.gltf')]).then(([cars, bus]) => {
    const out = [], cache = new Map();
    if (cars) {
      cars.updateMatrixWorld(true);
      // the pack stands its ten cars in a ring, every nose pointing at the middle; each car's four wheels are the nearest ones
      const kids = cars.getObjectByName('RootNode').children, bodies = kids.filter(o => /body/i.test(o.name)), wheels = kids.filter(o => /^wheel/i.test(o.name));
      const wc = wheels.map(w => ({ w, c: new THREE.Box3().setFromObject(w).getCenter(new THREE.Vector3()) }));
      for (const b of bodies) {
        const bc = new THREE.Box3().setFromObject(b).getCenter(new THREE.Vector3());
        const mine = wc.slice().sort((p, q) => p.c.distanceToSquared(bc) - q.c.distanceToSquared(bc)).slice(0, 4).map(x => x.w);
        const parts = [b, ...mine], box = centre(parts), fwd = new THREE.Vector3(-bc.x, 0, -bc.z).normalize(), meshes = [];
        parts.forEach(p => p.traverse(o => { if (o.isMesh) meshes.push(o); }));
        const style = (b.name.split('_')[0] || '').toLowerCase(), v = bake(meshes, frame(box, fwd), cache);
        out.push(Object.assign(v, { name: style, spd: STYLE[style] || 1, mass: 900 + v.dims.len * v.dims.wid * v.dims.hgt * 60, bus: false }));
      }
    }
    if (bus) {
      bus.updateMatrixWorld(true);
      const meshes = []; bus.traverse(o => { if (o.isMesh && !/shadow/i.test(o.material.name)) meshes.push(o); });   // drop the baked ground-shadow card
      const box = centre(meshes), v = bake(meshes, frame(box, new THREE.Vector3(0, 0, -1)), cache);   // the bus's front wheels sit at -z
      out.push(Object.assign(v, { name: 'bus', spd: 0.7, mass: 9000, bus: true }));
    }
    DH.trafficModels = out; return out;
  });
};
})(window);
