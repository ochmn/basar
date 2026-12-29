import { BRIDGE, MAP, riverCenterX, RIVER } from '../core/Config';
import { GATE, type MapLayout, type Segment } from '../core/MapLayout';
import type { Vec2 } from '../types';
import { clamp } from '../utils/math';

const pushFromSegment = (p: Vec2, r: number, s: Segment): void => {
  const dx = s.b.x - s.a.x;
  const dz = s.b.z - s.a.z;
  const t = clamp(((p.x - s.a.x) * dx + (p.z - s.a.z) * dz) / (dx * dx + dz * dz), 0, 1);
  const ox = p.x - (s.a.x + dx * t);
  const oz = p.z - (s.a.z + dz * t);
  const d = Math.hypot(ox, oz);
  if (d >= r) return;
  if (d < 1e-6) {
    // Exactly on the fence line: leave along its normal.
    const l = Math.hypot(dx, dz);
    p.x += (-dz / l) * r;
    p.z += (dx / l) * r;
    return;
  }
  p.x += (ox / d) * (r - d);
  p.z += (oz / d) * (r - d);
};

const pushFromRiver = (p: Vec2, r: number): void => {
  const c = riverCenterX(p.z);
  const reach = RIVER.halfWidth + r;
  if (Math.abs(p.x - c) >= reach) return;
  if (Math.abs(p.z - BRIDGE.z) < BRIDGE.halfWidth) {
    const over = Math.abs(p.z - BRIDGE.z) - (BRIDGE.halfWidth - r);
    if (over <= 0) return;
    // Railings keep everyone dry. Walking into the end post pushes back to the bank, not sideways.
    if (over < reach - Math.abs(p.x - c)) {
      p.z -= Math.sign(p.z - BRIDGE.z) * over;
      return;
    }
  }
  p.x = p.x < c ? c - reach : c + reach;
};

/**
 * Keeps a body out of every solid. `gateClosed` makes the gate solid too: it is a one-way gate, so it is
 * closed only for sheep that are already home.
 */
export const resolveCollisions = (p: Vec2, r: number, layout: MapLayout, gateClosed = false): void => {
  for (let pass = 0; pass < 2; pass++) {
    for (const c of layout.circles) {
      const ox = p.x - c.x;
      const oz = p.z - c.z;
      const min = c.r + r;
      const d2 = ox * ox + oz * oz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-6;
      p.x = c.x + (ox / d) * min;
      p.z = c.z + (oz / d) * min;
    }
    for (const s of layout.segments) pushFromSegment(p, r, s);
    if (gateClosed) pushFromSegment(p, r, GATE);
    pushFromRiver(p, r);
  }
  p.x = clamp(p.x, -MAP.halfX + r, MAP.halfX - r);
  p.z = clamp(p.z, -MAP.halfZ + r, MAP.halfZ - r);
};
