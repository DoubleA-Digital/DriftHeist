// Drift Heist - real shipping containers in the docks. Three 20 ft models (two per 12 m container slot that world.js
// lays out), each instanced, randomly mixed and lightly tinted so the stacks read as many different boxes.
// The plain coloured boxes stay until the models have loaded (and remain the collision shapes).
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
const D = 'assets/props/containers/';
const MODELS = ['sea_container', 'cargo_container', 'low_poly_cargo_container'];
DH.CONTAINERS_CREDIT = '"Sea cargo container - LegendaryGameDev" by ryan_dymon and "Low Poly Cargo Container" by yxungsauce2 (CC-BY 4.0), "Cargo Container" by emanuelion (CC-BY-NC 4.0), Sketchfab';
const LEN = 5.95, HGT = 2.6, WID = 2.5;   // one 20 ft box; two fill a 12 m slot

// all meshes -> one geometry per material, scaled into a LEN x HGT x WID box with its base centred on the origin
function normalise(scene) {
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3()), ctr = box.getCenter(new THREE.Vector3());
  const long = size.x >= size.z;   // models are laid out along x or z
  const by = new Map(), v = new THREE.Vector3();
  scene.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry, P = g.attributes.position, U = g.attributes.uv, ix = g.index, n = ix ? ix.count : P.count;
    let e = by.get(o.material); if (!e) by.set(o.material, e = { p: [], u: [] });
    for (let t = 0; t < n; t++) {
      const i = ix ? ix.getX(t) : t; v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).sub(ctr);
      const lx = long ? v.x : v.z, lz = long ? v.z : -v.x;
      e.p.push(lx / (long ? size.x : size.z) * LEN, (v.y + size.y / 2) / size.y * HGT, lz / (long ? size.z : size.x) * WID);
      e.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
    }
  });
  const parts = [];
  for (const [m, e] of by) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(e.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(e.u, 2)); g.computeVertexNormals();
    // matte painted steel (glTF metalness defaults to 1, which renders black with blown highlights here)
    const mat = new THREE.MeshLambertMaterial({ map: m.map || null, color: m.color ? m.color.clone() : 0xffffff });
    parts.push({ g, mat });
  }
  return parts;
}

DH.addContainers = function (world, scene) {
  const slots = world.containers; if (!slots || !slots.length) return;
  const load = f => new Promise(res => new THREE.GLTFLoader().load(D + f + '/scene.gltf', g => res(normalise(g.scene)), undefined, () => res(null)));
  Promise.all(MODELS.map(load)).then(models => {
    models = models.filter(Boolean); if (!models.length) return;
    // two boxes per slot, each a random model with a pale random tint and the odd one turned round
    let seed = 77; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pal = [0xffffff, 0xffd9d0, 0xd6e4ff, 0xfff0c8, 0xd8f0dc, 0xe8dcff, 0xffe0c4];
    const per = models.map(() => []);
    for (const c of slots) for (const off of [-3.02, 3.02]) per[Math.floor(R() * models.length)].push({ x: c.x + off, y: c.y, z: c.z, flip: R() < 0.5, tint: pal[Math.floor(R() * pal.length)] });
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
    models.forEach((parts, mi) => {
      const list = per[mi]; if (!list.length) return;
      for (const { g, mat } of parts) {
        const im = new THREE.InstancedMesh(g, mat, list.length);
        list.forEach((c, i) => { Q.setFromAxisAngle(Y, c.flip ? Math.PI : 0); M.compose(V.set(c.x, c.y, c.z), Q, S); im.setMatrixAt(i, M); im.setColorAt(i, col.set(c.tint).convertSRGBToLinear()); });
        im.castShadow = true; im.receiveShadow = true; scene.add(im);
      }
    });
    if (world.containerMesh) world.containerMesh.visible = false;
  });
};
})(window);
