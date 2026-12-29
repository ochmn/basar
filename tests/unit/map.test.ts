import { describe, expect, it } from 'vitest';
import { NavGrid } from '../../src/ai/Pathfinding';
import { BRIDGE, PEN, riverCenterX } from '../../src/core/Config';
import { createLayout, insidePen, isFarBank, onBridge, riverDistance } from '../../src/core/MapLayout';
import { resolveCollisions } from '../../src/systems/CollisionSystem';

const layout = createLayout([]);
const nav = new NavGrid(layout);

describe('collision', () => {
  it('keeps a body out of the pen fence from both sides', () => {
    const out = { x: -20, z: PEN.maxZ + 0.1 };
    resolveCollisions(out, 0.6, layout);
    expect(out.z).toBeGreaterThanOrEqual(PEN.maxZ + 0.59);
    const inside = { x: -20, z: PEN.maxZ - 0.1 };
    resolveCollisions(inside, 0.6, layout);
    expect(inside.z).toBeLessThanOrEqual(PEN.maxZ - 0.59);
  });

  it('lets a body through the open gate and closes it behind safe sheep', () => {
    const p = { x: PEN.gateX, z: PEN.gateZ };
    resolveCollisions(p, 0.6, layout);
    expect(p).toEqual({ x: PEN.gateX, z: PEN.gateZ });
    const safe = { x: PEN.gateX - 0.2, z: PEN.gateZ };
    resolveCollisions(safe, 0.6, layout, true);
    expect(safe.x).toBeLessThanOrEqual(PEN.gateX - 0.59);
  });

  it('keeps everyone dry except on the bridge', () => {
    const wet = { x: riverCenterX(10) - 0.5, z: 10 };
    resolveCollisions(wet, 0.6, layout);
    expect(riverDistance(wet)).toBeGreaterThan(0.5);
    const crossing = { x: riverCenterX(BRIDGE.z), z: BRIDGE.z };
    resolveCollisions(crossing, 0.6, layout);
    expect(onBridge(crossing)).toBe(true);
  });
});

describe('pathfinding', () => {
  it('crosses the river only over the bridge', () => {
    const path = nav.findPath({ x: 20, z: 8 }, { x: -4, z: 8 });
    expect(path).not.toBeNull();
    let from = { x: 20, z: 8 };
    for (const p of path!) {
      for (let t = 0; t <= 1; t += 0.05) {
        const q = { x: from.x + (p.x - from.x) * t, z: from.z + (p.z - from.z) * t };
        expect(riverDistance(q) > 0 || onBridge(q)).toBe(true);
      }
      from = p;
    }
  });

  it('enters the pen through the gate', () => {
    const path = nav.findPath({ x: -20, z: 17 }, { x: -20, z: 9 })!;
    let from = { x: -20, z: 17 };
    let entry: number | null = null;
    for (const p of path) {
      for (let t = 0; t <= 1 && entry === null; t += 0.02) {
        const q = { x: from.x + (p.x - from.x) * t, z: from.z + (p.z - from.z) * t };
        if (insidePen(q)) entry = q.z;
      }
      from = p;
    }
    expect(Math.abs(entry! - PEN.gateZ)).toBeLessThan(PEN.gateHalf);
  });

  it('knows a shrinking way home from every bank', () => {
    for (const start of [{ x: 20, z: -9 }, { x: 0, z: 8 }, { x: -9, z: -13 }]) {
      const d = nav.homeDirection(start);
      const next = { x: start.x + d.x * 1.5, z: start.z + d.z * 1.5 };
      expect(nav.homeDistance(next)).toBeLessThan(nav.homeDistance(start));
    }
    expect(isFarBank({ x: 20, z: -9 })).toBe(true);
  });
});
