// Round 19d6 (docs/phases/19d6.md): any server test file run as it is with the arm of off_the_rim's fence before the first blow set
// first (rimFence.ts rimNoStandKnobs.before: where no stand is within reach and the hoglins coming were seen 7.3 or more off, the
// fence before their first blow), through 19d5's wrapper (rimFencedArms19d5.itest.ts, its arm by RIM19D5, "fix" as built; and
// through it 19d4's, 19d3's, 16h's, 19d2's and 16d's):
//   RIM19D6=line RIM19D5=fix RIM19D4=fix RIM19D3=fix CENTRE16H=fix RIM19D2=fix PUSH16D=fix PUSH16D_FILE=rimFence11p.itest
//   RIMFENCE11P=far,farpair RIMFENCE11P_ASSERT=0 RIMFENCE11P_TREE=line npx tsx tools/coordinator/lockrun.ts 7 "19d6 far" --
//   npx tsx --test --test-concurrency=1 --test-force-exit src/body/rimFirstFenceArms19d6.itest.ts
// RIM19D6 "line": 19d5's (`before` off); "fix" (default): the round's. RIM19D6_LOG: a file the lines go to as well.
// One line a fence's clicks (`FENCE19D6 <arm> {...}`: its start, the reaction it came in, before the first blow or not, the
// blocks planned and placed, why cut, its time with the shield down, the time to the first blow read at its start, the hoglins'
// swings during it), one line a test (`FIRST19D6 <arm> {...}`: off_the_rim's first start and the distance it saw the hoglin at,
// the first hoglin blow, whether a fence was complete before it, the fences, the blows during their clicks; `approach`, the nearest
// hoglin's distance every 0.2 s from when it first moved in until the first blow: its pace in).
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { afterEach, beforeEach } from "node:test";
import { rimNoStandKnobs, type FenceClicks } from "./rimFence";

const arm = (process.env.RIM19D6 ?? "fix").trim();
if (arm !== "line" && arm !== "fix") throw new Error(`RIM19D6=${arm}: line or fix`);
rimNoStandKnobs.before = arm === "fix";
console.log(`RIM19D6 ${arm}: ${JSON.stringify(rimNoStandKnobs)}`);
const LOG = (process.env.RIM19D6_LOG ?? "").trim();

function line(text: string): void {
  console.log(text);
  if (LOG) fs.appendFileSync(LOG, `${text}\n`);
}

let t0 = Date.now();
let reaction: string | null = null;
/** The hoglins' swings seen (ms). */
const swings: number[] = [];
/** off_the_rim's first start: when, and the distance its words name. */
let offStart: { t: number; seen: number | null } | null = null;
/** Each fence's end (ms), its arm's reading. */
const fences: Array<{ end: number; before: boolean; complete: boolean; planned: number; placed: number; cut: string | null; reaction: string | null }> = [];
const at = (t: number): string => `${((t - t0) / 1000).toFixed(2)}s`;
/** The nearest hoglin's distance every 4 physics ticks (0.2 s), from its first move in until the first blow. */
const approach: Array<[string, number]> = [];
let ticks = 0;
let lastD: number | null = null;

beforeEach(() => {
  t0 = Date.now();
  reaction = null;
  swings.length = 0;
  offStart = null;
  fences.length = 0;
  approach.length = 0;
  ticks = 0;
  lastD = null;
});
afterEach((t) => {
  // The first hoglin blow after off_the_rim began (the drills' hoglins swing only at the bot).
  const from = offStart?.t ?? t0;
  const firstBlow = swings.find((s) => s >= from) ?? null;
  const beforeBlow = fences.filter((f) => firstBlow === null || f.end <= firstBlow);
  const summary = {
    test: t.name.slice(0, 40),
    offStart: offStart ? at(offStart.t) : null,
    seen: offStart?.seen ?? null,
    firstBlow: firstBlow === null ? null : at(firstBlow),
    completeBeforeBlow: beforeBlow.some((f) => f.complete),
    placedBeforeBlow: beforeBlow.reduce((n, f) => n + f.placed, 0),
    fences: fences.length,
    before: fences.filter((f) => f.before).length,
    beforeComplete: fences.filter((f) => f.before && f.complete).length,
    beforeCut: fences.filter((f) => f.before && f.cut).map((f) => f.cut),
    approach: approach.map(([s, d]) => `${s} ${d}`).join(" ")
  };
  line(`FIRST19D6 ${arm} ${JSON.stringify(summary)}`);
});

const emit = EventEmitter.prototype.emit;
EventEmitter.prototype.emit = function (this: EventEmitter, event: string | symbol, ...args: unknown[]): boolean {
  try {
    if (event === "entitySwingArm") {
      const e = args[0] as { name?: string } | undefined;
      if (e?.name === "hoglin" || e?.name === "zoglin") swings.push(Date.now());
    } else if (event === "physicsTick" && swings.length === 0 && ++ticks % 4 === 0) {
      const bot = this as unknown as { entity?: { position: { distanceTo(p: unknown): number } }; entities?: Record<number, { name?: string; position?: unknown }> };
      const me = bot.entity?.position;
      const ds = me ? Object.values(bot.entities ?? {}).filter((e) => (e.name === "hoglin" || e.name === "zoglin") && e.position).map((e) => me.distanceTo(e.position)) : [];
      const d = ds.length > 0 ? Math.round(Math.min(...ds) * 100) / 100 : null;
      // From its first move in within 12 (0.05 nearer than the last reading), 40 readings at most.
      if (d !== null && d < 12 && approach.length < 40 && (approach.length > 0 || (lastD !== null && d < lastD - 0.05))) approach.push([at(Date.now()), d]);
      lastD = d;
    } else if (event === "reaction_start") {
      const d = args[0] as { name?: string; why?: string };
      reaction = d?.name ?? null;
      if (reaction === "off_the_rim" && !offStart) {
        const m = /(?:hoglin|zoglin) ([\d.]+) blocks away coming/.exec(String(d.why ?? ""));
        offStart = { t: Date.now(), seen: m ? Number(m[1]) : null };
      }
    } else if (event === "reaction_end") {
      reaction = null;
    } else if (event === "fence_clicks") {
      const f = args[0] as FenceClicks;
      const end = Date.now();
      const during = swings.filter((s) => s >= end - f.ms && s <= end).length;
      fences.push({ end, before: f.before === true, complete: f.cut === null, planned: f.planned, placed: f.placed, cut: f.cut, reaction });
      line(`FENCE19D6 ${arm} ${JSON.stringify({ t: at(end - f.ms), reaction, ...f, blowsDuring: during })}`);
    }
  } catch (error) {
    line(`FIRST19D6 ${arm} unread: ${String(error).slice(0, 200)}`);
  }
  return emit.call(this, event, ...args);
};

// Without a file named (npm run test:body's pass over every file) nothing runs.
if ((process.env.PUSH16D_FILE ?? "").trim()) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./rimFencedArms19d5.itest");
} else console.log("RIM19D6: no PUSH16D_FILE, nothing to run");
