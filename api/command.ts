import { guard, json, spend } from '../server/guard.js';
import { createProvider } from '../server/providers.js';
import { commandRequestSchema, commandSchema } from '../src/ai/schema.js';

const MAX_BODY = 8_000;
const TIMEOUT_MS = 6_000;

/** Free-form sentence in, whitelisted actions out. */
export async function POST(req: Request): Promise<Response> {
  const provider = createProvider();
  if (!provider) return json({ error: 'offline' }, 503);
  const blocked = guard(req, 'command', 30);
  if (blocked) return blocked;

  const raw = await req.text();
  if (raw.length > MAX_BODY) return json({ error: 'too_large' }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const parsed = commandRequestSchema.safeParse(body);
  if (!parsed.success) return json({ error: 'bad_request' }, 400);
  if (!spend('DAILY_AI_REQUESTS', 1500, 1)) return json({ error: 'budget' }, 503);

  try {
    const reply = commandSchema.parse(await provider.interpret(parsed.data, AbortSignal.timeout(TIMEOUT_MS)));
    return json({ provider: provider.name, reply });
  } catch (error) {
    console.error('command failed:', error instanceof Error ? error.message.slice(0, 200) : 'unknown');
    return json({ error: 'provider' }, 502);
  }
}
