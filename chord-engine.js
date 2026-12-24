'use strict';
/* Chord pad: four chords per progression, built on the shared bass root and scale.
   A fixed set of oscillators, so nothing is created or destroyed while playing. */
window.SP_CHORD = (() => {
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const TONE = ['level', 'cutoff', 'attack', 'release', 'width'];
  // Scale degrees of the chord roots; null is a silent slot.
  const PROGS = [[0,5,2,6], [0,3,0,4], [0,6,5,6], [0,0,3,3]];
  function defaults() {
    return {on:false, pat:0, bars:1, seventh:false, level:0.6, cutoff:0.5, attack:0.3, release:0.5, width:0.5,
      progs: PROGS.map(p => p.slice())};
  }
  function normalize(saved) {
    const c = Object.assign(defaults(), saved || {});
    const slot = d => Number.isInteger(d) && d >= 0 && d < 7 ? d : null;
    c.progs = Array.isArray(c.progs) && c.progs.length === 4 && c.progs.every(p => Array.isArray(p) && p.length === 4)
      ? c.progs.map(p => p.map(slot)) : defaults().progs;
    c.pat = clamp(c.pat | 0, 0, 3);
    c.bars = c.bars === 2 ? 2 : 1;
    c.on = !!c.on; c.seventh = !!c.seventh;
    const d = defaults();
    for (const k of TONE) c[k] = Number.isFinite(c[k]) ? clamp(c[k], 0, 1) : d[k];
    return c;
  }

  // Semitones above the key root for a scale degree, across octaves.
  function semi(scale, degree) {
    const s = SP_BASS.SCALES[scale];
    return 12 * Math.floor(degree / s.length) + s[degree % s.length];
  }
  // Four MIDI notes. Chord tones are folded into one octave so chords move smoothly.
  function voicing(bass, degree, seventh) {
    const fold = m => 52 + ((m - 52) % 12 + 12) % 12;
    const tones = (seventh ? [0,2,4,6] : [0,2,4]).map(i => fold(48 + bass.root + semi(bass.scale, degree + i)));
    if (!seventh) tones.push(fold(48 + bass.root + semi(bass.scale, degree)) - 12);
    return tones.sort((a, b) => a - b);
  }
  function name(bass, degree, seventh) {
    const base = semi(bass.scale, degree);
    const [third, fifth, sev] = [2,4,6].map(i => semi(bass.scale, degree + i) - base);
    const root = SP_BASS.ROOTS[(bass.root + base) % 12];
    let q = third === 3 ? (fifth === 6 ? 'dim' : 'm') : third === 4 ? (fifth === 8 ? 'aug' : '') : third === 5 ? 'sus4' : third === 2 ? 'sus2' : '';
    if (seventh) q += sev === 11 ? 'maj7' : sev === 10 ? '7' : sev === 9 ? '6' : '';
    return root + q;
  }
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  function createVoice(ctx, dest) {
    const amp = ctx.createGain(), flt = ctx.createBiquadFilter(), out = ctx.createGain();
    const pans = [-1, 1].map(() => ctx.createStereoPanner());
    amp.gain.value = 0; flt.type = 'lowpass'; flt.Q.value = 0.8; out.gain.value = 0;
    pans.forEach(p => p.connect(flt)); flt.connect(amp); amp.connect(out); out.connect(dest);
    const oscs = [0,1,2,3].map(() => pans.map(pan => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; g.gain.value = 0.11;
      o.connect(g); g.connect(pan); o.start();
      return o;
    }));
    let tone = 1;

    function update(c) {
      const t = ctx.currentTime;
      flt.frequency.setTargetAtTime(Math.min(16000, 220 * Math.pow(40, c.cutoff) * tone), t, 0.03);
      out.gain.setTargetAtTime(c.level * 1.1, t, 0.02);
      pans.forEach((p, side) => {
        const dir = side ? 1 : -1;
        p.pan.setTargetAtTime(dir * 0.8 * c.width, t, 0.03);
        oscs.forEach(pair => pair[side].detune.setTargetAtTime(dir * (4 + 10 * c.width), t, 0.03));
      });
    }
    const release = (c, t) => amp.gain.setTargetAtTime(0, t, 0.02 + c.release * 0.35);
    // Holds the chord from t. With `end`, it is released just before that time.
    function chord(c, bass, degree, t, end) {
      amp.gain.cancelScheduledValues(t);
      voicing(bass, degree, c.seventh).forEach((m, i) => oscs[i].forEach(o => {
        o.frequency.cancelScheduledValues(t);
        o.frequency.setTargetAtTime(hz(m), t, 0.012);
      }));
      amp.gain.setTargetAtTime(1, t, 0.008 + c.attack * 0.45);
      if (end) release(c, Math.max(t + 0.05, end - 0.06));
    }
    function stop() {
      const t = ctx.currentTime;
      amp.gain.cancelScheduledValues(t);
      amp.gain.setTargetAtTime(0, t, 0.05);
    }
    // Called once per bar; `bar` counts from the start of the progression.
    function playBar(c, bass, bar, t, barDur) {
      if (!c.on) return;
      const slot = Math.floor(bar / c.bars) % 4, degree = c.progs[c.pat][slot];
      update(c);
      if (degree === null) { amp.gain.cancelScheduledValues(t); release(c, t); return; }
      const last = bar % c.bars === c.bars - 1;
      chord(c, bass, degree, t, last ? t + barDur : 0);
    }
    return {update, chord, playBar, stop, amp, oscs, setTone: v => { tone = v; }};
  }
  return {TONE, defaults, normalize, voicing, name, createVoice};
})();
