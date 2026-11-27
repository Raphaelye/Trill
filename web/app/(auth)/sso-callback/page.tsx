import type { Metadata } from "next";
import { AuthHeading } from "@/components/auth/AuthShell";
import { GoogleCallback } from "@/components/auth/GoogleCallback";

export const metadata: Metadata = {
  title: "Signing you in",
  robots: { index: false, follow: false },
};

export default function SsoCallbackPage() {
  return (
    <>
      <AuthHeading title="Signing you in" intro={null} />
      <GoogleCallback />
    </>
  );
}
