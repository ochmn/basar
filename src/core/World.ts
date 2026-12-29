import { DogAgent } from '../ai/DogAgent';
import { NavGrid } from '../ai/Pathfinding';
import type { Action } from '../ai/schema';
import { Sheep } from '../entities/Sheep';
import { Shepherd } from '../entities/Shepherd';
import { Wolf } from '../entities/Wolf';
import type { LevelDef } from '../levels';
import { FlockingSystem } from '../systems/FlockingSystem';
import { PenSystem } from '../systems/PenSystem';
import { ScoreSystem } from '../systems/ScoreSystem';
import { spawnLevel } from '../systems/SpawnSystem';
import { WeatherSystem } from '../systems/WeatherSystem';
import type { RejectReason, Vec2, WorldEvents } from '../types';
import { Rng } from '../utils/Rng';
import { dist } from '../utils/math';
import { SHEPHERD } from './Config';
import { EventBus } from './EventBus';
import type { MapLayout } from './MapLayout';

export type Outcome = 'PLAYING' | 'WON' | 'LOST';

const WARNINGS = [30, 12, 5] as const;

/**
 * The whole game without a screen. Fixed step, seeded, no DOM and no Three.js, so the same class runs in
 * the browser and in thousands of headless test games.
 */
export class World {
  readonly events = new EventBus<WorldEvents>();
  readonly rng: Rng;
  readonly layout: MapLayout;
  readonly nav: NavGrid;
  readonly sheep: Sheep[];
  readonly wolves: Wolf[];
  readonly dog: DogAgent;
  readonly shepherd: Shepherd;
  readonly weather: WeatherSystem;
  readonly score = new ScoreSystem();

  elapsed = 0;
  /** The tutorial holds the clock until the first command. */
  clockHeld = false;
  outcome: Outcome = 'PLAYING';
  whistleTime = 0;

  private flocking = new FlockingSystem();
  private pen = new PenSystem();
  private warned = new Set<number>();

  constructor(readonly level: LevelDef, readonly seed: number) {
    this.rng = new Rng(seed * 31 + level.id);
    const spawn = spawnLevel(level, this.rng);
    this.layout = spawn.layout;
    this.nav = spawn.nav;
    this.sheep = spawn.sheep;
    this.wolves = spawn.wolves;
    this.dog = new DogAgent(DogAgent.startPosition());
    this.shepherd = new Shepherd({ x: this.dog.pos.x - 1.5, z: this.dog.pos.z - 0.4 });
    this.dog.heading = this.dog.prevHeading = 0.9;
    this.shepherd.heading = this.shepherd.prevHeading = 0.9;
    this.weather = new WeatherSystem(level, this.rng);
  }

  get timeLeft(): number {
    return Math.max(0, this.level.seconds - this.elapsed);
  }
  get savedCount(): number {
    return this.sheep.reduce((n, s) => n + (s.safe ? 1 : 0), 0);
  }
  get lamb(): Sheep | null {
    return this.level.lambSpots ? (this.sheep.find((s) => s.isLamb) ?? null) : null;
  }
  get wind(): Vec2 {
    return this.weather.drift;
  }
  get sheepSpeedFactor(): number {
    return 1 - 0.12 * this.weather.storm;
  }

  unsafeSheep(): Sheep[] {
    return this.sheep.filter((s) => !s.safe);
  }

  activeWolf(): Wolf | null {
    let best: Wolf | null = null;
    for (const w of this.wolves) if (w.active && (!best || dist(w.pos, this.dog.pos) < dist(best.pos, this.dog.pos))) best = w;
    return best;
  }

  /** The single entry point for commands, whoever interpreted them. */
  issue(actions: readonly Action[], append = false): void {
    if (this.outcome !== 'PLAYING') return;
    this.clockHeld = false;
    this.dog.command(actions, append, this);
  }

  reject(reason: RejectReason): void {
    this.events.emit('actionRejected', { reason });
  }

  whistle(): boolean {
    if (this.shepherd.whistleCooldown > 0 || this.outcome !== 'PLAYING') return false;
    this.shepherd.whistleCooldown = SHEPHERD.whistleCooldown;
    this.whistleTime = SHEPHERD.whistleSeconds;
    for (const w of this.wolves) if (w.active && dist(w.pos, this.shepherd.pos) < SHEPHERD.whistleRadius) w.startle();
    this.events.emit('whistle', { pos: { ...this.shepherd.pos } });
    return true;
  }

  step(dt: number): void {
    for (const s of this.sheep) s.beginStep();
    for (const w of this.wolves) w.beginStep();
    this.dog.beginStep();
    this.shepherd.beginStep();

    const playing = this.outcome === 'PLAYING';
    if (playing && !this.clockHeld) {
      this.elapsed += dt;
      this.weather.update(this.elapsed / this.level.seconds, this.elapsed);
    }
    this.whistleTime = Math.max(0, this.whistleTime - dt);
    this.shepherd.update(dt, this.nav, this.layout);
    this.dog.update(dt, this);
    for (const w of this.wolves) w.update(dt, this);
    this.flocking.update(dt, this);
    this.pen.update(this);
    if (playing) this.judge();
  }

  private judge(): void {
    if (this.sheep.every((s) => s.safe)) {
      this.outcome = 'WON';
      this.score.finish(this.timeLeft);
      this.events.emit('levelWon', {});
      return;
    }
    for (const w of WARNINGS) {
      if (this.timeLeft <= w && !this.warned.has(w)) {
        this.warned.add(w);
        this.events.emit('timeWarning', { seconds: w });
      }
    }
    if (this.timeLeft <= 0) {
      this.outcome = 'LOST';
      this.events.emit('levelLost', { missing: this.sheep.length - this.savedCount });
    }
  }
}
