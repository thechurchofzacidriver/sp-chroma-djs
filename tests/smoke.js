(() => {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  window.runSpChromaSmoke = async () => {
    const checks = [];
    const assert = (name, condition, details = '') => {
      checks.push({name, passed: !!condition, details});
    };
    const state = eval('S');
    const selected = state.sel;
    const previousTab = document.querySelector('.led-tab[aria-selected="true"]').dataset.sub;
    const previousView = document.body.dataset.mobview;
    const previousUndo = state.undoStack.slice();
    const previousRedo = state.redoStack.slice();
    const previousParams = {...state.params};
    const previousAxis = document.querySelector('#xyAxisToggle [aria-pressed="true"]').dataset.xyAxis;
    const previousSave = localStorage.getItem('sp_chroma_djs_hybrid_v1');
    const previousSlot = {...state.slots[selected]};

    try {
      if (innerWidth <= 900) {
        document.querySelector('#mobNav [data-mob="sound"]').click();
        await wait(0);
      }

      const tabs = [...document.querySelectorAll('.led-tab[data-sub]')];
      for (const tab of tabs) {
        tab.click();
        const key = tab.dataset.sub;
        assert(`tab ${key} selects its pane`,
          tab.getAttribute('aria-selected') === 'true' &&
          document.querySelectorAll('.hyb-sub.on').length === 1 &&
          document.querySelector('.hyb-sub.on').dataset.sub === key);
        const rect = tab.getBoundingClientRect();
        assert(`tab ${key} is visible without scrolling`,
          rect.height >= 44 && rect.top >= 0 && rect.bottom <= innerHeight,
          `${Math.round(rect.top)}-${Math.round(rect.bottom)} / ${innerHeight}`);
      }

      const grainSize = document.querySelector('#pGrainSize');
      const grainDensity = document.querySelector('#pGrainDens');
      grainSize.value = '120';
      grainSize.dispatchEvent(new Event('input', {bubbles:true}));
      grainDensity.value = '0.42';
      grainDensity.dispatchEvent(new Event('input', {bubbles:true}));
      assert('grain size uses milliseconds',
        grainSize.min === '20' && grainSize.max === '300' &&
        state.slots[selected].grainSize === 120 &&
        document.querySelector('#pGrainSizeV').textContent === '120ms');
      assert('grain density uses a 0-1 amount',
        grainDensity.min === '0' && grainDensity.max === '1' &&
        state.slots[selected].grainDensity === 0.42 &&
        document.querySelector('#pGrainDensV').textContent === '42%');
      const savedPads = Array(16).fill(null);
      savedPads[selected] = {grainSize:165,grainDensity:0.73};
      localStorage.setItem('sp_chroma_djs_hybrid_v1', JSON.stringify({padParams:savedPads}));
      eval('loadState()');
      eval('refreshEdit()');
      assert('saved grain state still loads in engine units',
        state.slots[selected].grainSize === 165 &&
        state.slots[selected].grainDensity === 0.73 &&
        document.querySelector('#pGrainSizeV').textContent === '165ms' &&
        document.querySelector('#pGrainDensV').textContent === '73%');
      const legacyGrain = {grainSize:0.08,grainDensity:0.28};
      eval('ensureSlotDefaults')(legacyGrain);
      assert('legacy fractional grain size migrates from seconds to milliseconds',
        legacyGrain.grainSize === 80 && legacyGrain.grainDensity === 0.28);
      const oldPad = {mac:{bright:0.73}, macros:{short:0.5}};
      eval('ensureSlotDefaults')(oldPad);
      assert('old per-pad macro data is dropped',
        oldPad.mac === undefined && oldPad.macros === undefined);

      document.querySelector('#xyAxisToggle [data-xy-axis="drive"]').click();
      window.__spSetXYPosition(0.5, 0.5);
      const driveValue = window.__spGetMasterDrive();
      const driveLabel = [...document.querySelectorAll('#fxKnobsRack .knob-unit')]
        .find(unit => unit.querySelector('.knob-lbl').textContent === 'درایو')
        .querySelector('.knob-val').textContent;
      assert('DRIVE XY mode updates master drive, knob, readout, and dot',
        Math.abs(driveValue - 0.325) < 0.001 &&
        driveLabel === `${Math.round(driveValue * 100)}%` &&
        document.querySelector('#xyRead').textContent.endsWith(`DRIVE ${Math.round(driveValue * 100)}%`) &&
        Math.abs(parseFloat(document.querySelector('#xyDot').style.top) - 50) < 0.1);
      document.querySelector('#xyAxisToggle [data-xy-axis="space"]').click();
      const driveBeforeSpace = window.__spGetMasterDrive();
      window.__spSetXYPosition(0.5, 0.8);
      assert('SPACE XY mode leaves master drive unchanged',
        window.__spGetMasterDrive() === driveBeforeSpace &&
        document.querySelector('#xyRead').textContent.endsWith('SPACE 80%'));

            // Headroom, so every parameter can move in both directions.
      Object.assign(state.params, {cutoff:4000, reverb:0.3, delayMix:0.2, delayFb:0.3, mx:{}});
      const test = Object.assign({}, state.params);
      const neutral = SP_FX.effective(test);
      for (const [kind, controlId, changed] of [
        ['bright', 'macroBright', ['cutoff']], ['short', 'macroShort', ['reverb','delayMix']],
        ['space', 'macroSpace', ['reverb','delayMix','delayFb']], ['gritty', 'macroGritty', []], ['pump', 'macroPump', []]]) {
        window.__spSetMacro(kind, 1);
        const fx = SP_FX.effective(state.params);
        window.dispatchEvent(new Event('sp-chroma-sync'));
        await wait(50);
        const shown = document.getElementById(controlId).getAttribute('aria-valuenow');
        window.__spSetMacro(kind, 0);
        const back = SP_FX.effective(state.params);
        assert(`${kind} global macro changes the master and returns to neutral`,
          changed.every(key => fx[key] !== neutral[key]) && Number(shown) > 0 &&
          changed.every(key => back[key] === neutral[key]) &&
          state.params.cutoff === test.cutoff && state.params.reverb === test.reverb);
      }

      if (innerWidth <= 900) {
        document.querySelector('#mobNav [data-mob="fx"]').click();
        await wait(0);
      }
      const controls = [...document.querySelectorAll('#macroKnobsRack .knob-ctrl')];
      const positions = controls.map(control => {
        const rect = control.getBoundingClientRect();
        return [Math.round(rect.left), Math.round(rect.top)];
      });
      assert(`${innerWidth <= 900 ? 'mobile' : 'desktop'} macro knobs are laid out 3+2`,
        controls.length === 5 &&
        new Set(positions.map(([left]) => left)).size === 3 &&
        new Set(positions.map(([, top]) => top)).size === 2);
    } finally {
      Object.assign(state.slots[selected], previousSlot);
      state.sel = selected;
      state.undoStack = previousUndo;
      state.redoStack = previousRedo;
      Object.assign(state.params, previousParams);
      document.querySelector(`#xyAxisToggle [data-xy-axis="${previousAxis}"]`).click();
      clearTimeout(eval('saveTimer'));
      if (previousSave === null) localStorage.removeItem('sp_chroma_djs_hybrid_v1');
      else localStorage.setItem('sp_chroma_djs_hybrid_v1', previousSave);
      document.body.dataset.mobview = previousView;
      document.querySelector(`.led-tab[data-sub="${previousTab}"]`).click();
      eval('refreshAll()');
      eval('syncActiveVoices(S.sel)');
      window.dispatchEvent(new Event('sp-chroma-sync'));
    }

    const failed = checks.filter(check => !check.passed);
    if (failed.length) throw new Error(JSON.stringify(failed));
    return checks;
  };
})();
