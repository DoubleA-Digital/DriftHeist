// Drift Heist - shared ramp helpers + the empty test lot
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
DH.sstep = sstep;

// ramp def: {x,z,yaw,len,wid,h}; low end at -len/2 along heading, tall end at +len/2
DH.rampHeight = function (r, x, z) {
  const dx = x - r.x, dz = z - r.z, s = Math.sin(r.yaw), c = Math.cos(r.yaw);
  const u = dx * s + dz * c + r.len / 2, v = dx * c - dz * s;
  if (u < 0 || u > r.len || Math.abs(v) > r.wid / 2) return 0;
  const t = u / r.len;
  return r.h * (t < 0.12 ? t * t / 0.12 * 0.5 + 0 : t - 0.06) * (r.curve ? (0.5 + 0.5 * t) : 1) * 1.0;
};
DH.rampRadius = r => Math.hypot(r.len, r.wid) * 0.5 + 1;
DH.rampMesh = function (r, color, stripe) {
  const n = 10, hw = r.wid / 2, pos = [], idx = [], col = [];
  const c1 = new THREE.Color(color), c2 = new THREE.Color(stripe || '#ffd23a');
  const H = u => DH.rampHeight({ x: 0, z: 0, yaw: 0, len: r.len, wid: r.wid, h: r.h, curve: r.curve }, 0, u - r.len / 2);
  for (let i = 0; i <= n; i++) {
    const u = i / n * r.len, h = H(u), z = u - r.len / 2, cc = (i % 2) ? c1 : c2;
    pos.push(-hw, 0, z, hw, 0, z, -hw, h, z, hw, h, z); for (let k = 0; k < 4; k++) col.push(cc.r, cc.g, cc.b);
  }
  for (let i = 0; i < n; i++) {
    const a = i * 4, b = a + 4;
    idx.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);           // top
    idx.push(a + 0, b + 0, a + 2, a + 2, b + 0, b + 2);           // left side
    idx.push(a + 1, a + 3, b + 1, a + 3, b + 3, b + 1);           // right side
  }
  const e = n * 4; idx.push(e + 0, e + 2, e + 1, e + 1, e + 2, e + 3);   // back face
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }));
  m.position.set(r.x, 0, r.z); m.rotation.y = r.yaw; m.castShadow = m.receiveShadow = true; return m;
};

function gridTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#33353d'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1800; i++) { const v = 45 + Math.random() * 20; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 3; g.strokeRect(1, 1, 254, 254);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

DH.makeLot = function (scene) {
  const grp = new THREE.Group(); scene.add(grp);
  const SIZE = 420;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE * 2, SIZE * 2), new THREE.MeshStandardMaterial({ map: gridTexture(), roughness: 0.85 }));
  ground.material.map.repeat.set(SIZE * 2 / 20, SIZE * 2 / 20); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; grp.add(ground);
  const patches = { dirt: { x: -110, z: 70, r: 55 }, grass: { x: 120, z: 95, r: 45 }, wet: { x: 0, z: -130, r: 60 } };
  const disc = (p, col, y) => { const m = new THREE.Mesh(new THREE.CircleGeometry(p.r, 40), new THREE.MeshStandardMaterial({ color: col, roughness: 0.95 })); m.rotation.x = -Math.PI / 2; m.position.set(p.x, y, p.z); m.receiveShadow = true; grp.add(m); return m; };
  disc(patches.dirt, 0x7a5a3a, 0.02); disc(patches.grass, 0x3f7a3a, 0.02);
  const wetM = disc(patches.wet, 0x1c2230, 0.02); wetM.material.roughness = 0.12; wetM.material.metalness = 0.5;
  // donut ring + labels
  const ring = new THREE.Mesh(new THREE.RingGeometry(14, 14.5, 48), new THREE.MeshBasicMaterial({ color: 0xff2d95, side: THREE.DoubleSide })); ring.rotation.x = -Math.PI / 2; ring.position.set(0, 0.04, 40); grp.add(ring);
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(5, 5.3, 32), new THREE.MeshBasicMaterial({ color: 0x00e5ff, side: THREE.DoubleSide })); ring2.rotation.x = -Math.PI / 2; ring2.position.set(0, 0.04, 40); grp.add(ring2);
  // slalom cones
  const cones = new THREE.InstancedMesh(new THREE.ConeGeometry(0.4, 0.9, 8), new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.6 }), 24);
  const colliders = [], dm = new THREE.Object3D();
  for (let i = 0; i < 12; i++) { dm.position.set(-60 + i * 12, 0.45, -40 + (i % 2 ? 6 : -6) - 80); dm.updateMatrix(); cones.setMatrixAt(i, dm.matrix); }
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; dm.position.set(Math.cos(a) * 22 + 0, 0.45, Math.sin(a) * 22 + 40 + 0); dm.updateMatrix(); cones.setMatrixAt(12 + i, dm.matrix); }
  grp.add(cones);
  // ramps
  const ramps = [
    { x: 0, z: 150, yaw: Math.PI, len: 16, wid: 9, h: 2.6 }, { x: 70, z: 190, yaw: Math.PI, len: 22, wid: 10, h: 5.2 },
    { x: -70, z: 170, yaw: Math.PI, len: 12, wid: 9, h: 1.4 }, { x: 70, z: 120, yaw: 0, len: 22, wid: 12, h: 3.2 }
  ];
  for (const r of ramps) grp.add(DH.rampMesh(r, '#3a3f55', '#ff2d95'));
  // bumps strip
  const bumps = { x0: 40, x1: 100, z0: -20, z1: 0 };
  const bm = new THREE.Mesh(new THREE.PlaneGeometry(60, 20, 60, 20), new THREE.MeshStandardMaterial({ color: 0x4b4f5a, roughness: 0.9, flatShading: true }));
  bm.rotation.x = -Math.PI / 2; bm.position.set(70, 0, -10);
  const bp = bm.geometry.attributes.position; // plane local x,y -> world x,-z ; height stored in z
  const bumpH = (x, z) => (x > bumps.x0 && x < bumps.x1 && z > bumps.z0 && z < bumps.z1) ? 0.16 * (0.5 - 0.5 * Math.cos((x - bumps.x0) * 1.3)) * Math.min(1, Math.min(x - bumps.x0, bumps.x1 - x, 3) / 3) : 0;
  for (let i = 0; i < bp.count; i++) bp.setZ(i, bumpH(70 + bp.getX(i), -10 - bp.getY(i)) + 0.01);
  bm.geometry.computeVertexNormals(); bm.receiveShadow = true; grp.add(bm);
  // barrier walls
  const wmat = new THREE.MeshStandardMaterial({ color: 0x8b8f99, roughness: 0.9 });
  const wallDefs = [[0, -SIZE, SIZE * 2, 3], [0, SIZE, SIZE * 2, 3], [-SIZE, 0, 3, SIZE * 2], [SIZE, 0, 3, SIZE * 2]];
  for (const [x, z, w, d] of wallDefs) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.2, d), wmat); m.position.set(x, 1.1, z); m.castShadow = m.receiveShadow = true; grp.add(m);
    colliders.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, kind: 'wall' });
  }
  // a few concrete blocks and tyre stack to smash
  for (const [x, z] of [[-30, 120], [-26, 124], [30, -100], [160, -40], [-160, -60]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(4, 2, 4), wmat); m.position.set(x, 1, z); m.castShadow = m.receiveShadow = true; grp.add(m);
    colliders.push({ x0: x - 2, x1: x + 2, z0: z - 2, z1: z + 2, kind: 'wall' });
  }
  // sign posts for the zones
  const mk = (txt, x, z, col) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(0, 0, 256, 64); g.fillStyle = col; g.font = 'bold 34px Orbitron, sans-serif'; g.textAlign = 'center'; g.fillText(txt, 128, 44);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c) })); s.scale.set(9, 2.25, 1); s.position.set(x, 5, z); grp.add(s);
  };
  mk('DIRT', patches.dirt.x, patches.dirt.z, '#e0a060'); mk('GRASS', patches.grass.x, patches.grass.z, '#80e070'); mk('WET', patches.wet.x, patches.wet.z, '#70b0ff');
  mk('DONUTS', 0, 40, '#ff2d95'); mk('JUMPS', 20, 150, '#ffd23a'); mk('BUMPS', 70, -10, '#aaaaaa'); mk('SLALOM', 0, -120, '#ff7a1a');

  const inP = p => (x, z) => (x - p.x) * (x - p.x) + (z - p.z) * (z - p.z) < p.r * p.r;
  const inDirt = inP(patches.dirt), inGrass = inP(patches.grass), inWet = inP(patches.wet);
  const w = {
    kind: 'lot', group: grp, spawn: { x: 0, z: -20, yaw: 0 }, bounds: SIZE,
    groundAt(x, z) {
      let h = bumpH(x, z);
      for (const r of ramps) { if ((x - r.x) * (x - r.x) + (z - r.z) * (z - r.z) < 700) h = Math.max(h, DH.rampHeight(r, x, z)); }
      return h;
    },
    surfaceAt(x, z) { return inDirt(x, z) ? 'dirt' : inGrass(x, z) ? 'grass' : 'asphalt'; },
    wetAt(x, z) { return inWet(x, z) ? 1 : 0; },
    statics(x, z, r, out) { for (const c of colliders) if (x + r > c.x0 && x - r < c.x1 && z + r > c.z0 && z - r < c.z1) out.push(c); },
    step() {}, update() {}, dispose() { scene.remove(grp); }
  };
  return w;
};
})(window);
