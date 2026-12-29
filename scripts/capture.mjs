// Takes the README screenshots and the 16:9 cover from the running dev server.
//   npm run dev   (in another terminal)   then   node scripts/capture.mjs
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

mkdirSync('docs/images', { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const open = async (width = 1600, height = 900, extra = {}) => {
  const page = await browser.newPage({ viewport: { width, height }, ...extra });
  await page.goto('http://localhost:5173/?debug&seed=3');
  await page.waitForFunction(() => window.basar, null, { timeout: 60_000 });
  await page.addStyleTag({ content: '#debug{display:none}' });
  await page.evaluate(() => {
    basar.save.data.introSeen = basar.save.data.tutorialDone = true;
    basar.changeSettings({ quality: 'high' });
  });
  return page;
};
const jpg = (page, path) => page.screenshot({ path, type: 'jpeg', quality: 88 });

/** Starts a level and fast-forwards the simulation through scripted commands. */
const play = (page, level, plan) =>
  page.evaluate(([l, steps]) => {
    basar.startLevel(l);
    basar.hud.card.remove();
    for (const [seconds, actions] of steps) {
      if (actions) basar.world.issue(actions);
      for (let i = 0; i < seconds * 60; i++) basar.world.step(1 / 60);
    }
  }, [level, plan]);

const jobs = {
  async cover() {
    const page = await open(1920, 1080);
    await page.addStyleTag({ content: '#ui{display:none} #cover{position:fixed;inset:0;padding:70px 110px;color:#fff3d9;text-shadow:0 3px 24px rgb(10 16 22/.55);background:linear-gradient(90deg,rgb(20 29 38/.5),transparent 60%)} #cover h1{font:800 300px/.9 Alegreya;margin:0 0 0 -12px} #cover p{font:500 78px/1.1 Alegreya;margin:0} #cover small{position:absolute;left:112px;bottom:80px;font:700 38px Alegreya Sans}' });
    await page.evaluate(() => {
      const el = document.createElement('div');
      el.id = 'cover';
      el.innerHTML = '<h1>BASAR</h1><p>The Loyal Guardian</p><small>Your voice. Your dog. Your herd.</small>';
      document.body.append(el);
      const s = basar.stage.rig;
      const shot = { eye: s.camera.position.clone().set(-4.6, 1.75, 6.6), look: s.camera.position.clone().set(-11.2, 2.35, -2) };
      basar.world.dog.gaze = { x: -4.6, z: 6.6 };
      s.setShot(shot, true);
      basar.stage.moodOverride = { storm: 0.12, daylight: 0.95 };
    });
    await page.waitForTimeout(2500);
    await jpg(page, 'docs/images/cover.jpg');
    await page.setViewportSize({ width: 1200, height: 675 });
    await page.addStyleTag({ content: '#cover{zoom:.625}' });
    await page.waitForTimeout(600);
    await jpg(page, 'public/cover.jpg');
  },
  async menu() {
    const page = await open();
    await page.waitForTimeout(1200);
    await jpg(page, 'docs/images/menu.jpg');
  },
  async herding() {
    const page = await open();
    await play(page, 2, [[0.2, [{ type: 'GATHER' }]], [9], [0.1, [{ type: 'DRIVE_TO_PEN' }]], [5]]);
    await page.evaluate(() => void basar.submit('Bring them home, good boy'));
    await page.waitForTimeout(1600);
    await jpg(page, 'docs/images/herding.jpg');
  },
  async command() {
    const page = await open();
    await page.evaluate(() => basar.toMenu());
    await page.click('[data-testid=lang-mn]');
    await play(page, 3, [[1]]);
    await page.waitForTimeout(700);
    await page.keyboard.press('Enter');
    await page.keyboard.type('Хадны дэргэдэх хонийг хураагаад хашаанд оруул');
    await page.waitForTimeout(500);
    await jpg(page, 'docs/images/command-mn.jpg');
  },
  async wolf() {
    const page = await open();
    await play(page, 3, [[43]]);
    await page.evaluate(() => {
      const w = basar.world;
      for (let i = 0; i < 1200 && !(w.activeWolf() && w.activeWolf().state === 'HARASSING'); i++) w.step(1 / 60);
      w.issue([{ type: 'CHASE_WOLF' }]);
      for (let i = 0; i < 50; i++) w.step(1 / 60);
    });
    await page.waitForTimeout(1700);
    await jpg(page, 'docs/images/wolf.jpg');
  },
  async storm() {
    const page = await open();
    await play(page, 5, [[0.2, [{ type: 'GATHER' }, { type: 'DRIVE_TO_PEN' }]], [45], [0.2, [{ type: 'CHASE_WOLF' }]], [140], [0.2, [{ type: 'GATHER' }, { type: 'DRIVE_TO_PEN' }]], [14]]);
    await page.waitForTimeout(1800);
    await jpg(page, 'docs/images/storm.jpg');
  },
  async phone() {
    const page = await open(390, 844, { deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await play(page, 1, [[0.2, [{ type: 'GATHER' }]], [6]]);
    await page.waitForTimeout(1200);
    await jpg(page, 'docs/images/phone.jpg');
  },
};
const wanted = process.argv.slice(2);
await Promise.all(Object.entries(jobs).filter(([n]) => !wanted.length || wanted.includes(n)).map(([n, run]) => run().catch((e) => console.error(n, e.message))));
await browser.close();
