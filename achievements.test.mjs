import assert from 'node:assert/strict'
import test from 'node:test'
import {createRequire} from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import {goal,credit,collection,initialise} from './achievements.js'
const t={time:100,revision:1,kind:'whole',hand:'both',mode:'performance',name:'Master',accuracy:100,mean:49,bpm:90,goal:90}
const b={title:'Study',custom:{targetTempo:'90'}}
test('The higher prescribed target wins and assistance is tracked',()=>{
 assert.equal(goal(b,{target:100}),100)
 assert.equal(goal(b,{target:60}),90)
 assert.equal(goal(b,{suggested:true,target:120}),90)
 for(const change of [{kind:'drill'},{kind:'exercise'},{kind:'part'},{full:false},{hand:'lh'},{goal:null},{bpm:89},{guided:true}]){
  const h={}
  credit(h,{...t,...change},'concert')
  assert.ok(!h.performance&&!h.precision)
 }
 const h={}
 credit(h,{...t,guided:true,guideAllowed:true},'concert')
 assert.ok(h.performance&&h.concert)
})
test('Titles, measured dynamics, consecutive and cumulative wins are distinct',()=>{
 const h={}
 credit(h,{...t,mode:'wait',wrong:0,goal:null,name:'Diamond'},'study')
 credit(h,{...t,mode:'along',mean:50},'study')
 assert.ok(h.wait&&h.along&&!h.grand&&!h.rhythm)
 credit(h,t,'concert')
 assert.ok(h.grand&&!h.legend&&!h.touch&&h.rhythm)
 credit(h,{...t,name:'Expert'},'concert')
 credit(h,t,'concert')
 credit(h,t,'concert')
 assert.ok(h.legend&&!h.chain)
 credit(h,{...t,detail:{skills:[['Dynamics',2,2]]}},'concert')
 assert.ok(h.chain&&h.touch)
})
test('Backfill respects unknown assistance, old revisions and distinct library entries',()=>{
 const books=Array.from({length:5},(_,i)=>({...b,title:'Czerny Exercise '+i,takes:[t,t,{...t,revision:2,mode:'along'}]}))
 for(const item of books){
  assert.ok(initialise(item))
  assert.ok(!item.routine.honours.performance)
  assert.ok(initialise(item,true))
  assert.ok(!initialise(item,true))
  assert.ok(!item.routine.honours.along)
 }
 assert.ok(!collection(books.slice(1)).find(x=>x.id==='czerny').earned)
 assert.ok(collection(books).find(x=>x.id==='czerny').earned)
})
test('A real warm-up unlocks a permanent Diamond and survives reload and backup',async()=>{
 const {chromium}=createRequire(import.meta.url)('playwright')
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage({viewport:{width:360,height:740}})
  page.setDefaultTimeout(5000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('http://localhost:9911/**',route=>{
   const f=new URL(route.request().url()).pathname.slice(1)||'index.html'
   if(f==='app.js')return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(f,'utf8')+'\nwindow.testBook=book'})
   return fs.existsSync(f)?route.fulfill({path:path.resolve(f)}):route.abort()
  })
  await page.goto('http://localhost:9911/')
  await page.click('#play')
  await page.evaluate(()=>{
   for(let i=0;i<4;i++)for(const n of 'CDEFGFED')for(const oct of [4,3])
    document.querySelector('#keyboard [title="'+n+oct+'"]').click()
  })
  assert.match(await page.innerText('#earnedNow'),/Crystal Virtuoso/)
  await page.click('#resultDone')
  await page.reload()
  await page.click('#today')
  assert.equal(await page.locator('#planner #achievements').count(),0)
  await page.click('#library')
  await page.click('#shelf #achievements')
  assert.equal(await page.locator('.slots .won').count(),1)
  assert.equal(await page.locator('.slots .rankIcon').count(),3)
  const fits=()=>page.locator('#cabinet').evaluate(n=>n.scrollWidth<=n.clientWidth+1)
  assert.ok(await fits())
  await page.click('[data-award-tab="skillAwards"]')
  assert.equal(await page.locator('.medal.won').count(),2)
  assert.equal(await page.locator('.medal').count(),9)
  assert.ok(await fits())
  await page.click('#closeCabinet')
  assert.ok(await page.isVisible('#shelf'))
  await page.setViewportSize({width:1280,height:800})
  await page.click('#shelf #achievements')
  assert.ok(await fits())
  assert.equal(await page.locator('.slots .won').count(),1)
  await page.click('#closeCabinet')
  await page.click('#today')
  await page.click('#managePlan')
  await page.click('.awardPrefs summary')
  await page.check('#awardGuide')
  assert.ok(await page.evaluate(async()=>{
   const {createBackup,readBackup}=await import('./backup.js')
   const zip=await createBackup([window.testBook],()=>{})
   const saved=await readBackup(zip,()=>{})
   return saved.items[0].routine.honours.wait&&JSON.parse(saved.settings['pa-medals-1']).guide
  }))
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
})
