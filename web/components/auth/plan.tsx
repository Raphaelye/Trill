import { PLANS, isPlanId, type PlanId } from "@/lib/domain/plans";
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
 * Sign-up intro naming the plan picked on the pricing section (?plan=pro). Reading search
 * params is request-time data, so pages render this inside <Suspense> with SignupIntro as fallback.
 */
export async function SignupIntroWithPlan({ searchParams }: { searchParams: AuthSearchParams }) {
  const planId = await readPlan(searchParams);
  return <SignupIntro planName={planId ? PLANS[planId].name : undefined} />;
}

export function SignupIntro({ planName }: { planName?: string }) {
  return (
    <AuthIntro>
      {planName ? (
        <>
          You picked the <strong>{planName}</strong> plan.{" "}
        </>
      ) : null}
      Connect your MT4 or MT5 accounts after this step.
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
