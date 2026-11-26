// Kestrel Ridge Run sounds: everything is synthesised with WebAudio, so
// the game ships no audio files at all. The engine is a low sawtooth pair
// whose pitch follows the throttle, with filtered noise for the wind; rings
// chime, the low-fuel alarm beeps, and a landing is a soft thud.

export class SoundBank {
  constructor() {
    this.context = null;
    this.muted = false;
    this.engineOscA = null;
    this.engineOscB = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
  }

  // Browsers only let audio start after a gesture, so call this from the
  // first key press or click.
  ensure() {
    if (this.context) {
      if (this.context.state === 'suspended') this.context.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    this.context = ctx;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineGain.connect(ctx.destination);

    this.engineOscA = ctx.createOscillator();
    this.engineOscA.type = 'sawtooth';
    this.engineOscA.frequency.value = 55;
    this.engineOscA.connect(this.engineGain);
    this.engineOscA.start();

    this.engineOscB = ctx.createOscillator();
    this.engineOscB.type = 'sawtooth';
    this.engineOscB.frequency.value = 82;
    const oscBGain = ctx.createGain();
    oscBGain.gain.value = 0.4;
    this.engineOscB.connect(oscBGain);
    oscBGain.connect(this.engineGain);
    this.engineOscB.start();

    // Wind: looped noise through a low-pass filter.
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 400;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(ctx.destination);
    noise.start();
  }

  // Called every frame while flying: engine note follows throttle, wind
  // follows speed.
  update(throttle, speedKts, flying) {
    if (!this.context || this.muted) return;
    const t = this.context.currentTime;
    const engineLevel = flying ? 0.05 + throttle * 0.075 : 0;
    this.engineGain.gain.setTargetAtTime(engineLevel, t, 0.1);
    const freq = 48 + throttle * 55 + speedKts * 0.12;
    this.engineOscA.frequency.setTargetAtTime(freq, t, 0.1);
    this.engineOscB.frequency.setTargetAtTime(freq * 1.5, t, 0.1);
    this.windGain.gain.setTargetAtTime(flying ? speedKts * 0.00035 : 0, t, 0.2);
    this.windFilter.frequency.setTargetAtTime(300 + speedKts * 6, t, 0.2);
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.context) {
      const t = this.context.currentTime;
      this.engineGain.gain.setTargetAtTime(muted ? 0 : 0.08, t, 0.05);
      this.windGain.gain.setTargetAtTime(0, t, 0.05);
    }
  }

  // A short chime: two sine notes a fifth apart.
  chime() {
    if (!this.context || this.muted) return;
    const ctx = this.context;
    [660, 990].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const gain = ctx.createGain();
      const start = ctx.currentTime + i * 0.09;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.22, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.55);
    });
  }

  // A soft landing thud: a low sine drop plus a noise burst.
  thud() {
    if (!this.context || this.muted) return;
    const ctx = this.context;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(45, ctx.currentTime + 0.25);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.5, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.32);
  }

  // A crash is a louder, rougher noise burst.
  crash() {
    if (!this.context || this.muted) return;
    const ctx = this.context;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = 0.5;
    noise.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
  }

  // Two-beep low-fuel alarm.
  alarm() {
    if (!this.context || this.muted) return;
    const ctx = this.context;
    [0, 0.22].forEach((delay) => {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = 880;
      const gain = ctx.createGain();
      const start = ctx.currentTime + delay;
      gain.gain.setValueAtTime(0.08, start);
      gain.gain.setValueAtTime(0, start + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
  }
}
