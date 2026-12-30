import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { herd, open, speed, type } from './helpers';

const id = (name: string): string => `[data-testid="${name}"]`;

test('1. main menu loads quickly, over a rendered scene, without console errors', async ({ page }) => {
  const errors = await open(page, { query: '' });
  await expect(page.getByRole('heading', { name: 'BASAR' })).toBeVisible();
  await expect(page.locator(id('play'))).toBeVisible();
  expect(Number(await page.evaluate(() => document.body.dataset.loadMs))).toBeLessThan(5000);
  await page.waitForTimeout(1000);
  expect(errors).toEqual([]);
  await expect(page).toHaveTitle('BASAR — The Loyal Guardian');
  await expect(page.locator('.logo')).toContainText('BASARThe Loyal Guardian');
  await page.click(id('lang-mn'));
  await expect(page).toHaveTitle('БАСАР — Үнэнч хамгаалагч');
  await page.click(id('heritage'));
  await expect(page.getByRole('heading', { name: 'Хөөмий ба морин хуур' })).toBeVisible();
  await expect(page.locator('.customs')).toContainText('хойморт');
  await page.keyboard.press('Escape');
  await expect(page.locator(id('heritage'))).toBeVisible();
});

test('2. language switches live, keeps level, score and command field, and survives a reload', async ({ page }) => {
  await open(page, { save: {} });
  await page.click(id('lang-mn'));
  // The morin khuur score is computed in a worker after the first click.
  await expect.poll(() => page.evaluate(() => window.basar.music.current), { timeout: 15_000 }).toBe('steppe');
  await expect(page.locator(id('continue')).or(page.locator(id('play'))).first()).toHaveText('Тоглох');
  await page.click(id('play'));
  await type(page, 'Хонио хураа');
  await expect(page.locator(id('feedback'))).toContainText('Басар');
  const before = await page.evaluate(() => ({ seed: window.basar.world.seed, time: window.basar.world.timeLeft }));
  await page.locator('#hud button[data-testid=pause]').click();
  await page.click(id('settings'));
  await page.click(id('lang-en'));
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await page.click(id('back'));
  await page.click(id('resume'));
  await expect(page.locator('#command')).toHaveAttribute('placeholder', 'Tell Basar what to do…');
  const after = await page.evaluate(() => ({ seed: window.basar.world.seed, time: window.basar.world.timeLeft, dog: window.basar.world.dog.state }));
  expect(after.seed).toBe(before.seed);
  expect(before.time - after.time).toBeLessThan(6);
  expect(after.dog).toBe('GATHER');
  await page.click(id('pause'));
  await page.click(id('settings'));
  await page.click(id('lang-mn'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'БАСАР' })).toBeVisible();
});

test('3. a new game plays the opening, which can be skipped, and is not repeated', async ({ page }) => {
  await open(page);
  await page.click(id('play'));
  await expect(page.locator(id('caption'))).toContainText('Mongolian steppe');
  await page.click(id('skip'));
  await expect(page.locator(id('time'))).toBeVisible();
  await page.reload();
  await page.waitForFunction(() => window.basar);
  await page.click(id('play'));
  await expect.poll(() => page.evaluate(() => window.basar.phase)).toBe('playing');
});

test('3b. the opening ends by itself within 10–17 seconds', async ({ page }) => {
  await open(page);
  await page.click(id('play'));
  const start = Date.now();
  await expect.poll(() => page.evaluate(() => window.basar.phase), { timeout: 20_000 }).toBe('playing');
  expect(Date.now() - start).toBeGreaterThan(10_000);
  expect(Date.now() - start).toBeLessThan(18_500);
});

test('4–6. the tutorial teaches call, gather and home, and the first sheep walks in', async ({ page }) => {
  await open(page, { save: { tutorialDone: false } });
  await page.click(id('play'));
  await expect(page.locator(id('lesson'))).toContainText('Call Basar', { timeout: 8000 });
  await expect(page.locator(id('time'))).toHaveText('2:00');
  await page.keyboard.press('KeyE');
  await expect(page.locator(id('dog-state'))).toHaveText('Listening to you');
  await expect(page.locator(id('lesson'))).toContainText('tell him what to do');
  await type(page, 'Gather the sheep');
  await expect(page.locator(id('source'))).toHaveText('Offline');
  await expect(page.locator(id('lesson'))).toContainText('Watch him');
  await speed(page, 4);
  await expect(page.locator(id('lesson'))).toContainText('Send them home', { timeout: 30_000 });
  await page.keyboard.press('Digit2');
  await expect(page.locator(id('saved'))).not.toHaveText('0', { timeout: 30_000 });
  await expect(page.locator(id('lesson'))).toContainText('first one is home');
  expect(await page.evaluate(() => window.basar.world.score.total)).toBeGreaterThanOrEqual(100);
});

test('7–10. win level 1, see the result, go to level 2, restart it', async ({ page }) => {
  const errors = await open(page, { save: {} });
  await page.click(id('play'));
  await herd(page);
  await expect(page.locator(id('result-title'))).toHaveText('Victory', { timeout: 15_000 });
  const stars = Number(await page.locator(id('stars')).getAttribute('data-stars'));
  expect(stars).toBeGreaterThanOrEqual(1);
  const score = await page.evaluate(() => window.basar.world.score.total);
  await expect(page.locator(id('final-score'))).toHaveText(String(score));
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('basar.save.v1')!))).toMatchObject({ unlocked: 2, best: { 1: { score, stars } } });
  await page.click(id('next'));
  await expect.poll(() => page.evaluate(() => [window.basar.phase, window.basar.world.level.id])).toEqual(['playing', 2]);
  await page.keyboard.press('Digit1');
  await page.waitForTimeout(800);
  await page.keyboard.press('Escape');
  await page.click(id('restart'));
  await expect.poll(() => page.evaluate(() => [window.basar.world.level.id, window.basar.world.score.total, window.basar.world.timeLeft > 149])).toEqual([2, 0, true]);
  expect(errors).toEqual([]);
});

test('8b. running out of time shows the defeat screen and offers another try', async ({ page }) => {
  await open(page, { save: {} });
  await page.click(id('play'));
  await speed(page, 25);
  await expect(page.locator(id('result-title'))).toHaveText('The storm has come', { timeout: 20_000 });
  await speed(page, 1);
  await page.click(id('retry'));
  await expect(page.locator(id('time'))).toHaveText(/^(2:00|1:5\d)$/);
});

test('11. pause stops the clock, Esc and resume continue', async ({ page }) => {
  await open(page, { save: {} });
  await page.click(id('play'));
  await page.keyboard.press('Digit4');
  await page.waitForTimeout(500);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await expect(page.locator(id('fact'))).toContainText('morin khuur');
  const t = await page.evaluate(() => window.basar.world.timeLeft);
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => window.basar.world.timeLeft)).toBe(t);
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.basar.world.timeLeft)).toBeLessThan(t);
});

test('12. AI answers loose sentences; when it fails the game stays playable and says Offline', async ({ page }) => {
  await open(page, { save: {}, ai: 'Claude' });
  let calls = 0;
  await page.route('**/api/command', (r) => {
    calls++;
    return calls === 1
      ? r.fulfill({ json: { provider: 'Claude', reply: { understood: true, language: 'en', actions: [{ type: 'MOVE_TO', region: 'HILL' }], feedback: 'Basar trots up the hill for a better view.' } } })
      : r.fulfill({ status: 502, json: { error: 'provider' } });
  });
  await page.click(id('play'));
  await type(page, 'would you kindly find yourself a nice lookout up high');
  await expect(page.locator(id('feedback'))).toHaveText('Basar trots up the hill for a better view.');
  await expect(page.locator(id('source'))).toHaveText('AI · Claude');
  expect(await page.evaluate(() => window.basar.world.dog.state)).toBe('MOVE_TO');
  await type(page, 'would you please gather those wandering fluffy fellows somewhere');
  await expect(page.locator(id('source'))).toHaveText('Offline');
  expect(calls).toBe(2);
  await type(page, 'Зогс');
  await expect(page.locator(id('dog-state'))).toHaveText('Holding still');
  expect(calls).toBe(2);
});

test('12b. in Mongolian the game uses its own sentence, whatever the model wrote', async ({ page }) => {
  await open(page, { save: { lang: 'mn' }, ai: 'Claude' });
  await page.route('**/api/command', (r) => r.fulfill({ json: { provider: 'Claude', reply: { understood: true, language: 'mn', actions: [{ type: 'DRIVE_TO_PEN' }], feedback: 'Basar хонminыг хөтлөв.' } } }));
  await page.click(id('play'));
  await type(page, 'нөгөө хэдийг маань хоргүй газар нь хүргээд өгөөч');
  await expect(page.locator(id('feedback'))).toHaveText('Басар хонио хашаа руу тууж байна.');
  await expect(page.locator(id('source'))).toHaveText('AI · Claude');
});

test('13. a refused microphone explains itself and typing still works', async ({ page }) => {
  await open(page, { save: {} });
  await page.route('**/api/status', (r) => r.fulfill({ json: { ai: null, voice: { en: false, mn: false }, transcribe: true } }));
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
  });
  await page.reload();
  await page.waitForFunction(() => window.basar);
  await page.click(id('play'));
  await page.click(id('mic'));
  await expect(page.locator(id('feedback'))).toHaveText('The microphone is off. You can type to Basar instead.');
  await type(page, 'mal xuraa');
  await expect(page.locator(id('dog-state'))).toContainText('Gathering');
});

for (const level of [2, 3, 4, 5]) {
  test(`14. level ${level} can be finished with typed commands`, async ({ page }) => {
    const errors = await open(page, { save: { unlocked: 5, best: { 1: { score: 1, stars: 1 } } }, query: `debug&seed=${level}` });
    await page.click(id('play'));
    await page.click(id(`level-${level}`));
    await herd(page);
    if (level === 5) {
      await expect(page.locator(id('caption'))).toHaveText('Some have four paws.', { timeout: 20_000 });
      await page.click(id('skip'));
    }
    await expect(page.locator(id('result-title'))).toHaveText('Victory', { timeout: 15_000 });
    expect(errors).toEqual([]);
  });
}

test.describe('15. phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('fits the screen, walks on tap and takes button commands', async ({ page }) => {
    await open(page, { save: {} });
    await page.tap(id('play'));
    await expect(page.locator(id('quick-gather'))).toBeVisible();
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll('#hud button, #hud input, .count, .clock strong')].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && (r.left < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1);
      }).map((e) => e.className || e.id));
    expect(outside).toEqual([]);
    const small = await page.evaluate(() => [...document.querySelectorAll('.quick button, .round')].filter((e) => e.getBoundingClientRect().height < 44).length);
    expect(small).toBe(0);
    const from = await page.evaluate(() => window.basar.world.shepherd.pos.x);
    await page.touchscreen.tap(290, 480);
    await expect.poll(() => page.evaluate(() => window.basar.world.shepherd.pos.x)).toBeGreaterThan(from + 1);
    await page.tap(id('quick-gather'));
    await expect(page.locator(id('dog-state'))).toContainText('Gathering');
  });
});

test('controls: WASD walks, keys are ignored while typing, whistle and zoom respond', async ({ page }) => {
  await open(page, { save: {} });
  await page.click(id('play'));
  const at = (): Promise<{ x: number; z: number }> => page.evaluate(() => ({ ...window.basar.world.shepherd.pos }));
  const a = await at();
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyD');
  const b = await at();
  expect(b.x).toBeGreaterThan(a.x + 1);
  await page.keyboard.press('Enter');
  await page.keyboard.type('wasd 12345 e v');
  await page.waitForTimeout(300);
  const c = await at();
  expect(Math.hypot(c.x - b.x, c.z - b.z)).toBeLessThan(0.7);
  expect(await page.evaluate(() => window.basar.world.dog.state)).toBe('SIT');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.basar.phase)).toBe('playing');
  await page.keyboard.press('Space');
  await expect.poll(() => page.evaluate(() => window.basar.world.whistleTime)).toBeGreaterThan(0);
  await page.mouse.move(640, 300);
  await page.mouse.wheel(0, -600);
  await expect.poll(() => page.evaluate(() => window.basar.stage.rig.distance)).toBeLessThan(35);
});

test('runs under the production security headers', async ({ page }) => {
  const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as { headers: { headers: { key: string; value: string }[] }[] };
  const csp = config.headers[0]!.headers.find((h) => h.key === 'Content-Security-Policy')!.value;
  await page.route((url) => url.pathname === '/', async (route) => {
    const res = await route.fetch();
    await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': csp } });
  });
  const errors = await open(page, { save: {} });
  await page.click(id('play'));
  await type(page, 'Gather the sheep');
  await expect(page.locator(id('dog-state'))).toContainText('Gathering');
  // His bark is allowed to load, and he uses it.
  await page.waitForFunction(() => (window as unknown as { basar: { sfx: { barks: unknown } } }).basar.sfx.barks);
  await page.waitForFunction(() => (window as unknown as { basar: { stage: { dog: { barking: boolean } } } }).basar.stage.dog.barking);
  expect(errors).toEqual([]);
});
