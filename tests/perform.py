#!/usr/bin/env python3
"""Lock, scenes, bar-quantized changes, hold FX (bass included), MIDI learn, recording, tap tempo."""
import asyncio, functools, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

FAKE_MIDI = """
  window.__port = {onmidimessage: null};
  navigator.requestMIDIAccess = async () => ({inputs: new Map([['k', window.__port]]), onstatechange: null});
"""

async def run():
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/index.html"
    bad = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        for width, height in ((1366, 768), (390, 844)):
            fails, errors = [], []
            def check(ok, name):
                if not ok: fails.append(name)
            page = await browser.new_page(viewport={"width": width, "height": height}, accept_downloads=True)
            page.on("pageerror", lambda e: errors.append(str(e)))
            await page.add_init_script(FAKE_MIDI)
            await page.goto(url, wait_until="networkidle")
            await page.click("#onboardCloseBtn")
            js = page.evaluate

            # Scenes: save two, recall on the bar while playing, immediately while stopped, survive reload.
            await page.click("#sceneSaveBtn"); await page.click("#scene1")
            await js("S.bpm = 150; S.bass.pat = 3; S.slots[0].pitchSt = 5; S.patterns[0].steps[2][1] = true; S.params.mx = {gritty: 1}")
            await page.click("#sceneSaveBtn"); await page.click("#scene2")
            await page.click("#playBtn"); await page.wait_for_timeout(400)
            await page.click("#scene1")
            check(await js("S.sceneNext.index === 0 && S.bpm === 150"), "scene waits for the bar")
            await page.wait_for_timeout(2500)
            check(await js("S.sceneNext == null && S.bpm !== 150 && S.bass.pat === 0 && S.slots[0].pitchSt === 0 && !S.patterns[0].steps[2][1] && !S.params.mx"), "scene 1 recalled")
            await page.click("#stopBtn"); await page.click("#scene2")
            check(await js("S.bpm === 150 && S.slots[0].pitchSt === 5 && S.params.mx.gritty === 1 && +document.querySelector('#tempoFader').value === 150"), "scene 2 recalled when stopped")

            # Drum pattern A-D switches on the bar.
            if width <= 900: await page.click('#mobNav [data-mob="build"]')
            await page.click("#playBtn"); await page.click('#patChips [data-p="1"]')
            check(await js("S.pat === 0 && S.patNext === 1"), "pattern waits for the bar")
            await page.wait_for_timeout(2300)
            check(await js("S.pat === 1 && S.patNext == null"), "pattern switched")
            await page.click("#stopBtn"); await page.click('#patChips [data-p="0"]')

            # Lock: editing is inert, performing still works.
            await page.click("#lockBtn")
            before = await js("JSON.stringify([S.patterns, S.bpm, S.slots[0].pitchSt, S.bass.patterns])")
            await js("document.querySelector('#steps .step').focus()")
            for sel in ("#steps .step", "#genreSelect", "#tapBtn", "#sceneSaveBtn"):
                box = await page.locator(sel).first.bounding_box()
                if box: await page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            await page.keyboard.press("Control+z")
            check(await js("JSON.stringify([S.patterns, S.bpm, S.slots[0].pitchSt, S.bass.patterns])") == before, "lock blocks edits")
            check(await js("!document.querySelector('#playBtn').closest('[inert]') && !document.querySelector('#scene1').closest('[inert]') && !document.querySelector('#resetSoundBtn').closest('[inert]')"), "performance controls stay live")
            await page.click("#scene1")
            check(await js("S.bpm !== 150"), "scenes work while locked")
            await page.click("#lockBtn")

            # Hold effects change the live output, bass included, and fully return.
            await js("""async () => { S.patterns[S.pat].steps.forEach(r => r.fill(false)); S.bass.on = true;
                window.__probe = S.ctx.createAnalyser(); __probe.fftSize = 4096; __probe.smoothingTimeConstant = 0.2; S.master.connect(__probe); startSeq(); }""")
            level = """async (lo, hi) => { let sum = 0; const d = new Float32Array(__probe.frequencyBinCount), hz = S.ctx.sampleRate / __probe.fftSize;
                for (let n = 0; n < 20; n++) { await new Promise(r => setTimeout(r, 100)); __probe.getFloatFrequencyData(d);
                  for (let i = Math.floor(lo / hz); i < hi / hz; i++) sum += Math.pow(10, d[i] / 10); } return sum; }"""
            band = lambda lo, hi: js(f"({level})({lo}, {hi})")
            await page.wait_for_timeout(800)
            high0, low0 = await band(350, 4000), await band(30, 90)
            await js("document.querySelector('#hold-lpf').dispatchEvent(new PointerEvent('pointerdown', {bubbles:true, pointerId:1}))")
            await page.wait_for_timeout(900); high1 = await band(350, 4000)
            await js("document.querySelector('#hold-lpf').dispatchEvent(new PointerEvent('pointerup', {bubbles:true, pointerId:1}))")
            await page.keyboard.down("9"); await page.wait_for_timeout(1200); low1 = await band(30, 90); await page.keyboard.up("9")
            await page.wait_for_timeout(500)
            check(high1 < high0 * 0.5, f"LPF acts on bass {high1 / high0:.2f}")
            check(low1 < low0 * 0.25, f"HPF acts on bass {low1 / low0:.3f}")
            check(await js("S.perfLp.frequency.value > 19000 && S.perfHp.frequency.value < 20"), "hold effects return")
            await page.keyboard.down("0"); await page.wait_for_timeout(100)
            check(await js("S.echoSend.gain.value > 0.5"), "echo on"); await page.keyboard.up("0")
            await page.wait_for_timeout(200); check(await js("S.echoSend.gain.value < 0.05"), "echo off")

            # Global knobs reach the bass tone too.
            tones = await js("""(() => { const t = []; for (const k of ['bright']) { window.__spSetMacro(k, 1); t.push(SP_FX.bassTone(S.params)); window.__spSetMacro(k, 0); }
                const c = S.params.cutoff; S.params.cutoff = 600; t.push(SP_FX.bassTone(S.params)); S.params.cutoff = c; return t; })()""")
            check(tones[0] > 2 and tones[1] < 0.5, f"bass tone {tones}")

            # Recording produces a real file.
            if width <= 900: await page.click("#moreBtn")
            async with page.expect_download() as info:
                await page.click("#fileRecBtn"); await page.wait_for_timeout(1800); await page.click("#fileRecBtn")
            download = await info.value
            size = Path(await download.path()).stat().st_size
            check(size > 5000 and download.suggested_filename.startswith("sp-chroma-live."), f"recording {size}")
            await page.click("#stopBtn")

            # MIDI learn: map a CC to a macro knob and a note to a hold effect.
            if width <= 900: await page.click('#mobNav [data-mob="fx"]')
            await page.click("#midiLearnBtn"); await page.wait_for_timeout(200)
            await page.locator("#macroBright").scroll_into_view_if_needed()
            box = await page.locator("#macroBright").bounding_box()
            await page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
            await js("__port.onmidimessage({data: [0xb0, 21, 64]})")
            await page.click("#hold-echo")
            await js("__port.onmidimessage({data: [0x90, 40, 100]})")
            await page.click("#midiLearnBtn")
            await js("__port.onmidimessage({data: [0xb0, 21, 127]})")
            check(await js("window.__spGetMacro('bright') === 1"), "CC drives the knob")
            await js("__port.onmidimessage({data: [0x90, 40, 100]})"); await page.wait_for_timeout(80)
            on = await js("document.querySelector('#hold-echo').classList.contains('held')")
            await js("__port.onmidimessage({data: [0x80, 40, 0]})"); await page.wait_for_timeout(80)
            check(on and not await js("document.querySelector('#hold-echo').classList.contains('held')"), "note holds the effect")

            # Tap tempo: four taps 500 ms apart are 120 BPM.
            check(await js("(() => { [10000, 10500, 11000, 11500].forEach(t => SP_PERF.tap(t)); return S.bpm === 120; })()"), "tap tempo")

            # Ready-made bass, kits, scenes and sets.
            choose = lambda sel, v: page.select_option(sel, v)
            info2 = await js("""async () => {
                const out = {silent:[], unstable:[]};
                const render = async () => (await renderCurrentLoopOffline({bars:1})).rendered.getChannelData(0);
                const rms = d => Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);
                const pick = (sel, v) => { const e = document.querySelector(sel); e.value = v; e.dispatchEvent(new Event('change')); };
                const sound = () => JSON.stringify([S.bpm, S.swing, S.params, S.patterns, S.slots.map(clonePadSnap), S.bass]);
                for (const k in SP_PRESETS.SCENES) {
                    pick('#presetScene', 'scene:' + k); const first = sound();
                    if (rms(await render()) < 0.01) out.silent.push(k);
                    S.slots[0].drive = 1; S.bass.cutoff = 1; S.params.cutoff = 300;
                    pick('#presetScene', 'scene:' + k); if (sound() !== first) out.unstable.push(k);
                }
                S.patterns[S.pat].steps.forEach(r => r.fill(false));
                for (const k in SP_PRESETS.BASS) { pick('#presetBass', 'bass:' + k); if (rms(await render()) < 0.01) out.silent.push('bass ' + k); }
                for (const k in SP_PRESETS.KITS) { pick('#presetKit', 'kit:' + k); const a = sound(); S.slots[3].cutoff = 200; pick('#presetKit', 'kit:' + k); if (sound() !== a) out.unstable.push('kit ' + k); }
                return out; }""")
            check(not info2["silent"] and not info2["unstable"], f"presets {info2}")
            await page.click("#playBtn"); await page.wait_for_timeout(400); await choose("#presetBass", "bass:acid")
            check(await js("S.bassPresetNext === 'acid'"), "bass preset waits for the bar")
            await page.wait_for_timeout(3600)
            check(await js("!S.bassPresetNext && S.bass.reso > 0.8"), "bass preset applied")
            await choose("#presetScene", "scene:trap"); await page.wait_for_function("!S.sceneNext && S.bpm === 140", timeout=8000)
            check(await js("S.bpm === 140 && !S.sceneNext"), "ready scene on the bar")
            await page.click("#stopBtn")
            page.once("dialog", lambda d: asyncio.ensure_future(d.dismiss()))
            await choose("#presetScene", "set:techno"); await page.wait_for_timeout(200)
            await page.click("#scene1")
            check(await js("S.bpm !== 130"), "declined set keeps saved scenes")
            page.once("dialog", lambda d: asyncio.ensure_future(d.accept()))
            await choose("#presetScene", "set:techno"); await page.wait_for_timeout(200)
            await page.click("#scene4")
            check(await js("S.bpm === 130 && S.bass.on && S.bass.reso > 0.8"), "set fills four scenes")
            await page.click("#scene1")
            check(await js("!S.bass.on && !S.patterns[0].steps[1].some(Boolean)"), "intro scene")
            await page.click("#scene2"); await page.click("#scene1"); await page.click("#scene2")

            await page.reload(wait_until="networkidle")
            check(await js("document.querySelectorAll('.scene-btn.filled').length === 4"), "scenes survive reload")
            await page.screenshot(path=f"/home/claude/t/perf-{width}.png")
            print(f"{width}x{height}: failures={fails} errors={errors[:3]}")
            if fails or errors: bad.append(width)
            await page.close()
        await browser.close()
    server.shutdown()
    return 1 if bad else 0

if __name__ == "__main__":
    sys.exit(asyncio.run(run()))
