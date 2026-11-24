import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AuthForm, AuthFormRow } from "@/components/auth/AuthForm";
import { AuthHeading, AuthIntro } from "@/components/auth/AuthShell";
import {
  AuthSwitchPlain,
  AuthSwitchWithPlan,
  type AuthSearchParams,
} from "@/components/auth/plan";
import { Checkbox, TextField } from "@/components/ui/TextField";
import { PasswordField } from "@/components/ui/PasswordField";
import { BRAND_NAME } from "@/lib/brand";
import { ROUTES } from "@/lib/routes";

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
      <AuthForm label="Log in" submitLabel="Log in" google>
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
          autoComplete="current-password"
          placeholder="Your password"
          required
        />
        <AuthFormRow>
          <Checkbox name="remember">Keep me signed in</Checkbox>
          <Link href={ROUTES.forgotPassword}>Forgot password?</Link>
        </AuthFormRow>
      </AuthForm>
      <Suspense fallback={<AuthSwitchPlain to="signup" />}>
        <AuthSwitchWithPlan to="signup" searchParams={searchParams} />
      </Suspense>
    </>
  );
}
