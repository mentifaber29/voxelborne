/* The processes the registry lists, grouped as the owner thinks of them: by
   the Minecraft server they play on, the pool's servers in their order first,
   then other addresses, then processes without a server. ag1 (the owner's word
   of 2026-12-11: the Agents tab is for agents, and nothing can be done with
   the dashboard's own process there): `npm run control` (the box's dashboard,
   no agent, no server) is listed only where `all` asks for it (Usage). */
import { stateText } from "./status";
import type { PeersView, PeerView } from "./types";

export interface ServerGroup {
  key: string;
  label: string;
  pool: number | null;
  processes: PeerView[];
}

/** ag1: a process with agents or runs to show: any but the dashboard alone (`npm run control`). */
export const listed = (p: PeerView): boolean => p.entry.kind !== "control";

/** ag1: the processes the Agents tab and the Overview list. */
export const listedProcesses = (peers: PeersView | null): PeerView[] => (peers?.processes ?? []).filter(listed);

export function byServer(peers: PeersView | null, { all = false }: { all?: boolean } = {}): ServerGroup[] {
  const groups = new Map<string, ServerGroup>();
  for (const p of peers?.processes ?? []) {
    if (!all && !listed(p)) continue;
    const server = p.entry.server;
    const key = server ? `${server.host}:${server.port}` : "";
    let group = groups.get(key);
    if (!group) {
      group = { key, label: server?.label ?? "No server", pool: server?.pool ?? null, processes: [] };
      groups.set(key, group);
    }
    group.processes.push(p);
  }
  const rank = (g: ServerGroup) => (g.key === "" ? 2 : g.pool === null ? 1 : 0);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b) || (a.pool ?? 0) - (b.pool ?? 0) || a.label.localeCompare(b.label));
}

export function kindText(p: PeerView): string {
  return p.entry.kind === "eval" ? "eval run" : p.entry.kind === "control" ? "dashboard only" : "agent process";
}

/* One line for the selector: what runs, and how its agents stand. */
export function processLine(p: PeerView): string {
  const agents = (p.summary?.agents ?? []).filter((a) => a.role === "root");
  const states = agents.map((a) => `${a.name} ${stateText(a.state, a.online)}`).join(", ");
  const subs = (p.summary?.agents ?? []).length - agents.length;
  const parts = [p.entry.label];
  if (p.entry.kind !== "agent" && states) parts.push(states);
  else if (p.entry.kind === "agent" && agents.length > 0) parts.push(agents.map((a) => stateText(a.state, a.online)).join(", "));
  if (subs > 0) parts.push(`${subs} sub-agent${subs === 1 ? "" : "s"}`);
  if (p.self) parts.push("this page");
  if (!p.answering) parts.push("busy");
  return parts.join(" · ");
}
