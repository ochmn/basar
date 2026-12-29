import { z } from 'zod';
import { enabled, guard, json, spend } from '../server/guard.js';
import { VOICE_LINES, voiceText, type VoiceLine } from '../src/i18n/index.js';

const query = z.object({
  lang: z.enum(['en', 'mn']),
  line: z.enum(VOICE_LINES as [VoiceLine, ...VoiceLine[]]),
  n: z.coerce.number().int().min(1).max(30).optional(),
});

/**
 * Speaks one of the narrator's own lines with ElevenLabs. Callers pick a line by name and can never send
 * text, so the set of possible clips is small, cacheable for good and useless to anyone else.
 */
export async function GET(req: Request): Promise<Response> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!enabled('ENABLE_VOICE') || !key) return json({ error: 'offline' }, 503);
  const parsed = query.safeParse(Object.fromEntries(new URL(req.url, 'http://localhost').searchParams));
  if (!parsed.success) return json({ error: 'bad_request' }, 400);
  const { lang, line, n } = parsed.data;
  const voice = lang === 'mn' ? process.env.ELEVENLABS_VOICE_ID_MN : process.env.ELEVENLABS_VOICE_ID_EN;
  if (!voice) return json({ error: 'offline' }, 503);
  const blocked = guard(req, 'voice', 40);
  if (blocked) return blocked;

  const text = voiceText(lang, line, n);
  if (!spend('DAILY_VOICE_CHARACTERS', 20_000, text.length)) return json({ error: 'budget' }, 503);
  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voice)}?output_format=mp3_44100_64`, {
      method: 'POST',
      signal: AbortSignal.timeout(12_000),
      headers: { 'content-type': 'application/json', 'xi-api-key': key },
      body: JSON.stringify({ text, model_id: 'eleven_v4' }),
    });
    if (!res.ok || !res.body) throw new Error(`elevenlabs ${res.status}`);
    return new Response(res.body, { headers: { 'content-type': 'audio/mpeg', 'cache-control': 'public, max-age=31536000, s-maxage=31536000, immutable' } });
  } catch (error) {
    console.error('voice failed:', error instanceof Error ? error.message.slice(0, 200) : 'unknown');
    return json({ error: 'provider' }, 502);
  }
}
