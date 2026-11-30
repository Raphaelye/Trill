import type { Metadata } from "next";
import Link from "next/link";
import { auth, currentUser } from "@clerk/nextjs/server";
import { SignOutButton } from "@clerk/nextjs";
import {
  ArrowRight01Icon,
  CreditCardIcon,
  LegalDocument01Icon,
  Logout01Icon,
  Shield01Icon,
  UserIcon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";
import { PageTitle } from "@/components/app-shell/PageHeader";
import s from "@/components/app/settings/Settings.module.css";
import { Icon } from "@/components/ui/Icon";
import { limitLabel } from "@/lib/app-data/derive";
import { getAppData } from "@/lib/app-data/queries";
import { PLANS } from "@/lib/domain/plans";
import { initials } from "@/lib/format";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await auth.protect();
  const [user, data] = await Promise.all([currentUser(), getAppData()]);
  const name = user?.fullName ?? "";
  const email = user?.primaryEmailAddress?.emailAddress ?? "";
  const plan = PLANS[data.plan.planId];

  const sections: { href: string; icon: IconSvgElement; label: string; sub: string }[] = [
    { href: ROUTES.settingsProfile, icon: UserIcon, label: "Profile", sub: "Name and email" },
    {
      href: ROUTES.settingsSecurity,
      icon: Shield01Icon,
      label: "Security & sessions",
      sub: "Sign-in, two-step verification, devices",
    },
    {
      href: ROUTES.settingsPlan,
      icon: CreditCardIcon,
      label: "Plan & billing",
      sub: `${plan.name} · ${data.plan.accountsUsed} of ${limitLabel(plan.limits.accounts)} accounts`,
    },
    { href: ROUTES.settingsLegal, icon: LegalDocument01Icon, label: "Legal", sub: "Terms, privacy and risk warning" },
  ];

  return (
    <>
      <PageTitle title="Settings" />
      <div className={s.stack}>
        <div className={`${s.card} ${s.profile}`}>
          <span className={s.avatar} aria-hidden="true">
            {name ? initials(name) : <Icon icon={UserIcon} size={22} />}
          </span>
          <div className={s.who}>
            <span className={s.name}>{name || email}</span>
            {name && email && <span className={s.email}>{email}</span>}
          </div>
        </div>

        <nav aria-label="Settings sections">
          <ul className={s.navList}>
            {sections.map((section) => (
              <li key={section.href}>
                <Link href={section.href} className={s.navRow}>
                  <span className={s.navIcon} aria-hidden="true">
                    <Icon icon={section.icon} size={20} />
                  </span>
                  <span className={s.navText}>
                    <span className={s.navLabel}>{section.label}</span>
                    <span className={s.navSub}>{section.sub}</span>
                  </span>
                  <Icon icon={ArrowRight01Icon} size={16} strokeWidth={2} className={s.chevron} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <SignOutButton redirectUrl={ROUTES.home}>
          <button type="button" className={`${s.button} ${s.whiteButton}`}>
            <Icon icon={Logout01Icon} size={18} />
            Log out
          </button>
        </SignOutButton>
      </div>
    </>
  );
}
