// Round 19d5 (docs/phases/19d5.md): any server test file run as it is with the arm of the defend reflex at a fenced rim set first
// (rimFence.ts rimNoStandKnobs: `keep`, the defend reflex begins in a cell the rim guard fenced whose fence stands without its step
// out of it; `defend`, its own rim guard's fence in the window after the swings), through 19d4's wrapper
// (rimNoStandArms19d4.itest.ts, its arm by RIM19D4, "fix" as merged; and through it 19d3's, 16h's, 19d2's and 16d's):
//   RIM19D5=line RIM19D4=fix RIM19D3=fix CENTRE16H=fix RIM19D2=fix PUSH16D=fix PUSH16D_FILE=rimFence11p.itest
//   RIMFENCE11P=corner,pair,defend RIMFENCE11P_ASSERT=0 RIMFENCE11P_TREE=line npx tsx tools/coordinator/lockrun.ts 7 "19d5 cpd" --
//   npx tsx --test --test-concurrency=1 --test-force-exit src/body/rimFencedArms19d5.itest.ts
// RIM19D5 "line": 19d4's (both off); "fix" (default): the round's; "keep": the fenced cell kept only; "defend": the defend's early
// fence only. RIM19D5_LOG: a file the lines go to as well.
// One line a defend reflex's start (`DEFEND19D5 <arm> {...}`: in a fenced cell whose fence stands or not (fencedCellHeld, read
// in both arms), kept (its words), the stand its step out of the push chose in its first 1.5 s), one a fence's clicks with the
// reaction it came in (`FENCE19D5 <arm> {...}`), one a test after it (`FENCED19D5 <arm> {...}`).
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { afterEach, beforeEach } from "node:test";
import type { Bot } from "mineflayer";
import { fencedCellHeld, fencedCellsOf, rimNoStandKnobs, type FenceClicks } from "./rimFence";

const arm = (process.env.RIM19D5 ?? "fix").trim();
if (arm !== "line" && arm !== "fix" && arm !== "keep" && arm !== "defend") throw new Error(`RIM19D5=${arm}: line, fix, keep or defend`);
Object.assign(rimNoStandKnobs, { keep: arm === "fix" || arm === "keep", defend: arm === "fix" || arm === "defend" });
console.log(`RIM19D5 ${arm}: ${JSON.stringify(rimNoStandKnobs)}`);
const LOG = (process.env.RIM19D5_LOG ?? "").trim();

function line(text: string): void {
  console.log(text);
  if (LOG) fs.appendFileSync(LOG, `${text}\n`);
}

let t0 = Date.now();
let reaction: string | null = null;
/** The defend reflex under way: its start, its line still to be written. */
let defend: { t: number; inFenced: string | null; kept: boolean; stand: string | null; written: boolean } | null = null;
const sum = { defends: 0, inFenced: 0, kept: 0, startSteps: 0, startStepsFromFenced: 0, defendFences: 0, defendEarly: 0, defendPlaced: 0, defendCut: 0, offFences: 0 };
const at = (t: number): string => `${((t - t0) / 1000).toFixed(2)}s`;

function writeDefend(): void {
  if (!defend || defend.written) return;
  defend.written = true;
  if (defend.stand) {
    sum.startSteps += 1;
    if (defend.inFenced) sum.startStepsFromFenced += 1;
  }
  line(`DEFEND19D5 ${arm} ${JSON.stringify({ t: at(defend.t), inFenced: defend.inFenced, kept: defend.kept, startStand: defend.stand })}`);
}

beforeEach(() => {
  t0 = Date.now();
  reaction = null;
  defend = null;
  Object.assign(sum, { defends: 0, inFenced: 0, kept: 0, startSteps: 0, startStepsFromFenced: 0, defendFences: 0, defendEarly: 0, defendPlaced: 0, defendCut: 0, offFences: 0 });
});
afterEach((t) => {
  writeDefend();
  line(`FENCED19D5 ${arm} ${JSON.stringify({ test: t.name.slice(0, 40), ...sum })}`);
});

const emit = EventEmitter.prototype.emit;
EventEmitter.prototype.emit = function (this: EventEmitter, event: string | symbol, ...args: unknown[]): boolean {
  try {
    if (event === "reaction_start") {
      const d = args[0] as { name?: string };
      writeDefend();
      reaction = d?.name ?? null;
      if (reaction === "defend") {
        const bot = this as unknown as Bot;
        const held = bot.entity ? fencedCellHeld((p) => bot.blockAt(p), bot.entity.position, fencedCellsOf(bot)) : null;
        defend = { t: Date.now(), inFenced: held ? `(${held.own.x}, ${held.own.y}, ${held.own.z})` : null, kept: false, stand: null, written: false };
        sum.defends += 1;
        if (held) sum.inFenced += 1;
      }
    } else if (event === "reaction_end") {
      writeDefend();
      reaction = null;
    } else if (event === "rim_fence") {
      if (/^kept: /.test(String(args[0] ?? "")) && defend && !defend.written) {
        defend.kept = true;
        sum.kept += 1;
      }
    } else if (event === "push_stand") {
      const s = args[0] as { cell?: { x: number; y: number; z: number } | null };
      if (reaction === "defend" && defend && !defend.written && Date.now() - defend.t <= 1500 && s?.cell && !defend.stand) defend.stand = `(${s.cell.x}, ${s.cell.y}, ${s.cell.z})`;
    } else if (event === "fence_clicks") {
      const f = args[0] as FenceClicks;
      if (reaction === "defend") {
        sum.defendFences += 1;
        if (f.early) sum.defendEarly += 1;
        sum.defendPlaced += f.placed;
        if (f.cut) sum.defendCut += 1;
      } else sum.offFences += 1;
      line(`FENCE19D5 ${arm} ${JSON.stringify({ t: at(Date.now() - f.ms), reaction, ...f })}`);
    }
  } catch (error) {
    line(`FENCED19D5 ${arm} unread: ${String(error).slice(0, 200)}`);
  }
  return emit.call(this, event, ...args);
};

// Without a file named (npm run test:body's pass over every file) nothing runs.
if ((process.env.PUSH16D_FILE ?? "").trim()) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./rimNoStandArms19d4.itest");
} else console.log("RIM19D5: no PUSH16D_FILE, nothing to run");
