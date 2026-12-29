import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/levels';
import type { LevelId } from '../../src/types';
import { hesitant, oneCommand, play, type GameReport } from './bot';

const SEEDS = Number(process.env.SEEDS ?? 40);

const summary = (r: GameReport[]): string => {
  const wins = r.filter((g) => g.won);
  const left = wins.map((g) => g.timeLeft / LEVELS[g.level].seconds).sort((a, b) => a - b);
  const pct = (q: number): string => (left.length ? `${Math.round(left[Math.floor((left.length - 1) * q)]! * 100)}%` : '-');
  const lost = r.filter((g) => !g.won).map((g) => `#${g.seed}(${g.saved}/${g.total})`);
  const commands = r.reduce((a, g) => a + g.commands, 0) / r.length;
  return `L${r[0]!.level}: ${wins.length}/${r.length} won, time left min ${pct(0)} median ${pct(0.5)} max ${pct(1)}, commands ~${commands.toFixed(1)}${lost.length ? `, lost ${lost.join(' ')}` : ''}`;
};

/** Each level lives in its own test file so the suites run on separate workers. */
export const simulateLevel = (level: LevelId): void => {
  const seeds = Array.from({ length: SEEDS }, (_, i) => i + 1);
  describe(`level ${level}`, () => {
    it(`is winnable and physically sound over ${SEEDS} seeds`, () => {
      const reports = seeds.map((s) => play(level, s));
      console.log(summary(reports));
      expect(reports.flatMap((r) => r.violations.map((v) => `seed ${r.seed}: ${v}`))).toEqual([]);
      expect(reports.filter((r) => r.won).length / reports.length).toBeGreaterThanOrEqual(0.95);
    });

    it('is still winnable for someone who needs four seconds before every order', () => {
      const reports = seeds.slice(0, 40).map((s) => play(level, s, hesitant(4)));
      console.log(`slow player, ${summary(reports)}`);
      expect(reports.flatMap((r) => r.violations.map((v) => `seed ${r.seed}: ${v}`))).toEqual([]);
      expect(reports.filter((r) => r.won).length / reports.length).toBeGreaterThanOrEqual(0.9);
    });

    it('cannot be won with a single "gather all" command', () => {
      expect(seeds.slice(0, 8).some((s) => play(level, s, oneCommand).won)).toBe(false);
    });
  });
};
