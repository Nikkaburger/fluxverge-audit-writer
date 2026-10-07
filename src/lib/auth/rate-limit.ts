/** In-memory sliding-window limiter. Good enough for a single-instance internal tool. */
const hits = new Map<string, number[]>();

export function rateLimit(key: string, max: number, windowMs: number): { ok: boolean; retryAfterMs: number } {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return { ok: false, retryAfterMs: windowMs - (now - list[0]!) };
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 10_000) hits.clear(); // crude memory bound
  return { ok: true, retryAfterMs: 0 };
}
