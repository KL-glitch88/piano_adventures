# Piano Adventures

A local-first MusicXML review and piano practice studio for desktop and mobile browsers. The static app requires no build, account or API key.

## Start

Serve this directory on localhost with `python -m http.server 8090 --bind 127.0.0.1` and open http://localhost:8090. Alternatively publish the repository root to an HTTPS static host. ES modules require a web server. Start with the included five-finger exercise.

## Review a scan

1. Choose **Import score**. Select one piece at a time. Select both Combined-homr.musicxml and Combined-legato.musicxml together for comparison. A single XML or compressed MXL also works.
2. Include the original PDF and optional Combined-*.json files in the same selection. The summaries supply original page numbers for selected-page scans. JSON alone contains no playable music.
3. Review compares bars by position and notes by staff, onset, duration, pitch and ties. Check the meter first. Misaligned measures, pickups and incomplete bars need human review. MusicXML is authoritative for notes. Matching scans can both be wrong.
4. Check pitches against the PDF in the browser viewer. Select an editable primary note to change a pitch or use **Edit meter** to correct the whole score. Keep both hands on their original staves. Edits reset review marks. Undo/redo is available until switching pieces or reloading.
5. **Mark reviewed** keeps the primary notes. Download MusicXML to save the working copy outside the browser. Review marks, BPM, original PDF, second scan and take history remain local.

## Practise

- Choose a hand and inclusive bar range. Tap a bar to change the start. Select Loop for repeated takes.
- Wait for notes advances when all pitches at the current onset have been played, including rolled chords. It trains pitch, without testing simultaneity or hold length.
- Play along grades individual key presses against the moving playhead. Each press can match just one expected attack within 150 ms or 0.34 beats, whichever is shorter. Accuracy = hits / (required attacks + extra presses). Mean absolute timing error covers hits only. Missed notes count even if nothing is played.
- Listen plays synthesised guide audio. Click enables a quarter-note metronome during timed modes. The keyboard scrolls horizontally on narrow screens.
- Connect MIDI on localhost or HTTPS in a supporting browser, then grant device access. Use the on-screen keys without a MIDI device.
- Library keeps the last 20 completed takes per piece in this browser's IndexedDB. Clearing site storage removes these records. No files are uploaded by the app.

## Scope and tests

This edition supports a single piano part, one regular meter, and standard pitches on up to two staves. Use the PDF for original engraving and expressive markings. The practice SVG is simplified. Grace notes, repeats, pedal scoring, variable tempo, alternate clefs, complex polyphony and interpreting written hand crossings are outside this release. Fix structural errors, rests or tied chains in a notation editor before importing again. No microphone, AI service or cloud sync is enabled.

Run `node --test tests.mjs` with Node 24 for the unit tests. For a browser smoke test, import two versions of a single score, verify pitch differences and bar lengths, edit a pitch, undo, and reload to confirm persistence. Check that tied continuations produce only one attack and that a silent Play Along take scores zero.

The audio, MIDI, MXL, pitch utilities and simplified score renderer adapt components from the supplied Piano Adventure prototype.
