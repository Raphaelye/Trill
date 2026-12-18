import { DEFAULT_PLAN_ID, PLANS, isPlanId, type PlanId } from "@/lib/domain/plans";
import { TRIAL_DAYS } from "@/lib/domain/trial";
import { BRAND_NAME } from "@/lib/brand";
import { authHref } from "@/lib/routes";
import { AuthIntro, AuthSwitch } from "./AuthShell";

/** The auth pages' search params, as Next passes them. */
export type AuthSearchParams = Promise<Record<string, string | string[] | undefined>>;

async function readPlan(searchParams: AuthSearchParams): Promise<PlanId | undefined> {
  const { plan } = await searchParams;
  return isPlanId(plan) ? plan : undefined;
}

/**
 * Sign-up intro: everyone starts on the free trial, whichever plan they picked on the pricing
 * section (?plan=pro). Reading search params is request-time data, so pages render this inside
 * <Suspense> with SignupIntro as fallback.
 */
export async function SignupIntroWithPlan({ searchParams }: { searchParams: AuthSearchParams }) {
  const planId = await readPlan(searchParams);
  return <SignupIntro picked={planId === DEFAULT_PLAN_ID ? undefined : planId} />;
}

/** `picked` is a paid plan; without one (also the prerendered fallback) only the trial is named. */
export function SignupIntro({ picked }: { picked?: PlanId }) {
  return (
    <AuthIntro>
      {picked && (
        <>
          You picked <strong>{PLANS[picked].name}</strong>.{" "}
        </>
      )}
      You start with a <strong>{TRIAL_DAYS}-day free trial</strong>, no card needed. Connect your MT4 or MT5 account
      after this step.
    </AuthIntro>
  );
}

const SWITCH = {
  login: { prompt: "Already have an account?", action: "Log in" },
  signup: { prompt: `New to ${BRAND_NAME}?`, action: "Create an account" },
} as const;

/** Link to the other auth page, keeping ?plan= so the choice survives the switch. */
export async function AuthSwitchWithPlan({
  to,
  searchParams,
}: {
  to: "login" | "signup";
  searchParams: AuthSearchParams;
}) {
  const planId = await readPlan(searchParams);
  return <AuthSwitch {...SWITCH[to]} href={authHref(to, planId)} />;
}

export function AuthSwitchPlain({ to }: { to: "login" | "signup" }) {
  return <AuthSwitch {...SWITCH[to]} href={authHref(to)} />;
}
