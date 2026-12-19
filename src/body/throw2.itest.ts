// Round throw2 on the server (docs/phases/throw2.md; makeRoom.ts throwBack, makeRoomKnobs.atOnce): the owner's word of 2026-12-16 after
// the cloud batch tobycm10 ("when he walks over it and picks it up again, throw it away again directly"). Toby's run 23 at 97.04 min,
// y -54: the junk reflex threw 6 dripstone blocks and 36 cobbled deepslate between programs, the next mc.stripMine's walk went over
// them and the bot carried them again 5 s later; nothing threw them in that call, and its room point asked the model four times.
// A tunnel one wide and two high in stone, in the sky arena (the overworld), reflexes off (the arena's), a room model of the test's own
// (ModelRoomAdvisor over a scripted client: it names 64 cobbled deepslate, as run 23's model did again and again).
// The cases (THROW2 a comma list, default all; THROW2_REPS the reps of each arm, default 2):
//   junk    34 stacks, 2 free: 256 cobbled deepslate, 7 tuff, 6 dripstone blocks (77 of spoil beyond the 192 kept) and the kit; the
//           junk reflex's throw (throwOutJunk, in the junk_out reaction's name), the walk to both ends of the tunnel (mc.goTo: over
//           the throw), then mc.collect("stone", 3) at the middle: the line asks the model at the collect's need (the junk reflex's
//           throws are not the room's); the fix throws what came back at the collect's first step and asks none.
//   named   the same kit: the room's need (makeRoom, the model naming 64 cobbled deepslate), the same walk, the same collect: the
//           line throws it again at the collect's need (throw1: its second block, the cobblestone's new stack), short of the 4 free
//           wanted there, so the model answers that need too; the fix throws it at the collect's first step, and no need comes.
// The arms: THROW2_ARM "line", "fix" or "both" (default both): makeRoomKnobs.atOnce and stripAway off, or on.
// Measured (one MEASURE line a rep): the throw, what the walk picked up again, the requests to the model during the collect (a need's
// and one asked ahead at ROOM_AHEAD_AT free, 8t), the room's throws in the collect (at once, throw1's again, the model's) with their
// free slots, the free slots after, the collect's words.
// Run with: npm run test:file -- src/body/throw2.itest.ts (THROW2=..., THROW2_ARM=..., THROW2_REPS=... before it)
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { LlmClient, LlmRequest, LlmResponse } from "../brain/llm/types";
import { ModelRoomAdvisor } from "../brain/roomAdvisor";
import { collect } from "./blocks";
import { forgetJunk, junkMemory, throwOutJunk } from "./junk";
import { forgetRoom, makeRoom, makeRoomKnobs, namedMemory, roomWords } from "./makeRoom";
import { goTo } from "./nav";
import { setReacting } from "./reacting";
import { setRoomAdvisor, type RoomAnswer } from "./roomChoice";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

const TAG = "[throw2]";
const ONLY = (process.env.THROW2 ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
const REPS = Number(process.env.THROW2_REPS ?? 2);
const ARMS = ((): Array<"line" | "fix"> => {
  const a = (process.env.THROW2_ARM ?? "both").trim().toLowerCase();
  return a === "line" ? ["line"] : a === "fix" ? ["fix"] : ["line", "fix"];
})();

type Kit = Array<[string, number]>;
/** Run 23 at 97.0 min in short: the spoil and 28 stacks the room keeps (tools, food, wood, iron, the kit's), 34 stacks. */
const KIT: Kit = [
  ["cobbled_deepslate", 256], ["tuff", 7], ["dripstone_block", 6],
  ["iron_pickaxe", 1], ["iron_pickaxe", 1], ["iron_sword", 1], ["shield", 1], ["water_bucket", 1], ["bucket", 1], ["crafting_table", 1], ["furnace", 1],
  ["torch", 20], ["coal", 20], ["cooked_beef", 20], ["cooked_porkchop", 10], ["bread", 5], ["oak_planks", 30], ["oak_log", 10], ["stick", 8],
  ["iron_ingot", 10], ["gold_ingot", 5], ["arrow", 10], ["bow", 1], ["flint_and_steel", 1], ["oak_boat", 1], ["white_bed", 1], ["string", 3],
  ["feather", 2], ["gravel", 10], ["flint", 2], ["obsidian", 3]
];
const ANSWER: RoomAnswer = {
  items: [{ item: "cobbled_deepslate", count: 64 }],
  reason: "The cobbled deepslate beyond the 192 plain blocks kept is spoil of the tunnel; nothing in the plan uses it."
};

/** The room's model, scripted: run 23's answer whatever it is shown. */
class RoomModel implements LlmClient {
  readonly name = "fake:throw2";
  requests = 0;
  async complete(_request: LlmRequest): Promise<LlmResponse> {
    this.requests += 1;
    const usage = { inputTokens: 2000, outputTokens: 80, cachedInputTokens: 0 };
    return { items: [{ type: "tool_call", callId: `room_${this.requests}`, name: "throw_out", arguments: JSON.stringify(ANSWER) }], usage } as LlmResponse;
  }
}

let arena: Arena;
const h = arenaHelpers(() => arena);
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
  arena = await openArena("RoomBotThrow2");
  await cmd("difficulty peaceful");
});

after(async () => {
  Object.assign(makeRoomKnobs, { atOnce: true, stripAway: true });
  if (arena) setRoomAdvisor(arena.bot, null);
  await arena?.reset().catch(() => undefined);
  await arena?.close();
});

/** The tunnel: stone 3 high round a way one wide and two high from x -10 to 10 along z 0 through the bot's cell. */
async function tunnel(): Promise<void> {
  const a = arena.at.bind(arena);
  await h.fill(a(-12, 0, -12), a(12, 2, -1), "stone");
  await h.fill(a(-12, 0, 1), a(12, 2, 12), "stone");
  await h.fill(a(-12, 2, 0), a(12, 2, 0), "stone");
  await h.fill(a(-12, 0, 0), a(-11, 1, 0), "stone");
  await h.fill(a(11, 0, 0), a(12, 1, 0), "stone");
  await eventually(() => h.nameAt(a(0, 0, 1)) === "stone" && h.nameAt(a(0, 2, 0)) === "stone" && h.nameAt(a(-11, 0, 0)) === "stone" && h.nameAt(a(5, 0, 0)) === "air", "the tunnel", 5000);
}

/** The kit given one by one, checked with its free slots; the ground cleared. */
async function kit(items: Kit, freeSlots: number): Promise<void> {
  const wanted: Record<string, number> = {};
  for (const [name, n] of items) {
    let left = n;
    while (left > 0) {
      const k = Math.min(left, 64);
      await cmd(`give {bot} minecraft:${name} ${k}`);
      left -= k;
      await sleep(60);
    }
    wanted[base(name)] = (wanted[base(name)] ?? 0) + n;
  }
  await eventually(() => Object.entries(wanted).every(([name, n]) => (carried()[name] ?? 0) === n), "the kit", 10000);
  for (let i = free(); i > freeSlots; i--) {
    await cmd("give {bot} minecraft:oak_sapling 1".replace("oak_sapling", ["oak_sapling", "birch_sapling", "spruce_sapling", "dandelion", "poppy"][i % 5]));
    await sleep(60);
  }
  await eventually(() => free() === freeSlots, `${freeSlots} free slots (${free()})`, 5000);
  await cmd("kill @e[type=item]");
  await sleep(800);
}

type Case = "junk" | "named";

async function rep(c: Case, arm: "line" | "fix", n: number): Promise<Record<string, unknown>> {
  const bot = arena.bot;
  const on = arm === "fix";
  Object.assign(makeRoomKnobs, { atOnce: on, stripAway: on });
  forgetRoom(bot);
  forgetJunk(bot);
  await arena.reset();
  await tunnel();
  await kit(KIT, 2);
  const model = new RoomModel();
  const advisor = new ModelRoomAdvisor({ llm: model, signal: new AbortController().signal, context: () => ({ goal: "Kill the ender dragon.", plan: "", step: "2. Gather iron for a bucket and prepare materials", packs: [] }), count: () => undefined, trace: () => undefined });
  setRoomAdvisor(bot, advisor);
  const made: Array<Record<string, unknown>> = [];
  const onMade = (d: Record<string, unknown>): void => {
    made.push({ kind: d.atOnce ? "at once" : d.back ? "again" : d.junkFirst ? "junk first" : d.answer ? "model" : "other", free: d.free, freeAfter: d.freeAfter, thrown: d.thrown });
  };
  (bot as unknown as { on(e: string, l: (d: Record<string, unknown>) => void): void }).on("room_made", onMade);
  try {
    const ctx = arena.body.context();
    const freeStart = free();
    // 1. The throw: the junk reflex's between programs, or the room's need by the model's word.
    let threw: string;
    if (c === "junk") {
      setReacting(bot, "junk_out");
      try {
        threw = await throwOutJunk(ctx);
      } finally {
        setReacting(bot, null);
      }
    } else {
      threw = roomWords(await makeRoom(ctx, { asking: "mc.stripMine (lava for the cast)" }));
    }
    const requestsAtThrow = model.requests;
    const freeThrown = free();
    // 2. The walk along the tunnel to both ends and back to the middle (the strip mine's walk back over its own way).
    for (const x of [-9, 9, 0]) await goTo(ctx, arena.at(x, 0, 0), { range: 0 }).catch((e: unknown) => console.log(`${TAG} walk to ${x}: ${e instanceof Error ? e.message : String(e)}`));
    await sleep(500);
    const freeWalked = free();
    const backJunk = junkMemory(bot).back();
    const backNamed = namedMemory(bot).back();
    made.length = 0;
    // 3. The gathering at the middle: three stone of the tunnel's walls.
    let words: string;
    try {
      const r = await collect(ctx, "stone", 3);
      words = `mined ${r.mined}, ${JSON.stringify(r.collected)}${r.madeRoom ? `; room: ${r.madeRoom}` : ""}`;
    } catch (e) {
      words = `failed: ${e instanceof Error ? e.message : String(e)}`;
    }
    await sleep(500);
    const have = carried();
    const data = {
      freeStart,
      threw: threw.slice(0, 300),
      freeThrown,
      freeWalked,
      cameBack: { junk: backJunk, named: backNamed },
      requests: { atThrow: requestsAtThrow, inCollect: model.requests - requestsAtThrow },
      roomInCollect: made,
      freeAfter: free(),
      carried: { cobbled_deepslate: have.cobbled_deepslate ?? 0, tuff: have.tuff ?? 0, dripstone_block: have.dripstone_block ?? 0, cobblestone: have.cobblestone ?? 0 },
      collect: words.slice(0, 500)
    };
    console.log(`MEASURE ${TAG} ${arm} ${c} ${n} ${JSON.stringify(data)}`);
    return data;
  } finally {
    (bot as unknown as { removeListener(e: string, l: (d: Record<string, unknown>) => void): void }).removeListener("room_made", onMade);
    setRoomAdvisor(bot, null);
  }
}

const TITLES: Record<Case, string> = {
  junk: "run 23 at 97.0: the junk reflex's throw walked over in the tunnel goes out again at the collect's first step, no model asked; the line asks it",
  named: "the model's throw walked over in the tunnel goes out again at the collect's first step; the line throws it again at the collect's need"
};

for (const c of ["junk", "named"] as Case[]) {
  test(`throw2 ${c}: ${TITLES[c]}`, { skip: !want(c), timeout: REPS * ARMS.length * 180000 + 60000 }, async (t) => {
    for (const arm of ARMS) {
      for (let n = 1; n <= REPS; n++) {
        const d = await rep(c, arm, n);
        t.diagnostic(`${arm} ${n} ${JSON.stringify(d)}`);
        const back = d.cameBack as { junk: unknown[]; named: unknown[] };
        const room = d.roomInCollect as Array<{ kind: string }>;
        const requests = d.requests as { inCollect: number };
        // The walk picked the throw up again, in both arms (else the rep measures nothing).
        assert.ok((c === "junk" ? back.junk : back.named).length > 0, `${arm} ${n}: the walk picked up nothing of the throw (${JSON.stringify(d)})`);
        // The line is measured, not held: whether its need comes depends on what the walk picked up. The fix: what came back goes
        // out at the collect's first step and no need of the collect is answered by the model. A request asked ahead (8t, at
        // ROOM_AHEAD_AT free: "named" stands at 3 after the throw) is the room's own and is counted, not held.
        if (arm === "fix") {
          assert.equal(room[0]?.kind, "at once", `${arm} ${n}: the collect's first throw is what came back (${JSON.stringify(room)})`);
          assert.ok(!room.some((r) => r.kind === "model"), `${arm} ${n}: no need of the collect answered by the model (${JSON.stringify(room)})`);
          if (c === "junk") assert.equal(requests.inCollect, 0, `${arm} ${n}: no model asked in the collect`);
        }
      }
    }
  });
}
