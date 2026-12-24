'use strict';
/* Full-screen performance view. Most buttons press the existing controls, so both views always agree. */
window.SP_LIVE = (() => {
  const id = x => document.getElementById(x);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const button = (idName, cls, text, onClick) => { const b = el('button', 'hw-btn ' + cls, text); b.type = 'button'; if (idName) b.id = idName; if (onClick) b.addEventListener('click', onClick); return b; };
  const mirrors = [];
  // A copy of a button elsewhere: same action, same state.
  function mirror(target, text, cls = '') {
    const b = button('live-' + target, cls, text || '', () => id(target).click());
    mirrors.push({b, target, text});
    return b;
  }
  const group = (label, cls, ...items) => { const g = el('div', 'live-grp ' + (cls || '')); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label); g.append(el('span', 'live-lab', label), ...items); return g; };

  const view = el('div', 'live-view'); view.id = 'liveView'; view.hidden = true;
  const status = el('span', 'live-status'); status.setAttribute('aria-live', 'polite');
  const bpm = el('b', 'live-bpm');
  const beat = button('beatLockBtn', '', '', () => { S.beatLock = !S.beatLock; paint(); toast(S.beatLock ? 'بیت و tempo با سبک، صحنه و تاس عوض نمی‌شوند' : 'قفل بیت باز شد'); });
  const head = el('div', 'live-head');
  head.append(button('liveClose', '', '✕ خروج', () => open(false)), mirror('playBtn', null, 'tb-play'), mirror('stopBtn', '■'), bpm, status, beat, mirror('lockBtn'));

  const bassMute = button('liveBassMute', '', '', () => {
    S.bass.on = !S.bass.on; if (!S.bass.on) bassStop();
    SP_BASS_UI.render(); bassUpdate(); saveState(); paint();
  });
  const bass = group('بیس‌لاین', 'live-pads', ...[1,2,3,4,5,6,7,8].map(i => mirror('bassChip' + i, String(i), 'live-pad')), bassMute);

  const hold = kind => {
    const b = button('live-hold-' + kind, 'live-big', kind.toUpperCase());
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch(x) {} SP_PERF.hold(kind, true); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => SP_PERF.hold(kind, false));
    return b;
  };
  const moves = group('اوج و فرود', 'live-moves', mirror('breakBtn', null, 'live-big'), mirror('trRiser', '▲ RISER', 'live-big'),
    mirror('trDrop', '● BOOM', 'live-big'), mirror('trSweep', '≈ SWEEP', 'live-big'), hold('lpf'), hold('hpf'), hold('echo'));

  const knobs = el('div', 'live-knobs');
  const rates = group('سرعت wobble', 'live-rates', ...SP_BASS.WOBBLE.map(([label], i) =>
    button('liveRate' + i, '', label, () => { S.bass.wobRate = i; bassUpdate(); saveState(); paint(); })));

  const scenes = group('Scene', '', ...[1,2,3,4].map(i => mirror('scene' + i, String(i), 'scene-btn')));
  const drums = group('درام', '', ...['A','B','C','D'].map((n, i) => button('livePat' + i, '', n, () => { SP_PERF.selectPattern(i); paint(); })));
  const chords = group('آکورد', '', mirror('chordPowerBtn', 'روشن'), ...[1,2,3,4].map(i => mirror('chordChip' + i, String(i))));
  const mutes = group('ترک‌ها: بزن تا سر میزان قطع یا وصل شود', 'live-mutes', ...Array.from({length:16}, (_, i) => button('liveMute' + i, '', '', () => { SP_PERF.toggleMute(i); paint(); })));

  const low = el('div', 'live-row'); low.append(scenes, drums, chords);
  view.append(head, bass, moves, knobs, rates, low, mutes);
  document.body.append(view);

  const macro = key => ({get: () => window.__spGetMacro(key), set: n => window.__spSetMacro(key, n)});
  const tone = key => ({get: () => S.bass[key], set: n => { S.bass[key] = +n.toFixed(3); bassUpdate(); }});
  const KNOBS = [
    ['cutoff','فیلتر','#22D3EE', tone('cutoff')], ['reso','رزونانس','#A78BFA', tone('reso')], ['env','انولوپ','#FFB020', tone('env')],
    ['drive','درایو','#FF4D6D', tone('drive')], ['wob','wobble','#7ff0ff', tone('wob')], ['sub','sub','#96f0c8', tone('sub')],
    ['pump','پمپ','#ffb8a0', macro('pump')], ['space','فضا','#93ddff', macro('space')]
  ];
  const defaults = SP_BASS.defaults();
  KNOBS.forEach(([key, label, col, io]) => window.__spMountKnob(knobs, {
    key: 'live-' + key, controlId: 'live-' + key, label, col, defNorm: defaults[key] ?? 0,
    getNorm: io.get, setNorm: io.set, onCommit: () => saveState(), fmtNorm: n => Math.round(n * 100) + '%'
  }));

  let shown = '';
  function paint() {
    if (view.hidden) return;
    for (const {b, target, text} of mirrors) {
      const t = id(target); if (!t) continue;
      for (const c of ['active','queued','lit','filled','held']) b.classList.toggle(c, t.classList.contains(c));
      if (!text) b.textContent = t.textContent;
    }
    bpm.textContent = S.bpm + ' BPM';
    status.textContent = id('status').textContent;
    beat.textContent = S.beatLock ? '🥁 بیت قفل است' : '🥁 قفل بیت';
    beat.classList.toggle('lit', !!S.beatLock);
    bassMute.textContent = S.bass.on ? 'قطع بیس' : 'بیس قطع است';
    bassMute.classList.toggle('lit', !S.bass.on);
    for (const kind of ['lpf','hpf','echo']) id('live-hold-' + kind).classList.toggle('held', id('hold-' + kind).classList.contains('held'));
    SP_BASS.WOBBLE.forEach((_, i) => id('liveRate' + i).classList.toggle('lit', S.bass.wobRate === i));
    for (let i = 0; i < 4; i++) { id('livePat' + i).classList.toggle('active', S.pat === i); id('livePat' + i).classList.toggle('queued', S.patNext === i); }
    for (let i = 0; i < 16; i++) {
      const b = id('liveMute' + i), s = S.slots[i];
      b.textContent = s ? s.name : '—';
      b.classList.toggle('muted', !!(s && s.mute));
      b.classList.toggle('queued', S.muteNext.has(i));
    }
    // Knobs follow changes made elsewhere (scenes, presets, MIDI).
    const now = KNOBS.map(k => k[3].get()).join();
    if (now !== shown) { shown = now; KNOBS.forEach(k => window.__spKnobs['live-' + k[0]].sync()); }
  }

  let timer = 0;
  function open(on) {
    view.hidden = !on;
    clearInterval(timer);
    if (on) { shown = ''; paint(); timer = setInterval(paint, 100); }
    else for (const kind of ['lpf','hpf','echo']) SP_PERF.hold(kind, false);
  }
  const enter = button('liveBtn', 'live-enter', '🎚 زنده', () => open(true));
  id('lockBtn').before(enter);
  window.addEventListener('keydown', e => { if (e.code === 'Escape' && !view.hidden) open(false); });
  return {open, paint};
})();
