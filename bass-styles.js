'use strict';
/* Rules of the bass dice, one entry per style. Add a style here without touching the generator.
   hits: step -> weight. 1 = always played; smaller weights follow the density slider; missing = never.
   preset: sound taken from SP_PRESETS.BASS. tones: weights of [root, third, fifth].
   passing / octave / slide: chances per note. accents: steps that are usually accented. */
window.SP_BASS_STYLES = {
  trap:    {name:'808 Trap',       preset:'sub808',  hits:{0:1, 3:.35, 6:.6, 7:.3, 10:.6, 11:.35, 14:.3, 15:.2}, tones:[6,1,2], passing:.1, octave:.2, slide:.4, accents:[0]},
  house:   {name:'House offbeat',  preset:'house',   hits:{2:1, 6:1, 10:1, 14:1, 3:.2, 7:.25, 11:.2, 15:.35}, tones:[5,1,2], passing:.15, octave:.15, slide:0, accents:[10]},
  rolling: {name:'Rolling techno', preset:'rolling', hits:{2:1, 6:1, 10:1, 14:1, 1:.8, 3:.85, 5:.8, 7:.85, 9:.8, 11:.85, 13:.8, 15:.85}, tones:[12,0,1], passing:.12, octave:.05, slide:0, accents:[3,7,11,15]},
  acid:    {name:'Acid 303',       preset:'acid',    hits:{0:1, 2:.6, 3:.6, 4:.3, 6:.6, 7:.55, 8:.35, 10:.6, 11:.55, 12:.3, 13:.55, 14:.65, 15:.5}, tones:[4,2,2], passing:.35, octave:.3, slide:.45, accents:[0,3,7,11,14]},
  reese:   {name:'Reese DnB',      preset:'reese',   hits:{0:1, 3:.5, 6:.2, 8:.7, 11:.45, 12:.4, 14:.2}, tones:[4,2,2], passing:.15, octave:.05, slide:.4, accents:[0]},
  garage:  {name:'UK Garage 2-step', preset:'garage', hits:{0:1, 3:.6, 6:.7, 7:.4, 10:.8, 13:.5, 14:.4}, tones:[4,3,2], passing:.2, octave:.15, slide:.3, accents:[0,10]},
  psy:     {name:'Psytrance',      preset:'psy',     hits:{2:1, 3:1, 6:1, 7:1, 10:1, 11:1, 14:1, 15:1, 1:.9, 5:.9, 9:.9, 13:.9}, tones:[25,0,1], passing:.04, octave:.02, slide:0, accents:[]},
  dub:     {name:'Dub',            preset:'dub',     hits:{0:1, 3:.5, 6:.6, 8:.2, 10:.55, 12:.45, 13:.3}, tones:[4,2,3], passing:.15, octave:.05, slide:.25, accents:[0]}
};
