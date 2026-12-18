import Link from "next/link";
import type { ReactNode } from "react";
import { buttonClass } from "@/components/ui/Button";
import { PLANS } from "@/lib/domain/plans";
import { formatMoney } from "@/lib/format";
import { ROUTES } from "@/lib/routes";
import s from "./AnalyticsOffer.module.css";

const POINTS = [
  "Total R, win rate and biggest drop",
  "Risk per trade, on every account",
  "The R:R you planned against the R:R you got",
  "Results by symbol, direction and day",
  "Your own notes on every trade",
];

// The example's running total (the design's sample journal, 30 days, live accounts), in a 100 × 150 box.
const RUN =
  "M0.0 129.7 L4.17 111.6 L8.33 124.5 L12.5 111.9 L16.67 124.6 L20.83 133.2 L25.0 146.0 L29.17 133.8 L33.33 103.6 L37.5 116.5 L41.67 79.6 L45.83 92.4 L50.0 105.2 L54.17 118.0 L58.33 100.0 L62.5 67.4 L66.67 41.5 L70.83 54.4 L75.0 67.3 L79.17 36.5 L83.33 4.0 L87.5 16.8 L91.67 29.6 L95.83 42.5 L100.0 30.6";

/**
 * History › Analytics on the free trial and Pro (design canvas, AnalyticsOffer and
 * PhoneAnalyticsOffer): what Premium's journal holds, with an example drawn from sample trades.
 */
export function AnalyticsOffer({ accountsUsed, header }: { accountsUsed: number; header: ReactNode }) {
  const price = PLANS.premium.pricePerAccount ?? 0;
  const perAccount = `${formatMoney(price, "USD", 0)} per connected account a month.`;
  const total =
    accountsUsed > 0
      ? ` With your ${accountsUsed} ${accountsUsed === 1 ? "account" : "accounts"} that’s ${formatMoney(price * accountsUsed, "USD", 0)}.`
      : "";

  return (
    <div className={s.page}>
      {header}
      <section aria-labelledby="offer-title" className={s.offer}>
        <div className={s.pitch}>
          <div className={s.intro}>
            <h2 id="offer-title" className={s.title}>
              A trading journal that fills itself in
            </h2>
            <p className={s.lead}>On Premium, Trill records how each trade you placed with it ended, and adds up the results.</p>
          </div>
          <ul className={s.points}>
            {POINTS.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <div className={s.action}>
            <Link href={ROUTES.settingsPlan} className={buttonClass("primary", s.cta)}>
              See Premium
            </Link>
            <p className={s.price}>
              {perAccount}
              {total}
            </p>
          </div>
        </div>
        <div
          role="img"
          aria-label="Example: total R of +7.9R from 24 closed trades, 46% won, with a line of the running total. XAUUSD made +5.9R and EURUSD made −3.1R."
          className={s.example}
        >
          <span className={s.exampleTag}>Example</span>
          <div className={s.exampleTotal}>
            <span className={s.exampleLabel}>Total R</span>
            <span className={s.exampleFigure}>+7.9R</span>
            <span className={s.exampleLabel}>24 closed trades in 30 days, 46% won</span>
            <svg aria-hidden="true" viewBox="0 0 100 150" preserveAspectRatio="none" className={s.exampleLine}>
              <path d="M0 129.7 L100 129.7" className={s.exampleZero} vectorEffect="non-scaling-stroke" />
              <path d={`${RUN} L100 129.7 Z`} className={s.exampleArea} />
              <path d={RUN} className={s.exampleStroke} vectorEffect="non-scaling-stroke" />
            </svg>
          </div>
          <div className={s.exampleRows}>
            <span className={s.exampleRow}>
              <span className={s.exampleSymbol}>
                XAUUSD <span className={s.exampleCount}>11 trades</span>
              </span>
              <span className={s.exampleWon}>+5.9R</span>
            </span>
            <span className={s.exampleRow}>
              <span className={s.exampleSymbol}>
                EURUSD <span className={s.exampleCount}>3 trades</span>
              </span>
              <span className={s.exampleLost}>−3.1R</span>
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
