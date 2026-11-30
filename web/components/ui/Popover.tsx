"use client";

import Link from "next/link";
import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from "react";
import type { IconSvgElement } from "@hugeicons/react";
import { Icon } from "./Icon";
import s from "./Popover.module.css";

/** The name and context line at the top of a menu: "FTMO Challenge", "MT5 · Online". */
export function MenuHeader({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className={s.head}>
      <p className={s.headTitle}>{title}</p>
      {meta && <p className={s.headMeta}>{meta}</p>}
    </div>
  );
}

function ItemBody({ icon, label, sub }: { icon: IconSvgElement; label: string; sub?: string }) {
  return (
    <>
      <span className={s.itemIcon}>
        <Icon icon={icon} size={20} />
      </span>
      <span className={s.itemText}>
        <span className={s.itemLabel}>{label}</span>
        {sub && <span className={s.itemSub}>{sub}</span>}
      </span>
    </>
  );
}

export function MenuLink({
  href,
  icon,
  label,
  sub,
}: {
  href: string;
  icon: IconSvgElement;
  label: string;
  sub?: string;
}) {
  return (
    <Link href={href} className={s.item}>
      <ItemBody icon={icon} label={label} sub={sub} />
    </Link>
  );
}

export function MenuButton({
  icon,
  label,
  sub,
  danger = false,
  ...button
}: Omit<ComponentProps<"button">, "children"> & {
  icon: IconSvgElement;
  label: string;
  sub?: string;
  /** Destructive: red, and placed last in its menu. */
  danger?: boolean;
}) {
  return (
    <button type="button" data-close="" className={`${s.item} ${danger ? s.danger : ""}`} {...button}>
      <ItemBody icon={icon} label={label} sub={sub} />
    </button>
  );
}

/** Matches the app shell: the top nav from here up, the phone tab bar below. */
const DESKTOP = "(min-width: 900px)";

interface Props {
  /** Accessible name of the trigger, for icon-only triggers. */
  triggerLabel?: string;
  triggerClassName: string;
  trigger: ReactNode;
  /** Names the panel for screen readers. */
  label: string;
  /** Which trigger edge the dropdown lines up with on desktop. */
  align?: "start" | "end";
  children: ReactNode;
}

/**
 * Small menus are a dropdown under their trigger on desktop and a bottom sheet on phones
 * (design canvas, phone menu rules). Built on the Popover API, so Esc, outside clicks and the
 * top layer come from the browser. Clicking any link or [data-close] inside closes it.
 */
export function Popover({ triggerLabel, triggerClassName, trigger, label, align = "end", children }: Props) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const panel = panelRef.current;
    const button = triggerRef.current;
    if (!panel || !button) return;

    const place = () => {
      if (!window.matchMedia(DESKTOP).matches) {
        panel.style.removeProperty("left");
        panel.style.removeProperty("top");
        return;
      }
      // In the top layer an absolute box is placed against the document, so it scrolls with the page.
      const rect = button.getBoundingClientRect();
      const width = panel.offsetWidth;
      const preferred = align === "end" ? rect.right - width : rect.left;
      const left = Math.min(Math.max(preferred, 16), window.innerWidth - 16 - width);
      panel.style.left = `${left + window.scrollX}px`;
      panel.style.top = `${rect.bottom + 8 + window.scrollY}px`;
    };
    const close = () => {
      if (panel.matches(":popover-open")) panel.hidePopover();
    };
    const onToggle = (event: Event) => {
      const open = (event as ToggleEvent).newState === "open";
      if (open) {
        place();
        window.addEventListener("resize", close);
      } else {
        window.removeEventListener("resize", close);
      }
    };

    panel.addEventListener("toggle", onToggle);
    return () => {
      panel.removeEventListener("toggle", onToggle);
      window.removeEventListener("resize", close);
    };
  }, [align]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        popoverTarget={id}
        aria-label={triggerLabel}
      >
        {trigger}
      </button>
      <div
        ref={panelRef}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={label}
        className={s.panel}
        onClick={(event) => {
          if ((event.target as Element).closest("a, [data-close]")) panelRef.current?.hidePopover();
        }}
      >
        <span className={s.grabber} aria-hidden="true" />
        {children}
        <button type="button" className={s.cancel} popoverTarget={id} popoverTargetAction="hide">
          Cancel
        </button>
      </div>
    </>
  );
}
