import type { AudioEngine } from './AudioEngine';
import { SLOT, TAKES, TONE, type Bark, type Mood } from './barks';

interface Voice {
  /** Loudness 0…1 and stereo position −1…1. */
  gain?: number;
  pan?: number;
}

const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

/** Sound effects. Basar's bark is a licensed recording; everything else is synthesised here at the moment it is needed. */
export class Sfx {
  private last = new Map<string, number>();
  private asked = false;
  private barks: AudioBuffer | null = null;
  private take = 0;

  constructor(private audio: AudioEngine) {}

  private out(v: Voice, echo = 0): GainNode | null {
    const { ctx } = this.audio;
    if (!ctx || (v.gain ?? 1) < 0.02) return null;
    const g = new GainNode(ctx, { gain: v.gain ?? 1 });
    g.connect(new StereoPannerNode(ctx, { pan: Math.max(-1, Math.min(1, v.pan ?? 0)) })).connect(this.audio.sfx);
    if (echo) g.connect(new GainNode(ctx, { gain: echo })).connect(this.audio.echoInput);
    return g;
  }

  /** Limits how often the same sound may start. */
  private ready(name: string, gap: number): boolean {
    const now = this.audio.ctx?.currentTime ?? 0;
    if (now - (this.last.get(name) ?? -99) < gap) return false;
    this.last.set(name, now);
    return true;
  }

  private tone(to: AudioNode, type: OscillatorType, at: number, dur: number, peak: number, freqs: readonly [number, number][], attack = 0.01): OscillatorNode {
    const ctx = this.audio.ctx!;
    const t = ctx.currentTime + at;
    const o = new OscillatorNode(ctx, { type, frequency: freqs[0]![1] });
    for (const [dt, f] of freqs) o.frequency.linearRampToValueAtTime(f, t + dt);
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(to);
    o.start(t);
    o.stop(t + dur + 0.03);
    return o;
  }

  private hiss(to: AudioNode, at: number, dur: number, peak: number, type: BiquadFilterType, freq: number, q = 1, attack = 0.005, endFreq = freq): void {
    const ctx = this.audio.ctx!;
    const t = ctx.currentTime + at;
    const src = new AudioBufferSourceNode(ctx, { buffer: this.audio.noise, loop: true });
    const f = new BiquadFilterNode(ctx, { type, frequency: freq, Q: q });
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(f).connect(g).connect(to);
    src.start(t, Math.random() * 2);
    src.stop(t + dur + 0.03);
  }

  /** Source, three vowel resonances and a breath: shared by sheep and wolf. */
  private throat(to: AudioNode, formants: readonly [number, number, number][]): GainNode {
    const ctx = this.audio.ctx!;
    const input = new GainNode(ctx);
    for (const [freq, q, gain] of formants) {
      input.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: freq, Q: q })).connect(new GainNode(ctx, { gain })).connect(to);
    }
    return input;
  }

  /** Fetches the barks with the first click. Until they are here, a moment later, he is silent. */
  load(): void {
    const { ctx } = this.audio;
    if (this.asked || !ctx) return;
    this.asked = true;
    void fetch('/sfx/bark.wav')
      .then(async (r) => (this.barks = await ctx.decodeAudioData(await r.arrayBuffer())))
      .catch(() => (this.asked = false));
  }

  /** Plays a bout. The same list of barks moves the jaw, so sound and picture agree. */
  bark(v: Voice, mood: Mood, bout: readonly Bark[]): void {
    const { ctx } = this.audio;
    const { gain, rate, echo } = TONE[mood];
    const out = this.barks && this.out(v, echo);
    if (!ctx || !this.barks || !out) return;
    // Air swallows the sharp part of a bark first: far away only the woof is left.
    const air = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1800 + 14_000 * (v.gain ?? 1) ** 1.5, Q: 0.4 });
    air.connect(out);
    for (const { at, power } of bout) {
      // Never the same take twice in a row.
      this.take = (this.take + 1 + Math.floor(Math.random() * (TAKES - 1))) % TAKES;
      const src = new AudioBufferSourceNode(ctx, { buffer: this.barks, playbackRate: rate * rnd(0.96, 1.04) });
      src.connect(new GainNode(ctx, { gain: gain * power * rnd(0.92, 1) })).connect(air);
      src.start(ctx.currentTime + at, this.take * SLOT, SLOT);
    }
  }

  bleat(v: Voice, lamb: boolean): void {
    const out = this.ready(lamb ? 'lamb' : 'bleat', 0.35) && this.out(v, 0.12);
    if (!out) return;
    const ctx = this.audio.ctx!;
    const f = lamb ? rnd(560, 660) : rnd(235, 330);
    const dur = rnd(0.5, 0.85);
    const mouth = this.throat(out, lamb ? [[1100, 4, 3.4], [2700, 6, 2]] : [[720, 4, 3], [1750, 5, 1.9], [2900, 6, 0.8]]);
    const tremble = new GainNode(ctx, { gain: 0.6 });
    tremble.connect(mouth);
    const o = this.tone(tremble, 'sawtooth', 0, dur, 0.5, [[0, f * 0.9], [0.07, f * 1.06], [dur, f * 0.88]], 0.05);
    const lfo = new OscillatorNode(ctx, { frequency: rnd(8, 11) });
    lfo.connect(new GainNode(ctx, { gain: 0.45 })).connect(tremble.gain);
    lfo.connect(new GainNode(ctx, { gain: f * 0.035 })).connect(o.frequency);
    lfo.start();
    lfo.stop(ctx.currentTime + dur + 0.05);
  }

  whistle(): void {
    const out = this.out({ gain: 0.5 }, 0.7);
    if (!out) return;
    this.tone(out, 'sine', 0, 0.3, 0.4, [[0, 1500], [0.12, 2500], [0.28, 2350]], 0.03);
    this.tone(out, 'sine', 0.36, 0.55, 0.4, [[0, 2300], [0.15, 2750], [0.5, 1500]], 0.03);
    this.hiss(out, 0, 0.85, 0.07, 'bandpass', 2400, 3, 0.03);
  }

  howl(v: Voice): void {
    const out = this.ready('howl', 5) && this.out(v, 1);
    if (!out) return;
    const o = this.tone(out, 'triangle', 0, 3, 0.4, [[0, 270], [0.5, 480], [1.7, 505], [2.8, 300]], 0.35);
    const ctx = this.audio.ctx!;
    const lfo = new OscillatorNode(ctx, { frequency: 5 });
    lfo.connect(new GainNode(ctx, { gain: 6 })).connect(o.frequency);
    lfo.start();
    lfo.stop(ctx.currentTime + 3);
  }

  growl(v: Voice): void {
    const out = this.ready('growl', 1.4) && this.out(v, 0.1);
    if (!out) return;
    const mouth = this.throat(out, [[380, 2, 1.3], [900, 3, 0.5]]);
    const o = this.tone(mouth, 'sawtooth', 0, 0.9, 0.7, [[0, 72], [0.4, 88], [0.9, 62]], 0.1);
    const ctx = this.audio.ctx!;
    const rasp = new OscillatorNode(ctx, { type: 'square', frequency: 27 });
    rasp.connect(new GainNode(ctx, { gain: 22 })).connect(o.frequency);
    rasp.start();
    rasp.stop(ctx.currentTime + 1);
  }

  step(v: Voice, snowy: boolean): void {
    const out = this.out(v);
    if (!out) return;
    if (snowy) this.hiss(out, 0, 0.13, 0.7, 'bandpass', rnd(1500, 2200), 0.8, 0.02);
    else this.hiss(out, 0, 0.08, 0.95, 'bandpass', rnd(420, 700), 0.9, 0.006);
  }

  gate(v: Voice): void {
    const out = this.ready('gate', 0.8) && this.out(v, 0.1);
    if (!out) return;
    const wood = this.throat(out, [[540, 9, 3.4], [1220, 10, 2]]);
    this.tone(wood, 'sawtooth', 0, 0.75, 0.35, [[0, 92], [0.25, 128], [0.45, 84], [0.75, 110]], 0.12);
    this.hiss(out, 0.72, 0.1, 0.5, 'lowpass', 420);
  }

  thunder(gain: number): void {
    const out = this.ready('thunder', 4) && this.out({ gain, pan: rnd(-0.6, 0.6) }, 0.5);
    if (!out) return;
    this.hiss(out, 0, rnd(2.6, 3.6), 2.6, 'lowpass', 260, 0.6, 0.06, 55);
    this.hiss(out, rnd(0.3, 0.8), 2.2, 1.6, 'lowpass', 150, 0.6, 0.2, 48);
  }

  crackle(v: Voice): void {
    const out = this.out(v);
    if (out) this.hiss(out, 0, rnd(0.02, 0.05), rnd(0.1, 0.4), 'bandpass', rnd(1400, 4200), 2);
  }

  bird(v: Voice): void {
    const out = this.ready('bird', 2) && this.out(v, 0.5);
    if (!out) return;
    const base = rnd(2300, 3500);
    const n = 2 + Math.floor(rnd(0, 4));
    for (let i = 0; i < n; i++) this.tone(out, 'sine', i * rnd(0.11, 0.16), 0.1, 0.12, [[0, base], [0.04, base * rnd(1.08, 1.35)], [0.09, base * 0.95]], 0.012);
  }

  /** Pentatonic chime that climbs as the pen fills. */
  sheepHome(index: number): void {
    const out = this.out({ gain: 0.5 }, 0.45);
    if (!out) return;
    const scale = [0, 3, 5, 7, 10];
    const f = 440 * 2 ** ((scale[index % 5]! + 12 * Math.min(1, Math.floor(index / 5) % 3)) / 12);
    this.tone(out, 'triangle', 0, 0.6, 0.42, [[0, f]]);
    this.tone(out, 'sine', 0.07, 0.7, 0.25, [[0, f * 1.5]]);
  }

  accepted(): void {
    const out = this.out({ gain: 0.4 }, 0.15);
    if (!out) return;
    this.tone(out, 'triangle', 0, 0.16, 0.4, [[0, 587]]);
    this.tone(out, 'triangle', 0.08, 0.26, 0.4, [[0, 880]]);
  }

  rejected(): void {
    const out = this.out({ gain: 0.4 });
    if (!out) return;
    this.tone(out, 'triangle', 0, 0.2, 0.45, [[0, 330], [0.18, 262]]);
    this.tone(out, 'triangle', 0.15, 0.3, 0.4, [[0, 247], [0.25, 196]]);
  }

  click(): void {
    const out = this.out({ gain: 0.22 });
    if (out) this.tone(out, 'triangle', 0, 0.07, 0.5, [[0, 520], [0.06, 390]], 0.003);
  }

  star(index: number): void {
    const out = this.out({ gain: 0.55 }, 0.6);
    if (!out) return;
    const f = [587, 784, 1047][index] ?? 587;
    this.tone(out, 'triangle', 0, 0.9, 0.42, [[0, f]]);
    this.tone(out, 'sine', 0, 1.2, 0.22, [[0, f * 2.01]]);
    this.hiss(out, 0, 0.35, 0.1, 'highpass', 6000);
  }

  tick(urgent: boolean): void {
    const out = this.out({ gain: urgent ? 0.5 : 0.3 });
    if (out) this.tone(out, 'sine', 0, 0.12, 0.55, [[0, urgent ? 196 : 165], [0.1, 98]], 0.004);
  }

  defeat(): void {
    const out = this.out({ gain: 0.5 }, 0.6);
    if (!out) return;
    [440, 392, 330, 294].forEach((f, i) => this.tone(out, 'triangle', i * 0.32, 1.3, 0.34, [[0, f], [1.2, f * 0.985]], 0.06));
  }
}
