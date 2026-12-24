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
                        window.__spSetMacro('bright', 0.73);
                        S.bass.pat = 2;
                        S.bass.patterns[2][5] = {d: 4, acc: true, slide: false};
                        saveState();
                    }
                """)
                await page.wait_for_timeout(450)
                await page.reload(wait_until="networkidle")

                persisted = await page.evaluate("""
                    () => window.__spGetMacro('bright') === 0.73 && S.bass.pat === 2
                        && S.bass.patterns[2][5].d === 4 && S.bass.patterns[2][5].acc
                """)
                if not persisted:
                    failures.append(f"{viewport}: macro or bass did not survive reload")

                await page.add_script_tag(path=str(ROOT / "tests" / "smoke.js"))
                result = await page.evaluate("() => window.runSpChromaSmoke()")
                print(f"{viewport['width']}x{viewport['height']}: {len(result)} checks passed")
                # A save from before the bass engine must load and keep the default bass.
                await page.evaluate("""
                    () => {
                        const padParams = S.slots.map(() => ({}));
                        padParams[0] = {mac: {bright: 0.4}};
                        clearTimeout(saveTimer);
                        localStorage.setItem(SAVE_KEY, JSON.stringify({padParams, bpm: 101}));
                    }
                """)
                await page.reload(wait_until="networkidle")
                old = await page.evaluate("""
                    () => S.bpm === 101 && S.slots[0].mac === undefined && S.bass.on
                        && S.bass.patterns.length === 8 && S.bass.patterns[0].some(Boolean)
                """)
                if not old:
                    failures.append(f"{viewport}: old save did not load cleanly")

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

                # Bass editor: a tap writes a note; a pattern change while playing waits for the bar.
                await page.evaluate("() => localStorage.clear()")
                await page.reload(wait_until="networkidle")
                await page.click("#onboardCloseBtn")
                if viewport["width"] <= 900:
                    await page.click('#mobNav [data-mob="build"]')
                await page.click('.bass-views .bass-tab')
                await page.click('.bass-chips button:nth-child(2)')
                await page.click('.bass-cell[data-step="0"][data-degree="0"]')
                note = await page.evaluate("() => S.bass.pat === 1 && S.bass.patterns[1][0].d === 0")
                await page.evaluate("() => startSeq()")
                # Step 0 is scheduled on the first tick; a click before it applies at once.
                await page.wait_for_function("() => curStep > 0")
                await page.click('.bass-chips button:nth-child(1)')
                queued = await page.evaluate("() => S.bass.pat === 1 && S.bassNext === 0")
                await page.wait_for_timeout(2600)
                switched = await page.evaluate("() => S.bass.pat === 0 && S.bassNext === null")
                await page.evaluate("() => stopSeq()")
                await page.wait_for_timeout(300)
                silent = await page.evaluate("() => Math.abs(S.bassVoice.amp.gain.value) < 0.001")
                if not (note and queued and switched and silent) or errors:
                    failures.append(f"{viewport}: bass ui note={note} queued={queued} switched={switched} silent={silent} {errors[:1]}")

                # WAV render: bass alone is audible, and every global knob changes the whole mix.
                audio = await page.evaluate("""
                    async () => {
                        const render = async () => {
                            const b = await window.renderCurrentLoopOffline({bars: 1});
                            return b.rendered.getChannelData(0).slice();
                        };
                        const rms = d => Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);
                        const diff = (a, b) => rms(a.map((v, i) => v - b[i])) / rms(a);
                        S.patterns[S.pat].steps.forEach(row => row.fill(false));
                        S.bass.on = false;
                        const empty = rms(await render());
                        S.bass.on = true;
                        const bass = rms(await render());
                        [0, 4, 8, 12].forEach(i => S.patterns[S.pat].steps[0][i] = true);
                        [4, 12].forEach(i => S.patterns[S.pat].steps[1][i] = true);
                        [0, 2, 4, 6, 8, 10, 12, 14].forEach(i => S.patterns[S.pat].steps[3][i] = true);
                        const dry = await render();
                        const out = {empty, bass, dry: rms(dry)};
                        for (const k of ['bright', 'short', 'space', 'gritty']) {
                            S.params.mx = {[k]: 1};
                            const wet = await render();
                            out[k] = diff(dry, wet);
                            out[k + 'Rms'] = rms(wet);
                        }
                        S.params.mx = {};
                        return out;
                    }
                """)
                print(" ", {k: round(v, 3) for k, v in audio.items()})
                if not (audio["empty"] < 0.001 < audio["bass"]) or min(audio[k] for k in ("bright", "short", "space", "gritty")) < 0.25:
                    failures.append(f"{viewport}: offline audio {audio}")
                await page.screenshot(path=f"/home/claude/t/bass-{viewport['width']}.png")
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
