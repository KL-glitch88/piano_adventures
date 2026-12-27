import { midiToFrequency } from './music-utils.js';

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
  }

  silence() {
    if (!this.masterGain) return;
    this.masterGain.disconnect();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.65;
    this.masterGain.connect(this.ctx.destination);
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.65;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    return this.ctx;
  }

  /**
   * Play a warm synthesized piano tone for a given MIDI note.
   */
  playNote(midi, durationSec = 0.6, velocity = 0.72) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;
    const freq = midiToFrequency(midi);
    const dur = Math.max(0.08, Math.min(30, durationSec));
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
    env.connect(this.masterGain);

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
  playMetronomeClick(isDownbeat = false) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = 'sine';
    const startFreq = isDownbeat ? 1180 : 820;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.65, now + 0.045);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(isDownbeat ? 0.34 : 0.2, now + 0.003);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(env);
    env.connect(this.masterGain);

    osc.start(now);
    osc.stop(now + 0.065);
  }
}
