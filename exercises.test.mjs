import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {settings,plan} from './exercises.js'
import {metadata} from './catalogue.js'
const defaults=settings(metadata({dailyRepetitions:3,startTempo:80,targetTempo:88}),null,k=>k!=='lh')
assert.equal(defaults.lh,0)
const run=plan(defaults)
assert.equal(run.hand,'rh')
for(const [accuracy,next] of [[94,80],[95,85],[100,80],[98,85],[100,88]]) {
 assert.ok(run.advance(accuracy))
 assert.equal(run.bpm,next)
}
assert.equal(run.hand,'both')
assert.equal(run.advance(100),false)
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:360,height:740}})
 page.setDefaultTimeout(6000)
 const errors=[]
 page.on('pageerror',e=>{errors.push(e);console.error(e)})
 await page.route('http://localhost:9911/**',route=>{
  const f=new URL(route.request().url()).pathname.slice(1)||'index.html'
  return fs.existsSync(f)?route.fulfill({path:path.resolve(f)}):route.abort()
 })
 await page.goto('http://localhost:9911/')
 const click=id=>page.click('#'+id)
 await click('review')
 const finger=page.locator('select[aria-label^="Fingering"]').first()
 await finger.selectOption('ai1')
 await page.locator('select[aria-label^="Fingering"]').nth(4).selectOption('printed5')
 await click('undo')
 await click('redo')
 await click('studio')
 for(const view of ['sheet','learning']){
  await page.selectOption('#notation',view)
  assert.deepEqual((await page.locator('.activeFinger').allTextContents()).sort(),['5','AI 1'])
  await click('fingers')
  assert.equal(await page.locator('[data-finger]').count(),0)
  await click('fingers')
 }
 await page.fill('#hi','1')
 await page.locator('#hi').blur()
 await page.selectOption('#mode','along')
 await page.selectOption('#guide','silent')
 await page.uncheck('#lead')
 await click('rounds')
 assert.ok(await page.evaluate(()=>document.querySelector('#roundDialog').scrollWidth<=document.querySelector('#roundDialog').clientWidth+1))
 for(const [key,value] of Object.entries({rh:1,lh:1,both:0,startTempo:220,targetTempo:220,rest:1}))
  await page.fill('#roundDialog input[name='+key+']',String(value))
 await click('beginRound')
 await page.waitForSelector('#coach:visible')
 await page.waitForSelector('#coach',{state:'hidden'})
 assert.match(await page.textContent('#stats'),/2 of 2 completed/)
 await page.reload()
 await page.fill('#hi','1')
 await page.locator('#hi').blur()
 await click('rounds')
 assert.match(await page.textContent('.today'),/Right hand 1 . Left hand 1/)
 await click('beginRound')
 await page.waitForFunction(()=>document.querySelector('#coachStatus').textContent.includes('Rest'))
 await click('endCoach')
 await page.waitForTimeout(1300)
 assert.equal(await page.isEnabled('#mode'),true)
 assert.deepEqual(errors,[])
}finally{await browser.close()}
