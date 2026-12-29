import type { Lang } from '../types';
import en from './en.json' with { type: 'json' };
import mn from './mn.json' with { type: 'json' };

export type Dictionary = typeof en;
const DICTIONARIES: Record<Lang, Dictionary> = { en, mn };

let current: Lang = 'en';
const listeners = new Set<() => void>();

const lookup = (dict: Dictionary, key: string): unknown =>
  key.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), dict);

export const language = (): Lang => current;

export const setLanguage = (lang: Lang): void => {
  if (lang === current) return;
  current = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  for (const l of listeners) l();
};

/** Runs whenever the language changes, so open screens can redraw without touching the game. */
export const onLanguageChange = (fn: () => void): (() => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const translate = (lang: Lang, key: string, vars: Record<string, string | number> = {}): string => {
  const raw = lookup(DICTIONARIES[lang], key) ?? lookup(DICTIONARIES.en, key);
  if (typeof raw !== 'string') return key;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ''));
};

export const t = (key: string, vars?: Record<string, string | number>): string => translate(current, key, vars);

export const list = (key: string): string[] => lookup(DICTIONARIES[current], key) as string[];

export type VoiceLine = keyof Dictionary['voice'];
export const VOICE_LINES = Object.keys(en.voice) as VoiceLine[];

/** Full text of a narrator line. `missing` takes the number of sheep, spelled out up to ten. */
export const voiceText = (lang: Lang, line: VoiceLine, n?: number): string => {
  if (line === 'missing' && n === 1) return translate(lang, 'voice.missingOne');
  const count = n === undefined ? '' : (DICTIONARIES[lang].numbers[n] ?? String(n));
  return translate(lang, `voice.${line}`, { count });
};
