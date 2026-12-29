import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { commandSchema, type CommandReply, type CommandRequest } from '../src/ai/schema.js';
import { SYSTEM_PROMPT, userPrompt } from './prompt.js';

/** One interpretation, one request, no retries: the game has a local answer ready if this fails. */
export interface CommandProvider {
  readonly name: string;
  interpret(request: CommandRequest, signal: AbortSignal): Promise<CommandReply>;
}

class AnthropicProvider implements CommandProvider {
  readonly name = 'Claude';
  private client: Anthropic;

  constructor(apiKey: string, private model: string) {
    this.client = new Anthropic({ apiKey, maxRetries: 0 });
  }

  async interpret(request: CommandRequest, signal: AbortSignal): Promise<CommandReply> {
    const response = await this.client.beta.messages.parse(
      {
        model: this.model,
        max_tokens: 2000,
        system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: userPrompt(request) }],
        // Low effort keeps the dog responsive. The task is short and the schema does the rest.
        output_config: { effort: 'low', format: betaZodOutputFormat(commandSchema) },
        // If the model's safety filter declines a harmless sentence, a substitute model answers in the same call.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      },
      { signal },
    );
    if (response.stop_reason !== 'end_turn' || !response.parsed_output) throw new Error(`no usable output: ${response.stop_reason}`);
    return response.parsed_output;
  }
}

const geminiReply = z.object({
  candidates: z.array(z.object({ content: z.object({ parts: z.array(z.object({ text: z.string().optional() })) }) })).min(1),
});

class GeminiProvider implements CommandProvider {
  readonly name = 'Gemini';
  constructor(private apiKey: string, private model: string) {}

  async interpret(request: CommandRequest, signal: AbortSignal): Promise<CommandReply> {
    const { $schema: _omit, ...schema } = z.toJSONSchema(commandSchema);
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.model)}:generateContent`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt(request) }] }],
        generationConfig: { responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema } } },
      }),
    });
    if (!res.ok) throw new Error(`gemini ${res.status}`);
    const text = geminiReply.parse(await res.json()).candidates[0]!.content.parts.map((p) => p.text ?? '').join('');
    return commandSchema.parse(JSON.parse(text));
  }
}

/** Null when online AI is off or has no key. The client then stays on the local parser. */
export const createProvider = (): CommandProvider | null => {
  if (process.env.ENABLE_ONLINE_AI !== 'true') return null;
  const { AI_PROVIDER, ANTHROPIC_API_KEY, ANTHROPIC_MODEL, GEMINI_API_KEY, GEMINI_MODEL } = process.env;
  if (AI_PROVIDER === 'anthropic' && ANTHROPIC_API_KEY) return new AnthropicProvider(ANTHROPIC_API_KEY, ANTHROPIC_MODEL || 'claude-opus-5-6');
  if (AI_PROVIDER === 'gemini' && GEMINI_API_KEY) return new GeminiProvider(GEMINI_API_KEY, GEMINI_MODEL || 'gemini-3.8-flash');
  return null;
};
