import {ranks} from './score.js'

// The sprite is arranged lowest to highest. Always leave the rank name in text.
export function rankIcon(host,mode,name){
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
