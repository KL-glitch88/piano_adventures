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
 const checks=await page.evaluate(async xml=>{
  const {previewUpgrade}=await import('./library-tools.js')
  const {readScore}=await import('./score.js')
  const score=readScore(xml)
  const fingers='<notations><technical><fingering>3</fingering></technical></notations>'
  const serialize=()=>new XMLSerializer().serializeToString(score.doc)
  score.notes[1].node.insertAdjacentHTML('beforeend',fingers)
  const original=serialize()
  score.notes[1].node.querySelector('notations').remove()
  score.notes[0].node.querySelector('step').textContent='B'
  score.notes[2].node.insertAdjacentHTML('beforeend',fingers.replace('3','4'))
  const old={xml:serialize(),original,edited:true,revision:4,history:['test'],takes:[{revision:4}],seen:[0],
   custom:{difficulty:'2'},roundSettings:{rh:2},library:{book:'My book'},bpm:82}
  const next={xml:xml.replaceAll('</note>',fingers+'</note>'),report:{status:'verified'},library:{difficulty:'5',book:'Other',targetTempo:'96'}}
  const {item}=previewUpgrade(old,next)
  const notes=readScore(item.xml).notes
  return [notes[0].pitches[0],...notes.slice(0,4).map(e=>e.node.querySelector('fingering')?.textContent||''),
   item.library.book,item.custom.difficulty,item.library.targetTempo,item.takes[0].revision,item.revision,item.history[0],
   item.roundSettings.rh,item.bpm,item.seen[0],item.versions[0].xml===old.xml,
   !!previewUpgrade(item,next).item,!!previewUpgrade(old,{...next,report:null}).item,
   !!previewUpgrade(old,{...next,xml:next.xml.replace('<beats>4','<beats>3')}).item]
 },score)
 assert.deepEqual(checks,['B4','','','4','3','My book','2','96',4,4,'test',2,82,0,true,false,false,false])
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
