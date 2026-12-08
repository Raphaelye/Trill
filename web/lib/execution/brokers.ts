import "server-only";
import { hasMetaApi } from "@/lib/metaapi/api";
import type { Broker } from "./broker";
import { metaApiBroker } from "./metaapi";

/**
 * The broker connection that places orders: MetaApi whenever METAAPI_TOKEN is set. Without it,
 * Execute says placing orders isn't connected and saves nothing, and the confirmation screen has
 * no live figures. There is no pretend broker: every order goes to a real (or demo) account.
 */

const holder = globalThis as unknown as { __trillBroker?: Broker };

export function getBroker(): Broker | null {
  if (!hasMetaApi()) return null;
  // One per server process, so its caches survive module reloads in development.
  holder.__trillBroker ??= metaApiBroker();
  return holder.__trillBroker;
}

export function hasBroker(): boolean {
  return getBroker() !== null;
}
