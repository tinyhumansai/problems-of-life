import type { AnswerIntake } from "@/shared/answer-intake";
import type { ApiResult } from "@/shared/api";
import { CatalogListDocument, CatalogSiteDocument, errorAt, graphql, type CatalogListQuery, type CatalogSiteQuery, type ProblemPageQuery } from "@/shared/graphql";
import type { Effort, GrandBounty, Kind, PlanCheck, Problem, Reach, Reduction, Topic, UpcomingProblem } from "../types";

// The problems are the API's, read with GraphQL (shared/graphql): the catalog's summaries
// (graphql/catalog-list.graphql), one problem in full (the problem page's query) and the site data (the
// totum release, how answers arrive, the grand bounties, the credit). Nothing is baked into the build. The
// client keeps each answer in memory for CATALOG_TTL, so moving between pages does not ask again; a
// failed request is never kept. Shapes: docs/api.md, "The catalog".

/** One problem as a list shows it. `kind` stated means it cannot be answered yet. */
export interface CatalogSummary {
  id: string;
  title: string;
  kind: Kind | "stated";
  state: "open" | "proved" | "stated";
  answerable: boolean;
  topic: string;
  /** The heading it was listed under where it came from. */
  field: string;
  summary: string;
  tags: string[];
  /**
   * What answering it takes, and how many people it bears on, for the hand-written problems. The API
   * passes them through from the data file; they are optional so an older API still parses.
   */
  effort?: Effort;
  reach?: Reach;
  source: { id: string; label: string; license: string } | null;
  parent: string | null;
  pieces: { total: number; proved: number } | null;
}

/** The credit for one file of problems being stated. */
export interface CatalogSource {
  id: string;
  file: string;
  label: string;
  note: string;
  attribution: string;
  license: string;
  fetched: string;
  count: number;
}

export interface CatalogDetail extends CatalogSummary {
  theorem?: string;
  proves?: string;
  doesNotProve?: string;
  /** problem.json's "source": where the problem comes from. */
  origin?: string;
  statement?: string;
  statementSha256?: string;
  program?: string;
  plan: string | null;
  gap: string | null;
  reduction: Reduction | null;
  children: string[];
  createdAt: string | null;
  /** The object the data file holds, for a problem being stated. */
  entry?: Record<string, unknown>;
  credit?: string;
  sourceInfo: CatalogSource | null;
  provedByPieces?: { at: string } | null;
  planCheck?: PlanCheck | null;
}

export interface CatalogSite {
  totumVersion: string;
  intake: AnswerIntake;
  grandBounties: GrandBounty[];
  sources: CatalogSource[];
}

type GraphSummary = NonNullable<NonNullable<CatalogListQuery["catalog"]>["items"]>[number];
type GraphDetail = NonNullable<ProblemPageQuery["catalogItem"]>;
type GraphSite = NonNullable<CatalogSiteQuery["catalogSite"]>;

/** How long the problems and the site data are reused across pages: they change a few times a day. */
export const CATALOG_TTL = 5 * 60_000;

/** A summary as GraphQL gives it (a null list for none) in the REST shape the pages use. */
export function summaryFromGraph(s: Partial<GraphSummary> & Pick<GraphSummary, "id" | "title" | "kind" | "state">): CatalogSummary {
  return {
    id: s.id,
    title: s.title,
    kind: s.kind as CatalogSummary["kind"],
    state: s.state as CatalogSummary["state"],
    answerable: s.answerable ?? s.kind !== "stated",
    topic: s.topic ?? "",
    field: s.field ?? "",
    summary: s.summary ?? "",
    tags: s.tags ?? [],
    source: s.source ?? null,
    parent: s.parent ?? null,
    pieces: s.pieces ?? null,
  };
}

/** One problem in full, from the problem page's query. */
export function detailFromGraph(d: GraphDetail): CatalogDetail {
  const opt = <T,>(value: T | null) => value ?? undefined;
  return {
    ...summaryFromGraph(d),
    theorem: opt(d.theorem),
    proves: opt(d.proves),
    doesNotProve: opt(d.doesNotProve),
    origin: opt(d.origin),
    statement: opt(d.statement),
    statementSha256: opt(d.statementSha256),
    program: opt(d.programFile),
    plan: d.plan,
    gap: d.gap,
    reduction: d.reduction ? { by: d.reduction.by, at: d.reduction.at ?? null } satisfies Reduction : null,
    children: d.children ?? [],
    createdAt: d.createdAt,
    entry: (d.entry ?? undefined) as Record<string, unknown> | undefined,
    credit: opt(d.credit),
    sourceInfo: d.sourceInfo,
    provedByPieces: d.provedByPieces ?? null,
    planCheck: d.planCheck ? { ...d.planCheck, status: d.planCheck.status as PlanCheck["status"], at: d.planCheck.at ?? null, error: d.planCheck.error ?? null } : null,
  };
}

export function siteFromGraph(s: GraphSite): CatalogSite {
  return {
    totumVersion: s.totumVersion,
    intake: s.intake as AnswerIntake,
    grandBounties: (s.grandBounties ?? []) as GrandBounty[],
    sources: s.sources ?? [],
  };
}

/** Forget every kept answer: for tests, and a "try again" that must ask the server. */
export const resetCatalogCache = (): void => graphql.reset();

/** Every problem, listed and being stated, in the catalog's order. Pages through the API until `total`. */
export async function fetchCatalogList(): Promise<ApiResult<CatalogSummary[]>> {
  const items: CatalogSummary[] = [];
  for (;;) {
    const page = await graphql.request(CatalogListDocument, items.length ? { offset: items.length } : {}, { ttl: CATALOG_TTL });
    if (!page.ok) return page;
    const got = page.data.catalog?.items ?? [];
    items.push(...got.map(summaryFromGraph));
    if (!got.length || items.length >= (page.data.catalog?.total ?? 0)) return { ok: true, data: items };
  }
}

/** The totum release, how answers arrive, the grand bounties, the credit. */
export async function fetchCatalogSite(): Promise<ApiResult<CatalogSite>> {
  const result = await graphql.request(CatalogSiteDocument, {}, { ttl: CATALOG_TTL });
  if (!result.ok) return result;
  if (!result.data.catalogSite) return { ok: false, error: errorAt(result.errors, "catalogSite") ?? { kind: "network" } };
  return { ok: true, data: siteFromGraph(result.data.catalogSite) };
}

// ---- Onto the site's own types, so the catalog, the tables and the pages keep their shapes. ----

const topic = (value: string) => value as Topic;

/** A listed problem from its summary. What only the detail has (statement and plan) is empty. */
export function problemFromSummary(s: CatalogSummary): Problem {
  return {
    id: s.id,
    title: s.title,
    topic: topic(s.topic),
    kind: s.kind === "pipeline-test" ? "pipeline-test" : "problem",
    status: s.state === "proved" ? "proved" : "open",
    theorem: "",
    proves: s.summary,
    doesNotProve: "",
    source: "",
    statement: "",
    parent: s.parent,
    gap: null,
    plan: null,
    reduction: null,
    children: [],
    pieces: s.pieces ?? { total: 0, proved: 0 },
    provedByPieces: null,
    planCheck: null,
  };
}

/** A listed problem in full. */
export function problemFromDetail(d: CatalogDetail): Problem {
  return {
    ...problemFromSummary(d),
    theorem: d.theorem ?? "",
    proves: d.proves ?? d.summary,
    doesNotProve: d.doesNotProve ?? "",
    source: d.origin ?? "",
    statement: (d.statement ?? "").trimEnd(),
    gap: d.gap,
    plan: d.plan ? d.plan.trimEnd() : null,
    reduction: d.reduction,
    children: d.children,
    provedByPieces: d.provedByPieces ?? null,
    planCheck: d.planCheck ?? null,
  };
}

const humanProblems = "human-problems";

/** A problem being stated, from its summary. */
export function upcomingFromSummary(s: CatalogSummary): UpcomingProblem {
  return {
    id: s.id,
    title: s.title,
    topic: topic(s.topic),
    summary: s.summary,
    effort: s.effort,
    reach: s.reach,
    waitingOn: "",
    link: "",
    field: s.field || undefined,
    source: s.source?.label,
    license: s.source?.license || undefined,
  };
}

/**
 * A problem being stated, in full: the object its data file holds. The hand-written ones (human-problems)
 * are shown with the goal as the summary and the first source as the link.
 */
export function upcomingFromDetail(d: CatalogDetail): UpcomingProblem {
  const base = upcomingFromSummary(d);
  const entry = (d.entry ?? {}) as Partial<UpcomingProblem>;
  const merged = { ...base, ...entry, id: d.id, title: entry.title ?? d.title, topic: topic(entry.topic ?? d.topic) } as UpcomingProblem;
  if (d.program) {
    return { ...merged, program: d.program, goal: d.proves, doesNotProve: d.doesNotProve };
  }
  if (d.source?.id === humanProblems) {
    return {
      ...merged,
      summary: entry.goal ?? entry.summary ?? d.summary,
      waitingOn: "One claim, stated in totum for every case, with unknowns, and a reference proof.",
      link: entry.sources?.[0]?.url ?? "",
      field: "Worth solving",
      source: "Written by us",
      detail: entry.claim,
    };
  }
  return merged;
}

/** Every problem, split the way the pages use them. */
export interface CatalogData {
  listed: Problem[];
  /** Every problem being stated, the hand-written ones too. */
  stated: UpcomingProblem[];
  /** The hand-written ones: a problem a person has, shown as the claim underneath it. */
  worth: UpcomingProblem[];
}

export function splitCatalog(items: CatalogSummary[]): CatalogData {
  const listed = items.filter((s) => s.kind !== "stated").map(problemFromSummary);
  const statedItems = items.filter((s) => s.kind === "stated");
  return {
    listed,
    stated: statedItems.map((s) => (s.source?.id === humanProblems ? { ...upcomingFromSummary(s), source: "Written by us", field: "Worth solving" } : upcomingFromSummary(s))),
    worth: statedItems.filter((s) => s.source?.id === humanProblems).map(upcomingFromSummary),
  };
}

/**
 * How the read-in problems have to be credited, shown wherever they are listed: every file's attribution,
 * the licence and the date of the Wikipedia read.
 */
export function creditOf(sources: CatalogSource[]): { attribution: string; license: string; fetched: string } {
  const read = sources.find((s) => s.id === "wikipedia-being-stated") ?? sources.filter((s) => s.fetched).at(-1);
  return {
    attribution: sources.map((s) => s.attribution).filter(Boolean).join(" "),
    license: read?.license ?? "",
    fetched: read?.fetched ?? "",
  };
}
