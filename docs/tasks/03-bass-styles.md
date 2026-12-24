# Task 03: bass styles and smart dice

Requires tasks 01-02.
- Styles, each a sound preset plus rhythm and note rules: 808 trap, house offbeat, rolling techno, acid (303-like), reese (drum and bass), UK garage 2-step, psytrance rolling, dub.
- Generator is seeded and rule based, not uniform random: root on the downbeat, chord tones on strong steps, passing tones only on weak steps, octave jumps and slides where the style uses them, respect the kick where the style requires it.
- Controls: style, density, variation (mutate keeps about 75% of notes), lock notes / lock rhythm.
- Put the rules in a data table (`bass-styles.js`) so a style can be added without editing the engine. Original patterns only; do not transcribe existing songs.

Done when: tests run many seeds per style and assert in-scale notes, style rhythm constraints and same seed = same result.
