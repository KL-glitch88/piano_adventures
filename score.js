import {readMarkings} from './articulations.js'
import {readCurves} from './curves.js'
import {boundary,barAt} from './meter.js'
import {parsePitch,parseTimeSignature,midiToPitch,keyFromFifths} from './music-utils.js'
import {readClef,finishClefs,clefSummary} from './clefs.js'
const text=(el,key)=>el.querySelector(key)?.textContent.trim()
const close=(a,b)=>Math.abs(a-b)<.001
export const hands=['rh','lh']
export const lengthOf=s=>parseTimeSignature(s).beatsPerMeasure
// Staff keys keep the legacy rh/lh layout buckets. Only event.hand drives practice.
const handTag='play > other-play[type="piano-adventures-hand"]'
export function setHand(event,hand){
 if(event.rest||event.stop||!hands.includes(hand))throw Error('Choose a hand on the first note of a tie.')
 const n=event.node,doc=n.ownerDocument
 for(const tag of n.querySelectorAll(handTag))tag.remove()
 let play=n.querySelector('play')
 if(!play){
  play=doc.createElement('play')
  n.insertBefore(play,n.querySelector('listen'))
 }
 const tag=doc.createElement('other-play')
 tag.setAttribute('type','piano-adventures-hand')
 tag.textContent=hand.toUpperCase()
 play.append(tag)
}
export function readScore(xml){
 const doc=new DOMParser().parseFromString(xml,'application/xml')
 if(doc.querySelector('parsererror')||doc.documentElement.localName!=='score-partwise') throw Error('Choose a valid partwise MusicXML score.')
 const parts=[...doc.querySelectorAll('score-partwise > part')]
 if(parts.length!==1)throw Error('This edition needs one piano part with one or two staves.')
 const title=text(doc,'work-title')||text(doc,'movement-title')||'Untitled score'
 const bpm=Number(doc.querySelector('sound[tempo]')?.getAttribute('tempo')||text(doc,'per-minute'))||null
 const measures=[],issues=[],ties=new Map(),attacks=[],notes=[]
 let current='4/4',elapsed=0
 let div=1,page=1,keySignature='C'
 const bass=!Array.from(doc.querySelectorAll('staff')).some(n=>n.textContent.trim()==='2') && text(doc,'clef > sign')==='F'
 const active={rh:'treble',lh:'bass'}
 const octaveMarks=[]
 let carry=[]

 for(const bar of parts[0].querySelectorAll(':scope > measure')){
  const i=measures.length
  if(i&&bar.querySelector('print[new-page="yes"]'))page++
  const times=[...bar.querySelectorAll('attributes > time')]
  if(!i&&!times.length)issues.push({i:0,msg:'No opening meter. Check the assumed 4/4.'})
  const signatures=times.map(t=>text(t,'beats')+'/'+text(t,'beat-type'))
  if(times.some(t=>t.querySelectorAll('beats').length!==1||t.querySelectorAll('beat-type').length!==1)||
     signatures.some(sig=>sig!==signatures[0]||!/^([1-9]\d?)\/(1|2|4|8|16|32|64)$/.test(sig)))
   throw Error('Unsupported or conflicting time signatures in bar '+(i+1)+'.')
  current=signatures[0]||current
  let size=lengthOf(current)
  const m={at:elapsed,timeSignature:current,size,rh:[],lh:[],page,bar,keySignature,clefs:{...active},changes:carry};measures.push(m)
  elapsed+=size
  let pos=0,last=0,forwardEnd=0
  for(const n of bar.children){
   const tag=n.localName
   if(tag==='attributes'){
    for(const tag of n.querySelectorAll('clef')){
     const hand=bass||tag.getAttribute('number')==='2'?'lh':'rh'
     const clef=readClef(tag)
     if(clef)m.changes.push({hand,beat:Math.max(0,pos),clef})
     else issues.push({i,msg:'Unsupported clef. Check the original PDF.'})
    }
    for(const key of n.querySelectorAll('key')){
     const fifths=text(key,'fifths')
     if(!fifths||!Number.isInteger(+fifths)||Math.abs(+fifths)>7){
      issues.push({i,msg:'Check the nonstandard key signature against the original.'})
      continue
     }
     keySignature=keyFromFifths(+fifths,text(key,'mode'))
     m.keySignature=keySignature
    }
    div=Number(text(n,'divisions')||div)
    if(!(div>0))throw Error('Invalid beat divisions')
    continue
   }
   if(tag==='direction'){
    const hand=bass||text(n,'staff')==='2'?'lh':'rh'
    const at=m.at+pos+Number(text(n,'offset')||0)/div
    for(const mark of n.querySelectorAll('octave-shift')){
     if(Number.isFinite(at))octaveMarks.push({at,hand,type:mark.getAttribute('type'),
      number:mark.getAttribute('number')||'1',size:Number(mark.getAttribute('size')||8)})
    }
    continue
   }
   const duration=Number(text(n,'duration')||0)/div
   if(tag==='backup'){pos-=duration;continue}
   if(tag==='forward'){pos+=duration;forwardEnd=Math.max(forwardEnd,pos);continue}
   if(tag!=='note'||n.querySelector('grace'))continue
   const beat=n.querySelector('chord')?last:pos
   if(!n.querySelector('chord')){last=pos;pos+=duration}
   const staff=bass||text(n,'staff')==='2'?'lh':'rh',rest=!!n.querySelector('rest')
   const alt=Number(text(n,'alter')||0)
   if(![0,1,-1].includes(alt))throw Error('Unsupported accidental in bar '+(i+1))
   const pitch=rest?null:parsePitch(text(n,'step')+(alt===1?'#':alt===-1?'b':'')+text(n,'octave'))
   if(!rest&&(!pitch||pitch.midi<21||pitch.midi>108))throw Error('Invalid piano pitch in bar '+(i+1))
   if(!Number.isFinite(duration)||duration<=0)throw Error('Invalid duration in bar '+(i+1))
   const tags=rest?[]:[...n.querySelectorAll(handTag)].map(t=>t.textContent.trim().toLowerCase())
   const valid=tags.length===1&&hands.includes(tags[0])
   if(tags.length&&!valid)issues.push({i,msg:'Check invalid or duplicate hand assignment on '+pitch.name})
   const hand=valid?tags[0]:staff
   const ev={beat,duration,rest,staff,pitches:rest?[]:[pitch.name],node:n,div,hand,i,id:'m'+i+'_'+staff+'_'+m[staff].length}
   m[staff].push(ev)
   if(rest)continue
   const suffix='-'+(text(n,'voice')||1)+'-'+pitch.midi
   const key=staff+suffix,start=m.at+beat
   ev.at=start
   ev.voice=text(n,'voice')||'1'
   notes.push(ev)
   let prev=ties.get(key)
   if(prev&&(!close(prev.at+prev.len,start)||!n.querySelector('tie[type="stop"],tied[type="stop"]'))){
    issues.push({i:prev.last.i,msg:'Missing tie end on '+pitch.name})
    ties.delete(key)
    prev=null
   }
   ev.stop=!!n.querySelector('tie[type="stop"],tied[type="stop"]')
   ev.start=!!n.querySelector('tie[type="start"],tied[type="start"]')
   // A voice can move between staves while holding the same key.
   if(ev.stop&&!prev){
    const other=(staff==='rh'?'lh':'rh')+suffix
    const candidate=ties.get(other)
    if(candidate&&close(candidate.at+candidate.len,start)){
     prev=candidate
     ties.delete(other)
    }
   }
   let a
   if(ev.stop&&prev&&close(prev.at+prev.len,start)){
    if(valid&&hand!==prev.hand)issues.push({i,msg:'Hand differs across tie on '+pitch.name})
    ev.tieFrom=prev.last
    ev.hand=prev.hand
    a=prev.attack;a.len+=duration;a.ids.push(ev.id)
   }else{
    if(ev.stop)issues.push({i,msg:'Unmatched tie on '+pitch.name})
    a={at:start,len:duration,midi:pitch.midi,hand,staff,ids:[ev.id]};attacks.push(a)
   }
   if(ev.start)ties.set(key,{attack:a,last:ev,at:a.at,len:a.len,hand:a.hand});else ties.delete(key)
  }
  // Use the furthest written endpoint across voices, including explicit silence.
  if(!i){
   const ends=hands.filter(h=>m[h].length).map(h=>Math.max(...m[h].map(e=>e.beat+e.duration)))
   const span=Math.max(forwardEnd,...ends)
   const explicit=bar.getAttribute('implicit')==='yes'||bar.getAttribute('number')==='0'
   const consistent=ends.length&&ends.every(end=>close(end,span))
   if(span>0&&span<size-.001&&attacks.length&&(explicit||
      (consistent&&bar.nextElementSibling?.localName==='measure'&&bar.getAttribute('implicit')!=='no'))){
    if(!explicit)issues.push({i,msg:'Short opening treated as a pickup. Check the original for missing notes or rests.'})
    elapsed=span
    m.pickup=true
    size=m.size=span
   }
  }
  // A courtesy change at the final barline takes effect at the next downbeat.
  carry=m.changes.filter(c=>c.beat>=size).map(c=>({...c,beat:0}))
  m.changes=m.changes.filter(c=>c.beat<size)
  finishClefs(m,active)
  readMarkings(m)
  for(const h of hands){
   if(!m[h].length)continue
   const end=Math.max(...m[h].map(n=>n.beat+n.duration))
   if(!close(end,size)||m[h].some(e=>e.beat<-.001))issues.push({i,msg:(h==='rh'?'Upper':'Lower')+' staff spans '+Number(end.toFixed(3))+' of '+size+' beats'})
  }
 }
 const {timeSignature}=measures[0],size=lengthOf(timeSignature)
 const meters=[...new Set(measures.map(m=>m.timeSignature))]
 applyOctaves(measures,size,octaveMarks)
 if(!attacks.length)throw Error('This score has no playable notes.')
 for(const tie of ties.values())issues.push({i:barAt(measures,tie.at),msg:'Tie continues beyond available music'})
 const curves=readCurves(notes,issues)
 return {curves,notes,title,composer:text(doc,'creator[type="composer"]')||'',keySignature:measures[0].keySignature,timeSignature,size,meters,end:elapsed,bpm,measures,attacks,issues,doc}
}

const sig=(m,h)=>m[h].map(e=>[e.beat.toFixed(4),e.duration.toFixed(4),...e.pitches,!!e.start,!!e.stop].join('/')).sort().join(',')
export function compare(a,b){
 const list=a.issues.map(e=>({...e,source:'Primary'}))
 if(b){
  if(a.measures.length!==b.measures.length)list.push({i:0,msg:'Bar counts differ. Check alignment before comparing.'})
  a.measures.forEach((m,i)=>{
   const other=b.measures[i]
   if(!other){list.push({i,msg:'Missing from second scan'});return}
   if(m.timeSignature!==other.timeSignature)list.push({i,msg:'Meter differs · '+m.timeSignature+' vs '+other.timeSignature})
   if(m.keySignature!==other.keySignature&&(!i||m.keySignature!==a.measures[i-1].keySignature||other.keySignature!==b.measures[i-1].keySignature))
    list.push({i,msg:'Key differs · '+m.keySignature+' vs '+other.keySignature})
   for(const h of hands){
    if(clefSummary(m,h)!==clefSummary(other,h)&&(!i||m.changes.some(c=>c.hand===h)||other.changes.some(c=>c.hand===h)))
     list.push({i,msg:(h==='rh'?'Right':'Left')+' clef differs',hand:h,kind:'clef'})
   }
   for(const h of hands){
    const articulation=bar=>bar[h].flatMap(e=>Object.keys(e.marks||{}).map(k=>[e.beat,e.pitches,k].join('/'))).sort().join(',')
    if(articulation(m)!==articulation(other))list.push({i,msg:'Articulation differs on '+(h==='rh'?'upper':'lower')+' staff',kind:'articulation',hand:h})
   }
   for(const h of hands)if(sig(m,h)!==sig(other,h)){
    const pitches=bar=>bar[h].flatMap(e=>e.pitches).join(',')
    const kind=pitches(m)===pitches(other)?'rhythm or tie':'pitch'
    list.push({i,msg:(h==='rh'?'Upper':'Lower')+' staff · '+kind,hand:h,kind})
   }else{
    const phrasing=bar=>bar[h].flatMap(n=>(n.links||[]).filter(c=>c.kind==='slur').map(c=>c.from.id+'>'+c.to.id)).sort().join(',')
    if(phrasing(m)!==phrasing(other))list.push({i,msg:'Slur differs on '+(h==='rh'?'upper':'lower')+' staff',kind:'slur',hand:h})
    const assignments=bar=>bar[h].filter(e=>!e.rest).map(e=>[e.beat,e.pitches,e.hand].join('/')).sort().join(',')
    if(assignments(m)!==assignments(other))list.push({i,msg:'Practice hand differs',kind:'hand'})
   }
  })
 }
 return list
}
export function range(score,lo,hi,hand){
 const start=boundary(score,lo),end=boundary(score,hi)
 return score.attacks.filter(a=>(hand==='both'||hand===a.hand)&&a.at<end&&a.at+a.len>start+.0001)
 .map(a=>({...a,at:Math.max(start,a.at),len:Math.min(end,a.at+a.len)-Math.max(start,a.at)}))
 .sort((a,b)=>a.at-b.at)
}
export function guideHand(choice,practice){
 if(choice!=='auto')return choice
 return practice==='rh'?'lh':practice==='lh'?'rh':'both'
}
export class Take{
 constructor(notes){this.notes=notes.map(n=>({...n}));this.wrong=0;this.unmatched=[]}
 pending(){return this.notes.find(n=>!n.hit)}
 upcoming(position){return this.notes.find(n=>!n.hit&&n.at>=position-.1)}
 group(next){return next?this.notes.filter(n=>!n.hit&&close(n.at,next.at)):[]}
 press(midi,beat,window){
  const n=this.notes.filter(n=>(window!==null||!n.hit)&&n.midi===midi&&(window===null?close(n.at,beat):Math.abs(n.at-beat)<=window+1e-9))
   .sort((x,y)=>Math.abs(x.at-beat)-Math.abs(y.at-beat)||Number(!!x.hit)-Number(!!y.hit))[0]
  // A second tap on an already matched onset cannot claim a later repeat.
  if(!n||n.hit){
   this.wrong++
   if(window!==null)this.unmatched.push({beat,midi,duplicate:!!n})
   return
  }
  n.hit=true;n.delta=beat-n.at;return n
 }
 stats(){
  const hits=this.notes.filter(n=>n.hit).length,total=this.notes.length
  return {hits,total,extra:this.wrong,percent:Math.round(100*hits/Math.max(1,total+this.wrong))}
 }
}
export function editPitch(e,value){
 const p=parsePitch(value)
 if(!p||p.midi<21||p.midi>108)throw Error('Enter a pitch between A0 and C8, such as F#4.')
 const n=e.node
 if(e.rest||e.start||e.stop)throw Error('Edit rests and tied chains in your notation editor, then reimport.')
 const pitch=n.querySelector('pitch')
 pitch.querySelector('step').textContent=p.letter
 pitch.querySelector('octave').textContent=p.octave
 pitch.querySelector('alter')?.remove()
 if(p.acc){
  const alter=n.ownerDocument.createElement('alter');alter.textContent=p.acc==='#'?1:-1
  pitch.querySelector('step').after(alter)
 }
 n.querySelector('accidental')?.remove()
}
export function exercise(){
 const bars=Array.from({length:8},(_,i)=>{
  const notes=(staff,keys)=>keys.map(k=>{
   const p=parsePitch(midiToPitch(k))
   return '<note><pitch><step>'+p.letter+'</step><octave>'+p.octave+'</octave></pitch><duration>1</duration><voice>'+staff+'</voice><type>quarter</type><staff>'+staff+'</staff></note>'
  }).join('')
  const seq=[60,62,64,65,67,65,64,62],rh=Array.from({length:4},(_,j)=>seq[(i*4+j)%8])
  return '<measure number="'+(i+1)+'">'+(i?'':'<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>')+notes(1,rh)+'<backup><duration>4</duration></backup>'+notes(2,rh.map(k=>k-12))+'</measure>'
 })
 return '<score-partwise version="4.0"><work><work-title>Five-finger warm-up</work-title></work><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">'+bars.join('')+'</part></score-partwise>'
}

export const playWindowMs=350
export const ranks=[
 {name:'Master',accuracy:100,ms:75},
 {name:'Expert',accuracy:90,ms:150},
 {name:'Rising Star',accuracy:75,ms:225},
 {name:'Explorer',accuracy:50,ms:300},
 {name:'Starter',accuracy:0,ms:playWindowMs}
]
export function pairMistakes(take,bpm){
 const msPerBeat=60000/bpm
 const gaps=take.notes.filter(n=>!n.hit)
 // Pair a wrong pitch with one unplayed target. Corrections and duplicate taps are extras.
 const paired=new Map()
 for(const press of take.unmatched){
  const {beat,midi,duplicate}=press
  if(duplicate)continue
  let closest,dist=playWindowMs+1e-6
  for(const n of gaps){
   if(n.at>beat+playWindowMs/msPerBeat+1e-9)break
   const d=Math.abs(beat-n.at)*msPerBeat
   if(d<dist&&midi!==n.midi&&!paired.has(n)){closest=n;dist=d}
  }
  if(closest)paired.set(closest,press)
 }
 return paired
}
export function gradeTake(take,bpm){
 const msPerBeat=60000/bpm,paired=pairMistakes(take,bpm)
 const hits=take.notes.filter(n=>n.hit),gaps=take.notes.filter(n=>!n.hit)
 const wrong=paired.size,extra=take.unmatched.length-wrong,missed=gaps.length-wrong
 const total=take.notes.length
 const accuracy=100*hits.length/Math.max(1,total+extra)
 const mean=hits.length?hits.reduce((sum,n)=>sum+Math.abs(n.delta)*msPerBeat,0)/hits.length:null
 const level=mean===null?-1:ranks.findIndex(r=>accuracy>=r.accuracy&&mean<=r.ms+1e-6)
 const stars=level<0?0:ranks.length-level
 return {hits:hits.length,total,missed,wrong,extra,accuracy:Math.floor(accuracy*10)/10,
  mean:mean===null?null:Math.ceil(mean-1e-6)||0,stars,name:ranks[level]?.name??'Try again'}
}

// Resolve directions in score time so backups, chords and other voices share
// the same display shift. The attack and the original pitch never change.
export function applyOctaves(measures,size,marks){
 const open=new Map()
 for(const mark of marks.sort((a,b)=>a.at-b.at)){
  const {hand,number,type,at}=mark
  const key=hand+':'+number
  if(type==='continue')continue
  const start=open.get(key)
  open.delete(key)
  if(type!=='stop'){
   if(mark.size===8&&(type==='up'||type==='down'))open.set(key,mark)
   continue
  }
  if(!start||at<=start.at)continue
  const events=[]
  for(let i=measures[0]?.at!=null?barAt(measures,start.at):Math.max(0,Math.floor(start.at/size));i<measures.length&&(measures[i].at??i*size)<at;i++){
   for(const ev of measures[i][hand]){
    const beat=(measures[i].at??i*size)+ev.beat
    if(!ev.rest&&beat>=start.at-1e-6&&beat<at-1e-6)events.push({ev,beat})
   }
  }
  if(!events.length)continue
  const span={first:Infinity,last:-Infinity}
  for(const {ev,beat} of events){
   span.first=Math.min(span.first,beat)
   span.last=Math.max(span.last,beat)
   ev.octaveSpan=span
   ev.displaySteps=start.type==='up'?7:-7
  }
 }
}

// Wait for Notes always requires completion. Only unmatched presses cost stars.
export const gems=[
 {name:'Diamond',limit:0,color:'#81eaff'},
 {name:'Ruby',limit:2,color:'#ff5077'},
 {name:'Sapphire',limit:5,color:'#739bff'},
 {name:'Emerald',limit:9,color:'#36e4a2'},
 {name:'Amber',limit:Infinity,color:'#ffb639'}
]
export function gradeWait(take){
 if(!take.notes.length||take.pending())return null
 const wrong=take.wrong
 const index=gems.findIndex(g=>wrong<=g.limit)
 return {...gems[index],stars:gems.length-index,wrong,total:take.notes.length,next:gems[index-1]}
}
