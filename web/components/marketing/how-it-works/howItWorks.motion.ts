/**
 * Scroll motion for How It Works, loaded as its own chunk after first paint.
 *
 * - The stage is sticky in CSS; this only scrubs one timeline with the scroll position
 *   (ScrollTrigger, no pinning, no wheel capture). The timeline turns the dial (--p on the dial,
 *   one notch per step) and moves the scene through its beats in step with it.
 * - The scene's pose lives in unitless custom properties (--ax, --lift, --paste …) that the CSS
 *   turns into transforms. The WebGL layer (howItWorks.gl.ts) reads the same properties, so this
 *   file never needs to know whether WebGL is on.
 * - Rules from the hero timeline apply: every animated property is set at t = 0, then only
 *   set/to, so scrubbing backwards is exact.
 * - gsap.matchMedia rebuilds on a desktop ↔ phone switch and does nothing under reduced motion
 *   (the CSS then shows the finished composition).
 */
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { CARDS, COPY, POSES, TIMELINE as T, type Layout, type Pose } from "./howItWorks.data";

gsap.registerPlugin(ScrollTrigger);

const TILT = { x: 4, y: 5 };

/** { ax: 8, … } → { "--ax": 8, … } */
function poseProps(pose: Pose): gsap.TweenVars {
  const props: gsap.TweenVars = {};
  for (const [key, value] of Object.entries(pose)) props[`--${key}`] = value;
  return props;
}

export function createHowItWorksMotion(root: HTMLElement): () => void {
  const one = (name: string) => {
    const el = root.querySelector<HTMLElement>(`[data-hiw="${name}"]`);
    if (!el) throw new Error(`How It Works: missing [data-hiw="${name}"]`);
    return el;
  };
  const all = (name: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-hiw="${name}"]`));

  const intro = one("intro");
  const track = one("track");
  const stage = one("stage");
  const dial = one("dial");
  const wheel = one("wheel");
  const viewport = one("viewport");
  const scene = one("scene");
  const tilt = one("tilt");
  const world = one("world");
  const hint = one("hint");
  const direction = one("direction");
  const rr = one("rr");
  const executePop = one("executePop");
  const executeLabel = one("executeLabel");
  const placedLabel = one("placedLabel");
  const levels = all("level");
  const cards = all("card");
  const cardPops = all("cardPop");
  const cardRisk = all("cardRisk");
  const cardFilled = all("cardFilled");
  const lines = all("line");
  const lede = one("lede");
  const stepIns = all("stepIn");
  const steps = all("step");
  const lastStep = COPY.steps.length;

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
      // The active step follows the dial: it changes halfway through each turn.
      // ----------------------------------------------------------------
      let step = 0;
      const syncStep = () => {
        const p = parseFloat(dial.style.getPropertyValue("--p")) || 0;
        const next = Math.min(lastStep, Math.max(1, Math.round(p) + 1));
        if (next === step) return;
        step = next;
        stage.dataset.step = String(next);
        steps.forEach((element, index) => {
          if (index + 1 === next) element.setAttribute("aria-current", "step");
          else element.removeAttribute("aria-current");
        });
      };

      // ----------------------------------------------------------------
      // The story, 0 → 1 over the hold.
      // ----------------------------------------------------------------
      const tl = gsap.timeline({ defaults: { ease: "none" }, onUpdate: syncStep });
      tl.set(dial, { "--p": 0 }, 0)
        .set(world, { ...poseProps(poses.A), "--paste": 0, "--shadow": 0 }, 0)
        .set(hint, { autoAlpha: 1, scale: 1 }, 0)
        .set(direction, { autoAlpha: 1, scale: 1 }, 0)
        .set(levels, { autoAlpha: 0, scale: 0.85 }, 0)
        .set(rr, { autoAlpha: 0, scale: 0.85 }, 0)
        .set(cards, { "--x": cam.origin.x, "--y": cam.origin.y, "--z": cam.origin.z }, 0)
        .set(cardPops, { autoAlpha: 0, scale: 0.5 }, 0)
        .set(executePop, { autoAlpha: 0, scale: 0.85 }, 0)
        .set(executeLabel, { autoAlpha: 1 }, 0)
        .set(placedLabel, { autoAlpha: 0 }, 0)
        .set(cardRisk, { autoAlpha: 1 }, 0)
        .set(cardFilled, { autoAlpha: 0 }, 0);

      // The dial turns one notch between each pair of steps.
      T.turns.forEach((turn, i) => {
        tl.to(dial, { "--p": i + 1, duration: turn.duration, ease: "power2.inOut" }, turn.at);
      });

      // Step 1 → 2: the chart is pasted and the screen wakes with it.
      tl.to(hint, { autoAlpha: 0, scale: 0.92, duration: 0.04 }, T.hintOut)
        .to(world, { "--paste": 1, duration: T.paste.duration, ease: "power2.out" }, T.paste.at)

        // Step 2 → 3: the slab lies back, the box lifts off it and its levels are read.
        .to(direction, { autoAlpha: 0, scale: 0.9, duration: 0.04 }, T.directionOut)
        .to(world, { ...poseProps(poses.B), duration: T.toB.duration, ease: "power2.inOut" }, T.toB.at)
        .to(world, { "--shadow": 1, duration: T.liftShadow.duration }, T.liftShadow.at)
        .to(levels, { autoAlpha: 1, scale: 1, duration: T.pills.duration, stagger: T.pills.stagger, ease: "power3.out" }, T.pills.at)
        .to(rr, { autoAlpha: 1, scale: 1, duration: 0.05, ease: "power3.out" }, T.rr.in)

        // Step 3 → 4: the camera pulls back and the accounts fan out of the box.
        .to(world, { ...poseProps(poses.C), duration: T.toC.duration, ease: "power2.inOut" }, T.toC.at)
        .to(rr, { autoAlpha: 0, scale: 0.9, duration: 0.04 }, T.rr.out);
      // On a phone the cards cover the box, so its level pills step aside.
      if (layout === "phone") tl.to(levels, { autoAlpha: 0, duration: 0.04 }, T.rr.out);
      cards.forEach((card, i) => {
        const at = T.cards.at + i * T.cards.stagger;
        const to = cam.cards[i];
        tl.to(card, { "--x": to.x, "--y": to.y, "--z": to.z, duration: T.cards.travel, ease: "power3.out" }, at).to(
          cardPops[i],
          { autoAlpha: 1, scale: 1, duration: T.cards.fade, ease: "power3.out" },
          at,
        );
      });

      // Step 4 → 5: Execute, then it becomes Placed and each account reports its fill.
      tl.to(executePop, { autoAlpha: 1, scale: 1, duration: 0.05, ease: "power3.out" }, T.execute)
        .to(executeLabel, { autoAlpha: 0, duration: T.placed.duration }, T.placed.at)
        .to(placedLabel, { autoAlpha: 1, duration: T.placed.duration }, T.placed.at)
        .to(cardRisk, { autoAlpha: 0, duration: T.placed.duration, stagger: T.placed.stagger }, T.placed.at)
        .to(cardFilled, { autoAlpha: 1, duration: T.placed.duration, stagger: T.placed.stagger }, T.placed.at);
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
      syncStep();
      cleanups.push(() => {
        delete stage.dataset.step;
        steps.forEach((element) => element.removeAttribute("aria-current"));
      });

      // ----------------------------------------------------------------
      // Pointer tilt while the stage is held (desktop, mouse only). It is written as --tx/--ty
      // so the WebGL layer can read it as it reads the pose.
      // ----------------------------------------------------------------
      if (desktop && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
        const angle = { x: 0, y: 0 };
        const apply = () => {
          tilt.style.setProperty("--tx", angle.x.toFixed(3));
          tilt.style.setProperty("--ty", angle.y.toFixed(3));
        };
        const rx = gsap.quickTo(angle, "x", { duration: 0.9, ease: "power3.out", onUpdate: apply });
        const ry = gsap.quickTo(angle, "y", { duration: 0.9, ease: "power3.out", onUpdate: apply });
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
          tilt.style.removeProperty("--tx");
          tilt.style.removeProperty("--ty");
        });
      }

      // ----------------------------------------------------------------
      // Entrances, once each, only for what is still below the fold (never hide what's in view).
      // ----------------------------------------------------------------
      const below = (element: HTMLElement) => element.getBoundingClientRect().top > window.innerHeight * 0.85;

      if (below(intro)) {
        gsap.set(lines, { yPercent: 105 });
        gsap.set(lede, { autoAlpha: 0, y: 24 });
        const enter = gsap
          .timeline({ paused: true })
          .to(lines, { yPercent: 0, duration: 0.9, ease: "expo.out", stagger: 0.1 }, 0)
          .to(lede, { autoAlpha: 1, y: 0, duration: 0.8, ease: "power3.out" }, 0.2);
        ScrollTrigger.create({ trigger: intro, start: "bottom 92%", once: true, onEnter: () => void enter.play() });
      }

      if (below(track)) {
        // The viewport opens upward. Its inset is tweened as a number and written whole each frame:
        // tweening the clip-path string mismatches Chrome's shortened computed form, which skews
        // the left inset and shrinks the corner radius mid-reveal.
        const radius = getComputedStyle(viewport).borderTopLeftRadius;
        const reveal = { inset: 100 };
        const clip = () => {
          viewport.style.clipPath = `inset(${reveal.inset}% 0% 0% 0% round ${radius})`;
        };
        // The signature move: the dial swings into place along its own arc.
        gsap.set(wheel, { rotation: 34, autoAlpha: 0 });
        gsap.set(stepIns, { autoAlpha: 0, y: 24 });
        clip();
        cleanups.push(() => viewport.style.removeProperty("clip-path"));
        gsap.set(scene, { scale: 1.08 });
        const enter = gsap
          .timeline({ paused: true, onComplete: () => void viewport.style.removeProperty("clip-path") })
          .to(wheel, { rotation: 0, autoAlpha: 1, duration: 1.4, ease: "expo.out" }, 0)
          .to(reveal, { inset: 0, duration: 1.1, ease: "power3.inOut", onUpdate: clip }, 0.05)
          .to(scene, { scale: 1, duration: 1.4, ease: "expo.out" }, 0.1)
          .to(stepIns, { autoAlpha: 1, y: 0, duration: 0.7, ease: "power3.out", stagger: 0.07 }, 0.3);
        ScrollTrigger.create({ trigger: track, start: "top 80%", once: true, onEnter: () => void enter.play() });
      }

      return () => cleanups.forEach((fn) => fn());
    },
  );

  return () => mm.revert();
}
