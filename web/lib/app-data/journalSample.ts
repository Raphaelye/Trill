import type { CloseReason } from "@/lib/domain/trades";
import type { JournalLeg, JournalTrade } from "./journal";

/**
 * The design canvas's sample journal ("History · trade analytics"), for `?sample=` on
 * /history/analytics and for running without a database. The same four sample accounts as
 * sample.ts; IC Markets Raw is the demo. `busy` is three months of trades, `few` the last week
 * only, `none` nothing closed yet.
 */
export type JournalSample = "busy" | "few" | "none";

export function journalSampleFrom(param: string | string[] | undefined): JournalSample | null {
  return param === "busy" || param === "few" || param === "none" ? param : null;
}

const ACCOUNTS = [
  { id: "ftmo", label: "FTMO Challenge", balance: 100_000, isDemo: false },
  { id: "exness", label: "Exness Live", balance: 25_000, isDemo: false },
  { id: "icmarkets", label: "IC Markets Raw", balance: 10_000, isDemo: true },
  { id: "pepperstone", label: "Pepperstone Razor", balance: 5_000, isDemo: false },
] as const;

const DIGITS: Record<string, number> = { XAUUSD: 2, EURUSD: 5, GBPJPY: 3, USDJPY: 3, NAS100: 1 };
const WHY: Record<string, CloseReason> = { T: "take_profit", S: "stop_loss", H: "trader" };
const NOTES: Record<number, string> = {
  0: "Closed before the news. It reached my target an hour later.",
  1: "Entered before the candle closed. Wait for it next time.",
  4: "Waited for the retest, then left it alone.",
};

// One closed trade a line: opened and closed (days ago.minute of the day, UTC), symbol, Long/Short,
// timeframe, entry, stop, target, close, how it closed (Take profit, Stop loss, by Hand), then
// account:risk:result in cents for each account it went to. Newest first.
const ROWS = [
  "2.555,1.860,NAS100,L,1H,18250.0,18180.0,18390.0,18317.5,H,0:49980:47574",
  "6.845,5.520,XAUUSD,L,1H,3902.40,3888.10,3938.15,3888.02,S,0:49348:-51023/1:24674:-25077",
  "8.858,6.964,EURUSD,L,4H,1.08317,1.08076,1.09166,1.08074,S,0:49078:-50211/1:24805:-25561",
  "7.946,6.54,XAUUSD,S,1H,3878.37,3898.64,3824.98,3898.76,S,0:48870:-49915",
  "7.767,7.1078,GBPJPY,S,2H,192.237,192.871,190.584,190.584,T,0:49796:129435/1:24416:63400",
  "8.481,8.1183,XAUUSD,L,1H,3898.69,3885.20,3931.96,3931.96,T,0:49960:122403/1:24971:61468",
  "9.607,8.35,EURUSD,S,1H,1.08405,1.08629,1.08056,1.08631,S,0:49723:-51301",
  "9.962,9.1145,XAUUSD,S,15m,3896.56,3920.43,3824.50,3920.51,S,0:48825:-50230/1:24755:-25310/2:9974:-10222",
  "12.488,12.1299,XAUUSD,S,4H,3888.93,3906.89,3851.63,3851.63,T,0:49418:102261",
  "13.1009,12.324,XAUUSD,L,1H,3853.50,3832.52,3908.36,3908.36,T,0:49308:128219/1:24733:64449/2:9943:25910",
  "14.1045,13.1145,XAUUSD,S,2H,3891.81,3908.18,3851.75,3868.09,H,0:49107:70609",
  "15.476,15.852,XAUUSD,L,1H,3886.01,3873.50,3911.68,3873.39,S,0:49363:-50700/2:9580:-9855/3:4847:-4934",
  "16.541,16.1229,EURUSD,S,4H,1.07978,1.08213,1.07139,1.08214,S,0:49391:-50626",
  "16.803,16.970,NAS100,L,1H,18229.1,18154.9,18495.3,18154.8,S,0:49848:-51307/1:24564:-25013/2:9881:-10102",
  "19.471,19.1261,NAS100,L,1H,18323.9,18267.1,18491.9,18491.9,T,0:49463:145993/2:9456:27856",
  "20.782,19.499,NAS100,L,2H,18360.9,18300.4,18455.9,18300.0,S,0:49441:-50948/2:9559:-9844",
  "21.1049,21.1253,USDJPY,S,2H,151.426,151.840,150.423,150.423,T,0:48992:117877/1:24909:60108/2:9609:23140/3:4742:11462",
  "26.888,26.1293,XAUUSD,S,1H,3847.63,3859.84,3803.71,3835.58,H,0:49189:47627/3:4751:4657",
  "26.995,26.1285,GBPJPY,L,1H,191.619,191.125,192.334,191.124,S,1:24434:-24967/2:9865:-10195",
  "28.1080,27.370,USDJPY,L,4H,152.849,152.336,154.084,152.501,H,0:48820:-33939/2:9962:-6883/3:4852:-3331",
  "28.472,28.1167,XAUUSD,S,1H,3849.75,3860.85,3815.29,3860.86,S,0:49891:-51030/1:24729:-24975/2:9940:-10182/3:4971:-5005",
  "29.1022,28.176,GBPJPY,S,2H,191.459,192.048,190.044,190.860,H,0:48892:49120/2:9961:9947",
  "29.843,29.1394,GBPJPY,L,4H,190.990,190.324,192.955,190.320,S,0:49798:-51493/1:24863:-25238/2:9705:-10078",
  "30.717,29.142,XAUUSD,L,2H,3851.51,3831.63,3880.35,3880.35,T,0:49226:70908/1:24681:35696",
  "33.997,33.1276,XAUUSD,L,4H,3837.97,3815.82,3884.47,3884.47,T,0:49987:104121/1:24591:51628/2:9861:20563/3:4692:9802",
  "34.856,33.0,XAUUSD,L,1H,3836.39,3820.63,3866.87,3866.87,T,0:49560:95265",
  "36.480,36.1000,EURUSD,S,2H,1.09096,1.09309,1.08767,1.09310,S,0:49595:-51034/1:24659:-25168/2:9862:-10215",
  "37.913,36.587,XAUUSD,L,2H,3834.82,3811.07,3880.67,3880.67,T,2:9771:18685",
  "40.500,40.1291,NAS100,L,4H,18262.3,18177.4,18483.4,18331.7,H,0:49057:39274",
  "40.1048,40.1290,NAS100,L,1H,18200.1,18109.5,18391.4,18108.6,S,0:49670:-50815",
  "42.457,42.489,EURUSD,L,15m,1.08738,1.08441,1.09619,1.09270,H,0:48933:87235/1:24911:44487/3:4773:8520",
  "47.759,47.1342,EURUSD,L,1H,1.09435,1.09221,1.09999,1.09221,S,0:49915:-50841/1:24726:-25134/2:9632:-9921",
  "47.622,47.1300,EURUSD,L,1H,1.08813,1.08513,1.09419,1.08709,H,0:49103:-17351/2:9771:-3495/3:4881:-1717",
  "48.577,48.819,XAUUSD,L,15m,3827.82,3810.53,3880.93,3810.48,S,0:49104:-50264",
  "49.430,48.296,EURUSD,L,2H,1.09045,1.08778,1.09855,1.08778,S,0:49273:-50218/1:24848:-25094/3:4776:-4846",
  "49.628,49.1087,EURUSD,L,1H,1.09166,1.08850,1.10234,1.08846,S,0:49615:-51210/1:24797:-25294",
  "50.775,50.1053,EURUSD,S,2H,1.08663,1.08837,1.08209,1.08838,S,0:49131:-50600/2:9664:-9991",
  "51.863,50.209,XAUUSD,S,1H,3798.82,3821.79,3741.63,3741.63,T,0:49978:123938/1:24548:61083",
  "51.632,51.1300,USDJPY,S,1H,152.385,152.924,151.068,152.925,S,0:49614:-50728/1:24447:-24949/2:9679:-9978",
  "54.787,54.1276,EURUSD,S,1H,1.09097,1.09435,1.08222,1.09438,S,0:49381:-51146/1:24793:-25576/2:9559:-9812/3:4965:-5110",
  "54.574,54.944,EURUSD,S,1H,1.09709,1.09987,1.09125,1.09125,T,0:49436:103266/1:24626:51529",
  "57.953,56.823,EURUSD,S,2H,1.09241,1.09490,1.08497,1.09490,S,1:24466:-24982",
  "61.1023,61.1293,XAUUSD,L,4H,3787.87,3775.02,3806.62,3806.62,T,0:49083:71160/1:24818:36067/2:9720:14026",
  "63.736,62.570,XAUUSD,S,2H,3793.49,3805.27,3756.84,3801.30,H,0:49273:-33041/1:24771:-16428/2:9497:-6430",
  "64.845,63.264,USDJPY,L,1H,151.152,150.676,152.577,152.577,T,0:49865:148412",
  "64.540,64.1101,XAUUSD,S,1H,3793.49,3813.20,3751.99,3813.34,S,1:24921:-25263/2:9528:-9921/3:4957:-5049",
  "68.540,68.1300,XAUUSD,L,1H,3780.18,3769.09,3815.40,3815.40,T,0:49658:156886/1:24651:78032/2:9489:29978",
  "70.534,70.1421,EURUSD,L,2H,1.08235,1.07913,1.09042,1.08012,H,0:49041:-34622/1:24404:-17130/2:9761:-6912",
  "71.557,71.737,XAUUSD,L,1H,3763.22,3750.38,3809.42,3809.42,T,1:24839:89347",
  "72.1010,72.1212,USDJPY,S,15m,151.670,152.272,150.755,150.755,T,0:49131:73920/1:24908:37833",
  "75.880,75.1268,XAUUSD,L,1H,3759.46,3741.46,3811.57,3741.34,S,0:49047:-50597/1:24731:-25425/2:9521:-9739/3:4680:-4836",
  "76.747,75.326,EURUSD,L,1H,1.08794,1.08607,1.09190,1.08717,H,0:49762:-21038/1:24826:-10309/3:4732:-1986",
  "76.562,76.692,XAUUSD,L,1H,3767.20,3744.33,3822.12,3822.12,T,0:49711:118733/1:24583:58798",
  "77.665,77.787,GBPJPY,S,1H,192.475,193.154,191.479,191.937,H,0:48955:37908/1:24744:19436",
  "82.1034,82.1291,USDJPY,L,4H,153.088,152.498,154.018,152.747,H,0:49294:-28970/1:24534:-14421/2:9974:-5903",
  "84.646,82.6,USDJPY,S,4H,151.798,152.166,150.871,150.871,T,0:49690:124807/1:24560:61800/2:9868:24671",
  "83.433,83.859,XAUUSD,L,1H,3748.06,3734.34,3790.13,3734.31,S,0:49149:-50234/1:24761:-24935",
  "86.763,85.86,XAUUSD,S,2H,3717.88,3742.40,3666.41,3742.48,S,0:48916:-49622/1:24419:-24842",
  "90.435,90.1413,GBPJPY,L,1H,193.388,192.654,194.898,194.898,T,0:49359:101086/1:24599:50445/2:9799:19992/3:4959:10173",
  "92.907,91.193,XAUUSD,L,1H,3736.80,3723.77,3755.77,3755.77,T,0:49783:71648/1:24648:35685/2:9584:13795/3:4840:6994",
  "93.609,93.853,XAUUSD,L,1H,3731.77,3709.79,3786.94,3709.54,S,0:49518:-50634/1:24749:-25240/2:9437:-9689",
  "97.1047,96.48,XAUUSD,L,1H,3737.93,3717.92,3806.62,3806.62,T,0:49027:167622/2:9949:34065",
  "97.794,97.838,NAS100,L,15m,18776.7,18705.5,18954.1,18704.9,S,0:49937:-51947/1:24671:-25030/2:9669:-10006",
];

/** Two trades still open: the risk line under "Risk per trade" counts them. */
const OPEN = [
  { symbol: "XAUUSD", long: true, tf: "1H", entry: 3712.4, sl: 3700.1, tp: 3741.9, legs: [[0, 49910], [2, 9890]] },
  { symbol: "EURUSD", long: false, tf: "2H", entry: 1.08912, sl: 1.09118, tp: 1.08406, legs: [[0, 49762], [1, 24702], [2, 9666]] },
] as const;

export function sampleJournalTrades(now: Date, sample: JournalSample): JournalTrade[] {
  if (sample === "none") return [];
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const at = (s: string) => {
    const [ago, minute] = s.split(".").map(Number);
    return new Date(today - ago * 86_400_000 + minute * 60_000).toISOString();
  };
  const leg = (a: number, risk: number): Omit<JournalLeg, "state" | "openedAt" | "closedAt" | "closePrice" | "closeReason" | "result"> => ({
    accountId: ACCOUNTS[a].id,
    accountLabel: ACCOUNTS[a].label,
    isDemo: ACCOUNTS[a].isDemo,
    currency: "USD",
    riskAmount: risk / 100,
    balanceAtSend: ACCOUNTS[a].balance,
  });

  const closed = ROWS.map((line, i): JournalTrade => {
    const [op, cl, symbol, side, tf, entry, sl, tp, close, why, legs] = line.split(",");
    return {
      signalId: `sample-trade-${i}`,
      symbol,
      direction: side === "L" ? "long" : "short",
      timeframe: tf,
      priceDigits: DIGITS[symbol] ?? 2,
      entry: Number(entry),
      stopLoss: Number(sl),
      takeProfit: Number(tp),
      note: NOTES[i] ?? "",
      legs: legs.split("/").map((l) => {
        const [a, risk, result] = l.split(":").map(Number);
        return {
          ...leg(a, risk),
          state: "closed" as const,
          openedAt: at(op),
          closedAt: at(cl),
          closePrice: Number(close),
          closeReason: WHY[why],
          result: result / 100,
        };
      }),
    };
  }).filter((t) => sample === "busy" || Date.parse(t.legs[0].closedAt!) >= today - 6 * 86_400_000);

  const open = OPEN.map((o, i): JournalTrade => ({
    signalId: `sample-open-${i}`,
    symbol: o.symbol,
    direction: o.long ? "long" : "short",
    timeframe: o.tf,
    priceDigits: DIGITS[o.symbol] ?? 2,
    entry: o.entry,
    stopLoss: o.sl,
    takeProfit: o.tp,
    note: "",
    legs: o.legs.map(([a, risk]) => ({
      ...leg(a, risk),
      state: "open" as const,
      openedAt: new Date(now.getTime() - (i + 1) * 3_600_000).toISOString(),
      closedAt: null,
      closePrice: null,
      closeReason: null,
      result: null,
    })),
  }));
  return [...open, ...closed];
}
