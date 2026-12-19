import { chestKey, litKey, type Condition } from "../core/conditions";
import type { GameFacts, Vec3Like } from "../core/worldState";

/** Which facts a condition needs from the server. */
export interface GameFactNeeds {
  endCrystals: boolean;
  advancements: string[];
  /** Containers and the item counted in each; absent when none. */
  chests?: Array<{ pos: Vec3Like; item: string }>;
  /** Sets of cells and the light level each must reach; absent when none. */
  lit?: Array<{ cells: Vec3Like[]; min: number }>;
}

export function gameFactsNeeded(condition: Condition): GameFactNeeds {
  const needs: GameFactNeeds = { endCrystals: false, advancements: [] };
  const visit = (c: Condition): void => {
    if (c.type === "endCrystals") needs.endCrystals = true;
    else if (c.type === "advancement" && !needs.advancements.includes(c.id)) needs.advancements.push(c.id);
    else if (c.type === "chestItems") (needs.chests ??= []).push({ pos: c.pos, item: c.item });
    else if (c.type === "lit") (needs.lit ??= []).push({ cells: c.cells, min: c.min });
    else if (c.type === "all" || c.type === "any") c.of.forEach(visit);
  };
  visit(condition);
  return needs;
}

export function needsGameFacts(needs: GameFactNeeds): boolean {
  return needs.endCrystals || needs.advancements.length > 0 || (needs.chests?.length ?? 0) > 0 || (needs.lit?.length ?? 0) > 0;
}

const at = (p: Vec3Like): string => `${p.x} ${p.y} ${p.z}`;
const itemId = (item: string): string => (item.includes(":") ? item : `minecraft:${item}`);

/** The game's rule for the other half of a double chest: a left half's partner is clockwise of its facing, a right half's counterclockwise. */
const CLOCKWISE: Record<string, Vec3Like> = { north: { x: 1, y: 0, z: 0 }, east: { x: 0, y: 0, z: 1 }, south: { x: -1, y: 0, z: 0 }, west: { x: 0, y: 0, z: -1 } };

/** Where the other half of a double chest at `pos` is, or null for a single chest, a barrel or no container. */
export async function chestPartner(send: (command: string) => Promise<string>, pos: Vec3Like): Promise<Vec3Like | null> {
  const passes = async (test: string): Promise<boolean> => /^Test passed/.test(await send(`execute in minecraft:overworld if block ${at(pos)} ${test}`));
  for (const block of ["minecraft:chest", "minecraft:trapped_chest"]) {
    if (await passes(`${block}[type=single]`)) return null;
    for (const facing of Object.keys(CLOCKWISE)) {
      for (const type of ["left", "right"]) {
        if (!(await passes(`${block}[facing=${facing},type=${type}]`))) continue;
        const cw = CLOCKWISE[facing];
        const d = type === "left" ? cw : { x: -cw.x, y: 0, z: -cw.z };
        return { x: pos.x + d.x, y: pos.y, z: pos.z + d.z };
      }
    }
  }
  return null;
}

/** How many of `item` the container at `pos` holds, both halves of a double chest; null when it cannot be read. */
export async function readChestCount(send: (command: string) => Promise<string>, pos: Vec3Like, item: string): Promise<number | null> {
  const countAt = async (p: Vec3Like): Promise<number | null> => {
    const out = await send(`execute in minecraft:overworld if items block ${at(p)} container.* ${itemId(item)}`);
    if (/^Test passed/.test(out)) return parseCount(out);
    if (/^Test failed/.test(out)) return 0;
    // "... is not a container", "That position is not loaded"
    return null;
  };
  const here = await countAt(pos);
  if (here === null) return null;
  const partner = await chestPartner(send, pos);
  const there = partner ? await countAt(partner) : 0;
  return here + (there ?? 0);
}

/** How many of the cells have at least light `min`, as the game counts it; null when an answer is not understood. */
export async function readLight(send: (command: string) => Promise<string>, cells: readonly Vec3Like[], min: number): Promise<{ lit: number; total: number } | null> {
  let lit = 0;
  for (const cell of cells) {
    const out = await send(`execute in minecraft:overworld positioned ${at(cell)} if predicate {condition:"minecraft:location_check",predicate:{light:{light:{min:${min}}}}}`);
    if (/^Test passed/.test(out)) lit += 1;
    else if (!/^Test failed/.test(out)) return null;
  }
  return { lit, total: cells.length };
}

/**
 * The ten obsidian pillars of the main island stand on a ring of radius 42 around the exit portal
 * (the game's own formula). A crystal count is only trusted while every one of them is loaded: with
 * no player near (a bot that died respawns in the overworld) the count would come back as 0.
 */
export const END_PILLARS: ReadonlyArray<{ x: number; z: number }> = Array.from({ length: 10 }, (_, i) => {
  const angle = 2 * (-Math.PI + (Math.PI / 10) * i);
  return { x: Math.floor(42 * Math.cos(angle)), z: Math.floor(42 * Math.sin(angle)) };
});

/** Parses "Test passed. Count: 3" (3) and "Test failed" (0) from `execute if entity`. */
export function parseCount(output: string): number {
  const match = /Count: (\d+)/.exec(output);
  if (match) return Number(match[1]);
  return /^Test passed/.test(output) ? 1 : 0;
}

/** Reads the facts over RCON. A fact that cannot be read is left unknown, never guessed. */
export async function readGameFacts(send: (command: string) => Promise<string>, botName: string, needs: GameFactNeeds): Promise<GameFacts> {
  const facts: GameFacts = {};
  if (needs.endCrystals) {
    const loaded = END_PILLARS.map((p) => `if loaded ${p.x} 64 ${p.z}`).join(" ");
    const islandLoaded = /^Test passed/.test(await send(`execute in minecraft:the_end ${loaded}`));
    facts.endCrystals = islandLoaded ? parseCount(await send("execute in minecraft:the_end if entity @e[type=minecraft:end_crystal,x=0,y=64,z=0,distance=..160]")) : null;
  }
  if (needs.advancements.length > 0) {
    facts.advancements = {};
    for (const id of needs.advancements) {
      facts.advancements[id] = /^Test passed/.test(await send(`execute if entity @a[name=${botName},advancements={${id}=true}]`));
    }
  }
  if (needs.chests && needs.chests.length > 0) {
    facts.chestItems = {};
    for (const { pos, item } of needs.chests) facts.chestItems[chestKey(pos, item)] = await readChestCount(send, pos, item);
  }
  if (needs.lit && needs.lit.length > 0) {
    facts.lit = {};
    for (const { cells, min } of needs.lit) facts.lit[litKey(cells, min)] = await readLight(send, cells, min);
  }
  return facts;
}
