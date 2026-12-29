// Keys are MusicXML element names. A fermata is a direct child of notations.
export const markings={
 staccato:['Staccato','Play short and detached.'],
 staccatissimo:['Staccatissimo','Release very quickly.'],
 tenuto:['Tenuto','Hold for the full written length.'],
 accent:['Accent','Give the note extra weight.'],
 'strong-accent':['Marcato','Make a strong, clear attack.'],
 fermata:['Fermata','Pause here, holding the note or rest.']
}
const selector=k=>k==='fermata'?'notations > fermata':'notations > articulations > '+k
export function readMarkings(m){
 for(const staff of ['rh','lh']){
  let chord=[]
  for(const e of m[staff]){
   if(!e.node.querySelector('chord'))chord=[]
   chord.push(e)
   e.chord=chord
  }
  for(const e of m[staff]){
   // A chord may be split between hands. Do not extend articulation to a
   // different hand or to a different voice sharing this onset.
   const group=e.chord.filter(p=>p.hand===e.hand&&p.voice===e.voice&&p.beat===e.beat)
   e.markGroup=group
   e.marks={}
   for(const k of Object.keys(markings)){
    const tag=group.map(p=>p.node.querySelector(selector(k))).find(Boolean)
    if(tag)e.marks[k]=tag.getAttribute('placement')||
     (k==='fermata'?(tag.getAttribute('type')==='inverted'?'below':'above'):'auto')
   }
  }
 }
}
export function toggleMark(e,k){
 if(!Object.hasOwn(markings,k)||(e.rest&&k!=='fermata'))throw Error('Unsupported marking.')
 const remove=key=>{
  for(const p of e.markGroup)
   for(const tag of p.node.querySelectorAll(selector(key))){
    const parent=tag.parentElement
    tag.remove()
    if(parent.localName==='articulations'&&!parent.children.length)parent.remove()
   }
 }
 if(e.marks[k])return remove(k)
 const opposite={staccato:'staccatissimo',staccatissimo:'staccato',accent:'strong-accent','strong-accent':'accent'}
 if(opposite[k])remove(opposite[k])
 const n=e.node,make=name=>n.ownerDocument.createElementNS(n.namespaceURI,name)
 let group=n.querySelector('notations')
 if(!group){
  group=make('notations')
  n.insertBefore(group,n.querySelector('lyric,play,listen'))
 }
 if(k!=='fermata'){
  let arts=group.querySelector('articulations')
  if(!arts){arts=make('articulations');group.append(arts)}
  group=arts
 }
 group.append(make(k))
}

export function expressionFor(marks={},legato=false){
 const short=marks.staccatissimo||marks.staccato
 return {
  gain:marks['strong-accent'] ? .22 : marks.accent ? .12 : 0,
  gate:marks.staccatissimo ? .24 : marks.staccato ? .42 : marks.tenuto||marks.fermata ? 1 : .95,
  join:!!legato&&!short
 }
}
