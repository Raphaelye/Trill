import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { Icon } from "@/components/ui/Icon";
import { ExecutionPill } from "./Execution";
import s from "./PageHeader.module.css";

/** Title row of a top-level screen: the h1, one line about the data, and real actions only. */
export function PageTitle({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className={s.titleRow}>
      <div className={s.titleText}>
        <h1 className={s.title}>{title}</h1>
        {subtitle && <p className={s.subtitle}>{subtitle}</p>}
      </div>
      {actions && <div className={s.actions}>{actions}</div>}
    </div>
  );
}

/**
 * A screen one level below a tab (an account, a signal, a settings section). On phones it is the
 * back bar that replaces the app bar; on desktop a back link over the h1.
 */
export function SubPageHeader({
  backHref,
  backLabel,
  title,
  phoneLabel,
  actions,
  desktopActions,
}: {
  backHref: string;
  backLabel: string;
  title: string;
  /** The small line over the title in the phone bar; the back label when not set. */
  phoneLabel?: string;
  actions?: ReactNode;
  /** Actions with no room in the phone bar. */
  desktopActions?: ReactNode;
}) {
  return (
    <header className={s.sub} data-subpage="">
      <Link href={backHref} className={s.back} aria-label={`Back to ${backLabel}`}>
        <Icon icon={ArrowLeft01Icon} size={20} strokeWidth={2} />
        <span className={s.backText}>{backLabel}</span>
      </Link>
      <div className={s.subTitles}>
        <span className={s.parent}>{phoneLabel ?? <span aria-hidden="true">{backLabel}</span>}</span>
        <h1 className={s.subTitle}>{title}</h1>
      </div>
      <div className={s.subEnd}>
        <span className={s.phoneOnly}>
          <ExecutionPill size="short" />
        </span>
        {desktopActions && <span className={s.desktopOnly}>{desktopActions}</span>}
        {actions}
      </div>
    </header>
  );
}

/** A white pill link in a page header, e.g. "New signal" on a signal's page. */
export function HeaderLink({ href, icon, children }: { href: string; icon?: IconSvgElement; children: ReactNode }) {
  return (
    <Link href={href} className={s.headerLink}>
      {icon && <Icon icon={icon} size={16} strokeWidth={2.2} />}
      {children}
    </Link>
  );
}

/** A focused flow (new signal, connect account): no tab bar on phones, Cancel instead. */
export function FlowHeader({
  title,
  subtitle,
  cancelHref,
}: {
  title: string;
  subtitle?: string;
  cancelHref: string;
}) {
  return (
    <header className={s.flow} data-focus-flow="">
      <div className={s.flowTitles}>
        <h1 className={s.flowTitle}>{title}</h1>
        {subtitle && <p className={s.subtitle}>{subtitle}</p>}
      </div>
      <Link href={cancelHref} className={s.cancel}>
        Cancel
      </Link>
    </header>
  );
}
