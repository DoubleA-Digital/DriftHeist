// Drift Heist - wet-road reflections: on a rainy night every nearby light (street lamps, traffic headlights, your tail lights)
// smears a long glowing streak across the asphalt toward the camera, the way lights reflect on a real wet road.
// One instanced, additive quad per light; rebuilt a few times a second, so it costs almost nothing.
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
const MAX = 160;

DH.WetReflections = class {
  constructor(scene) {
    const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); g.translate(0, 0, 0.5);   // lies on the ground, runs from z=0 (the light) to z=1 (toward the camera)
    const m = new THREE.ShaderMaterial({
      uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
      vertexShader: 'attribute vec3 aCol; varying vec3 vC; varying vec2 vUv; void main(){ vC = aCol; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      // bright core under the light that thins and fades toward the viewer, soft at the sides, with a ripple shimmer
      fragmentShader: `uniform float uK; varying vec3 vC; varying vec2 vUv;
        void main(){ float along = vUv.y, x = abs(vUv.x - 0.5) * 2.0;   // uv.y is 1 at the light, 0 at the viewer end (plane rotated flat)
          float w = pow(1.0 - smoothstep(0.0, 0.35 + 0.65 * along, x), 1.5);
          float fade = pow(along, 1.2) * (1.0 - smoothstep(0.96, 1.0, vUv.y));   // (reversed smoothstep edges are undefined in GLSL: black dotted seams on some GPUs)
          float ripple = 0.93 + 0.07 * sin(vUv.y * 37.0 + 1.3);
          gl_FragColor = vec4(pow(max(vC * w * fade * ripple * uK * 1.3, 0.0), vec3(2.2)) * 1.3, 1.0); }`
    });
    const im = this.mesh = new THREE.InstancedMesh(g, m, MAX);
    this.col = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3); g.setAttribute('aCol', this.col);
    im.frustumCulled = false; im.renderOrder = 2; im.count = 0; scene.add(im);
    this.t = 0; this.M = new THREE.Matrix4(); this.R = new THREE.Matrix4(); this.S = new THREE.Matrix4(); this.list = [];
  }
  update(dt, G) {
    const k = G.world && G.env ? Math.min(1, G.env.wet * 1.4) * Math.min(1, (G.night || 0) * 1.3) : 0;
    this.mesh.material.uniforms.uK.value = k; this.mesh.visible = k > 0.03;
    if (!this.mesh.visible) return;
    // rebuilt every frame: at 20 Hz the streaks jumped as the camera moved, which read as flashing specks
    const cam = G.camera.position, W = G.world, L = this.list; L.length = 0;
    const add = (x, z, y, r, gC, b, len, wid) => { const dx = cam.x - x, dz = cam.z - z, d2 = dx * dx + dz * dz; if (d2 < 9 || d2 > 140 * 140) return; L.push({ x, z, y, r, g: gC, b, len, wid, d2, dx, dz }); };
    // street lamps: the head hangs over the road
    for (const l of W.lampPos || []) { const hx = l.x - l.nx * l.side * 0.7, hz = l.z - l.nz * l.side * 0.7; if (Math.abs(hx - cam.x) > 140 || Math.abs(hz - cam.z) > 140) continue; add(hx, hz, W.groundAt(hx, hz), 1, 0.72, 0.42, 22, 2.2); }
    // traffic tail lights (soft red) and the player's own (headlight streaks were bright white blobs that popped as cars moved)
    if (G.traffic) for (const c of G.traffic.cars) add(c.x - Math.sin(c.yaw) * c.dims.len * 0.5, c.z - Math.cos(c.yaw) * c.dims.len * 0.5, c.y || W.groundAt(c.x, c.z), 0.45, 0.03, 0.04, 6, 1.2);
    const P = G.player && G.player.phys;
    if (P) add(P.x - Math.sin(P.yaw) * P.dims.len * 0.5, P.z - Math.cos(P.yaw) * P.dims.len * 0.5, P.y, 0.55, 0.04, 0.05, 7, 1.6);
    L.sort((a, b) => a.d2 - b.d2);
    const n = Math.min(MAX, L.length), col = this.col.array;
    for (let i = 0; i < n; i++) {
      const s = L[i], d = Math.sqrt(s.d2), len = Math.min(d * 0.7, 70) * (0.6 + 0.4 * k);   // a real reflection stretches most of the way to the viewer
      this.R.makeRotationY(Math.atan2(s.dx, s.dz)); this.S.makeScale(s.wid, 1, len);
      this.M.makeTranslation(s.x, s.y + 0.1, s.z).multiply(this.R).multiply(this.S); this.mesh.setMatrixAt(i, this.M);
      const fall = Math.min(1, (140 - d) / 40) * Math.min(1, (d - 3) / 6);   // fade in/out at both ends of the range: no popping col[i * 3] = s.r * fall; col[i * 3 + 1] = s.g * fall; col[i * 3 + 2] = s.b * fall;
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; this.col.needsUpdate = true;
  }
};
})(window);
