// Keep written endpoints separate from key attacks. MusicXML numbers can be
// reused once a phrase ends, including at the same note.
const number=tag=>tag.getAttribute('number')||'1'
const type=tag=>tag.getAttribute('type')
const side=tag=>tag?.getAttribute('placement')||({over:'above',under:'below'})[tag?.getAttribute('orientation')]
const marks=e=>[...e.node.querySelectorAll('notations > slur')]
export function readCurves(notes,issues){
 const curves=[],open=[]
 notes.sort((a,b)=>a.at-b.at)
 for(const e of notes){
  e.links=[]
  if(e.tieFrom){
   const from=e.tieFrom
   const tag=from.node.querySelector('tied[type="start"]')
   curves.push({kind:'tie',from,to:e,side:side(tag)||side(e.node.querySelector('tied[type="stop"]'))})
  }
  for(const tag of marks(e).sort((a,b)=>Number(type(a)==='start')-Number(type(b)==='start'))){
   if(type(tag)==='start'){
    open.push({kind:'slur',from:e,side:side(tag),tags:[tag],number:number(tag)})
    continue
   }
   const candidates=open.filter(c=>c.number===number(tag))
   const c=candidates.find(c=>c.from.voice===e.voice&&c.from.staff===e.staff)
    ||candidates.find(c=>c.from.voice===e.voice)||candidates[0]
   if(!c||e.at<=c.from.at){
    issues.push({i:e.i,msg:'Unmatched slur '+type(tag)+' on '+e.pitches[0]})
    continue
   }
   c.tags.push(tag)
   if(type(tag)==='continue')continue
   open.splice(open.indexOf(c),1)
   c.to=e
   c.side ||= side(tag)
   curves.push(c)
  }
 }
 for(const c of open)issues.push({i:c.from.i,msg:'Missing slur end on '+c.from.pitches[0]})
 for(const c of curves){
  const {from,to}=c
  from.links.push(c)
  to.links.push(c)
  if(c.kind!=='slur')continue
  for(let i=notes.indexOf(from);i<notes.length&&notes[i].at<to.at;i++){
   const n=notes[i]
   if(n.voice===from.voice&&(from.staff!==to.staff||n.staff===from.staff)
     &&n.at+n.duration<=to.at+.001)n.legato=true
  }
 }
 return curves
}
function add(e,name,direction,num){
 const node=e.node,make=n=>node.ownerDocument.createElementNS(node.namespaceURI,n)
 const tag=make(name)
 tag.setAttribute('type',direction)
 if(num)tag.setAttribute('number',num)
 if(name==='tie'){
  const after=(direction==='start'&&node.querySelector('tie:last-of-type'))||node.querySelector('duration')
  after.after(tag)
 }else{
  let group=node.querySelector('notations')
  if(!group){
   group=make('notations')
   node.insertBefore(group,node.querySelector('lyric,play,listen'))
  }
  group.insertBefore(tag,direction==='stop'?group.querySelector(name+'[type="start"]'):null)
 }
}
export function tieTarget(score,e){
 if(e.start)return
 const matches=score.notes.filter(n=>!n.stop&&n.voice===e.voice&&n.pitches[0]===e.pitches[0]
  &&Math.abs(n.at-e.at-e.duration)<.001)
 return matches.find(n=>n.staff===e.staff)||(matches.length===1?matches[0]:null)
}
export function addTie(score,e){
 const end=tieTarget(score,e)
 if(!end)throw Error('A tie needs the same pitch on the next beat of this voice.')
 for(const [n,d] of [[e,'start'],[end,'stop']]){
  add(n,'tie',d)
  add(n,'tied',d)
 }
}
export function addSlur(score,from,to){
 if(to.at<=from.at||from.voice!==to.voice)throw Error('Choose a later note in the same voice.')
 if(from.links.some(c=>c.kind==='slur'&&c.to===to))throw Error('These notes already have a slur.')
 const used=new Set(score.curves.filter(c=>c.kind==='slur'&&c.from.at<=to.at&&c.to.at>=from.at).map(c=>c.number))
 for(const n of score.notes)if(n.at>=from.at&&n.at<=to.at)for(const tag of marks(n))used.add(number(tag))
 let num=1
 while(used.has(String(num)))num++
 if(num>16)throw Error('Too many overlapping slurs.')
 add(from,'slur','start',num)
 add(to,'slur','stop',num)
}
export function removeCurve(c){
 if(c.kind==='slur')return c.tags.forEach(tag=>tag.remove())
 for(const [n,d] of [[c.from,'start'],[c.to,'stop']]){
  for(const tag of n.node.querySelectorAll('tie,tied'))if(type(tag)===d)tag.remove()
 }
}
