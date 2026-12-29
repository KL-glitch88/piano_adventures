import assert from 'node:assert/strict'
import {Take,gradeTake} from './score.js'
import {analyse,drills,advance} from './practice-report.js'

const passage={current:beat=>({index:beat<4?1:5})}
const take=new Take([0,1,4,5].map((at,i)=>({at,hand:i%2?'lh':'rh',midi:60+i})))
take.press(60,-.1,.35)
take.press(60,.02,.35)
take.press(80,1,.35)
take.press(62,4.12,.35)
const data=analyse(take,60,passage,[1,5]),grade=gradeTake(take,60)
assert.equal(data.accuracy,grade.accuracy)
assert.equal(data.mean,grade.mean)
assert.deepEqual(data.rows.flatMap(r=>r.notes.map(n=>n.status)),['early','wrong','late','missed'])
assert.equal(data.rows[0].extras.length,1)
assert.deepEqual(data.hands.map(h=>h.count),[2,0])
assert.deepEqual(drills(data.rows).map(d=>d.bars),[[1],[5]])
const rows=Array.from({length:6},(_,i)=>({i,total:4,focus:i===2||i===3,accuracy:i===2?0:75,extras:[]}))
const queue=drills(rows)
assert.deepEqual(queue,[{bars:[1,2,3],targets:[2,3]}])
const s={index:0,step:0,streak:0,tempos:[60,75,90,100],queue}
const pass={accuracy:90,mean:150,rows:rows.map(r=>({...r,accuracy:100,mean:0}))}
advance(s,pass)
assert.equal(s.streak,1)
advance(s,{...pass,rows:pass.rows.map(r=>r.i===3?{...r,mean:151}:r)})
assert.equal(s.streak,0)
for(let i=0;i<12;i++)advance(s,pass)
assert.equal(s.index,1)
console.log('Practice report tests passed')
