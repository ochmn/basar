# BASAR — The Loyal Guardian: architecture

| Folder | Role |
|---|---|
| `src/core` | `World` (one level, fixed 1/60 s step), tuning, map, event bus |
| `src/entities` | Sheep, wolf, shepherd, shared movement |
| `src/systems` | Flocking, collision, pen, score, spawning, weather, save |
| `src/ai` | Dog agent, pathfinding, herd selection, offline parser, command routing, schema |
| `src/rendering` | Three.js stage. Reads the world, never writes to it |
| `src/audio` | Web Audio engine, effects, ambience, narrator, microphone. `khuur.ts` computes the khöömii and morin khuur score in a worker, `Music.ts` plays it. `barks.ts` plans the barks; one list of them (`bout`) drives both the sound and the jaw |
| `src/ui`, `src/i18n` | DOM interface and all text |
| `src/game` | Flow, loop, input, tutorial, cinematics |
| `server`, `api` | Provider adapters, guards, four endpoints |

## Simulation

Seeded and deterministic, without DOM or Three.js. The browser and the tests run the same class. A test walks the import graph to keep it that way.

- **Sheep** follow separation, alignment and cohesion, avoid dog, wolf and herder, and once pushed walk along a distance field (Dijkstra from the pen, over the bridge).
- **Basar** alternates between collecting the furthest stray and driving from behind the group, after Strömbom et al. (2014), "Solving the shepherding problem". His A* path has soft costs around the flock.
- **Pen**: the gate is one-way. For sheep that are home it is solid.

## Commands

`CommandCenter.interpret` returns whitelisted actions and who understood them.

1. The local parser transliterates Cyrillic and folds spelling variants, so "хонио хураа", "xonio xuraa" and "honio huraa" share one lexicon. It reports how many of the words it knew.
2. At 85 % or more the answer stands. STOP and all quick commands are therefore immediate.
3. Below that, one request goes to `/api/command`. A newer command cancels it. If it fails, the local reading is used and labelled Offline.

The request holds the text and a compact context: groups with position, colours and nearest landmark, dog, player, wolf. The lamb's hiding place is left out on purpose. The reply must match `commandSchema`, both on the server and in the browser.

## Server

| Endpoint | Purpose | Limits |
|---|---|---|
| `GET /api/status` | Which services are configured | – |
| `POST /api/command` | Sentence to actions | 200 characters, 8 kB, 6 s, 30/min per address, daily cap |
| `GET /api/voice?lang&line&n` | Narrator line to MP3 | Known lines only, 40/min, daily characters, cached for a year |
| `POST /api/transcribe` | Speech to text | 1 MB, audio types only, 20/min, daily cap |

All refuse cross-site browser requests. Player text is passed to the model as quoted data. Whatever a player writes, the worst possible result is a valid herding action.

With Claude, server-side refusal fallback is enabled: if the model's safety filter declines a harmless sentence, a substitute model answers within the same request.

## Rendering

Every model is a signed-distance sculpture turned into a mesh at start-up (about 0.6 s for the whole scene on the development machine). Grass, sheep, clouds and particles are instanced. Dog and wolf wear shell fur. Resolution, and if needed grass, adapt to the frame rate. Hidden tabs stop completely.
