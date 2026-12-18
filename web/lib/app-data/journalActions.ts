"use server";

import { auth } from "@clerk/nextjs/server";
import { and, eq } from "drizzle-orm";
import { unstable_rethrow } from "next/navigation";
import { db, hasDatabase, schema } from "@/lib/db";
import { hasFeature } from "@/lib/domain/plans";
import { takeToken } from "@/lib/rate-limit";
import type { ActionResult } from "./actions";
import { NOTE_MAX } from "./journal";
import { isUuid } from "./signals";
import { showChange } from "./showChange";
import { ensureUser } from "./users";

/**
 * The trader's note on a trade, in History › Analytics (Premium). A public endpoint like every
 * server action: it checks the session, the plan and that the signal is the caller's own.
 */

/** Plenty for typing notes by hand; stops a runaway script. */
const NOTES_PER_MINUTE = 30;

export async function saveTradeNote(signalId: unknown, note: unknown): Promise<ActionResult<string>> {
  if (typeof note !== "string" || note.length > NOTE_MAX) {
    return { ok: false, message: `Notes can be up to ${NOTE_MAX.toLocaleString("en-US")} characters.` };
  }
  const { userId } = await auth();
  if (!userId) return { ok: false, message: "Your session has ended. Log in again to save this note." };
  if (!hasDatabase() || !isUuid(signalId)) return { ok: false, message: "Notes on sample trades aren't saved." };
  if (!takeToken(`trade-note:${userId}`, NOTES_PER_MINUTE, 60_000)) {
    return { ok: false, message: "Too many saves at once. Wait a minute, then try again." };
  }

  try {
    const user = await ensureUser(userId);
    if (!hasFeature(user.plan, "tradeAnalytics")) {
      return { ok: false, message: "Notes on trades are part of Premium." };
    }
    const text = note.trim();
    const saved = await db()
      .update(schema.signals)
      .set({ note: text || null, noteUpdatedAt: new Date() })
      .where(and(eq(schema.signals.id, signalId), eq(schema.signals.userId, userId)))
      .returning({ id: schema.signals.id });
    if (saved.length === 0) return { ok: false, message: "That trade is gone." };
    // A page the browser kept from before would otherwise show the old note.
    showChange();
    return { ok: true, value: text };
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ event: "trade_note_error", signalId, message: String(error).slice(0, 300) }));
    return { ok: false, message: "Couldn't save the note. Try again." };
  }
}
