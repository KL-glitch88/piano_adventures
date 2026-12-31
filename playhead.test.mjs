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
