import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {capture,barStats,strengths,timeline,totals,rangeFor,pace,suggestions,validSettings,defaults} from './insights.js'
import {logTake} from './history.js'
import {record,perth,shift} from './routine.js'
const day=perth(),today=Date.now()
const grade={stars:3,name:'Rising Star',accuracy:85,mean:98,total:8,wrong:0,extra:0,missed:1,
 expression:{percent:50,groups:[{skill:'Legato',passed:1,total:2}],misses:[{bar:2,skill:'Legato',hand:'lh'}]},
 coaching:{rows:[{skill:'Sustain pedal',part:'Pedal',ok:true,bar:1}]}}
const context={hand:'both',mode:'performance',bars:'1–8',kind:'whole',full:true,bpm:80,durationMs:42000}
const report={rows:[0,1,2].map(i=>({i,focus:i===1,accuracy:i===1?50:100,mean:i===1?200:40,extras:[],notes:[
 {hand:'rh',midi:60,at:i,ms:40,hit:true},{hand:'lh',midi:48,at:i,ms:i===1?NaN:50,hit:i!==1}
]}))}
const piece={history:[],title:'Warm-up',id:'demo',revision:1,bpm:72}
for(let i=0;i<3;i++)logTake(piece,context,grade,report,today-i)
const [weak]=barStats(piece.takes)
assert.equal(weak.bar,2)
assert.equal(weak.entries,3)
assert.match(weak.note,/LH C3/)
assert.equal(weak.lh,3)
assert.ok(!JSON.stringify(piece.takes).includes('velocity'))
const {stats,hands}=strengths(piece.takes)
assert.deepEqual(stats.get('Legato'),[3,6])
assert.deepEqual(stats.get('Hands together'),[6,9])
assert.deepEqual(stats.get('Sustain pedal'),[3,3])
assert.equal(hands.lh[0],6)
const [pick]=suggestions([piece],day)
assert.equal(pick.hand,'lh')
assert.equal(pick.bars,'1–3')
assert.equal(pick.bpm,72)
assert.equal(pick.type,'Focus')
assert.equal(suggestions([{...piece,custom:{targetTempo:'60'}}],day)[0].bpm,60)
assert.equal(suggestions([{...piece,revision:2}],day).length,0)
assert.equal(suggestions([{...piece,custom:{status:'Archived'}}],day).length,0)
const t={...piece.takes[0],accuracy:99,mean:70}
assert.equal(pace([t,t,t]),85)
assert.equal(pace([t,t,t],defaults,82),82)
assert.equal(pace([t,t,{...t,bpm:75}]),80)
assert.equal(pace([{...t,accuracy:81}]),75)
assert.equal(pace([{...t,accuracy:60}]),72)
assert.equal(validSettings({...defaults,pass:70}),false)
const old={...t,stars:5,name:'Master',time:today-8*86400000}
assert.equal(suggestions([{...piece,takes:[old]}],day)[0].type,'Revisit')
assert.equal(suggestions([{...piece,takes:[old,old,old]}],day).length,0)
const w=rangeFor('2026-12-30','week',{start:6,moves:[{from:'2026-12-27',to:'2026-12-29'}]})
assert.deepEqual(w,{first:'2026-12-29',last:'2026-12-30',prior:'2026-12-20',end:'2026-12-28'})
const assignment={id:'a',mode:'performance',hand:'both',bars:'',reps:3,start:80,target:80,check:true,limit:90,from:day,days:[0,1,2,3,4,5,6]}
const b={routine:{plans:[assignment]}}
const temporary={...assignment,suggested:true,id:'test',count:0}
record(b,{...t,hits:8},temporary,2100)
assert.equal(temporary.count,1)
assert.deepEqual(b.routine.days[day].credits,{})
assert.equal(assignment.passes,undefined)
const long={history:[],title:'Study',id:'2'}
for(let i=0;i<501;i++)logTake(long,context,grade,report,today)
const s=totals([long],new Map([[long,timeline(long)]]),day,day)
assert.equal(s.count,501)
assert.equal(s.ms,501*42000)
assert.equal(s.accuracy,85)
assert.equal(s.timing,98)
assert.equal(long.takes.length,500)
assert.ok(!long.routine.archive[0].detail)

const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:360,height:740}})
 page.setDefaultTimeout(5000)
 const errors=[]
 page.on('pageerror',e=>{errors.push(e);console.error(e)})
 await page.route('http://localhost:9911/**',route=>{
  const f=new URL(route.request().url()).pathname.slice(1)||'index.html'
  return fs.existsSync(f)?route.fulfill({path:path.resolve(f)}):route.abort()
 })
 await page.goto('http://localhost:9911/')
 const click=id=>page.click('#'+id)
 await click('today')
 await click('openDashboard')
 assert.match(await page.innerText('#dashboard'),/No completed takes/)
 await page.getByText('Back to Today',{exact:true}).first().click()
 await click('studio')
 await page.selectOption('#mode','along')
 await page.selectOption('#guide','silent')
 await page.selectOption('#hand','rh')
 await page.uncheck('#lead')
 await page.fill('#bpm','210');await page.locator('#bpm').blur()
 await page.fill('#hi','1');await page.locator('#hi').blur()
 for(let i=0;i<3;i++){
  await page.evaluate(()=>{
   document.getElementById('play').click()
   document.querySelector('#keyboard [title="C4"]').click()
  })
  await page.waitForSelector('#result[open]')
  await click('resultDone')
 }
 await click('today')
 assert.match(await page.innerText('#recommendations'),/Bar 1 needed work/)
 await click('openDashboard')
 assert.equal(await page.locator('.reportKpis strong').nth(1).textContent(),'3')
 assert.match(await page.innerText('#dashboard'),/missed or wrong/)
 await page.evaluate(async b=>{
  const {exercise}=await import('./score.js')
  b.xml=exercise();b.seen=[];b.primary='Exercise'
  const db=await new Promise(resolve=>indexedDB.open('piano-adventures-v1').onsuccess=e=>resolve(e.target.result))
  const tx=db.transaction('pieces','readwrite')
  tx.objectStore('pieces').put(b)
  await new Promise(resolve=>tx.oncomplete=resolve)
 },piece)
 await page.reload()
 await click('today')
 assert.match(await page.innerText('#recommendations'),/Bar 2/)
 await click('openDashboard')
 assert.equal(await page.locator('.reportKpis strong').nth(1).textContent(),'3')
 assert.equal(await page.locator('#dashboard svg circle').count(),3)
 assert.match(await page.innerText('#dashboard'),/LH C3/)
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1))
 for(const key of ['7','30','90','all','week'])await page.selectOption('[aria-label="Report period"]',key)
 for(const key of ['mean','bpm','stars','expression','minutes','accuracy'])await page.selectOption('[aria-label="Progress metric"]',key)
 await page.selectOption('[aria-label="Report piece"]','demo')
 await page.click('[aria-label="Edit target BPM for Warm-up"]')
 await page.fill('#pieceTempo','66')
 await page.click('#saveTarget')
 await page.waitForSelector('#targetDialog',{state:'hidden'})
 await page.setViewportSize({width:1200,height:850})
 await page.emulateMedia({media:'print'})
 assert.ok((await page.pdf({format:'A4'})).length>5000)
 await page.emulateMedia({media:'screen'})
 await page.getByText('Back to Today',{exact:true}).first().click()
 await click('managePlan')
 await page.locator('#coachPrefs summary').click()
 await page.fill('#coachForm input[name=pass]','93')
 await page.click('#coachForm button')
 await click('closeParent')
 assert.match(await page.innerText('#recommendations'),/93%/)
 await page.locator('#recommendations button').first().click()
 assert.equal(await page.inputValue('#hand'),'lh')
 assert.equal(await page.inputValue('#mode'),'performance')
 assert.equal(await page.inputValue('#bpm'),'66')
 assert.equal(await page.inputValue('#hi'),'3')
 await click('backToday')
 assert.deepEqual(errors,[])
}finally{await browser.close()}
