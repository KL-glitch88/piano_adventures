import {perth,lessonWeek,modes,handNames,scope,rule,badge} from './routine.js'
import {settingsKey,validSettings,limits,preferences,rangeFor,target,timeline,totals,strengths,barStats,suggestions,groupKey} from './insights.js'
import {details} from './catalogue.js'
import {rankIcon} from './rank-icon.js'

const $=id=>document.getElementById(id)
const put=(p,tag,text='',cls='')=>{
 const el=document.createElement(tag)
 el.textContent=text;el.className=cls;p.append(el);return el
}
function button(p,label,fn,cls=''){
 const el=put(p,'button',label,cls);el.onclick=fn;return el
}
function picker(p,label,options,value,fn){
 const el=put(p,'select')
 el.setAttribute('aria-label',label)
 for(const [key,text] of options)el.add(new Option(text,key))
 el.value=value;el.onchange=()=>fn(el.value)
 return el
}
const title=b=>details(b).title
const date=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-AU',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})
const fmt=(v,unit='')=>Number.isFinite(v)?Math.round(v*10)/10+unit:'—'
const time=ms=>ms>=60000?fmt(ms/60000,' min'):fmt(ms/1000,' s')
const pct=(a,b)=>fmt(b?a*100/b:null,'%')
const top=ts=>ts.filter(t=>t.stars).sort((a,b)=>b.stars-a.stars||b.bpm-a.bpm)[0]
const full=t=>t.hand==='both'&&(t.full||t.kind==='whole')&&t.kind!=='drill'
function panel(p,heading,cls=''){
 const box=put(p,'section','','card insight '+cls)
 put(box,'h2',heading);return box
}
function table(parent,heads,rows){
 const wrap=put(parent,'div','','reportTable'),grid=put(wrap,'table')
 const tr=put(put(grid,'thead'),'tr')
 for(const h of heads)put(tr,'th',h).scope='col'
 const body=put(grid,'tbody')
 for(const values of rows){
  const row=put(body,'tr')
  for(const v of values){
   const cell=put(row,'td')
   if(typeof v==='function')v(cell)
   else cell.textContent=v
  }
 }
}
export function setupCoaching(refresh){
 const form=$('coachForm')
 const labels={pass:'Pass accuracy (%)',raise:'Speed up at (%)',slow:'Slow down below (%)',step:'Tempo step (BPM)',timing:'Speed up within (ms)',review:'Master revisit (days)'}
 const values=preferences()
 for(const [key,[min,max]] of Object.entries(limits)){
  const label=put(form.querySelector('.taskFields'),'label',labels[key])
  Object.assign(put(label,'input'),{type:'number',name:key,value:values[key],min,max,required:true})
 }
 form.onsubmit=e=>{
  e.preventDefault()
  const next=Object.fromEntries(Object.keys(limits).map(k=>[k,+form.elements.namedItem(k).value]))
  const message=$('prefsMessage')
  if(!validSettings(next)){message.textContent='Set slowdown below pass accuracy and speed-up accuracy at or above the pass mark.';return}
  try{localStorage.setItem(settingsKey,JSON.stringify(next))}
  catch{message.textContent='Settings could not be saved on this device.';return}
  message.textContent='Saved on this device.'
  refresh()
 }
}
export function showPicks(books,config,start){
 const root=$('recommendations');root.replaceChildren()
 const day=perth(),week=lessonWeek(day,0,config)
 const picks=suggestions(books,day,preferences(),week.first)
 put(root,'h2','Recommended practice')
 put(root,'p',picks.length?'Optional sessions. These have their own targets and leave assignments unchanged.':'Try three timed takes of the same passage to check for patterns. Full pieces also appear here when a review is due.')
 for(const r of picks){
  const item=put(root,'article','','card insight')
  put(item,'small',r.type.toUpperCase()+' · '+r.passed+'/'+r.reps+' PASSES')
  put(item,'h3',title(r.b))
  put(item,'p',r.why)
  const plan={...r,b:undefined,id:r.key,count:r.passed,suggested:true,check:true,start:r.bpm,target:r.bpm,
   days:[0,1,2,3,4,5,6],from:day,until:day,notes:r.why}
  put(item,'div',scope(plan)+(r.bpm?' · '+r.bpm+' BPM':'')+' · '+rule(plan))
  button(item,'Start practice',()=>start(r.b,plan),'primary')
 }
}
const metrics={accuracy:['Accuracy','%'],mean:['Timing error',' ms'],bpm:['Tempo',' BPM'],minutes:['Duration',' min'],stars:['Rank',' / 5'],expression:['Expression','%']}
function trend(panel,series,metric){
 const [label,unit]=metrics[metric]
 const data=series.slice().reverse().map(t=>({t,v:metric==='minutes'?t.durationMs/60000:t[metric]})).filter(p=>Number.isFinite(p.v))
 if(!data.length){put(panel,'p','No '+label.toLowerCase()+' data for these takes.');return}
 const points=data.slice(-40)
 const ns='http://www.w3.org/2000/svg'
 const svg=document.createElementNS(ns,'svg')
 svg.setAttribute('viewBox','0 0 520 142');svg.setAttribute('role','img')
 const describe=({t,v})=>date(t.day)+' · '+(metric==='stars'?t.name:fmt(v,unit))
 const caption=describe(points[0])+(points.length>1?' → '+describe(points.at(-1)):'')
 svg.setAttribute('aria-label',label+' trend. '+caption)
 function node(tag,attrs){
  const e=document.createElementNS(ns,tag)
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v)
  svg.append(e);return e
 }
 const vs=points.map(p=>p.v),max=unit==='%'?100:metric==='stars'?5:Math.max(1,Math.ceil(Math.max(...vs)))
 const min=metric==='stars'?0:Math.max(0,Math.floor(Math.min(...vs)-Math.max(max*.1,1)))
 for(const y of [16,70,124]){
  node('line',{x1:46,x2:510,y1:y,y2:y,stroke:'#d6e4df'})
  node('text',{x:39,y:y+5,'text-anchor':'end',fill:'#506974','font-size':14}).textContent=fmt(max-(max-min)*(y-16)/108)
 }
 const xy=points.map(({v},i)=>[50+i*454/Math.max(1,points.length-1),124-108*(v-min)/(max-min)])
 node('polyline',{points:xy.join(' '),fill:'none',stroke:'#14786a','stroke-width':3,'stroke-linejoin':'round'})
 const selectedPoint=document.createElement('output')
 selectedPoint.className='chartPoint noPrint'
 xy.forEach(([cx,cy],i)=>{
  const dot=node('circle',{cx,cy,r:4,fill:'#14685f'})
  const show=()=>{
   const point=points[i]
   selectedPoint.textContent='Take '+(i+1)+' · '+describe(point)+(point.t.bpm&&metric!=='bpm'?' · '+point.t.bpm+' BPM':'')
   for(const c of svg.querySelectorAll('circle'))c.setAttribute('fill','#14685f')
   dot.setAttribute('fill','#bd6c07')
  }
  dot.setAttribute('tabindex','0')
  dot.setAttribute('aria-label',describe(points[i]))
  dot.onfocus=dot.onclick=dot.onpointerenter=show
  const tip=document.createElementNS(ns,'title');tip.textContent=describe(points[i]);dot.append(tip)
 })
 put(panel,'p',label+' · '+points.length+' most recent measured takes'+(metric==='mean'?' · Lower is better':''))
 panel.append(svg,selectedPoint)
 put(panel,'b',caption)
 if(points.length===1)put(panel,'p','Complete another comparable take to see a change.')
}
function skills(parent,takes){
 const box=panel(parent,'Musical skills')
 const {stats,hands}=strengths(takes)
 for(const k of ['Expected notes hit','Hits within 75 ms','Hands together','Legato','Staccato','Dynamics','Sustain pedal'])if(!stats.has(k))stats.set(k,[0,0])
 for(const [name,[pass,n]] of stats){
  const row=put(box,'div','','skillRow')
  put(row,'span',name)
  const meter=put(row,'progress');meter.max=n||1;meter.value=pass;meter.setAttribute('aria-label',name)
  put(row,'b',n?pct(pass,n)+' · '+pass+'/'+n:'No data')
 }
 put(box,'p','Hands together checks whether simultaneous notes from both hands land within 100 ms of each other. Expression and pedal need measurable Performance MIDI checks.')
 const comparison=panel(parent,'Right and left hands')
 table(comparison,['Hand','Notes hit','Mean error','Early','Late'],Object.entries(hands).map(([k,[hit,n,ms,early,late]])=>[handNames[k],n?pct(hit,n):'—',fmt(hit?ms/hit:null,' ms'),n?early:'—',n?late:'—']))
 put(comparison,'p','Early and late count hits more than 75 ms from the beat. Hand rates exclude extra keys.')
}
function kpis(root,s,prior){
 const k=put(root,'div','','reportKpis')
 const cards=[['Practice time','ms','min'],['Completed takes','count',''],['Assignments','rate','%'],['Timed accuracy','accuracy','%'],['Mean timing error','timing',' ms'],['Master pieces','masters','']]
 for(const [name,key,unit] of cards){
  const tile=put(k,'article','','card')
  put(tile,'div',name)
  put(tile,'strong',key==='ms'?(s.unknown&&s.unknown===s.count?'—':time(s.ms)):fmt(s[key],unit))
  const diff=prior&&!(key==='ms'&&(prior.unknown||s.unknown))&&Number.isFinite(prior[key])&&Number.isFinite(s[key])?s[key]-prior[key]:null
  const change=diff==null?'':diff===0?'Unchanged':(diff>0?'+':'−')+(key==='ms'?time(Math.abs(diff)):fmt(Math.abs(diff),unit==='%'?' pp':unit))
  put(tile,'span',change||'No comparison',diff&&(key==='timing'?diff<0:diff>0)?'improved':'')
  if(key==='rate')put(tile,'div',s.completed+' of '+s.assigned+' due')
 }
}
export function setupDashboard({list,save,config,back}){
 const root=$('dashboard')
 function editTarget(b){
  $('targetTitle').textContent=title(b)
  $('targetError').textContent=''
  $('pieceTempo').value=target(b)||b.bpm
  $('cancelTarget').onclick=()=>$('targetDialog').close()
  $('targetForm').onsubmit=async e=>{
   e.preventDefault()
   $('saveTarget').disabled=true
   try{
    await save(b,{...b,custom:{...b.custom,targetTempo:$('pieceTempo').value}})
    $('targetDialog').close()
    render()
   }catch(e){$('targetError').textContent=e.message}
   finally{$('saveTarget').disabled=false}
  }
  $('targetDialog').showModal()
 }
 let period='week',offset=0,selected='',metric='accuracy',group=''
 function render(){
  const day=perth(),prefs=preferences(),books=list()
  const range=rangeFor(day,period,config(),offset)
  const byBook=new Map(books.map(b=>[b,timeline(b)]))
  const filtered=selected?books.filter(b=>b.id===selected):books
  const s=totals(filtered,byBook,range.first,range.last)
  const prior=range.prior?totals(filtered,byBook,range.prior,range.end):null
  const inRange=t=>t.day>=range.first&&t.day<=range.last
  const takesFor=b=>byBook.get(b).filter(t=>inRange(t)&&t.revision===(b.revision||1))
  root.replaceChildren()
  const heading=put(root,'div','','heading')
  const titles=put(heading,'div')
  put(titles,'small','PARENT CORNER · PERTH')
  put(titles,'h1','Practice progress')
  const controls=put(heading,'div','','row noPrint')
  button(controls,'Back to Today',back)
  button(controls,'Print / Save PDF',()=>window.print(),'primary')
  const nav=put(root,'div','','row noPrint reportControls')
  picker(nav,'Report period',[['week','Lesson week'],['7','Last 7 days'],['30','Last 30 days'],['90','Last 90 days'],['all','All time']],period,v=>{period=v;offset=0;render()})
  if(period==='week'){
   button(nav,'Earlier week',()=>{offset--;render()})
   button(nav,'Later week',()=>{offset++;render()}).disabled=offset===0
  }
  picker(nav,'Report piece',[['','All pieces'],...books.map(b=>[b.id,title(b)])],selected,v=>{selected=v;group='';render()})
  const dates=(range.first?date(range.first)+' – ':'All history through ')+date(range.last)
  put(root,'h2',(selected?title(filtered[0]):'All pieces')+' · '+dates)
  if(prior)put(root,'p','Compared with '+date(range.prior)+' – '+date(range.end)+(period==='week'&&!offset?'. Current week through today versus the full previous lesson week.':''))
  kpis(root,s,prior)
  put(root,'p','Time covers completed takes with recorded durations. Timed accuracy and absolute timing error are averages per measured take. Master counts distinct full pieces played with both hands. Changes in percentages use percentage points.')
  if(s.unknown||s.missing)put(root,'p','Some older attempts lack duration or detailed results. Only available measurements are included.')
  const report=panel(root,'Lesson notes')
  const lines=[]
  for(const b of filtered){
   const ts=takesFor(b)
   const wins=ts.filter(t=>t.personalBest)
   if(wins.length)lines.push(title(b)+' · New best '+badge(top(wins))+' ('+modes[top(wins).mode]+', '+handNames[top(wins).hand]+', bars '+top(wins).bars+').')
   const base=ts.find(t=>t.bpm&&t.kind!=='drill')
   if(!base)continue
   const comparable=ts.filter(t=>groupKey(t)===groupKey(base)&&t.kind!=='drill')
   const earlier=comparable.at(-1)
   if(comparable.length>1){
    const delta=base.accuracy-earlier.accuracy
    if(Math.abs(delta)>=1)lines.push(title(b)+' · Accuracy '+(delta>0?'rose':'fell')+' from '+fmt(earlier.accuracy,'%')+' to '+fmt(base.accuracy,'%')+' at '+earlier.bpm+' → '+base.bpm+' BPM ('+handNames[base.hand]+', bars '+base.bars+').')
   }
   const weak=barStats(comparable,prefs).find(x=>x.weak>=2)
   if(weak)lines.push(title(b)+' · Ask the teacher about bar '+weak.bar+' ('+weak.weak+' flagged takes). '+weak.note)
  }
  if(s.assigned>s.completed)lines.push((s.assigned-s.completed)+' daily assignments unfinished in this period, including any still due today.')
  if(!lines.length)lines.push(s.count?'No recurring issue or comparable change yet. Repeat the same passage to check consistency.':'No completed takes in this period.')
  const ul=put(report,'ul')
  for(const line of lines)put(ul,'li',line)
  if(!offset){
   const picks=suggestions(filtered,day,prefs,lessonWeek(day,0,config()).first)
   if(picks.length)put(report,'h3','Current practice priorities')
   for(const r of picks)put(report,'p',title(r.b)+' · '+scope(r)+(r.bpm?' · '+r.bpm+' BPM':'')+'. '+r.why)
  }
  const grid=put(root,'div','','reportGrid')
  const history=panel(grid,'Piece progression')
  const groups=new Map()
  for(const b of filtered)for(const t of takesFor(b)){
   const k=JSON.stringify([b.id,groupKey(t),t.kind==='drill'])
   if(!groups.has(k))groups.set(k,{b,series:[]})
   groups.get(k).series.push(t)
  }
  const sorted=[...groups].sort((a,b)=>b[1].series[0].time-a[1].series[0].time)
  if(!groups.has(group))group=sorted[0]?.[0]||''
  const scoped=groups.get(group)
  if(scoped){
   const options=sorted.map(([k,{b,series}])=>{
    const t=series[0]
    return [k,title(b)+' · '+scope({...t,bars:t.full||t.kind==='whole'?'':t.bars})+(t.kind==='drill'?' · Drill':'')]
   })
   const selection=put(history,'div','','reportControls noPrint')
   picker(selection,'Compare same passage',options,group,k=>{group=k;render()})
   picker(selection,'Progress metric',Object.entries(metrics).map(([k,[v]])=>[k,v]),metric,k=>{metric=k;render()})
   put(history,'h3',options.find(o=>o[0]===group)[1])
   trend(history,scoped.series,metric)
   const best=top(scoped.series)
   if(best){
    const label=put(history,'p','Best rank · '+badge(best))
    rankIcon(label,best.mode,best.name)
   }
   const rows=barStats(scoped.series,prefs).sort((a,b)=>a.bar-b.bar)
   if(rows.length){
    put(history,'h3','Bar review')
    table(history,['Bar','Accuracy','Timing','Flagged','Pattern'],rows.map(r=>[r.bar,fmt(r.accuracy,'%'),fmt(r.mean,' ms'),r.weak+'/'+r.rows.length,r.note||'—']))
   }
  }else put(history,'p','Complete a take on the current score version to see a trend.')
  const column=put(grid,'div')
  skills(column,s.takes)
  put(column,'p','Skills cover the report selection. Detailed bar and hand tracking starts with this update and uses the latest 500 takes per piece. Earlier summaries remain available where recorded.')
  const repertoire=panel(root,'Repertoire')
  table(repertoire,['Piece','Last tempo','Target','Best full rank','Status'],filtered.map(b=>{
   const ts=takesFor(b).filter(t=>full(t)&&t.bpm)
   const rank=top(ts),d=details(b)
   const targetBpm=target(b)
   return [cell=>button(cell,title(b),()=>{selected=b.id;group='';render();root.scrollIntoView()}),fmt(ts[0]?.bpm,' BPM'),cell=>{
    const btn=button(cell,targetBpm?fmt(targetBpm,' BPM'):'Set target',()=>editTarget(b))
    btn.setAttribute('aria-label','Edit target BPM for '+title(b))
   },cell=>{
    cell.textContent=rank?modes[rank.mode]+' · '+badge(rank):'—'
    if(rank)rankIcon(cell,rank.mode,rank.name)
   },d.status]
  }))
  put(repertoire,'p','Latest tempo and best timed rank use both hands on the full current score within the selected period. Select a target to change it. Practice status comes from Library → Details. A dash means no matching data.')
 }
 return (weekOffset=0)=>{
  period='week';offset=Math.min(0,weekOffset);selected='';group=''
  $('todayHome').hidden=true;root.hidden=false
  render();root.scrollIntoView()
 }
}
