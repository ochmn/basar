import { defineConfig, loadEnv, type Plugin } from 'vite';

/** Serves /api/*.ts during `npm run dev`, with the same Request/Response handlers Vercel runs. */
const devApi = (): Plugin => ({
  name: 'basar-dev-api',
  configureServer(server) {
    Object.assign(process.env, { ...loadEnv('development', process.cwd(), ''), ...process.env });
    server.middlewares.use('/api', async (req, res) => {
      const name = /^\/(command|voice|transcribe|status)(\?|$)/.exec(req.url ?? '')?.[1];
      const mod = name ? ((await server.ssrLoadModule(`/api/${name}.ts`)) as Record<string, (r: Request) => Promise<Response>>) : null;
      const handler = mod?.[req.method ?? 'GET'];
      if (!handler) {
        res.statusCode = 404;
        res.end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const headers = new Headers(Object.entries(req.headers).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v] as [string, string]] : [])));
      const request = new Request(`http://localhost/api${req.url}`, { method: req.method, headers, ...(chunks.length ? { body: Buffer.concat(chunks) } : {}) });
      const out = await handler(request);
      res.statusCode = out.status;
      out.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await out.arrayBuffer()));
    });
  },
});

export default defineConfig({
  plugins: [devApi()],
  build: { target: 'es2023', chunkSizeWarningLimit: 900 },
});
