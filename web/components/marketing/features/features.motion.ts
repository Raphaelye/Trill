import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/**
 * The pinned desktop story: scrolling through the pin wrapper slides the card track
 * sideways, one card per stretch of scroll. The card nearest the centre is the active one
 * (data-active, aria-current) and plays its interface once (data-seen, see the CSS).
 * Neighbours stay solid dark plates; only their content dims, so the edges read as cards
 * rather than as half-visible text.
 */
export function createFeaturesMotion(root: HTMLElement): () => void {
  const pin = root.querySelector<HTMLElement>('[data-features="pin"]');
  const stage = root.querySelector<HTMLElement>('[data-features="stage"]');
  const track = root.querySelector<HTMLOListElement>('[data-features="track"]');
  const cards = Array.from(root.querySelectorAll<HTMLElement>('[data-features="card"]'));
  const contents = cards.map((card) => card.firstElementChild as HTMLElement | null);
  const progress = root.querySelector<HTMLElement>('[data-features="progress"]');
  const segments = progress ? Array.from(progress.children) : [];

  if (!pin || !stage || !track || !progress || cards.length === 0 || contents.includes(null)) {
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
        // Each card carries its own perspective, so neighbouring tilted cards never share a
        // 3D space and can't cut through each other.
        gsap.set(card, {
          transformPerspective: 1400,
          rotationY: gsap.utils.clamp(-14, 14, -distance * 20),
          scale: 1 - Math.min(distanceFromCenter, 1) * 0.06,
        });
        // Content stays readable mid-slide and fades almost out once a card is a resting
        // neighbour, so the screen edges show plain dark plates rather than cut-off text.
        const fade = gsap.utils.clamp(0, 1, (distanceFromCenter - 0.2) / 0.55);
        gsap.set(contents[index], { opacity: 1 - fade * 0.96 });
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
      trigger: pin,
      start: "top top",
      end: "bottom bottom",
      scrub: 0.6,
      // One step at a time: when scrolling stops, the nearest card settles in the centre.
      // Cards are equal widths, so card centres sit at equal steps of the timeline.
      snap: {
        snapTo: 1 / (cards.length - 1),
        duration: { min: 0.2, max: 0.5 },
        delay: 0.08,
        ease: "power2.inOut",
        // Nearest card only: no flinging past cards on a fast scroll, no forced step forward
        // on a small nudge.
        inertia: false,
        directional: false,
      },
      animation: timeline,
      invalidateOnRefresh: true,
      onRefresh: updateCards,
    });

    updateCards();

    return () => {
      trigger.kill();
      timeline.kill();
      delete root.dataset.motion;
      cards.forEach((card, index) => {
        gsap.set(card, { clearProps: "transform" });
        gsap.set(contents[index], { clearProps: "opacity" });
        delete card.dataset.active;
        delete card.dataset.seen;
        card.removeAttribute("aria-current");
      });
      segments.forEach((segment) => segment.removeAttribute("data-current"));
    };
  });

  return () => media.revert();
}
