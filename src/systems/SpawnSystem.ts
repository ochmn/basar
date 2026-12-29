import { NavGrid } from '../ai/Pathfinding';
import { PEN } from '../core/Config';
import { createLayout, insidePen, type MapLayout, riverDistance, rollExtraRocks } from '../core/MapLayout';
import { Sheep } from '../entities/Sheep';
import { Wolf } from '../entities/Wolf';
import type { LevelDef } from '../levels';
import type { SheepColor, Vec2 } from '../types';
import type { Rng } from '../utils/Rng';

export interface Spawn {
  layout: MapLayout;
  nav: NavGrid;
  sheep: Sheep[];
  wolves: Wolf[];
}

const WOLF_ENTRIES: readonly Vec2[] = [
  { x: 28, z: -17 },
  { x: 28, z: 12 },
  { x: -20, z: -18.5 },
  { x: 8, z: 18 },
];
const COLORS: readonly SheepColor[] = ['WHITE', 'BLACK_HEAD', 'BROWN', 'SPOTTED'];

/** A spot is fair when it is dry, open, outside the pen and has a way home. */
export const isFairSpawn = (p: Vec2, nav: NavGrid): boolean =>
  nav.isWalkable(p) &&
  riverDistance(p) > 1 &&
  !insidePen(p, -1.5) &&
  Math.hypot(p.x - PEN.gateX, p.z - PEN.gateZ) > 6 &&
  Number.isFinite(nav.homeDistance(p));

export const spawnLevel = (level: LevelDef, rng: Rng): Spawn => {
  const centers = level.groups.map((g) => rng.pick(g.anchors));
  const lambSpot = level.lambSpots ? rng.pick(level.lambSpots) : null;
  const clear = lambSpot ? [...centers, lambSpot] : centers;

  // Boulders vary per seed. If they ever cut someone off, roll fewer.
  let layout = createLayout([]);
  let nav = new NavGrid(layout);
  for (let rocks = level.extraRocks; rocks > 0; rocks--) {
    const l = createLayout(rollExtraRocks(rng, rocks, clear));
    const n = new NavGrid(l);
    if (clear.every((c) => Number.isFinite(n.homeDistance(c)))) {
      layout = l;
      nav = n;
      break;
    }
  }

  const sheep: Sheep[] = [];
  const colors = rng.shuffle(COLORS);
  level.groups.forEach((g, gi) => {
    const c = centers[gi]!;
    const main = colors[gi % colors.length]!;
    const spread = 1.1 * Math.sqrt(g.count) + 0.9;
    for (let i = 0; i < g.count; i++) {
      let p = nav.nearest(c);
      for (let tries = 0; tries < 60; tries++) {
        const a = rng.range(0, Math.PI * 2);
        const d = spread * Math.sqrt(rng.next());
        const q = { x: c.x + Math.cos(a) * d, z: c.z + Math.sin(a) * d };
        const roomy = sheep.every((s) => Math.hypot(s.pos.x - q.x, s.pos.z - q.z) > 1.3);
        if (isFairSpawn(q, nav) && (roomy || tries > 40)) {
          p = q;
          break;
        }
      }
      // Each group leans to one colour, so "the brown sheep" means something.
      const color = rng.next() < 0.72 ? main : rng.pick(COLORS);
      const s = new Sheep(sheep.length, p, color, false, rng.range(0.92, 1.1), c);
      s.heading = s.prevHeading = rng.range(-Math.PI, Math.PI);
      sheep.push(s);
    }
  });
  if (lambSpot) {
    const lamb = new Sheep(sheep.length, nav.nearest(lambSpot), 'WHITE', true, 0.62, lambSpot);
    lamb.lost = true;
    lamb.state = 'RESTING';
    sheep.push(lamb);
  }

  const wolves = level.wolves.map(
    ([a, b], i) => new Wolf(i, nav.nearest(rng.pick(WOLF_ENTRIES)), rng.range(a, b) * level.seconds),
  );
  return { layout, nav, sheep, wolves };
};
