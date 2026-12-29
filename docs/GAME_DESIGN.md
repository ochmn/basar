# BASAR — The Loyal Guardian: game design

**Pillar:** you never control Basar. You tell him what matters and trust him to do it.

## Loop

Look at the field → decide what is most urgent → say it → watch Basar work and move yourself → react.

The tension comes from one dog and many problems. While he searches for the lamb nobody herds. While he chases the wolf the group he held drifts apart. Time is weather: the storm is the clock.

## Rules

- Basar holds one group of up to 12 sheep. *Gather* merges groups within 15 m and a gathered group walks home faster. *Home* alone brings one nearby group.
- He only considers his side of the river unless told otherwise. The bridge is the only crossing.
- Sheep walk in only through the gate and never come back out.
- A wolf frightens sheep and scatters the group. Basar chases it off, or the herder's whistle holds it back for a moment.
- Praise makes him 15 % faster for 8 s, with a cooldown of 18 s.
- One "gather everything" can never win a level. The simulation tests check that.

## Levels

| # | Name | Sheep | Time | New idea |
|---|---|---|---|---|
| 1 | First Herd | 10 | 2:00 | Calling, gathering, driving; interactive tutorial |
| 2 | Lost Lamb | 15 with a lamb | 2:30 | A hidden goal that costs the dog's time |
| 3 | Wolf Attack | 20 | 3:00 | A threat, and sheep across the river |
| 4 | Frozen River | 25 | 3:00 | Most sheep are on the far bank |
| 5 | The Last Storm | 30 with a lamb | 4:00 | Two wolf attacks, lamb, blizzard |

Spawns, the lamb's hiding place, wolf timing, rocks and weather vary with a seed. Every spawn point is checked for a dry way home.

## Score

Sheep +100, lamb +250, wolf chased off +150 once per attack, each second left +5, whole flock +500. One star for winning, two for more than 20 % of the time left, three for more than 40 %.

## Feeling

Morning light, then wind, then snow. The music is a soft morin khuur, the horsehead fiddle, over very quiet khöömii, throat singing: slow in calm weather, over a galloping tatlaga as the storm comes, a horse's whinny on the strings when the herd is home. No plucked zither and no flute. Snow never hides the middle of the screen. Basar never speaks: ears, head, tail and bark say it all.

## Khöömii and morin khuur in the menu

The main menu has a short page about the music and the customs it belongs to, and the pause screen shows one of its facts. Sources:

- Khöömii: [UNESCO, Mongolian traditional art of Khöömei](https://ich.unesco.org/en/RL/mongolian-traditional-art-of-khoomei-00396).
- Morin khuur: [UNESCO, Traditional music of the Morin Khuur](https://ich.unesco.org/en/RL/traditional-music-of-the-morin-khuur-00068).
- Camel and calf: [UNESCO, Coaxing ritual for camels](https://ich.unesco.org/en/USL/coaxing-ritual-for-camels-01061). The singing is the core; the instrument is a horsehead fiddle or a flute, so the text says "often".
- The khoimor: Mongolian press only ([Ulsturch interview](https://www.ulsturch.mn/a/71208), [reprinted 2010 article](https://unduush.blogspot.com/2010/09/blog-post_12.html)); UNESCO does not mention it.
