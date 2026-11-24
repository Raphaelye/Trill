import type { Metadata } from "next";
import { LegalPage } from "@/components/marketing/legal/LegalPage";
import { TERMS } from "@/components/marketing/legal/terms.content";

export const metadata: Metadata = { title: TERMS.title, description: TERMS.summary };

export default function TermsPage() {
  return <LegalPage {...TERMS} />;
}
