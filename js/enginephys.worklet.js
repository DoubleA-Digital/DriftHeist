/*
 * Drift Heist - physically modelled engine (AudioWorklet 'dh-physeng').
 * Adapted from "engine-sound-generator" by Antonio-R1, https://github.com/Antonio-R1/engine-sound-generator
 * Copyright (c) 2021-2022 Antonio-R1, MIT License (full text in assets/audio/README.md).
 * Based on Baldan et al., "Physically informed car engine sound synthesis for virtual and augmented environments".
 * Changes: one mixed mono output (intake / engine block / outlet levels set by message), waveguide lengths scaled to the
 * context's sample rate, throttle drives combustion strength and intake noise, soft clip and DC blocking on the output,
 * and 'banks': each bank of cylinders gets its own straight pipe, muffler and outlet, like a real V engine's two exhausts
 * (feeding 12 cylinders back through one pipe makes the model blow up).
 */
const SR_SCALE = sampleRate / 44100;
const len = n => Math.max(1, Math.round(n * SR_SCALE));

class LowpassFilter {
  constructor(frequency) { const w = 2 * Math.PI * frequency / sampleRate; this.alpha = w / (w + 1); this.last = 0; }
  run(v) { this.last += this.alpha * (v - this.last); return this.last; }
}

class DelayLine {
  constructor(length) { this.data = new Float32Array(length); this.index = 0; }
  updateLeft(v) { this.data[this.index] = v; if (++this.index >= this.data.length) this.index = 0; }
  updateRight(v) { this.data[this.index] = v; if (--this.index < 0) this.index = this.data.length - 1; }
  get() { return this.data[this.index]; }
}

class Waveguide {
  constructor(length, reflectionLeft, reflectionRight) {
    this.upper = new DelayLine(length); this.lower = new DelayLine(length);
    this.reflectionFactorLeft = reflectionLeft; this.reflectionFactorRight = reflectionRight;
    this.outputLeft = 0; this.outputRight = 0;
  }
  add(valueLeft, valueRight) {
    const l = this.lower.get(), u = this.upper.get();
    this.outputLeft = l * (1 - this.reflectionFactorLeft); this.outputRight = u * (1 - this.reflectionFactorRight);
    this.upper.updateRight(valueLeft + l * this.reflectionFactorLeft);
    this.lower.updateLeft(valueRight + u * this.reflectionFactorRight);
  }
}

class Cylinder {
  constructor(p) {
    this.cylinderWaveguide = new Waveguide(len(10), 0.75, 0.75);
    this.intakeWaveguide = new Waveguide(len(p.intakeWaveguideLength), 0.01, p.intakeOpenReflectionFactor);
    this.exhaustWaveguide = new Waveguide(len(p.exhaustWaveguideLength), p.exhaustClosedReflectionFactor, 0.01);
    this.extractorWaveguide = new Waveguide(len(p.extractorWaveguideLength), 0.01, 0.01);
    this.p = p;
  }
  update(intakeNoise, straightPipeOutputLeft, x, combustion) {
    const p = this.p;
    // valve timing over one 4-stroke cycle (x = 0..1): intake opens first quarter, exhaust last quarter
    const exhaustValve = (0.75 < x && x < 1) ? -Math.sin(4 * Math.PI * x) : 0;
    const intakeValve = (0 < x && x < 0.25) ? Math.sin(4 * Math.PI * x) : 0;
    const piston = Math.cos(4 * Math.PI * x);
    const ignition = (0 < x && x < 0.5 * p.ignitionTime) ? Math.sin(2 * Math.PI * (x / p.ignitionTime)) : 0;
    const intakeR = p.intakeOpenReflectionFactor * intakeValve + p.intakeClosedReflectionFactor * (1 - intakeValve);
    const exhaustR = p.exhaustOpenReflectionFactor * exhaustValve + p.exhaustClosedReflectionFactor * (1 - exhaustValve);
    this.intakeWaveguide.reflectionFactorRight = intakeR; this.cylinderWaveguide.reflectionFactorLeft = intakeR;
    this.exhaustWaveguide.reflectionFactorLeft = exhaustR; this.cylinderWaveguide.reflectionFactorRight = exhaustR;

    const amp = piston * 1.5 + ignition * 5 * combustion;
    const extractorOutputLeft = this.extractorWaveguide.outputLeft;
    const cylinderOutputLeft = this.cylinderWaveguide.outputLeft, cylinderOutputRight = this.cylinderWaveguide.outputRight;
    const intakeOutputRight = this.intakeWaveguide.outputRight;
    this.extractorWaveguide.add(this.exhaustWaveguide.outputRight, straightPipeOutputLeft);
    this.exhaustWaveguide.add(cylinderOutputRight, extractorOutputLeft);
    this.cylinderWaveguide.add(amp + intakeOutputRight * (1 - intakeR), extractorOutputLeft * (1 - exhaustR));
    this.intakeWaveguide.add(intakeNoise * intakeValve, cylinderOutputLeft * (1 - intakeR));
  }
}

class Muffler {
  constructor(lengths, action) { this.elements = lengths.map(l => new Waveguide(len(l), 0, action)); this.inv = 1 / lengths.length; this.outputLeft = 0; this.outputRight = 0; }
  update(input, outlet) {
    input *= this.inv; outlet *= this.inv; this.outputLeft = 0; this.outputRight = 0;
    for (const e of this.elements) { this.outputLeft += e.outputLeft; this.outputRight += e.outputRight; e.add(input, outlet); }
  }
}

class PhysEngine extends AudioWorkletProcessor {
  static get parameterDescriptors() { return [{ name: 'rpm', defaultValue: 900, minValue: 0, maxValue: 14000 }, { name: 'throttle', defaultValue: 0, minValue: 0, maxValue: 1 }]; }
  constructor(options) {
    super();
    this.rev = 0; this.intakeLP = new LowpassFilter(11000); this.crankLP = new LowpassFilter(75); this.blockLP = new LowpassFilter(125);
    this.dcX = 0; this.dcY = 0; this.jitter = 0.04; this.pop = 0; this.popE = 0; this.mix = { intake: 1, block: 1, outlet: 1, gain: 0.1 };
    this.port.onmessage = e => this.configure(e.data);
    if (options && options.processorOptions && options.processorOptions.cylinders) this.configure(options.processorOptions);
  }
  configure(p) {
    if (p.pop) { this.pop = Math.max(this.pop, p.pop); return; }   // overrun: crackle for a moment after a high-rpm lift
    if (p.mix) Object.assign(this.mix, p.mix);
    if (p.jitter != null) this.jitter = p.jitter;
    if (!p.cylinders) return;
    const nb = p.banks || 1;
    this.cylinders = []; this.cylInv = 1 / p.cylinders;
    // banks fire alternately unless bankOrder gives the bank for each firing slot (a cross-plane V8 goes L R L L R L R R: the burble)
    for (let i = 0; i < p.cylinders; i++) { const c = new Cylinder(p); c.bank = p.bankOrder ? p.bankOrder[i % p.bankOrder.length] : i % nb; this.cylinders.push(c); }
    this.banks = [];
    for (let b = 0; b < nb; b++) this.banks.push({
      pipe: new Waveguide(len(p.straightPipeWaveguideLength + b * 7), p.straightPipeReflectionFactor, p.straightPipeReflectionFactor),   // slightly unequal pipe lengths
      muffler: new Muffler(p.mufflerElementsLength, p.action),
      outlet: new Waveguide(len(p.outletWaveguideLength), p.outletReflectionFactor, p.outletReflectionFactor), pipeIn: 0
    });
  }
  process(_, outs, P) {
    const o = outs[0][0], N = o.length, m = this.mix, C = this.cylinders;
    if (!C) { o.fill(0); return true; }
    for (let i = 0; i < N; i++) {
      const rpm = P.rpm.length > 1 ? P.rpm[i] : P.rpm[0], thr = P.throttle.length > 1 ? P.throttle[i] : P.throttle[0];
      const combustion = 0.35 + 0.65 * thr;
      const intakeNoise = rpm < 25 ? 0 : this.intakeLP.run(2 * Math.random() - 1) * (0.4 + 0.6 * thr);
      // small zero-mean crank jitter so cylinders fire evenly (the original's 0..0.25 offset scrambled a 12-cylinder firing order)
      const crank = this.crankLP.run((Math.random() - 0.5) * this.jitter);
      const B = this.banks;
      // unburnt fuel igniting in the exhaust: random sharp pressure kicks into the pipes, shaped by the same pipes and muffler
      if (this.pop > 0) { this.pop -= 1 / sampleRate; if (Math.random() < 14 / sampleRate) this.popE = (0.5 + Math.random()) * 6; }
      if (this.popE > 0.01) { const k = this.popE * (Math.random() * 2 - 1); for (const bk of B) bk.pipeIn += k; this.popE *= 0.9935; }
      let block = 0, intake = 0, outletSound = 0;
      for (let k = 0; k < C.length; k++) {
        const c = C[k], bk = B[c.bank];
        c.update(intakeNoise, bk.pipe.outputLeft, (this.rev + k * (this.cylInv + crank)) % 1, combustion);
        block += c.cylinderWaveguide.outputLeft; intake += c.intakeWaveguide.outputLeft; bk.pipeIn += c.extractorWaveguide.outputRight;
      }
      this.rev += rpm / 120 / sampleRate; if (this.rev > 1) this.rev -= 1;
      for (const bk of B) {
        bk.pipe.add(bk.pipeIn, bk.muffler.outputLeft); bk.pipeIn = 0;
        bk.outlet.add(bk.muffler.outputRight, 0);
        outletSound += bk.outlet.outputRight;
        bk.muffler.update(bk.pipe.outputRight, bk.outlet.outputLeft);
      }
      let s = (intake * m.intake + this.blockLP.run(block) * m.block + outletSound * m.outlet) * m.gain;
      // DC blocker, then soft clip
      const y = s - this.dcX + 0.995 * this.dcY; this.dcX = s; this.dcY = y;
      o[i] = Math.tanh(y);
    }
    return true;
  }
}

registerProcessor('dh-physeng', PhysEngine);
