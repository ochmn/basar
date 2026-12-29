import { SHEEP } from '../core/Config';
import type { SheepColor, SheepState, Vec2 } from '../types';
import { Mover } from './Mover';

export class Sheep extends Mover {
  state: SheepState = 'GRAZING';
  /** 0 calm … 1 panicking. */
  fear = 0;
  /** Seconds the flock keeps moving after the dog last pressed it. */
  driven = 0;
  /** Set while the dog holds this sheep in a gathered group. */
  bonded = false;
  safe = false;
  /** A lost lamb is invisible to GATHER until Basar finds it. */
  lost = false;
  /** Rest position in the pen, chosen on arrival. */
  penSpot: Vec2 | null = null;
  wander: Vec2 = { x: 0, z: 0 };
  wanderTime = 0;
  stillTime = 0;
  /** Next waypoint while trotting after the dog, refreshed a few times a second. */
  followTo: Vec2 | null = null;
  followRefresh = 0;

  constructor(
    readonly id: number,
    pos: Vec2,
    readonly color: SheepColor,
    readonly isLamb: boolean,
    /** Body size multiplier, for visual variety. */
    readonly scale: number,
    readonly home: Vec2,
  ) {
    super(pos, isLamb ? SHEEP.lambRadius : SHEEP.radius);
  }
}
