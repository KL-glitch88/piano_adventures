export const fields={
 title:'Title',composer:'Composer',examBoard:'Exam board',syllabus:'Syllabus',grade:'Grade',
 book:'Book',series:'Series',list:'List',pieceNumber:'Piece no.',category:'Category',
 arranger:'Arranger',publisher:'Publisher',year:'Year',period:'Period',style:'Style',
 tags:'Tags',collections:'Collections',status:'Practice status',technique:'Technique',practiceNotes:'Practice tips',
 exercise:'Exercise number',targetFingers:'Target fingers',startTempo:'Starting BPM',targetTempo:'Target BPM',
 dailyRepetitions:'Daily reps per hand',difficulty:'Practice difficulty (1–5)'
}
export const personal=['collections','status']
export const statuses=['Not started','Learning','Developing','Polishing','Performance ready','Mastered','Archived']
export const fold=x=>String(x??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export const multi=k=>k==='collections'||k==='tags'
const text=x=>typeof x==='string'||typeof x==='number'?String(x).trim().slice(0,1000):''
export const split=x=>[...new Set((Array.isArray(x)?x:String(x||'').split(',')).map(text).filter(Boolean))]
export function clean(data={},local=false){
 const out={}
 for(const key of Object.keys(fields)){
  if(!Object.hasOwn(data||{},key)||!local&&personal.includes(key))continue
  let value=multi(key)?split(data[key]):text(data[key])
  if(key==='grade'&&/^\d+$/.test(value))value='Grade '+value
  if(key==='list')value=value.replace(/^List\s+/i,'').toUpperCase()
  if(value.length||local)out[key]=value
 }
 return out
}
export function metadata(raw){
 const out=clean(raw),sources=[]
 for(const s of Array.isArray(raw?.sources)?raw.sources:[]){
  if(!['printed','research','estimated'].includes(s?.type))continue
  const keys=split(s.fields).filter(key=>Object.hasOwn(out,key))
  let url=''
  try{const u=new URL(s.url);if(['https:','http:'].includes(u.protocol)&&!u.username&&!u.password)url=u.href}catch{}
  const note=text(s.note)
  if(!keys.length||s.type==='research'&&!url||!note)continue
  sources.push({type:s.type,fields:keys,note,url})
 }
 return {...out,sources}
}
export function titleParts(value){
 const m=String(value||'').match(/^(.*?)\s*[-–(]?\s*list\s+([a-z])\s*(?:no\.?|#)?\s*(\d+)\s*\)?$/i)
 return m?{title:m[1].trim(),list:m[2].toUpperCase(),pieceNumber:m[3]}:{title:value}
}
export function base(b){
 const inferred=titleParts(b.title),filename=titleParts(b.filename?.replace(/\.[^.]+$/,''))
 if(!inferred.list&&filename.list)Object.assign(inferred,{list:filename.list,pieceNumber:filename.pieceNumber})
 if(!b.composer&&b.xml?.includes('creator')){
  const doc=new DOMParser().parseFromString(b.xml,'application/xml')
  inferred.composer=doc.querySelector('creator[type="composer"]')?.textContent.trim()
 }
 return {...clean(inferred),...b.composer&&{composer:b.composer},...clean(b.library)}
}
export function details(b){
 const d={...base(b),...clean(b.custom,true)}
 if(!d.title)d.title=b.title
 d.tags??=[];d.collections??=[]
 d.status||=statuses[0]
 const runs=(b.takes||[]).filter(t=>t.kind==='whole'&&t.hand==='both'&&t.revision===(b.revision||1)&&Number.isFinite(t.accuracy))
 d.best=runs.length?Math.max(...runs.map(t=>t.accuracy)):null
 d.last=b.takes?.[0]?.time||0
 d.search=fold([b.title,b.filename,...Object.keys(fields).map(k=>d[k]),d.list?'List '+d.list:'',d.pieceNumber?'No '+d.pieceNumber:''].join(' '))
 return d
}
export function matches(d,query){
 let q=fold(query),ok=true
 q=q.replace(/\b(grade|list|no) (\d+|[a-z])\b/g,(_,key,v)=>{
  const actual=key==='grade'?fold(d.grade).replace(/^grade /,''):key==='list'?fold(d.list):fold(d.pieceNumber)
  if(actual!==v)ok=false
  return ' '
 })
 return ok&&q.trim().split(/\s+/).every(t=>/^\d+$/.test(t)?d.search.split(' ').includes(t):d.search.includes(t))
}
export function parseCatalogue(doc){
 if(doc?.format!=='piano-adventures/catalogue-1'||!Array.isArray(doc.pieces)||!doc.pieces.length)throw Error('Choose a Piano Adventures catalogue JSON with a pieces array.')
 return doc.pieces.map(p=>{
  const item=metadata(p)
  if(!item.title)throw Error('Every catalogue entry needs a title.')
  return item
 })
}
export function suggestion(b,list){
 const d=details(b)
 const compatible=(a,b)=>{
  const x=fold(a),y=fold(b)
  return !x||!y||x===y||(!x.includes(' ')&&y.endsWith(' '+x))||(!y.includes(' ')&&x.endsWith(' '+y))
 }
 const hits=list.filter(x=>fold(x.title)===fold(d.title)&&compatible(x.composer,d.composer)&&['grade','list','pieceNumber','examBoard','series','book'].every(k=>!x[k]||!d[k]||fold(x[k])===fold(d[k])))
 if(hits.length!==1)return null
 const row=hits[0]
 const missing=Object.keys(clean(row)).filter(k=>!Object.hasOwn(b.custom||{},k)&&!d[k]?.length)
 if(!missing.length)return null
 const add=Object.fromEntries(missing.map(k=>[k,row[k]]))
 const sources=row.sources.map(s=>({...s,fields:s.fields.filter(k=>missing.includes(k))})).filter(s=>s.fields.length)
 return {missing,library:{...b.library,...add,sources:[...(b.library?.sources||[]),...sources]}}
}
export function mergeMetadata(old,next){
 const prior=metadata(old.library),fresh=metadata(next.library)
 const sources=prior.sources.map(s=>({...s,fields:s.fields.filter(k=>!Object.hasOwn(fresh,k))})).filter(s=>s.fields.length)
 return {library:{...prior,...fresh,sources:[...sources,...fresh.sources]},custom:old.custom,
  favourite:old.favourite,pinned:old.pinned,added:old.added??next.added}
}
