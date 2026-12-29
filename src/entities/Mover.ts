import type { NavGrid } from '../ai/Pathfinding';
import type { MapLayout } from '../core/MapLayout';
import { resolveCollisions } from '../systems/CollisionSystem';
import type { Vec2 } from '../types';
import { approachAngle, dist } from '../utils/math';

/** Shared body for everything that walks: position, velocity, heading and path following. */
export class Mover {
  pos: Vec2;
  /** Position one step ago, for render interpolation. */
  prev: Vec2;
  vel: Vec2 = { x: 0, z: 0 };
  heading = 0;
  prevHeading = 0;

  private path: Vec2[] | null = null;
  private pathGoal: Vec2 | null = null;
  private repath = 0;
  private stuckTime = 0;
  private stuckFrom: Vec2 = { x: 0, z: 0 };
  /** Times the body had to recover from being stuck. Read by the simulation tests. */
  recoveries = 0;

  constructor(pos: Vec2, readonly radius: number) {
    this.pos = { ...pos };
    this.prev = { ...pos };
  }

  get speed(): number {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  beginStep(): void {
    this.prev.x = this.pos.x;
    this.prev.z = this.pos.z;
    this.prevHeading = this.heading;
  }

  /** Accelerates towards a wanted velocity, moves and resolves collisions. */
  steer(wantX: number, wantZ: number, accel: number, turn: number, dt: number, layout: MapLayout, gateClosed = false): void {
    const dx = wantX - this.vel.x;
    const dz = wantZ - this.vel.z;
    const l = Math.hypot(dx, dz);
    const step = Math.min(l, accel * dt);
    if (l > 1e-6) {
      this.vel.x += (dx / l) * step;
      this.vel.z += (dz / l) * step;
    }
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    resolveCollisions(this.pos, this.radius, layout, gateClosed);
    if (this.speed > 0.15) this.heading = approachAngle(this.heading, Math.atan2(this.vel.x, this.vel.z), turn * dt);
  }

  face(target: Vec2, turn: number, dt: number): void {
    this.heading = approachAngle(this.heading, Math.atan2(target.x - this.pos.x, target.z - this.pos.z), turn * dt);
  }

  clearPath(): void {
    this.path = null;
    this.pathGoal = null;
    this.stuckTime = 0;
  }

  /** Walks to `goal` around obstacles. Returns true on arrival. */
  navigate(
    goal: Vec2,
    speed: number,
    accel: number,
    dt: number,
    nav: NavGrid,
    layout: MapLayout,
    opts: { avoid?: readonly Vec2[]; avoidRadius?: number; arrive?: number } = {},
  ): boolean {
    const arrive = opts.arrive ?? 0.35;
    if (dist(this.pos, goal) < arrive) {
      this.steer(0, 0, accel, 8, dt, layout);
      this.clearPath();
      return true;
    }
    this.repath -= dt;
    const moved = !this.pathGoal || dist(this.pathGoal, goal) > 0.8;
    if (!this.path || (this.repath <= 0 && (moved || opts.avoid?.length))) {
      this.path = nav.findPath(this.pos, goal, opts.avoid, opts.avoidRadius);
      this.pathGoal = { ...goal };
      this.repath = 0.25;
      if (!this.path) return true;
    }
    while (this.path.length > 1 && dist(this.pos, this.path[0]!) < 0.8) this.path.shift();
    const wp = this.path.length === 1 && nav.isWalkable(goal) ? goal : this.path[0]!;
    const dx = wp.x - this.pos.x;
    const dz = wp.z - this.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    if (this.path.length === 1 && d < arrive) {
      this.clearPath();
      return true;
    }
    const s = this.path.length === 1 ? Math.min(speed, Math.max(0.6, d * 4)) : speed;
    this.steer((dx / d) * s, (dz / d) * s, accel, 9, dt, layout);

    this.stuckTime += dt;
    if (dist(this.pos, this.stuckFrom) > 0.5) {
      this.stuckFrom = { ...this.pos };
      this.stuckTime = 0;
    } else if (this.stuckTime > 1.4) {
      // Step onto the nearest open cell and plan again.
      this.recoveries++;
      const open = nav.nearest(this.pos);
      this.vel.x += (open.x - this.pos.x) * 3;
      this.vel.z += (open.z - this.pos.z) * 3;
      this.clearPath();
    }
    return false;
  }
}
