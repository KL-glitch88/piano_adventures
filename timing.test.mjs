import test from 'node:test'
import assert from 'node:assert/strict'
import {leadIn,onset,outputTime,transport} from './timing.js'
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,x+' vs '+y)
const settings={autoLatency:true,avMs:0,midiMs:0}
function run(options={}){
 const ctx={currentTime:10},events=[]
 const passage={current:()=>({at:0,size:4,timeSignature:'4/4'}),length:4}
 const clock=transport({ctx,settings,bpm:110,passage,notes:[],emit:(...args)=>events.push(args),...options})
 return {ctx,clock,events}
}
test('Pickup lead-ins preserve the beat grid through the next downbeat',()=>{
 for(const [timeSignature,size,count,unit] of [['4/4',1,3,1],['4/4',.5,3.5,1],['4/4',1.5,2.5,1],['6/8',1,4,.5]]){
  const pickup={at:0,pickup:true,size,timeSignature}
  const full={at:size,timeSignature,size:parseInt(timeSignature)*unit}
  assert.deepEqual(leadIn(pickup),{count,unit})
  assert.deepEqual(leadIn(full),{count:parseInt(timeSignature),unit})
  const passage={length:size+full.size,current:b=>b<size?pickup:full}
  const {clock,ctx,events}=run({passage,bpm:120,...leadIn(pickup),notes:[{at:0,off:size}]})
  for(;ctx.currentTime<clock.origin+size*.5+.02;ctx.currentTime+=.025)clock.pump()
  const clicks=events.filter(([e])=>!e.note)
  assert.equal(clicks.filter(([e])=>e.count).length,Math.ceil(count))
  assert.equal(clicks.length,parseInt(timeSignature)+1)
  clicks.forEach(([e,t],i)=>{
   near(t,10.06+i*unit*.5)
   assert.equal(e.accent,i===0||i===clicks.length-1)
  })
  near(events.find(([e])=>e.note)[1],10.06+count*unit*.5)
 }
})
test('Audio timestamp maps to output without counting hardware delay twice',()=>{
 const ctx={currentTime:2,baseLatency:.02,outputLatency:.1}
 near(outputTime(ctx,995,settings,1000),1.875)
 ctx.getOutputTimestamp=()=>({performanceTime:970,contextTime:1.8})
 near(outputTime(ctx,995,{...settings,avMs:10},1000),1.815)
 near(outputTime(ctx,995,{...settings,autoLatency:false},1000),1.995)
})
test('Count-in, first attack and repeated downbeats retain exact times across uneven scheduler wakes',()=>{
 for(const bpm of [60,110,180]){
  const {clock,ctx,events}=run({bpm,count:4,loop:true,notes:[{at:0,off:.25}]})
  for(let i=0;ctx.currentTime<clock.origin+clock.duration*8+.01;i++){
   clock.pump()
   ctx.currentTime+=i%3?.025:.064
  }
  const clicks=events.filter(([e])=>!e.note)
  assert.equal(clicks.length,37)
  clicks.forEach(([,when],i)=>near(when,10.06+i*60/bpm))
  const notes=events.filter(([e])=>e.note)
  assert.equal(notes.length,9)
  notes.forEach(([,when,d],i)=>{near(when,clock.origin+i*clock.duration);near(d,15/bpm)})
 }
})
test('Frame frequency cannot advance the clock, MIDI offset is independent',()=>{
 for(const fps of [30,60,120]){
  const {clock,ctx}=run({count:4,bpm:120,settings:{...settings,midiMs:20}})
  const read=m=>{ctx.getOutputTimestamp=()=>({performanceTime:500,contextTime:clock.origin+m/1000});return clock.read(500)}
  near(read(-15).beat,-.03)
  for(let i=0;i<fps;i++)read(i*1000/fps)
  near(read(1000).beat,2)
  near(clock.read(500,true).beat,1.96)
 }
})
test('Expressive note durations, resume and mixed meters share the score clock',()=>{
 const passage={length:3.5,current:b=>b<2?{size:2,at:0,timeSignature:'2/4'}:{size:1.5,at:2,timeSignature:'3/8'}}
 const {clock,ctx,events}=run({bpm:120,passage,offset:1,plan:{time:b=>b*2,beat:t=>t/2},notes:[{at:0,off:2}]})
 for(;ctx.currentTime<12.6;ctx.currentTime+=.025)clock.pump()
 assert.deepEqual(events.filter(([e])=>!e.note).map(([e])=>e.at),[1,2,2.5,3])
 near(events.find(([e])=>e.note)[2],1)
})
test('Decoded samples keep immediate attacks and skip measured silence only',()=>{
 const sample=n=>onset({sampleRate:10000,numberOfChannels:1,getChannelData:()=>Float32Array.from({length:900},(_,i)=>i===n?.02:0)})
 near(sample(0),0);near(sample(168),.0148);near(sample(700),0)
})
