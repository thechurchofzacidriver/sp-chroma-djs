'use strict';
/* Master one-knob macros: they act on the whole mix, live and in the WAV export. */
window.SP_FX = (() => {
  const c01 = v => Math.max(0, Math.min(1, +v || 0));
  const macros = p => { const m = (p && p.mx) || {}; return {bright:c01(m.bright), short:c01(m.short), space:c01(m.space), gritty:c01(m.gritty), pump:c01(m.pump)}; };

  // Master-chain parameters with the macros applied. The stored params are not modified.
  function effective(p) {
    const m = macros(p), d = c01(p.drive);
    return Object.assign({}, p, {
      cutoff: p.cutoff * Math.pow(Math.max(1, 18500 / p.cutoff), m.bright),
      drive: Math.min(0.65, d),
      reverb: c01((p.reverb + (1 - p.reverb) * 0.85 * m.space) * (1 - 0.9 * m.short * (1 - m.space))),
      delayMix: c01((p.delayMix + 0.4 * m.space) * (1 - 0.9 * m.short * (1 - m.space))),
      delayFb: c01(p.delayFb + 0.2 * m.space)
    });
  }

  function createStage(ctx) {
    const input = ctx.createGain(), output = ctx.createGain();
    const low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 220; low.gain.value = 0;
    const high = ctx.createBiquadFilter(); high.type = 'highshelf'; high.frequency.value = 2200; high.gain.value = 0;
    const dry = ctx.createGain(); dry.gain.value = 1;
    const pre = ctx.createGain(); pre.gain.value = 3.5;
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(2048);
    for (let i = 0; i < curve.length; i++) {
      const x = i / (curve.length - 1) * 2 - 1;
      curve[i] = Math.round(Math.tanh(2.5 * x) * 9) / 9;
    }
    shaper.curve = curve;
    const wet = ctx.createGain(); wet.gain.value = 0;
    input.connect(low); low.connect(high);
    high.connect(dry); dry.connect(output);
    high.connect(pre); pre.connect(shaper); shaper.connect(wet); wet.connect(output);
    function set(params, smooth) {
      const m = macros(params);
      const put = (param, v) => smooth ? param.setTargetAtTime(v, ctx.currentTime, 0.03) : (param.value = v);
      put(high.gain, 13 * m.bright);
      put(low.gain, -2.5 * m.bright);
      put(dry.gain, 1 - 0.9 * m.gritty);
      put(wet.gain, 0.34 * m.gritty);
    }
    return {input, output, set};
  }
  // The bass has little high end, so the master filter and "brighter" also move its own filter.
  const bassTone = p => Math.pow(2, 2.2 * macros(p).bright) * Math.pow(Math.min(1, p.cutoff / 6830), 0.6);
  // Sidechain: the kick at time t pulls `gain` down, then it recovers over about three steps.
  const PUMPED_PADS = new Set([7,8,9,10,12,13,14]); // sub 808, keys, strings, vocals, stab
  function duck(gain, t, amount, bpm) {
    if (!gain || !(amount > 0)) return;
    gain.gain.setTargetAtTime(1 - 0.9 * c01(amount), t, 0.003);
    gain.gain.setTargetAtTime(1, t + 0.012, 60 / bpm / 4);
  }
  return {macros, effective, createStage, bassTone, duck, PUMPED_PADS};
})();
