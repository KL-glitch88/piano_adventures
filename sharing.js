import {pieceZip} from './backup.js'
import {readScore} from './score.js'
import {details,metadata} from './catalogue.js'
import {label,validateReview} from './verification.js'

export async function makePieceFile(b,includePdf=false){
 const score=readScore(b.xml),xml=new Blob([b.xml])
 const report=b.edited?null:b.report
 const name=report?'Verified':'Piece'
 const {practiceNotes,tags,...publicFields}=details(b)
 const sources=metadata(b.library).sources.map(s=>({...s,fields:s.fields.filter(k=>!Object.hasOwn(b.custom||{},k))}))
 const library=metadata({...publicFields,sources})
 const pages=[]
 for(const [i,m] of score.measures.entries()){
  const pdf_page=Number(b.pages?.find(p=>p.first_measure<=i+1&&p.last_measure>=i+1)?.pdf_page)||m.page||1
  if(pdf_page!==pages.at(-1)?.pdf_page)pages.push({pdf_page,first_measure:i+1,pitched_notes:0})
  const p=pages.at(-1)
  p.last_measure=i+1
  p.pitched_notes+=m.bar.querySelectorAll('note > pitch').length
 }
 const hash=await crypto.subtle.digest('SHA-256',await xml.arrayBuffer())
 const meta={
  format:report?'piano-adventures/1':'piano-adventures/piece-1',
  status:report?.status||(b.edited?'edited':'unverified'),
  title:score.title,sha256:Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join(''),
  meters:score.meters||[score.timeSignature],measures_by_part:[score.measures.length],
  pitched_notes:score.doc.querySelectorAll('note > pitch').length,pages,
  changes:report?.changes||[],unresolved:report?.unresolved?.map(({bar,message})=>({bar,message}))||[],library
 }
 await validateReview(meta,score,xml)
 const json=new Blob([JSON.stringify(meta)])
 if(Math.max(xml.size,json.size)>16*1024*1024)throw Error('Score or report exceeds the 16 MB import limit.')
 const files=[[name+'.musicxml',xml],[name+'.json',json]]
 if(includePdf&&b.pdf)files.push(['Original.pdf',b.pdf])
 const zip=await pieceZip(files)
 if(zip.size>128*1024*1024)throw Error('Piece exceeds 128 MB. Try excluding the PDF.')
 const title=(library.title||score.title||'Score').replace(/[\\/:*?"<>|\x00-\x1f]/g,'-').slice(0,90)
 return new File([zip],title+'.zip',{type:'application/zip'})
}
const $=id=>document.getElementById(id)
export function sharePiece(b){
 const box=$('shareBox'),pdf=$('sharePdf'),info=$('shareInfo'),send=$('sendPiece'),save=$('savePiece')
 $('shareTitle').textContent=details(b).title
 $('pdfOption').hidden=!b.pdf
 pdf.checked=false
 let file,version=0
 function showShare(available){
  send.hidden=!available
  save.classList.toggle('primary',!available)
 }
 async function prepare(){
  const current=++version
  save.disabled=true;showShare(false)
  info.textContent='Preparing ZIP…'
  try{
   const result=await makePieceFile(b,pdf.checked)
   if(current!==version)return
   file=result
   save.disabled=false
   showShare(!!navigator.share&&(!navigator.canShare||navigator.canShare({files:[file]})))
   info.textContent=label(b)+' · '+file.name+' · '+Math.ceil(file.size/1024)+' KB'+(send.hidden?' · Download to share from Files.':'')
  }catch(err){if(current===version)info.textContent=err.message}
 }
 send.onclick=async()=>{
  const current=version,ready=file
  send.disabled=pdf.disabled=true
  try{await navigator.share({files:[ready],title:ready.name})}
  catch(err){
   if(current!==version||err.name==='AbortError')return
   showShare(false)
   download(ready)
   info.textContent='Your browser blocked ZIP sharing. Check Downloads for '+ready.name+' and share it from Files. If missing, tap Download ZIP.'
  }finally{
   if(current===version)send.disabled=pdf.disabled=false
  }
 }
 send.disabled=pdf.disabled=false
 save.onclick=()=>download(file)
 function download(file){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(file);a.download=file.name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),60000)
 }
 pdf.onchange=prepare
 $('closeShare').onclick=()=>box.close()
 box.onclose=()=>{version++;file=null;pdf.onchange=send.onclick=save.onclick=box.onclose=null}
 box.showModal()
 prepare()
}
