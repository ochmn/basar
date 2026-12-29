import type { World } from '../core/World';
import { isFarBank } from '../core/MapLayout';
import type { Vec2 } from '../types';
import { centroid } from '../utils/math';
import { findClusters, nearestLandmark } from './HerdSelection';
import type { CommandRequest } from './schema';

const point = (p: Vec2): [number, number] => [Math.round(p.x), Math.round(p.z)];

/** What a language model needs to know to resolve "the ones that ran off". The lamb's place stays secret. */
export const describeWorld = (world: World): CommandRequest['context'] => {
  const wolf = world.activeWolf();
  return {
    level: world.level.id,
    secondsLeft: Math.round(world.timeLeft),
    currentAction: world.dog.current?.type ?? null,
    dog: point(world.dog.pos),
    player: point(world.shepherd.pos),
    wolf: wolf ? point(wolf.pos) : null,
    lambLost: world.lamb?.lost ?? false,
    sheepHome: world.savedCount,
    sheepTotal: world.sheep.length,
    groups: findClusters(world.unsafeSheep().filter((s) => !s.lost)).map((group) => {
      const at = centroid(group);
      const colors: CommandRequest['context']['groups'][number]['colors'] = {};
      for (const s of group) colors[s.color] = (colors[s.color] ?? 0) + 1;
      return { count: group.length, at: point(at), near: nearestLandmark(at, world), farBank: isFarBank(at), colors };
    }),
  };
};
