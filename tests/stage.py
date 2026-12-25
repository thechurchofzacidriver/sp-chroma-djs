#!/usr/bin/env python3
"""Light stage: follows the music, never disturbs the scheduler, lowers its quality, works without WebGL."""
import asyncio, functools, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

# Largest gap between "now" and the scheduled horizon: negative means sound was late.
HORIZON = """ms => new Promise(done => { let low = 9; const end = performance.now() + ms;
  const id = setInterval(() => { low = Math.min(low, nextTime - S.ctx.currentTime); if (performance.now() > end) { clearInterval(id); done(low); } }, 5); })"""

async def run():
    server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{server.server_port}/index.html"
    total = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"])
        for width, height, mode in ((1366, 768, "webgl"), (390, 844, "webgl"), (1366, 768, "plain")):
            fails, errors = [], []
            def check(ok, name):
                if not ok: fails.append(name)
            page = await browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce" if mode == "plain" else "no-preference")
            page.on("pageerror", lambda e: errors.append(str(e)))
            if mode == "plain":
                await page.add_init_script("const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function(k, ...a) { return /webgl/.test(k) ? null : g.call(this, k, ...a); }")
            await page.goto(url, wait_until="networkidle")
            await page.click("#onboardCloseBtn")
            js = page.evaluate
            wait = page.wait_for_timeout
            check(await js("SP_STAGE.running && SP_STAGE.mode === 'studio'"), "main page has the dim room")
            # Main page: running states are visible and the sound stays on time.
            check(await js("[...document.querySelectorAll('.pad-modes .lit')].map(e => e.id).join() === 'mTrigger'"), "one pad mode is lit")
            await page.click("#mMute") if await page.locator("#mMute").is_visible() else None
            check(await js("getComputedStyle(document.querySelector('#mMute')).backgroundImage !== getComputedStyle(document.querySelector('#mTrigger')).backgroundImage"), "pad mode moves")
            await page.click("#mTrigger")
            quiet = await js("getComputedStyle(document.querySelector('#playBtn')).backgroundImage")
            await page.click("#playBtn"); await wait(1200)
            check(await js("getComputedStyle(document.querySelector('#playBtn')).backgroundImage") != quiet, "play is lit")
            check(await js("""new Promise(done => { const pad = document.querySelectorAll('.pad')[0], rest = getComputedStyle(document.querySelectorAll('.pad')[15]).transform;
                const id = setInterval(() => { if (pad.classList.contains('hit') && getComputedStyle(pad).transform !== rest) { clearInterval(id); done(true); } }, 10); setTimeout(() => done(false), 5000); })"""), "a pad lights up on its hit")
            studio = await js(HORIZON, 4000)
            check(studio > 0 and await js("!S.ecoMode"), f"scheduler on the main page {studio:.3f}")
            await page.click("#stopBtn")
            await page.click("#liveBtn")
            check(await js("SP_STAGE.mode === 'live'") and await js("SP_STAGE.webgl") == (mode == "webgl"), "starts")
            await page.click("#live-playBtn"); await wait(1500)
            # Software rendering here is far slower than any real GPU, so this is the hard case.
            horizon = await js(HORIZON, 5000)
            check(horizon > 0 and await js("!S.ecoMode"), f"scheduler stays ahead {horizon:.3f}")
            check(await js("document.querySelectorAll('.live-strip .on').length === 1"), "step strip")
            painted = "id => { const c = document.querySelector('#' + id + ' .live-membrane'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 20; return n / (d.length / 4); }"
            check(await js(painted, "xyMix") > 0.05, "membrane is drawn")
            await js("S.bass.pat = 2"); await wait(1800)
            check(await js("SP_STAGE.music.a.every((v, i) => Math.abs(v - [1, .31, .64][i]) < .06)"), "bass pattern changes the light")
            await js("SP_LIVE_FX.setTension(.8)"); await wait(900)
            check(await js("SP_STAGE.music.ten > .6"), "tension is shown"); await js("SP_LIVE_FX.setTension(0)")

            await page.click("#liveShow")
            check(await page.locator("#live-bassChip1").is_hidden() and await page.locator("#xyPeak").is_visible() and await page.locator("#liveClose").is_visible(), "show mode")
            b = await page.locator("#xyBass").bounding_box()
            await page.mouse.move(b["x"] + b["width"] * .7, b["y"] + b["height"] * .5); await page.mouse.down(); await page.mouse.up()
            check(await js("Math.abs(S.bass.cutoff - .7) < .03"), "pads work in show mode")
            await page.click("#liveShow")
            check(await page.locator("#live-bassChip1").is_visible(), "back to all controls")

            cost = await js("""async () => { const real = requestAnimationFrame; let sum = 0, n = 0;
                window.requestAnimationFrame = f => real(t => { const a = performance.now(); f(t); sum += performance.now() - a; n++; });
                await new Promise(r => setTimeout(r, 2000)); window.requestAnimationFrame = real; return sum / n; }""")
            await js("S.ecoMode = true"); await wait(600)
            check(await js("SP_STAGE.tier >= 2"), "eco mode lowers quality")
            await page.click("#liveClose")
            check(await js("SP_STAGE.mode === 'studio' && SP_STAGE.canvas.parentNode === document.body && SP_STAGE.canvas.hidden"), "main page rests in eco mode")
            print(f"{width}x{height} {mode}: failures={fails} errors={errors[:3]} horizon={horizon:.3f}s main={studio:.3f}s frame={cost:.1f}ms")
            total += fails + errors
            await page.close()
        await browser.close()
    server.shutdown()
    return 1 if total else 0

sys.exit(asyncio.run(run()))
