/**
 * A sliding-window limit per key (PRD §12: rate limits on upload and execute endpoints).
 * In memory, so each server instance counts on its own and a restart forgets.
 * TODO(backend): before running more than one instance, keep the counts in Postgres (where the
 * order queue already is) or a shared store, so the limit holds across instances.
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
