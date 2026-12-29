import {expressionFor} from './articulations.js'
import {barAt,boundary} from './meter.js'
// Build a separate playback plan. Scoring always uses the original beats.
const dynamic={ppp:.24,pp:.32,p:.43,mp:.53,mf:.63,f:.74,ff:.86,fff:.96}
export function performancePlan(score,notes,settings,end){
 const expressive=settings.expression, size=score.size
 const timed=score.measures[0]?.at!=null
 const indexAt=x=>timed?barAt(score.measures,x):Math.floor(x/size)
 const sizeAt=x=>score.measures[indexAt(x)]?.size??size
 let similarFrom=Infinity
 const marks=[],pedals=[],holds=[],events=new Map()
 let divisions=1
 for(const [i,m] of score.measures.entries()){
  const start=boundary(score,i)
  let cursor=start
  for(const node of m.bar.children){
   const get=s=>node.querySelector(s)?.textContent.trim()
   if(node.localName==='attributes')divisions=Number(get('divisions'))||divisions
   if(node.localName==='direction'){
    const at=cursor+(Number(get('offset'))||0)/divisions
    const symbol=node.querySelector('dynamics > *')?.localName
    const level=dynamic[symbol]
    const staff=({1:'rh',2:'lh'})[get('staff')]
    const number=node.querySelector('wedge')?.getAttribute('number')||'1'
    const word=(get('words')||'').toLowerCase()
    const wedge=node.querySelector('wedge')?.getAttribute('type')
    const pedal=node.querySelector('pedal')?.getAttribute('type')
    if(pedal)pedals.push({at,pedal})
    if(/ped(?:ale)?\.?\s+simile/.test(word))similarFrom=at
    const ramp=/cresc/.test(word)&&!/decresc/.test(word)||wedge==='crescendo'?1:
     /dim\b|dimin|decresc/.test(word)||wedge==='diminuendo'?-1:0
    if(level||ramp||wedge==='stop'||/rit\b|ritard|rall|a tempo/.test(word))marks.push({at,level,ramp,word,wedge,staff,number,symbol})
   }
   if(['note','backup','forward'].includes(node.localName)&&!node.querySelector('chord,grace'))
    cursor+=(node.localName==='backup'?-1:1)*(+get('duration')||0)/divisions
  }
  for(const hand of ['lh','rh'])for(const e of m[hand]){
   events.set(e.id,expressionFor(e.marks,e.legato))
   if(e.node.querySelector('fermata'))holds.push([start+e.beat,start+e.beat+e.duration])
  }
 }
 marks.sort((a,b)=>a.at-b.at);pedals.sort((a,b)=>a.at-b.at)
 const levels=[{at:0,value:.61}],tempos=[]
 for(const [i,m] of marks.entries()){
  if(m.level)levels.push({at:m.at,value:m.level})
  if(m.ramp){
   const next=marks.slice(i+1).find(x=>x.level||x.ramp||x.wedge==='stop')
   const until=Math.min(next?.at??Infinity,timed?boundary(score,Math.min(score.measures.length,indexAt(m.at)+4)):m.at+4*size)
   const last=levels.at(-1)
   last.until=until;last.from=m.at
   last.target=next?.at===until&&next.level?next.level:Math.max(.22,Math.min(.95,last.value+m.ramp*.18))
   levels.push({at:until,value:last.target})
  }
  if(/rit\b|ritard|rall|a tempo/.test(m.word))tempos.push(m)
 }
 // Integrate at 48 subdivisions per beat. Cursor and audio share this clock.
 const resolution=Math.min(48,1500000/end)
 const grid=new Float64Array(Math.ceil(end*resolution)+1)
 let t=0,h=0,slow=null
 holds.sort((a,b)=>a[0]-b[0])
 for(let k=0;k<grid.length-1;k++){
  const x=k/resolution
  while(t<tempos.length&&tempos[t].at<=x){const m=tempos[t++];slow=m.word.includes('a tempo')?null:m.at}
  while(h<holds.length&&holds[h][1]<=x)h++
  const stretch=(slow===null?1:1+.38*Math.min(1,(x-slow)/sizeAt(slow)))*(holds[h]?.[0]<=x?1.55:1)
  grid[k+1]=grid[k]+(expressive?stretch:1)/resolution
 }
 const time=x=>{const f=Math.min(grid.length-1,Math.max(0,x*resolution)),k=Math.floor(f);return grid[k]+(f-k)*((grid[k+1]??grid[k])-grid[k])}
 function beat(y){
  if(y>=time(end))return end
  let l=0,r=grid.length-1
  while(r-l>1){const m=(l+r)>>1;if(grid[m]<=y)l=m;else r=m}
  return (l+(y-grid[l])/(grid[r]-grid[l]))/resolution
 }
 const firstDynamic=marks.find(m=>m.level||m.ramp)?.at??Infinity
 let j=0
 for(const n of notes){
  while(levels[j+1]?.at<=n.at)j++
  const d=levels[j],e=events.get(n.ids[0])||{}
  const v=d.until>n.at&&d.from<n.at?d.value+(d.target-d.value)*(n.at-d.from)/(d.until-d.from):d.value
  n.dynamic=n.at<firstDynamic?null:v
  n.velocity=expressive?Math.min(1,v+(e.gain||0)):.61
  const gate=n.ids.length>1?1:expressive?(e.gate??.95):1
  const join=expressive&&events.get(n.ids.at(-1))?.join
  let off=n.at+(join?n.len+Math.min(.04,n.len*.025):n.len*gate)
  if(settings.pedal==='bar'||(settings.pedal==='score'&&n.at>=similarFrom&&n.at>=pedals.at(-1)?.at))off=Math.max(off,boundary(score,indexAt(n.at+n.len-.0001)+1))
  if(settings.pedal==='score'){
   const idx=pedals.findIndex(p=>p.at>=Math.min(off,n.at+n.len)-.0001)
   const prior=pedals[(idx<0?pedals.length:idx)-1]
   if(prior&&['start','change','resume'].includes(prior.pedal))off=idx<0?end:Math.max(n.at+n.len,pedals[idx].at)
  }
  n.off=Math.min(end,off)
 }
 return {beat,time,marks,pedals}
}
