import { CAMPFIRE, DOG, MAX_QUEUED_ACTIONS, PEN, WOLF } from '../core/Config';
import { isFarBank } from '../core/MapLayout';
import type { World } from '../core/World';
import { Mover } from '../entities/Mover';
import type { Sheep } from '../entities/Sheep';
import type { DogState, RejectReason, Vec2 } from '../types';
import { centroid, clamp, dist, normalize } from '../utils/math';
import { landmarkPosition, selectHerd } from './HerdSelection';
import type { Action, ActionType } from './schema';

const STATE_OF: Record<ActionType, DogState> = {
  CALL: 'LISTENING',
  GATHER: 'GATHER',
  DRIVE_TO_PEN: 'DRIVE_TO_PEN',
  FIND_LAMB: 'FIND_LAMB',
  PROTECT: 'PROTECT',
  CHASE_WOLF: 'CHASE_WOLF',
  RETURN: 'RETURN',
  FOLLOW: 'FOLLOW_PLAYER',
  MOVE_TO: 'MOVE_TO',
  STOP: 'STOP',
  SIT: 'SIT',
  PRAISE: 'CELEBRATE',
};

/**
 * Basar. A command only gives him a goal. How to reach it, where to stand, which straggler to fetch and
 * when to back off are decided here, every step, from what he can see.
 */
export class DogAgent extends Mover {
  state: DogState = 'SIT';
  current: Action | null = null;
  queue: Action[] = [];

  /** Sheep being worked right now, and the group kept from the last GATHER. */
  targets: Sheep[] = [];
  selected: Sheep[] = [];
  herdCenter: Vec2 | null = null;
  herdRadius = 0;
  /** True while in position behind the flock / behind a straggler. */
  pushing = false;
  collecting = false;

  /** How far sheep react to him. A dog at ease barely bothers them, a working one does. */
  pressure: number = DOG.calmPressure;
  boost = 0;
  /** Seconds he keeps looking at the shepherd after hearing his name. */
  attention = 0;
  /** Where to look while resting. Set by menus and cinematics. */
  gaze: Vec2 | null = null;

  private boostCooldown = 0;
  private time = 0;
  private stateTime = 0;
  private settled = 0;
  private barkIn = 2;
  private sniff = 0;
  private pickupIn = 0;

  constructor(pos: Vec2) {
    super(pos, DOG.radius);
  }

  /** Replaces the plan, or adds to it. STOP always wins immediately. */
  command(orders: readonly Action[], append: boolean, world: World): void {
    // "Basar, gather the sheep" may arrive as a call and an order. Listening has no end, so the order would never start.
    const work = orders.filter((a) => a.type !== 'CALL');
    const actions = work.length ? work : orders.slice(0, 1);
    if (!actions.length) return;
    this.attention = 1.2;
    const stop = actions.find((a) => a.type === 'STOP');
    if (stop) {
      this.queue = [];
      this.begin(stop, world);
      return;
    }
    const praise = actions.length === 1 && actions[0]!.type === 'PRAISE';
    const call = actions.length === 1 && actions[0]!.type === 'CALL';
    if (praise) this.praise(world);
    if (call) world.events.emit('dogCalled', {});
    // A kind word or his name never interrupts work in progress.
    if ((praise || call) && this.busy) {
      this.bark(world, false);
      return;
    }
    if (append && this.current) {
      this.queue.push(...actions);
      this.queue.length = Math.min(this.queue.length, MAX_QUEUED_ACTIONS);
      return;
    }
    this.queue = actions.slice(1, MAX_QUEUED_ACTIONS);
    this.begin(actions[0]!, world);
  }

  get busy(): boolean {
    return this.current !== null && !['CALL', 'STOP', 'SIT', 'PRAISE'].includes(this.current.type);
  }

  private setState(to: DogState, world: World): void {
    if (this.state === to) return;
    const from = this.state;
    this.state = to;
    this.stateTime = 0;
    world.events.emit('dogStateChanged', { from, to });
  }

  private bark(world: World, loud: boolean): void {
    world.events.emit('dogBark', { pos: { ...this.pos }, loud });
  }

  private praise(world: World): void {
    if (this.boostCooldown <= 0) {
      this.boost = DOG.praiseSeconds;
      this.boostCooldown = DOG.praiseCooldown;
    }
    world.events.emit('dogPraised', {});
  }

  private begin(action: Action, world: World): void {
    this.release();
    this.clearPath();
    this.current = action;
    const reject = this.prepare(action, world);
    if (reject) {
      world.events.emit('actionRejected', { reason: reject });
      this.next(world);
      return;
    }
    this.setState(STATE_OF[action.type], world);
    this.stateTime = 0;
    world.events.emit('actionStarted', { type: action.type, count: this.targets.length });
  }

  /** Resolves the goal against the real world. Returns a reason when it makes no sense. */
  private prepare(action: Action, world: World): RejectReason | null {
    const chasable = world.activeWolf();
    switch (action.type) {
      case 'GATHER': {
        const pick = selectHerd(world, action, true);
        if (!pick.ok) return pick.reason;
        this.targets = pick.sheep;
        break;
      }
      case 'DRIVE_TO_PEN': {
        const kept = this.selected.filter((s) => !s.safe);
        if (kept.length && !action.region && !action.color) this.targets = kept;
        else {
          const pick = selectHerd(world, action, false);
          if (!pick.ok) return pick.reason;
          this.targets = pick.sheep;
        }
        break;
      }
      case 'FIND_LAMB': {
        const lamb = world.lamb;
        if (!lamb || lamb.safe) return 'NO_LAMB';
        this.sniff = 0.6;
        break;
      }
      case 'CHASE_WOLF':
        if (!chasable) return 'NO_WOLF';
        this.bark(world, true);
        break;
      default:
        break;
    }
    return null;
  }

  private release(): void {
    this.targets = [];
    this.herdCenter = null;
    this.pushing = false;
    this.collecting = false;
    this.settled = 0;
    this.pressure = DOG.calmPressure;
  }

  private next(world: World): void {
    const action = this.queue.shift();
    if (action) this.begin(action, world);
    else {
      this.release();
      this.clearPath();
      this.current = null;
      this.setState('IDLE', world);
    }
  }

  private finish(world: World): void {
    const type = this.current?.type;
    if (type) world.events.emit('actionDone', { type, remaining: this.queue.length });
    this.next(world);
  }

  update(dt: number, world: World): void {
    this.time += dt;
    this.stateTime += dt;
    this.attention = Math.max(0, this.attention - dt);
    this.boost = Math.max(0, this.boost - dt);
    this.boostCooldown = Math.max(0, this.boostCooldown - dt);
    this.selected = this.selected.filter((s) => !s.safe && s.bonded);

    switch (this.state) {
      case 'GATHER': this.gather(dt, world); break;
      case 'DRIVE_TO_PEN': this.drive(dt, world); break;
      case 'FIND_LAMB': this.findLamb(dt, world); break;
      case 'PROTECT': this.protect(dt, world); break;
      case 'CHASE_WOLF': this.chase(dt, world); break;
      case 'FOLLOW_PLAYER': this.follow(dt, world); break;
      case 'RETURN': this.comeBack(dt, world); break;
      case 'LISTENING': this.listen(dt, world); break;
      case 'MOVE_TO': this.moveTo(dt, world); break;
      case 'CELEBRATE':
        this.rest(dt, world);
        if (this.stateTime > 2.4) this.finish(world);
        break;
      case 'IDLE':
      case 'STOP':
      case 'SIT':
        this.rest(dt, world);
        if (this.state !== 'IDLE' && this.queue.length && this.stateTime > 1) this.finish(world);
        break;
    }
  }

  private paced(base: number): number {
    return base * (this.boost > 0 ? DOG.praiseBoost : 1);
  }

  private go(goal: Vec2, speed: number, dt: number, world: World, avoid?: readonly Vec2[], avoidRadius = 0, arrive = 0.5): boolean {
    return this.navigate(goal, this.paced(speed), DOG.accel, dt, world.nav, world.layout, avoid ? { avoid, avoidRadius, arrive } : { arrive });
  }

  private rest(dt: number, world: World): void {
    this.steer(0, 0, DOG.accel, 8, dt, world.layout);
    // He watches the shepherd when addressed, otherwise the flock he is holding.
    const watch = this.gaze ?? (this.attention <= 0 && this.selected.length ? centroid(this.selected) : world.shepherd.pos);
    this.face(watch, 4, dt);
    const wolf = world.activeWolf();
    if (wolf && dist(wolf.pos, this.pos) < 12) this.workBark(dt, world, 1.6, true);
  }

  private workBark(dt: number, world: World, every: number, loud = false): void {
    this.barkIn -= dt;
    if (this.barkIn > 0) return;
    this.barkIn = every * world.rng.range(0.7, 1.4);
    this.bark(world, loud);
  }

  // --- Herding -----------------------------------------------------------------------------------------

  private refreshHerd(): boolean {
    this.targets = this.targets.filter((s) => !s.safe);
    if (!this.targets.length) return false;
    this.herdCenter = centroid(this.targets);
    this.herdRadius = 1.05 * Math.sqrt(this.targets.length) + 1.5;
    return true;
  }

  /** The straggler furthest outside the group, if any. */
  private straggler(world: World): Sheep | null {
    const c = this.herdCenter!;
    let worst: Sheep | null = null;
    let worstD = this.herdRadius + 1.1;
    for (const s of this.targets) {
      const d = dist(s.pos, c);
      if (d > worstD && world.nav.lineClear(s.pos, c)) {
        worst = s;
        worstD = d;
      }
    }
    return worst;
  }

  /** Circles wide and quiet to a point behind the sheep, then leans in. Returns true when in place. */
  private takePosition(goal: Vec2, dt: number, world: World, workSpeed: number): boolean {
    const spot = world.nav.nearest(goal);
    const d = dist(this.pos, spot);
    if (d > 3.2) {
      const avoid = world.unsafeSheep().filter((s) => !s.lost).map((s) => s.pos);
      this.go(spot, d > 7 ? DOG.run : DOG.trot * 1.25, dt, world, avoid, 4.2);
      this.pressure = DOG.passPressure;
      return false;
    }
    this.go(spot, workSpeed, dt, world, undefined, 0, 0.25);
    if (this.speed < 0.4 && this.herdCenter) this.face(this.herdCenter, 6, dt);
    this.pressure = DOG.herdPressure;
    this.workBark(dt, world, 3.4);
    return true;
  }

  private collect(s: Sheep, dt: number, world: World): void {
    const c = this.herdCenter!;
    const out = normalize({ x: s.pos.x - c.x, z: s.pos.z - c.z });
    this.collecting = this.takePosition({ x: s.pos.x + out.x * 2.3, z: s.pos.z + out.z * 2.3 }, dt, world, DOG.trot * 1.2);
    this.pushing = false;
  }

  private gather(dt: number, world: World): void {
    if (!this.refreshHerd()) return this.finish(world);
    const far = this.straggler(world);
    if (far) {
      this.settled = 0;
      this.collect(far, dt, world);
    } else {
      this.collecting = false;
      this.settled += dt;
      const c = this.herdCenter!;
      const away = world.nav.homeDirection(c);
      this.takePosition({ x: c.x - away.x * (this.herdRadius + 2.6), z: c.z - away.z * (this.herdRadius + 2.6) }, dt, world, DOG.trot);
      this.pressure = DOG.calmPressure;
    }
    // Good enough beats perfect: a stubborn straggler must not eat the clock.
    if (this.settled > 0.7 || this.stateTime > 22) {
      const c = this.herdCenter!;
      this.selected = this.targets.filter((s) => dist(s.pos, c) < this.herdRadius + 4);
      for (const s of this.selected) s.bonded = true;
      this.finish(world);
    }
  }

  private drive(dt: number, world: World): void {
    if (!this.refreshHerd()) return this.finish(world);
    const c = this.herdCenter!;
    this.pickUp(dt, world, c);

    const nearGate = world.nav.homeDistance(c) < 13;
    const far = nearGate ? null : this.straggler(world);
    if (far && world.nav.homeDistance(far.pos) > world.nav.homeDistance(c) - 1) {
      this.collect(far, dt, world);
      return;
    }
    this.collecting = false;

    let rear = this.targets[0]!;
    for (const s of this.targets) if (world.nav.homeDistance(s.pos) > world.nav.homeDistance(rear.pos)) rear = s;
    const anchor = { x: c.x + (rear.pos.x - c.x) * 0.7, z: c.z + (rear.pos.z - c.z) * 0.7 };
    const dir = world.nav.homeDirection(rear.pos);
    // Weave from flank to flank, the way herding dogs do.
    const sway = Math.sin(this.time * 1.5) * clamp(this.herdRadius * 0.45, 0.4, 1.7) * (nearGate ? 0.6 : 1);
    const goal = { x: anchor.x - dir.x * 3 - dir.z * sway, z: anchor.z - dir.z * 3 + dir.x * sway };
    this.pushing = this.takePosition(goal, dt, world, DOG.trot) || dist(this.pos, rear.pos) < 5;
  }

  /** Loose sheep the flock walks past come along, up to what he can hold. */
  private pickUp(dt: number, world: World, c: Vec2): void {
    this.pickupIn -= dt;
    if (this.pickupIn > 0 || !this.pushing) return;
    this.pickupIn = 0.4;
    for (const s of world.unsafeSheep()) {
      if (this.targets.length >= DOG.groupCapacity) return;
      if (!s.lost && s.state !== 'FOLLOWING' && !this.targets.includes(s) && dist(s.pos, c) < this.herdRadius + 2) this.targets.push(s);
    }
  }

  // --- Lamb, wolf and company --------------------------------------------------------------------------

  private findLamb(dt: number, world: World): void {
    const lamb = world.lamb;
    if (!lamb || lamb.safe) return this.finish(world);
    this.pressure = DOG.calmPressure;
    if (lamb.lost) {
      if (this.sniff > 0) {
        // Nose down for a moment, then on along the trail.
        this.sniff -= dt;
        this.steer(0, 0, DOG.accel, 6, dt, world.layout);
        if (this.sniff <= 0) this.settled = 0;
        return;
      }
      this.settled += dt;
      if (this.settled > 1.7 && dist(this.pos, lamb.pos) > 6) this.sniff = 0.55;
      const there = this.go(lamb.pos, DOG.run * 0.85, dt, world, undefined, 0, 1.7);
      if (there || dist(this.pos, lamb.pos) < 2) {
        lamb.lost = false;
        lamb.state = 'FOLLOWING';
        this.bark(world, true);
        world.events.emit('lambFound', { pos: { ...lamb.pos } });
      }
      return;
    }
    const gap = dist(this.pos, lamb.pos);
    if (lamb.state !== 'FOLLOWING' && lamb.state !== 'DRIVEN') {
      if (gap > 2.2) this.go(lamb.pos, DOG.trot * 1.3, dt, world, undefined, 0, 1.8);
      if (gap <= 2.4) lamb.state = 'FOLLOWING';
      return;
    }
    // Lead it into the funnel. From there the lamb trots through the gate by itself.
    const wait = gap > 4;
    const beside = { x: PEN.gateX + 2.4, z: PEN.gateZ + 1.3 };
    if (wait && lamb.state === 'FOLLOWING') {
      this.steer(0, 0, DOG.accel, 6, dt, world.layout);
      this.face(lamb.pos, 6, dt);
    } else this.go(beside, 3.5, dt, world);
  }

  private follow(dt: number, world: World): void {
    const p = world.shepherd;
    this.pressure = DOG.calmPressure;
    const side = { x: p.pos.x - Math.sin(p.heading) * 1.3 + Math.cos(p.heading) * 1.4, z: p.pos.z - Math.cos(p.heading) * 1.3 - Math.sin(p.heading) * 1.4 };
    const d = dist(this.pos, side);
    if (d > 1.1 && !this.gaze) this.go(world.nav.nearest(side), d > 6 ? DOG.run : Math.max(DOG.walk, p.speed * 1.1), dt, world);
    else this.rest(dt, world);
  }

  private comeBack(dt: number, world: World): void {
    const avoid = this.selected.map((s) => s.pos);
    if (dist(this.pos, world.shepherd.pos) < 2 || this.go(world.shepherd.pos, DOG.run, dt, world, avoid, 3, 1.9)) this.finish(world);
  }

  private listen(dt: number, world: World): void {
    if (dist(this.pos, world.shepherd.pos) > 3.2 && this.stateTime < 12) this.go(world.shepherd.pos, DOG.run, dt, world, undefined, 0, 2);
    else this.rest(dt, world);
  }

  private moveTo(dt: number, world: World): void {
    const goal = world.nav.nearest(landmarkPosition(this.current?.region ?? 'NEAR_PLAYER', world));
    // Directional goals are fixed at the first step, they must not run ahead of him.
    this.herdCenter ??= goal;
    if (this.go(this.herdCenter, DOG.run * 0.85, dt, world)) this.finish(world);
  }

  private chase(dt: number, world: World): void {
    const wolf = world.activeWolf();
    if (!wolf) return this.finish(world);
    this.pressure = DOG.passPressure;
    this.workBark(dt, world, 0.8, true);
    this.go({ x: wolf.pos.x + wolf.vel.x * 0.3, z: wolf.pos.z + wolf.vel.z * 0.3 }, DOG.run, dt, world, undefined, 0, 0.6);
    if (dist(this.pos, wolf.pos) < WOLF.scareRadius) {
      this.bark(world, true);
      wolf.scare(world);
    }
  }

  private protect(dt: number, world: World): void {
    const wolf = world.activeWolf();
    if (wolf && dist(this.pos, wolf.pos) < 11) {
      this.chase(dt, world);
      return;
    }
    const herd = world.unsafeSheep().filter((s) => !s.lost);
    if (!herd.length || (this.queue.length && !wolf && this.stateTime > 5)) return this.finish(world);
    const focus = wolf?.pos ?? this.pos;
    const ward = herd.reduce((a, b) => (dist(a.pos, focus) < dist(b.pos, focus) ? a : b));
    const near = herd.filter((s) => dist(s.pos, ward.pos) < 7 && isFarBank(s.pos) === isFarBank(ward.pos));
    const c = centroid(near);
    const r = 1.1 * Math.sqrt(near.length) + 3.4;
    this.pressure = DOG.calmPressure;
    let goal: Vec2;
    if (wolf) {
      const d = normalize({ x: wolf.pos.x - c.x, z: wolf.pos.z - c.z });
      goal = { x: c.x + d.x * r, z: c.z + d.z * r };
    } else {
      const a = this.time * 0.45;
      goal = { x: c.x + Math.sin(a) * r, z: c.z + Math.cos(a) * r };
    }
    this.go(world.nav.nearest(goal), wolf ? DOG.run : DOG.trot * 0.8, dt, world, near.map((s) => s.pos), 3);
  }

  /** Where he sits when a level begins: beside the shepherd, by the fire. */
  static startPosition(): Vec2 {
    return { x: CAMPFIRE.x + 4.2, z: CAMPFIRE.z + 3.6 };
  }
}
