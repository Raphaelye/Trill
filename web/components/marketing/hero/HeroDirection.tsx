"use client";

import { createContext, useContext, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { DEFAULT_DIRECTION, type Direction } from "@/components/marketing/hero-phone/heroPhone.data";
import { readDevParams } from "@/components/marketing/hero-phone/heroPhone.devtools";

interface HeroDirectionValue {
  direction: Direction;
  setDirection: (direction: Direction) => void;
}

const HeroDirectionContext = createContext<HeroDirectionValue | null>(null);

const subscribeNever = () => () => {};
const readDevDirection = () => readDevParams().dir;
const serverDirection = () => null;

/** Shares the Long | Short choice between the hero toggle and the animated phone. */
export function HeroDirectionProvider({ children }: { children: ReactNode }) {
  // Dev only: ?dir=long starts on Long (used by the scene screenshots). Null on the server.
  const devDirection = useSyncExternalStore(subscribeNever, readDevDirection, serverDirection);
  const [chosen, setChosen] = useState<Direction | null>(null);
  const direction = chosen ?? devDirection ?? DEFAULT_DIRECTION;
  const value = useMemo(() => ({ direction, setDirection: setChosen }), [direction]);
  return <HeroDirectionContext.Provider value={value}>{children}</HeroDirectionContext.Provider>;
}

export function useHeroDirection(): HeroDirectionValue {
  const value = useContext(HeroDirectionContext);
  if (!value) throw new Error("useHeroDirection must be used inside <HeroDirectionProvider>");
  return value;
}
