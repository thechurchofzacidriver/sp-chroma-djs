'use strict';
/* ====== DIRECTION B: BRUSHED TITANIUM & DOTTED LED COLLAR 3D KNOBS ====== */
(() => {
  const PAD_KNOB_DEFS = [
    { inputId: 'pVol',     label: 'ولوم',     def: 1,     log: false, fmt: v => Math.round(v * 100) + '%' },
    { inputId: 'pPitchSt', label: 'پیچ',      def: 0,     log: false, fmt: v => { const s = Math.round(v); return (s > 0 ? '+' : '') + s + 'st'; } },
    { inputId: 'pCut',     label: 'فیلتر',    def: 18000, log: true,  fmt: v => v >= 1000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v) + 'Hz' },
    { inputId: 'pReso',    label: 'رزونانس',  def: 0,     log: false, fmt: v => Math.round(v * 100) + '%' },
    { inputId: 'pEnvA',    label: 'اتک',      def: 0.001, log: true,  fmt: v => v < 0.1 ? Math.round(v * 1000) + 'ms' : v.toFixed(2) + 's' },
    { inputId: 'pEnvR',    label: 'ریلیز',    def: 0.2,   log: true,  fmt: v => v < 0.1 ? Math.round(v * 1000) + 'ms' : v.toFixed(2) + 's' },
    { inputId: 'pRevSend', label: 'ریورب',    def: 0,     log: false, fmt: v => Math.round(v * 100) + '%' },
    { inputId: 'pDlySend', label: 'دیلی',     def: 0,     log: false, fmt: v => Math.round(v * 100) + '%' }
  ];

  const FX_KNOB_DEFS = [
    {
      key: 'fxCut', label: 'فیلتر کل', col: '#22D3EE', defNorm: 0.78,
      getNorm: () => (typeof window.__spGetMasterCut === 'function' ? window.__spGetMasterCut() : 0.78),
      setNorm: n => { if (typeof window.__spSetMasterCut === 'function') window.__spSetMasterCut(n); },
      fmtNorm: n => { const hz = Math.round(220 * Math.pow(18000 / 220, n)); return hz >= 1000 ? (hz / 1000).toFixed(1) + 'k' : hz + 'Hz'; }
    },
    { inputId: 'fxDrv', label: 'درایو', col: '#FF4D6D', def: 0,    log: false, fmt: v => Math.round(v * 100) + '%' },
    { inputId: 'fxDly', label: 'دیلی',  col: '#FFB020', def: 0.18, log: false, fmt: v => Math.round(v * 100) + '%' },
    { inputId: 'fxRev', label: 'ریورب', col: '#A78BFA', def: 0.24, log: false, fmt: v => Math.round(v * 100) + '%' }
  ];

  const MACRO_KNOB_DEFS = [
    { key: 'bright', controlId: 'macroBright', label: 'روشن‌تر', col: '#FFE082' },
    { key: 'short', controlId: 'macroShort', label: 'کوتاه‌تر', col: '#FF8A65' },
    { key: 'space', controlId: 'macroSpace', label: 'فضادارتر', col: '#80DEEA' },
    { key: 'gritty', controlId: 'macroGritty', label: 'خش‌دارتر', col: '#CE93D8' },
    { key: 'pump', controlId: 'macroPump', label: 'پمپ', col: '#96F0C8' }
  ].map(m => ({
    ...m,
    defNorm: 0,
    getNorm: () => (typeof window.__spGetMacro === 'function' ? window.__spGetMacro(m.key) : 0),
    setNorm: n => { if (typeof window.__spSetMacro === 'function') window.__spSetMacro(m.key, n); },
    onCommit: () => saveState(),
    fmtNorm: n => Math.round(n * 100) + '%'
  }));

  function toNorm(el, raw, isLog) {
    const mn = parseFloat(el.min), mx = parseFloat(el.max);
    const v = Math.max(mn, Math.min(mx, raw));
    if (isLog && mn > 0) return Math.log(v / mn) / Math.log(mx / mn);
    return (v - mn) / (mx - mn || 1);
  }
  function fromNorm(el, norm, isLog) {
    const mn = parseFloat(el.min), mx = parseFloat(el.max);
    const n = Math.max(0, Math.min(1, norm));
    let v = (isLog && mn > 0) ? mn * Math.pow(mx / mn, n) : mn + n * (mx - mn);
    const st = parseFloat(el.step);
    if (st && st > 0) v = Math.round(v / st) * st;
    return Math.max(mn, Math.min(mx, v));
  }

  function buildArcPath(frac) {
    const r = 30, cx = 34, cy = 34, startA = 135, sweep = 270;
    const f = Math.max(0.012, Math.min(1, frac));
    const polar = deg => [cx + r * Math.cos(deg * Math.PI / 180), cy + r * Math.sin(deg * Math.PI / 180)];
    const [x1, y1] = polar(startA);
    const [x2, y2] = polar(startA + sweep * f);
    return `M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 ${sweep * f > 180 ? 1 : 0} 1 ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }

  const registry = [];
  window.__spMountKnob = (container, def) => mountKnob(container, def);

  function mountKnob(container, def, opts = {}) {
    const el = def.inputId ? document.getElementById(def.inputId) : null;
    if (def.inputId && !el) return;

    const unit = document.createElement('div');
    unit.className = 'knob-unit' + (opts.compact ? ' is-compact' : '');
    const col = def.col || 'var(--sel-col)';
    unit.style.setProperty('--kc', col);

    const ctrl = document.createElement('div');
    ctrl.className = 'knob-ctrl';
    if (def.controlId) ctrl.id = def.controlId;
    ctrl.tabIndex = 0;
    ctrl.setAttribute('role', 'slider');
    ctrl.setAttribute('aria-label', def.label);
    ctrl.setAttribute('aria-valuemin', '0');
    ctrl.setAttribute('aria-valuemax', '100');

    const fullArc = buildArcPath(1);
    ctrl.innerHTML = `
      <svg class="knob-svg" viewBox="0 0 68 68" aria-hidden="true">
        <path class="k-bg" d="${fullArc}" fill="none" stroke="rgba(200,220,255,0.16)" stroke-width="4.4" stroke-dasharray="2.4 5.1" stroke-linecap="round"/>
        <path class="k-fg" d="${buildArcPath(0.5)}" fill="none" stroke="${col}" stroke-width="4.8" stroke-dasharray="2.4 5.1" stroke-linecap="round"/>
      </svg>
      <div class="knob-well">
        <div class="knob-cap"><span class="knob-ptr"></span></div>
      </div>
    `;
    const lab = document.createElement('span'); lab.className = 'knob-lbl'; lab.textContent = def.label;
    const val = document.createElement('span'); val.className = 'knob-val';
    unit.append(ctrl, lab, val);
    container.appendChild(unit);

    ctrl.dataset.midi = def.controlId || def.inputId || def.key;
    const fg = ctrl.querySelector('.k-fg');
    const cap = ctrl.querySelector('.knob-cap');

    const getNorm = () => el ? toNorm(el, parseFloat(el.value), def.log) : def.getNorm();
    const setNorm = n => {
      const clamped = Math.max(0, Math.min(1, n));
      if (Math.abs(getNorm() - clamped) < 0.0005) return;
      if (el) {
        const before = el.value;
        el.value = String(fromNorm(el, clamped, def.log));
        if (el.value === before) return;
        pending = true;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      } else if (def.setNorm) {
        def.setNorm(clamped);
        pending = true;
      }
      registry.forEach(r => { if (r.key === (def.inputId || def.key)) r.sync(); });
    };

    /* 'change' (save + one audition) only when the gesture ends */
    let pending = false, timer = 0, wheelAt = 0;
    (window.__spKnobs = window.__spKnobs || {})[ctrl.dataset.midi] = {element: ctrl, sync: () => sync(), set: n => { setNorm(n); commitSoon(); }};
    const commit = () => {
      clearTimeout(timer);
      if (pending) {
        if (el) el.dispatchEvent(new Event('change', { bubbles: true }));
        else if (def.onCommit) def.onCommit();
      }
      pending = false;
    };
    const commitSoon = () => { clearTimeout(timer); timer = setTimeout(commit, 350); };
    const beginGlobal = () => { if (!el && typeof pushUndo === 'function') pushUndo(); };
    const reset = () => {
      const norm = el ? toNorm(el, def.def, def.log) : def.defNorm;
      if (Math.abs(getNorm() - norm) < 0.0005) return;
      beginGlobal(); setNorm(norm); commit();
    };

    const sync = () => {
      const n = getNorm();
      fg.setAttribute('d', buildArcPath(n));
      cap.style.transform = `rotate(${-135 + n * 270}deg)`;
      val.textContent = el ? def.fmt(parseFloat(el.value)) : def.fmtNorm(n);
      ctrl.setAttribute('aria-valuenow', String(Math.round(n * 100)));
    };

    if (el) el.addEventListener('input', sync);
    sync();
    registry.push({ key: def.inputId || def.key, sync });

    /* Drag vertically, Shift/slow fine, wheel, double-tap reset, keyboard arrows */
    let moved = false, dragging = false, y0 = 0, n0 = 0, lastTap = 0;
    const onMove = e => {
      if (!dragging) return;
      if (!moved && Math.abs(y0 - e.clientY) < 3) return;
      if (!moved) { moved = true; lastTap = 0; beginGlobal(); }
      const slow = e.shiftKey ? 420 : 145;
      setNorm(n0 + (y0 - e.clientY) / slow);
    };
    const onUp = () => {
      dragging = false;
      commit();
      ctrl.classList.remove('dragging');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    ctrl.addEventListener('pointerdown', e => {
      e.preventDefault();
      const now = Date.now();
      if (now - lastTap < 280) {
        // Double-tap reset
        reset();
        lastTap = 0;
        return;
      }
      lastTap = now;
      ctrl.focus();
      moved = false; dragging = true; y0 = e.clientY; n0 = getNorm();
      ctrl.classList.add('dragging');
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    });
    ctrl.addEventListener('dblclick', reset);
    ctrl.addEventListener('wheel', e => {
      e.preventDefault();
      if (Date.now() - wheelAt > 350) beginGlobal();
      wheelAt = Date.now();
      setNorm(getNorm() + (e.deltaY < 0 ? 0.04 : -0.04));
      commitSoon();
    }, { passive: false });
    ctrl.addEventListener('keydown', e => {
      if (!/^(Arrow|Home|End)/.test(e.key)) return;
      if (!e.repeat) beginGlobal();
      commitSoon();
      const s = e.shiftKey ? 0.01 : 0.05;
      if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { e.preventDefault(); setNorm(getNorm() + s); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { e.preventDefault(); setNorm(getNorm() - s); }
      if (e.key === 'Home') { e.preventDefault(); setNorm(0); }
      if (e.key === 'End') { e.preventDefault(); setNorm(1); }
    });
  }

  function initKnobs() {
    const padWrap = document.getElementById('padKnobsRack');
    if (padWrap && !padWrap.dataset.mounted) {
      padWrap.dataset.mounted = '1';
      PAD_KNOB_DEFS.forEach(d => mountKnob(padWrap, d));
    }

    const fxWrap = document.getElementById('fxKnobsRack');
    if (fxWrap && !fxWrap.dataset.mounted) {
      fxWrap.dataset.mounted = '1';
      FX_KNOB_DEFS.forEach(d => mountKnob(fxWrap, d));
    }

    const macroWrap = document.getElementById('macroKnobsRack');
    if (macroWrap && !macroWrap.dataset.mounted) {
      macroWrap.dataset.mounted = '1';
      MACRO_KNOB_DEFS.forEach(d => mountKnob(macroWrap, d));
    }

    const mobMacroWrap = document.getElementById('mobMacroKnobs');
    if (mobMacroWrap && !mobMacroWrap.dataset.mounted) {
      mobMacroWrap.dataset.mounted = '1';
      mountKnob(mobMacroWrap, FX_KNOB_DEFS[0], { compact: true });
      mountKnob(mobMacroWrap, FX_KNOB_DEFS[3], { compact: true });
    }

    const syncAll = () => registry.forEach(r => r.sync());
    window.addEventListener('sp-chroma-sync', syncAll);
    setInterval(syncAll, 350);

    // Wire 4-tab mobile switcher including new 'افکت' tab
    document.querySelectorAll('#mobNav button').forEach(btn => {
      btn.addEventListener('click', () => {
        const m = btn.dataset.mob;
        document.body.setAttribute('data-mobview', m);
        document.querySelectorAll('#mobNav button').forEach(b => b.classList.toggle('active', b === btn));
      });
    });

    // Keep global FX col cleanly open for mobile 'fx' tab and desktop always visible
    const fxCol = document.getElementById('fxCol');
    if (fxCol) fxCol.dataset.ready = '1';
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(initKnobs, 80));
  } else {
    setTimeout(initKnobs, 80);
  }
})();
