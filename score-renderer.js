import { parsePitch, parseTimeSignature, KEY_SIGNATURES } from './music-utils.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = text;
  return node;
}

// Staff geometry constants
const LINE_SPACING = 11;        // vertical px between staff lines
const HALF_STEP = LINE_SPACING / 2;
const STAFF_HEIGHT = LINE_SPACING * 4; // 44px
const GRAND_GAP = 62;           // vertical gap between treble bottom line & bass top line
const SYSTEM_HEIGHT = STAFF_HEIGHT * 2 + GRAND_GAP; // 150px
const SYSTEM_MARGIN_Y = 74;     // vertical spacing between systems
const TOP_PADDING = 38;
const LEFT_MARGIN = 26;
const RIGHT_MARGIN = 22;

// Diatonic index of bottom line of each staff:
// Treble bottom line = E4 -> 4*7 + 2 = 30
// Bass bottom line = G2 -> 2*7 + 4 = 18
const TREBLE_BOTTOM_DIATONIC = 30;
const BASS_BOTTOM_DIATONIC = 18;

// Standard key signature diatonic positions
const SHARP_POS_TREBLE = [38, 35, 39, 36, 33, 37, 34]; // F5, C5, G5, D5, A4, E5, B4
const SHARP_POS_BASS   = [24, 21, 25, 22, 19, 23, 20]; // F3, C3, G3, D3, A2, E3, B2
const FLAT_POS_TREBLE  = [34, 37, 33, 36, 32, 35, 31]; // B4, E5, A4, D5, G4, C5, F4
const FLAT_POS_BASS    = [20, 23, 19, 22, 18, 21, 17]; // B2, E3, A2, D3, G2, C3, F2

function diatonicToY(diatonicIndex, staffTopY, clef) {
  const bottomDiatonic = clef === 'treble' ? TREBLE_BOTTOM_DIATONIC : BASS_BOTTOM_DIATONIC;
  const bottomY = staffTopY + STAFF_HEIGHT;
  const stepsFromBottom = diatonicIndex - bottomDiatonic;
  return bottomY - stepsFromBottom * HALF_STEP;
}

/**
 * Render the entire piece as a full-page SVG Grand Staff and return exact layout geometry
 * for smooth 60fps playhead tracking and click-to-edit / click-to-jump.
 */
export function renderScore(svgEl, piece, options = {}) {
  const {
    showLabels = true,
    showRH = true,
    showLH = true,
    loopRange = null,
    selectedNoteId = null,
    containerWidth = 920,
    onMeasureClick = null,
    onNoteClick = null,
  } = options;

  svgEl.innerHTML = '';

  const width = Math.max(640, Math.min(1060, Math.round(containerWidth)));
  const measuresPerSystem = width < 720 ? 2 : width < 900 ? 3 : 4;
  const { num, den, beatsPerMeasure } = parseTimeSignature(piece.timeSignature);
  const keyInfo = KEY_SIGNATURES[piece.keySignature] || KEY_SIGNATURES.C;
  const numAccidentals = keyInfo.accidentals.length;

  const totalMeasures = piece.measures.length;
  const numSystems = Math.max(1, Math.ceil(totalMeasures / measuresPerSystem));
  const totalHeight = TOP_PADDING + numSystems * SYSTEM_HEIGHT + (numSystems - 1) * SYSTEM_MARGIN_Y + 46;

  svgEl.setAttribute('viewBox', `0 0 ${width} ${totalHeight}`);
  svgEl.setAttribute('width', width);
  svgEl.setAttribute('height', totalHeight);

  const layout = {
    width,
    height: totalHeight,
    beatsPerMeasure,
    systems: [],
    measures: [],
    noteElements: new Map(), // noteId -> <g>
  };

  const clefWidth = 42;
  const keySigWidth = numAccidentals > 0 ? numAccidentals * 11 + 10 : 6;
  const timeSigWidth = 28;

  for (let sysIdx = 0; sysIdx < numSystems; sysIdx++) {
    const trebleTopY = TOP_PADDING + sysIdx * (SYSTEM_HEIGHT + SYSTEM_MARGIN_Y);
    const bassTopY = trebleTopY + STAFF_HEIGHT + GRAND_GAP;
    const sysStartMeasure = sysIdx * measuresPerSystem;
    const sysMeasureCount = Math.min(measuresPerSystem, totalMeasures - sysStartMeasure);

    const headerWidth = clefWidth + keySigWidth + (sysIdx === 0 ? timeSigWidth : 0);
    const usableWidth = width - LEFT_MARGIN - RIGHT_MARGIN;
    const measuresAreaX = LEFT_MARGIN + headerWidth;
    const measuresAreaWidth = usableWidth - headerWidth;
    const measureWidth = measuresAreaWidth / sysMeasureCount;

    layout.systems.push({
      index: sysIdx,
      trebleTopY,
      bassTopY,
      yTop: trebleTopY - 18,
      yBottom: bassTopY + STAFF_HEIGHT + 18,
      height: SYSTEM_HEIGHT + 36,
    });

    const sysGroup = el('g', { class: 'system-group' });

    // 1. Draw 5 staff lines for Treble & Bass
    for (let i = 0; i < 5; i++) {
      const ty = trebleTopY + i * LINE_SPACING;
      const by = bassTopY + i * LINE_SPACING;
      sysGroup.appendChild(el('line', {
        x1: LEFT_MARGIN, y1: ty, x2: width - RIGHT_MARGIN, y2: ty,
        stroke: '#555d66', 'stroke-width': 1,
      }));
      sysGroup.appendChild(el('line', {
        x1: LEFT_MARGIN, y1: by, x2: width - RIGHT_MARGIN, y2: by,
        stroke: '#555d66', 'stroke-width': 1,
      }));
    }

    // 2. Left system barline & Grand Staff brace
    sysGroup.appendChild(el('line', {
      x1: LEFT_MARGIN, y1: trebleTopY,
      x2: LEFT_MARGIN, y2: bassTopY + STAFF_HEIGHT,
      stroke: '#1d242b', 'stroke-width': 2,
    }));

    const midY = (trebleTopY + bassTopY + STAFF_HEIGHT) / 2;
    const bracePath = `M ${LEFT_MARGIN - 3} ${trebleTopY}
      C ${LEFT_MARGIN - 16} ${trebleTopY + 18}, ${LEFT_MARGIN - 5} ${midY - 12}, ${LEFT_MARGIN - 15} ${midY}
      C ${LEFT_MARGIN - 5} ${midY + 12}, ${LEFT_MARGIN - 16} ${bassTopY + STAFF_HEIGHT - 18}, ${LEFT_MARGIN - 3} ${bassTopY + STAFF_HEIGHT}`;
    sysGroup.appendChild(el('path', {
      d: bracePath, fill: 'none', stroke: '#1d242b', 'stroke-width': 2.2, 'stroke-linecap': 'round',
    }));

    // 3. Treble & Bass Clefs
    sysGroup.appendChild(el('text', {
      x: LEFT_MARGIN + 6,
      y: trebleTopY + 37,
      'font-size': 49,
      'font-family': 'serif',
      fill: '#1d242b',
    }, '𝄞'));

    sysGroup.appendChild(el('text', {
      x: LEFT_MARGIN + 7,
      y: bassTopY + 33,
      'font-size': 37,
      'font-family': 'serif',
      fill: '#1d242b',
    }, '𝄢'));

    // 4. Key Signature
    if (numAccidentals > 0) {
      const sym = keyInfo.type === 'sharp' ? '♯' : '♭';
      const tPos = keyInfo.type === 'sharp' ? SHARP_POS_TREBLE : FLAT_POS_TREBLE;
      const bPos = keyInfo.type === 'sharp' ? SHARP_POS_BASS : FLAT_POS_BASS;
      for (let k = 0; k < numAccidentals; k++) {
        const kx = LEFT_MARGIN + clefWidth + k * 10;
        sysGroup.appendChild(el('text', {
          x: kx, y: diatonicToY(tPos[k], trebleTopY, 'treble') + 5,
          'font-size': 17, fill: '#1d242b', 'font-family': 'serif',
        }, sym));
        sysGroup.appendChild(el('text', {
          x: kx, y: diatonicToY(bPos[k], bassTopY, 'bass') + 5,
          'font-size': 17, fill: '#1d242b', 'font-family': 'serif',
        }, sym));
      }
    }

    // 5. Time Signature (on first system)
    if (sysIdx === 0) {
      const tsX = LEFT_MARGIN + clefWidth + keySigWidth + 6;
      [trebleTopY, bassTopY].forEach((sy) => {
        sysGroup.appendChild(el('text', {
          x: tsX, y: sy + 19, 'font-size': 21, 'font-weight': 800,
          'font-family': 'Newsreader, Georgia, serif', fill: '#1d242b',
        }, String(num)));
        sysGroup.appendChild(el('text', {
          x: tsX, y: sy + 41, 'font-size': 21, 'font-weight': 800,
          'font-family': 'Newsreader, Georgia, serif', fill: '#1d242b',
        }, String(den)));
      });
    }

    // 6. Measures in this system
    for (let mOffset = 0; mOffset < sysMeasureCount; mOffset++) {
      const mIdx = sysStartMeasure + mOffset;
      const measure = piece.measures[mIdx];
      const xStart = measuresAreaX + mOffset * measureWidth;
      const xEnd = xStart + measureWidth;
      const noteStartX = xStart + 20;
      const noteEndX = xEnd - 14;

      const isInLoop = loopRange && mIdx >= loopRange.start && mIdx <= loopRange.end;

      // Interactive measure hit zone
      const hitRect = el('rect', {
        x: xStart,
        y: trebleTopY - 18,
        width: measureWidth,
        height: SYSTEM_HEIGHT + 36,
        class: `measure-hit-rect${isInLoop ? ' in-loop' : ''}`,
        'data-measure': mIdx,
      });
      if (onMeasureClick) {
        hitRect.addEventListener('click', (e) => onMeasureClick(mIdx, e));
      }
      sysGroup.appendChild(hitRect);

      // Measure number label
      sysGroup.appendChild(el('text', {
        x: xStart + 5,
        y: trebleTopY - 12,
        'font-size': 10.5,
        'font-weight': 700,
        'font-family': 'JetBrains Mono, monospace',
        fill: isInLoop ? '#b45309' : '#8a94a0',
      }, String(mIdx + 1)));

      // End barline (double barline on last measure)
      const isLastMeasure = mIdx === totalMeasures - 1;
      if (isLastMeasure) {
        sysGroup.appendChild(el('line', {
          x1: xEnd - 5, y1: trebleTopY, x2: xEnd - 5, y2: bassTopY + STAFF_HEIGHT,
          stroke: '#1d242b', 'stroke-width': 1.2,
        }));
        sysGroup.appendChild(el('line', {
          x1: xEnd, y1: trebleTopY, x2: xEnd, y2: bassTopY + STAFF_HEIGHT,
          stroke: '#1d242b', 'stroke-width': 3.5,
        }));
      } else {
        sysGroup.appendChild(el('line', {
          x1: xEnd, y1: trebleTopY, x2: xEnd, y2: bassTopY + STAFF_HEIGHT,
          stroke: '#555d66', 'stroke-width': 1.2,
        }));
      }

      layout.measures.push({
        index: mIdx,
        systemIndex: sysIdx,
        xStart,
        xEnd,
        noteStartX,
        noteEndX,
        yTop: trebleTopY - 18,
        yBottom: bassTopY + STAFF_HEIGHT + 18,
        beatsPerMeasure,
      });

      // Helper to convert beat -> X inside this measure
      const beatToX = (beat) => {
        const frac = Math.max(0, Math.min(1, beat / beatsPerMeasure));
        return noteStartX + frac * (noteEndX - noteStartX);
      };

      // Render RH (Treble) and LH (Bass) events
      const hands = [
        { key: 'rh', clef: 'treble', staffTopY: trebleTopY, enabled: showRH, color: '#0f766e', mutedColor: '#cbd5e1' },
        { key: 'lh', clef: 'bass', staffTopY: bassTopY, enabled: showLH, color: '#c2410c', mutedColor: '#cbd5e1' },
      ];

      hands.forEach(({ key, clef, staffTopY, enabled, color, mutedColor }) => {
        const events = measure[key] || [];
        const fill = enabled ? color : mutedColor;

        events.forEach((ev, evIdx) => {
          const noteId = `m${mIdx}_${key}_${evIdx}`;
          const nx = beatToX(Number(ev.beat) || 0);
          const dur = Math.max(0.25, Number(ev.duration) || 1);
          const pitches = (ev.pitches || []).map(parsePitch).filter(Boolean);
          const isRest = Boolean(ev.rest) || pitches.length === 0;

          const g = el('g', {
            class: `note-group${selectedNoteId === noteId ? ' selected-edit' : ''}`,
            'data-note-id': noteId,
            'data-measure': mIdx,
            'data-hand': key,
          });

          if (onNoteClick) {
            g.addEventListener('click', (e) => {
              e.stopPropagation();
              onNoteClick({ noteId, measureIndex: mIdx, hand: key, evIndex: evIdx, event: ev, clientX: e.clientX, clientY: e.clientY });
            });
          }

          if (isRest) {
            drawRest(g, nx, staffTopY, dur, enabled ? '#64748b' : '#cbd5e1');
          } else {
            // Sort pitches low -> high
            pitches.sort((a, b) => a.diatonicIndex - b.diatonicIndex);
            const ys = pitches.map((p) => diatonicToY(p.diatonicIndex, staffTopY, clef));
            const avgY = ys.reduce((a, b) => a + b, 0) / ys.length;
            const middleLineY = staffTopY + 2 * LINE_SPACING;
            const stemUp = avgY >= middleLineY;
            const isOpen = dur >= 2;
            const isWhole = dur >= 3.9;
            const isDotted = Math.abs(dur - 3) < 0.05 || Math.abs(dur - 1.5) < 0.05;
            const isEighth = dur <= 0.6;

            // Ledger lines
            pitches.forEach((p, i) => {
              const ny = ys[i];
              drawLedgerLines(g, nx, ny, staffTopY);
            });

            // Stem (for non-whole notes)
            if (!isWhole) {
              const topNoteY = Math.min(...ys);
              const botNoteY = Math.max(...ys);
              const stemX = stemUp ? nx + 5.8 : nx - 5.8;
              const stemY1 = stemUp ? botNoteY - 1 : topNoteY + 1;
              const stemY2 = stemUp ? topNoteY - 30 : botNoteY + 30;
              g.appendChild(el('line', {
                x1: stemX, y1: stemY1, x2: stemX, y2: stemY2,
                stroke: fill, 'stroke-width': 1.6, 'stroke-linecap': 'round',
              }));

              // Eighth flag
              if (isEighth) {
                const flagPath = stemUp
                  ? `M ${stemX} ${stemY2} C ${stemX + 8} ${stemY2 + 6}, ${stemX + 10} ${stemY2 + 13}, ${stemX + 4} ${stemY2 + 19}`
                  : `M ${stemX} ${stemY2} C ${stemX + 8} ${stemY2 - 6}, ${stemX + 10} ${stemY2 - 13}, ${stemX + 4} ${stemY2 - 19}`;
                g.appendChild(el('path', {
                  d: flagPath, fill: 'none', stroke: fill, 'stroke-width': 2.1, 'stroke-linecap': 'round',
                }));
              }
            }

            // Noteheads, accidentals, dots, and optional beginner labels
            pitches.forEach((p, i) => {
              const ny = ys[i];

              // Accidental (only draw if not already implied by key sig, or always if explicit sharp/flat)
              const inKeyAcc = keyInfo.accidentals.includes(p.letter);
              if (p.acc === '#' && !(inKeyAcc && keyInfo.type === 'sharp')) {
                g.appendChild(el('text', {
                  x: nx - 15, y: ny + 4.5, 'font-size': 15, fill, 'font-family': 'serif',
                }, '♯'));
              } else if (p.acc === 'b' && !(inKeyAcc && keyInfo.type === 'flat')) {
                g.appendChild(el('text', {
                  x: nx - 15, y: ny + 4.5, 'font-size': 15, fill, 'font-family': 'serif',
                }, '♭'));
              } else if (p.acc === '' && inKeyAcc) {
                g.appendChild(el('text', {
                  x: nx - 15, y: ny + 4.5, 'font-size': 14, fill, 'font-family': 'serif',
                }, '♮'));
              }

              // Notehead ellipse
              g.appendChild(el('ellipse', {
                cx: nx, cy: ny,
                rx: isWhole ? 7 : 6.4,
                ry: 4.8,
                transform: isWhole ? '' : `rotate(-18 ${nx} ${ny})`,
                fill: isOpen ? '#fdfcf8' : fill,
                stroke: fill,
                'stroke-width': isOpen ? 2.1 : 1,
                class: 'notehead',
              }));

              // Augmentation dot
              if (isDotted) {
                g.appendChild(el('circle', {
                  cx: nx + 11, cy: ny - 1, r: 2.2, fill,
                }));
              }

              // Beginner note name label inside or below notehead
              if (showLabels && enabled) {
                g.appendChild(el('text', {
                  x: nx,
                  y: ny + 2.7,
                  'text-anchor': 'middle',
                  'font-size': p.shortName.length > 1 ? 6.5 : 7.5,
                  'font-weight': 800,
                  'font-family': 'Plus Jakarta Sans, sans-serif',
                  fill: isOpen ? fill : '#ffffff',
                  'pointer-events': 'none',
                }, p.shortName));
              }
            });
          }

          sysGroup.appendChild(g);
          layout.noteElements.set(noteId, g);
        });
      });
    }

    svgEl.appendChild(sysGroup);
  }

  return layout;
}

function drawLedgerLines(group, x, y, staffTopY) {
  const topY = staffTopY;
  const botY = staffTopY + STAFF_HEIGHT;

  if (y <= topY - LINE_SPACING + 1) {
    for (let ly = topY - LINE_SPACING; ly >= y - 1; ly -= LINE_SPACING) {
      group.appendChild(el('line', {
        x1: x - 10, y1: ly, x2: x + 10, y2: ly,
        stroke: '#555d66', 'stroke-width': 1.2,
      }));
    }
  } else if (y >= botY + LINE_SPACING - 1) {
    for (let ly = botY + LINE_SPACING; ly <= y + 1; ly += LINE_SPACING) {
      group.appendChild(el('line', {
        x1: x - 10, y1: ly, x2: x + 10, y2: ly,
        stroke: '#555d66', 'stroke-width': 1.2,
      }));
    }
  }
}

function drawRest(group, x, staffTopY, dur, color) {
  if (dur >= 3.9) {
    // Whole rest: hangs from 4th line (second from top)
    group.appendChild(el('rect', {
      x: x - 6, y: staffTopY + LINE_SPACING, width: 12, height: 5, fill: color, rx: 1,
    }));
  } else if (dur >= 1.9) {
    // Half rest: sits on 3rd line (middle)
    group.appendChild(el('rect', {
      x: x - 6, y: staffTopY + 2 * LINE_SPACING - 5, width: 12, height: 5, fill: color, rx: 1,
    }));
  } else if (dur >= 0.9) {
    // Quarter rest
    group.appendChild(el('text', {
      x: x - 4, y: staffTopY + 32, 'font-size': 28, fill: color, 'font-family': 'serif',
    }, '𝄽'));
  } else {
    // Eighth rest
    group.appendChild(el('text', {
      x: x - 4, y: staffTopY + 28, 'font-size': 22, fill: color, 'font-family': 'serif',
    }, '𝄾'));
  }
}

/**
 * Compute the exact pixel coordinates of the moving playhead bar for any continuous globalBeat.
 */
export function getPlayheadCoords(layout, globalBeat, svgEl) {
  if (!layout || !layout.measures.length) return null;
  const bpm = layout.beatsPerMeasure;
  const maxMeasureIdx = layout.measures.length - 1;
  const rawMeasureIdx = Math.floor(globalBeat / bpm);
  const measureIdx = Math.max(0, Math.min(maxMeasureIdx, rawMeasureIdx));
  const localBeat = Math.max(0, Math.min(bpm, globalBeat - measureIdx * bpm));
  const m = layout.measures[measureIdx];

  const svgX = m.noteStartX + (localBeat / bpm) * (m.noteEndX - m.noteStartX);
  const scale = svgEl.clientWidth / layout.width;

  return {
    x: svgX * scale,
    yTop: m.yTop * scale,
    height: (m.yBottom - m.yTop) * scale,
    measureIndex: measureIdx,
    systemIndex: m.systemIndex,
  };
}
