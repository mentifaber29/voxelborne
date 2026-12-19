// Round 19d2 (docs/phases/19d2.md): any server test file run as it is with the rim step's arm set first (fightEdge.ts
// rimStepKnobs.fast), through 16d's wrapper (pushStandArms16d.itest.ts: each stand chosen and the seconds at a deadly rim), and
// each step of 10z's step out of the push (edge.ts stepOutOfThePush, its `push_step` event) printed: where to, whether it began
// at the full pace with the shield down (rimStepFast), when the shield came up, its time and whether it got there:
//   RIM19D2=line PUSH16D=fix PUSH16D_FILE=hoglinRim11d.itest npx tsx tools/coordinator/lockrun.ts 3 "19d2 hoglin" -- npx tsx
//   --test --test-concurrency=1 --test-force-exit src/body/rimStepArms19d2.itest.ts
// RIM19D2 "line": the step with the shield up the whole way (at a fifth of the pace, 15l); "fix" (default): the round's. One line
// a step: `PUSHSTEP19D2 <arm> {...}`. RIM19D2_LOG: a file the lines go to as well.
import { EventEmitter } from "node:events";
import fs from "node:fs";
import { rimStepKnobs } from "./fightEdge";

const arm = (process.env.RIM19D2 ?? "fix").trim();
if (arm !== "line" && arm !== "fix") throw new Error(`RIM19D2=${arm}: line or fix`);
rimStepKnobs.fast = arm === "fix";
console.log(`RIM19D2 ${arm}: ${JSON.stringify(rimStepKnobs)}`);
const LOG = (process.env.RIM19D2_LOG ?? "").trim();

const emit = EventEmitter.prototype.emit;
EventEmitter.prototype.emit = function (this: EventEmitter, event: string | symbol, ...args: unknown[]): boolean {
  if (event === "push_step") {
    const text = `PUSHSTEP19D2 ${arm} ${JSON.stringify({ t: Date.now(), ...(args[0] as object) })}`;
    console.log(text);
    if (LOG) fs.appendFileSync(LOG, `${text}\n`);
  }
  return emit.call(this, event, ...args);
};

// Without a file named (npm run test:body's pass over every file) nothing runs.
if ((process.env.PUSH16D_FILE ?? "").trim()) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("./pushStandArms16d.itest");
} else console.log("RIM19D2: no PUSH16D_FILE, nothing to run");
