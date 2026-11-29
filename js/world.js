// Drift Heist - Neon Coast: terrain, roads, buildings, props, ramps, collision data, maps
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE, sst = DH.sstep, lerp = DH.lerp, clamp = DH.clamp;
const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const HALF = 1500, CELL = 4, NC = 750, NN = 751;
const SURF_IDS = ['grass', 'asphalt', 'concrete', 'dirt', 'sand', 'water'];

DH.buildCity = function (G) {
  const scene = G.scene, R = rng(1337), world = { kind: 'city' }, grp = new THREE.Group(); scene.add(grp); world.group = grp;
  const GX = [-450, -300, -150, 0, 150, 300, 450], RW = 18;
  // drift park: open asphalt pad east of the coast highway with a painted drift circuit and skidpad
  const PARK = { x0: 742, x1: 902, z0: -690, z1: -270 }, SKID = { x: 823, z: -605, r: 27 };
  const inPark = (x, z) => x > PARK.x0 && x < PARK.x1 && z > PARK.z0 && z < PARK.z1;
  const TRACK_C = [[780, -322], [850, -320], [884, -352], [878, -402], [846, -432], [842, -474], [878, -510], [886, -565], [870, -640], [830, -672], [784, -664], [762, -622], [772, -568], [806, -532], [800, -484], [768, -446], [760, -384]];
  // sidewalk blocks: inside a city block (not on a road) the ground sits on a raised kerb
  const curbH = (x, z) => { if (x <= -450 || x >= 450 || z <= -450 || z >= 450) return 0; const gx = (x + 450) % 150, gz = (z + 450) % 150; const e = Math.min(gx - 9, 141 - gx, gz - 9, 141 - gz); return e <= 0 ? 0 : 0.15 * Math.min(1, e / 0.5); };
  const C = h => new THREE.Color(h);
  // expansion regions: Frost Peaks (north), Red Rock Desert + Airfield (east)
  const AF = { x0: 1290, x1: 1370, z0: -520, z1: 720 }, APRON = { x0: 1190, x1: 1290, z0: 90, z1: 400 };
  const inBox = (x, z, b, m) => x > b.x0 - (m || 0) && x < b.x1 + (m || 0) && z > b.z0 - (m || 0) && z < b.z1 + (m || 0);
  const boxM = (x, z, b, m) => Math.min(sst(b.x0 - m, b.x0, x), sst(b.x1 + m, b.x1, x), sst(b.z0 - m, b.z0, z), sst(b.z1 + m, b.z1, z));
  const seaF = (x, z) => Math.max((z - 600 - 300 * sst(930, 1010, x)) / 45, (-640 - x) / 45, (x - 1440) / 45, (-1440 - z) / 45);
  const desertK = (x, z) => sst(930, 1010, x) * (1 - sst(-880, -980, z));

  // ---------- base terrain height ----------
  function baseH(x, z) {
    let h = 0;
    const hm = sst(-470, -700, z) * sst(620, 520, x);
    if (hm > 0) { const n = 0.5 + 0.5 * (0.6 * Math.sin(x * 0.011 + 1.3) * Math.cos(z * 0.009 + 0.4) + 0.4 * Math.sin(x * 0.023 + z * 0.017 + 2)); h += hm * (8 + 30 * n); }
    const pz = 170 * sst(380, 680, x), pk = sst(-950 - pz, -1130 - pz, z);   // peaks start further north near the highway end
    if (pk > 0) { const n = 0.5 + 0.5 * (0.55 * Math.sin(x * 0.0072 + 0.4) * Math.cos(z * 0.0061 + 1.1) + 0.45 * Math.sin(x * 0.017 - z * 0.013 + 2.3)); h = lerp(h, 18 + 88 * n, pk); }
    const ds = desertK(x, z);
    if (ds > 0) {
      const flat = Math.max(boxM(x, z, AF, 50), boxM(x, z, APRON, 45)), dn = 2.2 + 2 * Math.sin(x * 0.021 + z * 0.013) * Math.sin(z * 0.017 - x * 0.006);
      const mesa = Math.min(26, Math.max(0, Math.sin(x * 0.0071 + 1.3) * Math.cos(z * 0.0063 + 0.6) - 0.5) * 110);
      h += ds * ((1 - flat) * (dn + mesa) + flat * 0.4);
    }
    const sea = seaF(x, z);
    if (sea > 0) h = lerp(h, -3.2, sst(0, 1, sea));
    return h;
  }
  // ---------- road network ----------
  const nodes = [], edges = [], nodeMap = {};
  function node(x, z) { const k = Math.round(x) + ',' + Math.round(z); if (nodeMap[k] == null) { nodeMap[k] = nodes.length; nodes.push({ x: Math.round(x), z: Math.round(z), edges: [] }); } return nodeMap[k]; }
  function densify(p, step) {
    const out = [p[0]];
    for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / step)); for (let k = 1; k <= n; k++) out.push({ x: lerp(a.x, b.x, k / n), z: lerp(a.z, b.z, k / n) }); }
    return out;
  }
  function catmull(c, step) {
    const out = [], idx = [];
    for (let i = 0; i < c.length - 1; i++) {
      const p0 = c[Math.max(0, i - 1)], p1 = c[i], p2 = c[i + 1], p3 = c[Math.min(c.length - 1, i + 2)], d = Math.hypot(p2.x - p1.x, p2.z - p1.z), n = Math.max(2, Math.ceil(d / step));
      idx.push(out.length);
      for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t; out.push({ x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3), z: 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3) }); }
    }
    idx.push(out.length); out.push({ x: c[c.length - 1].x, z: c[c.length - 1].z }); return { pts: out, idx };
  }
  function addEdge(pts, kind, w, speed, lanes) {
    const a = node(pts[0].x, pts[0].z), b = node(pts[pts.length - 1].x, pts[pts.length - 1].z), cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const e = { a, b, pts, cum, len: cum[cum.length - 1], kind, w, speed, lanes, id: edges.length }; edges.push(e); nodes[a].edges.push(e.id); nodes[b].edges.push(e.id); return e;
  }
  // grid
  for (const g of GX) for (let i = 0; i < GX.length - 1; i++) {
    addEdge(densify([{ x: g, z: GX[i] }, { x: g, z: GX[i + 1] }], 25), 'city', RW, 15, 1);
    addEdge(densify([{ x: GX[i], z: g }, { x: GX[i + 1], z: g }], 25), 'city', RW, 15, 1);
  }
  // dock roads out onto piers
  for (const x of [-300, -150, 0, 150, 300]) addEdge(densify([{ x, z: 450 }, { x, z: 700 }], 25), 'city', RW, 12, 1);
  // highway
  const HZ = [-920, -300, 150, 500, 920];
  for (let i = 0; i < HZ.length - 1; i++) addEdge(densify([{ x: 700, z: HZ[i] }, { x: 700, z: HZ[i + 1] }], 30), 'hwy', 34, 34, 3);
  for (const z of [-300, 150]) addEdge(densify([{ x: 450, z }, { x: 700, z }], 25), 'city', RW, 20, 1);
  // hill roads
  const hillRoads = [];
  function addHill(ctrl, kind, w, speed, splitCtrl, lanes) {
    const c = catmull(ctrl, 5), splits = [0].concat((splitCtrl || []).map(i => c.idx[i]), [c.pts.length - 1]);
    for (let s = 0; s < splits.length - 1; s++) { const e = addEdge(c.pts.slice(splits[s], splits[s + 1] + 1), kind, w, speed, lanes || 1); hillRoads.push(e); }
  }
  addHill([{ x: -300, z: -450 }, { x: -300, z: -540 }, { x: -345, z: -620 }, { x: -420, z: -680 }, { x: -500, z: -740 }, { x: -470, z: -820 }, { x: -390, z: -880 }, { x: -300, z: -900 }, { x: -230, z: -850 }], 'hill', 14, 16, [4]);
  addHill([{ x: 300, z: -450 }, { x: 300, z: -540 }, { x: 250, z: -640 }, { x: 160, z: -720 }, { x: 50, z: -770 }, { x: -60, z: -740 }, { x: -150, z: -790 }, { x: -230, z: -850 }], 'hill', 14, 16);
  addHill([{ x: 450, z: 450 }, { x: 520, z: 480 }, { x: 590, z: 540 }, { x: 650, z: 530 }, { x: 700, z: 500 }], 'dirt', 9, 0);
  addHill([{ x: -450, z: -450 }, { x: -520, z: -540 }, { x: -590, z: -620 }, { x: -560, z: -710 }, { x: -500, z: -740 }], 'dirt', 9, 0);
  addEdge(densify([{ x: 700, z: -300 }, { x: 750, z: -300 }], 17), 'city', RW, 12, 1);
  // Frost Pass: mountain touge from the summit loop over the peaks down to the north end of the coast highway
  addHill([{ x: -230, z: -850 }, { x: -200, z: -960 }, { x: -280, z: -1060 }, { x: -380, z: -1120 }, { x: -300, z: -1220 }, { x: -150, z: -1250 }, { x: -40, z: -1180 }, { x: 80, z: -1250 }, { x: 200, z: -1330 }, { x: 340, z: -1280 }, { x: 460, z: -1180 }, { x: 600, z: -1080 }, { x: 700, z: -920 }], 'hill', 13, 15, [5, 9]);
  // desert highway to the airfield, paved canyon loop back north, dune trail south
  addHill([{ x: 700, z: 150 }, { x: 820, z: 152 }, { x: 960, z: 146 }, { x: 1080, z: 150 }, { x: 1190, z: 150 }], 'hwy', 34, 34, null, 3);
  addHill([{ x: 1190, z: 150 }, { x: 1160, z: -150 }, { x: 1080, z: -420 }, { x: 990, z: -650 }, { x: 860, z: -800 }, { x: 700, z: -920 }], 'hill', 14, 18, [2]);
  addHill([{ x: 1190, z: 150 }, { x: 1120, z: 420 }, { x: 990, z: 600 }, { x: 850, z: 660 }, { x: 700, z: 500 }], 'dirt', 9, 0);
  const trackPts = (function () {   // closed Catmull-Rom loop
    const c = TRACK_C, out = [];
    for (let i = 0; i < c.length; i++) {
      const p0 = c[(i - 1 + c.length) % c.length], p1 = c[i], p2 = c[(i + 1) % c.length], p3 = c[(i + 2) % c.length], n = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 3);
      for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t, f = (a, b, cc, d) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3); out.push({ x: f(p0[0], p1[0], p2[0], p3[0]), z: f(p0[1], p1[1], p2[1], p3[1]) }); }
    }
    return out;
  })();
  world.nodes = nodes; world.edges = edges;

  // ---------- height raster (terrain + road cut) ----------
  const HR = new Float32Array(NN * NN), roadD = new Float32Array(NN * NN).fill(99), roadY = new Float32Array(NN * NN);
  for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) HR[j * NN + i] = baseH(-HALF + i * CELL, -HALF + j * CELL);
  const hillSeg = [];
  for (const e of hillRoads) {
    const ys = e.pts.map(p => baseH(p.x, p.z));
    for (let pass = 0; pass < 3; pass++) for (let i = 1; i < ys.length - 1; i++) { let s = 0, n = 0; for (let k = -8; k <= 8; k++) { const q = ys[clamp(i + k, 0, ys.length - 1)]; s += q; n++; } ys[i] = s / n; }
    for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i], 0.2);
    // flatten into junctions so roads meeting at a node share one height there
    const n1 = ys.length - 1, y0 = ys[0], y1 = ys[n1], L = e.cum[n1];
    for (let i = 1; i < n1; i++) { const a0 = sst(0, 22, e.cum[i]), a1 = sst(0, 22, L - e.cum[i]); ys[i] = lerp(y0, lerp(y1, ys[i], a1), a0); }
    // keep grades drivable (mountain cuts / fills instead of cliffs on the road)
    for (let it = 0; it < 3; it++) { for (let i = 1; i < n1; i++) { const g = 0.14 * (e.cum[i] - e.cum[i - 1]); ys[i] = clamp(ys[i], ys[i - 1] - g, ys[i - 1] + g); } for (let i = n1 - 1; i >= 1; i--) { const g = 0.14 * (e.cum[i + 1] - e.cum[i]); ys[i] = clamp(ys[i], ys[i + 1] - g, ys[i + 1] + g); } }
    e.ys = ys;
    // distance to each centreline segment, with the road height interpolated along it (no steps on slopes)
    for (let i = 0; i < e.pts.length - 1; i++) {
      const p = e.pts[i], q = e.pts[i + 1], sx = q.x - p.x, sz = q.z - p.z, l2 = sx * sx + sz * sz || 1, rr = 10;
      const ci = Math.round((p.x + HALF) / CELL), cj = Math.round((p.z + HALF) / CELL);
      for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
        const ii = ci + di, jj = cj + dj; if (ii < 0 || jj < 0 || ii >= NN || jj >= NN) continue;
        const cx = -HALF + ii * CELL, cz = -HALF + jj * CELL, t = clamp(((cx - p.x) * sx + (cz - p.z) * sz) / l2, 0, 1);
        const d = Math.hypot(cx - p.x - sx * t, cz - p.z - sz * t), k = jj * NN + ii; if (d < roadD[k]) { roadD[k] = d; roadY[k] = lerp(ys[i], ys[i + 1], t); }
      }
    }
  }
  for (let k = 0; k < HR.length; k++) if (roadD[k] < 40) { const e0 = 7 + Math.max(0, (roadD[k] - 1) * 0) , ww = clamp(Math.abs(HR[k] - roadY[k]) * 0.9, 10, 32); HR[k] = lerp(roadY[k], HR[k], sst(e0, e0 + ww, roadD[k])); }
  for (let j = 0; j < NN; j++) for (let i = 0; i < NN; i++) { const x = -HALF + i * CELL, z = -HALF + j * CELL; if (inBox(x, z, AF, 2) || inBox(x, z, APRON, 2)) HR[j * NN + i] = 0.4; }
  function heightAt(x, z) {
    const fx = clamp((x + HALF) / CELL, 0, NN - 1.001), fz = clamp((z + HALF) / CELL, 0, NN - 1.001), i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * NN + i;
    return (HR[k] * (1 - tx) + HR[k + 1] * tx) * (1 - tz) + (HR[k + NN] * (1 - tx) + HR[k + NN + 1] * tx) * tz;
  }
  // ---------- piers, ramps ----------
  const piers = [-300, -150, 0, 150, 300].map(x => ({ x0: x - 52.5, x1: x + 52.5, z0: 560, z1: 740, cx: x }));
  const ramps = [], jumps = [];
  function addRamp(r) { ramps.push(r); r.rad = DH.rampRadius(r); return r; }
  function addJump(name, x, z, yaw, len, h, gap, lh, big) {
    const s = Math.sin(yaw), c = Math.cos(yaw), L = addRamp({ x, z, yaw, len, wid: big ? 12 : 9, h });
    const ll = 14, d = len / 2 + gap + ll / 2, lx = x + s * d, lz = z + c * d;
    const Rr = addRamp({ x: lx, z: lz, yaw: yaw + Math.PI, len: ll, wid: 16, h: lh });
    const tx = x + s * (len / 2 + gap + 7), tz = z + c * (len / 2 + gap + 7);
    jumps.push({ name, x, z, yaw, gap, tx, tz, launch: L, land: Rr, id: jumps.length, dist: len / 2 + gap + 7 });
  }
  addJump('Plaza Kicker', 75, 128, Math.PI, 16, 3.4, 26, 2.0);
  addJump('Harbor Hop I', -262, 690, Math.PI / 2, 14, 3.6, 40, 2.2);
  addJump('Harbor Hop II', -112, 690, Math.PI / 2, 14, 3.6, 40, 2.2);
  addJump('Harbor Hop III', 188, 690, -Math.PI / 2, 14, 3.6, 40, 2.2);
  addJump('Field Jump S', 500, 110, Math.PI, 14, 3.0, 24, 1.8);
  addJump('Field Jump M', 540, 110, Math.PI, 16, 3.8, 40, 2.2);
  addJump('Field Jump L', 580, 110, Math.PI, 20, 5.0, 58, 2.6, true);
  addJump('Field Jump XL', 620, 110, Math.PI, 24, 6.2, 78, 3.0, true);
  addJump('Container Hop', -75, 522, Math.PI, 14, 3.2, 22, 1.8);
  addJump('Runway Rocket', 1352, 40, Math.PI, 24, 6.4, 85, 3.0, true);
  addJump('Dune Kicker', 1104, 444, -0.62, 16, 3.6, 34, 2.0);
  world.jumps = jumps; world.ramps = ramps;
  // extra shortcut ramps (small kickers)
  addRamp({ x: -225, z: 60, yaw: Math.PI / 2, len: 10, wid: 8, h: 1.2 });
  addRamp({ x: 375, z: 200, yaw: -Math.PI / 2, len: 10, wid: 8, h: 1.2 });
  addRamp({ x: -180, z: -640, yaw: 0.6, len: 18, wid: 10, h: 3.0 });
  addRamp({ x: 100, z: -650, yaw: 2.4, len: 18, wid: 10, h: 3.0 });

  world.groundAt = function (x, z) {
    let h = heightAt(x, z) + curbH(x, z);
    if (z > 555 && z < 745) for (let i = 0; i < 5; i++) { const p = piers[i]; if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) { if (h < 0) h = 0; break; } }
    let rh = 0;
    for (let i = 0; i < ramps.length; i++) { const r = ramps[i], dx = x - r.x, dz = z - r.z; if (dx * dx + dz * dz < r.rad * r.rad) { const v = DH.rampHeight(r, x, z); if (v > rh) rh = v; } }
    return h + rh;
  };

  // ---------- surface raster ----------
  const SR = new Uint8Array(NC * NC), NR = new Uint8Array(NC * NC);   // NR = no-tree zone
  const inCity = (x, z) => x > -459 && x < 459 && z > -459 && z < 459, inDocks = (x, z) => z >= 459 && z < 745 && x > -380 && x < 380;
  for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) {
    const x = -HALF + (i + 0.5) * CELL, z = -HALF + (j + 0.5) * CELL, h = baseH(x, z); let s = 0;
    if (h < -0.8) s = 5; else if (h < 0.4 && seaF(x, z) > 0) s = 4; else if (inCity(x, z) || inDocks(x, z)) s = 2; else if (desertK(x, z) > 0.5) s = 4;
    if (inBox(x, z, AF) || inBox(x, z, APRON)) s = 1;
    SR[j * NC + i] = s;
  }
  function stamp(arr, pts, half, id) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / 2));
      for (let k = 0; k <= n; k++) { const x = lerp(a.x, b.x, k / n), z = lerp(a.z, b.z, k / n), ci = Math.floor((x + HALF) / CELL), cj = Math.floor((z + HALF) / CELL), r = Math.ceil(half / CELL);
        for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const ii = ci + di, jj = cj + dj; if (ii < 0 || jj < 0 || ii >= NC || jj >= NC) continue; if (Math.hypot(-HALF + (ii + 0.5) * CELL - x, -HALF + (jj + 0.5) * CELL - z) <= half + 1.5) arr[jj * NC + ii] = id; } }
    }
  }
  for (const e of edges) { stamp(SR, e.pts, e.w / 2, e.kind === 'dirt' ? 3 : 1); stamp(NR, e.pts, e.w / 2 + 9, 1); }
  for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) { const x = -HALF + (i + 0.5) * CELL, z = -HALF + (j + 0.5) * CELL; if (inBox(x, z, AF, 30) || inBox(x, z, APRON, 30)) NR[j * NC + i] = 1; }
  for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) { const x = -HALF + (i + 0.5) * CELL, z = -HALF + (j + 0.5) * CELL; if (x > PARK.x0 - 12 && x < PARK.x1 + 24 && z > PARK.z0 - 30 && z < PARK.z1 + 10) { NR[j * NC + i] = 1; if (inPark(x, z)) SR[j * NC + i] = 1; } }
  for (const p of piers) for (let z = p.z0; z < p.z1; z += 2) for (let x = p.x0 + 1; x < p.x1; x += 2) { const ci = Math.floor((x + HALF) / CELL), cj = Math.floor((z + HALF) / CELL); if (SR[cj * NC + ci] !== 1) SR[cj * NC + ci] = 2; }
  world.surfaceAt = function (x, z) { const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL); if (i < 0 || j < 0 || i >= NC || j >= NC) return 'water'; return SURF_IDS[SR[j * NC + i]]; };

  // ---------- statics hash ----------
  const HASH = 32, hash = new Map(), solid = new Uint8Array(NC * NC); let stamp_ = 0;
  function addBox(x0, x1, z0, z1, kind, noSolid) {
    const b = { x0, x1, z0, z1, kind: kind || 'wall', _s: 0 };
    for (let gx = Math.floor(x0 / HASH); gx <= Math.floor(x1 / HASH); gx++) for (let gz = Math.floor(z0 / HASH); gz <= Math.floor(z1 / HASH); gz++) { const k = gx * 4096 + gz; let a = hash.get(k); if (!a) hash.set(k, a = []); a.push(b); }
    if (!noSolid) for (let z = z0; z <= z1 + 2; z += 2) for (let x = x0; x <= x1 + 2; x += 2) { const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL); if (i >= 0 && j >= 0 && i < NC && j < NC) solid[j * NC + i] = 1; }
    return b;
  }
  world.addBox = addBox;
  world.statics = function (x, z, r, out) {
    stamp_++;
    for (let gx = Math.floor((x - r) / HASH); gx <= Math.floor((x + r) / HASH); gx++) for (let gz = Math.floor((z - r) / HASH); gz <= Math.floor((z + r) / HASH); gz++) {
      const a = hash.get(gx * 4096 + gz); if (!a) continue;
      for (let i = 0; i < a.length; i++) { const b = a[i]; if (b._s !== stamp_ && x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) { b._s = stamp_; out.push(b); } }
    }
  };
  world.solidAt = (x, z) => { const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL); return i < 0 || j < 0 || i >= NC || j >= NC || solid[j * NC + i] === 1 || SR[j * NC + i] === 5; };
  world.losBlocked = function (x0, z0, x1, z1) { const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 5); for (let i = 1; i < n; i++) { const t = i / n; if (world.solidAt(lerp(x0, x1, t), lerp(z0, z1, t))) return true; } return false; };

  // ---------- textures ----------
  const tex = (c, rep) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.encoding = THREE.sRGBEncoding; return t; };
  // asphalt: aggregate noise, patch repairs, cracks, darker tyre tracks, worn paint
  function asphalt(g, S, base, rr) {
    g.fillStyle = base; g.fillRect(0, 0, S, S);
    for (let i = 0; i < S * S / 18; i++) { const v = 38 + rr() * 34 | 0; g.fillStyle = `rgba(${v},${v},${v + 3},0.55)`; g.fillRect(rr() * S, rr() * S, 1 + rr() * 1.6, 1 + rr() * 1.6); }
    for (let i = 0; i < 7; i++) { const x = rr() * S, y = rr() * S, w = 20 + rr() * 70, h = 20 + rr() * 90; g.fillStyle = rr() < 0.5 ? 'rgba(20,20,24,0.28)' : 'rgba(90,90,96,0.12)'; g.fillRect(x, y, w, h); }
    g.strokeStyle = 'rgba(12,12,14,0.55)'; g.lineWidth = 1.1;
    for (let i = 0; i < 9; i++) { let x = rr() * S, y = rr() * S; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (rr() - 0.5) * 30; y += (rr() - 0.5) * 30; g.lineTo(x, y); } g.stroke(); }
  }
  function roadTex(kind) {
    const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), rr = rng(kind.length * 97 + 5);
    if (kind === 'dirt') {
      g.fillStyle = '#6e5539'; g.fillRect(0, 0, S, S);
      for (let i = 0; i < 9000; i++) { const v = 70 + rr() * 60; g.fillStyle = `rgba(${v + 35},${v + 15},${v - 15},0.6)`; g.fillRect(rr() * S, rr() * S, 2, 2); }
      for (const u of [0.3, 0.7]) { const gr = g.createLinearGradient(u * S - 30, 0, u * S + 30, 0); gr.addColorStop(0, 'rgba(40,28,16,0)'); gr.addColorStop(0.5, 'rgba(40,28,16,0.45)'); gr.addColorStop(1, 'rgba(40,28,16,0)'); g.fillStyle = gr; g.fillRect(u * S - 30, 0, 60, S); }
      return tex(c);
    }
    asphalt(g, S, '#3b3c41', rr);
    const tracks = kind === 'city' ? [0.15, 0.36, 0.64, 0.85] : kind === 'hwy' ? [0.1, 0.25, 0.4, 0.6, 0.75, 0.9] : kind === 'hill' ? [0.25, 0.75] : [];
    for (const u of tracks) for (const o of [-0.045, 0.045]) { const gr = g.createLinearGradient((u + o) * S - 12, 0, (u + o) * S + 12, 0); gr.addColorStop(0, 'rgba(15,15,18,0)'); gr.addColorStop(0.5, 'rgba(15,15,18,0.28)'); gr.addColorStop(1, 'rgba(15,15,18,0)'); g.fillStyle = gr; g.fillRect((u + o) * S - 12, 0, 24, S); }
    const line = (u, w, col, dash, gap) => { g.fillStyle = col; if (!dash) g.fillRect(u * S - w / 2, 0, w, S); else for (let y = 0; y < S; y += dash + gap) g.fillRect(u * S - w / 2, y, w, dash); };
    const W = 'rgba(236,236,230,0.92)', Y = 'rgba(240,196,40,0.92)';
    if (kind === 'city') { line(0.035, 6, W); line(0.965, 6, W); line(0.488, 5, Y); line(0.512, 5, Y); line(0.26, 5, W, 64, 64); line(0.74, 5, W, 64, 64); }
    else if (kind === 'hwy') { line(0.025, 7, W); line(0.975, 7, W); line(0.49, 5, Y); line(0.51, 5, Y); for (const u of [0.18, 0.33, 0.67, 0.82]) line(u, 5, W, 80, 90); }
    else if (kind === 'hill') { line(0.05, 6, W); line(0.95, 6, W); line(0.5, 5, Y, 60, 70); }
    // worn paint
    for (let i = 0; i < 2600; i++) { const v = 40 + rr() * 20 | 0; g.fillStyle = `rgba(${v},${v},${v + 3},0.7)`; g.fillRect(rr() * S, rr() * S, 1.5, 1.5); }
    return tex(c);
  }
  const roadMats = {};
  for (const k of ['city', 'hwy', 'hill', 'dirt']) roadMats[k] = new THREE.MeshStandardMaterial({ map: roadTex(k), roughness: 0.88, metalness: 0.0, envMapIntensity: 0.25, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const plateTex = roadTex('plain'); plateTex.repeat.set(1 / 24, 1 / 24);
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.88, envMapIntensity: 0.25, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  roadMats.plain = plateMat;
  world.roadMats = roadMats; world.plateMat = plateMat;
  const tile = { city: 24, hwy: 30, hill: 28, dirt: 20 };
  // ---------- road meshes ----------
  (function () {
    const acc = {}; for (const k of ['city', 'hwy', 'hill', 'dirt']) acc[k] = { p: [], u: [], i: [] };
    for (const e of edges) {
      const a = acc[e.kind], pts = e.pts, base = a.p.length / 3, off = e.kind === 'city' ? 0.03 : e.kind === 'hwy' ? 0.04 : 0.06;
      for (let i = 0; i < pts.length; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[Math.min(pts.length - 1, i + 1)]; let tx = p1.x - p0.x, tz = p1.z - p0.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        const nx = -tz, nz = tx, hw = e.w / 2, p = pts[i], v = e.cum[i] / tile[e.kind];
        for (const s of [-1, 1]) { const x = p.x + nx * hw * s, z = p.z + nz * hw * s; a.p.push(x, (e.ys ? e.ys[i] : world.groundAt(x, z)) + off, z); a.u.push(s < 0 ? 0 : 1, v); }
        if (i > 0) { const b = base + i * 2; a.i.push(b - 2, b - 1, b, b - 1, b + 1, b); }
      }
    }
    for (const k in acc) { const a = acc[k], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(a.u, 2)); g.setIndex(a.i); g.computeVertexNormals(); const m = new THREE.Mesh(g, roadMats[k]); m.receiveShadow = true; grp.add(m); }
    // intersection plates
    const pp = [], pi = [], pu = [], cw = { p: [], u: [], i: [] }, sl = { p: [], u: [], i: [] }; let n = 0;
    for (const nd of nodes) {
      const ce = nd.edges.filter(i => edges[i].kind === 'city'); if (ce.length < 3) continue; const hw = RW / 2, y = 0.04;
      pp.push(nd.x - hw, y, nd.z - hw, nd.x + hw, y, nd.z - hw, nd.x - hw, y, nd.z + hw, nd.x + hw, y, nd.z + hw); pu.push(nd.x - hw, nd.z - hw, nd.x + hw, nd.z - hw, nd.x - hw, nd.z + hw, nd.x + hw, nd.z + hw); pi.push(n, n + 2, n + 1, n + 1, n + 2, n + 3); n += 4;
      // zebra crossings on every approach + stop line
      for (const ei of ce) {
        const e = edges[ei], q = e.a === nodes.indexOf(nd) ? e.pts[1] : e.pts[e.pts.length - 2], l = Math.hypot(q.x - nd.x, q.z - nd.z) || 1, dx = (q.x - nd.x) / l, dz = (q.z - nd.z) / l, nx = -dz, nz = dx;
        const quadD = (d0, d1, w0, w1, u0, u1, arr) => { const b = arr.p.length / 3; for (const [d, w, u, v] of [[d0, w0, u0, 0], [d0, w1, u1, 0], [d1, w0, u0, 1], [d1, w1, u1, 1]]) { arr.p.push(nd.x + dx * d + nx * w, 0.05, nd.z + dz * d + nz * w); arr.u.push(u, v); } arr.i.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); };
        quadD(hw + 0.6, hw + 4.4, -hw + 0.8, hw - 0.8, 0, 2, cw); quadD(hw + 5.0, hw + 5.5, 0.3, hw - 0.8, 0, 1, sl);
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(pu, 2)); g.setIndex(pi); g.computeVertexNormals(); const m = new THREE.Mesh(g, plateMat); m.receiveShadow = true; grp.add(m);
    const zc = document.createElement('canvas'); zc.width = 256; zc.height = 32; const zg = zc.getContext('2d'); for (let i = 0; i < 8; i++) { zg.fillStyle = 'rgba(238,238,232,0.9)'; zg.fillRect(i * 32 + 6, 0, 20, 32); } for (let i = 0; i < 500; i++) { zg.clearRect(Math.random() * 256, Math.random() * 32, 2, 2); }
    const decal = (arr, map, col) => { const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.Float32BufferAttribute(arr.p, 3)); g2.setAttribute('uv', new THREE.Float32BufferAttribute(arr.u, 2)); g2.setIndex(arr.i); g2.computeVertexNormals(); const mm = new THREE.Mesh(g2, new THREE.MeshStandardMaterial({ map, color: col || 0xffffff, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5, depthWrite: false })); mm.receiveShadow = true; mm.renderOrder = 1; grp.add(mm); };
    const zt = new THREE.CanvasTexture(zc); zt.wrapS = THREE.RepeatWrapping; decal(cw, zt); decal(sl, null, 0xe8e8e2);
  })();

  // ---------- terrain mesh ----------
  const _rock = new THREE.Color(0.42, 0.4, 0.4), _snow = new THREE.Color(0.9, 0.93, 0.98);
  (function () {
    const dc = document.createElement('canvas'); dc.width = dc.height = 128; const dg = dc.getContext('2d'); dg.fillStyle = '#c8c8c8'; dg.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 2600; i++) { const v = 150 + Math.random() * 105 | 0; dg.fillStyle = `rgb(${v},${v},${v})`; dg.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 3, 1 + Math.random() * 3); }
    const dt = new THREE.CanvasTexture(dc); dt.wrapS = dt.wrapT = THREE.RepeatWrapping; dt.repeat.set(50, 50); dt.anisotropy = 4; dt.encoding = THREE.sRGBEncoding;
    // terrain in 10x10 chunks on the physics grid so off-screen chunks are culled
    const terrMat = new THREE.MeshLambertMaterial({ vertexColors: true, map: dt }), CH = 15, CS = 2 * HALF / CH, cseg = NC / CH;
    for (let cj = 0; cj < CH; cj++) for (let ci = 0; ci < CH; ci++) {
      const g = new THREE.PlaneGeometry(CS, CS, cseg, cseg); g.rotateX(-Math.PI / 2); g.translate(-HALF + (ci + 0.5) * CS, 0, -HALF + (cj + 0.5) * CS);
      const p = g.attributes.position, col = new Float32Array(p.count * 3), nrm = g.attributes.normal, c = new THREE.Color(); let top = -99;
    for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i), h = heightAt(x, z), gi = Math.round((x + HALF) / CELL), gj = Math.round((z + HALF) / CELL), rd = roadD[clamp(gj, 0, NN - 1) * NN + clamp(gi, 0, NN - 1)]; p.setY(i, h - (rd < 9 ? 0.12 * clamp((9 - rd) / 3, 0, 1) : 0));
        const si = Math.floor((x + HALF) / CELL), sj = Math.floor((z + HALF) / CELL), s = SR[clamp(sj, 0, NC - 1) * NC + clamp(si, 0, NC - 1)], nz = 0.9 + 0.2 * Math.sin(x * 0.31) * Math.cos(z * 0.27);
        const dk = desertK(x, z);
        if (h < -0.5) c.setRGB(0.05, 0.14, 0.2); else if (s === 4 && dk > 0.3) { const m = sst(4, 16, h); c.setRGB(lerp(0.76, 0.58, m) * nz, lerp(0.53, 0.3, m) * nz, lerp(0.34, 0.2, m) * nz); } else if (s === 4) c.setRGB(0.72, 0.64, 0.46); else if (s === 2 && inDocks(x, z)) c.setRGB(0.3, 0.31, 0.37); else if (s === 2) c.setRGB(0.21, 0.22, 0.28); else if (s === 3) c.setRGB(0.42, 0.32, 0.2); else if (s === 1) c.setRGB(0.17, 0.17, 0.2);
        else { const k = clamp(h / 34, 0, 1); c.setRGB(lerp(0.2, 0.42, k) * nz, lerp(0.46, 0.4, k) * nz, lerp(0.12, 0.26, k) * nz); const rk = sst(38, 58, h), sn = sst(58, 74, h); c.lerp(_rock, rk * 0.7).lerp(_snow, sn); }
        const hx = heightAt(x + 2, z) - heightAt(x - 2, z), hz = heightAt(x, z + 2) - heightAt(x, z - 2), nl = Math.hypot(hx, 4, hz); nrm.setXYZ(i, -hx / nl, 4 / nl, -hz / nl); top = Math.max(top, h);
        col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
      }
        if (top < -1.4) { g.dispose(); continue; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.Mesh(g, terrMat); m.receiveShadow = true; grp.add(m);
    }
    const w = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshStandardMaterial({ color: 0x0b3a56, roughness: 0.12, metalness: 0.55, transparent: true, opacity: 0.94, envMapIntensity: 1.2 })); w.rotation.x = -Math.PI / 2; w.position.y = -1.2; grp.add(w); world.water = w;
    for (const pr of piers) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(pr.x1 - pr.x0, 3.2, pr.z1 - pr.z0), new THREE.MeshLambertMaterial({ color: 0x4b4e5a })); b.position.set(pr.cx, -1.6 + 0.0, (pr.z0 + pr.z1) / 2); b.receiveShadow = true; grp.add(b);
      const e = new THREE.Mesh(new THREE.BoxGeometry(pr.x1 - pr.x0, 0.12, 0.6), new THREE.MeshBasicMaterial({ color: 0xffc400 })); e.position.set(pr.cx, 0.07, pr.z1 - 0.5); grp.add(e);
    }
  })();
  for (const r of ramps) { const m = DH.rampMesh(r, '#3a3f55', '#ff2d95'); m.position.y = heightAt(r.x, r.z) + curbH(r.x, r.z); grp.add(m); }

  // ---------- buildings: facade styles ----------
  // each facade texture = 8 bays x 8 floors (24 m x 28 m); ORM map: G = roughness, B = metalness
  const LIT = [[255, 214, 150], [255, 232, 190], [190, 225, 255], [255, 243, 215], [255, 200, 160]];
  function facade(style, seed) {
    const S = 512, mk = () => { const c = document.createElement('canvas'); c.width = c.height = S; return c; }, A = mk(), E = mk(), O = mk();
    const g = A.getContext('2d'), e = E.getContext('2d'), o = O.getContext('2d'), rr = rng(seed);
    e.fillStyle = '#000'; e.fillRect(0, 0, S, S);
    const orm = (r, m, x, y, w, h) => { o.fillStyle = `rgb(0,${r * 255 | 0},${m * 255 | 0})`; o.fillRect(x, y, w, h); };
    const noise = (n, a, lo, hi) => { for (let i = 0; i < n; i++) { const v = lo + rr() * (hi - lo) | 0; g.fillStyle = `rgba(${v},${v},${v},${a})`; g.fillRect(rr() * S, rr() * S, 1 + rr() * 2, 1 + rr() * 2); } };
    const glassGrad = (x, y, w, h, top, bot) => { const gr = g.createLinearGradient(x, y, x + w * 0.3, y + h); gr.addColorStop(0, top); gr.addColorStop(1, bot); g.fillStyle = gr; g.fillRect(x, y, w, h); };
    const lightUp = (x, y, w, h, p) => {
      if (rr() > p) return; const c = LIT[rr() * LIT.length | 0], gr = e.createLinearGradient(0, y, 0, y + h);
      gr.addColorStop(0, `rgb(${c[0]},${c[1]},${c[2]})`); gr.addColorStop(1, `rgb(${c[0] * 0.45 | 0},${c[1] * 0.45 | 0},${c[2] * 0.45 | 0})`); e.fillStyle = gr; e.fillRect(x, y, w, h);
      if (rr() < 0.35) { e.fillStyle = 'rgba(0,0,0,0.6)'; for (let b = y + 2; b < y + h; b += 4) e.fillRect(x, b, w, 1.5); }
      else if (rr() < 0.5) { e.fillStyle = 'rgba(0,0,0,0.75)'; e.fillRect(x + w * (0.2 + rr() * 0.5), y + h * 0.4, w * 0.18, h * 0.6); }
    };
    if (style === 'glass') {
      const tint = [['#6d86a3', '#1d2a3a'], ['#7aa0a8', '#183036'], ['#8b95a8', '#232a38'], ['#6f7f99', '#141c2a']][seed % 4];
      g.fillStyle = '#868e98'; g.fillRect(0, 0, S, S); orm(0.4, 0.8, 0, 0, S, S);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const px = x * 64, py = y * 64;
        g.fillStyle = '#4d5560'; g.fillRect(px, py + 50, 64, 14); orm(0.5, 0.6, px, py + 50, 64, 14);
        glassGrad(px + 2, py + 1, 60, 48, tint[0], tint[1]); orm(0.06, 0.9, px + 2, py + 1, 60, 48);
        g.fillStyle = 'rgba(255,255,255,0.08)'; g.beginPath(); g.moveTo(px + 2, py + 1); g.lineTo(px + 30, py + 1); g.lineTo(px + 2, py + 30); g.fill();
        lightUp(px + 3, py + 2, 58, 46, 0.45);
      }
    } else if (style === 'office') {
      g.fillStyle = '#cfc9bd'; g.fillRect(0, 0, S, S); noise(9000, 0.25, 150, 220); orm(0.88, 0.0, 0, 0, S, S);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const px = x * 64, py = y * 64;
        g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(px, py, 3, 64);
        g.fillStyle = '#7a756c'; g.fillRect(px + 9, py + 9, 46, 38); orm(0.5, 0.4, px + 9, py + 9, 46, 38);
        glassGrad(px + 11, py + 11, 42, 34, '#4f6275', '#151d27'); orm(0.08, 0.7, px + 11, py + 11, 42, 34);
        g.fillStyle = '#7a756c'; g.fillRect(px + 31, py + 11, 2, 34);
        g.fillStyle = '#e6e1d6'; g.fillRect(px + 7, py + 47, 50, 4);
        g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(px + 7, py + 51, 50, 2);
        lightUp(px + 11, py + 11, 42, 34, 0.4);
      }
    } else if (style === 'brick') {
      const bc = [[138, 72, 52], [120, 64, 50], [150, 98, 70], [110, 80, 66]][seed % 4];
      g.fillStyle = '#b9ad9c'; g.fillRect(0, 0, S, S); orm(0.95, 0, 0, 0, S, S);
      for (let row = 0; row < S / 8; row++) for (let bx = -(row % 2) * 11; bx < S; bx += 22) { const k = 0.82 + rr() * 0.3; g.fillStyle = `rgb(${bc[0] * k | 0},${bc[1] * k | 0},${bc[2] * k | 0})`; g.fillRect(bx + 1, row * 8 + 1, 20, 6); }
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
        const px = x * 64, py = y * 64;
        g.fillStyle = '#d9d1c1'; g.fillRect(px + 15, py + 8, 34, 5); g.fillRect(px + 15, py + 51, 34, 4);
        g.fillStyle = '#ecebe6'; g.fillRect(px + 18, py + 13, 28, 38); orm(0.6, 0, px + 18, py + 13, 28, 38);
        glassGrad(px + 21, py + 16, 22, 32, '#4a5b6c', '#121821'); orm(0.08, 0.6, px + 21, py + 16, 22, 32);
        g.fillStyle = '#ecebe6'; g.fillRect(px + 31, py + 16, 2, 32); g.fillRect(px + 21, py + 30, 22, 2);
        lightUp(px + 21, py + 16, 22, 32, 0.38);
      }
    } else if (style === 'modern') {
      g.fillStyle = ['#3d4148', '#5a5e66', '#2f3238', '#6b6862'][seed % 4]; g.fillRect(0, 0, S, S); noise(4000, 0.15, 60, 120); orm(0.45, 0.5, 0, 0, S, S);
      for (let y = 0; y < 8; y++) {
        const py = y * 64; g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, py + 63, S, 1);
        glassGrad(0, py + 16, S, 32, '#5e7288', '#1a222c'); orm(0.06, 0.85, 0, py + 16, S, 32);
        for (let x = 0; x < S; x += 32) { g.fillStyle = '#25282d'; g.fillRect(x, py + 16, 3, 32); lightUp(x + 3, py + 17, 29, 30, 0.42); }
      }
    } else {  // warehouse: corrugated panels, clerestory windows
      const base = [[150, 158, 166], [168, 160, 146], [120, 134, 146], [158, 150, 150]][seed % 4];
      for (let x = 0; x < S; x += 8) { const k = (x / 8) % 2 ? 0.9 : 1.02; g.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`; g.fillRect(x, 0, 8, S); }
      noise(3000, 0.2, 90, 170); orm(0.55, 0.55, 0, 0, S, S);
      for (let y = 0; y < 8; y += 2) for (let x = 0; x < 8; x++) { const px = x * 64, py = y * 64; if (rr() < 0.6) { glassGrad(px + 8, py + 6, 48, 12, '#6b7f92', '#2a3440'); orm(0.1, 0.5, px + 8, py + 6, 48, 12); lightUp(px + 8, py + 6, 48, 12, 0.3); } }
      for (let x = 0; x < 8; x += 3) { const px = x * 64; g.fillStyle = '#6d7278'; g.fillRect(px + 8, S - 58, 48, 58); for (let k = S - 56; k < S; k += 5) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(px + 8, k, 48, 1.5); } }
    }
    const t = tex(A), te = tex(E), to = new THREE.CanvasTexture(O); to.wrapS = to.wrapT = THREE.RepeatWrapping; to.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ map: t, emissiveMap: te, emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughnessMap: to, metalnessMap: to, roughness: 1, metalness: 1, envMapIntensity: style === 'glass' ? 1.0 : 0.5 });
  }
  // street-level shopfronts (24 m x 4.5 m tile: 4 shops)
  const shopMat = (function () {
    const mk = () => { const c = document.createElement('canvas'); c.width = 512; c.height = 128; return c; }, A = mk(), E = mk(), O = mk();
    const g = A.getContext('2d'), e = E.getContext('2d'), o = O.getContext('2d'), rr = rng(4242), cols = ['#b8322c', '#1f6f8b', '#2d7d46', '#c98a1c', '#6a3fa0', '#1b1d24', '#d0573a', '#2f4a80'];
    g.fillStyle = '#d6d0c4'; g.fillRect(0, 0, 512, 128); e.fillStyle = '#000'; e.fillRect(0, 0, 512, 128); o.fillStyle = 'rgb(0,220,0)'; o.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 4; i++) {
      const x = i * 128, col = cols[rr() * cols.length | 0];
      g.fillStyle = col; g.fillRect(x + 4, 4, 120, 20); g.fillStyle = 'rgba(255,255,255,0.85)'; for (let k = 0; k < 5; k++) g.fillRect(x + 22 + k * 17, 10, 11, 8);
      e.fillStyle = col; e.fillRect(x + 4, 4, 120, 20); e.fillStyle = '#fff'; for (let k = 0; k < 5; k++) e.fillRect(x + 22 + k * 17, 10, 11, 8);
      for (let k = 0; k < 6; k++) { g.fillStyle = k % 2 ? col : '#eeeeea'; g.beginPath(); g.moveTo(x + 4 + k * 20, 24); g.lineTo(x + 24 + k * 20, 24); g.lineTo(x + 22 + k * 20, 32); g.lineTo(x + 2 + k * 20, 32); g.fill(); }
      const gr = g.createLinearGradient(0, 34, 0, 124); gr.addColorStop(0, '#2b3946'); gr.addColorStop(1, '#10161d'); g.fillStyle = gr; g.fillRect(x + 8, 34, 112, 90); o.fillStyle = 'rgb(0,20,180)'; o.fillRect(x + 8, 34, 112, 90);
      for (let k = 0; k < 7; k++) { g.fillStyle = `hsla(${rr() * 360},40%,55%,0.35)`; g.fillRect(x + 12 + rr() * 90, 70 + rr() * 40, 8 + rr() * 14, 6 + rr() * 12); }
      g.fillStyle = '#3a3d42'; g.fillRect(x + 84, 44, 28, 80); g.fillStyle = '#20262d'; g.fillRect(x + 87, 47, 22, 77);
      const eg = e.createLinearGradient(0, 34, 0, 124); eg.addColorStop(0, '#ffe2b0'); eg.addColorStop(1, '#a8743a'); e.fillStyle = eg; e.fillRect(x + 8, 34, 74, 90); e.fillRect(x + 87, 47, 22, 77);
      g.fillStyle = '#c9c2b5'; g.fillRect(x, 0, 4, 128); g.fillRect(x + 124, 0, 4, 128);
    }
    const to = new THREE.CanvasTexture(O); to.wrapS = to.wrapT = THREE.RepeatWrapping;
    return new THREE.MeshStandardMaterial({ map: tex(A), emissiveMap: tex(E), emissive: 0xffffff, emissiveIntensity: 0, vertexColors: true, roughnessMap: to, metalnessMap: to, roughness: 1, metalness: 1, envMapIntensity: 0.6 });
  })();
  const STYLES = ['glass', 'office', 'brick', 'modern', 'ware'], wallMats = {}, WA = {};
  for (const st of STYLES) { wallMats[st] = [0, 1, 2].map(k => facade(st, k * 7 + st.length)); WA[st] = wallMats[st].map(() => ({ p: [], n: [], u: [], c: [] })); }
  const wallMat = wallMats.office[0], roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0.05 });
  world.wallMat = wallMat; world.wallMats = Object.values(wallMats).flat().concat([shopMat]);
  const SF_ = { p: [], n: [], u: [], c: [] }, R_ = { p: [], n: [], c: [] };
  function quad(a, P, nrm, UV, col) { for (const i of [0, 1, 2, 0, 2, 3]) { a.p.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); a.n.push(nrm[0], nrm[1], nrm[2]); if (a.u && UV) a.u.push(UV[i * 2], UV[i * 2 + 1]); a.c.push(col.r, col.g, col.b); } }
  function walls(a, x0, x1, z0, z1, y0, y1, col, ou, vs, vh) {
    const uw = (x1 - x0) / 24, ud = (z1 - z0) / 24;
    quad(a, [x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], [0, 0, 1], [ou, vs, ou + uw, vs, ou + uw, vh, ou, vh], col);
    quad(a, [x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0], [0, 0, -1], [ou, vs, ou + uw, vs, ou + uw, vh, ou, vh], col);
    quad(a, [x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1], [1, 0, 0], [ou, vs, ou + ud, vs, ou + ud, vh, ou, vh], col);
    quad(a, [x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0], [-1, 0, 0], [ou, vs, ou + ud, vs, ou + ud, vh, ou, vh], col);
  }
  function rbox(a, x0, x1, z0, z1, y0, y1, col) { walls(a, x0, x1, z0, z1, y0, y1, col, 0, 0, 0); quad(a, [x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0], [0, 1, 0], null, col); }
  const ROOFC = ['#5d5f64', '#6b6a66', '#4f5257', '#77746d', '#585a5f'].map(C);
  const tallTops = [];
  function building(x0, x1, z0, z1, y0, y1, col, uo, kind, noCollide, style, shop) {
    if (y1 > 75) tallTops.push((x0 + x1) / 2, y1 + 1.2, (z0 + z1) / 2);
    style = style || 'office'; const h = y1 - y0, ou = uo || 0, set = WA[style][Math.floor(R() * 3)];
    const ys = shop && h > 9 ? y0 + 4.5 : y0;
    if (ys > y0) walls(SF_, x0, x1, z0, z1, y0, ys, col, ou, 0, 1);
    walls(set, x0, x1, z0, z1, ys, y1, col, ou, (ys - y0) / 28, (y1 - y0) / 28);
    const rc = ROOFC[Math.floor(R() * ROOFC.length)]; quad(R_, [x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0], [0, 1, 0], null, rc);
    if (h > 6) {   // parapet
      const t = 0.35, ph = 0.9, pc = rc.clone().lerp(C('#a4a19a'), 0.5);
      rbox(R_, x0, x1, z1 - t, z1, y1, y1 + ph, pc); rbox(R_, x0, x1, z0, z0 + t, y1, y1 + ph, pc); rbox(R_, x0, x0 + t, z0, z1, y1, y1 + ph, pc); rbox(R_, x1 - t, x1, z0, z1, y1, y1 + ph, pc);
    }
    const box = noCollide ? null : addBox(x0, x1, z0, z1, kind || 'wall');
    if (h > 14 && x1 - x0 > 14) { const rc2 = C('#8c8e93'); for (let k = 0; k < 3; k++) { const bx = x0 + 3 + R() * (x1 - x0 - 9), bz = z0 + 3 + R() * (z1 - z0 - 9), bw = 2 + R() * 3, bh = 1 + R() * 1.6; rbox(R_, bx, bx + bw, bz, bz + bw * (0.6 + R() * 0.8), y1, y1 + bh, rc2); } }
    if (h > 25 && R() < 0.3 && style !== 'glass') {   // water tank
      const cx = x0 + 4 + R() * (x1 - x0 - 8), cz = z0 + 4 + R() * (z1 - z0 - 8), tc = C('#6e5340');
      for (const [dx, dz] of [[-1.2, -1.2], [1.2, -1.2], [-1.2, 1.2], [1.2, 1.2]]) rbox(R_, cx + dx - 0.12, cx + dx + 0.12, cz + dz - 0.12, cz + dz + 0.12, y1, y1 + 2.4, C('#3b3c40'));
      rbox(R_, cx - 1.7, cx + 1.7, cz - 1.7, cz + 1.7, y1 + 2.4, y1 + 5.6, tc);
    }
    return box;
  }
  const TINT = { glass: ['#e8eef5', '#dfe6ee', '#f2f2f2', '#d8e2ea'], office: ['#ffffff', '#f2ece2', '#e8e8e8', '#f5efe6', '#e2ddd5'], brick: ['#ffffff', '#f4ebe6', '#ece6e0'], modern: ['#ffffff', '#ececf2'], ware: ['#ffffff', '#eef0f2', '#f2ede6'] };
  const pickStyle = tab => { let r = R(), acc = 0; for (const [k, w] of tab) { acc += w; if (r < acc) return k; } return tab[0][0]; };
  const tintFor = st => C(TINT[st][Math.floor(R() * TINT[st].length)]);
  const reserved = { '-75,-75': 'garage', '225,-75': 'shop', '-225,225': 'shop', '75,375': 'shop', '75,75': 'plaza', '-225,75': 'park', '375,225': 'park' };
  const signs = [], trees = [], dtrees = [], towerList = [];
  // geometry-buffer bookmarks, so a lot can be generated (keeping rng + collision identical) and then discarded
  const geoBufs = () => [SF_, R_].concat(...STYLES.map(st => WA[st]));
  const geoMark = () => geoBufs().map(a => [a, a.p.length, a.n.length, a.u ? a.u.length : 0, a.c.length]);
  const geoReset = mk => mk.forEach(([a, p, n, u, c]) => { a.p.length = p; a.n.length = n; if (a.u) a.u.length = u; a.c.length = c; });
  world.nyLots = []; world.chunks = [];
  world.home = { x: -75, z: -118, yaw: Math.PI }; world.spots = {};
  for (let bi = 0; bi < 6; bi++) for (let bj = 0; bj < 6; bj++) {
    const cx = (GX[bi] + GX[bi + 1]) / 2, cz = (GX[bj] + GX[bj + 1]) / 2, x0 = cx - 64, x1 = cx + 64, z0 = cz - 64, z1 = cz + 64, key = cx + ',' + cz, rs = reserved[key];
    const down = Math.abs(cx) <= 225 && Math.abs(cz) <= 225, dock = cz >= 375, outer = Math.abs(cx) === 375 || Math.abs(cz) === 375;
    if (rs === 'garage' || rs === 'shop') {
      building(cx - 50, cx + 50, cz + 10, cz + 56, 0, 9, C(rs === 'garage' ? '#d8d2e8' : '#f0dde6'), R(), 'wall', false, 'modern');
      world.spots[rs + key] = { x: cx, z: z0 + 20, yaw: Math.PI, type: rs };
      const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 6), new THREE.MeshBasicMaterial({ color: 0xffffff, map: signTex(rs === 'garage' ? 'GARAGE' : 'SPRAY & PAY', rs === 'garage' ? '#00e5ff' : '#ff2d95') })); m.position.set(cx, 13, cz + 9.7); grp.add(m);
      continue;
    }
    if (rs === 'plaza' || rs === 'park') {
      const n = rs === 'park' ? 38 : 12; for (let i = 0; i < n; i++) dtrees.push({ x: x0 + 10 + R() * 108, z: z0 + 10 + R() * 108 });
      (world.parkBlocks = world.parkBlocks || []).push({ x0: x0 + 4, x1: x1 - 4, z0: z0 + 4, z1: z1 - 4 });
      if (rs === 'plaza') { const f = new THREE.Mesh(new THREE.CylinderGeometry(7, 7.5, 1.2, 24), new THREE.MeshStandardMaterial({ color: 0xbfbab0, roughness: 0.8 })); f.position.set(75, 0.6, 40); grp.add(f); const wtr = new THREE.Mesh(new THREE.CircleGeometry(6.4, 24), new THREE.MeshStandardMaterial({ color: 0x2a6f8a, roughness: 0.05, metalness: 0.3 })); wtr.rotation.x = -Math.PI / 2; wtr.position.set(75, 1.1, 40); grp.add(wtr); addBox(68, 82, 33, 47, 'wall'); }
      continue;
    }
    if (dock) {  // warehouses
      for (let i = 0; i < 2; i++) { const wx0 = x0 + 6 + i * 62, wx1 = wx0 + 50 + R() * 6; building(wx0, wx1, z0 + 8, z0 + 8 + 40 + R() * 30, 0, 9 + R() * 5, tintFor('ware'), R(), 'wall', false, 'ware'); }
      continue;
    }
    const lots = down ? 2 : outer ? 4 : 3, ls = 128 / lots;
    for (let a = 0; a < lots; a++) for (let b = 0; b < lots; b++) {
      if (R() < (outer ? 0.12 : 0.04)) continue;
      const inset = 3 + R() * 4, lx0 = x0 + a * ls + inset, lx1 = x0 + (a + 1) * ls - inset, lz0 = z0 + b * ls + inset, lz1 = z0 + (b + 1) * ls - inset;
      const dc = Math.hypot(cx, cz); let ht;
      if (down) ht = 45 + R() * 90 * (1.2 - dc / 420) + (dc < 160 ? 40 : 0); else if (outer) ht = 7 + R() * 10; else ht = 16 + R() * 40;
      const st = down ? pickStyle([['glass', 0.55], ['modern', 0.25], ['office', 0.2]]) : outer ? pickStyle([['brick', 0.6], ['office', 0.4]]) : pickStyle([['office', 0.45], ['brick', 0.3], ['glass', 0.15], ['modern', 0.1]]);
      const col = tintFor(st), uo = R(), shop = !outer || R() < 0.5;
      // NY set: build as usual (same rng use, same collision box), then drop this lot's procedural geometry
      // a few low-rise outer lots take the walk-up model (nybuildings.js extras); hashed from the lot so the rng sequence is unchanged
      const walk = DH.NY_BUILDINGS && outer && ((Math.sin(lx0 * 12.9898 + lz0 * 78.233) * 43758.5453) % 1 + 1) % 1 < 0.025;
      const ny = DH.NY_BUILDINGS && (!outer || walk), s0 = ny ? geoMark() : null;
      const nl = ny ? { x0: lx0, x1: lx1, z0: lz0, z1: lz1, h: walk ? 14 : ht, down, walk } : null; if (ny) world.nyLots.push(nl);
      if (ny) { if (down && ht > 80) { nl.box = building(lx0, lx1, lz0, lz1, 0, ht * 0.72, col, uo, 'wall', false, st, shop); building(lx0 + 5, lx1 - 5, lz0 + 5, lz1 - 5, ht * 0.72, ht, col, uo, 'wall', true, st); towerList.push({ x0: lx0, x1: lx1, z0: lz0, z1: lz1, h: ht * 0.72 }); } else { nl.box = building(lx0, lx1, lz0, lz1, 0, ht, col, uo, 'wall', false, st, shop); if (down && ht > 55) towerList.push({ x0: lx0, x1: lx1, z0: lz0, z1: lz1, h: ht }); } geoReset(s0); }
      else if (down && ht > 80) { const t1 = ht * 0.72; building(lx0, lx1, lz0, lz1, 0, t1, col, uo, 'wall', false, st, shop); building(lx0 + 5, lx1 - 5, lz0 + 5, lz1 - 5, t1, ht, col, uo, 'wall', true, st); towerList.push({ x0: lx0, x1: lx1, z0: lz0, z1: lz1, h: t1 }); }
      else { building(lx0, lx1, lz0, lz1, 0, ht, col, uo, 'wall', false, st, shop); if (down && ht > 55) towerList.push({ x0: lx0, x1: lx1, z0: lz0, z1: lz1, h: ht }); }
      if (outer && R() < 0.6) dtrees.push({ x: lx0 - 2 + R() * 3, z: lz0 + R() * (lz1 - lz0) });
    }
  }
  // airfield buildings: hangars along the apron, control tower
  for (let k = 0; k < 3; k++) building(1196 + k * 30, 1222 + k * 30, 420, 462, 0, 13, C('#d4d8de'), R(), 'wall', false, 'ware');
  building(1196, 1212, 30, 46, 0, 22, C('#e6eaef'), R(), 'wall', false, 'glass');
  function mkMesh(a, mat, uv) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3)); if (a.n) g.setAttribute('normal', new THREE.Float32BufferAttribute(a.n, 3)); if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(a.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(a.c, 3)); const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; grp.add(m); return m; }
  function signTex(txt, col) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'); g.fillStyle = '#10081c'; g.fillRect(0, 0, 512, 128); g.strokeStyle = col; g.lineWidth = 8; g.strokeRect(8, 8, 496, 112);
    g.shadowColor = col; g.shadowBlur = 22; g.fillStyle = col; g.font = '900 64px Orbitron, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 256, 68); g.fillText(txt, 256, 68);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; return t;
  }
  for (const st of STYLES) WA[st].forEach((a, i) => { if (a.p.length) mkMesh(a, wallMats[st][i], true); });
  if (SF_.p.length) mkMesh(SF_, shopMat, true);
  mkMesh(R_, roofMat, false);
  // ---------- sidewalks, kerbs, park lawns ----------
  (function () {
    const swc = document.createElement('canvas'); swc.width = swc.height = 256; const sg = swc.getContext('2d'), rr = rng(9);
    sg.fillStyle = '#8f8c86'; sg.fillRect(0, 0, 256, 256);   // mid-grey: lighter paving blows out to white under the sun + bloom
    for (let i = 0; i < 6000; i++) { const v = 118 + rr() * 46 | 0; sg.fillStyle = `rgba(${v},${v - 2},${v - 6},0.5)`; sg.fillRect(rr() * 256, rr() * 256, 2, 2); }
    sg.strokeStyle = 'rgba(70,68,64,0.6)'; sg.lineWidth = 2; for (let k = 0; k <= 256; k += 64) { sg.beginPath(); sg.moveTo(k, 0); sg.lineTo(k, 256); sg.moveTo(0, k); sg.lineTo(256, k); sg.stroke(); }
    const swT = tex(swc), swMat = new THREE.MeshStandardMaterial({ map: swT, roughness: 0.92, envMapIntensity: 0.3 });
    const gc = document.createElement('canvas'); gc.width = gc.height = 256; const gg = gc.getContext('2d'); gg.fillStyle = '#4c7a3a'; gg.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 14000; i++) { const h = 85 + rr() * 30, l = 22 + rr() * 22; gg.fillStyle = `hsla(${h},45%,${l}%,0.6)`; gg.fillRect(rr() * 256, rr() * 256, 1, 2 + rr() * 2); }
    const lawnMat = new THREE.MeshStandardMaterial({ map: tex(gc), roughness: 1 });
    const S = { p: [], n: [], u: [], c: [] }, Lw = { p: [], n: [], u: [], c: [] }, kc = C('#c4c0b8'), wc = C('#ffffff'), y = 0.18;
    const top = (a, x0, x1, z0, z1, sc) => quad(a, [x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z0], [0, 1, 0], [x0 / sc, z1 / sc, x1 / sc, z1 / sc, x1 / sc, z0 / sc, x0 / sc, z0 / sc], wc);
    for (let bi = 0; bi < 6; bi++) for (let bj = 0; bj < 6; bj++) {
      const x0 = GX[bi] + 9, x1 = GX[bi + 1] - 9, z0 = GX[bj] + 9, z1 = GX[bj + 1] - 9, key = (x0 + x1) / 2 + ',' + (z0 + z1) / 2, park = reserved[key] === 'park', sw = 5;
      if (park) { top(S, x0, x1, z0, z0 + sw, 6); top(S, x0, x1, z1 - sw, z1, 6); top(S, x0, x0 + sw, z0 + sw, z1 - sw, 6); top(S, x1 - sw, x1, z0 + sw, z1 - sw, 6); top(Lw, x0 + sw, x1 - sw, z0 + sw, z1 - sw, 12); }
      else top(S, x0, x1, z0, z1, 6);
      walls(S, x0, x1, z0, z1, 0, y, kc, 0, 0, 0.02);
    }
    mkMesh(S, swMat, true).castShadow = false; mkMesh(Lw, lawnMat, true).castShadow = false;
  })();
  // neon signs on towers
  const SIGNS = [['NEON NOODLE', '#ff2d95'], ['HOTEL VISTA', '#00e5ff'], ['DRIFT KING', '#ffd23a'], ['AQUA BAR', '#4dffb8'], ['OMEGA TECH', '#8a7bff'], ['LUNA CASINO', '#ff5a5a'], ['TURBO TACOS', '#ffa23a'], ['SKY LOUNGE', '#6ad0ff'], ['CYBER CAFE', '#ff6ae0'], ['MEGA MART', '#a0ff5a']];
  towerList.sort(() => R() - 0.5);
  for (let i = 0; i < Math.min(26, towerList.length); i++) {
    const t = towerList[i], s = SIGNS[i % SIGNS.length], face = Math.floor(R() * 4), y = Math.min(t.h * 0.7, 20 + R() * 30), w = 16, mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: signTex(s[0], s[1]) }));
    const mx = (t.x0 + t.x1) / 2, mz = (t.z0 + t.z1) / 2; mesh.position.set(mx, y, mz);
    if (face === 0) { mesh.position.z = t.z1 + 0.2; } else if (face === 1) { mesh.position.z = t.z0 - 0.2; mesh.rotation.y = Math.PI; } else if (face === 2) { mesh.position.x = t.x1 + 0.2; mesh.rotation.y = Math.PI / 2; } else { mesh.position.x = t.x0 - 0.2; mesh.rotation.y = -Math.PI / 2; }
    const hl = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.5, w * 0.5), new THREE.MeshBasicMaterial({ color: s[1], transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false })); hl.position.copy(mesh.position); hl.rotation.copy(mesh.rotation); hl.translateZ(0.1);
    grp.add(mesh, hl);
  }
  // ---------- props: lamps, trees, containers, barriers, cranes ----------
  const lampPos = [];
  for (const e of edges) { if (e.kind === 'dirt') continue; const step = e.kind === 'hwy' ? 60 : 42; for (let s = 20; s < e.len - 14; s += step) {
      let k = 1; while (k < e.pts.length - 1 && e.cum[k] < s) k++; const a = e.pts[k - 1], b = e.pts[k], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l, side = ((s / step | 0) % 2) ? 1 : -1, off = e.w / 2 + 1.6;
      const x = a.x + (b.x - a.x) * ((s - e.cum[k - 1]) / l) + nx * off * side, z = a.z + (b.z - a.z) * ((s - e.cum[k - 1]) / l) + nz * off * side;
      if (e.kind === 'city' && nodes[e.a] && (Math.abs(x % 150) < 17 || Math.abs((z % 150)) < 17) && false) continue; lampPos.push({ x, z, side, nx, nz, kind: e.kind }); } }
  world.lampPos = lampPos;
  const poleG = new THREE.CylinderGeometry(0.14, 0.18, 8, 6), headG = new THREE.BoxGeometry(1.6, 0.25, 0.6);
  const poles = new THREE.InstancedMesh(poleG, new THREE.MeshLambertMaterial({ color: 0x3a3d48 }), lampPos.length);
  const heads = new THREE.InstancedMesh(headG, new THREE.MeshBasicMaterial({ color: 0x777777 }), lampPos.length), dm = new THREE.Object3D();
  lampPos.forEach((l, i) => { const y = world.groundAt(l.x, l.z); dm.position.set(l.x, y + 4, l.z); dm.rotation.set(0, 0, 0); dm.updateMatrix(); poles.setMatrixAt(i, dm.matrix); dm.position.set(l.x - l.nx * l.side * 0.7, y + 8.0, l.z - l.nz * l.side * 0.7); dm.rotation.y = Math.atan2(l.nx, l.nz) + Math.PI / 2; dm.updateMatrix(); heads.setMatrixAt(i, dm.matrix); addBox(l.x - 0.25, l.x + 0.25, l.z - 0.25, l.z + 0.25, 'pole', true); });
  poles.castShadow = true; grp.add(poles, heads); world.lampHeads = heads; poles.userData.lod = heads.userData.lod = 'lamp'; poles.userData.lodBase = true;   // tags: props.js swaps in detailed models near the camera
  // trees in hills
  for (let t = 0, n = 0; t < 4000 && n < 900; t++) { const x = -900 + R() * 1500, z = -470 - R() * 450; if (heightAt(x, z) < 1) continue; const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL); if (NR[j * NC + i] || SR[j * NC + i] === 3 || SR[j * NC + i] === 5) continue; trees.push({ x, z }); n++; }
  // pines up the Frost Peaks below the snow line
  for (let t = 0, n = 0; t < 6000 && n < 1100; t++) { const x = -620 + R() * 1580, z = -950 - R() * 470, h = heightAt(x, z); if (h < 2 || h > 60 || seaF(x, z) > -0.2) continue; const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL); if (NR[j * NC + i] || SR[j * NC + i] >= 3) continue; trees.push({ x, z }); n++; }
  // trees near highway & east field
  for (let i = 0; i < 70; i++) { const x = 480 + R() * 180, z = -280 + R() * 420; if (Math.abs(z - 110) < 20 && x > 480) continue; if (Math.abs(x - 700) < 25) continue; if (z > -300 && z < 150 && x > 480 && x < 700) continue; trees.push({ x, z }); }
  const pineGeo = DH.treeGeo.pine();
  const crowns = new THREE.InstancedMesh(pineGeo, DH.treeGeo.leafMat(), trees.length), trunks = new THREE.InstancedMesh(DH.treeGeo.trunk(0.22, 0.42, 3.6, 0), DH.treeGeo.barkMat(0x4a3524), trees.length);
  trees.forEach((t, i) => { const y = world.groundAt(t.x, t.z), s = 0.8 + R() * 0.8; dm.rotation.set(0, R() * 6, 0); dm.scale.set(s, s, s); dm.position.set(t.x, y + 1.7 * s, t.z); dm.updateMatrix(); trunks.setMatrixAt(i, dm.matrix); dm.position.set(t.x, y + 5.6 * s, t.z); dm.updateMatrix(); crowns.setMatrixAt(i, dm.matrix); crowns.setColorAt(i, new THREE.Color(0.8 + R() * 0.35, 0.85 + R() * 0.3, 0.8 + R() * 0.3)); addBox(t.x - 0.6, t.x + 0.6, t.z - 0.6, t.z + 0.6, 'tree', true); dm.scale.set(1, 1, 1); });
  crowns.castShadow = true; trunks.castShadow = true; grp.add(crowns, trunks); crowns.userData.lod = trunks.userData.lod = 'pine'; trunks.userData.lodBase = true;
  // desert: saguaro cacti and boulders
  (function () {
    const cg = (function () { const parts = []; const t = new THREE.CylinderGeometry(0.42, 0.5, 5.2, 8); t.translate(0, 2.6, 0); parts.push(t);
      for (const [sx, y, h] of [[1, 2.2, 1.8], [-1, 2.8, 1.4]]) { const a = new THREE.CylinderGeometry(0.3, 0.3, 1.3, 7); a.rotateZ(Math.PI / 2); a.translate(sx * 0.95, y, 0); parts.push(a); const u = new THREE.CylinderGeometry(0.28, 0.3, h, 7); u.translate(sx * 1.55, y + h / 2 - 0.1, 0); parts.push(u); }
      let vc = 0; for (const g of parts) vc += g.toNonIndexed().attributes.position.count; const pos = new Float32Array(vc * 3), nor = new Float32Array(vc * 3); let o = 0;
      for (const g0 of parts) { const g = g0.toNonIndexed(); pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); o += g.attributes.position.count; }
      const m = new THREE.BufferGeometry(); m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); return m; })();
    const cs = [], rocks = [];
    for (let t = 0; t < 9000 && (cs.length < 320 || rocks.length < 260); t++) {
      const x = 940 + R() * 500, z = -880 + R() * 1760; if (desertK(x, z) < 0.8 || seaF(x, z) > -0.3) continue; const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL); if (NR[j * NC + i] || SR[j * NC + i] !== 4) continue;
      if (R() < 0.55) { if (cs.length < 320) cs.push({ x, z }); } else if (rocks.length < 260) rocks.push({ x, z });
    }
    const cm = new THREE.InstancedMesh(cg, new THREE.MeshLambertMaterial({ color: 0x3f6b35 }), cs.length);
    cs.forEach((c, i) => { const s = 0.7 + R() * 0.6; dm.rotation.set(0, R() * 6, 0); dm.scale.set(s, s, s); dm.position.set(c.x, world.groundAt(c.x, c.z) - 0.2, c.z); dm.updateMatrix(); cm.setMatrixAt(i, dm.matrix); addBox(c.x - 0.5, c.x + 0.5, c.z - 0.5, c.z + 0.5, 'pole', true); });
    const rm = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x8a5a3c }), rocks.length);
    rocks.forEach((c, i) => { const s = 0.6 + R() * 2.2; dm.rotation.set(R() * 3, R() * 6, R() * 3); dm.scale.set(s * (0.8 + R() * 0.6), s * (0.5 + R() * 0.5), s * (0.8 + R() * 0.6)); dm.position.set(c.x, world.groundAt(c.x, c.z) + s * 0.2, c.z); dm.updateMatrix(); rm.setMatrixAt(i, dm.matrix); if (s > 1.3) addBox(c.x - s * 0.7, c.x + s * 0.7, c.z - s * 0.7, c.z + s * 0.7, 'wall', true); });
    dm.scale.set(1, 1, 1); cm.castShadow = rm.castShadow = true; grp.add(cm, rm);
  })();
  // airfield: runway with markings, apron, parked jets
  (function () {
    const mk = (b, cv, rep) => { const w = b.x1 - b.x0, l = b.z1 - b.z0, g = new THREE.PlaneGeometry(w, l); g.rotateX(-Math.PI / 2); const t = new THREE.CanvasTexture(cv); t.encoding = THREE.sRGBEncoding; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / rep, l / rep); }
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, envMapIntensity: 0.25, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.position.set((b.x0 + b.x1) / 2, 0.42, (b.z0 + b.z1) / 2); m.receiveShadow = true; grp.add(m); return m; };
    const rc = document.createElement('canvas'); rc.width = 256; rc.height = 4096; const g = rc.getContext('2d'); asphalt(g, 256, '#36373c', rng(77)); g.drawImage(rc, 0, 0, 256, 256, 0, 0, 256, 256);
    for (let y = 256; y < 4096; y += 256) g.drawImage(rc, 0, 0, 256, 256, 0, y, 256, 256);
    g.fillStyle = 'rgba(236,236,230,0.92)'; g.fillRect(6, 0, 5, 4096); g.fillRect(245, 0, 5, 4096);
    for (let y = 260; y < 3830; y += 110) g.fillRect(125, y, 6, 60);
    for (const y0 of [24, 3992]) for (let i = 0; i < 12; i++) if (i !== 5 && i !== 6) g.fillRect(16 + i * 19.5, y0, 11, 80);
    g.font = '900 64px Orbitron, Arial Black, sans-serif'; g.textAlign = 'center'; g.save(); g.translate(128, 190); g.fillText('36', 0, 0); g.restore(); g.save(); g.translate(128, 3906); g.rotate(Math.PI); g.fillText('18', 0, 0); g.restore();
    mk(AF, rc, 0);
    const ac = document.createElement('canvas'); ac.width = ac.height = 256; asphalt(ac.getContext('2d'), 256, '#45464b', rng(31)); const ag = ac.getContext('2d'); ag.fillStyle = 'rgba(240,196,40,0.8)'; ag.fillRect(124, 0, 5, 256);
    mk(APRON, ac, 24);
  })();
  // ---------- street trees, traffic lights, hydrants ----------
  const nearLamp = (x, z, r) => lampPos.some(l => (l.x - x) * (l.x - x) + (l.z - z) * (l.z - z) < r * r);
  for (const e of edges) {
    if (e.kind !== 'city') continue;
    for (let s = 24; s < e.len - 20; s += 22) {
      let k = 1; while (k < e.pts.length - 1 && e.cum[k] < s) k++; const a = e.pts[k - 1], b = e.pts[k], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l, f = (s - e.cum[k - 1]) / l;
      for (const side of [-1, 1]) {
        const x = a.x + (b.x - a.x) * f + nx * (e.w / 2 + 2.8) * side, z = a.z + (b.z - a.z) * f + nz * (e.w / 2 + 2.8) * side;
        if (curbH(x, z) === 0 || nearLamp(x, z, 5) || R() < 0.25) continue;
        dtrees.push({ x, z, street: true });
      }
    }
  }
  const leafGeo = DH.treeGeo.canopy();
  const leaves = new THREE.InstancedMesh(leafGeo, DH.treeGeo.leafMat(), dtrees.length), boles = new THREE.InstancedMesh(DH.treeGeo.trunk(0.16, 0.3, 4, 3), DH.treeGeo.barkMat(0x4d3a2a), dtrees.length);
  dtrees.forEach((t, i) => { const y = world.groundAt(t.x, t.z), s = t.street ? 0.8 + R() * 0.25 : 0.85 + R() * 0.6; dm.rotation.set(0, R() * 6, 0); dm.scale.set(s, s, s); dm.position.set(t.x, y + 2 * s, t.z); dm.updateMatrix(); boles.setMatrixAt(i, dm.matrix); dm.position.set(t.x, y + 5.4 * s, t.z); dm.updateMatrix(); leaves.setMatrixAt(i, dm.matrix); leaves.setColorAt(i, new THREE.Color(0.8 + R() * 0.45, 0.85 + R() * 0.3, 0.7 + R() * 0.3)); addBox(t.x - 0.4, t.x + 0.4, t.z - 0.4, t.z + 0.4, 'tree', true); dm.scale.set(1, 1, 1); });
  leaves.castShadow = true; boles.castShadow = true; grp.add(leaves, boles); leaves.userData.lod = boles.userData.lod = 'leafy'; boles.userData.lodBase = true; world.leafyStreet = dtrees.map(t => !!t.street);
  // traffic signals at 4-way city intersections
  const sig = [];
  for (const nd of nodes) { if (nd.edges.filter(i => edges[i].kind === 'city').length < 4 || Math.abs(nd.x) > 450 || Math.abs(nd.z) > 450) continue; for (const [sx, sz, rot] of [[1, 1, 0], [-1, -1, Math.PI]]) sig.push({ x: nd.x + sx * 11, z: nd.z + sz * 11, rot, nx: nd.x, nz: nd.z }); }
  const sPole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.16, 6.2, 8), new THREE.MeshStandardMaterial({ color: 0x2c2f35, roughness: 0.6, metalness: 0.5 }), sig.length);
  const sArm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.14, 0.14, 7), sPole.material, sig.length);
  const sHead = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 1.25, 0.4), new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.7 }), sig.length * 2);
  const sRed = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a1a }), sig.length * 2), sGrn = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: 0x2dff7a }), sig.length * 2);
  sig.forEach((sg, i) => {
    const y = world.groundAt(sg.x, sg.z); dm.rotation.set(0, 0, 0); dm.position.set(sg.x, y + 3.1, sg.z); dm.updateMatrix(); sPole.setMatrixAt(i, dm.matrix);
    const dx = -Math.sign(sg.x - sg.nx), dz = -Math.sign(sg.z - sg.nz);
    dm.position.set(sg.x + dx * 3.5, y + 6.0, sg.z); dm.rotation.set(0, Math.PI / 2, 0); dm.updateMatrix(); sArm.setMatrixAt(i, dm.matrix);
    for (let k = 0; k < 2; k++) {   // one head faces each crossing direction
      const hx = sg.x + dx * (k ? 6.2 : 3.2), hz = sg.z, face = k ? dz : -dz;
      dm.rotation.set(0, 0, 0); dm.position.set(hx, y + 5.3, hz); dm.updateMatrix(); sHead.setMatrixAt(i * 2 + k, dm.matrix);
      const red = (k + (sg.rot ? 1 : 0)) % 2 === 0;
      dm.position.set(hx, y + 5.3 + (red ? 0.38 : -0.38), hz - face * 0.21); dm.updateMatrix(); (red ? sRed : sGrn).setMatrixAt(i * 2 + k, dm.matrix);
      dm.scale.set(0, 0, 0); dm.updateMatrix(); (red ? sGrn : sRed).setMatrixAt(i * 2 + k, dm.matrix); dm.scale.set(1, 1, 1);
    }
    addBox(sg.x - 0.25, sg.x + 0.25, sg.z - 0.25, sg.z + 0.25, 'pole', true);
  });
  sPole.castShadow = sArm.castShadow = sHead.castShadow = true; grp.add(sPole, sArm, sHead, sRed, sGrn);
  // fire hydrants
  const hyd = dtrees.filter((t, i) => t.street && i % 5 === 0);
  const hydM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.2, 0.75, 8), new THREE.MeshStandardMaterial({ color: 0xb8251c, roughness: 0.5 }), hyd.length);
  hyd.forEach((t, i) => { dm.rotation.set(0, 0, 0); dm.position.set(t.x + 2.2, world.groundAt(t.x, t.z) + 0.37, t.z + 1.4); dm.updateMatrix(); hydM.setMatrixAt(i, dm.matrix); });
  grp.add(hydM); world.hydrantMesh = hydM; world.hydrants = hyd.map(t => ({ x: t.x + 2.2, z: t.z + 1.4 }));
  // containers
  const cont = [], cpal = ['#c0392b', '#2a6fdb', '#e8a317', '#2f8f5b', '#8e44ad', '#d35400', '#16a0b0'];
  for (const bx of [-225, -75, 75, 225]) for (let row = 0; row < 3; row++) for (let k = 0; k < 7; k++) {
    const x = bx - 48 + k * 13.5 + (R() - 0.5), z = 478 + row * 26;
    if (bx === -75 && z < 530 && x > -105 && x < -45) continue; if (R() < 0.18) continue; const stack = R() < 0.4 ? 2 : 1; for (let s = 0; s < stack; s++) cont.push({ x, z, y: s * 2.6, yaw: 0 });
  }
  cont.push({ x: -85, z: 497, y: 0, yaw: 0 }, { x: -65, z: 497, y: 0, yaw: 0 }, { x: -75, z: 497, y: 2.6, yaw: 0 });
  const cm = new THREE.InstancedMesh(new THREE.BoxGeometry(12, 2.6, 2.5), new THREE.MeshLambertMaterial({ color: 0xffffff }), cont.length);
  cont.forEach((c, i) => { dm.position.set(c.x, c.y + 1.3, c.z); dm.rotation.set(0, 0, 0); dm.updateMatrix(); cm.setMatrixAt(i, dm.matrix); cm.setColorAt(i, C(cpal[Math.floor(R() * cpal.length)])); if (c.y === 0) addBox(c.x - 6, c.x + 6, c.z - 1.25, c.z + 1.25, 'wall'); });
  cm.castShadow = true; cm.receiveShadow = true; grp.add(cm);
  world.containers = cont; world.containerMesh = cm; if (DH.addContainers) DH.addContainers(world, grp);   // real container models swap in when loaded (containers.js)
  // jersey barrier median on highway
  const jb = [];
  for (let z = -900; z < 900; z += 8) { let ok = true; for (const hz of [-300, 150, 500]) if (Math.abs(z - hz) < 26) ok = false; if (ok) jb.push(z); }
  const jbm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 0.9, 8), new THREE.MeshLambertMaterial({ color: new THREE.Color(0x7d7f86).convertSRGBToLinear() }), jb.length);   // concrete grey (a linear 0x9a9ca6 glowed near-white under headlights)
  jb.forEach((z, i) => { dm.position.set(700, 0.45, z + 4); dm.updateMatrix(); jbm.setMatrixAt(i, dm.matrix); if (i % 2 === 0) { const nxt = jb[i + 1] === z + 8 ? z + 16 : z + 8; addBox(699.4, 700.6, z, nxt, 'barrier', true); } });
  grp.add(jbm);
  // cranes
  for (const px of [-300, 0, 300]) {
    const legs = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ color: 0xd9531e });
    for (const [dx, dz] of [[-10, -4], [10, -4], [-10, 4], [10, 4]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.2, 36, 1.2), mat); l.position.set(px + dx + 38, 18, 715 + dz); legs.add(l); }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(34, 2.5, 3), mat); beam.position.set(px + 38, 37, 715); const arm = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 40), mat); arm.position.set(px + 38 + 12, 36, 700); legs.add(beam, arm); legs.children.forEach(o => o.castShadow = true); grp.add(legs);
    addBox(px + 38 - 11, px + 38 - 8.8, 710, 712, 'wall', true); addBox(px + 38 + 8.8, px + 38 + 11, 710, 712, 'wall', true); addBox(px + 38 - 11, px + 38 - 8.8, 718, 720, 'wall', true); addBox(px + 38 + 8.8, px + 38 + 11, 718, 720, 'wall', true);
  }
  // ---------- DRIFT PARK ----------
  (function () {
    const rr = rng(808), PW = PARK.x1 - PARK.x0, PL = PARK.z1 - PARK.z0, cx = (PARK.x0 + PARK.x1) / 2, cz = (PARK.z0 + PARK.z1) / 2;
    // pad: worn asphalt covered in old skid marks
    const pc = document.createElement('canvas'); pc.width = pc.height = 1024; const pg = pc.getContext('2d'); asphalt(pg, 1024, '#46474c', rr);
    for (let i = 0; i < 70; i++) {
      const x = rr() * 1024, y = rr() * 1024, r = 60 + rr() * 260, a0 = rr() * 6.3, a1 = a0 + 0.6 + rr() * 2.2, w = 5 + rr() * 4, sep = 22 + rr() * 8;
      pg.strokeStyle = `rgba(10,10,12,${0.18 + rr() * 0.3})`; pg.lineWidth = w; for (const o of [0, sep]) { pg.beginPath(); pg.arc(x, y, r + o, a0, a1); pg.stroke(); }
    }
    const padT = tex(pc); padT.repeat.set(PW / 80, PL / 80);
    const pad = new THREE.Mesh(new THREE.PlaneGeometry(PW, PL), new THREE.MeshStandardMaterial({ map: padT, roughness: 0.85, envMapIntensity: 0.3, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    pad.rotation.x = -Math.PI / 2; pad.position.set(cx, 0.025, cz); pad.receiveShadow = true; grp.add(pad);
    // circuit ribbon + kerbs + start line
    const N = trackPts.length, ribbon = (o0, o1, y, mat, uLen, po) => {
      const p = [], u = [], ix = [];
      let cum = 0;
      for (let i = 0; i <= N; i++) {
        const a = trackPts[(i - 1 + N) % N], c = trackPts[i % N], b = trackPts[(i + 1) % N]; let tx = b.x - a.x, tz = b.z - a.z; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
        if (i) cum += Math.hypot(c.x - trackPts[(i - 1) % N].x, c.z - trackPts[(i - 1) % N].z);
        for (const o of [o0, o1]) { p.push(c.x - tz * o, y, c.z + tx * o); u.push(o === o0 ? 0 : 1, cum / uLen); }
        if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(ix); g.computeVertexNormals();
      mat.polygonOffset = true; mat.polygonOffsetFactor = mat.polygonOffsetUnits = po; mat.side = THREE.DoubleSide;
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; grp.add(m); return m;
    };
    const trackT = roadTex('plain'); ribbon(-8, 8, 0.04, new THREE.MeshStandardMaterial({ map: trackT, color: 0xb8b8bc, roughness: 0.8, envMapIntensity: 0.3 }), 16, -3);
    const kc = document.createElement('canvas'); kc.width = 16; kc.height = 64; const kg = kc.getContext('2d'); kg.fillStyle = '#b5120e'; kg.fillRect(0, 0, 16, 32); kg.fillStyle = '#f2f2ee'; kg.fillRect(0, 32, 16, 32);
    const kT = new THREE.CanvasTexture(kc); kT.wrapT = THREE.RepeatWrapping;
    ribbon(8, 9.6, 0.05, new THREE.MeshStandardMaterial({ map: kT, roughness: 0.6 }), 5, -4); ribbon(-9.6, -8, 0.05, new THREE.MeshStandardMaterial({ map: kT, roughness: 0.6 }), 5, -4);
    for (const o of [-7.6, 7.6]) ribbon(o - 0.15, o + 0.15, 0.052, new THREE.MeshStandardMaterial({ color: 0xeeeeea, roughness: 0.6 }), 999, -5);
    const s0 = trackPts[0], s1 = trackPts[1], sa = Math.atan2(s1.x - s0.x, s1.z - s0.z);
    const cc = document.createElement('canvas'); cc.width = 128; cc.height = 16; const cg = cc.getContext('2d'); for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { cg.fillStyle = (i + j) % 2 ? '#111' : '#eee'; cg.fillRect(i * 8, j * 8, 8, 8); }
    const sl = new THREE.Mesh(new THREE.PlaneGeometry(16, 2), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(cc), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    sl.rotation.set(-Math.PI / 2, 0, 0); sl.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), sa); sl.position.set(s0.x, 0.06, s0.z); grp.add(sl);
    // skidpad: painted rings + cones
    for (const r of [12, SKID.r]) { const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.25, r + 0.25, 72), new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 })); ring.rotation.x = -Math.PI / 2; ring.position.set(SKID.x, 0.05, SKID.z); grp.add(ring); }
    const cones = []; for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; cones.push([SKID.x + Math.cos(a) * (SKID.r + 4), SKID.z + Math.sin(a) * (SKID.r + 4)]); }
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; cones.push([SKID.x + Math.cos(a) * 3, SKID.z + Math.sin(a) * 3]); }
    const coneM = new THREE.InstancedMesh(new THREE.ConeGeometry(0.28, 0.75, 10), new THREE.MeshStandardMaterial({ color: 0xff6a12, roughness: 0.5 }), cones.length);
    cones.forEach(([x, z], i) => { dm.rotation.set(0, 0, 0); dm.position.set(x, 0.38, z); dm.updateMatrix(); coneM.setMatrixAt(i, dm.matrix); }); grp.add(coneM);
    // tyre walls round the pad (gap for the entrance road)
    const tyres = [], wall = (x0, z0, x1, z1) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.floor(l / 0.72); for (let i = 0; i < n; i++) tyres.push([lerp(x0, x1, (i + 0.5) / n), lerp(z0, z1, (i + 0.5) / n)]); addBox(Math.min(x0, x1) - 0.6, Math.max(x0, x1) + 0.6, Math.min(z0, z1) - 0.6, Math.max(z0, z1) + 0.6, 'barrier', false); };
    const X0 = PARK.x0 + 1, X1 = PARK.x1 - 1, Z0 = PARK.z0 + 1, Z1 = PARK.z1 - 1;
    wall(X0, Z0, X1, Z0); wall(X1, Z0, X1, Z1); wall(X0, Z1, X1, Z1); wall(X0, Z0, X0, -316); wall(X0, -284, X0, Z1);
    const tyM = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.36, 0.36, 1.05, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85 }), tyres.length);
    tyres.forEach(([x, z], i) => { dm.rotation.set(0, 0, 0); dm.position.set(x, 0.52, z); dm.updateMatrix(); tyM.setMatrixAt(i, dm.matrix); tyM.setColorAt(i, C(i % 8 < 4 ? '#141416' : (i % 16 < 8 ? '#e8e8e4' : '#c8241f'))); });
    tyM.castShadow = true; grp.add(tyM);
    // grandstand (east side) and pit building (south)
    const GS = { p: [], n: [], c: [] }, st = C('#8d8b86');
    for (let k = 0; k < 7; k++) { const x = 908 + k * 2.4; rbox(GS, x, 926, -560, -400, 0, 0.9 * (k + 1), st); for (let z = -558; z < -402; z += 2.2) rbox(GS, x + 0.3, x + 1.0, z, z + 1.6, 0.9 * (k + 1), 0.9 * (k + 1) + 0.45, C(k % 2 ? '#c8241f' : '#1d5fbf')); }
    for (const z of [-556, -480, -404]) rbox(GS, 924, 925, z - 0.5, z + 0.5, 0, 11, C('#4a4d54'));
    rbox(GS, 908, 927, -562, -398, 11, 11.5, C('#e6e6e6'));
    rbox(GS, 768, 852, -714, -699, 0, 7.5, C('#d9d9dc'));
    for (let k = 0; k < 6; k++) rbox(GS, 772 + k * 13.5, 782 + k * 13.5, -699.4, -699, 0, 5, C('#3a3d44'));
    rbox(GS, 766, 854, -716, -697, 7.5, 7.9, C('#c8241f'));
    mkMesh(GS, roofMat, false); addBox(906, 927, -562, -398, 'wall'); addBox(768, 852, -714, -699, 'wall');
    // signs
    const sign = (txt, col, x, y, z, ry, w) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map: signTex(txt, col) })); m.position.set(x, y, z); m.rotation.y = ry; grp.add(m); return m; };
    sign('DRIFT PARK', '#ff2d95', 907.6, 15.5, -480, -Math.PI / 2, 40);
    sign('PIT LANE', '#00e5ff', 810, 10.2, -698.6, 0, 22);
    const gant = new THREE.MeshStandardMaterial({ color: 0x2c2f35, roughness: 0.6, metalness: 0.5 });
    const post = (x, z, h) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, h, 0.5), gant); m.position.set(x, h / 2, z); m.castShadow = true; grp.add(m); addBox(x - 0.3, x + 0.3, z - 0.3, z + 0.3, 'pole', true); };
    post(728, -311, 8); post(728, -289, 8); const beam = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.2, 23), gant); beam.position.set(728, 8, -300); grp.add(beam);
    sign('DRIFT PARK', '#ff2d95', 727.6, 8, -300, -Math.PI / 2, 20); sign('DRIFT PARK', '#ff2d95', 728.4, 8, -300, Math.PI / 2, 20);
    const nx = -Math.cos(sa), nz = Math.sin(sa);
    post(s0.x + nx * 11, s0.z + nz * 11, 7); post(s0.x - nx * 11, s0.z - nz * 11, 7);
    const sb = new THREE.Mesh(new THREE.BoxGeometry(23, 1.1, 0.5), gant); sb.position.set(s0.x, 7, s0.z); sb.rotation.y = sa; grp.add(sb);
    const sf = sign('DRIFT ZONE', '#ffd23a', s0.x, 8.6, s0.z, sa + Math.PI, 18); sf.translateZ(0.3);
    const sbk = sign('DRIFT ZONE', '#ffd23a', s0.x, 8.6, s0.z, sa, 18); sbk.translateZ(0.3);
    // floodlight towers
    const fl = [[738, -480], [738, -640], [906, -330], [906, -640], [820, -264], [790, -694]];
    const floodMat = new THREE.MeshBasicMaterial({ color: 0x777777 }); world.floodMat = floodMat;
    for (const [x, z] of fl) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.45, 20, 8), gant); m.position.set(x, 10, z); m.castShadow = true; grp.add(m); addBox(x - 0.5, x + 0.5, z - 0.5, z + 0.5, 'pole', true);
      const h = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.6, 0.6), floodMat); h.position.set(x, 20.5, z); h.lookAt(cx, 0, cz); grp.add(h);
    }
  })();
  // ---------- night life: lamp glow, landmarks, beacons, boats ----------
  const anim = world.anim = { t: 0 };
  const glowTex = (function () { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  (function () {   // warm pools of light under every street lamp
    const pg = new THREE.PlaneGeometry(15, 15); pg.rotateX(-Math.PI / 2);
    const pm = new THREE.MeshBasicMaterial({ map: glowTex, color: 0x000000, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    const pools = new THREE.InstancedMesh(pg, pm, lampPos.length), d = new THREE.Object3D();
    lampPos.forEach((l, i) => { const x = l.x - l.nx * l.side * 3.2, z = l.z - l.nz * l.side * 3.2; d.position.set(x, world.groundAt(x, z) + 0.07, z); d.updateMatrix(); pools.setMatrixAt(i, d.matrix); });
    pools.renderOrder = 2; grp.add(pools); anim.poolMat = pm;
  })();
  // blinking red aircraft beacons on the tallest towers
  const pointsMat = (size, frag) => new THREE.ShaderMaterial({ uniforms: { uT: { value: 0 }, uN: { value: 0 }, uS: { value: size } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: 'attribute float ph; attribute vec3 col; varying float vP; varying vec3 vC; uniform float uS; void main(){ vP=ph; vC=col; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize=clamp(uS*700.0/-mv.z,2.5,40.0); gl_Position=projectionMatrix*mv; }',
    fragmentShader: 'uniform float uT,uN; varying float vP; varying vec3 vC; void main(){ float d=length(gl_PointCoord-0.5); if(d>0.5) discard; ' + frag + ' gl_FragColor=vec4(vC*k*smoothstep(0.5,0.0,d),1.0); }' });
  const ptsGeo = (pos, ph, col) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('ph', new THREE.Float32BufferAttribute(ph, 1)); g.setAttribute('col', new THREE.Float32BufferAttribute(col, 3)); return g; };
  (function () {
    const n = tallTops.length / 3, ph = [], col = []; for (let i = 0; i < n; i++) { ph.push(R()); col.push(4, 0.15, 0.1); }
    const m = pointsMat(1.6, 'float k=(0.15+0.85*step(0.75,fract(uT*0.7+vP)))*(0.3+0.7*uN);'); const pts = new THREE.Points(ptsGeo(tallTops, ph, col), m); pts.frustumCulled = false; grp.add(pts); anim.beacons = m;
  })();
  // harbor ferris wheel on the central pier
  (function () {
    const W = new THREE.Group(), cx = 0, cz = 700, cy = 31, Rr = 26; W.position.set(cx, cy, cz); grp.add(W);
    const steel = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, roughness: 0.4, metalness: 0.6 }), wheel = new THREE.Group(); W.add(wheel);
    for (const z of [-1.6, 1.6]) { const t = new THREE.Mesh(new THREE.TorusGeometry(Rr, 0.32, 6, 72), steel); t.position.z = z; wheel.add(t); const t2 = new THREE.Mesh(new THREE.TorusGeometry(Rr * 0.55, 0.2, 6, 48), steel); t2.position.z = z; wheel.add(t2); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 4.6, 16), steel); hub.rotation.x = Math.PI / 2; wheel.add(hub);
    const N = 16, gond = [], gMats = ['#ff2d95', '#00e5ff', '#ffd23a', '#7a3cff'].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, metalness: 0.2, emissive: c, emissiveIntensity: 0.15 }));
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2;
      for (const z of [-1.6, 1.6]) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.18, Rr, 0.18), steel); sp.position.set(Math.cos(a) * Rr / 2, Math.sin(a) * Rr / 2, z); sp.rotation.z = a - Math.PI / 2; wheel.add(sp); }
      const gp = new THREE.Group(); gp.position.set(Math.cos(a) * Rr, Math.sin(a) * Rr, 0); wheel.add(gp);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 2.4), gMats[i % 4]); cab.position.y = -2.2; const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 1.8, 0.5, 4), steel); roof.position.y = -0.9; roof.rotation.y = Math.PI / 4; gp.add(cab, roof); gond.push(gp);
    }
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const L = Math.hypot(14, cy), leg = new THREE.Mesh(new THREE.BoxGeometry(0.9, L, 0.9), steel); leg.position.set(cx + sx * 7, cy / 2, cz + sz * 3.4); leg.rotation.z = sx * Math.atan2(14, cy); grp.add(leg); }
    addBox(cx - 15, cx - 13, cz - 4.5, cz + 4.5, 'pole'); addBox(cx + 13, cx + 15, cz - 4.5, cz + 4.5, 'pole');
    // chasing rim lights
    const pos = [], ph = [], col = []; for (const z of [-1.9, 1.9]) for (let i = 0; i < 120; i++) { const a = i / 120 * Math.PI * 2; pos.push(Math.cos(a) * Rr, Math.sin(a) * Rr, z); ph.push(i / 120); col.push(1, 1, 1); }
    for (let i = 0; i < N; i++) for (let k = 1; k <= 8; k++) { const a = i / N * Math.PI * 2, r = Rr * k / 8.5; pos.push(Math.cos(a) * r, Math.sin(a) * r, 1.9); ph.push(k / 8 * 0.5 + i / N); col.push(1, 1, 1); }
    const lm = pointsMat(1.5, 'vec3 h=0.5+0.5*cos(6.2832*(fract(vP*2.0-uT*0.25)+vec3(0.0,0.33,0.67))); float k=(0.4+0.6*smoothstep(0.55,1.0,fract(vP*6.0-uT*0.8)))*uN*2.2; gl_FragColor=vec4(h*k*smoothstep(0.5,0.0,d),1.0); return;');
    const lights = new THREE.Points(ptsGeo(pos, ph, col), lm); lights.frustumCulled = false; wheel.add(lights);
    anim.wheel = wheel; anim.gond = gond; anim.wheelMat = lm;
  })();
  // lighthouse on a rock out in the bay with a sweeping beam
  (function () {
    const x = 470, z = 800, isl = new THREE.Mesh(new THREE.CylinderGeometry(12, 17, 5, 10), new THREE.MeshLambertMaterial({ color: 0x4a4a52 })); isl.position.set(x, -1.5, z); grp.add(isl);
    const H = 26, seg = 6;
    for (let i = 0; i < seg; i++) { const r0 = 3.4 - i / seg * 1.3, r1 = 3.4 - (i + 1) / seg * 1.3, m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, H / seg, 16), new THREE.MeshLambertMaterial({ color: i % 2 ? 0xf2efe8 : 0xd8262e })); m.position.set(x, 1 + (i + 0.5) * H / seg, z); grp.add(m); }
    const room = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 2.4, 12), new THREE.MeshBasicMaterial({ color: 0xffe9b0 })); room.position.set(x, 1 + H + 1.2, z); grp.add(room);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(2.5, 2.2, 12), new THREE.MeshLambertMaterial({ color: 0x23242a })); cap.position.set(x, 1 + H + 3.5, z); grp.add(cap);
    const beam = new THREE.Group(); beam.position.set(x, 1 + H + 1.2, z); grp.add(beam);
    const bg = new THREE.ConeGeometry(9, 160, 20, 1, true); bg.rotateX(-Math.PI / 2); bg.translate(0, 0, 80);
    const bm = new THREE.ShaderMaterial({ uniforms: { uN: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying float vZ; void main(){ vZ=position.z/160.0; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform float uN; varying float vZ; void main(){ gl_FragColor=vec4(vec3(1.0,0.92,0.7)*0.32*uN*pow(1.0-vZ,2.0),1.0); }' });
    for (const r of [0, Math.PI]) { const b = new THREE.Mesh(bg, bm); b.rotation.y = r; beam.add(b); }
    anim.beam = beam; anim.beamMat = bm; anim.lightRoom = room.material;
  })();
  // boats cruising the bay with nav lights
  (function () {
    const hullG = new THREE.BoxGeometry(4, 1.6, 12), cabG = new THREE.BoxGeometry(3, 1.8, 4.5), boats = [];
    const paths = [[0, 900, 260, 70, 0.018], [-420, 860, 150, 60, -0.025], [300, 930, 180, 40, 0.022], [-760, 200, 60, 260, 0.012], [1150, 1060, 160, 50, -0.014]];
    for (const [px, pz, rx, rz, w] of paths) {
      const b = new THREE.Group(), hull = new THREE.Mesh(hullG, new THREE.MeshLambertMaterial({ color: R() < 0.5 ? 0xf2f2f2 : 0x24304a })), cab = new THREE.Mesh(cabG, new THREE.MeshLambertMaterial({ color: 0xe8e8e8, emissive: 0xffd590, emissiveIntensity: 0 }));
      hull.position.y = 0.1; cab.position.set(0, 1.6, -1.5); b.add(hull, cab);
      const nav = new THREE.Points(ptsGeo([1.9, 1.3, 2, -1.9, 1.3, 2, 0, 3.4, -1.5], [0, 0, 0.5], [0, 3, 0.6, 3, 0.1, 0.1, 3, 3, 3]), pointsMat(0.35, 'float k=0.25+0.75*uN;')); b.add(nav);
      grp.add(b); boats.push({ b, px, pz, rx, rz, w, a: R() * 6.28, cab: cab.material, nav: nav.material });
    }
    anim.boats = boats;
  })();
  // runway edge lights (pulse toward the threshold) + parked jets on the apron
  (function () {
    const pos = [], ph = [], col = [];
    for (let z = AF.z0 + 10; z < AF.z1; z += 30) for (const x of [AF.x0 + 1.5, AF.x1 - 1.5]) { pos.push(x, 0.9, z); ph.push((z - AF.z0) / (AF.z1 - AF.z0)); col.push(3, 2.4, 1.2); }
    for (let x = AF.x0 + 4; x < AF.x1; x += 6) for (const z of [AF.z0 + 2, AF.z1 - 2]) { pos.push(x, 0.9, z); ph.push(0); col.push(z < 0 ? 0.3 : 3, z < 0 ? 3 : 0.3, 0.4); }
    const m = pointsMat(1.1, 'float k=(0.35+0.65*smoothstep(0.85,1.0,fract(vP*3.0-uT*0.6)))*(0.25+0.75*uN);'); const pts = new THREE.Points(ptsGeo(pos, ph, col), m); pts.frustumCulled = false; grp.add(pts); anim.rwy = m;
    const white = new THREE.MeshStandardMaterial({ color: 0xeef0f4, roughness: 0.35, metalness: 0.3 }), stripe = new THREE.MeshStandardMaterial({ color: 0xff2d95, roughness: 0.4 }), dark = new THREE.MeshStandardMaterial({ color: 0x1a2230, roughness: 0.2, metalness: 0.5 });
    for (const [x, z, yaw] of [[1262, 330, -2.2], [1262, 375, -2.2]]) {
      const j = new THREE.Group(), fus = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.2, 26, 14), white); fus.rotation.x = Math.PI / 2; j.add(fus);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(1.5, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), white); nose.rotation.x = Math.PI / 2; nose.position.z = 13; j.add(nose);
      const cock = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.6, 2.2), dark); cock.position.set(0, 1.1, 11.6); j.add(cock);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(24, 0.35, 4.5), white); wing.position.set(0, -0.4, 1); j.add(wing);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 5, 3.5), stripe); tail.position.set(0, 2.6, -11.5); const st = new THREE.Mesh(new THREE.BoxGeometry(8, 0.3, 2.4), white); st.position.set(0, 0.6, -11.8); j.add(tail, st);
      for (const sx of [-5, 5]) { const en = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 3.4, 12), dark); en.rotation.x = Math.PI / 2; en.position.set(sx, -1.3, 2.4); j.add(en); }
      j.position.set(x, 3.0, z); j.rotation.y = yaw; j.traverse(o => { if (o.isMesh) o.castShadow = true; }); grp.add(j);
      const sy = Math.sin(yaw), cy = Math.cos(yaw); for (const t of [-10, -4, 2, 8]) { const bx = x + sy * t, bz = z + cy * t; addBox(bx - 1.8, bx + 1.8, bz - 1.8, bz + 1.8, 'wall', true); }
    }
  })();
  // water ripples: tiled normal map that slowly scrolls
  (function () {
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), img = g.createImageData(S, S), h = new Float32Array(S * S);
    for (let o = 0; o < 4; o++) { const f = 4 << o, amp = 1 / (o + 1); const ph = R() * 6.28, ph2 = R() * 6.28; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) h[j * S + i] += amp * (Math.sin((i / S) * f * 6.283 + ph + Math.sin((j / S) * 6.283 * 2) * 1.5) + Math.sin((j / S) * f * 6.283 + ph2 + Math.sin((i / S) * 6.283 * 3)));}
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const dx = h[j * S + (i + 1) % S] - h[j * S + (i + S - 1) % S], dy = h[((j + 1) % S) * S + i] - h[((j + S - 1) % S) * S + i], k = (j * S + i) * 4; img.data[k] = 128 + dx * 40; img.data[k + 1] = 128 + dy * 40; img.data[k + 2] = 255; img.data[k + 3] = 255; }
    g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(160, 160);
    const wm = world.water.material; wm.normalMap = t; wm.normalScale.set(0.35, 0.35); wm.roughness = 0.08; wm.needsUpdate = true; anim.waterN = t;
  })();
  world.fireworkSpots = [[0, 860, 4], [-250, 880, 4], [823, -480, 5], [560, 10, 5]];

  // ---------- spots: shops, garage, markers ----------
  world.shops = Object.values(world.spots).filter(s => s.type === 'shop'); world.garageSpot = Object.values(world.spots).find(s => s.type === 'garage');
  world.home = { x: world.garageSpot.x - 20, z: -145, yaw: Math.PI / 2 };

  // ---------- collectible chips ----------
  const chips = [];
  (function () {
    const put = (x, z, up) => { chips.push({ x, z, up: up || 1.3, got: false }); };
    for (const j of jumps) put(j.tx + Math.sin(j.yaw) * 1, j.tz + Math.cos(j.yaw) * 1, 3.2);
    const hp = [[-300, -700], [-480, -860], [-120, -820], [30, -680], [200, -560], [-560, -520], [-380, -760], [-700, -680]];
    for (const [x, z] of hp) put(x + (R() - 0.5) * 20, z + (R() - 0.5) * 20);
    for (const x of [-300, -150, 0, 150, 300]) put(x + 30, 735);
    put(-30, 500); put(200, 540); put(-200, 540);
    put(75, 100); put(-225, 75); put(375, 225); put(-420, -300); put(420, 420); put(-12, -12);
    put(640, 470); put(560, 40); put(SKID.x, SKID.z, 2.4); put(868, -330);
    put(1330, 640); put(1240, 250); put(1160, -150); put(990, -650); put(-380, -1120); put(-40, -1180); put(200, -1330); put(600, -1080); put(990, 600);
  })();
  world.chips = chips;
  const chipGeo = new THREE.OctahedronGeometry(0.7), chipMats = [new THREE.MeshBasicMaterial({ color: 0x00e5ff }), new THREE.MeshBasicMaterial({ color: 0xff2d95 })];
  chips.forEach((c, i) => { c.id = i; c.mesh = new THREE.Mesh(chipGeo, chipMats[i % 2]); c.y = world.groundAt(c.x, c.z) + c.up; c.mesh.position.set(c.x, c.y, c.z); c.mesh.visible = !G.save.tokens.includes(i); c.got = !c.mesh.visible; grp.add(c.mesh); });

  // ---------- helpers ----------
  world.nearestRoad = function (x, z, kinds) {
    let best = 1e9, out = { x, z, yaw: 0, edge: null };
    for (const e of edges) { if (e.kind === 'dirt' && !(kinds && kinds.dirt)) continue; for (let i = 1; i < e.pts.length; i++) { const a = e.pts[i - 1], b = e.pts[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = clamp(((x - a.x) * dx + (z - a.z) * dz) / l2, 0, 1), px = a.x + dx * t, pz = a.z + dz * t, d = (px - x) * (px - x) + (pz - z) * (pz - z); if (d < best) { best = d; out = { x: px, z: pz, yaw: Math.atan2(dx, dz), edge: e, i }; } } }
    return out;
  };
  world.nearestNode = function (x, z) { let b = 0, bd = 1e12; for (let i = 0; i < nodes.length; i++) { const d = (nodes[i].x - x) ** 2 + (nodes[i].z - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  world.zoneAt = function (x, z) {
    if (inPark(x, z) || (x > 717 && x < PARK.x0 && Math.abs(z + 300) < 12)) return 'DRIFT PARK';
    if (inBox(x, z, AF, 40) || inBox(x, z, APRON, 20)) return 'AIRFIELD'; if (z < -950) return 'FROST PEAKS'; if (desertK(x, z) > 0.5) return 'RED ROCK DESERT';
    if (z > 560 && Math.abs(x) < 400) return 'HARBOR PIERS'; if (Math.abs(x - 700) < 40) return 'COAST HIGHWAY'; if (z < -470) return 'SUMMIT HILLS';
    if (inDocks(x, z)) return 'DOCKS'; if (Math.abs(x) <= 240 && Math.abs(z) <= 240) return 'DOWNTOWN'; if (inCity(x, z)) return Math.abs(x) > 300 || Math.abs(z) > 300 ? 'SUBURBS' : 'MIDTOWN'; if (x > 460 && x < 690) return 'EAST FIELD'; return 'OUTSKIRTS';
  };

  // ---------- minimap prerender ----------
  const mapC = document.createElement('canvas'); mapC.width = mapC.height = 2 * HALF; const mg = mapC.getContext('2d');
  (function () {
    mg.fillStyle = '#071a2a'; mg.fillRect(0, 0, 2 * HALF, 2 * HALF);
    const img = mg.createImageData(NC, NC), tmp = document.createElement('canvas'); tmp.width = tmp.height = NC;
    for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++) { const s = SR[j * NC + i], h = heightAt(-HALF + i * CELL, -HALF + j * CELL), k = (j * NC + i) * 4; let r = 24, g = 40, b = 34;
      if (s === 5) { r = 8; g = 28; b = 48; } else if (s === 4) { r = 70; g = 64; b = 48; } else if (s === 2) { r = 34; g = 36; b = 52; } else if (s === 3) { r = 80; g = 62; b = 40; } else { const q = clamp(h / 34, 0, 1); r = 22 + q * 40; g = 46 + q * 30; b = 30 + q * 20; }
      img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255; }
    tmp.getContext('2d').putImageData(img, 0, 0); mg.imageSmoothingEnabled = true; mg.drawImage(tmp, 0, 0, 2 * HALF, 2 * HALF);
    mg.fillStyle = '#3c3e4c'; for (const b of [AF, APRON]) mg.fillRect(b.x0 + HALF, b.z0 + HALF, b.x1 - b.x0, b.z1 - b.z0); mg.fillStyle = '#e8e8e0'; for (let z = AF.z0 + 30; z < AF.z1 - 30; z += 40) mg.fillRect((AF.x0 + AF.x1) / 2 + HALF - 1.5, z + HALF, 3, 20);
    mg.fillStyle = '#14152a'; for (const bx of Object.values(hash)) { }
    const seen = new Set(); hash.forEach(a => a.forEach(b => { if (!seen.has(b) && b.kind === 'wall') { seen.add(b); mg.fillStyle = '#1b1d36'; mg.fillRect(b.x0 + HALF, b.z0 + HALF, b.x1 - b.x0, b.z1 - b.z0); } }));
    for (const p of piers) { mg.fillStyle = '#3a3d52'; mg.fillRect(p.x0 + HALF, p.z0 + HALF, p.x1 - p.x0, p.z1 - p.z0); }
    for (const e of edges) { mg.beginPath(); e.pts.forEach((p, i) => i ? mg.lineTo(p.x + HALF, p.z + HALF) : mg.moveTo(p.x + HALF, p.z + HALF)); mg.lineCap = 'round'; mg.lineJoin = 'round'; mg.strokeStyle = e.kind === 'dirt' ? '#8a6a40' : e.kind === 'hwy' ? '#f0a050' : '#6a6e90'; mg.lineWidth = e.kind === 'hwy' ? 18 : e.kind === 'dirt' ? 6 : e.w * 0.8; mg.stroke(); }
    mg.fillStyle = '#3c3e4c'; mg.fillRect(PARK.x0 + HALF, PARK.z0 + HALF, PARK.x1 - PARK.x0, PARK.z1 - PARK.z0);
    mg.beginPath(); trackPts.forEach((p, i) => i ? mg.lineTo(p.x + HALF, p.z + HALF) : mg.moveTo(p.x + HALF, p.z + HALF)); mg.closePath(); mg.strokeStyle = '#ff2d95'; mg.lineWidth = 16; mg.stroke(); mg.strokeStyle = '#5a5d70'; mg.lineWidth = 12; mg.stroke();
    mg.beginPath(); mg.arc(SKID.x + HALF, SKID.z + HALF, SKID.r, 0, 7); mg.strokeStyle = '#ff2d95'; mg.lineWidth = 3; mg.stroke();
    mg.strokeStyle = '#2a2d44'; for (const e of edges) { if (e.kind === 'dirt') continue; mg.beginPath(); e.pts.forEach((p, i) => i ? mg.lineTo(p.x + HALF, p.z + HALF) : mg.moveTo(p.x + HALF, p.z + HALF)); mg.lineWidth = e.kind === 'hwy' ? 14 : e.w * 0.55; mg.stroke(); }
  })();
  world.mapCanvas = mapC;
  const arrow = (c, x, y, a, s, col) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = col; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -s); c.lineTo(s * 0.75, s * 0.8); c.lineTo(0, s * 0.4); c.lineTo(-s * 0.75, s * 0.8); c.closePath(); c.fill(); c.stroke(); c.restore(); };
  function drawMarkers(c, G, s, px, pz, labels) {
    const M = G.markerList || [];
    for (const m of M) { if (m.hidden) continue; const x = (m.x - px) * s, y = (m.z - pz) * s; c.fillStyle = m.color || '#00e5ff'; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); if (m.shape === 'sq') c.rect(x - 5 * (labels ? 1.3 : 1), y - 5 * (labels ? 1.3 : 1), 10 * (labels ? 1.3 : 1), 10 * (labels ? 1.3 : 1)); else c.arc(x, y, (labels ? 8 : 5.5), 0, 7); c.fill(); c.stroke(); if (labels && m.label) { c.fillStyle = '#fff'; c.font = '600 15px Rajdhani'; c.textAlign = 'center'; c.fillText(m.label, x, y - 12); } }
    if (G.police) for (const cp of G.police.cops) { const x = (cp.phys.x - px) * s, y = (cp.phys.z - pz) * s; c.fillStyle = (G.time * 4 | 0) % 2 ? '#ff2040' : '#3060ff'; c.beginPath(); c.arc(x, y, labels ? 5 : 4, 0, 7); c.fill(); }
  }
  // GPS line along G.route (from G.routeFrom), drawn in map space around (ox, oz)
  function drawRoute(c, G, s, ox, oz, lw, maxD) {
    const rt = G.route; if (!rt || rt.length < 2) return; const ph = G.player.phys; let started = false;
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.beginPath();
    for (let i = G.routeFrom || 0; i < rt.length; i++) { const q = rt[i]; if (maxD && Math.hypot(q.x - ph.x, q.z - ph.z) > maxD) { if (started) break; continue; } const x = (q.x - ox) * s, y = (q.z - oz) * s; started ? c.lineTo(x, y) : c.moveTo(x, y); started = true; }
    c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = lw + 4; c.stroke(); c.strokeStyle = '#ffd23a'; c.lineWidth = lw; c.stroke(); c.restore();
  }
  world.drawMini = function (c, G) {
    const ph = G.player.phys, R_ = 210, sc = 1.05, W = 420; c.clearRect(0, 0, W, W); c.save(); c.beginPath(); c.arc(R_, R_, R_, 0, 7); c.clip(); c.fillStyle = '#071a2a'; c.fillRect(0, 0, W, W);
    c.translate(R_, R_); c.rotate(-Math.PI / 2 - Math.atan2(Math.cos(ph.yaw), Math.sin(ph.yaw))); c.scale(sc, sc);
    c.drawImage(mapC, -(ph.x + HALF), -(ph.z + HALF)); drawRoute(c, G, 1, ph.x, ph.z, 9, 320); drawMarkers(c, G, 1, ph.x, ph.z, false);
    const wp = G.waypoint; if (wp) { const dx = wp.x - ph.x, dz = wp.z - ph.z, d = Math.hypot(dx, dz), lim = (R_ - 16) / sc; const k = d > lim ? lim / d : 1; c.fillStyle = '#ffd23a'; c.strokeStyle = '#000'; c.lineWidth = 2; c.beginPath(); c.arc(dx * k, dz * k, 7, 0, 7); c.fill(); c.stroke(); }
    c.restore(); arrow(c, R_, R_, 0, 11, '#ffffff');
    const lbl = $('miniLbl'); if (lbl) { const z = world.zoneAt(ph.x, ph.z); if (lbl.textContent !== z) lbl.textContent = z; }
  };
  const $ = id => document.getElementById(id);
  world.drawBig = function (c, G) {
    const ph = G.player.phys, s = 900 / (2 * HALF); c.clearRect(0, 0, 900, 900); c.drawImage(mapC, 0, 0, 900, 900); c.save(); c.translate(450, 450); c.scale(s, s); c.translate(-0, -0);
    c.save(); c.translate(-HALF * 0 , 0); c.restore(); c.restore();
    c.save(); c.scale(s, s); c.translate(HALF, HALF); drawRoute(c, G, 1, 0, 0, 10, 0); drawMarkersBig(c, G); c.restore();
    const px = (ph.x + HALF) * s, pz = (ph.z + HALF) * s; arrow(c, px, pz, ph.yaw + Math.PI, 12, '#ffffff'); if (G.waypoint) { c.fillStyle = '#ffd23a'; c.beginPath(); c.arc((G.waypoint.x + HALF) * s, (G.waypoint.z + HALF) * s, 8, 0, 7); c.fill(); }
    function drawMarkersBig(c, G) { for (const m of G.markerList || []) { if (m.hidden) continue; c.fillStyle = m.color || '#00e5ff'; c.strokeStyle = '#000'; c.lineWidth = 4; c.beginPath(); c.arc(m.x, m.z, 18, 0, 7); c.fill(); c.stroke(); } }
    c.font = '600 14px Rajdhani'; c.textAlign = 'center'; const placed = [];
    const order = (G.markerList || []).filter(m => !m.hidden && m.label).sort((a, b) => (a.type === 'jump') - (b.type === 'jump'));
    for (const m of order) {
      const x = (m.x + HALF) * s, w = c.measureText(m.label).width + 6; let y = (m.z + HALF) * s - 12, ok = false;
      for (const dy of [0, 26, -14, 40]) { const r = { x0: x - w / 2, x1: x + w / 2, y0: y + dy - 12, y1: y + dy + 3 }; if (!placed.some(p => r.x0 < p.x1 && r.x1 > p.x0 && r.y0 < p.y1 && r.y1 > p.y0)) { placed.push(r); y += dy; ok = true; break; } }
      if (!ok) continue; c.fillStyle = 'rgba(5,8,20,0.7)'; c.fillRect(x - w / 2, y - 12, w, 15); c.fillStyle = '#fff'; c.fillText(m.label, x, y);
    }
    c.fillStyle = '#8899bb'; c.font = '700 16px Orbitron'; for (const [t, x, z] of [['DOWNTOWN', 0, -20], ['DOCKS', 0, 380], ['SUMMIT HILLS', -200, -700], ['COAST HWY', 700, -600], ['EAST FIELD', 560, -60], ['DRIFT PARK', 822, -480], ['FROST PEAKS', 150, -1250], ['RED ROCK DESERT', 1180, -760], ['AIRFIELD', 1330, 790]]) c.fillText(t, (x + HALF) * s, (z + HALF) * s);
  };

  // ---------- per-frame update ----------
  let chipT = 0;
  // lighting / landmark animation only (also runs behind the title screen)
  world.ambient = function (dt, G) {
    const night = G.night, rain = G.rain;
    for (const m of world.wallMats) m.emissiveIntensity = 0.06 + night * 1.0;
    world.lampHeads.material.color.setRGB(0.4 + night * 2.6, 0.4 + night * 2.1, 0.35 + night * 1.1);
    anim.t += dt; const at = anim.t, nl = sst(0.25, 0.75, night); DH.treeGeo.wind.value = at; DH.treeGeo.gust.value = 1 + rain * 2.2;
    anim.poolMat.color.setRGB(0.55 * nl, 0.4 * nl, 0.22 * nl);
    anim.beacons.uniforms.uT.value = at; anim.beacons.uniforms.uN.value = night; anim.wheelMat.uniforms.uT.value = at; anim.wheelMat.uniforms.uN.value = 0.25 + nl * 0.75;
    anim.wheel.rotation.z = at * 0.045; for (const g of anim.gond) g.rotation.z = -anim.wheel.rotation.z;
    anim.beam.rotation.y = at * 0.9; anim.beamMat.uniforms.uN.value = nl; anim.lightRoom.color.setRGB(0.6 + nl * 3, 0.55 + nl * 2.6, 0.4 + nl * 1.6);
    for (const b of anim.boats) { b.a += b.w * dt; const x = b.px + Math.cos(b.a) * b.rx, z = b.pz + Math.sin(b.a) * b.rz, tx = -Math.sin(b.a) * b.rx * Math.sign(b.w), tz = Math.cos(b.a) * b.rz * Math.sign(b.w); b.b.position.set(x, -1.1 + Math.sin(at * 1.3 + b.px) * 0.15, z); b.b.rotation.set(Math.sin(at * 0.9 + b.pz) * 0.03, Math.atan2(tx, tz), Math.sin(at * 1.1 + b.px) * 0.04); b.cab.emissiveIntensity = nl * 0.8; b.nav.uniforms.uN.value = night; }
    anim.waterN.offset.set(at * 0.004, at * 0.0025); anim.rwy.uniforms.uT.value = at; anim.rwy.uniforms.uN.value = night; world.floodMat.color.setRGB(0.45 + night * 0.55, 0.45 + night * 0.55, 0.42 + night * 0.5);
    const wm = world.water.material; wm.color.setRGB(0.04 + 0.03 * (1 - night), 0.2 + 0.1 * (1 - night), 0.32 + 0.12 * (1 - night));
    for (const k in roadMats) { roadMats[k].roughness = k === 'dirt' ? 0.95 : 0.9 - rain * 0.6; roadMats[k].envMapIntensity = k === 'dirt' ? 0.25 : 0.25 + rain * 0.8; roadMats[k].color.setRGB(1 - rain * 0.35, 1 - rain * 0.35, 1 - rain * 0.3); }   // wet asphalt picks up the sky
  };
  let chunkT = 0;
  world.update = function (dt, G) {
    const ph0 = G.player.phys; world.ambient(dt, G);
    // far prop tiles (trees, lamps, rocks...) switch off past ~800 m, where the fog has already swallowed them
    if ((chunkT -= dt) <= 0) { chunkT = 0.3; const c = G.camera.position; for (const k of world.chunks) k.m.visible = Math.hypot(k.x - c.x, k.z - c.z) - k.r < (G.drawDist || 800); }
    const ip = inPark(ph0.x, ph0.z); if (ip && !world._inPark) G.toast('DRIFT PARK · 2× drift points · open asphalt, no traffic', 3500); world._inPark = ip;
    chipT += dt; const ph = G.player.phys;
    for (const c of chips) { if (c.got) continue; c.mesh.rotation.y += dt * 2; c.mesh.position.y = c.y + Math.sin(chipT * 2 + c.id) * 0.2; const dx = c.x - ph.x, dz = c.z - ph.z; if (dx * dx + dz * dz < 12 && Math.abs(ph.y - c.y) < 5) { c.got = true; c.mesh.visible = false; G.save.tokens.push(c.id); G.addCash(150, 'NEON CHIP ' + G.save.tokens.length + '/' + chips.length); DH.audio.coin(); if (G.save.tokens.length === chips.length) { G.addCash(5000, 'ALL CHIPS FOUND!'); } } }
  };
  world.chipCount = () => G.save.tokens.length;
  world.onPlayerLand = (imp, crash, air) => { G.missions && G.missions.onLand && G.missions.onLand(imp, crash, air); };
  world.onPlayerHit = (info, amt) => { G.police && G.police.onPlayerHit && G.police.onPlayerHit(info, amt); G.missions && G.missions.onHit && G.missions.onHit(info, amt); };
  world.onDrift = (dt, d, k) => { G.missions && G.missions.onDrift && G.missions.onDrift(dt, d, k); };
  world.onDriftBank = (pts, d) => {
    G.missions && G.missions.onDriftBank && G.missions.onDriftBank(pts, d);
    const ph = G.player.phys; if (inPark(ph.x, ph.z) && pts > (G.save.parkBest || 0)) { G.save.parkBest = pts; G.msg('PARK RECORD ' + pts.toLocaleString(), '#ffd23a'); }
  };
  world.driftMult = (x, z) => inPark(x, z) ? 2 : 1;
  world.parkSpawn = { x: 760, z: -300, yaw: Math.PI / 2 };
  world.afterSpawn = G => { G.traffic = new DH.Traffic(G, world); G.police = new DH.Police(G, world); G.missions = new DH.Missions(G, world); };
  const _stepFns = [];
  world.step = dt => { if (G.traffic) { G.traffic.step(dt); G.police.step(dt); G.missions.step(dt); } };
  world.sync = (alpha, dt) => { if (G.traffic) { G.traffic.sync(alpha); G.police.sync(alpha); G.missions.sync(alpha); } };
  world.sirenInfo = cam => G.police ? G.police.sirenInfo(cam) : { vol: 0, pan: 0 };
  world.snapAll = snap => { };
  // split world-spanning instanced meshes into ~240 m tiles with real bounds, so off-screen tiles skip both the main and shadow passes
  (function () {
    const v = new THREE.Vector3(), M4 = new THREE.Matrix4(), col = new THREE.Color();
    for (const im of grp.children.slice()) {
      if (!im.isInstancedMesh || im.count < 60) continue;
      const base = im.geometry; if (!base.boundingSphere) base.computeBoundingSphere();
      const cells = new Map(), CELLS = 240;
      for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, M4); v.setFromMatrixPosition(M4); const k = Math.floor(v.x / CELLS) * 4096 + Math.floor(v.z / CELLS); let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(i); }
      if (cells.size < 2) continue;
      for (const a of cells.values()) {
        const g = new THREE.BufferGeometry(); for (const n in base.attributes) g.setAttribute(n, base.attributes[n]); if (base.index) g.setIndex(base.index);
        const m = new THREE.InstancedMesh(g, im.material, a.length), bb = new THREE.Box3(); let sMax = 1;
        a.forEach((src, i) => { im.getMatrixAt(src, M4); m.setMatrixAt(i, M4); bb.expandByPoint(v.setFromMatrixPosition(M4)); sMax = Math.max(sMax, M4.getMaxScaleOnAxis()); if (im.instanceColor) { col.fromArray(im.instanceColor.array, src * 3); m.setColorAt(i, col); } });
        g.boundingSphere = bb.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += base.boundingSphere.radius * sMax + base.boundingSphere.center.length() * sMax + 1;
        m.frustumCulled = true; m.castShadow = im.castShadow; m.receiveShadow = im.receiveShadow; m.renderOrder = im.renderOrder; grp.add(m);
        if (im.userData.lod) { m.userData.lod = im.userData.lod; m.userData.lodBase = im.userData.lodBase; m.userData.srcIdx = a; }
        world.chunks.push({ m, x: g.boundingSphere.center.x, z: g.boundingSphere.center.z, r: g.boundingSphere.radius });
      }
      grp.remove(im);
    }
  })();
  if (DH.NY_BUILDINGS && DH.nyPopulate) DH.nyPopulate(world);
  if (DH.EXTRA_BUILDINGS && DH.skylinePopulate) DH.skylinePopulate(world, G);
  if (DH.DETAIL_PROPS && DH.propsPopulate) DH.propsPopulate(world, G);
  if (DH.STREET_PROPS && DH.streetPropsPopulate) DH.streetPropsPopulate(world, G);
  return world;
};
})(window);
