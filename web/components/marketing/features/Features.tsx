"use client";

import Image from "next/image";
import { useEffect, useRef, type CSSProperties } from "react";
import s from "./Features.module.css";

const FEATURES = [
  {
    id: "upload",
    title: "Paste or upload your chart",
    text: "Press Ctrl+V or drop a PNG, JPG or WebP up to 10 MB. No retyping, no exporting.",
  },
  {
    id: "direction",
    title: "You set the direction",
    text: "Choose Long or Short first, so Trill only has to read the numbers. If the numbers look like the other side, it tells you and offers to switch.",
  },
  {
    id: "read",
    title: "Read for you, editable by you",
    text: "Trill reads the symbol, Entry, stop loss and take profit from your image and shows them next to it. Fix anything that looks off before anything is sent.",
  },
  {
    id: "order",
    title: "The right order type",
    text: "Trill compares your Entry with the live price. Far away, it places a pending order. Close, you choose Market or Limit.",
  },
  {
    id: "risk",
    title: "Risk sized for each account",
    text: "Every account keeps its own risk per trade, daily loss limit, max open trades and minimum R:R. Lot size is worked out per account and always rounded down.",
  },
  {
    id: "accounts",
    title: "You choose the accounts",
    text: "Nothing is pre-selected. Tick the accounts for this trade and see each lot size and the total risk before you confirm.",
  },
  {
    id: "availability",
    title: "A clear reason for every skip",
    text: "If an account is offline, over its daily loss limit, or can't find the symbol, Trill skips it, tells you why and tells you what to do. One account never blocks the others.",
  },
  {
    id: "history",
    title: "Live results and full history",
    text: "Watch each account go from Queued to Filled in real time, retry what failed, and look back at every signal with your original image and any edits.",
  },
] as const;

type FeatureId = (typeof FEATURES)[number]["id"];

/*
 * Sample trade, the same one the hero shows: XAUUSD 2H Short, Entry 3,928.58, SL 3,947.56,
 * TP 3,785.22. The stop is 18.98 away, so one lot (100 oz) risks $1,898. Each account's lot
 * size is its risk ÷ $1,898, rounded down, and its risk amount is lots × $1,898.
 * Account names and balances are sample content, the same accounts as lib/app-data/sample.ts.
 */
const ACCOUNTS = [
  { name: "FTMO Challenge", balance: "$100,000", riskPct: "0.5%", lots: "0.26", risk: "$493", selected: true },
  { name: "Exness Live", balance: "$25,000", riskPct: "1%", lots: "0.13", risk: "$247", selected: true },
  { name: "IC Markets Raw", balance: "$10,000", riskPct: "1%", lots: "0.05", risk: "$95", selected: false },
] as const;

const SELECTED_TOTAL_RISK = "$740";

const AVAILABILITY = [
  { name: "FTMO Challenge", reason: "Ready to trade", ready: true },
  { name: "Pepperstone Razor", reason: "Offline. Reconnect it in Accounts", ready: false },
  { name: "FundedNext 50K", reason: "Daily loss limit reached", ready: false },
  { name: "Vantage Live", reason: "XAUUSD not found. Set a symbol map", ready: false },
] as const;

function Odometer({ value }: { value: string }) {
  return (
    <span className={s.odometer}>
      {Array.from(value, (character, index) =>
        /\d/.test(character) ? (
          <span className={s.digitWindow} key={`${index}-${character}`}>
            <span
              className={s.digitStack}
              style={{ "--digit": Number(character) } as CSSProperties}
            >
              {Array.from({ length: 10 }, (_, digit) => (
                <span key={digit}>{digit}</span>
              ))}
            </span>
          </span>
        ) : (
          <span key={`${index}-${character}`}>{character}</span>
        ),
      )}
    </span>
  );
}

function Level({
  label,
  value,
  dot,
  edited = false,
}: {
  label: string;
  value: string;
  dot?: "loss" | "profit";
  edited?: boolean;
}) {
  return (
    <div className={`${s.level} ${edited ? s.levelEdited : ""}`}>
      <span className={s.levelLabel}>
        {label}
        {edited && <em> · edited</em>}
      </span>
      <strong>
        <Odometer value={value} />
        {edited && <i className={s.caret} />}
      </strong>
      {dot && <span className={`${s.dot} ${dot === "loss" ? s.dotLoss : s.dotProfit}`} />}
    </div>
  );
}

function StatusMark({ ready }: { ready: boolean }) {
  return (
    <span className={s.statusMark} data-state={ready ? "ready" : "skipped"}>
      <i />
    </span>
  );
}

function UploadArrow() {
  return (
    <svg viewBox="0 0 24 24" fill="none" focusable="false">
      <path d="M12 15V4m0 0L7.5 8.5M12 4l4.5 4.5M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" />
    </svg>
  );
}

/** Each artwork is a crop of Trill's own interface, in the hero phone's light screen style. */
function Artwork({ id }: { id: FeatureId }) {
  switch (id) {
    case "upload":
      return (
        <div className={`${s.screen} ${s.upload}`} data-ui="">
          <div className={s.dropZone}>
            <span className={s.dropIcon}>
              <UploadArrow />
            </span>
            <p className={s.dropTitle}>Drop your chart here</p>
            <p className={s.dropHint}>
              or press <kbd className={s.keycap}>Ctrl</kbd> <kbd className={s.keycap}>V</kbd>
            </p>
          </div>
          <div className={`${s.tile} ${s.fileRow}`}>
            <span className={s.fileThumb}>
              <Image src="/hero/chart-short.jpg" alt="" fill sizes="48px" />
            </span>
            <span className={s.rowText}>
              <strong>Chart pasted</strong>
              <span>XAUUSD · 2H</span>
            </span>
            <span className={`${s.tag} ${s.tagOn}`}>Ready</span>
          </div>
        </div>
      );
    case "direction":
      return (
        <div className={`${s.screen} ${s.direction}`} data-ui="">
          <div className={s.segmented}>
            <span className={s.segmentIndicator} />
            <span className={s.segment}>Long</span>
            <span className={s.segment}>Short</span>
          </div>
          <div className={s.swap}>
            <div className={`${s.tile} ${s.hint}`}>
              <span className={s.rowText}>
                <strong>These numbers look like a Short.</strong>
                <span>SL is above Entry and TP is below it.</span>
              </span>
              <span className={`${s.tag} ${s.tagOn}`}>Switch</span>
            </div>
            <div className={`${s.tile} ${s.confirm}`}>
              <span className={s.rowText}>
                <strong>Switched to Short.</strong>
                <span>The levels fit the direction.</span>
              </span>
              <StatusMark ready />
            </div>
          </div>
        </div>
      );
    case "read":
      return (
        <div className={`${s.screen} ${s.read}`} data-ui="">
          <div className={s.chart}>
            <Image src="/hero/chart-short.jpg" alt="" fill sizes="(min-width: 1024px) 220px, 40vw" />
            <span className={s.chartTag}>XAUUSD · 2H</span>
          </div>
          <div className={s.levels}>
            <Level label="Entry" value="3,928.58" />
            <Level label="SL" value="3,947.56" dot="loss" edited />
            <Level label="TP" value="3,785.22" dot="profit" />
            <p className={s.rr}>
              <span>Reward to risk</span>
              <strong>7.55</strong>
            </p>
          </div>
        </div>
      );
    case "order":
      return (
        <div className={`${s.screen} ${s.order}`} data-ui="">
          <p className={s.livePrice}>
            <span className={s.liveDot} />
            Live price <strong>3,928.10</strong>
          </p>
          <div className={`${s.tile} ${s.orderRow}`}>
            <span className={s.rowText}>
              <strong>Entry 3,928.58</strong>
              <span>0.48 away, so you choose</span>
            </span>
            <span className={s.choice}>
              <span className={s.choiceOn}>Market</span>
              <span>Limit</span>
            </span>
          </div>
          <div className={`${s.tile} ${s.orderRow}`}>
            <span className={s.rowText}>
              <strong>Entry 3,941.20</strong>
              <span>13.10 above, so it waits</span>
            </span>
            <span className={s.tag}>Sell limit</span>
          </div>
        </div>
      );
    case "risk":
      return (
        <div className={`${s.screen} ${s.risk}`} data-ui="">
          <p className={s.caption}>XAUUSD Short · stop 18.98 away · $1,898 per lot</p>
          {ACCOUNTS.map((account) => (
            <div className={`${s.tile} ${s.riskRow}`} key={account.name}>
              <span className={s.rowText}>
                <strong>{account.name}</strong>
                <span>
                  {account.balance} · {account.riskPct} risk
                </span>
              </span>
              <span className={s.lots}>
                <strong>
                  <Odometer value={account.lots} />
                </strong>
                <span>lots</span>
              </span>
            </div>
          ))}
        </div>
      );
    case "accounts":
      return (
        <div className={`${s.screen} ${s.accounts}`} data-ui="">
          {ACCOUNTS.map((account) => (
            <div
              className={`${s.tile} ${s.checkRow} ${account.selected ? s.checked : ""}`}
              key={account.name}
            >
              <span className={s.checkbox}>
                <i />
              </span>
              <strong>{account.name}</strong>
              <span className={s.checkMeta}>
                {account.lots} lots · {account.risk}
              </span>
            </div>
          ))}
          <p className={s.total}>
            <span>Total risk</span>
            <strong>{SELECTED_TOTAL_RISK}</strong>
          </p>
          <span className={s.execute}>
            <span className={s.executeBefore}>Choose accounts</span>
            <span className={s.executeAfter}>Execute on 2 accounts</span>
          </span>
        </div>
      );
    case "availability":
      return (
        <div className={`${s.screen} ${s.availability}`} data-ui="">
          {AVAILABILITY.map((account) => (
            <div className={`${s.tile} ${s.skipRow}`} key={account.name}>
              <StatusMark ready={account.ready} />
              <span className={s.rowText}>
                <strong>{account.name}</strong>
                <span>{account.reason}</span>
              </span>
              <span className={`${s.tag} ${account.ready ? s.tagOn : ""}`}>
                {account.ready ? "Ready" : "Skipped"}
              </span>
            </div>
          ))}
        </div>
      );
    case "history":
      return (
        <div className={`${s.screen} ${s.history}`} data-ui="">
          <p className={s.caption}>This signal · XAUUSD Short</p>
          <div className={`${s.tile} ${s.resultRow}`}>
            <span className={s.rowText}>
              <strong>FTMO Challenge</strong>
              <span>Sold 0.26 at 3,928.10 · 09:41:03</span>
            </span>
            <span className={`${s.tag} ${s.tagOn}`}>Filled</span>
          </div>
          <div className={`${s.tile} ${s.resultRow}`}>
            <span className={s.rowText}>
              <strong>Exness Live</strong>
              <span>Sell 0.13 at market · 09:41:04</span>
            </span>
            <span className={s.steps}>
              <span className={s.tag}>Queued</span>
              <span className={s.tag}>Placing</span>
              <span className={`${s.tag} ${s.tagOn}`}>Filled</span>
            </span>
          </div>
          <p className={s.caption}>Earlier today</p>
          <div className={`${s.tile} ${s.resultRow}`}>
            <span className={s.rowText}>
              <strong>EURUSD Long · 08:15</strong>
              <span>3 accounts · 2 filled, 1 skipped</span>
            </span>
            <span className={s.tag}>View</span>
          </div>
        </div>
      );
  }
}

export function Features() {
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !window.matchMedia("(scripting: enabled)").matches) return;
    let destroy: (() => void) | null = null;
    let cancelled = false;
    import("./features.motion").then(({ createFeaturesMotion }) => {
      if (!cancelled) destroy = createFeaturesMotion(root);
    });
    return () => {
      cancelled = true;
      destroy?.();
    };
  }, []);

  return (
    <section
      ref={rootRef}
      id="features"
      className={s.features}
      aria-labelledby="features-title"
      tabIndex={-1}
    >
      <header className={s.heading}>
        <h2 id="features-title">
          <span>From chart to order,</span>
          <span className={s.headingMuted}>one step at a time.</span>
        </h2>
      </header>
      {/* On large screens this wrapper is the scroll distance; the stage inside it stays pinned. */}
      <div className={s.pin} data-features="pin">
        <div className={s.stage} data-features="stage">
          <ol className={s.track} data-features="track" aria-label="Trill features">
            {FEATURES.map((feature) => (
              <li key={feature.id} className={s.card} data-features="card">
                <article className={s.cardInner} aria-labelledby={`feature-${feature.id}`}>
                  <div className={s.copy}>
                    <h3 id={`feature-${feature.id}`}>{feature.title}</h3>
                    <p>{feature.text}</p>
                  </div>
                  {/* A picture of the interface; the copy beside it carries the meaning. */}
                  <div className={s.artwork} aria-hidden="true">
                    <Artwork id={feature.id} />
                  </div>
                </article>
              </li>
            ))}
          </ol>
          <div className={s.progress} data-features="progress" aria-hidden="true">
            {FEATURES.map((feature) => (
              <span key={feature.id} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
