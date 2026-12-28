// All clocks use quarter-note units. The last boundary is the end of the score.
export function boundary(score,i){
 const m=score.measures?.[i]
 if(m?.at!=null)return m.at
 if(i===score.measures?.length&&score.end!=null)return score.end
 return i*score.size
}
export function barAt(measures,beat){
 let lo=0,hi=measures.length
 while(lo+1<hi){
  const mid=(lo+hi)>>1
  if(measures[mid].at<=beat)lo=mid
  else hi=mid
 }
 return lo
}
export function pulseAt(measure,beat){
 const unit=4/Number((measure.timeSignature||'4/4').split('/')[1])
 const tick=Math.floor((beat-measure.at)/unit)
 return {at:measure.at+tick*unit,accent:tick===0}
}
