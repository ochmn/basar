import { describe, expect, it } from 'vitest';
import type { Action } from '../../src/ai/schema';
import { PEN, SCORE, STEP } from '../../src/core/Config';
import { World } from '../../src/core/World';
import { LEVEL_IDS, LEVELS } from '../../src/levels';
import { ScoreSystem, starsFor } from '../../src/systems/ScoreSystem';
import { isFairSpawn } from '../../src/systems/SpawnSystem';
import type { DogState } from '../../src/types';

const run = (w: World, seconds: number): void => {
  for (let i = 0; i < seconds / STEP; i++) w.step(STEP);
};
const herdHome = (w: World): void =>
  w.sheep.forEach((s, i) => {
    s.lost = false;
    s.pos = { x: PEN.minX + 2 + (i % 6) * 1.5, z: PEN.minZ + 1.5 + Math.floor(i / 6) * 1.5 };
    s.prev = { ...s.pos };
  });

describe('dog states', () => {
  const cases: [Action, DogState][] = [
    [{ type: 'GATHER' }, 'GATHER'], [{ type: 'DRIVE_TO_PEN' }, 'DRIVE_TO_PEN'], [{ type: 'PROTECT' }, 'PROTECT'], [{ type: 'FOLLOW' }, 'FOLLOW_PLAYER'],
    [{ type: 'MOVE_TO', region: 'HILL' }, 'MOVE_TO'], [{ type: 'RETURN' }, 'RETURN'], [{ type: 'SIT' }, 'SIT'], [{ type: 'STOP' }, 'STOP'], [{ type: 'CALL' }, 'LISTENING'], [{ type: 'PRAISE' }, 'CELEBRATE'],
  ];
  it.each(cases)('%o leads to %s', (action, state) => {
    const w = new World(LEVELS[1], 1);
    w.issue([action]);
    expect(w.dog.state).toBe(state);
  });
  it('does not get stuck listening when an order starts with his name', () => {
    const w = new World(LEVELS[1], 1);
    w.issue([{ type: 'CALL' }, { type: 'GATHER' }, { type: 'DRIVE_TO_PEN' }]);
    expect(w.dog.state).toBe('GATHER');
    run(w, 40);
    expect(w.savedCount).toBeGreaterThan(0);
  });

  it('STOP clears the whole plan at once', () => {
    const w = new World(LEVELS[1], 1);
    w.issue([{ type: 'GATHER' }, { type: 'DRIVE_TO_PEN' }]);
    run(w, 1);
    w.issue([{ type: 'STOP' }]);
    expect(w.dog.state).toBe('STOP');
    run(w, 3);
    expect(w.dog.speed).toBeLessThan(0.1);
    expect(w.dog.queue).toHaveLength(0);
  });

  it('praise does not interrupt work', () => {
    const w = new World(LEVELS[1], 1);
    w.issue([{ type: 'GATHER' }]);
    w.issue([{ type: 'PRAISE' }]);
    expect(w.dog.state).toBe('GATHER');
    expect(w.dog.boost).toBeGreaterThan(0);
  });

  it('refuses goals that make no sense here', () => {
    const w = new World(LEVELS[1], 1);
    const reasons: string[] = [];
    w.events.on('actionRejected', (e) => reasons.push(e.reason));
    w.issue([{ type: 'CHASE_WOLF' }]);
    w.issue([{ type: 'FIND_LAMB' }]);
    expect(reasons).toEqual(['NO_WOLF', 'NO_LAMB']);
  });

  it('never leaves the player without a working order when Basar is on the other bank', () => {
    for (const region of [undefined, 'FAR_BANK'] as const) {
      const w = new World(LEVELS[1], 1);
      w.dog.pos = { x: 20, z: 0 };
      w.issue([{ type: 'DRIVE_TO_PEN', region }]);
      expect(w.dog.state).toBe('DRIVE_TO_PEN');
    }
  });

  it('asks for the far bank by name when only sheep over there are left', () => {
    const w = new World(LEVELS[4], 1);
    const reasons: string[] = [];
    w.events.on('actionRejected', (e) => reasons.push(e.reason));
    for (const s of w.sheep) s.pos = { x: 21, z: s.pos.z };
    w.issue([{ type: 'GATHER' }]);
    w.issue([{ type: 'GATHER', region: 'FAR_BANK' }]);
    expect(reasons).toEqual(['NO_SHEEP_THIS_SIDE']);
    expect(w.dog.state).toBe('GATHER');
  });

  it('holds at most one group', () => {
    const w = new World(LEVELS[5], 2);
    w.issue([{ type: 'GATHER' }]);
    expect(w.dog.targets.length).toBeGreaterThan(0);
    expect(w.dog.targets.length).toBeLessThanOrEqual(12);
  });
});

describe('timer, scoring and outcome', () => {
  it('counts down, warns at 30, 12 and 5 seconds, then loses', () => {
    const w = new World(LEVELS[1], 1);
    const warnings: number[] = [];
    let missing = 0;
    w.events.on('timeWarning', (e) => warnings.push(e.seconds));
    w.events.on('levelLost', (e) => (missing = e.missing));
    run(w, LEVELS[1].seconds + 0.5);
    expect(warnings).toEqual([30, 12, 5]);
    expect(w.outcome).toBe('LOST');
    expect(missing).toBe(10 - w.savedCount);
    expect(w.timeLeft).toBe(0);
  });

  it('holds the clock during the tutorial', () => {
    const w = new World(LEVELS[1], 1);
    w.clockHeld = true;
    run(w, 5);
    expect(w.timeLeft).toBe(120);
    w.issue([{ type: 'GATHER' }]);
    run(w, 1);
    expect(w.timeLeft).toBeLessThan(120);
  });

  it('wins when every sheep is in the pen and pays each award once', () => {
    const w = new World(LEVELS[2], 1);
    herdHome(w);
    run(w, 1);
    expect(w.outcome).toBe('WON');
    const expected = 15 * SCORE.sheep + SCORE.lamb + SCORE.all + 149 * SCORE.second;
    expect(w.score.total).toBe(expected);
    run(w, 2);
    expect(w.score.total).toBe(expected);
  });

  it('pays for each wolf once', () => {
    const s = new ScoreSystem();
    s.wolfChased(0);
    s.wolfChased(0);
    s.wolfChased(1);
    expect(s.total).toBe(2 * SCORE.wolf);
  });

  it('gives stars for time left', () => {
    expect(starsFor(false, 100, 120)).toBe(0);
    expect(starsFor(true, 24, 120)).toBe(1);
    expect(starsFor(true, 25, 120)).toBe(2);
    expect(starsFor(true, 48, 120)).toBe(2);
    expect(starsFor(true, 49, 120)).toBe(3);
  });

  it('weather follows the clock from calm to storm', () => {
    const w = new World(LEVELS[5], 1);
    const start = w.weather.storm;
    run(w, 200);
    expect(start).toBeLessThan(0.6);
    expect(w.weather.kind).toBe('SNOWSTORM');
  });
});

describe('spawning', () => {
  it('is identical for the same seed and different for others', () => {
    const at = (seed: number): string => JSON.stringify(new World(LEVELS[3], seed).sheep.map((s) => s.pos));
    expect(at(5)).toBe(at(5));
    expect(at(5)).not.toBe(at(6));
  });

  it('gives the promised head count on fair ground', () => {
    for (const id of LEVEL_IDS) {
      for (let seed = 0; seed < 10; seed++) {
        const w = new World(LEVELS[id], seed);
        expect(w.sheep).toHaveLength(LEVELS[id].sheep);
        for (const s of w.sheep) expect(isFairSpawn(s.pos, w.nav), `L${id} seed ${seed} sheep ${s.id}`).toBe(true);
      }
    }
  });
});
