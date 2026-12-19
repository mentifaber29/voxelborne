// 10l (docs/phases/10l.md): the pearl always picked up (the body's own throw when the model's answer fails, the cap never
// for a pearl), the hunt's stare reach and walk at low food, no enderman made angry on a narrow place.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Vec3 } from "vec3";
import { FakeLlmClient, callTool } from "../brain/llm/fakeClient";
import { ModelRoomAdvisor, ROOM_CALLS_PER_TASK, roomAdvisorKnobs, roomText } from "../brain/roomAdvisor";
import { narrowFootingAt } from "./endermanFight";
import { ENDERMAN_RANGE, judgeEndermen, judgeEndermenWhy, type EndermanWatchState } from "./endermen";
import { STARE_REACH, WALK_MEALS, sprintAllowed } from "./pearlHunt";
import { MUST_PICK, PLAIN_KEPT, kitLines, leastNeeded, mustPick, roomKitKnobs, type RoomRequest } from "./roomChoice";
import { nearKnobs, nearKnobsOf } from "./nearEnderman";
// near1 (nearEnderman.ts): this file pins the rules before near1 (6k's group, the look at a near one, tidy.ts's hurt at full
// health, no step off); near1.test.ts measures the round against them.
Object.assign(nearKnobs, nearKnobsOf("off"));

// room1 (roomChoice.ts roomKitKnobs): this file pins 10l's rules on the kit's 32 and its own inventories, so room1's 192 and its
// junk first are at their line here; room1.test.ts measures them.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;

const stack = (slot: number, name: string, count: number, uses?: string) => ({ slot, name, count, ...(uses ? { uses } : {}) });

test("MUST_PICK: the pearl, the rod and the eye; nothing else", () => {
  assert.deepEqual([...MUST_PICK].sort(), ["blaze_rod", "ender_eye", "ender_pearl"]);
  assert.ok(mustPick("ender_pearl") && mustPick("minecraft:blaze_rod"));
  assert.ok(!mustPick("cobblestone") && !mustPick("ender_chest"));
});

test("leastNeeded: spoil first (the smallest stack), never the kit", () => {
  // z10a-s5's inventory at 203.0 min, slot by slot (36 of 36), as the state line had it.
  const z10a = [
    stack(9, "coal", 16), stack(10, "black_wool", 1), stack(11, "flint", 4), stack(12, "spruce_planks", 3), stack(13, "gravel", 2), stack(14, "stick", 3), stack(15, "basalt", 16),
    stack(16, "cooked_chicken", 1), stack(17, "spruce_log", 2), stack(18, "blaze_rod", 8), stack(19, "spruce_boat", 1), stack(20, "spruce_boat", 1), stack(21, "arrow", 12), stack(22, "bow", 1),
    stack(23, "stone_pickaxe", 1, "100/131"), stack(24, "flint_and_steel", 1, "60/64"), stack(25, "rabbit_hide", 2), stack(26, "feather", 3), stack(27, "shield", 1), stack(28, "shield", 1),
    stack(29, "cooked_beef", 4), stack(30, "spruce_door", 3), stack(31, "cooked_porkchop", 1), stack(32, "water_bucket", 1), stack(33, "cobbled_deepslate", 3), stack(34, "soul_soil", 2), stack(35, "bone", 12),
    stack(36, "cooked_rabbit", 6), stack(37, "warped_fungus", 1), stack(38, "soul_sand", 2), stack(39, "cobblestone", 42), stack(40, "crafting_table", 1), stack(41, "netherrack", 55),
    stack(42, "stone_pickaxe", 1, "36/131"), stack(43, "diamond_sword", 1, "1300/1561"), stack(44, "stone_pickaxe", 1, "20/131")
  ];
  const pick = leastNeeded(z10a);
  assert.ok(pick);
  assert.equal(pick.name, "warped_fungus", "the smallest stack of spoil");
  assert.equal(pick.count, 1);
  // No spoil: plain blocks beyond the kit's 32, the least wanted kind first.
  const plain = leastNeeded([stack(9, "cobblestone", 42), stack(10, "netherrack", 55), stack(11, "cooked_beef", 8), stack(12, "shield", 1)]);
  assert.equal(plain?.name, "netherrack");
  assert.match(plain?.why ?? "", /beyond the kit's 32/);
  // Only 40 plain blocks in two stacks: the one whose loss leaves 32.
  assert.equal(leastNeeded([stack(9, "cobblestone", 33), stack(10, "netherrack", 7)])?.name, "netherrack");
  // A third pickaxe (the most worn of the weakest), then a second sword.
  const tools = leastNeeded([stack(9, "iron_pickaxe", 1, "200/250"), stack(10, "stone_pickaxe", 1, "100/131"), stack(11, "stone_pickaxe", 1, "10/131"), stack(12, "cobblestone", 20)]);
  assert.equal(tools?.slot, 11);
  assert.equal(leastNeeded([stack(9, "iron_sword", 1), stack(10, "stone_sword", 1), stack(12, "cooked_beef", 3)])?.name, "stone_sword");
  // Plain blocks under the kit's 32 before nothing.
  assert.equal(leastNeeded([stack(9, "cobblestone", 20), stack(10, "cooked_beef", 3)])?.name, "cobblestone");
  // All kit: nothing.
  assert.equal(leastNeeded([stack(9, "cooked_beef", 3), stack(10, "shield", 1), stack(11, "oak_log", 8), stack(12, "blaze_rod", 7), stack(13, "ender_pearl", 3), stack(14, "water_bucket", 1), stack(15, "oak_boat", 1)]), null);
  assert.equal(PLAIN_KEPT, 32);
});

const request: RoomRequest = {
  asking: "a ender_pearl lying with no slot for it",
  wanted: ["ender_pearl"],
  free: 0,
  slotsWanted: 1,
  slots: [{ name: "cobblestone", count: 64 }],
  worn: { head: null, chest: "iron_chestplate", legs: "iron_leggings", feet: "iron_boots", offhand: "shield" },
  kit: kitLines(),
  dimension: "the_nether"
};
const context = { goal: "Kill the ender dragon", plan: "", step: "2. Collect 14 ender pearls in the warped forest", packs: [] };

test("the task's cap on room requests holds for a gathering, not for a pearl (must); the request says it must be freed", async (t) => {
  // 20f2 (roomAdvisor.ts roomAdvisorKnobs.uncapped): the cap is gone; this is the line's rule (ROOM_UNCAPPED=off).
  roomAdvisorKnobs.uncapped = false;
  t.after(() => {
    roomAdvisorKnobs.uncapped = true;
  });
  const llm = new FakeLlmClient([callTool("throw_out", { items: [{ item: "cobblestone", count: 64 }], reason: "a slot for the pearl" })]);
  const advisor = new ModelRoomAdvisor({ llm, signal: new AbortController().signal, context: () => context, count: () => undefined, trace: () => undefined });
  (advisor as unknown as { calls: number }).calls = ROOM_CALLS_PER_TASK;
  const gathering = await advisor.advise({ ...request, wanted: ["warped_roots"], asking: "a warped_roots lying with no slot for it" }, new AbortController().signal);
  assert.match(gathering.error ?? "", /used up/);
  const pearl = await advisor.advise({ ...request, must: true }, new AbortController().signal);
  assert.deepEqual(pearl.answer?.items, [{ item: "cobblestone", count: 64 }]);
  assert.equal(advisor.used(), ROOM_CALLS_PER_TASK + 1);
  assert.match(roomText({ ...request, must: true }, context, () => undefined), /ender_pearl must be picked up whatever it costs.*free at least one slot/);
  assert.doesNotMatch(roomText(request, context, () => undefined), /must be picked up/);
});

/** A calm moment between programs in the Nether, armed, a calm enderman 12 off in sight. */
function calm(over: Partial<EndermanWatchState> = {}): EndermanWatchState {
  return {
    mode: "on",
    dimension: "the_nether",
    busy: false,
    calls: [],
    ownHunt: false,
    free: true,
    fighting: false,
    caged: false,
    wet: false,
    riding: false,
    raining: false,
    unarmed: null,
    now: 100_000,
    quietUntil: 0,
    cutQuietUntil: 0,
    endermen: [{ id: 7, distance: 12, dy: 0, calm: true, crowd: 0 }],
    unsafe: () => null,
    lavaNear: () => false,
    ...over
  };
}

test("the hunt's stare reach: 64 in a forest found (the game's follow range), the watcher's 48 otherwise", () => {
  const far = [{ id: 9, distance: 60, dy: 2, calm: true, crowd: 0 }];
  assert.equal(STARE_REACH, 64);
  assert.equal(judgeEndermen(calm({ endermen: far })), null, "the watcher: beyond its 48");
  assert.equal(judgeEndermen(calm({ endermen: far, range: STARE_REACH }))?.target, 9, "the hunt: looked at at 60");
  assert.equal(judgeEndermen(calm({ endermen: [{ id: 9, distance: 65, dy: 0, calm: true, crowd: 0 }], range: STARE_REACH })), null);
  assert.ok(ENDERMAN_RANGE < STARE_REACH);
});

test("no enderman made angry on a narrow place: the judge holds with the reason, asked after the lava", () => {
  let asked = 0;
  const why = judgeEndermenWhy(calm({ narrow: () => { asked++; return "lava beside the feet at (192, 33, 592)"; } }));
  assert.equal(why, "a narrow place: lava beside the feet at (192, 33, 592)");
  assert.equal(asked, 1);
  assert.equal(judgeEndermenWhy(calm({ lavaNear: () => true, narrow: () => { asked++; return "x"; } })), "lava near");
  assert.equal(asked, 1, "not asked when the lava already holds it");
  assert.equal(typeof judgeEndermenWhy(calm({ narrow: () => null })), "object");
});

test("the hunt walks (no sprint) with fewer than 8 meals, sprints with more", () => {
  assert.equal(WALK_MEALS, 8);
  assert.equal(sprintAllowed(3), false);
  assert.equal(sprintAllowed(7), false);
  assert.equal(sprintAllowed(8), true);
  assert.equal(sprintAllowed(16), true);
});

// ---- the narrow footing ------------------------------------------------------------------------------------------

type Cell = { name: string; boundingBox: string };
const BLOCK: Cell = { name: "netherrack", boundingBox: "block" };
const AIR: Cell = { name: "air", boundingBox: "empty" };
const LAVA: Cell = { name: "lava", boundingBox: "empty" };
function world(solid: (x: number, y: number, z: number) => Cell): (p: Vec3) => Cell {
  return (p) => solid(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z));
}

test("narrow footing: z10a-s5's bridge one wide over the lava sea, its shore's edge; not the middle of a floor, nor a tunnel", () => {
  // The bridge along x at z 592 (blocks at y 32), the lava sea's top at y 31, the shore from x 207 on.
  const sea = world((x, y, z) => {
    if (x >= 207 && y <= 32) return BLOCK;
    if (y === 32 && z === 592 && x >= 182) return BLOCK;
    if (y <= 31) return LAVA;
    return AIR;
  });
  assert.match(narrowFootingAt(sea, { x: 192.5, y: 33, z: 592.5 }, 20) ?? "", /lava beside the feet|a drop of 20 or more/, "on the bridge");
  assert.match(narrowFootingAt(sea, { x: 192.2, y: 33, z: 593.27 }, 20) ?? "", /lava|drop|edge/, "at the bridge's side, as z10a-s5 stood before the blow");
  assert.match(narrowFootingAt(sea, { x: 207.5, y: 33, z: 600.5 }, 20) ?? "", /lava|drop/, "on the shore's edge");
  assert.equal(narrowFootingAt(sea, { x: 215.5, y: 33, z: 600.5 }, 20), null, "8 in from the shore");
  // A flat floor: nothing.
  const floor = world((_x, y) => (y <= 63 ? BLOCK : AIR));
  assert.equal(narrowFootingAt(floor, { x: 0.5, y: 64, z: 0.5 }, 20), null);
  // A tunnel one wide over a drop: walls both sides (deepestDropBeside's barrier), no lava: not narrow.
  const tunnel = world((x, y, z) => (y === 63 && x === 0 ? BLOCK : y >= 64 && y <= 65 && x !== 0 ? BLOCK : y < 63 ? AIR : AIR));
  assert.equal(narrowFootingAt(tunnel, { x: 0.5, y: 64, z: 5.5 }, 20), null);
  // A ledge with a drop of 6 beside: narrow at health 8 (a fall of 6 hurts 3, the margin 6 is not kept), not at 20.
  const ledge = world((x, y) => (x <= 0 ? (y <= 63 ? BLOCK : AIR) : y <= 57 ? BLOCK : AIR));
  assert.equal(narrowFootingAt(ledge, { x: 0.5, y: 64, z: 0.5 }, 20), null);
  assert.match(narrowFootingAt(ledge, { x: 0.5, y: 64, z: 0.5 }, 8) ?? "", /a drop of 6/);
});

// ---- known only in sight (the vanilla profile) ----------------------------------------------------------------

test("an enderman behind the rock is not known in the vanilla profile, one in sight or heard at its place is; the open profile knows all", async () => {
  const { EventEmitter } = await import("node:events");
  const { siteBot, siteWorld } = await import("./testing/siteWorld");
  const { endermanKnown } = await import("./endermanFight");
  const { listenForSounds } = await import("./hearing");
  const { OPEN, VANILLA, setPerception } = await import("./perception");
  // A stone floor at y 63 from x 0 to 30, a wall at x 10 (y 64 to 68, z -4 to 4).
  const rows: Array<[number, number, Array<[number, number, number]>]> = [];
  for (let z = -4; z <= 4; z++) rows.push([63, z, [[0, 31, 1]]]);
  for (let y = 64; y <= 68; y++) for (let z = -4; z <= 4; z++) rows.push([y, z, [[0, 10, 0], [10, 1, 1], [11, 20, 0]]]);
  const fixture = { name: "wall", dim: "overworld", kept: { x0: 0, x1: 30, y0: 63, y1: 68, z0: -4, z1: 4 }, from: "test", palette: ["minecraft:air", "minecraft:stone"], rows };
  const world = siteWorld(fixture, (_x, y) => (y < 63 ? "minecraft:stone" : "minecraft:air"));
  const bot = siteBot(world, new Vec3(3.5, 64, 0.5));
  const client = new EventEmitter();
  (bot as unknown as { _client: unknown })._client = client;
  const seen = { id: 21, name: "enderman", position: new Vec3(8.5, 64, 0.5), height: 2.9, width: 0.6 } as unknown as import("prismarine-entity").Entity;
  const behind = { id: 22, name: "enderman", position: new Vec3(16.5, 64, 0.5), height: 2.9, width: 0.6 } as unknown as import("prismarine-entity").Entity;
  (bot as unknown as { entities: Record<number, unknown> }).entities = { 21: seen, 22: behind };
  setPerception(bot, VANILLA);
  assert.equal(endermanKnown(bot, seen), true, "in sight");
  assert.equal(endermanKnown(bot, behind), false, "behind the wall");
  // Heard at its place (the client plays its sound there): known for a moment.
  listenForSounds(bot);
  client.emit("entity_sound_effect", { entityId: 22, sound: { data: { soundName: "minecraft:entity.enderman.ambient" } } });
  assert.equal(endermanKnown(bot, behind), true, "its sound just now");
  assert.equal(endermanKnown(bot, behind, Date.now() + 2000), false, "the sound 2 s old");
  setPerception(bot, OPEN);
  assert.equal(endermanKnown(bot, behind), true, "the open profile");
});

// ---- 14e (review): the set-aside of a forest whose walk got nowhere, from inside a bastion's zone only ----------------

test("14e (review): a walk or a search begun inside a bastion's zone sets aside and ignores (z13o-s4's way out), one outside does not (the roam's forest by the seed's bastion); the knob off: everywhere", async () => {
  const { forgetBastions, noteBrute } = await import("./bastion");
  const { asideActs, huntAsideKnobs } = await import("./pearlHunt");
  const bot = { game: { dimension: "the_nether" }, entity: { position: { x: 4193, y: 65, z: -4161 } } } as unknown as import("mineflayer").Bot;
  forgetBastions(bot);
  // A brute seen at (4160, -4182): a zone of 48 round it, the roam's start (4193, -4161) inside, fix rep 3's (4211, -4141) outside.
  assert.equal(noteBrute(bot, { id: 7, x: 4160, y: 60, z: -4182, at: 1 }), true);
  assert.equal(asideActs(bot, { x: 4193, y: 65, z: -4161 }), true, "inside the zone");
  assert.equal(asideActs(bot, { x: 4211, y: 65, z: -4141 }), false, "outside it");
  huntAsideKnobs.inZoneOnly = false;
  try {
    assert.equal(asideActs(bot, { x: 4211, y: 65, z: -4141 }), true, "14e as reviewed");
  } finally {
    huntAsideKnobs.inZoneOnly = true;
  }
  forgetBastions(bot);
});
