import { countMeals } from "./meals";
import { pearlsOf, rodsOf } from "./runItems";
import type { Vec3Like, WorldState } from "./worldState";

/**
 * A fact about the game that code can check. Scenario success and (later) every
 * plan step are expressed as one of these, so "done" is never the agent's opinion.
 */
export type Condition =
  /** At least `min` items whose name matches `item` ("*" is a wildcard, e.g. "*_log"). */
  | { type: "inventory"; item: string; min: number }
  /** 6n: the meals carried as the Nether gate counts them (core/meals.ts): meat cooked, bread, fruit; raw does not count. */
  | { type: "meals"; min: number }
  /** The block at `pos` matches `block` ("*" wildcard allowed). */
  | { type: "blockAt"; pos: Vec3Like; block: string }
  /** The bot is within `range` blocks of `pos`. */
  | { type: "near"; pos: Vec3Like; range: number }
  /** A block matching `block` ("*" wildcard) is within `range` blocks of the bot (at most 64), e.g. an end_portal_frame. */
  | { type: "blockNear"; block: string; range: number }
  | { type: "dimension"; name: string }
  /**
   * Read from the server by the harness: at most `max` end crystals left on the main island.
   * Not met while it is unknown (the island is not loaded).
   */
  | { type: "endCrystals"; max: number }
  /**
   * Read from the server by the harness: the bot has this advancement. "minecraft:end/kill_dragon"
   * is the dragon's killing blow: a death of the bot cannot earn it, unlike "dimension overworld".
   */
  | { type: "advancement"; id: string }
  /**
   * What the chest or barrel at `pos` held when the bot last looked into it (chestContents,
   * deposit, withdraw): at least `min` items matching `item`. The bot cannot see into a chest
   * otherwise, so the detail says how old that look is, and a chest never looked into fails.
   */
  | { type: "chest"; pos: Vec3Like; item: string; min: number }
  /**
   * Read from the server by the harness: the container at `pos` holds at least `min` of `item`
   * (an item id, no wildcard), both halves of a double chest counted. Not met while unknown.
   */
  | { type: "chestItems"; pos: Vec3Like; item: string; min: number }
  /**
   * Read from the server by the harness: every one of `cells` has at least light level `min`, as
   * the game counts it (block light, and sky light by day). Light 0 is where monsters spawn.
   */
  | { type: "lit"; cells: Vec3Like[]; min: number }
  /** Read by the harness from a scripted second player: that player carries at least `min` of `item` ("*" wildcard). */
  | { type: "playerHas"; item: string; min: number }
  /** The bot is within `range` blocks of the harness's scripted player. */
  | { type: "nearPlayer"; range: number }
  /**
   * The harness's scripted player read a line from the bot (whisper or public) matching `pattern`,
   * a regular expression without case; with `sinceStep`, only lines read once its script was past that step.
   */
  | { type: "playerHeard"; pattern: string; sinceStep?: number }
  /**
   * How many lines matching `pattern` (no case) the harness's scripted player read from the agents
   * (any of a team): at least `min` (default 1) and at most `max` (default no limit). "Done once,
   * reported once" is min 1, max 1.
   */
  | { type: "playerHeardCount"; pattern: string; min?: number; max?: number }
  /**
   * The harness's scripted player read a line from the bot, once past step `sinceStep`, that names
   * three whole numbers within `range` blocks of where it saw the bot when it read the line.
   */
  | { type: "playerHeardPosition"; range: number; sinceStep?: number }
  /** The harness's scripted player has said and done everything in its script. */
  | { type: "playerScriptDone" }
  /**
   * A condition known only once the run has made it (w4: a design the pipeline drew during the run,
   * built cell for cell): whatever `setDynamicCondition(key, ...)` registered, looked up at every
   * check; not met while nothing is registered.
   */
  | { type: "dynamic"; key: string; description: string }
  /**
   * 11u, read by the harness: the bot has been in this dimension at some time in the run (a resumed run's
   * earlier part counted), or is there now.
   */
  | { type: "visited"; dimension: string }
  /**
   * 11u, read by the harness: the run's trace has at least `min` records of this type (a resumed run's earlier
   * part counted), e.g. "lava_lake_seen", the body's note of each lava lake its eyes found fit for the cast.
   */
  | { type: "traced"; record: string; min: number }
  /** 11u: the blaze rods carried, as the run statistics count them (powder and eyes count back as rods; core/runItems.ts). */
  | { type: "rods"; min: number }
  /** 11u: the ender pearls carried, as the run statistics count them (eyes count back as pearls). */
  | { type: "pearls"; min: number }
  /** mount1: the bot sits in or on an entity whose name matches `vehicle` ("*" wildcard, e.g. "*_boat", "minecart", "horse"). */
  | { type: "riding"; vehicle: string }
  /** mount2, the harness's: the bot is within `range` blocks of the column (x, z) on the map, at any height (a place on ground the scenario does not know the height of). */
  | { type: "nearColumn"; x: number; z: number; range: number }
  | { type: "not"; of: Condition }
  | { type: "all"; of: Condition[] }
  | { type: "any"; of: Condition[] };

const dynamicConditions = new Map<string, () => Condition | null>();

/** Registers (or with null, drops) the condition a `dynamic` one under `key` stands for. */
export function setDynamicCondition(key: string, source: (() => Condition | null) | null): void {
  if (source) dynamicConditions.set(key, source);
  else dynamicConditions.delete(key);
}

const cellText = (p: Vec3Like): string => `${p.x},${p.y},${p.z}`;

/** Where readGameFacts puts a container's count of one item. */
export function chestKey(pos: Vec3Like, item: string): string {
  return `${cellText(pos)} ${item}`;
}

/** Where readGameFacts puts the light count of one set of cells. */
export function litKey(cells: readonly Vec3Like[], min: number): string {
  return `${min}|${cells.map(cellText).join(";")}`;
}

function ago(seconds: number): string {
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  return minutes < 120 ? `${minutes} min ago` : `${Math.round(minutes / 60)} h ago`;
}

export interface ConditionResult {
  ok: boolean;
  /** Human-readable progress, e.g. "inventory *_log 0/1". */
  detail: string;
}

export function matchesName(pattern: string, name: string): boolean {
  if (!pattern.includes("*")) {
    return pattern === name;
  }
  const escaped = pattern.split("*").map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${escaped.join(".*")}$`).test(name);
}

export function countMatching(inventory: Record<string, number>, pattern: string): number {
  let total = 0;
  for (const [name, count] of Object.entries(inventory)) {
    if (matchesName(pattern, name)) total += count;
  }
  return total;
}

/**
 * The advancements a condition asks for, each once. The harness revokes them at a run's start: a
 * bot's name keeps an advancement on its server from an earlier run or test (z1e on server 1,
 * 2026-11-21: "success after 0.3s", kill_dragon done before the run began).
 */
export function advancementsIn(condition: Condition): string[] {
  switch (condition.type) {
    case "advancement":
      return [condition.id];
    case "not":
      return advancementsIn(condition.of);
    case "all":
    case "any":
      return [...new Set(condition.of.flatMap(advancementsIn))];
    default:
      return [];
  }
}

export function evaluate(condition: Condition, state: WorldState): ConditionResult {
  switch (condition.type) {
    case "inventory": {
      const have = countMatching(state.inventory, condition.item);
      return { ok: have >= condition.min, detail: `inventory ${condition.item} ${have}/${condition.min}` };
    }
    case "meals": {
      const have = countMeals(state.inventory);
      return { ok: have >= condition.min, detail: `meals ${have}/${condition.min}` };
    }
    case "blockAt": {
      const actual = state.blockAt(condition.pos);
      const where = `(${condition.pos.x},${condition.pos.y},${condition.pos.z})`;
      if (actual === null) {
        return { ok: false, detail: `block at ${where} not loaded, want ${condition.block}` };
      }
      return { ok: matchesName(condition.block, actual), detail: `block at ${where} is ${actual}, want ${condition.block}` };
    }
    case "near": {
      const dx = state.position.x - condition.pos.x;
      const dy = state.position.y - condition.pos.y;
      const dz = state.position.z - condition.pos.z;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      return { ok: distance <= condition.range, detail: `distance ${distance.toFixed(1)}, want <= ${condition.range}` };
    }
    case "blockNear": {
      if (!state.nearestBlock) return { ok: false, detail: `no ${condition.block} search here, want one within ${condition.range}` };
      const found = state.nearestBlock(condition.block, Math.min(condition.range, 64));
      return found
        ? { ok: true, detail: `${found.name} at (${found.position.x},${found.position.y},${found.position.z}), ${found.distance} away, want ${condition.block} within ${condition.range}` }
        : { ok: false, detail: `no ${condition.block} within ${condition.range}` };
    }
    case "dimension": {
      return { ok: state.dimension === condition.name, detail: `dimension ${state.dimension}, want ${condition.name}` };
    }
    case "endCrystals": {
      const left = state.game?.endCrystals;
      if (left === undefined || left === null) return { ok: false, detail: `end crystals not known (the island is not loaded), want at most ${condition.max}` };
      return { ok: left <= condition.max, detail: `end crystals ${left}, want at most ${condition.max}` };
    }
    case "advancement": {
      const done = state.game?.advancements?.[condition.id] === true;
      return { ok: done, detail: `advancement ${condition.id} ${done ? "done" : "not done"}` };
    }
    case "chest": {
      const where = `chest at (${condition.pos.x},${condition.pos.y},${condition.pos.z})`;
      const seen = state.containerSeen?.(condition.pos) ?? null;
      if (!seen) return { ok: false, detail: `${where} not looked into yet (mc.chestContents shows it), want ${condition.item} ${condition.min}` };
      const have = countMatching(seen.items, condition.item);
      return { ok: have >= condition.min, detail: `${where} held ${condition.item} ${have}/${condition.min} when last looked into, ${ago(seen.secondsAgo)}` };
    }
    case "chestItems": {
      const where = `chest at (${condition.pos.x},${condition.pos.y},${condition.pos.z})`;
      const have = state.game?.chestItems?.[chestKey(condition.pos, condition.item)];
      if (have === undefined || have === null) return { ok: false, detail: `${where} not known (not loaded, or no container), want ${condition.item} ${condition.min}` };
      return { ok: have >= condition.min, detail: `${where} holds ${condition.item} ${have}/${condition.min} (the server's count)` };
    }
    case "lit": {
      const count = state.game?.lit?.[litKey(condition.cells, condition.min)];
      if (count === undefined || count === null) return { ok: false, detail: `light at the ${condition.cells.length} cells not known, want ${condition.min} or more everywhere` };
      return { ok: count.lit >= count.total && count.total > 0, detail: `light ${condition.min} or more at ${count.lit} of ${count.total} cells (the server's light)` };
    }
    case "playerHas": {
      const player = state.game?.player;
      if (!player) return { ok: false, detail: `no scripted player, want it to carry ${condition.item} ${condition.min}` };
      const have = countMatching(player.inventory, condition.item);
      return { ok: have >= condition.min, detail: `${player.name} carries ${condition.item} ${have}/${condition.min}` };
    }
    case "nearPlayer": {
      const player = state.game?.player;
      if (!player?.position) return { ok: false, detail: `the scripted player is not known, want the bot within ${condition.range} of them` };
      const d = Math.hypot(state.position.x - player.position.x, state.position.y - player.position.y, state.position.z - player.position.z);
      return { ok: d <= condition.range, detail: `${player.name} ${d.toFixed(1)} away, want <= ${condition.range}` };
    }
    case "playerHeard": {
      const player = state.game?.player;
      if (!player) return { ok: false, detail: `no scripted player, want it to hear /${condition.pattern}/` };
      const pattern = new RegExp(condition.pattern, "i");
      const since = condition.sinceStep ?? -1;
      const line = player.heard.find((l) => l.step > since && pattern.test(l.text));
      const after = condition.sinceStep !== undefined ? ` after step ${condition.sinceStep}` : "";
      return { ok: line !== undefined, detail: line !== undefined ? `${player.name} heard ${JSON.stringify(line.text.slice(0, 80))}` : `${player.name} heard nothing matching /${condition.pattern}/${after} (${player.heard.length} lines)` };
    }
    case "playerHeardCount": {
      const player = state.game?.player;
      if (!player) return { ok: false, detail: `no scripted player, want it to hear /${condition.pattern}/` };
      const pattern = new RegExp(condition.pattern, "i");
      const lines = player.heard.filter((l) => pattern.test(l.text));
      const min = condition.min ?? 1;
      const ok = lines.length >= min && (condition.max === undefined || lines.length <= condition.max);
      const from = [...new Set(lines.map((l) => l.from).filter(Boolean))].join(", ");
      return { ok, detail: `${player.name} heard ${lines.length} line${lines.length === 1 ? "" : "s"} matching /${condition.pattern}/${from ? ` (from ${from})` : ""}, want ${min}${condition.max !== undefined ? ` to ${condition.max}` : " or more"}` };
    }
    case "playerHeardPosition": {
      const player = state.game?.player;
      if (!player) return { ok: false, detail: `no scripted player, want it to hear where the bot is` };
      const since = condition.sinceStep ?? -1;
      let best: number | null = null;
      for (const line of player.heard) {
        if (line.step <= since || !line.botAt) continue;
        const numbers = [...line.text.matchAll(/-?\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));
        for (let i = 0; i + 2 < numbers.length; i++) {
          const d = Math.hypot(numbers[i] - line.botAt.x, numbers[i + 1] - line.botAt.y, numbers[i + 2] - line.botAt.z);
          if (best === null || d < best) best = d;
        }
      }
      return { ok: best !== null && best <= condition.range, detail: best === null ? `${player.name} heard no position from the bot` : `the position the bot named was ${best.toFixed(1)} from where it stood, want <= ${condition.range}` };
    }
    case "playerScriptDone": {
      const player = state.game?.player;
      return { ok: player?.scriptDone === true, detail: player ? `${player.name} script ${player.scriptDone ? "done" : `at step ${player.step}`}` : "no scripted player" };
    }
    case "dynamic": {
      const inner = dynamicConditions.get(condition.key)?.() ?? null;
      if (!inner) return { ok: false, detail: `${condition.description}: not there yet` };
      const result = evaluate(inner, state);
      return { ok: result.ok, detail: `${condition.description}: ${result.detail}` };
    }
    case "visited": {
      const run = state.game?.run;
      const been = state.dimension === condition.dimension || (run?.visited ?? []).includes(condition.dimension);
      return { ok: been, detail: `${been ? "has been" : "never"} in ${condition.dimension} (${run ? `dimensions so far: ${run.visited.join(", ") || "none"}` : "no record of the run"})` };
    }
    case "traced": {
      const run = state.game?.run;
      const have = run?.traced[condition.record] ?? 0;
      return { ok: have >= condition.min, detail: run ? `traced ${condition.record} ${have}/${condition.min}` : `no record of the run, want ${condition.record} ${condition.min}` };
    }
    case "rods": {
      const have = rodsOf(state.inventory);
      return { ok: have >= condition.min, detail: `blaze rods ${have}/${condition.min} (powder and eyes counted back)` };
    }
    case "pearls": {
      const have = pearlsOf(state.inventory);
      return { ok: have >= condition.min, detail: `ender pearls ${have}/${condition.min} (eyes counted back)` };
    }
    case "riding": {
      const on = state.riding ?? null;
      return { ok: on !== null && matchesName(condition.vehicle, on), detail: `${on ? `seated on a ${on}` : "seated on nothing"}, want a ${condition.vehicle}` };
    }
    case "nearColumn": {
      const distance = Math.hypot(state.position.x - condition.x, state.position.z - condition.z);
      return { ok: distance <= condition.range, detail: `${distance.toFixed(1)} from the column, want <= ${condition.range}` };
    }
    case "not": {
      const inner = evaluate(condition.of, state);
      return { ok: !inner.ok, detail: `not (${inner.detail})` };
    }
    case "all": {
      const results = condition.of.map((c) => evaluate(c, state));
      return { ok: results.every((r) => r.ok), detail: results.map((r) => r.detail).join("; ") };
    }
    case "any": {
      const results = condition.of.map((c) => evaluate(c, state));
      return { ok: results.some((r) => r.ok), detail: results.map((r) => r.detail).join(" | ") };
    }
  }
}
