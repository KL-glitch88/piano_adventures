import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
const {chromium}=createRequire(import.meta.url)('playwright')
const browser=await chromium.launch({channel:'chrome'})
try{
 const page=await browser.newPage()
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.setDefaultTimeout(5000)
 await page.route('http://localhost:9911/**',route=>{
  const f=new URL(route.request().url()).pathname.slice(1)||'index.html'
  if(f==='app.js')return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(f,'utf8')+`
 window.checkLine=beat=>{
  position=beat;seek()
  const stage=$('stage'),i=layout.measures[focusBar].systemIndex
  const row=layout.systems[i],next=layout.systems[i+1]
  const scale=$('score').clientWidth/layout.width
  const visible=r=>r.yTop*scale>=stage.scrollTop-1&&r.yBottom*scale<=stage.scrollTop+stage.clientHeight+1
  return {current:visible(row),following:!next||(ahead?.separate?
   $('nextScore').clientHeight>10&&$('nextScore').style.visibility==='visible'&&Math.abs($('nextScore').viewBox.baseVal.y-(next.yTop-6)*scale)<1:visible(next)),
   i,layout:$('musicWindow').className,width:stage.clientWidth,height:stage.clientHeight,scale,scroll:stage.scrollTop,screen:stage.getBoundingClientRect().bottom}
 }
 window.pickTest=bars=>{setBars(bars);reset();resizeMusic()}
 `})
  return fs.existsSync(f)?route.fulfill({path:path.resolve(f)}):route.abort()
 })
 await page.goto('http://localhost:9911/')
 await page.waitForFunction(()=>!!window.checkLine)
 await page.selectOption('#mode','along')
 for(const [width,height] of [[780,360],[360,740],[1280,800],[1024,600]]){
  await page.setViewportSize({width,height})
  for(const notation of ['sheet','learning']){
   await page.selectOption('#notation',notation)
   for(const expanded of [false,true]){
    if(expanded)await page.click('#expandScore')
    const data=await page.evaluate(()=>[0,4,8,12,16,20,24,28].map(window.checkLine))
    for(const row of data)assert.ok(row.current&&row.following,JSON.stringify({width,notation,expanded,row}))
    if(expanded)await page.click('#expandScore')
   }
  }
 }
 await page.setViewportSize({width:780,height:360})
 await page.selectOption('#notation','sheet')
 await page.selectOption('#guide','silent')
 await page.uncheck('#lead')
 await page.fill('#bpm','220')
 await page.click('#reset')
 await page.click('#play')
 const rect=await page.locator('#musicWindow').boundingBox()
 assert.ok(rect.y>=-1&&rect.y+rect.height<=361)
 assert.match(await page.innerText('#nextLabel'),/Bar 3/)
 await page.click('#expandScore')
 await page.waitForFunction(()=>document.getElementById('nextLabel').textContent.includes('Bar 5'))
 assert.ok(await page.isVisible('#nextScore'))
 await page.click('#play')
 await page.click('#expandScore')
 await page.evaluate(()=>window.pickTest([0,7]))
 assert.match(await page.innerText('#nextLabel'),/Bar 8/)
 await page.check('#loop')
 await page.evaluate(()=>window.checkLine(4))
 assert.match(await page.innerText('#nextLabel'),/Bar 1$/)
 await page.selectOption('#mode','wait')
 assert.ok(await page.isHidden('#nextLine'))
 assert.deepEqual(errors,[])
}finally{await browser.close()}
