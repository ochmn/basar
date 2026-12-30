/** work: a short bark while herding. loud: calling out. wolf: a threat. joy: a bright yap. */
export type Mood = 'work' | 'loud' | 'wolf' | 'joy';

/** `public/sfx/bark.wav` holds this many different barks, each in a slot of SLOT seconds. Source: docs/ASSET_LICENSES.md. */
export const TAKES = 7;
export const SLOT = 0.42;

/** How each mood changes the recording: loudness, speed (and so pitch), and how much of the steppe answers. */
export const TONE: Record<Mood, { gain: number; rate: number; echo: number }> = {
  work: { gain: 0.72, rate: 0.97, echo: 0.15 },
  loud: { gain: 1, rate: 1, echo: 0.45 },
  wolf: { gain: 1.1, rate: 0.93, echo: 0.5 },
  joy: { gain: 0.72, rate: 1.14, echo: 0.15 },
};

export interface Bark {
  /** Seconds from now until the jaw opens. */
  at: number;
  /** 0…1. */
  power: number;
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A dog barks in bouts: uneven gaps, one strongest bark, the last one often half-hearted. */
export function bout(mood: Mood, rnd: () => number = Math.random): Bark[] {
  const n = mood === 'work' ? (rnd() < 0.35 ? 2 : 1) : mood === 'joy' ? (rnd() < 0.5 ? 2 : 1) : rnd() < 0.55 ? 3 : 2;
  const gap = { work: 0.36, loud: 0.42, wolf: 0.36, joy: 0.28 }[mood];
  const base = { work: 0.75, loud: 1, wolf: 1, joy: 0.75 }[mood];
  const best = n > 2 ? 1 : 0;
  let at = 0.1;
  return Array.from({ length: n }, (_, i) => {
    const b = { at, power: base * (i === best ? 1 : i > best ? mix(0.65, 0.9, rnd()) : 0.9) };
    at += gap * mix(0.85, 1.35, rnd());
    return b;
  });
}
