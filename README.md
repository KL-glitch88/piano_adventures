# Piano Adventures

A local-first MusicXML review and piano practice studio for desktop and mobile browsers. The static app requires no build, account or API key.

## Start

Serve this directory on localhost with `python -m http.server 8090 --bind 127.0.0.1` and open http://localhost:8090. Alternatively publish the repository root to an HTTPS static host. ES modules require a web server. Start with the included five-finger exercise.

## Review a scan

1. Choose **Import score**. Select one piece at a time. Select both Combined-homr.musicxml and Combined-legato.musicxml together for comparison. A single XML or compressed MXL also works.
2. Include the original PDF and optional Combined-*.json files in the same selection. The summaries supply original page numbers for selected-page scans. JSON alone contains no playable music.
   For raw ZIPs, automatic PDF mapping uses the scanner page list in Differences.json when it matches the summary. Otherwise it keeps the original numbers. Override the layout at import for a full PDF with cover pages or a subset without metadata.
3. Review compares bars by position and notes by staff, onset, duration, pitch and ties. Check the meter first. Misaligned measures, pickups and incomplete bars need human review. MusicXML is authoritative for notes. Matching scans can both be wrong.
4. Check pitches against the PDF in the browser viewer. Select an editable primary note to change a pitch or use **Edit meter** to correct the whole score. Keep both hands on their original staves. Edits reset review marks. Undo/redo is available until switching pieces or reloading.
5. **Mark reviewed** keeps the primary notes. Download MusicXML to save the working copy outside the browser. Review marks, BPM, original PDF, second scan and take history remain local.

## Practice studio

- Choose a hand and inclusive bar range. While stopped or paused, tap a bar to change the start or tap a note to preview it and start from its bar. Pitch editing is available in Review. Select Loop for repeated takes.
- Wait for notes advances when all pitches at the current onset have been played, including rolled chords. It trains pitch, without testing simultaneity or hold length.
- Press Space in Studio to start or pause when focus is outside other controls. Play along gives a one-bar count-in by default. Turn off Count-in for an immediate start. Resuming and looping skip the count-in.
- Play along grades individual key presses against the moving playhead. Each press can match just one expected attack within 150 ms or 0.34 beats, whichever is shorter. Accuracy = hits / (required attacks + extra presses). Mean absolute timing error covers hits only. Missed notes count even if nothing is played.
- Listen plays synthesised guide audio. Click enables a quarter-note metronome during timed modes. The keyboard scrolls horizontally on narrow screens.
- Connect MIDI on localhost or HTTPS in a supporting browser, then grant device access. Use the on-screen keys without a MIDI device.
- Library keeps the last 20 completed takes per piece in this browser's IndexedDB. Clearing site storage removes these records. No files are uploaded by the app.

## Scope and tests

This edition supports a single piano part, one regular meter, and standard pitches on up to two staves. Use the PDF for original engraving and expressive markings. The practice SVG follows treble, bass, alto and tenor changes independently on either staff, including within a bar. It uses the bundled Bravura music font (see Bravura-LICENSE.txt). Note labels, scoring and MIDI use the actual MusicXML pitches. The practice SVG is simplified. Grace notes, repeats, pedal scoring, arbitrary tempo maps, octave-transposing clefs, complex polyphony and interpreting written hand crossings are outside this release. Fix structural errors, rests or tied chains in a notation editor before importing again. No microphone, AI service or cloud sync is enabled.

Run `node --test tests.mjs` with Node 24 for the unit tests. For a browser smoke test, import two versions of a single score, verify pitch differences and bar lengths, edit a pitch, undo, and reload to confirm persistence. Check that tied continuations produce only one attack and that a silent Play Along take scores zero.

The audio, MIDI, MXL, pitch utilities and simplified score renderer adapt components from the supplied Piano Adventure prototype.

## Manual AI verification

1. Open the Windows scanner and use Compare both with One PDF = one piece. Choose Export for AI Verification. This creates a local ZIP. No API key is required.
2. Send that ZIP to a reviewer of your choice. Ask them to read READ_ME_FIRST.txt, check the supplied PDF and return the four files requested there. A raw scanner ZIP can also be imported directly as unverified.
3. Select Import score and choose the returned ZIP, or select Verified.musicxml and Verified.json with the PDF. Use the browser on localhost or HTTPS. The app extracts the changes from the JSON. It never runs the HTML report.
4. Review open questions against the PDF. Marking a bar reviewed clears a local reminder. It does not certify the score. A local pitch or meter change gives the manually edited label. Undoing all changes restores the imported status. Exporting MusicXML alone does not export a verification record.

The piano-adventures/1 JSON record contains format, title, status (verified or partial), sha256 (lowercase SHA-256 of exact MusicXML bytes), meters, measures_by_part, pitched_notes, pages (pdf_page, first_measure, last_measure, pitched_notes), changes (text array) and unresolved (array of bar and message objects). Only one part and one regular meter are supported. Bars and PDF pages start at 1. Include tied continuations in pitched_notes. When using a subset PDF, renumber the PDF pages to match the supplied document.

The digest checks file pairing, not reviewer identity or musical accuracy. A mismatch rejects the import. Score warnings or unresolved items prevent a fully verified label. Import a score alone if no matching record is available. ZIP imports accept stored or deflated files up to 128 MB compressed, with a 128 MB PDF and 16 MB per recognised score or summary. Keep personal scans out of Git.

### Ties and slurs

In Review, **Tie to** appears for a matching pitch in the same voice immediately after the note. Build a longer chain one link at a time. Set its playing hand on the first note. Studio counts one attack for the chain, including when practice begins partway through it.

Choose **Start slur**, move to the last note (using the bar controls if necessary), then choose **End slur**. Play each note under the curve. Listen with expression enabled to hear connected articulation. Practice scores attacks and does not grade key release or legato technique.

Remove a link from either endpoint. Undo and redo work for both markings. Export MusicXML to retain edits outside the browser. The app draws curves from MusicXML endpoints and adapts them to the screen. It does not infer missing marks from PDF images.

### Articulations

Studio draws staccato, staccatissimo, tenuto, accent, marcato (strong-accent) and fermatas. In Review, open **How to play the markings** for playing tips. Use **Marks** on a note or **Chord marks** on a chord to add or remove markings. Rest editing is limited to fermatas. Chord marks apply within a single hand, voice, onset and staff. Previous MusicXML can be opened directly. Corrections support undo, redo and MusicXML export.

Expressive Listen uses approximate teaching defaults. Staccato plays 42% of the written duration and staccatissimo plays 24%. Tenuto holds the full value. Accent and marcato add 0.12 and 0.22 to normalised attack strength, capped at 1. Fermatas stretch the Listen clock by 1.55×. Pedal can sustain detached notes. Turn pedal off to hear the releases clearly. Tied chains keep their full duration. Play Along guide notes use articulation with a steady practice clock. Key-release timing and dynamics are not graded.

### Sheet Music View

Switch Learning View to Sheet Music View in the Studio toolbar. The preference stays in this browser. Turn off Note names for conventional reading. The colour of each hand, practice selection, playhead and keyboard targets are shared. Sheet Music View groups short notes by voice, uses MusicXML beams when available and estimates groups by pulse otherwise. It shows supplied fingerings, text, dynamics, hairpins and pedal lines. No missing fingerings are inferred. The layout is responsive and simplified. Check the PDF for exact engraving, especially cross-staff beams, tuplets or crowded directions.

### Performance · MIDI

Use Connect MIDI and choose one input if several appear. Use a single piano voice and normal touch sensitivity. Output can be selected independently in Sound. Wait for notes and Play along retain the previous scoring. Performance uses the Play along clock and requires MIDI. Start with a few bars, one hand, count-in enabled and the accompaniment set to Silent.

Physical key releases measure articulation independently of sustain. Release by 68% of the written duration for staccato, 45% for staccatissimo, or 85% for combined tenuto and staccato. Hold at least 83% for tenuto or 85% without a restrike for a tie. Legato checks for a smooth handover between adjacent different keys in a slur. Repeated pitches and interrupted releases are excluded from that check. Fermata length is demonstrated in Expressive Listen and is not graded in steady-tempo practice.

A normal accent aims for at least 5 MIDI velocity steps above nearby unaccented notes of the same hand, marcato 10. Dynamic contrast requires two unaccented samples at each contrasting level in the same hand and a median difference of 5. These are teaching defaults. A fixed velocity setting prevents meaningful touch feedback. Timing and accuracy set the initial star grade. The fraction of passed expression checks caps this at five stars from 90%, four from 75%, three from 60%, two from 40%, otherwise one. A zero-star note score stays zero. When no checks apply, only note and timing scores count.
