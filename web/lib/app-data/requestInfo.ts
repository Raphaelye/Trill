import "server-only";
import { headers } from "next/headers";

/** The caller's IP for the audit log, as the proxy in front of the app reports it. */
export async function clientIp(): Promise<string | null> {
  const forwarded = (await headers()).get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || null;
}
