# Task 00: land PR #1

Branch `fix/sound-panel-controls` was made before `main` gained its own macro knobs (commit db2738c). It now conflicts in `styles.css` and `sw.js`, and the auto-merged JS would contain two macro implementations.

- Merge `main` into the PR branch (no force push).
- Keep exactly one macro implementation: the PR's (`slot.macros`). Remove `main`'s (`macroView`, `slot.mac`, `window.__spMacro`, its knob definitions and CSS).
- Saved states written by `main` use `slot.mac = {bright,short,space,gritty}`: migrate it to the PR's field on load.
- Keep `main`'s first-run default beat.
- Add `tests/run_smoke.py`, a Playwright runner that serves the repo, runs `tests/smoke.js` at both viewports and exits non-zero on failure.

Done when: the PR is mergeable, the runner passes, and a test proves a saved `mac` value survives reload.
