// Drift Heist - fully synthesized audio: engine, tires, wind, rain, sirens, impacts, music
(function (root) {
'use strict';
const DH = root.DH;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

const A = DH.audio = {
  ctx: null, muted: false, vol: 0.8, musicVol: 0.5, ready: false, music: true,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : this.vol * 0.8;
    this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -16; this.comp.knee.value = 20; this.comp.ratio.value = 8; this.comp.attack.value = 0.004; this.comp.release.value = 0.18;
    this.comp.connect(this.master); this.master.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.comp);
    // street echo: everything the car makes bounces off building walls; the send rises between tall buildings and in tunnels
    this.verb = c.createConvolver(); this.verbSend = c.createGain(); this.verbSend.gain.value = 0;
    { const len = Math.floor(c.sampleRate * 1.3), ir = c.createBuffer(2, len, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) { const tt = i / c.sampleRate; d[i] = (Math.random() * 2 - 1) * Math.exp(-tt * 4.2) * 0.5; }
        for (const [dl, a] of [[0.045, 0.7], [0.083, 0.5], [0.131, 0.35], [0.19, 0.22]]) { const k = Math.floor((dl + ch * 0.007) * c.sampleRate); d[k] += a; d[k + 1] -= a * 0.6; } }   // slap-back from the facades
      this.verb.buffer = ir; }
    this.sfx.connect(this.verbSend); this.verbSend.connect(this.verb); this.verb.connect(this.comp);
    this.musicBus = c.createGain(); this.musicBus.gain.value = this.musicVol * 0.35; this.musicBus.connect(this.comp);
    // noise buffer
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    let b0 = 0, mx = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.985 * b0 + 0.015 * w; d[i] = w * 0.45 + b0 * 4; mx = Math.max(mx, Math.abs(d[i])); } for (let i = 0; i < d.length; i++) d[i] = d[i] / mx * 0.7;
    this.noiseBuf = nb;
    this.buildEngine(); this.buildLoops(); this.startMusic(); this.ready = true;
  },
  noise() { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.loopStart = Math.random(); return s; },
  setMuted(m) { this.muted = m; if (DH.radioStream) DH.radioStream.setMuted(m); if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.vol * 0.8, this.ctx.currentTime, 0.05); },
  setVol(v) { this.vol = v; if (this.master && !this.muted) this.master.gain.setTargetAtTime(v * 0.8, this.ctx.currentTime, 0.05); },
  setMusicVol(v) { this.musicVol = v; if (DH.radioStream) DH.radioStream.setVolume(v); if (this.musicBus) this.musicBus.gain.setTargetAtTime(v * 0.35, this.ctx.currentTime, 0.05); },
  buildEngine() {
    const c = this.ctx, e = this.eng = {};
    const re = new Float32Array(16), im = new Float32Array(16); for (let n = 1; n < 16; n++) { im[n] = (n % 2 ? 1 : 0.7) / Math.pow(n, 1.25); }
    const wave = c.createPeriodicWave(re, im);
    e.o1 = c.createOscillator(); e.o1.setPeriodicWave(wave); e.o2 = c.createOscillator(); e.o2.type = 'triangle'; e.o3 = c.createOscillator(); e.o3.type = 'sine';
    e.g1 = c.createGain(); e.g2 = c.createGain(); e.g3 = c.createGain(); e.g1.gain.value = 0.34; e.g2.gain.value = 0.2; e.g3.gain.value = 0.26;
    e.sh = c.createWaveShaper(); const cur = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 256 - 1; cur[i] = Math.tanh(x * 1.2) / Math.tanh(1.2); } e.sh.curve = cur;
    e.lp = c.createBiquadFilter(); e.lp.type = 'lowpass'; e.lp.Q.value = 0.9;
    e.out = c.createGain(); e.out.gain.value = 0;
    e.lfo = c.createOscillator(); e.lfoG = c.createGain(); e.lfo.frequency.value = 20; e.lfoG.gain.value = 0; e.lfo.connect(e.lfoG); e.lfoG.connect(e.out.gain);
    e.o1.connect(e.g1); e.o2.connect(e.g2); e.o3.connect(e.g3); e.g1.connect(e.sh); e.g2.connect(e.sh); e.g3.connect(e.sh);
    e.sh.connect(e.lp); e.lp.connect(e.out); e.out.connect(this.sfx);
    e.o1.start(); e.o2.start(); e.o3.start(); e.lfo.start();
    this.buildWorkletEngine();
  },
  // ---- physically-flavoured engine: one pressure pulse per cylinder firing (the real firing rate, so pitch, burble and
  // roughness all come out of it), each with a little per-cylinder variation and combustion noise, rung through exhaust-body,
  // pipe and intake resonators. Overrun pops on lift-off. Runs on the audio thread; the oscillator engine above is the fallback.
  buildWorkletEngine() {
    const c = this.ctx; if (!c.audioWorklet || !root.AudioWorkletNode) return;
    const src = `
      const bp = (f, q, sr) => { const w = 2 * Math.PI * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al; return { b0: al / a0, b2: -al / a0, a1: -2 * Math.cos(w) / a0, a2: (1 - al) / a0, x1: 0, x2: 0, y1: 0, y2: 0 }; };
      const run = (r, x) => { const y = r.b0 * x + r.b2 * r.x2 - r.a1 * r.y1 - r.a2 * r.y2; r.x2 = r.x1; r.x1 = x; r.y2 = r.y1; r.y1 = y; return y; };
      class Engine extends AudioWorkletProcessor {
        static get parameterDescriptors() { return [{ name: 'rpm', defaultValue: 900, minValue: 0, maxValue: 12000 }, { name: 'throttle', defaultValue: 0, minValue: 0, maxValue: 1 }]; }
        constructor() { super(); this.ph = 0; this.fi = -1; this.pa = 0; this.pt = 1; this.pT = 0; this.qa = 0; this.qt = 1; this.qT = 0; this.burst = 0; this.bt = 1e9; this.pop = 0; this.seed = 1234567;
          this.cfg({ cyl: 6, rough: 0.1, tone: 1.2, diesel: 0, cross: 0 }); this.port.onmessage = e => { if (e.data.pop) this.pop = Math.max(this.pop, e.data.pop); else this.cfg(e.data); }; }
        rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
        cfg(o) { Object.assign(this, o); const sr = sampleRate, t = this.tone;
          this.v = []; for (let i = 0; i < 16; i++) this.v.push(this.rnd() * 2 - 1);
          // cross-plane V8: uneven firing intervals give the classic burble
          this.off = []; for (let i = 0; i < 16; i++) this.off.push(this.cross ? [0, 0.12, -0.08, 0.1, -0.12, 0.06, 0.09, -0.1][i % 8] : 0);
          this.r1 = bp(55 + 45 * t, 2.2, sr); this.r2 = bp(190 * t, 2.6, sr); this.r3 = bp(820 * t, 1.4, sr); this.r4 = bp(2600 * t, 1.1, sr); }
        process(_, outs, P) {
          const o = outs[0][0], N = o.length, sr = sampleRate, cyl = this.cyl, dz = this.diesel ? 1 : 0;
          for (let i = 0; i < N; i++) {
            const rpm = P.rpm.length > 1 ? P.rpm[i] : P.rpm[0], thr = P.throttle.length > 1 ? P.throttle[i] : P.throttle[0];
            this.ph += rpm / 60 / sr; if (this.ph >= 2) { this.ph -= 2; this.fi -= cyl; }
            const k = Math.floor(this.ph * cyl / 2 - this.off[(this.fi + 1 + cyl) % cyl]);
            // each firing launches a smooth exhaust pressure pulse lasting most of the firing interval: strong energy right at the
            // firing frequency and its harmonics (that IS the engine note); overlapping tails are kept so high rpm stays continuous
            if (k > this.fi) { this.fi = k; const c = ((k % cyl) + cyl) % cyl, period = 120 / (Math.max(rpm, 300) * cyl);
              const a = (0.45 + 0.55 * thr) * (1 + this.v[c] * this.rough) * (0.95 + 0.1 * this.rnd());
              this.qa = this.pa; this.qt = this.pt; this.qT = this.pT; this.pa = a; this.pt = 0; this.pT = Math.max(0.0012, Math.min(period * 0.9, 0.009)) * sr; this.burst = a; this.bt = 0; }
            let d = 0;
            if (this.pt < this.pT) { const x = this.pt / this.pT; d += this.pa * Math.sin(Math.PI * x) * (1 - 0.35 * x); this.pt++; }
            if (this.qt < this.qT) { const x = this.qt / this.qT; d += this.qa * Math.sin(Math.PI * x) * (1 - 0.35 * x); this.qt++; }
            // combustion / mechanical noise riding each pulse (diesels clatter more)
            this.bt++; const nz = (this.rnd() * 2 - 1) * this.burst * Math.exp(-this.bt / (sr * (0.0007 + dz * 0.0015)));
            let e = d + nz * (0.12 + 0.18 * thr + dz * 0.45);
            // overrun pops after a high-rpm lift
            if (this.pop > 0) { this.pop -= 1 / sr; if (this.rnd() < 7 / sr) { this.qa = (0.9 + this.rnd()) * 1.8; this.qt = 0; this.qT = 0.004 * sr; } }
            const y1 = run(this.r1, e), y2 = run(this.r2, e), y3 = run(this.r3, e), y4 = run(this.r4, e);
            let s = d * 0.9 + y1 * 0.9 + y2 * 0.7 + y3 * (0.25 + 0.45 * thr) + y4 * (0.05 + 0.2 * thr) * (0.6 + dz) + nz * 0.08;
            o[i] = Math.tanh(s * 1.4) * 0.7;
          }
          return true;
        }
      }
      registerProcessor('dh-engine', Engine);`;
    const url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
    c.audioWorklet.addModule(url).then(() => {
      const w = this.weng = { node: new AudioWorkletNode(c, 'dh-engine', { numberOfInputs: 0, outputChannelCount: [1] }) };
      w.lp = c.createBiquadFilter(); w.lp.type = 'lowpass'; w.lp.Q.value = 0.7; w.lp.frequency.value = 2000;
      w.hp = c.createBiquadFilter(); w.hp.type = 'highpass'; w.hp.frequency.value = 28;   // keep subsonic rumble out of laptop speakers
      w.out = c.createGain(); w.out.gain.value = 0;
      w.node.connect(w.hp); w.hp.connect(w.lp); w.lp.connect(w.out); w.out.connect(this.sfx);
      // turbo whistle (spool) for the turbo cars
      w.tb = c.createOscillator(); w.tb.type = 'sine'; w.tbF = c.createBiquadFilter(); w.tbF.type = 'bandpass'; w.tbF.Q.value = 8; w.tbG = c.createGain(); w.tbG.gain.value = 0;
      w.tb.connect(w.tbF); w.tbF.connect(w.tbG); w.tbG.connect(this.sfx); w.tb.start();
      w.boost = 0; w.thr = 0; w.id = null; this.eng.out.gain.value = 0;
      return c.audioWorklet.addModule('js/enginephys.worklet.js?v=165').then(() => { this.physOk = true; });
    }).catch(() => {});
  },
  // ---- physically modelled engines (js/enginephys.worklet.js): cylinders, valves and exhaust pipes simulated as waveguides, so the
  // note follows rpm and load the way a real engine does with nothing stretched or looped. Lengths are in samples at 44.1 kHz.
  PHYS_ENGINES: (() => {
    const base = { intakeWaveguideLength: 100, exhaustWaveguideLength: 100, extractorWaveguideLength: 100,
      intakeOpenReflectionFactor: 0.01, intakeClosedReflectionFactor: 0.95, exhaustOpenReflectionFactor: 0.01, exhaustClosedReflectionFactor: 0.95,
      ignitionTime: 0.016, straightPipeWaveguideLength: 128, straightPipeReflectionFactor: 0.01, mufflerElementsLength: [10, 15, 20, 25], action: 0.1,
      outletWaveguideLength: 5, outletReflectionFactor: 0.01, jitter: 0.04, mix: { intake: 0.06, block: 0.9, outlet: 1.1, gain: 0.3 } };
    const e = (o, mix) => Object.assign({}, base, o, { mix: Object.assign({}, base.mix, mix) });
    const crossV8 = { cylinders: 8, banks: 2, bankOrder: [0, 1, 0, 0, 1, 0, 1, 1], jitter: 0.06 };
    return {
      furia: e({ cylinders: 12, banks: 2 }),                                                                     // Lamborghini V12
      velox: e({ cylinders: 8, banks: 2, exhaustWaveguideLength: 90, straightPipeWaveguideLength: 110 }),      // Ferrari flat-plane V8: even, howling
      aero: e({ cylinders: 8, banks: 2, exhaustWaveguideLength: 95, straightPipeWaveguideLength: 120 }, { outlet: 1.0 }),   // McLaren twin-turbo V8
      bulldog: e({ cylinders: 6, banks: 1, exhaustWaveguideLength: 110, straightPipeWaveguideLength: 140 }),   // BMW straight six: smooth
      vireo: e({ cylinders: 6, banks: 2, exhaustWaveguideLength: 105, straightPipeWaveguideLength: 135 }),     // GT-R twin-turbo V6
      rhino: e({ cylinders: 6, banks: 2, exhaustWaveguideLength: 130, straightPipeWaveguideLength: 170, jitter: 0.06 }),   // Raptor V6 truck: deeper
      courier: e({ cylinders: 4, banks: 1, exhaustWaveguideLength: 140, straightPipeWaveguideLength: 180, ignitionTime: 0.03, jitter: 0.08 },
        { block: 1.3, outlet: 0.8, gain: 0.16 }),                                                                            // diesel van: clattery block, soft exhaust
      cruiser: e(Object.assign({ exhaustWaveguideLength: 125, straightPipeWaveguideLength: 160 }, crossV8)),  // police: muscle V8 burble
      interceptor: e(Object.assign({ exhaustWaveguideLength: 115, straightPipeWaveguideLength: 150 }, crossV8))
    };
  })(),
  usePhysFor(spec) {
    const cfg = this.PHYS_ENGINES[spec.id], cur = this.phys;
    if (cur && cur.id === spec.id) return;
    if (cur) { const t = this.ctx.currentTime; cur.out.gain.setTargetAtTime(0, t, 0.05); setTimeout(() => { try { cur.node.disconnect(); } catch (e) {} }, 400); this.phys = null; }
    if (!cfg || !this.physOk) return;
    const c = this.ctx, ph = { id: spec.id };
    ph.node = new AudioWorkletNode(c, 'dh-physeng', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: cfg });
    ph.hp = c.createBiquadFilter(); ph.hp.type = 'highpass'; ph.hp.frequency.value = 35;
    ph.lp = c.createBiquadFilter(); ph.lp.type = 'lowpass'; ph.lp.Q.value = 0.5; ph.lp.frequency.value = 3000;
    ph.out = c.createGain(); ph.out.gain.value = 0;
    ph.node.connect(ph.hp); ph.hp.connect(ph.lp); ph.lp.connect(ph.out); ph.out.connect(this.sfx);
    this.phys = ph;
  },
  // ---- recorded engines (Freesound, see assets/audio/README.md): a few loops per engine family at different revs, each pitched so
  // its engine order matches the car's rpm. A loop only plays inside a natural speed range (about 0.55x-1.8x): the nearest loops
  // take over instead of one recording being stretched 2-3x (that is what made the V12 sound thin and high-pitched).
  // f = the loop's fundamental (Hz) as measured; order = engine pulses per two revolutions the pitch follows (default: cylinders).
  // The V12 follows bank order (6): a real Lamborghini's growl is each 6-cylinder bank, not the full 12-pulse whine.
  SAMPLE_SETS: {
    v8: { spread: 0.9, layers: [['v8_idle', 71], ['v8_mid', 184], ['v8_high', 437]] },
    i6: { layers: [['i6_idle', 69], ['i6_low', 112], ['i6_mid', 166], ['i6_high', 272]] }
  },
  CAR_SAMPLES: {},   // every car now uses a physically modelled engine (PHYS_ENGINES); the recorded sets above are unused, kept so a car can be switched back
  _sets: {},
  loadSampleSet(name) {
    if (this._sets[name]) return this._sets[name];
    const c = this.ctx, S = this.SAMPLE_SETS[name];
    const one = ([file, f]) => fetch('assets/audio/engines/' + (S.dir || 'loops') + '/' + file + '.' + (S.ext || 'mp3')).then(r => r.arrayBuffer()).then(ab => c.decodeAudioData(ab)).then(b => ({ buf: this.makeLoop(b, S.xf), f }));
    return (this._sets[name] = Promise.all(S.layers.map(one)).then(layers => ({ order: S.order, spread: S.spread || 0.62, pair: S.pair, curve: S.curve, rate: S.rate || [0.55, 1.8], layers })).catch(() => null));
  },
  // seamless loop: crossfade the tail back over the head, then normalise loudness so every set sits at the same level
  makeLoop(b, xf = 0.07) {
    const c = this.ctx, src = b.getChannelData(0), X = Math.floor(xf * b.sampleRate), L = src.length - X, out = c.createBuffer(1, L, b.sampleRate), d = out.getChannelData(0);
    for (let i = 0; i < L; i++) d[i] = src[i];
    for (let i = 0; i < X; i++) { const k = i / X; d[i] = src[i] * Math.sin(k * Math.PI / 2) + src[L + i] * Math.cos(k * Math.PI / 2); }
    let e = 0; for (let i = 0; i < L; i++) e += d[i] * d[i]; const g = 0.2 / Math.max(1e-4, Math.sqrt(e / L)); for (let i = 0; i < L; i++) d[i] *= g;
    return out;
  },
  // equal-power crossfade between the two layers (sorted by f) either side of fT; outside the range the end layer plays alone
  pairWeights(L, fT) {
    const ws = L.map(() => 0), n = L.length;
    if (fT <= L[0].f) { ws[0] = 1; return ws; }
    if (fT >= L[n - 1].f) { ws[n - 1] = 1; return ws; }
    let i = 0; while (fT > L[i + 1].f) i++;
    const k = Math.log(fT / L[i].f) / Math.log(L[i + 1].f / L[i].f);
    ws[i] = Math.cos(k * Math.PI / 2); ws[i + 1] = Math.sin(k * Math.PI / 2); return ws;
  },
  useSamplesFor(spec) {
    const name = this.CAR_SAMPLES[spec.id], cur = this.smp;
    if (cur && cur.name === name) return;
    if (cur) { const t = this.ctx.currentTime; cur.out.gain.setTargetAtTime(0, t, 0.05); setTimeout(() => { for (const L of cur.L) try { L.src.stop(); } catch (e) {} }, 400); this.smp = null; }
    if (!name) return;
    const token = this._smpTok = (this._smpTok || 0) + 1;
    this.loadSampleSet(name).then(set => {
      if (!set || token !== this._smpTok) return;
      const c = this.ctx, s = { name, set, L: [] };
      s.lp = c.createBiquadFilter(); s.lp.type = 'lowpass'; s.lp.Q.value = 0.6; s.out = c.createGain(); s.out.gain.value = 0; s.lp.connect(s.out); s.out.connect(this.sfx);
      for (const layer of set.layers) { const src = c.createBufferSource(); src.buffer = layer.buf; src.loop = true; const g = c.createGain(); g.gain.value = 0; src.connect(g); g.connect(s.lp); src.start(c.currentTime, Math.random() * layer.buf.duration * 0.5); s.L.push({ src, g, f: layer.f }); }
      this.smp = s;
    });
  },
  buildLoops() {
    const c = this.ctx, mk = (type, f, q) => { const n = this.noise(), fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 1; const g = c.createGain(); g.gain.value = 0; n.connect(fl); fl.connect(g); g.connect(this.sfx); n.start(); return { n, fl, g }; };
    // tyre squeal: three narrow, inharmonic noise bands (a screech, not a buzz) that flutter and chirp, plus a low rubber scrub
    this.skid = [mk('bandpass', 950, 18), mk('bandpass', 1400, 22), mk('bandpass', 2150, 26)]; this.scrub = mk('bandpass', 420, 0.9); this.skidF = [1, 1, 1];
    this.gravel = mk('lowpass', 700, 0.7); this.wind = mk('lowpass', 500, 0.5);
    this.rainL = mk('highpass', 2500, 0.5); this.nitroL = mk('bandpass', 900, 1.2); this.roll = mk('lowpass', 220, 0.6);
    // siren
    const s = this.siren = {};
    s.o = c.createOscillator(); s.o.type = 'sawtooth'; s.lf = c.createBiquadFilter(); s.lf.type = 'lowpass'; s.lf.frequency.value = 2200;
    s.g = c.createGain(); s.g.gain.value = 0; s.pan = c.createStereoPanner ? c.createStereoPanner() : null;
    s.o.connect(s.lf); s.lf.connect(s.g); if (s.pan) { s.g.connect(s.pan); s.pan.connect(this.sfx); } else s.g.connect(this.sfx);
    s.o.start(); s.t = 0;
  },
  // per-frame update. st: {rpm, throttle, speed, maxSpeed, slipF, slipR, surf, wheelSpin, nitro, rain, sirenVol, sirenPan, wanted, spec}
  update(dt, st) {
    if (!this.ready) return; const t = this.ctx.currentTime, e = this.eng;
    const sd = st.spec.sound, fire = st.rpm / 60 * sd.cyl * 0.5 * 2;
    const f = Math.max(18, fire);
    const fb = f; e.o1.frequency.setTargetAtTime(fb, t, 0.04); e.o2.frequency.setTargetAtTime(fb * 2, t, 0.04); e.o3.frequency.setTargetAtTime(fb * 0.5, t, 0.04);
    // gear changes: a brief throttle cut going up, a blip going down
    if (st.shiftN != null && st.shiftN !== this._shiftN) {
      if (this._shiftN != null) {
        if (st.shiftDir > 0) { this.cutT = t + 0.09; this.burst('lowpass', 220, 0.07, 0.05); }
        else this.blipT = t + 0.13;
      }
      this._shiftN = st.shiftN;
    }
    const th = t < (this.cutT || 0) ? 0.03 : t < (this.blipT || 0) ? 1 : st.throttle, rf = st.rpm / st.spec.maxRpm;
    e.lp.frequency.setTargetAtTime(260 + th * 1100 + rf * 1500 * sd.tone, t, 0.05);
    e.lfo.frequency.setTargetAtTime(Math.max(6, fire * 0.25), t, 0.05); e.lfoG.gain.setTargetAtTime(sd.rough * 0.025, t, 0.1);
    this.verbSend.gain.setTargetAtTime((st.enclosed || 0) * 0.45, t, 0.4);
    const engOn = (st.engineOn === false ? 0 : 1) * (st.engineVol == null ? 1 : st.engineVol), w = this.weng;
    if (w) {
      if (w.id !== st.spec.id) { w.id = st.spec.id; w.node.port.postMessage({ cyl: sd.cyl, rough: sd.rough, tone: sd.tone, diesel: sd.diesel || 0, cross: sd.cross || 0 }); this.useSamplesFor(st.spec); this.usePhysFor(st.spec); }
      w.node.parameters.get('rpm').setTargetAtTime(Math.max(300, st.rpm), t, 0.03); w.node.parameters.get('throttle').setTargetAtTime(th, t, 0.04);
      w.lp.frequency.setTargetAtTime(500 + th * 2600 + rf * 2400 * sd.tone, t, 0.06);   // exhaust opens up under load
      // recorded layers on top when this car has a set; the synth then just adds pulse detail and the overrun pops underneath
      const smp = this.smp;
      if (smp) {
        const cv = smp.set.curve, fT = cv ? cv[0] * Math.pow(clamp(st.rpm / st.spec.maxRpm, 0.05, 1.05), cv[1]) : Math.max(15, st.rpm) * (smp.set.order || sd.cyl) / 120;
        // each loop's weight falls off with how far it would have to be sped up / slowed down (log scale); power-normalised
        const ws = smp.set.pair ? this.pairWeights(smp.L, fT) : smp.L.map(L => { const oct = Math.abs(Math.log2(fT / L.f)); return Math.max(0, 1 - oct / smp.set.spread); });
        if (!ws.some(x => x > 0)) { let bi = 0, bd = 1e9; smp.L.forEach((L, i) => { const d = Math.abs(Math.log2(fT / L.f)); if (d < bd) { bd = d; bi = i; } }); ws[bi] = 1; }
        const norm = Math.sqrt(ws.reduce((a, x) => a + x * x, 0)) || 1;
        smp.L.forEach((L, i) => { L.src.playbackRate.setTargetAtTime(clamp(fT / L.f, smp.set.rate[0], smp.set.rate[1]), t, 0.03); L.g.gain.setTargetAtTime(ws[i] / norm, t, 0.05); });
        smp.lp.frequency.setTargetAtTime(Math.min(8500, (900 + th * 5200 + rf * 2400) * (0.8 + 0.2 * sd.tone)), t, 0.06);   // off-throttle muffled, on-throttle opens up
        smp.out.gain.setTargetAtTime((0.22 + th * 0.16 + rf * 0.05) * engOn, t, 0.05);
      }
      if (this.physOk && !this.phys && this.PHYS_ENGINES[st.spec.id]) this.usePhysFor(st.spec);   // worklet module may finish loading after the first frame
      const ph = this.phys;
      if (ph) {
        ph.node.parameters.get('rpm').setTargetAtTime(Math.max(300, st.rpm), t, 0.03); ph.node.parameters.get('throttle').setTargetAtTime(th, t, 0.04);
        ph.lp.frequency.setTargetAtTime(1000 + th * 1700 + rf * 1700, t, 0.08);   // muffled off-throttle, opens up under load
        ph.out.gain.setTargetAtTime((0.25 + th * 0.1) * (1 + rf * 0.3) * engOn, t, 0.08);
      }
      w.out.gain.setTargetAtTime((0.17 + th * 0.1 + rf * 0.07) * engOn * (ph ? 0 : smp ? 0.15 : 1), t, 0.05);   // under recordings: pops and pulse texture only (none under the steady-rpm loops)
      // lifting off hard at high revs: crackle and pop on the overrun
      const realLift = t >= (this.cutT || 0) + 0.05;   // the upshift's own throttle cut isn't a lift (it was setting off crackles on every gear change)
      if (realLift && w.thr > 0.6 && th < 0.15 && rf > 0.5) (ph ? ph.node : w.node).port.postMessage({ pop: 0.5 + rf * 0.5 });
      // turbo: spool whistle rises with boost; dump valve hiss on a big lift
      const tb = sd.turbo || 0; w.boost += (th * rf - w.boost) * Math.min(1, dt * (th > w.boost ? 2.2 : 6));
      w.tb.frequency.setTargetAtTime(1800 + rf * 4200, t, 0.05); w.tbF.frequency.setTargetAtTime(1800 + rf * 4200, t, 0.05);
      w.tbG.gain.setTargetAtTime(tb * w.boost * w.boost * 0.018 * engOn, t, 0.05);
      if (tb && realLift && w.thr > 0.55 && th < 0.1 && w.boost > 0.35) this.burst('bandpass', 2600, 0.45, 0.09 * tb * engOn, 0.9);
      w.thr = th; e.out.gain.setTargetAtTime(0, t, 0.05);
    } else e.out.gain.setTargetAtTime((0.07 + th * 0.09 + rf * 0.03) * engOn, t, 0.04);
    // tires
    const asph = st.surf === 'asphalt' || st.surf === 'concrete';
    const slip = clamp(Math.max(st.slipF, st.slipR) * 0.9 + st.wheelSpin * 0.5, 0, 1.4) * clamp(st.speed / 4, 0, 1);
    const sk = asph ? clamp((slip - 0.18) / 0.8, 0, 1) : 0, base = 820 + st.speed * 5 + slip * 160;
    this.skid.forEach((b, i) => {
      this.skidF[i] = clamp(this.skidF[i] + (Math.random() - 0.5) * 0.5, 0.25, 1.3);   // random flutter: the rubber grabs and lets go
      b.g.gain.setTargetAtTime(sk * sk * [0.34, 0.21, 0.1][i] * this.skidF[i], t, 0.025);
      b.fl.frequency.setTargetAtTime(base * [1, 1.47, 2.31][i] * (0.97 + 0.06 * Math.random()), t, 0.04);
    });
    this.scrub.g.gain.setTargetAtTime(sk * 0.07, t, 0.05); this.scrub.fl.frequency.setTargetAtTime(300 + st.speed * 3, t, 0.1);
    this.gravel.g.gain.setTargetAtTime(!asph ? clamp(st.speed / 25, 0, 1) * 0.06 * (0.45 + slip) : 0, t, 0.06);
    this.roll.g.gain.setTargetAtTime(clamp(st.speed / 40, 0, 1) * 0.05 * (st.airborne ? 0 : 1), t, 0.1);
    this.wind.g.gain.setTargetAtTime(Math.pow(clamp(st.speed / st.maxSpeed, 0, 1.3), 1.6) * 0.12, t, 0.1);
    this.wind.fl.frequency.setTargetAtTime(300 + st.speed * 14, t, 0.1);
    this.nitroL.g.gain.setTargetAtTime(st.nitro ? 0.09 : 0, t, 0.05); this.nitroL.fl.frequency.setTargetAtTime(700 + st.speed * 8, t, 0.1);
    this.rainL.g.gain.setTargetAtTime(st.rain * 0.07, t, 0.3);
    // siren
    const s = this.siren; s.t += dt;
    if (st.sirenVol > 0.01) {
      const mode = st.wanted >= 4 ? 1 : 0, lfo = mode ? (Math.sin(s.t * 9) > 0 ? 1 : 0) : (0.5 + 0.5 * Math.sin(s.t * 3.2));
      s.o.frequency.setTargetAtTime(mode ? 760 + lfo * 520 : 640 + lfo * 640, t, 0.02);
    }
    s.g.gain.setTargetAtTime(st.sirenVol * 0.045, t, 0.1); if (s.pan) s.pan.pan.setTargetAtTime(clamp(st.sirenPan || 0, -1, 1), t, 0.1);
  },
  now() { return this.ctx ? this.ctx.currentTime : 0; },
  burst(type, freq, dur, vol, q, pan) {
    if (!this.ready) return; const c = this.ctx, t = c.currentTime, n = this.noise(), f = c.createBiquadFilter(), g = c.createGain();
    f.type = type; f.frequency.value = freq; f.Q.value = q || 1; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f); f.connect(g); let out = g; if (pan != null && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); out = p; } out.connect(this.sfx); n.start(t); n.stop(t + dur + 0.05);
  },
  tone(type, f0, f1, dur, vol, delay, pan) {
    if (!this.ready) return; const c = this.ctx, t = c.currentTime + (delay || 0), o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g);
    if (pan != null && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); g.connect(p); p.connect(this.sfx); } else g.connect(this.sfx);
    o.start(t); o.stop(t + dur + 0.05);
  },
  impact(power, pan) { // power 0..1
    const p = clamp(power, 0, 1); this.burst('lowpass', 500 + p * 1500, 0.25 + p * 0.35, 0.25 + p * 0.55, 0.8, pan); this.tone('sine', 120 - p * 50, 40, 0.3 + p * 0.2, 0.3 + p * 0.5, 0, pan);
    if (p > 0.5) { this.burst('highpass', 3000, 0.4, 0.15 * p, 1, pan); }
  },
  scrape(pan) { this.burst('bandpass', 2800, 0.12, 0.08, 3, pan); },
  glass() { this.burst('highpass', 4500, 0.35, 0.25, 1); },
  coin() { this.tone('square', 880, null, 0.08, 0.1); this.tone('square', 1318, null, 0.18, 0.1, 0.07); },
  good() { this.tone('triangle', 523, null, 0.12, 0.18); this.tone('triangle', 659, null, 0.12, 0.18, 0.1); this.tone('triangle', 784, null, 0.25, 0.18, 0.2); },
  bad() { this.tone('sawtooth', 220, 110, 0.4, 0.18); },
  click() { this.tone('square', 600, 300, 0.05, 0.06); },
  horn(pan) { this.tone('square', 392, null, 0.3, 0.08, 0, pan); this.tone('square', 494, null, 0.3, 0.06, 0, pan); },
  whoosh() { this.burst('bandpass', 1200, 0.5, 0.2, 0.7); },
  // a car going past: a quick Doppler-ish noise sweep, louder the closer and faster it passes
  passBy(vol, pan, speed) {
    if (!this.ready) return; const c = this.ctx, t = c.currentTime, n = this.noise(), f = c.createBiquadFilter(), g = c.createGain(), d = 0.55;
    f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(500 + speed * 22, t); f.frequency.exponentialRampToValueAtTime(220 + speed * 6, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.12); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    n.connect(f); f.connect(g); let out = g; if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.setValueAtTime(clamp(pan, -1, 1), t); p.pan.linearRampToValueAtTime(clamp(-pan, -1, 1), t + d); g.connect(p); out = p; }
    out.connect(this.sfx); n.start(t); n.stop(t + d + 0.05);
  },
  thunder() { this.burst('lowpass', 180, 2.2, 0.5, 0.5); },
  land(p) { this.tone('sine', 90, 35, 0.3, 0.35 * clamp(p, 0.2, 1)); this.burst('lowpass', 400, 0.2, 0.2 * clamp(p, 0.2, 1)); },
  shift() { this.burst('bandpass', 1500, 0.06, 0.05, 2); },
  // radio: each station is a little generative arrangement; station 0 = off
  STATIONS: [
    { name: 'RADIO OFF' },
    // real tracks shipped with the game: CC0 music from OpenGameArt (credits in assets/audio/README.md), played by js/spotify.js
    { name: 'LO-FI NIGHTS', tag: 'stream', stream: [
      ['pacific_ocean', 'Pacific Ocean', 'josepharaoh99'], ['slime_and_the_mud', 'Slime & the Mud', 'iamoneabe'], ['chill_lofi', 'Chill Lofi Inspired', 'omfgdude'],
      ['funky_lofi_jam', 'Funky Hip Hop Lofi Jam', 'omfgdude'], ['piano_hip_hop', 'Piano Hip Hop Tune', 'rami99'], ['mystery_go_brrrr', 'Mystery Go Brrrr', 'fupi']
    ].map(([f, title, by]) => ({ file: 'assets/audio/music/' + f + '.mp3', title, by })) },
    { name: 'NEON NIGHTS FM', tag: 'synthwave', bpm: 104, prog: [57, 53, 48, 55], minor: [1, 1, 0, 0], bass: 'sawtooth', lead: 'square', arp: [0, 7, 12, 16, 12, 7, 15, 12], kick: [0, 8], snare: [4, 12], hat: 2, pad: 0.045 },
    { name: 'DRIFT HOUSE 128', tag: 'house', bpm: 126, prog: [50, 50, 46, 48], minor: [1, 1, 0, 0], bass: 'square', lead: 'sawtooth', arp: [0, 12, 7, 12, 3, 12, 7, 15], kick: [0, 4, 8, 12], snare: [4, 12], hat: 1, offHat: true, pad: 0.03 },
    { name: 'COAST CHILL', tag: 'lo-fi', bpm: 82, prog: [52, 57, 50, 55], minor: [1, 1, 0, 0], bass: 'sine', lead: 'triangle', arp: [0, 7, 3, 10, 7, 12, 3, 7], kick: [0, 10], snare: [4, 12], hat: 2, pad: 0.06, soft: true },
    { name: 'RED LINE RADIO', tag: 'darksynth', bpm: 140, prog: [45, 45, 41, 43], minor: [1, 1, 1, 1], bass: 'sawtooth', lead: 'sawtooth', arp: [0, 0, 12, 0, 3, 0, 15, 7], kick: [0, 3, 6, 8, 11, 14], snare: [4, 12], hat: 1, pad: 0.035 }
  ],
  station: 1,
  setStation(i) {
    this.station = ((i % this.STATIONS.length) + this.STATIONS.length) % this.STATIONS.length; const S = this.STATIONS[this.station];
    this.music = this.station !== 0 && !S.stream; this._bar0 = null;   // a streaming station replaces the synth music
    if (DH.radioStream) { if (S.stream) { DH.radioStream.setVolume(this.musicVol); DH.radioStream.setMuted(this.muted); DH.radioStream.play(S.stream); } else DH.radioStream.stop(); }
    return S;
  },
  startMusic() {
    const c = this.ctx; let next = c.currentTime + 0.2, n = 0;
    const m2f = m => 440 * Math.pow(2, (m - 69) / 12);
    const play = (type, f, t, dur, vol, cut) => {
      const o = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter(); o.type = type; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = cut;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(fl); fl.connect(g); g.connect(this.musicBus); o.start(t); o.stop(t + dur + 0.05);
    };
    const tick = () => {
      if (!this.ctx) return;
      const S = this.STATIONS[this.station] || this.STATIONS[0];
      while (next < c.currentTime + 0.4) {
        const step = 60 / (S.bpm || 104) / 4;
        if (this.music && S.prog) {
          const bar = Math.floor(n / 16) % 4, s = n % 16, root = S.prog[bar] - 12, minor = S.minor[bar], soft = S.soft ? 0.6 : 1;
          if (s % 2 === 0) play(S.bass, m2f(root + (s % 8 === 6 ? 12 : 0)), next, step * 1.8, 0.33 * soft, S.soft ? 300 : 420);
          const iv = S.arp[s % 8], adj = minor ? iv : iv === 3 ? 4 : iv === 15 ? 16 : iv === 10 ? 11 : iv;
          if (!S.soft || s % 2 === 0) play(S.lead, m2f(root + 24 + adj + (s % 8 > 3 && !S.soft ? 12 : 0)), next, step * (S.soft ? 1.8 : 0.9), (S.soft ? 0.09 : 0.065), S.soft ? 1400 : 2400);
          if (s === 0) for (const p of (minor ? [0, 7, 12, 15] : [0, 7, 12, 16])) play('sawtooth', m2f(root + 12 + p), next, step * 15, S.pad, S.soft ? 600 : 900);
          if (S.kick.includes(s)) this.burstAt('lowpass', 150, 0.18, 0.5 * soft, next);
          if (S.snare.includes(s)) this.burstAt('highpass', S.soft ? 3000 : 6500, S.soft ? 0.12 : 0.07, 0.12 * soft, next);
          if (s % S.hat === (S.offHat ? 0 : S.hat - 1) && (!S.offHat || s % 4 === 2)) this.burstAt('highpass', 8500, 0.03, 0.05 * soft, next);
        }
        next += step; n++;
      }
    };
    this._mt = setInterval(tick, 100);
  },
  burstAt(type, freq, dur, vol, t) {
    const c = this.ctx, n = this.noise(), f = c.createBiquadFilter(), g = c.createGain(); f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); n.connect(f); f.connect(g); g.connect(this.musicBus); n.start(t); n.stop(t + dur + 0.05);
  }
};
})(window);
