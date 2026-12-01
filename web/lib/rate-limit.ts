/**
 * A sliding-window limit per key (PRD §12: rate limits on upload and execute endpoints).
 * In memory, so each server instance counts on its own and a restart forgets.
 * TODO(backend): move to Redis with the queue (PRD §11) so the limit holds across instances.
 */
const hits = new Map<string, number[]>();

export function takeToken(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (hits.get(key) ?? []).filter((at) => now - at < windowMs);
  const allowed = recent.length < limit;
  if (allowed) recent.push(now);
  if (recent.length > 0) hits.set(key, recent);
  else hits.delete(key);
  return allowed;
}
