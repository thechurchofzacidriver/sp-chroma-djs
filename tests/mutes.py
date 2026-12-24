#!/usr/bin/env python3
"""Track mute waits for the bar, works while locked, loses to a later scene; bass pattern keys."""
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
            muted = lambda: js("!!S.slots[1].mute")
            key = page.keyboard.press

            # Stopped: at once, and visibly.
            await page.click("#mMute") if await page.locator("#mMute").is_visible() else await js("document.querySelector('#mMute').click()")
            await key("Digit2")
            check(await muted() and await js("getComputedStyle(document.querySelectorAll('.pad')[1]).opacity < 0.6"), "muted pad is dimmed")
            await key("Digit2")
            check(not await muted(), "unmute")

            # Playing: waits for the bar; a second tap cancels.
            await js("S.bpm = 90; applyParams()")
            await key("Space"); await wait(500)
            await key("Digit2")
            check(not await muted() and await js("S.muteNext.get(1) === true && document.querySelectorAll('.pad')[1].classList.contains('queued')"), "queued")
            await key("Digit2")
            check(await js("S.muteNext.size === 0"), "second tap cancels")
            await key("Digit2"); await wait(2900)
            check(await muted() and await js("S.muteNext.size === 0"), "applied on the bar")

            await page.click("#lockBtn")
            check(await js("S.padMode === 'mute' && !document.querySelector('#mMute').closest('[inert]')"), "mute stays live when locked")
            await key("Digit2"); await wait(2900)
            check(not await muted(), "unmute while locked")
            await page.click("#lockBtn")
            await key("Space")

            # A scene tapped after a mute wins.
            await page.click("#sceneSaveBtn"); await page.click("#scene1")
            await key("Space"); await wait(400)
            await key("Digit2"); await page.click("#scene1")
            check(await js("S.muteNext.size === 0"), "scene clears a waiting mute")
            await key("Space")

            # Bass pattern keys, also with the performance lock and the bass tab closed.
            await js("document.querySelector('#mTrigger').click()")
            await key("KeyJ")
            check(await js("S.bass.pat === 5"), "key J is pattern 6")
            await key("Space"); await wait(400)
            await page.click("#lockBtn"); await key("KeyY")
            check(await js("S.bassNext === 0 && S.bass.pat === 5"), "queued from the keyboard")
            await wait(2900)
            check(await js("S.bass.pat === 0"), "switched on the bar")
            await key("Space")

            check(await js("document.documentElement.scrollWidth <= innerWidth"), "no sideways scroll")
            print(f"{width}x{height}: failures={fails} errors={errors[:3]}")
            total += fails + errors
            await page.close()
        await browser.close()
    server.shutdown()
    return 1 if total else 0

sys.exit(asyncio.run(run()))
