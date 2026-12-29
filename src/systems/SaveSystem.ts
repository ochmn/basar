import { z } from 'zod';
import type { Lang, LevelId } from '../types';

const settingsSchema = z.object({
  music: z.number().min(0).max(1).default(0.6),
  sfx: z.number().min(0).max(1).default(0.8),
  voice: z.number().min(0).max(1).default(1),
  muted: z.boolean().default(false),
  subtitles: z.boolean().default(true),
  quality: z.enum(['low', 'medium', 'high']).default('medium'),
  camera: z.number().min(0.3).max(2).default(1),
  reducedMotion: z.boolean().default(false),
});

const saveSchema = z.object({
  version: z.literal(1),
  lang: z.enum(['en', 'mn']).default('en'),
  unlocked: z.number().int().min(1).max(5).default(1),
  best: z.record(z.string().regex(/^[1-5]$/), z.object({ score: z.number().int().min(0), stars: z.number().int().min(0).max(3) })).default({}),
  introSeen: z.boolean().default(false),
  tutorialDone: z.boolean().default(false),
  settings: settingsSchema.prefault({}),
});

export type Settings = z.infer<typeof settingsSchema>;
export type SaveData = z.infer<typeof saveSchema>;

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const KEY = 'basar.save.v1';
const fresh = (): SaveData => saveSchema.parse({ version: 1 });

/** Progress and settings in LocalStorage. Damaged or blocked storage falls back to defaults. */
export class SaveSystem {
  data: SaveData;
  /** False when the browser refuses storage, for example in some private modes. */
  available = true;

  constructor(private store: KeyValueStore | null) {
    this.data = fresh();
    try {
      const raw = store?.getItem(KEY);
      if (raw) {
        const parsed = saveSchema.safeParse(JSON.parse(raw));
        if (parsed.success) this.data = parsed.data;
      }
    } catch {
      this.available = store !== null;
    }
  }

  write(): void {
    try {
      this.store?.setItem(KEY, JSON.stringify(this.data));
    } catch {
      this.available = false;
    }
  }

  setLanguage(lang: Lang): void {
    this.data.lang = lang;
    this.write();
  }

  updateSettings(patch: Partial<Settings>): void {
    Object.assign(this.data.settings, patch);
    this.write();
  }

  best(level: LevelId): { score: number; stars: number } | null {
    return this.data.best[String(level)] ?? null;
  }

  /** Keeps the best score and the best star count. Returns true for a new high score. */
  record(level: LevelId, score: number, stars: number): boolean {
    const old = this.best(level);
    const isBest = score > (old?.score ?? 0);
    this.data.best[String(level)] = { score: Math.max(score, old?.score ?? 0), stars: Math.max(stars, old?.stars ?? 0) };
    if (stars > 0) this.data.unlocked = Math.max(this.data.unlocked, Math.min(5, level + 1));
    this.write();
    return isBest;
  }

  resetProgress(): void {
    const { lang, settings } = this.data;
    this.data = { ...fresh(), lang, settings };
    this.write();
  }
}
