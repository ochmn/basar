import type { AudioEngine } from './AudioEngine';
import { MUSIC_RATE, type Piece } from './khuur';

type Name = 'steppe' | 'ride' | 'triumph';
interface Voice {
  gain: GainNode;
  /** When the next round starts, in context time. */
  next: number;
}

const FADE = 2.5;

/**
 * Plays the morin khuur score from khuur.ts, which a worker computes once. The long song belongs to calm weather;
 * when the storm is close or time runs out, the galloping piece takes over.
 */
export class Music {
  intensity = 0;
  /** 1 in the last seconds of a level. */
  urgency = 0;
  /** Which piece is sounding. Shown to tests. */
  current: Name | null = null;
  private buffers = new Map<Name, AudioBuffer>();
  private voice: Voice | null = null;
  private worker: Worker | null = null;
  private playing = false;
  private loops: Record<Name, number> = { steppe: 0, ride: 0, triumph: 0 };

  constructor(private audio: AudioEngine) {}

  start(): void {
    this.playing = true;
    if (this.worker || !this.audio.ctx) return;
    this.worker = new Worker(new URL('./khuur.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data }: MessageEvent<Piece & { name: Name }>) => {
      const buffer = new AudioBuffer({ length: data.data.length, sampleRate: MUSIC_RATE, numberOfChannels: 1 });
      buffer.copyToChannel(data.data as Float32Array<ArrayBuffer>, 0);
      this.buffers.set(data.name, buffer);
      this.loops[data.name] = data.loop;
      if (data.name === 'ride') this.worker?.terminate();
    };
  }

  /** Called every frame. Schedules a little ahead so hiccups in rendering are never heard. */
  update(): void {
    const { ctx } = this.audio;
    if (!ctx || !this.playing) return;
    const drive = this.intensity * 0.75 + this.urgency * 0.5;
    // Two thresholds, so the pieces do not flicker when the weather hovers in between.
    const wanted: Name = drive > (this.current === 'ride' ? 0.32 : 0.45) && this.buffers.has('ride') ? 'ride' : 'steppe';
    if (wanted !== this.current && this.buffers.has(wanted)) {
      this.voice?.gain.gain.setTargetAtTime(0, ctx.currentTime, FADE / 4);
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setTargetAtTime(1, ctx.currentTime, this.current ? FADE / 4 : 0.05);
      this.connect(gain);
      this.voice = { gain, next: ctx.currentTime + 0.1 };
      this.current = wanted;
    }
    if (this.voice && this.current && ctx.currentTime > this.voice.next - 0.4) {
      this.play(this.current, this.voice.gain, this.voice.next);
      this.voice.next = Math.max(this.voice.next, ctx.currentTime) + this.loops[this.current];
    }
  }

  /** The herd is home: a short gallop and the fiddle's whinny, over the softened background. */
  triumph(): void {
    const { ctx } = this.audio;
    if (!ctx || !this.buffers.has('triumph')) return;
    // On the effects bus, because the narrator speaks at the same moment and ducks the music.
    const gain = new GainNode(ctx, { gain: 0.5 });
    gain.connect(this.audio.sfx);
    this.play('triumph', gain, ctx.currentTime + 0.02);
    const g = this.voice?.gain.gain;
    g?.setTargetAtTime(0.12, ctx.currentTime, 0.08);
    g?.setTargetAtTime(1, ctx.currentTime + this.loops.triumph, 0.8);
  }

  private connect(gain: GainNode): void {
    gain.connect(this.audio.music);
    gain.connect(new GainNode(this.audio.ctx!, { gain: 0.35 })).connect(this.audio.echoInput);
  }

  private play(name: Name, to: GainNode, at: number): void {
    const source = new AudioBufferSourceNode(this.audio.ctx!, { buffer: this.buffers.get(name)! });
    source.connect(to);
    source.start(at);
  }
}
