"use client";

import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type RefObject } from "react";
import { createDriver, type HeroPhoneDriver } from "./heroPhone.driver";
import { DEV_TOOLS, readDevParams } from "./heroPhone.devtools";
import { TIMING, type Direction } from "./heroPhone.data";

gsap.registerPlugin(useGSAP);

/** Dev-only scrubber panel; compiled out of production builds. */
const DebugPanel = DEV_TOOLS ? dynamic(() => import("./DebugPanel"), { ssr: false }) : null;

export interface HeroPhoneMotionProps {
  rootRef: RefObject<HTMLDivElement | null>;
  direction: Direction;
  onStart: (direction: Direction) => void;
  onStop: () => void;
}

declare global {
  interface Window {
    /** Dev hook for Playwright: ready once the timeline has rendered its first frame. */
    __heroPhone?: {
      ready: boolean;
      time: () => number;
      seek: (t: number) => void;
      labels: typeof TIMING.labels;
    };
  }
}

/**
 * The animation chunk. Mounted by HeroPhone after first paint (never under
 * prefers-reduced-motion). Continues from the server-rendered frame.
 */
export default function HeroPhoneMotion({ rootRef, direction, onStart, onStop }: HeroPhoneMotionProps) {
  const [params] = useState(readDevParams);
  const [driver, setDriver] = useState<HeroPhoneDriver | null>(null);
  const driverRef = useRef<HeroPhoneDriver | null>(null);

  useGSAP(
    (_context, contextSafe) => {
      const root = rootRef.current;
      if (!root || !contextSafe) return;
      const instance = createDriver(root, { direction, freezeAt: params.t, contextSafe });
      driverRef.current = instance;
      setDriver(instance);
      onStart(direction);

      if (DEV_TOOLS) {
        window.__heroPhone = {
          ready: true,
          time: () => instance.timeline().time(),
          seek: (t) => {
            instance.pause();
            instance.seek(t);
          },
          labels: TIMING.labels,
        };
      }

      return () => {
        instance.destroy();
        driverRef.current = null;
        if (DEV_TOOLS) delete window.__heroPhone;
        onStop();
      };
    },
    { scope: rootRef },
  );

  useEffect(() => {
    driverRef.current?.setDirection(direction);
  }, [direction]);

  if (DebugPanel && params.debug && driver) return <DebugPanel driver={driver} />;
  return null;
}
