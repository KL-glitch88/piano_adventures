import {boundary,barAt,pulseAt} from './meter.js'
import {range} from './score.js'
import {performancePlan} from './performance.js'

// Bar numbers are one-based in the editor and zero-based in the score.
export function parseBars(text,count){
 const picks=new Set()
 if(!text.trim())return []
 for(const token of text.split(',')){
  const match=token.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/)
  if(!match)throw Error('Enter bars like 1, 3–5, 8.')
  const first=Number(match[1]),last=Number(match[2]??match[1])
  if(first<1||last>count||first>last)throw Error('Choose bars from 1 to '+count+' in ascending ranges.')
  for(let i=first-1;i<last;i++)picks.add(i)
 }
 return [...picks].sort((a,b)=>a-b)
}
function runs(bars){
 const list=[]
 for(const i of bars){
  if(list.at(-1)?.end===i)list.at(-1).end++
  else list.push({start:i,end:i+1})
 }
 return list
}
export const barLabel=bars=>runs(bars).map(({start,end})=>start+1===end?String(end):start+1+'–'+end).join(', ')

// Keep consecutive bars together so ties and sustain survive within a passage.
export function selection(score,bars){
 const edge=i=>boundary(score,i)
 const sections=runs(bars)
 let length=0
 for(const s of sections){
  s.offset=edge(s.start)-length
  length+=edge(s.end)-edge(s.start)
  s.until=length
 }
 let cursor=0
 const timeline=bars.map(index=>{
  const at=cursor
  cursor+=edge(index+1)-edge(index)
  return {at,index,size:cursor-at,pickup:score.measures?.[index]?.pickup,timeSignature:score.measures?.[index]?.timeSignature||score.timeSignature}
 })
 const current=beat=>timeline[barAt(timeline,beat)]
 const pulse=beat=>pulseAt(current(beat),beat)
 function original(beat){
  if(beat>=length)return length+sections.at(-1).offset-1e-7
  const m=current(beat)
  return edge(m.index)+(beat-m.at)
 }
 function notes(hand){
  return sections.flatMap(s=>range(score,s.start,s.end,hand).map(n=>{
   const ids=n.ids.filter(id=>{
    const i=Number(/^m(\d+)_/.exec(id)?.[1])
    return !Number.isFinite(i)||(i>=s.start&&i<s.end)
   })
   return {...n,ids,sourceAt:n.at,at:n.at-s.offset,until:s.until}
  }))
 }
 // Read expression at the original score beats, skipping elapsed time in gaps.
 function listen(items,settings){
  const raw=items.map(n=>({...n,at:n.sourceAt}))
  const plan=performancePlan(score,raw,settings,edge(sections.at(-1).end))
  items.forEach((n,i)=>{
   n.velocity=raw[i].velocity
   n.dynamic=raw[i].dynamic
   n.off=Math.min(n.until,n.at+(raw[i].off-n.sourceAt))
  })
  let elapsed=0
  const clock=sections.map(s=>{
   const from=plan.time(edge(s.start)),shift=from-elapsed
   elapsed+=plan.time(edge(s.end))-from
   return {...s,shift,elapsed}
  })
  return {
   expressionPlan:{
    marks:plan.marks,pedals:plan.pedals,length,bar:x=>current(x).index+1,
    ranges:sections.map(s=>({from:edge(s.start),to:edge(s.end),offset:s.offset}))
   },
   time(x){
    if(x>=length)return elapsed
    const s=clock.find(c=>x<c.until)
    return plan.time(x+s.offset)-s.shift
   },
   beat(t){
    if(t>=elapsed)return length
    const s=clock.find(c=>t<c.elapsed)
    return plan.beat(t+s.shift)-s.offset
   }
  }
 }
 return {length,original,current,pulse,notes,listen,label:barLabel(bars),multiple:sections.length>1}
}
