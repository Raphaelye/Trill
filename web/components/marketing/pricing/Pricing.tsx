"use client";

import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { BRAND_NAME } from "@/lib/brand";
import { UNUSED_STOP_DAYS } from "@/lib/domain/hosting";
import {
  MONTHS_CHARGED_PER_YEAR,
  PLAN_IDS,
  PLANS,
  pricePerAccountFor,
  type BillingInterval,
  type PlanId,
  type PlanFeature as PlanFeatureId,
  type PlanLimit,
  type SignalPeriod,
} from "@/lib/domain/plans";
import { TRIAL_ACCOUNT_KEPT_DAYS, TRIAL_DAYS } from "@/lib/domain/trial";
import { authHref } from "@/lib/routes";
import { PRICING_CONTENT, pricingConfig } from "./pricingConfig";
import s from "./Pricing.module.css";

type FeatureRow = {
  kind: "feature";
  feature: PlanFeatureId;
  label: string;
};

type LimitRow = { kind: "accounts"; label: string } | { kind: "signals"; label: string };

/** Ticked where the plan keeps accounts running at those times (Plan.connection). */
type ConnectionRow = {
  kind: "connection";
  when: ConnectedWhen;
  label: string;
};

type ConnectedWhen = "marketHours" | "weekends";

type ComparisonRow = LimitRow | ConnectionRow | FeatureRow;

const COMPARISON_ROWS: readonly ComparisonRow[] = [
  { kind: "accounts", label: PRICING_CONTENT.table.connectedAccounts },
  { kind: "signals", label: PRICING_CONTENT.table.signals },
  { kind: "connection", when: "marketHours", label: PRICING_CONTENT.table.connectedInMarketHours },
  { kind: "connection", when: "weekends", label: PRICING_CONTENT.table.connectedAtWeekends },
  { kind: "feature", feature: "core", label: PRICING_CONTENT.table.tabsAndUpload },
  { kind: "feature", feature: "core", label: PRICING_CONTENT.table.editableSelection },
  { kind: "feature", feature: "core", label: PRICING_CONTENT.table.accountRisk },
  { kind: "feature", feature: "core", label: PRICING_CONTENT.table.skippedAccounts },
  { kind: "feature", feature: "core", label: PRICING_CONTENT.table.executionHistory },
  {
    kind: "feature",
    feature: "tradeAnalytics",
    label: PRICING_CONTENT.table.tradeAnalytics,
  },
];

const CURRENCY_FORMATTER = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: pricingConfig.currency,
  maximumFractionDigits: 0,
});

function formatAccountLimit(limit: PlanLimit): string {
  if (limit === "unlimited") return PRICING_CONTENT.features.unlimitedAccounts;
  if (limit === 1) return PRICING_CONTENT.features.connectOne;
  return PRICING_CONTENT.features.connectUpTo.replace("{count}", String(limit));
}

function planHasFeature(planId: PlanId, feature: PlanFeatureId): boolean {
  const includedFeatures: readonly PlanFeatureId[] = PLANS[planId].features;
  return includedFeatures.includes(feature);
}

function staysConnected(planId: PlanId, when: ConnectedWhen): boolean {
  const { connection } = PLANS[planId];
  return connection === "always-on" || (when === "marketHours" && connection === "trading-week");
}

function formatSignalLimit(
  limit: PlanLimit,
  period: SignalPeriod,
): string {
  if (limit === "unlimited") return PRICING_CONTENT.features.unlimitedSignals;
  const count = PRICING_CONTENT.features.signalsUpTo.replace("{count}", String(limit));
  return period && period !== "trial"
    ? `${count} ${PRICING_CONTENT.features.signalsPer.replace("{period}", period)}`
    : count;
}

/**
 * A card's benefit list. Pro lists its limits and everything it does. The trial and Premium start
 * with "Everything in Pro", then only what differs: their own limits, and weekends and
 * analytics on Premium.
 */
function getPlanFeatures(planId: PlanId): string[] {
  const plan = PLANS[planId];
  const limits = [
    formatAccountLimit(plan.limits.accounts),
    formatSignalLimit(plan.limits.signals, plan.limits.signalPeriod),
  ];

  if (planId === "pro") {
    return [
      ...limits,
      PRICING_CONTENT.features.connectedInMarketHours,
      PRICING_CONTENT.features.tabsAndUpload,
      PRICING_CONTENT.features.editableNumbers,
      PRICING_CONTENT.features.accountRisk,
      PRICING_CONTENT.features.executionHistory,
    ];
  }
  const features = [PRICING_CONTENT.features.everythingIn.replace("{plan}", PLANS.pro.name), ...limits];
  if (staysConnected(planId, "weekends")) features.push(PRICING_CONTENT.features.connectedAtWeekends);
  if (planHasFeature(planId, "tradeAnalytics")) features.push(PRICING_CONTENT.features.tradeAnalytics);
  return features;
}

function formatTableLimit(planId: PlanId, kind: LimitRow["kind"]): string {
  const { limits } = PLANS[planId];
  if (kind === "accounts") {
    return limits.accounts === "unlimited"
      ? PRICING_CONTENT.table.unlimited
      : String(limits.accounts);
  }
  if (limits.signals === "unlimited") return PRICING_CONTENT.table.unlimited;
  const count = String(limits.signals);
  if (limits.signalPeriod === "trial") return `${count} ${PRICING_CONTENT.features.signalsInTrial}`;
  return limits.signalPeriod
    ? `${count} ${PRICING_CONTENT.features.signalsPer.replace("{period}", limits.signalPeriod)}`
    : count;
}

function template(text: string, values: Record<string, string>): string {
  return Object.entries(values).reduce(
    (result, [key, value]) => result.replaceAll(`{${key}}`, value),
    text,
  );
}

function getCenteredPlan(track: HTMLElement): PlanId | null {
  if (window.matchMedia("(min-width: 651px)").matches) return null;
  const closest = Array.from(track.querySelectorAll<HTMLElement>("[data-pricing-slide]"))
    .map((card) => ({
      id: card.dataset.pricingSlide,
      distance: Math.abs(card.offsetLeft - track.scrollLeft),
    }))
    .sort((a, b) => a.distance - b.distance)[0]?.id;
  return PLAN_IDS.find((planId) => planId === closest) ?? null;
}

function PricingCard({ planId, interval }: { planId: PlanId; interval: BillingInterval }) {
  const plan = PLANS[planId];
  const copy = PRICING_CONTENT.plans[planId];
  const price = pricePerAccountFor(plan, interval);
  const isWaitlist = price === null;
  const ariaLabel = template(PRICING_CONTENT.accessibility.actionWithPlan, {
    action: isWaitlist ? PRICING_CONTENT.price.waitlistCta : copy.cta,
    plan: plan.name,
  });
  const planFeatures = getPlanFeatures(planId);
  const highlighted = pricingConfig.highlight === planId;

  return (
    <article
      className={`${s.card} ${highlighted ? s.highlighted : ""}`}
      data-pricing-card=""
      data-pricing-slide={planId}
      aria-labelledby={`pricing-plan-${planId}`}
      aria-roledescription="slide"
    >
      <header className={s.cardHeader}>
        <h3 id={`pricing-plan-${planId}`}>{plan.name}</h3>
        {highlighted && (
          <span className={s.highlightLabel}>{PRICING_CONTENT.plans.pro.highlightLabel}</span>
        )}
      </header>
      <p className={s.description}>{copy.description}</p>
      <div className={s.price} aria-live="polite">
        {isWaitlist ? (
          <p className={s.comingSoon}>{PRICING_CONTENT.price.comingSoon}</p>
        ) : (
          <>
            <p className={s.priceAmount}>{CURRENCY_FORMATTER.format(price)}</p>
            <p className={s.priceNote}>
              {planId === "trial"
                ? template(PRICING_CONTENT.price.trial, { days: String(TRIAL_DAYS) })
                : PRICING_CONTENT.price.perAccount[interval]}
            </p>
          </>
        )}
      </div>
      <Link
        className={`${s.cta} ${highlighted ? s.primaryCta : ""}`}
        href={authHref("signup", planId)}
        aria-label={ariaLabel}
      >
        {isWaitlist ? PRICING_CONTENT.price.waitlistCta : copy.cta}
      </Link>
      <div className={s.divider} aria-hidden="true" />
      {/* No ticks here: every line of a plan's list is included, so a tick on each says nothing.
          The comparison table below keeps them, where a tick stands against a dash. */}
      <ul className={s.featureList}>
        {planFeatures.map((feature, index) => (
          <li key={feature} data-lead={planId !== "pro" && index === 0 ? "" : undefined}>
            {feature}
          </li>
        ))}
      </ul>
    </article>
  );
}

const BILLING_OPTIONS: ReadonlyArray<{ value: BillingInterval; label: string }> = [
  { value: "month", label: PRICING_CONTENT.billing.month },
  { value: "year", label: PRICING_CONTENT.billing.year },
];

/**
 * Monthly | Yearly segmented control, built like the hero's Long | Short toggle: real buttons
 * with aria-pressed, and a cyan indicator that slides on the same spring. The cards' price
 * blocks are aria-live, so the new prices are announced.
 */
function BillingToggle({
  interval,
  onChange,
}: {
  interval: BillingInterval;
  onChange: (interval: BillingInterval) => void;
}) {
  return (
    <div className={s.billing}>
      <div
        className={s.billingTrack}
        role="group"
        aria-label={PRICING_CONTENT.billing.label}
        data-active={interval}
      >
        <span className={s.billingIndicator} aria-hidden="true" />
        {BILLING_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={s.billingOption}
            aria-pressed={interval === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
      <span className={s.billingSaving}>
        {template(PRICING_CONTENT.billing.yearlySaving, {
          count: String(12 - MONTHS_CHARGED_PER_YEAR),
        })}
      </span>
    </div>
  );
}

function CheckIcon() {
  return (
    <svg
      className={s.check}
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <path d="m4.5 10.3 3.6 3.5 7.4-7.6" />
    </svg>
  );
}

function ComparisonTable() {
  return (
    <div className={s.tableScroller} role="region" aria-label={PRICING_CONTENT.accessibility.pricingTableScroll} tabIndex={0}>
      <table className={s.comparison}>
        <caption>{PRICING_CONTENT.table.caption}</caption>
        <thead>
          <tr>
            <th scope="col" />
            {PLAN_IDS.map((id) => (
              <th scope="col" key={id}>{PLANS[id].name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {COMPARISON_ROWS.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}</th>
              {PLAN_IDS.map((id) => {
                if (row.kind === "accounts" || row.kind === "signals") {
                  return <td key={id}>{formatTableLimit(id, row.kind)}</td>;
                }
                const included =
                  row.kind === "feature" ? planHasFeature(id, row.feature) : staysConnected(id, row.when);
                return (
                  <td key={id} className={included ? s.includedCell : undefined}>
                    {included ? (
                      <span className={s.includedMark}>
                        <CheckIcon />
                        <span className="sr-only">{PRICING_CONTENT.table.included}</span>
                      </span>
                    ) : (
                      PRICING_CONTENT.features.notIncluded
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type FaqItem = {
  id: string;
  question: string;
  answer: string;
};

function getFaqItems(): FaqItem[] {
  const items: FaqItem[] = [];
  if (pricingConfig.faq.signalDefinition) {
    items.push({
      id: "signal-definition",
      question: PRICING_CONTENT.faq.signalDefinition.question,
      answer: PRICING_CONTENT.faq.signalDefinition.answer,
    });
  }
  items.push(
    {
      id: "limit",
      question: PRICING_CONTENT.faq.limit.question,
      answer: PRICING_CONTENT.faq.limit.answer,
    },
    {
      id: "trial",
      question: PRICING_CONTENT.faq.trial.question,
      answer: template(PRICING_CONTENT.faq.trial.answer, {
        days: String(TRIAL_DAYS),
        signals: String(PLANS.trial.limits.signals),
        kept: String(TRIAL_ACCOUNT_KEPT_DAYS),
      }),
    },
    {
      id: "per-account",
      question: PRICING_CONTENT.faq.perAccount.question,
      answer: PRICING_CONTENT.faq.perAccount.answer,
    },
    {
      id: "connection",
      question: PRICING_CONTENT.faq.connection.question,
      answer: template(PRICING_CONTENT.faq.connection.answer, {
        days: String(UNUSED_STOP_DAYS),
      }),
    },
    ...(pricingConfig.billing.yearlyToggle
      ? [
          {
            id: "yearly",
            question: PRICING_CONTENT.faq.yearly.question,
            answer: template(PRICING_CONTENT.faq.yearly.answer, {
              months: String(MONTHS_CHARGED_PER_YEAR),
            }),
          },
        ]
      : []),
    {
      id: "broker-password",
      question: `${PRICING_CONTENT.faq.brokerPassword.questionStart}${BRAND_NAME}${PRICING_CONTENT.faq.brokerPassword.questionEnd}`,
      answer: `${PRICING_CONTENT.faq.brokerPassword.answerStart}${BRAND_NAME}${PRICING_CONTENT.faq.brokerPassword.answerEnd}`,
    },
    {
      id: "money",
      question: `${PRICING_CONTENT.faq.money.questionStart}${BRAND_NAME}${PRICING_CONTENT.faq.money.questionEnd}`,
      answer: `${BRAND_NAME}${PRICING_CONTENT.faq.money.answerStart}`,
    },
    {
      id: "advice",
      question: PRICING_CONTENT.faq.advice.question,
      answer: `${PRICING_CONTENT.faq.advice.answerStart}${BRAND_NAME}${PRICING_CONTENT.faq.advice.answerEnd}`,
    },
  );
  if (pricingConfig.faq.planChanges) {
    items.splice(2, 0, {
      id: "plan-changes",
      question: PRICING_CONTENT.faq.planChanges.question,
      answer: PRICING_CONTENT.faq.planChanges.answer,
    });
  }
  return items;
}

function Faq() {
  const id = useId();
  const [openItems, setOpenItems] = useState<ReadonlySet<string>>(() => new Set());
  const items = getFaqItems();

  function toggle(itemId: string) {
    setOpenItems((current) => {
      const next = new Set(current);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  }

  return (
    <section className={s.faq} aria-labelledby="pricing-faq-title">
      <h3 id="pricing-faq-title">{PRICING_CONTENT.faq.heading}</h3>
      <div className={s.questions}>
        {items.map((item) => {
          const expanded = openItems.has(item.id);
          const buttonId = `${id}-${item.id}-button`;
          const panelId = `${id}-${item.id}-panel`;
          return (
            <article className={s.question} key={item.id}>
              <h4>
                <button
                  id={buttonId}
                  className={s.questionButton}
                  type="button"
                  aria-expanded={expanded}
                  aria-controls={panelId}
                  aria-label={template(
                    expanded
                      ? PRICING_CONTENT.accessibility.closeQuestion
                      : PRICING_CONTENT.accessibility.openQuestion,
                    { question: item.question },
                  )}
                  onClick={() => toggle(item.id)}
                >
                  <span>{item.question}</span>
                  <span className={s.plus} aria-hidden="true" data-expanded={expanded || undefined} />
                </button>
              </h4>
              <div
                id={panelId}
                className={s.answer}
                data-expanded={expanded || undefined}
                aria-hidden={!expanded}
                role="region"
                aria-labelledby={buttonId}
              >
                <div className={s.answerInner}>
                  <p>{item.answer}</p>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function Pricing() {
  const rootRef = useRef<HTMLElement>(null);
  const cardsRef = useRef<HTMLDivElement>(null);
  const [activePlan, setActivePlan] = useState<PlanId>("trial");
  const [billingInterval, setBillingInterval] = useState<BillingInterval>(
    pricingConfig.billing.defaultInterval,
  );

  function showPlan(planId: PlanId) {
    const track = cardsRef.current;
    const card = track?.querySelector<HTMLElement>(`[data-pricing-slide="${planId}"]`);
    if (!track || !card) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollTo({
      left: card.offsetLeft,
      behavior: reduceMotion ? "instant" : "smooth",
    });
    setActivePlan(planId);
  }

  // The cards rise in as they scroll into view. Each card's entrance is armed only as it comes
  // within about half a screen below the viewport, never while it is already on screen, and is
  // disarmed again if the visitor turns back before it arrives. So a card is hidden only while the
  // visitor is heading toward it: a jump to it, a full-page capture or print never meets a blank row.
  useEffect(() => {
    const root = rootRef.current;
    const cards = root?.querySelectorAll<HTMLElement>("[data-pricing-card]");
    if (
      !root ||
      !cards?.length ||
      !("IntersectionObserver" in window) ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const reveal = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const card = entry.target as HTMLElement;
          delete card.dataset.pending;
          card.dataset.entered = "";
          reveal.unobserve(card);
          arm.unobserve(card);
        }
      },
      { threshold: 0.3 },
    );
    const arm = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const card = entry.target as HTMLElement;
          const pending = card.dataset.pending !== undefined;
          if (entry.isIntersecting && !pending) {
            // Already on screen: leave it as it is.
            if (card.getBoundingClientRect().top < window.innerHeight) {
              arm.unobserve(card);
              continue;
            }
            card.dataset.pending = "";
            reveal.observe(card);
          } else if (!entry.isIntersecting && pending) {
            // Turned back (or rushed past) before it came into view: show it, re-arm next time.
            delete card.dataset.pending;
            reveal.unobserve(card);
          }
        }
      },
      { rootMargin: "0px 0px 60% 0px" },
    );
    cards.forEach((card, index) => {
      card.style.setProperty("--stagger", `${index * 90}ms`);
      arm.observe(card);
    });
    return () => {
      arm.disconnect();
      reveal.disconnect();
    };
  }, []);

  useEffect(() => {
    const track = cardsRef.current;
    if (!track) return;
    let frame = 0;
    const updateActivePlan = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const selected = getCenteredPlan(track);
        if (selected) setActivePlan(selected);
      });
    };
    track.addEventListener("scroll", updateActivePlan, { passive: true });
    window.addEventListener("resize", updateActivePlan);
    updateActivePlan();
    return () => {
      cancelAnimationFrame(frame);
      track.removeEventListener("scroll", updateActivePlan);
      window.removeEventListener("resize", updateActivePlan);
    };
  }, []);

  return (
    <section
      ref={rootRef}
      id="pricing"
      className={s.pricing}
      aria-labelledby="pricing-title"
      tabIndex={-1}
    >
      <div className={s.stage}>
        <header className={s.heading}>
          <h2 id="pricing-title">
            {PRICING_CONTENT.section.heading.map((part) => (
              <span
                key={part.text}
                className={part.muted ? s.headingMuted : undefined}
              >
                {template(part.text, { days: String(TRIAL_DAYS) })}
              </span>
            ))}
          </h2>
          <p className={s.introduction}>{PRICING_CONTENT.section.introduction}</p>
          {pricingConfig.billing.yearlyToggle && (
            <BillingToggle interval={billingInterval} onChange={setBillingInterval} />
          )}
        </header>
        <div
          ref={cardsRef}
          className={s.cards}
          role="group"
          aria-label={PRICING_CONTENT.accessibility.carousel}
          aria-roledescription="carousel"
          tabIndex={0}
          onKeyDown={(event) => {
            if (window.matchMedia("(min-width: 651px)").matches) return;
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            const currentIndex = PLAN_IDS.indexOf(activePlan);
            const nextIndex =
              event.key === "ArrowRight"
                ? Math.min(currentIndex + 1, PLAN_IDS.length - 1)
                : Math.max(currentIndex - 1, 0);
            showPlan(PLAN_IDS[nextIndex]);
          }}
          onScroll={(event) => {
            const selected = getCenteredPlan(event.currentTarget);
            if (selected) setActivePlan(selected);
          }}
        >
          {PLAN_IDS.map((planId) => (
            <PricingCard key={planId} planId={planId} interval={billingInterval} />
          ))}
        </div>
        {/* Carousel dots, under the cards. Shown only on phones, where the cards swipe. */}
        <div
          className={s.pagination}
          role="group"
          aria-label={PRICING_CONTENT.accessibility.carouselControls}
        >
          {PLAN_IDS.map((planId) => (
            <button
              key={planId}
              className={s.pageButton}
              type="button"
              aria-label={PRICING_CONTENT.accessibility.showPlan.replace(
                "{plan}",
                PLANS[planId].name,
              )}
              aria-pressed={activePlan === planId}
              onClick={() => showPlan(planId)}
            >
              <span aria-hidden="true" />
            </button>
          ))}
        </div>
        <ComparisonTable />
        <Faq />
        <div className={s.closing} id="get-started">
          <h3>{PRICING_CONTENT.closing.heading}</h3>
          <Link href={authHref("signup")} className={s.closingCta} aria-label={PRICING_CONTENT.closing.cta}>
            {PRICING_CONTENT.closing.cta}
          </Link>
        </div>
      </div>
    </section>
  );
}
