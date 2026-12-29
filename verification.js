import {archiveEntries,unpack} from './mxl.js'

export async function bundle(files){
 const zip=files.find(f=>/\.zip$/i.test(f.name))
 if(!zip)return files
 if(files.length!==1||zip.size>128*1024*1024)throw Error('Each piece ZIP must be at most 128 MB.')
 let items
 try{items=archiveEntries(await zip.arrayBuffer())}catch{throw Error('Unreadable ZIP. Download the complete file and try again.')}
 if(items.has('library.json'))throw Error('Use Library → Restore backup to open a library ZIP.')
 const out=[],names=new Set()
 for(const [path,entry] of items){
  if(path.startsWith('__MACOSX/'))continue
  const name=path.split('/').pop(),key=name.toLowerCase()
  if(!/^(verified|piece|combined-(homr|legato))\.(musicxml|json)$|^original\.pdf$|^differences\.json$/i.test(name))continue
  if(names.has(key))throw Error('Duplicate score files in ZIP. Choose a separate ZIP for each piece.')
  names.add(key)
  const data=await unpack(entry,key==='original.pdf'?128*1024*1024:16*1024*1024)
  out.push(new File([data],name))
 }
 if(!out.length)throw Error('No reviewed piece or combined scans in the ZIP.')
 return out
}
// Quick Export writes the ordered original page numbers into Differences.json
// and puts exactly those pages, in that order, in Original.pdf.
export function pdfPages(pages,selection,layout='auto'){
 if(!pages)return pages
 const packaged=Array.isArray(selection)&&selection.length===pages.length&&
  pages.every((p,i)=>p.pdf_page===selection[i])
 if(layout==='subset'||(layout==='auto'&&packaged))
  return pages.map((p,i)=>({...p,pdf_page:i+1}))
 return pages
}
export async function validateReview(meta,score,file){
 const fail=reason=>{throw Error('Review import: '+reason)}
 const shared=meta.format==='piano-adventures/piece-1'&&['edited','unverified'].includes(meta.status)
 if(!shared&&(meta.format!=='piano-adventures/1'||!['verified','partial'].includes(meta.status)))fail('unsupported report format or status.')
 const meters=score.meters||[score.timeSignature]
 if(meta.title!==score.title||meta.measures_by_part?.length!==1||meta.measures_by_part[0]!==score.measures.length||
    !Array.isArray(meta.meters)||meta.meters.length!==meters.length||!meters.every(m=>meta.meters.includes(m))||meta.pitched_notes!==score.doc.querySelectorAll('note > pitch').length)fail('title, meter or counts differ from the score.')
 const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer())
 const digest=Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
 if(meta.sha256!==digest)fail('the XML differs from the reviewed file. Select the original pair or import XML alone as unverified.')
 let n=1,page=0
 if(!Array.isArray(meta.pages))fail('missing page map.')
 for(const p of meta.pages){
  if(!Number.isInteger(p.pdf_page)||p.pdf_page<=page||p.first_measure!==n||!Number.isInteger(p.last_measure)||p.last_measure<n||p.last_measure>score.measures.length)fail('invalid page boundaries.')
  if(p.pitched_notes!==score.measures.slice(n-1,p.last_measure).reduce((acc,m)=>acc+m.bar.querySelectorAll('note > pitch').length,0))fail('page counts differ.')
  n=p.last_measure+1;page=p.pdf_page
 }
 if(n!==score.measures.length+1)fail('incomplete page map.')
 if(!Array.isArray(meta.changes)||!meta.changes.every(c=>typeof c==='string')||
   !Array.isArray(meta.unresolved)||!meta.unresolved.every(c=>Number.isInteger(c.bar)&&c.bar>0&&c.bar<n&&typeof c.message==='string'&&c.message.trim()))fail('invalid change or open-item list.')
 if(shared)return null
 return {status:meta.unresolved.length||score.issues.length?'partial':meta.status,changes:meta.changes,unresolved:meta.unresolved}
}
export function label(entry){
 if(entry.edited)return 'Manually edited'
 if(entry.report?.status==='verified')return 'Verified'
 if(entry.report?.status==='partial')return 'Partially verified'
 return entry.id==='demo'?'Built-in exercise':'Unverified'
}
