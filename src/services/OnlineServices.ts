import { z } from 'zod';
import { commandSchema, type CommandReply, type CommandRequest } from '../ai/schema';
import type { Lang } from '../types';

const statusSchema = z.object({
  ai: z.string().nullable(),
  voice: z.object({ en: z.boolean(), mn: z.boolean() }),
  transcribe: z.boolean(),
});
export type ServiceStatus = z.infer<typeof statusSchema>;
const OFFLINE: ServiceStatus = { ai: null, voice: { en: false, mn: false }, transcribe: false };

const interpreted = z.object({ provider: z.string(), reply: commandSchema });

/** The browser's only door to the network. Every call may fail, and the game goes on when it does. */
export class OnlineServices {
  status: ServiceStatus = OFFLINE;

  async probe(): Promise<void> {
    try {
      const res = await fetch('/api/status', { signal: AbortSignal.timeout(4000) });
      if (res.ok) this.status = statusSchema.parse(await res.json());
    } catch {
      this.status = OFFLINE;
    }
  }

  async interpret(request: CommandRequest, signal: AbortSignal): Promise<{ provider: string; reply: CommandReply }> {
    const res = await fetch('/api/command', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
    });
    if (!res.ok) throw new Error(`command ${res.status}`);
    return interpreted.parse(await res.json());
  }

  async transcribe(audio: Blob, lang: Lang): Promise<string> {
    const res = await fetch(`/api/transcribe?lang=${lang}`, {
      method: 'POST',
      headers: { 'content-type': audio.type.split(';')[0] || 'audio/webm' },
      body: audio,
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) throw new Error(`transcribe ${res.status}`);
    return z.object({ text: z.string() }).parse(await res.json()).text;
  }
}
