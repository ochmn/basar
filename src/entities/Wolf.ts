import { MAP, WOLF } from '../core/Config';
import type { World } from '../core/World';
import type { Vec2, WolfState } from '../types';
import { dist } from '../utils/math';
import { Mover } from './Mover';
import type { Sheep } from './Sheep';

/** Scatters the flock and costs time. It never harms anyone, and it leaves when Basar confronts it. */
export class Wolf extends Mover {
  state: WolfState = 'WAITING';
  private prey: Sheep | null = null;
  private retarget = 0;
  private backOff = 0;
  private warned = false;

  constructor(readonly index: number, private readonly entry: Vec2, readonly appearsAt: number) {
    super(entry, WOLF.radius);
  }

  get active(): boolean {
    return this.state === 'STALKING' || this.state === 'HARASSING';
  }

  get visible(): boolean {
    return this.active || this.state === 'FLEEING';
  }

  scare(world: World): void {
    if (!this.active) return;
    this.state = 'FLEEING';
    this.clearPath();
    world.score.wolfChased(this.index);
    world.events.emit('wolfChased', { index: this.index });
  }

  /** The shepherd can hold it off for a moment, only the dog drives it away. */
  startle(): void {
    this.backOff = 2.5;
  }

  update(dt: number, world: World): void {
    if (this.state === 'GONE') return;
    if (this.state === 'WAITING') {
      if (world.elapsed >= this.appearsAt && world.unsafeSheep().length > 0) {
        this.state = 'STALKING';
        world.events.emit('wolfAppeared', { index: this.index, pos: { ...this.pos } });
      }
      return;
    }
    if (this.state === 'FLEEING') {
      const out = this.navigate(this.entry, WOLF.flee, 30, dt, world.nav, world.layout, { arrive: 1 });
      if (out || Math.abs(this.pos.x) > MAP.halfX - 1.2 || Math.abs(this.pos.z) > MAP.halfZ - 1.2) this.state = 'GONE';
      return;
    }

    this.retarget -= dt;
    if (this.retarget <= 0 || !this.prey || this.prey.safe) {
      const herd = world.unsafeSheep().filter((s) => !s.lost);
      if (!herd.length) {
        this.state = 'FLEEING';
        return;
      }
      this.prey = herd.reduce((a, b) => (dist(a.pos, this.pos) < dist(b.pos, this.pos) ? a : b));
      this.retarget = 5;
    }
    const prey = this.prey;
    const d = dist(this.pos, prey.pos);
    if (d < 8 && !this.warned) {
      this.warned = true;
      world.events.emit('wolfNearHerd', {});
    }
    this.backOff = Math.max(0, this.backOff - dt);
    if (this.backOff > 0) {
      const away = { x: this.pos.x * 2 - world.shepherd.pos.x, z: this.pos.z * 2 - world.shepherd.pos.z };
      this.navigate(world.nav.nearest(away), WOLF.dash, 20, dt, world.nav, world.layout);
      return;
    }
    // Keep a wary distance from the dog while he is busy with something else.
    if (dist(this.pos, world.dog.pos) < 5) {
      const away = { x: this.pos.x * 2 - world.dog.pos.x, z: this.pos.z * 2 - world.dog.pos.z };
      this.navigate(world.nav.nearest(away), WOLF.stalk, 20, dt, world.nav, world.layout);
      return;
    }
    this.state = d < 6 ? 'HARASSING' : 'STALKING';
    this.navigate(prey.pos, this.state === 'HARASSING' ? WOLF.dash * 0.75 : WOLF.stalk, 14, dt, world.nav, world.layout, { arrive: 1.6 });
  }
}
