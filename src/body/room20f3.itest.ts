// Round 20f3 on the server (docs/phases/20f3.md, makeRoom.ts makeRoomKnobs.endEyes and .endBlocks): the owner's word of
// 2026-12-04 on 20f2's questions 53 and 54. The sky arena, the End run (setEndRun), reflexes off (the arena's), a
// room model of the test's own (RoomModel: ModelRoomAdvisor over a scripted client, as craftRoom20f2.itest.ts has it).
// The cases (ROOM20F3 a comma list, default all; ROOM20F3_REPS the reps of each arm, default 3):
//   eyes    (53) z20d-s5's inventory at 383.85 min (craftRoom20f2's Z20D_384: 14 eyes, 3 pearls, 4 rotten flesh; 0 free
//           slots), the room between programs (makeRoom as the chore calls it), the model naming 2 eyes, the 3 pearls and the
//           flesh: the line (20f2: rods and powder kept only) throws them; the fix keeps the eyes and the pearls.
//   before  (54) 36 stacks with the End's 192 cobblestone in 3 and three stone pickaxes, 20 arrows and no bow (the End's kit
//           wants the towers' blocks), no stronghold known; mc.craft("stick", 4) of the planks carried (its result wants a
//           slot), the model failing (a 503): the body's own throw keeps the kit's 32 in both arms (a stack of cobblestone).
//   after   (54) as before, the stronghold known (14x's presetStrongholdPoint and mc.findStronghold's first round, 20g2's mark):
//           the line throws a stack of cobblestone (32 kept); the fix keeps the End's 192 and throws the pickaxe beyond the
//           kit's two.
// The arms: ROOM20F3_ARM "line", "fix" or "both" (default both): the case's 20f3 knob off or on (20f2's knobs on, main).
// Measured (one MEASURE line a rep): the outcome, the requests, what is carried of the case's items, what lies on the ground,
// the room's words.
// Run with: npx tsx tools/coordinator/lockrun.ts <n> "20f3 room" --limit 40 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/room20f3.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { LlmClient, LlmRequest, LlmResponse } from "../brain/llm/types";
import { ModelRoomAdvisor } from "../brain/roomAdvisor";
import { bowKitKnobs } from "./bowKit";
import { setEndRun, strongholdOnFor } from "./bowLock";
import { Mutex } from "./context";
import { forgetRoom, makeRoom, makeRoomKnobs, plainKeptOf, roomWords } from "./makeRoom";
import { roomKitKnobs, setRoomAdvisor } from "./roomChoice";
import { findStronghold, forgetStronghold, presetStrongholdPoint } from "./strongholdSearch";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";

// room1 (roomChoice.ts roomKitKnobs, bowKit.ts bowKitKnobs): this file pins older rounds' cases on their own inventories (bones,
// spider eyes, plain blocks between the kit's 32 and 192, string and no bow in the End run), so room1's rules are at their line
// here; room1.itest.ts measures them against it.
roomKitKnobs.plain = false;
roomKitKnobs.junkFirst = false;
bowKitKnobs.anywhere = false;
bowKitKnobs.string = false;
bowKitKnobs.bow = false;

const TAG = "[20f3]";
const ONLY = (process.env.ROOM20F3 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.ROOM20F3_REPS ?? 3);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.ROOM20F3_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();

const WORN: Array<[string, string]> = [["armor.head", "iron_helmet"], ["armor.chest", "iron_chestplate"], ["armor.legs", "iron_leggings"], ["armor.feet", "iron_boots"], ["weapon.offhand", "shield"]];
/** z20d-s5 at 383.85 min (craftRoom20f2.itest.ts Z20D_384's carried stacks, a golden helmet worn there; iron here). */
const Z20D_384: Array<[string, number]> = [
  ["coal", 14], ["blaze_powder", 3], ["nether_bricks", 2], ["acacia_planks", 14], ["shield", 1], ["feather", 25], ["brown_wool", 2], ["furnace", 1], ["arrow", 19],
  ["string", 5], ["blaze_rod", 1], ["iron_ingot", 1], ["bone", 5], ["blackstone", 5], ["oak_log", 2], ["rotten_flesh", 4], ["flint", 1], ["stick", 1], ["wheat_seeds", 2],
  ["cooked_beef", 1], ["soul_sand", 9], ["gold_ingot", 1], ["water_bucket", 1], ["ender_eye", 14], ["gold_nugget", 8], ["cooked_porkchop", 16], ["golden_helmet", 1],
  ["warped_roots", 3], ["stone_pickaxe", 1], ["ender_pearl", 3], ["netherrack", 128], ["cooked_chicken", 1], ["cooked_mutton", 7], ["oak_boat", 1], ["stone_sword", 1]
];
/** 36 stacks: the End's 192 cobblestone in 3, three stone pickaxes (one beyond the kit's two), no spoil, 20 arrows and no bow. */
const BLOCKS_FULL: Array<[string, number]> = [
  ["cobblestone", 192], ["stone_pickaxe", 1], ["stone_pickaxe", 1], ["stone_pickaxe", 1], ["iron_sword", 1], ["shield", 1],
  ["water_bucket", 1], ["arrow", 20], ["ender_eye", 12], ["ender_pearl", 3], ["cooked_beef", 16], ["cooked_porkchop", 12], ["bread", 8], ["oak_log", 8], ["oak_planks", 8],
  ["crafting_table", 1], ["furnace", 1], ["coal", 16], ["iron_ingot", 6], ["gold_ingot", 2], ["golden_helmet", 1], ["torch", 12], ["feather", 10], ["string", 2],
  ["flint", 3], ["oak_door", 3], ["white_wool", 3], ["flint_and_steel", 1], ["bone", 4], ["leather", 2], ["oak_boat", 1], ["raw_iron", 4], ["cooked_chicken", 3], ["apple", 2]
];

type Mode = "eyes" | "fails";

/** The room's model, scripted: names 2 eyes, the pearls and the flesh carried (eyes), or fails (a 503). */
class RoomModel implements LlmClient {
  readonly name = "fake:room20f3";
  requests = 0;
  constructor(private readonly mode: Mode) {}
  async complete(request: LlmRequest): Promise<LlmResponse> {
    this.requests += 1;
    if (this.mode === "fails") throw new Error("503 from the provider (the test's)");
    const text = request.items.map((i) => (i.type === "user" ? i.text : "")).join("\n");
    const line = /Inventory, slot by slot: (.*)\.$/m.exec(text)?.[1] ?? "";
    const inv: Record<string, number> = {};
    for (const part of line.split("; ")) {
      const m = /^([a-z0-9_]+) (\d+)/.exec(part.trim());
      if (m) inv[m[1]] = (inv[m[1]] ?? 0) + Number(m[2]);
    }
    const items = [
      ...((inv.ender_eye ?? 0) > 0 ? [{ item: "ender_eye", count: Math.min(2, inv.ender_eye) }] : []),
      ...((inv.ender_pearl ?? 0) > 0 ? [{ item: "ender_pearl", count: inv.ender_pearl }] : []),
      ...((inv.rotten_flesh ?? 0) > 0 ? [{ item: "rotten_flesh", count: inv.rotten_flesh }] : [])
    ];
    const usage = { inputTokens: 2000, outputTokens: 80, cachedInputTokens: 0 };
    return { items: [{ type: "tool_call", callId: `room_${this.requests}`, name: "throw_out", arguments: JSON.stringify({ items, reason: "12 eyes are enough for the portal; the pearls are spare" }) }], usage } as LlmResponse;
  }
}

let arena: Arena;
const cmd = (c: string): Promise<string> => arena.cmd(c);

function carried(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of arena.bot.inventory.items()) out[item.name] = (out[item.name] ?? 0) + item.count;
  return out;
}

function onTheGround(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const e of Object.values(arena.bot.entities)) {
    if (e.name !== "item" || !arena.bot.entity || e.position.distanceTo(arena.bot.entity.position) > 16) continue;
    const it = (e as unknown as { getDroppedItem?: () => { name: string; count: number } | null }).getDroppedItem?.();
    if (it) out[it.name] = (out[it.name] ?? 0) + it.count;
  }
  return out;
}

const free = (): number => {
  let n = 0;
  for (let i = arena.bot.inventory.inventoryStart; i < arena.bot.inventory.inventoryEnd; i++) if (!arena.bot.inventory.slots[i]) n++;
  return n;
};

before(async () => {
  arena = await openArena("RoomBot20f3");
  await cmd("difficulty easy");
  setEndRun(arena.bot, true);
});

after(async () => {
  makeRoomKnobs.endEyes = true;
  makeRoomKnobs.endBlocks = true;
  if (arena) {
    setRoomAdvisor(arena.bot, null);
    setEndRun(arena.bot, false);
    forgetStronghold(arena.bot);
  }
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The inventory given (the worn pieces put on), checked; then the items on the ground cleared. */
async function kit(items: Array<[string, number]>): Promise<void> {
  await arena.reset();
  const wanted: Record<string, number> = {};
  for (const [name, n] of items) {
    await cmd(`give {bot} minecraft:${name} ${n}`);
    wanted[name] = (wanted[name] ?? 0) + n;
  }
  for (const [slot, item] of WORN) await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
  await eventually(() => Object.entries(wanted).every(([name, n]) => (carried()[name] ?? 0) === n), "the kit", 10000);
  await cmd("kill @e[type=item]");
  await sleep(800);
}

type Case = "eyes" | "before" | "after";

async function rep(c: Case, arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  const on = arm === "fix";
  makeRoomKnobs.endEyes = c === "eyes" ? on : true;
  makeRoomKnobs.endBlocks = c === "eyes" ? true : on;
  await kit(c === "eyes" ? Z20D_384 : BLOCKS_FULL);
  forgetRoom(bot);
  forgetStronghold(bot);
  if (c === "after") {
    presetStrongholdPoint(bot, { x: arena.origin.x + 400, z: arena.origin.z + 400 }, "the lines");
    // The search's first round marks the stronghold known (20g2's mark); the program stopped at once.
    await findStronghold({ bot, signal: AbortSignal.abort(), hand: new Mutex(), activity: { fighting: false } }).catch(() => undefined);
  }
  const known = strongholdOnFor(bot);
  const kept = plainKeptOf(bot);
  const model = new RoomModel(c === "eyes" ? "eyes" : "fails");
  const advisor = new ModelRoomAdvisor({ llm: model, signal: new AbortController().signal, context: () => ({ goal: "Kill the ender dragon.", plan: "", step: "6. Find the stronghold", packs: [] }), count: () => undefined, trace: () => undefined });
  setRoomAdvisor(bot, advisor);
  const freeBefore = free();
  let out: Record<string, unknown>;
  try {
    if (c === "eyes") {
      const made = await makeRoom(arena.body.context(), { asking: "between programs", quiet: true });
      out = { room: roomWords(made) };
    } else {
      const r = await arena.body.runProgram("const s = await mc.craft('stick', 4); return s;", { timeoutMs: 120000 });
      out = { status: r.status, error: r.error ? `${r.error.code}: ${r.error.message}`.slice(0, 300) : null, room: r.events.flatMap((e) => (e.type === "reflex" && e.name === "room" ? [e.detail.slice(0, 240)] : [])) };
    }
  } finally {
    setRoomAdvisor(bot, null);
  }
  await sleep(1500);
  const have = carried();
  const watch = c === "eyes" ? ["ender_eye", "ender_pearl", "rotten_flesh", "blaze_rod", "blaze_powder"] : ["cobblestone", "stone_pickaxe", "stick", "oak_planks"];
  const data = { freeBefore, known, kept, ...out, requests: model.requests, carried: Object.fromEntries(watch.map((w) => [w, have[w] ?? 0])), ground: onTheGround() };
  console.log(`MEASURE ${TAG} ${arm} ${c} ${n} ${JSON.stringify(data)}`);
  return data;
}

for (const c of ["eyes", "before", "after"] as Case[]) {
  test(`20f3 room ${c}: ${c === "eyes" ? "(53) the End run's eyes and pearls" : `(54) the body's own throw ${c} the stronghold`}, line against fix`, { skip: !want(c), timeout: REPS * ARMS.length * 150000 + 60000 }, async (t) => {
    for (const arm of ARMS) {
      for (let n = 1; n <= REPS; n++) {
        const d = await rep(c, arm, n);
        t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
        const k = d.carried as Record<string, number>;
        const g = d.ground as Record<string, number>;
        assert.equal(d.freeBefore, 0, "no free slot");
        assert.ok((d.requests as number) >= 1, "the model asked first");
        if (c === "eyes") {
          assert.equal(k.rotten_flesh, 0, "the flesh thrown");
          assert.deepEqual([k.blaze_rod, k.blaze_powder], [1, 3], "20f2's rods and powder kept");
          if (arm === "line") assert.deepEqual([k.ender_eye, k.ender_pearl], [12, 0], "the line throws what the model names");
          else {
            assert.deepEqual([k.ender_eye, k.ender_pearl], [14, 3], "the fix keeps the eyes and the pearls");
            assert.equal((g.ender_eye ?? 0) + (g.ender_pearl ?? 0), 0);
          }
        } else {
          assert.equal(d.status, "ok", String(d.error));
          assert.ok(k.stick >= 4, "the sticks made");
          assert.equal(d.known, c === "after");
          if (c === "after" && arm === "fix") {
            assert.equal(d.kept, 192);
            assert.deepEqual([k.cobblestone, k.stone_pickaxe], [192, 2], "the End's 192 kept, the pickaxe beyond the kit's two thrown");
          } else {
            assert.equal(d.kept, 32);
            assert.deepEqual([k.cobblestone, k.stone_pickaxe], [128, 3], "a stack of cobblestone thrown (the kit's 32)");
          }
        }
      }
    }
  });
}
