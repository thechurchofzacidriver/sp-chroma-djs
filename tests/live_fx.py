#!/usr/bin/env python3
"""Tension, timed build with drop, beat repeat and atmosphere layers, measured on the real output."""
import asyncio, functools, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

# Loudest level at the output during `ms`.
LEVEL = """async ms => { let best = 0; const d = new Float32Array(S.analyser.fftSize);
  for (const end = performance.now() + ms; performance.now() < end; await new Promise(r => setTimeout(r, 20))) {
    S.analyser.getFloatTimeDomainData(d); best = Math.max(best, Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length)); }
  return best; }"""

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
            level = lambda ms=300: js(LEVEL, ms)
            async def press(sel, ms):
                await page.locator(sel).scroll_into_view_if_needed()
                box = await page.locator(sel).bounding_box()
                await page.mouse.move(box["x"] + 10, box["y"] + 10); await page.mouse.down(); await wait(ms)

            await page.click("#liveBtn")
            # Atmosphere: each layer is audible on its own and fades out.
            for name in ("drone", "wind", "vinyl"):
                await page.click(f"#liveLayer-{name}"); await wait(2500)
                loud = await level(4000 if name == "vinyl" else 1500)  # crackle is random and sparse
                await page.click(f"#liveLayer-{name}"); await wait(4500)
                quiet = await level()
                check(loud > 0.002 and quiet < loud / 10, f"{name} {loud:.4f} {quiet:.4f}")

            await js("S.bpm = 150; applyParams(); S.bass.on = true")
            await page.click("#live-playBtn"); await wait(500)
            await page.click("#liveBuild4")
            check(await js("SP_LIVE_FX.building.bar < 0 && SP_LIVE_FX.tension === 0"), "build waits for the bar")
            await wait(2600)
            early = await js("SP_LIVE_FX.tension")
            await wait(2400)
            late = await js("SP_LIVE_FX.tension")
            check(0 < early < late, f"tension climbs {early} {late}")
            check(await js("SP_LIVE_FX.nodes.hp.frequency.value > 100"), "filter rises")
            await wait(3400)  # 4 bars of 1.6 s
            check(await js("!SP_LIVE_FX.building && SP_LIVE_FX.tension === 0 && !S.brk && SP_LIVE_FX.nodes.hp.frequency.value < 40"), "ends in a drop")

            await page.click("#liveBuild8"); await wait(2000); await page.click("#liveBuild8")
            check(await js("!SP_LIVE_FX.building && SP_LIVE_FX.tension === 0 && !S.brk"), "second press cancels")
            await js("window.__spKnobs['live-tension'].set(.9)"); await wait(300)
            check(await js("SP_LIVE_FX.nodes.hp.frequency.value > 500"), "manual tension")
            await page.click("#liveDrop"); await wait(2100)
            check(await js("SP_LIVE_FX.tension === 0"), "drop releases it")

            # Repeat: the slice keeps sounding after everything that feeds it is silenced.
            await press("#liveRepeat8", 100)
            await js("S.master && (S.spkHpf.disconnect())")
            check(await level(800) > 0.01, "slice repeats")
            await page.mouse.up(); await wait(1200)
            check(await level() < 0.01 and await js("SP_LIVE_FX.repeating === 0"), "release")
            await js("S.spkHpf.connect(S.perfLp)")

            # XY pads: springs back, stays with "hold", and the bass pad always stays.
            async def finger(sel, fx, fy, up=True):
                await page.locator(sel).scroll_into_view_if_needed()
                b = await page.locator(sel).bounding_box()
                await page.mouse.move(b["x"] + b["width"] * fx, b["y"] + b["height"] * (1 - fy)); await page.mouse.down(); await wait(400)
                if up: await page.mouse.up(); await wait(400)
            await finger("#xyMix", .1, .8, up=False)
            check(await js("SP_LIVE_FX.nodes.djLp.frequency.value < 1500 && SP_LIVE_FX.nodes.echo.gain.value > .5"), "mix pad low-pass and echo")
            await page.mouse.up(); await wait(400)
            check(await js("SP_LIVE_FX.nodes.djLp.frequency.value > 19000 && SP_LIVE_FX.nodes.echo.gain.value < .01"), "mix pad springs back")
            await finger("#xyMix", .95, .3, up=False)
            check(await js("SP_LIVE_FX.nodes.djHp.frequency.value > 1000"), "mix pad high-pass")
            await page.mouse.up(); await wait(400)
            await page.click("#xyMixHold"); await finger("#xyMix", .15, .5)
            check(await js("SP_LIVE_FX.dj < .2"), "hold keeps the point")
            await page.click("#xyMixHold")
            check(await js("SP_LIVE_FX.dj === .5 && SP_LIVE_FX.echo === 0"), "hold off returns")
            await finger("#xyBass", .7, .6)
            check(await js("Math.abs(S.bass.cutoff - .7) < .03 && Math.abs(S.bass.wob - .6) < .03"), "bass pad stays")
            await js("window.__spSetMacro('space', .2)")
            await finger("#xyPeak", .8, .9, up=False)
            check(await js("SP_LIVE_FX.tension > .7 && SP_LIVE_FX.nodes.space.gain.value > .9"), "peak pad")
            await page.mouse.up(); await wait(200)
            check(await js("SP_LIVE_FX.tension === 0 && SP_LIVE_FX.air === 0 && window.__spGetMacro('space') === .2"), "peak pad springs back")
            # Two fingers at once.
            await js("""() => { for (const [i, x] of [['xyMix', .1], ['xyBass', .3]].entries()) {
                const e = document.getElementById(x[0]), r = e.getBoundingClientRect();
                e.dispatchEvent(new PointerEvent('pointerdown', {pointerId: 50 + i, clientX: r.left + r.width * x[1], clientY: r.top + r.height / 2, bubbles: true})); } }""")
            check(await js("SP_LIVE_FX.dj < .2 && Math.abs(S.bass.cutoff - .3) < .03"), "two pads together")
            await js("SP_LIVE.open(false); SP_LIVE.open(true)")
            check(await js("SP_LIVE_FX.dj === .5"), "closing the view releases the pads")

            # Lock keeps the effects usable; stop and clean sound leave nothing behind.
            await page.click("#live-lockBtn")
            await page.click("#liveLayer-drone"); await js("window.__spKnobs['live-tension'].set(.7)")
            await page.click("#live-stopBtn"); await wait(4500)
            check(await js("SP_LIVE_FX.tension === 0 && !SP_LIVE_FX.layerOn('drone')") and await level() < 0.005, "stop clears")
            await page.click("#live-lockBtn")
            await page.click("#liveLayer-wind"); await wait(200)
            await js("document.querySelector('#resetSoundBtn').click()")
            check(await js("!SP_LIVE_FX.layerOn('wind')"), "clean sound clears")

            check(await js("(v => v.scrollWidth <= v.clientWidth)(document.querySelector('#liveView'))"), "no sideways scroll")
            if width > 900: check(await js("(v => v.scrollHeight <= v.clientHeight)(document.querySelector('#liveView'))"), "one screen on desktop")
            await js("document.querySelector('#liveView').scrollTop = 0")
            await page.screenshot(path=f"/tmp/fx-{width}.png", full_page=False)
            print(f"{width}x{height}: failures={fails} errors={errors[:3]}")
            total += fails + errors
            await page.close()
        await browser.close()
    server.shutdown()
    return 1 if total else 0

sys.exit(asyncio.run(run()))
