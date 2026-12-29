// Coaching is separate from the existing expression grade. Compare velocities
// within a take, using one observation per onset so chords carry no extra weight.
const median=xs=>{
 const a=[...xs].sort((x,y)=>x-y)
 return (a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2
}
const handName={rh:'Right',lh:'Left'}
const eps=1e-6
function attacks(notes,events){
 const groups=new Map()
 for(const n of notes){
  if(!Number.isFinite(n.strength)||n.interrupted)continue
  const e=events.get(n.ids[0]),m=e?.marks
  if(!e||m?.accent||m?.['strong-accent'])continue
  const key=[n.hand,n.sourceAt].join('/')
  if(!groups.has(key))groups.set(key,{hand:n.hand,at:n.sourceAt,bar:e.i+1,levels:[]})
  groups.get(key).levels.push(n.strength)
 }
 return [...groups.values()].map(g=>({...g,v:median(g.levels)})).sort((a,b)=>a.at-b.at)
}
function addDynamics(rows,marks,points,range,hand){
 const relevant=marks.filter(m=>!m.staff||m.staff===hand)
 const name=handName[hand]
 const levels=relevant.filter(m=>m.level)
 const window=(a,b)=>points.filter(p=>p.at>=a-eps&&p.at<b-eps)
 for(const [i,m] of relevant.entries()){
  if(!m.ramp||m.at<range.from-eps||m.at>=range.to)continue
  const next=relevant.slice(i+1).find(x=>x.at>m.at+eps&&(m.wedge?
   x.wedge==='stop'&&x.number===m.number:x.level||x.ramp||x.wedge==='stop'))
  if(!next||next.at>range.to+eps)continue
  const notes=window(m.at,next.at)
  if(notes.length<4)continue
  const k=Math.floor(notes.length/2)
  const start=median(notes.slice(0,k).map(p=>p.v)),end=median(notes.slice(-k).map(p=>p.v))
  // Require evidence near each end, not just a few notes in the middle.
  const span=next.at-m.at
  if(notes[0].at>m.at+span*.35||notes.at(-1).at<m.at+span*.65)continue
  const up=m.ramp>0,ok=(end-start)*m.ramp>=5
  rows.push({skill:up?'Crescendo':'Diminuendo',bar:notes[0].bar,part:name,ok,
   detail:'Touch '+start+' → '+end+'. '+(ok?'Clear contrast.':up?'Build the sound gradually.':'Ease the sound away gradually.')})
 }
 // Compare adjacent written levels, excluding notes in explicit hairpins.
 for(let i=1;i<levels.length;i++){
  const a=levels[i-1],b=levels[i]
  if(b.at<=range.from||b.at>=range.to||a.level===b.level)continue
  const plateau=(from,to)=>{
   const ramp=relevant.find(m=>m.ramp&&m.at>=from-eps&&m.at<to)
   return window(from,ramp?.at??to)
  }
  const left=plateau(a.at,b.at).slice(-6),right=plateau(b.at,levels[i+1]?.at??range.to).slice(0,6)
  if(left.length<2||right.length<2)continue
  const before=median(left.map(p=>p.v)),after=median(right.map(p=>p.v))
  const up=b.level>a.level,ok=(after-before)*(up?1:-1)>=5
  rows.push({skill:'Dynamics '+a.symbol+' → '+b.symbol,part:name,bar:right[0].bar,ok,
   detail:'Touch '+before+' → '+after+'. '+(ok?'Clear contrast.':up?'Give the new marking more weight.':'Play more gently at the new marking.')})
 }
}
function addBalance(rows,points,melody){
 const accomp=new Map(points.filter(p=>p.hand!==melody).map(p=>[p.at,p.v]))
 const pairs=points.filter(p=>p.hand===melody&&accomp.has(p.at))
 if(pairs.length<3)return
 const gap=median(pairs.map(p=>p.v-accomp.get(p.at))),ok=gap>=5
 rows.push({skill:'Melody balance',bar:pairs[0].bar,part:handName[melody],ok,
  detail:pairs.length+' shared attacks · touch difference '+(gap>0?'+':'')+gap+'. '+(ok?'The melody stands out.':'Soften the accompaniment to bring out the melody.')})
}

export class PedalCapture{
 constructor(){this.events=[];this.interrupted=false}
 record(at,down){
  if(this.events.at(-1)?.down!==down)this.events.push({at,down})
 }
}
function addPedal(rows,plan,capture,bpm){
 // Match each transition once. Only closed, entirely selected pedal spans
 // qualify. A pedal change needs a lift followed by a fresh press.
 const tolerance=.22*bpm/60
 let downAt=null,cursor=0
 const events=capture.events
 function find(at,down){
  for(let i=cursor;i<events.length;i++){
   const e=events[i]
   if(e.at>at+tolerance)break
   if(e.at>=at-tolerance&&e.down===down){cursor=i+1;return e}
  }
 }
 for(const m of plan.pedals){
  if(m.pedal==='start')downAt=m.at
  if(!['change','stop'].includes(m.pedal)||downAt==null)continue
  const start=downAt
  downAt=m.pedal==='change'?m.at:null
  const range=plan.ranges.find(r=>r.from<=start+eps&&m.at<=r.to+eps)
  if(!range||m.at<=start)continue
  const a=start-range.offset,b=m.at-range.offset
  const press=find(a,true)
  // A later retake must not conceal an early lift.
  const firstLift=press?events[cursor]:null
  const release=find(b,false)
  const observedEnd=b<=plan.length-tolerance||!!release
  const duration=press&&release?release.at-press.at:0
  const early=firstLift&&firstLift.at<b-tolerance
  const ok=!!press&&!!release&&!early&&duration>=(b-a)*.65
  if(!observedEnd&&press&&!early)continue
  rows.push({skill:'Sustain pedal',bar:plan.bar(a),part:'Pedal',ok,
   detail:!press?'Press the pedal at the marking.':early?'Keep the pedal down until the marked lift.':!release?'Lift at the marked release or change.':!ok?'Hold the pedal through the phrase.':'Press and release matched the score.'})
 }
}
export function coach(notes,events,plan,capture,bpm,melody){
 const rows=[],points=attacks(notes,events),messages=[]
 for(const r of plan.ranges){
  const selected=points.filter(p=>p.at>=r.from-eps&&p.at<r.to-eps)
  for(const hand of ['rh','lh'])addDynamics(rows,plan.marks,selected.filter(p=>p.hand===hand),r,hand)
  if(melody)addBalance(rows,selected,melody)
 }
 if(melody&&!rows.some(r=>r.skill==='Melody balance'))messages.push('Balance needs three matching onsets in both hands.')
 if(plan.pedals.some(p=>['start','change'].includes(p.pedal)&&plan.ranges.some(r=>p.at>=r.from&&p.at<r.to))){
  if(capture.interrupted)messages.push('Pedal check skipped because playback paused.')
  else if(!capture.events.some(e=>e.down))messages.push('No sustain pedal press received. Pedal check skipped.')
  else{
   addPedal(rows,plan,capture,bpm)
   if(!rows.some(r=>r.part==='Pedal'))messages.push('No complete pedal span to compare.')
  }
 }
 rows.sort((a,b)=>a.bar-b.bar)
 return {rows,messages}
}
