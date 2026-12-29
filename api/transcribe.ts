import { z } from 'zod';
import { enabled, guard, json, spend } from '../server/guard.js';

const MAX_BYTES = 1_000_000;
const reply = z.object({ text: z.string(), language_code: z.string().nullish() });

/** A few seconds of speech in, text out, through ElevenLabs Scribe. Nothing is stored. */
export async function POST(req: Request): Promise<Response> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!enabled('ENABLE_VOICE') || !key) return json({ error: 'offline' }, 503);
  const blocked = guard(req, 'transcribe', 20);
  if (blocked) return blocked;
  const type = req.headers.get('content-type') ?? '';
  if (!/^audio\/(webm|mp4|ogg|mpeg|wav)/.test(type)) return json({ error: 'bad_request' }, 400);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) return json({ error: 'too_large' }, 413);
  const audio = await req.arrayBuffer();
  if (audio.byteLength > MAX_BYTES) return json({ error: 'too_large' }, 413);
  if (audio.byteLength < 800) return json({ text: '' });
  if (!spend('DAILY_STT_REQUESTS', 500, 1)) return json({ error: 'budget' }, 503);

  const lang = new URL(req.url, 'http://localhost').searchParams.get('lang');
  const form = new FormData();
  form.set('model_id', 'scribe_v3');
  form.set('tag_audio_events', 'false');
  if (lang === 'mn' || lang === 'en') form.set('language_code', lang);
  form.set('file', new Blob([audio], { type }), 'command');
  try {
    const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
      method: 'POST',
      signal: AbortSignal.timeout(10_000),
      headers: { 'xi-api-key': key },
      body: form,
    });
    if (!res.ok) throw new Error(`scribe ${res.status}`);
    return json({ text: reply.parse(await res.json()).text.trim().slice(0, 200) });
  } catch (error) {
    console.error('transcribe failed:', error instanceof Error ? error.message.slice(0, 200) : 'unknown');
    return json({ error: 'provider' }, 502);
  }
}
