const hands={rh:'Right hand',lh:'Left hand',both:'Both hands'}
const limits={
 rh:['Right hand reps',0,50,5],lh:['Left hand reps',0,50,5],both:['Both hands reps',0,50,5],
 startTempo:['Start BPM',30,220,60],targetTempo:['Target BPM',30,220,108],
 increase:['BPM increase',0,30,5],accuracy:['Accuracy %',1,100,95],rest:['Rest in seconds',0,120,5]
}
export function settings(info,saved,available){
 const result={}
 for(const [key,[,min,max,fallback]] of Object.entries(limits)){
  const value=saved?.[key]??(hands[key]?info.dailyRepetitions:info[key])
  const n=parseInt(value,10)
  result[key]=hands[key]&&!available(key)?0:n>=min&&n<=max?n:fallback
 }
 result.targetTempo=Math.max(result.startTempo,result.targetTempo)
 return result
}
export function plan(options){
 const queue=Object.keys(hands).flatMap(hand=>Array(options[hand]).fill(hand))
 let index=0,bpm=options.startTempo,passed=0
 return {
  get hand(){return queue[index]},
  get bpm(){return bpm},
  get status(){return hands[queue[index]]+' · '+(index+1)+'/'+queue.length+' · '+bpm+' BPM'},
  get summary(){return index+' of '+queue.length+' completed · '+passed+' at ≥'+options.accuracy+'%'},
  advance(accuracy){
   const previous=queue[index++]
   if(accuracy>=options.accuracy){
    passed++
    bpm=Math.min(options.targetTempo,bpm+options.increase)
   }
   if(previous!==queue[index])bpm=options.startTempo
   return index<queue.length
  }
 }
}
export function configure(dialog,info,saved,available,today,submit){
 const form=dialog.querySelector('form'),grid=form.querySelector('.roundFields')
 grid.replaceChildren()
 form.querySelector('h2').textContent=[info.book,info.exercise||info.pieceNumber,info.title].filter(Boolean).join(' · ')
 form.querySelector('.objective').textContent=[info.category,info.technique,info.targetFingers&&'Fingers '+info.targetFingers,info.difficulty&&'Difficulty '+info.difficulty,info.practiceNotes].filter(Boolean).join(' · ')
 form.querySelector('.today').textContent='Today on this score · '+Object.keys(hands).map(k=>hands[k]+' '+today.filter(t=>t.hand===k).length).join(' / ')
 const values=settings(info,saved,available)
 for(const [key,[title,min,max]] of Object.entries(limits)){
  const label=document.createElement('label'),input=document.createElement('input')
  Object.assign(input,{type:'number',name:key,min,max,value:values[key],required:true,disabled:!!hands[key]&&!available(key)})
  label.append(title,input)
  grid.append(label)
 }
 const error=form.querySelector('[role=alert]')
 error.textContent=''
 form.onsubmit=e=>{
  e.preventDefault()
  const options=Object.fromEntries(Object.keys(limits).map(k=>[k,+form.elements.namedItem(k).value]))
  if(!options.rh&&!options.lh&&!options.both){error.textContent='Choose at least one repetition for a playable hand.';return}
  if(options.startTempo>options.targetTempo){error.textContent='Target BPM must be at least the starting BPM.';return}
  dialog.close()
  submit(options)
 }
 dialog.showModal()
}

const ns='urn:piano-adventures:fingering'
export const sourceOf=mark=>mark.getAttributeNS(ns,'source')||mark.getAttribute('data-source')||'printed'
export function fingerEditor(cell,event,editable,save){
 const note=event.node,marks=[...note.querySelectorAll('technical > fingering')]
 if(!editable&&!marks.length)return
 for(const mark of marks.length?marks:[null]){
  const pick=document.createElement('select')
  pick.setAttribute('aria-label','Fingering for '+event.pitches[0]+' at beat '+(event.beat+1))
  pick.add(new Option('No finger',''))
  for(const [source,label] of [['printed','Printed'],['ai','AI'],['manual','My edit']]){
   for(let n=1;n<=5;n++)pick.add(new Option(label+' '+n,source+n))
  }
  if(mark){
   const value=sourceOf(mark)+mark.textContent.trim()
   pick.value=value
   if(pick.selectedIndex<0)pick.add(new Option(mark.textContent,value,true,true))
  }
  pick.disabled=!editable
  pick.onchange=()=>{
   if(!pick.value){
    const tech=mark.parentElement,notations=tech.parentElement
    mark.remove()
    if(!note.querySelector('technical > fingering'))note.append(note.ownerDocument.createComment('pa:no-fingering'))
    if(!tech.children.length)tech.remove()
    if(!notations.children.length)notations.remove()
   }else{
    function child(parent,name){
     return parent.querySelector(':scope > '+name)||parent.appendChild(note.ownerDocument.createElementNS(note.namespaceURI,name))
    }
    const target=mark||child(child(child(note,'notations'),'technical'),'fingering')
    const source=pick.value.slice(0,-1)
    target.textContent=pick.value.at(-1)
    target.removeAttribute('data-source')
    target.removeAttributeNS(ns,'source')
    if(source!=='printed')target.setAttributeNS(ns,'pa:source',source)
   }
   save()
  }
  cell.append(pick)
 }
}
