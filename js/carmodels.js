// Drift Heist - real glTF car models: preload, auto-fit to the physics car, spinning/steering wheels, garage paint
// Drop .glb files in assets/cars/ and list them here. The first file that loads wins; otherwise the procedural car is used.
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;

// per car: candidate files (first that loads wins), credit line, optional fixes
//   flip: true  -> model faces the wrong way after auto-detect   rotY: extra yaw (radians)
//   paint / glass / tail / head: extra regexes for material names   noPaint: true keeps the model's own colours
DH.CARMODELS = {
  velox: [
    { file: 'assets/cars/ferrari.glb', credit: '"Ferrari 458 Italia" by vicent091036 (Sketchfab), CC-BY 4.0' }
  ],
  furia: [
    { file: 'assets/cars/aventador/scene.gltf', credit: '"Lamborghini Aventador" by BlackCube (Sketchfab), CC-BY' },
    { file: 'assets/cars/aventador.glb', credit: '"Lamborghini Aventador" by BlackCube (Sketchfab), CC-BY' }
  ],
  vireo: [{ file: 'assets/cars/gtr/scene.gltf', credit: '"Nissan Skyline GTR r35" by Black Snow (Sketchfab), CC-BY 4.0' }],
  courier: [{ file: 'assets/cars/sprinter/scene.gltf', credit: '"2005 Mercedes-Benz Sprinter" by Res1n (Sketchfab), CC-BY 4.0', tail: /redglass/i, head: /clearglass/i, glass: /windowglass/i }],
  bulldog: [{ file: 'assets/cars/m3cs/scene.gltf', credit: '"2027 BMW M3 CS Handschalter" by BMW\'S Lost Proxy (Sketchfab), CC-BY 4.0', paint: /_a_51\b/, glass: /_a_6\b/, tail: /_a_53\b/, head: /_a_(16|29)\b/ }],
  aero: [{ file: 'assets/cars/mclaren/scene.gltf', credit: '"McLaren 720s Spider" by Mpgs Studios (Sketchfab), CC-BY 4.0', tail: /Red_car_lights/i, head: /Bulb_Emmision/i }],
  rhino: [{ file: 'assets/cars/raptor/scene.gltf', credit: '"Ford F150 Raptor" by Outlaw Games (Sketchfab), CC-BY-NC 4.0', flip: true, hide: /^extra|siren|radar|whelen|coban|magnetic_mic|lasluces/i }]
};

// lighter copies made with Blender's decimate (originals stay as the fallback); set DH.CAR_LOD = false to use the full-detail files
DH.CAR_LOD = true;
const LODS = {   // web: decimated + Draco + WebP (small downloads), lod: decimated only
  'assets/cars/ferrari.glb': ['assets/cars/ferrari_web.glb', 'assets/cars/ferrari_lod.glb'], 'assets/cars/aventador/scene.gltf': ['assets/cars/aventador/web.glb', 'assets/cars/aventador/lod.glb'],
  'assets/cars/m3cs/scene.gltf': ['assets/cars/m3cs/web.glb', 'assets/cars/m3cs/lod.glb'], 'assets/cars/raptor/scene.gltf': ['assets/cars/raptor/web.glb', 'assets/cars/raptor/lod.glb'],
  'assets/cars/sprinter/scene.gltf': ['assets/cars/sprinter/web.glb', 'assets/cars/sprinter/lod.glb'], 'assets/cars/mclaren/scene.gltf': ['assets/cars/mclaren/web.glb', 'assets/cars/mclaren/lod.glb'],
  'assets/cars/gtr/scene.gltf': ['assets/cars/gtr/web.glb'] };
if (DH.CAR_LOD) for (const id in DH.CARMODELS) DH.CARMODELS[id] = DH.CARMODELS[id].flatMap(c => LODS[c.file] ? LODS[c.file].map(f => Object.assign({}, c, { file: f })).concat([c]) : [c]);

const RX = {
  wheel: /wheel|tire|tyre|(^|[^a-z])rims?([^a-z]|$)|felge|(^|[^a-z])rad_|reifen/i,   // 'rim' as a word, so 'trim' is not a wheel
  notWheel: /steer|lenk|spare|arch|well|house|guard|fender|cover/i,
  head: /head|projector|front.?light|headl|drl|xenon|beam/i,
  tail: /tail|brake.?light|rear.?light|stop.?light|lights?_red|red.?light|rücklicht/i,
  glass: /glass|window|windshield|windscreen|scheibe|vidro/i,
  paint: /paint|body|carpaint|car_paint|exterior|lack|bodycolor|body_color|karosserie/i,
  notPaint: /interior|seat|leather|tire|tyre|rubber|glass|chrome|light|lamp|grill|carbon|plastic|metal|trim|black|engine|under|brake|disc|caliper|logo|badge|emblem|plate|mirror_glass/i,
  wheelMat: /tyre|tire|teker|goma|rubber|reifen|felge|(^|[^a-z])rims?([^a-z]|$)|disc.?brake|brake.?dis[ck]|wheel/i,
  rimMat: /rim|felge|wheel(?!.*tire)|alloy/i
};

DH.carTemplates = {};
DH.carModelCredit = id => (DH.carTemplates[id] && DH.carTemplates[id].credit) || '';
const listeners = [];
DH.onCarModels = f => listeners.push(f);

function loaders() {
  if (!THREE.GLTFLoader) return null;
  const l = new THREE.GLTFLoader();
  if (THREE.DRACOLoader) { const d = new THREE.DRACOLoader(); d.setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/libs/draco/gltf/'); l.setDRACOLoader(d); }
  return l;
}

// surface area per material, used to guess the body paint when names don't say
function areaOf(geo) {
  const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let s = 0, step = Math.max(1, Math.floor(n / 3 / 4000)) * 3;   // sample at most ~4000 triangles
  for (let i = 0; i + 2 < n; i += step) { const i0 = ix ? ix.getX(i) : i, i1 = ix ? ix.getX(i + 1) : i + 1, i2 = ix ? ix.getX(i + 2) : i + 2; a.fromBufferAttribute(p, i0); b.fromBufferAttribute(p, i1); c.fromBufferAttribute(p, i2); s += b.sub(a).cross(c.sub(a)).length() * 0.5; }
  return s * step / 3;
}

// normalise a loaded scene into a template: x = right, y = up, +z = forward, ground at y = 0, axles on the physics axles
function prepare(id, scene, opt) {
  const spec = DH.CARS[id], aF = spec.L * (1 - spec.cgF), bR = spec.L * spec.cgF, oz = (aF - bR) / 2;
  if (opt.hide) {   // drop parts that don't belong on this car (lightbars, push bars...) by node or material name
    const gone = []; scene.traverse(o => { if (opt.hide.test(o.name || '') || (o.isMesh && [].concat(o.material).some(m => opt.hide.test(m.name || '')))) gone.push(o); });
    gone.forEach(o => o.parent && o.parent.remove(o));
  }
  const fix = new THREE.Group(), tpl = new THREE.Group(); fix.add(scene); tpl.add(fix);
  const box = new THREE.Box3();
  const measure = () => { tpl.updateMatrixWorld(true); return box.setFromObject(fix); };
  let bb = measure(), size = bb.getSize(new THREE.Vector3());
  if (size.x > size.z) { fix.rotation.y = Math.PI / 2; bb = measure(); size = bb.getSize(new THREE.Vector3()); }   // length runs along z
  if (opt.rotY) { fix.rotation.y += opt.rotY; bb = measure(); size = bb.getSize(new THREE.Vector3()); }

  // wheels: top-most nodes whose names look like wheels, grouped by corner
  const cands = [];
  scene.traverse(o => {
    if (!RX.wheel.test(o.name) || RX.notWheel.test(o.name)) return;
    for (let p = o.parent; p && p !== scene; p = p.parent) if (cands.includes(p)) return;
    cands.push(o);
  });
  const ctr = bb.getCenter(new THREE.Vector3()), corners = {}, wb = new THREE.Box3();
  // some models merge all four wheels into one mesh: split those meshes into corner pieces by triangle centroid
  const spans = o => { wb.setFromObject(o); return (wb.min.x < ctr.x) !== (wb.max.x < ctr.x) || (wb.min.z < ctr.z) !== (wb.max.z < ctr.z); };
  const split = cands => {
    for (let ci = cands.length - 1; ci >= 0; ci--) {
      const o = cands[ci]; if (!spans(o)) continue;
      const meshes = []; o.traverse(m => { if (m.isMesh) meshes.push(m); }); cands.splice(ci, 1);
      for (const m of meshes) {
        if (!spans(m)) { cands.push(m); continue; }
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, P = g.attributes.position, bins = {}, v = new THREE.Vector3(), mw = m.matrixWorld;
        for (let t = 0; t < P.count; t += 3) {
          v.set(0, 0, 0); for (let k = 0; k < 3; k++) v.add(new THREE.Vector3().fromBufferAttribute(P, t + k).applyMatrix4(mw)); v.multiplyScalar(1 / 3);
          const key = (v.x > ctr.x ? 'R' : 'L') + (v.z > ctr.z ? 'P' : 'N'); (bins[key] = bins[key] || []).push(t);
        }
        for (const key in bins) {
          const tri = bins[key], ng = new THREE.BufferGeometry();
          for (const name in g.attributes) { const a = g.attributes[name], arr = new a.array.constructor(tri.length * 3 * a.itemSize); tri.forEach((t, i) => { for (let k = 0; k < 3 * a.itemSize; k++) arr[i * 3 * a.itemSize + k] = a.array[t * a.itemSize + k]; }); ng.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized)); }
          const piece = new THREE.Mesh(ng, m.material); piece.name = m.name + '_' + key; piece.position.copy(m.position); piece.quaternion.copy(m.quaternion); piece.scale.copy(m.scale);
          m.parent.add(piece); cands.push(piece);
        }
        m.parent.remove(m);
      }
    }
    tpl.updateMatrixWorld(true);
  };
  const assign = cands => {
    for (const k in corners) delete corners[k];
    for (const o of cands) {
      wb.setFromObject(o); if (wb.isEmpty()) continue;
      const c = wb.getCenter(new THREE.Vector3()), s = wb.getSize(new THREE.Vector3());
      if (c.y > bb.min.y + size.y * 0.5 || s.y > size.y * 0.8 || s.z > size.z * 0.4) continue;   // not a wheel-sized thing near the ground
      if (Math.abs(c.x - ctr.x) < size.x * 0.2 || Math.abs(c.z - ctr.z) < size.z * 0.15) continue;   // corners only (no spare tyres)
      const k = (c.x > ctr.x ? 'R' : 'L') + (c.z > ctr.z ? 'P' : 'N');
      (corners[k] = corners[k] || []).push(o);
    }
  };
  split(cands); assign(cands);
  if (Object.keys(corners).length < 4) {   // names didn't find all four: also take meshes whose material says tyre/rim/brake disc
    const extra = [];
    scene.traverse(o => {
      if (!o.isMesh || ![].concat(o.material).some(m => RX.wheelMat.test(m.name || ''))) return;
      for (let p = o; p && p !== scene; p = p.parent) if (cands.includes(p)) return;
      extra.push(o);
    });
    split(extra); assign(cands.concat(extra));
  }
  const keys = Object.keys(corners), hasWheels = keys.length === 4;
  let wheelZ = null;
  if (hasWheels) {
    // which end is the front? named fl/fr/front wins; else the bigger overhang is usually the rear on supercars? keep z-order + opt.flip
    const nm = k => corners[k].map(o => o.name).join(' ');
    const frontish = s => /(^|[^a-z])(f[lr]|front|lf|rf|vorne|vl|vr)([^a-z]|$)/i.test(s) || /_f[lr]\b|f[lr]_|front/i.test(s);
    let pFront = (frontish(nm('LP')) || frontish(nm('RP'))) ? 1 : (frontish(nm('LN')) || frontish(nm('RN'))) ? -1 : 0;
    if (!pFront) {   // headlights vs tail lights by material name tell which end is the front
      let hz = 0, hn = 0, tz = 0, tn = 0; const c = new THREE.Vector3();
      scene.traverse(o => { if (!o.isMesh) return; const n = [].concat(o.material).map(m => m.name || '').join(' '); const isT = RX.tail.test(n), isH = !isT && RX.head.test(n); if (!isT && !isH) return; wb.setFromObject(o).getCenter(c); if (isH) { hz += c.z; hn++; } else { tz += c.z; tn++; } });
      if (hn && tn) pFront = hz / hn > tz / tn ? 1 : -1;
    }
    if (!pFront) pFront = 1;   // unknown: assume +z is the front (glTF convention)
    if (opt.flip) pFront = -pFront;
    if (pFront < 0) {   // turn the car around; corner keys were measured before the turn, so mirror them too
      fix.rotation.y += Math.PI; bb = measure(); size = bb.getSize(new THREE.Vector3());
      const sw = {}; for (const k in corners) sw[(k[0] === 'L' ? 'R' : 'L') + (k[1] === 'P' ? 'N' : 'P')] = corners[k];
      for (const k in corners) delete corners[k]; Object.assign(corners, sw); keys.length = 0; keys.push(...Object.keys(corners));
    }
    wheelZ = {};
    for (const k of keys) { wb.makeEmpty(); for (const o of corners[k]) wb.union(new THREE.Box3().setFromObject(o)); wheelZ[k] = wb.getCenter(new THREE.Vector3()); }
  } else if (opt.flip) { fix.rotation.y += Math.PI; bb = measure(); size = bb.getSize(new THREE.Vector3()); }

  // scale: match the wheelbase to the physics car, but keep overall length believable
  let s;
  if (hasWheels) {
    const zs = Object.values(wheelZ).map(v => v.z).sort((a, b) => a - b), base = (zs[2] + zs[3]) / 2 - (zs[0] + zs[1]) / 2;
    s = base > 0.01 ? spec.L / base : spec.dims.len / size.z;
  } else s = spec.dims.len / size.z;
  s = THREE.MathUtils.clamp(s, spec.dims.len * 0.86 / size.z, spec.dims.len * 1.14 / size.z);
  if (opt.scale) s *= opt.scale;
  fix.scale.multiplyScalar(s); bb = measure(); size = bb.getSize(new THREE.Vector3());

  // ground + centre: tyres (or the lowest point) on y = 0, axle midpoint on the physics midpoint
  let gy = bb.min.y, mid = (bb.min.z + bb.max.z) / 2;
  if (hasWheels) {
    let lo = Infinity; const zs = [];
    for (const k of keys) { wb.makeEmpty(); for (const o of corners[k]) wb.union(new THREE.Box3().setFromObject(o)); lo = Math.min(lo, wb.min.y); zs.push(wb.getCenter(new THREE.Vector3()).z); }
    gy = lo; zs.sort((a, b) => a - b); mid = ((zs[0] + zs[1]) / 2 + (zs[2] + zs[3]) / 2) / 2;
  }
  fix.position.set(-(bb.min.x + bb.max.x) / 2, -gy + (opt.lift || 0), -mid + oz);
  bb = measure();

  // material roles
  const area = new Map(), roles = new Map();
  scene.traverse(o => { if (!o.isMesh) return; const ms = Array.isArray(o.material) ? o.material : [o.material]; const a = areaOf(o.geometry) * s * s; for (const m of ms) area.set(m, (area.get(m) || 0) + a / ms.length); });
  const role = m => {
    const n = (m.name || '') + ' ';
    if (opt.tail && opt.tail.test(n) || RX.tail.test(n)) return 'tail';
    if (opt.head && opt.head.test(n) || RX.head.test(n)) return 'head';
    if (opt.glass && opt.glass.test(n) || RX.glass.test(n) || (m.transparent && m.opacity < 0.7)) return 'glass';
    if (!opt.noPaint && (opt.paint && opt.paint.test(n) || (RX.paint.test(n) && !RX.notPaint.test(n)))) return 'paint';
    return '';
  };
  for (const m of area.keys()) roles.set(m, role(m));
  if (!opt.noPaint && ![...roles.values()].includes('paint')) {   // no named paint: biggest non-dark, non-glass material
    let best = null, ba = 0;
    for (const [m, a] of area) { if (roles.get(m) || RX.notPaint.test(m.name || '')) continue; const c = m.color, lum = c ? c.r + c.g + c.b : 0; if (lum > 0.15 && a > ba) { ba = a; best = m; } }
    if (best) roles.set(best, 'paint');
  }
  // lamps named by node rather than material (e.g. 'taillight_l' sharing a texture-atlas material)
  const nodeRole = new Map();
  scene.traverse(o => { if (!o.isMesh) return; const mn = [].concat(o.material).map(m => m.name || '').join(' '); if (!/light|lamp|lens|luz|luces|emiss/i.test(mn) || /glass/i.test(mn)) return;   // the lamp itself, not its housing or cover
    for (let p = o; p && p !== scene; p = p.parent) { const n = p.name || ''; if (RX.tail.test(n)) { nodeRole.set(o, 'tail'); break; } if (RX.head.test(n)) { nodeRole.set(o, 'head'); break; } } });
  // a shared 'head' lamp material on the back of the car is a tail lamp (LED light guides reuse one material)
  scene.traverse(o => { if (o.isMesh && !nodeRole.has(o) && [].concat(o.material).some(m => roles.get(m) === 'head') && wb.setFromObject(o).getCenter(new THREE.Vector3()).z < oz - 1) nodeRole.set(o, 'tail'); });
  const roleOf = o => nodeRole.get(o) || [].concat(o.material).map(m => roles.get(m)).find(r => r === 'tail') || '';

  // tail-light centres for the light trails
  const tails = [{ x: 0, y: 0, z: 0, n: 0 }, { x: 0, y: 0, z: 0, n: 0 }], v = new THREE.Vector3();
  scene.traverse(o => { if (!o.isMesh) return; const ms = Array.isArray(o.material) ? o.material : [o.material]; if (roleOf(o) !== 'tail') return;
    wb.setFromObject(o); if (wb.isEmpty()) return; wb.getCenter(v); if (v.z > oz) return;
    const xs = wb.min.x < -0.2 && wb.max.x > 0.2 ? [wb.max.x * 0.8, wb.min.x * 0.8] : [v.x];   // one mesh holding both lamps
    for (const x of xs) { const t = tails[x > 0 ? 0 : 1]; t.x += x; t.y += v.y; t.z += v.z; t.n++; } });
  const tailSpots = tails.map((t, i) => t.n ? { x: t.x / t.n, y: t.y / t.n, z: bb.min.z + 0.05 } : { x: (i ? -1 : 1) * size.x * 0.32, y: size.y * 0.55, z: bb.min.z + 0.05 });

  // remember wheel nodes by traversal index so clones can find their own copies
  const order = []; tpl.traverse(o => order.push(o));
  const wheelIdx = hasWheels ? keys.map(k => ({ k, idx: corners[k].map(o => order.indexOf(o)) })) : null;
  // sharp textures at grazing angles (carbon weave shimmers without this)
  const aniso = DH.G && DH.G.renderer ? DH.G.renderer.capabilities.getMaxAnisotropy() : 4;
  scene.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap']) if (m[k]) m[k].anisotropy = Math.min(8, aniso); });
  // only big parts cast shadows (screws, badges and wheel bits would just cost shadow-pass triangles)
  scene.traverse(o => { if (o.isMesh) { o.castShadow = wb.setFromObject(o).getSize(v).length() > 1.2; o.receiveShadow = false; } });
  const lampIdx = [...nodeRole].map(([o, r]) => [order.indexOf(o), r]);
  return { tpl, roles, lampIdx, wheelIdx, tailSpots, size: size.clone(), oz, credit: opt.credit || '' };
}

function loadAll() {
  const L = loaders(); if (!L) { console.warn('[cars] GLTFLoader missing'); return; }
  const ids = Object.keys(DH.CARMODELS); let left = ids.length;
  const done = () => { if (--left === 0) listeners.forEach(f => { try { f(); } catch (e) { console.error(e); } }); };
  for (const id of ids) {
    const list = DH.CARMODELS[id];
    const tryAt = i => {
      if (i >= list.length) return done();
      L.load(list[i].file, g => {
        try { DH.carTemplates[id] = prepare(id, g.scene, list[i]); console.log('[cars]', id, '<-', list[i].file); }
        catch (e) { console.error('[cars] could not fit', list[i].file, e); return tryAt(i + 1); }
        done();
      }, null, () => tryAt(i + 1));
    };
    tryAt(0);
  }
}

// the tyre's axle direction from its vertices (smallest-variance principal axis of a ring); returns a rotation that lays it
// along x, or null when it already is
function axleFix(m, inv) {
  const P = m.geometry.attributes.position, M = new THREE.Matrix4().copy(inv).multiply(m.matrixWorld), v = new THREE.Vector3(), step = Math.max(1, Math.floor(P.count / 3000));
  const pts = []; const c = new THREE.Vector3();
  for (let i = 0; i < P.count; i += step) { v.fromBufferAttribute(P, i).applyMatrix4(M); pts.push(v.clone()); c.add(v); }
  if (pts.length < 30) return null; c.divideScalar(pts.length);
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of pts) { const d = [p.x - c.x, p.y - c.y, p.z - c.z]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += d[a] * d[b]; }
  const tr = C[0][0] + C[1][1] + C[2][2]; let ax = [1, 0.01, 0.01];
  for (let it = 0; it < 120; it++) { const w = [0, 0, 0]; for (let a = 0; a < 3; a++) { w[a] = tr * ax[a]; for (let b = 0; b < 3; b++) w[a] -= C[a][b] * ax[b]; } const l = Math.hypot(w[0], w[1], w[2]) || 1; ax = w.map(x => x / l); }
  const axis = new THREE.Vector3(ax[0], ax[1], ax[2]); if (axis.x < 0) axis.negate();
  if (axis.x > 0.9996) return null;   // under ~1.6 deg: already straight
  const q = new THREE.Quaternion().setFromUnitVectors(axis, new THREE.Vector3(1, 0, 0));
  return new THREE.Matrix4().makeRotationFromQuaternion(q);
}

// split a mesh that fuses a tyre with nearby bodywork: triangles within the tyre radius of the axle become their own spinning mesh
const _split = new Map();
function splitTyre(m, inv, c, R) {
  const g = m.geometry, key = g.uuid + '|' + c.x.toFixed(2) + c.y.toFixed(2) + c.z.toFixed(2);
  let cached = _split.get(key);
  if (!cached) {
    const P = g.attributes.position, ix = g.index, n = ix ? ix.count : P.count, M = new THREE.Matrix4().copy(inv).multiply(m.matrixWorld), v = new THREE.Vector3();
    const keep = [], rest = [];
    for (let t = 0; t < n; t += 3) {
      let cy = 0, cz = 0, cx = 0; for (let j = 0; j < 3; j++) { v.fromBufferAttribute(P, ix ? ix.getX(t + j) : t + j).applyMatrix4(M); cx += v.x / 3; cy += v.y / 3; cz += v.z / 3; }
      (Math.hypot(cy - c.y, cz - c.z) < R * 1.08 && Math.abs(cx - c.x) < R * 0.9 ? keep : rest).push(t);
    }
    if (!keep.length || !rest.length) { _split.set(key, cached = null); return null; }
    const build = list => { const out = new THREE.BufferGeometry(); for (const nm in g.attributes) out.setAttribute(nm, g.attributes[nm]); const ids = []; for (const t of list) for (let j = 0; j < 3; j++) ids.push(ix ? ix.getX(t + j) : t + j); out.setIndex(ids); out.computeBoundingSphere(); return out; };
    cached = { tyre: build(keep), rest: build(rest), M: M.clone() }; _split.set(key, cached);
  }
  if (!cached) return null;
  m.geometry = cached.rest;
  const t = new THREE.Mesh(cached.tyre, m.material); t.castShadow = m.castShadow;
  // place it in pivot space: mesh->root3 transform, then shift by -c
  const mm = cached.M.clone().premultiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)); mm.decompose(t.position, t.quaternion, t.scale); t.matrixAutoUpdate = true;
  t.userData.keepPose = true; return t;
}

// soft elliptical falloff for the underglow (a bare plane reads as a flat neon rectangle)
let _glowTex = null;
function glowTex() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 6, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return (_glowTex = new THREE.CanvasTexture(c));
}
// ---- per-instance mesh with the same interface as DH.buildCarMesh ----
const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x0a0f15, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.55, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6, depthWrite: false, side: THREE.DoubleSide });
DH.buildModelCar = function (spec, cfg, base) {
  const T = DH.carTemplates[spec.id]; if (!T) return null;
  cfg = cfg || {};
  const root3 = new THREE.Group(); root3.rotation.order = 'YXZ';
  const shell = new THREE.Group(); root3.add(shell);
  const model = T.tpl.clone(true); shell.add(model);
  const order = []; model.traverse(o => order.push(o));

  // own copies of the materials we drive
  const police = spec.id === 'cruiser';
  // paint hexes are sRGB (what the garage swatches show); three r128 takes Color.set() values as linear, so convert or every
  // paint renders washed out (black came out as mid grey)
  const bodyMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(cfg.paint || (police ? '#111216' : spec.colors[0])).convertSRGBToLinear(), metalness: 0.55, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.35 });
  const envBase = () => (bodyMat.color.r + bodyMat.color.g + bodyMat.color.b < 0.03 ? 0.5 : 1.35);
  { const c0 = bodyMat.color, dark = c0.r + c0.g + c0.b < 0.03; if (dark) { bodyMat.metalness = 0.15; bodyMat.roughness = 0.08; bodyMat.envMapIntensity = 0.5; } }
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x3a0508, emissive: 0x500008, roughness: 0.25, metalness: 0.1 });
  const lightMat = new THREE.MeshStandardMaterial({ color: 0xdde4ea, emissive: 0x9a9890, roughness: 0.1, metalness: 0.3 });
  const rimMats = [], swap = new Map();
  const pick = m => {
    if (swap.has(m)) return swap.get(m);
    const r = T.roles.get(m); let n = m;
    if (r === 'paint') { n = bodyMat; if (m.normalMap && !bodyMat.normalMap) bodyMat.normalMap = m.normalMap; if (m.side === THREE.DoubleSide) bodyMat.side = THREE.DoubleSide; }   // mirrored panels (e.g. a copied door) need it
    else if (r === 'glass') n = glassMat;
    else if (r === 'tail') n = tailMat;
    else if (r === 'head') n = lightMat;
    else if (RX.rimMat.test(m.name || '') && !/tire|tyre|rubber/i.test(m.name || '')) { n = m.clone(); rimMats.push(n); }
    swap.set(m, n); return n;
  };
  model.traverse(o => { if (!o.isMesh) return; o.material = Array.isArray(o.material) ? o.material.map(pick) : pick(o.material); });
  for (const [i, r] of T.lampIdx) if (order[i]) order[i].material = r === 'tail' ? tailMat : lightMat;

  const d = spec.dims;
  const blob = DH.shadowBlob(T.size.z * 0.96, T.size.x * 0.92); blob.position.z = T.oz; root3.add(blob);
  const glowMat = new THREE.MeshBasicMaterial({ map: glowTex(), color: cfg.neon || '#ff2d95', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(T.size.x * 1.9, T.size.z * 1.35), glowMat); glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.07, T.oz); root3.add(glow);

  // wheels: lift each corner's nodes into a pivot (steer) -> spin (roll) pair at the wheel centre
  const wheels = [];
  if (T.wheelIdx) {
    root3.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root3.matrixWorld).invert(), wb = new THREE.Box3(), m4 = new THREE.Matrix4();
    // pass 1: per corner, the axle centre from the tyre (biggest round part), not the corner's whole bounding box: wheel groups in
    // these models often carry callipers, arch liners or even a body panel, which pushed the spin centre off the axle (wobble)
    const corners = [];
    for (const { k, idx } of T.wheelIdx) {
      const nodes = idx.map(i => order[i]).filter(Boolean), meshes = [];
      for (const o of nodes) o.traverse(m => { if (m.isMesh && !meshes.includes(m)) meshes.push(m); });
      const info = meshes.map(m => { const b = new THREE.Box3().setFromObject(m); b.min.applyMatrix4(inv); b.max.applyMatrix4(inv); const bb = new THREE.Box3().setFromPoints([b.min, b.max]), sz = bb.getSize(new THREE.Vector3()); return { m, c: bb.getCenter(new THREE.Vector3()), sz, d: Math.max(sz.y, sz.z), round: Math.abs(sz.y - sz.z) < 0.16 * Math.max(sz.y, sz.z, 1e-3) }; });
      const tyre = info.filter(i => i.round).sort((a, b) => b.d - a.d)[0] || info.slice().sort((a, b) => b.d - a.d)[0];
      if (tyre) corners.push({ k, info, c: tyre.c.clone(), d: tyre.d, tyreMesh: tyre.round && tyre.d < 1.5 ? tyre.m : null });
    }
    // a corner whose "tyre" is far bigger than the others swallowed some bodywork: take its height from the other wheels and
    // its fore-aft position from the wheel across the same axle
    const dMed = corners.map(q => q.d).sort((a, b) => a - b)[(corners.length - 1) >> 1] || 0;   // lower median: the clean wheels
    for (const q of corners) if (q.d > dMed * 1.15) {
      const good = corners.filter(o => o.d <= dMed * 1.15); if (!good.length) continue;
      q.c.y = good.reduce((a, o) => a + o.c.y, 0) / good.length; const mate = good.find(o => o.k[1] === q.k[1]);
      if (mate) q.c.z = mate.c.z; else { const other = good.filter(o => o.k[1] !== q.k[1]); if (other.length) q.c.z = other.reduce((a, o) => a + o.c.z, 0) / other.length + (q.k[1] === 'P' ? 1 : -1) * spec.L; }
      q.d = dMed;
    }
    for (const { k, info, c, d, tyreMesh } of corners) {
      const R = d / 2, pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.copy(c); pivot.add(spin); root3.add(pivot);
      // some models bake a steering angle or camber into the wheels (the GT-R's fronts sit at 30 deg): spinning those about the car's
      // x axis makes them wobble. Measure the tyre's real axle and turn the whole wheel straight; the game does the steering.
      const straighten = tyreMesh ? axleFix(tyreMesh, inv) : null;
      for (const i of info) {
        const off = Math.hypot(i.c.y - c.y, i.c.z - c.z), name = (i.m.name || '') + ' ' + [].concat(i.m.material).map(x => x.name || '').join(' ');
        if (off > 0.3 * R && i.d < 2.1 * R) continue;                                  // well off the axle: bodywork, stays on the car
        if (i.d > 2.1 * R) { const part = splitTyre(i.m, inv, c, R); if (part) { if (straighten) part.applyMatrix4(straighten); spin.add(part); } continue; }   // tyre merged with bodywork: cut it out
        const steerOnly = /calip|caliper|bremssattel/i.test(name) || (!i.round && off > 0.08 * R);   // callipers/brackets steer but don't roll
        m4.copy(inv).multiply(i.m.matrixWorld); m4.premultiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z)); if (straighten) m4.premultiply(straighten);
        i.m.parent.remove(i.m); m4.decompose(i.m.position, i.m.quaternion, i.m.scale); (steerOnly ? pivot : spin).add(i.m);
      }
      wheels.push({ pivot, spin, front: k[1] === 'P', side: k[0] === 'R' ? 1 : -1, baseY: c.y });
    }
  }

  let bar = null;
  if (spec.police) {
    const y = T.size.y + 0.02;
    bar = { r: new THREE.MeshBasicMaterial({ color: 0xff1020 }), b: new THREE.MeshBasicMaterial({ color: 0x1040ff }) };
    const g1 = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.24), bar.r), g2 = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.24), bar.b);
    g1.position.set(0.3, y, T.oz - 0.3); g2.position.set(-0.3, y, T.oz - 0.3); shell.add(g1, g2);
  }

  const o = {
    root: root3, shell, body: null, bodyMat, wheels, spec, bar, glowMat, tailMat, lightMat, oz: T.oz, isModel: true, tailSpots: T.tailSpots, credit: T.credit,
    // very dark paints: less metal flake and env reflection so black reads as deep black, not grey, under bright light
    setPaint(hex) { bodyMat.color.set(hex).convertSRGBToLinear(); bodyMat.metalness = bodyMat.color.r + bodyMat.color.g + bodyMat.color.b < 0.03 ? 0.15 : 0.55; this.applyWear(); },
    setRim(style, color) { for (const m of rimMats) if (m.color) m.color.set(color); },
    setNeon(hex) { if (hex) { glowMat.color.set(hex); glowMat.opacity = 0.5; } else glowMat.opacity = 0; },
    setBrake(on) { tailMat.emissive.setHex(on ? 0xff1a24 : 0x500008); tailMat.emissiveIntensity = on ? 2.4 : 1; },
    setHeadlights(on) { lightMat.emissive.setHex(on ? 0xffffff : 0x9a9890); lightMat.emissiveIntensity = on ? 2.2 : 1; },
    // no vertex dents on shared model geometry: crashes wear the paint instead (clearcoat dulls, finish goes rough)
    wear: 0,
    dent(lf, ll, amt) { this.wear = Math.min(1, this.wear + amt * 1.6); this.applyWear(); },
    // crash wear: a light dulling of the clear coat (it used to go fully matte-grey, which made dark cars look grey)
    applyWear() { const w = this.wear || 0, dark = bodyMat.color.r + bodyMat.color.g + bodyMat.color.b < 0.03; bodyMat.clearcoat = 1 - 0.4 * w; bodyMat.clearcoatRoughness = 0.03 + 0.18 * w; bodyMat.roughness = (dark ? 0.08 : 0.22) + 0.18 * w; bodyMat.envMapIntensity = envBase() * (1 - 0.25 * w); },
    resetDents() { this.wear = 0; bodyMat.clearcoat = 1; bodyMat.clearcoatRoughness = 0.03; bodyMat.roughness = bodyMat.color.r + bodyMat.color.g + bodyMat.color.b < 0.03 ? 0.08 : 0.22; bodyMat.envMapIntensity = envBase(); },
    sync(st) {
      root3.position.set(st.x, st.y, st.z); root3.rotation.set(st.pitch, st.yaw, st.roll + st.flip);
      shell.rotation.set(st.pitchS, 0, st.rollS); shell.position.y = st.heave;
      // roll forward (+x rotation for a +z-facing car; the sign was backwards), and never more than ~0.33 rad a frame so fast
      // wheels read as smooth forward motion instead of strobing backwards (wagon-wheel effect)
      const dw = st.wheelRot - (this._wr == null ? st.wheelRot : this._wr); this._wr = st.wheelRot; this._vr = (this._vr || 0) + Math.max(-0.33, Math.min(0.33, dw));
      for (const w of wheels) { w.pivot.rotation.y = w.front ? st.steer : 0; w.spin.rotation.x = this._vr; w.pivot.position.y = w.baseY + (st.heave < 0 ? st.heave * 0.4 : 0); }
    },
    dispose() { tailMat.dispose(); lightMat.dispose(); bodyMat.dispose(); rimMats.forEach(m => m.dispose()); }
  };
  if (cfg.rimColor && cfg.rimColor !== '#c9ced6') o.setRim(null, cfg.rimColor);
  o.setNeon(cfg.neon || null);
  return o;
};

// route DH.buildCarMesh through the model when one is loaded (police and traffic stay procedural)
const procedural = DH.buildCarMesh;
DH.buildCarMesh = function (spec, cfg) { return (!spec.police && DH.buildModelCar(spec, cfg)) || procedural(spec, cfg); };
DH.buildProceduralCar = procedural;

loadAll();
})(window);
