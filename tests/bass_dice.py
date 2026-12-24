#!/usr/bin/env python3
"""Bass dice: rules over many seeds, same seed = same line, variation, locks, bar timing, lock, undo, reload."""
import asyncio, functools, sys, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parent.parent

class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass

RULES = """() => {
  const D = SP_BASS_DICE, bad = new Set(), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  for (const [style, st] of Object.entries(D.STYLES)) for (const scale in SP_BASS.SCALES)
    for (let seed = 1; seed <= 300; seed++) for (const density of [0, .5, 1]) {
      const s = SP_BASS.SCALES[scale], len = s.length, a = {style, seed, density, scale, current: null};
      const p = D.generate(a), hits = p.map((n, i) => n ? i : -1).filter(i => i >= 0);
      const fail = why => bad.add(style + ' ' + why);
      if (!same(p, D.generate(a))) fail('not repeatable');
      if (!hits.length) { fail('empty'); continue; }
      if (p[hits[0]].d % len !== 0) fail('first note is not the root');
      for (const i of hits) {
        const n = p[i], semi = s[n.d % len];
        if (!st.hits[i]) fail('rhythm');
        if (n.d < len || n.d > 2 * len || semi === undefined) fail('range');
        if (i % 2 === 0 && ![0, 3, 4, 7].includes(semi)) fail('passing tone on a strong step');
        if (n.slide && !p[i + 1]) fail('slide into a rest');
        if (!st.slide && n.slide) fail('slide');
      }
      if (['house', 'rolling', 'psy'].includes(style) && hits.some(i => i % 4 === 0)) fail('on the kick');
      for (const [i, w] of Object.entries(st.hits)) if (w === 1 && !p[i]) fail('anchor missing');
      // Variation keeps about three quarters of the notes where they were.
      const m = D.mutate({...a, current: p});
      const kept = hits.filter(i => m[i] && m[i].d === p[i].d).length;
      const want = hits.length - Math.max(1, Math.round(hits.length * .25));
      if (hits.length > 1 && kept !== want) fail('variation kept ' + kept + '/' + hits.length);
      if (m.filter(Boolean).length !== hits.length) fail('variation note count');
      // Locks.
      const n2 = {...a, seed: seed + 1000, current: p};
      const notes = D.generate({...n2, lockNotes: true}), used = new Set(hits.map(i => p[i].d));
      if (notes.some(x => x && !used.has(x.d))) fail('lock notes');
      const rhythm = D.generate({...n2, lockRhythm: true});
      if (rhythm.some((x, i) => !!x !== !!p[i])) fail('lock rhythm');
      if (D.generate({...n2, lockNotes: true, lockRhythm: true}) !== null) fail('both locks');
    }
  return [...bad].slice(0, 12);
}"""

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
            line = lambda: js("JSON.stringify(S.bass.patterns[S.bass.pat])")
            rules = await js(RULES)
            check(not rules, f"rules {rules}")

            if width <= 900: await page.click('#mobNav [data-mob="build"]')
            await page.click(".bass-views .bass-tab:not(.chord-tab)")
            check(await page.locator("#bassStyle").is_visible(), "dice row visible")
            key = await js("JSON.stringify([S.bass.root, S.bass.scale])")
            await page.select_option("#bassStyle", "acid")
            check(await js("S.bass.cutoff === SP_PRESETS.BASS.acid.sound.cutoff && S.bass.reso === SP_PRESETS.BASS.acid.sound.reso"), "style sets its sound")
            check(await js("JSON.stringify([S.bass.root, S.bass.scale])") == key, "key is kept")
            await js("S.bass.cutoff = .9")
            before = await line(); await page.click("#bassDiceBtn"); after = await line()
            check(before != after, "dice writes a new line")
            check(await js("S.bass.cutoff === .9"), "dice leaves the sound alone")
            await page.click("#bassSoundBtn")
            check(await js("S.bass.cutoff === SP_PRESETS.BASS.acid.sound.cutoff") and await line() == after, "style sound button")
            seed = await page.input_value("#bassSeed")
            await page.click("#bassDiceBtn")
            await page.fill("#bassSeed", seed); await page.press("#bassSeed", "Enter")
            check(await line() == after, "typed seed gives the same line")
            await page.click("#v2UndoBtn")
            check(await line() != after, "undo")
            seed_now = await js("S.bass.dice.seed")
            await page.click("#bassDiceBtn"); await page.click("#v2UndoBtn")
            check(await js("S.bass.dice.seed") == seed_now, "undo restores the seed")

            # Playing: the change waits for the bar, the last press wins.
            await js("S.bpm = 90; applyParams()")
            await page.click("#playBtn"); await wait(500)
            before = await line()
            await page.click("#bassDiceBtn"); await page.click("#bassMutateBtn")
            check(await line() == before and await js("!!S.bassPresetNext"), "waits for the bar")
            queued = await js("JSON.stringify(S.bassPresetNext.pattern)")
            await wait(2900)
            check(await line() == queued and await js("!S.bassPresetNext"), "applied on the bar")
            # A pattern change that is already waiting receives the new line.
            first = await line()
            await page.click(".bass-chips .pat-chip:nth-child(3)"); await page.click("#bassDiceBtn"); await page.click("#stopBtn")
            check(await js("S.bass.pat === 2 && S.bass.patterns[2].some(Boolean)") and await js("JSON.stringify(S.bass.patterns[0])") == first, "goes to the queued pattern")

            # A scene tapped after the dice wins.
            await page.click("#stopBtn"); await page.click("#sceneSaveBtn"); await page.click("#scene1")
            stored = await line()
            await page.click("#playBtn"); await wait(400)
            await page.click("#bassDiceBtn"); await page.click("#scene1")
            await wait(2900)
            check(await line() == stored, "scene wins over a waiting dice")
            await page.click("#stopBtn")

            await page.click("#lockBtn")
            check(await js("['bassStyle','bassDiceBtn','bassDensity','bassSeed'].every(i => !!document.getElementById(i).closest('[inert]'))"), "performance lock")
            await page.click("#lockBtn")

            await page.click("#bassLockRhythm"); await wait(600)
            saved = await js("JSON.stringify(S.bass.dice)")
            await page.reload(wait_until="networkidle")
            check(await js("JSON.stringify(S.bass.dice)") == saved, "settings survive reload")
            check(await js("!!SP_BASS.normalize({root: 1}).dice && SP_BASS.normalize({dice: {style: 'gone'}}).dice.style === 'house'"), "old saves load")

            if width <= 900: await page.click('#mobNav [data-mob="build"]')
            await page.click(".bass-views .bass-tab:not(.chord-tab)")
            check(await js("document.documentElement.scrollWidth <= innerWidth"), "no sideways scroll")
            await page.screenshot(path=f"/tmp/dice-{width}.png")
            print(f"{width}x{height}: failures={fails} errors={errors[:3]}")
            total += fails + errors
            await page.close()
        await browser.close()
    server.shutdown()
    return 1 if total else 0

sys.exit(asyncio.run(run()))
