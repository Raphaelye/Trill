import Link from "next/link";
import { BRAND_NAME } from "@/lib/brand";
import { TRIAL_ACCOUNT_KEPT_DAYS } from "@/lib/domain/trial";
import { ROUTES } from "@/lib/routes";
import type { LegalSection } from "./LegalPage";

/** Draft from PRD §6.2, §10 and §12. Bracketed <mark> gaps must be completed with legal counsel. */
export const PRIVACY = {
  title: "Privacy Policy",
  summary: `What ${BRAND_NAME} keeps, what it never keeps, and why. Your broker password never reaches our systems.`,
  updated: "24 November 2026",
  sections: [
    {
      id: "collect",
      heading: "What we collect",
      body: (
        <ul>
          <li><strong>Your login:</strong> email address, name, sign-in method (email or Google) and whether two-factor authentication is on.</li>
          <li><strong>Connected accounts:</strong> the label you give each account, broker, server, platform (MT4 or MT5), the MetaApi account ID, and your risk settings and symbol mappings.</li>
          <li><strong>Signals:</strong> the chart images you upload or paste, the values read from them, any edits you make, and the direction and accounts you chose.</li>
          <li><strong>Executions:</strong> order type, lot size, risk amount, status, broker order ID, fill price and any error, for each account.</li>
          <li><strong>Security records:</strong> an audit log of confirmations, edits and settings changes, with the IP address they came from.</li>
        </ul>
      ),
    },
    {
      id: "never",
      heading: "What we never keep",
      body: (
        <>
          <p>
            <strong>Your broker password.</strong> When you connect an account, the password goes
            straight to MetaApi, which connects to your broker. {BRAND_NAME} stores only the MetaApi
            account ID. MetaTrader needs the master (trading) password to place orders; an investor
            password is read-only.
          </p>
          <p>
            <strong>Your money.</strong> {BRAND_NAME} never holds funds. Orders are placed on your own
            accounts at your own broker.
          </p>
        </>
      ),
    },
    {
      id: "use",
      heading: "How we use it",
      body: (
        <ul>
          <li>To read the levels from your chart images and place the orders you confirm.</li>
          <li>To show your history, results and the reason an account was skipped.</li>
          <li>To keep the service safe: preventing duplicate orders, rate limiting, and investigating problems.</li>
          <li>To improve image reading, by measuring how often read values are edited.</li>
        </ul>
      ),
    },
    {
      id: "providers",
      heading: "Who processes it for us",
      body: (
        <>
          <p>
            MetaApi (broker connection and order placement), an AI vision provider (reading chart
            images), and our hosting, database and storage providers. Google, if you sign in with Google.
          </p>
          <p>
            Named providers and where they process data: <mark>[to be completed]</mark>.
          </p>
        </>
      ),
    },
    {
      id: "security",
      heading: "How we protect it",
      body: (
        <p>
          Data is encrypted in transit and at rest. Chart images are private and are only shown
          through short-lived signed links. Every request is checked on the server, so one user can
          never reach another user&apos;s accounts or signals.
        </p>
      ),
    },
    {
      id: "retention",
      heading: "Keeping and deleting data",
      body: (
        <>
          <p>
            When you delete a connected account, we remove it from MetaApi and from our records. We do the same
            {TRIAL_ACCOUNT_KEPT_DAYS} days after a free trial ends, if you haven&apos;t chosen a paid plan, and
            for a trial account that hasn&apos;t connected {TRIAL_ACCOUNT_KEPT_DAYS} days after you added it. Your
            past signals are kept, with that account shown only by its label. We also keep a code made from
            the account&apos;s login and server, so that each trading account gets only one free trial. The code
            doesn&apos;t show the login itself.
          </p>
          <p>
            Retention periods and deleting your whole {BRAND_NAME} account: <mark>[to be completed]</mark>.
          </p>
        </>
      ),
    },
    {
      id: "rights",
      heading: "Your rights and contact",
      body: (
        <p>
          Depending on where you live, you can ask to access, correct, export or delete your data:{" "}
          <mark>[rights by jurisdiction and contact email to be completed]</mark>. The rules for using{" "}
          {BRAND_NAME} are in the <Link href={ROUTES.terms}>Terms of Service</Link>.
        </p>
      ),
    },
  ] satisfies LegalSection[],
};
