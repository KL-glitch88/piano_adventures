// Run with node --test tests.mjs (Node 22+).
import test from 'node:test'
import assert from 'node:assert/strict'
import {Take,range} from './score.js'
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
