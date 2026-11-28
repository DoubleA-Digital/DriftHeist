// Drift Heist - particles, skid marks, rain, post-process
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;

class Particles {
  constructor(scene, max, additive) {
    this.max = max; this.i = 0; this.grav = additive ? -9 : 0.6; this.drag = additive ? 0.5 : 1.8;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max); this.col = new Float32Array(max * 3); this.a0 = new Float32Array(max);
    this.aSize = new Float32Array(max); this.aCol = new Float32Array(max * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.aSize, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('pcol', new THREE.BufferAttribute(this.aCol, 4).setUsage(THREE.DynamicDrawUsage));
    this.uniforms = { uScale: { value: 500 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: 'attribute float size; attribute vec4 pcol; varying vec4 vC; uniform float uScale; void main(){ vC=pcol; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=clamp(size*uScale/max(-mv.z,0.5),0.0,160.0); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'varying vec4 vC; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; gl_FragColor=vec4(pow(vC.rgb,vec3(2.2)), smoothstep(0.5,0.05,d)*vC.a); }'
    });
    this.mesh = new THREE.Points(g, m); this.mesh.frustumCulled = false; scene.add(this.mesh); this.g = g;
    for (let k = 0; k < max; k++) { this.pos[k * 3 + 1] = -999; }
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a) {
    const k = this.i; this.i = (this.i + 1) % this.max;
    this.pos[k * 3] = x; this.pos[k * 3 + 1] = y; this.pos[k * 3 + 2] = z;
    this.vel[k * 3] = vx; this.vel[k * 3 + 1] = vy; this.vel[k * 3 + 2] = vz;
    this.life[k] = life; this.maxLife[k] = life; this.s0[k] = s0; this.s1[k] = s1;
    this.col[k * 3] = r; this.col[k * 3 + 1] = g; this.col[k * 3 + 2] = b; this.a0[k] = a;
  }
  update(dt, fovScale) {
    this.uniforms.uScale.value = fovScale;
    const dr = Math.exp(-this.drag * dt);
    for (let k = 0; k < this.max; k++) {
      if (this.life[k] <= 0) { this.aCol[k * 4 + 3] = 0; this.aSize[k] = 0; continue; }
      this.life[k] -= dt;
      const t = 1 - this.life[k] / this.maxLife[k], k3 = k * 3;
      this.vel[k3 + 1] += this.grav * dt;
      this.vel[k3] *= dr; this.vel[k3 + 2] *= dr; if (this.grav > 0) this.vel[k3 + 1] *= dr;
      this.pos[k3] += this.vel[k3] * dt; this.pos[k3 + 1] += this.vel[k3 + 1] * dt; this.pos[k3 + 2] += this.vel[k3 + 2] * dt;
      this.aSize[k] = this.s0[k] + (this.s1[k] - this.s0[k]) * t;
      this.aCol[k * 4] = this.col[k3]; this.aCol[k * 4 + 1] = this.col[k3 + 1]; this.aCol[k * 4 + 2] = this.col[k3 + 2];
      this.aCol[k * 4 + 3] = this.a0[k] * (1 - t) * Math.min(1, t * 8);
    }
    this.g.attributes.position.needsUpdate = true; this.g.attributes.size.needsUpdate = true; this.g.attributes.pcol.needsUpdate = true;
  }
}

class Skids {
  constructor(scene, n) {
    this.n = n; this.slot = 0; this.last = {};
    this.pos = new Float32Array(n * 12); this.alpha = new Float32Array(n * 4);
    const idx = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) { const v = i * 4; idx.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * 6); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA=alpha; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(0.0006,0.0006,0.0008,vA); }'
    });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; scene.add(this.mesh); this.g = g; this.dirty = false;
  }
  // key: wheel id; draws from last point to this one
  add(key, x, y, z, dx, dz, w, a) {
    const L = this.last[key];
    if (L && L.ok) {
      const gap = Math.hypot(x - L.x, z - L.z);
      if (gap < 4 && gap > 0.05) {
        const s = this.slot; this.slot = (this.slot + 1) % this.n;
        const px = -dz * w, pz = dx * w, o = s * 12;
        this.pos.set([L.x + L.px, L.y + 0.04, L.z + L.pz, L.x - L.px, L.y + 0.04, L.z - L.pz, x + px, y + 0.04, z + pz, x - px, y + 0.04, z - pz], o);
        const al = Math.min(0.8, a); this.alpha[s * 4] = this.alpha[s * 4 + 1] = L.a; this.alpha[s * 4 + 2] = this.alpha[s * 4 + 3] = al; this.dirty = true;
      }
    }
    this.last[key] = { ok: true, x, y, z, px: -dz * w, pz: dx * w, a };
  }
  lift(key) { if (this.last[key]) this.last[key].ok = false; }
  flush() { if (this.dirty) { this.g.attributes.position.needsUpdate = true; this.g.attributes.alpha.needsUpdate = true; this.dirty = false; } }
  clear() { this.pos.fill(0); this.alpha.fill(0); this.dirty = true; this.last = {}; }
}

class Rain {
  constructor(scene) {
    const N = 2600, W = 70, H = 40;
    const pos = new Float32Array(N * 2 * 3), end = new Float32Array(N * 2), rnd = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) {
      const x = Math.random() * W, y = Math.random() * H, z = Math.random() * W, r = Math.random();
      for (let k = 0; k < 2; k++) { pos.set([x, y, z], (i * 2 + k) * 3); end[i * 2 + k] = k; rnd[i * 2 + k] = r; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('endf', new THREE.BufferAttribute(end, 1)); g.setAttribute('rnd', new THREE.BufferAttribute(rnd, 1));
    this.u = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uRain: { value: 0 }, uWind: { value: new THREE.Vector3() }, uCol: { value: new THREE.Color(0xaabbd0) } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false,
      vertexShader: `attribute float endf; attribute float rnd; uniform float uTime; uniform vec3 uCam; uniform float uRain; uniform vec3 uWind; varying float vA;
        void main(){ vec3 p=position; float W=${W}.0, H=${H}.0;
          p.y = mod(p.y - uTime*(28.0+rnd*8.0), H);
          p.x = mod(p.x + uTime*uWind.x*0.2 - uCam.x, W) - W*0.5 + uCam.x; p.z = mod(p.z + uTime*uWind.z*0.2 - uCam.z, W) - W*0.5 + uCam.z;
          p.y += uCam.y - 8.0;
          vec3 dir = normalize(vec3(uWind.x*0.15, -1.0, uWind.z*0.15)) ; p -= dir*endf*(0.7+rnd*0.5)*(1.0+length(uWind)*0.03);
          vA = (rnd < uRain ? 1.0 : 0.0) * (endf < 0.5 ? 0.55 : 0.0) * uRain;
          gl_Position = projectionMatrix*viewMatrix*vec4(p,1.0); }`,
      fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ if(vA<0.01) discard; gl_FragColor=vec4(pow(uCol,vec3(2.2)),vA); }'
    });
    this.mesh = new THREE.LineSegments(g, m); this.mesh.frustumCulled = false; this.mesh.visible = false; scene.add(this.mesh);
  }
  update(t, cam, level, wind, col) {
    this.mesh.visible = level > 0.02; if (!this.mesh.visible) return;
    this.u.uTime.value = t; this.u.uCam.value.copy(cam.position); this.u.uRain.value = level; this.u.uWind.value.copy(wind); if (col) this.u.uCol.value.copy(col);
  }
}

// camera-facing light ribbons (tail-light trails); one strip per emitter, newest point first
class Trails {
  constructor(scene, count, n, col) {
    this.c = count; this.n = n; this.hist = []; for (let k = 0; k < count; k++) this.hist.push({ pts: [], });
    const V = count * n * 2; this.pos = new Float32Array(V * 3); this.al = new Float32Array(V);
    const idx = []; for (let k = 0; k < count; k++) for (let i = 0; i < n - 1; i++) { const b = (k * n + i) * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('alpha', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    this.u = { uCol: { value: new THREE.Vector3(col[0], col[1], col[2]) } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA=alpha; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 uCol; varying float vA; void main(){ gl_FragColor=vec4(uCol*vA,1.0); }' }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; scene.add(this.mesh); this.g = g;
  }
  // a: 0..1 strength for the newest point
  push(k, x, y, z, a) {
    const h = this.hist[k].pts, p = h[0];
    if (p && Math.hypot(x - p.x, z - p.z, y - p.y) < 0.35) { p.x = x; p.y = y; p.z = z; p.a = a; return; }
    if (p && Math.hypot(x - p.x, z - p.z) > 12) h.length = 0;
    h.unshift({ x, y, z, a }); if (h.length > this.n) h.pop();
  }
  update(dt, cam, w) {
    const f = Math.exp(-dt * 2.2);
    for (let k = 0; k < this.c; k++) {
      const h = this.hist[k].pts;
      for (let i = 0; i < this.n; i++) {
        const o = (k * this.n + i) * 2;
        if (i >= h.length) { this.al[o] = this.al[o + 1] = 0; this.pos.fill(0, o * 3, o * 3 + 6); continue; }
        const p = h[i]; if (i > 0) p.a *= f;
        const q = h[Math.min(h.length - 1, i + 1)], r = h[Math.max(0, i - 1)];
        let dx = r.x - q.x, dy = r.y - q.y, dz = r.z - q.z; const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
        const vx = cam.position.x - p.x, vy = cam.position.y - p.y, vz = cam.position.z - p.z;
        let sx = dy * vz - dz * vy, sy = dz * vx - dx * vz, sz = dx * vy - dy * vx; const sl = Math.hypot(sx, sy, sz) || 1; const ww = w * (1 - i / this.n * 0.6) / sl; sx *= ww; sy *= ww; sz *= ww;
        this.pos[o * 3] = p.x + sx; this.pos[o * 3 + 1] = p.y + sy; this.pos[o * 3 + 2] = p.z + sz;
        this.pos[o * 3 + 3] = p.x - sx; this.pos[o * 3 + 4] = p.y - sy; this.pos[o * 3 + 5] = p.z - sz;
        this.al[o] = this.al[o + 1] = p.a * Math.pow(1 - i / this.n, 1.6);
      }
    }
    this.g.attributes.position.needsUpdate = true; this.g.attributes.alpha.needsUpdate = true;
  }
  clear() { for (const h of this.hist) h.pts.length = 0; }
}

// night-sky fireworks: rockets climb with a spark trail, then burst into a coloured shell
const FW_COLS = [[1, 0.25, 0.6], [0.2, 0.9, 1], [1, 0.85, 0.25], [0.5, 1, 0.5], [0.75, 0.45, 1], [1, 1, 1], [1, 0.45, 0.2]];
class Fireworks {
  constructor(scene) { this.p = new Particles(scene, 2400, true); this.p.grav = -3.2; this.p.drag = 1.1; this.rockets = []; this.t = 2; }
  launch(x, y, z) { this.rockets.push({ x, y, z, vx: (Math.random() - 0.5) * 4, vy: 34 + Math.random() * 10, vz: (Math.random() - 0.5) * 4, t: 1.1 + Math.random() * 0.5, c: FW_COLS[Math.random() * FW_COLS.length | 0] }); }
  burst(r) {
    const n = 110, c = r.c, c2 = Math.random() < 0.4 ? FW_COLS[Math.random() * FW_COLS.length | 0] : c, sp = 15 + Math.random() * 8, ring = Math.random() < 0.25;
    for (let i = 0; i < n; i++) {
      let dx, dy, dz; if (ring) { const a = i / n * 6.283; dx = Math.cos(a); dy = 0.15 * (Math.random() - 0.5); dz = Math.sin(a); } else { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, s = Math.sqrt(1 - u * u); dx = s * Math.cos(a); dy = u; dz = s * Math.sin(a); }
      const k = sp * (0.85 + Math.random() * 0.3), cc = i % 2 ? c : c2;
      this.p.emit(r.x, r.y, r.z, dx * k, dy * k, dz * k, 1.6 + Math.random() * 0.9, 2.4, 0.4, cc[0] * 1.8, cc[1] * 1.8, cc[2] * 1.8, 1);
    }
    this.p.emit(r.x, r.y, r.z, 0, 0, 0, 0.25, 26, 8, c[0] * 2.4, c[1] * 2.4, c[2] * 2.4, 1);
    if (this.onBurst) this.onBurst(r);
  }
  // spots: [[x,z,groundY]], active: launch new shells
  update(dt, fs, spots, active) {
    this.t -= dt;
    if (active && this.t <= 0 && spots.length) { const s = spots[Math.random() * spots.length | 0], k = 1 + (Math.random() < 0.35 ? 2 : 0); for (let i = 0; i < k; i++) this.launch(s[0] + (Math.random() - 0.5) * 60, s[2], s[1] + (Math.random() - 0.5) * 60); this.t = 1.2 + Math.random() * 3.5; }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i]; r.t -= dt; r.vy -= 9 * dt; r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;
      this.p.emit(r.x, r.y, r.z, (Math.random() - 0.5), -2, (Math.random() - 0.5), 0.5, 0.9, 0.1, 2, 1.4, 0.8, 0.8);
      if (r.t <= 0) { this.burst(r); this.rockets.splice(i, 1); }
    }
    this.p.update(dt, fs);
  }
}

// post: HDR scene -> bloom -> ACES filmic -> sRGB, plus speed blur / chroma / vignette
class Post {
  constructor(renderer) {
    this.r = renderer; const sz = renderer.getSize(new THREE.Vector2());
    const RT = THREE.WebGLMultisampleRenderTarget || THREE.WebGLRenderTarget;
    const opt = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.HalfFloatType, depthBuffer: true };
    this.rt = new RT(sz.x, sz.y, opt); if (this.rt.samples !== undefined) this.rt.samples = 4;
    const bo = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.HalfFloatType, depthBuffer: false };
    this.ba = new THREE.WebGLRenderTarget(256, 256, bo); this.bb = new THREE.WebGLRenderTarget(256, 256, bo);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene();
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const vs = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }';
    this.mBright = new THREE.ShaderMaterial({ uniforms: { tex: { value: this.rt.texture }, thr: { value: 0.85 } }, vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: 'uniform sampler2D tex; uniform float thr; varying vec2 vUv; void main(){ vec3 c=texture2D(tex,vUv).rgb; float l=max(c.r,max(c.g,c.b)); c*=smoothstep(thr,thr+0.9,l); gl_FragColor=vec4(min(c,vec3(6.0)),1.0); }' });
    this.mBlur = new THREE.ShaderMaterial({ uniforms: { tex: { value: null }, dir: { value: new THREE.Vector2() } }, vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: 'uniform sampler2D tex; uniform vec2 dir; varying vec2 vUv; void main(){ vec3 c=texture2D(tex,vUv).rgb*0.2270; c+=(texture2D(tex,vUv+dir*1.385).rgb+texture2D(tex,vUv-dir*1.385).rgb)*0.3162; c+=(texture2D(tex,vUv+dir*3.231).rgb+texture2D(tex,vUv-dir*3.231).rgb)*0.0703; gl_FragColor=vec4(c,1.0); }' });
    this.u = { tex: { value: this.rt.texture }, bloom: { value: this.ba.texture }, uBloom: { value: 0.35 }, uBlur: { value: 0 }, uVig: { value: 0.0 }, uChroma: { value: 0 }, uDesat: { value: 0 }, uExp: { value: 1.0 }, uTint: { value: new THREE.Vector3(1, 1, 1) }, uLines: { value: 0 }, uHurt: { value: 0 }, uTime: { value: 0 }, uGrain: { value: 0.018 } };
    this.mFinal = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: vs, depthTest: false, depthWrite: false,
      fragmentShader: `uniform sampler2D tex,bloom; uniform float uBloom,uBlur,uVig,uChroma,uDesat,uExp,uLines,uHurt,uTime,uGrain; uniform vec3 uTint; varying vec2 vUv;
        float hh(float n){ return fract(sin(n*127.1)*43758.5453); }
        vec3 aces(vec3 x){ const float a=2.51,b=0.03,c=2.43,d=0.59,e=0.14; return clamp((x*(a*x+b))/(x*(c*x+d)+e),0.0,1.0); }
        void main(){ vec2 c=vUv-0.5; float d=length(c); vec3 col;
          if(uBlur>0.01||uChroma>0.0005){ col=vec3(0.0); float k=uBlur*smoothstep(0.1,0.7,d), ch=uChroma*d;
            for(int i=0;i<8;i++){ float s=1.0-k*float(i)/8.0*0.35; col.r+=texture2D(tex,0.5+c*(s-ch)).r; col.g+=texture2D(tex,0.5+c*s).g; col.b+=texture2D(tex,0.5+c*(s+ch)).b; } col/=8.0; }
          else col=texture2D(tex,vUv).rgb;
          col+=texture2D(bloom,vUv).rgb*uBloom; col*=uExp; col=aces(col);
          float g=dot(col,vec3(0.299,0.587,0.114)); col=mix(col,vec3(g),uDesat)*uTint;
          col*=1.0-uVig*smoothstep(0.35,0.85,d);
          if(uLines>0.01){ float an=(atan(c.y,c.x)+3.14159)/6.28318*150.0, ai=floor(an), r=hh(ai), ph=fract(r*7.3+uTime*(1.2+r*1.6)), r0=0.22+ph*0.5;
            float s=step(0.78,r)*smoothstep(r0,r0+0.04,d)*(1.0-smoothstep(r0+0.04,r0+0.22+r*0.15,d))*(1.0-smoothstep(0.08,0.3,abs(fract(an)-0.5)*2.0));
            col+=vec3(0.85,0.95,1.0)*s*uLines*0.45*smoothstep(0.18,0.5,d); }
          col=mix(col,vec3(0.55,0.0,0.03),uHurt*smoothstep(0.25,0.85,d));
          col+=(hh(dot(vUv,vec2(91.7,47.3))*100.0+fract(uTime)*37.0)-0.5)*uGrain;
          col=pow(max(col,0.0),vec3(1.0/2.2)); gl_FragColor=vec4(col,1.0); }` });
  }
  resize(w, h) { this.rt.setSize(w, h); }
  pass(mat, target) { this.quad.material = mat; this.r.setRenderTarget(target); this.r.render(this.scene, this.cam); }
  render(scene, camera, blur, chroma, vig, desat, tint, exp, bloom) {
    this.r.setRenderTarget(this.rt); this.r.render(scene, camera);
    this.mBright.uniforms.tex.value = this.rt.texture; this.pass(this.mBright, this.ba);
    for (let i = 0; i < 2; i++) { this.mBlur.uniforms.tex.value = this.ba.texture; this.mBlur.uniforms.dir.value.set(1 / 256, 0); this.pass(this.mBlur, this.bb); this.mBlur.uniforms.tex.value = this.bb.texture; this.mBlur.uniforms.dir.value.set(0, 1 / 256); this.pass(this.mBlur, this.ba); }
    const u = this.u; u.uBlur.value = blur; u.uChroma.value = chroma; u.uVig.value = vig; u.uDesat.value = desat; u.uExp.value = exp || 1; u.uBloom.value = bloom == null ? 0.35 : bloom; u.uTint.value.set(tint ? tint[0] : 1, tint ? tint[1] : 1, tint ? tint[2] : 1);
    this.pass(this.mFinal, null);
  }
}

DH.Particles = Particles; DH.Trails = Trails; DH.Fireworks = Fireworks; DH.Skids = Skids; DH.Rain = Rain; DH.Post = Post;
})(window);
