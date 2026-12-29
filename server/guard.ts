/**
 * Abuse and cost protection shared by every endpoint. State lives in the function instance, which is
 * enough to stop a runaway client. A platform firewall rule should back it up in production.
 */
const WINDOW_MS = 60_000;
const hits = new Map<string, { count: number; resetAt: number }>();
const spent = new Map<string, { day: string; used: number }>();

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });

export const enabled = (name: string): boolean => process.env[name] === 'true';

const clientId = (req: Request): string => req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';

/** Returns a ready error response, or null when the request may go on. */
export const guard = (req: Request, bucket: string, perMinute: number): Response | null => {
  // Browsers label cross-site calls. Other sites must not spend this budget.
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return json({ error: 'forbidden' }, 403);

  const now = Date.now();
  const key = `${bucket}:${clientId(req)}`;
  const h = hits.get(key);
  if (!h || h.resetAt < now) {
    if (hits.size > 5000) for (const [k, v] of hits) if (v.resetAt < now) hits.delete(k);
    hits.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return null;
  }
  h.count++;
  return h.count > perMinute ? json({ error: 'rate_limited' }, 429, { 'retry-after': String(Math.ceil((h.resetAt - now) / 1000)) }) : null;
};

/** Reserves part of a daily allowance. False means the budget for today is gone. */
export const spend = (envName: string, fallback: number, amount: number): boolean => {
  const configured = Number(process.env[envName]);
  const max = process.env[envName] && Number.isFinite(configured) ? configured : fallback;
  const day = new Date().toISOString().slice(0, 10);
  const s = spent.get(envName);
  const used = s?.day === day ? s.used : 0;
  if (used + amount > max) return false;
  spent.set(envName, { day, used: used + amount });
  return true;
};

export const resetGuards = (): void => {
  hits.clear();
  spent.clear();
};
