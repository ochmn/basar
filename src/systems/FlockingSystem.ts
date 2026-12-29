import { MAP, PEN, SHEEP } from '../core/Config';
import { insidePen, riverDistance } from '../core/MapLayout';
import type { World } from '../core/World';
import type { Sheep } from '../entities/Sheep';
import type { Vec2 } from '../types';
import { clamp, dist, limit } from '../utils/math';

type Body = { pos: Vec2; vel: Vec2 };

/** Pushes away from neighbours closer than `radius`, harder the closer they are. */
export const separation = (self: Body, others: readonly Body[], radius: number): Vec2 => {
  const f = { x: 0, z: 0 };
  for (const o of others) {
    if (o === self) continue;
    const dx = self.pos.x - o.pos.x;
    const dz = self.pos.z - o.pos.z;
    const d = Math.hypot(dx, dz);
    if (d >= radius) continue;
    if (d < 1e-4) {
      f.x += 1;
      continue;
    }
    const w = 1 - d / radius;
    f.x += (dx / d) * w;
    f.z += (dz / d) * w;
  }
  return f;
};

/** Mean velocity of neighbours, scaled to at most one. */
export const alignment = (self: Body, others: readonly Body[], radius: number): Vec2 => {
  const f = { x: 0, z: 0 };
  let n = 0;
  for (const o of others) {
    if (o === self || dist(self.pos, o.pos) > radius) continue;
    f.x += o.vel.x;
    f.z += o.vel.z;
    n++;
  }
  if (n) {
    f.x /= n * SHEEP.driveSpeed;
    f.z /= n * SHEEP.driveSpeed;
  }
  return limit(f, 1);
};

/** Pull towards the centre of neighbours, scaled to at most one. */
export const cohesion = (self: Body, others: readonly Body[], radius: number): Vec2 => {
  const f = { x: 0, z: 0 };
  let n = 0;
  for (const o of others) {
    if (o === self || dist(self.pos, o.pos) > radius) continue;
    f.x += o.pos.x;
    f.z += o.pos.z;
    n++;
  }
  if (!n) return f;
  f.x = (f.x / n - self.pos.x) / radius;
  f.z = (f.z / n - self.pos.z) / radius;
  return limit(f, 1);
};

/** Flight from a threat: zero at `radius`, one on contact. */
export const avoidThreat = (pos: Vec2, threat: Vec2, radius: number): Vec2 => {
  const dx = pos.x - threat.x;
  const dz = pos.z - threat.z;
  const d = Math.hypot(dx, dz) || 1e-4;
  if (d >= radius) return { x: 0, z: 0 };
  const w = 1 - d / radius;
  return { x: (dx / d) * w, z: (dz / d) * w };
};

/** Boids for the open steppe plus what sheep know: where home is once something moves them. */
export class FlockingSystem {
  update(dt: number, world: World): void {
    const grazing = world.sheep.filter((s) => !s.safe);
    const penned = world.sheep.filter((s) => s.safe);
    for (const s of grazing) this.updateFree(s, grazing, dt, world);
    for (const s of penned) this.updatePenned(s, penned, dt, world);
  }

  private updateFree(s: Sheep, flock: readonly Sheep[], dt: number, world: World): void {
    if (s.lost) {
      s.state = 'RESTING';
      s.steer(0, 0, 10, 4, dt, world.layout);
      return;
    }
    const { dog, shepherd } = world;
    const want = { x: 0, z: 0 };
    const add = (v: Vec2, w: number): void => {
      want.x += v.x * w;
      want.z += v.z * w;
    };

    // Threats
    const fromDog = s.state === 'FOLLOWING' ? { x: 0, z: 0 } : avoidThreat(s.pos, dog.pos, dog.pressure);
    const fromMan = avoidThreat(s.pos, shepherd.pos, SHEEP.shepherdRadius);
    let pressure = Math.max(Math.hypot(fromDog.x, fromDog.z), Math.hypot(fromMan.x, fromMan.z) * 0.5);
    let wolfPressure = 0;
    for (const w of world.wolves) {
      if (!w.active) continue;
      const guarded = dog.state === 'PROTECT' && dist(dog.pos, s.pos) < 7;
      const radius = SHEEP.wolfRadius * (guarded || world.whistleTime > 0 ? 0.5 : 1);
      const f = avoidThreat(s.pos, w.pos, radius);
      wolfPressure = Math.max(wolfPressure, Math.hypot(f.x, f.z));
      add(f, 3.2);
    }
    if (wolfPressure > 0.1) {
      s.bonded = false;
      s.driven = 0;
    }
    pressure = Math.max(pressure, wolfPressure * 1.5);
    s.fear = clamp(Math.max(s.fear - dt * (world.whistleTime > 0 ? 1.6 : 0.45), pressure), 0, 1);

    // The dog's work
    const held = dog.targets.includes(s);
    s.driven = Math.max(0, s.driven - dt);
    if (held && dog.pushing && wolfPressure <= 0.1 && dist(dog.pos, s.pos) < 11) s.driven = 0.8;

    const homeDistance = world.nav.homeDistance(s.pos);
    const atGate = homeDistance < 12 && (s.driven > 0 || s.fear > 0.12 || s.state === 'FOLLOWING');
    const inGateway = s.pos.x < PEN.gateX + 1.2 && insidePen({ x: Math.min(s.pos.x, PEN.gateX - 0.1), z: s.pos.z }, 0);
    const homing = wolfPressure <= 0.25 && (s.driven > 0 || atGate || inGateway);

    const top = (s.bonded ? SHEEP.bondedSpeed : SHEEP.driveSpeed) * (s.isLamb ? 0.92 : 1) * world.sheepSpeedFactor;
    let speed: number;

    if (homing) {
      // Once the gate is in sight there is no turning back.
      if (atGate) s.driven = Math.max(s.driven, 0.5);
      add(world.nav.homeDirection(s.pos), 1.15);
      add(alignment(s, flock, SHEEP.neighborRadius), 0.25);
      if (!atGate && !inGateway && dog.herdCenter && riverDistance(s.pos) > 2.5) {
        add(limit({ x: (dog.herdCenter.x - s.pos.x) * 0.2, z: (dog.herdCenter.z - s.pos.z) * 0.2 }, 0.6), 0.6);
      }
      add(fromDog, 0.5);
      speed = top;
      s.state = 'DRIVEN';
    } else if (s.state === 'FOLLOWING') {
      const d = dist(s.pos, dog.pos);
      if (d > 9) s.state = 'WALKING';
      s.followRefresh -= dt;
      if (s.followRefresh <= 0) {
        s.followRefresh = 0.25;
        s.followTo = world.nav.lineClear(s.pos, dog.pos) ? null : (world.nav.findPath(s.pos, dog.pos)?.[0] ?? null);
      }
      const to = s.followTo ?? dog.pos;
      add({ x: to.x - s.pos.x, z: to.z - s.pos.z }, 1);
      speed = d > 1.9 ? 3.9 : 0;
    } else if (held && dog.collecting && dog.herdCenter && dist(dog.pos, s.pos) < 6.6) {
      const dx = dog.herdCenter.x - s.pos.x;
      const dz = dog.herdCenter.z - s.pos.z;
      const d = Math.hypot(dx, dz);
      const outside = clamp((d - dog.herdRadius * 0.7) / 2, 0, 1);
      add(limit({ x: dx, z: dz }, 1), outside * 1.2);
      add(fromDog, 0.45 * outside);
      speed = top * outside;
      s.state = 'DRIVEN';
    } else if (s.fear > 0.12) {
      add(fromDog, 1.6);
      add(fromMan, 1.4);
      add(alignment(s, flock, SHEEP.neighborRadius), 0.25);
      add(cohesion(s, flock, SHEEP.neighborRadius), 0.3);
      speed = SHEEP.grazeSpeed + (SHEEP.scaredSpeed - SHEEP.grazeSpeed) * clamp(pressure * 1.6, 0, 1);
      if (pressure < 0.05) speed = 0;
      s.state = 'SCARED';
    } else {
      speed = this.graze(s, flock, want, dt, world);
    }

    // Edges of the world
    const edge = 2.6;
    if (s.pos.x > MAP.halfX - edge) want.x -= (s.pos.x - MAP.halfX + edge) * 0.9;
    if (s.pos.x < -MAP.halfX + edge) want.x += (-MAP.halfX + edge - s.pos.x) * 0.9;
    if (s.pos.z > MAP.halfZ - edge) want.z -= (s.pos.z - MAP.halfZ + edge) * 0.9;
    if (s.pos.z < -MAP.halfZ + edge) want.z += (-MAP.halfZ + edge - s.pos.z) * 0.9;

    const l = Math.hypot(want.x, want.z);
    if (l > 1) {
      want.x /= l;
      want.z /= l;
    }
    if (!homing && speed > 0.3 && l > 0.1) this.deflect(s, want, world);

    let vx = want.x * speed;
    let vz = want.z * speed;
    const sep = separation(s, flock, SHEEP.separationRadius);
    vx += sep.x * 2.6;
    vz += sep.z * 2.6;
    // Wind nudges the loose flock downwind but never a driven one.
    if (!homing && s.fear < 0.1) {
      vx += world.wind.x;
      vz += world.wind.z;
    }
    const v = limit({ x: vx, z: vz }, Math.max(speed, 1.6));
    const calm = Math.hypot(v.x, v.z) < 0.12;
    s.steer(calm ? 0 : v.x, calm ? 0 : v.z, SHEEP.accel, s.fear > 0.3 ? 9 : 5, dt, world.layout);

    // A wanted but blocked sheep hops towards open ground.
    s.stillTime = homing && s.speed < 0.25 ? s.stillTime + dt : 0;
    if (s.stillTime > 2) {
      s.stillTime = 0;
      s.recoveries++;
      const h = world.nav.homeDirection(s.pos);
      const a = world.rng.range(-1.2, 1.2);
      s.vel.x = (h.x * Math.cos(a) - h.z * Math.sin(a)) * top;
      s.vel.z = (h.x * Math.sin(a) + h.z * Math.cos(a)) * top;
    }
  }

  /** Slow wandering around the spot the group settled on. Returns the walking speed. */
  private graze(s: Sheep, flock: readonly Sheep[], want: Vec2, dt: number, world: World): number {
    s.wanderTime -= dt;
    if (s.wanderTime <= 0) {
      const rest = world.rng.next() < 0.62;
      s.wanderTime = rest ? world.rng.range(1.5, 5) : world.rng.range(0.8, 2.2);
      const a = world.rng.range(0, Math.PI * 2);
      s.wander = rest ? { x: 0, z: 0 } : { x: Math.sin(a), z: Math.cos(a) };
    }
    const pull = cohesion(s, flock, s.bonded || world.whistleTime > 0 ? 8 : SHEEP.neighborRadius);
    const gather = world.whistleTime > 0 ? 1.6 : 0.25;
    want.x += s.wander.x * 0.7 + pull.x * gather;
    want.z += s.wander.z * 0.7 + pull.z * gather;
    const moving = Math.hypot(want.x, want.z) > 0.3;
    s.state = moving ? 'WALKING' : 'GRAZING';
    return moving ? SHEEP.grazeSpeed * (world.whistleTime > 0 ? 2.4 : 1) : 0;
  }

  /** Turns a blocked wish to the nearest open heading. */
  private deflect(s: Sheep, want: Vec2, world: World): void {
    const l = Math.hypot(want.x, want.z);
    const base = Math.atan2(want.x, want.z);
    for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
      const x = Math.sin(base + off);
      const z = Math.cos(base + off);
      if (world.nav.isWalkable({ x: s.pos.x + x * 1.6, z: s.pos.z + z * 1.6 })) {
        want.x = x * l;
        want.z = z * l;
        return;
      }
    }
  }

  private updatePenned(s: Sheep, flock: readonly Sheep[], dt: number, world: World): void {
    s.state = 'SAFE';
    s.fear = Math.max(0, s.fear - dt);
    let x = 0;
    let z = 0;
    if (s.penSpot) {
      const dx = s.penSpot.x - s.pos.x;
      const dz = s.penSpot.z - s.pos.z;
      const d = Math.hypot(dx, dz);
      s.wanderTime -= dt;
      if (d < 0.5 || s.wanderTime <= 0) s.penSpot = null;
      else {
        x = (dx / d) * 2.1;
        z = (dz / d) * 2.1;
      }
    }
    const sep = separation(s, flock, SHEEP.separationRadius);
    x += sep.x * 1.8;
    z += sep.z * 1.8;
    if (Math.hypot(x, z) < 0.25) x = z = 0;
    s.steer(x, z, 8, 5, dt, world.layout, true);
  }
}
