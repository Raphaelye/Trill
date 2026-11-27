"use client";

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth, useSignIn, useSignUp } from "@clerk/nextjs";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/TextField";
import { ROUTES } from "@/lib/routes";
import { GoogleIcon } from "./GoogleIcon";
import {
  afterAuthPath,
  authErrorMessage,
  clerkErrorCode,
  navigateAfterAuth,
  withReturnPath,
  type AuthFlow,
} from "./authFlow";
import s from "./AuthForm.module.css";

/** Clerk's email verification codes are 6 digits. */
const CODE_LENGTH = 6;

/** What entering the code does, in the "check your email" step. */
const CODE_PURPOSE: Record<AuthFlow, string> = {
  login: "log in",
  signup: "confirm your email and finish creating your account",
};

const VERIFY_LABEL: Record<AuthFlow, string> = {
  login: "Log in",
  signup: "Create account",
};

const COULD_NOT_FINISH: Record<AuthFlow, string> = {
  login: "We couldn't finish logging you in. Send a new code and try again.",
  signup: "We couldn't finish creating your account. Send a new code and try again.",
};

/** "Ada Lovelace King" → first "Ada", last "Lovelace King". */
function splitName(fullName: string): { firstName?: string; lastName?: string } {
  const [first = "", ...rest] = fullName.trim().split(/\s+/);
  return { firstName: first || undefined, lastName: rest.join(" ") || undefined };
}

function namedInput(form: HTMLFormElement | null, name: string): HTMLInputElement | null {
  const field = form?.elements.namedItem(name);
  return field instanceof HTMLInputElement ? field : null;
}

/**
 * Passwordless log in / sign up, driven by Clerk's custom-flow hooks:
 * - Email: Clerk emails a 6-digit code; entering it here starts the session. Sign up creates
 *   the account first (name from the "name" field). No password, no second tab.
 * - Google: OAuth redirect; Google returns to /sso-callback to finish.
 * The page supplies the fields: an "email" input, plus "name" and a required "terms" checkbox on sign up.
 */
export function AuthForm({
  flow,
  label,
  submitLabel,
  children,
}: {
  flow: AuthFlow;
  label: string;
  submitLabel: string;
  children: ReactNode;
}) {
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const { isSignedIn } = useAuth();
  const router = useRouter();

  const detailsRef = useRef<HTMLFormElement>(null);
  const codeFormRef = useRef<HTMLFormElement>(null);
  const focusEmailRef = useRef(false);

  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, setPending] = useState<"send" | "verify" | "google" | null>(null);
  const [error, setError] = useState<ReactNode>(null);
  const [notice, setNotice] = useState("");

  // Already signed in (or signed in from another tab): go straight on.
  useEffect(() => {
    if (isSignedIn) router.replace(afterAuthPath());
  }, [isSignedIn, router]);

  // Back button from Google restores this page from the bfcache with the buttons still busy.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) setPending(null);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  // Move focus with the step: the code field once it's sent, the email field when going back.
  useEffect(() => {
    if (sentTo) {
      namedInput(codeFormRef.current, "code")?.focus();
    } else if (focusEmailRef.current) {
      focusEmailRef.current = false;
      namedInput(detailsRef.current, "email")?.focus();
    }
  }, [sentTo]);

  /** Email a code. With `email`, starts over for that address; without, resends to the current one. */
  async function sendCode(email?: string, fullName = "") {
    setPending("send");
    setError(null);
    setNotice("");

    let result: { error: unknown };
    if (flow === "login") {
      result = await signIn.emailCode.sendCode(email ? { emailAddress: email } : {});
    } else {
      result = email
        ? await signUp.create({ emailAddress: email, ...splitName(fullName) })
        : { error: null };
      if (!result.error) result = await signUp.verifications.sendEmailCode();
    }
    setPending(null);

    if (result.error) {
      if (clerkErrorCode(result.error) === "session_exists") {
        router.replace(afterAuthPath());
        return;
      }
      setError(authErrorMessage(result.error, flow));
      return;
    }
    if (email) {
      setSentTo(email);
      return;
    }
    setNotice("We sent you a new code. Use the newest one.");
    const codeInput = namedInput(codeFormRef.current, "code");
    if (codeInput) {
      codeInput.value = "";
      codeInput.focus();
    }
  }

  /** Check the code; on success Clerk creates the session and we go on to the app. */
  async function verifyCode(code: string) {
    setPending("verify");
    setError(null);
    setNotice("");

    const { error: verifyError } =
      flow === "login"
        ? await signIn.emailCode.verifyCode({ code })
        : await signUp.verifications.verifyEmailCode({ code });

    let failure: unknown = verifyError;
    if (!verifyError) {
      const navigate = navigateAfterAuth(router);
      if (flow === "login" && signIn.status === "complete") {
        failure = (await signIn.finalize({ navigate })).error;
      } else if (flow === "signup" && signUp.status === "complete") {
        failure = (await signUp.finalize({ navigate })).error;
      } else {
        failure = undefined;
      }
      // Leave the button busy while the app loads.
      if (failure === null) return;
    }

    setPending(null);
    setError(failure ? authErrorMessage(failure, flow) : COULD_NOT_FINISH[flow]);
    namedInput(codeFormRef.current, "code")?.select();
  }

  function onDetailsSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    void sendCode(String(data.get("email") ?? "").trim(), String(data.get("name") ?? ""));
  }

  function onCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get("code") ?? "").replace(/\D/g, "");
    void verifyCode(code);
  }

  /** Digits only, and submit as soon as the sixth one lands (typed or pasted). */
  function onCodeChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const digits = input.value.replace(/\D/g, "").slice(0, CODE_LENGTH);
    if (digits !== input.value) input.value = digits;
    if (digits.length === CODE_LENGTH && pending === null) input.form?.requestSubmit();
  }

  function changeEmail() {
    focusEmailRef.current = true;
    setPending(null);
    setSentTo(null);
    setError(null);
    setNotice("");
  }

  async function continueWithGoogle() {
    // Sign up asks for the terms first, Google or not.
    const terms = namedInput(detailsRef.current, "terms");
    if (terms && !terms.reportValidity()) return;

    setPending("google");
    setError(null);
    setNotice("");
    const params = {
      strategy: "oauth_google" as const,
      // Where Clerk lands someone whose session is ready straight away (a returning Google user).
      redirectUrl: afterAuthPath(),
      // Everyone else finishes on the callback page (new accounts, linking to an email account).
      redirectCallbackUrl: withReturnPath(ROUTES.ssoCallback),
    };
    const { error: ssoError } =
      flow === "login" ? await signIn.sso(params) : await signUp.sso(params);
    // On success the browser is already on its way to Google.
    if (ssoError) {
      setPending(null);
      setError(authErrorMessage(ssoError, flow));
    }
  }

  const busy = pending !== null;

  return (
    <>
      <form
        ref={detailsRef}
        className={s.form}
        aria-label={label}
        onSubmit={onDetailsSubmit}
        hidden={sentTo !== null}
      >
        {children}
        <Button type="submit" className={s.submit} disabled={busy}>
          {pending === "send" ? "Sending code…" : submitLabel}
        </Button>
        <p className={s.or}>or</p>
        <Button variant="secondary" onClick={() => void continueWithGoogle()} disabled={busy}>
          <GoogleIcon />
          {pending === "google" ? "Opening Google…" : "Continue with Google"}
        </Button>
        {/* Clerk's bot protection renders its challenge here when a sign-up needs one. */}
        {flow === "signup" && <div id="clerk-captcha" className={s.captcha} />}
      </form>

      {sentTo !== null && (
        <form
          ref={codeFormRef}
          className={s.form}
          aria-labelledby="auth-code-title"
          onSubmit={onCodeSubmit}
        >
          <div className={s.codeIntro}>
            <h2 id="auth-code-title">Check your email</h2>
            <p>
              We sent a {CODE_LENGTH}-digit code to <strong>{sentTo}</strong>. Enter it to{" "}
              {CODE_PURPOSE[flow]}.
            </p>
          </div>
          <TextField
            id="code"
            name="code"
            label={`${CODE_LENGTH}-digit code`}
            className={s.codeInput}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern={`[0-9]{${CODE_LENGTH}}`}
            maxLength={CODE_LENGTH}
            title={`The ${CODE_LENGTH} digits from the email`}
            onChange={onCodeChange}
            required
          />
          <Button type="submit" className={s.submit} disabled={busy}>
            {pending === "verify" ? "Checking code…" : VERIFY_LABEL[flow]}
          </Button>
          <div className={s.codeActions}>
            <button
              type="button"
              className={s.textButton}
              onClick={() => void sendCode()}
              disabled={busy}
            >
              {pending === "send" ? "Sending…" : "Send a new code"}
            </button>
            <button type="button" className={s.textButton} onClick={changeEmail}>
              Use a different email
            </button>
          </div>
        </form>
      )}

      {/* Kept in the tree while empty so screen readers announce messages when they arrive. */}
      <p className={error ? s.error : s.status} role="status">
        {error ?? notice}
      </p>
    </>
  );
}
