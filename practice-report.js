import {pairMistakes} from './score.js'
import {midiToPitch} from './music-utils.js'
import {renderScore} from './score-renderer.js'

export const passes=r=>r.accuracy>=90&&r.mean!=null&&r.mean<=150
const handName={rh:'Right',lh:'Left'}
const colours={early:'#2857ba',late:'#b45309',steady:'#04745e',missed:'#bf2341',wrong:'#892aa4'}
function summary(notes,extra=0){
 const hits=notes.filter(n=>n.hit),count=hits.length
 const early=hits.filter(n=>n.ms < -75).length,late=hits.filter(n=>n.ms>75).length
 return {count,total:notes.length,early,late,steady:count-early-late,
  accuracy:Math.floor(1000*count/Math.max(1,notes.length+extra))/10,
  mean:count?Math.round(hits.reduce((s,n)=>s+Math.abs(n.ms),0)/count):null}
}
export function analyse(take,bpm,passage,chosen){
 const paired=pairMistakes(take,bpm),used=new Set(paired.values())
 const bars=new Map(chosen.map(i=>[i,{i,notes:[],extras:[]}]))
 const notes=take.notes.map(n=>{
  const ms=n.delta*60000/bpm,wrong=paired.get(n)
  const status=!n.hit?(wrong?'wrong':'missed'):ms < -75?'early':ms>75?'late':'steady'
  const item={...n,ms,wrong,status}
  bars.get(passage.current(n.at).index).notes.push(item)
  return item
 })
 for(const e of take.unmatched)if(!used.has(e))bars.get(passage.current(e.beat).index).extras.push(e)
 const rows=[...bars.values()]
 for(const row of rows){
  Object.assign(row,summary(row.notes,row.extras.length))
  row.focus=!!(row.total||row.extras.length)&&!passes(row)
 }
 const hands=['rh','lh'].map(h=>({name:handName[h],...summary(notes.filter(n=>n.hand===h))})).filter(h=>h.total)
 return {rows,hands,...summary(notes,take.unmatched.length-used.size)}
}
// Keep each target with its immediate neighbours. A neighbouring weak bar
// must pass too, but overlapping context alone never creates another target.
export function drills(rows){
 const pending=new Set(rows.filter(r=>r.focus).map(r=>r.i)),list=[]
 for(const r of rows.slice().sort((a,b)=>a.accuracy-b.accuracy||(b.mean||0)-(a.mean||0))){
  if(!pending.has(r.i))continue
  const group=rows.filter(x=>Math.abs(x.i-r.i)<=1)
  if(!group.some(x=>x.total))continue
  const targets=group.filter(x=>pending.delete(x.i)).map(x=>x.i)
  list.push({bars:group.map(x=>x.i),targets})
 }
 return list
}
export function advance(session,report){
 const {targets}=session.queue[session.index]
 const ok=passes(report)&&report.rows.every(r=>!targets.includes(r.i)||passes(r)||(!r.total&&!r.extras.length))
 session.streak=ok?session.streak+1:0
 const result=ok?'Pass '+session.streak+' of 3':'Try again · streak reset'
 if(session.streak===3){
  session.streak=0
  if(++session.step===session.tempos.length){session.step=0;session.index++}
 }
 return result
}

const $=id=>document.getElementById(id)
function add(parent,tag,text){
 const child=document.createElement(tag)
 child.textContent=text;parent.append(child);return child
}
const timing=r=>r.mean==null?'—':r.mean+' ms'
export function display(data,score,passage,bpm,hand,printed){
 const summary=$('handReport'),strip=$('barReport'),svg=$('heatScore')
 summary.replaceChildren();strip.replaceChildren()
 for(const h of data.hands)add(summary,'b',h.name+' · '+h.count+'/'+h.total+' ('+h.accuracy+'%) · '+timing(h))
 add(summary,'small','Hand accuracy counts expected notes hit. Extra presses count only in the overall and bar scores.')
 add(summary,'p',data.early+' early   ·   '+data.steady+' on time   ·   '+data.late+' late')
 const layout=renderScore(svg,score,{containerWidth:650,printed,showLabels:false,showRH:hand!=='lh',showLH:hand!=='rh'})
 const buttons=new Map()
 const pos=beat=>{
  const i=passage.current(beat).index
  return 'Bar '+(i+1)+' · beat '+(1+Math.max(0,passage.original(beat)-score.measures[i].at)*Number(score.measures[i].timeSignature.split('/')[1])/4).toFixed(2).replace(/\.00$/,'')
 }
 function select(row){
  for(const [i,b] of buttons)b.setAttribute('aria-pressed',String(i===row.i))
  const m=layout.measures[row.i],sys=layout.systems[m.systemIndex]
  svg.setAttribute('viewBox',[0,sys.yTop-6,layout.width,sys.height+12].join(' '))
  svg.style.aspectRatio=layout.width+'/'+(sys.height+12)
  svg.querySelector('.selectedMeasure')?.classList.remove('selectedMeasure')
  svg.querySelector('.measure-hit-rect[data-measure="'+row.i+'"]')?.classList.add('selectedMeasure')
  const pane=$('heatWindow')
  pane.scrollLeft=(m.xStart+m.xEnd)*svg.clientWidth/(2*layout.width)-pane.clientWidth/2
  const log=$('noteLog');log.replaceChildren()
  add(log,'b','Bar '+(row.i+1)+' · '+row.count+'/'+row.total+' hit · '+row.extras.length+' extra · '+timing(row))
  for(const n of row.notes){
   const label=n.wrong?'expected '+midiToPitch(n.midi)+', played '+midiToPitch(n.wrong.midi)+' at '+pos(n.wrong.beat):
    midiToPitch(n.midi)+' · '+(n.hit?Math.round(Math.abs(n.ms))+' ms '+(n.ms<0?'early':n.ms>0?'late':'on time'):'missed')
   add(log,'div',pos(n.at)+' · '+handName[n.hand]+' · '+label).style.color=colours[n.status]
  }
  for(const e of row.extras)add(log,'div',pos(e.beat)+' · extra '+midiToPitch(e.midi))
  log.scrollTop=0
 }
 for(const r of data.rows){
  const b=add(strip,'button','Bar '+(r.i+1))
  add(b,'span',r.total||r.extras.length?r.accuracy+'% · '+timing(r):'Rest / hold')
  b.className=r.focus?'needsWork':''
  buttons.set(r.i,b);b.onclick=()=>select(r)
  for(const n of r.notes)for(const id of n.ids){
   const g=layout.noteElements.get(id)
   if(!g)continue
   for(const head of g.querySelectorAll('.notehead')){
    head.style.stroke=colours[n.status]
    if(+head.getAttribute('stroke-width')<2)head.style.fill=colours[n.status]
    head.style.strokeWidth='2.2'
   }
   g.style.cursor='pointer';g.onclick=()=>select(r)
  }
 }
 const first=data.rows.find(r=>r.focus)||data.rows[0]
 select(first);strip.scrollLeft=buttons.get(first.i).offsetLeft
}
