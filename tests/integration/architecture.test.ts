import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';

const resolve = (from: string, spec: string): string | null => {
  if (!spec.startsWith('.')) return null;
  const base = normalize(join(dirname(from), spec)).replace(/\.js$/, '');
  return [base, `${base}.ts`, join(base, 'index.ts')].find((f) => existsSync(f) && /\.(ts|json)$/.test(f)) ?? null;
};

/** Every module reachable through value imports, with the specifiers used. */
const reach = (entries: string[]): Map<string, string[]> => {
  const seen = new Map<string, string[]>();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file) || file.endsWith('.json')) continue;
    const specs = [...readFileSync(file, 'utf8').matchAll(/^import (?!type)[^;]*?from '([^']+)'/gm)].map((m) => m[1]!);
    seen.set(file, specs);
    for (const s of specs) {
      const next = resolve(file, s);
      if (next) queue.push(next);
    }
  }
  return seen;
};

describe('architecture', () => {
  const sim = reach(['src/core/World.ts', 'src/ai/CommandCenter.ts']);

  it('the simulation never touches Three.js, the DOM, sound or the network', () => {
    for (const [file, specs] of sim) {
      expect(specs.filter((s) => !s.startsWith('.') && s !== 'zod'), file).toEqual([]);
      expect(file).not.toMatch(/src\/(rendering|ui|audio|game|services)\//);
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/\b(document|window|fetch|localStorage)[.(]|Math\.random|Date\.now|performance\./);
    }
  });

  it('the browser bundle never imports server code or an AI SDK', () => {
    for (const [file, specs] of reach(['src/main.ts'])) {
      expect(file).not.toMatch(/^(server|api)\//);
      expect(specs.filter((s) => s.includes('anthropic')), file).toEqual([]);
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/process\.env|_API_KEY/);
    }
  });

  it('serverless modules use import specifiers Node can resolve', () => {
    for (const [file, specs] of reach(['api/command.ts', 'api/voice.ts', 'api/transcribe.ts', 'api/status.ts'])) {
      for (const s of specs) if (s.startsWith('.')) expect(s, file).toMatch(/\.(js|json)$/);
    }
  });
});
