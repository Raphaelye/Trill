import Link from "next/link";
import { BRAND_NAME } from "@/lib/brand";
import { PLAN_IDS, PLANS } from "@/lib/domain/plans";
import { TRIAL_ACCOUNT_KEPT_DAYS, TRIAL_DAYS } from "@/lib/domain/trial";
import { ROUTES } from "@/lib/routes";
import type { LegalSection } from "./LegalPage";

/** Draft from PRD §13. Bracketed <mark> gaps must be completed with legal counsel. */
export const TERMS = {
  title: "Terms of Service",
  summary: `${BRAND_NAME} places the trades you confirm on your own MetaTrader accounts. It does not give advice, send signals or manage anyone else's money.`,
  updated: "24 November 2026",
  sections: [
    {
      id: "service",
      heading: `What ${BRAND_NAME} is`,
      body: (
        <>
          <p>
            {BRAND_NAME} is an execution tool. You upload or paste a chart image, check the levels it
            reads, choose which of your connected MT4 or MT5 accounts should trade, and confirm.{" "}
            {BRAND_NAME} then places the orders on those accounts using each account&apos;s own risk
            settings.
          </p>
          <p>
            {BRAND_NAME} works only with accounts you own or are authorised to trade. It does not offer
            copy trading, does not trade for other people, and never holds your funds.
          </p>
        </>
      ),
    },
    {
      id: "not-advice",
      heading: "Not financial advice",
      body: (
        <>
          <p>
            Nothing in {BRAND_NAME} is financial, investment or trading advice. {BRAND_NAME} does not
            judge whether a setup is a good trade. The direction, levels and accounts are your choices.
          </p>
          <p>
            <strong>Risk warning.</strong> Trading foreign exchange, metals, indices and other CFDs on
            margin carries a high level of risk and may not be suitable for everyone. You can lose some
            or all of the money in your trading accounts. Start on a demo account.
          </p>
        </>
      ),
    },
    {
      id: "your-responsibilities",
      heading: "Your responsibilities",
      body: (
        <ul>
          <li>You are responsible for every trade you confirm, including the direction, Entry, stop loss, take profit and the accounts selected.</li>
          <li>Check the levels read from your image before you execute. Image reading can make mistakes, which is why every value stays editable and a final confirmation is required.</li>
          <li>Keep your risk settings, symbol mappings and plan limits up to date for each account.</li>
          <li>Only connect accounts you are allowed to trade, and keep your {BRAND_NAME} login secure. We strongly recommend turning on two-factor authentication.</li>
        </ul>
      ),
    },
    {
      id: "execution",
      heading: "How orders are placed",
      body: (
        <>
          <p>
            Orders are sent through MetaApi to your broker. Prices, fills, slippage, rejections and
            market hours are controlled by your broker and the market, not by {BRAND_NAME}. We
            don&apos;t guarantee that an order is filled, or filled at the price you expected.
          </p>
          <p>
            An account can be skipped when it is offline, over its daily loss limit, below the minimum
            lot size, or fails another check. {BRAND_NAME} shows the reason and never raises your risk
            to make a trade fit. You can pause all execution at any time.
          </p>
        </>
      ),
    },
    {
      id: "plans",
      heading: "Plans and limits",
      body: (
        <>
          <p>
            {PLAN_IDS.map((id, index) => (
              <span key={id}>
                {index > 0 && (index === PLAN_IDS.length - 1 ? " and " : ", ")}
                {PLANS[id].name}
              </span>
            ))}{" "}
            plans differ by how many accounts you can connect, how many signals you can send, and
            when your accounts stay connected. Paid plans are billed per connected
            account. When you reach a limit, nothing is sent to your accounts.
          </p>
          <p>
            The free trial lasts {TRIAL_DAYS} days from when your trading account first connects, and needs no
            payment details. When it ends, we disconnect your account and you can&apos;t send new signals until you
            choose a paid plan. If you haven&apos;t chosen one {TRIAL_ACCOUNT_KEPT_DAYS} days later, we remove the
            account from {BRAND_NAME}. We also remove a trial account that hasn&apos;t connected
            {" "}{TRIAL_ACCOUNT_KEPT_DAYS} days after you added it. Orders and positions already at your broker stay there, and stay yours to
            manage.
            Each person and each trading account can have one free trial.
          </p>
          <p>
            Prices, billing and refunds: <mark>[to be completed before paid plans launch]</mark>.
          </p>
        </>
      ),
    },
    {
      id: "third-parties",
      heading: "Other services",
      body: (
        <p>
          {BRAND_NAME} relies on MetaApi to connect to MetaTrader, and on your broker to execute orders.
          {" "}{BRAND_NAME} is not affiliated with TradingView, MetaQuotes, MetaApi or any broker. Their
          own terms apply to your use of them.
        </p>
      ),
    },
    {
      id: "acceptable-use",
      heading: "Acceptable use",
      body: (
        <p>
          Don&apos;t use {BRAND_NAME} to trade accounts you are not authorised to use, to manage
          third-party money, to overload the service, or to get around plan limits or rate limits.
          We may suspend accounts that do.
        </p>
      ),
    },
    {
      id: "liability",
      heading: "Liability",
      body: (
        <p>
          Limitation of liability, indemnity and governing law: <mark>[to be completed with legal counsel]</mark>.
        </p>
      ),
    },
    {
      id: "changes",
      heading: "Changes and contact",
      body: (
        <p>
          We&apos;ll tell you before material changes to these terms take effect. How we handle your
          data is in the <Link href={ROUTES.privacy}>Privacy Policy</Link>. Contact:{" "}
          <mark>[support email]</mark>.
        </p>
      ),
    },
  ] satisfies LegalSection[],
};
