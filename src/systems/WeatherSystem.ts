import type { LevelDef } from '../levels';
import type { Vec2, WeatherKind } from '../types';
import type { Rng } from '../utils/Rng';
import { clamp, lerp, smoothstep } from '../utils/math';

const STORM: Record<WeatherKind, number> = { CLEAR: 0, CLOUDY: 0.25, WINDY: 0.45, LIGHT_SNOW: 0.68, SNOWSTORM: 1 };

/** One number, `storm`, runs from a clear morning to a blizzard and drives light, wind, snow and sound. */
export class WeatherSystem {
  storm: number;
  readonly drift: Vec2 = { x: 0, z: 0 };
  private from: number;
  private to: number;
  private angle: number;
  private gust: number;

  constructor(level: LevelDef, rng: Rng) {
    this.from = clamp(STORM[level.weather.from] + rng.range(-0.05, 0.05), 0, 1);
    this.to = clamp(STORM[level.weather.to] + rng.range(-0.06, 0.03), 0, 1);
    this.angle = rng.range(-0.5, 0.5);
    this.gust = rng.range(0, 10);
    this.storm = this.from;
  }

  get kind(): WeatherKind {
    const s = this.storm;
    return s < 0.14 ? 'CLEAR' : s < 0.36 ? 'CLOUDY' : s < 0.56 ? 'WINDY' : s < 0.84 ? 'LIGHT_SNOW' : 'SNOWSTORM';
  }
  /** 0 none … 1 blizzard. */
  get snow(): number {
    return smoothstep(0.5, 1, this.storm);
  }

  update(progress: number, elapsed: number): void {
    this.storm = lerp(this.from, this.to, smoothstep(0.05, 0.95, progress));
    const gusts = 0.6 + 0.4 * Math.sin(elapsed * 0.5 + this.gust);
    const f = smoothstep(0.45, 1, this.storm) * 0.3 * gusts;
    this.drift.x = Math.cos(this.angle) * f;
    this.drift.z = Math.sin(this.angle) * f;
  }
}
