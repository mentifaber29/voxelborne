// Round 19d4 (docs/phases/19d4.md): any server test file run as it is with the arm of off_the_rim's answer where no stand off the
// rim is within reach set first (rimFence.ts rimNoStandKnobs: the fence in the window after the swings of the hoglins at hand, else
// the way back along the trail), through 19d3's wrapper (rimFightArms19d3.itest.ts, and through it 16h's, 19d2's and 16d's: each
// step into the cell, each 10z step, each stand, the seconds in the blocked push):
//   RIM19D4=line PUSH16D_FILE=rimFence11p.itest RIMFENCE11P=corner,pair npx tsx tools/coordinator/lockrun.ts 7 "19d4 corner" --
//   npx tsx --test --test-concurrency=1 --test-force-exit src/body/rimNoStandArms19d4.itest.ts
// RIM19D4 "line": 19d3's (both knobs off); "fix" (default): the round's; "fence": the fence only (`back` off); "back": the way back
// only (`fence` off). RIM19D4_LOG: a file the lines go to as well.
// One line a fence's clicks (`FENCE19D4 <arm> {...}`: when, how long after the swing, the blocks planned and placed, why cut, its
// time with the shield down, the time left before the shield must be up, the hoglins' swings during it) and one a way back
// (`BACK19D4 <arm> {...}`). One line a test after it (`NOSTAND19D4 <arm> {...}`).
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { afterEach, beforeEach } from "node:test";
import { rimNoStandKnobs, type FenceClicks } from "./rimFence";

const arm = (process.env.RIM19D4 ?? "fix").trim();
if (arm !== "line" && arm !== "fix" && arm !== "fence" && arm !== "back") throw new Error(`RIM19D4=${arm}: line, fix, fence or back`);
Object.assign(rimNoStandKnobs, { fence: arm === "fix" || arm === "fence", back: arm === "fix" || arm === "back" });
console.log(`RIM19D4 ${arm}: ${JSON.stringify(rimNoStandKnobs)}`);
const LOG = (process.env.RIM19D4_LOG ?? "").trim();

function line(text: string): void {
  console.log(text);
  if (LOG) fs.appendFileSync(LOG, `${text}\n`);
}

let t0 = Date.now();
/** The hoglins' swings seen (ms), for the blows during a fence. */
const swings: number[] = [];
const sum = { fences: 0, early: 0, planned: 0, placed: 0, cut: 0, blowsDuring: 0, refused: 0, backWalked: 0, backShort: 0, backNone: 0, notes: [] as string[] };
const at = (t: number): string => `${((t - t0) / 1000).toFixed(2)}s`;

beforeEach(() => {
  t0 = Date.now();
  swings.length = 0;
  Object.assign(sum, { fences: 0, early: 0, planned: 0, placed: 0, cut: 0, blowsDuring: 0, refused: 0, backWalked: 0, backShort: 0, backNone: 0, notes: [] });
});
afterEach((t) => {
  line(`NOSTAND19D4 ${arm} ${JSON.stringify({ test: t.name.slice(0, 40), ...sum })}`);
});

const emit = EventEmitter.prototype.emit;
EventEmitter.prototype.emit = function (this: EventEmitter, event: string | symbol, ...args: unknown[]): boolean {
  try {
    if (event === "entitySwingArm") {
      const e = args[0] as { name?: string } | undefined;
      if (e?.name === "hoglin" || e?.name === "zoglin") swings.push(Date.now());
    } else if (event === "fence_clicks") {
      const f = args[0] as FenceClicks;
      const end = Date.now();
      const during = swings.filter((s) => s >= end - f.ms && s <= end).length;
      sum.fences += 1;
      if (f.early) sum.early += 1;
      sum.planned += f.planned;
      sum.placed += f.placed;
      if (f.cut) sum.cut += 1;
      sum.blowsDuring += during;
      line(`FENCE19D4 ${arm} ${JSON.stringify({ t: at(end - f.ms), ...f, blowsDuring: during })}`);
    } else if (event === "rim_fence") {
      const words = String(args[0] ?? "");
      if (/no fence \(/.test(words)) {
        sum.refused += 1;
        if (sum.notes.length < 6) sum.notes.push(`${at(Date.now())} ${words.replace(/^.*?: no fence/, "no fence").slice(0, 90)}`);
      }
      const back = /^instead: (back the way it came[^;]*|the way back[^;]*|no point of the way back[^;]*|no walk back[^;]*)/.exec(words)?.[1];
      if (back) {
        if (/^back the way it came/.test(back)) sum.backWalked += 1;
        else if (/did not get there/.test(back)) sum.backShort += 1;
        else sum.backNone += 1;
        line(`BACK19D4 ${arm} ${JSON.stringify({ t: at(Date.now()), back })}`);
      }
    }
  } catch (error) {
    line(`FENCE19D4 ${arm} unread: ${String(error).slice(0, 200)}`);
  }
  return emit.call(this, event, ...args);
};

// Without a file named (npm run test:body's pass over every file) nothing runs.
if ((process.env.PUSH16D_FILE ?? "").trim()) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./rimFightArms19d3.itest");
} else console.log("RIM19D4: no PUSH16D_FILE, nothing to run");
