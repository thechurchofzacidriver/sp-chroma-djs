#!/usr/bin/env python3
"""Chord pad: notes stay in the scale, bar timing, live controls, scenes, undo, reload, WAV export."""
import asyncio, functools, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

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
            page = await browser.new_page(viewport={"width": width, "height": height})
            page.on("pageerror", lambda e: errors.append(str(e)))
            await page.goto(url, wait_until="networkidle")
            await page.click("#onboardCloseBtn")
            js = page.evaluate
            wait = page.wait_for_timeout
            # Peak level of the pad envelope and of the live output.
            amp = lambda: js("S.chordVoice.amp.gain.value")

            check(await js("""() => { for (const scale in SP_BASS.SCALES) for (let root = 0; root < 12; root++)
                for (let d = 0; d < 7; d++) for (const sev of [false, true]) {
                  const notes = SP_CHORD.voicing({root, scale}, d, sev);
                  if (notes.length !== 4 || notes.some(m => !SP_BASS.SCALES[scale].includes((m - root + 120) % 12) || m < 40 || m > 64)) return false; }
                return true; }"""), "every chord stays in the scale and register")
            check(await js("['Am','F','C','G'].join() === [0,5,2,6].map(d => SP_CHORD.name({root:9, scale:'minor'}, d, false)).join()"), "chord names")
            check(await js("!S.chords.on"), "off by default")

            if width <= 900: await page.click('#mobNav [data-mob="build"]')
            await page.click(".chord-tab")
            check(await page.locator(".chord-grid").is_visible() and not await page.locator(".bass-grid").is_visible(), "tab shows the chord view")
            await page.click(".bass-views .bass-tab:not(.chord-tab)")
            check(await page.locator(".bass-grid").is_visible() and not await page.locator(".chord-grid").is_visible(), "bass tab still works")
            await page.click(".chord-tab")

            await js("S.bpm = 150; applyParams(); S.patterns[S.pat].steps.forEach(r => r.fill(false)); S.bass.on = false")
            await page.click("#playBtn"); await wait(500)
            check(await amp() < 0.001, "silent while off")
            await page.click("#chordPowerBtn"); await wait(100)
            check(await amp() < 0.001, "switching on waits for the bar")
            await wait(2100)
            check(await amp() > 0.2, "sounds from the next bar")
            seen = set()
            for _ in range(14):
                seen.add(await js("document.querySelector('.chord-cell.play')?.dataset.slot")); await wait(500)
            check(seen >= {"0", "1", "2", "3"}, f"progression advances {seen}")
            await page.click("#chordChip2")
            check(await js("S.chords.pat === 0 && S.chordNext === 1"), "progression change is queued")
            await wait(1900)
            check(await js("S.chords.pat === 1 && S.chordNext === null"), "progression changed on the bar")
            await page.click("#breakBtn"); await wait(2100)
            check(await js("S.brk") and await amp() > 0.05, "pad plays through a break")
            await page.click("#chordPowerBtn"); await wait(400)
            check(await amp() < 0.01, "switching off fades at once")
            await page.keyboard.press("Digit6"); await wait(2000)
            check(await js("S.chords.on") and await amp() > 0.05, "key 6 toggles")
            await page.click("#stopBtn"); await wait(600)
            check(await amp() < 0.001, "stop silences the pad")

            # Lock: on/off and progressions stay live, editing does not.
            await page.click("#lockBtn")
            check(await js("!document.querySelector('#chordPowerBtn').closest('[inert]') && !document.querySelector('#chordChip1').closest('[inert]') && !!document.querySelector('.chord-cell').closest('[inert]') && !!document.querySelector('.chord-knobs').closest('[inert]')"), "lock")
            await page.click("#lockBtn")

            # Editing, undo and reload.
            await page.click('.chord-cell[data-slot="1"][data-degree="4"]')
            check(await js("S.chords.progs[1][1] === 4"), "edit a slot")
            await page.click("#v2UndoBtn")
            check(await js("S.chords.progs[1][1] === 3"), "undo")
            await page.click("#v2RedoBtn")
            check(await js("S.chords.progs[1][1] === 4"), "redo")
            await wait(600); await page.reload(wait_until="networkidle")
            check(await js("S.chords.on && S.chords.pat === 1 && S.chords.progs[1][1] === 4"), "survives reload")

            # Scenes store the pad; presets switch it off and keep the progressions.
            await page.click("#sceneSaveBtn"); await page.click("#scene1")
            await js("document.querySelector('#presetScene').value = 'scene:deep'; document.querySelector('#presetScene').dispatchEvent(new Event('change'))")
            check(await js("!S.chords.on && S.chords.progs[1][1] === 4"), "preset scene")
            await page.click("#scene1")
            check(await js("S.chords.on && S.chords.pat === 1"), "saved scene restores the pad")

            # Clean sound resets the tone only.
            await js("S.chords.cutoff = 0.9")
            await page.click("#resetSoundBtn")
            check(await js("S.chords.cutoff === 0.5 && S.chords.progs[1][1] === 4"), "clean sound")

            # WAV: the pad alone is audible and one export covers the progression.
            out = await js("""async () => {
                S.patterns[S.pat].steps.forEach(r => r.fill(false)); S.bass.on = false;
                const rms = d => Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);
                const on = await renderCurrentLoopOffline();
                S.chords.on = false; const off = await renderCurrentLoopOffline({bars: 1});
                S.chords.on = true;
                const bar = stepDurOf(S.bpm) * 16, sr = on.rendered.sampleRate, d = on.rendered.getChannelData(0);
                return {seconds: on.rendered.duration, expect: 4 * bar + 1, off: rms(off.rendered.getChannelData(0)),
                  bars: [0,1,2,3].map(i => rms(d.slice(i * bar * sr, (i + 1) * bar * sr))), peak: on.stats.maxPeak}; }""")
            check(abs(out["seconds"] - out["expect"]) < 0.1 and out["off"] < 0.001 and min(out["bars"]) > 0.02 and out["peak"] <= 0.9, f"wav {out}")

            if width <= 900: await page.click('#mobNav [data-mob="build"]')
            await page.click(".chord-tab")
            check(await js("document.documentElement.scrollWidth <= innerWidth"), "no sideways scroll")
            await page.screenshot(path=f"/tmp/chords-{width}.png")
            print(f"{width}x{height}: failures={fails} errors={errors[:3]} wav={ {k: out[k] for k in ('bars','peak')} }")
            bad += fails + errors
            await page.close()
        await browser.close()
    server.shutdown()
    return 1 if bad else 0

sys.exit(asyncio.run(run()))
