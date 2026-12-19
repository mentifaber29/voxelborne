/**
 * Helpers every program has, documented in the system prompt (a saved or a pack helper of the same
 * name comes first). They are programs as the model would write them, kept here because every task
 * needs them after a death (phase 5e).
 */
export interface BuiltinHelper {
  name: string;
  description: string;
  code: string;
}

export const BUILTIN_HELPERS: readonly BuiltinHelper[] = [
  {
    name: "pickUpAround",
    description:
      "helpers.pickUpAround(spot, radius = 8): walks to the spot (when more than 16 blocks off) and then over every dropped item within radius of it, nearest first; returns { walkedTo, stillLying: [{name, count}], inventory }. For the things a death left.",
    code: `async (spot, radius = 8) => {
  const near = (e) => Math.hypot(e.position.x - spot.x, e.position.z - spot.z) <= radius && Math.abs(e.position.y - spot.y) <= radius;
  const here = mc.observe().position;
  if (Math.hypot(here.x - spot.x, here.y - spot.y, here.z - spot.z) > 16) {
    await mc.goTo({ x: spot.x, y: spot.y, z: spot.z }, { range: 2, timeoutMs: 120000 });
  }
  const tried = new Set();
  let walkedTo = 0;
  for (let i = 0; i < 30; i++) {
    const items = mc.nearbyEntities({ name: "item", maxDistance: 64 }).filter((e) => near(e) && !tried.has(e.id));
    if (items.length === 0) break;
    const item = items[0];
    tried.add(item.id);
    try {
      await mc.goTo(item.position, { range: 0, timeoutMs: 20000 });
      walkedTo += 1;
    } catch (error) {
      if (!["unreachable", "stuck", "not_found"].includes(error.code)) throw error;
    }
    await mc.wait(250);
  }
  const stillLying = mc.nearbyEntities({ name: "item", maxDistance: 64 }).filter(near).map((e) => e.item);
  return { walkedTo, stillLying, inventory: mc.inventory() };
}`
  },
  {
    name: "searchFortress",
    description:
      'helpers.searchFortress(direction, maxBlocks): mc.findFortress (5p) under its old name: in the Nether, from vantage to vantage in sight at a fortress\'s height, in legs that turn right, until nether bricks are in sight; returns mc.findFortress\'s result with found as the block\'s name (or null) and travelled as the blocks walked. A search under way goes on (direction only sets a new one\'s first leg).',
    code: `async (direction, maxBlocks) => {
  // 5p: the legs of 48 along x or z with goTo({x, z}) went down to the bedrock floor and through the
  // netherrack (r1's vanilla runs: 70 to 96 % of their Nether time in their own tunnels); the body's
  // search keeps to the open caverns. A search under way goes on where it stopped.
  const r = await mc.findFortress({ direction, maxBlocks });
  return { ...r, found: r.found ? r.block : null, travelled: r.walked };
}`
  }
];

/** The helpers for a program: the given ones first, then the built-in ones not taken by name. */
export function withBuiltins(helpers: ReadonlyArray<{ name: string; code: string }>): Array<{ name: string; code: string }> {
  const taken = new Set(helpers.map((h) => h.name));
  return [...helpers, ...BUILTIN_HELPERS.filter((h) => !taken.has(h.name)).map((h) => ({ name: h.name, code: h.code }))];
}
