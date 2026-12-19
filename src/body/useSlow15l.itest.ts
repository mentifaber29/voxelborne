// Round 15l on the server (docs/phases/15l.md): the pace of an item in use, as the game's client has it (useSlow.ts). In the
// arena's box: the bot walks east by its keys (the look fixed east) and its speed is read twice: the client's (what it sends)
// and the server's (`data get entity ... Pos`, what the server took); each with the knob on and off (the line).
//  - walking 4.317 b/s; the shield raised: a fifth (0.863), the line full pace;
//  - the sprint pressed with the shield up: none begins (the client's speed, and no start_sprinting sent), it begins at the
//    lowering (5.612); the shield raised in a sprint: the sprint goes on at a fifth (1.12);
//  - a meal while walking (the bar at 15): a fifth while it eats, full pace once it is eaten; a bow drawn: a fifth;
//  - the server's flags: the use of the shield confirmed by the living-entity flags of the bot's own entity (bit 1, the off
//    hand's bit 2), cleared at the lowering.
// Run: npx tsx tools/coordinator/lockrun.ts 6 "15l speeds" -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/useSlow15l.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { openArena, type Arena } from "./testing/arena";
import { eventually, sleep } from "./testing/helpers";
import { LIVING_FLAGS_KEY, useSlowKnobs, usingItem } from "./useSlow";

let arena: Arena;
const EAST = -Math.PI / 2;
const r2 = (v: number): number => Math.round(v * 100) / 100;

before(async () => {
  arena = await openArena("UseSlow15l");
  spySprintPackets();
});

after(async () => {
  useSlowKnobs.on = true;
  arena?.bot.clearControlStates();
  await arena?.close();
});

async function serverX(): Promise<number> {
  const out = await arena.cmd("data get entity {bot} Pos");
  const m = /\[(-?[\d.]+)d, (-?[\d.]+)d, (-?[\d.]+)d\]/.exec(out);
  if (!m) throw new Error(`no position in "${out}"`);
  return Number(m[1]);
}

/**
 * What the client told the server of its sprint, in order: mineflayer's setControlState("sprint") writes entity_action with
 * actionId 3 (start) or 4 (stop) on 1.21.11 (no string mapper there; 1.21.11's own ids for the sprint are 1 and 2, so the
 * server reads a riding jump: docs/phases/15l.md open point). Its start or stop as mineflayer sends them is what is counted.
 */
const sprintSent: string[] = [];
const START_SPRINT = new Set(["3", "start_sprinting"]);
function spySprintPackets(): void {
  const client = arena.bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void };
  const write = client.write.bind(client);
  client.write = (name, params) => {
    if (name === "entity_action") sprintSent.push(String(params.actionId));
    write(name, params);
  };
}
const sprintTold = (): boolean => START_SPRINT.has(sprintSent[sprintSent.length - 1] ?? "");

/** The bot at the west end of the box facing east, the keys let go, the kit given. */
async function start(kit: string[] = []): Promise<void> {
  const bot = arena.bot;
  bot.clearControlStates();
  if (usingItem(bot)) bot.deactivateItem();
  await arena.reset();
  for (const c of kit) await arena.cmd(c);
  const o = arena.origin;
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${o.x - 10.5} ${o.y} ${o.z + 0.5} -90 0`);
  await eventually(() => bot.entity.position.x < o.x - 9.5 && bot.entity.onGround, "the bot at the west end", 8000);
  await bot.look(EAST, 0, true);
  await sleep(300);
}

/** The speed east over `ms` after `settleMs`, the client's and the server's, in blocks a second. */
async function speed(settleMs = 700, ms = 1500): Promise<{ client: number; server: number }> {
  await sleep(settleMs);
  const c0 = arena.bot.entity.position.x;
  const s0 = await serverX();
  const t0 = Date.now();
  await sleep(ms);
  const c1 = arena.bot.entity.position.x;
  const s1 = await serverX();
  const secs = (Date.now() - t0) / 1000;
  return { client: r2((c1 - c0) / secs), server: r2((s1 - s0) / secs) };
}

const near = (v: number, want: number, eps: number): boolean => Math.abs(v - want) <= eps;

for (const on of [true, false]) {
  test(`15l: walking, then the shield up (knob ${on ? "on" : "off"}): ${on ? "a fifth" : "the line's full pace"}`, async () => {
    useSlowKnobs.on = on;
    const bot = arena.bot;
    await start(["item replace entity {bot} weapon.offhand with minecraft:shield"]);
    await eventually(() => bot.inventory.slots[45]?.name === "shield", "the shield in the off hand", 5000);
    bot.setControlState("forward", true);
    const walk = await speed();
    bot.activateItem(true);
    const up = await speed(500);
    bot.deactivateItem();
    bot.setControlState("forward", false);
    console.log(`MEASURE knob=${on ? "on" : "off"} walk client ${walk.client} server ${walk.server}; shield up client ${up.client} server ${up.server}`);
    assert.ok(near(walk.client, 4.317, 0.25) && near(walk.server, 4.317, 0.35), `walking ${JSON.stringify(walk)}`);
    if (on) assert.ok(near(up.client, 0.863, 0.1) && near(up.server, 0.863, 0.15), `shield up ${JSON.stringify(up)}`);
    else assert.ok(near(up.client, 4.317, 0.25), `the line ${JSON.stringify(up)}`);
  });
}

test("15l: the server's flags confirm the shield's use (living-entity flags, the off hand) and clear at the lowering", async () => {
  useSlowKnobs.on = true;
  const bot = arena.bot;
  await start(["item replace entity {bot} weapon.offhand with minecraft:shield"]);
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the shield in the off hand", 5000);
  const flags: number[] = [];
  const client = bot._client as unknown as { on: (e: string, f: (p: { entityId: number; metadata: Array<{ key: number; value: unknown }> }) => void) => void; removeListener: (e: string, f: unknown) => void };
  const listen = (p: { entityId: number; metadata: Array<{ key: number; value: unknown }> }): void => {
    if (p.entityId !== bot.entity.id) return;
    const m = p.metadata.find((x) => x.key === LIVING_FLAGS_KEY);
    if (m) flags.push(Number(m.value));
  };
  client.on("entity_metadata", listen);
  try {
    bot.activateItem(true);
    await eventually(() => flags.some((f) => (f & 3) === 3), "the server's flags: in use, the off hand", 3000);
    await sleep(1500);
    assert.equal(usingItem(bot), true, "kept past the confirmation's time");
    bot.deactivateItem();
    await eventually(() => flags.length > 0 && (flags[flags.length - 1] & 1) === 0, "the server's flags cleared", 3000);
    console.log(`MEASURE flags ${flags.join(",")}`);
  } finally {
    client.removeListener("entity_metadata", listen);
  }
});

test("15l: the sprint pressed under the shield begins at its lowering; the shield raised in a sprint: the sprint goes on at a fifth", async () => {
  useSlowKnobs.on = true;
  const bot = arena.bot;
  await start(["item replace entity {bot} weapon.offhand with minecraft:shield", "effect give {bot} minecraft:saturation 30 5 true"]);
  await eventually(() => bot.inventory.slots[45]?.name === "shield" && bot.food >= 20, "the shield, a full bar", 5000);
  bot.activateItem(true);
  bot.setControlState("forward", true);
  bot.setControlState("sprint", true);
  const held = await speed(500, 1200);
  const flagHeld = sprintTold();
  bot.deactivateItem();
  const sprint = await speed(500, 1000);
  const flagRun = sprintTold();
  bot.activateItem(true);
  const both = await speed(500, 1200);
  const flagBoth = sprintTold();
  bot.deactivateItem();
  bot.clearControlStates();
  console.log(`MEASURE sprint pressed under the shield ${JSON.stringify(held)} (the server told of a sprint: ${flagHeld}); lowered ${JSON.stringify(sprint)} (${flagRun}); raised in the sprint ${JSON.stringify(both)} (${flagBoth}); packets ${sprintSent.join(",")}`);
  assert.ok(near(held.client, 0.863, 0.12), `pressed under the shield ${JSON.stringify(held)}`);
  assert.equal(flagHeld, false, "the server is told of no sprint under the shield");
  assert.ok(near(sprint.client, 5.612, 0.3), `the sprint after ${JSON.stringify(sprint)}`);
  assert.equal(flagRun, true);
  assert.ok(near(both.client, 1.122, 0.15), `the sprint with the shield up ${JSON.stringify(both)}`);
  assert.equal(flagBoth, true, "a sprint begun goes on");
});

test("15l: a meal while walking: a fifth while it eats, full pace after; a bow drawn: a fifth", async () => {
  useSlowKnobs.on = true;
  const bot = arena.bot;
  await start(["item replace entity {bot} hotbar.0 with minecraft:cooked_beef 4", "item replace entity {bot} hotbar.1 with minecraft:bow", "give {bot} minecraft:arrow 8"]);
  await eventually(() => bot.inventory.items().some((i) => i.name === "arrow"), "the kit", 5000);
  await arena.cmd("effect give {bot} minecraft:hunger 5 200 true");
  await eventually(() => bot.food <= 15, "the bar down", 10000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  bot.setQuickBarSlot(0);
  await sleep(300);
  bot.setControlState("forward", true);
  const eating = bot.consume().catch((e: Error) => e);
  const meal = await speed(250, 1000);
  await eating;
  await eventually(() => !usingItem(bot), "the meal over", 3000);
  const after = await speed(500, 800);
  bot.setControlState("forward", false);
  // The bow: back to the west end, drawn while walking.
  const o = arena.origin;
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${o.x - 10.5} ${o.y} ${o.z + 0.5} -90 0`);
  await eventually(() => bot.entity.position.x < o.x - 9.5, "back at the west end", 8000);
  await bot.look(EAST, 0, true);
  bot.setQuickBarSlot(1);
  await sleep(300);
  bot.setControlState("forward", true);
  bot.activateItem(false);
  const drawn = await speed(500, 1200);
  bot.deactivateItem();
  bot.setControlState("forward", false);
  console.log(`MEASURE meal ${JSON.stringify(meal)} after ${JSON.stringify(after)} bow ${JSON.stringify(drawn)}`);
  assert.ok(near(meal.client, 0.863, 0.15), `eating ${JSON.stringify(meal)}`);
  assert.ok(near(after.client, 4.317, 0.3), `after the meal ${JSON.stringify(after)}`);
  assert.ok(near(drawn.client, 0.863, 0.12), `the bow drawn ${JSON.stringify(drawn)}`);
});

test("15l: a pearl's or a bucket's click is no use: full pace on", async () => {
  useSlowKnobs.on = true;
  const bot = arena.bot;
  await start(["item replace entity {bot} hotbar.0 with minecraft:bucket"]);
  await eventually(() => bot.inventory.items().some((i) => i.name === "bucket"), "the bucket", 5000);
  bot.setQuickBarSlot(0);
  bot.setControlState("forward", true);
  bot.activateItem(false);
  const v = await speed(500, 1000);
  bot.setControlState("forward", false);
  assert.equal(usingItem(bot), false);
  assert.ok(v.client > 3.5, `with an empty bucket clicked ${JSON.stringify(v)}`);
});

// ---- A parkour jump with a meal begun on the way (the meal reflex eats beside a walk: the hand is free) ------------------
// A ridge of stone 3 high and 3 wide along x with a gap of one at the middle (3 deep, no hurt in it): the walk's only way is
// the plugin's parkour jump. The meal begins 1.6 before the gap (its 1.6 s outlast the way to the rim at either pace).
// "line": full pace while it eats (the line's physics);
// "slowraw": the pace alone, the jump at a fifth falls into the gap; "slow" (the round): the take-off waits on the rim for
// the meal's end (jumps.ts holdJumps), then jumps.
for (const arm of ["line", "slowraw", "slow"]) {
  test(`15l: a parkour jump with a meal begun on the way (${arm})`, async () => {
    Object.assign(useSlowKnobs, { on: arm !== "line", steps: arm !== "slowraw", jumps: arm !== "slowraw" });
    const bot = arena.bot;
    await start(["item replace entity {bot} hotbar.0 with minecraft:cooked_beef 8"]);
    const o = arena.origin;
    const top = o.y + 3;
    await arena.cmd(`execute in minecraft:overworld run fill ${o.x - 11} ${o.y} ${o.z - 1} ${o.x + 11} ${o.y + 2} ${o.z + 1} minecraft:stone`);
    await arena.cmd(`execute in minecraft:overworld run fill ${o.x} ${o.y} ${o.z - 1} ${o.x} ${o.y + 2} ${o.z + 1} minecraft:air`);
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${o.x - 8.5} ${top} ${o.z + 0.5} -90 0`);
    await eventually(() => Math.abs(bot.entity.position.y - top) < 0.1 && bot.entity.onGround, "the bot on the ridge", 8000);
    await arena.cmd("effect give {bot} minecraft:hunger 5 200 true");
    await eventually(() => bot.food <= 15, "the bar down", 10000);
    await arena.cmd("effect clear {bot} minecraft:hunger");
    bot.setQuickBarSlot(0);
    await sleep(300);
    const held: string[] = [];
    const onHeld = (w: string): void => {
      held.push(String(w));
    };
    bot.on("jump_held" as never, onHeld as never);
    let lowest = bot.entity.position.y;
    let ate = false;
    const onTick = (): void => {
      lowest = Math.min(lowest, bot.entity.position.y);
      if (!ate && bot.entity.position.x >= o.x - 1.6) {
        ate = true;
        void bot.consume().catch(() => undefined);
      }
    };
    bot.on("physicsTick", onTick);
    const t0 = Date.now();
    let result = "";
    try {
      const r = await arena.body.runProgram(`await mc.goTo({x: ${o.x + 6}, y: ${top}, z: ${o.z}}, {range: 0}); return "there";`, { timeoutMs: 30000 });
      result = `${r.status}${r.error ? ` ${JSON.stringify(r.error).slice(0, 160)}` : ""}`;
    } finally {
      bot.removeListener("physicsTick", onTick);
      bot.removeListener("jump_held" as never, onHeld as never);
      bot.clearControlStates();
    }
    const fell = lowest < top - 1.5;
    const p = bot.entity.position;
    console.log(`MEASURE gap jump ${arm}: ${result}, ${((Date.now() - t0) / 1000).toFixed(1)} s, ate ${ate}, fell ${fell} (lowest ${r2(lowest - top)}), at ${r2(p.x - o.x)},${r2(p.y - top)}, held ${held.length}: ${held.slice(0, 2).join(" | ")}`);
    assert.equal(ate, true, "the meal began on the way");
    if (arm === "slow") {
      assert.equal(fell, false, "the jump waited for the meal's end");
      assert.ok(p.x > o.x + 1 && Math.abs(p.y - top) < 0.5, "over the gap on the ridge");
      assert.ok(held.some((w) => /item in use/.test(w)), "the take-off held for the use");
    }
  });
}
