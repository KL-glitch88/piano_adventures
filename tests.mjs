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
