/* How a pool server's state reads on the Control page: the badge's word and
   tone, its type and mods, what a restart would change. */
import type { Tone } from "../ui/tone";
import type { ServerAction, ServerPhase, ServerView } from "./types";

/* What a start or a restart would change, in words: the repository's own
   module, which has a test there (as lib/router takes the addresses). */
export { SETTING_NAMES, changeNotice, isUp, pendingText, remakeText } from "../../../../src/supervisor/cardText";

export const PHASES: Record<ServerPhase, { label: string; tone: Tone }> = {
  absent: { label: "not created", tone: "neutral" },
  stopped: { label: "stopped", tone: "neutral" },
  starting: { label: "starting", tone: "info" },
  healthy: { label: "up", tone: "ok" },
  running: { label: "up", tone: "ok" },
  unhealthy: { label: "unhealthy", tone: "bad" },
  "out-of-memory": { label: "out of memory", tone: "bad" },
};

export const DOING: Record<ServerAction, string> = { start: "starting", stop: "stopping", apply: "restarting", reset: "resetting its world" };

/** "Fabric with ServerReplay", "Fabric", "Vanilla". */
export function typeText(s: { type: string; replay: boolean }): string {
  if (s.type === "VANILLA") return "Vanilla";
  if (s.type === "FABRIC") return s.replay ? "Fabric with ServerReplay" : "Fabric";
  return s.type || "unknown";
}

/** A mod's slug alone: "fabric-api:0.141.6+1.21.11" is "fabric-api". */
export const modName = (mod: string): string => mod.split(":")[0];

/** What the server runs with now, else what it will start with. */
export function shown(server: ServerView): { type: string; replay: boolean; seed: string; difficulty: string; mods: string[] | null } {
  if (server.running) return server.running;
  return { ...server.wanted, mods: null };
}

/** 21h: a seed setting in words: the seed, or none (a new world of a random seed; src/supervisor/settings.ts isSeedSetting). */
export const seedText = (seed: string): string => (seed === "" ? "none (a random world)" : seed);

/** The seed was changed, but the world exists: it keeps the seed it was made with. */
export const seedKept = (server: ServerView): boolean => server.pending.includes("seed") && server.worldExists;

/** "hh:mm", in the browser's time. */
export function timeOf(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
