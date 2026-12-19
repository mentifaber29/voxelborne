// How a server's card says what a start or a restart would change (the Control page's
// pipeline/ui/src/supervisor/describe.ts gives these on; here they have a test). Words only: no
// import but types, so the page bundles nothing of the supervisor's code with it.
import type { ServerSettings, ServerView, VariableChange } from "./types";

export const SETTING_NAMES: Record<keyof ServerSettings, string> = { type: "type", replay: "ServerReplay", seed: "seed", difficulty: "difficulty" };

/** compose.yaml's variables that a setting of the page decides: named by the setting, not once more by themselves. */
const VARIABLES_OF: Record<keyof ServerSettings, readonly string[]> = { type: ["TYPE", "MODRINTH_PROJECTS"], replay: ["MODRINTH_PROJECTS"], seed: ["SEED"], difficulty: ["DIFFICULTY"] };

type Card = Pick<ServerView, "container" | "phase" | "pending" | "worldExists" | "foreignWorld" | "remake">;
type Changed = Pick<ServerView, "pending" | "worldExists" | "remake">;

export const isUp = (server: Pick<ServerView, "phase">): boolean => !["absent", "stopped"].includes(server.phase);

/** The settings that differ and count: the seed only for a new world. */
function settingsThatCount(server: Pick<ServerView, "pending" | "worldExists">): Array<keyof ServerSettings> {
  return server.pending.filter((key) => key !== "seed" || !server.worldExists);
}

/** What a restart would change of the page's four settings, in words; the seed only counts for a new world. */
export function pendingText(server: Pick<ServerView, "pending" | "worldExists">): string | null {
  const changes = settingsThatCount(server);
  if (changes.length === 0) return null;
  return changes.map((key) => SETTING_NAMES[key]).join(", ");
}

/** "fabric-api 0.141.6 → 0.142.0, server-replay added": what differs between two lists of "slug:version". */
function modsText(from: string | null, to: string | null): string {
  const parse = (list: string | null): Map<string, string> => {
    const mods = new Map<string, string>();
    for (const mod of (list ?? "").split(",").map((m) => m.trim()).filter(Boolean)) {
      const at = mod.indexOf(":");
      mods.set(at < 0 ? mod : mod.slice(0, at), at < 0 ? "" : mod.slice(at + 1));
    }
    return mods;
  };
  const had = parse(from);
  const gets = parse(to);
  const parts: string[] = [];
  for (const [slug, version] of gets) {
    if (!had.has(slug)) parts.push(`${slug} added`);
    else if (had.get(slug) !== version) parts.push(`${slug} ${had.get(slug)} → ${version}`);
  }
  for (const slug of had.keys()) if (!gets.has(slug)) parts.push(`${slug} removed`);
  return parts.join(", ") || "their order";
}

/** 21h: an empty SEED is no seed, a random world (settings.ts isSeedSetting). */
const valueText = (value: string, name = ""): string => (value === "" ? (name === "SEED" ? "(none: a random world)" : "(empty)") : value);

/** One variable of compose.yaml that differs: "VIEW_DISTANCE 10 → 12". A hidden one is named without a value. */
export function variableText(change: VariableChange): string {
  if (change.hidden || change.to === null) return `${change.name} (not shown)`;
  if (change.name === "MODRINTH_PROJECTS") return `mods (${modsText(change.from, change.to)})`;
  if (change.from === null) return `${change.name} ${valueText(change.to, change.name)} (it has none)`;
  return `${change.name} ${valueText(change.from, change.name)} → ${valueText(change.to, change.name)}`;
}

/**
 * Everything that making the container again would change, in words: the page's settings, then
 * compose.yaml's other variables. null when nothing would.
 *
 * `forTheGame`: only what changes the server as it plays. The seed of a world that exists is left
 * out then: the variable differs and compose makes the container again for it, but the world keeps
 * its own seed, so it is no reason to restart a server that is up.
 */
export function remakeText(server: Changed, o: { forTheGame?: boolean } = {}): string | null {
  const settings = settingsThatCount(server);
  const named = new Set(settings.flatMap((key) => VARIABLES_OF[key]));
  const all = server.remake?.changes ?? [];
  const counted = o.forTheGame ? all.filter((change) => !(change.name === "SEED" && server.worldExists)) : all;
  const parts = [...settings.map((key) => SETTING_NAMES[key]), ...counted.filter((change) => !named.has(change.name)).map(variableText)];
  if (parts.length > 0) return parts.join(", ");
  // compose's hash differs and no variable does (the ports, the image's name, a variable compose.yaml lost).
  return server.remake?.differs && all.length === 0 ? "what changed in compose.yaml or .env since it was made" : null;
}

export interface ChangeNotice {
  /** warn: the next click changes the container. info: for knowing. */
  tone: "warn" | "info";
  text: string;
  /** The card offers Restart with it (a server that is up). */
  restart: boolean;
}

/**
 * The card's line about what a start or a restart does to the container, or null for none.
 *
 * Up: a restart applies what differs. Stopped: a start makes the container again when compose says
 * so (the first live test: view distance 10, compose.yaml 12, and nothing on the card). A stopped
 * container whose world is another checkout's is started as it is, whatever compose would make of
 * it: it has its own line on the card and none here.
 */
export function changeNotice(server: Card): ChangeNotice | null {
  if (!server.container) return null;
  if (isUp(server)) {
    const changes = remakeText(server, { forTheGame: true });
    return changes ? { tone: "warn", text: `Restart to apply: ${changes}.`, restart: true } : null;
  }
  if (server.foreignWorld) return null;
  if (server.remake?.differs) return { tone: "warn", text: `Its next start makes the container again: ${remakeText(server)}. Its world stays.`, restart: false };
  // compose says it is the same, or could not say (no hash on the container, compose failed): the settings as before.
  const pending = pendingText(server);
  return pending ? { tone: "info", text: `Its next start applies: ${pending}.`, restart: false } : null;
}
