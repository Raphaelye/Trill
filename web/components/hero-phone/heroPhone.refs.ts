import type { AccountId, Direction, LevelKey } from "./heroPhone.data";

/** Every element the timeline animates, looked up by its data-hp attribute. */
export interface HeroPhoneRefs {
  root: HTMLElement;
  hero: HTMLElement | null;
  heroBg: HTMLElement | null;
  shadow: HTMLElement;
  tilt: HTMLElement;
  float: HTMLElement;
  bump: HTMLElement;
  screen: HTMLElement;
  content: HTMLElement;

  stopwatch: HTMLElement;
  stopwatchTint: HTMLElement;
  stopwatchStrips: HTMLElement[];

  zone: HTMLElement;
  zoneInner: HTMLElement;
  zoneDashed: SVGElement;
  zoneSolid: HTMLElement;
  zoneHint: HTMLElement;
  zonePulse: HTMLElement;

  flyer: HTMLElement;
  flyerShadow: HTMLElement;
  flyerImg: Record<Direction, HTMLElement>;
  flyerTags: Record<Direction, SVGElement>;

  cardPose: HTMLElement;
  cardSquash: HTMLElement;
  cardShadow: HTMLElement;
  cardFlip: HTMLElement;
  cardFlash: HTMLElement;
  cardImg: Record<Direction, HTMLElement>;
  cardTags: Record<Direction, SVGElement>;
  brackets: HTMLElement[];
  boxGlow: Record<Direction, SVGElement>;
  scan: SVGElement;
  markers: Record<LevelKey, { group: SVGElement; dot: SVGElement; ring: SVGElement }>;

  metricsLabel: HTMLElement;
  accountsLabel: HTMLElement;
  pills: Record<
    LevelKey,
    {
      flight: HTMLElement;
      squash: HTMLElement;
      lift: HTMLElement;
      shadow: HTMLElement;
      ripple: HTMLElement;
      badge: HTMLElement;
      dot: HTMLElement | null;
      strips: HTMLElement[];
    }
  >;
  pencil: SVGElement;

  accounts: Record<
    AccountId,
    {
      flight: HTMLElement;
      squash: HTMLElement;
      dim: HTMLElement;
      ring: HTMLElement;
      meta: HTMLElement;
      filled: HTMLElement;
      lotsStrips: HTMLElement[];
      chk: { gray: SVGElement; fill: SVGElement; circle: SVGElement; markWhite: SVGElement; markCyan: SVGElement };
    }
  >;

  btn: {
    flight: HTMLElement;
    squash: HTMLElement;
    shape: HTMLElement;
    cyan: HTMLElement;
    labelIdle: HTMLElement;
    labelReady: HTMLElement;
    labelDone: HTMLElement;
    countStrips: HTMLElement[];
    spinner: SVGElement;
    arc: SVGElement;
    check: SVGElement;
    checkPath: SVGElement;
    particles: HTMLElement[];
  };

  cursorHandoff: HTMLElement;
  cursor: HTMLElement;
  cursorPress: HTMLElement;
  cursorTicks: SVGElement;

  keys: HTMLElement;
  keyFaces: HTMLElement[];

  home: HTMLElement;
  revealRing: HTMLElement;
}

const LEVELS: readonly LevelKey[] = ["entry", "sl", "tp"];
const IDS: readonly AccountId[] = ["ftmo", "exness"];

export function collectRefs(root: HTMLElement): HeroPhoneRefs {
  const one = <T extends Element = HTMLElement>(name: string): T => {
    const el = root.querySelector<T & Element>(`[data-hp="${name}"]`);
    if (!el) throw new Error(`HeroPhone: missing [data-hp="${name}"]`);
    return el as T;
  };
  const maybe = <T extends Element = HTMLElement>(name: string): T | null =>
    root.querySelector<T & Element>(`[data-hp="${name}"]`) as T | null;
  const all = <T extends Element = HTMLElement>(name: string): T[] =>
    Array.from(root.querySelectorAll<T & Element>(`[data-hp="${name}"]`)) as T[];
  const strips = (name: string): HTMLElement[] =>
    Array.from(one(name).querySelectorAll<HTMLElement>("[data-strip]"));
  const byDir = <T extends Element>(prefix: string): Record<Direction, T> => ({
    short: one<T>(`${prefix}-short`),
    long: one<T>(`${prefix}-long`),
  });

  const hero = root.closest<HTMLElement>("[data-hero]");

  return {
    root,
    hero,
    heroBg: hero?.querySelector<HTMLElement>("[data-hero-bg]") ?? null,
    shadow: one("shadow"),
    tilt: one("tilt"),
    float: one("float"),
    bump: one("bump"),
    screen: one("screen"),
    content: one("content"),

    stopwatch: one("stopwatch"),
    stopwatchTint: one("stopwatchTint"),
    stopwatchStrips: strips("stopwatchDigits"),

    zone: one("zone"),
    zoneInner: one("zoneInner"),
    zoneDashed: one<SVGElement>("zoneDashed"),
    zoneSolid: one("zoneSolid"),
    zoneHint: one("zoneHint"),
    zonePulse: one("zonePulse"),

    flyer: one("flyer"),
    flyerShadow: one("flyerShadow"),
    flyerImg: byDir<HTMLElement>("flyerImg"),
    flyerTags: byDir<SVGElement>("flyerTags"),

    cardPose: one("cardPose"),
    cardSquash: one("cardSquash"),
    cardShadow: one("cardShadow"),
    cardFlip: one("cardFlip"),
    cardFlash: one("cardFlash"),
    cardImg: byDir<HTMLElement>("cardImg"),
    cardTags: byDir<SVGElement>("cardTags"),
    brackets: all("bracket"),
    boxGlow: byDir<SVGElement>("boxGlow"),
    scan: one<SVGElement>("scan"),
    markers: Object.fromEntries(
      LEVELS.map((l) => [
        l,
        { group: one<SVGElement>(`marker-${l}`), dot: one<SVGElement>(`markerDot-${l}`), ring: one<SVGElement>(`markerRing-${l}`) },
      ]),
    ) as HeroPhoneRefs["markers"],

    metricsLabel: one("metricsLabel"),
    accountsLabel: one("accountsLabel"),
    pills: Object.fromEntries(
      LEVELS.map((l) => [
        l,
        {
          flight: one(`pill-${l}`),
          squash: one(`pillSquash-${l}`),
          lift: one(`pillLift-${l}`),
          shadow: one(`pillShadow-${l}`),
          ripple: one(`pillRipple-${l}`),
          badge: one(`pillBadge-${l}`),
          dot: maybe(`pillDot-${l}`),
          strips: strips(`pillDigits-${l}`),
        },
      ]),
    ) as HeroPhoneRefs["pills"],
    pencil: one<SVGElement>("pillPencil"),

    accounts: Object.fromEntries(
      IDS.map((id) => [
        id,
        {
          flight: one(`acct-${id}`),
          squash: one(`acctSquash-${id}`),
          dim: one(`acctDim-${id}`),
          ring: one(`acctRing-${id}`),
          meta: one(`acctMeta-${id}`),
          filled: one(`acctFilled-${id}`),
          lotsStrips: strips(`lots-${id}`),
          chk: {
            gray: one<SVGElement>(`chkGray-${id}`),
            fill: one<SVGElement>(`chkFill-${id}`),
            circle: one<SVGElement>(`chkCircle-${id}`),
            markWhite: one<SVGElement>(`chkMarkWhite-${id}`),
            markCyan: one<SVGElement>(`chkMarkCyan-${id}`),
          },
        },
      ]),
    ) as HeroPhoneRefs["accounts"],

    btn: {
      flight: one("btn"),
      squash: one("btnSquash"),
      shape: one("btnShape"),
      cyan: one("btnCyan"),
      labelIdle: one("btnLabelIdle"),
      labelReady: one("btnLabelReady"),
      labelDone: one("btnLabelDone"),
      countStrips: strips("btnCount"),
      spinner: one<SVGElement>("btnSpinner"),
      arc: one<SVGElement>("btnArc"),
      check: one<SVGElement>("btnCheck"),
      checkPath: one<SVGElement>("btnCheckPath"),
      particles: all("particle"),
    },

    cursorHandoff: one("cursorHandoff"),
    cursor: one("cursor"),
    cursorPress: one("cursorPress"),
    cursorTicks: one<SVGElement>("cursorTicks"),

    keys: one("keys"),
    keyFaces: all("keyFace"),

    home: one("home"),
    revealRing: one("revealRing"),
  };
}
