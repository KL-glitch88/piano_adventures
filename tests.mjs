// Run with node --test tests.mjs (Node 22+).
import test from 'node:test'
import assert from 'node:assert/strict'
import {Take,range,guideHand,gradeTake} from './score.js'
import {parsePitch,midiToPitch} from './music-utils.js'
import {MidiEngine} from './midi-engine.js'
test('All 88 piano keys round trip',()=>{
 for(let i=21;i<=108;i++)assert.equal(parsePitch(midiToPitch(i)).midi,i)
})
test('Wrong notes, missed attacks and partial chords affect the result',()=>{
 const t=new Take([60,64,67].map(midi=>({midi,at:0})))
 t.press(60,0,.1);t.press(60,0,.1)
 assert.deepEqual(t.stats(),{hits:1,total:3,extra:1,percent:25})
})
test('One strike cannot credit two nearby notes',()=>{
 const t=new Take([0,.25].map(at=>({at,midi:60})))
 t.press(60,.18,.3)
 assert.equal(t.pending().at,0)
 assert.equal(t.stats().hits,1)
})
test('Entering a tie mid-piece triggers one attack with remaining duration',()=>{
 const notes=range({size:3,attacks:[{at:105,len:9,hand:'rh'}]},36,38,'rh')
 assert.equal(notes.length,1);assert.equal(notes[0].len,6);assert.equal(notes[0].at,108)
})
test('MIDI input accepts note-on and zero-velocity release',()=>{
 const events=[]
 const midi=new MidiEngine({onNoteOn:n=>events.push(n),onNoteOff:n=>events.push(-n)})
 for(const data of [[144,60,90],[144,60,0]])midi._handleMessage({data})
 assert.deepEqual(events,[60,-60])
})


import {label,validateReview} from './verification.js'
test('Review status distinguishes original, raw and edited scores',()=>{
 assert.equal(label({}),'Unverified')
 assert.equal(label({report:{status:'verified'}}),'Verified')
 assert.equal(label({report:{status:'partial'}}),'Partially verified')
 assert.equal(label({report:{status:'verified'},edited:true}),'Manually edited')
})
test('Review pairing rejects mismatches and surfaces unresolved issues',async()=>{
 const file=new Blob(['test score'])
 const sha256=Buffer.from(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())).toString('hex')
 const doc={querySelectorAll:()=>[1]}
 const score={doc,title:'Example',timeSignature:'4/4',measures:[{bar:doc}],issues:[]}
 const meta={format:'piano-adventures/1',title:'Example',status:'verified',sha256,meters:['4/4'],measures_by_part:[1],pitched_notes:1,pages:[{pdf_page:1,first_measure:1,last_measure:1,pitched_notes:1}],changes:[],unresolved:[]}
 assert.equal((await validateReview(meta,score,file)).status,'verified')
 const mixed={...score,meters:['4/4','3/8']}
 assert.equal((await validateReview({...meta,meters:['3/8','4/4']},mixed,file)).status,'verified')
 await assert.rejects(validateReview(meta,mixed,file),/meter/)
 await assert.rejects(validateReview(meta,score,new Blob(['other'])),/differs/)
 await assert.rejects(validateReview({...meta,pages:[]},score,file),/incomplete/)
 meta.unresolved.push({bar:1,message:'Check fingering'})
 assert.equal((await validateReview(meta,score,file)).status,'partial')
})

import {keyFromFifths,KEY_SIGNATURES} from './music-utils.js'
import {pdfPages} from './verification.js'
test('Major and minor signatures use the same accidental order',()=>{
 for(let i=-7;i<=7;i++){
  const major=KEY_SIGNATURES[keyFromFifths(i)]
  const minor=KEY_SIGNATURES[keyFromFifths(i,'minor')]
  assert.equal(major.accidentals.length,Math.abs(i))
  assert.deepEqual(major.accidentals,minor.accidentals)
 }
 assert.equal(keyFromFifths(-1,'minor'),'Dm')
 assert.deepEqual(KEY_SIGNATURES[keyFromFifths(2)].accidentals,['F','C'])
})
test('Timed highlights skip missed notes and group rounded onsets',()=>{
 const t=new Take([{at:0,midi:60},{at:4,midi:64},{at:4.0005,midi:67},{at:4.01,midi:69}])
 const current=()=>t.group(t.upcoming(4)).map(n=>n.midi)
 t.press(65,4,.15)
 assert.deepEqual(current(),[64,67])
 const wait=new Take(t.notes)
 assert.ok(wait.press(67,4,null))
 assert.equal(wait.press(69,4,null),undefined)
 t.press(64,4,.15)
 assert.deepEqual(current(),[67])
 assert.equal(t.pending().midi,60)
})
test('Full PDF retains cover and gaps while scanner subsets use consecutive pages',()=>{
 const pages=[{pdf_page:2},{pdf_page:5}]
 const map=(...args)=>pdfPages(pages,...args).map(p=>p.pdf_page)
 assert.deepEqual(map(),[2,5])
 assert.deepEqual(map([2,5]),[1,2])
 assert.deepEqual(map([2,3]),[2,5])
 assert.deepEqual(map([2,5],'full'),[2,5])
 assert.deepEqual(map(undefined,'subset'),[1,2])
})

import {performancePlan} from './performance.js'
test('MIDI output releases repeats and cancels pending key releases on stop',()=>{
 const m=new MidiEngine({}),sent=[]
 m.port={send:x=>sent.push(x)}
 m.sendNote(60,2,.5);m.sendNote(60,1,1);m.panic();m.panic()
 assert.deepEqual(sent,[[144,60,64],[128,60,0],[144,60,127],[128,60,0]])
 assert.equal(m.active.size,0)
})
test('Unavailable MIDI falls back locally without emitting extra input',()=>{
 const m=new MidiEngine({})
 assert.equal(m.sendNote(60,1,1),false)
 m.port={send(){throw Error('removed')}}
 assert.equal(m.sendNote(60,1,1),false)
 assert.equal(m.port,undefined)
})
test('Fermata changes the Listen clock without moving the scoring target',()=>{
 const node={querySelectorAll:()=>[],querySelector:x=>x==='fermata'?{}:null}
 const score={size:3,measures:[{bar:{children:[]},lh:[],rh:[{node,id:'x',beat:1,duration:2}]}]}
 const notes=[{at:1,len:2,ids:['x']}]
 const plan=performancePlan(score,notes,{expression:true,pedal:'off'},3)
 assert.ok(Math.abs(plan.time(3)-4.1)<.001)
 assert.ok(Math.abs(plan.beat(plan.time(2.25))-2.25)<.001)
 assert.equal(notes[0].at,1);assert.equal(notes[0].len,2)
 assert.ok(Math.abs(performancePlan(score,notes,{expression:false},3).time(3)-3)<.001)
})
test('Bar sustain respects selection boundaries and does not extend a tie another bar',()=>{
 const score={size:3,measures:[]},notes=[{at:0,len:1,ids:['a']},{at:1,len:5,ids:['b','c']}]
 performancePlan(score,notes,{expression:true,pedal:'bar'},9)
 assert.deepEqual(notes.map(n=>n.off),[3,6])
})

import {finishClefs,readClef} from './clefs.js'
test('Clefs follow staff time even when a backup reverses document order',()=>{
 const active={rh:'bass',lh:'treble'}
 const m={clefs:{...active},changes:[{hand:'lh',beat:1.5,clef:'bass'},{hand:'rh',beat:0,clef:'treble'}],
   rh:[{beat:0}],lh:[{beat:0},{beat:1.5},{beat:2}]}
 finishClefs(m,active)
 assert.deepEqual(m.clefs,{rh:'treble',lh:'treble'})
 assert.deepEqual(m.lh.map(e=>e.clef),['treble','bass','bass'])
 assert.equal(m.rh[0].clef,'treble')
 assert.deepEqual(active,{rh:'treble',lh:'bass'})
})
test('Redundant and replaced declarations do not add extra clefs',()=>{
 const active={rh:'treble',lh:'bass'}
 const m={clefs:{...active},changes:['bass','treble'].map(clef=>({beat:1,hand:'rh',clef})),rh:[],lh:[]}
 finishClefs(m,active)
 assert.equal(m.changes.length,0)
})
test('Read standard clef signs and flag unsupported octave shifts',()=>{
 const clef=(sign,line,octave)=>readClef({querySelector:key=>({textContent:({sign,line,'clef-octave-change':octave})[key]||''})})
 assert.deepEqual([clef('G','2'),clef('F','4'),clef('C','3'),clef('C','4'),clef('F','4','-1')],['treble','bass','alto','tenor',null])
})

test('Automatic guide complements one hand and supports both hands',()=>{
 assert.equal(guideHand('auto','rh'),'lh')
 assert.equal(guideHand('auto','lh'),'rh')
 assert.equal(guideHand('auto','both'),'both')
 for(const choice of ['both','rh','lh','silent']){
  for(const hand of ['both','rh','lh'])assert.equal(guideHand(choice,hand),choice)
 }
})
test('Guide gain updates independently and is rebuilt after pause',async()=>{
 const {AudioEngine}=await import('./audio-engine.js')
 const engine=new AudioEngine()
 engine.ctx={currentTime:2,createGain:()=>({gain:{setTargetAtTime(v){this.value=v}},connect(){}})}
 engine.mixer=()=>({})
 engine.setGuideVolume(.5)
 const gain=engine.guideMixer()
 assert.equal(gain.gain.value,.5)
 engine.setGuideVolume(0)
 assert.equal(gain.gain.value,0)
 assert.equal(engine.settings.master,80)
 engine.bus={gain:{setTargetAtTime(){}},disconnect(){}}
 engine.wet={gain:{setTargetAtTime(){}}}
 engine.silence()
 assert.notEqual(engine.guideMixer(),gain)
 assert.equal(engine.guideGain.gain.value,0)
})

test('Play Along grades use absolute milliseconds, independent of tempo',()=>{
 for(const bpm of [60,120,180])for(const [ms,name] of [[75,'Master'],[76,'Expert'],[150,'Expert'],[151,'Rising Star'],[225,'Rising Star'],[226,'Explorer'],[300,'Explorer'],[301,'Starter'],[350,'Starter'],[351,'Try again']]){
  const t=new Take([{at:2,midi:60},{at:4,midi:62}])
  const unit=bpm/60000
  t.press(60,2-ms*unit,350*unit)
  t.press(62,4+ms*unit,350*unit)
  const g=gradeTake(t,bpm)
  assert.equal(g.name,name)
  assert.equal(g.mean,ms>350?null:ms)
 }
})
test('One substitution costs one target and an extra press enlarges the denominator',()=>{
 const t=new Take(Array.from({length:10},(_,at)=>({at,midi:60})))
 for(let i=0;i<9;i++)t.press(60,i,.35)
 t.press(61,9,.35)
 assert.deepEqual(gradeTake(t,60),{name:'Expert',stars:4,hits:9,total:10,wrong:1,extra:0,missed:0,accuracy:90,mean:0})
 t.press(60,9.1,.35)
 const g=gradeTake(t,60)
 assert.equal(g.wrong,0)
 assert.equal(g.extra,1)
 assert.equal(g.accuracy,90.9)
})
test('A duplicate cannot take the next repeat and silence earns no stars',()=>{
 const t=new Take([{at:0,midi:60},{at:.3,midi:60}])
 assert.equal(gradeTake(t,60).stars,0)
 t.press(60,0,.35)
 t.press(60,.04,.35)
 const g=gradeTake(t,60)
 assert.equal(g.extra,1)
 assert.equal(g.missed,1)
 assert.equal(g.hits,1)
 assert.equal(g.stars,1)
})

import {staffBounds} from './score-renderer.js'
test('Score spacing covers extremes, octave markings and clef changes',()=>{
 const low={rh:[],lh:[{pitches:['B0']}]}
 assert.equal(staffBounds(low).bottom,150+66+18)
 low.lh[0].displaySteps=7
 assert.equal(staffBounds(low).bottom,150+27.5+36)
 assert.equal(staffBounds({rh:[{pitches:['C8']}],lh:[]}).top,-117)
 const normal={rh:[{pitches:['B4']}],lh:[{pitches:['D3']}]}
 assert.deepEqual(staffBounds(normal),{top:-18,bottom:168})
 normal.lh[0].clef='treble'
 assert.ok(staffBounds(normal).bottom>168)
})

import {applyOctaves} from './score.js'
test('Octave changes cover chord tones, cross bars and keep independent staves and pitches',()=>{
 const note=beat=>({beat,pitches:['C6']})
 const rows=[{rh:[note(0),note(1),note(1)],lh:[note(1)]},{rh:[note(0),note(1)],lh:[note(0)]}]
 const dir=(hand,type,at)=>({hand,type,at,size:8,number:'1'})
 applyOctaves(rows,4,[dir('rh','down',1),dir('lh','up',1),dir('rh','stop',5),dir('rh','continue',4),dir('lh','stop',4)])
 assert.deepEqual(rows.flatMap(m=>m.rh.map(e=>e.displaySteps)),[undefined,-7,-7,-7,undefined])
 assert.equal(rows[0].rh[1].octaveSpan,rows[1].rh[0].octaveSpan)
 assert.equal(rows[0].lh[0].displaySteps,7)
 assert.equal(rows[1].lh[0].displaySteps,undefined)
 assert.deepEqual(rows[0].rh[2].pitches,['C6'])
})
test('Unclosed or unsupported octave directions retain ledger notation',()=>{
 const rows=[{rh:[{beat:0,pitches:['C7']}],lh:[]}]
 applyOctaves(rows,4,[{at:0,hand:'rh',type:'down',size:8}])
 assert.equal(rows[0].rh[0].displaySteps,undefined)
})

import {barLabel,parseBars,selection} from './bar-selection.js'
test('Bar picker merges ranges, validates boundaries and sorts in score order',()=>{
 assert.deepEqual(parseBars('8, 3–5, 1, 4-6',8),[0,2,3,4,5,7])
 assert.equal(barLabel([0,2,3,4,5,7]),'1, 3–6, 8')
 for(const bad of ['1.5','2-1','0','3,','9','1-99'])assert.throws(()=>parseBars(bad,8))
})
test('Split practice clips a sustained tie at gaps but joins consecutive bars',()=>{
 const score={size:4,attacks:[{at:0,len:16,midi:60,hand:'lh',ids:[0,1,2,3].map(i=>'m'+i+'_lh_0')}]}
 const p=selection(score,[0,2,3])
 assert.equal(p.length,12)
 assert.deepEqual([0,3.5,4,9].map(p.original),[0,3.5,8,13])
 assert.deepEqual(p.notes('lh').map(n=>[n.at,n.len,n.ids]),[[0,4,['m0_lh_0']],[4,8,['m2_lh_0','m3_lh_0']]])
 assert.equal(p.notes('rh').length,0)
})
test('Listen removes gaps and retains the original time map for selected bars',()=>{
 const score={size:4,measures:Array.from({length:4},()=>({bar:{children:[]},rh:[],lh:[]})),attacks:[0,1,2,3].map(i=>({at:4*i,len:1,hand:'rh',midi:60+i,ids:[]}))}
 const p=selection(score,[1,3]),notes=p.notes('both'),plan=p.listen(notes,{expression:false,pedal:'off'})
 assert.deepEqual(notes.map(n=>[n.at,n.off,n.midi]),[[0,1,61],[4,5,63]])
 for(const beat of [0,2,3.9,4,5.1,8])assert.ok(Math.abs(plan.beat(plan.time(beat))-beat)<1e-6)
 assert.ok(Math.abs(plan.time(8)-8)<1e-6)
})

import {gradeWait,gems} from './score.js'
test('Wait awards count only mistakes and require a completed take',()=>{
 assert.equal(gradeWait(new Take([])),null)
 for(const [wrong,name,stars] of [[0,'Diamond',5],[1,'Ruby',4],[2,'Ruby',4],[3,'Sapphire',3],[5,'Sapphire',3],[6,'Emerald',2],[9,'Emerald',2],[10,'Amber',1],[30,'Amber',1]]){
  for(const count of [1,32]){
   const t=new Take(Array.from({length:count},(_,at)=>({at,midi:60})))
   for(let i=0;i<wrong;i++)t.press(61,0,null)
   assert.equal(gradeWait(t),null)
   for(let i=0;i<count;i++)t.press(60,i,null)
   const g=gradeWait(t)
   assert.deepEqual([g.name,g.stars,g.wrong],[name,stars,wrong])
  }
 }
})
test('Wait accepts chord notes in any order and counts a duplicate once',()=>{
 const t=new Take([60,64,67].map(midi=>({at:0,midi})))
 for(const key of [67,60,60,64])t.press(key,0,null)
 assert.equal(gradeWait(t).wrong,1)
 assert.equal(gradeWait(t).name,gems[1].name)
})

import {barAt,boundary} from './meter.js'
import {getPlayheadCoords} from './score-renderer.js'
function mixedFixture(){
 const measures=[
  {at:0,timeSignature:'4/8',size:2},
  {at:2,timeSignature:'3/8',size:1.5},
  {at:3.5,timeSignature:'4/8',size:2},
  {at:5.5,timeSignature:'3/4',size:3}
 ].map(m=>({...m,rh:[],lh:[],bar:{children:[]}}))
 return {measures,size:2,end:8.5,attacks:measures.map(({at},i)=>({at,hand:'rh',len:.5,midi:60+i,ids:[]}))}
}
test('Mixed meter boundaries and cursor agree at fractional beats',()=>{
 const score=mixedFixture()
 assert.equal(boundary(score,4),8.5)
 const measures=score.measures.map(m=>({...m,beatsPerMeasure:m.size,systemIndex:0,slots:[],baseX:0,noteEndX:100,yTop:0,yBottom:120}))
 for(const [beat,i] of [[0,0],[1.99,0],[2,1],[3.49,1],[3.5,2],[5.5,3],[8.5,3]]){
  assert.equal(barAt(measures,beat),i)
  assert.equal(getPlayheadCoords({measures,width:100,systems:[{bassTopY:60}]},beat,{clientWidth:100}).measureIndex,i)
 }
})
test('Mixed meter selection preserves pulse and accents across skipped bars',()=>{
 const p=selection(mixedFixture(),[1,3])
 assert.equal(p.length,4.5)
 assert.deepEqual([0,.5,1,1.5,2.5,3.5].map(x=>p.pulse(x).accent),[true,false,false,true,false,false])
 assert.deepEqual(p.notes('both').map(n=>n.at),[0,1.5])
 assert.equal(p.original(1.5),5.5)
 assert.equal(p.pulse(2).at,1.5)
})
test('Mixed meter Listen clips pedal sustain to the end of each actual bar',()=>{
 const p=selection(mixedFixture(),[0,1,2,3]),notes=p.notes('both')
 const plan=p.listen(notes,{expression:true,pedal:'bar'})
 assert.deepEqual(notes.map(n=>n.off),[2,3.5,5.5,8.5])
 assert.ok(Math.abs(plan.time(p.length)-8.5)<1e-6)
})
test('Ties crossing a short bar and octave spans use cumulative score time',()=>{
 const s=mixedFixture()
 s.attacks=[{at:1.5,len:2.5,hand:'rh',midi:60,ids:['m0_rh_0','m1_rh_0','m2_rh_0']}]
 const clipped=selection(s,[1,2]).notes('both')
 assert.deepEqual([clipped.length,clipped[0].len,clipped[0].at],[1,2,0])
 s.measures[2].rh.push({beat:0})
 applyOctaves(s.measures,s.size,[{at:3.5,hand:'rh',type:'down',size:8},{at:4,hand:'rh',type:'stop'}])
 assert.equal(s.measures[2].rh[0].displaySteps,-7)
})

test('Shared staff splits a chord by playing hand for practice and automatic guide',()=>{
 const score={size:1,measures:[{at:0,size:1,timeSignature:'1/4'}],end:1,
  attacks:['lh','rh'].map((hand,i)=>({hand,staff:'rh',midi:60+i*4,at:0,len:1,ids:['m0_rh_'+i]}))}
 const bar=selection(score,[0])
 assert.deepEqual(bar.notes('lh').map(n=>n.midi),[60])
 assert.deepEqual(bar.notes(guideHand('auto','lh')).map(n=>n.midi),[64])
 assert.equal(bar.notes('both').length,2)
})

import {readCurves,tieTarget} from './curves.js'
function written(at,voice='1',mark=null,staff='rh'){
 const tags=mark?[{getAttribute:key=>key==='type'?mark:null}]:[]
 return {at,voice,staff,i:0,pitches:['C4'],duration:1,node:{querySelectorAll:()=>tags,querySelector:()=>null}}
}
test('Slur joins only the matching voice and releases the last note',()=>{
 const notes=[written(0,'1','start'),written(1,'2'),written(1),written(2,'1','stop')]
 const curves=readCurves(notes,[])
 assert.equal(curves.length,1)
 assert.deepEqual(notes.map(n=>!!n.legato),[true,false,true,false])
})
test('An incomplete slur warns without applying legato to the rest of the score',()=>{
 const issues=[],notes=[written(0,'1','start'),written(1)]
 assert.equal(readCurves(notes,issues).length,0)
 assert.equal(issues.length,1)
 assert.ok(!notes.some(n=>n.legato))
})
test('Tie target requires matching voice, pitch and time even when staff changes',()=>{
 const a=written(0),b=written(1,'1',null,'lh'),other=written(1,'2'),later=written(2)
 const score={notes:[a,other,b,later]}
 assert.equal(tieTarget(score,a),b)
 b.pitches=['D4']
 assert.ok(!tieTarget(score,a))
})

import {expressionFor,readMarkings} from './articulations.js'
test('Detached notes override slur overlap, tenuto and fermata retain full length',()=>{
 assert.equal(expressionFor({staccato:true},true).join,false)
 assert.equal(expressionFor({staccato:true}).gate,.42)
 assert.equal(expressionFor({staccatissimo:true}).gate,.24)
 assert.equal(expressionFor({tenuto:true}).gate,1)
 assert.equal(expressionFor({fermata:true}).gate,1)
 assert.ok(expressionFor({'strong-accent':true}).gain>expressionFor({accent:true}).gain)
})
test('Articulations affect a chord without leaking into the other hand or voice',()=>{
 const event=(hand,voice,chord,marked)=>({hand,voice,beat:0,node:{querySelector:key=>
  key==='chord'?chord:marked&&key.endsWith('> staccato')?{getAttribute:()=>null}:null}})
 const rh=[event('rh',1,false,false),event('rh',1,true,true),event('lh',1,true,false),event('rh',2,false,false)]
 readMarkings({rh,lh:[]})
 assert.deepEqual(rh.map(e=>!!e.marks.staccato),[true,true,false,false])
})
test('Ties retain full duration, expression off preserves neutral attacks',()=>{
 const node={querySelector:()=>null}
 const rh=['a','b','c'].map(id=>({id,node,marks:{accent:true,staccato:true}}))
 const score={size:4,measures:[{bar:{children:[]},lh:[],rh}]}
 const notes=[{at:0,len:2,ids:['a','b']},{at:2,len:1,ids:['c']}]
 performancePlan(score,notes,{expression:true,pedal:'off'},4)
 assert.equal(notes[0].off,2)
 assert.equal(notes[1].off,2.42)
 assert.ok(notes[1].velocity>.61)
 performancePlan(score,notes,{expression:false,pedal:'off'},4)
 assert.equal(notes[1].off,3)
 assert.equal(notes[1].velocity,.61)
})

import {KeyCapture,assess,performanceGrade} from './technique.js'
import {sheetGroups} from './sheet.js'
test('Beams respect written breaks and do not cross independent voices',()=>{
 const note=(beat,voice,beam)=>({beat,duration:.25,voice,node:{querySelector:k=>k==='type'?{textContent:'16th'}:k.includes('beam')&&beam?{textContent:beam}:null}})
 const rh=[note(0,1,'begin'),note(.25,1,'end'),note(.5,1,'begin'),note(.75,1,'end'),note(0,2),note(.25,2)]
 const groups=sheetGroups({rh,timeSignature:'4/4'},'rh')
 assert.deepEqual(groups.map(g=>g.map(e=>e.voice)),[[1,1],[1,1],[2,2]])
})
test('MIDI input selection isolates devices and handles zero velocity as a release',()=>{
 const events=[],m=new MidiEngine({onNoteOn:(n,v)=>events.push([n,v]),onNoteOff:n=>events.push(n)})
 const ports=['FP-30','ES920'].map(name=>({id:name,name,state:'connected'}))
 m.access={inputs:new Map(ports.map(p=>[p.name,p]))}
 m.selectInput('ES920')
 assert.equal(ports[0].onmidimessage,null)
 ports[1].onmidimessage({data:[145,64,86]})
 ports[1].onmidimessage({data:[145,64,0]})
 assert.deepEqual(events,[[64,86/127],64])
})
test('MIDI refresh preserves the selected listener and filters only same-device duplicates',()=>{
 const hits=[],m=new MidiEngine({onNoteOn:n=>hits.push(n)})
 assert.ok(m.attacks instanceof Map)
 const a={id:'a',state:'connected'},b={id:'b',state:'connected'},c={id:'c',state:'disconnected'}
 m.access={inputs:new Map([a,b,c].map(p=>[p.id,p]))}
 m.selectInput('a')
 const listener=a.onmidimessage
 const note={data:[144,60,90],timeStamp:100}
 listener(note)
 b.onmidimessage=c.onmidimessage=()=>hits.push(-1)
 m._bindInputs()
 assert.equal(b.onmidimessage,null)
 assert.equal(c.onmidimessage,null)
 assert.equal(a.onmidimessage,listener)
 a.onmidimessage(note)
 assert.deepEqual(hits,[60])
 m.selectInput('b')
 assert.equal(a.onmidimessage,null)
 b.onmidimessage(note)
 assert.deepEqual(hits,[60,60])
})
test('Performance checks release length, touch contrasts and slurred transitions',()=>{
 const marks=[{staccato:true},{tenuto:true},{accent:true},{},{},{}]
 const events=new Map(marks.map((m,i)=>[i,{marks:m,i,voice:'1',legato:i===3}]))
 const notes=marks.map((m,i)=>({ids:[i],at:i,sourceAt:i,midi:60+i,len:1,hand:'rh',dynamic:i<3?.4:.7}))
 const capture=new KeyCapture()
 for(const [i,n] of notes.entries()){
  capture.strike(n.midi,n,i,[50,52,90,72,74,76][i]/127)
  capture.lift(n.midi,i+(i===0?.4:1))
 }
 const report=assess(notes,events,120,6)
 assert.equal(report.groups.length,5)
 assert.equal(report.percent,100)
 notes[0].lifted=1;notes[1].lifted=1.3;notes[2].strength=40;notes[3].lifted=3.5
 const poor=assess(notes,events,120,6)
 assert.deepEqual(poor.misses.map(e=>e.skill),['Staccato','Tenuto','Accent','Legato'])
 assert.equal(performanceGrade({stars:5},poor).stars,1)
})
test('A restrike breaks a tie and missing expression targets do not lower a grade',()=>{
 const keys=new KeyCapture(),n={ids:['x','y'],at:0,len:2,midi:60}
 const events=new Map([['x',{i:0}],['y',{i:1}]])
 keys.strike(60,n,0,.5);keys.strike(60,null,1.95,.5)
 assert.equal(assess([n],events,60,2).percent,0)
 const empty=assess([],events,60,2)
 assert.equal(empty.percent,null)
 assert.equal(performanceGrade({stars:5},empty).stars,5)
})
