import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

/**
 * The database client for the Next.js server: Neon's HTTP driver, one request per query, which
 * suits serverless functions. It has no interactive transactions; group writes with `db.batch()`.
 * The worker (later) will use Neon's WebSocket Pool instead, for long-lived connections.
 *
 * Connects on first use, so builds and pages that don't query need no DATABASE_URL.
 */
export type Database = NeonHttpDatabase<typeof schema>;

let instance: Database | null = null;

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL);
}

export function db(): Database {
  if (!instance) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set. Add the Neon connection string to web/.env.local.");
    instance = drizzle({ client: neon(url), schema, casing: "snake_case" });
  }
  return instance;
}

export { schema };
