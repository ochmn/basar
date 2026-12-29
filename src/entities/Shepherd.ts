import type { NavGrid } from '../ai/Pathfinding';
import { SHEPHERD } from '../core/Config';
import type { MapLayout } from '../core/MapLayout';
import type { Vec2 } from '../types';
import { Mover } from './Mover';

export class Shepherd extends Mover {
  /** Direction from the keyboard, each axis -1…1. Overrides click-to-move. */
  input: Vec2 = { x: 0, z: 0 };
  target: Vec2 | null = null;
  whistleCooldown = 0;

  constructor(pos: Vec2) {
    super(pos, SHEPHERD.radius);
  }

  update(dt: number, nav: NavGrid, layout: MapLayout): void {
    this.whistleCooldown = Math.max(0, this.whistleCooldown - dt);
    const l = Math.hypot(this.input.x, this.input.z);
    if (l > 0.1) {
      this.target = null;
      this.clearPath();
      const s = SHEPHERD.run / Math.max(1, l);
      this.steer(this.input.x * s, this.input.z * s, 26, 12, dt, layout);
    } else if (this.target) {
      if (this.navigate(this.target, SHEPHERD.run, 26, dt, nav, layout)) this.target = null;
    } else {
      this.steer(0, 0, 26, 12, dt, layout);
    }
  }
}
