import type { Vec2 } from '../types';
import type { Rng } from '../utils/Rng';
import { BRIDGE, CAMPFIRE, GER, MAP, PEN, PEN_WINGS, riverCenterX, RIVER } from './Config';

export interface Circle extends Vec2 {
  r: number;
}
export interface Segment {
  a: Vec2;
  b: Vec2;
}
export interface TreeSpot extends Circle {
  kind: 'larch' | 'birch';
  scale: number;
}

const tree = (x: number, z: number, kind: TreeSpot['kind'], scale = 1): TreeSpot => ({ x, z, r: 0.55, kind, scale });

/** The grove is a landmark, the rest frame the map edges. */
export const TREES: readonly TreeSpot[] = [
  tree(2.4, -14, 'larch', 1.15),
  tree(5.7, -13, 'birch', 0.95),
  tree(6.4, -16.6, 'larch', 1.3),
  tree(3, -18, 'larch', 1.05),
  tree(-0.8, -15, 'birch', 1),
  tree(-26.5, -10, 'larch', 1.1),
  tree(-28, -1.5, 'larch', 1.25),
  tree(16.5, -17, 'larch', 1.2),
  tree(26.5, -13, 'larch', 1),
  tree(28, 2.5, 'birch', 1.05),
  tree(25, 15.5, 'larch', 1.25),
  tree(-28.3, 17.5, 'birch', 0.95),
  tree(-8, 18, 'larch', 1),
];

export const ROCKS: readonly Circle[] = [
  { x: 1.2, z: 14.9, r: 1.6 },
  { x: 4.3, z: 14, r: 1.1 },
  { x: -1.4, z: 14.4, r: 1 },
  { x: 5.8, z: 17.2, r: 0.9 },
  { x: 24, z: -16.5, r: 1.3 },
  { x: -15.5, z: -16.8, r: 1.1 },
];

const PEN_WALLS: readonly Segment[] = [
  { a: { x: PEN.minX, z: PEN.minZ }, b: { x: PEN.maxX, z: PEN.minZ } },
  { a: { x: PEN.minX, z: PEN.maxZ }, b: { x: PEN.maxX, z: PEN.maxZ } },
  { a: { x: PEN.minX, z: PEN.minZ }, b: { x: PEN.minX, z: PEN.maxZ } },
  { a: { x: PEN.maxX, z: PEN.minZ }, b: { x: PEN.maxX, z: PEN.gateZ - PEN.gateHalf } },
  { a: { x: PEN.maxX, z: PEN.gateZ + PEN.gateHalf }, b: { x: PEN.maxX, z: PEN.maxZ } },
  ...PEN_WINGS.map(([a, b]) => ({ a, b })),
];

export const GATE: Segment = {
  a: { x: PEN.maxX, z: PEN.gateZ - PEN.gateHalf },
  b: { x: PEN.maxX, z: PEN.gateZ + PEN.gateHalf },
};

export interface MapLayout {
  circles: readonly Circle[];
  segments: readonly Segment[];
  extraRocks: readonly Circle[];
}

export const createLayout = (extraRocks: readonly Circle[]): MapLayout => ({
  circles: [GER, CAMPFIRE, ...TREES, ...ROCKS, ...extraRocks],
  segments: PEN_WALLS,
  extraRocks,
});

/** Random boulders on the open steppe, clear of the gate, the bridge and each other. */
export const rollExtraRocks = (rng: Rng, count: number, keepClear: readonly Vec2[]): Circle[] => {
  const out: Circle[] = [];
  for (let tries = 0; out.length < count && tries < 200; tries++) {
    const rock = { x: rng.range(-12, 26), z: rng.range(-16, 16), r: rng.range(0.7, 1.2) };
    const far = (p: Vec2, d: number): boolean => Math.hypot(p.x - rock.x, p.z - rock.z) > d + rock.r;
    if (
      Math.abs(rock.x - riverCenterX(rock.z)) > RIVER.halfWidth + 3 &&
      far({ x: PEN.gateX, z: PEN.gateZ }, 9) &&
      far({ x: riverCenterX(BRIDGE.z), z: BRIDGE.z }, 7.5) &&
      far({ x: -5, z: 6 }, 4) &&
      keepClear.every((p) => far(p, 4.5)) &&
      [GER, CAMPFIRE, ...TREES, ...ROCKS, ...out].every((o) => far(o, o.r + 2.5))
    ) {
      out.push(rock);
    }
  }
  return out;
};

export const insidePen = (p: Vec2, margin = 0): boolean =>
  p.x > PEN.minX + margin && p.x < PEN.maxX - margin && p.z > PEN.minZ + margin && p.z < PEN.maxZ - margin;

export const insideMap = (p: Vec2, margin = 0): boolean =>
  Math.abs(p.x) <= MAP.halfX - margin && Math.abs(p.z) <= MAP.halfZ - margin;

/** Negative in the water, positive on land. */
export const riverDistance = (p: Vec2): number => Math.abs(p.x - riverCenterX(p.z)) - RIVER.halfWidth;

export const onBridge = (p: Vec2): boolean =>
  Math.abs(p.z - BRIDGE.z) < BRIDGE.halfWidth && Math.abs(p.x - riverCenterX(BRIDGE.z)) < BRIDGE.reach;

/** East of the river is the far bank, the pen and ger are on the near one. */
export const isFarBank = (p: Vec2): boolean => p.x > riverCenterX(p.z);
