# Rules for agents (SP-CHROMA DJS)

No-build vanilla JS sampler/synth PWA. UI is Persian and RTL; code, identifiers and commits are English.

## Always
- One task file from `docs/tasks/` = one pull request. Do not do work from other tasks.
- Start from the latest `main`. Reproduce a claimed bug before fixing it; if a claim does not match the code, say so in the PR.
- No frameworks, build step, CDN or external assets. The app must work offline.
- Saved user state (`sp_chroma_djs_hybrid_v1` in localStorage) must keep loading. Add fields with defaults; migrate renamed ones.
- WAV export, Undo/Redo and JSON export must include anything new that affects sound.
- Add new runtime files to `ASSETS` in `sw.js` and bump `CACHE_NAME` whenever a shipped file changes.
- Do not touch `LICENSE` or `LICENSES/`.

## Before opening the PR
- Run the Playwright smoke tests in `tests/` at 1366x768 and 390x844, and extend them for your change.
- List what was verified and what was not (listening quality is never "verified" by a test). Attach screenshots.
- Mark your task as done in `ROADMAP.md`.

## Release
GitHub Pages serves the `gh-pages` branch. After merging to `main`, `gh-pages` must be updated to match, unless Pages has been switched to `main`.
