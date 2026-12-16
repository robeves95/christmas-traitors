// Room sound, made in the browser: a low drone under the game, wind at night, a toll for reveals,
// ticks for the last ten seconds of a timer. Nothing is downloaded.

type Mood = 'off' | 'day' | 'night' | 'tension';

class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private drone!: GainNode;
  private wind!: GainNode;
  private filter!: BiquadFilterNode;
  private mood: Mood = 'off';
  private duck = 1;

  start() {
    if (this.ctx) { void this.ctx.resume(); return; }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(ctx.destination);

    // Drone: a low fifth through a slowly moving filter.
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 380;
    this.filter.Q.value = 3;
    this.drone = ctx.createGain();
    this.drone.gain.value = 0;
    this.filter.connect(this.drone).connect(this.master);
    for (const [f, type, g] of [[55, 'sawtooth', 0.05], [55.4, 'sawtooth', 0.05], [82.4, 'triangle', 0.06], [110, 'sine', 0.03]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og).connect(this.filter);
      o.start();
    }
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 160;
    lfo.connect(lfoGain).connect(this.filter.frequency);
    lfo.start();

    // Wind: filtered noise that swells.
    const noise = ctx.createBufferSource();
    const buf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; data[i] = last * 3.5; }
    noise.buffer = buf;
    noise.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 500;
    bp.Q.value = 0.6;
    this.wind = ctx.createGain();
    this.wind.gain.value = 0;
    noise.connect(bp).connect(this.wind).connect(this.master);
    noise.start();
    const wl = ctx.createOscillator();
    wl.frequency.value = 0.08;
    const wlg = ctx.createGain();
    wlg.gain.value = 260;
    wl.connect(wlg).connect(bp.frequency);
    wl.start();
    this.apply();
  }

  setMood(m: Mood) {
    if (m === this.mood) return;
    this.mood = m;
    this.apply();
  }

  /** Quieter while the host speaks. */
  setDuck(on: boolean) {
    this.duck = on ? 0.35 : 1;
    this.apply();
  }

  private apply() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const drone = { off: 0, day: 0.32, night: 0.42, tension: 0.6 }[this.mood] * this.duck;
    const wind = { off: 0, day: 0, night: 0.5, tension: 0.08 }[this.mood] * this.duck;
    this.drone.gain.cancelScheduledValues(t);
    this.drone.gain.setTargetAtTime(drone, t, 1.2);
    this.wind.gain.cancelScheduledValues(t);
    this.wind.gain.setTargetAtTime(wind, t, 1.5);
    this.filter.frequency.setTargetAtTime(this.mood === 'tension' ? 520 : 360, t, 2);
  }

  /** A deep bell: for banishments and reveals. */
  toll(pitch = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const [ratio, gain, decay] of [[0.5, 0.5, 5], [1, 0.35, 4], [1.19, 0.18, 3], [2.0, 0.12, 2.5], [2.76, 0.07, 1.6]] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = 196 * pitch * ratio;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain * 0.5, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + decay);
    }
  }

  /** A low hit with a shimmer: the Traitor reveal. */
  boom() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(32, t + 1.2);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 2.3);
    this.toll(0.94);
  }

  /** A warm chord: the Faithful reveal and good news. */
  chord() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    [261.6, 329.6, 392, 523.3].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t + i * 0.06);
      g.gain.linearRampToValueAtTime(0.09, t + i * 0.06 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
      o.connect(g).connect(this.master);
      o.start(t + i * 0.06);
      o.stop(t + 3.1);
    });
  }

  tick(last = false) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = last ? 660 : 1500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(last ? 0.12 : 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (last ? 0.6 : 0.05));
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = last ? 660 : 2200;
    o.connect(f).connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.7);
  }
}

export const sound = new Sound();
