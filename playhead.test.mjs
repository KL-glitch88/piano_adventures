import test from 'node:test'
import assert from 'node:assert/strict'
import {renderScore,getPlayheadCoords} from './score-renderer.js'

const element=()=>({setAttribute(){},appendChild(){},append(){}})
globalThis.document={createElementNS:element}
function render(size=4,selectedBars=null,containerWidth=1000){
  const note=beat=>({beat,pitches:['C4'],duration:.5})
  const measures=[
    {at:0,size:4,timeSignature:'4/4',rh:[note(0),note(3)],lh:[note(3.5)]},
    {at:4,size,timeSignature:size+'/4',rh:[note(0)],lh:[]}
  ]
  return renderScore(element(),{measures},{containerWidth,selectedBars,showFingers:false})
}
const x=(layout,beat,scale=1)=>getPlayheadCoords(layout,beat,{clientWidth:layout.width*scale}).x
for(const size of [4,3])test('Smooth crossing into '+size+'/4 preserves both hands',()=>{
  const layout=render(size)
  const [a,b]=layout.measures
  assert.equal(a.systemIndex,b.systemIndex)
  for(const beat of [0,3,3.5])assert.equal(x(layout,beat),a.baseX+(a.noteEndX-a.baseX)*beat/4)
  for(const scale of [.5,1,1.6]){
    const start=x(layout,3.5,scale),end=b.noteStartX*scale
    assert.equal(x(layout,4,scale),end)
    for(let i=0;i<61;i++)assert.ok(Math.abs(x(layout,3.5+i/120,scale)-(start+(end-start)*i/60))<1e-6)
  }
})
test('A selected endpoint and a line break stay in the current bar until the boundary',()=>{
  const wrapped=render(4,null,640)
  assert.equal(wrapped.measures[1].systemIndex,1)
  for(const layout of [wrapped,render(4,new Set([0]))]){
    assert.ok(Math.abs(x(layout,4-1e-7)-layout.measures[0].noteEndX)<.001)
    assert.equal(x(layout,4),layout.measures[1].noteStartX)
  }
})

for(const d of [1,.5,.25])test('No final interval surge for '+d+' beat notes',()=>{
 for(const printed of [false,true]){
  const measures=Array.from({length:7},(_,i)=>({at:i*4,bar:{children:[]},size:4,timeSignature:'4/4',lh:[],
   rh:Array.from({length:4/d},(_,j)=>({beat:j*d,node:{querySelector(){},querySelectorAll(){return []}},duration:d,pitches:['C4']}))}))
  measures.forEach((m,i)=>m.rh.forEach((e,j)=>{e.markGroup=[e];e.id='m'+i+'_rh_'+j}))
  const l=renderScore(element(),{measures,notes:measures.flatMap(m=>m.rh)},{containerWidth:1200,printed,showFingers:false})
  assert.equal(l.measures[1].systemIndex,0)
  const v=x(l,1)-x(l,0)
  for(let j=0;j<=64;j++)assert.ok(Math.abs(x(l,j/16)-x(l,0)-v*j/16)<1e-5)
  assert.ok(l.systems.at(-1).stride<=l.systems.at(-2).stride*1.35+.001)
 }
})
test('Mixed meters retain proportional beat spacing outside signature clearance',()=>{
 const l=render(2)
 const a=l.measures[0],b=l.measures[1]
 assert.ok(Math.abs((x(l,4)-x(l,0))/4-(b.noteEndX-b.noteStartX)/2)<.001)
})
