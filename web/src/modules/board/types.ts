import type { BoardQuery } from "@/shared/graphql";
import type { Dictionary } from "@/shared/i18n/dictionaries";

/** The board as GET /api/board sends it (docs/projects/2026-12-28-live-board/plan.md, "The contract"). */
export type BoardData = NonNullable<BoardQuery["board"]>;
export type BoardColumnData = BoardData["columns"][number];
export type BoardCardData = BoardColumnData["items"][number];

/** The columns the site knows, left to right. A column the server leaves out is not drawn. */
export const columnKeys = ["proposed", "stating", "open", "checking", "proved", "not_proved", "rejected"] as const;
export type ColumnKey = (typeof columnKeys)[number];

export type BoardCopy = Dictionary["board"];
/** The queue's names for the stages inside a column ("Waiting for a check"). */
export type StageCopy = Dictionary["queue"]["stages"];
export type TopicCopy = Dictionary["problems"]["topic"];
