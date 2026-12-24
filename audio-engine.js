'use strict';
/* ====== SAFE, LOW-CHURN AUDIO ENGINE & LOOK-AHEAD LIMITER ====== */
const LIMITER_CEIL_DB = -1.0;
const LIMITER_CEIL = Math.pow(10, LIMITER_CEIL_DB / 20); // ~0.8912509

function clampVal(x, a, b) {
  return x < a ? a : x > b ? b : x;
}

function makeDriveCurve(amt) {
  const a = Math.max(0, Math.min(1, amt || 0));
  const n = 1024, c = new Float32Array(n);
  if (a <= 0.005) {
    // Strictly neutral at zero drive (0 dB gain across entire range)
    for (let i = 0; i < n; i++) c[i] = (i * 2 / (n - 1)) - 1;
    return c;
  }
  const k = 1 + a * 5.0;
  const norm = 1 / Math.tanh(k);
  const dryMix = 1 - a * 0.55;
  const wetMix = a * 0.55;
  for (let i = 0; i < n; i++) {
    const x = (i * 2 / (n - 1)) - 1;
    const sat = (Math.tanh(x * k) / k) * (1 + a * 0.42);
    const shaped = Math.max(-1, Math.min(1, sat * norm * k * 0.72));
    c[i] = Math.max(-1, Math.min(1, x * dryMix + shaped * wetMix));
  }
  return c;
}

function makeReverbIR(ctx, sec, decay) {
  sec = Math.max(0.25, Math.min(2.0, sec || 1.2));
  decay = decay || 2.8;
  const len = Math.floor(ctx.sampleRate * sec);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  // Deterministic pseudo-random PRNG so offline renders are reproducible
  let seed = 0x51a7c3e1;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const env = Math.pow(1 - i / len, decay);
      d[i] = rnd() * env * 0.48;
    }
  }
  return buf;
}

/* Shared master FX signal chain used by BOTH live AudioContext and OfflineAudioContext WAV export.
 * Chain: padBus + djGain -> drv -> flt -> (dry + dly/dlyFb/dlyMix + rev/revMix) -> spkHpf -> [limiter] -> master -> dest
 */
function createMasterChain(ctx, params, bpm, opts) {
  opts = opts || {};
  const p = params || {};
  const ecoMode = !!opts.ecoMode;
  const phoneSpeaker = !!opts.phoneSpeaker;
  const fltType = opts.fltType || p.fltType || 'lowpass';
  const safeRes = clampVal(p.resonance || 0, 0, 0.45);
  const safeDrv = clampVal(p.drive || 0, 0, 0.65);
  const safeCut = clampVal(p.cutoff != null ? p.cutoff : 14000, 140, 18500);
  const safeBpm = clampVal(bpm || p.bpm || 118, 40, 200);
  const dlyTime = clampVal(60 / safeBpm * 0.75, 0.08, 1.8);
  const dlyFbVal = clampVal(p.delayFb != null ? p.delayFb : 0.35, 0, 0.78);
  const dlyMixVal = clampVal(p.delayMix != null ? p.delayMix : 0.18, 0, 0.65);
  const revMixVal = clampVal(p.reverb != null ? p.reverb : 0.24, 0, 1) * 0.52;
  const revSec = ecoMode ? 0.6 : 1.2;

  const padBus = ctx.createGain();
  padBus.gain.value = 0.62;
  const djGain = ctx.createGain();
  djGain.gain.value = 0.35;

  const drv = ctx.createWaveShaper();
  drv.curve = makeDriveCurve(safeDrv);
  drv.oversample = ecoMode ? 'none' : '2x';

  const flt = ctx.createBiquadFilter();
  flt.type = fltType;
  flt.frequency.value = safeCut;
  flt.Q.value = 0.707 + safeRes * 3.8;

  const dly = ctx.createDelay(2.0);
  dly.delayTime.value = dlyTime;
  const dlyFb = ctx.createGain();
  dlyFb.gain.value = dlyFbVal;
  const dlyMix = ctx.createGain();
  dlyMix.gain.value = dlyMixVal;

  const rev = ctx.createConvolver();
  rev.buffer = makeReverbIR(ctx, revSec, 2.8);
  const revMix = ctx.createGain();
  revMix.gain.value = revMixVal;

  const spkHpf = ctx.createBiquadFilter();
  spkHpf.type = 'highpass';
  spkHpf.frequency.value = phoneSpeaker ? 88 : 10;
  spkHpf.Q.value = 0.707;

  const resComp = 1 / (1 + safeRes * 0.35);
  const volLin = (p.lofi > 0.5 ? 0.84 : 0.94) * resComp;
  const master = ctx.createGain();
  master.gain.value = volLin;

  // Routing: identical for live and offline WAV export
  padBus.connect(drv);
  djGain.connect(drv);
  drv.connect(flt);
  flt.connect(spkHpf);
  flt.connect(dly);
  dly.connect(dlyFb);
  dlyFb.connect(dly);
  dly.connect(dlyMix);
  dlyMix.connect(spkHpf);
  flt.connect(rev);
  rev.connect(revMix);
  revMix.connect(spkHpf);

  return {
    padBus, djGain, drv, flt,
    dly, dlyFb, dlyMix,
    rev, revMix,
    sendDly: dly, sendRev: rev,
    spkHpf, master
  };
}

function limiterWorkletSource() {
  return `
class TruePeakLookaheadLimiter extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ceil = ${LIMITER_CEIL.toFixed(6)};
    this.laSamples = Math.max(32, Math.floor(sampleRate * 0.005)); // 5ms look-ahead
    this.bufL = new Float32Array(this.laSamples);
    this.bufR = new Float32Array(this.laSamples);
    this.idx = 0;
    this.gain = 1.0;
    this.relCoef = Math.exp(-1 / (sampleRate * 0.095)); // 95ms smooth release
    this.attCoef = Math.exp(-1 / (sampleRate * 0.0006)); // <1ms fast attack
    this.peakHold = 0;
    this.port.onmessage = (e) => {
      if (e.data && typeof e.data.ceil === 'number') this.ceil = Math.max(0.1, Math.min(0.95, e.data.ceil));
    };
  }
  process(inputs, outputs) {
    const inp = inputs[0];
    const out = outputs[0];
    if (!out || !out.length) return true;
    const outL = out[0];
    const outR = out[1] || outL;
    const inL = (inp && inp[0]) ? inp[0] : null;
    const inR = (inp && inp[1]) ? inp[1] : inL;
    const n = outL.length;
    const ceil = this.ceil;
    const la = this.laSamples;
    let g = this.gain;
    let pk = 0;

    for (let i = 0; i < n; i++) {
      const xL = inL ? inL[i] : 0;
      const xR = inR ? inR[i] : 0;
      const absIn = Math.max(Math.abs(xL), Math.abs(xR));
      const targetG = absIn > ceil ? (ceil / absIn) : 1.0;
      if (targetG < g) {
        g = g * this.attCoef + targetG * (1 - this.attCoef);
        if (targetG < g) g = targetG;
      } else {
        g = g * this.relCoef + targetG * (1 - this.relCoef);
      }

      const dL = this.bufL[this.idx];
      const dR = this.bufR[this.idx];
      this.bufL[this.idx] = xL;
      this.bufR[this.idx] = xR;
      this.idx = (this.idx + 1) % la;

      let yL = dL * g;
      let yR = dR * g;
      if (yL > ceil) yL = ceil; else if (yL < -ceil) yL = -ceil;
      if (yR > ceil) yR = ceil; else if (yR < -ceil) yR = -ceil;
      outL[i] = yL;
      if (out[1]) outR[i] = yR;
      const a = Math.max(Math.abs(yL), Math.abs(yR));
      if (a > pk) pk = a;
    }
    this.gain = g;
    if (pk > this.peakHold) this.peakHold = pk;
    return true;
  }
}
registerProcessor('sp-true-limiter', TruePeakLookaheadLimiter);
`;
}

function encodeWav16(audioBuffer) {
  const numCh = Math.min(2, audioBuffer.numberOfChannels);
  const sr = audioBuffer.sampleRate;
  const len = audioBuffer.length;
  const bytesPerSample = 2;
  const blockAlign = numCh * bytesPerSample;
  const dataSize = len * blockAlign;
  const buf = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buf);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const chData = [];
  for (let c = 0; c < numCh; c++) chData.push(audioBuffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < numCh; c++) {
      let s = chData[c][i];
      if (s > LIMITER_CEIL) s = LIMITER_CEIL;
      else if (s < -LIMITER_CEIL) s = -LIMITER_CEIL;
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      offset += 2;
    }
  }
  return new Blob([buf], { type: 'audio/wav' });
}

function softLimitBufferInPlace(audioBuffer) {
  const ceil = LIMITER_CEIL;
  const sr = audioBuffer.sampleRate;
  const laSamples = Math.max(32, Math.floor(sr * 0.005));
  const relCoef = Math.exp(-1 / (sr * 0.095));
  const attCoef = Math.exp(-1 / (sr * 0.0006));
  const numCh = audioBuffer.numberOfChannels;
  const len = audioBuffer.length;
  const chs = [];
  const delayBufs = [];
  for (let c = 0; c < numCh; c++) {
    chs.push(audioBuffer.getChannelData(c));
    delayBufs.push(new Float32Array(laSamples));
  }
  let idx = 0, g = 1.0, maxPk = 0, clipped = 0;
  for (let i = 0; i < len; i++) {
    let absIn = 0;
    for (let c = 0; c < numCh; c++) absIn = Math.max(absIn, Math.abs(chs[c][i]));
    const tgt = absIn > ceil ? ceil / absIn : 1.0;
    if (tgt < g) {
      g = g * attCoef + tgt * (1 - attCoef);
      if (tgt < g) g = tgt;
    } else {
      g = g * relCoef + tgt * (1 - relCoef);
    }
    for (let c = 0; c < numCh; c++) {
      const delayed = delayBufs[c][idx];
      delayBufs[c][idx] = chs[c][i];
      let y = delayed * g;
      if (y > ceil) { y = ceil; clipped++; }
      else if (y < -ceil) { y = -ceil; clipped++; }
      chs[c][i] = y;
      if (Math.abs(y) > maxPk) maxPk = Math.abs(y);
    }
    idx = (idx + 1) % laSamples;
  }
  return { maxPeak: maxPk, peakDb: maxPk > 0 ? 20 * Math.log10(maxPk) : -120, clipped };
}

window.SP_AUDIO = {
  LIMITER_CEIL_DB,
  LIMITER_CEIL,
  makeDriveCurve,
  makeReverbIR,
  createMasterChain,
  limiterWorkletSource,
  encodeWav16,
  softLimitBufferInPlace
};
