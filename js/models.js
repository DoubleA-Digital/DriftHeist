// Drift Heist - profile-lofted car models: real wheel arches, glass/trim/chrome materials, lights, dent deformation
(function (root) {
'use strict';
const DH = root.DH, THREE = root.THREE;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const sp = (v, p) => Math.sign(v) * Math.pow(Math.abs(v), p);

// material slots shared by every car geometry
const M = { PAINT: 0, GLASS: 1, TRIM: 2, UNDER: 3, CHROME: 4, LIVERY: 5, STRIPE: 6, TIRE: 7, HEAD: 8, TAIL: 9 };
const NMAT = 10;

// ---- geometry accumulator with per-material index lists ----
class Acc {
  constructor() { this.pos = []; this.col = []; this.idx = []; for (let i = 0; i < NMAT; i++) this.idx.push([]); this.color = [1, 1, 1]; }
  get n() { return this.pos.length / 3; }
  v(x, y, z) { this.pos.push(x, y, z); this.col.push(this.color[0], this.color[1], this.color[2]); }
  tri(m, a, b, c) { this.idx[m].push(a, b, c); }
  add(g, m) {
    const p = g.attributes.position, base = this.n;
    for (let i = 0; i < p.count; i++) this.v(p.getX(i), p.getY(i), p.getZ(i));
    if (g.index) { const ix = g.index.array; for (let i = 0; i < ix.length; i++) this.idx[m].push(ix[i] + base); }
    else for (let i = 0; i < p.count; i++) this.idx[m].push(base + i);
    g.dispose();
  }
  build() {
    const g = new THREE.BufferGeometry(), all = [];
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    for (let m = 0; m < NMAT; m++) { const L = this.idx[m]; if (!L.length) continue; g.addGroup(all.length, L.length, m); for (let i = 0; i < L.length; i++) all.push(L[i]); }
    g.setIndex(all); g.computeVertexNormals(); return g;
  }
}
// place a geometry: rotate (x, y, z order) then translate, then add
function put(acc, m, g, x, y, z, ry, rx, rz) { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); if (rz) g.rotateZ(rz); g.translate(x || 0, y || 0, z || 0); acc.add(g, m); }

// superellipse loft (used for small rounded parts)
function superLoft(S, nu, nv) {
  const pos = [], idx = [], z0 = S[0][0], z1 = S[S.length - 1][0];
  const at = t => { let i = 0; while (i < S.length - 2 && S[i + 1][0] < t) i++; const a = S[i], b = S[i + 1], k = clamp((t - a[0]) / (b[0] - a[0] || 1), 0, 1), s = k * k * (3 - 2 * k); return a.map((v, j) => v + (b[j] - v) * s); };
  for (let j = 0; j < nv; j++) {
    const st = at(z0 + (z1 - z0) * j / (nv - 1)), yc = (st[2] + st[3]) / 2, hh = (st[3] - st[2]) / 2;
    for (let i = 0; i < nu; i++) { const a = i / nu * Math.PI * 2; pos.push(sp(Math.cos(a), 2 / st[4]) * st[1], yc + sp(Math.sin(a), 2 / st[4]) * hh, st[0]); }
  }
  for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + (i + 1) % nu; idx.push(a, b, a + nu, b, b + nu, a + nu); }
  for (const [j, flip] of [[0, true], [nv - 1, false]]) {
    let cx = 0, cy = 0, cz = 0; for (let i = 0; i < nu; i++) { cx += pos[(j * nu + i) * 3]; cy += pos[(j * nu + i) * 3 + 1]; cz += pos[(j * nu + i) * 3 + 2]; }
    const ci = pos.length / 3; pos.push(cx / nu, cy / nu, cz / nu);
    for (let i = 0; i < nu; i++) { const a = j * nu + i, b = j * nu + (i + 1) % nu; flip ? idx.push(ci, b, a) : idx.push(ci, a, b); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}
// rounded box centred on the origin
function rbox(w, h, l, e, taper) {
  e = e || 4; const t = taper == null ? 0.82 : taper;
  return superLoft([[-l / 2, w / 2 * t, -h / 2, h / 2, e], [-l / 2 * 0.86, w / 2, -h / 2, h / 2, e], [l / 2 * 0.86, w / 2, -h / 2, h / 2, e], [l / 2, w / 2 * t, -h / 2, h / 2, e]], 14, 6);
}
function cyl(r, len, seg, open) { const g = new THREE.CylinderGeometry(r, r, len, seg || 14, 1, !!open); g.rotateZ(Math.PI / 2); return g; }   // axis along x

// ---- monotone cubic sampling of profile keys ----
function sampleKeys(K, t) {
  const n = K.length, nc = K[0].length; if (t <= K[0][0]) return K[0].slice(1); if (t >= K[n - 1][0]) return K[n - 1].slice(1);
  let i = 0; while (K[i + 1][0] < t) i++;
  const t0 = K[i][0], t1 = K[i + 1][0], h = t1 - t0, s = (t - t0) / h, out = [];
  const tan = (j, c) => {
    if (j === 0) return (K[1][c] - K[0][c]) / (K[1][0] - K[0][0]);
    if (j === n - 1) return (K[n - 1][c] - K[n - 2][c]) / (K[n - 1][0] - K[n - 2][0]);
    const d0 = (K[j][c] - K[j - 1][c]) / (K[j][0] - K[j - 1][0]), d1 = (K[j + 1][c] - K[j][c]) / (K[j + 1][0] - K[j][0]);
    return d0 * d1 <= 0 ? 0 : 2 / (1 / d0 + 1 / d1);
  };
  const s2 = s * s, s3 = s2 * s;
  for (let c = 1; c < nc; c++) out.push((2 * s3 - 3 * s2 + 1) * K[i][c] + (s3 - 2 * s2 + s) * h * tan(i, c) + (-2 * s3 + 3 * s2) * K[i + 1][c] + (s3 - s2) * h * tan(i + 1, c));
  return out;
}

// ---- body profiles ----
// keys: [t (-1 rear .. 1 front), yBottom, halfWidth, beltline, glassTopHalfWidth, glassTop, roof]  heights in fractions of H, widths of half-width
const PROF = {
  muscle: { keys: [[-1, .25, .84, .60, .82, .60, .62], [-.97, .19, .95, .70, .93, .70, .72], [-.85, .17, 1, .74, .95, .74, .76], [-.62, .17, 1, .74, .9, .74, .77], [-.5, .17, 1, .74, .8, .84, .88], [-.25, .17, 1, .74, .75, .98, 1], [.05, .17, 1, .74, .76, .98, 1], [.2, .17, 1, .74, .84, .82, .86], [.32, .17, 1, .73, .93, .73, .75], [.7, .17, 1, .70, .93, .70, .72], [.92, .18, .97, .64, .9, .64, .66], [.99, .22, .9, .56, .85, .56, .58], [1, .28, .82, .50, .78, .50, .52]],
    ws: [.05, .32], rw: [-.6, -.25], over: [[-.62, -.36, M.PAINT]], seams: [.36, -.24], flare: .04 },
  sport: { keys: [[-1, .26, .88, .56, .86, .56, .58], [-.96, .18, .97, .64, .95, .64, .66], [-.8, .16, 1, .66, .96, .66, .69], [-.45, .16, 1, .64, .8, .70, .76], [-.25, .16, 1, .62, .7, .95, 1], [0, .16, 1, .60, .7, .95, 1], [.18, .16, .99, .62, .8, .76, .80], [.36, .16, .98, .64, .92, .64, .66], [.62, .16, .97, .66, .92, .66, .67], [.85, .16, .95, .56, .9, .56, .58], [.97, .18, .9, .45, .86, .45, .47], [1, .23, .8, .38, .76, .38, .40]],
    ws: [0, .36], rw: [-.45, -.25], over: [[-.46, -.27, M.TRIM]], intake: [-.44, -.24], seams: [.38], flare: .06 },
  gt: { keys: [[-1, .24, .86, .56, .84, .56, .58], [-.96, .17, .97, .66, .95, .66, .68], [-.82, .16, 1, .68, .95, .68, .71], [-.62, .16, 1, .68, .86, .74, .78], [-.3, .16, 1, .68, .74, .96, 1], [.02, .16, 1, .68, .75, .96, 1], [.2, .16, 1, .67, .84, .76, .8], [.32, .16, .99, .68, .93, .68, .70], [.62, .16, .98, .68, .93, .68, .70], [.85, .16, .97, .62, .92, .62, .64], [.96, .17, .93, .54, .88, .54, .56], [1, .22, .84, .47, .8, .47, .49]],
    ws: [.02, .32], rw: [-.62, -.3], over: [[-.64, -.38, M.PAINT]], seams: [.33], flare: .045 },
  sedan: { keys: [[-1, .26, .86, .60, .84, .60, .62], [-.96, .19, .96, .70, .94, .70, .72], [-.8, .18, 1, .72, .95, .72, .74], [-.58, .18, 1, .72, .88, .74, .77], [-.4, .18, 1, .72, .76, .95, .98], [.08, .18, 1, .72, .76, .97, 1], [.26, .18, 1, .71, .86, .78, .82], [.36, .18, 1, .70, .93, .70, .72], [.75, .18, 1, .67, .93, .67, .69], [.95, .19, .97, .62, .9, .62, .64], [1, .25, .88, .55, .84, .55, .57]],
    ws: [.08, .36], rw: [-.58, -.4], over: [[-.6, -.45, M.PAINT], [-.12, -.06, M.TRIM]], seams: [.37, -.09, -.46], flare: .025 },
  hatch: { keys: [[-1, .24, .9, .60, .88, .60, .62], [-.97, .2, .97, .64, .9, .9, .93], [-.85, .19, 1, .64, .84, .98, 1], [.1, .19, 1, .63, .84, .98, 1], [.34, .19, 1, .62, .92, .64, .68], [.75, .19, .98, .58, .92, .58, .60], [.96, .2, .94, .52, .88, .52, .54], [1, .25, .88, .47, .84, .47, .49]],
    ws: [.1, .34], rw: [-1, -.85], over: [[-.97, -.8, M.PAINT], [-.25, -.19, M.TRIM]], seams: [.34, -.22], flare: .02 },
  suv: { keys: [[-1, .24, .92, .60, .9, .60, .62], [-.97, .22, .98, .62, .9, .9, .93], [-.93, .22, 1, .62, .86, .97, 1], [.15, .22, 1, .61, .86, .97, 1], [.33, .22, 1, .60, .9, .66, .7], [.4, .22, 1, .59, .95, .59, .62], [.9, .22, 1, .57, .95, .57, .6], [.98, .24, .97, .54, .93, .54, .57], [1, .28, .92, .50, .9, .50, .52]],
    ws: [.15, .4], rw: [-1, -.93], over: [[-.97, -.86, M.TRIM], [-.04, .04, M.TRIM]], seams: [.4, 0, -.46], flare: .05, clad: true },
  van: { keys: [[-1, .17, .96, .50, .95, .93, .95], [-.98, .15, 1, .50, .97, .97, 1], [.36, .15, 1, .50, .97, .97, 1], [.44, .15, 1, .50, .96, .90, .94], [.56, .15, 1, .49, .94, .58, .64], [.62, .15, 1, .47, .95, .47, .5], [.9, .16, .98, .43, .95, .43, .46], [.98, .18, .94, .39, .92, .39, .41], [1, .22, .88, .35, .86, .35, .37]],
    ws: [.42, .62], rw: [2, 2], over: [[-1, .28, M.PAINT, true], [.28, .34, M.TRIM]], seams: [.28, -.2], flare: .015, rearCap: M.PAINT },
  hyper: { keys: [[-1, .3, .86, .56, .84, .56, .58], [-.95, .2, .97, .64, .95, .64, .66], [-.8, .16, 1, .68, .95, .68, .71], [-.56, .15, 1, .7, .8, .7, .74], [-.38, .15, 1, .68, .6, .82, .88], [-.15, .15, .99, .66, .54, .93, .97], [.08, .15, .98, .66, .56, .9, .94], [.36, .15, .97, .68, .78, .72, .74], [.56, .15, .96, .69, .9, .69, .71], [.76, .15, .94, .6, .9, .6, .62], [.9, .16, .9, .48, .86, .48, .5], [.98, .19, .84, .38, .8, .38, .4], [1, .24, .76, .32, .72, .32, .34]],
    ws: [.08, .36], rw: [-.56, -.4], over: [[-.5, -.32, M.TRIM]], seams: [.34], flare: .07, sill: true, sculpt: true, swell: [0.05, 0.065], scoop: [-0.48, -0.2, 0.075], hoodStripe: [0.42, 0.95] },
  wedge: { keys: [[-1, .3, .9, .56, .88, .56, .58], [-.96, .2, .98, .64, .96, .64, .66], [-.8, .15, 1, .68, .96, .68, .7], [-.56, .15, 1, .7, .76, .7, .73], [-.36, .15, 1, .68, .58, .84, .88], [-.1, .15, .99, .66, .54, .92, .95], [.06, .15, .99, .66, .58, .89, .92], [.38, .15, .98, .68, .82, .7, .72], [.56, .15, .96, .68, .9, .68, .7], [.8, .15, .95, .52, .9, .52, .54], [1, .19, .86, .3, .82, .3, .32]],
    ws: [.06, .38], rw: [2, 2], over: [[-.38, -.26, M.TRIM]], seams: [.36], flare: .07, sill: true, sculpt: true, swell: [0.04, 0.055], scoop: [-0.54, -0.24, 0.09] },
  bus: { keys: [[-1, .12, .96, .42, .95, .93, .95], [-.98, .1, 1, .42, .98, .9, 1], [.97, .1, 1, .42, .98, .9, 1], [1, .12, .96, .42, .95, .93, .95]],
    ws: [2, 2], rw: [2, 2], over: [], seams: [], flare: 0, rearCap: M.PAINT, frontCap: M.PAINT },
  truckCab: { keys: [[-1, .15, .97, .48, .95, .9, .92], [-.92, .14, 1, .48, .95, .92, .95], [.5, .14, 1, .48, .95, .92, .95], [.78, .14, 1, .46, .97, .5, .53], [.82, .14, 1, .46, .97, .46, .5], [1, .16, .95, .42, .92, .42, .45]],
    ws: [.5, .8], rw: [2, 2], over: [[-1, -.9, M.PAINT, true]], seams: [.2], flare: 0, rearCap: M.PAINT }
};
const CARSTYLE = { bulldog: 'muscle', cruiser: 'sedan', vireo: 'sport', interceptor: 'gt', rhino: 'suv', courier: 'van', velox: 'hyper', furia: 'wedge', aero: 'hyper' };

// station cross-section in metres (half side, bottom centre -> top centre)
const sst = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
function station(P, t, B) {
  const k = sampleKeys(P.keys, t), H = B.H, hw = B.hw, z = t * B.hl + B.zo;
  const yb = k[0] * H, w = k[1] * hw, belt = k[2] * H, wg = k[3] * hw, gTop = k[4] * H, roof = k[5] * H;
  let f = 1, archY = -1, fn = 0;
  for (const a of B.axles) {
    const dz = z - a.z; f += (P.flare || 0) * Math.exp(-Math.pow(dz / (a.Ra * 1.25), 2));
    if (Math.abs(dz) < a.Ra) archY = Math.max(archY, a.r + Math.sqrt(a.Ra * a.Ra - dz * dz));
    fn = Math.max(fn, (a.r + a.Ra * 0.92 + 0.02) * Math.exp(-Math.pow(dz / (a.Ra * 1.25), 4)));   // crown needed to cover the tyre top
  }
  archY = Math.min(archY, Math.max(belt, fn) - 0.1);
  const wf = w * f, g = clamp((gTop - belt) / (0.05 * H), 0, 1), sh = belt - yb;
  const sc = P.sculpt ? 1 : 0, R = [[0, yb], [w * (0.84 - 0.1 * sc), yb], [wf * (0.965 - 0.06 * sc), yb + sh * (0.1 + 0.03 * sc)], [wf * (0.995 - 0.02 * sc), yb + sh * 0.3], [wf, yb + sh * (0.55 + 0.05 * sc)], [lerp(wf, w, 0.5) * (0.99 - 0.01 * sc), belt - sh * 0.12]];
  for (let i = 0; i < 5; i++) R[i][1] = Math.max(R[i][1], archY);
  if (R[5][1] < R[4][1] + 0.01) R[5][1] = R[4][1] + 0.01;
  const wb = w * (0.955 - 0.03 * sc);
  R.push([wb, belt], [lerp(wb, w * 0.95, g), belt + 0.012 * g], [lerp(wb, wg, g), Math.max(belt, gTop - 0.012 * g)], [lerp(wb, wg * 0.985, g), Math.max(belt, gTop)]);
  const r9 = R[9], ry = Math.max(roof, r9[1]);
  R.push([r9[0] * 0.8, r9[1] + (ry - r9[1]) * 0.72], [r9[0] * 0.42, ry - (ry - r9[1]) * 0.05], [0, ry]);
  // low noses/decks: raise the outer edge into fender humps over the wheels, hood stays low between them
  if (P.scoop) {   // recessed side intake ahead of the rear wheel; slanted (lower edge sits further back)
    const [s0, s1, dep] = P.scoop;
    for (let i = 2; i <= 5; i++) { const sh2 = (i - 3) * 0.05, wgt = [0, 0, 0.55, 1, 0.85, 0.35][i], k = sst(s0 - 0.05 + sh2, s0 + 0.03 + sh2, t) * (1 - sst(s1 - 0.03 + sh2, s1 + 0.05 + sh2, t)); R[i][0] -= dep * wgt * k; }
  }
  if (P.swell) {   // smooth fender swells over each wheel; the hood/deck centre stays low between them
    let sw = 0; for (const a of B.axles) { const u = clamp(Math.abs(z - a.z) / (a.Ra * 1.9), 0, 1); sw = Math.max(sw, (a.z > 0 ? P.swell[0] : P.swell[1]) * (0.5 + 0.5 * Math.cos(u * Math.PI))); }
    if (sw > 0) { for (let i = 4; i <= 9; i++) R[i][1] += sw * (i === 4 ? 0.4 : 1); R[10][1] += sw * 0.55; R[11][1] += sw * 0.12; }
  }
  if (fn > R[6][1] && !P.sculpt) {
    R[5][1] = Math.max(R[5][1], fn - 0.07);
    for (let i = 6; i <= 9; i++) R[i][1] = Math.max(R[i][1], fn - (i - 6) * 0.004);
    R[10][1] = Math.max(R[10][1], fn - 0.035); R[11][1] = Math.max(R[11][1], lerp(R[12][1], fn, 0.3));
  }
  return { R, z, t, w, wf, yb, belt, fbelt: Math.max(belt, fn), gTop, roof: ry };
}
const inR = (r, t) => r && t >= r[0] && t <= r[1];
function segMat(P, k, tm, zm, B, seam) {
  const near = B.axles.some(a => Math.abs(zm - a.z) < a.Ra * 1.2);
  for (const o of P.over || []) if (inR(o, tm) && (k === 7 || (o[3] && (k === 6 || k === 8)))) return o[2];
  if (seam && k >= 2 && k <= 5) return M.TRIM;
  switch (k) {
    case 0: case 1: return M.UNDER;
    case 2: return (Math.abs(tm) > 0.9 || (P.clad && near) || (P.sill && !near)) ? M.TRIM : M.PAINT;
    case 3: if (P.scoop && inR([P.scoop[0] + 0.05, P.scoop[1] - 0.01], tm)) return M.TRIM; if (P.clad && near) return M.TRIM; if (inR(P.intake, tm)) return M.TRIM; if (inR(B.stripe, tm)) return M.STRIPE; if (inR(B.livery, tm)) return M.LIVERY; return M.PAINT;
    case 4: if (P.scoop && inR([P.scoop[0] + 0.05, P.scoop[1] - 0.01], tm)) return M.TRIM; if (inR(P.intake, tm)) return M.TRIM; if (inR(B.livery, tm)) return M.LIVERY; return M.PAINT;
    case 5: return M.PAINT;
    case 6: case 8: return M.TRIM;
    case 7: return (tm > P.ws[1] + 0.015 || (P.rw[0] < 1.5 && tm < P.rw[0] - 0.02)) ? M.PAINT : M.GLASS;
    case 9: return M.PAINT;
    default: if (inR(P.ws, tm) || inR(P.rw, tm)) return M.GLASS; if (B.roofMat != null && inR(B.roofR, tm)) return B.roofMat; if (k === 11 && inR(P.hoodStripe, tm)) return M.TRIM; return M.PAINT;
  }
}
// loft the body; returns a lookup for placing extras
function buildBody(acc, P, B) {
  const N = B.N || 64, ts = [];
  for (let i = 0; i <= N; i++) ts.push(-1 + 2 * i / N);
  for (const k of P.keys) ts.push(k[0]);
  for (const a of B.axles) { const ta = (a.z - B.zo) / B.hl, rt = a.Ra / B.hl; for (let i = -14; i <= 14; i++) ts.push(ta + rt * 1.1 * i / 14); }
  const sg = 0.006 / B.hl;
  for (const s of P.seams || []) ts.push(s - sg, s + sg);
  ts.sort((a, b) => a - b);
  const T = []; for (const t of ts) { const c = clamp(t, -1, 1); if (!T.length || c - T[T.length - 1] > 0.0012) T.push(c); }
  const rings = T.map(t => station(P, t, B)), RN = 48, base = acc.n;
  const smooth = R => { const o = []; for (let i = 0; i < 12; i++) { const p0 = R[Math.max(0, i - 1)], p1 = R[i], p2 = R[i + 1], p3 = R[Math.min(12, i + 2)], l = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), mx = (p1[0] + p2[0]) / 2, my = (p1[1] + p2[1]) / 2;
      let cx = (-p0[0] + 9 * p1[0] + 9 * p2[0] - p3[0]) / 16, cy = (-p0[1] + 9 * p1[1] + 9 * p2[1] - p3[1]) / 16; const d = Math.hypot(cx - mx, cy - my), lim = l * 0.22; if (d > lim) { cx = mx + (cx - mx) * lim / d; cy = my + (cy - my) * lim / d; }
      o.push(p1, [Math.max(0, cx), cy]); } o.push(R[12]); return o; };
  for (const st of rings) {
    const S = smooth(st.R);
    for (let i = 0; i < 25; i++) acc.v(S[i][0], S[i][1], st.z);
    for (let i = 23; i >= 1; i--) acc.v(-S[i][0], S[i][1], st.z);
  }
  for (let j = 0; j < rings.length - 1; j++) {
    const tm = (rings[j].t + rings[j + 1].t) / 2, zm = (rings[j].z + rings[j + 1].z) / 2;
    const seam = (P.seams || []).some(s => Math.abs(tm - s) < sg * 1.01);
    const mats = []; for (let k = 0; k < 12; k++) mats.push(segMat(P, k, tm, zm, B, seam));
    for (let i = 0; i < RN; i++) {
      const a = base + j * RN + i, b = base + j * RN + (i + 1) % RN, c = a + RN, d = b + RN, m = mats[i < 24 ? i >> 1 : (47 - i) >> 1];
      acc.tri(m, a, b, c); acc.tri(m, b, d, c);
    }
  }
  for (const [j, flip, m] of [[0, true, P.rearCap != null ? P.rearCap : M.PAINT], [rings.length - 1, false, P.frontCap != null ? P.frontCap : M.TRIM]]) {
    const st = rings[j]; let cy = 0; for (const p of st.R) cy += p[1]; cy /= st.R.length;
    const ci = acc.n; acc.v(0, cy, st.z);
    for (let i = 0; i < RN; i++) { const a = base + j * RN + i, b = base + j * RN + (i + 1) % RN; flip ? acc.tri(m, ci, b, a) : acc.tri(m, ci, a, b); }
  }
  return { at: t => station(P, t, B), zAt: t => t * B.hl + B.zo, front: B.zo + B.hl, rear: B.zo - B.hl };
}

// arch liners, lights, plates, mirrors shared by every car
function commonParts(acc, P, B, L, o) {
  for (const a of B.axles) for (const sx of [-1, 1]) {
    const st = L.at((a.z - B.zo) / B.hl), tk = P.sculpt ? 0.9 : 1, x = sx * (st.wf * tk - 0.27), lr = Math.min(a.Ra * 0.97, st.fbelt - 0.12 - a.r), ls = Math.min(1, (st.fbelt - 0.12 - a.r) / (a.Ra * 0.97));
    const liner = new THREE.CylinderGeometry(a.Ra * 0.97, a.Ra * 0.97, 0.54, 16, 1, true, 0, Math.PI); liner.rotateZ(Math.PI / 2); liner.scale(1, ls, 1); put(acc, M.UNDER, liner, x, a.r, a.z);
    const wall = new THREE.CircleGeometry(a.Ra * 0.97, 16, 0, Math.PI); wall.rotateY(Math.PI / 2); wall.scale(1, ls, 1); put(acc, M.UNDER, wall, sx * (st.wf * tk - 0.54), a.r, a.z);
  }
  const F = L.at(0.975), Rr = L.at(-0.985), H = B.H;
  // headlights: lens wrapping the front corners + DRL
  const hy = F.yb + (F.belt - F.yb) * (o.lampY || 0.66), hw = o.lampW || 0.34, hh = o.lampH || 0.1;
  for (const sx of [-1, 1]) {
    put(acc, M.HEAD, rbox(hw, hh, 0.2, 3.2), sx * F.w * 0.66, hy, L.front - 0.07, sx * 0.32);
    put(acc, M.CHROME, rbox(hw * 1.1, hh * 1.25, 0.16, 3.2), sx * F.w * 0.66, hy, L.front - 0.1, sx * 0.32);
    if (o.drl !== false) put(acc, M.HEAD, rbox(hw * 0.9, 0.022, 0.12), sx * F.w * 0.62, hy - hh * 0.95, L.front - 0.06, sx * 0.3);
    if (o.fog) put(acc, M.HEAD, rbox(0.13, 0.06, 0.1, 3), sx * F.w * 0.7, F.yb + 0.1, L.front - 0.02);
  }
  // grille surround + plate
  if (o.grille !== false) put(acc, M.TRIM, rbox(F.w * (o.grilleW || 0.9), (F.belt - F.yb) * 0.42, 0.1, 3), 0, F.yb + (F.belt - F.yb) * 0.4, L.front - 0.02);
  put(acc, M.LIVERY, rbox(0.5, 0.11, 0.03, 5), 0, F.yb + (F.belt - F.yb) * 0.2, L.front + 0.02);
  // taillights: corner clusters + full-width bar, plate, reverse lights
  const ty = Rr.belt - (Rr.belt - Rr.yb) * (o.tailY || 0.2);
  for (const sx of [-1, 1]) {
    if (!o.noTailCluster) put(acc, M.TAIL, rbox(0.34, 0.1, 0.16, 3.2), sx * Rr.w * 0.74, ty, L.rear + 0.06, -sx * 0.32);
    put(acc, M.HEAD, rbox(0.1, 0.05, 0.06, 3), sx * Rr.w * 0.4, ty - 0.12, L.rear + 0.01);
  }
  if (o.tailBar !== false) put(acc, M.TAIL, rbox(Rr.w * 1.2, 0.035, 0.06, 4), 0, ty + 0.02, L.rear + 0.005);
  put(acc, M.LIVERY, rbox(0.5, 0.11, 0.03, 5), 0, Rr.yb + (Rr.belt - Rr.yb) * 0.36, L.rear - 0.01);
  put(acc, M.TRIM, rbox(Rr.w * 1.6, 0.08, 0.12, 4), 0, Rr.yb + 0.05, L.rear + 0.03);
  // mirrors at the A-pillar base
  if (P.ws[0] < 1.5) {
    const mt = P.ws[1] - (o.stalk ? 0.1 : 0.04), ms = L.at(mt), mz = L.zAt(mt) - 0.12, ms2 = o.mirror || 1;
    for (const sx of [-1, 1]) {
      if (o.stalk) {   // slim arm from the door top, aero housing out on the end
        put(acc, M.TRIM, rbox(0.15, 0.022, 0.03, 4, 0.8), sx * (ms.w * 0.94 + 0.07), ms.belt + 0.06, mz + 0.02, 0, 0, sx * 0.35);
        put(acc, M.TRIM, rbox(0.19, 0.09, 0.12, 3, 0.55), sx * (ms.w * 0.94 + 0.17), ms.belt + 0.11, mz - 0.01, sx * 0.12);
        continue;
      }
      put(acc, M.TRIM, rbox(0.12, 0.04, 0.06), sx * (ms.w * 0.95 + 0.05), ms.belt + 0.05, mz);
      put(acc, M.PAINT, rbox(0.17 * ms2, 0.11 * ms2, 0.16, 3.2), sx * (ms.w * 0.95 + 0.14 * ms2), ms.belt + 0.08, mz - 0.02, sx * 0.15);
    }
  }
  // door handles just ahead of each rear door seam
  for (const s of (P.seams || []).slice(1).concat(P.seams && P.seams.length === 1 ? [P.seams[0] - 0.42] : [])) {
    const st = L.at(s + 0.1), y = st.belt - (st.belt - st.yb) * 0.14;
    for (const sx of [-1, 1]) put(acc, M.CHROME, rbox(0.03, 0.03, 0.14, 4), sx * (st.wf * 0.99 + 0.01), y, L.zAt(s + 0.1));
  }
}

// ---- per-car extras ----
const EXTRAS = {
  bulldog(acc, L) {
    const h = L.at(0.55); put(acc, M.PAINT, rbox(0.56, 0.09, 0.8, 3.5, 0.6), 0, h.belt + 0.03, L.zAt(0.55));
    put(acc, M.TRIM, rbox(0.4, 0.05, 0.04, 3), 0, h.belt + 0.06, L.zAt(0.55) + 0.36);
    const d = L.at(-0.95); put(acc, M.PAINT, rbox(d.w * 1.8, 0.05, 0.22, 4), 0, d.belt + 0.03, L.zAt(-0.95), 0, -0.25);
    for (const sx of [-1, 1]) for (const o of [0.4, 0.55]) put(acc, M.CHROME, cyl(0.045, 0.16, 12), sx * o, d.yb + 0.08, L.rear - 0.02, Math.PI / 2);
  },
  vireo(acc, L) {
    const d = L.at(-0.9), wy = d.belt + 0.2;
    put(acc, M.TRIM, rbox(d.w * 1.95, 0.035, 0.32, 5), 0, wy, L.zAt(-0.9), 0, 0.12);
    for (const sx of [-1, 1]) { put(acc, M.TRIM, rbox(0.025, 0.12, 0.32, 5), sx * d.w * 0.97, wy + 0.04, L.zAt(-0.9)); put(acc, M.TRIM, rbox(0.04, 0.2, 0.08, 3), sx * d.w * 0.55, d.belt + 0.1, L.zAt(-0.9)); }
    const F = L.at(0.99); put(acc, M.TRIM, rbox(F.w * 1.9, 0.03, 0.2, 5), 0, F.yb - 0.03, L.front - 0.05);
    for (let i = -2; i <= 2; i++) put(acc, M.TRIM, rbox(0.02, 0.08, 0.34, 4), i * 0.22, d.yb + 0.04, L.rear + 0.2);
    for (const sx of [-1, 1]) put(acc, M.CHROME, cyl(0.05, 0.12, 12), sx * 0.12, d.yb + 0.14, L.rear - 0.01, Math.PI / 2);
  },
  interceptor(acc, L) {
    const d = L.at(-0.95); put(acc, M.PAINT, rbox(d.w * 1.75, 0.04, 0.16, 4), 0, d.belt + 0.025, L.zAt(-0.95), 0, -0.3);
    const F = L.at(0.99); put(acc, M.TRIM, rbox(F.w * 1.85, 0.03, 0.16, 5), 0, F.yb - 0.02, L.front - 0.04);
    for (const sx of [-1, 1]) put(acc, M.CHROME, cyl(0.045, 0.14, 12), sx * 0.5, d.yb + 0.08, L.rear - 0.02, Math.PI / 2);
  },
  cruiser(acc, L) {
    const F = L.at(0.99);   // push bar
    for (const sx of [-1, 1]) put(acc, M.TRIM, rbox(0.07, (F.belt - F.yb) * 1.1, 0.07, 3), sx * 0.42, F.yb + (F.belt - F.yb) * 0.5, L.front + 0.12);
    put(acc, M.TRIM, rbox(1.0, 0.07, 0.07, 3), 0, F.belt - 0.02, L.front + 0.12); put(acc, M.TRIM, rbox(1.0, 0.07, 0.07, 3), 0, F.yb + 0.12, L.front + 0.12);
    const a = L.at(0.3); put(acc, M.CHROME, cyl(0.06, 0.1, 12), -(a.w * 0.95 + 0.06), a.belt + 0.06, L.zAt(0.3), Math.PI / 2);
    const d = L.at(-0.95); put(acc, M.CHROME, cyl(0.045, 0.14, 12), 0.5, d.yb + 0.08, L.rear - 0.02, Math.PI / 2);
  },
  rhino(acc, L) {
    const r = L.at(-0.3), ry = r.roof + 0.07, z0 = L.zAt(-0.85), z1 = L.zAt(0.1);
    for (const sx of [-1, 1]) { put(acc, M.TRIM, rbox(0.05, 0.05, z1 - z0, 4), sx * r.w * 0.72, ry, (z0 + z1) / 2); for (const z of [z0 + 0.05, z1 - 0.05]) put(acc, M.TRIM, rbox(0.05, 0.08, 0.05, 4), sx * r.w * 0.72, ry - 0.05, z); }
    for (let i = 0; i < 4; i++) put(acc, M.TRIM, rbox(r.w * 1.5, 0.035, 0.05, 4), 0, ry + 0.03, lerp(z0 + 0.15, z1 - 0.15, i / 3));
    const F = L.at(0.99);   // bull bar + skid plate
    for (const sx of [-1, 1]) put(acc, M.TRIM, rbox(0.08, (F.belt - F.yb) * 1.2, 0.08, 3), sx * 0.45, F.yb + (F.belt - F.yb) * 0.45, L.front + 0.14);
    put(acc, M.TRIM, rbox(1.2, 0.08, 0.08, 3), 0, F.belt, L.front + 0.12); put(acc, M.CHROME, rbox(1.3, 0.04, 0.6, 4, 0.9), 0, F.yb - 0.04, L.front - 0.2, 0, 0.3);
    const d = L.at(-0.99);  // spare wheel
    put(acc, M.TIRE, cyl(0.4, 0.24, 20), 0, d.yb + (d.belt - d.yb) * 0.5 + 0.12, L.rear - 0.14, Math.PI / 2);
    put(acc, M.CHROME, cyl(0.24, 0.26, 16), 0, d.yb + (d.belt - d.yb) * 0.5 + 0.12, L.rear - 0.14, Math.PI / 2);
  },
  _aero(acc, L) {
    for (const sx of [-1, 1]) {
      const st = L.at(0.02), y = st.yb + (st.belt - st.yb) * 0.3; put(acc, M.TRIM, rbox(0.035, 0.05, 1.5, 5, 0.5), sx * (st.wf * 0.985 + 0.012), y, L.zAt(0.02), 0, -0.05);
      const F = L.at(0.93); put(acc, M.TRIM, rbox(0.26, 0.018, 0.14, 4, 0.7), sx * F.w * 0.86, F.yb + 0.06, L.zAt(0.93), sx * 0.35, 0, sx * 0.12);
    }
  },
  velox(acc, L) { EXTRAS._aero(acc, L);
    const F0 = L.at(0.975), hy = F0.yb + (F0.belt - F0.yb) * 0.68, Rr = L.at(-0.985), ty = Rr.belt - (Rr.belt - Rr.yb) * 0.22;
    for (const sx of [-1, 1]) {
      const c = new THREE.TorusGeometry(0.1, 0.014, 6, 18, Math.PI * 1.25); c.rotateZ(sx > 0 ? Math.PI * 0.35 : Math.PI * 0.4); put(acc, M.HEAD, c, sx * F0.w * 0.64, hy - 0.005, L.front - 0.02, sx * 0.32);
      const tc = new THREE.TorusGeometry(0.085, 0.018, 6, 20, Math.PI * 1.5); tc.rotateZ(sx > 0 ? Math.PI * 0.75 : -Math.PI * 0.25); put(acc, M.TAIL, tc, sx * Rr.w * 0.7, ty + 0.01, L.rear + 0.04, -sx * 0.3);
    }
    // active rear wing on swan-neck stays, high twin exhausts, diffuser, splitter, hood ducts
    const d = L.at(-0.93), wy = d.belt + 0.2, wz = L.zAt(-0.93);
    put(acc, M.TRIM, rbox(d.w * 1.86, 0.03, 0.34, 6, 0.95), 0, wy, wz, 0, 0.1);
    put(acc, M.PAINT, rbox(d.w * 1.86, 0.012, 0.06, 5, 0.95), 0, wy + 0.02, wz - 0.16);
    for (const sx of [-1, 1]) put(acc, M.TRIM, rbox(0.03, 0.22, 0.1, 3), sx * d.w * 0.45, d.belt + 0.09, wz + 0.04, 0, -0.35);
    for (const sx of [-1, 1]) put(acc, M.CHROME, cyl(0.055, 0.14, 16), sx * 0.11, d.belt - 0.06, L.rear + 0.02, Math.PI / 2);
    const r = L.at(-0.99); put(acc, M.TRIM, rbox(r.w * 1.5, 0.05, 0.4, 5), 0, r.yb + 0.02, L.rear + 0.2);
    for (let i = -3; i <= 3; i++) put(acc, M.TRIM, rbox(0.018, 0.13, 0.42, 4), i * 0.17, r.yb + 0.08, L.rear + 0.21);
    const F = L.at(0.99); put(acc, M.TRIM, rbox(F.w * 2.0, 0.025, 0.28, 6), 0, F.yb - 0.04, L.front - 0.1);
    const h = L.at(0.62); for (const sx of [-1, 1]) put(acc, M.TRIM, rbox(0.3, 0.02, 0.36, 5), sx * h.w * 0.38, h.belt + 0.005, L.zAt(0.62), 0, -0.08);
  },
  furia(acc, L) { EXTRAS._aero(acc, L);
    // louvred engine cover, fixed wing, Y-shaped lights, hexagonal exhaust
    for (let i = 0; i < 6; i++) { const t = -0.82 + i * 0.05, s = L.at(t); put(acc, M.TRIM, rbox(s.R[11][0] * 1.7, 0.018, 0.035, 6, 1), 0, s.R[11][1] + 0.01, L.zAt(t), 0, -0.25); }
    const d = L.at(-0.94), wy = d.belt + 0.24, wz = L.zAt(-0.94);
    put(acc, M.TRIM, rbox(d.w * 1.9, 0.035, 0.3, 6, 0.98), 0, wy, wz, 0, 0.06);
    for (const sx of [-1, 1]) { put(acc, M.TRIM, rbox(0.035, 0.26, 0.16, 3), sx * d.w * 0.6, d.belt + 0.11, wz); put(acc, M.PAINT, rbox(0.02, 0.12, 0.32, 4), sx * d.w * 0.95, wy + 0.04, wz); }
    const r = L.at(-0.985), ty = r.belt - (r.belt - r.yb) * 0.22;
    for (const sx of [-1, 1]) { const x = sx * r.w * 0.7, z = L.rear + 0.04;
      put(acc, M.TAIL, rbox(0.035, 0.16, 0.04, 3), x, ty - 0.04, z, 0, 0, 0); put(acc, M.TAIL, rbox(0.035, 0.14, 0.04, 3), x - sx * 0.05, ty + 0.07, z, 0, 0, sx * 0.7); put(acc, M.TAIL, rbox(0.035, 0.14, 0.04, 3), x + sx * 0.05, ty + 0.07, z, 0, 0, -sx * 0.7); }
    put(acc, M.TRIM, rbox(0.5, 0.2, 0.1, 6), 0, r.yb + 0.16, L.rear + 0.03); put(acc, M.CHROME, cyl(0.1, 0.12, 6), 0, r.yb + 0.16, L.rear - 0.01, Math.PI / 2);
    put(acc, M.TRIM, rbox(r.w * 1.6, 0.05, 0.42, 6), 0, r.yb + 0.02, L.rear + 0.21); for (let i = -2; i <= 2; i++) put(acc, M.TRIM, rbox(0.02, 0.14, 0.44, 4), i * 0.3, r.yb + 0.08, L.rear + 0.22);
    const F = L.at(0.985), hy = F.yb + (F.belt - F.yb) * 0.74;
    for (const sx of [-1, 1]) { const x = sx * F.w * 0.62, z = L.front - 0.08;
      put(acc, M.HEAD, rbox(0.022, 0.1, 0.05, 3), x - sx * 0.08, hy - 0.06, z, 0, 0, sx * 0.9); put(acc, M.HEAD, rbox(0.022, 0.1, 0.05, 3), x + sx * 0.08, hy - 0.06, z, 0, 0, -sx * 0.9); }
    put(acc, M.TRIM, rbox(F.w * 2.02, 0.03, 0.3, 8), 0, F.yb - 0.04, L.front - 0.1);
    for (const sx of [-1, 1]) put(acc, M.TRIM, rbox(0.42, 0.16, 0.1, 8), sx * F.w * 0.55, F.yb + 0.1, L.front - 0.01);
    const h = L.at(0.55); put(acc, M.TRIM, rbox(0.04, 0.012, 0.9, 6), 0, h.belt + 0.006, L.zAt(0.6));   // hood crease
  },
  courier(acc, L) {
    const d = L.at(-1), mid = d.yb + (d.belt - d.yb);
    put(acc, M.TRIM, rbox(0.02, d.roof - d.yb - 0.1, 0.02, 5), 0, (d.roof + d.yb) / 2, L.rear - 0.005);
    for (const sx of [-1, 1]) put(acc, M.GLASS, rbox(d.w * 0.72, 0.42, 0.03, 5), sx * d.w * 0.45, mid + 0.55, L.rear - 0.01);
    const r = L.at(0); for (const sx of [-1, 1]) for (const t of [-0.95, 0.35]) put(acc, M.TAIL, rbox(0.06, 0.04, 0.06, 3), sx * r.w * 0.8, r.roof + 0.01, L.zAt(t));
    const F = L.at(0.99); put(acc, M.TRIM, rbox(F.w * 1.95, 0.16, 0.14, 3), 0, F.yb + 0.08, L.front + 0.02);
  }
};

// ---- materials ----
const shared = {
  glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1016, metalness: 0.1, roughness: 0.03, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 }),
  trim: new THREE.MeshStandardMaterial({ color: 0x0d0e11, roughness: 0.5, metalness: 0.25, envMapIntensity: 0.6 }),
  under: new THREE.MeshStandardMaterial({ color: 0x040405, roughness: 1, side: THREE.DoubleSide }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xdfe3ea, metalness: 1, roughness: 0.14, envMapIntensity: 1.3 }),
  livery: new THREE.MeshPhysicalMaterial({ color: 0xf2f2f0, metalness: 0.1, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.9, metalness: 0 }),
  head: new THREE.MeshBasicMaterial({ color: 0xfff4d6 }),
  tail: new THREE.MeshBasicMaterial({ color: 0xb0101c })
};
// glossy carbon fibre: clear-coated dark weave computed from object-space position
const carbonMat = new THREE.MeshPhysicalMaterial({ color: 0x0b0c0f, roughness: 0.42, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.55 });
carbonMat.extensions = { derivatives: true };
carbonMat.onBeforeCompile = sh => {
  sh.vertexShader = 'varying vec3 vOP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOP = position;');
  sh.fragmentShader = 'varying vec3 vOP;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nvec3 cq = vOP * 70.0; float ca = sin(cq.x + cq.z + cq.y), cb = sin(cq.z - cq.x + cq.y * 0.5), fw = clamp(1.0 - length(fwidth(cq)) * 0.35, 0.0, 1.0); diffuseColor.rgb *= 1.0 + 0.14 * fw * sign(ca * cb);');
};
const paintMat = (hex, vc) => new THREE.MeshPhysicalMaterial({ color: hex, vertexColors: !!vc, metalness: 0.35, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.0 });

let blobTex = null;
DH.shadowBlob = function (len, wid) {
  if (!blobTex) { const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 6, 64, 64, 62); gr.addColorStop(0, 'rgba(0,0,0,0.8)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); blobTex = new THREE.CanvasTexture(c); }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(wid * 1.25, len * 1.12), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.04; m.renderOrder = 2; return m;
};
DH.mats = {
  tire: shared.tire, mark: new THREE.MeshBasicMaterial({ color: 0xcfcfcf }),
  disc: new THREE.MeshStandardMaterial({ color: 0x8a8d96, roughness: 0.45, metalness: 0.85 }),
  caliper: new THREE.MeshStandardMaterial({ color: 0xc8102e, roughness: 0.4, metalness: 0.3 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.95 })
};

// ---- wheels ----
const geoCache = {};
const cached = (k, f) => geoCache[k] || (geoCache[k] = f());
function tireGeo(wr, w, rf) {
  rf = rf || 0.7;
  return cached('t' + wr + w + rf, () => {
    const rr = wr * rf, b = w / 2, P = [[rr, -b * 0.86], [rr * 1.04, -b], [wr * 0.9, -b], [wr * 0.975, -b * 0.88], [wr, -b * 0.6], [wr, b * 0.6], [wr * 0.975, b * 0.88], [wr * 0.9, b], [rr * 1.04, b], [rr, b * 0.86]];
    const g = new THREE.LatheGeometry(P.map(p => new THREE.Vector2(p[0], p[1])), 36); g.rotateZ(Math.PI / 2); return g;
  });
}
function spokeGeo(rr, wid, n) {
  return cached('s' + rr + wid + n, () => {
    const g = new THREE.BoxGeometry(0.04, 1, 1, 1, 1, 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 0.5, z = p.getZ(i); p.setXYZ(i, p.getX(i) - y * 0.03, rr * (0.2 + y * 0.76), z * wid * (1.25 - y * 0.5)); }
    g.computeVertexNormals(); return g;
  });
}
function makeWheelParts(spin, spec, style, rimColor, side) {
  while (spin.children.length) { const c = spin.children.pop(); c.traverse(o => o.material && o.material.userData.own && o.material.dispose()); }
  const wr = spec.dims.wr, w = spec.id === 'rhino' || spec.cls === 'SUPERCAR' ? 0.34 : spec.id === 'courier' ? 0.26 : 0.3, rf = spec.cls === 'SUPERCAR' ? 0.79 : 0.7, rr = wr * rf;
  const inner = new THREE.Group(); if (side < 0) inner.scale.x = -1; spin.add(inner);
  spin.add(new THREE.Mesh(tireGeo(wr, w, rf), DH.mats.tire));
  const rm = new THREE.MeshStandardMaterial({ color: rimColor, metalness: 0.95, roughness: 0.2, envMapIntensity: 1.2 }); rm.userData.own = true;
  const barrel = new THREE.Mesh(cached('b' + rr + w, () => cyl(rr, w * 0.8, 28, true)), DH.mats.dark); barrel.material.side = THREE.DoubleSide; spin.add(barrel);
  const lip = new THREE.Mesh(cached('l' + rr, () => { const g = new THREE.TorusGeometry(rr * 0.97, 0.018, 6, 32); g.rotateY(Math.PI / 2); return g; }), rm); lip.position.x = w * 0.42; inner.add(lip);
  const disc = new THREE.Mesh(cached('d' + rr, () => cyl(rr * 0.8, 0.03, 24)), DH.mats.disc); disc.position.x = w * 0.12; inner.add(disc);
  const calM = spec.caliper ? (DH.mats['cal' + spec.caliper] || (DH.mats['cal' + spec.caliper] = new THREE.MeshPhysicalMaterial({ color: spec.caliper, roughness: 0.3, metalness: 0.2, clearcoat: 1 }))) : DH.mats.caliper;
  const cal = new THREE.Mesh(cached('c' + rr, () => new THREE.BoxGeometry(0.07, rr * 0.36, rr * 0.5)), calM); cal.position.set(w * 0.2, rr * 0.5, -rr * 0.4); cal.rotation.x = 0.7; inner.add(cal);
  if (style === 'disc') {
    const dish = new THREE.Mesh(cached('dd' + rr, () => { const g = new THREE.LatheGeometry([[0.001, 0.02], [rr * 0.3, 0.025], [rr * 0.55, 0.0], [rr * 0.92, -0.03], [rr * 0.97, 0.0]].map(p => new THREE.Vector2(p[0], p[1])), 28); g.rotateZ(-Math.PI / 2); return g; }), rm);
    dish.position.x = w * 0.36; inner.add(dish);
    for (let i = 0; i < 6; i++) { const h = new THREE.Mesh(cached('dh' + rr, () => cyl(rr * 0.1, 0.02, 10)), DH.mats.dark); const a = i / 6 * Math.PI * 2; h.position.set(w * 0.38, Math.cos(a) * rr * 0.62, Math.sin(a) * rr * 0.62); inner.add(h); }
  } else if (style === 'twin' || style === 'ystar') {
    // forged 5-spoke designs: twin spokes, or Y-spokes that fork toward the rim
    const sg = spokeGeo(rr, style === 'twin' ? 0.045 : 0.075, 5), sg2 = spokeGeo(rr, 0.04, 9);
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2;
      if (style === 'twin') for (const o of [-0.13, 0.13]) { const m = new THREE.Mesh(sg, rm); m.position.x = w * 0.38; m.rotation.x = a + o; inner.add(m); }
      else { const m = new THREE.Mesh(spokeGeo(rr * 0.66, 0.085, 5), rm); m.position.x = w * 0.385; m.rotation.x = a; inner.add(m); for (const o of [-0.2, 0.2]) { const b = new THREE.Mesh(sg2, rm); b.position.x = w * 0.37; b.rotation.x = a + o; inner.add(b); } }
    }
    const disc = new THREE.Mesh(cached('dd2' + rr, () => cyl(rr * 0.86, 0.025, 30, true)), DH.mats.disc); disc.position.x = w * 0.1; inner.add(disc);
  } else {
    const n = style === 'mesh' ? 10 : 5, sg = style === 'mesh' ? spokeGeo(rr, 0.05, 10) : spokeGeo(rr, 0.09, 5);
    for (let i = 0; i < n; i++) { const s = new THREE.Mesh(sg, rm); s.position.x = w * 0.38; s.rotation.x = i / n * Math.PI * 2; inner.add(s); }
    if (style === 'spoke') for (let i = 0; i < n; i++) { const s = new THREE.Mesh(spokeGeo(rr * 0.98, 0.03, 9), rm); s.position.x = w * 0.37; s.rotation.x = (i + 0.5) / n * Math.PI * 2; inner.add(s); }
  }
  const hub = new THREE.Mesh(cached('h' + rr, () => cyl(rr * 0.22, 0.06, 16)), rm); hub.position.x = w * 0.4; inner.add(hub);
  const cap = new THREE.Mesh(cached('hc' + rr, () => cyl(rr * 0.1, 0.07, 12)), DH.mats.dark); cap.position.x = w * 0.42; inner.add(cap);
}

// ---- player / police / racer cars ----
function carGeometry(spec, oz) {
  const d = spec.dims, P = PROF[CARSTYLE[spec.id] || 'sport'], aF = spec.L * (1 - spec.cgF), bR = spec.L * spec.cgF;
  const B = { H: d.hgt, hw: d.wid / 2, hl: d.len / 2, zo: oz, N: 72, axles: [{ z: aF, r: d.wr, Ra: d.wr * 1.14 }, { z: -bR, r: d.wr, Ra: d.wr * 1.14 }] };
  if (spec.id === 'cruiser') B.livery = [-0.46, 0.37];
  if (spec.id === 'interceptor') B.stripe = [-0.97, 0.97];
  if (spec.id === 'cruiser') { B.roofMat = M.LIVERY; B.roofR = [-0.4, 0.08]; }
  if (spec.id === 'furia') { B.roofMat = M.TRIM; B.roofR = [-0.5, 0.1]; }
  if (spec.id === 'velox') { B.roofMat = M.TRIM; B.roofR = [-0.36, 0.06]; }
  const acc = new Acc(), L = buildBody(acc, P, B);
  const lamp = { bulldog: { lampW: 0.3, lampH: 0.12 }, vireo: { lampW: 0.38, lampH: 0.07, lampY: 0.72, grilleW: 0.7 }, interceptor: { lampW: 0.36, lampH: 0.07, lampY: 0.72 }, cruiser: { lampW: 0.32, lampH: 0.1 }, rhino: { lampW: 0.26, lampH: 0.16, fog: true, grilleW: 1.0 }, courier: { lampW: 0.3, lampH: 0.16, lampY: 0.6, mirror: 1.4, tailBar: false }, velox: { lampW: 0.3, lampH: 0.06, lampY: 0.68, grilleW: 0.6, stalk: true, drl: false, noTailCluster: true }, furia: { lampW: 0.44, lampH: 0.045, lampY: 0.74, grilleW: 0.95, drl: false, stalk: true } }[spec.id] || {};
  commonParts(acc, P, B, L, lamp);
  if (EXTRAS[spec.id]) EXTRAS[spec.id](acc, L);
  return { geo: acc.build(), L, B };
}

DH.buildCarMesh = function (spec, cfg) {
  cfg = cfg || {};
  const aF = spec.L * (1 - spec.cgF), bR = spec.L * spec.cgF, d = spec.dims, oz = (aF - bR) / 2;
  const root3 = new THREE.Group(); root3.rotation.order = 'YXZ';
  const shell = new THREE.Group(); root3.add(shell);
  const { geo, L } = carGeometry(spec, oz);
  const orig = geo.attributes.position.array.slice();
  const police = spec.id === 'cruiser';
  const bodyMat = paintMat(cfg.paint || (police ? '#111216' : spec.colors[0]));
  if (spec.cls === 'SUPERCAR') { bodyMat.metalness = 0.55; bodyMat.roughness = 0.2; bodyMat.clearcoatRoughness = 0.02; bodyMat.envMapIntensity = 1.35; }
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xe8e2cc }), tailMat = new THREE.MeshBasicMaterial({ color: 0x6a0c14 });
  const stripeMat = paintMat('#1c9bff');
  const mats = [bodyMat, shared.glass, spec.cls === 'SUPERCAR' ? carbonMat : shared.trim, shared.under, shared.chrome, shared.livery, stripeMat, shared.tire, lightMat, tailMat];
  const body = new THREE.Mesh(geo, mats); body.castShadow = true; body.receiveShadow = false; shell.add(body);
  const blob = DH.shadowBlob(d.len, d.wid); blob.position.z = oz; root3.add(blob);
  const glowMat = new THREE.MeshBasicMaterial({ color: cfg.neon || '#ff2d95', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(d.wid * 1.3, d.len * 1.1), glowMat); glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.07, oz); root3.add(glow);
  let bar = null;
  if (spec.police) {
    const rt = L.at(-0.1), y = rt.roof + 0.05, z = L.zAt(-0.1);
    bar = { r: new THREE.MeshBasicMaterial({ color: 0xff1020 }), b: new THREE.MeshBasicMaterial({ color: 0x1040ff }) };
    const base = new THREE.Mesh(rbox(1.25, 0.05, 0.3, 4), shared.trim); base.position.set(0, y - 0.03, z); shell.add(base);
    const g1 = new THREE.Mesh(rbox(0.56, 0.08, 0.24, 3.5), bar.r), g2 = new THREE.Mesh(rbox(0.56, 0.08, 0.24, 3.5), bar.b);
    g1.position.set(0.3, y + 0.03, z); g2.position.set(-0.3, y + 0.03, z); shell.add(g1, g2);
  }
  // wheels sit flush with the (flared) body side
  const wheels = [], tw = spec.id === 'rhino' || spec.cls === 'SUPERCAR' ? 0.34 : spec.id === 'courier' ? 0.26 : 0.3;
  for (const [sx, z, front] of [[1, aF, true], [-1, aF, true], [1, -bR, false], [-1, -bR, false]]) {
    const st = L.at((z - oz) / (d.len / 2)), pivot = new THREE.Group(); pivot.position.set(sx * (st.wf * 0.985 - tw / 2), d.wr, z);
    const spin = new THREE.Group(); pivot.add(spin); makeWheelParts(spin, spec, cfg.rim || spec.rim, cfg.rimColor || '#c9ced6', sx);
    root3.add(pivot); wheels.push({ pivot, spin, front, side: sx });
  }
  const o = {
    root: root3, shell, body, bodyMat, wheels, spec, bar, glowMat, tailMat, lightMat, oz,
    setPaint(hex) { bodyMat.color.set(hex); },
    setRim(style, color) { for (const w of wheels) makeWheelParts(w.spin, spec, style, color, w.side); },
    setNeon(hex) { if (hex) { glowMat.color.set(hex); glowMat.opacity = 0.5; } else glowMat.opacity = 0; },
    setBrake(on) { tailMat.color.setHex(on ? 0xff2a3a : 0x6a0c14); },
    setHeadlights(on) { lightMat.color.setHex(on ? 0xffffff : 0xe8e2cc); },
    dent(lf, ll, amt) {
      // smooth push-in around the impact point; capped so panels crumple instead of shredding
      const p = geo.attributes.position, R = 0.8 + Math.min(amt, 1) * 1.4, nxz = Math.hypot(lf - oz, ll) || 1, ix = -ll / nxz, iz = -(lf - oz) / nxz, depth = Math.min(0.12, amt * 0.3);
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), dd = Math.hypot(x - ll, z - lf); if (dd > R) continue;
        let f = 1 - dd / R; f = f * f * (3 - 2 * f);
        const k = depth * f * (0.85 + 0.15 * Math.sin(orig[i * 3] * 2.7 + orig[i * 3 + 2] * 1.9));
        let nx = x + ix * k, ny = y - k * 0.12, nz = z + iz * k;
        const ox = nx - orig[i * 3], oy = ny - orig[i * 3 + 1], oz2 = nz - orig[i * 3 + 2], od = Math.hypot(ox, oy, oz2), MAX = 0.2;
        if (od > MAX) { const s = MAX / od; nx = orig[i * 3] + ox * s; ny = orig[i * 3 + 1] + oy * s; nz = orig[i * 3 + 2] + oz2 * s; }
        p.setXYZ(i, nx, ny, nz);
      }
      p.needsUpdate = true; geo.computeVertexNormals();
    },
    resetDents() { geo.attributes.position.array.set(orig); geo.attributes.position.needsUpdate = true; geo.computeVertexNormals(); },
    sync(st) {
      root3.position.set(st.x, st.y, st.z); root3.rotation.set(st.pitch, st.yaw, st.roll + st.flip);
      shell.rotation.set(st.pitchS, 0, st.rollS); shell.position.y = st.heave;
      // roll forward (+x rotation for a +z-facing car; the sign was backwards), and never more than ~0.33 rad a frame so fast
      // wheels read as smooth forward motion instead of strobing backwards (wagon-wheel effect)
      const dw = st.wheelRot - (this._wr == null ? st.wheelRot : this._wr); this._wr = st.wheelRot; this._vr = (this._vr || 0) + Math.max(-0.33, Math.min(0.33, dw));
      for (const w of wheels) { w.pivot.rotation.y = w.front ? st.steer : 0; w.spin.rotation.x = this._vr; w.pivot.position.y = d.wr + (st.heave < 0 ? st.heave * 0.4 : 0); }
    },
    dispose() { geo.dispose(); }
  };
  o.setNeon(cfg.neon || null);
  return o;
};

// ---- traffic: one merged multi-material mesh per kind/colour ----
const trafficCache = {};
DH.TRAFFIC_KINDS = {
  sedan: { len: 4.6, wid: 1.82, mass: 1300, h: 1.42, spd: 1, prof: 'sedan', wr: 0.33 }, hatch: { len: 3.9, wid: 1.74, mass: 1050, h: 1.48, spd: 0.95, prof: 'hatch', wr: 0.31 },
  suv: { len: 4.7, wid: 1.92, mass: 1900, h: 1.72, spd: 0.92, prof: 'suv', wr: 0.37 }, bus: { len: 10.5, wid: 2.5, mass: 9000, h: 3.1, spd: 0.7, prof: 'bus', wr: 0.5 }, truck: { len: 7.5, wid: 2.4, mass: 6500, h: 3.2, spd: 0.75, wr: 0.5 }
};
DH.trafficGeo = function (kind, hex) {
  const key = kind + hex; if (trafficCache[key]) return trafficCache[key];
  const k = DH.TRAFFIC_KINDS[kind], c = new THREE.Color(hex), acc = new Acc(), hl = k.len / 2, hw = k.wid / 2;
  acc.color = [c.r, c.g, c.b];
  const wz = kind === 'bus' ? [3.6, -3.4] : kind === 'truck' ? [2.75, -2.3] : [hl * 0.64, -hl * 0.62];
  const axles = wz.map(z => ({ z, r: k.wr, Ra: k.wr * 1.14 }));
  let L, B;
  if (kind === 'truck') {
    B = { H: 2.85, hw, hl: 1.2, zo: hl - 1.2, N: 36, axles: [axles[0]] }; L = buildBody(acc, PROF.truckCab, B);
    put(acc, M.LIVERY, rbox(k.wid * 1.02, 2.7, 5.0, 12, 0.99), 0, 0.55 + 1.35, -hl + 2.55);
    put(acc, M.TRIM, rbox(k.wid * 0.9, 0.3, 5.2, 4), 0, 0.5, -hl + 2.6);
    for (const sx of [-1, 1]) { const g = new THREE.CylinderGeometry(axles[1].Ra * 0.97, axles[1].Ra * 0.97, 0.5, 12, 1, true, 0, Math.PI); g.rotateZ(Math.PI / 2); put(acc, M.UNDER, g, sx * (hw - 0.25), k.wr, axles[1].z); }
    commonParts(acc, PROF.truckCab, B, L, { lampW: 0.3, lampH: 0.14, lampY: 0.55, tailBar: false, mirror: 1.5 });
  } else {
    const P = PROF[k.prof];
    B = { H: k.h, hw, hl, zo: 0, N: kind === 'bus' ? 30 : 44, axles };
    L = buildBody(acc, P, B);
    if (kind === 'bus') {
      const F = L.at(0.995); put(acc, M.GLASS, rbox(k.wid * 0.9, 1.3, 0.05, 6), 0, F.belt + 0.75, L.front + 0.005);
      const R = L.at(-0.995); put(acc, M.GLASS, rbox(k.wid * 0.8, 0.8, 0.05, 6), 0, R.belt + 0.9, L.rear - 0.005);
      for (const sx of [-1, 1]) put(acc, M.TRIM, rbox(0.03, 1.0, 0.05, 4), sx * (hw + 0.005), F.belt + 0.55, 0);
    }
    commonParts(acc, P, B, L, kind === 'bus' ? { lampW: 0.3, lampH: 0.14, lampY: 0.3, tailBar: false, grille: false, mirror: 1.6 } : kind === 'suv' ? { lampW: 0.28, lampH: 0.13 } : {});
  }
  // wheels: tyre + alloy face + hub, both sides
  for (const a of axles) for (const sx of [-1, 1]) {
    const x = sx * (hw - (kind === 'truck' || kind === 'bus' ? 0.2 : 0.17));
    put(acc, M.TIRE, cyl(a.r, 0.26, 18), x, a.r, a.z);
    put(acc, M.CHROME, cyl(a.r * 0.62, 0.02, 16), x + sx * 0.13, a.r, a.z);
    put(acc, M.TRIM, cyl(a.r * 0.2, 0.03, 10), x + sx * 0.14, a.r, a.z);
  }
  const g = acc.build(); trafficCache[key] = g; return g;
};
DH.trafficMat = [paintMat(0xffffff, true), shared.glass, shared.trim, shared.under, shared.chrome, shared.livery, shared.livery, shared.tire, shared.head, shared.tail];
})(window);
