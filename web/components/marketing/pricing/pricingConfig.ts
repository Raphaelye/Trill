import type { BillingInterval, PlanId } from "@/lib/domain/plans";

/**
 * How the pricing section presents the plans. The plans themselves (names, limits, prices)
 * are product facts in lib/domain/plans.ts.
 */
export const pricingConfig = {
  currency: "USD",
  billing: {
    /** Shows the Monthly / Yearly switch. Off means monthly prices only. */
    yearlyToggle: true,
    defaultInterval: "month" satisfies BillingInterval,
  },
  /** The plan card that gets the accent and the highlight label. */
  highlight: "pro" satisfies PlanId,
  /** Optional FAQ entries. */
  faq: {
    signalDefinition: true,
    planChanges: false,
  },
} as const;

export const PRICING_CONTENT = {
  section: {
    heading: [
      { text: "Free for {days} days. ", muted: false },
      { text: "Then pay per account.", muted: true },
    ],
    introduction:
      "Every plan includes the full flow: paste a chart, check the numbers, choose accounts, execute. Paid plans are priced per connected account, so you pay only for the accounts you trade.",
  },
  billing: {
    label: "Billing period",
    month: "Monthly",
    year: "Yearly",
    yearlySaving: "{count} months free",
  },
  plans: {
    trial: {
      description: "Everything in Pro, on one account.",
      cta: "Start free trial",
    },
    pro: {
      description: "For traders running several accounts.",
      cta: "Get Pro",
      highlightLabel: "Best for multiple accounts",
    },
    premium: {
      description: "For traders who want every account ready to execute.",
      cta: "Get Premium",
    },
  },
  price: {
    comingSoon: "Pricing coming soon",
    trial: "for {days} days, no card needed",
    perAccount: {
      month: "per account a month",
      year: "per account a year",
    },
    waitlistCta: "Join the waitlist",
  },
  features: {
    connectOne: "Connect 1 account",
    connectUpTo: "Connect up to {count} accounts",
    unlimitedAccounts: "Unlimited accounts",
    signals: "{count} signals",
    signalsUpTo: "Up to {count} signals",
    signalsPer: "per {period}",
    signalsInTrial: "in total",
    unlimitedSignals: "Unlimited signals",
    tabsAndUpload: "Long and Short tabs, paste or upload",
    editableNumbers: "Editable numbers before you execute",
    accountRisk: "Per-account risk settings",
    executionHistory: "Execution history",
    tradeAnalytics: "Trade analytics and journal",
    connectedInMarketHours: "Accounts stay connected while markets are open",
    connectedAtWeekends: "Accounts stay connected at weekends too",
    notIncluded: "Not included",
    everythingIn: "Everything in {plan}",
  },
  table: {
    caption: "Compare plans",
    connectedAccounts: "Connected accounts",
    signals: "Signals",
    connectedInMarketHours: "Accounts stay connected while markets are open",
    connectedAtWeekends: "Accounts stay connected at weekends",
    tabsAndUpload: "Long and Short tabs, paste or upload",
    editableSelection: "Editable numbers and account selection",
    accountRisk: "Per-account risk settings",
    skippedAccounts: "Skip reasons",
    executionHistory: "Execution history",
    tradeAnalytics: "Trade analytics and journal",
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
    perAccount: {
      question: "Why is pricing per account?",
      answer:
        "Each account you connect runs on MetaApi's servers, which charge for every account. Paying per account means you pay only for the accounts you connect.",
    },
    connection: {
      question: "When are my accounts connected?",
      answer:
        "All the time markets are open, so you can execute straight away. They disconnect at weekends, and after {days} trading days without use until you come back. On Premium they stay connected at weekends too. Connecting can take 10 minutes or more.",
    },
    trial: {
      question: "How does the free trial work?",
      answer:
        "You get everything in Pro on one account for {days} days, with up to {signals} signals. The {days} days start when your account first connects, and you don't need a card. When they end, your account disconnects until you choose a plan, and is removed from Trill after {kept} days without one. Orders already at your broker stay there. Each trading account can have one free trial.",
    },
    yearly: {
      question: "How does yearly billing work?",
      answer:
        "You pay for {months} months and get 12. Yearly prices are per connected account, like monthly ones.",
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

