import {Grand} from './grand.js'
import { midiToFrequency } from './music-utils.js';

export class AudioEngine {
  constructor() {
    this.settings={master:80,room:15,click:50,voice:'grand'}; this.grand=new Grand(); this.voices=new Map();
    this.ctx = null;
    this.masterGain = null;
  }

  silence(){
    for(const osc of this.clicks||[])osc.stop()
    this.clicks?.clear()
    this.revision=(this.revision||0)+1
    for(const stop of [...this.voices.values()])stop()
    this.voices.clear()
    if(this.bus){
      const bus=this.bus,wet=this.wet
      wet.gain.setTargetAtTime(0,this.ctx.currentTime,.02)
      bus.gain.setTargetAtTime(0,this.ctx.currentTime,.009)
      setTimeout(()=>bus.disconnect(),90)
      this.bus=null;this.guideGain=null;this.listenGain=null
    }
  }
  mixer(){
    if(this.bus)return this.bus
    const c=this.ctx,b=this.bus=c.createGain(),room=c.createConvolver(),wet=this.wet=c.createGain()
    const ir=c.createBuffer(2,Math.floor(c.sampleRate*1.55),c.sampleRate)
    for(let i=0;i<2;i++){
      const a=ir.getChannelData(i)
      for(let j=Math.floor(c.sampleRate*.018);j<a.length;j++)a[j]=(Math.random()*2-1)*(1-j/a.length)**3
    }
    room.buffer=ir;wet.gain.value=this.settings.room/100
    b.connect(this.masterGain);b.connect(room).connect(wet).connect(this.masterGain)
    return b
  }
  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.settings.master/100;
      const limit=this.ctx.createDynamicsCompressor()
      limit.threshold.value=-9; limit.ratio.value=6; limit.attack.value=.003
      // Smoothly round off peaks above 80% of full scale after compression.
      const ceiling=this.ctx.createWaveShaper()
      ceiling.curve=Float32Array.from({length:4097},(_,i)=>{
        const x=i/2048-1
        return Math.abs(x)<=.8?x:Math.sign(x)*(.8+.18*Math.tanh((Math.abs(x)-.8)/.18))
      })
      this.masterGain.connect(limit).connect(ceiling).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }


  setGuideVolume(level){
    this.guideLevel=level
    if(this.guideGain)this.guideGain.gain.setTargetAtTime(level,this.ctx.currentTime,.01)
  }
  guideMixer(){
    if(!this.guideGain){
      this.guideGain=this.ctx.createGain()
      this.guideGain.gain.value=this.guideLevel??.5
      this.guideGain.connect(this.mixer())
    }
    return this.guideGain
  }
  playListenNote(midi,duration,velocity=.72,balance=1,when){
    const db=Number(this.settings.boost)||0
    if(!db)return this.playNote(midi,duration,velocity,balance,false,false,null,when)
    const ctx=this.ensureContext()
    if(!this.listenGain){
      this.listenGain=ctx.createGain()
      const peaks=ctx.createDynamicsCompressor()
      peaks.threshold.value=-2
      peaks.knee.value=0
      peaks.ratio.value=8
      peaks.attack.value=0
      peaks.release.value=.15
      // Cancel the Web Audio compressor's automatic makeup gain.
      const trim=ctx.createGain()
      trim.gain.value=10**(peaks.threshold.value*(1-1/peaks.ratio.value)*.6/20)
      this.listenGain.connect(peaks).connect(trim).connect(this.mixer())
    }
    this.listenGain.gain.value=10**(db/20)
    this.playNote(midi,duration,velocity,balance,false,false,this.listenGain,when)
  }
  playNote(midi,durationSec=.6,velocity=.72,balance=1,preview=false,guide=false,destination=null,when){
    const c=this.ensureContext(),s=this.settings
    if(!balance||!s.master)return
    const voice=s.voice==='grand'&&this.grand.get(c,midi,velocity,s.layers)
    if(!voice&&preview&&s.voice==='grand'){
      const revision=this.revision
      const loading=this.grand.load(c,Math.round(midi/3)*3,8)
      Promise.race([loading,new Promise(resolve=>setTimeout(resolve,90))]).then(()=>{
        if(revision===this.revision)this.playNote(midi,durationSec,velocity,balance)
      })
      return
    }
    const output=destination??(guide?this.guideMixer():this.mixer())
    if(!voice)return this.synth(midi,durationSec,velocity*balance,output,when)
    const now=when??c.currentTime,d=Math.max(.045,durationSec)
    const src=c.createBufferSource(),gain=c.createGain(),tone=c.createBiquadFilter()
    src.buffer=voice.buffer;src.playbackRate.value=2**((midi-voice.root)/12)
    tone.type='lowpass';tone.frequency.value=1600+velocity**1.6*14000
    const level=balance*velocity*(voice.layer===4 ? 2 : voice.layer===12 ? .83 : 1.15)
    gain.gain.setValueAtTime(level,now)
    gain.gain.setTargetAtTime(0,now+d,midi<48 ? .105 : .065)
    src.connect(tone).connect(gain).connect(output)
    const key=guide?'guide-'+midi:midi
    this.voices.get(key)?.(now)
    const release=(at=c.currentTime)=>{
      gain.gain.cancelAndHoldAtTime?.(at)
      gain.gain.setTargetAtTime(0,at,.012)
      src.stop(at+.075)
    }
    this.voices.set(key,release)
    src.onended=()=>{if(this.voices.get(key)===release)this.voices.delete(key)}
    src.start(now,voice.offset||0);src.stop(now+d+.72)
  }
  synth(midi,durationSec,velocity,output=this.mixer(),when){
    const ctx = this.ensureContext();
    const now = when??ctx.currentTime;
    const freq = midiToFrequency(midi);
    const dur = Math.max(0.08, durationSec);
    const gainPeak = Math.max(0.05, Math.min(0.45, velocity * 0.34));

    // Gentle lowpass filter that brightens on attack and warms on decay
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(5200, freq * 6), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 1.8), now + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(gainPeak, now + 0.01);
    env.gain.exponentialRampToValueAtTime(gainPeak * 0.45, now + Math.min(0.22, dur * 0.4));
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur + 0.14);

    // Layered oscillators for warm piano timbre
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.value = 0.22;

    const osc3 = ctx.createOscillator();
    osc3.type = 'sine';
    osc3.frequency.setValueAtTime(freq * 3, now);
    const osc3Gain = ctx.createGain();
    osc3Gain.gain.value = 0.07;

    osc1.connect(filter);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    osc3.connect(osc3Gain);
    osc3Gain.connect(filter);

    filter.connect(env);
    env.connect(output);

    osc1.start(now);
    osc2.start(now);
    osc3.start(now);

    const stopAt = now + dur + 0.18;
    osc1.stop(stopAt);
    osc2.stop(stopAt);
    osc3.stop(stopAt);
  }

  /**
   * Crisp woodblock-style metronome click.
   */
  playMetronomeClick(isDownbeat = false,when) {
    if(!this.settings.click||!this.settings.master)return
    const ctx = this.ensureContext();
    const now = when??ctx.currentTime;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = 'sine';
    const startFreq = isDownbeat ? 1180 : 820;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.65, now + 0.045);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime((isDownbeat ? 0.34 : 0.2)*this.settings.click/50, now + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(env);
    env.connect(this.masterGain);

    this.clicks??=new Set()
    this.clicks.add(osc)
    osc.onended=()=>this.clicks.delete(osc)
    osc.start(now);
    osc.stop(now + 0.065);
  }
}
