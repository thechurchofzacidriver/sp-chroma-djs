'use strict';
/* Monophonic bass synth and its note patterns. Works in live and offline contexts. */
window.SP_BASS = (() => {
  const SCALES = {
    minor:[0,2,3,5,7,8,10], major:[0,2,4,5,7,9,11], dorian:[0,2,3,5,7,9,10],
    phrygian:[0,1,3,5,7,8,10], pentatonic:[0,3,5,7,10]
  };
  const ROOTS = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  // Wobble speeds: label and cycles per beat.
  const WOBBLE = [['1/4',1], ['1/8',2], ['1/8T',3], ['1/16',4]];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const emptyPattern = () => Array.from({length:16}, () => null);

  // A step is null or {d: scale degree, acc: bool, slide: bool}
  function demoPattern() {
    const p = emptyPattern();
    [[0,0],[3,0],[6,7,1],[7,7,0,1],[8,4],[10,0],[11,2,0,1],[12,3],[14,6]]
      .forEach(([i,d,acc,slide]) => { p[i] = {d, acc:!!acc, slide:!!slide}; });
    return p;
  }
  function defaults() {
    return {on:true, pat:0, root:9, scale:'minor', level:0.8, cutoff:0.38, reso:0.45, env:0.5, drive:0.3, wave:'sawtooth', gate:1, detune:0, wob:0, wobRate:1, sub:0.5,
      dice:{style:'house', seed:1, density:0.5, lockNotes:false, lockRhythm:false},
      patterns:[demoPattern(), ...Array.from({length:7}, emptyPattern)]};
  }
  function normalize(saved) {
    const b = Object.assign(defaults(), saved || {});
    if (!SCALES[b.scale]) b.scale = 'minor';
    if (!Array.isArray(b.patterns) || b.patterns.length !== 8) b.patterns = defaults().patterns;
    b.pat = clamp(b.pat | 0, 0, 7);
    if (!WOBBLE[b.wobRate]) b.wobRate = 1;
    b.dice = Object.assign(defaults().dice, b.dice);
    if (window.SP_BASS_STYLES && !SP_BASS_STYLES[b.dice.style]) b.dice.style = 'house';
    delete b.next;
    return b;
  }
  function midiOf(b, degree) {
    const s = SCALES[b.scale];
    return 24 + b.root + 12 * Math.floor(degree / s.length) + s[degree % s.length];
  }
  const hz = midi => 440 * Math.pow(2, (midi - 69) / 12);

  function createVoice(ctx, dest) {
    const osc = ctx.createOscillator(), sub = ctx.createOscillator();
    const osc2 = ctx.createOscillator(), twin = ctx.createGain(); osc2.type = 'sawtooth'; twin.gain.value = 0;
    const subGain = ctx.createGain(), mix = ctx.createGain();
    const flt = ctx.createBiquadFilter(), flt2 = ctx.createBiquadFilter();
    const shaper = ctx.createWaveShaper(), amp = ctx.createGain(), out = ctx.createGain();
    osc.type = 'sawtooth'; sub.type = 'sine';
    flt.type = flt2.type = 'lowpass';
    mix.gain.value = 0.5; subGain.gain.value = 0.7; amp.gain.value = 0;
    osc.connect(mix); osc2.connect(twin); twin.connect(mix); sub.connect(subGain);
    mix.connect(flt); flt.connect(flt2); flt2.connect(shaper); shaper.connect(amp);
    subGain.connect(amp); amp.connect(out); out.connect(dest);
    osc.start(); osc2.start(); sub.start();
    // Wobble: one LFO on the detune of both filters, restarted on every bar to stay on the beat.
    const wobble = ctx.createGain(); wobble.gain.value = 0;
    wobble.connect(flt.detune); wobble.connect(flt2.detune);
    let lfo = null;
    function sync(b, bpm, t) {
      const rate = bpm / 60 * WOBBLE[b.wobRate][1];
      if (lfo && t === undefined) return lfo.frequency.setValueAtTime(rate, ctx.currentTime);
      if (!b.wob && !lfo) return;
      const next = ctx.createOscillator(), at = t === undefined ? ctx.currentTime : t;
      next.frequency.value = rate; next.connect(wobble); next.start(at);
      if (lfo) lfo.stop(at);
      lfo = next;
    }
    let drive = -1;
    let tone = 1;
    const cut = b => 70 * Math.pow(80, b.cutoff) * tone;

    function update(b, live) {
      if (osc.type !== b.wave) osc.type = osc2.type = b.wave;
      const t = ctx.currentTime;
      const d = b.detune || 0;
      osc.detune.setTargetAtTime(-d, t, 0.02); osc2.detune.setTargetAtTime(d, t, 0.02);
      twin.gain.setTargetAtTime(d ? 1 : 0, t, 0.02);
      flt.Q.setTargetAtTime(0.7 + b.reso * 14, t, 0.02);
      flt2.Q.value = 0.7;
      wobble.gain.setTargetAtTime((b.wob || 0) * 2400, t, 0.02);
      subGain.gain.setTargetAtTime((b.sub ?? 0.5) * 1.4, t, 0.02);
      out.gain.setTargetAtTime(b.level * 0.75, t, 0.02);
      if (b.drive !== drive) {
        drive = b.drive;
        const k = 1 + drive * 7, c = new Float32Array(1024);
        for (let i = 0; i < c.length; i++) c[i] = Math.tanh(k * (i / 511.5 - 1)) / Math.tanh(k);
        shaper.curve = c;
      }
      if (live) {
        flt.frequency.setTargetAtTime(cut(b), t, 0.03);
        flt2.frequency.setTargetAtTime(cut(b) * 1.6, t, 0.03);
      }
    }

    // dur: seconds the note is held. glide: the previous step slides into this one.
    function note(b, step, t, dur, glide) {
      const f = hz(midiOf(b, step.d));
      const base = cut(b);
      const peak = Math.min(16000, base * Math.pow(2, b.env * 5 * (step.acc ? 1.25 : 1)));
      amp.gain.cancelScheduledValues(t);
      for (const [o, mul] of [[osc, 1], [osc2, 1], [sub, 0.5]]) {
        o.frequency.cancelScheduledValues(t);
        if (glide) o.frequency.setTargetAtTime(f * mul, t, 0.028);
        else o.frequency.setValueAtTime(f * mul, t);
      }
      amp.gain.setTargetAtTime(step.acc ? 1 : 0.68, t, 0.004);
      if (!glide) {
        for (const [node, mul] of [[flt, 1], [flt2, 1.6]]) {
          node.frequency.cancelScheduledValues(t);
          node.frequency.setValueAtTime(Math.min(17000, peak * mul), t);
          node.frequency.setTargetAtTime(base * mul, t + 0.005, step.acc ? 0.09 : 0.07);
        }
      }
      // A slide note rings on until the next note cancels this release.
      const gate = b.gate || 1;
      amp.gain.setTargetAtTime(0, t + dur * (step.slide ? Math.max(1.7, gate) : 0.75 * gate), 0.018);
    }
    function stop() {
      const t = ctx.currentTime;
      amp.gain.cancelScheduledValues(t);
      amp.gain.setTargetAtTime(0, t, 0.012);
    }
    return {update, sync, note, stop, amp, osc, out, setTone: v => { tone = v; }};
  }

  function playStep(voice, b, i, t, stepDur, shortAmount) {
    const pattern = b.patterns[b.pat], step = pattern[i];
    if (!b.on || !step) return false;
    const prev = pattern[(i + 15) % 16];
    voice.update(b, false);
    voice.note(b, step, t, stepDur * (step.slide ? 1 : 1 - 0.7 * (shortAmount || 0)), !!(prev && prev.slide));
    return true;
  }
  return {SCALES, ROOTS, WOBBLE, defaults, normalize, midiOf, createVoice, playStep, emptyPattern};
})();
