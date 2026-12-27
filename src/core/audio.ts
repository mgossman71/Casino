/** Synthesized casino audio (no asset files): chips, cards, shuffle, crowd, slot chimes. */
class Audio {
  ctx: AudioContext | null = null;
  master!: GainNode; sfx!: GainNode; amb!: GainNode;
  private noiseBuf!: AudioBuffer;
  volume = Number(localStorage.getItem('grandfelt.vol') ?? 0.7);
  ambience = Number(localStorage.getItem('grandfelt.amb') ?? 0.5);

  /** Must be called from a user gesture. */
  start() {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    this.master = ctx.createGain(); this.master.gain.value = this.volume; this.master.connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.connect(this.master);
    this.amb = ctx.createGain(); this.amb.gain.value = this.ambience; this.amb.connect(this.master);
    this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.startCrowd();
    this.slotChimes();
  }
  setVolume(v: number) { this.volume = v; localStorage.setItem('grandfelt.vol', String(v)); if (this.ctx) this.master.gain.value = v; }
  setAmbience(v: number) { this.ambience = v; localStorage.setItem('grandfelt.amb', String(v)); if (this.ctx) this.amb.gain.value = v; }

  private burst(dur: number, freq: number, q: number, gain: number, type: BiquadFilterType = 'bandpass', dest = this.sfx, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(dest); src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  chip(n = 1) { for (let i = 0; i < Math.min(n, 5); i++) { this.burst(0.05, 3200 + Math.random() * 1500, 6, 0.6, 'bandpass', this.sfx, i * 0.045); this.burst(0.03, 6500, 3, 0.25, 'bandpass', this.sfx, i * 0.045); } }
  card() { this.burst(0.07, 2500, 0.7, 0.35, 'highpass'); }
  flip() { this.burst(0.05, 1800, 1.2, 0.25, 'bandpass'); }
  shuffle() { for (let i = 0; i < 30; i++) this.burst(0.04, 3000, 0.8, 0.15, 'highpass', this.sfx, i * 0.035 + Math.random() * 0.01); }
  win() {
    if (!this.ctx) return;
    [659, 784, 988, 1319].forEach((f, i) => {
      const t = this.ctx!.currentTime + i * 0.09;
      const o = this.ctx!.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = this.ctx!.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g).connect(this.sfx); o.start(t); o.stop(t + 0.55);
    });
  }
  private startCrowd() {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 400; f.Q.value = 0.6;
    const g = ctx.createGain(); g.gain.value = 0.12;
    src.connect(f).connect(g).connect(this.amb); src.start();
    // murmur modulation
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.3; const lg = ctx.createGain(); lg.gain.value = 0.04;
    lfo.connect(lg).connect(g.gain); lfo.start();
  }
  private slotChimes() {
    const tick = () => {
      if (!this.ctx) return;
      const ctx = this.ctx; const base = [523, 587, 659, 784, 880][Math.floor(Math.random() * 5)];
      for (let i = 0; i < 3 + Math.floor(Math.random() * 4); i++) {
        const t = ctx.currentTime + i * 0.11;
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = base * [1, 1.25, 1.5, 2][i % 4];
        const g = ctx.createGain(); g.gain.setValueAtTime(0.025, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
        o.connect(g).connect(this.amb); o.start(t); o.stop(t + 0.45);
      }
      setTimeout(tick, 2500 + Math.random() * 6000);
    };
    setTimeout(tick, 1500);
  }
}
export const audio = new Audio();
