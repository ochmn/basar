// docs/deck/deck.html -> docs/BASAR_pitch_deck.pdf. Pass a folder to also get one PNG per slide.
import { chromium } from '@playwright/test';
import { resolve } from 'node:path';
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
await page.goto(`file://${resolve('docs/deck/deck.html')}`);
await page.evaluate(() => document.fonts.ready);
const overflow = await page.evaluate(() => [...document.querySelectorAll('section')].map((s, i) => [i + 1, s.scrollHeight]).filter(([, h]) => h > 900));
if (overflow.length) console.warn('Slides that overflow:', overflow);
await page.pdf({ path: 'docs/BASAR_pitch_deck.pdf', width: '1600px', height: '900px', printBackground: true });
if (process.argv[2]) for (const [i, s] of (await page.$$('section')).entries()) await s.screenshot({ path: `${process.argv[2]}/slide${i + 1}.png` });
await browser.close();
