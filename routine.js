// Calendar dates are Perth civil days. UTC arithmetic here is on date labels only.
const clock=new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Perth',year:'numeric',month:'2-digit',day:'2-digit'})
export function perth(time=Date.now()){
 const parts=Object.fromEntries(clock.formatToParts(time).map(x=>[x.type,x.value]))
 return [parts.year,parts.month,parts.day].join('-')
}
export const shift=(day,n)=>new Date(Date.parse(day+'T00:00:00Z')+n*86400000).toISOString().slice(0,10)
export const weekday=day=>(new Date(day+'T00:00:00Z').getUTCDay()+6)%7
export const due=(p,day)=>p.from<=day&&(!p.until||p.until>=day)&&p.days.includes(weekday(day))
export const plans=b=>Array.isArray(b.routine?.plans)?b.routine.plans:[]
export const modes={wait:'Wait for notes',along:'Play along',performance:'Performance'}
export const handNames={rh:'Right hand',lh:'Left hand',both:'Both hands'}
export const rule=p=>!p.check?(p.mode==='wait'?'Complete the take':'Finish with at least one hit'):p.mode==='wait'?(p.limit?'Up to '+p.limit+' wrong notes':'No wrong notes'):p.limit+'% accuracy or higher'
export const scope=p=>[modes[p.mode],handNames[p.hand],p.bars?(/^\d+$/.test(p.bars)?'Bar ':'Bars ')+p.bars:'Full piece'].join(' · ')
const key=(p,revision)=>[revision,p.mode,p.hand,p.bars||'full'].join('|')
export function best(b,p){
 const rev=b.revision||1
 let record=b.routine?.records?.[key(p,rev)]
 for(const t of b.takes||[]){
  if(t.revision!==rev||t.mode!==p.mode||t.hand!==p.hand||t.kind==='drill'||!t.stars)continue
  if(p.bars?t.bars!==p.bars:!(t.kind==='whole'||t.full))continue
  if(better(t,record))record=t
 }
 return record
}
const better=(t,r)=>t.stars>0&&(!r||t.stars>r.stars||t.stars===r.stars&&t.bpm>r.bpm)
export const badge=r=>r?r.name+(r.bpm?' · '+r.bpm+' BPM':''):'No rank yet'
export const done=(b,p,day=perth())=>p.suggested?p.count:b.routine?.days?.[day]?.credits?.[p.id]||0
export const tempo=p=>p.mode==='wait'?null:Math.min(p.target,p.start+5*(p.passes||0))
export function assignments(books,day){
 return books.flatMap(b=>plans(b).filter(p=>due(p,day)).map(p=>({b,p,count:done(b,p,day)})))
}
export function summary(books,day){
 const rows=assignments(books,day)
 const s={rows,total:0,count:0,complete:0,ms:0,attempts:0,accuracy:0,samples:0,fastest:0}
 for(const {p,count} of rows){
  s.total+=p.reps;s.count+=Math.min(count,p.reps)
  if(count>=p.reps)s.complete++
 }
 for(const b of books){
  const d=b.routine?.days?.[day]
  if(!d)continue
  for(const k of ['ms','attempts','accuracy','samples'])s[k]+=d[k]
  s.fastest=Math.max(s.fastest,d.fastest)
 }
 return s
}
// Freeze past schedules. Editing the same task retains today's earned repetitions.
export function revise(b,old,replacements,today){
 const routine=b.routine||{},list=plans(b).filter(p=>p!==old)
 if(old&&old.from<today)list.push({...old,until:shift(today,-1)})
 for(const item of replacements){
  const same=old&&item.hand===old.hand&&item.bars===old.bars&&item.mode===old.mode
  const keep=same&&old.start===item.start&&old.target===item.target
  list.push({...item,id:same?old.id:crypto.randomUUID(),passes:keep?old.passes:0})
 }
 return {...b,routine:{...routine,plans:list}}
}
// Called once per finished, scored take. Never double-credit overlapping assignments.
export function record(b,t,active,ms){
 const day=perth(t.time)
 const routine=b.routine??={}
 const days=routine.days??={}
 const d=days[day]??={credits:{},attempts:0,ms:0,accuracy:0,samples:0,fastest:0}
 d.attempts++;d.ms+=Math.round(ms)
 if(t.bpm){
  d.accuracy+=t.accuracy;d.samples++
  if(t.stars)d.fastest=Math.max(d.fastest,t.bpm)
 }
 if(t.kind==='drill')return ''
 const scopeKey={mode:t.mode,hand:t.hand,bars:t.full?'':t.bars}
 const records=routine.records??={},id=key(scopeKey,t.revision)
 const previous=best(b,scopeKey)
 const improved=better(t,previous)
 t.personalBest=improved
 const r=improved?t:previous
 if(r)records[id]={stars:r.stars,bpm:r.bpm,name:r.name}
 const goal=t.mode==='wait'?'Diamond':'Master'
 let text=(improved?'New best · ':'Best · ')+badge(r)+(r?.name===goal?' · Top rank':' · Aim for '+goal)
 if(active?.suggested){
  const ok=t.mode==='wait'?t.wrong<=active.limit:t.hits>0&&t.accuracy>=active.limit
  if(ok&&active.count<active.reps)active.count++
  t.passed=ok
  return text+' · '+(ok?'Pass':'Try again')+' · '+active.count+'/'+active.reps+' suggested'
 }
 const matches=plans(b).filter(p=>due(p,day)&&p.hand===t.hand&&p.mode===t.mode&&
  (p.bars?p.bars===t.bars:t.full)&&(!active||p.id===active.id))
 const eligible=p=>t.hits!==0&&(!t.bpm||t.bpm>=tempo(p))&&(!p.check||(t.mode==='wait'?t.wrong<=p.limit:t.accuracy>=p.limit))
 const pending=matches.filter(p=>done(b,p,day)<p.reps)
 const p=pending.find(eligible)||pending[0]||matches[0]
 if(!p)return text+(active?' · Outside schedule':'')
 const complete=done(b,p,day)>=p.reps
 if(!complete&&eligible(p)){
  d.credits[p.id]=done(b,p,day)+1
  p.passes=(p.passes||0)+1
  t.assignment=p.id
  text+=' · Counted'
 }else if(!complete)text+=' · Try again · '+(t.hits===0?'Play the notes':t.bpm&&t.bpm<tempo(p)?tempo(p)+' BPM required':rule(p))
 return text+' · '+Math.min(p.reps,done(b,p,day))+'/'+p.reps+' today'
}

// Keep stored weekdays Monday=0. Only the order and reporting boundaries move.
export const weekPref='pa-lesson-week'
export const weekOrder=start=>Array.from({length:7},(_,i)=>(start+i)%7)
export function validWeeks(config){
 if(!Number.isInteger(config?.start)||config.start<0||config.start>6||!Array.isArray(config.moves))return false
 const seen=new Map()
 const valid=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&shift(d,0)===d
 for(const m of config.moves){
  if(!valid(m?.from)||!valid(m.to)||m.from===m.to||seen.has(m.from)||weekday(m.from)!==config.start||
     m.to<=shift(m.from,-7)||m.to>=shift(m.from,7))return false
  seen.set(m.from,m.to)
 }
 return config.moves.every(m=>m.to<(seen.get(shift(m.from,7))||shift(m.from,7)))
}
export function lessonWeek(day,offset,config){
 const actual=d=>config.moves.find(m=>m.from===d)?.to||d
 let base=shift(day,-((weekday(day)-config.start+7)%7))
 if(actual(base)>day)base=shift(base,-7)
 else if(actual(shift(base,7))<=day)base=shift(base,7)
 base=shift(base,offset*7)
 return {base,first:actual(base),last:shift(actual(shift(base,7)),-1)}
}
