import {transport,outputTime,leadIn} from './timing.js'
import {award,goal,initialise,setupAwards} from './achievements.js'
import {rankIcon} from './rank-icon.js'
import {setupPlanner} from './planner.js'
import {perth,plans,tempo,rule,scope,done,record,due} from './routine.js'
import {makeShelf,applyCatalogue} from './shelf.js'
import {details,metadata} from './catalogue.js'
import {setupLibrary,commitBooks} from './library-tools.js'
import {coach,PedalCapture} from './expression-coach.js'
import {logTake,openHistory} from './history.js'
import {KeyCapture,assess,performanceGrade} from './technique.js'
import {markings,toggleMark} from './articulations.js'
import {tieTarget,addTie,addSlur,removeCurve} from './curves.js'
import {clefSummary} from './clefs.js'
import {selection,barLabel,parseBars} from './bar-selection.js'
import {setupSound} from './sound.js'
import {readScore,compare,guideHand,Take,gradeWait,gems,gradeTake,ranks,playWindowMs,editPitch,setHand,exercise,hands} from './score.js'
import {renderScore,getPlayheadCoords} from './score-renderer.js'
import {MidiEngine} from './midi-engine.js'
import {AudioEngine} from './audio-engine.js'
import {midiToPitch,parsePitch} from './music-utils.js'
import {extractXmlFromMxl} from './mxl.js'
import {setupOffline} from './offline.js'
import {bundle,validateReview,label,pdfPages} from './verification.js'
const $=id=>document.getElementById(id), put=(id,t)=>$(id).textContent=t
function el(parent,tag,t,fn){
 const n=document.createElement(tag);n.textContent=t
 if(fn)n.onclick=fn
 parent.append(n);return n
}
import {analyse,display,drills,advance} from './practice-report.js'
import {plan as exercisePlan,configure,fingerEditor} from './exercises.js'
let rounds=null,restTimer=null
try{$('fingers').checked=localStorage.getItem('pa-fingers')!=='off'}catch{}
$('fingers').onchange=()=>{
 try{localStorage.setItem('pa-fingers',$('fingers').checked?'on':'off')}catch{}
 resizeMusic()
}
function showFingers(group){
 const svg=$('score')
 for(const node of svg.querySelectorAll('.activeFinger'))node.classList.remove('activeFinger')
 const hints=[]
 if($('fingers').checked)for(const n of group){
  for(const node of svg.querySelectorAll('[data-finger="'+n.ids[0]+'"]')){
   node.classList.add('activeFinger')
   hints.push(n.hand.toUpperCase()+' '+midiToPitch(n.midi)+' · '+node.textContent)
  }
 }
 put('fingerHint',hints.join(' / '))
}
$('cancelRound').onclick=()=>$('roundDialog').close()
$('rounds').onclick=()=>{
 if(playing||session||rounds||active)return
 const today=(book.takes||[]).filter(t=>t.kind==='exercise'&&t.revision===(book.revision||1)&&perth(t.time)===perth())
 const available=k=>passage.notes(k).length>0
 configure($('roundDialog'),details(book),book.roundSettings,available,today,options=>{
  book.roundSettings=options
  persist(book)
  rounds={run:exercisePlan(options),hand:$('hand').value,mode:$('mode').value,loop:$('loop').checked}
  $('loop').checked=false
  $('mode').value='along'
  $('coach').hidden=false
  prepareRound()
  start()
 })
}
function prepareRound(){
 $('hand').value=rounds.run.hand
 $('bpm').value=rounds.run.bpm
 put('coachStatus',rounds.run.status)
 draw();reset()
}
function closeRounds(){
 const {hand,mode,loop,run}=rounds
 rounds=null
 $('coach').hidden=true
 $('hand').value=hand
 $('mode').value=mode
 $('loop').checked=loop
 $('bpm').value=book.bpm
 draw();reset()
 put('stats',run.summary)
}
function cancelRest(){
 if(restTimer===null)return
 clearInterval(restTimer)
 restTimer=null
 if(rounds)put('coachStatus',rounds.run.status)
}
function nextRound(grade){
 const {run}=rounds
 if(!run.advance(grade.accuracy)){
  closeRounds()
  put('prompt','Exercises complete')
  return
 }
 prepareRound()
 const end=Date.now()+book.roundSettings.rest*1000
 function countdown(){
  if(document.hidden||document.querySelector('dialog[open]')){cancelRest();return}
  const seconds=Math.ceil((end-Date.now())/1000)
  if(seconds<=0){cancelRest();start();return}
  put('coachStatus',grade.accuracy+'% · Rest '+seconds+'s · Next '+run.status)
 }
 restTimer=setInterval(countdown,200)
 countdown()
}
let active=null,assignedBpm=null,elapsed=0,runningSince=null
let session=null,recording=[],held=new Map(),replayFrame
const tempoBpm=()=>assignedBpm??(rounds?rounds.run.bpm:session?session.tempos[session.step]:book.bpm)
let phraseStart=null
let toastTimer
function notify(t){put('toast',t);$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,4500)}
let db,books=[],book,a,b,flags=[],url,layout,view,idx=0,undo=[],redo=[]
const demo={id:'demo',title:'Five-finger warm-up',xml:exercise(),primary:'Exercise',bpm:72,seen:[],history:[]}
function persist(val,remove=false){
 if(!db){notify('Storage unavailable. Export edits before leaving.');return}
 const tx=db.transaction('pieces','readwrite')
 const table=tx.objectStore('pieces')
 if(remove)table.delete(val.id);else table.put(val)
 tx.onabort=()=>notify('Storage full or blocked. Export your score to keep changes.')
}
function refresh(){
 phraseStart=null
 a=readScore(book.xml);b=book.alt?readScore(book.alt):null;flags=compare(a,b)
 for(const issue of book.report?.unresolved||[])flags.push({i:issue.bar-1,msg:issue.message})
 put('status',label(book))
 $('status').className='badge '+(book.edited?'edited':book.report?.status||'raw')
 const info=details(book)
 put('title',info.title)
 const pinned=books.filter(b=>b.pinned)
 const switcher=$('pinSwitch')
 switcher.hidden=!pinned.length
 switcher.replaceChildren(new Option('Pinned pieces',''),...pinned.map(b=>new Option(details(b).title,b.id)))
 switcher.onchange=()=>{const other=books.find(b=>b.id===switcher.value);if(other)openBook(other)}
 put('subtitle',[info.composer||b?.composer, a.measures.length+' bars',a.meters.join(' · '),book.primary+(b?' + '+book.secondary:'')].filter(Boolean).join('   ·   '))
 const pending=new Set(flags.map(f=>f.i).filter(i=>!book.seen.includes(i)))
 put('flags',pending.size||'')
 $('notice').hidden=!pending.size&&!a.issues.length
 put('notice',pending.size+' bars to check. '+(a.issues.length?'Primary score has notation warnings. ':'')+'Open Review to compare the notation before practice.')
 $('download').title='Export the current primary MusicXML'
}
function openBook(item,tab='studio'){
 exitCoach();stop();$('melody').value='';book=item;idx=0;undo=[];redo=[]
 if(url)URL.revokeObjectURL(url)
 url=item.pdf?URL.createObjectURL(item.pdf):null;$('pdf').hidden=!url
 refresh()
 $('bpm').value=item.bpm
 $('hi').value=$('lo').max=$('hi').max=$('inspect').max=a.measures.length
 setBars(allBars())
 $('loop').checked=false
 $('hand').value='both'
 $('mode').value='wait'
 switchTo(tab)
}
setupAwards(()=>books,notify,persist)
const showToday=setupPlanner({
 list:()=>books,notify,
 save:async(old,item)=>{
  await commitBooks(db,[{old,item}])
  books=books.map(b=>b.id===old.id?item:b)
  if(book.id===old.id)book=item
 },
 launch:(item,p,bars)=>{
  openBook(item)
  active=p
  setBars(bars)
  $('mode').value=p.mode
  $('hand').value=p.hand
  $('assignmentBar').hidden=false
  assignedBpm=tempo(active)
  $('bpm').value=tempoBpm()
  $('backToday').before($('play'))
  draw();reset()
  sheet.scrollIntoView({block:'start'})
 }
})
function assignmentStatus(){
 if(!active)return
 const p=active
 put('assignmentText',(p.suggested?'Suggested · ':'')+scope(p)+' · '+Math.min(done(book,p),p.reps)+'/'+p.reps+' today · '+rule(p)+(p.notes?' · '+p.notes:''))
}
$('backToday').onclick=()=>switchTo('today')
function switchTo(tab){
 if(sheet.classList.contains('expanded'))expandMusic(false)
 if(active){
  playHome.after($('play'),$('reset'))
  active=null;assignedBpm=null
  $('bpm').value=book.bpm
  $('assignmentBar').hidden=true
  put('again','▶ Try again');put('resultDone','Done')
 }
 exitCoach();stop();view=tab
 for(const t of ['studio','review','library','today'])$(t).classList.toggle('on',tab===t)
 $('planner').hidden=tab!=='today'
 if(tab==='today')showToday()
 $('work').hidden=tab==='library'||tab==='today';$('shelf').hidden=tab!=='library'
 $('practice').hidden=tab!=='studio';$('verify').hidden=tab!=='review'
 if(tab==='studio'){put('kicker','PRACTICE STUDIO');draw();reset()}
 if(tab==='review'){put('kicker','SCORE REVIEW');review(idx)}
 if(tab==='library')library()
}
function viewHistory(entry){
 cancelRest()
 if(playing)start()
 stopReplay()
 openHistory(entry,!!db)
}
$('progressBtn').onclick=$('takeHistory').onclick=()=>viewHistory(book)
const library=makeShelf({
 list:()=>books,open:openBook,history:viewHistory,versions:entry=>versions(entry),notify,
 save:async rows=>{
  await commitBooks(db,rows)
  const updates=new Map(rows.map(r=>[r.item.id,r.item]))
  books=books.map(b=>updates.get(b.id)||b)
  book=updates.get(book.id)||book
  refresh()
 },
 remove:entry=>{
  if(!confirm('Remove '+entry.title+' from this browser?'))return
  books=books.filter(x=>x!==entry);persist(entry,true)
  if(book===entry)openBook(books[0],'library')
  else{refresh();library()}
 }
})
$('import').onclick=()=>{stop();$('form').reset();put('error','');put('picked','HOMR is the primary scan when both engines are present.');$('modal').showModal()}
const versions=setupLibrary({list:()=>books,parse:parsePiece,notify,save:async(rows,open)=>{
 await commitBooks(db,rows)
 for(const {item} of rows)if(initialise(item))persist(item)
 const saved=rows.map(r=>r.item),ids=new Set(saved.map(r=>r.id))
 books=[...saved,...books.filter(b=>!ids.has(b.id))]
 const first=saved[0]
 if(open)openBook(first,first.report||first.alt||readScore(first.xml).issues.length?'review':'studio')
 else openBook(books.find(b=>b.id===book.id)||first,'library')
}})
async function parsePiece(inputs){
  const files=await bundle(inputs), scores=[],maps=[],pdfs=[]
  let meta,selection
  for(const f of files){
   if(/\.pdf$/i.test(f.name)){
    if(!(await f.slice(0,5).text()).startsWith('%PDF-'))throw Error('Invalid PDF.')
    pdfs.push(f.slice(0,f.size,'application/pdf'));continue
   }
   if(/\.json$/i.test(f.name)){
    const j=JSON.parse(await f.text())
    if(f.name.toLowerCase()==='differences.json'){if(inputs.length===1&&/\.zip$/i.test(inputs[0].name))selection=j.source_pdf_pages;continue}
    if(j.format||/^verified\.json$/i.test(f.name)){
     if(meta)throw Error('Choose only one verification report.')
     meta=j;continue
    }
    if(!Array.isArray(j.pages))throw Error('Choose the combined scanner JSON with a page map.')
    maps.push(j);continue
   }
   if(/\.html?$/i.test(f.name))continue
   const xml=/\.mxl$/i.test(f.name)?await extractXmlFromMxl(await f.arrayBuffer()):await f.text()
   const p=readScore(xml)
   const engine=/legato|abc2xml/i.test(f.name+' '+p.doc.querySelector('encoder')?.textContent)?'LEGATO':/homr/i.test(f.name+' '+p.doc.querySelector('software')?.textContent)?'HOMR':f.name
   scores.push({xml,p,engine,file:f})
  }
  if(!scores.length||scores.length>2||pdfs.length>1)throw Error('Select one or two MusicXML files and at most one PDF.')
  scores.sort((x,y)=>Number(y.engine==='HOMR')-Number(x.engine==='HOMR'))
  const [first,second]=scores,p=first.p
  if(meta&&(second||maps.length))throw Error('Import the reviewed XML and JSON separately from raw scans.')
  const report=meta?await validateReview(meta,p,first.file):null
  if(second&&second.p.title!==p.title&&!confirm('The titles differ. Compare these scores anyway?'))return
  for(const j of maps){
   const pair=scores.find(s=>s.engine===String(j.engine).toUpperCase())||first
   if(j.title!==pair.p.title||j.measures_by_part?.[0]!==pair.p.measures.length)throw Error('Scanner summary does not match the selected score.')
  }
  const map=maps.find(j=>String(j.engine).toUpperCase()===first.engine)||maps[0]
  const item={id:crypto.randomUUID(),xml:first.xml,alt:second?.xml,primary:report?'Reviewed score':first.engine,secondary:second?.engine,
   title:p.title,bpm:p.bpm||second?.p.bpm||80,pdf:pdfs[0],pages:meta?.pages||map?.pages,seen:[],history:[],report,original: first.xml}
  if(!meta)item.pages=pdfPages(item.pages,selection,$('pdfLayout').value)
  if(meta?.format==='piano-adventures/piece-1'){
   item.primary='Shared score'
   item.edited=meta.status==='edited'
  }
  item.library=metadata(meta?.library)
  item.composer=p.composer||second?.p.composer||''
  item.filename=inputs[0].name
  item.added=Date.now()
  applyCatalogue(item)
  return item
}
function pageOf(i){return Number(book.pages?.find(p=>p.first_measure<=i+1&&p.last_measure>=i+1)?.pdf_page)||a.measures[i].page}
$('pdf').onclick=()=>window.open(url+'#page='+pageOf(view==='review'?idx:passage.current(position).index),'_blank','noopener')
$('download').onclick=()=>{
 const link=document.createElement('a');link.download=book.title+'.musicxml'
 link.href=URL.createObjectURL(new Blob([book.xml],{type:'application/vnd.recordare.musicxml+xml'}));link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000)
}
function updateXml(xml){
 book.original??=book.xml
 if(book.xml!==xml)book.revision=(book.revision||1)+1
 book.xml=xml;book.edited=book.original!==xml;book.seen=[]
 persist(book);refresh();setBars(chosen);review(idx)
}
function meter(){
 const mixed=a.meters.length>1
 const active=a.measures[idx].timeSignature
 const scope=mixed?'bar '+(idx+1)+' until the next written meter':'the entire score'
 const sig=prompt('Time signature for '+scope+'. Original note lengths will be preserved.',active)
 if(!sig||sig===active)return
 if(!/^([1-9]|1[0-9])\/(2|4|8|16)$/.test(sig))return notify('Enter a regular meter such as 3/4.')
 const [num,den]=sig.split('/')
 let meters=a.doc.querySelectorAll('attributes > time')
 if(mixed){
  const bar=a.measures[idx].bar
  meters=bar.querySelectorAll('attributes > time')
  if(!meters.length){
   let attrs=bar.querySelector('attributes')
   if(!attrs){attrs=a.doc.createElement('attributes');bar.prepend(attrs)}
   const time=a.doc.createElement('time')
   time.append(a.doc.createElement('beats'),a.doc.createElement('beat-type'))
   attrs.insertBefore(time,attrs.querySelector('staves,clef,staff-details,transpose'))
   meters=[time]
  }
 }
 if(!meters.length)return notify('This file has no time signature. Add it in a notation editor.')
 for(const t of meters){
  t.querySelector('beats').textContent=num
  t.querySelector('beat-type').textContent=den
  t.removeAttribute('symbol')
 }
 undo.push(book.xml);redo=[];book.seen=[]
 updateXml(new XMLSerializer().serializeToString(a.doc))
}
function correct(ev){
 const pitch=prompt('Bar '+(ev.i+1)+' · Change pitch (e.g. C4, F#4, Bb3)',ev.pitches[0])
 if(!pitch||pitch===ev.pitches[0])return
 try{
  editPitch(ev,pitch.trim());undo.push(book.xml);redo=[];idx=ev.i
  updateXml(new XMLSerializer().serializeToString(a.doc));switchTo('review')
 }catch(e){notify(e.message)}
}
$('undo').onclick=()=>{redo.push(book.xml);updateXml(undo.pop())}
$('redo').onclick=()=>{undo.push(book.xml);updateXml(redo.pop())}
$('approve').onclick=()=>{
 if(book.seen.includes(idx))book.seen=book.seen.filter(i=>i!==idx)
 else{book.seen.push(idx);idx=flags.find(f=>!book.seen.includes(f.i))?.i??idx}
 persist(book);refresh();setBars(chosen);review(idx)
}
function changeCurve(edit){
 try{
  edit()
  undo.push(book.xml);redo=[]
  updateXml(new XMLSerializer().serializeToString(a.doc))
 }catch(err){notify(err.message)}
}
function markingControls(cell,ev,primary){
 const names=Object.keys(ev.marks)
 if(names.length)el(cell,'small',names.map(k=>markings[k][0]).join(' + ')).className='mark-label'
 if(!primary)return
 const menu=el(cell,'select','')
 menu.className='mark-menu'
 const target=ev.rest?'rest':ev.markGroup.length>1?'chord':ev.pitches[0]
 menu.setAttribute('aria-label','Articulation for '+target+' at beat '+(ev.beat+1))
 el(menu,'option',ev.markGroup.length>1?'Chord marks':'Marks').value=''
 for(const [key,[name,hint]] of Object.entries(markings)){
  if(ev.rest&&key!=='fermata')continue
  const opt=el(menu,'option',(ev.marks[key]?'Remove ':'Add ')+name)
  opt.value=key;opt.title=hint
 }
 menu.onchange=()=>{if(menu.value)changeCurve(()=>toggleMark(ev,menu.value))}
}
function curveControls(cell,ev,primary){
 const location=n=>n.pitches[0]+' · bar '+(n.i+1)+' beat '+Number((n.beat+1).toFixed(3))
 for(const link of ev.links){
  const start=ev===link.from
  const label=(link.kind==='tie'?'Tie':'Slur')+(start?' → ':' ← ')+location(start?link.to:link.from)
  el(cell,'small',label)
  if(primary)el(cell,'button','Remove '+link.kind,()=>changeCurve(()=>removeCurve(link))).title=label
 }
 if(!primary)return
 if(phraseStart){
  const end=el(cell,'button','End slur',()=>changeCurve(()=>addSlur(a,phraseStart,ev)))
  end.disabled=ev.at<=phraseStart.at||ev.voice!==phraseStart.voice
 }else{
  const target=tieTarget(a,ev)
  if(target)el(cell,'button','Tie to '+target.pitches[0],()=>changeCurve(()=>addTie(a,ev))).title=location(target)
  el(cell,'button','Start slur',()=>{phraseStart=ev;review(idx)})
 }
}
function review(i){
 idx=Math.min(a.measures.length-1,Math.max(0,Math.round(i)||0))
 $('inspect').value=idx+1;$('prev').disabled=!idx;$('next').disabled=idx===a.measures.length-1
 $('redo').disabled=!redo.length;$('undo').disabled=!undo.length
 put('approve',book.seen.includes(idx)?'Reopen bar':'Mark reviewed')
 const q=$('queue'),d=$('compare');q.replaceChildren();d.replaceChildren()
 const grouped=[...new Set(flags.map(f=>f.i))].sort((x,y)=>x-y)
 el(q,'small','REVIEW QUEUE')
 el(q,'p',grouped.length?grouped.length+' flagged bars · '+grouped.filter(n=>book.seen.includes(n)).length+' reviewed':'No automatic flags. Check against the original.')
 if(b)el(q,'p',new Set(flags.filter(f=>f.kind==='pitch').map(f=>f.i)).size+' bars with pitch differences. '+new Set(b.issues.map(f=>f.i)).size+' bars with notation warnings in the second scan.')
 for(const n of grouped){
  const btn=el(q,'button',(book.seen.includes(n)?'✓ ':'')+'Bar '+(n+1)+' · '+flags.filter(f=>f.i===n).map(f=>f.msg).join(' / '),()=>review(n))
  btn.classList.toggle('on',n===idx)
 }
 el(d,'small','PAGE '+pageOf(idx)+'   /   BAR '+(idx+1)+' OF '+a.measures.length)
 const help=el(d,'details','')
 el(help,'summary','How to play the markings')
 for(const [name,hint] of Object.values(markings))el(help,'p',name+' · '+hint)
 el(help,'p','Use Marks to add or remove a symbol. Chord marks apply to the same hand and voice. Expressive Listen mode demonstrates the markings.')
 if(book.report){
  const panel=el(d,'details','')
  el(panel,'summary',book.edited?'Original review · score edited since import':'Verification report · '+book.report.changes.length+' changes')
  panel.open=true
  el(panel,'p','Review status comes from the supplied report. The app checks the file match and bar counts.')
  if(a.meters.length>1)el(panel,'p','Mixed meter is supported. This score uses '+a.meters.join(' and ')+'. The original review notes are preserved below.')
  const changes=el(panel,'ul','')
  for(const c of book.report.changes)el(changes,'li',c)
  for(const c of book.report.unresolved)el(panel,'button','Bar '+c.bar+' · '+c.message,()=>review(c.bar-1))
 }
 for(const s of [a,b].filter(Boolean)){
  const m=s.measures[idx]
  el(d,'h3',(s===a?book.primary:book.secondary)+' · '+(m?.timeSignature||'')+' · '+(s.bpm?s.bpm+' bpm':'No tempo'))
  if(s===a)el(d,'button','Edit meter',meter)
  if(!m){el(d,'p','Missing bar');continue}
  if(s===a&&phraseStart){
   el(d,'p','Slur from '+phraseStart.pitches[0]+' in bar '+(phraseStart.i+1)+'. Select a later note in this voice. You can move to another bar.')
   el(d,'button','Cancel slur',()=>{phraseStart=null;review(idx)})
  }
  for(const hand of hands){
   const row=el(d,'div','');row.className='row'
   el(row,'b',hand==='rh'?'Upper staff':'Lower staff')
   el(row,'small',clefSummary(m,hand))
   for(const ev of m[hand]){
    const name=(ev.rest?'Rest':ev.pitches[0])+(ev.stop?' ↝':'')+' · '+Number(ev.duration.toFixed(3))
    const cell=el(row,'div','')
    cell.className='review-note'
    const btn=el(cell,'button',name,()=>correct(ev))
    if(!ev.rest){
     const pick=el(cell,'select','')
     pick.setAttribute('aria-label','Hand for '+ev.pitches[0]+' at beat '+(ev.beat+1))
     for(const h of hands)el(pick,'option',h==='rh'?'Right':'Left').value=h
     pick.value=ev.hand
     pick.className=ev.hand[0]
     fingerEditor(cell,ev,s===a,()=>{
      undo.push(book.xml);redo=[]
      updateXml(new XMLSerializer().serializeToString(a.doc))
     })
     curveControls(cell,ev,s===a)
     pick.disabled=s!==a||ev.stop
     pick.onchange=()=>{
      setHand(ev,pick.value)
      undo.push(book.xml);redo=[]
      updateXml(new XMLSerializer().serializeToString(a.doc))
     }
    }
    markingControls(cell,ev,s===a)
    btn.title='Beat '+(ev.beat+1)+' · '+ev.duration+' quarter beats'
    btn.disabled=s!==a||ev.rest||ev.start||ev.stop
   }
  }
  for(const f of s.issues.filter(f=>f.i===idx))el(d,'p',f.msg)
 }
 el(d,'p','Select a pitch to edit it. Choose the playing hand below each note. This keeps the printed staff and pitch unchanged. A tie holds one key across adjacent notes of the same pitch. Set the hand on the first note. A slur connects a phrase. Play every note smoothly. Durations are in quarter beats.')
 const src=$('source')
 const href=url+'#page='+pageOf(idx)+'&view=FitH'
 if(!url)src.replaceChildren()
 else if(src.firstChild?.getAttribute('src')!==href){
  src.replaceChildren();const frame=el(src,'iframe','');frame.title='Original score';frame.src=href
 }
}
$('inspect').onchange=()=>review(+$('inspect').value-1)
$('prev').onclick=()=>review(idx-1);$('next').onclick=()=>review(idx+1)
for(const tab of ['library','review','studio','today'])$(tab).onclick=()=>switchTo(tab)

const audio=new AudioEngine(),keys=new Map()
let pedal=new PedalCapture(),expressionPlan
let assessing=false,capture=new KeyCapture(),eventMap=new Map()
let position=0,take,playing=false,raf,clock,cycle=0,countUnit=1,countBeats=0,mode='wait',focusBar=-1,finishAt=0
let counting=false,preparing=false,started=false
let chosen=[],passage,draft=[]
function allBars(){
 return Array.from({length:a.measures.length},(_,i)=>i)
}
function setBars(bars){
 chosen=bars
 passage=selection(a,bars)
 $('lo').value=bars[0]+1
 $('hi').value=bars.at(-1)+1
 $('barRange').hidden=passage.multiple
 put('pickBars',passage.multiple?'Bars '+passage.label+' ▾':'Bars ▾')
 $('pickBars').title='Choose bars · '+passage.label
 $('expandedBars').title=$('pickBars').title
}
function updateDraft(bars,error=''){
 draft=bars
 const selected=new Set(bars)
 for(const [i,btn] of [...$('barGrid').children].entries())btn.setAttribute('aria-pressed',String(selected.has(i)))
 $('applyBars').disabled=!bars.length
 $('pickStatus').classList.toggle('invalid',!!error)
 put('pickStatus',error||(bars.length?bars.length+' of '+a.measures.length+' selected':'Select at least one bar.'))
}
function fillDraft(bars){
 $('barList').value=barLabel(bars)
 updateDraft(bars)
}
$('barList').oninput=()=>{
 try{updateDraft(parseBars($('barList').value,a.measures.length))}
 catch(e){updateDraft([],e.message)}
}
$('barList').onkeydown=e=>{if(e.key==='Enter')$('applyBars').click()}
$('allBars').onclick=()=>fillDraft(allBars())
$('clearBars').onclick=()=>fillDraft([])
$('currentBar').onclick=()=>fillDraft([Math.max(0,focusBar)])
$('cancelBars').onclick=()=>$('barPicker').close()
$('applyBars').onclick=()=>{
 if(!draft.length)return
 $('barPicker').close()
 setBars(draft)
 reset();draw();focusBar=-1;seek()
}
$('pickBars').onclick=$('expandedBars').onclick=()=>{
 if(playing)start()
 const grid=$('barGrid')
 grid.replaceChildren()
 for(const i of allBars()){
  const btn=el(grid,'button',String(i+1),()=>{
   const set=new Set(draft)
   if(set.has(i))set.delete(i)
   else set.add(i)
   fillDraft([...set].sort((x,y)=>x-y))
  })
  btn.setAttribute('aria-label','Bar '+(i+1))
  if(i===focusBar)btn.setAttribute('aria-current','true')
 }
 fillDraft(chosen)
 $('barPicker').showModal()
 grid.children[focusBar]?.scrollIntoView({block:'nearest'})
}
function readRange(){
 const count=a.measures.length
 const first=Math.min(count,Math.max(1,Math.round(+$('lo').value)))
 const last=Math.min(count,Math.max(first,Math.round(+$('hi').value)||count))
 setBars(allBars().slice(first-1,last))
}
function jump(i){
 if(playing||session||rounds||active)return
 if(passage.multiple){
  $('pickBars').click()
  $('barGrid').children[i]?.focus()
  return
 }
 $('lo').value=i+1
 if(+$('hi').value<=i)$('hi').value=a.measures.length
 readRange()
 reset();draw();focusBar=-1;seek()
}
const sheet=$('stage').closest('.sheet')
const scoreProfile=()=>matchMedia('(orientation: portrait)').matches?'portrait':'landscape'
const scorePrefs={}
for(const profile of ['portrait','landscape']){
 let saved
 try{saved=JSON.parse(localStorage.getItem('pa-sheet-'+profile))}catch{}
 scorePrefs[profile]={
  zoom:Number.isInteger(saved?.zoom)&&saved.zoom>=35&&saved.zoom<=160?saved.zoom:0,
  height:[0,35,50,70,90].includes(saved?.height)?saved.height:0
 }
}
function saveSize(key,value){
 const profile=scoreProfile()
 scorePrefs[profile][key]=value
 try{localStorage.setItem('pa-sheet-'+profile,JSON.stringify(scorePrefs[profile]))}catch{}
 resizeMusic()
}
function resizeMusic(){
 if(view!=='studio'||!a)return
 draw()
 // Redrawing the notation must not reset the take or replay notes.
 for(const n of take?.notes||[]){
  if(!n.hit&&(!n.sounded||n.ended))continue
  for(const id of n.ids){
   const node=layout.noteElements.get(id)
   if(n.hit)node?.classList.add('hit')
   if(n.sounded&&!n.ended)node?.classList.add('playing')
  }
 }
 focusBar=-1;seek()
}
let shownZoom=100
function zoomBy(direction){
 const steps=[35,40,45,50,55,60,65,70,75,80,90,100,110,125,140,160]
 const zoom=direction>0?steps.find(x=>x>shownZoom):steps.reverse().find(x=>x<shownZoom)
 if(zoom)saveSize('zoom',zoom)
}
$('zoomOut').onclick=()=>zoomBy(-1)
$('zoomIn').onclick=()=>zoomBy(1)
$('fitScore').onclick=()=>saveSize('zoom',0)
$('heightChoice').onchange=e=>saveSize('height',Number(e.target.value))
const playHome=document.createComment('Play control')
$('play').before(playHome)
let readingOrigin
function expandMusic(expand){
 if(expand)readingOrigin={y:window.scrollY,width:window.innerWidth}
 for(const panel of document.querySelectorAll('header,#work>.heading,#practice>.controls,.keys'))panel.inert=expand
 sheet.classList.toggle('expanded',expand)
 document.body.classList.toggle('reading',expand)
 $('expandScore').setAttribute('aria-pressed',String(expand))
 put('expandScore',expand?'Close':'Expand')
 if(active)$('backToday').before($('play'))
 else if(expand)$('scoreTools').append($('reset'),$('play'))
 else playHome.after($('play'),$('reset'))
 resizeMusic()
 if(!expand&&playing&&ahead)showReadingArea()
 else if(!expand){
  if(readingOrigin.width===window.innerWidth)window.scrollTo(0,readingOrigin.y)
  else sheet.scrollIntoView({block:'start'})
 }
}
$('expandScore').onclick=()=>expandMusic(!sheet.classList.contains('expanded'))
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&sheet.classList.contains('expanded')&&!document.querySelector('dialog[open]'))expandMusic(false)
})
// Follow the selected lines, including jumps across unselected bars.
let ahead=null
function showReadingArea(){
 const area=ahead.separate?$('musicWindow'):$('stage')
 area.scrollIntoView({block:'nearest',behavior:'instant'})
}
function draw(side=false){
 const {zoom,height}=scorePrefs[scoreProfile()]
 const stage=$('stage'),box=$('musicWindow')
 const reading=$('mode').value==='along'&&chosen.length>1
 ahead=null
 box.className=side===true?'split':''
 box.style.height=''
 $('nextLine').hidden=true
 $('heightChoice').value=height
 stage.style.height=height&&!sheet.classList.contains('expanded')?'max(180px, '+height+'dvh)':''
 stage.style.minHeight=''
 const available=Math.max(1,stage.clientWidth-2)
 const scale=zoom?zoom/100:Math.min(1,available/640)
 shownZoom=Math.round(scale*100)
 put('scaleValue',shownZoom+'%')
 $('zoomOut').disabled=shownZoom<=35
 $('zoomIn').disabled=shownZoom>=160
 $('fitScore').setAttribute('aria-pressed',String(!zoom))
 const virtual=zoom?Math.floor(available/scale):Math.min(1060,Math.round(available/scale))

 const hand=$('hand').value
 layout=renderScore($('score'),a,{showFingers:$('fingers').checked,printed:$('notation').value==='sheet',containerWidth:virtual,showLabels:$('labels').checked,showRH:hand!=='lh',showLH:hand!=='rh',
 selectedBars:chosen.length<a.measures.length||$('loop').checked?new Set(chosen):null,
 onMeasureClick:jump,
 onNoteClick:info=>{
  if(playing)return
  if(!passage.multiple)jump(info.measureIndex)
  for(const p of info.event.pitches)previewKey(parsePitch(p).midi)
 }
 })
 // Grow Auto once per layout, avoiding jumps between ordinary and tall bars.
 const tallest=layout.systems.reduce((h,row)=>Math.max(h,row.height),0)
 const expanded=sheet.classList.contains('expanded')
 const rows=layout.systems
 const order=reading?[...new Set(chosen.map(i=>layout.measures[i].systemIndex))]:[]
 let needed=tallest
 let limit=expanded||height?stage.clientHeight:Math.max(stage.clientHeight,innerHeight*.76)
 if(order.length>1){
  const next=new Map()
  let gap=false
  for(let i=1;i<order.length;i++){
   const prev=order[i-1],idx=order[i]
   next.set(prev,idx)
   if(idx!==prev+1)gap=true
   else needed=Math.max(needed,rows[idx].yBottom-rows[prev].yTop)
  }
  if($('loop').checked){next.set(order.at(-1),order[0]);gap=true}
  // Short landscape windows have more space beside the music than below it.
  if(!side&&available>=600&&available>limit*1.65&&(gap||needed*scale+20>limit&&(zoom||limit<500)))return draw(true)
  const separate=!!(side||gap||zoom&&needed*scale+20>limit)
  if(separate){
   needed=tallest
   if(!side)box.className='stack'
   if(!expanded)box.style.height=Math.ceil(Math.min(limit,Math.max(stage.clientHeight,side?tallest*scale+20:limit)))+'px'
   stage.style.height='auto'
   $('nextLine').hidden=false
   limit=stage.clientHeight
   box.classList.toggle('tracking',playing)
  }
  ahead={next,separate}
 }
 const pixels=Math.max(1,Math.floor(layout.width*(!zoom&&(expanded||ahead)?
  Math.min(scale,Math.max(1,limit-20)/needed):scale)))
 if(!height&&!expanded){
  const required=Math.ceil(needed*pixels/layout.width)+20
  if(required>stage.clientHeight&&!ahead?.separate)stage.style.minHeight=required+'px'
 }
 if((expanded||ahead)&&!zoom){
  shownZoom=Math.round(pixels/layout.width*100)
  put('scaleValue',shownZoom+'%')
  $('zoomOut').disabled=shownZoom<=35
 }
 $('score').setAttribute('width',pixels)
 $('score').setAttribute('height',layout.height*pixels/layout.width)
 for(const m of a.measures)for(const h of hands)for(const e of m[h])if(e.stop){
  const group=layout.noteElements.get(e.id)
  const note=group?.querySelector('.notehead')
  if(note){
   const ns='http://www.w3.org/2000/svg'
   const x=Number(note.getAttribute('cx')),y=Number(note.getAttribute('cy'))
   const curve=document.createElementNS(ns,'path')
   curve.setAttribute('d','M '+(x-25)+' '+(y+6)+' q 12 11 23 0')
   curve.setAttribute('fill','none');curve.setAttribute('stroke',note.getAttribute('stroke'));if(!e.tieFrom)group.append(curve)
   const tt=document.createElementNS(ns,'title');tt.textContent='Tied continuation · hold the previous key';group.append(tt)
  }
 }
 if(take)showFingers(take.group(take.next))
}
function followLine(where,stage){
 const i=where.systemIndex,row=layout.systems[i],next=layout.systems[ahead.next.get(i)]
 const scale=$('score').clientWidth/layout.width
 const top=row.yTop*scale
 if(ahead.separate){
  $('nextScore').style.visibility=next?'visible':'hidden'
  put('nextLabel',next?'Next · Bar '+(chosen.find(n=>layout.measures[n].systemIndex===next.index)+1):'Final line')
  $('paper').style.setProperty('--cutTop',Math.max(0,top-8)+'px')
  $('paper').style.setProperty('--cutBottom',Math.max(0,(layout.height-row.yBottom)*scale-8)+'px')
  if(next){
   $('nextScore').style.setProperty('--ratio',layout.width/(next.height+12))
   $('nextScore').setAttribute('viewBox',[0,(next.yTop-6)*scale,layout.width*scale,(next.height+12)*scale].join(' '))
  }
 }
 if(row.height*scale>stage.clientHeight)return false
 const end=(!ahead.separate&&next?next:row).yBottom*scale
 const margin=Math.max(0,Math.min(10,(stage.clientHeight-(end-top))/2))
 if(ahead.separate||top<stage.scrollTop||end+margin>stage.scrollTop+stage.clientHeight)
  stage.scrollTop=Math.max(0,Math.floor(top-margin))
 return true
}
function seek(){
 const where=getPlayheadCoords(layout,passage.original(position),$('score'))
 if(!where)return
 const stage=$('stage')
 Object.assign($('cursor').style,{left:where.x+'px',top:where.yTop+'px',height:where.height+'px'})
 if(focusBar!==where.measureIndex){
  focusBar=where.measureIndex;put('bar','Bar '+(focusBar+1)+' / '+a.measures.length+(a.meters.length>1?' · '+a.measures[focusBar].timeSignature:''))
  const margin=Math.min(36,Math.max(0,(stage.clientHeight-where.height)/2))
  const bottom=where.yTop+where.height
  if(!(ahead&&followLine(where,stage))&&(where.yTop<stage.scrollTop||bottom+margin>stage.scrollTop+stage.clientHeight)){
   // At very high zoom keep low ledger notes visible even if both staves cannot fit.
   stage.scrollTop=Math.max(0,where.favorBass&&where.height>stage.clientHeight?
    Math.ceil(bottom-stage.clientHeight):where.yTop-margin)
  }
 }
 if(where.x<stage.scrollLeft||where.x>stage.scrollLeft+stage.clientWidth-40)stage.scrollLeft=Math.max(0,where.x-110)
}
function stop(){
 clock?.stop()
 clock=null
 if(runningSince!==null){elapsed+=performance.now()-runningSince;runningSince=null}
 cancelRest()
 if(playing)for(const event of held.values())event.end=Math.min(position,passage.length)
 held.clear()
 if(assessing&&playing&&position<passage.length){
  if(started)pedal.interrupted=true
  for(const n of capture.down.values())n.interrupted=true
  capture.down.clear()
 }
 generation++;preparing=false;audio.silence();midi.panic()
 $('musicWindow').classList.remove('tracking')
 if(counting){counting=false;put('prompt','Count-in cancelled');finishAt=1}
 cancelAnimationFrame(raf);playing=false;put('play','▶ Start')
 for(const id of ['midiInput','melody','notation','hand','mode','lo','hi','bpm','loop','labels','lead','guide'])$(id).disabled=false
 lockCoach()
}
function highlight(next){
 for(const k of keys.values())k.classList.remove('lh','rh')
 take.next=next
 const group=take.group(next)
 showFingers(group)
 for(const n of group)keys.get(n.midi)?.classList.add(n.hand)
 return group
}
function feedback(){
 const next=mode==='wait'?take.pending():take.upcoming(position)
 const group=highlight(next)
 if(mode==='wait'&&next){
  position=next.at;seek()
  const sc=$('scroll'),xs=group.map(n=>keys.get(n.midi).offsetLeft)
  if(Math.min(...xs)<sc.scrollLeft||Math.max(...xs)>sc.scrollLeft+sc.clientWidth-28)sc.scrollLeft=(Math.min(...xs)+Math.max(...xs)-sc.clientWidth)/2
 }
 put('prompt',mode==='listen'?'Listen to the selected bars':mode==='wait'?'Next   '+group.map(n=>midiToPitch(n.midi)).join(' + '):'Follow the gold line')
 const s=take.stats()
 put('stats',mode==='listen'?'':s.hits+' / '+s.total+' notes  ·  '+s.extra+(mode==='along'?' unmatched':' wrong'))
}
let guideNotes=[],usedGuide=false
try{
 const prefs=JSON.parse(localStorage.getItem('pa-guide-1'))
 if(prefs){
  if([...$('guide').options].some(o=>o.value===prefs.choice))$('guide').value=prefs.choice
  if(Number.isInteger(prefs.volume)&&prefs.volume>=0&&prefs.volume<=100)$('guideVolume').value=prefs.volume
 }
}catch{}
function guideSettings(save=false){
 const choice=$('guide').value,volume=+$('guideVolume').value
 const hand=guideHand(choice,$('hand').value)
 $('guideVolume').disabled=hand==='silent'
 put('guideLevel',volume+'%')
 audio.setGuideVolume(volume/100)
 const part={both:'Both hands',rh:'Right hand',lh:'Left hand'}[hand]
 put('guideHint',!part||!volume?'Guide muted':!guideNotes.length?'No guide notes in these bars':part+' · on this device')
 if(save)try{localStorage.setItem('pa-guide-1',JSON.stringify({choice,volume}))}catch{}
}
$('guideVolume').oninput=()=>guideSettings(true)
$('guide').onchange=()=>{reset();guideSettings(true)}
function reset(continuous=false){
 usedGuide=false
 $('lastGem').hidden=true
 if(continuous!==true)stop()
 elapsed=0
 if(active&&continuous!==true){
  assignedBpm=tempo(active)
  $('bpm').value=tempoBpm()
  assignmentStatus()
 }
 recording=[];started=false;assessing=$('mode').value==='performance'
 mode=assessing?'along':$('mode').value
 $('performanceHint').hidden=!assessing||$('hand').value!=='both'
 pedal=new PedalCapture()
 capture=new KeyCapture()
 if(assessing)eventMap=new Map(a.notes.map(e=>[e.id,e]))
 $('guidePanel').hidden=$('leadLabel').hidden=mode!=='along'
 // Listen repeats the same scheduled performance, including pedal and articulation.
 if(continuous===true&&mode==='listen'){
  for(const n of take.notes){n.sounded=false;n.ended=false}
 }else take=new Take(passage.notes($('hand').value))
 position=0;focusBar=-1;finishAt=0
 for(const el of layout.noteElements.values())el.classList.remove('hit','playing')
 // Guide notes never enter the player's Take or MIDI input.
 const hand=guideHand($('guide').value,$('hand').value)
 guideNotes=mode==='along'&&hand!=='silent'?passage.notes(hand):[]
 if(assessing)expressionPlan=passage.listen(take.notes,{expression:true,pedal:'off'}).expressionPlan
 if(mode==='along'){
  if(guideNotes.length)passage.listen(guideNotes,{expression:true,pedal:'off'})
  guideSettings()
 }
 put('scoreinfo',take.notes.length+' key presses')
 $('metro').disabled=mode==='wait'
 feedback();seek()
}
let generation=0,plan,preloadAt=0
function localSamples(){
 if(audio.settings.voice!=='grand')return null
 if(mode==='listen')return midi.port?null:take.notes
 return guideNotes.length&&+$('guideVolume').value?guideNotes:null
}
async function start(looping=false){
 if(active&&!playing&&!due(active,perth())){switchTo('today');notify('This assignment has ended.');return}
 cancelRest()
 if(!playing&&assessing&&!midi.connectedDevices.length){
  const before=generation
  await midi.connect()
  if(playing||before!==generation||!assessing)return
  if(!midi.connectedDevices.length){notify('Connect a MIDI piano or choose Play along for touch practice.');return}
 }
 if(playing){
  if(counting)reset()
  else{stop();if(started)put('play','▶ Resume')}
  return
 }
 if(chosen.some(i=>hands.some(h=>a.measures[i][h].some(n=>n.beat<-.001||n.beat+n.duration>a.measures[i].size+.001)))){
  notify('Notes exceed the meter. Review the time signature before playing.');return
 }
 if(finishAt||!take)reset()
 if(!take.notes.length){notify('No playable notes for this hand in the selected bars.');return}
 audio.ensureContext();playing=true;$('rounds').disabled=true;put('play','Ⅱ Pause')
 if(ahead?.separate)$('musicWindow').classList.add('tracking')
 if(ahead){focusBar=-1;seek()}
 if(ahead&&!looping&&!sheet.classList.contains('expanded'))showReadingArea()
 for(const id of ['midiInput','melody','notation','hand','mode','lo','hi','bpm','loop','labels','lead','guide'])$(id).disabled=true
 if(mode==='listen'||guideNotes.length){
  const run=++generation
  preloadAt=position
  const listen=mode==='listen'
  if(listen)plan=passage.listen(take.notes,audio.settings)

  const samples=localSamples()
  if(samples){
   preparing=true;put('prompt','Preparing Acoustic Grand…')
   const first=samples.filter(n=>(listen?n.off:n.at+n.len)>position&&n.at<position+12)
   const warm=audio.grand.warm(audio.ctx,first,audio.settings.layers)
   await Promise.race([warm,new Promise(resolve=>setTimeout(resolve,1800))])
   if(run!==generation)return
   preparing=false;feedback()
   if(audio.grand.failed.size)notify('Some samples unavailable. Using the closest available sound.')
  }
  if(listen)for(const n of take.notes)if(n.off>position)n.sounded=false
 }
 if(mode==='wait'){started=true;runningSince=performance.now();feedback();return}
 const {count,unit}=leadIn(a.measures[chosen[0]])
 countBeats=mode==='along'&&!started&&!looping&&$('lead').checked?count:0
 countUnit=unit
 counting=!!countBeats
 cycle=0
 const listen=mode==='listen',ctx=audio.ctx
 const offset=position
 clock=transport({ctx,settings:audio.settings,bpm:tempoBpm(),passage,offset,
  plan:listen?plan:null,notes:listen?take.notes:guideNotes,
  count:countBeats,unit:countUnit,loop:$('loop').checked,
  emit(e,when,duration,round){
   const n=e.note
   if(!n){
    if(e.count||$('metro').checked)audio.playMetronomeClick(e.accent,when)
    return
   }
   const balance=audio.settings[n.hand]/100
   if(listen){
    const now=performance.now()
    const stamp=now+1000*(when-outputTime(ctx,now,audio.settings,now))
    if(!midi.sendNote(n.midi,duration,n.velocity*balance*audio.settings.master/100,stamp))
     audio.playListenNote(n.midi,duration,n.velocity,balance,when)
   }else if(+$('guideVolume').value){
    guided.add(round)
    audio.playNote(n.midi,duration,n.velocity,balance,false,true,null,when)
   }
  }
 })
 guided.clear()
 if(!counting)started=true
 clock.start()
 raf=requestAnimationFrame(tick)
}
const guided=new Set()
function showWaitGrade(g){
 put('takeInfo','WAIT FOR NOTES  ·  '+(chosen.length===1?'BAR ':'BARS ')+passage.label)
 $('gem').style.color=g.color
 put('solved',g.total)
 put('mistakes',g.wrong)
 const fewer=g.next?g.wrong-g.next.limit:0
 put('goal',g.next?'You finished! Try for '+g.next.name+' with '+fewer+' fewer '+(fewer===1?'mistake':'mistakes')+' next time.':
  'Diamond! Every note was right.')
 for(const [i,gem] of gems.entries()){
  const row=el($('levels'),'div','')
  rankIcon(el(row,'b',active?gem.name:(5-i)+'★ '+gem.name),'wait',gem.name)
  const from=i?gems[i-1].limit+1:0
  el(row,'span',(i===0?'0':Number.isFinite(gem.limit)?from+'–'+gem.limit:from+'+')+' wrong')
 }
}
function showGrade(g,report){
 const waiting=mode==='wait'
 $('result').classList.toggle('waitAward',waiting)
 $('levels').replaceChildren()
 $('rankArt').replaceChildren()
 if(!waiting)rankIcon($('rankArt'),$('mode').value,g.name)
 $('result').classList.toggle('concertAward',assessing)
 $('technique').replaceChildren()
 $('technique').hidden=$('performanceRule').hidden=!g.expression
 $('coaching').hidden=!g.coaching
 if(g.expression)showExpression(g.expression)
 if(g.coaching)showCoaching(g.coaching)
 if(waiting)showWaitGrade(g)
 else showAlongGrade(g)
 put('stars','★'.repeat(g.stars))
 el($('stars'),'span','☆'.repeat(5-g.stars))
 $('stars').setAttribute('aria-label',g.stars+' out of 5 stars')
 put('rank',g.name)
 $('rubric').open=false
 prepareReport(waiting,report)
 $('stars').hidden=!!active
 $('rubric').querySelector('summary').textContent=active?'How to reach each rank':'How to earn stars'
 if(active){
  const complete=done(book,active)>=active.reps
  put('resultDone','Back to Today')
  put('again',complete?'Play again':'Continue'+(tempo(active)?' · '+tempo(active)+' BPM':''))
  $('practise').hidden=true
  put('planStatus','')
 }
 $('result').showModal()
 $('result').scrollTop=0
}
function showCoaching({rows,messages}){
 const panel=$('coachingRows')
 panel.replaceChildren()
 const passed=rows.filter(r=>r.ok).length
 put('coachingTitle','Expression tips'+(rows.length?' · '+passed+' of '+rows.length+' matched':''))
 $('coaching').open=rows.some(r=>!r.ok)
 for(const r of rows){
  const item=el(panel,'article','')
  item.className=r.ok?'matched':'adjust'
  el(item,'b',(r.ok?'✓ ':'Try · ')+r.skill+' · Bar '+r.bar+' · '+r.part)
  el(item,'p',r.detail)
 }
 for(const text of messages)el(panel,'p',text)
 if(!rows.length)el(panel,'p','Try a complete marked phrase. For balance feedback, practise both hands and choose the melody hand.')
}
function showExpression(report){
 const panel=$('technique')
 el(panel,'b',report.percent==null?'No measurable expression marks':'Expression · '+report.percent+'%')
 if(report.percent==null)el(panel,'p','Stars use notes and rhythm for this take.')
 for(const {skill,passed,total} of report.groups){
  const row=el(panel,'div','')
  el(row,'span',skill);el(row,'strong',passed+' / '+total)
 }
 const tips=new Set()
 for(const m of report.misses){
  const tip='Bar '+m.bar+' · '+(m.hand==='rh'?'Right':'Left')+' · '+m.tip
  if(!tips.has(tip))el(panel,'p',tip)
  tips.add(tip)
  if(tips.size>=3)break
 }
}
function showAlongGrade(g){
for(const [i,r] of ranks.entries()){
 const row=el($('levels'),'div','')
 const title=el(row,'b',active?r.name:(ranks.length-i)+'★ '+r.name)
 rankIcon(title,$('mode').value,r.name)
 el(row,'span',(r.accuracy?r.accuracy+'%+':'1+ hit')+' · ≤ '+r.ms+' ms')
}
 put('takeInfo',(g.expression?'PERFORMANCE':'PLAY ALONG')+'  ·  BARS '+passage.label+'  ·  '+tempoBpm()+' BPM')
 put('accuracy',g.accuracy+'%')
 put('timing',g.mean===null?'—':g.mean+' ms')
 put('correct',g.hits+'/'+g.total)
 for(const key of ['missed','wrong','extra'])put(key,g[key])
 const next=ranks[4-g.stars]
 const target=[]
 if(next&&g.accuracy<next.accuracy)target.push(next.accuracy+'% accuracy')
 if(next&&g.mean>next.ms)target.push('average timing within '+next.ms+' ms')
 put('goal',g.limited?'Try the expression tips above to reach the next rank.':!g.hits?'Try one hand at a slower tempo. Land a note to earn your first rank.':
  !next?'Master! Every note was right and on time.':
  'Aim for '+target.join(' and ')+' to earn '+next.name+'!')
}
const locked=['mode','lo','hi','bpm','hand','loop','pickBars','expandedBars']
function lockCoach(){
 for(const id of locked)$(id).disabled=!!active||!!session||!!rounds
 $('rounds').disabled=!!active||!!session||!!rounds||playing
}
function loadDrill(){
 const {queue,index,tempos,step,streak}=session
 setBars(queue[index].bars)
 $('bpm').value=tempos[step]
 $('coach').hidden=false
 put('coachStatus','Section '+(index+1)+'/'+queue.length+' · Target '+barLabel(queue[index].targets)+' · '+tempos[step]+' bpm · '+streak+'/3')
 reset();draw();focusBar=-1;seek()
}
function exitCoach(){
 if(rounds)return closeRounds()
 if(!session)return
 const {original}=session
 session=null
 $('coach').hidden=true
 $('bpm').value=book.bpm
 setBars(original)
 reset();draw();focusBar=-1;seek()
 put('again','▶ Try again');put('resultDone','Done')
}
$('endCoach').onclick=exitCoach
function stopReplay(){
 if(replayFrame!=null){cancelAnimationFrame(replayFrame);audio.silence();replayFrame=null}
 for(const id of ['mine','reference'])$(id).setAttribute('aria-pressed','false')
 put('listenStatus','')
}
function replay(id){
 const active=$(id).getAttribute('aria-pressed')==='true'
 stopReplay()
 if(active)return
 const mine=id==='mine',bpm=tempoBpm()
 const events=mine?recording.slice().sort((a,b)=>a.at-b.at):passage.notes($('hand').value)
 if(!events.length)return
 if(!mine)passage.listen(events,{expression:true,pedal:'off'})
 audio.ensureContext()
 $(id).setAttribute('aria-pressed','true')
 const origin=performance.now(),seconds=60/bpm
 let index=0
 function frame(now){
  const beat=(now-origin)/1000/seconds
  while(index<events.length&&events[index].at<=beat){
   const e=events[index++]
   audio.playNote(e.midi,Math.max(.05,((mine?(e.end??passage.length):e.off)-e.at)*seconds),e.velocity)
  }
  put('listenStatus',(mine?'Your take':'Reference')+' · Bar '+(passage.current(beat).index+1)+' · Tap again to stop')
  if(beat>=passage.length+.4){stopReplay();return}
  replayFrame=requestAnimationFrame(frame)
 }
 replayFrame=requestAnimationFrame(frame)
}
$('mine').onclick=()=>replay('mine')
$('reference').onclick=()=>replay('reference')
$('result').addEventListener('close',stopReplay)
$('result').oncancel=()=>{stopReplay();exitCoach()}
$('resultDone').onclick=()=>{stopReplay();$('result').close();if(active)switchTo('today');else exitCoach()}
function prepareReport(waiting,report){
 $('analysis').open=false
 $('heatScore').replaceChildren()
 $('analysis').ontoggle=()=>{if(!$('analysis').open)stopReplay()}
 $('again').onclick=()=>{stopReplay();$('result').close();if(active)reset();else start()}
 if(waiting)return
 const bpm=tempoBpm()
 $('mine').disabled=!recording.length
 $('analysis').ontoggle=()=>{
  if(!$('analysis').open){stopReplay();return}
  if(!$('heatScore').childElementCount)display(report,a,passage,bpm,$('hand').value,$('notation').value==='sheet')
 }
 const queue=session?.queue||drills(report.rows)
 $('practise').hidden=!!session||!queue.length
 const rules='Pass three times in a row at each speed. Aim for at least 90% accuracy and no more than 150 ms average error across the section and in each target bar.'
 if(session){
  // Advance only on Continue. The completed take keeps its original replay clock.
  const next={...session}
  const result=advance(next,report)
  const done=next.index===queue.length
  put('planStatus',done?'All sections complete! Return to your original selection.':
   result+' · Next up: bars '+barLabel(queue[next.index].bars)+' at '+next.tempos[next.step]+' bpm. '+rules)
  put('again',done?'Play original':'Continue')
  put('resultDone','End practice')
  $('again').onclick=()=>{
   stopReplay();$('result').close()
   if(done)exitCoach()
   else{session=next;loadDrill()}
   start()
  }
  return
 }
 const tempos=[...new Set([.6,.75,.9,1].map(x=>Math.max(30,Math.round(bpm*x))))]
 put('planStatus',queue.length?'Start with bars '+barLabel(queue[0].bars)+' (focus on '+barLabel(queue[0].targets)+') · '+tempos.join(' → ')+' bpm. '+rules:
  report.rows.some(r=>r.focus)?'Check extra presses in silent bars.':'Every played bar met the accuracy and timing targets.')
 $('practise').onclick=()=>{
  stopReplay();$('result').close()
  session={original:chosen,queue,index:0,step:0,streak:0,tempos}
  loadDrill();start()
 }
}

function finish(){
 const continuous=!!clock&&$('loop').checked
 if(continuous){
  elapsed+=Math.max(0,performance.now()-(runningSince??performance.now()))
  runningSince=performance.now()
  for(const event of held.values())event.end=passage.length
  held.clear()
 }else stop()
 finishAt=1
 if(!$('loop').checked&&sheet.classList.contains('expanded'))expandMusic(false)
 let loopGrade,loopRank
 if(mode!=='listen'){
  const waiting=mode==='wait'
  const base=waiting?gradeWait(take):gradeTake(take,tempoBpm())
  const g=assessing?performanceGrade(base,assess(take.notes,eventMap,tempoBpm(),passage.length)):base
  if(assessing)g.coaching=coach(take.notes,eventMap,expressionPlan,pedal,tempoBpm(),$('hand').value==='both'?$('melody').value:'')
  const report=waiting?null:analyse(take,tempoBpm(),passage,chosen)
  const context={
   mode:assessing?'performance':mode,hand:$('hand').value,bars:passage.label,
   kind:rounds?'exercise':session?'drill':chosen.length===a.measures.length?'whole':'part',
   goal:waiting?null:goal(book,active),bpm:waiting?null:tempoBpm(),loop:$('loop').checked,full:chosen.length===a.measures.length,durationMs:Math.round(elapsed)
  }
  const now=Date.now()
  const result={...context,...g,time:now,revision:book.revision||1}
  const feedbackText=record(book,result,active,elapsed)
  put('personalBest',feedbackText)
  $('personalBest').hidden=!feedbackText
  assignmentStatus()
  logTake(book,{...context,personalBest:result.personalBest,assignment:result.assignment,recommendation:active?.suggested?active.id:undefined,passed:result.passed},g,report,now)
  award(books,book,book.takes[0],usedGuide)
  const msg=waiting?g.name+' · '+g.total+' notes · '+g.wrong+' wrong':
   g.name+' · '+g.accuracy+'% · '+g.hits+'/'+g.total+' notes · '+g.missed+' missed · '+g.wrong+' wrong · '+g.extra+' extra'+(g.mean===null?'':' · '+g.mean+' ms avg')+(g.expression?.percent!=null?' · Expression '+g.expression.percent+'%':'')
  if($('loop').checked){
   const badge='★'.repeat(g.stars)+' '+g.name
   loopRank=g.name
   loopGrade=waiting?badge+' · '+g.wrong+' wrong':badge+' · '+g.accuracy+'%'+(g.mean===null?'':' · '+g.mean+' ms')+(g.expression?.percent!=null?' · Expression '+g.expression.percent+'%':'')
  }else if(!rounds)showGrade(g,report)
  put('stats',msg);put('prompt','Take complete')
  const tempo=waiting?'':' · '+tempoBpm()+' bpm'
  book.history.unshift($('mode').selectedOptions[0].text+' · bars '+passage.label+tempo+' · '+msg)
  book.history.length=Math.min(book.history.length,20);persist(book)
  if(rounds)return nextRound(g)
 }else put('prompt','Playback complete')
 if($('loop').checked){
  if(continuous){
   guided.delete(cycle)
   cycle++
   reset(true);started=true;preloadAt=0
  }else{reset();start(true)}
  if(mode==='wait'){
   put('lastGem',loopGrade)
   $('lastGem').hidden=false
  }else if(loopGrade){put('guideHint',loopGrade);rankIcon($('guideHint'),$('mode').value,loopRank)}
 }
}
function alignCycle(round){
 if(round<=cycle)return
 // A suspended tab must not generate a history of unplayed takes.
 if(round>cycle+1){guided.delete(cycle);cycle=round-1}
 usedGuide=guided.has(cycle)
 finish()
}
function tick(){
 if(!playing||!clock)return
 const {beat,round}=clock.read()
 alignCycle(round)
 if(round<cycle){raf=requestAnimationFrame(tick);return}
 if(beat<0){
  if(counting)put('prompt','Count-in '+Math.max(1,Math.floor(countBeats+beat/countUnit)+1)+' / '+Math.ceil(countBeats))
  raf=requestAnimationFrame(tick);return
 }
 if(counting){counting=false;started=true;feedback()}
 runningSince??=performance.now()
 position=Math.max(position,beat)
 usedGuide=guided.has(cycle)
 const end=passage.length
 if(position>=end){
  // Allow the final attack its full window without stretching loop tempo.
  const finalBeat=take.notes.at(-1).at
  if(mode==='along'&&!$('loop').checked&&position<finalBeat+playWindowMs*tempoBpm()/60000){
   raf=requestAnimationFrame(tick);return
  }
  finish();return
 }
 seek()
 const samples=localSamples()
 if(samples&&position>=preloadAt){
  preloadAt=position+3
  audio.grand.warm(audio.ctx,samples.filter(n=>n.at>=position&&n.at<position+12),audio.settings.layers)
 }
 for(const n of take.notes){
  if(n.at>position)break
  if(!n.sounded){
   n.sounded=true
   for(const id of n.ids)layout.noteElements.get(id)?.classList.add('playing')
  }
  const releaseAt=mode==='listen'?(n.off??n.at+n.len):n.at+n.len
  if(!n.ended&&position>=releaseAt){
   n.ended=true
   for(const id of n.ids)layout.noteElements.get(id)?.classList.remove('playing')
  }
 }
 if(mode==='along'){
  const upcoming=take.upcoming(position)
  if(upcoming!==take.next)highlight(upcoming)
 }
 raf=requestAnimationFrame(tick)
}
function inputBeat(timestamp,midiInput=true){
 if(!clock)return position
 const now=performance.now()
 const at=timestamp>0&&timestamp<=now+1&&now-timestamp<1000?timestamp:now
 const {round,beat}=clock.read(at,midiInput)
 alignCycle(round)
 return beat+(round-cycle)*passage.length
}
function press(midi,touch=false,velocity,timestamp){
 if(touch&&assessing&&playing)return
 if(view!=='studio')return
 const k=keys.get(midi)
 if(!k)return
 if(touch)previewKey(midi)
 k.classList.add('down')
 if(!playing||preparing||mode==='listen'||(mode==='along'&&!clock))return
 const beat=mode==='along'?inputBeat(timestamp,!touch):position
 if(mode==='along'&&beat < -playWindowMs*tempoBpm()/60000-1e-8)return
 if(mode==='along'){
  liftRecorded(midi,beat)
  const event={midi,at:beat,velocity:velocity??.72}
  recording.push(event);held.set(midi,event)
 }
 const match=take.press(midi,beat,mode==='wait'?null:playWindowMs*tempoBpm()/60000)
 if(assessing)capture.strike(midi,match,beat,velocity)
 if(!match)k.classList.add('wrong')
 else for(const id of match.ids)layout.noteElements.get(id)?.classList.add('hit')
 feedback()
 if(mode==='wait'&&!take.pending())finish()
}
function previewKey(key){
 if(!playing&&midi.sendNote(key,.55,.72*audio.settings.master/100))return
 audio.playNote(key,.55,.72,1,true)
}
function liftRecorded(key,beat){
 const event=held.get(key)
 if(event){event.end=beat;held.delete(key)}
}
function release(midi,timestamp){
 if(held.has(midi))liftRecorded(midi,inputBeat(timestamp,timestamp!=null))
 keys.get(midi)?.classList.remove('down','wrong')}
for(let i=21,w=0;i<=108;i++){
 const name=midiToPitch(i),black=name.includes('#')
 const k=el($('keyboard'),'button',/^C\d/.test(name)?name:'')
 k.title=name;k.setAttribute('aria-label',name);k.className=black?'black':'white'
 k.style.left=(w-(black?.32:0))*100/52+'%';k.style.width=(black?.64:1)*100/52+'%'
 if(!black)w++
 keys.set(i,k)
 k.onpointerdown=e=>{k.setPointerCapture(e.pointerId);press(i,true)}
 k.onlostpointercapture=()=>release(i)
 k.onclick=e=>{if(!e.detail){press(i,true);release(i)}}
}
let lastPort
const midi=new MidiEngine({onSustain:(down,t)=>{
 if(playing&&assessing&&clock&&!preparing){
  const beat=inputBeat(t)
  if(beat>=-playWindowMs*tempoBpm()/60000)pedal.record(beat,down)
 }
},onNoteOn:(n,v,t)=>{if(!audio.calibrate?.(t))press(n,false,v,t)},onNoteOff:(n,t)=>{
 if(assessing&&playing&&clock&&!preparing)capture.lift(n,inputBeat(t))
 release(n,t)
},onStatusChange:s=>{
 const pick=$('midiInput')
 pick.replaceChildren(...(s.ports||[]).map(p=>new Option(p.name||'Piano',p.id)))
 pick.hidden=pick.options.length<2
 pick.value=s.current?.id||''
 if(assessing&&(playing||started)&&lastPort!==pick.value){reset();notify('Piano input changed. Start a fresh take.')}
 lastPort=pick.value
 put('device',s.message);refreshSound()
}})
$('midiInput').onchange=()=>midi.selectInput($('midiInput').value)
const refreshSound=setupSound(audio,midi,()=>{if(playing)start()})
midi.onFailure=()=>{put('soundLabel','Local');notify('MIDI output unavailable. Playing on this device.')}
window.addEventListener('pagehide',stop)
try{if(localStorage.getItem('pa-notation')==='sheet')$('notation').value='sheet'}catch{}
$('notation').onchange=()=>{
 try{localStorage.setItem('pa-notation',$('notation').value)}catch{}
 draw();focusBar=-1;seek()
}
$('midi').onclick=()=>midi.connect()
document.addEventListener('keydown',e=>{
 if(e.code!=='Space'||view!=='studio'||document.querySelector('dialog[open]')||e.altKey||e.metaKey||e.ctrlKey||e.target.isContentEditable)return
 if(e.target.closest('input,select,textarea,a,button:not(#play)'))return
 e.preventDefault()
 if(!e.repeat)start()
})
$('play').onclick=()=>start();$('reset').onclick=reset
$('bpm').onchange=()=>{book.bpm=Math.min(220,Math.max(30,Math.round(+$('bpm').value)||80));$('bpm').value=book.bpm;persist(book)}
for(const id of ['mode','lo','hi','loop','hand','labels'])$(id).onchange=()=>{if(id==='lo'||id==='hi')readRange();reset();draw();focusBar=-1;seek();$('metro').disabled=mode==='wait'}
document.addEventListener('visibilitychange',()=>{if(document.hidden){stopReplay();stop()}})
let resizeFrame
window.onresize=()=>{
 cancelAnimationFrame(resizeFrame)
 resizeFrame=requestAnimationFrame(resizeMusic)
}
try{
 const request=indexedDB.open('piano-adventures-v1',1)
 request.onupgradeneeded=()=>request.result.createObjectStore('pieces',{keyPath:'id'})
 const wait=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})
 db=await wait(request)
 books=await wait(db.transaction('pieces').objectStore('pieces').getAll())
}catch{notify('Local storage unavailable. Export changes before leaving.')}
for(const item of books)if(initialise(item))persist(item)
if(!books.some(x=>x.id==='demo'))books.push(demo)
openBook(books.find(x=>x.id!=='demo')||books[0])
if(books.some(b=>plans(b).some(p=>!p.until||p.until>=perth())))switchTo('today')
setupOffline(notify)
if(midi.isSupported())void midi.connect()
