import { z } from 'zod';
import { language, voiceText, type VoiceLine } from '../i18n';
import type { OnlineServices } from '../services/OnlineServices';
import type { Lang } from '../types';
import type { AudioEngine } from './AudioEngine';

const manifestSchema = z.record(z.string(), z.array(z.string()));

export interface Utterance {
  line: VoiceLine;
  n?: number;
  /** Higher speaks first and may interrupt. */
  priority: number;
  /** False when the screen already shows this text. */
  subtitle: boolean;
}

export type VoiceSource = 'recorded' | 'elevenlabs' | 'browser' | 'none';

const COOLDOWN_MS = 9000;
const readingSeconds = (text: string): number => 1.1 + text.length * 0.058;

/**
 * Speaks the narrator's lines one at a time. Tries clips generated ahead of time, then ElevenLabs through our
 * server, then the browser's own voice. Subtitles always work, even when there is no voice at all.
 */
export class Narrator {
  onSubtitle: (text: string | null) => void = () => {};
  /** Where the last line really came from. Shown in debug mode and used by tests. */
  lastSource: VoiceSource = 'none';
  private queue: (Utterance & { lang: Lang })[] = [];
  private current: { priority: number; stop: () => void } | null = null;
  private clips = new Map<string, Promise<AudioBuffer | null>>();
  private spokenAt = new Map<string, number>();
  private manifest: Promise<Record<string, string[]>> | null = null;

  constructor(private audio: AudioEngine, private services: OnlineServices) {}

  say(line: VoiceLine, options: Partial<Omit<Utterance, 'line'>> = {}): void {
    const u = { line, priority: 1, subtitle: true, ...options, lang: language() };
    const now = performance.now();
    if (now - (this.spokenAt.get(line) ?? -Infinity) < COOLDOWN_MS) return;
    this.spokenAt.set(line, now);
    if (this.current && u.priority > this.current.priority) {
      this.queue = [u];
      this.current.stop();
      return;
    }
    this.queue.push(u);
    this.queue.sort((a, b) => b.priority - a.priority);
    this.queue.length = Math.min(this.queue.length, 2);
    if (!this.current) void this.next();
  }

  /** Silence now, for restarts and screen changes. */
  clear(): void {
    this.queue = [];
    this.spokenAt.clear();
    this.current?.stop();
  }

  private async next(): Promise<void> {
    const u = this.queue.shift();
    if (!u) return;
    let stopped = false;
    let finish = (): void => {};
    const done = new Promise<void>((resolve) => (finish = resolve));
    const mine = (this.current = {
      priority: u.priority,
      stop: () => {
        stopped = true;
        finish();
      },
    });
    const text = voiceText(u.lang, u.line, u.n);
    if (u.subtitle) this.onSubtitle(text);

    const clip = await Promise.race([this.clip(u), done.then(() => null)]);
    let release = (): void => {};
    if (!stopped) {
      if (clip && this.audio.ctx) {
        const src = new AudioBufferSourceNode(this.audio.ctx, { buffer: clip });
        src.connect(this.audio.voice);
        src.onended = finish;
        src.start();
        release = () => src.stop();
      } else {
        release = this.browserVoice(text, u.lang, finish);
      }
      this.audio.duck(this.lastSource !== 'none');
      await done;
      release();
    }
    this.audio.duck(false);
    if (u.subtitle) this.onSubtitle(null);
    if (this.current === mine) this.current = null;
    void this.next();
  }

  /** Falls through to a plain reading pause for the subtitle when no suitable voice is installed. */
  private browserVoice(text: string, lang: Lang, finish: () => void): () => void {
    const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
    const voice = synth?.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang));
    this.lastSource = 'none';
    const timer = setTimeout(finish, readingSeconds(text) * 1000 + (voice ? 3000 : 0));
    if (synth && voice && this.audio.ctx && this.volume() > 0) {
      this.lastSource = 'browser';
      const say = new SpeechSynthesisUtterance(text);
      Object.assign(say, { voice, lang: voice.lang, volume: this.volume(), rate: 0.95, onend: finish, onerror: finish });
      synth.speak(say);
    }
    return () => {
      clearTimeout(timer);
      synth?.cancel();
    };
  }

  volume: () => number = () => 1;

  private clip(u: Utterance & { lang: Lang }): Promise<AudioBuffer | null> {
    const { ctx } = this.audio;
    if (!ctx || this.volume() === 0) return Promise.resolve(null);
    const id = u.n === undefined ? u.line : `${u.line}-${u.n}`;
    const key = `${u.lang}/${id}`;
    let clip = this.clips.get(key);
    if (!clip) {
      clip = this.load(ctx, u, id);
      this.clips.set(key, clip);
    }
    return clip.then((buffer) => {
      if (!buffer) this.clips.delete(key);
      return buffer;
    });
  }

  private async load(ctx: AudioContext, u: Utterance & { lang: Lang }, id: string): Promise<AudioBuffer | null> {
    try {
      this.manifest ??= fetch('/voice/manifest.json').then(async (r) => manifestSchema.parse(await r.json())).catch(() => ({}));
      const recorded = (await this.manifest)[u.lang]?.includes(id);
      if (!recorded && !this.services.status.voice[u.lang]) return null;
      const url = recorded ? `/voice/${u.lang}/${id}.mp3` : `/api/voice?lang=${u.lang}&line=${u.line}${u.n === undefined ? '' : `&n=${u.n}`}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return null;
      const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
      this.lastSource = recorded ? 'recorded' : 'elevenlabs';
      return buffer;
    } catch {
      return null;
    }
  }
}
