import {depth,engrave,details} from './sheet.js'
import {markings} from './articulations.js'
import {barAt} from './meter.js'
import {clefs} from './clefs.js'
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
const TOP_PADDING = 44;
const LEFT_MARGIN = 26;
const RIGHT_MARGIN = 22;

// Bravura glyphs use one em per four staff spaces, anchored on the clef line.
function drawClef(group, name, x, top, hand, measure, beat, small=false) {
  const c=clefs[name], size=small?33:44
  group.appendChild(el('text',{
    x,y:top+(5-c.line)*LINE_SPACING,'font-family':'Bravura','font-size':size,
    fill:'#172f3d',class:small?'clef change':'clef header','data-hand':hand,
    'data-clef':name,'data-measure':measure,'data-beat':beat,
    'aria-label':name+' clef','pointer-events':'none'
  },c.glyph))
}
const keySteps={
 treble:[[8,5,9,6,3,7,4],[4,7,3,6,2,5,1]],
 bass:[[6,3,7,4,1,5,2],[2,5,1,4,0,3,-1]],
 alto:[[7,4,8,5,2,6,3],[3,6,2,5,1,4,0]],
 tenor:[[2,6,3,7,4,8,5],[5,8,4,7,3,6,2]]
}
function xAt(m,beat){
 const f=Math.min(1,Math.max(0,beat/m.beatsPerMeasure))
 let x=m.baseX+f*(m.noteEndX-m.baseX-m.slots.length*34)
 for(const slot of m.slots){
   // Spread the extra space over the preceding interval so the cursor never jumps.
   x+=34*(beat>=slot.at?1:Math.max(0,(beat-slot.prev)/(slot.at-slot.prev)))
 }
 return x
}

function diatonicToY(diatonicIndex, staffTopY, clef) {
  const bottomDiatonic = clefs[clef].bottom;
  const bottomY = staffTopY + STAFF_HEIGHT;
  const stepsFromBottom = diatonicIndex - bottomDiatonic;
  return bottomY - stepsFromBottom * HALF_STEP;
}

// Measure the actual notes outside the grand staff, including octave labels.
// Keep compact spacing on ordinary rows and reserve room only where needed.
export function staffBounds(measure){
  let top=-18,bottom=SYSTEM_HEIGHT+18
  for(const hand of ['rh','lh']){
    const staff=hand==='rh'?0:SYSTEM_HEIGHT-STAFF_HEIGHT
    for(const event of measure[hand]){
      const clef=event.clef||measure.clefs?.[hand]||(hand==='rh'?'treble':'bass')
      const count=Object.keys(event.marks||{}).length
      const padding=count?(Object.values(event.marks).every(side=>side==='auto')?15:42)+count*12:0
      if(event.rest&&count){
        top=Math.min(top,staff-32)
        bottom=Math.max(bottom,staff+STAFF_HEIGHT+32)
      }
      for(const name of event.pitches||[]){
        const pitch=parsePitch(name)
        if(!pitch)continue
        const y=diatonicToY(pitch.diatonicIndex+(event.displaySteps||0),staff,clef)
        top=Math.min(top,y-Math.max(padding,event.displaySteps<0?36:18))
        bottom=Math.max(bottom,y+Math.max(padding,event.displaySteps>0?36:18))
      }
    }
  }
  return {top,bottom}
}

/**
 * Render the entire piece as a full-page SVG Grand Staff and return exact layout geometry
 * for smooth 60fps playhead tracking and click-to-edit / click-to-jump.
 */
export function renderScore(svgEl, piece, options = {}) {
  const {
    printed=false,showFingers=true,
    showLabels = true,
    showRH = true,
    showLH = true,
    selectedBars = null,
    selectedNoteId = null,
    containerWidth = 920,
    onMeasureClick = null,
    onNoteClick = null,
  } = options;

  svgEl.innerHTML = '';

  const width = Math.max(640, Math.min(2400, Math.round(containerWidth)));
  const measuresPerSystem = width < 720 ? 2 : width < 900 ? 3 : Math.max(4, Math.floor(width / 230));
  const changed=i=>i===0||piece.measures[i].timeSignature!==piece.measures[i-1].timeSignature
  const meterWidth=i=>piece.measures[i].timeSignature?.length>3?36:28
  const totalMeasures = piece.measures.length;
  const systems = [];
  const tail=m=>m.size-Math.max(0,...[...m.rh,...m.lh].map(e=>e.beat).filter(b=>b<m.size))
  piece.measures.forEach((measure, i) => {
    const key = measure.keySignature || piece.keySignature || 'C';
    const last = systems.at(-1);
    const extra=34*new Set((measure.changes||[]).map(c=>c.beat)).size
    const budget=width-124-(KEY_SIGNATURES[key]?.accidentals.length||0)*11
    const dense=[...measure.rh,...measure.lh].some(e=>e.duration<1)
    const spacing=printed?Math.max(...[measure.rh,measure.lh].map(es=>new Set(es.map(e=>e.beat)).size))*26+42:0
    const needed=extra+(i&&changed(i)?meterWidth(i):0)+Math.max(spacing,148,34+measure.size*(dense?72:43))
    // Start a fresh line if a signature cannot fit after a short final note.
    const leading=(i&&changed(i)?meterWidth(i):0)+((measure.changes||[]).some(c=>!c.beat)?34:0)
    const clearance=Math.max(last?.clearance||0,i&&leading?(26+leading)/tail(piece.measures[i-1]):0)
    const crowded=last&&clearance*((last.beats||0)+measure.size)+26+(last.extra||0)+extra>budget
    if (!last || crowded || last.count === measuresPerSystem || last.key !== key || last.used+needed>budget) {
      systems.push({start: i, count: 1, key,used:needed,beats:measure.size,clearance:0,extra});
    } else {last.count++;last.used+=needed;last.clearance=clearance;last.beats+=measure.size;last.extra+=extra}
  });
  const numSystems = systems.length;
  const bounds=piece.measures.map(staffBounds)
  // Keep octave brackets beyond ledger lines, including notes on the staff.
  for(const [i,m] of piece.measures.entries()){
    for(const ev of [...m.rh,...m.lh]){
      if(ev.displaySteps<0)bounds[i].top=Math.min(-46,bounds[i].top)
      if(ev.displaySteps>0)bounds[i].bottom=Math.max(SYSTEM_HEIGHT+42,bounds[i].bottom)
    }
  }
  for(const c of piece.curves||[]){
    for(let i=c.from.i;i<=c.to.i;i++){
      const b=bounds[i],pad=c.kind==='tie'?10:38
      b.top=Math.min(b.top,-18-pad)
      b.bottom=Math.max(b.bottom,SYSTEM_HEIGHT+18+pad)
    }
  }
  const gap=printed?128:GRAND_GAP
  if(printed)for(const b of bounds){
    b.top=Math.min(b.top,-86)
    b.bottom=Math.max(b.bottom+gap-GRAND_GAP,STAFF_HEIGHT+gap+120)
  }
  if(showFingers&&piece.notes.some(e=>e.node.querySelector('technical > fingering'))){
    for(const b of bounds){b.top-=48;b.bottom+=48}
  }
  let totalHeight=TOP_PADDING
  for(const row of systems){
    const span=bounds.slice(row.start,row.start+row.count)
    row.upper=Math.min(...span.map(b=>b.top))
    totalHeight+=-18-row.upper
    row.top=totalHeight
    row.bottom=Math.max(...span.map(b=>b.bottom))
    // The bracket follows the outermost note on the line, even in shorter bars.
    for(const [i,b] of span.entries()){
      const m=piece.measures[row.start+i]
      for(const ev of [...m.rh,...m.lh]){
        if(ev.displaySteps<0)b.top=row.upper
        if(ev.displaySteps>0)b.bottom=row.bottom
      }
    }
    totalHeight+=row.bottom-18+SYSTEM_MARGIN_Y
  }
  totalHeight+=46-SYSTEM_MARGIN_Y

  svgEl.setAttribute('viewBox', `0 0 ${width} ${totalHeight}`);
  svgEl.setAttribute('width', width);
  svgEl.setAttribute('height', totalHeight);

  const layout = {
    width,
    height: totalHeight,
    systems: [],
    measures: [],
    noteElements: new Map(), // noteId -> <g>
  };

  const anchors=new Map()
  const clefWidth = 46;


  for (let sysIdx = 0; sysIdx < numSystems; sysIdx++) {
    const trebleTopY = systems[sysIdx].top;
    const bassTopY = trebleTopY + STAFF_HEIGHT + gap;
    const {start:sysStartMeasure, count:sysMeasureCount, key} = systems[sysIdx];
    const keyInfo = KEY_SIGNATURES[key] || KEY_SIGNATURES.C;
    const numAccidentals = keyInfo.accidentals.length;
    const keySigWidth = numAccidentals > 0 ? numAccidentals * 11 + 12 : 6;

    const headerWidth = clefWidth + keySigWidth + (changed(sysStartMeasure)?meterWidth(sysStartMeasure):0);
    const usableWidth = width - LEFT_MARGIN - RIGHT_MARGIN;
    const measuresAreaX = LEFT_MARGIN + headerWidth;
    const measuresAreaWidth = usableWidth - headerWidth;
    const row=piece.measures.slice(sysStartMeasure,sysStartMeasure+sysMeasureCount)
    const slots=row.map((m,i)=>{
      const changes=(m.changes||[]).filter(c=>c.beat<m.size&&(i>0||c.beat>0))
      const beats=[...new Set(changes.map(c=>c.beat))]
      const onsets=[...m.rh,...m.lh].map(e=>e.beat)
      return beats.map(at=>({at,prev:Math.max(0,...onsets.filter(b=>b<at),...beats.filter(b=>b<at)),
        changes:changes.filter(c=>c.beat===at)}))
    })
    const insets=row.map((m,i)=>i&&changed(sysStartMeasure+i)?meterWidth(sysStartMeasure+i):0)
    // Allocate rhythmic space per quarter. Keep inline symbols and minimum
    // note clearances outside that budget, including on a short final row.
    const extras=row.map((_,i)=>34*slots[i].length+insets[i])
    const beats=row.reduce((sum,m)=>sum+m.size,0)
    const available=measuresAreaWidth-extras.reduce((sum,n)=>sum+n,0)-26
    const previous=layout.systems.at(-1)?.stride
    const cap=sysIdx===numSystems-1&&previous?previous*1.35:Infinity
    const requested=row.map(m=>Math.max(38,printed?26*Math.max(...[m.rh,m.lh].map(h=>new Set(h.map(e=>e.beat)).size)):0))
    const fit=Math.min(1,Math.max(1,available)/requested.reduce((a,b)=>a+b,0))
    const minimum=requested.map(n=>n*fit)
    // Keep the last note clear of the next barline even with short subdivisions.
    const tails=row.map(tail)
    const leading=row.map((m,i)=>insets[i]+(slots[i].some(s=>s.at===0)?34:0))
    function widths(rate){
      return row.map((m,i)=>{
        const header=leading[i+1]||0
        const span=Math.max(minimum[i],rate*m.size)
        const reserve=i+1<row.length?Math.max(0,26+header-span*tails[i]/m.size):0
        return span-header+reserve
      })
    }
    let low=0,high=measuresAreaWidth/beats
    for(let n=0;n<32;n++){
      const mid=(low+high)/2
      if(widths(mid).reduce((a,b)=>a+b,0)>available)high=mid
      else low=mid
    }
    const stride=Math.min(low,Math.max(cap,...minimum.map((v,i)=>v/row[i].size)))
    const spans=widths(stride)
    const rowEnd=measuresAreaX+26+spans.reduce((s,v,i)=>s+v+extras[i],0)
    let nextX=measuresAreaX

    layout.systems.push({
      index: sysIdx,stride,
      trebleTopY,
      bassTopY,
      yTop: trebleTopY + systems[sysIdx].upper,
      yBottom: trebleTopY + systems[sysIdx].bottom,
      height: systems[sysIdx].bottom-systems[sysIdx].upper,
    });

    const segments=new Map()
    const sysGroup = el('g', { class: 'system-group' });

    // 1. Draw 5 staff lines for Treble & Bass
    for (let i = 0; i < 5; i++) {
      const ty = trebleTopY + i * LINE_SPACING;
      const by = bassTopY + i * LINE_SPACING;
      sysGroup.appendChild(el('line', {
        x1: LEFT_MARGIN, y1: ty, x2: rowEnd, y2: ty,
        stroke: '#555d66', 'stroke-width': 1,
      }));
      sysGroup.appendChild(el('line', {
        x1: LEFT_MARGIN, y1: by, x2: rowEnd, y2: by,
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

    const initial=row[0].clefs||{rh:'treble',lh:'bass'}
    for(const [hand,top] of [['rh',trebleTopY],['lh',bassTopY]]){
      const name=initial[hand]
      drawClef(sysGroup,name,LEFT_MARGIN+6,top,hand,sysStartMeasure,0)
      const sharp=keyInfo.type==='sharp'
      for(let k=0;k<numAccidentals;k++){
        const steps=keySteps[name][sharp?0:1][k]
        sysGroup.appendChild(el('text',{
          x:LEFT_MARGIN+clefWidth+k*11,y:top+STAFF_HEIGHT-steps*HALF_STEP,
          'font-size':39,'font-family':'Bravura',fill:'#1d242b',class:'key-signature'
        },sharp?'\ue262':'\ue260'))
      }
    }

    function drawMeter(index,x){
      const sig=piece.measures[index].timeSignature
      const {num,den}=parseTimeSignature(sig)
      const group=el('g',{class:'time-signature','data-measure':index,'aria-label':sig,'pointer-events':'none'})
      for(const y of [trebleTopY,bassTopY]){
        for(const [value,offset] of [[num,19],[den,41]]){
          group.appendChild(el('text',{x,y:y+offset,'font-size':21,'font-weight':800,
            'text-anchor':'middle','font-family':'Georgia, serif',fill:'#1d242b'},String(value)))
        }
      }
      sysGroup.appendChild(group)
    }
    if(changed(sysStartMeasure))drawMeter(sysStartMeasure,measuresAreaX-meterWidth(sysStartMeasure)/2)

    // 6. Measures in this system
    for (let mOffset = 0; mOffset < sysMeasureCount; mOffset++) {
      const mIdx = sysStartMeasure + mOffset;
      const measure = piece.measures[mIdx];
      const beatsPerMeasure=measure.size
      const measureWidth=spans[mOffset]+extras[mOffset]+(mOffset===row.length-1?26:0)
      const xStart=nextX
      nextX+=measureWidth
      const xEnd = xStart + measureWidth;
      if(insets[mOffset])drawMeter(mIdx,xStart+insets[mOffset]/2+2)
      const noteStartX = xStart + insets[mOffset] + 16;
      const next=mOffset+1
      const bridge=next<row.length&&(!selectedBars||(selectedBars.has(mIdx)&&selectedBars.has(mIdx+1)))
      const symbols=bridge?leading[next]:0
      const room=Math.max(0,stride*tails[mOffset]-26)
      const noteEndX=bridge?xEnd+16+Math.min(symbols,room):xEnd-10;

      const isInLoop = selectedBars?.has(mIdx);

      // Interactive measure hit zone
      const hitRect = el('rect', {
        x: xStart,
        y: trebleTopY+bounds[mIdx].top,
        width: measureWidth,
        height: bounds[mIdx].bottom-bounds[mIdx].top,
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
        y: trebleTopY + bounds[mIdx].top - 1, class:'bar-number',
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
        index: mIdx,at:measure.at,
        systemIndex: sysIdx,
        xStart,
        xEnd,
        baseX:noteStartX,slots:slots[mOffset],noteStartX,
        noteEndX,
        yTop: trebleTopY+bounds[mIdx].top,
        yBottom: trebleTopY+bounds[mIdx].bottom,
        beatsPerMeasure,
      });

      const geometry=layout.measures.at(-1)
      const beatToX=beat=>xAt(geometry,beat)
      geometry.noteStartX=beatToX(0)
      // Only excess glyph clearance may require a non-linear final interval.
      geometry.playheadGap=bridge?Math.max(0,symbols-room):0
      geometry.lastOnset=Math.max(beatsPerMeasure-tails[mOffset],...geometry.slots.map(s=>s.at))
      for(const slot of geometry.slots){
        for(const {hand,clef} of slot.changes){
          drawClef(sysGroup,clef,beatToX(slot.at)-43,hand==='rh'?trebleTopY:bassTopY,
            hand,mIdx,slot.at,true)
        }
      }

      const hands = [
        { key: 'rh', clef: 'treble', staffTopY: trebleTopY, enabled: showRH, color: '#0f766e', mutedColor: '#cbd5e1' },
        { key: 'lh', clef: 'bass', staffTopY: bassTopY, enabled: showLH, color: '#c2410c', mutedColor: '#cbd5e1' },
      ];

      hands.forEach(({ key, clef:defaultClef, staffTopY, mutedColor }) => {
        const events = measure[key] || [];
        const accidentals = new Map();


        events.forEach((ev, evIdx) => {
          if(ev.rest&&ev.node?.getAttribute?.('print-object')==='no')return
          const hand=ev.hand||key
          const {enabled,color}=hands[hand==='rh'?0:1]
          const fill=enabled?color:mutedColor
          const clef=ev.clef||measure.clefs?.[key]||defaultClef
          const noteId = `m${mIdx}_${key}_${evIdx}`;
          const nx = ev.rest&&ev.duration===beatsPerMeasure ? (xStart+xEnd)/2 : beatToX(Number(ev.beat) || 0);
          const dur = Math.max(0.25, Number(ev.duration) || 1);
          const pitches = (ev.pitches || []).map(parsePitch).filter(Boolean);
          const isRest = Boolean(ev.rest) || pitches.length === 0;

          const g = el('g', {
            class: `note-group${selectedNoteId === noteId ? ' selected-edit' : ''}`,
            'data-note-id': noteId,
            'data-measure': mIdx,
            'data-hand':hand,'data-staff':key==='rh'?1:2,'data-clef':clef,
          });

          if (onNoteClick) {
            g.addEventListener('click', (e) => {
              e.stopPropagation();
              onNoteClick({ noteId, measureIndex: mIdx, hand, staff:key, evIndex: evIdx, event: ev, clientX: e.clientX, clientY: e.clientY });
            });
          }

          if (isRest) {
            const overlap=events.some(e=>!e.rest&&e.beat<ev.beat+dur&&e.beat+e.duration>ev.beat)
            const offset=overlap?(ev.node?.querySelector('voice')?.textContent==='2'?30:-30):0
            anchors.set(ev,{x:nx,y:staffTopY+offset+22,staffTopY,stemUp:false,whole:true,fill,sys:sysIdx})
            drawRest(g, nx, staffTopY+offset, dur, enabled ? '#64748b' : '#cbd5e1',dur===beatsPerMeasure);
          } else {
            // Sort pitches low -> high
            pitches.sort((a, b) => a.diatonicIndex - b.diatonicIndex);
            const ys = pitches.map((p) => diatonicToY(p.diatonicIndex+(ev.displaySteps||0), staffTopY, clef));
            if(ev.octaveSpan){
              const beat=measure.at+ev.beat
              const part=segments.get(ev.octaveSpan)||{below:ev.displaySteps>0,fill,
                start:measuresAreaX+16,left:nx,right:nx,first:beat,last:beat}
              part.left=Math.min(part.left,nx)
              part.right=Math.max(part.right,nx)
              part.first=Math.min(part.first,beat)
              part.last=Math.max(part.last,beat)
              segments.set(ev.octaveSpan,part)
            }
            const avgY = ys.reduce((a, b) => a + b, 0) / ys.length;
            const middleLineY = staffTopY + 2 * LINE_SPACING;
            const chord=ev.markGroup||[ev]
            const chordYs=chord.length===1?ys:chord.map(e=>diatonicToY(
              parsePitch(e.pitches[0]).diatonicIndex+(e.displaySteps||0),staffTopY,e.clef||clef))
            const written=chord[0].node?.querySelector?.('stem')?.textContent
            const stemUp=written==='up'||(written!=='down'&&(Math.min(...chordYs)+Math.max(...chordYs))/2>middleLineY)
            const isOpen = dur >= 2;
            const isWhole = dur >= 3.9;
            const isDotted = printed?!!ev.node.querySelector("dot"):Math.abs(dur - 3) < 0.05 || Math.abs(dur - 1.5) < 0.05;
            const isEighth = dur <= 0.6;

            anchors.set(ev,{x:nx,y:avgY,staffTopY,stemUp,fill,sys:sysIdx,whole:isWhole})
            // Ledger lines
            pitches.forEach((p, i) => {
              const ny = ys[i];
              drawLedgerLines(g, nx, ny, staffTopY);
            });

            // Stem (for non-whole notes)
            if (!isWhole && ev===chord[0] && !(printed&&depth(ev))) {
              const topNoteY = Math.min(...chordYs);
              const botNoteY = Math.max(...chordYs);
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

              // Accidentals last for one bar on one staff and octave.
              const implied = keyInfo.accidentals.includes(p.letter)
                ? (keyInfo.type === 'sharp' ? '#' : 'b') : '';
              const prior = accidentals.get(p.diatonicIndex) ?? implied;
              if (!ev.stop) accidentals.set(p.diatonicIndex, p.acc);
              if (!ev.stop && prior !== p.acc) {
                g.appendChild(el('text', {
                  x: nx - 19, y: ny, 'font-size': 39, fill, 'font-family': 'Bravura',
                }, p.acc === '#' ? '\ue262' : p.acc === 'b' ? '\ue260' : '\ue261'));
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

    drawOctaves(sysGroup,segments,systems[sysIdx],width)
    svgEl.appendChild(sysGroup);
  }

  if(printed)engrave(svgEl,piece,anchors,layout)
  drawMarkings(anchors,layout)
  if(printed||showFingers)details(svgEl,piece,anchors,layout,at=>{
   const m=layout.measures[barAt(layout.measures,at)]
   return {i:m.systemIndex,x:xAt(m,at-m.at)}
  },printed,showFingers)
  drawCurves(svgEl,piece.curves||[],anchors,layout)
  return layout;
}

// Draw one label per span on each line, including chords and wrapped lines.
function drawOctaves(group,segments,row,width){
 for(const [span,part] of segments){
  const {below,fill,left,right,first,last}=part
  const y=row.top+(below?row.bottom-12:row.upper+16)
  const x=first>span.first?part.start:left
  const continues=last<span.last
  const end=continues?width-RIGHT_MARGIN:Math.min(width-RIGHT_MARGIN,right+12)
  const mark=el('g',{'pointer-events':'none',fill})
  mark.appendChild(el('text',{x,y,'text-anchor':'middle','font-size':16,
    'font-family':'Georgia,serif','font-style':'italic','font-weight':700,
    class:'octave-mark'},below?'8vb':'8va'))
  if(span.first!==span.last&&end>x+14){
   const lineY=y-5
   mark.appendChild(el('line',{class:'octave-line',x1:x+14,x2:end,y1:lineY,y2:lineY,
    stroke:fill,'stroke-dasharray':'5 3'}))
   if(!continues)mark.appendChild(el('line',{x1:end,x2:end,y1:lineY,y2:lineY+(below?-7:7),stroke:fill}))
  }
  group.appendChild(mark)
 }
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

function drawRest(group,x,top,duration,fill,wholeBar){
  const glyph=wholeBar||duration>=3.9?'\ue4e3':duration>=1.9?'\ue4e4':duration>=.9?'\ue4e5':duration>=.49?'\ue4e6':'\ue4e7'
  const y=top+(glyph==='\ue4e3'?1:2)*LINE_SPACING
  group.appendChild(el('text',{x,y,'text-anchor':'middle','font-family':'Bravura','font-size':42,fill},glyph))
  if(!wholeBar&&[.75,1.5,3].includes(duration))
    group.appendChild(el('circle',{cx:x+10,cy:top+1.5*LINE_SPACING,r:2,fill}))
}

/**
 * Compute the exact pixel coordinates of the moving playhead bar for any continuous globalBeat.
 */
export function getPlayheadCoords(layout, globalBeat, svgEl) {
  if (!layout || !layout.measures.length) return null;
  const measureIdx=barAt(layout.measures,globalBeat)
  const m=layout.measures[measureIdx]
  const localBeat=Math.max(0,Math.min(m.beatsPerMeasure,globalBeat-m.at))

  let svgX = xAt(m,localBeat);
  if(m.playheadGap && localBeat>m.lastOnset){
    const progress=(localBeat-m.lastOnset)/(m.beatsPerMeasure-m.lastOnset)
    svgX+=m.playheadGap*progress
  }
  const scale = svgEl.clientWidth / layout.width;

  return {
    x: svgX * scale,
    yTop: m.yTop * scale,
    height: (m.yBottom - m.yTop) * scale,
    measureIndex: measureIdx,
    systemIndex: m.systemIndex,
    favorBass: m.yBottom-layout.systems[m.systemIndex].bassTopY > STAFF_HEIGHT+18,
  };
}

// Split at rendered systems, which change with zoom and screen width.
function drawCurves(svg,curves,anchors,layout){
 const rows=layout.systems.map(()=>[])
 for(const [e,p] of anchors)rows[p.sys].push({...p,staff:e.staff})
 const group=el('g',{'pointer-events':'none','aria-hidden':'true'})
 for(const c of curves){
  const a=anchors.get(c.from),b=anchors.get(c.to)
  if(!a||!b)continue
  const tie=c.kind==='tie'
  const sign=c.side?(c.side==='above'?-1:1):tie?(a.stemUp?1:-1):(c.from.staff==='rh'?-1:1)
  const edge=p=>{
   const base=p.y+sign*(tie?6:!p.whole&&p.stemUp===(sign<0)?34:10)
   const mark=p[sign<0?'above':'below']??(p.stemUp===(sign<0)?p.stemEnd:null)
   return !tie&&mark!=null?sign*Math.max(sign*mark,sign*base):base
  }
  for(let i=a.sys;i<=b.sys;i++){
   const row=layout.systems[i]
   const first=i===a.sys,last=i===b.sys
   const x=first?a.x+(tie?5:0):layout.measures.find(m=>m.systemIndex===i).noteStartX-16
   const end=last?b.x-(tie?5:0):layout.width-RIGHT_MARGIN-2
   const w=end-x
   if(w<=0)continue
   const local=p=>edge(p)-layout.systems[p.sys].trebleTopY+row.trebleTopY
   let y=local(first?a:b),z=local(last?b:a)
   let lift=tie?Math.min(13,w*.25):Math.min(28,9+w*.055)
   if(!tie){
    const span=rows[i].filter(p=>p.staff===c.from.staff&&p.x>=x&&p.x<=end)
    const outside=Math.max(sign*y,sign*z,...span.map(p=>sign*edge(p)))
    if(!first)y=sign*outside
    if(!last)z=sign*outside
    for(const p of span){
     const t=(p.x-x)/w
     if(t>0&&t<1)lift=Math.max(lift,Math.min(60,sign*(edge(p)-y-(z-y)*t)/(3*t*(1-t))))
    }
   }
   const arc=(h,reverse)=> {
    const l=(2*y+z)/3+sign*h,r=(y+2*z)/3+sign*h
    return reverse?`C${end-w/3} ${r} ${x+w/3} ${l} ${x} ${y}`:`C${x+w/3} ${l} ${end-w/3} ${r} ${end} ${z}`
   }
   group.append(el('path',{class:'score-'+c.kind,fill:a.fill,
    d:`M${x} ${y} ${arc(lift,false)} ${arc(lift-(tie?2.4:3),true)} Z`}))
  }
 }
 svg.append(group)
}

// Place short marks nearest the note, weight marks next and holds outside.
// A dot in the staff belongs in a space, never on a staff line.
function drawMarkings(anchors,layout){
 for(const [ev,p] of anchors){
  if(!ev.marks||ev.markGroup[0]!==ev)continue
  const points=ev.markGroup.map(e=>anchors.get(e)).filter(Boolean)
  const group=layout.noteElements.get(ev.id)
  const top=Math.min(...points.map(q=>q.y)),bottom=Math.max(...points.map(q=>q.y))
  const offset={above:0,below:0}
  for(const [k,placement] of Object.entries(ev.marks)){
   const side=placement==='auto'?(p.stemUp?'below':'above'):placement
   const sign=side==='below'?1:-1
   const stem=points.some(q=>!q.whole&&q.stemUp===(sign<0))
   const outer=sign<0?top:bottom
   let y=outer+sign*((stem?39:12)+offset[side])
   if(k==='fermata')y=sign<0?Math.min(y,p.staffTopY-13):Math.max(y,p.staffTopY+STAFF_HEIGHT+13)
   if(y>=p.staffTopY-1&&y<=p.staffTopY+STAFF_HEIGHT+1){
    const line=Math.round((y-p.staffTopY)/LINE_SPACING)
    if(Math.abs(y-p.staffTopY-line*LINE_SPACING)<4)y=p.staffTopY+(line+sign*.5)*LINE_SPACING
   }
   const symbol=el('g',{class:'articulation','data-mark':k,transform:`translate(${p.x} ${y})`,
    fill:p.fill,stroke:p.fill,'stroke-width':2,'stroke-linecap':'round','stroke-linejoin':'round'})
   symbol.append(el('title',{},markings[k][0]+' · '+markings[k][1]))
   const path=(d,fill='none')=>symbol.append(el('path',{d,fill}))
   const dot=cy=>symbol.append(el('circle',{cx:0,cy,r:2.45,stroke:'none'}))
   switch(k){
    case 'staccato':dot(0);break
    case 'staccatissimo':path(`M-2.4 ${sign*3.5} H2.4 L0 ${-sign*3.5}Z`,p.fill);break
    case 'accent':path('M-6 -3.4 L6 0 L-6 3.4');break
    case 'tenuto':path('M-5.5 0 H5.5');break
    case 'strong-accent':{
     const dir=ev.markGroup.some(e=>e.node.querySelector('strong-accent[type="down"]'))?-1:1
     path(`M-4 ${4*dir} L0 ${-4*dir} L4 ${4*dir}`);break
    }
    case 'fermata':dot(-sign*1.5);path(`M-9 ${-sign*4} Q0 ${sign*15} 9 ${-sign*4}`);break
   }
   group.append(symbol)
   offset[side]=Math.abs(y-outer)-(stem?39:12)+(k==='staccato'?10:13)
   for(const q of points)q[side]=y+sign*(k==='fermata'?11:7)
  }
 }
}
