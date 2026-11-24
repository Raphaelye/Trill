import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal/LegalPage";
import { PRIVACY } from "@/components/marketing/legal/privacy.content";

export const metadata: Metadata = { title: PRIVACY.title, description: PRIVACY.summary };

export default function PrivacyPage() {
  return <LegalPage {...PRIVACY} />;
}
