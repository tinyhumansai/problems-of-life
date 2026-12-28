import { useLayoutEffect, useRef } from "react";
import { ArrowRight, FileText, Hourglass, Lightbulb, PenLine, Send, Target } from "lucide-react";
import { Link } from "react-router";
import { formatCents } from "@/shared/api";
import { Avatar, AvatarFallback, AvatarImage, Badge, Button, StatusBadge } from "@/shared/design-system";
import { type Locale, localePath } from "@/shared/i18n";
import { since, shortId } from "../lib/board";
import { leaveMs } from "../lib/motion";
import type { BoardCardData, BoardCopy, ColumnKey, StageCopy, TopicCopy } from "../types";

const kindIcons = { proposal: Lightbulb, formalization: PenLine, problem: Target, answer: Send } as const;

interface BoardCardProps {
  card: BoardCardData;
  column: ColumnKey;
  copy: BoardCopy;
  stages: StageCopy;
  topics: TopicCopy;
  locale: Locale;
  now: number;
  /** Arrived since the last update: outlined for a moment, and a "New" badge under reduced motion. */
  arrived: boolean;
  reduced: boolean;
  /** It left the board in the last update: drawn a moment longer while it fades and folds away. */
  leaving?: boolean;
}

/** One card: what it is, its title, where it belongs, and who or what moved it last. */
export function BoardCard({ card, column, copy, stages, topics, locale, now, arrived, reduced, leaving = false }: BoardCardProps) {
  const self = useRef<HTMLLIElement>(null);
  useLayoutEffect(() => {
    const element = self.current;
    if (!leaving || !element || typeof element.animate !== "function") return;
    // The column's gap-3 (0.75rem) after the card folds away with it, so the cards below close up smoothly.
    const fade = element.animate(
      [
        { opacity: 1, height: `${element.offsetHeight}px` },
        { opacity: 0, height: "0px", paddingTop: "0px", paddingBottom: "0px", borderWidth: "0px", marginBottom: "-0.75rem" },
      ],
      { duration: leaveMs, easing: "ease-in", fill: "forwards" },
    );
    return () => fade.cancel();
  }, [leaving]);
  const Icon = kindIcons[card.kind as keyof typeof kindIcons] ?? FileText;
  const kind = copy.kinds[card.kind as keyof typeof copy.kinds] ?? card.kind;
  const path = card.link ? localePath(locale, card.link) : null;
  const topic = card.topic ? (topics[card.topic as keyof TopicCopy] ?? card.topic) : null;
  const where = card.pieceOf ? copy.pieceOf.replace("{title}", card.pieceOf.title) : topic;
  const time = (
    <time dateTime={card.at} className="shrink-0 font-mono text-xs whitespace-nowrap text-muted-foreground tabular-nums">
      {since(card.at, now, locale)}
    </time>
  );

  return (
    <li
      ref={self}
      data-card={card.key}
      data-leaving={leaving || undefined}
      aria-hidden={leaving || undefined}
      inert={leaving || undefined}
      data-arrived={arrived || undefined}
      className={`board-card group relative flex flex-col gap-3 rounded-lg border border-line bg-surface p-4 transition-colors hover:border-muted-foreground/40 ${arrived ? "board-arrived" : ""} ${leaving ? "board-leaving" : ""}`}
    >
      <div className="flex items-center gap-2">
        <Badge variant="outline" className="gap-1 border-line text-muted-foreground">
          <Icon aria-hidden />
          {kind}
        </Badge>
        {arrived && reduced && <Badge variant="outline" className="border-proved/40 text-proved">{copy.new}</Badge>}
        {card.bountyCents ? (
          <span className="ms-auto font-mono text-sm font-semibold text-ink tabular-nums">
            {copy.bounty.replace("{amount}", formatCents(card.bountyCents, locale))}
          </span>
        ) : null}
      </div>

      <div className="min-w-0">
        <p className="font-mono text-xs text-muted-foreground" title={card.id}>{shortId(card.id)}</p>
        <h3 className="mt-1 line-clamp-3 text-[0.95rem] leading-snug font-semibold text-ink">
          {path ? (
            <Link to={path} className="after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none hover:underline">
              {card.title}
            </Link>
          ) : (
            card.title
          )}
        </h3>
        {where && <p className="mt-1.5 line-clamp-1 text-sm text-muted-foreground">{where}</p>}
        {card.pieces && card.pieces.total > 0 && <Pieces proved={card.pieces.proved} total={card.pieces.total} label={copy.pieces} />}
      </div>

      <div className="mt-auto flex min-h-8 items-center gap-2 border-t border-line pt-3">
        <Footer card={card} column={column} copy={copy} stages={stages} locale={locale} path={path} />
        <span className="ms-auto">{time}</span>
        {column === "open" && path && (
          <Button asChild size="sm" className="relative z-[1]">
            <Link to={path} aria-label={copy.proveLabel.replace("{title}", card.title)}>
              {copy.prove}
              <ArrowRight aria-hidden className="rtl:rotate-180" />
            </Link>
          </Button>
        )}
      </div>
    </li>
  );
}

/** "2 of 5 pieces proved", with a thin bar beside the words (the words carry it). */
function Pieces({ proved, total, label }: { proved: number; total: number; label: string }) {
  const share = Math.min(1, Math.max(0, proved / total));
  return (
    <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
      <span aria-hidden className="h-1 w-16 overflow-hidden rounded-full bg-band">
        <span className="block h-full rounded-full bg-proved" style={{ width: `${share * 100}%` }} />
      </span>
      <span>{label.replace("{proved}", String(proved)).replace("{total}", String(total))}</span>
    </div>
  );
}

function Actor({ card, locale }: { card: BoardCardData; locale: Locale }) {
  if (!card.actor) return null;
  const { handle, avatarUrl } = card.actor;
  return (
    <Link to={localePath(locale, `/u/${handle}`)} className="relative z-[1] inline-flex min-w-0 items-center gap-1.5 text-sm font-semibold text-ink hover:underline">
      <Avatar className="size-5">
        {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
        <AvatarFallback className="text-[0.6rem]">{handle.slice(0, 1).toUpperCase()}</AvatarFallback>
      </Avatar>
      <span className="truncate">@{handle}</span>
    </Link>
  );
}

/** The left of the footer: a verdict for the last three columns, otherwise who sent it and where it waits. */
function Footer({ card, column, copy, stages, locale, path }: { card: BoardCardData; column: ColumnKey; copy: BoardCopy; stages: StageCopy; locale: Locale; path: string | null }) {
  if (column === "proved") {
    return (
      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
        <StatusBadge status="proved" label={card.provedByPieces ? copy.status.provedByPieces : copy.status.proved} />
        {card.firstProof && !card.provedByPieces && <Badge variant="outline" className="text-proved">{copy.status.firstProof}</Badge>}
        <Actor card={card} locale={locale} />
      </span>
    );
  }
  if (column === "not_proved") {
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <StatusBadge status="refuted" label={copy.status.notProved} />
        <Actor card={card} locale={locale} />
      </span>
    );
  }
  if (column === "rejected") {
    return <Badge variant="outline" className="border-line font-semibold text-muted-foreground">{copy.status.rejected}</Badge>;
  }
  if (column === "open") {
    return path ? null : <StatusBadge status="open" label={copy.status.open} />;
  }
  const stage = card.stage ? (stages[card.stage as keyof StageCopy] ?? null) : null;
  return (
    <span className="flex min-w-0 flex-col gap-1">
      {card.actor ? <Actor card={card} locale={locale} /> : card.byPipeline ? <span className="text-sm text-muted-foreground">{copy.byPipeline}</span> : null}
      {stage && (
        <span className="inline-flex items-center gap-1 text-xs text-proved">
          <Hourglass aria-hidden className="size-3" />
          {stage}
        </span>
      )}
    </span>
  );
}
