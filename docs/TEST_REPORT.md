# BASAR — The Loyal Guardian: test report

Run on 29 December 2026, Node 24, macOS, 10 cores, 16 GB. Everything below was run on that day. Nothing is copied from an older run.

| Suite | Command | Result |
|---|---|---|
| Types | `npm run typecheck` | No errors |
| Unit and integration | `npm test` | 150 of 150 passed |
| End to end, production build, Chromium | `npm run test:e2e` | 18 of 18 passed; level 5 repeated 12 more times, 12 passed |
| End to end against the live site, Chromium | same tests, `https://basar-blue.vercel.app` | 18 of 18 passed on 29 December 2026, before the quieter voice and the khöömii page |
| Simulated games, 120 seeds per level | `SEEDS=120 npm run simulate` | 600 of 600 won by the quick bot, 200 of 200 by the slow one; 15 of 15 checks passed |
| Clean install and build in a new folder | `npm ci && npm run build` | Passed, 0 known vulnerabilities |
| Secret scan, client build included | `npm run scan:secrets` | Nothing found |

## Simulated games

A bot plays through the same text commands as a person. During every step the test looks for sheep that jump, cross a fence, leave the pen, stand in water or get an invalid position. None was found.

| Level | Won | Time left: worst | Median | Commands per game |
|---|---|---|---|---|
| 1 | 120/120 | 44 % | 74 % | 1.3 |
| 2 | 120/120 | 57 % | 64 % | 3.0 |
| 3 | 120/120 | 43 % | 60 % | 4.6 |
| 4 | 120/120 | 32 % | 55 % | 3.0 |
| 5 | 120/120 | 11 % | 47 % | 6.6 |

That bot reacts at once and never hesitates, so people will have less time left. A second bot waits four seconds before every order and drops everything for any wolf (40 seeds per level):

| Level | Won | Time left: worst | Median |
|---|---|---|---|
| 1 | 40/40 | 17 % | 70 % |
| 2 | 40/40 | 52 % | 58 % |
| 3 | 40/40 | 33 % | 53 % |
| 4 | 40/40 | 34 % | 50 % |
| 5 | 40/40 | 7 % | 41 % |

A single "Gather all the sheep" won none of the 8 games per level in which it was tried.

## Browser tests

Menu, language switch without losing the level, opening (skipped and complete), tutorial, first sheep, win, result and save, next level, restart, defeat, pause, AI answer and AI failure, refused microphone, levels 2 to 5 finished by typing, phone layout with touch, keyboard, production security headers. AI and microphone are simulated in these tests. Levels run at seven times normal speed.

## A bug the repeated runs found

The level 5 browser test failed once in a full run, then in 2 of 4 repeats. It was a dead end in the game, not a flaky test. If Basar chased a wolf across the river while the last sheep stood on the home side, "bring the sheep home" and "bring the sheep across the river" were both refused, and the hint suggested an order that could not work. Both orders now bring the remaining sheep, the hint is right, and unit tests and the slow bot cover the case.

## Performance

Headless Chromium with GPU, 1920×1080, level 5 near its end:

| Quality | Frames per second | 95 % of frames under |
|---|---|---|
| Low | 60 | 19.7 ms |
| Medium | 60 | 21.9 ms |
| High | 60 | 19.2 ms |

About 210 draw calls and 1.2 to 1.4 million triangles, shadows included. One simulation step takes under 0.3 ms. Understanding a command locally takes 0.01 ms (median, Node), about 4 ms the first time. The menu is ready after 0.6 s from the local server. After 25 level restarts, memory, geometry and texture counts were unchanged. JavaScript is 235 kB compressed.

## Online services with real keys

Tried by hand on 29 December 2026 on the local server. Automated tests never call them.

| Service | What was done | Result |
|---|---|---|
| Claude `claude-haiku-5-5` | 5 loose sentences to `/api/command` (English, Mongolian Cyrillic and Latin, one off topic, one asking to change the score) | 5 valid replies in 0.8 to 3.8 s. The last two were refused with no action |
| Claude in the game | One loose sentence per language, typed in the browser | Dog started herding, badge showed "AI · Claude" |
| ElevenLabs `eleven_v4` | 52 narrator lines | All generated. Opening and first level line played from the clips in both languages |
| ElevenLabs `scribe_v3` | 16 of those clips to `/api/transcribe` | English matched, except the spelling "Bassar". Mongolian matched, except `lamb`, where three words came back wrong, and one spelling of "Басар" |

The same services on the live site, same day: 14 loose sentences, 13 answered by Claude in 0.8 to 4.4 s. One got no answer in time, and the game fell back to "Offline" as designed. Scribe transcribed one clip per language correctly. A cross-site request was refused.

## Not tested

- Gemini with a real key. Requests and replies were checked against simulated responses only.
- The narration by ear. It was only transcribed back.
- Speech recognition with a real voice, in either language.
- Safari, Firefox, Edge and real phones or slower computers.
- Play by people. Difficulty is judged only by the bot.
- How the music and effects sound. For the khöömii and morin khuur score, tuning (within 8 cents on held notes), the overtone that rings above the drone, levels, clean loops and the switch between calm and storm were measured, and the owner listened to several mixes and chose the one with the quietest voice. The effects have only been measured.
