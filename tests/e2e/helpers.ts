import { expect, type Page } from '@playwright/test';
import type { Game } from '../../src/game/Game';

declare global {
  interface Window {
    basar: Game;
  }
}

export interface Start {
  save?: Record<string, unknown>;
  query?: string;
  ai?: string | null;
}

/** Console errors and uncaught exceptions of a page. Missing API routes are expected in the static preview. */
export const watch = (page: Page): string[] => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text());
  });
  return errors;
};

export const open = async (page: Page, { save, query = 'debug&seed=3', ai = null }: Start = {}): Promise<string[]> => {
  const errors = watch(page);
  await page.route('**/api/status', (r) => r.fulfill({ json: { ai, voice: { en: false, mn: false }, transcribe: false } }));
  if (save) {
    await page.addInitScript((s) => {
      if (!localStorage.getItem('basar.save.v1')) localStorage.setItem('basar.save.v1', s);
    }, JSON.stringify({ version: 1, introSeen: true, tutorialDone: true, ...save }));
  }
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => document.body.classList.contains('ready'));
  if (query.includes('debug')) await page.waitForFunction(() => window.basar);
  return errors;
};

export const type = async (page: Page, text: string): Promise<void> => {
  await page.keyboard.press('Enter');
  await expect(page.locator('#command')).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press('Enter');
};

export const speed = (page: Page, scale: number): Promise<void> => page.evaluate((s) => void (window.basar.loop.timeScale = s), scale);

/** Plays the current level to its end with typed sentences, the way a person would. */
export const herd = async (page: Page, scale = 7): Promise<void> => {
  await speed(page, scale);
  for (let i = 0; i < 400; i++) {
    const say = await page.evaluate(() => {
      const { world, phase } = window.basar;
      if (phase !== 'playing') return phase === 'over' ? '' : null;
      const { dog } = world;
      const river = (z: number): number => 11 + 1.9 * Math.sin(z * 0.17);
      const far = (p: { x: number; z: number }): boolean => p.x > river(p.z);
      if (world.activeWolf() && dog.state !== 'CHASE_WOLF') return 'Чоныг хөө!';
      if (dog.busy) return '';
      const loose = world.unsafeSheep().filter((s) => !s.lost);
      if (dog.selected.length) return 'Bring them home';
      if (!loose.length) return world.lamb && !world.lamb.safe ? 'xurgaa olood ir' : '';
      if (loose.some((s) => far(s.pos) === far(dog.pos))) return 'Хонио хураагаад хашаанд оруул';
      return 'Bring the sheep across the river home';
    });
    if (say === null) break;
    if (say) await type(page, say);
    await page.waitForTimeout(150);
  }
  await speed(page, 1);
};
