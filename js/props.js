// Drift Heist - detailed props near the camera: real street lamps and pines swap in for the low-poly ones,
// and scanned plants / grass clumps are scattered on grass around you. Far away the cheap instanced versions stay.
// Set DH.DETAIL_PROPS = false to turn it all off.
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
DH.DETAIL_PROPS = true;
const P = 'assets/props/';
DH.PROPS_CREDIT = ['"Street Light" by adventurer', '"Maple Tree" by atrodler', '"Pine Tree" by Andriy Shekh', '"Grass" by Cosmic_dust', '"Scanned Plants and Grass" by Kless'].join(', ') + ' (Sketchfab), CC-BY 4.0';

// merge meshes into one geometry per material (world space), optionally keeping only some triangles
function merge(scene, keepMat, keepTri) {
  scene.updateMatrixWorld(true);
  const by = new Map(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nm = new THREE.Matrix3();
  scene.traverse(o => {
    if (!o.isMesh || (keepMat && !keepMat(o.material))) return;
    const g = o.geometry, Pa = g.attributes.position, Na = g.attributes.normal, Ua = g.attributes.uv, ix = g.index, n = ix ? ix.count : Pa.count;
    let e = by.get(o.material); if (!e) by.set(o.material, e = { p: [], n: [], u: [] }); nm.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < n; i += 3) {
      const id = [0, 1, 2].map(k => ix ? ix.getX(i + k) : i + k);
      a.fromBufferAttribute(Pa, id[0]).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(Pa, id[1]).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(Pa, id[2]).applyMatrix4(o.matrixWorld);
      if (keepTri && !keepTri(a, b, c)) continue;
      const fn = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
      for (const [k, v] of [[0, a], [1, b], [2, c]]) {
        e.p.push(v.x, v.y, v.z);
        // zero-length source normals shade as NaN (black, and bloom smears them into white halos): use the face normal instead
        if (Na) { const nv = new THREE.Vector3().fromBufferAttribute(Na, id[k]).applyMatrix3(nm); if (!(nv.lengthSq() > 1e-8)) nv.copy(fn); nv.normalize(); e.n.push(nv.x, nv.y, nv.z); }
        if (Ua) e.u.push(Ua.getX(id[k]), Ua.getY(id[k])); else e.u.push(0, 0);
      }
    }
  });
  const parts = [];
  for (const [m, e] of by) {
    if (!e.p.length) continue; const g = new THREE.BufferGeometry(); m.vertexColors = false; m.needsUpdate = true;   // colour attributes are not carried over
    // glTF defaults metalness to 1 when unset: these would render as black chrome with blown highlights (bloom halos)
    // normal maps on meshes with degenerate UVs divide by zero in the tangent-free path (NaN) -- props are small, skip them
    if (m.isMeshStandardMaterial) { m.normalMap = null; m.metalness = 0; m.metalnessMap = null; m.roughness = Math.max(m.roughness, 0.65); m.envMapIntensity = 0.6; }
    g.setAttribute('position', new THREE.Float32BufferAttribute(e.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(e.u, 2));
    if (e.n.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(e.n, 3)); else g.computeVertexNormals();
    parts.push({ g, m });
  }
  return parts;
}
// base centre to the origin, uniform scale to a target height (or a fixed factor)
function normalize(parts, height, factor, base) {
  const bb = new THREE.Box3(); for (const p of parts) { p.g.computeBoundingBox(); bb.union(p.g.boundingBox); }
  const cx = base ? base.x : (bb.min.x + bb.max.x) / 2, cz = base ? base.z : (bb.min.z + bb.max.z) / 2, s = factor || height / (bb.max.y - bb.min.y);
  for (const p of parts) { p.g.translate(-cx, -bb.min.y, -cz); p.g.scale(s, s, s); p.g.computeBoundingSphere(); }
  return parts;
}
// cut-out foliage; glTF 'OPAQUE' materials get their texture stored as RGB by the loader, which drops the leaf alpha
// leaf cards face every which way and shade dark from below: lean their normals out from the trunk and up, so the crown reads as one lit mass
function softCrown(g) {
  const P = g.attributes.position, N = g.attributes.normal, v = new THREE.Vector3(), n = new THREE.Vector3(); g.computeBoundingBox(); const cy = (g.boundingBox.min.y + g.boundingBox.max.y) / 2;
  for (let i = 0; i < N.count; i++) { v.set(P.getX(i), (P.getY(i) - cy) * 0.6 + 0.5, P.getZ(i)).normalize(); n.fromBufferAttribute(N, i).lerp(v, 0.65).normalize(); N.setXYZ(i, n.x, n.y, n.z); }
  N.needsUpdate = true;
}
const foliage = m => { if (m.map && m.map.format !== THREE.RGBAFormat) { m.map.format = THREE.RGBAFormat; m.map.needsUpdate = true; } m.transparent = false; m.alphaTest = Math.max(0.35, m.alphaTest || 0); m.side = THREE.DoubleSide; m.depthWrite = true; return m; };

// the maple leaf sheet has no alpha channel, just leaves on white: key the white out into a real alpha
function keyWhite(m) {
  const img = m.map && m.map.image; if (!img || !img.width) return;
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const lo = Math.min(d[i], d[i + 1], d[i + 2]); d[i + 3] = lo > 235 ? 0 : lo > 200 ? (235 - lo) * 7 : 255; }
  g.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(c); t.flipY = m.map.flipY; t.encoding = m.map.encoding; t.wrapS = m.map.wrapS; t.wrapT = m.map.wrapT; t.anisotropy = 4; m.map = t; m.alphaTest = 0.5; m.needsUpdate = true;
}
let loading = null;
function load() {
  if (loading) return loading;
  const L = new THREE.GLTFLoader(), ld = f => new Promise((res, rej) => L.load(P + f + '/web.glb', g => res(g.scene), undefined, rej));   // Blender exports: lamp decimated, textures <=1024 px, unused plant bunches stripped (tools/*.py)
  loading = Promise.all(['street_light', 'pine_tree', 'grass', 'scanned_plants_and_grass_free_download'].map(ld)).then(([lamp, pine, grass, plants]) => {
    const T = {};
    // street light: the file is a row of three lamps strung with cable (cm); keep the single-arm one at z = -20 m, arm along +x
    T.lamp = normalize(merge(lamp, null, (a, b, c) => [a, b, c].every(v => Math.abs(v.z + 2000) < 115 && v.x > -60)), 0, 0.0132, { x: 35, z: -2000 });
    for (const p of T.lamp) if (p.m.emissiveMap) { p.m.emissive.setRGB(2.4, 2.2, 1.9); p.m.emissiveIntensity = 0; p.m.userData.night = true; }
    T.pine = normalize(merge(pine), 1);
    for (const k of ['pine']) for (const p of T[k]) if (/leaf|leav/i.test(p.m.name)) { foliage(p.m); softCrown(p.g); p.m.roughness = 0.95; p.m.envMapIntensity = 0.2; p.m.color.setRGB(1.15, 1.18, 0.9); }
    // ground cover: the cheap scanned cards everywhere, the dense grass clumps only close by
    T.plants = ['white_flower', 'dandelion', 'Grass_Blades', 'Grass_Cloves', '5_leaf_ground_plant'].map(n => normalize(merge(plants, m => m.name.startsWith(n)), 0, 1)).filter(p => p.length);
    T.clumps = ['Grass1_', 'GrassAutumn3_'].map(n => { const keep = new Set(); grass.traverse(o => { if (o.isMesh && o.name.startsWith(n)) keep.add(o.material); }); return normalize(merge(grass, m => keep.has(m)), 0, 1.15); }).filter(p => p.length);
    for (const set of [...T.plants, ...T.clumps]) for (const p of set) foliage(p.m);
    return T;
  });
  return loading;
}

// a pool of instances for one model, refilled from a list of transforms
function pool(parts, cap, shadow, group) {
  const ims = parts.map(p => { const im = new THREE.InstancedMesh(p.g, p.m, cap); im.count = 0; im.frustumCulled = false; im.castShadow = shadow; im.receiveShadow = true; group.add(im); return im; });
  return { ims, cap, set(list) { const n = Math.min(cap, list.length); for (const im of ims) { for (let i = 0; i < n; i++) im.setMatrixAt(i, list[i]); im.count = n; im.instanceMatrix.needsUpdate = true; } } };
}

DH.propsPopulate = function (world, G) {
  if (world.kind !== 'city') return;
  load().then(T => {
    if (!world.group.parent) return;
    const grp = new THREE.Group(); world.group.add(grp);
    // ---- swap-in entries from the tagged low-poly instances ----
    const entries = { lamp: new Map(), pine: new Map(), leafy: new Map() }, M = new THREE.Matrix4(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
    const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    world.group.traverse(o => {
      const kind = o.userData && o.userData.lod; if (!o.isInstancedMesh || !entries[kind]) return;
      for (let j = 0; j < o.count; j++) {
        const id = o.userData.srcIdx ? o.userData.srcIdx[j] : j; let e = entries[kind].get(id); if (!e) entries[kind].set(id, e = { members: [], on: false });
        const mm = new THREE.Matrix4(); o.getMatrixAt(j, mm); e.members.push({ o, j, mm, base: !!o.userData.lodBase });
      }
    });
    const lists = {};
    for (const kind in entries) {
      lists[kind] = [];
      for (const e of entries[kind].values()) {
        const b = e.members.find(m => m.base) || e.members[0]; b.mm.decompose(pos, q, sc); e.x = pos.x; e.z = pos.z; e.y = world.groundAt(pos.x, pos.z); e.s = sc.x;
        if (kind === 'lamp') { const h = e.members.find(m => !m.base); const hp = new THREE.Vector3().setFromMatrixPosition(h ? h.mm : b.mm); e.yaw = Math.atan2(-(hp.z - pos.z), hp.x - pos.x); }
        else e.yaw = new THREE.Euler().setFromQuaternion(q).y;
        lists[kind].push(e);
      }
    }
    const SPEC = { lamp: { parts: T.lamp, r: 140, cap: 60, h: () => 1, shadow: true }, pine: { parts: T.pine, r: 170, cap: 260, h: e => 10.5 * e.s, shadow: true } };   // city broadleaf trees stay the original low-poly ones (the maple swap was removed on request)
    const pools = {}; for (const k in SPEC) pools[k] = pool(SPEC[k].parts, SPEC[k].cap, SPEC[k].shadow, grp);
    for (const p of T.lamp) if (p.m.userData.night && !world.wallMats.includes(p.m)) world.wallMats.push(p.m);
    const touched = new Set();
    const setMember = (m, mat) => { m.o.setMatrixAt(m.j, mat); touched.add(m.o); };
    // ---- ground cover scattered on grass cells around the camera ----
    const coverPools = [...T.plants.map(p => pool(p, 900, false, grp)), ...T.clumps.map(p => pool(p, 60, false, grp))];
    const hash = n => { const s = Math.sin(n * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
    const CELL = 12, RC = 66, cellCache = new Map();
    const cellItems = (ci, cj) => {
      const key = ci * 100000 + cj; let it = cellCache.get(key); if (it) return it; it = [];
      for (let k = 0; k < 9; k++) {
        const x = (ci + hash(key * 9 + k)) * CELL, z = (cj + hash(key * 9 + k + 0.37)) * CELL;
        const park = (world.parkBlocks || []).some(b => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
        if ((world.padRects || []).some(b => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) continue;   // no weeds through the plazas
        if ((!park && world.surfaceAt(x, z) !== 'grass') || z < -950 || world.solidAt(x, z)) continue;
        const r = hash(key * 3 + k * 7.1); const clump = r < 0.12, type = clump ? Math.floor(hash(k + key) * T.clumps.length) : Math.floor(r * 997 % T.plants.length);
        it.push({ x, z, y: world.groundAt(x, z), clump, type, yaw: hash(key + k * 1.7) * 6.28, s: 0.7 + hash(key * 1.3 + k) * 0.7 });
      }
      if (cellCache.size > 4000) cellCache.clear(); cellCache.set(key, it); return it;
    };
    let lastCover = null, t = 0;
    // recycled matrices: this runs a few times a second over thousands of props, so no per-call allocation (GC hitches)
    const mpool = []; let mi = 0; const mat = (x, y, z, yaw, s) => { const m = mpool[mi] || (mpool[mi] = new THREE.Matrix4()); mi++; return m.makeRotationY(yaw).scale(sc.set(s, s, s)).setPosition(x, y, z); };
    const update = cam => {
      mi = 0;
      const cx = cam.x, cz = cam.z;
      for (const kind in SPEC) {
        const S = SPEC[kind], near = [];
        for (const e of lists[kind]) { const dx = e.x - cx, dz = e.z - cz, d2 = dx * dx + dz * dz; if (d2 < S.r * S.r) near.push([d2, e]); }
        near.sort((a, b) => a[0] - b[0]); const want = new Set(near.slice(0, S.cap).map(n => n[1]));
        const out = [];
        for (const e of lists[kind]) {
          const w = want.has(e);
          if (w !== e.on) { e.on = w; for (const m of e.members) setMember(m, w ? ZERO : m.mm); }
          if (w) { const s = S.h(e); out.push(mat(e.x, e.y - 0.05, e.z, e.yaw, s)); }
        }
        pools[kind].set(out);
      }
      if (!lastCover || Math.hypot(cx - lastCover.x, cz - lastCover.z) > 6) {
        lastCover = { x: cx, z: cz }; const outs = coverPools.map(() => []), np = T.plants.length;
        const i0 = Math.floor((cx - RC) / CELL), i1 = Math.floor((cx + RC) / CELL), j0 = Math.floor((cz - RC) / CELL), j1 = Math.floor((cz + RC) / CELL);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const p of cellItems(i, j)) {
          const d = Math.hypot(p.x - cx, p.z - cz); if (d > RC || (p.clump && d > 38)) continue;
          outs[p.clump ? np + p.type : p.type].push(mat(p.x, p.y - 0.03, p.z, p.yaw, p.s));
        }
        coverPools.forEach((pl, k) => pl.set(outs[k]));
      }
      for (const o of touched) o.instanceMatrix.needsUpdate = true; touched.clear();
    };
    world.props = { update, pools, lists }; DH.G && DH.G.renderer && DH.G.renderer.compile(DH.G.scene, DH.G.camera);   // compile shaders now, not the first time each prop scrolls into view (hitch)
    world.propsTick = (dt, cam) => { t -= dt; if (t <= 0) { t = 0.35; update(cam); } };
  }).catch(e => console.warn('detail props failed to load', e));
};
})(window);
