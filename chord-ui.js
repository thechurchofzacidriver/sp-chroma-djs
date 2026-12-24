'use strict';
/* Chord tab inside the sequencer panel: on/off, four progressions, knobs and a 4-slot chord grid. */
(() => {
  const panel = document.getElementById('seqPanel'), views = panel.querySelector('.bass-views');
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const button = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };

  const tab = button('lane-btn bass-tab chord-tab', '🎹 آکورد', () => {});
  views.append(tab);
  // The drum and bass tabs keep their own handlers; this one only adds the third view.
  views.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const mine = b === tab;
    panel.classList.toggle('show-chord', mine);
    tab.classList.toggle('active', mine);
    if (mine) {
      panel.classList.remove('show-bass');
      [...views.children].forEach(c => c.classList.toggle('active', c === tab));
      render();
    }
  });

  const pane = el('div', 'chord-pane');
  const bar = el('div', 'bass-bar chord-bar');
  // On/off and the progression chips stay usable while the performance lock is on.
  const power = button('lane-btn chord-power', '', toggle); power.id = 'chordPowerBtn';
  const chips = el('div', 'bass-chips');
  for (let i = 0; i < 4; i++) {
    const chip = button('pat-chip chord-chip', String(i + 1), () => {
      // While playing, the change waits for the next bar.
      if (S.playing && S.chords.on && i !== S.chords.pat) S.chordNext = i; else { S.chords.pat = i; S.chordNext = null; }
      changed();
    });
    chip.id = 'chordChip' + (i + 1);
    chips.append(chip);
  }
  const select = (label, options, onChange) => {
    const s = el('select'); s.setAttribute('aria-label', label);
    options.forEach(([v, t]) => { const o = el('option', '', t); o.value = v; s.append(o); });
    s.addEventListener('change', () => { pushUndo(); onChange(s.value); changed(); });
    return s;
  };
  // Root and scale are the bass ones: one key for the whole app.
  const root = select('نت پایه', SP_BASS.ROOTS.map((n, i) => [i, n]), v => { S.bass.root = +v; SP_BASS_UI.render(); });
  const scale = select('گام', Object.keys(SP_BASS.SCALES).map(k => [k, k]), v => { S.bass.scale = v; SP_BASS_UI.render(); });
  const bars = select('طول هر آکورد', [[1,'1 میزان'], [2,'2 میزان']], v => { S.chords.bars = +v; });
  const seventh = button('sm-btn', '7th', () => { pushUndo(); S.chords.seventh = !S.chords.seventh; changed(); });
  const clear = button('sm-btn', 'پاک‌کردن', () => { pushUndo(); S.chords.progs[S.chords.pat] = [null, null, null, null]; chordStop(); changed(); });
  bar.append(power, chips, root, scale, bars, seventh, clear);

  const knobs = el('div', 'bass-knobs chord-knobs');
  const grid = el('div', 'chord-grid');
  pane.append(bar, knobs, grid);
  panel.append(pane);

  [['cutoff','فیلتر','#22D3EE'],['attack','حمله','#A78BFA'],['release','دنباله','#FFB020'],['width','پهنا','#FF4D6D'],['level','ولوم','#96f0c8']]
    .forEach(([key, label, col]) => window.__spMountKnob(knobs, {
      key: 'chord-' + key, controlId: 'chord-' + key, label, col, defNorm: SP_CHORD.defaults()[key],
      getNorm: () => S.chords[key],
      setNorm: n => { S.chords[key] = +n.toFixed(3); chordUpdate(); },
      onCommit: () => saveState(),
      fmtNorm: n => Math.round(n * 100) + '%'
    }));

  function toggle() {
    pushUndo();
    S.chords.on = !S.chords.on;
    if (!S.chords.on) { chordStop(); S.chordNext = null; }
    else if (S.playing) toast('آکورد از میزان بعد');
    else S.chordBar = 0;
    changed();
  }
  function setSlot(slot, degree) {
    pushUndo();
    const p = S.chords.progs[S.chords.pat];
    p[slot] = p[slot] === degree ? null : degree;
    changed();
    if (p[slot] !== null && !S.playing) chordPreview(degree);
  }

  let cells = [], playing = -1, scrolled = false;
  function render() {
    const c = S.chords, p = c.progs[c.pat], len = SP_BASS.SCALES[S.bass.scale].length;
    power.textContent = c.on ? 'آکورد روشن' : 'آکورد خاموش';
    power.classList.toggle('active', c.on);
    power.setAttribute('aria-pressed', c.on);
    [...chips.children].forEach((chip, i) => {
      chip.classList.toggle('active', i === c.pat);
      chip.classList.toggle('queued', i === S.chordNext);
    });
    root.value = S.bass.root; scale.value = S.bass.scale; bars.value = c.bars;
    seventh.classList.toggle('lit', c.seventh);
    const scroll = scrolled ? grid.scrollTop : null;
    grid.textContent = '';
    cells = [[], [], [], []];
    for (let d = Math.max(len, ...p.map(x => x === null ? 0 : x + 1)) - 1; d >= 0; d--) {
      const r = el('div', 'chord-row');
      for (let i = 0; i < 4; i++) {
        const cell = button('chord-cell', SP_CHORD.name(S.bass, d, c.seventh), () => setSlot(i, d));
        cell.dataset.slot = i; cell.dataset.degree = d;
        cell.classList.toggle('on', p[i] === d);
        cell.classList.toggle('play', i === playing);
        cells[i].push(cell); r.append(cell);
      }
      grid.append(r);
    }
    // Start at the key chord, on the bottom row; keep the position afterwards.
    grid.scrollTop = scroll === null ? grid.scrollHeight : scroll;
    scrolled = grid.clientHeight > 0;
  }
  function changed() { render(); chordUpdate(); saveState(); }

  window.addEventListener('keydown', e => {
    if (e.code === 'Digit6' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.shiftKey && !['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)) toggle();
  });

  window.SP_CHORD_UI = {
    render,
    knobs: () => SP_CHORD.TONE.forEach(k => window.__spKnobs['chord-' + k].sync()),
    step: slot => { if (slot === playing) return; playing = slot; cells.forEach((col, i) => col.forEach(c => c.classList.toggle('play', i === slot))); }
  };
  render();
})();
