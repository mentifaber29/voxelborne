import type { Bot } from "mineflayer";

/**
 * 16w: the movement speed attribute as 1.21.11 sends it reaches the physics (docs/phases/16w.md; round 16s's open point 3).
 * prismarine-physics (the copy mineflayer loads, 1.11.1) reads the walking speed from the bot's attributes under
 * `mcData.attributesByName.movementSpeed.resource`, "minecraft:movement_speed"; mineflayer keeps each attribute under the
 * protocol's key, and minecraft-data's 1.21.11 protocol names this one "generic.movement_speed" (entity_update_attributes'
 * mapper, 22). Never found, so prismarine took its own base 0.1 with no modifier: every server-side change of the walking
 * speed was lost. Slowness (a stray's arrow, a potion) and Speed, Soul Speed's bonus (16s: 4.3 b/s on soul sand where the game
 * walks 6.97), the powder snow's freeze. A slowed player walks slower; the bot did not (AGENTS.md: only what a survival player
 * can do; what a player is forced to do, the bot too).
 *
 * The game, as 1.21.11 behaves:
 * - The speed on the ground: the walking speed times 0.21600002, divided by the cube of the block's friction (in the air the
 *   flying speed, 0.02 or 0.026 sprinting: no attribute); each tick the player's walking speed is set to the movement speed
 *   attribute's value, as a float. prismarine's `attributeSpeed * 0.1627714 / inertia^3` is the
 *   same with its inertia = friction x 0.91.
 * - The value: the base, plus every add_value, then plus base x every add_multiplied_base, then times
 *   (1 + amount) for every add_multiplied_total; prismarine's getAttributeValue is that formula.
 * - The sprint: the modifier "minecraft:sprinting" (0.3, add_multiplied_total)
 *   removed, and added again when sprinting: by the client's own sprint. The server adds the same modifier when it is told
 *   of the sprint (16c) and sends it back; a client that is sent the attributes sets the base, removes every
 *   modifier and adds the snapshot's, so after a snapshot the client has what the server has, until its sprint changes again.
 *   prismarine adds its own sprint modifier by the sprint key (and removes it by its own UUID): the server's
 *   "minecraft:sprinting" is taken out here, so the sprint counts once, by the client's sprint as the game's does.
 * - The effects: Speed "minecraft:effect.speed" +0.2 a level, Slowness "minecraft:effect.slowness"
 *   -0.15 a level, both add_multiplied_total; Soul Speed (its enchantment's location_changed) +0.0405 + 0.0105 a level
 *   above the first, add_value, on soul sand and soul soil. All server-side, synced to the client in the attribute.
 * - A respawn after a death: the game's client keeps only the base values; mineflayer keeps the entity and its
 *   attributes. Not needed here: the server sends the new player's movement speed 3 to 4 ms after the respawn packet, before
 *   the first physics tick (docs/phases/16w.md, the drill's "respawn"), so a Slowness of before the death never reaches a tick.
 *
 * Where: bot.physics.simulatePlayer wrapped per bot (as useSlow.ts, 15l, and blockSpeed.ts, 16s), so mineflayer's tick and
 * every preview the body runs on it (the lava guard's ways, nav's previews, the fall reflex's, mineflayer-pathfinder's own
 * checks) read the same speed. During the call the state's attributes are a view: the server's movement speed (its base and
 * its modifiers, the sprint's taken out) under prismarine's key; nothing of mineflayer's own state is changed.
 *
 * Off (`on` false): the line (prismarine's own 0.1). SPEED_ATTRIBUTE=off starts a process with it off (any drill's line arm).
 */
export const speedAttributeKnobs = {
  /** The movement speed attribute the server sent, read by the physics. */
  on: (process.env.SPEED_ATTRIBUTE ?? "on").trim().toLowerCase() !== "off"
};

/** The keys mineflayer may keep the movement speed under (the protocol's: 1.21.11 "generic.movement_speed"). */
export const SPEED_KEYS: readonly string[] = ["generic.movement_speed", "movement_speed", "minecraft:generic.movement_speed", "minecraft:movement_speed"];
/** The sprint's modifier: 1.21.11's id, and the UUID of the versions before 1.20.5 (prismarine's own). */
export const SPRINTING_IDS: ReadonlySet<string> = new Set(["minecraft:sprinting", "sprinting", "662a6b8d-da3e-4c1c-8813-96ea6097278d"]);
/** The sprint's modifier (0.3 as a float, add_multiplied_total). */
export const SPRINT_AMOUNT = Math.fround(0.3);
/** The movement_speed attribute's range: 0 to 1024. */
const MAX_SPEED = 1024;

/** A modifier as mineflayer keeps it: the protocol's field is `uuid`, in 1.21.11 an identifier ("minecraft:effect.speed"). */
export type Modifier = { uuid?: string; id?: string; amount?: number; operation?: number };
export type Attribute = { value?: number; modifiers?: Modifier[] };
type Attributes = Record<string, Attribute | undefined>;

function isSprinting(m: Modifier): boolean {
  return SPRINTING_IDS.has(String(m.uuid ?? m.id ?? ""));
}

/**
 * The movement speed the server sent (the first of SPEED_KEYS mineflayer keeps), a fresh copy: its base and its modifiers
 * but the sprint's. Null when none was sent (then the game's base, 0.1, is prismarine's own).
 */
export function serverMovementSpeed(attributes: Attributes | null | undefined): { value: number; modifiers: Modifier[] } | null {
  const sent = sentSpeed(attributes);
  return sent ? speedCopy(sent) : null;
}

/** The movement speed attribute as mineflayer keeps it (the first of SPEED_KEYS with a value), or null. */
function sentSpeed(attributes: Attributes | null | undefined): (Attribute & { value: number }) | null {
  if (!attributes) return null;
  for (const key of SPEED_KEYS) {
    const a = attributes[key];
    if (a && typeof a.value === "number" && Number.isFinite(a.value)) return a as Attribute & { value: number };
  }
  return null;
}

/** A copy of the attribute: its base, its modifiers but the sprint's. */
function speedCopy(a: Attribute & { value: number }): { value: number; modifiers: Modifier[] } {
  return { value: a.value, modifiers: (a.modifiers ?? []).filter((m) => !isSprinting(m)).map((m) => ({ ...m })) };
}

/** The attribute's value as the game computes it (add_value, add_multiplied_base, add_multiplied_total), clamped. */
export function attributeValue(a: { value: number; modifiers: Modifier[] }, max = MAX_SPEED): number {
  let base = a.value;
  for (const m of a.modifiers) if (m.operation === 0) base += m.amount ?? 0;
  let v = base;
  for (const m of a.modifiers) if (m.operation === 1) v += base * (m.amount ?? 0);
  for (const m of a.modifiers) if (m.operation === 2) v *= 1 + (m.amount ?? 0);
  return Math.min(max, Math.max(0, v));
}

/**
 * The walking speed the game's player has with these attributes (the attribute's value as a float, each tick), the sprint's
 * modifier by `sprinting`: 0.1 with none sent (0.13 sprinting).
 */
export function movementSpeed(attributes: Attributes | null | undefined, sprinting: boolean): number {
  const a = serverMovementSpeed(attributes) ?? { value: 0.1, modifiers: [] };
  if (sprinting) a.modifiers.push({ uuid: "minecraft:sprinting", amount: SPRINT_AMOUNT, operation: 2 });
  return Math.fround(attributeValue(a));
}

type SimState = { attributes?: Attributes };
type Sim = { simulatePlayer?: (state: SimState, world: unknown) => unknown; movementSpeedAttribute?: unknown };
const installed = new WeakSet<Bot>();

/**
 * Installs the movement speed attribute on `bot` (once): wraps bot.physics.simulatePlayer, so the tick and every preview on it
 * read the server's speed.
 */
export function installSpeedAttribute(bot: Bot): void {
  if (installed.has(bot)) return;
  installed.add(bot);
  const physics = (bot as unknown as { physics?: Sim }).physics;
  const simulate = physics?.simulatePlayer;
  if (!physics || typeof simulate !== "function") return;
  // prismarine's own key (minecraft-data's resource name): where it looks.
  const key = typeof physics.movementSpeedAttribute === "string" ? physics.movementSpeedAttribute : "minecraft:movement_speed";
  // The copy made once per attribute the server sent (mineflayer puts a new object at each update). prismarine's own sprint
  // modifier goes on the copy's list and is taken off again by its UUID at the next call, so the copy can be used again.
  const copies = new WeakMap<object, { value: number; modifiers: Modifier[] }>();
  const copyOf = (attributes: Attributes | undefined): { value: number; modifiers: Modifier[] } | null => {
    const sent = sentSpeed(attributes);
    if (!sent) return null;
    let copy = copies.get(sent);
    if (!copy) {
      copy = speedCopy(sent);
      copies.set(sent, copy);
    }
    return copy;
  };
  physics.simulatePlayer = (state, world) => {
    if (!speedAttributeKnobs.on || !state) return simulate.call(physics, state, world);
    const speed = copyOf(state.attributes);
    if (!speed) return simulate.call(physics, state, world);
    const was = state.attributes;
    // A view over the bot's own attributes (blockSpeed.ts reads movement_efficiency through it), the speed under prismarine's key.
    state.attributes = Object.create(was ?? null, { [key]: { value: speed, enumerable: true } }) as Attributes;
    try {
      return simulate.call(physics, state, world);
    } finally {
      state.attributes = was;
    }
  };
}
