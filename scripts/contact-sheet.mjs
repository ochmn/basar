// Dev helper: node scripts/sheet.mjs out.png a.png b.png ... tiles screenshots into one contact sheet.
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
const [out, ...files] = process.argv.slice(2);
const browser = await chromium.launch();
const rows = Math.ceil(files.length / 2);
const page = await browser.newPage({ viewport: { width: 1600, height: rows * 450 } });
await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:1fr 1fr">${files.map((f) => `<img style="width:800px;height:450px;object-fit:cover" src="data:image/png;base64,${readFileSync(f).toString('base64')}">`).join('')}</body>`);
await page.screenshot({ path: out });
await browser.close();
