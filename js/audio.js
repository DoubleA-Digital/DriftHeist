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
    this.musicBus = c.createGain(); this.musicBus.gain.value = this.musicVol * 0.35; this.musicBus.connect(this.comp);
    // noise buffer
    const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0);
    let b0 = 0, mx = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.985 * b0 + 0.015 * w; d[i] = w * 0.45 + b0 * 4; mx = Math.max(mx, Math.abs(d[i])); } for (let i = 0; i < d.length; i++) d[i] = d[i] / mx * 0.7;
    this.noiseBuf = nb;
    this.buildEngine(); this.buildLoops(); this.startMusic(); this.ready = true;
  },
  noise() { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.loopStart = Math.random(); return s; },
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.setTargetAtTime(m ? 0 : this.vol * 0.8, this.ctx.currentTime, 0.05); },
  setVol(v) { this.vol = v; if (this.master && !this.muted) this.master.gain.setTargetAtTime(v * 0.8, this.ctx.currentTime, 0.05); },
  setMusicVol(v) { this.musicVol = v; if (this.musicBus) this.musicBus.gain.setTargetAtTime(v * 0.35, this.ctx.currentTime, 0.05); },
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
  },
  buildLoops() {
    const c = this.ctx, mk = (type, f, q) => { const n = this.noise(), fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 1; const g = c.createGain(); g.gain.value = 0; n.connect(fl); fl.connect(g); g.connect(this.sfx); n.start(); return { n, fl, g }; };
    this.squeal = mk('bandpass', 1800, 6); this.gravel = mk('lowpass', 700, 0.7); this.wind = mk('lowpass', 500, 0.5);
    this.rainL = mk('highpass', 2500, 0.5); this.nitroL = mk('bandpass', 900, 1.2); this.roll = mk('lowpass', 220, 0.6);
    this.sq2 = c.createOscillator(); this.sq2.type = 'sawtooth'; this.sq2G = c.createGain(); this.sq2G.gain.value = 0; this.sq2.connect(this.sq2G); this.sq2G.connect(this.squeal.fl); this.sq2.start();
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
    const th = st.throttle, rf = st.rpm / st.spec.maxRpm;
    e.lp.frequency.setTargetAtTime(260 + th * 1100 + rf * 1500 * sd.tone, t, 0.05);
    e.lfo.frequency.setTargetAtTime(Math.max(6, fire * 0.25), t, 0.05); e.lfoG.gain.setTargetAtTime(sd.rough * 0.025, t, 0.1);
    e.out.gain.setTargetAtTime((0.07 + th * 0.09 + rf * 0.03) * (st.engineOn === false ? 0 : 1) * (st.engineVol == null ? 1 : st.engineVol), t, 0.04);
    // tires
    const asph = st.surf === 'asphalt' || st.surf === 'concrete';
    const slip = clamp(Math.max(st.slipF, st.slipR) * 0.9 + st.wheelSpin * 0.5, 0, 1.4) * clamp(st.speed / 4, 0, 1);
    this.squeal.g.gain.setTargetAtTime(asph ? clamp(slip - 0.15, 0, 1) * 0.09 : 0, t, 0.04);
    this.squeal.fl.frequency.setTargetAtTime(1500 + st.speed * 12 + slip * 500, t, 0.05);
    this.sq2.frequency.setTargetAtTime(700 + st.speed * 9 + slip * 250, t, 0.05); this.sq2G.gain.setTargetAtTime(asph ? clamp(slip - 0.25, 0, 1) * 0.35 : 0, t, 0.05);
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
  thunder() { this.burst('lowpass', 180, 2.2, 0.5, 0.5); },
  land(p) { this.tone('sine', 90, 35, 0.3, 0.35 * clamp(p, 0.2, 1)); this.burst('lowpass', 400, 0.2, 0.2 * clamp(p, 0.2, 1)); },
  shift() { this.burst('bandpass', 1500, 0.06, 0.05, 2); },
  // radio: each station is a little generative arrangement; station 0 = off
  STATIONS: [
    { name: 'RADIO OFF' },
    { name: 'NEON NIGHTS FM', tag: 'synthwave', bpm: 104, prog: [57, 53, 48, 55], minor: [1, 1, 0, 0], bass: 'sawtooth', lead: 'square', arp: [0, 7, 12, 16, 12, 7, 15, 12], kick: [0, 8], snare: [4, 12], hat: 2, pad: 0.045 },
    { name: 'DRIFT HOUSE 128', tag: 'house', bpm: 126, prog: [50, 50, 46, 48], minor: [1, 1, 0, 0], bass: 'square', lead: 'sawtooth', arp: [0, 12, 7, 12, 3, 12, 7, 15], kick: [0, 4, 8, 12], snare: [4, 12], hat: 1, offHat: true, pad: 0.03 },
    { name: 'COAST CHILL', tag: 'lo-fi', bpm: 82, prog: [52, 57, 50, 55], minor: [1, 1, 0, 0], bass: 'sine', lead: 'triangle', arp: [0, 7, 3, 10, 7, 12, 3, 7], kick: [0, 10], snare: [4, 12], hat: 2, pad: 0.06, soft: true },
    { name: 'RED LINE RADIO', tag: 'darksynth', bpm: 140, prog: [45, 45, 41, 43], minor: [1, 1, 1, 1], bass: 'sawtooth', lead: 'sawtooth', arp: [0, 0, 12, 0, 3, 0, 15, 7], kick: [0, 3, 6, 8, 11, 14], snare: [4, 12], hat: 1, pad: 0.035 }
  ],
  station: 1,
  setStation(i) { this.station = ((i % this.STATIONS.length) + this.STATIONS.length) % this.STATIONS.length; this.music = this.station !== 0; this._bar0 = null; return this.STATIONS[this.station]; },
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
