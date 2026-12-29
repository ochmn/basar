import { describe, expect, it } from 'vitest';
import { SaveSystem, type KeyValueStore } from '../../src/systems/SaveSystem';

const memory = (initial?: string): KeyValueStore & { value: string | null } => ({
  value: initial ?? null,
  getItem() { return this.value; },
  setItem(_k, v) { this.value = v; },
});

describe('LocalStorage save', () => {
  it('starts in English with level 1 open', () => {
    const { data } = new SaveSystem(memory());
    expect([data.lang, data.unlocked, data.introSeen]).toEqual(['en', 1, false]);
  });

  it('round-trips language, settings, best scores and unlocks', () => {
    const store = memory();
    const a = new SaveSystem(store);
    a.setLanguage('mn');
    a.updateSettings({ music: 0.2, quality: 'low' });
    expect(a.record(1, 1500, 2)).toBe(true);
    const b = new SaveSystem(store);
    expect(b.data).toEqual(a.data);
    expect(b.data.unlocked).toBe(2);
  });

  it('keeps the best score and stars separately and does not unlock after a loss', () => {
    const s = new SaveSystem(memory());
    s.record(1, 1500, 1);
    expect(s.record(1, 1200, 3)).toBe(false);
    expect(s.best(1)).toEqual({ score: 1500, stars: 3 });
    s.record(2, 0, 0);
    expect(s.data.unlocked).toBe(2);
  });

  it.each(['not json', '{"version":2}', '{"version":1,"unlocked":99}'])('survives damaged data: %s', (raw) => {
    expect(new SaveSystem(memory(raw)).data.unlocked).toBe(1);
  });

  it('keeps working when the browser refuses storage', () => {
    const s = new SaveSystem({ getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } });
    s.record(1, 100, 1);
    expect(s.available).toBe(false);
    expect(s.best(1)?.score).toBe(100);
  });

  it('reset clears progress and keeps preferences', () => {
    const s = new SaveSystem(memory());
    s.setLanguage('mn');
    s.record(1, 100, 1);
    s.resetProgress();
    expect([s.data.lang, s.data.unlocked, s.best(1)]).toEqual(['mn', 1, null]);
  });
});
