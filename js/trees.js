// Drift Heist - tree geometry: layered jagged pines, clustered leafy canopies, forked trunks, wind sway
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

// merge non-indexed parts that carry position / normal / color
function merge(parts) {
  let n = 0; for (const g of parts) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3); let o = 0;
  for (const g of parts) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); col.set(g.attributes.color.array, o * 3); o += g.attributes.position.count; }
  const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); m.setAttribute('color', new THREE.BufferAttribute(col, 3)); m.computeBoundingSphere(); return m;
}

// conifer: 8 drooping tiers with ragged rims, lighter needle tips, dark shaded undersides
function pine() {
  const parts = [], TI = 8, dark = new THREE.Color(0.08, 0.17, 0.11), mid = new THREE.Color(0.14, 0.29, 0.16), tip = new THREE.Color(0.3, 0.46, 0.22), c = new THREE.Color();
  for (let i = 0; i < TI; i++) {
    const t = i / (TI - 1), r = lerp(3.4, 0.7, Math.pow(t, 0.9)), h = lerp(2.5, 1.6, t), y0 = -3.0 + t * 7.4;
    const g = new THREE.ConeGeometry(r, h, 13, 2, true).toNonIndexed(), p = g.attributes.position, cols = new Float32Array(p.count * 3);
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k), a = Math.atan2(z, x), rim = y < -h / 2 + 0.01, rad = Math.hypot(x, z);
      if (rad > 0.01) {   // ragged, drooping branch tips
        const j = 0.78 + 0.42 * hash(Math.round(a * 13 / 6.283) + i * 31), droop = rim ? 0.15 + 0.35 * hash(Math.round(a * 13 / 6.283) * 7 + i) : 0;
        p.setXYZ(k, x * j, y - droop, z * j);
      }
      const v = clamp((y + h / 2) / h, 0, 1);   // 0 at the rim (outer tips) -> 1 at the inner apex
      c.copy(tip).lerp(mid, v * 0.8).lerp(dark, rim ? 0 : v * 0.35); c.multiplyScalar(0.85 + 0.3 * t).convertSRGBToLinear();
      cols[k * 3] = c.r; cols[k * 3 + 1] = c.g; cols[k * 3 + 2] = c.b;
    }
    g.translate(0, y0 + h / 2, 0); g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.computeVertexNormals();
    // soften: blend face normals toward "outward + up" so the crown reads as foliage, not cones
    const nn = g.attributes.normal, q = g.attributes.position, v3 = new THREE.Vector3();
    for (let k = 0; k < nn.count; k++) { v3.set(q.getX(k), 0.9, q.getZ(k)).normalize(); nn.setXYZ(k, lerp(nn.getX(k), v3.x, 0.55), lerp(nn.getY(k), v3.y, 0.55), lerp(nn.getZ(k), v3.z, 0.55)); }
    parts.push(g);
  }
  return merge(parts);
}

// broadleaf canopy: lumpy cluster of jittered blobs, darker underneath and inside, lighter on top
function canopy() {
  const parts = [], C = [[0, 0.3, 0, 2.1], [1.5, 0.2, 0.6, 1.55], [-1.4, 0.15, -0.5, 1.6], [0.5, 1.45, -0.9, 1.45], [-0.6, 1.55, 0.8, 1.45], [1.0, 1.1, 1.3, 1.25], [-1.2, 1.0, 1.1, 1.2], [0.15, 2.4, 0.15, 1.25], [1.5, -0.4, -0.9, 1.1], [-1.5, -0.5, 0.5, 1.1]];
  const dark = new THREE.Color(0.1, 0.2, 0.06), lite = new THREE.Color(0.4, 0.56, 0.16), col = new THREE.Color();
  C.forEach(([cx, cy, cz, r], bi) => {
    const g = new THREE.IcosahedronGeometry(r, 1).toNonIndexed(), p = g.attributes.position, cols = new Float32Array(p.count * 3), hue = (hash(bi * 9.1) - 0.5) * 0.04;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), y = p.getY(k), z = p.getZ(k), n = 1 + 0.2 * (Math.sin(x * 4.1 + bi) * Math.cos(z * 3.7 - bi) + 0.6 * Math.sin(y * 5.3 + x * 2.1));
      const X = x * n + cx, Y = y * n * 0.88 + cy, Z = z * n + cz; p.setXYZ(k, X, Y, Z);
      const top = clamp((Y + 1.6) / 5.2, 0, 1), out = clamp(Math.hypot(X, Y - 0.6, Z) / 3.0, 0, 1);
      col.copy(dark).lerp(lite, clamp(top * 0.65 + out * 0.45, 0, 1)); col.offsetHSL(hue, 0, 0).convertSRGBToLinear();
      cols[k * 3] = col.r; cols[k * 3 + 1] = col.g; cols[k * 3 + 2] = col.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.computeVertexNormals();
    const nn = g.attributes.normal, v = new THREE.Vector3();
    for (let k = 0; k < nn.count; k++) { v.set(p.getX(k), p.getY(k) - 0.6, p.getZ(k)).normalize(); nn.setXYZ(k, lerp(nn.getX(k), v.x, 0.7), lerp(nn.getY(k), v.y, 0.7), lerp(nn.getZ(k), v.z, 0.7)); }
    parts.push(g);
  });
  return merge(parts);
}

// tapered trunk, optionally forking into limbs that reach up into the canopy
function trunk(rTop, rBot, h, limbs) {
  const parts = [], bark = new THREE.Color(1, 1, 1);
  const add = (g) => { g = g.toNonIndexed(); const cols = new Float32Array(g.attributes.position.count * 3); for (let k = 0; k < g.attributes.position.count; k++) { const s = 0.75 + 0.25 * clamp((g.attributes.position.getY(k) + h / 2) / h, 0, 1); cols[k * 3] = bark.r * s; cols[k * 3 + 1] = bark.g * s; cols[k * 3 + 2] = bark.b * s; } g.setAttribute('color', new THREE.BufferAttribute(cols, 3)); g.computeVertexNormals(); parts.push(g); };
  add(new THREE.CylinderGeometry(rTop, rBot, h, 7, 2));
  for (let i = 0; i < limbs; i++) {
    const a = i / limbs * Math.PI * 2 + 0.4, L = 2.2, g = new THREE.CylinderGeometry(rTop * 0.45, rTop * 0.8, L, 5);
    g.translate(0, L / 2, 0); g.rotateZ(0.6); g.rotateY(a); g.translate(0, h * 0.18, 0); add(g);
  }
  return merge(parts);
}

// shared wind uniforms: canopies sway from the base up, with a per-tree phase from its position
const wind = { value: 0 }, gust = { value: 1 };
const swayChunk = `#include <begin_vertex>
  #ifdef USE_INSTANCING
  vec3 tp = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
  #else
  vec3 tp = vec3(0.0);
  #endif
  float hgt = max(position.y + 3.2, 0.0);
  float sw = (sin(uWind * 1.1 + tp.x * 0.045 + tp.z * 0.06) * 0.6 + sin(uWind * 2.3 + tp.x * 0.13) * 0.25) * uGust;
  transformed.x += sw * hgt * hgt * 0.0045; transformed.z += sw * hgt * hgt * 0.0025;
  transformed += normal * sin(uWind * 6.0 + position.x * 3.0 + position.z * 2.0 + tp.x) * 0.025 * uGust;`;
function leafMat() {
  const m = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  m.onBeforeCompile = sh => { sh.uniforms.uWind = wind; sh.uniforms.uGust = gust; sh.vertexShader = 'uniform float uWind; uniform float uGust;\n' + sh.vertexShader.replace('#include <begin_vertex>', swayChunk); };
  return m;
}
const barkMat = hex => new THREE.MeshLambertMaterial({ color: hex, vertexColors: true });

DH.treeGeo = { pine, canopy, trunk, leafMat, barkMat, wind, gust };
})(window);
