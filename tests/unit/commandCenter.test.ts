import { describe, expect, it, vi } from 'vitest';
import { CommandCenter } from '../../src/ai/CommandCenter';
import { commandRequestSchema, commandSchema, type CommandReply } from '../../src/ai/schema';
import { describeWorld } from '../../src/ai/WorldContext';
import { World } from '../../src/core/World';
import { LEVELS } from '../../src/levels';

const world = new World(LEVELS[5], 4);
const reply: CommandReply = { understood: true, language: 'en', actions: [{ type: 'DRIVE_TO_PEN', region: 'HILL' }], feedback: 'Basar runs to the hill.' };
const online = (interpret: (r: unknown, s: AbortSignal) => Promise<{ provider: string; reply: CommandReply }>) => ({
  status: { ai: 'Claude', voice: { en: false, mn: false }, transcribe: false }, interpret: vi.fn(interpret),
});
const loose = 'could you maybe round up the fluffy ones that scattered near the big rocks';

describe('command routing', () => {
  it('understands clear commands locally without a request', async () => {
    const s = online(async () => ({ provider: 'Claude', reply }));
    const o = await new CommandCenter(s).interpret('Хонио хураагаад хашаанд оруул', world);
    expect(o).toMatchObject({ source: 'local', understood: true });
    expect(o!.actions.map((a) => a.type)).toEqual(['GATHER', 'DRIVE_TO_PEN']);
    expect(s.interpret).not.toHaveBeenCalled();
  });

  it('asks the model exactly once for loose sentences and says who answered', async () => {
    const s = online(async () => ({ provider: 'Claude', reply }));
    const o = await new CommandCenter(s).interpret(loose, world);
    expect(o).toMatchObject({ source: 'ai', provider: 'Claude', actions: reply.actions });
    expect(s.interpret).toHaveBeenCalledTimes(1);
  });

  it('falls back to its own reading when the provider fails, and does not call it AI', async () => {
    const s = online(async () => { throw new Error('502'); });
    const o = await new CommandCenter(s).interpret(loose, world);
    expect(o).toMatchObject({ source: 'local', provider: null });
  });

  it('never calls the network when no provider is configured', async () => {
    const s = { ...online(async () => ({ provider: 'x', reply })), status: { ai: null, voice: { en: false, mn: false }, transcribe: false } };
    await new CommandCenter(s).interpret(loose, world);
    expect(s.interpret).not.toHaveBeenCalled();
  });

  it('a newer command cancels the one still in flight', async () => {
    const s = online((_r, signal) => new Promise((_ok, no) => signal.addEventListener('abort', () => no(new Error('aborted')))));
    const c = new CommandCenter(s);
    const first = c.interpret(loose, world);
    const second = await c.interpret('Stop!', world);
    expect(await first).toBeNull();
    expect(second!.actions[0]!.type).toBe('STOP');
  });
});

describe('model contract', () => {
  it('sends a valid context that does not reveal where the lamb hides', () => {
    const context = describeWorld(world);
    expect(commandRequestSchema.safeParse({ text: 'hi', context }).success).toBe(true);
    expect(context.lambLost).toBe(true);
    expect(context.groups.reduce((n, g) => n + g.count, 0)).toBe(world.sheep.length - 1);
  });

  it.each([
    ['unknown action', { ...reply, actions: [{ type: 'WIN_LEVEL' }] }],
    ['extra field', { ...reply, score: 9999 }],
    ['extra action field', { ...reply, actions: [{ type: 'GATHER', teleport: true }] }],
    ['unknown region', { ...reply, actions: [{ type: 'GATHER', region: 'MOON' }] }],
    ['too many actions', { ...reply, actions: Array(4).fill({ type: 'GATHER' }) }],
    ['long feedback', { ...reply, feedback: 'x'.repeat(200) }],
  ])('rejects a reply with %s', (_n, bad) => {
    expect(commandSchema.safeParse(bad).success).toBe(false);
  });
});
