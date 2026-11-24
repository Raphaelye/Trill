/**
 * Scroll motion for How It Works, loaded as its own chunk after first paint.
 *
 * - The stage is sticky in CSS; this only scrubs a timeline from pose A to pose C with the
 *   scroll position (ScrollTrigger, no pinning, no wheel capture).
 * - The timeline tweens unitless custom properties (--ax, --lift, --x …) that the CSS turns into
 *   transforms in scene units, so a resize never needs a rebuild within a layout.
 * - Rules from the hero timeline apply: every animated property is set at t = 0, then only
 *   set/to, so scrubbing backwards is exact.
 * - gsap.matchMedia rebuilds on a desktop ↔ phone switch and does nothing under reduced motion
 *   (the CSS then shows the finished composition).
 */
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { CARDS, POSES, TIMELINE as T, type Layout, type Pose } from "./howItWorks.data";

gsap.registerPlugin(ScrollTrigger);

const TILT = { x: 4, y: 5 };

/** { ax: 8, … } → { "--ax": 8, … } */
function poseProps(pose: Pose): gsap.TweenVars {
  const props: gsap.TweenVars = {};
  for (const [key, value] of Object.entries(pose)) props[`--${key}`] = value;
  return props;
}

function stepAt(progress: number): number {
  return progress < T.stepAt[0] ? 1 : progress < T.stepAt[1] ? 2 : 3;
}

export function createHowItWorksMotion(root: HTMLElement): () => void {
  const one = (name: string) => {
    const el = root.querySelector<HTMLElement>(`[data-hiw="${name}"]`);
    if (!el) throw new Error(`How It Works: missing [data-hiw="${name}"]`);
    return el;
  };
  const all = (name: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-hiw="${name}"]`));

  const track = one("track");
  const stage = one("stage");
  const viewport = one("viewport");
  const scene = one("scene");
  const tilt = one("tilt");
  const world = one("world");
  const liftShadow = one("liftShadow");
  const direction = one("direction");
  const rr = one("rr");
  const executePop = one("executePop");
  const levels = all("level");
  const cards = all("card");
  const cardPops = all("cardPop");
  const lines = all("line");
  const stepIns = all("stepIn");
  const steps = all("step");
  const progress = one("progress");

  const mm = gsap.matchMedia();

  mm.add(
    { desktop: "(min-width: 1024px)", motion: "(prefers-reduced-motion: no-preference)" },
    (context) => {
      const { desktop, motion } = context.conditions as { desktop: boolean; motion: boolean };
      if (!motion) return;
      const layout: Layout = desktop ? "desktop" : "phone";
      const poses = POSES[layout];
      const cam = CARDS[layout];
      const cleanups: Array<() => void> = [];

      // ----------------------------------------------------------------
      // The story, 0 → 1 over the hold.
      // ----------------------------------------------------------------
      let step = 0;
      const setStep = (progress: number) => {
        const next = stepAt(progress);
        if (next === step) return;
        step = next;
        stage.dataset.step = String(next);
        steps.forEach((element, index) => {
          if (index + 1 === next) element.setAttribute("aria-current", "step");
          else element.removeAttribute("aria-current");
        });
      };

      const tl = gsap.timeline({ defaults: { ease: "none" }, onUpdate: () => setStep(tl.progress()) });
      tl.set(world, poseProps(poses.A), 0)
        .set(progress, { scaleX: 0 }, 0)
        .to(progress, { scaleX: 1, duration: 1 }, 0)
        .set(liftShadow, { opacity: 0 }, 0)
        .set(direction, { autoAlpha: 1, scale: 1 }, 0)
        .set(levels, { autoAlpha: 0, scale: 0.85 }, 0)
        .set(rr, { autoAlpha: 0, scale: 0.85 }, 0)
        .set(cards, { "--x": cam.origin.x, "--y": cam.origin.y, "--z": cam.origin.z }, 0)
        .set(cardPops, { autoAlpha: 0, scale: 0.5 }, 0)
        .set(executePop, { autoAlpha: 0, scale: 0.85 }, 0)

        // Step 1 → 2: the screenshot lies back and the box lifts off it.
        .to(direction, { autoAlpha: 0, scale: 0.9, duration: 0.05 }, T.directionOut)
        .to(world, { ...poseProps(poses.B), duration: T.toB.duration, ease: "power2.inOut" }, T.toB.at)
        .to(liftShadow, { opacity: 0.55, duration: T.liftShadow.duration }, T.liftShadow.at)
        .to(levels, { autoAlpha: 1, scale: 1, duration: T.pills.duration, stagger: T.pills.stagger, ease: "power3.out" }, T.pills.at)
        .to(rr, { autoAlpha: 1, scale: 1, duration: 0.06, ease: "power3.out" }, T.rr.in)

        // Step 2 → 3: the camera pulls back and the accounts fan out of the box.
        .to(world, { ...poseProps(poses.C), duration: T.toC.duration, ease: "power2.inOut" }, T.toC.at)
        .to(rr, { autoAlpha: 0, scale: 0.9, duration: 0.05 }, T.rr.out);
      // On a phone the cards cover the box, so its level pills step aside.
      if (layout === "phone") tl.to(levels, { autoAlpha: 0, duration: 0.05 }, T.rr.out);
      cards.forEach((card, i) => {
        const at = T.cards.at + i * T.cards.stagger;
        const to = cam.cards[i];
        tl.to(card, { "--x": to.x, "--y": to.y, "--z": to.z, duration: T.cards.travel, ease: "power3.out" }, at).to(
          cardPops[i],
          { autoAlpha: 1, scale: 1, duration: T.cards.fade, ease: "power3.out" },
          at,
        );
      });
      tl.to(executePop, { autoAlpha: 1, scale: 1, duration: 0.08, ease: "power3.out" }, T.execute);
      tl.set({}, {}, 1);

      let resetTilt: (() => void) | null = null;
      const trigger = ScrollTrigger.create({
        trigger: track,
        start: "top top",
        end: "bottom bottom",
        scrub: T.scrub,
        animation: tl,
        onToggle: (self) => {
          if (!self.isActive) resetTilt?.();
        },
      });
      setStep(tl.progress());
      cleanups.push(() => {
        delete stage.dataset.step;
        steps.forEach((element) => element.removeAttribute("aria-current"));
      });

      // ----------------------------------------------------------------
      // Pointer tilt while the stage is held (desktop, mouse only).
      // ----------------------------------------------------------------
      if (desktop && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
        const rx = gsap.quickTo(tilt, "rotationX", { duration: 0.9, ease: "power3.out" });
        const ry = gsap.quickTo(tilt, "rotationY", { duration: 0.9, ease: "power3.out" });
        const onMove = (e: PointerEvent) => {
          if (e.pointerType !== "mouse" || !trigger.isActive) return;
          const box = viewport.getBoundingClientRect();
          const nx = gsap.utils.clamp(-1, 1, (e.clientX - (box.left + box.width / 2)) / (box.width / 2));
          const ny = gsap.utils.clamp(-1, 1, (e.clientY - (box.top + box.height / 2)) / (box.height / 2));
          ry(nx * TILT.y);
          rx(-ny * TILT.x);
        };
        const reset = () => {
          rx(0);
          ry(0);
        };
        resetTilt = reset;
        window.addEventListener("pointermove", onMove, { passive: true });
        document.documentElement.addEventListener("pointerleave", reset);
        cleanups.push(() => {
          window.removeEventListener("pointermove", onMove);
          document.documentElement.removeEventListener("pointerleave", reset);
        });
      }

      // ----------------------------------------------------------------
      // Entrance, once, only if the section is still below the fold (never hide what's in view).
      // ----------------------------------------------------------------
      if (root.getBoundingClientRect().top > window.innerHeight * 0.85) {
        const radius = getComputedStyle(viewport).borderTopLeftRadius;
        const closed = `inset(100% 0% 0% 0% round ${radius})`;
        const open = `inset(0% 0% 0% 0% round ${radius})`;
        gsap.set(lines, { yPercent: 105 });
        gsap.set(stepIns, { autoAlpha: 0, y: 24 });
        gsap.set(viewport, { clipPath: closed });
        gsap.set(scene, { scale: 1.08 });
        const intro = gsap
          .timeline({ paused: true, onComplete: () => void gsap.set(viewport, { clearProps: "clipPath" }) })
          .to(lines, { yPercent: 0, duration: 0.9, ease: "expo.out", stagger: 0.1 }, 0)
          .to(viewport, { clipPath: open, duration: 1.1, ease: "power3.inOut" }, 0.1)
          .to(scene, { scale: 1, duration: 1.4, ease: "expo.out" }, 0.15)
          .to(stepIns, { autoAlpha: 1, y: 0, duration: 0.7, ease: "power3.out", stagger: 0.07 }, 0.3);
        ScrollTrigger.create({ trigger: root, start: "top 85%", once: true, onEnter: () => void intro.play() });
      }

      return () => cleanups.forEach((fn) => fn());
    },
  );

  return () => mm.revert();
}
