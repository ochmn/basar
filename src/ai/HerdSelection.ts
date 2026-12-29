import { BRIDGE, CAMPFIRE, DOG, GER, HILL, PEN, riverCenterX } from '../core/Config';
import { isFarBank, riverDistance } from '../core/MapLayout';
import type { World } from '../core/World';
import type { Sheep } from '../entities/Sheep';
import type { RejectReason, Vec2 } from '../types';
import { centroid, dist } from '../utils/math';
import type { Action, Region } from './schema';

export type Selection = { ok: true; sheep: Sheep[] } | { ok: false; reason: RejectReason };

const LINK = 5;

/** Directional regions rank groups along an axis, everything else is a place on the map. */
const AXIS: Partial<Record<Region, Vec2>> = {
  LEFT: { x: -1, z: 0 },
  WEST_FIELD: { x: -1, z: 0 },
  RIGHT: { x: 1, z: 0 },
  EAST_FIELD: { x: 1, z: 0 },
  NORTH_FIELD: { x: 0, z: -1 },
  SOUTH_FIELD: { x: 0, z: 1 },
};

export const landmarkPosition = (region: Region, world: World): Vec2 => {
  const { dog, shepherd } = world;
  switch (region) {
    case 'GER': return { x: GER.x + 1, z: GER.z + GER.r + 1.4 };
    case 'PEN': return { x: PEN.gateX + 4.5, z: PEN.gateZ };
    case 'RIVER': return { x: riverCenterX(dog.pos.z) + (isFarBank(dog.pos) ? 3.4 : -3.4), z: dog.pos.z };
    case 'BRIDGE': return { x: riverCenterX(BRIDGE.z) - 5, z: BRIDGE.z };
    case 'TREES': return { x: 2.6, z: -11.6 };
    case 'ROCKS': return { x: 1.4, z: 11.8 };
    case 'HILL': return { x: HILL.x, z: HILL.z };
    case 'NORTH_FIELD': return { x: -4, z: -11 };
    case 'SOUTH_FIELD': return { x: -4, z: 12 };
    case 'EAST_FIELD': return { x: 21, z: 0 };
    case 'WEST_FIELD': return { x: -24, z: -13 };
    case 'FAR_BANK': return { x: riverCenterX(BRIDGE.z) + 6, z: BRIDGE.z };
    case 'LEFT': return { x: dog.pos.x - 11, z: dog.pos.z };
    case 'RIGHT': return { x: dog.pos.x + 11, z: dog.pos.z };
    case 'NEAR_PLAYER': return { x: shepherd.pos.x + 1.6, z: shepherd.pos.z + 1 };
  }
};

/** Sheep that stand within `LINK` metres of each other, transitively, form one group. */
export const findClusters = (sheep: readonly Sheep[]): Sheep[][] => {
  const left = new Set(sheep);
  const out: Sheep[][] = [];
  for (const seed of sheep) {
    if (!left.delete(seed)) continue;
    const group = [seed];
    for (let i = 0; i < group.length; i++) {
      for (const o of left) {
        if (dist(group[i]!.pos, o.pos) < LINK) {
          left.delete(o);
          group.push(o);
        }
      }
    }
    out.push(group);
  }
  return out;
};

export const nearestLandmark = (p: Vec2, world: World): Region => {
  if (isFarBank(p)) return 'FAR_BANK';
  const places: Region[] = ['GER', 'PEN', 'TREES', 'ROCKS', 'HILL', 'BRIDGE'];
  const best = places.reduce((a, b) => (dist(landmarkPosition(a, world), p) <= dist(landmarkPosition(b, world), p) ? a : b));
  if (dist(landmarkPosition(best, world), p) < 7) return best;
  return riverDistance(p) < 5 ? 'RIVER' : dist(p, CAMPFIRE) < 7 ? 'GER' : p.z < 0 ? 'NORTH_FIELD' : 'SOUTH_FIELD';
};

const regionScore = (group: readonly Sheep[], region: Region, world: World): number => {
  const c = centroid(group);
  const axis = AXIS[region];
  if (axis) return -(c.x * axis.x + c.z * axis.z);
  if (region === 'RIVER') return Math.max(0, riverDistance(c)) + dist(c, world.dog.pos) * 0.05;
  if (region === 'FAR_BANK') return dist(c, world.dog.pos);
  return dist(c, landmarkPosition(region, world));
};

/** Turns "the sheep by the river" into actual animals, within what one dog can hold. */
export const selectHerd = (world: World, action: Action, merge: boolean): Selection => {
  const loose = world.unsafeSheep().filter((s) => !s.lost && s.state !== 'FOLLOWING');
  if (!loose.length) return { ok: false, reason: 'NO_SHEEP' };
  const { region, color } = action;
  const far = isFarBank(world.dog.pos);
  let pool = loose;
  if (region === 'FAR_BANK') pool = loose.filter((s) => isFarBank(s.pos));
  else if (!region && !color) pool = loose.filter((s) => isFarBank(s.pos) === far);
  // When Basar himself is across the river, "the other side" and "home" both lead back to the home bank.
  if (!pool.length && far && (!region || region === 'FAR_BANK')) pool = loose;
  if (!pool.length) return { ok: false, reason: region ? 'NO_SHEEP' : 'NO_SHEEP_THIS_SIDE' };

  let clusters = findClusters(pool);
  if (color) {
    const count = (g: readonly Sheep[]): number => g.filter((s) => s.color === color).length;
    clusters = clusters.filter((g) => count(g) > 0).sort((a, b) => count(b) - count(a));
    if (!clusters.length) return { ok: false, reason: 'NO_SHEEP' };
  }
  const score = (g: readonly Sheep[]): number =>
    region ? regionScore(g, region, world) : color ? 0 : dist(centroid(g), world.dog.pos);
  const seed = clusters.reduce((a, b) => (score(b) < score(a) - 1e-6 ? b : a));
  const c = centroid(seed);
  const picked = [...seed].sort((a, b) => dist(a.pos, c) - dist(b.pos, c)).slice(0, DOG.groupCapacity);
  if (merge) {
    const bank = isFarBank(c);
    const range = region || color ? 7 : DOG.mergeRange;
    const others = clusters
      .filter((g) => g !== seed && isFarBank(centroid(g)) === bank)
      .sort((a, b) => dist(centroid(a), c) - dist(centroid(b), c));
    for (const g of others) {
      if (dist(centroid(g), c) < range && picked.length + g.length <= DOG.groupCapacity) picked.push(...g);
    }
  }
  return { ok: true, sheep: picked };
};
