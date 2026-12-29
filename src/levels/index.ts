import type { LevelId, Vec2, WeatherKind } from '../types';

export interface GroupSpawn {
  /** Candidate centres. One is picked per seed. */
  anchors: readonly Vec2[];
  count: number;
}

export interface LevelDef {
  id: LevelId;
  /** Total animals to bring home, the lost lamb included. */
  sheep: number;
  seconds: number;
  groups: readonly GroupSpawn[];
  /** Hiding places. Undefined when no lamb is missing. */
  lambSpots?: readonly Vec2[];
  /** Appearance windows as fractions of the time limit. */
  wolves: readonly (readonly [number, number])[];
  weather: { from: WeatherKind; to: WeatherKind };
  frozenRiver: boolean;
  /** 0 warm morning … 1 dusk. Drives light colour only. */
  daylight: number;
  extraRocks: number;
  tutorial: boolean;
}

const v = (x: number, z: number): Vec2 => ({ x, z });

/** All levels share one map. Only spawns, threats and weather differ. */
export const LEVELS: Record<LevelId, LevelDef> = {
  1: {
    id: 1,
    sheep: 10,
    seconds: 120,
    groups: [
      { anchors: [v(3, 6), v(4, 4), v(1, 8)], count: 6 },
      { anchors: [v(0, -7), v(3, -6), v(-2, -8)], count: 4 },
    ],
    wolves: [],
    weather: { from: 'CLEAR', to: 'CLOUDY' },
    frozenRiver: false,
    daylight: 0.1,
    extraRocks: 0,
    tutorial: true,
  },
  2: {
    id: 2,
    sheep: 15,
    seconds: 150,
    groups: [
      { anchors: [v(-3, 7), v(0, 8), v(-4, 4)], count: 8 },
      { anchors: [v(-9, -13), v(-6, -12), v(-3, -9)], count: 6 },
    ],
    lambSpots: [v(4.6, -15.6), v(1.2, -16.6), v(3.6, 16.6), v(-1.4, 17)],
    wolves: [],
    weather: { from: 'CLEAR', to: 'WINDY' },
    frozenRiver: false,
    daylight: 0.35,
    extraRocks: 2,
    tutorial: false,
  },
  3: {
    id: 3,
    sheep: 20,
    seconds: 180,
    groups: [
      { anchors: [v(-2, 6), v(1, 7), v(-3, 3)], count: 8 },
      { anchors: [v(-8, -12), v(-10, -10), v(-5, -11)], count: 6 },
      { anchors: [v(21, 6), v(20, -6), v(22, 2)], count: 6 },
    ],
    wolves: [[0.12, 0.24]],
    weather: { from: 'CLOUDY', to: 'WINDY' },
    frozenRiver: false,
    daylight: 0.6,
    extraRocks: 3,
    tutorial: false,
  },
  4: {
    id: 4,
    sheep: 25,
    seconds: 180,
    groups: [
      { anchors: [v(-1, 5), v(1, 7), v(-3, 3)], count: 8 },
      { anchors: [v(20, 8), v(22, 6), v(19, 10)], count: 9 },
      { anchors: [v(20, -9), v(22, -7), v(19, -11)], count: 8 },
    ],
    wolves: [],
    weather: { from: 'CLOUDY', to: 'LIGHT_SNOW' },
    frozenRiver: true,
    daylight: 0.45,
    extraRocks: 3,
    tutorial: false,
  },
  5: {
    id: 5,
    sheep: 30,
    seconds: 240,
    groups: [
      { anchors: [v(-1, 5), v(0, 8), v(-3, 3)], count: 9 },
      { anchors: [v(-8, -12), v(-10, -10), v(-5, -11)], count: 8 },
      { anchors: [v(20, 7), v(22, 5), v(19, 9)], count: 6 },
      { anchors: [v(20, -8), v(22, -6), v(19, -10)], count: 6 },
    ],
    lambSpots: [v(4.6, -15.6), v(1.2, -16.6), v(3.6, 16.6), v(-1.4, 17)],
    wolves: [[0.15, 0.25], [0.55, 0.65]],
    weather: { from: 'WINDY', to: 'SNOWSTORM' },
    frozenRiver: true,
    daylight: 0.85,
    extraRocks: 3,
    tutorial: false,
  },
};

export const LEVEL_IDS: readonly LevelId[] = [1, 2, 3, 4, 5];
