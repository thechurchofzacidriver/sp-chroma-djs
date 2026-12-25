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
  const strip = el('div', 'live-strip'); strip.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 16; i++) strip.append(el('i'));
  SP_STAGE.onStep.push(s => { if (!view.hidden) [...strip.children].forEach((e, i) => e.classList.toggle('on', i === s)); });
  const show = button('liveShow', '', '✦ نمایش', () => { const on = view.classList.toggle('show'); show.classList.toggle('lit', on); show.setAttribute('aria-pressed', on); });
  show.title = 'فقط نور و سه پد بزرگ؛ برای وقتی که دورت جمع شده‌اند';
  const head = el('div', 'live-head');
  head.append(button('liveClose', '', '✕ خروج', () => open(false)), mirror('playBtn', null, 'tb-play'), mirror('stopBtn', '■'), bpm, strip, status, show, beat, mirror('lockBtn'));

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
    mirror('trDrop', '● BOOM', 'live-big'), mirror('trSweep', '≈ SWEEP', 'live-big'));
  const holds = group('Hold: افکت تا وقتی انگشتت روی دکمه است', 'live-holds', hold('lpf'), hold('hpf'), hold('echo'));

  const knobs = el('div', 'live-knobs');
  const rates = group('سرعت wobble', 'live-rates', ...SP_BASS.WOBBLE.map(([label], i) =>
    button('liveRate' + i, '', label, () => { S.bass.wobRate = i; bassUpdate(); saveState(); paint(); })));

  const scenes = group('Scene', '', ...[1,2,3,4].map(i => mirror('scene' + i, String(i), 'scene-btn')));
  const drums = group('درام', '', ...['A','B','C','D'].map((n, i) => button('livePat' + i, '', n, () => { SP_PERF.selectPattern(i); paint(); })));
  const chords = group('آکورد', '', mirror('chordPowerBtn', 'روشن'), ...[1,2,3,4].map(i => mirror('chordChip' + i, String(i))));
  const mutes = group('ترک‌ها: بزن تا سر میزان قطع یا وصل شود', 'live-mutes', ...Array.from({length:16}, (_, i) => button('liveMute' + i, '', '', () => { SP_PERF.toggleMute(i); paint(); })));

  // A button that works while it is held, by pointer or by keyboard focus.
  const held = (idName, text, set) => {
    const b = button(idName, 'live-big', text);
    b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch(x) {} set(true); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, () => set(false));
    return b;
  };
  moves.children[1].after(...[4,8].map(bars => button('liveBuild' + bars, 'live-big', 'BUILD ' + bars, () => SP_LIVE_FX.startBuild(bars))),
        button('liveDrop', 'live-big', '⤓ DROP', () => SP_LIVE_FX.drop()));
  holds.append(...[8,16].map(d => held('liveRepeat' + d, 'STUT 1/' + d, on => SP_LIVE_FX.repeat(d, on))));
  const LAYER_NAMES = {drone:'Drone', wind:'باد', vinyl:'خش vinyl'};
  const air = group('اتمسفر', 'live-air', ...Object.entries(LAYER_NAMES).map(([key, label]) =>
    button('liveLayer-' + key, '', label, () => SP_LIVE_FX.layer(key).then(paint))));

  /* XY pads: one finger each, so two or three can move together. x and y run from 0 to 1, y upwards.
     `rest` is where a pad returns when the finger leaves, unless its "hold" button is on. */
  const pads = [];
  const HOLD_TIP = 'Hold روشن: انگشت را که برداری، افکت همان‌جا می‌ماند. خاموش: افکت به حالت عادی برمی‌گردد.';
  function xy(idName, kind, title, labels, {get, set, rest}) {
    const box = el('div', 'live-xy'), hold = rest && button(idName + 'Hold', 'live-xy-hold', 'Hold');
    if (hold) { hold.title = HOLD_TIP; hold.setAttribute('aria-pressed', 'false'); }
    box.id = idName; box.setAttribute('role', 'group'); box.setAttribute('aria-label', title);
    box.append(el('b', '', title), el('span', 'live-x', labels[0]), el('span', 'live-y', labels[1]));
    const skin = SP_STAGE.addPad(box, kind, get);
    const pad = {finger: null, back: null};
    const move = e => {
      const r = box.getBoundingClientRect(), at = v => Math.max(0, Math.min(1, v));
      set(at((e.clientX - r.left) / r.width), at((r.bottom - e.clientY) / r.height));
    };
    pad.home = () => { if (pad.back) { set(...pad.back); pad.back = null; } };
    pad.release = () => {
      pad.finger = null; box.classList.remove('held'); skin.hold(false);
      if (!(hold && hold.classList.contains('lit'))) pad.home();
      saveState();
    };
    pad.close = () => { if (pad.finger !== null) pad.release(); if (hold) { hold.classList.remove('lit'); hold.setAttribute('aria-pressed', 'false'); } pad.home(); };
    box.addEventListener('pointerdown', e => {
      if (e.target === hold || pad.finger !== null) return;
      e.preventDefault(); try { box.setPointerCapture(e.pointerId); } catch(x) {}
      pad.finger = e.pointerId; box.classList.add('held'); skin.hold(true);
      if (rest && !pad.back) pad.back = rest();
      move(e);
    });
    box.addEventListener('pointermove', e => { if (e.pointerId === pad.finger) move(e); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(ev, e => { if (e.pointerId === pad.finger) pad.release(); });
    if (hold) {
      hold.addEventListener('click', () => {
        const on = hold.classList.toggle('lit'); hold.setAttribute('aria-pressed', on);
        if (!on && pad.finger === null) pad.home();
        toast(on ? 'Hold روشن: افکت بعد از برداشتن انگشت می‌ماند' : 'Hold خاموش: افکت به حالت عادی برمی‌گردد'); // touch screens have no tooltip
      });
      box.append(hold);
    }
    pads.push(pad);
    return box;
  }
  const bassTone = (key, v) => { S.bass[key] = +v.toFixed(3); };
  const xyRow = el('div', 'live-xys');
  xyRow.append(
    xy('xyMix', 'mix', 'میکس', ['◀ LPF · HPF ▶', 'echo ▲'], {get: () => [SP_LIVE_FX.dj, SP_LIVE_FX.echo],
      set: (x, y) => { SP_LIVE_FX.setDj(x); SP_LIVE_FX.setEcho(y); }, rest: () => [0.5, 0]}),
    xy('xyBass', 'bass', 'بیس', ['فیلتر ▶', 'wobble ▲'], {get: () => [S.bass.cutoff, S.bass.wob],
      set: (x, y) => { bassTone('cutoff', x); bassTone('wob', y < 0.04 ? 0 : y); bassUpdate(); }}),
    xy('xyPeak', 'peak', 'اوج', ['تنش ▶', 'فضا ▲'], {get: () => [SP_LIVE_FX.tension, SP_LIVE_FX.air],
      set: (x, y) => { SP_LIVE_FX.setTension(x < 0.04 ? 0 : x); SP_LIVE_FX.setAir(y); }, rest: () => [0, 0]}));

  const low = el('div', 'live-row'); low.append(scenes, drums, chords, rates, air);
  const action = el('div', 'live-action'); action.append(moves, holds);
  view.append(head, xyRow, bass, action, knobs, low, mutes);
  bass.querySelectorAll('.live-pad').forEach((b, i) => { for (const e of [b, id('bassChip' + (i + 1))]) e.style.setProperty('--c', SP_STAGE.LIGHTS[i][0]); });
  document.body.append(view);

  id('trDrop').addEventListener('click', SP_STAGE.drop);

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

  window.__spMountKnob(knobs, {key:'live-tension', controlId:'live-tension', label:'تنش', col:'#FF4D6D', defNorm:0,
    getNorm: () => SP_LIVE_FX.tension, setNorm: v => SP_LIVE_FX.setTension(v), fmtNorm: v => Math.round(v * 100) + '%'});
  window.__spMountKnob(knobs, {key:'live-air', controlId:'live-air', label:'بلندی بافت', col:'#93ddff', defNorm:0.5,
    getNorm: () => SP_LIVE_FX.level, setNorm: v => SP_LIVE_FX.setLevel(v), fmtNorm: v => Math.round(v * 100) + '%'});

  let shown = '', shownTension = -1;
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
    const build = SP_LIVE_FX.building;
    for (const bars of [4,8]) {
      const b = id('liveBuild' + bars), mine = build && build.bars === bars;
      b.classList.toggle('lit', !!mine && build.bar >= 0);
      b.classList.toggle('queued', !!mine && build.bar < 0);
    }
    id('liveDrop').classList.toggle('queued', SP_LIVE_FX.dropping);
    for (const d of [8,16]) id('liveRepeat' + d).classList.toggle('held', SP_LIVE_FX.repeating === d);
    for (const key in LAYER_NAMES) id('liveLayer-' + key).classList.toggle('lit', SP_LIVE_FX.layerOn(key));
    SP_LIVE_FX.follow();
    if (SP_LIVE_FX.tension !== shownTension) { shownTension = SP_LIVE_FX.tension; window.__spKnobs['live-tension'].sync(); }
    // Knobs follow changes made elsewhere (scenes, presets, MIDI).
    const now = KNOBS.map(k => k[3].get()).join();
    if (now !== shown) { shown = now; KNOBS.forEach(k => window.__spKnobs['live-' + k[0]].sync()); }
  }

  let timer = 0;
  function open(on) {
    view.hidden = !on;
    clearInterval(timer);
    if (on) { SP_STAGE.setMode('live', view); shown = ''; shownTension = -1; paint(); timer = setInterval(paint, 100); }
    else {
      SP_STAGE.setMode('studio', document.body);
      pads.forEach(p => p.close());
      for (const kind of ['lpf','hpf','echo']) SP_PERF.hold(kind, false);
      for (const d of [8,16]) SP_LIVE_FX.repeat(d, false);
    }
  }
  const enter = button('liveBtn', 'live-enter', '🎚 زنده', () => open(true));
  id('lockBtn').before(enter);
  window.addEventListener('keydown', e => { if (e.code === 'Escape' && !view.hidden) open(false); });
  SP_STAGE.start();
  return {open, paint};
})();
