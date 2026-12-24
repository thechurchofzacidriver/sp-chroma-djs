# Task 05: chord pad (done in v6.3.0)

- `chord-engine.js`: fixed set of 8 oscillators, diatonic voicing from the shared bass root/scale, progression timing per bar.
- `chord-ui.js`: third sequencer tab; on/off and progression chips stay live under the performance lock.
- Off by default. Included in scenes, undo/redo, local save, JSON and WAV export. Scenes without chord data switch it off and keep the user's progressions.
- Tests: `tests/chords.py`.
