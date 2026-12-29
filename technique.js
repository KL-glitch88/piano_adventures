// Physical key travel and attack velocity only. Pedal resonance never substitutes
// for a held key. All times in the take are quarter beats on the practice clock.
import {ranks} from './score.js'
const median=values=>{
 const a=[...values].sort((a,b)=>a-b)
 return (a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2
}
export class KeyCapture{
 constructor(){this.down=new Map()}
 strike(key,n,beat,velocity){
  const prior=this.down.get(key)
  if(prior)prior.repeated=true
  this.lift(key,beat)
  if(!n)return
  n.strength=Math.round(127*velocity)
  n.struck=beat
  this.down.set(key,n)
 }
 lift(key,beat){
  const n=this.down.get(key)
  if(n)n.lifted=Math.max(n.struck,beat)
  this.down.delete(key)
 }
}
export function assess(notes,events,bpm,end){
 const checks=[],ms=60000/bpm
 const played=notes.filter(n=>Number.isFinite(n.strength)).map(n=>{
  const e=events.get(n.ids[0]),tail=events.get(n.ids.at(-1))
  return {...n,e,tail,marks:e.marks||{},bar:e.i+1}
 })
 function check(n,skill,ok,tip){
  checks.push({bar:n.bar,hand:n.hand,skill,ok,tip})
 }
 const plain=n=>!n.marks.accent&&!n.marks['strong-accent']
 for(const n of played){
  if(n.interrupted)continue
  const m=n.marks,held=(n.lifted??end)-n.struck
  const fraction=held/n.len
  const detached=m.staccato||m.staccatissimo
  const enough=n.lifted!=null||held>=n.len*.85
  if(n.ids.length>1){
   if(enough||n.repeated)check(n,'Ties',fraction>=.85&&!n.repeated,'Hold the tied key without striking again.')
  }else if(detached&&enough){
   const very=m.staccatissimo
   check(n,very?'Staccatissimo':'Staccato',fraction<=(very ? .45 : m.tenuto ? .85 : .68),'Lift the key sooner.')
  }else if(m.tenuto&&enough){
   check(n,'Tenuto',fraction>=.83,'Hold for the full written length.')
  }
  if(n.tail.legato&&!detached){
   const next=played.find(q=>q.hand===n.hand&&q.e.voice===n.tail.voice&&
    Math.abs(q.at-n.at-n.len)<.001&&Math.abs(q.sourceAt-n.sourceAt-n.len)<.001)
   if(next&&next.midi!==n.midi){
    const gap=(next.struck-(n.lifted??end))*ms
    check(n,'Legato',gap<=Math.min(100,.28*n.len*ms)&&gap>=-Math.min(180,.5*n.len*ms),
     gap>0?'Connect to the next note more smoothly.':'Let go just after the next note begins.')
   }
  }
  if(!plain(n)){
   const nearby=played.filter(q=>q.hand===n.hand&&plain(q)&&q.at!==n.at&&Math.abs(q.sourceAt-n.sourceAt)<=6)
   if(nearby.length>=2){
    const strong=m['strong-accent']
    check(n,strong?'Marcato':'Accent',n.strength>=median(nearby.map(q=>q.strength))+(strong?10:5),
     'Give the marked note more weight than nearby notes.')
   }
  }
 }
 // Compare contrasting dynamic levels within a hand and take, independent of
 // the keyboard's touch curve. No absolute loudness targets.
 for(const hand of ['rh','lh']){
  const group=played.filter(n=>n.hand===hand&&plain(n)&&n.dynamic!=null)
  if(group.length<4)continue
  const low=Math.min(...group.map(n=>n.dynamic)),high=Math.max(...group.map(n=>n.dynamic))
  if(high-low<.075)continue
  const soft=group.filter(n=>n.dynamic<=low+.025),loud=group.filter(n=>n.dynamic>=high-.025)
  if(soft.length>=2&&loud.length>=2)
   check(loud[0],'Dynamics',median(loud.map(n=>n.strength))-median(soft.map(n=>n.strength))>=5,
    'Make the louder passage stand out from the soft one.')
 }
 const groups=[]
 for(const skill of new Set(checks.map(c=>c.skill))){
  const rows=checks.filter(c=>c.skill===skill)
  groups.push({skill,total:rows.length,passed:rows.filter(c=>c.ok).length})
 }
 const percent=checks.length?Math.round(100*checks.filter(c=>c.ok).length/checks.length):null
 return {percent,groups,misses:checks.filter(c=>!c.ok)}
}
export function performanceGrade(base,expression){
 const score=expression.percent
 const cap=score==null?5:score>=90?5:score>=75?4:score>=60?3:score>=40?2:1
 const stars=Math.min(cap,base.stars)
 return {...base,expression,stars,name:ranks[5-stars]?.name||base.name,limited:stars<base.stars}
}
