import Link from "next/link";
import { trialKeptLine } from "@/lib/app-data/derive";
import type { PlanUsage } from "@/lib/app-data/types";
import { ROUTES } from "@/lib/routes";
import s from "./NewSignalPlate.module.css";

/** In the New signal plate once the free trial is over: what stopped, what didn't, and the way on. */
export function TrialEnded({ plan }: { plan: PlanUsage }) {
  const kept = trialKeptLine(plan);
  return (
    <>
      <p className={s.zoneTitle}>Your free trial has ended</p>
      <p className={s.zoneHint}>
        New signals are off{plan.accountsUsed > 0 && " and your account is disconnected"}. Orders already at your
        broker stay there.{kept && ` ${kept}`}
      </p>
      <Link href={ROUTES.settingsPlan} className={`${s.choose} ${s.chooseLink}`}>
        Choose a plan
      </Link>
    </>
  );
}
