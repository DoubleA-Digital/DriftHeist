// Drift Heist - optional New York building set: photo-textured towers fill the downtown/midtown lots
// To go back to the procedural city, set DH.NY_BUILDINGS = false (world gen, collisions and missions are identical either way).
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
DH.NY_BUILDINGS = true;
const FILE = 'assets/buildings/ny/scene.gltf';
DH.NY_CREDIT = '"New York Buildings" by sumitmangela (Sketchfab), CC-BY 4.0';

let loading = null;
// all the processing below is spread over frames (a few ms at a time) so the title screen keeps animating while the city fills in
// next frame, or 40 ms at most: Chrome stops frames for a hidden/covered window, which stalled the whole load until the 15 s cap
const yieldFrame = () => new Promise(r => { let d = 0; const go = () => { if (!d) { d = 1; setTimeout(r, 0); } }; requestAnimationFrame(go); setTimeout(go, 40); });
let budget0 = 0; const busy = async () => { if (performance.now() - budget0 > 8) { await yieldFrame(); budget0 = performance.now(); } };
const jobs = [];   // facade night-window maps, filled in after the templates are ready
// one template per building node, baked into a unit footprint (x,z in -0.5..0.5) and unit height (y 0..1)
function load() {
  if (loading) return loading;
  DH.nyBusy = true;   // the loading screen waits for this (game.js)
  loading = new Promise((res, rej) => new THREE.GLTFLoader().load(FILE, async gltf => {
    budget0 = performance.now();
    const sc = gltf.scene; sc.updateMatrixWorld(true);
    let holder = null; sc.traverse(o => { if (!holder && o.children.length > 4 && o.children.every(c => !c.isMesh)) holder = o; });
    const mats = new Map(), tpls = [];
    for (const b of (holder || sc).children) {
      const bb = new THREE.Box3().setFromObject(b); if (bb.isEmpty()) continue;
      const size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3()), parts = [];
      b.traverse(o => {
        if (!o.isMesh) return;
        const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); g.translate(-c.x, -bb.min.y, -c.z); g.scale(1 / size.x, 1 / size.y, 1 / size.z); g.computeVertexNormals();
        parts.push({ g, m: mat(o.material, mats) });
      });
      await busy();
      // flat roof: the up-facing area right at the top (unit space), so rooftop gear has somewhere to stand
      let area = 0; const rb = new THREE.Box3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), n = new THREE.Vector3();
      for (const { g } of parts) { const P = g.attributes.position, ix = g.index, N = ix ? ix.count : P.count; for (let i = 0; i < N; i += 3) { const a = ix ? ix.getX(i) : i, b2 = ix ? ix.getX(i + 1) : i + 1, c2 = ix ? ix.getX(i + 2) : i + 2; A.fromBufferAttribute(P, a); B.fromBufferAttribute(P, b2); C.fromBufferAttribute(P, c2); if (A.y < 0.985 || B.y < 0.985 || C.y < 0.985) continue; n.subVectors(B, A).cross(C.clone().sub(A)); area += Math.abs(n.y) / 2; rb.expandByPoint(A).expandByPoint(B).expandByPoint(C); } }
      tpls.push({ name: b.name, w: size.x, h: size.y, d: size.z, parts, landmark: !/^[bg]\d/i.test(b.name), roof: area > 0.45 ? rb : null });
      await busy();
    }
    res({ tpls, mats: [...mats.values()] });
    for (const j of jobs.splice(0)) { await yieldFrame(); budget0 = performance.now(); await j(); }
    DH.nyBusy = false;   // one facade map per frame
  }, undefined, e => { DH.nyBusy = false; rej(e); }));
  return loading;
}

// facade material; at night the darker (glass) pixels light up in random window cells, driven like the city's own wallMats
function mat(src, cache, glow = true) {
  if (cache.has(src)) return cache.get(src);
  const m = new THREE.MeshStandardMaterial({ map: src.map || null, color: src.map ? 0xffffff : (src.color || 0xcccccc), roughness: 0.9, metalness: 0.05, envMapIntensity: 0.6, emissive: 0x8c8c8c, emissiveIntensity: 0 });
  // street grime: darker, dirtier lower floors fading out by ~8 m, plus a faint contact shadow at the kerb (height from the instance scale)
  m.onBeforeCompile = sh => {
    sh.vertexShader = 'varying float vWY;\nvarying float vUp;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvUp = normal.y;\n#ifdef USE_INSTANCING\nvWY = position.y * instanceMatrix[1][1];\n#else\nvWY = position.y;\n#endif');
    // roofs reuse the facade photo in the source; flat tops become matte tar/gravel instead
    sh.fragmentShader = 'varying float vWY;\nvarying float vUp;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.82);\nfloat roofK = smoothstep(0.8, 0.95, vUp);\ndiffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(0.66, 0.63, 0.6), vec3(1.0), smoothstep(0.0, 8.0, vWY)) * mix(0.55, 1.0, smoothstep(0.0, 1.4, vWY)), vec3(0.2, 0.2, 0.19) * (0.8 + 0.4 * dot(diffuseColor.rgb, vec3(0.33))), roofK);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.95, roofK);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.0, roofK);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - roofK;');
  };
  const img = src.map && src.map.image;
  if (!glow) { m.emissive.set(0); m.userData.noGlow = true; }   // brick / stone / iron with no window glass in the photo: no night glow
  if (img && img.width && glow) jobs.push(async () => {
    // 512 wide is plenty for window glow / glass sheen (was 1024: 4x the work and up to 32 MB of GPU memory per facade)
    const W = 512, H = Math.max(8, Math.min(2048, Math.round(W * img.height / img.width))), cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'); g.drawImage(img, 0, 0, W, H); const id = g.getImageData(0, 0, W, H), d = id.data, N = W * H;
    let seed = img.width * 7 + img.height; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // 1) glass mask: dark and not warm (brick/wood shadows are red-heavy)
    const glass = new Float32Array(N);
    for (let p = 0; p < N; p++) { const R = d[p * 4], Gc = d[p * 4 + 1], B = d[p * 4 + 2], lum = (R * 0.3 + Gc * 0.59 + B * 0.11) / 255; glass[p] = Math.max(0, Math.min(1, (0.42 - lum) / 0.22)) * Math.max(0, Math.min(1, 1 - (R - B) / 22)); }
    await busy();
    // 2) soften it (box blur, radius 2) so a lit window is an even pane of light, not the photo's pixel noise
    const tmp = new Float32Array(N), soft = new Float32Array(N), RAD = 2, inv = 1 / (2 * RAD + 1);
    for (let y = 0; y < H; y++) { let a = 0; for (let x = -RAD; x <= RAD; x++) a += glass[y * W + Math.min(W - 1, Math.max(0, x))]; for (let x = 0; x < W; x++) { tmp[y * W + x] = a * inv; a += glass[y * W + Math.min(W - 1, x + RAD + 1)] - glass[y * W + Math.max(0, x - RAD)]; } }
    await busy();
    for (let x = 0; x < W; x++) { let a = 0; for (let y = -RAD; y <= RAD; y++) a += tmp[Math.min(H - 1, Math.max(0, y)) * W + x]; for (let y = 0; y < H; y++) { soft[y * W + x] = a * inv; a += tmp[Math.min(H - 1, y + RAD + 1) * W + x] - tmp[Math.max(0, y - RAD) * W + x]; } }
    await busy();
    // 3) lights go on per window-sized cell (about one window each), in a few natural colours: warm lamps, soft white, the odd cool TV/office glow
    const cw = W / 14, ch = cw * 1.25, CW = Math.ceil(W / cw), cells = new Float32Array(CW * Math.ceil(H / ch) * 4).fill(-1);
    const TINTS = [[1, 0.74, 0.45], [1, 0.74, 0.45], [1, 0.86, 0.66], [0.72, 0.82, 1]];
    const rm = g.createImageData(W, H), r = rm.data;
    for (let y = 0; y < H; y++) { if ((y & 63) === 0) await busy(); for (let x = 0; x < W; x++) {
      const p = y * W + x, i = p * 4, k = ((y / ch | 0) * CW + (x / cw | 0)) * 4;
      if (cells[k] < 0) { const on = rnd() < 0.3, tt = TINTS[rnd() * TINTS.length | 0]; cells[k] = on ? 0.35 + rnd() * 0.5 : 0; cells[k + 1] = tt[0]; cells[k + 2] = tt[1]; cells[k + 3] = tt[2]; }
      const gl = glass[p];
      r[i] = 255; r[i + 1] = 255 * (0.9 - 0.4 * gl); r[i + 2] = 255 * (0.03 + 0.17 * gl); r[i + 3] = 255;   // glass: a soft sheen, not a mirror
      const sg = soft[p], pane = sg * sg * (3 - 2 * sg), lit = cells[k] * pane;   // only glass lights up at night, never brick or shadow
      d[i] = 255 * lit * cells[k + 1]; d[i + 1] = 255 * lit * cells[k + 2]; d[i + 2] = 255 * lit * cells[k + 3];
    } }
    g.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.flipY = src.map.flipY; m.emissiveMap = t;
    const cv2 = document.createElement('canvas'); cv2.width = W; cv2.height = H; cv2.getContext('2d').putImageData(rm, 0, 0);
    const t2 = new THREE.CanvasTexture(cv2); t2.flipY = src.map.flipY; m.roughnessMap = m.metalnessMap = t2; m.roughness = 1; m.metalness = 1;
    m.needsUpdate = true;   // maps added after first use: recompile with them
  });
  cache.set(src, m); return m;
}

// fill the recorded lots: landmarks take the tall downtown lots that suit their shape, generic towers the rest
DH.nyPopulate = function (world) {
  const lots = world.nyLots || []; if (!lots.length) return;
  load().then(({ tpls, mats }) => {
    if (!world.group.parent) return;   // that world was thrown away while loading
    const hash = n => { const s = Math.sin(n * 91.7 + 13.1) * 43758.5453; return s - Math.floor(s); };
    // fit: keep each building's own footprint shape (uniform x/z scale, up to 15% give per axis), height = lot height
    const fit = (t, l, rot) => {
      const W = l.x1 - l.x0, D = l.z1 - l.z0, tw = rot % 2 ? t.d : t.w, td = rot % 2 ? t.w : t.d, s = Math.min(W / tw, D / td);
      const fw = Math.min(W, s * tw * 1.15), fd = Math.min(D, s * td * 1.15), sxz = Math.sqrt(fw * fd / (tw * td));
      return { fw, fd, cost: Math.abs(Math.log((l.h / t.h) / sxz)) + 1.5 * Math.max(0, 0.7 - fw * fd / (W * D)) };
    };
    const best = (t, l, i) => { const a = fit(t, l, 0), b = fit(t, l, 1), r = (a.cost <= b.cost ? 0 : 1) + (t.landmark ? 0 : 2 * Math.floor(hash(i + 50) * 2)); return Object.assign(fit(t, l, r), { t, rot: r }); };
    const gen = tpls.filter(t => !t.landmark), marks = tpls.filter(t => t.landmark).sort((a, b) => b.h - a.h), use = new Map();
    const free = lots.filter(l => l.down && l.h > 70);
    for (const t of marks) { let pick = null; free.forEach((l, i) => { if (use.has(l)) return; const f = best(t, l, i); f.cost -= l.h / 300; if (!pick || f.cost < pick.cost) pick = Object.assign(f, { l }); }); if (pick) use.set(pick.l, pick); }
    lots.forEach((l, i) => { if (use.has(l)) return; const c = gen.map(t => best(t, l, i)).sort((a, b) => a.cost - b.cost).slice(0, 3); use.set(l, c[Math.floor(hash(i) * c.length)]); });
    // one InstancedMesh per template part; collision shrinks to the real footprint (the spare lot becomes an alley)
    const by = new Map(), M = new THREE.Matrix4(), S = new THREE.Matrix4(), Ry = new THREE.Matrix4(), v = new THREE.Vector3(), roofs = [];
    lots.forEach((l, i) => {
      const f = use.get(l); if (!f) return; const cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2;
      const mtx = new THREE.Matrix4().makeTranslation(cx, 0, cz).multiply(S.makeScale(f.fw, l.h, f.fd)).multiply(Ry.makeRotationY(f.rot * Math.PI / 2));
      let a = by.get(f.t); if (!a) by.set(f.t, a = []); a.push({ l, mtx });
      if (l.box) { l.box.x0 = cx - f.fw / 2; l.box.x1 = cx + f.fw / 2; l.box.z0 = cz - f.fd / 2; l.box.z1 = cz + f.fd / 2; }
      if (f.t.roof) roofs.push({ r: f.t.roof, mtx, h: l.h, i });
    });
    for (const [t, list] of by) for (const p of t.parts) {
      const im = new THREE.InstancedMesh(p.g, p.m, list.length), bb = new THREE.Box3();
      list.forEach(({ l, mtx }, k) => { (l.inst || (l.inst = [])).push([im, k]); im.setMatrixAt(k, mtx); bb.expandByPoint(v.set(l.x0, 0, l.z0)).expandByPoint(v.set(l.x1, l.h, l.z1)); });
      p.g.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); im.frustumCulled = true; im.castShadow = im.receiveShadow = true; world.group.add(im);
    }
    // rooftop gear on the flat roofs: AC units, vents, and the odd timber water tank
    const gear = { ac: [], vent: [], tank: [], roofT: [], leg: [] };
    for (const { r, mtx, h, i } of roofs) {
      const at = (ux, uz) => v.set(ux, 1, uz).applyMatrix4(mtx).clone();
      const c0 = at(r.min.x, r.min.z), c1 = at(r.max.x, r.max.z), rw = Math.abs(c1.x - c0.x), rd = Math.abs(c1.z - c0.z), x0 = Math.min(c0.x, c1.x), z0 = Math.min(c0.z, c1.z);
      if (rw < 8 || rd < 8) continue;
      const pt = k => ({ x: x0 + 3 + hash(i * 17 + k) * (rw - 6), z: z0 + 3 + hash(i * 29 + k * 3) * (rd - 6) });
      const nAc = 1 + Math.floor(hash(i * 3.3) * Math.min(4, rw * rd / 250));
      for (let k = 0; k < nAc; k++) { const p = pt(k); gear.ac.push([p.x, h + 0.65, p.z, hash(i + k) * 3.14]); }
      for (let k = 0; k < 3; k++) { const p = pt(k + 9); gear.vent.push([p.x, h + 0.5, p.z, 0]); }
      if (hash(i * 7.7) < 0.4 && h < 140) { const p = pt(20); gear.tank.push([p.x, h + 4.2, p.z, 0]); gear.roofT.push([p.x, h + 6.4, p.z, 0]); for (const [dx, dz] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) gear.leg.push([p.x + dx, h + 1.3, p.z + dz, 0]); }
    }
    const steel = new THREE.MeshStandardMaterial({ color: 0x8b9096, roughness: 0.45, metalness: 0.6 }), wood = new THREE.MeshStandardMaterial({ color: 0x6a4a34, roughness: 0.85 });
    const kinds = { ac: [new THREE.BoxGeometry(2.4, 1.3, 1.6), steel], vent: [new THREE.CylinderGeometry(0.35, 0.35, 1, 10), steel], tank: [new THREE.CylinderGeometry(1.9, 1.9, 3.4, 18), wood], roofT: [new THREE.ConeGeometry(2.05, 1.1, 18), new THREE.MeshStandardMaterial({ color: 0x3c3a38, roughness: 0.8 })], leg: [new THREE.BoxGeometry(0.22, 2.6, 0.22), new THREE.MeshStandardMaterial({ color: 0x2f3134, roughness: 0.6, metalness: 0.4 })] };
    for (const k in kinds) {
      const L = gear[k]; if (!L.length) continue; const im = new THREE.InstancedMesh(kinds[k][0], kinds[k][1], L.length), bb = new THREE.Box3();
      L.forEach(([x, y, z, ry], j) => { im.setMatrixAt(j, M.makeRotationY(ry).setPosition(x, y, z)); bb.expandByPoint(v.set(x, y, z)); });
      kinds[k][0].boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); kinds[k][0].boundingSphere.radius += 3; im.frustumCulled = true; im.castShadow = true; world.group.add(im);
    }
    for (const m of mats) if (!world.wallMats.includes(m)) world.wallMats.push(m);
    DH.G && DH.G.renderer && DH.G.renderer.compile(DH.G.scene, DH.G.camera);   // compile shaders now, not the first time each prop scrolls into view (hitch)
    addExtras(world, lots, use, best);
  }).catch(e => console.warn('NY buildings failed to load; city keeps empty lots', e));
};

// ---- extra building sets, streamed in after the city is up and swapped into the lots they fit best ----
// "Realistic Chicago Buildings" by 99.Miles: two 60-70 m towers. "Modular Buildings" by BeratKazim: one detailed walk-up
// with fire stairs and pipes (128k triangles, so only a few copies). Both CC-BY 4.0.
DH.EXTRA_BUILDINGS_CREDIT = '"Realistic Chicago Buildings" by 99.Miles, "Modular Buildings" by BeratKazim (Sketchfab), CC-BY 4.0';
const EXTRAS = [
  { file: 'assets/buildings/chicago/scene.gltf', sets: [
    { name: 'chicago-black', pick: o => /^(Building_black|Bricks|Bulbs)/.test(o.name), cap: 5, glow: m => !/Bricks|Bulbs/i.test(m.name) },
    { name: 'chicago-tower', pick: o => /^Building_\d/.test(o.name), cap: 5, glow: () => true }] },
  { file: 'assets/buildings/modular/scene.gltf', sets: [
    { name: 'walkup', near: 'Builgind', cap: 6, glow: () => false, walk: true }] }
];
let extrasP = null;
function loadExtras() {
  if (extrasP) return extrasP;
  const mats = new Map();
  return extrasP = Promise.all(EXTRAS.map(E => new Promise(res => new THREE.GLTFLoader().load(E.file, async gltf => {
    const sc = gltf.scene; sc.updateMatrixWorld(true); const out = [];
    let holder = null; sc.traverse(o => { if (!holder && o.children.length > 1) holder = o; });
    const kids = (holder || sc).children;
    for (const S of E.sets) {
      let objs;
      if (S.near) { const a = kids.find(o => o.name.startsWith(S.near)); if (!a) continue; const ca = new THREE.Box3().setFromObject(a).getCenter(new THREE.Vector3());
        objs = kids.filter(o => { const b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) return false; const c = b.getCenter(new THREE.Vector3()); return Math.abs(c.x - ca.x) < 8 && Math.abs(c.z - ca.z) < 8; }); }
      else objs = kids.filter(S.pick);
      if (!objs.length) continue;
      const bb = new THREE.Box3(); objs.forEach(o => bb.expandByObject(o)); const size = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3()), parts = [];
      for (const ob of objs) ob.traverse(o => {
        if (!o.isMesh) return;
        const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); g.translate(-c.x, -bb.min.y, -c.z); g.scale(1 / size.x, 1 / size.y, 1 / size.z);
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        g.computeVertexNormals(); parts.push({ g, m: mat(o.material, mats, S.glow(o.material)) });
      });
      await busy();
      // one geometry per material (the walk-up alone is 74 meshes: 148 draw calls with shadows)
      const byM = new Map(); for (const p of parts) { const g = p.g.index ? p.g.toNonIndexed() : p.g; let e = byM.get(p.m); if (!e) byM.set(p.m, e = { p: [], n: [], u: [] }); const PA = g.attributes.position.array, NA = g.attributes.normal.array; for (let i = 0; i < PA.length; i++) { e.p.push(PA[i]); e.n.push(NA[i]); } const U = g.attributes.uv; for (let i = 0; i < g.attributes.position.count; i++) e.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0); }
      const merged = [...byM].map(([m, e]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(e.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(e.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(e.u, 2)); return { g, m }; });
      await busy();
      out.push({ name: S.name, w: size.x, h: size.y, d: size.z, parts: merged, cap: S.cap, walk: !!S.walk, extra: true });
    }
    res(out);
  }, undefined, e => { console.warn('extra buildings failed', E.file, e); res([]); }))))
    .then(async list => { for (const j of jobs.splice(0)) { await yieldFrame(); budget0 = performance.now(); await j(); } return { tpls: list.flat(), mats: [...mats.values()] }; });   // their window-glow maps too
}
function addExtras(world, lots, use, best) {
  loadExtras().then(({ tpls, mats }) => {
    DH.extraTpls = tpls.map(t => t.name + ' ' + [t.w, t.h, t.d].map(x => x.toFixed(0)).join('x'));
    if (!world.group.parent || !tpls.length) return;
    const taken = new Set(), M = new THREE.Matrix4(), S = new THREE.Matrix4(), Ry = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0), v = new THREE.Vector3();
    for (const t of tpls) {
      // the lots this building suits best (shape and height), skipping landmarks and lots another extra already took
      // the walk-up goes at its real size into the low-rise lots set aside for it (world.js); the towers into lots they suit
      const real = l => ({ fw: Math.min(t.w, l.x1 - l.x0), fd: Math.min(t.d, l.z1 - l.z0), rot: 0, cost: 0 });
      const cand = lots.map((l, i) => ({ l, i, f: t.walk ? real(l) : best(t, l, i) })).filter(c => use.get(c.l) && !use.get(c.l).t.landmark && !taken.has(c.l) && !!c.l.walk === t.walk && c.f.cost < 0.9).sort((a, b) => a.f.cost - b.f.cost);
      // spread them out: no two copies within 160 m of each other
      const pick = [];
      for (const c of cand) { if (pick.length >= t.cap) break; const cx = (c.l.x0 + c.l.x1) / 2, cz = (c.l.z0 + c.l.z1) / 2; if (pick.some(p => Math.hypot(p.cx - cx, p.cz - cz) < (t.walk ? 0 : 160))) continue; pick.push({ c, cx, cz }); }
      (DH.extraPlaced || (DH.extraPlaced = {}))[t.name] = pick.length;   // for checking which lots took them
      if (!pick.length) continue;
      const placed = [];
      for (const { c: { l, f }, cx, cz } of pick) {
        taken.add(l);
        for (const [im, k] of l.inst || []) { im.setMatrixAt(k, zero); im.instanceMatrix.needsUpdate = true; }   // hide the building that was there
        placed.push({ l, mtx: new THREE.Matrix4().makeTranslation(cx, 0, cz).multiply(S.makeScale(f.fw, t.walk ? t.h : l.h, f.fd)).multiply(Ry.makeRotationY(f.rot * Math.PI / 2)) });
        if (l.box) { l.box.x0 = cx - f.fw / 2; l.box.x1 = cx + f.fw / 2; l.box.z0 = cz - f.fd / 2; l.box.z1 = cz + f.fd / 2; }
      }
      for (const p of t.parts) {
        const im = new THREE.InstancedMesh(p.g, p.m, placed.length), bb = new THREE.Box3();
        placed.forEach(({ l, mtx }, k) => { im.setMatrixAt(k, mtx); bb.expandByPoint(v.set(l.x0, 0, l.z0)).expandByPoint(v.set(l.x1, l.h, l.z1)); });
        p.g.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); im.castShadow = !t.walk; im.receiveShadow = true; world.group.add(im);   // the 128k-triangle walk-up skips the shadow pass
      }
    }
    for (const m of mats) if (!m.userData.noGlow && !world.wallMats.includes(m)) world.wallMats.push(m);
  });
}
})(window);
