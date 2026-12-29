# Deployment (Vercel)

Live since 29 December 2026 at https://basar-blue.vercel.app. Every setting except the two API keys is in place, so the live game uses the local parser and the recorded narration until the owner adds them.

First connect the GitHub account `ochmn` to the Vercel account (Account Settings, Authentication). Vercel blocks deployments whose commit author it does not know. Then:

```
vercel env add ANTHROPIC_API_KEY production
vercel env add ELEVENLABS_API_KEY production
vercel deploy --prod
```

The repository is not connected to Vercel, so a push does not deploy by itself.

To set up a new deployment:

1. Update the CLI: `npm i -g vercel@latest`, then `vercel login`.
2. `vercel link` in the project folder. Vite and the functions in `api/` are detected.
3. Add variables from `.env.example` with `vercel env add NAME production`. Leave everything out for a fully offline game.
4. `vercel` creates a preview. Check it, then `vercel --prod`.

Before going public with online AI:

- Set a hard monthly limit in the Anthropic, Google or ElevenLabs console. The caps in the code count per server instance.
- Add a rate-limit rule for `/api/*` in the Vercel Firewall.
- Generate narration ahead of time so `/api/voice` is hardly ever called.
- Turn Deployment Protection off for production, or the judges will see a login page.

Check afterwards: `/api/status` shows the expected services, a loose sentence shows the **AI** badge, the microphone button works over HTTPS.

Security headers, including the Content Security Policy, are in `vercel.json`. The game may be embedded in other sites.
