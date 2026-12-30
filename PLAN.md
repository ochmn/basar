# BASAR — The Loyal Guardian: plan and status

Team Nomad AI. Repository `basar`, project slug `basar-the-loyal-guardian`. Renamed on 29 December 2026.

Last updated 2026-12-29. Deadline of the Ultimate AI Game Hackathon: 31 January 2027, 22:59 UTC.

| Phase | Scope | Status |
|---|---|---|
| 1 | Deterministic simulation: map, flocking, dog AI, pathfinding, pen, 5 levels | Done |
| 2 | 3D presentation: sculpted models, terrain, weather, camera, effects | Done |
| 3 | Commands: offline parser (EN, MN Cyrillic, MN Latin), LLM adapter, server guards | Done; Claude (`claude-haiku-5-5`) runs with a real key, Gemini not tried |
| 4 | Sound: synthesised effects, khöömii and morin khuur score, narrator, voice input | Done; 52 narration clips generated with ElevenLabs, real microphone not tried |
| 5 | Interface: menus, HUD, tutorial, cinematics, EN/MN, saves, touch | Done |
| 6 | Tests, docs, submission package | Done locally; items below need the owner |

## Needs the owner's decision or account

- [x] Narration clips generated (29 Dec 2026)
- [x] Live AI provider: Claude, key in the local `.env`
- [ ] Listen to the morin khuur score, ideally with a khuur player
- [ ] Listen to all clips; `mn/lamb` may be mispronounced
- [ ] Confirm the consent of the person whose cloned voice narrates in Mongolian
- [x] Public repository: https://github.com/ochmn/basar
- [x] Deployed: https://basar-blue.vercel.app
- [x] API keys on Vercel, Claude and Scribe checked on the live site
- [x] GitHub connected to the Vercel account, new commits can be deployed
- [x] Record the demo video (docs/DEMO_SCRIPT.md)
- [x] Publish it on YouTube with English and Mongolian captions: <https://youtu.be/tb4WMYVZANs>
- [ ] Have a native herder or speaker check the Mongolian lines and the parser's vocabulary
- [ ] Test on real phones and in Safari and Firefox
- [ ] Submit
