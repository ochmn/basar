# BASAR — The Loyal Guardian

**БАСАР — Үнэнч хамгаалагч**

**Your voice. Your dog. Your herd.**

BASAR is a bilingual AI-powered herding game inspired by Mongolian nomadic life. Use your voice to guide an intelligent Mongolian Bankhar, rescue lost lambs, protect your flock from wolves, and bring every sheep home before the storm. A browser game by team **Nomad AI** for the Ultimate AI Game Hackathon 2027.

![BASAR](docs/images/cover.jpg)

> Live demo: [basar-blue.vercel.app](https://basar-blue.vercel.app) · Video: [youtu.be/tb4WMYVZANs](https://youtu.be/tb4WMYVZANs)

## The game

A herder has no buttons for his sheep. He has a dog, and he talks to it. You type or say what you want, "bring the ones by the rocks home", «Голын цаана байгаа хонийг хураагаад хашаанд оруул», `chono xuu`, and Basar works out how: he circles behind the flock, collects strays, finds the bridge and pushes everyone through the gate.

Five levels on one steppe: a first herd, a lost lamb, a wolf, a frozen river, and the last storm with all of it at once. Basar can hold one group at a time, so the game is about choosing what he should do next.

| | |
|---|---|
| ![Herding](docs/images/herding.jpg) | ![Mongolian command](docs/images/command-mn.jpg) |
| ![Wolf](docs/images/wolf.jpg) | ![Storm](docs/images/storm.jpg) |

## Run it

Needs Node 22 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
```

No key is needed. Without keys the built-in parser understands commands and the interface says **Offline**.

### Optional online services

Copy `.env.example` to `.env`. Keys stay on the server, the browser never sees them.

| Variable | Meaning |
|---|---|
| `ENABLE_ONLINE_AI` | `true` turns the language model on |
| `AI_PROVIDER` | `anthropic` or `gemini` |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Claude. `claude-haiku-5-5` is what we run and tested; without a value the code uses `claude-opus-5-6` |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini, default `gemini-3.8-flash` |
| `ENABLE_VOICE`, `ELEVENLABS_API_KEY` | Narration and voice commands |
| `ELEVENLABS_VOICE_ID_EN`, `ELEVENLABS_VOICE_ID_MN` | Narrator voices |
| `DAILY_AI_REQUESTS`, `DAILY_VOICE_CHARACTERS`, `DAILY_STT_REQUESTS` | Spending caps per server instance and day |

## Controls

| Action | Keyboard and mouse | Touch |
|---|---|---|
| Walk | WASD, arrows or click | Tap |
| Command Basar | Enter, type, Enter | Tap the field |
| Speak | V | Microphone button |
| Call Basar | E | Say or type "Basar" |
| Whistle: calms sheep, holds the wolf back | Space | – |
| Gather, Home, Protect, Follow, Stop | 1 2 3 4 5 | Buttons |
| Zoom | Wheel | Pinch |
| Pause | Esc | Pause button |

## How AI is used

**In the game**

1. *Understanding commands.* A clear sentence is understood locally, usually in under a millisecond. A loose one ("get the ones that ran off") goes once to Claude or Gemini together with a compact description of the field. The model answers in a fixed JSON schema and can only name goals from a whitelist. The game decides whether and how they happen, so a model can never move a sheep, add score or win a level.
2. *Basar himself.* Goal-driven agent AI: collect-and-drive herding, A* with soft costs so he does not scatter the sheep he is walking around, a distance field that knows the way home over the bridge, reactions to his name, praise and wolves.
3. *Voice.* ElevenLabs speaks the narrator's lines in English and Mongolian (`eleven_v4`) and turns spoken commands into text (`scribe_v3`).

The badge next to each command tells the truth about who understood it: **AI · Claude**, **AI · Gemini** or **Offline**.

**In development.** Design, code, models, sounds, music and tests were made with Claude Code. Details, dates and human review: [docs/AI_USAGE.md](docs/AI_USAGE.md).

### ElevenLabs

- `api/voice.ts` narrates the game's own lines. Callers choose a line by name and cannot send text, so it is not an open TTS proxy and every clip can be cached for good.
- `scripts/generate-voice.mjs` renders all fixed lines ahead of time, so most players cause no API cost and hear no delay.
- `api/transcribe.ts` sends a few seconds of speech to Scribe. The recording is not stored by us.
- Without a key: browser speech recognition where it exists, browser voice for narration, and always subtitles.

Status: run with a real key on 29 December 2026. All 52 fixed lines are included as clips in `public/voice`, and Scribe transcribed 16 of them through `api/transcribe.ts`. A real microphone has not been tried yet.

## Architecture

```
text / voice ─► CommandCenter ─► local parser ──────────────┐
                     └─► /api/command ─► Claude | Gemini ─► Zod ─► World.issue(actions)
World (fixed 60 Hz, seeded, no DOM, no Three.js) ─► events ─► Stage · Sound · HUD
```

The simulation runs headless, so the tests play hundreds of complete games. More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tests

```bash
npm test                      # unit and integration
npm run test:e2e              # real browser, production build, all five levels
SEEDS=120 npm run simulate    # 800 full games played by two bots
npm run scan:secrets
```

Latest results: [docs/TEST_REPORT.md](docs/TEST_REPORT.md).

## Deploy

Vercel, no configuration beyond the variables above: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Reused components and licences

Three.js (MIT), Zod (MIT), Anthropic SDK (MIT), Alegreya and Alegreya Sans (SIL OFL 1.1), and for development Vite, TypeScript, Vitest and Playwright. The dog's bark is cut from a [Pixabay sound](https://pixabay.com/sound-effects/dog-barking-sounds-427411/) by DRAGON-STUDIO (Pixabay Content License). No other models, textures, samples or music from anywhere else: they are generated by code in this repository, and the narrator by ElevenLabs. See [REUSED_COMPONENTS](docs/REUSED_COMPONENTS.md) and [ASSET_LICENSES](docs/ASSET_LICENSES.md).

## Known limitations

- Keyboard, mouse and touch only, no gamepad.
- Speech recognition of Mongolian without an ElevenLabs key depends on the browser and is often missing. Typing always works.
- Rate limits and daily caps are counted per server instance. Use the provider's own spending limit as the hard stop.
- Tested in Chromium. Safari, Firefox and real phones still need a pass.

## Team

Nomad AI
