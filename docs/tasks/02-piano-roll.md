# Task 02: bass piano roll

Requires task 01.
- Grid of 16 steps x two octaves; rows follow `root`/`scale`, with a chromatic toggle. Root rows highlighted. Time runs left to right even in the RTL page.
- Tap adds or removes a note, drag sets length, separate lane for accent and slide, octave shift, clear, copy/paste pattern.
- Mono: a new note on an occupied step replaces the old one.
- Real-time record from computer keyboard and on-screen keys, quantized to steps.
- Playhead, Undo/Redo, usable by touch at 390x844 (cells at least 32px, horizontal scroll allowed inside the grid only).

Done when: tests add, move, lengthen, record and undo notes, and playback matches the grid.
