/**
 * Web MIDI API handler for USB & Bluetooth MIDI piano keyboards.
 */
export class MidiEngine {
  constructor({ onNoteOn, onNoteOff, onStatusChange }) {
    this.onNoteOn = onNoteOn || (() => {});
    this.onNoteOff = onNoteOff || (() => {});
    this.onStatusChange = onStatusChange || (() => {});
    this.access = null;
    this.connectedDevices = [];
  }

  isSupported() {
    return typeof navigator !== 'undefined' && typeof navigator.requestMIDIAccess === 'function';
  }

  async connect() {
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

  _bindInputs() {
    if (!this.access) return;
    const devices = [];
    for (const input of this.access.inputs.values()) {
      if (input.state === 'connected') {
        devices.push(input.name || 'MIDI Keyboard');
        input.onmidimessage = (msg) => this._handleMessage(msg);
      }
    }
    this.connectedDevices = devices;
    this.onStatusChange({
      connected: devices.length > 0,
      devices,
      message: devices.length > 0
        ? `Connected: ${devices[0]}`
        : 'MIDI ready — plug in a USB or Bluetooth keyboard',
    });
  }

  _handleMessage(event) {
    const [status, data1, data2] = event.data;
    const cmd = status & 0xf0;
    if (cmd === 0x90 && data2 > 0) {
      // Note On
      this.onNoteOn(data1, data2 / 127);
    } else if (cmd === 0x80 || (cmd === 0x90 && data2 === 0)) {
      // Note Off
      this.onNoteOff(data1);
    }
  }
}
