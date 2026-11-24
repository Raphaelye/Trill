import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export function createFeaturesMotion(root: HTMLElement): () => void {
  const stage = root.querySelector<HTMLElement>('[data-features="stage"]');
  const track = root.querySelector<HTMLOListElement>('[data-features="track"]');
  const cards = Array.from(root.querySelectorAll<HTMLElement>('[data-features="card"]'));
  const progress = root.querySelector<HTMLElement>('[data-features="progress"]');
  const segments = progress ? Array.from(progress.children) : [];

  if (!stage || !track || !progress || cards.length === 0) {
    throw new Error("Features: missing scroll-story elements");
  }

  const media = gsap.matchMedia();
  media.add("(min-width: 1024px) and (min-height: 720px) and (prefers-reduced-motion: no-preference)", () => {
    root.dataset.motion = "ready";
    const cardPosition = (card: HTMLElement) =>
      stage.clientWidth / 2 - (card.offsetLeft + card.offsetWidth / 2);
    let activeIndex = -1;

    const updateCards = () => {
      const x = Number(gsap.getProperty(track, "x"));
      let closestDistance = Number.POSITIVE_INFINITY;
      let closestIndex = 0;

      cards.forEach((card, index) => {
        const distance = (card.offsetLeft + card.offsetWidth / 2 + x - stage.clientWidth / 2) / stage.clientWidth;
        const distanceFromCenter = Math.abs(distance);
        if (distanceFromCenter < closestDistance) {
          closestDistance = distanceFromCenter;
          closestIndex = index;
        }
        gsap.set(card, {
          rotationY: gsap.utils.clamp(-18, 18, -distance * 24),
          scale: 1 - Math.min(distanceFromCenter, 1) * 0.075,
          opacity: 1 - Math.min(distanceFromCenter, 1) * 0.38,
        });
      });

      if (closestIndex !== activeIndex) {
        activeIndex = closestIndex;
        cards.forEach((card, index) => {
          if (index === activeIndex) {
            card.dataset.active = "true";
            card.dataset.seen = "true";
            card.setAttribute("aria-current", "step");
            segments[index]?.setAttribute("data-current", "true");
          } else {
            delete card.dataset.active;
            card.removeAttribute("aria-current");
            segments[index]?.removeAttribute("data-current");
          }
        });
      }
    };

    const timeline = gsap.timeline({ onUpdate: updateCards });
    timeline.fromTo(
      track,
      { x: () => cardPosition(cards[0]) },
      { x: () => cardPosition(cards[cards.length - 1]), duration: 1, ease: "none" },
    );
    const trigger = ScrollTrigger.create({
      trigger: root,
      start: "top top",
      end: "bottom bottom",
      scrub: 0.6,
      animation: timeline,
      invalidateOnRefresh: true,
      onRefresh: updateCards,
    });

    updateCards();

    return () => {
      trigger.kill();
      timeline.kill();
      delete root.dataset.motion;
      cards.forEach((card) => {
        gsap.set(card, { clearProps: "transform,opacity" });
        delete card.dataset.active;
        delete card.dataset.seen;
        card.removeAttribute("aria-current");
      });
      segments.forEach((segment) => segment.removeAttribute("data-current"));
    };
  });

  return () => media.revert();
}
