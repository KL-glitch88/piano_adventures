// Music theory & pitch conversion utilities

const NOTE_SEMITONES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const DIATONIC_ORDER = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const major='Cb Gb Db Ab Eb Bb F C G D A E B F# C#'.split(' ')
const minor='Abm Ebm Bbm Fm Cm Gm Dm Am Em Bm F#m C#m G#m D#m A#m'.split(' ')
export function keyFromFifths(fifths,mode='major'){
  const names=mode?.toLowerCase()==='minor'?minor:major
  return names[fifths+7]||'C'
}
export const KEY_SIGNATURES={}
for(const names of [major,minor]){
  names.forEach((name,index)=>{
    const fifths=index-7
    KEY_SIGNATURES[name]={
      label:names===minor?name.slice(0,-1)+' Minor':name+' Major',
      type:fifths===0?'none':fifths>0?'sharp':'flat',
      accidentals:[...(fifths>0?'FCGDAEB':'BEADGCF').slice(0,Math.abs(fifths))]
    }
  })
}
/**
 * Parse a pitch string like "C4", "F#5", "Bb3" into structured info.
 */
export function parsePitch(pitchStr) {
  if (!pitchStr || typeof pitchStr !== 'string') return null;
  const m = pitchStr.trim().match(/^([A-Ga-g])([#b♯♭]?)(-?\d)$/);
  if (!m) return null;
  const letter = m[1].toUpperCase();
  const rawAcc = m[2];
  const acc = rawAcc === '#' || rawAcc === '♯' ? '#' : rawAcc === 'b' || rawAcc === '♭' ? 'b' : '';
  const octave = parseInt(m[3], 10);
  const semitoneOffset = acc === '#' ? 1 : acc === 'b' ? -1 : 0;
  const midi = (octave + 1) * 12 + NOTE_SEMITONES[letter] + semitoneOffset;
  const diatonicIndex = octave * 7 + DIATONIC_ORDER.indexOf(letter);
  return {
    name: `${letter}${acc}${octave}`,
    shortName: `${letter}${acc === '#' ? '♯' : acc === 'b' ? '♭' : ''}`,
    letter,
    acc,
    octave,
    midi,
    diatonicIndex,
  };
}

export function midiToPitch(midi, preferFlat = false) {
  const clamped = Math.max(21, Math.min(108, Math.round(midi)));
  const octave = Math.floor(clamped / 12) - 1;
  const pc = clamped % 12;
  const name = (preferFlat ? FLAT_NAMES : SHARP_NAMES)[pc];
  return `${name}${octave}`;
}

export function midiToFrequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function parseTimeSignature(sigStr) {
  const parts = String(sigStr || '4/4').split('/');
  const num = Math.max(1, parseInt(parts[0], 10) || 4);
  const den = Math.max(1, parseInt(parts[1], 10) || 4);
  // Quarter-note beats per measure
  const beatsPerMeasure = num * (4 / den);
  return { num, den, beatsPerMeasure };
}

