// Drift Heist - real low-poly people for the sidewalks ("Low Poly People Free Sample Pack" by Denys Almaral, Sketchfab).
// The pack's eight rigged characters are posed once (first frame of their idle), skinned on the CPU and cut by bone into
// body / left+right leg / left+right arm, each part centred on its hip or shoulder joint, so peds.js can swing the limbs
// into a walk with plain instanced meshes (no skeletons or mixers per pedestrian). Both colour palettes share one atlas.
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
DH.PEOPLE_CREDIT = '"Low Poly People Free Sample Pack" by Denys Almaral (Sketchfab)';
const FILE = 'assets/people/scene.gltf';

function partOf(name) {
  const side = /[ _]L[ _]/.test(name) ? 'L' : /[ _]R[ _]/.test(name) ? 'R' : '';   // the loader turns the spaces in bone names into _
  if (side && /Thigh|Calf|Foot|Toe/.test(name)) return 'leg' + side;
  if (side && /UpperArm|Forearm|Hand|Finger/.test(name)) return 'arm' + side;
  return 'body';
}

DH.loadPeople = function () {
  if (DH._people) return DH._people;
  return DH._people = new Promise((res, rej) => new THREE.GLTFLoader().load(FILE, gl => {
    const sc = gl.scene;
    // pose: first frame of the idle (the bind pose is a T-pose)
    if (gl.animations[0]) { const mx = new THREE.AnimationMixer(sc); mx.clipAction(gl.animations[0]).play(); mx.setTime(0.5); }
    sc.updateMatrixWorld(true);
    // atlas: the two 256 px palettes side by side
    const maps = []; sc.traverse(o => { if (o.isMesh && o.material.map && !maps.includes(o.material.map.image)) maps.push(o.material.map.image); });
    const cv = document.createElement('canvas'); cv.width = 256 * Math.max(1, maps.length); cv.height = 256; const cx = cv.getContext('2d');
    maps.forEach((im, i) => cx.drawImage(im, i * 256, 0, 256, 256));
    const tex = new THREE.CanvasTexture(cv); tex.encoding = THREE.sRGBEncoding; tex.flipY = false; tex.magFilter = THREE.NearestFilter;
    const mat = new THREE.MeshLambertMaterial({ map: tex });
    const rigs = sc.getObjectByName('RootNode').children.filter(c => /^rig_CharRoot/.test(c.name));
    const v = new THREE.Vector3(), types = [];
    for (const rig of rigs) {
      const tris = { body: [], legL: [], legR: [], armL: [], armR: [] };   // world-space [x,y,z,u,v] per corner
      let hipL = null, hipR = null, shL = null, shR = null;
      rig.traverse(o => {
        if (o.isBone) { const n = o.name, p = () => o.getWorldPosition(new THREE.Vector3());
          if (/[ _]L[ _]Thigh/.test(n) && !hipL) hipL = p(); if (/[ _]R[ _]Thigh/.test(n) && !hipR) hipR = p(); if (/[ _]L[ _]UpperArm/.test(n) && !shL) shL = p(); if (/[ _]R[ _]UpperArm/.test(n) && !shR) shR = p(); }
      });
      rig.traverse(o => {
        if (!o.isMesh) return;
        const g = o.geometry, P = g.attributes.position, U = g.attributes.uv, ix = g.index, n = ix ? ix.count : P.count;
        const uOff = Math.max(0, maps.indexOf(o.material.map && o.material.map.image)), uS = 1 / Math.max(1, maps.length);
        const SI = g.attributes.skinIndex, SW = g.attributes.skinWeight, bones = o.isSkinnedMesh ? o.skeleton.bones : null;
        // a rigid mesh hanging off a bone (the phone) belongs to whatever part that bone is in
        let rigidPart = 'body'; if (!o.isSkinnedMesh) for (let p = o.parent; p; p = p.parent) if (p.isBone) { rigidPart = partOf(p.name); break; }
        const vpart = i => { if (!bones) return rigidPart; let best = 0, bw = -1; const ws = [SW.getX(i), SW.getY(i), SW.getZ(i), SW.getW(i)], is = [SI.getX(i), SI.getY(i), SI.getZ(i), SI.getW(i)]; for (let k = 0; k < 4; k++) if (ws[k] > bw) { bw = ws[k]; best = is[k]; } return partOf(bones[best].name); };
        const pos = i => { v.fromBufferAttribute(P, i); if (o.isSkinnedMesh) o.boneTransform(i, v); return v.applyMatrix4(o.matrixWorld).toArray(); };
        for (let t = 0; t < n; t += 3) {
          const id = [0, 1, 2].map(k => ix ? ix.getX(t + k) : t + k), ps = id.map(vpart);
          const part = ps[0] === ps[1] || ps[0] === ps[2] ? ps[0] : ps[1] === ps[2] ? ps[1] : 'body';
          for (const i of id) { const p = pos(i); tris[part].push(p[0], p[1], p[2], (U ? U.getX(i) : 0) * uS + uOff * uS, U ? U.getY(i) : 0); }
        }
      });
      if (!hipL || !hipR || !tris.body.length) continue;
      // frame: centred between the hips, feet on y=0, facing +z (a character facing +z has its left hip at +x)
      let minY = Infinity, maxY = -Infinity; for (const k in tris) for (let i = 1; i < tris[k].length; i += 5) { minY = Math.min(minY, tris[k][i]); maxY = Math.max(maxY, tris[k][i]); }
      const c = hipL.clone().add(hipR).multiplyScalar(0.5), left = hipL.clone().sub(hipR); left.y = 0; left.normalize();
      const fwd = new THREE.Vector3().crossVectors(left, new THREE.Vector3(0, 1, 0)), ang = Math.atan2(fwd.x, fwd.z);
      types.push({ rig, tris, c, ang, minY, h: maxY - minY, hipL, hipR, shL: shL || hipL, shR: shR || hipR });
    }
    // one scale for everyone (keeps the boy smaller than the adults), set so the median adult is 1.75 m
    const hs = types.map(t => t.h).sort((a, b) => a - b), s = 1.75 / hs[Math.floor(hs.length / 2)];
    const rot = new THREE.Matrix4(), out = [];
    for (const t of types) {
      rot.makeRotationY(-t.ang);
      const loc = p => new THREE.Vector3(p[0] - t.c.x, p[1] - t.minY, p[2] - t.c.z).applyMatrix4(rot).multiplyScalar(s);
      const piv = { legL: loc(t.hipL.toArray()), legR: loc(t.hipR.toArray()), armL: loc(t.shL.toArray()), armR: loc(t.shR.toArray()), body: new THREE.Vector3() };
      const parts = {};
      for (const k in t.tris) {
        const a = t.tris[k], p = [], uv = [];
        for (let i = 0; i < a.length; i += 5) { const q = loc([a[i], a[i + 1], a[i + 2]]).sub(piv[k]); p.push(q.x, q.y, q.z); uv.push(a[i + 3], a[i + 4]); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
        parts[k] = g;
      }
      out.push({ parts, piv, h: t.h * s });
    }
    res({ types: out, mat });
  }, undefined, rej));
};
})(window);
