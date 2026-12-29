import { enabled, json } from '../server/guard.js';
import { createProvider } from '../server/providers.js';

/** Tells the client which online services exist, so the interface never claims more than is there. */
export function GET(): Response {
  const voice = enabled('ENABLE_VOICE') && !!process.env.ELEVENLABS_API_KEY;
  return json({
    ai: createProvider()?.name ?? null,
    voice: { en: voice && !!process.env.ELEVENLABS_VOICE_ID_EN, mn: voice && !!process.env.ELEVENLABS_VOICE_ID_MN },
    transcribe: voice,
  });
}
