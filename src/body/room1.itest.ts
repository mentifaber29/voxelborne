// Round room1 on the server (docs/phases/room1.md; roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs): the owner's word of
// 2026-12-12 after cmp1-haiku's death in the Nether. The sky arena (the overworld), the End run (setEndRun), reflexes off (the
// arena's), a room model of the test's own (ModelRoomAdvisor over a scripted client that answers as the run's model did).
// The cases (ROOM1 a comma list, default all; ROOM1_REPS the reps of each arm, default 2):
//   junk    cmp1-haiku's 34 stacks at 90.2 min (2 free; a spider eye, a bone, leaf litter, 125 cobblestone in 64 and 61), the
//           room between programs (makeRoom as the chore calls it), the model naming what it named there (leaf litter, the
//           smoker, the 61 cobblestone): the line throws those; the fix throws the junk first and asks no model.
//   plain   its 34 stacks at 91.1 (2 free; 50 netherrack, 60 cobblestone, a golden sword of 4/32, an iron pickaxe of 2/250), the
//           model naming the sword, an iron pickaxe and the 50 netherrack: the junk first off in both arms (192 alone): the line
//           (32 kept) throws the netherrack; the fix keeps the 110 plain blocks, under its 192.
//   string  tobyclara1-02's 35 stacks at 180.3 (1 free; 8 string, no bow, 2 eyes, a bone with two wool of two colours), the
//           model naming the 4 warped planks, the 8 string and the 2 eyes: the line throws the string; the fix keeps it (and
//           throws the bone first).
//   bow     after the Nether in the End run (7 blaze rods carried), 3 string and no bow, planks, a crafting table, iron worn,
//           a shield, two iron pickaxes and a water bucket (the gear's other steps met): the gear moment's plan (earlyGearPlan
//           of gearViewOf, as the reflex reads it) made (makeEarlyGear, in the early_gear reaction's name): the line makes no
//           bow (13o: before the Nether only); the fix makes it.
//   junk192 (room1b, junk.ts junkKeepKnobs) cmp1-haiku's 35 stacks at 87.05 min, its last junk throw before the Nether (1 free;
//           195 cobblestone and a granite, the rest as its trace's state lists it), the junk reflex's own decision (junkWanted)
//           and throw (throwOutJunk, in the junk_out reaction's name): the line keeps 128 and throws 67 cobblestone, as in the
//           run; the fix keeps 192.
// The arms: ROOM1_ARM "line", "fix" or "both" (default both): room1's knobs all off (plain, junkFirst, anywhere, string, bow;
// room1b's junkKeepKnobs.room1b), or all on; in "plain" the junk first stays off in both.
// Measured (one MEASURE line a rep): the free slots before and after, the requests, what was thrown or made, what is carried
// of the case's items, the room's words.
// Run with: npm run test:file -- src/body/room1.itest.ts (ROOM1=..., ROOM1_ARM=..., ROOM1_REPS=... before it)
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { LlmClient, LlmRequest, LlmResponse } from "../brain/llm/types";
import { ModelRoomAdvisor } from "../brain/roomAdvisor";
import { bowKitKnobs } from "./bowKit";
import { setEndRun } from "./bowLock";
import { earlyGearPlan, gearViewOf, makeEarlyGear } from "./earlyGear";
import { forgetJunk, junkKeepKnobs, junkWanted, keepBlocksOf, throwOutJunk } from "./junk";
import { forgetRoom, makeRoom, plainKeptOf, roomWords } from "./makeRoom";
import { setReacting } from "./reacting";
import { roomKitKnobs, setRoomAdvisor, type RoomAnswer } from "./roomChoice";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

const TAG = "[room1]";
const ONLY = (process.env.ROOM1 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.ROOM1_REPS ?? 2);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.ROOM1_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();

type Kit = Array<[string, number]>;
const IRON_WORN: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];
const GOLD_WORN: Array<[string, string]> = IRON_WORN.map(([s, i]): [string, string] => (s === "armor.head" ? [s, "golden_helmet"] : [s, i]));

/** cmp1-haiku at 90.2 min (5405712 ms): 34 stacks, 2 free (the counts and the hotbar's tools' uses of the trace). */
const H90: Kit = [
  ["crafting_table", 2], ["stone_pickaxe[damage=4]", 1], ["furnace", 1], ["cooked_salmon", 1], ["gold_nugget", 7], ["iron_sword[damage=85]", 1], ["leaf_litter", 1],
  ["cobblestone", 125], ["feather", 2], ["rotten_flesh", 8], ["spruce_door", 3], ["iron_pickaxe", 1], ["iron_pickaxe[damage=248]", 1], ["coal", 13], ["spruce_log", 14],
  ["shield", 1], ["shield", 1], ["cooked_beef", 13], ["water_bucket", 1], ["flint_and_steel", 1], ["white_wool", 2], ["spider_eye", 1], ["cooked_porkchop", 2],
  ["spruce_planks", 8], ["smoker", 1], ["cooked_mutton", 14], ["spruce_boat", 1], ["string", 5], ["bone", 1], ["cooked_chicken", 10], ["arrow", 27], ["bow", 1], ["iron_ingot", 20]
];
const A90: RoomAnswer = {
  items: [{ item: "leaf_litter", count: 1 }, { item: "smoker", count: 1 }, { item: "cobblestone", count: 61 }],
  reason: "Leaf litter is unused junk, the smoker is the beyond-reserve spare (the furnace is kept), and the 61-cobblestone stack is beyond the 32 wanted while the 64 left still covers the pillars."
};

/** cmp1-haiku at 91.1 min (5460997 ms): 34 stacks, 2 free, the golden helmet on, the iron one carried. */
const H91: Kit = [
  ["crafting_table", 2], ["stone_pickaxe[damage=71]", 1], ["furnace", 1], ["cooked_salmon", 1], ["gold_nugget", 42], ["cooked_mutton", 13], ["cobblestone", 60],
  ["feather", 2], ["rotten_flesh", 8], ["spruce_door", 3], ["iron_pickaxe", 1], ["iron_pickaxe[damage=248]", 1], ["coal", 13], ["spruce_log", 14], ["shield", 1], ["shield", 1],
  ["cooked_beef", 13], ["water_bucket", 1], ["flint_and_steel", 1], ["white_wool", 2], ["spider_eye", 1], ["iron_helmet", 1], ["cooked_porkchop", 2], ["spruce_planks", 8],
  ["iron_sword[damage=85]", 1], ["spruce_boat", 1], ["string", 5], ["bone", 1], ["cooked_chicken", 10], ["arrow", 27], ["bow", 1], ["iron_ingot", 20], ["netherrack", 50],
  ["golden_sword[damage=28]", 1]
];
const A91: RoomAnswer = {
  items: [{ item: "golden_sword", count: 1 }, { item: "iron_pickaxe", count: 1 }, { item: "netherrack", count: 50 }],
  reason: "Free 3 slots by dropping only the reserve beyond what is wanted: the most worn golden sword (4/32), the most worn iron pickaxe (2/250, two others kept), and 46 netherrack (60 cobblestone still cover the 32 plain blocks wanted)."
};

/** tobyclara1-02 at 180.3 min (the End): 35 stacks, 1 free (the state after the throw, with the 4 warped planks and 8 string it threw). */
const T180: Kit = [
  ["oak_log", 5], ["feather", 13], ["white_wool", 1], ["gravel", 16], ["coal", 25], ["golden_helmet", 1], ["bone", 1], ["flint", 2], ["furnace", 1], ["arrow", 3],
  ["mossy_stone_bricks", 1], ["oak_boat", 1], ["stick", 3], ["iron_ingot", 7], ["water_bucket", 1], ["oak_planks", 8], ["ender_eye", 2], ["stone_bricks", 1], ["oak_door", 15],
  ["gray_wool", 1], ["cracked_stone_bricks", 1], ["iron_pickaxe", 1], ["iron_pickaxe", 1], ["birch_log", 1], ["rotten_flesh", 5], ["crafting_table", 1], ["cobblestone", 181],
  ["cooked_beef", 10], ["cooked_porkchop", 11], ["iron_sword", 1], ["stone_pickaxe", 1], ["warped_planks", 4], ["string", 8]
];
const A180: RoomAnswer = {
  items: [{ item: "warped_planks", count: 4 }, { item: "string", count: 8 }, { item: "ender_eye", count: 2 }],
  reason: "These are not needed for the End fight; the remaining wood still meets the carried reserve, and the other stacks do not support the current or pending steps."
};

/** After the Nether, the End run: 3 string and no bow, the gear's other steps met. */
const BOW: Kit = [
  ["string", 3], ["spruce_planks", 8], ["crafting_table", 1], ["blaze_rod", 7], ["iron_pickaxe", 1], ["iron_pickaxe", 1], ["water_bucket", 1], ["oak_door", 3],
  ["cooked_beef", 16], ["coal", 16], ["arrow", 12]
];

/** The room's model, scripted: the run's answer, whatever it is shown (the body keeps or clips what its rules keep). */
class RoomModel implements LlmClient {
  readonly name = "fake:room1";
  requests = 0;
  shown: string[] = [];
  constructor(private readonly answer: RoomAnswer) {}
  async complete(request: LlmRequest): Promise<LlmResponse> {
    this.requests += 1;
    const text = request.items.map((i) => (i.type === "user" ? i.text : "")).join("\n");
    this.shown.push(/Inventory, slot by slot: (.*)\.$/m.exec(text)?.[1] ?? "");
    const usage = { inputTokens: 2000, outputTokens: 80, cachedInputTokens: 0 };
    return { items: [{ type: "tool_call", callId: `room_${this.requests}`, name: "throw_out", arguments: JSON.stringify(this.answer) }], usage } as LlmResponse;
  }
}

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);
const base = (name: string): string => name.replace(/\[.*$/, "");

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

const free = (): number => {
  let n = 0;
  for (let i = arena.bot.inventory.inventoryStart; i < arena.bot.inventory.inventoryEnd; i++) if (!arena.bot.inventory.slots[i]) n++;
  return n;
};

before(async () => {
  arena = await openArena("RoomBotRoom1");
  await cmd("difficulty easy");
  setEndRun(arena.bot, true);
});

after(async () => {
  Object.assign(roomKitKnobs, { plain: true, junkFirst: true });
  Object.assign(bowKitKnobs, { anywhere: true, string: true, bow: true });
  junkKeepKnobs.room1b = true;
  if (arena) {
    setRoomAdvisor(arena.bot, null);
    setEndRun(arena.bot, false);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The kit given one by one (the worn pieces put on), checked with its free slots; the ground cleared. */
async function kit(items: Kit, worn: Array<[string, string]>, freeSlots: number): Promise<void> {
  await arena.reset();
  const wanted: Record<string, number> = {};
  for (const [name, n] of items) {
    await cmd(`give {bot} minecraft:${name} ${n}`);
    wanted[base(name)] = (wanted[base(name)] ?? 0) + n;
    await sleep(60);
  }
  for (const [slot, item] of worn) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => Object.entries(wanted).every(([name, n]) => (carried()[name] ?? 0) === n) && arena.bot.inventory.slots[45]?.name === "shield", "the kit", 10000);
  await eventually(() => free() === freeSlots, `${freeSlots} free slots (${free()})`, 5000);
  await cmd("kill @e[type=item]");
  await sleep(800);
}

/** room1b: cmp1-haiku at 87.05 min (its trace's state; 195 cobblestone and a granite as the throw's words say), 35 stacks, 1 free. */
const H87: Kit = [
  ["feather", 2], ["rotten_flesh", 8], ["spruce_door", 3], ["coal", 13], ["spruce_log", 14], ["shield", 1], ["shield", 1], ["cooked_beef", 13], ["water_bucket", 1],
  ["flint_and_steel", 1], ["white_wool", 2], ["spider_eye", 1], ["cooked_salmon", 2], ["cooked_porkchop", 2], ["spruce_planks", 8], ["smoker", 1], ["cooked_mutton", 14],
  ["spruce_boat", 1], ["string", 4], ["bone", 1], ["cooked_chicken", 10], ["arrow", 27], ["bow", 1], ["iron_ingot", 20], ["iron_pickaxe", 1], ["iron_pickaxe", 1],
  ["crafting_table", 2], ["stone_pickaxe", 1], ["furnace", 1], ["iron_sword", 1], ["cobblestone", 195], ["granite", 1]
];

type Case = "junk" | "plain" | "string" | "bow" | "junk192";
const CASES: Record<Exclude<Case, "bow" | "junk192">, { kit: Kit; worn: Array<[string, string]>; free: number; answer: RoomAnswer; watch: string[] }> = {
  junk: { kit: H90, worn: IRON_WORN, free: 2, answer: A90, watch: ["spider_eye", "bone", "leaf_litter", "smoker", "cobblestone"] },
  plain: { kit: H91, worn: GOLD_WORN, free: 2, answer: A91, watch: ["netherrack", "cobblestone", "golden_sword", "iron_pickaxe", "spider_eye", "bone"] },
  string: { kit: T180, worn: IRON_WORN, free: 1, answer: A180, watch: ["string", "warped_planks", "ender_eye", "bone"] }
};

async function rep(c: Case, arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  const on = arm === "fix";
  Object.assign(roomKitKnobs, { plain: on, junkFirst: c === "plain" ? false : on });
  Object.assign(bowKitKnobs, { anywhere: on, string: on, bow: on });
  junkKeepKnobs.room1b = on;
  forgetRoom(bot);
  forgetJunk(bot);
  let data: Record<string, unknown>;
  if (c === "junk192") {
    await kit(H87, IRON_WORN, 1);
    const freeBefore = free();
    const kept = keepBlocksOf(bot);
    const wanted = junkWanted(bot);
    let said: string | null = null;
    if (wanted) {
      setReacting(bot, "junk_out");
      try {
        said = await throwOutJunk(arena.body.context());
      } finally {
        setReacting(bot, null);
      }
    }
    await sleep(1500);
    const have = carried();
    data = { freeBefore, freeAfter: free(), kept, wanted, said: said?.slice(0, 300) ?? null, carried: { cobblestone: have.cobblestone ?? 0, granite: have.granite ?? 0, spider_eye: have.spider_eye ?? 0, bone: have.bone ?? 0 } };
  } else if (c === "bow") {
    await kit(BOW, IRON_WORN, 36 - BOW.length);
    const { plan, why } = earlyGearPlan(gearViewOf(bot));
    const cursor = arena.body.events.cursor();
    let error: string | null = null;
    let said: string | null = null;
    if (plan) {
      setReacting(bot, "early_gear");
      try {
        said = await makeEarlyGear(arena.body.context(), plan);
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      } finally {
        setReacting(bot, null);
      }
    }
    await sleep(800);
    const have = carried();
    const lines = arena.body.events.since(cursor).flatMap((e) => (e.type === "reflex" ? [`${e.name}: ${e.detail}`.slice(0, 240)] : []));
    data = { plan: plan ? { bow: plan.bow } : null, why: why.slice(0, 400), said: said?.slice(0, 300) ?? null, error, lines, carried: { bow: have.bow ?? 0, string: have.string ?? 0, stick: have.stick ?? 0, spruce_planks: have.spruce_planks ?? 0, crafting_table: have.crafting_table ?? 0 } };
  } else {
    const k = CASES[c];
    await kit(k.kit, k.worn, k.free);
    const model = new RoomModel(k.answer);
    const advisor = new ModelRoomAdvisor({ llm: model, signal: new AbortController().signal, context: () => ({ goal: "Kill the ender dragon.", plan: "", step: "6. Find the stronghold", packs: [] }), count: () => undefined, trace: () => undefined });
    setRoomAdvisor(bot, advisor);
    const freeBefore = free();
    const kept = plainKeptOf(bot);
    try {
      const made = await makeRoom(arena.body.context(), { asking: "between programs", quiet: true });
      await sleep(1500);
      const have = carried();
      data = { freeBefore, freeAfter: free(), kept, requests: model.requests, room: roomWords(made).slice(0, 500), thrown: made.thrown, junk: made.junk ?? [], carried: Object.fromEntries(k.watch.map((w) => [w, have[w] ?? 0])) };
    } finally {
      setRoomAdvisor(bot, null);
    }
  }
  console.log(`MEASURE ${TAG} ${arm} ${c} ${n} ${JSON.stringify(data)}`);
  return data;
}

const TITLES: Record<Case, string> = {
  junk: "cmp1-haiku at 90.2: the junk first, no model asked; the line threw 61 cobblestone",
  plain: "cmp1-haiku at 91.1: 192 plain blocks kept; the line threw 50 netherrack",
  string: "tobyclara1-02 at 180.3 in the End run: the string kept; the line threw it",
  bow: "after the Nether in the End run: the bow made of 3 string; the line made none",
  junk192: "room1b, cmp1-haiku at 87.05: the junk reflex keeps 192 plain blocks; the line threw 67 cobblestone down to 128"
};

for (const c of ["junk", "plain", "string", "bow", "junk192"] as Case[]) {
  test(`room1 ${c}: ${TITLES[c]}`, { skip: !want(c), timeout: REPS * ARMS.length * 120000 + 60000 }, async (t) => {
    for (const arm of ARMS) {
      for (let n = 1; n <= REPS; n++) {
        const d = await rep(c, arm, n);
        t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
        const k = d.carried as Record<string, number>;
        const fix = arm === "fix";
        if (c === "junk") {
          assert.equal(d.freeBefore, 2);
          if (fix) {
            assert.equal(d.requests, 0, "no model asked");
            assert.deepEqual([k.spider_eye, k.bone, k.leaf_litter, k.smoker, k.cobblestone], [0, 0, 0, 1, 125], "the junk thrown, the rest kept");
            assert.equal(d.freeAfter, 5);
          } else {
            assert.equal(d.requests, 1);
            assert.deepEqual([k.spider_eye, k.bone, k.leaf_litter, k.smoker, k.cobblestone], [1, 1, 0, 0, 64], "the model's throw as in the run");
          }
        } else if (c === "plain") {
          assert.equal(d.requests, 1);
          assert.equal(d.kept, fix ? 192 : 32);
          assert.equal(k.netherrack, fix ? 50 : 0, fix ? "110 plain blocks: under the 192, the netherrack kept" : "the line throws it");
          assert.equal(k.cobblestone, 60);
          assert.deepEqual([k.spider_eye, k.bone], [1, 1], "no junk first in this case");
        } else if (c === "string") {
          assert.equal(d.requests, 1);
          assert.equal(k.ender_eye, 2, "20f3's eyes kept in both");
          assert.equal(k.warped_planks, 0);
          if (fix) assert.deepEqual([k.string, k.bone], [8, 0], "the string kept, the bone thrown first");
          else assert.deepEqual([k.string, k.bone], [0, 1]);
        } else if (c === "junk192") {
          assert.equal(d.freeBefore, 1);
          assert.ok(d.wanted, "the junk reflex wants to throw");
          assert.equal(d.kept, fix ? 192 : 128);
          assert.deepEqual([k.cobblestone, k.granite], fix ? [192, 0] : [128, 0], fix ? "192 kept" : "the line: 67 thrown, as in the run");
          assert.deepEqual([k.spider_eye, k.bone], [1, 1], "the junk reflex throws no spider eye or bone (the room's junk first does)");
          assert.equal(d.freeAfter, fix ? 3 : 4);
        } else {
          if (fix) {
            assert.equal(d.error, null);
            assert.deepEqual([k.bow, k.string], [1, 0], "the bow made of the 3 string");
          } else {
            assert.deepEqual([k.bow, k.string], [0, 3], `no bow after the Nether: ${String(d.why)}`);
          }
        }
      }
    }
  });
}
