# BASAR — The Loyal Guardian: demo video, 2:51

Recorded on 29 and 30 December 2026 from the deployed site, 1920×1080 at 60 fps. The video and its English and Mongolian captions are in `demo/`, which is not in the repository. The heads-up display is enlarged by 30 % for the video and the on-screen skip button is hidden; everything else is the game as published.

| Time | Picture | Voice |
|---|---|---|
| 0:00 | Opening cinematic | Game narrator: "On the vast Mongolian steppe…" |
| 0:16 | Level 1, two spoken orders through the microphone path and Scribe, all ten sheep walk home | "This is Basar, a bankhar, the Mongolian herder's dog. You don't control him. You talk to him." … "Dog, sheep and wolves are simulated. Their moves are never scripted." |
| 1:02 | Level 4, switched to Mongolian in the middle of play, typed Mongolian order | "Play in English or in Mongolian. The whole game switches while you play." |
| 1:22 | Level 2, a loose sentence, badge "AI · Claude" from a real answer | "Clear orders are understood instantly, in your browser. Loose ones go to Claude. It knows what is on the field, and may only answer with actions the game allows." |
| 1:38 | Level 3, wolf | "But there is only one dog. While he chases the wolf, nobody holds the flock." |
| 1:54 | Level 5, blizzard, thirty seconds left | "The storm is your clock. ElevenLabs gives the storyteller a voice in two languages, and turns your speech into orders." |
| 2:07 | Khöömii and morin khuur page | "Even the music is computed: a morin khuur, the horsehead fiddle, over very quiet khöömii, Mongolian throat singing." |
| 2:22 | Results of `SEEDS=120 npm run simulate` | "Bots played eight hundred full games, to make sure every level can be won." |
| 2:30 | Ending, then title and address | "Not every hero wears a cape. Some have four paws." "BASAR, The Loyal Guardian. Play it now, in your browser." |

The presenter and the player who speaks the orders are ElevenLabs library voices (Roz and Jace, `eleven_v4`). The wolf, storm and ending scenes start in the middle of a level: the simulation was run forward to that moment first, and in the storm and ending scenes the test bot gives the orders. After recording, all voices were brought to one loudness and the game sound under them was lowered.
