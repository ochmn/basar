/**
 * The score: a soft morin khuur, the horsehead fiddle, over very quiet khöömii, Mongolian throat singing. Both are
 * computed, nothing is sampled. "Steppe" is calm: the singer holds a drone and whistles a melody out of its
 * overtones, the fiddle replies in the manner of the long song (urtyn duu). "Ride" follows tatlaga: the bow gallops
 * long-short-short across two strings under the voice. The melodies are original.
 * There are no plucked strings and no flute. Pure arithmetic, so it runs in a worker, in Node and in tests.
 */
export const MUSIC_RATE = 32_000;
const OVER = 2;
const SR = MUSIC_RATE * OVER;
const STEP = 64;

/** Open strings are F3 and B♭3, a fourth apart. Degrees count up a minor pentatonic from B♭2. */
const LOW = 116.54;
const SCALE = [0, 3, 5, 7, 10];
const semis = (degree: number): number => Math.floor(degree / 5) * 12 + SCALE[((degree % 5) + 5) % 5]!;
const hertz = (semitones: number): number => LOW * 2 ** (semitones / 12);

export interface Piece {
  data: Float32Array;
  /** Seconds after which the next round starts. The data is longer, so the last notes ring over it. */
  loop: number;
}

const random = (seed: number) => (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

/** A string between nut and bridge, driven by the stick and slip of a bow (digital waveguide). */
class BowedString {
  private nut = new Float32Array(4096);
  private bridge = new Float32Array(4096);
  private at = 0;
  private loss = 0;

  private read(line: Float32Array, delay: number): number {
    const p = this.at - delay + 4096;
    const i = Math.floor(p);
    const f = p - i;
    return line[i & 4095]! * (1 - f) + line[(i + 1) & 4095]! * f;
  }

  tick(freq: number, bow: number, force: number): number {
    const length = SR / freq - 1.35;
    const fromBridge = this.read(this.bridge, length * 0.13);
    const fromNut = -this.read(this.nut, length * 0.87);
    // Horsehair on horsehair: a little duller and lossier than steel.
    this.loss = 0.42 * fromBridge * 0.962 + 0.58 * this.loss;
    const reflected = -this.loss;
    const slip = bow - (reflected + fromNut);
    const grip = Math.min(1, (Math.abs(slip * (5 - 4 * force)) + 0.75) ** -4);
    const push = slip * grip;
    this.nut[this.at] = reflected + push;
    this.bridge[this.at] = fromNut + push;
    this.at = (this.at + 1) & 4095;
    return fromBridge;
  }
}

/** Resonances of the trapezoid wooden box. The strong middle ones give the nasal, voice-like colour. */
const BODY = [[215, 3, 0.9], [410, 4, 1], [720, 4, 0.95], [1180, 4, 0.7], [1900, 3.5, 0.34], [2900, 3, 0.16]] as const;

class Resonator {
  private x1 = 0; private x2 = 0; private y1 = 0; private y2 = 0;
  private b: number; private a1: number; private a2: number; private gain: number;
  constructor(freq: number, q: number, gain: number) {
    const w = (2 * Math.PI * freq) / SR;
    const alpha = Math.sin(w) / (2 * q);
    this.gain = gain;
    this.b = alpha / (1 + alpha);
    this.a1 = (-2 * Math.cos(w)) / (1 + alpha);
    this.a2 = (1 - alpha) / (1 + alpha);
  }
  tick(x: number): number {
    const y = this.b * (x - this.x2) - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y * this.gain;
  }
}

/** `neigh` is the fiddlers' old trick of making the instrument whinny like a horse. */
type Ornament = 'grace' | 'trill' | 'fall' | 'neigh';
export interface Note {
  at: number;
  dur: number;
  degree: number;
  /** Bow speed, 0 to 1. */
  force: number;
  orn?: Ornament;
  /** Continue the same bow stroke and slide into the pitch. */
  slur?: boolean;
  /** Short strokes for the gallop. */
  short?: boolean;
}

/** Plays one string's notes into `out`. `soft` from 0 to 1 darkens the tone and rounds the start of each stroke. */
export const bow = (out: Float32Array, notes: readonly Note[], gain: number, seed = 1, soft = 0): void => {
  const rnd = random(seed);
  const string = new BowedString();
  const body = BODY.map(([f, q, g]) => new Resonator(f, q, g * (1 - soft * Math.min(0.85, f / 2200))));
  let pitch = semis(notes[0]!.degree);
  let speed = 0;
  let direction = 1;
  let wander = 0;
  let hair = 0;
  let index = -1;
  const end = Math.min(out.length * OVER, Math.ceil((notes.at(-1)!.at + notes.at(-1)!.dur + 0.8) * SR));
  let freq = hertz(pitch);
  for (let i = Math.max(0, Math.floor((notes[0]!.at - 0.02) * SR / STEP) * STEP); i < end; i += STEP) {
    const t = i / SR;
    while (index + 1 < notes.length && notes[index + 1]!.at <= t) {
      index++;
      if (!notes[index]!.slur) direction = -direction;
    }
    const n = notes[Math.max(0, index)]!;
    const u = t - n.at;
    const left = n.dur - u;
    let goal = semis(n.degree);
    if (n.orn === 'grace' && u < 0.085) goal = semis(n.degree + 1);
    if (n.orn === 'fall' && left < 0.22) goal = semis(n.degree - 1);
    if (n.orn === 'trill') {
      const x = u / n.dur;
      if (x > 0.3 && x < 0.72) goal += (semis(n.degree + 1) - semis(n.degree)) * (0.5 - 0.5 * Math.cos((u - n.dur * 0.3) * 2 * Math.PI * 6.2));
    }
    if (n.orn === 'neigh') {
      const x = u / n.dur;
      goal += x < 0.16 ? x * 44 : 7 - (x - 0.16) * 15 + 1.5 * Math.sin(2 * Math.PI * 10.5 * u);
    }
    wander += (rnd() - 0.5) * 0.02 - wander * 0.02;
    const glide = n.orn === 'neigh' ? 0.012 : n.short ? 0.008 : n.slur ? 0.05 : n.orn ? 0.018 : 0.03;
    pitch += (goal - pitch) * (1 - Math.exp(-STEP / SR / glide));
    const vibrato = n.short ? 0 : Math.min(1, Math.max(0, (u - 0.35) / 0.7)) * (n.orn === 'neigh' ? 0 : n.orn === 'trill' ? 0.15 : 0.42);
    const next = hertz(pitch + vibrato * Math.sin(2 * Math.PI * 5.1 * t + wander * 4) + wander * 0.5);

    const sounding = index >= 0 && left > 0;
    const swell = n.short ? 1 - 0.45 * Math.min(1, u / n.dur) : 0.72 + 0.28 * Math.sin(Math.PI * Math.min(1, u / n.dur) ** 0.8);
    const following = notes[index + 1];
    const release = !following?.slur && left < (n.short ? 0.02 : 0.05);
    const wanted = sounding && !release ? direction * (0.05 + 0.2 * n.force) * swell : 0;
    const force = 0.55 + 0.25 * n.force;
    const tau = n.short ? 0.007 + soft * 0.006 : sounding ? 0.035 + soft * 0.06 : 0.06 + soft * 0.05;
    const k = 1 - Math.exp(-1 / SR / tau);
    for (let j = 0; j < STEP && i + j < end; j++) {
      const f = freq + ((next - freq) * j) / STEP;
      speed += (wanted - speed) * k;
      hair += (rnd() * 2 - 1 - hair) * 0.35;
      const x = string.tick(f, speed * (1 + hair * (0.16 - soft * 0.1)), force);
      let y = x * 0.16 * (1 - soft * 0.8);
      for (const r of body) y += r.tick(x);
      const at = (i + j) >> 1;
      if (at < out.length) out[at]! += y * gain * 0.5;
    }
    freq = next;
  }
};

/** The singer's drone, D♭3. Its overtones 6, 8, 9, 10 and 12 all belong to the fiddle's scale. */
export const DRONE = 138.59;

/** One breath of throat singing. */
export interface Breath {
  at: number;
  /** [overtone, seconds]: which harmonic of the drone whistles, and for how long. */
  melody: readonly (readonly [number, number])[];
  /** Kharkhiraa: the false folds add a growl an octave below. */
  growl?: number;
}

/**
 * Khöömii. The voice is a buzz with every harmonic in it. It opens on a vowel, then tongue and lips close into a
 * resonance so narrow that a single overtone rings out above the drone, and the melody walks along the overtones.
 */
export const khoomii = (out: Float32Array, breaths: readonly Breath[], gain: number, seed = 1): void => {
  const rnd = random(seed);
  const H = 34;
  const amp = new Float64Array(H + 1);
  const aim = new Float64Array(H + 1);
  let hiss = 0;
  for (const { at, melody, growl = 0 } of breaths) {
    const dur = melody.reduce((n, [, d]) => n + d, 0);
    const n0 = Math.floor(at * MUSIC_RATE);
    const count = Math.floor(dur * MUSIC_RATE);
    let theta = 0;
    let peak = melody[0]![0];
    let wander = 0;
    amp.fill(0);
    let step = 0;
    let until = melody[0]![1];
    for (let i = 0; i < count && n0 + i < out.length; i += STEP) {
      const t = i / MUSIC_RATE;
      while (t >= until && step < melody.length - 1) until += melody[++step]![1];
      // The tongue glides, it does not jump: overtones in between flash past.
      peak += (melody[step]![0] - peak) * (1 - Math.exp(-STEP / MUSIC_RATE / 0.045));
      wander += (rnd() - 0.5) * 0.0016 - wander * 0.03;
      const settled = Math.min(1, Math.max(0, (t - 0.25) / 0.9));
      const quiver = Math.sin(2 * Math.PI * 5.6 * t) * Math.min(1, t / 2);
      const f = DRONE * (1 - 0.05 * Math.exp(-t / 0.09) + 0.0045 * quiver + wander);
      const level = Math.min(1, t / 0.22) * Math.min(1, Math.max(0, dur - t) / 0.45);
      for (let h = 1; h <= H; h++) {
        const hz = h * DRONE;
        const buzz = h ** -0.55;
        const vowel = Math.exp(-(((hz - 420) / 260) ** 2)) + 0.5 * Math.exp(-(((hz - 1050) / 330) ** 2)) * (1 - 0.75 * settled) + 0.1 * Math.exp(-(((hz - 2900) / 500) ** 2)) + 0.03;
        const whistle = 2 * settled * (1 + 0.18 * quiver) * Math.exp(-(((h - peak) / 0.62) ** 2));
        // Closing the resonance starves the overtones around the ringing one.
        const starved = hz > 560 && hz < 2300 ? 1 - 0.6 * settled : 1;
        aim[h] = level * buzz * (vowel * starved * 0.62 + whistle);
      }
      const turn = (2 * Math.PI * f) / MUSIC_RATE;
      for (let j = 0; j < STEP && n0 + i + j < out.length; j++) {
        theta += turn;
        const c = 2 * Math.cos(theta);
        let before = 0;
        let now = Math.sin(theta);
        let y = 0;
        for (let h = 1; h <= H; h++) {
          amp[h]! += (aim[h]! - amp[h]!) * 0.012;
          y += now * amp[h]!;
          const next = c * now - before;
          before = now;
          now = next;
        }
        if (growl) y += growl * level * (Math.sin(theta / 2) * 0.5 + Math.sin(theta * 1.5) * 0.55 + Math.sin(theta * 2.5) * 0.4 + Math.sin(theta * 3.5) * 0.22);
        hiss += (rnd() * 2 - 1 - hiss) * 0.3;
        // Air escapes in pulses with the voice.
        out[n0 + i + j]! += gain * (y + hiss * 0.05 * level * (0.6 + 0.4 * Math.sin(theta)));
      }
    }
  }
};

const hoof = (out: Float32Array, at: number, gain: number, low: number, rnd: () => number): void => {
  const n0 = Math.floor(at * MUSIC_RATE);
  let phase = 0;
  let dull = 0;
  for (let i = 0; i < 0.22 * MUSIC_RATE && n0 + i < out.length; i++) {
    const t = i / MUSIC_RATE;
    phase += (low * (1 + 1.3 * Math.exp(-t / 0.018))) / MUSIC_RATE;
    dull += (rnd() * 2 - 1 - dull) * 0.12;
    out[n0 + i]! += gain * (Math.sin(2 * Math.PI * phase) * Math.exp(-t / 0.055) + dull * 1.1 * Math.exp(-t / 0.014));
  }
};

/** [degree, beats, ornament, slurred] */
type Sung = readonly [degree: number, beats: number, orn?: Ornament | null, slur?: boolean];
/** The fiddle's replies, in long-song manner. */
const REPLY: readonly (readonly Sung[])[] = [
  [[8, 3, 'grace'], [7, 1, null, true], [5, 2, null, true], [7, 1, null, true], [8, 2, null, true], [6, 5, 'fall']],
  [[10, 2, 'grace'], [8, 1, null, true], [9, 3, 'trill'], [8, 1, null, true], [7, 1, null, true], [5, 1, null, true], [6, 5]],
  [[5, 2], [7, 1, null, true], [8, 4, 'trill'], [7, 1, null, true], [5, 2, null, true], [3, 1, null, true], [5, 5]],
];
/** The singer's phrases as [overtone, beats], one breath each. */
const SONG: readonly (readonly (readonly [number, number])[])[] = [
  [[8, 3], [9, 1], [10, 3], [9, 1], [8, 2], [6, 3]],
  [[8, 1], [9, 1], [10, 2], [12, 4], [10, 1], [9, 1], [8, 4]],
  [[12, 3], [10, 1], [12, 1], [10, 2], [9, 1], [8, 1], [9, 4]],
  [[10, 2], [9, 1], [8, 2], [6, 2], [8, 1], [9, 1], [8, 5]],
];
/** One degree per beat for the galloping bow. */
const LINE = {
  a: [10, 10, 8, 10, 7, 8, 5, 5], b: [10, 12, 10, 8, 7, 8, 5, 5], c: [8, 8, 7, 8, 10, 8, 7, 5],
  d: [12, 12, 10, 12, 13, 12, 10, 10], e: [3, 5, 7, 5, 8, 7, 5, 5],
};

const tatlaga = (line: readonly number[], start: number, beat: number, force: number, gentle: boolean): { top: Note[]; open: Note[] } => {
  const top: Note[] = [];
  const open: Note[] = [];
  line.forEach((degree, i) => {
    const at = start + i * beat;
    const accent = force * (i % 4 === 0 ? 1 : 0.86);
    // Walking horse: long, long, long-short-short. Galloping horse: long-short-short on every beat.
    const strokes = gentle && i % 4 < 2 ? [[0, 1]] : [[0, 0.5], [0.5, 0.25], [0.75, 0.25]];
    strokes.forEach(([from, len], s) => {
      const note = { at: at + from! * beat, dur: len! * beat, force: s ? accent * 0.7 : accent, short: true };
      top.push({ ...note, degree: s === 2 && !gentle ? 5 : degree, ...(s === 0 && i % 8 === 0 ? { orn: 'grace' as const } : {}) });
      open.push({ ...note, degree: 3 });
    });
  });
  return { top, open };
};

/** Level and gentle soft clipping. The level is fixed, so turning the voice down never turns the fiddle up. */
const finish = (data: Float32Array, g: number): Float32Array => {
  for (let i = 0; i < data.length; i++) data[i] = Math.tanh(data[i]! * g * 1.1) / 1.1;
  return data;
};

const breath = (phrase: readonly (readonly [number, number])[], at: number, beat: number, growl = 0): Breath => ({ at, melody: phrase.map(([o, b]) => [o, b * beat] as const), growl });
const length = (phrase: readonly (readonly unknown[])[]): number => phrase.reduce((n, p) => n + (p[1] as number), 0);
/** Long, quiet strokes on one string from `at` to `end`. */
const pedal = (at: number, end: number, degree: number, stroke: number, force = 0.32): Note[] => {
  const n = Math.max(1, Math.round((end - at) / stroke));
  const dur = (end - at) / n;
  return Array.from({ length: n }, (_, i) => ({ at: at + i * dur, dur, degree, force }));
};

/** How loud the singer is. 1 puts the voice well in front of the fiddle; the owner chose a voice far behind it. */
const VOICE = 0.25;

export const steppe = (voice = VOICE): Piece => {
  const beat = 60 / 62;
  const breaths: Breath[] = [];
  const notes: Note[] = [];
  let t = 2.2;
  const sing = (i: number): void => {
    breaths.push(breath(SONG[i]!, t, beat));
    t += (length(SONG[i]!) + 1) * beat;
  };
  const reply = (i: number): void => {
    for (const [degree, beats, orn, slur] of REPLY[i]!) {
      notes.push({ at: t, dur: beats * beat, degree, force: 0.42, ...(orn ? { orn } : {}), ...(slur ? { slur } : {}) });
      t += beats * beat;
    }
    t += 1.2 * beat;
  };
  sing(0); sing(1); reply(0); sing(2); sing(3); reply(1);
  // Then the horse walks for a while under one more verse.
  const trot = 60 / 84;
  const walkAt = t;
  const walk = tatlaga([...LINE.e, ...LINE.c, ...LINE.a, ...LINE.e], walkAt, trot, 0.4, true);
  breaths.push(breath(SONG[1]!, walkAt + 4 * trot, trot), breath(SONG[3]!, walkAt + 16 * trot, trot));
  t = walkAt + 32.5 * trot;
  reply(2);
  const loop = t;
  const data = new Float32Array(Math.ceil((loop + 3) * MUSIC_RATE));
  khoomii(data, breaths, 0.2 * voice, 10);
  bow(data, notes, 0.72, 11, 0.8);
  // Both open strings of the fiddle breathe under everything: D♭ with the voice.
  bow(data, [...pedal(0.3, walkAt - 0.3, 1, 5), ...pedal(walkAt + 32.5 * trot, loop - 0.4, 0, 5)], 0.3, 12, 1);
  bow(data, walk.top, 0.34, 13, 0.9);
  bow(data, walk.open, 0.16, 14, 1);
  return { data: finish(data, 1.07), loop };
};

export const ride = (voice = VOICE): Piece => {
  const beat = 60 / 110;
  const line = [LINE.a, LINE.b, LINE.c, LINE.a, LINE.e, LINE.c, LINE.d, LINE.b, LINE.a, LINE.c, LINE.e, LINE.b].flat();
  const start = 0.1;
  const loop = line.length * beat;
  const data = new Float32Array(Math.ceil((loop + 1.5) * MUSIC_RATE));
  const { top, open } = tatlaga(line, start, beat, 0.6, false);
  bow(data, top, 0.62, 21, 0.6);
  bow(data, open, 0.26, 22, 0.8);
  // The voice rides on top, quicker than in calm weather and with a growl under it.
  khoomii(data, [8, 24, 48, 64, 80].map((b, i) => breath(SONG[i % 4]!, start + b * beat, beat, 0.32)), 0.24 * voice, 23);
  const rnd = random(24);
  for (let i = 0; i < line.length; i++) {
    const at = start + i * beat;
    hoof(data, at, i % 4 === 0 ? 0.19 : 0.13, i % 4 === 0 ? 62 : 74, rnd);
    hoof(data, at + beat / 2, 0.06, 88, rnd);
    hoof(data, at + beat * 0.75, 0.08, 82, rnd);
  }
  return { data: finish(data, 0.94), loop };
};

/** Two galloping bars and a whinny, for a herd that is home. */
export const triumph = (): Piece => {
  const beat = 60 / 126;
  const { top, open } = tatlaga([5, 8, 10, 12], 0.03, beat, 0.9, false);
  const at = 0.03 + 4 * beat;
  const data = new Float32Array(Math.ceil((at + 3.2) * MUSIC_RATE));
  bow(data, [...top, { at, dur: 1.5, degree: 11, force: 0.9, orn: 'neigh' }], 1, 31, 0.4);
  bow(data, [...open, { at, dur: 2.2, degree: 5, force: 0.6 }], 0.42, 32, 0.6);
  return { data: finish(data, 0.77), loop: at + 2.4 };
};
