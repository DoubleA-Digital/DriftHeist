// Drift Heist - game core: renderer, sky, input, player, camera, HUD, loop
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE, A = DH.audio;
const clamp = DH.clamp, lerp = DH.lerp, wrapPi = DH.wrapPi, CARS = DH.CARS;
const $ = id => document.getElementById(id);
const STEP = 1 / 120;

// ---------------- save ----------------
const SAVE_KEY = 'driftheist.save.v1';
function newCarRec(id) { const s = CARS[id]; return { paint: s.colors[0], rim: s.rim, rimColor: s.rimColor || '#c9ced6', neon: null, up: { engine: 0, tires: 0, brakes: 0, susp: 0, nitro: 0 }, dmg: { f: 0, r: 0, l: 0, rt: 0 } }; }
function defaultSave() { return { v: 1, cash: 1500, car: 'bulldog', cars: { bulldog: newCarRec('bulldog') }, tokens: [], jumps: [], done: {}, stats: { drift: 0, jumps: 0, races: 0, escapes: 0 }, set: { vol: 0.8, mus: 0.5, shadow: true, blur: true, muted: false }, t: 19.3 }; }
function loadSave() { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && s.v === 1) { const d = defaultSave(); return Object.assign(d, s, { set: Object.assign(d.set, s.set || {}), stats: Object.assign(d.stats, s.stats || {}) }); } } catch (e) {} return defaultSave(); }
// GT-R default went from cyan to gloss black: move cars still on the old untouched default over once
function migrateSave(s) { const v = s && s.cars && s.cars.vireo; if (v && !(s.set && s.set.vireoBlack)) { if (v.paint === '#00d2ff') v.paint = '#0e0f12'; s.set = s.set || {}; s.set.vireoBlack = 1; } return s; }
function writeSave() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(G.save)); } catch (e) {} }

// ---------------- sky ----------------
class Sky {
  constructor(scene) {
    this.u = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, night: { value: 0 }, uTime: { value: 0 }, uCloud: { value: 0.3 } };
    const m = new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `uniform vec3 top,hor,sunDir,sunCol; uniform float night,uTime,uCloud; varying vec3 vD;
        float h3(vec3 p){ return fract(sin(dot(p,vec3(12.9898,78.233,37.719)))*43758.5453); }
        float h2(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
        float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
        float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<5;i++){ s+=a*n2(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return s; }
        void main(){ vec3 d=normalize(vD); float h=d.y;
          vec3 c=mix(hor,top,pow(clamp(h,0.0,1.0),0.55)); c=mix(c,hor*0.55,clamp(-h*4.0,0.0,1.0));
          float sd=max(dot(d,sunDir),0.0); c+=sunCol*(pow(sd,300.0)*3.0+pow(sd,10.0)*0.25);
          vec3 q=d*220.0, cl=floor(q); float st=h3(cl); vec3 off=vec3(h3(cl+3.1),h3(cl+5.7),h3(cl+9.2))*0.5+0.25; float sr=smoothstep(0.16,0.02,length(fract(q)-off)); c+=vec3(0.9,0.93,1.0)*step(0.993,st)*sr*night*smoothstep(0.05,0.4,h)*(0.5+0.8*h3(cl+1.0));
          float md=max(dot(d,-sunDir),0.0); c+=vec3(0.75,0.82,1.0)*smoothstep(0.9993,0.9997,md)*night*1.2;
          c+=vec3(0.55,0.12,0.42)*night*exp(-max(h,0.0)*14.0)*0.35;
          if(h>0.0){ vec2 uv=d.xz/(h+0.1)*0.9+vec2(uTime*0.004,uTime*0.0015); float f=fbm(uv), cl=smoothstep(0.62-uCloud*0.4,0.92-uCloud*0.2,f)*smoothstep(0.0,0.22,h);
            vec3 cc=mix(hor*1.15,vec3(1.0,0.97,0.95),0.45*(1.0-night))*(1.0-night*0.82)+sunCol*0.35*pow(sd,3.0)+vec3(0.22,0.07,0.26)*night*0.6;
            cc*=0.82+0.3*smoothstep(0.4,0.9,fbm(uv*1.7+3.0)); c=mix(c,cc,cl*0.88); }
          gl_FragColor=vec4(pow(c,vec3(2.2)),1.0); }`
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1500, 24, 14), m); this.mesh.renderOrder = -10; this.mesh.frustumCulled = false; scene.add(this.mesh);
  }
}

// distant mountain ranges: three ridgelines ringing the horizon, riding with the camera like the sky (always far, never reachable)
class Mountains {
  constructor(scene) {
    this.u = { hor: { value: new THREE.Color() }, day: { value: 1 }, night: { value: 0 }, fogMul: { value: 0.92 } };
    this.group = new THREE.Group(); this.group.renderOrder = -9; scene.add(this.group);
    let seed = 20261128; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    // 1D value noise around the ring (wraps), ridged for sharp peaks
    const noise = (n) => { const t = []; for (let i = 0; i < n; i++) t.push(rnd()); return x => { const i = Math.floor(x), f = x - i, a = t[((i % n) + n) % n], b = t[(((i + 1) % n) + n) % n], s = f * f * (3 - 2 * f); return a + (b - a) * s; }; };
    const LAYERS = [{ r: 820, lo: 14, hi: 110, peaks: 22, layer: 0 }, { r: 880, lo: 30, hi: 170, peaks: 16, layer: 0.5 }, { r: 940, lo: 45, hi: 250, peaks: 11, layer: 1 }];   // inside ~1 km: geometry past that never showed
    for (const L of LAYERS) {
      // silhouette = a row of distinct sharp-topped peaks (random height, width, lean) + ridged fractal detail that's strongest up high,
      // sampled finely enough (1440 steps) that crags and notches show instead of smooth humps
      const N = 1440, oct = [noise(24), noise(61), noise(157), noise(397)], P = [];
      for (let p = 0; p < L.peaks; p++) P.push({ x: (p + 0.15 + rnd() * 0.7) / L.peaks, h: 0.35 + 0.65 * Math.pow(rnd(), 0.8), w: (0.45 + rnd() * 0.9) / L.peaks, lean: (rnd() - 0.5) * 0.6 });
      const H = [];
      for (let i = 0; i <= N; i++) {
        const x = i / N; let base = 0;
        for (const q of P) { let d = x - q.x; d -= Math.round(d); d = d / q.w * (1 + q.lean * Math.sign(d)); base = Math.max(base, q.h * Math.pow(Math.max(0, 1 - Math.abs(d)), 1.6)); }
        let det = 0, amp = 0.5, tot = 0;
        for (let o = 0; o < 4; o++) { const r = 1 - Math.abs(oct[o](x * [24, 61, 157, 397][o]) * 2 - 1); det += amp * r * r; tot += amp; amp *= 0.5; }
        det /= tot;
        const v = Math.max(0, base * (0.82 + 0.3 * det) + 0.12 * det - 0.04);
        H.push(L.lo + (L.hi - L.lo) * Math.min(1.15, v));
      }
      const pos = [], k = [], sh = [], uu = [], idx = [];
      for (let i = 0; i <= N; i++) {
        const a = i / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), h = H[i], slope = (H[Math.min(N, i + 1)] - H[Math.max(0, i - 1)]) / (2 * L.r * Math.PI * 2 / N);
        pos.push(c * L.r, -180, s * L.r, c * L.r, h, s * L.r); k.push(0, 1); uu.push(i / N * L.r * 6.283, i / N * L.r * 6.283);
        // one side of every ridge faces the light, the other falls into shadow
        const shade = 0.72 + 0.5 * Math.max(-1, Math.min(1, slope * 1.6)); sh.push(shade, shade);
        if (i < N) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(k, 1)); g.setAttribute('sh', new THREE.Float32BufferAttribute(sh, 1)); g.setAttribute('uu', new THREE.Float32BufferAttribute(uu, 1)); g.setIndex(idx);
      const m = new THREE.ShaderMaterial({ uniforms: Object.assign({ layer: { value: L.layer }, hmax: { value: L.hi } }, this.u), side: THREE.DoubleSide, depthWrite: true,
        vertexShader: 'attribute float k; attribute float sh; attribute float uu; varying float vK; varying float vSh; varying float vY; varying float vU; void main(){ vK=k; vSh=sh; vY=position.y; vU=uu; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: `uniform vec3 hor; uniform float day, night, layer, hmax, fogMul; varying float vK; varying float vSh; varying float vY; varying float vU;
          float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
          void main(){ float t = clamp(vY / hmax, 0.0, 1.0);
            // gullies and rock bands: noise stretched down the slope, so faces read as rock rather than flat paint
            float gully = vn(vec2(vU * 0.08, vY * 0.03)) * 0.55 + vn(vec2(vU * 0.3, vY * 0.11)) * 0.3 + vn(vec2(vU * 1.1, vY * 0.4)) * 0.15;
            float sh = vSh * (0.78 + 0.44 * gully);
            vec3 rock = mix(vec3(0.17, 0.17, 0.23), vec3(0.04, 0.035, 0.08), night) * sh;
            vec3 c = mix(rock, hor, 0.1 + 0.32 * layer);                                    // farther ranges sink a little into the haze
            // snow line wanders with the gullies (snow fills gullies, rock ribs poke through)
            float snowN = vn(vec2(vU * 0.04, vY * 0.04)) * 0.8 + vn(vec2(vU * 0.12, vY * 0.1)) * 0.2;   // broad drifts, no pixel speckle
            float sl = 0.66 + 0.22 * (snowN - 0.5) - 0.06 * layer;
            float snow = smoothstep(sl - 0.03, sl + 0.07, t) * smoothstep(0.55, 0.8, vK) * (0.55 + 0.45 * layer) * (1.0 - night * 0.45);
            vec3 snowCol = mix(mix(vec3(1.0, 0.8, 0.74), vec3(0.62, 0.72, 1.0), night), hor, 0.22 + 0.2 * layer);   // pink alpenglow at dusk, cold moonlight at night
            c = mix(c, snowCol * (0.55 + 0.45 * vSh), snow);
            float rim = smoothstep(0.988, 1.0, vK) * (0.5 + 0.4 * layer);                  // thin sky-lit rim along each ridge line
            c += hor * rim * (0.45 + 0.35 * night);
            c = mix(hor * fogMul, c, smoothstep(-20.0, hmax * 0.4, vY));                        // base dissolves into the fog colour
            gl_FragColor = vec4(pow(c, vec3(2.2)), 1.0); }` });
      const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -9; this.group.add(mesh);
    }
  }
  follow(p) { this.group.position.set(p.x, 0, p.z); }
}

// ---------------- global game object ----------------
const G = DH.G = {
  save: migrateSave(loadSave()), mode: 'title', paused: false, time: 0, timeScale: 1, targetScale: 1, hour: 19.3, rain: 0, rainTarget: 0, auto: true,
  keys: {}, cars: [], world: null, tmpBoxes: [], shakeAmt: 0, camMode: 0, night: 0, lastSafe: { x: 0, z: 0, yaw: 0 },
  drift: { chain: 0, mult: 1, t: 0, grace: 0, best: 0, active: false, total: 0 },
  hudOn: false, stepCount: 0, fps: 60, fpsAcc: 0, fpsN: 0, quality: 1
};
G.$ = $;

// ---------------- renderer / scene ----------------
const canvas = $('gl');
const renderer = G.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75)); renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = G.scene = new THREE.Scene(); scene.fog = new THREE.Fog(0x201040, 60, 1000);
const camera = G.camera = new THREE.PerspectiveCamera(62, 1, 0.3, 2500); camera.position.set(0, 5, -10);
const sky = G.sky = new Sky(scene); const mountains = G.mountains = new Mountains(scene);
const hemi = G.hemi = new THREE.HemisphereLight(0x9fb8ff, 0x30203a, 0.6); scene.add(hemi);
const sun = G.sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
const sc = sun.shadow.camera; sc.left = -80; sc.right = 80; sc.top = 80; sc.bottom = -80; sc.near = 10; sc.far = 400; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.4;
scene.add(sun, sun.target);
const wetFx = G.wetFx = new DH.WetReflections(scene);
const smoke = G.smoke = new DH.Particles(scene, 1400, false), sparks = G.sparks = new DH.Particles(scene, 500, true), skids = G.skids = new DH.Skids(scene, 5000);
const rainFx = G.rainFx = new DH.Rain(scene);
const trails = G.trails = new DH.Trails(scene, 2, 30, [1.5, 0.06, 0.1]), fireworks = G.fireworks = new DH.Fireworks(scene);
fireworks.onBurst = r => { const d = Math.hypot(r.x - camera.position.x, r.z - camera.position.z); if (d < 900) A.burst('lowpass', 140, 0.9, 0.3 * (1 - d / 900), 0.6); };
const post = G.post = new DH.Post(renderer);
const head = G.head = [new THREE.SpotLight(0xfff4d6, 0, 70, 0.5, 0.5, 1.4), new THREE.SpotLight(0xfff4d6, 0, 70, 0.5, 0.5, 1.4)]; head.forEach(h => { scene.add(h, h.target); });

function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); post.resize(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
}
addEventListener('resize', resize); resize();

// ---------------- environment reflections ----------------
const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene();
const envGeo = new THREE.SphereGeometry(1500, 24, 14), envCol = new Float32Array(envGeo.attributes.position.count * 3); envGeo.setAttribute('color', new THREE.BufferAttribute(envCol, 3));
envScene.add(new THREE.Mesh(envGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false })));
const envSun = new THREE.Mesh(new THREE.SphereGeometry(70, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false })); envScene.add(envSun);
let envRT = null, envT = 0;
G.updateEnv = function () {
  const p = envGeo.attributes.position, hor = sky.u.hor.value, top = sky.u.top.value, L = v => Math.pow(v, 2.2);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 1500, k = Math.pow(Math.max(y, 0), 0.55), f = y < 0 ? Math.min(1, -y * 3) : 0, s = 1 - f * 0.55;
    envCol[i * 3] = L((hor.r + (top.r - hor.r) * k) * s); envCol[i * 3 + 1] = L((hor.g + (top.g - hor.g) * k) * s); envCol[i * 3 + 2] = L((hor.b + (top.b - hor.b) * k) * s);
  }
  envGeo.attributes.color.needsUpdate = true;
  const sd = sky.u.sunDir.value, sc = sky.u.sunCol.value, night = sky.u.night.value; envSun.position.copy(sd).multiplyScalar(1400);
  const day = sc.r > 0.01 ? 1 : 0; envSun.material.color.setRGB(day ? 6 * sc.r : 0.6 * night, day ? 5 * sc.g : 0.7 * night, day ? 4 * sc.b : 0.9 * night);
  const n = pmrem.fromScene(envScene, 0, 10, 3000); if (envRT) envRT.dispose(); envRT = n; scene.environment = n.texture;
};

// ---------------- time of day ----------------
const SC = (a, b, x) => DH.sstep(a, b, x);
const _c1 = new THREE.Color(), _c2 = new THREE.Color();
G.applyTime = function () {
  const h = G.hour, sa = Math.sin((h - 6) / 24 * Math.PI * 2), ca = Math.cos((h - 6) / 24 * Math.PI * 2);
  const day = SC(-0.08, 0.32, sa), dusk = Math.exp(-Math.pow(sa / 0.24, 2)) * (sa > -0.35 ? 1 : 0), night = 1 - day, rain = G.rain;
  G.night = clamp(1 - SC(-0.15, 0.12, sa), 0, 1);
  const hor = _c1.setRGB(0.20, 0.07, 0.34).lerp(_c2.setRGB(0.62, 0.78, 0.93), day);
  hor.lerp(_c2.setRGB(1.0, 0.36, 0.40), dusk * 0.8);
  const top = new THREE.Color(0.02, 0.02, 0.10).lerp(_c2.setRGB(0.20, 0.45, 0.88), day).lerp(_c2.setRGB(0.28, 0.14, 0.5), dusk * 0.7);
  const gray = _c2.setRGB(0.36, 0.38, 0.46).multiplyScalar(0.35 + 0.65 * day);
  hor.lerp(gray, rain * 0.75); top.lerp(gray, rain * 0.85);
  sky.u.hor.value.copy(hor); sky.u.top.value.copy(top); sky.u.night.value = G.night * (1 - rain * 0.9);
  mountains.u.hor.value.copy(hor); mountains.u.day.value = day; mountains.u.night.value = G.night;
  const sd = new THREE.Vector3(ca * 0.8, sa, 0.45).normalize(); sky.u.sunDir.value.copy(sd);
  sky.u.sunCol.value.setRGB(1, 0.7 - 0.2 * dusk, 0.45).multiplyScalar(day > 0.02 ? 1 - rain : 0);
  const moon = sa < -0.04;
  sun.position.copy(G.focus ? G.focus : new THREE.Vector3()).addScaledVector(moon ? sd.clone().negate() : sd, 160); sun.target.position.copy(G.focus || new THREE.Vector3());
  if (moon) { sun.color.setRGB(0.5, 0.6, 1.0); sun.intensity = 0.38 * G.night; } else { sun.color.setRGB(1, 0.96 - 0.3 * dusk, 0.88 - 0.4 * dusk); sun.intensity = (0.1 + 0.95 * day) * (1 - 0.55 * rain); }
  hemi.color.copy(top).lerp(_c2.setRGB(0.6, 0.7, 1), 0.4); hemi.groundColor.setRGB(0.18, 0.14, 0.22); hemi.intensity = 0.26 + 0.14 * day + 0.08 * dusk;
  const fogMul = 0.92 - 0.5 * G.night; scene.fog.color.copy(hor).multiplyScalar(fogMul); mountains.u.fogMul.value = fogMul;   // night haze is darker than the horizon glow, so far buildings read as silhouettes scene.fog.near = 50 - rain * 25; scene.fog.far = (G.night > 0.5 ? 750 : 1100) * (1 - 0.5 * rain);
  sun.castShadow = G.save.set.shadow && sun.intensity > 0.25 && !G.noShadow;
  const hl = G.night > 0.35 || rain > 0.5; G.headlightsOn = hl;
};

// ---------------- UI helpers ----------------
G.msg = function (txt, col, big) {
  const d = document.createElement('div'); d.textContent = txt; if (col) d.style.setProperty('--c', col); if (big) d.classList.add('big');
  const m = $('msgs'); m.appendChild(d); while (m.children.length > 4) m.removeChild(m.firstChild); setTimeout(() => d.remove(), 1850);
};
let toastT = 0;
G.toast = function (txt, ms) { const t = $('toast'); t.textContent = txt; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms || 2200); };
const restartAnim = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };
G.restartAnim = restartAnim;
G.hint = function (txt) { const h = $('hint'); if (txt) { h.textContent = txt; h.style.display = 'block'; } else h.style.display = 'none'; };
G.addCash = function (n, why) { G.save.cash = Math.max(0, Math.round(G.save.cash + n)); if (n) restartAnim($('cashBox'), n > 0 ? 'gain' : 'loss'); if (why) G.msg((n >= 0 ? '+$' : '-$') + Math.abs(Math.round(n)) + ' ' + why, n >= 0 ? '#7dff9a' : '#ff6a6a'); };
G.shake = function (a) { G.shakeAmt = Math.min(1.5, G.shakeAmt + a); };
G.flash = function (c, a) { const f = $('flash'); f.style.background = c || '#fff'; f.style.transition = 'none'; f.style.opacity = a == null ? 0.5 : a; requestAnimationFrame(() => { f.style.transition = 'opacity .5s'; f.style.opacity = 0; }); };
G.fade = function (cb) { const f = $('fade'); f.style.opacity = 1; setTimeout(() => { cb && cb(); setTimeout(() => f.style.opacity = 0, 80); }, 380); };
G.saveNow = writeSave;

// ---------------- input ----------------
const KEYMAP = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', Space: 'hb', ShiftLeft: 'nitro', ShiftRight: 'nitro' };
addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
  const k = KEYMAP[e.code]; if (k) { G.keys[k] = true; if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); }
  if (e.repeat) return; A.init();
  if (G.mode === 'title') return;
  switch (e.code) {
    case 'KeyC': G.camMode = (G.camMode + 1) % 4; G.toast('CAMERA: ' + ['CHASE', 'FAR CHASE', 'HOOD', 'BUMPER'][G.camMode], 900); break;
    case 'KeyR': G.rHold = 0.0001; break;
    case 'KeyM': if (G.mode === 'city' && !$('pause').classList.contains('on') && !G.garageOpen) toggleMap(); break;
    case 'KeyP': case 'Escape': if (G.mapOpen) toggleMap(); else if (G.garageOpen) {} else togglePause(); break;
    case 'KeyN': toggleMute(); break;
    case 'KeyT': if (G.mode === 'lot' || e.shiftKey) $('tune').classList.toggle('on'); break;
    case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5': case 'Digit6': case 'Digit7': if (G.mode === 'lot') swapCar(['bulldog', 'vireo', 'rhino', 'courier', 'velox', 'furia', 'aero'][+e.code.slice(5) - 1]); break;
    case 'KeyE': case 'Enter': if (!G.paused && !G.garageOpen) G.interact && G.interact(); break;
    case 'KeyX': if (G.missions && G.missions.active && !G.paused) G.missions.cancel(); break;
    case 'KeyG': if (!G.paused && !G.garageOpen) goGarage(); break;
    case 'KeyQ': if (!G.garageOpen) radioNext(); break;
    case 'KeyV': if (G.mode === 'city' && !G.paused && !G.replay && (G.replayOffer || 0) > G.time) startReplay(); break;
    case 'KeyH': if (G.mode === 'city' && !G.paused) photoMode(!G.photo); break;
    case 'KeyY': if (G.mode === 'city' && !G.paused) cycleTime(); break;
    case 'KeyU': if (G.mode === 'city' && !G.paused) { G.auto = false; G.rainTarget = G.rain = G.rain > 0.3 ? 0 : 0.85; G.toast(G.rain > 0.3 ? '⛈  STORM ROLLING IN' : '☀  SKIES CLEARING', 1400); } break;
  }
});
addEventListener('keyup', e => {
  const k = KEYMAP[e.code]; if (k) G.keys[k] = false;
  if (e.code === 'KeyR' && G.rHold != null) { if (G.rHold < 0.6 && G.player) { const p = G.player.phys; p.upright(G.env); G.msg('RIGHTED', '#00e5ff'); } G.rHold = null; }
});
addEventListener('blur', () => { G.keys = {}; });
addEventListener('mousedown', () => A.init());

function toggleMute() { const m = !A.muted; A.setMuted(m); G.save.set.muted = m; $('mutebtn').textContent = m ? '🔇' : '🔊'; }
$('mutebtn').onclick = () => { A.init(); toggleMute(); };
function togglePause() {
  if (G.mode === 'title') return;
  G.paused = !G.paused; $('pause').classList.toggle('on', G.paused);
  if (A.ctx) { G.paused ? A.ctx.suspend() : A.ctx.resume(); }
  if (!G.paused) { G.keys = {}; writeSave(); }
}
// radio, photo mode, time of day
function radioNext() { A.init(); const st = A.setStation(A.station + 1); G.save.set.radio = A.station; const r = $('radio'); r.querySelector('b').textContent = st.name; r.querySelector('small').textContent = st.stream ? '♪ lo-fi hip hop' : st.tag ? '♪ ' + st.tag : 'Q to tune in'; restartAnim(r, 'show'); }
function photoMode(on) { G.photo = on; document.body.classList.toggle('photo', on); G.toast(on ? 'PHOTO MODE · H to exit · keep driving!' : 'PHOTO MODE OFF', 1300); }
// no daytime: the clock lives between sunset and the dark before dawn (17.7 -> 29 = 5am), and ping-pongs inside that window
const DUSK = 17.7, LATE = 29.0;
const unwrapHour = h => (h < 12 ? h + 24 : h);
G.clampHour = h => { const u = unwrapHour(((h % 24) + 24) % 24); return (u < DUSK ? (u < 14.5 ? LATE : DUSK) : Math.min(u, LATE)) % 24; };
const TIMES = [[17.8, 'SUNSET'], [18.4, 'GOLDEN HOUR'], [19.6, 'DUSK'], [21.5, 'NIGHT'], [1.5, 'MIDNIGHT']]; let timeIdx = -1;
function cycleTime() { timeIdx = (timeIdx + 1) % TIMES.length; G.auto = false; G.hour = TIMES[timeIdx][0]; G.toast('🕒  ' + TIMES[timeIdx][1], 1200); envT = 0; }
G.radioNext = radioNext;
function toggleMap() { G.mapOpen = !G.mapOpen; $('bigmap').classList.toggle('on', G.mapOpen); G.paused = G.mapOpen; if (G.mapOpen && G.world.drawBig) G.world.drawBig($('bigc').getContext('2d'), G); }
$('bResume').onclick = togglePause;
$('bigc').addEventListener('click', e => { if (!G.cruise || !G.world || !G.mapOpen) return; const r = e.target.getBoundingClientRect(), H = 1500, x = (e.clientX - r.left) / r.width * 2 * H - H, z = (e.clientY - r.top) / r.height * 2 * H - H, p = G.world.nearestRoad(x, z, { dirt: 1 }); toggleMap(); G.fade(() => { G.respawnAt(p.x, p.z, p.yaw); G.msg('WARPED · ' + G.world.zoneAt(p.x, p.z), '#00e5ff'); }); });
$('bQuit').onclick = () => { writeSave(); location.reload(); };
function goGarage() {
  if (G.mode !== 'city' || !G.openGarage) { G.toast('The garage is in Free Roam'); return; }
  if (G.wanted > 0) { G.toast('Lose the cops before heading to the garage!'); return; }
  if (G.missions && G.missions.active) { G.toast('Finish your current job first'); return; }
  G.fade(() => G.openGarage());
}
G.goGarage = goGarage;
$('bGarageP').onclick = () => { if (G.wanted > 0 || (G.missions && G.missions.active)) { goGarage(); return; } togglePause(); goGarage(); };
$('garageBtn').onclick = e => { e.currentTarget.blur(); A.init(); goGarage(); };
$('bParkP').onclick = () => { const s = G.world && G.world.parkSpawn; if (!s || G.wanted > 0) { G.toast(s ? 'Lose the cops first!' : 'Drift Park is in free roam'); return; } togglePause(); G.respawnAt(s.x, s.z, s.yaw); };
$('sVol').oninput = e => { A.setVol(+e.target.value); G.save.set.vol = +e.target.value; };
$('sMus').oninput = e => { A.setMusicVol(+e.target.value); G.save.set.mus = +e.target.value; };
$('sShadow').onchange = e => { G.save.set.shadow = e.target.checked; };
$('sBlur').onchange = e => { G.save.set.blur = e.target.checked; };
// graphics preset: AUTO adapts to the frame rate; LOW/MEDIUM/HIGH are fixed (resolution, shadows, draw distance, traffic)
const QUAL = { low: { pr: 1, shadow: false, draw: 520, traffic: 16 }, med: { pr: 1.25, shadow: true, draw: 680, traffic: 26 }, high: { pr: 1.75, shadow: true, draw: 800, traffic: 34 } };
G.applyQuality = function () {
  const q = G.save.set.q || 'auto', Q = QUAL[q]; $('sQual').value = q;
  if (!Q) { G.drawDist = 800; G.noShadow = false; G.quality = 1; return; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.pr)); resize(); G.noShadow = !Q.shadow; G.drawDist = Q.draw; G.quality = 1;
  if (G.traffic && !G.cruise) G.traffic.max = Q.traffic;
};
$('sQual').onchange = e => { G.save.set.q = e.target.value; G.applyQuality(); writeSave(); };
$('sTune').onchange = e => $('tune').classList.toggle('on', e.target.checked);

// ---------------- player ----------------
const env = G.env = { wet: 0, groundAt: (x, z) => G.world.groundAt(x, z), surfaceAt: (x, z) => G.world.surfaceAt(x, z) };
function snap(c) { const p = c.prev || (c.prev = {}); p.x = c.x; p.y = c.y; p.z = c.z; p.yaw = c.yaw; p.pitch = c.bodyPitch; p.roll = c.bodyRoll; p.flip = c.flipAngle * (c.flipDir || 1); p.pitchS = c.pitchS; p.rollS = c.rollS; p.heave = c.heave; p.steer = c.steer; p.wr = c.wheelRot; }
const _rs = {}, _rsOther = {};
// interpolated pose; the player's lives in _rs, every other car (cops, racers) shares _rsOther so they can't overwrite the camera's
function renderState(c, a, out) {
  const p = c.prev || (snap(c), c.prev), r = out || _rs;
  r.x = lerp(p.x, c.x, a); r.y = lerp(p.y, c.y, a); r.z = lerp(p.z, c.z, a); r.yaw = p.yaw + wrapPi(c.yaw - p.yaw) * a;
  r.pitch = lerp(p.pitch, c.bodyPitch, a); r.roll = lerp(p.roll, c.bodyRoll, a); r.flip = lerp(p.flip, c.flipAngle * (c.flipDir || 1), a);
  r.pitchS = lerp(p.pitchS, c.pitchS, a); r.rollS = lerp(p.rollS, c.rollS, a); r.heave = lerp(p.heave, c.heave, a); r.steer = lerp(p.steer, c.steer, a); r.wheelRot = lerp(p.wr, c.wheelRot, a);
  return r;
}
G.snap = snap; G.renderState = (c, a) => renderState(c, a, _rsOther);

G.makeCarMesh = function (id, rec) {
  rec = rec || G.save.cars[id] || newCarRec(id);
  if (CARS[id].oldRim && rec.rim === CARS[id].oldRim && !rec.rimSet) { rec.rim = CARS[id].rim; if (rec.rimColor === '#c9ced6') rec.rimColor = CARS[id].rimColor; }
  const m = DH.buildCarMesh(CARS[id], { paint: rec.paint, rim: rec.rim, rimColor: rec.rimColor, neon: rec.neon });
  if (!m.isModel) m.root.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return m;
};
G.applyDentsFromDamage = function (mesh, dmg, spec) {
  mesh.resetDents(); const hl = spec.dims.len / 2, hw = spec.dims.wid / 2;
  const put = (lf, ll, v) => { if (v < 0.04) return; const n = Math.min(6, 1 + Math.floor(v * 8)); for (let i = 0; i < n; i++) mesh.dent(lf + (Math.sin(i * 7.3) * 0.5) * (lf ? 0 : 1.4) , ll + Math.cos(i * 5.1) * (ll ? 0 : 0.6), 0.05 + v * 0.18); };
  put(hl, 0, dmg.f); put(-hl, 0, dmg.r); put(0, hw, dmg.l); put(0, -hw, dmg.rt);
};

// tail-light cluster centres (car-local) found from the TAIL material group, plus nitro flame cones at the exhausts
const _v3 = new THREE.Vector3();
function tailSpots(mesh) {
  if (mesh.tailSpots) return mesh.tailSpots.map(t => ({ x: t.x, y: t.y, z: t.z }));
  const b = mesh.body, g = b.geometry, gr = (g.groups || []).find(q => q.materialIndex === 9), out = [{ x: 0, y: 0, z: 0, n: 0 }, { x: 0, y: 0, z: 0, n: 0 }];
  mesh.root.position.set(0, 0, 0); mesh.root.rotation.set(0, 0, 0); mesh.root.updateMatrixWorld(true);
  if (gr) { const ix = g.index, P = g.attributes.position; for (let i = gr.start; i < gr.start + gr.count; i++) { const v = ix ? ix.getX(i) : i; _v3.fromBufferAttribute(P, v).applyMatrix4(b.matrixWorld); const o = out[_v3.x > 0 ? 0 : 1]; o.x += _v3.x; o.y += _v3.y; o.z += _v3.z; o.n++; } }
  return out.map((o, i) => o.n ? { x: o.x / o.n * 0.85, y: o.y / o.n, z: o.z / o.n - 0.05 } : { x: (i ? -0.6 : 0.6), y: 0.8, z: -2.1 });
}
const flameMat = [new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.3, 4.0), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }), new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 3.6, 4.0), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })];
const flameGeo = [new THREE.ConeGeometry(0.15, 1.3, 10, 1, true), new THREE.ConeGeometry(0.07, 0.6, 8, 1, true)]; flameGeo.forEach(g => { g.rotateX(-Math.PI / 2); g.translate(0, 0, -g.parameters.height / 2); });
function addFlames(mesh, tails, ph) {
  const z = Math.min(tails[0].z, tails[1].z) + 0.02, fl = [];
  for (const sx of [1, -1]) { const grp = new THREE.Group(); grp.position.set(sx * ph.dims.wid * 0.2, 0.36, z); grp.add(new THREE.Mesh(flameGeo[0], flameMat[0]), new THREE.Mesh(flameGeo[1], flameMat[1])); grp.visible = false; mesh.root.add(grp); fl.push(grp); }
  return fl;
}

G.spawnPlayer = function (id, x, z, yaw) {
  if (G.player) { scene.remove(G.player.mesh.root); G.cars = G.cars.filter(c => c !== G.player.phys); }
  const spec = CARS[id], rec = G.save.cars[id] || (G.save.cars[id] = newCarRec(id));
  const ph = new DH.CarPhysics(spec);
  ph.up = rec.up; ph.setDamage(rec.dmg); ph.reset(x, z, yaw, G.world.groundAt(x, z)); ph.nitro = ph.nitroCap * 0.5; ph.isPlayer = true; ph.damageScale = 1;
  const mesh = G.makeCarMesh(id, rec); scene.add(mesh.root); G.applyDentsFromDamage(mesh, rec.dmg, spec);
  ph.onHit = info => onPlayerHit(info); ph.onLand = (imp, crash, air) => onPlayerLand(imp, crash, air);
  const tails = tailSpots(mesh);
  G.player = { phys: ph, mesh, id, spec, rec, tails, flames: addFlames(mesh, tails, ph) }; G.cars.push(ph); if (G.trails) G.trails.clear(); snap(ph); if (G.mode !== 'lot') G.save.car = id;
  G.lastSafe = { x, z, yaw };
  G.camYaw = yaw; G.camPos = null; G.drift.chain = 0; G.drift.mult = 1;
  return G.player;
};
function swapCar(id) {
  if (!G.save.cars[id]) G.save.cars[id] = newCarRec(id);
  const p = G.player.phys; G.spawnPlayer(id, p.x, p.z, p.yaw); G.player.phys.vx = p.vx * 0; G.toast(CARS[id].name + ' · ' + CARS[id].cls, 1200);
}
G.respawnAt = function (x, z, yaw) { const p = G.player.phys; p.reset(x, z, yaw, G.world.groundAt(x, z)); p.setDamage(G.player.rec.dmg); p.nitro = Math.max(p.nitro, 0.3); snap(p); G.camPos = null; G.camYaw = yaw; };

function wheelPos(c, i, out) {
  const s = c.spec, d = c.dims, aF = s.L * (1 - s.cgF), bR = s.L * s.cgF, wx = d.wid * 0.5 - 0.1;
  const z = i < 2 ? aF : -bR, x = (i % 2 === 0 ? 1 : -1) * wx, sy = Math.sin(c.yaw), cy = Math.cos(c.yaw);
  out.x = c.x + sy * z + cy * x; out.z = c.z + cy * z - sy * x; out.y = c.y; return out;
}
const _wp = {};
function contactWorld(c, info, out) { const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw); out.x = c.x + sy * info.lf + cy * info.ll; out.z = c.z + cy * info.lf - sy * info.ll; return out; }

function onPlayerHit(info) {
  const P = G.player, ph = P.phys, d = G.drift;
  const amt = DH.carHitDamage(ph, info);
  if (info.dv > 1.6) {
    const pan = clamp(info.ll / 2, -1, 1); A.impact(info.dv / 16, pan);
    G.shake(info.dv * 0.05); P.mesh.dent(info.lf, info.ll, amt + 0.02);
    const cw = contactWorld(ph, info, {}), n = Math.min(26, Math.floor(info.dv * 1.6));
    for (let i = 0; i < n; i++) sparks.emit(cw.x, ph.y + 0.5, cw.z, (Math.random() - 0.5) * 9 + info.nx * 3, Math.random() * 5, (Math.random() - 0.5) * 9 + info.nz * 3, 0.4 + Math.random() * 0.4, 0.14, 0.04, 1, 0.7, 0.25, 1);
    if (info.dv > 6) { A.glass(); G.flash('#fff', 0.15); G.hurtFlash = Math.min(0.7, (G.hurtFlash || 0) + info.dv * 0.04); }
    if (info.dv > 9) G.hitStop = 0.07;
    if (info.dv > 3.5) { if (d.chain > 200) { restartAnim($('drift'), 'lost'); G.msg('CHAIN BROKEN', '#ff5a6a'); } d.chain *= 0.5; d.mult = 1; d.t = 0; }
    G.lastHitT = G.time;
  } else if (info.slide > 4 && !G.scrapeT) { A.scrape(); G.scrapeT = 0.15; const cw = contactWorld(ph, info, {}); for (let i = 0; i < 4; i++) sparks.emit(cw.x, ph.y + 0.4, cw.z, (Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4, 0.3, 0.1, 0.03, 1, 0.8, 0.3, 1); }
  G.world.onPlayerHit && G.world.onPlayerHit(info, amt);
  G.player.rec.dmg = Object.assign({}, ph.dmg);
}
function onPlayerLand(imp, crash, air) {
  A.land(imp / 18); if (imp > 6) { G.shake(imp * 0.03); G.fovKick = (G.fovKick || 0) - Math.min(6, imp * 0.4); const ph = G.player.phys;
    for (let i = 0; i < 28; i++) { const a = i / 28 * 6.283, v = 5 + Math.random() * 3; smoke.emit(ph.x + Math.cos(a) * 1.6, ph.y + 0.15, ph.z + Math.sin(a) * 1.6, Math.cos(a) * v, 0.3 + Math.random() * 0.5, Math.sin(a) * v, 1.1, 0.7, 3.2, 0.8, 0.78, 0.76, 0.45); } for (let i = 0; i < 10; i++) smoke.emit(ph.x + (Math.random() - 0.5) * 3, ph.y + 0.2, ph.z + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, 1 + Math.random(), (Math.random() - 0.5) * 3, 1, 0.8, 2.5, 0.75, 0.72, 0.68, 0.5); }
  if (crash) { G.msg('CRASH LANDING', '#ff6a6a'); A.impact(0.8); G.shake(0.8); }
  G.world.onPlayerLand && G.world.onPlayerLand(imp, crash, air);
}

// ---------------- drift scoring ----------------
function updateDrift(dt) {
  const ph = G.player.phys, d = G.drift;
  const sl = Math.abs(ph.slideAngle);
  const drifting = ph.grounded && !ph.flipped && ph.speed > 9 && sl > 0.25 && sl < 1.7 && (ph.slipR > 0.35 || ph.hb > 0.4 || ph.slipF > 0.8);
  d.active = drifting;
  if (drifting) {
    d.grace = 1.0; d.t += dt; const k = clamp(sl / 0.6, 0.4, 1.6);
    d.chain += dt * ph.speed * k * 9 * d.mult * (G.world.driftMult ? G.world.driftMult(ph.x, ph.z) : 1);
    d.mult = Math.min(8, 1 + Math.floor(d.t / 1.6));
    ph.nitro = Math.min(ph.nitroCap, ph.nitro + dt * 0.035 * d.mult * k);
    if (G.world.onDrift) G.world.onDrift(dt, d, k);
  } else if (d.chain > 0) {
    d.grace -= dt;
    if (d.grace <= 0 || ph.flipped) {
      const pts = Math.round(d.chain);
      if (pts > 300) { G.driftHold = 0.7; $('dNum').textContent = '+' + pts.toLocaleString(); restartAnim($('drift'), 'bank'); A.good(); const cash = Math.round(pts * 0.06); G.save.stats.drift += pts; G.msg('DRIFT +' + pts + (d.mult > 1 ? ' x' + d.mult : ''), '#ff2d95'); if (G.mode === 'city') G.addCash(cash); if (G.world.onDriftBank) G.world.onDriftBank(pts, d); d.best = Math.max(d.best, pts); }
      d.chain = 0; d.t = 0; d.mult = 1;
    }
  }
  const el = $('drift'); G.driftHold = Math.max(0, (G.driftHold || 0) - dt);
  const show = d.chain > 40 || G.driftHold > 0; el.classList.toggle('on', show);
  if (d.chain > 40) {
    el.classList.remove('bank'); G.driftHold = 0;
    $('dNum').textContent = Math.round(d.chain).toLocaleString(); $('dMul').textContent = d.mult > 1 ? '×' + d.mult : '';
    if (d.mult !== G._multWas) { if (d.mult > (G._multWas || 1)) { restartAnim(el, 'pop'); A.shift(); } el.dataset.tier = Math.min(4, Math.floor((d.mult - 1) / 2)); }
    $('dGrace').style.transform = 'scaleX(' + (d.active ? 1 : clamp(d.grace, 0, 1)) + ')'; el.classList.toggle('hold', !d.active);
  }
  G._multWas = d.mult;
}

// ---------------- fx ----------------
const _fx = { acc: 0, acc2: 0, skidOn: [false, false, false, false] };
function updateFx(dt) {
  const ph = G.player.phys, spec = ph.spec, surf = ph.surfR, road = surf === 'asphalt' || surf === 'concrete';
  const sy = Math.sin(ph.yaw), cy = Math.cos(ph.yaw);
  const rate = ph.grounded ? Math.max(ph.slipR * 0.9, ph.wheelSpin, ph.slipF * 0.5) : 0;
  const dust = !road && ph.speed > 5 ? clamp(ph.speed / 30, 0, 1) * 0.6 + rate : 0;
  const total = (road ? (rate > 0.3 ? rate : 0) : dust) * (ph.speed > 1.5 || ph.wheelSpin > 0.3 ? 1 : 0.3);
  _fx.acc += total * dt * 75;
  while (_fx.acc >= 1) {
    _fx.acc -= 1; const w = 2 + (Math.random() < 0.5 ? 1 : 0); wheelPos(ph, w, _wp);
    const heavy = clamp(total, 0.3, 1.4);
    if (road) smoke.emit(_wp.x, _wp.y + 0.2, _wp.z, (Math.random() - 0.5) * 1.2 - ph.vx * 0.12, 0.4 + Math.random() * 0.9, (Math.random() - 0.5) * 1.2 - ph.vz * 0.12, 1.1 + heavy * 0.8, 0.6, 2.8 + heavy * 1.5, 0.86, 0.86, 0.9, 0.38 * Math.min(1, heavy));
    else { const c = surf === 'dirt' ? [0.55, 0.42, 0.28] : surf === 'sand' ? [0.8, 0.7, 0.5] : [0.4, 0.5, 0.3]; smoke.emit(_wp.x, _wp.y + 0.2, _wp.z, (Math.random() - 0.5) * 2 - ph.vx * 0.18, 0.6 + Math.random() * 1.2, (Math.random() - 0.5) * 2 - ph.vz * 0.18, 1.3, 0.5, 2.4, c[0], c[1], c[2], 0.42); }
  }
  // damage smoke / fire
  if (ph.health < 0.45) {
    _fx.acc2 += dt * (1 - ph.health) * 22;
    while (_fx.acc2 >= 1) { _fx.acc2 -= 1; const f = ph.dims.len * (ph.spec.id === 'vireo' || ph.spec.id === 'velox' || ph.spec.id === 'furia' || ph.spec.id === 'aero' ? -0.3 : 0.32), eh = ph.dims.hgt * ({ bulldog: 0.72, cruiser: 0.7, interceptor: 0.68, vireo: 0.7, rhino: 0.6, courier: 0.45 }[ph.spec.id] || 0.65) + 0.06; const burning = ph.health < 0.18;
      smoke.emit(ph.x + sy * f, ph.y + eh + 0.1, ph.z + cy * f, (Math.random() - 0.5) * 0.8, 1.6 + Math.random(), (Math.random() - 0.5) * 0.8, 1.6, 0.5, 2.2, burning ? 0.08 : 0.35, burning ? 0.08 : 0.35, burning ? 0.08 : 0.38, 0.5);
      if (burning) sparks.emit(ph.x + sy * f, ph.y + eh, ph.z + cy * f, (Math.random() - 0.5) * 0.8, 1.2 + Math.random() * 2, (Math.random() - 0.5) * 0.8, 0.5, 0.5, 0.1, 1, 0.45, 0.1, 0.8); }
  }
  // nitro flames
  if (ph.nitroActive && ph.grounded) {
    for (let i = 0; i < 2; i++) { const bx = ph.x - sy * (ph.dims.len * 0.5 + 0.1) + cy * (Math.random() - 0.5) * 0.9, bz = ph.z - cy * (ph.dims.len * 0.5 + 0.1) - sy * (Math.random() - 0.5) * 0.9;
      sparks.emit(bx, ph.y + 0.35, bz, -sy * 9 - ph.vx * 0.1, 0.4, -cy * 9 - ph.vz * 0.1, 0.28, 0.5, 0.05, 0.3, 0.6, 1, 0.9); }
  }
  // skid marks
  const asphaltish = road || surf === 'dirt';
  for (let i = 0; i < 4; i++) {
    const rear = i >= 2, sk = rear ? ph.slipR : ph.slipF;
    const on = ph.grounded && asphaltish && sk > 0.45 && ph.speed > 2;
    if (on) { wheelPos(ph, i, _wp); skids.add('p' + i, _wp.x, G.world.groundAt(_wp.x, _wp.z), _wp.z, ph.vx / (ph.speed || 1), ph.vz / (ph.speed || 1), 0.13, clamp(sk * 0.5, 0.15, 0.7)); }
    else skids.lift('p' + i);
  }
  skids.flush();
  if (ph.flipped && ph.speed > 3 && Math.random() < 0.7) sparks.emit(ph.x, ph.y + 0.2, ph.z, (Math.random() - 0.5) * 4, 1 + Math.random() * 3, (Math.random() - 0.5) * 4, 0.35, 0.12, 0.03, 1, 0.75, 0.3, 1);
}

// ---------------- camera ----------------
const _look = new THREE.Vector3(), _cp = new THREE.Vector3();
function updateCamera(dt, rs) {
  const ph = G.player.phys, spd = ph.speed, mode = G.camMode;
  const vdir = spd > 4 ? Math.atan2(ph.vx, ph.vz) : ph.yaw;
  const w = clamp(spd / 30, 0, 1) * 0.5 * (mode === 0 || mode === 1 ? 1 : 0);
  const target = ph.yaw + wrapPi(vdir - ph.yaw) * w;
  if (G.camYaw == null) G.camYaw = ph.yaw;
  const kcam = mode >= 2 ? 14 : 3.8;
  G.camYaw += wrapPi(target - G.camYaw) * (1 - Math.exp(-dt * kcam));
  const sy = Math.sin(G.camYaw), cy = Math.cos(G.camYaw);
  const cx = rs.x, cz = rs.z, cyy = rs.y + rs.heave;
  G.fovKick = (G.fovKick || 0) * Math.exp(-dt * 3.5);
  let fov = 60 + clamp(spd / 70, 0, 1) * 22 + (ph.nitroActive ? 9 : 0) + G.fovKick;
  let px, py, pz, lx, ly, lz;
  if (mode === 0 || mode === 1) {
    const far = mode === 1 ? 1.45 : 1, dist = (7.4 + clamp(spd * 0.045, 0, 3.2)) * far * (ph.spec.id === 'courier' ? 1.2 : 1), h = (2.7 + clamp(spd * 0.012, 0, 1.0)) * far * (ph.spec.id === 'courier' ? 1.25 : 1);
    px = cx - sy * dist; pz = cz - cy * dist; py = cyy + h;
    const la = 5 + spd * 0.09; lx = cx + sy * la; lz = cz + cy * la; ly = cyy + 1.1 + (ph.vy > 6 ? 0 : 0);
    if (!ph.grounded) py += clamp(ph.vy * 0.05, -1, 1.5);
  } else {
    const ys = Math.sin(rs.yaw), yc = Math.cos(rs.yaw), fwd = mode === 2 ? ph.dims.len * 0.12 : ph.dims.len * 0.5, hh = mode === 2 ? ph.dims.hgt * 0.82 : 0.55;
    px = cx + ys * fwd; pz = cz + yc * fwd; py = cyy + hh + ph.spec.rideH * 0.3; lx = px + ys * 20; lz = pz + yc * 20; ly = py - 0.15 + Math.sin(rs.pitch) * -6;
    fov += 6;
  }
  const gh = G.world.groundAt(px, pz) + 0.9; if (py < gh) py = gh;
  // shake
  G.shakeAmt *= Math.exp(-dt * 4.5); const sh = G.shakeAmt * 0.35 + clamp(spd / 80, 0, 1) * 0.015 + clamp((spd - 50) / 30, 0, 1) * 0.04 + (ph.nitroActive ? 0.03 : 0);   // wind buffeting past ~180 km/h
  const t = G.time * 38; px += Math.sin(t * 1.7) * sh; py += Math.cos(t * 2.3) * sh * 0.7; pz += Math.sin(t * 1.3 + 2) * sh;
  if (!G.camPos) G.camPos = new THREE.Vector3(px, py, pz);
  const kp = mode >= 2 ? 1 : 1 - Math.exp(-dt * 16);
  G.camPos.x = lerp(G.camPos.x, px, kp); G.camPos.y = lerp(G.camPos.y, py, mode >= 2 ? 1 : 1 - Math.exp(-dt * 9)); G.camPos.z = lerp(G.camPos.z, pz, kp);
  camera.position.copy(G.camPos); _look.set(lx, ly, lz); camera.lookAt(_look);
  G.camLean = lerp(G.camLean || 0, mode < 2 && ph.grounded ? clamp(ph.slideAngle, -0.9, 0.9) * 0.05 : 0, 1 - Math.exp(-dt * 3));
  if (mode >= 2) camera.rotateZ(-rs.roll * 0.7); else camera.rotateZ(G.camLean);
  G.fovCur = G.fovCur ? lerp(G.fovCur, fov, 1 - Math.exp(-dt * 4)) : fov;
  if (Math.abs(camera.fov - G.fovCur) > 0.05) { camera.fov = G.fovCur; camera.updateProjectionMatrix(); }
  if (G.photo) {   // cinematic slow orbit, low and wide
    G.photoA = (G.photoA || 0) + dt * 0.22; const a = rs.yaw + 2.2 + G.photoA, r = 6.5 + Math.sin(G.photoA * 0.7) * 1.5, py2 = Math.max(G.world.groundAt(cx + Math.sin(a) * r, cz + Math.cos(a) * r) + 0.6, cyy + 0.9 + Math.sin(G.photoA * 0.5) * 0.5);
    camera.position.set(cx + Math.sin(a) * r, py2, cz + Math.cos(a) * r); camera.lookAt(cx, cyy + 0.7, cz); camera.rotation.z += Math.sin(G.photoA * 0.4) * 0.03;
    if (Math.abs(camera.fov - 40) > 0.05) { camera.fov = 40; camera.updateProjectionMatrix(); }
  }
  G.focus = G.focus || new THREE.Vector3(); G.focus.set(cx, cyy, cz);
}

// ---------------- HUD ----------------
const spd = $('speedo'), sctx = spd.getContext('2d'), SPD = { kmh: 0, rpm: 0, gear: '', pop: 0, shiftT: 0 };
function drawSpeedo(ph, dt) {
  const c = sctx, W = 500, cx = 250, cy = 250, R = 200;
  c.clearRect(0, 0, W, W);
  const a0 = Math.PI * 0.75, sweep = Math.PI * 1.5, max = Math.ceil(ph.spec.topSpeed * 3.6 * 1.05 / 20) * 20;
  SPD.kmh += (ph.speed * 3.6 - SPD.kmh) * Math.min(1, dt * 12); SPD.rpm += (clamp(ph.rpm / ph.spec.maxRpm, 0, 1) - SPD.rpm) * Math.min(1, dt * 16);
  const kmh = SPD.kmh, f = clamp(kmh / max, 0, 1), rf = SPD.rpm;
  // dial body
  const bg = c.createRadialGradient(cx, cy, 30, cx, cy, R + 34); bg.addColorStop(0, 'rgba(14,8,34,0.55)'); bg.addColorStop(0.75, 'rgba(10,6,28,0.82)'); bg.addColorStop(1, 'rgba(10,6,28,0)');
  c.fillStyle = bg; c.beginPath(); c.arc(cx, cy, R + 34, 0, 7); c.fill();
  c.lineCap = 'round';
  // nitro arc (outer, thin)
  const nf = clamp(ph.nitro / ph.nitroCap, 0, 1); c.lineWidth = 5; c.strokeStyle = 'rgba(0,229,255,0.12)'; c.beginPath(); c.arc(cx, cy, R + 18, a0, a0 + sweep); c.stroke();
  c.strokeStyle = ph.nitroActive ? '#9ff6ff' : '#00b8ff'; if (ph.nitroActive) { c.shadowColor = '#00e5ff'; c.shadowBlur = 16; } c.beginPath(); c.arc(cx, cy, R + 18, a0, a0 + sweep * nf); c.stroke(); c.shadowBlur = 0;
  // speed arc
  c.lineWidth = 13; c.strokeStyle = 'rgba(255,255,255,0.1)'; c.beginPath(); c.arc(cx, cy, R, a0, a0 + sweep); c.stroke();
  const g = c.createLinearGradient(40, 450, 460, 50); g.addColorStop(0, '#00e5ff'); g.addColorStop(0.55, '#ff2d95'); g.addColorStop(1, '#ff3b4a');
  c.strokeStyle = g; c.shadowColor = '#ff2d95'; c.shadowBlur = 10 + f * 14; c.beginPath(); c.arc(cx, cy, R, a0, a0 + sweep * f); c.stroke(); c.shadowBlur = 0;
  c.lineWidth = 3; c.font = '700 19px Orbitron'; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (let v = 0; v <= max; v += 20) { const a = a0 + sweep * v / max, big = v % 40 === 0, r1 = R - 20, r2 = R - (big ? 36 : 29), lit = v <= kmh; c.strokeStyle = big ? (lit ? '#fff' : 'rgba(255,255,255,0.7)') : 'rgba(255,255,255,0.35)'; c.beginPath(); c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); c.stroke(); if (big) { c.fillStyle = lit ? '#fff' : 'rgba(255,255,255,0.55)'; c.fillText(v, cx + Math.cos(a) * (R - 58), cy + Math.sin(a) * (R - 58)); } }
  // rpm ring with redline zone
  c.lineWidth = 8; c.strokeStyle = 'rgba(255,255,255,0.08)'; c.beginPath(); c.arc(cx, cy, R - 88, a0, a0 + sweep); c.stroke();
  c.strokeStyle = 'rgba(255,59,74,0.35)'; c.beginPath(); c.arc(cx, cy, R - 88, a0 + sweep * 0.88, a0 + sweep); c.stroke();
  c.strokeStyle = rf > 0.88 ? '#ff3b4a' : '#ffd23a'; c.beginPath(); c.arc(cx, cy, R - 88, a0, a0 + sweep * rf); c.stroke();
  // shift lights
  SPD.shiftT += dt; const blink = rf > 0.94 && (SPD.shiftT * 14 | 0) % 2;
  for (let i = 0; i < 7; i++) { const on = rf > 0.62 + i * 0.045, x = cx - 72 + i * 24, col = i < 3 ? '#4dff8a' : i < 5 ? '#ffd23a' : '#ff3b4a'; c.fillStyle = blink ? 'rgba(255,255,255,0.08)' : on ? col : 'rgba(255,255,255,0.1)'; if (on && !blink) { c.shadowColor = col; c.shadowBlur = 12; } c.beginPath(); c.arc(x, cy - 112, 7, 0, 7); c.fill(); c.shadowBlur = 0; }
  // needle
  const na = a0 + sweep * f; c.strokeStyle = '#ff2d95'; c.lineWidth = 5; c.shadowColor = '#ff2d95'; c.shadowBlur = 14; c.beginPath(); c.moveTo(cx + Math.cos(na) * 44, cy + Math.sin(na) * 44); c.lineTo(cx + Math.cos(na) * (R - 22), cy + Math.sin(na) * (R - 22)); c.stroke(); c.shadowBlur = 0;
  c.fillStyle = '#fff'; c.font = '900 78px Orbitron'; c.fillText(Math.round(kmh), cx, cy + 40); c.font = '700 17px Orbitron'; c.fillStyle = '#9ad'; c.fillText('KM/H', cx, cy + 84);
  const gear = ph.vl < -1 ? 'R' : (ph.speed < 1 && ph.throttleOut < 0.1 ? 'N' : String(ph.gear + 1));
  if (gear !== SPD.gear) { SPD.gear = gear; SPD.pop = 1; } SPD.pop = Math.max(0, SPD.pop - dt * 4);
  c.save(); c.translate(cx, cy - 52); const sc = 1 + SPD.pop * 0.35; c.scale(sc, sc); c.font = '900 36px Orbitron'; c.fillStyle = gear === 'R' ? '#ff6a6a' : '#ffd23a'; c.shadowColor = c.fillStyle; c.shadowBlur = SPD.pop * 20; c.fillText(gear, 0, 0); c.restore(); c.shadowBlur = 0;
  if (ph.nitroActive) { c.fillStyle = '#9ff6ff'; c.font = '700 20px Orbitron'; c.shadowColor = '#00e5ff'; c.shadowBlur = 12; c.fillText('NITRO', cx, cy + 114); c.shadowBlur = 0; }
  const sid = DH.SURF[ph.surfR]; c.fillStyle = '#7a8'; c.font = '600 15px Rajdhani'; c.fillText(sid ? sid.label + (env.wet > 0.2 ? ' · WET' : '') : '', cx, cy + 138);
}
let zoneT = 0, zoneWas = '';
function updateHud(dt) {
  const ph = G.player.phys; drawSpeedo(ph, dt);
  if (G.cashShown == null) G.cashShown = G.save.cash;
  const cd = G.save.cash - G.cashShown; if (cd) { G.cashShown = Math.abs(cd) < 2 ? G.save.cash : G.cashShown + cd * Math.min(1, dt * 5); const t = '$' + Math.round(G.cashShown).toLocaleString(); if ($('cash').textContent !== t) $('cash').textContent = t; }
  zoneT -= dt; if (zoneT <= 0 && G.world.zoneAt) { zoneT = 0.3; const z = G.world.zoneAt(ph.x, ph.z); if (z !== zoneWas) { zoneWas = z; const zb = $('zone'); zb.querySelector('b').textContent = z; restartAnim(zb, 'show'); } }
  $('nitroBar').firstChild.style.width = clamp(ph.nitro / ph.nitroCap, 0, 1) * 100 + '%';
  $('healthBar').firstChild.style.width = ph.health * 100 + '%';
  if (G.world.drawMini) G.world.drawMini($('mini').getContext('2d'), G);
  if (G.rHold != null) { G.rHold += dt; if (G.rHold > 0.6) G.hint('Hold R… reset to road'); if (G.rHold > 1.3) { G.rHold = null; G.hint(); G.resetToRoad(); } } else if (!G.hintLock) G.hint();
  if (ph.flipped && G.rHold == null) G.hint('Press R to flip upright');
}
G.resetToRoad = function () {
  const ph = G.player.phys, p = G.world.nearestRoad ? G.world.nearestRoad(ph.x, ph.z) : G.lastSafe;
  G.respawnAt(p.x, p.z, p.yaw); G.msg('RESET', '#00e5ff');
};

// ---------------- tuning panel ----------------
const TUNE_DEFS = [['gripF', 'Front grip', 0.5, 1.6, 0.01], ['gripR', 'Rear grip', 0.5, 1.6, 0.01], ['power', 'Power', 0.4, 2.2, 0.01], ['mass', 'Mass', 0.6, 1.8, 0.01], ['steer', 'Steering', 0.5, 1.6, 0.01], ['cgH', 'CG height (transfer)', 0.4, 2.2, 0.01], ['hbGrip', 'Handbrake grip', 0.2, 1.6, 0.01], ['assist', 'Drift assist', 0, 1, 0.01], ['stab', 'Stability control', 0, 1, 0.01], ['spring', 'Suspension stiff', 0.5, 2.2, 0.01], ['roll', 'Body roll', 0, 2.5, 0.01], ['drag', 'Air drag', 0.4, 2.5, 0.01]];
function buildTuneUI() {
  const rows = $('tuneRows'); rows.innerHTML = '';
  for (const [k, lbl, mn, mx, st] of TUNE_DEFS) {
    const r = document.createElement('div'); r.className = 'row';
    r.innerHTML = `<span>${lbl}</span><input type="range" min="${mn}" max="${mx}" step="${st}" value="${DH.tune[k]}"><span class="val">${DH.tune[k].toFixed(2)}</span>`;
    const inp = r.children[1], val = r.children[2]; inp.oninput = () => { DH.tune[k] = +inp.value; val.textContent = (+inp.value).toFixed(2); inp.blur(); };
    r.dataset.k = k; rows.appendChild(r);
  }
  const extra = document.createElement('div'); extra.className = 'row'; extra.innerHTML = '<span>Time of day</span><input type="range" min="' + DUSK + '" max="' + LATE + '" step="0.1" value="' + unwrapHour(G.hour) + '"><span class="val">' + G.hour.toFixed(1) + '</span>';
  extra.children[1].oninput = e => { G.hour = (+e.target.value) % 24; G.auto = false; extra.children[2].textContent = G.hour.toFixed(1); e.target.blur(); }; rows.appendChild(extra);
  const ex2 = document.createElement('div'); ex2.className = 'row'; ex2.innerHTML = '<span>Rain</span><input type="range" min="0" max="1" step="0.05" value="0"><span class="val">0</span>';
  ex2.children[1].oninput = e => { G.rain = G.rainTarget = +e.target.value; G.auto = false; ex2.children[2].textContent = (+e.target.value).toFixed(2); e.target.blur(); }; rows.appendChild(ex2);
  const cb = $('carBtns'); cb.innerHTML = '';
  ['bulldog', 'vireo', 'rhino', 'courier', 'velox', 'furia', 'aero'].forEach((id, i) => { const b = document.createElement('button'); b.className = 'btn sm'; b.textContent = (i + 1) + ' ' + CARS[id].name; b.onclick = () => { swapCar(id); b.blur(); }; cb.appendChild(b); });
}
$('tReset').onclick = () => { DH.tune = DH.defaultTune(); G.player.phys.tune = DH.tune; buildTuneUI(); };
$('tRepair').onclick = () => { G.player.phys.repair(); G.player.rec.dmg = Object.assign({}, G.player.phys.dmg); G.player.mesh.resetDents(); };
$('tRespawn').onclick = () => { const w = G.world; G.respawnAt(w.spawn.x, w.spawn.z, w.spawn.yaw); };
function tele() {
  const ph = G.player.phys; if (!$('tune').classList.contains('on')) return;
  $('tele').textContent = `speed  ${(ph.speed * 3.6).toFixed(0)} km/h\nslide  ${(ph.slideAngle * 57.3).toFixed(0)}°   yaw ${ph.yawRate.toFixed(2)}\nslipF  ${ph.slipF.toFixed(2)}  slipR ${ph.slipR.toFixed(2)}\nspin   ${ph.wheelSpin.toFixed(2)}  hb ${ph.hb.toFixed(2)}\nlat g  ${(ph.ays / 9.81).toFixed(2)}  long g ${(ph.axs / 9.81).toFixed(2)}\nsurf   ${ph.surfF}/${ph.surfR}  wet ${env.wet.toFixed(2)}\nhealth ${(ph.health * 100).toFixed(0)}%   fps ${G.fps.toFixed(0)}`;
}

// ---------------- simulation step ----------------
const inp = { throttle: 0, brake: 0, steer: 0, handbrake: 0, nitro: false };
let thrSm = 0;
function playerInput(dt) {
  const k = G.keys; let t = k.up ? 1 : 0, b = k.down ? 1 : 0, s = G.touchSteer != null ? G.touchSteer : (k.left ? 1 : 0) - (k.right ? 1 : 0);   // touchSteer: analog thumb pad (touch.js)
  if (G.noControl) { t = 0; b = 0; s = 0; }
  thrSm += clamp(t - thrSm, -12 * dt, 6 * dt); inp.throttle = thrSm; inp.brake = b; inp.steer = s; inp.handbrake = (k.hb && !G.noControl) ? 1 : 0; inp.nitro = !!k.nitro && !G.noControl;
  return inp;
}
const _tmp = [];
function collideCar(c) {
  _tmp.length = 0; G.world.statics(c.x, c.z, 4, _tmp);
  for (let i = 0; i < _tmp.length; i++) DH.collideBox(c, _tmp[i]);
}
function simStep(dt) {
  const P = G.player, ph = P.phys;
  for (const c of G.cars) snap(c);
  if (G.world.snapAll) G.world.snapAll(snap);
  const pi = playerInput(dt);
  for (const c of G.cars) {
    env.wet = Math.max(G.rain, G.world.wetAt ? G.world.wetAt(c.x, c.z) : 0);
    if (c === ph) c.step(dt, pi, env); else c.step(dt, c.input || { throttle: 0, brake: 0, steer: 0, handbrake: 0.0 }, env);
    collideCar(c);
  }
  for (let i = 0; i < G.cars.length; i++) for (let j = i + 1; j < G.cars.length; j++) DH.collideBodies(G.cars[i], G.cars[j]);
  if (G.world.step) G.world.step(dt);
  // player water / safe tracking
  if (ph.inWater) { ph.waterT += dt; if (ph.waterT > 1.6) { G.msg('SPLASH! Respawning…', '#70b0ff'); G.respawnAt(G.lastSafe.x, G.lastSafe.z, G.lastSafe.yaw); ph.waterT = 0; } } else ph.waterT = 0;
  if (ph.grounded && !ph.inWater && (ph.surfR === 'asphalt' || ph.surfR === 'concrete') && ph.speed > 1 && !ph.flipped) { G.lastSafe.x = ph.x; G.lastSafe.z = ph.z; G.lastSafe.yaw = ph.yaw; }
  G.stepCount++;
}

// ---------------- frame ----------------
let last = performance.now(), acc = 0, lowFpsT = 0, dynT = 0, upT = 0, lastDrop = 0, lastRaise = -99, prCap = 9;
function frame(now) {
  requestAnimationFrame(frame);
  let rdt = Math.min(0.1, (now - last) / 1000); last = now;
  // the loading screen covers everything: don't draw the world under it (the GPU time goes to the spinner/bar instead),
  // and don't let the startup hitches count against autoQuality's frame-rate
  if (G.cover) { G.fpsAcc = 0; G.fpsN = 0; return; }
  const FI = G.fi || (G.fi = []); FI.push(rdt * 1000); if (FI.length > 40) FI.shift();
  G.fpsAcc += rdt; G.fpsN++; if (G.fpsAcc > 0.5) { G.fps = G.fpsN / G.fpsAcc; G.fpsAcc = 0; G.fpsN = 0; autoQuality(); }
  if (G.mode === 'title' || !G.player) { renderTitle(rdt); return; }
  if (G.garageOpen) { G.garageFrame && G.garageFrame(rdt); return; }
  if (!G.paused) {
    G.time += rdt; G.scrapeT = Math.max(0, (G.scrapeT || 0) - rdt);
    // slow-mo on big jumps
    const ph = G.player.phys;
    const bigAir = !ph.grounded && ph.airTime > 0.55 && ph.y - G.world.groundAt(ph.x, ph.z) > 2.5 && ph.speed > 14;
    G.targetScale = G.forceSlow || (bigAir ? 0.38 : 1); G.timeScale += (G.targetScale - G.timeScale) * (1 - Math.exp(-rdt * (G.targetScale < G.timeScale ? 7 : 4)));
    const hs = G.hitStop > 0; if (hs) G.hitStop -= rdt;
    acc += rdt * (hs ? 0.06 : G.timeScale); let n = 0;
    while (acc >= STEP && n < 14) { simStep(STEP); acc -= STEP; n++; } if (n >= 14) acc = 0;
    // weather / time
    if (G.auto && G.mode === 'city') {
      { let u = unwrapHour(G.hour) + (G.hourDir || 1) * rdt / 30; if (u >= LATE) { u = LATE; G.hourDir = -1; } else if (u <= DUSK) { u = DUSK; G.hourDir = 1; } G.hour = u % 24; }
      G.weatherT = (G.weatherT || 40) - rdt;
      if (G.weatherT < 0) { G.rainTarget = Math.random() < 0.45 ? 0.35 + Math.random() * 0.65 : 0; G.weatherT = 60 + Math.random() * 110; }
      G.rain += clamp(G.rainTarget - G.rain, -0.03 * rdt, 0.03 * rdt);
    }
    if (G.rHold != null && G.rHold > 0) { /* handled in hud */ }
  }
  const alpha = G.paused ? 1 : acc / STEP, ph = G.player.phys, rs = renderState(ph, alpha);
  G.player.mesh.sync(rs);
  if (DH.Multi.on) DH.Multi.update(rdt, rs);
  G.player.mesh.setBrake(ph.braking > 0.1 || (ph.reversing && false));
  G.player.mesh.setHeadlights(G.headlightsOn);
  if (G.world.sync) G.world.sync(alpha, rdt);
  if (!G.paused) {
    updateDrift(rdt); updateFx(rdt); if (G.fr) G.fr.update(rdt);
    if (G.world.update) G.world.update(rdt, G);
    if (G.world.propsTick) G.world.propsTick(rdt, camera.position);
    if (G.world.streetPropsTick) G.world.streetPropsTick(rdt, camera.position);
    G.player.mesh.sync(rs);
    if (G.rHold != null && G.rHold > 0) G.rHold += 0; // timer in hud
  }
  updateCamera(G.paused ? 0.0001 : rdt, rs);
  sky.u.uTime.value = G.time; sky.u.uCloud.value = 0.3 + G.rain * 0.7;
  G.applyTime(); envT -= rdt; if (envT <= 0) { envT = 4; G.updateEnv(); }
  // headlights
  const on = G.headlightsOn, sy = Math.sin(rs.yaw), cy = Math.cos(rs.yaw);
  for (let i = 0; i < 2; i++) { const h = head[i], sx = i ? -0.6 : 0.6; h.intensity = on ? 1.5 : 0; h.position.set(rs.x + sy * 2 + cy * sx, rs.y + 0.8, rs.z + cy * 2 - sy * sx); h.target.position.set(rs.x + sy * 30 + cy * sx, rs.y, rs.z + cy * 30 - sy * sx); }
  sky.mesh.position.copy(camera.position); mountains.follow(camera.position);
  const fs = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
  smoke.update(G.paused ? 0 : rdt, fs); sparks.update(G.paused ? 0 : rdt, fs);
  const P = G.player, pdt = G.paused ? 0 : rdt;
  if (ph.nitroActive && !G._nitroWas) { G.fovKick = (G.fovKick || 0) + 7; G.chromaKick = 0.025; G.shake(0.12); A.whoosh(); }
  G._nitroWas = ph.nitroActive; G.chromaKick = (G.chromaKick || 0) * Math.exp(-rdt * 4);
  for (const f of P.flames) { f.visible = ph.nitroActive && !G.paused; if (f.visible) { const k = 0.75 + Math.random() * 0.5; f.scale.set(1 + Math.random() * 0.15, 1 + Math.random() * 0.15, k); } }
  if (!G.paused) {
    const tA = clamp((ph.speed - 20) / 25, 0, 1) * 0.8 * (G.night > 0.3 || G.rain > 0.3 ? 1 : 0.35) * (ph.braking > 0.1 ? 1.5 : 1) * (ph.flipped ? 0 : 1);
    for (let k = 0; k < 2; k++) { const t = P.tails[k], wy = rs.y + rs.heave + t.y; trails.push(k, rs.x + cy * t.x + sy * t.z, wy, rs.z - sy * t.x + cy * t.z, tA); }
  }
  trails.update(pdt, camera, 0.045);
  const fwSpots = G.world.fireworkSpots ? G.world.fireworkSpots.filter(q => Math.hypot(q[0] - ph.x, q[1] - ph.z) < 750) : [];
  fireworks.update(pdt, fs, fwSpots, G.mode === 'city' && G.night > 0.6 && G.rain < 0.4);
  G.hurtFlash = (G.hurtFlash || 0) * Math.exp(-rdt * 2.5);
  G.wind = G.wind || new THREE.Vector3(); G.wind.set(-ph.vx, 0, -ph.vz);
  rainFx.update(G.time, camera, G.rain, G.wind, null);
  wetFx.update(rdt, G);
  if (G.peds) G.peds.update(Math.min(rdt, 0.05), G);
  updateHud(rdt); tele();
  // audio
  if (A.ready) {
    const sir = G.world.sirenInfo ? G.world.sirenInfo(camera) : { vol: 0, pan: 0 };
    A.update(rdt, { rpm: ph.rpm, throttle: ph.throttleOut, speed: ph.speed, maxSpeed: ph.spec.topSpeed, slipF: ph.slipF, slipR: ph.slipR, surf: ph.surfR, wheelSpin: ph.wheelSpin, nitro: ph.nitroActive, rain: G.rain, spec: ph.spec, sirenVol: sir.vol, sirenPan: sir.pan, wanted: G.wanted || 0, airborne: !ph.grounded, engineVol: G.paused ? 0 : 1, shiftN: ph.shiftN, shiftDir: ph.shiftDir, enclosed: enclosure(ph) });
    passBys(ph);
  }
  // instant replay: record the last few seconds; after a big jump, V plays them back slow from a swinging cinematic camera
  if (G.replay) replayFrame(rdt);
  else if (!G.paused && G.mode === 'city') {
    const RB = G.rbuf || (G.rbuf = []); RB.push(Object.assign({ t: G.time }, rs)); while (RB.length && RB[0].t < G.time - 6) RB.shift();
    if (!ph.grounded) G._air = Math.max(G._air || 0, ph.airTime); else { if ((G._air || 0) > 1.3 && !G.cruise) { G.replayOffer = G.time + 5; G.toast('🎬  V — INSTANT REPLAY', 4000); } G._air = 0; }
  }
  // post
  const speedF = clamp((ph.speed - 28) / 45, 0, 1), blurOn = G.save.set.blur;
  const blur = blurOn ? clamp(speedF * 0.8 + (ph.nitroActive ? 0.45 : 0) + (G.timeScale < 0.8 ? 0.2 : 0), 0, 1.1) : 0;
  const chroma = blurOn ? (ph.nitroActive ? 0.012 : 0) + (1 - G.timeScale) * 0.01 + G.chromaKick : 0, desat = (1 - G.timeScale) * 0.6;
  const pu = post.u; pu.uTime.value = G.time; pu.uLines.value = blurOn ? clamp((ph.speed - 36) / 28, 0, 1) * 0.55 + (ph.nitroActive ? 0.8 : 0) : 0;
  pu.uHurt.value = clamp(G.hurtFlash + (ph.health < 0.25 ? (0.25 - ph.health) / 0.25 * 0.16 * (0.65 + 0.35 * Math.sin(G.time * 4)) : 0), 0, 0.8);
  post.render(scene, camera, blur, chroma, 0.28, desat, G.tint, 1.0 + G.night * 0.3, 0.22 + G.night * 0.25);
}
function titleLoop() {   // rounded lap of the downtown blocks, keeping to the right-hand lane
  const C = [[-150, -150], [150, -150], [150, 150], [-150, 150]], pts = [], out = [];
  for (let i = 0; i < 4; i++) { const p = C[i], a = C[(i + 3) % 4], b = C[(i + 1) % 4]; for (const [q, k] of [[a, 18], [b, 18]]) { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); pts.push(k === 18 && q === a ? [p[0] + (q[0] - p[0]) / l * k, p[1] + (q[1] - p[1]) / l * k] : [p[0] + (q[0] - p[0]) / l * k, p[1] + (q[1] - p[1]) / l * k]); } }
  for (let i = 0; i < pts.length; i++) { const p0 = pts[(i - 1 + pts.length) % pts.length], p1 = pts[i], p2 = pts[(i + 1) % pts.length], p3 = pts[(i + 2) % pts.length], n = Math.max(3, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 3));
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); out.push({ x: f(p0[0], p1[0], p2[0], p3[0]), z: f(p0[1], p1[1], p2[1], p3[1]) }); } }
  const L = [0]; for (let i = 1; i <= out.length; i++) L.push(L[i - 1] + Math.hypot(out[i % out.length].x - out[i - 1].x, out[i % out.length].z - out[i - 1].z));
  return { pts: out, L, len: L[out.length] };
}
const TLOOP = titleLoop();
function loopAt(s, o) {
  const P = TLOOP.pts, L = TLOOP.L, n = P.length; s = ((s % TLOOP.len) + TLOOP.len) % TLOOP.len; let i = 0; while (L[i + 1] < s) i++;
  const a = P[i], b = P[(i + 1) % n], t = (s - L[i]) / (L[i + 1] - L[i] || 1), dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
  o.x = a.x + dx * t - dz / l * 4.6; o.z = a.z + dz * t + dx / l * 4.6; o.yaw = Math.atan2(dx, dz); return o;
}
// title: your car cruises a lap of downtown Neon Coast at night; camera swoops in from above, then orbits with the mouse
const TT = { t: 0, mx: 0, my: 0, sx: 0, sy: 0, leave: 0, s: 40, yaw: null }, _lp = {}, _lp2 = {};
addEventListener('mousemove', e => { TT.mx = e.clientX / innerWidth - 0.5; TT.my = e.clientY / innerHeight - 0.5; });
function renderTitle(dt) {
  G.time += dt; TT.t += dt; const wide = innerWidth > 800, ease = 1 - Math.pow(1 - Math.min(1, TT.t / 3.6), 3), W = G.world;
  if (wide && !G.titleCleared) camera.setViewOffset(innerWidth, innerHeight, -innerWidth * 0.19, 0, innerWidth, innerHeight); else camera.clearViewOffset();
  TT.sx += (TT.mx - TT.sx) * Math.min(1, dt * 3); TT.sy += (TT.my - TT.sy) * Math.min(1, dt * 3);
  if (TT.leave) TT.leave = Math.min(1, TT.leave + dt * 1.6);
  const spd = 13 + TT.leave * 30; TT.s += dt * spd;
  loopAt(TT.s, _lp); loopAt(TT.s + 3, _lp2); const yaw = Math.atan2(_lp2.x - _lp.x, _lp2.z - _lp.z), gy = W ? W.groundAt(_lp.x, _lp.z) : 0;
  if (TT.yaw == null) TT.yaw = yaw; TT.yaw += wrapPi(yaw - TT.yaw) * Math.min(1, dt * 1.6);
  const tc = G.titleCar;
  if (tc) { tc.root.position.set(_lp.x, gy, _lp.z); tc.root.rotation.set(0, yaw, 0); const wr = tc.spec.dims.wr; TT.wheel = (TT.wheel || 0) + dt * spd / wr;
    const steer = clamp(wrapPi(yaw - (TT.py == null ? yaw : TT.py)) / Math.max(dt, 1e-3) * 0.25, -0.4, 0.4); TT.py = yaw; TT.st = lerp(TT.st || 0, steer, Math.min(1, dt * 6));
    tc.wheels.forEach(w => { w.spin.rotation.x = -TT.wheel; if (w.front) w.pivot.rotation.y = TT.st; }); tc.shell.rotation.z = -TT.st * 0.06; tc.shell.position.y = Math.sin(G.time * 9) * 0.005; tc.setHeadlights(true); tc.setBrake(false); }
  const ang = TT.yaw + Math.PI + 0.75 + Math.sin(G.time * 0.13) * 0.55 + TT.sx * 0.6, r = lerp(60, 10.5, ease) - TT.leave * 4, h = lerp(80, 2.8, ease) - TT.sy * 1.4 + Math.sin(G.time * 0.17) * 0.6;
  camera.position.set(_lp.x + Math.sin(ang) * r, gy + Math.max(0.6, h), _lp.z + Math.cos(ang) * r); camera.lookAt(_lp.x, gy + 1.6, _lp.z);
  G.hour = 21.2; G.focus = G.focus || new THREE.Vector3(); G.focus.set(_lp.x, gy, _lp.z); G.applyTime(); sky.mesh.position.copy(camera.position); mountains.follow(camera.position); sky.u.uTime.value = G.time;
  for (let i = 0; i < 2; i++) { const hl = head[i], sx = i ? -0.6 : 0.6, sy = Math.sin(yaw), cy = Math.cos(yaw); hl.intensity = 1.5; hl.position.set(_lp.x + sy * 2 + cy * sx, gy + 0.8, _lp.z + cy * 2 - sy * sx); hl.target.position.set(_lp.x + sy * 30 + cy * sx, gy, _lp.z + cy * 30 - sy * sx); }
  if (camera.fov !== 46) { camera.fov = 46; camera.updateProjectionMatrix(); }
  const fs = renderer.domElement.height / (2 * Math.tan(camera.fov * Math.PI / 360));
  if (W && W.ambient) { W.ambient(dt, G); fireworks.update(dt, fs, (W.fireworkSpots || []).filter(q => Math.hypot(q[0] - _lp.x, q[1] - _lp.z) < 950), true); }
  if (tc) { const sy = Math.sin(yaw), cy = Math.cos(yaw); trails.push(0, _lp.x - sy * 2.2 + cy * 0.6, gy + 0.75, _lp.z - cy * 2.2 - sy * 0.6, 0.45); trails.push(1, _lp.x - sy * 2.2 - cy * 0.6, gy + 0.75, _lp.z - cy * 2.2 + sy * 0.6, 0.45); trails.update(dt, camera, 0.045); }
  if (!scene.environment || (envT -= dt) <= 0) { envT = 6; G.updateEnv(); }
  post.u.uTime.value = G.time; post.u.uLines.value = TT.leave * 1.2;
  post.render(scene, camera, TT.leave * 0.9, 0.0025 + TT.leave * 0.02, 0.5, 0, null, 1.25, 0.5);
}
function autoQuality() {
  if (G.mode === 'title' || G.paused || (G.save.set.q && G.save.set.q !== 'auto')) return;
  // a browser frame cap (e.g. Chrome Energy Saver locks to 30 Hz) gives perfectly even ~33 ms frames: not our slowness, keep quality
  const FI = G.fi || [], m = FI.reduce((a, b) => a + b, 0) / (FI.length || 1), sd = Math.sqrt(FI.reduce((a, b) => a + (b - m) * (b - m), 0) / (FI.length || 1));
  if (FI.length >= 30 && Math.abs(m - 33.33) < 1.2 && sd < 1.5) { lowFpsT = 0; return; }
  // dynamic resolution: shave pixel ratio in 0.25 steps (down to 1.25) while under ~55 fps, before touching shadows
  if (G.fps < 55) dynT += 0.5; else dynT = Math.max(0, dynT - 0.5);
  if (dynT >= 3 && renderer.getPixelRatio() > 1.3) { dynT = 0; upT = 0; if (G.time - lastRaise < 15) prCap = renderer.getPixelRatio() - 0.25; lastDrop = G.time; renderer.setPixelRatio(Math.max(1.25, renderer.getPixelRatio() - 0.25)); resize(); return; }
  // and climb back once things have been smooth for a while (a load hitch or a race start shouldn't leave it blurry for good)
  const maxPR = Math.min(window.devicePixelRatio || 1, 1.75, prCap);   // prCap: a raise that immediately dropped again is not retried
  if (G.fps >= 58.5) upT += 0.5; else upT = 0;
  if (upT >= 8 && G.time - lastDrop > 20 && renderer.getPixelRatio() < maxPR - 0.01) { upT = 0; lastRaise = G.time; renderer.setPixelRatio(Math.min(maxPR, renderer.getPixelRatio() + 0.25)); resize(); return; }
  if (G.fps < 42) lowFpsT += 0.5; else lowFpsT = Math.max(0, lowFpsT - 0.25);
  if (lowFpsT >= 3) {
    lowFpsT = 0;
    if (G.quality === 1) { G.quality = 0; G.noShadow = true; toastQ('Shadows off for speed'); }
    else if (G.quality === 0 && renderer.getPixelRatio() > 1) { renderer.setPixelRatio(1); resize(); G.quality = -1; toastQ('Resolution scaled for speed'); }
  }
}
function toastQ(t) { G.toast(t, 1800); }

// ---------------- mode start ----------------
function begin() {
  const s = G.save.set; A.vol = s.vol; A.musicVol = s.mus; A.muted = s.muted; $('sVol').value = s.vol; $('sMus').value = s.mus; $('sShadow').checked = s.shadow; $('sBlur').checked = s.blur; $('mutebtn').textContent = s.muted ? '🔇' : '🔊';
  A.init(); DH.initTouch && DH.initTouch(G); $('title').classList.remove('on'); $('hud').classList.add('on'); $('tune').classList.toggle('on', $('sTune').checked);
}
G.startLot = function () {
  begin(); G.mode = 'lot'; G.hour = 17.8; G.auto = false; G.rain = G.rainTarget = 0; if (G.titleWorld) { scene.remove(G.titleWorld.group); G.titleWorld = null; }
  G.world = DH.makeLot(scene); const w = G.world;
  $('cashBox').style.display = 'none'; $('stars').style.display = 'none'; $('mini').style.display = 'none'; $('garageBtn').style.display = 'none';
  G.spawnPlayer('bulldog', w.spawn.x, w.spawn.z, 0); G.player.phys.tune = DH.tune;
  buildTuneUI(); $('tune').classList.add('on'); G.toast('TEST LOT — tune the sliders (T toggles panel, 1-7 swap cars)', 4000); G.mode = 'lot'; G.paused = false;
};
G.startCity = function () {
  begin(); $('title').classList.remove('on');
  const ld = $('fade'); ld.style.opacity = 1; $('hud').classList.add('on');
  setTimeout(() => {
    G.mode = 'city'; G.hour = G.clampHour(G.save.t || 19.3); G.auto = true; G.world = G.titleWorld || DH.buildCity(G); G.titleWorld = null; const w = G.world; G.trails.clear();
    { const gs = DH.Multi && DH.Multi.guest ? 7 : 0; G.spawnPlayer(G.save.car in CARS && G.save.cars[G.save.car] ? G.save.car : 'bulldog', w.home.x + Math.cos(w.home.yaw) * gs, w.home.z - Math.sin(w.home.yaw) * gs, w.home.yaw); }   // an online guest starts beside the host
    buildTuneUI(); if (w.afterSpawn) w.afterSpawn(G);
    // radio v2 inserted the Don Toliver station at 1 and made it the default; move old saves onto it once
    if (G.save.set.radioV !== 2) { G.save.set.radio = 1; G.save.set.radioV = 2; }
    G.fr = new DH.FreeRoam(G, w); A.setStation(G.save.set.radio == null ? 1 : G.save.set.radio);
    if (G.cruise) {
      G.traffic.max = 0; G.noHeat = true; const M = G.missions;
      for (const m of M.markers.slice()) if (['race', 'drift', 'deliv', 'getaway'].includes(m.sub)) { if (m.vis) M.grp.remove(m.vis); M.markers.splice(M.markers.indexOf(m), 1); }
      $('stars').style.display = 'none'; document.body.classList.add('cruise');
    }
    G.applyQuality();
    if (!G.peds) G.peds = new DH.Pedestrians(scene, w);
    $('cash').textContent = '$' + G.save.cash.toLocaleString(); G.cashShown = G.save.cash; ld.style.opacity = 0; G.paused = false;
    if (G._toGarage) { G._toGarage = false; G.garageFromTitle = true; G.openGarage(); }
    G.revealLoading();
    G.toast(G.cruise ? 'CRUISE MODE · no traffic, no cops · M map (click to warp) · Y time · U rain · Q radio · H photo' : 'Welcome to Neon Coast. Drive into a glowing marker to start a job.', 6000);
    setInterval(() => { if (G.mode === 'city') { G.save.t = G.hour; writeSave(); } }, 8000);
  }, 60);
};
const TIPS = [['DRIFT', 'Tap SPACE mid-corner, then feather the gas to hold the slide.'], ['DRIFT', 'Chain drifts without crashing to climb the ×8 multiplier.'], ['NITRO', 'Drifting refills your nitro. SHIFT to boost.'], ['DRIFT PARK', 'East of the coast highway: double points, no traffic.'], ['COPS', 'Break line of sight and stay out of view to lose your stars.'], ['CHIPS', 'Neon chips are hidden all over the coast. Find them all for $5,000.'], ['NIGHT', 'After dark there are fireworks over the harbor.'], ['GARAGE', 'Upgrade engine, tires and brakes, or repaint your ride.']];
function startPlay() {
  if (G.mode !== 'title' || G._starting || G.cover) return; G._starting = true; A.init(); A.click && A.click(); A.whoosh && A.whoosh();
  $('title').classList.add('leaving'); TT.leave = 0.001;
  const L = $('loading'), tip = TIPS[Math.random() * TIPS.length | 0]; $('ldTip').innerHTML = '<b>' + tip[0] + '</b>' + tip[1];
  setTimeout(() => L.classList.add('on'), 650); setTimeout(() => { G.cover = true; }, 950); setTimeout(G.startCity, 1150);
}
$('bPlay').onclick = startPlay;
$('bGarageT').onclick = () => { G._toGarage = true; startPlay(); };
$('bCruise').onclick = () => { G.cruise = true; startPlay(); };
// online: host or join a room from the title; the drive starts by itself once the friend connects
DH.Multi.init(G);
$('bOnline').onclick = () => $('online').classList.add('on');
$('bOnlineX').onclick = () => $('online').classList.remove('on');
$('bHost').onclick = () => DH.Multi.host($('mpStatus')).catch(e => { $('mpStatus').textContent = e.message; });
$('bJoin').onclick = () => DH.Multi.join($('joinCode').value, $('mpStatus')).catch(e => { $('mpStatus').textContent = e.message; });
$('joinCode').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') $('bJoin').click(); });
G.startOnline = () => { $('online').classList.remove('on'); startPlay(); };
{ const sp = G.spawnPlayer; G.spawnPlayer = function () { const r = sp.apply(this, arguments); if (DH.Multi.on) DH.Multi.carChanged(); return r; }; }   // tell the friend when you swap cars
// title menu: keyboard navigation, controls drawer, stats, car card, ticker, mouse parallax
const TMENU = [...document.querySelectorAll('#menu .mi')]; let tSel = 0;
const tSetSel = i => { tSel = (i + TMENU.length) % TMENU.length; TMENU.forEach((b, k) => b.classList.toggle('sel', k === tSel)); };
TMENU.forEach((b, i) => b.addEventListener('mouseenter', () => { tSetSel(i); A.ready && A.tone('square', 1200, null, 0.025, 0.03); }));
const ctrlOpen = on => $('ctrl').classList.toggle('on', on);
$('bCtrl').onclick = () => ctrlOpen(true); $('bCtrlX').onclick = () => ctrlOpen(false); $('ctrl').onclick = e => { if (e.target.id === 'ctrl') ctrlOpen(false); };
addEventListener('keydown', e => {
  if (G.mode !== 'title' || G._starting || G.cover) return;
  if ($('online').classList.contains('on')) { if (e.code === 'Escape') $('online').classList.remove('on'); return; }
  if ($('ctrl').classList.contains('on')) { if (e.code === 'Escape' || e.code === 'Enter' || e.code === 'KeyC') ctrlOpen(false); return; }
  if (e.code === 'ArrowDown' || e.code === 'KeyS') { tSetSel(tSel + 1); e.preventDefault(); }
  else if (e.code === 'ArrowUp' || e.code === 'KeyW') { tSetSel(tSel - 1); e.preventDefault(); }
  else if (e.code === 'Enter' || e.code === 'Space') { e.preventDefault(); (TMENU[tSel] || TMENU[0]).click(); }
  else if (e.code === 'KeyO') $('bOnline').click(); else if (e.code === 'KeyK') $('bCruise').click(); else if (e.code === 'KeyG') $('bGarageT').click(); else if (e.code === 'KeyL') $('bLot').click(); else if (e.code === 'KeyC') ctrlOpen(true);
});
addEventListener('mousemove', e => { const t = $('title'); t.style.setProperty('--mx', (e.clientX / innerWidth - 0.5).toFixed(3)); t.style.setProperty('--my', (e.clientY / innerHeight - 0.5).toFixed(3)); });
(function () {
  const sv = G.save, id = G.save.car in CARS ? G.save.car : 'bulldog', sp = CARS[id], all = Object.values(CARS).filter(c => !c.police);
  const mx = f => Math.max(...all.map(f)), norm = (f, lo) => Math.max(0.08, (f(sp) - lo) / (mx(f) - lo));
  $('ccName').textContent = sp.name; $('ccCls').textContent = sp.cls;
  const rows = [['SPEED', norm(c => c.topSpeed, 30)], ['ACCEL', norm(c => c.power / c.mass, 40)], ['GRIP', norm(c => c.mu, 0.7)], ['DRIFT', norm(c => c.muR / c.mu * (c.drive.r), 0.7)]];
  $('ccBars').innerHTML = rows.map(([n, v], i) => `<div class="row">${n}<div><i style="--w:${(v * 100).toFixed(0)}%;--d:${2.8 + i * 0.12}s"></i></div></div>`).join('');
  const stats = [['cash', 'CASH', sv.cash, '$'], ['', 'TOTAL DRIFT', sv.stats.drift || 0, ''], ['', 'CHIPS', (sv.tokens || []).length, ''], ['', 'ESCAPES', sv.stats.escapes || 0, '']];
  $('tstats').innerHTML = stats.map(([c, l], i) => `<div class="st ${c}" style="animation-delay:${2.5 + i * 0.08}s"><small>${l}</small><b data-i="${i}">0</b></div>`).join('');
  setTimeout(() => { const t0 = performance.now(), els = [...document.querySelectorAll('#tstats b')]; (function tick(now) { const k = Math.min(1, (now - t0) / 1400), e = 1 - Math.pow(1 - k, 4); els.forEach((el, i) => el.textContent = stats[i][3] + Math.round(stats[i][2] * e).toLocaleString()); if (k < 1) requestAnimationFrame(tick); })(t0); }, 2600);
  const news = [['NEON COAST NEWS', 'Mystery driver seen drifting the Frost Pass at 180 km/h'], ['AIRFIELD', 'Runway Rocket jump record still unclaimed'], ['POLICE', 'Interceptor units deployed after string of bank jobs'], ['DRIFT PARK', 'Double points all night on the east circuit'], ['MARKET', 'Velox R and Furia V12 now in stock at the garage'], ['WEATHER', 'Storms rolling in off the harbor later tonight'], ['HARBOR', 'Fireworks over the piers every night after dark']];
  const html = news.map(n => `<span><b>${n[0]}</b>${n[1]}</span>`).join(''); $('ticker').innerHTML = html + html;
  tSetSel(0);
})();
$('logo').innerHTML = $('logo').innerHTML.split('<br>').map((w, wi) => [...w].map((ch, i) => `<span style="--i:${wi * 5 + i}">${ch}</span>`).join('')).join('<br>');
$('bLot').onclick = () => G.startLot();
$('mutebtn').textContent = G.save.set.muted ? '🔇' : '🔊';
addEventListener('beforeunload', writeSave);
document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode !== 'title' && !G.paused && !G.garageOpen) togglePause(); });
G.togglePause = togglePause;
// title backdrop: the real Neon Coast (built once, reused when you start Free Roam)
(function () {
  G.titleObjs = [];
  const id = G.save.car in CARS ? G.save.car : 'bulldog', rec = G.save.cars[id] || {}; const m = DH.buildCarMesh(CARS[id], { paint: rec.paint || CARS[id].colors[0], rim: rec.rim, rimColor: rec.rimColor, neon: rec.neon || null });
  if (!m.isModel) m.root.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(m.root); G.titleObjs.push(m.root); G.titleCar = m; G.titleCarId = id;
  setTimeout(() => { G.world = G.titleWorld = DH.buildCity(G); }, 30);
  // real car models stream in after boot: swap them onto the title car / player car
  DH.onCarModels(() => {
    const tc = G.titleCar;
    if (tc && !G.titleCleared && DH.carTemplates[G.titleCarId]) { const r = G.save.cars[G.titleCarId] || {}, m2 = DH.buildCarMesh(CARS[G.titleCarId], { paint: r.paint || CARS[G.titleCarId].colors[0], rim: r.rim, rimColor: r.rimColor, neon: r.neon || null });
      scene.remove(tc.root); scene.add(m2.root); G.titleObjs[G.titleObjs.indexOf(tc.root)] = m2.root; G.titleCar = m2; }
    const P = G.player;
    if (P && !P.mesh.isModel && DH.carTemplates[P.id]) { scene.remove(P.mesh.root); const m2 = G.makeCarMesh(P.id, P.rec); scene.add(m2.root); P.mesh = m2; P.tails = tailSpots(m2); P.flames = addFlames(m2, P.tails, P.phys); }
    if (G.garageOpen && DH.garageRebuild) DH.garageRebuild();
  });
})();
G.clearTitle = function () { G.titleCleared = true; G.titleObjs.forEach(o => scene.remove(o)); camera.clearViewOffset(); camera.updateProjectionMatrix(); };
const _startLot = G.startLot, _startCity = G.startCity;
G.startLot = function () { G.clearTitle(); _startLot(); };
G.startCity = function () { G.clearTitle(); _startCity(); };
// how boxed-in the car is (0 open road .. 1 street canyon / tunnel): share of 8 directions with a wall within 24 m, for the echo
const _encl = { t: 0, v: 0, list: [] };
function enclosure(ph) {
  _encl.t -= 1; if (_encl.t > 0) return _encl.v; _encl.t = 10;   // every 10 frames is plenty
  const L = _encl.list; L.length = 0; G.world.statics(ph.x, ph.z, 24, L); let hit = 0;
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, dx = Math.sin(a), dz = Math.cos(a);
    for (const b of L) { if (b.kind !== 'wall' && b.kind !== 'bld' && b.kind !== 'building') continue; let found = false;
      for (let r = 4; r <= 24; r += 4) { const x = ph.x + dx * r, z = ph.z + dz * r; if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) { found = true; break; } }
      if (found) { hit++; break; } } }
  _encl.v = hit / 8; return _encl.v;
}
// traffic going past close and fast gets a whoosh, panned left/right
function passBys(ph) {
  const T = G.traffic; if (!T || !T.cars) return; const sy = Math.sin(ph.yaw), cy = Math.cos(ph.yaw);
  for (const c of T.cars) {
    const dx = c.x - ph.x, dz = c.z - ph.z, d2 = dx * dx + dz * dz; if (d2 > 100) { c._near = false; continue; }
    const rv = Math.hypot(c.vx - ph.vx, c.vz - ph.vz); if (c._near || rv < 14) continue; c._near = true;
    A.passBy(clamp(rv / 60, 0.05, 0.4) * (1 - Math.sqrt(d2) / 12), clamp((dx * cy - dz * sy) / 6, -1, 1), rv);
  }
}
// ---- career: ten goals in order, each paying out and unlocking the next; the current one sits under the cash readout
const CAREER = [
  ['STREET ROOKIE', 'Win a street race', s => s.n.race || 0, 1, 1000],
  ['COURIER', 'Finish 2 deliveries', s => s.n.deliv || 0, 2, 1500],
  ['SLIPPERY', 'Escape a police chase', () => G.save.stats.escapes || 0, 1, 2000],
  ['SIDEWAYS', 'Drift 25,000 points in total', () => G.save.stats.drift || 0, 25000, 2500],
  ['WHEELMAN', 'Pull off a getaway', s => s.n.getaway || 0, 1, 3000],
  ['AIRTIME', 'Land 5 stunt jumps', () => G.save.stats.jumps || 0, 5, 3500],
  ['DRIFT KING', 'Win 2 drift challenges', s => s.n.drift || 0, 2, 4500],
  ['FAST & LOOSE', 'Win 4 street races', s => s.n.race || 0, 4, 6000],
  ['MOST WANTED', 'Escape the police 4 times', () => G.save.stats.escapes || 0, 4, 8000],
  ['LEGEND OF NEON COAST', 'Pull off 3 getaways', s => s.n.getaway || 0, 3, 15000]
];
G.careerTick = function () {
  const cs = G.save.career || (G.save.career = { step: 0, n: {} }), el = $('career'); if (!el) return;
  if (G.cruise || cs.step >= CAREER.length) { el.style.display = cs.step >= CAREER.length && !G.cruise ? '' : 'none'; if (cs.step >= CAREER.length) el.innerHTML = '<b>CAREER COMPLETE</b><small>LEGEND OF NEON COAST</small>'; return; }
  const [name, desc, f, goal, pay] = CAREER[cs.step], v = Math.min(goal, f(cs));
  if (v >= goal) { cs.step++; G.addCash(pay, 'CAREER: ' + name); G.msg('CAREER · ' + name, '#ffd23a', true); A.good && A.good(); G.saveNow && G.saveNow(); return G.careerTick(); }
  const html = `<b>CAREER ${cs.step + 1}/${CAREER.length} · ${name}</b><small>${desc} · ${goal > 100 ? v.toLocaleString() + ' / ' + goal.toLocaleString() : v + ' / ' + goal} · $${pay.toLocaleString()}</small>`;
  if (el._h !== html) { el.innerHTML = html; el._h = html; } el.style.display = '';
};
setInterval(() => { if (G.mode === 'city' && G.save) G.careerTick(); }, 1000);
function startReplay() {
  const B = (G.rbuf || []).slice(); if (B.length < 30) return;
  G.replay = { B, t0: B[0].t, dur: B[B.length - 1].t - B[0].t, t: 0, a0: G.camYaw + 1.2 }; G.paused = true; document.body.classList.add('photo', 'replaying'); G.replayOffer = 0;
}
function endReplay() { if (!G.replay) return; G.replay = null; G.paused = false; document.body.classList.remove('photo', 'replaying'); G.camPos = null; }
function replayFrame(dt) {
  const R = G.replay; R.t += dt * 0.5; if (R.t >= R.dur) return endReplay();
  const T = R.t0 + R.t, B = R.B; let i = 1; while (i < B.length - 1 && B[i].t < T) i++;
  const a = B[i - 1], b = B[i], k = clamp((T - a.t) / ((b.t - a.t) || 1), 0, 1), st = Object.assign({}, k < 0.5 ? a : b);
  for (const f of ['x', 'y', 'z', 'heave']) if (typeof a[f] === 'number') st[f] = lerp(a[f], b[f], k);
  st.yaw = a.yaw + wrapPi(b.yaw - a.yaw) * k;
  G.player.mesh.sync(st);
  const ang = R.a0 + R.t * 0.45, rad = 8 + Math.sin(R.t * 0.7) * 2, cy = st.y + (st.heave || 0);
  camera.position.set(st.x + Math.sin(ang) * rad, Math.max(G.world.groundAt(st.x + Math.sin(ang) * rad, st.z + Math.cos(ang) * rad) + 0.8, cy + 1.6 + Math.sin(R.t * 0.5) * 1.2), st.z + Math.cos(ang) * rad);
  camera.lookAt(st.x, cy + 0.8, st.z);
}
addEventListener('keydown', e => { if (G.replay && e.code !== 'KeyV') endReplay(); });
// ---- smooth start: the loading screen (pure CSS, animates on the compositor even while scripts are busy) stays up until
// the city, car models and building sets have loaded and settled, then the shaders are compiled under it before it fades out
G.revealLoading = function (after) {
  const L = $('loading');
  try { renderer.compile(scene, camera); } catch (e) {}   // compile every material now, under the cover, not on the first visible frames
  G.cover = false;
  L.classList.add('done'); setTimeout(() => { L.classList.add('out'); setTimeout(() => { L.classList.remove('on', 'out', 'done', 'boot'); if (after) after(); }, 650); }, 250);
};
(function () {
  const L = $('loading'); if (!L.classList.contains('boot')) return;
  G.cover = true; const t0 = performance.now(); let calm = 0, prev = performance.now(), models = false; DH.onCarModels(() => { models = true; });
  // "settled" = the main thread has answered a 100 ms timer on time for 0.4 s straight (no big loading tasks running)
  (function poll() {
    const now = performance.now(), late = now - prev - 100; prev = now;
    if (parent !== window && (!window._dbgT || now - window._dbgT > 1000)) { window._dbgT = now; try { parent.postMessage({ dhBoot: [now | 0, !!G.titleWorld, models, DH.nyBusy, calm, late | 0] }, '*'); } catch (e) {} }   // load state for the host page (debugging embeds)
    calm = late < 45 ? calm + 1 : 0;
    const ready = G.titleWorld && models && !DH.nyBusy && calm >= 4 && now - t0 > 800 || now - t0 > 9000;
    if (!ready) { setTimeout(poll, 100); return; }
    G.revealLoading(); const t = $('title'); t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');   // replay the title intro now that it's visible
  })();
})();
requestAnimationFrame(frame);
DH.loaded = true;
})(window);
