import type { GameEvent } from '../shared/types.ts';

/** Все звуки синтезируются на месте: файлов нет, всё звучит и без интернета. */
export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  muted = false;

  /** Браузер разрешает звук только после нажатия кнопки. */
  unlock(): boolean {
    try {
      if (!this.ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return false;
        this.ctx = new Ctor();
        this.out = this.ctx.createGain();
        this.out.gain.value = 0.5;
        this.out.connect(this.ctx.destination);
      }
      void this.ctx.resume();
      return true;
    } catch {
      return false;
    }
  }
  get ready() {
    return this.ctx?.state === 'running';
  }

  private tone(freq: number, at: number, len: number, gain = 0.2, type: OscillatorType = 'triangle', slide = 0) {
    const c = this.ctx!;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g);
    g.connect(this.out!);
    o.start(t);
    o.stop(t + len + 0.03);
  }

  private hiss(at: number, len: number, gain: number, freq: number, q = 1) {
    const c = this.ctx!;
    const t = c.currentTime + at;
    const buf = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(f);
    f.connect(g);
    g.connect(this.out!);
    src.start(t);
  }

  play(e: GameEvent): void {
    if (this.muted || !this.ready) return;
    switch (e.k) {
      case 'turn':
        this.tone(392, 0, 0.16, 0.12);
        this.tone(523, 0.1, 0.22, 0.12);
        return;
      case 'roll':
        for (let i = 0; i < 9; i++) this.hiss(i * 0.085 + Math.random() * 0.03, 0.05, 0.5 - i * 0.025, 1500 + Math.random() * 1800, 3);
        this.tone(150, 0.86, 0.14, 0.3, 'sine', -60);
        return;
      case 'move':
        this.hiss(0, 0.045, 0.35, 700, 2);
        this.tone(230, 0, 0.06, 0.1, 'sine', -70);
        return;
      case 'card':
        this.hiss(0, 0.16, 0.35, 3200, 0.7);
        return;
      case 'money':
        if (e.amount > 0) [988, 1319].forEach((f, i) => this.tone(f, i * 0.07, 0.2, 0.1, 'sine'));
        else this.tone(300, 0, 0.16, 0.12, 'triangle', -110);
        return;
      case 'chime':
        if (e.tone === 'good') [523, 659, 784].forEach((f, i) => this.tone(f, 0.15 + i * 0.08, 0.28, 0.1));
        if (e.tone === 'bad') [330, 262].forEach((f, i) => this.tone(f, 0.15 + i * 0.14, 0.34, 0.12));
        return;
      case 'gamble':
        for (let i = 0; i < 9; i++) this.hiss(i * 0.09, 0.05, 0.4, 1700, 3);
        return;
      case 'auction':
        this.hiss(0, 0.05, 0.8, 500, 2);
        this.hiss(0.22, 0.05, 0.9, 500, 2);
        return;
      case 'weather':
        this.hiss(0, 1.1, 0.3, 520, 0.5);
        return;
      case 'bankrupt':
        [392, 349, 311, 262].forEach((f, i) => this.tone(f, i * 0.2, 0.34, 0.13, 'sawtooth'));
        return;
      case 'cross':
        [392, 523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.13, 0.5, 0.14));
        return;
      case 'win':
[294, 440, 370, 587, 494, 740, 880].forEach((f, i) => this.tone(f, i * 0.17, i === 6 ? 1.4 : 0.42, 0.14));
        return;
    }
  }
}
