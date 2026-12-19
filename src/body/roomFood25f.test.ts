// Round 25f (docs/phases/25f.md, roomFood.ts): food is never thrown out for room, whatever the model names. The cases are
// z25f's (snap-dfcd9f95, testing/z25fRoom.ts): the answer asked ahead at 348.95 that threw 55 sweet berries (22 meals) at
// 349.5, and the one at 389.06 that threw 4 cooked rabbit at 391.4 ("surplus beyond the 64-meal reserve"). The real model on
// the same requests: roomFood25f.series.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bot } from "mineflayer";
import { Mutex, type ActionContext } from "./context";
import { junkSurplus } from "./junk";
import { forgetRoom, makeRoom, roomLine, roomRequests } from "./makeRoom";
import { kitLines, leastNeeded, roomKitKnobs, setRoomAdvisor, throwOrder, type RoomAdvisor, type RoomAnswer, type RoomRequest } from "./roomChoice";
import { FOOD_KEPT_WHY, foodKeeps, keptFood, roomFoodKnobs } from "./roomFood";
import { fakeRoomBot, type Piece } from "./testing/z22aRoom";
import { A349, A389, Z25F_WORN, Z349, Z389 } from "./testing/z25fRoom";

// room1 (roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs): this file pins 25f's food rules on its own inventories (real ones among them, with
// bones, spider eyes and leaf litter in them), so room1's 192, its junk first are at their line here; room1.test.ts measures them on
// the same inventories.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;

function ctxOf(bot: Bot, events: string[] = []): ActionContext {
  return { bot, signal: new AbortController().signal, hand: new Mutex(), activity: { fighting: false }, report: (e) => events.push(e.type === "reflex" ? `${e.name}: ${e.detail}` : e.type) };
}

/** A model that gives `answer` every time it is asked. */
function model(answer: RoomAnswer): { advisor: RoomAdvisor; seen: RoomRequest[] } {
  const seen: RoomRequest[] = [];
  return { seen, advisor: { advise: async (request) => (seen.push(request), { answer, ms: 5, inputTokens: 2000, outputTokens: 60 }) } };
}

/** Runs `f` with the knobs at `keep` (the throw's check and the kit line), then puts them back on. */
async function withKeep<T>(keep: boolean, f: () => Promise<T> | T): Promise<T> {
  roomFoodKnobs.keep = keep;
  roomFoodKnobs.words = keep;
  try {
    return await f();
  } finally {
    roomFoodKnobs.keep = true;
    roomFoodKnobs.words = true;
  }
}

test("25f food: on by default; the body's meals and the raw meat and fish it cooks are food the room keeps, the risky foods are not", () => {
  assert.equal(roomFoodKnobs.keep, true);
  assert.equal(roomFoodKnobs.words, true);
  for (const name of ["cooked_beef", "cooked_rabbit", "sweet_berries", "glow_berries", "bread", "baked_potato", "carrot", "golden_carrot", "apple", "melon_slice", "mushroom_stew", "rabbit_stew", "beetroot_soup", "dried_kelp", "cookie", "pumpkin_pie", "golden_apple"]) {
    assert.equal(keptFood(name), true, name);
  }
  for (const name of ["beef", "porkchop", "mutton", "chicken", "rabbit", "cod", "salmon", "potato", "minecraft:beef"]) assert.equal(keptFood(name), true, `raw: ${name}`);
  // As the body treats them today (food.ts RISKY_FOODS, no meal in core/meals.ts): the model may name them; spoil for the body's own throw.
  for (const name of ["rotten_flesh", "spider_eye", "poisonous_potato", "pufferfish", "suspicious_stew", "chorus_fruit", "tropical_fish", "honey_bottle", "leather", "bone", "wheat"]) {
    assert.equal(keptFood(name), false, name);
  }
  const stacks = [{ name: "sweet_berries" }, { name: "leather" }, { name: "beef" }, { name: "rotten_flesh" }];
  assert.deepEqual([...foodKeeps(stacks)].sort(), ["beef", "sweet_berries"]);
  assert.deepEqual([...foodKeeps(stacks, undefined, false)], [], "ROOM_FOOD=off: the line");
  // With the registry's foods (food.ts isFood): what the body eats by choice too (honey, tropical fish), never a risky one, no bucket.
  const registry = new Set(["honey_bottle", "tropical_fish", "rotten_flesh", "spider_eye", "pufferfish", "cod_bucket", "cooked_beef"]);
  const edible = (n: string): boolean => registry.has(n);
  assert.deepEqual(["honey_bottle", "tropical_fish", "rotten_flesh", "spider_eye", "pufferfish", "cod_bucket"].filter((n) => keptFood(n, edible)), ["honey_bottle", "tropical_fish"]);
  assert.equal(keptFood("honey_bottle"), false, "without the registry: the meals and the raw meat only");
});

test("25f food: z25f's answer at 348.95 on its inventory: the line throws the 55 berries; the fix keeps them, says why, and throws the rest as named", async () => {
  for (const arm of ["line", "fix"] as const) {
    await withKeep(arm === "fix", async () => {
      const { bot, tossed } = fakeRoomBot(Z349, Z25F_WORN, "overworld");
      forgetRoom(bot);
      const m = model(A349);
      setRoomAdvisor(bot, m.advisor);
      const events: string[] = [];
      const made = await makeRoom(ctxOf(bot, events), { asking: "a gathering", want: 6 });
      setRoomAdvisor(bot, null);
      // The wooden sword is the sword's reserve (dia1, roomReserves.ts) in both arms: z25f kept it too.
      if (arm === "line") {
        assert.deepEqual(tossed, ["sweet_berries 55", "leather 4"], made.skipped ?? "");
        assert.equal(made.freeAfter, 6);
      } else {
        assert.deepEqual(tossed, ["leather 4"], made.skipped ?? "");
        assert.equal(made.freeAfter, 5);
        assert.equal(made.final, true);
        const line = events.find((e) => e.startsWith("room: a gathering: threw out 4 leather")) ?? "";
        assert.match(line, new RegExp(`kept by the body: .*sweet_berries \\(${FOOD_KEPT_WHY}\\)`), events.join("\n"));
      }
    });
  }
});

test("25f food: z25f's answer at 389.06: the line throws the 4 cooked rabbit with the leaf litter and the sugar cane; the fix keeps the rabbit", async () => {
  for (const arm of ["line", "fix"] as const) {
    await withKeep(arm === "fix", async () => {
      const { bot, tossed } = fakeRoomBot(Z389, Z25F_WORN, "overworld");
      forgetRoom(bot);
      setRoomAdvisor(bot, model(A389).advisor);
      const made = await makeRoom(ctxOf(bot), { asking: "mc.stripMine (6 iron)", wanted: ["raw_iron"], want: 6 });
      setRoomAdvisor(bot, null);
      assert.deepEqual(tossed, arm === "line" ? ["leaf_litter 2", "sugar_cane 1", "cooked_rabbit 4"] : ["leaf_litter 2", "sugar_cane 1"]);
      assert.equal(made.freeAfter, arm === "line" ? 5 : 4);
    });
  }
});

test("25f food: throwOrder with the food kept: the food named is refused with its words, partial counts too, the rest thrown", () => {
  const stacks = Z349.map(([slot, name, count]) => ({ slot, name, count }));
  const keep = foodKeeps(stacks);
  const why = Object.fromEntries([...keep].map((n) => [n, FOOD_KEPT_WHY]));
  const order = throwOrder({ items: [{ item: "sweet_berries", count: 20 }, { item: "cooked_chicken", count: 6 }, { item: "bone", count: 17 }], reason: "surplus" }, stacks, keep, why);
  assert.deepEqual(order.tosses.map((t) => `${t.item} ${t.count}`), ["bone 17"]);
  assert.deepEqual(order.kept, [`sweet_berries (${FOOD_KEPT_WHY})`, `cooked_chicken (${FOOD_KEPT_WHY})`]);
});

test("25f food: an answer of food only throws nothing, says so, and stops a full gathering (final, as 'kept everything'); the same things not asked again", async () => {
  const { bot, tossed } = fakeRoomBot(Z389, Z25F_WORN, "overworld");
  forgetRoom(bot);
  const m = model({ items: [{ item: "cooked_rabbit", count: 4 }, { item: "cooked_mutton", count: 6 }], reason: "surplus beyond the 64-meal reserve" });
  setRoomAdvisor(bot, m.advisor);
  const events: string[] = [];
  const made = await makeRoom(ctxOf(bot, events), { asking: "mc.gatherFood (to 64 meals)", wanted: ["beef"], want: 6 });
  assert.deepEqual(tossed, []);
  assert.equal(made.final, true, "gatherFood stops with no slot for its food (8j) rather than hunting on and leaving the drops");
  assert.match(made.skipped ?? "", /^the model named only food, never thrown out \(cooked_rabbit, cooked_mutton\): nothing thrown out$/);
  assert.ok(events.some((e) => e.startsWith("room: mc.gatherFood (to 64 meals): 2 free slots; the model named only food, never thrown out (cooked_rabbit, cooked_mutton)")), events.join("\n"));
  const again = await makeRoom(ctxOf(bot), { asking: "mc.gatherFood (to 64 meals)", wanted: ["beef"], want: 6 });
  setRoomAdvisor(bot, null);
  assert.equal(roomRequests(bot).calls, 1, "not asked again with the same things carried");
  assert.match(roomLine(bot, 2) ?? "", /the model kept everything for mc\.gatherFood \(to 64 meals\) \(only food named, never thrown out \(cooked_rabbit, cooked_mutton\)\)/);
  assert.equal(again.final, true);
  assert.match(again.skipped ?? "", /nothing to spare \(the model: only food named, never thrown out \(cooked_rabbit, cooked_mutton\)\)/);
});

/** 36 stacks: food and the base kit's things only, no spoil, no plain block, no tool beyond its reserve. */
const FOOD_FULL: Piece[] = [
  [9, "cooked_beef", 64], [10, "cooked_beef", 64], [11, "cooked_porkchop", 64], [12, "cooked_porkchop", 40], [13, "cooked_chicken", 33], [14, "cooked_mutton", 20],
  [15, "bread", 12], [16, "baked_potato", 30], [17, "carrot", 18], [18, "apple", 5], [19, "sweet_berries", 55], [20, "beef", 9], [21, "porkchop", 4], [22, "mutton", 7],
  [23, "chicken", 3], [24, "rabbit", 2], [25, "potato", 11], [26, "cod", 5], [27, "salmon", 4], [28, "cooked_cod", 6], [29, "cooked_salmon", 6], [30, "golden_carrot", 3],
  [31, "melon_slice", 22], [32, "dried_kelp", 16], [33, "pumpkin_pie", 2], [34, "cookie", 8], [35, "glow_berries", 9], [36, "iron_pickaxe", 1, "250/250"],
  [37, "stone_pickaxe", 1, "131/131"], [38, "iron_sword", 1, "250/250"], [39, "water_bucket", 1], [40, "coal", 16], [41, "furnace", 1], [42, "crafting_table", 1],
  [43, "oak_log", 24], [44, "shield", 1, "336/336"]
];

test("25f food: a full inventory of food and kit only: the model's food refused, a pearl's room finds nothing the kit can spare and throws no food (25f2: the line of foodForPearl)", async () => {
  const { bot, tossed } = fakeRoomBot(FOOD_FULL, Z25F_WORN, "overworld");
  forgetRoom(bot);
  setRoomAdvisor(bot, model({ items: [{ item: "cooked_beef", count: 64 }, { item: "sweet_berries", count: 55 }], reason: "far beyond the 64 meals" }).advisor);
  const made = await makeRoom(ctxOf(bot), { asking: "mc.gatherFood (to 64 meals)", wanted: ["beef"], want: 4 });
  assert.deepEqual(tossed, []);
  assert.equal(made.final, true);
  // 10l's pearl (MUST_PICK): asked again past the quiet; the food named again; the body's own throw has nothing it can spare.
  // 25f2: a pearl beats one meal, a food stack of one (roomFood25f2.test.ts; none here); its knob off, 25f's own line.
  roomFoodKnobs.pearl = false;
  const pearl = await makeRoom(ctxOf(bot), { asking: "pick up an ender_pearl", wanted: ["ender_pearl"], must: true, want: 1 }).finally(() => {
    roomFoodKnobs.pearl = true;
  });
  setRoomAdvisor(bot, null);
  assert.deepEqual(tossed, [], "no food thrown for the pearl either");
  assert.equal(pearl.freeAfter, 0);
  assert.match(pearl.skipped ?? "", /the model named only food, never thrown out \(cooked_beef, sweet_berries\); nothing the kit can spare to throw$/);
  // The body's own throw (10l, 20f2) never names food: spoil first, plain blocks, a tool beyond its reserve, else nothing.
  const stacks = FOOD_FULL.map(([slot, name, count, uses]) => ({ slot, name, count, ...(uses ? { uses } : {}) }));
  assert.equal(leastNeeded(stacks), null);
  assert.equal(leastNeeded([...stacks.slice(1), { slot: 9, name: "rotten_flesh", count: 3 }])?.name, "rotten_flesh");
});

test("25f food: the junk reflex's surplus never names food: only plain blocks beyond the kept and the spoil kinds (poisonous potatoes among them)", () => {
  const counts: Record<string, number> = { cooked_beef: 64, sweet_berries: 55, beef: 20, bread: 12, rotten_flesh: 7, spider_eye: 3, poisonous_potato: 4, cobblestone: 200, gravel: 20 };
  const out = junkSurplus(counts);
  const names = out.map((o) => o.name);
  for (const food of ["cooked_beef", "sweet_berries", "beef", "bread"]) assert.ok(!names.includes(food), food);
  assert.ok(names.includes("cobblestone") && names.includes("poisonous_potato") && names.includes("gravel"), names.join(", "));
});

test("25f food: the request's kit line says food is never thrown out (the fix) instead of 'up to 64 meals' (the line)", async () => {
  assert.match(kitLines().join("\n"), /Food: all the meals carried, and raw meat and fish, kept \(food is never thrown out: the body refuses it\)/);
  assert.doesNotMatch(kitLines().join("\n"), /up to \d+ meals/);
  await withKeep(false, () => assert.match(kitLines().join("\n"), /Food: up to 64 meals for the whole run/));
});

test("25f food: an answer of a reserve and food only: dia1's reserves-only path (no throw, not final), the food named in its words", async () => {
  const { bot, tossed } = fakeRoomBot(Z349, Z25F_WORN, "overworld");
  forgetRoom(bot);
  setRoomAdvisor(bot, model({ items: [{ item: "wooden_sword", count: 1 }, { item: "sweet_berries", count: 55 }], reason: "the iron sword replaces it" }).advisor);
  const made = await makeRoom(ctxOf(bot), { asking: "a gathering", want: 6 });
  setRoomAdvisor(bot, null);
  assert.deepEqual(tossed, []);
  assert.equal(made.final, false);
  assert.match(made.skipped ?? "", /^the model named only reserves the body keeps \(wooden_sword 1 \(sword: 1 wanted, 1 carried\)\) and food, never thrown out \(sweet_berries\): nothing thrown out$/);
});
