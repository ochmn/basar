import { describe, expect, it } from 'vitest';
import { SHEEP } from '../../src/core/Config';
import { alignment, avoidThreat, cohesion, separation } from '../../src/systems/FlockingSystem';

const body = (x: number, z: number, vx = 0, vz = 0) => ({ pos: { x, z }, vel: { x: vx, z: vz } });

describe('flocking rules', () => {
  it('separation pushes apart, harder when closer, and ignores distant sheep', () => {
    const me = body(0, 0);
    const near = separation(me, [me, body(0.4, 0)], 1.5);
    const further = separation(me, [me, body(1.2, 0)], 1.5);
    expect(near.x).toBeLessThan(further.x);
    expect(further.x).toBeLessThan(0);
    expect(separation(me, [me, body(3, 0)], 1.5)).toEqual({ x: 0, z: 0 });
  });

  it('separation still resolves two sheep on the same spot', () => {
    const f = separation(body(1, 1), [body(1, 1)], 1.5);
    expect(Number.isFinite(f.x) && Math.hypot(f.x, f.z) > 0).toBe(true);
  });

  it('alignment follows the mean heading of neighbours and never exceeds one', () => {
    const me = body(0, 0);
    const f = alignment(me, [me, body(1, 0, 0, SHEEP.driveSpeed), body(-1, 0, 0, SHEEP.driveSpeed * 4)], 4);
    expect(f.x).toBeCloseTo(0);
    expect(f.z).toBeCloseTo(1);
    expect(alignment(me, [me], 4)).toEqual({ x: 0, z: 0 });
  });

  it('cohesion pulls towards the centre of the neighbours', () => {
    const me = body(0, 0);
    const f = cohesion(me, [me, body(2, 0), body(2, 2)], 4);
    expect(f.x).toBeGreaterThan(0);
    expect(f.z).toBeGreaterThan(0);
    expect(cohesion(me, [me, body(20, 0)], 4)).toEqual({ x: 0, z: 0 });
  });

  it('sheep flee dog and wolf inside the radius only', () => {
    const f = avoidThreat({ x: 1, z: 0 }, { x: 0, z: 0 }, SHEEP.wolfRadius);
    expect(f.x).toBeGreaterThan(0.8);
    expect(avoidThreat({ x: 20, z: 0 }, { x: 0, z: 0 }, SHEEP.wolfRadius)).toEqual({ x: 0, z: 0 });
  });
});
