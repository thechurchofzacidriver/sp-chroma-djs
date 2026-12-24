'use strict';
/* Bass tab inside the sequencer panel: pattern chips, key, knobs and a 16-step piano roll. */
(() => {
  const panel = document.getElementById('seqPanel');
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const button = (cls, text, onClick) => { const b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onClick); return b; };

  const views = el('div', 'bass-views');
  const drumBtn = button('lane-btn active', 'درام', () => show(false));
  const bassBtn = button('lane-btn bass-tab', '🎸 بیس‌لاین', () => show(true));
  views.append(drumBtn, bassBtn);
  panel.querySelector('.seq-header').prepend(views);

  const pane = el('div', 'bass-pane');
  const bar = el('div', 'bass-bar');
  const power = button('sm-btn', '', () => { pushUndo(); S.bass.on = !S.bass.on; if (!S.bass.on) bassStop(); changed(); });
  const chips = el('div', 'bass-chips');
  const PATTERN_KEYS = ['KeyY','KeyU','KeyI','KeyO','KeyH','KeyJ','KeyK','KeyL'];
  for (let i = 0; i < 8; i++) chips.append(button('pat-chip', String(i + 1), () => {
    // While playing, the change waits for the next bar.
    if (S.playing && S.bass.on && i !== S.bass.pat) S.bassNext = i; else { S.bass.pat = i; S.bassNext = null; }
    changed();
  }));
  [...chips.children].forEach((c, i) => { c.id = 'bassChip' + (i + 1); c.title = 'کلید ' + PATTERN_KEYS[i].slice(3); });
  window.addEventListener('keydown', e => {
    const i = PATTERN_KEYS.indexOf(e.code);
    if (i < 0 || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || ['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)) return;
    chips.children[i].click();
    if (!panel.classList.contains('show-bass')) toast('بیس ' + (i + 1) + (S.bassNext === i ? ' از میزان بعد' : ''));
  });
  const select = (label, options, onChange) => {
    const s = el('select'); s.setAttribute('aria-label', label);
    options.forEach(([v, t]) => { const o = el('option', '', t); o.value = v; s.append(o); });
    s.addEventListener('change', () => { pushUndo(); onChange(s.value); changed(); });
    return s;
  };
  const root = select('نت پایه', SP_BASS.ROOTS.map((n, i) => [i, n]), v => { S.bass.root = +v; });
  const scale = select('گام', Object.keys(SP_BASS.SCALES).map(k => [k, k]), v => { S.bass.scale = v; });
  const wave = select('شکل موج', [['sawtooth','Saw'],['square','Square'],['triangle','Tri'],['sine','Sine']], v => { S.bass.wave = v; });
  const clear = button('sm-btn', 'پاک‌کردن', () => { pushUndo(); S.bass.patterns[S.bass.pat] = SP_BASS.emptyPattern(); changed(); });
  bar.append(power, chips, root, scale, wave, clear);

  const knobs = el('div', 'bass-knobs');
  const grid = el('div', 'bass-grid');
  pane.append(bar, knobs, grid);
  panel.append(pane);

  [['cutoff','فیلتر','#22D3EE'],['reso','رزونانس','#A78BFA'],['env','انولوپ','#FFB020'],['drive','درایو','#FF4D6D'],['level','ولوم','#96f0c8']]
    .forEach(([key, label, col]) => window.__spMountKnob(knobs, {
      key: 'bass-' + key, controlId: 'bass-' + key, label, col, defNorm: SP_BASS.defaults()[key],
      getNorm: () => S.bass[key],
      setNorm: n => { S.bass[key] = +n.toFixed(3); bassUpdate(); },
      onCommit: () => saveState(),
      fmtNorm: n => Math.round(n * 100) + '%'
    }));

  function toggleNote(i, d) {
    pushUndo();
    const p = S.bass.patterns[S.bass.pat];
    p[i] = p[i] && p[i].d === d ? null : {d, acc: !!(p[i] && p[i].acc), slide: !!(p[i] && p[i].slide)};
    changed();
    if (p[i] && !S.playing) bassPreview(i);
  }
  function toggleFlag(i, flag) {
    const step = S.bass.patterns[S.bass.pat][i];
    if (!step) return toast('اول برای این گام نت بگذارید');
    pushUndo(); step[flag] = !step[flag]; changed();
  }

  let cells = [], scrolled = false;
  function render() {
    // The chord names follow the same root and scale.
    if (window.SP_CHORD_UI) SP_CHORD_UI.render();
    const b = S.bass, len = SP_BASS.SCALES[b.scale].length, p = b.patterns[b.pat];
    power.textContent = b.on ? 'بیس روشن' : 'بیس خاموش';
    power.classList.toggle('lit', b.on);
    [...chips.children].forEach((c, i) => {
      c.classList.toggle('active', i === b.pat);
      c.classList.toggle('queued', i === S.bassNext);
    });
    if (window.SP_BASS_DICE) SP_BASS_DICE.render();
    root.value = b.root; scale.value = b.scale; wave.value = b.wave;
    const scroll = scrolled ? grid.scrollTop : null;
    grid.textContent = '';
    cells = Array.from({length:16}, () => []);
    const row = (label, cls, make) => {
      const r = el('div', 'bass-row ' + cls); r.append(el('span', 'bass-lab', label));
      for (let i = 0; i < 16; i++) { const c = make(i); c.classList.add('bass-cell'); if (i % 4 === 0) c.classList.add('beat'); cells[i].push(c); r.append(c); }
      grid.append(r);
    };
    const top = Math.max(len * 2, ...p.map(s => s ? s.d : 0));
    for (let d = top; d >= 0; d--) {
      const midi = SP_BASS.midiOf(b, d);
      row(SP_BASS.ROOTS[midi % 12] + (Math.floor(midi / 12) - 1), d % len === 0 ? 'is-root' : '', i => {
        const c = button('', '', () => toggleNote(i, d));
        c.dataset.step = i; c.dataset.degree = d;
        if (p[i] && p[i].d === d) c.classList.add('on');
        return c;
      });
    }
    for (const [flag, label] of [['acc','accent'],['slide','slide']]) row(label, 'flag', i => {
      const c = button('', '', () => toggleFlag(i, flag));
      c.dataset.step = i; c.dataset.flag = flag;
      if (p[i] && p[i][flag]) c.classList.add('on');
      return c;
    });
    // Start at the low notes, where bass lines live; keep the position afterwards.
    grid.scrollTop = scroll === null ? grid.scrollHeight : scroll;
    scrolled = grid.clientHeight > 0;
  }
  function changed() { render(); bassUpdate(); saveState(); }
  function show(bass) {
    panel.classList.toggle('show-bass', bass);
    drumBtn.classList.toggle('active', !bass);
    bassBtn.classList.toggle('active', bass);
    if (bass) render();
  }

  window.SP_BASS_UI = {
    render,
    knobs: () => ['cutoff','reso','env','drive','level'].forEach(k => window.__spKnobs['bass-' + k].sync()),
    step: s => cells.forEach((col, i) => col.forEach(c => c.classList.toggle('play', i === s)))
  };
  render();
})();
