import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { ArrowRight01Icon, File01Icon, Shield01Icon } from "@hugeicons/core-free-icons";
import { SubPageHeader } from "@/components/app-shell/PageHeader";
import { RISK_WARNING } from "@/components/app/dashboard/FirstRun";
import s from "@/components/app/settings/Settings.module.css";
import { Icon } from "@/components/ui/Icon";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = { title: "Legal" };

export default async function LegalPage() {
  await auth.protect();
  const docs = [
    { href: ROUTES.terms, icon: File01Icon, label: "Terms of service" },
    { href: ROUTES.privacy, icon: Shield01Icon, label: "Privacy policy" },
  ];

  return (
    <>
      <SubPageHeader backHref={ROUTES.settings} backLabel="Settings" title="Legal" />
      <div className={s.stack}>
        <section className={s.card} aria-labelledby="risk-title">
          <h2 id="risk-title" className={s.cardTitle}>
            Risk warning
          </h2>
          <p className={s.text}>{RISK_WARNING}</p>
        </section>
        <ul className={s.navList} aria-label="Documents">
          {docs.map((doc) => (
            <li key={doc.href}>
              <Link href={doc.href} className={s.navRow}>
                <span className={s.navIcon} aria-hidden="true">
                  <Icon icon={doc.icon} size={20} />
                </span>
                <span className={s.navText}>
                  <span className={s.navLabel}>{doc.label}</span>
                </span>
                <Icon icon={ArrowRight01Icon} size={16} strokeWidth={2} className={s.chevron} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
