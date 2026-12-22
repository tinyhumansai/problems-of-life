import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  File,
  FileCode,
  Files,
  Folder,
  FolderOpen,
  Maximize2,
  Minimize2,
  PanelRightClose,
  PanelRightOpen,
  Star,
  X,
} from "lucide-react";
import { highlightPython } from "../lib/highlight-python";
import { buildTree, foldersOf, formatHash, isPython, parseHash, searchFiles, segments, visibleNodes, type CodeFile, type SearchHit } from "./model";

/** Every string the viewer shows. Pages pass them from the dictionary (`codeViewer`). */
export interface CodeViewerCopy {
  explorer: string;
  search: string;
  searchLabel: string;
  /** "{count} matches" */
  results: string;
  noResults: string;
  searching: string;
  tree: string;
  openFiles: string;
  path: string;
  /** "Close {name}" */
  close: string;
  loading: string;
  error: string;
  retry: string;
  copy: string;
  copied: string;
  copyFailed: string;
  download: string;
  raw: string;
  expand: string;
  shrink: string;
  showExplorer: string;
  hideExplorer: string;
  browse: string;
  main: string;
  /** "{count} lines" */
  lines: string;
}

export interface CodeViewerProps {
  files: CodeFile[];
  copy: CodeViewerCopy;
  /** What the viewer is called, for screen readers: "Proof by @ann". */
  label: string;
  /** More buttons beside copy and download, such as "Download all (.zip)". */
  actions?: ReactNode;
  /** Read and write `#file=<path>&L=<line>`. Give it to one viewer on a page only. */
  deepLink?: boolean;
  /** Show the explorer at first on wide screens. By default, only when there is more than one file. */
  explorerOpen?: boolean;
  className?: string;
}

type FileState = { kind: "loading" } | { kind: "ready"; text: string } | { kind: "error" };

/** Saves text as a file, from the page: the file's host may differ, so a plain link could not name it. */
export function saveText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/** A text split into lines, each a list of parts, coloured when it is Python. */
function toLines(source: string, python: boolean): ReactNode[][] {
  const out: ReactNode[][] = [[]];
  const stretches: [string, string | undefined][] = python ? highlightPython(source) : [[source, undefined]];
  stretches.forEach(([text, tok], i) =>
    text.split("\n").forEach((part, at) => {
      if (at > 0) out.push([]);
      if (part) out.at(-1)!.push(tok ? <span key={`${i}.${at}`} className={tok}>{part}</span> : part);
    }),
  );
  return out;
}

const fill = (template: string, key: string, value: string | number) => template.replace(`{${key}}`, String(value));
const nameOf = (path: string) => segments(path).at(-1) ?? path;
const iconButton =
  "inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-md px-2 text-xs font-semibold text-muted-foreground hover:bg-litmus-soft hover:text-ink aria-pressed:text-ink";

/**
 * Files in an editor's frame: tabs for the open files, the path, the code with line numbers in a
 * fixed-height panel, and on the right an explorer (a folder tree) and a search across every file.
 * Each file is fetched when it is first opened. On narrow screens the explorer is a drawer.
 */
export function CodeViewer({ files, copy, label, actions, deepLink = false, explorerOpen, className = "" }: CodeViewerProps) {
  const byPath = useMemo(() => new Map(files.map((f) => [f.path, f])), [files]);
  const first = files.find((f) => f.main) ?? files[0];
  const linked = () => {
    if (!deepLink || typeof window === "undefined") return null;
    const asked = parseHash(window.location.hash);
    return asked && byPath.has(asked.path) ? asked : null;
  };
  const [start] = useState(linked);
  const [active, setActive] = useState(start?.path ?? first?.path ?? "");
  const [tabs, setTabs] = useState<string[]>(() => [active].filter(Boolean));
  const [line, setLine] = useState<number | null>(start?.line ?? null);
  const [loads, setLoads] = useState<Record<string, FileState>>({});
  const [side, setSide] = useState<"explorer" | "search">("explorer");
  const [explorer, setExplorer] = useState(explorerOpen ?? files.length > 1);
  const [drawer, setDrawer] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [focus, setFocus] = useState(active);
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState<"" | "copied" | "failed">("");
  const root = useRef<HTMLDivElement>(null);
  const pane = useRef<HTMLPreElement>(null);
  const items = useRef(new Map<string, HTMLLIElement>());
  const asked = useRef(new Set<string>());
  const latest = useRef(byPath);
  useEffect(() => {
    latest.current = byPath;
  });

  const stateOf = useCallback(
    (path: string): FileState => {
      const text = byPath.get(path)?.text;
      return text !== undefined ? { kind: "ready", text } : (loads[path] ?? { kind: "loading" });
    },
    [byPath, loads],
  );

  /** Fetches a file once. A failed one is fetched again only when someone asks to retry. */
  const load = useCallback((path: string) => {
    const file = latest.current.get(path);
    if (!file || file.text !== undefined || !file.loader || asked.current.has(path)) return;
    asked.current.add(path);
    setLoads((all) => ({ ...all, [path]: { kind: "loading" } }));
    file.loader().then(
      (text) => setLoads((all) => ({ ...all, [path]: { kind: "ready", text } })),
      () => setLoads((all) => ({ ...all, [path]: { kind: "error" } })),
    );
  }, []);
  const retry = (path: string) => {
    asked.current.delete(path);
    load(path);
  };

  useEffect(() => {
    if (active) load(active);
  }, [active, load]);

  // Searching needs every file, so the search fetches the ones not opened yet.
  useEffect(() => {
    if (side === "search" && query.trim()) files.forEach((f) => load(f.path));
  }, [side, query, files, load]);

  const writeHash = useCallback(
    (path: string, at: number | null) => {
      if (!deepLink) return;
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${formatHash(path, at)}`);
    },
    [deepLink],
  );

  const open = useCallback(
    (path: string, at: number | null = null) => {
      if (!latest.current.has(path)) return;
      setActive(path);
      setLine(at);
      setTabs((all) => (all.includes(path) ? all : [...all, path]));
      setCollapsed((all) => {
        const next = new Set(all);
        foldersOf(path).forEach((f) => next.delete(f));
        return next;
      });
      setFocus(path);
      setDrawer(false);
      setCopied("");
      writeHash(path, at);
    },
    [writeHash],
  );

  // Someone edits the hash, or follows a link to another line on the same page.
  useEffect(() => {
    if (!deepLink) return;
    const follow = () => {
      const asked = parseHash(window.location.hash);
      if (asked && latest.current.has(asked.path)) open(asked.path, asked.line);
    };
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [deepLink, open]);

  const current = stateOf(active);

  // A deep link brings the viewer into sight once, when its file has come: by then the page above it
  // has mostly settled.
  const shown = useRef(false);
  useEffect(() => {
    if (!start || shown.current || current.kind !== "ready") return;
    shown.current = true;
    root.current?.scrollIntoView?.({ block: "start" });
  }, [start, current.kind]);

  const file = byPath.get(active);
  const text = current.kind === "ready" ? current.text.replace(/\n+$/, "") : "";
  const rows = useMemo(() => (file && current.kind === "ready" ? toLines(text, isPython(file)) : []), [file, current.kind, text]);

  // Bring the chosen line into the middle of the panel, without moving the page.
  useEffect(() => {
    if (!line || !pane.current) return;
    const row = pane.current.querySelector<HTMLElement>(`[data-row="${line}"]`);
    if (row) pane.current.scrollTop = Math.max(0, row.offsetTop - pane.current.clientHeight / 2);
  }, [line, active, rows.length]);

  useEffect(() => {
    if (!expanded) return;
    const close = (e: globalThis.KeyboardEvent) => e.key === "Escape" && setExpanded(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [expanded]);

  const tree = useMemo(() => buildTree(files), [files]);
  const visible = useMemo(() => visibleNodes(tree, collapsed), [tree, collapsed]);
  const toggle = (path: string) =>
    setCollapsed((all) => {
      const next = new Set(all);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  function moveFocus(path: string | undefined) {
    if (!path) return;
    setFocus(path);
    items.current.get(path)?.focus();
  }

  function onTreeKey(e: KeyboardEvent<HTMLUListElement>) {
    const at = visible.findIndex((v) => v.node.path === focus);
    const here = visible[at];
    if (!here) return;
    const { node } = here;
    const folderOpen = node.kind === "folder" && !collapsed.has(node.path);
    const keys: Record<string, () => void> = {
      ArrowDown: () => moveFocus(visible[at + 1]?.node.path),
      ArrowUp: () => moveFocus(visible[at - 1]?.node.path),
      Home: () => moveFocus(visible[0]?.node.path),
      End: () => moveFocus(visible.at(-1)?.node.path),
      ArrowRight: () => (node.kind === "folder" ? (folderOpen ? moveFocus(visible[at + 1]?.node.path) : toggle(node.path)) : undefined),
      ArrowLeft: () => (folderOpen ? toggle(node.path) : moveFocus(here.parent ?? undefined)),
      Enter: () => (node.kind === "folder" ? toggle(node.path) : open(node.path)),
      " ": () => (node.kind === "folder" ? toggle(node.path) : open(node.path)),
    };
    const act = keys[e.key];
    if (!act) return;
    e.preventDefault();
    act();
  }

  function closeTab(path: string) {
    const at = tabs.indexOf(path);
    const rest = tabs.filter((t) => t !== path);
    setTabs(rest);
    if (path === active && rest.length) open(rest[Math.min(at, rest.length - 1)]);
  }

  const hits: SearchHit[] = useMemo(() => {
    if (side !== "search") return [];
    const texts = files.flatMap((f) => {
      const s = stateOf(f.path);
      return s.kind === "ready" ? [{ path: f.path, text: s.text }] : [];
    });
    return searchFiles(texts, query);
  }, [side, files, stateOf, query]);
  const stillLoading = side === "search" && query.trim() !== "" && files.some((f) => stateOf(f.path).kind === "loading");
  const groups = useMemo(() => {
    const out = new Map<string, SearchHit[]>();
    hits.forEach((h) => out.set(h.path, [...(out.get(h.path) ?? []), h]));
    return [...out];
  }, [hits]);

  const gutter = String(rows.length || 1).length;
  const id = useId();

  const sidebar = (
    <aside
      aria-label={copy.explorer}
      className={`min-h-0 flex-col border-line bg-surface ${drawer ? "absolute inset-y-0 end-0 z-20 flex w-[85%] max-w-80 border-s shadow-lg" : "hidden"} ${explorer ? "md:static md:z-auto md:flex md:w-64 md:max-w-none md:border-s md:shadow-none lg:w-72" : "md:hidden"}`}
    >
      <div role="tablist" aria-label={copy.explorer} className="flex border-b border-line">
        {(["explorer", "search"] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`${id}-${key}-tab`}
            aria-selected={side === key}
            aria-controls={`${id}-${key}`}
            onClick={() => setSide(key)}
            className="min-h-10 flex-1 border-b-2 border-transparent px-3 text-xs font-semibold tracking-wider text-muted-foreground uppercase hover:text-ink aria-selected:border-litmus aria-selected:text-ink"
          >
            {key === "explorer" ? copy.explorer : copy.search}
          </button>
        ))}
      </div>

      {side === "explorer" ? (
        <div id={`${id}-explorer`} role="tabpanel" aria-labelledby={`${id}-explorer-tab`} className="min-h-0 flex-1 overflow-auto py-1">
          <ul role="tree" aria-label={copy.tree} onKeyDown={onTreeKey}>
            {visible.map(({ node, level }) => {
              const folder = node.kind === "folder";
              const isOpen = folder && !collapsed.has(node.path);
              const selected = !folder && node.path === active;
              const Icon = folder ? (isOpen ? FolderOpen : Folder) : /\.py$/i.test(node.name) ? FileCode : File;
              return (
                <li
                  key={`${node.kind}:${node.path}`}
                  ref={(el) => {
                    if (el) items.current.set(node.path, el);
                    else items.current.delete(node.path);
                  }}
                  role="treeitem"
                  aria-level={level}
                  aria-expanded={folder ? isOpen : undefined}
                  aria-selected={folder ? undefined : selected}
                  data-path={node.path}
                  tabIndex={node.path === focus ? 0 : -1}
                  onFocus={() => setFocus(node.path)}
                  onClick={() => (folder ? toggle(node.path) : open(node.path))}
                  style={{ paddingInlineStart: `${(level - 1) * 0.875 + 0.5}rem` } as CSSProperties}
                  className="flex min-h-8 cursor-pointer items-center gap-1.5 pe-2 font-mono text-[0.8125rem] text-muted-foreground select-none hover:bg-litmus-soft/60 hover:text-ink focus-visible:-outline-offset-2 aria-selected:bg-litmus-soft aria-selected:text-ink"
                >
                  {folder ? (isOpen ? <ChevronDown aria-hidden size={14} /> : <ChevronRight aria-hidden size={14} />) : <span aria-hidden className="w-3.5 shrink-0" />}
                  <Icon aria-hidden size={15} className={folder ? "shrink-0 text-litmus" : "shrink-0"} />
                  <span className="min-w-0 truncate">{node.name}</span>
                  {node.main && (
                    <span className="ms-auto inline-flex shrink-0 items-center text-litmus" title={copy.main}>
                      <Star aria-hidden size={13} className="fill-current" />
                      <span className="sr-only">{copy.main}</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <div id={`${id}-search`} role="tabpanel" aria-labelledby={`${id}-search-tab`} className="flex min-h-0 flex-1 flex-col">
          <div className="border-b border-line p-2">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label={copy.searchLabel}
              placeholder={copy.searchLabel}
              className="h-9 w-full rounded-md border border-line bg-band px-2.5 font-mono text-sm text-ink placeholder:text-muted-foreground focus-visible:border-litmus"
            />
            <p aria-live="polite" className="mt-1.5 px-0.5 text-xs text-muted-foreground">
              {!query.trim() ? "" : stillLoading ? copy.searching : hits.length ? fill(copy.results, "count", hits.length) : copy.noResults}
            </p>
          </div>
          <div className="min-h-0 flex-1 overflow-auto py-1" data-search-results>
            {groups.map(([path, list]) => (
              <div key={path} className="py-1">
                <p className="truncate px-3 py-1 font-mono text-xs font-semibold text-ink">{path}</p>
                <ul>
                  {list.map((hit) => {
                    const from = Math.max(0, hit.from - 10);
                    return (
                      <li key={hit.line}>
                        <button
                          type="button"
                          data-hit={`${hit.path}:${hit.line}`}
                          onClick={() => open(hit.path, hit.line)}
                          className="flex w-full items-baseline gap-2 px-3 py-1 text-start font-mono text-xs text-muted-foreground hover:bg-litmus-soft/60 hover:text-ink"
                        >
                          <span className="w-8 shrink-0 text-end tabular-nums">{hit.line}</span>
                          <span className="min-w-0 truncate whitespace-pre">
                            {from > 0 && "…"}
                            {hit.text.slice(from, hit.from).trimStart()}
                            <mark className="rounded-sm bg-litmus-soft text-ink ring-1 ring-litmus/60">{hit.text.slice(hit.from, hit.to)}</mark>
                            {hit.text.slice(hit.to)}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );

  if (!file) return null;
  const crumbs = segments(file.path);
  const lineCount = rows.length;

  return (
    <div
      ref={root}
      role="region"
      aria-label={label}
      data-code-viewer
      data-expanded={expanded || undefined}
      className={`flex flex-col overflow-hidden border border-line bg-band text-sm ${expanded ? "fixed inset-0 z-50 rounded-none bg-paper" : `relative scroll-mt-28 rounded-lg md:scroll-mt-20 ${className}`}`}
    >
      <div className="flex flex-wrap items-stretch border-b border-line bg-surface">
        {/* The open files keep room for a full name (20rem): in a narrow column the buttons wrap below. */}
        <ul aria-label={copy.openFiles} className="flex min-w-[min(100%,20rem)] flex-1 overflow-x-auto">
          {tabs.map((path) => {
            const f = byPath.get(path);
            return (
              <li key={path} className={`flex shrink-0 items-center border-e border-line ${path === active ? "bg-band shadow-[inset_0_2px_0_var(--litmus)]" : ""}`}>
                <button
                  type="button"
                  aria-current={path === active ? "true" : undefined}
                  title={path}
                  onClick={() => open(path)}
                  data-tab={path}
                  className="inline-flex min-h-10 items-center gap-1.5 ps-3 pe-2 font-mono text-[0.8125rem] text-muted-foreground hover:text-ink aria-[current=true]:text-ink"
                >
                  {f?.main && <Star aria-label={copy.main} size={12} className="fill-current text-litmus" />}
                  {nameOf(path)}
                </button>
                {tabs.length > 1 && (
                  <button type="button" aria-label={fill(copy.close, "name", nameOf(path))} onClick={() => closeTab(path)} className="me-1 inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-litmus-soft hover:text-ink">
                    <X aria-hidden size={13} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap items-center gap-0.5 px-1.5">
          <button type="button" className={iconButton} title={copy.copy} disabled={current.kind !== "ready"}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(current.kind === "ready" ? current.text : "");
                setCopied("copied");
              } catch {
                setCopied("failed");
              }
            }}
          >
            <Copy aria-hidden size={14} /><span className="sr-only sm:not-sr-only">{copy.copy}</span>
          </button>
          <button type="button" className={iconButton} title={copy.download} disabled={current.kind !== "ready"} onClick={() => current.kind === "ready" && saveText(nameOf(file.path), current.text)}>
            <Download aria-hidden size={14} /><span className="sr-only sm:not-sr-only">{copy.download}</span>
          </button>
          {file.rawHref && (
            <a href={file.rawHref} target="_blank" rel="noopener noreferrer" className={iconButton} title={copy.raw}>
              <ArrowUpRight aria-hidden size={14} /><span className="sr-only lg:not-sr-only">{copy.raw}</span>
            </a>
          )}
          {actions}
          <button type="button" className={`${iconButton} max-md:hidden`} aria-pressed={explorer} title={explorer ? copy.hideExplorer : copy.showExplorer} aria-label={explorer ? copy.hideExplorer : copy.showExplorer} onClick={() => setExplorer((v) => !v)}>
            {explorer ? <PanelRightClose aria-hidden size={15} /> : <PanelRightOpen aria-hidden size={15} />}
          </button>
          <button type="button" className={`${iconButton} md:hidden`} aria-expanded={drawer} onClick={() => setDrawer((v) => !v)}>
            <Files aria-hidden size={15} /><span>{copy.browse}</span>
          </button>
          <button type="button" className={iconButton} aria-pressed={expanded} title={expanded ? copy.shrink : copy.expand} aria-label={expanded ? copy.shrink : copy.expand} onClick={() => setExpanded((v) => !v)}>
            {expanded ? <Minimize2 aria-hidden size={15} /> : <Maximize2 aria-hidden size={15} />}
          </button>
        </div>
      </div>

      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line px-3 py-1.5">
        <nav aria-label={copy.path} className="min-w-0">
          <ol className="flex flex-wrap items-center gap-1 font-mono text-xs text-muted-foreground">
            {crumbs.map((part, i) => (
              <li key={i} className="inline-flex items-center gap-1">
                {i > 0 && <ChevronRight aria-hidden size={12} />}
                <span aria-current={i === crumbs.length - 1 ? "page" : undefined} className={i === crumbs.length - 1 ? "text-ink" : ""}>{part}</span>
              </li>
            ))}
          </ol>
        </nav>
        <span className="text-xs text-muted-foreground">
          {current.kind === "ready" && fill(copy.lines, "count", lineCount)}
          <span aria-live="polite" className="ms-3">{copied === "copied" ? copy.copied : copied === "failed" ? copy.copyFailed : ""}</span>
        </span>
      </div>

      <div className={`relative flex min-h-0 ${expanded ? "flex-1" : "h-[28rem] sm:h-[36rem]"}`}>
        <div className="min-w-0 flex-1">
          {current.kind === "ready" ? (
            <pre
              ref={pane}
              tabIndex={0}
              data-file={file.path}
              aria-label={file.path}
              onClick={(e) => {
                const at = (e.target as HTMLElement).closest<HTMLElement>("[data-line]")?.dataset.line;
                if (at) {
                  setLine(Number(at));
                  writeHash(file.path, Number(at));
                }
              }}
              className="relative h-full overflow-auto bg-band py-3 font-mono text-[0.8125rem] leading-relaxed whitespace-pre"
            >
              <code className="block min-w-max">
                {rows.map((parts, i) => (
                  <span key={i} data-row={i + 1} className={`flex pe-6 ${line === i + 1 ? "bg-litmus-soft" : ""}`}>
                    <span
                      aria-hidden
                      data-line={i + 1}
                      className={`sticky start-0 me-4 inline-block shrink-0 cursor-pointer ps-4 pe-1 text-end select-none hover:text-ink ${line === i + 1 ? "bg-litmus-soft text-ink" : "bg-band text-muted-foreground"}`}
                      style={{ width: `calc(${gutter}ch + 1.25rem)` } as CSSProperties}
                    >
                      {i + 1}
                    </span>
                    <span>{parts.length ? parts : "\n"}</span>
                  </span>
                ))}
              </code>
            </pre>
          ) : current.kind === "error" ? (
            <div role="alert" className="p-4 text-sm text-muted-foreground">
              {copy.error}{" "}
              <button type="button" onClick={() => retry(file.path)} className="font-semibold text-ink underline underline-offset-4">{copy.retry}</button>
            </div>
          ) : (
            <div aria-busy className="space-y-2 p-4">
              <span role="status" className="sr-only">{copy.loading}</span>
              {[70, 45, 85, 60, 30].map((w) => <div key={w} className="h-3.5 animate-pulse rounded bg-litmus-soft" style={{ width: `${w}%` }} />)}
            </div>
          )}
        </div>
        {sidebar}
      </div>
    </div>
  );
}
