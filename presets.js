'use strict';
/* Ready-made bass lines, pad kits, scenes and four-scene sets. Choosing one always gives the same result. */
window.SP_PRESETS = (() => {
  const id = x => document.getElementById(x);

  // Notes: "step:degree", with "a" for accent and "s" for slide into the next note.
  const notes = text => {
    const p = SP_BASS.emptyPattern();
    text.split(' ').forEach(n => { const [, i, d, f] = n.match(/^(\d+):(\d+)([as]*)$/); p[+i] = {d:+d, acc:f.includes('a'), slide:f.includes('s')}; });
    return p;
  };
  const tone = (wave, cutoff, reso, env, drive, gate, detune, level) => ({wave, cutoff, reso, env, drive, gate, detune, level, wob:0, wobRate:1, sub:.5});
  const BASS = {
    sub808:  {name:'808 Sub',        root:5,  scale:'minor',      sound:tone('sine', .55, .05, .2, .35, 3.5, 0, .9),        notes:'0:7a 6:7 10:9s 11:7'},
    house:   {name:'House offbeat',  root:9,  scale:'minor',      sound:tone('sawtooth', .42, .25, .45, .2, .9, 0, .8),     notes:'2:7 6:7 10:7a 14:9'},
    rolling: {name:'Rolling techno', root:9,  scale:'phrygian',   sound:tone('sawtooth', .3, .35, .45, .4, .6, 0, .75),     notes:'1:0 2:0 3:0a 5:0 6:0 7:0a 9:0 10:0 11:0a 13:0 14:1 15:0a'},
    acid:    {name:'Acid 303',       root:9,  scale:'phrygian',   sound:tone('sawtooth', .34, .82, .75, .55, .8, 0, .65),   notes:'0:7a 2:0 3:7s 4:8 6:0 7:10a 8:0 10:7s 11:14a 13:1 14:7s 15:5'},
    reese:   {name:'Reese DnB',      root:5,  scale:'minor',      sound:tone('sawtooth', .4, .2, .15, .45, 2.5, 18, .75),   notes:'0:7 3:7 8:9 11:5s 12:6'},
    garage:  {name:'UK Garage',      root:7,  scale:'dorian',     sound:tone('square', .33, .3, .55, .3, 1.1, 0, .72),      notes:'0:7a 3:7 6:11 7:9 10:7a 13:4s 14:6'},
    psy:     {name:'Psy bass',       root:4,  scale:'phrygian',   sound:tone('sawtooth', .28, .4, .65, .35, .5, 0, .75),    notes:'1:0 2:0 3:0 5:0 6:0 7:0 9:0 10:0 11:0 13:0 14:0 15:0'},
    dub:     {name:'Dub',            root:2,  scale:'minor',      sound:tone('triangle', .36, .15, .25, .25, 2, 0, .9),     notes:'0:7a 3:9 6:7 10:4 12:5s 13:4'}
  };

  // Changes per pad group, applied on top of the factory kit.
  const GROUPS = {kick:[0], snare:[1,2,5], hat:[3,4,11], low:[6,7], keys:[8,9,10], vox:[12,13], stab:[14,15]};
  const KITS = {
    factory: {name:'کارخانه'},
    trap:    {name:'808 Trap', kick:{pitchSt:-4, drive:.25, envD:.5, envR:.7}, snare:{pitchSt:2, fltType:'hp', cutoff:180}, hat:{envD:.07, envR:.06, pitchSt:3}, low:{pitchSt:-5, drive:.3, envR:1.2}},
    techno:  {name:'Techno',   kick:{drive:.45, pitchSt:-2, envD:.25}, snare:{pitchSt:-3, reverbSend:.3}, hat:{fltType:'hp', cutoff:6000, envD:.09}, stab:{fltType:'lp24', cutoff:1800, reso:.4, delaySend:.45}},
    house:   {name:'House',    kick:{drive:.15, cutoff:9000}, snare:{reverbSend:.25}, hat:{fltType:'hp', cutoff:4500}, keys:{reverbSend:.35, delaySend:.2}, stab:{reverbSend:.3, delaySend:.3}},
    lofi:    {name:'Lo-Fi',    kick:{cutoff:2600, bitcrush:.2}, snare:{cutoff:4200, bitcrush:.35, pitchSt:-3}, hat:{cutoff:6500, bitcrush:.3, vol:.7}, keys:{cutoff:2400, bitcrush:.25, reverbSend:.3}, vox:{cutoff:2000, fltType:'bp', reverbSend:.4}},
    ambient: {name:'Ambient',  kick:{cutoff:3000, vol:.7}, snare:{reverbSend:.8, vol:.65}, hat:{vol:.45, delaySend:.45}, keys:{envA:.25, envR:1.8, reverbSend:.8, delaySend:.4}, vox:{envA:.15, envR:1.6, reverbSend:.85}},
    dub:     {name:'Dub',      kick:{cutoff:5000}, snare:{delaySend:.55, reverbSend:.4, fltType:'bp', cutoff:1600}, hat:{delaySend:.25, vol:.7}, low:{envR:1.1}, stab:{delaySend:.7, reverbSend:.45, cutoff:2200}}
  };

  const factoryPad = i => JSON.parse(FACTORY.pads[i].state);
  function kitPads(key) {
    const kit = KITS[key], pads = FACTORY.pads.map((f, i) => factoryPad(i));
    for (const g in GROUPS) if (kit[g]) GROUPS[g].forEach(i => Object.assign(pads[i], kit[g]));
    return pads;
  }
  function bassSound(base, key) {
    const b = BASS[key];
    Object.assign(base, b.sound, {on:true, root:b.root, scale:b.scale});
    base.patterns[base.pat] = notes(b.notes);
    return base;
  }

  // Drum pattern of a style, with fixed velocities.
  function drums(genre, drop) {
    const g = GENRES[genre], p = makePat();
    for (let r = 0; r < 16; r++) { p.steps[r].fill(false); p.vel[r].fill(.9); p.prob[r].fill(1); p.rat[r].fill(1); }
    for (const pad in g.pat) if (!drop.includes(+pad)) g.pat[pad].forEach(s => { p.steps[+pad][s] = true; p.vel[+pad][s] = s % 4 === 0 ? 1 : .86; });
    for (const what of ['rat','prob']) for (const pad in (g[what] || {})) for (const s in g[what][pad]) p[what][+pad][s] = g[what][pad][s];
    return p;
  }
  // A complete scene in the same shape as a saved one.
  function scene({genre, kit, bass, bpm, root, drop = [], bassOn = true}) {
    const g = GENRES[genre];
    const params = Object.assign(JSON.parse(FACTORY.params), g.fx);
    const b = bassSound(SP_BASS.defaults(), bass);
    b.on = bassOn; if (root !== undefined) b.root = root;
    const patterns = [drums(genre, drop), ...[0,1,2].map(() => drums(genre, drop))];
    return {bpm: bpm || g.bpm, swing: g.swing, params, pat:0, patterns, pads: kitPads(kit), bass: b, genre, preset:true};
  }
  const SCENES = {
    deep:    {name:'Deep House',  genre:'deep',    kit:'house',   bass:'house'},
    techno:  {name:'Dark Techno', genre:'dark',    kit:'techno',  bass:'rolling'},
    acid:    {name:'Acid',        genre:'disco',   kit:'techno',  bass:'acid', bpm:126},
    disco:   {name:'Disco',       genre:'disco',   kit:'factory', bass:'house'},
    trap:    {name:'Trap',        genre:'trap',    kit:'trap',    bass:'sub808'},
    garage:  {name:'UK Garage',   genre:'fgarage', kit:'house',   bass:'garage'},
    psy:     {name:'Psytrance',   genre:'psy',     kit:'techno',  bass:'psy'},
    dub:     {name:'Dub',         genre:'deep',    kit:'dub',     bass:'dub', bpm:100},
    lofi:    {name:'Lo-Fi',       genre:'lofi',    kit:'lofi',    bass:'dub'},
    ambient: {name:'Ambient break', genre:'space', kit:'ambient', bass:'dub', bassOn:false}
  };
  // Four scenes at one tempo: intro, groove, break, peak.
  const set = (name, genre, kit, bass, peakBass, bpm) => {
    const root = BASS[bass].root, common = {genre, bpm, root};
    return {name, scenes:[
      {...common, kit, bass, drop:[1,2,7,14,15], bassOn:false},
      {...common, kit, bass},
      {...common, kit:'ambient', bass, drop:[0,1,2,5]},
      {...common, kit, bass:peakBass}
    ]};
  };
  const SETS = {
    house:  set('ست House',  'deep',    'house',  'house',   'acid',    122),
    techno: set('ست Techno', 'dark',    'techno', 'rolling', 'acid',    130),
    garage: set('ست Garage', 'fgarage', 'house',  'garage',  'reese',   132),
    trap:   set('ست Trap',   'trap',    'trap',   'sub808',  'reese',   140)
  };

  function applyKit(key) {
    pushUndo();
    const pads = kitPads(key);
    for (let i = 0; i < 16; i++) {
      resetPad(i);
      if (S.slots[i].user) continue; // a loaded sample keeps its own settings
      Object.assign(S.slots[i], pads[i]); updatePitchFromStFine(S.slots[i]); updateStartEndFromNorm(S.slots[i]);
    }
    refreshAll(); saveState(); toast('کیت ' + KITS[key].name);
  }
  function applyBassNow(key) {
    if (key.dice) return SP_BASS_DICE.apply(key); // a waiting dice result
    bassSound(S.bass, key);
    bassUpdate(); SP_BASS_UI.render(); SP_BASS_UI.knobs(); saveState();
  }
  function applyBass(key) {
    pushUndo();
    if (S.playing) { S.bassPresetNext = key; return toast('بیس ' + BASS[key].name + ' از میزان بعد'); }
    applyBassNow(key); toast('بیس ' + BASS[key].name);
  }

  function fill(select, groups) {
    for (const [label, prefix, list] of groups) {
      const group = document.createElement('optgroup'); group.label = label;
      for (const key in list) { const o = document.createElement('option'); o.value = prefix + key; o.textContent = list[key].name; group.append(o); }
      select.append(group);
    }
    select.addEventListener('change', () => {
      const value = select.value; select.value = ''; select.blur();
      if (!value) return;
      const [kind, key] = value.split(':');
      if (kind === 'bass') applyBass(key);
      if (kind === 'kit') applyKit(key);
      if (kind === 'scene') SP_PERF.playScene(scene(SCENES[key]), SCENES[key].name);
      if (kind === 'set') SP_PERF.fillScenes(SETS[key].scenes.map(scene), SETS[key].name);
    });
  }
  fill(id('presetScene'), [['یک صحنه','scene:',SCENES], ['ست چهارتایی (در Scene 1-4)','set:',SETS]]);
  fill(id('presetKit'), [['کیت ۱۶ پد','kit:',KITS]]);
  fill(id('presetBass'), [['بیس‌لاین (در الگوی فعلی)','bass:',BASS]]);

  return {BASS, KITS, SCENES, SETS, scene, applyBassNow};
})();
