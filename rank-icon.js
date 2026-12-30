import {ranks,gems} from './score.js'

// The sprite is arranged lowest to highest. Always leave the rank name in text.
export function rankIcon(host,mode,name){
 if(mode==='wait'){
  const gem=gems.find(g=>g.name===name)
  if(!gem)return
  const icon=document.createElement('span')
  icon.className='rankIcon'
  icon.dataset.mode=mode
  icon.dataset.rank=name
  icon.setAttribute('aria-hidden','true')
  const art=document.getElementById('gem').cloneNode(true)
  art.removeAttribute('id')
  art.style.color=gem.color
  icon.append(art)
  host.prepend(icon)
  return
 }
 if(mode!=='along'&&mode!=='performance')return
 const index=ranks.findIndex(rank=>rank.name===name)
 if(index<0)return
 const icon=document.createElement('span')
 icon.className='rankIcon'
 icon.setAttribute('aria-hidden','true')
 icon.dataset.mode=mode
 icon.dataset.rank=name
 icon.style.backgroundPosition=(100-index*25)+'% '+(mode==='performance'?100:0)+'%'
 host.prepend(icon)
}
