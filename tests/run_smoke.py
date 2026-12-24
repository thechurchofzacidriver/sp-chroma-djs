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
                # A state saved with the old `mac` field must keep its values.
                await page.evaluate("""
                    () => {
                        const padParams = S.slots.map(() => ({}));
                        padParams[0] = {mac: {bright: 0.4, short: 0.3, space: 0.2, gritty: 0.1}};
                        clearTimeout(saveTimer);
                        localStorage.setItem(SAVE_KEY, JSON.stringify({padParams}));
                    }
                """)
                await page.reload(wait_until="networkidle")
                migrated = await page.evaluate("() => S.slots[0].macros")
                if migrated != {"bright": 0.4, "short": 0.3, "space": 0.2, "gritty": 0.1}:
                    failures.append(f"{viewport}: legacy mac not migrated: {migrated}")

                lanes = await page.evaluate("""
                    () => ['vel', 'prob', 'rat', 'trig'].every(lane => {
                        document.querySelector(`.lane-btn[data-lane="${lane}"]`).click();
                        const on = [...document.querySelectorAll('.lane-btn.active')];
                        return S.lane === lane && on.length === 1 && on[0].dataset.lane === lane;
                    })
                """)
                if not lanes:
                    failures.append(f"{viewport}: lane buttons do not show the selected lane")
                # The sequencer must actually play: no page errors and no runaway retriggering.
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                await page.evaluate("""
                    () => {
                        localStorage.clear();
                        S.patterns[S.pat].steps.forEach(row => row.fill(false));
                        S.patterns[S.pat].steps[0].forEach((_, i, row) => { row[i] = i % 4 === 0; });
                        window.__starts = 0;
                        const start = AudioBufferSourceNode.prototype.start;
                        AudioBufferSourceNode.prototype.start = function (...args) {
                            window.__starts++;
                            return start.apply(this, args);
                        };
                        return startSeq();
                    }
                """)
                await page.wait_for_timeout(2000)
                starts = await page.evaluate("() => { stopSeq(); return window.__starts; }")
                if errors or not 3 <= starts <= 8:
                    failures.append(f"{viewport}: playback starts={starts} errors={errors[:1]}")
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
