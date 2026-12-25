
'use strict';
window.addEventListener('error', e => { const b = document.getElementById('err'); if (b) { b.style.display='block'; b.textContent='ERR: '+e.message; } });
const $ = s => document.querySelector(s);
const clamp = (x,a,b) => x<a?a:x>b?b:x;
const f2 = x => Math.round(x*100)/100;
const stepDurOf = bpm => 60/bpm/4;
const swingOff = (s,sw,bpm) => s%2===1 ? sw*0.5*stepDurOf(bpm) : 0;

/* ====== PORTABLE SP-CHROMA DSP ATOM (Worklet-ready) ====== */
const spSampler = (ctx) => {
  const sr=(ctx&&ctx.sampleRate)||44100, PI=Math.PI, TAU=PI*2, tanh=Math.tanh, clamp=(x,a,b)=>x<a?a:x>b?b:x;
  const DEF={volume:0,cutoff:18000,resonance:0.18,drive:0.12,delayMix:0.18,delayFb:0.38,reverb:0.24,reverbSize:0.62,chorus:0.1,phaser:0,lofi:0,bpm:118};
  const sm={vol:1,cut:18000,res:0.18,drv:0.12};
  const fs=[{ic1:0,ic2:0},{ic1:0,ic2:0}];
  const DN=Math.ceil(sr*2.2), dly={b:[new Float32Array(DN),new Float32Array(DN)],w:0,t:sr*0.32,lp:[0,0]};
  const CT=[1116,1188,1277,1356,1422,1491], AT=[556,441,341];
  const rev={c:[[],[]],ci:[[],[]],cd:[[],[]],a:[[],[]],ai:[[],[]]};
  for(let c=0;c<2;c++){for(let k=0;k<6;k++){rev.c[c].push(new Float32Array(Math.round((CT[k]+c*23)*sr/44100)));rev.ci[c].push(0);rev.cd[c].push(0);}for(let k=0;k<3;k++){rev.a[c].push(new Float32Array(Math.round((AT[k]+c*23)*sr/44100)));rev.ai[c].push(0);}}
  const lof={n:0,h:[0,0]};
  const smCo=1-Math.exp(-1/(0.008*sr)), dLP=1-Math.exp(-TAU*3200/sr);
  return (inputs,outputs,params) => {
    const out=outputs[0]; if(!out||!out.length)return;
    const n=out[0].length, inp=(inputs&&inputs[0])||[], inL=inp[0]||null, inR=inp[1]||inL;
    const p=Object.assign({},DEF,params||{});
    const dTarget=clamp(60/clamp(p.bpm,40,200)*0.75*sr, 32, DN-4);
    const rvFb=0.72+clamp(p.reverbSize,0,1)*0.25;
    for(let i=0;i<n;i++){
      sm.vol+=(Math.pow(10,clamp(p.volume,-40,6)/20)-sm.vol)*smCo;
      sm.cut+=(clamp(p.cutoff,120,sr*0.44)-sm.cut)*smCo;
      sm.res+=(clamp(p.resonance,0,0.92)-sm.res)*smCo;
      sm.drv+=(clamp(p.drive,0,1)-sm.drv)*smCo;
      let L=inL?inL[i]:0, R=inR?inR[i]:0;
      if(sm.drv>0.01){const g=1+sm.drv*10, nm=1/tanh(1+sm.drv*3.5); L=tanh(L*g)*nm; R=tanh(R*g)*nm;}
      if(p.lofi>0.5){if(++lof.n>=4){lof.n=0;lof.h[0]=Math.round(L*32)/32;lof.h[1]=Math.round(R*32)/32;}L=lof.h[0];R=lof.h[1];}
      const g=Math.tan(PI*sm.cut/sr), k=2-2*Math.min(sm.res,0.9), a1=1/(1+g*(g+k)), a2=g*a1, a3=g*a2;
      for(let c=0;c<2;c++){const st=fs[c],x=c?R:L,v3=x-st.ic2,v1=a1*st.ic1+a2*v3,v2=st.ic2+a2*st.ic1+a3*v3;st.ic1=2*v1-st.ic1;st.ic2=2*v2-st.ic2;if(c)R=v2;else L=v2;}
      if(p.delayMix>0.01){
        dly.t+=(dTarget-dly.t)*0.0006; let rp=dly.w-dly.t; while(rp<0)rp+=DN;
        const i0=rp|0, rl=dly.b[0][i0], rr=dly.b[1][i0];
        dly.lp[0]+=dLP*(rl-dly.lp[0]); dly.lp[1]+=dLP*(rr-dly.lp[1]);
        const m=(L+R)*0.5; dly.b[0][dly.w]=m+dly.lp[1]*clamp(p.delayFb,0,0.88); dly.b[1][dly.w]=dly.lp[0]*clamp(p.delayFb,0,0.88);
        dly.w=(dly.w+1)%DN; L+=rl*p.delayMix; R+=rr*p.delayMix;
      }
      if(p.reverb>0.01){
        const x=(L+R)*0.018;
        for(let c=0;c<2;c++){
          let acc=0;
          for(let k=0;k<6;k++){const b=rev.c[c][k],j=rev.ci[c][k],r=b[j];rev.cd[c][k]=r*0.65+rev.cd[c][k]*0.35;b[j]=x+rev.cd[c][k]*rvFb;rev.ci[c][k]=(j+1)%b.length;acc+=r;}
          for(let k=0;k<3;k++){const b=rev.a[c][k],j=rev.ai[c][k],r=b[j],v=acc+0.5*r;b[j]=v;acc=r-0.5*v;rev.ai[c][k]=(j+1)%b.length;}
          if(c)R+=acc*p.reverb*2.1; else L+=acc*p.reverb*2.1;
        }
      }
      out[0][i]=clamp(L*sm.vol,-0.98,0.98); if(out[1])out[1][i]=clamp(R*sm.vol,-0.98,0.98);
    }
  };
};

/* ====== STATE ====== */
const PAD_COLORS = [
  '#FF4D6D','#FF4D6D','#FF4D6D','#FFB020',
  '#FFB020','#FFB020','#FFB020','#FF4D6D',
  '#22D3EE','#22D3EE','#22D3EE','#FFB020',
  '#A78BFA','#A78BFA','#22D3EE','#22D3EE'
];
const KIT_NAMES = ['808 KICK','SNARE','CLAP','CH HAT','OH HAT','RIM','TOM L','SUB 808','FELT C','FELT Eb','STRINGS','SHAKER','VOX A','VOX B','STAB','ZAP'];
const DEFAULT_CHOKE = [0,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0];

function makePat(){
  return {len:16, steps:Array.from({length:16},()=>new Array(16).fill(false)), vel:Array.from({length:16},()=>new Array(16).fill(0.9)), prob:Array.from({length:16},()=>new Array(16).fill(1)), rat:Array.from({length:16},()=>new Array(16).fill(1))};
}

const S = {
  on:false, ctx:null, node:null, fx:'worklet', padBus:null, djGain:null, master:null, analyser:null,
  bass:SP_BASS.defaults(), bassNext:null, beatLock:false, muteNext:new Map(),
  chords:SP_CHORD.defaults(), chordNext:null, chordBar:0,
  playing:false, rec:false, hold:false, song:false, muteMode:false, padMode:'play',
  bpm:118, swing:0.22, pat:0, sel:0, lane:'trig', curGenre:'burial',
  params:{volume:0,cutoff:14000,resonance:0.2,drive:0.15,delayMix:0.22,delayFb:0.42,reverb:0.28,reverbSize:0.65,lofi:0,bpm:118},
  slots:new Array(16).fill(null),
  patterns:[makePat(),makePat(),makePat(),makePat()],
  chokeMap:{}, activeVoices:{}, held:{}, djTracks:[], djActive:null,
  as:{on:false, key:'deep', idx:0, interval:60, elapsed:0, timer:0},
  synth:{engB:'modal', chord:'min7', fm:0.35, sub:0.4, cut:2200, dec:0.6},
  waveDirty:true, taps:[], playhead:null, padClip:null, holdAud:{on:false,timer:0}, undoStack:[]
};

/* ====== GENRES & ARTIST VIBES (Burial, Nils Frahm, Ólafur Arnalds, Disco + more!) ====== */
const GENRES = {
  burial:  {name:'Burial',       col:'#96b8ff', bpm:136, swing:0.48, fx:{cutoff:3600,resonance:0.25,drive:0.22,delayMix:0.34,delayFb:0.52,reverb:0.64,reverbSize:0.88,lofi:1}, pat:{0:[0,10],5:[4,12],3:[1,3,6,9,13,15],7:[0,10],12:[2,11],13:[7]}, prob:{12:{11:0.75},3:{1:0.7,9:0.65}}, tip:'🌧 <b>Burial (136 BPM):</b> ۲-استپ دودی با سوئینگ سنگین ۴۸٪، ریم‌شات، ساب 808 عمیق و چرخش وکال‌های محو در ریورب بزرگ.'},
  nils:    {name:'Nils Frahm',   col:'#ffe79b', bpm:94,  swing:0.18, fx:{cutoff:4800,resonance:0.15,drive:0.12,delayMix:0.36,delayFb:0.48,reverb:0.58,reverbSize:0.84,lofi:0}, pat:{8:[0,3,6,10,13],9:[2,8,14],11:[1,5,9,13],0:[0,8],7:[0]}, prob:{8:{3:0.75,13:0.8},11:{5:0.6}}, tip:'🎹 <b>Nils Frahm (94 BPM):</b> گرمای ارگانیک Felt Piano همراه با آرپژهای زنده و دیلی مخملی.'},
  olafur:  {name:'Ólafur',       col:'#d2b3ff', bpm:76,  swing:0.12, fx:{cutoff:3200,resonance:0.18,drive:0.06,delayMix:0.42,delayFb:0.55,reverb:0.82,reverbSize:0.95,lofi:0}, pat:{10:[0,8],8:[2,10],9:[6,14],7:[0],11:[4,12]}, prob:{11:{4:0.6,12:0.5},8:{10:0.75}}, tip:'❄️ <b>Ólafur Arnalds (76 BPM):</b> فضای سینمایی و شکننده با استرینگ‌های کشیده و ریورب طولانی.'},
  disco:   {name:'Disco',        col:'#ff96ab', bpm:118, swing:0.14, fx:{cutoff:15500,resonance:0.24,drive:0.18,delayMix:0.18,delayFb:0.32,reverb:0.22,reverbSize:0.48,lofi:0}, pat:{0:[0,4,8,12],2:[4,12],4:[2,6,10,14],7:[0,3,6,10,14],14:[2,7,10,14],11:[1,5,9,13]}, tip:'🪩 <b>Disco (118 BPM):</b> کیک چهارضرب (4-on-the-floor)، کلپ پرانرژی، های‌هت باز بین ضرب و استب‌های رقصان!'},
  fgarage: {name:'Future Garage',col:'#93ddff', bpm:134, swing:0.44, fx:{cutoff:5200,resonance:0.28,drive:0.15,delayMix:0.36,delayFb:0.5,reverb:0.56,reverbSize:0.84,lofi:0}, pat:{0:[0,7,10],1:[4,12],5:[2,11,14],3:[1,3,6,9,10,14],7:[0,10],12:[0,12]}, tip:'✨ <b>Future Garage:</b> اتمسفر احساسی شبانه با سوئینگ ۴۴٪ و بیس‌های نرم.'},
  trap:    {name:'Trap 808',     col:'#ffb8a0', bpm:140, swing:0.08, fx:{cutoff:14500,resonance:0.22,drive:0.28,delayMix:0.16,delayFb:0.3,reverb:0.22,reverbSize:0.52,lofi:0}, pat:{0:[0,7,10],7:[0,7,10],1:[8],2:[8],3:[0,2,4,6,8,10,12,13,14,15]}, rat:{3:{12:3,14:2,15:3}}, tip:'🔥 <b>Trap 808 (140 BPM):</b> اسنیر روی ضرب سوم، 808 سنگین و رول های‌هت سریع (Ratchet).'},
  deep:    {name:'Deep',         col:'#96f0c8', bpm:118, swing:0.2,  fx:{cutoff:2400,resonance:0.3,drive:0.18,delayMix:0.3,delayFb:0.46,reverb:0.44,reverbSize:0.72,lofi:0}, pat:{0:[0,4,8,12],5:[4,12],3:[2,6,10,14],7:[0,6,10,14],14:[2,12]}, tip:'🌊 <b>Deep (118 BPM):</b> وایب عمیق با فیلتر بسته و بیس گرم.'},
  dark:    {name:'Dark',         col:'#ff5d6e', bpm:128, swing:0.08, fx:{cutoff:1800,resonance:0.5,drive:0.48,delayMix:0.24,delayFb:0.42,reverb:0.38,reverbSize:0.78,lofi:0}, pat:{0:[0,4,8,12,15],1:[4,12],3:[2,6,10,14],7:[0,3,6,9,12],15:[7]}, rat:{0:{15:2}}, tip:'🌑 <b>Dark (128 BPM):</b> کوبنده و تاریک با Drive بالا و فیلتر تیز.'},
  trippy:  {name:'Trippy',       col:'#ffb3f0', bpm:96,  swing:0.32, fx:{cutoff:4800,resonance:0.44,drive:0.16,delayMix:0.48,delayFb:0.66,reverb:0.56,reverbSize:0.86,lofi:0}, pat:{0:[0,5,10],5:[4,11],3:[1,3,6,9,13,15],4:[7,14],12:[2,11]}, rat:{3:{13:3}}, tip:'🍄 <b>Trippy:</b> ریتم‌های معلق با دیلی طولانی و اتمسفر سایکدلیک.'},
  space:   {name:'Space',        col:'#93ddff', bpm:82,  swing:0.18, fx:{cutoff:6000,resonance:0.28,drive:0.06,delayMix:0.52,delayFb:0.64,reverb:0.8,reverbSize:0.94,lofi:0}, pat:{0:[0,10],10:[0,8],4:[8,14],11:[2,6,11],14:[0,13]}, tip:'🪐 <b>Space:</b> فضای بی‌وزن و کیهانی با ریورب طولانی.'},
  psy:     {name:'Psytrance',    col:'#baf29b', bpm:138, swing:0.0,  fx:{cutoff:11500,resonance:0.52,drive:0.26,delayMix:0.34,delayFb:0.48,reverb:0.28,reverbSize:0.56,lofi:0}, pat:{0:[0,4,8,12],1:[4,12],3:[2,6,10,14],7:[1,2,3,5,6,7,9,10,11,13,14,15],15:[3,11,15]}, tip:'⚡ <b>Psytrance (138 BPM):</b> بیس‌های غلطان ۱۶تایی با کیک چهارضرب.'},
  lofi:    {name:'Lo-Fi',        col:'#ffe79b', bpm:78,  swing:0.38, fx:{cutoff:3400,resonance:0.2,drive:0.18,delayMix:0.16,delayFb:0.28,reverb:0.34,reverbSize:0.62,lofi:1}, pat:{0:[0,7,10],1:[4,12],3:[0,2,4,6,8,10,12,14],8:[0,6,12],14:[0,12]}, tip:'☕ <b>Lo-Fi (78 BPM):</b> گرم و نوستالژیک با سوئینگ تنبل.'}
};

const SCENARIOS = {
  deep:  ['olafur','nils','burial','deep','fgarage'],
  party: ['disco','fgarage','trap','dark','psy'],
  dark:  ['burial','dark','fgarage','trippy','space']
};
let CUSTOM_QUEUE = [
  {g:'olafur', d:30},
  {g:'burial', d:60},
  {g:'disco',  d:60},
  {g:'psy',    d:60}
];
function activeQueue(){
  if (S.as.key === 'custom' && CUSTOM_QUEUE.length) return CUSTOM_QUEUE;
  return (SCENARIOS[S.as.key] || SCENARIOS.deep).map(g => ({g, d:S.as.interval||60}));
}
function renderCustomQueue(){
  const w = $('#asCustomList'); if (!w) return;
  w.innerHTML = '';
  CUSTOM_QUEUE.forEach((it, idx) => {
    const r = document.createElement('div'); r.className = 'pl-item';
    const gname = GENRES[it.g] ? GENRES[it.g].name : it.g;
    const dtxt = it.d >= 60 ? (it.d/60)+'m' : it.d+'s';
    r.innerHTML = `<span class="pl-name">${idx+1}. ${gname} · <b style="color:var(--sky)">${dtxt}</b></span><button class="gbtn" style="--bc:var(--coral);padding:2px 6px" type="button">✕</button>`;
    r.querySelector('button').addEventListener('click', () => { CUSTOM_QUEUE.splice(idx, 1); renderCustomQueue(); updateAsUI(); });
    w.appendChild(r);
  });
}

/* ====== BESPOKE SYNTH KIT (Includes 808 Sub, Burial Vox, Nils Felt Piano, Ólafur Strings!) ====== */
function ensureSlotDefaults(slot){
  if (!slot) return slot;
  const defs = {
    mode:'oneshot', startNorm:0, endNorm:1, pitchSt:0, fineCt:0, pan:0,
    oscWave:'off', oscPitch:0, oscMix:0, fmIdx:0, fmRatio:2.0,
    grainSize:80, grainDensity:0, grainSpray:0.18,
    fltType:'lp12', reso:0, drive:0,
    envA:0.005, envD:0.22, envS:0.85, envR:0.45,
    modA:0.005, modD:0.24, modAmt:0, modTarget:'cutoff',
    lfoWave:'sine', lfoRate:'1/4', lfoAmt:0, lfoTarget:'cutoff',
    bitcrush:0, delaySend:0, reverbSend:0,
    bufRev:null
  };
  for (const k in defs) if (slot[k] === undefined) slot[k] = defs[k];
  delete slot.mac; delete slot.macros; // older per-pad macro amounts
  const rename = {mode:{sample:'oneshot', pp:'pingpong'}, fltType:{lowpass:'lp12', highpass:'hp', bandpass:'bp', notch:'lp12'},
    lfoTarget:{cut:'cutoff', vol:'level'}, modTarget:{cut:'cutoff', fm:'cutoff'}};
  for (const k in rename) if (rename[k][slot[k]]) slot[k] = rename[k][slot[k]];
  if (slot.grainSize > 0 && slot.grainSize < 1) slot.grainSize = Math.round(slot.grainSize * 1000);
  slot.grainSize = clamp(+slot.grainSize || 80, 20, 300);
  slot.grainDensity = clamp(+slot.grainDensity || 0, 0, 1);
  return slot;
}
function padSoundForPlay(slot){
  const short = SP_FX.macros(S.params).short;
  if (!short) return slot;
  const sound = Object.assign({}, slot);
  const seconds = slot.data ? slot.data.length / slot.rate * (slot.endNorm - slot.startNorm) : 1;
  sound.envD = Math.max(slot.envD * (1 - 0.75 * short), Math.min(slot.envD, 0.15, seconds * 0.3));
  sound.envS = slot.envS * (1 - 0.75 * short);
  sound.envR = slot.envR * (1 - 0.85 * short);
  return sound;
}
function getPingPongBuf(slot){
  if (slot.bufPP) return slot.bufPP;
  const s0 = clamp(Math.floor(slot.startNorm * slot.data.length), 0, Math.max(0, slot.data.length - 16));
  const e0 = clamp(Math.floor(slot.endNorm * slot.data.length), s0 + 16, slot.data.length);
  const segLen = e0 - s0;
  const b = S.ctx.createBuffer(1, segLen * 2, slot.rate);
  const ch = b.getChannelData(0);
  for (let i = 0; i < segLen; i++) {
    ch[i] = slot.data[s0 + i];
    ch[segLen + i] = slot.data[e0 - 1 - i];
  }
  slot.bufPP = b;
  return b;
}
function makeCrushCurve(amt){
  const n = 512, c = new Float32Array(n);
  const steps = Math.max(2, Math.round(64 - clamp(amt,0,1) * 60));
  for (let i = 0; i < n; i++) {
    const x = (i * 2 / (n - 1)) - 1;
    c[i] = Math.round(x * steps) / steps;
  }
  return c;
}
function lfoRateHz(rateStr, bpm){
  const beatHz = clamp(bpm || 118, 40, 200) / 60;
  const mult = {'1/1':0.25,'1/2':0.5,'1/4':1,'1/8':2,'1/16':4,'1/4T':1.5,'1/8T':3}[rateStr] || 1;
  return beatHz * mult;
}
function updatePitchFromStFine(slot){
  slot.pitch = Math.pow(2, ((slot.pitchSt || 0) + (slot.fineCt || 0) / 100) / 12);
}
function updateStartEndFromNorm(slot){
  slot.startNorm = clamp(slot.startNorm ?? 0, 0, 0.95);
  slot.endNorm = clamp(slot.endNorm ?? 1, slot.startNorm + 0.04, 1);
  slot.start = Math.floor(slot.startNorm * slot.data.length);
  slot.end = Math.max(slot.start + 16, Math.floor(slot.endNorm * slot.data.length));
  slot.bufPP = null;
}

function buildKit(sr){
  const mk = s => new Float32Array(Math.round(s*sr)), nz = () => Math.random()*2-1;
  const norm = (d,pk=0.88) => { let m=0; for(let i=0;i<d.length;i++) m=Math.max(m,Math.abs(d[i])); if(m>0){const g=pk/m; for(let i=0;i<d.length;i++) d[i]*=g;} return d; };
  const lp = (d,fc) => { const a=1-Math.exp(-2*Math.PI*fc/sr); let y=0; for(let i=0;i<d.length;i++){y+=a*(d[i]-y);d[i]=y;} return d; };
  const hp = (d,fc) => { const a=1-Math.exp(-2*Math.PI*fc/sr); let y=0; for(let i=0;i<d.length;i++){y+=a*(d[i]-y);d[i]-=y;} return d; };
  const out = [];
  // 0: 808 Kick
  {const d=mk(0.55);let ph=0;for(let i=0;i<d.length;i++){const f=48+145*Math.exp(-i/(0.012*sr));ph+=2*Math.PI*f/sr;d[i]=Math.tanh(Math.sin(ph)*1.6)*Math.exp(-i/(0.19*sr))+nz()*0.25*Math.exp(-i/(0.002*sr));}out.push(norm(d));}
  // 1: Snare
  {const d=mk(0.28);for(let i=0;i<d.length;i++){const t=i/sr;d[i]=Math.sin(2*Math.PI*190*t)*0.5*Math.exp(-i/(0.05*sr))+nz()*Math.exp(-i/(0.09*sr));}out.push(norm(hp(d,750)));}
  // 2: Clap
  {const d=mk(0.32);for(let i=0;i<d.length;i++){const t=i/sr;let e=Math.exp(-i/(0.095*sr));if(t<0.028)e=Math.max(e,(t%0.009)<0.005?1:0.15);d[i]=nz()*e;}out.push(norm(lp(hp(d,700),6500)));}
  // 3: CH Hat
  {const d=mk(0.08);for(let i=0;i<d.length;i++)d[i]=nz()*Math.exp(-i/(0.018*sr));out.push(norm(hp(d,5500),0.75));}
  // 4: OH Hat
  {const d=mk(0.38);for(let i=0;i<d.length;i++)d[i]=nz()*Math.exp(-i/(0.12*sr));out.push(norm(hp(d,4800),0.72));}
  // 5: Rim
  {const d=mk(0.07);for(let i=0;i<d.length;i++){const t=i/sr;d[i]=Math.sin(2*Math.PI*1520*t)*Math.exp(-i/(0.01*sr))+nz()*0.5*Math.exp(-i/(0.003*sr));}out.push(norm(d,0.8));}
  // 6: Tom L
  {const d=mk(0.34);let ph=0;for(let i=0;i<d.length;i++){ph+=2*Math.PI*(80+60*Math.exp(-i/(0.03*sr)))/sr;d[i]=Math.sin(ph)*Math.exp(-i/(0.11*sr));}out.push(norm(d));}
  // 7: Deep Sub 808 Bass
  {const d=mk(0.75);let ph=0;for(let i=0;i<d.length;i++){const f=55+28*Math.exp(-i/(0.02*sr));ph+=2*Math.PI*f/sr;d[i]=Math.tanh(Math.sin(ph)*1.8)*Math.exp(-i/(0.42*sr));}out.push(norm(lp(d,340),0.9));}
  // 8: Nils Frahm Felt Piano C
  {const d=mk(1.25);for(let i=0;i<d.length;i++){const t=i/sr;d[i]=(Math.sin(2*Math.PI*261.6*t)+0.4*Math.sin(2*Math.PI*523.2*t)+0.15*nz()*Math.exp(-t/0.025))*Math.min(1,t/0.008)*Math.exp(-t/0.55);}out.push(norm(lp(d,1650),0.78));}
  // 9: Nils Frahm Felt Piano Eb
  {const d=mk(1.25);for(let i=0;i<d.length;i++){const t=i/sr;d[i]=(Math.sin(2*Math.PI*311.1*t)+0.35*Math.sin(2*Math.PI*622.2*t)+0.15*nz()*Math.exp(-t/0.025))*Math.min(1,t/0.008)*Math.exp(-t/0.55);}out.push(norm(lp(d,1650),0.78));}
  // 10: Ólafur Arnalds Chamber Strings
  {const d=mk(1.9);const F=[130.8,196,233.1,311.1];for(let i=0;i<d.length;i++){const t=i/sr;let s=0;for(let k=0;k<4;k++)s+=Math.sin(2*Math.PI*F[k]*t*(1+0.002*Math.sin(t*4)));d[i]=s/4*Math.min(1,t/0.35)*Math.exp(-t/1.15);}out.push(norm(lp(d,1400),0.72));}
  // 11: Shaker
  {const d=mk(0.14);for(let i=0;i<d.length;i++)d[i]=nz()*Math.min(1,i/(0.008*sr))*Math.exp(-i/(0.032*sr));out.push(norm(hp(d,4200),0.68));}
  // 12: Burial Vocal Chop A (haunting formant tone)
  {const d=mk(0.65);for(let i=0;i<d.length;i++){const t=i/sr,f=261.6*(1-0.06*t);d[i]=(Math.sin(2*Math.PI*f*t)*0.6+Math.sin(2*Math.PI*f*2.02*t)*0.3+Math.sin(2*Math.PI*f*3*t)*0.12)*Math.min(1,t/0.02)*Math.exp(-t/0.26);}out.push(norm(lp(d,1150),0.8));}
  // 13: Burial Vocal Chop B
  {const d=mk(0.65);for(let i=0;i<d.length;i++){const t=i/sr,f=349.2*(1+0.04*Math.sin(t*5));d[i]=(Math.sin(2*Math.PI*f*t)*0.6+Math.sin(2*Math.PI*f*1.5*t)*0.25)*Math.min(1,t/0.02)*Math.exp(-t/0.28);}out.push(norm(lp(d,1350),0.78));}
  // 14: Disco Chord Stab
  {const d=mk(0.45);const F=[220,261.6,329.6,392];for(let i=0;i<d.length;i++){const t=i/sr;let s=0;for(let k=0;k<4;k++)s+=(2*((F[k]*t)%1)-1);d[i]=s/4*Math.exp(-t/0.14);}out.push(norm(lp(d,2400),0.8));}
  // 15: Zap FX
  {const d=mk(0.3);let ph=0;for(let i=0;i<d.length;i++){ph+=2*Math.PI*(90+1400*Math.exp(-i/(0.06*sr)))/sr;d[i]=Math.sin(ph)*Math.exp(-i/(0.09*sr));}out.push(norm(d,0.75));}
  return out.map((d,i)=>ensureSlotDefaults({name:KIT_NAMES[i],data:d,rate:sr,start:0,end:d.length,vol:1,pitch:1,cutoff:18000,dec:2.5,choke:DEFAULT_CHOKE[i],mute:false,buf:null}));
}

function getBuf(slot){ if(!slot.buf){ const b=S.ctx.createBuffer(1,slot.data.length,slot.rate); b.getChannelData(0).set(slot.data); slot.buf=b; } return slot.buf; }
function toast(m){ $('#status').textContent = m; }

/* ====== AUDIO ENGINE ====== */
function workletSrc(){
  return 'const spSampler='+spSampler.toString()+';\n'+`
class DSP extends AudioWorkletProcessor{
  constructor(){super();this.atom=spSampler({sampleRate});this.p={};this.port.onmessage=e=>{this.p=e.data;};}
  process(inputs,outputs){const out=outputs[0],inp=inputs[0]||[];this.atom([inp],[out],this.p);return true;}
}
registerProcessor('sp-djs',DSP);`;
}
function makeDriveCurve(amt){ return window.SP_AUDIO.makeDriveCurve(amt); }
function makeReverbIR(ctx, sec, decay){ return window.SP_AUDIO.makeReverbIR(ctx, sec || (S.ecoMode ? 0.6 : 1.2), decay || 2.8); }
async function buildEngine(){
  const AC = window.AudioContext || window.webkitAudioContext;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') || window.innerWidth <= 900;
  // Start in full quality on mobile; auto-switch to eco only when scheduling falls behind (unless user chose)
  if (navigator.audioSession && 'type' in navigator.audioSession) {
    try { navigator.audioSession.type = 'playback'; } catch(e){}
  }
  const latHint = (isMobile || S.ecoMode) ? 'playback' : 'interactive';
  S.ctx = new AC({ latencyHint: latHint });
  S.padBus = S.ctx.createGain(); S.padBus.gain.value = 0.62; // headroom for polyphonic sum
  S.djGain = S.ctx.createGain(); S.djGain.gain.value = 0.35;

  // Global safe FX chain (neutral Drive at 0, capped resonance, single shared Reverb)
  S.flt = S.ctx.createBiquadFilter(); S.flt.type = 'lowpass'; S.flt.frequency.value = S.params.cutoff; S.flt.Q.value = 0.9;
  S.drv = S.ctx.createWaveShaper(); S.drv.curve = makeDriveCurve(Math.min(0.35, S.params.drive || 0)); S.drv.oversample = S.ecoMode ? 'none' : '2x';
  S.dly = S.ctx.createDelay(2.0); S.dly.delayTime.value = Math.min(1.5, 60/S.bpm*0.75);
  S.dlyFb = S.ctx.createGain(); S.dlyFb.gain.value = Math.min(0.75, S.params.delayFb || 0.35);
  S.dlyMix = S.ctx.createGain(); S.dlyMix.gain.value = Math.min(0.6, S.params.delayMix || 0.18);

  // Single shared Reverb (replaces duplicate 2.4s ConvolverNodes)
  const revSec = S.ecoMode ? 0.6 : 1.2;
  S.rev = S.ctx.createConvolver(); S.rev.buffer = makeReverbIR(S.ctx, revSec, 2.8);
  S.revMix = S.ctx.createGain(); S.revMix.gain.value = Math.min(0.55, (S.params.reverb || 0.24) * 0.55);
  S.sendDly = S.dly;
  S.sendRev = S.rev;

  // Phone Speaker protection HPF (88 Hz) — active only when user toggles Phone Speaker mode
  S.spkHpf = S.ctx.createBiquadFilter(); S.spkHpf.type = 'highpass'; S.spkHpf.frequency.value = S.phoneSpeaker ? 88 : 10; S.spkHpf.Q.value = 0.707;

  // Output True-Peak Look-Ahead Limiter (-1.0 dBFS ceiling) via AudioWorklet with fallback
  S.limFallback = S.ctx.createDynamicsCompressor();
  S.limFallback.threshold.value = -2.0;
  S.limFallback.knee.value = 0;
  S.limFallback.ratio.value = 20;
  S.limFallback.attack.value = 0.001;
  S.limFallback.release.value = 0.085;
  S.lim = S.limFallback;
  S.limType = 'compressor';

  if (S.ctx.audioWorklet && typeof Blob !== 'undefined') {
    try {
      const wb = new Blob([window.SP_AUDIO.limiterWorkletSource()], { type: 'application/javascript' });
      const wurl = URL.createObjectURL(wb);
      await S.ctx.audioWorklet.addModule(wurl);
      URL.revokeObjectURL(wurl);
      S.lim = new AudioWorkletNode(S.ctx, 'sp-true-limiter', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
      S.limType = 'worklet';
    } catch(err) {
      S.lim = S.limFallback;
      S.limType = 'compressor';
    }
  }

  S.master = S.ctx.createGain(); S.master.gain.value = S.limType === 'worklet' ? 0.96 : 0.86;
  S.analyser = S.ctx.createAnalyser(); S.analyser.fftSize = 256;

  // Routing: padBus + djGain -> drive -> filter -> (dry + delay + shared reverb) -> spkHpf -> limiter -> master -> analyser -> dest
  S.mxStage = SP_FX.createStage(S.ctx);
  S.padBus.connect(S.mxStage.input); S.djGain.connect(S.mxStage.input);
  S.mxStage.output.connect(S.drv);
  // Only these two buses are pumped by the kick; the drums never are.
  S.duckPads = S.ctx.createGain(); S.duckPads.connect(S.padBus);
  S.duckBass = S.ctx.createGain(); S.duckBass.connect(S.mxStage.input);
  S.bassVoice = SP_BASS.createVoice(S.ctx, S.duckBass);
  S.bassVoice.update(S.bass, true);
  // The chord pad shares the bass bus: same kick pump, macros and reverb send.
  S.chordVoice = SP_CHORD.createVoice(S.ctx, S.duckBass);
  S.chordVoice.update(S.chords);
  S.drv.connect(S.flt);
  S.flt.connect(S.spkHpf);
  S.flt.connect(S.dly); S.dly.connect(S.dlyFb); S.dlyFb.connect(S.dly); S.dly.connect(S.dlyMix); S.dlyMix.connect(S.spkHpf);
  S.flt.connect(S.rev); S.rev.connect(S.revMix); S.revMix.connect(S.spkHpf);
  S.lim.connect(S.master);
  S.master.connect(S.analyser);
  S.analyser.connect(S.ctx.destination);
  SP_PERF.connect();
  S.fx = S.limType;
  const lb = document.getElementById('v2LimBadge');
  if (lb) lb.textContent = S.limType === 'worklet' ? 'WORKLET -1dBFS' : 'LIM -1dBFS';
  if (!S.slots || !S.slots.length) S.slots = buildKit(44100);
  if (typeof restoreUserSamplesFromIDB === 'function') restoreUserSamplesFromIDB();
}
function applyParams(){
  S.params.bpm = S.bpm;
  if (!S.ctx || !S.flt) return;
  const now = S.ctx.currentTime;
  const fx = SP_FX.effective(S.params);
  if (S.mxStage) S.mxStage.set(S.params, true);
  if (S.bassVoice) { S.bassVoice.setTone(SP_FX.bassTone(S.params)); bassUpdate(); }
  if (S.chordVoice) { S.chordVoice.setTone(SP_FX.bassTone(S.params)); chordUpdate(); }
  const safeRes = clamp(fx.resonance || 0, 0, 0.45);
  const safeDrv = clamp(fx.drive || 0, 0, 0.65);
  S.flt.frequency.setTargetAtTime(clamp(fx.cutoff, 140, 18500), now, 0.025);
  S.flt.Q.setTargetAtTime(0.707 + safeRes * 3.8, now, 0.025);
  S.drv.curve = makeDriveCurve(safeDrv);
  S.drv.oversample = S.ecoMode ? 'none' : '2x';
  S.dly.delayTime.setTargetAtTime(clamp(60/clamp(S.bpm,40,200)*0.75, 0.08, 1.8), now, 0.05);
  S.dlyFb.gain.setTargetAtTime(clamp(fx.delayFb, 0, 0.78), now, 0.04);
  S.dlyMix.gain.setTargetAtTime(clamp(fx.delayMix, 0, 0.75), now, 0.04);
  S.revMix.gain.setTargetAtTime(clamp(fx.reverb, 0, 1) * 0.52, now, 0.04);
  if (S.spkHpf) S.spkHpf.frequency.setTargetAtTime(S.phoneSpeaker ? 88 : 10, now, 0.03);
  const resComp = 1 / (1 + safeRes * 0.35);
  const volLin = (S.params.lofi > 0.5 ? 0.84 : 0.94) * resComp;
  S.master.gain.setTargetAtTime(volLin, now, 0.03);
}
async function powerOn(){
  if (!S.on) {
    await buildEngine(); S.on = true;
  } else if (S.ctx.state === 'suspended') {
    await S.ctx.resume();
  }
  $('#powerBtn').classList.add('on'); $('#powerBtn').textContent = 'PWR · ON';
  $('#bootLed').style.boxShadow = '0 0 12px var(--mint)';
  applyParams(); refreshAll();
}
async function togglePower(){
  if (!S.on || S.ctx.state === 'suspended') { await powerOn(); toast('Engine ON · ready!'); return; }
  stopSeq(); if (S.as.on) toggleAutoSet();
  await S.ctx.suspend();
  $('#powerBtn').classList.remove('on'); $('#powerBtn').textContent = 'PWR · OFF';
  toast('Engine STANDBY');
}

/* ====== VOICES & TRIGGERS ====== */
/* ====== PER-PAD VOICE CHAIN CLASS (Phase 2 DSP Core + Phase 3 Hybrid Engines) ====== */
class PadVoiceChain {
  constructor(ctx, slot, t, vel, opts){
    this.ctx = ctx; this.slot = slot; this.t = t; this.vel = vel;
    this.semiOff = (opts && opts.semiOff) || 0;
    this.sliceIdx = (opts && typeof opts.sliceIdx === 'number') ? opts.sliceIdx : null;
  }
  play(bus, dlyBus, revBus, bpm){
    const t = this.t, ctx = this.ctx;
    updatePitchFromStFine(this.slot);
    updateStartEndFromNorm(this.slot);
    getBuf(this.slot);
    const s = padSoundForPlay(this.slot);
    const rate = clamp(s.pitch * Math.pow(2, this.semiOff / 12), 0.25, 4);
    let sNorm = s.startNorm, eNorm = s.endNorm;
    if (this.sliceIdx !== null) {
      const span = Math.max(0.05, s.endNorm - s.startNorm);
      sNorm = s.startNorm + (span / 16) * this.sliceIdx;
      eNorm = sNorm + (span / 16);
    }
    const sOff = Math.floor(sNorm * s.data.length) / s.rate;
    const eOff = Math.max(sOff + 0.02, Math.floor(eNorm * s.data.length) / s.rate);
    const regionSec = Math.max(0.04, (eOff - sOff) / rate);

    const A = clamp(s.envA, 0.002, 1.2);
    const D = clamp(s.envD, 0.02, 2.0);
    const sus = clamp(s.envS, 0.0001, 1.0);
    const R = clamp(s.envR, 0.02, 2.5);
    const isLoop = (this.sliceIdx === null) && (s.mode === 'loop' || s.mode === 'pingpong');
    const holdDur = isLoop ? Math.min(1.6, Math.max(regionSec * 1.5, A + D + 0.25)) : Math.min(regionSec, Math.max(0.08, A + D + 0.15));
    const totalDur = Math.max(0.06, holdDur + R);

    const voiceIn = ctx.createGain(); voiceIn.gain.value = 1;
    let lastNode = voiceIn;

    // Lazy FX nodes: only create bitcrush / drive WaveShaper when actually active
    let cr = null, dr = null;
    if ((s.bitcrush || 0) > 0.02) {
      cr = ctx.createWaveShaper();
      cr.curve = makeCrushCurve(s.bitcrush);
      lastNode.connect(cr); lastNode = cr;
    }
    if ((s.drive || 0) > 0.02) {
      dr = ctx.createWaveShaper();
      dr.curve = makeDriveCurve(Math.min(0.35, s.drive));
      dr.oversample = (typeof S !== 'undefined' && S.ecoMode) ? 'none' : '2x';
      lastNode.connect(dr); lastNode = dr;
    }

    const baseCut = clamp(s.cutoff, 80, 18500);
    const safeReso = clamp(s.reso || 0, 0, 0.45);
    const fltQ = s.fltType === 'lp24' ? (0.707 + safeReso * 2.2) : (0.707 + safeReso * 3.8);
    const resCompGain = 1 / (1 + safeReso * 0.55);
    const f1 = ctx.createBiquadFilter();
    f1.type = s.fltType === 'hp' ? 'highpass' : s.fltType === 'bp' ? 'bandpass' : 'lowpass';
    f1.frequency.setValueAtTime(baseCut, t);
    f1.Q.setValueAtTime(fltQ, t);
    lastNode.connect(f1); lastNode = f1;
    let f2node = null;
    if (s.fltType === 'lp24') {
      f2node = ctx.createBiquadFilter();
      f2node.type = 'lowpass';
      f2node.frequency.setValueAtTime(baseCut, t);
      f2node.Q.setValueAtTime(fltQ * 0.65, t);
      lastNode.connect(f2node); lastNode = f2node;
    }

    const amp = ctx.createGain();
    const pk = clamp(s.vol * this.vel * resCompGain * 0.76, 0.001, 0.92);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(pk, t + A);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0005, pk * sus), t + A + D);
    amp.gain.setValueAtTime(Math.max(0.0005, pk * sus), t + holdDur);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + totalDur);
    lastNode.connect(amp);

    let outNode = amp;
    if (ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner();
      pan.pan.setValueAtTime(clamp(s.pan, -1, 1), t);
      amp.connect(pan); outNode = pan;
    }
    outNode.connect(bus);
    let ds = null, rs = null;
    if (dlyBus && (s.delaySend || 0) > 0.01) {
      ds = ctx.createGain(); ds.gain.setValueAtTime(clamp(s.delaySend || 0, 0, 1) * 0.9, t);
      outNode.connect(ds); ds.connect(dlyBus);
    }
    if (revBus && (s.reverbSend || 0) > 0.01) {
      rs = ctx.createGain(); rs.gain.setValueAtTime(clamp(s.reverbSend || 0, 0, 1) * 0.9, t);
      outNode.connect(rs); rs.connect(revBus);
    }

    // Sample Source
    const src = ctx.createBufferSource();
    const smpGain = ctx.createGain();
    smpGain.gain.value = s.oscWave !== 'off' ? (1 - s.oscMix * 0.65) : 1;
    if (this.sliceIdx === null && s.mode === 'pingpong') {
      src.buffer = getPingPongBuf(s); src.loop = true; src.playbackRate.setValueAtTime(rate, t);
      src.connect(smpGain); smpGain.connect(voiceIn);
      src.start(t, 0); src.stop(t + totalDur + 0.04);
    } else if (this.sliceIdx === null && s.mode === 'loop') {
      src.buffer = getBuf(s); src.loop = true; src.loopStart = sOff; src.loopEnd = eOff;
      src.playbackRate.setValueAtTime(rate, t);
      src.connect(smpGain); smpGain.connect(voiceIn);
      src.start(t, sOff); src.stop(t + totalDur + 0.04);
    } else {
      src.buffer = getBuf(s); src.playbackRate.setValueAtTime(rate, t);
      src.connect(smpGain); smpGain.connect(voiceIn);
      src.start(t, sOff, Math.max(0.025, eOff - sOff));
    }

    // Hybrid Oscillator + FM Modulator (Phase 3)
    let osc = null;
    if (s.oscWave !== 'off' && s.oscMix > 0.01) {
      osc = ctx.createOscillator();
      osc.type = s.oscWave;
      const baseMidi = 48 + (s.oscPitch || 0) + this.semiOff;
      const carrierHz = 440 * Math.pow(2, (baseMidi - 69) / 12);
      osc.frequency.setValueAtTime(carrierHz, t);
      if (s.fmIdx > 0.01) {
        const mod = ctx.createOscillator();
        mod.type = 'sine';
        mod.frequency.setValueAtTime(carrierHz * clamp(s.fmRatio || 2, 0.5, 4), t);
        const mg = ctx.createGain();
        mg.gain.setValueAtTime(carrierHz * s.fmIdx * 2.5, t);
        mg.gain.exponentialRampToValueAtTime(1, t + Math.max(0.06, D + 0.15));
        mod.connect(mg); mg.connect(osc.frequency);
        mod.start(t); mod.stop(t + totalDur + 0.05);
      }
      const og = ctx.createGain(); og.gain.value = s.oscMix * 0.55;
      osc.connect(og); og.connect(voiceIn);
      osc.start(t); osc.stop(t + totalDur + 0.05);
    }

    // Second Envelope (MOD ENV -> Cutoff or Pitch)
    if (Math.abs(s.modAmt || 0) > 0.01) {
      const mA = clamp(s.modA || 0.005, 0.002, 0.8);
      const mD = clamp(s.modD || 0.24, 0.02, 1.8);
      if (s.modTarget === 'cutoff') {
        const peakCut = clamp(baseCut * Math.pow(2, s.modAmt * 4), 80, 18500);
        f1.frequency.linearRampToValueAtTime(peakCut, t + mA);
        f1.frequency.exponentialRampToValueAtTime(baseCut, t + mA + mD);
        if (f2node) {
          f2node.frequency.linearRampToValueAtTime(peakCut, t + mA);
          f2node.frequency.exponentialRampToValueAtTime(baseCut, t + mA + mD);
        }
      } else if (s.modTarget === 'pitch') {
        const centsPeak = s.modAmt * 1800;
        src.detune.setValueAtTime(0, t);
        src.detune.linearRampToValueAtTime(centsPeak, t + mA);
        src.detune.linearRampToValueAtTime(0, t + mA + mD);
        if (osc) {
          osc.detune.setValueAtTime(0, t);
          osc.detune.linearRampToValueAtTime(centsPeak, t + mA);
          osc.detune.linearRampToValueAtTime(0, t + mA + mD);
        }
      }
    }

    // Granular Cloud Layer
    if (s.grainDensity > 0.03) {
      const maxGr = (typeof S !== 'undefined' && S.ecoMode) ? 2 : 4;
      const count = Math.max(1, Math.min(maxGr, Math.round(s.grainDensity * maxGr)));
      const gSize = clamp(s.grainSize / 1000, 0.02, 0.3);
      const buf = getBuf(s);
      const span = Math.max(0.01, (eOff - sOff) - gSize);
      for (let gi = 0; gi < count; gi++) {
        const gs = ctx.createBufferSource(); gs.buffer = buf;
        gs.playbackRate.setValueAtTime(rate * (1 + (Math.random()*2-1) * s.grainSpray * 0.14), t);
        const gg = ctx.createGain();
        const gt = t + gi * (totalDur / (count + 1)) * 0.72;
        const gOff = clamp(sOff + Math.random() * span * (0.15 + s.grainSpray * 0.85), 0, Math.max(0, buf.duration - 0.02));
        gg.gain.setValueAtTime(0.0001, gt);
        gg.gain.linearRampToValueAtTime(s.grainDensity * 0.38, gt + gSize * 0.45);
        gg.gain.exponentialRampToValueAtTime(0.0001, gt + gSize);
        gs.connect(gg); gg.connect(voiceIn);
        gs.start(gt, gOff, gSize + 0.02);
      }
    }

    // Tempo-Synced LFO
    if (s.lfoAmt > 0.01) {
      const lfo = ctx.createOscillator();
      lfo.type = s.lfoWave || 'sine';
      lfo.frequency.setValueAtTime(lfoRateHz(s.lfoRate, bpm), t);
      const lg = ctx.createGain();
      if (s.lfoTarget === 'cutoff') {
        lg.gain.value = s.lfoAmt * 3800;
        lfo.connect(lg); lg.connect(f1.frequency);
        if (f2node) lg.connect(f2node.frequency);
      } else if (s.lfoTarget === 'pitch') {
        lg.gain.value = s.lfoAmt * 350;
        lfo.connect(lg); lg.connect(src.detune);
        if (osc) lg.connect(osc.detune);
      } else if (s.lfoTarget === 'level') {
        lg.gain.value = s.lfoAmt * 0.35 * pk;
        lfo.connect(lg); lg.connect(amp.gain);
      } else if (s.lfoTarget === 'pan' && outNode.pan) {
        lg.gain.value = s.lfoAmt * 0.9;
        lfo.connect(lg); lg.connect(outNode.pan);
      }
      lfo.start(t); lfo.stop(t + totalDur + 0.05);
    }

    return {src, g:amp, smpGain, cr, dr, f1, f2node, pan:outNode.pan?outNode:null, ds, rs, osc, semiOff:this.semiOff, endTime:t+totalDur+0.08};
  }
}

function trigger(pad, vel=1, when=null, opts=null){
  if (!S.on) { powerOn(); return; }
  const baseSlot = ensureSlotDefaults(S.slots[pad]); if (!baseSlot || baseSlot.mute) return;
  const slot = baseSlot;
  const t = when || S.ctx.currentTime + 0.004;
  if (slot.choke && S.chokeMap[slot.choke]) {
    S.chokeMap[slot.choke].forEach(v=>{try{v.g.gain.setTargetAtTime(0,t,0.006);v.src.stop(t+0.05);}catch(e){}});
    S.chokeMap[slot.choke] = [];
  }
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') || window.innerWidth <= 900;
  const maxVoices = S.ecoMode ? 10 : (isMobile ? 16 : 24);
  const nowC0 = S.ctx.currentTime;
  let allV = [];
  for (let pk in S.activeVoices) {
    S.activeVoices[pk] = (S.activeVoices[pk] || []).filter(v => v.endTime > nowC0);
    S.activeVoices[pk].forEach(v => allV.push({ pk, v }));
  }
  if (allV.length >= maxVoices) {
    allV.sort((a, b) => a.v.endTime - b.v.endTime);
    const toKill = allV.length - maxVoices + 1;
    for (let k = 0; k < toKill; k++) {
      const vv = allV[k].v;
      try { vv.g.gain.setTargetAtTime(0, t, 0.005); vv.src.stop(t + 0.025); } catch(e){}
      vv.endTime = 0;
    }
  }
  const voice = new PadVoiceChain(S.ctx, slot, t, vel, opts);
  if (pad === 0 && !opts) {
    const amount = SP_FX.macros(S.params).pump;
    SP_FX.duck(S.duckPads, t, amount, S.bpm); SP_FX.duck(S.duckBass, t, amount, S.bpm);
  }
  const handle = voice.play(SP_FX.PUMPED_PADS.has(pad) ? S.duckPads : S.padBus, S.sendDly || S.dly, S.sendRev || S.rev, S.bpm);
  const nowC = S.ctx.currentTime;
  const list = (S.activeVoices[pad] = (S.activeVoices[pad] || []).filter(v => v.endTime > nowC));
  list.push(handle);
  if (slot.choke) (S.chokeMap[slot.choke] = S.chokeMap[slot.choke] || []).push(handle);
  const visualPad = (opts && typeof opts.visualPad === 'number') ? opts.visualPad : pad;
  if (pad === S.sel) { S.playhead = {t0:t, dur:Math.max(0.12, (slot.end-slot.start)/slot.rate/Math.max(0.25,slot.pitch)), sNorm:slot.startNorm, eNorm:slot.endNorm, grain:slot.grainDensity>0.03}; }
  const el = padEls[visualPad];
  if (el) { const ms = Math.max(0, (t - S.ctx.currentTime)*1000); setTimeout(()=>{el.classList.add('hit'); setTimeout(()=>el.classList.remove('hit'),120);}, ms); }
  if (when == null && !opts && S.rec && S.playing) {
    const p = S.patterns[S.pat]; const idx = curStep % 16; p.steps[pad][idx] = true; p.vel[pad][idx] = clamp(vel,0.3,1.1); refreshSteps();
  }
}

function syncActiveVoices(pad){
  if (!S.ctx || !S.on) return;
  const baseSlot = ensureSlotDefaults(S.slots[pad]); if (!baseSlot) return;
  const s = padSoundForPlay(baseSlot);
  const now = S.ctx.currentTime;
  const list = (S.activeVoices[pad] = (S.activeVoices[pad] || []).filter(v => v.endTime > now));
  const cut = clamp(s.cutoff, 80, 18500);
  const q = 0.707 + clamp(s.reso || 0, 0, 0.45) * (s.fltType === 'lp24' ? 2.2 : 3.8);
  const crushCurve = s.bitcrush > 0.02 ? makeCrushCurve(s.bitcrush) : null;
  const drvCurve = s.drive > 0.02 ? makeDriveCurve(Math.min(0.35, s.drive)) : null;
  list.forEach(v => {
    try {
      if (v.f1) { v.f1.frequency.setTargetAtTime(cut, now, 0.02); v.f1.Q.setTargetAtTime(q, now, 0.02); }
      if (v.f2node) { v.f2node.frequency.setTargetAtTime(cut, now, 0.02); v.f2node.Q.setTargetAtTime(q * 0.65, now, 0.02); }
      if (v.cr) v.cr.curve = crushCurve;
      if (v.dr) v.dr.curve = drvCurve;
      if (v.pan && v.pan.pan) v.pan.pan.setTargetAtTime(clamp(s.pan, -1, 1), now, 0.02);
      if (v.ds) v.ds.gain.setTargetAtTime(clamp(s.delaySend || 0, 0, 1) * 0.9, now, 0.02);
      if (v.rs) v.rs.gain.setTargetAtTime(clamp(s.reverbSend || 0, 0, 1) * 0.9, now, 0.02);
      if (v.src && v.src.playbackRate) v.src.playbackRate.setTargetAtTime(clamp(s.pitch * Math.pow(2, (v.semiOff||0)/12), 0.25, 4), now, 0.02);
      if (v.smpGain) v.smpGain.gain.setTargetAtTime(s.oscWave !== 'off' ? (1 - s.oscMix * 0.65) : 1, now, 0.02);
      if (v.osc && v.osc.frequency) {
        const midi = 48 + (s.oscPitch || 0) + (v.semiOff || 0);
        v.osc.frequency.setTargetAtTime(440 * Math.pow(2, (midi - 69) / 12), now, 0.02);
      }
    } catch(e){}
  });
}

/* ====== INSTANT DJ TRANSITION FX (RISER / DROP / SWEEP) ====== */
async function fxRiser(){
  if (!S.on) await powerOn();
  const sr=S.ctx.sampleRate, len=Math.floor(sr*1.6), buf=S.ctx.createBuffer(1,len,sr), d=buf.getChannelData(0);
  for(let i=0;i<len;i++) d[i]=(Math.random()*2-1)*(i/len);
  const src=S.ctx.createBufferSource(); src.buffer=buf;
  const f=S.ctx.createBiquadFilter(); f.type='bandpass'; f.Q.value=4;
  f.frequency.setValueAtTime(240, S.ctx.currentTime); f.frequency.exponentialRampToValueAtTime(5800, S.ctx.currentTime+1.5);
  const g=S.ctx.createGain(); g.gain.setValueAtTime(0.05, S.ctx.currentTime); g.gain.linearRampToValueAtTime(0.45, S.ctx.currentTime+1.45); g.gain.linearRampToValueAtTime(0.001, S.ctx.currentTime+1.59);
  src.connect(f); f.connect(g); g.connect(S.padBus); src.start();
  toast('▲ RISER sweep!');
}
async function fxDrop(){
  if (!S.on) await powerOn();
  const t=S.ctx.currentTime, o=S.ctx.createOscillator(), g=S.ctx.createGain();
  o.frequency.setValueAtTime(160,t); o.frequency.exponentialRampToValueAtTime(34,t+0.75);
  g.gain.setValueAtTime(0.85,t); g.gain.exponentialRampToValueAtTime(0.001,t+0.85);
  o.connect(g); g.connect(S.padBus); o.start(t); o.stop(t+0.9);
  S.params.cutoff = 17500; applyParams();
  toast('● SUB DROP!');
}
function fxSweep(){
  const target = S.params.cutoff > 2500 ? 680 : 16500;
  S.params.cutoff = target; applyParams();
  toast(target < 2500 ? '≈ Low-Pass Wash ON' : '≈ Filter Opened!');
}

/* ====== SEQUENCER (Web Worker + 220ms look-ahead + Auto-degrade) ====== */
let schedWorker=null, schedTimer=0, nextTime=0, curStep=0, lagCount=0; const drawQ=[];
function initSchedWorker(){
  if (schedWorker) return schedWorker;
  try {
    schedWorker = new Worker('./scheduler-worker.js');
  } catch(e) {
    try {
      const wb = new Blob(["let t=0;self.onmessage=e=>{const m=e.data||{};if(m.cmd==='start'){clearInterval(t);t=setInterval(()=>self.postMessage({type:'tick'}),m.intervalMs||25);}else if(m.cmd==='stop'){clearInterval(t);t=0;}};"], {type:'application/javascript'});
      schedWorker = new Worker(URL.createObjectURL(wb));
    } catch(e2) { schedWorker = null; }
  }
  if (schedWorker) schedWorker.onmessage = () => { if (S.playing) schedTick(); };
  return schedWorker;
}
function startSeq(){
  if(!S.on){powerOn().then(()=>startSeq());return;}
  if(S.playing)return;
  S.playing=true; curStep=0; S.chordBar=0; lagCount=0; nextTime=S.ctx.currentTime+0.06;
  const w = initSchedWorker();
  if (w) w.postMessage({cmd:'start', intervalMs:25});
  else schedTimer=setInterval(schedTick,25);
  uiTransport();
}
function stopSeq(){
  S.playing=false;
  if (schedWorker) schedWorker.postMessage({cmd:'stop'});
  clearInterval(schedTimer);
  bassStop();
  if (S.bassNext != null) { S.bass.pat = S.bassNext; S.bassNext = null; SP_BASS_UI.render(); }
  SP_BASS_UI.step(-1);
  chordStop();
  if (S.chordNext != null) { S.chords.pat = S.chordNext; S.chordNext = null; SP_CHORD_UI.render(); }
  SP_CHORD_UI.step(-1);
  SP_PERF.stopped();
  drawQ.length=0; stepEls.forEach(e=>e.classList.remove('play')); uiTransport();
}
function schedTick(){
  if (!S.ctx) return;
  let sd = stepDurOf(S.bpm);
  const lookAhead = S.ecoMode ? 0.28 : 0.22;
  if (nextTime < S.ctx.currentTime - 0.08) {
    nextTime = S.ctx.currentTime + 0.04;
    if (!S.ecoMode && ++lagCount >= 5) {
      S.ecoMode = true;
      updateEcoUI();
      toast('حالت سبک به‌صورت خودکار فعال شد تا صدا روان بماند.');
    }
  }
  while (nextTime < S.ctx.currentTime + lookAhead) {
    if (curStep === 0) { SP_PERF.barStart(nextTime); sd = stepDurOf(S.bpm); }
    const p = S.patterns[S.pat];
    const t = nextTime + swingOff(curStep, S.swing, S.bpm);
    for (let pad=0; pad<16; pad++) {
      if (S.brk && (pad === 0 || pad === 7)) continue; // break: no kick, no sub
      if (p.steps[pad][curStep] && (p.prob[pad][curStep] >= 0.99 || Math.random() <= p.prob[pad][curStep])) {
        const rat = p.rat[pad][curStep] || 1, vel = p.vel[pad][curStep];
        for (let r=0; r<rat; r++) trigger(pad, vel * (r===0?1:0.78), t + r*(sd/rat));
      }
    }
    if (curStep === 0 && S.bassNext != null) { S.bass.pat = S.bassNext; S.bassNext = null; saveState(); setTimeout(SP_BASS_UI.render, Math.max(0, (t - S.ctx.currentTime) * 1000)); }
    if (curStep === 0 && S.bassVoice) S.bassVoice.sync(S.bass, S.bpm, nextTime);
    if (S.bassVoice && !S.brk) SP_BASS.playStep(S.bassVoice, S.bass, curStep, t, sd, SP_FX.macros(S.params).short);
    if (curStep === 0) {
      if (S.chordNext != null) { S.chords.pat = S.chordNext; S.chordNext = null; S.chordBar = 0; saveState(); setTimeout(SP_CHORD_UI.render, Math.max(0, (t - S.ctx.currentTime) * 1000)); }
      if (S.chordVoice) S.chordVoice.playBar(S.chords, S.bass, S.chordBar, nextTime, sd * 16);
    }
    SP_LIVE_FX.step(curStep, t, sd);
    drawQ.push({s:curStep, t, chord: S.chords.on ? Math.floor(S.chordBar / S.chords.bars) % 4 : -1});
    if (curStep === 15) S.chordBar++;
    nextTime += sd; curStep = (curStep + 1) % 16;
    if (curStep === 0 && S.song) { S.pat = (S.pat + 1) % 4; setTimeout(refreshAll, 20); }
  }
}
function chordStop(){ if (S.chordVoice) S.chordVoice.stop(); }
function chordUpdate(){ if (S.chordVoice) S.chordVoice.update(S.chords); }
async function chordPreview(degree){
  if (!S.on) await powerOn();
  if (S.playing) return;
  const t = S.ctx.currentTime + 0.01;
  S.chordVoice.update(S.chords);
  S.chordVoice.chord(S.chords, S.bass, degree, t, t + 1.1);
}
function bassStop(){ if (S.bassVoice) S.bassVoice.stop(); }
function bassUpdate(){ if (S.bassVoice) { S.bassVoice.update(S.bass, true); S.bassVoice.sync(S.bass, S.bpm); } }
async function bassPreview(i){
  if (!S.on) await powerOn();
  const step = S.bass.patterns[S.bass.pat][i];
  if (step) { S.bassVoice.update(S.bass, false); S.bassVoice.note(S.bass, {d:step.d, acc:step.acc, slide:false}, S.ctx.currentTime + 0.01, 0.3, false); }
}
function uiTransport(){
  $('#playBtn').classList.toggle('lit', S.playing);
  $('#recBtn').classList.toggle('lit', S.rec);
  $('#songBtn').classList.toggle('lit', S.song);
  $('#holdBtn').classList.toggle('lit', S.hold);
}

/* ====== GENRE LOADER & RANDOMIZERS ====== */
async function loadGenre(key){
  if (S.beatLock) { const gs = document.getElementById('genreSelect'); if (gs) gs.value = S.curGenre; return toast('قفل بیت روشن است'); }
  const g = GENRES[key]; if (!g) return;
  if (!S.on) await powerOn();
  pushUndo();
  S.curGenre = key;
  resetSound();
  const _gs = $('#genreSelect'); if (_gs && _gs.value !== key) _gs.value = key; S.bpm = g.bpm; S.swing = g.swing;
  Object.assign(S.params, g.fx);
  const p = S.patterns[S.pat];
  for(let r=0;r<16;r++){ p.steps[r].fill(false); p.vel[r].fill(0.9); p.prob[r].fill(1); p.rat[r].fill(1); }
  for(const pi in g.pat) g.pat[pi].forEach(st=>{ p.steps[+pi][st]=true; p.vel[+pi][st]=st%4===0?1:0.86; });
  if (g.rat) for(const pi in g.rat) for(const st in g.rat[pi]) p.rat[+pi][+st]=g.rat[pi][st];
  if (g.prob) for(const pi in g.prob) for(const st in g.prob[pi]) p.prob[+pi][+st]=g.prob[pi][st];
  $('#tipBox').innerHTML = g.tip;
  $('#dspVibe').textContent = g.name;
  refreshAll(); applyParams(); saveState();
  if (!S.playing) startSeq();
  toast('Loaded ' + g.name + ' (' + g.bpm + ' BPM)');
}
function randomBeat(){
  if (S.beatLock) return toast('قفل بیت روشن است');
  pushUndo();
  const p = S.patterns[S.pat];
  for(let r=0;r<16;r++){ p.steps[r].fill(false); p.rat[r].fill(1); p.prob[r].fill(1); }
  p.steps[0][0]=true; [3,6,7,8,10,14].forEach(s=>{if(Math.random()<0.4)p.steps[0][s]=true;});
  (Math.random()<0.4?[8]:[4,12]).forEach(s=>{p.steps[1][s]=true;if(Math.random()<0.5)p.steps[2][s]=true;});
  for(let s=0;s<16;s+=2) if(Math.random()<0.82){p.steps[3][s]=true; if(Math.random()<0.2)p.rat[3][s]=2;}
  [0,6,10,14].forEach(s=>{if(Math.random()<0.45)p.steps[7][s]=true;});
  [2,11].forEach(s=>{if(Math.random()<0.5)p.steps[Math.random()<0.5?12:14][s]=true;});
  refreshSteps(); renderDrumMatrix(); stepEls.forEach((e,i)=>{if(p.steps[S.sel][i])flashEl(e);}); if(!S.playing) startSeq(); toast('🎲 New beat: Kick, Snare, Hats (ratchets), Sub 808 & Vox!');
}
function flashEl(el){
  if (!el) return;
  el.classList.remove('flash-change');
  void el.offsetWidth;
  el.classList.add('flash-change');
  setTimeout(()=>el.classList.remove('flash-change'), 750);
}
function syncVisualControls(flash=false){
  // Sync One-Knob visual angles from S.params
  const fNorm = clamp(Math.log(Math.max(220, S.params.cutoff)/220) / Math.log(18000/220), 0, 1);
  const wNorm = clamp((S.params.reverb || 0) / 0.85, 0, 1);
  const pNorm = clamp((S.params.drive || 0) / 0.8, 0, 1);
  const lNorm = S.params.lofi > 0.5 ? 1 : 0;
  [fNorm, wNorm, pNorm, lNorm].forEach((val, idx) => {
    if (okSetters[idx]) {
      const old = okVals[idx];
      okVals[idx] = val;
      const kn = okDomEls[idx];
      if (kn) {
        kn.querySelector('.ptr').style.transform = `rotate(${-135 + val*270}deg)`;
        kn.parentElement.querySelector('.ok-val').textContent = Math.round(val*100)+'%';
        if (flash && Math.abs(old - val) > 0.03) flashEl(kn);
      }
    }
  });
  // Sync FX tab sliders
  const fxPairs = [['#fxRes','resonance','#fxResV'],['#fxDly','delayMix','#fxDlyV'],['#fxRev','reverb','#fxRevV'],['#fxDrv','drive','#fxDrvV'],['#fxFb','delayFb','#fxFbV']];
  fxPairs.forEach(([id,k,vid])=>{
    const el=$(id); if(!el)return;
    const old=+el.value, nv=S.params[k]||0;
    el.value=nv; const vEl=$(vid); if(vEl) vEl.textContent=Math.round(nv*100)+'%';
    if (flash && Math.abs(old-nv)>0.03) flashEl(el);
  });
  if (window.__spSyncXY) window.__spSyncXY();
}
function randomVibe(){
  if (S.beatLock) return toast('قفل بیت روشن است');
  pushUndo();
  const picks=[
    {n:'Burial Mist',cutoff:2800,resonance:0.28,reverb:0.72,reverbSize:0.9,delayMix:0.38,delayFb:0.54,drive:0.22,lofi:1},
    {n:'Studio Gold',cutoff:14000,resonance:0.18,reverb:0.24,reverbSize:0.55,delayMix:0.18,delayFb:0.32,drive:0.16,lofi:0},
    {n:'Cosmic Hall',cutoff:5400,resonance:0.34,reverb:0.84,reverbSize:0.95,delayMix:0.5,delayFb:0.62,drive:0.08,lofi:0},
    {n:'Acid Drive',cutoff:1900,resonance:0.62,reverb:0.16,reverbSize:0.45,delayMix:0.22,delayFb:0.38,drive:0.58,lofi:0}
  ];
  const pk=picks[Math.floor(Math.random()*picks.length)];
  Object.assign(S.params,{cutoff:pk.cutoff,resonance:pk.resonance,reverb:pk.reverb,reverbSize:pk.reverbSize,delayMix:pk.delayMix,delayFb:pk.delayFb,drive:pk.drive,lofi:pk.lofi});
  $('#dspVibe').textContent = pk.n;
  applyParams();
  syncVisualControls(true);
  const msg = `🎲 ${pk.n}: Filter ${Math.round(pk.cutoff)}Hz · Rev ${Math.round(pk.reverb*100)}% · Dly ${Math.round(pk.delayMix*100)}% · Drv ${Math.round(pk.drive*100)}% · Lo-Fi ${pk.lofi?'ON':'OFF'}`;
  toast(msg);
  $('#tipBox').innerHTML = `<b>🎲 تغییر انجام شد (${pk.n}):</b> ناب‌های پاستلی که چشمک زدند تغییر کردند ← Filter، Wetter، Phatter و Lo-Fi.`;
}

/* ====== AUTO-SET SCENARIO ENGINE ====== */
function updateAsUI(){
  const q = activeQueue();
  const cur = q[S.as.idx % q.length] || {g:'burial', d:60};
  const dur = cur.d;
  const left = Math.max(0, dur - S.as.elapsed);
  $('#asTimer').textContent = S.as.on ? (left + 's') : 'IDLE';
  $('#asBar').style.width = (S.as.on ? Math.min(100,(S.as.elapsed/dur)*100) : 0) + '%';
  $('#asToggleBtn').classList.toggle('lit', S.as.on);
  $('#asToggleBtn').textContent = S.as.on ? 'STOP SET' : 'AUTO SET';
  $('#asStart2').textContent = S.as.on ? 'STOP AUTO-SET' : 'START AUTO-SET';
  $('#asQueueTip').textContent = 'Queue: ' + q.map(x=>GENRES[x.g].name+'('+(x.d>=60?(x.d/60)+'m':x.d+'s')+')').join(' → ');
}
async function toggleAutoSet(){
  if (S.as.on) { S.as.on=false; clearInterval(S.as.timer); updateAsUI(); toast('Auto-Set paused'); return; }
  if (!S.on) await powerOn();
  S.as.key = $('#asScenario').value;
  S.as.on = true; S.as.elapsed = 0;
  const q0 = activeQueue();
  await loadGenre(q0[S.as.idx % q0.length].g);
  clearInterval(S.as.timer);
  S.as.timer = setInterval(()=>{
    if(!S.as.on)return;
    const q = activeQueue();
    const cur = q[S.as.idx % q.length];
    S.as.elapsed++;
    if (cur.d - S.as.elapsed === 2) fxRiser();
    if (S.as.elapsed >= cur.d) {
      S.as.idx = (S.as.idx + 1) % q.length;
      S.as.elapsed = 0;
      loadGenre(q[S.as.idx].g);
      fxDrop();
    }
    updateAsUI();
  },1000);
  updateAsUI();
}

/* ====== CHROMA HYBRID SYNTH ====== */
const SY_P = {
  '808':   {engB:'va',    chord:'mono',  fm:0.15, sub:0.9,  cut:520,  dec:0.85},
  felt:    {engB:'modal', chord:'min7',  fm:0.18, sub:0.25, cut:1600, dec:0.75},
  olaf:    {engB:'modal', chord:'maj7',  fm:0.24, sub:0.35, cut:1400, dec:1.4},
  disco:   {engB:'va',    chord:'min7',  fm:0.35, sub:0.2,  cut:3800, dec:0.35},
  bell:    {engB:'modal', chord:'fifth', fm:0.7,  sub:0.1,  cut:6200, dec:0.95}
};
const CHORDS = {mono:[0],min7:[0,3,7,10],maj7:[0,4,7,11],fifth:[0,7,12]};
function renderSynth(midi, sr){
  const sy=S.synth, dur=sy.dec+0.12, len=Math.ceil(dur*sr), out=new Float32Array(len), iv=CHORDS[sy.chord]||[0];
  let lp=0; const ph=iv.map(()=>({c:0,m:0,s:0}));
  for(let i=0;i<len;i++){
    const t=i/sr, env=Math.min(1,t/0.008)*Math.exp(-t/sy.dec); let x=0;
    for(let k=0;k<iv.length;k++){
      const f=440*Math.pow(2,(midi+iv[k]-69)/12), v=ph[k];
      v.m+=f*2/sr; v.c+=f/sr; v.s+=f*0.5/sr;
      const a=Math.sin(2*Math.PI*v.c+Math.sin(2*Math.PI*v.m)*sy.fm*3.5*Math.exp(-t/0.4));
      const b=sy.engB==='va'?((v.c%1)*2-1):Math.sin(2*Math.PI*v.c*1.5)*0.5;
      x+=(a*0.55+b*0.3+Math.sin(2*Math.PI*v.s)*sy.sub)/iv.length;
    }
    const g=1-Math.exp(-2*Math.PI*sy.cut/sr); lp+=g*(x-lp); out[i]=clamp(lp*env,-0.95,0.95);
  }
  return out;
}
async function auditionSynth(semi){
  if(!S.on)await powerOn();
  const data=renderSynth(48+semi, S.ctx.sampleRate), b=S.ctx.createBuffer(1,data.length,S.ctx.sampleRate);
  b.getChannelData(0).set(data); const s=S.ctx.createBufferSource(); s.buffer=b; s.connect(S.padBus); s.start();
}
async function stampSynth(){
  if(!S.on)await powerOn();
  const data=renderSynth(48, 44100);
  S.slots[S.sel]=ensureSlotDefaults({name:'SYN '+S.synth.chord.toUpperCase(),data,rate:44100,start:0,end:data.length,vol:1,pitch:1,cutoff:18000,dec:2.5,choke:0,mute:false,buf:null});
  refreshAll(); toast('Stamped synth → PAD '+(S.sel+1));
}

/* ====== DJ PLAYLIST & CHOP ====== */
function renderPL(){
  const w=$('#plList'); if(!S.djTracks.length)return; w.innerHTML='';
  S.djTracks.forEach((tr,i)=>{
    const r=document.createElement('div'); r.className='pl-item';
    const act=S.djActive&&S.djActive.idx===i;
    r.innerHTML=`<span class="pl-name">${i+1}. ${tr.name}</span><button class="gbtn" style="--bc:${act?'var(--coral)':'var(--mint)'};padding:3px 6px">${act?'■':'▶'}</button><button class="gbtn" style="--bc:var(--butter);padding:3px 6px">CHOP</button>`;
    const btns=r.querySelectorAll('button');
    btns[0].addEventListener('click',()=>toggleTrack(i));
    btns[1].addEventListener('click',()=>chopTrack(i));
    w.appendChild(r);
  });
}
async function toggleTrack(i){
  if(!S.on)await powerOn();
  if(S.djActive&&S.djActive.idx===i){try{S.djActive.src.stop();}catch(e){} S.djActive=null; renderPL(); return;}
  if(S.djActive){try{S.djActive.src.stop();}catch(e){}}
  const src=S.ctx.createBufferSource(); src.buffer=S.djTracks[i].buf; src.loop=true;
  src.connect(S.djGain); src.start(); S.djActive={idx:i,src}; renderPL(); toast('Playing: '+S.djTracks[i].name);
}
function chopTrack(i){
  const buf=S.djTracks[i].buf, c0=buf.getChannelData(0), mono=new Float32Array(Math.min(c0.length,buf.sampleRate*20));
  for(let k=0;k<mono.length;k++) mono[k]=c0[k];
  const step=Math.floor(mono.length/16);
  for(let p=0;p<16;p++) S.slots[p]=ensureSlotDefaults({name:(S.djTracks[i].name.slice(0,6)+' '+(p+1)).toUpperCase(),data:mono.slice(p*step,Math.min(mono.length,(p+1)*step)),rate:buf.sampleRate,start:0,end:step,vol:1,pitch:1,cutoff:18000,dec:2.5,choke:0,mute:false,buf:null});
  refreshAll(); toast('Chopped onto 16 pads!');
}

/* ====== UI BUILDERS ====== */
const padEls=[], stepEls=[];
const OK_META = [
  {lab:'Filter',  col:'#ffb8a0', def:0.78, fn:v=>{S.params.cutoff=Math.round(220*Math.pow(18000/220,v));}},
  {lab:'Wetter',  col:'#d2b3ff', def:0.32, fn:v=>{S.params.reverb=v*0.85;S.params.delayMix=v*0.58;S.params.reverbSize=0.35+v*0.6;}},
  {lab:'Phatter', col:'#ff96ab', def:0.22, fn:v=>{S.params.drive=v*0.8;}},
  {lab:'Lo-Fi',   col:'#ffe79b', def:0.0,  fn:v=>{S.params.lofi=v>0.5?1:0;}}
];
const okVals=OK_META.map(k=>k.def);
const okSetters=[], okDomEls=[];

function buildUI(){
  // Genre Ribbon
  const gr=$('#genreRibbon');
  Object.keys(GENRES).forEach(k=>{
    const b=document.createElement('button'); b.className='gchip'; b.type='button'; b.textContent=GENRES[k].name; b.dataset.g=k;
    b.style.setProperty('--gc', GENRES[k].col);
    b.addEventListener('click',()=>loadGenre(k));
    gr.appendChild(b);
  });

  // One-Knob Macros
  const okw=$('#oneKnobs');
  OK_META.forEach((m,i)=>{
    const w=document.createElement('div'); w.className='ok-wrap';
    w.innerHTML=`<div class="ok-knob" style="--kc:${m.col}"><div class="cap"><i class="ptr"></i></div></div><span class="ok-lab">${m.lab}</span><span class="ok-val" style="--kc:${m.col}">${Math.round(m.def*100)}%</span>`;
    const kn=w.querySelector('.ok-knob'), ptr=w.querySelector('.ptr'), vl=w.querySelector('.ok-val');
    const setV=x=>{okVals[i]=clamp(x,0,1);ptr.style.transform=`rotate(${-135+okVals[i]*270}deg)`;vl.textContent=Math.round(okVals[i]*100)+'%';m.fn(okVals[i]);applyParams();};
    okSetters.push(setV); okDomEls.push(kn);
    setV(m.def);
    kn.addEventListener('pointerdown',e=>{e.preventDefault();kn.setPointerCapture(e.pointerId);const y0=e.clientY,v0=okVals[i];const mv=ev=>setV(v0+(y0-ev.clientY)/130);const up=()=>{kn.removeEventListener('pointermove',mv);kn.removeEventListener('pointerup',up);};kn.addEventListener('pointermove',mv);kn.addEventListener('pointerup',up);});
    okw.appendChild(w);
  });

  // 4x4 Glowing Pastel Pads
  const pw=$('#pads');
  for(let i=0;i<16;i++){
    const b=document.createElement('button'); b.className='pad'; b.type='button';
    b.style.setProperty('--pc', PAD_COLORS[i]);
    const PAD_KEYS=['1','2','3','4','Q','W','E','R','A','S','D','F','Z','X','C','V'];
    b.innerHTML=`<span class="kb">${PAD_KEYS[i]}</span><span class="nm"></span><span class="fam-bar"></span>`;
    b.addEventListener('pointerdown',e=>{
      e.preventDefault();
      const r=b.getBoundingClientRect(), vel=clamp(0.45+(1-(e.clientY-r.top)/r.height)*0.7,0.4,1.12);
      if(S.padMode==='mute'){SP_PERF.toggleMute(i);return;}
      if(S.padMode==='chroma'){const semi=i-7; trigger(S.sel, vel, null, {semiOff:semi, visualPad:i}); toast('Chroma: '+(semi>0?'+':'')+semi+' st on PAD '+(S.sel+1)); return;}
      if(S.padMode==='slice'){trigger(S.sel, vel, null, {sliceIdx:i, visualPad:i}); toast('Slice '+(i+1)+'/16 on PAD '+(S.sel+1)); return;}
      S.sel=i; refreshPads(); refreshSteps(); refreshEdit();
      trigger(i, vel);
    });
    pw.appendChild(b); padEls.push(b);
  }

  // Pattern Chips
  const pc=$('#patChips');
  ['A','B','C','D'].forEach((n,i)=>{
    const b=document.createElement('button'); b.className='gbtn'; b.style.setProperty('--bc','var(--butter)'); b.textContent=n; b.dataset.p=i; b.title='الگوی '+n;
    b.addEventListener('click',()=>SP_PERF.selectPattern(i));
    pc.appendChild(b);
  });

  // 16 Step Keys
  const sw=$('#steps');
  for(let i=0;i<16;i++){
    const b=document.createElement('button'); b.className='step'; b.type='button';
    b.innerHTML=`<i class="bar"></i><span>${i+1}</span>`;
    b.addEventListener('click',()=>{
      const p=S.patterns[S.pat];
      if(S.lane==='trig') p.steps[S.sel][i]=!p.steps[S.sel][i];
      else if(S.lane==='vel'){p.steps[S.sel][i]=true;p.vel[S.sel][i]=p.vel[S.sel][i]>1?0.35:+(p.vel[S.sel][i]+0.2).toFixed(2);}
      else if(S.lane==='prob'){p.steps[S.sel][i]=true;p.prob[S.sel][i]=p.prob[S.sel][i]<=0.25?1:+(p.prob[S.sel][i]-0.25).toFixed(2);}
      else {p.steps[S.sel][i]=true;p.rat[S.sel][i]=(p.rat[S.sel][i]%4)+1;}
      refreshSteps();
    });
    sw.appendChild(b); stepEls.push(b);
  }

  // Vocal Pitch Semitone Chips
  const pchw=$('#pitchChips');
  [-12,-7,-5,-3,0,3,5,12].forEach(st=>{
    const b=document.createElement('button'); b.className='gbtn'; b.style.setProperty('--bc','var(--lav)'); b.style.padding='4px 2px'; b.textContent=(st>0?'+':'')+st;
    b.addEventListener('click',()=>{const s=ensureSlotDefaults(S.slots[S.sel]);if(!s)return;s.pitchSt=st;updatePitchFromStFine(s);refreshEdit();trigger(S.sel,1);toast('Pitch: '+(st>0?'+':'')+st+' st');});
    pchw.appendChild(b);
  });

  // Synth Keys
  const skw=$('#synthKeys');
  ['C','D','Eb','F','G','Ab','Bb','C+'].forEach((n,i)=>{
    const semis=[0,2,3,5,7,8,10,12];
    const b=document.createElement('button'); b.className='skey'; b.textContent=n;
    b.addEventListener('pointerdown',e=>{e.preventDefault();auditionSynth(semis[i]);});
    skw.appendChild(b);
  });
}

function refreshPads(){
  const selSlot = S.slots[S.sel];
  padEls.forEach((el,i)=>{
    el.classList.toggle('queued', S.muteNext.has(i));
    if (S.padMode === 'chroma') {
      const semi = i - 7;
      el.querySelector('.nm').textContent = (semi>0?'+':'')+semi+' ST';
      el.classList.toggle('empty', !selSlot);
      el.classList.toggle('sel', i===7);
      el.classList.toggle('muted', false);
    } else if (S.padMode === 'slice') {
      el.querySelector('.nm').textContent = 'SLICE '+(i+1);
      el.classList.toggle('empty', !selSlot);
      el.classList.toggle('sel', false);
      el.classList.toggle('muted', false);
    } else {
      const s=S.slots[i];
      el.querySelector('.nm').textContent = s ? s.name : '';
      el.classList.toggle('empty', !s);
      el.classList.toggle('sel', i===S.sel);
      el.classList.toggle('muted', !!(s&&s.mute));
    }
  });
}
function refreshSteps(){
  const p=S.patterns[S.pat], col={trig:'#96f0c8',vel:'#ffb8a0',prob:'#93ddff',rat:'#d2b3ff'}[S.lane];
  stepEls.forEach((el,i)=>{
    const on=!!p.steps[S.sel][i]; el.classList.toggle('on',on); el.style.setProperty('--sc',col);
    const bar=el.querySelector('.bar'), sp=el.querySelector('span');
    if(!on){bar.style.height='0%';sp.textContent=i+1;return;}
    if(S.lane==='trig'){bar.style.height='100%';sp.textContent=p.rat[S.sel][i]>1?p.rat[S.sel][i]+'×':i+1;}
    else if(S.lane==='vel'){bar.style.height=(p.vel[S.sel][i]/1.15*100)+'%';sp.textContent=Math.round(p.vel[S.sel][i]*100)+'%';}
    else if(S.lane==='prob'){bar.style.height=(p.prob[S.sel][i]*100)+'%';sp.textContent=Math.round(p.prob[S.sel][i]*100)+'%';}
    else{bar.style.height=(p.rat[S.sel][i]/4*100)+'%';sp.textContent=p.rat[S.sel][i]+'×';}
  });
}
function setSegActive(segId, val){
  const el = $(segId); if (!el) return;
  el.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === val));
}
function drawEnvViz(s){
  const line = $('#envLine'), fill = $('#envFill');
  if (!line || !fill || !s) return;
  const x0 = 2, w = 114, yBot = 36, yTop = 5;
  const aW = clamp((s.envA / 1.2) * 28, 3, 28);
  const dW = clamp((s.envD / 2.0) * 32, 5, 32);
  const sW = 26;
  const rW = clamp((s.envR / 2.5) * 28, 5, 28);
  const scale = Math.min(1, w / (aW + dW + sW + rW));
  const x1 = x0 + aW * scale, x2 = x1 + dW * scale, x3 = x2 + sW * scale, x4 = x3 + rW * scale;
  const yS = yBot - clamp(s.envS, 0, 1) * (yBot - yTop);
  const dStr = `M ${x0.toFixed(1)} ${yBot} L ${x1.toFixed(1)} ${yTop} L ${x2.toFixed(1)} ${yS.toFixed(1)} L ${x3.toFixed(1)} ${yS.toFixed(1)} L ${x4.toFixed(1)} ${yBot}`;
  line.setAttribute('d', dStr);
  fill.setAttribute('d', dStr + ` Z`);
  drawFltViz(s);
}
function drawFltViz(s){
  const line = $('#fltLine'), fill = $('#fltFill');
  if (!line || !fill || !s) return;
  const cutNorm = clamp(Math.log(Math.max(80, s.cutoff)/80) / Math.log(18000/80), 0, 1);
  const cx = 8 + cutNorm * 104;
  const resBump = clamp(s.reso, 0, 1) * 14;
  const slope = s.fltType === 'lp24' ? 14 : 26;
  let dStr = '';
  if (s.fltType === 'hp') {
    dStr = `M 0 37 L ${Math.max(0,cx-22).toFixed(1)} 37 L ${(cx-3).toFixed(1)} ${(17-resBump).toFixed(1)} L ${(cx+8).toFixed(1)} 19 L 120 19`;
  } else if (s.fltType === 'bp') {
    dStr = `M 0 37 L ${Math.max(0,cx-28).toFixed(1)} 37 L ${cx.toFixed(1)} ${(17-resBump).toFixed(1)} L ${Math.min(120,cx+28).toFixed(1)} 37 L 120 37`;
  } else {
    dStr = `M 0 19 L ${Math.max(0,cx-10).toFixed(1)} 19 L ${(cx+2).toFixed(1)} ${(17-resBump).toFixed(1)} L ${Math.min(120,cx+slope).toFixed(1)} 37 L 120 37`;
  }
  line.setAttribute('d', dStr);
  fill.setAttribute('d', dStr + ` L 120 40 L 0 40 Z`);
}
function refreshEdit(){
  try{document.documentElement.style.setProperty('--sel-col', PAD_COLORS[S.sel]||'#FF4D6D');}catch(_){}
  const s = ensureSlotDefaults(S.slots[S.sel]);
  $('#padTitle').textContent = 'PAD '+String(S.sel+1).padStart(2,'0')+(s?' · '+s.name:'');
  if (!s) { S.waveDirty = true; return; }
  // SAMPLE tab
  setSegActive('#pModeSeg', s.mode);
  $('#pModeBadge').textContent = s.mode==='pingpong'?'PING-PONG':s.mode.toUpperCase();
  $('#pStart').value = s.startNorm; $('#pStartV').textContent = Math.round(s.startNorm*100)+'%';
  $('#pEnd').value = s.endNorm; $('#pEndV').textContent = Math.round(s.endNorm*100)+'%';
  $('#waveRegionRead').textContent = `${Math.round(s.startNorm*100)}% – ${Math.round(s.endNorm*100)}%`;
  $('#pPitchSt').value = s.pitchSt; $('#pPitchStV').textContent = (s.pitchSt>0?'+':'')+s.pitchSt+' st';
  $('#pFine').value = s.fineCt; $('#pFineV').textContent = (s.fineCt>0?'+':'')+s.fineCt+' ct';
  $('#pVol').value = s.vol; $('#pVolV').textContent = Math.round(s.vol*100)+'%';
  $('#pPan').value = s.pan; $('#pPanV').textContent = Math.abs(s.pan)<0.04?'C':(s.pan<0?'L'+Math.round(-s.pan*100):'R'+Math.round(s.pan*100));
  // SYNTH tab
  setSegActive('#pOscWaveSeg', s.oscWave);
  $('#pOscBadge').textContent = s.oscWave==='sawtooth'?'SAW':s.oscWave==='square'?'SQR':s.oscWave==='triangle'?'TRI':s.oscWave.toUpperCase();
  $('#pOscPitch').value = s.oscPitch; $('#pOscPitchV').textContent = (s.oscPitch>0?'+':'')+s.oscPitch+' st';
  $('#pOscMix').value = s.oscMix; $('#pOscMixV').textContent = Math.round(s.oscMix*100)+'%';
  $('#pFmIdx').value = s.fmIdx; $('#pFmIdxV').textContent = Math.round(s.fmIdx*100)+'%';
  $('#pFmRatio').value = s.fmRatio; $('#pFmRatioV').textContent = f2(s.fmRatio)+'×';
  $('#pGrainSize').value = s.grainSize; $('#pGrainSizeV').textContent = s.grainSize+'ms';
  $('#pGrainDens').value = s.grainDensity; $('#pGrainDensV').textContent = Math.round(s.grainDensity*100)+'%';
  $('#pGrainSpray').value = s.grainSpray; $('#pGrainSprayV').textContent = Math.round(s.grainSpray*100)+'%';
  $('#pGrainBadge').textContent = s.grainDensity>0.03 ? 'ACTIVE' : 'DRY';
  // FILTER & ENV tab
  setSegActive('#pFltTypeSeg', s.fltType);
  $('#pFltBadge').textContent = s.fltType.toUpperCase();
  $('#pCut').value = s.cutoff; $('#pCutV').textContent = s.cutoff>=1000?f2(s.cutoff/1000)+'k':Math.round(s.cutoff);
  $('#pReso').value = s.reso; $('#pResoV').textContent = Math.round(s.reso*100)+'%';
  $('#pDrive').value = s.drive; $('#pDriveV').textContent = Math.round(s.drive*100)+'%';
  $('#pEnvA').value = s.envA; $('#pEnvAV').textContent = s.envA<1?Math.round(s.envA*1000)+'ms':f2(s.envA)+'s';
  $('#pEnvD').value = s.envD; $('#pEnvDV').textContent = s.envD<1?Math.round(s.envD*1000)+'ms':f2(s.envD)+'s';
  $('#pEnvS').value = s.envS; $('#pEnvSV').textContent = Math.round(s.envS*100)+'%';
  $('#pEnvR').value = s.envR; $('#pEnvRV').textContent = s.envR<1?Math.round(s.envR*1000)+'ms':f2(s.envR)+'s';
  drawEnvViz(s);
  $('#pModTarget').value = s.modTarget;
  $('#pModA').value = s.modA; $('#pModAV').textContent = s.modA<1?Math.round(s.modA*1000)+'ms':f2(s.modA)+'s';
  $('#pModD').value = s.modD; $('#pModDV').textContent = s.modD<1?Math.round(s.modD*1000)+'ms':f2(s.modD)+'s';
  $('#pModAmt').value = s.modAmt; $('#pModAmtV').textContent = (s.modAmt>0?'+':'')+Math.round(s.modAmt*100)+'%';
  // MOD & FX tab
  setSegActive('#pLfoWaveSeg', s.lfoWave);
  $('#pLfoRate').value = s.lfoRate;
  $('#pLfoTarget').value = s.lfoTarget;
  $('#pLfoAmt').value = s.lfoAmt; $('#pLfoAmtV').textContent = Math.round(s.lfoAmt*100)+'%';
  $('#pLfoBadge').textContent = `${(s.lfoWave==='sawtooth'?'SAW':s.lfoWave==='square'?'SQR':s.lfoWave==='triangle'?'TRI':s.lfoWave).toUpperCase()} · ${s.lfoRate}`;
  $('#pCrush').value = s.bitcrush; $('#pCrushV').textContent = Math.round(s.bitcrush*100)+'%';
  $('#pDlySend').value = s.delaySend; $('#pDlySendV').textContent = Math.round(s.delaySend*100)+'%';
  $('#pRevSend').value = s.reverbSend; $('#pRevSendV').textContent = Math.round(s.reverbSend*100)+'%';
  S.waveDirty = true;
  window.dispatchEvent(new Event('sp-chroma-sync'));
}

/* ====== TABULAR DRUM MATRIX (PhiBox-inspired) ====== */
const MATRIX_TRACKS = [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15];
let matrixCells = [];
function renderDrumMatrix(){
  const wrap = $('#drumMatrix'); if (!wrap) return;
  wrap.innerHTML = ''; matrixCells = [];
  const head = document.createElement('div'); head.className = 'mx-head';
  head.innerHTML = '<span>TRACK</span>' + Array.from({length:16},(_,i)=>`<span>${i+1}</span>`).join('') + '<span>🎲</span>';
  wrap.appendChild(head);
  const p = S.patterns[S.pat];
  MATRIX_TRACKS.forEach(padIdx => {
    const sl = S.slots[padIdx];
    const row = document.createElement('div'); row.className = 'mx-row';
    const col = PAD_COLORS[padIdx] || '#96f0c8';
    row.style.setProperty('--mc', col);
    const lbl = document.createElement('span');
    lbl.className = 'mx-label' + (sl && sl.mute ? ' muted' : '') + (S.muteNext.has(padIdx) ? ' queued' : '');
    lbl.textContent = sl ? sl.name : ('PAD '+(padIdx+1));
    lbl.title = 'بی‌صدا / باصدا کردن این ترک';
    lbl.addEventListener('click', ()=>{ SP_PERF.toggleMute(padIdx); });
    row.appendChild(lbl);
    const rowCells = [];
    for (let st = 0; st < 16; st++) {
      const c = document.createElement('button'); c.type='button';
      c.className = 'mx-cell' + (st%4===0?' beat':'') + (p.steps[padIdx][st]?' on':'');
      c.addEventListener('click', ()=>{
        p.steps[padIdx][st] = !p.steps[padIdx][st];
        c.classList.toggle('on', p.steps[padIdx][st]);
        if (padIdx === S.sel) refreshSteps();
        if (p.steps[padIdx][st]) trigger(padIdx, 0.9);
      });
      c.title = (sl?sl.name:'PAD '+(padIdx+1))+' · گام '+(st+1); c.setAttribute('aria-label', c.title);
      row.appendChild(c); rowCells.push(c);
    }
    matrixCells.push(rowCells);
    const rnd = document.createElement('button'); rnd.type='button'; rnd.className='mx-rnd'; rnd.textContent='🎲';
    rnd.title = 'تاس برای همین ترک';
    rnd.addEventListener('click', ()=>{
      for(let st=0;st<16;st++) p.steps[padIdx][st] = Math.random() < (st%4===0?0.55:0.25);
      renderDrumMatrix(); refreshSteps(); toast('🎲 Randomized ' + (sl?sl.name:'track'));
    });
    row.appendChild(rnd);
    wrap.appendChild(row);
  });
}

function refreshAll(){
  refreshPads(); refreshSteps(); refreshEdit(); renderDrumMatrix(); syncVisualControls(false); uiTransport(); updateAsUI();
  $('#dspBpm').textContent=Math.round(S.bpm); $('#tempoFader').value=S.bpm;
  $('#dspBank').textContent='A · P'+['A','B','C','D'][S.pat];
  const dp=$('#dspPad'); if(dp) dp.textContent=String(S.sel+1).padStart(2,'0')+' · '+S.padMode.toUpperCase();
  document.querySelectorAll('.gchip').forEach(b=>b.classList.toggle('active', b.dataset.g===S.curGenre));
  document.querySelectorAll('#patChips .gbtn').forEach(b=>{ b.classList.toggle('lit', +b.dataset.p===S.pat); b.classList.toggle('queued', +b.dataset.p===S.patNext); });
}

/* ====== SPECTRUM & WAVEFORM DRAW LOOP ====== */
function drawSpectrum(){
  const c=$('#specCanvas'); if(!c)return;
  const W=c.clientWidth||320, H=c.clientHeight||56;
  if(c.width!==W||c.height!==H){c.width=W;c.height=H;}
  const g=c.getContext('2d'); g.clearRect(0,0,W,H);
  if(!S.analyser)return;
  const data=new Uint8Array(S.analyser.frequencyBinCount);
  S.analyser.getByteFrequencyData(data);
  const bars=34, bw=W/bars, cols=['#ffb8a0','#ffe79b','#96f0c8','#93ddff','#d2b3ff','#ff96ab'];
  for(let i=0;i<bars;i++){
    const v=data[Math.floor(i*data.length/bars)]/255, bh=Math.max(2,v*(H-4));
    g.fillStyle=cols[Math.floor(i/bars*cols.length)];
    g.fillRect(i*bw+1, H-bh, Math.max(2,bw-2), bh);
  }
  let pk=0; for(let i=0;i<data.length;i++) if(data[i]>pk) pk=data[i];
  const pf=$('#peakFill'); if(pf) pf.style.width = Math.round((pk/255)*100)+'%';
}
function drawWave(){
  const c=$('#wave'); if(!c)return;
  const W=c.clientWidth||280, H=c.clientHeight||70;
  if(c.width!==W||c.height!==H){c.width=W;c.height=H;}
  const g=c.getContext('2d'); g.fillStyle='#090706'; g.fillRect(0,0,W,H);
  const s=ensureSlotDefaults(S.slots[S.sel]); if(!s)return;
  // Center baseline
  g.fillStyle='rgba(255,255,255,0.08)'; g.fillRect(0, Math.floor(H/2), W, 1);
  // Active region highlight
  const sx = Math.floor((s.startNorm ?? 0) * W);
  const ex = Math.floor((s.endNorm ?? 1) * W);
  g.fillStyle='rgba(255,184,160,0.08)'; g.fillRect(sx, 0, Math.max(1, ex-sx), H);
  // Waveform
  const d=s.data, step=Math.max(1,Math.floor(d.length/W));
  for(let x=0;x<W;x++){
    let mn=0,mx=0; const i0=x*step;
    for(let j=0;j<step;j+=Math.max(1,step>>4)){const v=d[i0+j]||0;if(v<mn)mn=v;if(v>mx)mx=v;}
    g.fillStyle = (x >= sx && x <= ex) ? PAD_COLORS[S.sel] : 'rgba(159,146,134,0.32)';
    g.fillRect(x, H/2-mx*H*0.44, 1, Math.max(1,(mx-mn)*H*0.44));
  }
  // 16 Slice grid lines when Slice Mode is active
  if (S.padMode === 'slice') {
    g.fillStyle='rgba(255,184,160,0.45)';
    for (let k=1; k<16; k++) {
      const lx = sx + Math.floor(((ex - sx) / 16) * k);
      g.fillRect(lx, 0, 1, H);
    }
  }
  // Start / End LED markers
  g.fillStyle='#ffb8a0';
  g.fillRect(sx, 0, 2, H);
  g.fillRect(Math.max(0, ex-2), 0, 2, H);
  // Live playhead & granular sparks
  if (S.ctx && S.playhead) {
    const elap = S.ctx.currentTime - S.playhead.t0;
    if (elap >= 0 && elap <= S.playhead.dur) {
      const p = clamp(elap / S.playhead.dur, 0, 1);
      const px = sx + p * Math.max(1, ex - sx);
      g.fillStyle = '#ffffff';
      g.fillRect(px - 1, 0, 2, H);
      g.fillStyle = 'rgba(150,240,200,0.4)';
      g.fillRect(px - 5, 0, 10, H);
      if (S.playhead.grain) {
        g.fillStyle = '#96f0c8';
        for (let k=0; k<4; k++) {
          const gx = clamp(sx + Math.random() * Math.max(4, ex - sx), sx, ex);
          const gy = 8 + Math.random() * (H - 16);
          g.fillRect(gx, gy, 3, 3);
        }
      }
    } else if (elap > S.playhead.dur) {
      S.playhead = null;
    }
  }
}
let lastDrawMs = 0;
function frame(ts){
  requestAnimationFrame(frame);
  if(S.ctx){while(drawQ.length&&drawQ[0].t<=S.ctx.currentTime){const q=drawQ.shift(), s=q.s; SP_CHORD_UI.step(q.chord); SP_BASS_UI.step(s);SP_STAGE.step(s);stepEls.forEach((e,i)=>e.classList.toggle('play',i===s)); matrixCells.forEach(rc=>rc.forEach((c,i)=>c.classList.toggle('play',i===s)));}}
  const minGap = S.ecoMode ? 33 : 16; // 30 fps in ECO mode
  if (ts - lastDrawMs >= minGap) {
    lastDrawMs = ts;
    if (S.ctx && !S.ecoMode) drawSpectrum();
    if (S.waveDirty || (S.ctx && S.playhead && !S.ecoMode)) { drawWave(); S.waveDirty=false; }
  }
}

/* ====== WIRE CONTROLS ====== */
function wire(){
  $('#powerBtn').addEventListener('click', togglePower);
  $('#playBtn').addEventListener('click', ()=>S.playing?stopSeq():startSeq());
  $('#stopBtn').addEventListener('click', ()=>{stopSeq();S.rec=false;uiTransport();});
  $('#recBtn').addEventListener('click', ()=>{S.rec=!S.rec;if(S.rec&&!S.playing)startSeq();uiTransport();});
  const setPadMode = m => {
    S.padMode = m; S.muteMode = (m === 'mute');
    ['mTrigger','mChroma','mSlice','mMute'].forEach(id => {
      const btn = $('#'+id);
      if (btn) btn.classList.toggle('lit', (id==='mTrigger'&&m==='play')||(id==='mChroma'&&m==='chroma')||(id==='mSlice'&&m==='slice')||(id==='mMute'&&m==='mute'));
    });
    refreshPads(); S.waveDirty = true;
    const msg = {play:'Play Pad Mode', chroma:'Chromatic Mode (PAD '+(S.sel+1)+' → 16 semitones)', slice:'Slice Mode (PAD '+(S.sel+1)+' → 16 chops)', mute:'Mute Mode'}[m];
    toast(msg);
  };
  $('#mTrigger').addEventListener('click', ()=>setPadMode('play'));
  $('#mChroma').addEventListener('click', ()=>setPadMode('chroma'));
  $('#mSlice').addEventListener('click', ()=>setPadMode('slice'));
  $('#mMute').addEventListener('click', ()=>setPadMode('mute'));
  $('#holdBtn').addEventListener('click', ()=>{S.hold=!S.hold; if(!S.hold && S.holdAud && S.holdAud.on){clearInterval(S.holdAud.timer); S.holdAud.on=false; $('#holdAudBtn').classList.remove('lit-hold');} else if(S.hold){trigger(S.sel,0.92);} uiTransport(); toast(S.hold?'HOLD فعال: پد انتخاب‌شده نگه داشته می‌شود':'HOLD خاموش');});
  $('#songBtn').addEventListener('click', ()=>{S.song=!S.song;uiTransport();});
  $('#euclidBtn').addEventListener('click', ()=>{const p=S.patterns[S.pat],hits=5;let b=0;for(let i=0;i<16;i++){b+=hits;if(b>=16){b-=16;p.steps[S.sel][i]=true;}else p.steps[S.sel][i]=false;}refreshSteps();toast('Euclidean rhythm on pad '+(S.sel+1));});
  $('#clrPatBtn').addEventListener('click', ()=>{pushUndo();S.patterns[S.pat].steps.forEach(r=>r.fill(false));refreshSteps();toast('پترن پاک شد (قابل برگشت با Undo)');});
  $('#trRiser').addEventListener('click', fxRiser);
  $('#trDrop').addEventListener('click', fxDrop);
  $('#trSweep').addEventListener('click', fxSweep);
  $('#randBeatBtn').addEventListener('click', randomBeat);
  $('#randVibeBtn').addEventListener('click', randomVibe);
  $('#asToggleBtn').addEventListener('click', toggleAutoSet);
  $('#asStart2').addEventListener('click', toggleAutoSet);
  $('#asSkipBtn').addEventListener('click', ()=>{const q=activeQueue();S.as.idx=(S.as.idx+1)%q.length;S.as.elapsed=0;loadGenre(q[S.as.idx].g);fxDrop();updateAsUI();});
  const addSel=$('#asAddGenre');
  Object.keys(GENRES).forEach(k=>{const o=document.createElement('option');o.value=k;o.textContent=GENRES[k].name;addSel.appendChild(o);});
  $('#asAddBtn').addEventListener('click', ()=>{CUSTOM_QUEUE.push({g:$('#asAddGenre').value,d:+$('#asAddDur').value});$('#asScenario').value='custom';S.as.key='custom';renderCustomQueue();updateAsUI();toast('Added chapter to custom set!');});
  renderCustomQueue();
  $('#asScenario').addEventListener('change', e=>{S.as.key=e.target.value;S.as.idx=0;updateAsUI();});
  $('#asInterval').addEventListener('change', e=>{S.as.interval=+e.target.value;$('#asIntV').textContent=e.target.value+'s';updateAsUI();});

  // Tabs
  document.querySelectorAll('.tab-btn').forEach(b=>b.addEventListener('click',()=>{
    document.querySelectorAll('.tab-btn').forEach(x=>x.classList.toggle('active',x===b));
    document.querySelectorAll('.pane').forEach(p=>p.classList.toggle('active',p.id==='pane-'+b.dataset.tab));
    if(b.dataset.tab==='vocal')S.waveDirty=true;
  }));
  document.querySelectorAll('.lane-btn').forEach(b=>b.addEventListener('click',()=>{
    S.lane=b.dataset.lane;
    document.querySelectorAll('.lane-btn').forEach(x=>x.classList.toggle('active',x===b));
    refreshSteps();
  }));

  // Tempo fader + nudges
  $('#tempoFader').addEventListener('input', e=>{S.bpm=+e.target.value;$('#dspBpm').textContent=S.bpm;applyParams();});
  $('#nudgeM').addEventListener('click', ()=>{S.bpm=clamp(S.bpm-2,40,200);refreshAll();applyParams();});
  $('#nudgeP').addEventListener('click', ()=>{S.bpm=clamp(S.bpm+2,40,200);refreshAll();applyParams();});
  $('#swingRange').addEventListener('input', e=>{S.swing=+e.target.value;});

  // Touch Strip
  const ts=$('#touchStrip');
  const setTS=e=>{const r=ts.getBoundingClientRect(),v=clamp(1-(e.clientY-r.top)/r.height,0,1);$('#touchFill').style.height=(v*92)+'%';$('#touchVal').textContent=Math.round(v*100)+'%';S.params.cutoff=Math.round(280*Math.pow(17500/280,v));applyParams();};
  ts.addEventListener('pointerdown',e=>{e.preventDefault();ts.setPointerCapture(e.pointerId);setTS(e);});
  ts.addEventListener('pointermove',e=>{if(e.buttons)setTS(e);});

  // Playlist & Pads load
  $('#plFileIn').addEventListener('change', async e=>{
    if(!S.on)await powerOn();
    for(const f of Array.from(e.target.files)){
      try{const b=await S.ctx.decodeAudioData(await f.arrayBuffer());S.djTracks.push({name:f.name.replace(/\.[^.]+$/,''),buf:b});}catch(err){toast('Decode failed');}
    }
    renderPL(); e.target.value='';
  });
  $('#djXfade').addEventListener('input', e=>{
    const v=+e.target.value;$('#xfadeV').textContent=Math.round(v*100)+'%';
    if(S.padBus)S.padBus.gain.value=Math.cos(v*Math.PI*0.5)*0.62;
    if(S.djGain)S.djGain.gain.value=Math.sin(v*Math.PI*0.5)*0.9;
  });
  $('#padFileIn').addEventListener('change', async e=>{
    if(!S.on)await powerOn(); const f=e.target.files[0]; if(!f)return;
    const b=await S.ctx.decodeAudioData(await f.arrayBuffer()), c=b.getChannelData(0), d=new Float32Array(c.length); d.set(c);
    S.slots[S.sel]=ensureSlotDefaults({name:f.name.slice(0,10).toUpperCase(),data:d,rate:b.sampleRate,start:0,end:d.length,vol:1,pitch:1,cutoff:18000,dec:2.5,choke:0,mute:false,buf:null,user:true});
    refreshAll(); toast('Loaded sample onto Pad '+(S.sel+1)); e.target.value='';
  });
  $('#revBtn').addEventListener('click', ()=>{const s=S.slots[S.sel];if(!s)return;s.data.reverse();s.buf=null;s.bufPP=null;S.waveDirty=true;toast('Reversed Pad '+(S.sel+1));});

    // Hybrid Pad 4-Tab Switcher
    const activateSoundTab = tab => {
      const key = tab.dataset.sub;
      document.querySelectorAll('.led-tab[data-sub]').forEach(button => {
        const active = button === tab;
        button.classList.toggle('on', active);
        button.setAttribute('aria-selected', active ? 'true' : 'false');
        button.tabIndex = active ? 0 : -1;
      });
      document.querySelectorAll('.hyb-sub[data-sub]').forEach(pane => {
        pane.classList.toggle('on', pane.dataset.sub === key);
      });
      if (key === 'filter') drawEnvViz(ensureSlotDefaults(S.slots[S.sel]));
    };
    document.querySelectorAll('.led-tab[data-sub]').forEach(tab => {
      tab.addEventListener('click', () => activateSoundTab(tab));
      tab.addEventListener('keydown', e => {
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
        e.preventDefault();
        const tabs = [...document.querySelectorAll('.led-tab[data-sub]')];
        const index = tabs.indexOf(tab);
        const next = e.key === 'Home' ? tabs[0] :
          e.key === 'End' ? tabs[tabs.length - 1] :
          tabs[(index + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length];
        activateSoundTab(next);
        next.focus();
      });
    });

  // Helper for segmented LED selectors
  const bindSeg = (segId, key, onAfter) => {
    const wrap = $(segId); if (!wrap) return;
    wrap.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      const s = ensureSlotDefaults(S.slots[S.sel]); if (!s) return;
      pushUndo();
      if (key === 'mode') {
        if (b.dataset.v === 'grain') s.grainDensity = Math.max(s.grainDensity, 0.6);
        else if (s.mode === 'grain') s.grainDensity = 0;
        s.bufPP = null;
      }
      s[key] = b.dataset.v;
      refreshEdit();
      if (onAfter) onAfter(s);
      saveState(); syncActiveVoices(S.sel); if (!S.playing) trigger(S.sel, 0.95);
    }));
  };
  bindSeg('#pModeSeg', 'mode');
  bindSeg('#pOscWaveSeg', 'oscWave', s => { if (s.oscWave !== 'off' && s.oscMix < 0.1) { s.oscMix = 0.4; refreshEdit(); } });
  bindSeg('#pFltTypeSeg', 'fltType');
  bindSeg('#pLfoWaveSeg', 'lfoWave');

  // Bind all per-pad sliders
  $('#audPadBtn').addEventListener('click', () => trigger(S.sel, 1));
  const bindP = (id, k, fid, fn, extra) => {
    const el = $(id); if (!el) return;
    let armed = false; // one undo entry per gesture
    el.addEventListener('input', e => {
      const s = ensureSlotDefaults(S.slots[S.sel]); if (!s) return;
      if (!armed) { pushUndo(); armed = true; }
      s[k] = +e.target.value;
      // Auto-enable oscillator if user raises OSC MIX or FM INDEX while oscWave is OFF
      if ((k === 'oscMix' || k === 'fmIdx') && s[k] > 0.02 && s.oscWave === 'off') {
        s.oscWave = k === 'fmIdx' ? 'sine' : 'sawtooth';
        setSegActive('#pOscWaveSeg', s.oscWave);
        $('#pOscBadge').textContent = s.oscWave === 'sawtooth' ? 'SAW' : 'SINE';
        if (k === 'fmIdx' && s.oscMix < 0.25) { s.oscMix = 0.45; $('#pOscMix').value = s.oscMix; $('#pOscMixV').textContent = '45%'; }
      }
      if (extra) extra(s);
      if (fid) $(fid).textContent = fn(s[k]);
      syncActiveVoices(S.sel);
    });
    el.addEventListener('change', () => {
      armed = false;
      saveState();
      if (S.on && !S.playing) trigger(S.sel, 0.95);
    });
  };
  bindP('#pStart', 'startNorm', '#pStartV', v => Math.round(v*100)+'%', s => {
    if (s.startNorm >= s.endNorm - 0.04) s.endNorm = Math.min(1, s.startNorm + 0.04);
    updateStartEndFromNorm(s); $('#pEnd').value = s.endNorm; $('#pEndV').textContent = Math.round(s.endNorm*100)+'%';
    $('#waveRegionRead').textContent = `${Math.round(s.startNorm*100)}% – ${Math.round(s.endNorm*100)}%`;
    S.waveDirty = true;
  });
  bindP('#pEnd', 'endNorm', '#pEndV', v => Math.round(v*100)+'%', s => {
    if (s.endNorm <= s.startNorm + 0.04) s.startNorm = Math.max(0, s.endNorm - 0.04);
    updateStartEndFromNorm(s); $('#pStart').value = s.startNorm; $('#pStartV').textContent = Math.round(s.startNorm*100)+'%';
    $('#waveRegionRead').textContent = `${Math.round(s.startNorm*100)}% – ${Math.round(s.endNorm*100)}%`;
    S.waveDirty = true;
  });
  bindP('#pPitchSt', 'pitchSt', '#pPitchStV', v => (v>0?'+':'')+v+' st', updatePitchFromStFine);
  bindP('#pFine', 'fineCt', '#pFineV', v => (v>0?'+':'')+v+' ct', updatePitchFromStFine);
  bindP('#pVol', 'vol', '#pVolV', v => Math.round(v*100)+'%');
  bindP('#pPan', 'pan', '#pPanV', v => Math.abs(v)<0.04?'C':(v<0?'L'+Math.round(-v*100):'R'+Math.round(v*100)));
  // SYNTH tab sliders
  bindP('#pOscPitch', 'oscPitch', '#pOscPitchV', v => (v>0?'+':'')+v+' st');
  bindP('#pOscMix', 'oscMix', '#pOscMixV', v => Math.round(v*100)+'%');
  bindP('#pFmIdx', 'fmIdx', '#pFmIdxV', v => Math.round(v*100)+'%');
  bindP('#pFmRatio', 'fmRatio', '#pFmRatioV', v => f2(v)+'×');
  bindP('#pGrainSize', 'grainSize', '#pGrainSizeV', v => v+'ms');
  bindP('#pGrainDens', 'grainDensity', '#pGrainDensV', v => Math.round(v*100)+'%', s => { $('#pGrainBadge').textContent = s.grainDensity>0.03?'ACTIVE':'DRY'; });
  bindP('#pGrainSpray', 'grainSpray', '#pGrainSprayV', v => Math.round(v*100)+'%');
  // FILTER & ENV tab sliders
  bindP('#pCut', 'cutoff', '#pCutV', v => v>=1000?f2(v/1000)+'k':Math.round(v), drawFltViz);
  bindP('#pReso', 'reso', '#pResoV', v => Math.round(v*100)+'%', drawFltViz);
  bindP('#pDrive', 'drive', '#pDriveV', v => Math.round(v*100)+'%');
  bindP('#pEnvA', 'envA', '#pEnvAV', v => v<1?Math.round(v*1000)+'ms':f2(v)+'s', drawEnvViz);
  bindP('#pEnvD', 'envD', '#pEnvDV', v => v<1?Math.round(v*1000)+'ms':f2(v)+'s', drawEnvViz);
  bindP('#pEnvS', 'envS', '#pEnvSV', v => Math.round(v*100)+'%', drawEnvViz);
  bindP('#pEnvR', 'envR', '#pEnvRV', v => v<1?Math.round(v*1000)+'ms':f2(v)+'s', drawEnvViz);
  $('#pModTarget').addEventListener('change', e => { const s = ensureSlotDefaults(S.slots[S.sel]); if(!s)return; s.modTarget = e.target.value; });
  bindP('#pModA', 'modA', '#pModAV', v => v<1?Math.round(v*1000)+'ms':f2(v)+'s');
  bindP('#pModD', 'modD', '#pModDV', v => v<1?Math.round(v*1000)+'ms':f2(v)+'s');
  bindP('#pModAmt', 'modAmt', '#pModAmtV', v => (v>0?'+':'')+Math.round(v*100)+'%');
  // MOD & FX tab controls
  $('#pLfoRate').addEventListener('change', e => { const s = ensureSlotDefaults(S.slots[S.sel]); if(!s)return; s.lfoRate = e.target.value; refreshEdit(); });
  $('#pLfoTarget').addEventListener('change', e => { const s = ensureSlotDefaults(S.slots[S.sel]); if(!s)return; s.lfoTarget = e.target.value; });
  bindP('#pLfoAmt', 'lfoAmt', '#pLfoAmtV', v => Math.round(v*100)+'%');
  bindP('#pCrush', 'bitcrush', '#pCrushV', v => Math.round(v*100)+'%');
  bindP('#pDlySend', 'delaySend', '#pDlySendV', v => Math.round(v*100)+'%');
  bindP('#pRevSend', 'reverbSend', '#pRevSendV', v => Math.round(v*100)+'%');

  // Waveform interactive drag (scrub closest Start or End marker)
  const wv = $('#wave');
  let wvDrag = null;
  const setWaveMarker = e => {
    const s = ensureSlotDefaults(S.slots[S.sel]); if (!s) return;
    const r = wv.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1);
    if (wvDrag === 'start') { s.startNorm = Math.min(x, s.endNorm - 0.04); }
    else { s.endNorm = Math.max(x, s.startNorm + 0.04); }
    updateStartEndFromNorm(s); refreshEdit();
  };
  wv.addEventListener('pointerdown', e => {
    const s = ensureSlotDefaults(S.slots[S.sel]); if (!s) return;
    const r = wv.getBoundingClientRect(), x = clamp((e.clientX - r.left) / r.width, 0, 1);
    wvDrag = Math.abs(x - s.startNorm) <= Math.abs(x - s.endNorm) ? 'start' : 'end';
    wv.setPointerCapture(e.pointerId);
    setWaveMarker(e);
  });
  wv.addEventListener('pointermove', e => { if (wvDrag) setWaveMarker(e); });
  wv.addEventListener('pointerup', () => { wvDrag = null; });
  wv.addEventListener('pointercancel', () => { wvDrag = null; });

  // Synth controls
  $('#syPreset').addEventListener('change', e=>{const pr=SY_P[e.target.value];if(!pr)return;Object.assign(S.synth,pr);$('#syEngB').value=pr.engB;$('#syChord').value=pr.chord;$('#syFm').value=pr.fm;$('#sySub').value=pr.sub;$('#syCut').value=pr.cut;$('#syDec').value=pr.dec;auditionSynth(0);});
  $('#randSynthBtn').addEventListener('click', ()=>{
    S.synth.fm=+Math.random().toFixed(2); S.synth.sub=+(0.1+Math.random()*0.75).toFixed(2);
    S.synth.cut=Math.round(500+Math.random()*6500); S.synth.dec=+(0.22+Math.random()*1.2).toFixed(2);
    $('#syFm').value=S.synth.fm; $('#syFmV').textContent=Math.round(S.synth.fm*100)+'%'; flashEl($('#syFm'));
    $('#sySub').value=S.synth.sub; $('#sySubV').textContent=Math.round(S.synth.sub*100)+'%'; flashEl($('#sySub'));
    $('#syCut').value=S.synth.cut; $('#syCutV').textContent=S.synth.cut>=1000?f2(S.synth.cut/1000)+'k':S.synth.cut; flashEl($('#syCut'));
    $('#syDec').value=S.synth.dec; $('#syDecV').textContent=f2(S.synth.dec)+'s'; flashEl($('#syDec'));
    auditionSynth(0);
    toast(`🎲 Synth: FM ${Math.round(S.synth.fm*100)}% · Sub ${Math.round(S.synth.sub*100)}% · Cut ${S.synth.cut}Hz · Dec ${f2(S.synth.dec)}s`);
  });
  $('#stampSynthBtn').addEventListener('click', stampSynth);
  ['syEngB','syChord'].forEach(id=>$('#'+id).addEventListener('change',e=>{S.synth[id==='syEngB'?'engB':'chord']=e.target.value;}));
  $('#syFm').addEventListener('input',e=>{S.synth.fm=+e.target.value;$('#syFmV').textContent=Math.round(S.synth.fm*100)+'%';});
  $('#sySub').addEventListener('input',e=>{S.synth.sub=+e.target.value;$('#sySubV').textContent=Math.round(S.synth.sub*100)+'%';});
  $('#syCut').addEventListener('input',e=>{S.synth.cut=+e.target.value;$('#syCutV').textContent=S.synth.cut>=1000?f2(S.synth.cut/1000)+'k':S.synth.cut;});
  $('#syDec').addEventListener('input',e=>{S.synth.dec=+e.target.value;$('#syDecV').textContent=f2(S.synth.dec)+'s';});

  // Real Offline 16-bit PCM WAV Export through SAME master signal chain as live playback
  window.renderCurrentLoopOffline = async function(opts = {}) {
    const sr = opts.sampleRate || 44100;
    // With the chord pad on, one export holds the whole progression.
    const bars = opts.bars || (S.chords.on ? 4 * S.chords.bars : 2);
    const params = opts.params ? Object.assign({}, S.params, opts.params) : S.params;
    const sd = stepDurOf(S.bpm);
    const dur = sd * 16 * bars + 1.0;
    const offCtx = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
    const chain = window.SP_AUDIO.createMasterChain(offCtx, SP_FX.effective(params), S.bpm, {
      ecoMode: !!opts.ecoMode,
      phoneSpeaker: !!S.phoneSpeaker,
      fltType: (S.flt && S.flt.type) || 'lowpass',
      revSec: opts.revSec || 1.2
    });
    chain.spkHpf.connect(chain.master);
    chain.master.connect(offCtx.destination);
    const bus = offCtx.createGain(); bus.gain.value = 0.62;
    const stage = SP_FX.createStage(offCtx); stage.set(params, false);
    bus.connect(stage.input); stage.output.connect(chain.drv);
    const duckPads = offCtx.createGain(); duckPads.connect(bus);
    const duckBass = offCtx.createGain(); duckBass.connect(stage.input);
    const pump = SP_FX.macros(params).pump;
    const bassVoice = SP_BASS.createVoice(offCtx, duckBass);
    bassVoice.setTone(SP_FX.bassTone(params));
    bassVoice.update(S.bass, true);
    const bassCut = offCtx.createBiquadFilter(); bassCut.type = 'highpass'; bassCut.frequency.value = 110;
    duckBass.connect(bassCut); bassCut.connect(chain.sendRev);
    const chordVoice = SP_CHORD.createVoice(offCtx, duckBass);
    chordVoice.setTone(SP_FX.bassTone(params));
    chordVoice.update(S.chords);
    const p = S.patterns[S.pat];
    for (let b = 0; b < bars; b++) {
      chordVoice.playBar(S.chords, S.bass, b, b * 16 * sd, 16 * sd);
      bassVoice.sync(S.bass, S.bpm, b * 16 * sd);
      for (let st = 0; st < 16; st++) {
        const t0 = (b * 16 + st) * sd + swingOff(st, S.swing, S.bpm);
        SP_BASS.playStep(bassVoice, S.bass, st, t0, sd, SP_FX.macros(params).short);
        for (let pad = 0; pad < 16; pad++) {
          if (p.steps[pad][st] && S.slots[pad] && !S.slots[pad].mute) {
            const sl = ensureSlotDefaults(S.slots[pad]);
            const rat = p.rat[pad][st] || 1, vel = p.vel[pad][st];
            for (let r = 0; r < rat; r++) {
              const v = new PadVoiceChain(offCtx, sl, t0 + r * (sd / rat), vel * (r===0?1:0.78), null);
              if (pad === 0) { SP_FX.duck(duckPads, t0 + r * (sd / rat), pump, S.bpm); SP_FX.duck(duckBass, t0 + r * (sd / rat), pump, S.bpm); }
              v.play(SP_FX.PUMPED_PADS.has(pad) ? duckPads : bus, chain.sendDly, chain.sendRev, S.bpm);
            }
          }
        }
      }
    }
    const rendered = await offCtx.startRendering();
    const stats = window.SP_AUDIO.softLimitBufferInPlace(rendered);
    return { rendered, stats };
  };

  $('#expWavBtn').addEventListener('click', async ()=>{
    if(!S.on) await powerOn();
    toast('در حال رندر آفلاین WAV…');
    try {
      const { rendered, stats } = await window.renderCurrentLoopOffline();
      const blob = window.SP_AUDIO.encodeWav16(rendered);
      dl(blob, `sp-chroma-djs-${S.curGenre || 'loop'}-${Math.round(S.bpm)}bpm.wav`);
      toast(`WAV آماده شد (پیک: ${stats.peakDb.toFixed(1)} dBFS · کلیپ: ${stats.clipped})`);
    } catch(err) {
      toast('خطا در ساخت WAV: ' + err.message);
    }
  });

  // Restored FX/XY, Mixer & Exports
  $('#fxFltType').addEventListener('change', e=>{if(S.flt)S.flt.type=e.target.value;});
  const bindFx=(id,k,fid)=>{let armed=false;$(id).addEventListener('input',e=>{if(!armed){pushUndo();armed=true;}S.params[k]=+e.target.value;$(fid).textContent=Math.round(S.params[k]*100)+'%';applyParams();if(window.__spSyncXY)window.__spSyncXY();});$(id).addEventListener('change',()=>{armed=false;saveState();});};
  bindFx('#fxRes','resonance','#fxResV'); bindFx('#fxDly','delayMix','#fxDlyV');
  bindFx('#fxRev','reverb','#fxRevV'); bindFx('#fxDrv','drive','#fxDrvV'); bindFx('#fxFb','delayFb','#fxFbV');
  window.__spSetMasterCut = (norm) => {
    const n = clamp(norm, 0, 1);
    S.params.cutoff = Math.round(220 * Math.pow(18000 / 220, n));
    applyParams();
    if (window.__spSyncXY) window.__spSyncXY();
  };
  window.__spGetMasterCut = () => clamp(Math.log(Math.max(220, S.params.cutoff) / 220) / Math.log(18000 / 220), 0, 1);
  window.__spSetMasterDrive = value => {
    S.params.drive = clamp(value, 0, 0.65);
    $('#fxDrv').value = S.params.drive;
    $('#fxDrvV').textContent = Math.round(S.params.drive * 100) + '%';
    applyParams();
    if (window.__spSyncXY) window.__spSyncXY();
    window.dispatchEvent(new Event('sp-chroma-sync'));
  };
  window.__spGetMasterDrive = () => clamp(S.params.drive || 0, 0, 0.65);

  const xy=$('#xyPad'), dot=$('#xyDot'), xl=$('#xyXLine'), yl=$('#xyYLine'), xr=$('#xyRead');
  const xyAxisToggle = $('#xyAxisToggle');
  let xyDrag=false, xyAxis='drive';
  const syncXYPosition = () => {
    const x = clamp(Math.log(Math.max(220, S.params.cutoff) / 220) / Math.log(18000 / 220), 0, 1);
    const y = xyAxis === 'drive'
      ? clamp((S.params.drive || 0) / 0.65, 0, 1)
      : clamp((S.params.reverb || 0) / 0.92, 0, 1);
    dot.style.left=(x*100)+'%'; dot.style.top=((1-y)*100)+'%';
    xl.style.top=((1-y)*100)+'%'; yl.style.left=(x*100)+'%';
    const cTxt = S.params.cutoff>=1000 ? f2(S.params.cutoff/1000)+'k' : S.params.cutoff+'Hz';
    const axisValue = xyAxis === 'drive' ? Math.round(S.params.drive * 100) : Math.round(y * 100);
    xr.textContent = `CUT ${cTxt} · ${xyAxis === 'drive' ? 'DRIVE' : 'SPACE'} ${axisValue}%`;
  };
  window.__spSyncXY = syncXYPosition;
  xyAxisToggle.querySelectorAll('[data-xy-axis]').forEach(button => {
    button.addEventListener('click', () => {
      xyAxis = button.dataset.xyAxis;
      xyAxisToggle.querySelectorAll('[data-xy-axis]').forEach(axisButton => {
        axisButton.setAttribute('aria-pressed', axisButton === button ? 'true' : 'false');
      });
      syncXYPosition();
    });
  });
  const applyXYPosition=(x,y)=>{
    x=clamp(x,0,1); y=clamp(y,0,1);
    S.params.cutoff=Math.round(220*Math.pow(18000/220,x));
    if (xyAxis === 'drive') {
      window.__spSetMasterDrive(y * 0.65);
    } else {
      S.params.reverb=+(y*0.92).toFixed(2);
      S.params.delayMix=+(y*0.62).toFixed(2);
    }
    applyParams();
    syncVisualControls(false);
    syncXYPosition();
  };
  window.__spSetXYPosition = applyXYPosition;
  const setXY=e=>{
    const r=xy.getBoundingClientRect();
    applyXYPosition((e.clientX-r.left)/r.width, 1-(e.clientY-r.top)/r.height);
  };
  xy.addEventListener('pointerdown',async e=>{e.preventDefault();if(!S.on)await powerOn();pushUndo();xyDrag=true;xy.style.borderColor='var(--sky)';xy.style.boxShadow='inset 0 0 24px rgba(147,221,255,0.32)';xy.setPointerCapture(e.pointerId);setXY(e);});
  xy.addEventListener('pointermove',e=>{if(xyDrag)setXY(e);});
  const endXY=()=>{if(xyDrag)saveState();xyDrag=false;xy.style.borderColor='rgba(147,221,255,0.42)';xy.style.boxShadow='none';};
  xy.addEventListener('pointerup',endXY); xy.addEventListener('pointercancel',endXY);
  syncXYPosition();

  function renderMixer(){
    const ml=$('#mixList'); if(!ml)return; ml.innerHTML='';
    S.slots.forEach((sl,i)=>{
      const row=document.createElement('div'); row.className='pl-item';
      row.innerHTML=`<span class="pl-name" style="font-size:8px;max-width:52px">${i+1}.${sl?sl.name.slice(0,5):'—'}</span><input type="range" min="0" max="1.4" step="0.02" value="${sl?sl.vol:1}" style="width:52px"><button class="gbtn ${sl&&sl.mute?'lit':''}" style="--bc:var(--coral);padding:2px 5px;font-size:8px" type="button">M</button>`;
      row.querySelector('input').addEventListener('input',e=>{if(S.slots[i])S.slots[i].vol=+e.target.value;});
      row.querySelector('button').addEventListener('click',()=>{SP_PERF.toggleMute(i);renderMixer();});
      ml.appendChild(row);
    });
  }
  $('#openMixInline').addEventListener('click', ()=>{document.querySelectorAll('.pane').forEach(p=>p.classList.toggle('active',p.id==='pane-mix'));renderMixer();});

  const dl=(blob,name)=>{const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},600);};
  $('#expJsonBtn').addEventListener('click', ()=>{const padParams=S.slots.map(s=>{if(!s)return null;const{data,buf,bufPP,bufRev,...rest}=s;return rest;});dl(new Blob([JSON.stringify({bpm:S.bpm,swing:S.swing,params:S.params,patterns:S.patterns,padParams,bass:S.bass,chords:S.chords},null,1)],{type:'application/json'}),'sp-chroma-djs-hybrid-patch.json');toast('Exported hybrid patch JSON');});
  $('#expAtomBtn').addEventListener('click', ()=>{dl(new Blob(['export const spSampler='+spSampler.toString()+';'],{type:'text/javascript'}),'audio.js');toast('Exported audio.js atom');});
  $('#midiBtn').addEventListener('click', () => SP_PERF.connectMidi());
  let micRec=null, micChunks=[];
  $('#micBtn').addEventListener('click', async ()=>{
    if(micRec && micRec.state==='recording'){micRec.stop();$('#micBtn').classList.remove('lit');return;}
    try{
      if(!S.on)await powerOn();
      const st=await navigator.mediaDevices.getUserMedia({audio:true});
      micChunks=[]; micRec=new MediaRecorder(st);
      micRec.ondataavailable=e=>micChunks.push(e.data);
      micRec.onstop=async ()=>{
        const ab=await new Blob(micChunks).arrayBuffer(), buf=await S.ctx.decodeAudioData(ab), c=buf.getChannelData(0), d=new Float32Array(c.length); d.set(c);
        S.slots[S.sel]=ensureSlotDefaults({name:'MIC '+(S.sel+1),data:d,rate:buf.sampleRate,start:0,end:d.length,vol:1,pitch:1,cutoff:18000,dec:2.5,choke:0,mute:false,buf:null});
        st.getTracks().forEach(t=>t.stop()); refreshAll(); toast('Mic sample saved to Pad '+(S.sel+1));
      };
      micRec.start(); $('#micBtn').classList.add('lit'); toast('Recording mic… click again to stop');
    }catch(e){toast('Mic unavailable/denied');}
  });

  const KEY_TO_PAD = {'Digit1':0,'Digit2':1,'Digit3':2,'Digit4':3,'KeyQ':4,'KeyW':5,'KeyE':6,'KeyR':7,'KeyA':8,'KeyS':9,'KeyD':10,'KeyF':11,'KeyZ':12,'KeyX':13,'KeyC':14,'KeyV':15};
  window.addEventListener('keydown', e=>{
    if(['INPUT','SELECT','TEXTAREA'].includes((e.target.tagName||'')))return;
    if((e.ctrlKey||e.metaKey) && e.code==='KeyZ'){e.preventDefault();popUndo();return;}
    if(e.shiftKey && ['Digit1','Digit2','Digit3','Digit4'].includes(e.code)){
      const tabs=['sample','synth','filter','mod'];
      const b=document.querySelector(`.led-tab[data-sub="${tabs[+e.code[5]-1]}"]`);
      if(b) b.click();
      return;
    }
    if(e.code==='Space'){e.preventDefault();S.playing?stopSeq():startSeq();return;}
    if(!e.repeat && !e.ctrlKey && !e.metaKey && KEY_TO_PAD[e.code]!==undefined){
      const idx = KEY_TO_PAD[e.code];
      if(S.padMode==='mute'){SP_PERF.toggleMute(idx);return;}
      if(S.padMode==='chroma'){const semi=idx-7; trigger(S.sel, 0.95, null, {semiOff:semi, visualPad:idx}); return;}
      if(S.padMode==='slice'){trigger(S.sel, 0.95, null, {sliceIdx:idx, visualPad:idx}); return;}
      S.sel = idx; refreshPads(); refreshSteps(); refreshEdit(); trigger(idx, 0.95);
    }
  });
}


/* ====== UX PACK: PRESETS, AUTO-SAVE, UNDO, COPY/PASTE, HOLD PREVIEW, TAB RANDOMIZE ====== */
const PAD_PRESETS = {
  init:         {mode:'oneshot',startNorm:0,endNorm:1,pitchSt:0,fineCt:0,pan:0,oscWave:'off',oscPitch:0,oscMix:0,fmIdx:0,fmRatio:2,grainSize:80,grainDensity:0,grainSpray:0.18,fltType:'lp12',cutoff:18000,reso:0,drive:0,envA:0.005,envD:0.22,envS:0.85,envR:0.45,modA:0.005,modD:0.24,modAmt:0,modTarget:'cutoff',lfoWave:'sine',lfoRate:'1/4',lfoAmt:0,lfoTarget:'cutoff',bitcrush:0,delaySend:0,reverbSend:0},
  tapeVox:     {mode:'oneshot',pitchSt:-2,fineCt:8,oscWave:'off',oscMix:0,grainDensity:0.28,grainSize:110,grainSpray:0.42,fltType:'bp',cutoff:1850,reso:0.26,drive:0.32,envA:0.025,envD:0.32,envS:0.75,envR:0.7,lfoWave:'triangle',lfoRate:'1/2',lfoAmt:0.22,lfoTarget:'pitch',bitcrush:0.44,delaySend:0.42,reverbSend:0.65},
  acidStab:    {mode:'oneshot',pitchSt:-5,oscWave:'sawtooth',oscPitch:-12,oscMix:0.68,fmIdx:0.18,fmRatio:2,grainDensity:0,fltType:'lp24',cutoff:580,reso:0.72,drive:0.64,envA:0.004,envD:0.26,envS:0.38,envR:0.22,modA:0.004,modD:0.22,modAmt:0.82,modTarget:'cutoff',lfoAmt:0.18,lfoRate:'1/8',lfoTarget:'cutoff',bitcrush:0.12,delaySend:0.2,reverbSend:0.14},
  grainCloud:{mode:'pingpong',pitchSt:0,oscWave:'sine',oscPitch:12,oscMix:0.35,fmIdx:0.12,fmRatio:3,grainDensity:0.78,grainSize:210,grainSpray:0.8,fltType:'lp12',cutoff:3200,reso:0.16,drive:0.05,envA:0.32,envD:0.65,envS:0.88,envR:1.6,lfoWave:'sine',lfoRate:'1/1',lfoAmt:0.35,lfoTarget:'pan',bitcrush:0,delaySend:0.68,reverbSend:0.92},
  punch808:     {mode:'oneshot',pitchSt:-3,fltType:'lp24',cutoff:5200,reso:0.12,drive:0.28,envA:0.002,envD:0.34,envS:0.2,envR:0.3,modAmt:0.3,modTarget:'pitch',modD:0.09},
  fmBell:     {mode:'oneshot',pitchSt:5,oscWave:'sine',oscPitch:12,oscMix:0.72,fmIdx:0.76,fmRatio:3.5,grainDensity:0.22,grainSize:75,grainSpray:0.35,fltType:'lp12',cutoff:9200,reso:0.18,drive:0.08,envA:0.006,envD:0.48,envS:0.42,envR:1.1,lfoWave:'sine',lfoRate:'1/4T',lfoAmt:0.26,lfoTarget:'cutoff',bitcrush:0,delaySend:0.55,reverbSend:0.72}
};
const SLIDER_DEFAULTS = {
  pStart:0, pEnd:1, pPitchSt:0, pFine:0, pVol:1, pPan:0,
  pOscPitch:0, pOscMix:0, pFmIdx:0, pFmRatio:2,
  pGrainSize:80, pGrainDens:0, pGrainSpray:0.18,
  pCut:18000, pReso:0, pDrive:0,
  pEnvA:0.005, pEnvD:0.22, pEnvS:0.85, pEnvR:0.45,
  pModA:0.005, pModD:0.24, pModAmt:0,
  pLfoAmt:0, pCrush:0, pDlySend:0, pRevSend:0
};
const SAVE_KEY = 'sp_chroma_djs_hybrid_v1';
let saveTimer = 0;
function saveState(){
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const padParams = S.slots.map(s => {
        if (!s) return null;
        const {data, buf, bufPP, bufRev, ...rest} = s;
        return rest;
      });
      localStorage.setItem(SAVE_KEY, JSON.stringify({bpm:S.bpm, swing:S.swing, params:S.params, patterns:S.patterns, padParams, bass:S.bass, chords:S.chords, genre:S.curGenre}));
    } catch(e){}
  }, 350);
}
function loadState(){
  try {
    const raw = localStorage.getItem(SAVE_KEY); if (!raw) return;
    const st = JSON.parse(raw);
    if (st.bpm) S.bpm = clamp(+st.bpm, 40, 200);
    if (typeof st.swing === 'number') S.swing = clamp(st.swing, 0, 0.55);
    if (st.params) Object.assign(S.params, st.params);
    if (st.bass) S.bass = SP_BASS.normalize(st.bass);
    if (st.chords) S.chords = SP_CHORD.normalize(st.chords);
    if (GENRES[st.genre]) S.curGenre = st.genre;
    if (Array.isArray(st.patterns) && st.patterns.length === 4) S.patterns = st.patterns;
    if (Array.isArray(st.padParams)) {
      st.padParams.forEach((pp, i) => {
        if (pp && S.slots[i]) {
          Object.assign(S.slots[i], pp);
          ensureSlotDefaults(S.slots[i]);
          updatePitchFromStFine(S.slots[i]);
          updateStartEndFromNorm(S.slots[i]);
        }
      });
    }
    toast('Restored last session');
  } catch(e){}
}
function pushUndo(){
  try {
    const padParams = S.slots.map(s => {
      if (!s) return null;
      const {data, buf, bufPP, bufRev, ...rest} = s;
      return rest;
    });
    S.undoStack.push(JSON.stringify({patterns:S.patterns, padParams, bass:S.bass}));
    if (S.undoStack.length > 20) S.undoStack.shift();
  } catch(e){}
}
function popUndo(){
  const raw = S.undoStack.pop();
  if (!raw) { toast('Nothing to undo'); return; }
  try {
    const snap = JSON.parse(raw);
    if (snap.patterns) S.patterns = snap.patterns;
    if (snap.bass) { S.bass = SP_BASS.normalize(snap.bass); SP_BASS_UI.render(); bassUpdate(); }
    if (snap.padParams) snap.padParams.forEach((pp,i)=>{ if(pp&&S.slots[i]){ Object.assign(S.slots[i], pp); S.slots[i].bufPP=null; } });
    refreshAll(); syncActiveVoices(S.sel); toast('Undid last change');
  } catch(e){}
}
function wireUxPack(){
  // Pad Presets
  $('#padPresetSel').addEventListener('change', e => {
    const key = e.target.value, pr = key === 'factory' ? {} : PAD_PRESETS[key]; if (!pr) return;
    pushUndo();
    resetPad(S.sel); // the same preset always gives the same sound
    const s = S.slots[S.sel];
    Object.assign(s, pr); s.bufPP = null;
    updatePitchFromStFine(s); updateStartEndFromNorm(s);
    refreshEdit(); syncActiveVoices(S.sel); saveState();
    trigger(S.sel, 0.95);
    toast('Preset: ' + e.target.options[e.target.selectedIndex].text + ' → PAD '+(S.sel+1));
    e.target.value = '';
  });
  // Hold / Loop Preview
  $('#holdAudBtn').addEventListener('click', async () => {
    S.holdAud.on = !S.holdAud.on;
    $('#holdAudBtn').classList.toggle('lit-hold', S.holdAud.on);
    clearInterval(S.holdAud.timer);
    if (S.holdAud.on) {
      if (!S.on) await powerOn();
      trigger(S.sel, 0.95);
      const ms = clamp(Math.round((60 / clamp(S.bpm, 40, 200)) * 1000), 320, 1200);
      S.holdAud.timer = setInterval(() => { if (S.holdAud.on && S.on) trigger(S.sel, 0.92); }, ms);
      toast('LOOP Preview ON — tweak any fader live!');
    } else {
      toast('LOOP Preview OFF');
    }
  });
  // Copy / Paste Pad Settings
  $('#copyPadBtn').addEventListener('click', () => {
    const s = ensureSlotDefaults(S.slots[S.sel]); if (!s) return;
    const {data, buf, bufPP, bufRev, name, mute, choke, ...rest} = s;
    S.padClip = JSON.parse(JSON.stringify(rest));
    toast('Copied PAD '+(S.sel+1)+' settings');
  });
  $('#pastePadBtn').addEventListener('click', () => {
    if (!S.padClip) { toast('Copy a pad first'); return; }
    pushUndo();
    const s = ensureSlotDefaults(S.slots[S.sel]); if (!s) return;
    Object.assign(s, S.padClip); s.bufPP = null;
    updatePitchFromStFine(s); updateStartEndFromNorm(s);
    refreshEdit(); syncActiveVoices(S.sel); saveState();
    trigger(S.sel, 0.95); toast('Pasted settings → PAD '+(S.sel+1));
  });
  // Per-Tab Smart Randomizers
  $('#rndSampleBtn').addEventListener('click', () => {
    pushUndo(); const s = ensureSlotDefaults(S.slots[S.sel]); if (!s) return;
    s.mode = ['oneshot','loop','pingpong'][Math.floor(Math.random()*3)];
    s.startNorm = +(Math.random()*0.25).toFixed(3); s.endNorm = +(0.65+Math.random()*0.35).toFixed(3);
    s.pitchSt = Math.floor(Math.random()*19)-9; s.fineCt = Math.floor(Math.random()*40)-20;
    s.pan = +(Math.random()*1.4-0.7).toFixed(2); updateStartEndFromNorm(s); updatePitchFromStFine(s);
    refreshEdit(); syncActiveVoices(S.sel); saveState(); trigger(S.sel,0.95); toast('🎲 Randomized SAMPLE');
  });
  $('#rndSynthBtn').addEventListener('click', () => {
    pushUndo(); const s = ensureSlotDefaults(S.slots[S.sel]); if (!s) return;
    s.oscWave = ['sine','sawtooth','square','triangle'][Math.floor(Math.random()*4)];
    s.oscPitch = [-12,-7,0,7,12][Math.floor(Math.random()*5)]; s.oscMix = +(0.25+Math.random()*0.55).toFixed(2);
    s.fmIdx = +(Math.random()*0.75).toFixed(2); s.fmRatio = +(0.5+Math.floor(Math.random()*8)*0.5).toFixed(1);
    s.grainDensity = +(Math.random()*0.8).toFixed(2); s.grainSize = Math.round(30+Math.random()*200);
    s.grainSpray = +(0.1+Math.random()*0.8).toFixed(2);
    refreshEdit(); syncActiveVoices(S.sel); saveState(); trigger(S.sel,0.95); toast('🎲 Randomized SYNTH');
  });
  $('#rndFltBtn').addEventListener('click', () => {
    pushUndo(); const s = ensureSlotDefaults(S.slots[S.sel]); if (!s) return;
    s.fltType = ['lp12','lp24','hp','bp'][Math.floor(Math.random()*4)];
    s.cutoff = Math.round(280*Math.pow(16000/280, Math.random()));
    s.reso = +(Math.random()*0.72).toFixed(2); s.drive = +(Math.random()*0.58).toFixed(2);
    s.envA = +(0.004+Math.random()*0.18).toFixed(3); s.envD = +(0.08+Math.random()*0.65).toFixed(2);
    s.envS = +(0.15+Math.random()*0.75).toFixed(2); s.envR = +(0.08+Math.random()*0.9).toFixed(2);
    s.modAmt = +(Math.random()*1.4-0.7).toFixed(2); s.modTarget = Math.random()<0.7?'cutoff':'pitch';
    refreshEdit(); syncActiveVoices(S.sel); saveState(); trigger(S.sel,0.95); toast('🎲 Randomized FILTER & ENV');
  });
  $('#rndModBtn').addEventListener('click', () => {
    pushUndo(); const s = ensureSlotDefaults(S.slots[S.sel]); if (!s) return;
    s.lfoWave = ['sine','triangle','sawtooth','square'][Math.floor(Math.random()*4)];
    s.lfoRate = ['1/2','1/4','1/8','1/16','1/4T','1/8T'][Math.floor(Math.random()*6)];
    s.lfoTarget = ['cutoff','pitch','level','pan'][Math.floor(Math.random()*4)];
    s.lfoAmt = +(0.15+Math.random()*0.65).toFixed(2);
    s.bitcrush = +(Math.random()*0.55).toFixed(2);
    s.delaySend = +(Math.random()*0.68).toFixed(2); s.reverbSend = +(Math.random()*0.75).toFixed(2);
    refreshEdit(); syncActiveVoices(S.sel); saveState(); trigger(S.sel,0.95); toast('🎲 Randomized MOD & FX');
  });
  // Double-click any Hybrid Pad slider to reset to default
  Object.keys(SLIDER_DEFAULTS).forEach(id => {
    const el = $('#'+id); if (!el) return;
    el.title = (el.title ? el.title+' · ' : '') + 'Double-click to reset';
    el.addEventListener('dblclick', () => {
      pushUndo();
      el.value = SLIDER_DEFAULTS[id];
      el.dispatchEvent(new Event('input', {bubbles:true}));
      saveState();
      toast('Reset ' + id.slice(1));
    });
  });
}

buildUI();
wire();
wireUxPack();
S.slots = buildKit(44100); // Show rich pad names immediately even before PWR!
const FACTORY = {
  params: JSON.stringify(S.params),
  pads: S.slots.map(slot => {
    ensureSlotDefaults(slot); updatePitchFromStFine(slot); updateStartEndFromNorm(slot);
    const {data, buf, bufPP, bufRev, ...rest} = slot;
    return {state: JSON.stringify(rest), data: data.slice()};
  })
};
function resetPad(i){
  const slot = S.slots[i], f = FACTORY.pads[i];
  if (!slot || !f) return;
  if (slot.user) { // keep the loaded sample, reset its settings
    Object.assign(slot, PAD_PRESETS.init, {vol:1, choke:0, mute:false});
  } else {
    S.slots[i] = Object.assign(JSON.parse(f.state), {data: f.data.slice(), buf: null, bufPP: null, bufRev: null});
  }
  updatePitchFromStFine(S.slots[i]); updateStartEndFromNorm(S.slots[i]);
  if (S.abStore) S.abStore[i] = {mode:'A', A:null, B:null};
}
function stopAllVoices(){
  if (!S.ctx) return;
  const now = S.ctx.currentTime;
  Object.values(S.activeVoices).flat().forEach(v => { try { v.g.gain.cancelScheduledValues(now); v.g.gain.setTargetAtTime(0, now, 0.01); v.src.stop(now + 0.08); if (v.osc) v.osc.stop(now + 0.08); } catch(e){} });
  S.activeVoices = {}; S.chokeMap = {};
  bassStop(); chordStop();
}
// Every sound setting back to the clean sound of the current style. Patterns are kept.
function resetSound(){
  if (window.SP_PERF) SP_PERF.reset();
  clearInterval(S.holdAud.timer); S.holdAud.on = false; S.hold = false;
  $('#holdAudBtn').classList.remove('lit-hold');
  for (let i = 0; i < 16; i++) resetPad(i);
  delete S.params.mx;
  Object.assign(S.params, JSON.parse(FACTORY.params));
  if (GENRES[S.curGenre]) Object.assign(S.params, GENRES[S.curGenre].fx);
  const d = SP_BASS.defaults();
  for (const k of ['level','cutoff','reso','env','drive','wave','gate','detune','wob','wobRate','sub']) S.bass[k] = d[k];
  $('#fxFltType').value = 'lowpass'; if (S.flt) S.flt.type = 'lowpass';
  $('#djXfade').value = 0; $('#xfadeV').textContent = '0%';
  if (S.padBus) S.padBus.gain.value = 0.62;
  if (S.djGain) S.djGain.gain.value = 0.35;
  const dc = SP_CHORD.defaults();
  for (const k of SP_CHORD.TONE) S.chords[k] = dc[k];
  SP_CHORD_UI.knobs(); chordUpdate();
  bassUpdate(); refreshAll(); applyParams(); syncVisualControls(); SP_BASS_UI.render(); uiTransport();
}
loadState();

// First run only: seed pattern A so Play is audible. A saved state is never touched.
let hasSaved=false;
try{ hasSaved=!!localStorage.getItem(SAVE_KEY); }catch(e){}
if(!hasSaved){
  const beat={0:[0,8,10], 1:[4,12], 3:[0,2,4,6,8,10,12,14]};
  for(const pad in beat) beat[pad].forEach(i=>{S.patterns[0].steps[pad][i]=true;});
}
refreshAll();
requestAnimationFrame(frame);


/* ====== UPGRADE v2: REDO, A/B, ORIGINAL, SMART DICE, INDEXEDDB, DRAG&DROP, PWA ====== */
S.redoStack = [];
S.origPads = null;
S.abStore = Array.from({ length: 16 }, () => ({ mode: 'A', A: null, B: null }));
S.diceLocks = {};
S.ecoMode = false;
S.ecoUserSet = false;
S.phoneSpeaker = false;

function clonePadSnap(s) {
  if (!s) return null;
  const { data, buf, bufPP, bufRev, ...rest } = s;
  return JSON.parse(JSON.stringify(rest));
}
function snapshotFullState() {
  return JSON.stringify({
    bpm: S.bpm, swing: S.swing, params: S.params,
    patterns: S.patterns, padParams: S.slots.map(clonePadSnap), bass: S.bass, chords: S.chords
  });
}
function restoreFullState(raw) {
  const snap = JSON.parse(raw);
  if (snap.bpm) S.bpm = clamp(+snap.bpm, 40, 200);
  if (typeof snap.swing === 'number') S.swing = clamp(snap.swing, 0, 0.55);
  if (snap.params) { delete S.params.mx; Object.assign(S.params, snap.params); }
  if (snap.chords) { S.chords = SP_CHORD.normalize(snap.chords); S.chordNext = null; if (!S.chords.on) chordStop(); }
  if (snap.bass) { S.bass = SP_BASS.normalize(snap.bass); SP_BASS_UI.render(); bassUpdate(); }
  if (snap.chords) { SP_CHORD_UI.render(); SP_CHORD_UI.knobs(); chordUpdate(); }
  if (snap.patterns) S.patterns = snap.patterns;
  if (snap.padParams) snap.padParams.forEach((pp, i) => {
    if (pp && S.slots[i]) {
      Object.assign(S.slots[i], pp);
      S.slots[i].bufPP = null;
      updatePitchFromStFine(S.slots[i]);
      updateStartEndFromNorm(S.slots[i]);
    }
  });
  refreshAll(); applyParams(); syncActiveVoices(S.sel);
}

// Override pushUndo / popUndo to support full state & Redo
pushUndo = function() {
  try {
    S.undoStack.push(snapshotFullState());
    if (S.undoStack.length > 30) S.undoStack.shift();
    S.redoStack.length = 0;
  } catch(e){}
};
popUndo = function() {
  const raw = S.undoStack.pop();
  if (!raw) { toast('موردی برای برگشت نیست'); return; }
  try {
    S.redoStack.push(snapshotFullState());
    restoreFullState(raw);
    toast('برگشت انجام شد (Undo)');
  } catch(e){}
};
function popRedo() {
  const raw = S.redoStack.pop();
  if (!raw) { toast('موردی برای بازآوری نیست'); return; }
  try {
    S.undoStack.push(snapshotFullState());
    restoreFullState(raw);
    toast('بازآوری انجام شد (Redo)');
  } catch(e){}
}

function updateEcoUI() {
  const b = $('#v2EcoBtn');
  if (!b) return;
  b.classList.toggle('active', S.ecoMode);
  b.textContent = S.ecoMode ? 'حالت سبک: روشن' : 'حالت سبک: خاموش';
}
function updateRoleBadge() {
  const el = $('#diceRoleBadge'); if (!el || !window.SP_SMART_DICE) return;
  const role = window.SP_SMART_DICE.classifyPadRole(S.sel, S.slots[S.sel]);
  const info = window.SP_SMART_DICE.ROLE_RULES[role];
  el.textContent = 'نقش: ' + (info ? info.labelFa : role);
}

// IndexedDB persistence for user-loaded samples (Phase 4)
function openSampleDB() {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('No IDB'));
    const req = indexedDB.open('sp_chroma_samples_v1', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('pads');
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
}
async function saveUserSampleToIDB(padIdx, slot) {
  try {
    const db = await openSampleDB();
    const tx = db.transaction('pads', 'readwrite');
    tx.objectStore('pads').put({ name: slot.name, rate: slot.rate, data: slot.data.buffer.slice(0) }, padIdx);
  } catch(e){}
}
async function restoreUserSamplesFromIDB() {
  try {
    const db = await openSampleDB();
    const tx = db.transaction('pads', 'readonly');
    const st = tx.objectStore('pads');
    for (let i = 0; i < 16; i++) {
      const req = st.get(i);
      req.onsuccess = () => {
        const rec = req.result;
        if (rec && rec.data && S.slots[i]) {
          S.slots[i].user = true;
          S.slots[i].name = rec.name;
          S.slots[i].rate = rec.rate;
          S.slots[i].data = new Float32Array(rec.data);
          S.slots[i].buf = null; S.slots[i].bufPP = null;
          updateStartEndFromNorm(S.slots[i]);
          refreshPads(); if (i === S.sel) S.waveDirty = true;
        }
      };
    }
  } catch(e){}
}

async function loadFileOntoPad(padIdx, file) {
  if (!file) return;
  if (!S.on) await powerOn();
  try {
    const ab = await file.arrayBuffer();
    const buf = await S.ctx.decodeAudioData(ab);
    const ch = buf.getChannelData(0);
    const d = new Float32Array(ch.length); d.set(ch);
    pushUndo();
    S.slots[padIdx] = ensureSlotDefaults({
      name: file.name.replace(/\.[^.]+$/, '').slice(0, 10).toUpperCase(),
      data: d, rate: buf.sampleRate, start: 0, end: d.length,
      vol: 1, pitch: 1, cutoff: 18000, dec: 2.5, choke: 0, mute: false, buf: null, user: true
    });
    saveUserSampleToIDB(padIdx, S.slots[padIdx]);
    S.sel = padIdx;
    refreshAll();
    toast('سمپل بارگذاری شد روی پد ' + (padIdx + 1));
  } catch(e) {
    toast('فایل صوتی قابل خواندن نبود');
  }
}

function runSmartDiceForSection(section) {
  pushUndo();
  const s = ensureSlotDefaults(S.slots[S.sel]); if (!s) return;
  const intensity = ($('#diceIntensity') && $('#diceIntensity').value) || 'medium';
  const locks = S.diceLocks.locked ? { pitchSt:true, fineCt:true, fltType:true, cutoff:true } : {};
  const res = window.SP_SMART_DICE.applySmartDice(s, S.sel, { intensity, locks, section });
  s.bufPP = null;
  updateStartEndFromNorm(s);
  updatePitchFromStFine(s);
  refreshEdit(); syncActiveVoices(S.sel); saveState(); updateRoleBadge();
  trigger(S.sel, 0.92);
  toast(`🎲 تاس هوشمند (${res.roleLabel} · ${intensity})`);
}

function wireV2Upgrades() {
  // Capture pristine factory pad defaults
  S.origPads = FACTORY.pads.map(f => JSON.parse(f.state));
  updateRoleBadge();

  $('#v2UndoBtn')?.addEventListener('click', popUndo);
  $('#resetSoundBtn').addEventListener('click', () => {
    pushUndo(); stopAllVoices(); resetSound(); saveState();
    toast('صدا به حالت تمیز برگشت؛ الگوها دست نخوردند');
  });
  $('#v2RedoBtn')?.addEventListener('click', popRedo);
  window.addEventListener('keydown', e => {
    if (['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName||'')) return;
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY') { e.preventDefault(); popRedo(); }
  });

  function updateAbButtonUI() {
    const btn = $('#v2AbBtn');
    if (!btn) return;
    const st = S.abStore[S.sel] || (S.abStore[S.sel] = { mode: 'A', A: null, B: null });
    const isB = st.mode === 'B';
    btn.textContent = isB ? 'A / [B]' : '[A] / B';
    btn.classList.toggle('is-b', isB);
    btn.setAttribute('aria-pressed', isB ? 'true' : 'false');
    btn.title = `پد ${S.sel + 1} — نسخه فعال: ${st.mode} (مستقل برای هر پد و قابل برگشت)`;
  }
  window.updateAbButtonUI = updateAbButtonUI;

  function applyAbSnapPreservingName(slot, snap) {
    if (!snap) return;
    const { name, ...paramsOnly } = snap;
    Object.assign(slot, JSON.parse(JSON.stringify(paramsOnly)));
    slot.bufPP = null;
    updatePitchFromStFine(slot);
    updateStartEndFromNorm(slot);
  }

  $('#v2AbBtn')?.addEventListener('click', () => {
    const padIdx = S.sel;
    const s = ensureSlotDefaults(S.slots[padIdx]); if (!s) return;
    const st = S.abStore[padIdx] || (S.abStore[padIdx] = { mode: 'A', A: null, B: null });
    pushUndo();
    const { name: _n, ...snapNow } = clonePadSnap(s);
    if (st.mode === 'A') {
      st.A = snapNow;
      if (st.B) applyAbSnapPreservingName(s, st.B);
      st.mode = 'B';
      toast(`پد ${padIdx + 1}: نمایش نسخه B`);
    } else {
      st.B = snapNow;
      if (st.A) applyAbSnapPreservingName(s, st.A);
      st.mode = 'A';
      toast(`پد ${padIdx + 1}: نمایش نسخه A`);
    }
    updateAbButtonUI();
    refreshEdit();
    syncActiveVoices(padIdx);
    saveState();
    trigger(padIdx, 0.9);
  });

  $('#v2OrigBtn')?.addEventListener('click', () => {
    pushUndo();
    resetPad(S.sel);
    refreshEdit(); syncActiveVoices(S.sel); saveState(); trigger(S.sel, 0.9);
    toast('صدای اصلی پد ' + (S.sel + 1) + ' بازیابی شد');
  });

  $('#v2OwnSample')?.addEventListener('change', async e => {
    const f = e.target.files[0]; if (f) await loadFileOntoPad(S.sel, f);
    e.target.value = '';
  });

  $('#v2EcoBtn')?.addEventListener('click', () => {
    S.ecoUserSet = true;
    S.ecoMode = !S.ecoMode;
    updateEcoUI();
    applyParams();
    toast(S.ecoMode ? 'حالت سبک فعال شد (۳۰ فریم، حداکثر ۱۰ صدا)' : 'حالت کامل فعال شد');
  });

  $('#v2SpkBtn')?.addEventListener('click', () => {
    S.phoneSpeaker = !S.phoneSpeaker;
    $('#v2SpkBtn').classList.toggle('active', S.phoneSpeaker);
    applyParams();
    toast(S.phoneSpeaker ? 'حالت بلندگوی گوشی روشن شد (HPF 88Hz)' : 'حالت هدفون / خطی روشن شد');
  });

  $('#diceLockBtn')?.addEventListener('click', () => {
    S.diceLocks.locked = !S.diceLocks.locked;
    $('#diceLockBtn').classList.toggle('active', S.diceLocks.locked);
    $('#diceLockBtn').textContent = S.diceLocks.locked ? '🔒 پیچ/فیلتر قفل' : '🔓 قفل پیچ/فیلتر';
  });

  // Replace raw randomizers with role-aware Smart Dice!
  [['#rndSampleBtn','sample'],['#rndSynthBtn','synth'],['#rndFltBtn','filter'],['#rndModBtn','mod']].forEach(([sel, sec]) => {
    const oldBtn = $(sel);
    if (!oldBtn) return;
    const newBtn = oldBtn.cloneNode(true);
    oldBtn.parentNode.replaceChild(newBtn, oldBtn);
    newBtn.addEventListener('click', () => runSmartDiceForSection(sec));
  });

  // Drag & Drop audio files onto any of the 16 pads
  padEls.forEach((el, idx) => {
    el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('drag-over'); });
    el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
    el.addEventListener('drop', async e => {
      e.preventDefault();
      el.classList.remove('drag-over');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) await loadFileOntoPad(idx, f);
    });
  });

  // Update role badge, A/B label, and sequencer pad name whenever pad changes
  const origRefreshEdit = refreshEdit;
  refreshEdit = function() {
    origRefreshEdit();
    updateRoleBadge();
    if (typeof updateAbButtonUI === 'function') updateAbButtonUI();
    const spn = $('#seqPadName');
    if (spn && S.slots[S.sel]) spn.textContent = S.slots[S.sel].name || ('PAD ' + (S.sel + 1));
  };
  if (typeof updateAbButtonUI === 'function') updateAbButtonUI();

  // Genre dropdown sync in top bar
  const gs = $('#genreSelect');
  if (gs) {
    gs.value = S.curGenre || 'burial';
    gs.addEventListener('change', e => loadGenre(e.target.value));
  }

  // Mobile Drum Grid toggle inside بساز view
  $('#mobGridToggle')?.addEventListener('click', () => {
    const shown = document.body.classList.toggle('show-mob-grid');
    $('#mobGridToggle').classList.toggle('active', shown);
    $('#mobGridToggle').textContent = shown ? 'بستن گرید' : 'گرید کامل';
  });

  // Lane hint labels
  const LANE_HINTS = {
    trig: 'TRIG: کلیک = روشن / خاموش',
    vel: 'VEL: کلیک = تنظیم شدت ضربه',
    prob: 'PROB: کلیک = احتمال پخش ضربه',
    rat: 'RATCHET: کلیک = تکرار ۱ تا ۴ بار در گام'
  };
  document.querySelectorAll('.lane-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const h = $('#laneHint');
      if (h && LANE_HINTS[btn.dataset.lane]) h.textContent = LANE_HINTS[btn.dataset.lane];
    });
  });

  window.__spGetMacro = kind => SP_FX.macros(S.params)[kind];
  window.__spSetMacro = (kind, amount) => {
    S.params.mx = Object.assign(SP_FX.macros(S.params), {[kind]: clamp(amount, 0, 1)});
    applyParams();
    if (kind === 'short') Object.keys(S.activeVoices).forEach(pad => syncActiveVoices(+pad));
  };

  // Main Smart Dice button in Sound Panel
  $('#diceRollAllBtn')?.addEventListener('click', () => runSmartDiceForSection('all'));

  // Drop zone for سمپل خودت
  const dz = $('#ownSampleDrop');
  if (dz) {
    dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('drag-over'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('drag-over'));
    dz.addEventListener('drop', async e => {
      e.preventDefault(); dz.classList.remove('drag-over');
      const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) await loadFileOntoPad(S.sel, f);
    });
  }

  // Unified Menu modal open/close & tab switching
  const menuModal = $('#appMenu');
  function openMenu(tab) {
    if (!menuModal) return;
    menuModal.style.display = 'flex';
    if (tab) {
      menuModal.querySelectorAll('.mtab').forEach(b => b.classList.toggle('active', b.dataset.mtab === tab));
      menuModal.querySelectorAll('.menu-pane').forEach(p => p.classList.toggle('active', p.dataset.mtab === tab));
    }
  }
  function closeMenu() { if (menuModal) menuModal.style.display = 'none'; }
  $('#menuBtn')?.addEventListener('click', () => openMenu());
  $('#menuCloseBtn')?.addEventListener('click', closeMenu);
  menuModal?.addEventListener('click', e => { if (e.target === menuModal) closeMenu(); });
  menuModal?.querySelectorAll('.mtab').forEach(btn => {
    btn.addEventListener('click', () => openMenu(btn.dataset.mtab));
  });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menuModal && menuModal.style.display !== 'none') closeMenu();
  });

  // Right-click (desktop) & Long-press (mobile) on pads opens Sound Panel for that pad
  const soundPanel = $('#soundPanel');
  function openSoundForPad(idx) {
    S.sel = idx;
    refreshPads(); refreshSteps(); refreshEdit();
    if (window.innerWidth <= 900) {
      document.body.setAttribute('data-mobview', 'sound');
      document.querySelectorAll('#mobNav button').forEach(b => b.classList.toggle('active', b.dataset.mob === 'sound'));
      S.waveDirty = true;
    } else if (soundPanel) {
      soundPanel.classList.remove('pulse');
      void soundPanel.offsetWidth;
      soundPanel.classList.add('pulse');
      setTimeout(() => soundPanel.classList.remove('pulse'), 550);
    }
  }
  padEls.forEach((el, idx) => {
    el.addEventListener('contextmenu', e => {
      e.preventDefault();
      openSoundForPad(idx);
    });
    let lpTimer = null;
    el.addEventListener('touchstart', () => {
      lpTimer = setTimeout(() => { lpTimer = null; openSoundForPad(idx); }, 450);
    }, { passive: true });
    ['touchend', 'touchcancel', 'touchmove'].forEach(ev => {
      el.addEventListener(ev, () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } }, { passive: true });
    });
  });

  // Close mobile bottom sheet via X or backdrop
  function closeMobSheet() {
    document.body.setAttribute('data-mobview', 'play');
    document.querySelectorAll('#mobNav button').forEach(b => b.classList.toggle('active', b.dataset.mob === 'play'));
  }
  $('#spCloseBtn')?.addEventListener('click', closeMobSheet);
  $('#sheetBackdrop')?.addEventListener('click', closeMobSheet);

  // Mobile 3-mode nav (بزن / بساز / صدا)
  document.body.setAttribute('data-mobview', 'play');
  document.querySelectorAll('#mobNav button').forEach(btn => {
    btn.addEventListener('click', () => {
      const m = btn.dataset.mob;
      document.body.setAttribute('data-mobview', m);
      document.querySelectorAll('#mobNav button').forEach(b => b.classList.toggle('active', b === btn));
      if (m === 'sound') S.waveDirty = true;
    });
  });

  // 3-step onboarding modal
  const ONB_KEY = 'sp_chroma_v2_onboard_done';
  if (!localStorage.getItem(ONB_KEY)) {
    const om = $('#onboardModal'); if (om) om.style.display = 'flex';
  }
  $('#v2HelpBtn')?.addEventListener('click', () => { const om = $('#onboardModal'); if (om) om.style.display = 'flex'; });
  $('#onboardCloseBtn')?.addEventListener('click', () => {
    localStorage.setItem(ONB_KEY, '1');
    const om = $('#onboardModal'); if (om) om.style.display = 'none';
  });

  // Register Service Worker (network-first PWA)
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').then(reg => {
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) {
            const bn = $('#updateBanner'); if (bn) bn.style.display = 'flex';
            $('#updateReloadBtn')?.addEventListener('click', () => { nw.postMessage({type:'SKIP_WAITING'}); location.reload(); });
          }
        });
      });
    }).catch(() => {});
  }
}
wireV2Upgrades();
