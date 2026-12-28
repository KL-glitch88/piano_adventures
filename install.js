const install = document.getElementById('installApp')
const help = document.getElementById('installHelp')
const standalone = matchMedia('(display-mode: standalone)')
let promptEvent
function update() {
  install.hidden = standalone.matches || !!navigator.standalone
}
update()
standalone.addEventListener('change', update)
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault()
  promptEvent = event
})
window.addEventListener('appinstalled', () => {
  promptEvent = null
  install.hidden = true
  help.close()
})
install.onclick = async () => {
  const event = promptEvent
  promptEvent = null
  if (event) {
    try {
      await event.prompt()
      if ((await event.userChoice).outcome === 'accepted') install.hidden = true
      return
    } catch { /* The browser menu remains available. */ }
  }
  help.showModal()
}
