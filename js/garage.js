// Drift Heist - garage: car selection, paint, wheels, upgrades, repair
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE, G = DH.G, CARS = DH.CARS, $ = id => document.getElementById(id), clamp = DH.clamp;
const gs = new THREE.Scene(); gs.background = new THREE.Color(0x15161a);
const gcam = new THREE.PerspectiveCamera(42, 1, 0.1, 100);

// ---- the workshop: a closed concrete-block room, lit by LED strips, with its own reflection probe ----
function tex(w, h, draw, rx, ry, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx || 1, ry || 1); t.anisotropy = 8; if (srgb) t.encoding = THREE.sRGBEncoding; return t;
}
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
function buildRoom() {
  const R = new THREE.Group(), W = 13, D = 13, H = 6.4; gs.add(R);
  const add = (geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; R.add(m); return m; };
  // polished concrete: mottled grey, fine aggregate, saw-cut joints every ~3.25 m
  const floorMap = tex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#74777b'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) { const x = rnd() * w, y = rnd() * h, r = 40 + rnd() * 160, gr = g.createRadialGradient(x, y, 0, x, y, r), d = rnd() < 0.5; gr.addColorStop(0, d ? 'rgba(40,40,45,0.10)' : 'rgba(200,200,205,0.07)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
    for (let i = 0; i < 26000; i++) { const v = rnd() < 0.5 ? 40 : 190; g.fillStyle = `rgba(${v},${v},${v + 4},${0.08 + rnd() * 0.14})`; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
    for (let i = 0; i < 5; i++) { const x = rnd() * w, y = rnd() * h, gr = g.createRadialGradient(x, y, 0, x, y, 30 + rnd() * 50); gr.addColorStop(0, 'rgba(20,18,15,0.25)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - 80, y - 80, 160, 160); }   // oil stains
    g.strokeStyle = 'rgba(30,30,32,0.75)'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 1); g.lineTo(w, 1); g.moveTo(1, 0); g.lineTo(1, h); g.stroke();
  }, 8, 8);
  const floorMat = new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.32, metalness: 0.0, envMapIntensity: 0.9 });
  const floor = add(new THREE.PlaneGeometry(W * 2, D * 2), floorMat, 0, 0, 0); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  // painted bay lines (slightly worn)
  const lineMat = new THREE.MeshStandardMaterial({ color: 0xc4a21e, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -1 });
  for (const x of [-3.6, 3.6]) { const l = add(new THREE.PlaneGeometry(0.12, 18), lineMat, x, 0.004, -2); l.rotation.x = -Math.PI / 2; l.receiveShadow = true; }
  // concrete-block walls with a dark wainscot and a hazard stripe
  const wallMap = tex(1024, 1024, (g, w, h) => {
    const bw = w / 16, bh = h / 32;   // 0.4 x 0.2 m blocks over 6.4 m
    for (let r = 0; r < 32; r++) for (let c = -1; c < 17; c++) { const x = c * bw + (r % 2) * bw / 2, s = 182 + rnd() * 14; g.fillStyle = `rgb(${s},${s + 2},${s + 5})`; g.fillRect(x, r * bh, bw, bh); for (let k = 0; k < 18; k++) { g.fillStyle = `rgba(90,90,95,${rnd() * 0.12})`; g.fillRect(x + rnd() * bw, r * bh + rnd() * bh, 2, 2); } }
    g.strokeStyle = '#8f9297'; g.lineWidth = 3; for (let r = 0; r <= 32; r++) { g.beginPath(); g.moveTo(0, r * bh); g.lineTo(w, r * bh); g.stroke(); for (let c = -1; c < 17; c++) { const x = c * bw + (r % 2) * bw / 2; g.beginPath(); g.moveTo(x, r * bh); g.lineTo(x, r * bh + bh); g.stroke(); } }
    const wy = h - h * 1.1 / 6.4; g.fillStyle = 'rgba(48,52,58,0.94)'; g.fillRect(0, wy, w, h - wy);
    g.save(); g.beginPath(); g.rect(0, wy - 22, w, 22); g.clip(); g.fillStyle = '#e0b419'; g.fillRect(0, wy - 22, w, 22); g.fillStyle = '#1b1b1d'; for (let x = -40; x < w + 40; x += 44) { g.beginPath(); g.moveTo(x, wy); g.lineTo(x + 22, wy); g.lineTo(x + 44, wy - 22); g.lineTo(x + 22, wy - 22); g.fill(); } g.restore();
  }, 1, 1);
  const mkWall = (len, x, z, ry) => { const t = wallMap.clone(); t.needsUpdate = true; t.repeat.set(len / 6.4, 1); const m = add(new THREE.PlaneGeometry(len, H), new THREE.MeshStandardMaterial({ map: t, roughness: 0.92 }), x, H / 2, z, ry); m.receiveShadow = true; return m; };
  mkWall(W * 2, 0, -D, 0); mkWall(W * 2, 0, D, Math.PI); mkWall(D * 2, -W, 0, Math.PI / 2); mkWall(D * 2, W, 0, -Math.PI / 2);
  // ceiling, steel beams, LED strip lights
  const ceil = add(new THREE.PlaneGeometry(W * 2, D * 2), new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.9 }), 0, H, 0); ceil.rotation.x = Math.PI / 2;
  const steel = new THREE.MeshStandardMaterial({ color: 0x5b6068, roughness: 0.5, metalness: 0.7 });
  for (let z = -D + 2; z < D; z += 4) add(new THREE.BoxGeometry(W * 2, 0.35, 0.18), steel, 0, H - 0.18, z);
  const led = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xf4f7ff, emissiveIntensity: 3.2 }), housing = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.4, metalness: 0.6 });
  for (const x of [-6, -2, 2, 6]) for (const z of [-7, 0, 7]) { add(new THREE.BoxGeometry(0.28, 0.06, 3.2), housing, x, H - 0.55, z); add(new THREE.BoxGeometry(0.2, 0.02, 3.1), led, x, H - 0.59, z); }
  // roller door on the back wall
  const doorMap = tex(256, 512, (g, w, h) => { for (let y = 0; y < h; y += 32) { const gr = g.createLinearGradient(0, y, 0, y + 32); gr.addColorStop(0, '#c3c8cf'); gr.addColorStop(0.5, '#a6acb4'); gr.addColorStop(0.92, '#8c939b'); gr.addColorStop(1, '#565b62'); g.fillStyle = gr; g.fillRect(0, y, w, 32); } }, 1, 1);
  add(new THREE.PlaneGeometry(7, 4.6), new THREE.MeshStandardMaterial({ map: doorMap, roughness: 0.45, metalness: 0.55 }), 0, 2.3, -D + 0.04);
  for (const x of [-3.6, 3.6]) add(new THREE.BoxGeometry(0.2, 4.8, 0.2), steel, x, 2.4, -D + 0.1);
  add(new THREE.BoxGeometry(7.6, 0.5, 0.5), steel, 0, 4.85, -D + 0.25);
  // tool chests (red, with drawer seams), workbench + pegboard, tyre stacks, drums
  const drawers = tex(256, 256, (g, w, h) => { g.fillStyle = '#a3141b'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 42) { g.fillStyle = '#5e0a0e'; g.fillRect(0, y, w, 3); g.fillStyle = '#c9ccd1'; g.fillRect(w * 0.2, y + 14, w * 0.6, 7); } }, 1, 1);
  const chestMat = new THREE.MeshStandardMaterial({ map: drawers, roughness: 0.3, metalness: 0.35 }), chestTop = new THREE.MeshStandardMaterial({ color: 0x24262a, roughness: 0.5, metalness: 0.4 });
  for (const [x, z] of [[W - 0.45, -5.2], [W - 0.45, -3.9]]) { const c = add(new THREE.BoxGeometry(0.8, 1.05, 1.2), [chestTop, chestTop, chestTop, chestTop, chestMat, chestTop], x, 0.55, z, -Math.PI / 2); c.castShadow = true; add(new THREE.BoxGeometry(0.75, 0.6, 1.15), [chestTop, chestTop, chestTop, chestTop, chestMat, chestTop], x, 1.4, z, -Math.PI / 2); }
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.7 });
  add(new THREE.BoxGeometry(0.8, 0.07, 3.2), wood, W - 0.45, 0.95, 2.5); for (const z of [1.05, 3.95]) add(new THREE.BoxGeometry(0.7, 0.92, 0.06), steel, W - 0.45, 0.46, z);
  const peg = tex(512, 256, (g, w, h) => { g.fillStyle = '#8b7355'; g.fillRect(0, 0, w, h); g.fillStyle = '#4a3c2c'; for (let y = 8; y < h; y += 16) for (let x = 8; x < w; x += 16) g.fillRect(x, y, 3, 3); g.fillStyle = '#2b2e33'; for (let i = 0; i < 14; i++) { const x = 30 + i * 33, l = 60 + (i * 37 % 70); g.fillRect(x, 40, 7, l); g.beginPath(); g.arc(x + 3.5, 40, 9, 0, Math.PI * 2); g.fill(); } g.fillStyle = '#c4161c'; g.fillRect(40, 190, 160, 34); g.fillStyle = '#d8b21a'; g.fillRect(300, 180, 120, 44); }, 1, 1);
  add(new THREE.PlaneGeometry(3.2, 1.6), new THREE.MeshStandardMaterial({ map: peg, roughness: 0.85 }), W - 0.03, 1.95, 2.5, -Math.PI / 2);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.85 }), tyreGeo = new THREE.TorusGeometry(0.33, 0.14, 12, 28);
  for (const [x, z, n] of [[-W + 0.7, -D + 0.8, 4], [-W + 1.75, -D + 0.8, 3], [W - 0.8, D - 0.9, 4]]) for (let i = 0; i < n; i++) { const t = add(tyreGeo, rubber, x, 0.14 + i * 0.28, z); t.rotation.x = Math.PI / 2; t.rotation.z = i * 0.7; t.castShadow = true; }
  const drumMat = new THREE.MeshStandardMaterial({ color: 0x1f4fa0, roughness: 0.4, metalness: 0.5 });
  for (const [x, z] of [[-W + 0.6, 4.5], [-W + 0.6, 5.3]]) add(new THREE.CylinderGeometry(0.29, 0.29, 0.88, 20), drumMat, x, 0.44, z).castShadow = true;
  // two-post lift on the left wall
  for (const z of [-2.2, 2.2]) add(new THREE.BoxGeometry(0.35, 4.2, 0.35), new THREE.MeshStandardMaterial({ color: 0x2f6fd6, roughness: 0.4, metalness: 0.5 }), -W + 1.2, 2.1, z);
  add(new THREE.BoxGeometry(0.4, 0.3, 4.75), steel, -W + 1.2, 4.1, 0);
  // neon sign on the side wall (the one splash of brand colour)
  const sign = tex(1024, 256, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.font = 'bold 150px Orbitron, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = '#ff2d95'; g.shadowBlur = 30; g.fillStyle = '#ff5fb0'; g.fillText('DRIFT HEIST', w / 2, h / 2 + 6); g.shadowBlur = 0; g.fillStyle = '#ffd6ec'; g.fillText('DRIFT HEIST', w / 2, h / 2 + 6); }, 1, 1);
  add(new THREE.PlaneGeometry(4.4, 1.1), new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: sign, emissiveIntensity: 2.2, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), -W + 0.05, 4.6, -6.5, Math.PI / 2);
  // turntable: diamond plate with a brushed steel lip
  const plate = tex(256, 256, (g, w, h) => { g.fillStyle = '#7d8289'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 32) for (let x = 0; x < w; x += 32) { const o = (y / 32) % 2 ? 16 : 0; g.save(); g.translate(x + o + 8, y + 8); g.rotate(((x + y) / 32) % 2 ? 0.6 : -0.6); g.fillStyle = '#a9aeb5'; g.fillRect(-9, -2.5, 18, 5); g.fillStyle = '#5c6067'; g.fillRect(-9, 2.5, 18, 1.5); g.restore(); } }, 10, 10, true);
  const tt = add(new THREE.CylinderGeometry(3.4, 3.45, 0.06, 72), [new THREE.MeshStandardMaterial({ color: 0x9aa0a7, roughness: 0.3, metalness: 0.9 }), new THREE.MeshStandardMaterial({ map: plate, roughness: 0.42, metalness: 0.75 }), steel], 0, -0.028, 0); tt.receiveShadow = true;
  // light: soft ambient bounce, one shadowing overhead spot, cool fill from the strips, a pink kiss from the sign
  R.add(new THREE.HemisphereLight(0xe8eeff, 0x3a3633, 0.55));
  const spot = new THREE.SpotLight(0xffffff, 2.2, 22, 0.75, 0.7, 1.2); spot.position.set(0.5, H - 0.6, 1.5); spot.target.position.set(0, 0, 0); spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.bias = -0.0004; spot.shadow.camera.near = 1; spot.shadow.camera.far = 14; R.add(spot, spot.target);
  for (const [x, z] of [[-5, -5], [5, 5], [5, -6], [-5, 6]]) { const l = new THREE.PointLight(0xf2f5ff, 0.45, 16, 1.6); l.position.set(x, H - 1, z); R.add(l); }
  const pink = new THREE.PointLight(0xff2d95, 0.8, 9, 2); pink.position.set(-W + 1, 4.4, -6.5); R.add(pink);
  R.userData.env = null; gs.userData.room = R;
  return pink;
}
// the car reflects the room, not the outdoor sky: one PMREM capture of the empty room from roughly bonnet height
function roomEnv() {
  if (gs.userData.env) return gs.userData.env;
  // the capture packs HDR as RGBE, so blended (transparent/additive) surfaces would corrupt it: leave them out
  const R = gs.userData.room, pm = new THREE.PMREMGenerator(G.renderer), hid = []; R.position.y = -1.1; gs.environment = null;
  R.traverse(o => { if (o.isMesh && o.visible && [].concat(o.material).some(m => m.transparent || m.blending !== THREE.NormalBlending)) { o.visible = false; hid.push(o); } });
  gs.userData.env = pm.fromScene(gs, 0.02, 0.1, 60).texture; R.position.y = 0; hid.forEach(o => o.visible = true); pm.dispose(); return gs.userData.env;
}
const p1 = buildRoom();
let S = null, ang = 0.6, drag = false, mesh = null, tab = 'cars';
const UPS = [['engine', 'ENGINE', 'More power & drive force', 1800], ['tires', 'TIRES', 'More grip', 1400], ['brakes', 'BRAKES', 'Shorter stopping', 1000], ['susp', 'SUSPENSION', 'Less body roll', 1200], ['nitro', 'NITRO', 'Bigger tank & kick', 1600]];
const NEON = [null, '#ff2d95', '#00e5ff', '#7dff9a', '#ffd23a', '#7a3cff', '#ff3b4a'];
const RIMS = ['#c9ced6', '#ffd23a', '#ff2d95', '#00e5ff', '#222222', '#ff6a00', '#7dff9a'];
const recOf = id => G.save.cars[id] || (G.save.cars[id] = { paint: CARS[id].colors[0], rim: CARS[id].rim, rimColor: '#c9ced6', neon: null, up: { engine: 0, tires: 0, brakes: 0, susp: 0, nitro: 0 }, dmg: { f: 0, r: 0, l: 0, rt: 0 } });
const owned = id => !!(G.save.cars[id] && G.save.cars[id].owned) || id === 'bulldog' || id === G.save.car;

DH.garageRebuild = () => rebuild(); DH.garageScene = gs;
function rebuild() {
  if (mesh) { gs.remove(mesh.root); }
  const rec = recOf(S.car); mesh = G.makeCarMesh(S.car, rec); mesh.root.position.set(0, 0, 0); gs.add(mesh.root); G.applyDentsFromDamage(mesh, rec.dmg, CARS[S.car]); mesh.sync({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, flip: 0, pitchS: 0, rollS: 0, heave: 0, steer: 0, wheelRot: 0 });
}
const bar = (n, v) => `<div class="stat"><span>${n}</span><div class="b"><i style="width:${clamp(v, 0, 1) * 100}%"></i></div></div>`;
function health(id) { const d = recOf(id).dmg; return clamp(1 - (d.f * 0.4 + d.r * 0.25 + d.l * 0.175 + d.rt * 0.175) * 1.25, 0, 1); }
function render() {
  const el = $('gpanel'), cash = G.save.cash, id = S.car, sp = CARS[id], rec = recOf(id);
  let h = `<h2>GARAGE</h2><div class="orb" style="color:#7dff9a;font-size:18px">$${cash.toLocaleString()}</div><div class="tabs">` + ['cars', 'paint', 'wheels', 'upgrades', 'repair'].map(t => `<div class="tab ${t === tab ? 'on' : ''}" data-t="${t}">${t.toUpperCase()}</div>`).join('') + '</div>';
  if (tab === 'cars') {
    for (const k of ['bulldog', 'vireo', 'rhino', 'courier', 'velox', 'aero', 'furia']) { const c = CARS[k], o = owned(k); h += `<div class="item ${k === id ? 'sel' : ''}" data-car="${k}"><div><div class="n">${c.name}</div><div class="d">${c.cls} · ${c.desc}</div></div><div class="p">${o ? (G.save.car === k ? 'DRIVING' : 'OWNED') : '$' + c.price.toLocaleString()}</div></div>`; }
    h += bar('SPEED', sp.topSpeed / 85) + bar('ACCEL', (sp.power / sp.mass) / 230) + bar('GRIP', (sp.mu - 0.8) / 0.6) + bar('WEIGHT', sp.mass / 2400) + bar('OFF-ROAD', sp.adapt);
    if (DH.carModelCredit(id)) h += `<div class="d" style="margin:6px 0;opacity:.6;font-size:10px">3D MODEL · ${DH.carModelCredit(id)}</div>`;
    h += owned(id) ? (G.save.car === id ? '' : `<button class="btn" id="gSel">DRIVE THIS CAR</button>`) : `<button class="btn" id="gBuy" ${cash < sp.price ? 'disabled' : ''}>BUY · $${sp.price.toLocaleString()}</button>`;
  } else if (tab === 'paint') {
    h += '<div class="d" style="margin:6px 0">BODY COLOR</div><div class="sw">' + DH.PAINTS.map(c => `<i style="background:${c}" class="${rec.paint === c ? 'sel' : ''}" data-paint="${c}"></i>`).join('') + `</div><div style="margin:6px 0"><input type="color" id="gCol" value="${rec.paint}" style="width:100%;height:34px;border:0;background:none"></div>`;
    h += '<div class="d" style="margin:10px 0 4px">UNDERGLOW</div><div class="sw">' + NEON.map(c => `<i style="background:${c || '#222'};${c ? '' : 'position:relative'}" class="${rec.neon === c ? 'sel' : ''}" data-neon="${c || ''}"></i>`).join('') + '</div><div class="d">Painting is free here. Spray shops around town cost $100 and shake the cops.</div>';
  } else if (tab === 'wheels') {
    h += '<div class="d">RIM STYLE</div>' + ['disc', 'spoke', 'mesh', 'twin', 'ystar'].map(s => `<div class="item ${rec.rim === s ? 'sel' : ''}" data-rim="${s}"><div class="n">${s.toUpperCase()}</div></div>`).join('') + '<div class="d" style="margin-top:8px">RIM COLOR</div><div class="sw">' + RIMS.map(c => `<i style="background:${c}" class="${rec.rimColor === c ? 'sel' : ''}" data-rimc="${c}"></i>`).join('') + '</div>';
  } else if (tab === 'upgrades') {
    if (!owned(id)) h += '<div class="d">Buy this car first.</div>'; else for (const [k, n, d, base] of UPS) { const lv = rec.up[k], cost = base * (lv + 1) * (lv + 1) * 0.6 + base * 0.4 * (lv + 1); h += `<div class="item"><div><div class="n">${n} ${'●'.repeat(lv)}${'○'.repeat(3 - lv)}</div><div class="d">${d}</div></div>${lv >= 3 ? '<div class="p">MAX</div>' : `<button class="btn sm" data-up="${k}" data-cost="${Math.round(cost)}" ${cash < cost ? 'disabled' : ''}>$${Math.round(cost).toLocaleString()}</button>`}</div>`; }
  } else {
    const hp = health(id), cost = Math.round((1 - hp) * 1500);
    h += bar('BODY HEALTH', hp) + `<button class="btn" id="gRep" ${cost === 0 || cash < cost ? 'disabled' : ''}>${cost ? 'REPAIR · $' + cost : 'NO DAMAGE'}</button>`;
  }
  h += G.garageFromTitle ? `<button class="btn" id="gDrive" style="margin-top:14px">▶ DRIVE IN FREE ROAM</button><button class="btn" id="gExit">◀ BACK TO HOME</button>` : `<button class="btn" id="gExit" style="margin-top:14px">LEAVE GARAGE</button>`;
  h += `<div class="d" style="margin-top:6px;text-align:center">Drag to rotate the car</div>`;
  el.innerHTML = h;
  el.querySelectorAll('.tab').forEach(e => e.onclick = () => { tab = e.dataset.t; render(); });
  el.querySelectorAll('[data-car]').forEach(e => e.onclick = () => { S.car = e.dataset.car; rebuild(); render(); });
  const on = (sel, fn) => { const e = el.querySelector(sel); if (e) e.onclick = fn; };
  on('#gSel', () => { G.save.car = S.car; DH.audio.good(); render(); });
  on('#gBuy', () => { const p = CARS[S.car].price; if (G.save.cash >= p) { G.save.cash -= p; recOf(S.car).owned = true; G.save.car = S.car; DH.audio.good(); G.addCash(0); render(); } });
  el.querySelectorAll('[data-paint]').forEach(e => e.onclick = () => { rec.paint = e.dataset.paint; mesh.setPaint(rec.paint); render(); });
  const col = el.querySelector('#gCol'); if (col) col.oninput = () => { rec.paint = col.value; mesh.setPaint(col.value); };
  el.querySelectorAll('[data-neon]').forEach(e => e.onclick = () => { rec.neon = e.dataset.neon || null; mesh.setNeon(rec.neon); render(); });
  el.querySelectorAll('[data-rim]').forEach(e => e.onclick = () => { rec.rim = e.dataset.rim; rec.rimSet = true; mesh.setRim(rec.rim, rec.rimColor); render(); });
  el.querySelectorAll('[data-rimc]').forEach(e => e.onclick = () => { rec.rimColor = e.dataset.rimc; mesh.setRim(rec.rim, rec.rimColor); render(); });
  el.querySelectorAll('[data-up]').forEach(e => e.onclick = () => { const c = +e.dataset.cost; if (G.save.cash >= c) { G.save.cash -= c; rec.up[e.dataset.up]++; DH.audio.good(); G.addCash(0); render(); } });
  on('#gRep', () => { const c = Math.round((1 - health(id)) * 1500); if (G.save.cash >= c) { G.save.cash -= c; rec.dmg = { f: 0, r: 0, l: 0, rt: 0 }; mesh.resetDents(); DH.audio.good(); G.addCash(0); render(); } });
  on('#gExit', () => { if (G.garageFromTitle) { G.saveNow(); G.fade(() => location.reload()); } else close(); });
  on('#gDrive', () => { G.garageFromTitle = false; close(); });
}
function open() {
  if (G.garageOpen) return; G.garageOpen = true; S = { car: G.save.car }; tab = 'cars'; if (mesh) { gs.remove(mesh.root); mesh = null; } roomEnv(); rebuild(); render();
  $('hud').classList.remove('on'); $('garage').classList.add('on'); $('mutebtn').style.display = 'none'; G.hint(); G.keys = {}; DH.audio.click();
}
function close() {
  $('garage').classList.remove('on'); $('hud').classList.add('on'); $('mutebtn').style.display = ''; G.garageOpen = false;
  const w = G.world, id = G.save.car, h = w.home; G.spawnPlayer(id, h.x, h.z, h.yaw); G.player.phys.setDamage(recOf(id).dmg); G.applyDentsFromDamage(G.player.mesh, recOf(id).dmg, CARS[id]);
  G.saveNow(); G.addCash(0); G.missions && (G.missions.cd = 3);
}
G.openGarage = open;
addEventListener('mousedown', e => { if (G.garageOpen && !e.target.closest('#gpanel')) drag = true; }); addEventListener('mouseup', () => drag = false);
addEventListener('mousemove', e => { if (drag && G.garageOpen) ang -= e.movementX * 0.008; });
G.garageFrame = function (dt) {
  if (!drag) ang += dt * 0.35; const r = 9.5; gcam.position.set(Math.sin(ang) * r, 3.2, Math.cos(ang) * r); gcam.lookAt(0, 0.9, 0);
  const w = innerWidth, h = innerHeight; gcam.aspect = w / h; gcam.setViewOffset(w, h, -w * 0.12, 0, w, h); gcam.updateProjectionMatrix();
  p1.intensity = 0.75 + (Math.sin(G.time * 31) > 0.97 ? -0.3 : 0) + Math.sin(G.time * 2) * 0.05; G.time += dt;
  DH.audio.update(dt, { rpm: 0, throttle: 0, speed: 0, maxSpeed: 60, slipF: 0, slipR: 0, surf: 'asphalt', wheelSpin: 0, nitro: false, rain: 0, spec: CARS.bulldog, sirenVol: 0, sirenPan: 0, wanted: 0, airborne: false, engineVol: 0 });
  gs.environment = roomEnv(); G.post.render(gs, gcam, 0, 0, 0.3, 0, null, 1.1, 0.4);
};
})(window);
