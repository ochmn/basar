# BASAR — The Loyal Guardian

Browser game: a herder gives a bankhar dog natural-language orders (English, Mongolian Cyrillic, Mongolian Latin) and the dog herds sheep into a pen before a storm. Vite, TypeScript, Three.js, plain DOM. Serverless functions in `api/`. Status and open items: [PLAN.md](PLAN.md). Design of the parts: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Working agreement

- Talk to the owner in Mongolian. Code, comments and docs are in English.
- Ask first before: spending money or API credits, deploying, publishing the repository, submitting, deleting the owner's files.
- Never report a test, integration or URL as working unless it was really run.

## Commands

```
npm run dev            # game and API on :5173
npm run typecheck
npm test               # unit and integration, about 7 s
npm run test:e2e       # builds, then plays the game in Chromium, about 1 min
SEEDS=20 npm run simulate   # full bot games per level; 120 seeds take about 90 s
npm run scan:secrets
```

`/?debug&seed=3` fixes the seed, shows statistics and exposes `window.basar`.

## Rules that keep the code sound

- `src/core`, `src/ai`, `src/entities`, `src/systems` and `src/levels` are the simulation. No Three.js, DOM, `Math.random`, `Date` or network there (`tests/integration/architecture.test.ts` checks it). All randomness comes from `world.rng`.
- `World.issue(actions)` is the only way commands enter the game, whoever understood them.
- Rendering, sound and UI read the world and listen to `world.events`. They do not change it. Cinematics are the exception: they place actors after or before play.
- Modules reachable from `api/` need `.js` on relative imports, because Vercel runs them as plain Node ESM.
- The music is a soft bowed morin khuur over very quiet khöömii, both computed (`src/audio/khuur.ts`). The owner chose how quiet the voice is (`VOICE`). Never use recordings without a written licence. No plucked strings or flute: they read as Chinese, not Mongolian.
- The bark is cut from a Pixabay sound the owner chose (`public/sfx/bark.wav`, see docs/ASSET_LICENSES.md). The licence forbids passing the original file on, so it stays out of git.
- Every visible string lives in both `src/i18n/en.json` and `mn.json`.
- After changing anything in `Config.ts`, `levels/` or herding code, run the simulation. A single "gather all" must never win.
- In everyday Mongolian "баруун/зүүн" are right/left. Only with "зүг" are they west/east.
