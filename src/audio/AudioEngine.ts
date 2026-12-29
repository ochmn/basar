import type { Settings } from '../systems/SaveSystem';

/** Web Audio graph: music, effects and voice buses into one limiter. Starts on the first user gesture. */
export class AudioEngine {
  ctx: AudioContext | null = null;
  music!: GainNode;
  sfx!: GainNode;
  voice!: GainNode;
  noise!: AudioBuffer;
  private master!: GainNode;
  private musicDuck!: GainNode;
  private echo!: ConvolverNode;
  private wanted: Pick<Settings, 'music' | 'sfx' | 'voice' | 'muted'> = { music: 0.6, sfx: 0.8, voice: 1, muted: false };

  /** Browsers only allow sound after a click or key press, so this is called from the first one. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume();
      return;
    }
    const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }));
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -10, ratio: 8, attack: 0.004, release: 0.2 });
    limiter.connect(ctx.destination);
    this.master = new GainNode(ctx, { gain: 0 });
    this.master.connect(limiter);
    this.musicDuck = new GainNode(ctx);
    this.music = new GainNode(ctx);
    this.sfx = new GainNode(ctx);
    this.voice = new GainNode(ctx);
    this.music.connect(this.musicDuck).connect(this.master);
    this.sfx.connect(this.master);
    this.voice.connect(this.master);

    this.noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Open-air echo for whistles, barks and the music.
    const ir = ctx.createBuffer(2, ctx.sampleRate * 2.4, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const x = ir.getChannelData(c);
      for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length) ** 3.2;
    }
    this.echo = new ConvolverNode(ctx, { buffer: ir });
    const wet = new GainNode(ctx, { gain: 0.32 });
    this.echo.connect(wet).connect(this.master);
    this.apply(this.wanted);
  }

  get echoInput(): AudioNode {
    return this.echo;
  }

  apply(s: Pick<Settings, 'music' | 'sfx' | 'voice' | 'muted'>): void {
    this.wanted = { music: s.music, sfx: s.sfx, voice: s.voice, muted: s.muted };
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : 0.9, t, 0.08);
    this.music.gain.setTargetAtTime(s.music * 1.35, t, 0.05);
    this.sfx.gain.setTargetAtTime(s.sfx * 2, t, 0.05);
    this.voice.gain.setTargetAtTime(s.voice * 1.15, t, 0.05);
  }

  /** Lowers the music while someone speaks. */
  duck(on: boolean): void {
    if (this.ctx) this.musicDuck.gain.setTargetAtTime(on ? 0.35 : 1, this.ctx.currentTime, on ? 0.15 : 0.6);
  }

  pause(on: boolean): void {
    if (!this.ctx) return;
    void (on ? this.ctx.suspend() : this.ctx.resume());
  }
}
