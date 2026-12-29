import type { AudioEngine } from './AudioEngine';

/** Semitones from D in the anhemitonic pentatonic that carries most Mongolian long-song melody. */
const SCALE = [0, 3, 5, 7, 10];
const ROOT = 146.83;
const pitch = (degree: number): number => {
  const o = Math.floor(degree / 5);
  return ROOT * 2 ** (o + SCALE[degree - o * 5]! / 12);
};

/** Original motifs as [scale degree, beats]. Phrases are chained at random, so the score never loops exactly. */
const KHUUR: readonly (readonly [number, number][])[] = [
  [[5, 3], [6, 1], [7, 4], [5, 2], [4, 2], [5, 4]],
  [[7, 2], [8, 2], [9, 3], [7, 1], [6, 2], [5, 6]],
  [[4, 2], [5, 2], [7, 2], [6, 2], [5, 1], [4, 1], [2, 6]],
  [[9, 4], [8, 1], [7, 1], [6, 2], [7, 4], [5, 4]],
  [[2, 2], [4, 2], [5, 4], [7, 1], [6, 1], [5, 2], [4, 4]],
];
const LIMBE: readonly (readonly [number, number][])[] = [
  [[12, 1.5], [13, 0.5], [14, 3], [12, 1], [10, 4]],
  [[15, 3], [14, 0.5], [13, 0.5], [12, 2], [14, 4]],
  [[10, 1], [12, 1], [13, 2], [12, 1], [10, 1], [9, 4]],
];

/**
 * A small generative ensemble: bowed morin khuur, plucked yatga, limbe flute and a gallop drum. `intensity`
 * follows the storm: the flute leaves, the pulse quickens and the horsehead fiddle starts to ride.
 */
export class Music {
  intensity = 0;
  /** Extra drive for the last seconds of a level. */
  urgency = 0;
  private next = 0;
  private beat = 0;
  private khuurFree = 4;
  private limbeFree = 18;
  private plucks = new Map<number, AudioBuffer>();
  private playing = false;

  constructor(private audio: AudioEngine) {}

  start(): void {
    this.playing = true;
  }

  stop(): void {
    this.playing = false;
  }

  /** Called every frame. Schedules a little ahead so hiccups in rendering are never heard. */
  update(): void {
    const { ctx } = this.audio;
    if (!ctx || !this.playing) return;
    if (this.next < ctx.currentTime) this.next = ctx.currentTime + 0.1;
    while (this.next < ctx.currentTime + 0.35) {
      const drive = Math.min(1, this.intensity * 0.75 + this.urgency * 0.5);
      const spb = 60 / (66 + drive * 50);
      this.play(this.beat, this.next, spb, drive);
      this.next += spb / 2;
      this.beat += 0.5;
    }
  }

  private play(beat: number, t: number, spb: number, drive: number): void {
    const whole = Number.isInteger(beat);
    if (beat % 16 === 0) this.drone(t, spb * 17, 0.05 + drive * 0.03);

    if (beat >= this.khuurFree && whole) {
      const phrase = KHUUR[Math.floor(Math.random() * KHUUR.length)]!;
      let at = t;
      let beats = 0;
      for (const [degree, len] of phrase) {
        this.bow(at, pitch(degree - (drive > 0.6 ? 5 : 0)), len * spb, 0.12 + drive * 0.05);
        at += len * spb;
        beats += len;
      }
      this.khuurFree = beat + beats + (drive > 0.5 ? 2 : 4 + Math.floor(Math.random() * 3) * 2);
    }
    if (beat >= this.limbeFree && whole && drive < 0.45) {
      const phrase = LIMBE[Math.floor(Math.random() * LIMBE.length)]!;
      let at = t;
      for (const [degree, len] of phrase) {
        this.flute(at, pitch(degree), len * spb);
        at += len * spb;
      }
      this.limbeFree = beat + 26 + Math.floor(Math.random() * 10);
    }

    // Yatga: open arpeggios when calm, a steady ostinato as the weather turns.
    const step = (beat * 2) % 8;
    const calm = [0, null, 2, null, 5, 4, null, 2] as const;
    const driven = [0, 5, 2, 5, 4, 5, 2, 7] as const;
    const note = drive > 0.4 ? driven[step]! : calm[step];
    if (note !== null && note !== undefined && (drive > 0.4 || Math.random() < 0.8)) {
      this.pluck(t, note + (Math.floor(beat / 8) % 4 === 2 ? 3 : 0) + (Math.random() < 0.15 ? 5 : 0), 0.13 + Math.random() * 0.05);
    }

    // Hoofbeats: long, short-short.
    if (drive > 0.35) {
      const v = (drive - 0.35) * 0.75;
      if (whole) this.drum(t, v);
      else {
        this.drum(t, v * 0.55);
        this.drum(t + spb / 4, v * 0.65);
      }
    }
  }

  private envelope(t: number, dur: number, peak: number, attack: number, release: number): GainNode {
    const g = new GainNode(this.audio.ctx!, { gain: 0 });
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(attack, dur * 0.4));
    g.gain.setValueAtTime(peak, t + Math.max(dur * 0.45, dur - release));
    g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
    g.connect(this.audio.music);
    g.connect(this.audio.echoInput);
    return g;
  }

  /** Two detuned strings through the resonances of a small wooden box. */
  private bow(t: number, freq: number, dur: number, gain: number): void {
    const ctx = this.audio.ctx!;
    const env = this.envelope(t, dur, gain, 0.18, 0.25);
    const mix = new GainNode(ctx, { gain: 1 });
    for (const [f, q, g] of [[310, 2.2, 0.9], [620, 3, 0.8], [1250, 3.5, 0.45], [2300, 3, 0.16]] as const) {
      mix.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: f, Q: q })).connect(new GainNode(ctx, { gain: g })).connect(env);
    }
    const lfo = new OscillatorNode(ctx, { frequency: 5.2 });
    const depth = new GainNode(ctx, { gain: 0 });
    depth.gain.setValueAtTime(0, t + 0.15);
    depth.gain.linearRampToValueAtTime(freq * 0.011, t + 0.15 + Math.min(0.5, dur * 0.5));
    lfo.connect(depth);
    for (const cents of [-5, 6]) {
      const o = new OscillatorNode(ctx, { type: 'sawtooth', frequency: freq, detune: cents });
      // Each note slides in slightly from below, the way the fingernail finds the string.
      o.frequency.setValueAtTime(freq * 0.965, t);
      o.frequency.exponentialRampToValueAtTime(freq, t + 0.09);
      depth.connect(o.frequency);
      o.connect(mix);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
    lfo.start(t);
    lfo.stop(t + dur + 0.1);
  }

  private flute(t: number, freq: number, dur: number): void {
    const ctx = this.audio.ctx!;
    const env = this.envelope(t, dur, 0.075, 0.09, 0.2);
    const lfo = new OscillatorNode(ctx, { frequency: 4.6 });
    const depth = new GainNode(ctx, { gain: freq * 0.008 });
    lfo.connect(depth);
    for (const [mult, g] of [[1, 1], [2, 0.22], [3, 0.07]] as const) {
      const o = new OscillatorNode(ctx, { frequency: freq * mult });
      o.frequency.setValueAtTime(freq * mult * 1.06, t);
      o.frequency.exponentialRampToValueAtTime(freq * mult, t + 0.06);
      depth.connect(o.frequency);
      o.connect(new GainNode(ctx, { gain: g })).connect(env);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
    const breath = new AudioBufferSourceNode(ctx, { buffer: this.audio.noise, loop: true });
    breath.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: freq * 2, Q: 2 })).connect(new GainNode(ctx, { gain: 0.16 })).connect(env);
    breath.start(t, Math.random());
    breath.stop(t + dur + 0.1);
    lfo.start(t);
    lfo.stop(t + dur + 0.1);
  }

  /** Karplus–Strong string, rendered once per pitch and reused. */
  private pluck(t: number, degree: number, gain: number): void {
    const ctx = this.audio.ctx!;
    let buffer = this.plucks.get(degree);
    if (!buffer) {
      const freq = pitch(degree + 5);
      const sr = ctx.sampleRate;
      buffer = ctx.createBuffer(1, sr * 1.8, sr);
      const d = buffer.getChannelData(0);
      const n = Math.round(sr / freq);
      let prev = 0;
      for (let i = 0; i < n; i++) d[i] = prev = prev * 0.45 + (Math.random() * 2 - 1) * 0.55;
      for (let i = n; i < d.length; i++) d[i] = (d[i - n]! * 0.5 + d[Math.max(0, i - n - 1)]! * 0.5) * 0.9965;
      for (let i = d.length - 2000; i < d.length; i++) d[i]! *= (d.length - i) / 2000;
      this.plucks.set(degree, buffer);
    }
    const src = new AudioBufferSourceNode(ctx, { buffer });
    const g = new GainNode(ctx, { gain });
    src.connect(g);
    g.connect(this.audio.music);
    g.connect(this.audio.echoInput);
    src.start(t);
  }

  private drone(t: number, dur: number, gain: number): void {
    const ctx = this.audio.ctx!;
    const env = this.envelope(t, dur, gain, 2.5, 2.5);
    const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 340 });
    lp.connect(env);
    for (const [f, detune] of [[ROOT / 2, -4], [ROOT / 2, 5], [ROOT * 0.75, 0]] as const) {
      const o = new OscillatorNode(ctx, { type: 'sawtooth', frequency: f, detune });
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
  }

  private drum(t: number, gain: number): void {
    const ctx = this.audio.ctx!;
    const o = new OscillatorNode(ctx, { frequency: 110 });
    o.frequency.setValueAtTime(115, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.13);
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
    o.connect(g).connect(this.audio.music);
    o.start(t);
    o.stop(t + 0.26);
  }
}
