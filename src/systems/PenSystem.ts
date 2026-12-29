import { PEN } from '../core/Config';
import { insidePen } from '../core/MapLayout';
import type { World } from '../core/World';

/** Counts a sheep as home only after it walked through the gate and is fully inside. */
export class PenSystem {
  update(world: World): void {
    for (const s of world.sheep) {
      if (s.safe || !insidePen(s.pos, 0.2) || s.pos.x > PEN.gateX - PEN.safeDepth) continue;
      const wasLost = s.isLamb && world.level.lambSpots !== undefined;
      s.safe = true;
      s.bonded = false;
      s.driven = 0;
      s.state = 'SAFE';
      s.wanderTime = 9;
      s.penSpot = { x: world.rng.range(PEN.minX + 1.2, PEN.maxX - 4), z: world.rng.range(PEN.minZ + 1.2, PEN.maxZ - 1.2) };
      world.score.sheepSaved(s.id);
      world.events.emit('sheepSaved', { id: s.id, pos: { ...s.pos }, saved: world.savedCount, total: world.sheep.length });
      if (wasLost) {
        world.score.lambSaved();
        world.events.emit('lambSaved', {});
      }
    }
  }
}
