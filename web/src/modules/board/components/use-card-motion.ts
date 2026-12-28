import { type RefObject, useLayoutEffect, useRef } from "react";
import { earlierKey, slideEasing, slideMs, travelEasing, travelMs } from "../lib/motion";

/** Where a card sat, from the scroller's top-left, ignoring any transform a running animation gives it. */
interface Spot {
  x: number;
  y: number;
  width: number;
  height: number;
  column: string | undefined;
}

const spotOf = (card: HTMLElement): Spot => ({
  x: card.offsetLeft,
  y: card.offsetTop,
  width: card.offsetWidth,
  height: card.offsetHeight,
  column: card.closest<HTMLElement>("[data-column]")?.dataset.column,
});

/** True when a spot was in the part of the scroller and of the window a reader could see. */
function onScreen(spot: Spot, scroller: HTMLElement): boolean {
  const across = spot.x + spot.width > scroller.scrollLeft && spot.x < scroller.scrollLeft + scroller.clientWidth;
  const top = scroller.getBoundingClientRect().top + spot.y;
  return across && top < window.innerHeight && top + spot.height > 0;
}

/**
 * Moves the board's cards when a new answer changes it (FLIP). Each render it notes where every card sits;
 * when `version` (the board on screen) changed since the last render, each card that sat elsewhere before
 * is drawn back there and played to its new place: across columns when its stage changed, a short slide
 * when its column only made room. A card whose old place was out of sight just appears, with its
 * arrival ring. Nothing moves under reduced motion, and a render for any other reason (the search, the
 * clock) only notes the places. The scroller must be the cards' offset parent (position: relative).
 */
export function useCardMotion(scroller: RefObject<HTMLElement | null>, version: unknown, reduced: boolean) {
  const last = useRef<{ version: unknown; spots: Map<string, Spot> } | null>(null);
  const running = useRef(new Map<string, Animation>());

  useLayoutEffect(() => {
    const root = scroller.current;
    if (!root) {
      last.current = null;
      return;
    }
    const cards = [...root.querySelectorAll<HTMLElement>("li[data-card]:not([data-leaving])")];
    const spots = new Map(cards.map((card) => [card.dataset.card!, spotOf(card)]));
    const previous = last.current;
    last.current = { version, spots };
    if (!previous || previous.version === version || reduced) return;

    const before = new Set(previous.spots.keys());
    const now = new Set(spots.keys());
    for (const card of cards) {
      const key = card.dataset.card!;
      const was = earlierKey(key, before, now);
      if (!was || typeof card.animate !== "function") continue;
      const from = previous.spots.get(was)!;
      const to = spots.get(key)!;
      const dx = from.x - to.x;
      const dy = from.y - to.y;
      if (!dx && !dy) continue;
      const travel = from.column !== to.column;
      if (travel && !onScreen(from, root)) continue;
      running.current.get(key)?.cancel();
      if (travel) card.dataset.travelling = "";
      const animation = card.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "translate(0px, 0px)" }], {
        duration: travel ? travelMs : slideMs,
        easing: travel ? travelEasing : slideEasing,
      });
      running.current.set(key, animation);
      const done = () => {
        delete card.dataset.travelling;
        if (running.current.get(key) === animation) running.current.delete(key);
      };
      animation.onfinish = done;
      animation.oncancel = done;
    }
  });
}
