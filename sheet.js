import {sourceOf} from './exercises.js'
// Score-only decorations share the practice renderer's attack IDs and geometry.
const ns='http://www.w3.org/2000/svg'
function add(parent,name,attrs,text){
 const node=document.createElementNS(ns,name)
 for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v)
 if(text!=null)node.textContent=text
 parent.append(node)
 return node
}
const line=(g,x1,y1,x2,y2,stroke,width=1.5)=>add(g,'line',{x1,y1,x2,y2,stroke,'stroke-width':width})
const get=(n,k)=>n.querySelector(k)?.textContent.trim()
export const depth=e=>({eighth:1,'16th':2,'32nd':3,'64th':4})[get(e.node,'type')]||
 (e.duration<=.125?3:e.duration<=.25?2:e.duration<1?1:0)
const beam=(e,i)=>get(e.node,'beam[number="'+i+'"]')||(i===1?get(e.node,'beam:not([number])'):null)

export function sheetGroups(m,staff){
 const voices=new Map(),groups=[]
 for(const e of m[staff]){
  if(e.markGroup?.[0]&&e.markGroup[0]!==e)continue
  const voice=e.voice||get(e.node,'voice')||'1'
  if(!voices.has(voice))voices.set(voice,[])
  voices.get(voice).push(e)
 }
 const [num,unit]=m.timeSignature.split('/').map(Number)
 const pulse=unit===8&&num%3===0&&num>3?1.5:unit===8&&num===3?1.5:unit===8?1:4/unit
 for(const notes of voices.values()){
  let group=[]
  const flush=()=>{if(group.length)groups.push(group);group=[]}
  for(const e of notes.sort((a,b)=>a.beat-b.beat)){
   if(e.rest||!depth(e)){flush();continue}
   const prev=group.at(-1),tag=beam(e,1)
   if(prev&&(tag==='begin'||Math.abs(e.beat-prev.beat-prev.duration)>.001||
      (!tag&&(beam(prev,1)||Math.floor(e.beat/pulse)!==Math.floor(prev.beat/pulse)))))flush()
   group.push(e)
   if(tag==='end')flush()
  }
  flush()
 }
 return groups
}

export function engrave(svg,piece,anchors,layout){
 const g=add(svg,'g',{'pointer-events':'none',class:'beaming'})
 for(const m of piece.measures)for(const staff of ['rh','lh']){
  for(const group of sheetGroups(m,staff)){
   const points=group.map(e=>anchors.get(e))
   if(points.some(p=>!p))continue
   const stem=get(group[0].node,'stem')
   const up=stem==='up'||(stem!=='down'&&points.reduce((s,p)=>s+p.y-p.staffTopY,0)>22*points.length)
   const dir=up?-1:1
   const dx=up?5.8:-5.8
   const start=points[0],end=points.at(-1)
   const slope=Math.max(-.18,Math.min(.18,(end.y-start.y)/Math.max(1,end.x-start.x)*.45))
   const offsets=points.map((p,i)=>{
    const ys=group[i].markGroup.map(e=>anchors.get(e).y)
    return {base:up?Math.max(...ys):Math.min(...ys),outer:up?Math.min(...ys):Math.max(...ys)}
   })
   const base=dir*Math.max(...points.map((p,i)=>dir*(offsets[i].outer-slope*(p.x-start.x))+30+Math.max(0,depth(group[i])-2)*6))
   const y=x=>base+slope*(x-start.x-dx)
   for(const [i,p] of points.entries()){
    const e=group[i],x=p.x+dx,top=y(x)
    const node=layout.noteElements.get(e.id)
    for(const member of e.markGroup)Object.assign(anchors.get(member),{stemUp:up,stemEnd:top})
    line(node,x,offsets[i].base,x,top,p.fill,1.6)
    for(let level=1;level<=depth(e);level++){
     const shift=-dir*(level-1)*7
     if(points.length===1){
      add(node,'path',{d:`M${x} ${top+shift} q12 ${-dir*8} 5 ${-dir*17} q3 ${dir*8} -5 ${dir*12}Z`,fill:p.fill})
      continue
     }
     const tag=beam(e,level)
     const next=group[i+1],prev=group[i-1]
     const right=next&&depth(next)>=level&&tag!=='end'&&!tag?.includes('hook')&&beam(next,level)!=='begin'
     const left=prev&&depth(prev)>=level&&tag!=='begin'&&!tag?.includes('hook')&&beam(prev,level)!=='end'
     if(!right&&left)continue
     const x2=right?points[i+1].x+dx:x+(tag==='backward hook'||!next?-9:9)
     const bar=line(g,x,top+shift,x2,y(x2)+shift,p.fill,4.5)
     bar.setAttribute('data-beam',level)
    }
   }
  }
 }
}

export function directions(piece){
 const list=[]
 let div=1
 for(const m of piece.measures){
  let cursor=0
  for(const n of m.bar.children){
   if(n.localName==='attributes')div=Number(get(n,'divisions'))||div
   if(n.localName==='direction'){
    const beat=cursor+(Number(get(n,'offset'))||0)/div
    for(const t of n.querySelectorAll('direction-type > *')){
     const kind=t.localName
     if(!['words','wedge','pedal','dynamics'].includes(kind))continue
     const value=kind==='dynamics'?t.firstElementChild?.localName:kind==='words'?t.textContent.trim():t.getAttribute('type')
     if(value)list.push({kind,value,at:m.at+beat,number:t.getAttribute('number')||'1',staff:get(n,'staff')||'1',side:n.getAttribute('placement')})
    }
   }
   if(['note','backup','forward'].includes(n.localName)&&!n.querySelector('chord,grace'))
    cursor+=(n.localName==='backup'?-1:1)*Number(get(n,'duration')||0)/div
  }
 }
 return list.sort((a,b)=>a.at-b.at)
}

export function details(svg,piece,anchors,layout,locate,printed=true,showFingers=true){
 const ink='#253345',g=add(svg,'g',{'pointer-events':'none',class:'score-details'})
 const text=(kind,x,y,value,size,attrs={})=>add(g,'text',{'data-symbol':kind,x,y,fill:ink,'font-size':size,
  'font-weight':600,'paint-order':'stroke',stroke:'white','stroke-width':2.5,...attrs},value)
 const fingers=new Map(),columns=new Map()
 const column=p=>[p.sys,p.x,p.staffTopY].join('/')
 for(const p of anchors.values()){
  if(!columns.has(column(p)))columns.set(column(p),[])
  columns.get(column(p)).push(p)
 }
 for(const [e,p] of anchors){
  if(showFingers)for(const mark of e.node.querySelectorAll('technical > fingering')){
   const above=(mark.getAttribute('placement')||(e.hand==='rh'?'above':'below'))==='above'
   const key=[p.sys,p.x,e.staff,above].join('/')
   if(!fingers.has(key))fingers.set(key,[])
   fingers.get(key).push({p,above,id:e.id,source:sourceOf(mark),value:mark.textContent.trim()})
  }
 }
 for(const entries of fingers.values()){
  const {p,above}=entries[0],sign=above?-1:1
  const neighbors=columns.get(column(p))
  const start=Math.max(...neighbors.map(q=>Math.max(sign*q.y+13,sign*(q[above?'above':'below']??q.y)+7,
   q.stemUp===above&&!q.whole?sign*(q.stemEnd??q.y+sign*30)+9:-Infinity)),sign*(above?p.staffTopY:p.staffTopY+44)+11)
  entries.sort((a,b)=>sign*(a.p.y-b.p.y)).forEach(({value,id,source},i)=>{
   const y=sign*(start+i*13)
   const ai=source==='ai'
   text('fingering',p.x,y+4,ai?'AI '+value:value+(source==='manual'?'*':''),ai?11:13,
    {'text-anchor':'middle','data-finger':id,fill:ai?'#7544ba':ink})
   for(const q of neighbors)q[above?'above':'below']=y+sign*9
  })
 }
 if(!printed)return
 const marks=directions(piece),open=new Map(),occupied=new Map()
 const pos=at=>locate(Math.max(0,Math.min(at,piece.end-.000001)))
 const level=(i,t)=>{
  const row=layout.systems[i]
  if(t.kind==='pedal')return row.bassTopY+104
  if(t.side==='above'&&t.staff!=='2')return row.trebleTopY-64
  if(t.staff==='2'&&t.side==='below')return row.bassTopY+82
  return row.trebleTopY+100
 }
 const span=(a,b)=>{
  const first=pos(a.at),last=pos(b.at)
  for(let i=first.i;i<=last.i;i++){
   const x=i===first.i?first.x:layout.measures.find(m=>m.systemIndex===i).noteStartX-8
   const end=i===last.i?last.x:layout.width-25
   if(end-x<4)continue
   const y=level(i,a)+(a.kind==='wedge'?17:0)
   const section=add(g,'g',{'data-symbol':a.kind})
   if(a.kind==='wedge'){
    const grow=a.value==='crescendo',len=last.i-first.i+1
    const l=6*(i-first.i)/len,r=6*(i-first.i+1)/len
    for(const s of [-1,1])line(section,x,y+s*(grow?l:6-l),end,y+s*(grow?r:6-r),ink)
   }else{
    line(section,x,y,end,y,ink)
    if(i===first.i)line(section,x,y-7,x,y,ink)
    if(i===last.i)line(section,end,y,end,y-7,ink)
   }
  }
 }
 for(const t of marks){
  const {i,x}=pos(t.at),y=level(i,t)
  if(['wedge','pedal'].includes(t.kind)){
   const key=t.kind+':'+t.number
   if(t.value==='continue')continue
   if(open.has(key)){span(open.get(key),t);open.delete(key)}
   if(!['stop','discontinue'].includes(t.value))open.set(key,t)
   if(t.kind==='pedal'&&['start','resume','sostenuto'].includes(t.value))text('pedal',x,y-10,'Ped.',14,{'font-style':'italic'})
  }else{
   const dyn=t.kind==='dynamics',key=i+':'+y
   const left=Math.max(x-6,occupied.get(key)||0)
   text(t.kind,left,y+5,t.value,dyn?21:14,{'font-family':'Georgia,serif','font-style':'italic'})
   occupied.set(key,left+t.value.length*(dyn?12:8)+6)
  }
 }
 for(const a of open.values())if(a.kind==='pedal')span(a,{at:piece.end})
}
