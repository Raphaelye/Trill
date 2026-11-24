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
    wide: true,
    title: "Numbers read for you, editable by you",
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
    text: "Every account has its own risk per trade, daily loss limit, max open trades and minimum R:R. Lot size is worked out per account, never copied.",
  },
  {
    id: "accounts",
    title: "You choose the accounts",
    text: "Nothing is pre-selected. Tick the accounts for this trade and see each lot size and the total risk before you confirm.",
  },
  {
    id: "availability",
    wide: true,
    title: "Clear reasons when an account can't trade",
    text: "If an account is offline, over its daily loss limit, or can't find the symbol, Trill skips it, tells you why and tells you what to do. One account never blocks the others.",
  },
  {
    id: "history",
    title: "Live results and full history",
    text: "Watch each account go from Queued to Filled in real time, retry what failed, and look back at every signal with your original image and any edits.",
  },
] as const;

type FeatureId = (typeof FEATURES)[number]["id"];

function Odometer({ value }: { value: string }) {
  return (
    <span className={s.odometer} aria-hidden="true">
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

function Artwork({ id }: { id: FeatureId }) {
  switch (id) {
    case "upload":
      return (
        <div className={s.uploadVisual} data-ui="">
          <div className={s.dropZone}>
            <span className={s.dropIcon} aria-hidden="true">↑</span>
            <span>Drop chart here</span>
            <span className={s.keycap}>Ctrl V</span>
          </div>
          <div className={s.uploadThumb}>
            <Image src="/hero/chart-long.jpg" alt="" fill sizes="340px" />
            <span>chart-long.jpg</span>
          </div>
        </div>
      );
    case "direction":
      return (
        <div className={s.directionVisual} data-ui="">
          <div className={s.directionTabs}>
            <span className={s.directionLong}>Long</span>
            <span className={s.directionShort}>Short</span>
            <span className={s.directionSlider} />
          </div>
          <p>Trade direction</p>
        </div>
      );
    case "read":
      return (
        <div className={`${s.readVisual} ${s.wideVisual}`} data-ui="">
          <div className={s.readThumb}>
            <Image src="/hero/chart-short.jpg" alt="" fill sizes="300px" />
            <span>NAS100 · 5m</span>
          </div>
          <div className={s.readFields}>
            <div className={s.readPill}>
              <span>Entry</span>
              <strong><Odometer value="18,642.5" /></strong>
            </div>
            <div className={`${s.readPill} ${s.editPill}`}>
              <span>SL</span>
              <strong><Odometer value="18,610.0" /><i /></strong>
            </div>
            <div className={s.readPill}>
              <span>TP</span>
              <strong><Odometer value="18,740.0" /></strong>
            </div>
            <p className={s.rrValue}>R:R <strong>3.0</strong></p>
          </div>
        </div>
      );
    case "order":
      return (
        <div className={s.orderVisual} data-ui="">
          <div className={s.priceLabels}>
            <span>Current <strong>1.0842</strong></span>
            <span>Entry <strong>1.0839</strong></span>
          </div>
          <div className={s.priceTrack}>
            <span className={s.priceLine} />
            <span className={s.priceMarker} />
            <span className={s.entryMarker} />
          </div>
          <div className={s.orderChips}>
            <span>Market</span><span>Limit</span><span>Stop</span>
          </div>
        </div>
      );
    case "risk":
      return (
        <div className={s.riskVisual} data-ui="">
          <div className={s.riskHeading}><span>Account</span><span>Lots</span><span>Risk</span></div>
          <div className={s.accountRow}>
            <strong>Alpha</strong><strong><Odometer value="0.18" /></strong><span>0.5%</span>
          </div>
          <div className={s.accountRow}>
            <strong>Bravo</strong><strong><Odometer value="0.32" /></strong><span>0.8%</span>
          </div>
        </div>
      );
    case "accounts":
      return (
        <div className={s.accountsVisual} data-ui="">
          <div className={s.accountCheckRow}>
            <span className={s.checkbox}><i /></span><span>Alpha · 0.18 lots</span>
          </div>
          <div className={s.accountCheckRow}>
            <span className={s.checkbox}><i /></span><span>Bravo · 0.32 lots</span>
          </div>
          <div className={`${s.accountCheckRow} ${s.accountUnchecked}`}>
            <span className={s.checkbox}><i /></span><span>Charlie · 0.10 lots</span>
          </div>
          <div className={s.riskTotal}><span>Total risk</span><strong>1.3%</strong></div>
          <div className={s.executeButton}>
            <span className={s.executeBefore}>Choose accounts</span>
            <span className={s.executeAfter}>Execute on 2 accounts</span>
            <span aria-hidden="true">↗</span>
          </div>
        </div>
      );
    case "availability":
      return (
        <div className={`${s.availabilityVisual} ${s.wideVisual}`} data-ui="">
          <div className={`${s.availabilityRow} ${s.rowActive}`}>
            <span className={s.statusMark}>✓</span><strong>Alpha</strong><span>Ready to trade</span><b>Active</b>
          </div>
          <div className={s.availabilityRow}>
            <span className={s.statusMark}>–</span><strong>Bravo</strong><span>Daily loss limit reached</span><b>Skipped</b>
          </div>
          <div className={s.availabilityRow}>
            <span className={s.statusMark}>–</span><strong>Charlie</strong><span>Offline: reconnect</span><b>Skipped</b>
          </div>
          <div className={s.availabilityRow}>
            <span className={s.statusMark}>–</span><strong>Delta</strong><span>Symbol not found: set mapping</span><b>Skipped</b>
          </div>
        </div>
      );
    case "history":
      return (
        <div className={s.historyVisual} data-ui="">
          <div className={s.historyChips}>
            <span>Queued</span><span>Placing</span><span>Filled</span><span>Skipped</span>
          </div>
          <div className={s.historyTimeline}>
            <span /><span /><span /><span />
          </div>
          <div className={s.historyTime}>
            <span>09:41:02</span><span>09:41:04</span><span>09:41:05</span><span>09:41:06</span>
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
      <div className={s.stage} data-features="stage">
        <header className={s.heading}>
          <h2 id="features-title">Features</h2>
          <p>
            <span>From chart to execution,</span>
            <span className={s.headingMuted}>One step at a time</span>
          </p>
        </header>
        <ol className={s.track} data-features="track" aria-label="Trill features">
          {FEATURES.map((feature) => (
            <li
              key={feature.id}
              className={`${s.card} ${"wide" in feature && feature.wide ? s.wide : ""}`}
              data-features="card"
            >
              <article className={s.cardInner} aria-labelledby={`feature-${feature.id}`}>
                <div className={s.copy}>
                  <h3 id={`feature-${feature.id}`}>{feature.title}</h3>
                  <p>{feature.text}</p>
                </div>
                <div className={s.artwork}>
                  <Artwork id={feature.id} />
                </div>
              </article>
            </li>
          ))}
        </ol>
        <div className={s.progress} data-features="progress" aria-hidden="true">
          {FEATURES.map((feature) => <span key={feature.id} />)}
        </div>
      </div>
    </section>
  );
}
