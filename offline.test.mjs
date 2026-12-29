// Run from the app directory with Playwright and Chrome.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
const {chromium}=createRequire(import.meta.url)('playwright')
let update=false,posts=0,offline=false,requests=[]
const server=http.createServer((req,res)=>{
 if(req.method==='POST')posts++
 const name=req.url==='/'?'index.html':req.url.slice(1)
 if(offline)requests.push(name)
 if(!/^(grand\/)?[\w.-]+\.(js|mp3|txt|html|woff2|css|png|webmanifest)$/.test(name)||!fs.existsSync(name)){
  res.writeHead(404).end();return
 }
 const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.webmanifest':'application/manifest+json'}
 res.setHeader('Content-Type',types[path.extname(name)]||'application/octet-stream')
 let data=fs.readFileSync(name)
 if(update&&name==='worker.js')data=data.toString().replace(/const release='[^']+'/, "const release='test-update'")
 res.end(data)
})
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
const root='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({channel:'chrome'})
const context=await browser.newContext({viewport:{width:390,height:800}})
context.setDefaultTimeout(8000)
const errors=[]
context.on('page',p=>p.on('pageerror',e=>errors.push(e)))
const page=await context.newPage()
const ready=()=>page.waitForFunction(()=>document.querySelector('#offlineState').textContent.includes('Offline ready'))
try{
 await page.goto(root)
 await ready()
 await context.setOffline(true)
 offline=true
 const cold=await context.newPage()
 await cold.goto(root)
 await cold.waitForFunction(()=>document.querySelector('#offlineState').textContent.includes('Offline ready'))
 await cold.close()
 await page.reload()
 await ready()
 assert.equal(await page.evaluate(async()=>{
  await document.fonts.ready
  const ctx=new AudioContext()
  const audio=await ctx.decodeAudioData(await (await fetch('grand/key21.mp3')).arrayBuffer())
  await ctx.close()
  return audio.duration>0&&document.fonts.check('16px Bravura')
 }),true)
 await page.click('#library')
 await page.evaluate(()=>{navigator.canShare=()=>false})
 await page.getByRole('button',{name:'Share',exact:true}).first().click()
 await page.waitForSelector('#savePiece.primary:enabled')
 assert.equal(await page.isHidden('#sendPiece'),true)
 const downloading=page.waitForEvent('download')
 await page.click('#savePiece')
 assert.ok(fs.statSync(await (await downloading).path()).size>100)
 await page.click('#closeShare')
 await page.evaluate(()=>{
  navigator.canShare=({files})=>files[0].type==='application/zip'
  navigator.share=async({files})=>{window.sent=files[0].name}
 })
 await page.getByRole('button',{name:'Share',exact:true}).first().click()
 await page.click('#sendPiece')
 assert.equal(await page.locator('#savePiece.primary').count(),0)
 assert.equal(await page.isVisible('#sendPiece.primary'),true)
 assert.match(await page.evaluate(()=>window.sent),/\.zip$/)
 await page.click('#closeShare')
 async function post(kind){
  const nav=page.waitForNavigation()
  await page.evaluate(async kind=>{
   const {exercise}=await import('./score.js')
   const {makePieceFile}=await import('./sharing.js')
   const {createBackup}=await import('./backup.js')
   const {bundle}=await import('./verification.js')
   const b={id:'demo',xml:exercise(),title:'Five-finger warm-up',primary:'Exercise',bpm:72,history:[],seen:[]}
   const d=new DataTransfer()
   if(kind==='backup')d.items.add(new File([await createBackup([b],()=>{})],'backup.zip'))
   else if(kind==='catalogue')d.items.add(new File([JSON.stringify({format:'piano-adventures/catalogue-1',pieces:[{title:b.title}]})],'book.json'))
   else if(kind==='pdf')d.items.add(new File(['%PDF-'],'scan.pdf'))
   else{
    Object.assign(b,{custom:{grade:'1',tags:['private'],collections:['private'],practiceNotes:'private'},history:['private'],pdf:new Blob(['%PDF-']),edited:true})
    const piece=await makePieceFile(b)
    if((await piece.text()).includes('private')||(await bundle([piece])).length!==2)throw Error('Privacy failure')
    d.items.add(piece)
    if(kind==='bulk'){
     b.edited=false;b.report={status:'verified',changes:[],unresolved:[]}
     const reviewed=await makePieceFile(b,true)
     if((await bundle([reviewed])).length!==3)throw Error('Missing PDF')
     d.items.add(reviewed)
    }
   }
   const form=document.createElement('form'),input=document.createElement('input')
   form.method='POST';form.action='./receive';form.enctype='multipart/form-data'
   input.type='file';input.name='files';input.multiple=true;input.files=d.files
   form.append(input);document.body.append(form);form.submit()
  },kind)
  await nav
  await ready()
 }
 await post('piece')
 await page.click('#submit')
 await page.waitForSelector('#modal',{state:'hidden'})
 await page.click('#library')
 assert.match(await page.innerText('#shelf'),/Manually edited/)
 await post('bulk')
 await page.click('#submit')
 await page.waitForSelector('#closeTransfer:enabled')
 assert.match(await page.innerText('#transferRows'),/Verified/)
 assert.equal(await page.locator('#transferRows select').first().inputValue(),'skip')
 await post('backup')
 await page.waitForSelector('#closeTransfer:enabled')
 assert.ok(await page.locator('#transferRows select').count())
 await post('catalogue')
 await page.waitForSelector('#organiseTitle')
 assert.equal(await page.innerText('#organiseTitle'),'Import catalogue')
 await post('pdf')
 assert.match(await page.innerText('#toast'),/Scan the PDF/)
 assert.equal(posts,0)
 assert.deepEqual(requests.filter(n=>!['worker.js','favicon.ico'].includes(n)),[])
 offline=false
 await context.setOffline(false)
 await page.evaluate(async()=>{
  const name=(await caches.keys()).find(x=>x.startsWith('pa-offline-'))
  await (await caches.open(name)).delete('grand/key108.mp3')
 })
 await page.reload()
 await page.click('#library')
 await page.click('#retryOffline')
 await ready()
 update=true
 await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()})
 await page.waitForSelector('#applyUpdate')
 const reload=page.waitForNavigation()
 await page.click('#applyUpdate')
 await reload
 await ready()
 await page.waitForFunction(async()=> (await caches.keys()).some(x=>x.endsWith('test-update')))
 assert.deepEqual(errors,[])
 console.log('Offline launch, audio, sharing, privacy, bulk, restore, catalogue and update passed')
}catch(e){
 console.error(errors,await page.locator('body').innerText().then(x=>x.slice(-500)))
 throw e
}finally{await browser.close();server.close()}
