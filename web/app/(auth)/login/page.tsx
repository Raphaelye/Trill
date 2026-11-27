import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { AuthHeading, AuthIntro } from "@/components/auth/AuthShell";
import {
  AuthSwitchPlain,
  AuthSwitchWithPlan,
  type AuthSearchParams,
} from "@/components/auth/plan";
import { TextField } from "@/components/ui/TextField";
import { BRAND_NAME } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Log in",
  description: `Log in to ${BRAND_NAME} to place your next chart on your accounts.`,
};

export default function LoginPage({ searchParams }: { searchParams: AuthSearchParams }) {
  return (
    <>
      <AuthHeading
        title="Welcome back"
        intro={<AuthIntro>Log in to place your next chart on your accounts.</AuthIntro>}
      />
      <AuthForm flow="login" label="Log in" submitLabel="Email me a code">
        <TextField
          id="email"
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          hint="No password. We'll email you a 6-digit code to log in."
          required
        />
      </AuthForm>
      <Suspense fallback={<AuthSwitchPlain to="signup" />}>
        <AuthSwitchWithPlan to="signup" searchParams={searchParams} />
      </Suspense>
    </>
  );
}
