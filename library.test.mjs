// Run with Playwright and Chrome installed, from the app directory.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {exercise} from './score.js'
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:360,height:740}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e))
 await page.route('http://localhost:9911/**',route=>{
  const f=new URL(route.request().url()).pathname.slice(1)||'index.html'
  return fs.existsSync(f)?route.fulfill({path:path.resolve(f)}):route.abort()
 })
 await page.goto('http://localhost:9911/')
 const click=id=>page.click('#'+id)
 const wait=()=>page.waitForSelector('#closeTransfer:enabled')
 const score=exercise().replace('Five-finger warm-up','Library test')
 const load=async xml=>{
  await click('import')
  await page.setInputFiles('#files',{name:'test.musicxml',mimeType:'application/xml',buffer:Buffer.from(xml)})
  await click('submit')
 }
 await load(score)
 await page.waitForSelector('#modal',{state:'hidden'})
 await page.fill('#bpm','105');await page.press('#bpm','Tab')
 await load(score.replace('<step>C</step>','<step>B</step>'))
 await wait()
 assert.match(await page.innerText('#transferRows'),/Changed bars 1 ·/)
 assert.equal(await page.inputValue('#transferRows select'),'skip')
 await page.selectOption('#transferRows select','0')
 await click('applyTransfer')
 await page.waitForSelector('#transfer',{state:'hidden'})
 assert.equal(await page.inputValue('#bpm'),'105')
 await click('library')
 await page.getByRole('button',{name:'Versions'}).click()
 await click('applyTransfer')
 await page.waitForSelector('#transfer',{state:'hidden'})
 await click('library')
 const download=page.waitForEvent('download')
 await click('backupBtn')
 const zip=await (await download).path()
 await click('closeTransfer')
 const bytes=fs.readFileSync(zip)
 bytes[40]^=1
 await page.setInputFiles('#restoreFile',{name:'broken.zip',mimeType:'application/zip',buffer:bytes})
 await wait()
 assert.ok(await page.innerText('#transferError'))
 await click('closeTransfer')
 page.once('dialog',d=>d.accept())
 await page.getByRole('button',{name:'Remove'}).click()
 await page.setInputFiles('#restoreFile',zip)
 await wait()
 assert.match(await page.innerText('#transferRows'),/2 previous versions/)
 await click('applyTransfer')
 await page.waitForSelector('#transfer',{state:'hidden'})
 await page.reload()
 await click('library')
 assert.equal(await page.locator('#books article').count(),2)
 assert.equal(await page.getByRole('button',{name:'Versions'}).count(),1)
 assert.deepEqual(errors,[])
 console.log('Smart update, changed bars, version recovery, backup validation and restore passed')
}finally{await browser.close()}
