#!/usr/bin/env python3
import asyncio
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.async_api import async_playwright


ROOT = Path(__file__).resolve().parent.parent


class QuietHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, format, *args):
        pass


async def run():
    server = ThreadingHTTPServer(("127.0.0.1", 0), QuietHandler)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    url = f"http://127.0.0.1:{server.server_port}/index.html"

    try:
        async with async_playwright() as playwright:
            browser = await playwright.chromium.launch(headless=True)
            failures = []

            for viewport in ({"width": 1366, "height": 768}, {"width": 390, "height": 844}):
                context = await browser.new_context(viewport=viewport)
                page = await context.new_page()
                await page.goto(url, wait_until="networkidle")
                await page.add_script_tag(path=str(ROOT / "tests" / "smoke.js"))

                await page.evaluate("""
                    () => {
                        const slot = S.slots[S.sel];
                        slot.macros.bright = 0.73;
                        saveState();
                    }
                """)
                await page.wait_for_timeout(450)
                await page.reload(wait_until="networkidle")

                persisted = await page.evaluate("""
                    () => Math.abs(S.slots[S.sel].macros.bright - 0.73) < 0.001
                """)
                if not persisted:
                    failures.append(f"{viewport}: saved mac value did not survive reload")

                await page.add_script_tag(path=str(ROOT / "tests" / "smoke.js"))
                result = await page.evaluate("() => window.runSpChromaSmoke()")
                print(f"{viewport['width']}x{viewport['height']}: {len(result)} checks passed")
                await context.close()

            await browser.close()
    finally:
        server.shutdown()
        server.server_close()
        thread.join(timeout=2)

    if failures:
        print("\n".join(f"FAIL: {failure}" for failure in failures), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(run()))
