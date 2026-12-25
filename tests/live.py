#!/usr/bin/env python3
"""Live view: opens, stays in step with the main view, switches on the bar, beat lock, wobble and sub."""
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
    total = []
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

            await page.click("#liveBtn")
            check(await page.locator("#liveView").is_visible(), "opens")
            await js("S.bpm = 90; applyParams()")
            await page.click("#live-playBtn"); await wait(500)
            check(await js("S.playing"), "play")
            await page.click("#live-bassChip3")
            check(await js("S.bass.pat === 0 && S.bassNext === 2"), "bass pad waits for the bar")
            await wait(200)
            check(await js("document.querySelector('#live-bassChip3').classList.contains('queued')"), "queued is visible")
            await wait(2900)
            check(await js("S.bass.pat === 2 && document.querySelector('#live-bassChip3').classList.contains('active')"), "switched")
            await page.click("#liveBassMute")
            check(await js("!S.bass.on"), "bass mute")
            await page.click("#liveBassMute")
            await page.click("#live-lockBtn"); await page.click("#liveBassMute")
            check(await js("!S.bass.on"), "bass mute while locked")
            await page.click("#liveBassMute"); await page.click("#live-lockBtn")
            await page.click("#liveMute1"); await wait(2900)
            check(await js("S.slots[1].mute"), "track mute")
            await page.click("#liveMute1")
            await page.locator("#live-hold-lpf").scroll_into_view_if_needed()
            box = await page.locator("#live-hold-lpf").bounding_box()
            await page.mouse.move(box["x"] + 10, box["y"] + 10); await page.mouse.down(); await wait(900)
            check(await js("S.perfLp.frequency.value < 2000"), "hold filter")
            await page.mouse.up(); await wait(400)
            check(await js("S.perfLp.frequency.value > 15000"), "release filter")

            # Knobs act on the sound at once.
            await js("window.__spKnobs['live-wob'].set(.8); window.__spKnobs['live-sub'].set(1); window.__spKnobs['live-pump'].set(.5)")
            await wait(200)
            check(await js("S.bass.wob === .8 && S.bass.sub === 1 && SP_FX.macros(S.params).pump === .5"), "knobs")
            await page.click("#liveRate3")
            check(await js("S.bass.wobRate === 3"), "wobble rate")

            # Beat lock keeps drums and tempo through a preset scene and a genre change.
            await page.click("#beatLockBtn")
            beat = lambda: js("JSON.stringify([S.bpm, S.patterns, S.curGenre])")
            before = await beat()
            await js("const s = document.querySelector('#presetScene'); s.value = 'scene:trap'; s.dispatchEvent(new Event('change'))")
            await wait(2900)
            check(await beat() == before and await js("S.bass.wob === 0"), "beat lock with a scene (its bass still applies)")
            await js("loadGenre('psy'); document.querySelector('#randBeatBtn').click()"); await wait(300)
            check(await beat() == before, "beat lock with genre and dice")
            await page.click("#beatLockBtn")
            await js("loadGenre('psy')"); await wait(300)
            check(await beat() != before, "unlocked")
            await page.click("#live-stopBtn")

            # The LFO really moves the filter: compare offline renders.
            out = await js("""async () => {
                S.patterns[S.pat].steps.forEach(r => r.fill(false)); S.chords.on = false; S.bass = SP_BASS.defaults();
                S.bass.cutoff = .3;
                const render = async () => (await renderCurrentLoopOffline({bars:1})).rendered.getChannelData(0);
                const diff = (a, b) => Math.sqrt(a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0) / a.length);
                const plain = await render(), again = await render();
                S.bass.wob = 1; const wob = await render();
                S.bass.wob = 0; S.bass.sub = 1; const sub = await render();
                S.bass.sub = .5;
                return {same: diff(plain, again), wob: diff(plain, wob), sub: diff(plain, sub)}; }""")
            check(out["wob"] > max(.005, 5 * out["same"]) and out["sub"] > max(.005, 5 * out["same"]), f"render {out}")
            check(await js("SP_BASS.normalize({root:1}).sub === .5 && SP_BASS.normalize({wobRate:9}).wobRate === 1"), "old saves load")

            check(await js("(v => v.scrollWidth <= v.clientWidth)(document.querySelector('#liveView'))"), "no sideways scroll")
            if width > 900: check(await js("(v => v.scrollHeight <= v.clientHeight)(document.querySelector('#liveView'))"), "one screen on desktop")
            await page.screenshot(path=f"/tmp/live-{width}.png")
            await page.keyboard.press("Escape")
            check(await page.locator("#liveView").is_hidden(), "Escape closes")
            print(f"{width}x{height}: failures={fails} errors={errors[:3]}")
            total += fails + errors
            await page.close()
        await browser.close()
    server.shutdown()
    return 1 if total else 0

sys.exit(asyncio.run(run()))
