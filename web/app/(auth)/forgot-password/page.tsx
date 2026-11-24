import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/AuthForm";
import { AuthHeading, AuthIntro, AuthSwitch } from "@/components/auth/AuthShell";
import { TextField } from "@/components/ui/TextField";
import { ROUTES } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Reset your password",
};

export default function ForgotPasswordPage() {
  return (
    <>
      <AuthHeading
        title="Reset your password"
        intro={<AuthIntro>Enter the email you signed up with and we&apos;ll send you a reset link.</AuthIntro>}
      />
      <AuthForm label="Reset password" submitLabel="Send reset link">
        <TextField
          id="email"
          name="email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
        />
      </AuthForm>
      <AuthSwitch prompt="Remembered it?" href={ROUTES.login} action="Back to log in" />
    </>
  );
}
