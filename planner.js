import {setupDashboard,showPicks,setupCoaching} from './dashboard.js'
import {rankIcon} from './rank-icon.js'
import {details} from './catalogue.js'
import {selection,parseBars,barLabel} from './bar-selection.js'
import {readScore} from './score.js'
import {weekPref,weekOrder,lessonWeek,validWeeks,perth,weekday,shift,plans,tempo,rule,scope,best,badge,summary,revise} from './routine.js'

const $=id=>document.getElementById(id)
const days=['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
const rep={rh:'repRh',lh:'repLh',both:'repBoth'}
const date=(day,options={day:'numeric',month:'short'})=>new Date(day+'T00:00Z').toLocaleDateString('en-AU',{...options,timeZone:'UTC'})
const add=(parent,tag,text,cls='')=>{
 const el=document.createElement(tag)
 el.className=cls
 el.textContent=text
 parent.append(el)
 return el
}
function button(parent,text,click,cls=''){
 const btn=add(parent,'button',text,cls)
 btn.onclick=click
 return btn
}
const title=b=>details(b).title
const lengthText=ms=>ms>0&&ms<1000?'<1 sec':ms<60000?Math.round(ms/1000)+' sec':Math.round(ms/6000)/10+' min'
const dayNames=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday']
export function passageFor(b,p){
 const score=readScore(b.xml)
 const bars=p.bars?parseBars(p.bars,score.measures.length):score.measures.map((_,i)=>i)
 if(!selection(score,bars).notes(p.hand).length)throw Error('No notes for that hand in this selection. Edit the assignment or choose other bars.')
 return bars
}
export function setupPlanner({list,save,launch,notify}){
 let offset=0,editing=null,day=perth()
 const form=$('taskForm'),dialog=$('editPlan'),manager=$('parentPlan')
 const boxes=days.map(name=>{
  const label=add($('taskDays'),'label','')
  const box=add(label,'input','')
  box.type='checkbox'
  add(label,'span',name)
  return box
 })
 function readWeeks(){
  try{
   const saved=JSON.parse(localStorage.getItem(weekPref))
   if(validWeeks(saved))return saved
  }catch{}
  return {start:6,moves:[]}
 }
 let config=readWeeks()
 function home(){
  $('dashboard').hidden=true
  $('todayHome').hidden=false
  offset=0;render()
 }
 const dashboard=setupDashboard({list,save,config:()=>config,back:home})
 $('openDashboard').onclick=()=>dashboard(offset)
 $('parentProgress').onclick=()=>{manager.close();dashboard(offset)}
 setupCoaching(render)
 const when=p=>p.days.length===7?'Daily':weekOrder(config.start).filter(i=>p.days.includes(i)).map(i=>days[i]).join(', ')
 const picker=$('weekStart')
 dayNames.forEach((label,i)=>picker.add(new Option(label,i)))
 const longDate=key=>date(key,{weekday:'short',day:'numeric',month:'short',year:'numeric'})
 function note(message,error=false){
  $('weekNote').textContent=message
  $('weekNote').classList.toggle('error',error)
 }
 function showSettings(){
  picker.value=String(config.start)
  const {first,last,base}=lessonWeek(perth(),0,config)
  $('weekExample').textContent='This week · '+longDate(first)+' – '+longDate(last)
  $('usualDate').value=base
  $('movedDate').value=''
  $('moveList').replaceChildren()
  for(const m of config.moves){
   const row=add($('moveList'),'div','')
   add(row,'span',longDate(m.from)+' → '+longDate(m.to))
   button(row,'Undo',()=>change({...config,moves:config.moves.filter(x=>x!==m)},'Usual lesson date restored.'))
  }
  for(const i of weekOrder(config.start))$('taskDays').append(boxes[i].parentElement)
 }
 function change(next,message){
  if(!validWeeks(next))return note('Choose a different date within six days of the usual lesson, between the neighbouring lessons.',true)
  try{
   const data=JSON.stringify(next)
   if(data.length>16384)throw Error()
   localStorage.setItem(weekPref,data)
  }catch{picker.value=String(config.start);return note('Could not save your week setting. Check browser storage.',true)}
  config=next;offset=0
  render();manage();note(message)
 }
 picker.onchange=()=>{
  const start=+picker.value
  if(config.moves.length&&!confirm('Changing the usual lesson day clears saved one-off moves and regroups previous weeks. Daily practice stays on the same dates. Continue?')){
   picker.value=String(config.start);return
  }
  change({start,moves:[]},'Saved. Weeks start on '+dayNames[start]+'.')
 }
 $('moveForm').onsubmit=e=>{
  e.preventDefault()
  const from=$('usualDate').value,to=$('movedDate').value
  if(weekday(from)!==config.start)return note('Choose a '+dayNames[config.start]+' as the usual lesson date.',true)
  const moves=[...config.moves.filter(m=>m.from!==from),{from,to}].sort((a,b)=>a.from.localeCompare(b.from))
  change({...config,moves},'Moved this lesson to '+longDate(to)+'.')
 }
 window.addEventListener('storage',e=>{
  if(e.key!==weekPref&&e.key!==null)return
  config=readWeeks();offset=0
  if(!$('planner').hidden)render()
  if(manager.open&&!dialog.open)manage()
 })
 function week(){
  const {first,last}=lessonWeek(day,offset,config)
  $('weekCaption').textContent=dayNames[config.start]+' start · Perth'+(weekday(first)!==config.start||last!==shift(first,6)?' · Rescheduled':'')
  $('weekTitle').textContent=date(first)+' – '+date(last)
  $('weekGrid').replaceChildren()
  $('thisWeek').hidden=!offset
  let ms=0,complete=0,total=0,attempts=0,fastest=0,missed=0
  const accuracy=[]
  for(let key=first;key<=last;key=shift(key,1)){
   const s=summary(list(),key)
   const row=add($('weekGrid'),'div','',key===day?'currentDay':'')
   add(row,'b',days[weekday(key)]+' '+Number(key.slice(-2)))
   add(row,'span',s.total?s.complete+'/'+s.rows.length+(s.rows.length===1?' task':' tasks'):s.attempts?'Free play':'—')
   add(row,'span',s.attempts?lengthText(s.ms):'')
   const avg=s.samples?Math.round(s.accuracy/s.samples):null
   if(avg!==null)accuracy.push(avg)
   const gaps=s.rows.filter(r=>r.count<r.p.reps)
   if(s.attempts)add(row,'small',[avg===null?'':avg+'% accuracy',s.fastest?s.fastest+' BPM':'',s.attempts+' takes'].filter(Boolean).join(' · '))
   if(key<day&&gaps.length){
    missed+=gaps.length
    add(row,'small','Missed · '+gaps.map(({b,p})=>title(b)+' ('+p.hand.toUpperCase()+')').join(', '),'missed')
   }
   total+=s.rows.length;complete+=s.complete;ms+=s.ms;attempts+=s.attempts;fastest=Math.max(fastest,s.fastest)
  }
  const stats=$('weekStats');stats.replaceChildren()
  add(stats,'b',complete+' of '+total+(total===1?' assignment complete':' assignments complete'))
  add(stats,'p',lengthText(ms)+' · '+attempts+' takes · '+missed+(missed===1?' missed assignment':' missed assignments'))
  if(accuracy.length)add(stats,'p','Timed accuracy '+accuracy[0]+'%'+(accuracy.length>1?' → '+accuracy.at(-1)+'%':'')+(fastest?' · Peak '+fastest+' BPM':''))
  add(stats,'p','Time covers completed takes, excluding pauses and count-ins. Accuracy compares the first and last timed practice days.')
 }
 function render(){
  day=perth()
  $('planDate').textContent=date(day,{weekday:'long',month:'long',day:'numeric'})+' · PERTH'
  const s=summary(list(),day)
  const header=$('planSummary'),cards=$('dailyCards')
  header.replaceChildren();cards.replaceChildren()
  add(header,'small','DAILY PROGRESS')
  add(header,'h2',s.total?s.count+' / '+s.total+' repetitions':'No assignments today')
  if(s.total){
   const meter=add(header,'progress','')
   meter.max=s.total;meter.value=s.count;meter.setAttribute('aria-label','Daily repetitions')
  }
  add(header,'div',s.complete+' of '+s.rows.length+(s.rows.length===1?' assignment complete · ':' assignments complete · ')+lengthText(s.ms)+' played')
  if(!s.total){
   const box=add(cards,'article','','card')
   add(box,'h3','Choose a piece to practise')
   add(box,'p','Set a routine in Parent Corner or play freely in Studio. Your best rank is tracked separately for each mode, hand and selection.')
   button(box,'Add an assignment',()=>edit())
  }
  for(const {b,p,count} of s.rows){
   const complete=count>=p.reps
   const card=add(cards,'article','','card'+(complete?' complete':''))
   const row=add(card,'div','','row')
   add(row,'b',Math.min(count,p.reps)+' / '+p.reps+(complete?' · Complete':p.reps===1?' rep':' reps'))
   const personal=best(b,p)
   rankIcon(add(row,'span','Best · '+badge(personal),'rankMark'),p.mode,personal?.name)
   add(card,'h3',title(b))
   add(card,'div',scope(p))
   add(card,'p',[rule(p),tempo(p)?tempo(p)+' BPM · target '+p.target:'', 'Top rank · '+(p.mode==='wait'?'Diamond':'Master')].filter(Boolean).join(' · '))
   if(p.notes)add(card,'p',p.notes,'teacher')
   const actions=add(card,'div','','row')
   button(actions,complete?'Play again':count?'Continue':'Start',()=>{
    if(day!==perth()){render();return}
    try{launch(b,p,passageFor(b,p))}catch(e){notify(e.message)}
   },complete?'':'primary')
   button(actions,'Edit',()=>edit(b,p))
  }
  showPicks(list(),config,(b,p)=>{
   if(day!==perth()){render();return}
   try{launch(b,p,passageFor(b,p))}catch(e){notify(e.message)}
  })
  week()
 }
 function manage(){
  note('');showSettings()
  const root=$('planList');root.replaceChildren()
  for(const b of list())for(const p of plans(b)){
   if(p.until&&p.until<perth())continue
   const row=add(root,'article','')
   add(row,'h3',title(b))
   add(row,'div',scope(p)+' · '+p.reps+(p.reps===1?' rep':' reps'))
   add(row,'p',when(p)+' · '+p.from+(p.until?' to '+p.until:'')+' · '+rule(p))
   const actions=add(row,'div','','row')
   button(actions,'Edit',()=>edit(b,p))
   button(actions,'Remove',async()=>{
    if(!confirm('Remove this assignment from today onwards? Previous days and practice history will stay.'))return
    try{await save(b,revise(b,p,[],perth()));manage();render()}catch(e){notify(e.message)}
   })
  }
  if(!root.children.length)add(root,'p','No current or upcoming assignments.')
  if(!manager.open)manager.showModal()
 }
 function modeChanged(){
  const wait=$('taskMode').value==='wait'
  $('taskTempo').hidden=$('tempoHelp').hidden=wait
  $('taskStart').disabled=$('taskTarget').disabled=wait
  $('limitTitle').textContent=wait?'Maximum wrong notes':'Minimum accuracy (%)'
  $('taskLimit').min=wait?0:1
  $('taskLimit').max=wait?999:100
  $('taskLimit').value=wait?2:95
  $('taskLimit').disabled=!$('taskCheck').checked
 }
 function defaults(){
  const b=list().find(b=>b.id===$('taskPiece').value)
  const info=details(b)
  const bpm=x=>Math.max(30,Math.min(220,parseInt(x)||b.bpm||80))
  $('taskStart').value=bpm(info.startTempo)
  $('taskTarget').value=Math.max(+$('taskStart').value,bpm(info.targetTempo||$('taskStart').value))
  const reps=Math.max(1,Math.min(50,parseInt(info.dailyRepetitions)||3))
  for(const [k,id] of Object.entries(rep))$(id).value=k==='both'?reps:0
  $('taskNotes').value=info.practiceNotes||''
  $('taskMode').value=info.startTempo?'along':'wait'
  modeChanged()
 }
 function edit(b,p){
  for(const i of weekOrder(config.start))$('taskDays').append(boxes[i].parentElement)
  editing=p||null
  form.reset()
  $('taskError').textContent=''
  $('taskTitle').textContent=p?'Edit assignment':'New assignment'
  $('taskPiece').replaceChildren(...list().map(item=>new Option(title(item),item.id)))
  if(b)$('taskPiece').value=b.id
  $('taskPiece').disabled=!!p
  defaults()
  for(const [k,id] of Object.entries(rep)){
   $(id).disabled=!!p&&k!==p.hand
   if(p)$(id).value=p.hand===k?p.reps:0
  }
  boxes.forEach((box,i)=>box.checked=!p||p.days.includes(i))
  const today=perth()
  $('taskFrom').min=today
  $('taskFrom').value=p?.from>today?p.from:today
  $('taskUntil').value=p?.until||''
  if(p){
   $('taskMode').value=p.mode
   $('taskCheck').checked=p.check
   modeChanged()
   $('taskLimit').value=p.limit
   $('taskStart').value=p.start
   $('taskTarget').value=p.target
   $('taskBars').value=p.bars
   $('taskNotes').value=p.notes
  }
  dialog.showModal();dialog.scrollTop=0
 }
 form.onsubmit=async e=>{
  e.preventDefault()
  const val=id=>$(id).value
  const b=list().find(x=>x.id===val('taskPiece'))
  try{
   const from=val('taskFrom'),until=val('taskUntil')
   const days=boxes.flatMap((box,i)=>box.checked?[i]:[])
   if(!days.length||from<perth()||until&&!days.some(i=>shift(from,(i-weekday(from)+7)%7)<=until))throw Error('Choose a date range containing at least one selected practice day.')
   const size=readScore(b.xml).measures.length
   const bars=parseBars(val('taskBars'),size)
   const mode=val('taskMode'),start=+val('taskStart'),target=+val('taskTarget')
   if(mode!=='wait'&&start>target)throw Error('Target BPM must be at least the starting BPM.')
   const changes=[]
   for(const [hand,id] of Object.entries(rep)){
    const reps=+val(id)
    if(!reps||$(id).disabled)continue
    const p={from,until,days,mode,hand,reps,start,target,bars:bars.length===size?'':barLabel(bars),
     check:$('taskCheck').checked,limit:+val('taskLimit'),notes:val('taskNotes').trim()}
    passageFor(b,p)
    changes.push(p)
   }
   if(!changes.length)throw Error('Set at least one repetition.')
   $('savePlan').disabled=true
   await save(b,revise(b,editing,changes,perth()))
   dialog.close();render()
   if(manager.open)manage()
  }catch(e){$('taskError').textContent=e.message}
  finally{$('savePlan').disabled=false}
 }
 function assignWeek(n){
  const today=perth()
  const {first,last}=lessonWeek(today,n,config)
  $('taskFrom').value=n?first:today
  $('taskUntil').value=last
 }
 $('useCurrentWeek').onclick=()=>assignWeek(0)
 $('useNextWeek').onclick=()=>assignWeek(1)
 $('taskPiece').onchange=defaults
 $('taskMode').onchange=modeChanged
 $('taskCheck').onchange=()=>$('taskLimit').disabled=!$('taskCheck').checked
 $('managePlan').onclick=manage
 $('closeParent').onclick=()=>manager.close()
 $('addPlan').onclick=$('newPlan').onclick=()=>edit()
 $('cancelPlan').onclick=()=>dialog.close()
 $('weekBack').onclick=()=>{offset--;week()}
 $('weekNext').onclick=()=>{offset++;week()}
 $('thisWeek').onclick=()=>{offset=0;week()}
 const rollover=()=>{
  if(day!==perth()&&!$('planner').hidden){home()}
 }
 document.addEventListener('visibilitychange',rollover)
 setInterval(rollover,1000)
 return home
}
