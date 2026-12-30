# AI usage

## Development

| Component | Tool and model | Date | Human review |
|---|---|---|---|
| Design, code, tests, documentation | Claude Code, Claude Opus 5.6 | 28–29 Dec 2026 | Concept, rules and requirements by Nomad AI. Code review by the team: pending |
| 3D models, animation, shaders | Written as code by Claude Code, no image or 3D generator | same | Screenshots checked during development; team review pending |
| Sound effects and music, except the bark | Written as synthesis code by Claude Code, no audio generator | same | Levels measured. Listening review by the team: pending |
| English and Mongolian text | Claude Code, following the brief's lines | same | Review by a native speaker: pending |
| Cover image and screenshots | Rendered by the game itself (`scripts/capture.mjs`) | 29 Dec 2026 | pending |

The only generated media in the repository are the 52 narrator clips in `public/voice` (ElevenLabs) and the dog's bark in `public/sfx`, cut from a Pixabay sound that its author labels as AI generated. There are no generated images, videos or music samples. The demo video shows the real game; its presenter and player voices are ElevenLabs library voices.

## In the running game

| Use | Service | Status |
|---|---|---|
| Interpreting loose commands | Claude (`claude-haiku-5-5`), server side. Gemini (`gemini-3.8-flash`) is an alternative | Claude run with a real key on 29 Dec 2026. Gemini tested with simulated replies only |
| Narration | ElevenLabs `eleven_v4` | 52 clips generated on 29 Dec 2026 |
| Voice commands | ElevenLabs `scribe_v3`, or the browser's recogniser | Scribe run with a real key on recorded clips, not yet with a microphone |
| Clear commands, dog, sheep, wolf | Our own code, no model | Running |

## Limits

- A model only names goals. In English its one-line description may be shown; in Mongolian the game shows its own sentences, because the model sometimes garbles words. It cannot change positions, score, time or outcome.
- Text sent to the provider is the command and a description of the field. No personal data, no account.
- Microphone audio is recorded only while the button is active and is not stored by the game. The browser's own recogniser may send audio to the browser vendor.
- English narrator: George, a stock ElevenLabs voice. Mongolian narrator: a cloned voice from the team's own ElevenLabs account, chosen by the owner.
- If Claude Opus 5.6 is used instead of Haiku, it requires 30-day data retention at Anthropic.
