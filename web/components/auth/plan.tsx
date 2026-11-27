import { DEFAULT_PLAN_ID, PLANS, isPlanId, type PlanId } from "@/lib/domain/plans";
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
 * Sign-up intro naming the plan: the one picked on the pricing section (?plan=pro), or the
 * Free plan when none was picked (nav "Get started", pricing's closing CTA). Reading search
 * params is request-time data, so pages render this inside <Suspense> with SignupIntro as fallback.
 */
export async function SignupIntroWithPlan({ searchParams }: { searchParams: AuthSearchParams }) {
  const planId = await readPlan(searchParams);
  return <SignupIntro plan={planId ? { id: planId, picked: true } : { id: DEFAULT_PLAN_ID, picked: false }} />;
}

/** Without `plan` (the prerendered fallback) it leaves the plan out rather than guess. */
export function SignupIntro({ plan }: { plan?: { id: PlanId; picked: boolean } }) {
  const name = plan ? PLANS[plan.id].name : null;
  return (
    <AuthIntro>
      {name && plan?.picked ? (
        <>
          You picked the <strong>{name}</strong> plan.{" "}
        </>
      ) : name ? (
        <>
          You&apos;re starting on the <strong>{name}</strong> plan.{" "}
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
