import Link from "next/link";
import { PageTitle } from "@/components/app-shell/PageHeader";
import { ROUTES } from "@/lib/routes";
import s from "./HistoryViews.module.css";

/** History's title row: the h1, and the views beside it (under it on phones). */
export function HistoryHeader(props: { current: "signals" | "analytics"; premiumBadge: boolean }) {
  return (
    <div className={s.head}>
      <PageTitle title="History" />
      <HistoryViews {...props} />
    </div>
  );
}

/**
 * History's two views, Signals and Analytics (design canvas, "History · trade analytics"): a
 * second view inside History because the nav and the phone tab bar are full. Analytics is
 * Premium's; on other plans its tab carries a Premium badge.
 */
export function HistoryViews({ current, premiumBadge }: { current: "signals" | "analytics"; premiumBadge: boolean }) {
  return (
    <nav aria-label="History views" className={s.views}>
      <Link href={ROUTES.history} className={s.view} aria-current={current === "signals" ? "page" : undefined}>
        Signals
      </Link>
      <Link href={ROUTES.historyAnalytics} className={s.view} aria-current={current === "analytics" ? "page" : undefined}>
        Analytics
        {premiumBadge && <span className={s.badge}>Premium</span>}
      </Link>
    </nav>
  );
}
