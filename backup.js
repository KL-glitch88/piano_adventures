import {settingsKey,validSettings} from './insights.js'
import {weekPref,validWeeks} from './routine.js'
import {readScore} from './score.js'

// Standard STORE ZIP. Keep PDF blobs separate so large archives never need
// a single in-memory ArrayBuffer. Only accept this app's own backup layout.
const format='piano-adventures/library-1'
const prefs=['pa-medals-1',settingsKey,weekPref,'pa-sound-1','pa-guide-1','pa-notation','pa-sheet-landscape','pa-sheet-portrait','pa-catalogue-1']
const enc=new TextEncoder()
const table=Uint32Array.from({length:256},(_,n)=>{
 for(let i=0;i<8;i++)n=n&1?0xedb88320^(n>>>1):n>>>1
 return n
})
async function crc(blob){
 const reader=blob.stream().getReader()
 let n=-1
 for(;;){
  const {done,value}=await reader.read()
  if(done)return (~n)>>>0
  for(let i=0;i<value.length;i++)n=table[(n^value[i])&255]^(n>>>8)
 }
}
function header(name,size,sum,offset,central=false){
 const path=enc.encode(name),start=central?46:30
 const v=new DataView(new ArrayBuffer(start+path.length))
 const s=(i,x)=>v.setUint16(i,x,true),l=(i,x)=>v.setUint32(i,x,true)
 l(0,central?0x02014b50:0x04034b50)
 if(central){s(4,20);l(42,offset)}
 const k=central?2:0
 s(4+k,20);s(12+k,33);l(14+k,sum);l(18+k,size);l(22+k,size);s(26+k,path.length)
 new Uint8Array(v.buffer,start).set(path)
 return v.buffer
}
function footer(entries,offset){
 const end=new DataView(new ArrayBuffer(22))
 const length=entries.reduce((n,x)=>n+x.byteLength,0)
 if(offset+length+22>=2**32||entries.length>=65535)throw Error('Library exceeds the standard ZIP size limit.')
 end.setUint32(0,0x06054b50,true)
 for(const i of [8,10])end.setUint16(i,entries.length,true)
 end.setUint32(12,length,true);end.setUint32(16,offset,true)
 return new Blob([...entries,end.buffer])
}
function preferences(){
 const result={}
 for(const k of prefs){
  const v=localStorage.getItem(k)
  if(v!=null)result[k]=v
 }
 return result
}
export function applyPreferences(values){
 for(const key of prefs){
  const value=values[key]
  if(value==null&&(key==='pa-medals-1'||key==='pa-catalogue-1'||key===weekPref||key===settingsKey))continue
  if(value==null)localStorage.removeItem(key)
  else localStorage.setItem(key,value)
 }
}
function validatePrefs(data){
 for(const k of prefs){
  const v=data[k]
  if(v===undefined)continue
  if(typeof v!=='string'||v.length>(k==='pa-catalogue-1'?5242880:16384))throw Error('Invalid backup settings.')
  if(k==='pa-notation'){
   if(!['sheet','learning'].includes(v))throw Error('Invalid notation setting.')
  }else{
   const obj=JSON.parse(v)
   if(k==='pa-medals-1'&&typeof obj?.guide!=='boolean')throw Error('Invalid award preferences.')
   if(k===settingsKey&&!validSettings(obj))throw Error('Invalid coaching settings.')
   if(k===weekPref&&!validWeeks(obj))throw Error('Invalid lesson week settings.')
   if(!obj||typeof obj!=='object'||Array.isArray(obj))throw Error('Invalid preferences.')
  }
 }
}
function zipWriter(){
 const entries=[],parts=[]
 let offset=0
 async function add(name,blob){
  const sum=await crc(blob)
  const h=header(name,blob.size,sum,offset)
  parts.push(h,blob);entries.push(header(name,blob.size,sum,offset,true))
  offset+=h.byteLength+blob.size
 }
 return {add,finish:()=>new Blob([...parts,footer(entries,offset)],{type:'application/zip'})}
}
export async function pieceZip(files){
 const {add,finish}=zipWriter()
 for(const [name,blob] of files)await add(name,blob)
 return finish()
}
export async function createBackup(books,progress){
 const {add,finish}=zipWriter()
 const json=x=>new Blob([JSON.stringify(x)])
 await add('library.json',json({format,created:new Date().toISOString(),count:books.length,settings:preferences()}))
 for(const [i,item] of books.entries()){
  progress(i+1,books.length)
  const files=[]
  function pack({pdf,...data}){
   if(pdf){
    let index=files.indexOf(pdf)
    if(index<0)index=files.push(pdf)-1
    data.pdf=index+1
   }
   return data
  }
  const {versions=[],...base}=item
  const data=pack(base)
  data.versions=versions.map(pack)
  await add('pieces/'+i+'/score.json',json(data))
  for(const [j,pdf] of files.entries())await add('pieces/'+i+'/'+(j+1)+'.pdf',pdf)
 }
 return finish()
}
const same=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i])
export async function readBackup(file,progress){
 let offset=0
 const entries=[],items=[],ids=new Set()
 function check(condition){
  if(!condition)throw Error('Invalid or damaged backup. Choose the original Piano Adventures library ZIP.')
 }
 async function next(name){
  const h=new Uint8Array(await file.slice(offset,offset+30+name.length).arrayBuffer())
  check(h.length===30+name.length)
  const v=new DataView(h.buffer),size=v.getUint32(18,true),sum=v.getUint32(14,true)
  check(same(h,new Uint8Array(header(name,size,sum,offset))))
  entries.push(header(name,size,sum,offset,true))
  offset+=h.length
  const value=file.slice(offset,offset+size,name.endsWith('.pdf')?'application/pdf':'application/json')
  check(value.size===size&&await crc(value)===sum)
  offset+=size
  return value
 }
 const json=async name=>JSON.parse(await (await next(name)).text())
 const meta=await json('library.json')
 check(meta.format===format&&Number.isInteger(meta.count)&&meta.count>0&&meta.count<65535&&Number.isFinite(Date.parse(meta.created)))
 validatePrefs(meta.settings)
 for(let i=0;i<meta.count;i++){
  progress(i+1,meta.count)
  const item=await json('pieces/'+i+'/score.json')
  check(typeof item.id==='string'&&item.id&&!ids.has(item.id)&&Number.isFinite(item.bpm)&&item.bpm>0)
  ids.add(item.id)
  check(Array.isArray(item.history)&&Array.isArray(item.versions)&&Array.isArray(item.seen))
  if(item.earlier)check(Array.isArray(item.earlier))
  if(item.takes)check(Array.isArray(item.takes)&&item.takes.every(t=>Number.isFinite(t.time)&&(t.mode==='wait'||Array.isArray(t.focus))))
  const pdfs=[]
  for(const score of [item,...item.versions]){
   check(typeof score.title==='string'&&typeof score.primary==='string'&&typeof score.xml==='string')
   readScore(score.xml)
   if(score.alt)readScore(score.alt)
   if(score.pages)check(Array.isArray(score.pages))
   if(score.report)check(Array.isArray(score.report.changes)&&Array.isArray(score.report.unresolved))
   if(score.pdf!=null){
    const j=score.pdf
    check(Number.isInteger(j)&&j>0&&j<=pdfs.length+1)
    if(j>pdfs.length){
     const blob=await next('pieces/'+i+'/'+j+'.pdf')
     check(await blob.slice(0,5).text()==='%PDF-')
     pdfs.push(blob)
    }
    score.pdf=pdfs[j-1]
   }
  }
  items.push(item)
 }
 const end=footer(entries,offset)
 check(offset+end.size===file.size&&same(new Uint8Array(await end.arrayBuffer()),new Uint8Array(await file.slice(offset).arrayBuffer())))
 return {items,settings:meta.settings,created:meta.created}
}
