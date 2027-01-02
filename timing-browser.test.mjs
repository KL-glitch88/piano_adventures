import test from 'node:test'
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
const {chromium}=createRequire(import.meta.url)('playwright')
test('Chrome count-in, pickup, calibration, loop continuity and sample decoding',async()=>{
 const browser=await chromium.launch({channel:'chrome'})
 try{
  const page=await browser.newPage()
  page.setDefaultTimeout(6000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('http://localhost:9911/**',route=>{
   const f=new URL(route.request().url()).pathname.slice(1)||'index.html'
   if(f==='app.js')return route.fulfill({contentType:'text/javascript',body:fs.readFileSync(f,'utf8')+`
    window.probe={
     setup(){
      audio.settings.voice='synth'
      $('guide').value='both'
      const play=audio.playNote.bind(audio)
      window.attacks=[]
      audio.playNote=(...args)=>{attacks.push([args[5],args[7]]);return play(...args)}
      $('lead').checked=true
      $('metro').checked=true
      $('loop').checked=true
      book.bpm=220
      setBars([0]);reset();draw()
     },
     attack(ms){
      const orig=clock.read
      clock.read=()=>({beat:ms*tempoBpm()/60000,round:0})
      press(take.notes[0].midi,false,.75,performance.now())
      clock.read=orig
      return [counting,!!take.notes[0].hit,take.wrong]
     },
     get cycle(){return cycle},
     glow(){
      if(position<1.45||position>1.75)return null
      const lit=n=>n.ids.some(id=>layout.noteElements.get(id)?.classList.contains('playing'))
      return {cycle,first:take.notes.filter(n=>n.at===0&&lit(n)).length,
       second:take.notes.filter(n=>n.at===1&&lit(n)).length,
       releases:take.notes.every(n=>Number.isFinite(n.off))}
     },
     get clock(){return clock},
     audio,readScore,stop
    }`})
   return fs.existsSync(f)?route.fulfill({path:path.resolve(f)}):route.abort()
  })
  await page.goto('http://localhost:9911/')
  await page.waitForFunction(()=>!!window.probe)
  await page.selectOption('#mode','along')
  await page.evaluate(()=>probe.setup())
  await page.click('#play')
  assert.deepEqual(await page.evaluate(()=>{
   window.first=probe.clock
   return [probe.attack(-351),probe.attack(-15)]
  }),[[true,false,0],[true,true,0]])
  await page.waitForFunction(()=>probe.cycle>=1)
  assert.ok(await page.evaluate(()=>first===probe.clock))
  await page.evaluate(()=>probe.stop())
  assert.ok(await page.evaluate(()=>attacks.some(([guide,time])=>guide&&Number.isFinite(time))))
  await page.selectOption('#mode','listen')
  await page.click('#play')
  await page.waitForFunction(()=>attacks.some(([guide,time])=>!guide&&Number.isFinite(time)))
  for(const cycle of [0,1,2]){
   const sample=await page.waitForFunction(i=>probe.cycle===i&&probe.glow(),cycle)
   assert.deepEqual(await sample.jsonValue(),{cycle,first:0,second:2,releases:true})
  }
  await page.click('#play')
  await page.click('#sound')
  await page.click('.timing summary')
  await page.selectOption('#opacity','45')
  await page.click('#syncTest')
  await page.waitForSelector('#syncLamp.lit')
  await page.click('#closeSound')
  assert.deepEqual(await page.evaluate(()=>{
   const xml='<score-partwise><part><measure number="0" implicit="yes"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration></note></measure><measure><note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration></note></measure></part></score-partwise>'
   const s=probe.readScore(xml)
   return [s.measures[0].size,s.attacks[1].at,s.end,JSON.parse(localStorage['pa-sound-1']).opacity]
  }),[1,1,5,'45'])
  const offsets=await page.evaluate(async()=>{
   const {grand,ctx}=probe.audio
   const offsets=[]
   for(let i=21;i<=108;i+=3){
    await grand.load(ctx,i,8)
    offsets.push(grand.bank.get('grand/key'+i+'.mp3')?.offset)
   }
   return offsets
  })
  assert.ok(offsets.every(v=>Number.isFinite(v)&&v>=0&&v<.05))
  console.log('Decoded sample offsets (ms)',offsets.map(x=>Math.round(x*1000)))
  assert.deepEqual(errors,[])
 }finally{await browser.close()}
})
