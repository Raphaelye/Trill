"use server";

import { auth } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { db, hasDatabase, schema } from "@/lib/db";
import { ensureUser } from "./users";

/**
 * Writes from the signed-in screens, the counterpart of queries.ts. Each checks the session
 * itself: a server action is a public endpoint, whatever page its button sits on.
 */

export type ActionResult<T> = { ok: true; value: T } | { ok: false; message: string };

/** The caller's IP for the audit log, as the proxy in front of the app reports it. */
async function clientIp(): Promise<string | null> {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || null;
}

/**
 * Pause or resume all execution (PRD §6.11), with an audit entry (§12) in the same batch, so the
 * switch never changes without a record of it.
 */
export async function setExecutionPaused(paused: boolean): Promise<ActionResult<boolean>> {
  if (typeof paused !== "boolean") return { ok: false, message: "That didn't work. Try again." };
  const { userId } = await auth();
  if (!userId) return { ok: false, message: "Your session has ended. Log in again to change this." };
  // Sample mode: nothing to save, the switch stays local to the page.
  if (!hasDatabase()) return { ok: true, value: paused };

  try {
    const before = (await ensureUser(userId)).executionPaused;
    const database = db();
    await database.batch([
      database.update(schema.users).set({ executionPaused: paused }).where(eq(schema.users.id, userId)),
      database.insert(schema.auditLog).values({
        userId,
        action: paused ? "execution.pause" : "execution.resume",
        entity: "user",
        entityId: userId,
        before: { executionPaused: before },
        after: { executionPaused: paused },
        ip: await clientIp(),
      }),
    ]);
    // Any copy of the signed-in screens the browser holds is re-rendered with the new state.
    refresh();
    return { ok: true, value: paused };
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ event: "execution_state_write_error", message: String(error).slice(0, 300) }));
    return { ok: false, message: paused ? "Couldn't pause. Try again." : "Couldn't resume. Try again." };
  }
}
