'use strict';
/* Live performance: lock, scenes, bar-quantized changes, hold FX, MIDI learn, output recording, tap tempo. */
window.SP_PERF = (() => {
  const id = x => document.getElementById(x);
  const SCENE_KEY = 'sp_chroma_scenes_v1', MIDI_KEY = 'sp_chroma_midi_v1';
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch(e) { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch(e) {} };
  const laterAt = t => Math.max(0, S.ctx ? (t - S.ctx.currentTime) * 1000 : 0);

  /* ---- scenes and drum pattern, both switching on the bar ---- */
  let scenes = read(SCENE_KEY, [null, null, null, null]), saving = false, current = -1;
  const snapshot = () => JSON.parse(JSON.stringify({bpm:S.bpm, swing:S.swing, params:S.params, pat:S.pat,
    patterns:S.patterns, pads:S.slots.map(clonePadSnap), bass:S.bass, chords:S.chords, genre:S.curGenre || null}));
  function applyData(scene) {
    const s = JSON.parse(JSON.stringify(scene));
    // Beat lock: the drum patterns and tempo stay, everything else follows the scene.
    if (S.beatLock) Object.assign(s, {bpm:S.bpm, swing:S.swing, pat:S.pat, patterns:S.patterns, genre:S.curGenre});
    if (s.preset) s.pads.forEach((pad, i) => { resetPad(i); if (S.slots[i].user) s.pads[i] = null; });
    S.bpm = s.bpm; S.swing = s.swing; S.pat = s.pat; S.patterns = s.patterns; S.curGenre = s.genre;
    S.bass = SP_BASS.normalize(s.bass); S.bassNext = null;
    // Scenes without chords (presets, older saves) switch the pad off but keep your progressions.
    S.chords = SP_CHORD.normalize(s.chords || {progs: S.chords.progs}); S.chordNext = null; S.chordBar = 0;
    if (!S.chords.on) chordStop(); S.patNext = null;
    delete S.params.mx; Object.assign(S.params, s.params);
    s.pads.forEach((pad, i) => {
      if (!pad || !S.slots[i]) return;
      Object.assign(S.slots[i], pad); S.slots[i].bufPP = null;
      updatePitchFromStFine(S.slots[i]); updateStartEndFromNorm(S.slots[i]);
    });
  }
  function applyScreen() {
    id('swingRange').value = Math.round(S.swing * 100);
    id('tempoFader').value = S.bpm; id('dspBpm').textContent = S.bpm;
    if (GENRES[S.curGenre]) id('genreSelect').value = S.curGenre;
    refreshAll(); applyParams(); syncVisualControls(); SP_BASS_UI.render(); SP_CHORD_UI.render(); SP_CHORD_UI.knobs(); paint(); saveState();
  }
  function recall(i) {
    if (!scenes[i]) return toast('این Scene خالی است');
    current = i;
    queue(scenes[i], i);
  }
  function queue(data, index) {
    if (S.playing) { S.sceneNext = {data, index}; S.bassPresetNext = null; S.muteNext.clear(); showMutes(); paint(); return; } // the scene wins over a waiting bass change
    pushUndo(); applyData(data); applyScreen();
  }
  function playScene(data, name) {
    current = -1; queue(data, -1);
    toast(name + (S.playing ? ' از میزان بعد' : ''));
  }
  function fillScenes(list, name) {
    if (locked) return toast('اول قفل را باز کنید');
    if (scenes.some(Boolean) && !confirm('چهار Scene ذخیره‌شده با ' + name + ' جایگزین شوند؟')) return;
    scenes = JSON.parse(JSON.stringify(list)); write(SCENE_KEY, scenes); current = -1; paint();
    toast(name + ' در Scene 1 تا 4 قرار گرفت');
  }
  function scene(i) {
    if (saving) {
      scenes[i] = snapshot(); write(SCENE_KEY, scenes); saving = false; current = i; paint();
      return toast('Scene ' + (i + 1) + ' ذخیره شد');
    }
    recall(i);
  }
  function selectPattern(i) {
    if (S.playing && !S.song && i !== S.pat) S.patNext = i;
    else { S.pat = i; S.patNext = null; }
    refreshAll();
  }
  /* ---- track mute: waits for the bar while playing ---- */
  const showMutes = () => { refreshPads(); renderDrumMatrix(); };
  function toggleMute(i) {
    const slot = S.slots[i];
    if (!slot) return;
    if (S.playing) {
      const want = !(S.muteNext.has(i) ? S.muteNext.get(i) : slot.mute);
      if (want === !!slot.mute) S.muteNext.delete(i);
      else { S.muteNext.set(i, want); toast(slot.name + (want ? ' از میزان بعد قطع می‌شود' : ' از میزان بعد برمی‌گردد')); }
    } else { slot.mute = !slot.mute; saveState(); }
    showMutes();
  }
  function applyMutes() {
    if (!S.muteNext.size) return false;
    S.muteNext.forEach((on, i) => { if (S.slots[i]) S.slots[i].mute = on; });
    S.muteNext.clear(); saveState();
    return true;
  }
  /* ---- break / drop: kick, sub and bass leave on a bar and come back on a bar ---- */
  function toggleBreak() {
    if (!S.playing) return toast('بریک هنگام پخش کار می‌کند');
    const want = !(S.brkNext == null ? S.brk : S.brkNext);
    S.brkNext = want === !!S.brk ? null : want;
    paint();
    if (S.brkNext != null) toast(want ? 'بریک از میزان بعد' : 'دراپ از میزان بعد');
  }
  const clearBreak = () => { S.brk = false; S.brkNext = null; };
  // Called by the scheduler right before the first step of a bar is scheduled.
  function barStart(t) {
    if (S.brkNext != null) { S.brk = S.brkNext; S.brkNext = null; setTimeout(paint, laterAt(t)); }
    SP_LIVE_FX.barStart(t);
    if (S.sceneNext) {
      const next = S.sceneNext; S.sceneNext = null;
      pushUndo(); applyData(next.data); setTimeout(applyScreen, laterAt(t));
    }
    if (S.bassPresetNext) { const key = S.bassPresetNext; S.bassPresetNext = null; SP_PRESETS.applyBassNow(key); }
    if (applyMutes()) setTimeout(showMutes, laterAt(t)); // after a scene, so the later tap wins
    if (S.patNext != null) { S.pat = S.patNext; S.patNext = null; setTimeout(refreshAll, laterAt(t)); }
  }
  function stopped() {
    SP_LIVE_FX.reset(); clearBreak(); paint();
    if (S.sceneNext) { const next = S.sceneNext; S.sceneNext = null; applyData(next.data); applyScreen(); }
    if (S.bassPresetNext) { const key = S.bassPresetNext; S.bassPresetNext = null; SP_PRESETS.applyBassNow(key); }
    if (applyMutes()) showMutes();
    if (S.patNext != null) { S.pat = S.patNext; S.patNext = null; refreshAll(); }
  }

  /* ---- hold effects: nothing is stored, releasing always returns ---- */
  const held = new Set();
  function connect() {
    const c = S.ctx;
    S.perfLp = c.createBiquadFilter(); S.perfLp.type = 'lowpass'; S.perfLp.frequency.value = 20000;
    S.perfHp = c.createBiquadFilter(); S.perfHp.type = 'highpass'; S.perfHp.frequency.value = 10;
    S.perfLp.Q.value = S.perfHp.Q.value = 3;
    S.spkHpf.connect(S.perfLp); S.perfLp.connect(S.perfHp);
    S.echoSend = c.createGain(); S.echoSend.gain.value = 0;
    S.echo = c.createDelay(2); const fb = c.createGain(); fb.gain.value = 0.6;
    S.flt.connect(S.echoSend); S.echoSend.connect(S.echo); S.echo.connect(fb); fb.connect(S.echo); S.echo.connect(S.perfLp);
    // The bass gets its own share of the shared reverb, without the lowest octave.
    const cut = c.createBiquadFilter(); cut.type = 'highpass'; cut.frequency.value = 110;
    S.duckBass.connect(cut); cut.connect(S.rev);
    SP_LIVE_FX.connect(S.perfHp, S.lim);
  }
  const ramp = (param, to, sec) => {
    const t = S.ctx.currentTime, from = Math.max(10, param.value);
    param.cancelScheduledValues(t); param.setValueAtTime(from, t); param.exponentialRampToValueAtTime(to, t + sec);
  };
  async function hold(kind, on) {
    if (on === held.has(kind)) return;
    on ? held.add(kind) : held.delete(kind);
    id('hold-' + kind).classList.toggle('held', on);
    if (!S.on) { if (!on) return; await powerOn(); if (!held.has(kind)) return; }
    if (kind === 'lpf') ramp(S.perfLp.frequency, on ? 260 : 20000, on ? 0.7 : 0.12);
    if (kind === 'hpf') ramp(S.perfHp.frequency, on ? 1600 : 10, on ? 0.7 : 0.12);
    if (kind === 'echo') {
      S.echo.delayTime.value = Math.min(1.8, 60 / S.bpm * 0.75);
      S.echoSend.gain.setTargetAtTime(on ? 0.85 : 0, S.ctx.currentTime, 0.01);
    }
  }
  const releaseAll = () => [...held].forEach(k => hold(k, false));

  /* ---- performance lock ---- */
  const LOCKED = '#soundPanel,#steps,#drumMatrix,.bass-grid,.chord-grid,.bass-bar select,.bass-bar input,.bass-bar .sm-btn,.bass-knobs,#clrPatBtn,' +
    '#randBeatBtn,#randVibeBtn,#euclidBtn,#genreSelect,#genreRibbon,.tb-bpm,#tapBtn,#swingRange,#v2UndoBtn,#v2RedoBtn,' +
    '#menuBtn,#recBtn,#sceneSaveBtn,#midiLearnBtn';
  let locked = false;
  function setLock(on) {
    locked = on;
    document.querySelectorAll(LOCKED).forEach(e => { e.inert = on; e.classList.toggle('perf-locked', on); });
    if (on) {
      saving = false; setLearn(false);
      S.rec = false; uiTransport();
    }
    paint();
  }

  /* ---- MIDI ---- */
  let map = read(MIDI_KEY, {}), learning = false, target = null, access = null;
  async function connectMidi() {
    if (!navigator.requestMIDIAccess) { toast('این مرورگر Web MIDI ندارد'); return false; }
    if (!S.on) await powerOn();
    try { access = access || await navigator.requestMIDIAccess(); } catch(e) { toast('دسترسی MIDI رد شد'); return false; }
    const listen = () => access.inputs.forEach(input => { input.onmidimessage = e => message(e.data); });
    access.onstatechange = listen; listen();
    id('midiBtn').classList.add('lit');
    toast(access.inputs.size ? 'MIDI وصل شد (پدها: نت 36 تا 51)' : 'MIDI آماده است؛ دستگاهی پیدا نشد');
    return true;
  }
  function message([status, num, value]) {
    const type = status & 0xf0;
    if (type !== 0x90 && type !== 0x80 && type !== 0xb0) return;
    const v = type === 0x80 ? 0 : value;
    const key = (type === 0xb0 ? 'cc' : 'note') + ':' + (status & 15) + ':' + num;
    if (learning && target) {
      if (!v) return;
      for (const k in map) if (map[k] === target) delete map[k];
      map[key] = target; write(MIDI_KEY, map); toast('وصل شد: ' + target); target = null; return;
    }
    if (map[key]) return act(map[key], v);
    if (type === 0x90 && v > 0 && num >= 36 && num < 52) trigger(num - 36, v / 127);
  }
  function act(name, v) {
    const [kind, what] = name.split('|');
    if (kind === 'hold') return hold(what, v > 0);
    if (kind === 'click') { const e = id(what); if (v > 0 && e && !e.closest('[inert]')) e.click(); return; }
    const knob = window.__spKnobs && window.__spKnobs[what];
    if (knob && !knob.element.closest('[inert]')) knob.set(v / 127);
  }
  function setLearn(on) {
    learning = on; target = null;
    id('midiLearnBtn').classList.toggle('lit', on);
    document.body.classList.toggle('midi-learning', on);
  }
  document.addEventListener('pointerdown', e => {
    if (!learning) return;
    const knob = e.target.closest('[data-midi]'), h = e.target.closest('.hold-btn'), b = e.target.closest('.scene-btn,#breakBtn,#playBtn,#stopBtn,#chordPowerBtn,.chord-chip,.bass-chips .pat-chip');
    target = knob ? 'knob|' + knob.dataset.midi : h ? 'hold|' + h.id.slice(5) : b ? 'click|' + b.id : target;
    if (target) toast('حالا ناب یا دکمه‌ی کنترلر را تکان دهید');
  }, true);

  /* ---- record the master output to a file ---- */
  let recorder = null, clock = 0;
  async function toggleFile() {
    if (recorder) return recorder.stop();
    if (!window.MediaRecorder) return toast('این مرورگر ضبط صدا ندارد');
    if (!S.on) await powerOn();
    const out = S.ctx.createMediaStreamDestination(); S.analyser.connect(out);
    const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    const chunks = [], started = Date.now(), button = id('fileRecBtn');
    recorder = new MediaRecorder(out.stream, type ? {mimeType:type, audioBitsPerSecond:256000} : {});
    recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      clearInterval(clock); try { S.analyser.disconnect(out); } catch(e) {}
      const blob = new Blob(chunks, {type:recorder.mimeType});
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'sp-chroma-live.' + (recorder.mimeType.includes('mp4') ? 'm4a' : recorder.mimeType.includes('ogg') ? 'ogg' : 'webm');
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      recorder = null; button.classList.remove('lit-rec'); button.textContent = '⏺ ضبط فایل';
      api.lastRecording = blob.size; toast('فایل ضبط دانلود شد');
    };
    recorder.start(1000); button.classList.add('lit-rec'); button.textContent = '■ 0:00';
    clock = setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      button.textContent = '■ ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    }, 500);
  }

  /* ---- tap tempo ---- */
  let taps = [];
  function tap(now = performance.now()) {
    if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
    taps.push(now); taps = taps.slice(-5);
    if (taps.length < 2) return;
    S.bpm = Math.round(clamp(60000 * (taps.length - 1) / (now - taps[0]), 60, 170));
    id('tempoFader').value = S.bpm; id('dspBpm').textContent = S.bpm; applyParams(); saveState();
  }

  /* ---- bar above the workspace ---- */
  function paint() {
    document.querySelectorAll('.scene-btn').forEach((b, i) => {
      b.classList.toggle('filled', !!scenes[i]);
      b.classList.toggle('lit', i === current);
      b.classList.toggle('queued', !!S.sceneNext && i === S.sceneNext.index);
    });
    id('sceneSaveBtn').classList.toggle('lit', saving);
    const brk = id('breakBtn');
    brk.classList.toggle('lit', !!S.brk);
    brk.classList.toggle('queued', S.brkNext != null);
    brk.setAttribute('aria-pressed', !!S.brk);
    brk.textContent = S.brk ? '⤓ دراپ' : '✂ بریک';
    id('lockBtn').classList.toggle('lit', locked);
    id('lockBtn').textContent = locked ? '🔒 قفل است' : '🔓 قفل اجرا';
  }
  function reset() { releaseAll(); SP_LIVE_FX.reset(); S.sceneNext = null; S.bassPresetNext = null; S.patNext = null; S.muteNext.clear(); clearBreak(); current = -1; paint(); }
  function wire() {
    document.querySelectorAll('.scene-btn').forEach((b, i) => b.addEventListener('click', () => scene(i)));
    id('breakBtn').addEventListener('click', toggleBreak);
    window.addEventListener('keydown', e => {
      if (e.code === 'Digit7' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.shiftKey && !['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)) toggleBreak();
    });
    id('sceneSaveBtn').addEventListener('click', () => { saving = !saving; paint(); if (saving) toast('یک شماره را بزنید تا حالت فعلی ذخیره شود'); });
    id('lockBtn').addEventListener('click', () => setLock(!locked));
    for (const kind of ['lpf', 'hpf', 'echo']) {
      const b = id('hold-' + kind);
      b.addEventListener('pointerdown', e => { e.preventDefault(); if (learning) return; try { b.setPointerCapture(e.pointerId); } catch(x) {} hold(kind, true); });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => b.addEventListener(ev, () => hold(kind, false)));
      b.addEventListener('contextmenu', e => e.preventDefault());
    }
    const KEYS = {Digit8:'lpf', Digit9:'hpf', Digit0:'echo'};
    window.addEventListener('keydown', e => {
      if (KEYS[e.code] && !e.repeat && !e.ctrlKey && !e.metaKey && !['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)) hold(KEYS[e.code], true);
    });
    window.addEventListener('keyup', e => { if (KEYS[e.code]) hold(KEYS[e.code], false); });
    window.addEventListener('blur', releaseAll);
    // While locked, editing shortcuts and file drops are ignored.
    window.addEventListener('keydown', e => {
      if (locked && (((e.ctrlKey || e.metaKey) && ['KeyZ','KeyY'].includes(e.code)) || (e.shiftKey && /^Digit[1-4]$/.test(e.code)))) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    window.addEventListener('drop', e => { if (locked) { e.preventDefault(); e.stopPropagation(); } }, true);
    id('moreBtn').addEventListener('click', () => id('moreBtn').setAttribute('aria-expanded', id('perfBar').classList.toggle('more')));
    id('tapBtn').addEventListener('click', () => tap());
    id('fileRecBtn').addEventListener('click', toggleFile);
    id('midiLearnBtn').addEventListener('click', async () => {
      if (learning) return setLearn(false);
      setLearn(true);
      if (await connectMidi()) toast('یک ناب یا دکمه‌ی برنامه را لمس کنید'); else setLearn(false);
    });
    paint();
  }
  const api = {wire, paint, hold, toggleMute, playScene, fillScenes, selectPattern, barStart, stopped, connect, connectMidi, message, reset, tap, lastRecording:0, get locked() { return locked; }};
  return api;
})();
SP_PERF.wire();
