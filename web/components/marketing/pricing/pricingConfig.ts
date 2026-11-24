import type { PlanId } from "@/lib/domain/plans";

/**
 * How the pricing section presents the plans. The plans themselves (names, limits, prices)
 * are product facts in lib/domain/plans.ts.
 */
export const pricingConfig = {
  currency: "USD",
  billing: {
    monthly: true,
    annualToggle: false,
  },
  /** The plan card that gets the accent and the highlight label. */
  highlight: "pro" satisfies PlanId,
  /** Free shows "forever" under its price while plan limits are enforced. */
  limitsEnforced: true,
  /** Optional FAQ entries. */
  faq: {
    signalDefinition: true,
    planChanges: false,
  },
} as const;

export const PRICING_CONTENT = {
  section: {
    eyebrow: "Pricing",
    heading: [
      { text: "Start free. ", muted: false },
      { text: "Upgrade when you add accounts.", muted: true },
    ],
    introduction:
      "Every plan includes the full flow: paste a chart, check the numbers, choose accounts, execute. Plans differ only by how many accounts you connect and how many signals you send.",
  },
  plans: {
    free: {
      description: "Try the full flow on a couple of accounts.",
      cta: "Get started",
    },
    pro: {
      description: "For traders running several accounts.",
      cta: "Get Pro",
      highlightLabel: "Best for multiple accounts",
    },
    premium: {
      description: "For traders with no limits to plan around.",
      cta: "Get Premium",
    },
  },
  price: {
    comingSoon: "Pricing coming soon",
    forever: "forever",
    perMonth: "per month",
    waitlistCta: "Join the waitlist",
  },
  features: {
    connectUpTo: "Connect up to {count} accounts",
    unlimitedAccounts: "Unlimited accounts",
    signals: "{count} signals",
    signalsUpTo: "Up to {count} signals",
    signalsPer: "per {period}",
    unlimitedSignals: "Unlimited signals",
    tabsAndUpload: "Long and Short tabs, paste or upload",
    editableNumbers: "Editable numbers before you execute",
    accountRisk: "Per-account risk settings",
    executionAnalytics: "Execution history and analytics",
    notIncluded: "Not included",
    everythingIn: "Everything in {plan}",
  },
  table: {
    caption: "Compare plans",
    connectedAccounts: "Connected accounts",
    signals: "Signals",
    tabsAndUpload: "Long and Short tabs, paste or upload",
    editableSelection: "Editable numbers and account selection",
    accountRisk: "Per-account risk settings",
    skippedAccounts: "Skip reasons",
    executionAnalytics: "Execution history and analytics",
    included: "Included",
    unlimited: "Unlimited",
  },
  faq: {
    heading: "Frequently asked questions",
    signalDefinition: {
      question: "What counts as a signal?",
      answer: "A signal is the analysis done by the user.",
    },
    limit: {
      question: "What happens when I reach my limit?",
      answer:
        "You will see a message with the option to upgrade. Nothing is sent to your accounts when a limit is reached.",
    },
    planChanges: {
      question: "Can I change plans later?",
      answer: "Yes. You can move between plans from your account settings.",
    },
    brokerPassword: {
      questionStart: "Does ",
      questionEnd: " hold my broker password?",
      answerStart:
        "No. Your broker password goes to MetaApi, which connects your MT4 or MT5 account. ",
      answerEnd: " stores only the connection ID.",
    },
    money: {
      questionStart: "Do I need to trust ",
      questionEnd: " with my money?",
      answerStart:
        " never holds your funds. It places orders on your own accounts, and you confirm every trade before it is sent.",
    },
    advice: {
      question: "Is this financial advice?",
      answerStart: "No. ",
      answerEnd:
        " is an execution tool. Trading involves risk, and you are responsible for every trade you confirm.",
    },
  },
  closing: {
    heading: "Ready to paste your first chart?",
    cta: "Get started",
  },
  accessibility: {
    actionWithPlan: "{action} with {plan}",
    pricingTableScroll: "Plan comparison table",
    carousel: "Pricing plans",
    carouselControls: "Choose a plan to view",
    showPlan: "Show {plan} plan",
    openQuestion: "Expand answer: {question}",
    closeQuestion: "Collapse answer: {question}",
  },
} as const;

