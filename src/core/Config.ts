import type { Vec2 } from '../types';

/** Simulation tuning. Distances are metres, speeds metres per second. */
export const STEP = 1 / 60;

export const MAP = { halfX: 30, halfZ: 20 } as const;

export const PEN = {
  minX: -26,
  maxX: -14,
  minZ: 4,
  maxZ: 14,
  /** Gate sits in the east wall. */
  gateX: -14,
  gateZ: 9,
  gateHalf: 2.3,
  /** Sheep count as home only once they are this far past the gate line. */
  safeDepth: 1.1,
} as const;

/** Short fences that flare out from the gate and funnel the flock. */
export const PEN_WINGS: readonly [Vec2, Vec2][] = [
  [{ x: -14, z: 6.7 }, { x: -10.6, z: 4.6 }],
  [{ x: -14, z: 11.3 }, { x: -10.6, z: 13.4 }],
];

export const GER = { x: -19, z: -6, r: 3.3 } as const;
export const CAMPFIRE = { x: -13.4, z: -3.2, r: 0.8 } as const;

export const RIVER = { halfWidth: 2.1 } as const;
export const riverCenterX = (z: number): number => 11 + 1.9 * Math.sin(z * 0.17);
export const BRIDGE = { z: 0, halfWidth: 2.3, reach: 3.4 } as const;

export const HILL = { x: -9, z: -14.5, r: 7.5, height: 2.1 } as const;

export const SHEEP = {
  radius: 0.62,
  lambRadius: 0.42,
  grazeSpeed: 0.7,
  driveSpeed: 1.55,
  bondedSpeed: 2.1,
  scaredSpeed: 4.2,
  accel: 9,
  neighborRadius: 4.5,
  separationRadius: 1.55,
  shepherdRadius: 2.8,
  wolfRadius: 7.5,
} as const;

export const DOG = {
  radius: 0.6,
  walk: 2.6,
  trot: 3.8,
  run: 7.2,
  accel: 22,
  herdPressure: 6.6,
  calmPressure: 2.1,
  passPressure: 3.2,
  /** Most sheep Basar can hold together at once. */
  groupCapacity: 12,
  /** GATHER also merges neighbouring clusters within this range. */
  mergeRange: 15,
  praiseBoost: 1.15,
  praiseSeconds: 8,
  praiseCooldown: 18,
} as const;

export const SHEPHERD = { radius: 0.5, walk: 2.6, run: 5.4, whistleRadius: 11, whistleCooldown: 7, whistleSeconds: 4.5 } as const;

export const WOLF = { radius: 0.55, stalk: 3.2, dash: 5.0, flee: 9.2, scareRadius: 4.2 } as const;

export const SCORE = { sheep: 100, lamb: 250, wolf: 150, second: 5, all: 500 } as const;

export const MAX_QUEUED_ACTIONS = 3;
