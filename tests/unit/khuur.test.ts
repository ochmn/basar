import { describe, expect, it } from 'vitest';
import { bow, DRONE, khoomii, MUSIC_RATE, ride, steppe, triumph, type Note } from '../../src/audio/khuur';

/** Pitch of a stretch of sound by autocorrelation, in hertz. */
const pitchOf = (d: Float32Array, from: number, near: number): number => {
  const start = Math.floor(from * MUSIC_RATE);
  const n = 2000;
  const match = (lag: number): number => {
    let s = 0;
    for (let i = 0; i < n; i++) s += d[start + i]! * d[start + i + lag]!;
    return s;
  };
  let best = 0;
  let at = 0;
  for (let lag = Math.floor(MUSIC_RATE / near / 1.12); lag <= (MUSIC_RATE / near) * 1.12; lag++) if (match(lag) > best) best = match((at = lag));
  const [a, b, c] = [match(at - 1), match(at), match(at + 1)];
  return MUSIC_RATE / (at + (a - c) / (2 * (a - 2 * b + c)));
};
const cents = (got: number, want: number): number => Math.abs(1200 * Math.log2(got / want));

describe('the bowed string', () => {
  it.each([[0, 116.54], [3, 174.61], [5, 233.08], [8, 349.23], [10, 466.16], [13, 698.46]])('plays degree %i in tune', (degree, hz) => {
    const out = new Float32Array(MUSIC_RATE);
    bow(out, [{ at: 0, dur: 0.9, degree, force: 0.62 }], 1);
    expect(cents(pitchOf(out, 0.2, hz), hz)).toBeLessThan(8);
  });

  it('speaks clearly on the short strokes of the gallop', () => {
    const notes: Note[] = [5, 8, 10, 7, 12, 5].map((degree, i) => ({ at: i * 0.127, dur: 0.127, degree, force: 0.8, short: true }));
    const out = new Float32Array(MUSIC_RATE);
    bow(out, notes, 1);
    [233.08, 349.23, 466.16, 311.13, 622.25, 233.08].forEach((hz, i) => expect(cents(pitchOf(out, i * 0.127 + 0.045, hz), hz), `stroke ${i}`).toBeLessThan(35));
  });
});

describe('throat singing', () => {
  /** Strength of one overtone of the drone in half a second of sound. */
  const overtone = (d: Float32Array, from: number, h: number): number => {
    const n = MUSIC_RATE / 2;
    let x = 0;
    let y = 0;
    for (let i = 0; i < n; i++) {
      const v = d[from * MUSIC_RATE + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
      const a = (2 * Math.PI * DRONE * h * i) / MUSIC_RATE;
      x += v * Math.cos(a);
      y += v * Math.sin(a);
    }
    return Math.hypot(x, y);
  };

  it('rings one chosen overtone above a steady drone', () => {
    const out = new Float32Array(MUSIC_RATE * 5);
    khoomii(out, [{ at: 0, melody: [[8, 2.5], [12, 2.5]] }], 0.2);
    for (const [from, target] of [[1.5, 8], [3.2, 12]] as const) {
      for (const other of [6, 7, 8, 9, 10, 11, 12, 13].filter((h) => h !== target)) expect(overtone(out, from, target), `${other}`).toBeGreaterThan(5 * overtone(out, from, other));
      expect(overtone(out, from, 2)).toBeGreaterThan(overtone(out, from, 7) * 3);
    }
  });

  it('whistles only notes the fiddle also has', () => {
    const scale = [0, 3, 5, 7, 10];
    for (const h of [6, 8, 9, 10, 12]) {
      const above = 12 * Math.log2((DRONE * h) / 116.54);
      expect(Math.min(...scale.map((s) => Math.abs(((above - s + 6) % 12) - 6))), `overtone ${h}`).toBeLessThan(0.2);
    }
  });
});

it.each([['steppe', steppe, 60], ['ride', ride, 45], ['triumph', triumph, 3]] as const)('%s is clean and audible', { timeout: 20_000 }, (_, make, atLeast) => {
  const { data, loop } = make();
  let peak = 0;
  for (const v of data) peak = Math.max(peak, Math.abs(v));
  expect(peak).toBeGreaterThan(0.3);
  expect(peak).toBeLessThan(0.95);
  expect(loop).toBeGreaterThan(atLeast);
  expect(data.length / MUSIC_RATE).toBeGreaterThan(loop);
  // The tail must have died away, or every new round would start with a click.
  expect(Math.max(...data.slice(-200).map(Math.abs))).toBeLessThan(0.01);
});

it('is the same every time', () => {
  // The shortest piece uses the same seeded noise as the long ones.
  expect(triumph().data).toEqual(triumph().data);
});
