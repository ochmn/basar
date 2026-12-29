// Renders every fixed narrator line once with ElevenLabs into public/voice, so players never wait or cost credits.
//   node scripts/generate-voice.mjs            shows what would be generated and how many characters it costs
//   node scripts/generate-voice.mjs --spend    generates the missing clips (uses ELEVENLABS_* from .env)
//   node scripts/generate-voice.mjs --spend --only=lamb    just this line, to hear a voice first
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);
const spend = process.argv.includes('--spend');
const { ELEVENLABS_API_KEY: key, ELEVENLABS_VOICE_ID_EN, ELEVENLABS_VOICE_ID_MN } = process.env;
const voices = { en: ELEVENLABS_VOICE_ID_EN, mn: ELEVENLABS_VOICE_ID_MN };
const manifestFile = 'public/voice/manifest.json';
const manifest = JSON.parse(readFileSync(manifestFile, 'utf8'));

const jobs = [];
for (const lang of ['en', 'mn']) {
  const { voice, numbers } = JSON.parse(readFileSync(`src/i18n/${lang}.json`, 'utf8'));
  for (const [line, text] of Object.entries(voice)) {
    if (line === 'missingOne') jobs.push({ lang, id: 'missing-1', text });
    else if (line === 'missing') for (let n = 2; n <= 10; n++) jobs.push({ lang, id: `missing-${n}`, text: text.replace('{count}', numbers[n]) });
    else jobs.push({ lang, id: line, text });
  }
}
const todo = jobs.filter((j) => (!only || j.id === only) && !existsSync(`public/voice/${j.lang}/${j.id}.mp3`));
const characters = todo.reduce((n, j) => n + j.text.length, 0);
console.log(`${todo.length} of ${jobs.length} clips missing, ${characters} characters.`);
if (!spend) process.exit(0);
if (!key || !voices.en || !voices.mn) {
  console.error('Set ELEVENLABS_API_KEY, ELEVENLABS_VOICE_ID_EN and ELEVENLABS_VOICE_ID_MN in .env first.');
  process.exit(1);
}

const render = async ({ lang, id, text }) => {
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voices[lang]}?output_format=mp3_44100_64`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'xi-api-key': key },
    body: JSON.stringify({ text, model_id: 'eleven_v4' }),
  });
  if (!res.ok) {
    console.error(`${lang}/${id}: ${res.status} ${(await res.text()).slice(0, 200)}`);
    process.exit(1);
  }
  mkdirSync(`public/voice/${lang}`, { recursive: true });
  writeFileSync(`public/voice/${lang}/${id}.mp3`, Buffer.from(await res.arrayBuffer()));
  manifest[lang] = [...new Set([...(manifest[lang] ?? []), id])].sort();
  writeFileSync(manifestFile, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`${lang}/${id}`);
};

// Three at a time stays under the concurrency limit of every paid plan.
const worker = async () => {
  for (let job = todo.shift(); job; job = todo.shift()) await render(job);
};
await Promise.all([worker(), worker(), worker()]);
