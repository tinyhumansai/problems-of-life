import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router";
import { Pause, Play } from "lucide-react";
import { AnimatedNumber, Button } from "@/shared/design-system";
import { type Locale, localePath } from "@/shared/i18n";
import { ActivityDocument, useQuery } from "@/shared/graphql";
import { type ActivityCopy, type ActivityItemData } from "../lib/describe";
import { useNow, useReducedMotion } from "@/shared/time";
import { feedOptions, feedVariables } from "../lib/feed";
import { fill } from "../lib/fill";
import { ActivityItem } from "./ActivityItem";

// The live strip under the header. Shows the newest public events and keeps them moving; new data waits for
// the loop to restart so nothing jumps under the reader. It is not announced to screen readers (a moving
// strip would talk over the page); its links are the way in.

const SCROLL_PX_PER_SECOND = 40;
const SINGLE_ITEM_MS = 6_000;
/** The plural form for a count, with {count} left in, so the number can be its own element. */
function pluralForm(locale: Locale, forms: Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }, count: number): string {
  return forms[new Intl.PluralRules(locale).select(count)] ?? forms.other;
}

/** These pages have no strip: sign-in and the welcome page. */
const HIDDEN_PATHS = ["/login", "/welcome"];

interface ActivityTickerProps {
  copy: ActivityCopy;
  locale: Locale;
}

const keyOf = (items: readonly ActivityItemData[]) => JSON.stringify(items);

export function ActivityTicker({ copy, locale }: ActivityTickerProps) {
  const { pathname } = useLocation();
  const hidden = HIDDEN_PATHS.includes(pathname);
  const { state } = useQuery(ActivityDocument, hidden ? null : feedVariables, feedOptions);
  const incoming = state.kind === "ready" ? state.data.activity?.items ?? null : null;
  const waiting = state.kind === "ready" ? state.data.activity?.waiting ?? null : null;

  const now = useNow();
  const reduced = useReducedMotion();
  const [paused, setPaused] = useState(false);
  const [hold, setHold] = useState(false);

  // What is on screen, and the newer list waiting for the loop to restart. New data is taken in while
  // rendering (React's pattern for state that follows a prop), so nothing shows a frame late.
  const [shown, setShown] = useState<ActivityItemData[] | null>(null);
  const [pending, setPending] = useState<ActivityItemData[] | null>(null);
  const [seen, setSeen] = useState<ActivityItemData[] | null>(null);

  // Measured: the list is wider than the strip, so it moves. Narrower lists stay still.
  const viewport = useRef<HTMLDivElement>(null);
  const firstList = useRef<HTMLUListElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [seconds, setSeconds] = useState(60);
  const moving = overflow && !reduced;
  // New data waits for the loop, unless the strip is still, paused, or in single-item mode.
  const waitForLoop = moving && !paused;

  if (incoming !== seen) {
    setSeen(incoming);
    if (incoming) {
      if (shown === null || keyOf(incoming) === keyOf(shown)) {
        setShown(incoming);
        setPending(null);
      } else if (waitForLoop) {
        setPending(incoming);
      } else {
        setShown(incoming);
        setPending(null);
      }
    }
  }
  const current = pending && !waitForLoop ? pending : shown;

  // The list is read through its ref when it measures: the mode change replaces the element, so an element
  // captured earlier is already out of the page. It measures again when the mode or the items change.
  useEffect(() => {
    const box = viewport.current;
    if (!box) return;
    const measure = () => {
      const list = firstList.current;
      if (!list) return;
      setOverflow(list.scrollWidth > box.clientWidth);
      setSeconds(Math.max(20, Math.round(list.scrollWidth / SCROLL_PX_PER_SECOND)));
    };
    const frame = requestAnimationFrame(measure);
    if (typeof ResizeObserver === "undefined") return () => cancelAnimationFrame(frame);
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [current, moving]);

  const applyPending = () => {
    if (pending) {
      setShown(pending);
      setPending(null);
    }
  };

  // Single-item mode: one item at a time, the next every few seconds.
  const [index, setIndex] = useState(0);
  const count = current?.length ?? 0;
  useEffect(() => {
    if (!reduced || paused || hold || count < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % count), SINGLE_ITEM_MS);
    return () => clearInterval(timer);
  }, [reduced, paused, hold, count]);

  if (hidden || state.kind === "off" || (state.kind === "error" && !current)) return null;
  const canPause = moving || (reduced && count > 1);

  const rows = (items: ActivityItemData[], tabbable: boolean) =>
    items.map((item) => <ActivityItem key={item.id} item={item} copy={copy} locale={locale} now={now} tabbable={tabbable} />);

  let body: ReactNode;
  if (!current) {
    body = <div className="h-3 w-64 animate-pulse rounded bg-muted" aria-hidden />;
  } else if (current.length === 0) {
    body = <p className="text-sm text-muted-foreground">{copy.empty}</p>;
  } else if (reduced) {
    const item = current[index % current.length];
    body = <ul className="flex items-center"><ActivityItem item={item} copy={copy} locale={locale} now={now} tabbable /></ul>;
  } else if (moving) {
    body = (
      <div
        className="activity-track flex w-max"
        data-paused={paused || undefined}
        style={{ "--activity-duration": `${seconds}s` } as CSSProperties}
        onAnimationIteration={applyPending}
      >
        <ul ref={firstList} className="flex shrink-0 items-center gap-6 pe-6">{rows(current, true)}</ul>
        <ul aria-hidden className="flex shrink-0 items-center gap-6 pe-6">{rows(current, false)}</ul>
      </div>
    );
  } else {
    body = <ul ref={firstList} className="flex items-center gap-6">{rows(current, true)}</ul>;
  }

  return (
    <section aria-label={copy.label} className="border-b border-line" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}
      onFocus={() => setHold(true)} onBlur={() => setHold(false)}>
      <div className="mx-auto flex h-9 max-w-site items-center gap-3 px-5 sm:px-8">
        <span className="flex shrink-0 items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
          <span aria-hidden className="activity-dot size-1.5 rounded-full bg-proved" />
          {copy.live}
        </span>
        {waiting && (
          // How many items are in the pipelines now, from the queue's own count. Hidden on phones so the
          // strip stays one line; the number moves only when it changes.
          <Link to={localePath(locale, "/queue")} className="hidden shrink-0 text-xs text-muted-foreground tabular-nums hover:text-ink hover:underline sm:inline" data-waiting>
            {fill(waiting.atLeast ? copy.waitingAtLeast : pluralForm(locale, copy.waiting, waiting.total), {
              count: <AnimatedNumber value={waiting.total} format={(n) => new Intl.NumberFormat(locale).format(n)} />,
            })}
          </Link>
        )}
        <div ref={viewport} className="activity-viewport min-w-0 flex-1 overflow-hidden">{body}</div>
        {canPause ? (
          <Button variant="ghost" size="icon" className="size-7 shrink-0" aria-pressed={paused}
            aria-label={paused ? copy.play : copy.pause} onClick={() => setPaused((p) => !p)}>
            {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
