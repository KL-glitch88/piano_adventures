// Run with Playwright and Chrome installed, from the app directory.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage({viewport:{width:360,height:740}})
 const errors=[]
 page.on('pageerror',e=>errors.push(e))
 await page.route('http://localhost:9911/**',route=>{
  const f=new URL(route.request().url()).pathname.slice(1)||'index.html'
  if(f==='app.js')return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(f,'utf8')+`
 window.preview=(value,i)=>{
  $('mode').value=value;reset()
  const g={name:ranks[i].name,stars:5-i,accuracy:100,mean:55,hits:4,total:4,missed:0,wrong:0,extra:0}
  if(assessing)g.expression={percent:100,checks:[],groups:[],misses:[]}
  put('personalBest','New best · '+g.name+' · 72 BPM')
  showGrade(g,{rows:[]})
 }`})
  return fs.existsSync(f)?route.fulfill({path:path.resolve(f)}):route.abort()
 })
 await page.goto('http://localhost:9911/')

 await page.waitForFunction(()=>!!window.preview)
 for(const m of ['along','performance']){
  for(let i=0;i<5;i++){
   await page.evaluate(([m,i])=>window.preview(m,i),[m,i])
   const icon=page.locator('#rankArt .rankIcon')
   assert.equal(await icon.getAttribute('data-mode'),m)
   assert.equal(await icon.evaluate(n=>n.style.backgroundPosition),(100-i*25)+'% '+(m==='along'?0:100)+'%')
   assert.equal(await page.locator('#levels .rankIcon').count(),5)
   assert.equal(await page.locator('#result').evaluate(n=>n.scrollWidth<=n.clientWidth+1),true)
   await page.evaluate(async()=>{const img=new Image();img.src='ranks.png';await img.decode()})
   await page.evaluate(()=>document.getElementById('result').close())
  }
 }
 assert.deepEqual(errors,[])
}finally{await browser.close()}