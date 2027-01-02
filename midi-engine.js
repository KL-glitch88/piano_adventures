/**
 * Web MIDI API handler for USB & Bluetooth MIDI piano keyboards.
 */
export class MidiEngine {
  constructor({ onNoteOn, onNoteOff, onStatusChange, onSustain }) {
    this.onSustain = onSustain
    this.onNoteOn = onNoteOn || (() => {});
    this.onNoteOff = onNoteOff || (() => {});
    this.onStatusChange = onStatusChange || (() => {});
    this.access = null;
    this.connectedDevices = []; this.active=new Map();
    this.attacks=new Map()
  }

  isSupported() {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  connect() {
    if(this.pending)return this.pending
    if(this.access){
      this._bindInputs()
      return Promise.resolve(true)
    }
    this.pending=this._request().finally(()=>{this.pending=null})
    return this.pending
  }

  async _request() {
    if (!this.isSupported()) {
      this.onStatusChange({
        connected: false,
        devices: [],
        message: 'Web MIDI not supported in this browser (use Chrome/Edge on desktop/Android, or tap on-screen keys)',
      });
      return false;
    }

    try {
      this.access = await navigator.requestMIDIAccess();
      this.access.onstatechange = () => this._bindInputs();
      this._bindInputs();
      return true;
    } catch (err) {
      this.onStatusChange({
        connected: false,
        devices: [],
        message: `MIDI access denied: ${err.message}`,
      });
      return false;
    }
  }

  selectInput(id){
    this.inputId=id
    this._bindInputs()
  }

  _bindInputs() {
    if (!this.access) return;
    const devices = [];
    const ports=[...this.access.inputs.values()].filter(p=>p.state==='connected')
    const current=ports.find(p=>p.id===this.inputId)||ports[0]
    this.inputId=current?.id
    devices.push(...ports.map(input=>input.name || 'MIDI Keyboard'))
    for(const input of this.access.inputs.values()){
      if(input!==current)input.onmidimessage=null
    }
    if(current!==this.input){
      if(this.input)this.input.onmidimessage=null
      this.input=current
      this.attacks.clear()
      if(current)current.onmidimessage=msg=>{
        if(current===this.input)this._handleMessage(msg)
      }
    }
    this.connectedDevices = devices;
    this.onStatusChange({
      connected: devices.length > 0,
      devices,ports,current,
      message: devices.length > 0
        ? `Connected: ${current.name||devices[0]}`
        : 'MIDI ready — plug in a USB or Bluetooth keyboard',
    });
  }

  sendNote(note,seconds,strength,when=performance.now()){
    const port=this.port
    if(!port)return false
    if(strength<=0)return true
    try{
      this.active.get(note)?.(when)
      port.send([0x90,note,Math.min(127,Math.max(1,Math.round(strength*127)))],when)
      const release=(at=performance.now())=>{
        clearTimeout(timer)
        this.active.delete(note)
        try{port.send([0x80,note,0],at)}catch{}
      }
      const end=when+Math.max(25,seconds*1000)
      // Keep note-off cancellable until release so a retrigger cannot be cut short.
      const timer=setTimeout(()=>release(end),Math.max(0,end-performance.now()))
      this.active.set(note,release)
      return true
    }catch{
      this.panic();this.port=undefined
      this.onFailure?.()
      return false
    }
  }
  panic(){
    if(this.active.size)try{this.port?.clear?.()}catch{}
    for(const release of [...this.active.values()])release()
  }
  _handleMessage(event) {
    const [status, data1, data2] = event.data;
    const cmd = status & 0xf0;
    if (cmd === 0xb0 && data1 === 64) {
      this.onSustain?.(data2 >= 64, event.timeStamp)
    } else if (cmd === 0x90 && data2 > 0) {
      // Layered voices can send the same attack on several channels.
      // A release always permits a new attack, even for very fast repeats.
      const time=event.timeStamp??performance.now()
      const previous=this.attacks.get(data1)
      if(previous!=null&&time>=previous&&time-previous<18)return
      this.attacks.set(data1,time)
      this.onNoteOn(data1, data2 / 127, event.timeStamp);
    } else if (cmd === 0x80 || (cmd === 0x90 && data2 === 0)) {
      this.attacks.delete(data1)
      this.onNoteOff(data1, event.timeStamp);
    }
  }
}
