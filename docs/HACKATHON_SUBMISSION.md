# Submission

Event page: https://starfieldlabs.ai/ai-hackathons/ultimate-ai-game-hackathon · Deadline 31 Jan 2027, 22:59 UTC

**Title**: BASAR — The Loyal Guardian (Mongolian: БАСАР — Үнэнч хамгаалагч)

**Team**: Nomad AI · **Project slug**: `basar-the-loyal-guardian` · **Repository name**: `basar`

**Summary (280 characters at most)**
BASAR is a bilingual AI-powered herding game inspired by Mongolian nomadic life. Use your voice to guide an intelligent Mongolian Bankhar, rescue lost lambs, protect your flock from wolves, and bring every sheep home before the storm.

**Technologies**: TypeScript, Three.js, Vite, Web Audio, Claude or Gemini (structured outputs), ElevenLabs (eleven_v4, scribe_v3), Zod, Vercel Functions, Vitest, Playwright, Claude Code

| Item | State |
|---|---|
| Cover image, 16:9 | docs/images/cover.jpg |
| Deck, PDF under 50 MB | docs/BASAR_pitch_deck.pdf |
| Video, at most 5 min, YouTube | Recorded, 2:51, `demo/BASAR_demo.mp4` with two caption files; not uploaded yet |
| Demo link | https://basar-blue.vercel.app |
| Public repository | https://github.com/ochmn/basar |
| ElevenLabs answer | Below. Narration and Scribe ran with a real key; try a real microphone once before submitting |

**How do you use ElevenLabs?**
Voice is the way you play. You speak to Basar in English or Mongolian, Scribe v3 turns it into text, and the same command engine that reads typed text acts on it. A narrator voiced with Eleven v4 tells the story in both languages and reacts to the game: how many sheep are missing, a wolf at the flock, the lamb found. Fixed lines are rendered once and cached, music ducks under speech, and every line has subtitles.

**Judging criteria**

- *Gameplay*: five levels, one clear skill each, one dog with too much to do.
- *Use of AI*: language is the controller, in two languages and three spellings, grounded in what is really on the field.
- *Technical execution*: runs in a browser tab, works offline, fails gracefully.
- *Architecture and code*: headless deterministic simulation, one validated contract for models, 800 simulated games.
