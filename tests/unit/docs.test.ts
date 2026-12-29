import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parseLocally } from '../../src/ai/LocalCommandParser';

const EXPECTED: Record<string, string[]> = {
  Call: ['CALL'], Gather: ['GATHER'], Home: ['DRIVE_TO_PEN'], Both: ['GATHER', 'DRIVE_TO_PEN'], Lamb: ['FIND_LAMB'], Protect: ['PROTECT'], Wolf: ['CHASE_WOLF'],
  'Follow / come': ['FOLLOW', 'RETURN'], Go: ['MOVE_TO'], 'Stop / sit': ['STOP', 'SIT'], Praise: ['PRAISE'],
};

it('every example in docs/AI_COMMANDS.md really works offline', () => {
  const rows = readFileSync('docs/AI_COMMANDS.md', 'utf8').split('\n').filter((l) => l.startsWith('| ') && !l.startsWith('| Goal'));
  expect(rows).toHaveLength(Object.keys(EXPECTED).length);
  for (const row of rows) {
    const [goal, ...cells] = row.split('|').map((c) => c.trim()).filter(Boolean);
    for (const cell of cells) {
      const got = goal === 'Both' || !cell.includes(' / ') ? [cell] : cell.split(' / ');
      expect(got.flatMap((s) => parseLocally(s).actions.map((a) => a.type)), cell).toEqual(EXPECTED[goal!]);
    }
  }
});
