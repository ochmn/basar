import { parseLocally } from '../../src/ai/LocalCommandParser';
import { findClusters } from '../../src/ai/HerdSelection';
import { STEP } from '../../src/core/Config';
import { isFarBank, insidePen, riverDistance, onBridge } from '../../src/core/MapLayout';
import { World } from '../../src/core/World';
import { LEVELS } from '../../src/levels';
import type { LevelId } from '../../src/types';
import { dist } from '../../src/utils/math';

export interface GameReport {
  level: LevelId;
  seed: number;
  won: boolean;
  timeLeft: number;
  saved: number;
  total: number;
  commands: number;
  score: number;
  /** Rule violations: wall crossing, standing in water, leaving the map, teleporting. */
  violations: string[];
}

export type Policy = (world: World, idleFor: number) => string | null;

/** Plays like a decent human: one typed sentence at a time, only when Basar is free or danger shows up. */
export const sensible: Policy = (world, idleFor) => {
  const { dog } = world;
  const wolf = world.activeWolf();
  if (wolf && dog.state !== 'CHASE_WOLF') {
    const near = world.unsafeSheep().some((s) => dist(s.pos, wolf.pos) < 12);
    if (near) return 'Чоныг хөө!';
  }
  if (dog.busy || idleFor < 1) return null;
  const loose = world.unsafeSheep().filter((s) => !s.lost);
  if (dog.selected.length) return 'Bring them home';
  if (!loose.length) return world.lamb?.lost || (world.lamb && !world.lamb.safe) ? 'xurgaa olood ir' : null;
  const here = loose.filter((s) => isFarBank(s.pos) === isFarBank(dog.pos));
  if (here.length) return findClusters(here).length > 1 ? 'Хонио хураагаад хашаанд оруул' : 'Bring the sheep home';
  return 'Голын цаана байгаа хонио хураагаад хашаанд оруул';
};

/** A slower, jumpier person: thinks before every order and drops everything for any wolf, however far away. */
export const hesitant = (seconds: number): Policy => {
  let since: number | null = null;
  return (world, idleFor) => {
    const wolf = world.activeWolf() && world.dog.state !== 'CHASE_WOLF';
    const say = wolf ? 'Чоныг хөө!' : sensible(world, idleFor + 1);
    if (!say) {
      since = null;
      return null;
    }
    since ??= world.elapsed;
    if (world.elapsed - since < seconds) return null;
    since = null;
    return say;
  };
};

/** The lazy player the design must not reward: the same sentence, once. */
export const oneCommand: Policy = (world) => (world.elapsed < 0.1 && !world.dog.busy ? 'Gather all the sheep' : null);

export const play = (level: LevelId, seed: number, policy: Policy = sensible): GameReport => {
  const world = new World(LEVELS[level], seed);
  const violations: string[] = [];
  let idle = 0;
  let commands = 0;
  while (world.outcome === 'PLAYING' && world.elapsed < LEVELS[level].seconds + 1) {
    idle = world.dog.busy ? 0 : idle + STEP;
    const text = policy(world, idle);
    if (text) {
      commands++;
      idle = 0;
      world.issue(parseLocally(text).actions);
    }
    const before = world.sheep.map((s) => ({ in: insidePen(s.pos), x: s.pos.x, z: s.pos.z, safe: s.safe }));
    world.step(STEP);
    world.sheep.forEach((s, i) => {
      const b = before[i]!;
      const moved = Math.hypot(s.pos.x - b.x, s.pos.z - b.z);
      if (moved > 0.35) violations.push(`sheep ${s.id} jumped ${moved.toFixed(2)}m`);
      const now = insidePen(s.pos);
      if (now && !b.in && Math.abs(b.z - 9) > 2.35) violations.push(`sheep ${s.id} crossed a fence at z=${b.z.toFixed(2)}`);
      if (b.safe && !now) violations.push(`sheep ${s.id} left the pen`);
      if (!s.safe && riverDistance(s.pos) < 0 && !onBridge(s.pos)) violations.push(`sheep ${s.id} in the water`);
      if (Number.isNaN(s.pos.x + s.pos.z)) violations.push('NaN');
    });
  }
  return {
    level, seed, violations: violations.slice(0, 5), commands,
    won: world.outcome === 'WON', timeLeft: world.timeLeft,
    saved: world.savedCount, total: world.sheep.length, score: world.score.total,
  };
};
