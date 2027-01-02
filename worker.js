// Bump the release when any offline asset changes.
const release='rhythm-clock-2'
const root=self.registration.scope
const prefix='pa-offline-'+root
const cacheName=prefix+release
const inbox='pa-inbox-'+root
const url=path=>new URL(path,root).href
const assets=[
 'index.html','style.css','ranks.png','manifest.webmanifest','Bravura.woff2','Bravura-LICENSE.txt',
 'piano-180.png','piano-192.png','piano-512.png','piano-maskable.png','grand/credits.txt',
 ...'app timing achievements insights dashboard rank-icon planner routine exercises articulations audio-engine backup bar-selection catalogue clefs curves expression-coach grand history install library-tools meter midi-engine music-utils mxl offline performance practice-report score score-renderer sharing sheet shelf sound technique verification'.split(' ').map(x=>x+'.js'),
 ...Array.from({length:30},(_,i)=>'grand/key'+(21+i*3)+'.mp3')
].map(url)
async function fill(){
 const cache=await caches.open(cacheName)
 await cache.addAll(assets.map(path=>new Request(path,{cache:'reload'})))
}
self.addEventListener('install',event=>event.waitUntil(fill()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 await self.clients.claim()
 for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==cacheName)await caches.delete(name)
})()))
self.addEventListener('message',e=>{
 if(e.data==='activate')e.waitUntil(self.skipWaiting())
 if(e.data==='status'||e.data==='repair')e.waitUntil((async()=>{
  try{
   if(e.data==='repair')await fill()
   const keys=new Set((await (await caches.open(cacheName)).keys()).map(r=>r.url))
   e.ports[0].postMessage({ready:assets.every(x=>keys.has(x)),release})
  }catch{e.ports[0].postMessage({ready:false,release})}
 })())
})
// Keep each incoming POST private to this installation until the redirected
// page consumes it. Never forward the form body or serve inbox URLs by GET.
async function receive(request){
 const go=id=>Response.redirect(url('?incoming='+id),303)
 try{
  const form=await request.formData()
  const files=form.getAll('files').filter(f=>f instanceof File&&f.size)
  if(!files.length)return go('empty')
  const cache=await caches.open(inbox)
  const token=Date.now()+'-'+crypto.randomUUID()
  const transfer=new FormData()
  for(const file of files)transfer.append('files',file,file.name)
  await cache.put(url('inbox/'+token),new Response(transfer))
  return go(token)
 }catch{return go('failed')}
}
self.addEventListener('fetch',event=>{
 const req=event.request,u=new URL(req.url)
 if(req.method==='POST'&&u.href===url('receive')){
  event.respondWith(receive(req));return
 }
 if(req.method!=='GET'||!u.href.startsWith(root))return
 const target=req.mode==='navigate'&&(u.pathname===new URL(root).pathname||u.pathname===new URL(url('index.html')).pathname)?url('index.html'):u.href
 if(!assets.includes(target))return
 event.respondWith((async()=>{
  const cached=await caches.match(target,{cacheName}).catch(()=>null)
  return cached||fetch(target)
 })())
})
