// Bottom lines are diatonic indices, with C0 = 0. Clefs never transpose MIDI.
export const clefs={
 treble:{glyph:'\ue050',bottom:30,line:2},
 bass:{glyph:'\ue062',bottom:18,line:4},
 alto:{glyph:'\ue05c',bottom:24,line:3},
 tenor:{glyph:'\ue05c',bottom:22,line:4}
}
export function readClef(node){
 const get=key=>node.querySelector(key)?.textContent.trim()
 if(Number(get('clef-octave-change')||0))return null
 const sign=get('sign'),line=Number(get('line')||({G:2,F:4,C:3})[sign])
 return ({G2:'treble',F4:'bass',C3:'alto',C4:'tenor'})[sign+line]
}
export function finishClefs(measure,active){
 // Backups can place an earlier change later in MusicXML document order.
 const unique=new Map()
 for(const change of measure.changes)unique.set(change.hand+':'+change.beat,change)
 const ordered=[...unique.values()].sort((a,b)=>a.beat-b.beat)
 measure.changes=[]
 for(const change of ordered){
  const {hand,beat,clef}=change
  if(!beat)measure.clefs[hand]=clef
  if(active[hand]===clef)continue
  active[hand]=clef
  measure.changes.push(change)
 }
 for(const hand of ['rh','lh']){
  const changes=measure.changes.filter(c=>c.hand===hand)
  for(const ev of measure[hand]){
   ev.clef=changes.findLast(c=>c.beat<=ev.beat+.00001)?.clef||measure.clefs[hand]
  }
 }
}
export function clefSummary(m,hand){
 return [m.clefs[hand],...m.changes.filter(c=>c.hand===hand&&c.beat>0)
  .map(c=>c.clef+' at +'+Number(c.beat.toFixed(3))+' quarter beats')].join(' → ')
}
