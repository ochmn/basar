import type { AudioEngine } from './AudioEngine';

interface Bed {
  gain: GainNode;
  filter: BiquadFilterNode;
}

/** Endless wind, river and blizzard, all filtered noise. Levels follow the weather and the camera. */
export class Ambience {
  private wind: Bed | null = null;
  private whine: Bed | null = null;
  private river: Bed | null = null;
  private t = 0;

  constructor(private audio: AudioEngine) {}

  private bed(type: BiquadFilterType, frequency: number, Q: number): Bed {
    const ctx = this.audio.ctx!;
    const src = new AudioBufferSourceNode(ctx, { buffer: this.audio.noise, loop: true, playbackRate: 0.7 + Math.random() * 0.4 });
    const filter = new BiquadFilterNode(ctx, { type, frequency, Q });
    const gain = new GainNode(ctx, { gain: 0 });
    src.connect(filter).connect(gain).connect(this.audio.sfx);
    src.start();
    return { gain, filter };
  }

  /** `river` is 0 far away … 1 at the bank, and silent under ice. */
  update(dt: number, storm: number, river: number): void {
    const { ctx } = this.audio;
    if (!ctx) return;
    this.wind ??= this.bed('lowpass', 320, 0.4);
    this.whine ??= this.bed('bandpass', 700, 7);
    this.river ??= this.bed('bandpass', 950, 0.5);
    this.t += dt;
    const gust = 0.65 + 0.35 * Math.sin(this.t * 0.47) * Math.sin(this.t * 0.19 + 1.3);
    const now = ctx.currentTime;
    this.wind.gain.gain.setTargetAtTime((0.03 + storm * 0.26) * gust, now, 0.5);
    this.wind.filter.frequency.setTargetAtTime(240 + storm * 520 * gust, now, 0.5);
    this.whine.gain.gain.setTargetAtTime(Math.max(0, storm - 0.4) * 0.3 * gust * gust, now, 0.4);
    this.whine.filter.frequency.setTargetAtTime(480 + 420 * gust + 140 * Math.sin(this.t * 0.9), now, 0.4);
    this.river.gain.gain.setTargetAtTime(river * 0.05, now, 0.4);
  }
}
