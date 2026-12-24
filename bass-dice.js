'use strict';
/* Seeded, rule based bass lines: same style, seed, density, key and locks give the same pattern. */
window.SP_BASS_DICE = (() => {
  const STYLES = window.SP_BASS_STYLES;

  function random(seed) { // mulberry32
    let a = seed >>> 0;
    return () => {
      a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  // Scale indices of the chord tones and of everything else.
  function tonesOf(scale) {
    const s = SP_BASS.SCALES[scale];
    const chord = [0, s.findIndex(x => x === 3 || x === 4), s.indexOf(7)];
    return {len: s.length, chord, passing: s.map((x, i) => i).filter(i => !chord.includes(i))};
  }
  // Degrees sit in the octave from len to 2 * len. Passing tones only on the off sixteenths.
  function degreeFor(style, k, step, r1, r2, r3) {
    if (step % 2 && r1 < style.passing) return k.len + k.passing[Math.floor(r2 * k.passing.length)];
    if (r3 < style.octave) return 2 * k.len;
    let x = r2 * (style.tones[0] + style.tones[1] + style.tones[2]), i = 0;
    while (i < 2 && x >= style.tones[i]) x -= style.tones[i++];
    return k.len + k.chord[i];
  }
  // A slide only makes sense into a note on the very next step.
  const trimSlides = p => p.forEach((s, i) => { if (s && s.slide && !p[i + 1]) s.slide = false; });

  // Returns a new pattern, or null when both locks are on and there is something to keep.
  function generate({style: key, seed, density, scale, current, lockNotes, lockRhythm}) {
    const style = STYLES[key], k = tonesOf(scale), rand = random(seed);
    const old = current && current.some(Boolean) ? current : null;
    if (old && lockNotes && lockRhythm) return null;
    // The same number of draws per step, so density never changes the pitch of a step.
    const draws = Array.from({length:16}, () => Array.from({length:6}, rand));
    const keepRhythm = old && lockRhythm, kept = old && lockNotes ? old.filter(Boolean).map(s => s.d) : null;
    const p = SP_BASS.emptyPattern();
    let count = 0;
    for (let i = 0; i < 16; i++) {
      const w = style.hits[i] || 0, [hit, pass, pick, oct, acc, slide] = draws[i];
      if (keepRhythm ? !old[i] : !(w === 1 || hit < w * 2 * density)) continue;
      const d = kept ? kept[count % kept.length] : count === 0 ? k.len : degreeFor(style, k, i, pass, pick, oct);
      p[i] = keepRhythm ? {d, acc: old[i].acc, slide: old[i].slide}
        : {d, acc: acc < (style.accents.includes(i) ? .85 : .08), slide: slide < style.slide};
      count++;
    }
    if (!keepRhythm) trimSlides(p);
    return p;
  }

  // A small change: about a quarter of the notes move or get a new pitch. The first note stays.
  function mutate({style: key, seed, scale, current, lockNotes, lockRhythm}) {
    if (!current.some(Boolean) || (lockNotes && lockRhythm)) return null;
    const style = STYLES[key], k = tonesOf(scale), rand = random(seed);
    const p = current.map(s => s && {...s});
    const hits = p.map((s, i) => s ? i : -1).filter(i => i >= 0), first = hits[0];
    const rest = hits.slice(1).map(i => [rand(), i]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    let todo = Math.max(1, Math.round(hits.length * .25));
    for (const i of rest) {
      if (!todo) break;
      // Free steps of the style with the same parity, so passing tones stay on weak steps.
      const free = Object.keys(style.hits).map(Number).filter(j => j > first && !p[j] && !current[j] && j % 2 === i % 2);
      if (!lockRhythm && free.length && (lockNotes || rand() < .35)) {
        p[free[Math.floor(rand() * free.length)]] = p[i]; p[i] = null; todo--;
      } else if (!lockNotes) {
        let d = p[i].d;
        for (let n = 0; n < 20 && d === p[i].d; n++) d = degreeFor(style, k, i, rand(), rand(), rand());
        if (d === p[i].d) d = d === k.len ? k.len + k.chord[2] : k.len;
        p[i].d = d; todo--;
      }
    }
    if (!lockRhythm) trimSlides(p);
    return p;
  }

  /* ---- controls in the bass tab ---- */
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const button = (idName, text, onClick) => { const b = el('button', 'sm-btn', text); b.type = 'button'; b.id = idName; b.addEventListener('click', onClick); return b; };
  const newSeed = () => 1 + Math.floor(Math.random() * 9999);

  const row = el('div', 'bass-bar bass-dice');
  const style = el('select'); style.id = 'bassStyle'; style.setAttribute('aria-label', 'سبک تاس');
  Object.keys(STYLES).forEach(key => { const o = el('option', '', STYLES[key].name); o.value = key; style.append(o); });
  const dice = button('bassDiceBtn', '🎲 تاس', () => roll({seed: newSeed()}));
  const mut = button('bassMutateBtn', 'تغییر', () => roll({seed: newSeed()}, {change: true}));
  const sound = button('bassSoundBtn', '↺ صدا', () => roll({}, {sound: true, notes: false}));
  const seed = el('input'); seed.type = 'number'; seed.id = 'bassSeed'; seed.min = 1; seed.max = 9999; seed.setAttribute('aria-label', 'شماره‌ی تاس (seed)'); seed.title = 'seed';
  const densityLab = el('label', 'bass-density', 'تراکم');
  const density = el('input'); density.type = 'range'; density.id = 'bassDensity'; density.min = 0; density.max = 100; density.step = 5;
  densityLab.append(density);
  mut.title = 'تغییر کوچک: حدود یک‌چهارم نت‌ها'; sound.title = 'صدای پیش‌فرض این سبک';
  const lockN = button('bassLockNotes', '🔒نت', () => toggle('lockNotes'));
  const lockR = button('bassLockRhythm', '🔒ریتم', () => toggle('lockRhythm'));
  lockN.title = 'قفل نت'; lockR.title = 'قفل ریتم';
  row.append(style, dice, mut, sound, densityLab, seed, lockN, lockR);
  document.querySelector('.bass-pane .bass-bar').after(row);

  function toggle(flag) { S.bass.dice[flag] = !S.bass.dice[flag]; render(); saveState(); }
  style.addEventListener('change', () => roll({style: style.value, seed: newSeed()}, {sound: true}));
  seed.addEventListener('change', () => roll({seed: Math.max(1, Math.min(9999, Math.round(+seed.value) || 1))}));
  density.addEventListener('change', () => roll({density: density.value / 100}));

  // While playing, the result waits for the next bar. A later press replaces a waiting one.
  function roll(settings, {sound: withSound = false, notes = true, change = false} = {}) {
    const b = S.bass, o = {...b.dice, ...settings};
    const waiting = S.bassPresetNext && S.bassPresetNext.dice ? S.bassPresetNext : null;
    const pat = waiting ? waiting.pat : S.bassNext != null ? S.bassNext : b.pat;
    let pattern = waiting && waiting.pattern;
    if (notes) {
      const args = {...o, scale: b.scale, current: pattern || b.patterns[pat]};
      const made = change ? mutate(args) : generate(args);
      if (made) pattern = made;
      else if (!withSound) { b.dice = o; render(); saveState(); return toast(o.lockNotes && o.lockRhythm ? 'هر دو قفل روشن است' : 'الگو خالی است؛ اول «تاس»'); }
    }
    pushUndo(); // before the settings change, so undo brings the old seed back
    b.dice = o;
    const job = {dice: true, pat, pattern, sound: withSound || (waiting && waiting.sound) ? o.style : null};
    if (S.playing) { S.bassPresetNext = job; render(); saveState(); return toast('بیس از میزان بعد'); }
    apply(job);
  }
  function apply(job) {
    if (job.sound) Object.assign(S.bass, SP_PRESETS.BASS[STYLES[job.sound].preset].sound, {on: true});
    if (job.pattern) S.bass.patterns[job.pat] = job.pattern;
    bassUpdate(); SP_BASS_UI.render(); SP_BASS_UI.knobs(); saveState();
  }

  function render() {
    const o = S.bass.dice;
    style.value = o.style; seed.value = o.seed; density.value = Math.round(o.density * 100);
    for (const [b, on] of [[lockN, o.lockNotes], [lockR, o.lockRhythm]]) { b.classList.toggle('lit', on); b.setAttribute('aria-pressed', on); }
  }
  render();
  return {generate, mutate, apply, render, STYLES};
})();
