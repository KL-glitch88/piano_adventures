const $=id=>document.getElementById(id)
async function incoming(notify){
 const url=new URL(location.href),id=url.searchParams.get('incoming')
 if(id){
  url.searchParams.delete('incoming')
  window.history.replaceState(window.history.state,'',url)
  $('library').click()
 }
 const root=new URL('./',url).href
 const cache=await caches.open('pa-inbox-'+root)
 const key=new URL('inbox/'+id,root).href
 for(const request of await cache.keys()){
  if(Number(request.url.split('/').pop().split('-')[0])<Date.now()-3600000)await cache.delete(request)
 }
 if(!id)return
 if(id==='empty')return notify('Share the file using Send a copy in Drive. Links cannot be imported.')
 if(!/^\d+-[a-f0-9-]+$/.test(id))throw Error()
 const response=await cache.match(key)
 if(!response)throw Error()
 const files=(await response.formData()).getAll('files')
 await cache.delete(key)
 if(!files.length)throw Error()
 if(files.every(f=>/\.pdf$/i.test(f.name)))return notify('Scan the PDF first, or share it together with MusicXML.')
 let target='files'
 if(files.length===1){
  const f=files[0]
  if(/\.zip$/i.test(f.name)&&await f.slice(30,42).text()==='library.json')target='restoreFile'
  if(/\.json$/i.test(f.name)){
   if(JSON.parse(await f.text()).format!=='piano-adventures/catalogue-1')return notify('Share the JSON report together with its MusicXML score.')
   target='catalogueFile'
  }
 }
 const transfer=new DataTransfer()
 for(const file of files)transfer.items.add(file)
 if(target==='files')$('import').click()
 $(target).files=transfer.files
 $(target).dispatchEvent(new Event('change'))
}
function status(worker,type){
 return new Promise(resolve=>{
  const channel=new MessageChannel()
  function finish(ready){clearTimeout(timer);channel.port1.close();resolve(ready)}
  const timer=setTimeout(()=>finish(false),60000)
  channel.port1.onmessage=e=>finish(e.data.ready)
  worker.postMessage(type,[channel.port2])
 })
}
export function setupOffline(notify){
 const state=$('offlineState'),retry=$('retryOffline'),apply=$('applyUpdate'),sw=navigator.serviceWorker
 const receiving=new URL(location.href).searchParams.has('incoming')
 incoming(notify).catch(()=>{if(receiving)notify('Unable to receive file. Download it and use Import.')})
 if(!sw){state.textContent='Offline access unavailable in this browser.';return}
 let applying=false,reg
 sw.addEventListener('controllerchange',()=>{if(applying)location.reload()})
 function offer(){
  if(!reg.waiting||!sw.controller)return
  apply.hidden=false
  apply.onclick=()=>{
   if(!reg.waiting)return location.reload()
   applying=true
   reg.waiting.postMessage('activate')
  }
 }
 function watch(){
  const worker=reg.installing
  worker?.addEventListener('statechange',()=>{
   if(worker.state==='installed')offer()
   if(worker.state==='redundant'&&!reg.active)failed()
  })
 }
 function failed(){
  state.textContent='Offline copy incomplete. Connect and retry.'
  retry.hidden=false
 }
 async function check(repair=false){
  retry.hidden=true
  state.textContent='Preparing offline practice…'
  try{
   reg=await sw.getRegistration('./')
   if(!reg||reg.scope!==new URL('./',location.href).href||!reg.active)reg=await sw.register('./worker.js',{updateViaCache:'none'})
   else if(navigator.onLine)reg.update().catch(()=>{})
   reg.onupdatefound=watch
   watch();offer()
   const {active}=await sw.ready
   if(!await status(active,repair?'repair':'status'))return failed()
   state.textContent='Offline ready · Scores, notation and standard Grand'
  }catch{failed()}
 }
 retry.onclick=()=>check(true)
 document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&navigator.onLine)reg?.update().catch(()=>{})
 })
 check()
}
