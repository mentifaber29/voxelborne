import type { Bot } from "mineflayer";

/**
 * 16c: the sprint told to the server as 1.21.11 reads it (docs/phases/16c.md; round 15l's open point 1). The owner's word of
 * 2026-12-01: "Yes, a narrow round": send the right action for 1.21.11, then measure the fights and the food against the line.
 *
 * What the line sent. mineflayer's setControlState("sprint") writes entity_action with `actionId` 3 (start) or 4 (stop): the
 * names only where its feature `entityActionUsesStringMapper` says so, and minecraft-data has no such feature, so never. Those
 * are the ids of 1.20.x (whose actions began with the sneak's two). 1.21.6 moved the sneak to player_input, and the 1.21.11
 * server reads the action by its number: 0 stop sleeping, 1 start sprinting, 2 stop sprinting, 3 start a riding jump, 4 stop
 * it, 5 open the inventory, 6 start fall flying (minecraft-data's mapping for 1.21.11 has the same order). The client's
 * compiled serializer writes a number the mapping does not name as it is (`swapped[value] || value`), so 3 and 4 went out as
 * a riding jump, which the server ignores without a jumping mount. The physics sprinted (5.6 b/s); the server's flag never did: no
 * sprint knockback on the bot's hits, no sprint exhaustion, no swimming pose, no sprinting player for others.
 *
 * The fix: during mineflayer's own sprint write (synchronous, nothing else in it asks), the feature answers yes when this
 * version's entity_action takes the action by name and has the sprint's names (sprintByName), so mineflayer writes
 * "start_sprinting" / "stop_sprinting" and the serializer puts the version's ids on the wire (1 and 2 on 1.21.11, 3 and 4 on
 * 1.20.x). The packet still goes only when the physics' sprint changes, as before: the server's flag follows the client's.
 *
 * And no sprint with food 6 or less (`food`): the game's client begins none and stops one (its start and its stop both ask
 * whether the food is above 6, or the player may fly);
 * the server does not check (a sprint's start sets the flag at any food). prismarine-physics sprints on the key alone, so on the
 * line the bot ran at 5.6 b/s at any food, and the server, told now, would have that sprint too, its exhaustion (0.1 a metre,
 * 0.2 a jump) on a bar already low. The key as pressed is kept: the sprint begins when the bar is over 6 again. creeper.ts and
 * cook.ts already reckon with this rule ("food 6 or less: no sprint").
 *
 * Off (`on` false): the line's write and the line's sprint at any food, unchanged. Installed below useSlow.ts (15l), whose hold
 * of the sprint under an item in use calls this as its raw key; its getControlState("sprint") still reads the key as pressed.
 * The physics' sprint, the one the server is told of, is `sprintOn` (the swimming pose follows it: underwater.ts).
 */
export const sprintPacketKnobs = {
  /** The sprint's start and stop by the version's own action names (off: mineflayer's 3 and 4, a riding jump on 1.21.11). */
  on: true,
  /** With `on`: no sprint with food 6 or less, as the game's client (none begins, one on stops, the key kept). */
  food: true
};

/** mineflayer's question before its sprint write: whether entity_action takes the action by name. */
export const STRING_MAPPER_FEATURE = "entityActionUsesStringMapper";

/** The client sprints with food above this (the game's rule: more than 6). */
export const SPRINT_FOOD = 6;

type MapperType = [string, { type?: unknown; mappings?: Record<string, unknown> }];
type ProtocolLike = { play?: { toServer?: { types?: Record<string, unknown> } } };

/**
 * Whether this version's entity_action names its actions (a mapper over the version's ids) and has the sprint's two names: then
 * mineflayer's write by name puts this version's ids on the wire. Read from minecraft-data's protocol (bot.registry.protocol).
 */
export function sprintByName(protocol: unknown): boolean {
  const packet = (protocol as ProtocolLike | undefined)?.play?.toServer?.types?.packet_entity_action;
  if (!Array.isArray(packet) || packet[0] !== "container" || !Array.isArray(packet[1])) return false;
  const field = (packet[1] as Array<{ name?: string; type?: unknown }>).find((f) => f?.name === "actionId");
  const type = field?.type as MapperType | undefined;
  if (!Array.isArray(type) || type[0] !== "mapper") return false;
  const names = Object.values(type[1]?.mappings ?? {});
  return names.includes("start_sprinting") && names.includes("stop_sprinting");
}

/** Whether the client may sprint at this food (pure): over 6, or in creative; any food with the rule off. */
export function sprintFoodAllows(food: number, creative: boolean, on = sprintPacketKnobs.on && sprintPacketKnobs.food): boolean {
  return !on || creative || food > SPRINT_FOOD;
}

interface Tracker {
  /** The sprint key as it came down to this layer (useSlow's hold is above). */
  want: boolean;
  rawGet: (c: string) => boolean;
}
const trackers = new WeakMap<Bot, Tracker>();

/**
 * The physics' sprint, the one the server is told of (below the food rule and useSlow's hold), with the knob on; with it off
 * the key as the caller reads it (the line).
 */
export function sprintOn(bot: Bot): boolean {
  const t = trackers.get(bot);
  try {
    if (!t || !sprintPacketKnobs.on) return Boolean(bot.getControlState("sprint"));
    return Boolean(t.rawGet("sprint"));
  } catch {
    return false;
  }
}

/**
 * Installs the sprint's write by name and the food rule on `bot` (once per bot): wraps bot.setControlState for "sprint", and each
 * physics tick begins a held sprint once the bar allows it and stops one it no longer allows. Before useSlow (installUseSlow).
 */
export function installSprintPacket(bot: Bot): void {
  if (trackers.has(bot) || typeof bot.setControlState !== "function" || typeof bot.getControlState !== "function") return;
  const b = bot as unknown as { supportFeature?: (feature: string) => boolean; registry?: { protocol?: unknown }; game?: { gameMode?: string } };
  const byName = sprintByName(b.registry?.protocol);
  const rawSet = bot.setControlState.bind(bot) as (c: string, s: boolean) => void;
  const rawGet = bot.getControlState.bind(bot) as (c: string) => boolean;
  const raw = (): boolean => {
    try {
      return Boolean(rawGet("sprint"));
    } catch {
      return false;
    }
  };
  const t: Tracker = { want: raw(), rawGet };
  trackers.set(bot, t);
  /** mineflayer's own sprint write (only when its state changes), by name where the version names its actions. */
  const write = (s: boolean): void => {
    const feature = b.supportFeature;
    if (!sprintPacketKnobs.on || !byName || typeof feature !== "function") {
      rawSet("sprint", s);
      return;
    }
    b.supportFeature = (name: string): boolean => name === STRING_MAPPER_FEATURE || feature.call(bot, name);
    try {
      rawSet("sprint", s);
    } finally {
      b.supportFeature = feature;
    }
  };
  const allows = (): boolean => sprintFoodAllows(typeof bot.food === "number" ? bot.food : 20, b.game?.gameMode === "creative");
  (bot as unknown as { setControlState: (c: string, s: boolean) => void }).setControlState = (c: string, s: boolean): void => {
    if (c !== "sprint") {
      rawSet(c, s);
      return;
    }
    t.want = s;
    write(s && allows());
  };
  // The bar changes under a held key: a sprint begins once it is over 6, one on stops at 6 (the client's tick does both).
  bot.on("physicsTick", () => {
    const should = t.want && allows();
    if (raw() !== should) write(should);
  });
}
