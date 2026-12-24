#!/usr/bin/env python3
"""Every sound control must do something, and every preset must be repeatable."""
import asyncio, functools, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

JS = r"""async () => {
  const fail = [];
  const check = (ok, name) => { if (!ok) fail.push(name); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const state = () => JSON.stringify([S.params, S.slots.map(s => { const {data, buf, bufPP, bufRev, pitch, start, end, ...r} = s; return Object.entries(r).sort(); }),
    ['level','cutoff','reso','env','drive','wave','gate','detune'].map(k => S.bass[k])]);
  const change = (sel, value) => { const e = document.querySelector(sel); e.value = value; e.dispatchEvent(new Event('change', {bubbles:true})); };
  const render = async () => (await window.renderCurrentLoopOffline({bars:1})).rendered.getChannelData(0).slice();
  const differs = (a, b) => { let d = 0, n = 0; for (let i = 0; i < a.length; i++) { d += (a[i]-b[i])**2; n += a[i]**2; } return Math.sqrt(d / n); };

  S.bass.on = false;
  const clean = state();
  // Each option of each segmented control is a value the engine knows, and is highlighted.
  const known = {pModeSeg:['oneshot','grain','loop','pingpong'], pFltTypeSeg:['lp12','lp24','hp','bp'],
    pOscWaveSeg:['sine','triangle','sawtooth','square'], pLfoWaveSeg:['sine','triangle','sawtooth','square']};
  const key = {pModeSeg:'mode', pFltTypeSeg:'fltType', pOscWaveSeg:'oscWave', pLfoWaveSeg:'lfoWave'};
  for (const id in known) for (const b of document.querySelectorAll(`#${id} button`)) {
    b.click();
    const lit = [...document.querySelectorAll(`#${id} button.on`)];
    check(known[id].includes(b.dataset.v) && S.slots[S.sel][key[id]] === b.dataset.v && lit.length === 1 && lit[0] === b, `${id} ${b.dataset.v}`);
  }
  for (const [id, values] of [['pLfoTarget',['cutoff','pitch','level','pan']], ['pModTarget',['cutoff','pitch']], ['pLfoRate',['1/1','1/2','1/4','1/8','1/16','1/4T','1/8T']]]) {
    const options = [...document.getElementById(id).options].map(o => o.value);
    check(options.length === values.length && values.every(v => options.includes(v)), `${id} options ${options}`);
  }
  // Filter types must actually sound different.
  resetSound(); S.patterns[S.pat].steps.forEach(r => r.fill(false)); [0,4,8,12].forEach(i => S.patterns[S.pat].steps[1][i] = true);
  S.sel = 1; refreshEdit(); S.slots[1].cutoff = 1500;
  const lp = await render();
  S.slots[1].fltType = 'hp'; check(differs(lp, await render()) > 0.2, 'HPF changes the sound');
  // Every pad preset works and gives the same pad whatever state it starts from.
  const presets = [...document.querySelectorAll('#padPresetSel option')].map(o => o.value).filter(Boolean);
  const pad = () => { const {data, buf, bufPP, bufRev, ...r} = S.slots[S.sel]; return JSON.stringify(Object.entries(r).sort()); };
  for (const p of presets) {
    resetSound(); change('#padPresetSel', p); const first = pad();
    Object.assign(S.slots[S.sel], {cutoff:200, drive:1, bitcrush:1, pitchSt:11, lfoAmt:1});
    change('#padPresetSel', p); check(pad() === first, `pad preset ${p} repeatable`);
    resetSound(); const factory = pad(); change('#padPresetSel', p);
    check(p === 'factory' ? pad() === factory : pad() !== factory, `pad preset ${p} applies`);
  }
  // A style preset gives the same sound after anything was done to the app.
  const messUp = () => {
    S.slots.forEach(s => Object.assign(s, {drive:1, bitcrush:0.9, cutoff:300, pitchSt:7}));
    S.slots[0].data.reverse();
    Object.assign(S.params, {cutoff:300, drive:0.65, reverb:1, mx:{gritty:1}});
    S.bass.cutoff = 1; S.bass.drive = 1;
    change('#fxFltType', 'highpass');
  };
  const sample = () => Array.from(S.slots[0].data.slice(0, 200)).join();
  const bursts = () => { stopSeq(); };
  for (const g of Object.keys(GENRES)) {
    await loadGenre(g); bursts(); const first = state(), wave = sample();
    messUp(); await loadGenre(g); bursts();
    check(state() === first && sample() === wave, `style ${g} repeatable`);
  }
  // The clean-sound button keeps patterns, and undo brings the edits back.
  await loadGenre('disco'); stopSeq(); const good = state(), steps = JSON.stringify(S.patterns);
  messUp(); const messy = state();
  document.getElementById('resetSoundBtn').click();
  check(state() === good && JSON.stringify(S.patterns) === steps, 'clean-sound button restores the style');
  popUndo(); check(state() === messy, 'undo after clean-sound');
  document.getElementById('resetSoundBtn').click();
  // A loaded sample survives the reset.
  S.slots[5] = ensureSlotDefaults({name:'MINE', data:new Float32Array(4000).fill(0.1), rate:44100, start:0, end:4000, vol:1, pitch:1, cutoff:500, choke:0, mute:false, buf:null, user:true});
  resetSound(); check(S.slots[5].name === 'MINE' && S.slots[5].data.length === 4000 && S.slots[5].cutoff === 18000, 'user sample kept');
  // Old saves with the unusable names load as working values.
  const old = {data:new Float32Array(100), fltType:'highpass', lfoTarget:'vol', modTarget:'cut', mode:'pp'};
  ensureSlotDefaults(old);
  check(old.fltType === 'hp' && old.lfoTarget === 'level' && old.modTarget === 'cutoff' && old.mode === 'pingpong', 'old names migrate');
  return fail;
}"""

# Random clicking of every visible control, then the clean-sound button.
STRESS = r"""async () => {
  const skip = ['expWavBtn','expJsonBtn','expAtomBtn','midiBtn','micBtn','updateReloadBtn','powerBtn'];
  let n = 0;
  const rnd = (() => { let s = 7; return () => (s = s * 16807 % 2147483647) / 2147483647; })();
  for (let i = 0; i < 700; i++) {
    const all = [...document.querySelectorAll('button, select, input[type=range]')].filter(e => !skip.includes(e.id) && e.offsetParent);
    const e = all[Math.floor(rnd() * all.length)];
    if (e.tagName === 'SELECT') { e.selectedIndex = Math.floor(rnd() * e.options.length); e.dispatchEvent(new Event('change', {bubbles:true})); }
    else if (e.type === 'range') { e.value = +e.min + rnd() * (e.max - e.min); e.dispatchEvent(new Event('input', {bubbles:true})); e.dispatchEvent(new Event('change', {bubbles:true})); }
    else if (e.classList.contains('pad')) e.dispatchEvent(new PointerEvent('pointerdown', {bubbles:true}));
    else e.click();
    n++;
    if (i % 20 === 0) await new Promise(r => setTimeout(r, 30));
  }
  document.getElementById('resetSoundBtn').click();
  stopSeq();
  await new Promise(r => setTimeout(r, 400));
  const probe = S.ctx.createAnalyser(); probe.fftSize = 2048; S.master.connect(probe);
  await new Promise(r => setTimeout(r, 2500));
  const d = new Float32Array(2048);
  const peak = () => { probe.getFloatTimeDomainData(d); return Math.max(...d.map(Math.abs)); };
  // Delay and reverb tails ring for a while; what matters is that they die away.
  const early = peak();
  await new Promise(r => setTimeout(r, 4000));
  const tail = peak();
  trigger(0, 1); await new Promise(r => setTimeout(r, 80));
  probe.getFloatTimeDomainData(d);
  return {clicks:n, early, tail, hit:Math.max(...d.map(Math.abs)), ctx:S.ctx.state};
}"""

async def run():
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    bad = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        for width, height in ((1366, 768), (390, 844)):
            page = await browser.new_page(viewport={"width": width, "height": height})
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.on("dialog", lambda d: asyncio.ensure_future(d.dismiss()))
            page.on("filechooser", lambda f: None)
            await page.goto(f"http://127.0.0.1:{server.server_port}/index.html", wait_until="networkidle")
            await page.click("#onboardCloseBtn")
            await page.click("#playBtn"); await page.click("#stopBtn")
            fails = await page.evaluate(JS)
            stress = await page.evaluate(STRESS)
            print(f"{width}x{height}: control failures={fails} stress={stress} errors={errors[:3]}")
            if fails or errors or stress["tail"] > 0.05 or stress["hit"] < 0.02:
                bad.append(width)
            await page.close()
        await browser.close()
    server.shutdown()
    return 1 if bad else 0

if __name__ == "__main__":
    sys.exit(asyncio.run(run()))
