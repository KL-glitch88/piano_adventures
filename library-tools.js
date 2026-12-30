import {metadata,fields as names,fold} from './catalogue.js'
import {sourceOf} from './exercises.js'
import {mergeMetadata,titleParts} from './catalogue.js'
import {readScore} from './score.js'
import {barLabel} from './bar-selection.js'
import {label} from './verification.js'
import {createBackup,readBackup,applyPreferences} from './backup.js'

const $=id=>document.getElementById(id)
const normal=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
function samePiece(a,b){
 const left=titleParts(a.title),right=titleParts(b.title)
 return a.xml===b.xml||a.original===b.xml||normal(a.title)===normal(b.title)||
  normal(left.title)===normal(right.title)&&(!left.list||!right.list||left.list===right.list&&left.pieceNumber===right.pieceNumber)
}
const attempts=b=>(b.takes?.length||0)+(b.earlier?.length??(b.takes?0:b.history.length))
const countLabel=b=>attempts(b)+(attempts(b)===1?' attempt':' attempts')
const date=t=>new Date(t).toLocaleString('en-AU')
const add=(parent,tag,text)=>{
 const node=document.createElement(tag)
 node.textContent=text
 parent.append(node)
 return node
}
export function updatePiece(old,incoming){
 const {versions=[],takes,earlier,history,id,bpm,routine,...current}=old
 const revision=old.revision||1
 const saved={...current,revision,savedAt:Date.now()}
 const result={...incoming,...mergeMetadata(old,incoming),id,bpm,routine,takes,earlier,history,revision:revision+1,versions:[saved,...versions]}
 if(!incoming.savedAt&&!result.pdf&&old.pdf){
  result.pdf=old.pdf
  result.pages=old.pages
 }
 delete result.savedAt
 return result
}
// Match individual attacks, never copy note bodies or replace a local correction.
function attackKey(e){
 return JSON.stringify([e.i,e.staff,e.hand,e.beat,e.duration,e.pitches[0],
  e.node.querySelector('voice')?.textContent.trim()||'1',e.stop,e.start])
}
const digit='technical > fingering'
function uniqueNotes(score){
 const notes=new Map()
 for(const e of score.notes){
  const key=attackKey(e)
  notes.set(key,notes.has(key)?null:e.node)
 }
 return notes
}
function notation(doc){
 return new XMLSerializer().serializeToString(doc).replace(/>\s+</g,'><').replace(/\s+xmlns:\w+="urn:piano-adventures:fingering"/g,'')
}
export function previewUpgrade(old,incoming){
 if(incoming.report?.status!=='verified')return {reason:'Use a verified ZIP for a guidance upgrade.'}
 const current=readScore(old.xml),next=readScore(incoming.xml)
 if(current.measures.length!==next.measures.length||current.measures.some((m,i)=>m.timeSignature!==next.measures[i].timeSignature))
  return {reason:'Bar counts or meters differ. Guidance upgrade unavailable.'}
 const prior=metadata(old.library),fresh=metadata(incoming.library)
 for(const k of ['pieceNumber','exercise','composer']){
  if(prior[k]&&fresh[k]&&fold(prior[k])!==fold(fresh[k]))return {reason:'Conflicting '+k+'. Check the selected piece.'}
 }
 const fields=Object.keys(fresh).filter(k=>k!=='sources'&&!prior[k]?.length&&!Object.hasOwn(old.custom||{},k))
 const sources=fresh.sources.map(s=>({...s,fields:s.fields.filter(k=>fields.includes(k))})).filter(s=>s.fields.length)
 const library={...prior,...Object.fromEntries(fields.map(k=>[k,fresh[k]])),sources:[...prior.sources,...sources]}
 const baseline=old.original&&old.original!==old.xml?uniqueNotes(readScore(old.original)):new Map()
 const targets=uniqueNotes(current)
 let added=0,matched=0
 for(const [key,note] of uniqueNotes(next)){
  const target=targets.get(key)
  if(!note||!target)continue
  matched++
  if(target.querySelector(digit)||baseline.get(key)?.querySelector(digit)||
     [...target.childNodes].some(n=>n.nodeType===8&&n.data==='pa:no-fingering'))continue
  const marks=[...note.querySelectorAll(digit)]
  if(!marks.length||marks.some(m=>!/^\s*[1-5]\s*$/.test(m.textContent)))continue
  const child=(parent,name)=>parent.querySelector(':scope > '+name)||parent.appendChild(current.doc.createElementNS(target.namespaceURI,name))
  const tech=child(child(target,'notations'),'technical')
  for(const mark of marks){
   const copy=current.doc.createElementNS(target.namespaceURI,'fingering')
   copy.textContent=mark.textContent.trim()
   for(const attr of ['placement','alternate','substitution'])if(mark.hasAttribute(attr))copy.setAttribute(attr,mark.getAttribute(attr))
   const source=sourceOf(mark)
   if(source!=='printed')copy.setAttributeNS('urn:piano-adventures:fingering','pa:source',source==='ai'?'ai':'manual')
   tech.append(copy)
   added++
  }
 }
 if(!matched||matched<Math.max(current.notes.length,next.notes.length)*.8)return {reason:'Too few matching notes for a guidance upgrade.'}
 if(!fields.length&&!added)return {reason:'No missing details or matching fingerings to add.'}
 const item={...old,library}
 if(added){
  const exact=!old.edited&&notation(current.doc)===notation(next.doc)
  item.xml=exact?incoming.xml:new XMLSerializer().serializeToString(current.doc)
  if(exact){item.report=incoming.report;item.original=item.xml;item.primary=incoming.primary}
  else{item.edited=true;item.original??=old.xml}
 }
 // Keep the scoring revision so earlier takes still count towards progress.
 const {versions=[],takes,earlier,history,id,bpm,routine,...snapshot}=old
 item.revision=old.revision||1
 item.versions=[{...snapshot,revision:item.revision,savedAt:Date.now()},...versions]
 return {item,summary:[fields.length?'Add '+fields.map(k=>names[k]).join(', '):'',added?'Add '+added+' fingerings':''].filter(Boolean).join(' · ')}
}
function difference(old,item){
 if(old.xml===item.xml)return 'Identical MusicXML. Check the PDF and review status before updating.'
 const left=readScore(old.xml).measures,right=readScore(item.xml).measures
 const changed=[]
 const xml=new XMLSerializer()
 const content=m=>m?xml.serializeToString(m.bar).replace(/>\s+</g,'><'):''
 for(let i=0;i<Math.max(left.length,right.length);i++)
  if(content(left[i])!==content(right[i]))changed.push(i)
 return changed.length?'Changed bars '+barLabel(changed)+' · '+left.length+' → '+right.length+' bars':'Only document metadata or formatting differs.'
}
// All selected records commit together. Never replace a newer edit or take
// made in another tab while this import was being previewed.
export function commitBooks(db,rows){
 if(!db)throw Error('Local storage unavailable. Enable site storage and try again.')
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('pieces','readwrite'),store=tx.objectStore('pieces')
  let error
  tx.oncomplete=resolve
  tx.onabort=()=>reject(error||Error('Could not save. Check device storage and retry. No pieces were changed.'))
  try{
   for(const {item,old} of rows){
    if(!old){store.add(item);continue}
    const req=store.get(old.id)
    req.onsuccess=()=>{
     const prior=req.result
     if((!prior&&old.id!=='demo')||(prior&&JSON.stringify(prior)!==JSON.stringify(old))){
      error=Error('Library changed in another tab. Reload before updating.');tx.abort();return
     }
     try{store.put(item)}catch(e){error=e;tx.abort()}
    }
   }
  }catch(e){error=e;tx.abort()}
 })
}

export function setupLibrary({list,parse,save,notify}){
 const box=$('transfer'),panel=$('transferRows'),message=$('transferMessage'),apply=$('applyTransfer')
 let busy=false
 function show(title,info){
  $('transferTitle').textContent=title
  message.textContent=info
  panel.replaceChildren()
  $('transferError').textContent=''
  apply.hidden=true;apply.onclick=null
  if(!box.open)box.showModal()
  box.scrollTop=0
 }
 function lock(value){
  busy=value
  for(const id of ['closeTransfer','applyTransfer','cancel','submit','files','pdfLayout'])$(id).disabled=value
  for(const el of panel.querySelectorAll('select,input'))el.disabled=value
 }
 for(const dialog of [box,$('modal')])dialog.oncancel=e=>{if(busy)e.preventDefault()}
 $('closeTransfer').onclick=()=>box.close()
 box.onclose=()=>{panel.replaceChildren();apply.onclick=null}
 async function run(task){
  lock(true)
  try{await task()}catch(err){
   const target=box.open?'transferError':'error'
   $(target).textContent=err.message||'Unable to read the selected file.'
   if(box.open&&apply.hidden)message.textContent='No library changes were made.'
  }finally{lock(false)}
 }
 function action(text,fn){
  apply.hidden=false;apply.textContent=text
  apply.onclick=()=>run(async()=>{$('transferError').textContent='';await fn()})
 }
 function card(title,info){
  const row=add(panel,'article','')
  add(row,'b',title);add(row,'p',info)
  return row
 }
 function choose(row,options){
  const pick=add(row,'select','')
  pick.setAttribute('aria-label','Action for '+row.firstChild.textContent)
  for(const [value,text] of options)pick.add(new Option(text,value))
  return pick
 }
 const skip=['skip','Skip'],copy=['copy','Import as new']
 $('modal').addEventListener('close',()=>{$('files').value=''})
 $('cancel').onclick=()=>$('modal').close()
 $('files').onchange=()=>{
  const files=[...$('files').files]
  $('picked').textContent=files.length>3?files.length+' files selected':files.map(f=>f.name).join(' · ')
  $('error').textContent=''
 }
 $('form').onsubmit=e=>{
  e.preventDefault()
  run(async()=>{
   const files=[...$('files').files],zips=files.filter(f=>/\.zip$/i.test(f.name))
   if(zips.length&&zips.length!==files.length)throw Error('Choose score ZIPs together, or loose files for one piece, in separate imports.')
   const jobs=zips.length?zips.map(f=>[f]):[files]
   const incoming=[]
   for(const [i,job] of jobs.entries()){
    $('picked').textContent='Checking '+(i+1)+' of '+jobs.length+' · '+job[0].name
    try{
     const item=await parse(job)
     if(!item)throw Error('Comparison cancelled.')
     const matches=list().filter(b=>b.id!=='demo'&&samePiece(b,item))
     const repeated=incoming.some(x=>x.item&&samePiece(x.item,item))
     incoming.push({item,matches,repeated,name:job[0].name})
    }catch(err){
     if(jobs.length===1)throw err
     incoming.push({name:job[0].name,error:err.message||'Invalid package.'})
    }
   }
   const first=incoming[0]
   if(jobs.length===1&&!first.matches.length){
    await save([{item:first.item}],true)
    $('modal').close();return
   }
   $('modal').close()
   show(jobs.length===1?'Piece already in your library':'Review ZIP imports','Upgrade fills gaps in details and fingering while keeping your notes, edits and progress. Update replaces the score. Both keep a previous version.')
   for(const x of incoming){
    if(x.error){card(x.name,x.error).className='badFile';continue}
    const {item,matches,repeated}=x
    const row=card(item.title,x.name+' · '+label(item)+(repeated?' · Repeated in this batch':''))
    const opts=matches.length||repeated?[skip,copy]:[copy,skip]
    x.upgrades=[]
    for(const [i,b] of matches.entries()){
     const tag='Version '+(b.revision||1)+' · '+countLabel(b)+' · '+label(b)
     const prefix=matches.length>1?'Match '+(i+1)+' · ':''
     add(row,'p',prefix+tag)
     if(b.edited)add(row,'small','Your local edits will be saved in Versions before the update.')
     add(row,'small',difference(b,item)+(b.pdf&&!item.pdf?' Existing PDF retained.':''))
     const preview=previewUpgrade(b,item)
     add(row,'p',prefix+(preview.summary||preview.reason))
     if(preview.item){
      x.upgrades[i]=preview.item
      opts.push(['upgrade-'+i,'Upgrade existing piece'+(prefix?' · Match '+(i+1):'')])
     }
     opts.push([String(i),'Update '+(prefix||'existing piece')+(matches.length>1?tag:'')])
    }
    x.pick=choose(row,opts)
   }
   if(incoming.some(x=>x.item))action('Import selected',async()=>{
    const selected=[],ids=new Set()
    for(const x of incoming){
     if(!x.pick||x.pick.value==='skip')continue
     const key=x.pick.value.replace(/^upgrade-/,'')
     const old=x.matches[key]
     const upgrade=x.pick.value.startsWith('upgrade-')?x.upgrades[key]:null
     if(old&&ids.has(old.id))throw Error('Choose only one update for each existing piece.')
     if(old)ids.add(old.id)
     selected.push({item:upgrade||(old?updatePiece(old,x.item):x.item),old})
    }
    if(!selected.length)throw Error('Choose an import or update, or close to cancel.')
    await save(selected,jobs.length===1)
    box.close()
    notify(selected.length+' saved · '+ids.size+' updated · '+(jobs.length-selected.length)+' skipped')
   })
  })
 }
 $('backupBtn').onclick=()=>run(async()=>{
  show('Back up library','Preparing scores, PDFs, previous versions, history and preferences…')
  const blob=await createBackup(list(),(i,n)=>message.textContent='Packing piece '+i+' of '+n)
  const link=document.createElement('a')
  link.download='PianoAdventures_Backup_'+new Date().toISOString().replace(/[:.]/g,'-')+'.zip'
  link.href=URL.createObjectURL(blob)
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),120000)
  message.textContent='Download requested · '+list().length+' pieces · '+(blob.size/1e6).toFixed(2)+' MB. Check Downloads before clearing any data. Keep this ZIP private because it contains practice history.'
 })
 $('restoreBtn').onclick=()=>$('restoreFile').click()
 $('restoreFile').onchange=e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  run(async()=>{
   show('Restore library','Checking backup…')
   const backup=await readBackup(file,(i,n)=>message.textContent='Checking piece '+i+' of '+n)
   message.textContent=date(backup.created)+' · '+backup.items.length+' pieces. Existing music is kept. Matching pieces are skipped unless you choose a separate copy.'
   const pref=add(panel,'label','')
   const settings=add(pref,'input','');settings.type='checkbox'
   pref.append('Restore catalogue and preferences, then reload')
   const choices=backup.items.map(item=>{
    const match=list().find(b=>b.id===item.id)||list().find(b=>b.xml===item.xml||normal(b.title)===normal(item.title))
    const freshDemo=item.id==='demo'&&match?.id==='demo'&&!match.routine&&!attempts(match)&&!match.custom&&!match.favourite&&!match.pinned&&!match.edited&&!match.versions?.length&&!match.seen.length&&match.bpm===72&&match.primary==='Exercise'
    const row=card(item.title,countLabel(item)+' · '+item.versions.length+' previous versions'+(match&&!freshDemo?' · Already in library':''))
    const restore=['restore',match&&!freshDemo?'Restore as separate copy':'Restore']
    return {item,match,freshDemo,pick:choose(row,match&&!freshDemo?[skip,restore]:[restore,skip])}
   })
   action('Restore selected',async()=>{
    const selected=choices.filter(x=>x.pick.value==='restore').map(({item,match,freshDemo})=>{
     if(freshDemo)return {item,old:match}
     return {item:match?{...item,id:crypto.randomUUID()}:item}
    })
    if(!selected.length&&!settings.checked)throw Error('Select a piece or preferences to restore.')
    if(selected.length)await save(selected,false)
    box.close()
    if(settings.checked){
     try{applyPreferences(backup.settings);location.reload()}
     catch{notify('Scores saved, but preferences could not be restored.')}
    }else notify(selected.length+' restored · '+(choices.length-selected.length)+' skipped')
   })
  })
 }
 return entry=>{
  show('Previous versions',entry.title+' · Restoring creates a new revision and keeps all practice results.')
  const row=card('Choose a score version','Current revision '+entry.revision)
  const pick=choose(row,entry.versions.map((v,i)=>[i,'Version '+v.revision+' · '+date(v.savedAt)+' · '+label(v)]))
  action('Restore version',async()=>{
   const prior=entry.versions[Number(pick.value)]
   await save([{item:updatePiece(entry,{...prior,seen:prior.seen||[]}),old:entry}],true)
   box.close();notify('Earlier score restored. History retained.')
  })
 }
}
