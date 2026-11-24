import { HeroPhone } from "@/components/marketing/hero-phone/HeroPhone";
import { DirectionToggle } from "./DirectionToggle";
import { HeroDirectionProvider } from "./HeroDirection";
import s from "./Hero.module.css";

/**
 * Landing hero, built to the Figma reference (assets/TradesnapUI.png).
 * The nav bar over it is the site-wide header in components/site-nav, rendered by the root layout.
 */
export function Hero() {
  return (
    <HeroDirectionProvider>
      <section className={s.hero} aria-labelledby="hero-title" data-hero="">
        <div className={s.bg} aria-hidden="true" data-hero-bg="" />
        <div className={s.frame}>
          <div className={s.copy}>
            <h1 id="hero-title" className={s.title}>
              <span className={s.titleLine}>Chart in</span>{" "}
              <span className={`${s.titleLine} ${s.titleMuted}`}>Trades Out.</span>
            </h1>
            <p className={s.sub}>
              Go from a chart image to orders on multiple accounts in under 60 seconds.
            </p>
            <div className={s.direction}>
              <DirectionToggle />
            </div>
          </div>

          <div className={s.phone}>
            <HeroPhone />
          </div>
        </div>
      </section>
    </HeroDirectionProvider>
  );
}
