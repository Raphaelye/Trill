import { HeroPhone } from "@/components/marketing/hero-phone/HeroPhone";
import { DirectionToggle } from "./DirectionToggle";
import { HeroDirectionProvider } from "./HeroDirection";
import { SilverCandles } from "./SilverCandles";
import s from "./Hero.module.css";

/**
 * Landing hero: a warm graphite stage where the Trill mark's candles stand in polished silver,
 * lit gold by the XAUUSD sample trade, behind the phone that places it. The Long | Short toggle
 * drives both the phone's story and the candles.
 *
 * data-tone="dark" tells the site header (components/marketing/site-nav) to switch to ivory
 * while it sits over this section.
 */
export function Hero() {
  return (
    <HeroDirectionProvider>
      <section className={s.hero} aria-labelledby="hero-title" data-hero="" data-tone="dark">
        <div className={s.frame}>
          <div className={s.copy}>
            <h1 id="hero-title" className={s.title}>
              <span className={s.line}>Chart in.</span>{" "}
              <span className={s.line}>Trades out.</span>
            </h1>
            <p className={s.sub}>
              Snap the trade you drew on TradingView. Trill sizes it for every MT4 and MT5 account you
              run and places each order in under 60 seconds.
            </p>
            <div className={s.actions}>
              <DirectionToggle />
            </div>
          </div>

          <div className={s.visual}>
            <SilverCandles className={s.candles} />
            <div className={s.phone}>
              <HeroPhone />
            </div>
          </div>
        </div>
      </section>
    </HeroDirectionProvider>
  );
}
