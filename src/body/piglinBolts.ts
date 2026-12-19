// Round bows3 (docs/phases/bows3.md): piglins with crossbows. The owner's 151 (2026-12-05, translated): "not for the sword
// piglins' skills, but there should be tests against crossbow piglins too, and the like". The skills that meet piglins were
// measured against crossbow piglins (crossbowPiglinBows3.itest.ts, the vanilla profile, every piglin's crossbow read back from
// the server). In the runs a piglin with a crossbow shot the bot wherever it wore no gold: z17h-s9 (the line f6d87da5, 81.0
// min: 10 bolts in 80 s, 20 to 9.9, the defend "piglin is still alive after 20 s", then the flight), z19g-s8 (e8efd24d, 92.6),
// z20c-s3 (58b554ce, 125.8 and 132.3: "still alive after 20 s", "went out of reach after 1 hits") and z20g-s8 (58b554ce, 203.9
// to its death at 205.4: "still alive after 20 s", "went out of reach after 0 hits", 8 bolts in before the flight and the
// blows); 24 of the 30 bolts that hit in the 39 traces of the six snapshots came with the shield raised. The defend reflex took a
// crossbow piglin for a mob that strikes: its chase (combat.ts attack) went after one that backs off from a target within 5
// (the game's backing off for a piglin with a crossbow) and shoots from within 8, the shield raised at each draw (the walk
// at a fifth of its pace).
//
// The owner's rules: against pillagers and the parched, with armour and a shield, "as against skeletons: block, sprint in,
// kill" (feedback-pillager-parched-fight; round 17a put the pillager into 8v's cycle, pillagers.ts), the same shield rules for
// crossbows (the round's brief); a shooter's projectile met with the shield up while it comes (feedback-shield-rule).
// So, each behind a switch of piglinBoltKnobs (off: the line's rules):
// - `cycle`: with armour worn and a shield carried, a piglin with a crossbow that is hostile to the bot (no gold worn, or it
//   struck: observe.ts's reading) is fought by 8v's cycle (shooterFight.ts fightShooters: the shield up until the shot has
//   struck, then a sprint at it and the sword until it is dead), as 17a's pillager. A piglin with a sword stays the melee
//   rules' (piglinPair.ts, the shield fight) and counts among the cycle's others; a neutral one is never taken. Nor is one
//   while a golden piece can go on now (goldAtHand: carried, or the gold to make one): 15a's nether_gold puts it on and the
//   piglins leave the bot alone (the owner's rule: a gold piece always worn in the Nether). Found on netherGold15a's arrival:
//   the cycle at a crossbow piglin put the golden helmet off past the rep's 40 s.
// - `loaded`: a loaded crossbow in a hostile piglin's hand counts as a draw (shield.ts drawingAt): a crossbow is charged (the
//   hand in use, 25 ticks: the draw read so far), then held loaded for 20 to 39 ticks with the hand let go (the game's crossbow attack:
//   once charged, a delay of 20 + 0..19 ticks), then shot. The guard let the shield down in that hold and raised it again at the bolt
//   seen, too late for the shield's 5 ticks to come up at 5 to 8 blocks. A player sees the loaded crossbow held aimed (the
//   crossbow-hold pose the client draws from the item's charged_projectiles); the vanilla profile's view rule holds as for a draw.
//   Only a hostile piglin's (a neutral one's loaded crossbow is aimed at a hoglin it hunts, or held on after it), only a living
//   one's (the drill's probe: the server sends the component while loaded and drops it at the shot), and not while a golden
//   piece can go on now (goldAtHand; netherGold15a's arrival: the guard's shield held 6 s at a time, again and again, and the
//   golden helmet, a quiet chore, never found its moment in the rep's 40 s).
// Env: BOWS3_CYCLE=off, BOWS3_LOADED=off (the measure's arms).
import type { Bot } from "mineflayer";
import type { Entity } from "prismarine-entity";
import { wearsGold } from "./items";
import { isProvoked } from "./threats";

const knob = (name: string): boolean => (process.env[name] ?? "on").trim().toLowerCase() !== "off";

export const piglinBoltKnobs = { cycle: knob("BOWS3_CYCLE"), loaded: knob("BOWS3_LOADED") };

/** The armour as the care reads it (caution.ts armourOf). */
type Armour = "full" | "part" | "none";

/** `cycle` (pure): whether 8v's cycle takes crossbow piglins: armour worn and a shield carried (the pillager's, pillagers.ts). */
export function crossbowPiglinsInCycle(s: { armour: Armour; shield: boolean }, knobs: typeof piglinBoltKnobs = piglinBoltKnobs): boolean {
  return knobs.cycle && s.shield && s.armour !== "none";
}

/** The cycle's kinds with the piglin added (`cycle`), one set per kinds set given. */
const withPiglin = new WeakMap<ReadonlySet<string>, ReadonlySet<string>>();

/** `cycle` (pure): the kinds of 8v's cycle, the piglin added when crossbowPiglinsInCycle (each piglin then by cycleTakes). */
export function cycleKindsWithPiglins(kinds: ReadonlySet<string>, s: { armour: Armour; shield: boolean }, knobs: typeof piglinBoltKnobs = piglinBoltKnobs): ReadonlySet<string> {
  if (!crossbowPiglinsInCycle(s, knobs) || kinds.has("piglin")) return kinds;
  let out = withPiglin.get(kinds);
  if (!out) withPiglin.set(kinds, (out = new Set([...kinds, "piglin"])));
  return out;
}

/** The item a mob holds in its main hand (prismarine-entity: heldItem, else the equipment's first). */
function heldOf(entity: { heldItem?: unknown; equipment?: unknown[] }): { name?: string; componentMap?: Map<string, { data?: unknown }> } | null {
  const held = (entity.heldItem ?? entity.equipment?.[0] ?? null) as { name?: string; componentMap?: Map<string, { data?: unknown }> } | null;
  return held ?? null;
}

/** Whether a mob holds a crossbow. */
export function holdsCrossbow(entity: { heldItem?: unknown; equipment?: unknown[] }): boolean {
  return heldOf(entity)?.name === "crossbow";
}

/**
 * `loaded` (pure): a crossbow in the hand with a projectile in it: its charged_projectiles component there and not empty (1.21.11's
 * protocol: `{ projectiles: Slot[] }`; the server sends the component while the crossbow is loaded and drops it at the shot, the
 * drill's probe).
 */
export function loadedCrossbow(entity: { heldItem?: unknown; equipment?: unknown[] }): boolean {
  const held = heldOf(entity);
  if (held?.name !== "crossbow") return false;
  const charged = held.componentMap?.get("charged_projectiles");
  if (!charged) return false;
  const data = charged.data as unknown;
  if (Array.isArray(data)) return data.length > 0;
  const projectiles = (data as { projectiles?: unknown[] } | undefined)?.projectiles;
  return Array.isArray(projectiles) ? projectiles.length > 0 : data !== undefined && data !== null;
}

/**
 * `loaded`: whether a piglin's loaded crossbow counts as a draw at the bot (shield.ts drawingAt): only a piglin hostile to the
 * bot (piglinHostile). A neutral one's loaded crossbow is aimed at another (a hoglin it hunts) or held on after its target is
 * gone (the drill's hoglin case: with gold worn, the guard's shield up 6 s of every 7 at a piglin 1.3 off once the hoglin was
 * dead); its charge (the hand in use) is read as before. Nor while a golden piece can go on now (goldAtHand): a crossbow
 * piglin is then drawing almost all the time, the guard's shield stayed up 6 s at a time, and 15a's nether_gold (a quiet
 * chore) never found its moment; with the line's gaps in the hold the piece goes on and the piglins turn neutral.
 */
export function loadedDraws(bot: Bot, entity: Entity, knobs: typeof piglinBoltKnobs = piglinBoltKnobs): boolean {
  return knobs.loaded && entity.name === "piglin" && loadedCrossbow(entity as never) && piglinHostile(bot, entity) && !goldAtHand(bot);
}

/** A piglin hostile to the bot by observe.ts's reading: no gold worn, or it (or one of its group) struck the bot. */
export function piglinHostile(bot: Bot, entity: Entity): boolean {
  return !wearsGold(bot) || isProvoked(bot, entity);
}

/**
 * `cycle`: whether 8v's cycle takes this mob, its kind in `kinds`: a piglin only with a crossbow in hand and hostile to the bot,
 * and no golden piece to put on now (goldAtHand; cycleKindsWithPiglins puts the piglin into the kinds only with the knob on);
 * every other kind by its name, as before.
 */
export function cycleTakes(bot: Bot, kinds: ReadonlySet<string>, entity: Entity | undefined): boolean {
  const name = entity?.name;
  if (!entity || !name || !kinds.has(name)) return false;
  return name !== "piglin" || (holdsCrossbow(entity as never) && piglinHostile(bot, entity) && !goldAtHand(bot));
}

/**
 * `cycle`: a golden piece can go on now: in the Nether with none worn by the rule, one carried or the gold carried to make one
 * (netherGold.ts goldStep: wear or make). Then the cycle leaves the piglins to 15a's nether_gold (a quiet chore the fight would
 * cut): with gold worn they are neutral. In netherGold15a's `some` (5 ingots' worth carried, a crossbow piglin and one with a
 * golden spear at the arrival) the cycle took the crossbow piglin at 2.9 s and the helmet was still not on at the rep's end.
 */
export function goldAtHand(bot: Bot): boolean {
  return !!bot.inventory?.slots && goldOnNow(bot);
}

/** goldAtHand's read, set by netherGold.ts (its goldStep), so that this module imports none of netherGold's (a cycle of imports). */
let goldOnNow: (bot: Bot) => boolean = () => false;

/** netherGold.ts: the read of a golden piece that can go on now (goldAtHand). */
export function setGoldAtHand(read: (bot: Bot) => boolean): void {
  goldOnNow = read;
}
