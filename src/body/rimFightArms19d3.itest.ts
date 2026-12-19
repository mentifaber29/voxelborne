// Round 19d3 (docs/phases/19d3.md): any server test file run as it is with the arm of the steps off a rim where even a hoglin's
// blocked blow carries the bot over set first (fightEdge.ts rimFightKnobs: 13d's step back into the cell, the shield fight's step
// to a stand, the window after the hoglins' swings), through 16h's wrapper (centreArms16h.itest.ts: each step into the cell and
// each push of the bot traced), 19d2's (rimStepArms19d2.itest.ts: each 10z step) and 16d's (pushStandArms16d.itest.ts: each
// stand chosen):
//   RIM19D3=line PUSH16D_FILE=rimFence11p.itest RIMFENCE11P=corner,pair npx tsx tools/coordinator/lockrun.ts 8 "19d3 corner" --
//   npx tsx --test --test-concurrency=1 --test-force-exit src/body/rimFightArms19d3.itest.ts
// RIM19D3 "line": 19d2's (both steps with the shield up at a fifth of the pace; rimFightKnobs.middle and .stand off); "fix"
// (default): the round's; "nowin": the round's without the window (rimFightKnobs.window off); "athand": the window over the
// hoglins at hand only (rimFightKnobs.coming off, the first commit's). PUSH16D_FILE: the drill in src/body,
// its own env as it reads it. RIM19D3_LOG: a file the lines go to as well.
// One line a step into the cell (`CENTRE19D3 <arm> {...}`: when, from and to, its time, at the full pace or not) and one a 10z
// step (`STEP19D3 <arm> {...}`: its stand, fast, a raised shield lowered for it, its time, there). One line a test after it
// (`RIM19D3 <arm> {...}`): the steps, the seconds on the ground where the nearest hoglin's (zoglin's) blocked blow carries the bot
// over (11d's reading, rimStepFast), the first time out of that reading after each step's start, and the hoglins' blows that
// hurt there with the shield up or down.
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { afterEach, beforeEach } from "node:test";
import type { Vec3 } from "vec3";
import { COMING_DY } from "./edge";
import { PUSH_MOBS_WITHIN, rimFightKnobs, rimStepFast } from "./fightEdge";
import type { CentreStep } from "./rimFence";
import { usingItem } from "./useSlow";

const arm = (process.env.RIM19D3 ?? "fix").trim();
if (arm !== "line" && arm !== "fix" && arm !== "nowin" && arm !== "athand") throw new Error(`RIM19D3=${arm}: line, fix, nowin or athand`);
Object.assign(rimFightKnobs, { middle: arm !== "line", stand: arm !== "line", window: arm !== "nowin", coming: arm !== "athand" });
console.log(`RIM19D3 ${arm}: ${JSON.stringify(rimFightKnobs)}`);
const LOG = (process.env.RIM19D3_LOG ?? "").trim();
const r2 = (n: number): number => Math.round(n * 100) / 100;

function line(text: string): void {
  console.log(text);
  if (LOG) fs.appendFileSync(LOG, `${text}\n`);
}

type RimBot = {
  entity?: { id: number; position: Vec3; onGround: boolean };
  entities: Record<number, { id: number; name?: string; position?: Vec3; isValid?: boolean }>;
  blockAt(p: Vec3): { name: string; boundingBox: string } | null;
  health: number;
  _client?: EventEmitter;
};

let t0 = Date.now();
let tracked: RimBot | null = null;
const sum = { middle: 0, middleFast: 0, middleMs: 0, stand: 0, standFast: 0, standLowered: 0, pushTicks: 0, hurtsInPush: 0, hurtsInPushUp: 0, hurtsInPushDown: 0, outAfter: [] as Array<number | null> };
/** The steps under way: their start, waiting for the first tick out of the push. */
const waiting: Array<{ t: number; done: boolean }> = [];
let centreStart: { t: number; from: number; fast: boolean; ms: number } | null = null;
const at = (t: number): string => `${((t - t0) / 1000).toFixed(2)}s`;

/** Whether the nearest hoglin (zoglin) at hand's blocked blow carries the bot over from the feet (19d2's reading). */
function inPush(bot: RimBot): boolean {
  const me = bot.entity?.position;
  if (!me) return false;
  const near = Object.values(bot.entities)
    .filter((e) => e !== (bot.entity as unknown) && (e.name === "hoglin" || e.name === "zoglin") && e.position && e.isValid !== false && e.position.distanceTo(me) <= PUSH_MOBS_WITHIN && Math.abs(e.position.y - me.y) <= COMING_DY)
    .sort((a, b) => a.position!.distanceTo(me) - b.position!.distanceTo(me))[0];
  return !!near && rimStepFast((p) => bot.blockAt(p), me, [{ x: near.position!.x, y: near.position!.y, z: near.position!.z, name: near.name }], bot.health, true);
}

function onDamage(p: { entityId: number; sourceCauseId?: number }): void {
  const bot = tracked;
  if (!bot?.entity || p.entityId !== bot.entity.id) return;
  const cause = bot.entities[(p.sourceCauseId ?? 0) - 1];
  if (cause?.name !== "hoglin" && cause?.name !== "zoglin") return;
  if (!inPush(bot)) return;
  sum.hurtsInPush += 1;
  if (usingItem(bot as never)) sum.hurtsInPushUp += 1;
  else sum.hurtsInPushDown += 1;
}

beforeEach(() => {
  t0 = Date.now();
  waiting.length = 0;
  centreStart = null;
  Object.assign(sum, { middle: 0, middleFast: 0, middleMs: 0, stand: 0, standFast: 0, standLowered: 0, pushTicks: 0, hurtsInPush: 0, hurtsInPushUp: 0, hurtsInPushDown: 0, outAfter: [] });
});
afterEach((t) => {
  for (const w of waiting) if (!w.done) sum.outAfter.push(null);
  line(`RIM19D3 ${arm} ${JSON.stringify({ test: t.name.slice(0, 40), ...sum, middleMs: sum.middle ? Math.round(sum.middleMs / sum.middle) : 0, pushSeconds: r2(sum.pushTicks * 0.05) })}`);
});

const emit = EventEmitter.prototype.emit;
EventEmitter.prototype.emit = function (this: EventEmitter, event: string | symbol, ...args: unknown[]): boolean {
  if (event === "physicsTick") {
    const bot = this as unknown as RimBot;
    if (bot.entity && typeof bot.blockAt === "function" && bot._client) {
      if (tracked !== bot) {
        tracked?._client?.removeListener("damage_event", onDamage as never);
        tracked = bot;
        bot._client.on("damage_event", onDamage as never);
      }
      try {
        if (bot.entity.onGround) {
          const pushed = inPush(bot);
          if (pushed) sum.pushTicks += 1;
          else
            for (const w of waiting)
              if (!w.done) {
                w.done = true;
                sum.outAfter.push(Date.now() - w.t);
              }
        }
      } catch {
        // a reading's trouble: not counted
      }
    }
  }
  if (event === "rim_centre") {
    try {
      const c = args[0] as CentreStep;
      const now = Date.now();
      if (c.phase === "start") {
        centreStart = { t: now, from: c.off, fast: c.fast === true, ms: c.ms };
        waiting.push({ t: now, done: false });
      } else if (centreStart) {
        sum.middle += 1;
        if (centreStart.fast) sum.middleFast += 1;
        sum.middleMs += now - centreStart.t;
        line(`CENTRE19D3 ${arm} ${JSON.stringify({ t: at(centreStart.t), from: r2(centreStart.from), to: r2(c.off), took: now - centreStart.t, given: centreStart.ms, fast: centreStart.fast })}`);
        centreStart = null;
      }
    } catch (error) {
      line(`CENTRE19D3 ${arm} unread: ${String(error).slice(0, 200)}`);
    }
  }
  if (event === "push_step") {
    try {
      const s = args[0] as { cell: object; far: boolean; fast: boolean; lowered?: boolean; raisedAfter: number | null; ms: number; there: boolean };
      sum.stand += 1;
      if (s.fast) sum.standFast += 1;
      if (s.lowered) sum.standLowered += 1;
      waiting.push({ t: Date.now() - s.ms, done: false });
      line(`STEP19D3 ${arm} ${JSON.stringify({ t: at(Date.now() - s.ms), ...s })}`);
    } catch (error) {
      line(`STEP19D3 ${arm} unread: ${String(error).slice(0, 200)}`);
    }
  }
  return emit.call(this, event, ...args);
};

// Without a file named (npm run test:body's pass over every file) nothing runs.
if ((process.env.PUSH16D_FILE ?? "").trim()) {
  process.env.CENTRE16H_FILE ||= "rimStepArms19d2.itest";
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./centreArms16h.itest");
} else console.log("RIM19D3: no PUSH16D_FILE, nothing to run");
