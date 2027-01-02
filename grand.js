import {onset} from './timing.js'
const root=m=>Math.round(m/3)*3
const layer=v=>v<.48?4:v>.69?12:8
const name=m=>['C','D#','F#','A'][m%12/3]+(Math.floor(m/12)-1)
const url=(m,l)=>l===8?'grand/key'+m+'.mp3':'https://cdn.jsdelivr.net/npm/@audio-samples/piano-mp3-velocity'+l+'@1.0.5/audio/'+encodeURIComponent(name(m))+'v'+l+'.mp3'
export class Grand {
 constructor(){
  this.bank=new Map();this.pending=new Map();this.failed=new Set();this.bytes=0
 }
 async load(ctx,m,l){
  const key=url(m,l)
  if(this.bank.has(key)||this.failed.has(key))return
  if(this.pending.has(key))return this.pending.get(key)
  const task=(async()=>{
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000)
   try{
    const cache=l===8&&navigator.serviceWorker?.controller?null:await window.caches?.open('pa-salamander-1').catch(()=>null)
    let res=await cache?.match(key).catch(()=>null)
    if(!res&&l!==8&&navigator.onLine===false)return
    const fresh=!res
    if(!res)res=await fetch(key,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer'})
    if(!res.ok)throw Error(res.status)
    const data=await res.arrayBuffer()
    const buffer=await ctx.decodeAudioData(data.slice(0))
    if(fresh&&cache)cache.put(key,new Response(data,{headers:{'Content-Type':'audio/mpeg'}})).catch(()=>{})
    const bytes=buffer.length*buffer.numberOfChannels*4
    this.bytes+=bytes
    this.bank.set(key,{buffer,bytes,offset:onset(buffer)})
    while(this.bytes>65000000&&this.bank.size>1){
     const oldest=this.bank.keys().next().value
     this.bytes-=this.bank.get(oldest).bytes;this.bank.delete(oldest)
    }
   }catch{this.failed.add(key)}
   finally{clearTimeout(timer);this.pending.delete(key)}
  })()
  this.pending.set(key,task);return task
 }
 async warm(ctx,notes,extra){
  const todo=new Map()
  for(const n of notes){
   const m=root(n.midi)
   todo.set(url(m,8),[m,8])
   if(extra)todo.set(url(m,layer(n.velocity)),[m,layer(n.velocity)])
  }
  const jobs=[...todo.values()].sort((a,b)=>(a[1]!==8)-(b[1]!==8))
  await Promise.all(Array.from({length:4},async()=>{while(jobs.length)await this.load(ctx,...jobs.shift())}))
 }
 get(ctx,midi,v,extra){
  const m=root(midi),l=extra?layer(v):8
  this.load(ctx,m,8)
  if(l!==8)this.load(ctx,m,l)
  for(const k of new Set([l,8])){
   const key=url(m,k),entry=this.bank.get(key)
   if(entry){this.bank.delete(key);this.bank.set(key,entry);return {buffer:entry.buffer,offset:entry.offset,root:m,layer:k}}
  }
 }
}
