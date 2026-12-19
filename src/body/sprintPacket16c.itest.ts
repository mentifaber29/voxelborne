// Round 16c on the server (docs/phases/16c.md): the sprint told to the server by 1.21.11's own action ids (sprintPacket.ts), the
// line (sprintPacketKnobs.on false: mineflayer's 3 and 4, a riding jump there) against the fix, in the arena's box and beside it.
// What the server believes and whether client and server agree:
//  - flag:   a sprint east on flat stone: the server's flags of the bot's own entity (data 0, bit 0x08) and the speeds, the
//            client's and the server's (`data get entity ... Pos`), the server's corrections (forcedMove);
//  - jump:   sprint-jumps east: the same, and the food the server took;
//  - food6:  food at 6 or less: the line's physics sprints (the server walks), the fix walks and tells nothing; over 6 again with
//            the key held, the fix's sprint begins ("packet": the names without the food rule);
//  - shield: the sprint pressed with the shield up: nothing told until the lowering (15l's hold above the write);
//  - knock:  a hit at a zombie that cannot walk (movement_speed 0) on arrival: walking, sprinting: how far it goes in 1.5 s, the
//            server's attack sounds heard (knockback, crit, sweep, strong, weak), the server's flag after the hit;
//  - swim:   under water in a basin, swim.ts's swim (swimToward: the sprint, the 4o swimming pose) and the sprint held without it:
//            the server's pose (data 6, 3 swimming) and flag 0x10, the client's swimming, corrections, the gap between the client's
//            and the server's positions, the air;
//  - food100: 100 blocks walked, sprinted, sprint-jumped on a runway: the food points (food + saturation) the server took.
// One MEASURE line each. Env: SPRINT16C (a comma list of the tests above, all by default), SPRINT16C_ARMS ("line,fix"),
// SPRINT16C_REPS (knock and food100, default 2).
// Run: npx tsx tools/coordinator/lockrun.ts 1 "16c sprint" --limit 30 -- npx tsx --test --test-concurrency=1 --test-force-exit src/body/sprintPacket16c.itest.ts
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import type { Entity } from "prismarine-entity";
import { soundName } from "./hearing";
import { swimToward } from "./swim";
import { sprintOn, sprintPacketKnobs } from "./sprintPacket";
import { isSwimming } from "./underwater";
import { usingItem } from "./useSlow";
import { openArena, type Arena } from "./testing/arena";
import { arenaHelpers, eventually, sleep } from "./testing/helpers";

let arena: Arena;
const h = arenaHelpers(() => arena);
const EAST = -Math.PI / 2;
const r2 = (v: number): number => Math.round(v * 100) / 100;
const ONLY = (process.env.SPRINT16C ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const want = (name: string): boolean => ONLY.length === 0 || ONLY.includes(name);
type Arm = "line" | "packet" | "fix";
const ARMS = (process.env.SPRINT16C_ARMS ?? "line,fix").split(",").map((s) => s.trim()) as Arm[];
const REPS = Number(process.env.SPRINT16C_REPS ?? 2);

function setArm(arm: Arm): void {
  sprintPacketKnobs.on = arm !== "line";
  sprintPacketKnobs.food = arm === "fix";
}

/** The runway (food100): stone 3 wide, 130 long east, barrier round it. */
const R = { x: 8400, y: 200, z: 8300 };
/** The basin (swim): 13 across, water 8 deep over stone. */
const W = { x: 8400, y: 150, z: 8400 };

// ---- What was sent and what the server said of the bot's own entity -----------------------------------------------------
const seen = { sent: [] as string[], flags: [] as Array<{ t: number; v: number }>, poses: [] as Array<{ t: number; v: string }>, forced: 0, sounds: [] as Array<{ t: number; name: string }> };
function clearSeen(): void {
  seen.sent = [];
  seen.flags = [];
  seen.poses = [];
  seen.forced = 0;
  seen.sounds = [];
}
function watch(): void {
  const bot = arena.bot;
  const client = bot._client as unknown as { write: (name: string, params: Record<string, unknown>) => void; on: (e: string, f: (p: never) => void) => void };
  const write = client.write.bind(client);
  client.write = (name, params) => {
    if (name === "entity_action") seen.sent.push(String(params.actionId));
    write(name, params);
  };
  client.on("entity_metadata", (p: { entityId: number; metadata: Array<{ key: number; value: unknown }> }) => {
    if (p.entityId !== bot.entity?.id) return;
    for (const m of p.metadata) {
      if (m.key === 0) seen.flags.push({ t: Date.now(), v: Number(m.value) | 0 });
      if (m.key === 6) seen.poses.push({ t: Date.now(), v: String(m.value) });
    }
  });
  client.on("sound_effect", (p: { sound?: never; soundId?: number }) => {
    const name = soundName(bot, p.sound, p.soundId) ?? "";
    if (/attack/.test(name)) seen.sounds.push({ t: Date.now(), name: name.replace(/^minecraft:entity\.player\.attack\./, "").replace(/^entity\.player\.attack\./, "") });
  });
  bot.on("forcedMove", () => {
    seen.forced++;
  });
}
const sprintFlagSeen = (): boolean => seen.flags.some((f) => (f.v & 0x08) !== 0);
const lastFlags = (): number => seen.flags[seen.flags.length - 1]?.v ?? 0;
const startsSent = (): number => seen.sent.filter((s) => s === "start_sprinting" || s === "3").length;

before(async () => {
  arena = await openArena("Sprint16c");
  watch();
});

after(async () => {
  sprintPacketKnobs.on = true;
  sprintPacketKnobs.food = true;
  arena?.bot.clearControlStates();
  await h.run(`forceload remove ${R.x - 3} ${R.z - 2} ${R.x + 131} ${R.z + 2}`).catch(() => undefined);
  await h.run(`forceload remove ${W.x - 8} ${W.z - 8} ${W.x + 8} ${W.z + 8}`).catch(() => undefined);
  await arena?.close();
});

async function serverPos(selector = "{bot}"): Promise<{ x: number; y: number; z: number }> {
  const out = await arena.cmd(`data get entity ${selector} Pos`);
  const m = /\[(-?[\d.E-]+)d, (-?[\d.E-]+)d, (-?[\d.E-]+)d\]/.exec(out);
  if (!m) throw new Error(`no position in "${out}"`);
  return { x: Number(m[1]), y: Number(m[2]), z: Number(m[3]) };
}

async function dataNumber(path: string): Promise<number> {
  const out = await arena.cmd(`data get entity {bot} ${path}`);
  const m = /data: (-?[\d.E-]+)[a-z]?$/.exec(out.trim());
  if (!m) throw new Error(`no ${path} in "${out}"`);
  return Number(m[1]);
}

/** Food, saturation and exhaustion as the server has them. */
async function foodState(): Promise<{ food: number; sat: number; exh: number }> {
  return { food: await dataNumber("foodLevel"), sat: await dataNumber("foodSaturationLevel"), exh: await dataNumber("foodExhaustionLevel") };
}
/** The exhaustion the server took between two readings (4 a point of saturation or food). */
const exhaustion = (a: { food: number; sat: number; exh: number }, b: { food: number; sat: number; exh: number }): number => 4 * (a.food + a.sat - b.food - b.sat) + (b.exh - a.exh);

/** The bot at the arena's west end facing east, the keys let go, the arm set. */
async function start(arm: Arm, kit: string[] = []): Promise<void> {
  setArm(arm);
  const bot = arena.bot;
  bot.clearControlStates();
  if (usingItem(bot)) bot.deactivateItem();
  await arena.reset();
  for (const c of kit) await arena.cmd(c);
  const o = arena.origin;
  await arena.cmd(`execute in minecraft:overworld run tp {bot} ${o.x - 10.5} ${o.y} ${o.z + 0.5} -90 0`);
  await eventually(() => bot.entity.position.x < o.x - 9.5 && bot.entity.onGround, "the bot at the west end", 8000);
  await bot.look(EAST, 0, true);
  await sleep(400);
  clearSeen();
}

/** The speed east over `ms` after `settleMs`, the client's and the server's, in blocks a second. */
async function speed(settleMs = 700, ms = 1200): Promise<{ client: number; server: number }> {
  await sleep(settleMs);
  const c0 = arena.bot.entity.position.x;
  const s0 = (await serverPos()).x;
  const t0 = Date.now();
  await sleep(ms);
  const c1 = arena.bot.entity.position.x;
  const s1 = (await serverPos()).x;
  const secs = (Date.now() - t0) / 1000;
  return { client: r2((c1 - c0) / secs), server: r2((s1 - s0) / secs) };
}

/** After the keys are let go: how far the client's position is from the server's. */
async function gap(): Promise<number> {
  await sleep(600);
  const s = await serverPos();
  const c = arena.bot.entity.position;
  return r2(Math.hypot(s.x - c.x, s.y - c.y, s.z - c.z));
}

/** Food down to 6 or less with the hunger effect (fast while above 9, then slowly), the effect cleared. */
async function lowerFood(): Promise<void> {
  const bot = arena.bot;
  await arena.cmd("effect give {bot} minecraft:hunger 60 255 true");
  await eventually(() => bot.food <= 9, "food 9 or less", 30000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await arena.cmd("effect give {bot} minecraft:hunger 60 40 true");
  await eventually(() => bot.food <= 6, "food 6 or less", 30000);
  await arena.cmd("effect clear {bot} minecraft:hunger");
  await sleep(300);
}

for (const arm of ARMS) {
  test(`16c flag (${arm}): a sprint on flat stone, what the server believes`, { skip: !want("flag") }, async () => {
    await start(arm);
    const bot = arena.bot;
    bot.setControlState("forward", true);
    bot.setControlState("sprint", true);
    const v = await speed();
    const during = lastFlags();
    bot.setControlState("sprint", false);
    bot.setControlState("forward", false);
    const g = await gap();
    console.log(
      `MEASURE flag arm=${arm} sent=[${seen.sent.join(",")}] serverSprint=${sprintFlagSeen()} flagsDuring=0x${during.toString(16)} flagsAfter=0x${lastFlags().toString(16)} client=${v.client} server=${v.server} gap=${g} forced=${seen.forced}`
    );
    assert.equal(seen.forced, 0, "no correction");
    assert.ok(Math.abs(v.client - 5.61) < 0.35 && Math.abs(v.server - 5.61) < 0.45, `sprint speeds ${JSON.stringify(v)}`);
    if (arm === "line") assert.equal(sprintFlagSeen(), false, "the line: the server never sprints");
    else {
      assert.ok((during & 0x08) !== 0, "the server's flag set while sprinting");
      assert.equal(lastFlags() & 0x08, 0, "and cleared at the stop");
    }
  });

  test(`16c jump (${arm}): sprint-jumps east, client and server agree`, { skip: !want("jump") }, async () => {
    await start(arm);
    const bot = arena.bot;
    const f0 = await foodState();
    let jumps = 0;
    let wasOn = true;
    const tick = (): void => {
      if (wasOn && !bot.entity.onGround) jumps++;
      wasOn = bot.entity.onGround;
    };
    bot.on("physicsTick", tick);
    bot.setControlState("forward", true);
    bot.setControlState("sprint", true);
    bot.setControlState("jump", true);
    const x0 = bot.entity.position.x;
    const v = await speed(400, 1600);
    for (const k of ["jump", "sprint", "forward"] as const) bot.setControlState(k, false);
    bot.removeListener("physicsTick", tick);
    const g = await gap();
    const f1 = await foodState();
    console.log(
      `MEASURE jump arm=${arm} jumps=${jumps} metres=${r2(bot.entity.position.x - x0)} client=${v.client} server=${v.server} gap=${g} forced=${seen.forced} serverSprint=${sprintFlagSeen()} exhaustion=${r2(exhaustion(f0, f1))}`
    );
    assert.equal(seen.forced, 0, "no correction");
    assert.ok(g < 0.1, `client and server at one place (${g})`);
  });
}

for (const arm of [...new Set<Arm>([...ARMS, "packet"])]) {
  test(`16c food6 (${arm}): no sprint with food 6 or less, begun over 6 with the key held`, { skip: !want("food6") }, async () => {
    await start(arm);
    const bot = arena.bot;
    await lowerFood();
    clearSeen();
    const food = bot.food;
    bot.setControlState("forward", true);
    bot.setControlState("sprint", true);
    const low = await speed(700, 1000);
    const lowSent = seen.sent.slice();
    const lowFlag = sprintFlagSeen();
    const lowOn = sprintOn(bot);
    await arena.cmd("effect give {bot} minecraft:saturation 1 0 true");
    await eventually(() => bot.food > 6, "food over 6", 5000);
    // Back to the west end along the box: the run would reach the wall.
    bot.setControlState("forward", false);
    await arena.cmd(`execute in minecraft:overworld run tp {bot} ${arena.origin.x - 10.5} ${arena.origin.y} ${arena.origin.z + 0.5} -90 0`);
    await eventually(() => bot.entity.position.x < arena.origin.x - 9.5, "back at the west end", 5000);
    await bot.look(EAST, 0, true);
    bot.setControlState("forward", true);
    const fed = await speed(700, 1000);
    const fedFlag = (lastFlags() & 0x08) !== 0;
    bot.setControlState("sprint", false);
    bot.setControlState("forward", false);
    console.log(
      `MEASURE food6 arm=${arm} food=${food} low: client=${low.client} server=${low.server} sent=[${lowSent.join(",")}] serverSprint=${lowFlag} physicsSprint=${lowOn}; fed (food ${bot.food}): client=${fed.client} server=${fed.server} serverSprintNow=${fedFlag} sent=[${seen.sent.join(",")}] forced=${seen.forced}`
    );
    assert.ok(food <= 6);
    if (arm === "fix") {
      assert.ok(Math.abs(low.client - 4.32) < 0.3, `a walk at food ${food}: ${low.client}`);
      assert.equal(lowSent.length, 0, "nothing told at food 6");
      assert.ok(Math.abs(fed.client - 5.61) < 0.35 && fedFlag, `the sprint begun over 6: ${fed.client}, flag ${fedFlag}`);
    } else {
      assert.ok(Math.abs(low.client - 5.61) < 0.35, `the physics sprints at food ${food}: ${low.client}`);
      assert.equal(lowFlag, arm === "packet", "the server told only by the names");
    }
  });
}

test("16c shield (fix): the sprint pressed under the shield is told at its lowering", { skip: !want("shield") }, async () => {
  await start("fix", ["item replace entity {bot} weapon.offhand with minecraft:shield"]);
  const bot = arena.bot;
  await eventually(() => bot.inventory.slots[45]?.name === "shield", "the shield in the off hand", 5000);
  bot.activateItem(true);
  bot.setControlState("forward", true);
  bot.setControlState("sprint", true);
  await sleep(800);
  const under = seen.sent.slice();
  const flagUnder = sprintFlagSeen();
  bot.deactivateItem();
  await sleep(800);
  const lowered = (lastFlags() & 0x08) !== 0;
  bot.setControlState("sprint", false);
  bot.setControlState("forward", false);
  console.log(`MEASURE shield under=[${under.join(",")}] serverSprintUnder=${flagUnder} afterLowering=[${seen.sent.join(",")}] serverSprint=${lowered}`);
  assert.equal(under.length, 0, "nothing told under the shield");
  assert.equal(flagUnder, false);
  assert.ok(lowered, "the server sprints after the lowering");
});

// ---- The knockback of the bot's hits ------------------------------------------------------------------------------------
for (const [arm, mode] of [["line", "sprint"], ["fix", "walk"], ["fix", "sprint"]] as Array<[Arm, "walk" | "sprint"]>) {
  if (!ARMS.includes(arm)) continue;
  test(`16c knock (${arm}, ${mode}): a hit on arrival at a zombie that cannot walk`, { skip: !want("knock") }, async () => {
    const results: string[] = [];
    for (let rep = 0; rep < REPS; rep++) {
      await start(arm, ["item replace entity {bot} weapon.mainhand with minecraft:stone_sword", "time set midnight"]);
      const bot = arena.bot;
      const o = arena.origin;
      await h.run(
        `summon minecraft:zombie ${o.x + 2.5} ${o.y} ${o.z + 0.5} {IsBaby:0b,PersistenceRequired:1b,CanPickUpLoot:0b,Health:100f,attributes:[{id:"minecraft:movement_speed",base:0.0},{id:"minecraft:max_health",base:100.0}]}`
      );
      let zombie: Entity | undefined;
      await eventually(() => (zombie = Object.values(bot.entities).find((e) => e.name === "zombie")) !== undefined, "the zombie seen", 5000);
      await sleep(1200);
      clearSeen();
      const z = zombie as Entity;
      bot.setControlState("forward", true);
      if (mode === "sprint") bot.setControlState("sprint", true);
      const t0 = Date.now();
      await eventually(() => Math.abs(z.position.x - bot.entity.position.x) <= 2.6, "at the zombie", 8000);
      const before = z.position.x;
      const botSpeed = r2(Math.hypot(bot.entity.velocity.x, bot.entity.velocity.z) * 20);
      const flagsAtHit = lastFlags();
      bot.attack(z);
      bot.setControlState("sprint", false);
      bot.setControlState("forward", false);
      const hitAt = Date.now();
      await sleep(1500);
      const moved = r2(z.position.x - before);
      const serverZ = await serverPos("@e[type=minecraft:zombie,limit=1,sort=nearest]").catch(() => null);
      const sounds = seen.sounds.filter((s) => s.t >= hitAt - 100).map((s) => s.name);
      const flagsAfter = seen.flags.filter((f) => f.t >= hitAt).map((f) => `0x${f.v.toString(16)}`);
      results.push(`rep${rep + 1}: moved=${moved} serverX=${serverZ ? r2(serverZ.x - (o.x + 2.5)) : "?"} run=${((hitAt - t0) / 1000).toFixed(1)}s botSpeed=${botSpeed} flagsAtHit=0x${flagsAtHit.toString(16)} sounds=${sounds.join("+") || "none"} flagsAfter=${flagsAfter.join(",") || "-"}`);
      console.log(`MEASURE knock arm=${arm} mode=${mode} ${results[results.length - 1]}`);
    }
    assert.equal(results.length, REPS);
  });
}

// ---- Under water --------------------------------------------------------------------------------------------------------
async function basin(): Promise<void> {
  await h.run(`forceload add ${W.x - 8} ${W.z - 8} ${W.x + 8} ${W.z + 8}`);
  await h.fill({ x: W.x - 7, y: W.y - 1, z: W.z - 7 }, { x: W.x + 7, y: W.y + 12, z: W.z + 7 }, "barrier outline");
  await h.fill({ x: W.x - 6, y: W.y, z: W.z - 6 }, { x: W.x + 6, y: W.y, z: W.z + 6 }, "stone");
  await h.fill({ x: W.x - 6, y: W.y + 1, z: W.z - 6 }, { x: W.x + 6, y: W.y + 8, z: W.z + 6 }, "water");
  await h.fill({ x: W.x - 6, y: W.y + 9, z: W.z - 6 }, { x: W.x + 6, y: W.y + 11, z: W.z + 6 }, "air");
}

for (const arm of ARMS) {
  for (const how of ["swim", "held", "rise", "swim6"] as const) {
    const what =
      how === "swim" ? "swim.ts's swim (the sprint, the swimming pose)" : how === "held" ? "the sprint held without the swim" : how === "rise" ? "swim.ts's swim up to the surface, then 2 s there" : "swim.ts's swim with food 6 or less";
    test(`16c swim (${arm}, ${how}): under water east, ${what}`, { skip: !want("swim") }, async () => {
      setArm(arm);
      const bot = arena.bot;
      bot.clearControlStates();
      await arena.reset();
      // A full breath first (the last rep ended under water: +4 ticks of air a tick in the air).
      await eventually(() => (bot.oxygenLevel ?? 20) >= 20, "a full breath", 10000);
      if (how === "swim6") await lowerFood();
      await basin();
      await arena.cmd(`execute in minecraft:overworld run tp {bot} ${W.x - 4.5} ${W.y + 1} ${W.z + 0.5} -90 0`);
      await eventually(() => Math.abs(bot.entity.position.x - (W.x - 4.5)) < 0.4 && bot.entity.position.y < W.y + 2, "the bot on the basin's floor", 8000);
      await sleep(1500);
      clearSeen();
      const airStart = bot.oxygenLevel ?? 20;
      let air = 20;
      let swimTicks = 0;
      let ticks = 0;
      const tick = (): void => {
        ticks++;
        if (isSwimming(bot)) swimTicks++;
        air = Math.min(air, bot.oxygenLevel ?? 20);
      };
      bot.on("physicsTick", tick);
      const target = how === "rise" ? { x: W.x + 5.5, y: W.y + 8.2, z: W.z + 0.5 } : { x: W.x + 5.5, y: W.y + 2, z: W.z + 0.5 };
      const t0 = Date.now();
      let surface = "";
      try {
        if (how === "held") {
          await bot.look(EAST, 0, true);
          bot.setControlState("forward", true);
          bot.setControlState("sprint", true);
        }
        while (Date.now() - t0 < 6000 && Math.abs(target.x - bot.entity.position.x) > 1.3) {
          if (how !== "held") await swimToward(bot, target);
          await sleep(50);
        }
        if (how === "rise") {
          // At the surface: swimToward holds the bot there (jump up, the sprint let go with the eyes out) for 2 s.
          const t1 = Date.now();
          const air1 = bot.oxygenLevel ?? 20;
          while (Date.now() - t1 < 2000) {
            await swimToward(bot, target);
            await sleep(50);
          }
          surface = ` atSurface: y=${r2(bot.entity.position.y)} air ${air1}->${bot.oxygenLevel} clientSprint=${sprintOn(bot)} serverFlags=0x${lastFlags().toString(16)} pose=${seen.poses[seen.poses.length - 1]?.v ?? "-"}`;
        }
      } finally {
        for (const k of ["forward", "sprint", "jump", "sneak"] as const) bot.setControlState(k, false);
        bot.removeListener("physicsTick", tick);
      }
      const secs = (Date.now() - t0) / 1000;
      const g = await gap();
      const poses = [...new Set(seen.poses.map((p) => p.v))].join("/") || "-";
      const swimFlag = seen.flags.some((f) => (f.v & 0x10) !== 0);
      console.log(
        `MEASURE swim arm=${arm} how=${how} food=${bot.food} secs=${secs.toFixed(1)} metres=${r2(bot.entity.position.x - (W.x - 4.5))} clientSwimming=${ticks ? Math.round((100 * swimTicks) / ticks) : 0}% serverSprint=${sprintFlagSeen()} serverSwimFlag=${swimFlag} poses=${poses} sent=[${seen.sent.join(",")}] forced=${seen.forced} gap=${g} air ${airStart} lowest ${air}${surface}`
      );
      assert.equal(seen.forced, 0, "no correction");
    });
  }
}

// ---- The food over 100 blocks ---------------------------------------------------------------------------------------------
async function runway(): Promise<void> {
  await h.run(`forceload add ${R.x - 3} ${R.z - 2} ${R.x + 131} ${R.z + 2}`);
  await h.fill({ x: R.x - 3, y: R.y - 2, z: R.z - 2 }, { x: R.x + 131, y: R.y + 4, z: R.z + 2 }, "barrier outline");
  await h.fill({ x: R.x - 2, y: R.y, z: R.z - 1 }, { x: R.x + 130, y: R.y + 3, z: R.z + 1 }, "air");
  await h.fill({ x: R.x - 2, y: R.y - 1, z: R.z - 1 }, { x: R.x + 130, y: R.y - 1, z: R.z + 1 }, "stone");
}

for (const arm of ARMS) {
  for (const mode of ["walk", "sprint", "sprintjump"] as const) {
    if (mode === "walk" && arm !== ARMS[0]) continue;
    test(`16c food100 (${arm}, ${mode}): the food points of 100 blocks`, { skip: !want("food100") }, async () => {
      const bot = arena.bot;
      const lines: string[] = [];
      for (let rep = 0; rep < REPS; rep++) {
        setArm(arm);
        bot.clearControlStates();
        await arena.reset();
        await runway();
        await arena.cmd(`execute in minecraft:overworld run tp {bot} ${R.x - 1.5} ${R.y} ${R.z + 0.5} -90 0`);
        await eventually(() => Math.abs(bot.entity.position.x - (R.x - 1.5)) < 0.3 && bot.entity.onGround, "the bot at the runway's start", 8000);
        await arena.cmd("effect give {bot} minecraft:saturation 1 10 true");
        await sleep(1500);
        await bot.look(EAST, 0, true);
        clearSeen();
        const f0 = await foodState();
        const x0 = bot.entity.position.x;
        const t0 = Date.now();
        bot.setControlState("forward", true);
        if (mode !== "walk") bot.setControlState("sprint", true);
        if (mode === "sprintjump") bot.setControlState("jump", true);
        await eventually(() => bot.entity.position.x >= x0 + 100, "100 blocks", 40000);
        for (const k of ["jump", "sprint", "forward"] as const) bot.setControlState(k, false);
        const secs = (Date.now() - t0) / 1000;
        await sleep(1200);
        const f1 = await foodState();
        const e = exhaustion(f0, f1);
        const metres = bot.entity.position.x - x0;
        lines.push(`metres=${r2(metres)} secs=${secs.toFixed(1)} exhaustion=${r2(e)} pointsPer100=${r2((e / 4) * (100 / metres))} food ${f0.food}/${r2(f0.sat)} -> ${f1.food}/${r2(f1.sat)} serverSprint=${sprintFlagSeen()} forced=${seen.forced}`);
        console.log(`MEASURE food100 arm=${arm} mode=${mode} rep${rep + 1}: ${lines[lines.length - 1]}`);
      }
      assert.equal(lines.length, REPS);
    });
  }
}
