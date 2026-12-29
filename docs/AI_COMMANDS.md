# Commands Basar understands

Say it your own way. These are examples, not a list to learn.

| Goal | English | Монгол | Latin |
|---|---|---|---|
| Call | Basar! | Басар аа! | basar aa |
| Gather | Gather the sheep near the rocks | Хадны дэргэдэх хонийг хураа | xonio xuraa |
| Home | Bring them home | Хашаанд оруул | xashaand oruul |
| Both | Gather the sheep, then bring them home | Хонио хураагаад хашаанд оруул | honio huraagaad hashaand oruul |
| Lamb | Find the lost lamb | Төөрсөн хургыг ол | xurgaa olood ir |
| Protect | Guard the flock | Сүргээ хамгаал | surgee hamgaal |
| Wolf | Chase the wolf away | Чоныг хөө | chono xuu |
| Follow / come | Follow me / come here | Намайг дага / нааш ир | namaig daga / naash ir |
| Go | Go to the hill | Толгод руу яв | |
| Stop / sit | Stop! / sit | Зогс / суу | zogs / suu |
| Praise | Good boy | Сайн байна | sain baina |

**Places:** ger, pen, river, bridge, trees, rocks, hill, north, south, east, west, left, right, across the river, near me. In Mongolian баруун and зүүн mean right and left; with зүг they mean west and east.
**Sheep:** white, black-headed, brown, spotted.
**Order:** up to three steps. Starting with "then" or "дараа нь" adds to the current plan. Stop always wins.

## Actions a model may return

`CALL GATHER DRIVE_TO_PEN FIND_LAMB PROTECT CHASE_WOLF RETURN FOLLOW MOVE_TO STOP SIT PRAISE`, each with an optional `region` and `color`. Defined once in `src/ai/schema.ts`.

```json
{ "understood": true, "language": "en",
  "actions": [{ "type": "GATHER", "region": "ROCKS", "color": null }, { "type": "DRIVE_TO_PEN", "region": null, "color": null }],
  "feedback": "Basar heads for the rocks." }
```
