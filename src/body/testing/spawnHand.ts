// Round bows1 (docs/phases/bows1.md): a vanilla /summon with any NBT skips the mob's spawn setup, so the mob gets none of the
// equipment a spawn gives it: a skeleton (a stray, a bogged, a parched) summoned so has no bow and walks up to strike at hand, a
// wither skeleton no stone sword, a pillager no crossbow, a piglin brute no golden axe (its blow then disables no shield), a
// zombified piglin no golden sword. Round 20a2 found it (its record section 6 point 6): 20a's drill meant a shooter and measured
// a mob that strikes. Since 1.21.5 the hand is `equipment:{mainhand:...}` in the NBT; the old `HandItems` list is read no more
// (13r's crossbow piglins had none). A /summon without NBT runs the spawn setup (the game's own gear, and its dice: a baby, a
// jockey); so does nothing else: even an empty compound `{}` skips it.
//
// Round bows2 (docs/phases/bows2.md), the owner's word of 2026-12-05 (his question 84): every drill really spawns real mobs, a
// wither skeleton with its sword, a skeleton with its bow, "not that my tests were never built properly". So:
// - the piglin is in the list now, with the crossbow (his question 89: in drills a piglin carries a crossbow; a drill that means
//   the golden sword names it): its spawn's dice give a crossbow or a golden sword (or a baby, nothing), so a drill's piglin is
//   always made explicit, a summon of one without NBT too;
// - summonArmed is the drills' summon: it gives the hand (armed()), runs the summon, and reads the hand back from the server
//   (an `execute if entity` at the summon's spot with the NBT test of the hand) and throws when a mob that must hold its weapon
//   is bare or holds another; proveHands does the reading for a hand given by `item replace` after the summon;
// - spawnHandGuard.test.ts (no server) fails for a summon of these kinds that does not go through summonArmed, unless it is
//   listed there as bare on purpose, with the reason.
//
// Not in the list, on purpose: a drowned (a trident or a rod by the dice, mostly nothing: a bare drowned is the common one, and
// the drills that mean a thrower give the trident, proven by summonArmed or proveHands), the zombie kind (a tool now and then:
// bare is the common one; a drill that means a tool names it and is proven alike).
//
// SPAWN_HAND=off: no hand given and none proven (the drills as they were before bows1), for the before arm of a re-measure.

/** The weapon a drill's mob of the kind holds: the one its spawn always gives it (the spawn setup's default gear), the piglin's crossbow (bows2, the owner's question 89). */
export const SPAWN_WEAPONS: Readonly<Record<string, string>> = {
  skeleton: "bow",
  stray: "bow",
  bogged: "bow",
  parched: "bow",
  wither_skeleton: "stone_sword",
  pillager: "crossbow",
  vindicator: "iron_axe",
  piglin: "crossbow",
  piglin_brute: "golden_axe",
  zombified_piglin: "golden_sword"
};

/** bows2: the kinds whose hand at a spawn is the dice's (a piglin: a crossbow, a golden sword, or a baby with nothing): a summon without NBT gets the hand named in NBT. */
export const SPAWN_DICE: ReadonlySet<string> = new Set(["piglin"]);

/** `on`: the spawn's weapon given and proven (bows1, bows2); off (SPAWN_HAND=off): none, the drills' mobs as before bows1. */
export const spawnHandKnobs = { on: process.env.SPAWN_HAND !== "off" };

/**
 * The NBT entry of the hand for a mob of `kind`: `equipment:{mainhand:{id:"minecraft:bow",count:1}}` for a skeleton, `item` (an
 * item id without its namespace) for another hand, "" for a kind with no weapon of its spawn and no item named, or with the
 * knob off.
 */
export function spawnHand(kind: string, item: string | null = SPAWN_WEAPONS[kind] ?? null): string {
  if (!spawnHandKnobs.on || !item) return "";
  return `equipment:{mainhand:{id:"minecraft:${item.replace(/^minecraft:/, "")}",count:1}}`;
}

/**
 * The summon's NBT compound `nbt` ("{...}", or "" for none) with the hand of `kind` added (spawnHand): unchanged when the kind has
 * no weapon, the knob is off, or the compound names a main hand already (the drill's own); a compound whose `equipment` names
 * other slots only (a helmet) gets the main hand put in beside them (bows2: armed() left it bare before).
 */
export function armed(kind: string, nbt: string, item?: string | null): string {
  const hand = item === undefined ? spawnHand(kind) : spawnHand(kind, item);
  if (!hand || /\bmainhand\s*:/.test(nbt)) return nbt;
  const text = nbt.trim();
  if (text === "") return `{${hand}}`;
  if (!text.startsWith("{") || !text.endsWith("}")) throw new Error(`not an NBT compound: ${nbt}`);
  const slots = /\bequipment\s*:\s*\{/.exec(text);
  if (slots) {
    const at = slots.index + slots[0].length;
    const mainhand = hand.slice("equipment:{".length, -1);
    const rest = text.slice(at).trimStart();
    return `${text.slice(0, at)}${mainhand}${rest.startsWith("}") ? "" : ","}${text.slice(at)}`;
  }
  const inner = text.slice(1, -1).trim();
  return inner === "" ? `{${hand}}` : `{${inner},${hand}}`;
}

/** bows2: what sends a server command (an RCON send, the arena's cmd, a drill's wrapper for a dimension). */
export type CommandRunner = (command: string) => Promise<string>;

/** bows2: a summon command's parts: the `execute ... run ` before it, the kind, the place ("x y z", null for none), the NBT ("" for none). */
export interface SummonParts {
  prefix: string;
  kind: string;
  at: string | null;
  nbt: string;
}

const COORD = String.raw`[~^\-+.\d][^\s{]*`;
const SUMMON = new RegExp(String.raw`^([\s\S]*?)\bsummon\s+(?:minecraft:)?([a-z_]+)(?:\s+(${COORD}\s+${COORD}\s+${COORD}))?\s*(\{[\s\S]*\})?\s*$`);

/** bows2: the parts of a summon command, null when it is none. */
export function parseSummon(command: string): SummonParts | null {
  const m = SUMMON.exec(command.trim());
  if (!m) return null;
  return { prefix: m[1], kind: m[2], at: m[3] ?? null, nbt: m[4] ?? "" };
}

/** bows2: the summon command put together again from its parts. */
export function summonCommand(parts: SummonParts): string {
  return `${parts.prefix}summon minecraft:${parts.kind}${parts.at ? ` ${parts.at}` : ""}${parts.nbt ? ` ${parts.nbt}` : ""}`;
}

/**
 * bows2: the item the summoned mob must hold, without its namespace: the main hand its NBT names, else `item`, else its kind's
 * (SPAWN_WEAPONS); null when it must hold none in particular (a zombie, a blaze, a bare drowned).
 */
export function handToProve(parts: SummonParts, item?: string): string | null {
  const named = /\bmainhand\s*:\s*\{[^{}]*?\bid\s*:\s*"(?:minecraft:)?([a-z_]+)"/.exec(parts.nbt);
  if (named) return named[1];
  if (item) return item.replace(/^minecraft:/, "");
  return SPAWN_WEAPONS[parts.kind] ?? null;
}

/**
 * bows2: the summon as a drill sends it, the hand given: the NBT through armed(); a summon without NBT kept so (the game's own
 * gear, the spawn setup) unless the kind's hand is the dice's (a piglin) or `item` names another than its spawn's.
 */
export function armSummon(command: string, item?: string): { parts: SummonParts; command: string } {
  const parts = parseSummon(command);
  if (!parts) throw new Error(`bows2 summonArmed: not a summon command: ${command}`);
  if (!spawnHandKnobs.on) return { parts, command };
  const hand = item ?? SPAWN_WEAPONS[parts.kind] ?? null;
  const explicit = parts.nbt !== "" || (!!hand && (SPAWN_DICE.has(parts.kind) || (item !== undefined && item.replace(/^minecraft:/, "") !== SPAWN_WEAPONS[parts.kind])));
  if (!explicit) return { parts, command };
  const nbt = item === undefined ? armed(parts.kind, parts.nbt) : armed(parts.kind, parts.nbt, item);
  const out = { ...parts, nbt };
  return { parts: out, command: nbt === parts.nbt ? command : summonCommand(out) };
}

/** "Test passed, count: 3" (execute if entity) as 3, "Test passed" as 1, "Test failed" as 0. */
export function testCount(out: string): number {
  const m = /count:\s*(\d+)/i.exec(out);
  if (m) return Number(m[1]);
  return /passed/i.test(out) ? 1 : 0;
}

/** bows2: how far from the summon's spot the mob is looked for (it may fall or step a little before the next command). */
export const PROOF_RADIUS = 2;

/** The lines of hands that could not be read (no mob found where it was summoned); printed, not thrown. */
export const unproven: string[] = [];

const bareOf = (item: string): string => `nbt=!{equipment:{mainhand:{id:"minecraft:${item}"}}}`;

/**
 * bows2: reads back the hand of the mob of `parts` just summoned: the mob of its kind nearest the summon's spot (within
 * PROOF_RADIUS: the new one, as the next command comes within a tick or two) holds `item`. Throws when it is bare or holds
 * another; no mob of the kind there (a summon into land not loaded) is printed as unproven, not thrown.
 */
export async function proveSummoned(run: CommandRunner, parts: SummonParts, item: string, command = summonCommand(parts)): Promise<void> {
  const at = parts.at ? `positioned ${parts.at} ` : "";
  const nearest = `@e[type=minecraft:${parts.kind},distance=..${PROOF_RADIUS},sort=nearest,limit=1]`;
  const out = await run(`${parts.prefix}execute ${at}as ${nearest} if entity @s[nbt={equipment:{mainhand:{id:"minecraft:${item}"}}}]`);
  if (/passed/i.test(out)) return;
  const found = testCount(await run(`${parts.prefix}execute ${at}if entity ${nearest}`));
  if (found === 0) {
    const line = `BOWS2 HAND UNPROVEN: no ${parts.kind} within ${PROOF_RADIUS} of the summon to read its ${item} from (${command.slice(0, 160)})`;
    unproven.push(line);
    console.log(line);
    return;
  }
  const held = await run(`${parts.prefix}execute ${at}run data get entity ${nearest} equipment.mainhand.id`);
  const holds = /"minecraft:([a-z_]+)"/.exec(held)?.[1] ?? "nothing";
  throw new Error(`bows2: a ${parts.kind} summoned by the drill holds ${holds}, not its ${item} (docs/phases/bows2.md; SPAWN_HAND=off for the bare arm): ${command.slice(0, 200)}`);
}

/**
 * bows2, the drills' summon: `command` (a summon, an `execute ... run summon ...` too) with the hand given (armSummon), sent through
 * `run`, the hand read back from the server (proveSummoned) for a kind of SPAWN_WEAPONS or a hand named (in the NBT or `item`).
 * Returns the summon's reply. `item`: the hand to give and prove instead of the kind's (a piglin's "golden_sword").
 * With SPAWN_HAND=off the command goes as it is and nothing is read.
 */
export async function summonArmed(run: CommandRunner, command: string, item?: string): Promise<string> {
  const { parts, command: sent } = armSummon(command, item);
  const out = await run(sent);
  const hand = spawnHandKnobs.on ? handToProve(parts, item) : null;
  if (!hand) return out;
  if (!/Summoned/i.test(out)) {
    // The drill reads its own summon's failure; a reply that says nothing of it leaves the hand unread, said so.
    const line = `BOWS2 HAND UNPROVEN: the summon answered "${String(out).slice(0, 80)}" (${sent.slice(0, 160)})`;
    unproven.push(line);
    console.log(line);
    return out;
  }
  await proveSummoned(run, parts, hand, sent);
  return out;
}

/**
 * bows2: reads back a hand given after the summon (`item replace entity <selector> weapon.mainhand with <item>`): every mob of
 * `selector` ("@e[...]") holds `item`. Throws when one does not; none found is printed as unproven. Nothing with SPAWN_HAND=off.
 */
export async function proveHands(run: CommandRunner, selector: string, item: string): Promise<void> {
  if (!spawnHandKnobs.on) return;
  const m = /^@e\[([\s\S]*)\]$/.exec(selector.trim());
  if (!m) throw new Error(`bows2 proveHands: not an @e[...] selector: ${selector}`);
  const bare = item.replace(/^minecraft:/, "");
  const found = testCount(await run(`execute if entity ${selector}`));
  if (found === 0) {
    const line = `BOWS2 HAND UNPROVEN: no mob of ${selector} to read its ${bare} from`;
    unproven.push(line);
    console.log(line);
    return;
  }
  const without = testCount(await run(`execute if entity @e[${m[1]},${bareOf(bare)}]`));
  if (without > 0) throw new Error(`bows2: ${without} of ${found} mobs of ${selector} hold no ${bare} (docs/phases/bows2.md; SPAWN_HAND=off for the bare arm)`);
}
