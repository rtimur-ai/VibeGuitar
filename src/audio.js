// Physical-ish plucked nylon string synthesizer.
// Karplus-Strong core + body resonance + synthetic room impulse response.

export class GuitarAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.dry = null;
    this.wet = null;
    this.sampleRate = 44100;
    this.buffers = new Map();
    this.enabled = true;
  }

  async ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.sampleRate = this.ctx.sampleRate;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.85;

      // gentle bus compression via waveshaper for warmth
      const shaper = this.ctx.createWaveShaper();
      const n = 2048;
      const curve = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = (i / (n - 1)) * 2 - 1;
        curve[i] = Math.tanh(x * 1.25) / Math.tanh(1.25);
      }
      shaper.curve = curve;
      shaper.oversample = '2x';

      this.dry = this.ctx.createGain();
      this.dry.gain.value = 0.8;

      // simple algorithmic reverb using convolver with generated IR
      const convolver = this.ctx.createConvolver();
      convolver.buffer = this.makeImpulse(2.6, 2.4);
      this.wet = this.ctx.createGain();
      this.wet.gain.value = 0.24;

      // tone shaping: tame highs a touch
      const shelf = this.ctx.createBiquadFilter();
      shelf.type = 'highshelf';
      shelf.frequency.value = 5200;
      shelf.gain.value = -4.5;

      const highpass = this.ctx.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 55;
      highpass.Q.value = 0.6;

      this.dry.connect(highpass);
      highpass.connect(shelf);
      shelf.connect(shaper);
      shaper.connect(this.master);

      this.dry.connect(convolver);
      convolver.connect(this.wet);
      this.wet.connect(this.master);
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();
  }

  makeImpulse(seconds, decay) {
    const sr = this.sampleRate;
    const len = Math.floor(sr * seconds);
    const buf = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, decay);
        const white = Math.random() * 2 - 1;
        // gently low-passed noise decays faster in highs
        last = last * 0.55 + white * 0.45;
        data[i] = last * env * (i < sr * 0.012 ? i / (sr * 0.012) : 1);
      }
    }
    return buf;
  }

  // Karplus-Strong synthesis for one plucked string
  renderString(freq, { brightness = 0.5, pluckPos = 0.23, duration = 3.4, damping = 0.997, gain = 0.9, body = 1 } = {}) {
    const sr = this.sampleRate;
    // Total loop delay must equal sr/freq. The one-pole loop filter adds a phase
    // delay of ~0.66 samples, so the integer delay N and the linear-interpolation
    // fraction frac (always in [0.02, 0.98]) are chosen around that. A negative
    // fraction would extrapolate samples: loop gain > 1, and the string diverges
    // into a high-pitched whistle (that is what happened on the 247 Hz B string).
    const exactPeriod = sr / freq;
    const LOOP_PHASE = 0.655;
    const N = Math.max(2, Math.ceil(exactPeriod - LOOP_PHASE));
    const len = Math.floor(sr * duration);
    const out = new Float32Array(len);

    // Delay line initialised with low-passed noise shaped by pluck position (comb)
    const delay = new Float32Array(N);
    const rnd = mulberry32((freq * 1000) | 0);
    let lp = 0;
    const noiseColor = 0.25 + brightness * 0.55;
    for (let i = 0; i < N; i++) {
      const w = rnd() * 2 - 1;
      lp = lp * (1 - noiseColor) + w * noiseColor;
      delay[i] = lp;
    }
    // apply pluck-position comb: subtract delayed copy
    const shift = Math.max(1, Math.floor(N * pluckPos));
    const raw = delay.slice();
    for (let i = 0; i < N; i++) delay[i] = raw[i] - 0.72 * raw[(i + N - shift) % N];

    // normalise excitation
    let peak = 0;
    for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(delay[i]));
    if (peak > 0) for (let i = 0; i < N; i++) delay[i] /= peak;

    // fractional tuning compensation (linear interpolation read)
    const frac = Math.min(0.98, Math.max(0.02, N + LOOP_PHASE - exactPeriod));
    let idx = 0;
    let prev = 0;
    // loop filter coefficient: lower = duller
    const loopA = 0.5 - brightness * 0.18; // y[n] = (1-a)*x[n] + a*x[n-1]
    for (let i = 0; i < len; i++) {
      const cur = delay[idx];
      const nextIdx = (idx + 1) % N;
      // read with fractional delay (both weights are non-negative => convex mix)
      const sample = cur * (1 - frac) + delay[nextIdx] * frac;
      out[i] = Number.isFinite(sample) ? sample : 0;
      const filtered = sample * (1 - loopA) + prev * loopA;
      prev = sample;
      // keep the loop strictly lossy so no mode can ever grow
      delay[idx] = clampSample(filtered * damping, 4);
      idx = nextIdx;
    }

    // body resonance emphasis: sum of a few shifted copies is too costly; instead apply resonant biquads
    // via simple state-variable resonances at ~100Hz, ~200Hz, ~400Hz
    const bodyRes = (input, f, q, g) => {
      const w0 = (2 * Math.PI * f) / sr;
      const alpha = Math.sin(w0) / (2 * q);
      const b0 = alpha, b1 = 0, b2 = -alpha;
      const a0 = 1 + alpha, a1 = -2 * Math.cos(w0), a2 = 1 - alpha;
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < input.length; i++) {
        const x = input[i];
        const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
        x2 = x1; x1 = x; y2 = y1; y1 = y;
        input[i] = input[i] + y * g;
      }
    };
    bodyRes(out, 98, 2.2, 0.55 * body);
    bodyRes(out, 196, 3.2, 0.32 * body);
    bodyRes(out, 420, 2.8, 0.16 * body);

    // attack shaping (few ms) + tail fade
    const atk = Math.floor(sr * 0.0025);
    for (let i = 0; i < atk && i < len; i++) out[i] *= i / atk;
    const fade = Math.floor(sr * 0.35);
    for (let i = 0; i < fade; i++) out[len - 1 - i] *= i / fade;

    // gentle top-end rolloff: removes residual string-noise sizzle above ~10 kHz
    {
      const a1 = Math.exp(-2 * Math.PI * 9500 / sr);
      let z = 0;
      for (let i = 0; i < len; i++) { z = out[i] * (1 - a1) + z * a1; out[i] = z; }
    }

    // normalise & scale
    let maxOut = 0;
    for (let i = 0; i < len; i++) maxOut = Math.max(maxOut, Math.abs(out[i]));
    const norm = maxOut > 0 ? gain / maxOut : 0;
    for (let i = 0; i < len; i++) out[i] *= norm;

    const buffer = this.ctx.createBuffer(1, len, sr);
    buffer.copyToChannel(out, 0);
    return buffer;
  }

  getBuffer(stringIndex, offsetSemis = 0) {
    const spec = STRING_AUDIO[stringIndex];
    const freq = spec.freq * Math.pow(2, offsetSemis / 12);
    const key = `${stringIndex}:${offsetSemis.toFixed(3)}`;
    if (!this.buffers.has(key)) {
      // brighter for thinner strings; slightly softer pluck for bass
      const brightness = 0.42 + (5 - stringIndex) * 0.025;
      this.buffers.set(key, this.renderString(freq, {
        brightness,
        pluckPos: 0.2 + stringIndex * 0.006,
        duration: 3.6,
        damping: 0.9975 - (5 - stringIndex) * 0.00015,
        gain: 0.82 + (stringIndex * 0.015),
        body: 1,
      }));
    }
    return this.buffers.get(key);
  }

  async pluck(stringIndex, { fret = 0, velocity = 0.85, cents = 0 } = {}) {
    if (!this.enabled) return;
    await this.ensure();
    const ctx = this.ctx;
    // One rendered buffer per string; fretted notes are transposed via playbackRate
    // so switching chords costs no buffer rendering.
    const buf = this.getBuffer(stringIndex, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.pow(2, (fret + cents / 100) / 12) * (1 + (Math.random() - 0.5) * 0.006);
    const g = ctx.createGain();
    g.gain.value = velocity;
    // pan slightly according to string X position
    const pan = ctx.createStereoPanner();
    pan.pan.value = (stringIndex - 2.5) * -0.08;
    src.connect(g);
    g.connect(pan);
    pan.connect(this.dry);
    src.start();
  }
  // Wood/impact percussive hit; power 0..1 scales low end and decay
  async crash(power = 0.6, kind = 'hit') {
    if (!this.enabled) return;
    await this.ensure();
    const ctx = this.ctx;
    const sr = this.sampleRate;
    const dur = kind === 'shatter' ? 1.35 : (kind === 'crack' ? 0.5 : 0.75);
    const len = Math.floor(sr * dur);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    const rnd = mulberry32((power * 1e6 + (kind === 'shatter' ? 77 : kind === 'crack' ? 33 : 11)) | 0);
    let lp1 = 0, lp2 = 0, bp = 0;
    const decays = kind === 'shatter'
      ? [[120, 26], [60, 7], [420, 38], [28, 3.2]]
      : kind === 'crack'
        ? [[240, 44], [90, 16]]
        : [[170, 24], [58, 9]];
    const impulses = [];
    const nImp = kind === 'shatter' ? 26 : kind === 'crack' ? 7 : 12;
    for (let k = 0; k < nImp; k++) {
      const t = (k === 0 ? 0 : Math.pow(rnd(), 1.6) * dur * 0.55);
      impulses.push({ t, a: 0.35 + rnd() * 0.65, f: 900 + rnd() * 4200 });
    }
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      let env = 0;
      for (const [f, tau] of decays) env += Math.exp(-t * tau) * (tau < 12 ? 1.2 : 0.5);
      const n = rnd() * 2 - 1;
      lp1 = lp1 * 0.78 + n * 0.22;
      lp2 = lp2 * 0.93 + lp1 * 0.07;
      bp = bp * 0.985 + (n - lp1) * 0.015;
      let s = (lp1 + lp2) * env * (0.5 + power * 0.8) + bp * env * (kind === 'shatter' ? 2.4 : 0.4);
      for (const im of impulses) {
        const dt = t - im.t;
        if (dt >= 0 && dt < 0.06) {
          const e = Math.exp(-dt * (kind === 'shatter' ? 190 : 120));
          s += (Math.sin(2 * Math.PI * im.f * dt) * 0.6 + (rnd() * 2 - 1) * 0.4) * e * im.a * (0.35 + power * 0.5);
        }
      }
      d[i] = Math.tanh(s * 1.2) * 0.9;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.85 + power * 0.35;
    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf'; shelf.frequency.value = 6000; shelf.gain.value = -5;
    src.connect(g); g.connect(shelf); shelf.connect(this.dry);
    src.start();
  }
  // Sharp metallic snap when a string is overstretched and gives way
  async snap(stringIndex = 2) {
    if (!this.enabled) return;
    await this.ensure();
    const ctx = this.ctx;
    const sr = this.sampleRate;
    const len = Math.floor(sr * 0.28);
    const buf = ctx.createBuffer(1, len, sr);
    const d = buf.getChannelData(0);
    let lp = 0, bp = 0;
    const pitch = 1 - stringIndex * 0.05;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const env = Math.exp(-t * 34) * 0.9 + Math.exp(-t * 11) * 0.25;
      const n = Math.random() * 2 - 1;
      // crude high-passed noise + pitched twang that drops in frequency
      lp = lp * 0.35 + n * 0.65;
      const twang = Math.sin(2 * Math.PI * (1300 * pitch) * t * Math.exp(-t * 5));
      d[i] = (n - lp) * env * 0.8 + twang * Math.exp(-t * 26) * 0.45;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const g = ctx.createGain();
    g.gain.value = 0.9;
    src.connect(g);
    g.connect(this.dry);
    src.start();
  }
}

function clampSample(v, lim) {
  return v > lim ? lim : (v < -lim ? -lim : v);
}

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// index 0 = low E (thickest, string shown on left), 5 = high E
export const STRING_AUDIO = [
  { name: 'E', octave: 2, freq: 82.407,  label: 'E' },
  { name: 'A', octave: 2, freq: 110.0,   label: 'A' },
  { name: 'D', octave: 3, freq: 146.832, label: 'D' },
  { name: 'G', octave: 3, freq: 195.998, label: 'G' },
  { name: 'B', octave: 3, freq: 246.94,  label: 'B' },
  { name: 'E', octave: 4, freq: 329.63,  label: 'e' },
];
