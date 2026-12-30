import {rankIcon} from './rank-icon.js'
import {modes,best,badge} from './routine.js'
import {sharePiece} from './sharing.js'
import {fields,details,matches,multi,split,clean,fold,statuses,metadata,parseCatalogue,suggestion} from './catalogue.js'
import {readScore} from './score.js'
import {renderScore} from './score-renderer.js'
import {label} from './verification.js'
const $=id=>document.getElementById(id)
function add(node,tag,value='',cls=''){
 const n=document.createElement(tag)
 n.textContent=value;n.className=cls;node.append(n);return n
}
function button(node,title,fn,cls=''){
 const b=add(node,'button',title,cls)
 b.type='button';b.onclick=fn;return b
}
const compare=(a,b)=>String(a).localeCompare(String(b),'en',{numeric:true,sensitivity:'base'})
const unique=values=>[...new Set(values.flat().filter(Boolean))].sort(compare)
const shortDate=t=>new Date(t).toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric'})
const choices={status:statuses,examBoard:['AMEB','ABRSM','Trinity'],grade:['Preliminary','Initial',...Array.from({length:8},(_,i)=>'Grade '+(i+1)),'Certificate','Diploma','Ungraded'],list:['A','B','C','D'],category:['Examination','Technical','Sight-reading','Leisure','Concert']}
const evidence={printed:'Printed score',research:'Online reference',estimated:'AI estimate'}
const storage='pa-catalogue-1'
export function savedCatalogue(){
 try{return parseCatalogue(JSON.parse(localStorage.getItem(storage)))}catch{return []}
}
export function applyCatalogue(item){
 const extra=suggestion(item,savedCatalogue())
 if(extra)item.library=extra.library
}
const previewCache=new WeakMap()
function preview(node,piece){
 if(!node.isConnected)return
 try{
  if(!previewCache.has(piece)){
   const p=readScore(piece.xml)
   p.measures=p.measures.slice(0,2)
   p.curves=p.curves.filter(c=>c.to.i<2)
   const svg=document.createElementNS('http://www.w3.org/2000/svg','svg')
   const layout=renderScore(svg,p,{containerWidth:660,showLabels:false})
   const sys=layout.systems[0]
   svg.setAttribute('viewBox',[0,sys.yTop,layout.width,sys.height].join(' '))
   svg.setAttribute('aria-hidden','true')
   previewCache.set(piece,svg)
  }
  node.replaceChildren(previewCache.get(piece).cloneNode(true))
 }catch{node.hidden=true}
}
export function makeShelf({list,save,open,history,versions,remove,notify}){
 let rows=[],visible=[],scope='all',selected=new Set(),layout='grid',saving=false
 const picks={},panel=$('organise'),body=$('organiseBody'),done=$('organiseSave')
 const scopes={all:'All pieces',favourite:'Favourites',learning:'Learning',recent:'Recent',pinned:'Pinned',empty:'Uncategorised'}
 const fits=({b,d},s)=>s==='all'||s==='recent'&&d.last||s==='learning'&&['Learning','Developing','Polishing'].includes(d.status)||s==='empty'&&!d.grade&&!d.book&&!d.category||b[s]===true
 const observer=new IntersectionObserver(entries=>{
  for(const e of entries)if(e.isIntersecting){observer.unobserve(e.target);preview(e.target,e.target.piece)}
 })
 function refresh(){
  rows=list().map(b=>({b,d:details(b)}))
  selected=new Set([...selected].filter(id=>rows.some(x=>x.b.id===id)))
  for(const [key,pick] of Object.entries(picks)){
   const v=pick.value
   pick.replaceChildren(new Option('All · '+fields[key],''))
   for(const value of unique(rows.map(r=>r.d[key])))pick.add(new Option(key==='list'?'List '+value:value,value))
   pick.value=v;if(pick.selectedIndex<0)pick.selectedIndex=0
  }
  const tabs=$('shelfTabs');tabs.replaceChildren()
  for(const [k,title] of Object.entries(scopes)){
   const count=rows.filter(r=>fits(r,k)).length
   const btn=button(tabs,title+' '+(k==='recent'?Math.min(count,10):count),()=>{scope=k;refresh()})
   btn.setAttribute('aria-pressed',String(scope===k))
  }
  draw()
 }
 function reset(){
  scope='all';$('findPiece').value='';$('shelfSort').value='title'
  for(const pick of Object.values(picks))pick.value=''
  selected.clear();refresh()
 }
 for(const k of ['examBoard','grade','book','series','list','composer','category','collections','status','tags']){
  const pick=add($('shelfFilters'),'select')
  pick.setAttribute('aria-label',fields[k]);pick.id='filter-'+k
  picks[k]=pick;pick.onchange=draw
 }
 function selection(){
  $('bulkEdit').disabled=!selected.size
  $('bulkEdit').textContent='Edit selected ('+selected.size+')'
  $('unselect').hidden=!selected.size
  $('selectShown').checked=visible.length>0&&visible.every(x=>selected.has(x.b.id))
  $('selectShown').indeterminate=!$('selectShown').checked&&visible.some(x=>selected.has(x.b.id))
 }
 function draw(){
  const search=$('findPiece').value,order=$('shelfSort').value
  const filters=Object.entries(picks).filter(([,p])=>p.value)
  $('filterLabel').textContent='Filters'+(filters.length?' ('+filters.length+')':'')
  visible=rows.filter(r=>fits(r,scope)&&matches(r.d,search)&&filters.every(([k,p])=>multi(k)?r.d[k].includes(p.value):r.d[k]===p.value))
  if(scope==='recent')visible=visible.sort((a,b)=>b.d.last-a.d.last).slice(0,10)
  visible.sort((a,b)=>{
   const key=scope==='recent'&&order==='title'?'last':order
   const x=key==='added'?a.b.added:a.d[key],y=key==='added'?b.b.added:b.d[key]
   const grade=v=>['initial','preliminary'].includes(fold(v))?0:/^grade \d+$/i.test(v)?Number(v.slice(6)):100
   const diff=['added','last','best'].includes(key)?(y??-1)-(x??-1):key==='grade'?grade(x)-grade(y):compare(x||'￿',y||'￿')
   return diff||(['grade','book'].includes(key)&&compare([a.d.book,a.d.list,a.d.pieceNumber],[b.d.book,b.d.list,b.d.pieceNumber]))||compare(a.d.title,b.d.title)
  })
  const host=$('books');observer.disconnect();host.replaceChildren()
  host.classList.toggle('compact',layout==='list')
  $('shelfCount').textContent=visible.length+' of '+rows.length
  $('selectShown').disabled=!visible.length
  selection()
  const cont=$('resumeShelf');cont.replaceChildren()
  if(!search&&!filters.length&&scope==='all'){
   const recent=rows.filter(r=>r.d.last&&r.d.status!=='Archived').sort((a,b)=>b.d.last-a.d.last).slice(0,3)
   if(recent.length)add(cont,'b','Continue practising')
   for(const {b,d} of recent)button(cont,d.title,()=>open(b))
  }
  if(!visible.length){
   const empty=add(host,'div','No matching pieces. ','emptyShelf')
   button(empty,'Show all',reset)
  }
  for(const {b,d} of visible){
   const card=add(host,'article','','book card')
   const head=add(card,'div','','shelfHead')
   const box=add(head,'input');box.type='checkbox';box.checked=selected.has(b.id)
   box.setAttribute('aria-label','Select '+d.title)
   box.onchange=()=>{if(box.checked)selected.add(b.id);else selected.delete(b.id);selection()}
   add(head,'span',d.grade||'No grade','gradeChip')
   const toggle=(key,title,txt)=>{
    const btn=button(head,txt,async()=>{
     try{await save([{old:b,item:{...b,[key]:!b[key]}}]);refresh()}catch(e){notify(e.message)}
    })
    btn.setAttribute('aria-label',title+' '+d.title);btn.title=title
    btn.setAttribute('aria-pressed',String(!!b[key]))
   }
   toggle('pinned','Pin in Studio',b.pinned?'Pinned':'Pin')
   toggle('favourite','Favourite',b.favourite?'★':'☆')
   if(layout==='grid'){
    const tile=add(card,'div','','scoreTile');tile.piece=b;observer.observe(tile)
   }
   const info=add(card,'div','','shelfInfo')
   add(info,'h3',d.title)
   if(d.composer)add(info,'div',d.composer,'byline')
   const publication=[d.examBoard,d.book,d.series].filter((s,i)=>s&&(i===1||!fold(d.book).includes(fold(s))))
   const slot=[d.list?'List '+d.list:'',d.pieceNumber?'No. '+d.pieceNumber:''].filter(Boolean).join(' ')
   add(info,'p',[...publication,slot,d.category].filter(Boolean).join(' · ')||b.primary)
   const badges=add(info,'div','','shelfBadges')
   add(badges,'span',d.status)
   add(badges,'span',b.report?'Score · '+label(b):label(b),'badge '+(b.edited?'edited':b.report?.status||'raw'))
   for(const tag of [...d.collections,...d.tags].slice(0,4))add(badges,'span',tag)
   const stats=add(info,'p',[d.last?'Last '+shortDate(d.last):'',d.best!=null?'Best '+d.best+'%':'',b.bpm+' bpm'].filter(Boolean).join(' · '))
   stats.title='Best full-piece accuracy with both hands on this score revision'
   const records=Object.keys(modes).map(mode=>{
    const rank=best(b,{mode,hand:'both',bars:''})
    return rank?{mode,rank}:null
   }).filter(Boolean)
   if(records.length){
    const panel=add(info,'div','','pieceRanks')
    add(panel,'b','Full piece · Both hands')
    for(const {mode,rank} of records)rankIcon(add(panel,'div',modes[mode]+' · '+badge(rank)),mode,rank.name)
   }
   const actions=add(card,'div','','shelfActions')
   button(actions,'Open studio',()=>open(b),'primary')
   button(actions,'Details',()=>edit([b]))
   button(actions,'History',()=>history(b))
   button(actions,'Review',()=>open(b,'review'))
   button(actions,'Share',()=>sharePiece(b))
   if(b.versions?.length)button(actions,'Versions',()=>versions(b))
   if(b.id!=='demo')button(actions,'Remove',()=>remove(b))
  }
 }
 $('selectShown').onchange=e=>{for(const {b} of visible)if(e.target.checked)selected.add(b.id);else selected.delete(b.id);draw()}
 $('unselect').onclick=()=>{selected.clear();draw()}
 $('findPiece').oninput=draw;$('shelfSort').onchange=draw
 $('resetShelf').onclick=reset
 $('shelfView').onclick=()=>{layout=layout==='grid'?'list':'grid';$('shelfView').textContent=layout==='grid'?'List view':'Grid view';draw()}
 $('bulkEdit').onclick=()=>edit(list().filter(b=>selected.has(b.id)),true)
 function show(title,action){
  $('organiseTitle').textContent=title;body.replaceChildren();$('organiseError').textContent=''
  done.hidden=false;done.textContent=action
  panel.showModal();panel.scrollTop=0
 }
 $('organiseClose').onclick=()=>panel.close()
 panel.oncancel=e=>{if(saving)e.preventDefault()}
 async function commit(changes,after){
  if(saving)return
  saving=done.disabled=$('organiseClose').disabled=true
  try{
   if(changes.length)await save(changes)
   after?.();panel.close();selected.clear();refresh()
  }catch(e){$('organiseError').textContent=e.message}
  finally{saving=done.disabled=$('organiseClose').disabled=false}
 }
 function edit(entries,bulk=false){
  const b=entries[0],d=details(b),controls={}
  show(bulk?'Edit '+entries.length+' selected pieces':'Piece details','Save changes')
  add(body,'p',bulk?'Only filled fields change. Tags and collections are added to the existing ones.':'Edits are local and override imported details. Use commas for tags and collections.')
  const form=add(body,'div','','metaGrid')
  for(const [k,name] of Object.entries(fields)){
   if(bulk&&['title','pieceNumber'].includes(k))continue
   const lab=add(form,'label',name)
   const input=add(lab,k==='practiceNotes'?'textarea':'input')
   input.id='meta-'+k;input.maxLength=1000
   input.value=bulk?'':multi(k)?d[k].join(', '):d[k]||''
   if(bulk)input.placeholder='Keep existing'
   if(!bulk&&Object.hasOwn(b.custom||{},k))add(lab,'small','Local edit')
   const options=unique([...(choices[k]||[]),...rows.map(r=>r.d[k])])
   if(options.length&&k!=='practiceNotes'){
    const dl=add(lab,'datalist');dl.id='values-'+k;input.setAttribute('list',dl.id)
    for(const v of options)dl.append(new Option(v,v))
   }
   controls[k]={input,initial:input.value}
  }
  if(!bulk){
   const score=readScore(b.xml)
   add(body,'h3','Score and sources')
   add(body,'p',[b.title,score.keySignature,score.meters.join(' / '),score.measures.length+' bars',b.added?'Added '+shortDate(b.added):''].filter(Boolean).join(' · '))
   const sources=metadata(b.library).sources
   if(b.filename)add(body,'p','Imported from '+b.filename)
   for(const s of sources){
    const line=add(body,'p',evidence[s.type]+' · '+s.fields.map(k=>fields[k]).join(', ')+' — '+s.note+' ')
    if(s.url){const a=add(line,'a','Source');a.href=s.url;a.target='_blank';a.rel='noopener noreferrer'}
   }
   add(body,'p','References describe imported details. A field without evidence is unconfirmed. Score verification is separate.')
   if(Object.keys(b.custom||{}).length)button(body,'Reset local details',()=>{
    if(confirm('Restore imported details and remove local tags, status and collection assignments for this piece?'))commit([{old:b,item:{...b,custom:{}}}])
   })
  }
  done.onclick=()=>{
   const changes=[]
   for(const old of entries){
    const custom={...old.custom}
    for(const [k,{input,initial}] of Object.entries(controls)){
     const v=input.value.trim()
     if(v===initial||bulk&&!v)continue
     custom[k]=multi(k)?split([...(bulk?details(old)[k]:[]),...split(v)]):v
    }
    changes.push({old,item:{...old,custom:clean(custom,true)}})
   }
   commit(changes)
  }
 }
 $('catalogueBtn').onclick=()=>$('catalogueFile').click()
 $('catalogueFile').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return
  try{
   const catalogue=parseCatalogue(JSON.parse(await file.text()))
   show('Import catalogue','Save catalogue')
   add(body,'p',catalogue.length+(catalogue.length===1?' entry.':' entries.')+' Only empty fields in compatible matches are filled. This catalogue joins saved catalogues for future imports.')
   const combined=new Map()
   for(const entry of [...savedCatalogue(),...catalogue]){
    const key=['title','composer','examBoard','syllabus','book','series','grade','list','pieceNumber'].map(k=>fold(entry[k])).join('|')
    combined.set(key,entry)
   }
   const all=[...combined.values()]
   const updates=[]
   for(const old of list()){
    const match=suggestion(old,catalogue)
    if(!match)continue
    const line=add(body,'label','','catalogueLine')
    const check=add(line,'input');check.type='checkbox';check.checked=true
    line.append(old.title+' · '+match.missing.map(k=>fields[k]+' · '+match.library[k]).join(' · '))
    updates.push({check,old,item:{...old,library:match.library}})
   }
   if(!updates.length)add(body,'p','No current pieces need details. You can still save the catalogue for future imports.')
   done.onclick=()=>commit(updates.filter(x=>x.check.checked),()=>{localStorage.setItem(storage,JSON.stringify({format:'piano-adventures/catalogue-1',pieces:all}));notify('Catalogue saved')})
  }catch(err){notify(err.message)}
 }
 return refresh
}
