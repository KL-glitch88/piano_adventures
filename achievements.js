import {details} from './catalogue.js'
import {target} from './insights.js'
import {rankIcon} from './rank-icon.js'
import {modes} from './routine.js'

const titles=['Crystal Virtuoso','Rhythm Master','Concert Master','Grand Maestro','Legendary Maestro']
const keys=['wait','along','performance','grand','legend']
const badges=[
 ['precision','Perfect Precision','Play a full piece with 100% note accuracy.','◎'],
 ['rhythm','Rhythm Wizard','Average under 50 ms with at least 90% accuracy.','♫'],
 ['hero','Two-Hand Hero','Earn Diamond or Master with both hands.','♬'],
 ['touch','Feather Touch','Pass every measured dynamics check in a Performance.','𝑝'],
 ['speed','Speed Virtuoso','Earn a timed Master at target speed.','♯'],
 ['chain','Consistency Champion','Earn three consecutive Performance Masters on one piece.','Ⅲ'],
 ['czerny','Czerny Scholar','Master five Czerny exercises.','C'],
 ['hanon','Hanon Specialist','Master five Hanon exercises.','H'],
 ['concert','Concert Pianist','Earn Performance Master on five repertoire pieces.','♛']
]
export const assistKey='pa-medals-1'
function allowGuide(){
 try{return JSON.parse(localStorage.getItem(assistKey))?.guide===true}catch{return false}
}
export function goal(b,plan){
 const prescribed=target(b)
 const assignment=plan&&!plan.suggested&&plan.mode!=='wait'?Number(plan.target):0
 return Math.max(prescribed||0,assignment||0)||null
}
function classify(b){
 const d=details(b)
 const text=[d.title,d.composer,d.series,d.book].join(' ')
 const exercise=d.exercise||/exercise|technical|study|scale/i.test(d.category+' '+d.title)
 if(exercise&&/czerny/i.test(text))return 'czerny'
 if(exercise&&/hanon/i.test(text))return 'hanon'
 return exercise||b.id==='demo'?'study':'concert'
}
export function credit(h,t,type){
 if(t.kind!=='whole'||t.hand!=='both'||t.full===false||!Object.hasOwn(modes,t.mode))return
 const wait=t.mode==='wait',concert=t.mode==='performance'
 const eligible=wait||(!t.guided||t.guideAllowed)&&t.goal>0&&t.bpm>=t.goal
 const master=eligible&&t.name===(wait?'Diamond':'Master')
 if(concert){
  h.run=master?(h.run||0)+1:0
  h.bestRun=Math.max(h.bestRun||0,h.run)
 }
 if(!eligible)return
 const earn=k=>{h[k]??=t.time}
 if(wait?t.wrong===0:t.accuracy===100)earn('precision')
 if(!wait&&t.accuracy>=90&&Number.isFinite(t.mean)&&t.mean<50)earn('rhythm')
 const dynamics=t.detail?.skills?.filter?.(s=>s[0]==='Dynamics'||s[0]==='Dynamic changes')||[]
 if(concert&&dynamics.length&&dynamics.every(([,p,n])=>n>0&&p===n))earn('touch')
 if(!master)return
 earn(t.mode);earn('hero')
 if(!wait){
  earn('speed')
  if(type==='czerny'||type==='hanon')earn(type)
  if(concert&&type==='concert')earn('concert')
 }
 if(concert){
  h.performances=(h.performances||0)+1
  if(h.run>=3)earn('chain')
 }
 if(h.wait&&h.along&&h.performance)earn('grand')
 if(h.grand&&h.performances>=3)earn('legend')
}
// Older summaries did not track the guide. Credit only verifiable untimed results
// or timed results when a parent explicitly accepts guided history.
export function initialise(b,legacy=false){
 const old=b.routine?.honours
 if(old&&(!legacy||!old.unverified)||!(b.takes?.length||b.routine?.archive?.length))return false
 const h={},type=classify(b),bpm=target(b)
 if(legacy&&!bpm)return false
 const entries=[...(b.takes||[]),...(b.routine?.archive||[])].sort((a,b)=>a.time-b.time)
 for(const t of entries){
  if(t.revision!==(b.revision||1))continue
  if(t.mode!=='wait'&&t.guided==null&&!legacy){h.unverified=true;continue}
  credit(h,{goal:bpm,...t},type)
 }
 if(old){
  for(const k of [...keys,...badges.map(a=>a[0])])if(old[k])h[k]=old[k]
  h.bestRun=Math.max(old.bestRun||0,h.bestRun||0)
  h.performances=Math.max(old.performances||0,h.performances||0)
 }
 ;(b.routine??={}).honours=h
 return true
}
const honours=b=>b.routine?.honours||{}
export function collection(books){
 return badges.map(([id,name,rule,icon],i)=>{
  const needed=i>=6?5:id==='chain'?3:1
  const count=id==='chain'?books.reduce((n,b)=>Math.max(n,honours(b).bestRun||0),0):books.filter(b=>honours(b)[id]).length
  return {id,name,rule,icon,count:Math.min(count,needed),needed,earned:count>=needed}
 })
}
const $=id=>document.getElementById(id)
function add(parent,tag,text,cls=''){
 const node=document.createElement(tag)
 node.textContent=text;node.className=cls;parent.append(node);return node
}
export function award(books,b,t,guided){
 const h=(b.routine??={}).honours??={}
 const before=collection(books),prior=keys.map(k=>h[k])
 t.guided=guided;t.guideAllowed=allowGuide()
 credit(h,t,classify(b))
 const wins=titles.filter((_,i)=>!prior[i]&&h[keys[i]])
 collection(books).forEach((a,i)=>{if(a.earned&&!before[i].earned)wins.push(a.name)})
 const panel=$('earnedNow')
 panel.replaceChildren()
 panel.hidden=!wins.length
 if(wins.length){
  add(panel,'strong','✦  Achievement unlocked')
  add(panel,'div',wins.join(' · '))
 }else if(t.name==='Master'&&t.kind==='whole'&&t.hand==='both'&&!h[t.mode]){
  const hints=[]
  if(!t.goal)hints.push('Set Target BPM in Library → Details or use a timed assignment.')
  else if(t.bpm<t.goal)hints.push('Reach '+t.goal+' BPM for this trophy.')
  if(guided&&!t.guideAllowed)hints.push('Mute guide audio before starting.')
  if(hints.length){
   panel.hidden=false
   add(panel,'strong','Next trophy · '+titles[keys.indexOf(t.mode)])
   add(panel,'div',hints.join(' '))
  }
 }
}
export function setupAwards(list,notify,persist){
 const box=$('cabinet'),guide=$('awardGuide')
 const sync=()=>{guide.checked=allowGuide()}
 sync()
 $('creditLegacy').onclick=()=>{
  let count=0
  for(const b of list())if(b.routine?.honours?.unverified&&initialise(b,true)){persist(b);count++}
  $('legacyStatus').textContent=count?'Checked '+count+' pieces. Earned awards will stay in your collection.':'No older results to check with a Target BPM set.'
 }
 $('managePlan').addEventListener('click',sync)
 guide.onchange=()=>{
  try{localStorage.setItem(assistKey,JSON.stringify({guide:guide.checked}))}
  catch{sync();notify('Could not save the guide preference.')}
 }
 $('closeCabinet').onclick=()=>box.close()
 $('achievements').onclick=()=>{
  const books=list(),grid=$('badgeGrid'),shelf=$('masteryGrid')
  grid.replaceChildren()
  const all=collection(books)
  $('awardCount').textContent=all.filter(a=>a.earned).length+' / 9 badges  ·  '+books.filter(b=>honours(b).grand).length+' Grand Maestros'
  $('guideRule').textContent=allowGuide()?'Guide audio is allowed.':'Mute guide audio for timed trophies.'
  for(const a of all){
   const card=add(grid,'article','','medal'+(a.earned?' won':''))
   add(card,'span',a.icon,'seal').setAttribute('aria-hidden','true')
   const copy=add(card,'div','')
   add(copy,'strong',a.name)
   add(copy,'p',a.rule)
   add(copy,'small',a.earned?'✓ Earned':a.count+' / '+a.needed)
  }
  const search=$('awardSearch')
  const tabs=box.querySelectorAll('[data-award-tab]')
  function choose(index){
   tabs.forEach((tab,i)=>{
    tab.setAttribute('aria-pressed',String(i===index))
    $(tab.dataset.awardTab).hidden=i!==index
   })
  }
  tabs.forEach((tab,i)=>tab.onclick=()=>choose(i))
  choose(0)
  search.value=''
  function render(){
   shelf.replaceChildren()
   for(const b of books){
    const d=details(b),h=honours(b)
    if(![d.title,d.composer].join(' ').toLowerCase().includes(search.value.trim().toLowerCase()))continue
    const row=add(shelf,'article','','masterpiece')
    add(row,'h3',d.title)
    const bpm=target(b)
    add(row,'p',bpm?'Target · '+bpm+' BPM':'Set Target BPM in Library → Details or use a timed assignment.')
    const slots=add(row,'div','','slots')
    for(const [i,mode] of Object.keys(modes).entries()){
     const slot=add(slots,'div','',h[mode]?'won':'')
     const rank=mode==='wait'?'Diamond':'Master'
     rankIcon(slot,mode,rank)
     add(slot,'span',modes[mode])
     add(slot,'strong',h[mode]?titles[i]:'Earn '+rank)
    }
    const count=keys.slice(0,3).filter(k=>h[k]).length
    add(row,'div',(h.grand?'♛ Grand Maestro':'Grand Maestro · '+count+'/3 titles')+'   •   '+(h.legend?'★ Legendary Maestro':'Legendary · '+Math.min(3,h.performances||0)+'/3 Performance Masters'),'maestro'+(h.grand?' won':''))
   }
   if(!shelf.childElementCount)add(shelf,'p','No matching pieces.')
  }
  search.oninput=render
  render();box.showModal();box.scrollTop=0
 }
}
