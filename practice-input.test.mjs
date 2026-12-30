import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:360,height:740}})
 page.setDefaultTimeout(5000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e))
 await page.addInitScript(()=>{
  window.requests=0
  window.port={id:'p',state:'connected',name:'Test'}
  navigator.requestMIDIAccess=async()=>{
   requests++
   return {inputs:new Map([['p',port]]),outputs:new Map()}
  }
  navigator.canShare=()=>true
  navigator.share=async()=>{throw new DOMException('Blocked','NotAllowedError')}
 })
 await page.route('http://localhost:9911/**',route=>{
  const f=new URL(route.request().url()).pathname.slice(1)||'index.html'
  if(f==='app.js')return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(f,'utf8')+`
   window.engine=midi
   demo.takes=['wait','along','performance'].map(mode=>({mode,revision:1,hand:'both',kind:'whole',name:mode==='wait'?'Diamond':'Expert',stars:4}))
  `})
  return fs.existsSync(f)?route.fulfill({path:path.resolve(f)}):route.abort()
 })
 await page.goto('http://localhost:9911/')
 await page.waitForFunction(()=>window.engine&&port.onmidimessage!=null)
 assert.deepEqual(await page.evaluate(async()=>{
  await Promise.all([engine.connect(),engine.connect()])
  const hits=[]
  engine.onNoteOn=n=>hits.push(n)
  const note=(cmd,n,t)=>port.onmidimessage({data:[cmd,n,80],timeStamp:t})
  note(144,60,100);note(145,60,103);note(144,64,103)
  note(128,60,105);note(144,60,110)
  const stale=port.onmidimessage
  port.state='disconnected';engine.access.onstatechange()
  stale({data:[144,71,80],timeStamp:200})
  port.state='connected';engine.access.onstatechange()
  note(144,71,210)
  return [requests,hits]
 }),[1,[60,64,60,71]])
 await page.click('#library')
 const icons=page.locator('.pieceRanks .rankIcon')
 assert.equal(await icons.count(),3)
 const boxes=await icons.evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect()))
 assert.ok(boxes.every(b=>b.x===boxes[0].x&&b.width===28&&b.height===28))
 assert.equal(await icons.first().locator('svg').count(),1)
 await page.getByRole('button',{name:'Share',exact:true}).first().click()
 const download=page.waitForEvent('download')
 await page.click('#sendPiece')
 const file=await download
 assert.match(file.suggestedFilename(),/\.zip$/)
 assert.equal(fs.readFileSync(await file.path()).subarray(0,2).toString(),'PK')
 assert.deepEqual(errors,[])
}finally{await browser.close()}
