// Seconds in the audio graph, milliseconds on the DOM/MIDI clock, quarters in scores.
export function outputTime(ctx,stamp,settings,now=performance.now()){
 const sample=settings.autoLatency&&ctx.getOutputTimestamp?.()
 const valid=sample?.performanceTime>0&&sample.contextTime>0&&Math.abs(now-sample.performanceTime)<1000
 const delay=settings.autoLatency?(ctx.baseLatency||0)+(ctx.outputLatency||0):0
 const audible=valid?sample.contextTime+(stamp-sample.performanceTime)/1000:
   ctx.currentTime+(stamp-now)/1000-delay
 return audible-(settings.avMs||0)/1000
}

// Count from the missing part of the bar. A fractional pickup enters
// between clicks, so retain the fractional duration on the audio clock.
export function leadIn(measure){
 const [beats,denominator]=measure.timeSignature.split('/').map(Number)
 const unit=4/denominator
 const count=measure.pickup?beats-measure.size/unit:beats
 return {count:count>0?count:beats,unit}
}

export function transport({ctx,settings,bpm,passage,notes,plan,offset=0,count=0,unit=1,loop,emit}){
 const seconds=60/bpm
 const time=b=>(plan?plan.time(b):b)*seconds
 const duration=time(passage.length)
 if(!(duration>0))throw Error('Empty passage')
 const initial=time(offset)
 const events=[]
 for(let i=0;i<count;i++)events.push({at:(i-count)*unit*seconds,count:true,accent:i===0})
 const intro=events.length
 for(let b=0;b<passage.length-1e-7;){
  const m=passage.current(b)
  const step=4/Number(m.timeSignature.split('/')[1])
  const end=Math.min(passage.length,m.at+m.size)
  if(!(end>b&&step>0))throw Error('Invalid measure duration')
  // Anchor pickup pulses to the following downbeat, even on repeats.
  const first=m.pickup?end-Math.floor(m.size/step+1e-7)*step:m.at
  for(let j=0;first+j*step<end-1e-7;j++)events.push({at:time(Math.max(m.at,first+j*step)),accent:j===0&&!m.pickup})
  b=end
 }
 for(const note of notes)events.push({at:time(note.at),off:time(note.off),note})
 events.sort((a,b)=>a.at-b.at)
 const origin=ctx.currentTime+.06+count*unit*seconds-initial
 let index=0,cycle=0,timer
 function pump(){
  const now=ctx.currentTime
  // Skip expired cycles after a background suspension. Never burst old attacks.
  if(loop&&now>origin+(cycle+1)*duration){
   cycle=Math.floor((now-origin)/duration)
   index=intro
  }
  for(;;){
   if(index===events.length){
    if(!loop||index===intro)return
    cycle++;index=intro
   }
   const e=events[index]
   const start=origin+cycle*duration
   let when=start+e.at
   if(!cycle&&offset&&e.at<initial-1e-7){
    if(!e.note||e.off<=initial){index++;continue}
    when=start+initial
   }
   if(when>now+.1)return
   index++
   if(when<now-.04)continue
   const actual=Math.max(now,when)
   if(!e.note||start+e.off>actual)emit(e,actual,start+e.off-actual,cycle)
  }
 }
 function read(stamp=performance.now(),midi=false){
  const t=outputTime(ctx,stamp-(midi?(settings.midiMs||0):0),settings)-origin
  const round=loop?Math.max(0,Math.floor(t/duration)):0
  const local=(t-round*duration)/seconds
  return {round,beat:plan&&local>=0?plan.beat(local):local}
 }
 return {origin,duration,read,pump,start(){pump();timer=setInterval(pump,25)},stop(){clearInterval(timer)}}
}

// Trim only measured leading silence. Preserve a 2 ms attack margin and leave
// ambiguous or unusually long quiet attacks untouched.
export function onset(buffer){
 const rate=buffer.sampleRate
 let first=Math.floor(rate*.05)
 const limit=first
 for(let c=0;c<buffer.numberOfChannels;c++){
  const data=buffer.getChannelData(c)
  for(let i=0;i<first;i++)if(Math.abs(data[i])>.0001){first=i;break}
 }
 return first===limit?0:Math.max(0,first/rate-.002)
}
