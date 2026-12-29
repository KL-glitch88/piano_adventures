import assert from 'node:assert/strict'
import {groupTakes,logTake} from './history.js'
const piece={history:['Legacy summary']}
const setup={bars:'1–4',kind:'whole',hand:'both',mode:'along',bpm:72}
const grade={name:'Expert',stars:4,accuracy:95,mean:90,total:20,wrong:1}
const report={rows:[{i:0,focus:true},{i:1,focus:false}]}
logTake(piece,setup,grade,report,1)
piece.history.unshift('New summary')
assert.deepEqual(piece.earlier,['Legacy summary'])
assert.deepEqual(piece.takes[0].focus,[1])
for(const change of [{bpm:90},{hand:'lh'},{kind:'drill'},{mode:'performance'},{kind:'part',bars:'1, 4'}])
 logTake(piece,{...setup,...change},grade,report)
piece.revision=2
logTake(piece,setup,grade,report)
assert.deepEqual(groupTakes(piece.takes).map(group=>group.length),[1,1,1,1,1,2])
for(let i=0;i<501;i++)logTake(piece,{...setup,mode:'wait',bpm:null},grade,null,i)
assert.equal(piece.takes.length,500)
assert.equal(piece.takes.at(-1).time,1)
assert.equal(piece.takes[0].focus,null)
assert.deepEqual(piece.earlier,['Legacy summary'])
console.log('History tests passed')
