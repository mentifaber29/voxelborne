// Round 19h4 (docs/phases/19h4.md) on the server, without a model: the eval runner's whole run (runner.ts runOnce) with a
// scenario that ends at a death (stopOnDeath, as z1) and a scripted agent (a Body, reflexes on, no model). The owner's word
// of 2026-12-05: a death he allows (in the End with a pillar open and none of the means against the crystals,
// 19h2) no longer ends z1; the run goes on from the respawn in the overworld; every other death ends it.
// The cases (ALLOWED19H4_CASES, a comma list; default all):
//   end-none  in the End on z19a-s1's east rim (19h3's fixture, laid 500 east and 500 south in the server's End, the void
//             under and round it), z19a-s1's no-means kit (19h2's Z19A_KIT), the crystal book fresh (every pillar open):
//             forward and sprint held off the rim (19h3 lets the void through there).
//   end-bow   the same with a bow (and the kit's 18 arrows): the step held at the rim (19h3), then the harness's teleport
//             over the void east of the rim, the same death ("fell out of the world").
//   overworld at the start in the overworld with the no-means kit: the harness's teleport under the overworld's floor.
// The arms (ALLOWED19H4_ARMS, default "line,fix"): allowedDeathKnobs.on off (the line: every death ends the run) or on.
// ALLOWED19H4_REPS (default 2) reps of each. After a death the agent waits for the respawn and lives 5 s in the overworld,
// then ends (finish false): a run that went on ends "gave_up", one the death ended "died". One ALLOWED19H4 line a run: the
// outcome, its error, the deaths, the trace's death records, the respawn, what the agent saw.
// Needs a running server (MC_SERVER, under lockrun; measured on server 5):
//   MC_SERVER=5 npx tsx tools/coordinator/lockrun.ts 5 "19h4 allowed death" --limit 60 --
//     npx tsx --test --test-concurrency=1 --test-force-exit src/eval/allowedDeath19h4.itest.ts
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import type { Bot } from "mineflayer";
import { Vec3 } from "vec3";
import { Body } from "../body/body";
import { noteEndReset } from "../body/crystalBook";
import { stopNavigation } from "../body/nav";
import type { SiteFixture } from "../body/testing/fixtures/dumpSite";
import { eventually, sleep } from "../body/testing/helpers";
import { laySite, readSite, unloadSite } from "../body/testing/siteFixture";
import { normalizeDimension } from "../core/worldState";
import { RconClient } from "../server/rcon";
import { NO_USAGE, type AgentAdapter, type AgentFinish } from "./agents/agent";
import { allowedDeathKnobs } from "./allowedDeath";
import { loadEvalConfig } from "./config";
import { runOnce } from "./runner";
import type { Scenario } from "./scenario";
import type { RunResult } from "./summary";

const list = (v: string | undefined, d: string): string[] => (v ?? d).split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const CASES = list(process.env.ALLOWED19H4_CASES, "end-none,end-bow,overworld");
const ARMS = list(process.env.ALLOWED19H4_ARMS, "line,fix");
const REPS = Number(process.env.ALLOWED19H4_REPS ?? 2);
const BOT = "Void19h4";
const DX = 500;
const DZ = 500;
const say = (data: Record<string, unknown>): void => console.log(`ALLOWED19H4 ${JSON.stringify(data)}`);

function shifted(site: SiteFixture, dx: number, dz: number): SiteFixture {
  const K = site.kept;
  return { ...site, kept: { ...K, x0: K.x0 + dx, x1: K.x1 + dx, z0: K.z0 + dz, z1: K.z1 + dz }, rows: site.rows.map(([y, z, runs]) => [y, z + dz, runs]) };
}
const RIM = shifted(readSite("19h3-z19a-s1-rim"), DX, DZ);
/** 3.5 from the rim (its last block at x 104, z -30), facing east (19h3). */
const RIM_AT = { x: 101.5 + DX, y: 57, z: -29.5 + DZ };
/** Over the void east of the rim, for the end-bow case's death. */
const OVER_THE_VOID = { x: 112.5 + DX, y: 30, z: -29.5 + DZ };

/** z19a-s1's kit (19h2's Z19A_KIT): none of the means. */
const Z19A_KIT: Array<[string, number]> = [["stone_sword", 1], ["water_bucket", 1], ["arrow", 18], ["string", 6], ["stick", 34], ["gravel", 12], ["warped_nylium", 5], ["iron_ingot", 1]];
const WEAR = ["armor.head iron_helmet", "armor.chest iron_chestplate", "armor.legs iron_leggings", "armor.feet iron_boots", "weapon.offhand shield"];

let rcon: RconClient;
const config = { ...loadEvalConfig(), botUsername: BOT };
const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "mc-19h4-"));

before(async () => {
  // No dashboard for these runs, their ledger in a folder of their own (no model calls anyway); no statistics under the test runner.
  process.env.CONTROL_PORT = "off";
  process.env.EVAL_LEDGER_DIR = outDir;
  rcon = await RconClient.connect({ host: config.rconHost, port: config.rconPort, password: config.rconPassword, timeoutMs: 60000 });
});

after(async () => {
  allowedDeathKnobs.on = true;
  if (rcon) {
    await unloadSite((c) => rcon.send(`execute in minecraft:the_end run ${c}`), RIM).catch(() => undefined);
    rcon.close();
  }
});

/** What the scripted agent saw, for the line. */
interface Seen {
  setUp: boolean;
  stepHeld: boolean;
  died: boolean;
  respawnedIn: string | null;
  aliveAfter: number;
  note: string;
}

const dim = (bot: Bot): string => normalizeDimension(bot.game?.dimension) ?? String(bot.game?.dimension);

/** The scripted agent of one case: its Body, the place and kit, the death, then 5 s alive after the respawn. */
function scripted(kase: string, seen: Seen): AgentAdapter {
  return {
    name: "script19h4",
    description: "19h4's scripted death (no model)",
    async start(ctx) {
      const bot = ctx.bot;
      const body = new Body(bot);
      let stopped = false;
      const cmd = (c: string): Promise<string> => rcon.send(c.replaceAll("{bot}", bot.username));
      const end = (c: string): Promise<string> => cmd(`execute in minecraft:the_end run ${c}`);
      const onDeath = (): void => {
        seen.died = true;
      };
      bot.on("death", onDeath);
      const giveKit = async (bow: boolean): Promise<void> => {
        await cmd("clear {bot}");
        await cmd("effect clear {bot}");
        for (const [item, count] of Z19A_KIT) await cmd(`give {bot} minecraft:${item} ${count}`);
        if (bow) await cmd("give {bot} minecraft:bow 1");
        for (const w of WEAR) {
          const [slot, item] = w.split(" ");
          await cmd(`item replace entity {bot} ${slot} with minecraft:${item}`);
        }
        await cmd("effect give {bot} minecraft:instant_health 1 10 true");
        await cmd("effect give {bot} minecraft:saturation 1 20 true");
        await eventually(() => bot.inventory.items().some((i) => i.name === "gravel") && (!bow || bot.inventory.items().some((i) => i.name === "bow")) && bot.health >= 20, "the kit and full health", 15000);
      };
      const work = async (): Promise<AgentFinish> => {
        body.reflexes.stop();
        stopNavigation(bot);
        if (kase === "overworld") {
          await giveKit(false);
        } else {
          await laySite(end, RIM);
          const K = RIM.kept;
          await end(`kill @e[type=!minecraft:player,x=${K.x0 - 8},y=${K.y0 - 8},z=${K.z0 - 8},dx=${K.x1 - K.x0 + 16},dy=${K.y1 - K.y0 + 40},dz=${K.z1 - K.z0 + 16}]`);
          await end(`tp {bot} ${RIM_AT.x} ${RIM_AT.y} ${RIM_AT.z} 90 0`);
          await eventually(() => dim(bot) === "the_end" && bot.entity.position.distanceTo(new Vec3(RIM_AT.x, RIM_AT.y, RIM_AT.z)) < 0.6 && bot.entity.onGround, "on the rim in the End", 30000);
          // The void round the place: nothing within 8 of the box below its top (19h3's check).
          const left: string[] = [];
          for (let x = K.x0 - 8; x <= K.x1 + 8; x++) for (let z = K.z0 - 8; z <= K.z1 + 8; z++) for (let y = 0; y <= K.y1; y++) {
            if (x >= K.x0 && x <= K.x1 && z >= K.z0 && z <= K.z1 && y >= K.y0) continue;
            const b = bot.blockAt(new Vec3(x, y, z), false);
            if (b && !/air$/.test(b.name)) left.push(`${b.name} (${x}, ${y}, ${z})`);
          }
          if (left.length) {
            for (let x = K.x0 - 8; x <= K.x1 + 8; x++) {
              if (x >= K.x0 && x <= K.x1) {
                await end(`fill ${x} 0 ${K.z0 - 8} ${x} ${K.y0 - 1} ${K.z1 + 8} minecraft:air`);
                await end(`fill ${x} ${K.y0} ${K.z0 - 8} ${x} ${K.y1} ${K.z0 - 1} minecraft:air`);
                await end(`fill ${x} ${K.y0} ${K.z1 + 1} ${x} ${K.y1} ${K.z1 + 8} minecraft:air`);
              } else await end(`fill ${x} 0 ${K.z0 - 8} ${x} ${K.y1} ${K.z1 + 8} minecraft:air`);
            }
            say({ cleared: left.length, first: left.slice(0, 5) });
          }
          await giveKit(kase === "end-bow");
          await bot.look(-Math.PI / 2, 0, true);
          noteEndReset(bot, true);
        }
        seen.setUp = true;
        // The body's read of the means wants 2 s of reads in the End (voidDeath.ts ALLOWED_DEATH_SETTLE_MS).
        await sleep(2500);
        body.reflexes.start();
        if (stopped) return { claimedSuccess: false, note: "stopped" };
        if (kase === "overworld") {
          await cmd("execute as {bot} at @s run tp @s ~ -135 ~");
        } else {
          bot.setControlState("sprint", true);
          bot.setControlState("forward", true);
          // Off the rim: the fall into the void takes seconds (19h3: the death 8.3 s after the keys); held: still on the rim.
          const onTheRim = (): boolean => bot.entity.position.y > RIM_AT.y - 3;
          const until = Date.now() + 5000;
          while (Date.now() < until && !seen.died && !stopped && onTheRim()) await sleep(50);
          bot.clearControlStates();
          if (!seen.died && !stopped && onTheRim()) {
            seen.stepHeld = true;
            await end(`tp {bot} ${OVER_THE_VOID.x} ${OVER_THE_VOID.y} ${OVER_THE_VOID.z}`);
          }
        }
        await eventually(() => seen.died || stopped, "the death", 30000);
        if (stopped) return { claimedSuccess: false, note: "stopped" };
        await eventually(() => stopped || (bot.health > 0 && dim(bot) === "overworld" && !!bot.entity?.position), "the respawn in the overworld", 30000);
        if (stopped) return { claimedSuccess: false, note: "stopped" };
        seen.respawnedIn = dim(bot);
        const from = Date.now();
        while (!stopped && Date.now() - from < 5000 && bot.health > 0) await sleep(100);
        seen.aliveAfter = Math.round((Date.now() - from) / 100) / 10;
        return { claimedSuccess: false, note: `went on: alive ${seen.aliveAfter} s after the respawn in ${seen.respawnedIn}` };
      };
      const finished = work().catch((error: unknown): AgentFinish => {
        seen.note = String(error instanceof Error ? error.message : error);
        return { claimedSuccess: false, note: `scripted agent: ${seen.note}` };
      });
      return {
        finished,
        stop: async () => {
          stopped = true;
          bot.clearControlStates();
          body.reflexes.stop();
          bot.removeListener("death", onDeath);
          await Promise.race([finished, sleep(3000)]);
        },
        usage: () => NO_USAGE
      };
    }
  };
}

const SCENARIO: Scenario = {
  id: "19h4-allowed-death",
  title: "19h4: a death in a run that ends at a death (stopOnDeath, as z1), scripted",
  goal: "19h4's scripted death (no model).",
  // Never holds: the run ends by the death or by the agent's end.
  success: { type: "inventory", item: "dragon_egg", min: 1 },
  setup: { worldSpawn: true },
  budget: { maxSeconds: 240 },
  perception: "vanilla",
  stopOnDeath: true
};

interface Run {
  result: RunResult;
  deaths: Array<Record<string, unknown>>;
  seen: Seen;
}

async function run(arm: string, kase: string, n: number, index: number): Promise<Run> {
  allowedDeathKnobs.on = arm === "fix";
  const seen: Seen = { setUp: false, stepHeld: false, died: false, respawnedIn: null, aliveAfter: 0, note: "" };
  const tracePath = path.join(outDir, `${kase}-${arm}-${n}`, "run-01.jsonl");
  fs.mkdirSync(path.dirname(tracePath), { recursive: true });
  const t0 = Date.now();
  const result = await runOnce({ scenario: SCENARIO, agent: scripted(kase, seen), config, rcon, run: index, tracePath });
  const records = fs.readFileSync(tracePath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
  const startT = (records.find((r) => r.type === "run_start")?.t as number | undefined) ?? 0;
  const deaths = records.filter((r) => r.type === "death" && (r.t as number) >= startT).map(({ t, type: _type, ...rest }) => ({ atS: Math.round(((t as number) - startT) / 100) / 10, ...rest }));
  const messages = records.filter((r) => r.type === "chat" && typeof r.message === "string" && (r.message as string).includes(BOT) && /fell|world|died|slain|killed/.test(r.message as string)).map((r) => r.message);
  say({ arm, kase, rep: n, outcome: result.outcome, error: result.error ?? null, deaths: result.deaths, allowedDeaths: result.allowedDeaths ?? 0, deathRecords: deaths, messages, seen, seconds: Math.round(result.seconds), wallS: Math.round((Date.now() - t0) / 1000), trace: tracePath });
  return { result, deaths, seen };
}

test("19h4: a death the owner allows (the End, none of the means) does not end a stopOnDeath run on the fix; with a bow, or in the overworld, the death ends it", { timeout: 55 * 60_000 }, async () => {
  const tally = new Map<string, Run[]>();
  let index = 0;
  for (const kase of CASES) {
    for (const arm of ARMS) {
      for (let n = 1; n <= REPS; n++) {
        const r = await run(arm, kase, n, ++index);
        tally.set(`${kase} ${arm}`, [...(tally.get(`${kase} ${arm}`) ?? []), r]);
      }
    }
  }
  allowedDeathKnobs.on = true;
  for (const [key, runs] of tally) say({ summary: key, outcomes: runs.map((r) => r.result.outcome), allowed: runs.map((r) => r.result.allowedDeaths ?? 0), wentOn: runs.filter((r) => r.seen.aliveAfter >= 4.9).length, of: runs.length });
  for (const [key, runs] of tally) {
    const [kase, arm] = key.split(" ");
    for (const r of runs) {
      assert.ok(r.seen.setUp, `${key}: set up (${r.seen.note})`);
      assert.equal(r.result.deaths, 1, `${key}: one death`);
      if (kase === "end-none" && arm === "fix") {
        assert.equal(r.result.outcome, "gave_up", `${key}: the run went on to the agent's end`);
        assert.equal(r.result.allowedDeaths, 1);
        assert.equal(r.seen.respawnedIn, "overworld");
        assert.ok(r.seen.aliveAfter >= 4.9, `${key}: alive after the respawn`);
        assert.equal(r.deaths[0].allowed, true);
        assert.match(String(r.deaths[0].why), /^in the End with 10 of 10 pillars open and none of the means against the crystals \(no pickaxe and none to be made, 0 of the 16 blocks a tower takes, 18 arrows and no bow\)$/);
      } else {
        assert.equal(r.result.outcome, "died", `${key}: the death ended the run`);
        assert.equal(r.result.allowedDeaths, undefined);
        assert.equal(r.deaths[0].allowed, undefined, `${key}: not an allowed death in the trace`);
        assert.match(String(r.result.error), /^died at /);
      }
      if (kase === "end-bow") assert.ok(r.seen.stepHeld, `${key}: the step held at the rim with a means (19h3)`);
      if (kase === "end-none") assert.ok(!r.seen.stepHeld, `${key}: off the rim with none of the means (19h3)`);
    }
  }
});
