# Task 01: mono bass engine and note sequencer

Today steps store only on/velocity/probability/ratchet, with no pitch, and notes played in chromatic mode are not recorded.

- New module `bass-engine.js`: one monophonic synth voice (saw/square/sine + sub oscillator, resonant low-pass with envelope, drive, tempo-synced LFO to cutoff). Works in both live and Offline audio contexts.
- Data: 8 bass patterns, independent of drum patterns A-D. Step = `{on, note, len, accent, slide, prob}`; 16 steps.
- Global `root` and `scale` (minor, major, dorian, phrygian, minor pentatonic).
- Slide = portamento into the next note without retriggering the envelope; accent raises level and filter envelope.
- Runs on the existing look-ahead scheduler with swing; stop must leave no hanging note.
- Minimal UI only: on/off, bass pattern selector, root, scale, level. The editor is task 02.
- Ship one demo bass pattern so it is audible on first run, without overwriting saved state.

Done when: tests check scheduled frequencies and times against a known pattern, slide and stop behaviour, offline render is non-silent, old saved states load.
