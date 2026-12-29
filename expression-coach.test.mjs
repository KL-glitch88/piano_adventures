import assert from 'node:assert/strict'
import {PedalCapture,coach} from './expression-coach.js'
import {MidiEngine} from './midi-engine.js'
const notes=[],events=new Map()
for(let i=0;i<8;i++)for(const hand of ['rh','lh']){
 const id=hand+i
 notes.push({hand,sourceAt:i,ids:[id],strength:(hand==='rh'?70:55)+(i<4?i:7-i)*6})
 events.set(id,{marks:{},i:Math.floor(i/4)})
}
const plan={length:8,bar:t=>Math.floor(t/4)+1,ranges:[{from:0,to:8,offset:0}],
 marks:[{at:0,ramp:1,wedge:'crescendo'},{at:4,wedge:'stop'},{at:4,ramp:-1,wedge:'diminuendo'},{at:8,wedge:'stop'}],
 pedals:[{at:0,pedal:'start'},{at:3,pedal:'change'},{at:6,pedal:'stop'}]}
const capture=new PedalCapture()
const engine=new MidiEngine({onSustain:(down,beat)=>capture.record(beat,down)})
const send=(at,value,cc=64)=>engine._handleMessage({data:[0xb2,cc,value],timeStamp:at})
send(0,127,66);send(0,64);send(1,105);send(2.95,63);send(3.02,127);send(6,0)
assert.equal(capture.events.length,4)
const run=(m=plan,c=capture,h='rh')=>coach(notes,events,m,c,60,h)
assert.equal(run().rows.length,7)
assert.ok(run().rows.every(r=>r.ok))
assert.equal(run(plan,capture,'lh').rows.find(r=>r.skill==='Melody balance').ok,false)
assert.equal(run(plan,new PedalCapture(),'').rows.length,4)
const split={...plan,ranges:[{from:0,to:2,offset:0},{from:5,to:8,offset:3}]}
assert.equal(run(split,capture,'').rows.length,0)
const incomplete=new PedalCapture()
incomplete.record(0,true)
assert.equal(run(plan,incomplete).rows.filter(r=>r.part==='Pedal'&&!r.ok).length,2)
capture.interrupted=true
assert.ok(!run().rows.some(r=>r.part==='Pedal'))
const dynamics={...plan,marks:[{at:0,level:.5,symbol:'p'},{at:2,level:.8,symbol:'f'}]}
assert.equal(run(dynamics).rows.filter(r=>r.skill.startsWith('Dynamics')&&r.ok).length,2)
notes.forEach(n=>n.strength=70)
assert.ok(run().rows.every(r=>!r.ok))
console.log('Expression coaching tests passed')
