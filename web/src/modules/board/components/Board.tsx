import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, Search, X } from "lucide-react";
import { Button, Input, Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/design-system";
import { BoardDocument, fieldState, useQuery } from "@/shared/graphql";
import { type Locale, plural } from "@/shared/i18n";
import type { Dictionary } from "@/shared/i18n/dictionaries";
import { useArrivals, useNow, useReducedMotion } from "@/shared/time";
import { Fetched } from "@/modules/problems";
import { arrivalId, arrivalMs, boardLimit, boardPollMs, countsOf, deltasOf, knownColumns, matches, pace, since } from "../lib/board";
import { type LeavingCard, leaveMs, leavingOf } from "../lib/motion";
import type { BoardCopy, BoardData, StageCopy, TopicCopy } from "../types";
import { BoardColumn } from "./BoardColumn";
import { BoardOverview } from "./BoardOverview";
import { useCardMotion } from "./use-card-motion";

const variables = { limit: boardLimit } as const;

interface BoardProps {
  copy: BoardCopy;
  stages: StageCopy;
  topics: TopicCopy;
  load: Dictionary["problems"]["load"];
  locale: Locale;
}

type View = "live" | "overview";

/**
 * The live board: every problem, proposal and answer in the column of its stage now. It asks again every
 * 10 s while the tab is in view; Pause holds what is on screen. A card that arrived since the last answer
 * is outlined for a moment, and each column says how its count moved. Cards move: one whose stage changed
 * travels to its new column, the others make room, and one that left the board fades away.
 */
export function Board({ copy, stages, topics, load, locale }: BoardProps) {
  const [paused, setPaused] = useState(false);
  // The answer is kept as long as the server keeps it (max-age=10), so pausing or resuming, which restarts
  // the query, reuses it instead of asking again.
  const query = useQuery(BoardDocument, variables, { ttl: boardPollMs, poll: paused ? undefined : boardPollMs });
  const state = fieldState(query, (data) => data.board, "board");
  const incoming = state.kind === "ready" ? state.data : null;

  // What is on screen follows the newest answer, unless paused; the counts before it give each column's change.
  const [shown, setShown] = useState<BoardData | null>(null);
  const [before, setBefore] = useState<Record<string, number> | null>(null);
  // Cards that left the board in the last update, drawn a moment longer so they fade instead of vanishing.
  const [leaving, setLeaving] = useState<readonly LeavingCard[]>([]);
  const reduced = useReducedMotion();
  if (incoming && incoming !== shown && (!paused || shown === null)) {
    setBefore(shown ? countsOf(shown) : null);
    setLeaving(shown && !reduced ? leavingOf(shown, incoming) : []);
    setShown(incoming);
  }
  useEffect(() => {
    if (!leaving.length) return;
    const timer = setTimeout(() => setLeaving([]), leaveMs + 50);
    return () => clearTimeout(timer);
  }, [leaving]);

  const columns = useMemo(() => (shown ? knownColumns(shown) : []), [shown]);
  const deltas = useMemo(() => (shown ? deltasOf(before, shown) : {}), [before, shown]);
  const ids = useMemo(() => (shown ? columns.flatMap((column) => column.items.map((card) => arrivalId(column.key, card))) : null), [shown, columns]);
  const arrived = useArrivals(ids, arrivalMs);
  const now = useNow(1_000);

  const [search, setSearch] = useState("");
  const [view, setView] = useState<View>("live");
  const field = useRef<HTMLInputElement>(null);
  // "/" jumps to the search, as on most boards, unless the reader is already typing somewhere.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      event.preventDefault();
      field.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const scroller = useRef<HTMLDivElement>(null);
  useCardMotion(scroller, shown, reduced);
  const scroll = (direction: 1 | -1) => {
    const element = scroller.current;
    if (!element) return;
    const rtl = getComputedStyle(element).direction === "rtl";
    const step = (element.querySelector("section")?.getBoundingClientRect().width ?? 300) + 16;
    element.scrollBy({ left: step * direction * (rtl ? -1 : 1), behavior: reduced ? "auto" : "smooth" });
  };

  const loaded = shown ? ({ kind: "ready", data: shown } as const) : state;
  const filtered = search.trim().length > 0;

  return (
    <div className="pt-8 pb-16 sm:pt-12">
      <h1 className="font-display text-4xl font-bold tracking-tight sm:text-6xl">{copy.title}</h1>
      <p className="mt-4 max-w-3xl text-lg text-muted-foreground">{copy.lede}</p>

      <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-3">
        <LiveLine board={shown} paused={paused} copy={copy} locale={locale} now={now} reduced={reduced} />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setPaused((p) => !p)}
          aria-pressed={paused}
          aria-label={paused ? copy.live.resumeLabel : copy.live.pauseLabel}
          className="font-semibold underline-offset-4 hover:underline"
        >
          {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
          {paused ? copy.live.resume : copy.live.pause}
        </Button>
        <div className="relative ms-auto w-full sm:w-80">
          <Search aria-hidden className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={field}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={copy.search.placeholder}
            aria-label={copy.search.label}
            className="h-10 ps-9 pe-9"
          />
          {filtered ? (
            <button type="button" onClick={() => setSearch("")} aria-label={copy.search.clear} className="absolute end-2 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:text-ink">
              <X aria-hidden className="size-4" />
            </button>
          ) : (
            <kbd aria-hidden className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 rounded border border-line px-1.5 font-mono text-xs text-muted-foreground">/</kbd>
          )}
        </div>
      </div>

      <Tabs value={view} onValueChange={(value) => setView(value as View)} className="mt-6">
        <div className="flex items-center gap-2">
          <TabsList aria-label={copy.views.label} className="bg-band">
            <TabsTrigger value="live">{copy.views.live}</TabsTrigger>
            <TabsTrigger value="overview">{copy.views.overview}</TabsTrigger>
          </TabsList>
          {view === "live" && shown && (
            <span className="ms-auto hidden gap-1 sm:flex">
              <Button variant="outline" size="icon" onClick={() => scroll(-1)} aria-label={copy.scroll.back}>
                <ChevronLeft aria-hidden className="rtl:rotate-180" />
              </Button>
              <Button variant="outline" size="icon" onClick={() => scroll(1)} aria-label={copy.scroll.forward}>
                <ChevronRight aria-hidden className="rtl:rotate-180" />
              </Button>
            </span>
          )}
        </div>

        <Fetched state={loaded} reload={query.reload} copy={load} className="mt-6">
          {() => (
            <>
              <TabsContent value="live" className="mt-4">
                {filtered && columns.every((column) => !column.items.some((card) => matches(card, search))) && (
                  <p role="status" className="mb-4 text-sm text-muted-foreground">{copy.search.none.replace("{query}", search.trim())}</p>
                )}
                <div ref={scroller} className="board-scroller relative -mx-5 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pb-6 sm:-mx-8 sm:scroll-px-8 sm:px-8">
                  {columns.map((column) => (
                    <BoardColumn
                      key={column.key}
                      column={column}
                      cards={filtered ? column.items.filter((card) => matches(card, search)) : column.items}
                      leaving={leaving.filter((gone) => gone.column === column.key && (!filtered || matches(gone.card, search)))}
                      filtered={filtered}
                      delta={deltas[column.key]}
                      arrived={arrived}
                      copy={copy}
                      stages={stages}
                      topics={topics}
                      locale={locale}
                      now={now}
                      reduced={reduced}
                    />
                  ))}
                </div>
              </TabsContent>
              <TabsContent value="overview" className="mt-4">
                <BoardOverview columns={columns} copy={copy} locale={locale} />
              </TabsContent>
            </>
          )}
        </Fetched>
      </Tabs>
    </div>
  );
}

/** "Live · about 2 changes a minute · last change 3 sec. ago", ticking each second. */
function LiveLine({ board, paused, copy, locale, now, reduced }: { board: BoardData | null; paused: boolean; copy: BoardCopy; locale: Locale; now: number; reduced: boolean }) {
  const speed = board ? pace(board.changesLastHour) : null;
  const speedText = !speed ? null : speed.kind === "quiet" ? copy.live.quiet : plural(locale, copy.live[speed.kind], speed.count);
  return (
    <p data-live className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <span className="inline-flex items-center gap-2 font-semibold text-ink">
        <span aria-hidden className={`size-2 rounded-full ${paused ? "bg-muted-foreground" : `bg-proved ${reduced ? "" : "activity-dot"}`}`} />
        {paused ? copy.live.paused : copy.live.on}
      </span>
      {speedText && (
        <>
          <span aria-hidden className="text-muted-foreground">·</span>
          <span className="text-ink">{speedText}</span>
        </>
      )}
      {board?.lastChangeAt && (
        <span className="text-muted-foreground tabular-nums">{copy.live.last.replace("{time}", since(board.lastChangeAt, now, locale))}</span>
      )}
    </p>
  );
}
