import "server-only";
import { refresh, revalidatePath } from "next/cache";

/**
 * For server actions, after an account changes: re-render this page, and drop every page the
 * browser keeps (prefetched or visited), which `refresh()` alone leaves behind, so no screen
 * shows the old account for its 5-minute stale time.
 */
export function showChange() {
  revalidatePath("/", "layout");
  refresh();
}
