import {perth,shift,lessonWeek,plans,due,done,modes} from './routine.js'
import {details} from './catalogue.js'
import {midiToPitch} from './music-utils.js'
import {barLabel} from './bar-selection.js'

export const settingsKey='pa-coach-1'
export const defaults={pass:90,raise:98,slow:80,step:5,timing:100,review:7}
export const limits={pass:[50,100],raise:[50,100],slow:[30,99],step:[1,20],timing:[40,250],review:[1,60]}
export function validSettings(s){
 return Object.entries(limits).every(([key,[min,max]])=>Number.isInteger(s?.[key])&&s[key]>=min&&s[key]<=max)&&s.slow<s.pass&&s.pass<=s.raise
}
export function preferences(){
 try{const s=JSON.parse(localStorage.getItem(settingsKey));if(validSettings(s))return s}catch{}
 return defaults
}
const sum=(a,f)=>a.reduce((n,v)=>n+f(v),0)
export const avg=values=>{
 const a=values.filter(Number.isFinite)
 return a.length?sum(a,n=>n)/a.length:null
}
const whole=t=>t.kind==='whole'||t.full&&t.kind!=='drill'
const current=(b,t)=>t.revision===(b.revision||1)
const clamp=n=>Math.max(30,Math.min(220,Math.round(n)))
export function target(b){
 const n=Number.parseInt(details(b).targetTempo,10)
 return Number.isFinite(n)&&n>=30&&n<=220?n:null
}
// Only summaries of expected notes and checks. No recorded key events or velocities.
export function capture(report,grade){
 if(!report?.rows?.[0]?.notes)return
 const skills=new Map()
 function add(name,pass,total){
  const row=skills.get(name)||[0,0]
  row[0]+=pass;row[1]+=total;skills.set(name,row)
 }
 const issues=[]
 for(const g of grade.expression?.groups||[])add(g.skill,g.passed,g.total)
 for(const m of grade.expression?.misses||[])issues.push([m.bar,m.skill,m.hand])
 for(const c of grade.coaching?.rows||[]){
  const skill=c.skill.startsWith('Dynamics ')?'Dynamic changes':c.skill
  add(skill,Number(c.ok),1)
  if(!c.ok)issues.push([c.bar,skill,c.part])
 }
 const bars=[]
 for(const row of report.rows){
  const onsets=new Map()
  const tally={rh:[0,0,0,0,0],lh:[0,0,0,0,0]}
  const misses=[]
  for(const n of row.notes){
   const a=tally[n.hand];a[1]++
   if(n.hit){
    a[0]++;a[2]+=Math.round(Math.abs(n.ms))
    if(n.ms < -75)a[3]++
    if(n.ms > 75)a[4]++
   }else misses.push([n.hand,n.midi])
   if(!onsets.has(n.at))onsets.set(n.at,[])
   onsets.get(n.at).push(n)
  }
  for(const notes of onsets.values()){
   if(new Set(notes.map(n=>n.hand)).size<2)continue
   const times=notes.map(n=>n.ms)
   add('Hands together',Number(notes.every(n=>n.hit)&&Math.max(...times)-Math.min(...times)<=100),1)
  }
  const first=onsets.values().next().value
  const entry=!!first?.some(n=>!n.hit||Math.abs(n.ms)>150)
  // bar, accuracy, timing, RH and LH counts, missed pitches, weak entry, extras
  bars.push([row.i+1,row.accuracy,row.mean,tally.rh,tally.lh,misses,entry,row.extras.length])
 }
 return {bars,skills:[...skills].map(([k,[p,n]])=>[k,p,n]),issues}
}
export function rangeFor(day,period,config,offset=0){
 if(period==='week'){
  const w=lessonWeek(day,offset,config),prev=lessonWeek(day,offset-1,config)
  return {first:w.first,last:w.last>day?day:w.last,prior:prev.first,end:prev.last}
 }
 if(period==='all')return {first:'',last:day}
 const first=shift(day,1-Number(period))
 return {first,last:day,prior:shift(first,-Number(period)),end:shift(first,-1)}
}
export function timeline(b){
 return [...(b.takes||[]),...(b.routine?.archive||[])].map(t=>({...t,day:t.day||perth(t.time)}))
}
export function totals(books,byBook,first,last){
 const takes=[],master=new Set(),dates=new Set()
 let ms=0,completed=0,assigned=0,unknown=0,missing=0
 for(const b of books){
  const known=new Map()
  for(const t of byBook.get(b)){
   if(t.day<first||t.day>last)continue
   takes.push(t)
   if(t.bpm&&whole(t)&&t.hand==='both'&&t.name==='Master')master.add(b.id)
   if(Number.isFinite(t.durationMs)){
    ms+=t.durationMs
    const row=known.get(t.day)||{ms:0,count:0};row.ms+=t.durationMs;row.count++;known.set(t.day,row)
   }
   else unknown++
   dates.add(t.day)
  }
  for(const [day,data] of Object.entries(b.routine?.days||{})){
   if(day>=first&&day<=last){
    const row=known.get(day)||{ms:0,count:0}
    ms+=Math.max(0,data.ms-row.ms)
    missing+=Math.max(0,data.attempts-row.count)
   }
  }
  for(const p of plans(b)){
   const end=p.until&&p.until<last?p.until:last
   for(let d=p.from>first?p.from:first;d&&d<=end;d=shift(d,1)){
    if(!due(p,d))continue
    assigned++
    if(done(b,p,d)>=p.reps)completed++
   }
  }
 }
 const timed=takes.filter(t=>t.bpm)
 return {takes,ms,unknown,missing,completed,assigned,count:takes.length+missing,
  rate:assigned?completed*100/assigned:null,accuracy:avg(timed.map(t=>t.accuracy)),timing:avg(timed.map(t=>t.mean)),
  masters:master.size,days:dates.size}
}
export function strengths(takes){
 const stats=new Map(),hands={rh:[0,0,0,0,0],lh:[0,0,0,0,0]}
 function add(k,a,b){
  const s=stats.get(k)||[0,0]
  s[0]+=a;s[1]+=b;stats.set(k,s)
 }
 for(const t of takes){
  if(!t.detail)continue
  for(const [name,pass,count] of t.detail.skills)add(name,pass,count)
  for(const bar of t.detail.bars){
   for(const [i,h] of ['rh','lh'].entries()){
    const row=bar[i+3]
    row.forEach((v,j)=>hands[h][j]+=v)
    add('Expected notes hit',row[0],row[1])
    add('Hits within 75 ms',row[0]-row[3]-row[4],row[0])
   }
  }
 }
 return {stats,hands}
}
export function barStats(takes,settings=defaults){
 const map=new Map()
 for(const t of takes){
  const seen=new Set()
  const issuesByBar=new Map()
  for(const issue of t.detail?.issues||[]){
   if(!issuesByBar.has(issue[0]))issuesByBar.set(issue[0],[])
   issuesByBar.get(issue[0]).push(issue)
  }
  for(const row of t.detail?.bars||[]){
   const [bar,accuracy,mean,rh,lh,misses,entry,extra]=row
   if(!rh[1]&&!lh[1]&&!extra)continue
   if(!map.has(bar))map.set(bar,{bar,rows:[],weak:0,entries:0,issues:new Map(),rh:0,lh:0,early:0,late:0})
   const s=map.get(bar)
   s.rows.push({accuracy,mean,bpm:t.bpm})
   const symptoms=new Set()
   if(entry&&seen.has(bar-1)){s.entries++;symptoms.add('Difficult transition')}
   seen.add(bar)
   for(const [h,pitch] of misses)symptoms.add(h.toUpperCase()+' '+midiToPitch(pitch)+' missed or wrong')
   if(extra)symptoms.add('Extra notes')
   for(const [h,data] of [['rh',rh],['lh',lh]]){
    const [hit,total,ms,early,late]=data
    if(!total)continue
    if(hit/total*100<settings.pass||ms>150*hit)s[h]++
    s.early+=early;s.late+=late
    if(early>late&&early>=hit/2)symptoms.add(h.toUpperCase()+' early')
    if(late>early&&late>=hit/2)symptoms.add(h.toUpperCase()+' late')
   }
   const issues=issuesByBar.get(bar)||[]
   for(const [,name] of issues)symptoms.add(name)
   for(const name of symptoms)s.issues.set(name,(s.issues.get(name)||0)+1)
   if(issues.length||accuracy<settings.pass||mean>150||entry||extra||misses.length)s.weak++
  }
 }
 return [...map.values()].map(s=>{
  const rows=s.rows
  const fast=Math.max(...rows.map(r=>r.bpm)),slow=Math.min(...rows.map(r=>r.bpm))
  const gap=fast-slow>=5?avg(rows.filter(r=>r.bpm===slow).map(r=>r.accuracy))-avg(rows.filter(r=>r.bpm===fast).map(r=>r.accuracy)):0
  const symptom=[...s.issues].filter(([,n])=>n>=2).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([name,n])=>name+' on '+n+' takes').join(' · ')
  return {...s,accuracy:avg(rows.map(r=>r.accuracy)),mean:avg(rows.map(r=>r.mean)),
   note:[symptom,gap>=10?Math.round(gap)+' points lower at '+fast+' vs '+slow+' BPM':''].filter(Boolean).join(' · ')}
 }).sort((a,b)=>b.weak-a.weak||a.accuracy-b.accuracy||a.bar-b.bar)
}
export function pace(list,settings=defaults,ceiling=null){
 const t=list[0],recent=list.slice(0,3)
 if(t.accuracy<settings.slow)return clamp(t.bpm*.9)
 if(t.accuracy<settings.pass)return clamp(t.bpm-settings.step)
 if(recent.length===3&&recent.every(x=>x.bpm===t.bpm&&x.accuracy>=settings.raise&&x.mean!=null&&x.mean<=settings.timing))
  return clamp(Math.min(Math.max(t.bpm,ceiling||220),t.bpm+settings.step))
 return t.bpm
}
export const groupKey=t=>[t.revision,t.mode,t.hand,whole(t)?'full':t.bars].join('|')
export function suggestions(books,day,settings=defaults,weekFirst=day){
 const result=[]
 for(const b of books){
  if(details(b).status==='Archived')continue
  const list=(b.takes||[]).filter(t=>current(b,t)&&t.kind!=='drill'&&t.stars>0)
  if(!list.length)continue
  const timed=list.filter(t=>t.bpm)
  const full=list.filter(t=>whole(t)&&t.hand==='both')
  const last=full[0]
  const delay=last&&[0,1,1,2,4,settings.review][last.stars]
  const interval=last?.stars===5&&full.filter(t=>t.mode===last.mode).slice(0,3).filter(t=>t.stars===5).length===3?Math.min(60,delay*2):delay
  const base=timed.find(t=>whole(t)&&t.hand==='both'&&perth(t.time)>=weekFirst)||timed[0]
  let recommendation
  if(base){
   const similar=timed.filter(t=>groupKey(t)===groupKey(base)).slice(0,5)
   const weak=barStats(similar,settings).find(s=>s.rows.length>=3&&s.weak>=Math.ceil(s.rows.length*.6)&&base.detail?.bars.some(r=>r[0]===s.bar))
   const flagged=similar.length>=3&&base.focus?.find(n=>similar.filter(t=>t.focus?.includes(n)).length>=Math.ceil(similar.length*.6))
   const next=pace(similar,settings,target(b))
   if(weak&&perth(base.time)>=weekFirst){
    const hand=base.hand!=='both'?base.hand:weak.rh>weak.lh?'rh':weak.lh>weak.rh?'lh':'both'
    const available=base.detail.bars.map(r=>r[0])
    const pick=available.filter(n=>Math.abs(n-weak.bar)<=1)
    const bars=barLabel(pick.map(n=>n-1))
    const why='Bar '+weak.bar+' needed work on '+weak.weak+' of '+weak.rows.length+' takes. '+(weak.note||'Check the rhythm at the start of the bar.')
    recommendation={type:'Focus',mode:base.mode,hand,bars,bpm:clamp(Math.min(next,base.bpm*.9)),why,priority:0}
   }else if(flagged&&!base.detail&&perth(base.time)>=weekFirst){
    recommendation={type:'Focus',mode:base.mode,hand:base.hand,bars:String(flagged),bpm:clamp(base.bpm*.9),priority:0,
     why:'Bar '+flagged+' was flagged in '+similar.filter(t=>t.focus?.includes(flagged)).length+' of '+similar.length+' recent takes.'}
   }else if(perth(base.time)>=weekFirst&&similar.length>=3){
    const why=next>base.bpm?'Three accurate takes at '+base.bpm+' BPM. Try a small increase.':
     next<base.bpm?'Last accuracy was '+base.accuracy+'% at '+base.bpm+' BPM. Slow down for control.':
     'Hold this tempo. Last take '+base.accuracy+'%'+(base.mean!=null?' · '+base.mean+' ms average error':'')+'.'
    recommendation={type:'Tempo',mode:base.mode,hand:base.hand,bars:whole(base)?'':base.bars,bpm:next,why,priority:2}
   }
  }
  if(last&&shift(perth(last.time),interval)<=day&&(!recommendation||recommendation.priority>1)){
   recommendation={type:'Revisit',mode:last.mode,hand:'both',bars:'',bpm:last.bpm,priority:1,
    why:last.name+' in '+modes[last.mode]+' on '+perth(last.time)+'. Due after '+interval+' day'+(interval===1?'':'s')+'.'}
  }
  if(!recommendation)continue
  const r=recommendation
  const ceiling=target(b)
  if(ceiling&&r.bpm>ceiling){
   r.bpm=ceiling
   r.why=r.type==='Tempo'?'Practise at the piece target of '+ceiling+' BPM.':r.why
  }
  const key=[r.type,r.bars,r.hand,r.mode].join('/')
  const reps=r.type==='Revisit'?1:3
  const passed=list.filter(t=>t.recommendation===key&&t.day===day&&t.passed).length
  if(passed>=reps)continue
  result.push({b,...r,key,reps,passed,limit:r.mode==='wait'?2:settings.pass})
 }
 return result.sort((a,b)=>a.priority-b.priority)
}
