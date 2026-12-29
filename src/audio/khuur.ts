/**
 * The score: a morin khuur, the Mongolian horsehead fiddle, computed as a bowed string rather than sampled.
 * Two original pieces. "Steppe" follows the long song (urtyn duu): free, held notes with slides, wide vibrato
 * and trills over an open string. "Ride" follows tatlaga: the bow gallops long-short-short across two strings.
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
  /** Short, biting strokes for the gallop. */
  short?: boolean;
}

/** Plays one string's notes into `out`. */
export const bow = (out: Float32Array, notes: readonly Note[], gain: number, seed = 1): void => {
  const rnd = random(seed);
  const string = new BowedString();
  const body = BODY.map(([f, q, g]) => new Resonator(f, q, g));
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
    const tau = n.short ? 0.007 : sounding ? 0.035 : 0.06;
    const k = 1 - Math.exp(-1 / SR / tau);
    for (let j = 0; j < STEP && i + j < end; j++) {
      const f = freq + ((next - freq) * j) / STEP;
      speed += (wanted - speed) * k;
      hair += (rnd() * 2 - 1 - hair) * 0.35;
      const x = string.tick(f, speed * (1 + hair * 0.16), force);
      let y = x * 0.16;
      for (const r of body) y += r.tick(x);
      const at = (i + j) >> 1;
      if (at < out.length) out[at]! += y * gain * 0.5;
    }
    freq = next;
  }
};

/** Khöömii under the fiddle: a low sung drone in which one overtone at a time whistles. */
const khoomii = (out: Float32Array, at: number, dur: number, overtones: readonly number[], gain: number): void => {
  const n0 = Math.floor(at * MUSIC_RATE);
  const count = Math.min(out.length - n0, Math.floor(dur * MUSIC_RATE));
  const phase = new Float64Array(17);
  let peak = overtones[0]!;
  for (let i = 0; i < count; i++) {
    const t = i / MUSIC_RATE;
    const target = overtones[Math.min(overtones.length - 1, Math.floor((t / dur) * overtones.length))]!;
    peak += (target - peak) * 0.00025;
    const f = LOW * (1 + 0.004 * Math.sin(2 * Math.PI * 4.7 * t));
    let y = 0;
    for (let h = 1; h <= 16; h++) {
      phase[h] = (phase[h]! + (f * h) / MUSIC_RATE) % 1;
      const formant = 0.5 / h + 0.9 * Math.exp(-(((h - peak) / 0.42) ** 2));
      y += Math.sin(2 * Math.PI * phase[h]!) * formant;
    }
    out[n0 + i]! += y * gain * Math.min(1, t / 1.6, (dur - t) / 1.8);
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

/** [degree, beats, ornament, slurred] or a rest. */
type Sung = readonly [degree: number | null, beats: number, orn?: Ornament | null, slur?: boolean];

const LONG_SONG: readonly (readonly Sung[])[] = [
  [[5, 4], [7, 1, null, true], [8, 5, 'grace'], [10, 3, 'trill'], [8, 1, null, true], [7, 1, null, true], [8, 4, 'fall'], [null, 2]],
  [[10, 2, 'grace'], [12, 5, 'trill'], [10, 1.5, null, true], [8, 0.5, null, true], [10, 5], [7, 1, null, true], [8, 3, 'fall'], [null, 2]],
  [[8, 3, 'grace'], [7, 1, null, true], [5, 2, null, true], [3, 1], [7, 3, 'trill'], [5, 6], [null, 2]],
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

/** Gentle soft clipping and level, so both pieces sit equally loud. */
const finish = (data: Float32Array, loudness: number): Float32Array => {
  let sum = 0;
  for (const v of data) sum += v * v;
  const g = loudness / Math.sqrt(sum / data.length);
  for (let i = 0; i < data.length; i++) data[i] = Math.tanh(data[i]! * g * 1.1) / 1.1;
  return data;
};

export const steppe = (): Piece => {
  const beat = 60 / 63;
  const notes: Note[] = [];
  let t = 1.2;
  const phrases: { at: number; end: number }[] = [];
  for (const phrase of LONG_SONG) {
    const at = t;
    for (const [degree, beats, orn, slur] of phrase) {
      if (degree !== null) notes.push({ at: t, dur: beats * beat, degree, force: 0.62 + (degree > 9 ? 0.12 : 0), ...(orn ? { orn } : {}), ...(slur ? { slur } : {}) });
      t += beats * beat;
    }
    phrases.push({ at, end: t });
  }
  const trot = 60 / 92;
  const walkAt = t + 0.6;
  const walk = tatlaga([...LINE.e, ...LINE.a, ...LINE.c, ...LINE.e], walkAt, trot, 0.5, true);
  const loop = walkAt + 32 * trot + 1.8;
  const data = new Float32Array(Math.ceil((loop + 2.5) * MUSIC_RATE));
  bow(data, notes, 1, 11);
  // The open string sounds under each phrase in slow strokes, as a player leans on both strings.
  const drone: Note[] = phrases.flatMap(({ at, end }) => {
    const strokes = Math.max(1, Math.round((end - at) / 4.2));
    const dur = (end - at - 0.4) / strokes;
    return Array.from({ length: strokes }, (_, i) => ({ at: at + i * dur, dur, degree: 0, force: 0.4 }));
  });
  bow(data, drone, 0.42, 12);
  khoomii(data, phrases[1]!.at - 1.5, phrases[1]!.end - phrases[1]!.at + 2, [6, 8, 9, 8, 6, 8, 12, 9, 8], 0.022);
  bow(data, walk.top, 0.8, 13);
  bow(data, walk.open, 0.32, 14);
  return { data: finish(data, 0.13), loop };
};

export const ride = (): Piece => {
  const beat = 60 / 118;
  const order = [LINE.a, LINE.b, LINE.c, LINE.a, LINE.d, LINE.d, LINE.e, LINE.b];
  const line = [...order, ...order].flat();
  const start = 0.1;
  const loop = line.length * beat;
  const data = new Float32Array(Math.ceil((loop + 1.5) * MUSIC_RATE));
  const { top, open } = tatlaga(line, start, beat, 0.85, false);
  bow(data, top, 1, 21);
  bow(data, open, 0.42, 22);
  // The second time through, a low fiddle answers an octave down in long strokes.
  const low: Note[] = [];
  for (let i = line.length / 2; i < line.length; i += 2) low.push({ at: start + i * beat, dur: beat * 2, degree: line[i]! - 5, force: 0.7 });
  bow(data, low, 0.6, 23);
  const rnd = random(24);
  for (let i = 0; i < line.length; i++) {
    const at = start + i * beat;
    hoof(data, at, i % 4 === 0 ? 0.3 : 0.2, i % 4 === 0 ? 62 : 74, rnd);
    hoof(data, at + beat / 2, 0.1, 88, rnd);
    hoof(data, at + beat * 0.75, 0.13, 82, rnd);
  }
  return { data: finish(data, 0.15), loop };
};

/** Two galloping bars and a whinny, for a herd that is home. */
export const triumph = (): Piece => {
  const beat = 60 / 126;
  const { top, open } = tatlaga([5, 8, 10, 12], 0.03, beat, 0.9, false);
  const at = 0.03 + 4 * beat;
  const data = new Float32Array(Math.ceil((at + 3.2) * MUSIC_RATE));
  bow(data, [...top, { at, dur: 1.5, degree: 11, force: 0.9, orn: 'neigh' }], 1, 31);
  bow(data, [...open, { at, dur: 2.2, degree: 5, force: 0.6 }], 0.42, 32);
  return { data: finish(data, 0.16), loop: at + 2.4 };
};
