/**
 * The dashboard's addresses (ui1): `#/<page>[/<part>...][?key=value&...]`, as in `#/agents/p4821-1a2b3c4d/Alex/messages`
 * or `#/build?settlement=s1&plan=p2`. Pure and free of the browser, so the page (pipeline/ui/src/lib/router.svelte.ts)
 * and a test read them the same way.
 *
 * The addresses of before still open their view: `#agents`, `#usage`, `#runs`, `#planner`, and the planner's own
 * `#settlement=<id>&plan=<id>`, which used to overwrite the view's name (a reload then opened another view).
 */

/**
 * The pages, by the name their address carries. `overview`, `control` and `settings` are the pages of
 * docs/plans/dashboard-control.md (stages 2 and 3). `kit` shows the page's own building blocks and is in no menu.
 */
export const PAGES = ["overview", "control", "agents", "usage", "runs", "build", "settings", "kit"] as const;
export type Page = (typeof PAGES)[number];

export interface Route {
  page: Page;
  /** The parts after the page, decoded. */
  path: string[];
  query: Record<string, string>;
}

/** What follows a page's name: kept per page, so that going back to a page opens it as it was left. */
export interface RouteRest {
  path: string[];
  query: Record<string, string>;
}

const BEFORE_UI1: Record<string, Page> = { agents: "agents", usage: "usage", runs: "runs", planner: "build" };

const isPage = (name: string | undefined): name is Page => (PAGES as readonly string[]).includes(name ?? "");

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    // A lone "%": the part as it is written.
    return part;
  }
}

function readQuery(text: string): Record<string, string> {
  const query: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(text)) query[key] = value;
  return query;
}

/** The route a hash names (with or without its "#"); null for none and for one that names no page. */
export function parseRoute(hash: string): Route | null {
  const raw = hash.replace(/^#/, "");
  if (raw === "") return null;
  if (!raw.startsWith("/")) {
    const page = BEFORE_UI1[raw];
    if (page) return { page, path: [], query: {} };
    if (!raw.includes("=")) return null;
    const query = readQuery(raw);
    return "settlement" in query || "plan" in query ? { page: "build", path: [], query } : null;
  }
  const cut = raw.indexOf("?");
  const [page, ...path] = (cut === -1 ? raw : raw.slice(0, cut))
    .split("/")
    .filter((part) => part !== "")
    .map(decode);
  if (!isPage(page)) return null;
  return { page, path, query: cut === -1 ? {} : readQuery(raw.slice(cut + 1)) };
}

/** A route as a hash, "#" included. */
export function formatRoute(route: { page: Page; path?: readonly string[]; query?: Readonly<Record<string, string>> }): string {
  const path = (route.path ?? []).map((part) => `/${encodeURIComponent(part)}`).join("");
  const query = new URLSearchParams(route.query ?? {}).toString();
  return `#/${route.page}${path}${query ? `?${query}` : ""}`;
}

/** Whether two routes are the same address. */
export function sameRoute(a: { page: Page; path?: readonly string[]; query?: Readonly<Record<string, string>> }, b: { page: Page; path?: readonly string[]; query?: Readonly<Record<string, string>> }): boolean {
  return formatRoute(a) === formatRoute(b);
}

/** What `#/agents/...` names: a process of the registry (none: the overview), one of its agents, and a tab of its detail. */
export interface AgentsRoute {
  process: string | null;
  agent: string | null;
  tab: string | null;
}

export function agentsRoute(path: readonly string[]): AgentsRoute {
  const [process, agent, tab] = path;
  return { process: process || null, agent: agent || null, tab: tab || null };
}

/** The parts after `#/agents` for a process (null: the overview), the agent chosen in it and the open tab. */
export function agentsPath(process: string | null, agent: string | null, tab: string): string[] {
  if (process === null) return [];
  return agent === null ? [process] : [process, agent, tab];
}
