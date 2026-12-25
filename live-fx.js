'use strict';
/* Performance effects: tension and timed build-up with a drop, beat repeat, and generated atmosphere layers.
   Like the hold effects, nothing here is stored or exported, and stop or "clean sound" removes all of it. */
window.SP_LIVE_FX = (() => {
  let n = null, tension = 0, air = 0, build = null, dropNext = false;
  const clamp01 = v => Math.max(0, Math.min(1, +v || 0));
  const gain = v => { const g = S.ctx.createGain(); g.gain.value = v; return g; };
  const filter = (type, freq, q) => { const f = S.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; if (q) f.Q.value = q; return f; };
  const to = (param, v, tau = 0.03) => { param.cancelScheduledValues(S.ctx.currentTime); param.setTargetAtTime(v, S.ctx.currentTime, tau); };
  function noise(seconds, sample) {
    const c = S.ctx, b = c.createBuffer(1, Math.floor(c.sampleRate * seconds), c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = sample(i);
    return b;
  }
  const loop = buffer => { const s = S.ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.start(); return s; };

  // Sits between `input` and the limiter.
  function connect(input, out) {
    const hp = filter('highpass', 10, 0.9), dry = gain(1), feed = gain(1), delay = S.ctx.createDelay(1), fb = gain(0), wet = gain(0);
    const djLp = filter('lowpass', 20000, 1.6), djHp = filter('highpass', 10, 1.6), echo = gain(0);
    S.flt.connect(echo); echo.connect(S.echo);
    input.connect(djLp); djLp.connect(djHp); djHp.connect(hp); hp.connect(dry); dry.connect(out);
    // The delay always holds the latest slice; a repeat closes its input and feeds it back to itself.
    hp.connect(feed); feed.connect(delay); delay.connect(fb); fb.connect(delay); delay.connect(wet); wet.connect(out);
    const white = noise(2, () => Math.random() * 2 - 1);
    const rise = filter('bandpass', 300, 2.5), riseGain = gain(0);
    loop(white).connect(rise); rise.connect(riseGain); riseGain.connect(S.perfLp);
    const space = gain(0); S.flt.connect(space); space.connect(S.rev);
    n = {djLp, djHp, echo, hp, dry, feed, delay, fb, wet, rise, riseGain, space, white, layers: {}};
  }

  /* ---- tension ---- */
  function setTension(value) {
    tension = clamp01(value);
    if (!n) return;
    to(n.hp.frequency, tension ? 20 * Math.pow(70, Math.pow(tension, 1.4)) : 10, 0.05);
    to(n.rise.frequency, 300 * Math.pow(24, tension), 0.05);
    to(n.riseGain.gain, 0.22 * tension * tension, 0.05);
    spread();
  }
  // Extra reverb send, shared by tension and the XY pad.
  const spread = () => to(n.space.gain, Math.min(1.2, 0.7 * tension + 0.9 * air), 0.08);
  function setAir(v) { air = clamp01(v); if (n) spread(); }
  function impact(t) {
    const o = S.ctx.createOscillator(), g = gain(0);
    o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(34, t + 0.75);
    g.gain.setValueAtTime(0.85, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
    o.connect(g); g.connect(S.padBus); o.start(t); o.stop(t + 0.9);
    const crash = S.ctx.createBufferSource(), hp = filter('highpass', 4500), cg = gain(0);
    crash.buffer = n.white; cg.gain.setValueAtTime(0.28, t); cg.gain.exponentialRampToValueAtTime(0.001, t + 1.4);
    crash.connect(hp); hp.connect(cg); cg.connect(S.padBus); cg.connect(S.rev); crash.start(t); crash.stop(t + 1.5);
  }
  // Starts at the next bar and ends in a drop after `bars` bars. A second press cancels it.
  function startBuild(bars) {
    if (!S.playing) return toast('Build هنگام پخش کار می‌کند');
    if (build) { cancel(); return toast('Build لغو شد'); }
    build = {bars, bar: -1}; dropNext = false;
    toast('Build ' + bars + ' میزانی از میزان بعد');
  }
  function cancel() {
    if (build && build.broke) S.brk = false;
    build = null; setTension(0); SP_PERF.paint();
  }
  function drop() {
    if (!S.playing) return toast('Drop هنگام پخش کار می‌کند');
    dropNext = true; toast('Drop سر میزان بعد');
  }
  // Called by the scheduler before the first step of a bar.
  function barStart(t) {
    if (build) build.bar++;
    if (dropNext || (build && build.bar >= build.bars)) {
      build = null; dropNext = false; S.brk = false; S.brkNext = null;
      setTimeout(() => { if (S.playing) { setTension(0); SP_STAGE.drop(); } SP_PERF.paint(); }, Math.max(0, (t - S.ctx.currentTime) * 1000));
      tension = 0; impact(t);
    } else if (build && build.bar === build.bars - 1) {
      S.brk = build.broke = true; // kick and bass leave for the last bar
      SP_PERF.paint();
    }
  }
  // Called for every sixteenth: drives a running build and plays the snare roll.
  function step(s, t, sd) {
    if (build && build.bar >= 0) setTension((build.bar * 16 + s + 1) / (build.bars * 16));
    if (tension < 0.15) return;
    const every = tension < 0.4 ? 4 : tension < 0.65 ? 2 : 1;
    if (s % every) return;
    const vel = 0.3 + 0.6 * tension;
    trigger(1, vel, t);
    if (tension > 0.85) trigger(1, vel * 0.8, t + sd / 2);
  }

  /* ---- DJ filter (0 low-pass, 0.5 off, 1 high-pass) and echo send, for the XY pad ---- */
  let dj = 0.5, echoAmount = 0;
  function setDj(v) {
    dj = clamp01(v);
    if (!n) return;
    const low = Math.max(0, (0.47 - dj) / 0.47), high = Math.max(0, (dj - 0.53) / 0.47);
    to(n.djLp.frequency, 20000 * Math.pow(0.01, low));
    to(n.djHp.frequency, high ? 20 * Math.pow(150, high) : 10);
  }
  function setEcho(v) {
    const was = echoAmount; echoAmount = clamp01(v);
    if (!n) return;
    if (!was && echoAmount) S.echo.delayTime.value = Math.min(1.8, 60 / S.bpm * 0.75);
    to(n.echo.gain, 0.85 * echoAmount);
  }

  /* ---- beat repeat: held, like the other hold effects ---- */
  let repeating = 0;
  function repeat(division, on) { // division: 8 or 16
    if (!n || (!on && repeating !== division) || (on && repeating)) return;
    repeating = on ? division : 0;
    const t = S.ctx.currentTime;
    if (on) n.delay.delayTime.setValueAtTime(Math.min(1, 240 / S.bpm / division), t);
    to(n.feed.gain, on ? 0 : 1, 0.002); to(n.fb.gain, on ? 1 : 0, 0.002);
    to(n.wet.gain, on ? 1 : 0, 0.004); to(n.dry.gain, on ? 0 : 1, 0.004);
  }

  /* ---- atmosphere layers ---- */
  let level = 0.5;
  const root = () => 440 * Math.pow(2, (36 + S.bass.root - 69) / 12);
  const LAYERS = {
    drone: out => {
      const lp = filter('lowpass', 420, 4), sweep = S.ctx.createOscillator(), depth = gain(260), sum = gain(0.09);
      const oscs = [[1, -7], [1, 7], [1.5, 3], [2, -4]].map(([mul, cents]) => {
        const o = S.ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = root() * mul; o.detune.value = cents;
        o.mul = mul; o.connect(sum); o.start(); return o;
      });
      sweep.frequency.value = 0.07; sweep.connect(depth); depth.connect(lp.frequency); sweep.start();
      sum.connect(lp); lp.connect(out);
      return {sources: [...oscs, sweep], oscs};
    },
    wind: out => {
      const bp = filter('bandpass', 700, 1.4), sweep = S.ctx.createOscillator(), depth = gain(450), sum = gain(0.35);
      const src = loop(n.white);
      sweep.frequency.value = 0.11; sweep.connect(depth); depth.connect(bp.frequency); sweep.start();
      src.connect(bp); bp.connect(sum); sum.connect(out);
      return {sources: [src, sweep]};
    },
    vinyl: out => {
      let click = 0;
      const crackle = noise(4, () => {
        if (Math.random() < 0.00012) click = (Math.random() * 2 - 1) * 0.8;
        click *= 0.93;
        return click + (Math.random() * 2 - 1) * 0.006;
      });
      const src = loop(crackle), hp = filter('highpass', 900);
      src.connect(hp); hp.connect(out);
      return {sources: [src]};
    }
  };
  const layerOn = name => !!(n && n.layers[name]);
  async function layer(name, on = !layerOn(name)) {
    if (on === layerOn(name)) return;
    if (!on) {
      const l = n.layers[name]; delete n.layers[name];
      to(l.out.gain, 0, 0.5);
      l.sources.forEach(s => s.stop(S.ctx.currentTime + 3));
      return;
    }
    if (!S.on) await powerOn();
    if (layerOn(name)) return;
    const out = gain(0), made = LAYERS[name](out);
    out.connect(S.duckBass); // same filter, macros and kick pump as the bass
    n.layers[name] = {...made, out};
    to(out.gain, level, 0.8);
  }
  function setLevel(v) {
    level = clamp01(v);
    if (n) Object.values(n.layers).forEach(l => to(l.out.gain, level, 0.1));
  }
  // The drone follows the bass key.
  function follow() {
    const l = n && n.layers.drone;
    if (l) l.oscs.forEach(o => to(o.frequency, root() * o.mul, 0.4));
  }

  function reset() {
    cancel(); dropNext = false; setDj(0.5); setEcho(0); setAir(0);
    repeat(repeating, false);
    if (n) Object.keys(n.layers).forEach(name => layer(name, false));
  }
  return {connect, setDj, setEcho, setAir, setTension, startBuild, drop, barStart, step, repeat, layer, layerOn, setLevel, follow, reset,
    get dj() { return dj; }, get echo() { return echoAmount; }, get air() { return air; }, get tension() { return tension; }, get building() { return build; }, get dropping() { return dropNext; },
    get repeating() { return repeating; }, get level() { return level; }, get nodes() { return n; }};
})();
