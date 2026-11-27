import type { ReactNode } from "react";
import Link from "next/link";
import type { useRouter } from "next/navigation";
import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { ROUTES } from "@/lib/routes";

/*
 * Browser-only helpers shared by the auth forms and the Google callback. They read
 * window.location when called, never during render, so the pages that use them can still be
 * prerendered.
 */

export type AuthFlow = "login" | "signup";

type Router = ReturnType<typeof useRouter>;

/** Clerk's auth.protect() sends signed-out visitors to /login?redirect_url=<the page they wanted>. */
const RETURN_PARAM = "redirect_url";

/** Where to go once signed in: the page that asked for sign-in (same origin only), else the dashboard. */
export function afterAuthPath(): string {
  const raw = new URLSearchParams(window.location.search).get(RETURN_PARAM);
  if (!raw) return ROUTES.dashboard;
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return ROUTES.dashboard;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return ROUTES.dashboard;
  }
}

/** `path` with the current return path attached, so it survives the trip through email or Google. */
export function withReturnPath(path: string): string {
  const back = afterAuthPath();
  return back === ROUTES.dashboard ? path : `${path}?${RETURN_PARAM}=${encodeURIComponent(back)}`;
}

/**
 * Clerk's `navigate` callback for finalize() / setActive(): goes to afterAuthPath().
 * decorateUrl can return an absolute URL (Safari ITP cookie refresh), which needs a full load.
 */
export function navigateAfterAuth(router: Router) {
  return ({ decorateUrl }: { decorateUrl: (url: string) => string }) => {
    const url = decorateUrl(afterAuthPath());
    if (url.startsWith("http")) window.location.href = url;
    else router.push(url);
  };
}

/** The first Clerk error code in whatever a Clerk call returned or threw. */
export function clerkErrorCode(error: unknown): string | undefined {
  if (isClerkAPIResponseError(error)) return error.errors[0]?.code;
  if (error && typeof error === "object" && "code" in error) return String(error.code);
  return undefined;
}

/** Plain-language message for a failed Clerk call, with a way forward where there is one. */
export function authErrorMessage(error: unknown, flow: AuthFlow): ReactNode {
  switch (clerkErrorCode(error)) {
    case "form_identifier_not_found":
      return (
        <>
          There&apos;s no account for that email. <Link href={ROUTES.signup}>Create one</Link>
        </>
      );
    case "form_identifier_exists":
      return (
        <>
          That email already has an account. <Link href={ROUTES.login}>Log in instead</Link>
        </>
      );
    case "form_param_format_invalid":
    case "form_param_nil":
      return "Enter a valid email address.";
    case "too_many_requests":
      return "Too many tries. Wait a minute, then try again.";
    case "captcha_invalid":
    case "captcha_unavailable":
    case "captcha_missing_token":
      return "We couldn't confirm you're a person. Refresh the page and try again.";
    case "form_code_incorrect":
      return "That code isn't right. Check the email and try again.";
    case "verification_expired":
      return "That code expired. Send a new one.";
    case "verification_failed":
      return "Too many wrong tries. Send a new code.";
  }
  if (isClerkAPIResponseError(error)) {
    const first = error.errors[0];
    if (first) return first.longMessage ?? first.message;
  }
  return flow === "login"
    ? "We couldn't log you in. Try again."
    : "We couldn't create your account. Try again.";
}
