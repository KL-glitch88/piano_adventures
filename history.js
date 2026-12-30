import {capture} from './insights.js'
import {perth} from './routine.js'
import {rankIcon} from './rank-icon.js'
const modes={wait:'Wait for notes',along:'Play along',performance:'Performance'}
const hands={both:'Both hands',rh:'Right hand',lh:'Left hand'}
const kinds={whole:'Full piece',part:'Selected bars',drill:'Smart Practice',exercise:'Exercises'}
const dateTime=new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'})
const day=new Intl.DateTimeFormat('en-AU',{dateStyle:'short'})
const limit=500

// Keep only aggregate results, never recorded keystrokes or score data.
export function logTake(piece,settings,grade,report,now=Date.now()){
 const {name,stars,total,wrong,accuracy,mean,extra,missed}=grade
 const tips=grade.coaching?.rows
 const item={...settings,day:perth(now),detail:capture(report,grade),coaching:tips?.length?tips.filter(r=>r.ok).length+'/'+tips.length:null,time:now,revision:piece.revision||1,name,stars,total,wrong,
  accuracy,mean,extra,missed,expression:grade.expression?.percent??null,
  focus:report?report.rows.filter(r=>r.focus).map(r=>r.i+1):null}
 piece.earlier??=piece.history.slice()
 piece.takes??=[]
 piece.takes.unshift(item)
 if(piece.takes.length>limit){
  const routine=piece.routine??={}
  const archive=routine.archive??=[]
  for(const old of piece.takes.splice(limit)){
   const {detail,focus,...summary}=old
   archive.unshift(summary)
  }
 }
}
export function groupTakes(takes){
 const groups=new Map()
 for(const t of takes){
  const key=JSON.stringify([t.revision,t.mode,t.hand,t.kind,t.bars])
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(t)
 }
 return [...groups.values()]
}
const $=id=>document.getElementById(id)
function add(node,tag,txt,cls){
 const e=document.createElement(tag)
 if(cls)e.className=cls
 e.textContent=txt
 node.append(e)
 return e
}
const label=t=>kinds[t.kind]+(t.kind==='whole'?'':' '+t.bars)+' · '+modes[t.mode]+' · '+hands[t.hand]
const value=(n,suffix='')=>n==null?'—':n+suffix
function metrics(t){
 if(t.mode==='wait')return [['Wrong keys',t.wrong],['Notes',t.total],['Stars',t.stars+'/5']]
 const rows=[['Accuracy',value(t.accuracy,'%')],['Timing error',value(t.mean,' ms')],['Tempo',value(t.bpm,' bpm')],['Problem bars',t.focus.length]]
 if(t.mode==='performance')rows.push(['Expression',value(t.expression,'%')])
 return rows
}
function compare(list){
 const panel=$('trendPanel'),latest=list[0],first=list.at(-1),wait=latest.mode==='wait'
 panel.replaceChildren()
 const days=new Set(list.map(t=>day.format(t.time))).size
 const success=list.filter(t=>wait?t.wrong===0:t.stars>=4).length
 add(panel,'p',success+' of '+list.length+(wait?' mistake-free':' with 4 or 5 stars')+' · '+days+(days===1?' practice day':' practice days'))
 const table=add(panel,'table','')
 const head=table.insertRow()
 for(const name of ['Measure','First','Latest'])add(head,'th',name)
 const before=metrics(first)
 metrics(latest).forEach(([title,result],i)=>{
  const row=table.insertRow()
  for(const cell of [title,before[i][1],result])add(row,'td',cell)
 })
 const recent=list.slice(0,12).reverse()
 if(recent.length>1){
  add(panel,'h3',(wait?'Wrong keys':'Note accuracy')+' · last '+recent.length+' attempts')
  const chart=add(panel,'div','','attemptChart')
  const max=wait?Math.max(1,...recent.map(t=>t.wrong)):100
  const detail=add(panel,'small','')
  detail.setAttribute('aria-live','polite')
  for(const t of recent){
   const n=wait?t.wrong:t.accuracy,txt=wait?n+' wrong':n+'% at '+t.bpm+' bpm'
   const col=add(chart,'button','')
   col.title=dateTime.format(t.time)+' · '+txt
   col.setAttribute('aria-label',col.title)
   col.onclick=()=>{
    for(const b of chart.children)b.setAttribute('aria-pressed',String(b===col))
    detail.textContent=col.title
   }
   add(col,'i','').style.height=Math.max(2,n/max*68)+'px'
  }
  chart.lastElementChild.click()
  add(panel,'small','Oldest to newest · '+(wait?'Lower is better':'Scale 0–100%'))
 }
 if(!wait){
  const counts=new Map()
  for(const t of recent)for(const bar of t.focus)counts.set(bar,(counts.get(bar)||0)+1)
  const top=[...counts].sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,5)
  add(panel,'h3','Bars to revisit · last '+recent.length+(recent.length===1?' attempt':' attempts'))
  if(top.length){
   const tags=add(panel,'div','','focusCounts')
   for(const [bar,n] of top)add(tags,'span','Bar '+bar+' · '+n+'/'+recent.length)
   add(panel,'small','Attempts below 90% accuracy or above 150 ms average error. Extra keys in rests also count.')
  }else add(panel,'small','All bars met the accuracy and timing targets in these attempts.')
 }
 if(first===latest)add(panel,'p','Play this selection again to see your progress.')
 const log=add(panel,'section','','takeList')
 add(log,'h3','Attempt log')
 let index=0
 const more=add(panel,'button','Show older attempts')
 function page(){
  for(const t of list.slice(index,index+10)){
   const row=add(log,'article','')
   add(row,'small',dateTime.format(t.time)+(t.loop?' · Loop':''))
   rankIcon(add(row,'b',t.name+' · '+t.stars+'/5'),t.mode,t.name)
   add(row,'div',metrics(t).map(([k,v])=>k+' '+v).join(' · '))
   if(t.coaching)add(row,'div','Expression tips · '+t.coaching+' matched')
   if(!wait)add(row,'small',t.missed+' missed · '+t.wrong+' wrong · '+t.extra+' extra'+(t.focus.length?' · Revisit bars '+t.focus.join(', '):''))
  }
  index+=10;more.hidden=index>=list.length
 }
 more.onclick=page;page()
}
export function openHistory(piece,saved){
 const dialog=$('historyDialog'),takes=piece.takes||[],old=piece.earlier||piece.history
 const groups=groupTakes(takes),pick=$('historyGroup')
 $('historyTitle').textContent=piece.title
 $('historyNote').textContent=saved?'Saved in this browser · Latest '+limit+' attempts per piece · Times shown in local time.':'Storage unavailable. New results may disappear when you leave.'
 $('historyOverview').replaceChildren()
 for(const [key,title] of Object.entries(kinds)){
  const n=takes.filter(t=>t.kind===key).length
  const box=add($('historyOverview'),'div','')
  add(box,'strong',n);add(box,'span',title)
 }
 pick.replaceChildren()
 groups.forEach((group,i)=>{
  const t=group[0]
  const revision=t.revision!==(piece.revision||1)?' · Earlier score v'+t.revision:''
  pick.add(new Option(label(t)+revision+' ('+group.length+')',i))
 })
 pick.parentElement.hidden=!groups.length
 pick.onchange=()=>compare(groups[pick.selectedIndex])
 if(groups.length)pick.onchange()
 else $('trendPanel').textContent='Finish a practice attempt to start tracking your progress. Listen mode is excluded.'
 const archive=$('earlierTakes')
 archive.hidden=!old.length;archive.open=false
 archive.replaceChildren()
 add(archive,'summary','Earlier results ('+old.length+')')
 add(archive,'p','These summaries were saved without dates or hand details and are excluded from comparisons.')
 for(const line of old)add(archive,'p',line)
 $('closeHistory').onclick=()=>dialog.close()
 dialog.showModal();dialog.scrollTop=0
}
