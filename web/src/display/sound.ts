// Room sound, made in the browser: a low drone under the game, wind at night, a toll for reveals,
// ticks for the last ten seconds of a timer, and an original theme for the title and the credits.
// Nothing is downloaded, unless the family uploads a theme track of their own.

type Mood = 'off' | 'day' | 'night' | 'tension';

class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private drone!: GainNode;
  private wind!: GainNode;
  private filter!: BiquadFilterNode;
  private mood: Mood = 'off';
  private duck = 1;
  private themeOut: GainNode | null = null;
  private track: HTMLAudioElement | null = null;
  private trackFade: number | undefined;
  private noiseBuf: AudioBuffer | null = null;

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
    const under = this.themeOut || this.track ? 0.15 : 1; // the theme has the room to itself
    const drone = { off: 0, day: 0.32, night: 0.42, tension: 0.6 }[this.mood] * this.duck * under;
    const wind = { off: 0, day: 0, night: 0.5, tension: 0.08 }[this.mood] * this.duck * under;
    this.drone.gain.cancelScheduledValues(t);
    this.drone.gain.setTargetAtTime(drone, t, 1.2);
    this.wind.gain.cancelScheduledValues(t);
    this.wind.gain.setTargetAtTime(wind, t, 1.5);
    this.filter.frequency.setTargetAtTime(this.mood === 'tension' ? 520 : 360, t, 2);
    this.themeOut?.gain.setTargetAtTime(0.85 * this.duck, t, 0.4);
    if (this.track) this.track.volume = 0.8 * this.duck;
  }

  // ---- the theme ---------------------------------------------------------------------------

  /** Plays the family's own track if there is one, else the built-in theme. Once, then silence. */
  theme(track: string | null) {
    if (!this.ctx || this.themeOut || this.track) return;
    if (track) {
      const a = new Audio(track);
      a.volume = 0.8 * this.duck;
      a.onended = () => { if (this.track === a) { this.track = null; this.apply(); } };
      this.track = a;
      a.play().catch(() => { this.track = null; this.apply(); });
    } else {
      this.composeTheme();
    }
    this.apply();
  }

  stopTheme() {
    const ctx = this.ctx;
    if (!ctx) return;
    const out = this.themeOut;
    if (out) {
      out.gain.cancelScheduledValues(ctx.currentTime);
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.5);
      setTimeout(() => out.disconnect(), 3000);
      this.themeOut = null;
    }
    const a = this.track;
    if (a) {
      this.track = null;
      clearInterval(this.trackFade);
      this.trackFade = window.setInterval(() => {
        a.volume = Math.max(0, a.volume - 0.05);
        if (a.volume === 0) { a.pause(); clearInterval(this.trackFade); }
      }, 100);
    }
    this.apply();
  }

  /**
   * An original theme in D minor, about forty seconds: a pulsing string ostinato over
   * Dm, Bb, Gm, A; then the bass and timpani; then a bell tune with sleigh bells; then a timpani
   * roll into a final chord that rings out.
   */
  private composeTheme() {
    const ctx = this.ctx!;
    const out = ctx.createGain();
    out.gain.value = 0.85 * this.duck;
    out.connect(this.master);
    this.themeOut = out;
    const beat = 60 / 92;
    const t0 = ctx.currentTime + 0.15;
    const at = (bar: number, b = 0) => t0 + (bar * 4 + b) * beat;
    const chords = [[50, 57, 62, 65], [46, 53, 58, 62], [43, 50, 55, 58], [45, 52, 57, 61]];
    const arp = [0, 2, 1, 2, 0, 2, 3, 2];
    const bars = 12;
    for (let bar = 0; bar < bars; bar++) {
      const ch = chords[bar % 4];
      const swell = Math.min(1, 0.45 + bar * 0.06);
      arp.forEach((k, i) => this.string(out, ch[k], at(bar, i / 2), beat * 0.42, 0.09 * swell, 700 + bar * 120));
      if (bar >= 2) this.pad(out, ch[0] - 12, at(bar), beat * 4, 0.07, 420);
      if (bar >= 2 && bar < bars - 1) this.timpani(out, at(bar), bar % 4 === 3 ? 0.5 : 0.35, ch[0] - 24);
      if (bar >= 6) {
        this.pad(out, ch[1] + 12, at(bar), beat * 4, 0.025, 1600);
        this.pad(out, ch[3] + 12, at(bar), beat * 4, 0.02, 1600);
        for (let e = 0; e < 8; e++) this.jingle(out, at(bar, e / 2), e % 2 ? 0.02 : 0.035);
      }
    }
    // The bell tune, bars 6 to 9.
    const tune: [number, number, number][] = [
      [6, 0, 81], [6, 2, 77], [6, 3, 76], [7, 0, 74], [7, 3, 77],
      [8, 0, 79], [8, 2, 82], [8, 3, 81], [9, 0, 81], [9, 2, 76], [9, 3, 73],
      [10, 0, 74], [10, 2, 77], [11, 0, 76], [11, 2, 73],
    ];
    for (const [bar, b, n] of tune) this.bell(out, n, at(bar, b), 0.1);
    // The roll and the last chord.
    for (let i = 0; i < 16; i++) this.timpani(out, at(bars - 1, i / 4), 0.08 + i * 0.022, 38);
    const end = at(bars);
    this.timpani(out, end, 0.7, 38);
    for (const n of [38, 50, 57, 62, 65, 69]) this.pad(out, n, end, 5, n < 45 ? 0.08 : 0.05, 1200);
    this.bell(out, 74, end, 0.1);
    this.bell(out, 62, end + beat * 2, 0.06);
    const done = end + 6;
    setTimeout(() => { if (this.themeOut === out) { this.themeOut = null; out.disconnect(); this.apply(); } }, (done - ctx.currentTime) * 1000);
  }

  private static hz(n: number) { return 440 * 2 ** ((n - 69) / 12); }

  /** A bowed note: two detuned saws through a soft filter. */
  private string(dest: AudioNode, n: number, t: number, dur: number, gain: number, cutoff: number) {
    const ctx = this.ctx!;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.02);
    g.gain.setTargetAtTime(0, t + dur, 0.08);
    f.connect(g).connect(dest);
    for (const d of [-6, 6]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = Sound.hz(n);
      o.detune.value = d;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.6);
    }
  }

  /** A held note that fades in and out. */
  private pad(dest: AudioNode, n: number, t: number, dur: number, gain: number, cutoff: number) {
    const ctx = this.ctx!;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + Math.min(0.5, dur / 3));
    g.gain.setTargetAtTime(0, t + dur * 0.8, dur * 0.12);
    f.connect(g).connect(dest);
    for (const d of [-8, 0, 8]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = Sound.hz(n);
      o.detune.value = d;
      o.connect(f);
      o.start(t);
      o.stop(t + dur * 1.6);
    }
  }

  /** A struck bell: inharmonic partials that ring. */
  private bell(dest: AudioNode, n: number, t: number, gain: number) {
    const ctx = this.ctx!;
    for (const [r, g0, decay] of [[1, 1, 2.6], [2, 0.5, 1.8], [2.76, 0.3, 1.2], [5.4, 0.12, 0.6]] as const) {
      const o = ctx.createOscillator();
      o.frequency.value = Sound.hz(n) * r;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(gain * g0, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      o.connect(g).connect(dest);
      o.start(t);
      o.stop(t + decay);
    }
  }

  /** A timpani stroke: a falling sine with a soft thud. */
  private timpani(dest: AudioNode, t: number, gain: number, n: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const f = Sound.hz(n);
    o.frequency.setValueAtTime(f * 1.4, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + 1.5);
  }

  /** Sleigh bells: a short burst of very high noise. */
  private jingle(dest: AudioNode, t: number, gain: number) {
    const ctx = this.ctx!;
    if (!this.noiseBuf) {
      this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate / 4, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6500;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    src.connect(hp).connect(g).connect(dest);
    src.start(t, Math.random() * 0.1);
    src.stop(t + 0.15);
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
