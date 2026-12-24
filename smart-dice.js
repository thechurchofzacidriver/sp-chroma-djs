'use strict';
/* ====== PHASE 2: ROLE-AWARE SMART DICE & SOUND SAFETY ====== */
const ROLE_RULES = {
  kick_sub: {
    labelFa: 'کیک و ساب',
    filters: ['lp12', 'lp24'],
    minCut: 800,
    maxCut: 16000,
    maxAttack: 0.010,
    pitchRange: [-2, 2],
    pitchList: null,
    allowOsc: false,
    maxOscMix: 0,
    allowGranular: false,
    maxGrainDens: 0,
    drumStartZero: true,
    maxReso: 0.45,
    maxDrive: 0.35
  },
  snare_clap_rim: {
    labelFa: 'اسنیر، کلپ، ریم',
    filters: ['lp12', 'hp'],
    minCut: 180,
    maxCut: 16000,
    hpMaxCut: 400,
    maxAttack: 0.010,
    pitchRange: [-3, 3],
    pitchList: null,
    allowOsc: false,
    maxOscMix: 0,
    allowGranular: false,
    maxGrainDens: 0,
    drumStartZero: true,
    maxReso: 0.45,
    maxDrive: 0.35
  },
  hat_shaker: {
    labelFa: 'هت و شیکر',
    filters: ['hp'],
    minCut: 2500,
    maxCut: 6000,
    maxAttack: 0.010,
    pitchRange: [-5, 5],
    pitchList: null,
    allowOsc: false,
    maxOscMix: 0,
    allowGranular: false,
    maxGrainDens: 0,
    drumStartZero: true,
    maxReso: 0.45,
    maxDrive: 0.30
  },
  melodic_string: {
    labelFa: 'ملودیک و استرینگ',
    filters: ['lp12', 'lp24', 'bp'],
    minCut: 420,
    maxCut: 14000,
    maxAttack: 0.300,
    pitchRange: null,
    pitchList: [0, 5, 7, 12],
    allowOsc: true,
    maxOscMix: 0.40,
    allowGranular: true,
    maxGrainDens: 0.55,
    drumStartZero: false,
    maxReso: 0.45,
    maxDrive: 0.30
  },
  vocal_user: {
    labelFa: 'وکال و سمپل کاربر',
    filters: ['lp12', 'bp'],
    minCut: 550,
    maxCut: 14000,
    maxAttack: 0.050,
    pitchRange: null,
    pitchList: [0, 5, 7],
    allowOsc: false,
    maxOscMix: 0,
    allowGranular: true,
    maxGrainDens: 0.32,
    drumStartZero: false,
    maxReso: 0.45,
    maxDrive: 0.28
  }
};

function classifyPadRole(padIdx, slot) {
  const n = ((slot && slot.name) || '').toUpperCase();
  if (padIdx === 0 || padIdx === 7 || /KICK|SUB|808|BASS/.test(n)) return 'kick_sub';
  if (padIdx === 1 || padIdx === 2 || padIdx === 5 || padIdx === 6 || /SNARE|CLAP|RIM|TOM/.test(n)) return 'snare_clap_rim';
  if (padIdx === 3 || padIdx === 4 || padIdx === 11 || /HAT|SHAK|HIHAT/.test(n)) return 'hat_shaker';
  if (padIdx === 8 || padIdx === 9 || padIdx === 10 || padIdx === 14 || padIdx === 15 || /FELT|PIANO|STR|STAB|SYN|ZAP/.test(n)) return 'melodic_string';
  return 'vocal_user';
}

function rndStep(cur, lo, hi, intensity) {
  const frac = intensity === 'mild' ? 0.10 : intensity === 'medium' ? 0.30 : 1.0;
  const span = (hi - lo) * frac;
  const target = lo + Math.random() * (hi - lo);
  const delta = (target - cur) * frac;
  let v = cur + delta;
  if (frac >= 0.99) v = target;
  return Math.max(lo, Math.min(hi, v));
}

function applySmartDice(slot, padIdx, opts) {
  opts = opts || {};
  const intensity = opts.intensity || 'medium'; // 'mild' | 'medium' | 'free'
  const locks = opts.locks || {};
  const section = opts.section || 'all'; // 'all' | 'sample' | 'synth' | 'filter' | 'mod'
  const roleKey = classifyPadRole(padIdx, slot);
  const rule = ROLE_RULES[roleKey];
  const frac = intensity === 'mild' ? 0.10 : intensity === 'medium' ? 0.30 : 1.0;
  const unlocked = k => !locks[k];

  // Safety clamps always enforced
  if (rule.drumStartZero && unlocked('startNorm')) {
    slot.startNorm = 0;
  }

  // SAMPLE section
  if (section === 'all' || section === 'sample') {
    if (!rule.drumStartZero && unlocked('startNorm')) {
      slot.startNorm = +rndStep(slot.startNorm || 0, 0, 0.22, intensity).toFixed(3);
    }
    if (unlocked('endNorm')) {
      const minEnd = Math.min(0.95, (slot.startNorm || 0) + 0.35);
      slot.endNorm = +rndStep(slot.endNorm || 1, minEnd, 1.0, intensity).toFixed(3);
    }
    if (unlocked('pitchSt')) {
      if (rule.pitchList) {
        if (Math.random() < Math.max(0.35, frac)) {
          slot.pitchSt = rule.pitchList[Math.floor(Math.random() * rule.pitchList.length)];
        }
      } else {
        const [lo, hi] = rule.pitchRange;
        slot.pitchSt = Math.round(rndStep(slot.pitchSt || 0, lo, hi, intensity));
      }
    }
    if (unlocked('fineCt')) {
      slot.fineCt = Math.round(rndStep(slot.fineCt || 0, -18, 18, intensity));
    }
    if (unlocked('pan')) {
      const panBound = roleKey === 'kick_sub' ? 0.12 : 0.65;
      slot.pan = +rndStep(slot.pan || 0, -panBound, panBound, intensity).toFixed(2);
    }
  }

  // SYNTH & GRANULAR section
  if (section === 'all' || section === 'synth') {
    if (rule.allowOsc) {
      if (unlocked('oscWave')) {
        slot.oscWave = ['off', 'sine', 'triangle', 'sawtooth'][Math.floor(Math.random() * 4)];
      }
      if (unlocked('oscMix')) {
        slot.oscMix = slot.oscWave === 'off' ? 0 : +rndStep(slot.oscMix || 0, 0.08, rule.maxOscMix, intensity).toFixed(2);
      }
      if (unlocked('oscPitch')) {
        slot.oscPitch = [0, -12, 7, 12][Math.floor(Math.random() * 4)];
      }
      if (unlocked('fmIdx')) {
        slot.fmIdx = +rndStep(slot.fmIdx || 0, 0, 0.35, intensity).toFixed(2);
      }
      if (unlocked('fmRatio')) {
        slot.fmRatio = [1, 1.5, 2, 3][Math.floor(Math.random() * 4)];
      }
    } else {
      if (unlocked('oscWave')) slot.oscWave = 'off';
      if (unlocked('oscMix')) slot.oscMix = 0;
      if (unlocked('fmIdx')) slot.fmIdx = 0;
    }

    if (rule.allowGranular) {
      if (unlocked('grainDensity')) {
        slot.grainDensity = +rndStep(slot.grainDensity || 0, 0, rule.maxGrainDens, intensity).toFixed(2);
      }
      if (unlocked('grainSize')) {
        slot.grainSize = Math.round(rndStep(slot.grainSize || 80, 50, 180, intensity));
      }
      if (unlocked('grainSpray')) {
        slot.grainSpray = +rndStep(slot.grainSpray || 0.18, 0.08, 0.55, intensity).toFixed(2);
      }
    } else {
      if (unlocked('grainDensity')) slot.grainDensity = 0;
    }
  }

  // FILTER & ENV section
  if (section === 'all' || section === 'filter') {
    if (unlocked('fltType')) {
      slot.fltType = rule.filters[Math.floor(Math.random() * rule.filters.length)];
    }
    if (unlocked('cutoff')) {
      let lo = rule.minCut, hi = rule.maxCut;
      if (roleKey === 'snare_clap_rim' && slot.fltType === 'hp') {
        lo = 80;
        hi = rule.hpMaxCut;
      }
      // Log-scale safe interpolation
      const curClamped = Math.max(lo, Math.min(hi, slot.cutoff || hi));
      const logCur = Math.log(curClamped);
      const logLo = Math.log(lo), logHi = Math.log(hi);
      slot.cutoff = Math.round(Math.exp(rndStep(logCur, logLo, logHi, intensity)));
    }
    if (unlocked('reso')) {
      slot.reso = +rndStep(slot.reso || 0, 0, rule.maxReso, intensity).toFixed(2);
    }
    if (unlocked('drive')) {
      slot.drive = +rndStep(slot.drive || 0, 0, rule.maxDrive, intensity).toFixed(2);
    }
    if (unlocked('envA')) {
      slot.envA = +rndStep(slot.envA || 0.005, 0.002, rule.maxAttack, intensity).toFixed(3);
    }
    if (unlocked('envD')) {
      const minD = roleKey === 'hat_shaker' ? 0.04 : 0.08;
      const maxD = roleKey === 'melodic_string' ? 1.1 : 0.55;
      slot.envD = +rndStep(slot.envD || 0.22, minD, maxD, intensity).toFixed(2);
    }
    if (unlocked('envS')) {
      slot.envS = +rndStep(slot.envS || 0.85, 0.25, 0.95, intensity).toFixed(2);
    }
    if (unlocked('envR')) {
      const maxR = roleKey === 'melodic_string' ? 1.4 : 0.7;
      slot.envR = +rndStep(slot.envR || 0.45, 0.06, maxR, intensity).toFixed(2);
    }
    if (unlocked('modAmt')) {
      const maxM = roleKey === 'kick_sub' ? 0.25 : 0.45;
      slot.modAmt = +rndStep(slot.modAmt || 0, -maxM * 0.5, maxM, intensity).toFixed(2);
    }
  }

  // MOD & FX section
  if (section === 'all' || section === 'mod') {
    if (unlocked('lfoWave')) {
      slot.lfoWave = ['sine', 'triangle'][Math.floor(Math.random() * 2)];
    }
    if (unlocked('lfoRate')) {
      slot.lfoRate = ['1/2', '1/4', '1/8', '1/4T'][Math.floor(Math.random() * 4)];
    }
    if (unlocked('lfoAmt')) {
      const maxLfo = roleKey === 'kick_sub' ? 0.08 : 0.35;
      slot.lfoAmt = +rndStep(slot.lfoAmt || 0, 0, maxLfo, intensity).toFixed(2);
    }
    if (unlocked('bitcrush')) {
      const maxCr = roleKey === 'kick_sub' ? 0.05 : 0.25;
      slot.bitcrush = +rndStep(slot.bitcrush || 0, 0, maxCr, intensity).toFixed(2);
    }
    if (unlocked('delaySend')) {
      const maxDly = roleKey === 'kick_sub' ? 0.08 : 0.45;
      slot.delaySend = +rndStep(slot.delaySend || 0, 0, maxDly, intensity).toFixed(2);
    }
    if (unlocked('reverbSend')) {
      const maxRev = roleKey === 'kick_sub' ? 0.12 : 0.62;
      slot.reverbSend = +rndStep(slot.reverbSend || 0, 0, maxRev, intensity).toFixed(2);
    }
  }

  // Final hard safety guards
  slot.reso = Math.min(0.45, Math.max(0, slot.reso || 0));
  slot.drive = Math.min(0.35, Math.max(0, slot.drive || 0));
  slot.envA = Math.min(rule.maxAttack, Math.max(0.002, slot.envA || 0.005));
  slot.vol = Math.min(1.2, Math.max(0.55, slot.vol || 1)); // never silent!
  if (roleKey === 'kick_sub' && slot.fltType === 'hp') slot.fltType = 'lp12';
  if (roleKey === 'kick_sub') slot.cutoff = Math.max(800, slot.cutoff || 18000);
  if (roleKey === 'hat_shaker') { slot.fltType = 'hp'; slot.cutoff = Math.min(6000, Math.max(2500, slot.cutoff || 4500)); }
  if (rule.drumStartZero) slot.startNorm = 0;

  // Audibility guards: a roll must never leave the pad (nearly) silent
  if (slot.data && slot.rate) {
    const sec = (slot.data.length / slot.rate) * Math.max(0.1, (slot.endNorm || 1) - (slot.startNorm || 0))
      / Math.pow(2, (slot.pitchSt || 0) / 12);
    slot.envA = Math.max(0.002, Math.min(slot.envA, sec * 0.08));
  }
  if (slot.fltType === 'bp') { slot.fltType = 'lp12'; } // band-pass could mute low samples
  if ((slot.fltType === 'lp12' || slot.fltType === 'lp24') && roleKey !== 'kick_sub') {
    slot.cutoff = Math.max(roleKey === 'snare_clap_rim' ? 2200 : 1400, slot.cutoff);
  }
  slot.modAmt = Math.max(-0.08, slot.modAmt || 0);

  return { roleKey, roleLabel: rule.labelFa };
}

window.SP_SMART_DICE = { ROLE_RULES, classifyPadRole, applySmartDice };
