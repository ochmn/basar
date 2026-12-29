import type { World } from '../core/World';
import type { OnlineServices } from '../services/OnlineServices';
import type { Lang } from '../types';
import { parseLocally } from './LocalCommandParser';
import type { Action } from './schema';
import { describeWorld } from './WorldContext';

export interface CommandOutcome {
  text: string;
  understood: boolean;
  actions: Action[];
  append: boolean;
  language: Lang;
  /** Who understood the sentence. The interface shows this truthfully. */
  source: 'local' | 'ai';
  provider: string | null;
  /** The model's own wording, when a model answered. */
  feedback: string | null;
}

/** At or above this the offline parser knows every important word and a model could add nothing. */
const SURE = 0.85;

/**
 * Turns a sentence into actions. Clear commands are understood on the spot. Anything looser goes to the
 * language model once, and if that fails the parser's best guess still stands.
 */
export class CommandCenter {
  private pending: AbortController | null = null;

  constructor(private services: Pick<OnlineServices, 'status' | 'interpret'>) {}

  get thinking(): boolean {
    return this.pending !== null;
  }

  cancel(): void {
    this.pending?.abort();
    this.pending = null;
  }

  /** Resolves to null when a newer command replaced this one. */
  async interpret(raw: string, world: World): Promise<CommandOutcome | null> {
    this.cancel();
    const text = raw.trim().slice(0, 200);
    if (!text) return null;
    const local = parseLocally(text);
    const own: CommandOutcome = {
      text, understood: local.understood, actions: local.actions, append: local.append, language: local.language, source: 'local', provider: null, feedback: null,
    };
    if ((local.understood && local.confidence >= SURE) || !this.services.status.ai) return own;

    const request = (this.pending = new AbortController());
    try {
      const { provider, reply } = await this.services.interpret({ text, context: describeWorld(world) }, request.signal);
      if (this.pending !== request) return null;
      return {
        text, understood: reply.understood && reply.actions.length > 0, actions: reply.actions, append: local.append, language: reply.language, source: 'ai', provider, feedback: reply.feedback || null,
      };
    } catch {
      return request.signal.aborted ? null : own;
    } finally {
      if (this.pending === request) this.pending = null;
    }
  }
}
