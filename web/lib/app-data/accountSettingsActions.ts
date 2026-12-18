"use server";

import { auth } from "@clerk/nextjs/server";
import { and, eq } from "drizzle-orm";
import { unstable_rethrow } from "next/navigation";
import { db, hasDatabase, schema } from "@/lib/db";
import { takeToken } from "@/lib/rate-limit";
import { isAccountId, ownedAccountRow, type AccountRow } from "./accounts";
import { checkAccountEdit, type AccountEdit } from "./accountSettings";
import { nudgeUpkeep } from "./accountUpkeep";
import { clientIp } from "./requestInfo";
import { showChange } from "./showChange";

/**
 * Renaming, disabling and enabling an account, and changing its risk rules (PRD §6.2, §6.3).
 * A disabled account stops running and an enabled one starts again if its plan has it running now;
 * nothing else here reaches MetaApi. Every change goes in the audit log with its before and after
 * values (PRD §6.11). A public endpoint, like every server action: it checks the
 * session, the account's owner and the value itself.
 */

export type UpdateResult = { ok: true } | { ok: false; message: string };

/** Plenty for a trader editing by hand; stops a runaway script. */
const CHANGES_PER_MINUTE = 30;

type Columns = Partial<typeof schema.tradingAccounts.$inferInsert>;

function columnsFor(edit: AccountEdit): Columns {
  switch (edit.field) {
    case "maxDailyLoss":
      return { maxDailyLossUnit: edit.unit, maxDailyLossValue: edit.value };
    default:
      return { [edit.field]: edit.value };
  }
}

export async function updateAccount(accountId: string, input: unknown): Promise<UpdateResult> {
  const { userId } = await auth();
  if (!userId) return { ok: false, message: "Your session has ended. Log in again to change this account." };
  if (!isAccountId(accountId)) return { ok: false, message: "Sample accounts can't be changed." };
  if (!hasDatabase()) return { ok: false, message: "Changing accounts needs DATABASE_URL in web/.env.local." };

  const checked = checkAccountEdit(input);
  if (!checked.ok) return checked;
  if (!takeToken(`account-settings:${userId}`, CHANGES_PER_MINUTE, 60_000)) {
    return { ok: false, message: "Too many changes at once. Wait a minute, then try again." };
  }

  try {
    const row = await ownedAccountRow(userId, accountId);
    if (!row) return { ok: false, message: "That account is gone." };

    const after = columnsFor(checked.edit);
    const before = Object.fromEntries(Object.keys(after).map((key) => [key, row[key as keyof AccountRow]]));
    if (JSON.stringify(before) === JSON.stringify(after)) return { ok: true };

    const database = db();
    await database.batch([
      database
        .update(schema.tradingAccounts)
        .set(after)
        .where(and(eq(schema.tradingAccounts.id, row.id), eq(schema.tradingAccounts.userId, userId))),
      database.insert(schema.auditLog).values({
        userId,
        action: "account.update",
        entity: "trading_account",
        entityId: row.id,
        before,
        after,
        ip: await clientIp(),
      }),
    ]);
    // The regular check starts or stops it; looking soon saves waiting for its next round.
    if (checked.edit.field === "enabled") nudgeUpkeep();
    showChange();
    return { ok: true };
  } catch (error) {
    unstable_rethrow(error);
    console.error(JSON.stringify({ event: "account_update_error", accountId, message: String(error).slice(0, 300) }));
    return { ok: false, message: "Couldn't save the change. Try again." };
  }
}
