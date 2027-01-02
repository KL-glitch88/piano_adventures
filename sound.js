import {outputTime} from './timing.js'
const offset=k=>k==='avMs'||k==='midiMs'
const defaults={autoLatency:true,avMs:0,midiMs:0,opacity:'12',voice:'grand',out:'auto',boost:'0',master:80,rh:100,lh:75,room:15,click:50,pedal:'score',expression:true,layers:false}
const $=id=>document.getElementById(id)
export function setupSound(audio,midi,pause){
 const settings=audio.settings={...defaults}
 const box=$('soundBox')
 box.innerHTML=`<div class="heading"><h2 id="soundTitle">Sound</h2><button id="closeSound" aria-label="Close sound settings">Done</button></div>
 <label>Output<select id="out"></select></label>
 <div id="route" role="status"></div>
 <label>Device piano<select id="voice"><option value="grand">Acoustic Grand</option><option value="synth">Classic synth</option></select></label>
 <div id="mix"></div>
 <label>Listen boost<select id="boost"><option value="0">Off</option><option value="3">+3 dB</option><option value="6">+6 dB</option><option value="9">+9 dB</option><option value="12">+12 dB</option></select></label>
 <label>Sustain<select id="pedal"><option value="score">Follow score</option><option value="bar">Change each bar</option><option value="off">Off</option></select></label>
 <label><input type="checkbox" id="expression">Expressive Listen mode</label>
 <p>Boost affects Listen and Test middle C on this device, including Bluetooth audio. Start low. MIDI uses channel 1 and the piano’s own sound.</p>
 <label><input type="checkbox" id="layers">Extra soft and loud samples</label>
 <p>Optional downloads from jsDelivr, up to 11 MB. The standard grand is included.</p>
 <details class="timing"><summary>Timing &amp; playhead</summary>
 <label>Playhead<select id="opacity"><option value="12">Almost transparent</option><option value="25">Light</option><option value="45">Standard</option><option value="65">Strong</option></select></label>
 <label><input type="checkbox" id="autoLatency">Automatic output compensation</label>
 <label>Audio/visual<input type="range" min="-300" max="300" id="avMs"><output id="val-avMs"></output></label>
 <p>If the flash comes before the click, increase this value. This also moves the grading reference. Use the same speakers as during practice.</p>
 <label>MIDI input<input type="range" min="-300" max="300" id="midiMs"><output id="val-midiMs"></output></label>
 <p>Positive values subtract input delay. Tap a MIDI key with the clicks and check several runs before adjusting. Your playing affects the result.</p>
 <div class="row"><button id="syncTest">Test 8 clicks</button><span id="syncLamp"></span><button id="syncReset">Reset timing</button></div>
 <p id="syncResult" role="status"></p></details>
 <div class="row"><button class="primary" id="testSound">Test middle C</button><button id="defaults">Reset sound</button></div>
 <p id="bankState" role="status"></p>
 <small>Salamander Grand Piano · Alexander Holm · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a> · <a href="grand/credits.txt" target="_blank" rel="noopener">Credits</a></small>`
 for(const [id,title] of Object.entries({master:'Master',rh:'Right hand',lh:'Left hand',room:'Reverb',click:'Click'})){
  $('mix').insertAdjacentHTML('beforeend','<label>'+title+'<input id="mix-'+id+'" type="range" min="0" max="100"><output id="val-'+id+'"></output></label>')
 }
 const field=k=>$('mix-'+k)||$(k)
 function save(){
  try{localStorage.setItem('pa-sound-1',JSON.stringify(settings))}catch{}
 }
 function sync(){
  document.documentElement.style.setProperty('--playhead-opacity',settings.opacity/100)
  for(const [k,v] of Object.entries(settings)){
   const input=field(k)
   if(typeof v==='boolean')input.checked=v
   else input.value=v
   if(typeof v==='number')$('val-'+k).value=v+(offset(k)?' ms':'%')
  }
  if(audio.masterGain)audio.masterGain.gain.value=settings.master/100
  $('route').textContent=midi.port?'MIDI · '+midi.port.name:settings.out!=='auto'&&settings.out!=='local'?'Output unavailable · using this device':settings.out==='auto'?'This device · connect MIDI to switch automatically':'This device'
  $('soundLabel').textContent=midi.port?'MIDI':settings.voice==='grand'?'Grand':'Synth'
  $('boost').disabled=!!midi.port
  $('layers').disabled=settings.voice!=='grand'
 }
 function routes(){
  const ports=[...(midi.access?.outputs.values()||[])].filter(p=>p.state==='connected')
  const select=$('out')
  select.replaceChildren(new Option('Automatic','auto'),new Option('This device','local'))
  for(const port of ports)select.add(new Option(port.name||'MIDI output',port.id))
  if(![...select.options].some(o=>o.value===settings.out))select.add(new Option('Disconnected MIDI',settings.out))
  const target=settings.out==='auto'?(ports.find(p=>p.name===midi.access?.inputs?.get(midi.inputId)?.name)||(ports.length===1?ports[0]:null)):ports.find(p=>p.id===settings.out)
  if(midi.port!==target){midi.panic();midi.port=target}
  sync()
 }
 try{
  const prefs=JSON.parse(localStorage.getItem('pa-sound-1')||'{}')
  for(const [k,v] of Object.entries(defaults)){
   const x=prefs[k]
   if(typeof x!==typeof v)continue
   if(typeof v==='number'&&!(offset(k)?Math.abs(x)<=300:x>=0&&x<=100))continue
   if(typeof v==='string'&&k!=='out'&&![...field(k).options].some(o=>o.value===x))continue
   settings[k]=x
  }
 }catch{}
 for(const k of Object.keys(defaults)){
  const input=field(k)
  input.oninput=()=>{
   const type=typeof defaults[k]
   settings[k]=type==='number'?+input.value:type==='boolean'?input.checked:input.value
   if(type==='number'){
    $('val-'+k).value=settings[k]+(offset(k)?' ms':'%')
    if(k==='master'&&audio.masterGain)audio.masterGain.gain.value=settings.master/100
    if(k==='room'&&audio.wet)audio.wet.gain.value=settings.room/100
   }
   else{endTest();test++;$('bankState').textContent='';midi.panic();audio.silence();routes()}
   save()
  }
 }
 $('sound').onclick=()=>{pause();routes();box.showModal()}
 $('closeSound').onclick=()=>box.close()
 box.onclose=()=>{endTest();test++;audio.silence();midi.panic()}
 $('defaults').onclick=()=>{endTest();audio.silence();midi.panic();Object.assign(settings,defaults);routes();save()}
 let test=0,frame,origin=null
 const hits=new Map()
 function endTest(){
  cancelAnimationFrame(frame);origin=null
  $('syncLamp').classList.remove('lit')
 }
 $('syncReset').onclick=()=>{
  endTest();audio.silence()
  Object.assign(settings,{autoLatency:true,avMs:0,midiMs:0})
  $('syncResult').textContent='Timing reset.'
  sync();save()
 }
 audio.calibrate=stamp=>{
  if(origin===null)return false
  const t=outputTime(audio.ctx,stamp-settings.midiMs,settings)-origin
  const i=Math.round(t/.65)
  if(i>=0&&i<8&&!hits.has(i)){
   hits.set(i,Math.round((t-.65*i)*1000))
   const sorted=[...hits.values()].sort((a,b)=>a-b)
   const mid=Math.floor(sorted.length/2)
   const median=Math.round((sorted[mid]+sorted[Math.floor((sorted.length-1)/2)])/2)
   $('syncResult').textContent=hits.size+' taps · median '+(median>0?'+':'')+median+' ms (positive means late)'
  }
  return true
 }
 $('syncTest').onclick=()=>{
  endTest();test++;audio.silence();hits.clear()
  if(!settings.master||!settings.click){$('syncResult').textContent='Turn up Master and Click first.';return}
  const ctx=audio.ensureContext()
  origin=ctx.currentTime+.45
  for(let i=0;i<8;i++)audio.playMetronomeClick(i%4===0,origin+i*.65)
  $('syncResult').textContent='Compare the flash with each click.'
  function flash(){
   const t=outputTime(ctx,performance.now(),settings)-origin
   $('syncLamp').classList.toggle('lit',t>=0&&t<5.2&&t%.65<.09)
   if(t<5.2)frame=requestAnimationFrame(flash)
   else endTest()
  }
  flash()
 }
 $('testSound').onclick=async()=>{
  endTest();audio.silence()
  const id=++test
  const ctx=audio.ensureContext()
  if(midi.port&&midi.sendNote(60,1,.65*settings.master/100)){$('bankState').textContent='Sent to '+midi.port.name;return}
  if(settings.voice==='grand')await audio.grand.warm(ctx,[{midi:60,velocity:.72}],settings.layers)
  if(id===test&&box.open)audio.playListenNote(60,1)
  $('bankState').textContent=settings.voice==='synth'?'Classic synth':audio.grand.failed.has('grand/key60.mp3')?'Grand unavailable · synth fallback':audio.grand.failed.size?'Grand ready · some layers unavailable':'Acoustic Grand ready'
 }
 routes()
 return routes
}
