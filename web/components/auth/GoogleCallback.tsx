"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { HandleSSOCallback } from "@clerk/nextjs";
import { ROUTES } from "@/lib/routes";
import { navigateAfterAuth, type AuthFlow } from "./authFlow";
import s from "./AuthForm.module.css";

/**
 * Google returns here (/sso-callback). Clerk's HandleSSOCallback finishes the sign-in or sign-up,
 * including turning a first Google log-in into a new account, then we go on to the app.
 * Its other two exits mean Clerk needs something we don't collect (no MFA, no extra sign-up
 * fields are configured), so they show a way back instead.
 */
export function GoogleCallback() {
  const router = useRouter();
  const [stuck, setStuck] = useState<AuthFlow | null>(null);

  if (stuck) {
    return (
      <p className={s.error} role="status">
        Google sign-in didn&apos;t finish.{" "}
        <Link href={stuck === "login" ? ROUTES.login : ROUTES.signup}>Try again</Link>, or use your
        email instead.
      </p>
    );
  }

  return (
    <>
      <p className={s.status} role="status">
        Finishing with Google…
      </p>
      <HandleSSOCallback
        navigateToApp={navigateAfterAuth(router)}
        navigateToSignIn={() => setStuck("login")}
        navigateToSignUp={() => setStuck("signup")}
      />
    </>
  );
}
