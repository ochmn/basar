// Fails when something that looks like a credential is in a tracked source file or in the built client.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const SKIP = new Set(['node_modules', '.git', 'test-results', 'playwright-report', '.vercel', '.env', '.env.local', 'coverage']);
const PATTERNS = [
  [/sk-ant-[\w-]{20,}/, 'Anthropic key'],
  [/AIza[\w-]{30,}/, 'Google key'],
  [/\bsk_[a-f0-9]{40,}/, 'ElevenLabs key'],
  [/\b(gh[pousr]_|github_pat_)\w{20,}/, 'GitHub token'],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/^[ \t]*[A-Z_]*(API_KEY|SECRET|TOKEN)[ \t]*=[ \t]*['"]?[\w-]{12,}/m, 'assigned secret'],
];
const walk = (dir) => readdirSync(dir).flatMap((n) => (SKIP.has(n) ? [] : statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));

const found = [];
let count = 0;
for (const file of walk('.')) {
  if (/\.(png|jpe?g|mp3|woff2?|pdf|mp4)$/.test(file)) continue;
  count++;
  const text = readFileSync(file, 'utf8');
  for (const [re, name] of PATTERNS) if (re.test(text)) found.push(`${file}: ${name}`);
  if (file.startsWith('dist/') && /xi-api-key|x-goog-api-key|x-api-key/i.test(text)) found.push(`${file}: provider header in client bundle`);
}
if (found.length) {
  console.error(found.join('\n'));
  process.exit(1);
}
console.log(`No secrets in ${count} files${existsSync('dist') ? ', client build included' : ''}.`);
