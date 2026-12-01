import "server-only";
import { currentUser } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";

export type UserRow = typeof schema.users.$inferSelect;

/**
 * The signed-in person's row, created on their first visit. Most visits are one SELECT; only the
 * first asks Clerk for the email address.
 *
 * TODO(backend): a Clerk webhook (user.updated, user.deleted) keeps the email current and deletes
 * the row with the account (PRD §12). It needs a public URL, so it comes with hosting.
 */
export async function ensureUser(userId: string): Promise<UserRow> {
  const [found] = await db().select().from(schema.users).where(eq(schema.users.id, userId)).limit(1);
  if (found) return found;

  const clerkUser = await currentUser();
  const email = clerkUser?.primaryEmailAddress?.emailAddress ?? clerkUser?.emailAddresses[0]?.emailAddress ?? "";
  const [created] = await db()
    .insert(schema.users)
    .values({ id: userId, email })
    // Two first requests at once: the second finds the row the first just made.
    .onConflictDoUpdate({ target: schema.users.id, set: { email } })
    .returning();
  return created;
}
