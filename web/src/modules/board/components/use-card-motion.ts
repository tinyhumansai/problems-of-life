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
 * The spot moved to just outside the edge of what a reader sees, when it was further out: a card whose
 * old place was scrolled away (the column's bottom, below the window) flies in from that edge instead of
 * from thousands of pixels off, or not at all.
 */
function toView(spot: Spot, scroller: HTMLElement): Spot {
  const rootTop = scroller.getBoundingClientRect().top;
  let { x, y } = spot;
  if (rootTop + y > window.innerHeight) y = window.innerHeight - rootTop;
  else if (rootTop + y + spot.height < 0) y = -rootTop - spot.height;
  if (x > scroller.scrollLeft + scroller.clientWidth) x = scroller.scrollLeft + scroller.clientWidth;
  else if (x + spot.width < scroller.scrollLeft) x = scroller.scrollLeft - spot.width;
  return { ...spot, x, y };
}

/**
 * Moves the board's cards when a new answer changes it (FLIP). Each render it notes where every card sits;
 * when `version` (the board on screen) changed since the last render, each card that sat elsewhere before
 * is drawn back there and played to its new place: across columns when its stage changed, a short slide
 * when its column only made room. A card whose old place was out of sight flies in from the edge of the
 * view; one whose old and new places are both out of sight just appears, with its arrival ring. Nothing
 * moves under reduced motion, and a render for any other reason (the search, the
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
      let from = previous.spots.get(was)!;
      const to = spots.get(key)!;
      const travel = from.column !== to.column;
      if (travel) {
        // Travel when either end is in sight; from out of sight, start at the edge of the view.
        if (!onScreen(from, root) && !onScreen(to, root)) continue;
        from = toView(from, root);
      }
      const dx = from.x - to.x;
      const dy = from.y - to.y;
      if (!dx && !dy) continue;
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
