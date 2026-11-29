// Drift Heist - vehicle physics (pure math, no THREE). Fixed-step, bicycle model with per-axle tires.
(function (root) {
'use strict';
const DH = root.DH = root.DH || {};
const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const G = 9.81;
const wrapPi = a => { while (a > Math.PI) a -= 6.28318530718; while (a < -Math.PI) a += 6.28318530718; return a; };

const SURF = {
  asphalt:  { grip: 1.00, roll: 0.013, label: 'ASPHALT' },
  concrete: { grip: 0.96, roll: 0.013, label: 'CONCRETE' },
  dirt:     { grip: 0.64, roll: 0.040, label: 'DIRT' },
  grass:    { grip: 0.50, roll: 0.060, label: 'GRASS' },
  sand:     { grip: 0.46, roll: 0.080, label: 'SAND' },
  water:    { grip: 0.15, roll: 0.500, label: 'WATER' }
};

// ---- Car specs. power W, fmax N (peak drive force), topSpeed m/s ----
const CARS = {
  bulldog: {
    id: 'bulldog', name: 'BULLDOG GT', cls: 'SPORT SEDAN', price: 0,
    desc: 'Twin-turbo rear-drive sports sedan. Heavy, and wants to swing its tail on throttle.',
    mass: 1700, L: 2.85, cgF: 0.56, cgH: 0.58, track: 1.7, kz: 0.43,
    power: 300e3, fmax: 12400, topSpeed: 68, steerMax: 0.52, steerFall: 15,
    mu: 1.0, muR: 1.12, peakF: 0.15, peakR: 0.19, Cf: 1.45, Cr: 1.58,
    brake: 1.02, drive: { f: 0, r: 1 }, adapt: 0.05, hbGrip: 0.5, downforce: 0.2,
    rollGain: 0.0125, pitchGain: 0.0085, springW: 9.0, springZ: 0.30, rideH: 0.34,
    dims: { len: 4.9, wid: 2.0, hgt: 1.32, wr: 0.36 },
    gears: [0.17, 0.32, 0.51, 0.75, 1.0], maxRpm: 6600, idle: 850, sound: { cyl: 6, rough: 0.1, tone: 1.3, turbo: 0.8 },
    colors: ['#c8102e', '#f2b705', '#1b1b1f', '#2a6fdb'], rim: 'spoke'
  },
  vireo: {
    id: 'vireo', name: 'VIREO S', cls: 'SPORTS', price: 14000,
    desc: 'Twin-turbo widebody coupe. Huge grip, snaps hard past the limit.',
    mass: 1280, L: 2.55, cgF: 0.45, cgH: 0.46, track: 1.62, kz: 0.40,
    power: 285e3, fmax: 10200, topSpeed: 80, steerMax: 0.46, steerFall: 17,
    mu: 1.28, muR: 1.34, peakF: 0.125, peakR: 0.135, Cf: 1.45, Cr: 1.70,
    brake: 1.25, drive: { f: 0, r: 1 }, adapt: 0.05, hbGrip: 0.42, downforce: 0.9,
    rollGain: 0.0085, pitchGain: 0.0065, springW: 11.5, springZ: 0.38, rideH: 0.26,
    dims: { len: 4.45, wid: 1.95, hgt: 1.15, wr: 0.345 },
    gears: [0.2, 0.36, 0.54, 0.76, 1.0], maxRpm: 8200, idle: 1000, sound: { cyl: 6, rough: 0.12, tone: 1.2, turbo: 1 },
    colors: ['#0e0f12', '#00d2ff', '#ff2d95', '#f4f4f4', '#7a3cff'], rim: 'mesh'
  },
  rhino: {
    id: 'rhino', name: 'DUNE RHINO', cls: 'OFF-ROAD', price: 9500,
    desc: 'AWD tank on tall springs. Dirt and jumps are home.',
    mass: 1950, L: 2.9, cgF: 0.5, cgH: 0.85, track: 1.78, kz: 0.42,
    power: 235e3, fmax: 13500, topSpeed: 54, steerMax: 0.50, steerFall: 14,
    mu: 0.98, muR: 1.05, peakF: 0.2, peakR: 0.22, Cf: 1.4, Cr: 1.45,
    brake: 0.9, drive: { f: 0.42, r: 0.58 }, adapt: 0.82, hbGrip: 0.4, downforce: 0,
    rollGain: 0.021, pitchGain: 0.012, springW: 6.6, springZ: 0.22, rideH: 0.58,
    dims: { len: 4.6, wid: 2.05, hgt: 1.75, wr: 0.45 },
    gears: [0.18, 0.34, 0.54, 0.77, 1.0], maxRpm: 5800, idle: 800, sound: { cyl: 6, rough: 0.2, tone: 0.95, turbo: 0.7 },
    colors: ['#e8832a', '#4c8c3c', '#d8d0b8', '#8a2be2'], rim: 'spoke'
  },
  courier: {
    id: 'courier', name: 'COURIER BOX', cls: 'VAN', price: 5000,
    desc: 'Tall, slow, tippy. Rear gets loose when empty.',
    mass: 2300, L: 3.3, cgF: 0.58, cgH: 1.0, track: 1.74, kz: 0.44,
    power: 165e3, fmax: 9000, topSpeed: 47, steerMax: 0.5, steerFall: 13,
    mu: 0.92, muR: 0.99, peakF: 0.17, peakR: 0.2, Cf: 1.4, Cr: 1.6,
    brake: 0.85, drive: { f: 0, r: 1 }, adapt: 0.1, hbGrip: 0.42, downforce: 0,
    rollGain: 0.027, pitchGain: 0.014, springW: 7.4, springZ: 0.26, rideH: 0.42,
    dims: { len: 5.3, wid: 2.05, hgt: 2.35, wr: 0.37 },
    gears: [0.2, 0.38, 0.58, 0.8, 1.0], maxRpm: 4600, idle: 750, sound: { cyl: 4, rough: 0.45, tone: 0.75, turbo: 0.6, diesel: 1 },
    colors: ['#f5f5f0', '#ffcc00', '#2f6f4f', '#c0392b'], rim: 'disc'
  },
  velox: {
    id: 'velox', name: 'VELOX R', cls: 'SUPERCAR', price: 42000,
    desc: 'Mid-engine V8 spider. Surgical grip, savage top end.',
    mass: 1340, L: 2.67, cgF: 0.43, cgH: 0.43, track: 1.68, kz: 0.40,
    power: 520e3, fmax: 13800, topSpeed: 93, steerMax: 0.46, steerFall: 18,
    mu: 1.34, muR: 1.42, peakF: 0.125, peakR: 0.135, Cf: 1.45, Cr: 1.7,
    brake: 1.4, drive: { f: 0, r: 1 }, adapt: 0.05, hbGrip: 0.42, downforce: 1.25,
    rollGain: 0.0075, pitchGain: 0.006, springW: 12, springZ: 0.4, rideH: 0.24,
    dims: { len: 4.6, wid: 2.0, hgt: 1.1, wr: 0.35 },
    gears: [0.19, 0.35, 0.52, 0.74, 1.0], maxRpm: 8500, idle: 1000, sound: { cyl: 8, rough: 0.06, tone: 1.6 },
    colors: ['#ff6f00', '#e9ecef', '#16161a', '#1fb5ff', '#c40028'], rim: 'twin', oldRim: 'mesh', rimColor: '#d6dae0', caliper: '#d4142b'
  },
  furia: {
    id: 'furia', name: 'FURIA V12', cls: 'SUPERCAR', price: 55000,
    desc: 'All-wheel-drive wedge with a screaming V12. Planted, then wild on the handbrake.',
    mass: 1560, L: 2.7, cgF: 0.42, cgH: 0.42, track: 1.72, kz: 0.40,
    power: 570e3, fmax: 15800, topSpeed: 95, steerMax: 0.46, steerFall: 17,
    mu: 1.3, muR: 1.36, peakF: 0.13, peakR: 0.14, Cf: 1.45, Cr: 1.65,
    brake: 1.35, drive: { f: 0.32, r: 0.68 }, adapt: 0.25, hbGrip: 0.45, downforce: 1.1,
    rollGain: 0.0075, pitchGain: 0.006, springW: 12, springZ: 0.4, rideH: 0.23,
    dims: { len: 4.8, wid: 2.06, hgt: 1.1, wr: 0.355 },
    gears: [0.18, 0.34, 0.51, 0.74, 1.0], maxRpm: 8800, idle: 950, sound: { cyl: 12, rough: 0.05, tone: 1.1 },
    colors: ['#9be20e', '#ffc400', '#ff5a00', '#141416', '#7b2cff'], rim: 'ystar', oldRim: 'spoke', rimColor: '#1d1e22', caliper: '#ff6a00'
  },
  aero: {
    id: 'aero', name: 'AERO S', cls: 'SUPERCAR', price: 48000,
    desc: 'Carbon-tub twin-turbo spider. Featherweight, huge downforce, loves to rotate.',
    mass: 1330, L: 2.67, cgF: 0.42, cgH: 0.42, track: 1.68, kz: 0.40,
    power: 545e3, fmax: 14200, topSpeed: 94, steerMax: 0.47, steerFall: 18,
    mu: 1.36, muR: 1.41, peakF: 0.125, peakR: 0.132, Cf: 1.48, Cr: 1.68,
    brake: 1.45, drive: { f: 0, r: 1 }, adapt: 0.05, hbGrip: 0.4, downforce: 1.35,
    rollGain: 0.007, pitchGain: 0.006, springW: 12.5, springZ: 0.4, rideH: 0.23,
    dims: { len: 4.55, wid: 2.06, hgt: 1.2, wr: 0.35 },
    gears: [0.19, 0.35, 0.52, 0.75, 1.0], maxRpm: 8200, idle: 950, sound: { cyl: 8, rough: 0.08, tone: 1.4, turbo: 0.9 },
    colors: ['#ff7a1a', '#1d1f24', '#e8eaee', '#2f7dff', '#b0122a'], rim: 'twin', oldRim: 'spoke', rimColor: '#2a2c31', caliper: '#ff7a1a'
  },
  cruiser: {
    id: 'cruiser', name: 'METRO CRUISER', cls: 'POLICE', price: 0, police: true,
    mass: 1650, L: 2.8, cgF: 0.52, cgH: 0.55, track: 1.7, kz: 0.42,
    power: 270e3, fmax: 11000, topSpeed: 66, steerMax: 0.5, steerFall: 15,
    mu: 1.08, muR: 1.16, peakF: 0.15, peakR: 0.18, Cf: 1.45, Cr: 1.55,
    brake: 1.05, drive: { f: 0, r: 1 }, adapt: 0.1, hbGrip: 0.5, downforce: 0.2,
    rollGain: 0.012, pitchGain: 0.009, springW: 9.5, springZ: 0.32, rideH: 0.34,
    dims: { len: 4.8, wid: 1.95, hgt: 1.35, wr: 0.355 },
    gears: [0.17, 0.32, 0.51, 0.75, 1.0], maxRpm: 6600, idle: 850, sound: { cyl: 8, rough: 0.3, tone: 0.95, cross: 1 },
    colors: ['#f2f2f2'], rim: 'disc'
  },
  interceptor: {
    id: 'interceptor', name: 'INTERCEPTOR', cls: 'POLICE', price: 0, police: true,
    mass: 1500, L: 2.7, cgF: 0.5, cgH: 0.48, track: 1.7, kz: 0.41,
    power: 330e3, fmax: 11800, topSpeed: 76, steerMax: 0.48, steerFall: 17,
    mu: 1.2, muR: 1.26, peakF: 0.14, peakR: 0.16, Cf: 1.45, Cr: 1.6,
    brake: 1.15, drive: { f: 0, r: 1 }, adapt: 0.1, hbGrip: 0.5, downforce: 0.6,
    rollGain: 0.01, pitchGain: 0.008, springW: 10.5, springZ: 0.34, rideH: 0.3,
    dims: { len: 4.6, wid: 1.95, hgt: 1.25, wr: 0.35 },
    gears: [0.18, 0.34, 0.53, 0.76, 1.0], maxRpm: 7400, idle: 900, sound: { cyl: 8, rough: 0.22, tone: 1.1, cross: 1 },
    colors: ['#1a1a22'], rim: 'mesh'
  }
};
for (const k in CARS) {
  const s = CARS[k];
  const rr = 0.013 * s.mass * G;
  s.cd = Math.max(0.2, (s.power / s.topSpeed - rr) / (s.topSpeed * s.topSpeed));
  s.Iz = s.mass * Math.pow(s.kz * s.L, 2);
}

DH.defaultTune = () => ({ gripF: 1, gripR: 1, power: 1, mass: 1, steer: 1, cgH: 1, hbGrip: 1, assist: 0.55, stab: 1, spring: 1, roll: 1, drag: 1 });
DH.tune = DH.defaultTune();

const mkTire = (peak, C) => ({ B: Math.tan(Math.PI / (2 * C)) / peak, C });
const tireF = (al, t) => Math.sin(t.C * Math.atan(t.B * al));

class CarPhysics {
  constructor(spec, opts) {
    opts = opts || {};
    this.spec = spec; this.tune = opts.tune || DH.tune;
    this.dims = spec.dims; this.mass = spec.mass; this.Iz = spec.Iz;
    this.up = { engine: 0, tires: 0, brakes: 0, susp: 0, nitro: 0 };
    this.tireF = mkTire(spec.peakF, spec.Cf); this.tireR = mkTire(spec.peakR, spec.Cr);
    this.dmg = { f: 0, r: 0, l: 0, rt: 0 }; this.health = 1;
    this.onHit = null; this.onLand = null; this.restitution = 0.22;
    this.reset(0, 0, 0);
  }
  reset(x, z, yaw, y) {
    this.x = x; this.z = z; this.yaw = yaw || 0; this.y = y || 0;
    this.vx = 0; this.vz = 0; this.vy = 0; this.yawRate = 0;
    this.steerIn = 0; this.steer = 0; this.hb = 0; this.drift = 0; this.driftCalm = 0; this.brkSm = 0; this.brkTapT = 9; this.psiV = 0; this.pathRate = 0; this.axs = 0; this.ays = 0;
    this.gPitch = 0; this.gRoll = 0; this.pitchS = 0; this.pitchV = 0; this.rollS = 0; this.rollV = 0; this.heave = 0; this.heaveV = 0;
    this.bodyPitch = 0; this.bodyRoll = 0; this.flipAngle = 0;
    this.airPitch = 0; this.airRoll = 0; this.airPitchV = 0; this.airRollV = 0;
    this.grounded = true; this.airTime = 0; this.flipped = false;
    this.nitro = 0.5; this.nitroActive = false; this.nitroMax = 1;
    this.rpm = this.spec.idle; this.gear = 0; this.shiftT = 0;
    this.wheelSpin = 0; this.slipF = 0; this.slipR = 0; this.wheelRot = 0;
    this.surfF = 'asphalt'; this.surfR = 'asphalt'; this.slideAngle = 0; this.speed = 0; this.vl = 0; this.vt = 0;
    this.braking = 0; this.reversing = false; this.throttleOut = 0; this.lastLandImpact = 0; this.scrape = 0;
    this.inWater = false; this.waterT = 0; this.stuckT = 0;
  }
  setDamage(d) { Object.assign(this.dmg, d); this.calcHealth(); }
  calcHealth() {
    const d = this.dmg;
    this.dmgTotal = clamp(d.f * 0.4 + d.r * 0.25 + d.l * 0.175 + d.rt * 0.175, 0, 1);
    this.health = clamp(1 - this.dmgTotal * 1.25, 0, 1);
  }
  repair() { this.dmg.f = this.dmg.r = this.dmg.l = this.dmg.rt = 0; this.calcHealth(); }
  applyDamage(lf, ll, amt) {
    const d = this.dmg, hl = this.dims.len / 2, hw = this.dims.wid / 2;
    const wf = Math.max(0, lf / hl), wr = Math.max(0, -lf / hl), wl = Math.max(0, ll / hw), wrt = Math.max(0, -ll / hw);
    const s = wf + wr + wl + wrt + 1e-6;
    d.f = Math.min(1, d.f + amt * wf / s * 1.4); d.r = Math.min(1, d.r + amt * wr / s * 1.4);
    d.l = Math.min(1, d.l + amt * wl / s); d.rt = Math.min(1, d.rt + amt * wrt / s);
    this.calcHealth();
  }
  get nitroCap() { return 1 + 0.35 * this.up.nitro; }
  upright(env) {
    this.flipped = false; this.flipAngle = 0; this.vy = 0; this.pitchS = this.rollS = 0; this.pitchV = this.rollV = 0;
    this.airPitch = this.airRoll = 0; this.grounded = false; this.airTime = 0; this.y = env.groundAt(this.x, this.z) + 0.8;
    this.vx *= 0.3; this.vz *= 0.3; this.yawRate = 0;
  }

  step(dt, inp, env) {
    const s = this.spec, T = this.tune, u = this.up;
    const sY = Math.sin(this.yaw), cY = Math.cos(this.yaw);
    const fx = sY, fz = cY, lx = cY, lz = -sY;
    const hl = this.dims.len * 0.42, hw = this.dims.wid * 0.46;
    const gFL = env.groundAt(this.x + fx * hl + lx * hw, this.z + fz * hl + lz * hw);
    const gFR = env.groundAt(this.x + fx * hl - lx * hw, this.z + fz * hl - lz * hw);
    const gRL = env.groundAt(this.x - fx * hl + lx * hw, this.z - fz * hl + lz * hw);
    const gRR = env.groundAt(this.x - fx * hl - lx * hw, this.z - fz * hl - lz * hw);
    const gC = (gFL + gFR + gRL + gRR) * 0.25;
    const slopeF = ((gFL + gFR) - (gRL + gRR)) / (4 * hl);   // dh per m forward
    const slopeL = ((gFL + gRL) - (gFR + gRR)) / (4 * hw);   // dh per m leftward
    const tgtGP = -Math.atan(slopeF), tgtGR = Math.atan(slopeL);
    const prevGP = this.gPitch;
    this.gPitch += (tgtGP - this.gPitch) * Math.min(1, dt * 30);   // quick enough that the nose doesn't dig into the start of a ramp
    this.gRoll += (tgtGR - this.gRoll) * Math.min(1, dt * 30);

    const vl = this.vx * fx + this.vz * fz, vt = this.vx * lx + this.vz * lz;
    const speed = Math.hypot(this.vx, this.vz);
    this.vl = vl; this.vt = vt; this.speed = speed;
    this.slideAngle = speed > 3 ? Math.atan2(vt, Math.abs(vl)) * (vl >= 0 ? 1 : -1) : 0;

    // water
    this.inWater = gC < -1.2 && this.y < -0.9;

    // smoothed controls
    const hbT = inp.handbrake || 0;
    this.hb += clamp(hbT - this.hb, -4.5 * dt, 14 * dt);
    let st = inp.steer || 0;
    const sr = (Math.abs(st) < Math.abs(this.steerIn) || st * this.steerIn < 0) ? 10 : 6.6 - clamp(speed / 60, 0, 1) * 2.0;
    this.steerIn += clamp(st - this.steerIn, -sr * dt, sr * dt);

    if (this.flipped) { this.stepFlipped(dt, env, gC); return; }

    if (!this.grounded) { this.stepAir(dt, inp, env, gC, gRL, gRR, gFL, gFR); return; }

    // ground follow / launch detection
    const dy = gC - this.y;
    const vyNeed = clamp(dy / dt, -60, 60);
    // leave the ground when it falls away faster than gravity (plus aero downforce) can pull the car down: crests, ledges and
    // jumps launch naturally instead of the car being glued to the road. Only real kerbs (the ground just ahead drops < 30 cm)
    // are rolled down; the height raster smooths ledges into steep slopes, so look ahead rather than at this frame's step
    const downA = G + s.downforce * this.speed * this.speed * 0.9 / (s.mass * T.mass);
    let ledge = dy < -0.22 || this.vy > 0.5;
    if (!ledge && speed > 1) { const look = Math.max(1.2, speed * 0.12), dropAhead = gC - env.groundAt(this.x + this.vx / speed * look, this.z + this.vz / speed * look); ledge = dropAhead > 0.3; }
    if ((vyNeed - this.vy) / dt < -downA && dy < -0.01 && ledge) {
      this.grounded = false; this.airTime = 0;
      this.airPitch = this.gPitch + this.pitchS; this.airRoll = this.gRoll + this.rollS;
      this.airPitchV = clamp((this.gPitch - prevGP) / dt, -1.2, 1.2) * 0.6; this.airRollV = 0;
      this.y += this.vy * dt;
      return this.stepAir(dt, inp, env, gC, gRL, gRR, gFL, gFR, true);
    }
    // heave excitation from ground vertical accel (bumps)
    const dvy = vyNeed - this.vy;
    this.heaveV -= clamp(dvy, -6, 6) * 0.5;
    this.y = gC; this.vy = vyNeed;

    // surfaces per axle
    const aF = s.L * (1 - s.cgF), bR = s.L * s.cgF;
    const surfF = env.surfaceAt(this.x + fx * aF, this.z + fz * aF), surfR = env.surfaceAt(this.x - fx * bR, this.z - fz * bR);
    this.surfF = surfF; this.surfR = surfR;
    const wet = env.wet || 0;
    const gripS = (k) => {
      const sg = SURF[k] || SURF.asphalt;
      let g = 1 - (1 - sg.grip) * (1 - s.adapt);
      const road = (k === 'asphalt' || k === 'concrete');
      g *= 1 - (road ? 0.34 : 0.2) * wet;
      return g;
    };
    const dmgGrip = 1 - 0.14 * (this.dmgTotal || 0);
    const gmF = gripS(surfF) * dmgGrip, gmR = gripS(surfR) * dmgGrip;
    if (this.inWater) { this.vx *= 1 - 1.8 * dt; this.vz *= 1 - 1.8 * dt; }

    const m = s.mass * T.mass;
    const hCg = s.cgH * T.cgH;
    const d = this.dmg;
    // -- inputs
    let thr = inp.throttle || 0;
    this.brkSm += clamp((inp.brake || 0) - this.brkSm, -14 * dt, 7 * dt);
    const brk = this.brkSm;
    // drift intent: the handbrake starts a drift; it stays on while the car is held in a slide
    const slA = Math.abs(this.slideAngle);
    if (speed > 3) { const pv = Math.atan2(this.vx, this.vz); this.pathRate += (clamp(wrapPi(pv - this.psiV) / dt, -4, 4) - this.pathRate) * Math.min(1, dt * 12); this.psiV = pv; }
    else { this.psiV = Math.atan2(this.vx, this.vz); this.pathRate = 0; }
    // brake-tap drift: dab the brake while turning, then get back on the gas within half a second
    const steering = Math.abs(this.steerIn) > 0.55;
    if ((inp.brake || 0) > 0.5) { this.brkHeld = (this.brkHeld || 0) + dt; this.brkTapT = 9; }
    else { if (this.brkHeld > 0 && this.brkHeld < 0.25 && steering && speed > 14) this.brkTapT = 0; this.brkHeld = 0; this.brkTapT += dt; }
    const tapDrift = this.brkTapT < 0.35 && thr > 0.6 && steering && speed > 14;
    if ((this.hb > 0.5 && speed > 5) || tapDrift) {
      if (this.drift < 0.5 && speed > 10 && Math.abs(this.yawRate) < 1.2) this.yawRate += Math.sign(this.steerIn) * (this.hb > 0.5 ? 0.25 : 0.55);
      this.drift = 1; this.driftCalm = 0;
    } else if (this.drift > 0) {
      // the drift lasts only while you steer into it; let go, countersteer or brake and it straightens out
      const into = this.steerIn * -Math.sign(this.slideAngle);
      const holding = speed > 5 && slA > 0.06 && into > 0.3 && brk < 0.3;
      this.driftCalm = holding ? 0 : this.driftCalm + dt;
      if (this.driftCalm > 0.12 || brk > 0.5) this.drift = Math.max(0, this.drift - dt * (brk > 0.5 ? 6 : 3.5));
    }
    const stab = clamp(T.stab == null ? 1 : T.stab, 0, 1);
    // in a drift, stability control stays off until the slide gets close to a spin, then it eases back in
    const esc = stab * Math.max(1 - this.drift, this.drift * 0.75 * clamp((slA - 1.15) / 0.35, 0, 1)) * clamp((speed - 3) / 4, 0, 1);
    const betaV0 = vl > 0.5 ? Math.atan2(vt, vl) : 0;
    if (esc > 0) thr *= 1 - esc * 0.85 * clamp((Math.abs(betaV0) - 0.1) / 0.2, 0, 1);
    if (T.assist > 0 && speed > 8) thr *= 1 - T.assist * 0.7 * clamp((Math.abs(this.slideAngle) - 0.75) / 0.6, 0, 1);
    const fwdMoving = vl > 1.0, backMoving = vl < -1.0;
    let eng = 0, brakeAmt = 0, burnout = false;
    if (thr > 0.01) { if (backMoving) brakeAmt = thr; else eng = thr; }
    if (brk > 0.01) {
      if (fwdMoving) brakeAmt = Math.max(brakeAmt, brk);
      else if (thr <= 0.01) eng = -brk;
      else if (speed < 6) { burnout = true; brakeAmt = brk; }
    }
    this.reversing = eng < 0; this.braking = brakeAmt; this.throttleOut = Math.max(0, eng);

    // -- engine
    const dmgPower = 1 - 0.45 * d.f - 0.25 * d.r;
    const pw = s.power * (1 + 0.07 * u.engine) * T.power * dmgPower;
    const fm = s.fmax * (1 + 0.06 * u.engine) * T.power * dmgPower;
    this.nitroActive = !!(inp.nitro && this.nitro > 0.01 && eng > 0.2);
    const nm = this.nitroActive ? 1 + 0.55 * (1 + 0.08 * u.nitro) : 1;
    let F = 0;
    if (eng >= 0) {
      F = eng * Math.min(fm * (this.nitroActive ? 1.15 : 1), pw * nm / Math.max(vl, 3));
      if (this.shiftT > 0) F *= 0.4;
    } else F = eng * fm * 0.42 * clamp(1 + vl / 16, 0, 1);
    if (this.nitroActive) this.nitro = Math.max(0, this.nitro - dt * 0.25);
    const dR = lerp(s.drive.r, Math.max(s.drive.r, 0.85), this.drift), Fdr = F * dR, Fdf = F * (1 - dR) * (s.drive.f > 0 ? 1 : 0);

    // -- steering
    const fall = s.steerFall;
    let lim = s.steerMax * T.steer / (1 + Math.pow(speed / (fall * 1.15), 2)) * (1 - 0.1 * d.f);
    const betaV = vl > 0.5 ? Math.atan2(vt, vl) : 0;
    if (this.steerIn * betaV > 0) lim = Math.max(lim, Math.min(s.steerMax, Math.abs(betaV) * 1.1 + 0.08));
    let delta = this.steerIn * lim;
    if (T.assist > 0 && vl > 5 && Math.abs(betaV) > 0.05) {
      delta += clamp(betaV, -0.7, 0.7) * T.assist * clamp((speed - 5) / 8, 0, 1) * (Math.abs(this.steerIn) > 0.85 && this.steerIn * betaV < 0 ? 0.5 : 1);
    }
    delta = clamp(delta, -s.steerMax, s.steerMax);
    this.steer = delta;
    let cD = Math.cos(delta), sD = Math.sin(delta);

    // -- loads (weight transfer)
    const stF = m * G * s.cgF, stR = m * G * (1 - s.cgF);
    const dFz = m * this.axs * hCg / s.L;
    const down = s.downforce * speed * speed * 0.9;
    let Fzf = Math.max(stF - dFz + down * 0.45, 0.12 * m * G), Fzr = Math.max(stR + dFz + down * 0.55, 0.12 * m * G);
    const latLoad = clamp(Math.abs(this.ays) / (1.3 * G), 0, 1);
    const lossK = 1 - 0.16 * (hCg / (0.5 * s.track)) * latLoad;
    const gk = 1.2 + 0.12 * clamp((1.25 - s.mu) / 0.3, 0, 1), muF = s.mu * gk * T.gripF * gmF * lossK, muR = s.muR * gk * T.gripR * gmR * lossK * (1 + 0.04 * u.tires) * (1 - 0.12 * this.drift);
    const muFt = muF * (1 + 0.04 * u.tires);
    const capF = muFt * Fzf, capR = muR * Fzr;

    // -- slip angles
    const den = Math.max(Math.abs(vl), 1.5), sg = vl >= 0 ? 1 : -1;
    const latF = vt + this.yawRate * aF, latR = vt - this.yawRate * bR;
    if (this.drift < 0.5 && vl > 6) {
      // front-grip steering assist: never steer the front tyres past their peak slip (past it they grip less)
      const bF = Math.atan2(latF, den), pk = s.peakF * 1.15 * (1 - this.drift * 2);
      const d2 = clamp(delta, bF - pk, bF + pk); this.steer = delta = lerp(delta, d2, clamp((vl - 6) / 4, 0, 1)); cD = Math.cos(delta); sD = Math.sin(delta);
    }
    const alF = Math.atan2(latF, den) - delta * sg;
    const alR = Math.atan2(latR, den);

    // -- brake force
    const brakeTot = brakeAmt * s.brake * (1 + 0.1 * u.brakes) * m * G * 1.05;
    const bdir = clamp(vl / 0.8, -1, 1);
    const bdirB = clamp(vl / 0.15, -1, 1);
    // front axle
    const rs = clamp(Fzr / (Fzf + Fzr) - 0.04, 0.22, 0.45);
    let FxF = Fdf - bdir * brakeTot * (1 - rs);
    if (burnout) FxF = Fdf - bdirB * brakeTot * 0.9;
    // ABS / traction control: leave each axle enough grip for the cornering it is doing
    const ldF = Math.min(1, Math.abs(tireF(alF, this.tireF))), ldR = Math.min(1, Math.abs(tireF(alR, this.tireR)));
    const limF = lerp(capF, capF * Math.sqrt(Math.max(0.3, 1 - ldF * ldF)), burnout ? 0 : esc);
    const limR = lerp(capR, capR * Math.sqrt(Math.max(0.12, 1 - ldR * ldR)) * 0.97, burnout ? 0 : esc);
    const fxF = clamp(FxF, -limF, limF);
    const satF = Math.abs(fxF) / capF;
    const latFacF = Math.sqrt(Math.max(0.28, 1 - satF * satF));
    const FyF = -capF * latFacF * tireF(alF, this.tireF);
    // rear axle
    let FxR = Fdr - bdir * brakeTot * rs;
    if (esc > 0 && FxR > limR) FxR = limR;
    const fxR = clamp(FxR, -limR, limR);
    const satR = Math.abs(fxR) / capR;
    const latFacR = Math.sqrt(Math.max(0.28, 1 - satR * satR));
    let FyR = -capR * latFacR * tireF(alR, this.tireR);
    let FxRo = fxR;
    const spinExcess = Fdr > 0 ? Math.max(0, FxR - capR) / capR : 0;
    // handbrake / locked rear path
    const hb = this.hb;
    if (hb > 0.01) {
      const mk = capR * s.hbGrip * T.hbGrip;
      const spin = vl + (Fdr > 0 ? clamp(Fdr / Math.max(mk, 1), 0, 1) * 12 : 0);
      const sx = vl - spin, sy = latR, mag = Math.sqrt(sx * sx + sy * sy + 0.36);
      FxRo = lerp(fxR, -mk * sx / mag, hb);
      FyR = lerp(FyR, -mk * sy / mag, hb);
    }
    // wheel spin / slip indicators
    const spinHb = (hb > 0.4 && Fdr > 0 ? 1 : 0) * clamp(Fdr / 6000, 0, 1);
    this.wheelSpin += (clamp(spinExcess * 2.2 + spinHb * 0.8 + (burnout ? 0.7 : 0), 0, 1) - this.wheelSpin) * Math.min(1, dt * 14);
    const absRear = Math.abs(alR) / s.peakR, absFront = Math.abs(alF) / s.peakF;
    let skR = Math.max(absRear - 0.9, 0) * 0.9 + (hb > 0.5 && speed > 4 ? 0.7 : 0) + this.wheelSpin * 0.8;
    let skF = Math.max(absFront - 0.9, 0) * 0.9 + (satF > 0.95 && brakeAmt > 0.5 ? 0.6 : 0);
    if (speed < 3 && this.wheelSpin < 0.3) { skR *= speed / 3; skF *= speed / 3; }
    this.slipR = clamp(skR, 0, 1.6); this.slipF = clamp(skF, 0, 1.6);

    // -- sum body-frame forces
    const FlF = FyF * cD + FxF * 0 + fxF * sD;
    const FfF = fxF * cD - FyF * sD;
    let Ffwd = FfF + FxRo, Fleft = FlF + FyR;
    let Mz = aF * FlF - bR * FyR;
    if (esc > 0 && vl > 3) {
      // stability control: hold the yaw rate the steering asks for, within what the tires can give
      const yawCap = (muF + muR) * 0.5 * G / Math.max(speed, 3);
      const yawDes = clamp(vl * Math.tan(delta) / s.L, -yawCap, yawCap);
      const over = Math.abs(this.yawRate) > Math.abs(yawDes) + 0.03 || this.yawRate * yawDes < 0;
      let corr = (yawDes - this.yawRate) * (over ? 8 : 4.5);
      corr += Math.sign(betaV) * Math.max(0, Math.abs(betaV) - 0.05) * 9;
      Mz += this.Iz * T.mass * esc * corr;
    }
    if (this.drift > 0 && speed > 6 && slA > 0.03) {
      // drift angle control: steering into the turn opens the angle, countersteer closes it, gas adds a little
      const dir = -Math.sign(this.slideAngle), uS = this.steerIn * dir;
      const target = Math.max(0, uS) * (0.35 + 0.45 * thr);
      const yawDes = this.pathRate + dir * (target < slA ? 5 : 3.2) * (target - slA);
      Mz += this.Iz * T.mass * this.drift * (0.5 + 0.6 * T.assist) * 7 * (yawDes - this.yawRate);
    }
    if (T.assist > 0 && speed > 6 && this.yawRate * this.slideAngle < 0) {
      const k = clamp((Math.abs(this.slideAngle) - 0.35) / 0.55, 0, 1);
      Mz -= this.Iz * this.yawRate * T.assist * 2.2 * k;
    }
    // resistances (world)
    const sf = this.surfR, rr = (SURF[sf] || SURF.asphalt).roll;
    const cd = s.cd * T.drag;
    const rrk = rr * m * G / Math.sqrt(speed * speed + 0.09);
    let Fxw = fx * Ffwd + lx * Fleft - this.vx * (cd * speed + rrk);
    let Fzw = fz * Ffwd + lz * Fleft - this.vz * (cd * speed + rrk);
    // slope gravity
    Fxw += m * G * (-slopeF * fx - slopeL * lx) * 0.9; Fzw += m * G * (-slopeF * fz - slopeL * lz) * 0.9;

    const axW = Fxw / m, azW = Fzw / m;
    const axB = axW * fx + azW * fz, ayB = axW * lx + azW * lz;
    this.axs += (axB - this.axs) * Math.min(1, dt / 0.11);
    this.ays += (ayB - this.ays) * Math.min(1, dt / 0.09);
    this.vx += axW * dt; this.vz += azW * dt;
    this.yawRate += Mz / (this.Iz * T.mass) * dt;
    this.yawRate *= 1 - 0.25 * dt;
    if (speed < 2.5) this.yawRate *= 1 - 7 * dt * (1 - speed / 2.5);
    // parking creep
    if (speed < 0.35 && thr < 0.01 && brk < 0.01 && Math.abs(slopeF) < 0.04) { this.vx *= 1 - 8 * dt; this.vz *= 1 - 8 * dt; }
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.yaw = wrapPi(this.yaw + this.yawRate * dt);

    // step-up wall check
    const gN = env.groundAt(this.x, this.z);
    if (gN - this.y > 0.55 && gN > -1) {
      this.x -= this.vx * dt; this.z -= this.vz * dt;
      const vn = vl; this.vx *= -0.15; this.vz *= -0.15;
      if (this.onHit && Math.abs(vn) > 4) this.onHit({ dv: Math.abs(vn) * 0.6, lf: Math.sign(vn) * this.dims.len / 2, ll: 0, nx: 0, nz: 0, kind: 'wall', slide: 0 });
    }

    // visual suspension (pitch/roll springs)
    const w2 = Math.pow(s.springW * Math.sqrt(T.spring), 2), z2 = 2 * s.springZ * s.springW * Math.sqrt(T.spring);
    const rollG = s.rollGain * T.roll * (1 - 0.12 * u.susp), pitchG = s.pitchGain * (1 - 0.1 * u.susp);
    const pT = -this.axs * pitchG, rT = this.ays * rollG;
    this.pitchV += (w2 * (pT - this.pitchS) - z2 * this.pitchV) * dt; this.pitchS += this.pitchV * dt;
    this.rollV += (w2 * (rT - this.rollS) - z2 * this.rollV) * dt; this.rollS += this.rollV * dt;
    this.heaveV += (-w2 * 1.3 * this.heave - z2 * 1.1 * this.heaveV) * dt; this.heave += this.heaveV * dt;
    this.heave = clamp(this.heave, -0.07, 0.2);   // compression stops short of the body sinking into the road
    this.bodyPitch = this.gPitch; this.bodyRoll = this.gRoll;

    // tip over: tall cars rolling too far
    if (Math.abs(this.rollS) > 0.5 && speed > 6) { this.tipT = (this.tipT || 0) + dt; } else this.tipT = 0;
    if (this.tipT > 0.25) this.flip(Math.sign(this.rollS) || 1);

    // gears / rpm
    this.updateRpm(dt, vl, eng, burnout);
    // nitro slow regen when not in use
    this.nitro = Math.min(this.nitroCap, this.nitro + (this.nitroActive ? 0 : 0.004 * dt));
    this.stuckT = (speed < 1.2 && (thr > 0.5 || brk > 0.5) && !burnout) ? this.stuckT + dt : 0;
  }

  updateRpm(dt, vl, eng, burnout) {
    const s = this.spec, tops = s.gears.map(g => g * s.topSpeed * 1.04);
    const ws = Math.abs(vl) + this.wheelSpin * 9;
    this.shiftT = Math.max(0, this.shiftT - dt);
    let g = this.gear;
    if (Math.abs(vl) < 1.5) g = 0;
    // upshift: revs fall by the gear ratio at once; downshift: a throttle blip matches revs. shiftN/shiftDir let the audio react
    else if (ws / tops[g] > 0.96 && g < tops.length - 1) { g++; this.shiftT = 0.2; this.rpm *= tops[g - 1] / tops[g]; this.shiftN = (this.shiftN || 0) + 1; this.shiftDir = 1; }
    else if (g > 0 && ws / tops[g - 1] < 0.7) { g--; this.blipT = 0.16; this.shiftN = (this.shiftN || 0) + 1; this.shiftDir = -1; }
    this.gear = g;
    const frac = clamp(ws / tops[g], 0, 1.02);
    let target = s.idle + (s.maxRpm - s.idle) * Math.max(frac * 0.85 + 0.15 * Math.abs(eng), (g === 0 ? Math.abs(eng) * 0.45 : 0.14));
    if (this.shiftT > 0) target *= 0.78;
    if (this.blipT > 0) { this.blipT -= dt; target = Math.max(target, this.rpm * 1.2); }
    if (burnout) target = s.maxRpm * 0.93;
    this.rpm += (target - this.rpm) * Math.min(1, dt * 12);
    this.wheelRot += (vl + this.wheelSpin * 9 * Math.sign(vl || 1)) / this.dims.wr * dt;
  }

  flip(dir) {
    this.flipped = true; this.flipAngle = 0; this.flipDir = dir; this.flipT = 0;
    this.pitchS = this.rollS = this.pitchV = this.rollV = 0;
  }
  stepFlipped(dt, env, gC) {
    this.flipT += dt;
    this.flipAngle = Math.min(Math.PI, this.flipAngle + 6 * dt);
    const speed = Math.hypot(this.vx, this.vz), k = 0.7 * G / Math.max(speed, 0.5);
    const dec = Math.min(speed, 0.7 * G * dt);
    if (speed > 0.01) { this.vx -= this.vx / speed * dec; this.vz -= this.vz / speed * dec; }
    this.yawRate *= 1 - 1.5 * dt;
    this.x += this.vx * dt; this.z += this.vz * dt; this.yaw = wrapPi(this.yaw + this.yawRate * dt);
    this.y = gC; this.vy = 0; this.grounded = true;
    this.bodyPitch = 0; this.bodyRoll = 0; this.heave = 0;
    this.slipR = this.slipF = speed > 4 ? 0.6 : 0; this.scrape = speed > 3 ? 1 : 0;
    this.rpm += (this.spec.idle - this.rpm) * dt * 4;
    this.axs = this.ays = 0; this.speed = speed;
  }

  stepAir(dt, inp, env, gC, gRL, gRR, gFL, gFR, first) {
    const s = this.spec;
    this.airTime += dt;
    this.vy -= G * dt;
    this.y += this.vy * dt;
    const spd = Math.hypot(this.vx, this.vz);
    this.vx *= 1 - 0.02 * dt; this.vz *= 1 - 0.02 * dt;
    // air control
    const pIn = (inp.throttle || 0) - (inp.brake || 0);   // W = nose down, S = nose up
    const yIn = inp.steer || 0;

    this.yawRate += yIn * 2.4 * dt;
    this.yawRate *= 1 - 0.35 * dt;
    // gentle stabilisation toward flight path
    const flightPitch = -Math.atan2(this.vy, Math.max(spd, 1));
    const tgtP = flightPitch * 0.9 + pIn * 0.55;   // W = nose down trim, S = nose up trim
    this.airPitchV += ((tgtP - this.airPitch) * 14 - this.airPitchV * 5) * dt;
    this.airRollV *= 1 - 0.6 * dt;
    this.airRollV += (0 - this.airRoll) * 0.7 * dt;
    this.airPitch += this.airPitchV * dt; this.airRoll += this.airRollV * dt;
    this.yaw = wrapPi(this.yaw + this.yawRate * dt);
    this.x += this.vx * dt; this.z += this.vz * dt;
    this.bodyPitch = this.airPitch; this.bodyRoll = this.airRoll;
    // suspension relaxes
    this.heaveV += (-90 * this.heave - 8 * this.heaveV) * dt; this.heave += this.heaveV * dt;
    this.pitchS *= 1 - 3 * dt; this.rollS *= 1 - 3 * dt;
    this.wheelSpin *= 1 - 3 * dt; this.slipF = this.slipR = 0;
    this.rpm += ((inp.throttle ? s.maxRpm * 0.8 : s.idle) - this.rpm) * dt * 5;
    this.nitroActive = !!(inp.nitro && this.nitro > 0.01); if (this.nitroActive) this.nitro = Math.max(0, this.nitro - dt * 0.25);
    this.axs *= 1 - 4 * dt; this.ays *= 1 - 4 * dt;
    // landing: touch down as soon as any corner of the tilted body reaches the ground under it (checking only the centre
    // let a nose-down landing, or flying into a rising hillside, sink half the car into the ground first)
    const gNow = env.groundAt(this.x, this.z), sY = Math.sin(this.yaw), cY = Math.cos(this.yaw), hl = this.dims.len * 0.42, hw = this.dims.wid * 0.46;
    const dzP = -Math.sin(this.airPitch) * hl, dzR = Math.sin(this.airRoll) * hw;
    let pen = gNow - this.y;
    for (const [f, l] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const g = env.groundAt(this.x + sY * hl * f + cY * hw * l, this.z + cY * hl * f - sY * hw * l);
      if (g > -1) pen = Math.max(pen, g - (this.y + dzP * f + dzR * l));
    }
    if (pen >= 0 && this.vy < 0) {
      const impact = -this.vy;
      const gp = this.gPitch, gr = this.gRoll;
      const ep = wrapPi(this.airPitch - gp), er = wrapPi(this.airRoll - gr);
      this.y = gNow; this.grounded = true; this.bodyPitch = gp; this.bodyRoll = gr;   // the touchdown frame is drawn level with the ground, not still at the flight angle
      this.lastLandImpact = impact; this.lastAir = this.airTime;
      this.airPitch = this.airRoll = 0;
      this.vy = 0;
      if (Math.abs(er) > 1.25 || Math.abs(ep) > 1.3) {
        this.flip(er >= 0 ? 1 : -1);
        this.applyDamage(0, 0, Math.min(0.5, 0.08 + impact * 0.012));
        if (this.onLand) this.onLand(impact, true, this.lastAir);
      } else {
        this.pitchS = clamp(ep * 0.12, -0.03, 0.03); this.rollS = clamp(er * 0.12, -0.02, 0.02);   // a small settle, not a tilt that buries the nose this.pitchV = 0; this.rollV = 0;
        this.heaveV -= clamp(impact * 0.12, 0, 1.2); this.heave = -0.02;
        if (impact > 12) this.applyDamage(0, 0, (impact - 12) * 0.012);
        // landing nose/side keeps speed; tilt error burns speed
        const lose = 1 - clamp((Math.abs(ep) + Math.abs(er)) * 0.18, 0, 0.5);
        this.vx *= lose; this.vz *= lose;
        if (this.onLand) this.onLand(impact, false, this.lastAir);
      }
    }
  }
}

// ---------------- collisions ----------------
function circlesOf(b) {
  const c = b._c || (b._c = [{ x: 0, z: 0, r: 0 }, { x: 0, z: 0, r: 0 }, { x: 0, z: 0, r: 0 }]);
  const sy = Math.sin(b.yaw), cy = Math.cos(b.yaw), d = b.dims, o = d.len * 0.29, r = d.wid * 0.5 * 0.98;
  for (let i = 0; i < 3; i++) {
    const k = (i - 1) * o; c[i].x = b.x + sy * k; c[i].z = b.z + cy * k; c[i].r = r;
  }
  return c;
}
// kind of info passed to onHit: { dv, lf, ll, nx, nz, kind, slide, other }
function reportHit(b, j, rx, rz, nx, nz, slide, kind, other) {
  if (!b.onHit) return;
  const sY = Math.sin(b.yaw), cY = Math.cos(b.yaw);
  b.onHit({ dv: j / b.mass, lf: rx * sY + rz * cY, ll: rx * cY - rz * sY, nx, nz, kind, slide, other });
}
function collideBox(b, bx, e) {
  e = e == null ? (b.restitution || 0.22) : e;
  const cs = circlesOf(b);
  let any = false;
  for (let i = 0; i < 3; i++) {
    const c = cs[i];
    const px = clamp(c.x, bx.x0, bx.x1), pz = clamp(c.z, bx.z0, bx.z1);
    const dx = c.x - px, dz = c.z - pz, d2 = dx * dx + dz * dz;
    if (d2 >= c.r * c.r) continue;
    let nx, nz, pen, cx = px, cz = pz;
    const d = Math.sqrt(d2);
    if (d < 1e-4) {
      const l = c.x - bx.x0, r = bx.x1 - c.x, t = c.z - bx.z0, bt = bx.z1 - c.z, mn = Math.min(l, r, t, bt);
      if (mn === l) { nx = -1; nz = 0; pen = l + c.r; cx = bx.x0; cz = c.z; }
      else if (mn === r) { nx = 1; nz = 0; pen = r + c.r; cx = bx.x1; cz = c.z; }
      else if (mn === t) { nx = 0; nz = -1; pen = t + c.r; cx = c.x; cz = bx.z0; }
      else { nx = 0; nz = 1; pen = bt + c.r; cx = c.x; cz = bx.z1; }
    } else { nx = dx / d; nz = dz / d; pen = c.r - d; }
    b.x += nx * pen; b.z += nz * pen;
    for (let k = i; k < 3; k++) { cs[k].x += nx * pen; cs[k].z += nz * pen; }
    const rx = cx - b.x, rz = cz - b.z;
    const vpx = b.vx + b.yawRate * rz, vpz = b.vz - b.yawRate * rx;
    const vn = vpx * nx + vpz * nz;
    if (vn < 0) {
      const q = nx * rz - nz * rx, kInv = 1 / b.mass + q * q / b.Iz;
      const j = -(1 + e) * vn / kInv;
      const tx = -nz, tz = nx, vtn = vpx * tx + vpz * tz, qt = tx * rz - tz * rx, kt = 1 / b.mass + qt * qt / b.Iz;
      const light = bx.kind === 'pole' ? 0.4 : 1;
      const glance = clamp(1 - Math.abs(vn) / Math.max(1, Math.abs(vtn) + Math.abs(vn)) * 1.0, 0.25, 1);   // shallow angles slide instead of stopping
      const jn = j * light, jt = clamp(-vtn / kt, -0.12 * jn, 0.12 * jn);
      b.vx += (jn * nx + jt * tx) / b.mass; b.vz += (jn * nz + jt * tz) / b.mass;
      b.yawRate += (jn * q * 0.55 * (0.5 + 0.5 * (1 - glance)) + jt * qt) / b.Iz;
      reportHit(b, jn, rx, rz, nx, nz, Math.abs(vtn), bx.kind || 'wall', null);
    } else {
      // resting contact: scrape friction
      const tx = -nz, tz = nx, vtn = vpx * tx + vpz * tz;
      if (Math.abs(vtn) > 3 && vn < 0.5) { b.vx -= tx * Math.sign(vtn) * 0.6 * 0.02; b.vz -= tz * Math.sign(vtn) * 0.6 * 0.02; }
    }
    any = true;
  }
  return any;
}
function collideBodies(a, b) {
  const dxm = a.x - b.x, dzm = a.z - b.z, far = (a.dims.len + b.dims.len) * 0.5 + 0.5;
  if (dxm * dxm + dzm * dzm > far * far) return false;
  const ca = circlesOf(a), cb = circlesOf(b);
  let best = null, bp = 0;
  for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) {
    const dx = ca[i].x - cb[k].x, dz = ca[i].z - cb[k].z, rr = ca[i].r + cb[k].r, d2 = dx * dx + dz * dz;
    if (d2 < rr * rr) { const d = Math.sqrt(d2), pen = rr - d; if (pen > bp) { bp = pen; best = { d, dx, dz, i, k }; } }
  }
  if (!best) return false;
  let nx, nz;
  if (best.d < 1e-4) { nx = 1; nz = 0; } else { nx = best.dx / best.d; nz = best.dz / best.d; }
  const ma = a.mass, mb = b.mass, tot = ma + mb;
  a.x += nx * bp * mb / tot; a.z += nz * bp * mb / tot; b.x -= nx * bp * ma / tot; b.z -= nz * bp * ma / tot;
  const px = (ca[best.i].x + cb[best.k].x) * 0.5, pz = (ca[best.i].z + cb[best.k].z) * 0.5;
  const rax = px - a.x, raz = pz - a.z, rbx = px - b.x, rbz = pz - b.z;
  const vax = a.vx + a.yawRate * raz, vaz = a.vz - a.yawRate * rax;
  const vbx = b.vx + b.yawRate * rbz, vbz = b.vz - b.yawRate * rbx;
  const vn = (vax - vbx) * nx + (vaz - vbz) * nz;
  if (vn >= 0) return true;
  const qa = nx * raz - nz * rax, qb = nx * rbz - nz * rbx;
  const kInv = 1 / ma + 1 / mb + qa * qa / a.Iz + qb * qb / b.Iz;
  const e = 0.3, j = -(1 + e) * vn / kInv;
  const tx = -nz, tz = nx, vtn = (vax - vbx) * tx + (vaz - vbz) * tz;
  const qta = tx * raz - tz * rax, qtb = tx * rbz - tz * rbx;
  const kt = 1 / ma + 1 / mb + qta * qta / a.Iz + qtb * qtb / b.Iz;
  const jt = clamp(-vtn / kt, -0.3 * j, 0.3 * j);
  a.vx += (j * nx + jt * tx) / ma; a.vz += (j * nz + jt * tz) / ma; a.yawRate += (j * qa + jt * qta) / a.Iz;
  b.vx -= (j * nx + jt * tx) / mb; b.vz -= (j * nz + jt * tz) / mb; b.yawRate -= (j * qb + jt * qtb) / b.Iz;
  reportHit(a, j, rax, raz, nx, nz, Math.abs(vtn), 'car', b);
  reportHit(b, j, rbx, rbz, -nx, -nz, Math.abs(vtn), 'car', a);
  return true;
}

// default hit handler: car damage
DH.carHitDamage = function (car, info) {
  const dv = info.dv;
  if (dv < 1.2) return 0;
  const amt = Math.min(0.5, Math.pow(dv - 1.0, 1.15) * 0.028 * (car.damageScale || 1));
  car.applyDamage(info.lf, info.ll, amt);
  return amt;
};

DH.SURF = SURF; DH.CARS = CARS; DH.CarPhysics = CarPhysics;
DH.collideBox = collideBox; DH.collideBodies = collideBodies; DH.circlesOf = circlesOf;
DH.clamp = clamp; DH.lerp = lerp; DH.wrapPi = wrapPi; DH.G = G;
if (typeof module !== 'undefined') module.exports = DH;
})(typeof window !== 'undefined' ? window : globalThis);
