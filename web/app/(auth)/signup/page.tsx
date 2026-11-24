import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/AuthForm";
import { AuthHeading } from "@/components/auth/AuthShell";
import {
  AuthSwitchPlain,
  AuthSwitchWithPlan,
  SignupIntro,
  SignupIntroWithPlan,
  type AuthSearchParams,
} from "@/components/auth/plan";
import { Checkbox, TextField } from "@/components/ui/TextField";
import { PasswordField } from "@/components/ui/PasswordField";
import { BRAND_NAME } from "@/lib/brand";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Create your account",
  description: `Create a ${BRAND_NAME} account to trade your own MT4 and MT5 accounts from one chart.`,
};

export default function SignupPage({ searchParams }: { searchParams: AuthSearchParams }) {
  return (
    <>
      <AuthHeading
        title="Create your account"
        intro={
          <Suspense fallback={<SignupIntro />}>
            <SignupIntroWithPlan searchParams={searchParams} />
          </Suspense>
        }
      />
      <AuthForm label="Create account" submitLabel="Create account" google>
        <TextField
          id="name"
          name="name"
          label="Full name"
          autoComplete="name"
          placeholder="Your name"
          required
        />
        <TextField
          id="email"
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
        />
        <PasswordField
          id="password"
          name="password"
          label="Password"
          autoComplete="new-password"
          placeholder="Create a password"
          hint="At least 8 characters."
          minLength={8}
          required
        />
        <Checkbox name="terms" required>
          I agree to the <Link href={ROUTES.terms}>Terms of Service</Link> and{" "}
          <Link href={ROUTES.privacy}>Privacy Policy</Link>.
        </Checkbox>
      </AuthForm>
      <Suspense fallback={<AuthSwitchPlain to="login" />}>
        <AuthSwitchWithPlan to="login" searchParams={searchParams} />
      </Suspense>
    </>
  );
}
