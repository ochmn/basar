import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bout, SLOT, TAKES } from '../../src/audio/barks';

describe("Basar's barks", () => {
  it('come in uneven bouts, more of them when it matters', () => {
    const many = (mood: 'work' | 'wolf'): number => Array.from({ length: 200 }, () => bout(mood).length).reduce((a, b) => a + b) / 200;
    expect(many('wolf')).toBeGreaterThan(many('work') + 0.8);
    const gaps = Array.from({ length: 50 }, () => bout('loud')).map((b) => b[1]!.at - b[0]!.at);
    expect(Math.min(...gaps)).toBeGreaterThan(0.25);
    expect(new Set(gaps.map((g) => g.toFixed(3))).size).toBeGreaterThan(20);
  });

  it('are all in the file, loud, and start at once so that the jaw matches', () => {
    const file = readFileSync('public/sfx/bark.wav');
    const rate = file.readUInt32LE(24);
    const pcm = new Int16Array(file.buffer.slice(file.byteOffset + 44, file.byteOffset + file.length));
    const n = Math.round(SLOT * rate);
    expect(pcm.length).toBe(n * TAKES);
    for (let i = 0; i < TAKES; i++) {
      const loud = pcm.subarray(i * n, (i + 1) * n).findIndex((x) => Math.abs(x) > 0.3 * 32768);
      expect(loud).toBeGreaterThanOrEqual(0);
      expect(loud / rate).toBeLessThan(0.07);
      expect(Math.abs(pcm[(i + 1) * n - 1]!)).toBeLessThan(200);
    }
  });
});
